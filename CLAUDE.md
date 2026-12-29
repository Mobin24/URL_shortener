# URL Shortener

Self-hosted URL shortener: Fastify + TypeScript API, PostgreSQL, React UI, run
locally with Docker Compose.

`PLAN.md` holds the data model, routes, design decisions and phase checklist.
Read it before starting a feature. If a change contradicts it, say so and update
the plan in the same change.

## Commands

First time: `pnpm install`, then copy `.env.example` to `.env` and change the password.
pnpm downloads the Node.js version pinned in `package.json`.

- `docker compose up -d db`: start PostgreSQL; `pnpm dev` and the tests need it
- `docker compose up -d --build --wait`: the whole app in Docker, on port 3010
- `pnpm dev`: API and web UI with reload; open http://localhost:5173/app/
- `pnpm test`: all tests; `pnpm test test/links.test.ts` for one file
- `pnpm build`, then `pnpm test:e2e`: the browser test, in the installed Google Chrome
- `pnpm lint`, `pnpm typecheck`: run both, plus tests, before calling work done
- `pnpm format`: apply Biome formatting
- `pnpm db:generate`: create a migration after editing `src/server/db/schema.ts`
- `pnpm db:migrate`: apply migrations
- `node --test .claude/hooks/guard-git.test.mjs`: run after editing the git guard

## Do not code from memory

- Before using a library API, look it up for the installed version with the
  Context7 MCP tools (`resolve-library-id`, then `query-docs`). If Context7 has
  nothing useful, read the library's official site.
- If the docs do not confirm something, say it is unverified.
- Put source links in the pull request, not in code comments, unless the code
  would be puzzling without one.
- Never put secrets, personal data or project code in a Context7 query.

## Skills

Load the matching skill before starting that kind of work:

| Work                           | Skill                               |
| ------------------------------ | ----------------------------------- |
| Any library code               | `source-driven-development`         |
| Any feature or bug fix         | `test-driven-development`, `vitest` |
| API routes, plugins            | `fastify-best-practices`            |
| Schema, queries, migrations    | `supabase-postgres-best-practices`  |
| Accounts, sessions, user input | `security-and-hardening`            |
| Web UI                         | `frontend-design`                   |
| `Dockerfile`                   | `docker-build-strategies`           |
| `.github/workflows/`           | `github-actions-hardening`          |
| Before saying anything is done | `verification-before-completion`    |

If a skill disagrees with this file or `PLAN.md`, this file and the plan win. The
Postgres skill's Supabase-only advice, such as row-level security, does not apply.

## Rules

- Use pnpm, never npm or yarn.
- `buildApp(config, db)` must not listen on a port or read `process.env`. Only
  `config.ts` reads the environment.
- Never edit a migration that is on `main`. Change the schema and generate a new one.
- Every query for a user's links or stats filters by `user_id`. Someone else's
  link is a 404.
- Rely on database constraints for uniqueness, not a check before the insert.
- Register `/:code` so it cannot shadow other routes. A new top-level path must
  also be added to the reserved alias list.
- Do not store or log IP addresses, raw user agents, full referrers, passwords or
  session tokens.
- Redirects are 302, never 301.
- The server never fetches user-supplied URLs.
- Ask before adding a runtime dependency that `PLAN.md` does not name.

## Tests

Test behaviour through HTTP with `app.inject()` against real PostgreSQL. Do not
mock the database. Unit-test only pure functions in `src/server/lib/`. A bug fix
starts with a test that fails.

## Git

- The repository is public. Check the staged diff for secrets and personal data
  before every commit.
- Work on a branch named like `feat/phase-3-links` or `fix/expired-redirect`.
  Never push to `main`.
- Use Conventional Commits: `feat(links): add custom aliases`. Types: `feat`,
  `fix`, `test`, `docs`, `refactor`, `chore`, `ci`.
- One pull request per phase. Only the user merges.
- `.claude/hooks/guard-git.mjs` blocks force pushes, pushes to `main`, merges and
  commands that discard work. The one exception is the first push of `main` to a
  repository with no branches. If it blocks something, ask; do not work around it.
