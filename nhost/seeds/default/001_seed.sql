-- ============================================================
-- Seed Data — Two orgs with users, sample workflow
-- ============================================================

-- Note: In production, user IDs come from nhost auth.
-- For local dev/testing, we use static UUIDs.

-- Users (these would exist in auth.users in a real nhost setup)
-- User 1: Alice (Org A owner)   — 00000000-0000-0000-0000-000000000001
-- User 2: Bob   (Org A editor)  — 00000000-0000-0000-0000-000000000002
-- User 3: Carol (Org A viewer)  — 00000000-0000-0000-0000-000000000003
-- User 4: Dave  (Org B owner)   — 00000000-0000-0000-0000-000000000004
-- User 5: Eve   (Org B editor)  — 00000000-0000-0000-0000-000000000005

-- ============================================================
-- Organizations
-- ============================================================

INSERT INTO organizations (id, name, slug, quota_limit, quota_used) VALUES
  ('10000000-0000-0000-0000-000000000001', 'Acme AI Labs', 'acme-ai-labs', 100, 3),
  ('10000000-0000-0000-0000-000000000002', 'Nova Research', 'nova-research', 50, 0);

-- ============================================================
-- Org Members
-- ============================================================

INSERT INTO org_members (user_id, org_id, role) VALUES
  -- Org A: Acme AI Labs
  ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'owner'),
  ('00000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'editor'),
  ('00000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'viewer'),
  -- Org B: Nova Research
  ('00000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000002', 'owner'),
  ('00000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000002', 'editor');

-- ============================================================
-- Sample Workflow in Org A
-- ============================================================

INSERT INTO workflows (id, org_id, name, description, created_by) VALUES
  ('20000000-0000-0000-0000-000000000001',
   '10000000-0000-0000-0000-000000000001',
   'AI Content Pipeline',
   'Generates content with LLM, branches based on sentiment, then makes an API call and requires approval before saving.',
   '00000000-0000-0000-0000-000000000001');

-- Steps for the sample workflow
INSERT INTO workflow_steps (id, workflow_id, step_order, step_type, name, config) VALUES
  ('30000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', 1, 'llm_call', 'Generate Summary',
   '{"model": "llama-3.3-70b-versatile", "prompt": "Summarize the following topic and assess its sentiment: {{input.topic}}", "temperature": 0.7}'::jsonb),

  ('30000000-0000-0000-0000-000000000002',
   '20000000-0000-0000-0000-000000000001', 2, 'conditional_branch', 'Check Sentiment',
   '{"condition": "output.includes(''positive'')", "true_label": "Positive Path", "false_label": "Negative Path"}'::jsonb),

  ('30000000-0000-0000-0000-000000000003',
   '20000000-0000-0000-0000-000000000001', 3, 'http_request', 'Fetch Related Data',
   '{"url": "https://httpbin.org/post", "method": "POST", "headers": {"Content-Type": "application/json"}, "body": "{\"summary\": \"{{prev.output}}\"}"}'::jsonb),

  ('30000000-0000-0000-0000-000000000004',
   '20000000-0000-0000-0000-000000000001', 4, 'approval_gate', 'Manager Approval',
   '{"required_role": "owner", "message": "Please review the generated content before it is saved to the database."}'::jsonb),

  ('30000000-0000-0000-0000-000000000005',
   '20000000-0000-0000-0000-000000000001', 5, 'db_write', 'Save Results',
   '{"table": "workflow_run_results", "data": "{{prev.output}}"}'::jsonb);

-- Triggers for the sample workflow
INSERT INTO workflow_triggers (id, workflow_id, trigger_type, config, is_active) VALUES
  ('40000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', 'manual',
   '{}'::jsonb, true),

  ('40000000-0000-0000-0000-000000000002',
   '20000000-0000-0000-0000-000000000001', 'webhook',
   '{"secret": "wh_acme_secret_key_123", "path": "/webhook/ai-content-pipeline"}'::jsonb, true);
