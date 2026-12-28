'use client';
import { notificationText } from '../lib/audit-display';
import { useLanguage } from './language';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from '../lib/auth';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { canAccessPath, ROLE_LABELS } from '../lib/permissions';
import {
  BellIcon,
  BuildingIcon,
  CheckIcon,
  ChevronRightIcon,
  CommandIcon,
  FileTextIcon,
  ChevronDownIcon,
  GridIcon,
  HistoryIcon,
  LayersMatchIcon,
  LogoutIcon,
  MenuIcon,
  ReceiptIcon,
  RefreshCwIcon,
  RepeatIcon,
  SearchIcon,
  ShoppingCartIcon,
  SlidersIcon,
  WalletIcon,
  XIcon,
} from './icons';
import { LanguageToggle } from './language';
import { BrandLogo } from './brand-logo';
import { ThemeToggle } from './theme-toggle';

type NavItem = {
  label: string;
  href: string;
  roles: string[];
  icon: typeof GridIcon;
  group: string;
};

type OpenPopover =
  | 'demo'
  | 'topbar-profile'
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
    icon: HistoryIcon,
    group: 'Governance',
  },
  {
    label: 'Administration',
    href: '/settings',
    roles: ['ADMIN'],
    icon: SlidersIcon,
    group: 'Governance',
  },
];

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
  const { tr, lang } = useLanguage();
  return (
    <div className={`pf-notif-panel ${mobile ? 'pf-notif-panel-mobile' : ''}`}>
      <div className="pf-notif-head">
        <div>
          <strong>{tr('Notifications')}</strong>
          <span className="pf-num">
            {unread ? tr('{0} unread', unread) : tr('All caught up')}
          </span>
        </div>

        {unread ? (
          <span className="pf-notif-count pf-num">{unread}</span>
        ) : null}
      </div>

      <div className="pf-notif-list">
        {!items?.length ? (
          <div className="pf-notif-empty">{tr('No activity yet.')}</div>
        ) : (
          items.map((n: any) => (
            <button
              key={n.id}
              type="button"
              className={`pf-notif-item ${!n.readAt ? 'is-unread' : ''}`}
              onClick={() => {
                if (!n.readAt) onMarkRead(n.id);
              }}
            >
              <span className="pf-notif-icon">
                <BellIcon size={14} />
              </span>

              <span className="min-w-0 flex-1 text-left">
                <strong>{notificationText(n.title, lang)}</strong>
                <small>{notificationText(n.body, lang)}</small>
                <em className="pf-num">{formatDateTime(n.createdAt, lang)}</em>
              </span>

              {!n.readAt ? (
                <CheckIcon size={14} className="ml-auto shrink-0 text-accent" />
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
  orgName,
  userName,
  userEmail,
  userRole,
  roleLabel,
  onClose,
  onLogout,
}: {
  initials: string;
  orgName: string;
  userName: string;
  userEmail: string;
  userRole: string;
  roleLabel: string;
  onClose: () => void;
  onLogout: () => Promise<void>;
}) {
  const { tr } = useLanguage();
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
        <span className="truncate pr-2" title={orgName}>
          {orgName}
        </span>
        <strong className="shrink-0">{roleLabel}</strong>
      </div>

      <div className="pf-profile-actions">
        {userRole === 'ADMIN' ? (
          <Link href="/settings" className="pf-profile-item" onClick={onClose}>
            <SlidersIcon size={15} />
            {tr('Workspace settings')}
          </Link>
        ) : (
          <Link href="/dashboard" className="pf-profile-item" onClick={onClose}>
            <GridIcon size={15} />
            {tr('Workspace overview')}
          </Link>
        )}

        <button
          type="button"
          className="pf-profile-item pf-profile-item-danger"
          onClick={onLogout}
        >
          <LogoutIcon size={15} />
          {tr('Sign out')}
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
  const { tr } = useLanguage();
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
      aria-label={tr('Search workspace navigation')}
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) {
          onClose();
        }
      }}
    >
      <div className="pf-command-panel">
        <div className="flex items-center gap-3 border-b border-line-subtle px-4 py-3.5">
          <SearchIcon size={16} className="shrink-0 text-ink-tertiary" />
          <input
            autoFocus
            aria-label={tr('Search workspace modules')}
            className="pf-command-input"
            value={search}
            onChange={(event) => {
              onSearchChange(event.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            placeholder={tr('Jump to module or procurement view…')}
          />
          <kbd className="pf-command-kbd">ESC</kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-2">
          {!results.length ? (
            <div className="px-4 py-8 text-center text-sm text-ink-tertiary">
              {tr('No destinations match &ldquo;')}
              {search}
              {tr('&rdquo;.')}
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
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-line bg-subtle text-ink-secondary">
                  <CommandIcon size={14} />
                </span>
                <span className="min-w-0">
                  <strong>{item.label}</strong>
                  <small>{item.group}</small>
                </span>
                <ChevronRightIcon
                  size={15}
                  className="ml-auto shrink-0 text-ink-tertiary"
                />
              </Link>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line-subtle bg-subtle px-4 py-2.5 text-xs text-ink-tertiary">
          <span>{tr('↑↓ navigate · ↵ open')}</span>
          <span className="pf-mono">⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { tr } = useLanguage();
  const { user, loading, sessionEpoch, switchDemoRole, resetDemoData, logout } =
    useAuth();

  const queryClient = useQueryClient();
  const pathname = usePathname();
  const router = useRouter();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const [roleRedirecting, setRoleRedirecting] = useState(false);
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
      if (target?.closest('.pf-popover-anchor')) {
        return;
      }
      setOpenPopover(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [openPopover]);

  useEffect(() => {
    const onCustomSearch = () => {
      setOpenPopover(null);
      setSearchOpen(true);
    };
    window.addEventListener('pf:open-search', onCustomSearch);
    return () => window.removeEventListener('pf:open-search', onCustomSearch);
  }, []);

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

  const unread = notifications.data?.filter((n: any) => !n.readAt).length ?? 0;

  const markRead = useMutation({
    mutationFn: (id: string) => api.readNotification(id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
    setOpenPopover(null);
    setSearchOpen(false);
    setRoleRedirecting(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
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
    () =>
      nav
        .filter((item) => item.roles.includes(user?.role ?? ''))
        .map((item) => ({
          ...item,
          label: tr(item.label),
          group: tr(item.group),
        })),
    [user?.role, tr],
  );

  const groups = useMemo(
    () => Array.from(new Set(links.map((link) => link.group))),
    [links],
  );

  const searchResults = useMemo(() => {
    const query = search.trim().toLowerCase();
    return links
      .filter(
        (route) =>
          route.roles.includes(user?.role ?? '') &&
          route.label.toLowerCase().includes(query),
      )
      .slice(0, 8);
  }, [search, user?.role, links]);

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
        <span>{tr('Loading workspace…')}</span>
      </div>
    );
  }

  if (!user) {
    return <div className="pf-loading-screen">{tr('Redirecting…')}</div>;
  }

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .map((value) => value[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const orgName = organization.data?.name ?? tr('Organization workspace');
  const roleLabel = tr(
    ROLE_LABELS[user.role as keyof typeof ROLE_LABELS] ?? user.role,
  );

  const handleLogout = async () => {
    setOpenPopover(null);
    await logout();
    router.replace('/');
  };

  const notificationButton = ({ mobile = false }: { mobile?: boolean }) => {
    const popover = mobile ? 'mobile-notifications' : 'desktop-notifications';
    const active = openPopover === popover;

    return (
      <div className="pf-popover-anchor">
        <button
          type="button"
          className={`pf-icon-btn ${active ? 'is-active' : ''}`}
          aria-label={tr(
            'Notifications{0}',
            unread ? tr(', {0} unread', unread) : '',
          )}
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
            <span aria-hidden="true" className="pf-notif-badge pf-num">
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

      {/* Mobile Slide-Over Navigation Drawer (< 1024px) */}
      {mobileOpen ? (
        <button
          type="button"
          className="pf-sidebar-overlay"
          aria-label={tr('Close navigation')}
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <aside className={`pf-mobile-drawer ${mobileOpen ? 'is-open' : ''}`}>
        <div className="pf-sidebar-head">
          <Link href="/dashboard" onClick={() => setMobileOpen(false)}>
            <BrandLogo showTagline={false} />
          </Link>
          <button
            type="button"
            className="pf-mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label={tr('Close navigation')}
          >
            <XIcon size={16} />
          </button>
        </div>
        <button
          type="button"
          className="pf-search"
          onClick={() => {
            setMobileOpen(false);
            openSearch();
          }}
        >
          <SearchIcon size={16} />
          {tr('Quick search')}
          <kbd>Ctrl K</kbd>
        </button>
        <nav className="pf-nav" aria-label={tr('Primary navigation')}>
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
                    </Link>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="pf-workspace-switcher">
          <div className="pf-workspace-icon">
            <BuildingIcon size={15} />
          </div>

          <div className="min-w-0">
            <div className="pf-workspace-label">{roleLabel}</div>
            <div className="pf-workspace-name" title={orgName}>
              {orgName}
            </div>
          </div>

          <span className="pf-workspace-status" aria-hidden="true" />
        </div>
        <div className="pf-sidebar-footer">
          <button
            type="button"
            className="pf-profile-item pf-profile-item-danger"
            onClick={handleLogout}
          >
            <LogoutIcon size={15} />
            {tr('Sign out (')}
            {user.name})
          </button>
        </div>
      </aside>

      <header className="pf-app-bar print:hidden">
        <button
          type="button"
          className="pf-icon-btn pf-mobile-menu"
          onClick={() => {
            setMobileOpen(true);
            setOpenPopover(null);
          }}
          aria-label={tr('Open navigation')}
        >
          <MenuIcon size={18} />
        </button>
        <div className="pf-context">
          {links.find(
            (link) =>
              pathname === link.href || pathname.startsWith(link.href + '/'),
          )?.label ?? tr('Workspace')}
        </div>
        <Link
          className="pf-mobile-mark"
          href="/dashboard"
          aria-label="ProcureFlow"
        >
          <BrandLogo size="sm" showTagline={false} />
        </Link>
        <div className="pf-utilities">
          {demoStatus.data?.isDemo && (
            <div
              className="pf-popover-anchor"
              role="region"
              aria-label={tr('Live Demo Mode Controls')}
            >
              <button
                type="button"
                className="pf-demo-trigger"
                disabled={!!demoBusy}
                aria-label={tr('Demo options')}
                aria-expanded={openPopover === 'demo'}
                onClick={() => togglePopover('demo')}
              >
                <span className="pf-dot" />
                Demo<span className="pf-role-name"> · {roleLabel}</span>
                <ChevronDownIcon size={15} />
              </button>
              {openPopover === 'demo' && (
                <div className="pf-profile-menu pf-switch">
                  <div className="px-3 py-2 text-xs text-ink-tertiary">
                    {tr('Switch demo role')}
                  </div>
                  <div
                    className="pf-demo-roles"
                    role="group"
                    aria-label={tr('Switch demo role')}
                  >
                    {(
                      [
                        ['ADMIN', 'Admin'],
                        ['FINANCE', tr('Finance Approver')],
                        ['PROCUREMENT', tr('Procurement')],
                        ['MANAGER', tr('Manager')],
                        ['EMPLOYEE', tr('Requester')],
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
                            setOpenPopover(null);
                            setDemoBusy(roleKey);
                            const needsDashboard = !canAccessPath(
                              roleKey,
                              pathname,
                            );
                            const isScopedDetail =
                              /^\/(orders|requests)\/[^/]+$/.test(pathname) &&
                              pathname !== '/requests/new';
                            if (needsDashboard) {
                              setRoleRedirecting(true);
                              router.replace('/dashboard');
                            } else if (isScopedDetail) {
                              setRoleRedirecting(true);
                              router.replace(
                                pathname.startsWith('/orders/')
                                  ? '/orders'
                                  : '/requests',
                              );
                            }
                            try {
                              await switchDemoRole(roleKey);
                              showDemoToast(
                                tr('Switched active role to {0}.', shortLabel),
                                'ok',
                                2800,
                              );
                            } catch (err) {
                              showDemoToast(
                                err instanceof Error
                                  ? err.message
                                  : tr('Unable to switch demo role.'),
                                'err',
                                3600,
                              );
                            } finally {
                              setDemoBusy(null);
                            }
                          }}
                          className={`pf-profile-item pf-demo-role-btn ${
                            isCurrent ? 'is-active' : ''
                          }`}
                        >
                          {demoBusy === roleKey ? tr('Switching…') : shortLabel}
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
                        setOpenPopover(null);
                        setDemoBusy('RESET');
                        try {
                          await resetDemoData();
                          showDemoToast(
                            tr('Demo workspace reset to clean baseline data.'),
                            'ok',
                            3200,
                          );
                        } catch (err) {
                          showDemoToast(
                            err instanceof Error
                              ? err.message
                              : tr('Unable to reset demo workspace.'),
                            'err',
                            3600,
                          );
                        } finally {
                          setDemoBusy(null);
                        }
                      }}
                      className="pf-profile-item pf-demo-reset-btn"
                    >
                      <RefreshCwIcon size={13} />
                      <span>
                        {demoBusy === 'RESET'
                          ? tr('Resetting…')
                          : tr('Reset Demo Data')}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          <LanguageToggle />
          <ThemeToggle />

          {notificationButton({ mobile: false })}

          <div className="pf-popover-anchor">
            <button
              type="button"
              className={`pf-avatar-trigger ${
                openPopover === 'topbar-profile' ? 'is-open' : ''
              }`}
              aria-label={tr('Account menu for {0}', user.name)}
              aria-expanded={openPopover === 'topbar-profile'}
              title={`${user.name} · ${roleLabel}`}
              onClick={() => togglePopover('topbar-profile')}
            >
              {initials}
            </button>

            {openPopover === 'topbar-profile' ? (
              <ProfileMenu
                initials={initials}
                orgName={orgName}
                userName={user.name}
                userEmail={user.email}
                userRole={user.role}
                roleLabel={roleLabel}
                onClose={() => setOpenPopover(null)}
                onLogout={handleLogout}
              />
            ) : null}
          </div>
        </div>
      </header>
      <div className="pf-main">
        {demoToast ? (
          <div
            role="status"
            aria-live="polite"
            className={`pf-toast fixed bottom-5 right-5 z-[95] flex items-center gap-2 px-4 py-2.5 text-sm font-medium print:hidden ${
              demoToast.tone === 'err' ? 'pf-toast-error' : ''
            }`}
          >
            <CheckIcon
              size={15}
              className={
                demoToast.tone === 'err' ? 'text-danger' : 'text-accent'
              }
            />
            <span>{demoToast.text}</span>
          </div>
        ) : null}

        <main className="pf-content">
          {!roleRedirecting && canAccessPath(user.role, pathname) ? (
            <div
              key={`${user.organizationId}:${user.id}:${user.role}:${sessionEpoch}`}
            >
              {children}
            </div>
          ) : (
            <div className="pf-loading-screen">
              <div className="pf-spinner" />
              <span>{tr('Switching workspace view…')}</span>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
