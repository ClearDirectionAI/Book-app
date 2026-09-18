# Storage Worker

The list lives in Cloudflare Workers KV. This Worker is the only thing that
touches it; the page (`../index.html`) talks to this Worker over plain HTTP
with no auth at all.

## Deploying it (one-time)

Needs a free Cloudflare account and `npx wrangler login`.

**1. Pick the secret path segment**

```
node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
```

Put that value in `wrangler.toml` under `[vars] API_PATH`. It is the entire
protection on this API — see "Security model" below.

**2. Create the KV namespace**

```
npx wrangler kv namespace create BOOKS
```

Copy the printed namespace id into `wrangler.toml` under `[[kv_namespaces]]`.

**3. Deploy**

```
npx wrangler deploy
```

Wrangler prints the Worker URL, e.g.
`https://book-app-storage.<your-subdomain>.workers.dev`.

**4. Point the app at it**

Set `API_URL` at the top of `../app.js` to
`https://book-app-storage.<your-subdomain>.workers.dev/api/<API_PATH>/books`,
then commit and push — GitHub Pages picks it up.

**5. Seed it with the current list**

```
curl -X PUT -H 'Content-Type: application/json' \
  --data-binary @../data.json \
  "https://book-app-storage.<your-subdomain>.workers.dev/api/<API_PATH>/books"
```

After that, KV is the source of truth and `../data.json` is just a stale
snapshot of how the list started.

## The API

| Method     | Path                     | Body                       | Response                  |
| ---------- | ------------------------ | -------------------------- | ------------------------- |
| `GET`      | `/api/<API_PATH>/books`  | —                          | `{ revision, books: [] }` |
| `PUT`/`POST` | `/api/<API_PATH>/books` | `{ revision?, books: [] }` | `{ revision, books: [] }` |

Writes replace the whole list. Include the `revision` you last read to get a
`409` (with the current list in the body) instead of clobbering someone else's
concurrent edit; omit it to force an overwrite.

The Worker rejects a body that isn't `{ books: [...] }`, books missing an `id`
or `title`, duplicate ids, unknown statuses, more than 500 books, or a body
over 256 KB. Every response — including errors — carries
`Access-Control-Allow-Origin: *`, because the page is served from a different
origin (GitHub Pages).

## Security model

This is an unlisted-link model, deliberately: no accounts, no tokens, nothing
to set up on a new phone. Anyone who learns the URL can read *and* replace the
list, and the URL is visible in `../app.js` — which is both a public repo and
public JavaScript served to every visitor. It is not a secret, just an address
nobody is likely to guess.

That is a fine trade for a family shortlist of audiobooks. Don't reuse this
pattern for anything you'd mind a stranger editing or deleting. If the URL ever
does leak, rotate `API_PATH` in `wrangler.toml` and `../app.js`, redeploy, and
push.
