# Initialize PostgreSQL staging for a live demo

This is a one-time administrative command, not a normal server startup task. It
uses bundled textbook content and synthetic demo accounts, never production data.
Run only after the code containing `setup:staging` has been deployed to staging
and `bun run db:migrate` has completed against the dedicated staging database.

## Destination and credentials

On **arcadia-backend-staging**, retain `DATABASE_ENGINE=postgres` and its staging
`DATABASE_URL`. Set the following private environment variables:

```text
STAGING_SETUP=1
STAGING_EXPECT_HOST=<hostname from the staging DATABASE_URL>
STAGING_EXPECT_DATABASE=<database name from the staging DATABASE_URL>
STAGING_DEMO_PASSWORD=<a private password of at least 12 characters>
```

The database name must contain a separate `staging` component (for example,
`arcadia_db_staging`). Production names are rejected. Host and database assertions
must exactly match the configured URL, and the connected database name is checked.
Do not change or reuse the production database connection. Never put the demo
password in a public build variable, command-line argument or commit.

## Run

From the backend directory in a staging-capable shell:

```sh
bun run db:check
bun run setup:staging
```

If a shell is unavailable on the staging service, temporarily set **only the
staging service's** Start Command to:

```sh
bun run setup:staging && bun run start
```

After that deployment succeeds, restore `bun run start` and remove
`STAGING_SETUP` and `STAGING_DEMO_PASSWORD`. Keep the password in your password
manager for signing in. Initialization logs account emails and per-grade content
counts, but never the password or database URL. Errors roll back setup writes.

## Created accounts

All newly created accounts use the supplied private demo password. Reruns do not
reset passwords, reactivate accounts, or replace existing records.

| Role | Email |
| --- | --- |
| Admin | `admin@demo.arcadia.invalid` |
| Teacher | `docente6@demo.arcadia.invalid` (also 7, 8, 10, 11, 12) |
| Student | `estudiante6@demo.arcadia.invalid` (also 7, 8, 10, 11, 12) |

The demo school has group A for each supported grade. Secundaria classes use
Saberes y Pensamiento Científico; preparatoria uses Matemáticas. Use grade 7
teacher/student accounts for an equations demo. Assignments and student answers
are created during the walkthrough, not prefilled with invented AI results.

## Shared open@ test accounts

After `setup:staging` has created the demo school, `bun run seed:open` adds three
shared test accounts to it. It uses the same `STAGING_SETUP`, `STAGING_EXPECT_HOST`
and `STAGING_EXPECT_DATABASE` checks, plus a private `OPEN_ACCOUNTS_PASSWORD`
(at least 8 characters). Never commit that password.

| Role | Email |
| --- | --- |
| Admin | `open@admin.com` |
| Teacher | `open@teacher.com` (grade 7, group A, with its own Saberes y Pensamiento Científico class) |
| Student | `open@student.com` (grade 7, group A) |

```sh
bun run seed:open
```

Without a shell, temporarily set the Start Command to
`bun run seed:open && bun run start`, then restore it and remove
`OPEN_ACCOUNTS_PASSWORD` and `STAGING_SETUP`. Reruns keep existing passwords, and an
email already used by another account aborts the run with no changes. The command
prints the account emails, never the password or database URL.

## Content and repeatability

- Loads 10,081 secundaria and 10,307 preparatoria textbook passages in batches.
- Inserts chunks by stable ID, preserving existing content with the same ID.
- Imports bundled curriculum indexes only for grades with no existing TOC rows.
- Links unbound textbook chunks to curriculum units using the existing book/page matcher.
- Preserves existing schools, accounts, passwords, activity, assignments and grades.
- Rejects conflicting demo account/class identities rather than claiming them.
- Runs setup writes in one transaction; migrations remain a separate explicit step.

A partially populated grade's curriculum is intentionally preserved and may need
separate inspection. The readiness endpoint checks presence, not full coverage.

## Verify before presenting

1. Confirm `/health` and `/ready` both return HTTP 200 on the staging backend.
2. Sign in at `https://demo.arcadialearning.org` using the demo teacher.
3. Generate and publish a grade 7 assignment with the real AI provider.
4. Sign in as the grade 7 student, answer and submit it.
5. Verify the student cannot see the draft grade until the teacher releases it.
6. Review/release as the teacher, then verify the student's score and feedback.

Cloudflare must build with the staging backend URL, `PUBLIC_API_MOCKS=0`, and
`PUBLIC_DEMO=0`. Production deployments and data are outside this procedure.

Add `https://demo.arcadialearning.org` to the staging backend's `ALLOWED_ORIGINS`,
preserving existing entries. The frontend targets the dedicated `arcadia-demo`
Worker, not either existing `arcadia` project.
