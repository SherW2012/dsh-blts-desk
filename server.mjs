import http from 'node:http';
import path from 'node:path';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readFeeds } from './feeds.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.BLTS_PORT || 18462);
const inbox = process.env.BLTS_GROK_INBOX || path.join(process.env.BLTS_DATA || path.join(root, 'data'), 'grokbot');
await mkdir(inbox, { recursive: true });
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/writing-ui.js', ['writing-ui.js', 'text/javascript; charset=utf-8']],
  ['/desk.js', ['desk.js', 'text/javascript; charset=utf-8']],
  ['/channels.mjs', ['channels.mjs', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/grokbot.png', ['grokbot.png', 'image/png']]
]);

const server = http.createServer(async (req, res) => {
  function json(status, value) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  }
  try {
    if (req.headers.host !== '127.0.0.1:' + port) return json(403, { error: '仅限本机' });
    if (req.method === 'GET' && req.url === '/api/health') return json(200, { service: 'blts-source-board' });
    if (req.method === 'GET' && req.url === '/api/feeds') return json(200, { feeds: await readFeeds(inbox) });
    if (req.url?.split('?')[0] === '/api/writing') {
      try {
        const {writingRequest} = await import('./writing-api.mjs');
        return json(200, await writingRequest(req,port));
      } catch (e) {
        if (!e.status) console.error(e);
        return json(e.status || 500, {error:e.status ? e.message : '无法读写本机写稿任务'});
      }
    }
    const asset = assets.get(req.url?.split('?')[0]);
    if (req.method === 'GET' && asset) {
      const body = await readFile(path.join(root, asset[0]));
      res.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-cache', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; img-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'" });
      return res.end(body);
    }
    return json(404, { error: '入口不存在' });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) json(500, { error: '无法读取本地数据' });
    else res.end();
  }
});
server.listen(port, '127.0.0.1', () => console.log('BLTS http://127.0.0.1:' + port));
