import { Request, Response } from 'express';
import {
  getAdminClient,
  getStepRunMembership,
  incrementQuota,
} from './_utils/graphql.js';
import { executeStepWithRetry, StepDefinition } from './_utils/engine.js';

/**
 * Hasura Action: approveStep
 *
 * Checks the approver's role (Layer 2 — must be owner or editor),
 * then resumes the workflow run from the next step.
 */
export default async function approveStep(req: Request, res: Response) {
  try {
    const { input, session_variables } = req.body;
    const stepRunId = input?.step_run_id;
    const userId = session_variables?.['x-hasura-user-id'];

    if (!stepRunId) {
      return res.status(400).json({ message: 'step_run_id is required' });
    }

    if (!userId) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    // ── Layer 2: Step-level gating ─────────────────────────
    // Approval requires owner or editor role (checked in the Action handler,
    // not just DB permissions, because this is a mid-execution decision)
    const membership = await getStepRunMembership(userId, stepRunId);
    if (!membership) {
      return res.status(403).json({
        message: 'Access denied: not a member of this workflow\'s organization',
      });
    }

    if (membership.role === 'viewer') {
      return res.status(403).json({
        message: 'Access denied: only owners and editors can approve steps',
      });
    }

    const client = getAdminClient();

    // ── Verify step is awaiting approval ───────────────────
    const stepQuery = `
      query GetStepRun($id: uuid!) {
        step_runs_by_pk(id: $id) {
          id
          status
          workflow_step_id
          workflow_run_id
          workflow_run {
            id
            status
            workflow_id
            workflow {
              org_id
            }
          }
          workflow_step {
            id
            step_order
            step_type
            name
            config
          }
        }
      }
    `;

    const stepData: any = await client.request(stepQuery, { id: stepRunId });
    const stepRun = stepData.step_runs_by_pk;

    if (!stepRun) {
      return res.status(404).json({ message: 'Step run not found' });
    }

    if (stepRun.status !== 'awaiting_approval') {
      return res.status(400).json({
        message: `Step is not awaiting approval (current status: ${stepRun.status})`,
      });
    }

    // Check if the step config has a required_role
    const requiredRole = stepRun.workflow_step?.config?.required_role;
    if (requiredRole === 'owner' && membership.role !== 'owner') {
      return res.status(403).json({
        message: 'This approval gate requires owner role',
      });
    }

    // ── Approve the step ───────────────────────────────────
    const approveMutation = `
      mutation ApproveStepRun($id: uuid!, $userId: uuid!, $now: timestamptz!) {
        update_step_runs_by_pk(
          pk_columns: { id: $id }
          _set: {
            status: completed
            approved_by: $userId
            approved_at: $now
            completed_at: $now
          }
        ) { id }
      }
    `;

    await client.request(approveMutation, {
      id: stepRunId,
      userId,
      now: new Date().toISOString(),
    });

    // ── Resume workflow from next step ─────────────────────
    const runId = stepRun.workflow_run_id;
    const workflowId = stepRun.workflow_run.workflow_id;
    const orgId = stepRun.workflow_run.workflow.org_id;
    const currentStepOrder = stepRun.workflow_step.step_order;

    // Update run status back to running
    const resumeRunMutation = `
      mutation ResumeRun($id: uuid!) {
        update_workflow_runs_by_pk(
          pk_columns: { id: $id }
          _set: { status: running }
        ) { id }
      }
    `;
    await client.request(resumeRunMutation, { id: runId });

    // Return success immediately
    res.status(200).json({
      success: true,
      message: 'Step approved, workflow resuming',
      workflow_run_id: runId,
    });

    // ── Resume execution in background ─────────────────────
    resumeWorkflow(client, runId, workflowId, currentStepOrder, stepRun.output, orgId);
  } catch (err: any) {
    console.error('[approveStep] Error:', err);
    return res.status(500).json({ message: `Internal error: ${err.message}` });
  }
}

/**
 * Resume workflow execution from the step after the approval gate.
 */
async function resumeWorkflow(
  client: any,
  runId: string,
  workflowId: string,
  fromStepOrder: number,
  previousOutput: any,
  orgId: string
) {
  try {
    // Fetch remaining steps
    const stepsQuery = `
      query GetRemainingSteps($workflowId: uuid!, $afterOrder: Int!) {
        workflow_steps(
          where: {
            workflow_id: { _eq: $workflowId }
            step_order: { _gt: $afterOrder }
          }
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

    const stepsData: any = await client.request(stepsQuery, {
      workflowId,
      afterOrder: fromStepOrder,
    });

    const remainingSteps: StepDefinition[] = stepsData.workflow_steps;

    if (remainingSteps.length === 0) {
      // No more steps — complete the run
      await updateRunStatus(client, runId, 'completed');
      await incrementQuota(orgId);
      return;
    }

    // Get existing step_run records for remaining steps
    const stepRunsQuery = `
      query GetStepRuns($runId: uuid!, $stepIds: [uuid!]!) {
        step_runs(where: {
          workflow_run_id: { _eq: $runId }
          workflow_step_id: { _in: $stepIds }
        }) {
          id
          workflow_step_id
        }
      }
    `;

    const stepRunsData: any = await client.request(stepRunsQuery, {
      runId,
      stepIds: remainingSteps.map((s) => s.id),
    });

    const stepRunMap = new Map<string, string>();
    for (const sr of stepRunsData.step_runs) {
      stepRunMap.set(sr.workflow_step_id, sr.id);
    }

    // Execute remaining steps
    let currentOutput = previousOutput;

    for (const step of remainingSteps) {
      const stepRunId = stepRunMap.get(step.id);
      if (!stepRunId) continue;

      const result = await executeStepWithRetry(step, currentOutput, runId, stepRunId);

      if (result.status === 'awaiting_approval') {
        await updateRunStatus(client, runId, 'paused');
        console.log(`[RUN ${runId}] Paused again at: ${step.name}`);
        return;
      }

      if (result.status === 'failed') {
        await updateRunStatus(client, runId, 'failed', result.error);
        return;
      }

      currentOutput = result.output;
    }

    // All remaining steps completed
    await updateRunStatus(client, runId, 'completed');
    await incrementQuota(orgId);
    console.log(`[RUN ${runId}] Completed after approval`);
  } catch (err: any) {
    console.error(`[resumeWorkflow] Error:`, err);
    await updateRunStatus(client, runId, 'failed', err.message);
  }
}

async function updateRunStatus(client: any, runId: string, status: string, error?: string) {
  const mutation = `
    mutation UpdateRun($id: uuid!, $status: run_status!, $completedAt: timestamptz, $error: String) {
      update_workflow_runs_by_pk(
        pk_columns: { id: $id }
        _set: { status: $status, completed_at: $completedAt, error_message: $error }
      ) { id }
    }
  `;

  const completedAt = ['completed', 'failed', 'cancelled'].includes(status)
    ? new Date().toISOString()
    : null;

  await client.request(mutation, { id: runId, status, completedAt, error: error || null });
}
