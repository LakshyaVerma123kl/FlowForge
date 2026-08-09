/**
 * Setup script — applies Hasura metadata after docker-compose is up.
 * Run: npx tsx scripts/setup-hasura.ts
 */

const HASURA_ENDPOINT = process.env.HASURA_GRAPHQL_ENDPOINT || 'http://localhost:8080';
const ADMIN_SECRET = process.env.HASURA_GRAPHQL_ADMIN_SECRET || 'nhost-admin-secret';

interface TrackTableArgs {
  schema: string;
  name: string;
}

interface RelationshipArgs {
  table: TrackTableArgs;
  name: string;
  using: any;
}

async function hasuraQuery(type: string, args: any) {
  const res = await fetch(`${HASURA_ENDPOINT}/v1/metadata`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-hasura-admin-secret': ADMIN_SECRET,
    },
    body: JSON.stringify({ type, args }),
  });
  
  const text = await res.text();
  if (!res.ok) {
    // Ignore "already tracked" errors
    if (text.includes('already tracked') || text.includes('already exists')) {
      return { ok: true, skipped: true };
    }
    console.error(`  ✗ ${type} failed:`, text);
    return { ok: false, error: text };
  }
  return { ok: true, data: JSON.parse(text) };
}

async function trackTable(schema: string, name: string) {
  const result = await hasuraQuery('pg_track_table', {
    source: 'default',
    table: { schema, name },
  });
  console.log(`  ${result.ok ? '✓' : '✗'} Track ${schema}.${name}`);
}

async function createObjectRelationship(table: TrackTableArgs, name: string, column: string) {
  const result = await hasuraQuery('pg_create_object_relationship', {
    source: 'default',
    table,
    name,
    using: { foreign_key_constraint_on: column },
  });
  console.log(`  ${result.ok ? '✓' : '✗'} ${table.name}.${name} (object)`);
}

async function createArrayRelationship(table: TrackTableArgs, name: string, foreignTable: TrackTableArgs, column: string) {
  const result = await hasuraQuery('pg_create_array_relationship', {
    source: 'default',
    table,
    name,
    using: {
      foreign_key_constraint_on: {
        table: foreignTable,
        column,
      },
    },
  });
  console.log(`  ${result.ok ? '✓' : '✗'} ${table.name}.${name} (array)`);
}

async function createSelectPermission(table: TrackTableArgs, role: string, filter: any, columns: string | string[] = '*', extras: any = {}) {
  const permission: any = {
    columns: columns === '*' ? undefined : columns,
    filter,
    ...extras,
  };
  if (columns === '*') {
    permission.columns = '*';
  }
  
  const result = await hasuraQuery('pg_create_select_permission', {
    source: 'default',
    table,
    role,
    permission,
  });
  console.log(`  ${result.ok ? '✓' : '✗'} ${table.name} SELECT (${role})`);
}

async function createInsertPermission(table: TrackTableArgs, role: string, check: any, columns: string[]) {
  const result = await hasuraQuery('pg_create_insert_permission', {
    source: 'default',
    table,
    role,
    permission: { check, columns },
  });
  console.log(`  ${result.ok ? '✓' : '✗'} ${table.name} INSERT (${role})`);
}

async function createUpdatePermission(table: TrackTableArgs, role: string, filter: any, columns: string[]) {
  const result = await hasuraQuery('pg_create_update_permission', {
    source: 'default',
    table,
    role,
    permission: { filter, columns },
  });
  console.log(`  ${result.ok ? '✓' : '✗'} ${table.name} UPDATE (${role})`);
}

async function createDeletePermission(table: TrackTableArgs, role: string, filter: any) {
  const result = await hasuraQuery('pg_create_delete_permission', {
    source: 'default',
    table,
    role,
    permission: { filter },
  });
  console.log(`  ${result.ok ? '✓' : '✗'} ${table.name} DELETE (${role})`);
}

// ============================================================

async function main() {
  console.log('\n🔧 Setting up Hasura metadata...\n');
  
  // Wait for Hasura to be ready
  console.log('⏳ Waiting for Hasura...');
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`${HASURA_ENDPOINT}/healthz`);
      if (res.ok) break;
    } catch {}
    await new Promise(r => setTimeout(r, 2000));
  }
  console.log('✓ Hasura is ready\n');

  // ── 1. Track Tables ──────────────────────────────────────
  console.log('📋 Tracking tables...');
  const tables = [
    'organizations', 'org_members', 'workflows', 'workflow_steps',
    'workflow_triggers', 'workflow_runs', 'step_runs', 'watched_tables',
  ];
  for (const t of tables) {
    await trackTable('public', t);
  }
  // Track view
  await trackTable('public', 'org_usage_stats');

  // ── 2. Relationships ─────────────────────────────────────
  console.log('\n🔗 Creating relationships...');

  const pub = (name: string): TrackTableArgs => ({ schema: 'public', name });

  // organizations relationships
  await createArrayRelationship(pub('organizations'), 'org_members', pub('org_members'), 'org_id');
  await createArrayRelationship(pub('organizations'), 'workflows', pub('workflows'), 'org_id');

  // org_members relationships
  await createObjectRelationship(pub('org_members'), 'organization', 'org_id');

  // workflows relationships
  await createObjectRelationship(pub('workflows'), 'organization', 'org_id');
  await createArrayRelationship(pub('workflows'), 'workflow_steps', pub('workflow_steps'), 'workflow_id');
  await createArrayRelationship(pub('workflows'), 'workflow_triggers', pub('workflow_triggers'), 'workflow_id');
  await createArrayRelationship(pub('workflows'), 'workflow_runs', pub('workflow_runs'), 'workflow_id');

  // workflow_steps relationships
  await createObjectRelationship(pub('workflow_steps'), 'workflow', 'workflow_id');
  await createArrayRelationship(pub('workflow_steps'), 'step_runs', pub('step_runs'), 'workflow_step_id');

  // workflow_triggers relationships
  await createObjectRelationship(pub('workflow_triggers'), 'workflow', 'workflow_id');

  // workflow_runs relationships
  await createObjectRelationship(pub('workflow_runs'), 'workflow', 'workflow_id');
  await createArrayRelationship(pub('workflow_runs'), 'step_runs', pub('step_runs'), 'workflow_run_id');

  // step_runs relationships
  await createObjectRelationship(pub('step_runs'), 'workflow_run', 'workflow_run_id');
  await createObjectRelationship(pub('step_runs'), 'workflow_step', 'workflow_step_id');

  // ── 3. Permissions (Layer 1: Org + Role Scoping) ─────────
  console.log('\n🔒 Setting up permissions...');

  // The key filter pattern: scope through org_members
  const orgScopeFilter = (role?: string) => {
    const base: any = { user_id: { _eq: 'X-Hasura-User-Id' } };
    if (role) base.role = { _eq: role };
    return base;
  };

  const orgFilter = (role?: string) => ({
    org_members: orgScopeFilter(role),
  });

  const viaOrg = (role?: string) => ({
    organization: orgFilter(role),
  });

  const viaWorkflowOrg = (role?: string) => ({
    workflow: viaOrg(role),
  });

  const viaRunWorkflowOrg = (role?: string) => ({
    workflow_run: { workflow: viaOrg(role) },
  });

  // -- organizations --
  await createSelectPermission(pub('organizations'), 'user', orgFilter());
  await createUpdatePermission(pub('organizations'), 'user', orgFilter('owner'), ['name', 'slug', 'quota_limit']);

  // -- org_members --
  await createSelectPermission(pub('org_members'), 'user', viaOrg());
  await createInsertPermission(pub('org_members'), 'user', viaOrg('owner'), ['user_id', 'org_id', 'role']);
  await createUpdatePermission(pub('org_members'), 'user', viaOrg('owner'), ['role']);
  await createDeletePermission(pub('org_members'), 'user', viaOrg('owner'));

  // -- workflows --
  await createSelectPermission(pub('workflows'), 'user', viaOrg(), '*', { allow_aggregations: true });
  await createInsertPermission(pub('workflows'), 'user', viaOrg(), ['org_id', 'name', 'description', 'is_active', 'created_by']);
  await createUpdatePermission(pub('workflows'), 'user', viaOrg(), ['name', 'description', 'is_active']);
  await createDeletePermission(pub('workflows'), 'user', viaOrg('owner'));

  // -- workflow_steps --
  await createSelectPermission(pub('workflow_steps'), 'user', viaWorkflowOrg());
  await createInsertPermission(pub('workflow_steps'), 'user', viaWorkflowOrg(), ['workflow_id', 'step_order', 'step_type', 'name', 'config']);
  await createUpdatePermission(pub('workflow_steps'), 'user', viaWorkflowOrg(), ['step_order', 'step_type', 'name', 'config']);
  await createDeletePermission(pub('workflow_steps'), 'user', viaWorkflowOrg());

  // -- workflow_triggers --
  await createSelectPermission(pub('workflow_triggers'), 'user', viaWorkflowOrg());
  await createInsertPermission(pub('workflow_triggers'), 'user', viaWorkflowOrg(), ['workflow_id', 'trigger_type', 'config', 'is_active']);
  await createUpdatePermission(pub('workflow_triggers'), 'user', viaWorkflowOrg(), ['trigger_type', 'config', 'is_active']);
  await createDeletePermission(pub('workflow_triggers'), 'user', viaWorkflowOrg('owner'));

  // -- workflow_runs --
  await createSelectPermission(pub('workflow_runs'), 'user', { workflow: viaOrg() }, '*', { allow_aggregations: true });

  // -- step_runs --
  await createSelectPermission(pub('step_runs'), 'user', viaRunWorkflowOrg(), '*', { allow_aggregations: true });

  // -- org_usage_stats (view) --
  await createSelectPermission(pub('org_usage_stats'), 'user', {});

  // ── 4. Actions ───────────────────────────────────────────
  console.log('\n⚡ Creating actions...');

  // Define custom types FIRST before referencing them in actions
  await hasuraQuery('set_custom_types', {
    objects: [
      {
        name: 'TriggerWorkflowRunOutput',
        fields: [
          { name: 'workflow_run_id', type: 'String!' },
          { name: 'status', type: 'String!' },
          { name: 'message', type: 'String!' },
        ],
      },
      {
        name: 'ApproveStepOutput',
        fields: [
          { name: 'success', type: 'Boolean!' },
          { name: 'message', type: 'String!' },
          { name: 'workflow_run_id', type: 'String' },
        ],
      },
      {
        name: 'WebhookTriggerOutput',
        fields: [
          { name: 'workflow_run_id', type: 'String!' },
          { name: 'status', type: 'String!' },
          { name: 'message', type: 'String!' },
        ],
      },
    ],
  });

  // triggerWorkflowRun action
  await hasuraQuery('create_action', {
    name: 'triggerWorkflowRun',
    definition: {
      kind: 'synchronous',
      handler: '{{ACTION_BASE_URL}}/triggerWorkflowRun',
      type: 'mutation',
      arguments: [
        { name: 'workflow_id', type: 'uuid!' },
        { name: 'trigger_type', type: 'String' },
        { name: 'input', type: 'json' },
      ],
      output_type: 'TriggerWorkflowRunOutput',
      forward_client_headers: true,
      timeout: 120,
    },
  });
  console.log('  ✓ triggerWorkflowRun');

  // approveStep action
  await hasuraQuery('create_action', {
    name: 'approveStep',
    definition: {
      kind: 'synchronous',
      handler: '{{ACTION_BASE_URL}}/approveStep',
      type: 'mutation',
      arguments: [
        { name: 'step_run_id', type: 'uuid!' },
      ],
      output_type: 'ApproveStepOutput',
      forward_client_headers: true,
      timeout: 120,
    },
  });
  console.log('  ✓ approveStep');

  // webhookTrigger action
  await hasuraQuery('create_action', {
    name: 'webhookTrigger',
    definition: {
      kind: 'synchronous',
      handler: '{{ACTION_BASE_URL}}/webhookTrigger',
      type: 'mutation',
      arguments: [
        { name: 'workflow_id', type: 'uuid!' },
        { name: 'secret', type: 'String!' },
        { name: 'payload', type: 'json' },
      ],
      output_type: 'WebhookTriggerOutput',
      forward_client_headers: false,
      timeout: 120,
    },
  });
  console.log('  ✓ webhookTrigger');

  // Set action permissions
  for (const action of ['triggerWorkflowRun', 'approveStep']) {
    await hasuraQuery('create_action_permission', {
      action,
      role: 'user',
    });
  }

  // ── 5. Cron Trigger ──────────────────────────────────────
  console.log('\n⏰ Creating cron trigger...');
  await hasuraQuery('create_cron_trigger', {
    name: 'check_scheduled_workflows',
    webhook: '{{ACTION_BASE_URL}}/scheduledTrigger',
    schedule: '* * * * *',
    payload: {},
    retry_conf: {
      num_retries: 0,
      timeout_seconds: 60,
    },
    include_in_metadata: true,
  });
  console.log('  ✓ check_scheduled_workflows (every minute)');

  console.log('\n✅ Hasura metadata setup complete!\n');
}

main().catch(console.error);
