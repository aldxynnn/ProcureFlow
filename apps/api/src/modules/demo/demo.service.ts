import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ApprovalDecision,
  InvoiceStatus,
  MatchResult,
  NotificationType,
  PurchaseOrderStatus,
  PurchaseRequestStatus,
  QuoteStatus,
  RfqInvitationStatus,
  RfqStatus,
  Role,
} from '@prisma/client';
import { hash } from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { Response } from 'express';
import { AuthUser } from '../../common/auth/types';
import { PrismaService } from '../../common/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { MatchAuditService } from '../match-audit/match-audit.service';

export const DEMO_ORG_SLUG = 'meridian-enterprise-demo';
export const DEMO_ORG_NAME = 'PT Surya Karya Manufaktur (Demo)';

export interface DemoRoleOption {
  role: Role;
  name: string;
  email: string;
  label: string;
}

const DEMO_ACCOUNTS: DemoRoleOption[] = [
  {
    role: Role.FINANCE,
    name: 'Budi Santoso',
    email: 'finance@demo.procureflow.app',
    label: 'Finance Approver',
  },
  {
    role: Role.ADMIN,
    name: 'Ratna Wijaya',
    email: 'admin@demo.procureflow.app',
    label: 'Administrator',
  },
  {
    role: Role.PROCUREMENT,
    name: 'Nadia Kusuma',
    email: 'procurement@demo.procureflow.app',
    label: 'Procurement Manager',
  },
  {
    role: Role.MANAGER,
    name: 'Hendra Gunawan',
    email: 'manager@demo.procureflow.app',
    label: 'Department Manager',
  },
  {
    role: Role.EMPLOYEE,
    name: 'Aria Pratama',
    email: 'requester@demo.procureflow.app',
    label: 'Requester',
  },
];

@Injectable()
export class DemoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly matchAudit: MatchAuditService,
  ) {}

  getRoleOptions(): DemoRoleOption[] {
    return DEMO_ACCOUNTS;
  }

  async ensureDemoWorkspace(): Promise<{
    organization: { id: string; name: string; slug: string; isDemo: boolean };
    usersByRole: Map<Role, any>;
  }> {
    let org = await this.prisma.organization.findUnique({
      where: { slug: DEMO_ORG_SLUG },
    });

    if (org && !org.isDemo) {
      throw new ForbiddenException(
        'Reserved demo slug belongs to a non-demo organization',
      );
    }

    if (!org) {
      try {
        org = await this.prisma.organization.create({
          data: {
            name: DEMO_ORG_NAME,
            slug: DEMO_ORG_SLUG,
            isDemo: true,
          },
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          org = await this.prisma.organization.findUniqueOrThrow({
            where: { slug: DEMO_ORG_SLUG },
          });
        } else {
          throw err;
        }
      }
    }

    const invoiceCount = await this.prisma.invoice.count({
      where: { organizationId: org.id },
    });
    const userCount = await this.prisma.user.count({
      where: { organizationId: org.id, isActive: true },
    });

    if (userCount < DEMO_ACCOUNTS.length || invoiceCount === 0) {
      await this.seedOrResetOrganizationData(org.id);
    }

    const users = await this.prisma.user.findMany({
      where: { organizationId: org.id, isActive: true },
    });
    const usersByRole = new Map<Role, any>();
    for (const u of users) {
      if (!usersByRole.has(u.role)) {
        usersByRole.set(u.role, u);
      }
    }

    return { organization: org, usersByRole };
  }

  async startDemo(requestedRole: Role | undefined, response: Response) {
    const targetRole =
      requestedRole &&
      DEMO_ACCOUNTS.some((candidate) => candidate.role === requestedRole)
        ? requestedRole
        : Role.ADMIN;

    const { organization, usersByRole } = await this.ensureDemoWorkspace();
    const targetUser =
      usersByRole.get(targetRole) ?? usersByRole.get(Role.ADMIN);

    if (!targetUser) {
      throw new NotFoundException('Demo role account could not be provisioned');
    }

    const session = await this.auth.issueDemoSession(targetUser, response);
    return {
      ...session,
      isDemo: true,
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        isDemo: true,
      },
      availableRoles: DEMO_ACCOUNTS,
    };
  }

  async status(user: AuthUser) {
    const org = await this.prisma.organization.findUnique({
      where: { id: user.organizationId },
      select: { id: true, name: true, slug: true, isDemo: true },
    });
    if (!org || !org.isDemo) {
      return {
        isDemo: false,
        organization: org
          ? { id: org.id, name: org.name, slug: org.slug }
          : null,
        availableRoles: [],
      };
    }

    return {
      isDemo: true,
      organization: { id: org.id, name: org.name, slug: org.slug },
      availableRoles: DEMO_ACCOUNTS,
    };
  }

  async switchRole(user: AuthUser, role: Role, response: Response) {
    if (!DEMO_ACCOUNTS.some((acc) => acc.role === role)) {
      throw new BadRequestException('Unsupported demo role');
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: user.organizationId },
    });
    if (!org || !org.isDemo) {
      throw new ForbiddenException(
        'Instant role switching is strictly isolated to Demo Mode workspaces',
      );
    }

    const targetAccount = DEMO_ACCOUNTS.find((acc) => acc.role === role)!;
    const targetUser = await this.prisma.user.findFirst({
      where: {
        organizationId: org.id,
        email: targetAccount.email,
        isActive: true,
      },
    });
    if (!targetUser) {
      throw new NotFoundException('Target demo account not found');
    }

    const session = await this.auth.issueDemoSession(targetUser, response);
    return {
      ...session,
      isDemo: true,
      availableRoles: DEMO_ACCOUNTS,
    };
  }

  async resetDemo(user: AuthUser, response: Response) {
    const org = await this.prisma.organization.findUnique({
      where: { id: user.organizationId },
    });
    if (!org || !org.isDemo) {
      throw new ForbiddenException(
        'Demo data reset is strictly isolated to Demo Mode workspaces',
      );
    }

    await this.seedOrResetOrganizationData(org.id);

    const refreshedUser =
      (await this.prisma.user.findFirst({
        where: {
          organizationId: org.id,
          role: user.role,
          isActive: true,
        },
      })) ??
      (await this.prisma.user.findFirstOrThrow({
        where: { organizationId: org.id, isActive: true },
      }));

    const session = await this.auth.issueDemoSession(refreshedUser, response);

    return {
      ...session,
      isDemo: true,
      resetAt: new Date().toISOString(),
      availableRoles: DEMO_ACCOUNTS,
    };
  }

  private async seedOrResetOrganizationData(organizationId: string) {
    const passwordHash = await hash(
      `DemoVault-${randomBytes(16).toString('hex')}!`,
      8,
    );

    const financeUserId = await this.prisma.$transaction(
      async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} AND "isDemo" = true FOR UPDATE`;
      const org = await tx.organization.findFirst({
        where: { id: organizationId, isDemo: true },
      });
      if (!org) {
        throw new ForbiddenException(
          'Cannot seed or reset a non-demo organization',
        );
      }

      // Wipe operational data strictly within this isolated demo organization
      await tx.invoiceMatchAudit.deleteMany({ where: { organizationId } });
      await tx.attachment.deleteMany({ where: { organizationId } });
      await tx.notification.deleteMany({ where: { organizationId } });
      await tx.auditLog.deleteMany({ where: { organizationId } });
      await tx.invoice.deleteMany({ where: { organizationId } });
      await tx.goodsReceipt.deleteMany({ where: { organizationId } });
      await tx.purchaseOrder.deleteMany({ where: { organizationId } });
      await tx.vendorQuote.deleteMany({ where: { organizationId } });
      await tx.rfqInvitation.deleteMany({ where: { organizationId } });
      await tx.rfq.deleteMany({ where: { organizationId } });
      await tx.approval.deleteMany({ where: { organizationId } });
      await tx.purchaseRequest.deleteMany({ where: { organizationId } });
      await tx.vendor.deleteMany({ where: { organizationId } });
      await tx.budget.deleteMany({ where: { organizationId } });

      // Ensure 3 enterprise departments exist
      const engDept = await tx.department.upsert({
        where: { organizationId_code: { organizationId, code: 'ENG' } },
        update: { name: 'Cloud & Platform Engineering' },
        create: {
          organizationId,
          code: 'ENG',
          name: 'Cloud & Platform Engineering',
        },
      });
      const opsDept = await tx.department.upsert({
        where: { organizationId_code: { organizationId, code: 'OPS' } },
        update: { name: 'Global Operations & Supply' },
        create: {
          organizationId,
          code: 'OPS',
          name: 'Global Operations & Supply',
        },
      });
      const finDept = await tx.department.upsert({
        where: { organizationId_code: { organizationId, code: 'FIN' } },
        update: { name: 'Corporate Finance & Treasury' },
        create: {
          organizationId,
          code: 'FIN',
          name: 'Corporate Finance & Treasury',
        },
      });

      // Upsert 5 canonical demo role accounts so existing tokens remain valid
      const admin = await tx.user.upsert({
        where: {
          organizationId_email: {
            organizationId,
            email: 'admin@demo.procureflow.app',
          },
        },
        update: {
          name: 'Ratna Wijaya',
          role: Role.ADMIN,
          departmentId: engDept.id,
          managerId: null,
          isActive: true,
        },
        create: {
          organizationId,
          departmentId: engDept.id,
          name: 'Ratna Wijaya',
          email: 'admin@demo.procureflow.app',
          passwordHash,
          role: Role.ADMIN,
        },
      });

      const manager = await tx.user.upsert({
        where: {
          organizationId_email: {
            organizationId,
            email: 'manager@demo.procureflow.app',
          },
        },
        update: {
          name: 'Hendra Gunawan',
          role: Role.MANAGER,
          departmentId: engDept.id,
          managerId: null,
          isActive: true,
        },
        create: {
          organizationId,
          departmentId: engDept.id,
          name: 'Hendra Gunawan',
          email: 'manager@demo.procureflow.app',
          passwordHash,
          role: Role.MANAGER,
        },
      });

      const employee = await tx.user.upsert({
        where: {
          organizationId_email: {
            organizationId,
            email: 'requester@demo.procureflow.app',
          },
        },
        update: {
          name: 'Aria Pratama',
          role: Role.EMPLOYEE,
          departmentId: engDept.id,
          managerId: manager.id,
          isActive: true,
        },
        create: {
          organizationId,
          departmentId: engDept.id,
          managerId: manager.id,
          name: 'Aria Pratama',
          email: 'requester@demo.procureflow.app',
          passwordHash,
          role: Role.EMPLOYEE,
        },
      });

      const procurement = await tx.user.upsert({
        where: {
          organizationId_email: {
            organizationId,
            email: 'procurement@demo.procureflow.app',
          },
        },
        update: {
          name: 'Nadia Kusuma',
          role: Role.PROCUREMENT,
          departmentId: opsDept.id,
          managerId: null,
          isActive: true,
        },
        create: {
          organizationId,
          departmentId: opsDept.id,
          name: 'Nadia Kusuma',
          email: 'procurement@demo.procureflow.app',
          passwordHash,
          role: Role.PROCUREMENT,
        },
      });

      const finance = await tx.user.upsert({
        where: {
          organizationId_email: {
            organizationId,
            email: 'finance@demo.procureflow.app',
          },
        },
        update: {
          name: 'Budi Santoso',
          role: Role.FINANCE,
          departmentId: finDept.id,
          managerId: null,
          isActive: true,
        },
        create: {
          organizationId,
          departmentId: finDept.id,
          name: 'Budi Santoso',
          email: 'finance@demo.procureflow.app',
          passwordHash,
          role: Role.FINANCE,
        },
      });

      const fiscalYear = new Date().getFullYear();
      const now = Date.now();
      const dayMs = 86_400_000;

      // Ensure baseline clean-match POs/invoices always land on standard Mon-Fri UTC business days
      // so resetting the demo sandbox on a weekend never triggers false-positive WEEKEND_RUSH_EXECUTION.
      const businessDayAgo = (daysAgo: number, hourUtc = 10): Date => {
        const dt = new Date(now - daysAgo * dayMs);
        dt.setUTCHours(hourUtc, 0, 0, 0);
        const day = dt.getUTCDay();
        if (day === 0) dt.setUTCDate(dt.getUTCDate() - 2);
        else if (day === 6) dt.setUTCDate(dt.getUTCDate() - 1);
        return dt;
      };

      // Operating Budgets (in IDR cents: 100 cents = Rp 1)
      const capexBudget = await tx.budget.create({
        data: {
          organizationId,
          departmentId: engDept.id,
          name: 'Cloud & Infrastructure CapEx',
          fiscalYear,
          allocatedCents: 85_000_000_000n, // Rp 850.000.000
          committedCents: 49_876_000_000n, // Rp 498.760.000
          verifiedCents: 7_400_000_000n,   // Rp 74.000.000
        },
      });

      const secBudget = await tx.budget.create({
        data: {
          organizationId,
          departmentId: opsDept.id,
          name: 'Enterprise Software & Security',
          fiscalYear,
          allocatedCents: 60_000_000_000n, // Rp 600.000.000
          committedCents: 19_000_000_000n, // Rp 190.000.000
          verifiedCents: 12_800_000_000n,  // Rp 128.000.000
        },
      });

      const opsBudget = await tx.budget.create({
        data: {
          organizationId,
          departmentId: null,
          name: 'Global Logistics & Supply Operations',
          fiscalYear,
          allocatedCents: 42_000_000_000n, // Rp 420.000.000
          committedCents: 12_600_000_000n, // Rp 126.000.000
          verifiedCents: 6_400_000_000n,   // Rp 64.000.000
        },
      });

      // 5 Enterprise Vendors (4 verified, 1 unverified tax/bank for compliance audit)
      const vNusantara = await tx.vendor.create({
        data: {
          organizationId,
          legalName: 'PT Nusantara Cloud Systems Tbk',
          displayName: 'Nusantara Cloud Systems',
          taxId: '01.842.991.4-091.000',
          email: 'ar-enterprise@nusantaracloud.co.id',
          phone: '+62 21 5088 4100',
          address: 'Menara Astra Fl. 38, Jl. Jend. Sudirman, Jakarta',
          bankAccountMasked: 'BCA •••• 4410',
          bankAccountVerified: true,
          contacts: {
            create: [
              {
                name: 'Rendra Wijaya',
                email: 'ar-enterprise@nusantaracloud.co.id',
                phone: '+62 21 5088 4100',
                roleTitle: 'Enterprise Billing Director',
              },
            ],
          },
        },
      });

      const vApex = await tx.vendor.create({
        data: {
          organizationId,
          legalName: 'PT Baja Presisi Industri',
          displayName: 'Baja Presisi Industri',
          taxId: '02.419.773.8-054.000',
          email: 'billing@apexhardware.co.id',
          phone: '+62 21 5091 2240',
          address: 'Kawasan Industri Jababeka II, Bekasi',
          bankAccountMasked: 'Mandiri •••• 8923',
          bankAccountVerified: true,
          contacts: {
            create: [
              {
                name: 'Kartika Sari',
                email: 'billing@apexhardware.co.id',
                phone: '+62 21 5091 2240',
                roleTitle: 'Commercial Accounts Lead',
              },
            ],
          },
        },
      });

      const vVanguard = await tx.vendor.create({
        data: {
          organizationId,
          legalName: 'PT Vanguard Keamanan Siber',
          displayName: 'Vanguard Cybernetics',
          taxId: '03.115.602.1-077.000',
          email: 'invoicing@vanguardcyber.id',
          phone: '+62 21 5220 7780',
          address: 'Pacific Century Place Fl. 24, SCBD, Jakarta',
          bankAccountMasked: 'CIMB •••• 1104',
          bankAccountVerified: true,
          contacts: {
            create: [
              {
                name: 'Jonathan Halim',
                email: 'invoicing@vanguardcyber.id',
                phone: '+62 21 5220 7780',
                roleTitle: 'VP Enterprise Sales',
              },
            ],
          },
        },
      });

      const vHyperion = await tx.vendor.create({
        data: {
          organizationId,
          legalName: 'PT Cakra Analitika Nusantara',
          displayName: 'Cakra Analitika Nusantara',
          taxId: '04.908.221.5-012.000',
          email: 'finance@hyperiondata.io',
          phone: '+62 21 5150 3390',
          address: 'Capital Place Fl. 19, Gatot Subroto, Jakarta',
          bankAccountMasked: 'BNI •••• 6302',
          bankAccountVerified: true,
          contacts: {
            create: [
              {
                name: 'Clarissa Tan',
                email: 'finance@hyperiondata.io',
                phone: '+62 21 5150 3390',
                roleTitle: 'Accounts Receivable Manager',
              },
            ],
          },
        },
      });

      const vMeridianLogistics = await tx.vendor.create({
        data: {
          organizationId,
          legalName: 'CV Samudra Logistik Nusantara',
          displayName: 'Samudra Logistik Nusantara',
          taxId: null, // Intentionally missing Tax ID
          email: 'dispatch-billing@meridianfreight.id',
          phone: '+62 21 4401 9821',
          address: 'Tanjung Priok Logistics Park Blk C-12, Jakarta',
          bankAccountMasked: 'Permata •••• 7749',
          bankAccountVerified: false, // Intentionally unverified bank account
          contacts: {
            create: [
              {
                name: 'Hendra Saputra',
                email: 'dispatch-billing@meridianfreight.id',
                phone: '+62 21 4401 9821',
                roleTitle: 'Operations Coordinator',
              },
            ],
          },
        },
      });

      // Purchase Requests (Approved, Pending Approval, Draft)
      const prStorage = await tx.purchaseRequest.create({
        data: {
          organizationId,
          departmentId: engDept.id,
          budgetId: capexBudget.id,
          requesterId: employee.id,
          title: 'Production NVMe Storage Cluster Expansion',
          justification:
            'Expand primary transactional database storage capacity ahead of Q1 regional rollout.',
          neededBy: new Date(now + 21 * dayMs),
          status: PurchaseRequestStatus.APPROVED,
          submittedAt: new Date(now - 12 * dayMs),
          approvedAt: new Date(now - 11 * dayMs),
          items: {
            create: [
              {
                description: 'Rackmount NVMe Storage Node (64TB PCIe Gen5)',
                unit: 'node',
                quantity: 8,
                estimatedUnitPriceCents: 1_500_000_000n, // Rp 15.000.000
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.approval.create({
        data: {
          organizationId,
          purchaseRequestId: prStorage.id,
          approverId: manager.id,
          decision: ApprovalDecision.APPROVED,
          comment: 'Approved under Q1 Cloud & Infrastructure CapEx allocation.',
          decidedAt: new Date(now - 11 * dayMs),
        },
      });

      const prHsm = await tx.purchaseRequest.create({
        data: {
          organizationId,
          departmentId: engDept.id,
          budgetId: secBudget.id,
          requesterId: employee.id,
          title: 'FIPS 140-3 Hardware Security Modules (HSM)',
          justification:
            'Dedicated cryptographic key custody appliances for payment signing compliance.',
          neededBy: new Date(now + 18 * dayMs),
          status: PurchaseRequestStatus.APPROVED,
          submittedAt: new Date(now - 10 * dayMs),
          approvedAt: new Date(now - 9 * dayMs),
          items: {
            create: [
              {
                description: 'FIPS 140-3 Network HSM Appliance',
                unit: 'unit',
                quantity: 20,
                estimatedUnitPriceCents: 950_000_000n, // Rp 9.500.000
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.approval.create({
        data: {
          organizationId,
          purchaseRequestId: prHsm.id,
          approverId: manager.id,
          decision: ApprovalDecision.APPROVED,
          comment: 'Mandatory PCI/ISO cryptographic control upgrade.',
          decidedAt: new Date(now - 9 * dayMs),
        },
      });

      const prSwitches = await tx.purchaseRequest.create({
        data: {
          organizationId,
          departmentId: engDept.id,
          budgetId: capexBudget.id,
          requesterId: employee.id,
          title: 'Core Data Center 100GbE Spine Switches',
          justification:
            'Eliminate east-west packet bottleneck across primary availability zones.',
          neededBy: new Date(now + 28 * dayMs),
          status: PurchaseRequestStatus.APPROVED,
          submittedAt: new Date(now - 4 * dayMs),
          approvedAt: new Date(now - 3 * dayMs),
          items: {
            create: [
              {
                description: 'Managed 32-Port 100GbE QSFP28 Spine Switch',
                unit: 'unit',
                quantity: 4,
                estimatedUnitPriceCents: 2_200_000_000n, // Rp 22.000.000
              },
            ],
          },
        },
        include: { items: true },
      });

      const prPending = await tx.purchaseRequest.create({
        data: {
          organizationId,
          departmentId: engDept.id,
          budgetId: capexBudget.id,
          requesterId: employee.id,
          title: 'Developer Workstation Refresh (Q1 Cohort)',
          justification:
            'Provision standard engineering laptops and 4K displays for 6 incoming platform engineers.',
          neededBy: new Date(now + 14 * dayMs),
          status: PurchaseRequestStatus.PENDING_APPROVAL,
          submittedAt: new Date(now - 1 * dayMs),
          items: {
            create: [
              {
                description: 'Enterprise Mobile Workstation 16" (64GB / 2TB)',
                unit: 'unit',
                quantity: 6,
                estimatedUnitPriceCents: 2_450_000_000n, // Rp 24.500.000
              },
            ],
          },
        },
      });

      // Closed RFQ + Awarded Quote -> PO 1 (Clean Match)
      const rfqStorage = await tx.rfq.create({
        data: {
          organizationId,
          purchaseRequestId: prStorage.id,
          createdById: procurement.id,
          number: `RFQ-${fiscalYear}-0101`,
          title: prStorage.title,
          status: RfqStatus.CLOSED,
          responseDeadline: new Date(now - 8 * dayMs),
          openedAt: new Date(now - 11 * dayMs),
          closedAt: new Date(now - 8 * dayMs),
          items: {
            create: [
              {
                purchaseRequestItemId: prStorage.items[0]!.id,
                description: prStorage.items[0]!.description,
                unit: prStorage.items[0]!.unit,
                quantity: 8,
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.rfqInvitation.createMany({
        data: [
          {
            organizationId,
            rfqId: rfqStorage.id,
            vendorId: vNusantara.id,
            status: RfqInvitationStatus.RESPONDED,
            respondedAt: new Date(now - 9 * dayMs),
          },
          {
            organizationId,
            rfqId: rfqStorage.id,
            vendorId: vApex.id,
            status: RfqInvitationStatus.RESPONDED,
            respondedAt: new Date(now - 9 * dayMs),
          },
        ],
      });

      const quoteNusantara = await tx.vendorQuote.create({
        data: {
          organizationId,
          rfqId: rfqStorage.id,
          vendorId: vNusantara.id,
          createdById: procurement.id,
          referenceNumber: `QT-NCS-${fiscalYear}-881`,
          status: QuoteStatus.SELECTED,
          leadTimeDays: 5,
          paymentTerms: 'Net 30',
          subtotalCents: 11_600_000_000n, // Rp 116.000.000
          taxCents: 1_276_000_000n,       // Rp 12.760.000 (11% VAT)
          totalCents: 12_876_000_000n,    // Rp 128.760.000
          items: {
            create: [
              {
                rfqItemId: rfqStorage.items[0]!.id,
                purchaseRequestItemId: prStorage.items[0]!.id,
                description: prStorage.items[0]!.description,
                unit: 'node',
                quantity: 8,
                unitPriceCents: 1_450_000_000n, // Rp 14.500.000
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.rfq.update({
        where: { id: rfqStorage.id },
        data: { selectedQuoteId: quoteNusantara.id },
      });

      // Open RFQ for active sourcing evaluation
      const rfqOpen = await tx.rfq.create({
        data: {
          organizationId,
          purchaseRequestId: prSwitches.id,
          createdById: procurement.id,
          number: `RFQ-${fiscalYear}-0104`,
          title: prSwitches.title,
          status: RfqStatus.OPEN,
          responseDeadline: new Date(now + 6 * dayMs),
          openedAt: new Date(now - 2 * dayMs),
          items: {
            create: [
              {
                purchaseRequestItemId: prSwitches.items[0]!.id,
                description: prSwitches.items[0]!.description,
                unit: prSwitches.items[0]!.unit,
                quantity: 4,
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.rfqInvitation.createMany({
        data: [
          {
            organizationId,
            rfqId: rfqOpen.id,
            vendorId: vNusantara.id,
            status: RfqInvitationStatus.RESPONDED,
            respondedAt: new Date(now - 1 * dayMs),
          },
          {
            organizationId,
            rfqId: rfqOpen.id,
            vendorId: vApex.id,
            status: RfqInvitationStatus.INVITED,
          },
        ],
      });

      await tx.vendorQuote.create({
        data: {
          organizationId,
          rfqId: rfqOpen.id,
          vendorId: vNusantara.id,
          createdById: procurement.id,
          referenceNumber: `QT-NCS-${fiscalYear}-914`,
          status: QuoteStatus.SUBMITTED,
          leadTimeDays: 7,
          paymentTerms: 'Net 30',
          validUntil: new Date(now + 15 * dayMs),
          subtotalCents: 8_400_000_000n,
          taxCents: 924_000_000n,
          totalCents: 9_324_000_000n,
          items: {
            create: [
              {
                rfqItemId: rfqOpen.items[0]!.id,
                purchaseRequestItemId: prSwitches.items[0]!.id,
                description: prSwitches.items[0]!.description,
                unit: 'unit',
                quantity: 4,
                unitPriceCents: 2_100_000_000n,
              },
            ],
          },
        },
      });

      // ============================================================
      // SCENARIO 1: CLEAN 3-WAY MATCH (Ready to Approve)
      // PO-2026-1001 <-> GRN-2026-501 <-> INV-2026-4101
      // ============================================================
      const po1 = await tx.purchaseOrder.create({
        data: {
          organizationId,
          vendorId: vNusantara.id,
          sourceQuoteId: quoteNusantara.id,
          createdById: procurement.id,
          approvedById: manager.id,
          number: `PO-${fiscalYear}-1001`,
          status: PurchaseOrderStatus.FULLY_RECEIVED,
          subtotalCents: 11_600_000_000n,
          taxCents: 1_276_000_000n,
          totalCents: 12_876_000_000n,
          createdAt: businessDayAgo(9, 9),
          approvedAt: businessDayAgo(9, 10),
          issuedAt: businessDayAgo(8, 11),
          items: {
            create: [
              {
                purchaseRequestItemId: prStorage.items[0]!.id,
                vendorQuoteItemId: quoteNusantara.items[0]!.id,
                description: 'Rackmount NVMe Storage Node (64TB PCIe Gen5)',
                unit: 'node',
                quantityOrdered: 8,
                quantityReceived: 8,
                unitPriceCents: 1_450_000_000n, // Rp 14.500.000
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.goodsReceipt.create({
        data: {
          organizationId,
          purchaseOrderId: po1.id,
          receiptNumber: `GRN-${fiscalYear}-501`,
          receivedAt: businessDayAgo(3, 14),
          note: 'All 8 NVMe nodes inspected, serial tags logged into DCIM.',
          items: {
            create: [
              {
                purchaseOrderItemId: po1.items[0]!.id,
                quantityReceived: 8,
              },
            ],
          },
        },
      });

      const inv1 = await tx.invoice.create({
        data: {
          organizationId,
          vendorId: vNusantara.id,
          purchaseOrderId: po1.id,
          budgetId: capexBudget.id,
          createdById: procurement.id,
          invoiceNumber: `INV-${fiscalYear}-4101`,
          invoiceDate: businessDayAgo(2, 11),
          status: InvoiceStatus.SUBMITTED,
          matchResult: MatchResult.MATCH,
          subtotalCents: 11_600_000_000n,
          taxCents: 1_276_000_000n,
          totalCents: 12_876_000_000n,
          submittedAt: businessDayAgo(2, 11),
          items: {
            create: [
              {
                purchaseOrderItemId: po1.items[0]!.id,
                purchaseRequestItemId: prStorage.items[0]!.id,
                description: 'Rackmount NVMe Storage Node (64TB PCIe Gen5)',
                unit: 'node',
                quantityInvoiced: 8,
                unitPriceCents: 1_450_000_000n,
              },
            ],
          },
        },
      });

      // ============================================================
      // SCENARIO 2: +18.0% UNIT PRICE INFLATION ANOMALY
      // PO-2026-1002 <-> GRN-2026-502 <-> INV-2026-4102
      // ============================================================
      const po2 = await tx.purchaseOrder.create({
        data: {
          organizationId,
          vendorId: vApex.id,
          createdById: procurement.id,
          approvedById: manager.id,
          number: `PO-${fiscalYear}-1002`,
          status: PurchaseOrderStatus.FULLY_RECEIVED,
          subtotalCents: 18_000_000_000n, // Rp 180.000.000
          taxCents: 0n,
          totalCents: 18_000_000_000n,
          createdAt: new Date(now - 9 * dayMs),
          approvedAt: new Date(now - 9 * dayMs + 7_200_000),
          issuedAt: new Date(now - 8 * dayMs),
          items: {
            create: [
              {
                description: 'Precision Edge Compute Workstation (Xeon W5)',
                unit: 'unit',
                quantityOrdered: 15,
                quantityReceived: 15,
                unitPriceCents: 1_200_000_000n, // Contracted: Rp 12.000.000
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.goodsReceipt.create({
        data: {
          organizationId,
          purchaseOrderId: po2.id,
          receiptNumber: `GRN-${fiscalYear}-502`,
          receivedAt: new Date(now - 4 * dayMs),
          note: '15 workstations delivered intact to Bekasi staging dock.',
          items: {
            create: [
              {
                purchaseOrderItemId: po2.items[0]!.id,
                quantityReceived: 15,
              },
            ],
          },
        },
      });

      const inv2 = await tx.invoice.create({
        data: {
          organizationId,
          vendorId: vApex.id,
          purchaseOrderId: po2.id,
          budgetId: capexBudget.id,
          createdById: finance.id,
          invoiceNumber: `INV-${fiscalYear}-4102`,
          invoiceDate: new Date(now - 1 * dayMs),
          status: InvoiceStatus.SUBMITTED,
          matchResult: MatchResult.DISCREPANCY,
          subtotalCents: 21_240_000_000n, // Billed: Rp 212.400.000 (+Rp 32.4M!)
          taxCents: 0n,
          totalCents: 21_240_000_000n,
          submittedAt: new Date(now - 1 * dayMs),
          items: {
            create: [
              {
                purchaseOrderItemId: po2.items[0]!.id,
                description: 'Precision Edge Compute Workstation (Xeon W5)',
                unit: 'unit',
                quantityInvoiced: 15,
                unitPriceCents: 1_416_000_000n, // Billed Rp 14.160.000 (+18%!)
              },
            ],
          },
        },
      });

      // ============================================================
      // SCENARIO 3: OVER-BILLED PARTIAL DELIVERY + PRICE CREEP
      // PO-2026-1003 (20 ordered) <-> GRN-2026-503 (12 received) <-> INV-2026-4103 (20 billed @ +8%)
      // ============================================================
      const po3 = await tx.purchaseOrder.create({
        data: {
          organizationId,
          vendorId: vVanguard.id,
          createdById: procurement.id,
          approvedById: admin.id,
          number: `PO-${fiscalYear}-1003`,
          status: PurchaseOrderStatus.PARTIALLY_RECEIVED,
          subtotalCents: 19_000_000_000n, // Rp 190.000.000
          taxCents: 0n,
          totalCents: 19_000_000_000n,
          createdAt: new Date(now - 10 * dayMs),
          approvedAt: new Date(now - 10 * dayMs + 5_400_000),
          issuedAt: new Date(now - 9 * dayMs),
          items: {
            create: [
              {
                purchaseRequestItemId: prHsm.items[0]!.id,
                description: 'FIPS 140-3 Network HSM Appliance',
                unit: 'unit',
                quantityOrdered: 20,
                quantityReceived: 12,
                unitPriceCents: 950_000_000n, // Contracted: Rp 9.500.000
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.goodsReceipt.create({
        data: {
          organizationId,
          purchaseOrderId: po3.id,
          receiptNumber: `GRN-${fiscalYear}-503`,
          receivedAt: new Date(now - 2 * dayMs),
          note: 'Partial shipment: 12 of 20 HSM units arrived; 8 units on supplier backorder.',
          items: {
            create: [
              {
                purchaseOrderItemId: po3.items[0]!.id,
                quantityReceived: 12,
              },
            ],
          },
        },
      });

      const inv3 = await tx.invoice.create({
        data: {
          organizationId,
          vendorId: vVanguard.id,
          purchaseOrderId: po3.id,
          budgetId: secBudget.id,
          createdById: finance.id,
          invoiceNumber: `INV-${fiscalYear}-4103`,
          invoiceDate: new Date(now - 1 * dayMs),
          status: InvoiceStatus.DISCREPANCY,
          matchResult: MatchResult.DISCREPANCY,
          subtotalCents: 20_520_000_000n, // Billed 20 * Rp 10.260.000 = Rp 205.2M (Fair: Rp 114M -> Rp 91.2M overbilling!)
          taxCents: 0n,
          totalCents: 20_520_000_000n,
          submittedAt: new Date(now - 1 * dayMs),
          items: {
            create: [
              {
                purchaseOrderItemId: po3.items[0]!.id,
                purchaseRequestItemId: prHsm.items[0]!.id,
                description: 'FIPS 140-3 Network HSM Appliance',
                unit: 'unit',
                quantityInvoiced: 20,
                unitPriceCents: 1_026_000_000n, // +8% unit price inflation + 8 unreceived units!
              },
            ],
          },
        },
      });

      // ============================================================
      // SCENARIO 4: CLEAN APPROVED BASELINE + DUPLICATE INVOICE RESUBMISSION
      // PO-2026-1004 <-> GRN-2026-504 <-> INV-2026-4104 (Approved) + INV-2026-4104-DUP (Duplicate!)
      // ============================================================
      const po4 = await tx.purchaseOrder.create({
        data: {
          organizationId,
          vendorId: vHyperion.id,
          createdById: procurement.id,
          approvedById: finance.id,
          number: `PO-${fiscalYear}-1004`,
          status: PurchaseOrderStatus.CLOSED,
          subtotalCents: 7_400_000_000n, // Rp 74.000.000
          taxCents: 0n,
          totalCents: 7_400_000_000n,
          createdAt: businessDayAgo(15, 9),
          approvedAt: businessDayAgo(15, 10),
          issuedAt: businessDayAgo(14, 11),
          closedAt: businessDayAgo(6, 15),
          items: {
            create: [
              {
                description: 'Enterprise Telemetry Cluster Annual Subscription',
                unit: 'license',
                quantityOrdered: 1,
                quantityReceived: 1,
                unitPriceCents: 7_400_000_000n,
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.goodsReceipt.create({
        data: {
          organizationId,
          purchaseOrderId: po4.id,
          receiptNumber: `GRN-${fiscalYear}-504`,
          receivedAt: businessDayAgo(10, 14),
          note: 'Enterprise license entitlement provisioned and verified.',
          items: {
            create: [
              {
                purchaseOrderItemId: po4.items[0]!.id,
                quantityReceived: 1,
              },
            ],
          },
        },
      });

      await tx.invoice.create({
        data: {
          organizationId,
          vendorId: vHyperion.id,
          purchaseOrderId: po4.id,
          budgetId: capexBudget.id,
          createdById: finance.id,
          invoiceNumber: `INV-${fiscalYear}-4104`,
          invoiceDate: businessDayAgo(7, 11),
          status: InvoiceStatus.APPROVED,
          matchResult: MatchResult.MATCH,
          subtotalCents: 7_400_000_000n,
          taxCents: 0n,
          totalCents: 7_400_000_000n,
          submittedAt: businessDayAgo(7, 11),
          verifiedAt: new Date(now - 6 * dayMs),
          approvedAt: new Date(now - 6 * dayMs),
          matchingNotes: 'PO, goods receipt and invoice quantities/prices match.',
          items: {
            create: [
              {
                purchaseOrderItemId: po4.items[0]!.id,
                description: 'Enterprise Telemetry Cluster Annual Subscription',
                unit: 'license',
                quantityInvoiced: 1,
                unitPriceCents: 7_400_000_000n,
              },
            ],
          },
        },
      });

      const inv4Dup = await tx.invoice.create({
        data: {
          organizationId,
          vendorId: vHyperion.id,
          purchaseOrderId: po4.id,
          budgetId: capexBudget.id,
          createdById: procurement.id,
          invoiceNumber: `INV-${fiscalYear}-4104-DUP`,
          invoiceDate: new Date(now - 2 * dayMs),
          status: InvoiceStatus.SUBMITTED,
          matchResult: MatchResult.DISCREPANCY,
          subtotalCents: 7_400_000_000n,
          taxCents: 0n,
          totalCents: 7_400_000_000n,
          submittedAt: new Date(now - 2 * dayMs),
          items: {
            create: [
              {
                purchaseOrderItemId: po4.items[0]!.id,
                description: 'Enterprise Telemetry Cluster Annual Subscription',
                unit: 'license',
                quantityInvoiced: 1,
                unitPriceCents: 7_400_000_000n,
              },
            ],
          },
        },
      });

      // ============================================================
      // SCENARIO 5: SPLIT-PO THRESHOLD EVASION + UNVERIFIED VENDOR BANK & TAX ID
      // Two POs (Rp 64M + Rp 62M = Rp 126M > Rp 100M single-PO limit) within 3 days
      // ============================================================
      const po5a = await tx.purchaseOrder.create({
        data: {
          organizationId,
          vendorId: vMeridianLogistics.id,
          createdById: procurement.id,
          approvedById: manager.id,
          number: `PO-${fiscalYear}-1005A`,
          status: PurchaseOrderStatus.FULLY_RECEIVED,
          subtotalCents: 6_400_000_000n, // Rp 64.000.000
          taxCents: 0n,
          totalCents: 6_400_000_000n,
          createdAt: new Date(now - 5 * dayMs),
          approvedAt: new Date(now - 5 * dayMs + 1_800_000),
          issuedAt: new Date(now - 5 * dayMs + 3_600_000),
          items: {
            create: [
              {
                description: 'Regional Data Center Rack Freight Charter (Batch A)',
                unit: 'charter',
                quantityOrdered: 4,
                quantityReceived: 4,
                unitPriceCents: 1_600_000_000n, // Rp 16.000.000
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.purchaseOrder.create({
        data: {
          organizationId,
          vendorId: vMeridianLogistics.id,
          createdById: procurement.id,
          approvedById: manager.id,
          number: `PO-${fiscalYear}-1005B`,
          status: PurchaseOrderStatus.ISSUED,
          subtotalCents: 6_200_000_000n, // Rp 62.000.000 (Combined Rp 126M in 48h!)
          taxCents: 0n,
          totalCents: 6_200_000_000n,
          createdAt: new Date(now - 3 * dayMs),
          approvedAt: new Date(now - 3 * dayMs + 1_800_000),
          issuedAt: new Date(now - 3 * dayMs + 3_600_000),
          items: {
            create: [
              {
                description: 'Regional Data Center Rack Freight Charter (Batch B)',
                unit: 'charter',
                quantityOrdered: 4,
                quantityReceived: 0,
                unitPriceCents: 1_550_000_000n,
              },
            ],
          },
        },
      });

      await tx.goodsReceipt.create({
        data: {
          organizationId,
          purchaseOrderId: po5a.id,
          receiptNumber: `GRN-${fiscalYear}-505`,
          receivedAt: new Date(now - 2 * dayMs),
          note: '4 freight charters completed to Jakarta DC.',
          items: {
            create: [
              {
                purchaseOrderItemId: po5a.items[0]!.id,
                quantityReceived: 4,
              },
            ],
          },
        },
      });

      const inv5 = await tx.invoice.create({
        data: {
          organizationId,
          vendorId: vMeridianLogistics.id,
          purchaseOrderId: po5a.id,
          budgetId: opsBudget.id,
          createdById: procurement.id,
          invoiceNumber: `INV-${fiscalYear}-4105`,
          invoiceDate: new Date(now - 1 * dayMs),
          status: InvoiceStatus.SUBMITTED,
          matchResult: MatchResult.NOT_EVALUATED,
          subtotalCents: 6_400_000_000n,
          taxCents: 0n,
          totalCents: 6_400_000_000n,
          submittedAt: new Date(now - 1 * dayMs),
          items: {
            create: [
              {
                purchaseOrderItemId: po5a.items[0]!.id,
                description: 'Regional Data Center Rack Freight Charter (Batch A)',
                unit: 'charter',
                quantityInvoiced: 4,
                unitPriceCents: 1_600_000_000n,
              },
            ],
          },
        },
      });

      // Notifications & Immutable Audit Trail Seed
      await tx.notification.createMany({
        data: [
          {
            organizationId,
            userId: finance.id,
            type: NotificationType.INVOICE_DISCREPANCY,
            title: 'AI 3-Way Match flagged 4 high-risk invoices',
            body: 'Rp 197.600.000 in potential overbilling & duplicate exposure detected across active AP queue.',
          },
          {
            organizationId,
            userId: admin.id,
            type: NotificationType.INVOICE_DISCREPANCY,
            title: 'Split-PO threshold evasion & overbilling detected',
            body: 'Review AI 3-Way Match & Anomaly Audit workspace for 4 flagged supplier invoices.',
          },
          {
            organizationId,
            userId: manager.id,
            type: NotificationType.APPROVAL_REQUESTED,
            title: 'Purchase request awaiting manager approval',
            body: `${prPending.title} was submitted by Aria Pratama.`,
          },
        ],
      });

      await tx.auditLog.createMany({
        data: [
          {
            organizationId,
            actorId: procurement.id,
            action: 'ISSUE_PURCHASE_ORDER',
            entityType: 'PurchaseOrder',
            entityId: po1.id,
            newValueJson: { number: po1.number, status: 'ISSUED' },
            createdAt: new Date(now - 7 * dayMs),
          },
          {
            organizationId,
            actorId: procurement.id,
            action: 'CREATE_INVOICE',
            entityType: 'Invoice',
            entityId: inv1.id,
            newValueJson: {
              invoiceNumber: inv1.invoiceNumber,
              totalCents: inv1.totalCents.toString(),
            },
            createdAt: new Date(now - 2 * dayMs),
          },
          {
            organizationId,
            actorId: finance.id,
            action: 'CREATE_INVOICE',
            entityType: 'Invoice',
            entityId: inv2.id,
            newValueJson: {
              invoiceNumber: inv2.invoiceNumber,
              totalCents: inv2.totalCents.toString(),
            },
            createdAt: new Date(now - 1 * dayMs),
          },
          {
            organizationId,
            actorId: finance.id,
            action: 'CREATE_INVOICE',
            entityType: 'Invoice',
            entityId: inv3.id,
            newValueJson: {
              invoiceNumber: inv3.invoiceNumber,
              totalCents: inv3.totalCents.toString(),
            },
            createdAt: new Date(now - 1 * dayMs),
          },
          {
            organizationId,
            actorId: procurement.id,
            action: 'CREATE_INVOICE',
            entityType: 'Invoice',
            entityId: inv4Dup.id,
            newValueJson: {
              invoiceNumber: inv4Dup.invoiceNumber,
              totalCents: inv4Dup.totalCents.toString(),
            },
            createdAt: new Date(now - 2 * dayMs),
          },
          {
            organizationId,
            actorId: procurement.id,
            action: 'CREATE_INVOICE',
            entityType: 'Invoice',
            entityId: inv5.id,
            newValueJson: {
              invoiceNumber: inv5.invoiceNumber,
              totalCents: inv5.totalCents.toString(),
            },
            createdAt: new Date(now - 1 * dayMs),
          },
        ],
      });

      return finance.id;
    },
    { maxWait: 15_000, timeout: 45_000 },
    );

    // Pre-compute and persist 3-Way Match Audits for all 6 demo invoices
    await this.matchAudit.seedAuditsForOrganization(
      organizationId,
      financeUserId,
    );

    await this.audit.record({
      organizationId,
      actorId: financeUserId,
      action: 'SEED_DEMO_WORKSPACE',
      entityType: 'Organization',
      entityId: organizationId,
      newValue: {
        organizationSlug: DEMO_ORG_SLUG,
        seededInvoices: 6,
      },
    });
  }
}
