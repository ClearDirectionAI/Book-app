# Family Audiobook List

A tiny static web app that tracks a shortlist of audiobooks for two kids
(9 and 11). No build step, no server, no framework. The data lives in
`data.json` in this repo; the app is `index.html` + `style.css` + `app.js`,
served as-is via GitHub Pages.

## The point of this app

The research happens in conversation with Claude. When that conversation
turns up a verdict on a book (age rating, whether it's agreed, a note on
tone), **edit `data.json` directly and commit** — don't ask the user to
copy it into the app by hand. That's the entire reason this repo exists
instead of a Google Doc.

## Editing data.json

Edit the file, keep the schema below, then:

```
git add data.json
git commit -m "..."
git push origin main
```

The web app reads this file live (via the GitHub API), so a push is
immediately visible to anyone with the page open (after their next
refresh).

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
multi-user accounts. Keep it to this one file's worth of data and three
small frontend files. If a change would need a build step, a database, or
a login flow, it's out of scope — reconsider before adding it.
