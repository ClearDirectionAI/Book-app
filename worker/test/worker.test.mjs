// Integration tests for the Worker, run against a real local `wrangler dev`
// instance (Miniflare-simulated KV) — no mocking of Request/Response/KV.
//
// Run with: cd worker && npm test

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const WORKER_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = readFileSync(path.join(WORKER_DIR, 'src', 'index.js'), 'utf8');
const API_PATH = SRC.match(/API_PATH = '([^']+)'/)[1];

const PORT = 18787;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const API_URL = `${ORIGIN}${API_PATH}`;

let devProcess;

before(async () => {
  devProcess = spawn(
    'npx',
    ['wrangler', 'dev', '--port', String(PORT), '--persist-to', '.wrangler/test-state'],
    { cwd: WORKER_DIR, stdio: ['ignore', 'pipe', 'pipe'], env: process.env, detached: true },
  );

  let ready = false;
  const onData = (chunk) => {
    if (chunk.toString().includes('Ready on')) ready = true;
  };
  devProcess.stdout.on('data', onData);
  devProcess.stderr.on('data', onData);

  const deadline = Date.now() + 30_000;
  while (!ready && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 200));
    // Also probe directly in case the "Ready on" banner text changes between versions.
    try {
      const res = await fetch(ORIGIN, { method: 'OPTIONS' });
      if (res) ready = true;
    } catch {
      // not up yet
    }
  }
  if (!ready) throw new Error('wrangler dev did not start in time');
});

after(async () => {
  if (devProcess && devProcess.pid) {
    // wrangler dev spawns its own child processes (workerd); killing just the
    // top-level pid leaves them running, so kill the whole process group.
    try {
      process.kill(-devProcess.pid, 'SIGTERM');
    } catch {
      devProcess.kill('SIGTERM');
    }
  }
  await new Promise((r) => setTimeout(r, 300));
});

// Reset state before each test so tests don't depend on execution order.
async function resetTo(books) {
  const res = await fetch(API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ books }),
  });
  assert.equal(res.status, 200);
}

test('GET on a fresh store returns an empty books array', async () => {
  await resetTo([]);
  const res = await fetch(API_URL);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, { books: [] });
});

test('PUT then GET round-trips the exact data (persists within the running worker)', async () => {
  const books = [
    { id: 'a', title: 'A Wrinkle in Time', author: "L'Engle", status: 'agreed', ageRating: { rating: '10+', source: 'CSM' }, note: '', addedAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  ];
  await resetTo(books);
  const res = await fetch(API_URL);
  const data = await res.json();
  assert.deepEqual(data.books, books);
});

test('a second, independent GET sees the same data (simulates a fresh browser session)', async () => {
  const books = [{ id: 'b', title: 'Second Session Check', author: '', status: 'suggested', ageRating: {}, note: '', addedAt: '', updatedAt: '' }];
  await resetTo(books);
  const first = await (await fetch(API_URL)).json();
  const second = await (await fetch(API_URL)).json();
  assert.deepEqual(first, second);
  assert.equal(second.books[0].id, 'b');
});

test('invalid JSON body is rejected with 400 and does not corrupt existing data', async () => {
  const books = [{ id: 'keep-me', title: 'Should survive', author: '', status: 'suggested', ageRating: {}, note: '', addedAt: '', updatedAt: '' }];
  await resetTo(books);

  const res = await fetch(API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: '{not valid json',
  });
  assert.equal(res.status, 400);

  const after = await (await fetch(API_URL)).json();
  assert.deepEqual(after.books, books);
});

test('a books value that is not an array is rejected with 400', async () => {
  const res = await fetch(API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ books: 'nope' }),
  });
  assert.equal(res.status, 400);
});

test('a missing books key is rejected with 400', async () => {
  const res = await fetch(API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notBooks: [] }),
  });
  assert.equal(res.status, 400);
});

test('a book missing a string id or title is rejected with 400', async () => {
  const res1 = await fetch(API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ books: [{ title: 'no id' }] }),
  });
  assert.equal(res1.status, 400);

  const res2 = await fetch(API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ books: [{ id: 'no-title' }] }),
  });
  assert.equal(res2.status, 400);
});

test('POST works the same as PUT', async () => {
  const books = [{ id: 'via-post', title: 'Posted', author: '', status: 'suggested', ageRating: {}, note: '', addedAt: '', updatedAt: '' }];
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ books }),
  });
  assert.equal(res.status, 200);
  const after = await (await fetch(API_URL)).json();
  assert.deepEqual(after.books, books);
});

test('wrong path returns 404', async () => {
  const res = await fetch(`${ORIGIN}/api/books`);
  assert.equal(res.status, 404);
});

test('trailing slash on the correct path is treated as a different path (404)', async () => {
  const res = await fetch(`${API_URL}/`);
  assert.equal(res.status, 404);
});

test('unsupported method returns 405', async () => {
  const res = await fetch(API_URL, { method: 'DELETE' });
  assert.equal(res.status, 405);
});

test('OPTIONS preflight returns 200 with CORS headers', async () => {
  const res = await fetch(API_URL, { method: 'OPTIONS' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.match(res.headers.get('access-control-allow-methods') || '', /GET/);
  assert.match(res.headers.get('access-control-allow-methods') || '', /PUT/);
});

test('every response carries CORS headers, including errors', async () => {
  const responses = await Promise.all([
    fetch(API_URL),
    fetch(`${ORIGIN}/nope`),
    fetch(API_URL, { method: 'DELETE' }),
    fetch(API_URL, { method: 'PUT', body: 'not json' }),
  ]);
  for (const res of responses) {
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
  }
});

test('an oversized body is rejected with 413', async () => {
  const hugeNote = 'x'.repeat(1_100_000);
  const res = await fetch(API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ books: [{ id: 'huge', title: 'x', note: hugeNote }] }),
  });
  assert.equal(res.status, 413);
});

test('a realistically large list (200 books) round-trips correctly', async () => {
  const books = Array.from({ length: 200 }, (_, i) => ({
    id: `book-${i}`,
    title: `Book ${i}`,
    author: 'Author',
    status: 'suggested',
    ageRating: { rating: '9+', source: 'CSM' },
    note: 'note',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }));
  await resetTo(books);
  const after = await (await fetch(API_URL)).json();
  assert.equal(after.books.length, 200);
  assert.deepEqual(after.books, books);
});
