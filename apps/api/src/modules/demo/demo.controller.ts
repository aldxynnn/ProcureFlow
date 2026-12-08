import {
  Body,
  Controller,
  Get,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { Response } from 'express';
import { CurrentUser } from '../../common/auth/decorators';
import { AuthUser } from '../../common/auth/types';
import { JwtGuard } from '../../common/guards/jwt.guard';
import {
  RateLimit,
  RateLimitGuard,
} from '../../common/guards/rate-limit.guard';
import { DemoService } from './demo.service';

class StartDemoDto {
  @IsOptional()
  @IsEnum(Role)
  role?: Role;
}

class SwitchDemoRoleDto {
  @IsEnum(Role)
  role!: Role;
}

@ApiTags('demo')
@UseGuards(RateLimitGuard)
@Controller('api/demo')
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  @Post('start')
  @RateLimit({ limit: 25, windowMs: 60_000, bucket: 'demo:start' })
  start(
    @Body() body: StartDemoDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.demo.startDemo(body?.role, response);
  }

  @Get('status')
  @UseGuards(JwtGuard)
  @ApiBearerAuth()
  status(@CurrentUser() user: AuthUser) {
    return this.demo.status(user);
  }

  @Post('switch-role')
  @UseGuards(JwtGuard)
  @RateLimit({ limit: 45, windowMs: 60_000, bucket: 'demo:switch-role' })
  @ApiBearerAuth()
  switchRole(
    @CurrentUser() user: AuthUser,
    @Body() body: SwitchDemoRoleDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.demo.switchRole(user, body.role, response);
  }

  @Post('reset')
  @UseGuards(JwtGuard)
  @RateLimit({ limit: 10, windowMs: 60_000, bucket: 'demo:reset' })
  @ApiBearerAuth()
  reset(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.demo.resetDemo(user, response);
  }
}
