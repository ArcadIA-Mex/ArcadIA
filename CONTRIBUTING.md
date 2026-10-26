# Contributing

## Branches

- `staging` is the working branch and GitHub's default. Every change reaches it through a pull request, and it deploys to staging.arcadialearning.org.
- `main` holds the original Expo app and is only updated from `staging` (the `enforce-staging-to-main` workflow blocks anything else).
- Name branches `type/short-name`, using the same types as commits: `feat/teacher-attention`, `fix/csv-escaping`, `chore/remove-junk`.

## Commits and PR titles

Use [Conventional Commits](https://www.conventionalcommits.org): `type(scope): summary`, in the imperative and lower case.

- Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `ci`, `build`, `style`, `revert`
- Scopes: `web`, `backend`, `ci`, `docs` (optional)
- Examples: `feat(web): add the school setup checklist`, `fix(backend): escape formulas in CSV exports`

The `PR conventions` check fails a PR whose title or commits don't follow this.

## Pull requests

1. Keep each PR to one purpose (a feature, a fix, a refactor, a chore). Small PRs get reviewed faster.
2. Fill in the template: what and why, user story, acceptance criteria, screenshots for UI changes, how you tested it, and deploy notes such as migrations.
3. CODEOWNERS requests the other maintainer as reviewer. **The reviewer approves and merges; nobody merges their own PR.**
4. Don't merge while `CI required` is red.
5. After a merge that adds a migration, run `bun run db:migrate` against the staging database.

## Checks to run locally

```bash
cd web && npm run typecheck && npm run lint && npm test && npm run e2e
cd backend && bun run typecheck && bun test
```
