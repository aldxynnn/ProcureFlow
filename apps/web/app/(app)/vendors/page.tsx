'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../lib/auth';
import { api } from '../../../lib/api';
import { PageHeader } from '../../../components/page-header';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { BuildingIcon, PlusIcon, SearchIcon } from '../../../components/icons';

export default function VendorsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const q = useQuery({
    queryKey: ['vendors', search],
    queryFn: () => api.vendors(search),
  });

  const [legalName, setLegalName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [email, setEmail] = useState('');
  const [contact, setContact] = useState('');

  const canManage = user?.role === 'PROCUREMENT' || user?.role === 'ADMIN';

  const m = useMutation({
    mutationFn: () =>
      api.createVendor({
        legalName: legalName.trim(),
        displayName: (displayName || legalName).trim(),
        taxId: taxId.trim() || undefined,
        email: email.trim() || undefined,
        contact: contact.trim()
          ? { name: contact.trim(), email: email.trim() || undefined }
          : undefined,
      }),
    onSuccess: async () => {
      setLegalName('');
      setDisplayName('');
      setTaxId('');
      setEmail('');
      setContact('');
      await qc.invalidateQueries({ queryKey: ['vendors'] });
    },
  });

  const vendors = q.data ?? [];
  const verifiedCount = vendors.filter(
    (v: any) => v.isActive && v.taxId && v.bankAccountVerified !== false,
  ).length;
  const reviewCount = vendors.filter(
    (v: any) => !v.isActive || v.bankAccountVerified === false || !v.taxId,
  ).length;

  return (
    <div className="max-w-[1380px]">
      <PageHeader
        eyebrow="Master data · Supplier Directory"
        title="Vendors"
        description={
          canManage
            ? 'Maintain supplier master records, NPWP tax IDs, and remittance verification status for sourcing and 3-way invoice matching.'
            : 'Review supplier compliance, NPWP tax IDs, and remittance verification status.'
        }
      />

      {canManage ? (
        <section className="pf-panel mb-5 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="pf-card-title">Add supplier</h2>
              <p className="pf-card-subtitle">
                Create a supplier master record for RFQs, POs, and 3-way
                matching.
              </p>
            </div>
            <span className="pf-step-dot">
              <PlusIcon size={13} />
            </span>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-5">
            <input
              className="pf-input"
              placeholder="Legal name"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
            />
            <input
              className="pf-input"
              placeholder="Display name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
            <input
              className="pf-input pf-mono"
              placeholder="Tax ID (NPWP)"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
            />
            <input
              className="pf-input"
              type="email"
              placeholder="Primary email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              className="pf-input"
              placeholder="Primary contact"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="pf-btn pf-btn-primary mt-3"
            disabled={!legalName.trim() || m.isPending}
            onClick={() => m.mutate()}
          >
            <BuildingIcon size={13} />
            <span>{m.isPending ? 'Saving…' : 'Create vendor'}</span>
          </button>

          {m.error ? (
            <div className="mt-3">
              <ErrorNotice message={m.error.message} />
            </div>
          ) : null}
        </section>
      ) : (
        <div className="pf-notice pf-notice-info mb-5">
          <div>
            <strong>Read-only supplier directory</strong>
            <p>
              Supplier creation and lifecycle governance belong to Procurement
              and Administration.
            </p>
          </div>
        </div>
      )}

      <section className="pf-metric-strip pf-metric-strip-3 mb-5">
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Total suppliers</div>
          <div className="pf-metric-value">{vendors.length}</div>
          <div className="pf-metric-note">Active in this workspace</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Compliance verified</div>
          <div className="pf-metric-value text-[#086646]">
            {verifiedCount}
          </div>
          <div className="pf-metric-note">Tax ID &amp; remittance verified</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Review needed</div>
          <div
            className={`pf-metric-value ${
              reviewCount > 0 ? 'text-[#B54708]' : ''
            }`}
          >
            {reviewCount}
          </div>
          <div className="pf-metric-note">
            Missing Tax ID or unverified bank
          </div>
        </div>
      </section>

      <section className="pf-panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#EFEFEA] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="pf-card-title">Supplier directory</h2>
            <p className="pf-card-subtitle">
              Search by vendor name, legal entity, or email.
            </p>
          </div>
          <label className="relative w-full sm:w-[240px]">
            <SearchIcon
              size={13}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6E737A]"
            />
            <input
              className="pf-input !py-1.5 pl-8 text-[12.5px]"
              placeholder="Search vendors…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search vendors"
            />
          </label>
        </div>

        {q.isLoading ? (
          <div className="space-y-3 p-5">
            <div className="pf-skeleton h-10 rounded" />
            <div className="pf-skeleton h-10 rounded" />
          </div>
        ) : q.error ? (
          <div className="p-4">
            <ErrorNotice message={q.error.message} />
          </div>
        ) : !vendors.length ? (
          <div className="p-5">
            <EmptyNotice>No vendors match the current search.</EmptyNotice>
          </div>
        ) : (
          <Table className="rounded-none border-0">
            <thead>
              <tr>
                <Th>Vendor</Th>
                <Th>Tax ID &amp; Remittance</Th>
                <Th>Contact</Th>
                <Th>Phone</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {vendors.map((v: any) => (
                <tr key={v.id}>
                  <Td>
                    <div className="font-semibold text-[#111315]">
                      {v.displayName}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-[#6E737A]">
                      {v.legalName}
                    </div>
                  </Td>
                  <Td>
                    <div className="pf-mono text-[12px] font-medium text-[#111315]">
                      {v.taxId ?? 'Missing Tax ID'}
                    </div>
                    <div
                      className={`mt-0.5 text-[11.5px] ${
                        v.bankAccountVerified === false
                          ? 'font-semibold text-[#B42318]'
                          : 'text-[#6E737A]'
                      }`}
                    >
                      {v.bankAccountMasked
                        ? `${v.bankAccountMasked} · ${
                            v.bankAccountVerified === false
                              ? 'Unverified'
                              : 'Verified'
                          }`
                        : 'Standard AP account'}
                    </div>
                  </Td>
                  <Td>
                    <div className="text-[#111315]">{v.email ?? '—'}</div>
                    {v.contacts?.[0]?.name ? (
                      <div className="mt-0.5 text-[11.5px] text-[#6E737A]">
                        {v.contacts[0].name}
                      </div>
                    ) : null}
                  </Td>
                  <Td className="pf-num whitespace-nowrap">{v.phone ?? '—'}</Td>
                  <Td>
                    <StatusBadge
                      value={
                        !v.isActive
                          ? 'INACTIVE'
                          : v.bankAccountVerified === false || !v.taxId
                            ? 'REVIEW_NEEDED'
                            : 'ACTIVE'
                      }
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
    </div>
  );
}
