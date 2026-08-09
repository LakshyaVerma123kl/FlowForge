'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { graphqlQuery } from '@/lib/graphql';
import { GET_ORG_RUNS } from '@/lib/queries';
import Link from 'next/link';

export default function RunsPage() {
  const { currentOrg } = useAuth();
  const [runs, setRuns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    if (!currentOrg) return;
    const fetchRuns = async () => {
      setLoading(true);
      try {
        const data = await graphqlQuery(GET_ORG_RUNS, { orgId: currentOrg.id });
        setRuns(data.workflow_runs || []);
      } catch (err) {
        console.error('Failed to fetch runs:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchRuns();
  }, [currentOrg]);

  const filteredRuns = filter === 'all' ? runs : runs.filter(r => r.status === filter);

  const getStatusBadge = (status: string) => {
    const map: Record<string, string> = {
      completed: 'badge-emerald', running: 'badge-blue', paused: 'badge-amber',
      failed: 'badge-rose', pending: 'badge-gray', cancelled: 'badge-gray',
    };
    return map[status] || 'badge-gray';
  };

  const formatTime = (ts: string) => {
    if (!ts) return '—';
    return new Date(ts).toLocaleString('en-US', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  };

  const getDuration = (start: string, end: string) => {
    if (!start || !end) return '—';
    const ms = new Date(end).getTime() - new Date(start).getTime();
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
  };

  return (
    <>
      <header className="page-header">
        <div className="page-header-content">
          <div>
            <h1 className="page-title">Run History</h1>
            <p className="page-subtitle">{currentOrg?.name} — {filteredRuns.length} runs</p>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            {['all', 'running', 'paused', 'completed', 'failed'].map(status => (
              <button
                key={status}
                className={`btn btn-sm ${filter === status ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setFilter(status)}
                style={{ textTransform: 'capitalize' }}
              >
                {status}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="page-body">
        {loading ? (
          <div className="loading-overlay">
            <div className="spinner"></div>
            <p className="loading-text">Loading runs...</p>
          </div>
        ) : filteredRuns.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">📋</div>
            <h2 className="empty-state-title">No runs found</h2>
            <p className="empty-state-desc">
              {filter === 'all' ? 'Trigger a workflow to see runs here.' : `No ${filter} runs.`}
            </p>
          </div>
        ) : (
          <div className="card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Workflow</th>
                  <th>Status</th>
                  <th>Trigger</th>
                  <th>Started</th>
                  <th>Duration</th>
                  <th>Steps</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filteredRuns.map(run => (
                  <tr key={run.id}>
                    <td style={{ fontWeight: 600 }}>{run.workflow?.name || '—'}</td>
                    <td>
                      <span className={`badge ${getStatusBadge(run.status)}`}>
                        <span className={`status-dot ${run.status}`}></span>
                        {run.status}
                      </span>
                    </td>
                    <td><span className="badge badge-gray">{run.trigger_type}</span></td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{formatTime(run.started_at)}</td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{getDuration(run.started_at, run.completed_at)}</td>
                    <td>{run.step_runs_aggregate?.aggregate?.count || 0}</td>
                    <td>
                      <Link href={`/dashboard/runs/${run.id}`} className="btn btn-ghost btn-sm">
                        View →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
