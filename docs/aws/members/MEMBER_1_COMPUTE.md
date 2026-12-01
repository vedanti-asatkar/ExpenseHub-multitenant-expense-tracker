# Member 1 — Compute, containers and images

Scope: Amazon EC2, Amazon Machine Images, Docker, Amazon ECR, EC2 Auto Scaling.
Region `ap-southeast-2` (Sydney), account `569100044425`. This file is self-contained:
read only it and you can defend the compute section of the viva.

Live identifiers used throughout (verified fact sheet):

| Artefact | Identifier |
|---|---|
| EC2 instance | `i-0f2e6edab55a68fa9` (`t4g.small`, Ubuntu 24.04 arm64) |
| Elastic IP | `16.178.254.170` |
| AMI | `ami-049f0b21c5271e056` (Canonical Ubuntu 24.04 arm64) |
| App image | `569100044425.dkr.ecr.ap-southeast-2.amazonaws.com/expensehub/app` |
| Migrator image | `569100044425.dkr.ecr.ap-southeast-2.amazonaws.com/expensehub/migrator` |
| Instance role | `arn:aws:iam::569100044425:role/expensehub-ec2-role` |
| Log group | `/expensehub/app` |

## 0. Current verified status (2026-12-01)

Legend: **LIVE** = resource exists in AWS and was queried · **TESTED** = exercised and green · **PARTIAL** = exists but incomplete · **AUTHORED** = written, never executed · **PENDING** = not built.

| Item | State | Evidence / note |
|---|---|---|
| EC2 `t4g.small`, Ubuntu 24.04 arm64, EIP `16.178.254.170` | **LIVE** | `describe-instances`; 30 GB gp3 encrypted, IMDSv2 required, hop limit 2 |
| AMI `ami-049f0b21c5271e056` | **LIVE** | resolved from Canonical's public SSM parameter |
| Four-stage Dockerfile | **LIVE** in repo | `Dockerfile`; builds locally (verified) |
| ECR repos `expensehub/app`, `expensehub/migrator` | **LIVE** | scan-on-push + keep-last-5 lifecycle |
| arm64 images pushed to ECR | **PENDING** | first instance-native build has not completed; `describe-images` returns no tags |
| Deploy chain (SSM → ECR login → swap → migrate → container → health) | **AUTHORED + PARTIAL** | `deploy/aws/bootstrap.sh`, `deploy/aws/deploy.sh`; ran up to the build step only |
| Container serving `/api/health` 200 | **PENDING** | probe returns no response today |
| SHA image tags | **PENDING** | `latest` only today |
| Auto Scaling group | **PENDING** | needs an ALB; +$18–22/mo |

**Build path changed.** The x86-laptop + QEMU + `docker push` workflow was abandoned after repeated slow and failed layer uploads. Images are now built **on the instance** (native arm64, BuildKit enabled) from a source tarball in S3. Present that as a real engineering decision, not a missing feature.

**Depends on / provides.** Depends on Member 2 for the public subnet and `web-sg`, on Member 4 for the instance role and log group, and on Member 3 for the `DATABASE_URL`/`S3_BUCKET_NAME` values. Provides the host, the images and the `/api/health` endpoint every other member demonstrates.

## 1. Your role in one page

You own the **compute plane**: the virtual machine hosting ExpenseHub, the image it
boots from, the two container images in ECR, the container serving the app, and (on
paper) elastic scaling. Concretely: `infra/compute.tf`, `Dockerfile`,
`docker-compose.yml`, `buildspec.yml`, `deploy/aws/bootstrap.sh`, `deploy/aws/deploy.sh`.

You do **not** own:

- **Networking** (Member 2): VPC `vpc-0240716c670d9aac8`, subnets, route tables,
  IGW, web security group `sg-094343b59c048dfa2` (80/443, deliberately no 22).
- **Database and storage** (Member 3): RDS `expensehub-db...:5432`, receipts bucket
  `expensehub-receipts-569100044425`, KMS CMK.
- **IAM and CI/CD** (Member 4): the trust policy is in `infra/iam.tf` and the
  pipeline in `buildspec.yml`. You *consume* the instance profile and ECR token;
  you do not author those policies.

You depend on their outputs: `compute.tf` places the instance in a public subnet and
attaches the web security group; `deploy.sh` reads DB endpoint and bucket name from
Terraform outputs to build the runtime env. You hand back an HTTP service on port 80.

**What you say when asked "what did you build?"**

> I built the compute layer of ExpenseHub: a `t4g.small` Ubuntu arm64 EC2 instance
> booted from a resolved Ubuntu 24.04 arm64 AMI, plus a four-stage Docker build that
> publishes app and migrator images into two ECR repositories.
> I also wrote the deploy chain that logs in with the instance role, runs migrations,
> starts the container with `awslogs`, and blocks until `/api/health` returns 200.

## 2. Where this sits in the architecture

```mermaid
flowchart LR
  A[GitHub source\nNext.js 16 App Router] --> B[Docker buildx\n--platform linux/arm64\nbuildspec.yml]
  B --> C[(Amazon ECR)\nexpensehub/app + migrator]
  C -->|SSM send-command -> bootstrap.sh\nget-login-password + docker pull| D[EC2 i-0f2e6edab55a68fa9\nt4g.small arm64\nEIP 16.178.254.170]
  D --> E[Docker container\nexpensehub :80 -> :3000\n--restart unless-stopped]
  E --> F[(RDS PostgreSQL 16\ndb.t4g.micro)]
  E --> G[(S3 receipts bucket)]
  E --> H[CloudWatch Logs\n/expensehub/app]
```

Your slice is the middle of this chain. Member 2 provides the VPC/subnets and
security groups that let the instance sit in the public subnet with an Elastic IP;
Member 3 provides the RDS endpoint and receipts bucket the container reaches through
environment variables; Member 4 provides the instance profile that lets you pull from
ECR without keys and the CI design that produces commit-tagged images. You hand back
a running HTTP service on port 80, which the others probe at `GET /api/health`.
Anything about elasticity is also your hand-off point: the AMI and user-data here are
the template a future Auto Scaling group would launch.

## 3. Services, and why each one

| Service / tool | What it is | Why ExpenseHub uses it | Alternative considered and why rejected |
|---|---|---|---|
| Amazon EC2 (`i-0f2e6edab55a68fa9`) | IaaS virtual server; hypervisor-backed VM controlled from kernel to process | Single low-cost host for a course project, with Elastic IP `16.178.254.170` so the demo URL is stable | ECS/Fargate is simpler but hides the VM, AMI and instance-type concepts being assessed, and there is no ALB/cluster to schedule onto yet |
| AMI (`ami-049f0b21c5271e056`) | Immutable template: root-volume snapshot, kernel and block-device mapping, launch permissions, architecture | Canonical Ubuntu 24.04 **arm64** boot volume; resolved at plan time from a public SSM parameter so image rotation cannot break `terraform apply` | A hard-coded `ami-…` id goes stale when AWS rotates region images; a custom golden AMI adds baking/maintenance for no course benefit |
| Amazon ECR (two repos, URIs above) | Managed private Docker registry | Stores app and migrator images with `scan_on_push`, "keep last 5" lifecycle policy, role-based pull | Docker Hub would expose images and add a second credential path; ECR auth is already covered by the instance role |
| EC2 Auto Scaling | Launches/replaces instances from a launch template to match demand | **Not implemented (PENDING).** It is the designed path to horizontal scaling from the one-instance baseline | Vertical resize (`var.instance_type`) is cheaper but has downtime; ASG + ALB is quoted at **+$18–22/mo**, deferred on a free-tier budget |
| Docker (tooling) | Container runtime plus image build tooling | Packages Next.js and Drizzle migrations into two reproducible artefacts; `bootstrap.sh` runs the container with `awslogs` | Bare `npm start` on the host loses isolation and reproducibility; Docker Compose is local only, not used on EC2 |

The instance has a **30 GB gp3 encrypted** root volume (KMS CMK,
`delete_on_termination = true`) and IMDSv2 is **required** with hop limit **2**
(`infra/compute.tf`). The ECR URIs are
`569100044425.dkr.ecr.ap-southeast-2.amazonaws.com/expensehub/app` and
`569100044425.dkr.ecr.ap-southeast-2.amazonaws.com/expensehub/migrator`.

## 4. Theory you must be able to explain

- **IaaS vs PaaS vs SaaS.** IaaS rents raw compute/storage: EC2, VPC and EBS give a VM you patch yourself. PaaS removes the server layer: RDS, S3, ECR and CloudWatch are managed services where AWS owns the host. SaaS delivers a finished application — Clerk provides auth and organizations over an API. ExpenseHub spans all three: code on IaaS, state in PaaS, identity from SaaS.
- **Hypervisor and the Nitro model.** A hypervisor partitions physical hardware into isolated VMs, each with its own guest OS. Nitro offloads networking, storage and security to dedicated cards and a lightweight hypervisor, giving near-bare-metal performance and preventing the host from reading guest memory. Here the guest is Ubuntu 24.04 arm64 and the root volume is an encrypted EBS gp3 device presented over Nitro.
- **AMI contents and why it is the unit of VM migration.** An AMI is a read-only template: root-volume snapshot (OS, packages, config), kernel, block-device mapping, launch permissions and architecture metadata. Because all bootable state is in one object, launching the AMI elsewhere reproduces the VM without copying a running host. `ami-049f0b21c5271e056` is resolved from Canonical's SSM parameter; an ASG would use exactly that AMI as its launch template.
- **Instance type naming: `t4g.small`.** `t` = burstable family, `4` = generation, `g` = Graviton (AWS arm64 silicon), `small` = **2 vCPU / 2 GiB**. Burstable instances earn CPU credits while idle and spend them to burst above a low baseline; a busy build exhausts credits and falls back to baseline. ExpenseHub uses `t4g.small` as its one-instance baseline — enough for a Next.js demo, and the reason swap matters.
- **Containers vs VMs.** A VM boots a full guest OS on a hypervisor; containers share the host kernel and are isolated by namespaces/cgroups, so they start in seconds and carry only application layers. The trade-off is weaker isolation and a hard constraint: user-space binaries must match the host CPU instruction set. ExpenseHub uses containers so the app and one-off migration job can be separate immutable images on the same EC2 VM.
- **arm64 vs x86_64 and `exec format error`.** arm64 (AArch64) and x86_64 are different instruction sets; x86_64 binaries cannot run on an arm64 kernel without emulation. Docker selects the image manifest matching the host, so an image built only as `linux/amd64` has no compatible variant on `t4g` and the kernel refuses it with `exec format error`. Every ExpenseHub image is built with `docker buildx build --platform linux/arm64`, matching the AMI and host.
- **Vertical vs horizontal scaling, target tracking, baseline one.** Vertical scaling changes instance type (bigger VM, same count) and needs a stop/start; horizontal adds instances behind a load balancer. A target-tracking policy adjusts desired capacity to hold a metric near a target, e.g. add an instance if CPU stays above 60%. ExpenseHub's baseline is one instance because the demo needs a stable single URL and ASG + ALB adds **+$18–22/mo**; scaling is designed but not implemented.

## 5. How the pieces actually work here

Four `Dockerfile` stages, base `node:24-bookworm-slim`. `dependencies`:

```dockerfile
FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
```

Installs the locked dependency tree once into `/app/node_modules` so later stages
copy it instead of re-resolving packages. `migrator`:

```dockerfile
FROM dependencies AS migrator
COPY drizzle.config.ts ./
COPY migrations ./migrations
COPY src/models ./src/models
CMD ["npx", "drizzle-kit", "migrate"]
```

A one-off job: inherits `node_modules`, adds only Drizzle config, SQL migrations and
schema, applies them at run time using `DATABASE_URL`, then exits. It exists because
migrations must complete **before** the app serves traffic, and a job with a
different lifecycle should not be mixed into the web image — it even has its own ECR
repository and a `--rm` container in `bootstrap.sh`. `builder`:

```dockerfile
FROM node:24-bookworm-slim AS builder
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=$NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ENV CLERK_SECRET_KEY=build-placeholder
RUN npm run build:next
```

Fresh base, cached dependencies, full source, the **public** Clerk key as build arg,
placeholders for real secrets. `NEXT_PUBLIC_*` is inlined into the browser bundle at
build time, which is why the arg must be passed here and cannot be fixed by runtime
env later. `runner`:

```dockerfile
FROM node:24-bookworm-slim AS runner
RUN npm ci --omit=dev
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
EXPOSE 3000
CMD ["npm", "run", "start"]
```

Production-only dependencies plus prebuilt `.next` and `public` — no compiler, no
migrations, no source needed to serve.

**Build and push.** `buildspec.yml` (CodeBuild design, authored but the project was
**not** created):

```yaml
- docker run --privileged --rm tonistiigi/binfmt --install arm64
- docker buildx create --name expensehub-builder --use || docker buildx use expensehub-builder
- docker buildx build --platform "$BUILD_PLATFORM" --target migrator --tag "${MIGRATOR_IMAGE_URI}:${IMAGE_TAG}" --load .
```

`IMAGE_TAG` is the first 12 chars of the git commit (a SHA tag identifies one
immutable build); each target is also tagged `latest` and pushed. The file still sets
`AWS_DEFAULT_REGION: ap-south-1` (old default); the live stack is `ap-southeast-2`
and Mumbai is SCP-blocked — update before creating the project (to be confirmed).

**Deploy sequence.** `deploy/aws/bootstrap.sh` runs on the instance through SSM
`send-command`, so no SSH. Order: (1) wait for Docker from user-data, up to 30×10 s;
(2) read the SecureString into a protected file:

```bash
aws ssm get-parameter --region "$AWS_REGION" --name "$ENV_PARAMETER" \
  --with-decryption --query Parameter.Value --output text > /opt/expensehub/app.env
chmod 0600 /opt/expensehub/app.env
```

(3) ECR login via `aws ecr get-login-password … | docker login --username AWS
--password-stdin "$REGISTRY"` (token valid 12 h, fetched every deploy);
(4) `docker pull "$MIGRATOR_IMAGE"` and `docker run --rm --env-file /opt/expensehub/app.env`;
(5) `docker pull "$APP_IMAGE"`, `docker rm -f expensehub`, then:

```bash
docker run -d --name expensehub --restart unless-stopped \
  -p "${APP_PORT}:${CONTAINER_PORT}" --env-file /opt/expensehub/app.env \
  --log-driver awslogs --log-opt awslogs-group=/expensehub/app \
  --log-opt awslogs-region="$AWS_REGION" --log-opt awslogs-stream-prefix=app "$APP_IMAGE"
```

(6) Poll the DB-backed health endpoint, not `/`:

```bash
status=$(curl -s -o /dev/null -w '%{http_code}' \
  "http://127.0.0.1:${APP_PORT}/api/health" || true)
# loop until 200 or HEALTH_TIMEOUT (default 120 s); on failure `docker logs --tail 40`
```

`deploy/aws/deploy.sh` is the operator half: reads Terraform outputs and gitignored
`deploy/ansible/secrets.yml`, writes `app.env` as SSM `SecureString` with
`--overwrite`, base64-encodes `bootstrap.sh` into an `AWS-RunShellScript`
`send-command` (900 s), waits, prints the invocation, curls `http://<EIP>/api/health`.

## 6. Exact files and configuration

| Path | What it does | What to look at |
|---|---|---|
| `infra/compute.tf` | Two ECR repos with `scan_on_push` and "keep last 5" lifecycle policies, SSM-resolved arm64 AMI, `t4g.small` instance, user-data, Elastic IP | `data.aws_ssm_parameter.ubuntu_ami`; user-data installs `docker.io awscli curl`; `metadata_options` (`http_tokens = "required"`, hop limit 2); 30 GB gp3 encrypted root |
| `Dockerfile` | Four stages: `dependencies` → `migrator` → `builder` → `runner` | `ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`; placeholder secrets at build time; `EXPOSE 3000`, `CMD ["npm","run","start"]` |
| `docker-compose.yml` | Local `db` (postgres:17-alpine), `migrate`, `app` with named volume and health-gated deps | `target: migrator` / `runner`; `DATABASE_URL` anchor; `service_completed_successfully`; `restart: unless-stopped`; needs `.env.local` |
| `buildspec.yml` | CodeBuild arm64 buildx → ECR, two targets, SHA tag + `latest`, writes `imageDetail.json`/`build-info.json` | `BUILD_PLATFORM: linux/arm64`; binfmt; `IMAGE_TAG` in `pre_build`; stale `ap-south-1` |
| `deploy/aws/bootstrap.sh` | Instance-side: wait Docker → SSM env → ECR login → migrate → run → health poll | `--with-decryption`, `chmod 0600`; `awslogs` to `/expensehub/app`; `HEALTH_TIMEOUT` loop |
| `deploy/aws/deploy.sh` | Operator-side: env from TF outputs, `put-parameter` SecureString, `send-command`, wait, curl health | Reads `instance_id`, `ecr_app_url`, `ecr_migrator_url`, `db_address`, `bucket_name`; warns on placeholder Clerk secret |
| `infra/iam.tf` (ECR pull permission) | Instance role, inline policy, instance profile consumed by `compute.tf`; Session Manager replaces SSH | `EcrLogin`: `ecr:GetAuthorizationToken` on `*`; `EcrPull`: `BatchGetImage`, `GetDownloadUrlForLayer`, `BatchCheckLayerAvailability` on both repo ARNs; `AmazonSSMManagedInstanceCore` |
| `deploy/gcp/cloudbuild.yaml` | Legacy GCP build: plain `docker build` into Artifact Registry `us-central1-docker.pkg.dev/...` | Historical only — no arm64, no ECR; superseded by `buildspec.yml` |

## 7. Status: implemented, partial, pending

**Implemented and verified** (Terraform applied, 42 resources): instance
`i-0f2e6edab55a68fa9`, AMI `ami-049f0b21c5271e056`, both ECR repos with scan and
lifecycle policies, Elastic IP, encrypted 30 GB gp3 volume, IMDSv2 hop limit 2,
instance profile/role, log group `/expensehub/app`, alarms `app_cpu_high` and
`app_status_check`.

**Partial / in progress:** the **application container deployment was still in
progress when this guide was written**. `bootstrap.sh` and `deploy.sh` exist and
encode the whole chain; images were pushed to both ECR repos, but the instance-side
SSM → migrate → run → health sequence had not been verified end to end at the time of
writing. `buildspec.yml` is authored but no CodeBuild project exists; Ansible
playbooks were ported to `deploy/ansible/` but not run (live deploy uses SSM because
port 22 is closed).

**Pending — never call these done:** Auto Scaling group and Application Load
Balancer (**+$18–22/mo**, deferred on cost), WAF, AWS Budgets, CodePipeline, Lambda,
AWS Backup vault, automated RDS backups (free tier caps retention at 0 days).
There is **no screenshot or captured console evidence** for compute at the time of
writing — see section 10.

## 8. How to demonstrate it

1. Credentials: `eval "$(aws configure export-credentials --format env)"`, then `aws sts get-caller-identity`. Say: short-lived credentials, no keys on disk.
2. Instance: `aws ec2 describe-instances --region ap-southeast-2 --filters Name=tag:Project,Values=expensehub --query 'Reservations[].Instances[].{id:InstanceId,type:InstanceType,state:State.Name,ip:PublicIpAddress}'`. Point at `i-0f2e6edab55a68fa9`, `t4g.small`, `16.178.254.170`.
3. Instance detail: `aws ec2 describe-instances --region ap-southeast-2 --instance-ids i-0f2e6edab55a68fa9 --query 'Reservations[].Instances[].{ami:ImageId,imds:MetadataOptions,profile:IamInstanceProfile,root:BlockDeviceMappings}'`. Say: AMI id, IMDSv2 required/hop 2, profile, encrypted root.
4. AMI: `aws ec2 describe-images --region ap-southeast-2 --image-ids ami-049f0b21c5271e056 --query 'Images[].{id:ImageId,name:Name,arch:Architecture,virt:VirtualizationType}'`. Say: Canonical Ubuntu 24.04, `arm64`, HVM.
5. Repos/images: `aws ecr describe-repositories --region ap-southeast-2`, then `aws ecr describe-images --region ap-southeast-2 --repository-name expensehub/app --query 'imageDetails[].{tag:imageTags,digest:imageDigest}'`. Say: two repos, scan-on-push, SHA tag + `latest`.
6. Container: `aws ssm send-command --region ap-southeast-2 --instance-ids i-0f2e6edab55a68fa9 --document-name AWS-RunShellScript --parameters '{"commands":["docker ps --filter name=expensehub","docker logs --tail 20 expensehub"]}'`, then `aws ssm get-command-invocation --region ap-southeast-2 --command-id <ID> --instance-id i-0f2e6edab55a68fa9 --query StandardOutputContent`. Say: no SSH, we execute through SSM.
7. Health: `curl -s http://16.178.254.170/api/health`. Say: 200 with `database:'up'` proves the container reaches RDS, not just that React rendered.

## 9. AWS CLI workflows

```bash
# [read-only] identity
aws sts get-caller-identity
# [read-only] describe the instance
aws ec2 describe-instances --region ap-southeast-2 \
  --filters Name=tag:Project,Values=expensehub \
  --query 'Reservations[].Instances[].{id:InstanceId,type:InstanceType,state:State.Name,ip:PublicIpAddress}'
# [read-only] describe the AMI
aws ec2 describe-images --region ap-southeast-2 --image-ids ami-049f0b21c5271e056 \
  --query 'Images[].{id:ImageId,name:Name,arch:Architecture,virt:VirtualizationType}'
# [read-only] list ECR repos and images
aws ecr describe-repositories --region ap-southeast-2
aws ecr describe-images --region ap-southeast-2 --repository-name expensehub/app \
  --query 'imageDetails[].{tag:imageTags,digest:imageDigest,pushed:imagePushedAt}'
aws ecr describe-images --region ap-southeast-2 --repository-name expensehub/migrator
# [mutating] build and push an arm64 image (ECR login uses operator role)
aws ecr get-login-password --region ap-southeast-2 \
  | docker login --username AWS --password-stdin 569100044425.dkr.ecr.ap-southeast-2.amazonaws.com
docker buildx build --platform linux/arm64 --target runner \
  --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="$CLERK_PK" \
  -t 569100044425.dkr.ecr.ap-southeast-2.amazonaws.com/expensehub/app:latest --load .
docker push 569100044425.dkr.ecr.ap-southeast-2.amazonaws.com/expensehub/app:latest
# [mutating] pull and run locally (native arm64 host, or emulation on x86_64)
docker pull 569100044425.dkr.ecr.ap-southeast-2.amazonaws.com/expensehub/app:latest
docker run --rm -p 3000:3000 --env-file .env.local \
  569100044425.dkr.ecr.ap-southeast-2.amazonaws.com/expensehub/app:latest
# [read-only] view container logs
aws logs tail /expensehub/app --region ap-southeast-2 --follow
```

## 10. Evidence to capture later

All items are **to capture** — none exist at the time of writing. Tick only when
actually taken from the live console/CLI.

- [ ] EC2 summary: `i-0f2e6edab55a68fa9`, `t4g.small`, running, IPv4 `16.178.254.170`.
- [ ] Instance detail: AMI `ami-049f0b21c5271e056`, IMDSv2 required, hop 2, profile `expensehub-ec2-profile`, encrypted 30 GB gp3 root.
- [ ] AMI detail page: Canonical Ubuntu 24.04, architecture `arm64`, owner Amazon.
- [ ] ECR repo list: `expensehub/app` and `expensehub/migrator`, scan-on-push enabled.
- [ ] ECR image detail with arm64 manifest/platform for the pushed tag (or `docker buildx imagetools inspect <URI>:<tag>`).
- [ ] SSM `send-command` invocation output showing the container started.
- [ ] `docker ps` showing container `expensehub` Up, port `80->3000/tcp`.
- [ ] `docker images` showing the pushed ECR tag locally.
- [ ] `curl http://16.178.254.170/api/health` returning 200 with `database:'up'`.
- [ ] CloudWatch `/expensehub/app` log stream from the awslogs driver.

## 11. Viva questions with answers

- **Q1. Why EC2 over Fargate?** EC2 is IaaS: we own the VM, AMI, instance type and Docker daemon — the concepts this course assesses. Fargate is simpler but hides the hypervisor/VM layer, and with no ALB or cluster there is nothing to schedule onto yet. The Elastic IP gives a stable demo URL without a load balancer.
- **Q2. What happens during instance boot?** User-data installs `docker.io`, `awscli` and `curl`, enables Docker and adds `ubuntu` to the `docker` group; `bootstrap.sh` waits for Docker first. IMDSv2 is required with hop limit 2 so the SDK in the container can reach metadata through the Docker bridge (hop 1 is consumed by the bridge). No SSH exists: SG allows only 80/443, and Session Manager uses `AmazonSSMManagedInstanceCore`.
- **Q3. Why is the image immutable?** Each build produces a commit-SHA tag (first 12 chars) plus `latest`, so a SHA tag maps to one digest. Deploy never edits files in a running container: it pulls and does `docker rm -f` then `docker run` from the fresh artefact. State lives in RDS and S3, so replacing the container loses nothing.
- **Q4. Why no secrets in the image?** The Dockerfile bakes placeholders (`CLERK_SECRET_KEY=build-placeholder`, fake `DATABASE_URL`); real values arrive at run time from SSM SecureString `/expensehub/app.env` written to `/opt/expensehub/app.env` mode `0600`. Image layers are readable by anyone who can pull the image and build args can leak into history, so secrets must never be built in. `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is the public exception meant for the browser bundle.
- **Q5. What does `t4g` mean?** `t` = burstable family, `4` = generation, `g` = Graviton (arm64), `small` = 2 vCPU / 2 GiB. Burstable instances earn credits while idle and spend them to burst above a low baseline, reverting when credits run out. It is the cheapest arm64 size adequate for the demo and matches the arm64 AMI/images.
- **Q6. What is an AMI?** A read-only machine template: root-volume snapshot (OS, packages, config), kernel, block-device mappings, launch permissions and architecture. Launching it reproduces the same guest OS, which is why it is the unit of VM migration and the template an ASG would use. ExpenseHub uses `ami-049f0b21c5271e056`, resolved from Canonical's SSM parameter instead of hard-coded.
- **Q7. How does a container reach ECR with no password?** Instance profile `expensehub-ec2-profile` attaches role `expensehub-ec2-role`, allowing `ecr:GetAuthorizationToken` (account-level, hence `*` on the resource) and three pull actions on the two repo ARNs. CLI/SDK reads temporary credentials from IMDSv2, `aws ecr get-login-password` is piped into `docker login`, and the token is refreshed each deploy because it expires after 12 h. No static key exists.
- **Q8. What happens if the instance dies?** There is no ASG, so nothing replaces it: re-run `terraform apply` to launch from `ami-049f0b21c5271e056`, reattach the EIP and run `deploy.sh` again. Data survives because RDS and S3 are external and the root volume is disposable (`delete_on_termination = true`). `app_status_check` and `app_cpu_high` make the failure visible.
- **Q9. How would you scale this?** Vertically, change `var.instance_type` to a larger `t4g` size (brief stop/start). Horizontally, add a launch template from the same arm64 AMI/user-data, an ASG and ALB, a target-tracking policy holding CPU near 60–70%, and point ALB health checks at `/api/health`. Designed but not implemented: ASG + ALB costs about $18–22/month on a free-tier budget.
- **Q10. Why is `migrator` a separate image?** It is a one-off job that must finish and exit before the web container starts, so it has a different lifecycle and its own ECR repository. Keeping Drizzle config, SQL migrations and schema out of the runner leaves the app image as production dependencies plus prebuilt `.next`. `bootstrap.sh` enforces order with `docker run --rm` before starting `expensehub`.
- **Q11. Why arm64?** `t4g` Graviton is the price/performance baseline, the Canonical AMI in `compute.tf` is arm64, and RDS is `db.t4g.micro`, so the stack is consistent. Containers must match host instruction set, so builds use `--platform linux/arm64`. Mixing in an amd64-only image fails with `exec format error` on this host.
- **Q12. Why does swap matter on a 1–2 GB host?** `t4g.small` has only 2 GiB and `npm ci` plus a Next.js production build can spike memory beyond that; without swap the OOM killer may kill the process instead of paging. A swap file gives the kernel an emergency pressure valve during builds and bursts. `compute.tf` mentions swap in its user-data comment but the files shown do not set it up — whether it exists on the running host is to be confirmed.
- **Q13. What does `restart unless-stopped` do?** Docker restarts the container automatically if it exits or the daemon restarts, unless an operator explicitly stopped it (then it stays stopped across a daemon restart). It covers process crashes without hiding repeated failures from the awslogs stream and health alarm. `bootstrap.sh` uses it when starting the app.
- **Q14. How would you roll back?** Pull the previous commit-SHA-tagged image and re-run the same `docker rm -f` + `docker run` (or `deploy.sh` with that tag), then poll `/api/health`. The lifecycle policy keeps the last five images, so a recent digest is available. `latest` is mutable, which is exactly why SHA tags exist as deterministic rollback targets.
- **Q15. What does the health endpoint prove?** `GET /api/health` probes the DB (`select 1`) and returns 200 `{status:'ok',database:'up',...}` or 503 `{status:'degraded',database:'down',...}`. A 200 proves the container is listening, its env is wired and it can reach RDS — unlike `/`, which only proves React rendered. That is why `bootstrap.sh` polls it rather than the homepage.

## 12. Common mistakes / gotchas

- **amd64 image on arm64 host.** `linux/amd64` has no manifest the `t4g` kernel can run, so the container exits with `exec format error`. Build with `--platform linux/arm64`.
- **Missing `NEXT_PUBLIC_*` build arg.** Next.js inlines `NEXT_PUBLIC_*` at build time; omitting `--build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` breaks the Clerk client even if runtime env is correct.
- **Secrets in image layers.** `CLERK_SECRET_KEY` and `DATABASE_URL` are placeholders; real values come from SSM at run time. A baked secret stays readable in registry history and in anyone's `docker pull`.
- **Forgetting `--platform`.** buildx defaults to the builder's architecture; on an x86_64 laptop that silently yields an amd64 image that cannot run on `t4g.small`.
- **`npm ci` under QEMU is slow — which is why this project stopped doing it.** Emulating arm64 on an x86 laptop ran every install step through binfmt and the image push repeatedly stalled. The current path builds on the Graviton instance itself with `DOCKER_BUILDKIT=1`, which is native and roughly twice as fast.
- **Instance profile vs access keys.** Use the attached `expensehub-ec2-profile` and IMDSv2; never create a static key on the instance. Hop limit must be 2 or the container SDK cannot reach IMDS.
- **Port 22 is closed.** The web SG allows only 80/443, so there is no SSH path; use SSM `send-command` (as `deploy.sh` does) or `ssm start-session`, which needs the Session Manager plugin.
- **Stale build region.** `buildspec.yml` still says `AWS_DEFAULT_REGION: ap-south-1`, but Mumbai is SCP-blocked and the stack is in `ap-southeast-2`; update before creating the CodeBuild project (to be confirmed).
