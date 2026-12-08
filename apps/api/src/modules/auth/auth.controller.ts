import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { JwtGuard } from '../../common/guards/jwt.guard';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { CurrentUser } from '../../common/auth/decorators';
import { AuthUser } from '../../common/auth/types';
import { UsersService } from '../users/users.service';

class LoginDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(8) @MaxLength(128) password!: string;
  @IsOptional() @IsString() @MaxLength(64) organizationSlug?: string;
}

class RegisterWorkspaceDto {
  @IsString() @MinLength(2) @MaxLength(120) organizationName!: string;
  @IsString() @MaxLength(64) @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) organizationSlug!: string;
  @IsString() @MinLength(2) @MaxLength(120) adminName!: string;
  @IsEmail() @MaxLength(254) adminEmail!: string;
  @IsString() @MinLength(8) @MaxLength(128) adminPassword!: string;
  @IsString() @MinLength(2) @MaxLength(120) departmentName!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{2,12}$/) departmentCode!: string;
  @IsOptional() @IsBoolean() includeSampleData?: boolean;
}

@ApiTags('auth')
@UseGuards(RateLimitGuard)
@Controller('api/auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly users: UsersService) {}

  @Post('login')
  @RateLimit({ limit: 35, windowMs: 60_000, bucket: 'auth:login' })
  @ApiBody({ type: LoginDto })
  login(@Body() body: LoginDto, @Res({ passthrough: true }) response: Response) {
    return this.auth.login(body.email, body.password, body.organizationSlug, response);
  }

  @Post('register')
  @RateLimit({ limit: 12, windowMs: 60_000, bucket: 'auth:register' })
  @ApiBody({ type: RegisterWorkspaceDto })
  register(@Body() body: RegisterWorkspaceDto, @Res({ passthrough: true }) response: Response) {
    return this.auth.registerWorkspace(body, response);
  }

  @Post('refresh')
  @RateLimit({ limit: 60, windowMs: 60_000, bucket: 'auth:refresh' })
  refresh(@Req() req: Request, @Res({ passthrough: true }) response: Response) {
    return this.auth.refresh(req.cookies?.procureflow_refresh, response);
  }

  @Post('logout')
  logout(@Req() req: Request, @Res({ passthrough: true }) response: Response) {
    return this.auth.logout(req.cookies?.procureflow_refresh, response);
  }

  @Get('me')
  @UseGuards(JwtGuard)
  @ApiBearerAuth()
  me(@CurrentUser() user: AuthUser) {
    return this.users.me(user.id, user.organizationId);
  }
}
