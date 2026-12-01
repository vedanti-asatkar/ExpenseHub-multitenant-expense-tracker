#!/usr/bin/env bash
# One-shot deploy that runs ON the EC2 instance (invoked through SSM
# send-command, so no inbound SSH is needed). It is the manual equivalent of
# `deploy/ansible/playbook.yml`; Ansible remains the repeatable path once a
# session is possible, but this script is what proves the chain end to end.
#
# Required environment (set by the caller):
#   AWS_REGION, APP_IMAGE, MIGRATOR_IMAGE, ENV_PARAMETER
# Optional:
#   APP_PORT (default 80), CONTAINER_PORT (default 3000), HEALTH_TIMEOUT (default 120)
set -euo pipefail

# One deploy at a time. Concurrent runs rm -rf the source directory under each
# other, which surfaces as "getwd: no such file or directory" during a build.
exec 9>/var/lock/expensehub-deploy.lock
if ! flock -n 9; then echo "[bootstrap] another deploy holds the lock"; exit 1; fi

AWS_REGION="${AWS_REGION:?AWS_REGION is required}"
APP_IMAGE="${APP_IMAGE:?APP_IMAGE is required}"
MIGRATOR_IMAGE="${MIGRATOR_IMAGE:?MIGRATOR_IMAGE is required}"
ENV_PARAMETER="${ENV_PARAMETER:-/expensehub/app.env}"
APP_PORT="${APP_PORT:-80}"
CONTAINER_PORT="${CONTAINER_PORT:-3000}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"

log() { printf '[bootstrap] %s\n' "$*"; }

# 1. Docker and the SSM agent are installed by the instance user-data; wait for
#    them rather than assuming the boot script has finished.
for attempt in $(seq 1 30); do
  if command -v docker >/dev/null 2>&1 && systemctl is-active --quiet docker; then
    break
  fi
  log "waiting for docker (attempt ${attempt}/30)"
  sleep 10
done
# user-data is best-effort: if it never finished (cloud-init failure, apt
# transient error), the deploy still has to converge. Install what we need here
# rather than failing on a host that merely booted slowly.
if ! command -v docker >/dev/null 2>&1; then
  log "docker missing, installing"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y || { sleep 10; apt-get update -y; }
  # `awscli` has no installation candidate on Ubuntu 24.04 arm64, so the v2
  # bundle is installed from AWS directly. This is why user-data failed: one
  # missing package aborted the whole apt transaction, docker included.
  apt-get install -y docker.io git curl unzip ca-certificates
  if ! command -v aws >/dev/null 2>&1; then
    curl -fsSL -o /tmp/awscliv2.zip https://awscli.amazonaws.com/awscli-exe-linux-aarch64.zip
    unzip -q -o /tmp/awscliv2.zip -d /tmp
    /tmp/aws/install --update
  fi
  systemctl enable --now docker
fi
command -v docker >/dev/null 2>&1 || { log "docker install failed"; exit 1; }

# 1b. Swap: the host has 1-2 GiB, and a container restart during a memory spike
#     is indistinguishable from a crash. The Ansible playbook does the same, so
#     both deploy paths leave the host in the same state.
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  log "created 2 GB swap"
fi

# 2. Runtime environment: one SecureString parameter, never a file in git and
#    never an argument on a command line (arguments land in CloudTrail).
install -d -m 0700 /opt/expensehub
aws ssm get-parameter \
  --region "$AWS_REGION" \
  --name "$ENV_PARAMETER" \
  --with-decryption \
  --query Parameter.Value \
  --output text > /opt/expensehub/app.env
chmod 0600 /opt/expensehub/app.env
log "wrote /opt/expensehub/app.env from $ENV_PARAMETER"

# 3. Registry login uses the instance role; the token is only good for 12h, so
#    it is fetched every deploy instead of being cached.
REGISTRY="${APP_IMAGE%%/*}"
aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "$REGISTRY" >/dev/null
log "logged in to $REGISTRY"

# 3b. Optional: build on the host instead of pulling. Graviton is the native
#     architecture here, so this avoids QEMU and a slow laptop upload. The image
#     is still pushed to ECR so the registry stays the source of truth.
if [ -n "${SOURCE_URL:-}" ] || [ -n "${REPO_URL:-}" ]; then
  command -v git >/dev/null 2>&1 || {
    apt-get update -y >/dev/null && apt-get install -y git >/dev/null
  }
  rm -rf /opt/expensehub/src
  mkdir -p /opt/expensehub/src
  if [ -n "${SOURCE_URL:-}" ]; then
    # A tarball in S3 lets us deploy a working tree that has not been pushed to
    # GitHub yet. It sits under the receipts/ prefix the instance role can read.
    aws s3 cp "$SOURCE_URL" /tmp/source.tgz --region "$AWS_REGION" >/dev/null
    tar xzf /tmp/source.tgz -C /opt/expensehub/src
  else
    git clone --depth 1 "$REPO_URL" /opt/expensehub/src >/dev/null
  fi
  cd /opt/expensehub/src
  # shellcheck disable=SC1091
  set -a; . /opt/expensehub/app.env; set +a
  log "building images on the host (arm64 native)"
  # BuildKit is faster, but this host has no buildx plugin: enabling it makes
  # every build fail with "buildx component is missing". Use it only when present.
  if docker buildx version >/dev/null 2>&1; then export DOCKER_BUILDKIT=1; fi
  docker build --target migrator -t "$MIGRATOR_IMAGE" . >/dev/null
  docker build --target runner \
    --build-arg "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY}" \
    -t "$APP_IMAGE" . >/dev/null
  docker push "$MIGRATOR_IMAGE" >/dev/null
  docker push "$APP_IMAGE" >/dev/null
  cd /
  log "built and pushed both images"
else
  docker pull "$MIGRATOR_IMAGE" >/dev/null
fi

# 4. Migrate before serving: a container that starts against an old schema is
#    how a deploy turns into an outage.
log "running migrations"
docker run --rm --env-file /opt/expensehub/app.env "$MIGRATOR_IMAGE"

# 5. Replace the app container. `--restart unless-stopped` plus a named volume
#    is deliberately absent: the image is immutable and state lives in RDS and S3.
if [ -z "${REPO_URL:-}" ]; then docker pull "$APP_IMAGE" >/dev/null; fi
docker rm -f expensehub >/dev/null 2>&1 || true
docker run -d \
  --name expensehub \
  --restart unless-stopped \
  -p "${APP_PORT}:${CONTAINER_PORT}" \
  --env-file /opt/expensehub/app.env \
  --log-driver awslogs \
  --log-opt awslogs-group=/expensehub/app \
  --log-opt awslogs-region="$AWS_REGION" \
  --log-opt awslogs-stream-prefix=app \
  "$APP_IMAGE" >/dev/null
log "started expensehub on :${APP_PORT}"

# 6. Wait for the database-backed health endpoint, not the homepage: a 200 from
#    `/` only proves that React rendered.
deadline=$((SECONDS + HEALTH_TIMEOUT))
while [ "$SECONDS" -lt "$deadline" ]; do
  status=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${APP_PORT}/api/health" || true)
  if [ "$status" = "200" ]; then
    log "health OK"
    curl -s "http://127.0.0.1:${APP_PORT}/api/health" || true
    exit 0
  fi
  sleep 5
done

log "health check failed; last 40 log lines:"
docker logs --tail 40 expensehub || true
exit 1
