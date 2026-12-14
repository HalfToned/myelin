'use strict';
/*
 * The cloud connector, on this computer: keeps a WebSocket open to Myelin's relay
 * (relay/src/index.js) and answers the tool calls Claude in the cloud sends through it,
 * with the same tools as the local MCP server (mcp/core.js).
 *
 * The connection goes out from here, so no ports open on this computer. It says hello with the
 * device's key (only a hash of it is kept on the relay), reconnects after sleep or a lost network,
 * and pings every 30 s so a dead connection is noticed.
 */
const crypto = require('crypto');
const { createServer, TOOLS, INSTRUCTIONS, VERSION } = require('../mcp/core');

const PING_EVERY = 30000;
const DEAD_AFTER = 75000;

const newId = () => crypto.randomBytes(16).toString('hex');
const newKey = () => crypto.randomBytes(32).toString('base64url');
const httpBase = (url) => String(url || '').replace(/\/+$/, '');
const wsBase = (url) => httpBase(url).replace(/^http/, 'ws');

class Relay {
  /*
   * opts.url         the relay, e.g. https://mcp.myelincontext.com
   * opts.deviceId    32 hex characters
   * opts.key         the device's secret key
   * opts.dataDir     the app's data folder
   * opts.licence     () => the licence key, or ''
   * opts.canSave     () => may Claude in the cloud save notes?
   * opts.onActivity  what Claude read, for the brain to light up
   * opts.onStatus    called with 'connecting' | 'connected' | 'offline' | 'wrong-key' | 'trial-ended'
   */
  constructor(opts) {
    this.o = opts;
    this.status = 'offline';
    this.ws = null;
    this.stopped = true;
    this.retry = 1000;
    this.server = createServer({ dataDir: opts.dataDir, canSave: opts.canSave, onActivity: opts.onActivity, via: 'cloud' });
  }

  get address() { return httpBase(this.o.url) + '/' + this.o.deviceId; }

  set(status) {
    if (status === this.status) return;
    this.status = status;
    if (this.o.onStatus) this.o.onStatus(status);
  }

  start() {
    this.stopped = false;
    this.connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.again);
    clearInterval(this.pinger);
    if (this.ws) try { this.ws.close(1000, 'Stopped'); } catch (e) { /* already closed */ }
    this.ws = null;
    this.set('offline');
  }

  // After the computer wakes, don't wait for the backoff.
  nudge() {
    if (this.stopped) return;
    if (!this.ws || this.status !== 'connected' || Date.now() - this.heard > DEAD_AFTER) {
      this.retry = 1000;
      this.reconnect(0);
    }
  }

  reconnect(delay) {
    clearTimeout(this.again);
    clearInterval(this.pinger);
    if (this.ws) { const w = this.ws; this.ws = null; try { w.close(); } catch (e) { /* gone */ } }
    if (this.stopped) return;
    this.again = setTimeout(() => this.connect(), delay);
  }

  connect() {
    if (this.stopped) return;
    this.set('connecting');
    let ws;
    try { ws = new WebSocket(wsBase(this.o.url) + '/' + this.o.deviceId + '/link'); }
    catch (e) { return this.lost(); }
    this.ws = ws;
    this.heard = Date.now();
    ws.onopen = () => {
      ws.send(JSON.stringify({
        type: 'hello', key: this.o.key, licence: (this.o.licence && this.o.licence()) || '',
        version: VERSION, instructions: INSTRUCTIONS, tools: TOOLS,
      }));
      this.pinger = setInterval(() => {
        if (Date.now() - this.heard > DEAD_AFTER) return this.reconnect(0);
        try { ws.send('{"type":"ping"}'); } catch (e) { /* closing */ }
      }, PING_EVERY);
    };
    ws.onmessage = (ev) => this.message(ws, ev.data);
    ws.onclose = (ev) => {
      if (ws !== this.ws) return; // an old socket
      clearInterval(this.pinger);
      this.ws = null;
      if (ev.code === 4001) { this.set('wrong-key'); return; }       // the relay knows another key for this device
      if (ev.code === 4000) { this.stopped = true; this.set('offline'); return; } // turned off
      this.lost();
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  lost() {
    this.set('offline');
    if (this.stopped) return;
    const wait = this.retry;
    this.retry = Math.min(this.retry * 2, 30000);
    this.reconnect(wait + Math.floor(Math.random() * 500));
  }

  async message(ws, data) {
    this.heard = Date.now();
    let m;
    try { m = JSON.parse(typeof data === 'string' ? data : Buffer.from(data).toString('utf8')); } catch (e) { return; }
    if (m.type === 'welcome') { this.retry = 1000; this.set(m.allowed === false ? 'trial-ended' : 'connected'); return; }
    if (m.type === 'rekeyed') { if (this.rekeyDone) this.rekeyDone(true); return; }
    if (m.type === 'call' && m.rid && m.msg) {
      let reply;
      try { reply = await this.server.handle(m.msg); }
      catch (e) { reply = { jsonrpc: '2.0', id: m.msg.id, result: { content: [{ type: 'text', text: String(e.message || e) }], isError: true } }; }
      try { ws.send(JSON.stringify({ type: 'reply', rid: m.rid, msg: reply })); } catch (e) { /* the relay times out and says so */ }
    }
  }

  // "New key": the relay swaps the key at once, so the old one stops working.
  rekey(key) {
    if (!this.ws || this.status !== 'connected') return Promise.resolve(false);
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.rekeyDone = null; resolve(false); }, 10000);
      this.rekeyDone = (ok) => { clearTimeout(t); this.rekeyDone = null; this.o.key = key; resolve(ok); };
      this.ws.send(JSON.stringify({ type: 'rekey', key }));
    });
  }

  // "Turn off": forget this device on the relay, so its address and key stop working.
  async forget() {
    try {
      await fetch(this.address, { method: 'DELETE', headers: { authorization: 'Bearer ' + this.o.key } });
    } catch (e) { /* offline: the address still needs the key, which is deleted here */ }
    this.stop();
  }
}

module.exports = { Relay, newId, newKey };
