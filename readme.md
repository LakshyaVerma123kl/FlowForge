# AI Agent Workflow Builder

A mini **n8n** purpose-built for chaining AI agent steps, with multi-org isolation, role-based permissions, live execution monitoring, and approval gates.

Built with **nhost + Hasura + PostgreSQL + GraphQL + Next.js**.

![Status](https://img.shields.io/badge/status-working-brightgreen)

---

## Quick Start

### Prerequisites

- **Node.js** ≥ 18
- **Docker** & Docker Compose
- (Optional) Groq API key for real LLM calls — works without it using stub mode

### 1. Clone & Install

```bash
git clone <repo-url>
cd ai-workflow-builder
npm install
cd web && npm install && cd ..
```

### 2. Environment Setup

```bash
cp .env.example .env
# Edit .env if you have a Groq API key:
# GROQ_API_KEY=gsk_your_key_here
```

### 3. Start the Database & Hasura

```bash
docker-compose up -d
# Wait ~15 seconds for Postgres and Hasura to start
```

### 4. Apply Hasura Metadata

```bash
npx tsx scripts/setup-hasura.ts
```

This automatically:
- Tracks all tables and creates relationships
- Configures both permission layers (org-scoping + step-level gating)
- Registers Hasura Actions (triggerWorkflowRun, approveStep, webhookTrigger)
- Sets up the cron trigger for scheduled workflows

### 5. Start the Functions Server

```bash
npx tsx functions/server.ts
# Runs on http://localhost:3001
```

### 6. Start the Frontend

```bash
cd web
npm run dev
# Runs on http://localhost:3000
```

### 7. Open the App

Visit **http://localhost:3000** and select a demo user to log in.

---

## Architecture

```
Next.js Frontend ─── GraphQL ──→ Hasura Engine ──→ PostgreSQL
                                      │
                                      ├── Actions ──→ Functions Server
                                      │                    │
                                      │                    ├── triggerWorkflowRun
                                      │                    ├── approveStep
                                      │                    ├── webhookTrigger
                                      │                    └── scheduledTrigger
                                      │
                                      ├── Subscriptions (WebSocket)
                                      └── Event/Cron Triggers
```

## Demo Users

| User  | Organization   | Role   | Can Do                                    |
|-------|---------------|--------|-------------------------------------------|
| Alice | Acme AI Labs  | Owner  | Full control, manage members, all steps   |
| Bob   | Acme AI Labs  | Editor | Create/edit workflows, trigger runs       |
| Carol | Acme AI Labs  | Viewer | Read-only, cannot trigger                 |
| Dave  | Nova Research | Owner  | Full control (separate org)               |
| Eve   | Nova Research | Editor | Create/edit in Nova Research only          |

## Step Types

| Type               | Icon | Description                        | Restrictions       |
|-------------------|------|------------------------------------|---------------------|
| `llm_call`        | 🤖   | Calls Groq LLM API               | —                   |
| `http_request`    | 🌐   | Generic external API call          | —                   |
| `db_write`        | 💾   | Saves result to database           | Owner only to add   |
| `notify`          | 🔔   | Sends alert/notification           | Owner only to add   |
| `conditional_branch` | 🔀 | If/else based on previous output | —                   |
| `approval_gate`   | ✅   | Pauses run until approved          | Owner/Editor approve |

## Trigger Types

| Type            | Description                                 |
|-----------------|---------------------------------------------|
| `manual`        | User clicks Run button                      |
| `webhook`       | External system calls inbound endpoint       |
| `scheduled`     | Cron-based via Hasura cron trigger           |
| `database_event`| Row change in watched table (Event Trigger)  |

## Permission Model

### Layer 1 — Org + Role Scoping (Hasura Permissions)

Every permission rule scopes through `org_members` so an editor in Org A **cannot** see or touch Org B's data, even with the same role. Implemented via Hasura's row-level permission system.

### Layer 2 — Step-Level Gating (Action Handlers)

Enforced in the Action handler code, not just database permissions:
- Only **owners** can add `db_write`, `notify` steps, or `webhook` triggers
- Approval gates check the approver's role **in the handler** before resuming
- This is a mid-execution decision that can't be a simple row permission

## LLM API

Uses **Groq** (free tier). If no `GROQ_API_KEY` is set, the system runs in **stub mode** with a simulated response and artificial delay. Set your key in `.env` for real LLM calls.

---

## Project Structure

```
├── docker-compose.yml          # Postgres + Hasura
├── functions/                  # Serverless Action handlers
│   ├── server.ts              # Express server
│   ├── triggerWorkflowRun.ts  # Workflow execution engine
│   ├── approveStep.ts         # Approval gate handler
│   ├── webhookTrigger.ts      # Webhook trigger
│   ├── scheduledTrigger.ts    # Cron trigger handler
│   └── _utils/                # Shared utilities
├── nhost/
│   ├── migrations/            # SQL schema
│   ├── metadata/              # Hasura metadata
│   └── seeds/                 # Seed data
├── scripts/
│   └── setup-hasura.ts        # Metadata setup script
├── web/                       # Next.js frontend
│   └── src/
│       ├── app/               # Pages (App Router)
│       ├── lib/               # Auth, GraphQL, queries
│       └── ...
└── README.md
```