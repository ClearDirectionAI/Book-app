# Family Audiobook List

A small, phone-friendly list of audiobook candidates for two kids, tracked
through a status flow: **suggested → age-checked → agreed → listened**,
with `already-read` and `uncertain` bins alongside.

No server to run, no build step, no accounts to log into — viewing and
editing both work from any device with zero setup. The frontend is three
static files (`index.html`, `style.css`, `app.js`) served by GitHub Pages;
the list itself lives in a Cloudflare Workers KV store behind a small
Worker API (`worker/`). Editing by asking Claude just means having a
session call that API directly — see [`CLAUDE.md`](./CLAUDE.md).

## One-time setup

**1. Turn on GitHub Pages for this repo**
Settings → Pages → Source: "Deploy from a branch" → Branch: `main`, folder
`/ (root)` → Save. GitHub will publish the site at
`https://cleardirectionai.github.io/book-app/` within a minute or two.

That's it — no tokens, no accounts. The Worker API is already deployed and
its URL is baked into `app.js`.

## If the Worker ever needs redeploying

```
cd worker
npx wrangler deploy   # needs CLOUDFLARE_API_TOKEN with Workers Scripts + KV edit permission
```

`worker/wrangler.toml` points it at its existing KV namespace, so a
redeploy doesn't lose data.

## Notes on the setup

- The repo is public, because free GitHub Pages requires that. `app.js`
  contains the Worker's URL, including a long random path segment that is
  the only thing standing between "anyone" and editing the list —
  equivalent to an unlisted-link security model. Treat that URL like a
  shared secret if you ever see it, but it's not something you need to
  manage day to day.
- Two people can edit at once; the last write wins (no conflict
  detection), since a KV blob has no history the way a git commit does.
