import {
  BadRequestException,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { randomBytes, createHmac } from 'node:crypto';
import { CookieOptions, Response } from 'express';
import { compare } from 'bcryptjs';
import { PrismaService } from '../../common/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UsersService } from '../users/users.service';
import { CreateWorkspaceInput, SetupService } from '../setup/setup.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly setup: SetupService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async login(
    email: string,
    password: string,
    organizationSlug: string | undefined,
    response: Response,
  ) {
    const normalizedEmail = email.trim();
    const slug = organizationSlug?.trim().toLowerCase();

    let user: Awaited<ReturnType<UsersService['findByLogin']>> = null;
    if (slug) {
      user = await this.users.findByLogin(normalizedEmail, slug);
    } else {
      const matches = await this.users.findActiveByEmail(normalizedEmail);
      if (matches.length > 1) {
        throw new BadRequestException(
          'This email belongs to multiple workspaces. Please enter your organization slug.',
        );
      }
      user = matches[0] ?? null;
    }

    if (!user || !(await compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.issueSession(user, response);
  }

  async registerWorkspace(body: CreateWorkspaceInput, response: Response) {
    const created = await this.setup.initialize(body);
    const session = await this.issueSession(
      {
        id: created.admin.id,
        name: created.admin.name,
        email: created.admin.email,
        role: created.admin.role,
        organizationId: created.organization.id,
        departmentId: created.department.id,
      },
      response,
    );

    return {
      ...session,
      organization: created.organization,
      department: created.department,
      starterAccounts: created.starterAccounts,
    };
  }

  async refresh(raw: string | undefined, response: Response) {
    if (!raw) throw new UnauthorizedException('Missing refresh token');
    const tokenHash = this.hashRefresh(raw);
    const now = new Date();

    const outcome = await this.prisma.$transaction(async (tx) => {
      const token = await tx.refreshToken.findFirst({
        where: { tokenHash },
        include: { user: true },
      });

      if (!token) {
        return { status: 'invalid' as const };
      }

      if (token.revokedAt) {
        await tx.refreshToken.updateMany({
          where: { userId: token.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        return {
          status: 'reused' as const,
          userId: token.userId,
          organizationId: token.user.organizationId,
          tokenId: token.id,
        };
      }

      if (token.expiresAt <= now) {
        await tx.refreshToken.updateMany({
          where: { id: token.id, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: 'expired' as const };
      }

      if (!token.user.isActive) {
        await tx.refreshToken.updateMany({
          where: { userId: token.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: 'inactive' as const };
      }

      const rotated = await tx.refreshToken.updateMany({
        where: { id: token.id, revokedAt: null },
        data: { revokedAt: now },
      });

      if (rotated.count !== 1) {
        await tx.refreshToken.updateMany({
          where: { userId: token.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        return {
          status: 'reused' as const,
          userId: token.userId,
          organizationId: token.user.organizationId,
          tokenId: token.id,
        };
      }

      const session = await this.issueSession(token.user, response, tx);
      return { status: 'ok' as const, session };
    });

    if (outcome.status === 'invalid') {
      response.clearCookie('procureflow_refresh', this.cookieOptions(false));
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (outcome.status === 'reused') {
      response.clearCookie('procureflow_refresh', this.cookieOptions(false));
      await this.audit
        ?.record({
          organizationId: outcome.organizationId,
          actorId: outcome.userId,
          action: 'AUTH_REFRESH_REUSE_DETECTED',
          entityType: 'User',
          entityId: outcome.userId,
          metadata: { revokedTokenId: outcome.tokenId },
        })
        .catch(() => undefined);
      throw new UnauthorizedException('Refresh token reuse detected');
    }

    if (outcome.status === 'expired') {
      response.clearCookie('procureflow_refresh', this.cookieOptions(false));
      throw new UnauthorizedException('Refresh token expired');
    }

    if (outcome.status === 'inactive') {
      response.clearCookie('procureflow_refresh', this.cookieOptions(false));
      throw new UnauthorizedException('Account is inactive');
    }

    return outcome.session;
  }

  async logout(raw: string | undefined, response: Response) {
    if (raw) {
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: this.hashRefresh(raw), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    response.clearCookie('procureflow_refresh', this.cookieOptions(false));
    return { success: true };
  }

  async issueDemoSession(user: any, response: Response) {
    return this.issueSession(user, response);
  }

  private async issueSession(
    user: any,
    response: Response,
    db: Pick<PrismaService, 'refreshToken'> = this.prisma,
  ) {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      organizationId: user.organizationId,
      role: user.role,
      name: user.name,
      email: user.email,
      departmentId: user.departmentId,
    });
    const refreshToken = randomBytes(48).toString('base64url');
    await db.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashRefresh(refreshToken),
        expiresAt: new Date(Date.now() + this.refreshDays() * 86400000),
      },
    });
    response.cookie('procureflow_refresh', refreshToken, this.cookieOptions(true));
    return { accessToken, user: this.publicUser(user) };
  }

  private cookieOptions(includeMaxAge = true): CookieOptions {
    const secure = this.config.get('COOKIE_SECURE') === 'true';
    const rawSameSite = this.config.get<string>('COOKIE_SAME_SITE')?.trim().toLowerCase();
    const sameSite: 'lax' | 'strict' | 'none' =
      rawSameSite === 'lax' || rawSameSite === 'strict' || rawSameSite === 'none'
        ? rawSameSite
        : secure
          ? 'none'
          : 'lax';
    const domain = this.config.get<string>('COOKIE_DOMAIN')?.trim() || undefined;
    return {
      httpOnly: true,
      secure,
      sameSite,
      domain,
      path: '/api/auth',
      ...(includeMaxAge ? { maxAge: this.refreshDays() * 86400000 } : {}),
    };
  }

  private hashRefresh(token: string) {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_REFRESH_SECRET'))
      .update(token)
      .digest('hex');
  }

  private refreshDays() {
    return Number(this.config.get('REFRESH_TOKEN_DAYS') ?? 14);
  }

  private publicUser(user: any) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
      departmentId: user.departmentId,
    };
  }
}
