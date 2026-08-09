'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, DEMO_USERS } from '@/lib/auth';

export default function LoginPage() {
  const [activeTab, setActiveTab] = useState<'demo' | 'custom'>('demo');
  const [email, setEmail] = useState('');
  const [userId, setUserId] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [hoveredUser, setHoveredUser] = useState<string | null>(null);
  const { login } = useAuth();
  const router = useRouter();

  const handleDemoLogin = async (userKey: string) => {
    setLoading(true);
    setError('');
    try {
      const user = DEMO_USERS[userKey];
      await login(user.email, user.id);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCustomLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !userId) { setError('Both fields required'); return; }
    setLoading(true);
    setError('');
    try {
      await login(email, userId);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const demoUsers = [
    { key: 'alice', label: 'Alice', org: 'Acme AI Labs', role: 'Owner', initial: 'A', gradient: 'linear-gradient(135deg, #2dd4a8, #22d3ee)' },
    { key: 'bob', label: 'Bob', org: 'Acme AI Labs', role: 'Editor', initial: 'B', gradient: 'linear-gradient(135deg, #a78bfa, #818cf8)' },
    { key: 'carol', label: 'Carol', org: 'Acme AI Labs', role: 'Viewer', initial: 'C', gradient: 'linear-gradient(135deg, #71717a, #a1a1aa)' },
    { key: 'dave', label: 'Dave', org: 'Nova Research', role: 'Owner', initial: 'D', gradient: 'linear-gradient(135deg, #34d399, #2dd4a8)' },
    { key: 'eve', label: 'Eve', org: 'Nova Research', role: 'Editor', initial: 'E', gradient: 'linear-gradient(135deg, #fbbf24, #f97316)' },
  ];

  return (
    <div className="auth-page">
      {/* Left: Visual panel */}
      <div className="auth-visual">
        <div className="auth-visual-content">
          <h1 className="auth-visual-title">
            Build AI workflows<br />
            <span>that actually run.</span>
          </h1>
          <p className="auth-visual-desc">
            Chain LLM calls, HTTP requests, conditional branches, and approval gates
            into production-ready pipelines — with real-time execution monitoring.
          </p>

          {/* Mini workflow preview */}
          <div style={{
            marginTop: 32,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            maxWidth: 280,
            marginLeft: 'auto',
            marginRight: 'auto',
          }}>
            {[
              { icon: '🤖', label: 'LLM Call', color: 'var(--info-dim)' },
              { icon: '🔀', label: 'Branch on sentiment', color: 'var(--warning-dim)' },
              { icon: '🌐', label: 'HTTP Request', color: 'rgba(34,211,238,0.1)' },
              { icon: '✅', label: 'Approval Gate', color: 'var(--success-dim)' },
              { icon: '💾', label: 'Save Results', color: 'var(--secondary-dim)' },
            ].map((step, i) => (
              <div key={i} style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 12px',
                background: step.color,
                borderRadius: 'var(--radius-sm)',
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--text-secondary)',
                animation: `fade-in 0.3s ease ${i * 0.1}s both`,
              }}>
                <span style={{ fontSize: 14 }}>{step.icon}</span>
                {step.label}
                {i < 4 && (
                  <span style={{ marginLeft: 'auto', color: 'var(--text-ghost)', fontSize: 10 }}>→</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Auth form */}
      <div className="auth-form-side">
        <div className="auth-card">
          <div className="auth-logo">
            <div className="auth-logo-icon"></div>
            <h2 className="auth-logo-title">FlowForge AI</h2>
            <p className="auth-logo-subtitle">Sign in to your workspace</p>
          </div>

          <div className="auth-tabs">
            <button
              className={`auth-tab ${activeTab === 'demo' ? 'active' : ''}`}
              onClick={() => setActiveTab('demo')}
            >
              Demo Users
            </button>
            <button
              className={`auth-tab ${activeTab === 'custom' ? 'active' : ''}`}
              onClick={() => setActiveTab('custom')}
            >
              Custom
            </button>
          </div>

          {error && <div className="auth-error">{error}</div>}

          {activeTab === 'demo' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8, lineHeight: 1.6 }}>
                Pick a user to explore. Each belongs to a different org with a different role —
                cross-org isolation is enforced.
              </p>
              {demoUsers.map(user => (
                <button
                  key={user.key}
                  onClick={() => handleDemoLogin(user.key)}
                  disabled={loading}
                  onMouseEnter={() => setHoveredUser(user.key)}
                  onMouseLeave={() => setHoveredUser(null)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 14px',
                    background: hoveredUser === user.key ? 'var(--bg-hover)' : 'var(--bg-surface)',
                    border: `1px solid ${hoveredUser === user.key ? 'var(--border-hover)' : 'var(--border)'}`,
                    borderRadius: 'var(--radius-md)',
                    cursor: 'pointer',
                    transition: 'all 120ms ease',
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font)',
                    width: '100%',
                    textAlign: 'left',
                    opacity: loading ? 0.5 : 1,
                  }}
                >
                  <div style={{
                    width: 32,
                    height: 32,
                    borderRadius: 'var(--radius-sm)',
                    background: user.gradient,
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 700,
                    fontSize: 13,
                    color: '#09090b',
                    flexShrink: 0,
                  }}>
                    {user.initial}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '-0.01em' }}>{user.label}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span>{user.org}</span>
                      <span style={{
                        padding: '0 6px',
                        borderRadius: 'var(--radius-full)',
                        background: user.role === 'Owner' ? 'var(--accent-dim)' : user.role === 'Editor' ? 'var(--secondary-dim)' : 'var(--bg-hover)',
                        color: user.role === 'Owner' ? 'var(--accent)' : user.role === 'Editor' ? 'var(--secondary)' : 'var(--text-tertiary)',
                        fontSize: 10,
                        fontWeight: 600,
                      }}>
                        {user.role}
                      </span>
                    </div>
                  </div>
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ color: 'var(--text-ghost)', flexShrink: 0 }}>
                    <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </button>
              ))}

              {/* Org grouping indicator */}
              <div style={{
                marginTop: 12,
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
                fontSize: 11,
                color: 'var(--text-muted)',
                lineHeight: 1.6,
              }}>
                <strong style={{ color: 'var(--text-tertiary)' }}>Two orgs, five users.</strong> Log in as Dave (Org B) after using Alice (Org A) to verify cross-org isolation — Dave cannot see Org A data.
              </div>
            </div>
          ) : (
            <form onSubmit={handleCustomLogin}>
              <div className="form-group">
                <label className="form-label">Email</label>
                <input
                  type="email"
                  className="form-input"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="user@example.com"
                />
              </div>
              <div className="form-group">
                <label className="form-label">User ID (UUID)</label>
                <input
                  type="text"
                  className="form-input"
                  value={userId}
                  onChange={e => setUserId(e.target.value)}
                  placeholder="00000000-0000-0000-0000-000000000001"
                  style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%' }} disabled={loading}>
                {loading ? <span className="spinner"></span> : 'Sign In'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
