import { BadRequestException } from '@nestjs/common';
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
    const prisma: any = {
      refreshToken: {
        create: jest.fn().mockResolvedValue({ id: 'rt-1' }),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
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

    return {
      service: new AuthService(users, prisma, jwt, config, setup),
      users,
      prisma,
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
});
