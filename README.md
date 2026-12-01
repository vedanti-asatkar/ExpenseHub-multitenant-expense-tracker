# ExpenseHub

**A multi-tenant SaaS expense tracker where many organizations share one deployment — and never see each other's data.**

Built as a Cloud Computing course project to demonstrate, end to end, the things that are usually only described in slides: IaaS/PaaS/SaaS layering, virtualization, containers and registries, managed storage, IAM, VPC networking, CI/CD, monitoring and cost control.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![AWS](https://img.shields.io/badge/AWS-ap--southeast--2-ff9900?logo=amazonwebservices&logoColor=white)](https://aws.amazon.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Tests](https://img.shields.io/badge/tests-30%20passing-2ea043)](#testing)
[![License](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

---

## What it does

| | |
|---|---|
| **Multi-tenant by construction** | Every row carries an `organization_id`, and that id comes *only* from the Clerk server session — never from a form field, URL parameter or prop. |
| **Roles that mean something** | `org:admin` sees and manages the whole organization; `org:member` sees only the expenses they created. Both rules are enforced in SQL, not by hiding buttons. |
| **Receipts, privately stored** | Images go to a private S3 bucket under `receipts/<orgId>/<uuid>` and are served through 15-minute presigned URLs. Nothing is public. |
| **Monthly clarity** | A dashboard shows this month's total, expense count, top category and a per-category breakdown — scoped to what the caller is allowed to see. |
| **Two languages** | English and French, with locale-aware routing and a CI check that fails when the translations drift. |

The landing page ships as a design-first marketing surface; everything behind `/dashboard` is the working product.

---

## Architecture

```mermaid
flowchart LR
  U["Browser<br/>React 19"] -->|HTTP :80| EC2

  subgraph AWS["AWS · ap-southeast-2"]
    subgraph VPC["VPC 10.0.0.0/16"]
      EC2["EC2 t4g.small · arm64<br/>Docker: Next.js :3000"]
      RDS[("RDS PostgreSQL 16<br/>private subnets")]
      EC2 -->|5432 · SG-to-SG| RDS
    end
    S3[("S3 receipts<br/>private · SSE-KMS")]
    ECR["ECR<br/>app + migrator"]
    CW["CloudWatch<br/>logs + alarms"]
    ECR -.->|pull| EC2
    EC2 -->|put / presign| S3
    EC2 -->|awslogs| CW
  end

  U -->|sign-in, orgs, roles| CLERK["Clerk (SaaS)"]
  EC2 -->|"auth() on the server"| CLERK
  TF["Terraform"] -.->|provisions| AWS
```

**Three layers, one rule each.** The browser renders; Server Actions validate and delegate; one query module scopes every read and write. There is no REST or GraphQL tier — the only HTTP endpoint is `GET /api/health`.

### How tenant isolation is actually enforced

| # | Control | Where |
|---|---|---|
| 1 | Tenant resolution from the session only | `src/features/expenses/ExpenseTenant.ts` |
| 2 | One filter builder used by every query | `visibleExpenses()` in `ExpenseQueries.ts` |
| 3 | Row-by-id operations match **id and organization id** | `deleteOrganizationExpense()` |
| 4 | Storage keys prefixed per tenant and re-checked before signing | `ReceiptStorage.ts` |

18 of the 30 tests exist to prove this, and they were mutation-tested: delete the `organizationId` predicate and specific tests go red.

---

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, RSC, Server Actions), React 19, TypeScript 6 (strict) |
| UI | Tailwind CSS 4, shadcn/ui on Radix, custom landing design |
| Auth & tenancy | Clerk — users, sessions, organizations, roles |
| Data | PostgreSQL 16 via Drizzle ORM; PGLite for local dev and tests |
| Storage | Amazon S3 with presigned GET (local disk fallback in development only) |
| Cloud | EC2, RDS, S3, ECR, KMS, IAM, CloudWatch, Budgets, VPC — region `ap-southeast-2` |
| Infrastructure | Terraform (provisioning), Ansible (configuration), SSM (deploy + admin) |
| Quality | Vitest, Storybook, Playwright, ESLint (antfu), Knip, Lefthook, commitlint, semantic-release |

---

## Run it locally

```bash
git clone https://github.com/vedanti-asatkar/ExpenseHub-multitenant-expense-tracker.git
cd ExpenseHub-multitenant-expense-tracker
npm install
```

Create `.env.local` with your Clerk keys:

```bash
CLERK_SECRET_KEY=sk_test_...
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
```

Then either path works:

```bash
# A) no Docker: PGLite serves Postgres, migrations run automatically
npm run dev            # http://localhost:3000

# B) full stack in containers
docker compose up --build
```

Seed data by signing up, creating an organization, and adding an expense. Receipts fall back to `public/uploads/` locally; production fails closed without a bucket.

---

## Deploy to AWS

```bash
cd infra
terraform init
terraform apply        # VPC, subnets, SG, NACL, RDS, S3, KMS, ECR, IAM, EC2, alarms, budget
```

Then ship code:

```bash
# packages the working tree (secrets excluded) into the bucket prefix the
# instance role may read, then builds + migrates + starts the container over SSM
SOURCE_URL=s3://<bucket>/receipts/deploy/source.tgz ./deploy/aws/deploy.sh
```

The deploy order is deliberate: **build → push → pull migrator → migrate → pull app → run → poll `/api/health`**. A container that starts against an old schema is how a deploy becomes an outage.

| Piece | Path |
|---|---|
| Infrastructure | `infra/*.tf` |
| Image build (CodeBuild) | `buildspec.yml` |
| Instance-side deploy | `deploy/aws/bootstrap.sh` |
| Operator-side deploy | `deploy/aws/deploy.sh` |
| Ansible (portable path) | `deploy/ansible/` |

---

## Testing

```bash
npm run verify     # types + lint + unit tests + i18n, in parallel
npm test           # Vitest (unit + browser projects)
npm run test:e2e   # Playwright (needs a Chromium download)
```

**30 tests passing**, including:

- 18 tenant-isolation and IDOR cases against a real in-memory Postgres with the real migrations
- 7 receipt-storage cases (type/size validation, tenant prefix refusal, production fail-closed)
- 3 health-endpoint cases, 2 helper cases

Gates: ESLint, `tsc --noEmit`, Knip (dead code/deps), `i18n-check`, Lefthook pre-commit, commitlint.

---

## Documentation

| Document | What it answers |
|---|---|
| [`docs/aws/README.md`](./docs/aws/README.md) | Index of the AWS documentation set |
| [`docs/aws/PROJECT_EXPLAINER.md`](./docs/aws/PROJECT_EXPLAINER.md) | Architecture, multi-tenancy, deployment, security threats/controls, cost, reliability & RTO |
| [`docs/aws/REPOSITORY_AUDIT.md`](./docs/aws/REPOSITORY_AUDIT.md) | What the repo actually contains, with security findings |
| [`docs/aws/AWS_MIGRATION_PLAN.md`](./docs/aws/AWS_MIGRATION_PLAN.md) | Target design, network plan, risks, cost model, decision log |
| [`docs/aws/ROLES.md`](./docs/aws/ROLES.md) | Four-member role split with live status |
| [`docs/aws/members/`](./docs/aws/members/) | One self-contained study guide per member |
| [`docs/aws/IAM_ACCESS_PLAN.md`](./docs/aws/IAM_ACCESS_PLAN.md) | Least-privilege per-member IAM proposal (not yet applied) |
| [`docs/report.md`](./docs/report.md) · [`docs/architecture.md`](./docs/architecture.md) | Project report · previous GCP design (historical) |

---

## Security posture

- No access keys anywhere — the app uses an EC2 instance profile; administrators use SSM.
- Port 22 is never opened; the instance role's S3 grant is limited to `receipts/*` and excludes `DeleteObject`.
- Database is private (`publicly_accessible = false`), encrypted with a customer-managed KMS key, and reachable only from the web security group.
- Receipts are private, encrypted, and short-lived by construction.
- Known gaps, stated rather than hidden: no TLS/domain yet, no `rds.force_ssl`, no magic-byte upload check, and an old Clerk key remains in git history (the key was rotated).

---

## Cost

The account runs on the AWS Free Tier plan; **current recorded spend is $0** with credits remaining. Equivalent list-price cost of the running stack is roughly **$30–40/month** (EC2 and RDS dominate), with a **$15 monthly budget** and 50/90/100% alerts configured. A NAT Gateway was deliberately not created (would add ~$33/month).

---

## Team & roles

| Member | Scope |
|---|---|
| 1 | Compute — EC2, AMI, Docker, ECR, (Auto Scaling pending) |
| 2 | Networking — VPC, subnets, IGW, routing, security groups, NACL, (ALB/WAF pending) |
| 3 | Data — RDS, S3, EBS, KMS, backups |
| 4 | DevOps — IAM, CloudWatch, Budgets, CI/CD, Ansible, (Lambda pending) |

Built by Kalyani Bhintade, Vedanti Asatkar, Yash Bhagyawant and Pranish Belsare.
Distributed under the [MIT License](./LICENSE).
