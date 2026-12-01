# Registry for the app image (Dockerfile target "runner"). Mutable tags let the
# deploy re-push :latest; scan_on_push gives every image a CVE scan on arrival.
resource "aws_ecr_repository" "app" {
  name                 = "${var.project}/app"
  image_tag_mutability = "MUTABLE"

  # Allows `terraform destroy` to remove the repo even after a demo push.
  force_delete = true

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = {
    Name = "${var.project}-ecr-app"
  }
}

# Registry for the migration image (Dockerfile target "migrator"), kept separate
# because Ansible runs it to completion before starting the app.
resource "aws_ecr_repository" "migrator" {
  name                 = "${var.project}/migrator"
  image_tag_mutability = "MUTABLE"

  # Same destroy rationale as the app repo.
  force_delete = true

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = {
    Name = "${var.project}-ecr-migrator"
  }
}

# ECR storage is billed per GB, and every demo redeploy would otherwise keep
# every image forever. Keep the newest 5 and expire older ones.
resource "aws_ecr_lifecycle_policy" "app" {
  repository = aws_ecr_repository.app.name

  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the last 5 app images, expire the rest."
      selection = {
        tagStatus   = "any"
        countType   = "imageCountMoreThan"
        countNumber = 5
      }
      action = { type = "expire" }
    }]
  })
}

resource "aws_ecr_lifecycle_policy" "migrator" {
  repository = aws_ecr_repository.migrator.name

  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the last 5 migrator images, expire the rest."
      selection = {
        tagStatus   = "any"
        countType   = "imageCountMoreThan"
        countNumber = 5
      }
      action = { type = "expire" }
    }]
  })
}

# Canonical publishes the current Ubuntu 24.04 arm64 AMI id at this public SSM
# parameter, so the AMI is resolved at plan time instead of pinning a stale
# ami-… id that dies with the region's image rotation.
data "aws_ssm_parameter" "ubuntu_ami" {
  name = "/aws/service/canonical/ubuntu/server/24.04/stable/current/arm64/hvm/ebs-gp3/ami-id"
}

# The single app host. Public subnet + Elastic IP because there is no ALB in
# this phase; arm64 to match the t4g price point and the AMI above.
resource "aws_instance" "app" {
  ami                         = data.aws_ssm_parameter.ubuntu_ami.value
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.public_a.id
  associate_public_ip_address = true
  iam_instance_profile        = aws_iam_instance_profile.ec2.name
  vpc_security_group_ids      = [aws_security_group.web.id]

  # Bootstrap only — Docker, the AWS CLI (for `aws ecr get-login-password`) and
  # curl. Everything else (swap, app.env, pull, migrate, run) is Ansible's job
  # in deploy/ansible/, so this script stays short and idempotent.
  user_data = <<-EOT
    #!/bin/bash
    set -euo pipefail
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -y
    # `awscli` is not packaged for noble/arm64; install Docker from apt and the
    # AWS CLI v2 bundle separately. A single unavailable package previously
    # aborted the whole transaction, which is why cloud-init reported failure.
    apt-get install -y docker.io curl unzip ca-certificates
    systemctl enable --now docker
    usermod -aG docker ubuntu
    if ! command -v aws >/dev/null 2>&1; then
      curl -fsSL -o /tmp/awscliv2.zip https://awscli.amazonaws.com/awscli-exe-linux-aarch64.zip
      unzip -q -o /tmp/awscliv2.zip -d /tmp
      /tmp/aws/install --update
    fi
  EOT

  # 30 GB gp3 encrypted with the CMK: room for the image layers plus Docker's
  # build cache, and no plaintext data at rest on the volume.
  root_block_device {
    volume_size           = 30
    volume_type           = "gp3"
    encrypted             = true
    kms_key_id            = aws_kms_key.expensehub.arn
    delete_on_termination = true
  }

  # IMDSv2 only (http_tokens = required) so a compromised web process cannot
  # mint instance-role credentials with a simple GET. Hop limit 2 is required
  # because the app container reaches IMDS through the Docker bridge — with the
  # default of 1, the AWS SDK inside the container cannot load credentials.
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }

  tags = {
    Name = "${var.project}-app"
    Role = "web"
  }
}

# Elastic IP pinned to the instance so the public address survives a stop/start
# (a plain public IP is released on stop). This is the address in app_url.
resource "aws_eip" "app" {
  domain   = "vpc"
  instance = aws_instance.app.id

  tags = {
    Name = "${var.project}-eip"
  }
}
