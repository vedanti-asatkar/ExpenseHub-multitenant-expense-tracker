# ExpenseHub — AWS Migration Plan (Phase 0)

| Field | Value |
|---|---|
| Document | AWS migration plan — target architecture, execution order, cost and controls |
| Scope | Moving the unchanged ExpenseHub application from GCP (Compute Engine + Cloud SQL + Cloud Storage + Artifact Registry/Cloud Build) to AWS, in the `ap-south-1`/`ap-southeast-2` region pair under discussion |
| Status | **Phase 0 — plan complete.** No AWS resource exists yet; execution starts at Phase 1 |
| Last verified | 2026-12-01 |
| Code baseline | Commit `9b77168` (`main`, 200 commits, 167 tracked files). Facts read from the working tree at that commit |
| Execution state | **Nothing provisioned.** Execution runs under the standing permission and the three limits in §16 |

This document is the execution contract. It is deliberately narrower than "an AWS architecture": it describes the smallest set of services that runs this application with the same tenant guarantees, and it names what is deferred so that deferral is a decision rather than an omission. Cost figures are the ranges from the Phase 0 fact sheet (ap-south-1, on-demand, before free tier); anything not in that sheet is marked *estimate to verify*.

## 1. Goals and non-goals

1. Run the **unchanged application** — Next.js 16 App Router, Clerk organisations, Drizzle + PostgreSQL, server actions only, no route handlers (as of `9b77168`) — on AWS with the **same tenant guarantees**: `organizationId` and `ownerId` are read exclusively from the Clerk session in `src/features/expenses/ExpenseTenant.ts`, every expense query is scoped by `visibleExpenses(tenant)`, and receipt references are prefix-checked on read.
2. Demonstrate the course's unit vocabulary on real infrastructure: **IaaS** (EC2, VPC, EBS), **PaaS** (RDS, CodeBuild, S3 as a managed service), **SaaS** (Clerk, retained), **virtualisation** (AMI + instance type), **web services** (HTTP app on :80, presigned S3 GET as an HTTP service), **storage** (S3 object store, EBS block store, RDS), **service management** (SSM, CloudWatch, Budgets), **networking** (VPC, subnets, route tables, IGW, security groups, NACL).
3. Keep the monthly bill **near zero**: ≈ $2–5 inside the 12-month free tier, ≈ $22–30 afterwards, with no service in the baseline that bills by the hour while idle (no NAT Gateway, no ALB, no Fargate).

**Non-goals (explicitly out of scope for this migration)**

- Rewriting the app into a different framework, adding a REST/GraphQL API, or changing the auth model. The only application change is the storage adapter (§6) plus the Phase 1 fixes listed in the roadmap.
- Multi-region, multi-AZ **application** HA. RDS is Multi-AZ-capable; the single EC2 instance is a single point of failure by design, stated rather than hidden. Also out: Kubernetes/EKS, a service mesh, orchestration beyond Docker Compose on one host, multi-cloud parity or a GCP↔AWS dual-run — GCP is being replaced, not federated.

## 2. Target architecture

```mermaid
flowchart TB
  Browser(("Browser")) -->|"80 / 443"| IGW
  subgraph AWS["AWS account — ap-southeast-2 (D1, resolved)"]
    subgraph VPC["VPC 10.0.0.0/16"]
      IGW(("Internet Gateway"))
      subgraph PUB["Public · 10.0.1.0/24 (a) · 10.0.2.0/24 (b)"]
        EC2["EC2 t4g.small · Ubuntu 24.04 arm64<br/>Docker: app :3000 → :80 · Caddy (Phase 5)<br/>SSM agent · no port 22"]
      end
      subgraph PRIV["Private · 10.0.11.0/24 (a) · 10.0.12.0/24 (b)"]
        RDS[("RDS PostgreSQL 16 · db.t4g.micro<br/>KMS-encrypted · publicly_accessible = false")]
      end
      EC2 -->|"5432 · rds-sg ← web-sg"| RDS
      PRIV -.->|"private-rt: local only, no 0.0.0.0/0 → no NAT"| PRIV
    end
    ECR["ECR: expensehub/app<br/>expensehub/migrator"]
    CB["CodeBuild · arm64"]
    CW["CloudWatch · logs, alarms, dashboard · Budgets"]
    SSMO["SSM Session Manager"]
    S3[("S3 receipts · private · SSE-KMS · versioned")]
  end
  EC2 -->|"443 via IGW"| S3
  EC2 -->|"443 pull"| ECR
  EC2 -->|"awslogs"| CW
  CB -->|"push"| ECR
  Owner(("Owner")) -->|"start-session"| SSMO
  SSMO -.->|"no inbound port"| EC2
  Clerk["Clerk (SaaS)"] -.->|"OIDC"| Browser
```

| Service | Configuration | Justification | Unit demonstrated |
|---|---|---|---|
| VPC | `10.0.0.0/16`, 2 AZs, 2 public + 2 private subnets | Smallest topology that separates internet-facing from data tier and still supports an RDS subnet group (needs 2 AZs) | Networking |
| Internet Gateway | Attached to VPC; only route target for the public route table | Public ingress without a load balancer; NAT is refused (D2) | Networking |
| EC2 + EBS | `t4g.small`, Ubuntu 24.04 arm64, Docker, encrypted 20–30 GB gp3 root volume | Runs the existing containers unchanged; exposes AMI + instance type + user-data + block storage, all of which Fargate hides | IaaS, virtualisation, storage |
| RDS | PostgreSQL 16, `db.t4g.micro`, private subnets, 20 GB, 7-day backups | Managed Postgres with automated backups and KMS encryption; no DB administration on the box | PaaS, storage |
| S3 | One private bucket, BPA on, SSE-KMS, versioned, TLS-only policy | Replaces Cloud Storage; presigned GET replaces V4 signed URLs (D4) | Storage, web service |
| ECR | Two repositories, immutable commit-SHA tags | Private registry replacing Artifact Registry; instance pulls with its role | PaaS, service management |
| CodeBuild (+ optional CodePipeline) | arm64 native `ARM_CONTAINER`, `buildspec.yml`; pipeline **optional** at $1/mo | Builds both images in the cloud without requiring a local Docker daemon; the pipeline adds source → build → deploy automation in Phase 6 | PaaS, DevOps |
| CloudWatch (+ Budgets) | Log group, 2 alarms, 1 dashboard; 50/90/100% budget alerts | Runtime evidence for the report and the cost guardrail; replaces Cloud Logging/Monitoring and the GCP budget | Service management |
| IAM + SSM | Instance role with one inline policy + `AmazonSSMManagedInstanceCore`; Session Manager and port forwarding | Keyless AWS access from the box and an admin path with **port 22 closed**, replacing IAP tunnelling (§7) | Security / service management |
| Clerk | Unchanged, SaaS | Auth and organisations are the tenant boundary; replacing them would be an app rewrite (D9) | SaaS |

**Not in the baseline:** ALB, Auto Scaling group, NAT Gateway, CloudFront, WAF, SES, ECS/Fargate, AWS Backup, Lambda. Each has a verdict in §14 and §15.

## 3. Network design

VPC `10.0.0.0/16`. Two AZs from the region chosen in D1 (`ap-south-1a/1b` in the recommendation), with CIDRs carved so that the private range is obviously not the public one. Auto-assign public IPv4 is **on** for the public subnets and **off** for the private ones; RDS never needs a public address.

Public subnets:

| Subnet | CIDR | AZ | Holds |
|---|---|---|---|
| `expensehub-public-a` | `10.0.1.0/24` | a | EC2 app instance |
| `expensehub-public-b` | `10.0.2.0/24` | b | Reserved (future ALB node / replacement instance) |

Private subnets:

| Subnet | CIDR | AZ | Holds |
|---|---|---|---|
| `expensehub-private-a` | `10.0.11.0/24` | a | RDS primary |
| `expensehub-private-b` | `10.0.12.0/24` | b | RDS standby, if Multi-AZ is ever enabled |

**Route tables**

| Route table | Associated subnets | Routes (destination → target) | Note |
|---|---|---|---|
| `public-rt` | `10.0.1.0/24`, `10.0.2.0/24` | `0.0.0.0/0` → `igw-…`; `10.0.0.0/16` → `local` | Internet + VPC internal |
| `private-rt` | `10.0.11.0/24`, `10.0.12.0/24` | `10.0.0.0/16` → `local` (no default route) | VPC internal only |

`private-rt` has **no** `0.0.0.0/0` entry — that single omission is the whole no-NAT decision: with no default route the private subnets cannot reach the internet, so no managed NAT is needed to make them safe.

**Why no NAT Gateway:** it costs ~$33/mo in the fact-sheet estimate — more than every other baseline line combined — and exists only to give private subnets egress, which nothing here needs: the app runs in a public subnet and reaches S3, ECR and Clerk over the IGW, and RDS only *answers* connections. Stated plainly: **if a workload is ever moved into a private subnet it cannot install packages, pull images or call AWS APIs until an egress path exists** (NAT, VPC endpoints, or a return to the public subnet). Having no private compute is what makes the saving legitimate rather than a bill that arrives later.

**Security groups**

One table, two groups — `web-sg` on the instance, `rds-sg` on the database:

| Group | Direction | Port | Source / destination | Purpose |
|---|---|---|---|---|
| `web-sg` | Inbound | 80 | `0.0.0.0/0` | Application HTTP (baseline, parity with the GCP deploy that publishes `80:3000`) |
| `web-sg` | Inbound | 443 | `0.0.0.0/0` | TLS once a domain exists and Caddy is in front (§12) |
| `web-sg` | Inbound | 22 | — | **Never opened.** No rule exists, so the admin path is SSM only |
| `web-sg` | Outbound | all | `0.0.0.0/0` | As applied: ECR, S3, Clerk, SSM, apt and DNS all need egress. Narrowing this to 443 + 5432 is a pending hardening step, not a done one |
| `rds-sg` | Inbound | 5432 | `web-sg` | Only the app instance may reach Postgres — by SG reference, so a replacement instance inherits access |
| `rds-sg` | Outbound | — | — | None needed; replies ride the stateful connection tracking |

**NACL for the private subnets** (the Unit VI artefact — stateless, so both directions must be written explicitly):

| Rule # | Direction | Action | Protocol | Port range | CIDR | Purpose |
|---|---|---|---|---|---|---|
| 100 | Inbound | ALLOW | TCP | 5432 | `10.0.0.0/16` | Postgres from inside the VPC (narrowing this to the two public /24s is a pending hardening step) |
| 120 | Inbound | ALLOW | TCP | 1024–65535 | `10.0.0.0/16` | Return traffic for RDS responses |
| `*` | Inbound | DENY | all | all | `0.0.0.0/0` | Default deny |
| 100 | Outbound | ALLOW | TCP | 1024–65535 | `10.0.0.0/16` | Replies to clients' ephemeral ports |
| `*` | Outbound | DENY | all | all | `0.0.0.0/0` | Default deny — no egress path at all |

The NACL is defence in depth, not the primary control: RDS is already unreachable because `rds-sg` admits one source and `private-rt` has no internet route. Its teaching value is showing a *stateless* filter alongside a *stateful* one, which is exactly the comparison the unit asks for.

## 4. Compute design

**AMI.** Ubuntu 24.04 LTS, **arm64**, Canonical's AWS-optimised image, resolved from the public SSM parameter for the Ubuntu 24.04 arm64 AMI (*exact parameter path to confirm in the console at first apply*). arm64 is chosen because Graviton `t4g` is the cheaper family and the Dockerfile is architecture-neutral — it is `node:24-bookworm-slim`, which publishes arm64. The one hard requirement it creates is that **every image pulled onto the box must be `linux/arm64`** (§13, risk register).

| Instance | vCPU | RAM | Est. cost/mo | Verdict |
|---|---|---|---|---|
| `t4g.micro` | 2 | 1 GiB | ~$6 | Works only with the 2 GB swap file the Ansible playbook already creates; Node 24 + Next.js in 1 GiB is tight and a build on the box is impossible. Acceptable for a short demo, not for the graded run |
| `t4g.small` | 2 | 2 GiB | ~$12 | **Baseline.** Headroom for the app container, Docker, SSM agent and a TLS proxy; still swap-backed for safety. The extra $6 is the cheapest reliability in this plan |

**On the box:**

- Docker Engine (`docker.io`) + `python3-docker`, enabled at boot — same packages the GCP playbook installs, so the Ansible tasks port with a one-line change.
- A 2 GB swap file, created once, persisted in `/etc/fstab` (already in `playbook.yml`; keep it on `t4g.small` as insurance against a memory spike during `npm ci` in a container build — builds happen in CodeBuild, not here).
- `/opt/expensehub` at `0700`, holding `app.env` at `0600`. This is the only place runtime secrets exist on the host.
- The **app container**: `expensehub/app:<sha>`, `restart: unless-stopped`, `80:3000` (baseline) → `127.0.0.1:3000` once Caddy terminates TLS in Phase 5. The **migrator container** (`expensehub/migrator:<sha>`) runs to completion on every deploy and is never left running.
- AWS CLI v2 (for `aws ecr get-login-password` and `aws logs`), the SSM agent, and — Phase 5 — Caddy.
- CloudWatch agent is **not** used in the baseline: the `awslogs` Docker log driver ships stdout directly, which is one less moving part and one less IAM surface.

**Terraform vs Ansible** — the split is by lifetime, not preference:

| Layer | Tool | Owns | Why |
|---|---|---|---|
| Provisioning | Terraform | VPC, subnets, route tables, IGW, SGs, NACL, EC2 instance + keyless profile, RDS instance/subnet group/parameter group, S3 bucket + policy, ECR repos, KMS key + alias, CloudWatch log group, IAM role/policy, Budgets. State is local and gitignored; application secrets never enter state because `app.env` is rendered by Ansible from a template | Declarative, diffable, `terraform plan` is a **read-only** artefact that makes the exact change set visible before anything is created |
| Configuration | Ansible | Docker install, swap, `/opt/expensehub`, `app.env` from template, image pull, migration run, container recreate, health poll | Idempotent and re-runnable on a live host; it is the deploy mechanism, not the resource mechanism. Re-provisioning a VPC to change a container tag would be absurd |

**Admin path.** No inbound SSH. `aws ssm start-session --target <instance-id>` gives a shell; `AWS-StartPortForwardingSessionToRemoteHost` gives a local port that tunnels to `rds:5432` for psql (§11). Both are authorised by IAM on the *operator's* identity (`ssm:StartSession`) and by `AmazonSSMManagedInstanceCore` on the instance role. The only prerequisite is that the SSM agent is running — checked in user-data and again as the first Ansible assertion.

## 5. Database design

| Setting | Value | Note |
|---|---|---|
| Engine | PostgreSQL **16** | The version the fact sheet authorises; Compose runs `postgres:17-alpine` locally, and Drizzle's migrations are plain SQL and version-tolerant, so the minor difference is safe |
| Instance class | `db.t4g.micro` | ~$12–15/mo including 20 GB. Burstable; fine for a course workload, and the first thing to change if the dashboard feels slow |
| Storage | 20 GB general-purpose SSD (gp3 where offered) | Sized from the fact-sheet cost line, not from measured data. Storage autoscaling **off** — an autoscaling surprise is a cost surprise |
| Encryption | KMS CMK, `storage_encrypted = true` | Customer-managed, not the AWS-managed key, so key policy and rotation are visible (D8) |
| Backups | **No automated backups** (`backup_retention_period = 0`): the account is on the AWS Free Tier plan and `CreateDBInstance` fails with `FreeTierRestrictionError` for any retention above 0. Deletion protection is off for the demo. Backups are manual snapshots (§11 drill). | Backups are free up to the DB size, then bill per GB-month; deletion protection prevents the most expensive single mistake in this plan |
| Public access / reachability | `publicly_accessible = false`; `rds-sg` inbound 5432 from `web-sg` only | No public endpoint exists, so no "just my IP" allow-list is needed; the SG-reference rule lets a replacement instance inherit access |
| Parameter group | **Default PG16 group** (no custom group was created). Consequence: `rds.force_ssl` is not enforced, so in-transit encryption to the database is not proven — the TLS-only claim currently applies to S3 only. A custom group with `rds.force_ssl=1` is the next hardening step. |

**How migrations run in a private network.** The `migrator` target in the `Dockerfile` copies `drizzle.config.ts`, `migrations/` and `src/models/`, and its `CMD` is `npx drizzle-kit migrate`. It runs as a one-shot container **on the EC2 instance** (a `web-sg` member, therefore allowed to reach 5432), driven by Ansible/SSM in this order: pull migrator → run to completion → check exit code → pull app → recreate app. `docker-compose.yml` already encodes the same contract locally (`depends_on: migrate: service_completed_successfully`), so the local and cloud paths agree.

**The build gotcha.** `npm run build` is `run-s db:migrate build:next` — it *starts by migrating*, so it needs a reachable `DATABASE_URL`. That is why the image build deliberately does **not** call it: the `builder` stage calls `npm run build:next` and sets `DATABASE_URL` to a placeholder (`postgresql://postgres:postgres@host.docker.internal:5433/postgres`) plus `CLERK_SECRET_KEY=build-placeholder`. Consequences to respect during execution:

- A local `npm run build` on a laptop with no database will fail at the migrate step — not a code defect.
- Do **not** "fix" the Dockerfile by running `npm run build` in `builder`: that would make image builds depend on a live DB, which is exactly the coupling the migrator target exists to remove. CI is unaffected — `.github/workflows/CI.yml` runs `npm run build-local`, which boots in-memory PGLite and migrates into it.

## 6. Storage design

| Item | Value |
|---|---|
| Bucket | `expensehub-receipts-<account-id>` — globally unique; Terraform builds it from `data.aws_caller_identity` so no id is written into this document |
| Key layout | `receipts/<orgId>/<uuid>.<ext>` where `<orgId>` is the existing `toSafeOrganizationId()` output (`[^\w-]` → `_`) |
| Block Public Access / access | All four settings on; no static website hosting, no ACLs |
| Encryption | SSE-KMS with the same CMK family used for RDS (a separate key per data class is equally acceptable) |
| Versioning + lifecycle | Enabled; noncurrent versions expire after 90 days, incomplete multipart uploads abort after 7 days, and nothing expires current objects (receipts are user data) |
| Access | Presigned `GetObject`, **15 minutes**, matching the current `signedUrlLifetimeMs`; nothing public |

**Bucket policy sketch** (TLS-only; the app's IAM policy is the only grant):

```json
{ "Version": "2012-10-17",
  "Statement": [{ "Sid": "DenyInsecureTransport", "Effect": "Deny", "Principal": "*",
    "Action": "s3:*", "Resource": ["arn:aws:s3:::expensehub-receipts-<alias>",
    "arn:aws:s3:::expensehub-receipts-<alias>/*"],
    "Condition": { "Bool": { "aws:SecureTransport": "false" } } }] }
```

**Application change (the only one in this migration).** `ReceiptStorage.ts` is the single GCP-coupled module. It keeps its shape and swaps the provider beneath it:

1. `Env.ts`: replace `GCS_BUCKET_NAME` with `S3_BUCKET_NAME`, add `AWS_REGION`. T3 Env throws at import time if a key is missing from **both** the schema and `runtimeEnv`, so both lists change together.
2. `saveReceipt()`: `PutObjectCommand` with `Bucket`, `Key`, `Body`, `ContentType: receipt.type`, `ServerSideEncryption: 'aws:kms'`. Return `s3://<bucket>/<key>` — keeping the `scheme://bucket/object` shape means the stored-value contract in `expense.receipt_url` does not change.
3. `resolveReceiptUrl()`: accept `s3://`, keep the existing prefix check, and issue `getSignedUrl(s3Client, new GetObjectCommand(...), { expiresIn: 900 })` from `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`.
4. **Transitional tolerance:** keep the `gs://` branch alive (returning `null` for now) for the duration of the cutover so rows written under GCP do not render as broken images; delete it in Phase 5 once the row count of `gs://` references is zero.
5. The local-disk fallback stays exactly as it is (`public/uploads/receipts/...`), which is what lets the storage swap be tested with `docker compose up` and no AWS account. Dependencies: remove `@google-cloud/storage`, add the two AWS SDK packages — `knip` fails on unused dependencies and exports, so this is not optional bookkeeping.

**Tenant isolation is preserved in three places, and only one of them is IAM.** (a) The org id comes from `getExpenseTenant()` in the server session, never from form input — unchanged. (b) The stored reference is prefix-checked against `receipts/<safeOrgId>/` before a URL is signed, so a row that somehow points at another tenant's key yields `null`, not a signed URL. (c) IAM restricts the *instance role* to `arn:aws:s3:::<bucket>/receipts/*` — a prefix-level grant, because one instance serves all tenants and therefore cannot hold per-tenant credentials. Say that plainly in the report: **per-org authorisation is enforced in code; IAM enforces the bucket boundary and the `receipts/` prefix, not the org boundary.** Anything stronger needs per-request credentials (STS session per org), which is a design change and out of scope.

## 7. IAM design

**Instance role trust policy**

```json
{ "Version": "2012-10-17", "Statement": [{ "Effect": "Allow",
  "Principal": { "Service": "ec2.amazonaws.com" }, "Action": "sts:AssumeRole" }] }
```

Attached policies: `AmazonSSMManagedInstanceCore` (managed, so the SSM agent can register and open a data channel) plus one inline policy:

| Sid | Actions | Resource | Why |
|---|---|---|---|
| `ReceiptObjects` | `s3:PutObject`, `s3:GetObject` | `arn:aws:s3:::<bucket>/receipts/*` | Upload and presign. No `DeleteObject` — the app never deletes receipts, and the missing permission is the cheapest possible guard against an accidental bulk delete |
| `ReceiptKeyUsage` | `kms:GenerateDataKey`, `kms:Decrypt` | `<cmk-arn>` with `kms:ViaService = s3.<region>.amazonaws.com` | SSE-KMS put/get without granting general key use |
| `PullImages` | `ecr:GetAuthorizationToken`; `ecr:BatchGetImage`, `ecr:GetDownloadUrlForLayer`, `ecr:BatchCheckLayerAvailability` | `*` for the token; the two repo ARNs for the rest | `docker pull` authenticates with the instance role |
| `ShipLogs` | `logs:CreateLogStream`, `logs:PutLogEvents`, `logs:DescribeLogStreams` | the app log group ARN | `awslogs` driver |

**No access keys exist anywhere.** No `AKIA` string appears in the repository history (verified in Phase 0); no credentials are in `.env`, `.env.production`, `app.env`, the `Dockerfile`, or any image layer. The AWS SDK and CLI both resolve credentials through the instance metadata service at runtime, which is why the trust policy above is the *only* credential that exists on the host. The IAM user that runs Terraform/CodeBuild is a separate identity, is not present on the instance, and its keys (if any) live only on the operator's machine — an SSO/temporary-credential session is preferred and is what the CLI is already using.

## 8. Build and release

**ECR layout.** Two repositories, `expensehub/app` and `expensehub/migrator`, tag immutability **off** (the mutable `latest` alias is kept alongside immutable SHA tags), every push tagged with the commit SHA plus `latest`. Two repos (rather than one repo with two tags) make the pull policy per-image trivial and make "which migrator ran against which schema" unambiguous. Image scanning on push is free and worth leaving on.

| Stage | Command (sketch) | Note |
|---|---|---|
| `pre_build` | `aws ecr get-login-password --region $AWS_REGION \| docker login --username AWS --password-stdin $ECR` | CodeBuild's service role supplies credentials; no secrets in the buildspec |
| `build` | `docker buildx build --platform linux/arm64 --target migrator -t $ECR/expensehub/migrator:$SHA .` and the same with `--target runner --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=$PK ... app:$SHA` | `--target runner` is the app image; the publishable key is public and is the only build arg |
| `post_build` | `docker push` both tags, then `latest` | Push `latest` last so a failed build never moves `latest` |

CodeBuild environment: **`ARM_CONTAINER` compute**, so the arm64 build is native rather than QEMU-emulated (faster, cheaper, and it cannot silently produce an amd64 image); x86 compute with `buildx` + QEMU works but is roughly an order of magnitude slower for `npm ci`. **CI/CD split:** `.github/workflows/CI.yml` stays exactly as it is (build-local, static, unit, storybook, e2e) and needs no AWS credentials — image building belongs to CodeBuild because the artefact must land in ECR, and duplicating it in Actions would double the minutes and create two sources of truth.

**Pipeline (optional) and deploy mechanism.** CodePipeline would be GitHub (via a CodeConnections connection) → CodeBuild → an SSM `send-command` stage running the playbook; ~$1/mo, deferred to Phase 6, until which the deploy is an operator-run `ansible-playbook`. Ansible over the SSM connection (`ansible_connection=aws_ssm`, host = instance id) is the choice: it reuses `deploy/ansible/playbook.yml` almost verbatim, is idempotent, and needs no inbound port. CodeDeploy is rejected — it wants an agent, an `appspec.yml`, a deployment group and a revision bundle to do what five tasks already do.

> *To confirm in Phase 6:* the `community.aws.aws_ssm` connection plugin's behaviour for tasks that need file transfer (`template`, `copy`). If it requires a staging bucket, that is a small dedicated bucket — **never** the receipts bucket.

**Mandatory deploy order** (a deviation from this order is how you get a 502 on a migrated schema):

1. Resolve `image_tag` = commit SHA; confirm the manifest architecture is `arm64`.
2. `docker pull` the **migrator** image.
3. Run the migrator container to completion with `app.env`; abort the deploy on a non-zero exit.
4. `docker pull` the **app** image.
5. Recreate the app container (`80:3000`, `restart: unless-stopped`).
6. Health poll: `GET http://127.0.0.1/` expecting 200, 12 retries × 5 s — the same check the GCP playbook performs. *At the baseline commit* there is no health endpoint (`src/app/api/` does not exist), so `/` is the only honest probe; `/api/health` is a Phase 1 addition — switch the probe to it as soon as it lands, before any ALB work.

**Rollback.** Re-run the playbook with `image_tag=<previous SHA>`: step 3 becomes a no-op because migrations are forward-only and already applied, step 4 pulls the previous image, step 5 recreates. That works only if the migration was additive — which is why schema changes must be backward-compatible for one release. If a migration was destructive, "rollback" is an RDS snapshot restore, with data loss back to the snapshot time.

## 9. Observability, alerting and budget

| Item | Configuration | Note |
|---|---|---|
| Log group + source | `/expensehub/app`, retention **14 days**, fed by the Docker `awslogs` driver | Proposed retention: long enough for a graded demo, short enough to stay inside $1–2/mo. CloudWatch charges per GB ingested *and* stored; the app already logs through LogTape to stdout |
| Alarm 1 | `CPUUtilization` > 80% for 2 consecutive 5-minute periods | Catches a runaway process, a build on the box, or a traffic spike on a burstable instance |
| Alarm 2 | Metric filter on the app log group for 5xx responses > 5 in 5 minutes | Requires the app to emit a machine-parsable status. Until Phase 1 adds `/api/health` and request logging, the substitute is `StatusCheckFailed_Instance > 0` for 2 periods. Both are documented so the report can explain the substitution rather than hide it |
| Dashboard | EC2 CPU + network + status checks; RDS CPU, connections, free storage; S3 bucket size + 4xx; log-derived 5xx; current-month budget | One screen, one story: "is it up, is it fast, is it cheap" |
| Budgets | Monthly cost budget with notifications at **50% / 90% / 100%** of the cap | Cap is an open question (§17); the fact-sheet baseline upper bound (~$30) implies $15 / $27 / $30. GCP budgets and Cloud Monitoring are **replaced**, not duplicated; Sentry stays as the app-level error view with its Phase 1 PII fixes |

## 10. Migration strategy

Strangler behaviour is the organising principle: at every step the application still starts locally with `docker compose up` and local disk, so a half-migrated repository is always runnable. Each row below swaps exactly one provider.

| # | Step | Action | Why this order | Verification | Rollback |
|---|---|---|---|---|---|
| 1 | Local verification | `npm ci`; `docker compose up --build`; `npm test`; `npm run build-local`; Playwright e2e with a real Clerk key | Nothing about AWS is debuggable if the app does not run locally; this also closes the "never executed in the audit" gap | Composer stack healthy, tests green, sign-in → dashboard → expense with receipt works on local disk | n/a (no cloud state) |
| 2 | Network | Terraform: VPC, 4 subnets, IGW, route tables, SGs, NACL. Plan captured, then applied (networking has no hourly cost) | Every later resource references a subnet or SG id; getting the ids from Terraform outputs beats clicking | `terraform plan` shows only additions; `describe-subnets`, `describe-security-groups` match §3 | `terraform destroy` of an apply that created only networking |
| 3 | RDS | Create KMS CMK, DB subnet group, parameter group, instance (`publicly_accessible=false`, 7-day backups) | Needs the private subnets; everything after it needs a database | Instance `available`; from the box (or a port-forward) `psql -c 'select 1'`; `describe-db-instances` shows `PubliclyAccessible: false` | Delete the instance after a final snapshot, or restore it |
| 4 | S3 + code rewrite | Create the bucket, policy, lifecycle; rewrite `ReceiptStorage.ts` + `Env.ts`; commit | The rewrite is testable **without AWS**: the local-disk branch is unchanged, so `docker compose up` still proves the app path. S3 is then verified separately | Upload a receipt → object exists under `receipts/<orgId>/`; `curl` on the presigned URL returns the image, then 403 after 15 min; a crafted `receipts/<otherOrg>/` reference returns `null` | Revert the module; the bucket is inert and can be emptied and deleted |
| 5 | ECR + build | Create two repos; add `buildspec.yml`; run a manual CodeBuild | Images must exist before the instance has anything to pull | Two images in ECR, both `linux/arm64`, tagged with the SHA | Delete the images/repos (nothing depends on them yet) |
| 6 | EC2 + IAM + SSM | Instance role + inline policy; instance in `public-subnet-a` with user-data; `web-sg`; SSM check | First point where the app can be reached over HTTP from the internet | `ssm start-session` succeeds (proves role + agent, no port 22); `psql` from the box reaches RDS (proves SG + route) | `terminate-instances`; the EBS volume goes with it |
| 7 | First deploy | Ansible over SSM: Docker, swap, `/opt/expensehub`, `app.env` (RDS endpoint), pull migrator → migrate → pull app → run → health poll | This is the reversible proof that the whole chain works before DNS points at it | `curl http://<public-ip>/` returns 200; `/dashboard` redirects to Clerk and back; an expense with a receipt round-trips | Re-run with the previous tag; worst case terminate and re-run step 6 |
| 8 | Live DNS + TLS | Caddy on the instance; ACME certificate; DNS A record; Clerk allowed origins; fix `NEXT_PUBLIC_APP_URL` | Only after step 7 proves HTTP; DNS is the first step that is user-visible | `https://<domain>/` 200, valid certificate, Clerk sign-in returns to the right host, `sitemap.xml` uses the new URL | Lower the DNS TTL to 300 **before** the change; revert the record and the Clerk origin |
| 9 | CI/CD | CodePipeline (optional), Budgets, CloudWatch alarms + dashboard | Automation and guardrails land once the manual path is known-good, not before | A push to `main` builds and deploys; a forced CPU spike trips the alarm; the budget shows 50% notification | Disable the pipeline; deploys stay manual |
| 10 | Optional extras | ALB + ASG, Lambda monthly report, CloudFront/WAF | Each is an addition to a working system, separable and separately costed | Per-extra acceptance in Phase 7 | Delete the extra; the baseline is untouched |

Nothing in steps 2–9 changes `ExpenseTenant.ts`, `ExpenseQueries.ts`, `ExpenseActions.ts` or the schema. That is the invariant that makes this a migration rather than a rewrite.

## 11. Data migration

**Assumption: there is no production data to move.** The GCP deployment is a course environment; the only rows that matter are demo rows created during the project. If that assumption is wrong, the dump below applies — it is written so it can be executed without replanning. **Schema on the new instance:** Drizzle owns the schema. The `migrator` image (`npx drizzle-kit migrate`) applies `0000_init-db.sql`, `0001_add-expense-table.sql`, `0002_uneven_famine.sql` in order. Verification: the three rows in `drizzle_migrations`, `\d expense` showing `receipt_url text` and `expense_organization_id_idx`, and `\d todo` present but unused (it is inherited boilerplate; leave it, do not "clean up" during a migration).

**Optional dump/restore, no public database.**

```bash
# Tunnel 5432 through the instance — the DB is never made public.
aws ssm start-session --target <instance-id> \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters '{"host":["<rds-endpoint>"],"portNumber":["5432"],"localPortNumber":["15432"]}'

# Dump from the old database, then restore through the tunnel.
pg_dump --no-owner --no-privileges --format=custom \
  --file=expensehub.dump "$OLD_DATABASE_URL"

pg_restore --no-owner --no-privileges --clean --if-exists \
  --dbname "postgresql://expensehub:<pw>@127.0.0.1:15432/expensehub" expensehub.dump
```

**Receipt objects are not in the dump.** They live in Cloud Storage today; moving them means copying `gs://<bucket>/receipts/...` to `s3://<bucket>/receipts/...` with the key preserved, then running an `UPDATE` that rewrites `gs://` references to `s3://`. If that is not done, the tolerant `gs://` branch in §6.4 keeps those rows from crashing while rendering nothing — an acceptable, visible degradation rather than a 500.

**Verification counts** (all four must agree before cutover is declared done):

| Check | Query | Expected |
|---|---|---|
| Row count | `select count(*) from expense` | Equal on both sides (±rows created during the window) |
| Per-tenant count | `select organization_id, count(*) from expense group by 1 order by 1` | Identical distribution — any diff is a tenancy bug, not a migration bug |
| Receipt linkage | `select count(*) from expense where receipt_url is not null` vs object count per `receipts/` prefix in S3 | Equal, unless the object copy was skipped — in which case record the shortfall explicitly |
| Money integrity | `select sum(amount) from expense` | Equal; `numeric(12,2)` survives `pg_dump` unchanged, but compare anyway |

## 12. Cutover and rollback for the single deploy

One deploy, one window, one owner. Prerequisites: step 7 green on an IP address, TTL on the DNS record already reduced to 300 s, and the Clerk secret rotated if §17 says it has not been.

| Order | Action | Failure signal | Rollback at this layer |
|---|---|---|---|
| 1 | Set `NEXT_PUBLIC_APP_URL` to `https://<domain>` (it is still `https://react-saas.com` in `.env.production`) and rebuild the image — it is baked in at build time | `sitemap.xml`, `robots.txt`, canonical metadata still show the boilerplate host | Redeploy the previous image tag |
| 2 | Caddy obtains a Let's Encrypt certificate for `<domain>`; app moves to `127.0.0.1:3000` behind it. An ACM certificate **cannot** be installed on an EC2 instance — ACM only attaches to an ALB/CloudFront, i.e. Phase 7 | ACME challenge fails (port 80 blocked, DNS not propagated) | Revert to `80:3000` and serve HTTP while diagnosing |
| 3 | Create the DNS `A` record → instance public IP | Certificate/host mismatch; Clerk redirect loop | Revert the record; TTL 300 keeps the window short |
| 4 | Clerk dashboard: add `https://<domain>` to allowed origins / redirect URLs | Sign-in returns to `localhost` or refuses the origin | Remove the origin; the old deployment's origin is untouched |
| 5 | Smoke test: sign in, create an expense with a receipt, open the receipt, switch organisation | Any 500 or cross-tenant leak | Full rollback below |

**What "rollback" means per layer.** *DNS*: revert the record — fast, and the old GCP host is still running during the window. *TLS*: revert Caddy config to plain HTTP on 80. *Container*: re-run the playbook with the previous `image_tag` (migrations are additive, so this is safe). *Schema*: restore the RDS snapshot — the only lossy layer, and the reason migrations must be additive for one release. *Storage*: not rollback-able in the strict sense; once a receipt is written to S3 there is no dual-write to GCS, so a full rollback to GCP loses receipts uploaded after cutover. State that plainly rather than pretending otherwise. *Clerk*: the old origin stays valid until the new one is proven, which makes auth the easiest layer to reverse.

## 13. Risk register

| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| Surprise cost: NAT Gateway, ALB, data transfer, snapshots | Medium | Medium | No NAT and no ALB in the baseline by decision (D2, D6); Budgets at 50/90/100%; `terraform plan` reviewed for anything hourly; S3 lifecycle for noncurrent versions; deletion protection on RDS but no manual snapshot sprawl | Owner |
| Leaked Clerk secret in git history (`411bafd`, `3384bfb`) | High (already true) | High | Rotate the key in Clerk **before** cutover; the new value exists only in `app.env` (0600) and never in a tracked file; treat the repo as public until §17 is answered; optional history rewrite only with explicit approval | Owner |
| Tenant-isolation regression during the storage rewrite | Medium | High | Keep the stored-reference + prefix-check contract; `gs://` branch retained during transition; a deliberate negative test (reference under another org's prefix must return `null`); IAM scoped to `receipts/*`; no org id ever read from form input | Owner |
| IAM over-permission | Medium | Medium | Inline policy enumerated action-by-action (§7); no `s3:*`, no `DeleteObject`, KMS narrowed by `kms:ViaService`; the managed policy is only `AmazonSSMManagedInstanceCore` | Owner |
| RDS unreachable from EC2 | Medium | High | `rds-sg` references `web-sg` (not a CIDR); same-AZ placement for the first instance; private route table only needs `local`; verification is a `psql -c 'select 1'` **before** the app is deployed | Owner |
| arm64 image mismatch (`exec format error`) | Medium | High | CodeBuild on `ARM_CONTAINER`; `docker buildx --platform linux/arm64`; deploy step 1 asserts the image architecture; rollback is the previous tag | Owner |
| SSM agent missing → no admin path, port 22 closed | Low | High | User-data asserts `amazon-ssm-agent` is running and installs it from snap if absent; the first Ansible task fails loudly; IAP-style tunnel is replaced only after `start-session` succeeds | Owner |
| Accidental destructive AWS command under a full-admin identity | Medium | High | The operator identity has full account access, so the only real controls are procedural (§16): the `expensehub-*` namespace limit, a cost note per billable resource, an announced pause before destructive verbs, deletion protection on RDS, and a captured `terraform plan` before every apply | Owner |
| Free-tier expiry shock (month 13) | High (certain) | Medium | The bill moves from ~$2–5 to ~$22–30; Budgets alarms are set on the *post-free-tier* baseline so they do not fire falsely in month 1; a teardown checklist (`terraform destroy` + ECR/bucket sweep) exists for the end of the course; verify which instance classes the free tier actually covers before assuming $0 | Owner |
| Deadline overrun mid-migration; single instance as a demo SPOF | Medium | Medium | Ordered steps (§10) each leave a runnable system, so stopping after step 4 still yields a coherent story; the demo keeps a second terminal with the playbook ready; ALB+ASG is the Phase 7 answer at +$18–22/mo | Owner |

## 14. Cost model

All figures are the fact sheet's ranges (ap-south-1, on-demand, **before** free tier). Converted to a monthly view; nothing here is a quote.

| Line item | Configuration | Est. / month | Free-tier coverage | Notes |
|---|---|---|---|---|
| EC2 + EBS | `t4g.small`, 730 h, encrypted 20–30 GB gp3 | $13.6–14.5 | Baseline in-tier estimate is $2–5 total, so most of this is expected to be covered — **verify class eligibility** | `t4g.micro` is $6; snapshots are **not** included (see surprises) |
| RDS | `db.t4g.micro`, 20 GB, 7-day backups | $12–15 | Same caveat as EC2 | Backups free up to DB size |
| S3 | ~5 GB receipts + requests | < $1 | Likely covered — verify | Grows with demo uploads; receipts are never overwritten, so versioning adds no storage in practice |
| ECR | 2 repos, a handful of images | $0.10–0.20 | Partially — verify | Prune old SHA tags; storage bills per GB-month |
| CodeBuild | Manual runs, arm64 | $0.25–1 | Depends on monthly minutes — verify | Native arm64 avoids the QEMU penalty |
| CloudWatch | Logs + 2 alarms + 1 dashboard | $1–2 | Partially | Retention 14 days caps the bill |
| KMS | 1–2 CMKs | $1 | No | $1/key/month, plus request charges (negligible at this volume) |
| **Baseline total** | | **≈ $22–30** (fact-sheet summary; the lines above sum to ≈ $28–35 at list rates, so plan to the top of the range) | **≈ $2–5 in the first 12 months** | Region-dependent (below) |
| *Optional* CodePipeline | 1 pipeline, ≤2 actions | $1 | No | Phase 6 |
| *Optional* ALB + ASG | 1 ALB, 1 extra instance | +$18–22 | No | Phase 7, D6 |
| *Optional* WAF / CloudFront | 1 ACL + rules / low volume | +$7–10 | Partially | Document only, skip |
| *Avoided* NAT Gateway | — | **+$33** | No | D2. The single largest avoided line |

**Charges that surprise students** (each one is a real line on a real bill, in roughly the order it appears):

- **NAT Gateway** — hourly plus per-GB processing. Created "temporarily" during a debugging session and left behind. Not in this design.
- **ALB** — hourly plus LCU-hours, and it needs a second AZ's subnet to be useful, which pulls in more resources.
- **EBS/RDS snapshots** — billed per GB-month, effectively forever: manual snapshots are *not* removed by `terraform destroy` unless Terraform manages them, while automated RDS backups expire with the retention window. **Data transfer out** is free in, charged out — every presigned receipt GET is egress; small here, but a demo video streamed from the instance would show it.
- **CloudWatch ingestion** — charged per GB *in*, independent of retention; a debug log level left on in production (`NEXT_PUBLIC_LOGGING_LEVEL=debug` is the local default) is the classic cause. **ECR storage** bills every pushed SHA tag — `latest` overwritten is fine, 40 SHA tags are not.
- **KMS** — per-key monthly charge even with no traffic, and cross-region or cross-account use adds request charges.

**Region.** `ap-south-1` (Mumbai) is the recommendation: cheaper than `ap-southeast-2` (Sydney) and closer to the project's users. Sydney is **~15–25% higher** on the same line items, which is roughly +$4–7/mo on this baseline. The AWS CLI currently defaults to `ap-southeast-2`; the region is a Phase 2 decision (D1) and must be fixed before step 2, because every ARN, endpoint and AMI id depends on it.

## 15. Decision log

**D1 — Region.** *Decision:* **`ap-southeast-2` (Sydney)**. The AWS Organizations service control policy denies `ec2:CreateVpc`, `ec2:DescribeImages`, `ec2:DescribeAvailabilityZones` and `ssm:GetParameter` in `ap-south-1`, so Mumbai is not available to this account; Sydney was verified with a dry-run. *Alternatives:* `ap-southeast-2` (CLI default, ~15–25% dearer, lower latency if the audience is Australian). *Consequence:* every ARN, endpoint, AMI and bucket name is region-bound; changing later is a rebuild, not a rename.
**D2 — No NAT Gateway.** *Decision:* private subnets have no default route; nothing private needs egress. *Alternatives:* NAT Gateway (+$33/mo), VPC endpoints (cheaper at S3-only but adds per-endpoint hourly cost), moving RDS into a public subnet (rejected: it destroys the isolation story). *Consequence:* any future private compute must be given an explicit egress path; the saving is real only because the app runs in a public subnet.
**D3 — EC2 + Docker over Fargate.** *Decision:* one Graviton instance, Docker Compose, Ansible. *Alternatives:* ECS/Fargate (~$18/mo, evaluated, not adopted), EKS (rejected on cost and scope). *Consequence:* the AMI, instance type, user-data, security group and SSM story are all visible and assessable; in exchange there is a single point of failure and OS patching is our job.
**D4 — S3 presigned GET over a public bucket.** *Decision:* private bucket, 15-minute presigned URLs, prefix check in code. *Alternatives:* public-read objects (rejected: receipts are user data), CloudFront signed URLs (adds a distribution for no benefit). *Consequence:* every receipt view costs one `GetObject` + one presign call; the URL expiry contract is unchanged from the GCS implementation, so the UI needs no change.
**D5 — Lambda monthly report via an internal API route + EventBridge Scheduler, not a VPC Lambda.** *Decision:* Phase 7; a scheduler calls an HTTPS route on the app (or a small function outside the VPC) rather than attaching Lambda to the VPC. *Alternatives:* VPC-attached Lambda (needs subnets, an ENI, possibly a NAT for the report's dependencies), in-app cron (no serverless story). *Consequence:* demonstrates serverless + scheduling without paying for NAT or widening the network; the route must be authenticated, and the app has no API surface today, so this is a real (small) code addition.
**D6 — ALB deferred to Phase 7.** *Decision:* no load balancer in the baseline. *Alternatives:* ALB now (+$18–22/mo, one target, no scaling benefit), Nginx on the box (already effectively chosen for TLS). *Consequence:* no target-group health checks and no `HTTPCode_*` metrics, which is why §9's second alarm has a documented substitute; the app has no health endpoint yet either, so an ALB today would probe `/` and learn little.
**D7 — Terraform for provisioning, Ansible for configuration.** *Decision:* split by lifetime. *Alternatives:* all-Terraform with `remote-exec` (fragile, re-provisions on config change), all-Ansible with `amazon.aws` modules (no plan artefact, weaker state). *Consequence:* two tools to learn, but `terraform plan` makes each change set inspectable and Ansible stays re-runnable on a live host.
**D8 — KMS CMK over SSE-S3.** *Decision:* customer-managed keys for RDS and S3. *Alternatives:* SSE-S3/aws-managed keys (free, no key policy to review), no encryption (not defensible). *Consequence:* +~$1/mo and a key policy to maintain; in exchange, key rotation, grants and CloudTrail visibility into key use are demonstrable — which is the point of the exercise.
**D9 — Keep Clerk.** *Decision:* Clerk stays as the SaaS identity provider. *Alternatives:* self-hosted auth (Better Auth/NextAuth) — a rewrite of the tenant boundary; AWS Cognito — a migration of users and orgs, plus a mapping layer for `orgId`/`orgRole`. *Consequence:* tenant identity is unchanged and demonstrably preserved; the course's "SaaS" unit is satisfied by a real third-party service; Clerk's availability is an external dependency, and the secret key must be rotated (§17).

## 16. Execution rules and safety limits

The owner has given standing permission to execute this plan without per-step approval. Three limits replace the approval queue, and they exist because the operator identity has full account access.

**Limit 1 — namespace.** Only resources tagged `Project=expensehub` and named `expensehub-*` may be created, changed or removed. No command may touch another project's VPC, bucket, role, key, log group or instance. Any resource discovered outside that namespace is reported, not modified.

**Limit 2 — cost ledger.** Every billable creation is announced with its estimated monthly cost and appended to the running total before it runs. The baseline is ≈ $22–30/mo; anything that pushes past $30 requires a written reason. Resources that bill hourly while idle (NAT Gateway, ALB, Fargate) are not created unless the cost line is accepted first.

**Limit 3 — destructive pause.** These are announced with the exact target list and a one-line justification, then run only after a short pause for objection:

- `terraform destroy`, and any `-target` destroy
- `terminate-instances`, `delete-db-instance` (without a verified final snapshot), `delete-bucket` (non-empty), `delete-repository --force`
- restoring a snapshot over the live database, or enabling Multi-AZ (doubles the RDS line)
- deleting or rewriting IAM policies that the running instance depends on
- anything that would remove data: `DELETE`/`TRUNCATE` against RDS, lifecycle rules that expire current objects

**Runs freely (read-only or local):** `aws sts get-caller-identity`; `describe-*`, `list-*`, `get-*`; `terraform init` / `validate` / `plan`; `npm install`, `npm test`, `npm run build-local`; file edits; `docker compose config`; `ansible-playbook --check`.

**Logged, then executed:** `terraform apply` for the network, data and compute layers; ECR repository creation; CodeBuild project and a build; EC2 launch; Ansible deploy against the live host; CloudWatch log group, alarms and dashboard; the Budget; optional CodePipeline. Each is recorded in the phase evidence and in the running cost total.

**One habit that stays:** `terraform plan` is always captured before `apply`, and the diff is read. Not because permission is required, but because a plan is the only cheap moment to notice that a change set contains something nobody intended.

## 17. Open questions

| # | Question | Blocks | Default if unanswered |
|---|---|---|---|
| Q1 | Has the Clerk secret key (exposed in `411bafd`, `3384bfb`) actually been rotated? | Step 8 (cutover) | Treat as **not rotated**; rotate before cutover |
| Q2 | Which region — `ap-south-1` or `ap-southeast-2`? | Step 2 (all ARNs/AMIs) | `ap-south-1` |
| Q3 | Is there a domain, and can its DNS be pointed at an EC2 public IP? Is a certificate obtainable via ACME? | Step 8 (TLS), Clerk origins | HTTP-only on the public IP; document the limitation |
| Q4 | What is the monthly budget cap for the 50/90/100% alerts? | Step 9 | $30 (baseline upper bound) → alerts at $15/$27/$30 |
| Q5 | Will the repository ever be made public? | Whether git history must be scrubbed rather than only rotated | Assume public; rotate, do not rewrite history |
| Q6 | Course deadline and graded demo window? Secondary verification items: whether `aws_ssm` needs a staging bucket for Ansible file transfer (§8), and which instance classes the free tier really covers (§14) | How far down §10 step 10 is affordable | Baseline only; no Phase 7 extras |

## 18. Related documents

| Document | What it covers |
|---|---|
| [REPOSITORY_AUDIT.md](./REPOSITORY_AUDIT.md) | What is in the repo at `9b77168`: stack, surface, defects, test gaps |
| [CURRENT_ARCHITECTURE.md](./CURRENT_ARCHITECTURE.md) | The GCP design as it exists today — the baseline this plan departs from |
| [AWS_SERVICE_MAPPING.md](./AWS_SERVICE_MAPPING.md) | Service-by-service GCP → AWS equivalence, including what has no equivalent |
| [IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md) | Phases P0–P9, sequencing and acceptance criteria per phase |
| [../architecture.md](../architecture.md) | The current cloud architecture narrative (GCP: VM + Cloud SQL + private bucket, Ansible deploy) |
| [../report.md](../report.md) | The project report: problem, features, tenancy model, service map |

Where this plan and `../architecture.md` disagree, this plan governs for the AWS target and `architecture.md` remains the accurate description of what is deployed **today** until cutover. `HANDOVER.md` is stale (old repo URL, Node 22, receipt upload listed as outstanding) and is not a source for anything here.
