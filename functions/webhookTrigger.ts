import { Request, Response } from 'express';
import { getAdminClient } from './_utils/graphql.js';

/**
 * Webhook Trigger Handler
 * 
 * External systems call this endpoint with a webhook secret to start a workflow run.
 * This is exposed as a Hasura Action and also as a direct HTTP endpoint.
 */
export default async function webhookTrigger(req: Request, res: Response) {
  try {
    const { workflow_id, secret, payload } = req.body.input || req.body;

    if (!workflow_id) {
      return res.status(400).json({ message: 'workflow_id is required' });
    }

    if (!secret) {
      return res.status(400).json({ message: 'secret is required for webhook triggers' });
    }

    const client = getAdminClient();

    // ── Verify webhook trigger exists and secret matches ───
    const triggerQuery = `
      query GetWebhookTrigger($workflowId: uuid!) {
        workflow_triggers(where: {
          workflow_id: { _eq: $workflowId }
          trigger_type: { _eq: webhook }
          is_active: { _eq: true }
        }) {
          id
          config
          workflow {
            id
            name
            org_id
            is_active
            organization {
              quota_used
              quota_limit
            }
          }
        }
      }
    `;

    const triggerData: any = await client.request(triggerQuery, { workflowId: workflow_id });
    const triggers = triggerData.workflow_triggers;

    if (!triggers || triggers.length === 0) {
      return res.status(404).json({ message: 'No active webhook trigger found for this workflow' });
    }

    const trigger = triggers[0];
    const triggerSecret = trigger.config?.secret;

    if (triggerSecret !== secret) {
      return res.status(403).json({ message: 'Invalid webhook secret' });
    }

    if (!trigger.workflow.is_active) {
      return res.status(400).json({ message: 'Workflow is not active' });
    }

    // ── Quota check ────────────────────────────────────────
    const org = trigger.workflow.organization;
    if (org.quota_used >= org.quota_limit) {
      return res.status(429).json({ message: 'Organization quota exhausted' });
    }

    // ── Create workflow run ────────────────────────────────
    const createRunMutation = `
      mutation CreateWebhookRun($workflowId: uuid!) {
        insert_workflow_runs_one(object: {
          workflow_id: $workflowId
          trigger_type: webhook
          status: running
          started_at: "now()"
        }) {
          id
        }
      }
    `;

    const runData: any = await client.request(createRunMutation, {
      workflowId: workflow_id,
    });
    const runId = runData.insert_workflow_runs_one.id;

    // ── Fetch and create step runs ─────────────────────────
    const stepsQuery = `
      query GetSteps($workflowId: uuid!) {
        workflow_steps(
          where: { workflow_id: { _eq: $workflowId } }
          order_by: { step_order: asc }
        ) {
          id
          step_order
          step_type
          name
          config
        }
      }
    `;

    const stepsData: any = await client.request(stepsQuery, { workflowId: workflow_id });
    const steps = stepsData.workflow_steps;

    const stepRunInserts = steps.map((step: any) => ({
      workflow_run_id: runId,
      workflow_step_id: step.id,
      status: 'pending',
    }));

    const createStepRunsMutation = `
      mutation CreateStepRuns($objects: [step_runs_insert_input!]!) {
        insert_step_runs(objects: $objects) {
          returning { id workflow_step_id }
        }
      }
    `;

    const stepRunsData: any = await client.request(createStepRunsMutation, {
      objects: stepRunInserts,
    });

    const stepRunMap = new Map<string, string>();
    for (const sr of stepRunsData.insert_step_runs.returning) {
      stepRunMap.set(sr.workflow_step_id, sr.id);
    }

    // Return immediately
    res.status(200).json({
      workflow_run_id: runId,
      status: 'running',
      message: 'Webhook trigger accepted, workflow run started',
    });

    // Execute in background
    const { executeStepWithRetry } = await import('./_utils/engine.js');
    const { incrementQuota } = await import('./_utils/graphql.js');

    let previousOutput = payload || {};

    for (const step of steps) {
      const stepRunId = stepRunMap.get(step.id);
      if (!stepRunId) continue;

      const result = await executeStepWithRetry(step, previousOutput, runId, stepRunId);

      if (result.status === 'awaiting_approval') {
        const pauseMutation = `
          mutation PauseRun($id: uuid!) {
            update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: paused }) { id }
          }
        `;
        await client.request(pauseMutation, { id: runId });
        return;
      }

      if (result.status === 'failed') {
        const failMutation = `
          mutation FailRun($id: uuid!, $error: String) {
            update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: failed, error_message: $error, completed_at: "now()" }) { id }
          }
        `;
        await client.request(failMutation, { id: runId, error: result.error });
        return;
      }

      previousOutput = result.output;
    }

    // Completed
    const completeMutation = `
      mutation CompleteRun($id: uuid!) {
        update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: completed, completed_at: "now()" }) { id }
      }
    `;
    await client.request(completeMutation, { id: runId });
    await incrementQuota(trigger.workflow.org_id);
  } catch (err: any) {
    console.error('[webhookTrigger] Error:', err);
    return res.status(500).json({ message: `Internal error: ${err.message}` });
  }
}
