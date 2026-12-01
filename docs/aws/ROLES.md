# Member-wise role distribution

**Team:** Kalyani Bhintade · Vedanti Asatkar · Yash Bhagyawant · Pranish Belsare

Four members, four vertical slices. Each slice owns one AWS surface, the code and
Terraform that creates it, and the cloud-computing concepts it demonstrates. The
current implementation was coordinated by one developer; this split is the
academic presentation split, and every row below is backed by a file or a live
resource so a member can defend their section without borrowing from another.

Status legend: **Done** = live or merged and verified · **Partial** = authored,
not yet verified end to end · **Pending** = not built.

Per-member IAM identities are proposed (not created) in [IAM_ACCESS_PLAN.md](./IAM_ACCESS_PLAN.md).

## Summary

| Role | Slice | Done |
|---|---|---|
| 1 | Compute, containers and images | ~85% |
| 2 | Networking and edge security | ~75% |
| 3 | Data, storage and encryption | ~95% |
| 4 | Delivery, identity and operations | ~65% |
| | **Project overall** | **~78%** |

## Role 1 — Compute, containers and images

**Study guide:** [members/MEMBER_1_COMPUTE.md](./members/MEMBER_1_COMPUTE.md)

**AWS services:** Amazon EC2 · AMI · Docker · Amazon ECR · EC2 Auto Scaling
**Responsibilities:** VM provisioning · containerization · application hosting and deployment · container image management · elastic scaling
**Concepts:** IaaS, virtualization, hypervisors, VM migration, containers, elasticity and scalability

| Item | Status | Evidence |
|---|---|---|
| EC2 instance provisioned | **Done** | `aws_instance.app` in `infra/compute.tf`; `t4g.small`, Ubuntu 24.04 arm64, public IP, IMDSv2-only, 30 GB encrypted gp3 |
| AMI selection (virtualization artefact) | **Done** | Canonical arm64 image resolved from the public SSM parameter, `infra/compute.tf` |
| Docker image (multi-stage) | **Done** | `Dockerfile` — `dependencies` → `migrator` → `builder` → `runner` |
| ECR repositories | **Done** | `expensehub/app`, `expensehub/migrator`, scan-on-push, lifecycle policy |
| Images pushed to ECR (arm64) | **In progress** | buildx + QEMU build running; `deploy/gcp/README.md` explains the retired Cloud Build path |
| Deployment of the container onto the instance | **Partial** | `deploy/aws/bootstrap.sh` + `deploy/aws/deploy.sh` (SSM, no SSH) |
| EC2 Auto Scaling | **Pending** | Requires a launch template + ALB target group; deferred to Phase 7 (+$18–22/mo) |
| Hypervisor / VM-migration talking points | **Notes only** | EC2 is a Nitro-based VM; AMI is the migration unit — write this up for the PPT |

**To finish (≈45 min):** push both images, run the deploy, then add launch
template + ASG behind the Role 2 load balancer and demonstrate scale-out.

## Role 2 — Networking and edge security

**Study guide:** [members/MEMBER_2_NETWORKING.md](./members/MEMBER_2_NETWORKING.md)

**AWS services:** Amazon VPC · public/private subnets · Internet Gateway · route tables · security groups · Network ACLs · Application Load Balancer · AWS WAF
**Responsibilities:** network architecture · IP addressing and subnets · routing and connectivity · firewall configuration · load balancing · network isolation
**Concepts:** IP addressing, subnetting, routing, firewall rules, load balancing, cloud network security

| Item | Status | Evidence |
|---|---|---|
| VPC + CIDR plan | **Done** | `10.0.0.0/16`, `infra/network.tf` |
| Public / private subnets, two AZs | **Done** | `10.0.1.0/24`, `10.0.2.0/24` public; `10.0.11.0/24`, `10.0.12.0/24` private |
| Internet Gateway + route tables | **Done** | Public → IGW; private → local only (the no-NAT decision, ADR D2) |
| Security groups | **Done** | `expensehub-web-sg` (80/443, **no 22**), `expensehub-rds-sg` (5432 from web-sg only) |
| Network ACL | **Done** | Stateless rules on the private subnets — the stateful-vs-stateless comparison the unit asks for |
| Network isolation proof | **Partial** | RDS is `publicly_accessible=false`; a `psql` from outside the VPC vs over SSM port-forward still needs to be captured |
| Application Load Balancer | **Pending** | Needs a second public subnet target group; +$18–22/mo |
| AWS WAF | **Pending** | +$6–7/mo; intended as a documented skip or a small ACL |

**To finish (≈40 min):** create the ALB + target group on `/api/health`,
optionally one WAF rule, and capture the isolation screenshots.

## Role 3 — Data, storage and encryption

**Study guide:** [members/MEMBER_3_DATABASE_STORAGE.md](./members/MEMBER_3_DATABASE_STORAGE.md)

**AWS services:** Amazon RDS PostgreSQL · Amazon S3 · Amazon EBS · AWS KMS · AWS Backup
**Responsibilities:** managed database configuration · PostgreSQL integration · receipt image storage · object and block storage · encryption · backup and recovery
**Concepts:** relational databases, object storage, block storage, managed storage, encryption, disaster recovery

| Item | Status | Evidence |
|---|---|---|
| RDS PostgreSQL | **Done** | `expensehub-db`, `db.t4g.micro`, PG 16, `available`, `publicly_accessible=false`, private subnet group |
| Drizzle integration and migrations | **Done** | `migrations/0000–0002`, migrator image, `npm run db:migrate`; verify against RDS on first deploy |
| S3 receipt bucket | **Done** | `expensehub-receipts-<account>`, Block Public Access on, versioning, lifecycle, TLS-only policy |
| Application storage swap GCS → S3 | **Done** | `src/features/expenses/ReceiptStorage.ts` + 7 unit tests; 15-minute presigned GET |
| EBS block storage | **Done** | 30 GB gp3 root volume, `encrypted = true` with the CMK |
| KMS customer-managed key | **Done** | `aws_kms_key.expensehub` + alias, rotation on, used by RDS, EBS and S3 |
| Backups and recovery | **Pending** | Free-tier plan forbids automated retention (`FreeTierRestrictionError`); manual snapshot + restore drill instead |
| AWS Backup vault | **Pending** | Optional; RDS snapshots are the baseline |

**To finish (≈25 min):** take a manual RDS snapshot, restore it to a temporary
instance, compare row counts, delete the temp instance. That single drill is the
evidence for "backup and recovery".

## Role 4 — Delivery, identity and operations

**Study guide:** [members/MEMBER_4_DEVOPS.md](./members/MEMBER_4_DEVOPS.md)

**AWS services:** AWS CodeBuild · AWS CodePipeline · AWS IAM · Amazon CloudWatch · AWS Budgets · AWS Lambda · Ansible
**Responsibilities:** CI/CD · automated deployment · identity and access management · monitoring and logging · billing and cost management · serverless automation · configuration management
**Concepts:** DevOps, CI/CD, IAM, serverless, monitoring, SLA, billing, configuration management

| Item | Status | Evidence |
|---|---|---|
| IAM instance role, least privilege | **Done** | `expensehub-ec2-role` + inline policy (S3 prefix, KMS, ECR pull, logs, SSM parameter) + `AmazonSSMManagedInstanceCore`; **no access keys anywhere** |
| Admin path without SSH | **Done** | SSM Session Manager / send-command; port 22 never opened |
| CloudWatch logs | **Done** | `/expensehub/app`, 14-day retention, `awslogs` driver |
| CloudWatch alarms | **Done** | `app_cpu_high`, `app_status_check` |
| CloudWatch dashboard | **Pending** | 10 minutes of work; one screen for "is it up, is it fast, is it cheap" |
| GitHub Actions CI | **Done** | `.github/workflows/CI.yml` — lint, types, knip, i18n, unit, storybook |
| CodeBuild buildspec (arm64 → ECR) | **Partial** | `buildspec.yml` authored; the CodeBuild project itself is not created (images are built locally for now) |
| CodePipeline | **Pending** | ~$1/mo; GitHub → CodeBuild → deploy |
| AWS Budgets | **Pending** | Needs a notification email; Terraform creates it when `budget_email` is set |
| Lambda (serverless automation) | **Pending** | Planned as EventBridge Scheduler → authenticated internal route |
| Ansible | **Partial** | `deploy/ansible/` ported to EC2/ECR/SSM but not yet executed; the live deploy currently uses SSM send-command |

**To finish (≈60–75 min):** CodeBuild project + pipeline, budget with email,
dashboard, then either run the Ansible playbook (needs a session path) or
document the send-command path as the executed equivalent.

## What each member should be able to demo

| Member | Live artefact | One-line proof |
|---|---|---|
| 1 | EC2 + ECR console | "This arm64 image was built here, pulled by the instance role, and runs the app in a container." |
| 2 | VPC console + SG rules | "The database has no public IP; only the web security group may reach 5432, and 22 is closed." |
| 3 | S3 + RDS + KMS | "Upload a receipt, the object is private with SSE-KMS, and the UI gets a 15-minute presigned URL." |
| 4 | IAM + CloudWatch + CI | "No static credentials exist; logs and alarms are already collecting; the pipeline gates every change." |

## Presentation caveat

Two items are honestly incomplete and must be presented as such rather than
claimed: **AWS Backup** (blocked by the free-tier plan's 0-day retention) and
**EC2 Auto Scaling / ALB / WAF** (deferred for cost, ~$25–29/mo combined). Both
have a written decision record in `AWS_MIGRATION_PLAN.md` §15, which is stronger
material than a screenshot of a service nobody can afford to keep running.
