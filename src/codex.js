'use strict';
// Connecting the app to Codex (the Codex app and the Codex command line share one config file,
// ~/.codex/config.toml). Each MCP server there is a [mcp_servers.<name>] table.
const fs = require('fs');
const path = require('path');
const os = require('os');
const brand = require('./brand');
const launch = require('./launch');

const NAME = brand.id;

function configPath() {
  if (brand.env('CODEX_CONFIG')) return brand.env('CODEX_CONFIG');
  return path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'config.toml');
}

// TOML basic strings: escape backslashes, quotes and control characters.
const q = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\u0000-\u001f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '"';

// Our table and any of its sub-tables, e.g. [mcp_servers.myelin] and [mcp_servers.myelin.env].
const ours = (line) => {
  const m = /^\s*\[\s*([^\]]+?)\s*\]\s*(#.*)?$/.exec(line);
  if (!m || /^\[\[/.test(line.trim())) return null;
  const key = m[1].replace(/\s*\.\s*/g, '.').replace(/"/g, '');
  return key === 'mcp_servers.' + NAME || key.startsWith('mcp_servers.' + NAME + '.');
};
const isHeader = (line) => /^\s*\[/.test(line);

function strip(text) {
  const out = [];
  let skip = false;
  for (const line of text.split('\n')) {
    if (isHeader(line)) skip = ours(line) === true;
    if (!skip) out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
}

function block(command, args, env) {
  return '[mcp_servers.' + NAME + ']\n' +
    'command = ' + q(command) + '\n' +
    'args = [' + args.map(q).join(', ') + ']\n\n' +
    '[mcp_servers.' + NAME + '.env]\n' +
    Object.entries(env).map(([k, v]) => k + ' = ' + q(v)).join('\n') + '\n';
}

function entry(mcpScript, dataDir) {
  return { command: launch.exe(), args: [mcpScript], env: { ELECTRON_RUN_AS_NODE: '1', [brand.envName('DATA')]: dataDir } };
}

function read() { try { return fs.readFileSync(configPath(), 'utf8'); } catch (e) { return null; } }

function status() {
  const p = configPath();
  const t = read();
  const connected = !!t && t.split('\n').some((l) => isHeader(l) && ours(l) === true);
  return { path: p, installed: fs.existsSync(path.dirname(p)), connected };
}

function write(text, backupFrom) {
  const p = configPath();
  if (backupFrom != null) fs.writeFileSync(p + '.' + brand.id + '-backup', backupFrom);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}

function connect(mcpScript, dataDir) {
  const raw = read();
  const e = entry(mcpScript, dataDir);
  const base = raw ? strip(raw) : '';
  write((base ? base + '\n\n' : '') + block(e.command, e.args, e.env), raw);
  return status();
}

function disconnect() {
  const raw = read();
  if (!raw || !status().connected) return status();
  write(strip(raw) + '\n', raw);
  return status();
}

// If the app moved since it was connected, point Codex at where it is now.
function repair(mcpScript, dataDir) {
  const raw = read();
  if (!raw || !status().connected) return false;
  const e = entry(mcpScript, dataDir);
  const want = block(e.command, e.args, e.env).trim();
  const lines = raw.split('\n');
  let skip = false; const mine = [];
  for (const l of lines) { if (isHeader(l)) skip = ours(l) === true; if (skip) mine.push(l); }
  const key = (t) => t.split('\n').filter((l) => /^\s*(command|args|ELECTRON_RUN_AS_NODE|[A-Z_]+_DATA)\s*=/.test(l)).map((l) => l.trim()).join('\n');
  if (key(mine.join('\n')) === key(want)) return false;
  connect(mcpScript, dataDir);
  return true;
}

// For people who prefer the terminal: the Codex command that does the same.
function command(mcpScript, dataDir) {
  // Windows shells don't understand single quotes; paths there can't contain double quotes.
  const sh = process.platform === 'win32' ? (s) => '"' + String(s) + '"' : (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
  return 'codex mcp add ' + NAME + ' --env ELECTRON_RUN_AS_NODE=1 --env ' + brand.envName('DATA') + '=' + sh(dataDir) + ' -- ' + sh(launch.exe()) + ' ' + sh(mcpScript);
}

module.exports = { configPath, status, connect, disconnect, repair, command, strip };
