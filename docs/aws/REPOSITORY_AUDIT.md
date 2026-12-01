# ExpenseHub — Repository Audit (Phase 0)

| Field | Value |
|---|---|
| Document | Repository audit — static analysis of the ExpenseHub codebase |
| Scope | `/home/yash/dev/os/expensehub`, branch `main`, commit `9b77168` |
| Status | Phase 0 deliverable — audit only, no code changed |
| Last verified | 2026-12-01 |
| Code baseline | `9b77168` — "Merge pull request #9 … feat/compose-ansible", 200 commits |
| Method | Static analysis: file reads, `git` history inspection, `grep`, line counts |
| Runtime verification | **None.** `node_modules` is absent; the application was never installed, built or started |

Related Phase 0 documents: [CURRENT_ARCHITECTURE.md](./CURRENT_ARCHITECTURE.md) (present GCP topology), [AWS_MIGRATION_PLAN.md](./AWS_MIGRATION_PLAN.md) (phased migration), [AWS_SERVICE_MAPPING.md](./AWS_SERVICE_MAPPING.md) (service-by-service equivalents), [IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md) (schedule and gates). Project context: [../architecture.md](../architecture.md), [../report.md](../report.md).

---

## 1. Purpose and method

This document records what the repository actually contains at `9b77168`, so that the AWS migration that follows is grounded in observed code rather than in assumptions or in the project's own documentation. It answers three questions:

1. Which features exist, and how strong is the evidence for each?
2. Which parts of the codebase are coupled to Google Cloud and must be rewritten?
3. Which defects must be fixed before a public deployment is defensible?

### What was verified

- Every file listed in this document was read from the working tree at `9b77168`.
- Dependency versions come from `package.json`; the dependency tree itself was not resolved.
- Commit history was inspected with `git log` and `git log -S` for secret and configuration claims.
- Environment versions were read from the local machine's tooling.

### What was NOT verified

| Not done | Consequence |
|---|---|
| `npm install` / `npm ci` | The lockfile was not resolved; no dependency-conflict or audit result exists |
| `npm run build` / `npm run dev` | No proof the app compiles or boots under Next.js 16 |
| `npm test` / `npm run test:e2e` | Test pass status is unknown; only test *existence* is asserted |
| `docker build` / `docker compose up` | Both Docker artifacts are reviewed as text, not as working images |
| Any AWS API call | No resource created, modified or deleted; no account state asserted |
| Live GCP environment | The deployed instance was not inspected; GCP claims come from repo files only |

**Confidence implication.** Every "Implemented" status in §6 means *the code path exists and reads correctly*. It does not mean *the behaviour was observed*. Statements that depend on execution are marked as such, and §12 lists what Phase 1 must prove by running the system.

---

## 2. Environment verified

| Tool | Version | Note |
|---|---|---|
| Node.js | 24.18.0 | Satisfies `engines.node >= 24` |
| npm | 11.16.0 | Lockfile present (`package-lock.json`) |
| Docker | 29.10.0 | Engine available; no image built during this audit |
| Docker Compose | v5.8.0 | Used only for the local stack definition review |
| AWS CLI | 2.43.0 | Authenticated via `aws login` — temporary credentials, no keys on disk |
| AWS default region | `ap-southeast-2` (Sydney) | Not the recommended deployment region; see the migration plan |

### Process risk: full-account identity

The authenticated AWS principal is an **assumed role with full account access**, obtained through `aws login` (short-lived credentials). This is acceptable for read-only inspection and unacceptable for the migration phases that follow, for three reasons:

1. **Blast radius.** A mistyped command can delete or reconfigure any resource in the account, including resources unrelated to this project.
2. **No guardrail.** There is no permission boundary, SCP or service-control layer that would reject a destructive call.
3. **No attribution.** Every action is performed by the same identity, so an audit trail cannot distinguish intentional changes from accidents.

**Operating rule (binding for Phases 1–9).** The migration runs autonomously under the owner's standing permission, with three hard limits:

1. **Namespace.** Only resources named `expensehub-*` (plus their Terraform state and tags) may be created or modified. Nothing else in the account is touched.
2. **Cost ledger.** Every billable creation is recorded with an estimated monthly cost before it runs, so the running total is always visible.
3. **Destructive actions pause.** `delete`, `terminate`, `destroy`, and any replacement of a live resource are announced and confirmed before execution. Everything else — including `terraform apply` of a reviewed plan — proceeds.

Read-only calls (`describe`, `list`, `get`) need nothing. Terraform stays plan-first as an engineering discipline: the plan is captured as evidence, which makes an unexpected diff visible, not gated. No credential material, account identifier, access key or secret is reproduced in any document; the account id is intentionally omitted throughout.

---

## 3. Repository inventory

167 tracked files, 12 MB including `.git`, single branch `main`, 200 commits. TypeScript/TSX totals **3,202 lines under `src/`** (3,823 including tests and configuration).

| Path | Files | Purpose |
|---|---:|---|
| `src/app` | 15 | App Router routes: marketing, auth, onboarding, dashboard, plus `robots.ts`, `sitemap.ts`, `global-error.tsx` |
| `src/features` | 20 | Feature modules. `expenses/` (7 files) is the application core; `dashboard/` (6) and `landing/` (7) are UI |
| `src/components` | 13 | Shared components; `ui/` holds 7 shadcn/ui primitives |
| `src/templates` | 7 | Landing-page sections: Hero, Features, FAQ, CTA, Footer, Navbar, Logo |
| `src/libs` | 6 | Infrastructure adapters: `DB.ts`, `Env.ts`, `Logger.ts`, `I18n.ts`, `I18nRouting.ts`, `I18nNavigation.ts` |
| `src/utils` | 4 | `AppConfig.ts`, `DBConnection.ts`, `Helpers.ts` (+ test) |
| `src/types` | 4 | `Auth.ts` (role constants), `Enum.ts`, `I18n.ts`, `globals.d.ts` |
| `src/hooks` | 2 | `UseMenu.ts` (+ test) |
| `src/locales` | 2 | `en.json`, `fr.json` — 101 leaf keys each |
| `src/models` | 1 | `Schema.ts` — the single Drizzle schema file (2 tables) |
| `src/styles` | 1 | `global.css` (Tailwind v4) |
| `src/` root | 3 | `proxy.ts` (Next 16 middleware), `instrumentation.ts`, `instrumentation-client.ts` |
| `migrations` | 7 | 3 SQL migrations + 4 Drizzle meta files |
| `tests` | 4 | 3 Playwright specs + `integration/.gitkeep` |
| `deploy` | 8 | `cloudbuild.yaml` + 7 Ansible files |
| `.github` | 6 | `CI.yml`, `release.yml`, `checkly.yml`, composite action, dependabot, funding |
| `docs` | 3 | `architecture.md`, `screenshots/dashboard.png`, `.gitkeep` |
| `public` | 29 | Favicons plus 25 boilerplate marketing images (upstream assets, not product screenshots) |
| `skills` | 1 | `saas-builder/SKILL.md` — an agent instruction file, not application code |
| `.storybook` | 4 | Storybook configuration |
| `.vscode` | 4 | Editor settings |
| root files | 23 | `package.json`, `package-lock.json`, `Dockerfile`, `docker-compose.yml`, `drizzle.config.ts`, `next.config.ts`, `tsconfig.json`, `vitest.config.ts`, `playwright.config.ts`, `eslint.config.mjs`, `knip.config.ts`, `lefthook.yml`, `commitlint.config.ts`, `checkly.config.ts`, `codecov.yml`, `components.json`, `LICENSE`, `README.md`, `HANDOVER.md`, `.env`, `.env.production`, `.gitignore`, `.dockerignore` |

The layout is a layered feature architecture: routes under `src/app` stay thin and delegate to `src/features/expenses`, which owns tenancy, validation, queries, server actions and storage. `src/libs` holds process-wide singletons; `src/models` holds the schema only. This separation is what makes the migration tractable — see §7.

---

## 4. Dependency posture

**Runtime: 25 packages.** Framework and UI (Next 16.2.9, React 19.2.7, Tailwind 4.3.1, Radix primitives, `lucide-react`, `class-variance-authority`), auth (Clerk 7.5.2 with `@clerk/localizations` and `@clerk/ui`), data (Drizzle 0.45.2 + `pg` 8.21.0), validation (Zod 4.4.3), config (`@t3-oss/env-nextjs` 0.13.11), i18n (next-intl 4.13.0), logging (LogTape 2.1.5), errors (Sentry 10.58.0).

**Provider coupling.** `@google-cloud/storage` 8.2.0 is the **only** provider-specific runtime dependency in the entire `dependencies` block. Everything else is portable. Its sole import site is `src/features/expenses/ReceiptStorage.ts`, a 140-line module with two exported functions. This is the single largest determinant of migration cost: replacing that one file removes GCP from the runtime entirely.

**Dev: 45 packages.** Test (Vitest 4.1.9 with unit and browser projects, Playwright 1.61.0, Storybook 10.4.6, `@chromatic-com/playwright`, Checkly 8.8.0), quality (ESLint 10.5.0 with `@antfu/eslint-config` 9.0.0, Knip 6.17.1, `@lingual/i18n-check`), workflow (lefthook 2.1.9, commitlint 21.x, semantic-release 25.0.5), tooling (drizzle-kit, `@electric-sql/pglite` + `pglite-socket` for an in-process Postgres, `@next/bundle-analyzer`, `@spotlightjs/spotlight`).

**Notable choices.**

- **Drizzle + `pg` over Prisma.** SQL-shaped, no engine binary, migrations are plain `.sql` — friendly to a container-based migrator stage.
- **T3 Env.** `src/libs/Env.ts` validates every variable with Zod at boot and fails fast. Strong practice, with one maintenance cost: each key must be listed twice (schema and `runtimeEnv`), which is easy to desynchronise.
- **next-intl.** Locale-segment routing (`/[locale]/…`) with 101 keys per locale and a CI check (`check:i18n`) that fails on drift.
- **LogTape.** Structured JSON logging with an optional Better Stack HTTP sink, enabled only when both token and host are present.
- **Sentry.** Wired through `src/instrumentation.ts` and `src/instrumentation-client.ts`; see finding S-04 for the privacy configuration.
- **Clerk.** Auth *and* the tenant model. Organizations supply `orgId` and `orgRole`; there is no local user or organization table.

**Tooling chain.** `eslint.config.mjs` extends antfu with React, Next.js, TypeScript, Playwright, Storybook and Tailwind plugins. `lefthook.yml` gates commits with commitlint, ESLint autofix on staged files, `tsc --noEmit` and Knip. `knip.config.ts` sets `treatConfigHintsAsErrors: true`, so an unused file or export fails the build rather than accumulating. Releases are semantic-release on `main`. Browser tests are Playwright with a `pglite-server`-backed web server on port 3008.

---

## 5. Feature status matrix

Status vocabulary is restricted to **Implemented** (code path exists and reads correctly), **Partial** (path exists but is incomplete, conditional, or has a known defect) and **Missing** (no code path). "Implemented" never implies "observed running".

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Registration and login | Implemented | `src/app/[locale]/(auth)/(center)/sign-in/[[...sign-in]]/page.tsx`, `sign-up/…`, `src/proxy.ts` | Clerk hosted components; `isProtectedRoute` covers `/dashboard` and `/onboarding` |
| Organization create / select | Implemented | `(auth)/onboarding/organization-selection/page.tsx`, `proxy.ts` | `OrganizationList` with `hidePersonal`; middleware redirects signed-in users without `orgId` |
| Organization and user profile | Implemented | `dashboard/organization-profile/[[...organization-profile]]/page.tsx`, `user-profile/[[...user-profile]]/page.tsx` | Clerk `<OrganizationProfile>` / `<UserProfile>`; no custom fields |
| Expense create | Implemented | `ExpenseForm.tsx`, `ExpenseActions.ts`, `ExpenseQueries.ts`, `ExpenseValidation.ts` | Server Action; `organizationId`/`ownerId` injected server-side, never from the form |
| Expense list | Implemented | `ExpenseList.tsx`, `getOrganizationExpenses()` | Newest first by `date`, `id`; no paging |
| Expense delete | Implemented | `deleteExpenseAction`, `deleteOrganizationExpense(id)` | Admin-only; matched on `id` **and** `organizationId` |
| Admin vs member scoping | Implemented | `visibleExpenses()` in `ExpenseQueries.ts` | Admin: org filter only. Member: org **and** `ownerId`. Single filter builder used by list and summary |
| Monthly summary | Implemented | `getOrganizationExpenseSummary()`, `dashboard/page.tsx` | Current calendar month; total, count, top category, per-category breakdown |
| Receipt upload (S3/GCS path) | Partial | `ReceiptStorage.ts` `saveReceipt()` | GCS branch exists but no bucket is configured anywhere; in production the unset branch writes to `public/uploads` (S-02) |
| Receipt privacy (signed URLs) | Partial | `resolveReceiptUrl()` | V4 signed GET, 15-minute expiry, tenant-prefix check; but non-`gs://` values are returned unchanged, so local-disk receipts are public |
| i18n (en / fr) | Implemented | `src/locales/en.json`, `fr.json`, `src/libs/I18nRouting.ts`, `check:i18n` | 101 keys each; `LocaleSwitcher` component; CI enforces key parity |
| Clerk localization | Implemented | `src/utils/AppConfig.ts` (`enUS`, `frFR`), `(auth)/layout.tsx` | `ClerkProvider localization={clerkLocale}`; covered by `I18n.e2e.ts` |
| Landing page | Implemented | `(marketing)/page.tsx` + `src/templates/*` | Hero, Features, FAQ, CTA, Footer, Navbar |
| Docker image | Implemented | `Dockerfile` | Four stages: `dependencies` → `migrator` → `builder` → `runner`; `node:24-bookworm-slim`; non-final image never built in this audit |
| Compose stack | Implemented | `docker-compose.yml` | `db` (postgres:17-alpine, healthcheck, named volume), `migrate` (waits for healthy), `app` (depends on migrate). Requires `.env.local` to exist |
| Migrations | Implemented | `migrations/0000…`, `0001…`, `0002…` + meta | Run by the `migrator` image (`npx drizzle-kit migrate`) and by `npm run build` |
| CI | Implemented | `.github/workflows/CI.yml` | Five jobs: build, static (lint/type/knip/i18n/commitlint), unit, storybook, e2e |
| Release automation | Implemented | `.github/workflows/release.yml` + `package.json#release` | semantic-release on `main`; never executed in this audit |
| CD (continuous deployment) | Missing | — | No deploy workflow. `deploy/cloudbuild.yaml` is invoked manually with `gcloud builds submit` |
| Monitoring | Partial | `instrumentation.ts`, `instrumentation-client.ts`, `src/libs/Logger.ts`, `checkly.config.ts` | Sentry + LogTape exist; no uptime check that works, no dashboard, no alarm, no SLO. Checkly targets the upstream boilerplate |
| Automated tests for expenses / tenancy | Missing | `tests/`, `src/**/*.test.*` | Zero tests reference `expense`, `getExpenseTenant`, `ExpenseQueries` or `ReceiptStorage` |
| HTTP API / health endpoint | Missing | `src/app/api/` does not exist | No REST or GraphQL surface, no `/api/health`. Writes go through Server Actions only |
| Expense update | Missing | — | No edit form, no update action, no `UPDATE` statement |
| Pagination | Missing | — | Full table scan per render; no `limit`/`offset`, no filtering, no search |
| Audit log | Missing | — | No event table, no actor trail; deletes are unrecoverable and unattributed |

**Reading of the matrix.** The product thesis — *two organizations share one deployment and one database, and neither can see the other's data* — is implemented and is implemented in one place. Everything adjacent to that thesis (tests proving it, an audit trail, an API for automated checks, deployment automation) is absent. The gap between "the isolation logic is correct" and "the isolation is demonstrated" is the central finding of this audit.

---

## 6. Code quality assessment

**TypeScript strictness is above the norm for a course project.** `tsconfig.json` enables `strict`, `noUncheckedIndexedAccess`, `noImplicitReturns`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noUncheckedSideEffectImports`, `allowUnreachableCode: false`, `useUnknownInCatchVariables` and `noImplicitOverride`. `noUncheckedIndexedAccess` in particular forces handling of the `topCategory` undefined case in the dashboard, which is where most codebases quietly lie.

**The tenant boundary is explicit and documented.** `ExpenseTenant.ts` is the only module that reads `auth()` for tenant purposes. Its doc comment states the invariant directly: `organizationId`, `ownerId` and the role may come from nowhere else, and every read and write must route through the helper. `ExpenseQueries.ts` enforces it through a single `visibleExpenses(tenant)` builder shared by the list query and the summary aggregate, so the two cannot drift apart. Validation schemas deliberately omit `organizationId` and `ownerId`, closing the mass-assignment route.

**Data access is confined to one module.** No component or route imports `db` directly. `src/libs/DB.ts` owns the connection and caches the pool on `globalThis` outside production to survive hot reload; `src/utils/DBConnection.ts` constructs the `Pool`. Grep confirms no other call site.

**Doc comments explain intent, not mechanics.** The comments state why a filter exists ("the `organizationId` filter comes from the Clerk session, so this query can never return rows belonging to another tenant") and why a check is duplicated ("as defense in depth … even though the row was already fetched with a tenant-scoped query"). This is the kind of comment that survives refactoring.

**Dead code is limited to one table.** `todo` was migrated in `0000_init-db.sql` and is still declared in `src/models/Schema.ts`, but nothing references it — the schema file even carries the upstream boilerplate's "Need a database for production? Check out …" comment. Knip is configured to treat unused files and exports as errors, so this survived only because it is a database table rather than a module.

**Commit conventions are enforced.** `commitlint` runs on `commit-msg` via lefthook and again in CI over the PR range; semantic-release consumes the result. The 200-commit history mixes conventional commits with hand-written merge messages, which is normal for a small team.

**Weaknesses.** Validation failures collapse to `{ status: 'error' }` with no field-level feedback, so the form cannot tell a user which input was wrong. `getExpenseTenant()` throws bare `Error`s that surface as an unhandled 500 rather than a redirect or a rendered state (S-07). The upload path buffers the entire file into memory before writing (S-10). None of these are architectural; all are contained within two files.

---

## 7. Security findings

Ranked by severity. No account ids, keys or secret values appear below.

| ID | Finding | Severity | Evidence | Impact | Recommended fix |
|---|---|---|---|---|---|
| S-01 | Clerk secret key committed to git history | **Critical** | Commits `411bafd` and `3384bfb` added `CLERK_SECRET_KEY` to the tracked `.env`; the value matches `sk_test_` + 48 characters (50 total). Later commit `f8de19c` removed it from the working tree, but history retains it. **Rotation status unconfirmed.** No `AKIA` pattern exists anywhere in history. | Anyone with repository access — including a future fork, a clone, or a leaked archive — can mint sessions for any user in the Clerk instance. Removal from `HEAD` does not remediate a secret; only rotation does. | Rotate the Clerk secret key first, before any other work. Verify the old key is revoked in the Clerk dashboard. Then rewrite history or, more pragmatically for a course project, document the rotation and treat the repository as permanently public. Never place a secret in a tracked env file again. |
| S-02 | Production receipt fallback writes to public disk | **High** | `ReceiptStorage.ts`: when `Env.GCS_BUCKET_NAME` is unset, `saveReceipt()` writes to `public/uploads/receipts/<org>/<uuid>.<ext>` and returns `/uploads/receipts/…` | On any host where the variable is missing, financial documents land on the container's ephemeral filesystem and are served to anyone who can guess or obtain the URL, with no authentication, no expiry and no tenant check. The rows survive restarts; the files do not. | Fail closed: throw when `NODE_ENV === 'production'` and no bucket is configured. Never serve receipts from `public/`. This is a one-line guard and belongs in Phase 1. |
| S-03 | Upload validation trusts the client-supplied MIME type | **Medium** | `ReceiptStorage.ts` `validateReceipt()` reads `receipt.type` and `receipt.size` only | `File.type` is attacker-controlled. Unvalidated bytes are stored and later served under a declared image type. Script execution is not reachable today because SVG is not in the allow-list and Next serves the local path as `image/*`, but the check is a convenience filter, not a security control: it permits content-type confusion, poisoned objects and any future format added to the map. | Verify magic bytes against the declared type (or re-encode through an image library) and store with an explicit `Content-Type`; keep the bucket private and serve only through presigned URLs. |
| S-04 | Sentry configured to capture PII with unmasked replay | **High** | `src/instrumentation.ts`: `sendDefaultPii: true`, `tracesSampleRate: 1`. `src/instrumentation-client.ts`: `sendDefaultPii: true`, Replay with `maskAllText: false`, `maskAllInputs: false`, `replaysSessionSampleRate: 0.1`, `replaysOnErrorSampleRate: 1.0` | Expense descriptions, categories, amounts, receipt URLs and any form input are transmitted to a third-party processor in plaintext. For an application whose stated purpose is tenant isolation, exporting tenant data to an external service — unmasked, at 100% trace sampling — contradicts the thesis. | Set `sendDefaultPii: false`; enable `maskAllText` and `maskAllInputs`; reduce `tracesSampleRate` to ~0.1; confirm whether a DPA covers the data. Sentry is enabled unless `NEXT_PUBLIC_SENTRY_DISABLED` is set, so this is live by default. |
| S-05 | Migration runs under a full-account AWS identity | **High (process)** | Local AWS CLI authenticated via `aws login`, assumed role with full account access | A single mistyped command can destroy resources outside this project, with no permission boundary and no attribution. Not a code defect; a workflow defect with the same consequence. | Enforce the three limits in §2: `expensehub-*` namespace only, a written cost note per billable resource, and an explicit pause before any destructive verb. Optionally switch the migration to a scoped role once the account layout allows it. |
| S-06 | No foreign keys or orphan cleanup for tenant identifiers | **Medium** | `migrations/0001_add-expense-table.sql`: `organization_id text NOT NULL`, `owner_id text NOT NULL`, no FK. No cascade, no deletion webhook, no cleanup job | Clerk owns the lifecycle of users and organizations; Postgres knows nothing about it. Deleting an organization leaves its expense rows and its `receipts/<orgId>/` objects permanently orphaned — a data-retention problem and, for a project about isolation, an unowned-data problem. | Add an idempotent cleanup job driven by a Clerk `organization.deleted` webhook. A hard FK is impossible while Clerk owns the identity table; a scheduled reconciliation query is the realistic fix. |
| S-07 | Tenant resolution failures surface as unhandled 500s | **Medium** | `ExpenseTenant.ts` throws `Error('Unauthenticated…')` and `Error('No active organization…')`; no caller catches them outside the Server Action `try` blocks | A user who loses their active organization mid-session, or whose Clerk session expires between render and action, receives a generic error page instead of a redirect to organization selection. Poor UX and it masks the real cause in logs. | Return a discriminated result type or redirect to `/onboarding/organization-selection` when `orgId` is absent. Reserve exceptions for genuine faults. |
| S-08 | No rate limiting on Server Actions | **Medium** | `ExpenseActions.ts` — no limiter, no captcha, no per-user throttle; `src/app/api/` does not exist to host one | An authenticated member can create expenses and upload 10 MiB receipts in a loop, exhausting storage and database connections. Unauthenticated abuse is bounded by Clerk, authenticated abuse is not bounded at all. | Add a per-user token bucket on `createExpenseAction`, or front the app with WAF rate rules at Phase 5. Also cap uploads per organization per day. |
| S-09 | Public app URL still points at the boilerplate domain | **Low** | `.env.production`: `NEXT_PUBLIC_APP_URL=https://react-saas.com` | `sitemap.ts`, `robots.ts` and metadata emit the wrong origin, so canonical URLs and the sitemap point at a third-party site. Cosmetic for security, misleading for SEO and for any evaluator checking the deployment. | Set the real origin at deploy time and remove the boilerplate default from the tracked file. |
| S-10 | Whole upload buffered in memory before write | **Low** | `ReceiptStorage.ts`: `Buffer.from(await receipt.arrayBuffer())` with a 10 MiB cap | Ten concurrent 10 MiB uploads allocate ~100 MB of heap on a small instance. Combined with S-08 this is a cheap memory-exhaustion path. | Stream the upload to the destination, or lower the cap. On S3, use a presigned PUT so the bytes never transit the app. |

**Assessment.** S-01 is the only finding that is unrecoverable-by-configuration; it requires a rotation and must be first. S-02 through S-04 are configuration and validation defects, each fixable in under an hour. S-05 is procedural and is the one most likely to cause real damage during the migration. Notably, the *core* isolation logic is sound: no IDOR, no mass assignment, no missing tenant filter was found in the expense queries.

---

## 8. Documentation drift

The repository documents a GCP deployment. That is **correct as of today** — the application is deployed on Google Cloud and the documents describe what exists. The drift is not that the docs are wrong; it is that some documents are stale relative to the code, and some are inherited from the upstream boilerplate and were never adapted.

| Artifact | State | Detail |
|---|---|---|
| `README.md` | Accurate | Correctly describes GCP (Compute Engine, Cloud SQL, Cloud Storage, Artifact Registry, Cloud Build) and the unit mapping. Will need rewriting at Phase 9, not now. |
| `docs/architecture.md` | Accurate | GCP design reference with a mermaid topology and an AWS-equivalent mapping in §§8–10. States honestly that provisioning was manual and is not scripted in the repo. |
| `HANDOVER.md` | **Stale** | Three defects: clone URL points at the old repository `kalyani8063/multitenant-expense-tracker`; receipt upload is listed as outstanding work although `ReceiptStorage.ts` is complete; prerequisites say "Node.js v22 or later" while `engines` requires `>= 24`. Also written with escaped markdown (`\#`, `\*\*`), so it renders incorrectly. |
| `checkly.config.ts` | **Stale** | `repoUrl: 'https://github.com/ixartz/Next-js-Boilerplate'`; project and logical ids are boilerplate values. The config monitors the wrong project entirely. |
| `.github/workflows/checkly.yml` | **Inapplicable** | Triggers on `deployment_status` — a Vercel-shaped event. Neither a manual `gcloud builds submit` nor an Ansible deploy emits it, so the workflow never fires. Uses `VERCEL_BYPASS_TOKEN`. |
| `.env.production` | **Stale** | `NEXT_PUBLIC_APP_URL=https://react-saas.com`; `CHECKLY_*` placeholders point at the boilerplate; `GCS_BUCKET_NAME` commented out. Still contains the boilerplate's promotional comment block. |
| `public/assets/images/` | Inherited | 25 upstream marketing images (boilerplate screenshots, sponsor logos) shipped in the production bundle with no use. |
| `src/models/Schema.ts` | Inherited | Carries the boilerplate's Neon referral comment above the `expense` table. |
| `src/libs/I18n.ts` | Inherited | Comment claims "ExpenseHub uses Crowdin as the localization software"; no Crowdin configuration exists. |

**Implication for the migration.** Three documents will need rewriting at Phase 9 (`README`, `architecture`, `HANDOVER`). Two artifacts should be repaired or deleted in Phase 1 because they actively mislead: the Checkly configuration and the Checkly workflow. The boilerplate images and comments are cosmetic and can be removed opportunistically.

---

## 9. Test coverage assessment

**Complete inventory of test files at `9b77168`:**

| File | Type | What it covers |
|---|---|---|
| `src/utils/Helpers.test.ts` | Vitest unit | Generic helper functions |
| `src/hooks/UseMenu.test.ts` | Vitest browser | Menu open/close hook |
| `src/components/MenuToggle.test.tsx` | Vitest browser | Toggle button rendering and interaction |
| `src/features/landing/CenteredFooter.test.tsx` | Vitest browser | Footer render |
| `src/components/Background.stories.tsx` | Storybook | The only story in the repository |
| `tests/e2e/Sanity.check.e2e.ts` | Playwright | Homepage copy renders |
| `tests/e2e/I18n.e2e.ts` | Playwright | en→fr switch; sign-in page localization |
| `tests/e2e/Visual.e2e.ts` | Playwright | Chromatic visual snapshots |
| `tests/integration/.gitkeep` | — | **Empty.** No integration test exists |

**What is not covered.** Zero tests reference `expense`, `getExpenseTenant`, `ExpenseQueries`, `ExpenseValidation`, `ReceiptStorage`, `visibleExpenses`, `orgRole`, or the database. There is no test that:

- creates an expense in organization A and asserts it is invisible from organization B;
- asserts a member cannot see a colleague's expenses within the same organization;
- asserts a member cannot delete, and an admin can;
- asserts a crafted `organizationId` in form data is ignored;
- asserts a `gs://` receipt reference outside the tenant prefix resolves to `null`;
- asserts the upload rejects a 11 MiB file or a non-image type;
- exercises any query against a real schema.

`tests/integration/.gitkeep` is the most telling artefact in the repository: the directory for exactly these tests was created and never populated.

**Why this is the highest-priority gap.** The project's thesis is that tenant isolation works. That claim currently rests entirely on code review — the same code review performed by the same people who wrote the code. Every other finding in this document is a defect in a component; this one is a defect in the *evidence* for the central claim. A reviewer, an examiner or a future maintainer has no way to distinguish "the isolation logic is correct" from "the isolation logic looks correct". The suite is also cheap to write: `pglite` is already a dev dependency, `getExpenseTenant()` is a single seam that can be mocked in one place, and Vitest is already configured with two projects. Phase 1 should add the isolation tests before any AWS resource is created, because a migration performed on an unproven tenancy model migrates an unproven claim.

Secondary gap: the Server Actions have no test at all, so the validation-failure and storage-failure branches are unexercised.

---

## 10. Technical debt backlog

Ordered by priority, then by effort. P0 blocks a defensible deployment; P1 blocks a *good* deployment; P2 improves the product.

| # | Item | Priority | Effort | Rationale |
|---|---|---|---|---|
| 1 | Rotate the Clerk secret key and confirm revocation of the old one | P0 | S | S-01. The only finding that cannot be fixed by changing code. Everything else is reversible. |
| 2 | Add isolation tests: cross-org read, member-vs-admin read, member delete refusal, forged `organizationId` | P0 | L | §9. The thesis is untested. This is the deliverable that turns a claim into evidence. |
| 3 | Fail closed when receipts have no bucket in production | P0 | S | S-02. One guard clause prevents public exposure of financial documents. |
| 4 | Add `/api/health` returning liveness plus a database probe | P0 | S | No health endpoint exists, so no load balancer, container orchestrator or uptime monitor can distinguish a running app from a hung one. Also the prerequisite for ALB in Phase 7. |
| 5 | Disable Sentry PII capture and mask Replay | P0 | S | S-04. Contradicts the isolation thesis by design. |
| 6 | Fix `NEXT_PUBLIC_APP_URL` and remove boilerplate env defaults | P1 | S | S-09. Wrong canonical origin in `sitemap.ts` and `robots.ts`. |
| 7 | Rewrite `ReceiptStorage.ts` for S3 with presigned GET | P1 | M | The only GCP-coupled module; presigned URLs replace V4 signing and remove `@google-cloud/storage` from runtime. |
| 8 | Validate uploads by magic bytes, not declared MIME type | P1 | M | S-03. Closes the stored-XSS path that S-02 makes reachable. |
| 9 | Return typed tenant failures and redirect to org selection | P1 | S | S-07. Replaces a 500 with a coherent state. |
| 10 | Rate-limit expense creation and receipt uploads | P1 | M | S-08. Bounds authenticated abuse; also the honest input to a WAF decision at Phase 5. |
| 11 | Replace or delete the Checkly configuration and workflow | P1 | S | §8. A monitoring tool pointed at someone else's project is worse than no monitoring: it produces green signals that mean nothing. |
| 12 | Add CD: CodePipeline or a GitHub Actions deploy job | P1 | M | The only missing item in the delivery path; today deployment is a manual `gcloud builds submit` plus Ansible. |
| 13 | Orphan cleanup for deleted Clerk organizations and users | P2 | M | S-06. Data-retention correctness; needs a webhook or a reconciliation job. |
| 14 | Drop the `todo` table with a migration | P2 | S | Dead schema that Knip cannot see. Removes the last visible trace of the boilerplate from the data model. |
| 15 | Add a composite index for the member path (`organization_id`, `owner_id`, `date`) | P2 | S | Only `organization_id` is indexed; member queries filter on two columns and sort on a third. |
| 16 | Implement expense update, pagination and an audit trail | P2 | L | Three product gaps with one root cause: the feature was built to prove isolation, not to be used. Defer until the migration is complete. |

Also worth recording but below the cut: field-level validation feedback in the expense form (P2/S), removing the 25 unused boilerplate images (P2/S), and refreshing `HANDOVER.md` (P2/S, folded into Phase 9 documentation).

---

## 11. Verification status summary

| Claim | Basis | Confidence |
|---|---|---|
| Tenant scoping is implemented in exactly one module | Code read: `ExpenseTenant.ts`, `ExpenseQueries.ts`, grep for `auth()` | High |
| Admin/member visibility rules are correct as written | Code read: `visibleExpenses()` | High |
| Delete is protected against IDOR | Code read: filter on `id` **and** `organizationId`, plus admin check | High |
| Form input cannot set tenant fields | Code read: validation schemas omit them; insert reads session | High |
| The app builds and runs | **Not verified** — no install, no build | None |
| The Docker image builds and the Compose stack starts | **Not verified** — no build | None |
| Tests pass | **Not verified** — suite not executed | None |
| The GCP deployment is live and healthy | **Not verified** — no network call made | None |
| The Clerk key was rotated after removal from `HEAD` | **Unconfirmed** — no dashboard access | Unknown |
| S3 receipt flow will work on AWS | **Not verified** — module does not exist yet | None |

### What Phase 1 must prove at runtime

1. `npm ci` resolves cleanly on Node 24 and `npm run check:types` passes.
2. `npm run build` completes; note the build-time requirement for `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and the placeholder secrets the Dockerfile injects.
3. `docker compose up` brings up `db` → `migrate` → `app` and the app serves the landing page on port 3000.
4. Two Clerk organizations exist; an expense created in A is invisible in B, through the UI **and** through a replayed Server Action request.
5. A member sees only their own rows while an admin sees all rows of the same organization.
6. A member's direct `deleteExpenseAction` POST is refused.
7. The existing test suite's real pass/fail state is recorded — the Chromatic and Checkly paths are expected to be broken and should be excluded rather than silently tolerated.
8. The isolation tests from backlog item 2 exist and fail before the fix / pass after, so the suite has been observed red and green at least once.
9. `/api/health` returns 200 with the database reachable and a non-200 when it is not.

Only after these are recorded should Phase 2 begin: author the network, plan it, and apply the free network layer.

---

## Appendix

### A. Environment variables

Names and purpose only. No values are reproduced. All are validated by `src/libs/Env.ts`.

| Variable | Scope | Required | Purpose |
|---|---|---|---|
| `CLERK_SECRET_KEY` | server | Yes | Clerk backend API; session and organization resolution |
| `DATABASE_URL` | server | Yes | PostgreSQL connection string for Drizzle / `pg` |
| `GCS_BUCKET_NAME` | server | No | Receipt bucket. **Unset means local disk** — the S-02 fallback |
| `NEXT_PUBLIC_APP_URL` | client | No | Canonical origin for metadata, `sitemap.ts`, `robots.ts` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | client | Yes | Clerk frontend SDK; also a Docker build argument |
| `NEXT_PUBLIC_LOGGING_LEVEL` | client | No (default `info`) | LogTape minimum level |
| `NEXT_PUBLIC_BETTER_STACK_SOURCE_TOKEN` | client | No | Log shipping; sink enabled only with the host |
| `NEXT_PUBLIC_BETTER_STACK_INGESTING_HOST` | client | No | Log shipping endpoint |
| `NODE_ENV` | shared | — | Runtime mode |
| `NEXT_PUBLIC_SENTRY_DSN` | client | No | Sentry ingest; read directly from `process.env`, not via `Env` |
| `NEXT_PUBLIC_SENTRY_DISABLED` | client | No | Master switch for both Sentry initialisers |
| `NEXT_TELEMETRY_DISABLED` | — | No | Present in tracked `.env`; disables Next.js telemetry |
| `CHECKLY_EMAIL_ADDRESS`, `CHECKLY_PROJECT_NAME`, `CHECKLY_LOGICAL_ID` | — | No | Boilerplate placeholders in `.env.production`; not read by application code |

`GCS_BUCKET_NAME` is the migration-critical variable: it is the single switch between private object storage and a public directory.

### B. Migrations

| File | Contents |
|---|---|
| `migrations/0000_init-db.sql` | Creates `todo` (boilerplate; unused) |
| `migrations/0001_add-expense-table.sql` | Creates `expense` with `numeric(12,2)` amount, `text` tenant ids, and `expense_organization_id_idx` |
| `migrations/0002_uneven_famine.sql` | `ALTER TABLE "expense" ADD COLUMN "receipt_url" text` |
| `migrations/meta/` | `_journal.json` plus three snapshots; consumed by `drizzle-kit` |

Applied by the `migrator` Docker stage (`npx drizzle-kit migrate`) and by `npm run build`. `npm run db:migrate` wraps the same command in `dotenv-cli`.

### C. npm scripts

| Script | Command | Notes |
|---|---|---|
| `dev` | `run-p db-server:file dev:*` | Starts PGlite on disk, migrates, then `next dev` and Spotlight in parallel |
| `dev:next` | `next dev` | App only |
| `dev:spotlight` | `npx @spotlightjs/spotlight` | Local Sentry-compatible inspector |
| `build` | `run-s db:migrate build:next` | Migrates **then** builds — requires a reachable database at build time |
| `build:next` | `next build` | Used by the Docker `builder` stage |
| `build-local` | `run-p db-server:memory build:next --race` | In-memory PGlite for CI; no external database needed |
| `build-stats` | `ANALYZE=true npm run build` | Bundle analysis |
| `start` | `next start` | Production server, port 3000 |
| `lint` / `lint:fix` | `eslint .` | antfu config |
| `check:types` | `tsc --noEmit` | |
| `check:deps` | `knip` | Unused files, exports, dependencies |
| `check:i18n` | `i18n-check -l src/locales -s en -u src` | Locale key parity |
| `test` | `vitest run` | Unit + browser projects |
| `test:e2e` | `playwright test` | Port 3008, PGlite-backed web server |
| `db-server:file` | `pglite-server -m 100 --db=local.db --run 'npm run db:migrate'` | Local Postgres-compatible server |
| `db-server:memory` | `pglite-server -m 100 --run 'npm run db:migrate'` | Ephemeral variant for CI |
| `db:generate` / `db:migrate` / `db:studio` | `drizzle-kit …` | Schema generation, migration, browser |
| `storybook` / `storybook:test` / `build-storybook` | `storybook …` | One story exists |
| `commit` | `commit` | commitlint prompt CLI |
| `clean` | `rimraf .next out coverage` | |

### D. Deployment artefacts reviewed

- `Dockerfile` — four stages on `node:24-bookworm-slim`; `runner` uses `npm ci --omit=dev`, copies `public` and `.next`, exposes 3000.
- `docker-compose.yml` — project `expensehub`; `db` (postgres:17-alpine, healthcheck, `db-data` volume), `migrate` (waits for healthy), `app` (port 3000, `DATABASE_URL` overridden to `db:5432`, depends on `migrate` completion). Requires `.env.local`.
- `deploy/cloudbuild.yaml` — builds and pushes `migrator` and `app` to `us-central1-docker.pkg.dev/$PROJECT_ID/expensehub/`, 1800 s timeout, one substitution for the Clerk publishable key.
- `deploy/ansible/` — playbook plus `group_vars`, `inventory.ini.example` (IAP `ProxyCommand`), `secrets.yml.example`, `templates/app.env.j2`. Installs Docker, enables the service, creates a 2 GB swap file when absent, configures registry auth, prepares `/opt/expensehub` at 0700, renders `app.env` at 0600, runs the migrator to completion, starts the app on `80:3000`, then polls `http://localhost/` for a 200 up to 12 × 5 s.
- `.github/workflows/` — `CI.yml` (build, static, unit, storybook, e2e), `release.yml` (semantic-release), `checkly.yml` (Vercel-shaped, inapplicable).
