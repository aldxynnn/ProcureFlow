'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { formatDateTime } from '../../../lib/format';
import { PageHeader } from '../../../components/page-header';
import { Table, Th, Td } from '../../../components/table';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { DownloadIcon, SearchIcon, ShieldIcon } from '../../../components/icons';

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
      Array.from(
        new Set(rows.map((r: any) => String(r.entityType || ''))),
      )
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

  function exportCsv() {
    if (!filtered.length) return;
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Timestamp', 'Actor', 'Role', 'Action', 'Entity Type', 'Entity ID', 'Previous', 'New'];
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
    const csv = [header, ...lines].map((row) => row.map(esc).join(',')).join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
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
    <div className="min-w-0 max-w-[1380px]">
      <PageHeader
        eyebrow="Governance / Traceability"
        title="Audit trail"
        description="Append-only chronological record of who changed what, on which resource, and when."
        action={
          <button
            type="button"
            className="pf-btn"
            disabled={!filtered.length}
            onClick={exportCsv}
          >
            <DownloadIcon size={14} />
            <span>Export CSV</span>
          </button>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="pf-panel min-w-0 p-4">
          <div className="pf-label">Events</div>
          <div className="pf-num mt-2 text-[22px] font-[760] tracking-[-.04em]">
            {filtered.length}
          </div>
          <div className="pf-num mt-1 text-[10px] text-slate-500">
            {entityFilter === 'ALL' && !search
              ? 'Visible audit scope'
              : `Filtered of ${rows.length} total`}
          </div>
        </div>

        <div className="pf-panel min-w-0 p-4">
          <div className="pf-label">Coverage</div>
          <div className="mt-2 text-[13px] font-bold text-slate-900">
            Who · What · When
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            Immutable resource-level history
          </div>
        </div>

        <div className="pf-panel min-w-0 p-4">
          <div className="pf-label">Tenant boundary</div>
          <div className="mt-2 flex items-center gap-2 text-[13px] font-bold text-[#0b3b4e]">
            <ShieldIcon size={14} />
            <span>Organization scoped</span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            Append-only ledger integrity
          </div>
        </div>
      </div>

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
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="pf-card-title">Event ledger</div>
              <div className="pf-card-subtitle">
                Newest activity appears first.
              </div>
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
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  className="pf-input !py-1.5 pl-8 text-[11px]"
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
                      <Td className="pf-num align-top whitespace-nowrap text-slate-600">
                        <div className="text-[10.5px] leading-5">
                          {formatDateTime(a.createdAt)}
                        </div>
                      </Td>

                      <Td className="align-top">
                        <div className="max-w-[150px] break-words font-medium leading-5 text-slate-800">
                          {a.actor?.name ?? 'System'}
                        </div>
                        {a.actor?.role ? (
                          <div className="text-[9.5px] text-slate-500">
                            {a.actor.role}
                          </div>
                        ) : null}
                      </Td>

                      <Td className="align-top">
                        <div className="max-w-[190px] break-words font-mono text-[10px] font-semibold leading-5 text-slate-800">
                          {a.action}
                        </div>
                      </Td>

                      <Td className="align-top">
                        <div className="max-w-[170px] break-words font-semibold leading-5 text-slate-800">
                          {a.entityType}
                        </div>
                        <div className="mt-0.5 max-w-[170px] break-all font-mono text-[9px] leading-4 text-slate-400">
                          {a.entityId}
                        </div>
                      </Td>

                      <Td className="align-top">
                        {a.oldValueJson ? (
                          <pre className="m-0 max-w-[210px] overflow-hidden whitespace-pre-wrap break-words font-mono text-[9.5px] leading-[1.5] text-slate-500">
                            {oldValue}
                          </pre>
                        ) : (
                          <span className="text-[10px] text-slate-400">—</span>
                        )}
                      </Td>

                      <Td className="align-top">
                        {a.newValueJson ? (
                          <pre className="m-0 max-w-[240px] overflow-hidden whitespace-pre-wrap break-words font-mono text-[9.5px] leading-[1.5] text-slate-700">
                            {newValue}
                          </pre>
                        ) : (
                          <span className="text-[10px] text-slate-400">—</span>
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
