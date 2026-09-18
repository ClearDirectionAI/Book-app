// Family Audiobook List — storage Worker.
//
// Holds the whole book list as one JSON blob in KV and exposes a public,
// unauthenticated HTTP API for it. The only protection is the unguessable
// path segment (env.API_PATH): treat the URL like an unlisted link, not a
// secret. Anyone who has it can read and replace the list.
//
//   GET  /api/<API_PATH>/books  -> { revision, books: [...] }
//   PUT  /api/<API_PATH>/books  <- { revision?, books: [...] }
//   POST /api/<API_PATH>/books  <- same as PUT
//
// If a request body carries a `revision` and it doesn't match what's stored,
// the write is rejected with 409 so a second editor can't silently clobber
// the first. Omit `revision` to force an overwrite (handy from curl).

const KV_KEY = 'books';

const STATUSES = new Set([
  'suggested',
  'age-checked',
  'agreed',
  'listened',
  'already-read',
  'uncertain',
]);

// Guard rails, since anyone holding the URL can write.
const MAX_BODY_BYTES = 256 * 1024;
const MAX_BOOKS = 500;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

// Returns a problem string, or null when the payload is usable.
function validate(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return 'Body must be a JSON object.';
  }
  const { books } = payload;
  if (!Array.isArray(books)) return 'Body must have a "books" array.';
  if (books.length > MAX_BOOKS) return `Too many books (max ${MAX_BOOKS}).`;

  const ids = new Set();
  for (const book of books) {
    if (!book || typeof book !== 'object' || Array.isArray(book)) {
      return 'Each book must be a JSON object.';
    }
    if (typeof book.id !== 'string' || !book.id.trim()) {
      return 'Each book needs a non-empty string "id".';
    }
    if (ids.has(book.id)) return `Duplicate book id "${book.id}".`;
    ids.add(book.id);
    if (typeof book.title !== 'string' || !book.title.trim()) {
      return `Book "${book.id}" needs a non-empty string "title".`;
    }
    if (!STATUSES.has(book.status)) {
      return `Book "${book.id}" has an unknown status "${book.status}".`;
    }
  }
  return null;
}

async function read(env) {
  const stored = await env.BOOKS.get(KV_KEY);
  if (!stored) return { revision: 0, books: [] };
  try {
    const parsed = JSON.parse(stored);
    return {
      revision: Number.isInteger(parsed.revision) ? parsed.revision : 0,
      books: Array.isArray(parsed.books) ? parsed.books : [],
    };
  } catch {
    // Shouldn't happen — this Worker is the only writer — but don't hand the
    // app a 500 if it somehow does.
    return { revision: 0, books: [] };
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (!env.API_PATH) {
      return json({ error: 'Worker is missing its API_PATH var.' }, 500);
    }

    const { pathname } = new URL(request.url);
    if (pathname !== `/api/${env.API_PATH}/books`) {
      return json({ error: 'Not found.' }, 404);
    }

    if (request.method === 'GET') {
      return json(await read(env));
    }

    if (request.method !== 'PUT' && request.method !== 'POST') {
      return json({ error: 'Use GET to read, PUT or POST to replace.' }, 405);
    }

    const body = await request.text();
    if (body.length > MAX_BODY_BYTES) {
      return json({ error: 'Body too large.' }, 413);
    }

    let payload;
    try {
      payload = JSON.parse(body);
    } catch {
      return json({ error: 'Body is not valid JSON.' }, 400);
    }

    const problem = validate(payload);
    if (problem) return json({ error: problem }, 400);

    const current = await read(env);
    if (payload.revision !== undefined && payload.revision !== current.revision) {
      return json(
        {
          error: 'The list changed elsewhere.',
          revision: current.revision,
          books: current.books,
        },
        409,
      );
    }

    const next = { revision: current.revision + 1, books: payload.books };
    await env.BOOKS.put(KV_KEY, JSON.stringify(next));
    return json(next);
  },
};
