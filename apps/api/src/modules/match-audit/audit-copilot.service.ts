import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser } from '../../common/auth/types';
import { PrismaService } from '../../common/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  buildCopilotGroundedContext,
  buildCopilotSystemInstruction,
  buildDeterministicCopilotAnswer,
  CopilotAnswer,
  CopilotHistoryMessage,
  CopilotResponseSchema,
  VendorHistorySummary,
} from './audit-copilot.helper';
import {
  detectPromptInjection,
  DETERMINISTIC_ENGINE_ID,
  GeminiClientService,
  sanitizeUntrustedText,
} from './gemini-client.service';
import {
  EnginePeerInvoiceInput,
  EnginePeerPoInput,
  evaluateThreeWayMatch,
  formatIdrFromCents,
} from './match-engine';

export type { CopilotAnswer, CopilotHistoryMessage };

const COPILOT_ALLOWED_ROLES: readonly Role[] = [
  Role.FINANCE,
  Role.PROCUREMENT,
  Role.ADMIN,
  Role.MANAGER,
];

@Injectable()
export class AuditCopilotService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gemini: GeminiClientService,
    private readonly audit: AuditService,
  ) {}

  async ask(
    user: AuthUser,
    idOrInvoiceId: string,
    rawQuestion: string,
    history: CopilotHistoryMessage[] = [],
    locale: 'en' | 'id' = 'en',
  ): Promise<CopilotAnswer> {
    if (!COPILOT_ALLOWED_ROLES.includes(user.role)) {
      throw new ForbiddenException(
        'Your role is not authorized to use the AI Audit Copilot',
      );
    }

    const question = sanitizeUntrustedText(rawQuestion, 1000);
    if (question.length < 2) {
      throw new BadRequestException('A valid audit question is required');
    }

    const [invoices, purchaseOrders] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { organizationId: user.organizationId },
        include: {
          vendor: true,
          items: true,
          matchAudit: true,
          purchaseOrder: {
            include: {
              items: true,
              receipts: {
                include: { items: true },
                orderBy: { receivedAt: 'asc' },
              },
              createdBy: { select: { id: true, name: true, role: true } },
              approvedBy: { select: { id: true, name: true, role: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 150,
      }),
      this.prisma.purchaseOrder.findMany({
        where: { organizationId: user.organizationId },
        select: {
          id: true,
          vendorId: true,
          number: true,
          totalCents: true,
          createdAt: true,
          issuedAt: true,
          status: true,
        },
      }),
    ]);

    const inv = invoices.find(
      (candidate) =>
        candidate.id === idOrInvoiceId ||
        candidate.matchAudit?.id === idOrInvoiceId,
    );
    if (!inv) {
      throw new NotFoundException('Invoice not found in workspace');
    }

    const peerVendorInvoices: EnginePeerInvoiceInput[] = invoices
      .filter((item) => item.vendorId === inv.vendorId)
      .map((item) => ({
        id: item.id,
        invoiceNumber: item.invoiceNumber,
        invoiceDate: item.invoiceDate,
        status: item.status,
        totalCents: Number(item.totalCents),
        purchaseOrderId: item.purchaseOrderId,
        items: item.items.map((it) => ({
          purchaseOrderItemId: it.purchaseOrderItemId,
          quantityInvoiced: Number(it.quantityInvoiced),
        })),
      }));

    const peerVendorPurchaseOrders: EnginePeerPoInput[] = purchaseOrders
      .filter((po) => po.vendorId === inv.vendorId)
      .map((po) => ({
        id: po.id,
        number: po.number,
        totalCents: Number(po.totalCents),
        createdAt: po.createdAt,
        issuedAt: po.issuedAt,
        status: po.status,
      }));

    const evaluateRecord = (record: any) =>
      evaluateThreeWayMatch({
        invoice: {
          id: record.id,
          invoiceNumber: record.invoiceNumber,
          invoiceDate: record.invoiceDate,
          createdAt: record.createdAt,
          submittedAt: record.submittedAt,
          status: record.status,
          subtotalCents: Number(record.subtotalCents),
          taxCents: Number(record.taxCents),
          totalCents: Number(record.totalCents),
          createdById: record.createdById,
          items: record.items.map((item: any) => ({
            id: item.id,
            purchaseOrderItemId: item.purchaseOrderItemId,
            description: item.description,
            unit: item.unit,
            quantityInvoiced: Number(item.quantityInvoiced),
            unitPriceCents: Number(item.unitPriceCents),
          })),
        },
        purchaseOrder: {
          id: record.purchaseOrder.id,
          number: record.purchaseOrder.number,
          status: record.purchaseOrder.status,
          subtotalCents: Number(record.purchaseOrder.subtotalCents),
          taxCents: Number(record.purchaseOrder.taxCents),
          totalCents: Number(record.purchaseOrder.totalCents),
          createdAt: record.purchaseOrder.createdAt,
          issuedAt: record.purchaseOrder.issuedAt,
          approvedAt: record.purchaseOrder.approvedAt,
          createdById: record.purchaseOrder.createdById,
          approvedById: record.purchaseOrder.approvedById,
          items: record.purchaseOrder.items.map((pi: any) => ({
            id: pi.id,
            description: pi.description,
            unit: pi.unit,
            quantityOrdered: Number(pi.quantityOrdered),
            quantityReceived: Number(pi.quantityReceived),
            unitPriceCents: Number(pi.unitPriceCents),
          })),
          receipts: record.purchaseOrder.receipts.map((gr: any) => ({
            id: gr.id,
            receiptNumber: gr.receiptNumber,
            receivedAt: gr.receivedAt,
            items: gr.items.map((ri: any) => ({
              purchaseOrderItemId: ri.purchaseOrderItemId,
              quantityReceived: Number(ri.quantityReceived),
            })),
          })),
        },
        vendor: {
          id: record.vendor.id,
          legalName: record.vendor.legalName,
          displayName: record.vendor.displayName,
          taxId: record.vendor.taxId ?? null,
          email: record.vendor.email ?? null,
          isActive: record.vendor.isActive,
          bankAccountMasked: record.vendor.bankAccountMasked ?? null,
          bankAccountVerified: record.vendor.bankAccountVerified ?? true,
        },
        peerVendorInvoices,
        peerVendorPurchaseOrders,
      });

    const evaluation = evaluateRecord(inv);
    const vendorInvoices = invoices.filter((i) => i.vendorId === inv.vendorId);
    const vendorEvalPairs = vendorInvoices.map((vi) => ({
      inv: vi,
      ev: vi.id === inv.id ? evaluation : evaluateRecord(vi),
    }));

    const vendorHistory: VendorHistorySummary = {
      totalInvoices: vendorInvoices.length,
      approvedCount: vendorInvoices.filter((i) => i.status === 'APPROVED')
        .length,
      flaggedOrDiscrepancyCount: vendorEvalPairs.filter(
        (p) => p.ev.matchStatus !== 'MATCHED',
      ).length,
      totalBilledCents: vendorInvoices.reduce(
        (s, i) => s + Number(i.totalCents),
        0,
      ),
      cumulativeOverbillingCents: vendorEvalPairs.reduce(
        (s, p) => s + p.ev.preventedOverbillingCents,
        0,
      ),
      recentInvoices: vendorEvalPairs.slice(0, 10).map((p) => ({
        invoiceNumber: p.inv.invoiceNumber,
        invoiceDate: p.inv.invoiceDate.toISOString().slice(0, 10),
        status: p.inv.status,
        totalFormatted: formatIdrFromCents(Number(p.inv.totalCents)),
        matchStatus: p.ev.matchStatus,
        riskScore: p.ev.riskScore,
        anomalyCodes: p.ev.anomalies.map((a) => a.code),
      })),
    };

    const auditTrail = await this.prisma.auditLog.findMany({
      where: {
        organizationId: user.organizationId,
        OR: [
          { entityType: 'Invoice', entityId: inv.id },
          { entityType: 'PurchaseOrder', entityId: inv.purchaseOrderId },
        ],
      },
      include: {
        actor: { select: { name: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 15,
    });

    const receiptNumbers = inv.purchaseOrder.receipts.map(
      (r) => r.receiptNumber,
    );

    const guarded = detectPromptInjection(question);
    const deterministic = buildDeterministicCopilotAnswer({
      locale,
      question,
      inv,
      evaluation,
      vendorHistory,
      auditTrail,
      receiptNumbers,
      guarded,
    });

    const recordCopilotLog = async (engine: string) => {
      await this.audit.record({
        organizationId: user.organizationId,
        actorId: user.id,
        action: 'ASK_AUDIT_COPILOT',
        entityType: 'Invoice',
        entityId: inv.id,
        newValue: {
          engine,
          guarded,
          questionLength: question.length,
        },
      });
    };

    if (guarded || !this.gemini.hasApiKey()) {
      await recordCopilotLog(DETERMINISTIC_ENGINE_ID);
      return {
        ...deterministic,
        engine: DETERMINISTIC_ENGINE_ID,
        attemptedModels: [],
        fallbackUsed: false,
        generatedAt: new Date().toISOString(),
      };
    }

    const sanitizedHistory = history.slice(-4).map((msg) => ({
      role: msg.role,
      content: sanitizeUntrustedText(msg.content, 600),
    }));

    const groundedContext = buildCopilotGroundedContext({
      inv,
      evaluation,
      vendorHistory,
      auditTrail,
    });

    const result = await this.gemini.generateStructuredJson({
      systemInstruction: buildCopilotSystemInstruction(locale),
      parts: [
        {
          text: JSON.stringify({
            groundedContext,
            conversationHistory: sanitizedHistory,
            userQuestion: question,
          }),
        },
      ],
      schema: CopilotResponseSchema,
      temperature: 0.15,
      timeoutMs: 12_000,
    });

    if (!result) {
      await recordCopilotLog(DETERMINISTIC_ENGINE_ID);
      return {
        ...deterministic,
        engine: DETERMINISTIC_ENGINE_ID,
        attemptedModels: this.gemini.getModelChain(),
        fallbackUsed: true,
        generatedAt: new Date().toISOString(),
      };
    }

    await recordCopilotLog(result.engine);
    return {
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      answer: result.data.answer,
      keyFacts: result.data.keyFacts,
      suggestedNextAction: result.data.suggestedNextAction,
      citations: result.data.citations.length
        ? result.data.citations
        : deterministic.citations,
      engine: result.engine,
      attemptedModels: result.attemptedModels,
      fallbackUsed: result.fallbackUsed,
      guarded: false,
      generatedAt: new Date().toISOString(),
    };
  }
}
