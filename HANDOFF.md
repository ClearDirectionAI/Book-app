# Handoff: deploy the storage Worker

Delete this file once the step below is done.

The migration from the GitHub Contents API to Cloudflare Workers + KV is
written and committed: the Worker is in `worker/`, `app.js` talks to it,
and the GitHub token UI is gone. What's missing is the deploy itself —
the session that wrote this had no Cloudflare access (no Cloudflare MCP
tools registered, no `wrangler`, no account credentials), so it could not
create the KV namespace or push the Worker.

## What's left

Follow `worker/README.md`, which has the exact commands. In short:

1. `npx wrangler login` against the family Cloudflare account (free tier
   is plenty).
2. Generate the 32-hex path segment and put it in `worker/wrangler.toml`.
3. `npx wrangler kv namespace create BOOKS`, put the id in
   `worker/wrangler.toml`.
4. `npx wrangler deploy`.
5. Replace the `REPLACE-ME` / `REPLACE_WITH_32_HEX_PATH` placeholders in
   `API_URL` at the top of `app.js` with the deployed URL, then commit and
   push to `main`.
6. Seed KV with the current list (`curl -X PUT ... @data.json`).
7. Check the Pages site loads the list and that adding a book from a phone
   works with no setup, then delete this file.

Until step 5 lands, `app.js` shows a banner saying it has no Worker yet
rather than silently failing.

## Constraints (unchanged)

Free hosting only, works well on a phone, small enough to stay
comprehensible — this is a personal project for two kids' audiobook
picks, not a product.
