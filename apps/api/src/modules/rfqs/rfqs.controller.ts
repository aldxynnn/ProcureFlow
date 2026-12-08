import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { AuthUser } from '../../common/auth/types';
import { JwtGuard } from '../../common/guards/jwt.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Role } from '@prisma/client';
import { RfqsService } from './rfqs.service';
class CreateRfqDto { @IsString() @MaxLength(64) purchaseRequestId!: string; @IsOptional() @IsString() @MaxLength(180) title?: string; @IsOptional() @IsDateString() responseDeadline?: string; }
class InviteVendorsDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(64, { each: true }) vendorIds!: string[]; }
class QuoteItemDto { @IsString() @MaxLength(64) rfqItemId!: string; @IsNumber() @Min(0.0001) @Max(1_000_000) quantity!: number; @IsNumber() @Min(0) @Max(1_000_000_000_000) unitPrice!: number; }
class QuoteDto { @IsString() @MaxLength(64) vendorId!: string; @IsOptional() @IsString() @MaxLength(120) referenceNumber?: string; @IsOptional() @IsNumber() @Min(0) @Max(3650) leadTimeDays?: number; @IsOptional() @IsString() @MaxLength(120) paymentTerms?: string; @IsOptional() @IsDateString() validUntil?: string; @IsOptional() @IsNumber() @Min(0) @Max(1_000_000_000_000) tax?: number; @IsOptional() @IsString() @MaxLength(2000) notes?: string; @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => QuoteItemDto) items!: QuoteItemDto[]; }
class SelectQuoteDto { @IsOptional() @IsString() @MaxLength(2000) rationale?: string; }
@ApiTags('rfqs') @ApiBearerAuth() @UseGuards(JwtGuard, RolesGuard) @Controller('api/rfqs')
export class RfqsController {
  constructor(private readonly service: RfqsService) {}
  @Get() @Roles(Role.PROCUREMENT, Role.ADMIN) list(@CurrentUser() user: AuthUser) { return this.service.list(user); }
  @Get(':id') @Roles(Role.PROCUREMENT, Role.ADMIN) get(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.service.get(user, id); }
  @Post() @Roles(Role.PROCUREMENT, Role.ADMIN) create(@CurrentUser() user: AuthUser, @Body() body: CreateRfqDto) { return this.service.create(user, body); }
  @Post(':id/invitations') @Roles(Role.PROCUREMENT, Role.ADMIN) invite(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: InviteVendorsDto) { return this.service.inviteVendors(user, id, body.vendorIds); }
  @Post(':id/quotes') @Roles(Role.PROCUREMENT, Role.ADMIN) quote(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: QuoteDto) { return this.service.createQuote(user, id, body); }
  @Post(':id/select/:quoteId') @Roles(Role.PROCUREMENT, Role.ADMIN) select(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('quoteId') quoteId: string, @Body() body: SelectQuoteDto) { return this.service.selectQuote(user, id, quoteId, body.rationale); }
}
