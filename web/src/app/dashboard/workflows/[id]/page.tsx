'use client';

import { useState, useEffect, useCallback, use } from 'react';
import { useAuth } from '@/lib/auth';
import { graphqlQuery, callAction, createSubscription } from '@/lib/graphql';
import { GET_WORKFLOW_DETAIL, SUBSCRIBE_RUN_STEPS, SUBSCRIBE_WORKFLOW_RUN } from '@/lib/queries';
import Link from 'next/link';

const STEP_ICONS: Record<string, string> = {
  llm_call: '🤖', http_request: '🌐', db_write: '💾',
  notify: '🔔', conditional_branch: '🔀', approval_gate: '✅',
};

const STATUS_COLORS: Record<string, string> = {
  completed: 'var(--accent-emerald)', running: 'var(--accent-blue)',
  paused: 'var(--accent-amber)', failed: 'var(--accent-rose)',
  pending: 'var(--text-muted)', awaiting_approval: 'var(--accent-amber)',
  skipped: 'var(--text-muted)', cancelled: 'var(--text-muted)',
};

export default function WorkflowDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const workflowId = resolvedParams.id;
  const { user, currentRole } = useAuth();
  const [workflow, setWorkflow] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [liveStepRuns, setLiveStepRuns] = useState<any[]>([]);
  const [liveRunStatus, setLiveRunStatus] = useState<any>(null);
  const [triggering, setTriggering] = useState(false);
  const [approving, setApproving] = useState<string | null>(null);
  const [error, setError] = useState('');

  const fetchWorkflow = useCallback(async () => {
    try {
      const data = await graphqlQuery(GET_WORKFLOW_DETAIL, { id: workflowId });
      setWorkflow(data.workflows_by_pk);
    } catch (err) {
      console.error('Failed to fetch workflow:', err);
    } finally {
      setLoading(false);
    }
  }, [workflowId]);

  useEffect(() => { fetchWorkflow(); }, [fetchWorkflow]);

  // ── Live subscription for running/paused runs ────────────
  useEffect(() => {
    if (!runningId) return;

    // Subscribe to step_runs updates
    const unsubSteps = createSubscription(
      SUBSCRIBE_RUN_STEPS,
      { runId: runningId },
      (data) => { setLiveStepRuns(data.step_runs || []); },
      (err) => console.error('Step subscription error:', err),
      user?.id
    );

    // Subscribe to run status
    const unsubRun = createSubscription(
      SUBSCRIBE_WORKFLOW_RUN,
      { runId: runningId },
      (data) => {
        setLiveRunStatus(data.workflow_runs_by_pk);
        // Auto-refresh workflow when run completes
        if (['completed', 'failed'].includes(data.workflow_runs_by_pk?.status)) {
          setTimeout(() => fetchWorkflow(), 1000);
        }
      },
      (err) => console.error('Run subscription error:', err),
      user?.id
    );

    return () => {
      unsubSteps();
      unsubRun();
    };
  }, [runningId, user?.id, fetchWorkflow]);

  // ── Trigger Run ──────────────────────────────────────────
  const handleTriggerRun = async () => {
    if (!user) return;
    setTriggering(true);
    setError('');
    try {
      const result = await callAction('triggerWorkflowRun', {
        workflow_id: workflowId,
        trigger_type: 'manual',
        input: { topic: 'AI and machine learning trends in 2026' },
      }, user.id);

      setRunningId(result.workflow_run_id);
    } catch (err: any) {
      setError(err.message || 'Failed to trigger run');
    } finally {
      setTriggering(false);
    }
  };

  // ── Approve Step ─────────────────────────────────────────
  const handleApprove = async (stepRunId: string) => {
    if (!user) return;
    setApproving(stepRunId);
    setError('');
    try {
      await callAction('approveStep', { step_run_id: stepRunId }, user.id);
    } catch (err: any) {
      setError(err.message || 'Failed to approve step');
    } finally {
      setApproving(null);
    }
  };

  // ── Trigger via Webhook ──────────────────────────────────
  const handleWebhookTest = async () => {
    const webhookTrigger = workflow?.workflow_triggers?.find((t: any) => t.trigger_type === 'webhook');
    if (!webhookTrigger) return;

    setTriggering(true);
    setError('');
    try {
      const result = await callAction('webhookTrigger', {
        workflow_id: workflowId,
        secret: webhookTrigger.config?.secret || '',
        payload: { topic: 'Webhook-triggered analysis', source: 'test' },
      });

      setRunningId(result.workflow_run_id);
    } catch (err: any) {
      setError(err.message || 'Webhook trigger failed');
    } finally {
      setTriggering(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-overlay" style={{ minHeight: '60vh' }}>
        <div className="spinner" style={{ width: 40, height: 40 }}></div>
      </div>
    );
  }

  if (!workflow) {
    return (
      <div className="empty-state" style={{ minHeight: '60vh' }}>
        <div className="empty-state-icon">❌</div>
        <h2 className="empty-state-title">Workflow not found</h2>
        <p className="empty-state-desc">This workflow doesn&apos;t exist or you don&apos;t have access.</p>
        <Link href="/dashboard/workflows" className="btn btn-primary">Back to Workflows</Link>
      </div>
    );
  }

  const hasWebhook = workflow.workflow_triggers?.some((t: any) => t.trigger_type === 'webhook');
  const isRunning = liveRunStatus?.status === 'running';
  const isPaused = liveRunStatus?.status === 'paused';
  const canTrigger = currentRole !== 'viewer';

  return (
    <>
      <header className="page-header">
        <div className="page-header-content">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <Link href="/dashboard/workflows" className="btn btn-ghost btn-sm">←</Link>
              <h1 className="page-title">{workflow.name}</h1>
              <span className={`badge ${workflow.is_active ? 'badge-emerald' : 'badge-gray'}`}>
                {workflow.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>
            {workflow.description && (
              <p className="page-subtitle" style={{ marginLeft: '40px' }}>{workflow.description}</p>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            {hasWebhook && canTrigger && (
              <button
                className="btn btn-warning"
                onClick={handleWebhookTest}
                disabled={triggering || isRunning}
              >
                🪝 Webhook Test
              </button>
            )}
            {canTrigger && (
              <button
                className="btn btn-primary"
                onClick={handleTriggerRun}
                disabled={triggering || isRunning}
              >
                {triggering ? <span className="spinner"></span> : '▶ Run Workflow'}
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="page-body">
        {error && <div className="auth-error" style={{ marginBottom: '16px' }}>{error}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 400px', gap: '24px' }}>
          {/* Left: Steps & Live Monitor */}
          <div>
            {/* Live Run Monitor */}
            {runningId && (
              <div className="card" style={{ marginBottom: '24px', borderColor: isRunning ? 'var(--accent-blue)' : isPaused ? 'var(--accent-amber)' : 'var(--border-primary)' }}>
                <div className="card-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <h3 className="card-title">Live Run Monitor</h3>
                    {liveRunStatus && (
                      <span className={`badge ${
                        liveRunStatus.status === 'completed' ? 'badge-emerald' :
                        liveRunStatus.status === 'running' ? 'badge-blue' :
                        liveRunStatus.status === 'paused' ? 'badge-amber' :
                        liveRunStatus.status === 'failed' ? 'badge-rose' : 'badge-gray'
                      }`}>
                        <span className={`status-dot ${liveRunStatus.status}`}></span>
                        {liveRunStatus.status}
                      </span>
                    )}
                  </div>
                  {['completed', 'failed'].includes(liveRunStatus?.status) && (
                    <button className="btn btn-ghost btn-sm" onClick={() => setRunningId(null)}>
                      Dismiss
                    </button>
                  )}
                </div>

                {/* Step Pipeline */}
                <div className="pipeline">
                  {liveStepRuns.map((stepRun, i) => (
                    <div key={stepRun.id} className="pipeline-step">
                      {i > 0 && <div className="pipeline-connector"></div>}
                      <div className={`pipeline-node ${stepRun.status}`}>
                        {stepRun.status === 'completed' ? '✓' :
                         stepRun.status === 'running' ? '…' :
                         stepRun.status === 'failed' ? '✗' :
                         stepRun.status === 'awaiting_approval' ? '⏸' :
                         stepRun.status === 'skipped' ? '→' :
                         (i + 1)}
                      </div>
                      <div className="pipeline-step-content">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span>{STEP_ICONS[stepRun.workflow_step?.step_type] || '◆'}</span>
                          <span className="pipeline-step-name">{stepRun.workflow_step?.name}</span>
                          <span className="pipeline-step-type">{stepRun.workflow_step?.step_type?.replace('_', ' ')}</span>
                        </div>

                        {/* Status info */}
                        {stepRun.status === 'running' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                            <div className="spinner" style={{ width: 14, height: 14 }}></div>
                            <span style={{ fontSize: '0.8rem', color: 'var(--accent-blue-light)' }}>
                              Executing... (attempt {stepRun.attempt_count || 1})
                            </span>
                          </div>
                        )}

                        {stepRun.status === 'awaiting_approval' && (
                          <div style={{ marginTop: '8px', padding: '10px', background: 'var(--accent-amber-dim)', borderRadius: 'var(--radius-md)', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
                            <p style={{ fontSize: '0.85rem', color: 'var(--accent-amber)', marginBottom: '8px', fontWeight: 600 }}>
                              ⏸ Awaiting Approval
                            </p>
                            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '10px' }}>
                              {stepRun.output?.message || 'This step requires manual approval to continue.'}
                            </p>
                            {canTrigger && (
                              <button
                                className="btn btn-success btn-sm"
                                onClick={() => handleApprove(stepRun.id)}
                                disabled={approving === stepRun.id}
                              >
                                {approving === stepRun.id ? <span className="spinner" style={{ width: 14, height: 14 }}></span> : '✓ Approve & Continue'}
                              </button>
                            )}
                          </div>
                        )}

                        {stepRun.status === 'failed' && stepRun.error && (
                          <div className="pipeline-step-output" style={{ borderLeft: '2px solid var(--accent-rose)' }}>
                            ❌ {stepRun.error}
                          </div>
                        )}

                        {stepRun.status === 'completed' && stepRun.output && (
                          <div className="pipeline-step-output">
                            {typeof stepRun.output === 'string'
                              ? stepRun.output
                              : JSON.stringify(stepRun.output, null, 2).substring(0, 300)}
                          </div>
                        )}

                        {stepRun.completed_at && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                            {stepRun.approved_by ? `Approved at ${new Date(stepRun.approved_at).toLocaleTimeString()}` :
                              `Completed at ${new Date(stepRun.completed_at).toLocaleTimeString()}`}
                            {stepRun.attempt_count > 1 && ` (${stepRun.attempt_count} attempts)`}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Workflow Steps */}
            <div className="card">
              <h3 className="card-title" style={{ marginBottom: '16px' }}>
                Workflow Steps ({workflow.workflow_steps?.length || 0})
              </h3>
              <div className="step-list">
                {workflow.workflow_steps?.map((step: any, i: number) => (
                  <div key={step.id} className="step-card" style={{ cursor: 'default' }}>
                    <div className="step-card-order">{i + 1}</div>
                    <div className={`step-card-icon ${step.step_type}`}>
                      {STEP_ICONS[step.step_type] || '◆'}
                    </div>
                    <div className="step-card-info">
                      <div className="step-card-name">{step.name}</div>
                      <div className="step-card-type">{step.step_type.replace('_', ' ')}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Info, Triggers, History */}
          <div>
            {/* Triggers */}
            <div className="card" style={{ marginBottom: '24px' }}>
              <h3 className="card-title" style={{ marginBottom: '12px' }}>Triggers</h3>
              {workflow.workflow_triggers?.map((trigger: any) => (
                <div key={trigger.id} style={{
                  padding: '10px 12px',
                  background: 'var(--bg-glass)',
                  borderRadius: 'var(--radius-md)',
                  marginBottom: '8px',
                  border: '1px solid var(--border-primary)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>{
                      trigger.trigger_type === 'manual' ? '👆' :
                      trigger.trigger_type === 'webhook' ? '🪝' :
                      trigger.trigger_type === 'scheduled' ? '⏰' : '📡'
                    }</span>
                    <span style={{ fontWeight: 600, fontSize: '0.85rem', textTransform: 'capitalize' }}>
                      {trigger.trigger_type.replace('_', ' ')}
                    </span>
                    <span className={`badge ${trigger.is_active ? 'badge-emerald' : 'badge-gray'}`} style={{ fontSize: '0.6rem' }}>
                      {trigger.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  {trigger.trigger_type === 'webhook' && trigger.config?.secret && (
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
                      Secret: {trigger.config.secret.substring(0, 8)}...
                    </div>
                  )}
                  {trigger.trigger_type === 'scheduled' && trigger.config?.cron && (
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
                      Cron: {trigger.config.cron}
                    </div>
                  )}
                </div>
              ))}

              {hasWebhook && (
                <div style={{
                  marginTop: '12px',
                  padding: '10px',
                  background: 'var(--bg-glass)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.75rem',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--text-secondary)',
                  wordBreak: 'break-all',
                }}>
                  <div style={{ fontFamily: 'var(--font-sans)', fontWeight: 600, marginBottom: '4px', fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>
                    Webhook URL
                  </div>
                  POST {typeof window !== 'undefined' ? window.location.origin : ''}/api/webhook/{workflowId}
                </div>
              )}
            </div>

            {/* Run History */}
            <div className="card">
              <h3 className="card-title" style={{ marginBottom: '12px' }}>Recent Runs</h3>
              {workflow.workflow_runs?.length === 0 ? (
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No runs yet</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {workflow.workflow_runs?.map((run: any) => (
                    <Link
                      key={run.id}
                      href={`/dashboard/runs/${run.id}`}
                      style={{ textDecoration: 'none', color: 'inherit' }}
                    >
                      <div style={{
                        padding: '10px 12px',
                        background: 'var(--bg-glass)',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-primary)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        transition: 'all 150ms ease',
                        cursor: 'pointer',
                      }}
                      onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--border-secondary)')}
                      onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--border-primary)')}
                      >
                        <div>
                          <span className={`badge ${
                            run.status === 'completed' ? 'badge-emerald' :
                            run.status === 'running' ? 'badge-blue' :
                            run.status === 'paused' ? 'badge-amber' :
                            run.status === 'failed' ? 'badge-rose' : 'badge-gray'
                          }`}>
                            <span className={`status-dot ${run.status}`}></span>
                            {run.status}
                          </span>
                          <span className="badge badge-gray" style={{ marginLeft: '6px' }}>
                            {run.trigger_type}
                          </span>
                        </div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {run.started_at && new Date(run.started_at).toLocaleString('en-US', {
                            month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                          })}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
