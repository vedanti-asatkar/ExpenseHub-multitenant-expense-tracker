# Trust policy: only the EC2 service may assume this role, so no human or other
# service can borrow the instance's permissions.
data "aws_iam_policy_document" "ec2_assume_role" {
  statement {
    sid     = "EC2AssumeRole"
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

# No long-lived access keys anywhere: the instance gets this role through its
# instance profile and the AWS SDK reads it from IMDS.
resource "aws_iam_role" "ec2" {
  name               = "${var.project}-ec2-role"
  description        = "ExpenseHub app host: receipts bucket prefix, ECR pull, logs, KMS, SSM."
  assume_role_policy = data.aws_iam_policy_document.ec2_assume_role.json

  tags = {
    Name = "${var.project}-ec2-role"
  }
}

# Least privilege, one statement per consumer, every resource named by ARN:
#   - receipt objects under receipts/ (uploads, presigned reads, cleanup)
#   - CMK decrypt/generate-data-key for SSE-KMS receipts and the root volume
#   - ECR auth token (account-wide action, hence "*") and layer pulls
#   - CloudWatch Logs writes to this project's log group only
#   - SSM Parameter Store reads for future /expensehub/* parameters
data "aws_iam_policy_document" "ec2_permissions" {
  # Receipt uploads, presigned GETs, and lifecycle/manual cleanup.
  statement {
    # The app never deletes receipts; withdrawing DeleteObject is the cheapest
    # guard against an accidental bulk delete. Lifecycle expiry is handled by S3
    # itself and needs no object permission.
    sid       = "ReceiptObjects"
    effect    = "Allow"
    actions   = ["s3:PutObject", "s3:GetObject"]
    resources = ["${aws_s3_bucket.receipts.arn}/receipts/*"]
  }

  # Listing is scoped to the receipts/ prefix by a condition, so the role can
  # never enumerate anything else in the bucket.
  statement {
    sid       = "ListReceiptPrefix"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.receipts.arn]

    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values   = ["receipts/*"]
    }
  }

  # Encrypt on the way in, decrypt on the way out, with the project CMK only.
  statement {
    sid       = "UseProjectCmk"
    effect    = "Allow"
    actions   = ["kms:Decrypt", "kms:GenerateDataKey"]
    resources = [aws_kms_key.expensehub.arn]
  }

  # `aws ecr get-login-password` is an account-level action with no ARN.
  statement {
    sid       = "EcrLogin"
    effect    = "Allow"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  # The image is built on the instance itself (native arm64), so the same role
  # must be able to push to these two repositories. Scoped to them only.
  statement {
    sid    = "EcrPushBuiltImages"
    effect = "Allow"
    actions = [
      "ecr:InitiateLayerUpload",
      "ecr:UploadLayerPart",
      "ecr:CompleteLayerUpload",
      "ecr:PutImage",
    ]
    resources = [
      aws_ecr_repository.app.arn,
      aws_ecr_repository.migrator.arn,
    ]
  }

  # Pulling the two images during the Ansible deploy.
  statement {
    sid     = "EcrPull"
    effect  = "Allow"
    actions = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"]
    resources = [
      aws_ecr_repository.app.arn,
      aws_ecr_repository.migrator.arn,
    ]
  }

  # Container/agent log delivery into this project's log group only.
  statement {
    sid       = "WriteAppLogs"
    effect    = "Allow"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.app.arn}:*"]
  }

  # Future use: parameters land under /expensehub/* when config moves out of
  # Ansible Vault. Reading them no longer requires a policy change.
  statement {
    sid       = "ReadProjectParameters"
    effect    = "Allow"
    actions   = ["ssm:GetParameter"]
    resources = ["arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project}/*"]
  }
}

# The inline policy is attached to the role, not the profile, and is scoped to
# exactly the statements above (no wildcard s3:*).
resource "aws_iam_role_policy" "ec2" {
  name   = "${var.project}-ec2-policy"
  role   = aws_iam_role.ec2.id
  policy = data.aws_iam_policy_document.ec2_permissions.json
}

# Session Manager needs the AWS-managed core policy (ssm + ssmmessages + ec2
# messages). This is what replaces SSH on port 22.
resource "aws_iam_role_policy_attachment" "ssm_core" {
  role       = aws_iam_role.ec2.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

# The profile is the object EC2 actually attaches; iam.tf owns it, compute.tf
# references it by name.
resource "aws_iam_instance_profile" "ec2" {
  name = "${var.project}-ec2-profile"
  role = aws_iam_role.ec2.name

  tags = {
    Name = "${var.project}-ec2-profile"
  }
}
