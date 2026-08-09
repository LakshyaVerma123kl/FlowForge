'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { graphqlQuery } from '@/lib/graphql';
import { GET_ORG_STATS, GET_ORG_RUNS } from '@/lib/queries';
import Link from 'next/link';

export default function DashboardPage() {
  const { currentOrg, currentRole } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [recentRuns, setRecentRuns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentOrg) return;
    
    const fetchData = async () => {
      setLoading(true);
      try {
        const [statsData, runsData] = await Promise.all([
          graphqlQuery(GET_ORG_STATS, { orgId: currentOrg.id }),
          graphqlQuery(GET_ORG_RUNS, { orgId: currentOrg.id }),
        ]);
        setStats(statsData);
        setRecentRuns(runsData.workflow_runs || []);
      } catch (err) {
        console.error('Failed to fetch dashboard data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [currentOrg]);

  if (!currentOrg) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">🏢</div>
        <h2 className="empty-state-title">No Organization</h2>
        <p className="empty-state-desc">You&apos;re not a member of any organization yet.</p>
      </div>
    );
  }

  const org = stats?.organizations_by_pk;
  const quotaPercentage = org ? Math.round((org.quota_used / org.quota_limit) * 100) : 0;
  const totalRuns = stats?.workflow_runs_aggregate?.aggregate?.count || 0;
  const totalWorkflows = stats?.workflows_aggregate?.aggregate?.count || 0;

  const getStatusBadge = (status: string) => {
    const map: Record<string, string> = {
      completed: 'badge-emerald',
      running: 'badge-blue',
      paused: 'badge-amber',
      failed: 'badge-rose',
      pending: 'badge-gray',
      cancelled: 'badge-gray',
    };
    return map[status] || 'badge-gray';
  };

  const formatTime = (ts: string) => {
    if (!ts) return '—';
    const d = new Date(ts);
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <>
      <header className="page-header">
        <div className="page-header-content">
          <div>
            <h1 className="page-title">Overview</h1>
            <p className="page-subtitle">{currentOrg.name}</p>
          </div>
          {currentRole !== 'viewer' && (
            <Link href="/dashboard/workflows/new" className="btn btn-primary">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M8 3v10M3 8h10" strokeLinecap="round" />
              </svg>
              New Workflow
            </Link>
          )}
        </div>
      </header>

      <div className="page-body">
        {/* Stats Grid */}
        <div className="stats-grid" style={{ marginBottom: 20 }}>
          <div className="stat-card">
            <div className="stat-label">Workflows</div>
            <div className="stat-value" style={{ color: 'var(--accent)' }}>
              {loading ? '—' : totalWorkflows}
            </div>
            <div className="stat-meta">Active in workspace</div>
          </div>

          <div className="stat-card">
            <div className="stat-label">Total Runs</div>
            <div className="stat-value" style={{ color: 'var(--secondary)' }}>
              {loading ? '—' : totalRuns}
            </div>
            <div className="stat-meta">All-time executions</div>
          </div>

          <div className="stat-card">
            <div className="stat-label">Your Role</div>
            <div className="stat-value" style={{
              color: currentRole === 'owner' ? 'var(--accent)' :
                currentRole === 'editor' ? 'var(--secondary)' : 'var(--text-secondary)',
              textTransform: 'capitalize',
              fontSize: 22,
              fontWeight: 700,
            }}>
              {currentRole || '—'}
            </div>
            <div className="stat-meta">Permission level</div>
          </div>

          <div className="stat-card">
            <div className="stat-label">Quota Usage</div>
            <div className="stat-value" style={{
              color: quotaPercentage > 80 ? 'var(--danger)' :
                quotaPercentage > 50 ? 'var(--warning)' : 'var(--success)',
            }}>
              {loading ? '—' : `${org?.quota_used || 0}/${org?.quota_limit || 0}`}
            </div>
            <div className="quota-bar" style={{ marginTop: 8 }}>
              <div
                className={`quota-fill ${quotaPercentage > 80 ? 'critical' : quotaPercentage > 50 ? 'warning' : ''}`}
                style={{ width: `${Math.min(quotaPercentage, 100)}%` }}
              ></div>
            </div>
            <div className="stat-meta">{quotaPercentage}% period usage</div>
          </div>
        </div>

        {/* Recent Runs */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Recent Runs</h2>
            <Link href="/dashboard/runs" className="btn btn-ghost btn-sm">
              View all →
            </Link>
          </div>

          {loading ? (
            <div className="loading-overlay" style={{ padding: '40px' }}>
              <div className="spinner"></div>
            </div>
          ) : recentRuns.length === 0 ? (
            <div className="empty-state" style={{ padding: '36px 20px' }}>
              <div className="empty-state-icon">⚡</div>
              <h3 className="empty-state-title">No runs executed yet</h3>
              <p className="empty-state-desc">
                Create a workflow and trigger a run to see execution history here.
              </p>
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Workflow</th>
                  <th>Status</th>
                  <th>Trigger</th>
                  <th>Started</th>
                  <th>Steps</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {recentRuns.slice(0, 10).map(run => (
                  <tr key={run.id}>
                    <td style={{ fontWeight: 600 }}>{run.workflow?.name || '—'}</td>
                    <td>
                      <span className={`badge ${getStatusBadge(run.status)}`}>
                        <span className={`status-dot ${run.status}`}></span>
                        {run.status}
                      </span>
                    </td>
                    <td>
                      <span className="badge badge-gray">{run.trigger_type}</span>
                    </td>
                    <td style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>
                      {formatTime(run.started_at)}
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {run.step_runs_aggregate?.aggregate?.count || 0}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Link
                        href={`/dashboard/runs/${run.id}`}
                        className="btn btn-ghost btn-sm"
                      >
                        Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
