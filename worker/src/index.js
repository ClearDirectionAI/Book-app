// Book list API — one JSON blob in KV, no auth. The long path segment below
// is the only access control (unlisted-link model); it must match app.js.
const API_PATH = '/api/68440c445698532f8b3242b6b474c82a/books';
const KV_KEY = 'books';
const MAX_BODY_BYTES = 1_000_000; // KV values can be far larger; this just guards against junk writes

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function isValidBooksPayload(parsed) {
  if (!parsed || !Array.isArray(parsed.books)) return false;
  return parsed.books.every(
    (b) => b && typeof b === 'object' && typeof b.id === 'string' && typeof b.title === 'string',
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== API_PATH) {
      return new Response('Not found', { status: 404, headers: CORS_HEADERS });
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    if (request.method === 'GET') {
      const data = (await env.BOOKS_KV.get(KV_KEY)) || '{"books":[]}';
      return new Response(data, {
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    if (request.method === 'POST' || request.method === 'PUT') {
      const body = await request.text();

      if (body.length > MAX_BODY_BYTES) {
        return new Response('Body too large', { status: 413, headers: CORS_HEADERS });
      }

      let parsed;
      try {
        parsed = JSON.parse(body);
      } catch (err) {
        return new Response('Invalid body: not valid JSON', { status: 400, headers: CORS_HEADERS });
      }
      if (!isValidBooksPayload(parsed)) {
        return new Response(
          'Invalid body: expected {"books": [{"id": "...", "title": "...", ...}]}',
          { status: 400, headers: CORS_HEADERS },
        );
      }

      await env.BOOKS_KV.put(KV_KEY, body);
      return new Response(body, {
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    return new Response('Method not allowed', { status: 405, headers: CORS_HEADERS });
  },
};
