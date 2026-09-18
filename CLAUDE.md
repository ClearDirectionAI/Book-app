# Family Audiobook List

A tiny static web app that tracks a shortlist of audiobooks for two kids
(9 and 11). No build step, no framework, no accounts. The app is
`index.html` + `style.css` + `app.js`, served as-is via GitHub Pages; the
list itself lives in Cloudflare Workers KV behind a small Worker in
`worker/`.

## The point of this app

The research happens in conversation with Claude. When that conversation
turns up a verdict on a book (age rating, whether it's agreed, a note on
tone), **write it to the list yourself via the Worker API** — don't ask
the user to copy it into the app by hand. That's the entire reason this
repo exists instead of a Google Doc.

## Editing the list

KV is the source of truth. Don't edit `data.json` — it's a stale snapshot
of what the list was seeded with, kept for reference only. Nothing reads
it at runtime, so committing to it changes nothing anyone sees.

The API URL is the `API_URL` constant at the top of `app.js`. It needs no
auth, so a plain read-modify-write with `curl` is the whole workflow:

```bash
API=$(grep -o "https://[^']*" app.js | head -1)

# Read
curl -s "$API"        # -> { "revision": 7, "books": [...] }

# Write the whole list back, including the revision you just read
curl -s -X PUT -H 'Content-Type: application/json' \
  --data-binary @updated.json "$API"
```

Writes replace the entire list, so always read first and send the full
array back. Include the `revision` you read and the Worker returns `409`
instead of clobbering a concurrent edit from the phone app; omit it to
force the write. No commit or push is involved — a write is live for
anyone with the page open (after their next refresh).

Treat the API URL as an unlisted link: it's the only thing keeping
strangers off the list, so don't paste it anywhere public.

## Schema

The Worker stores `{ "revision": <int>, "books": [...] }`; `revision` is
its own, and every book looks like:

```jsonc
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
```

Status flow: `suggested` → `age-checked` → `agreed` → `listened`.
`already-read` and `uncertain` are bins, not steps — used respectively for
books already consumed elsewhere (so they stop being suggested) and books
whose status doesn't cleanly fit yet.

Always update `updatedAt` (ISO string, `new Date().toISOString()`
equivalent) when changing a book. Leave `addedAt` untouched after creation.

The Worker rejects writes that break this shape — a missing `id` or
`title`, a duplicate `id`, or an unknown `status` — so a `400` means the
payload is wrong, not that the service is down.

## Non-goals

No ratings/reviews, no library integration, no metadata fetching, no
multi-user accounts, no login flow. Keep it to this one list's worth of
data, three small frontend files, and one small Worker. If a change would
need a build step, a real database, or auth, it's out of scope —
reconsider before adding it.
