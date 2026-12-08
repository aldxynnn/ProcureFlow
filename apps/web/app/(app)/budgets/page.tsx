'use client';

import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { PageHeader } from '../../../components/page-header';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { PlusIcon, WalletIcon } from '../../../components/icons';
import { formatCurrency } from '../../../lib/format';

export default function BudgetsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ['budgets'],
    queryFn: api.budgets,
  });

  const org = useQuery({
    queryKey: ['organization'],
    queryFn: api.organization,
  });

  const [name, setName] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [amount, setAmount] = useState('');
  const [departmentId, setDepartmentId] = useState('');

  const create = useMutation({
    mutationFn: () =>
      api.createBudget({
        name: name.trim(),
        fiscalYear: Number(year),
        allocatedAmount: Number(amount),
        departmentId: departmentId || undefined,
      }),
    onSuccess: async () => {
      setName('');
      setAmount('');
      setDepartmentId('');
      await qc.invalidateQueries({ queryKey: ['budgets'] });
    },
  });

  const rows = q.data ?? [];

  const allocated = rows.reduce(
    (sum: number, budget: any) => sum + Number(budget.allocatedCents ?? 0),
    0,
  );
  const committed = rows.reduce(
    (sum: number, budget: any) => sum + Number(budget.committedCents ?? 0),
    0,
  );
  const verified = rows.reduce(
    (sum: number, budget: any) => sum + Number(budget.verifiedCents ?? 0),
    0,
  );
  const available = Math.max(0, allocated - committed - verified);

  const verifiedPortfolioPct = allocated
    ? Math.min(100, (verified / allocated) * 100)
    : 0;
  const committedPortfolioPct = allocated
    ? Math.min(100 - verifiedPortfolioPct, (committed / allocated) * 100)
    : 0;
  const pct = allocated
    ? Math.min(100, Math.round(((committed + verified) / allocated) * 100))
    : 0;

  const canCreate =
    user?.role === 'MANAGER' ||
    user?.role === 'FINANCE' ||
    user?.role === 'ADMIN';

  return (
    <div className="max-w-[1380px]">
      <PageHeader
        eyebrow="Master data · Spend Control"
        title="Budgets"
        description="Operational allocations tracking committed purchase orders and verified invoice spend under PostgreSQL row locks."
      />

      {canCreate ? (
        <section className="pf-panel mb-5 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="pf-card-title">Create budget</h2>
              <p className="pf-card-subtitle">
                Define a fiscal allocation before purchase orders commit funds.
              </p>
            </div>
            <span className="pf-step-dot">
              <PlusIcon size={13} />
            </span>
          </div>

          <form
            className="mt-4 grid gap-3 md:grid-cols-[1.5fr_.6fr_1fr_1fr_auto]"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <input
              required
              className="pf-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="FY operating budget"
            />
            <input
              required
              className="pf-input pf-num"
              type="number"
              min={2000}
              max={2200}
              value={year}
              onChange={(e) => setYear(e.target.value)}
            />
            <input
              required
              className="pf-input pf-num"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Allocated IDR"
            />
            <select
              className="pf-input"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
            >
              <option value="">Organization-wide</option>
              {org.data?.departments?.map((d: any) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="pf-btn pf-btn-primary"
              disabled={!name.trim() || !amount || create.isPending}
            >
              {create.isPending ? 'Creating…' : 'Create'}
            </button>
          </form>

          {create.error ? (
            <div className="mt-3">
              <ErrorNotice message={create.error.message} />
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="pf-metric-strip pf-metric-strip-4 mb-5">
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Allocated</div>
          <div className="pf-metric-value">{formatCurrency(allocated)}</div>
          <div className="pf-metric-note">Total visible allocation</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Committed</div>
          <div className="pf-metric-value text-[#B54708]">
            {formatCurrency(committed)}
          </div>
          <div className="pf-metric-note">Active PO commitments</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Verified</div>
          <div className="pf-metric-value text-[#086646]">
            {formatCurrency(verified)}
          </div>
          <div className="pf-metric-note">Approved invoice spend</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Available</div>
          <div className="pf-metric-value">{formatCurrency(available)}</div>
          <div className="pf-metric-note">Remaining spend capacity</div>
        </div>
      </section>

      <section className="pf-panel mb-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="pf-card-title">Portfolio utilization</h2>
            <p className="pf-card-subtitle">
              Verified invoice spend (veridian) plus open PO commitments
              (amber) against total allocation.
            </p>
          </div>
          <div className="pf-num text-[20px] font-semibold tracking-[-0.025em] text-[#111315]">
            {pct}%
          </div>
        </div>

        <div className="mt-3.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#EFEFEA]">
          <span
            className="h-full bg-[#086646]"
            style={{ width: `${verifiedPortfolioPct}%` }}
          />
          <span
            className="h-full bg-[#D97706]"
            style={{ width: `${committedPortfolioPct}%` }}
          />
        </div>
      </section>

      {q.error ? (
        <ErrorNotice message={q.error.message} />
      ) : q.isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="pf-panel p-5">
            <div className="pf-skeleton h-32 rounded" />
          </div>
          <div className="pf-panel p-5">
            <div className="pf-skeleton h-32 rounded" />
          </div>
        </div>
      ) : !rows.length ? (
        <EmptyNotice>No budgets have been configured.</EmptyNotice>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((b: any) => {
            const a = Number(b.allocatedCents ?? 0);
            const c = Number(b.committedCents ?? 0);
            const v = Number(b.verifiedCents ?? 0);
            const budgetAvailable = Math.max(0, a - c - v);
            const vPct = a ? Math.min(100, (v / a) * 100) : 0;
            const cPct = a ? Math.min(100 - vPct, (c / a) * 100) : 0;
            const budgetPercentage = a
              ? Math.min(100, Math.round(((c + v) / a) * 100))
              : 0;

            return (
              <div key={b.id} className="pf-panel p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="pf-card-title truncate">{b.name}</h3>
                    <p className="pf-card-subtitle pf-num">
                      FY {b.fiscalYear}
                      {b.department
                        ? ` · ${b.department.name}`
                        : ' · Organization-wide'}
                    </p>
                  </div>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] border border-[#E4E4E0] bg-[#FAF9F7] text-[#4A4F55]">
                    <WalletIcon size={14} />
                  </span>
                </div>

                <div className="mt-5 flex items-end justify-between gap-4">
                  <div>
                    <div className="pf-num text-[22px] font-semibold tracking-[-0.03em] text-[#111315]">
                      {formatCurrency(budgetAvailable)}
                    </div>
                    <div className="pf-num mt-0.5 text-[12px] text-[#6E737A]">
                      available of {formatCurrency(a)}
                    </div>
                  </div>

                  <span className="pf-num rounded-[5px] border border-[#E4E4E0] bg-[#FAF9F7] px-2 py-0.5 text-[12px] font-semibold text-[#111315]">
                    {budgetPercentage}% used
                  </span>
                </div>

                <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[#EFEFEA]">
                  <span
                    className="h-full bg-[#086646]"
                    style={{ width: `${vPct}%` }}
                  />
                  <span
                    className="h-full bg-[#D97706]"
                    style={{ width: `${cPct}%` }}
                  />
                </div>

                <div className="pf-num mt-4 grid grid-cols-3 gap-3 border-t border-[#EFEFEA] pt-3.5 text-[12px]">
                  <div>
                    <div className="pf-label">Committed</div>
                    <div className="mt-1 font-semibold text-[#B54708]">
                      {formatCurrency(c)}
                    </div>
                  </div>
                  <div>
                    <div className="pf-label">Verified</div>
                    <div className="mt-1 font-semibold text-[#086646]">
                      {formatCurrency(v)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="pf-label">Available</div>
                    <div className="mt-1 font-semibold text-[#111315]">
                      {formatCurrency(budgetAvailable)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
