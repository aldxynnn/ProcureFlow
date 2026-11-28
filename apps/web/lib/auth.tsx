'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  api,
  tokenStore,
  type RegisterWorkspacePayload,
  type RegisterWorkspaceResponse,
  type User,
} from './api';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

export const LAST_ORG_SLUG_KEY = 'pf_last_org_slug';
export const STARTER_WORKSPACE_KEY = 'pf_starter_workspace';

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, slug?: string) => Promise<void>;
  registerWorkspace: (payload: RegisterWorkspacePayload) => Promise<RegisterWorkspaceResponse>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .refresh()
      .then((d) => {
        tokenStore.set(d.accessToken);
        setUser(d.user);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      login: async (email, password, slug) => {
        const cleanSlug = slug?.trim().toLowerCase() || undefined;
        const d = await api.login({
          email,
          password,
          ...(cleanSlug ? { organizationSlug: cleanSlug } : {}),
        });
        queryClient.clear();
        tokenStore.set(d.accessToken);
        setUser(d.user);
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
        queryClient.clear();
        tokenStore.set(res.accessToken);
        setUser(res.user);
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
      logout: async () => {
        try {
          await api.logout();
        } finally {
          tokenStore.set(null);
          setUser(null);
          queryClient.clear();
        }
      },
    }),
    [user, loading, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
