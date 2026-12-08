import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { AuthUser } from '../../common/auth/types';
import { JwtGuard } from '../../common/guards/jwt.guard';
import {
  RateLimit,
  RateLimitGuard,
} from '../../common/guards/rate-limit.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { MatchAuditService } from './match-audit.service';

class RunAuditOptionsDto {
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(25)
  priceWarnTolerancePct?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.5)
  @Max(50)
  priceCritTolerancePct?: number;
}

class MatchDecisionDto {
  @IsString()
  @IsIn(['APPROVE', 'HOLD', 'DISPUTE'])
  action!: 'APPROVE' | 'HOLD' | 'DISPUTE';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;
}

@ApiTags('match-audit')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard, RateLimitGuard)
@Controller('api/match-audit')
export class MatchAuditController {
  constructor(private readonly service: MatchAuditService) {}

  @Get()
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN, Role.MANAGER)
  overview(@CurrentUser() user: AuthUser) {
    return this.service.overview(user);
  }

  @Get(':invoiceId')
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN, Role.MANAGER)
  detail(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
  ) {
    return this.service.detail(user, invoiceId);
  }

  @Post('invoice/:invoiceId/run')
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN)
  @RateLimit({ limit: 30, windowMs: 60_000, bucket: 'match-audit:single' })
  runSingle(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body() body: RunAuditOptionsDto,
  ) {
    return this.service.runSingleAudit(user, invoiceId, body);
  }

  @Post('run-batch')
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN)
  @RateLimit({ limit: 12, windowMs: 60_000, bucket: 'match-audit:batch' })
  runBatch(
    @CurrentUser() user: AuthUser,
    @Body() body: RunAuditOptionsDto,
  ) {
    return this.service.runBatchAudit(user, body);
  }

  @Post('invoice/:invoiceId/action')
  @Roles(Role.FINANCE, Role.ADMIN)
  executeAction(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body() body: MatchDecisionDto,
  ) {
    return this.service.executeAction(user, invoiceId, body);
  }
}
