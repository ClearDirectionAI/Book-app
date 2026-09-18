# Family Audiobook List

A small, phone-friendly list of audiobook candidates for two kids, tracked
through a status flow: **suggested → age-checked → agreed → listened**,
with `already-read` and `uncertain` bins alongside.

No build step, no accounts, nothing to log into on any device. The page is
three static files (`index.html`, `style.css`, `app.js`) served by GitHub
Pages; the list itself lives in Cloudflare Workers KV, behind a small
Worker in [`worker/`](./worker). Open the page, add a book, done —
on any phone, with no setup.

Editing by asking Claude means asking it to call the Worker's API — see
[`CLAUDE.md`](./CLAUDE.md).

## Setup

**1. Deploy the storage Worker** — see [`worker/README.md`](./worker/README.md).
That creates the KV namespace, deploys the Worker, and gives you the API URL
to paste into `app.js`.

**2. Turn on GitHub Pages for this repo**
Settings → Pages → Source: "Deploy from a branch" → Branch: `main`, folder
`/ (root)` → Save. GitHub publishes the site at
`https://cleardirectionai.github.io/book-app/` within a minute or two.

That's all of it. There's no step three, and nothing to repeat per device.

## Notes on the setup

- **Treat both URLs as unlisted, not private.** The repo is public (free
  GitHub Pages requires it), and the Worker API is deliberately open: anyone
  who knows its URL can read and replace the list. The URL is long and random
  so nobody will guess it, but it's visible in `app.js` to anyone who looks.
  That's the right trade for a list of kids' audiobooks and the wrong one for
  anything you'd mind a stranger editing. To rotate it, see the security
  section of [`worker/README.md`](./worker/README.md).
- **Two people can edit.** If you both save near the same moment, the second
  save says the list changed and reloads the latest version rather than
  overwriting it — just redo that one edit.
- **KV is the source of truth.** [`data.json`](./data.json) is only the
  snapshot the list was seeded from, kept for reference; nothing reads it at
  runtime, and it is not updated as the list changes.
