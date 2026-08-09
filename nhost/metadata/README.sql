-- Apply Hasura metadata via SQL
-- Run this in the Hasura Console SQL tab or via the metadata API

-- This file documents the Hasura configuration that needs to be applied.
-- Since Hasura metadata is typically managed through the console or CLI,
-- this serves as a reference and can be applied via the Hasura metadata API.

-- ============================================================
-- TRACK ALL TABLES
-- ============================================================
-- Track: organizations, org_members, workflows, workflow_steps,
--        workflow_triggers, workflow_runs, step_runs, watched_tables
-- Track View: org_usage_stats

-- ============================================================
-- RELATIONSHIPS
-- ============================================================

-- organizations:
--   - org_members (array, org_id)
--   - workflows (array, org_id)

-- org_members:
--   - organization (object, org_id -> organizations.id)

-- workflows:
--   - organization (object, org_id -> organizations.id)
--   - workflow_steps (array, workflow_id)
--   - workflow_triggers (array, workflow_id)
--   - workflow_runs (array, workflow_id)

-- workflow_steps:
--   - workflow (object, workflow_id -> workflows.id)
--   - step_runs (array, workflow_step_id)

-- workflow_triggers:
--   - workflow (object, workflow_id -> workflows.id)

-- workflow_runs:
--   - workflow (object, workflow_id -> workflows.id)
--   - step_runs (array, workflow_run_id)

-- step_runs:
--   - workflow_run (object, workflow_run_id -> workflow_runs.id)
--   - workflow_step (object, workflow_step_id -> workflow_steps.id)

SELECT 1; -- placeholder to make this valid SQL
