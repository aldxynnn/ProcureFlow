import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApprovalDecision,
  NotificationType,
  PurchaseRequestStatus,
  Role,
} from '@prisma/client';
import { hash } from 'bcryptjs';
import { PrismaService } from '../../common/database/prisma.service';
import { AuditService } from '../audit/audit.service';

export interface CreateWorkspaceInput {
  organizationName: string;
  organizationSlug: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  departmentName: string;
  departmentCode: string;
  includeSampleData?: boolean;
}

export interface StarterAccountSummary {
  role: Role;
  name: string;
  email: string;
}

@Injectable()
export class SetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  isRegistrationEnabled(): boolean {
    return (
      this.config
        .get<string>('ALLOW_PUBLIC_REGISTRATION')
        ?.trim()
        .toLowerCase() !== 'false'
    );
  }

  async status() {
    const registrationEnabled = this.isRegistrationEnabled();
    try {
      return {
        initialized: (await this.prisma.organization.count()) > 0,
        registrationEnabled,
      };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      try {
        return {
          initialized: (await this.prisma.organization.count()) > 0,
          registrationEnabled,
        };
      } catch {
        return {
          initialized: true,
          registrationEnabled,
        };
      }
    }
  }

  async initialize(body: CreateWorkspaceInput) {
    const existingOrgs = await this.prisma.organization.count();
    if (existingOrgs > 0 && !this.isRegistrationEnabled()) {
      throw new ForbiddenException('Public workspace registration is disabled');
    }

    const organizationName = body.organizationName.trim();
    const organizationSlug = body.organizationSlug.trim().toLowerCase();
    if (organizationSlug === 'meridian-enterprise-demo') {
      throw new ConflictException(
        'Organization slug is reserved for Demo Mode. Please choose another slug.',
      );
    }
    const adminName = body.adminName.trim();
    const adminEmail = body.adminEmail.trim().toLowerCase();
    const departmentName = body.departmentName.trim();
    const departmentCode = body.departmentCode.trim().toUpperCase();
    if (
      !organizationName ||
      !organizationSlug ||
      !adminName ||
      !adminEmail ||
      !departmentName ||
      !departmentCode
    ) {
      throw new BadRequestException('All workspace setup fields are required');
    }

    const passwordHash = await hash(body.adminPassword, 12);

    const created = await this.prisma.$transaction(async (tx) => {
      if (!this.isRegistrationEnabled() && (await tx.organization.count()) > 0) {
        throw new ForbiddenException('Public workspace registration is disabled');
      }

      let organization;
      try {
        organization = await tx.organization.create({
          data: { name: organizationName, slug: organizationSlug },
        });
      } catch (error) {
        if ((error as { code?: string })?.code === 'P2002') {
          throw new ConflictException(
            'Organization slug is already in use. Please choose another slug.',
          );
        }
        throw error;
      }

      const department = await tx.department.create({
        data: {
          organizationId: organization.id,
          name: departmentName,
          code: departmentCode,
        },
      });

      const admin = await tx.user.create({
        data: {
          organizationId: organization.id,
          departmentId: department.id,
          name: adminName,
          email: adminEmail,
          passwordHash,
          role: Role.ADMIN,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          organizationId: true,
          departmentId: true,
        },
      });

      const starterAccounts: StarterAccountSummary[] = [];

      if (body.includeSampleData === true) {
        const secondaryDepartment = await tx.department.create({
          data: {
            organizationId: organization.id,
            name: departmentCode !== 'OPS' ? 'Operations' : 'Finance',
            code: departmentCode !== 'OPS' ? 'OPS' : 'FIN',
          },
        });

        const manager = await tx.user.create({
          data: {
            organizationId: organization.id,
            departmentId: department.id,
            name: 'Rina Kusuma',
            email: `manager@${organizationSlug}.example.com`,
            passwordHash,
            role: Role.MANAGER,
          },
        });

        const employee = await tx.user.create({
          data: {
            organizationId: organization.id,
            departmentId: department.id,
            managerId: manager.id,
            name: 'Dimas Pratama',
            email: `employee@${organizationSlug}.example.com`,
            passwordHash,
            role: Role.EMPLOYEE,
          },
        });

        const procurement = await tx.user.create({
          data: {
            organizationId: organization.id,
            departmentId: secondaryDepartment.id,
            name: 'Siti Rahma',
            email: `procurement@${organizationSlug}.example.com`,
            passwordHash,
            role: Role.PROCUREMENT,
          },
        });

        const finance = await tx.user.create({
          data: {
            organizationId: organization.id,
            departmentId: secondaryDepartment.id,
            name: 'Budi Santoso',
            email: `finance@${organizationSlug}.example.com`,
            passwordHash,
            role: Role.FINANCE,
          },
        });

        starterAccounts.push(
          { role: manager.role, name: manager.name, email: manager.email },
          { role: employee.role, name: employee.name, email: employee.email },
          {
            role: procurement.role,
            name: procurement.name,
            email: procurement.email,
          },
          { role: finance.role, name: finance.name, email: finance.email },
        );

        const fiscalYear = new Date().getFullYear();
        const deptBudget = await tx.budget.create({
          data: {
            organizationId: organization.id,
            departmentId: department.id,
            name: `${departmentName} Operating Budget`,
            fiscalYear,
            allocatedCents: 25000000000n,
          },
        });

        await tx.budget.create({
          data: {
            organizationId: organization.id,
            departmentId: null,
            name: 'General Operating Spend',
            fiscalYear,
            allocatedCents: 50000000000n,
          },
        });

        const starterVendors = [
          {
            legalName: 'PT Nusantara Teknologi Mandiri',
            displayName: 'Nusantara Tech',
            email: 'sales@nusantaratech.example.com',
            phone: '+62 21 555 0101',
            contactName: 'Andi Wijaya',
            contactRole: 'Enterprise Account Lead',
          },
          {
            legalName: 'PT Prima Solusi Industri',
            displayName: 'Prima Industri',
            email: 'quotes@primaindustri.example.com',
            phone: '+62 21 555 0142',
            contactName: 'Maya Lestari',
            contactRole: 'Commercial Manager',
          },
          {
            legalName: 'CV Karya Digital Utama',
            displayName: 'Karya Digital',
            email: 'bids@karyadigital.example.com',
            phone: '+62 21 555 0188',
            contactName: 'Hendra Gunawan',
            contactRole: 'Sales Representative',
          },
        ];

        for (const vendor of starterVendors) {
          await tx.vendor.create({
            data: {
              organizationId: organization.id,
              legalName: vendor.legalName,
              displayName: vendor.displayName,
              email: vendor.email,
              phone: vendor.phone,
              contacts: {
                create: [
                  {
                    name: vendor.contactName,
                    email: vendor.email,
                    phone: vendor.phone,
                    roleTitle: vendor.contactRole,
                  },
                ],
              },
            },
          });
        }

        const now = Date.now();
        const pendingPr = await tx.purchaseRequest.create({
          data: {
            organizationId: organization.id,
            departmentId: department.id,
            budgetId: deptBudget.id,
            requesterId: employee.id,
            title: 'Workstation & Monitor Refresh',
            justification:
              'Provision standard workstations and displays for incoming team members.',
            neededBy: new Date(now + 14 * 86400000),
            status: PurchaseRequestStatus.PENDING_APPROVAL,
            submittedAt: new Date(now),
            items: {
              create: [
                {
                  description: 'Developer Laptop 14-inch (32GB / 1TB)',
                  unit: 'unit',
                  quantity: 3,
                  estimatedUnitPriceCents: 1850000000n,
                },
              ],
            },
          },
        });

        await tx.notification.create({
          data: {
            organizationId: organization.id,
            userId: manager.id,
            type: NotificationType.APPROVAL_REQUESTED,
            title: 'Purchase request needs approval',
            body: `${pendingPr.title} is waiting for your review.`,
          },
        });

        const approvedPr = await tx.purchaseRequest.create({
          data: {
            organizationId: organization.id,
            departmentId: department.id,
            budgetId: deptBudget.id,
            requesterId: employee.id,
            title: 'Office Network Infrastructure Upgrade',
            justification:
              'Upgrade core office switching and Wi-Fi access points for higher reliability.',
            neededBy: new Date(now + 21 * 86400000),
            status: PurchaseRequestStatus.APPROVED,
            submittedAt: new Date(now - 3600000),
            approvedAt: new Date(now - 1800000),
            items: {
              create: [
                {
                  description: 'Managed PoE+ Gigabit Switch (24-Port)',
                  unit: 'unit',
                  quantity: 2,
                  estimatedUnitPriceCents: 1200000000n,
                },
              ],
            },
          },
        });

        await tx.approval.create({
          data: {
            organizationId: organization.id,
            purchaseRequestId: approvedPr.id,
            approverId: manager.id,
            decision: ApprovalDecision.APPROVED,
            comment: 'Approved within department operating budget.',
          },
        });
      }

      return { organization, department, admin, starterAccounts };
    });

    await this.audit.record({
      organizationId: created.organization.id,
      actorId: created.admin.id,
      action: 'CREATE_WORKSPACE',
      entityType: 'Organization',
      entityId: created.organization.id,
      newValue: {
        name: created.organization.name,
        slug: created.organization.slug,
        includeSampleData: Boolean(body.includeSampleData),
      },
    });

    return created;
  }
}
