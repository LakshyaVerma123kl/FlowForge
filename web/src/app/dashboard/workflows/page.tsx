'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { graphqlQuery } from '@/lib/graphql';
import { GET_ORG_WORKFLOWS, DELETE_WORKFLOW } from '@/lib/queries';
import Link from 'next/link';

const STEP_ICONS: Record<string, string> = {
  llm_call: '🤖',
  http_request: '🌐',
  db_write: '💾',
  notify: '🔔',
  conditional_branch: '🔀',
  approval_gate: '✅',
};

const TRIGGER_ICONS: Record<string, string> = {
  manual: '👆',
  webhook: '🪝',
  scheduled: '⏰',
  database_event: '📡',
};

export default function WorkflowsPage() {
  const { currentOrg, currentRole } = useAuth();
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchWorkflows = async () => {
    if (!currentOrg) return;
    setLoading(true);
    try {
      const data = await graphqlQuery(GET_ORG_WORKFLOWS, { orgId: currentOrg.id });
      setWorkflows(data.workflows || []);
    } catch (err) {
      console.error('Failed to fetch workflows:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchWorkflows(); }, [currentOrg]);

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this workflow? All associated runs will be removed.')) return;
    try {
      await graphqlQuery(DELETE_WORKFLOW, { id });
      setWorkflows(prev => prev.filter(w => w.id !== id));
    } catch (err: any) {
      alert('Failed to delete: ' + err.message);
    }
  };

  const getStatusBadge = (status: string) => {
    const map: Record<string, string> = {
      completed: 'badge-emerald',
      running: 'badge-blue',
      paused: 'badge-amber',
      failed: 'badge-rose',
      pending: 'badge-gray',
    };
    return map[status] || 'badge-gray';
  };

  return (
    <>
      <header className="page-header">
        <div className="page-header-content">
          <div>
            <h1 className="page-title">Workflows</h1>
            <p className="page-subtitle">{currentOrg?.name} — {workflows.length} workflow{workflows.length !== 1 ? 's' : ''}</p>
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
        {loading ? (
          <div className="loading-overlay">
            <div className="spinner"></div>
            <p className="loading-text">Loading workflows...</p>
          </div>
        ) : workflows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">⚡</div>
            <h2 className="empty-state-title">No workflows yet</h2>
            <p className="empty-state-desc">
              Create your first workflow to start chaining AI agent steps.
            </p>
            {currentRole !== 'viewer' && (
              <Link href="/dashboard/workflows/new" className="btn btn-primary">
                Create Workflow
              </Link>
            )}
          </div>
        ) : (
          <div className="card-grid">
            {workflows.map(workflow => {
              const lastRun = workflow.workflow_runs?.[0];
              return (
                <Link
                  key={workflow.id}
                  href={`/dashboard/workflows/${workflow.id}`}
                  style={{ textDecoration: 'none', color: 'inherit' }}
                >
                  <div className="card" style={{ cursor: 'pointer', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div className="card-header" style={{ marginBottom: 10 }}>
                        <div style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
                          <h3 className="card-title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {workflow.name}
                          </h3>
                          {workflow.description && (
                            <p style={{
                              fontSize: 12,
                              color: 'var(--text-tertiary)',
                              marginTop: 2,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}>
                              {workflow.description}
                            </p>
                          )}
                        </div>
                        <span className={`badge ${workflow.is_active ? 'badge-emerald' : 'badge-gray'}`} style={{ flexShrink: 0 }}>
                          {workflow.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>

                      {/* Steps preview */}
                      <div style={{
                        display: 'flex',
                        gap: 4,
                        marginBottom: 12,
                        flexWrap: 'wrap',
                      }}>
                        {workflow.workflow_steps?.map((step: any, i: number) => (
                          <div
                            key={step.id}
                            title={`${step.name} (${step.step_type})`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 11,
                              color: 'var(--text-secondary)',
                              background: 'var(--bg-root)',
                              padding: '2px 8px',
                              borderRadius: 'var(--radius-full)',
                              border: '1px solid var(--border)',
                            }}
                          >
                            <span>{STEP_ICONS[step.step_type] || '◆'}</span>
                            {i < 3 && <span>{step.name}</span>}
                            {i === 3 && workflow.workflow_steps.length > 4 && (
                              <span>+{workflow.workflow_steps.length - 3}</span>
                            )}
                          </div>
                        )).slice(0, 4)}
                      </div>

                      {/* Triggers */}
                      <div style={{
                        display: 'flex',
                        gap: 4,
                        marginBottom: 16,
                      }}>
                        {workflow.workflow_triggers?.map((trigger: any) => (
                          <span key={trigger.id} className="badge badge-cyan" style={{ fontSize: 10 }}>
                            {TRIGGER_ICONS[trigger.trigger_type] || '•'} {trigger.trigger_type}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Last run & actions */}
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingTop: 12,
                      borderTop: '1px solid var(--border)',
                    }}>
                      {lastRun ? (
                        <span className={`badge ${getStatusBadge(lastRun.status)}`}>
                          <span className={`status-dot ${lastRun.status}`}></span>
                          Last: {lastRun.status}
                        </span>
                      ) : (
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>No runs yet</span>
                      )}

                      {currentRole === 'owner' && (
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={(e) => { e.preventDefault(); handleDelete(workflow.id); }}
                          style={{ color: 'var(--danger)', fontSize: 11, padding: '2px 6px' }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
