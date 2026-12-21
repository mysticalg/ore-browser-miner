import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachBridge } from './bridge.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dev = process.argv.includes('--dev');
const vite = dev ? await (await import('vite')).createServer({ root, server: { middlewareMode: true } }) : null;
const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = http.createServer((request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  const pathname = new URL(request.url, 'http://local').pathname;
  if (pathname === '/health') { response.setHeader('Access-Control-Allow-Origin', 'https://mysticalg.github.io'); response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify({ status: 'ok', bridge: '/mine', pool: 'unMineable RandomX', uptime: Math.round(process.uptime()) })); return; }
  if (vite) { vite.middlewares(request, response); return; }
  const publicDir = path.join(root, 'dist');
  let target;
  try { target = path.resolve(publicDir, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname)); }
  catch { response.writeHead(400); response.end('Bad path'); return; }
  if (!target.startsWith(publicDir + path.sep) || !existsSync(target) || !statSync(target).isFile()) { response.writeHead(404); response.end('Not found'); return; }
  response.setHeader('Content-Type', contentTypes[path.extname(target)] || 'application/octet-stream');
  response.setHeader('Cache-Control', /\.(json|html)$/.test(target) ? 'no-cache' : 'public, max-age=3600');
  createReadStream(target).pipe(response);
});
const origins = (process.env.ALLOWED_ORIGINS || 'https://mysticalg.github.io').split(',').map(x => x.trim()).filter(Boolean);
attachBridge(server, { origins });
const port = Number(process.env.PORT || 5188);
server.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`ore. listening on http://localhost:${port}`));
process.on('SIGTERM', () => { server.close(); vite?.close(); });
