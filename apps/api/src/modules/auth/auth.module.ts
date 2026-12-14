import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuditModule } from '../audit/audit.module';
import { UsersModule } from '../users/users.module';
import { SetupModule } from '../setup/setup.module';

@Module({
  imports: [AuditModule, UsersModule, SetupModule],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
