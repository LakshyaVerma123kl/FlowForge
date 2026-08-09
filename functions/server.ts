import express from 'express';
import triggerWorkflowRun from './triggerWorkflowRun.js';
import approveStep from './approveStep.js';
import webhookTrigger from './webhookTrigger.js';
import scheduledTrigger from './scheduledTrigger.js';

const app = express();
const PORT = process.env.FUNCTIONS_PORT || 3001;

app.use(express.json());

// ── CORS for local dev ─────────────────────────────────────
app.use((_req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-hasura-admin-secret, x-hasura-role, x-hasura-user-id');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (_req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// ── Health check ───────────────────────────────────────────
app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Hasura Action handlers ─────────────────────────────────
app.post('/triggerWorkflowRun', triggerWorkflowRun);
app.post('/approveStep', approveStep);
app.post('/webhookTrigger', webhookTrigger);
app.post('/scheduledTrigger', scheduledTrigger);

// ── Direct webhook endpoint (for external systems) ─────────
app.post('/webhook/:workflowId', async (req, res) => {
  // Reformat to match Action handler shape
  req.body = {
    input: {
      workflow_id: req.params.workflowId,
      secret: req.headers['x-webhook-secret'] || req.body.secret,
      payload: req.body.payload || req.body,
    },
  };
  return webhookTrigger(req, res);
});

// ── Start server ───────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 Functions server running on http://localhost:${PORT}`);
  console.log(`   POST /triggerWorkflowRun  — Start a workflow run`);
  console.log(`   POST /approveStep         — Approve an approval gate`);
  console.log(`   POST /webhookTrigger      — Webhook trigger`);
  console.log(`   POST /scheduledTrigger    — Scheduled trigger check`);
  console.log(`   POST /webhook/:id         — Direct webhook endpoint\n`);
});
