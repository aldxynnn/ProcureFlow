'use client';
import { useLanguage } from '../../../components/language';

import { FormEvent, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { PageHeader } from '../../../components/page-header';
import { EmptyNotice, ErrorNotice } from '../../../components/notice';
import { CheckIcon } from '../../../components/icons';
import { StatusBadge } from '../../../components/badge';
import { Table, Th, Td } from '../../../components/table';

const roles = [
  'EMPLOYEE',
  'MANAGER',
  'PROCUREMENT',
  'FINANCE',
  'ADMIN',
] as const;
const roleScopes: Record<(typeof roles)[number], string> = {
  ADMIN: 'Tenant configuration, users, roles, observability & full audit',
  FINANCE: 'Budgets, invoice verification, 3-way match audit & payment release',
  PROCUREMENT: 'Suppliers, RFQs, quote awards, purchase orders & goods receipt',
  MANAGER: 'Direct-report request approvals, budgets & PO sign-off',
  EMPLOYEE: 'Create & track personal purchase requests and attachments',
};

type Draft = { role: string; departmentId: string; managerId: string };

export default function SettingsPage() {
  const { tr } = useLanguage();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  const org = useQuery({
    queryKey: ['organization'],
    queryFn: api.organization,
  });
  const users = useQuery({
    queryKey: ['users'],
    queryFn: api.users,
    enabled: me.data?.role === 'ADMIN',
  });
  const health = useQuery({
    queryKey: ['system-health'],
    queryFn: api.systemHealth,
    enabled: me.data?.role === 'ADMIN',
    staleTime: 15000,
  });

  const [orgName, setOrgName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [departmentCode, setDepartmentCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('EMPLOYEE');
  const [departmentId, setDepartmentId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  const rename = useMutation({
    mutationFn: () => api.renameOrganization(orgName.trim()),
    onSuccess: async () => {
      setOrgName('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['organization'] }),
        qc.invalidateQueries({ queryKey: ['me'] }),
      ]);
    },
  });

  const createDepartment = useMutation({
    mutationFn: () =>
      api.createDepartment({
        name: departmentName.trim(),
        code: departmentCode.trim().toUpperCase(),
      }),
    onSuccess: async () => {
      setDepartmentName('');
      setDepartmentCode('');
      await qc.invalidateQueries({ queryKey: ['organization'] });
    },
  });

  const createUser = useMutation({
    mutationFn: () =>
      api.createUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
        departmentId: departmentId || undefined,
        managerId: managerId || undefined,
      }),
    onSuccess: async () => {
      setName('');
      setEmail('');
      setPassword('');
      setRole('EMPLOYEE');
      setDepartmentId('');
      setManagerId('');
      await qc.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const updateUser = useMutation({
    mutationFn: ({ id, draft }: { id: string; draft: Draft }) =>
      api.updateUser(id, {
        role: draft.role,
        departmentId: draft.departmentId || null,
        managerId: draft.role === 'EMPLOYEE' ? draft.managerId || null : null,
      }),
    onSuccess: async (_res, variables) => {
      setDrafts((current) => {
        const next = { ...current };
        delete next[variables.id];
        return next;
      });
      await qc.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const toggleUser = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.updateUser(id, { isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });

  const departments = org.data?.departments ?? [];
  const managerOptions = useMemo(
    () =>
      users.data?.filter(
        (u: any) => u.isActive && (u.role === 'MANAGER' || u.role === 'ADMIN'),
      ) ?? [],
    [users.data],
  );
  const admin = me.data?.role === 'ADMIN';

  function getDraft(u: any): Draft {
    return (
      drafts[u.id] ?? {
        role: u.role,
        departmentId: u.departmentId ?? '',
        managerId: u.managerId ?? '',
      }
    );
  }

  function setDraft(id: string, patch: Partial<Draft>) {
    setDrafts((current) => ({
      ...current,
      [id]: {
        ...getDraft(users.data?.find((u: any) => u.id === id) ?? {}),
        ...patch,
      },
    }));
  }

  if (me.isLoading) {
    return (
      <div className="pf-loading-screen">
        <div className="pf-spinner" />
        <span>{tr('Loading administration…')}</span>
      </div>
    );
  }

  if (me.error) return <ErrorNotice message={me.error.message} />;

  return (
    <div className="max-w-[1380px]">
      <PageHeader
        eyebrow={tr('Workspace')}
        title={tr('Organization settings')}
        description={tr(
          'Manage your organization, team access and reporting lines.',
        )}
      />

      {admin && (
        <nav aria-label={tr('Settings sections')} className="pf-settings-nav">
          <a href="#profile">{tr('Organization')}</a>
          <a href="#health">{tr('System health')}</a>
          <a href="#new-team">{tr('Add members')}</a>
          <a href="#directory">{tr('Directory')}</a>
        </nav>
      )}
      <div id="profile" className="grid gap-5 xl:grid-cols-[1fr_.95fr]">
        <section className="pf-panel p-5">
          <div className="border-b border-line-subtle pb-3.5">
            <h2 className="pf-card-title">{tr('Organization profile')}</h2>
            <p className="pf-card-subtitle">
              {tr('Name, workspace ID and access level.')}
            </p>
          </div>

          {me.data ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <div className="pf-label">{tr('Organization')}</div>
                <div className="mt-1 text-md font-semibold text-ink">
                  {me.data.organization.name}
                </div>
                <div className="pf-mono mt-0.5 text-xs text-ink-tertiary">
                  {tr('slug:')} {me.data.organization.slug}
                </div>
              </div>
              <div>
                <div className="pf-label">{tr('Your role')}</div>
                <div className="mt-1.5">
                  <StatusBadge value={me.data.role} />
                </div>
              </div>
              <div>
                <div className="pf-label">{tr('Department')}</div>
                <div className="mt-1 text-sm font-medium text-ink">
                  {me.data.department?.name ?? '—'}
                </div>
              </div>
              <div>
                <div className="pf-label">{tr('Workspace state')}</div>
                <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-success">
                  <CheckIcon size={14} />
                  <span>{tr('Active')}</span>
                </div>
              </div>
            </div>
          ) : null}

          {admin ? (
            <form
              className="mt-5 flex flex-col gap-2 border-t border-line-subtle pt-4 sm:flex-row sm:items-end"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (orgName.trim()) rename.mutate();
              }}
            >
              <label className="pf-field flex-1">
                <span>{tr('Rename organization')}</span>
                <input
                  className="pf-input"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder={tr('New organization name')}
                />
              </label>
              <button
                type="submit"
                className="pf-btn shrink-0"
                disabled={!orgName.trim() || rename.isPending}
              >
                {rename.isPending ? tr('Saving…') : tr('Save name')}
              </button>
            </form>
          ) : null}

          {rename.error ? (
            <div className="mt-3">
              <ErrorNotice message={rename.error.message} />
            </div>
          ) : null}
        </section>

        <section className="pf-panel overflow-hidden">
          <div className="border-b border-line-subtle px-5 py-4">
            <h2 className="pf-card-title">{tr('Role permissions')}</h2>
            <p className="pf-card-subtitle">
              {tr('What each team member can access.')}
            </p>
          </div>
          <div className="divide-y divide-line-subtle">
            {roles.map((r) => (
              <div
                key={r}
                className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <span className="pf-mono shrink-0 text-xs font-semibold text-ink">
                  {tr(r)}
                </span>
                <span className="text-xs text-ink-secondary">
                  {tr(roleScopes[r])}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {admin ? (
        <>
          <section id="health" className="pf-panel mt-5 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-5 py-4">
              <div>
                <h2 className="pf-card-title">
                  {tr('System health & observability')}
                </h2>
                <p className="pf-card-subtitle">
                  {tr(
                    'Live readiness across database, async queue mode, AI fallback chain, and tenant telemetry.',
                  )}
                </p>
              </div>
              {health.data ? <StatusBadge value={health.data.status} /> : null}
            </div>

            {health.isLoading ? (
              <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
                <div className="pf-skeleton h-16" />
                <div className="pf-skeleton h-16" />
                <div className="pf-skeleton h-16" />
                <div className="pf-skeleton h-16" />
              </div>
            ) : health.error ? (
              <div className="p-4">
                <ErrorNotice message={health.error.message} />
              </div>
            ) : health.data ? (
              <>
                <div className="pf-metric-strip pf-metric-strip-4 pf-metric-strip-flat">
                  <div className="pf-metric-cell">
                    <div className="pf-metric-label">{tr('Database')}</div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <StatusBadge
                        value={
                          health.data.dependencies?.database?.status ??
                          'UNKNOWN'
                        }
                      />
                      <span className="pf-mono text-xs font-semibold text-ink">
                        {health.data.dependencies?.database?.latencyMs ?? '—'}{' '}
                        ms
                      </span>
                    </div>
                  </div>

                  <div className="pf-metric-cell">
                    <div className="pf-metric-label">
                      {tr('Async batch queue')}
                    </div>
                    <div className="pf-mono mt-2 text-sm font-semibold text-ink">
                      {tr(health.data.dependencies?.queueMode ?? '—')}
                    </div>
                    <div className="mt-1 text-xs text-ink-tertiary">
                      Redis:{' '}
                      {tr(
                        String(
                          health.data.dependencies?.redis?.status ??
                            'not_configured',
                        ).replaceAll('_', ' '),
                      )}
                    </div>
                  </div>

                  <div className="pf-metric-cell">
                    <div className="pf-metric-label">
                      {tr('AI engine mode')}
                    </div>
                    <div className="pf-mono mt-2 text-sm font-semibold text-accent">
                      {health.data.aiEngine?.activeEngine}
                    </div>
                    <div className="pf-mono mt-1 text-xs text-ink-tertiary">
                      {tr(health.data.aiEngine?.mode ?? '—')} {tr('· default')}{' '}
                      {health.data.aiEngine?.defaultModel}
                    </div>
                  </div>

                  <div className="pf-metric-cell">
                    <div className="pf-metric-label">
                      {tr('Telemetry & runtime')}
                    </div>
                    <div className="pf-mono mt-2 text-sm font-semibold text-ink">
                      {health.data.runtime?.memoryRssMb} MB ·{' '}
                      {health.data.runtime?.uptimeSeconds} {tr('s')}
                    </div>
                    <div className="mt-1 text-xs text-ink-tertiary">
                      Sentry:{' '}
                      {health.data.observability?.sentryEnabled
                        ? tr('enabled')
                        : tr('optional')}{' '}
                      · x-request-id
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 bg-subtle px-5 py-2.5 text-xs text-ink-secondary">
                  <span className="pf-mono">
                    {tr('Fallback chain:')}{' '}
                    {(health.data.aiEngine?.fallbackChain ?? []).join(' → ')}
                  </span>
                  <span className="pf-num font-medium text-ink">
                    {health.data.tenantMetrics?.invoiceCount ?? 0}{' '}
                    {tr('invoices ·')}{' '}
                    {health.data.tenantMetrics?.persistedAudits ?? 0}{' '}
                    {tr('audits ·')}{' '}
                    {health.data.tenantMetrics?.ocrExtractions ?? 0} OCR ·{' '}
                    {health.data.tenantMetrics?.copilotQueries ?? 0} Copilot
                  </span>
                </div>
              </>
            ) : null}
          </section>

          <div id="new-team" className="mt-5 grid gap-5 xl:grid-cols-2">
            <section className="pf-panel p-5">
              <div className="border-b border-line-subtle pb-3.5">
                <h2 className="pf-card-title">{tr('Create department')}</h2>
                <p className="pf-card-subtitle">
                  {tr('Departments scope users, requests, and budgets.')}
                </p>
              </div>

              <form
                className="mt-4 grid gap-2.5 sm:grid-cols-[1fr_110px_auto] sm:items-end"
                onSubmit={(e) => {
                  e.preventDefault();
                  createDepartment.mutate();
                }}
              >
                <label className="pf-field">
                  <span>{tr('Department name')}</span>
                  <input
                    required
                    className="pf-input"
                    value={departmentName}
                    onChange={(e) => setDepartmentName(e.target.value)}
                    placeholder={tr('Operations')}
                  />
                </label>
                <label className="pf-field">
                  <span>{tr('Code')}</span>
                  <input
                    required
                    className="pf-input pf-mono"
                    maxLength={12}
                    value={departmentCode}
                    onChange={(e) => setDepartmentCode(e.target.value)}
                    placeholder="OPS"
                  />
                </label>
                <button
                  type="submit"
                  className="pf-btn"
                  disabled={
                    !departmentName.trim() ||
                    !departmentCode.trim() ||
                    createDepartment.isPending
                  }
                >
                  {createDepartment.isPending ? tr('Creating…') : tr('Add')}
                </button>
              </form>

              {createDepartment.error ? (
                <div className="mt-3">
                  <ErrorNotice message={createDepartment.error.message} />
                </div>
              ) : null}

              <div className="mt-4 divide-y divide-line-subtle border-t border-line-subtle">
                {departments.map((d: any) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between py-2.5"
                  >
                    <span className="text-sm font-medium text-ink">
                      {d.name}
                    </span>
                    <span className="pf-mono text-xs font-medium text-ink-tertiary">
                      {d.code}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="pf-panel p-5">
              <div className="border-b border-line-subtle pb-3.5">
                <h2 className="pf-card-title">{tr('Create user')}</h2>
                <p className="pf-card-subtitle">
                  {tr(
                    'Provision an account with role, department, and reporting manager.',
                  )}
                </p>
              </div>

              <form
                className="mt-4 grid gap-3 sm:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  createUser.mutate();
                }}
              >
                <label className="pf-field">
                  <span>{tr('Full name')}</span>
                  <input
                    required
                    className="pf-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Siti Rahmawati"
                  />
                </label>
                <label className="pf-field">
                  <span>{tr('Work email')}</span>
                  <input
                    required
                    type="email"
                    className="pf-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="siti@suryakarya.co.id"
                  />
                </label>
                <label className="pf-field">
                  <span>{tr('Temporary password')}</span>
                  <input
                    required
                    minLength={8}
                    type="password"
                    className="pf-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tr('Minimum 8 characters')}
                  />
                </label>
                <label className="pf-field">
                  <span>{tr('Role')}</span>
                  <select
                    className="pf-input"
                    value={role}
                    onChange={(e) => {
                      const next = e.target.value;
                      setRole(next);
                      if (next !== 'EMPLOYEE') setManagerId('');
                    }}
                  >
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {tr(r)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="pf-field">
                  <span>{tr('Department')}</span>
                  <select
                    required={role === 'EMPLOYEE' || role === 'MANAGER'}
                    className="pf-input"
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                  >
                    <option value="">{tr('No department')}</option>
                    {departments.map((d: any) => (
                      <option key={d.id} value={d.id}>
                        {d.name} · {d.code}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="pf-field">
                  <span>{tr('Reporting manager')}</span>
                  <select
                    required={role === 'EMPLOYEE'}
                    className="pf-input"
                    value={managerId}
                    onChange={(e) => setManagerId(e.target.value)}
                    disabled={role !== 'EMPLOYEE'}
                  >
                    <option value="">{tr('No manager')}</option>
                    {managerOptions.map((u: any) => (
                      <option key={u.id} value={u.id}>
                        {u.name} · {tr(u.role)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="submit"
                  className="pf-btn pf-btn-primary sm:col-span-2"
                  disabled={
                    !name.trim() ||
                    !email.trim() ||
                    password.length < 8 ||
                    ((role === 'EMPLOYEE' || role === 'MANAGER') &&
                      !departmentId) ||
                    (role === 'EMPLOYEE' && !managerId) ||
                    createUser.isPending
                  }
                >
                  {createUser.isPending
                    ? tr('Creating user…')
                    : tr('Create user')}
                </button>
              </form>

              {createUser.error ? (
                <div className="mt-3">
                  <ErrorNotice message={createUser.error.message} />
                </div>
              ) : null}
            </section>
          </div>

          <section id="directory" className="pf-panel mt-5 overflow-hidden">
            <div className="border-b border-line-subtle px-5 py-4">
              <h2 className="pf-card-title">
                {tr('Users, roles & reporting lines')}
              </h2>
              <p className="pf-card-subtitle">
                {tr(
                  'Employees require a manager; managers with active reports cannot be demoted or deactivated.',
                )}
              </p>
            </div>

            {users.isLoading ? (
              <div className="p-6 text-sm text-ink-tertiary">
                {tr('Loading users…')}
              </div>
            ) : users.error ? (
              <div className="p-4">
                <ErrorNotice message={users.error.message} />
              </div>
            ) : !users.data?.length ? (
              <div className="p-4">
                <EmptyNotice>
                  {tr('No users have been created yet.')}
                </EmptyNotice>
              </div>
            ) : (
              <Table flat className="pf-records pf-records-lines pf-edit-rows">
                <thead>
                  <tr>
                    <Th>{tr('Name')}</Th>
                    <Th>{tr('Role')}</Th>
                    <Th>{tr('Department')}</Th>
                    <Th>{tr('Manager')}</Th>
                    <Th>{tr('Status')}</Th>
                    <Th>{tr('Actions')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {users.data.map((u: any) => {
                    const draft = getDraft(u);
                    const locked = u.id === me.data?.id;
                    const managers = managerOptions.filter(
                      (m: any) => m.id !== u.id,
                    );
                    return (
                      <tr key={u.id}>
                        <Td label={tr('Name')}>
                          <div className="font-semibold text-ink">{u.name}</div>
                          <div className="mt-0.5 text-xs text-ink-tertiary">
                            {u.email}
                          </div>
                        </Td>
                        <Td label={tr('Role')}>
                          <select
                            aria-label={tr('Role for {0}', u.name)}
                            disabled={locked}
                            className="pf-select-inline"
                            value={draft.role}
                            onChange={(e) =>
                              setDraft(u.id, {
                                role: e.target.value,
                                managerId:
                                  e.target.value === 'EMPLOYEE'
                                    ? draft.managerId
                                    : '',
                              })
                            }
                          >
                            {roles.map((r) => (
                              <option key={r} value={r}>
                                {tr(r)}
                              </option>
                            ))}
                          </select>
                        </Td>
                        <Td label={tr('Department')}>
                          <select
                            aria-label={tr('Department for {0}', u.name)}
                            disabled={locked}
                            className="pf-select-inline"
                            value={draft.departmentId}
                            onChange={(e) =>
                              setDraft(u.id, { departmentId: e.target.value })
                            }
                          >
                            <option value="">{tr('No department')}</option>
                            {departments.map((d: any) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </Td>
                        <Td label={tr('Manager')}>
                          <select
                            aria-label={tr('Manager for {0}', u.name)}
                            disabled={locked || draft.role !== 'EMPLOYEE'}
                            className="pf-select-inline min-w-[140px]"
                            value={
                              draft.role === 'EMPLOYEE' ? draft.managerId : ''
                            }
                            onChange={(e) =>
                              setDraft(u.id, { managerId: e.target.value })
                            }
                          >
                            <option value="">{tr('No manager')}</option>
                            {managers.map((m: any) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        </Td>
                        <Td label={tr('Status')}>
                          <StatusBadge
                            value={u.isActive ? 'ACTIVE' : 'INACTIVE'}
                          />
                        </Td>
                        <Td label={tr('Actions')}>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              className="pf-btn pf-btn-sm"
                              disabled={locked || updateUser.isPending}
                              onClick={() =>
                                updateUser.mutate({ id: u.id, draft })
                              }
                            >
                              {tr('Save')}
                            </button>
                            <button
                              type="button"
                              className="pf-btn pf-btn-sm"
                              disabled={locked || toggleUser.isPending}
                              onClick={() =>
                                toggleUser.mutate({
                                  id: u.id,
                                  isActive: !u.isActive,
                                })
                              }
                            >
                              {u.isActive ? tr('Deactivate') : tr('Activate')}
                            </button>
                          </div>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}

            {updateUser.error ? (
              <div className="border-t border-line-subtle p-4">
                <ErrorNotice message={updateUser.error.message} />
              </div>
            ) : null}
            {toggleUser.error ? (
              <div className="border-t border-line-subtle p-4">
                <ErrorNotice message={toggleUser.error.message} />
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
