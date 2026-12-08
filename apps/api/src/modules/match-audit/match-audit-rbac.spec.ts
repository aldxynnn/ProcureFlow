import { ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { DemoService } from '../demo/demo.service';
import { MatchAuditService } from './match-audit.service';

describe('Security, RBAC, Demo Isolation, and RateLimitGuard', () => {
  it('blocks EMPLOYEE from accessing 3-way match audit overview and blocks PROCUREMENT from executing financial decisions', async () => {
    const service = new MatchAuditService(
      {} as any,
      { record: jest.fn() } as any,
      { notify: jest.fn() } as any,
      {} as any,
    );

    await expect(
      service.overview({
        id: 'u-emp',
        organizationId: 'org-1',
        role: Role.EMPLOYEE,
        name: 'Employee',
        email: 'emp@org.local',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.executeAction(
        {
          id: 'u-proc',
          organizationId: 'org-1',
          role: Role.PROCUREMENT,
          name: 'Procurement',
          email: 'proc@org.local',
        },
        'inv-1',
        { action: 'APPROVE' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('prevents non-demo organizations from using Demo Mode role switching or data reset', async () => {
    const prisma: any = {
      organization: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'real-org',
          name: 'Real Customer Corp',
          slug: 'real-customer',
          isDemo: false,
        }),
      },
    };
    const demoService = new DemoService(
      prisma,
      {} as any,
      { record: jest.fn() } as any,
      {} as any,
    );

    const realUser = {
      id: 'u-real',
      organizationId: 'real-org',
      role: Role.EMPLOYEE,
      name: 'Real Employee',
      email: 'user@realcustomer.com',
    };

    await expect(
      demoService.switchRole(realUser, Role.ADMIN, {} as any),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      demoService.resetDemo(realUser, {} as any),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('enforces sliding-window rate limits per IP and returns HTTP 429 with Retry-After', () => {
    RateLimitGuard.resetStoreForTests();
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue({
        limit: 2,
        windowMs: 60_000,
        bucket: 'test:endpoint',
      }),
    } as unknown as Reflector;

    const guard = new RateLimitGuard(reflector);
    const headers: Record<string, string> = {};
    const makeCtx = () =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({
            ip: '203.0.113.42',
            method: 'POST',
            url: '/api/auth/login',
            headers: {},
          }),
          getResponse: () => ({
            setHeader: (k: string, v: string) => {
              headers[k] = v;
            },
          }),
        }),
      }) as any;

    expect(guard.canActivate(makeCtx())).toBe(true);
    expect(guard.canActivate(makeCtx())).toBe(true);

    let thrown: HttpException | undefined;
    try {
      guard.canActivate(makeCtx());
    } catch (err) {
      thrown = err as HttpException;
    }

    expect(thrown).toBeInstanceOf(HttpException);
    expect(thrown?.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(headers['Retry-After']).toBeDefined();
    RateLimitGuard.resetStoreForTests();
  });
});
