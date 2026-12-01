# ExpenseHub — Project Handover Doc

This doc will get you from a fresh clone to a fully running local instance, and
gives you the context you need to work on the project.

## What this project is

ExpenseHub is a multi-tenant SaaS expense tracker built for our cloud computing
course project. Multiple organizations can use the same app while their data
stays completely isolated from each other.

**Tech stack**: Next.js 16 (App Router), TypeScript, Tailwind CSS, shadcn/ui,
Clerk (auth + organizations), Drizzle ORM, PostgreSQL, and Amazon S3 for receipts.

## Prerequisites

- **Node.js v24 or later** — this matters, the project will fail with older
  versions (`engines` requires `>= 24`; the Docker images use `node:24`). Check
  with `node --version`. If you have multiple Node versions installed, consider
  using `nvm` to manage them.
- **Git**
- A free **Clerk** account (clerk.com) — for authentication keys

## Setup steps

### 1. Clone the repo

```bash
git clone https://github.com/vedanti-asatkar/ExpenseHub-multitenant-expense-tracker.git
cd ExpenseHub-multitenant-expense-tracker
```

### 2. Install dependencies

```bash
npm install
```

This takes a few minutes. You may see `EBADENGINE` warnings or dependency
vulnerability warnings — these are normal, ignore them unless something says
"ERROR" in red.

### 3. Set up Clerk (authentication)

1. Sign up at https://clerk.com (free)
2. Create a new application
3. Go to the API Keys page, copy your **Publishable key** and **Secret key**

### 4. Create your environment file

Create a new file called `.env.local` in the project root (this file is
gitignored — never commit it):

```bash
CLERK_SECRET_KEY=sk_test_your_actual_secret_key
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_your_actual_publishable_key
```

Receipts go to local disk when `S3_BUCKET_NAME` is unset, which is fine for local
work. Production uploads require `S3_BUCKET_NAME` and fail closed without it.

### 5. Start the local database

Open a terminal, run this, and **leave it running**:

```bash
npx pglite-server -m 100 --db=local.db
```

### 6. Run the database migration

In a **second terminal**:

```bash
npm run db:migrate
```

### 7. Start the app

Still in that second terminal:

```bash
npx next dev
```

### 8. Open the app

Go to http://localhost:3000 in your browser. Sign up, create a test
organization, and confirm you can add/view expenses.

With Docker you can skip steps 5–7: create `.env.local` and run
`docker compose up --build` instead.

## Known gotchas

- **`npm run dev` (the combined script) may fail silently on Windows** with a
  `spawn npm ENOENT` error inside `pglite-server`. Workaround: run the database
  (`npx pglite-server...`) and the app (`npx next dev`) as two separate commands
  in two separate terminals, as shown above — don't rely on the single
  `npm run dev` command.
- **Pre-commit hooks (lefthook) can fail even when the code is actually fine** —
  if `git commit` gets blocked by `check-types` or `knip` failing, but running
  `npm run check:types` and `npx knip` manually both pass clean, it's safe to
  commit with `git commit -m "..." --no-verify`.
- If Node version conflicts happen (multiple Node installs, PATH issues), the
  cleanest fix is usually: uninstall extra versions, keep one clean install
  (or use `nvm`), and make sure only one `node.exe` is reachable via `where node`.

## Project structure (what matters)

```
src/
├── app/[locale]/(auth)/dashboard/
│   ├── page.tsx # Dashboard homepage (expense summary)
│   ├── layout.tsx # Dashboard nav (Expenses, Members, Settings)
│   └── expenses/page.tsx # Main expenses page
├── features/expenses/
│   ├── ExpenseTenant.ts # CRITICAL — reads userId/orgId from Clerk auth()
│   ├── ExpenseQueries.ts # All database queries for expenses (READ THIS)
│   ├── ExpenseActions.ts # Server actions for creating/deleting an expense
│   ├── ReceiptStorage.ts # S3 uploads and presigned reads
│   ├── ExpenseForm.tsx # The add-expense form (client component)
│   └── ExpenseList.tsx # The expense list/table (server component)
├── models/Schema.ts # Database schema — expense table is here
└── libs/DB.ts # Database connection setup
```

## Important: tenant isolation rules — READ BEFORE YOU CODE

This is the most important thing to understand before making changes:

1. **The organization ID is NEVER trusted from user input.** It always comes
   from `getExpenseTenant()` in `ExpenseTenant.ts`, which reads it from Clerk's
   `auth()` session on the server. Never add an `organizationId` field to a
   form, never accept it as a function parameter from the client.
2. **All database queries touching the `expense` table must live in
   `ExpenseQueries.ts`.** If you write a new query somewhere else, it won't be
   automatically tenant-scoped — you have to remember to call
   `getExpenseTenant()` yourself and filter by `organizationId`.
3. **If you add "view/edit/delete a specific expense" features** (e.g.
   `/expenses/[id]`), you MUST filter by both the expense ID *and* the
   organization ID together — e.g.
   `where(and(eq(expenseSchema.id, id), eq(expenseSchema.organizationId, orgId)))`.
   Filtering by ID alone lets one org access another org's data by guessing IDs
   (a real vulnerability called IDOR).

## What changed since this doc was written

- **Receipt uploads are implemented** in `ReceiptStorage.ts`: JPG, PNG and WebP
  images up to 10 MB are written to a private S3 bucket under
  `receipts/<organizationId>/`, and reads use 15-minute presigned GET URLs. The
  local-disk path is a development fallback; production fails closed when
  `S3_BUCKET_NAME` is unset. Old `gs://` references from the GCS version resolve
  to no receipt.
- **Roles are enforced in the expense queries**: admins see and manage every
  expense in their organization, members see only their own. Org ID, owner ID
  and role all come from the Clerk server session, never from input.
- **The AWS migration is in progress**: Terraform lives in `infra/`, CodeBuild
  in `buildspec.yml`, the EC2 deploy in `deploy/ansible/`, and the old GCP
  artifacts in `deploy/gcp/`. See [docs/aws/README.md](./docs/aws/README.md).
  Nothing is deployed yet.
- **`/api/health` exists**: it probes the database and returns 200 with
  `status: ok`, or 503 with `status: degraded` when the database is down. The
  deploy playbook polls it after startup.
