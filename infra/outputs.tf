# Consumed by the reviewer after apply, and by the Phase 4 Ansible inventory /
# app.env template. Nothing here is secret.

output "vpc_id" {
  description = "VPC the whole stack lives in."
  value       = aws_vpc.main.id
}

output "public_subnet_ids" {
  description = "Public subnet ids (AZ a, AZ b) that host the app instance."
  value       = [aws_subnet.public_a.id, aws_subnet.public_b.id]
}

output "private_subnet_ids" {
  description = "Private subnet ids (AZ a, AZ b) behind the RDS subnet group."
  value       = [aws_subnet.private_a.id, aws_subnet.private_b.id]
}

output "web_sg_id" {
  description = "Security group id for the app host."
  value       = aws_security_group.web.id
}

output "rds_sg_id" {
  description = "Security group id for the database (5432 from web_sg only)."
  value       = aws_security_group.rds.id
}

output "ecr_app_url" {
  description = "ECR repository URL for the app image (Dockerfile target runner)."
  value       = aws_ecr_repository.app.repository_url
}

output "ecr_migrator_url" {
  description = "ECR repository URL for the migrator image (Dockerfile target migrator)."
  value       = aws_ecr_repository.migrator.repository_url
}

output "bucket_name" {
  description = "Private receipts bucket name (S3_BUCKET_NAME for the app)."
  value       = aws_s3_bucket.receipts.bucket
}

output "bucket_arn" {
  description = "Receipts bucket ARN."
  value       = aws_s3_bucket.receipts.arn
}

output "kms_key_arn" {
  description = "Project CMK ARN (RDS storage, receipts bucket, EC2 root volume)."
  value       = aws_kms_key.expensehub.arn
}

output "db_endpoint" {
  description = "RDS endpoint as host:port."
  value       = aws_db_instance.expensehub.endpoint
}

output "db_address" {
  description = "RDS hostname, for building DATABASE_URL."
  value       = aws_db_instance.expensehub.address
}

output "db_port" {
  description = "RDS port (5432)."
  value       = aws_db_instance.expensehub.port
}

output "db_name" {
  description = "Initial database name."
  value       = aws_db_instance.expensehub.db_name
}

output "instance_id" {
  description = "App instance id — the target for `aws ssm start-session`."
  value       = aws_instance.app.id
}

output "instance_public_ip" {
  description = "Current public IP of the app instance."
  value       = aws_instance.app.public_ip
}

output "elastic_ip" {
  description = "Stable Elastic IP to use in app_url; survives stop/start."
  value       = aws_eip.app.public_ip
}

output "role_arn" {
  description = "Instance role ARN (permissions, not credentials)."
  value       = aws_iam_role.ec2.arn
}

output "log_group_name" {
  description = "CloudWatch log group the app container writes to."
  value       = aws_cloudwatch_log_group.app.name
}

output "ami_id" {
  description = "Ubuntu 24.04 arm64 AMI resolved from the public SSM parameter."
  # SSM values are typed as sensitive; an AMI id is public information, so it is
  # unwrapped here rather than forcing every consumer to mark its own output.
  value = nonsensitive(data.aws_ssm_parameter.ubuntu_ami.value)
}

output "internet_gateway_id" {
  description = "Internet Gateway attached to the VPC."
  value       = aws_internet_gateway.main.id
}

output "public_route_table_id" {
  description = "Route table with 0.0.0.0/0 → IGW, associated to the public subnets."
  value       = aws_route_table.public.id
}

output "private_route_table_id" {
  description = "Route table with no default route, associated to the private subnets."
  value       = aws_route_table.private.id
}

output "network_acl_id" {
  description = "Network ACL guarding the private subnets."
  value       = aws_network_acl.private.id
}
