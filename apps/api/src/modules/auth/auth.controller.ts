import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MinLength } from 'class-validator';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { JwtGuard } from '../../common/guards/jwt.guard';
import { CurrentUser } from '../../common/auth/decorators';
import { AuthUser } from '../../common/auth/types';
import { UsersService } from '../users/users.service';

class LoginDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(8) password!: string;
  @IsOptional() @IsString() organizationSlug?: string;
}

class RegisterWorkspaceDto {
  @IsString() @MinLength(2) organizationName!: string;
  @IsString() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) organizationSlug!: string;
  @IsString() @MinLength(2) adminName!: string;
  @IsEmail() adminEmail!: string;
  @IsString() @MinLength(8) adminPassword!: string;
  @IsString() @MinLength(2) departmentName!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{2,12}$/) departmentCode!: string;
  @IsOptional() @IsBoolean() includeSampleData?: boolean;
}

@ApiTags('auth')
@Controller('api/auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly users: UsersService) {}

  @Post('login')
  @ApiBody({ type: LoginDto })
  login(@Body() body: LoginDto, @Res({ passthrough: true }) response: Response) {
    return this.auth.login(body.email, body.password, body.organizationSlug, response);
  }

  @Post('register')
  @ApiBody({ type: RegisterWorkspaceDto })
  register(@Body() body: RegisterWorkspaceDto, @Res({ passthrough: true }) response: Response) {
    return this.auth.registerWorkspace(body, response);
  }

  @Post('refresh')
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
