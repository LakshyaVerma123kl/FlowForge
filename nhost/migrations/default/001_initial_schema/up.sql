-- ============================================================
-- AI Agent Workflow Builder — Database Schema
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- ENUMS
-- ============================================================

CREATE TYPE member_role AS ENUM ('owner', 'editor', 'viewer');

CREATE TYPE step_type AS ENUM (
  'llm_call',
  'http_request',
  'db_write',
  'notify',
  'conditional_branch',
  'approval_gate'
);

CREATE TYPE trigger_type AS ENUM (
  'manual',
  'webhook',
  'scheduled',
  'database_event'
);

CREATE TYPE run_status AS ENUM (
  'pending',
  'running',
  'paused',
  'completed',
  'failed',
  'cancelled'
);

CREATE TYPE step_run_status AS ENUM (
  'pending',
  'running',
  'completed',
  'failed',
  'skipped',
  'awaiting_approval'
);

-- ============================================================
-- TABLES
-- ============================================================

-- Organizations with usage quotas
CREATE TABLE organizations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  quota_limit INTEGER NOT NULL DEFAULT 100,
  quota_used  INTEGER NOT NULL DEFAULT 0,
  quota_period_start TIMESTAMPTZ NOT NULL DEFAULT date_trunc('month', NOW()),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Organization members — user_id references nhost auth.users
CREATE TABLE org_members (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id   UUID NOT NULL,
  org_id    UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role      member_role NOT NULL DEFAULT 'viewer',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, org_id)
);

CREATE INDEX idx_org_members_user ON org_members(user_id);
CREATE INDEX idx_org_members_org ON org_members(org_id);

-- Workflows belonging to an organization
CREATE TABLE workflows (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_by  UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workflows_org ON workflows(org_id);

-- Ordered workflow steps with type and JSONB config
CREATE TABLE workflow_steps (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id  UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  step_order   INTEGER NOT NULL,
  step_type    step_type NOT NULL,
  name         TEXT NOT NULL,
  config       JSONB NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(workflow_id, step_order)
);

CREATE INDEX idx_workflow_steps_workflow ON workflow_steps(workflow_id);

-- Trigger definitions tied to workflows
CREATE TABLE workflow_triggers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id  UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  trigger_type trigger_type NOT NULL,
  config       JSONB NOT NULL DEFAULT '{}',
  is_active    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workflow_triggers_workflow ON workflow_triggers(workflow_id);

-- Workflow run — one per execution
CREATE TABLE workflow_runs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id    UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  triggered_by   UUID,
  trigger_type   trigger_type NOT NULL DEFAULT 'manual',
  status         run_status NOT NULL DEFAULT 'pending',
  started_at     TIMESTAMPTZ DEFAULT NOW(),
  completed_at   TIMESTAMPTZ,
  error_message  TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workflow_runs_workflow ON workflow_runs(workflow_id);
CREATE INDEX idx_workflow_runs_status ON workflow_runs(status);

-- Per-step execution record
CREATE TABLE step_runs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_run_id  UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  workflow_step_id UUID NOT NULL REFERENCES workflow_steps(id) ON DELETE CASCADE,
  status           step_run_status NOT NULL DEFAULT 'pending',
  input            JSONB DEFAULT '{}',
  output           JSONB DEFAULT '{}',
  error            TEXT,
  attempt_count    INTEGER NOT NULL DEFAULT 0,
  approved_by      UUID,
  approved_at      TIMESTAMPTZ,
  started_at       TIMESTAMPTZ,
  completed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_step_runs_run ON step_runs(workflow_run_id);
CREATE INDEX idx_step_runs_step ON step_runs(workflow_step_id);
CREATE INDEX idx_step_runs_status ON step_runs(status);

-- Watched tables for DB event triggers
CREATE TABLE watched_tables (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  table_name  TEXT NOT NULL,
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- VIEWS — Aggregation (org-level usage this month)
-- ============================================================

CREATE OR REPLACE VIEW org_usage_stats AS
SELECT
  o.id AS org_id,
  o.name AS org_name,
  o.quota_used,
  o.quota_limit,
  ROUND(
    CASE WHEN o.quota_limit > 0
      THEN (o.quota_used::NUMERIC / o.quota_limit::NUMERIC) * 100
      ELSE 0
    END, 1
  ) AS usage_percentage,
  COUNT(DISTINCT wr.id) AS total_runs_this_month,
  COALESCE(
    ROUND(AVG(
      CASE WHEN wr.completed_at IS NOT NULL
        THEN EXTRACT(EPOCH FROM (wr.completed_at - wr.started_at))
        ELSE NULL
      END
    )::NUMERIC, 2),
    0
  ) AS avg_run_duration_seconds,
  COUNT(DISTINCT CASE WHEN wr.status = 'completed' THEN wr.id END) AS successful_runs,
  COUNT(DISTINCT CASE WHEN wr.status = 'failed' THEN wr.id END) AS failed_runs
FROM organizations o
LEFT JOIN workflows w ON w.org_id = o.id
LEFT JOIN workflow_runs wr ON wr.workflow_id = w.id
  AND wr.started_at >= date_trunc('month', NOW())
GROUP BY o.id, o.name, o.quota_used, o.quota_limit;

-- ============================================================
-- FUNCTIONS — Auto-update updated_at
-- ============================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_organizations_updated_at
  BEFORE UPDATE ON organizations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_org_members_updated_at
  BEFORE UPDATE ON org_members
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_workflows_updated_at
  BEFORE UPDATE ON workflows
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_workflow_steps_updated_at
  BEFORE UPDATE ON workflow_steps
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_workflow_triggers_updated_at
  BEFORE UPDATE ON workflow_triggers
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_workflow_runs_updated_at
  BEFORE UPDATE ON workflow_runs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_step_runs_updated_at
  BEFORE UPDATE ON step_runs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- FUNCTION: Reset quota usage monthly
-- ============================================================

CREATE OR REPLACE FUNCTION reset_monthly_quotas()
RETURNS void AS $$
BEGIN
  UPDATE organizations
  SET quota_used = 0,
      quota_period_start = date_trunc('month', NOW())
  WHERE quota_period_start < date_trunc('month', NOW());
END;
$$ LANGUAGE plpgsql;
