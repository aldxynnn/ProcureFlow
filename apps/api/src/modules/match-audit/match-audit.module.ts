import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AiNarrativeService } from './ai-narrative.service';
import { AuditCopilotService } from './audit-copilot.service';
import { BatchAuditQueueService } from './batch-audit-queue.service';
import { InvoiceOcrService } from './invoice-ocr.service';
import { MatchAuditController } from './match-audit.controller';
import { MatchAuditService } from './match-audit.service';

@Module({
  imports: [AuditModule, NotificationsModule],
  controllers: [MatchAuditController],
  providers: [
    MatchAuditService,
    AiNarrativeService,
    InvoiceOcrService,
    AuditCopilotService,
    BatchAuditQueueService,
  ],
  exports: [
    MatchAuditService,
    AiNarrativeService,
    InvoiceOcrService,
    AuditCopilotService,
    BatchAuditQueueService,
  ],
})
export class MatchAuditModule {}
