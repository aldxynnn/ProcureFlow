'use client';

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
  FolderIcon,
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
import { BrandMark } from './brand-logo';
import { ThemeToggle } from './theme-toggle';

type NavItem = {
  label: string;
  href: string;
  roles: string[];
  icon: typeof GridIcon;
  group: string;
};

type OpenPopover =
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
                <BellIcon size={14} />
              </span>

              <span className="min-w-0 flex-1 text-left">
                <strong>{n.title}</strong>
                <small>{n.body}</small>
                <em className="pf-num">{formatDateTime(n.createdAt)}</em>
              </span>

              {!n.readAt ? (
                <CheckIcon
                  size={14}
                  className="ml-auto shrink-0 text-accent"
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
          <Link
            href="/settings"
            className="pf-profile-item"
            onClick={onClose}
          >
            <SlidersIcon size={15} />
            Workspace settings
          </Link>
        ) : (
          <Link
            href="/dashboard"
            className="pf-profile-item"
            onClick={onClose}
          >
            <GridIcon size={15} />
            Workspace overview
          </Link>
        )}

        <button
          type="button"
          className="pf-profile-item pf-profile-item-danger"
          onClick={onLogout}
        >
          <LogoutIcon size={15} />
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
        <div className="flex items-center gap-3 border-b border-line-subtle px-4 py-3.5">
          <SearchIcon size={16} className="shrink-0 text-ink-tertiary" />
          <input
            autoFocus
            aria-label="Search workspace modules"
            className="pf-command-input"
            value={search}
            onChange={(event) => {
              onSearchChange(event.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            placeholder="Jump to module or procurement view…"
          />
          <kbd className="pf-command-kbd">ESC</kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-2">
          {!results.length ? (
            <div className="px-4 py-8 text-center text-sm text-ink-tertiary">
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
    () => nav.filter((item) => item.roles.includes(user?.role ?? '')),
    [user?.role],
  );

  const groups = useMemo(
    () => Array.from(new Set(links.map((link) => link.group))),
    [links],
  );

  const railShortcuts = useMemo(() => {
    const role = user?.role ?? '';
    const candidates = [
      {
        label: 'Purchase requests',
        href: '/requests',
        icon: FolderIcon,
        roles: ['EMPLOYEE', 'MANAGER', 'PROCUREMENT', 'ADMIN'],
      },
      {
        label: 'Overview',
        href: '/dashboard',
        icon: GridIcon,
        roles: ['EMPLOYEE', 'MANAGER', 'PROCUREMENT', 'FINANCE', 'ADMIN'],
      },
      {
        label: 'RFQs & Sourcing',
        href: '/rfqs',
        icon: RepeatIcon,
        roles: ['PROCUREMENT', 'ADMIN'],
      },
      {
        label: '3-Way Match Audit',
        href: '/three-way-match',
        icon: LayersMatchIcon,
        roles: ['FINANCE', 'PROCUREMENT', 'ADMIN', 'MANAGER'],
      },
      {
        label: 'Budgets',
        href: '/budgets',
        icon: WalletIcon,
        roles: ['EMPLOYEE', 'MANAGER', 'PROCUREMENT', 'FINANCE', 'ADMIN'],
      },
      {
        label: 'Administration',
        href: '/settings',
        icon: SlidersIcon,
        roles: ['ADMIN'],
      },
    ];
    return candidates.filter((c) => c.roles.includes(role)).slice(0, 5);
  }, [user?.role]);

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

      {/* Mobile Top Bar (< 1024px) */}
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
          <MenuIcon size={18} />
        </button>

        <Link
          href="/dashboard"
          className="pf-mobile-brand"
          onClick={() => setOpenPopover(null)}
        >
          <BrandMark size={26} />
          <span>
            <span className="pf-brand-procure text-ink">Procure</span>
            <span className="pf-brand-flow text-ink-secondary">Flow</span>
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

          <ThemeToggle compact />

          {notificationButton({ mobile: true })}
        </div>
      </div>

      {/* Mobile Slide-Over Navigation Drawer (< 1024px) */}
      {mobileOpen ? (
        <button
          type="button"
          className="pf-sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <aside className={`pf-mobile-drawer ${mobileOpen ? 'is-open' : ''}`}>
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

        <nav className="pf-nav" aria-label="Mobile navigation">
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

        <div className="pf-sidebar-footer">
          <button
            type="button"
            className="pf-profile-item pf-profile-item-danger"
            onClick={handleLogout}
          >
            <LogoutIcon size={15} />
            Sign out ({user.name})
          </button>
        </div>
      </aside>

      {/* Desktop Top Horizontal Pill Navigation Bar (Quantix Reference Chrome) */}
      <header className="pf-top-shell-bar print:hidden">
        <Link
          href="/dashboard"
          className="pf-topnav-brand"
          title={`${orgName} — ${roleLabel}`}
        >
          <BrandMark size={30} />
        </Link>

        <nav className="pf-topnav-links" aria-label="Primary navigation">
          {links.map((link) => {
            const active =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={`pf-topnav-pill ${active ? 'is-active' : ''}`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="pf-topnav-utilities">
          <ThemeToggle />

          {notificationButton({ mobile: false })}

          <div className="pf-popover-anchor">
            <button
              type="button"
              className={`pf-avatar-trigger ${
                openPopover === 'topbar-profile' ? 'is-open' : ''
              }`}
              aria-label={`Account menu for ${user.name}`}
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

      {/* Body Row: Detached Left Circular Utility Rail + Main Canvas */}
      <div className="pf-shell-body">
        <aside
          className="pf-left-rail print:hidden"
          aria-label="Quick navigation rail"
        >
          <div className="pf-rail-stack">
            <button
              type="button"
              onClick={openSearch}
              title="Quick search (⌘K / Ctrl+K)"
              aria-label="Quick search workspace"
              className="pf-rail-btn"
            >
              <SearchIcon size={17} />
            </button>

            {railShortcuts.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => router.push(item.href)}
                  title={item.label}
                  aria-label={`Quick jump to ${item.label}`}
                  className={`pf-rail-btn ${active ? 'is-active' : ''}`}
                >
                  <Icon size={17} />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="pf-rail-btn"
          >
            <LogoutIcon size={17} />
          </button>
        </aside>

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

          {demoStatus.data?.isDemo ? (
            <div
              className="pf-demo-bar print:hidden"
              role="region"
              aria-label="Live Demo Mode Controls"
            >
              <div className="pf-demo-bar-left">
                <span className="pf-demo-pill">SANDBOX</span>
                <span className="pf-demo-caption">
                  {orgName} · Switch role:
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
                        const needsDashboard = !canAccessPath(roleKey, pathname);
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
                  <RefreshCwIcon size={13} />
                  <span>
                    {demoBusy === 'RESET' ? 'Resetting…' : 'Reset Demo Data'}
                  </span>
                </button>
              </div>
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
                <span>Switching workspace view…</span>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
