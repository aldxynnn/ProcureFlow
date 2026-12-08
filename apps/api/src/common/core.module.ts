import { Global, Module } from '@nestjs/common';
import { PrismaService } from './database/prisma.service';
import { JwtGuard } from './guards/jwt.guard';
import { RateLimitGuard } from './guards/rate-limit.guard';
import { RolesGuard } from './guards/roles.guard';
import { GeminiClientService } from '../modules/match-audit/gemini-client.service';

@Global()
@Module({
  providers: [
    PrismaService,
    JwtGuard,
    RolesGuard,
    RateLimitGuard,
    GeminiClientService,
  ],
  exports: [
    PrismaService,
    JwtGuard,
    RolesGuard,
    RateLimitGuard,
    GeminiClientService,
  ],
})
export class CoreModule {}
