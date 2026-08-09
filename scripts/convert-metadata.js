/**
 * Convert monolithic metadata.json → Hasura CLI v2 directory structure
 * that Nhost Cloud deployment expects.
 *
 * Output structure:
 *   nhost/metadata/
 *   ├── version.yaml
 *   ├── actions.graphql
 *   ├── actions.yaml
 *   ├── allow_list.yaml
 *   ├── api_limits.yaml
 *   ├── cron_triggers.yaml
 *   ├── graphql_schema_introspection.yaml
 *   ├── inherited_roles.yaml
 *   ├── network.yaml
 *   ├── offsite_query_collections.yaml
 *   ├── query_collections.yaml
 *   ├── remote_schemas.yaml
 *   ├── rest_endpoints.yaml
 *   └── databases/
 *       ├── databases.yaml
 *       └── default/
 *           └── tables/
 *               ├── tables.yaml
 *               ├── public_organizations.yaml
 *               ├── public_org_members.yaml
 *               └── ...
 */

const fs = require('fs');
const path = require('path');

const metadataDir = path.resolve(__dirname, '..', 'nhost', 'metadata');
const jsonFile = path.join(metadataDir, 'metadata.json');

// Read the monolithic JSON
const metadata = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));

// Helper: convert JS object to YAML (simple, no dependencies)
function toYaml(obj, indent = 0) {
  if (obj === null || obj === undefined) return 'null';
  if (typeof obj === 'boolean') return obj ? 'true' : 'false';
  if (typeof obj === 'number') return String(obj);
  if (typeof obj === 'string') {
    // Check if it needs quoting
    if (
      obj === '' ||
      obj === 'true' || obj === 'false' ||
      obj === 'null' ||
      obj.includes(':') || obj.includes('#') || obj.includes('{') || obj.includes('}') ||
      obj.includes('[') || obj.includes(']') || obj.includes(',') ||
      obj.includes('*') || obj.includes('&') || obj.includes('!') ||
      obj.includes('|') || obj.includes('>') || obj.includes("'") ||
      obj.includes('"') || obj.includes('%') || obj.includes('@') ||
      obj.includes('`') || obj.includes('\n') ||
      obj.startsWith(' ') || obj.endsWith(' ') ||
      obj.startsWith('-') || obj.startsWith('?') ||
      /^\d/.test(obj)
    ) {
      return JSON.stringify(obj);
    }
    return obj;
  }

  const pad = '  '.repeat(indent);

  if (Array.isArray(obj)) {
    if (obj.length === 0) return '[]';
    let out = '';
    for (const item of obj) {
      if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
        const keys = Object.keys(item);
        const firstKey = keys[0];
        out += `${pad}- ${firstKey}: ${toYaml(item[firstKey], indent + 2)}\n`;
        for (let k = 1; k < keys.length; k++) {
          out += `${pad}  ${keys[k]}: ${toYaml(item[keys[k]], indent + 2)}\n`;
        }
      } else {
        out += `${pad}- ${toYaml(item, indent + 1)}\n`;
      }
    }
    return '\n' + out.trimEnd();
  }

  if (typeof obj === 'object') {
    const keys = Object.keys(obj);
    if (keys.length === 0) return '{}';
    let out = '';
    for (const key of keys) {
      const val = obj[key];
      const yamlVal = toYaml(val, indent + 1);
      if (yamlVal.startsWith('\n')) {
        out += `${pad}${key}:${yamlVal}\n`;
      } else {
        out += `${pad}${key}: ${yamlVal}\n`;
      }
    }
    if (indent === 0) return out.trimEnd();
    return '\n' + out.trimEnd();
  }

  return String(obj);
}

// ---- Create directory structure ----

const dbDir = path.join(metadataDir, 'databases');
const defaultDir = path.join(dbDir, 'default');
const tablesDir = path.join(defaultDir, 'tables');

fs.mkdirSync(tablesDir, { recursive: true });

// ---- 1. version.yaml ----
fs.writeFileSync(path.join(metadataDir, 'version.yaml'), 'version: 3\n');

// ---- 2. databases.yaml ----
const source = metadata.sources[0];
const dbYaml = `- name: ${source.name}
  kind: ${source.kind}
  configuration:
    connection_info:
      database_url:
        from_env: HASURA_GRAPHQL_DATABASE_URL
      isolation_level: read-committed
      use_prepared_statements: false
  tables: "!include default/tables/tables.yaml"
`;
fs.writeFileSync(path.join(dbDir, 'databases.yaml'), dbYaml);

// ---- 3. Individual table YAML files ----
const tables = source.tables || [];
const tablesIndex = [];

for (const table of tables) {
  const schema = table.table.schema;
  const name = table.table.name;
  const filename = `${schema}_${name}.yaml`;
  tablesIndex.push(`"!include ${filename}"`);

  // Build clean table object
  const tableObj = { table: { schema, name } };

  // Copy over all properties except 'table' itself
  for (const key of Object.keys(table)) {
    if (key !== 'table') {
      tableObj[key] = table[key];
    }
  }

  const yaml = toYaml(tableObj);
  fs.writeFileSync(path.join(tablesDir, filename), yaml + '\n');
}

// tables.yaml - index file
const tablesYaml = tablesIndex.map(t => `- ${t}`).join('\n') + '\n';
fs.writeFileSync(path.join(tablesDir, 'tables.yaml'), tablesYaml);

// ---- 4. actions.yaml ----
const actions = metadata.actions || [];
const customTypes = metadata.custom_types || {};

if (actions.length > 0) {
  const actionsObj = {
    actions,
    custom_types: customTypes
  };
  fs.writeFileSync(path.join(metadataDir, 'actions.yaml'), toYaml(actionsObj) + '\n');
} else {
  fs.writeFileSync(path.join(metadataDir, 'actions.yaml'), 'actions: []\ncustom_types: {}\n');
}

// ---- 5. actions.graphql ----
// Generate GraphQL schema from action definitions
let graphql = '';
for (const action of actions) {
  const argsList = action.definition?.arguments?.map(a => `${a.name}: ${a.type}`).join(', ') || '';
  const outputType = action.definition?.output_type || 'JSON';
  const kind = action.definition?.kind === 'synchronous' ? 'mutation' : 'mutation';
  graphql += `type Mutation {\n  ${action.name}(${argsList}): ${outputType}\n}\n\n`;
}
// Add custom types
if (customTypes.input_objects) {
  for (const input of customTypes.input_objects) {
    graphql += `input ${input.name} {\n`;
    for (const field of input.fields || []) {
      graphql += `  ${field.name}: ${field.type}\n`;
    }
    graphql += `}\n\n`;
  }
}
if (customTypes.objects) {
  for (const obj of customTypes.objects) {
    graphql += `type ${obj.name} {\n`;
    for (const field of obj.fields || []) {
      graphql += `  ${field.name}: ${field.type}\n`;
    }
    graphql += `}\n\n`;
  }
}

fs.writeFileSync(path.join(metadataDir, 'actions.graphql'), graphql);

// ---- 6. cron_triggers.yaml ----
const cronTriggers = metadata.cron_triggers || [];
if (cronTriggers.length > 0) {
  fs.writeFileSync(path.join(metadataDir, 'cron_triggers.yaml'), toYaml(cronTriggers) + '\n');
} else {
  fs.writeFileSync(path.join(metadataDir, 'cron_triggers.yaml'), '[]\n');
}

// ---- 7. Empty stub files that Hasura CLI expects ----
const stubs = [
  'allow_list.yaml',
  'api_limits.yaml',
  'graphql_schema_introspection.yaml',
  'inherited_roles.yaml',
  'network.yaml',
  'query_collections.yaml',
  'remote_schemas.yaml',
  'rest_endpoints.yaml',
];

for (const stub of stubs) {
  fs.writeFileSync(path.join(metadataDir, stub), '[]\n');
}

// ---- 8. Remove the old metadata.json (no longer needed) ----
fs.unlinkSync(jsonFile);

console.log('✅ Converted metadata.json → Hasura CLI v2 directory format');
console.log(`   Created ${tables.length} table YAML files`);
console.log(`   Created ${actions.length} action definitions`);
console.log(`   Created ${cronTriggers.length} cron trigger definitions`);
console.log(`   Created ${stubs.length} stub files`);
