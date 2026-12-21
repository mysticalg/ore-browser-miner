import net from 'node:net';
import { WebSocketServer } from 'ws';
import { parseLogin } from '../shared/coins.js';

/** Fixed upstream, one visitor wallet per connection. Never an arbitrary TCP proxy. */
export function attachBridge(server, { origins = [], connect = () => net.connect({ host: 'rx.unmineable.com', port: 3333 }) } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192, perMessageDeflate: false });
  server.on('upgrade', (request, socket, head) => {
    let origin;
    try { origin = new URL(request.headers.origin); } catch { socket.destroy(); return; }
    if (new URL(request.url, 'http://local').pathname !== '/mine' ||
      !(origin.host === request.headers.host || origins.includes(origin.origin)) || wss.clients.size >= 100) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); socket.destroy(); return;
    }
    const ip = request.socket.remoteAddress;
    if ([...wss.clients].filter(ws => ws.clientIp === ip).length >= 5) { socket.destroy(); return; }
    wss.handleUpgrade(request, socket, head, ws => { ws.clientIp = ip; wss.emit('connection', ws, request); });
  });

  wss.on('connection', ws => {
    let pool = null, loggedIn = false, minerId = null, buffer = '', messageCount = 0, countAt = Date.now();
    const send = value => { if (ws.readyState === 1) ws.send(JSON.stringify(value)); };
    const fail = (message, id = 1) => { send({ id, jsonrpc: '2.0', error: { code: -1, message } }); ws.close(1008, message.slice(0, 120)); };
    const timer = setTimeout(() => fail('Pool login timed out. Try again later.'), 20000);
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('message', (raw, binary) => {
      if (Date.now() - countAt > 1000) { messageCount = 0; countAt = Date.now(); }
      if (binary || ++messageCount > 20) { fail('Invalid or excessive messages'); return; }
      let message;
      try { message = JSON.parse(raw.toString()); } catch { fail('Invalid JSON'); return; }
      if (!message || Array.isArray(message) || !['number', 'string'].includes(typeof message.id) || String(message.id).length > 32) { fail('Invalid request'); return; }
      if (message.method === 'login') {
        const login = parseLogin(message.params?.login);
        if (loggedIn || !login) { fail('Use a valid SOL or ETH public address', message.id); return; }
        loggedIn = true;
        pool = connect();
        pool.setKeepAlive?.(true, 15000);
        pool.setTimeout?.(120000, () => fail('The mining pool stopped responding'));
        pool.once('connect', () => {
          pool.write(JSON.stringify({ id: message.id, jsonrpc: '2.0', method: 'login', params: { login: login.login, pass: 'x', rigid: login.worker, agent: 'ore-browser/1.0', algo: ['rx/0'] } }) + '\n');
        });
        pool.on('data', chunk => {
          buffer += chunk.toString();
          if (buffer.length > 65536) { fail('Pool response too large'); return; }
          let newline;
          while ((newline = buffer.indexOf('\n')) !== -1) {
            const line = buffer.slice(0, newline); buffer = buffer.slice(newline + 1);
            if (!line.trim()) continue;
            try {
              const reply = JSON.parse(line);
              const job = reply.result?.job || (reply.method === 'job' && reply.params);
              if (job?.algo && job.algo !== 'rx/0') { fail('Pool sent an unsupported algorithm'); return; }
              if (reply.result?.id) { minerId = reply.result.id; clearTimeout(timer); }
              send(reply);
            } catch { fail('Invalid pool response'); return; }
          }
        });
        pool.on('error', () => fail('Cannot reach the mining pool. Try again later.'));
        pool.on('close', () => { if (ws.readyState === 1) ws.close(1011, 'Pool disconnected'); });
        return;
      }
      if (!pool || !minerId) { fail('Login is required'); return; }
      const p = message.params;
      if (!p || p.id !== minerId) { fail('Invalid mining session', message.id); return; }
      if (message.method === 'keepalived') {
        pool.write(JSON.stringify({ id: message.id, jsonrpc: '2.0', method: 'keepalived', params: { id: minerId } }) + '\n'); return;
      }
      if (message.method !== 'submit' || typeof p.job_id !== 'string' || p.job_id.length > 128 || !/^[a-f0-9]{8}$/i.test(p.nonce) || !/^[a-f0-9]{64}$/i.test(p.result)) {
        fail('Invalid share', message.id); return;
      }
      pool.write(JSON.stringify({ id: message.id, jsonrpc: '2.0', method: 'submit', params: { id: minerId, job_id: p.job_id, nonce: p.nonce, result: p.result } }) + '\n');
    });
    ws.once('close', () => { clearTimeout(timer); pool?.destroy(); });
  });
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); }
  }, 15000);
  heartbeat.unref();
  wss.once('close', () => clearInterval(heartbeat));
  return wss;
}
