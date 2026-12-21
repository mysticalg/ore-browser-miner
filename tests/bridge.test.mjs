import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter, once } from 'node:events';
import { WebSocket } from 'ws';
import { attachBridge } from '../server/bridge.mjs';

const address = '26qv4GCcx98RihuK3c4T6ozB3J7L6VwCuFVc7Ta2A3Uo';
class Pool extends EventEmitter {
  written = [];
  setKeepAlive() {}
  setTimeout() {}
  write(value) { this.written.push(JSON.parse(value)); this.emit('written'); }
  destroy() { this.emit('close'); }
}
async function fixture(t) {
  const server = http.createServer();
  const pools = [];
  const wss = attachBridge(server, { origins: ['https://mysticalg.github.io'], connect: () => { const pool = new Pool(); pools.push(pool); queueMicrotask(() => pool.emit('connect')); return pool; } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { for (const ws of wss.clients) ws.terminate(); wss.close(); server.close(); });
  return { url: `ws://127.0.0.1:${server.address().port}/mine`, pools };
}
test('bridge forwards the exact visitor wallet and only counts pool acknowledgements', async t => {
  const { url, pools } = await fixture(t);
  const ws = new WebSocket(url, { origin: 'https://mysticalg.github.io' });
  t.after(() => ws.terminate()); await once(ws, 'open');
  ws.send(JSON.stringify({ id: 1, method: 'login', params: { login: `SOL:${address}.ore-test`, pass: 'untrusted', pool: '127.0.0.1', port: 22 } }));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(pools.length, 1);
  assert.equal(pools[0].written[0].params.login, `SOL:${address}.ore-test`);
  assert.equal(pools[0].written[0].params.pass, 'x');
  const loginReply = once(ws, 'message');
  pools[0].emit('data', Buffer.from(JSON.stringify({ id: 1, result: { id: 'pool-session', job: { algo: 'rx/0' } } }) + '\n'));
  assert.equal(JSON.parse((await loginReply)[0]).result.id, 'pool-session');
  ws.send(JSON.stringify({ id: 2, method: 'submit', params: { id: 'pool-session', job_id: 'job-1', nonce: '00000001', result: '0'.repeat(64) } }));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(pools[0].written[1].method, 'submit');
  const accepted = once(ws, 'message');
  pools[0].emit('data', Buffer.from('{"id":2,"result":{"status":"OK"}}\n'));
  assert.equal(JSON.parse((await accepted)[0]).result.status, 'OK');
});
test('bridge rejects an arbitrary destination request before making any upstream connection', async t => {
  const { url, pools } = await fixture(t);
  const ws = new WebSocket(url, { origin: 'https://mysticalg.github.io' });
  t.after(() => ws.terminate()); await once(ws, 'open');
  const response = once(ws, 'message');
  ws.send(JSON.stringify({ id: 1, method: 'set_target', params: { host: '127.0.0.1', port: 22 } }));
  assert.match(JSON.parse((await response)[0]).error.message, /Login/);
  assert.equal(pools.length, 0);
});
test('bridge rejects cross-site WebSocket requests', async t => {
  const { url, pools } = await fixture(t);
  const ws = new WebSocket(url, { origin: 'https://unrelated.example' });
  const [error] = await once(ws, 'error');
  assert.match(error.message, /403/);
  assert.equal(pools.length, 0);
});
