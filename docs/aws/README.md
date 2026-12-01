# AWS migration — documentation index

ExpenseHub is a multi-tenant expense tracker currently deployed on Google Cloud
Platform and being migrated to AWS for a Cloud Computing course project. These
documents are the Phase 0 (audit and planning) deliverable set.

| Document | Answers |
|---|---|
| [REPOSITORY_AUDIT.md](./REPOSITORY_AUDIT.md) | What is actually in the repo at commit `9b77168`: inventory, dependency posture, feature status, security findings, test gaps, technical debt |
| [CURRENT_ARCHITECTURE.md](./CURRENT_ARCHITECTURE.md) | How the GCP system works today: layers, route map, request flows, tenancy model, schema, storage, config, build and failure modes |
| [AWS_SERVICE_MAPPING.md](./AWS_SERVICE_MAPPING.md) | Which AWS service replaces each GCP service, and exactly which files change |
| [AWS_MIGRATION_PLAN.md](./AWS_MIGRATION_PLAN.md) | Target design: network, compute, database, storage, IAM, build/release, migration order, risk register, cost model, decision log |
| [IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md) | Phase P0–P9 execution plan with checklists, acceptance criteria and course-unit mapping |
| [ROLES.md](./ROLES.md) | Four-member role split with live status per role |
| [PROJECT_EXPLAINER.md](./PROJECT_EXPLAINER.md) | The six explanations: application architecture, multi-tenancy, deployment sequence, security controls, cost (estimate + actual), reliability/RTO |
| [IAM_ACCESS_PLAN.md](./IAM_ACCESS_PLAN.md) | Proposed per-member IAM identities, least-privilege matrix, apply checklist (not executed) |
| [members/](./members/) | One standalone study guide per member: services, theory, files, demo steps, CLI, viva questions |

Background reading: [`../report.md`](../report.md) (project report),
[`../architecture.md`](../architecture.md) (GCP design, kept as the historical
record until cutover), [`../../AGENTS.md`](../../AGENTS.md) (repository commands
and invariants).

## Status

| Phase | State |
|---|---|
| P0 — audit and plan | complete (the five documents above) |
| P1 — local verification, isolation tests, app fixes | done: types, lint, unit tests green; tenant-isolation suite added; e2e deferred |
| P2 — network (Terraform) | authored, validating |
| P3–P9 | planned; see the roadmap |

Nothing has been provisioned on AWS. The migration runs under a standing
permission with three limits, documented in
[AWS_MIGRATION_PLAN.md §16](./AWS_MIGRATION_PLAN.md#16-execution-rules-and-safety-limits):
an `expensehub-*` namespace boundary, a written cost note for every billable
resource, and an announced pause before anything destructive.

## The one invariant

Tenant isolation is not allowed to regress. `organizationId`, `ownerId` and the
role come only from `getExpenseTenant()` (Clerk server session), every expense
query is scoped by `visibleExpenses()`, row-by-id operations filter on id **and**
organization id, and receipt references are prefix-checked before a URL is
signed. Any change that touches those four paths needs a test that fails when
the rule is broken.
