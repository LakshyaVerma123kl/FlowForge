# Deployment Guide — AI Agent Workflow Builder

To fulfill the assignment requirement for a **Hosted URL of the deployed Next.js app**, follow these quick steps to deploy both the Backend and Frontend.

---

## Architecture Deployed

```
┌───────────────────────────┐         ┌───────────────────────────┐
│     Vercel (Frontend)     │ ──GQL──►│ Nhost Cloud / Hasura      │
│  (Next.js App in web/)    │         │ (Postgres + GraphQL + Fn) │
└───────────────────────────┘         └───────────────────────────┘
```

---

## Step 1: Deploy Backend (Nhost Cloud / Railway / Render)

### Option A: Nhost Cloud (Recommended - Free Tier)

1. Go to **[nhost.io](https://nhost.io)** and log in.
2. Click **New Project** → Select a region.
3. Once created, copy:
   - **GraphQL Endpoint**: `https://<subdomain>.nhost.run/v1/graphql`
   - **Admin Secret**: Found under Settings → Hasura Admin Secret.
4. Apply Database Migrations & Hasura Metadata:
   - Run the SQL migration (`nhost/migrations/default/001_initial_schema/up.sql`) in Nhost SQL Editor.
   - Run the seed file (`nhost/seeds/default/001_seed.sql`).
   - Run the Hasura setup script locally pointing to your cloud Hasura:
     ```bash
     HASURA_GRAPHQL_ENDPOINT="https://<subdomain>.nhost.run/v1/graphql" HASURA_GRAPHQL_ADMIN_SECRET="<your-secret>" npx tsx scripts/setup-hasura.ts
     ```
5. Deploy Functions (`functions/`):
   - Link your GitHub repo to Nhost Cloud, or run `npx nhost deploy`.

---

## Step 2: Deploy Frontend on Vercel

1. Go to **[Vercel](https://vercel.com/new)**.
2. Import your GitHub repository.
3. Configure the project:
   - **Root Directory**: Select `web`
   - **Framework Preset**: Next.js
4. Add **Environment Variables**:
   ```env
   NEXT_PUBLIC_NHOST_SUBDOMAIN=<your-nhost-subdomain>
   NEXT_PUBLIC_NHOST_REGION=<your-nhost-region>
   NEXT_PUBLIC_GRAPHQL_ENDPOINT=https://<your-nhost-subdomain>.nhost.run/v1/graphql
   NEXT_PUBLIC_GRAPHQL_WS_ENDPOINT=wss://<your-nhost-subdomain>.nhost.run/v1/graphql
   NEXT_PUBLIC_FUNCTIONS_URL=https://<your-nhost-subdomain>.nhost.run/v1/functions
   ```
5. Click **Deploy**. Vercel will build and assign a production URL (e.g., `https://ai-workflow-builder.vercel.app`).

---

## Local Verification / Alternative Testing

If you are presenting locally or creating the demo video, you can expose your local server with **ngrok** / **localtunnel** instantly:

```bash
# Expose local Next.js app to internet
npx localtunnel --port 3000
```

This gives you a live public URL to submit while running local containers!
