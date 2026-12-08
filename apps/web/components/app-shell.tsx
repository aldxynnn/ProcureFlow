'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { KeyboardEvent as ReactKeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../lib/auth';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { canAccessPath, ROLE_LABELS } from '../lib/permissions';
import {
  ArrowUpRightIcon,
  BellIcon,
  BuildingIcon,
  CheckIcon,
  ChevronDownIcon,
  CommandIcon,
  FileTextIcon,
  GridIcon,
  LayersMatchIcon,
  LogoutIcon,
  MenuIcon,
  PlayBoltIcon,
  ReceiptIcon,
  RefreshCwIcon,
  RepeatIcon,
  SearchIcon,
  ShieldIcon,
  ShoppingCartIcon,
  WalletIcon,
  XIcon,
} from './icons';
import { BrandMark } from './brand-logo';

type NavItem = {
  label: string;
  href: string;
  roles: string[];
  icon: typeof GridIcon;
  group: string;
};

type OpenPopover =
  | 'sidebar-profile'
  | 'desktop-notifications'
  | 'mobile-notifications'
  | null;

const nav: NavItem[] = [
  {
    label: 'Overview',
    href: '/dashboard',
    roles: ['EMPLOYEE', 'MANAGER', 'PROCUREMENT', 'FINANCE', 'ADMIN'],
    icon: GridIcon,
    group: 'Workspace',
  },
  {
    label: 'Purchase requests',
    href: '/requests',
    roles: ['EMPLOYEE', 'MANAGER', 'PROCUREMENT', 'ADMIN'],
    icon: FileTextIcon,
    group: 'Workspace',
  },
  {
    label: 'RFQs',
    href: '/rfqs',
    roles: ['PROCUREMENT', 'ADMIN'],
    icon: RepeatIcon,
    group: 'Source & buy',
  },
  {
    label: 'Purchase orders',
    href: '/orders',
    roles: ['PROCUREMENT', 'FINANCE', 'ADMIN', 'MANAGER'],
    icon: ShoppingCartIcon,
    group: 'Source & buy',
  },
  {
    label: 'Invoices',
    href: '/invoices',
    roles: ['FINANCE', 'PROCUREMENT', 'ADMIN'],
    icon: ReceiptIcon,
    group: 'Source & buy',
  },
  {
    label: '3-Way Match Audit',
    href: '/three-way-match',
    roles: ['FINANCE', 'PROCUREMENT', 'ADMIN', 'MANAGER'],
    icon: LayersMatchIcon,
    group: 'Source & buy',
  },
  {
    label: 'Vendors',
    href: '/vendors',
    roles: ['PROCUREMENT', 'ADMIN', 'FINANCE'],
    icon: BuildingIcon,
    group: 'Master data',
  },
  {
    label: 'Budgets',
    href: '/budgets',
    roles: ['EMPLOYEE', 'MANAGER', 'PROCUREMENT', 'FINANCE', 'ADMIN'],
    icon: WalletIcon,
    group: 'Master data',
  },
  {
    label: 'Audit trail',
    href: '/audit',
    roles: ['MANAGER', 'PROCUREMENT', 'FINANCE', 'ADMIN'],
    icon: ShieldIcon,
    group: 'Governance',
  },
  {
    label: 'Administration',
    href: '/settings',
    roles: ['ADMIN'],
    icon: ShieldIcon,
    group: 'Governance',
  },
];

const searchableRoutes = nav.map(({ label, href, roles, group }) => ({
  label,
  href,
  roles,
  group,
}));

function NotificationPanel({
  mobile = false,
  unread,
  items,
  onMarkRead,
}: {
  mobile?: boolean;
  unread: number;
  items: any[] | undefined;
  onMarkRead: (id: string) => void;
}) {
  return (
    <div
      className={`pf-notif-panel ${mobile ? 'pf-notif-panel-mobile' : ''}`}
    >
      <div className="pf-notif-head">
        <div>
          <strong>Notifications</strong>
          <span className="pf-num">
            {unread ? `${unread} unread` : 'All caught up'}
          </span>
        </div>

        {unread ? (
          <span className="pf-notif-count pf-num">{unread}</span>
        ) : null}
      </div>

      <div className="pf-notif-list">
        {!items?.length ? (
          <div className="pf-notif-empty">No activity yet.</div>
        ) : (
          items.slice(0, 8).map((n: any) => (
            <button
              key={n.id}
              type="button"
              className={`pf-notif-item ${!n.readAt ? 'is-unread' : ''}`}
              onClick={() => {
                if (!n.readAt) onMarkRead(n.id);
              }}
            >
              <span className="pf-notif-icon">
                <BellIcon size={13} />
              </span>

              <span className="min-w-0 flex-1 text-left">
                <strong>{n.title}</strong>
                <small>{n.body}</small>
                <em className="pf-num">{formatDateTime(n.createdAt)}</em>
              </span>

              {!n.readAt ? (
                <CheckIcon
                  size={13}
                  className="ml-auto shrink-0 text-[#2563EB]"
                />
              ) : null}
            </button>
          ))
        )}
      </div>
    </div>
  );
}

function ProfileMenu({
  initials,
  userName,
  userEmail,
  userRole,
  roleLabel,
  onClose,
  onLogout,
}: {
  initials: string;
  userName: string;
  userEmail: string;
  userRole: string;
  roleLabel: string;
  onClose: () => void;
  onLogout: () => Promise<void>;
}) {
  return (
    <div className="pf-profile-menu">
      <div className="pf-profile-head">
        <span className="pf-avatar">{initials}</span>
        <div className="min-w-0">
          <strong>{userName}</strong>
          <small>{userEmail}</small>
        </div>
      </div>

      <div className="pf-profile-role">
        <span>Active role</span>
        <strong>{roleLabel}</strong>
      </div>

      <div className="pf-profile-actions">
        {userRole === 'ADMIN' ? (
          <Link
            href="/settings"
            className="pf-profile-item"
            onClick={onClose}
          >
            <ShieldIcon size={14} />
            Administration
          </Link>
        ) : (
          <Link
            href="/dashboard"
            className="pf-profile-item"
            onClick={onClose}
          >
            <GridIcon size={14} />
            Workspace overview
          </Link>
        )}

        <button
          type="button"
          className="pf-profile-item pf-profile-item-danger"
          onClick={onLogout}
        >
          <LogoutIcon size={14} />
          Sign out
        </button>
      </div>
    </div>
  );
}

function SearchPalette({
  open,
  search,
  results,
  onSearchChange,
  onClose,
  onSelectHref,
}: {
  open: boolean;
  search: string;
  results: Array<Pick<NavItem, 'label' | 'href' | 'roles' | 'group'>>;
  onSearchChange: (value: string) => void;
  onClose: () => void;
  onSelectHref: (href: string) => void;
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (!open) return null;

  const clampedIndex =
    results.length > 0 ? Math.min(selectedIndex, results.length - 1) : 0;

  function onInputKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (!results.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((curr) => (curr + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((curr) => (curr - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = results[clampedIndex];
      if (target) {
        onSelectHref(target.href);
        onSearchChange('');
        onClose();
      }
    }
  }

  return (
    <div
      className="pf-command-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Search workspace navigation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) {
          onClose();
        }
      }}
    >
      <div className="pf-command-panel">
        <div className="flex items-center gap-3 border-b border-[#EEF2F6] px-4 py-3.5">
          <SearchIcon size={16} className="shrink-0 text-[#64748B]" />
          <input
            autoFocus
            className="w-full border-0 bg-transparent text-[13px] text-[#0F172A] outline-none placeholder:text-[#94A3B8]"
            value={search}
            onChange={(event) => {
              onSearchChange(event.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            placeholder="Jump to module or control view…"
          />
          <kbd className="pf-command-kbd">ESC</kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-2">
          {!results.length ? (
            <div className="px-4 py-8 text-center text-[12.5px] text-[#64748B]">
              No destinations match &ldquo;{search}&rdquo;.
            </div>
          ) : (
            results.map((item, idx) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => {
                  onClose();
                  onSearchChange('');
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`pf-command-item ${
                  idx === clampedIndex ? 'is-selected' : ''
                }`}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                  <CommandIcon size={13} />
                </span>
                <span className="min-w-0">
                  <strong>{item.label}</strong>
                  <small>{item.group}</small>
                </span>
                <ArrowUpRightIcon
                  size={14}
                  className="ml-auto shrink-0 text-[#64748B]"
                />
              </Link>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#EEF2F6] bg-[#F8FAFC] px-4 py-2.5 text-[11px] text-[#64748B]">
          <span>↑↓ navigate · ↵ open</span>
          <span className="pf-mono">⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    user,
    loading,
    sessionEpoch,
    switchDemoRole,
    resetDemoData,
    logout,
  } = useAuth();

  const queryClient = useQueryClient();
  const pathname = usePathname();
  const router = useRouter();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const [demoToast, setDemoToast] = useState<{
    text: string;
    tone: 'ok' | 'err';
  } | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);

  const showDemoToast = (
    text: string,
    tone: 'ok' | 'err' = 'ok',
    ms = 3200,
  ) => {
    setDemoToast({ text, tone });
    window.setTimeout(() => {
      setDemoToast((curr) => (curr?.text === text ? null : curr));
    }, ms);
  };

  useEffect(() => {
    if (!openPopover) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.pf-popover-anchor, .pf-sidebar-footer')) {
        return;
      }
      setOpenPopover(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [openPopover]);

  const demoStatus = useQuery({
    queryKey: ['demo-status', user?.organizationId, user?.id, sessionEpoch],
    queryFn: api.demoStatus,
    enabled: !!user,
    staleTime: 60000,
    placeholderData: (prev) =>
      prev?.organization?.id === user?.organizationId ? prev : undefined,
  });

  const notifications = useQuery({
    queryKey: ['notifications', user?.id, sessionEpoch],
    queryFn: api.notifications,
    enabled: !!user,
    staleTime: 30000,
  });

  const organization = useQuery({
    queryKey: ['organization', user?.organizationId, sessionEpoch],
    queryFn: api.organization,
    enabled: !!user,
    staleTime: 60000,
  });

  const unread =
    notifications.data?.filter((n: any) => !n.readAt).length ?? 0;

  const markRead = useMutation({
    mutationFn: (id: string) => api.readNotification(id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/');
    }
  }, [loading, user, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
    setOpenPopover(null);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!loading && user && !canAccessPath(user.role, pathname)) {
      router.replace('/dashboard');
    }
  }, [loading, user, pathname, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpenPopover(null);
        setSearchOpen((value) => !value);
      }

      if (e.key === 'Escape') {
        setSearchOpen(false);
        setOpenPopover(null);
        setMobileOpen(false);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const links = useMemo(
    () => nav.filter((item) => item.roles.includes(user?.role ?? '')),
    [user?.role],
  );

  const groups = useMemo(
    () => Array.from(new Set(links.map((link) => link.group))),
    [links],
  );

  const searchResults = useMemo(() => {
    const query = search.trim().toLowerCase();
    return searchableRoutes
      .filter(
        (route) =>
          route.roles.includes(user?.role ?? '') &&
          route.label.toLowerCase().includes(query),
      )
      .slice(0, 8);
  }, [search, user?.role]);

  const togglePopover = (popover: Exclude<OpenPopover, null>) => {
    setOpenPopover((current) => (current === popover ? null : popover));
  };

  const openSearch = () => {
    setOpenPopover(null);
    setSearchOpen(true);
  };

  if (loading) {
    return (
      <div className="pf-loading-screen">
        <div className="pf-spinner" />
        <span>Loading workspace…</span>
      </div>
    );
  }

  if (!user) {
    return <div className="pf-loading-screen">Redirecting…</div>;
  }

  const current = links.find(
    (link) => pathname === link.href || pathname.startsWith(`${link.href}/`),
  );

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .map((value) => value[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const orgName = organization.data?.name ?? 'Organization workspace';
  const roleLabel =
    ROLE_LABELS[user.role as keyof typeof ROLE_LABELS] ?? user.role;

  const handleLogout = async () => {
    setOpenPopover(null);
    await logout();
    router.replace('/');
  };

  const sidebar = (
    <>
      {mobileOpen ? (
        <button
          type="button"
          className="pf-sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <aside className={`pf-sidebar ${mobileOpen ? 'is-open' : ''}`}>
        <div className="pf-sidebar-head">
          <Link
            href="/dashboard"
            className="pf-brand"
            onClick={() => setMobileOpen(false)}
          >
            <span className="pf-sidebar-brand-logo">
              <BrandMark size={28} />
            </span>

            <span className="pf-sidebar-brand-copy">
              <strong className="pf-sidebar-brand-wordmark">
                <span className="pf-brand-procure">Procure</span>
                <span className="pf-brand-flow">Flow</span>
              </strong>
              <small>Procurement control</small>
            </span>
          </Link>

          <button
            type="button"
            className="pf-mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <XIcon size={16} />
          </button>
        </div>

        <div className="pf-workspace-switcher">
          <div className="pf-workspace-icon">
            <BuildingIcon size={14} />
          </div>

          <div className="min-w-0">
            <div className="pf-workspace-label">Workspace</div>
            <div className="pf-workspace-name" title={orgName}>
              {orgName}
            </div>
          </div>

          <span className="pf-workspace-status" aria-hidden="true" />
        </div>

        <nav className="pf-nav" aria-label="Primary navigation">
          {groups.map((group) => (
            <div key={group} className="pf-nav-group">
              <div className="pf-nav-caption">{group}</div>

              {links
                .filter((item) => item.group === group)
                .map((link) => {
                  const Icon = link.icon;
                  const active =
                    pathname === link.href ||
                    pathname.startsWith(`${link.href}/`);

                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={active ? 'page' : undefined}
                      className={`pf-nav-item ${active ? 'is-active' : ''}`}
                      onClick={() => {
                        setOpenPopover(null);
                        setMobileOpen(false);
                      }}
                    >
                      <span className="pf-nav-icon">
                        <Icon size={16} />
                      </span>
                      <span className="pf-nav-label">{link.label}</span>
                      {active ? (
                        <span
                          className="pf-nav-active-mark"
                          aria-hidden="true"
                        />
                      ) : null}
                    </Link>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="pf-sidebar-footer">
          <button
            type="button"
            className={`pf-user-card ${
              openPopover === 'sidebar-profile' ? 'is-open' : ''
            }`}
            aria-expanded={openPopover === 'sidebar-profile'}
            onClick={() => togglePopover('sidebar-profile')}
          >
            <span className="pf-avatar">{initials}</span>

            <span className="min-w-0 text-left">
              <strong>{user.name}</strong>
              <small>{roleLabel}</small>
            </span>

            <ChevronDownIcon
              size={15}
              className={`ml-auto text-[#64748B] transition-transform ${
                openPopover === 'sidebar-profile' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openPopover === 'sidebar-profile' ? (
            <ProfileMenu
              initials={initials}
              userName={user.name}
              userEmail={user.email}
              userRole={user.role}
              roleLabel={roleLabel}
              onClose={() => setOpenPopover(null)}
              onLogout={handleLogout}
            />
          ) : null}
        </div>
      </aside>
    </>
  );

  const notificationButton = ({ mobile = false }: { mobile?: boolean }) => {
    const popover = mobile ? 'mobile-notifications' : 'desktop-notifications';
    const active = openPopover === popover;

    return (
      <div className="pf-popover-anchor">
        <button
          type="button"
          className={`pf-icon-btn ${active ? 'is-active' : ''}`}
          aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
          aria-expanded={active}
          onClick={() => {
            togglePopover(popover);
            setSearchOpen(false);
            if (!mobile) {
              setMobileOpen(false);
            }
          }}
        >
          <BellIcon size={16} />

          {unread ? (
            <span
              aria-hidden="true"
              className="pf-num pointer-events-none absolute -right-1 -top-1 z-10 flex h-4 min-w-[16px] items-center justify-center rounded-full border-2 border-white bg-[#DC2626] px-1 text-[9px] font-bold leading-none text-white"
            >
              {unread}
            </span>
          ) : null}
        </button>

        {active ? (
          <NotificationPanel
            mobile={mobile}
            unread={unread}
            items={notifications.data}
            onMarkRead={(id) => markRead.mutate(id)}
          />
        ) : null}
      </div>
    );
  };

  return (
    <div className="pf-app-shell" ref={shellRef}>
      <SearchPalette
        open={searchOpen}
        search={search}
        results={searchResults}
        onSearchChange={setSearch}
        onClose={() => setSearchOpen(false)}
        onSelectHref={(href) => router.push(href)}
      />

      <div className="pf-mobile-topbar print:hidden">
        <button
          type="button"
          className="pf-icon-btn"
          onClick={() => {
            setMobileOpen(true);
            setOpenPopover(null);
          }}
          aria-label="Open navigation"
        >
          <MenuIcon size={17} />
        </button>

        <Link
          href="/dashboard"
          className="pf-mobile-brand"
          onClick={() => setOpenPopover(null)}
        >
          <BrandMark size={24} />
          <span>
            <span className="text-[#0F172A]">Procure</span>
            <span className="text-[#2563EB]">Flow</span>
          </span>
        </Link>

        <div className="pf-topbar-actions">
          <button
            type="button"
            className="pf-icon-btn"
            aria-label="Search"
            onClick={openSearch}
          >
            <SearchIcon size={16} />
          </button>

          {notificationButton({ mobile: true })}
        </div>
      </div>

      {sidebar}

      <div className="pf-main">
        {demoToast ? (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-5 right-5 z-[95] flex items-center gap-2 rounded-[10px] border px-4 py-2.5 text-[12.5px] font-medium shadow-lg print:hidden ${
              demoToast.tone === 'err'
                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                : 'border-[#E2E8F0] bg-white text-[#0F172A]'
            }`}
          >
            <CheckIcon
              size={14}
              className={
                demoToast.tone === 'err' ? 'text-[#DC2626]' : 'text-[#2563EB]'
              }
            />
            <span>{demoToast.text}</span>
          </div>
        ) : null}

        {demoStatus.data?.isDemo ? (
          <div
            className="pf-demo-bar print:hidden"
            role="region"
            aria-label="Live Demo Mode Controls"
          >
            <div className="pf-demo-bar-left">
              <span className="pf-demo-pill">
                <PlayBoltIcon size={10} />
                <span>LIVE DEMO</span>
              </span>
              <span className="pf-demo-caption">
                Isolated sandbox · Switch RBAC role:
              </span>
            </div>

            <div
              className="pf-demo-roles"
              role="group"
              aria-label="Switch demo role"
            >
              {(
                [
                  ['ADMIN', 'Admin'],
                  ['FINANCE', 'Finance Approver'],
                  ['PROCUREMENT', 'Procurement'],
                  ['MANAGER', 'Manager'],
                  ['EMPLOYEE', 'Requester'],
                ] as const
              ).map(([roleKey, shortLabel]) => {
                const isCurrent = user.role === roleKey;
                return (
                  <button
                    key={roleKey}
                    type="button"
                    disabled={Boolean(demoBusy)}
                    aria-pressed={isCurrent}
                    onClick={async () => {
                      if (isCurrent || demoBusy) return;
                      setDemoBusy(roleKey);
                      try {
                        await switchDemoRole(roleKey);
                        if (!canAccessPath(roleKey, pathname)) {
                          router.replace('/dashboard');
                        }
                        showDemoToast(
                          `Switched active role to ${shortLabel}.`,
                          'ok',
                          2800,
                        );
                      } catch (err) {
                        showDemoToast(
                          err instanceof Error
                            ? err.message
                            : 'Unable to switch demo role.',
                          'err',
                          3600,
                        );
                      } finally {
                        setDemoBusy(null);
                      }
                    }}
                    className={`pf-demo-role-btn ${
                      isCurrent ? 'is-active' : ''
                    }`}
                  >
                    {demoBusy === roleKey ? 'Switching…' : shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="pf-demo-actions">
              <button
                type="button"
                disabled={Boolean(demoBusy)}
                onClick={async () => {
                  if (demoBusy) return;
                  setDemoBusy('RESET');
                  try {
                    await resetDemoData();
                    showDemoToast(
                      'Demo workspace reset to clean baseline data.',
                      'ok',
                      3200,
                    );
                  } catch (err) {
                    showDemoToast(
                      err instanceof Error
                        ? err.message
                        : 'Unable to reset demo workspace.',
                      'err',
                      3600,
                    );
                  } finally {
                    setDemoBusy(null);
                  }
                }}
                className="pf-demo-reset-btn"
              >
                <RefreshCwIcon size={12} />
                <span>
                  {demoBusy === 'RESET' ? 'Resetting…' : 'Reset Demo Data'}
                </span>
              </button>
            </div>
          </div>
        ) : null}

        <header className="pf-topbar print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <div className="pf-breadcrumb">
              <span className="truncate">{orgName}</span>
              <span aria-hidden="true">/</span>
              <strong>{current?.label ?? 'Overview'}</strong>
            </div>
            <span className="rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#475569]">
              {roleLabel}
            </span>
          </div>

          <div className="pf-topbar-right">
            <button
              type="button"
              className="pf-search"
              onClick={openSearch}
            >
              <span className="flex items-center gap-2">
                <SearchIcon size={13} className="text-[#64748B]" />
                <span>Search workspace…</span>
              </span>
              <kbd>⌘ K</kbd>
            </button>

            {notificationButton({ mobile: false })}
          </div>
        </header>

        <main className="pf-content">
          {canAccessPath(user.role, pathname) ? (
            <div
              key={`${user.organizationId}:${user.id}:${user.role}:${sessionEpoch}`}
            >
              {children}
            </div>
          ) : (
            <div className="pf-loading-screen">
              <div className="pf-spinner" />
              <span>Switching workspace view…</span>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
