// Smoke test against the REAL deployed Worker + KV — confirms a write made
// in one "session" (one fetch call) is still there in a completely separate
// later "session" (a fresh fetch call), i.e. storage survives across
// sessions/devices/reloads the way a shared backend should.
//
// This touches production data, so it snapshots the current list first and
// restores it byte-for-byte afterward, success or failure.
//
// Run with: node test/persistence.smoke.mjs
// Requires the API URL — reads it straight out of app.js so it can never
// drift from what the live app actually calls.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const REPO_ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const APP_JS = readFileSync(path.join(REPO_ROOT, 'app.js'), 'utf8');
const API_URL = APP_JS.match(/API_URL = '([^']+)'/)[1];

async function getJson() {
  const res = await fetch(API_URL);
  assert.equal(res.status, 200, `GET failed: ${res.status}`);
  return res.json();
}

async function putJson(payload) {
  const res = await fetch(API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  assert.equal(res.status, 200, `PUT failed: ${res.status} ${await res.text()}`);
}

async function main() {
  console.log(`Target: ${API_URL}`);

  console.log('1. Snapshotting current production data...');
  const snapshot = await getJson();
  console.log(`   ${snapshot.books.length} book(s) currently stored.`);

  const sentinelId = `persistence-smoke-${Date.now()}`;
  const sentinel = {
    id: sentinelId,
    title: 'Persistence Smoke Test Entry',
    author: '',
    status: 'uncertain',
    ageRating: { rating: '', source: '' },
    note: 'Temporary — written by worker/test/persistence.smoke.mjs, removed automatically.',
    addedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  let restored = false;
  try {
    console.log('2. Writing a sentinel entry (this "session")...');
    await putJson({ books: [...snapshot.books, sentinel] });

    console.log('3. Reading back with a brand-new fetch (a different "session")...');
    const afterWrite = await getJson();
    const found = afterWrite.books.find((b) => b.id === sentinelId);
    assert.ok(found, 'sentinel entry was not found on a fresh read — storage did not persist');
    assert.equal(found.title, sentinel.title);
    console.log('   Found it — the write survived into a fresh fetch. Storage persists.');

    console.log('4. Restoring the original snapshot exactly...');
    await putJson(snapshot);
    restored = true;

    const final = await getJson();
    assert.deepEqual(final, snapshot, 'restore did not produce byte-identical data');
    console.log('   Restored and verified identical to the pre-test snapshot.');

    console.log('\nPASS: storage persists across independent sessions, and production data is intact.');
  } catch (err) {
    console.error('\nFAIL:', err.message);
    if (!restored) {
      console.error('Attempting emergency restore of the original snapshot...');
      try {
        await putJson(snapshot);
        console.error('Emergency restore succeeded.');
      } catch (restoreErr) {
        console.error('EMERGENCY RESTORE FAILED — production data may still contain the sentinel entry.');
        console.error('Manually restore with:');
        console.error(`curl -X PUT '${API_URL}' -H 'Content-Type: application/json' --data '${JSON.stringify(snapshot)}'`);
        console.error(restoreErr);
      }
    }
    process.exitCode = 1;
  }
}

main();
