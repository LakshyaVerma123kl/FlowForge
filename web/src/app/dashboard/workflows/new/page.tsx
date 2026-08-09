'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { graphqlQuery } from '@/lib/graphql';
import { CREATE_WORKFLOW, INSERT_WORKFLOW_STEP, INSERT_WORKFLOW_TRIGGER } from '@/lib/queries';

const STEP_TYPES = [
  { type: 'llm_call', icon: '🤖', label: 'LLM Call', desc: 'Call an AI model' },
  { type: 'http_request', icon: '🌐', label: 'HTTP Request', desc: 'External API call' },
  { type: 'db_write', icon: '💾', label: 'DB Write', desc: 'Save data', ownerOnly: true },
  { type: 'notify', icon: '🔔', label: 'Notify', desc: 'Send alert', ownerOnly: true },
  { type: 'conditional_branch', icon: '🔀', label: 'Conditional', desc: 'If/else logic' },
  { type: 'approval_gate', icon: '✅', label: 'Approval Gate', desc: 'Pause for approval' },
];

const TRIGGER_TYPES = [
  { type: 'manual', icon: '👆', label: 'Manual', desc: 'Click to run' },
  { type: 'webhook', icon: '🪝', label: 'Webhook', desc: 'External trigger', ownerOnly: true },
  { type: 'scheduled', icon: '⏰', label: 'Scheduled', desc: 'Cron-based' },
  { type: 'database_event', icon: '📡', label: 'DB Event', desc: 'Row change trigger' },
];

interface StepDraft {
  id: string;
  step_type: string;
  name: string;
  config: Record<string, any>;
}

export default function NewWorkflowPage() {
  const { currentOrg, currentRole, user } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [steps, setSteps] = useState<StepDraft[]>([]);
  const [triggers, setTriggers] = useState<string[]>(['manual']);
  const [triggerConfigs, setTriggerConfigs] = useState<Record<string, any>>({});
  const [showStepSelector, setShowStepSelector] = useState(false);
  const [editingStep, setEditingStep] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const addStep = (type: string) => {
    const typeInfo = STEP_TYPES.find(s => s.type === type);
    const newStep: StepDraft = {
      id: `temp-${Date.now()}`,
      step_type: type,
      name: typeInfo?.label || type,
      config: getDefaultConfig(type),
    };
    setSteps(prev => [...prev, newStep]);
    setShowStepSelector(false);
    setEditingStep(steps.length);
  };

  const removeStep = (index: number) => {
    setSteps(prev => prev.filter((_, i) => i !== index));
    if (editingStep === index) setEditingStep(null);
  };

  const moveStep = (index: number, direction: 'up' | 'down') => {
    const newSteps = [...steps];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= newSteps.length) return;
    [newSteps[index], newSteps[targetIndex]] = [newSteps[targetIndex], newSteps[index]];
    setSteps(newSteps);
  };

  const updateStep = (index: number, updates: Partial<StepDraft>) => {
    setSteps(prev => prev.map((s, i) => i === index ? { ...s, ...updates } : s));
  };

  const toggleTrigger = (type: string) => {
    setTriggers(prev =>
      prev.includes(type) ? prev.filter(t => t !== type) : [...prev, type]
    );
  };

  const handleSave = async () => {
    if (!name.trim()) { setError('Workflow name is required'); return; }
    if (steps.length === 0) { setError('Add at least one step'); return; }
    if (!currentOrg || !user) return;

    setSaving(true);
    setError('');

    try {
      // Create workflow
      const wfData = await graphqlQuery(CREATE_WORKFLOW, {
        orgId: currentOrg.id,
        name: name.trim(),
        description: description.trim(),
        createdBy: user.id,
      });

      const workflowId = wfData.insert_workflows_one.id;

      // Insert steps
      for (let i = 0; i < steps.length; i++) {
        await graphqlQuery(INSERT_WORKFLOW_STEP, {
          workflowId,
          stepOrder: i + 1,
          stepType: steps[i].step_type,
          name: steps[i].name,
          config: steps[i].config,
        });
      }

      // Insert triggers
      for (const triggerType of triggers) {
        await graphqlQuery(INSERT_WORKFLOW_TRIGGER, {
          workflowId,
          triggerType,
          config: triggerConfigs[triggerType] || {},
        });
      }

      router.push(`/dashboard/workflows/${workflowId}`);
    } catch (err: any) {
      setError(err.message || 'Failed to save workflow');
    } finally {
      setSaving(false);
    }
  };

  const getStepIcon = (type: string) => STEP_TYPES.find(s => s.type === type)?.icon || '◆';

  return (
    <>
      <header className="page-header">
        <div className="page-header-content">
          <div>
            <h1 className="page-title">New Workflow</h1>
            <p className="page-subtitle">Build an AI agent workflow</p>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button className="btn btn-ghost" onClick={() => router.back()}>Cancel</button>
            <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
              {saving ? <span className="spinner"></span> : 'Save Workflow'}
            </button>
          </div>
        </div>
      </header>

      <div className="page-body">
        {error && <div className="auth-error" style={{ marginBottom: '16px' }}>{error}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: '24px' }}>
          {/* Left: Steps */}
          <div>
            {/* Workflow Info */}
            <div className="card" style={{ marginBottom: '24px' }}>
              <h3 className="card-title" style={{ marginBottom: '16px' }}>Workflow Details</h3>
              <div className="form-group">
                <label className="form-label">Name</label>
                <input
                  className="form-input"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. AI Content Pipeline"
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Description</label>
                <textarea
                  className="form-textarea"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Describe what this workflow does..."
                  style={{ minHeight: '60px' }}
                />
              </div>
            </div>

            {/* Steps List */}
            <div className="card">
              <h3 className="card-title" style={{ marginBottom: '16px' }}>
                Steps ({steps.length})
              </h3>

              <div className="step-list">
                {steps.map((step, index) => (
                  <div key={step.id}>
                    <div className="step-card" onClick={() => setEditingStep(editingStep === index ? null : index)}>
                      <div className="step-card-order">{index + 1}</div>
                      <div className={`step-card-icon ${step.step_type}`}>
                        {getStepIcon(step.step_type)}
                      </div>
                      <div className="step-card-info">
                        <div className="step-card-name">{step.name}</div>
                        <div className="step-card-type">{step.step_type.replace('_', ' ')}</div>
                      </div>
                      <div className="step-card-actions">
                        <button className="btn btn-ghost btn-icon btn-sm" onClick={(e) => { e.stopPropagation(); moveStep(index, 'up'); }} disabled={index === 0}>↑</button>
                        <button className="btn btn-ghost btn-icon btn-sm" onClick={(e) => { e.stopPropagation(); moveStep(index, 'down'); }} disabled={index === steps.length - 1}>↓</button>
                        <button className="btn btn-ghost btn-icon btn-sm" onClick={(e) => { e.stopPropagation(); removeStep(index); }} style={{ color: 'var(--accent-rose)' }}>×</button>
                      </div>
                    </div>

                    {/* Step Config Editor */}
                    {editingStep === index && (
                      <div style={{
                        padding: '16px',
                        background: 'var(--bg-glass)',
                        borderRadius: 'var(--radius-md)',
                        marginTop: '4px',
                        border: '1px solid var(--border-primary)',
                      }}>
                        <StepConfigEditor
                          step={step}
                          onChange={(updates) => updateStep(index, updates)}
                        />
                      </div>
                    )}
                  </div>
                ))}

                <button className="add-step-btn" onClick={() => setShowStepSelector(true)}>
                  + Add Step
                </button>
              </div>
            </div>
          </div>

          {/* Right: Triggers & Info */}
          <div>
            <div className="card" style={{ marginBottom: '24px' }}>
              <h3 className="card-title" style={{ marginBottom: '16px' }}>Triggers</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {TRIGGER_TYPES.map(trigger => {
                  const disabled = trigger.ownerOnly && currentRole !== 'owner';
                  const active = triggers.includes(trigger.type);
                  return (
                    <div key={trigger.type}>
                      <button
                        className={`step-type-option ${active ? 'active' : ''}`}
                        onClick={() => !disabled && toggleTrigger(trigger.type)}
                        disabled={disabled}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          padding: '12px 16px',
                          borderColor: active ? 'var(--accent-blue)' : undefined,
                          background: active ? 'var(--accent-blue-dim)' : undefined,
                          opacity: disabled ? 0.4 : 1,
                        }}
                      >
                        <span style={{ fontSize: '1.2rem' }}>{trigger.icon}</span>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                            {trigger.label}
                            {trigger.ownerOnly && <span style={{ fontSize: '0.7rem', color: 'var(--accent-amber)', marginLeft: '6px' }}>Owner only</span>}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>{trigger.desc}</div>
                        </div>
                      </button>

                      {/* Trigger config */}
                      {active && trigger.type === 'webhook' && (
                        <div style={{ padding: '8px 16px' }}>
                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label">Webhook Secret</label>
                            <input
                              className="form-input"
                              value={triggerConfigs.webhook?.secret || ''}
                              onChange={e => setTriggerConfigs(prev => ({ ...prev, webhook: { ...prev.webhook, secret: e.target.value } }))}
                              placeholder="your-webhook-secret"
                            />
                          </div>
                        </div>
                      )}
                      {active && trigger.type === 'scheduled' && (
                        <div style={{ padding: '8px 16px' }}>
                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label">Cron Expression</label>
                            <input
                              className="form-input"
                              value={triggerConfigs.scheduled?.cron || ''}
                              onChange={e => setTriggerConfigs(prev => ({ ...prev, scheduled: { ...prev.scheduled, cron: e.target.value } }))}
                              placeholder="*/5 * * * *"
                            />
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                              e.g. &quot;*/5 * * * *&quot; = every 5 minutes
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card">
              <h3 className="card-title" style={{ marginBottom: '8px' }}>Step Types Guide</h3>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div>🤖 <strong>LLM Call</strong> — calls AI model (Groq)</div>
                <div>🌐 <strong>HTTP Request</strong> — external API call</div>
                <div>💾 <strong>DB Write</strong> — save data (owner only)</div>
                <div>🔔 <strong>Notify</strong> — send alert (owner only)</div>
                <div>🔀 <strong>Conditional</strong> — if/else branching</div>
                <div>✅ <strong>Approval Gate</strong> — pause for approval</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Step Type Selector Modal */}
      {showStepSelector && (
        <div className="modal-overlay" onClick={() => setShowStepSelector(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Add Step</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => setShowStepSelector(false)}>×</button>
            </div>
            <div className="modal-body">
              <div className="step-type-grid">
                {STEP_TYPES.map(st => {
                  const disabled = st.ownerOnly && currentRole !== 'owner';
                  return (
                    <button
                      key={st.type}
                      className="step-type-option"
                      onClick={() => !disabled && addStep(st.type)}
                      disabled={disabled}
                      style={{ opacity: disabled ? 0.4 : 1 }}
                    >
                      <div className="step-type-option-icon">{st.icon}</div>
                      <div className="step-type-option-label">{st.label}</div>
                      <div className="step-type-option-desc">
                        {st.desc}
                        {st.ownerOnly && <div style={{ color: 'var(--accent-amber)', marginTop: '2px' }}>Owner only</div>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ============================================================
// Step Config Editor
// ============================================================

function StepConfigEditor({ step, onChange }: { step: StepDraft; onChange: (updates: Partial<StepDraft>) => void }) {
  const updateConfig = (key: string, value: any) => {
    onChange({ config: { ...step.config, [key]: value } });
  };

  return (
    <div>
      <div className="form-group">
        <label className="form-label">Step Name</label>
        <input
          className="form-input"
          value={step.name}
          onChange={e => onChange({ name: e.target.value })}
        />
      </div>

      {step.step_type === 'llm_call' && (
        <>
          <div className="form-group">
            <label className="form-label">Model</label>
            <select className="form-select" value={step.config.model || ''} onChange={e => updateConfig('model', e.target.value)}>
              <option value="llama-3.3-70b-versatile">Llama 3.3 70B</option>
              <option value="llama-3.1-8b-instant">Llama 3.1 8B</option>
              <option value="mixtral-8x7b-32768">Mixtral 8x7B</option>
              <option value="gemma2-9b-it">Gemma 2 9B</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Prompt</label>
            <textarea
              className="form-textarea"
              value={step.config.prompt || ''}
              onChange={e => updateConfig('prompt', e.target.value)}
              placeholder="Enter your prompt. Use {{prev.output}} for previous step output."
            />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Temperature ({step.config.temperature ?? 0.7})</label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={step.config.temperature ?? 0.7}
              onChange={e => updateConfig('temperature', parseFloat(e.target.value))}
              style={{ width: '100%' }}
            />
          </div>
        </>
      )}

      {step.step_type === 'http_request' && (
        <>
          <div className="form-group">
            <label className="form-label">URL</label>
            <input className="form-input" value={step.config.url || ''} onChange={e => updateConfig('url', e.target.value)} placeholder="https://api.example.com/endpoint" />
          </div>
          <div className="form-group">
            <label className="form-label">Method</label>
            <select className="form-select" value={step.config.method || 'GET'} onChange={e => updateConfig('method', e.target.value)}>
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
            </select>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Body (JSON)</label>
            <textarea className="form-textarea" value={step.config.body || ''} onChange={e => updateConfig('body', e.target.value)} placeholder='{"key": "value"}' style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }} />
          </div>
        </>
      )}

      {step.step_type === 'db_write' && (
        <>
          <div className="form-group">
            <label className="form-label">Target Table</label>
            <input className="form-input" value={step.config.table || ''} onChange={e => updateConfig('table', e.target.value)} placeholder="workflow_run_results" />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Data Template</label>
            <textarea className="form-textarea" value={step.config.data || ''} onChange={e => updateConfig('data', e.target.value)} placeholder="{{prev.output}}" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }} />
          </div>
        </>
      )}

      {step.step_type === 'notify' && (
        <>
          <div className="form-group">
            <label className="form-label">Channel</label>
            <input className="form-input" value={step.config.channel || ''} onChange={e => updateConfig('channel', e.target.value)} placeholder="general" />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Message</label>
            <textarea className="form-textarea" value={step.config.message || ''} onChange={e => updateConfig('message', e.target.value)} placeholder="Workflow step completed: {{prev.output}}" />
          </div>
        </>
      )}

      {step.step_type === 'conditional_branch' && (
        <>
          <div className="form-group">
            <label className="form-label">Condition (JavaScript expression)</label>
            <input className="form-input" value={step.config.condition || ''} onChange={e => updateConfig('condition', e.target.value)} placeholder="output.includes('positive')" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">True Label</label>
              <input className="form-input" value={step.config.true_label || ''} onChange={e => updateConfig('true_label', e.target.value)} placeholder="Positive" />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">False Label</label>
              <input className="form-input" value={step.config.false_label || ''} onChange={e => updateConfig('false_label', e.target.value)} placeholder="Negative" />
            </div>
          </div>
        </>
      )}

      {step.step_type === 'approval_gate' && (
        <>
          <div className="form-group">
            <label className="form-label">Required Role</label>
            <select className="form-select" value={step.config.required_role || 'owner'} onChange={e => updateConfig('required_role', e.target.value)}>
              <option value="owner">Owner</option>
              <option value="editor">Editor or Owner</option>
            </select>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Approval Message</label>
            <textarea className="form-textarea" value={step.config.message || ''} onChange={e => updateConfig('message', e.target.value)} placeholder="Please review and approve to continue..." />
          </div>
        </>
      )}
    </div>
  );
}

function getDefaultConfig(type: string): Record<string, any> {
  switch (type) {
    case 'llm_call': return { model: 'llama-3.3-70b-versatile', prompt: '', temperature: 0.7 };
    case 'http_request': return { url: '', method: 'GET', headers: {}, body: '' };
    case 'db_write': return { table: '', data: '{{prev.output}}' };
    case 'notify': return { channel: 'general', message: '' };
    case 'conditional_branch': return { condition: "output.includes('positive')", true_label: 'True', false_label: 'False' };
    case 'approval_gate': return { required_role: 'owner', message: 'Please review and approve.' };
    default: return {};
  }
}
