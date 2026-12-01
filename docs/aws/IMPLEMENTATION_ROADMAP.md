# ExpenseHub — AWS Implementation Roadmap

| Field | Value |
|---|---|
| Document | `docs/aws/IMPLEMENTATION_ROADMAP.md` — Phase 0 implementation roadmap |
| Scope | Turn the audited local Next.js app into an AWS-deployed Cloud Computing course project (P0–P9) |
| Status | **Phase 0** — planning only; no AWS resource has been created, modified or deleted |
| Last verified | 2026-12-01 |
| Code baseline | commit `9b77168` (`main`, "Merge pull request #9 … feat/compose-ansible") |

## 1. How to use this document

- Phases are **sequential**. Each phase ends with a **safety checkpoint**: evidence captured, cost delta recorded, and a one-line status in this file. Execution does not block on approval.
- Commands are tagged `[READ-ONLY]`, `[WRITE]` (local code/files), `[AWS CREATE]` (billable, logged with an estimated monthly cost) or `[AWS DESTRUCTIVE]` (announced before running — the only class that pauses for a human). Nothing outside the `expensehub-*` namespace and the project's own Terraform state is ever touched.
- Every phase ends with **evidence** (log, screenshot, command output, file path) that can be pasted into `docs/report.md`. Capture it as you go; an unrecorded step does not count.
- Facts come only from `REPOSITORY_AUDIT.md` and the verified code at `9b77168`. Anything not verified is marked "to be confirmed" or "proposed" — never guessed.
- Region is a **P2 decision**: recommend `ap-south-1` (Mumbai, cheaper, lower latency for an India-based project) over the CLI default `ap-southeast-2` (Sydney, ~15–25% higher). Pricing below is approximate ap-south-1 on-demand, before free tier.
- Baseline cost target ≈ **$22–30/mo** ($2–5 within 12-month free tier). Any design that adds more must be approved and logged in the cost sheet.

## 2. Master roadmap

| Phase | Objective | Key outputs | Safety checkpoint | Est. effort (h) | Depends on |
|---|---|---|---|---|---|
| P0 | Audit (done) | `REPOSITORY_AUDIT.md`, `CURRENT_ARCHITECTURE.md`, `AWS_SERVICE_MAPPING.md`, `AWS_MIGRATION_PLAN.md`, this file | Documents reviewed and consistent | 0 (done) | — |
| P1 | Verify locally; add isolation tests; fix app defects | Working local stack, first tenant-isolation test, `/api/health`, PII/APP_URL/prod-receipt fixes | All local checks green; evidence captured | 6–8 | P0 |
| P2 | Network design and apply (free resources) | Terraform VPC/subnets/IGW/routes/SG/NACL, reviewed plan, applied network | Plan attached; zero billable resources created | 4–6 | P1 |
| P3 | Database + storage + S3 code change | RDS PostgreSQL, private S3, rewritten `ReceiptStorage.ts`, migration re-run | Receipt round-trip works; cost delta recorded | 6–8 | P2 |
| P4 | Registry + build + compute + first deploy | ECR, CodeBuild, EC2 `t4g.small` arm64, SSM, instance role, live app | Live URL + `/api/health` 200; monthly cost logged | 8–10 | P3 |
| P5 | Security hardening | IAM least privilege, bucket policy, KMS, TLS decision, PII fix verified | Security checklist evidence archived | 4–6 | P4 |
| P6 | CI/CD + monitoring + budgets | Ansible port, CodePipeline (optional), CloudWatch, Budgets | Alarms + budget alerts active; redeploy reproducible | 6–8 | P5 |
| P7 | Optional services | ALB+ASG scale demo, Lambda monthly report via EventBridge→internal route, CloudFront/WAF documented | Cost note written before each addition; skipped items documented | 6–12 (optional) | P6 |
| P8 | Test matrix + evidence | Isolation, RBAC, S3 privacy, restore drill, scaling, cost results | Every matrix row passes or is waived with a reason | 6–8 | P6 (+P7 if adopted) |
| P9 | Final documentation | Diagrams, service/unit mapping, cost sheet, deployment guide, contribution notes | Submission pack complete and internally linked | 4–6 | P8 |

Critical path: P0 → P1 → P2 → P3 → P4 → P5 → P6 → P8 → P9. P7 is optional and sits between P6 and P8 only if the scaling/Lambda evidence is required.

## 3. Phase detail

### P1 — Local verification, isolation tests and app fixes

**Objective:** Prove the audited app actually runs locally and lock tenant isolation with tests before any cloud work. **Preconditions:** Node 24, npm 11, Clerk test keys in gitignored `.env.local`; no AWS action.

**Checklist**
1. `[WRITE]` `npm install` in repo root; record Node/npm versions.
2. `[READ-ONLY]` `npm run db:migrate` (PGLite/`local.db` via `drizzle.config.ts`); confirm all three migrations in `migrations/` apply.
3. `[WRITE]` `npm run dev`; open `http://localhost:3000` and the dashboard; screenshot both.
4. `[READ-ONLY]` `npx vitest run --project unit`; capture the pass count. (The `ui` project needs a Chromium download; skip it and note why.)
5. `[OPTIONAL]` E2E is **deferred**: it needs a real Clerk secret plus a Chromium download and a PGLite-backed server on port 3008, which costs more time than it proves for this project. Leave the existing specs in place and unrun, record the deferral in the report, and revisit only if a browser-flow demonstration is required.
6. `[WRITE]` Write first tenant-isolation test in `tests/integration/` using `ExpenseQueries.visibleExpenses()` and `ExpenseTenant.ts`; assert admin sees whole org and member sees only `ownerId`; never pass `organizationId` from test input.
7. `[WRITE]` Add RBAC test: `deleteOrganizationExpense()` succeeds for `ORG_ROLE.ADMIN`, fails for `ORG_ROLE.MEMBER`, and cannot delete another org's row (id + `organizationId` together).
8. `[WRITE]` Fix `.env.production` `NEXT_PUBLIC_APP_URL=https://react-saas.com` (feeds `src/app/sitemap.ts`, `robots.ts`, metadata).
9. `[WRITE]` Fix PII in `src/instrumentation.ts` and `src/instrumentation-client.ts`: `sendDefaultPii`, `maskAllText`, `maskAllInputs`, `tracesSampleRate`.
10. `[WRITE]` Guard production receipt fallback in `src/features/expenses/ReceiptStorage.ts`: throw when `GCS_BUCKET_NAME` is unset in production instead of writing `public/uploads/`.
11. `[WRITE]` Add internal route `src/app/api/health/route.ts` (currently `src/app/api/` does not exist) returning a deterministic 200 for the future ALB/health check.
12. `[READ-ONLY]` `npm run check:types`, `npm run lint`, `npx vitest run --project unit`, `npm run build-local`; record final counts.

**Commands:** `npm install` · `npm run db:migrate` · `npm run dev` · `npm test` · `npm run check:types` · `npm run lint` · `npm run build-local` (in-memory PGLite; `npm run build` needs reachable Postgres).
**Acceptance:** app renders; all migrations apply; existing + new isolation/RBAC tests green; no `react-saas.com` left in tracked env; no PII flags enabled; `/api/health` returns 200.
**Evidence:** `npm test` output, screenshots of landing + dashboard (cf. `docs/screenshots/dashboard.png`), curl of `/api/health`, diff of the five fixed files. **Rollback:** `git revert` the P1 commits; delete `local.db`; keep the new test files. **Unit demonstrated:** Unit VI (isolation boundary) + Unit V (CI hygiene).

### P2 — Network design and apply (all free resources)

**Objective:** Author the VPC design, prove it plans cleanly, then apply it. VPC, subnets, IGW, route tables, security groups and NACLs carry no hourly charge, so this phase is billable-free. **Preconditions:** P1 green; region fixed in `AWS_MIGRATION_PLAN.md` (`ap-south-1` recommended).

**Checklist**
1. `[WRITE]` Create `infra/network/{versions,providers,variables,main,outputs}.tf`; VPC `10.0.0.0/16`, two AZs (`ap-south-1a/1b` if Mumbai chosen).
2. `[WRITE]` Public subnets for the app instance; private subnets for RDS; Internet Gateway and route tables (public → IGW; private → local only).
3. `[WRITE]` **No NAT Gateway** (saves ~$33/mo); document why: app has no private-subnet egress need.
4. `[WRITE]` `web-sg`: 80/443 in from `0.0.0.0/0`, port 22 never open; `rds-sg`: 5432 only from `web-sg`.
5. `[WRITE]` One NACL for the private subnets as the explicit Unit VI artefact.
6. `[READ-ONLY]` `terraform fmt -check -recursive infra/network` and `terraform validate`.
7. `[READ-ONLY]` `terraform -chdir=infra/network init` (S3-backed state bucket created here, state encrypted).
8. `[READ-ONLY]` `terraform -chdir=infra/network plan -out=tfplan` — review every resource action.
9. `[READ-ONLY]` Save `terraform show -no-color tfplan > docs/aws/evidence/p2-plan.txt`; screenshot the plan summary.
10. `[AWS CREATE — free]` `terraform -chdir=infra/network apply tfplan`; confirm route tables, SG references and NACL associations in the console.

**Commands (proposed, not verified in repo):** `terraform fmt -check -recursive infra/network` · `terraform validate` · `terraform -chdir=infra/network init` · `terraform -chdir=infra/network plan -out=tfplan` · `terraform show -no-color tfplan` · `terraform -chdir=infra/network apply tfplan` `[AWS CREATE — free]`.
**Acceptance:** network exists with zero billable resources; default SG unused; plan attached; region and no-NAT decision recorded.
**Evidence:** `p2-plan.txt`, apply summary, console screenshots of route tables/SGs. **Rollback:** `terraform destroy` recreates nothing yet, so it is safe while P3 has not started; once P3 exists, destroy data first. **Unit demonstrated:** Unit VI (VPC, subnets, routing, IGW, SG, NACL).

### P3 — Database, storage and S3 code change

**Objective:** Create RDS PostgreSQL + private S3 and switch receipt storage from GCS/signed URLs to S3/Presigned GET. **Preconditions:** P2 applied; region fixed.

**Checklist**
1. `[WRITE]` Apply the network layer: `terraform -chdir=infra/network apply tfplan`; screenshot the resource list.
2. `[WRITE]` Author `infra/data/{rds,s3,kms}.tf` in the private subnets: RDS PostgreSQL 16 `db.t4g.micro`, `publicly_accessible = false`, KMS-encrypted storage, 7-day automated backups.
3. `[WRITE]` `terraform -chdir=infra/data apply` — create RDS + one private S3 bucket.
4. `[WRITE]` Bucket config: Block Public Access on, SSE-KMS, versioning, policy denying non-TLS, lifecycle rule for stale receipts.
5. `[WRITE]` Rewrite `src/features/expenses/ReceiptStorage.ts`: `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, 15-min Presigned GET, key stays `receipts/<safeOrgId>/<uuid>.<ext>`, `resolveReceiptUrl` enforces the same org prefix or returns `null`; replace the `gs://` branch and `GCS_BUCKET_NAME`.
6. `[WRITE]` Update `src/libs/Env.ts` (schema **and** `runtimeEnv`) with the S3 bucket/AWS region vars; update `.env.example`-equivalent tracked env docs, never commit real values.
7. `[WRITE]` Remove dead `todo` table from `src/models/Schema.ts` as a separate schema change with its own migration; otherwise document it as inherited boilerplate (no code references it).
8. `[READ-ONLY]` `npm run db:migrate` against the new `DATABASE_URL` (endpoint and password from `terraform output` and the generated secret); verify idempotence by running it twice.
9. `[WRITE]` Rebuild app image locally and run a smoke upload → presigned GET; capture the URL lifetime.

**Commands (proposed):** `terraform -chdir=infra/network apply tfplan` `[WRITE]` · `terraform -chdir=infra/data plan` `[READ-ONLY]` · `terraform -chdir=infra/data apply` `[WRITE]` · `npm run db:migrate` `[WRITE]` · `npm run check:types` / `npm test` `[READ-ONLY]`.
**Acceptance:** RDS reachable only from `web-sg` on 5432; S3 bucket has no public access; upload/download works through presigned URL; migration is idempotent.
**Evidence:** RDS console screenshot, bucket "Block public access" screenshot, presigned-URL curl output, twice-run migration log. **Rollback:** restore `ReceiptStorage.ts`/`Env.ts` from git, `terraform destroy -target` for data resources only after a verified snapshot; RDS snapshot before destroy. **Unit demonstrated:** Unit IV (RDS, S3, EBS-backed EC2 later, backups, data security).

### P4 — Registry, build, compute and first deploy

**Objective:** Build the container, push to ECR, launch the EC2 app with SSM-only admin access, and reach a live URL. **Preconditions:** P3 data layer live; migration image path proven in `Dockerfile` (`--target migrator`, `--target runner`).

**Checklist**
1. `[WRITE]` Author `infra/compute/{ecr,ec2,iam,ssm}.tf`: ECR repos `expensehub/app` + `expensehub/migrator` (or one repo, two tags).
2. `[WRITE]` `aws ecr create-repository --repository-name expensehub/app --region <region>` and the migrator repo; record URIs.
3. `[WRITE]` Author `buildspec.yml` with arm64 buildx; pass `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` as build arg; `DATABASE_URL`/`CLERK_SECRET_KEY` are runtime-only (see `Dockerfile` builder stage).
4. `[WRITE]` Create CodeBuild project and run a build; capture logs.
5. `[WRITE]` `aws ecr get-login-password --region <region> | docker login --username AWS --password-stdin <account>.dkr.ecr.<region>.amazonaws.com`; `docker push` both images.
6. `[WRITE]` Launch EC2 `t4g.small` (or `t4g.micro`), Ubuntu 24.04 arm64 AMI, in a public subnet; 20–30 GB gp3; **no key pair**, instance profile with SSM permissions; port 22 closed.
7. `[WRITE]` Port existing `deploy/ansible/playbook.yml` from GCP: replace `gcloud auth configure-docker` + Artifact Registry path with `ecr` login; replace IAP `ProxyCommand` in `inventory.ini.example` with SSM; keep `/opt/expensehub` 0700 and `app.env` 0600, migrator-to-completion then app `80:3000`.
8. `[WRITE]` `ansible-playbook -i inventory.ini deploy/ansible/playbook.yml`; watch the `uri` task poll `http://localhost/` for 200.
9. `[READ-ONLY]` `aws ssm start-session --target <instance-id>` to inspect logs without SSH; curl public IP and `/api/health`.
10. `[WRITE]` Create CloudWatch log group for container logs (awslogs driver or agent) with retention.

**Commands:** `aws ecr create-repository …` `[WRITE]` · `docker push …` `[WRITE]` · `aws ecr get-login-password … | docker login …` `[WRITE]` · `ansible-playbook -i inventory.ini deploy/ansible/playbook.yml` `[WRITE]` · `aws ssm start-session --target <instance-id>` `[READ-ONLY]` · `curl http://<public-ip>/api/health` `[READ-ONLY]`.
**Acceptance:** both images in ECR; instance has no SSH ingress; app + migrations run; health endpoint 200 from the public IP; cost within/below baseline.
**Evidence:** ECR screenshot, `docker push` digest, SSM session transcript, browser screenshot of the deployed app, cost screenshot. **Rollback:** stop the app container via SSM (`docker stop expensehub`), revert DNS/traffic, `terraform destroy -target=module.compute` only after a verified snapshot; images remain in ECR for retry. **Unit demonstrated:** Unit II (EC2, AMI, Docker, ECR, scaling foundation).

### P5 — Security hardening

**Objective:** Prove least privilege and data protection before CI/CD automation amplifies changes. **Preconditions:** P4 live.

**Checklist**
1. `[READ-ONLY]` `aws iam get-role --role-name <instance-role>` and `aws iam list-attached-role-policies --role-name <instance-role>`; screenshot the permission set.
2. `[WRITE]` Tighten `infra/compute/iam.tf` to ECR pull + CloudWatch logs + SSM only; remove any wildcard added during P4.
3. `[WRITE]` Apply the IAM change; re-run `aws iam list-attached-role-policies`.
4. `[READ-ONLY]` Verify **no** access keys exist for the app (instance profile only); grep `src/` and `.env*` for `AKIA`/`sk_test_`.
5. `[WRITE]` Confirm the P1 Clerk-key rotation status in the Clerk dashboard (historical key in commits `411bafd`, `3384bfb` — rotation **to be confirmed**); record decision. A public history rewrite stays out of scope unless the repo is made public.
6. `[WRITE]` Apply bucket policy denying `aws:SecureTransport=false`; verify `aws s3api get-bucket-policy`.
7. `[READ-ONLY]` `aws s3api get-public-access-block` and `aws s3api get-bucket-encryption`; save outputs.
8. `[READ-ONLY]` Confirm KMS CMK used by RDS and S3; note cost ≈ $1/mo.
9. `[WRITE + DECISION]` Decide TLS: Caddy/nginx + ACM **only when a domain exists**; otherwise document plain HTTP explicitly and keep 443 closed. default is HTTP on the public IP; TLS only if a domain is supplied.

**Commands:** `aws iam list-attached-role-policies --role-name <instance-role>` `[READ-ONLY]` · `aws s3api get-public-access-block --bucket <bucket>` `[READ-ONLY]` · `aws s3api get-bucket-policy --bucket <bucket>` `[READ-ONLY]` · `terraform -chdir=infra/compute apply` `[WRITE]`.
**Acceptance:** no wildcard admin policy on the instance role; no keys on disk or in code; public GET on a receipt object fails; TLS decision recorded.
**Evidence:** IAM policy JSON, S3 policy/PA outputs, rotation decision note, grep output. **Rollback:** re-attach the previous IAM policy version only after a verified snapshot; keep the bucket policy unless it breaks legitimate presigned GET. **Unit demonstrated:** Unit V (IAM, KMS, CloudWatch, security governance) + Unit VI (public/private boundary).

### P6 — CI/CD, monitoring and budgets

**Objective:** Automate deploys safely and add observable, budgeted operations. **Preconditions:** P5 accepted.

**Checklist**
1. `[WRITE]` Replace GCP paths in `deploy/ansible/group_vars/expensehub.yml` and `templates/app.env.j2` with ECR image URIs and AWS region; keep secret defaults empty.
2. `[WRITE]` Update `.github/workflows/CI.yml` to build/push ECR using OIDC role (no long-lived AWS keys); keep Node 24 and `npm run build-local`.
3. `[WRITE]` Clean upstream leftovers: `checkly.config.ts` `repoUrl`, `CHECKLY_*` placeholders in `.env.production`, `VERCEL_BYPASS_TOKEN` in `.github/workflows/checkly.yml`, Vercel-style `deployment_status` trigger (an EC2 deploy will not emit it).
4. `[WRITE]` Enable CodePipeline (optional, ~$1/mo) GitHub → CodeBuild → Ansible/SSM deploy; otherwise keep CI push only and document the manual gate.
5. `[WRITE]` CloudWatch: log group retention, alarm on EC2 CPU, alarm on health/5xx, one dashboard.
6. `[WRITE]` AWS Budgets: 50/90/100% alerts to the account notification email.
7. `[READ-ONLY]` `aws cloudwatch describe-alarms --alarm-names …`; screenshot the dashboard.
8. `[WRITE]` Trigger one redeploy via the new path; confirm migrator runs to completion before app start.
9. `[READ-ONLY]` `aws budgets describe-budget --budget-name <name>` (or console screenshot) and `npm test`.

**Commands:** `aws cloudwatch put-metric-alarm …` `[WRITE]` · `aws budgets create-budget …` `[WRITE]` · `ansible-playbook -i inventory.ini deploy/ansible/playbook.yml` `[WRITE]` · `aws cloudwatch describe-alarms` `[READ-ONLY]`.
**Acceptance:** redeploy reproducible; two alarms and budget alerts active; no upstream identifiers remain.
**Evidence:** pipeline run log, alarm screenshots, budget screenshot, redeploy health check. **Rollback:** disable the pipeline trigger, keep alarms/budgets; revert the workflow file with `git revert`. **Unit demonstrated:** Unit V (CI/CD, CloudWatch, Budgets, Ansible, SLA).

### P7 — Optional services (each carries its own cost note)

**Objective:** Add only the services needed for honest course evidence, with cost acknowledged. **Preconditions:** P6 accepted; each item carries a written cost note.

**Checklist**
1. `[WRITE + DECISION]` ALB + ASG: target group probes `/api/health` from P1; launch template from the P4 AMI; scale-out demo. Adds ~$18–22/mo — add only when the scaling demo is required, after the cost note (this is the only honest load-balancing/scale-out artefact).
2. `[WRITE + DECISION]` Lambda monthly report: EventBridge Scheduler → internal API route (no VPC Lambda); add the route under `src/app/api/` and an IAM role with least privilege.
3. `[READ-ONLY]` Document CloudFront as evaluated and skipped (+$1–3/mo, not needed for a single origin).
4. `[READ-ONLY]` Document WAF as evaluated and skipped (+$6–7/mo, no public threat model for a course demo).
5. `[READ-ONLY]` Document SES (optional notification), AWS Backup (RDS snapshots suffice), ECS/Fargate (evaluate, do not adopt — ~$18/mo and it hides the VM/AMI story), NAT Gateway (explicitly no).
6. `[WRITE]` Apply only the opted-in Terraform modules; record cost delta in the cost sheet.
7. `[READ-ONLY]` Capture scale evidence (instance count before/after) or Lambda invocation log, whichever was adopted.

**Commands:** `terraform -chdir=infra/optional plan` `[READ-ONLY]` · `terraform -chdir=infra/optional apply` `[AWS CREATE]` · `aws autoscaling describe-auto-scaling-groups` `[READ-ONLY]`.
**Acceptance:** opted-in service works; skipped services have a written verdict; cost delta recorded.
**Evidence:** ALB target health or Lambda log, decision table in `AWS_MIGRATION_PLAN.md`. **Rollback:** `terraform destroy -target=<module>` after a verified snapshot; scale ASG to 0 before destroy. **Unit demonstrated:** Unit II (elasticity, load balancing) + Unit III (serverless, SOA).

### P8 — Test matrix and evidence

**Objective:** Execute the full test plan in §4 and archive reproducible evidence. **Preconditions:** P6 (and opted-in P7 services) live.

**Checklist**
1. `[READ-ONLY]` Run `npm test`, `npm run check:types`, `npm run lint`, `npm run build-local`. (E2E remains deferred — see P1.)
2. `[READ-ONLY]` Run the two tenant-isolation and RBAC tests from P1 against the deployed `DATABASE_URL`.
3. `[READ-ONLY]` S3 privacy: upload a receipt, then `curl -I` the raw public object URL — must fail; presigned GET must succeed within 15 min and fail after.
4. `[READ-ONLY]` IAM check from P5 repeated; save the policy JSON.
5. `[WRITE]` Backup/restore drill: restore an RDS snapshot into a temporary instance, run `npm run db:migrate`, verify row counts, then destroy the temp instance after a verified snapshot.
6. `[READ-ONLY]` Migration idempotence: run `npm run db:migrate` twice on RDS; no duplicate columns/indexes.
7. `[READ-ONLY]` Scaling demo (P7 only): induce load, watch ASG/health, restore capacity.
8. `[READ-ONLY]` Cost guardrail: compare Cost Explorer to baseline and record variance.
9. `[READ-ONLY]` Write results into `docs/report.md` and copy logs/screenshots into `docs/aws/evidence/` (and `docs/screenshots/`).

**Commands:** `npm test` · `npm run test:e2e` · `npm run check:types` · `npm run db:migrate` · `aws rds restore-db-instance-to-point-in-time …` `[WRITE]` · `curl -I https://<bucket>.s3.<region>.amazonaws.com/<key>` `[READ-ONLY]`.
**Acceptance:** every matrix row passes or has a documented waiver with a reason.
**Evidence:** archived test outputs, screenshots, drill transcript, cost screenshot. **Rollback:** delete the temporary restored DB only after a verified snapshot; no changes to production data. **Unit demonstrated:** Units I–VI (verification of all layers).

### P9 — Final documentation

**Objective:** Package submission-ready documentation mapped to the six course units. **Preconditions:** P8 complete.

**Checklist**
1. `[WRITE]` Final AWS architecture diagram (VPC, subnets, IGW, SG, NACL, EC2, ECR, RDS, S3, CloudWatch, Budgets, CI/CD).
2. `[WRITE]` Network diagram (10.0.0.0/16, public/private subnets, route tables, no NAT) and ER diagram (`expense`, `todo`, columns from migration SQL).
3. `[WRITE]` CI/CD diagram (GitHub → CodeBuild/ECR → Ansible/SSM → EC2) and service mapping table review.
4. `[WRITE]` Write `docs/aws/FINAL_ARCHITECTURE.md` as the current design; keep `docs/architecture.md` as the historical GCP record with a one-line banner pointing to the AWS document. Fix `HANDOVER.md` (old repo URL, Node 22 vs engines 24, stale receipt TODO).
5. `[WRITE]` Finalize `AWS_SERVICE_MAPPING.md` and `AWS_MIGRATION_PLAN.md` with actual resource IDs (account id intentionally omitted).
6. `[WRITE]` Cost sheet: baseline $22–30/mo, per-service breakdown, free-tier notes, P7 deltas.
7. `[WRITE]` Deployment guide: exact commands, prerequisites, rollback.
8. `[WRITE]` Unit mapping table (§5) pasted into `docs/report.md` with evidence locations.
9. `[WRITE]` Per-member contribution notes (who owned which phase/artefact).

**Commands:** none mutating in AWS; only markdown/editor writes. `[READ-ONLY]` grep for stale GCP terms (`gcloud`, `Artifact Registry`, `Cloud SQL`, `GCS`) in `docs/`.
**Acceptance:** all deliverables in §9 exist; no stale GCP claims; every unit has evidence; links across `docs/aws/*.md` and `docs/*.md` resolve.
**Evidence:** finished docs and diagrams in `docs/`. **Rollback:** `git revert` documentation commits. **Unit demonstrated:** all units (documentation synthesis).

## 4. Test plan matrix

| Category | What is tested | How | Pass criteria | Phase |
|---|---|---|---|---|
| Tenant isolation | `visibleExpenses()` returns only org rows; members only own rows | Vitest/integration on `ExpenseQueries.ts` | Admin sees all org rows; member sees only `ownerId`; no cross-org row in results | P1, P8 |
| RBAC | `deleteOrganizationExpense()` admin-only, id+org scoped | Vitest/integration + `ExpenseTenant.ts` | Member delete returns false; other-org id not deleted | P1, P8 |
| Auth/org onboarding | Clerk sign-in, `hidePersonal` org selection | Playwright (`I18n.e2e.ts` pattern) | Signed-in user lands on org selection then dashboard | P1, P8 |
| Expense CRUD | Create/delete actions, Zod validation, summary math | Vitest unit + Playwright dashboard flow | Valid input inserts; invalid rejected; totals match `Number(amount)` | P1, P8 |
| Receipt upload + privacy | 10 MiB limit, allowed MIME, 15-min presigned GET, org-prefix check | Vitest on `ReceiptStorage.ts` + shell curl | Oversize/invalid rejected; wrong org prefix returns `null`; URL expires | P1, P3, P8 |
| Migration idempotence | `0000`–`0002` apply twice to RDS | shell `npm run db:migrate` ×2 | Second run is a no-op; schema unchanged | P3, P8 |
| DB connectivity | RDS reachable only from app SG | shell `psql`/app query from EC2; Nmap-free SG check | Query succeeds from app; fails from elsewhere on 5432 | P3, P4 |
| S3 privacy | Raw public GET fails; presigned GET works | shell `curl -I` + app upload | Public GET denied (403); presigned GET 200 inside 15 min | P5, P8 |
| IAM least privilege | Instance role has no admin/wildcard, no keys | `aws iam list-attached-role-policies`, grep | Only ECR pull, CloudWatch logs, SSM; zero access keys | P5, P8 |
| Backup/restore drill | RDS snapshot restore + migration + row count | AWS CLI + `npm run db:migrate` | Restored DB has expected rows; temp DB removed | P8 |
| Scaling demonstration | Health probe + ASG scale-out (if P7 adopted) | `curl /api/health`, `aws autoscaling describe-*` | New instance becomes healthy; capacity restored | P7, P8 |
| Cost guardrail | Monthly spend vs baseline | Cost Explorer + Budget alerts | ≤ baseline + approved P7 delta; alerts at 50/90/100% | P4, P6, P8 |

## 5. Course-unit mapping

| Unit | Concept | Concrete artefact in this project | Evidence / document |
|---|---|---|---|
| I | IaaS / PaaS / SaaS layering, utility pricing, elasticity | EC2 (IaaS) + RDS/ECR (managed PaaS) + Clerk (SaaS); on-demand cost sheet; optional ASG | `AWS_SERVICE_MAPPING.md`, cost sheet, `P4`/`P7` evidence |
| II | EC2, AMI, Docker, ECR, scaling | Ubuntu 24.04 arm64 AMI, `t4g.small`, `Dockerfile` stages, ECR `expensehub/{app,migrator}`, optional ASG | P4 screenshots, `buildspec.yml`, §7 diagram |
| III | SOA / web services / serverless | New `src/app/api/health/route.ts`; report route + EventBridge→Lambda (P7); Server Actions as service boundary | P1 health curl, P7 Lambda log, `AWS_MIGRATION_PLAN.md` |
| IV | S3, EBS, RDS, backups, data security | Private S3 + SSE-KMS + presigned GET; 20–30 GB gp3 EBS; RDS PostgreSQL 16, 7-day backups, `npm run db:migrate` | P3/P8 evidence, `migrations/*.sql` |
| V | IAM, KMS, CloudWatch, Budgets, CI-CD, Ansible, SLA | Instance role, KMS CMK, 2 alarms + dashboard, 3 budget alerts, GitHub→CodeBuild→Ansible/SSM | P5/P6 screenshots, `.github/workflows/CI.yml`, `deploy/ansible/playbook.yml` |
| VI | VPC, subnets, routing, IGW, SG, NACL, load balancing, TLS, isolation | `10.0.0.0/16`, two AZs, public/private subnets, IGW, `web-sg`/`rds-sg`, private NACL, optional ALB, TLS decision | P2 plan (`p2-plan.txt`), §7 diagram, isolation tests |

## 6. Dependency graph

```mermaid
graph LR
  P0[P0 audit done] --> P1[P1 local + tests]
  P1 --> P2[P2 network plan]
  P2 --> P3[P3 RDS + S3 + code]
  P3 --> P4[P4 ECR + build + EC2]
  P4 --> P5[P5 security]
  P5 --> P6[P6 CI/CD + monitor]
  P6 -. optional .-> P7[P7 ALB/ASG + Lambda]
  P6 --> P8[P8 test matrix]
  P7 -. evidence .-> P8
  P8 --> P9[P9 docs]
  classDef gate fill:#ffe4b5,stroke:#a05a00;
  class P2,P4,P5,P7 gate;
```
Critical path: P0 → P1 → P2 → P3 → P4 → P5 → P6 → P8 → P9. P7 is off-path unless scaling/serverless evidence is required.

## 7. Definition of done per layer

| Layer | Done when |
|---|---|
| Application | Local stack runs, `/api/health` returns 200, PII/APP_URL/prod-receipt fixes merged, isolation + RBAC tests green |
| Data | RDS private + encrypted + backed up; migrations idempotent; S3 private with presigned GET; restore drill passed |
| Infrastructure | VPC plan reviewed; no NAT; SG/NACL restricted; EC2 uses instance profile, no SSH; cost within baseline |
| Security | IAM least privilege verified; no keys/secret in history reused; bucket policy denies non-TLS; TLS decision recorded |
| Operations | Reproducible deploy, 2 alarms + dashboard, 3 budget alerts, documented rollback |
| Documentation | Diagrams, service mapping, unit mapping, cost sheet, deployment guide, test evidence, contribution notes all present and linked |

## 8. Deliverables checklist for submission

- [ ] Final AWS architecture diagram
- [ ] Network diagram (VPC/subnets/routing/IGW/SG/NACL)
- [ ] ER diagram (`expense`, `todo` from `migrations/*.sql`)
- [ ] CI/CD diagram
- [ ] Service mapping (`AWS_SERVICE_MAPPING.md`)
- [ ] Course-unit mapping (§5, copied to `docs/report.md`)
- [ ] Cost sheet with free-tier and P7 deltas
- [ ] Deployment guide with exact commands and rollback
- [ ] Test evidence archive (`docs/aws/evidence/`, `docs/screenshots/`)
- [ ] Per-member contribution notes

## 9. Deferred backlog and revisit triggers

| Item | Deferred because | Revisit trigger |
|---|---|---|
| ALB + ASG | +$18–22/mo; single instance suffices | Course requires a load-balancing/scale-out demo → P7 |
| Lambda monthly report | No VPC Lambda; route needed | Course requires serverless artefact → P7 (EventScheduler → internal route) |
| CloudFront | +$1–3/mo; single origin | A domain or global audience is approved |
| WAF | +$6–7/mo; no threat model | Public production exposure approved |
| SES | No email requirement | Notifications requested |
| AWS Backup | RDS 7-day snapshots suffice | Compliance/restoration window requirement |
| ECS/Fargate | ~$18/mo and hides VM/AMI story | Course shifts to containers-as-a-service |
| Expense update | Not in audited code | User story needs editing |
| Pagination / filtering | No implementation | Dataset growth makes it necessary |
| Audit log | No implementation | Compliance or dispute requirement |
| Org/user cleanup job | No FK/cascade; orphan rows/objects possible | Clerk deletions observed in real use |
| `todo` table | Dead boilerplate, no references | Schema cleanup approved in P3 |

## 10. Risk-to-phase map

| Risk from audit | Most exposed phase | Mitigation / gate |
|---|---|---|
| Clerk secret key in history (`411bafd`, `3384bfb`), rotation unconfirmed | P5 (and before any public repo) | Rotation is confirmed in Clerk before the repo is ever made public; history rewrite only if it goes public |
| Receipt rewrite breaks tenant isolation (`ReceiptStorage.ts`, `gs://` → presigned) | P3 → P8 | Preserve `receipts/<safeOrgId>/` prefix check; wrong prefix returns `null`; isolation + S3 privacy tests in P8 |
| Cost surprises (no NAT, EBS gp3, RDS, optional ALB/WAF) | P3 and P4 (P7 for add-ons) | Budgets at 50/90/100% in P6; cost check at end of P4; each P7 item needs a written cost note before creation |
| Full-admin AWS identity used for every mutating step | P2–P7 | `terraform plan` reviewed before apply; least-privilege instance role in P5; OIDC for CI in P6; every mutating command individually approved |
| PII telemetry (`sendDefaultPii`, Replay unmasked) | P1 | Fixed in P1 before any deployed traffic |
| No health endpoint for ALB | P1 → P7 | `/api/health` created in P1; used as ALB target probe |
| Vercel/GCP leftovers in CI and docs | P6 → P9 | Cleanup checklist in P6; stale-term grep in P9 |

## 11. Siblings and related documents

- [REPOSITORY_AUDIT.md](REPOSITORY_AUDIT.md) — verified defect inventory at `9b77168`
- [CURRENT_ARCHITECTURE.md](CURRENT_ARCHITECTURE.md) — audited local/GCP architecture
- [AWS_SERVICE_MAPPING.md](AWS_SERVICE_MAPPING.md) — service-to-course mapping
- [AWS_MIGRATION_PLAN.md](AWS_MIGRATION_PLAN.md) — target design and decisions
- [../architecture.md](../architecture.md) — repository architecture
- [../report.md](../report.md) — course report
- [../../AGENTS.md](../../AGENTS.md) — repository agent instructions
