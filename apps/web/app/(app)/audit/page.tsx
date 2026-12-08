'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { formatDateTime } from '../../../lib/format';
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
        String(a.action ?? '').toLowerCase().includes(term) ||
        String(a.entityType ?? '').toLowerCase().includes(term) ||
        String(a.entityId ?? '').toLowerCase().includes(term) ||
        String(a.actor?.name ?? 'system').toLowerCase().includes(term)
      );
    });
  }, [rows, entityFilter, search]);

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
      'Timestamp',
      'Actor',
      'Role',
      'Action',
      'Entity Type',
      'Entity ID',
      'Previous',
      'New',
    ];
    const lines = filtered.map((a: any) => [
      new Date(a.createdAt).toISOString(),
      a.actor?.name ?? 'System',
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
        eyebrow="Governance · Immutable Ledger"
        title="Audit trail"
        description="Append-only chronological record of every workspace mutation, actor role, and before/after state."
        action={
          <button
            type="button"
            className="pf-btn"
            disabled={!filtered.length}
            onClick={exportCsv}
          >
            <DownloadIcon size={13} />
            <span>Export CSV</span>
          </button>
        }
      />

      <section className="pf-metric-strip pf-metric-strip-3 mb-5">
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Events in view</div>
          <div className="pf-metric-value">{filtered.length}</div>
          <div className="pf-metric-note">
            {entityFilter === 'ALL' && !search
              ? 'Total visible audit events'
              : `Filtered of ${rows.length} total`}
          </div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Distinct actors</div>
          <div className="pf-metric-value">{distinctActors}</div>
          <div className="pf-metric-note">Users &amp; automated controls</div>
        </div>
        <div className="pf-metric-cell">
          <div className="pf-metric-label">Resource types</div>
          <div className="pf-metric-value">{entityTypes.length}</div>
          <div className="pf-metric-note">Audited domain entities</div>
        </div>
      </section>

      {q.error ? (
        <ErrorNotice message={q.error.message} />
      ) : q.isLoading ? (
        <div className="pf-panel space-y-3 p-5">
          <div className="pf-skeleton h-10 rounded" />
          <div className="pf-skeleton h-10 rounded" />
          <div className="pf-skeleton h-10 rounded" />
        </div>
      ) : !rows.length ? (
        <EmptyNotice>No audit events yet.</EmptyNotice>
      ) : (
        <section className="pf-panel min-w-0 overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-[#EEF2F6] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="pf-card-title">Event ledger</h2>
              <p className="pf-card-subtitle">
                Chronological stream, newest activity first.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="pf-select-inline"
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value)}
                aria-label="Filter audit events by entity type"
              >
                <option value="ALL">All entities ({rows.length})</option>
                {entityTypes.map((et) => (
                  <option key={et} value={et}>
                    {et}
                  </option>
                ))}
              </select>
              <label className="relative w-full sm:w-[220px]">
                <SearchIcon
                  size={13}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]"
                />
                <input
                  className="pf-input !py-1.5 pl-8 text-[12.5px]"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search action, actor, ID…"
                  aria-label="Search audit events"
                />
              </label>
            </div>
          </div>

          {!filtered.length ? (
            <div className="p-5">
              <EmptyNotice>No audit events match the current filter.</EmptyNotice>
            </div>
          ) : (
            <Table className="rounded-none border-0">
              <thead>
                <tr>
                  <Th>Timestamp</Th>
                  <Th>Actor</Th>
                  <Th>Action</Th>
                  <Th>Resource</Th>
                  <Th>Previous</Th>
                  <Th>New</Th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((a: any) => {
                  const oldValue = formatAuditValue(a.oldValueJson);
                  const newValue = formatAuditValue(a.newValueJson);

                  return (
                    <tr key={a.id}>
                      <Td className="pf-num align-top whitespace-nowrap text-[12px] text-[#475569]">
                        {formatDateTime(a.createdAt)}
                      </Td>

                      <Td className="align-top">
                        <div className="max-w-[150px] break-words font-medium text-[#0F172A]">
                          {a.actor?.name ?? 'System'}
                        </div>
                        {a.actor?.role ? (
                          <div className="pf-mono mt-0.5 text-[10.5px] text-[#64748B]">
                            {a.actor.role}
                          </div>
                        ) : null}
                      </Td>

                      <Td className="align-top">
                        <span className="pf-mono inline-block max-w-[190px] break-words rounded-[4px] border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[11px] font-semibold text-[#0F172A]">
                          {a.action}
                        </span>
                      </Td>

                      <Td className="align-top">
                        <div className="max-w-[160px] break-words font-medium text-[#0F172A]">
                          {a.entityType}
                        </div>
                        <div className="pf-mono mt-0.5 max-w-[160px] truncate text-[10.5px] text-[#64748B]">
                          {a.entityId}
                        </div>
                      </Td>

                      <Td className="align-top">
                        {a.oldValueJson ? (
                          <pre className="pf-mono m-0 max-h-[84px] max-w-[210px] overflow-auto whitespace-pre-wrap break-words rounded-[5px] border border-[#EEF2F6] bg-[#F8FAFC] p-1.5 text-[10.5px] leading-[1.45] text-[#64748B]">
                            {oldValue}
                          </pre>
                        ) : (
                          <span className="text-[12px] text-[#94A3B8]">—</span>
                        )}
                      </Td>

                      <Td className="align-top">
                        {a.newValueJson ? (
                          <pre className="pf-mono m-0 max-h-[84px] max-w-[230px] overflow-auto whitespace-pre-wrap break-words rounded-[5px] border border-[#E2E8F0] bg-[#F8FAFC] p-1.5 text-[10.5px] leading-[1.45] text-[#0F172A]">
                            {newValue}
                          </pre>
                        ) : (
                          <span className="text-[12px] text-[#94A3B8]">—</span>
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
