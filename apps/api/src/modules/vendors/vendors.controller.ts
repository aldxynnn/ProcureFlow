import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { AuthUser } from '../../common/auth/types';
import { JwtGuard } from '../../common/guards/jwt.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Role } from '@prisma/client';
import { VendorsService } from './vendors.service';
class VendorContactDto {
  @IsString() @MaxLength(120) name!: string;
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? undefined : value)) @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(120) roleTitle?: string;
}
class CreateVendorDto {
  @IsString() @MaxLength(180) legalName!: string;
  @IsOptional() @IsString() @MaxLength(180) displayName?: string;
  @IsOptional() @IsString() @MaxLength(64) taxId?: string;
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? undefined : value)) @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(500) address?: string;
  @IsOptional() @ValidateNested() @Type(() => VendorContactDto) contact?: VendorContactDto;
}
@ApiTags('vendors') @ApiBearerAuth() @UseGuards(JwtGuard, RolesGuard) @Controller('api/vendors')
export class VendorsController {
  constructor(private readonly service: VendorsService) {}
  @Get() @Roles(Role.PROCUREMENT, Role.FINANCE, Role.ADMIN) list(@CurrentUser() user: AuthUser, @Query('q') q?: string) { return this.service.list(user, q); }
  @Get(':id') @Roles(Role.PROCUREMENT, Role.FINANCE, Role.ADMIN) get(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.service.get(user, id); }
  @Post() @Roles(Role.PROCUREMENT, Role.ADMIN) create(@CurrentUser() user: AuthUser, @Body() body: CreateVendorDto) { return this.service.create(user, body); }
}
