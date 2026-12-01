# AGENTS.md

Multi-tenant expense tracker (Next.js 16 App Router, Clerk orgs, Drizzle + Postgres,
next-intl). Forked from `ixartz/SaaS-Boilerplate`, so its skill file
`skills/saas-builder/SKILL.md` still describes inherited conventions.

## Commands

Node **24** is required (`engines`). Configs are the source of truth, not `HANDOVER.md`.

- `npm run dev` — starts PGLite (serving `DATABASE_URL`) + `next dev` + Sentry Spotlight via `run-p`. No separate DB needed. If `run-p` misbehaves, run the two halves manually: `npm run db-server:file` and `npm run dev:next`.
- `npm run build` — `db:migrate` then `next build`; it **needs a reachable Postgres** at `DATABASE_URL`. Use `npm run build-local` (in-memory PGLite) when you only want to verify the build — that is what CI runs.
- `npm test` — Vitest, two projects: `unit` (node, `src/**/*.test.ts`) and `ui` (headless Chromium via Playwright, `*.test.tsx` + `src/hooks/**`). The `ui` project needs a one-time `npx playwright install chromium`; without that browser, run `npx vitest run --project unit`, which is the gate used in this project.
- Single test: `npx vitest run src/utils/Helpers.test.ts` or `npx vitest run -t "name"`.
- `npm run test:e2e` — Playwright boots its own server on port **3008** and needs a real `CLERK_SECRET_KEY`.
- `npm run storybook` / `npm run storybook:test`.
- Pre-commit (lefthook) runs `lint` (on staged files, `--fix`), `check:types`, `check:deps` (knip). Also available: `check:i18n`, `check:deps`, `build-stats`.
- After editing `src/models/Schema.ts`: `npm run db:generate`, then `npm run db:migrate`, and commit the generated `migrations/*.sql` + `migrations/meta/`.

## Tenant isolation (highest-risk area — read before touching expenses)

- `src/features/expenses/ExpenseTenant.ts` is the **only** source of `organizationId`, `ownerId`, and role: it reads Clerk `auth()` on the server. Never accept an org or owner id from form data, props, or URL params.
- Every `expense` query belongs in `ExpenseQueries.ts` and must be scoped by `visibleExpenses(tenant)` (org-scoped; members also filtered to `ownerId`). Queries written elsewhere are silently cross-tenant.
- Any row-by-id read/update/delete must filter **id and `organizationId` together**, plus an explicit admin check where the UI implies admin-only.
- Server actions (`ExpenseActions.ts`) validate only user-supplied fields with Zod (`ExpenseValidation.ts`), then delegate scoping to the queries.

## Environment

- `.env` is committed and holds only the public Clerk publishable key. `CLERK_SECRET_KEY` lives in `.env.local` / `.env.production.local` (gitignored).
- Every new env var must be added to `src/libs/Env.ts` (schema **and** `runtimeEnv`); T3 Env throws at import otherwise.
- `S3_BUCKET_NAME` set → receipts uploaded to a private S3 bucket as `receipts/<orgId>/<uuid>.<ext>`; `s3://` refs resolved to 15-minute presigned GET URLs. Unset → local disk under `public/uploads/receipts/` in development only; production fails closed. `AWS_REGION` and `S3_ENDPOINT` are optional (SDK default chain / local emulator). Credentials come from the AWS credential chain — EC2 instance role in production, developer AWS login locally — never from a key file. Legacy `gs://` refs resolve to `null`.
- `/api/health` probes the DB (`select 1`): 200 `{status:'ok',database:'up',...}` or 503 `{status:'degraded',database:'down',...}`. Use it for post-deploy checks; the Ansible playbook already polls it.
- `docker compose up --build` requires `.env.local` to exist (`env_file`), or Compose aborts.

## Structure

- `src/app/[locale]/…` — routes; authenticated pages under `(auth)/dashboard/<feature>/`. Request middleware is `src/proxy.ts` (Next 16 renamed `middleware.ts`).
- `src/features/<feature>/` — tenant helper, queries, actions, validation, components together. `src/models/Schema.ts` — Drizzle tables. `src/libs/DB.ts` — pooled connection.
- `src/locales/en.json` + `fr.json` — all user-visible copy must exist in **both**; `check:i18n` compares against `en`.

## Infrastructure

- `infra/` — Terraform (single root, `ap-south-1` default): VPC, RDS, S3, ECR, EC2, IAM, KMS, CloudWatch, Budgets. Provisioning only; nothing applied yet.
- `buildspec.yml` — CodeBuild: builds and pushes two `linux/arm64` images (app + migrator) to ECR.
- `deploy/ansible/` — EC2 configuration and deploy: ECR login, migrations, app container with `awslogs`, `/api/health` poll.
- `deploy/gcp/` — legacy GCP build/deploy artifacts; `docs/architecture.md` is the previous target, kept as history.
- `docs/aws/` — index and Phase 0 documents for the GCP-to-AWS migration.

## Conventions and traps

- React Compiler is on for production builds: do not add `useMemo`/`useCallback`.
- Commit messages are Conventional Commits (commitlint via lefthook) and drive semantic-release on `main`.
- `knip` fails on unused exports/dependencies, so don't leave speculative exports behind.
- `docs/architecture.md` is the previous GCP design, kept as historical reference; `docs/aws/README.md` indexes the AWS migration docs. `HANDOVER.md` is onboarding material, not the source of truth for config.
