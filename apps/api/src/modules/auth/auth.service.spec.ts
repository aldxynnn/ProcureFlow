import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { hash } from 'bcryptjs';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await hash('Password123!', 4);
  });

  function makeService(configValues: Record<string, string | undefined> = {}) {
    const users: any = {
      findByLogin: jest.fn(),
      findActiveByEmail: jest.fn(),
    };
    const refreshTokenDelegate = {
      create: jest.fn().mockResolvedValue({ id: 'rt-1' }),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    const prisma: any = {
      refreshToken: refreshTokenDelegate,
      $transaction: jest.fn(async (fn: any) =>
        fn({ refreshToken: refreshTokenDelegate }),
      ),
    };
    const jwt: any = {
      signAsync: jest.fn().mockResolvedValue('jwt-token'),
    };
    const config: any = {
      get: jest.fn((key: string) => configValues[key]),
      getOrThrow: jest.fn((key: string) => configValues[key] ?? 'test-secret'),
    };
    const setup: any = {
      initialize: jest.fn(),
    };
    const audit: any = {
      record: jest.fn().mockResolvedValue({}),
    };

    return {
      service: new AuthService(users, prisma, jwt, config, setup, audit),
      users,
      prisma,
      refreshTokenDelegate,
      audit,
    };
  }

  function makeResponse() {
    return {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    } as any;
  }

  it('logs in with an explicit organizationSlug', async () => {
    const { service, users } = makeService({ COOKIE_SECURE: 'false' });
    users.findByLogin.mockResolvedValue({
      id: 'u1',
      name: 'Alice',
      email: 'alice@acme.com',
      role: Role.ADMIN,
      organizationId: 'org-1',
      departmentId: 'dept-1',
      passwordHash,
    });
    const res = makeResponse();

    const session = await service.login('alice@acme.com', 'Password123!', 'ACME', res);

    expect(users.findByLogin).toHaveBeenCalledWith('alice@acme.com', 'acme');
    expect(session.accessToken).toBe('jwt-token');
    expect(res.cookie).toHaveBeenCalledWith(
      'procureflow_refresh',
      expect.any(String),
      expect.objectContaining({
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        maxAge: expect.any(Number),
      }),
    );
  });

  it('logs in without organizationSlug when email matches a single active user', async () => {
    const { service, users } = makeService({ COOKIE_SECURE: 'true' });
    users.findActiveByEmail.mockResolvedValue([
      {
        id: 'u1',
        name: 'Alice',
        email: 'alice@acme.com',
        role: Role.ADMIN,
        organizationId: 'org-1',
        departmentId: 'dept-1',
        passwordHash,
      },
    ]);
    const res = makeResponse();

    const session = await service.login('alice@acme.com', 'Password123!', undefined, res);

    expect(users.findActiveByEmail).toHaveBeenCalledWith('alice@acme.com');
    expect(session.user.email).toBe('alice@acme.com');
    expect(res.cookie).toHaveBeenCalledWith(
      'procureflow_refresh',
      expect.any(String),
      expect.objectContaining({
        secure: true,
        sameSite: 'none',
        maxAge: expect.any(Number),
      }),
    );
  });

  it('rejects slugless login when email belongs to multiple workspaces', async () => {
    const { service, users } = makeService();
    users.findActiveByEmail.mockResolvedValue([
      { id: 'u1', organizationId: 'org-1', passwordHash },
      { id: 'u2', organizationId: 'org-2', passwordHash },
    ]);

    await expect(
      service.login('shared@company.com', 'Password123!', '', makeResponse()),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('atomically rotates valid refresh tokens and issues a new cookie', async () => {
    const { service, refreshTokenDelegate } = makeService();
    refreshTokenDelegate.findFirst.mockResolvedValue({
      id: 'rt-old',
      userId: 'u1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'u1',
        name: 'Alice',
        email: 'alice@acme.com',
        role: Role.ADMIN,
        organizationId: 'org-1',
        departmentId: 'dept-1',
        isActive: true,
      },
    });
    const res = makeResponse();

    const session = await service.refresh('raw-refresh-token', res);

    expect(session.accessToken).toBe('jwt-token');
    expect(refreshTokenDelegate.updateMany).toHaveBeenCalledWith({
      where: { id: 'rt-old', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(refreshTokenDelegate.create).toHaveBeenCalledTimes(1);
    expect(res.cookie).toHaveBeenCalledWith(
      'procureflow_refresh',
      expect.any(String),
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it('detects refresh token reuse, revokes all active tokens for the user, and records an audit event', async () => {
    const { service, refreshTokenDelegate, audit } = makeService();
    refreshTokenDelegate.findFirst.mockResolvedValue({
      id: 'rt-reused',
      userId: 'u1',
      revokedAt: new Date(Date.now() - 5_000),
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'u1',
        organizationId: 'org-1',
        isActive: true,
      },
    });
    const res = makeResponse();

    await expect(
      service.refresh('replayed-token', res),
    ).rejects.toThrow('Refresh token reuse detected');

    expect(refreshTokenDelegate.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(res.clearCookie).toHaveBeenCalledWith(
      'procureflow_refresh',
      expect.any(Object),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        actorId: 'u1',
        action: 'AUTH_REFRESH_REUSE_DETECTED',
      }),
    );
  });

  it('revokes all active tokens when concurrent refresh race loses atomic claim', async () => {
    const { service, refreshTokenDelegate, audit } = makeService();
    refreshTokenDelegate.findFirst.mockResolvedValue({
      id: 'rt-race',
      userId: 'u1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'u1',
        organizationId: 'org-1',
        isActive: true,
      },
    });
    refreshTokenDelegate.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 2 });
    const res = makeResponse();

    await expect(service.refresh('raced-token', res)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(refreshTokenDelegate.updateMany).toHaveBeenNthCalledWith(2, {
      where: { userId: 'u1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_REFRESH_REUSE_DETECTED' }),
    );
  });

  it('rejects expired or inactive user refresh tokens and clears the cookie', async () => {
    const { service, refreshTokenDelegate } = makeService();
    refreshTokenDelegate.findFirst.mockResolvedValueOnce({
      id: 'rt-exp',
      userId: 'u1',
      revokedAt: null,
      expiresAt: new Date(Date.now() - 10_000),
      user: { id: 'u1', organizationId: 'org-1', isActive: true },
    });
    const res1 = makeResponse();
    await expect(service.refresh('expired-token', res1)).rejects.toThrow(
      'Refresh token expired',
    );
    expect(res1.clearCookie).toHaveBeenCalled();

    refreshTokenDelegate.findFirst.mockResolvedValueOnce({
      id: 'rt-inactive',
      userId: 'u2',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u2', organizationId: 'org-1', isActive: false },
    });
    const res2 = makeResponse();
    await expect(service.refresh('inactive-token', res2)).rejects.toThrow(
      'Account is inactive',
    );
    expect(res2.clearCookie).toHaveBeenCalled();
  });

  it('revokes refresh token on logout and clears cookie', async () => {
    const { service, refreshTokenDelegate } = makeService();
    const res = makeResponse();

    const result = await service.logout('raw-refresh-token', res);

    expect(result).toEqual({ success: true });
    expect(refreshTokenDelegate.updateMany).toHaveBeenCalledWith({
      where: { tokenHash: expect.any(String), revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(res.clearCookie).toHaveBeenCalledWith(
      'procureflow_refresh',
      expect.any(Object),
    );
  });
});
