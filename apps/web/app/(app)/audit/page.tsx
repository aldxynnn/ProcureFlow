'use client';
import { useLanguage } from '../../../components/language';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { formatDateTime } from '../../../lib/format';
import { Ribbons } from '../../../components/ribbons';
import { PageHeader } from '../../../components/page-header';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { DownloadIcon, SearchIcon } from '../../../components/icons';

function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export default function AuditPage() {
  const { tr, lang } = useLanguage();
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const q = useQuery({
    queryKey: ['audit'],
    queryFn: () => api.audit(),
  });

  const rows = useMemo(() => q.data ?? [], [q.data]);
  const entityTypes = useMemo(
    () =>
      Array.from(new Set(rows.map((r: any) => String(r.entityType || ''))))
        .filter(Boolean)
        .sort(),
    [rows],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((a: any) => {
      if (entityFilter !== 'ALL' && a.entityType !== entityFilter) return false;
      if (!term) return true;
      return (
        tr(String(a.action ?? ''))
          .toLowerCase()
          .includes(term) ||
        tr(String(a.entityType ?? ''))
          .toLowerCase()
          .includes(term) ||
        String(a.entityId ?? '')
          .toLowerCase()
          .includes(term) ||
        String(a.actor?.name ?? 'system')
          .toLowerCase()
          .includes(term)
      );
    });
  }, [rows, entityFilter, search, tr]);

  const distinctActors = useMemo(
    () =>
      new Set(
        filtered.map((a: any) => a.actor?.id || a.actor?.name || 'SYSTEM'),
      ).size,
    [filtered],
  );

  function exportCsv() {
    if (!filtered.length) return;
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      tr('Timestamp'),
      tr('Actor'),
      tr('Role'),
      tr('Action'),
      tr('Entity Type'),
      tr('Entity ID'),
      tr('Previous'),
      tr('New'),
    ];
    const lines = filtered.map((a: any) => [
      new Date(a.createdAt).toISOString(),
      a.actor?.name ?? tr('System'),
      a.actor?.role ?? 'SYSTEM',
      a.action,
      a.entityType,
      a.entityId,
      a.oldValueJson ? JSON.stringify(a.oldValueJson) : '',
      a.newValueJson ? JSON.stringify(a.newValueJson) : '',
    ]);
    const csv = [header, ...lines]
      .map((row) => row.map(esc).join(','))
      .join('\n');
    const blob = new Blob([`\uFEFF${csv}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `procureflow-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div className="min-w-0 max-w-[1400px]">
      <PageHeader
        eyebrow={tr('Governance')}
        title={tr('Audit trail')}
        description={tr(
          'See who changed each record and compare the before and after values.',
        )}
        action={
          <button
            type="button"
            className="pf-btn"
            disabled={!filtered.length}
            onClick={exportCsv}
          >
            <DownloadIcon size={14} />
            <span>{tr('Export CSV')}</span>
          </button>
        }
      />

      <section className="pf-metric-strip pf-metric-strip-3 mb-5">
        <div className="pf-metric-cell">
          <Ribbons compact />
          <div className="pf-metric-label">{tr('Events in view')}</div>
          <div className="pf-metric-value">{filtered.length}</div>
          <div className="pf-metric-note">
            {entityFilter === 'ALL' && !search
              ? tr('Total visible audit events')
              : tr('Filtered of {0} total', rows.length)}
          </div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">{tr('Distinct actors')}</div>
          <div className="pf-metric-value">{distinctActors}</div>
          <div className="pf-metric-note">
            {tr('Users & automated controls')}
          </div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">{tr('Resource types')}</div>
          <div className="pf-metric-value">{entityTypes.length}</div>
          <div className="pf-metric-note">{tr('Audited domain entities')}</div>
        </div>
      </section>

      {q.error ? (
        <ErrorNotice message={q.error.message} />
      ) : q.isLoading ? (
        <div className="pf-panel space-y-3 p-5">
          <div className="pf-skeleton h-10" />
          <div className="pf-skeleton h-10" />
          <div className="pf-skeleton h-10" />
        </div>
      ) : !rows.length ? (
        <EmptyNotice>{tr('No audit events yet.')}</EmptyNotice>
      ) : (
        <section className="pf-panel min-w-0 overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line-subtle px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="pf-card-title">{tr('Event ledger')}</h2>
              <p className="pf-card-subtitle">
                {tr('Chronological stream, newest activity first.')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="pf-select-inline"
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value)}
                aria-label={tr('Filter audit events by entity type')}
              >
                <option value="ALL">
                  {tr('All entities (')}
                  {rows.length})
                </option>
                {entityTypes.map((et) => (
                  <option key={et} value={et}>
                    {tr(String(et))}
                  </option>
                ))}
              </select>
              <label className="relative w-full sm:w-[220px]">
                <SearchIcon
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-tertiary"
                />
                <input
                  className="pf-input pl-8 text-sm"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tr('Search action, actor, ID…')}
                  aria-label={tr('Search audit events')}
                />
              </label>
            </div>
          </div>

          {!filtered.length ? (
            <div className="p-5">
              <EmptyNotice>
                {tr('No audit events match the current filter.')}
              </EmptyNotice>
            </div>
          ) : (
            <Table flat className="pf-records pf-records-audit">
              <thead>
                <tr>
                  <Th>{tr('Timestamp')}</Th>
                  <Th>{tr('Actor')}</Th>
                  <Th>{tr('Action')}</Th>
                  <Th>{tr('Resource')}</Th>
                  <Th>{tr('Previous')}</Th>
                  <Th>{tr('New')}</Th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((a: any) => {
                  const oldValue = formatAuditValue(a.oldValueJson);
                  const newValue = formatAuditValue(a.newValueJson);

                  return (
                    <tr key={a.id}>
                      <Td
                        label={tr('Time')}
                        className="pf-num align-top whitespace-nowrap text-xs text-ink-secondary"
                      >
                        {formatDateTime(a.createdAt, lang)}
                      </Td>

                      <Td label={tr('Actor')} className="align-top">
                        <div className="max-w-[150px] break-words font-medium text-ink">
                          {a.actor?.name ?? tr('System')}
                        </div>
                        {a.actor?.role ? (
                          <div className="pf-mono mt-0.5 text-xs text-ink-tertiary">
                            {lang === 'id'
                              ? tr(a.actor.role)
                              : a.actor.role.charAt(0) +
                                a.actor.role.slice(1).toLowerCase()}
                          </div>
                        ) : null}
                      </Td>

                      <Td label={tr('Action')} className="align-top">
                        <span className="inline-block max-w-[190px] break-words text-sm font-medium text-ink first-letter:uppercase">
                          {lang === 'id'
                            ? tr(a.action)
                            : a.action.replaceAll('_', ' ').toLowerCase()}
                        </span>
                      </Td>

                      <Td label={tr('Resource')} className="align-top">
                        <div className="max-w-[160px] break-words font-medium text-ink">
                          {tr(a.entityType)}
                        </div>
                        <div className="pf-mono mt-0.5 max-w-[160px] truncate text-xs text-ink-tertiary">
                          {a.entityId}
                        </div>
                      </Td>

                      <Td label={tr('Previous')} className="align-top">
                        {a.oldValueJson ? (
                          <pre className="pf-mono m-0 max-h-[84px] max-w-[210px] overflow-auto whitespace-pre-wrap break-words rounded-sm border border-line-subtle bg-subtle p-1.5 text-xs leading-snug text-ink-tertiary">
                            {oldValue}
                          </pre>
                        ) : (
                          <span className="text-xs text-ink-tertiary">—</span>
                        )}
                      </Td>

                      <Td label={tr('New')} className="align-top">
                        {a.newValueJson ? (
                          <pre className="pf-mono m-0 max-h-[84px] max-w-[230px] overflow-auto whitespace-pre-wrap break-words rounded-sm border border-line bg-subtle p-1.5 text-xs leading-snug text-ink">
                            {newValue}
                          </pre>
                        ) : (
                          <span className="text-xs text-ink-tertiary">—</span>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </section>
      )}
    </div>
  );
}
