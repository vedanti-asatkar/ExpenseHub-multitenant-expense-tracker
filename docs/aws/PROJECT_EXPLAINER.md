# ExpenseHub — the six things the report must explain

Addendum to `docs/report.md` for the AWS deployment. Every number here comes from
the live stack (`ap-southeast-2`, account `569100044425`) or from the repository.
Where something is a gap, it is labelled as one.

---

## 1. Application architecture

The browser never talks to a database or a bucket. It talks to one Next.js server
process running in a container on EC2; that process holds every credential.

```mermaid
flowchart LR
  B["Browser<br/>React 19 client components"]
  subgraph EC2["EC2 t4g.small · Docker: expensehub :80 → :3000"]
    P["src/proxy.ts<br/>Clerk session + next-intl routing"]
    R["Server Components<br/>dashboard · expense list"]
    A["Server Actions<br/>createExpenseAction · deleteExpenseAction"]
    T["getExpenseTenant()<br/>organizationId · userId · role"]
    Q["ExpenseQueries.ts<br/>all SQL"]
    S["ReceiptStorage.ts<br/>upload · presign"]
  end
  C["Clerk (SaaS)<br/>users · organizations · roles"]
  DB[("RDS PostgreSQL 16<br/>private subnets")]
  O[("S3 receipts<br/>private · SSE-KMS")]

  B -->|HTTPS/HTTP| P
  P --> R
  B -->|form POST| A
  R --> T
  A --> T
  T -->|"auth()"| C
  R --> Q
  A --> Q
  A --> S
  R --> S
  Q -->|pg pool| DB
  S -->|instance role, no keys| O
```

**Three layers, one rule each.**

| Layer | What runs there | Rule that keeps it safe |
|---|---|---|
| Presentation | React Server Components + client components | Renders only what the server already scoped; hiding a button is never the control |
| Server-side logic | Server Actions (`'use server'`) and `src/features/expenses/*` | The only write path; validates user fields with Zod, then delegates scoping |
| Data | Drizzle over `pg` → RDS; AWS SDK → S3 | Tenant predicate in every query; storage key always prefixed by the caller's org |

There is **no REST or GraphQL surface**, so there is no separate API tier to
secure. The single HTTP endpoint is `GET /api/health` (liveness + `select 1`).

---

## 2. Multi-tenancy: how an organization id prevents leakage

Tenancy is **application-enforced**, not database-enforced. That is a deliberate
trade-off and must be stated that way: the same schema serves all tenants, so a
query that forgets its predicate leaks data and the database will not stop it.

The defence has four independent parts.

| # | Control | Where | What it stops |
|---|---|---|---|
| 1 | Tenant is derived, never submitted | `getExpenseTenant()` reads `auth()` → `{ userId, orgId, orgRole }`; no schema, form field or URL param contains `organizationId` | Mass assignment / forged org id |
| 2 | One filter builder for every query | `visibleExpenses(tenant)` — admin: `org = tenant.org`; member: `org = tenant.org AND owner = tenant.user` | A forgotten predicate at a new call site |
| 3 | Row-by-id operations match **id and organization id** | `deleteOrganizationExpense` uses `and(eq(id), eq(organizationId))` with `.returning()` | IDOR by guessed id |
| 4 | Storage keys are prefixed and re-checked | objects at `receipts/<safeOrgId>/<uuid>`; `resolveReceiptUrl` returns `null` for any other prefix before signing | Reading another tenant's receipt by editing a row |

**Proof, not assertion.** 18 of the 30 automated tests are tenancy tests run
against a real in-memory Postgres (`PGlite`) with the actual migrations. They were
mutation-tested: deleting the `organizationId` predicate from the admin branch,
the member branch, the delete, or the insert makes specific tests fail. That is
what "the isolation works" means here — a red test when the rule is broken, not a
code-review opinion.

**What is not covered.** No Postgres RLS, no FK to Clerk ids, no cleanup job — so
deleting a Clerk organization leaves orphan rows and orphan S3 objects. Adding a
second tenant-scoped write path outside `ExpenseQueries.ts` would silently bypass
control 2.

---

## 3. Deployment: code to running app

```mermaid
flowchart LR
  Dev[working tree] -->|tar, secrets excluded| S3src[(S3 deploy tarball)]
  Dev -->|or git clone| EC2
  S3src --> EC2[EC2 instance]
  EC2 -->|docker build --target migrator / runner| IMG[local arm64 images]
  IMG -->|push| ECR[(ECR)]
  ECR -->|pull| EC2
  EC2 -->|app.env from SSM SecureString| RUN[docker run :80 → :3000]
  RUN -->|awslogs| CW[CloudWatch /expensehub/app]
```

The sequence, exactly as executed:

1. **Provision** — `terraform -chdir=infra apply` creates VPC/subnets/SG/NACL,
   S3, KMS, ECR, RDS, IAM, EC2, log group, alarms, budget (41 resources).
2. **Package** — `tar czf` the working tree excluding `node_modules`, `.git`,
   `.next` and the secrets files; upload to S3 (34 MB) because the instance must
   not clone a repository that lacks unpushed work.
3. **Publish secrets** — `deploy/aws/deploy.sh` writes `app.env` (DB URL, Clerk
   keys, bucket, region) to the SSM parameter `/expensehub/app.env` as a
   SecureString; it never appears in a command line or in CloudTrail text.
4. **Trigger** — `aws ssm send-command` runs `deploy/aws/bootstrap.sh` detached
   (`nohup`), because a build on a 2 GiB host outlives SSM's 15-minute cap.
5. **Bootstrap on the host** — install Docker + AWS CLI v2 if absent, create 2 GB
   swap, fetch the tarball, `aws s3 cp` the env file (instance role), ECR login,
   `docker build --target migrator`, `docker build --target runner
   --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, push both to ECR.
6. **Migrate before serving** — run the migrator container to completion with
   `app.env`; a non-zero exit aborts the deploy.
7. **Run** — `docker rm -f expensehub` then `docker run -d --restart
   unless-stopped -p 80:3000 --env-file ... --log-driver awslogs`.
8. **Verify** — poll `GET /api/health` until 200, then read
   `docker logs`/CloudWatch if it never turns green.

**Rollback** is "redeploy the previous tag": migrations are forward-only and
additive, so the old image runs against the new schema; a destructive migration
would require an RDS snapshot restore instead.

**Why this order.** Build → registry → pull keeps the image immutable and the host
stateless; migrate-before-run prevents a container serving against an old schema;
health-after-run is the only point where "deployed" becomes a fact rather than a
hope.

---

## 4. Security: threats addressed and controls implemented

| Threat | Control implemented | Evidence | Residual risk |
|---|---|---|---|
| Cross-tenant read (IDOR) | Session-derived org id + `and(id, organizationId)` on every single-row op | 18 isolation tests, mutation-verified | A new query outside `ExpenseQueries.ts` bypasses the pattern |
| Receipt exposure | Private bucket, Block Public Access, SSE-KMS, TLS-only policy, 15-min presigned GET, prefix check | `infra/data.tf`; `ReceiptStorage.ts` | Bucket name inside a stored `s3://` value is trusted; a stale row yields 403, not a leak |
| Credential leakage | No access keys anywhere; EC2 instance profile + IMDSv2 (hop limit 2); app.env 0600 from SSM SecureString | `infra/iam.tf`, `bootstrap.sh` | A compromised root process on the host can read IMDS |
| Secret in git history | Clerk secret committed in `411bafd`/`3384bfb`; **key rotated**, new value only in gitignored files | audit finding S-01 | History still contains the old key; scrub before publishing the repo |
| Admin access exposure | Port 22 never opened; SSM Session Manager/send-command only | `web-sg` rules | Anyone with `ssm:StartSession` on the account has a root shell |
| Unvalidated upload | Type allow-list (JPG/PNG/WebP), 10 MiB cap, UUID filenames | `ReceiptStorage.ts` | `File.type` is client-supplied — no magic-byte check |
| SQL injection | Drizzle parameterises every query; no string-built SQL | `ExpenseQueries.ts` | — |
| CSRF | Next.js Server Actions are same-origin, POST-only, with server-side action ids | `ExpenseActions.ts` | — |
| Over-privileged cloud identity | Inline policy scoped to `receipts/*`, no `s3:DeleteObject`, KMS narrowed by `ViaService`, no `iam:PassRole` in member policies | `infra/iam.tf`, `deploy/aws/iam/*.json` | The operator identity used for Terraform has full account access |
| Cost abuse | Members cannot create billable resources; budget alerts at 50/90/100% | `deploy/aws/iam/*.json`, `infra/monitoring.tf` | No WAF/rate limiting on the app itself |
| Transport interception | HTTP only today; S3 traffic is HTTPS | — | **No TLS on the app** until a domain + certificate exist |

---

## 5. Cost: estimated and actual

**Actual, from Cost Explorer on 2026-12-01:** `$0.00` for November and the first
day of December. Billing data lags up to 24 hours, and the account is on the AWS
Free Tier plan, so a zero today is expected rather than proof of zero cost.

**Estimate if billed at list price (ap-southeast-2):**

| Line | Configuration | Est./month |
|---|---|---|
| EC2 | `t4g.small`, 730 h | $12–15 |
| EBS | 30 GB gp3, encrypted | $2.5–3 |
| RDS | `db.t4g.micro`, 20 GB gp3 | $13–17 |
| S3 | ~5 GB receipts + requests | < $1 |
| ECR | 2 repos, few images | $0.10–0.20 |
| CloudWatch | logs 14-day retention, 2 alarms | $1–2 |
| KMS | 1 CMK | $1 |
| CodeBuild (when used) | ~10 builds × 5 min | $0.25–1 |
| **Baseline** | | **≈ $30–40** |
| Optional ALB + ASG | 1 ALB, 1 extra instance | +$18–22 |
| Optional WAF | 1 ACL + rules | +$6–7 |
| **Avoided** NAT Gateway | not created by design | would be +$33 |

Sydney runs ~15–25% above Mumbai; Mumbai is blocked by an Organizations SCP, which
is why the region is Sydney. The cost artefacts to show: the budget definition
(`$15` cap, 50/90/100% alerts), the SNS subscription, and a Cost Explorer
screenshot by service.

---

## 6. Reliability: what actually happens when something fails

Current topology is **one instance, one single-AZ database** — every row below is
a real outage, not a degraded mode.

| Failure | Detection | Recovery | Realistic time | Data loss |
|---|---|---|---|---|
| Container crashes | `restart unless-stopped` restarts it; `/api/health` flips to 503 | automatic; if it crash-loops, SSM session + `docker logs` | seconds (auto) / 10–20 min to diagnose | none (state is in RDS/S3) |
| Bad image deployed | health poll never reaches 200 | redeploy previous `image_tag` | 3–6 min | none |
| EC2 instance stops/dies | `app_status_check` alarm; HTTP fails | `terraform apply` recreates from AMI, Elastic IP reassociates, re-run deploy | **~15–25 min** | none (root volume disposable) |
| EC2 host corruption | status check alarm | replace instance as above | ~15–25 min | none, unless local files were used |
| RDS instance fails | connections error; `/api/health` 503; CPU/connection alarms | RDS restarts itself (single AZ) — typically 5–10 min; if it does not, restore a snapshot into a new instance and repoint `DATABASE_URL` | **5–10 min automatic; 20–40 min manual restore** | up to the last manual snapshot (RPO = snapshot age) |
| AZ availability-zone failure | everything down at once | no standby: rebuild the instance in the second public subnet, RDS is single-AZ and unavailable until AWS restores it | **~30–60 min**, and RDS cannot be fixed by us | same as above |
| Disk full on EC2 | Docker pulls/builds fail | grow the gp3 volume, extend the filesystem | 10–15 min | none |
| DB connection exhaustion | `Database pool error:` in logs; 503s | restart container (pool resets), then cap pool size | 5 min | none |
| Accidental data delete | user-visible immediately | snapshot restore | 20–40 min | up to snapshot |
| Region-level failure | everything | no multi-region story | hours; out of scope | — |

**The honest summary for the viva.** RTO is 5–10 minutes for a crashed process and
15–25 minutes for a lost instance, because infrastructure is code and the data is
outside the host. It is 30–60 minutes for an AZ failure, and **RPO is the age of
the last manual snapshot**, because the free-tier plan forbids automated RDS
backups (`backup_retention_period = 0`).

Three changes would move this from "acceptable for a demo" to "defensible for
production", in order of value per rupee:

1. **Automated RDS backups** (needs the paid plan) — turns RPO from hours into
   minutes with point-in-time recovery.
2. **Multi-AZ RDS** — removes the database from the AZ-failure path (~2× the RDS
   line).
3. **Launch template + Auto Scaling group behind an ALB** — removes the
   single-instance outage entirely (+$18–22/mo).
