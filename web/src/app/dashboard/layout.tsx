'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import Link from 'next/link';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, user, currentOrg, currentRole, orgs, setCurrentOrg, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace('/login');
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading || !isAuthenticated) {
    return (
      <div className="loading-overlay" style={{ minHeight: '100vh' }}>
        <div className="spinner" style={{ width: 24, height: 24 }}></div>
        <p className="loading-text">Loading workspace...</p>
      </div>
    );
  }

  const navLinks = [
    {
      href: '/dashboard',
      label: 'Overview',
      icon: (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="2" width="5" height="5" rx="1" />
          <rect x="9" y="2" width="5" height="5" rx="1" />
          <rect x="2" y="9" width="5" height="5" rx="1" />
          <rect x="9" y="9" width="5" height="5" rx="1" />
        </svg>
      ),
    },
    {
      href: '/dashboard/workflows',
      label: 'Workflows',
      icon: (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M9 2L3 9h5l-1 5 6-7H8l1-5z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      href: '/dashboard/runs',
      label: 'Run History',
      icon: (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <circle cx="8" cy="8" r="6" />
          <path d="M8 4v4l2.5 2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      href: '/dashboard/members',
      label: 'Members',
      icon: (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M5.5 7a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM11.5 7a2 2 0 100-4 2 2 0 000 4zM2 13.5e1a4.5 4.5 0 019 0v.5H2v-.5zM10.5 14v-.5a3.5 3.5 0 013.5-3.5h0a3.5 3.5 0 013.5 3.5v.5" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  const isActive = (href: string) => {
    if (href === '/dashboard') return pathname === '/dashboard';
    return pathname.startsWith(href);
  };

  return (
    <div className="app-layout">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <div className="sidebar-logo-icon"></div>
            <span className="sidebar-logo-text">FlowForge AI</span>
          </div>
        </div>

        {/* Org Switcher */}
        {currentOrg && (
          <div style={{ padding: '12px 12px 4px' }}>
            <div className="sidebar-section-label" style={{ padding: '0 4px 6px' }}>Organization</div>
            <select
              className="form-select"
              value={currentOrg.id}
              onChange={(e) => {
                const org = orgs.find(o => o.id === e.target.value);
                if (org) setCurrentOrg(org);
              }}
              style={{ fontSize: '12px', padding: '6px 28px 6px 10px', height: '32px', fontWeight: 550 }}
            >
              {orgs.map(org => (
                <option key={org.id} value={org.id}>{org.name}</option>
              ))}
            </select>
            <div style={{
              marginTop: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 2px',
            }}>
              <span className={`badge ${
                currentRole === 'owner' ? 'badge-emerald' :
                currentRole === 'editor' ? 'badge-violet' : 'badge-gray'
              }`} style={{ fontSize: '10px' }}>
                {currentRole}
              </span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {currentOrg.quota_used}/{currentOrg.quota_limit} runs
              </span>
            </div>
          </div>
        )}

        <nav className="sidebar-nav">
          <div className="sidebar-section-label">Navigation</div>
          {navLinks.map(link => (
            <Link
              key={link.href}
              href={link.href}
              className={`sidebar-link ${isActive(link.href) ? 'active' : ''}`}
            >
              <span className="sidebar-link-icon">{link.icon}</span>
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            marginBottom: '10px',
          }}>
            <div
              className="org-avatar"
              style={{
                background: 'var(--accent-dim)',
                color: 'var(--accent)',
                fontWeight: 700,
              }}
            >
              {user?.displayName?.[0] || '?'}
            </div>
            <div className="org-info">
              <div className="org-name" style={{ fontSize: '12px' }}>{user?.displayName}</div>
              <div className="org-role" style={{ fontSize: '10px' }}>{user?.email}</div>
            </div>
          </div>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => { logout(); router.push('/login'); }}
            style={{ width: '100%', fontSize: '12px', color: 'var(--text-tertiary)' }}
          >
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">
        {children}
      </main>
    </div>
  );
}
