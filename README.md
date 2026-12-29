# URL Shortener

A small URL shortener you run yourself. Sign in, paste a long address, and get a
short link such as `http://localhost:3010/handbook`. You can choose the name, set a
date when the link stops working, and see how often it is clicked.

It runs on one computer with Docker Compose. Your links and statistics stay in your
own database.

![The dashboard: a box for a long address, and a list of short links](docs/dashboard.png)

- [Features](#features)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Backup and restore](#backup-and-restore)
- [Architecture](#architecture)
- [API](#api)
- [Security and privacy](#security-and-privacy)
- [Development](#development)
- [Limits](#limits)

## Features

- **Short links** with a random 7-character code, or a name you choose
- **Expiry dates** that you can move or remove later
- **Click statistics**: clicks per day, the sites people came from, and browsers
- **A web UI** that works with a keyboard and on a phone
- **Accounts**, with the option to close sign-up once you have yours
- **Little personal data**: visitors' IP addresses are never stored or logged

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) with Compose, and Git.

```sh
git clone https://github.com/Mobin24/URL_shortener.git
cd URL_shortener
cp .env.example .env
```

Open `.env` and set `POSTGRES_PASSWORD`. Use only letters and digits, because it
becomes part of a URL. `openssl rand -hex 24` prints a good one. Then start the app:

```sh
docker compose up -d --wait
```

Open <http://localhost:3010> and create your account. After that, you can put
`ALLOW_SIGNUP=false` in `.env` and run the same command again to close sign-up.

| To | Run |
| --- | --- |
| See the logs | `docker compose logs -f app` |
| Stop the app and keep your links | `docker compose down` |
| Update, after making a backup | `git pull`, then `docker compose up -d --build --wait` |

`docker compose down -v` also deletes the database, with every link in it.

## Configuration

Set these in `.env`. Only the password is required.

| Variable | Default | Meaning |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | none | Database password. It is saved when the database is first created, so changing it here later is not enough |
| `PORT` | `3010` | Port on your computer |
| `BASE_URL` | `http://localhost:3010` | The address people open, without a path. Short links start with it, and only pages from it can sign in or make changes. Under Docker, the default follows `PORT` |
| `ALLOW_SIGNUP` | `true` | `false` refuses new accounts |
| `TRUST_PROXY` | `false` | `true` only behind a reverse proxy, so that rate limits see each visitor's address |
| `LOG_LEVEL` | `info` | `trace`, `debug`, `info`, `warn`, `error`, `fatal` or `silent` |
| `DATABASE_URL`, `HOST` | see `.env.example` | Used only without Docker |

## Backup and restore

Make a backup while the app runs:

```sh
docker compose exec -T db pg_dump -U shortener -Fc shortener > backup.dump
```

It contains email addresses and password hashes, so keep it private.

To restore it, on this computer or a new one, load it into an empty database.
**This replaces everything in the current database.**

```sh
docker compose stop app
docker compose up -d --wait db
docker compose exec db dropdb -U shortener --if-exists --force shortener
docker compose exec db createdb -U shortener shortener
docker compose exec -T db pg_restore -U shortener -d shortener --exit-on-error < backup.dump
docker compose up -d --wait
```

## Architecture

One Node.js process serves the web UI, the API and the redirects, and keeps
everything in PostgreSQL. All three share one address, so the browser needs no
cross-origin access.

```mermaid
flowchart LR
  owner([You]) -->|"web UI and API"| app
  visitor([Visitor]) -->|"short link"| app
  subgraph compose ["Docker Compose"]
    app["app<br>Fastify on Node.js"]
    migrate["migrate<br>runs once, then exits"]
    db[("db<br>PostgreSQL 18")]
    volume[["db-data volume"]]
    app --> db
    migrate --> db
    db --- volume
  end
```

Compose starts `db`, waits until it is healthy, and runs `migrate` to create or update
the tables. It starts `app` only if that worked. Both come from the same `Dockerfile`
and differ only in the command. The published ports accept connections from your own
computer only.

| Part | Choice |
| --- | --- |
| Server | Fastify 5, TypeScript, Node.js 26 |
| Validation | TypeBox schemas, which also give the types |
| Database | PostgreSQL 18, through Drizzle and `pg` |
| Web UI | React, built with Vite |
| Tests | Vitest against a real PostgreSQL, Playwright in a real browser |

### Following a short link

```mermaid
sequenceDiagram
  participant V as Visitor
  participant A as app
  participant D as PostgreSQL
  V->>A: GET /handbook
  A->>D: Find the code
  D-->>A: Link, or nothing
  alt active
    A-->>V: 302 to the long address
    A-)D: Save the click
  else unknown code
    A-->>V: 404
  else expired or deleted
    A-->>V: 410
  end
```

- The click is saved after the answer is sent, so nobody waits for it. If saving
  fails, the redirect has still worked and the failure is logged.
- The redirect is a `302` with `Cache-Control: no-store`. Browsers remember a `301`,
  which would hide repeat clicks and keep expired links working.
- On shutdown, the app finishes open requests and unsaved clicks before it closes
  the database connections.
- If the database goes away, requests that need it get a `503`. The app recovers by
  itself when the database is back.

### Data model

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ links : owns
  links ||--o{ clicks : receives
  users {
    bigint id PK
    text email UK
    text password_hash
    timestamptz created_at
  }
  sessions {
    text token_hash PK
    bigint user_id FK
    timestamptz created_at
    timestamptz expires_at
  }
  links {
    bigint id PK
    bigint user_id FK
    text code UK
    text target_url
    timestamptz created_at
    timestamptz expires_at "empty if it never expires"
    timestamptz deleted_at "empty unless deleted"
  }
  clicks {
    bigint id PK
    bigint link_id FK
    timestamptz clicked_at
    text referrer_host "empty if unknown"
    text browser
  }
```

A deleted link keeps its row, so nobody can take over a code that was already
shared. The database itself guarantees that codes and emails are unique, even when
two requests arrive at once.

### Code layout

```
src/server/       the server
  index.ts        starts it and handles shutdown
  app.ts          puts the routes together
  config.ts       reads and checks the settings
  migrate.ts      applies migrations, then exits
  sessions.ts     sign-in cookies
  clicks.ts       saves clicks in the background
  routes/         one file per group of routes
  db/             tables and connection
  lib/            small functions: codes, URLs, passwords, browser names
src/web/          the web UI: pages/, components/, api.ts, router.tsx
migrations/       SQL files, applied in order
test/, e2e/       API tests and the browser test
```

[PLAN.md](PLAN.md) records the design decisions and the reasons for them.

## API

The web UI uses this JSON API. Signing in sets a `session` cookie. Requests that
change something must also send an `Origin` header equal to `BASE_URL`, which
browsers do by themselves.

| Method and path | Sign-in | Purpose |
| --- | --- | --- |
| `POST /api/auth/signup` | no | Create an account and sign in: `email`, `password` |
| `POST /api/auth/login` | no | Sign in: `email`, `password` |
| `POST /api/auth/logout` | yes | Sign out |
| `GET /api/auth/me` | yes | The current user |
| `POST /api/links` | yes | Create a link: `targetUrl`, optional `alias` and `expiresAt` |
| `GET /api/links?limit=20&before=id` | yes | Your links, newest first, with click totals |
| `PATCH /api/links/:id` | yes | Change `targetUrl` or `expiresAt`; `null` removes the expiry |
| `DELETE /api/links/:id` | yes | Delete a link |
| `GET /api/links/:id/stats?days=30` | yes | Clicks per day (UTC), referrers and browsers |
| `GET /:code` | no | Follow a short link |
| `GET /healthz` | no | The process is up |
| `GET /readyz` | no | The database answers too |

For example, with `curl`:

```sh
curl -c cookies.txt -H 'Origin: http://localhost:3010' -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"your password"}' \
  http://localhost:3010/api/auth/login

curl -b cookies.txt -H 'Origin: http://localhost:3010' -H 'Content-Type: application/json' \
  -d '{"targetUrl":"https://example.com/a/long/page","alias":"my-page"}' \
  http://localhost:3010/api/links
```

Errors look like this:

```json
{ "statusCode": 409, "error": "Conflict", "message": "This alias is already taken" }
```

## Security and privacy

- Passwords are hashed with scrypt and a separate salt for each user. Session
  tokens are random, and only their SHA-256 hash is stored.
- Someone else's link answers `404`, as if it did not exist.
- Sign-up, login and link creation are rate limited per address.
- Links can lead only to `http` and `https` addresses. The server never opens them.
- A content security policy lets the web UI load only its own files.
- The app's container runs as an ordinary user, with a read-only file system and no
  extra system privileges.
- For each click, the app stores the time, the host name of the referring site and
  the browser's name. It never stores or logs IP addresses, full referrers or raw
  user agents.

## Development

You need [pnpm](https://pnpm.io/installation), which downloads the right Node.js
version, and Docker for the database.

```sh
pnpm install
cp .env.example .env    # change the password in both places
docker compose up -d --wait db
pnpm db:migrate
pnpm dev                # open http://localhost:5173/app/
```

If the app is also running in Docker, run `docker compose stop app` first, because
both use port 3010.

| Command | Purpose |
| --- | --- |
| `pnpm test` | API tests. Each file gets its own temporary database |
| `pnpm build`, then `pnpm test:e2e` | Browser test on the production build. Needs Google Chrome |
| `pnpm lint`, `pnpm typecheck` | Checks |
| `pnpm format` | Format the code |
| `pnpm db:generate` | Create a migration after changing `src/server/db/schema.ts` |

GitHub Actions runs the checks and tests on every pull request, and starts the whole
Docker stack.

## Limits

This is made for one person on one computer. There is no password reset, because
that needs an email provider. Putting it on the internet would need HTTPS through a
reverse proxy, and protection against people hiding phishing links behind your
domain. Run only one copy of the app, because rate limits are kept in memory.

## License

[MIT](LICENSE)
