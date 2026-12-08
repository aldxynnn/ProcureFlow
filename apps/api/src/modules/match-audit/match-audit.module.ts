import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AiNarrativeService } from './ai-narrative.service';
import { MatchAuditController } from './match-audit.controller';
import { MatchAuditService } from './match-audit.service';

@Module({
  imports: [AuditModule, NotificationsModule],
  controllers: [MatchAuditController],
  providers: [MatchAuditService, AiNarrativeService],
  exports: [MatchAuditService, AiNarrativeService],
})
export class MatchAuditModule {}
