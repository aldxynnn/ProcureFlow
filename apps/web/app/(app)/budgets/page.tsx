'use client';
import { useLanguage } from '../../../components/language';

import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { Ribbons } from '../../../components/ribbons';
import { PageHeader } from '../../../components/page-header';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { PlusIcon, WalletIcon, XIcon } from '../../../components/icons';
import { formatCurrency } from '../../../lib/format';

export default function BudgetsPage() {
  const { tr } = useLanguage();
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

  const [showForm, setShowForm] = useState(false);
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
      setShowForm(false);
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
        eyebrow={tr('Spend control')}
        title={tr('Budgets')}
        description={tr(
          'Track spending, open commitments and available funds by department.',
        )}
        action={
          canCreate ? (
            <button
              type="button"
              className="pf-btn pf-btn-primary"
              aria-expanded={showForm}
              onClick={() => setShowForm((v) => !v)}
            >
              {showForm ? <XIcon size={14} /> : <PlusIcon size={14} />}
              <span>{showForm ? tr('Close form') : tr('New budget')}</span>
            </button>
          ) : null
        }
      />

      {canCreate && showForm ? (
        <section className="pf-panel mb-5 p-5">
          <div className="flex items-start justify-between gap-3 border-b border-line-subtle pb-3.5">
            <div>
              <h2 className="pf-card-title">{tr('Create budget')}</h2>
              <p className="pf-card-subtitle">
                {tr(
                  'Define a fiscal allocation before purchase orders commit funds.',
                )}
              </p>
            </div>
            <button
              type="button"
              className="pf-icon-btn"
              aria-label={tr('Close create budget panel')}
              onClick={() => setShowForm(false)}
            >
              <XIcon size={15} />
            </button>
          </div>

          <form
            className="mt-4 grid gap-3 md:grid-cols-[1.5fr_.65fr_1fr_1fr_auto] md:items-end"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <label className="pf-field">
              <span>{tr('Budget name')}</span>
              <input
                required
                className="pf-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr('FY operating budget')}
              />
            </label>
            <label className="pf-field">
              <span>{tr('Fiscal year')}</span>
              <input
                required
                className="pf-input pf-num"
                type="number"
                min={2000}
                max={2200}
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </label>
            <label className="pf-field">
              <span>{tr('Allocated amount (IDR)')}</span>
              <input
                required
                className="pf-input pf-num"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="500000000"
              />
            </label>
            <label className="pf-field">
              <span>{tr('Department scope')}</span>
              <select
                className="pf-input"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                <option value="">{tr('Organization-wide')}</option>
                {org.data?.departments?.map((d: any) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="pf-btn pf-btn-primary"
              disabled={!name.trim() || !amount || create.isPending}
            >
              {create.isPending ? tr('Creating…') : tr('Create budget')}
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
          <Ribbons compact />
          <div className="pf-metric-label">{tr('Allocated')}</div>
          <div className="pf-metric-value">{formatCurrency(allocated)}</div>
          <div className="pf-metric-note">{tr('Total visible allocation')}</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">{tr('Committed')}</div>
          <div className="pf-metric-value text-warning">
            {formatCurrency(committed)}
          </div>
          <div className="pf-metric-note">{tr('Active PO commitments')}</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">{tr('Verified')}</div>
          <div className="pf-metric-value text-accent">
            {formatCurrency(verified)}
          </div>
          <div className="pf-metric-note">{tr('Approved invoice spend')}</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">{tr('Available')}</div>
          <div className="pf-metric-value">{formatCurrency(available)}</div>
          <div className="pf-metric-note">{tr('Remaining spend capacity')}</div>
        </div>
      </section>

      <section className="pf-panel mb-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="pf-card-title">{tr('Portfolio utilization')}</h2>
            <p className="pf-card-subtitle">
              {tr(
                'Verified invoice spend plus open PO commitments against total fiscal allocation.',
              )}
            </p>
          </div>
          <div className="pf-num text-lg font-semibold tracking-[-0.025em] text-ink">
            {pct}%
          </div>
        </div>

        <div className="pf-bar-track mt-3.5">
          <span
            className="h-full bg-accent"
            style={{ width: `${verifiedPortfolioPct}%` }}
          />
          <span
            className="h-full bg-commit"
            style={{ width: `${committedPortfolioPct}%` }}
          />
        </div>
      </section>

      {q.error ? (
        <ErrorNotice message={q.error.message} />
      ) : q.isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="pf-panel p-5">
            <div className="pf-skeleton h-32" />
          </div>
          <div className="pf-panel p-5">
            <div className="pf-skeleton h-32" />
          </div>
        </div>
      ) : !rows.length ? (
        <EmptyNotice>{tr('No budgets have been configured.')}</EmptyNotice>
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
              <div key={b.id} className="pf-budget pf-panel min-w-0 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="pf-card-title truncate">{b.name}</h3>
                    <p className="pf-card-subtitle pf-num">
                      {tr('FY')} {b.fiscalYear}
                      {b.department
                        ? ` · ${b.department.name}`
                        : tr(' · Organization-wide')}
                    </p>
                  </div>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-line bg-subtle text-ink-secondary">
                    <WalletIcon size={15} />
                  </span>
                </div>

                <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="pf-num text-xl font-semibold tracking-[-0.025em] text-ink">
                      {formatCurrency(budgetAvailable)}
                    </div>
                    <div className="pf-num mt-0.5 text-xs text-ink-tertiary">
                      {tr('available of')} {formatCurrency(a)}
                    </div>
                  </div>

                  <span className="pf-mono rounded-sm border border-line bg-subtle px-2 py-0.5 text-xs font-semibold text-ink">
                    {budgetPercentage}
                    {tr('% used')}
                  </span>
                </div>

                <div className="pf-bar-track mt-3">
                  <span
                    className="h-full bg-accent"
                    style={{ width: `${vPct}%` }}
                  />
                  <span
                    className="h-full bg-commit"
                    style={{ width: `${cPct}%` }}
                  />
                </div>

                <div className="pf-budget-values pf-num mt-4 grid grid-cols-3 gap-3 border-t border-line-subtle pt-3.5 text-xs">
                  <div>
                    <div className="pf-label">{tr('Committed')}</div>
                    <div className="mt-1 font-semibold text-warning">
                      {formatCurrency(c)}
                    </div>
                  </div>
                  <div>
                    <div className="pf-label">{tr('Verified')}</div>
                    <div className="mt-1 font-semibold text-accent">
                      {formatCurrency(v)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="pf-label">{tr('Available')}</div>
                    <div className="mt-1 font-semibold text-ink">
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
