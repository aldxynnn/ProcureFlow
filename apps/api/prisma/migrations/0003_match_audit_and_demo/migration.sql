CREATE TYPE "AuditSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "ThreeWayMatchStatus" AS ENUM ('MATCHED', 'PARTIAL_VARIANCE', 'MISMATCH', 'FLAGGED');
CREATE TYPE "AuditRecommendedAction" AS ENUM ('APPROVE', 'HOLD_FOR_REVIEW', 'DISPUTE_VENDOR');

ALTER TABLE "Organization" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Vendor" ADD COLUMN "bankAccountMasked" TEXT;
ALTER TABLE "Vendor" ADD COLUMN "bankAccountVerified" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "InvoiceMatchAudit" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "purchaseOrderId" TEXT NOT NULL,
  "auditedById" TEXT,
  "riskScore" INTEGER NOT NULL,
  "severity" "AuditSeverity" NOT NULL,
  "matchStatus" "ThreeWayMatchStatus" NOT NULL,
  "recommendedAction" "AuditRecommendedAction" NOT NULL,
  "decisionAction" TEXT,
  "decisionNote" TEXT,
  "decidedById" TEXT,
  "decidedAt" TIMESTAMP(3),
  "preventedOverbillingCents" BIGINT NOT NULL DEFAULT 0,
  "priceToleranceWarnPct" DOUBLE PRECISION NOT NULL DEFAULT 2,
  "priceToleranceCritPct" DOUBLE PRECISION NOT NULL DEFAULT 5,
  "lineMatrixJson" JSONB NOT NULL,
  "anomaliesJson" JSONB NOT NULL,
  "aiSummary" TEXT NOT NULL,
  "aiRootCause" TEXT NOT NULL,
  "aiDisputeDraft" TEXT NOT NULL,
  "aiSource" TEXT NOT NULL DEFAULT 'deterministic-engine',
  "auditedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InvoiceMatchAudit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InvoiceMatchAudit_invoiceId_key" ON "InvoiceMatchAudit"("invoiceId");
CREATE INDEX "InvoiceMatchAudit_organizationId_matchStatus_severity_idx" ON "InvoiceMatchAudit"("organizationId", "matchStatus", "severity");
CREATE INDEX "InvoiceMatchAudit_organizationId_auditedAt_idx" ON "InvoiceMatchAudit"("organizationId", "auditedAt");

ALTER TABLE "InvoiceMatchAudit" ADD CONSTRAINT "InvoiceMatchAudit_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvoiceMatchAudit" ADD CONSTRAINT "InvoiceMatchAudit_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvoiceMatchAudit" ADD CONSTRAINT "InvoiceMatchAudit_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvoiceMatchAudit" ADD CONSTRAINT "InvoiceMatchAudit_auditedById_fkey" FOREIGN KEY ("auditedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InvoiceMatchAudit" ADD CONSTRAINT "InvoiceMatchAudit_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
