'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { graphqlQuery } from './graphql';

export interface User {
  id: string;
  email: string;
  displayName: string;
}

export interface Org {
  id: string;
  name: string;
  slug: string;
  quota_limit: number;
  quota_used: number;
}

export interface OrgMember {
  id: string;
  user_id: string;
  org_id: string;
  role: 'owner' | 'editor' | 'viewer';
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  currentOrg: Org | null;
  currentRole: string;
  orgs: Org[];
  memberships: OrgMember[];
}

interface AuthContextType extends AuthState {
  login: (email: string, userId: string) => void;
  logout: () => void;
  setCurrentOrg: (org: Org) => void;
  refreshOrgs: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const DEMO_USERS: Record<string, User> = {
  'alice': { id: '00000000-0000-0000-0000-000000000001', email: 'alice@acme.com', displayName: 'Alice (Org A Owner)' },
  'bob': { id: '00000000-0000-0000-0000-000000000002', email: 'bob@acme.com', displayName: 'Bob (Org A Editor)' },
  'carol': { id: '00000000-0000-0000-0000-000000000003', email: 'carol@acme.com', displayName: 'Carol (Org A Viewer)' },
  'dave': { id: '00000000-0000-0000-0000-000000000004', email: 'dave@nova.com', displayName: 'Dave (Org B Owner)' },
  'eve': { id: '00000000-0000-0000-0000-000000000005', email: 'eve@nova.com', displayName: 'Eve (Org B Editor)' },
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    isAuthenticated: false,
    isLoading: true,
    currentOrg: null,
    currentRole: '',
    orgs: [],
    memberships: [],
  });

  const fetchOrgsForUser = useCallback(async (userId: string) => {
    try {
      const data = await graphqlQuery(
        `
          query GetUserOrgs($userId: uuid!) {
            org_members(where: { user_id: { _eq: $userId } }) {
              id
              user_id
              org_id
              role
              organization {
                id
                name
                slug
                quota_limit
                quota_used
              }
            }
          }
        `,
        { userId },
        userId
      );

      const members = data?.org_members || [];
      const orgs = members.map((m: any) => m.organization).filter(Boolean);
      return { orgs, memberships: members };
    } catch (err) {
      console.error('Failed to fetch orgs:', err);
      return { orgs: [], memberships: [] };
    }
  }, []);

  const login = useCallback(async (email: string, userId: string) => {
    const user = Object.values(DEMO_USERS).find(u => u.id === userId) || {
      id: userId,
      email,
      displayName: email.split('@')[0],
    };

    const { orgs, memberships } = await fetchOrgsForUser(userId);
    const currentOrg = orgs[0] || null;
    const currentMembership = memberships.find((m: OrgMember) => m.org_id === currentOrg?.id);

    setState({
      user,
      isAuthenticated: true,
      isLoading: false,
      currentOrg,
      currentRole: currentMembership?.role || '',
      orgs,
      memberships,
    });

    if (typeof window !== 'undefined') {
      localStorage.setItem('wf_user', JSON.stringify(user));
    }
  }, [fetchOrgsForUser]);

  const logout = useCallback(() => {
    setState({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      currentOrg: null,
      currentRole: '',
      orgs: [],
      memberships: [],
    });
    if (typeof window !== 'undefined') {
      localStorage.removeItem('wf_user');
    }
  }, []);

  const setCurrentOrg = useCallback((org: Org) => {
    setState(prev => {
      const membership = prev.memberships.find(m => m.org_id === org.id);
      return {
        ...prev,
        currentOrg: org,
        currentRole: membership?.role || '',
      };
    });
  }, []);

  const refreshOrgs = useCallback(async () => {
    if (!state.user) return;
    const { orgs, memberships } = await fetchOrgsForUser(state.user.id);
    setState(prev => {
      const currentOrg = prev.currentOrg
        ? orgs.find((o: Org) => o.id === prev.currentOrg!.id) || orgs[0]
        : orgs[0];
      const membership = memberships.find((m: OrgMember) => m.org_id === currentOrg?.id);
      return {
        ...prev,
        orgs,
        memberships,
        currentOrg: currentOrg || null,
        currentRole: membership?.role || '',
      };
    });
  }, [state.user, fetchOrgsForUser]);

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem('wf_user') : null;
    if (stored) {
      try {
        const user = JSON.parse(stored);
        login(user.email, user.id);
      } catch {
        setState(prev => ({ ...prev, isLoading: false }));
      }
    } else {
      setState(prev => ({ ...prev, isLoading: false }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, login, logout, setCurrentOrg, refreshOrgs }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
