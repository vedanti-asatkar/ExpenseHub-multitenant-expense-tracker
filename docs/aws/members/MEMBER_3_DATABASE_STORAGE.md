# Member 3 — Data, storage and encryption

Scope: Amazon RDS for PostgreSQL, Amazon S3, Amazon EBS, AWS KMS, AWS Backup.
Region `ap-southeast-2` (Sydney), account `569100044425`. This file should be enough on its own to defend the data section of the viva.

| Artefact | Identifier |
|---|---|
| RDS instance / endpoint | `expensehub-db` · `expensehub-db.cxuqae8kuo01.ap-southeast-2.rds.amazonaws.com:5432` |
| RDS subnet group | `expensehub-db-subnets` (private subnets only) |
| Receipts bucket | `expensehub-receipts-569100044425` |
| KMS CMK | `arn:aws:kms:ap-southeast-2:569100044425:key/06ef375f-e67a-43fa-9495-079a709c09c3` |
| KMS alias | `alias/expensehub` |
| Root EBS volume | 30 GB gp3 on `i-0f2e6edab55a68fa9` |

---

## 0. Current verified status (2026-12-01)

Legend: **LIVE** · **TESTED** · **PARTIAL** · **PENDING**.

| Item | State | Evidence / note |
|---|---|---|
| RDS PostgreSQL 16, `db.t4g.micro`, 20 GB, private | **LIVE** | `PubliclyAccessible=false`, `StorageEncrypted=true`, `BackupRetentionPeriod=0` |
| Automated backups / PITR | **PENDING — impossible on this plan** | free-tier `FreeTierRestrictionError` caps retention at 0 |
| S3 receipts bucket | **LIVE** | BPA on, SSE-KMS, versioning, 90-day noncurrent expiry, TLS-only policy |
| KMS CMK (`alias/expensehub`) | **LIVE** | rotation on, 7-day deletion window; used by RDS, EBS and S3 |
| Encrypted EBS root (30 GB gp3) | **LIVE** | attached to the instance |
| Drizzle schema + 3 migrations | **TESTED** | migrations apply cleanly to PGlite in the suite |
| Tenant-scoped queries, 15-min presigned receipt URLs | **TESTED in unit tests**, **PARTIAL end to end** | 30 tests: 18 isolation/IDOR, 7 receipt-storage, 3 health, 2 helpers. Receipt upload has not run against the live bucket because the app is not serving |
| Snapshot + restore drill | **PENDING** | commands exist; drill not executed |
| AWS Backup vault / plan | **PENDING** | never created |
| `rds.force_ssl` parameter group | **PENDING** | default PG16 group in use; DB traffic is not proven encrypted in transit |

**Depends on / provides.** Depends on Member 2 for the private subnets, the `rds-sg` rule and the absence of a NAT route, and on Member 1 for the host that runs migrations. Provides every number and every receipt the UI renders, plus the isolation rules the tests enforce.

## 1. Your role in one page

You own the **data plane**: the managed PostgreSQL instance holding every row, the private S3 bucket holding every receipt image, the block volume the app server boots from, the customer-managed KMS key that encrypts all three, and the backup and recovery story around them. Concretely you own `infra/data.tf`, `src/models/Schema.ts`, `migrations/`, `drizzle.config.ts`, `src/libs/DB.ts`, `src/utils/DBConnection.ts`, `src/features/expenses/ReceiptStorage.ts` and its test, and the S3 variables in `src/libs/Env.ts`.

You do **not** own: the VPC, subnets and security groups (Member 2 — the database is private because it sits in `subnet-01e0e045dd83f868a` / `subnet-079eaf4951d249615` and in `sg-099b298af518765f6`, not because of a flag alone); the EC2 host, container and images (Member 1 — you publish the connection string and bucket name, they put them in `app.env`); the IAM policy and deploy pipeline (Member 4 — you *consume* `s3:PutObject`/`s3:GetObject` on `receipts/*` and `kms:GenerateDataKey`/`kms:Decrypt` on the CMK); Clerk tenancy — except that you are the person who must explain why the database cannot enforce tenancy by itself (§4).

**What you say when asked "what did you build?"**

> I built the persistence layer of ExpenseHub: a private, KMS-encrypted `db.t4g.micro` PostgreSQL 16 instance in the two private subnets, holding a Drizzle-managed `expense` table with a tenant index; a private S3 bucket with all four Block Public Access settings on, SSE-KMS with a customer-managed key, versioning, a TLS-only bucket policy and a lifecycle rule; and the storage code that validates a receipt, writes it to `receipts/<orgId>/<uuid>.<ext>`, stores an `s3://` reference in the row, and hands the browser a 900-second presigned GET only after re-checking the object key against the caller's organization.

---

## 2. Data architecture

Two tables, no foreign key, no join. `todo` is inherited boilerplate and unused.

```mermaid
erDiagram
    expense {
        serial id PK
        text organization_id "Clerk org id, no FK"
        text owner_id "Clerk user id, no FK"
        numeric amount "numeric(12,2)"
        text category
        text description "nullable"
        text receipt_url "s3:// or legacy gs://"
        timestamp date
        timestamp created_at
    }
    todo {
        serial id PK
        text owner_id
        text title
        text message
        timestamp updated_at
        timestamp created_at
    }
```

| Data | Physical home | Encrypted by | Read by |
|---|---|---|---|
| `expense` rows | RDS data files on RDS-managed storage | KMS CMK (storage encryption) | App via pooled `pg` |
| `expense.receipt_url` | One `text` column in that row — a pointer, not an image | KMS CMK via RDS | App, then presigned |
| Receipt bytes | S3 object `receipts/<safeOrgId>/<uuid>.<ext>` | SSE-KMS, same CMK (bucket default) | Browser, presigned GET |
| Code, layers, `app.env` | EBS root volume of `i-0f2e6edab55a68fa9` | KMS CMK, volume-level | Instance only |
| Snapshots / WAL | AWS-managed S3 behind RDS, not your bucket | Same key family | RDS restore |
| Data keys, key policy | KMS | HSM-backed | KMS on behalf of RDS/S3/EBS |

**Member 2** supplies the private subnets and `sg-099b298af518765f6`, which is what makes `publicly_accessible = false` meaningful — those subnets have no internet route. **Member 1** runs the container that opens the pooled connection and holds the instance profile supplying S3/KMS credentials; without that role an upload fails with `AccessDenied`, not with a code error. **Member 4** scopes that role to `receipts/*` and the single CMK, which is the AWS-side half of tenant isolation; the org half is code-only.

---

## 3. The live resources

| Setting | Real value |
|---|---|
| Identifier / endpoint | `expensehub-db` · `expensehub-db.cxuqae8kuo01.ap-southeast-2.rds.amazonaws.com:5432` |
| Engine / class | PostgreSQL `16`, default PG16 parameter group (no custom group created) · `db.t4g.micro` |
| Storage / names | 20 GB `gp3`, autoscaling off · database `expensehub`, user `expensehub` |
| Multi-AZ / public | `false` / `false` |
| Security group | `sg-099b298af518765f6`, inbound 5432 from `sg-094343b59c048dfa2` only |
| Encryption at rest | `storage_encrypted = true` with CMK `...key/06ef375f-e67a-43fa-9495-079a709c09c3` |
| Backup retention | **0 days** (automated backups and PITR both disabled) |
| Final snapshot | `skip_final_snapshot = false`, id `expensehub-db-final` |
| Deletion protection | `false` (deliberate: the stack must be destroyable at end of semester) |
| S3 bucket | `expensehub-receipts-569100044425`, `force_destroy = false` |
| S3 posture | BPA all four on, no ACLs, no website hosting, versioning on, lifecycle (noncurrent 90 d, incomplete MPU 7 d) |
| S3 encryption / policy | SSE-KMS with the CMK, `bucket_key_enabled = true`; single `DenyInsecureTransport` statement |
| KMS | `alias/expensehub` → `...key/06ef375f...`, rotation on, 7-day deletion window |
| EBS | 30 GB `gp3`, `encrypted = true`, CMK, `delete_on_termination = true` |

**The `FreeTierRestrictionError`.** The account is on the AWS Free Tier *plan* (not merely "free-tier eligible usage"), and that plan forbids a non-zero `backup_retention_period` on RDS. Terraform was written with `var.db_backup_retention_days` defaulting to 7; the apply failed with `FreeTierRestrictionError`, the default was changed to `0`, and the instance was retried (the "41 planned + 1 RDS retry" line in the fact sheet).

What that means for the backup story, plainly: **at the time of writing there are no automated backups and no point-in-time recovery.** The only snapshots that can exist are the ones an operator takes by hand (`create-db-snapshot`) and the final snapshot on destroy. The recovery story is therefore *manual* — snapshot before a demo, restore to a temporary instance, compare counts. No AWS Backup vault, plan or schedule exists either, so there is no cross-service backup policy. Do not claim a non-zero RPO for the database; see §6.

---

## 4. Schema and tenant isolation

`expense` is the concatenation of two migrations: `0001` creates it, `0002` adds the receipt column. This is the real DDL.

```sql
-- migrations/0001_add-expense-table.sql
CREATE TABLE "expense" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"category" text NOT NULL,
	"description" text,
	"date" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX "expense_organization_id_idx" ON "expense" USING btree ("organization_id");

-- migrations/0002_uneven_famine.sql
ALTER TABLE "expense" ADD COLUMN "receipt_url" text;
```

`migrations/0000_init-db.sql` created `todo`, still present and unused. Drizzle records applied files in `drizzle_migrations`; the journal has three entries.

| Column | Meaning | Enforced where |
|---|---|---|
| `id` | Surrogate key, `serial` → integer + sequence | Database (PK) |
| `organization_id` | Clerk organization id, e.g. `org_...`; the tenant key | NOT NULL only; index lives here |
| `owner_id` | Clerk user id of the creator | NOT NULL only |
| `amount` | Money, `numeric(12,2)`: 10 integer digits, 2 decimals | Precision by type; positivity by Zod |
| `category` / `description` | Free text, ≤ 64 / ≤ 500 chars at the app layer | Zod only — columns are unconstrained `text` |
| `receipt_url` | `s3://bucket/key`, or legacy `gs://` / local path | Nothing |
| `date` | When the expense happened, stored as `timestamp` | Zod checks `YYYY-MM-DD` |
| `created_at` | Insert time, `now()` default | Database default |

**The single index.** `expense_organization_id_idx` exists because every read starts with that equality predicate — `visibleExpenses()` always filters `organization_id = <session org>`. Without it a list query is a sequential scan over every tenant's rows, which is slow and (via buffer cache and timing) an information leak across tenants. `owner_id` and `date` are unindexed on purpose: `owner_id` is only tested *after* the org filter, and `date` drives one `ORDER BY` plus two range bounds over a demo-sized table. Adding either now is speculative optimisation with a write cost.

**`numeric` arrives as a string.** `pg` returns `numeric` as a JS string so precision is not silently lost in a `double`; Drizzle types the column as `string`, and `getOrganizationExpenseSummary` does `Number(expense.amount)` before summing. Fine for a display summary, and *not* how you compute ledger totals — the exact path is `SUM(amount)` in SQL.

**No foreign key to Clerk.** Clerk is a SaaS identity provider with its own database; its org and user ids are opaque strings this database cannot reference. So deleting a Clerk organization or user deletes nothing here: the rows become orphans no session can read again (no session will ever carry that `orgId`), and the S3 objects under `receipts/<orgId>/` remain too. Cleanup is an explicit operator job, not a cascade.

**Tenant isolation is application code, not database policy.** PostgreSQL has RLS; this schema does not use it. Instead: (a) `getExpenseTenant()` is the only producer of `organizationId`, `userId` and `isAdmin`, all read from Clerk's server session; (b) `visibleExpenses(tenant)` builds the filter — admins get `organization_id = tenant.org`, members get that **and** `owner_id = tenant.user`; (c) every by-id write filters `id AND organization_id` together, so guessing another tenant's row id deletes nothing. The database cannot enforce this alone because it never learns who the caller is: the app connects as one shared role (`expensehub`) with full DML on its own schema, and the org id arrives as a bind parameter, so a missed `where` clause is a cross-tenant read PostgreSQL has no reason to object to. RLS would move the predicate into the engine and force it per transaction — the correct next step for production, out of scope here; the 18 tenant-isolation tests stand in for it.

---

## 5. Receipt storage flow

1. **Validate.** `validateReceipt()` maps `File.type` through `{'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}` and rejects anything else; size is capped at `10 * 1024 * 1024` bytes. Both checks run before any I/O.
2. **Fail closed.** If `S3_BUCKET_NAME` is unset **and** `NODE_ENV === 'production'`, `saveReceipt` throws "Receipt storage is not configured: S3_BUCKET_NAME must be set in production." No local-disk fallback in production.
3. **Derive the key.** `toSafeOrganizationId()` replaces `[^\w-]` with `_`, then the key is `receipts/<safeOrgId>/<randomUUID()>.<ext>`. The org id comes from `getExpenseTenant()`, never from the form.
4. **Put.** `PutObjectCommand` with `Bucket`, `Key`, `Body` (a `Buffer` from `arrayBuffer()`), `ContentType: receipt.type`. No per-object encryption argument — the bucket default SSE-KMS applies. Credentials come from the AWS chain (instance profile in production), never a key file.
5. **Persist the pointer.** The returned `s3://<bucket>/<key>` is passed to `insertOrganizationExpense` as `receiptUrl` and stored in `expense.receipt_url`.
6. **Render.** `resolveReceiptUrl()` splits the reference, rebuilds the key, and **refuses it unless the key starts with `receipts/<safeOrgId>/` for the current org** — another tenant's prefix returns `null` and `getSignedUrl` is never called.
7. **Presign.** `getSignedUrl(..., new GetObjectCommand({Bucket, Key}), {expiresIn: 900})` yields a 15-minute HTTPS URL. The bucket stays private; the URL is a bearer token.
8. **Legacy.** Any `gs://` reference resolves to `null` (objects were never copied out of GCS; a dead URI would render broken). Any other non-`s3://` value is treated as a local `/uploads/...` path and returned as-is.

---

## 6. Theory you must be able to explain

**Block vs object vs relational.** EBS is a block device: a raw volume attached to one instance in one AZ, formatted, holding the OS, Docker layers and `app.env`. S3 is object storage: a flat keyspace addressed by key over HTTPS, no mount point, no partial writes — `receipts/org_x/<uuid>.jpg` *is* the key. RDS is relational: rows, constraints, transactions, SQL, which is what a ledger of money needs. One request uses all three: code from EBS, a row in RDS, a blob in S3.

**Managed service split.** RDS patches the OS and PostgreSQL minor versions (`auto_minor_version_upgrade = true`), runs the storage, takes snapshots, does failover and emits metrics. You own the schema, migrations, queries, indexes, credentials and the backup decision. The line is: AWS keeps the engine running, you keep the data correct.

**ACID and money.** `amount` is `numeric(12,2)`, not `float8`, because binary floating point cannot represent 0.10 exactly and a ledger that drifts by fractions of a cent does not reconcile. PostgreSQL gives atomicity (a failed insert leaves no partial row), consistency (types and constraints), isolation (uncommitted work is invisible) and durability (a committed row survives a crash through WAL).

**Encryption at rest with a CMK.** S3 does not encrypt your 400 KB JPEG directly with the KMS key. It calls `kms:GenerateDataKey`, gets a plaintext data key plus a wrapped copy, encrypts the object with the plaintext key and stores the wrapped key as object metadata; on read it calls `kms:Decrypt` to unwrap. That is envelope encryption, and it is why the instance policy needs **both** actions — including for presigned GETs, which are evaluated against the signer's permissions. `bucket_key_enabled = true` caches one data key per bucket, which is why the KMS bill stays small. In transit everything is TLS: the bucket policy denies `aws:SecureTransport = false`, and RDS is reached inside the VPC.

**Presigned URLs.** The signature covers the method, bucket, key, expiry and the signing identity — not the object. It is a bearer token: whoever holds it can GET without a Clerk session, which is exactly why it expires in 900 s and why the bucket stays private. Public-read would remove the expiry and make every receipt readable forever by anyone who learns a key.

**RPO vs RTO.** RPO is how much data you can lose; RTO is how long recovery takes. With retention 0 there is no WAL archive and no automated snapshot, so the recoverable point is the last *manual* snapshot — with none, it is "nothing". Say it as "the last recoverable point is undefined until an operator takes a snapshot", not as "RPO 0 seconds". RTO is tens of minutes for a restore plus the `DATABASE_URL` change.

**Snapshots live in S3.** An RDS snapshot is not a file on your instance; RDS writes a consistent copy of the volume into AWS-managed S3, and you never see the bucket. That is why snapshots are regional, why restoring creates a *new* instance instead of rolling back the old one, and why snapshot storage bills per GB-month.

**S3 durability vs RDS availability.** S3 is designed for eleven nines of durability by replicating objects across facilities; that says nothing about whether your query answers. Single-AZ RDS has modest availability — an AZ event or maintenance reboot takes it down — but strong consistency and transactions. Durability is "the bytes exist somewhere", availability is "the service answers now". Versioning adds recoverability against overwrite and delete on top of durability.

---

## 7. Exact files and configuration

| Path | Role |
|---|---|
| `infra/data.tf` | The whole data plane: KMS key + alias, DB subnet group, `aws_db_instance`, S3 bucket + BPA + versioning + SSE + lifecycle + policy |
| `src/models/Schema.ts` | Drizzle tables; source of truth for `db:generate` |
| `migrations/0000_init-db.sql` | `todo` (inherited, unused) |
| `migrations/0001_add-expense-table.sql` | `expense` + `expense_organization_id_idx` |
| `migrations/0002_uneven_famine.sql` | `ALTER TABLE expense ADD COLUMN receipt_url text` |
| `migrations/meta/` | Drizzle snapshots + `_journal.json` (3 entries) |
| `drizzle.config.ts` | `dialect: postgresql`, schema `./src/models/Schema.ts`, out `./migrations`, url from `DATABASE_URL` |
| `src/libs/DB.ts` | Module singleton; caches the connection on `globalThis` outside production to survive hot reload |
| `src/utils/DBConnection.ts` | `new Pool({connectionString})` + `drizzle({client, schema})`; logs pool errors |
| `ReceiptStorage.ts` | `saveReceipt` (validate → PutObject → `s3://`) and `resolveReceiptUrl` (prefix check → presign 900 s) |
| `ReceiptStorage.test.ts` | 7 tests: MIME reject, size reject, key shape, prod fail-closed, dev disk, cross-org refusal, `{expiresIn: 900}` |
| `ExpenseQueries.ts` | `visibleExpenses()`, list/insert/delete/summary — all tenant-scoped |
| `src/libs/Env.ts` | `AWS_REGION`, `S3_BUCKET_NAME`, `S3_ENDPOINT` (optional), `DATABASE_URL` (required) in **both** `server` and `runtimeEnv` |

`DBConnection.ts` creates one `Pool` per process and `DB.ts` keeps it on `globalThis` only outside production, so hot reload does not leak connections. `drizzle.config.ts` reads `process.env` directly rather than through `Env`, which is why the migrator container can migrate without the full app env.

---

## 8. Status: implemented, partial, pending

| Item | Status |
|---|---|
| RDS instance, subnet group, private placement, encryption, PG 16 | Implemented and live |
| `expense` schema + index, three migrations authored | Implemented in the repo |
| Migrations applied to the live RDS instance | **Not yet run at the time of writing** (migrator container is the mechanism; deployment was in progress) |
| S3 bucket, BPA, SSE-KMS, versioning, lifecycle, TLS-only policy | Implemented and live |
| `ReceiptStorage.ts` S3 rewrite + 7 unit tests | Implemented; tests use mocks, not the live bucket |
| Receipt upload exercised end to end against the live bucket | Pending (needs the app deployed with `S3_BUCKET_NAME`) |
| KMS CMK with rotation | Implemented and live |
| Automated RDS backups / PITR | **Not implemented** — free-tier `FreeTierRestrictionError`; retention 0 |
| AWS Backup vault, plan, schedule | **Not implemented** (never created) |
| Manual snapshot + restore drill and row-count verification | **Pending** — commands exist in §10, drill not run |

---

## 9. How to demonstrate it

1. Tunnel to the private database: `aws ssm start-session --target i-0f2e6edab55a68fa9 --document-name AWS-StartPortForwardingSessionToRemoteHost --parameters '{"host":["expensehub-db.cxuqae8kuo01.ap-southeast-2.rds.amazonaws.com"],"portNumber":["5432"],"localPortNumber":["15432"]}'`
2. `psql "postgresql://expensehub:<pw>@127.0.0.1:15432/expensehub" -c '\d expense'` — show `amount numeric(12,2) not null`, `receipt_url text`, and the btree index on `organization_id`.
3. Insert a row for org A as its owner: `insert into expense (organization_id, owner_id, amount, category, date) values ('org_A','user_A',42.50,'travel',now()) returning id;`
4. Show it is invisible to org B: `select count(*) from expense where organization_id='org_B';` → 0, then the app's actual predicate `... and owner_id='user_B'` → 0 rows.
5. Upload a receipt as org A, then find it: `aws s3api list-objects-v2 --bucket expensehub-receipts-569100044425 --prefix receipts/org_A/` and `aws s3api head-object --bucket expensehub-receipts-569100044425 --key receipts/org_A/<uuid>.jpg` — `ServerSideEncryption: aws:kms`, `SSEKMSKeyId: ...06ef375f...`.
6. Open the receipt in the app (200, image renders), copy the URL, re-request it after 15 minutes → `403 Request has expired`.
7. Negative case: point one row's `receipt_url` at `receipts/org_B/<uuid>.jpg` while signed in as org A — no image, because the prefix check returns `null` before anything is signed.
8. `create-db-snapshot` → wait for `available` → restore to `expensehub-restore-test` → `select organization_id, count(*) from expense group by 1;` on both → delete the temp instance.

---

## 10. AWS CLI workflows

Read-only:

```bash
export AWS_REGION=ap-southeast-2
aws rds describe-db-instances --db-instance-identifier expensehub-db --query 'DBInstances[0].{class:DBInstanceClass,engine:EngineVersion,public:PubliclyAccessible,enc:StorageEncrypted,retention:BackupRetentionPeriod,multiAZ:MultiAZ,status:DBInstanceStatus}'
aws rds describe-db-snapshots --db-instance-identifier expensehub-db --query 'DBSnapshots[].{id:DBSnapshotIdentifier,type:SnapshotType,status:Status,size:AllocatedStorage}'
aws s3api get-public-access-block --bucket expensehub-receipts-569100044425
aws s3api get-bucket-encryption --bucket expensehub-receipts-569100044425
aws s3api get-bucket-policy --bucket expensehub-receipts-569100044425
aws s3api head-object --bucket expensehub-receipts-569100044425 --key receipts/org_A/<uuid>.jpg
aws s3api list-objects-v2 --bucket expensehub-receipts-569100044425 --prefix receipts/ --query 'Contents[].{key:Key,size:Size,modified:LastModified}'
aws kms describe-key --key-id alias/expensehub --query 'KeyMetadata.{arn:Arn,state:KeyState,rotation:KeyRotationEnabled,manager:KeyManager}'
aws kms list-aliases --query "Aliases[?AliasName=='alias/expensehub']"
aws ec2 describe-volumes --filters Name=attachment.instance-id,Values=i-0f2e6edab55a68fa9 --query 'Volumes[].{id:VolumeId,size:Size,type:VolumeType,enc:Encrypted,az:AvailabilityZone}'
```

Mutating (state a reason first):

```bash
# the only recovery point we have: a manual snapshot
aws rds create-db-snapshot --db-instance-identifier expensehub-db --db-snapshot-identifier expensehub-manual-$(date +%Y%m%d-%H%M)

# restore into a NEW instance, never in place
aws rds restore-db-instance-from-db-snapshot --db-instance-identifier expensehub-restore-test --db-snapshot-identifier expensehub-manual-20261201-1000 --db-instance-class db.t4g.micro

# point-in-time restore: this is the one that FAILS while retention is 0
aws rds restore-db-instance-to-point-in-time --source-db-instance-identifier expensehub-db --target-db-instance-identifier expensehub-restore-test --restore-time 2026-12-01T00:00:00Z --db-instance-class db.t4g.micro
```

---

## 11. Evidence to capture later

- [ ] `describe-db-instances` showing `PubliclyAccessible: false` — to capture
- [ ] `StorageEncrypted: true` with `KmsKeyId` equal to the CMK — to capture
- [ ] `BackupRetentionPeriod: 0`, stated honestly rather than hidden — to capture
- [ ] One manual snapshot in `available` state — to capture
- [ ] Restored instance `count(*)` and per-org counts matching the source — to capture
- [ ] `get-public-access-block` with all four `true` — to capture
- [ ] `get-bucket-encryption` showing `aws:kms`, the CMK ARN, `BucketKeyEnabled` — to capture
- [ ] `list-objects-v2 --prefix receipts/<orgId>/` showing a real uploaded key — to capture
- [ ] `head-object` on that key showing SSE-KMS metadata — to capture
- [ ] Presigned URL returning 200, then 403 after expiry — to capture
- [ ] A cross-org `receipt_url` rendering nothing (prefix refusal) — to capture

---

## 12. Viva questions with answers

| # | Question | Answer |
|---|---|---|
| 1 | Why RDS over PostgreSQL on the EC2 box? | The box is one `t4g.small` in a public subnet with a 30 GB root volume; a database there shares fate with the app, has no managed snapshots and forces you to patch PostgreSQL yourself. RDS moves patching, storage, snapshots and monitoring to AWS while you keep the schema and queries. |
| 2 | What happens when RDS fails over? | Nothing here: `multi_az = false`, so there is no standby and an AZ or instance failure means downtime until AWS replaces it. In multi-AZ, RDS flips the CNAME to the standby, the endpoint hostname stays the same, and the pooled connections in `DBConnection.ts` break and must reconnect. |
| 3 | Why `publicly_accessible = false` *and* a security group? | They answer different questions: the flag means no public IP or public DNS name is assigned, the group means only `sg-094343b59c048dfa2` may open 5432. Either alone is one mistake from exposure; together the database is reachable only from the app host or an SSM tunnel. |
| 4 | Why not store receipts in the database? | A `bytea` column puts images in the WAL, in every backup and in every `pg_dump`, makes row reads heavier and cannot be served without streaming through Node. S3 stores the bytes cheaply and durably and lets the browser fetch them directly, while the row keeps a 60-byte pointer. |
| 5 | Why presigned URLs instead of public objects? | A public object is readable by anyone who learns the key, forever, with no session. A presigned URL carries a short expiry and the signer's identity, so authorisation stays a per-request app decision and the bucket keeps all four Block Public Access switches on. |
| 6 | What is the CMK used for on upload vs download? | Upload: S3 calls `kms:GenerateDataKey`, encrypts the object with the returned data key and stores the wrapped key alongside. Download: S3 calls `kms:Decrypt` to unwrap it — and for a presigned GET the permission checked is the *signer's*, which is why the EC2 role needs `kms:Decrypt` and not just `s3:GetObject`. |
| 7 | Why store `s3://` instead of an HTTPS URL? | A URL is not an identifier: presigned URLs die after 900 s, so storing one leaves a dead link in every row. `s3://bucket/key` is stable, provider-shaped (it replaced `gs://` without a column change) and converted to a fresh URL at render time. |
| 8 | Why `numeric` and not `float`? | `float8` is binary floating point and cannot represent 0.1, 0.2 or most cent values exactly; summing thousands of them drifts. `numeric(12,2)` is exact decimal capped at 10 integer digits, which is the right type for money. |
| 9 | Why no foreign key to Clerk? | Clerk's organizations and users live in Clerk's database, not ours, and PostgreSQL cannot reference a row in another system. The ids are opaque strings validated only by "the session said so", which is why orphan detection is a reconciliation job, not a constraint. |
| 10 | What does the one index do? | `expense_organization_id_idx` turns the tenant predicate every query starts with into an index scan instead of a sequential scan over all tenants' rows, and stops the planner reading other tenants' pages just to discard them. |
| 11 | What does an RPO/RTO of 0 mean? | It is a fact, not a target: retention 0 means no automated snapshot and no WAL, so the recoverable point is the last manual snapshot — and without one, nothing. RTO is the time to restore that snapshot into a new instance and repoint `DATABASE_URL`: tens of minutes, done by hand. |
| 12 | Why are snapshots not a backup of the app config? | A snapshot captures the database volume only — not the S3 objects, not `app.env`, not the Terraform state, not the IAM policy. Restoring gives you rows pointing at `s3://` keys that must still exist, on an instance that still needs credentials and configuration from elsewhere. |
| 13 | How does EBS differ from S3? | EBS is a block device bound to one instance in one AZ, formatted with a filesystem, and it dies with the instance when `delete_on_termination = true`. S3 is a regional object store addressed by key over HTTPS with eleven nines of durability and no mount point. You boot from EBS and serve receipts from S3. |
| 14 | What happens to receipts when an organization is deleted? | Nothing automatic. The Clerk org vanishes, no session can carry that `orgId` again, so the rows become unreadable orphans and the objects under `receipts/<orgId>/` stay in the bucket. Deleting them is an explicit `delete-objects` plus `delete from expense` job — and the app role has no `s3:DeleteObject` at all. |
| 15 | How would you add a second read replica? | Create a replica (`replicate_source_db`) with the same subnet group and a security group the app can reach, then send reads to the replica endpoint while writes stay on the primary. That needs a second pool and a routing decision in `DBConnection.ts`, because Drizzle has no built-in read/write split. |
| 16 | What is the single most important data-protection control? | The tenant predicate in `visibleExpenses()`. The database has no RLS and one shared role, so every other control — private subnets, encryption, presigning, BPA — defends against an outside attacker, while a missing `where organization_id` leaks one customer's expenses to another through a legitimate session. |

---

## 13. Common mistakes / gotchas

- **Making the bucket public-read to "fix" receipts.** It works, and it makes every receipt permanently readable by anyone with a key. The real fix is the prefix check, the IAM grant, or the region — never a public ACL.
- **Trusting `File.type`.** `validateReceipt` reads the browser-supplied MIME type; a renamed `.exe` with a spoofed type passes. There is no magic-byte check and no server-side image decode, so "JPG/PNG/WebP only" describes the multipart header, not the bytes.
- **Forgetting `runtimeEnv`.** Adding `S3_BUCKET_NAME` to the `server` schema but not to `runtimeEnv` makes T3 Env throw at import — the app dies at startup, not at upload.
- **Running `npm run build` with no database.** `build` is `db:migrate` then `next build`, so it fails at the migrate step. Use `build-local` (in-memory PGLite); this is why the Dockerfile calls `build:next`.
- **Expecting automated backups on the free plan.** Retention > 0 fails with `FreeTierRestrictionError`, and retention 0 also disables PITR, so `restore-db-instance-to-point-in-time` fails too. Only `create-db-snapshot` works.
- **Deleting a Clerk org and assuming cleanup.** Rows and S3 objects stay; nothing cascades, and the app role has no delete permission on the bucket.
- **Assuming an upload is atomic with the insert.** `saveReceipt` runs *before* `insertOrganizationExpense`, so a failed insert leaves an object in S3 with no row pointing at it — and there is no compensating delete.
- **Trusting a comment instead of the live value.** `terraform output` and `describe-db-instances` are the source of truth: `BackupRetentionPeriod` is **0** on this plan. The Terraform comments were corrected to say so, but always verify with the CLI in a viva.
