// Browser end-to-end tests for the frontend, run against a real local
// `wrangler dev` copy of the Worker (not a mock) and a real headless
// Chromium — everything on localhost, so no external network/proxy is
// involved.
//
// Run with: node --test tests/e2e/e2e.test.mjs
// Requires CLOUDFLARE_API_TOKEN in the environment (same as worker/test/).

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';

const REPO_ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const WORKER_DIR = path.join(REPO_ROOT, 'worker');
const SRC = readFileSync(path.join(WORKER_DIR, 'src', 'index.js'), 'utf8');
const API_PATH = SRC.match(/API_PATH = '([^']+)'/)[1];

const WORKER_PORT = 18790;
const WORKER_ORIGIN = `http://127.0.0.1:${WORKER_PORT}`;
const WORKER_API_URL = `${WORKER_ORIGIN}${API_PATH}`;

const STATIC_PORT = 18791;
const STATIC_ORIGIN = `http://127.0.0.1:${STATIC_PORT}`;

const STAGE_DIR = path.join(REPO_ROOT, 'tests', 'e2e', '.stage');
const CHROMIUM_PATH = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';

let devProcess;
let staticServer;
let browser;
let page;

function buildStaticSite() {
  rmSync(STAGE_DIR, { recursive: true, force: true });

  // "ok" variant: points at the real local worker.
  mkdirSync(path.join(STAGE_DIR, 'ok'), { recursive: true });
  cpSync(path.join(REPO_ROOT, 'index.html'), path.join(STAGE_DIR, 'ok', 'index.html'));
  cpSync(path.join(REPO_ROOT, 'style.css'), path.join(STAGE_DIR, 'ok', 'style.css'));
  const okAppJs = readFileSync(path.join(REPO_ROOT, 'app.js'), 'utf8').replace(
    /const API_URL = '[^']+';/,
    `const API_URL = '${WORKER_API_URL}';`,
  );
  assert.notEqual(okAppJs.indexOf(WORKER_API_URL), -1, 'API_URL replacement did not take effect');
  writeFileSync(path.join(STAGE_DIR, 'ok', 'app.js'), okAppJs);

  // "broken" variant: points at a port nothing listens on, to exercise the
  // network-failure paths (regression coverage for the silent-failure bug).
  mkdirSync(path.join(STAGE_DIR, 'broken'), { recursive: true });
  cpSync(path.join(REPO_ROOT, 'index.html'), path.join(STAGE_DIR, 'broken', 'index.html'));
  cpSync(path.join(REPO_ROOT, 'style.css'), path.join(STAGE_DIR, 'broken', 'style.css'));
  const brokenAppJs = readFileSync(path.join(REPO_ROOT, 'app.js'), 'utf8').replace(
    /const API_URL = '[^']+';/,
    `const API_URL = 'http://127.0.0.1:18799/unreachable';`,
  );
  writeFileSync(path.join(STAGE_DIR, 'broken', 'app.js'), brokenAppJs);
}

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

function startStaticServer() {
  return new Promise((resolve) => {
    staticServer = createServer((req, res) => {
      const filePath = path.join(STAGE_DIR, decodeURIComponent(req.url.split('?')[0]));
      try {
        const body = readFileSync(filePath);
        res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end('not found');
      }
    });
    staticServer.listen(STATIC_PORT, '127.0.0.1', resolve);
  });
}

async function waitForWorker() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(WORKER_ORIGIN, { method: 'OPTIONS' });
      if (res) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('wrangler dev did not start in time');
}

before(async () => {
  buildStaticSite();
  await startStaticServer();

  devProcess = spawn(
    'npx',
    ['wrangler', 'dev', '--port', String(WORKER_PORT), '--persist-to', '.wrangler/e2e-state'],
    { cwd: WORKER_DIR, stdio: ['ignore', 'pipe', 'pipe'], env: process.env, detached: true },
  );
  await waitForWorker();

  browser = await chromium.launch({ executablePath: CHROMIUM_PATH, args: ['--no-sandbox'] });
});

after(async () => {
  await browser?.close();
  staticServer?.close();
  if (devProcess?.pid) {
    try {
      process.kill(-devProcess.pid, 'SIGTERM');
    } catch {
      devProcess.kill('SIGTERM');
    }
  }
  rmSync(STAGE_DIR, { recursive: true, force: true });
  await new Promise((r) => setTimeout(r, 300));
});

async function resetWorkerTo(books) {
  const res = await fetch(WORKER_API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ books }),
  });
  assert.equal(res.status, 200);
}

const SEED_BOOK = {
  id: 'seed-book',
  title: 'Seed Book',
  author: 'Seed Author',
  status: 'suggested',
  ageRating: { rating: '9+', source: 'Common Sense Media' },
  note: 'seeded before each test',
  addedAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

beforeEach(async () => {
  await resetWorkerTo([SEED_BOOK]);
  page = await browser.newPage();
});

async function afterEachPage() {
  await page?.close();
}

test('loads the list and shows the seeded book', async () => {
  await page.goto(`${STATIC_ORIGIN}/ok/index.html`);
  await page.waitForSelector('.book-card');
  const count = await page.locator('.book-card').count();
  assert.equal(count, 1);
  await assert.doesNotReject(page.locator('.book-card', { hasText: 'Seed Book' }).waitFor());
  assert.equal(await page.locator('#statusBanner').isHidden(), true);
  await afterEachPage();
});

test('adding a book with a title succeeds, closes the dialog, and persists', async () => {
  await page.goto(`${STATIC_ORIGIN}/ok/index.html`);
  await page.waitForSelector('.book-card');

  await page.click('#addBtn');
  await page.fill('#fieldTitle', 'The Hobbit');
  await page.fill('#fieldAuthor', 'Tolkien');
  await page.click('#saveBookBtn');

  await page.waitForSelector('.book-card:has-text("The Hobbit")');
  assert.equal(await page.locator('#bookDialog').isVisible(), false, 'dialog should close on a successful save');
  assert.equal(await page.locator('.book-card').count(), 2);

  // Fresh navigation = a different "session" — confirm the write persisted.
  const page2 = await browser.newPage();
  await page2.goto(`${STATIC_ORIGIN}/ok/index.html`);
  await page2.waitForSelector('.book-card');
  assert.equal(await page2.locator('.book-card', { hasText: 'The Hobbit' }).count(), 1);
  await page2.close();

  await afterEachPage();
});

test('submitting the add form with an empty title keeps the dialog open and adds nothing (regression: method=dialog auto-close)', async () => {
  await page.goto(`${STATIC_ORIGIN}/ok/index.html`);
  await page.waitForSelector('.book-card');

  await page.click('#addBtn');
  await page.click('#saveBookBtn');
  await page.waitForTimeout(300);

  assert.equal(await page.locator('#bookDialog').isVisible(), true, 'dialog auto-closed despite empty title');
  assert.equal(await page.locator('.book-card').count(), 1, 'a book was added despite empty title');

  await afterEachPage();
});

test('cancel discards edits without saving', async () => {
  await page.goto(`${STATIC_ORIGIN}/ok/index.html`);
  await page.waitForSelector('.book-card');

  await page.click('.book-card');
  await page.fill('#fieldTitle', 'Changed But Not Saved');
  await page.click('#cancelBookBtn');
  await page.waitForTimeout(200);

  assert.equal(await page.locator('.book-card', { hasText: 'Changed But Not Saved' }).count(), 0);
  assert.equal(await page.locator('.book-card', { hasText: 'Seed Book' }).count(), 1);

  await afterEachPage();
});

test('editing a book updates it and closes the dialog', async () => {
  await page.goto(`${STATIC_ORIGIN}/ok/index.html`);
  await page.waitForSelector('.book-card');

  await page.click('.book-card');
  await page.fill('#fieldTitle', 'Totally Different Title');
  await page.selectOption('#fieldStatus', 'agreed');
  await page.click('#saveBookBtn');

  await page.waitForSelector('.book-card:has-text("Totally Different Title")');
  assert.equal(await page.locator('#bookDialog').isVisible(), false);
  assert.equal(
    await page.locator('.book-card', { hasText: 'Seed Book' }).count(),
    0,
    'old title should be gone',
  );
  assert.equal(await page.locator('.book-card').count(), 1, 'edit should not create a duplicate card');

  await afterEachPage();
});

test('deleting a book removes it after confirmation', async () => {
  await page.goto(`${STATIC_ORIGIN}/ok/index.html`);
  await page.waitForSelector('.book-card');

  page.once('dialog', (d) => d.accept());
  await page.click('.book-card');
  await page.click('#deleteBookBtn');

  await page.waitForSelector('#emptyState:visible');
  assert.equal(await page.locator('.book-card').count(), 0);

  await afterEachPage();
});

test('declining the delete confirmation keeps the book', async () => {
  await page.goto(`${STATIC_ORIGIN}/ok/index.html`);
  await page.waitForSelector('.book-card');

  page.once('dialog', (d) => d.dismiss());
  await page.click('.book-card');
  await page.click('#deleteBookBtn');
  await page.waitForTimeout(300);

  assert.equal(await page.locator('.book-card').count(), 1, 'book should still be there after declining');

  await afterEachPage();
});

test('filter chips show only matching-status books', async () => {
  await resetWorkerTo([
    { ...SEED_BOOK, id: 'a', title: 'Suggested Book', status: 'suggested' },
    { ...SEED_BOOK, id: 'b', title: 'Agreed Book', status: 'agreed' },
  ]);
  await page.goto(`${STATIC_ORIGIN}/ok/index.html`);
  await page.waitForSelector('.book-card');
  assert.equal(await page.locator('.book-card').count(), 2);

  await page.click('.chip[data-filter="agreed"]');
  await page.waitForTimeout(150);
  assert.equal(await page.locator('.book-card').count(), 1);
  assert.equal(await page.locator('.book-card', { hasText: 'Agreed Book' }).count(), 1);

  await page.click('.chip[data-filter="all"]');
  await page.waitForTimeout(150);
  assert.equal(await page.locator('.book-card').count(), 2);

  await afterEachPage();
});

test('an empty list shows the empty state, not a stuck loading UI', async () => {
  await resetWorkerTo([]);
  await page.goto(`${STATIC_ORIGIN}/ok/index.html`);
  await page.waitForSelector('#emptyState:visible');
  assert.equal(await page.locator('.book-card').count(), 0);

  await afterEachPage();
});

test('a load failure shows an error banner (regression: silent network failure)', async () => {
  await page.goto(`${STATIC_ORIGIN}/broken/index.html`);
  await page.waitForSelector('#statusBanner:visible', { timeout: 10_000 });
  const text = await page.locator('#statusBanner').textContent();
  assert.match(text, /connection|reach|refresh/i);

  await afterEachPage();
});

test('a save failure shows an error banner and keeps the dialog open (regression: silent network failure on save)', async () => {
  await page.goto(`${STATIC_ORIGIN}/broken/index.html`);
  await page.waitForSelector('#statusBanner:visible', { timeout: 10_000 });

  await page.click('#addBtn');
  await page.fill('#fieldTitle', 'Should Not Save');
  await page.click('#saveBookBtn');
  await page.waitForTimeout(1000);

  assert.equal(await page.locator('#bookDialog').isVisible(), true, 'dialog should stay open when save fails');
  const text = await page.locator('#statusBanner').textContent();
  assert.match(text, /save failed/i);

  await afterEachPage();
});
