import { Global, Module } from '@nestjs/common';
import { PrismaService } from './database/prisma.service';
import { JwtGuard } from './guards/jwt.guard';
import { RateLimitGuard } from './guards/rate-limit.guard';
import { RolesGuard } from './guards/roles.guard';

@Global()
@Module({
  providers: [PrismaService, JwtGuard, RolesGuard, RateLimitGuard],
  exports: [PrismaService, JwtGuard, RolesGuard, RateLimitGuard],
})
export class CoreModule {}
