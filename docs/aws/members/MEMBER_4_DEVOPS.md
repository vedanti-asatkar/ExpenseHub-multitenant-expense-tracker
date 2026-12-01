# Member 4 — Delivery, identity and operations

Scope: AWS CodeBuild, CodePipeline, IAM, CloudWatch, Budgets, Lambda, Ansible. Region `ap-southeast-2` (Sydney), account `569100044425`. Read this file alone.

| Artefact | Identifier |
|---|---|
| Role / profile | `arn:aws:iam::569100044425:role/expensehub-ec2-role`, profile `expensehub-ec2-profile` |
| Policies | inline `expensehub-ec2-policy`; managed `arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore` |
| Logs / alarms | `/expensehub/app` (14 d); `expensehub-app-cpu-high`, `expensehub-app-status-check` |
| EC2 | `i-0f2e6edab55a68fa9`, `t4g.small`, EIP `16.178.254.170`, IMDSv2, hop limit 2 |
| ECR | `569100044425.dkr.ecr.ap-southeast-2.amazonaws.com/expensehub/{app,migrator}` |

---

## 0. Current verified status (2026-12-01)

Legend: **LIVE** · **TESTED** · **PARTIAL** · **AUTHORED** · **PENDING**.

| Item | State | Evidence / note |
|---|---|---|
| EC2 instance role + least-privilege inline policy | **LIVE** | S3 prefix `receipts/*`, no `DeleteObject`, KMS via `ViaService`, ECR pull, logs, SSM parameter; `AmazonSSMManagedInstanceCore` |
| SSM administration, port 22 closed | **TESTED** | every deploy and status action in this project went through `ssm send-command` |
| Access keys | **NONE** | none created; the app uses IMDSv2 + instance profile |
| CloudWatch log group `/expensehub/app`, 14-day retention | **LIVE** | `awslogs` driver configured; no app logs yet because the container is not running |
| Alarms `expensehub-app-cpu-high`, `expensehub-app-status-check` | **LIVE, wired to SNS** | verified with `describe-alarms` |
| SNS topic + email subscription (`the project owner address (redacted in the public repository)`) | **LIVE, subscription unconfirmed** | the recipient must click the confirmation link or alarms notify nobody |
| AWS Budget `expensehub-monthly`, $15, 50/90/100% | **LIVE** | verified with `budgets describe-budgets` |
| GitHub Actions CI | **TESTED locally** (`npm run verify`: types, lint, 30 tests, i18n, knip) | remote CI has not run on this branch |
| `buildspec.yml` (arm64 → ECR) | **AUTHORED** | region corrected to `ap-southeast-2`; no CodeBuild project exists, so it has never run |
| Ansible playbook ported to AWS | **AUTHORED** | live deploys use SSM send-command instead |
| Per-member IAM users/groups/policies (`deploy/aws/iam/`) | **AUTHORED, not created** | awaiting approval; see `docs/aws/IAM_ACCESS_PLAN.md` |
| CodePipeline, CodeBuild project, Lambda, dashboard | **PENDING** | no resource exists |

**Depends on / provides.** Depends on Member 1 for the instance the role attaches to, on Member 2 for egress to ECR/S3/SSM, and on Member 3 for the log-worthy data paths. Provides identity, delivery, monitoring and cost control for all of them.

## 1. Your role in one page

You own the control plane around the app: who may do what (IAM), how a commit becomes a running container (CI/CD), what the system reports afterwards (CloudWatch), what it costs (Budgets), and the repeatable host procedure (Ansible). Your files: `infra/iam.tf`, `infra/monitoring.tf`, `buildspec.yml`, `.github/workflows/CI.yml`, `deploy/aws/{bootstrap.sh,deploy.sh}`, `deploy/ansible/playbook.yml`.

You do **not** own the network (Member 2: VPC `vpc-0240716c670d9aac8`, security groups, the deliberate absence of port 22), the database and storage (Member 3: RDS `expensehub-db`, bucket `expensehub-receipts-569100044425`, the CMK), or the compute and image contents (Member 1: instance type, AMI, `Dockerfile`, the two ECR repos). You consume their outputs and you gate them: no deploy without an image tag, no pull without an ECR grant, no log line without `logs:CreateLogStream` on that one group.

**"What did you build?"**

> The identity and delivery layer. One IAM role on the EC2 host — seven inline statements, ARN-scoped, trusted only by `ec2.amazonaws.com`, no access keys anywhere — plus the CI gates and the CodeBuild spec that produces arm64 app and migrator images, and the deploy chain that migrates before serving and blocks on `/api/health` returning 200 with `database:up`. Plus the observability and billing design: `/expensehub/app` at 14 days, two alarms, a tagged monthly budget. CodePipeline, the CodeBuild project, Budgets activation, the dashboard and Lambda are designed and not deployed — I say so.

---

## 2. Delivery and operations architecture

```mermaid
flowchart LR
  GH["GitHub<br/>ExpenseHub-multitenant-<br/>expense-tracker"]
  GHA["GitHub Actions CI.yml<br/>build-local · lint · types<br/>deps · i18n · unit · e2e"]
  BS["buildspec.yml / CodeBuild<br/>pre_build: ECR login, binfmt, buildx<br/>build: 2 targets @ linux/arm64<br/>post_build: 4 pushes + artefact JSON"]
  ECR[("Amazon ECR<br/>expensehub/app<br/>expensehub/migrator")]
  OP["deploy.sh<br/>ssm put-parameter SecureString<br/>+ ssm send-command"]
  ANS["Ansible playbook.yml — idempotent path, not used live"]
  EC2["EC2 i-0f2e6edab55a68fa9<br/>bootstrap.sh: pull migrator,<br/>migrate, pull app, run, health"]
  CW["CloudWatch Logs<br/>/expensehub/app (14 d)"]
  AL["Alarms — cpu-high · status-check"]
  SNS["SNS expensehub-alerts<br/>only if alert_email set"]
  IAM{{"IAM — cross-cutting<br/>role + profile + SSM policy"}}
  GH --> GHA
  GH -->|source| BS
  GHA -.->|green build is a precondition, not a trigger| BS
  BS -->|docker push| ECR
  OP -->|AWS-RunShellScript| EC2
  ANS -.->|port 22 closed| EC2
  ECR -->|docker pull| EC2
  EC2 -->|awslogs| CW
  CW --> AL
  AL -.->|alarm_actions empty today| SNS
  IAM --- EC2
  IAM --- BS
```

Two independent paths: verification (Actions) proves the code is sound; the artefact path (buildspec → ECR) produces what runs. Nothing makes the second wait for the first, because no CodeBuild project exists yet. IAM is a hexagon because it is not a stage — it is the permission set every arrow depends on.

---

## 3. IAM, explained properly

**Trust policy.** `Principal: { "Service": "ec2.amazonaws.com" }`, `Action: sts:AssumeRole`. The principal is a **service**, not an account or a person: only EC2 may hand these temporary credentials to an instance. No human, no Lambda, no other account can assume it.

**The inline policy** (`aws_iam_role_policy.ec2`, name `expensehub-ec2-policy`), seven statements:

| Sid | Actions | Resource | Why |
|---|---|---|---|
| `ReceiptObjects` | `s3:PutObject`, `s3:GetObject` | `arn:aws:s3:::expensehub-receipts-569100044425/receipts/*` | Upload, presign a 15-min GET |
| `ListReceiptPrefix` | `s3:ListBucket` | bucket ARN, `StringLike s3:prefix = receipts/*` | Prefix listing, no enumeration |
| `UseProjectCmk` | `kms:Decrypt`, `kms:GenerateDataKey` | `arn:aws:kms:ap-southeast-2:569100044425:key/06ef375f-e67a-43fa-9495-079a709c09c3` | SSE-KMS put/get on one key |
| `EcrLogin` | `ecr:GetAuthorizationToken` | `*` | The action has no ARN |
| `EcrPull` | `BatchGetImage`, `GetDownloadUrlForLayer`, `BatchCheckLayerAvailability` | the two repo ARNs | `docker pull` both images |
| `WriteAppLogs` | `logs:CreateLogStream`, `logs:PutLogEvents` | `/expensehub/app` ARN + `:*` | The `awslogs` driver |
| `ReadProjectParameters` | `ssm:GetParameter` | `parameter/expensehub/*` | Read `/expensehub/app.env` |

**Prefix-scoped S3.** One instance serves all tenants, so it cannot hold per-tenant credentials — there is exactly one identity. The org boundary lives in code (`receipts/<safeOrgId>/<uuid>.<ext>`, built from the Clerk session and prefix-checked before signing); IAM enforces the **bucket and prefix boundary**. Scoped to `receipts/*`, even a key built from attacker input cannot reach another bucket or prefix. Say the limit out loud: IAM gives you the prefix, code gives you the tenant.

**No `DeleteObject`.** The app never deletes a receipt; lifecycle expiry is S3's job and needs no object permission. Removing one action is the cheapest guard against a bug or a bad script wiping evidence — the call fails closed with `AccessDenied` instead of succeeding.

**KMS narrowed.** One key ARN, and only the two operations SSE-KMS needs (`GenerateDataKey` to wrap, `Decrypt` to unwrap) rather than `kms:*`. The migration plan §7 specifies a further `kms:ViaService = s3.ap-southeast-2.amazonaws.com` condition, which would confine key use to requests arriving *through S3* rather than a direct `Decrypt` from the container. **The applied policy narrows by key ARN only; `ViaService` is proposed and absent from `infra/iam.tf` — to be confirmed against the deployed policy, and do not claim it in the report.**

**Why SSM parameter access exists.** `bootstrap.sh` calls `aws ssm get-parameter --name /expensehub/app.env --with-decryption`, so without `GetParameter` on `parameter/expensehub/*` that fails; scoped to `*` it would read every parameter in the account. It grants `GetParameter` only — not `PutParameter`, not `GetParametersByPath` — so the host reads its config and cannot rewrite it.

**What `AmazonSSMManagedInstanceCore` adds.** An AWS-managed policy (attach/detach only, not editable) covering the agent's registration plus `ssmmessages:*` and `ec2messages:*` for the control/data channel. That is what makes `ssm send-command` and `start-session` work, and why port 22 can stay closed. It grants no S3, KMS, ECR or parameter access — that is all inline.

**Users, groups, roles.** A *user* is a long-lived identity with a password or `AKIA` key; a *group* only collects users so a policy attaches once; a *role* is assumed temporarily via STS by a trusted principal. ExpenseHub has no user on the instance, no group, and one role. The profile `expensehub-ec2-profile` is the wrapper EC2 actually attaches — `iam.tf` owns it, `compute.tf` references it by name. At runtime the SDK asks IMDSv2 for credentials tied to the role and refreshes them automatically: no key to leak, nothing to rotate on a schedule, revocation is one policy edit at the next refresh. The trust policy is the only credential that exists on the host.

---

## 4. Monitoring and logging as built

**Log group.** `aws_cloudwatch_log_group.app` → `/expensehub/app`, `retention_in_days = 14`. Terraform creates it *before* the container starts, because the `awslogs` driver does not create groups and the role holds `CreateLogStream`/`PutLogEvents` but not `CreateLogGroup`. Streams are `app/<container-id>`, from `--log-opt awslogs-stream-prefix=app`.

**Path of one log line.** `logger.info(...)` in `src/libs/Logger.ts` (LogTape, category `['app']`, console sink with the JSON-lines formatter, level from `NEXT_PUBLIC_LOGGING_LEVEL=info`) → container stdout → the `awslogs` driver → the group. The optional Better Stack sink is a second, third-party destination, off unless its token and host are set; it does not feed CloudWatch.

**The two alarms.**

| Label | Alarm name | Metric | Stat / period / periods | Threshold | Detects |
|---|---|---|---|---|---|
| `app_cpu_high` | `expensehub-app-cpu-high` | `AWS/EC2 CPUUtilization`, `InstanceId=i-0f2e6edab55a68fa9` | Average / 300 s / 2 | `> 80` | Genuine saturation: runaway process, a build on the box, a traffic spike on a burstable instance. Two periods means a 30-second burst pages nobody |
| `app_status_check` | `expensehub-app-status-check` | `AWS/EC2 StatusCheckFailed` | Maximum / 300 s / 1 | `>= 1` | The instance is broken, not busy: host or hypervisor failure, bad networking, unresponsive kernel |

Both set `treat_missing_data = "notBreaching"` so a gap cannot fake an alarm, and both take actions from `local.alarm_actions`, which is `[]` unless `var.alert_email` is set — the SNS topic `expensehub-alerts` has `count = 0` by default. The alarms exist and change state; **nobody is notified**.

**Deliberately missing.** No dashboard (the §9 "is it up, fast, cheap" board is Phase 6), no 5xx metric filter (it needs parsable status from the app; the documented substitute is `StatusCheckFailed`, i.e. alarm 2), no RDS CPU/connection/storage alarms, no canary. Do not present these as done.

**How `/api/health` upgrades the signal.** `src/app/api/health/route.ts` runs `select 1` through Drizzle on every request, `dynamic = 'force-dynamic'`, runtime `nodejs`, `Cache-Control: no-store`; 200 `{status:'ok',database:'up',uptime,timestamp}` or 503 `{status:'degraded',database:'down',…}`, with the error logged and not returned. A 200 from `/` proves React rendered; a 200 here proves the process is up **and** the pool reaches PostgreSQL. That is "container running" versus "app usable", and it is why the deploy can fail closed.

---

## 5. CI/CD as built

**GitHub Actions.** `.github/workflows/CI.yml`, on `push` and `pull_request` to `main`; five jobs, all `ubuntu-latest`, `timeout-minutes: 10`, Node 24.

| Job | Key steps | Proves |
|---|---|---|
| `build` | `npm run build-local`; `.next/cache` keyed on lockfile + `src/**` | Compiles with no database (in-memory PGLite); App Router graph valid |
| `static` | `commitlint` (PR range), `next typegen && lint`, `check:types`, `check:deps` (knip), `check:i18n` | No type/lint errors, no unused exports or deps, `en`/`fr` keys agree |
| `unit` | `npm run test -- --coverage` in the Playwright image, coverage → Codecov | The 30 tests pass, including 18 tenant-isolation tests |
| `storybook` | `npm run storybook:test` | Stories render and assert |
| `e2e` | `needs: [build]`, Playwright on :3008 with the real `CLERK_SECRET_KEY`, optional Chromatic | Sign-in and the real user journey work |

`build`/`static`/`unit` use the placeholder `sk_test_ci_placeholder`; only `e2e` reads the real secret. CI never touches AWS, never builds an image, never deploys — no AWS credentials.

**`buildspec.yml`.**

```text
pre_build   sts get-caller-identity → registry/URIs
            IMAGE_TAG = first 12 chars of CODEBUILD_RESOLVED_SOURCE_VERSION
            aws ecr get-login-password | docker login
            tonistiigi/binfmt --install arm64; docker buildx create --name expensehub-builder --use
build       buildx --platform linux/arm64 --target migrator  (:SHA and :latest)
            buildx --platform linux/arm64 --target runner --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
post_build  push app:SHA, app:latest, migrator:SHA, migrator:latest
            write imageDetail.json + build-info.json
artifacts   imageDetail.json, build-info.json
```

Immutable `:SHA12` plus a mutable `latest` alias, so a deploy names exact bytes and a rollback is "re-run with the previous SHA".

**Build arg vs secret.** `NEXT_PUBLIC_*` is inlined into the client bundle at build time, so the publishable key *must* be present during `next build` — and it is public by definition, it ships to every browser. `CLERK_SECRET_KEY` must never be a build arg: build args appear in image metadata and `docker history`, so a secret passed that way is baked in and cannot be un-baked except by rotation. The secret arrives at **runtime** in `/opt/expensehub/app.env`, from an SSM SecureString, mode 0600.

**Honest defect:** `env.variables` still sets `AWS_DEFAULT_REGION: ap-south-1`, the legacy default, while the stack is in `ap-southeast-2`. As written the build would authenticate and push in the wrong region. Nothing has run because the project does not exist. Fix it before demonstrating — **to be confirmed**.

**The deploy path** — two implementations of six steps; `deploy.sh` is what ran, the playbook is the repeatable version.

| Step | `bootstrap.sh` (live, via SSM) | `playbook.yml` (unused live) |
|---|---|---|
| 0 host | 30 × 10 s for `docker` + service active | `apt` + `service` tasks |
| 1 env | `ssm get-parameter --with-decryption` → `/opt/expensehub/app.env` 0600 | `template: app.env.j2`, same, 0600 |
| 2 registry | `ecr get-login-password \| docker login` | same, `changed_when: false` |
| 3 migrate | pull migrator, `docker run --rm --env-file` | pull, then `docker_container cleanup: true` |
| 4 app | pull app, `docker rm -f`, `docker run -d --restart unless-stopped` | `docker_container`, `80:3000`, `unless-stopped` |
| 5 prove | poll `/api/health` 120 s; on failure last 40 log lines, `exit 1` | `uri`, 200, 12 retries × 5 s |
| 6 logs | `--log-driver awslogs` + group/region/prefix | `log_driver: awslogs`, same options |

`deploy.sh` reads Terraform outputs (`instance_id`, `db_address`, `bucket_name`, `ecr_app_url`), assembles the env file, `ssm put-parameter --type SecureString --overwrite`, base64s `bootstrap.sh` into an `AWS-RunShellScript` `send-command`, waits, prints stdout, then curls the public health endpoint. No inbound port opens.

**Order is mandatory: pull migrator → migrate → pull app → run → health.** The app starts against whatever schema exists; booting before the migration means querying columns that are not there, which looks like an application bug and is an ordering bug. Migrating first also gives a clean abort point — a non-zero migrator exit leaves the old container serving. Hence `bootstrap.sh`: "a container that starts against an old schema is how a deploy turns into an outage".

**Ansible vs the script.** The playbook asserts inputs before touching the host, installs Docker/AWS CLI/`python3-docker`, adds a 2 GB swap file (a 1–2 GB instance OOMs Node without it) plus its `fstab` line, templates `app.env`, forces a fresh pull, runs migrations, starts the container and polls health — every task idempotent, so a second run changes nothing. It was ported to AWS but **the live deploy used SSM send-command, because no SSH session path is open** (port 22 closed by design; the `community.aws.aws_ssm` connection plugin is unvalidated for file transfer). Say that plainly.

---

## 6. Theory you must be able to explain

| Term | Explanation, anchored in ExpenseHub |
|---|---|
| **CI vs CD vs continuous deployment** | CI is automated verification of every change — `CI.yml` runs lint, types, deps, i18n, unit and E2E on every push and PR. Continuous *delivery* means every green build yields a deployable artefact and a human releases it; continuous *deployment* means the pipeline releases with no human. ExpenseHub is CI plus manual delivery: `buildspec.yml` can produce the image, a person runs `deploy.sh`, and no CodePipeline exists, so nothing is continuous past the commit. |
| **Immutable artefacts** | A tag identifies exact bytes; the container always comes from a pulled image, never a host build. That is why `deploy.sh` takes an `image-tag` and rollback is "re-run with the previous SHA". Building on the server would need a toolchain on the host, produce an artefact CI never tested, and make two deploys unprovably identical. |
| **OIDC federation vs long-lived keys** | With OIDC the CI provider presents a signed identity token, AWS verifies it against a trust policy and returns STS credentials valid for that run only — nothing to leak or rotate. `CI.yml` needs no AWS credentials because it never builds an image; CodeBuild would use a service role. No GitHub OIDC provider is configured here, which is an argument for keeping image builds in CodeBuild rather than Actions. |
| **Least privilege** | Smallest action set on the smallest resource — `PutObject`/`GetObject` on `<bucket>/receipts/*`, one CMK, two repos, one log group. Wildcards are dangerous because permissions compose silently: `s3:*` on `*` turns one path bug into "read every bucket in the account", and nothing in the logs marks when a permission became load-bearing. |
| **Roles vs users** | A user is long-lived with a password or `AKIA` key; a role is assumed temporarily via STS. The instance uses `expensehub-ec2-role` through `expensehub-ec2-profile`, so nothing is on disk to commit, copy or forget to rotate, and revocation is one policy edit at the next refresh. |
| **MFA** | A second factor on human sign-in, so a stolen password is not enough; it protects the console and CLI session, not the workload. The instance role has no MFA because no human logs in — the equivalent control is that only `ec2.amazonaws.com` may assume it. The operator account should have MFA; no policy in this repo documents it — **to be confirmed**. |
| **Metrics vs logs vs alarms** | A metric is a numeric series (`CPUUtilization`, 5-minute resolution); a log is text (`/expensehub/app`, 14 days); an alarm is a state machine over a metric that evaluates a threshold and fires actions. ExpenseHub has logs and two EC2-metric alarms, but no custom metric, no metric filter and no dashboard — and an alarm with empty `alarm_actions` is a state, not a notification. |
| **SLO/SLA and single-AZ risk** | An SLA is a contract with penalties, an SLO an internal target. There is no ALB, no ASG, one instance in AZ a (`subnet-08dfa73956a53a50f`) and one `db.t4g.micro` with backup retention **0** under the free-tier restriction. The honest SLO is best effort with single points of failure at compute and database, and no restore path short of a manual snapshot. |
| **Budgets and cost anomaly** | A budget compares actual or forecast spend with a cap and emails at thresholds; an anomaly detector learns a baseline and flags deviations. `monitoring.tf` defines a $15/month `COST` budget filtered to `user:Project=expensehub` with 50/90/100% actual and 100% forecast notices — **it is now live** (`expensehub-monthly`) because `budget_email` was supplied; verify with `aws budgets describe-budgets`. A budget alert never stops spend; it only tells you. |
| **Serverless and cold starts** | Lambda runs a function per event, no server to patch, billed per invocation and duration, paying an initialisation cost after idle. Natural jobs here are receipt thumbnailing or a stale-receipt sweep — but uploads already run inline, the instance is always on, and a function adds a role and a second deploy path. Deferred; no function exists. |
| **Config management and idempotence** | Declare the desired host state and converge to it; idempotence means a second run changes nothing and reports no change. `playbook.yml` does this with `apt: state=present`, `service: enabled`, `stat` before creating swap, `lineinfile` for `fstab`. `bootstrap.sh` is not idempotent by contrast — it always pulls and always recreates the container — fine for a deploy, and why Ansible is the better long-term path. |
| **"Shift left"** | Move checks earlier so a defect costs a red pipeline run instead of an incident. `CI.yml` does it: commitlint on the message, typegen and lint before build, `check:deps` for unused packages, `check:i18n` so a missing French key fails CI. The gap is that nothing tests the deploy path itself — neither script is exercised by CI. |

---

## 7. Exact files and configuration

| File | Contains | Point at in the viva |
|---|---|---|
| `infra/iam.tf` | Trust policy, role, seven-statement inline document, role policy, SSM attachment, instance profile | No `s3:*`, no `Action: "*"`, one justified `Resource: "*"` |
| `infra/monitoring.tf` | Log group + 14-day retention, conditional SNS + email subscription, two alarms, $15 tagged budget | `local.alarm_actions` conditional pattern; `count = 0` on the budget |
| `buildspec.yml` | CodeBuild v0.2: env, exported vars, pre_build/build/post_build, artefacts | Only the publishable key as a build arg; the `ap-south-1` line to fix |
| `.github/workflows/CI.yml` | Five jobs, Node 24 matrix, placeholder Clerk key except `e2e` | The gates; zero AWS credentials |
| `deploy/aws/bootstrap.sh` | Wait for Docker, SSM decrypt, ECR login, migrate, replace container with `awslogs`, health poll + log dump | Step 4 before step 5 |
| `deploy/aws/deploy.sh` | Terraform outputs → env → `ssm put-parameter` SecureString → base64 + `send-command` → wait → curl health | Secret goes to SSM, never on a command line |
| `deploy/ansible/playbook.yml` | Assert, apt, service, swap + fstab, ECR login, env template, pull, migrate, run, `uri` health | Idempotence: `stat`, `lineinfile`, `changed_when: false` |
| `src/app/api/health/route.ts` | `select 1`, 200/503 JSON, `no-store`, `force-dynamic`, `nodejs`, error logged not returned | `database: 'up' \| 'down'` is the point |
| `src/libs/Logger.ts` | LogTape: JSON-lines console sink, optional Better Stack sink, category `['app']` | stdout is the transport, `awslogs` the collector |

---

## 8. Status: implemented, partial, pending

**Implemented and verified.** Role `expensehub-ec2-role` with an `ec2.amazonaws.com`-only trust policy; inline policy `expensehub-ec2-policy`; `AmazonSSMManagedInstanceCore` attached; profile `expensehub-ec2-profile` on `i-0f2e6edab55a68fa9`; the no-key admin path (IMDSv2, hop limit 2, `ssm send-command`); log group `/expensehub/app` at 14 days; both alarms; CI with five jobs.

**Partial.** `buildspec.yml` is authored but **no CodeBuild project exists**, so it has never run — and it still names `ap-south-1`. Ansible was ported to AWS but the live deploy used SSM; the playbook has not run against this instance. The budget **now exists** (`expensehub-monthly`, $15, 50/90/100%) and both alarms are wired to the SNS topic — but the email subscription is **unconfirmed**, so a firing alarm currently notifies nobody until that link is clicked.

| Pending | Why |
|---|---|
| CodePipeline | ~$1/month, out of scope; CodeBuild alone already produces the artefact |
| CodeBuild project | Needs project, service role, arm64 compute; deferred with the pipeline |
| SNS subscription confirmation | Alarms fire into a topic with an unconfirmed email subscriber — the recipient must click the link |
| CloudWatch dashboard | Cost/scope; the "up, fast, cheap" board is Phase 6 |
| Lambda | No event-driven job yet; uploads are inline, host always on |
| 5xx metric filter | Needs parsable status lines from the app first |
| SNS notifications | Needs `alert_email`, then the subscription must be confirmed |
| Backup vault, automated RDS backups | Free tier caps automated retention at 0 days |

---

## 9. How to demonstrate it

Export operator credentials first: `eval "$(aws configure export-credentials --format env)"`. Region `ap-southeast-2`.

1. **Role and trust.** `aws iam get-role --role-name expensehub-ec2-role` — read `AssumeRolePolicyDocument`, one principal: `ec2.amazonaws.com`. Then `aws iam get-instance-profile --instance-profile-name expensehub-ec2-profile`.
2. **Inline policy.** `aws iam get-role-policy --role-name expensehub-ec2-role --policy-name expensehub-ec2-policy`. Walk `ReceiptObjects` (no `DeleteObject`), then `EcrLogin` and justify its `*`.
3. **No keys.** `aws iam list-access-keys --user-name expensehub-ec2-role` is the wrong API for a role (keys belong to users) and fails; the real check is `aws iam list-attached-role-policies` plus the trust policy, which shows the instance assumes a role instead of holding credentials. Contrast `aws iam list-users`: no instance identity exists.
4. **Managed policy.** `aws iam list-attached-role-policies --role-name expensehub-ec2-role` → one line, `AmazonSSMManagedInstanceCore`, the thing that replaces SSH.
5. **Live logs.** `aws logs tail /expensehub/app --follow`, then sign in, add an expense with a receipt, and let the JSON lines arrive. Note the `app/` stream prefix.
6. **Alarm state.** `aws cloudwatch describe-alarms --alarm-name-prefix expensehub-app` shows `StateValue`; to reach `ALARM`, run a CPU load via `ssm send-command` and wait two 5-minute periods. If time is short, explain `Period 300 × EvaluationPeriods 2` rather than fake a screenshot.
7. **Buildspec.** Read `pre_build`, `build`, `post_build` and the artefact list aloud, then state that no CodeBuild project exists — it is a specification, not a run.
8. **Health.** `curl -s http://16.178.254.170/api/health` → 200 `{"status":"ok","database":"up",…}`. Stop the container and show 503 to prove the probe is not decorative.

---

## 10. AWS CLI workflows

```bash
# READ-ONLY — role and trust policy
aws iam get-role --role-name expensehub-ec2-role \
  --query 'Role.{Arn:Arn,Created:CreateDate,Trust:AssumeRolePolicyDocument}'

# READ-ONLY — inline policy, prettified
aws iam get-role-policy --role-name expensehub-ec2-role \
  --policy-name expensehub-ec2-policy --query 'PolicyDocument' | python3 -m json.tool

# READ-ONLY — managed policies on the role
aws iam list-attached-role-policies --role-name expensehub-ec2-role

# READ-ONLY — prove no keys exist (expected: NoSuchEntity, roles have none)
aws iam list-access-keys --user-name expensehub-ec2-role

# READ-ONLY — follow application logs
aws logs tail /expensehub/app --region ap-southeast-2 --follow

# READ-ONLY — retention and stored bytes
aws logs describe-log-groups --region ap-southeast-2 --log-group-name-prefix /expensehub \
  --query 'logGroups[].{name:logGroupName,retention:retentionInDays,storedBytes:storedBytes}'

# READ-ONLY — error lines, last 24 h
aws logs filter-log-events --region ap-southeast-2 --log-group-name /expensehub/app \
  --start-time $(( ($(date +%s) - 86400) * 1000 )) --filter-pattern '"error"' \
  --query 'events[].{ts:timestamp,msg:message}' --output table

# READ-ONLY — alarm inventory and state
aws cloudwatch describe-alarms --region ap-southeast-2 --alarm-name-prefix expensehub-app \
  --query 'MetricAlarms[].{Name:AlarmName,State:StateValue,Metric:MetricName,Threshold:Threshold}'

# READ-ONLY — why an alarm is in that state
aws cloudwatch describe-alarm-history --region ap-southeast-2 \
  --alarm-name expensehub-app-cpu-high --history-item-type StateUpdate --max-items 5

# READ-ONLY — CPU as CloudWatch sees it, last hour
aws cloudwatch get-metric-statistics --region ap-southeast-2 \
  --namespace AWS/EC2 --metric-name CPUUtilization \
  --dimensions Name=InstanceId,Value=i-0f2e6edab55a68fa9 \
  --start-time "$(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%SZ)" \
  --end-time "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --period 300 --statistics Average

# READ-ONLY — budgets (empty list: budget_email is unset)
aws budgets describe-budgets --region ap-southeast-2 --account-id 569100044425

# MUTATING — start a build. Fails with ResourceNotFoundException: no CodeBuild project
# exists yet. That error is the honest demo.
aws codebuild start-build --region ap-southeast-2 --project-name expensehub-build

# MUTATING — run a command over SSM (harmless example)
aws ssm send-command --region ap-southeast-2 --instance-ids i-0f2e6edab55a68fa9 \
  --document-name AWS-RunShellScript --comment "viva demo: uptime" \
  --parameters '{"commands":["uptime","docker ps --format \"{{.Names}} {{.Status}}\""]}' \
  --query 'Command.CommandId' --output text

# READ-ONLY once you have the id
aws ssm get-command-invocation --region ap-southeast-2 --command-id <COMMAND_ID> \
  --instance-id i-0f2e6edab55a68fa9 --query '{Status:Status,Out:StandardOutputContent}'
```

---

## 11. Evidence to capture later

- [ ] Trust policy JSON, `ec2.amazonaws.com` as the only principal — **to capture**
- [ ] Inline policy JSON, all seven statements, `DeleteObject` visibly absent — **to capture**
- [ ] `list-attached-role-policies`: one line, `AmazonSSMManagedInstanceCore` — **to capture**
- [ ] A real `/expensehub/app` stream with timestamped JSON app lines, not synthesised — **to capture**
- [ ] One alarm in `ALARM`, with `describe-alarm-history` showing the transition — **to capture**
- [ ] `/api/health` body plus status code, ideally with the 503 counterpart — **to capture**
- [ ] GitHub Actions run summary, five jobs green, commit SHA visible — **to capture**
- [ ] CodeBuild phase log — **impossible until the project exists; say so**
- [ ] CodePipeline graph, budget email — **not available; do not fabricate**

---

## 12. Viva questions with answers

**Q1. Why a role instead of access keys?** A key is a static secret that must exist somewhere — env file, image layer, CI variable — and every copy is a leak path. The role is assumed by EC2 through the instance profile and issues short-lived STS credentials that rotate themselves, so revocation is one policy edit. There is no `AKIA` string in the repo or image.

**Q2. What happens when the app requests credentials inside the container?** The SDK calls IMDSv2: `PUT /latest/api/token` for a session token, then a token-bearing `GET` for the role credentials. It works only because `compute.tf` sets `http_tokens = "required"` **and** `http_put_response_hop_limit = 2` — at the default of 1 the extra hop across the Docker bridge makes IMDS unreachable and every AWS call fails with "no credentials".

**Q3. Why is `iam:PassRole` dangerous?** It lets a principal hand a role to a service, which then acts with that role's permissions. Grant it on `*` and a low-privilege identity can launch a Lambda or instance wearing an admin role — escalation that never appears as a direct grant. The instance policy has no `iam:*` action, so the host cannot create or pass a role.

**Q4. What does least privilege mean for this policy?** Smallest action on smallest resource, per consumer: `PutObject`/`GetObject` on `<bucket>/receipts/*`, one CMK, two repos, one log group, `parameter/expensehub/*`. The single `Resource: "*"` is `ecr:GetAuthorizationToken`, which has no ARN by design, and the comments say so. `s3:*`, `logs:*` or `kms:*` would be findings.

**Q5. Why can the app not delete receipts?** `DeleteObject` is absent from `ReceiptObjects`, so the call returns `AccessDenied`. The app has no delete feature and lifecycle rules expire objects without object permissions, so the omission costs nothing and removes a class of destructive bug — permission design substituting for code discipline.

**Q6. What does CloudWatch receive, and what does it not receive?** The container's stdout/stderr via `awslogs` into `/expensehub/app` — the JSON lines LogTape writes: request logs, health-probe errors, startup output. It receives no app metrics (none exist), no Docker daemon logs, nothing from the Better Stack feed, nothing from RDS. Retention is 14 days, then the data is gone.

**Q7. Difference between a metric and an alarm?** A metric is a time series published by a service; an alarm is a rule that reads one metric with a statistic, period and evaluation count and holds a state — `OK`, `ALARM`, `INSUFFICIENT_DATA`. `CPUUtilization` exists whether or not anyone watches; `expensehub-app-cpu-high` is the thing evaluating `Average > 80` twice and firing actions, if any were configured.

**Q8. Why 14-day retention?** Long enough to debug a deploy and a graded demo, short enough that storage cost stays negligible — CloudWatch bills per GB ingested and stored, and the plan budgets $1–2/month for logs. It also limits exposure: less retained log text is less retained personal data if a line ever contains some.

**Q9. How would you detect a 500 spike?** Today you cannot, automatically: no metric filter and no request log with a parsable status. The answer is a metric filter on `/expensehub/app` for status or `level: error`, alarmed above 5 in 5 minutes — what §9 specifies and what is unbuilt. The stopgap, `StatusCheckFailed`, detects a dead host, not a failing app.

**Q10. What does a budget alert do and not do?** It compares actual or forecast spend with a cap and emails at the thresholds — 50/90/100% actual, 100% forecast, filtered to `user:Project=expensehub`. It never stops or throttles anything; spend continues and you learn afterwards. Right now it does not even do that, because `budget_email` is empty and the resource is `count = 0`.

**Q11. What would Lambda add, and why is it deferred?** Event-driven work with no host to patch: an S3 `ObjectCreated` trigger to thumbnail or scan a receipt, or a scheduled stale-receipt job, billed per invocation and idle at zero. It is deferred because uploads already run inline, the instance is always on so there is no idle cost to remove, and a function adds a role, a deploy path and an observability story for an unrequested feature.

**Q12. What does CodePipeline add over CodeBuild alone?** CodeBuild runs one build and stops; CodePipeline chains source → build → deploy with artefacts passed between stages, retries and an execution history. `buildspec.yml` already writes `imageDetail.json` and `build-info.json` for a pipeline to consume, but no pipeline exists — today the chain has two manual gaps: starting the build, and running `deploy.sh`.

**Q13. What does Ansible guarantee that a shell script does not?** Declared end state and idempotence: re-running converges and reports `changed` only where reality differed, and it asserts inputs before touching the host. `bootstrap.sh` is imperative — always pulls, always recreates, and if it dies halfway you work out how far it got. The caveat: the script is what actually ran, because no SSH or SSM-connection path was validated.

**Q14. What does `/api/health` prove that a homepage 200 does not?** A homepage 200 proves React rendered; it can succeed with a dead pool if the page is static or cached. `/api/health` executes `select 1` through the real Drizzle connection on every request with `no-store`, so 200 means "process up and PostgreSQL reachable" and 503 with `database: "down"` is actionable — which is why `bootstrap.sh` polls it and dumps 40 log lines when it stays red.

**Q15. How would you rotate the Clerk secret?** Replace it in the source of truth (SSM SecureString `/expensehub/app.env`, written from `deploy/ansible/secrets.yml`), re-run `deploy.sh` so the container is recreated with the new env, then revoke the old key in Clerk. No rebuild is needed because the secret is read at start, never baked into a layer. The blocker: `secrets.yml` and `.env.local` still hold placeholders, so sign-in does not work.

**Q16. Biggest operational risk?** One `t4g.small` in one AZ, one single-AZ `db.t4g.micro`, and **automated backups at 0 days** under the free-tier restriction — so a host or AZ failure, or a bad migration, has no automatic recovery and no point-in-time restore. The second risk is silent failure: alarms notify nobody and there is no dashboard or 5xx signal, so a user may report the outage first. Both are cost and scope decisions, to be stated not designed away.

---

## 13. Common mistakes / gotchas

- **Wildcard policies "to make it work".** `s3:*` on `*` or `Action: "*"` clears the immediate error and grants the account; every later bug inherits it. Debug with the `AccessDenied` message and CloudTrail, never by widening the ARN.
- **Committing `.env`.** `.env` is committed deliberately and holds **only** the public Clerk publishable key; `.env.local` and `.env.production.local` are gitignored and hold the secret. Adding the secret to `.env` "just for the demo" leaks it into history.
- **Root or long-lived keys.** Root has no permission boundary and cannot be restricted; an `AKIA` key on the instance defeats the whole design. The instance has neither — `list-access-keys` on it fails because roles have no keys.
- **Expecting `awslogs` without the log group.** The driver does not create it, and the role has `CreateLogStream`/`PutLogEvents` but not `CreateLogGroup`. Delete the Terraform group and the container runs with logs going nowhere; drop `CreateLogStream` and there is no stream at all.
- **Forgetting the ECR token lasts 12 hours.** A cached `/root/.docker/config.json` works all morning and fails the afternoon pull with `no basic auth credentials`. Both scripts log in on every run for exactly this reason.
- **Assuming alarms notify someone.** `alarm_actions` is `[]` while `alert_email` is unset, and even with a topic the subscription stays unconfirmed until the email link is clicked. `ALARM` with no subscriber is a dashboard colour, not an alert.
- **Treating green CI as proof of deployment.** CI proves the code compiles and tests pass on a GitHub runner with a placeholder key; it never touches AWS, never builds arm64, never deploys. Only `/api/health` returning `database: up` proves the system.
- **Trusting `buildspec.yml` as-is.** It names `ap-south-1`; the stack is in `ap-southeast-2`. Fix it before creating the project — **to be confirmed** once it runs.
- **Assuming S3 needs no other permission.** Region resolution uses `s3:ListBucket`, and this grant is conditioned on `s3:prefix = receipts/*`, which a `HeadBucket` call does not supply. Setting `AWS_REGION` in the container env avoids that path — **to be confirmed** with an end-to-end upload test.
- **Quoting the plan as if it were the deployment.** §7 describes a `kms:ViaService` condition and a `logs:DescribeLogStreams` grant that are **not** in `infra/iam.tf`. Read the Terraform, not the design document, when asked what is attached.
