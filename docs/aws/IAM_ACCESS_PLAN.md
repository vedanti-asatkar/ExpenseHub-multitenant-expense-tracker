# IAM access plan for the four members

**Status: proposed — nothing has been created.** No IAM user, group, policy,
password or MFA device exists yet. This document is the approval artefact.
Terraform was not used for these identities on purpose: user passwords must never
reach Terraform state, and the account may be torn down at the end of the course.

## 1. Audit of the account (verified 2026-12-01)

| Check | Result | Consequence |
|---|---|---|
| IAM Identity Center instance | **none** (`sso-admin list-instances` returns `[]`) | The preferred approach is unavailable in this account; IAM users are the fallback |
| Existing IAM users | none | Clean slate, no naming collisions |
| Existing IAM groups | none | Groups will be new |
| Account password policy | **not set** (`NoSuchEntity`) | Must be set before creating logins |
| Root MFA | not enabled (`AccountMFAEnabled: 0`) | Must be fixed by the account owner, not by a policy |
| Existing app role | `expensehub-ec2-role` (instance profile `expensehub-ec2-profile`) | **Left untouched** by this plan |
| Access keys in the repo | `grep -r AKIA` → none | No static keys to revoke |
| AWS Organizations | account is a member; SCPs already deny some APIs (e.g. `ec2:CreateVpc` in `ap-south-1`) | SCP may also deny `iam:CreateUser`; the script checks first and fails loudly |

The EC2 admin path already works without keys (SSM), and the app itself uses the
instance role. Nothing in this plan changes either.

## 2. Decision

IAM Identity Center is not provisioned, and provisioning it is an
organization-level action that this account cannot perform on its own. Use
**four IAM users + four groups + five customer-managed policies**, scoped to the
ExpenseHub resources that already exist:

| Member | User | Group | Policy file |
|---|---|---|---|
| 1 — Compute | `expensehub-member1` | `expensehub-compute` | `deploy/aws/iam/member1-compute-policy.json` |
| 2 — Networking | `expensehub-member2` | `expensehub-networking` | `deploy/aws/iam/member2-networking-policy.json` |
| 3 — Data | `expensehub-member3` | `expensehub-data` | `deploy/aws/iam/member3-data-policy.json` |
| 4 — DevOps | `expensehub-member4` | `expensehub-devops` | `deploy/aws/iam/member4-devops-policy.json` |

Every group also gets `require-mfa-policy.json`, which denies **all** actions
except MFA enrolment, password change and `sts:GetSessionToken` when
`aws:MultiFactorAuthPresent` is false. Console access only: **no access keys are
created for any member** (`create-login-profile` + `--password-reset-required`).

## 3. Permission matrix

Scoped to `ap-southeast-2` / account `569100044425` / the live resource ids.

| Capability | M1 Compute | M2 Network | M3 Data | M4 DevOps |
|---|---|---|---|---|
| Describe EC2 instances / AMIs / volumes | yes | yes (network fields) | yes (volumes) | yes |
| Start / stop / reboot `i-0f2e6edab55a68fa9` | **yes** | no | no | no |
| Terminate instance | **denied** | denied | denied | denied |
| Describe VPC / subnets / routes / IGW / NACL | no | **yes** | no | no |
| Edit rules on `web-sg` + `rds-sg` | no | **yes** | no | no |
| Create / delete VPC or subnets | **denied** | denied | denied | denied |
| Describe ALB / WAF | no | **yes** | no | no |
| Describe RDS, subnet groups, parameters | no | no | **yes** | no |
| Create DB snapshot; restore to `expensehub-restore-*` | no | no | **yes** | no |
| Delete the primary database | denied | denied | **denied** | denied |
| Put/Get receipts under `receipts/*` | no | no | **yes** | no |
| Read bucket posture (BPA, SSE, policy) | no | no | **yes** | no |
| Use the CMK (via S3 only) | no | no | **yes** | no |
| Schedule key deletion | denied | denied | **denied** | denied |
| ECR pull + push to the two repos | **yes** | no | no | pull only (via role) |
| Describe Auto Scaling groups | **yes** | no | no | no |
| Read `/expensehub/app` logs, alarms, metrics | no | no | no | **yes** |
| View budgets | no | no | no | **yes** |
| Read/Start CodeBuild projects `expensehub-*` | no | no | no | **yes** |
| Read CodePipeline `expensehub-*` | no | no | no | **yes** |
| `iam:GetRole` / `GetRolePolicy` on the app role | no | no | no | **yes** |
| `iam:PassRole` | **denied** | denied | denied | **denied** |
| `ssm:StartSession` on the instance | no | no | no | **yes** |
| Read the SSM SecureString `app.env` | no | no | no | **denied** (holds the Clerk secret) |

Deliberate omissions, and why:

- **No `AdministratorAccess`, no `iam:*` write, no `organizations:*`** for anyone.
- **`iam:PassRole` denied for all four.** It is the single permission that turns
  a limited user into an escalation path (pass the app role to a new instance or
  service). Deployments are done by the existing operator identity.
- **`ssm:GetParameter` on `/expensehub/app.env` denied**, because that parameter
  holds `CLERK_SECRET_KEY`. Member 4 can see that the parameter exists, not its
  value.
- **No `ec2:RunInstances`** — creating instances is Terraform's job; members
  operate, they do not provision.
- **No S3 delete** for any member: lifecycle handles expiry, and a missing
  permission cannot be misused.

## 4. Risks accepted, and mitigations

| Risk | Mitigation |
|---|---|
| An SCP may deny `iam:CreateUser` / `iam:CreatePolicy` | The script runs `aws iam list-users` first and stops with a readable error; if denied, the fallback is a single shared read-only demo account plus the console tour, and this document records why |
| Root MFA is off and no password policy is set | Step 1 of the apply checklist fixes both, before any member logs in |
| A member edits a security group and locks the app out | M2's SG write scope is the two known groups; rollback is `terraform apply` restoring `network.tf`, and the app's SG rules are captured in §5 |
| An account is shared between members | Each member has a personal login; CloudTrail records the user name for every action. Turn on CloudTrail data events only if the report needs them |
| Free-tier plan adds cost through misuse | Members cannot create RDS instances, load balancers, or instances; the only billable actions available are snapshot creation (cents) and builds |
| Secrets leak through shell history | No member needs a secret; `app.env` is not readable; no access keys exist |

## 5. Apply checklist (requires explicit approval)

1. **Account hygiene (owner).** Enable root MFA, then set the password policy:
   `aws iam update-account-password-policy --minimum-password-length 14 --require-symbols --require-numbers --require-uppercase-characters --require-lowercase-characters --allow-users-to-change-password --max-password-age 90 --password-reuse-prevention 5`
2. **Dry run.** `./deploy/aws/iam/create-members.sh --dry-run` — prints every
   command, changes nothing.
3. **Create.** `./deploy/aws/iam/create-members.sh` — five policies, four groups,
   four users, one initial password each, printed once.
4. **Members enrol MFA** at `https://569100044425.signin.aws.amazon.com/console`
   before doing anything else; the MFA policy makes this self-enforcing.
5. **Verify**, per the commands in §6.
6. **Record** the four user names (never the passwords) in the report appendix.

## 6. Verification commands

```bash
# Groups and membership
aws iam list-groups --query 'Groups[].GroupName'
aws iam list-groups-for-user --user-name expensehub-member1

# Attached policies per group (expect the role policy + require-mfa)
aws iam list-attached-group-policies --group-name expensehub-compute

# No static credentials anywhere
aws iam list-access-keys --user-name expensehub-member1     # must be empty
aws iam list-mfa-devices --user-name expensehub-member1     # must show a device after enrolment

# Prove least privilege with the simulator
aws iam simulate-principal-policy \
  --policy-source-arn arn:aws:iam::569100044425:user/expensehub-member1 \
  --action-names ec2:TerminateInstances rds:DescribeDBInstances s3:GetObject
```

## 7. Rollback

`./deploy/aws/iam/create-members.sh --delete` removes the four users (login
profiles first), detaches and deletes the two policies per group, and deletes the
groups and the MFA policy. It never touches `expensehub-ec2-role`, the instance
profile, the bucket, the database or the Terraform state.

## 8. Files

| Path | Purpose |
|---|---|
| `deploy/aws/iam/member1-compute-policy.json` | EC2 read, start/stop own instance, ECR pull+push, ASG describe |
| `deploy/aws/iam/member2-networking-policy.json` | VPC/subnet/route/SG/NACL/ALB/WAF read, SG rule edits on the two project groups |
| `deploy/aws/iam/member3-data-policy.json` | RDS read + snapshot + restore-to-temp, S3 receipts read/write, bucket posture read, KMS use via S3, EBS read/snapshot |
| `deploy/aws/iam/member4-devops-policy.json` | Logs, metrics, alarms, budgets, CodeBuild/CodePipeline read+start, own-role inspection, SSM session |
| `deploy/aws/iam/require-mfa-policy.json` | Deny-all-without-MFA guardrail, attached to all four groups |
| `deploy/aws/iam/create-members.sh` | Idempotent create / dry-run / delete script |
| `docs/aws/members/MEMBER_*.md` | Per-member study guides that reference these policies |

**Awaiting approval before step 1 of §5 is executed.**
