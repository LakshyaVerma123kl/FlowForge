import { GraphQLClient } from 'graphql-request';

// Admin client for Hasura — bypasses all permissions
const HASURA_ENDPOINT = process.env.HASURA_GRAPHQL_ENDPOINT || 'http://localhost:8080/v1/graphql';
const HASURA_ADMIN_SECRET = process.env.HASURA_GRAPHQL_ADMIN_SECRET || 'nhost-admin-secret';

export function getAdminClient(): GraphQLClient {
  return new GraphQLClient(HASURA_ENDPOINT, {
    headers: {
      'x-hasura-admin-secret': HASURA_ADMIN_SECRET,
    },
  });
}

// Execute a query as a specific user (for permission-scoped queries)
export function getUserClient(userId: string, role: string): GraphQLClient {
  return new GraphQLClient(HASURA_ENDPOINT, {
    headers: {
      'x-hasura-admin-secret': HASURA_ADMIN_SECRET,
      'x-hasura-role': role,
      'x-hasura-user-id': userId,
    },
  });
}

// ============================================================
// Auth Helpers
// ============================================================

export interface MemberInfo {
  user_id: string;
  org_id: string;
  role: 'owner' | 'editor' | 'viewer';
}

/**
 * Check if a user is a member of the org that owns a given workflow.
 * Returns member info or null if not a member.
 */
export async function getWorkflowMembership(
  userId: string,
  workflowId: string
): Promise<MemberInfo | null> {
  const client = getAdminClient();
  const query = `
    query GetWorkflowMembership($userId: uuid!, $workflowId: uuid!) {
      workflows_by_pk(id: $workflowId) {
        org_id
        organization {
          org_members(where: { user_id: { _eq: $userId } }) {
            user_id
            org_id
            role
          }
        }
      }
    }
  `;

  const data: any = await client.request(query, { userId, workflowId });
  const workflow = data.workflows_by_pk;
  if (!workflow) return null;

  const members = workflow.organization?.org_members;
  if (!members || members.length === 0) return null;

  return members[0] as MemberInfo;
}

/**
 * Check if a user can approve a step run.
 * Returns member info or null if not authorized.
 */
export async function getStepRunMembership(
  userId: string,
  stepRunId: string
): Promise<MemberInfo | null> {
  const client = getAdminClient();
  const query = `
    query GetStepRunMembership($userId: uuid!, $stepRunId: uuid!) {
      step_runs_by_pk(id: $stepRunId) {
        workflow_run {
          workflow {
            org_id
            organization {
              org_members(where: { user_id: { _eq: $userId } }) {
                user_id
                org_id
                role
              }
            }
          }
        }
      }
    }
  `;

  const data: any = await client.request(query, { userId, stepRunId });
  const stepRun = data.step_runs_by_pk;
  if (!stepRun) return null;

  const members = stepRun.workflow_run?.workflow?.organization?.org_members;
  if (!members || members.length === 0) return null;

  return members[0] as MemberInfo;
}

/**
 * Check org quota
 */
export async function checkOrgQuota(orgId: string): Promise<{ allowed: boolean; used: number; limit: number }> {
  const client = getAdminClient();
  const query = `
    query CheckQuota($orgId: uuid!) {
      organizations_by_pk(id: $orgId) {
        quota_used
        quota_limit
        quota_period_start
      }
    }
  `;

  const data: any = await client.request(query, { orgId });
  const org = data.organizations_by_pk;
  if (!org) return { allowed: false, used: 0, limit: 0 };

  // Reset quota if we're in a new month
  const periodStart = new Date(org.quota_period_start);
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  if (periodStart < monthStart) {
    const resetMutation = `
      mutation ResetQuota($orgId: uuid!, $now: timestamptz!) {
        update_organizations_by_pk(
          pk_columns: { id: $orgId }
          _set: { quota_used: 0, quota_period_start: $now }
        ) { id }
      }
    `;
    await client.request(resetMutation, { orgId, now: monthStart.toISOString() });
    return { allowed: true, used: 0, limit: org.quota_limit };
  }

  return {
    allowed: org.quota_used < org.quota_limit,
    used: org.quota_used,
    limit: org.quota_limit,
  };
}

/**
 * Increment org quota usage
 */
export async function incrementQuota(orgId: string): Promise<void> {
  const client = getAdminClient();
  const mutation = `
    mutation IncrementQuota($orgId: uuid!) {
      update_organizations_by_pk(
        pk_columns: { id: $orgId }
        _inc: { quota_used: 1 }
      ) { quota_used }
    }
  `;
  await client.request(mutation, { orgId });
}

// ============================================================
// Step Type Permission Check (Layer 2)
// ============================================================

/** 
 * Some step types require owner role:
 * - db_write, notify (reach outside sandbox)
 * Only owners can ADD these step types.
 */
export function requiresOwnerToCreate(stepType: string): boolean {
  return ['db_write', 'notify'].includes(stepType);
}

/**
 * Only owners can add webhook triggers.
 */
export function requiresOwnerForTrigger(triggerType: string): boolean {
  return ['webhook'].includes(triggerType);
}
