# ExpenseHub — AWS infrastructure (Terraform)

Single root module, single region (`ap-south-1` by default), **local state** on
purpose. It replaces the GCP footprint in `docs/architecture.md` with the target
design in `docs/aws/AWS_SERVICE_MAPPING.md`: one EC2 app host, one private RDS
PostgreSQL instance, one private receipts bucket, two ECR repos, and the
observability/budget guardrails around them.

## What this root creates

| Area | Resources |
| --- | --- |
| Network (`network.tf`) | VPC `10.0.0.0/16` (DNS on), 2 public + 2 private subnets across 2 AZs, IGW, public/private route tables, 1 NACL on the private subnets, SGs `expensehub-web-sg` (80/443 world, 3000 VPC-only, **no 22**) and `expensehub-rds-sg` (5432 from `web-sg` only) |
| Data (`data.tf`) | KMS CMK + `alias/expensehub`, RDS subnet group, `expensehub-db` (Postgres 16, `db.t4g.micro`, 20 GB gp3, encrypted, private, 7-day backups), S3 receipts bucket with Block Public Access, versioning, SSE-KMS, lifecycle and a TLS-only bucket policy |
| Compute (`compute.tf`) | ECR `expensehub/app` + `expensehub/migrator` (scan on push, keep 5), Ubuntu 24.04 arm64 AMI via public SSM parameter, `t4g.small` app instance (30 GB encrypted root, IMDSv2), Elastic IP |
| Identity (`iam.tf`) | `expensehub-ec2-role` / `-profile` / `-policy` (receipts prefix, CMK, ECR pull, logs, SSM `GetParameter`) + `AmazonSSMManagedInstanceCore` |
| Monitoring (`monitoring.tf`) | `/expensehub/app` log group (14 d), SNS topic + email sub, CPU > 80% and StatusCheckFailed alarms, $15/month budget at 50/90/100% ACTUAL and 100% FORECASTED |
| Outputs (`outputs.tf`) | ids/ARNs the reviewer and the Ansible deploy need |

Deliberately **not** created: NAT Gateway, ALB, Route 53 zone, ACM certificate,
ECS cluster, Lambda. Portal/admin access is SSM Session Manager, not SSH.

## Apply order

`terraform apply` builds everything in one plan, but the dependency order below
is what makes the plan safe to read top to bottom — and it is the order to use
if you ever split the root:

1. **Network** — VPC → subnets → IGW → route tables → NACL → security groups.
   Nothing is reachable yet; this is the only stage that is free and reversible.
2. **Data** — KMS key → subnet group → RDS → S3 (+ bucket hardening). RDS takes
   ~10 minutes and starts billing immediately.
3. **Compute + identity** — IAM role/profile → ECR → EC2 → Elastic IP →
   log group/alarms → budget. The instance is only reachable after the SG and
   the EIP exist, which is why it is last.

## Required variables

`db_password`, `clerk_secret_key` and `clerk_publishable_key` have **no
defaults** and must be supplied (all other variables have defaults):

```bash
export TF_VAR_db_password='<strong-password>'
export TF_VAR_clerk_secret_key='sk_...'
export TF_VAR_clerk_publishable_key='pk_...'
# optional: TF_VAR_alert_email, TF_VAR_budget_email, TF_VAR_app_url, TF_VAR_aws_region
```

`TF_VAR_*` is used instead of a `terraform.tfvars` so no secret lands on disk.
The two Clerk values are declared here but consumed by the Phase 4 Ansible
`app.env` template — this root does not render them into the instance. An RDS
master password cannot contain `/`, `"`, `@` or a space, so pick one without.

## Plan (no changes to AWS)

```bash
cd infra
terraform init
terraform fmt -check -recursive
terraform validate
terraform plan -out=p2-plan.txt     # then: terraform show -no-color p2-plan.txt
```

Expected on a clean account: 38 resources to add, or 41 with both optional
emails set — 0 to change, 0 to destroy. Check the plan for: RDS
`publicly_accessible = false`, S3 four public-access flags `true`, no
`0.0.0.0/0` ingress on 22, and a private route table with no `0.0.0.0/0` route.

## Destroy safely

Data first, compute last. The bucket is `force_destroy = false` and the DB takes
a final snapshot, so a bare `terraform destroy` will stop and tell you why.

1. `terraform destroy -target=aws_instance.app -target=aws_eip.app` — stops
   billing for compute; the DB and bucket stay intact.
2. Snapshot the DB explicitly and keep it:
   `aws rds create-db-snapshot --db-instance-identifier expensehub-db --db-snapshot-identifier expensehub-manual-final`
3. `terraform destroy -target=aws_db_instance.expensehub` — this also creates
   `expensehub-db-final`. A later destroy needs that snapshot deleted first (the
   identifier is fixed, not timestamped).
4. Empty the receipts bucket (versioned — delete versions too), then
   `terraform destroy`. The KMS key stays in `PendingDeletion` for 7 days, so an
   accidental destroy is recoverable within that window.

## Course unit mapping

| Resource(s) | Unit | Why it demonstrates the unit |
| --- | --- | --- |
| `aws_instance`, `aws_eip`, `data.aws_ssm_parameter` (AMI), ECR repos | II | EC2 lifecycle, AMI selection, container image registry, the scaling foundation (second public subnet for a future ASG/ALB) |
| `aws_db_instance`, `aws_db_subnet_group`, `aws_s3_bucket*`, `aws_ebs` root volume, backup + lifecycle rules | IV | Managed relational DB, object storage, block storage, backups and data-at-rest security |
| `aws_iam_role`/`_policy`/`_profile`, `aws_kms_key`, log group, alarms, SNS, `aws_budgets_budget` | V | Least-privilege IAM with no access keys, key management, monitoring/alerting, cost governance |
| VPC, 4 subnets, IGW, route tables, `aws_network_acl` (+ explicit deny-all), SGs | VI | VPC design, public/private segmentation, routing, stateless NACL vs stateful SG, isolation of the DB tier |

## Notes for the reviewer

- State files (`terraform.tfstate*`) and `.terraform/` are not yet in
  `.gitignore`; add them under `infra/` before the first apply.
- Budget tag filters only see tags activated in Billing → Cost allocation tags.
- The alarm email subscription needs its confirmation link clicked before any
  alarm notification is delivered.
