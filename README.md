# Family Audiobook List

A small, phone-friendly list of audiobook candidates for two kids, tracked
through a status flow: **suggested → age-checked → agreed → listened**,
with `already-read` and `uncertain` bins alongside.

No server to run, no build step, no accounts to log into — viewing and
editing both work from any device with zero setup. The frontend is three
static files (`index.html`, `style.css`, `app.js`); the list itself lives
in a Cloudflare Workers KV store behind a small Worker API (`worker/`).
Editing by asking Claude just means having a session call that API
directly — see [`CLAUDE.md`](./CLAUDE.md).

## Live right now

**https://book-app.cleardirectionai-books.workers.dev**

That's the frontend, hosted on Cloudflare Workers static assets — no login,
for you or anyone else with the link. GitHub Pages (below) is a second,
optional hosting path for the same three files.

## Turning on GitHub Pages too (optional)

Settings → Pages → Source: "Deploy from a branch" → Branch: `main`, folder
`/ (root)` → Save. GitHub will publish the site at
`https://cleardirectionai.github.io/book-app/` within a minute or two.

## Redeploying

**Frontend** (after editing `index.html`/`style.css`/`app.js`):

```
CLOUDFLARE_API_TOKEN=... ./deploy-frontend.sh
```

Read the comment at the top of that script before changing how it deploys
— the naive `wrangler pages deploy .` command will publish your entire
working directory, `.git` included, to the public internet.

**Worker API** (after editing `worker/src/index.js`):

```
cd worker
CLOUDFLARE_API_TOKEN=... npx wrangler deploy   # needs Workers Scripts + KV edit permission
```

`worker/wrangler.toml` points it at its existing KV namespace, so a
redeploy doesn't lose data.

## Running the tests

All of it needs `CLOUDFLARE_API_TOKEN` in the environment (a real local
`wrangler dev` is used, not a mock — it needs your account to resolve the
KV binding even for purely local runs).

```
cd worker && npm test                     # Worker unit/integration tests (local, fast)
node test/persistence.smoke.mjs           # hits the REAL production Worker; snapshots
                                           # and restores its data automatically
cd ../tests && npm install && npm test    # browser E2E tests (Playwright + local wrangler dev,
                                           # no external network — first run needs `npm install`)
```

## Notes on the setup

- The repo is public, because free GitHub Pages requires that. `app.js`
  contains the Worker's URL, including a long random path segment that is
  the only thing standing between "anyone" and editing the list —
  equivalent to an unlisted-link security model. Treat that URL like a
  shared secret if you ever see it, but it's not something you need to
  manage day to day.
- Two people can edit at once; the last write wins (no conflict
  detection), since a KV blob has no history the way a git commit does.
