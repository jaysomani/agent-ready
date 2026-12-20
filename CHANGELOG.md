# Changelog

All notable changes to this project are listed here. Versions follow [semver](https://semver.org).

## 0.1.0 (unreleased)

First public version.

- `agent-ready scan <url>` CLI: a browser agent tries to find pricing, sign up, and add to cart or start a trial, and scores the site out of 100
- Providers: Claude Code CLI, Anthropic API, and a rule-based one for tests
- Finds captchas, bot walls, cookie walls, modal traps and unlabeled buttons
- Forms are never submitted; captchas are never bypassed
- HTML report with screenshots and replays of failed attempts; `--min-score` for CI
- Hosted version: Nuxt site, worker, leaderboard, badges, preview images; runs on Appwrite or Postgres + S3
