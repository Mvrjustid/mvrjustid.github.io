// Local UI preview only. Production continues to use Jekyll and its Ruby plugins.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Liquid } from 'liquidjs';
import MarkdownIt from 'markdown-it';
import attributes from 'markdown-it-attrs';
import { parse as yaml } from 'yaml';
import * as sass from 'sass';
import worker from '../../services/visitor-stats/worker.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const output = path.join(root, '_site/local-preview');
fs.mkdirSync(output, { recursive: true });
const port = Number(process.env.PREVIEW_PORT || 4000);
const origin = `http://127.0.0.1:${port}`;
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const markdown = new MarkdownIt({ html: true, linkify: true }).use(attributes);
const liquid = new Liquid({ root: path.join(root, '_includes'), jekyllInclude: true, strictFilters: true, locale: 'en-US', timezoneOffset: 0 });
const renderMarkdown = value => markdown.render(String(value || '')
  // Match the site's Kramdown inline attributes, including escaped underscores.
  .replace(/\{:\s*([^}\n]+)\}/g, (_match, attrs) => '{' + attrs.replace(/\\_/g, '_') + '}')
  // Kramdown accepts two trailing backslashes as a hard line break.
  .replace(/\\\\[ \t]*(?=\r?$)/gm, '  '));
liquid.registerFilter('relative_url', value => '/' + String(value || '').replace(/^\/+/, ''));
liquid.registerFilter('absolute_url', value => origin + '/' + String(value || '').replace(/^\/+/, ''));
liquid.registerFilter('emojify', value => value);
liquid.registerFilter('encode_email', value => value);
liquid.registerFilter('markdownify', renderMarkdown);
liquid.registerFilter('jsonify', value => JSON.stringify(value));
liquid.registerTag('bibliography', {
  parse() {},
  render() { throw new Error('Bibliography generation needs Jekyll; this preview supports the existing static publication list.'); }
});

function document(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  return match ? { data: yaml(match[1]) || {}, body: source.slice(match[0].length) } : { data: {}, body: source };
}
function collection(directory) {
  const folder = path.join(root, directory);
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder).filter(name => /\.(md|markdown|html)$/.test(name)).map(name => {
    const entry = document(read(`${directory}/${name}`));
    return { ...entry.data, body: entry.body, filename: `${directory}/${name}`, content: renderMarkdown(entry.body), url: entry.data.permalink || `/${directory.slice(1)}/${name.replace(/\.(md|markdown|html)$/, '')}/` };
  });
}
function configuration() {
  const site = yaml(read('_config.yml'));
  site.url = origin;
  site.baseurl = '';
  site.time = new Date();
  site.visitor_stats_endpoint = origin + '/__preview/stats';
  site.news = collection('_news').sort((a, b) => new Date(a.date) - new Date(b.date));
  site.projects = collection('_projects');
  site.pages = fs.readdirSync(path.join(root, '_pages')).filter(name => /\.(md|html)$/.test(name)).map(name => {
    const page = document(read(`_pages/${name}`));
    return { ...page.data, url: page.data.permalink || `/${name.replace(/\.(md|html)$/, '')}/`, filename: `_pages/${name}`, body: page.body };
  });
  return site;
}

const database = new DatabaseSync(path.join(output, 'visits.sqlite'));
database.exec(read('services/visitor-stats/schema.sql'));
// Adapter for the real Worker handler; no production database or geographic API.
const db = {
  prepare(sql) {
    return { sql, values: [], bind(...values) { this.values = values; return this; }, async run() { return database.prepare(sql).run(...this.values); } };
  },
  async batch(statements) {
    database.exec('BEGIN');
    try {
      const results = statements.map(statement => {
        const prepared = database.prepare(statement.sql);
        return { results: /^\s*SELECT\b/i.test(statement.sql) ? prepared.all(...statement.values) : (prepared.run(...statement.values), []) };
      });
      database.exec('COMMIT');
      return results;
    } catch (error) { database.exec('ROLLBACK'); throw error; }
  }
};

async function renderPage(page, site) {
  const context = { site, page };
  let content = await liquid.parseAndRender(page.body, context);
  // The Projects index is entirely Liquid-generated HTML. Preserve its nesting,
  // as Jekyll does, rather than treating indented card markup as Markdown code.
  if (page.filename !== '_pages/projects.md') content = renderMarkdown(content);
  let layout = page.layout;
  for (let depth = 0; layout && depth < 8; depth++) {
    const template = document(read(`_layouts/${layout}.html`));
    content = await liquid.parseAndRender(template.body, { ...context, content });
    layout = template.data.layout;
  }
  const banner = '<div style="padding:7px 16px;text-align:center;font:13px system-ui;background:#edf5ff;color:#24506d">Local preview · 访客统计仅保存在本机，地域显示为未知 · 刷新查看代码修改</div>';
  content = content.replace(/(<body\b[^>]*>)/i, '$1' + banner);
  // Use locally cached framework files when available; never edit production templates.
  for (const [pattern, file] of [
    [/https:\/\/cdn\.jsdelivr\.net\/npm\/bootstrap@[^"\s]+\/dist\/css\/bootstrap\.min\.css/g, 'bootstrap.css'],
    [/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/mdbootstrap\/[^"\s]+\/css\/mdb\.min\.css/g, 'mdb.css'],
    [/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/jquery\/[^"\s]+\/jquery\.min\.js/g, 'jquery.js']
  ]) {
    if (fs.existsSync(path.join(root, '_site/stability-audit', file))) {
      content = content.replace(pattern, '/__preview/vendor/' + file);
    }
  }
  return content;
}

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.pdf': 'application/pdf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4' };
function serveFile(response, filename) {
  if (!fs.existsSync(filename) || !fs.statSync(filename).isFile()) { response.writeHead(404).end('Not found'); return; }
  response.writeHead(200, { 'Content-Type': types[path.extname(filename)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(filename).pipe(response);
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, origin);
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === '/__preview/stats') {
      const headers = new Headers(request.headers);
      if (!headers.has('Origin')) headers.set('Origin', origin);
      const incoming = new Request(origin + '/stats', { method: request.method, headers, ...(request.method === 'POST' ? { body: request, duplex: 'half' } : {}) });
      const result = await worker.fetch(incoming, { DB: db, ALLOWED_ORIGINS: origin });
      response.writeHead(result.status, Object.fromEntries(result.headers));
      response.end(Buffer.from(await result.arrayBuffer()));
      return;
    }
    if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405).end(); return; }
    if (pathname === '/assets/css/main.css') {
      const site = configuration();
      const source = document(read('assets/css/main.scss')).body.replace('{{site.max_width}}', site.max_width);
      const result = sass.compileString(source, { loadPaths: [path.join(root, '_sass')], style: 'compressed' });
      response.writeHead(200, { 'Content-Type': 'text/css', 'Cache-Control': 'no-store' });
      response.end(result.css);
      return;
    }
    if (pathname.startsWith('/assets/')) {
      const filename = path.resolve(root, '.' + pathname);
      if (!filename.startsWith(path.join(root, 'assets') + path.sep)) { response.writeHead(403).end(); return; }
      serveFile(response, filename);
      return;
    }
    if (pathname.startsWith('/__preview/vendor/')) {
      const name = pathname.slice('/__preview/vendor/'.length);
      if (!['bootstrap.css', 'mdb.css', 'jquery.js'].includes(name)) { response.writeHead(404).end(); return; }
      serveFile(response, path.join(root, '_site/stability-audit', name));
      return;
    }
    const site = configuration();
    const route = pathname.endsWith('/') ? pathname : pathname + '/';
    const page = site.pages.find(page => page.url === route) || [...site.news, ...site.projects].find(page => page.url === route);
    if (!page) { response.writeHead(404).end('Page not found'); return; }
    if (!pathname.endsWith('/')) { response.writeHead(302, { Location: route }).end(); return; }
    const rendered = await renderPage({ ...page, body: page.body || page.content }, site);
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(rendered);
  } catch (error) {
    console.error(error);
    if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Preview error: ' + error.message);
  }
});
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
server.listen(port, '127.0.0.1', () => console.log(`Local preview: ${origin}\nPublications: ${origin}/publications/\nLocal SQLite: ${output}\nProduction still uses Jekyll. Press Ctrl+C to stop.`));
