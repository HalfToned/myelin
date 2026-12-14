'use strict';
// Connecting Myelin to Claude: the Claude Desktop config entry, the Claude Code
// command, and a small local bridge so the app can show what Claude is reading.
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const brand = require('./brand');
const launch = require('./launch');

const SERVER_NAME = brand.id;

const CONFIG = 'claude_desktop_config.json';

// Where Claude Desktop has always kept its settings on each system. A fresh install of Myelin
// creates the file here when Claude hasn't made one anywhere yet.
function desktopConfigPath(o = {}) {
  const platform = o.platform || process.platform, env = o.env || process.env, home = o.home || os.homedir();
  if (env[brand.envName('CLAUDE_CONFIG')]) return env[brand.envName('CLAUDE_CONFIG')];
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Claude', CONFIG);
  if (platform === 'win32') return path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Claude', CONFIG);
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Claude', CONFIG);
}

// Claude has moved its settings before: newer Windows versions keep them under
// AppData\Local\Claude-Data\claude_<id>\, and Store installs under AppData\Local\Packages\Claude_<id>\.
// So look in every Claude folder for its settings file and keep all of them up to date: an entry in
// a file Claude no longer reads does no harm, and a missing one in the file it does read breaks it.
const SKIP = /^(cache|code cache|gpucache|dawn.*cache|grshadercache|shadercache|indexeddb|local storage|session storage|service worker|blob_storage|shared_proto_db|webstorage|network|crashpad|logs?|sentry|extensions|vm_bundles|claude-code.*|node_modules|ac|ls|tempstate|systemappdata|appdata)$/i;
function findConfigs(dir, depth, out, budget) {
  if (depth < 0 || budget.n-- <= 0) return;
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
  for (const e of ents) if (e.name === CONFIG && e.isFile()) out.push(path.join(dir, e.name));
  for (const e of ents) if (e.isDirectory() && !e.name.startsWith('.') && !SKIP.test(e.name)) findConfigs(path.join(dir, e.name), depth - 1, out, budget);
}
function desktopConfigPaths(o = {}) {
  const platform = o.platform || process.platform, env = o.env || process.env, home = o.home || os.homedir();
  const main = desktopConfigPath(o);
  if (env[brand.envName('CLAUDE_CONFIG')]) return [main];
  const roots = platform === 'darwin' ? [path.join(home, 'Library', 'Application Support')]
    : platform === 'win32' ? [env.APPDATA || path.join(home, 'AppData', 'Roaming'), env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Packages')]
    : [env.XDG_CONFIG_HOME || path.join(home, '.config')];
  const found = [], budget = { n: 600 };
  for (const root of roots) {
    let ents = [];
    try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch (e) { continue; }
    for (const e of ents) if (e.isDirectory() && /^claude([-_ ].*)?$/i.test(e.name)) findConfigs(path.join(root, e.name), 4, found, budget);
  }
  const all = [...new Set([main, ...found].map((p) => path.normalize(p)))].filter((p) => fs.existsSync(p));
  return all.length ? all : [main];
}

// The MCP server runs on the app's own Electron binary in Node mode, so people
// do not need Node installed for Claude to start it.
function serverEntry(mcpScript, dataDir) {
  return {
    command: launch.exe(),
    args: [mcpScript],
    env: { ELECTRON_RUN_AS_NODE: '1', [brand.envName('DATA')]: dataDir },
  };
}

function readConfig(p) {
  if (!fs.existsSync(p)) return { raw: null, cfg: {} };
  const raw = fs.readFileSync(p, 'utf8');
  try { return { raw, cfg: raw.trim() ? JSON.parse(raw) : {} }; } catch (e) { return { raw, bad: true }; }
}
const hasEntry = (p) => { const r = readConfig(p); return !!(r.cfg && r.cfg.mcpServers && r.cfg.mcpServers[SERVER_NAME]); };
function writeConfig(p, raw, cfg) {
  if (raw != null) fs.writeFileSync(p + '.' + brand.id + '-backup', raw);
  else fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2));
}

// Connected when every Claude settings file found has the entry.
function desktopStatus() {
  const paths = desktopConfigPaths();
  return { path: paths[0], paths, claudeInstalled: paths.some((p) => fs.existsSync(path.dirname(p))), connected: paths.every(hasEntry) };
}

function connectDesktop(mcpScript, dataDir) {
  const paths = desktopConfigPaths();
  const bad = paths.filter((p) => readConfig(p).bad);
  if (bad.length) throw new Error('Claude Desktop’s config file is not valid JSON, so it was left alone:\n' + bad.join('\n'));
  for (const p of paths) {
    const { raw, cfg } = readConfig(p);
    cfg.mcpServers = cfg.mcpServers || {};
    cfg.mcpServers[SERVER_NAME] = serverEntry(mcpScript, dataDir);
    writeConfig(p, raw, cfg);
  }
  return desktopStatus();
}

// At every launch: if Myelin is connected in any of Claude's settings files, make sure every one
// has it, pointing at where the app is now (it may have been moved, updated, or Claude may have
// moved its settings).
function repairDesktop(mcpScript, dataDir) {
  const paths = desktopConfigPaths();
  if (!paths.some(hasEntry)) return false;
  const want = serverEntry(mcpScript, dataDir);
  let changed = false;
  for (const p of paths) {
    const { raw, cfg, bad } = readConfig(p);
    if (bad) continue;
    const cur = cfg.mcpServers && cfg.mcpServers[SERVER_NAME];
    if (cur && JSON.stringify([cur.command, cur.args, cur.env]) === JSON.stringify([want.command, want.args, want.env])) continue;
    cfg.mcpServers = cfg.mcpServers || {};
    cfg.mcpServers[SERVER_NAME] = want;
    writeConfig(p, raw, cfg);
    changed = true;
  }
  return changed;
}

function disconnectDesktop() {
  for (const p of desktopConfigPaths()) {
    const { raw, cfg, bad } = readConfig(p);
    if (bad || !(cfg.mcpServers && cfg.mcpServers[SERVER_NAME])) continue;
    delete cfg.mcpServers[SERVER_NAME];
    writeConfig(p, raw, cfg);
  }
  return desktopStatus();
}

/* ---------- Claude Code: the claude command, and the Code tab in Claude Desktop
 * It keeps its own list of tools in ~/.claude.json (or $CLAUDE_CONFIG_DIR/.claude.json).
 * Connecting Claude Desktop adds Myelin there too, when Claude Code is installed. A marker file in
 * Myelin's data folder remembers that it did, so if someone later removes it with
 * `claude mcp remove`, Myelin doesn't put it back. */
function codeConfigPath(o = {}) {
  const env = o.env || process.env, home = o.home || os.homedir();
  if (env[brand.envName('CLAUDE_CODE_CONFIG')]) return env[brand.envName('CLAUDE_CODE_CONFIG')];
  if (env[brand.envName('CLAUDE_CONFIG')]) return null; // a test run with its own Claude settings: leave the real ones alone
  return path.join(env.CLAUDE_CONFIG_DIR || home, '.claude.json');
}
const codeMarker = (dataDir) => path.join(dataDir, 'claude-code-connected');
const codeEntry = (mcpScript, dataDir) => ({ type: 'stdio', ...serverEntry(mcpScript, dataDir) });
const sameEntry = (a, b) => JSON.stringify([a.command, a.args, a.env]) === JSON.stringify([b.command, b.args, b.env]);

function readCode() {
  const p = codeConfigPath();
  if (!p || !fs.existsSync(p)) return { p, missing: true };
  const r = readConfig(p);
  return { p, ...r };
}
// Claude Code may be running and writing this file too, so write it whole and in one step.
function writeCode(p, raw, cfg) {
  fs.writeFileSync(p + '.' + brand.id + '-backup', raw);
  const tmp = p + '.' + brand.id + '-tmp';
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2));
  fs.renameSync(tmp, p);
}

function codeStatus() {
  const r = readCode();
  return { path: r.p, installed: !r.missing, connected: !r.missing && !r.bad && !!(r.cfg.mcpServers && r.cfg.mcpServers[SERVER_NAME]) };
}

function connectCode(mcpScript, dataDir) {
  const r = readCode();
  if (r.missing || r.bad) return false;
  r.cfg.mcpServers = r.cfg.mcpServers || {};
  r.cfg.mcpServers[SERVER_NAME] = codeEntry(mcpScript, dataDir);
  writeCode(r.p, r.raw, r.cfg);
  fs.writeFileSync(codeMarker(dataDir), new Date().toISOString() + '\n');
  return true;
}

// At launch: keep the entry pointing at where the app is now. Add it once for people who connected
// Claude Desktop before Myelin did this, or who installed Claude Code later.
function repairCode(mcpScript, dataDir) {
  const r = readCode();
  if (r.missing || r.bad) return false;
  const cur = r.cfg.mcpServers && r.cfg.mcpServers[SERVER_NAME];
  const want = codeEntry(mcpScript, dataDir);
  if (cur && sameEntry(cur, want)) return false;
  if (!cur && (fs.existsSync(codeMarker(dataDir)) || !desktopConfigPaths().some(hasEntry))) return false;
  return connectCode(mcpScript, dataDir);
}

function disconnectCode(dataDir) {
  try { fs.rmSync(codeMarker(dataDir), { force: true }); } catch (e) { /* fine */ }
  const r = readCode();
  if (r.missing || r.bad || !(r.cfg.mcpServers && r.cfg.mcpServers[SERVER_NAME])) return false;
  delete r.cfg.mcpServers[SERVER_NAME];
  writeCode(r.p, r.raw, r.cfg);
  return true;
}

function codeCommand(mcpScript, dataDir) {
  const q = (s) => '"' + s.replace(/"/g, '\\"') + '"';
  return 'claude mcp add ' + SERVER_NAME + ' --scope user -e ELECTRON_RUN_AS_NODE=1 -e ' + brand.envName('DATA') + '=' + q(dataDir) + ' -- ' + q(launch.exe()) + ' ' + q(mcpScript);
}

// Local bridge: the MCP server posts what Claude touched; the app animates it.
function startBridge(dataDir, onActivity) {
  const token = crypto.randomBytes(18).toString('hex');
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/activity' || req.headers['x-app-token'] !== token) {
      res.writeHead(404); res.end(); return;
    }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try { onActivity(JSON.parse(body)); } catch (e) { /* ignore bad input */ }
      res.writeHead(204); res.end();
    });
  });
  server.listen(0, '127.0.0.1', () => {
    const file = path.join(dataDir, 'bridge.json');
    fs.writeFileSync(file, JSON.stringify({ port: server.address().port, token, pid: process.pid }), { mode: 0o600 });
  });
  return server;
}

module.exports = { desktopStatus, connectDesktop, repairDesktop, disconnectDesktop, codeStatus, connectCode, repairCode, disconnectCode, codeConfigPath, codeCommand, startBridge, desktopConfigPath, desktopConfigPaths };
