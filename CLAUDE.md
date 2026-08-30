# Family Audiobook List

A tiny static web app that tracks a shortlist of audiobooks for two kids
(9 and 11). No build step, no server-side templating, no framework. The
frontend (`index.html` + `style.css` + `app.js`) is served as-is —
live at https://book-app.cleardirectionai-books.workers.dev (Cloudflare
Workers static assets), and optionally also via GitHub Pages; the data
lives in a Cloudflare Workers KV store, read and written through a small
Worker API — no login, no token, ever, from any device.

## The point of this app

The research happens in conversation with Claude. When that conversation
turns up a verdict on a book (age rating, whether it's agreed, a note on
tone), **call the Worker API directly and update the list** — don't ask
the user to copy it into the app by hand. That's the entire reason this
repo exists instead of a Google Doc.

## Editing the list

The Worker API is the source of truth — there's no `data.json` in this repo
anymore. Fetch the current list, edit the `books` array in memory keeping
the schema below, then PUT the whole thing back:

```bash
API=https://book-app-api.cleardirectionai-books.workers.dev/api/68440c445698532f8b3242b6b474c82a/books

# read
curl -s "$API"

# write (replaces the whole list)
curl -s -X PUT "$API" -H "Content-Type: application/json" --data @updated-books.json
```

A write is immediately visible to anyone with the page open (after their
next refresh) — no commit, no push, no build. The Worker's source lives in
`worker/src/index.js` in this repo (deploy with `cd worker && npx wrangler
deploy`, using a `CLOUDFLARE_API_TOKEN` with Workers Scripts + KV edit
permission) if it ever needs to change. `worker/test/` has an automated
test suite (`npm test` from `worker/`) plus a production smoke test
(`node test/persistence.smoke.mjs`) — run both after touching the Worker.
Redeploy the frontend with `./deploy-frontend.sh` (repo root) after
touching `index.html`/`style.css`/`app.js` — read the comment at the top
of that script first, it explains a real footgun in the deploy command it
wraps.

This URL is baked into `app.js` too — the long random path segment is the
only access control (unlisted-link model), so never present it to the user
as something they manage or need to remember.

## Schema

```jsonc
{
  "books": [
    {
      "id": "string, unique, stable — slugify the title if inventing one",
      "title": "string",
      "author": "string",
      "status": "suggested | age-checked | agreed | listened | already-read | uncertain",
      "ageRating": { "rating": "e.g. '9+'", "source": "e.g. 'Common Sense Media'" },
      "note": "short free text: tone, caveats, why it's on/off the list",
      "addedAt": "ISO 8601 timestamp",
      "updatedAt": "ISO 8601 timestamp"
    }
  ]
}
```

Status flow: `suggested` → `age-checked` → `agreed` → `listened`.
`already-read` and `uncertain` are bins, not steps — used respectively for
books already consumed elsewhere (so they stop being suggested) and books
whose status doesn't cleanly fit yet.

Always update `updatedAt` (ISO string, `new Date().toISOString()`
equivalent) when changing a book. Leave `addedAt` untouched after creation.

## Non-goals

No ratings/reviews, no library integration, no metadata fetching, no
multi-user accounts. Keep it to the three small frontend files plus the
one small Worker file (tests and deploy scripts are fine — they don't
ship to users). If a change would need a build step, a database beyond a
single KV blob, or a login flow, it's out of scope — reconsider before
adding it.
