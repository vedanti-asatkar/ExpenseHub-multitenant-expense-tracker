# ExpenseHub — Current (As-Built) Architecture

| Field | Value |
|---|---|
| Document | `docs/aws/CURRENT_ARCHITECTURE.md` |
| Scope | As-built system, **pre-migration** (runs on GCP today) |
| Status | Phase 0 — audit only, nothing changed |
| Last verified | 2026-12-01 |
| Code baseline | commit `9b77168` on `main` (200 commits, 167 tracked files) |
| Runtime verified | **No** — static analysis; `node_modules` absent, app never started |

Read from the repository at that commit; no claim here is a runtime observation.

## 1. System summary
One Next.js 16 App Router application (React 19, TypeScript strict) running as a single container on a Compute Engine VM, in front of Cloud SQL PostgreSQL and a private Cloud Storage bucket. Identity, organizations and roles are delegated entirely to Clerk; the app keeps no user or organization table and stores Clerk ids as opaque text in one `expense` table. There is **no API layer**: reads are Server Components calling Drizzle directly, writes are Server Actions. Tenant isolation is therefore not enforced by a gateway, router or RLS — it rests on one helper, `getExpenseTenant()`, which reads the active organization from the Clerk session, plus a `visibleExpenses()` filter every query must apply. Routing is a single `src/proxy.ts` (Next 16 renamed `middleware.ts`) composing Clerk middleware on auth/protected paths and next-intl everywhere else. That concentration defines the system: a mistake in `src/features/expenses/` has every tenant's data as its blast radius.

```mermaid
flowchart LR
    B["Browser<br/>React 19 client"]
    subgraph VPC["GCP VPC — us-central1"]
        subgraph VM["Compute Engine VM + Docker"]
            FW["Firewall: tcp/80 open<br/>tcp/22 via IAP only"]
            C["container expensehub<br/>next start :3000 → 80:3000"]
            M["container expensehub-migrate<br/>drizzle-kit migrate, once"]
        end
        SQL[("Cloud SQL PostgreSQL<br/>private IP only")]
    end
    CLERK["Clerk SaaS<br/>sessions · orgs · roles · hosted UI"]
    GCS[("Cloud Storage<br/>private, receipts/ prefix")]
    AR["Artifact Registry<br/>expensehub/{app,migrator}:latest"]
    B -->|":80"| FW --> C
    C --> SQL
    M --> SQL
    C -->|"verify JWT, read org/role"| CLERK
    B --> CLERK
    C -->|"ADC: upload, V4 sign"| GCS
    AR -.->|"docker pull"| VM
```
## 2. Runtime layering
| Layer | Implementation | Responsibility | File |
|---|---|---|---|
| Edge / routing | `proxy()`: Clerk middleware **only** on `/sign-in`, `/sign-up`, `/dashboard(.*)`, `/onboarding(.*)` (+ locale forms); `handleI18nRouting` otherwise | auth gate, org redirect, locale | `src/proxy.ts` |
| Pages / RSC | async server components; dashboard layout sets `dynamic = 'force-dynamic'` | render, resolve tenant, query | `src/app/[locale]/(auth)/dashboard/*` |
| Server Actions | `'use server'`, form-driven, no REST | validate, delegate, revalidate | `features/expenses/ExpenseActions.ts` |
| Domain — tenant | `getExpenseTenant()` → `{organizationId,userId,isAdmin}` from `auth()` | **single** tenant source | `ExpenseTenant.ts` |
| Domain — queries | `visibleExpenses()` + 4 exports | all SQL on `expense` | `ExpenseQueries.ts` |
| Domain — validation | Zod create/delete schemas | user fields only | `ExpenseValidation.ts` |
| Domain — storage | `saveReceipt`, `resolveReceiptUrl`, lazy `Storage`, ADC | upload, V4 sign, disk fallback | `ReceiptStorage.ts` |
| Data access | `new Pool({connectionString})` → `drizzle({client,schema})`; pool cached on `globalThis` when `NODE_ENV !== 'production'` | connection lifecycle | `libs/DB.ts`, `utils/DBConnection.ts` |
| Config | T3 Env + Zod; each key declared twice (schema **and** `runtimeEnv`) | fail-fast at import | `libs/Env.ts` |
| Logging | LogTape JSON-lines console sink; optional Better Stack sink | structured `logger.error` | `libs/Logger.ts` |
| Error surfaces | `global-error.tsx` → Sentry + `NextError statusCode={0}`; `instrumentation*.ts` | last-resort UI, Sentry init | `app/global-error.tsx` |
| i18n | next-intl `en`/`fr`, `localePrefix: 'as-needed'`, default `en`; Clerk `enUS`/`frFR` | copy, locale links, Clerk UI | `libs/I18n*.ts`, `utils/AppConfig.ts` |

Clerk's wrapper is created *inside* the handler and invoked at once, so Clerk and next-intl compose in one branch instead of stacking in `next.config.ts`. The matcher `'/((?!_next|_vercel|monitoring|.*\\..*).*)'` skips dotted paths and `monitoring` (Sentry's `tunnelRoute`). The unauthenticated redirect preserves locale by regexing `/(\/.*)\/dashboard/`; the no-org redirect uses `new URL('/onboarding/organization-selection', req.url)` with no prefix, so `/fr/dashboard` without an org lands on the English onboarding page.
## 3. Route map
Paths live under `src/app/[locale]/`; `[locale]` is `en` or `fr`, omitted for the default. There are **no `/api` routes, no route handlers, no REST or GraphQL surface, and no health endpoint** — `src/app/api/` does not exist. The only non-page routes are `robots.txt`, `sitemap.xml` and the Sentry tunnel.

| Path | Component | Auth | Data access | Notes |
|---|---|---|---|---|
| `/` | `(marketing)/page.tsx` | public | none | Navbar, Hero, Features, FAQ, CTA, Footer |
| `/sign-in/[[...sign-in]]` | Clerk `<SignIn path={getI18nPath(…)}/>` | public | Clerk | centered, localized |
| `/sign-up/[[...sign-up]]` | Clerk `<SignUp/>` | public | Clerk | same |
| `/onboarding/organization-selection` | `<OrganizationList hidePersonal skipInvitationScreen/>` | signed-in, **no** org | Clerk | after select/create → `/dashboard` |
| `/dashboard` | `(auth)/dashboard/page.tsx` | signed-in + org | `getOrganizationExpenseSummary()`, `getExpenseTenant()` | total, count, top category, breakdown |
| `/dashboard/expenses` | `expenses/page.tsx` → `<ExpenseForm/>` + `<ExpenseList/>` | signed-in + org | `getOrganizationExpenses()`, `resolveReceiptUrl()` per row | no pagination, no filters |
| `/dashboard/organization-profile/[[...organization-profile]]` | `<OrganizationProfile routing="path"/>` | signed-in + org | Clerk | leave → org selection |
| `/dashboard/user-profile/[[...user-profile]]` | `<UserProfile routing="path"/>` | signed-in + org | Clerk | inherits dashboard nav |
| `/robots.txt` | `src/app/robots.ts` | public | none | `disallow: '/dashboard'` — not locale-aware |
| `/sitemap.xml` | `src/app/sitemap.ts` | public | none | one route, per-locale alternates |

`(auth)/layout.tsx` mounts `ClerkProvider` (`shadcn` theme, `cssLayerName: 'clerk'`, `signInUrl="/sign-in"`, `signInFallbackRedirectUrl="/dashboard"`, `afterSignOutUrl="/"`). `[locale]/layout.tsx` validates with `hasLocale()` → `notFound()`, calls `setRequestLocale`, wraps in `NextIntlClientProvider`; `generateStaticParams()` prerenders both locales.
## 4. Request flows
### 4a. Add an expense with a receipt
```mermaid
sequenceDiagram
    participant U as Browser (ExpenseForm)
    participant A as createExpenseAction
    participant T as getExpenseTenant
    participant S as ReceiptStorage
    participant Q as insertOrganizationExpense
    participant DB as Postgres
    U->>A: formData(amount, category, date, description, receipt)
    A->>A: CreateExpenseValidation.safeParse (fail → {status:'error'})
    opt receipt is a File, size > 0
        A->>T: auth() → orgId
        A->>S: saveReceipt(file, organizationId)
        S-->>A: gs://… or /uploads/receipts/…
    end
    A->>Q: insertOrganizationExpense({...parsed, receiptUrl})
    Q->>T: auth() again → org + owner
    Q->>DB: INSERT expense
    A->>A: revalidatePath('/dashboard/expenses')
    A-->>U: {status:'success'} → form.reset()
```

Org and owner never come from `formData`; the tenant is resolved twice (receipt prefix, then insert) from the same session. Validation precedes all I/O, but a Zod failure returns a bare `{status:'error'}` with no field detail. `date` becomes `new Date('YYYY-MM-DD')` — **UTC midnight** — while the summary window is local time (§6).
### 4b. View the expense list
```mermaid
sequenceDiagram
    participant U as Browser
    participant L as ExpenseList (RSC)
    participant Q as ExpenseQueries
    participant T as getExpenseTenant
    participant S as ReceiptStorage
    participant DB as Postgres
    U->>L: GET /dashboard/expenses
    L->>Q: getOrganizationExpenses()
    Q->>T: auth()
    Q->>DB: SELECT * WHERE visibleExpenses ORDER BY date DESC, id DESC
    L->>T: getExpenseTenant() again (org, isAdmin)
    loop each row with receipt_url
        L->>S: resolveReceiptUrl(url, organizationId)
        S-->>L: V4 URL (15 min), or null on prefix mismatch
    end
    L-->>U: table; Actions column only when isAdmin
```

`isAdmin` controls exactly two things: the Actions column with its delete button, and the scope caption. Signing is per row per render on a `force-dynamic` route, so *n* GCS receipts mean *n* `getSignedUrl` calls and nothing is cached. The query returns the whole visible set.
### 4c. Delete an expense
```mermaid
sequenceDiagram
    participant U as Browser (admin)
    participant A as deleteExpenseAction
    participant Q as deleteOrganizationExpense
    participant T as getExpenseTenant
    participant DB as Postgres
    U->>A: formData.id (hidden input)
    A->>A: DeleteExpenseValidation (coerce positive int)
    A->>Q: deleteOrganizationExpense(id)
    Q->>T: auth() → organizationId, isAdmin
    alt not admin
        Q-->>A: throw 'Forbidden…' → logger.error, silent return
    else admin
        Q->>DB: DELETE WHERE id = $1 AND organization_id = $2 RETURNING id
        A->>A: revalidatePath('/dashboard/expenses') and '/dashboard'
    end
```

The `AND organization_id` predicate is the IDOR defence: another tenant's id matches zero rows. An admin may delete a member's row inside the org (intended — admins see all rows); a member posting the action directly is refused by the throw. Failures are logged and swallowed, so the browser shows nothing.
### 4d. Dashboard summary
```mermaid
sequenceDiagram
    participant P as dashboard/page.tsx (RSC)
    participant Q as getOrganizationExpenseSummary
    participant T as getExpenseTenant
    participant DB as Postgres
    P->>Q: Promise.all([summary, getExpenseTenant()])
    Q->>T: auth()
    Q->>Q: startOfMonth / startOfNextMonth (server local time)
    Q->>DB: SELECT * WHERE visibleExpenses AND date >= start AND date < next
    Q->>Q: Number(amount), Map by category, sort desc
    Q-->>P: {totalAmount, count, byCategory}
    P-->>U: 3 stat cards + breakdown (getFormatter)
```

Aggregation is in **TypeScript**, not SQL — no `SUM`/`GROUP BY`; `count` is the row count. The window is half-open `[start, next)`. This is the only path where money is a JS float built from `numeric` strings.
### 4e. First login and organization onboarding
```mermaid
sequenceDiagram
    participant U as Browser
    participant M as proxy.ts
    participant C as Clerk
    participant O as org-selection page
    U->>M: GET /dashboard (no session)
    M->>C: auth.protect({unauthenticatedUrl})
    C-->>U: redirect /sign-in (locale preserved)
    U->>C: sign in / sign up
    C-->>U: session, redirect /dashboard
    U->>M: GET /dashboard (orgId = null)
    M-->>U: 302 org selection (no locale prefix)
    U->>O: pick or create organization
    C-->>U: active org set, redirect /dashboard
```

`hidePersonal` means a personal account can never be the active context, so `orgId` is always required. A signed-in user with no org opening `/dashboard/expenses` is redirected by the same proxy branch; reaching a dashboard page without that branch makes `getExpenseTenant()` throw `No active organization…`, which surfaces as a generic 500 — nowhere is it converted into a redirect or a handled state.
## 5. Tenancy and authorization model
**Shared database, shared schema, no row-level security.** Isolation is entirely application-enforced: the database cannot distinguish tenants, and a query missing a tenant predicate returns every organization's rows.

```ts
const { userId, orgId, orgRole } = await auth();   // Clerk session, server-side
if (!userId) throw new Error('Unauthenticated…');
if (!orgId)  throw new Error('No active organization…');
return { organizationId: orgId, userId, isAdmin: orgRole === 'org:admin' };
```

`organizationId` and `ownerId` appear in no Zod schema, no form field name and no URL parameter. Switching orgs is Clerk's `OrganizationSwitcher`; the session's `orgId` changes and every later query re-scopes.

| Capability | Admin (`org:admin`) | Member (`org:member`) |
|---|---|---|
| Rows in list | all rows with `organization_id = tenant.org` | that org **AND** `owner_id = tenant.userId` |
| Summary scope | org-wide current month | caller's own current month |
| Delete button | rendered | column absent |
| Delete accepted | yes, any row in org | **no** — query throws |
| Create | yes, `owner_id` = caller | yes, `owner_id` = caller |

```ts
tenant.isAdmin
  ? eq(expense.organizationId, tenant.organizationId)
  : and(eq(expense.organizationId, tenant.organizationId), eq(expense.ownerId, tenant.userId))
```

**IDOR defence** — every id-addressed operation filters both keys, `and(eq(expense.id, id), eq(expense.organizationId, organizationId))`, plus `.returning()` to report whether anything matched. **Storage prefix defence** — `resolveReceiptUrl` returns `null` for a `gs://` reference outside `receipts/<safeOrgId>/`, even though the row already came from a tenant-scoped query.

**Not protected:** the database has no RLS, no tenant constraint and no FK, so a query written outside `ExpenseQueries.ts` that omits `visibleExpenses()` silently leaks and nothing fails. Tenant deletion is invisible here — `organization_id` is plain text with no cleanup job, so deleting a Clerk org leaves orphan rows and orphan objects. The bucket relies on IAM on the service account plus the in-code prefix check, not per-tenant IAM. Server actions have no rate limiting, and `File.type` is trusted, so any bytes labelled `image/png` are stored and served.
## 6. Data model
```mermaid
erDiagram
    CLERK_ORGANIZATION ||--o{ EXPENSE : "organization_id, unenforced"
    CLERK_USER ||--o{ EXPENSE : "owner_id, unenforced"
    EXPENSE {
        serial id PK
        text organization_id
        text owner_id
        numeric amount
        text category
        text receipt_url
        timestamp date
    }
```

`CLERK_ORGANIZATION` and `CLERK_USER` are **external** entities living in Clerk, represented locally only as opaque text columns. There is no FK in either direction.

```sql
CREATE TABLE "expense" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"category" text NOT NULL,
	"description" text,
	"date" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX "expense_organization_id_idx" ON "expense" USING btree ("organization_id");
ALTER TABLE "expense" ADD COLUMN "receipt_url" text;   -- 0002
```

`todo` (id, owner_id, title, message, updated_at, created_at) is dead upstream boilerplate: created by `0000`, referenced by no code.

| Column | Type | Semantics |
|---|---|---|
| `id` | `serial` | surrogate PK; the only value a client submits |
| `organization_id` | `text` | Clerk org id (`org_…`) from `auth().orgId`; tenant key |
| `owner_id` | `text` | Clerk user id (`user_…`) from `auth().userId`; member-scope key |
| `amount` | `numeric(12,2)` | money; **arrives from `pg` as a string**, `Number()` at each use |
| `category` | `text` | free text 1–64 chars, not an enum, no lookup table |
| `description` | `text null` | ≤500 chars; `''` → `null` in Zod |
| `receipt_url` | `text null` | `gs://<bucket>/receipts/<safeOrgId>/<uuid>.<ext>` or `/uploads/receipts/…` |
| `date` | `timestamp` | expense date, stored as UTC midnight from `YYYY-MM-DD` |
| `created_at` | `timestamp` | `now()` on insert, never updated |

**Index rationale:** only `organization_id` is indexed, because every query starts with it. Two filters are unindexed — `owner_id` (member scope) and `date` (the `ORDER BY` and the summary range) — so both degrade linearly with one org's history; no composite `(organization_id, date)` exists.

**Numeric-as-string:** `numeric` is exact in Postgres but reaches Node as a string, so every read site must call `Number()`; a missed conversion concatenates instead of summing. The Zod regex `^\d{1,10}(?:\.\d{1,2})?$` caps the integer part at 10 digits — exactly the column's capacity. **No FK / no cascade:** deleting a Clerk org or user is invisible to the database; rows survive pointing at unresolvable ids and `receipts/<safeOrgId>/` survives too.

**Migrations** (`drizzle-kit`, dialect `postgresql`, `out: ./migrations`, `strict`, journal v7): `0000_init-db.sql` (todo) → `0001_add-expense-table.sql` (expense + index) → `0002_uneven_famine.sql` (receipt_url). Workflow: edit `src/models/Schema.ts` → `npm run db:generate` → `npm run db:migrate` (`dotenv -c -- drizzle-kit migrate`) → commit SQL **and** `migrations/meta/`. `next.config.ts` sets `outputFileTracingIncludes: {'/': ['./migrations/**/*']}`.
## 7. Receipt storage model
| Aspect | Value |
|---|---|
| Allowed types | `image/jpeg`→`.jpg`, `image/png`→`.png`, `image/webp`→`.webp`; else throw |
| Max size | 10 MiB, checked on `File.size` after the browser uploads |
| Type check | `File.type` only — client-supplied; no magic bytes, no re-encode |
| Key layout | `receipts/<safeOrgId>/<uuid>.<ext>`, `safeOrgId = id.replace(/[^\w-]/g,'_')` |
| Stored reference | `gs://<bucket>/<object>` when `GCS_BUCKET_NAME` set, else `/uploads/receipts/…` |
| Client | `new Storage()` lazily, module-scoped; ADC, no key file |
| Signed URL | V4, `action:'read'`, `expires: now + 15 min` |
| Signer | VM service account — needs `storage.objectAdmin` on the bucket **and** `iam.serviceAccountTokenCreator` on itself (V4 signing calls `signBlob`) |
| Upload / read check | `resumable: false`; object name must start with `receipts/<safeOrgId>/`, else `null` (no link) |

`saveReceipt` runs **before** the insert; if the insert fails the object is already in the bucket, never referenced and never deleted — no compensating delete exists.

**Local-disk fallback and its production risk.** With `GCS_BUCKET_NAME` unset the function writes `<cwd>/public/uploads/receipts/<safeOrgId>/<uuid>.<ext>` and returns a public path. In the container: the file lands in `/app/public`, so every redeploy or container recreation loses it; `next start` serves `/public` statically, so the receipt is readable by anyone with the URL, with no auth and no expiry, rendered as a plain `<a href>`; and `resolveReceiptUrl` returns non-`gs://` values unchanged, skipping the tenant prefix check entirely. The Ansible template always writes `GCS_BUCKET_NAME`, so the GCP path normally avoids this — but the guard is configuration, not code: one missing variable silently downgrades receipts to public, permanent, unauthenticated files.
## 8. Configuration and secrets
Schema in `src/libs/Env.ts`; each key is declared once in `server`/`client`/`shared` and again in `runtimeEnv`, and forgetting the second declaration makes the variable invisible even when set.

| Variable | Scope | Rule | Dev | Compose | GCP production |
|---|---|---|---|---|---|
| `CLERK_SECRET_KEY` | server | min 1 | `.env.local` (gitignored) | `env_file` `.env.local` | `app.env` from vaulted `secrets.yml` |
| `DATABASE_URL` | server | min 1 | `.env`: `…@127.0.0.1:5432/postgres` (PGLite) | overridden to `…@db:5432/expensehub` | `…@<cloud-sql-private-ip>:5432/expensehub` |
| `GCS_BUCKET_NAME` | server | optional | unset → disk | unset → disk | `{{ gcs_bucket }}` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | client | min 1 | `.env` (committed, public by design) | `.env` + build arg | template, also baked at build |
| `NEXT_PUBLIC_APP_URL` | client | optional | unset → localhost fallback | unset | **absent from template**; `.env.production` says `react-saas.com` |
| `NEXT_PUBLIC_LOGGING_LEVEL` | client | enum, default `info` | `debug` | inherited | `info` |
| `NEXT_PUBLIC_BETTER_STACK_*` | client | optional | unset | unset | unset |
| `NODE_ENV` | shared | enum, optional | set by Next | set by Next | `production` |

Read straight from `process.env`, bypassing validation: `NEXT_PUBLIC_SENTRY_DISABLED`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORGANIZATION`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN`, `ANALYZE`, `CI`, `BROWSER_TO_TERMINAL_DISABLED`, `PORT`.

**Missing variable behaviour.** T3 Env validates at import. `next.config.ts` imports `./src/libs/Env`, and `src/libs/DB.ts` imports both `Env` and `DBConnection`, so a missing `CLERK_SECRET_KEY` or `DATABASE_URL` throws while the module graph loads and the process exits before serving. `NEXT_PUBLIC_*` is inlined at build time, so a wrong public key is baked in and needs a rebuild.

**Secret hygiene.** `.env` is tracked and holds a working `pk_test_…` publishable key (public by design). `CLERK_SECRET_KEY` was committed to tracked `.env` in `411bafd` and `3384bfb` and remains in git history; rotation unconfirmed. `.env*.local`, `inventory.ini` and `secrets.yml` are gitignored.
## 9. Build and run
| Stage | Contents | Why |
|---|---|---|
| `dependencies` | `node:24-bookworm-slim`, lockfiles, full `npm ci` | one dep layer reused below |
| `migrator` | `drizzle.config.ts`, `migrations/`, `src/models/`; `CMD npx drizzle-kit migrate` | needs `drizzle-kit`, a **devDependency**, so no `--omit=dev` |
| `builder` | node_modules, whole repo, `ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, placeholder `CLERK_SECRET_KEY`/`DATABASE_URL`, `npm run build:next` | compiles without baking real secrets |
| `runner` | lockfiles, `npm ci --omit=dev`, `public/`, `.next/`, `EXPOSE 3000`, `npm run start` | no `output: 'standalone'`, so full prod `node_modules` ships |

| Service | Target | Ports | Depends on | Notes |
|---|---|---|---|---|
| `db` | `postgres:17-alpine` | internal | — | volume `db-data`, healthcheck `pg_isready` (5 s × 10) |
| `migrate` | `migrator` | — | `db: service_healthy` | one-shot; URL alias `…@db:5432` |
| `app` | `runner` + publishable-key arg | `3000:3000` | `db` healthy **and** `migrate` completed | `env_file: [.env, .env.local]`, then URL overridden to the alias |

Start order is a dependency chain, not a wait script: `pg_isready` gates the migrator, `service_completed_successfully` gates the app — so the app never runs against an unmigrated schema, and `docker compose up` **aborts** when `.env.local` is missing because `env_file` is mandatory.

| Command | Behaviour | DB needed |
|---|---|---|
| `npm run dev` | `run-p db-server:file dev:*` → PGLite on `127.0.0.1:5432` (`local.db`) + `next dev` + Spotlight | no |
| `npm run build` | `run-s db:migrate build:next` | **yes** — migrate must reach `DATABASE_URL` first |
| `npm run build-local` | `run-p db-server:memory build:next --race` | no; `--race` kills PGLite when the build ends. What CI runs |
| `npm run test:e2e` | Playwright boots `pglite-server … run-s db:migrate dev:next` on port **3008** | no, but needs a real `CLERK_SECRET_KEY` |
## 10. Deployment topology today (GCP)
| Component | Source | Responsibility | In-repo? |
|---|---|---|---|
| Compute Engine VM | hand-made (e2-micro class; playbook cites 1 GB RAM) | hosts Docker and both containers | **no** |
| Firewall | hand-made | tcp/80 from internet; SSH only via IAP `ProxyCommand gcloud compute start-iap-tunnel` | **no** |
| Cloud SQL PostgreSQL | hand-made, private IP only | persistence | **no** |
| Cloud Storage bucket | hand-made, private | receipts | **no** |
| VM service account | hand-made | AR pull, GCS object admin, self `tokenCreator` | **no** |
| `deploy/cloudbuild.yaml` | repo | builds and pushes `us-central1-docker.pkg.dev/$PROJECT_ID/expensehub/{migrator,app}:latest`; `_CLERK_PUBLISHABLE_KEY` substitution; `timeout: 1800s` | **yes** |
| `deploy/ansible/playbook.yml` | repo | converges VM and deploys | **yes** |
| `templates/app.env.j2` | repo | writes `NODE_ENV`, `DATABASE_URL`, `CLERK_SECRET_KEY`, publishable key, `GCS_BUCKET_NAME` to `/opt/expensehub/app.env` 0600 | **yes** |
| `inventory.ini.example`, `secrets.yml.example` | repo (examples) | IAP connection, project/region/bucket/db IP/tag; Clerk keys + db password, vault-encrypted | **yes, `.example`** |

Sequence as encoded in the playbook (idempotent; each task changes only what is absent):

1. `gcloud builds submit --config deploy/cloudbuild.yaml --substitutions=_CLERK_PUBLISHABLE_KEY=…` → two images. *(by hand; no trigger)*
2. `ansible-playbook playbook.yml --ask-vault-pass`, connecting over IAP.
3. `apt` installs `docker.io` + `python3-docker`; Docker enabled at boot.
4. 2 GB `/swapfile` created if missing, `swapon`, persisted in `/etc/fstab`.
5. `gcloud auth configure-docker <region>-docker.pkg.dev` (guarded by `creates:`) — VM service account, no registry password; assumes `gcloud` is on the image.
6. `/opt/expensehub` `0700`; `app.env` templated `0600`; both images force-pulled.
7. `expensehub-migrate` run with `detach: false`, `cleanup: true` — the playbook **blocks** until migrations exit.
8. `expensehub` started, `80:3000`, `restart_policy: unless-stopped`.
9. Health poll `GET http://localhost/` → 200, 12 × 5 s (60 s budget). That is a page render, not a health endpoint.

No TLS terminator, no domain, no reverse proxy, no rolling deploy: step 8 replaces the only container, so step 9's poll is the entire availability story.
## 11. Observability and failure modes
| Symptom | Likely cause | Where to look |
|---|---|---|
| Container exits at once, `next start` never binds | `CLERK_SECRET_KEY` or `DATABASE_URL` missing → T3 Env throws at import | `docker logs expensehub`; `app.env` vs `src/libs/Env.ts` |
| Sign-in works, every dashboard request 500s | session has **no active org** → `getExpenseTenant()` raw throw | Clerk org membership; `/onboarding/organization-selection` |
| `ECONNREFUSED`/`ETIMEDOUT` on :5432 | Cloud SQL unreachable, wrong private IP, instance stopped | `Database pool error:` from `DBConnection.ts`; `db_private_ip` |
| Receipt 404s, or is served from a public `/uploads/…` path | `GCS_BUCKET_NAME` unset in prod → disk fallback | `app.env`; container `/app/public/uploads` |
| Receipt cell shows `—` | prefix mismatch, or V4 signing failed | stored `receipt_url`; `serviceAccountTokenCreator` on the SA |
| Nothing in Sentry | `NEXT_PUBLIC_SENTRY_DISABLED` set, or DSN empty (unvalidated) | `src/instrumentation.ts`, `next.config.ts` |
| `npm run dev` cannot connect | `pglite-server` half of `run-p` died | run `db-server:file` and `dev:next` separately |
| `docker compose up` refuses | `.env.local` absent | create it with `CLERK_SECRET_KEY` |
| Port already in use | PGLite 5432, Next 3000, Playwright 3008 | `ss -ltnp` |
| Ansible poll fails after 60 s | container crash-looping, or image pull denied | `docker ps -a`, `docker logs`, `gcloud auth configure-docker` |
| `next build` stalls then hits a 60 s timeout | `DATABASE_URL` unreachable during `npm run build` | use `build-local`; the Dockerfile builder uses a placeholder |
| Sitemap/canonical URLs point at `react-saas.com` | `.env.production` boilerplate `NEXT_PUBLIC_APP_URL` | `getBaseUrl()` in `src/utils/Helpers.ts`; `app.env` |

Logging today: LogTape console sink with `getJsonLinesFormatter()` — JSON lines to stdout, captured by `docker logs` and nothing else, level from `NEXT_PUBLIC_LOGGING_LEVEL`. Better Stack is wired but inert unless both `NEXT_PUBLIC_BETTER_STACK_*` variables are set. No metrics, no exported traces, no alerting.
## 12. Known deviations between documentation and code
| Documented | Actual |
|---|---|
| `HANDOVER.md` links `kalyani8063/multitenant-expense-tracker` | origin is `vedanti-asatkar/ExpenseHub-multitenant-expense-tracker` |
| `HANDOVER.md` lists receipt upload as outstanding | implemented in `ReceiptStorage.ts` + migration `0002` |
| `HANDOVER.md` says Node 22 | `engines.node >= 24`; images are `node:24-bookworm-slim` |
| `.env.production` sets `NEXT_PUBLIC_APP_URL=https://react-saas.com` | sitemap, robots and metadata emit boilerplate URLs; `getBaseUrl()` falls back to localhost only when the var is *unset* |
| `checkly.config.ts` targets `ixartz/Next-js-Boilerplate`; `CHECKLY_*` are placeholders | no check describes ExpenseHub; the workflow fires on `deployment_status`, which a VM deploy never emits |
| CI/Chromatic/Codecov assume Vercel-style previews | deployment is Cloud Build + Ansible over IAP; no preview environment exists |
| `src/libs/I18n.ts` comments describe Crowdin sync | no Crowdin workflow exists; `en.json`/`fr.json` are hand-maintained, checked by `check:i18n` |
| `docs/architecture.md` describes the intended GCP design | matches the playbook, but omits the `APP_URL` gap and the receipt fallback risk |
## 13. Where to start reading
1. `src/features/expenses/ExpenseTenant.ts` — the only source of tenant identity (37 lines).
2. `src/features/expenses/ExpenseQueries.ts` — `visibleExpenses()` and every SQL statement.
3. `src/features/expenses/ExpenseActions.ts` — the two write paths and their revalidations.
4. `src/features/expenses/ExpenseValidation.ts` — what a client may submit.
5. `src/features/expenses/ReceiptStorage.ts` — upload, prefix check, V4 signing, fallback.
6. `src/proxy.ts` — Clerk vs next-intl composition, protection matcher, org redirect.
7. `src/libs/Env.ts` — the validated configuration surface, including what is missing.
8. `src/models/Schema.ts` + `migrations/0001_add-expense-table.sql` — schema and its one index.
9. `Dockerfile` + `docker-compose.yml` — four build stages, start-order chain.
10. `deploy/ansible/playbook.yml` + `templates/app.env.j2` — what actually reaches production.

Related: [`../architecture.md`](../architecture.md) (intended design, service map) · [`../report.md`](../report.md) (project report) · [`REPOSITORY_AUDIT.md`](REPOSITORY_AUDIT.md) · [`AWS_MIGRATION_PLAN.md`](AWS_MIGRATION_PLAN.md) · [`AWS_SERVICE_MAPPING.md`](AWS_SERVICE_MAPPING.md) · [`IMPLEMENTATION_ROADMAP.md`](IMPLEMENTATION_ROADMAP.md).
