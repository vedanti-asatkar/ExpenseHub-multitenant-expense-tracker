# Deploying with Ansible (AWS)

This playbook turns a fresh Ubuntu 24.04 arm64 EC2 instance (`t4g.small`/`t4g.micro`)
into a running ExpenseHub server. It installs Docker and the AWS CLI, adds swap,
logs Docker in to ECR with the instance role, writes the secrets file, runs database
migrations and starts the app on port 80 with the `awslogs` driver.

## Prerequisites (created by Terraform, not by Ansible)

- VPC `10.0.0.0/16` with public subnet(s) for the instance, private subnet(s) for RDS,
  IGW and route tables; **no NAT Gateway**.
- `web-sg`: 80/443 inbound from `0.0.0.0/0`, **22 never open**; `rds-sg`: 5432 only from `web-sg`.
- EC2 instance `expensehub-app` (Ubuntu 24.04 arm64) with an instance profile allowing
  SSM (`AmazonSSMManagedInstanceCore`), ECR pull (`ecr:GetAuthorizationToken`,
  `ecr:BatchCheckLayerAvailability`, `ecr:GetDownloadUrlForLayer`, `ecr:BatchGetImage`)
  and CloudWatch Logs (`logs:CreateLogStream`, `logs:PutLogEvents`).
- RDS PostgreSQL 16 in the private subnets, database and user `expensehub`; its endpoint
  goes in `db_endpoint`.
- One private S3 bucket (`s3_bucket`) with Block Public Access on.
- Both ECR repositories, `expensehub/app` and `expensehub/migrator`, populated by the
  root `buildspec.yml` in CodeBuild. The `latest` and 12-character commit tags must exist.
- CloudWatch log group `/expensehub/app` (create it first: the `awslogs` driver will not
  create the group itself).

Two application-side gaps remain before a first run is clean: the playbook polls
`http://localhost/api/health`, which the app does not expose yet, and receipt storage
still reads `GCS_BUCKET_NAME` even though the template now writes `S3_BUCKET_NAME`.

## How Ansible reaches the host

Port 22 is closed by the security group. Choose one of these paths:

### Option A — SSM Session Manager + local wrapper (recommended)

No inbound rules and no SSH key. Run the playbook **on the instance** with
`ansible_connection=local`, using an SSM port-forward only to copy the deploy directory:

```bash
INSTANCE_ID=i-YOUR_INSTANCE_ID
# Forward a local port to the instance's SSH daemon for file copy only.
aws ssm start-session --target "$INSTANCE_ID" \
  --document-name AWS-StartPortForwardingSession \
  --parameters '{"portNumber":["22"],"localPortNumber":["2222"]}'
# In another terminal:
scp -P 2222 -o StrictHostKeyChecking=accept-new -r deploy/ansible ubuntu@127.0.0.1:/tmp/expensehub-ansible
```

Then open an SSM shell (`aws ssm start-session --target "$INSTANCE_ID"`), install
Ansible plus `community.docker`, copy `inventory.ini.example` to `inventory.local.ini`
and replace the host line with `localhost ansible_connection=local`, upload
`secrets.yml`, and run:

```bash
ansible-playbook -i inventory.local.ini playbook.yml -c local --ask-vault-pass
```

### Option B — temporary SSH key

Add a key to the instance (`key_name` in Terraform, or EC2 Instance Connect), temporarily
authorise only your IP for port 22 on `web-sg`, put `ansible_user=ubuntu` and
`ansible_ssh_private_key_file=~/.ssh/YOUR_KEY` in a gitignored inventory, deploy, then
revoke the ingress rule. Do not commit the key or the inventory.

## One-time setup (control node)

```bash
# 1. Install Ansible and the needed collections.
python3 -m pip install --user ansible community.docker community.aws
export PATH="$HOME/.local/bin:$PATH"

# 2. Set up AWS credentials (SSO or aws login; no keys on disk).
aws sts get-caller-identity --query Account --output text

# 3. Fill in the inventory: aws_account_id, aws_region, s3_bucket, db_endpoint,
#    db_name, image_tag. Do NOT hardcode an account id in any tracked file.
cp inventory.ini.example inventory.ini

# 4. Fill in Clerk keys and the DB password, then encrypt the file.
cp secrets.yml.example secrets.yml
ansible-vault encrypt secrets.yml
```

`secrets.yml` stays **Ansible-Vault encrypted** at rest and is gitignored: never commit the
plaintext, and always run the playbook with `--ask-vault-pass` (or a gitignored vault
password file). The derived ECR registry and image names come from `group_vars/expensehub.yml`;
an inventory `ecr_registry` value is only a fallback and is overridden by that file.

## Deploy (and every redeploy)

```bash
ansible-playbook -i inventory.ini playbook.yml --ask-vault-pass
```

Use the `-i inventory.local.ini` form for the SSM/local-wrapper path above. The playbook
pulls the images, runs the migrator to completion, recreates the app container on port 80,
and waits up to 12 × 5 s for `http://localhost/api/health` to return 200. Check from an SSM
session with `curl -i http://localhost/api/health`, and reach the app at
`http://<EC2 public IP>` (get the IP with `aws ec2 describe-instances`).

ECR auth tokens expire after 12 hours. Because the login task is guarded by
`creates: /root/.docker/config.json`, a long-lived host may need
`sudo rm /root/.docker/config.json` before a redeploy to force a fresh login.

## Roll back to a previous image

Do not deploy `latest`. Take the previous 12-character tag from `build-info.json`,
ECR, or your CodeBuild history, then rerun with that tag:

```bash
ansible-playbook -i inventory.ini playbook.yml --ask-vault-pass -e image_tag=abcdef123456
```

Both `app_image` and `migrator_image` are derived from `image_tag`. Drizzle migrations
are recorded in the database, so re-running the migrator is safe, but rolling back the
application across a schema change is not — restore the RDS snapshot if the schema moved.

## Files

| File | Purpose |
|---|---|
| `playbook.yml` | Deployment steps, in order, with a fail-fast preflight check |
| `inventory.ini` | Which EC2 host to configure and AWS/project values (gitignored) |
| `secrets.yml` | Clerk keys and the database password, Ansible-Vault encrypted (gitignored) |
| `group_vars/expensehub.yml` | ECR registry and image names derived from the inventory |
| `templates/app.env.j2` | Container environment, written to `/opt/expensehub/app.env` with root-only permissions |

The previous Google Cloud build config is kept for reference in `deploy/gcp/`.
