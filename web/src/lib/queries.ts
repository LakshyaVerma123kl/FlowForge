// ============================================================
// GraphQL Queries
// ============================================================

export const GET_ORG_WORKFLOWS = `
  query GetOrgWorkflows($orgId: uuid!) {
    workflows(
      where: { org_id: { _eq: $orgId } }
      order_by: { created_at: desc }
    ) {
      id
      name
      description
      is_active
      created_at
      updated_at
      workflow_steps(order_by: { step_order: asc }) {
        id
        step_order
        step_type
        name
        config
      }
      workflow_triggers {
        id
        trigger_type
        config
        is_active
      }
      workflow_runs(limit: 1, order_by: { started_at: desc }) {
        id
        status
        started_at
        completed_at
        trigger_type
      }
    }
  }
`;

export const GET_WORKFLOW_DETAIL = `
  query GetWorkflowDetail($id: uuid!) {
    workflows_by_pk(id: $id) {
      id
      name
      description
      is_active
      org_id
      created_by
      created_at
      workflow_steps(order_by: { step_order: asc }) {
        id
        step_order
        step_type
        name
        config
      }
      workflow_triggers {
        id
        trigger_type
        config
        is_active
      }
      workflow_runs(order_by: { started_at: desc }, limit: 10) {
        id
        status
        trigger_type
        started_at
        completed_at
        error_message
        triggered_by
        step_runs(order_by: { workflow_step: { step_order: asc } }) {
          id
          status
          input
          output
          error
          attempt_count
          approved_by
          approved_at
          started_at
          completed_at
          workflow_step {
            id
            name
            step_type
            step_order
          }
        }
      }
    }
  }
`;

export const GET_WORKFLOW_RUN = `
  query GetWorkflowRun($id: uuid!) {
    workflow_runs_by_pk(id: $id) {
      id
      status
      trigger_type
      started_at
      completed_at
      error_message
      triggered_by
      workflow {
        id
        name
        org_id
      }
      step_runs(order_by: { workflow_step: { step_order: asc } }) {
        id
        status
        input
        output
        error
        attempt_count
        approved_by
        approved_at
        started_at
        completed_at
        workflow_step {
          id
          name
          step_type
          step_order
          config
        }
      }
    }
  }
`;

export const GET_ORG_STATS = `
  query GetOrgStats($orgId: uuid!) {
    organizations_by_pk(id: $orgId) {
      id
      name
      slug
      quota_used
      quota_limit
      quota_period_start
    }
    workflow_runs_aggregate(where: { 
      workflow: { org_id: { _eq: $orgId } }
    }) {
      aggregate {
        count
      }
    }
    workflows_aggregate(where: { org_id: { _eq: $orgId } }) {
      aggregate {
        count
      }
    }
  }
`;

export const GET_ORG_MEMBERS = `
  query GetOrgMembers($orgId: uuid!) {
    org_members(where: { org_id: { _eq: $orgId } }, order_by: { role: asc }) {
      id
      user_id
      org_id
      role
      created_at
    }
  }
`;

export const GET_ORG_RUNS = `
  query GetOrgRuns($orgId: uuid!) {
    workflow_runs(
      where: { workflow: { org_id: { _eq: $orgId } } }
      order_by: { started_at: desc }
      limit: 50
    ) {
      id
      status
      trigger_type
      started_at
      completed_at
      error_message
      workflow {
        id
        name
      }
      step_runs_aggregate {
        aggregate {
          count
        }
      }
    }
  }
`;

// ============================================================
// GraphQL Mutations
// ============================================================

export const CREATE_WORKFLOW = `
  mutation CreateWorkflow(
    $orgId: uuid!
    $name: String!
    $description: String!
    $createdBy: uuid!
  ) {
    insert_workflows_one(object: {
      org_id: $orgId
      name: $name
      description: $description
      created_by: $createdBy
    }) {
      id
    }
  }
`;

export const UPDATE_WORKFLOW = `
  mutation UpdateWorkflow($id: uuid!, $name: String!, $description: String!, $isActive: Boolean!) {
    update_workflows_by_pk(
      pk_columns: { id: $id }
      _set: { name: $name, description: $description, is_active: $isActive }
    ) {
      id
    }
  }
`;

export const DELETE_WORKFLOW = `
  mutation DeleteWorkflow($id: uuid!) {
    delete_workflows_by_pk(id: $id) {
      id
    }
  }
`;

export const INSERT_WORKFLOW_STEP = `
  mutation InsertStep(
    $workflowId: uuid!
    $stepOrder: Int!
    $stepType: step_type!
    $name: String!
    $config: jsonb!
  ) {
    insert_workflow_steps_one(object: {
      workflow_id: $workflowId
      step_order: $stepOrder
      step_type: $stepType
      name: $name
      config: $config
    }) {
      id
    }
  }
`;

export const UPDATE_WORKFLOW_STEP = `
  mutation UpdateStep($id: uuid!, $name: String!, $config: jsonb!, $stepOrder: Int!) {
    update_workflow_steps_by_pk(
      pk_columns: { id: $id }
      _set: { name: $name, config: $config, step_order: $stepOrder }
    ) {
      id
    }
  }
`;

export const DELETE_WORKFLOW_STEP = `
  mutation DeleteStep($id: uuid!) {
    delete_workflow_steps_by_pk(id: $id) {
      id
    }
  }
`;

export const INSERT_WORKFLOW_TRIGGER = `
  mutation InsertTrigger(
    $workflowId: uuid!
    $triggerType: trigger_type!
    $config: jsonb!
  ) {
    insert_workflow_triggers_one(object: {
      workflow_id: $workflowId
      trigger_type: $triggerType
      config: $config
    }) {
      id
    }
  }
`;

export const DELETE_WORKFLOW_TRIGGER = `
  mutation DeleteTrigger($id: uuid!) {
    delete_workflow_triggers_by_pk(id: $id) {
      id
    }
  }
`;

export const INSERT_ORG_MEMBER = `
  mutation InsertMember($orgId: uuid!, $userId: uuid!, $role: member_role!) {
    insert_org_members_one(object: {
      org_id: $orgId
      user_id: $userId
      role: $role
    }) {
      id
    }
  }
`;

export const UPDATE_ORG_MEMBER_ROLE = `
  mutation UpdateMemberRole($id: uuid!, $role: member_role!) {
    update_org_members_by_pk(pk_columns: { id: $id }, _set: { role: $role }) {
      id
    }
  }
`;

export const DELETE_ORG_MEMBER = `
  mutation DeleteMember($id: uuid!) {
    delete_org_members_by_pk(id: $id) {
      id
    }
  }
`;

// ============================================================
// GraphQL Subscriptions
// ============================================================

export const SUBSCRIBE_RUN_STEPS = `
  subscription StepRunProgress($runId: uuid!) {
    step_runs(
      where: { workflow_run_id: { _eq: $runId } }
      order_by: { workflow_step: { step_order: asc } }
    ) {
      id
      status
      input
      output
      error
      attempt_count
      approved_by
      approved_at
      started_at
      completed_at
      workflow_step {
        id
        name
        step_type
        step_order
      }
    }
  }
`;

export const SUBSCRIBE_WORKFLOW_RUN = `
  subscription WorkflowRunStatus($runId: uuid!) {
    workflow_runs_by_pk(id: $runId) {
      id
      status
      started_at
      completed_at
      error_message
    }
  }
`;
