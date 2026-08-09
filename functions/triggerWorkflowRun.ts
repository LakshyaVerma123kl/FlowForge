import { Request, Response } from 'express';
import {
  getAdminClient,
  getWorkflowMembership,
  checkOrgQuota,
  incrementQuota,
} from './_utils/graphql.js';
import { executeStepWithRetry, StepDefinition } from './_utils/engine.js';

/**
 * Hasura Action: triggerWorkflowRun
 * 
 * Verifies caller is owner/editor, checks quota, creates a workflow_run,
 * then executes steps in order. On approval_gate, pauses the run.
 */
export default async function triggerWorkflowRun(req: Request, res: Response) {
  try {
    const { input, session_variables } = req.body;
    const workflowId = input?.workflow_id;
    const triggerInput = input?.input || {};
    const userId = session_variables?.['x-hasura-user-id'];
    const triggerType = input?.trigger_type || 'manual';

    if (!workflowId) {
      return res.status(400).json({ message: 'workflow_id is required' });
    }

    if (!userId) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    // ── Layer 1: Org + Role check ──────────────────────────
    const membership = await getWorkflowMembership(userId, workflowId);
    if (!membership) {
      return res.status(403).json({ message: 'Access denied: not a member of this workflow\'s organization' });
    }

    if (membership.role === 'viewer') {
      return res.status(403).json({ message: 'Access denied: viewers cannot trigger workflow runs' });
    }

    // ── Quota check ────────────────────────────────────────
    const quota = await checkOrgQuota(membership.org_id);
    if (!quota.allowed) {
      return res.status(429).json({
        message: `Quota exhausted: ${quota.used}/${quota.limit} runs used this period`,
      });
    }

    const client = getAdminClient();

    // ── Create workflow run ────────────────────────────────
    const createRunMutation = `
      mutation CreateRun($workflowId: uuid!, $userId: uuid!, $triggerType: trigger_type!) {
        insert_workflow_runs_one(object: {
          workflow_id: $workflowId
          triggered_by: $userId
          trigger_type: $triggerType
          status: running
          started_at: "now()"
        }) {
          id
        }
      }
    `;

    const runData: any = await client.request(createRunMutation, {
      workflowId,
      userId,
      triggerType,
    });
    const runId = runData.insert_workflow_runs_one.id;

    // ── Fetch ordered steps ────────────────────────────────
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

    const stepsData: any = await client.request(stepsQuery, { workflowId });
    const steps: StepDefinition[] = stepsData.workflow_steps;

    if (steps.length === 0) {
      await updateRunStatus(client, runId, 'failed', 'No steps defined in workflow');
      return res.status(400).json({ message: 'Workflow has no steps' });
    }

    // ── Create step_run records for all steps ──────────────
    const stepRunInserts = steps.map((step) => ({
      workflow_run_id: runId,
      workflow_step_id: step.id,
      status: 'pending',
    }));

    const createStepRunsMutation = `
      mutation CreateStepRuns($objects: [step_runs_insert_input!]!) {
        insert_step_runs(objects: $objects) {
          returning {
            id
            workflow_step_id
          }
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

    // ── Return immediately, execute in background ──────────
    res.status(200).json({
      workflow_run_id: runId,
      status: 'running',
      message: 'Workflow run started',
    });

    // ── Execute steps sequentially (async) ─────────────────
    executeWorkflowSteps(client, runId, steps, stepRunMap, triggerInput, membership.org_id);
  } catch (err: any) {
    console.error('[triggerWorkflowRun] Error:', err);
    return res.status(500).json({ message: `Internal error: ${err.message}` });
  }
}

/**
 * Execute steps in order. Pauses on approval_gate.
 */
async function executeWorkflowSteps(
  client: any,
  runId: string,
  steps: StepDefinition[],
  stepRunMap: Map<string, string>,
  initialInput: any,
  orgId: string
) {
  let previousOutput: any = initialInput;
  let skipRemaining = false;

  for (const step of steps) {
    const stepRunId = stepRunMap.get(step.id);
    if (!stepRunId) continue;

    if (skipRemaining) {
      // Skip steps after a conditional branch that evaluated false
      await updateStepRunDirect(client, stepRunId, 'skipped');
      continue;
    }

    try {
      const result = await executeStepWithRetry(step, previousOutput, runId, stepRunId);

      if (result.status === 'awaiting_approval') {
        // Pause the entire run
        await updateRunStatus(client, runId, 'paused');
        console.log(`[RUN ${runId}] Paused at approval gate: ${step.name}`);
        return; // Stop execution — will resume when approved
      }

      if (result.status === 'failed') {
        await updateRunStatus(client, runId, 'failed', result.error);
        console.log(`[RUN ${runId}] Failed at step: ${step.name}`);
        return;
      }

      // Handle conditional branch — if condition is false, we might want
      // to handle branching differently, but for a linear pipeline we continue
      if (step.step_type === 'conditional_branch' && result.output) {
        previousOutput = result.output;
        // The branch output includes condition_met flag
        // Downstream steps can use this info
      } else {
        previousOutput = result.output;
      }
    } catch (err: any) {
      await updateRunStatus(client, runId, 'failed', err.message);
      return;
    }
  }

  // All steps completed
  await updateRunStatus(client, runId, 'completed');
  await incrementQuota(orgId);
  console.log(`[RUN ${runId}] Completed successfully`);
}

async function updateRunStatus(client: any, runId: string, status: string, error?: string) {
  const mutation = `
    mutation UpdateRun($id: uuid!, $status: run_status!, $completedAt: timestamptz, $error: String) {
      update_workflow_runs_by_pk(
        pk_columns: { id: $id }
        _set: { 
          status: $status
          completed_at: $completedAt
          error_message: $error
        }
      ) { id }
    }
  `;

  const completedAt = ['completed', 'failed', 'cancelled'].includes(status)
    ? new Date().toISOString()
    : null;

  await client.request(mutation, { id: runId, status, completedAt, error: error || null });
}

async function updateStepRunDirect(client: any, stepRunId: string, status: string) {
  const mutation = `
    mutation UpdateStepRun($id: uuid!, $status: step_run_status!) {
      update_step_runs_by_pk(pk_columns: { id: $id }, _set: { status: $status }) { id }
    }
  `;
  await client.request(mutation, { id: stepRunId, status });
}
