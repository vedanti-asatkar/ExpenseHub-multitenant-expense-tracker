# Account id is only ever read, never hardcoded: it names the receipts bucket
# (S3 bucket names are globally unique) and scopes the SSM parameter ARN in
# iam.tf.
data "aws_caller_identity" "current" {}

# Customer-managed KMS key used by three consumers: RDS storage encryption, the
# receipts bucket, and the app instance's root EBS volume. Rotation is on so
# the "key management" half of Unit V is a real setting, not a comment.
resource "aws_kms_key" "expensehub" {
  description             = "ExpenseHub CMK for RDS storage, S3 receipts and the EC2 root volume."
  deletion_window_in_days = 7
  enable_key_rotation     = true

  # No explicit policy: the default key policy grants the account root full
  # access to the key, which is what lets RDS create its own grant on it.
  tags = {
    Name = "${var.project}-kms"
  }
}

# Stable alias so human-run commands (aws kms ...) never need the key id.
resource "aws_kms_alias" "expensehub" {
  name          = "alias/${var.project}"
  target_key_id = aws_kms_key.expensehub.key_id
}

# RDS subnet group pins the database to the two private subnets, which is the
# actual mechanism that makes publicly_accessible = false meaningful.
resource "aws_db_subnet_group" "main" {
  name        = "${var.project}-db-subnets"
  description = "Private subnets for the ExpenseHub PostgreSQL instance."
  subnet_ids  = [aws_subnet.private_a.id, aws_subnet.private_b.id]

  tags = {
    Name = "${var.project}-db-subnets"
  }
}

# Managed PostgreSQL 16 holds the Drizzle schema (expense table + index).
# Single-AZ on purpose: multi-AZ doubles cost and buys nothing for a course
# project. Automated backups are disabled on this account (free-tier plan caps
# retention at 0 days), so recovery is demonstrated with manual snapshots.
resource "aws_db_instance" "expensehub" {
  identifier        = "${var.project}-db"
  engine            = "postgres"
  engine_version    = "16"
  instance_class    = var.db_instance_class
  allocated_storage = 20
  storage_type      = "gp3"

  # Encryption at rest with the CMK above; RDS creates a grant on the key.
  storage_encrypted = true
  kms_key_id        = aws_kms_key.expensehub.arn

  db_name  = "expensehub"
  username = "expensehub"
  password = var.db_password
  port     = 5432

  # Private placement: private subnets + the app-only security group. There is
  # no route from these subnets to the internet, so this is defence in depth.
  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.rds.id]
  publicly_accessible    = false
  multi_az               = false

  # 0 on the free-tier plan (no PITR). A final snapshot is still taken on destroy
  # unless the identifier already exists, which is why it is not timestamped.
  # so a mistaken `terraform destroy` does not silently delete the data.
  backup_retention_period   = var.db_backup_retention_days
  skip_final_snapshot       = false
  final_snapshot_identifier = "${var.project}-db-final"

  # DELIBERATELY false: this is a graded course project that has to be torn
  # down at the end of the semester, and deletion protection turns a routine
  # destroy into a manual console step. In a production account this is true.
  # Destroy order still matters — see infra/README.md.
  deletion_protection = false

  apply_immediately          = true
  auto_minor_version_upgrade = true

  tags = {
    Name = "${var.project}-db"
  }
}

# Private receipts bucket. Block Public Access + SSE-KMS + a TLS-only policy is
# the direct replacement for the GCS bucket in ReceiptStorage.ts, with the same
# receipts/<orgId>/<uuid>.<ext> key layout.
resource "aws_s3_bucket" "receipts" {
  bucket = "${var.project}-receipts-${data.aws_caller_identity.current.account_id}"

  # false on purpose: destroy must fail loudly rather than silently delete
  # uploaded receipts. Empty the bucket first if you really mean it.
  force_destroy = false

  tags = {
    Name = "${var.project}-receipts"
  }
}

# All four public-access switches on. Receipts are tenant data and are only
# ever served through short-lived presigned GETs.
resource "aws_s3_bucket_public_access_block" "receipts" {
  bucket = aws_s3_bucket.receipts.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Versioning gives an accidental overwrite or delete a recovery path, and is a
# prerequisite for the noncurrent-version expiry rule below.
resource "aws_s3_bucket_versioning" "receipts" {
  bucket = aws_s3_bucket.receipts.id

  versioning_configuration {
    status = "Enabled"
  }
}

# Default encryption with the CMK. bucket_key_enabled cuts KMS calls (and
# therefore KMS cost) for every object read/write.
resource "aws_s3_bucket_server_side_encryption_configuration" "receipts" {
  bucket = aws_s3_bucket.receipts.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.expensehub.arn
    }

    bucket_key_enabled = true
  }
}

# Housekeeping: kill abandoned multipart uploads after a week (they are
# invisible storage cost) and expire superseded object versions after 90 days
# so versioning does not grow without bound.
resource "aws_s3_bucket_lifecycle_configuration" "receipts" {
  bucket = aws_s3_bucket.receipts.id

  # noncurrent_version_expiration is only valid on a versioned bucket.
  depends_on = [aws_s3_bucket_versioning.receipts]

  rule {
    id     = "abort-incomplete-multipart-uploads"
    status = "Enabled"

    filter {}

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }

  rule {
    id     = "expire-noncurrent-versions"
    status = "Enabled"

    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }
}

# Bucket policy: refuse any request that did not arrive over TLS. It is not a
# public policy, so Block Public Access stays satisfied; presigned GETs are
# HTTPS, so the app is unaffected.
data "aws_iam_policy_document" "receipts" {
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.receipts.arn, "${aws_s3_bucket.receipts.arn}/*"]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

# Attaches the TLS-only policy. Ordered after the public access block so the
# two never race on the same bucket during apply.
resource "aws_s3_bucket_policy" "receipts" {
  bucket     = aws_s3_bucket.receipts.id
  policy     = data.aws_iam_policy_document.receipts.json
  depends_on = [aws_s3_bucket_public_access_block.receipts]
}
