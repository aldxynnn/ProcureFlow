import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsEnum, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { AuthUser } from '../../common/auth/types';
import { JwtGuard } from '../../common/guards/jwt.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ApprovalDecision, PurchaseRequestStatus, Role } from '@prisma/client';
import { PurchaseRequestsService } from './purchase-requests.service';
class RequestItemDto { @IsString() @MaxLength(240) description!: string; @IsString() @MaxLength(32) unit!: string; @IsNumber() @Min(0.0001) @Max(1_000_000) quantity!: number; @IsNumber() @Min(0) @Max(1_000_000_000_000) estimatedUnitPrice!: number; @IsOptional() @IsString() @MaxLength(1000) notes?: string; }
class CreateRequestDto { @IsString() @MaxLength(64) departmentId!: string; @IsOptional() @IsString() @MaxLength(64) budgetId?: string; @IsString() @MaxLength(180) title!: string; @IsString() @MaxLength(3000) justification!: string; @IsOptional() @IsDateString() neededBy?: string; @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => RequestItemDto) items!: RequestItemDto[]; }
class DecisionDto { @IsEnum(ApprovalDecision) decision!: ApprovalDecision; @IsOptional() @IsString() @MaxLength(2000) comment?: string; }
@ApiTags('purchase-requests') @ApiBearerAuth() @UseGuards(JwtGuard, RolesGuard) @Controller('api/purchase-requests')
export class PurchaseRequestsController {
  constructor(private readonly service: PurchaseRequestsService) {}
  @Get() @Roles(Role.EMPLOYEE, Role.MANAGER, Role.PROCUREMENT, Role.ADMIN) list(@CurrentUser() user: AuthUser, @Query('status') status?: PurchaseRequestStatus) { return this.service.list(user, status); }
  @Get(':id') @Roles(Role.EMPLOYEE, Role.MANAGER, Role.PROCUREMENT, Role.ADMIN) get(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.service.get(user, id); }
  
  @Post() @Roles(Role.EMPLOYEE) create(@CurrentUser() user: AuthUser, @Body() body: CreateRequestDto) { return this.service.create(user, body); }
  @Post(':id/submit') @Roles(Role.EMPLOYEE) submit(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.service.submit(user, id); }
  @Post(':id/decision') @Roles(Role.MANAGER, Role.ADMIN) decision(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: DecisionDto) { return this.service.approveOrReject(user, id, body.decision, body.comment); }
  @Post(':id/cancel') @Roles(Role.EMPLOYEE) cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.service.cancel(user, id); }
}
