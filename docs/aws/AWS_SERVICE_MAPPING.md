# AWS service mapping — ExpenseHub GCP → AWS

| Document | Scope | Status | Last verified | Code baseline |
| --- | --- | --- | --- | --- |
| `AWS_SERVICE_MAPPING.md` | Service-by-service mapping, app-code deltas, IAM, deploy artifacts | Phase 0 (plan only; no resources created) | 2026-12-01 | commit `9b77168` (`main`, 200 commits, 167 tracked files) |

Verified against `/tmp/opencode/expensehub-facts.md` and read-only inspection of the files named below. No npm/docker/aws/network command was run; the app was never executed (`node_modules` absent). Anything not in the fact base is marked **to be confirmed**. Cost figures are the fact base's approximate ap-south-1 on-demand estimates before free tier.

## Mapping principle

- One row per concern; the provider boundary stays narrow: **only `src/features/expenses/ReceiptStorage.ts` touches object storage**.
- No new GCP/AWS abstraction layer, no generic "storage interface": swap the one module, keep its callers (`ExpenseActions.ts`) unchanged.
- Region is a Phase 2 decision: recommend `ap-south-1` (cheaper, lower latency for an India-based project) vs CLI default `ap-southeast-2` (~15–25% higher). Account id omitted everywhere.

## Master mapping

| Concern | GCP today | AWS target | Why this target | Repo files affected |
| --- | --- | --- | --- | --- |
| VM | Compute Engine `e2-micro` in `us-central1-a`, 1 GB RAM + 2 GB swap (playbook) | EC2 `t4g.small` (or `t4g.micro`) in a public subnet, 2 AZs | Cheapest arm64 host that runs the existing Docker shape; `$12/mo` (`$6` micro) | `deploy/ansible/playbook.yml`, `inventory.ini.example` |
| OS/AMI | Debian 12 on Compute Engine (per `docs/architecture.md`); the playbook only assumes an `apt`/`docker.io` Debian-family host | Ubuntu 24.04 arm64 AMI | Matches `engines.node >= 24` and arm64 price point | `deploy/ansible/playbook.yml` (docker install task) |
| Network | GCE network in `us-central1`; subnet CIDR **to be confirmed**; Cloud SQL reached by private IP | VPC `10.0.0.0/16`, two AZs, public subnet for app, private subnets for RDS, IGW + route tables | Smallest topology that keeps the DB private without NAT | `inventory.ini.example` (`db_private_ip`), new Terraform (Phase 2) |
| Firewall | IAP tunneled SSH, port 22 never open (inventory comment); other rules **to be confirmed** | `web-sg`: 80/443 from `0.0.0.0/0`, no 22; `rds-sg`: 5432 from `web-sg` only; NACL for private subnets (Unit VI artefact) | Same least-privilege posture, explicit security groups replace implicit GCE rules | `deploy/ansible/inventory.ini.example`, new Terraform |
| Admin access | IAP `ProxyCommand` + `gcloud compute ... ssh`, `~/.ssh/google_compute_engine` key | `aws ssm start-session --target <instance-id>`; port 22 closed | No inbound admin port, no SSH key distribution; `AmazonSSMManagedInstanceCore` on the instance role | `inventory.ini.example`, `deploy/ansible/README.md` |
| Database | Cloud SQL for PostgreSQL, user `expensehub`, private IP, password in Vault | RDS PostgreSQL 16 `db.t4g.micro`, private subnets, `publicly accessible = false`, encrypted with CMK, backups 7 days | Managed Postgres keeps Drizzle/pg untouched; `$12–15/mo` incl. 20 GB | `app.env.j2`, `group_vars/expensehub.yml`, `inventory.ini.example` |
| Block storage | GCE boot disk **to be confirmed**; 2 GB swap file created by playbook | EBS gp3 20–30 GB (`$1.6–2.5/mo`); keep the 2 GB swap task for `t4g.micro` | Direct analogue; swap protects Node against OOM on small instance | `deploy/ansible/playbook.yml` (fallocate/swap/fstab tasks) |
| Object storage | Private GCS bucket `<project>-receipts`; `gs://` refs in `receipt_url`; V4 signed GET, 15 min; ADC | One private S3 bucket, Block Public Access on, SSE-KMS, versioning, TLS-only bucket policy, lifecycle for stale receipts; presigned GET 15 min | One-module swap; same object key `receipts/<orgId>/<uuid>.<ext>`; `<$1/mo` for 5 GB | `src/features/expenses/ReceiptStorage.ts`, `package.json`, `package-lock.json`, `src/libs/Env.ts`, env files |
| Image registry | Artifact Registry `us-central1-docker.pkg.dev/$PROJECT_ID/expensehub/{app,migrator}:latest` | ECR repos `expensehub/app` + `expensehub/migrator` (or one repo, two tags), `<account>.dkr.ecr.<region>.amazonaws.com/...`; `$0.10–0.20/mo` | Same two-image deploy, registry auth from the instance role | `deploy/cloudbuild.yaml`, `group_vars/expensehub.yml`, `playbook.yml` |
| Image builds | Cloud Build `deploy/cloudbuild.yaml`, `gcr.io/cloud-builders/docker`, 1800 s | CodeBuild `buildspec.yml`, arm64 buildx, two images or one image two tags, push to ECR; `$0.25–1/mo` | Same Dockerfile targets (`migrator`, `runner`) and build-arg; no app rebuild logic | `deploy/cloudbuild.yaml` → new `buildspec.yml`; `Dockerfile` unchanged |
| CI/CD orchestration | GitHub Actions `CI.yml`, `release.yml`, `checkly.yml`; Cloud Build builds; Ansible deploys | GitHub Actions stays; CodeBuild builds; Ansible over SSM deploys; CodePipeline optional (Phase 6) | Keep the verified CI jobs; only swap the build+push step | `.github/workflows/CI.yml` (build step if touched), new `buildspec.yml`, `deploy/ansible/*` |
| Machine identity | GCE service account / Application Default Credentials; `roles/storage.objectAdmin` | IAM instance profile with the policy in §6; SDK v3 default credential chain, **no keys** | Same keyless pattern; scope narrowed to one bucket prefix + ECR + logs | `ReceiptStorage.ts` (client construction), `playbook.yml` (registry auth task) |
| Log aggregation | LogTape + Better Stack env vars (`NEXT_PUBLIC_BETTER_STACK_*`); no GCP logging in facts | CloudWatch Logs group via `awslogs` driver or agent; `$1–2/mo` | Native EC2 log sink; keeps app logging code intact | `docker-compose.yml` (optional `logging` stanza), deploy config |
| Metrics/alarms | None in GCP facts (Checkly is an external synthetic monitor) | 2 CloudWatch alarms (CPU, 5xx/unhealthy), one dashboard | Minimal observability that maps to the deploy verification gate | New Terraform/monitoring config (Phase 6) |
| Budgets | None in facts | AWS Budgets alerts at 50/90/100% of the monthly cap | Guardrail for the `$22–30/mo` baseline | Terraform/console config (Phase 6) |
| Secrets on the host | Ansible Vault `secrets.yml` → `app.env` mode `0600` in `/opt/expensehub` (0700) | Ansible Vault retained; SSM Parameter Store optional | Same encrypted-at-rest file flow; no app change | `secrets.yml.example`, `templates/app.env.j2`, `playbook.yml` |
| DNS/TLS | **to be confirmed** — no DNS/TLS config in repo; `NEXT_PUBLIC_APP_URL` is boilerplate `https://react-saas.com` | Caddy/nginx on the host on :80→:3000; ACM only when a domain exists, otherwise HTTP (documented) | No domain is verified, so TLS is a documented Phase 5/7 step | `.env.production`, `app.env.j2`, deploy README |
| End-user identity | Clerk ^7.5.2 orgs/roles; `auth()` → `{userId, orgId, orgRole}` | **Clerk unchanged** — no Cognito, no migration of users/orgs | Out of scope; every tenant-scoped query already depends on Clerk | none |
| Error monitoring | Sentry ^10.58.0 (`instrumentation*.ts`) | **Sentry unchanged (optional)** | Independent of hosting; no replacement needed | none for this mapping |

## Application code changes

### 1. `src/features/expenses/ReceiptStorage.ts` — the only provider-coupled module

Current: `Storage` from `@google-cloud/storage`, `gcsPrefix = 'gs://'`, ADC, `.save()`, `.getSignedUrl({version:'v4', action:'read', expires})`, local fallback under `public/uploads/receipts/`.
Required: S3 SDK v3 client (lazy singleton), `s3://` refs, `PutObjectCommand`, `getSignedUrl(s3, GetObjectCommand, {expiresIn: 900})`. **Keep** `validateReceipt` (JPG/PNG/WebP via `File.type`, 10 MiB), `toSafeOrganizationId`, the `receipts/<safeOrgId>/` prefix refusal in `resolveReceiptUrl`, and the local-disk fallback for development — but **refuse the fallback in production** (today `.env.production` with bucket unset writes to publicly served `public/uploads/`).

```ts
// before
import { Storage } from '@google-cloud/storage';
const gcsPrefix = 'gs://';
await getStorage().bucket(Env.GCS_BUCKET_NAME).file(objectName)
  .save(contents, { contentType: receipt.type, resumable: false });
return `${gcsPrefix}${Env.GCS_BUCKET_NAME}/${objectName}`;
// resolve: .getSignedUrl({ version:'v4', action:'read', expires: Date.now()+900_000 })
```
```ts
// after
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
const s3Prefix = 's3://';
if (!Env.S3_BUCKET_NAME && process.env.NODE_ENV === 'production')
  throw new Error('Receipt storage is not configured');
await s3.send(new PutObjectCommand({ Bucket: Env.S3_BUCKET_NAME,
  Key: objectName, Body: contents, ContentType: receipt.type })); // SSE-KMS via bucket policy
return `${s3Prefix}${Env.S3_BUCKET_NAME}/${objectName}`;
// resolve: if (!url.startsWith(s3Prefix)) return url; keep prefix check;
// getSignedUrl(s3, new GetObjectCommand({ Bucket, Key: objectName }), { expiresIn: 900 })
```

Existing DB rows contain `gs://…`; after cutover the new resolver passes them through unchanged. Handling of legacy refs is **to be confirmed** in Phase 1 (no backfill job exists in the repo).

### 2. `src/libs/Env.ts` — schema **and** `runtimeEnv`

```ts
// before: server
GCS_BUCKET_NAME: z.string().optional(),
// runtimeEnv
GCS_BUCKET_NAME: process.env.GCS_BUCKET_NAME,
```
```ts
// after: server (add all three to runtimeEnv too — T3 Env throws otherwise)
S3_BUCKET_NAME: z.string().optional(),
S3_ENDPOINT: z.string().optional(),   // local testing only (e.g. LocalStack)
AWS_REGION: z.string().optional(),    // only if the SDK needs an explicit region
```
No change to Clerk, `DATABASE_URL`, client keys or `NODE_ENV`.

### 3. `package.json` / `package-lock.json`

```diff
- "@google-cloud/storage": "^8.2.0",
+ "@aws-sdk/client-s3": "^3.<pin at install>",
+ "@aws-sdk/s3-request-presigner": "^3.<pin at install>",
```
SDK v3 picks up the instance-role credentials through its default chain and signs requests automatically — **no access keys, no key file**. Regenerate `package-lock.json` with npm (not hand-edited); `knip` must see both packages used. Exact SDK v3 version **to be confirmed** at install (not in the fact base).

### 4. `src/app/api/health/route.ts` — new

There is no `src/app/api/` today and no health endpoint. Adds the probe target for an ALB target group (deferred) and for deploy verification; the Ansible poll can move from `http://localhost/` to `/api/health`.

```ts
import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
export function GET() {
  return NextResponse.json({ status: 'ok' }, { status: 200 });
}
```

### 5. Env files — `.env`, `.env.production`, `deploy/ansible/templates/app.env.j2`

```diff
- # GCS_BUCKET_NAME=your-receipts-bucket        (.env.production)
+ # S3_BUCKET_NAME=your-receipts-bucket
+ # AWS_REGION=ap-south-1                       # Phase 2 decision
+ # S3_ENDPOINT=http://localhost:4566           # optional, local only
- NEXT_PUBLIC_APP_URL=https://react-saas.com   (.env.production, boilerplate leftover)
+ NEXT_PUBLIC_APP_URL=https://<real-domain>    # affects sitemap.ts, robots.ts, metadata
- GCS_BUCKET_NAME={{ gcs_bucket }}             (app.env.j2)
+ S3_BUCKET_NAME={{ s3_bucket }}
```
`.env` has no bucket var today; add only if local receipts should go to S3. The `DATABASE_URL` in `.env` stays for local dev; the production one comes from `app.env.j2` (RDS endpoint).

### 6. `docker-compose.yml` and `Dockerfile`

- Dockerfile: **no change** — same four targets (`dependencies`, `migrator`, `builder`, `runner`), same `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` build arg, placeholder secrets, `EXPOSE 3000`, `npm run start`.
- Compose: rename any bucket env to `S3_BUCKET_NAME`, optionally add `S3_ENDPOINT`, and optionally add the `awslogs` driver stanza below to send container logs to CloudWatch. Keep `db`/`migrate`/`app` order, healthcheck, `80`/`3000` port mapping and `.env.local` requirement.

```yaml
app:
  logging:                       # optional; awslogs driver or agent
    driver: awslogs
    options:
      awslogs-group: /expensehub
      awslogs-region: ${AWS_REGION}
      awslogs-stream-prefix: app
```
Compose is the local path; the EC2 deploy is driven by Ansible, which is unchanged in shape.

## Environment variable transition

| Variable | Current | New | Scope | Notes |
| --- | --- | --- | --- | --- |
| `GCS_BUCKET_NAME` | optional server var | — | `Env.ts`, `.env.production`, `app.env.j2` | Removed; no GCS references remain |
| `S3_BUCKET_NAME` | — | optional server var | same three files + `inventory.ini.example` | Unset ⇒ local fallback only in development |
| `S3_ENDPOINT` | — | optional server var | `Env.ts`, `.env`, compose | Local S3 emulation only; must not be set in production |
| `AWS_REGION` | — | optional server var | `Env.ts`, `app.env.j2`, compose `awslogs` | Only if SDK needs explicit region; matches ECR/RDS/S3 region |
| `NEXT_PUBLIC_APP_URL` | `https://react-saas.com` (wrong) | real domain or `http://<host>` | `.env.production` | Fix required in Phase 1; used by `sitemap.ts`, `robots.ts`, metadata |
| `DATABASE_URL` | local PGLite / `db:5432` | RDS endpoint in `app.env.j2` | `.env`, compose, `app.env.j2` | Value changes, name does not |
| `CLERK_SECRET_KEY` / `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Vault → `app.env` | unchanged | `app.env.j2`, `secrets.yml` | Rotate the key leaked in history (commits `411bafd`, `3384bfb`); rotation **unconfirmed** |
| `NEXT_PUBLIC_BETTER_STACK_*` | client logging env | unchanged | `Env.ts` | Kept unless log aggregation moves fully to CloudWatch |
| `NODE_ENV` | shared | unchanged | `Env.ts`, `app.env.j2` | Drives the production fallback refusal |

## IAM permission matrix

Instance role attached to the EC2 profile; all permissions are least-privilege to the named resources.

| Action | Resource | Purpose |
| --- | --- | --- |
| `s3:PutObject` | `arn:aws:s3:::<bucket>/receipts/*` | Upload receipts from `saveReceipt()` |
| `s3:GetObject` | `arn:aws:s3:::<bucket>/receipts/*` | Presigned GET via `resolveReceiptUrl()` |
| `s3:DeleteObject` | `arn:aws:s3:::<bucket>/receipts/*` | Cleanup of stale receipts (lifecycle/operator) |
| `s3:ListBucket` (optional) | `arn:aws:s3:::<bucket>` | Only if a prefix listing is actually needed; not used by current code |
| `kms:Decrypt` | `<cmk-arn>` | Read SSE-KMS encrypted objects |
| `kms:GenerateDataKey` | `<cmk-arn>` | Upload SSE-KMS encrypted objects (RDS storage encryption is handled by the RDS service, not this role) |
| `ecr:GetAuthorizationToken` | `*` (account-level action) | `aws ecr get-login-password` on the host |
| `ecr:BatchGetImage`, `ecr:GetDownloadUrlForLayer` | ECR repo ARNs for `expensehub/app`, `expensehub/migrator` | Pull images during Ansible deploy |
| `logs:CreateLogStream`, `logs:PutLogEvents` | CloudWatch log group ARN | Container/agent log delivery |
| `AmazonSSMManagedInstanceCore` (AWS-managed) | attached policy | `aws ssm start-session`; replaces IAP SSH |

Trust policy (7 lines):

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": "ec2.amazonaws.com" },
    "Action": "sts:AssumeRole"
  }]
}
```

**No long-lived access keys anywhere** — not in `.env*`, not in Ansible Vault, not in GitHub secrets, not in the repo history. Exact ARNs are Terraform outputs in Phase 2 (**to be confirmed** before apply).

## Deployment artifact mapping

| GCP artifact | AWS replacement | Concrete repo change |
| --- | --- | --- |
| `deploy/cloudbuild.yaml` (two docker build steps, 1800 s) | `buildspec.yml` for CodeBuild: arm64 buildx, build `--target=migrator` and `--target=runner`, push both to ECR | New `buildspec.yml`; delete or archive `cloudbuild.yaml`; pass Clerk publishable key as env/build-arg exactly as today |
| Artifact Registry path in `group_vars/expensehub.yml` (`artifact_repo`, `app_image`, `migrator_image`) | `<account>.dkr.ecr.<region>.amazonaws.com/expensehub/app:<tag>` and `.../migrator:<tag>` (or one repo, two tags) | Replace the `artifact_repo` derivation; keep `image_tag: latest` from `inventory.ini.example` |
| `gcloud auth configure-docker <region>-docker.pkg.dev` (playbook) | `aws ecr get-login-password --region <region> | docker login --username AWS --password-stdin <registry>` | Swap the playbook task; token comes from the instance role, so nothing secret is stored |
| `ansible_ssh_common_args` IAP `ProxyCommand` + `gcloud compute start-iap-tunnel` + `~/.ssh/google_compute_engine` | `aws ssm start-session --target <instance-id>` | Drop SSH key and ProxyCommand vars from `inventory.ini.example`; keep `StrictHostKeyChecking` only if any SSH remains (it should not) |
| `inventory.ini.example` vars `gcp_project`, `gcp_region`, `gcs_bucket`, `db_private_ip` | `aws_region`, `s3_bucket`, `rds_endpoint`, plus `instance_id` | Rename vars; `app.env.j2` builds `DATABASE_URL` from `rds_endpoint` instead of `db_private_ip` |
| `deploy/ansible/secrets.yml` (Ansible Vault) | Ansible Vault retained; SSM Parameter Store optional | **Retained** because the playbook already writes `app.env` (0600) and the team knows the flow. SSM Parameter Store is optional if central rotation/audit is wanted, but it adds a fetch task and an extra IAM permission. Trade-off: Vault is simpler and offline-friendly; SSM gives audit and no local encrypted file, at the cost of new moving parts. |
| Ansible health poll `http://localhost/` | `http://localhost/api/health` | One-line change once the new route exists |

## Optional AWS services — verdicts

| Service | Verdict | Academic value | Added monthly cost | Condition to revisit |
| --- | --- | --- | --- | --- |
| ALB | Defer (Phase 7) | Only honest target-group/health-check demo | `$18–22` | When load balancing or a real health target is being assessed |
| ASG | Defer (Phase 7) | Scale-out demo paired with ALB | no fixed cost beyond instances | Same as ALB |
| Lambda | Reject (as VPC Lambda) | Monthly report demo | not in baseline estimate | If a scheduled report is required — use EventBridge Scheduler → internal API route instead, no VPC Lambda |
| KMS | Adopt | SSE-KMS + encrypted RDS storage; CMK policy demo | `~$1` | Already in target design |
| CloudFront | Document only | CDN/cache demo | `$1–3` | When a domain with static assets exists |
| WAF | Document only | Edge security rules demo | `$6–7` | When a public domain needs L7 filtering |
| CodePipeline | Defer (Phase 6) | GitHub → CodeBuild → deploy visual pipeline | `$1` | When GitHub Actions build/push should be replaced |
| SES | Document only | Transactional email demo | not estimated | If the app gains email (no email feature today) |
| AWS Backup | Defer | Centralized backup vault demo | not estimated | If RDS 7-day automated backups are insufficient |
| NAT Gateway | Reject | — | `$33` | Only if a private-subnet workload needs internet egress; app does not |
| ECS/Fargate | Reject (evaluate, do not adopt) | Container orchestration alternative | `~$18` | If the VM/AMI learning objective is dropped |
| Route 53 | Defer | Domain/DNS hands-on | not estimated | When a real domain is chosen (Phase 5/7) |
| ACM | Defer | Managed certificate for TLS | free with ALB/CloudFront (not in baseline) | Same as Route 53; until then document HTTP-only |

Baseline (before free tier): EC2 `$12` (`$6` micro) + EBS `$1.6–2.5` + RDS `$12–15` + S3 `<$1` + ECR `$0.10–0.20` + CodeBuild `$0.25–1` + CloudWatch `$1–2` + KMS `$1` ≈ **`$22–30/mo`**, ≈ `$2–5` inside the 12-month free tier.

## What stays exactly the same (safety story)

| Unchanged item | Why it limits risk |
| --- | --- |
| Clerk auth, organizations, `hidePersonal`, hosted profile components | Identity data is not migrated; no Cognito or user-table rewrite |
| `src/features/expenses/ExpenseTenant.ts` (only source of `organizationId`/`ownerId`/role) | The tenant boundary is untouched — the highest-risk module stays byte-identical |
| `src/features/expenses/ExpenseQueries.ts` (`visibleExpenses` scoping) | All reads/writes stay org-scoped; no new cross-tenant query surface |
| `src/features/expenses/ExpenseValidation.ts` (Zod, no org/owner fields) | Input validation and the "org id never from form data" invariant are preserved |
| `src/models/Schema.ts`, `migrations/0000–0002`, `drizzle.config.ts` | No schema/data migration in the app; only the DB endpoint in `DATABASE_URL` changes. Caveat: no test touches expenses/DB today |
| `Dockerfile` four-stage shape, `npm run start`, build-arg | CI and the Ansible deploy keep building the same targets; no image semantics change |
| Tests: Vitest unit/UI, Playwright `Sanity/I18n/Visual`, Storybook single story | Existing baselines remain comparable; migration changes only the storage module, which has no test today |
| Server Actions in `ExpenseActions.ts`, `revalidatePath` calls, i18n copy | UI behaviour and user-visible copy are unchanged |

## Out of scope

- New product features (edit/update, pagination, filtering, audit trail, export) — no feature work in a hosting migration.
- Rate limiting and handled tenant errors — existing gap, tracked separately in Phase 1.
- Sentry PII settings (`sendDefaultPii: true`, Replay unmasked, `tracesSampleRate: 1`) — Phase 1 fix, not provider coupling.
- Checkly/Chromatic/Codecov boilerplate cleanup (`repoUrl`, `CHECKLY_*`, Vercel `deployment_status` trigger) — external services, not AWS mapping.
- `HANDOVER.md` refresh (stale repo URL, Node 22, upload TODO) — documentation debt, Phase 9.
- `todo` table removal and FK/cleanup for Clerk ids (orphan rows and objects) — schema change, deliberately excluded.
- Magic-byte validation / image re-encode of receipts — hardening, not an AWS concern.
- Legacy `gs://` row backfill — undecided; needs a Phase 1 decision (see §1).
- Creating or modifying any AWS resource — every mutating action needs explicit user approval (Phase 2+).

## Links

- [../architecture.md](../architecture.md) — current GCP architecture
- [../report.md](../report.md) — audit report
- [REPOSITORY_AUDIT.md](REPOSITORY_AUDIT.md) — repository inventory
- [CURRENT_ARCHITECTURE.md](CURRENT_ARCHITECTURE.md) — as-is architecture
- [AWS_MIGRATION_PLAN.md](AWS_MIGRATION_PLAN.md) — migration plan
- [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) — phase spine
