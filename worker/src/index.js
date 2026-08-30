// Book list API — one JSON blob in KV, no auth. The long path segment below
// is the only access control (unlisted-link model); it must match app.js.
const API_PATH = '/api/68440c445698532f8b3242b6b474c82a/books';
const KV_KEY = 'books';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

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
      try {
        const parsed = JSON.parse(body);
        if (!Array.isArray(parsed.books)) throw new Error('missing books array');
      } catch (err) {
        return new Response('Invalid body: expected {"books": [...]}', {
          status: 400,
          headers: CORS_HEADERS,
        });
      }
      await env.BOOKS_KV.put(KV_KEY, body);
      return new Response(body, {
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    return new Response('Method not allowed', { status: 405, headers: CORS_HEADERS });
  },
};
