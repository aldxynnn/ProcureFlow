import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiTags } from '@nestjs/swagger';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { SetupService } from './setup.service';

class InitializeWorkspaceDto {
  @IsString() @MinLength(2) @MaxLength(120) organizationName!: string;
  @IsString() @MaxLength(64) @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) organizationSlug!: string;
  @IsString() @MinLength(2) @MaxLength(120) adminName!: string;
  @IsEmail() @MaxLength(254) adminEmail!: string;
  @IsString() @MinLength(8) @MaxLength(128) adminPassword!: string;
  @IsString() @MinLength(2) @MaxLength(120) departmentName!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{2,12}$/) departmentCode!: string;
  @IsOptional() @IsBoolean() includeSampleData?: boolean;
}

@ApiTags('setup')
@UseGuards(RateLimitGuard)
@Controller('api/setup')
export class SetupController {
  constructor(private readonly setup: SetupService) {}

  @Get('status') status() {
    return this.setup.status();
  }

  @Post('initialize')
  @RateLimit({ limit: 12, windowMs: 60_000, bucket: 'setup:initialize' })
  initialize(@Body() body: InitializeWorkspaceDto) {
    return this.setup.initialize(body);
  }
}
