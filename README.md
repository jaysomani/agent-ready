# Agent Ready

[![CI](https://github.com/jaysomani/agent-ready/actions/workflows/ci.yml/badge.svg)](https://github.com/jaysomani/agent-ready/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/agent-ready)](https://www.npmjs.com/package/agent-ready)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/jaysomani/agent-ready/blob/main/LICENSE)

Can AI agents actually use your website? Agent Ready sends a browser agent through three flows (find pricing, sign up, add to cart or start a trial) and gives the site a score out of 100, with the step where the agent got stuck and a replay of every failure.

Sign-up and trial forms are filled but never submitted: every form post is blocked in the browser. Captchas and bot protection are reported as findings, never bypassed.

![A report: the agent got past a full-screen cookie banner, which counts as a blocker](https://raw.githubusercontent.com/jaysomani/agent-ready/main/docs/report.png)

## Run it locally (CLI)

```bash
npx agent-ready scan yoursite.com
npx playwright install chromium   # first time only
```

Providers (the model that drives the browser):

| `--provider` | Needs | Default model |
|---|---|---|
| `claude-cli` (default) | Claude Code installed and logged in (`claude` on PATH, or set `AGENTREADY_CLAUDE_BIN`) | `haiku` |
| `anthropic` | `ant auth login`, or `ANTHROPIC_API_KEY` | `claude-opus-5-5` (pass `--model claude-haiku-5-5` for a cheaper first pass) |
| `heuristic` | nothing: rule-based, for tests and smoke checks | none |

Other options: `--tasks find-pricing,sign-up,add-to-cart`, `--attempts 3`, `--max-steps 30`, `--out ./agent-ready-report`, `--json`, `--headed`, `--min-score 70` (exit code 1 below that, for CI).

The report folder holds `report.html`, `report.json` and per-attempt screenshots and videos.

## Scoring

- **Completion (60)**: share of attempts that reached the goal, checked on the page itself.
- **Efficiency (20)**: steps against a human baseline (pricing 2, sign-up 4, cart or trial 3).
- **Blockers (20)**: captcha −8, cookie wall −4, pop-up with no close button −4, unlabeled buttons up to −4.

Each blocker in `report.json` carries the URL and a snippet of what triggered it.

## Hosted version

```
apps/web      Nuxt site: URL input, live status, report pages, leaderboard, badge, OG images, waitlist, stats
apps/worker   polls for queued scans, runs them, uploads replays, renders OG images
packages/core runner, agent loop, providers, scoring (shared by CLI and worker)
packages/store database (Appwrite TablesDB or Postgres), file storage (Appwrite, S3 or disk), SSRF guard
packages/cli  the npm CLI (bundles core)
fixtures      small test websites with known problems
```

Start everything with Docker (Postgres, an S3 mock, web on :3000, worker):

```bash
cp .env.example .env    # set ANTHROPIC_API_KEY, ADMIN_TOKEN, SITE_URL
docker compose up --build
```

### On Appwrite

The web app runs on Appwrite Sites, data lives in TablesDB and files in Appwrite Storage. The worker needs a real browser, so it runs on your own server (for example a small EC2 box) and talks to Appwrite with an API key.

1. Create a project and an API key with the scopes `databases.read`, `databases.write`, `tables.read`, `tables.write`, `columns.read`, `columns.write`, `indexes.read`, `indexes.write`, `rows.read`, `rows.write`, `buckets.read`, `buckets.write`, `files.read`, `files.write`.
2. Create the database, tables and bucket: `APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... npm run appwrite:setup`
3. Site: connect this repo in **Sites**, framework Nuxt, root directory `./`, install `npm ci`, build `npm run build && npm run build --workspace @agentready/web`, output `./apps/web/.output`, Node 22. Add the `APPWRITE_*` and `NUXT_*` variables below.
4. Worker: on your server, set the same `APPWRITE_*` variables and run `npm run start -w apps/worker`.

Each empty check for new scans is one database read, so raise `POLL_SECONDS` if reads matter to you. Run one worker per project.

Load the hand-run launch results into the leaderboard:

```bash
npm run import -w apps/worker -- ../../launch-results   # uses the same APPWRITE_* or DATABASE_URL settings
```

Admin stats: `curl -H "Authorization: Bearer $ADMIN_TOKEN" $SITE_URL/api/admin/stats` (page views, scans, waitlist size, model cost per scan).

### Settings

| Variable | Where | Default |
|---|---|---|
| `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY` | web, worker | when set, Appwrite is used instead of Postgres |
| `APPWRITE_DATABASE_ID`, `APPWRITE_BUCKET_ID` | web, worker | `agentready`, `files` |
| `DATABASE_URL` | web, worker | required without Appwrite |
| `S3_BUCKET`, `S3_ENDPOINT`, AWS credentials | web, worker | Appwrite Storage, or local disk under `.data/files` |
| `PROVIDER`, `MODEL`, `ANTHROPIC_API_KEY` | worker | `claude-cli` |
| `ATTEMPTS`, `MAX_STEPS`, `CONCURRENCY` | worker | 3, 30, 2 |
| `POLL_SECONDS`, `STALE_MINUTES` | worker | 15, 45 (a scan running longer is retried once, then failed) |
| `BLOCK_PRIVATE_NETWORK` | worker | `true`: the browser cannot reach internal addresses |
| `NUXT_PUBLIC_SITE_URL` | web | `http://localhost:3000` |
| `NUXT_ADMIN_TOKEN` | web | empty: stats disabled |
| `NUXT_FREE_SCANS_PER_DAY` | web | 5 per IP |
| `NUXT_CACHE_HOURS` | web | 24 |
| `NUXT_LEADERBOARD_HIDDEN` | web | empty; comma list of hosts to keep off the home page and leaderboard |
| `NUXT_PUBLIC_REPO_URL` | web | empty: hides the GitHub link |
| `NUXT_PUBLIC_HOSTED_BY_NAME`, `NUXT_PUBLIC_HOSTED_BY_URL` | web | empty: no "Hosted on" line in the footer |
| `ALLOW_PRIVATE_URLS` | web | `false`; only for local tests |

## Development

Node 20 runs the core, CLI and worker; the Nuxt app needs Node 22+.

```bash
npm install && npx playwright install chromium
npm run build
npm test                    # unit tests + scans of the fixture sites
./scripts/e2e-docker.sh     # full stack in Docker: scan, report, files, cache, rate limit, admin
E2E_BACKEND=appwrite ./scripts/e2e-docker.sh   # same, against the project in .env.appwrite
./scripts/run-launch-set.sh # scan the sites in scripts/launch-sites.txt into launch-results/
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately: [SECURITY.md](SECURITY.md).

## License

MIT, see [LICENSE](LICENSE).
