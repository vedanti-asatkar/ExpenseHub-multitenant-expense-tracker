#!/usr/bin/env bash
# Creates the four member identities (IAM users + groups + customer-managed
# policies) for the ExpenseHub course project.
#
# NOT RUN. Requires explicit approval before execution — see
# docs/aws/IAM_ACCESS_PLAN.md.
#
#   ./deploy/aws/iam/create-members.sh            # create
#   ./deploy/aws/iam/create-members.sh --dry-run  # print the exact commands
#   ./deploy/aws/iam/create-members.sh --delete   # remove users/groups/policies
#
# Security posture encoded here:
#   * no access keys are ever created — console access only, so every session
#     is MFA-gated by the require-mfa policy;
#   * no AdministratorAccess, no PassRole, no wildcard policies;
#   * every policy is scoped to this project's resources (see the JSON files);
#   * the existing instance role (expensehub-ec2-role) is never touched.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE="${1:-create}"
DRY_RUN="false"

members=(
  "expensehub-member1:expensehub-compute:member1-compute-policy.json"
  "expensehub-member2:expensehub-networking:member2-networking-policy.json"
  "expensehub-member3:expensehub-data:member3-data-policy.json"
  "expensehub-member4:expensehub-devops:member4-devops-policy.json"
)

run() {
  if [ "$DRY_RUN" = "true" ]; then
    printf '  %s\n' "$*"
  else
    "$@"
  fi
}

policy_arn() {
  # ARNs are stable and predictable; avoids a describe call per policy.
  echo "arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):policy/$1"
}

case "$MODE" in
  --dry-run) DRY_RUN="true" ;&
  create)
    echo "==> checking IAM permissions"
    if [ "$DRY_RUN" = "false" ]; then
      # Fails loudly if an SCP denies IAM user/group creation in this account.
      aws iam list-users --max-items 1 >/dev/null
    fi

    echo "==> creating customer-managed policies"
    for entry in "${members[@]}"; do
      IFS=':' read -r user group policy_file <<<"$entry"
      name="${policy_file%.json}"
      if aws iam get-policy --policy-arn "$(policy_arn "$name")" >/dev/null 2>&1; then
        echo "    $name exists, skipping"
      else
        run aws iam create-policy \
          --policy-name "$name" \
          --description "ExpenseHub ${group#expensehub-} scope (${user})" \
          --policy-document "file://$HERE/$policy_file" >/dev/null
      fi
    done
    if ! aws iam get-policy --policy-arn "$(policy_arn require-mfa-policy)" >/dev/null 2>&1; then
      run aws iam create-policy --policy-name require-mfa-policy \
        --description "Deny everything except MFA enrolment when the session is not MFA-backed" \
        --policy-document "file://$HERE/require-mfa-policy.json" >/dev/null
    fi

    echo "==> creating groups and attaching policies"
    for entry in "${members[@]}"; do
      IFS=':' read -r user group policy_file <<<"$entry"
      name="${policy_file%.json}"
      run aws iam create-group --group-name "$group" >/dev/null 2>&1 || true
      run aws iam attach-group-policy --group-name "$group" \
        --policy-arn "$(policy_arn "$name")"
      # MFA is a precondition for every action, not an optional extra.
      run aws iam attach-group-policy --group-name "$group" \
        --policy-arn "$(policy_arn require-mfa-policy)"
    done

    echo "==> creating users (console only, no access keys)"
    for entry in "${members[@]}"; do
      IFS=':' read -r user group policy_file <<<"$entry"
      if aws iam get-user --user-name "$user" >/dev/null 2>&1; then
        echo "    $user exists, skipping"
        continue
      fi
      run aws iam create-user --user-name "$user" --tags Key=Project,Value=expensehub Key=Role,Value="${group#expensehub-}" >/dev/null
      run aws iam add-user-to-group --user-name "$user" --group-name "$group"
      password="$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-20)Aa1!"
      run aws iam create-login-profile --user-name "$user" \
        --password "$password" --password-reset-required >/dev/null
      printf '    %s  initial password: %s  (shown once)\n' "$user" "$password"
    done

    cat <<'EOF'

Next steps (manual, per member):
  1. Sign in at https://569100044425.signin.aws.amazon.com/console
  2. Change the password, then enrol a virtual MFA device immediately.
  3. Enable the "Secure" flag on the account password policy:
       aws iam update-account-password-policy \
         --minimum-password-length 14 --require-symbols --require-numbers \
         --require-uppercase-characters --require-lowercase-characters \
         --allow-users-to-change-password --max-password-age 90 \
         --password-reuse-prevention 5
  4. Verify with: aws iam list-groups-for-user --user-name expensehub-member1
EOF
    ;;

  --delete)
    echo "==> deleting users, groups and policies"
    for entry in "${members[@]}"; do
      IFS=':' read -r user group policy_file <<<"$entry"
      name="${policy_file%.json}"
      aws iam remove-user-from-group --user-name "$user" --group-name "$group" 2>/dev/null || true
      aws iam delete-login-profile --user-name "$user" 2>/dev/null || true
      aws iam delete-user --user-name "$user" 2>/dev/null || true
      aws iam detach-group-policy --group-name "$group" --policy-arn "$(policy_arn "$name")" 2>/dev/null || true
      aws iam detach-group-policy --group-name "$group" --policy-arn "$(policy_arn require-mfa-policy)" 2>/dev/null || true
      aws iam delete-group --group-name "$group" 2>/dev/null || true
      aws iam delete-policy --policy-arn "$(policy_arn "$name")" 2>/dev/null || true
    done
    aws iam delete-policy --policy-arn "$(policy_arn require-mfa-policy)" 2>/dev/null || true
    ;;

  *)
    echo "usage: $0 [--dry-run|--delete]" >&2
    exit 2
    ;;
esac
