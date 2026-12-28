'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  api,
  tokenStore,
  type DemoWakeupInfo,
  type RegisterWorkspacePayload,
  type RegisterWorkspaceResponse,
  type User,
} from './api';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

export const LAST_ORG_SLUG_KEY = 'pf_last_org_slug';
export const STARTER_WORKSPACE_KEY = 'pf_starter_workspace';
export const HAS_SESSION_HINT_KEY = 'pf_has_session';

const PUBLIC_AUTH_ROUTES = new Set(['/', '/login', '/register', '/setup']);

function setSessionHint(active: boolean) {
  try {
    if (active) {
      window.localStorage.setItem(HAS_SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(HAS_SESSION_HINT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function hasSessionHint(): boolean {
  try {
    return window.localStorage.getItem(HAS_SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  sessionEpoch: number;
  login: (email: string, password: string, slug?: string) => Promise<void>;
  registerWorkspace: (
    payload: RegisterWorkspacePayload,
  ) => Promise<RegisterWorkspaceResponse>;
  startDemo: (
    role?: string,
    onWakeup?: (info: DemoWakeupInfo) => void,
  ) => Promise<void>;
  switchDemoRole: (role: string) => Promise<void>;
  resetDemoData: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionEpoch, setSessionEpoch] = useState(0);

  useEffect(() => {
    let active = true;
    const onPublicAuthRoute = PUBLIC_AUTH_ROUTES.has(window.location.pathname);
    if (onPublicAuthRoute && !hasSessionHint()) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return () => {
        active = false;
      };
    }

    // Skip the first effect if React already cleaned it up before the refresh starts.
    Promise.resolve()
      .then(() => (active ? api.refresh() : null))
      .then((d) => {
        if (!active || !d) return;
        tokenStore.set(d.accessToken);
        setUser(d.user);
        setSessionHint(true);
      })
      .catch(() => {
        if (active) setSessionHint(false);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      sessionEpoch,
      login: async (email, password, slug) => {
        const cleanSlug = slug?.trim().toLowerCase() || undefined;
        const d = await api.login({
          email,
          password,
          ...(cleanSlug ? { organizationSlug: cleanSlug } : {}),
        });
        tokenStore.set(d.accessToken);
        setSessionHint(true);
        queryClient.clear();
        setUser(d.user);
        setSessionEpoch((n) => n + 1);
        if (cleanSlug) {
          try {
            window.localStorage.setItem(LAST_ORG_SLUG_KEY, cleanSlug);
          } catch {
            // ignore storage errors
          }
        }
      },
      registerWorkspace: async (payload) => {
        const res = await api.registerWorkspace(payload);
        tokenStore.set(res.accessToken);
        setSessionHint(true);
        queryClient.clear();
        setUser(res.user);
        setSessionEpoch((n) => n + 1);
        try {
          window.localStorage.setItem(LAST_ORG_SLUG_KEY, res.organization.slug);
          if (res.starterAccounts?.length) {
            window.sessionStorage.setItem(
              STARTER_WORKSPACE_KEY,
              JSON.stringify({
                organizationName: res.organization.name,
                organizationSlug: res.organization.slug,
                starterAccounts: res.starterAccounts,
              }),
            );
          } else {
            window.sessionStorage.removeItem(STARTER_WORKSPACE_KEY);
          }
        } catch {
          // ignore storage errors
        }
        return res;
      },
      startDemo: async (role, onWakeup) => {
        const res = await api.startDemo(role, onWakeup);
        tokenStore.set(res.accessToken);
        setSessionHint(true);
        queryClient.clear();
        setUser(res.user);
        setSessionEpoch((n) => n + 1);
        try {
          window.sessionStorage.removeItem(STARTER_WORKSPACE_KEY);
        } catch {
          // ignore storage errors
        }
      },
      switchDemoRole: async (role) => {
        const res = await api.switchDemoRole(role);
        tokenStore.set(res.accessToken);
        setSessionHint(true);
        queryClient.removeQueries();
        setUser(res.user);
        setSessionEpoch((n) => n + 1);
      },
      resetDemoData: async () => {
        const res = await api.resetDemoData();
        tokenStore.set(res.accessToken);
        setSessionHint(true);
        queryClient.removeQueries();
        setUser(res.user);
        setSessionEpoch((n) => n + 1);
      },
      logout: async () => {
        try {
          await api.logout();
        } finally {
          tokenStore.set(null);
          setSessionHint(false);
          setUser(null);
          queryClient.clear();
          setSessionEpoch((n) => n + 1);
        }
      },
    }),
    [user, loading, sessionEpoch, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
