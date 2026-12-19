# Contributing

Thanks for helping. Bug reports, new blocker checks and fixes to the agent loop are all welcome.

## Set up

```bash
npm install
npx playwright install chromium
npm run build
npm test
```

The Nuxt app in `apps/web` needs Node 22 or newer. The rest runs on Node 20.

## Before you open a pull request

- Keep it small: one fix or feature per pull request.
- Add a test. If the agent got something wrong on a real site, add a small page under `fixtures/sites/` that reproduces it, and a test in `packages/core/test/fixtures.test.ts`.
- Run `npm test`. For changes to the web app or worker, also run `./scripts/e2e-docker.sh`.

## Ground rules for the agent

- Never submit sign-up, login or payment forms on real sites.
- Never try to get past captchas or bot protection. Report them as blockers.
- Every blocker must carry evidence (URL and a snippet), so site owners can check it.

## License

By contributing you agree that your contribution is licensed under the MIT License in `LICENSE`.
