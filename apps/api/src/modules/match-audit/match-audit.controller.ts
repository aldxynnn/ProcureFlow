import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { AuthUser } from '../../common/auth/types';
import { JwtGuard } from '../../common/guards/jwt.guard';
import {
  RateLimit,
  RateLimitGuard,
} from '../../common/guards/rate-limit.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import {
  OCR_ALLOWED_MIME_TYPES,
  OCR_MAX_FILE_SIZE,
} from '../../common/utils/file-validation';
import { AuditCopilotService } from './audit-copilot.service';
import { BatchAuditQueueService } from './batch-audit-queue.service';
import { InvoiceOcrService } from './invoice-ocr.service';
import { MatchAuditService } from './match-audit.service';

class RunAuditOptionsDto {
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(25)
  priceWarnTolerancePct?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.5)
  @Max(50)
  priceCritTolerancePct?: number;
}

class MatchDecisionDto {
  @IsString()
  @IsIn(['APPROVE', 'HOLD', 'DISPUTE'])
  action!: 'APPROVE' | 'HOLD' | 'DISPUTE';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;
}

class CopilotHistoryItemDto {
  @IsString()
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content!: string;
}

class CopilotQuestionDto {
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  question!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => CopilotHistoryItemDto)
  history?: CopilotHistoryItemDto[];
}

@ApiTags('match-audit')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard, RateLimitGuard)
@Controller('api/match-audit')
export class MatchAuditController {
  constructor(
    private readonly service: MatchAuditService,
    private readonly ocr: InvoiceOcrService,
    private readonly copilot: AuditCopilotService,
    private readonly batchQueue: BatchAuditQueueService,
  ) {}

  @Get()
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN, Role.MANAGER)
  overview(@CurrentUser() user: AuthUser) {
    return this.service.overview(user);
  }

  @Post('extract-invoice')
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN)
  @RateLimit({ limit: 15, windowMs: 60_000, bucket: 'match-audit:ocr' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: OCR_MAX_FILE_SIZE, files: 1 },
      fileFilter: (_req, file, cb) => {
        const mime = (file.mimetype ?? '').toLowerCase().trim();
        const normalized = mime === 'image/jpg' ? 'image/jpeg' : mime;
        if (
          !(OCR_ALLOWED_MIME_TYPES as readonly string[]).includes(normalized)
        ) {
          cb(
            new BadRequestException(
              'Unsupported file type. Upload a PDF, PNG, or JPG invoice (max 5 MB).',
            ),
            false,
          );
          return;
        }
        cb(null, true);
      },
    }),
  )
  extractInvoice(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: any,
  ) {
    return this.ocr.extractAndPreview(user, file);
  }

  @Post('batch-jobs')
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN)
  @RateLimit({ limit: 12, windowMs: 60_000, bucket: 'match-audit:batch-jobs' })
  enqueueBatchJob(
    @CurrentUser() user: AuthUser,
    @Body() body: RunAuditOptionsDto,
  ) {
    return this.batchQueue.enqueue(user, body);
  }

  @Get('batch-jobs/:jobId')
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN, Role.MANAGER)
  getBatchJobStatus(
    @CurrentUser() user: AuthUser,
    @Param('jobId') jobId: string,
  ) {
    return this.batchQueue.getStatus(user, jobId);
  }

  @Post('run-batch')
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN)
  @RateLimit({ limit: 12, windowMs: 60_000, bucket: 'match-audit:batch' })
  runBatch(
    @CurrentUser() user: AuthUser,
    @Body() body: RunAuditOptionsDto,
  ) {
    return this.service.runBatchAudit(user, body);
  }

  @Post('invoice/:invoiceId/run')
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN)
  @RateLimit({ limit: 30, windowMs: 60_000, bucket: 'match-audit:single' })
  runSingle(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body() body: RunAuditOptionsDto,
  ) {
    return this.service.runSingleAudit(user, invoiceId, body);
  }

  @Post('invoice/:invoiceId/action')
  @Roles(Role.FINANCE, Role.ADMIN)
  @RateLimit({ limit: 30, windowMs: 60_000, bucket: 'match-audit:action' })
  executeAction(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body() body: MatchDecisionDto,
  ) {
    return this.service.executeAction(user, invoiceId, body);
  }

  @Post(':id/copilot')
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN, Role.MANAGER)
  @RateLimit({ limit: 25, windowMs: 60_000, bucket: 'match-audit:copilot' })
  askCopilot(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: CopilotQuestionDto,
    @Headers('accept-language') language?: string,
  ) {
    const locale = /^id(?:\b|-)/i.test(language?.trim() ?? '') ? 'id' : 'en';
    return this.copilot.ask(user, id, body.question, body.history ?? [], locale);
  }

  @Get(':invoiceId')
  @Roles(Role.FINANCE, Role.PROCUREMENT, Role.ADMIN, Role.MANAGER)
  detail(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
  ) {
    return this.service.detail(user, invoiceId);
  }
}
