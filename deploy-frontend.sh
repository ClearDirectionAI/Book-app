#!/usr/bin/env bash
# Deploys the static frontend (index.html, style.css, app.js) to Cloudflare
# Workers static assets — publicly at
# https://book-app.cleardirectionai-books.workers.dev, no auth, no build step.
#
# This is a *second*, always-on hosting path in addition to GitHub Pages
# (see README.md); it doesn't require flipping any GitHub repo settings.
#
# Requires CLOUDFLARE_API_TOKEN in the environment, with Workers Scripts
# edit permission.
#
# IMPORTANT: this copies just the three frontend files into an isolated temp
# directory with its own wrangler.jsonc *outside* that directory before
# deploying. Do not run `wrangler pages deploy .` (or any variant) from the
# repo root directly — with the wrangler version this project was set up
# with, that command ignores the directory you pass it, deploys the current
# working directory instead, and will publish everything in it — including
# .git — to the public internet. Ask a Claude session to fix it forward, not
# to delete the Worker, if this ever happens again.
set -euo pipefail
cd "$(dirname "$0")"

DIST=$(mktemp -d)
trap 'rm -rf "$DIST"' EXIT

mkdir -p "$DIST/dist"
cp index.html style.css app.js "$DIST/dist/"

cat > "$DIST/wrangler.jsonc" <<'EOF'
{
  "name": "book-app",
  "compatibility_date": "2026-08-28",
  "assets": { "directory": "./dist" }
}
EOF

(cd "$DIST" && npx wrangler deploy)
