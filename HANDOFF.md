# Handoff: move storage to Cloudflare Workers + KV

This file is a task brief for whichever Claude session picks this up next.
Delete this file once the task below is done and committed.

## Context

This repo is a family audiobook tracker: a static page (`index.html`,
`style.css`, `app.js`) plus a `data.json` file holding the list. See
`CLAUDE.md` for the data schema and the app's purpose/non-goals, and
`README.md` for current setup instructions — both will need updating as
part of this task.

**Current state:** the app reads/writes `data.json` via the GitHub
Contents API, gated by a personal access token the user pastes into a
Settings dialog once per device (stored in localStorage).

## The task

Replace that backend with a Cloudflare Worker + KV store, so there are
**zero auth steps ever**, for viewing or editing, from any device.

1. Use the Cloudflare MCP tools (the `cloudflare/skills` plugin — its MCP
   servers should register at session start; complete the OAuth sign-in
   if prompted on first Cloudflare tool use) to create a Workers KV
   namespace and deploy a Worker that:
   - Stores the book list as one JSON blob in KV.
   - Exposes a fully public, unauthenticated HTTP API: `GET` to read the
     list, `POST`/`PUT` to replace it.
   - Sets `Access-Control-Allow-Origin: *` on every response (the
     frontend is on GitHub Pages, a different origin).
   - Uses a long random, unguessable path segment (e.g.
     `/api/<32-hex-chars>/books`) instead of a plain `/api/books` path —
     this is the only protection against randoms editing the list,
     equivalent to an unlisted-link security model. Never surface this
     URL to the user as something they manage; it's baked into the app.

2. Update `app.js` to call that Worker URL instead of `api.github.com`,
   and **delete the Settings dialog / token UI entirely** from
   `index.html` and `app.js` — no longer needed.

3. Update `README.md` to remove the "create a token" setup step, and
   update `CLAUDE.md` so future Claude sessions know to edit the list by
   calling the Worker's API directly (curl/HTTP), not by committing
   `data.json` (KV becomes the source of truth; `data.json` in the repo
   can go, or stay as a stale reference — keep it comprehensible either
   way).

4. Delete this file (`HANDOFF.md`) once done.

## Data schema (unchanged)

```json
{ "books": [
  { "id": "slug", "title": "", "author": "", "status": "suggested|age-checked|agreed|listened|already-read|uncertain",
    "ageRating": { "rating": "", "source": "" }, "note": "", "addedAt": "ISO", "updatedAt": "ISO" }
]}
```

Status flow: suggested → age-checked → agreed → listened, plus
`already-read` and `uncertain` as bins (not steps).

## Constraints

Free hosting only, works well on a phone, small enough to stay
comprehensible — this is a personal project for two kids' audiobook
picks, not a product. No recommendations/ratings/library-integration
features — just the record.

Commit and push the app changes to `main` when done, and report the
final Worker URL and Pages URL back to the user.
