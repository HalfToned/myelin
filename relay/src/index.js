/*
 * Myelin's cloud relay: lets Claude in the cloud (claude.ai, the phone app, cloud chats in Claude
 * Desktop) use the Myelin app on someone's computer.
 *
 *   Claude  --HTTPS POST /<device id>-->  this Worker  --WebSocket-->  the Myelin app
 *
 * The app dials out to wss://<host>/<device id>/link and keeps that socket open, so the computer
 * needs no open ports. Claude adds https://<host>/<device id> as a custom connector, with the
 * device's key as "API key" (Authorization: Bearer). Each device is one Durable Object.
 *
 * Stored per device: the SHA-256 of its key, when it was first seen, whether it is licensed.
 * Never stored or logged: note text, tool arguments or answers. They only pass through.
 */
import { DurableObject } from 'cloudflare:workers';
import brand from '../../brand.json';

const ID = /^\/([0-9a-f]{32})(\/link)?\/?$/;
const MAX_BODY = 1_000_000;           // bytes in one request from Claude
const CALL_TIMEOUT = 60_000;          // ms to wait for the app (Claude itself waits up to 240 s)
const RATE = { calls: 120, per: 60_000 };
const DAY = 86_400_000;
const TRIAL_DAYS = brand.trialDays == null ? 14 : Number(brand.trialDays);
const NAME = brand.name;

const json = (status, body, extra) => new Response(JSON.stringify(body), {
  status, headers: Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, extra || {}),
});
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const toolText = (id, text) => ({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }], isError: true } });

async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function same(a, b) { // constant time for equal-length hex strings
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

// Licence keys, checked the same way as src/license.js: PREFIX + payload.signature, Ed25519.
const unb64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function licensed(key) {
  if (!brand.licenseKey) return true;
  const prefix = brand.id.toUpperCase() + '-';
  const k = String(key || '').replace(/\s+/g, '');
  if (k.slice(0, prefix.length).toUpperCase() !== prefix) return false;
  const [p, s] = k.slice(prefix.length).split('.');
  if (!p || !s) return false;
  try {
    const pub = await crypto.subtle.importKey('raw', unb64u(brand.licenseKey), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'Ed25519' }, pub, unb64u(s), unb64u(p));
  } catch (e) { return false; }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/' || url.pathname === '') {
      return new Response(NAME + ' relay. Add your connector address from the ' + NAME + ' app.\n', { headers: { 'content-type': 'text/plain' } });
    }
    const m = url.pathname.match(ID);
    if (!m) return json(404, { error: 'Not found' });
    const stub = env.DEVICE.get(env.DEVICE.idFromName(m[1]));
    return stub.fetch(req);
  },
};

export class Device extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.pending = new Map(); // rid -> { resolve, timer }
    this.calls = [];          // times of recent calls, for the rate limit
    // The app pings every 30 s; answering here doesn't wake the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
  }

  async fetch(req) {
    const url = new URL(req.url);
    const link = url.pathname.replace(/\/$/, '').endsWith('/link');
    if (link) {
      if (req.headers.get('upgrade') !== 'websocket') return json(426, { error: 'Expected a WebSocket' });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]); // it becomes the app's link once it says hello with the right key
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    const keyHash = await this.ctx.storage.get('keyHash');
    if (!keyHash) return json(404, rpcError(null, -32001, 'This ' + NAME + ' connector address isn’t set up. Copy it again from the ' + NAME + ' app.'));
    const auth = req.headers.get('authorization') || '';
    const bearer = auth.replace(/^Bearer\s+/i, '').trim();
    if (!bearer || !same(await sha256(bearer), keyHash)) {
      return json(401, rpcError(null, -32001, 'Wrong or missing key. Copy the key again from the ' + NAME + ' app, and send it as Authorization: Bearer.'), { 'www-authenticate': 'Bearer' });
    }

    if (req.method === 'DELETE') { // "Turn off" in the app
      for (const ws of this.ctx.getWebSockets()) try { ws.close(4000, 'Turned off'); } catch (e) { /* gone */ }
      await this.ctx.storage.deleteAll();
      return new Response(null, { status: 204 });
    }
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST, DELETE' } });

    const len = Number(req.headers.get('content-length') || 0);
    if (len > MAX_BODY) return json(413, rpcError(null, -32600, 'Request too large'));
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json(413, rpcError(null, -32600, 'Request too large'));
    let body;
    try { body = JSON.parse(raw); } catch (e) { return json(400, rpcError(null, -32700, 'Parse error')); }

    const batch = Array.isArray(body);
    const out = [];
    for (const msg of batch ? body : [body]) {
      const r = await this.answer(msg);
      if (r) out.push(r);
    }
    if (!out.length) return new Response(null, { status: 202 }); // only notifications
    return json(200, batch ? out : out[0]);
  }

  // One JSON-RPC message from Claude. initialize, ping and tools/list come from what the app last
  // told us, so the connector still lists its tools while the computer sleeps.
  async answer(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return rpcError(msg && msg.id, -32600, 'Invalid request');
    const { id, method, params } = msg;
    const isRequest = id !== undefined && id !== null;
    if (!isRequest) return null; // notifications (initialized, cancelled) need no answer
    const info = (await this.ctx.storage.get('info')) || {};
    if (method === 'initialize') {
      return { jsonrpc: '2.0', id, result: {
        protocolVersion: (params && params.protocolVersion) || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: brand.id, version: info.version || '0' },
        instructions: info.instructions || '',
      } };
    }
    if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
    if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: info.tools || [] } };
    if (method !== 'tools/call') return rpcError(id, -32601, 'Method not found: ' + method);

    const now = Date.now();
    this.calls = this.calls.filter((t) => now - t < RATE.per);
    if (this.calls.length >= RATE.calls) return toolText(id, 'Too many requests to ' + NAME + ' in the last minute. Wait a moment and try again.');
    this.calls.push(now);

    if (!(await this.allowed())) {
      return toolText(id, NAME + '’s free trial has ended for Claude in the cloud. Tell the user: to keep using it, open ' + NAME + ' and enter a licence key in the Your AI panel' + (brand.buyUrl ? ' (licences: ' + brand.buyUrl + ')' : '') + '.');
    }
    const app = this.app();
    if (!app) return toolText(id, NAME + ' isn’t open on the user’s computer, so their notes can’t be reached right now. Tell the user to open ' + NAME + ' on their computer (and to keep the computer awake), then try again.');

    const rid = crypto.randomUUID();
    const reply = new Promise((resolve) => {
      const timer = setTimeout(() => { this.pending.delete(rid); resolve(null); }, CALL_TIMEOUT);
      this.pending.set(rid, { resolve, timer });
    });
    try { app.send(JSON.stringify({ type: 'call', rid, msg })); }
    catch (e) { this.settle(rid, null); }
    const r = await reply;
    if (!r) return toolText(id, NAME + ' on the user’s computer didn’t answer in time. Try again; if it keeps happening, ask the user to check that ' + NAME + ' is open.');
    r.id = id;
    return r;
  }

  // The socket that has said hello with the right key. The mark lives in the socket's attachment,
  // which survives hibernation.
  app(except) {
    return this.ctx.getWebSockets().find((ws) => ws !== except && (ws.deserializeAttachment() || {}).app);
  }

  async allowed() {
    if (await this.ctx.storage.get('licensed')) return true;
    const first = await this.ctx.storage.get('firstSeen');
    return !first || Date.now() - first < TRIAL_DAYS * DAY;
  }

  settle(rid, value) {
    const p = this.pending.get(rid);
    if (!p) return;
    clearTimeout(p.timer);
    this.pending.delete(rid);
    p.resolve(value);
  }

  // Messages from the app.
  async webSocketMessage(ws, data) {
    let m;
    try { m = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data)); } catch (e) { return; }
    const isApp = !!(ws.deserializeAttachment() || {}).app;

    if (m.type === 'hello') {
      const hash = await sha256(m.key || '');
      if (!m.key || String(m.key).length < 32) { ws.close(4001, 'Bad key'); return; }
      const keyHash = await this.ctx.storage.get('keyHash');
      if (keyHash && !same(hash, keyHash)) { ws.close(4001, 'Wrong key'); return; }
      if (!keyHash) { await this.ctx.storage.put('keyHash', hash); await this.ctx.storage.put('firstSeen', Date.now()); }
      await this.ctx.storage.put('licensed', await licensed(m.licence));
      await this.ctx.storage.put('info', {
        version: String(m.version || '').slice(0, 20),
        instructions: String(m.instructions || '').slice(0, 4000),
        tools: Array.isArray(m.tools) ? m.tools.slice(0, 40) : [],
      });
      // One app per device: a new connection replaces the old one.
      let old;
      while ((old = this.app(ws))) { old.serializeAttachment({}); try { old.close(4002, 'Replaced'); } catch (e) { /* gone */ } }
      ws.serializeAttachment({ app: true });
      ws.send(JSON.stringify({ type: 'welcome', allowed: await this.allowed() }));
      return;
    }
    if (!isApp) return;

    if (m.type === 'reply' && m.rid) { this.settle(m.rid, m.msg && typeof m.msg === 'object' ? m.msg : null); return; }
    if (m.type === 'rekey' && typeof m.key === 'string' && m.key.length >= 32) { // "New key" in the app
      await this.ctx.storage.put('keyHash', await sha256(m.key));
      ws.send(JSON.stringify({ type: 'rekeyed' }));
    }
  }

  async webSocketClose(ws) { try { ws.close(); } catch (e) { /* already closed */ } }
  async webSocketError(ws) { try { ws.close(); } catch (e) { /* already closed */ } }
}
