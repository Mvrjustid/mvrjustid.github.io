const continents = new Set(['AS', 'NA', 'OC', 'EU', 'SA', 'AF', 'AN']);

export function classify(cf = {}) {
  const country = String(cf.country || '').toUpperCase();
  const continent = continents.has(cf.continent) ? cf.continent : 'unknown';
  let region = 'other';
  if (country === 'CN') region = 'mainland';
  else if (['HK', 'MO', 'TW'].includes(country)) region = 'hmt';
  else if (country === 'GB') region = 'uk';
  else if (country === 'AU') region = 'australia';
  else if (continent === 'AS') region = 'asia-other';
  else if (continent === 'NA') region = 'north-america';
  else if (continent === 'EU') region = 'europe-other';
  return { continent, region };
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/stats') return new Response('Not found', { status: 404 });
    const origin = request.headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(value => value.trim());
    if (!origin || !allowed.includes(origin)) return new Response('Forbidden', { status: 403 });
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      'X-Content-Type-Options': 'nosniff'
    };
    const json = (data, status = 200) => Response.json(data, { status, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method not allowed' }, 405);
    if (!env.DB) return json({ error: 'Statistics unavailable' }, 503);

    let insert = null;
    if (request.method === 'POST') {
      // Limit request bytes before parsing; IDs are random session tokens, never IPs.
      const reader = request.body && request.body.getReader();
      if (!reader) return json({ error: 'Missing session' }, 400);
      const chunks = [];
      let bytes = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 128) { await reader.cancel(); return json({ error: 'Request too large' }, 413); }
        chunks.push(value);
      }
      let id;
      try {
        const body = new Uint8Array(bytes);
        let offset = 0;
        for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
        id = JSON.parse(new TextDecoder().decode(body)).id;
      } catch (_) { return json({ error: 'Invalid session' }, 400); }
      if (typeof id !== 'string' || !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(id)) return json({ error: 'Invalid session' }, 400);
      const bot = request.cf?.botManagement?.verifiedBot || /bot|crawler|spider|headless/i.test(request.headers.get('User-Agent') || '');
      if (!bot) {
        const { continent, region } = classify(request.cf);
        insert = env.DB.prepare('INSERT OR IGNORE INTO sessions(id, created_at, continent, region) VALUES (?, ?, ?, ?)')
          .bind(id, Math.floor(Date.now() / 1000), continent, region);
      }
    }

    try {
      // D1 batch and the INSERT trigger keep deduplication + counters atomic.
      const statements = [
        env.DB.prepare('SELECT key, value FROM counters'),
        env.DB.prepare("SELECT value FROM metadata WHERE key = 'since'")
      ];
      if (insert) statements.unshift(insert);
      const results = await env.DB.batch(statements);
      const rows = results[insert ? 1 : 0].results;
      const since = results[insert ? 2 : 1].results[0]?.value || null;
      const data = { total: 0, continents: {}, regions: {}, since, updatedAt: new Date().toISOString() };
      for (const row of rows) {
        if (row.key === 'total') data.total = row.value;
        else if (row.key.startsWith('continent:')) data.continents[row.key.slice(10)] = row.value;
        else if (row.key.startsWith('region:')) data.regions[row.key.slice(7)] = row.value;
      }
      return json(data);
    } catch (_) {
      return json({ error: 'Statistics unavailable' }, 503);
    }
  },

  async scheduled(_event, env) {
    // Keep only one day of anonymous deduplication IDs, retain aggregate counts.
    await env.DB.prepare('DELETE FROM sessions WHERE created_at < ?')
      .bind(Math.floor(Date.now() / 1000) - 86400).run();
  }
};
