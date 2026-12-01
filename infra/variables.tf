# Region the whole stack lives in. ap-southeast-2 (Sydney) is the default
# because the account's AWS Organizations service control policy denies the
# provisioning APIs (ec2:CreateVpc, ec2:DescribeImages,
# ec2:DescribeAvailabilityZones, ssm:GetParameter) in ap-south-1. Sydney was
# verified with a dry-run: CreateVpc would succeed, the Ubuntu arm64 AMI
# resolves, and three AZs are available. Sydney costs ~15-25% more than Mumbai.
# The AMI, ECR URLs and RDS endpoint all follow from this value.
variable "aws_region" {
  description = "AWS region for every resource in this root module."
  type        = string
  default     = "ap-southeast-2"
}

# Used to prefix resource names and Name tags, and as the value of the
# Project tag that AWS Budgets filters on.
# The account is on the AWS Free Tier plan, which caps RDS automated backup
# retention at 0 days (`FreeTierRestrictionError` on apply). Backups are
# therefore manual snapshots, taken as part of the Phase 8 drill; set this to 7
# once the account is upgraded.
variable "db_backup_retention_days" {
  description = "Automated RDS backup retention in days (0 disables them; free-tier plan requires 0)."
  type        = number
  default     = 0
}

variable "project" {
  description = "Project slug used in resource names and the Project tag."
  type        = string
  default     = "expensehub"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,20}$", var.project))
    error_message = "project must be 3-21 chars, lowercase letters/digits/hyphens, starting with a letter."
  }
}

# Instance class for the app host. t4g.small (2 vCPU / 2 GiB) is the agreed
# size; t4g.micro is the cheaper fallback if the reviewer wants to cut cost.
variable "instance_type" {
  description = "EC2 instance type for the app host (arm64)."
  type        = string
  default     = "t4g.small"
}

# RDS class; db.t4g.micro keeps the database inside the ~$12-15/mo estimate.
variable "db_instance_class" {
  description = "RDS instance class for the PostgreSQL database (arm64)."
  type        = string
  default     = "db.t4g.micro"
}

# Master password for RDS. No default on purpose: pass it via TF_VAR_db_password
# or a git-ignored terraform.tfvars, never by committing it.
variable "db_password" {
  description = "Master password for the expensehub RDS instance."
  type        = string
  sensitive   = true
}

# Clerk server key. Declared here (no default, sensitive) so one TF_VAR_/tfvars
# source feeds the whole stack; Phase 4's Ansible app.env template consumes it
# when it writes /opt/expensehub/app.env. This root does not render it yet.
variable "clerk_secret_key" {
  description = "Clerk secret key (sk_...) injected into the app environment at deploy time."
  type        = string
  sensitive   = true
}

# Clerk publishable key: baked into the Next.js image as a build argument by
# CodeBuild, so it is public by design but still passed in, not hardcoded.
variable "clerk_publishable_key" {
  description = "Clerk publishable key (pk_...) used as the Next.js build argument."
  type        = string
}

# Public URL of the deployed app. Optional: until a domain exists the app is
# served over plain HTTP on the Elastic IP, so this can stay empty.
variable "app_url" {
  description = "Public base URL of the app (used for NEXT_PUBLIC_APP_URL at deploy time)."
  type        = string
  default     = ""

  validation {
    condition     = var.app_url == "" || can(regex("^https?://[^/]+$", var.app_url))
    error_message = "app_url must be empty or an absolute http(s) URL without a trailing path."
  }
}

# Alarms are useful but need somewhere to notify; empty value = no SNS topic,
# no subscription, and alarms with an empty alarm_actions list.
variable "alert_email" {
  description = "Email address subscribed to the CloudWatch alarm SNS topic. Empty disables the topic and subscriptions."
  type        = string
  default     = ""
}

# A cost surprise is exactly what a budget exists to prevent, so it is opt-in:
# empty value = no aws_budgets_budget resource at all.
variable "budget_email" {
  description = "Email address that receives AWS Budgets notifications. Empty disables the budget."
  type        = string
  default     = ""
}
