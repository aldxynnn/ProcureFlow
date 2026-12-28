'use client';
import { useLanguage } from '../../../../components/language';

import { FormEvent, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '../../../../lib/api';
import { useAuth } from '../../../../lib/auth';
import { PageHeader } from '../../../../components/page-header';
import { ErrorNotice } from '../../../../components/notice';
import { PlusIcon, XIcon } from '../../../../components/icons';
import { formatCurrency } from '../../../../lib/format';

const emptyItem = {
  description: '',
  unit: 'ea',
  quantity: '1',
  estimatedUnitPrice: '',
  notes: '',
};

export default function NewRequestPage() {
  const { tr } = useLanguage();
  const router = useRouter();
  const { user } = useAuth();

  const org = useQuery({
    queryKey: ['organization'],
    queryFn: api.organization,
  });

  const budgets = useQuery({
    queryKey: ['budgets'],
    queryFn: api.budgets,
  });

  const [title, setTitle] = useState('');
  const [budgetId, setBudgetId] = useState('');
  const [justification, setJustification] = useState('');
  const [neededBy, setNeededBy] = useState('');
  const [items, setItems] = useState([{ ...emptyItem }]);

  const departmentId = user?.departmentId ?? '';

  const create = useMutation({
    mutationFn: () =>
      api.createRequest({
        title: title.trim(),
        departmentId,
        budgetId: budgetId || undefined,
        justification: justification.trim(),
        neededBy: neededBy || undefined,
        items: items.map((i) => ({
          description: i.description.trim(),
          unit: i.unit.trim(),
          quantity: Number(i.quantity),
          estimatedUnitPrice: Number(i.estimatedUnitPrice),
          notes: i.notes.trim() || undefined,
        })),
      }),
    onSuccess: (d) => router.push(`/requests/${d.id}`),
  });

  const total = useMemo(
    () =>
      items.reduce(
        (sum, i) =>
          sum + (Number(i.quantity) || 0) * (Number(i.estimatedUnitPrice) || 0),
        0,
      ),
    [items],
  );

  const updateItem = (
    index: number,
    key: keyof typeof emptyItem,
    value: string,
  ) =>
    setItems((xs) =>
      xs.map((x, i) => (i === index ? { ...x, [key]: value } : x)),
    );

  const ready = Boolean(
    title.trim() &&
      departmentId &&
      justification.trim() &&
      items.length &&
      items.every(
        (i) =>
          i.description.trim() &&
          i.unit.trim() &&
          Number(i.quantity) > 0 &&
          Number.isFinite(Number(i.estimatedUnitPrice)) &&
          Number(i.estimatedUnitPrice) >= 0,
      ),
  );

  return (
    <div className="max-w-[1040px]">
      <PageHeader
        eyebrow={tr('New request')}
        title={tr('Create a purchase request')}
        description={tr(
          'Describe what you need, why you need it and how much it will cost.',
        )}
        action={
          <Link href="/requests" className="pf-btn">
            {tr('Back to requests')}
          </Link>
        }
      />

      {org.error || budgets.error ? (
        <div className="mb-4">
          <ErrorNotice message={(org.error || budgets.error)!.message} />
        </div>
      ) : null}

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (ready) create.mutate();
        }}
      >
        <section className="pf-panel p-5 md:p-6">
          <div className="flex items-start justify-between gap-3 border-b border-line-subtle pb-4">
            <div>
              <h2 className="pf-card-title">{tr('Purchase details')}</h2>
              <p className="pf-card-subtitle">
                {tr('Choose a budget and explain the purchase.')}
              </p>
            </div>
            <span className="pf-step-index">01</span>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <label className="pf-field">
              <span>{tr('Request title')}</span>
              <input
                required
                className="pf-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={tr('Engineering laptops — Q4 hires')}
              />
            </label>

            <label className="pf-field">
              <span>{tr('Department')}</span>
              <select
                required
                className="pf-input"
                value={departmentId}
                disabled={org.isLoading || !user?.departmentId}
                onChange={() => undefined}
              >
                {org.data?.departments
                  ?.filter((d: any) => d.id === user?.departmentId)
                  .map((d: any) => (
                    <option key={d.id} value={d.id}>
                      {d.name} · {d.code}
                    </option>
                  ))}

                {!user?.departmentId ? (
                  <option value="">{tr('No department assigned')}</option>
                ) : null}
              </select>
            </label>

            <label className="pf-field">
              <span>{tr('Budget (optional)')}</span>
              <select
                className="pf-input"
                value={budgetId}
                onChange={(e) => setBudgetId(e.target.value)}
                disabled={budgets.isLoading}
              >
                <option value="">{tr('No budget selected')}</option>
                {budgets.data?.map((b: any) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {tr('· FY')} {b.fiscalYear}
                  </option>
                ))}
              </select>
            </label>

            <label className="pf-field">
              <span>{tr('Needed by (optional)')}</span>
              <input
                className="pf-input pf-num"
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                value={neededBy}
                onChange={(e) => setNeededBy(e.target.value)}
              />
            </label>

            <label className="pf-field md:col-span-2">
              <span>{tr('Business justification')}</span>
              <textarea
                required
                className="pf-input min-h-[110px] resize-y"
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder={tr(
                  'Describe the operational requirement, urgency, or expected outcome.',
                )}
              />
            </label>
          </div>
        </section>

        <section className="pf-panel mt-5 p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle pb-4">
            <div>
              <h2 className="pf-card-title">{tr('Requested items')}</h2>
              <p className="pf-card-subtitle">
                {tr('Quantities and units used for supplier RFQ comparison.')}
              </p>
            </div>

            <div className="text-right">
              <div className="pf-label">{tr('Estimated value')}</div>
              <div className="pf-num mt-1 text-lg font-semibold tracking-[-0.025em] text-ink">
                {formatCurrency(total * 100)}
              </div>
            </div>
          </div>

          <div className="mt-4 divide-y divide-line-subtle">
            {items.map((item, index) => (
              <div
                key={index}
                className="flex flex-col gap-3 py-4 first:pt-1 sm:flex-row sm:items-start"
              >
                <div className="pf-step-index">
                  {String(index + 1).padStart(2, '0')}
                </div>

                <div className="grid flex-1 gap-3 md:grid-cols-[1.6fr_.5fr_.7fr]">
                  <label className="pf-field">
                    <span>{tr('Description')}</span>
                    <input
                      required
                      className="pf-input"
                      value={item.description}
                      onChange={(e) =>
                        updateItem(index, 'description', e.target.value)
                      }
                      placeholder={tr('Item or service')}
                    />
                  </label>

                  <label className="pf-field">
                    <span>{tr('Unit')}</span>
                    <input
                      required
                      className="pf-input"
                      value={item.unit}
                      onChange={(e) =>
                        updateItem(index, 'unit', e.target.value)
                      }
                      placeholder="ea"
                    />
                  </label>

                  <label className="pf-field">
                    <span>{tr('Quantity')}</span>
                    <input
                      required
                      className="pf-input pf-num"
                      type="number"
                      min="0.0001"
                      step="0.0001"
                      value={item.quantity}
                      onChange={(e) =>
                        updateItem(index, 'quantity', e.target.value)
                      }
                    />
                  </label>

                  <label className="pf-field md:col-span-2">
                    <span>{tr('Estimated unit price (IDR)')}</span>
                    <input
                      required
                      className="pf-input pf-num"
                      type="number"
                      min="0"
                      step="1"
                      value={item.estimatedUnitPrice}
                      onChange={(e) =>
                        updateItem(index, 'estimatedUnitPrice', e.target.value)
                      }
                      placeholder="0"
                    />
                    <span className="mt-0.5 text-xs font-normal text-ink-tertiary">
                      {tr('Enter whole rupiah.')}
                    </span>
                  </label>

                  <label className="pf-field">
                    <span>{tr('Item notes (optional)')}</span>
                    <input
                      className="pf-input"
                      value={item.notes}
                      onChange={(e) =>
                        updateItem(index, 'notes', e.target.value)
                      }
                      placeholder={tr('Specifications or part numbers…')}
                    />
                  </label>
                </div>

                {items.length > 1 ? (
                  <button
                    type="button"
                    className="pf-icon-btn shrink-0"
                    onClick={() =>
                      setItems((xs) => xs.filter((_, i) => i !== index))
                    }
                    aria-label={tr('Remove item')}
                  >
                    <XIcon size={15} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          <button
            type="button"
            className="pf-btn mt-3"
            onClick={() => setItems((xs) => [...xs, { ...emptyItem }])}
          >
            <PlusIcon size={14} />
            <span>{tr('Add another item')}</span>
          </button>
        </section>

        {create.error ? (
          <div className="mt-4">
            <ErrorNotice message={create.error.message} />
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-ink-tertiary">
            {tr(
              'Supporting documents can be attached after the request is created.',
            )}
          </div>

          <div className="flex items-center gap-2">
            <Link href="/requests" className="pf-btn">
              {tr('Discard')}
            </Link>

            <button
              type="submit"
              className="pf-btn pf-btn-primary"
              disabled={!ready || create.isPending}
            >
              <span>
                {create.isPending
                  ? tr('Creating request…')
                  : tr('Create request')}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
