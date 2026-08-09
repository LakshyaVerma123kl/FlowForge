import { Request, Response } from 'express';
import { getAdminClient, incrementQuota } from './_utils/graphql.js';
import { executeStepWithRetry } from './_utils/engine.js';

/**
 * Scheduled Trigger Handler
 * 
 * Called by Hasura Cron Trigger every minute. Checks for scheduled workflow triggers
 * with matching cron expressions and starts runs.
 */
export default async function scheduledTrigger(req: Request, res: Response) {
  try {
    const client = getAdminClient();

    // ── Fetch all active scheduled triggers ────────────────
    const triggersQuery = `
      query GetScheduledTriggers {
        workflow_triggers(where: {
          trigger_type: { _eq: scheduled }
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

    const triggersData: any = await client.request(triggersQuery);
    const triggers = triggersData.workflow_triggers;

    if (!triggers || triggers.length === 0) {
      return res.status(200).json({ message: 'No scheduled triggers to process', runs_started: 0 });
    }

    const now = new Date();
    let runsStarted = 0;

    for (const trigger of triggers) {
      const cronExpr = trigger.config?.cron;
      if (!cronExpr) continue;

      // Simple cron matching (minute-level)
      if (!matchesCron(cronExpr, now)) continue;

      const workflow = trigger.workflow;
      if (!workflow.is_active) continue;

      // Quota check
      const org = workflow.organization;
      if (org.quota_used >= org.quota_limit) {
        console.log(`[SCHEDULED] Quota exhausted for org, skipping workflow: ${workflow.name}`);
        continue;
      }

      // Create and execute run
      try {
        const createRunMutation = `
          mutation CreateScheduledRun($workflowId: uuid!) {
            insert_workflow_runs_one(object: {
              workflow_id: $workflowId
              trigger_type: scheduled
              status: running
              started_at: "now()"
            }) { id }
          }
        `;

        const runData: any = await client.request(createRunMutation, {
          workflowId: workflow.id,
        });
        const runId = runData.insert_workflow_runs_one.id;

        // Fetch steps and execute
        const stepsQuery = `
          query GetSteps($workflowId: uuid!) {
            workflow_steps(
              where: { workflow_id: { _eq: $workflowId } }
              order_by: { step_order: asc }
            ) { id step_order step_type name config }
          }
        `;

        const stepsData: any = await client.request(stepsQuery, { workflowId: workflow.id });
        const steps = stepsData.workflow_steps;

        // Create step runs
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

        // Execute steps (fire and forget for scheduled runs)
        executeStepsBackground(client, runId, steps, stepRunMap, workflow.org_id);
        runsStarted++;
      } catch (err: any) {
        console.error(`[SCHEDULED] Error starting run for ${workflow.name}:`, err.message);
      }
    }

    return res.status(200).json({
      message: `Processed scheduled triggers`,
      runs_started: runsStarted,
    });
  } catch (err: any) {
    console.error('[scheduledTrigger] Error:', err);
    return res.status(500).json({ message: `Internal error: ${err.message}` });
  }
}

/**
 * Simple cron expression matcher (supports: minute hour day month weekday)
 */
function matchesCron(expr: string, date: Date): boolean {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return false;

  const [minExpr, hourExpr, dayExpr, monthExpr, dowExpr] = parts;
  const minute = date.getMinutes();
  const hour = date.getHours();
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const dow = date.getDay();

  return (
    matchField(minExpr, minute) &&
    matchField(hourExpr, hour) &&
    matchField(dayExpr, day) &&
    matchField(monthExpr, month) &&
    matchField(dowExpr, dow)
  );
}

function matchField(expr: string, value: number): boolean {
  if (expr === '*') return true;

  // Handle */N (every N)
  if (expr.startsWith('*/')) {
    const interval = parseInt(expr.substring(2), 10);
    return value % interval === 0;
  }

  // Handle comma-separated values
  const values = expr.split(',').map((v) => parseInt(v.trim(), 10));
  return values.includes(value);
}

async function executeStepsBackground(
  client: any,
  runId: string,
  steps: any[],
  stepRunMap: Map<string, string>,
  orgId: string
) {
  let previousOutput = {};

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

  const completeMutation = `
    mutation CompleteRun($id: uuid!) {
      update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: completed, completed_at: "now()" }) { id }
    }
  `;
  await client.request(completeMutation, { id: runId });
  await incrementQuota(orgId);
}
