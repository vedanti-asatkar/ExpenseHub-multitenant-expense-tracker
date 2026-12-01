#!/usr/bin/env bash
# Deploy from the operator machine with no inbound SSH:
#   1. write the runtime environment to an SSM SecureString parameter,
#   2. push deploy/aws/bootstrap.sh to the instance through SSM send-command,
#   3. wait for the command and print the instance-side log.
#
# Everything it needs comes from Terraform outputs plus deploy/ansible/secrets.yml
# (gitignored). Usage:
#   ./deploy/aws/deploy.sh [image-tag]
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

REGION="${AWS_REGION:-ap-southeast-2}"
IMAGE_TAG="${1:-latest}"
REPO_URL="${REPO_URL:-}"
SOURCE_URL="${SOURCE_URL:-}"
SECRETS="deploy/ansible/secrets.yml"
PARAMETER="/expensehub/app.env"

tf() { terraform -chdir=infra output -raw "$1"; }

INSTANCE_ID="$(tf instance_id)"
PUBLIC_IP="$(tf instance_public_ip)"
DB_ENDPOINT="$(tf db_address)"
DB_PORT="$(tf db_port)"
BUCKET="$(tf bucket_name)"
APP_IMAGE="$(tf ecr_app_url):${IMAGE_TAG}"
MIGRATOR_IMAGE="$(tf ecr_migrator_url):${IMAGE_TAG}"

DB_PASSWORD="$(grep '^db_password:' "$SECRETS" | cut -d'"' -f2)"
CLERK_SECRET="$(grep '^clerk_secret_key:' "$SECRETS" | cut -d'"' -f2)"
CLERK_PK="$(grep '^clerk_publishable_key:' "$SECRETS" | cut -d'"' -f2)"

if [ "$CLERK_SECRET" = "REPLACE_WITH_CLERK_SECRET_KEY" ]; then
  echo "warning: $SECRETS still holds the placeholder Clerk secret key; sign-in will not work until it is replaced" >&2
fi

echo "==> writing $PARAMETER (SecureString)"
APP_ENV="$(mktemp)"
trap 'rm -f "$APP_ENV"' EXIT
cat > "$APP_ENV" <<EOF
NODE_ENV=production
AWS_REGION=${REGION}
S3_BUCKET_NAME=${BUCKET}
# RDS rejects unencrypted connections (pg_hba: "no encryption"), and node-postgres
# does not request TLS by default, so the URL must say so explicitly.
DATABASE_URL=postgresql://expensehub:${DB_PASSWORD}@${DB_ENDPOINT}:${DB_PORT}/expensehub?sslmode=no-verify
CLERK_SECRET_KEY=${CLERK_SECRET}
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${CLERK_PK}
NEXT_PUBLIC_APP_URL=http://${PUBLIC_IP:-localhost}
NEXT_PUBLIC_LOGGING_LEVEL=info
EOF
aws ssm put-parameter --region "$REGION" --name "$PARAMETER" --type SecureString \
  --value "file://$APP_ENV" --overwrite >/dev/null

echo "==> instance $INSTANCE_ID ($PUBLIC_IP)"

REMOTE_SCRIPT="$(base64 -w0 deploy/aws/bootstrap.sh)"
# Launch detached: an image build on a 2 GiB instance outlives SSM's command
# timeout (15 min max for RunShellScript), and a killed document leaves a
# half-built image. The deploy then polls the health endpoint instead.
COMMAND_ID="$(aws ssm send-command --region "$REGION" \
  --instance-ids "$INSTANCE_ID" \
  --document-name AWS-RunShellScript \
  --comment "expensehub deploy ${IMAGE_TAG}" \
  --timeout-seconds 120 \
  --parameters "{\"commands\":[\"echo ${REMOTE_SCRIPT} | base64 -d > /tmp/bootstrap.sh\",\"nohup env AWS_REGION=${REGION} APP_IMAGE=${APP_IMAGE} MIGRATOR_IMAGE=${MIGRATOR_IMAGE} ENV_PARAMETER=${PARAMETER} REPO_URL=${REPO_URL} SOURCE_URL=${SOURCE_URL} bash /tmp/bootstrap.sh > /tmp/bootstrap.log 2>&1 & echo launched\"]}" \
  --query 'Command.CommandId' --output text)"
echo "==> launched $COMMAND_ID; polling health for up to 20 min"

for _ in $(seq 1 80); do
  if curl -sf -m 5 "http://${PUBLIC_IP}/api/health" >/dev/null 2>&1; then
    echo "==> healthy"
    break
  fi
  sleep 15
done

# The CLI session from `aws login` is short-lived; a 20-minute poll can outlive
# it. The deploy itself is already done by this point, so a missing log is not a
# failure — refresh credentials and read the log only if they still work.
if ! aws sts get-caller-identity >/dev/null 2>&1; then
  echo "==> credentials expired before the log fetch; check CloudWatch /expensehub/app"
  exit 0
fi

echo "==> instance-side log"
LOG_CMD="$(aws ssm send-command --region "$REGION" --instance-ids "$INSTANCE_ID" \
  --document-name AWS-RunShellScript --timeout-seconds 60 \
  --parameters '{"commands":["tail -40 /tmp/bootstrap.log; docker ps --format \"{{.Names}} {{.Status}}\""]}' \
  --query 'Command.CommandId' --output text)"
for _ in $(seq 1 20); do
  S="$(aws ssm get-command-invocation --region "$REGION" --command-id "$LOG_CMD" --instance-id "$INSTANCE_ID" --query Status --output text 2>/dev/null || echo Pending)"
  case "$S" in Success|Failed|Cancelled|TimedOut) break ;; esac
  sleep 5
done
aws ssm get-command-invocation --region "$REGION" --command-id "$LOG_CMD" --instance-id "$INSTANCE_ID" \
  --query 'StandardOutputContent' --output text 2>/dev/null | tail -45

echo
echo "==> http://${PUBLIC_IP}/api/health"
curl -s -m 20 "http://${PUBLIC_IP}/api/health" || echo "(health endpoint not reachable yet)"
