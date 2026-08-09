'use client';

import { useState, useEffect, use } from 'react';
import { useAuth } from '@/lib/auth';
import { graphqlQuery, callAction, createSubscription } from '@/lib/graphql';
import { GET_WORKFLOW_RUN, SUBSCRIBE_RUN_STEPS, SUBSCRIBE_WORKFLOW_RUN } from '@/lib/queries';
import Link from 'next/link';

const STEP_ICONS: Record<string, string> = {
  llm_call: '🤖', http_request: '🌐', db_write: '💾',
  notify: '🔔', conditional_branch: '🔀', approval_gate: '✅',
};

export default function RunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const runId = resolvedParams.id;
  const { user, currentRole } = useAuth();
  const [run, setRun] = useState<any>(null);
  const [liveStepRuns, setLiveStepRuns] = useState<any[]>([]);
  const [liveRunStatus, setLiveRunStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchRun = async () => {
      try {
        const data = await graphqlQuery(GET_WORKFLOW_RUN, { id: runId });
        setRun(data.workflow_runs_by_pk);
        if (data.workflow_runs_by_pk?.step_runs) {
          setLiveStepRuns(data.workflow_runs_by_pk.step_runs);
        }
        setLiveRunStatus(data.workflow_runs_by_pk);
      } catch (err) {
        console.error('Failed to fetch run:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchRun();
  }, [runId]);

  // Live subscription
  useEffect(() => {
    if (!runId) return;

    const unsub1 = createSubscription(
      SUBSCRIBE_RUN_STEPS,
      { runId },
      (data) => setLiveStepRuns(data.step_runs || []),
      undefined,
      user?.id
    );

    const unsub2 = createSubscription(
      SUBSCRIBE_WORKFLOW_RUN,
      { runId },
      (data) => setLiveRunStatus(data.workflow_runs_by_pk),
      undefined,
      user?.id
    );

    return () => { unsub1(); unsub2(); };
  }, [runId, user?.id]);

  const handleApprove = async (stepRunId: string) => {
    if (!user) return;
    setApproving(stepRunId);
    setError('');
    try {
      await callAction('approveStep', { step_run_id: stepRunId }, user.id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setApproving(null);
    }
  };

  if (loading) {
    return (
      <div className="loading-overlay" style={{ minHeight: '60vh' }}>
        <div className="spinner" style={{ width: 40, height: 40 }}></div>
      </div>
    );
  }

  if (!run) {
    return (
      <div className="empty-state" style={{ minHeight: '60vh' }}>
        <div className="empty-state-icon">❌</div>
        <h2 className="empty-state-title">Run not found</h2>
        <Link href="/dashboard/runs" className="btn btn-primary">Back to Runs</Link>
      </div>
    );
  }

  const status = liveRunStatus?.status || run.status;
  const canApprove = currentRole !== 'viewer';

  return (
    <>
      <header className="page-header">
        <div className="page-header-content">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <Link href="/dashboard/runs" className="btn btn-ghost btn-sm">←</Link>
              <h1 className="page-title">Run: {run.workflow?.name}</h1>
              <span className={`badge ${
                status === 'completed' ? 'badge-emerald' :
                status === 'running' ? 'badge-blue' :
                status === 'paused' ? 'badge-amber' :
                status === 'failed' ? 'badge-rose' : 'badge-gray'
              }`}>
                <span className={`status-dot ${status}`}></span>
                {status}
              </span>
            </div>
          </div>
        </div>
      </header>

      <div className="page-body">
        {error && <div className="auth-error" style={{ marginBottom: '16px' }}>{error}</div>}

        {/* Run info */}
        <div className="stats-grid" style={{ marginBottom: '24px' }}>
          <div className="stat-card">
            <div className="stat-label">Trigger</div>
            <div className="stat-value" style={{ fontSize: '1.2rem', textTransform: 'capitalize' }}>
              {run.trigger_type?.replace('_', ' ')}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Started</div>
            <div className="stat-value" style={{ fontSize: '1rem' }}>
              {run.started_at ? new Date(run.started_at).toLocaleString() : '—'}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Steps</div>
            <div className="stat-value" style={{ fontSize: '1.5rem' }}>
              {liveStepRuns.filter(s => s.status === 'completed').length}/{liveStepRuns.length}
            </div>
            <div className="stat-meta">completed</div>
          </div>
        </div>

        {/* Pipeline */}
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: '16px' }}>Step Execution</h3>
          <div className="pipeline">
            {liveStepRuns.map((stepRun, i) => (
              <div key={stepRun.id} className="pipeline-step">
                {i > 0 && <div className="pipeline-connector"></div>}
                <div className={`pipeline-node ${stepRun.status}`}>
                  {stepRun.status === 'completed' ? '✓' :
                   stepRun.status === 'running' ? '…' :
                   stepRun.status === 'failed' ? '✗' :
                   stepRun.status === 'awaiting_approval' ? '⏸' :
                   stepRun.status === 'skipped' ? '→' : (i + 1)}
                </div>
                <div className="pipeline-step-content">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>{STEP_ICONS[stepRun.workflow_step?.step_type] || '◆'}</span>
                    <span className="pipeline-step-name">{stepRun.workflow_step?.name}</span>
                    <span className="pipeline-step-type">{stepRun.workflow_step?.step_type?.replace('_', ' ')}</span>
                    <span className={`badge ${
                      stepRun.status === 'completed' ? 'badge-emerald' :
                      stepRun.status === 'running' ? 'badge-blue' :
                      stepRun.status === 'failed' ? 'badge-rose' :
                      stepRun.status === 'awaiting_approval' ? 'badge-amber' :
                      stepRun.status === 'skipped' ? 'badge-gray' : 'badge-gray'
                    }`}>
                      {stepRun.status === 'awaiting_approval' ? 'awaiting approval' : stepRun.status}
                    </span>
                  </div>

                  {stepRun.status === 'running' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                      <div className="spinner" style={{ width: 14, height: 14 }}></div>
                      <span style={{ fontSize: '0.8rem', color: 'var(--accent-blue-light)' }}>
                        Executing... (attempt {stepRun.attempt_count || 1})
                      </span>
                    </div>
                  )}

                  {stepRun.status === 'awaiting_approval' && (
                    <div style={{
                      marginTop: '8px', padding: '10px',
                      background: 'var(--accent-amber-dim)',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid rgba(245, 158, 11, 0.2)',
                    }}>
                      <p style={{ fontSize: '0.85rem', color: 'var(--accent-amber)', marginBottom: '8px', fontWeight: 600 }}>
                        ⏸ Awaiting Approval
                      </p>
                      {canApprove && (
                        <button
                          className="btn btn-success btn-sm"
                          onClick={() => handleApprove(stepRun.id)}
                          disabled={approving === stepRun.id}
                        >
                          {approving === stepRun.id ? <span className="spinner" style={{ width: 14, height: 14 }}></span> : '✓ Approve & Continue'}
                        </button>
                      )}
                      {!canApprove && (
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          Only owners and editors can approve this step.
                        </p>
                      )}
                    </div>
                  )}

                  {stepRun.error && (
                    <div className="pipeline-step-output" style={{ borderLeft: '2px solid var(--accent-rose)', marginTop: '8px' }}>
                      ❌ {stepRun.error}
                    </div>
                  )}

                  {stepRun.status === 'completed' && stepRun.output && (
                    <details style={{ marginTop: '6px' }}>
                      <summary style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', cursor: 'pointer' }}>
                        View output
                      </summary>
                      <div className="pipeline-step-output" style={{ marginTop: '4px' }}>
                        {typeof stepRun.output === 'string'
                          ? stepRun.output
                          : JSON.stringify(stepRun.output, null, 2)}
                      </div>
                    </details>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
