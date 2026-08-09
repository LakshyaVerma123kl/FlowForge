# FlowForge AI

Workflow automation tool for chaining AI agent steps. Supports multi-org isolation, role-based access, live execution monitoring, and approval gates.

Stack: **Nhost + Hasura + PostgreSQL + GraphQL + Next.js**

---

## Setup

### Requirements

- Node.js 18+
- Docker & Docker Compose
- Groq API key (optional — works without it in stub mode)

### Install

```bash
git clone <repo-url>
cd FlowForge
npm install
cd web && npm install && cd ..
```

### Environment

```bash
cp .env.example .env
# optionally set GROQ_API_KEY for real LLM responses
```

### Run

```bash
docker-compose up -d
npx tsx scripts/setup-hasura.ts
npx tsx functions/server.ts  # port 3001
cd web && npm run dev        # port 3000
```

Open **http://localhost:3000** and pick a demo user.

---

## Demo Users

| User  | Org            | Role   | Access                              |
|-------|---------------|--------|-------------------------------------|
| Alice | Acme AI Labs  | Owner  | Full control, manage members        |
| Bob   | Acme AI Labs  | Editor | Create/edit workflows, trigger runs |
| Carol | Acme AI Labs  | Viewer | Read-only                           |
| Dave  | Nova Research | Owner  | Full control (separate org)         |
| Eve   | Nova Research | Editor | Create/edit in Nova only            |

## Step Types

| Type               | Description                    |
|-------------------|--------------------------------|
| `llm_call`        | Calls Groq LLM API            |
| `http_request`    | External API call              |
| `db_write`        | Save result (owner only)       |
| `notify`          | Send alert (owner only)        |
| `conditional_branch` | If/else on previous output |
| `approval_gate`   | Pause until approved           |

## Triggers

| Type            | Description                          |
|-----------------|--------------------------------------|
| `manual`        | User clicks Run                      |
| `webhook`       | Inbound HTTP from external system    |
| `scheduled`     | Cron via Hasura                      |
| `database_event`| Row change in watched table          |

## Permissions

**Layer 1 (Hasura row-level):** Every query filters through `org_members`, so Org A data is invisible to Org B users regardless of role.

**Layer 2 (Action handler code):** Step-level gating that can't be expressed as row filters — e.g., only owners can add `db_write` steps, and approval gates verify the approver's role at runtime before resuming execution.

## Project Layout

```
├── docker-compose.yml
├── functions/              # Action handlers
│   ├── triggerWorkflowRun.ts
│   ├── approveStep.ts
│   ├── webhookTrigger.ts
│   ├── scheduledTrigger.ts
│   └── _utils/
├── nhost/
│   ├── migrations/
│   ├── metadata/
│   └── seeds/
├── scripts/
│   └── setup-hasura.ts
└── web/                    # Next.js frontend
    └── src/
        ├── app/
        └── lib/
```