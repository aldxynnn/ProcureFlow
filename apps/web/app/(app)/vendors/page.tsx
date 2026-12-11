'use client';

import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../lib/auth';
import { api } from '../../../lib/api';
import { PageHeader } from '../../../components/page-header';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import {
  BuildingIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from '../../../components/icons';

export default function VendorsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);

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
      setShowForm(false);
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
        action={
          canManage ? (
            <button
              type="button"
              className="pf-btn pf-btn-primary"
              aria-expanded={showForm}
              onClick={() => setShowForm((v) => !v)}
            >
              {showForm ? <XIcon size={14} /> : <PlusIcon size={14} />}
              <span>{showForm ? 'Close form' : 'Add supplier'}</span>
            </button>
          ) : null
        }
      />

      {canManage && showForm ? (
        <section className="pf-panel mb-5 p-5">
          <div className="flex items-start justify-between gap-3 border-b border-line-subtle pb-3.5">
            <div>
              <h2 className="pf-card-title">Add supplier</h2>
              <p className="pf-card-subtitle">
                Create a supplier master record for RFQs, POs, and 3-way
                matching.
              </p>
            </div>
            <button
              type="button"
              className="pf-icon-btn"
              aria-label="Close add supplier panel"
              onClick={() => setShowForm(false)}
            >
              <XIcon size={15} />
            </button>
          </div>

          <form
            className="mt-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (legalName.trim()) m.mutate();
            }}
          >
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
              <label className="pf-field">
                <span>Legal name</span>
                <input
                  required
                  className="pf-input"
                  placeholder="PT Karya Mandiri"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                />
              </label>
              <label className="pf-field">
                <span>Display name</span>
                <input
                  className="pf-input"
                  placeholder="Karya Mandiri"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </label>
              <label className="pf-field">
                <span>Tax ID (NPWP)</span>
                <input
                  className="pf-input pf-mono"
                  placeholder="01.234.567.8-012.000"
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                />
              </label>
              <label className="pf-field">
                <span>Primary email</span>
                <input
                  className="pf-input"
                  type="email"
                  placeholder="billing@supplier.co.id"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="pf-field">
                <span>Primary contact</span>
                <input
                  className="pf-input"
                  placeholder="Account representative"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                />
              </label>
            </div>

            <button
              type="submit"
              className="pf-btn pf-btn-primary mt-4"
              disabled={!legalName.trim() || m.isPending}
            >
              <BuildingIcon size={14} />
              <span>{m.isPending ? 'Saving…' : 'Create vendor'}</span>
            </button>
          </form>

          {m.error ? (
            <div className="mt-3">
              <ErrorNotice message={m.error.message} />
            </div>
          ) : null}
        </section>
      ) : null}

      {!canManage ? (
        <div className="pf-notice pf-notice-info mb-5">
          <div>
            <strong>Read-only supplier directory</strong>
            <p>
              Supplier creation and lifecycle governance belong to Procurement
              and Administration.
            </p>
          </div>
        </div>
      ) : null}

      <section className="pf-metric-strip pf-metric-strip-3 mb-5">
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Total suppliers</div>
          <div className="pf-metric-value">{vendors.length}</div>
          <div className="pf-metric-note">Active in this workspace</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Compliance verified</div>
          <div className="pf-metric-value text-success">{verifiedCount}</div>
          <div className="pf-metric-note">Tax ID &amp; remittance verified</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Review needed</div>
          <div
            className={`pf-metric-value ${
              reviewCount > 0 ? 'text-warning' : ''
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
        <div className="flex flex-col gap-3 border-b border-line-subtle px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="pf-card-title">Supplier directory</h2>
            <p className="pf-card-subtitle">
              Search by vendor name, legal entity, or email.
            </p>
          </div>
          <label className="relative w-full sm:w-[240px]">
            <SearchIcon
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-tertiary"
            />
            <input
              className="pf-input pl-8 text-sm"
              placeholder="Search vendors…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search vendors"
            />
          </label>
        </div>

        {q.isLoading ? (
          <div className="space-y-3 p-5">
            <div className="pf-skeleton h-10" />
            <div className="pf-skeleton h-10" />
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
          <Table flat>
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
                    <div className="font-semibold text-ink">
                      {v.displayName}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-tertiary">
                      {v.legalName}
                    </div>
                  </Td>
                  <Td>
                    <div className="pf-mono text-xs font-medium text-ink">
                      {v.taxId ?? 'Missing Tax ID'}
                    </div>
                    <div
                      className={`mt-0.5 text-xs ${
                        v.bankAccountVerified === false
                          ? 'font-semibold text-danger'
                          : 'text-ink-tertiary'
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
                    <div className="text-ink">{v.email ?? '—'}</div>
                    {v.contacts?.[0]?.name ? (
                      <div className="mt-0.5 text-xs text-ink-tertiary">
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
