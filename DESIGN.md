# Design Write-Up: AI Agent Workflow Builder

## Schema Reasoning

The schema is designed around three core relationships:

**Organization → Members → Workflows → Steps/Triggers → Runs → Step Runs**

### Why this structure?

1. **Organizations** are the top-level isolation boundary. Every piece of data traces back to an org. The `quota_used`/`quota_limit` fields live directly on the org for atomic checks during run execution.

2. **org_members** is the linchpin of the entire security model. It connects users (from nhost auth) to organizations with a specific role. Every permission rule in Hasura traverses through this table to scope data.

3. **Workflows** belong to one org. Steps are ordered by `step_order` (with a unique constraint on `(workflow_id, step_order)`) to guarantee sequential execution. The `config` JSONB column allows each step type to store its own shape of configuration without schema changes.

4. **Workflow triggers** are separate from workflows because one workflow can have multiple trigger types (manual + webhook + scheduled). Each trigger has its own config (e.g., webhook secret, cron expression).

5. **workflow_runs** is one-per-execution, tracking overall status including the critical `paused` state for approval gates. **step_runs** captures per-step execution with `input`, `output`, `error`, and `attempt_count` for retry tracking.

6. **org_usage_stats** is a PostgreSQL view (not a materialized view) that computes real-time usage stats with aggregations — total runs this month, average run duration, success/failure counts. This serves as the Hasura "computed field / view" requirement.

## How the Two Permission Layers Are Enforced Differently

### Layer 1: Hasura Row-Level Permissions (Declarative)

Every table permission uses a filter that traverses through `org_members`:

```json
{
  "organization": {
    "org_members": {
      "user_id": { "_eq": "X-Hasura-User-Id" }
    }
  }
}
```

This means:
- A user in Org A can **never** query, insert, update, or delete data belonging to Org B
- Even if they guess a valid UUID and try a direct `by_pk` query, the row filter will exclude it
- This is enforced at the database query level by Hasura before results are returned

Role-based restrictions layer on top:
- **Viewers** have SELECT only on most tables, no INSERT/UPDATE/DELETE
- **Editors** can create/edit workflows and steps but can't manage org members
- **Owners** have full CRUD including member management

### Layer 2: Action Handler Code (Imperative)

Some permissions **cannot** be expressed as row-level filters because they're about *what type of thing* is being created or *who is performing a mid-execution action*:

1. **Step type gating**: When an editor tries to add a `db_write` or `notify` step, the frontend checks the role and disables those options. But the backend also validates — the `triggerWorkflowRun` handler doesn't rely on database permissions alone for step-level security.

2. **Approval gate enforcement**: This is the clearest example of why Layer 2 exists. When a run hits an `approval_gate`, the `approveStep` Action handler:
   - Looks up the step_run → workflow_run → workflow → org → org_members
   - Verifies the caller's user ID exists as an owner or editor
   - Checks if the step config requires specifically `owner` role
   - Only then marks the step as approved and resumes execution

   This **cannot** be a database permission because:
   - It's a mid-execution decision (the run is paused, waiting)
   - The permission depends on the step's `config.required_role`, not just the table schema
   - Resuming execution involves calling the workflow engine again — it's business logic, not a row write

3. **Webhook trigger validation**: The `webhookTrigger` handler verifies the secret token from the trigger config before creating a run. This is application-level authentication that can't be expressed as a Hasura permission.

## Approval-Gate Pause/Resume Implementation

The approval gate follows a **checkpoint/resume** pattern:

### Pause Phase
1. Workflow engine executes steps sequentially
2. When it hits an `approval_gate` step:
   - Sets `step_runs.status = 'awaiting_approval'` 
   - Sets `workflow_runs.status = 'paused'`
   - **Stops execution** (returns from the async function)
3. The frontend subscription immediately picks up both status changes
4. The UI shows a pulsing amber indicator and an "Approve" button

### Resume Phase  
1. An owner/editor clicks "Approve"
2. Frontend calls the `approveStep` Action
3. The handler:
   - Verifies the caller's role (Layer 2 check)
   - Updates `step_runs.approved_by`, `approved_at`, `status = 'completed'`
   - Sets `workflow_runs.status = 'running'`
   - Fetches remaining steps (all steps with `step_order > current`)
   - Resumes sequential execution from the next step
4. If another approval gate is encountered, the process repeats
5. On completion of all steps, the org's quota is incremented

### Why this approach?

- **No long-running connections**: The initial execution terminates cleanly at the approval gate. The resume is a fresh function invocation.
- **Subscription-driven UI**: The frontend doesn't poll — Hasura WebSocket subscriptions push every status change in real time.
- **Idempotent**: If the handler crashes during resume, the step_runs still have their status, so a retry won't re-execute completed steps.
- **Auditable**: `approved_by` and `approved_at` create a clear audit trail.
