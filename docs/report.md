# ExpenseHub — Project Report

A reader-facing summary of what ExpenseHub is, how it is built, how its data is
modelled, and which cloud services it uses. For the deep cloud-design rationale
see [`architecture.md`](./architecture.md); for local setup see
[`../HANDOVER.md`](../HANDOVER.md) (partly stale) and [`../AGENTS.md`](../AGENTS.md)
(current commands).

> **One thing to get right up front:** this project runs on **Google Cloud
> Platform**, not AWS. The AWS services people usually ask about map onto GCP
> equivalents — S3 → Cloud Storage, EC2 → Compute Engine, RDS → Cloud SQL,
> ECR → Artifact Registry, CodeBuild → Cloud Build, IAM → Cloud IAM. Section 10
> has the full table. No AWS account or AWS service is used.

## 1. What it is

ExpenseHub is a multi-tenant SaaS expense tracker: several organizations sign in
to **one** deployed application and **one** database, and each organization's
financial data stays invisible to every other organization.

It was built as a Cloud Computing course project, so the interesting part is not
the CRUD — it is that the delivery chain (IaaS → PaaS → SaaS layers,
containerisation, managed storage, IAM, network isolation, configuration
management) is implemented end to end rather than described.

## 2. Problem and goals

| Goal | How it is met |
|---|---|
| Many organizations on one deployment | Shared database, shared schema; every expense row carries `organization_id` |
| Tenant data never leaks | Tenant identity comes only from the server-side Clerk session; all queries are scoped in one module |
| Non-trivial permissions | Clerk organization roles: admins see the whole organization, members see only their own expenses |
| Receipts, not just numbers | Image upload to private object storage, served through short-lived signed URLs |
| Deployable, not just runnable | Multi-stage Dockerfile, Docker Compose for local, Cloud Build + Artifact Registry + Ansible for the VM |
| Same code in every environment | Secrets injected at container start; no credentials baked into images |

## 3. Features

- **Landing / marketing page** with localized content (English, French).
- **Authentication** via Clerk: sign-up, sign-in, session handling.
- **Organizations** via Clerk: create or pick an organization on first login
  (`/onboarding/organization-selection`), invite members, manage the org profile.
- **Dashboard overview** (`/dashboard`): current-month total, expense count, top
  category, and a per-category breakdown — scoped to the caller's visibility.
- **Expenses** (`/dashboard/expenses`): add an expense (amount, category, date,
  optional description, optional receipt image), and view a list with receipt
  links; admins additionally get a delete button.
- **Role-aware UI and server logic**: the list itself explains whether you are
  seeing the organization's data or only your own.

## 4. Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, React Server Components, Server Actions), React 19 |
| Language | TypeScript 6, strict (`noUncheckedIndexedAccess`, `noUnusedLocals`, …) |
| Styling / UI | Tailwind CSS 4, shadcn/ui on Radix primitives, `lucide-react` |
| Auth & tenancy | Clerk (`@clerk/nextjs`) — users, sessions, organizations, roles |
| Database | PostgreSQL; local dev uses PGLite (in-process Postgres) |
| ORM / migrations | Drizzle ORM + Drizzle Kit |
| Validation | Zod 4 + T3 Env (`@t3-oss/env-nextjs`) for env schema |
| i18n | `next-intl` (`en`, `fr`; locale prefix `as-needed`) |
| Logging / errors | LogTape; Sentry (optional), Spotlight in dev |
| Object storage | Google Cloud Storage (`@google-cloud/storage`) |
| Tests | Vitest 4 (unit + browser), Storybook 10, Playwright (E2E), Checkly, Chromatic |
| Tooling | ESLint (antfu config), Knip, Lefthook, commitlint, semantic-release |
| Runtime / deploy | Docker multi-stage, Docker Compose, Cloud Build, Artifact Registry, Compute Engine, Ansible |

## 5. Architecture at a glance

```mermaid
flowchart TB
    browser["Browser<br/>(React 19 client components)"]

    subgraph app ["Next.js 16 server (container on Compute Engine VM)"]
        proxy["src/proxy.ts<br/>Clerk session + next-intl routing"]
        rsc["Server Components<br/>dashboard, expense list"]
        actions["Server Actions<br/>createExpenseAction, deleteExpenseAction"]
        tenant["ExpenseTenant.getExpenseTenant()<br/>org id · user id · role"]
        queries["ExpenseQueries.ts<br/>all tenant-scoped SQL"]
        storage["ReceiptStorage.ts<br/>upload + signed URLs"]
    end

    clerk["Clerk<br/>users · organizations · roles"]
    sql[("Cloud SQL for PostgreSQL<br/>expense table")]
    gcs[("Cloud Storage<br/>private receipts bucket")]

    browser -->|HTTPS| proxy
    proxy --> rsc
    browser -->|form POST| actions
    rsc --> tenant
    actions --> tenant
    tenant -->|"auth()"| clerk
    rsc --> queries
    actions --> queries
    actions --> storage
    rsc --> storage
    queries -->|pooled pg connection| sql
    storage -->|application default credentials| gcs
```

Three rules make the whole design work:

1. **One trusted identity source.** `getExpenseTenant()` is the only place that
   reads `organizationId`, `userId` and role — from Clerk's server-side `auth()`.
   Nothing user-supplied can change the tenant.
2. **One data-access module.** Every query on the `expense` table lives in
   `ExpenseQueries.ts` and is built from `visibleExpenses(tenant)`, so scoping
   cannot be forgotten at a new call site.
3. **Defence in depth.** Rows fetched by id are matched on `id AND
   organization_id`; storage paths are prefixed with the tenant; hidden UI
   buttons are never the only check.

## 6. Request flows

**Add an expense** (`ExpenseForm.tsx` → `ExpenseActions.ts` → `ExpenseQueries.ts`):

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as createExpenseAction
    participant T as getExpenseTenant
    participant S as saveReceipt
    participant Q as insertOrganizationExpense
    participant D as PostgreSQL
    B->>A: POST form data (amount, category, date, description, receipt)
    A->>A: Zod parse user fields only
    A->>T: resolve tenant
    T-->>A: organizationId, userId, role (from Clerk session)
    A->>S: saveReceipt(file, organizationId) — JPG/PNG/WebP, ≤10 MB
    S-->>A: "gs://bucket/receipts/<orgId>/<uuid>.jpg" or local path
    A->>Q: insert validated fields + receipt reference
    Q->>D: INSERT into expense (organisation from session)
    A->>A: revalidatePath('/dashboard/expenses')
    A-->>B: { status: 'success' } → form resets
```

**View expenses** (`ExpenseList.tsx`): server component asks
`getOrganizationExpenses()` for the rows the caller may see, then converts each
`gs://` reference into a 15-minute V4 signed URL before rendering the table.
Members get `WHERE organization_id = ? AND owner_id = ?`; admins get
`WHERE organization_id = ?` only.

**Delete an expense** (`deleteExpenseAction`): admin check and the
`id + organization_id` filter both happen inside the query module, so a member
posting the action directly is still refused.

## 7. Multi-tenancy and authorization model

- **Model:** shared database, shared schema. Tenancy is a column
  (`expense.organization_id`), not a database per customer — cheap and simple,
  at the cost of relying on application-level scoping (which is why the scoping
  lives in exactly one module and is covered by tests/review).
- **Tenant = Clerk organization.** Clerk stores membership; the app never
  invents its own org table.
- **Roles:** `org:admin` sees and may delete every expense in the organization;
  `org:member` sees and may only create their own. Role checks are server-side
  (`src/types/Auth.ts` defines `ORG_ROLE`).
- **IDOR protection:** every single-row operation filters on `id` *and*
  `organization_id`; storage lookups additionally refuse `gs://` paths outside
  `receipts/<ownOrg>/`.
- **Receipt privacy:** the bucket is private; the database stores a `gs://`
  reference, never a public URL; access is granted per render through a signed
  URL signed by the VM's service account.

## 8. Database schema

PostgreSQL, managed by Drizzle (`src/models/Schema.ts`), applied by
`drizzle-kit migrate` from `migrations/` (three migrations: `0000_init-db`,
`0001_add-expense-table`, `0002_uneven_famine`).

```mermaid
erDiagram
    ORGANIZATION ||--o{ EXPENSE : "organization_id (Clerk org)"
    USER ||--o{ EXPENSE : "owner_id (Clerk user)"

    EXPENSE {
        serial id PK
        text organization_id "NOT NULL, indexed"
        text owner_id "NOT NULL"
        numeric amount "precision 12, scale 2"
        text category "NOT NULL"
        text description "NULL"
        text receipt_url "NULL — gs:// or /uploads/…"
        timestamp date "NOT NULL"
        timestamp created_at "NOT NULL, default now()"
    }
```

`ORGANIZATION` and `USER` are **not** tables in this database — they live in
Clerk, and their ids are stored as plain text. That is a deliberate trade-off:
no user/org sync job, but no referential integrity on those columns either
(deleting a Clerk org leaves orphan rows, which nothing currently cleans up).

```sql
CREATE TABLE "expense" (
    "id"              serial PRIMARY KEY NOT NULL,
    "organization_id" text NOT NULL,
    "owner_id"        text NOT NULL,
    "amount"          numeric(12, 2) NOT NULL,
    "category"        text NOT NULL,
    "description"     text,
    "receipt_url"     text,
    "date"            timestamp NOT NULL,
    "created_at"      timestamp DEFAULT now() NOT NULL
);

CREATE INDEX "expense_organization_id_idx"
    ON "expense" USING btree ("organization_id");
```

Notes for anyone extending it:

- `amount` is `numeric(12,2)`, so it arrives from the driver as a **string**;
  aggregation and display code converts with `Number(...)`.
- Only `organization_id` is indexed. The member query also filters `owner_id`,
  and the summary query filters `date`; a composite index
  `(organization_id, owner_id, date)` would be the natural next step if data grows.
- `description` is nullable and normalized from `''` to `NULL` in Zod.
- `date` is a timestamp rather than a `date` column, so the monthly summary
  slices with `>= startOfMonth` and `< startOfNextMonth` in application code.
- **`todo` table is dead boilerplate:** it ships from the upstream
  `ixartz/SaaS-Boilerplate`, exists in migration `0000`, is defined in
  `Schema.ts`, and no code reads it. Drop it (with a new migration) if you want
  a clean schema.
- A schema change means: edit `Schema.ts` → `npm run db:generate` → commit the
  generated SQL + `migrations/meta/` → `npm run db:migrate`.

## 9. Configuration and secrets

Validated centrally in `src/libs/Env.ts`; an unregistered variable throws at
import, so the app fails fast instead of misbehaving.

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env` (committed — public by design) | Clerk browser SDK |
| `CLERK_SECRET_KEY` | `.env.local`, `.env.production.local`, CI secret | Clerk server SDK |
| `DATABASE_URL` | `.env` (local), container env (prod) | Postgres connection |
| `NEXT_PUBLIC_APP_URL` | `.env.production` | Absolute URLs |
| `GCS_BUCKET_NAME` | optional | Set → Cloud Storage; unset → `public/uploads/receipts/` |
| `NEXT_PUBLIC_LOGGING_LEVEL` | `.env` | LogTape level |
| Sentry / Better Stack / Checkly keys | `.env.production` | Optional observability |

In production Ansible writes these to `/opt/expensehub/app.env` with mode `0600`
and passes the file to the container; the image itself contains no secrets.

## 10. Services used, and their AWS equivalents

The project runs on GCP. The mapping below is for readers who know AWS:

| Purpose here | Service actually used (GCP) | AWS equivalent |
|---|---|---|
| Virtual machine running the container | **Compute Engine** `e2-micro`, Debian 12, `us-central1` | **EC2** (t4g.nano / t3.micro) |
| Virtual network + firewall | **VPC** + firewall rules (allow 80; SSH only via IAP) | **VPC** + **Security Groups** |
| SSH without opening port 22 | **Identity-Aware Proxy** TCP tunnel | **Systems Manager Session Manager** |
| Managed relational database | **Cloud SQL for PostgreSQL**, no public IP | **RDS for PostgreSQL** (private subnet) |
| Object storage for receipts | **Cloud Storage**, private bucket, V4 signed URLs | **S3** (private bucket + presigned URLs) |
| Container image registry | **Artifact Registry** | **ECR** |
| Image builds | **Cloud Build** (`deploy/cloudbuild.yaml`) | **CodeBuild** |
| Machine identity / permissions | **Cloud IAM** service account `expensehub-app`, least privilege, ADC — no key files | **IAM role** attached to the EC2 instance profile |
| Application logs | **Cloud Logging** (`roles/logging.logWriter`) | **CloudWatch Logs** |
| Budget alarms | **Cloud Billing budget alerts** | **AWS Budgets** |
| Secret handling on the VM | Ansible Vault → root-only env file | SSM Parameter Store / Secrets Manager |
| End-user identity (users, orgs, roles) | **Clerk** (third-party SaaS, not GCP) | Clerk / Cognito + custom org model |
| Error monitoring | **Sentry** (optional) | Sentry / CloudWatch + X-Ray |
| CDN / load balancer / WAF | **none** — single VM on port 80 | ALB + CloudFront + WAF (not implemented) |
| Autoscaling / HA | **none** — one VM, single-zone DB | ASG + Multi-AZ RDS (not implemented) |

Service-account roles granted (least privilege, receipts bucket scoped):

| Role | Scope | Why |
|---|---|---|
| `roles/storage.objectAdmin` | receipts bucket only | Upload and read receipts |
| `roles/iam.serviceAccountTokenCreator` | itself only | Sign receipt URLs |
| `roles/cloudsql.client` | project | Connect to Cloud SQL |
| `roles/artifactregistry.reader` | image repository | Pull the image |
| `roles/logging.logWriter` | project | Write logs |

## 11. Delivery pipeline

```mermaid
flowchart LR
    dev[Developer] -->|push / PR| gh[GitHub]
    gh --> ci["GitHub Actions<br/>commitlint · next typegen · lint · types<br/>knip · i18n · unit · Storybook · E2E · build"]
    ci -->|merge to main| main[main]
    main --> rel["semantic-release<br/>tag + changelog"]
    main -->|gcloud builds submit| cb[Cloud Build]
    cb --> ar[Artifact Registry<br/>app + migrator images]
    ans[Ansible playbook<br/>from Cloud Shell] -->|SSH via IAP| vm[Compute Engine VM]
    ar -->|docker pull| vm
    vm -->|run migrator once, then app| sql[(Cloud SQL)]
```

- **Locally:** `docker compose up --build` runs `db` (postgres:17-alpine) →
  `migrate` (Dockerfile target `migrator`) → `app` (target `runner` on :3000),
  with Compose's service-name DNS replacing legacy `--link`.
- **Image:** four stages — `dependencies` (`npm ci`), `migrator` (drizzle-kit
  migrate), `builder` (`next build`), `runner` (production deps + `.next` only).
  Only the Clerk **publishable** key is a build arg.
- **VM:** Ansible installs Docker, adds 2 GB swap (1 GB RAM VM), configures
  Artifact Registry auth from the instance service account, writes the secrets
  file, pulls both images, runs the migrator container to completion, starts the
  app on `80:3000`, then polls `http://localhost/` for a 200. Re-running is
  idempotent, so it doubles as the deploy command.

## 12. Testing and quality gates

| Gate | Command | Notes |
|---|---|---|
| Lint | `npm run lint` | ESLint antfu config, Tailwind + Playwright + Storybook plugins |
| Types | `npm run check:types` | `tsc --noEmit` |
| Dead code / deps | `npm run check:deps` | Knip; also fails on unused exports |
| Translations | `npm run check:i18n` | Compares `fr.json` against `en.json` |
| Unit | `npm test` | Vitest: `unit` (node) + `ui` (headless Chromium) projects |
| Components | `npm run storybook:test` | Storybook + Vitest browser |
| E2E | `npm run test:e2e` | Playwright on port 3008, needs a real `CLERK_SECRET_KEY` |
| Build | `npm run build-local` | In-memory PGLite; what CI uses |
| Pre-commit | Lefthook | lint (staged), types, knip; commitlint on the message |

Coverage is uploaded to Codecov; `checkly.config.ts` and Chromatic add
synthetic and visual checks when their tokens are configured.

## 13. Cost, limits, and what is deliberately missing

- **Cost:** the VM, bucket, registry and build minutes sit inside free tiers; the
  smallest Cloud SQL instance (~USD 8–10/month) does not. A budget alert fires
  at 50/90/100%.
- **No load balancer, CDN, WAF, autoscaling or Multi-AZ.** One VM, one zone, one
  database instance — fine for a course deployment, not for a real SLA.
- **No background jobs, exports, or audit log.** Summary aggregation runs per
  request in application code.
- **No editing of expenses.** Create + delete only; there is no `/expenses/[id]`
  route, so no update path exists yet (adding one must keep the
  `id AND organization_id` filter).
- **No org/user cleanup.** Clerk deletions leave `expense` rows behind, and
  nothing deletes receipt objects from the bucket.
- **`HANDOVER.md` is stale:** it points at an older repo URL and lists the
  receipt upload as an outstanding task although it is implemented.
- **Infrastructure provisioning is not fully in-repo.** `deploy/cloudbuild.yaml`
  and `deploy/ansible/` are here; the one-time GCP resource creation (project,
  VM, Cloud SQL, bucket, IAM bindings, firewall) was done with `gcloud`/console
  and is not scripted in this repository.

## 14. Where to read the code

| Question | File |
|---|---|
| How is tenancy resolved? | `src/features/expenses/ExpenseTenant.ts` |
| How are queries scoped? | `src/features/expenses/ExpenseQueries.ts` |
| How does an upload become a URL? | `src/features/expenses/ReceiptStorage.ts` |
| What does the server accept? | `src/features/expenses/ExpenseValidation.ts` |
| What are the tables? | `src/models/Schema.ts`, `migrations/*.sql` |
| Where do env vars come from? | `src/libs/Env.ts` |
| How is routing/auth gated? | `src/proxy.ts` (Next 16's renamed middleware) |
| What pages exist? | `src/app/[locale]/(auth)/dashboard/**` |
| How is it deployed? | `Dockerfile`, `docker-compose.yml`, `deploy/` |

## 15. Glossary

- **Tenant** — one Clerk organization; the unit of data isolation.
- **IDOR** — Insecure Direct Object Reference; reading another tenant's row by
  guessing its id. Prevented by filtering on organisation as well as id.
- **ADC** — Application Default Credentials; the VM's attached service account
  supplies GCP credentials with no key file.
- **PGLite** — Postgres compiled to WASM, served locally by `pglite-server` so
  no Docker or database install is needed for development.
- **Server Action** — Next.js function that runs on the server when a form is
  submitted; the app's only write path.
