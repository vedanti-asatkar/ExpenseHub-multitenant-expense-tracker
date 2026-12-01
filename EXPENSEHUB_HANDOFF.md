# ExpenseHub — complete project handoff

**Purpose.** Everything another AI needs to update the four member study guides
(`docs/aws/members/MEMBER_1_COMPUTE.md`, `MEMBER_2_NETWORKING.md`,
`MEMBER_3_DATABASE_STORAGE.md`, `MEMBER_4_DEVOPS.md`) without access to the
previous conversation. Every claim below is either verified from the repository
at the stated commit, verified with a read-only AWS CLI call, or produced by
running a local test.

- Repository: `~/dev/os/expensehub` (GitHub `vedanti-asatkar/ExpenseHub-multitenant-expense-tracker`)
- Branch `main`, HEAD `d15f65e` at inspection time; the last deployment-relevant code commit is `226444c`
- AWS region **`ap-southeast-2`** (Sydney); account id masked as `<account-id>`
- Account plan: **AWS Free Tier plan, ACTIVE**, $140 credits remaining at inspection
- Inspection date: 2026-12-01
- Tests executed: `npx vitest run --project unit` → **5 files, 30 tests, all passing**

> Secrets, access keys, database passwords and the account id are deliberately
> omitted. Environment variables are listed by **name only**.

---

## 1. Repository inspection

### 1.1 Shape

```
expensehub/
├── src/
│   ├── app/                     # Next.js App Router
│   │   ├── [locale]/            # locale segment (en, fr)
│   │   │   ├── (auth)/          # sign-in, sign-up, onboarding, dashboard, profiles
│   │   │   ├── (marketing)/     # landing page (new design) + layout importing design CSS
│   │   │   └── layout.tsx       # next-intl provider, global CSS, font faces
│   │   ├── api/health/route.ts  # the only HTTP endpoint
│   │   ├── robots.ts, sitemap.ts, global-error.tsx
│   ├── components/
│   │   ├── Home/                # vendored landing design (20 sections, CSS Modules, 3.3 MB)
│   │   ├── ui/                  # shadcn primitives (button, badge, dropdown-menu, separator)
│   │   ├── ActiveLink.tsx, LocaleSwitcher.tsx
│   ├── config/site.ts           # SITE_URL helpers for the landing design
│   ├── features/
│   │   ├── expenses/            # Tenant, Queries, Actions, Validation, ReceiptStorage, UI
│   │   ├── dashboard/           # header, nav, org menu, title bar, Logo
│   ├── libs/                    # DB, Env, Logger, I18n*
│   ├── models/Schema.ts         # Drizzle tables
│   ├── proxy.ts                 # Next 16 middleware (Clerk + next-intl)
│   ├── styles/                  # global.css (Tailwind + theme), landing/{reset,fonts,theme}.css
│   ├── types/                   # Auth (ORG_ROLE), I18n, Enum, globals, intrinsics
│   └── utils/                   # AppConfig, DBConnection, Helpers
├── migrations/                  # 0000_init-db.sql, 0001_add-expense-table.sql, 0002_uneven_famine.sql + meta/
├── tests/e2e/                   # 3 Playwright specs
├── infra/                       # Terraform root module (network/data/compute/iam/monitoring)
├── deploy/
│   ├── aws/                     # bootstrap.sh, deploy.sh, iam/{4 policies, MFA policy, create-members.sh}
│   ├── ansible/                 # playbook.yml, inventory example, group_vars, app.env.j2
│   └── gcp/                     # legacy Cloud Build config, kept for reference
├── docs/
│   ├── aws/                     # audit, architecture, mapping, plan, roadmap, roles, explainer, IAM plan
│   ├── aws/members/             # the four guides to be updated
│   ├── architecture.md          # GCP design (historical)
│   ├── report.md                # course report
│   └── screenshots/dashboard.png
├── public/assets/               # 474 files, 35 MB — hashed landing assets, do not rename
├── .github/workflows/           # CI.yml, release.yml, checkly.yml
├── Dockerfile, docker-compose.yml, buildspec.yml
├── package.json, package-lock.json, tsconfig.json
├── drizzle.config.ts, next.config.ts, eslint.config.mjs, knip.config.ts
├── lefthook.yml, commitlint.config.ts, vitest.config.ts, playwright.config.ts
└── README.md, HANDOVER.md, AGENTS.md, LICENSE
```

### 1.2 Runtime dependencies (`package.json`)

Next `^16.2.9`, React `^19.2.7`, React DOM `^19.2.7`, TypeScript `^6.0.3`,
Tailwind `^4.3.1`, Clerk (`@clerk/nextjs` `^7.5.2`, `@clerk/localizations`,
`@clerk/ui`), Drizzle ORM `^0.45.2`, `pg` `^8.21.0`, Zod `^4.4.3`,
`@t3-oss/env-nextjs` `^0.13.11`, next-intl `^4.13.0`, LogTape `^2.1.5`,
Sentry `^10.58.0`, `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`
(both `^3.1182.0`), Radix primitives, `lucide-react`, `tailwind-merge`.

`@google-cloud/storage` was **removed** when receipts moved to S3.

Dev: Vitest `^4.1.9`, Storybook `^10.4.6`, Playwright `^1.61.0`, ESLint (antfu)
`^10.5.0`, Knip, Lefthook, commitlint, semantic-release, `@electric-sql/pglite`,
Checkly, Chromatic. `engines.node >= 24`.

Scripts that matter: `dev` (PGLite + `next dev`), `build` (`db:migrate` then
`next build` — needs a reachable DB), `build-local` (in-memory PGLite, used by
CI), `test`, `test:unit` (`vitest run --project unit`), `test:e2e`, `verify`
(`run-p check:types lint test:unit check:i18n`), `db:generate`, `db:migrate`.

### 1.3 Frontend architecture

- **Landing page**: `src/app/[locale]/(marketing)/page.tsx` renders
  `<Home />` + `<HomeRuntime />` from `src/components/Home` (vendored Framer
  export, CSS Modules, 1.6 MB sampled motion data). `(marketing)/layout.tsx`
  imports the design's own reset/theme CSS so it cannot leak into the dashboard.
  Copy has been rewritten for ExpenseHub; brand strings replaced.
- **Dashboard**: `src/app/[locale]/(auth)/dashboard/` — `page.tsx` (summary),
  `expenses/page.tsx` (form + list), Clerk hosted `organization-profile` and
  `user-profile`. Shell in `dashboard/layout.tsx` (`force-dynamic`).
- **Styling**: `src/styles/global.css` holds Tailwind 4 + shadcn tokens, retuned
  to the landing palette (`--primary #3b82f6`, ink `#1d1d1d`, muted `#4d585f`,
  border `#dde5ed`, surface `#edf1f4`), landing fonts imported globally.

### 1.4 Backend / business logic

There is **no REST or GraphQL API**. Writes are Server Actions; reads are Server
Components calling Drizzle directly.

| Concern | File |
|---|---|
| Tenant resolution | `src/features/expenses/ExpenseTenant.ts` — `getExpenseTenant()` returns `{ organizationId, userId, isAdmin }` from Clerk `auth()`; throws when unauthenticated or no active org |
| All expense SQL | `src/features/expenses/ExpenseQueries.ts` — `visibleExpenses()` (admin: org only; member: org **and** owner), `getOrganizationExpenses`, `deleteOrganizationExpense` (admin-only, `id AND organizationId`), `insertOrganizationExpense`, `getOrganizationExpenseSummary` (current month, TypeScript aggregation) |
| Validation | `src/features/expenses/ExpenseValidation.ts` — Zod; **no** `organizationId`/`ownerId` fields |
| Server Actions | `src/features/expenses/ExpenseActions.ts` — `createExpenseAction`, `deleteExpenseAction`; mutate then `revalidatePath` |
| Storage | `src/features/expenses/ReceiptStorage.ts` — S3 upload, `s3://` refs, 15-min presigned GET, tenant prefix check, production fail-closed |
| Health | `src/app/api/health/route.ts` — `select 1`, 200 `{status:'ok',database:'up',uptime,timestamp}` or 503 `{status:'degraded',database:'down',...}` |
| Config | `src/libs/Env.ts` — T3 Env + Zod, each key declared twice (schema + `runtimeEnv`) |
| Logging | `src/libs/Logger.ts` — LogTape JSON lines |
| Routing/auth gate | `src/proxy.ts` — Clerk middleware on `/dashboard*` and `/onboarding*`, next-intl elsewhere |

### 1.5 Authentication and tenancy

Clerk owns users, sessions, organizations and roles. Roles used:
`org:admin`, `org:member` (`src/types/Auth.ts`). Onboarding is
`(auth)/onboarding/organization-selection` with `OrganizationList hidePersonal`.
Known bug: the no-organization redirect builds `/onboarding/organization-selection`
without the locale prefix, so a `/fr/dashboard` user without an org lands on the
English page.

### 1.6 Schema and migrations

`src/models/Schema.ts` defines `expense` (and an unused `todo` from the upstream
boilerplate).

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
```

Migrations: `0000_init-db.sql` (todo), `0001_add-expense-table.sql` (expense +
index), `0002_uneven_famine.sql` (`ADD COLUMN receipt_url text`). No foreign keys
to Clerk ids — they are opaque text, and no cleanup job exists.

### 1.7 Containers and CI

- `Dockerfile` — four stages on `node:24-bookworm-slim`: `dependencies` (`npm ci`)
  → `migrator` (drizzle-kit migrate) → `builder` (`npm run build:next`, publishable
  Clerk key as build arg, placeholder DB/secret) → `runner` (prod deps, `public`,
  `.next`, `EXPOSE 3000`, `npm start`).
- `docker-compose.yml` — `db` (postgres:17-alpine, healthcheck, volume),
  `migrate` (waits for healthy), `app` (`80/3000` internally, waits for migrate
  completion). Requires `.env.local` because `env_file` is mandatory.
- `.github/workflows/CI.yml` — build (`build-local`), static (commitlint on PR,
  `next typegen`, lint, types, knip, i18n), unit (Playwright container), storybook,
  e2e (Chromium + Firefox on CI).
- `release.yml` — semantic-release on `main`. `checkly.yml` — Vercel-shaped
  `deployment_status` trigger; never fires for this deployment.
- `buildspec.yml` — CodeBuild, `AWS_DEFAULT_REGION ap-southeast-2`, arm64 buildx,
  two images, SHA + `latest` tags, pushes to ECR, writes `imageDetail.json`.
- `deploy/ansible/` — playbook ported to EC2 (docker, 2 GB swap, ECR login,
  `app.env` 0600, migrate, run with `awslogs`, poll `/api/health`). **Authored,
  never executed against this host.**

### 1.8 Environment variables (names only)

`CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `DATABASE_URL`,
`S3_BUCKET_NAME`, `AWS_REGION`, `S3_ENDPOINT`, `NEXT_PUBLIC_APP_URL`,
`NEXT_PUBLIC_LOGGING_LEVEL`, `NEXT_PUBLIC_BETTER_STACK_SOURCE_TOKEN`,
`NEXT_PUBLIC_BETTER_STACK_INGESTING_HOST`, `NODE_ENV`, `NEXT_PUBLIC_SENTRY_DSN`,
`NEXT_PUBLIC_SENTRY_DISABLED`, `NEXT_TELEMETRY_DISABLED`, `SITE_URL` (landing
helpers, falls back to `NEXT_PUBLIC_APP_URL`).

Tracked files: `.env` (publishable key only), `.env.production` (commented
placeholders). Ignored: `.env*.local`, `deploy/ansible/secrets.yml`,
`infra/*.tfstate`, `infra/.terraform/`.

---

## 2. AWS infrastructure inspection (read-only)

### 2.1 Compute

| Item | Verified value |
|---|---|
| Instance | `i-0f2e6edab55a68fa9`, `t4g.small`, state **running**, launched 2026-12-01 14:07 UTC |
| AMI / arch | `ami-049f0b21c5271e056`, **arm64** (Ubuntu 24.04, resolved from Canonical's public SSM parameter) |
| Networking | public subnet `subnet-08dfa73956a53a50f` (`10.0.1.0/24`, AZ `ap-southeast-2a`), private IP `10.0.1.191` |
| Public IP | Elastic IP `16.178.254.170` (`eipalloc-0f92300e63e7405ba`) |
| Security group | `sg-094343b59c048dfa2` (`expensehub-web-sg`) |
| IAM profile | `expensehub-ec2-profile` |
| IMDS | `HttpTokens=required` (IMDSv2), `HttpPutResponseHopLimit=2` |
| Root volume | 30 GB `gp3`, **encrypted**, 3000 IOPS, `ap-southeast-2a` |

### 2.2 ECR

| Repo | URI | Scan on push | Tag mutability | Images |
|---|---|---|---|---|
| `expensehub/app` | `<account-id>.dkr.ecr.ap-southeast-2.amazonaws.com/expensehub/app` | true | MUTABLE | **none** (`describe-images` empty) |
| `expensehub/migrator` | `…/expensehub/migrator` | true | MUTABLE | **none** |

Lifecycle policy "keep last 5 images" is defined in Terraform. A local 3.73 GB
migrator image exists on the host from an instance build, but **nothing has been
pushed to ECR** at inspection time.

### 2.3 Network

| Item | Verified value |
|---|---|
| VPC | `vpc-0240716c670d9aac8`, `10.0.0.0/16` |
| Public subnets | `subnet-08dfa73956a53a50f` `10.0.1.0/24` (2a, auto-IP true), `subnet-0a452da0992f5576f` `10.0.2.0/24` (2b, auto-IP true) |
| Private subnets | `subnet-01e0e045dd83f868a` `10.0.11.0/24` (2a), `subnet-079eaf4951d249615` `10.0.12.0/24` (2b) |
| Route tables | `rtb-05d113e0d96d4e2b0` public (local + `0.0.0.0/0` → IGW, associated to both public subnets), `rtb-0d84d47c92fd26fb8` private (local only, associated to both private subnets), `rtb-06dd442a842596360` (local only, no associations) |
| NAT Gateway | **none** |
| Security groups | `expensehub-web-sg` `sg-094343b59c048dfa2` (80, 443 from `0.0.0.0/0`, 3000 from VPC, egress all, **no 22**), `expensehub-rds-sg` `sg-099b298af518765f6` (5432 from web SG only), plus the default SG |
| NACLs | default `acl-02c48261cbb6f72bb`; private `acl-000edf2641b3e37b1` |
| VPC Flow Logs | **none** |

### 2.4 RDS

Engine `postgres` **16.13**, class `db.t4g.micro`, 20 GB `gp3`, encrypted with
CMK, `PubliclyAccessible=false`, `MultiAZ=false`, **`BackupRetentionPeriod=0`**
(free-tier plan forbids >0), SG `sg-099b298af518765f6`, endpoint
`expensehub-db.cxuqae8kuo01.ap-southeast-2.rds.amazonaws.com`. `PreferredBackupWindow`
is reported but unused at retention 0. No custom parameter group (default PG16
group) — so `rds.force_ssl` is **not** enforced.

### 2.5 S3

Bucket `expensehub-receipts-<account-id>`: Block Public Access all four true,
versioning **Enabled**, default encryption **SSE-KMS** with the ExpenseHub CMK,
lifecycle rules `abort-incomplete-multipart-uploads` (7 days) and
`expire-noncurrent-versions` (**90 days**), plus a bucket policy denying
non-TLS requests. No static website hosting.

### 2.6 KMS

CMK `06ef375f-e67a-43fa-9495-079a709c09c3`, alias `alias/expensehub`, enabled.
Used by RDS storage, the EBS root volume and S3 default encryption.
`get-key-rotation-status` rejects aliases (`InvalidArnException`) — query by key
id; rotation is configured in Terraform.

### 2.7 IAM

Role `expensehub-ec2-role`, trust `ec2.amazonaws.com` (`sts:AssumeRole`), created
2026-12-01 13:23 UTC. Inline policy `expensehub-ec2-policy` plus the managed
`AmazonSSMManagedInstanceCore`. The inline policy grants S3 `PutObject`/`GetObject`
on `<bucket>/receipts/*`, `ListBucket` with an `s3:prefix` condition, KMS
`Decrypt`/`GenerateDataKey` restricted by `kms:ViaService`, ECR pull on the two
repos, CloudWatch `CreateLogStream`/`PutLogEvents`, and SSM `GetParameter` on
`parameter/expensehub/*`. **No `s3:DeleteObject`; no access keys anywhere.**

### 2.8 SSM, CloudWatch, SNS, Budgets

- SSM agent `3.3.4793.0`, ping **Online**; all deploys and inspections in this
  project used `ssm send-command` (no SSH, port 22 closed).
- CloudWatch log group `/expensehub/app`, retention **14 days**. Alarms
  `expensehub-app-cpu-high` (CPUUtilization > 80, state OK) and
  `expensehub-app-status-check` (StatusCheckFailed ≥ 1, state OK).
- SNS topic `expensehub-alerts`; email subscription created — **confirmation not
  verified** (cannot be confirmed by the sender).
- Budget `expensehub-monthly`, **15 USD / MONTHLY**, notifications 50/90/100%
  actual and 100% forecasted.

### 2.9 Resources that do **not** exist

Verified empty: CodeBuild projects, CodePipeline pipelines, Lambda functions,
load balancers (`elbv2`), WAFv2 web ACLs, AWS Backup plans, VPC Flow Logs.

---

## 3. Deployment and runtime

### 3.1 The chain as implemented

1. **Source → tarball.** `tar czf` the working tree excluding `node_modules`,
   `.git`, `.next`, `.env.local`, `deploy/ansible/secrets.yml`, Terraform state.
   Uploaded to `s3://expensehub-receipts-<account-id>/receipts/deploy/source.tgz`.
   *The `receipts/` prefix matters*: the instance role can only read that prefix,
   so an artefact under `deploy/` returns **403 Forbidden** — this happened and is
   the reason for the current path.
2. **Secrets → SSM.** `deploy/aws/deploy.sh` writes `app.env` (DB URL, Clerk keys,
   bucket, region, app URL) to the SecureString `/expensehub/app.env` with
   `--overwrite`. Values never appear in a command line or in CloudTrail text.
3. **Trigger → SSM.** `ssm send-command` (document `AWS-RunShellScript`) writes
   `bootstrap.sh` to `/tmp` and launches it with `nohup`, detached, because the
   build outlives SSM's command window. The operator then polls
   `http://<eip>/api/health` (up to 20 min).
4. **Bootstrap on the host** (`deploy/aws/bootstrap.sh`): single-deploy `flock`;
   install `docker.io`, `git`, `curl`, `unzip` and the AWS CLI v2 arm64 bundle if
   missing; create 2 GB swap if absent; fetch the tarball with `aws s3 cp`;
   `aws ecr get-login-password | docker login` (instance role, no password);
   `docker build --target migrator` and `--target runner` (BuildKit only if the
   buildx plugin exists — the host has no buildx, enabling it unconditionally
   breaks every build).
5. **Migrate → run.** The migrator container runs to completion with `app.env`;
   a non-zero exit aborts. Then `docker rm -f expensehub` and
   `docker run -d --restart unless-stopped -p 80:3000 --env-file … --log-driver
   awslogs --log-opt awslogs-group=/expensehub/app`.
6. **Verify.** Poll `/api/health` for 200, which proves the database is reachable,
   not merely that React rendered.

### 3.2 What is actually deployed

| Thing | Reality (verified 2026-12-01 18:28 UTC) |
|---|---|
| Infrastructure (VPC, subnets, SG, NACL, RDS, S3, KMS, ECR, EC2, log group, alarms, budget) | **LIVE** — 42 Terraform-managed resources |
| Images in ECR | **LIVE** — `expensehub/app` ~686 MB, `expensehub/migrator` ~952 MB, `linux/arm64` |
| Container serving the app | **LIVE** — `expensehub`, `Up`, `--restart unless-stopped`, published on `:80` |
| `/api/health` | **LIVE + TESTED** — `{"status":"ok","database":"up"}` from `http://16.178.254.170/api/health` |
| Migrations against RDS | **LIVE + TESTED** — 3 of 3 applied; `public.expense`, `public.todo`, `drizzle.__drizzle_migrations` |
| Database transport | **LIVE (encrypted, unauthenticated)** — TLSv1.3 in `pg_stat_ssl`, `sslmode=no-verify` |
| Ansible playbook | **AUTHORED**, never executed (SSM path is used instead) |
| CodeBuild buildspec | **AUTHORED**, never executed (no CodeBuild project) |

Verification commands, all safe to re-run:

```bash
curl -s http://16.178.254.170/api/health          # {"status":"ok","database":"up",...}
curl -s -o /dev/null -w '%{http_code}\n' http://16.178.254.170/      # 200
curl -s -o /dev/null -w '%{http_code}\n' http://16.178.254.170/fr    # 200
curl -s -o /dev/null -w '%{http_code}\n' http://16.178.254.170/dashboard  # 307 → /sign-in
```

"Reachable" now means these four responses, nothing more: the dashboard has not
been exercised end-to-end with a real Clerk sign-in, and no receipt has been
uploaded through the UI.

### 3.3 Known deploy failures encountered (useful context)

1. `awscli` has no installation candidate on Ubuntu 24.04 arm64 → the original
   user-data `apt-get install` aborted, Docker never installed, cloud-init
   reported `scripts_user` failure. Fixed by installing Docker from apt and the
   AWS CLI v2 bundle separately.
2. SSM `RunShellScript` document worker timed out on the long build; fixed by
   detached `nohup` + health polling.
3. Two concurrent deploys each ran `rm -rf` on the source directory → `getwd: no
   such file or directory`; fixed with a `flock` guard.
4. `DOCKER_BUILDKIT=1` on a host without buildx → every build failed; fixed by
   enabling BuildKit only when `docker buildx version` succeeds.
5. Temporary CLI credentials (`aws login`) expire during a 20-minute poll; the
   deploy script now exits cleanly instead of reporting a false failure.
6. **No TLS to RDS.** `pg_hba.conf` rejected the connection (`no pg_hba.conf
   entry … no encryption`). `psql` negotiated TLS on its own; `node-postgres`
   does not, and drizzle-kit surfaced nothing louder than a non-zero exit.
7. **`sslmode=require` was not enough.** node's `pg-connection-string` treats
   `require` as `verify-full`, so the RDS self-signed CA failed with
   `self-signed certificate in certificate chain`. `sslmode=no-verify` encrypts
   without authenticating. Proper fix: ship the RDS global CA bundle and use
   `verify-full`. Note `no-verify` is a node-postgres extension — `psql` rejects
   it, so manual queries need `?sslmode=require`.
8. **`awslogs-stream-prefix` was rejected by this Docker daemon** (`unknown log
   opt`), so `docker run` aborted *after* migrations had applied. Group and
   region are sufficient.
9. **The i18n middleware swallowed `/api`.** `src/proxy.ts` excluded `_next`,
   `_vercel`, `monitoring` and dotted paths but not `/api`, so next-intl rewrote
   `/api/health` → `/en/api/health` and returned 404 while the route handler sat
   unused in the image. The deploy gate was therefore red against a healthy app.

---

## 4. Frontend → cloud integration

Common path: browser → CloudFront-less HTTP to the EC2 Elastic IP → Next.js
server in the container → Clerk for identity → RDS/S3 on the server side → HTML
or a redirect back.

### 4.1 Example: adding an expense

| Step | What happens | Service | Owner |
|---|---|---|---|
| 1 | User submits the form in `ExpenseForm.tsx` (client component, `useActionState`) | browser | Member 1 (serves the page) |
| 2 | `POST` hits `createExpenseAction` (Server Action); `src/proxy.ts` has already validated the Clerk session | EC2 container | Member 1 |
| 3 | Zod parses `amount`, `category`, `description`, `date`; `organizationId`/`ownerId` are not accepted | app | Member 1 |
| 4 | If a receipt file is present, `getExpenseTenant()` resolves org/user and `saveReceipt()` uploads | **S3** (PutObject, SSE-KMS) | Member 3 |
| 5 | `insertOrganizationExpense()` calls `getExpenseTenant()` again and inserts with session-derived ids | **RDS** | Member 3 |
| 6 | `revalidatePath('/dashboard/expenses')`; state `{status:'success'}`; form resets | EC2 | Member 1 |
| 7 | Logs flow to `/expensehub/app` via `awslogs` | **CloudWatch** | Member 4 |

### 4.2 Example: uploading and later viewing a receipt

| Step | What happens | Service | Owner |
|---|---|---|---|
| 1 | Validation: JPG/PNG/WebP, ≤10 MiB, extension from MIME map | app | Member 3 |
| 2 | Key `receipts/<safeOrgId>/<uuid>.<ext>`; `PutObjectCommand` with `ContentType`; returns `s3://<bucket>/<key>` | **S3** + **KMS** | Member 3 |
| 3 | Reference stored in `expense.receipt_url` | **RDS** | Member 3 |
| 4 | List render calls `resolveReceiptUrl(ref, orgId)`: non-`s3://` passes through, `gs://` returns `null`, foreign prefix returns `null` | app | Member 3 |
| 5 | `getSignedUrl(GetObjectCommand, {expiresIn: 900})` mints a presigned GET | **S3** | Member 3 |
| 6 | Browser opens the URL; after 15 min it returns 403 and the list must be re-rendered | **S3** | Member 3 |
| 7 | Credentials for steps 2 and 5 come from IMDSv2 → instance profile | **IAM** | Member 4 |

Networking governs all of it (Member 2): port 80 reachability, SG-to-SG access to
5432, and the private route table that keeps RDS unreachable from the internet.

---

## 5. Testing and verification

Commands executed for this handoff (local, no AWS mutation):

```
npx vitest run --project unit
  → Test Files  5 passed (5)
  → Tests      30 passed (30)   Duration 2.98s

npm run check:types      → no output (pass)
npm run lint             → 0 errors, 1 warning (dangerouslySetInnerHTML for JSON-LD)
npm run check:i18n       → "No undefined keys found"
npx knip                 → exit 0
npm run build-local      → Compiled successfully; 12/12 static pages generated
```

Test files and counts:

| File | Tests | What it proves |
|---|---|---|
| `src/features/expenses/ExpenseQueries.test.ts` | 9 | Real SQL against in-memory PGlite with the real migrations: admin sees whole org only, member sees own rows, delete scoped by id **and** org, cross-org delete returns false, member delete throws, insert ignores forged ids, summary totals per role and excludes prior month |
| `src/features/expenses/ExpenseActions.test.ts` | 9 | Action layer: success path, hostile `organizationId`/`ownerId` ignored, invalid amounts rejected, receipt saved under session org, upload failure inserts nothing, member delete no-ops, admin delete works, cross-org delete no-ops |
| `src/features/expenses/ReceiptStorage.test.ts` | 7 | MIME rejection, 11 MiB rejection, `receipts/<org>/` key + `s3://` return, foreign-prefix refusal, presigned URL for own prefix, production fail-closed, dev disk fallback |
| `src/app/api/health/route.test.ts` | 3 | 200 with DB up, 503 with DB down, no error text leaked |
| `src/utils/Helpers.test.ts` | 2 | Base URL / helpers |

**Coverage boundaries.** The isolation and storage tests are source-level proof
with a real database engine (WASM Postgres), not proof against the live RDS
instance. No test has been executed against AWS. Playwright E2E exists but was
**not** run (needs a Chromium download and a real Clerk key); the specs were
rewritten to assert structure (`h1` visible, `lang` attribute) instead of copy.

Mutation evidence: removing the `organizationId` predicate from the admin branch,
member branch or delete makes the corresponding tests fail — recorded when the
suite was written, and reproducible by editing `ExpenseQueries.ts` temporarily.

---

## 6. Status classification

| Item | Status | Basis |
|---|---|---|
| VPC, 4 subnets, IGW, 2 route tables, 2 SGs, private NACL | **LIVE** | `describe-*` |
| No NAT Gateway | **LIVE (deliberate absence)** | `describe-nat-gateways` empty |
| EC2 `t4g.small`, arm64 AMI, encrypted 30 GB gp3, EIP, IMDSv2 | **LIVE** | `describe-instances`, `describe-volumes`, `describe-addresses` |
| IAM instance role + inline least-privilege policy + SSM core | **LIVE** | `get-role`, `list-role-policies` |
| SSM connectivity | **LIVE + TESTED** | agent Online; every deploy/inspection used `send-command` |
| ECR repositories + scan + lifecycle | **LIVE** | `describe-repositories` |
| Images pushed to ECR | **LIVE** | `describe-images`: app ~686 MB, migrator ~952 MB |
| Container running, `/api/health` 200 | **LIVE + TESTED** | 200 `{"status":"ok","database":"up"}` |
| Schema migrations applied to RDS | **LIVE + TESTED** | 3 of 3; `expense`, `todo`, `drizzle.__drizzle_migrations` |
| End-to-end sign-in and receipt upload through the UI | **PENDING** | not exercised; only HTTP reachability proven |
| RDS PG 16.13 `db.t4g.micro`, private, KMS-encrypted | **LIVE** | `describe-db-instances` |
| Automated RDS backups / PITR | **PENDING (blocked)** | retention 0, free-tier restriction |
| Manual snapshot/restore drill | **PENDING** | never executed |
| S3 bucket with BPA, SSE-KMS, versioning, lifecycle, TLS-only policy | **LIVE** | `s3api` calls |
| Receipt upload against the live bucket | **PENDING** | app serves, but no upload exercised through the UI |
| Receipt behaviour (validation, prefix, expiry) | **TESTED** | 7 unit tests |
| KMS CMK with rotation | **LIVE** (rotation set in Terraform) | `describe-key` |
| CloudWatch log group + 2 alarms | **LIVE** | `describe-log-groups`, `describe-alarms` |
| SNS topic + email subscription | **PARTIAL** | subscription confirmation unverified |
| Budget `expensehub-monthly` $15 with 50/90/100% | **LIVE** | `describe-budgets` |
| GitHub Actions CI | **AUTHORED + TESTED locally** | `npm run verify` green; remote run not verified |
| CodeBuild buildspec | **AUTHORED** | no project exists |
| Ansible playbook | **AUTHORED** | never executed |
| Per-member IAM users/groups/policies | **AUTHORED** | `deploy/aws/iam/`, not created |
| CodePipeline, Lambda, ALB, WAF, Flow Logs, AWS Backup | **PENDING** | `list-*`/`describe-*` empty |
| ALB + Auto Scaling | **PENDING** | cost decision |
| Tenant isolation and IDOR protection | **TESTED** | 18 tests |

---

## 7. Four-member responsibility mapping

Technical ownership only — this does **not** claim four people implemented it
independently.

| Member | Owns | Live evidence | Not done |
|---|---|---|---|
| **1 — Compute & containers** | EC2, AMI, instance type/architecture, EBS root, Dockerfile stages, ECR repos, image build path, container lifecycle, health-based deploy verification | instance running, AMI resolved, ECR repos exist, deploy scripts in `deploy/aws/` | images not pushed, container not serving, SHA tags unused, Auto Scaling absent |
| **2 — Networking & security** | VPC, subnets, AZ placement, IGW, route tables, SG rules, NACL, (ALB/WAF/TLS) | VPC/subnets/routes/SGs/NACL verified; no NAT | ALB, WAF, Flow Logs, TLS/domain, narrowed egress, NACL narrowed to public /24s |
| **3 — Database, storage & encryption** | RDS config, schema/migrations, Drizzle integration, S3 receipts, KMS, EBS encryption, backup/recovery | RDS live and private, S3 live with all controls, KMS live, 30 tests green | snapshot/restore drill, AWS Backup, `rds.force_ssl`, live receipt round-trip |
| **4 — DevOps, IAM & monitoring** | IAM roles/policies, SSM admin path, CloudWatch logs/alarms, SNS, Budgets, CI, CodeBuild/Pipeline, Lambda, Ansible | role + inline policy, SSM working, log group, 2 alarms, SNS topic, budget | CodeBuild project, CodePipeline, Lambda, dashboard, Ansible execution, per-member IAM users |

**Handoffs.** Member 1 hands a running host and an image to everyone; Member 2
hands reachability and the SG boundary that makes RDS private; Member 3 hands the
data and the isolation rules; Member 4 hands identity, logs and cost control.
Concretely: `compute.tf` consumes the subnet/SG from `network.tf`; `data.tf`
attaches `rds-sg` and needs the private subnets; `iam.tf` grants the instance the
S3 prefix and ECR pull that Members 1 and 3 depend on.

---

## 8. Conflicts, outdated claims and unknowns

| # | Conflict / unknown | Reality | Action for the guide author |
|---|---|---|---|
| 1 | Guides may say images are in ECR | `describe-images` empty | Mark **PENDING** until a push is verified |
| 2 | Guides may say the app is deployed | `/api/health` returned nothing at inspection | Say "infrastructure live, application not yet serving" |
| 3 | `MEMBER_4` previously said the budget did not exist (`count = 0`) | Budget `expensehub-monthly` **exists** | Correct to LIVE |
| 4 | `MEMBER_4` previously implied alarms were inert | Both alarms exist and are wired to `expensehub-alerts` | Note subscription confirmation is unverified |
| 5 | `buildspec.yml` documented as `ap-south-1` | Fixed to `ap-southeast-2` | Guides must say Sydney |
| 6 | Migration plan §3 documents NACL 5432 from the two public /24s | Applied NACL allows 5432 from the whole `10.0.0.0/16` | Flag as *broader than design*, hardening pending |
| 7 | Plan documents `web-sg` egress as 443 + 5432 | Applied egress is allow-all | Flag as pending hardening |
| 8 | Plan §5 promised a custom RDS parameter group with `rds.force_ssl` | Default PG16 group; TLS to DB unenforced | Mark pending; do not claim encrypted DB transport |
| 9 | Plan §6 documents 30-day noncurrent expiry | Applied lifecycle is **90 days** | Use 90 |
| 10 | Earlier docs claimed 7-day RDS backups | Retention is **0** (free-tier plan) | Never claim automated backups |
| 11 | Guides describe a QEMU laptop build + push | Abandoned; builds run on the instance | Describe the current path |
| 12 | Terraform `compute.tf` user-data was edited after the instance was created | Code and live instance differ; `terraform plan` will show a **replacement** | Do not run `terraform apply` without accepting a new instance id |
| 13 | `deploy/ansible/` vs `deploy/aws/` | Ansible authored, SSM executed | Say "authored, not executed" |
| 14 | Clerk secret in git history (`411bafd`, `3384bfb`) | Value rotated; still in history | Mention rotation; do not claim the history is clean |
| 15 | SNS email subscription | Cannot be verified from the sender | Mark unverified |
| 16 | Account id | Deliberately masked here | Do not print it in the guides |
| 17 | Root/operator identity | Full account access; SCP denies some APIs in `ap-south-1` | Note least-privilege applies to the instance role, not the operator |
| 18 | Playwright E2E | Never executed (no Chromium, needs real Clerk key) | Do not claim E2E results |
| 19 | Cost | Cost Explorer returned $0 / `DataUnavailableException` for Dec 1–2; free-tier plan with $140 credits | Report $0 recorded, estimates separate |
| 20 | Dashboard screenshot in `docs/screenshots/dashboard.png` | Shows the previous design | Do not present it as current UI |

**Not inspected / not verifiable from here:** SNS subscription confirmation
state, actual CloudTrail events, whether the email inbox received anything,
Terraform state drift beyond the known `user_data` change, and any resource in
regions other than `ap-southeast-2`.

---

## 9. Reference commands

```bash
# credentials (short-lived; no keys on disk)
eval "$(aws configure export-credentials --format env)"

# compute
aws ec2 describe-instances --region ap-southeast-2 --instance-ids i-0f2e6edab55a68fa9
aws ec2 describe-volumes --region ap-southeast-2 \
  --filters Name=attachment.instance-id,Values=i-0f2e6edab55a68fa9
aws ec2 describe-addresses --region ap-southeast-2

# registry
aws ecr describe-repositories --region ap-southeast-2
aws ecr describe-images --region ap-southeast-2 --repository-name expensehub/app

# network
aws ec2 describe-vpcs --region ap-southeast-2 --vpc-ids vpc-0240716c670d9aac8
aws ec2 describe-subnets --region ap-southeast-2 --filters Name=vpc-id,Values=vpc-0240716c670d9aac8
aws ec2 describe-route-tables --region ap-southeast-2 --filters Name=vpc-id,Values=vpc-0240716c670d9aac8
aws ec2 describe-security-groups --region ap-southeast-2 --group-ids sg-094343b59c048dfa2 sg-099b298af518765f6
aws ec2 describe-network-acls --region ap-southeast-2 --filters Name=vpc-id,Values=vpc-0240716c670d9aac8

# data
aws rds describe-db-instances --region ap-southeast-2 --db-instance-identifier expensehub-db
aws s3api get-public-access-block --bucket expensehub-receipts-<account-id>
aws s3api get-bucket-encryption --bucket expensehub-receipts-<account-id>
aws s3api get-bucket-lifecycle-configuration --bucket expensehub-receipts-<account-id>
aws kms describe-key --region ap-southeast-2 --key-id alias/expensehub

# operations
aws iam get-role --role-name expensehub-ec2-role
aws iam get-role-policy --role-name expensehub-ec2-role --policy-name expensehub-ec2-policy
aws ssm describe-instance-information --region ap-southeast-2
aws logs describe-log-groups --region ap-southeast-2 --log-group-name-prefix /expensehub
aws cloudwatch describe-alarms --region ap-southeast-2
aws sns list-subscriptions-by-topic --region ap-southeast-2 --topic-arn <topic-arn>
aws budgets describe-budgets --account-id <account-id>

# deploy (operator side; mutating)
SOURCE_URL=s3://expensehub-receipts-<account-id>/receipts/deploy/source.tgz \
  ./deploy/aws/deploy.sh latest

# local verification (safe)
npm run verify
npx vitest run --project unit
npm run build-local
```

---

### Final note for the guide author

Three rules keep these guides honest:

1. **LIVE ≠ working.** A resource existing and an application serving are two
   different claims; today the infrastructure is live and the application is not
   yet reachable.
2. **A script is not a deployment.** `buildspec.yml` and the Ansible playbook are
   authored and unexecuted; describe them that way.
3. **Label every gap with the reason** — cost (ALB/ASG/WAF), platform restriction
   (RDS retention 0), or scope (Lambda, CodePipeline) — instead of omitting it.
