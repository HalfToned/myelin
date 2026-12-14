#!/usr/bin/env node
'use strict';
/*
 * The app's MCP server. Claude (Desktop or Code) and Codex start this over stdio.
 * It gives them tools over the notes folder chosen in the app, built to spend as few tokens
 * as possible: outlines first, then only the sections needed, and nothing they already have.
 * The tools live in core.js, shared with the cloud connector (src/relay.js).
 */
const path = require('path');
const os = require('os');
const readline = require('readline');
const brand = require('../src/brand');
const { createServer } = require('./core');

function defaultDataDir() {
  const name = brand.name;
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', name);
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), name);
  return path.join(os.homedir(), '.config', name);
}
const DATA = brand.env('DATA') || defaultDataDir();
const log = (...a) => process.stderr.write('[' + brand.id + '] ' + a.join(' ') + '\n');

const server = createServer({ dataDir: DATA });
function send(msg) { if (msg) process.stdout.write(JSON.stringify(msg) + '\n'); }

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch (e) { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  server.handle(msg).then(send).catch((e) => log('error', e && e.stack));
});
log('ready, data folder', DATA);
