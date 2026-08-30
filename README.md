# Family Audiobook List

A small, phone-friendly list of audiobook candidates for two kids, tracked
through a status flow: **suggested → age-checked → agreed → listened**,
with `already-read` and `uncertain` bins alongside.

No server, no build step, no accounts to log into. The data lives in
[`data.json`](./data.json) in this repo; the app is three static files
(`index.html`, `style.css`, `app.js`) served by GitHub Pages. Viewing the
list needs nothing. Editing from a browser needs a one-time GitHub token
(below). Editing by asking Claude just means editing `data.json` in a
session with this repo open — see [`CLAUDE.md`](./CLAUDE.md).

## One-time setup

**1. Turn on GitHub Pages for this repo**
Settings → Pages → Source: "Deploy from a branch" → Branch: `main`, folder
`/ (root)` → Save. GitHub will publish the site at
`https://cleardirectionai.github.io/book-app/` within a minute or two.

**2. Create a token so the app can save changes**
This lets the page commit to `data.json` on your behalf when you add,
edit, or remove a book. It does not let anyone log in or see anything
else on your account.

- Go to https://github.com/settings/personal-access-tokens/new
- Resource owner: `ClearDirectionAI`
- Repository access: "Only select repositories" → `book-app`
- Permissions → Repository permissions → **Contents: Read and write**
  (leave everything else as "No access")
- Generate, copy the token
- Open the app → the ⚙ settings icon → paste the token → Save

Do this once per device/browser you (or the other person editing the
list) use. The token is stored only in that browser's local storage —
never committed to the repo.

## Notes on the setup

- The repo (and so `data.json`) is public, because free GitHub Pages
  requires that. The URL isn't listed anywhere search engines would find
  it, but treat it like an unlisted shared document, not a private one.
- Two people can edit; if you both save near the same moment, the second
  save will say the list changed and reload the latest version rather
  than overwriting — just redo that one edit.
- There's no "sync" step: every save is a git commit, so `data.json`'s
  history in this repo is also the list's edit history.
