terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Local state on purpose. This is a single-root, single-operator course
  # project, so terraform.tfstate + terraform.tfstate.backup stay on the
  # operator's machine and are never committed (add infra/*.tfstate* and
  # infra/.terraform/ to .gitignore before the first apply).
  #
  # Migrating state to S3 later (team use / CI) — bucket, key, DynamoDB lock:
  #   1. Create the state bucket first, with versioning and SSE-KMS enabled,
  #      and a DynamoDB table whose partition key is "LockID" (type String).
  #   2. Uncomment the backend block below and fill in the real values.
  #   3. Run `terraform init -migrate-state` and answer "yes" when it offers
  #      to copy the existing local state into the bucket.
  #   4. Delete the local terraform.tfstate files afterwards — they are
  #      superseded, not merged, and stale copies cause split-brain state.
  #
  # backend "s3" {
  #   bucket         = "expensehub-tfstate-<account-id>"
  #   key            = "expensehub/terraform.tfstate"
  #   region         = "ap-south-1"
  #   encrypt        = true
  #   kms_key_id     = "alias/expensehub-tfstate"
  #   dynamodb_table = "expensehub-tfstate-lock"
  # }
}

# Single provider, pinned to the region every other resource assumes. The
# default tags are applied to every taggable resource so cost allocation and
# the Budgets tag filter in monitoring.tf have one consistent tag to key off.
provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = var.project
      ManagedBy = "terraform"
    }
  }
}
