'use strict';
/*
 * The tools themselves, shared by the two ways an assistant reaches the notes:
 *  - mcp/server.js, the stdio server that Claude Desktop, Claude Code and Codex start on this computer;
 *  - src/relay.js, which answers Claude in the cloud (claude.ai, the phone app) through the relay.
 * createServer() gives handle(msg): it takes one JSON-RPC message and returns the reply (or null).
 * One tool writes, and only adds: save_note makes a new note or adds to the end of one. Nothing
 * here can delete or rewrite a note.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { Vault } = require('../src/vault');
const brand = require('../src/brand');
const ctx = require('../src/context');
const license = require('../src/license');

const VERSION = require('../package.json').version;
const MAX_CHARS = 120000; // claude.ai takes about 150,000 characters in one tool result

function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } }

function clientLabel(info) {
  const n = String((info && (info.title || info.name)) || '');
  if (/codex/i.test(n)) return 'Codex';
  if (/claude/i.test(n)) return 'Claude';
  return n ? n.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 24) : 'Claude';
}

const noteArg = { type: 'string', description: 'The note: its title (as in a [[wikilink]]) or its path inside the folder.' };
const haveArg = { type: 'array', items: { type: 'string' }, description: 'Version tags (the v:… codes) of note text you already have earlier in this conversation. Unchanged parts are not sent again.' };
const TOOLS = [
  {
    name: 'find_context',
    description: 'Start here. Give a question or topic; get back only the most relevant sections from across the user’s notes, within a token budget, with a list of other matching sections you can fetch. One call usually replaces searching and then reading several whole notes.',
    inputSchema: { type: 'object', properties: {
      question: { type: 'string', description: 'What you need to know, in a few words or a sentence.' },
      budget: { type: 'number', description: 'Most tokens to return (default 2000, at most 12000). Use more only when the task needs it.' },
      have: haveArg,
    }, required: ['question'] },
  },
  {
    name: 'read_note',
    description: 'Read one note. Long notes come back as an outline of numbered sections with their sizes; ask again with section to get just those parts, or full: true for everything. Short notes come back whole.',
    inputSchema: { type: 'object', properties: {
      note: noteArg,
      section: { type: 'string', description: 'Which sections: numbers from the outline ("2", "3-5", "2, 7") or a heading.' },
      full: { type: 'boolean', description: 'Send the whole note even if it is long.' },
      have: haveArg,
    }, required: ['note'] },
  },
  {
    name: 'search_notes',
    description: 'List notes that mention some words, each with a short snippet. Use it to find notes by name or topic; prefer find_context to get the content itself.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Words to look for.' }, limit: { type: 'number', description: 'How many results (default 8, at most 30).' } }, required: ['query'] },
  },
  {
    name: 'note_links',
    description: 'List the notes connected to a note: its outgoing links and its backlinks.',
    inputSchema: { type: 'object', properties: { note: noteArg }, required: ['note'] },
  },
  {
    name: 'recent_notes',
    description: 'List the notes the user changed most recently.',
    inputSchema: { type: 'object', properties: { limit: { type: 'number', description: 'How many (default 15, at most 50).' } } },
  },
  {
    name: 'save_note',
    description: 'Save something to the user’s notes so it can be found later. If a note with this title (or path) exists, the text is added to its end; otherwise a new note is made. It can never delete or rewrite anything. Write short, plain Markdown, and use [[Title]] links to related notes.',
    inputSchema: { type: 'object', properties: {
      note: { type: 'string', description: 'Title of the note to add to, or of the new note to make (its path also works). Prefer adding to an existing note on the same topic.' },
      text: { type: 'string', description: 'The Markdown to save.' },
      folder: { type: 'string', description: 'For a new note only: the folder to put it in, inside the notes folder (made if missing). Leave out to use the top level.' },
    }, required: ['note', 'text'] },
  },
  {
    name: 'notes_overview',
    description: 'Describe the user’s notes as a whole: the folders or groups, how many notes each holds, and the most connected notes.',
    inputSchema: { type: 'object', properties: {} },
  },
];

const INSTRUCTIONS = 'These tools reach the user’s notes (a Markdown folder, often an Obsidian vault) and are built to save tokens. ' +
  'Start with find_context: it returns only the relevant sections. If you need more of a note, use read_note, which gives an outline for long notes; then ask for just the sections you need. ' +
  'Every piece of text carries a version tag (v:…); pass the tags you already have in `have` so unchanged text is not sent twice. ' +
  'save_note adds to the notes: a new note, or text added to the end of an existing one; it never deletes or rewrites. Use it when the user asks you to remember or save something, or when their instructions say to keep their notes as your memory. Never save passwords, keys or card numbers.';

// Add-only writing. A note that exists gets the text added to its end; otherwise a new file is made
// with the 'wx' flag, which refuses to overwrite. Paths are kept inside the notes folder.
const cleanName = (s) => String(s || '').replace(/\.md$/i, '').replace(/[\\/:*?"<>|#^\[\]\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120).trim();

/*
 * opts.dataDir     the app's data folder (settings.json, usage.jsonl, bridge.json)
 * opts.onActivity  called with what was read; without it, the activity goes to the app over the bridge
 * opts.canSave     a function: may save_note write? (default yes)
 * opts.via         marks the activity, e.g. 'cloud'
 */
function createServer(opts = {}) {
  const DATA = opts.dataDir;
  let client = 'Claude';

  let vault = null, vaultRoot = null, loadedAt = 0;
  async function getVault() {
    const s = readJson(path.join(DATA, 'settings.json')) || {};
    if (!s.root) throw new Error('No notes folder is chosen yet. Open ' + brand.name + ' and choose one.');
    if (!vault || vaultRoot !== s.root || Date.now() - loadedAt > 30000) {
      vault = await new Vault(s.root, { exclude: s.exclude || [], keepText: true }).load();
      vaultRoot = s.root;
      loadedAt = Date.now();
    }
    return vault;
  }

  function notify(activity) {
    const act = Object.assign({ at: Date.now(), client }, opts.via ? { via: opts.via } : {}, activity);
    try {
      if (act.served != null) {
        fs.appendFileSync(path.join(DATA, 'usage.jsonl'),
          JSON.stringify({ at: act.at, client, tool: act.tool, served: act.served, whole: Math.max(act.served, act.whole || 0) }) + '\n');
      }
    } catch (e) { /* the data folder may not exist yet */ }
    if (opts.onActivity) return opts.onActivity(act);
    const b = readJson(path.join(DATA, 'bridge.json'));
    if (!b || !b.port) return;
    const body = JSON.stringify(act);
    const req = http.request({
      host: '127.0.0.1', port: b.port, path: '/activity', method: 'POST', timeout: 400,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-app-token': b.token },
    });
    req.on('error', () => {});
    req.on('timeout', () => req.destroy());
    req.end(body);
  }

  async function saveNote(v, args) {
    const body = String(args.text || '').replace(/\r\n/g, '\n').trim();
    if (!body) throw new Error('Nothing to save: the text is empty.');
    if (body.length > 40000) throw new Error('That is too long to save in one go (over 40,000 characters). Save it in parts.');
    const root = fs.realpathSync(v.root);
    const inside = (abs) => { const r = path.relative(root, abs); return r && !r.startsWith('..') && !path.isAbsolute(r); };
    let rel = v.find(String(args.note || ''));
    let made = false;
    if (!rel) {
      const name = cleanName(String(args.note || '').split(/[\\/]/).pop());
      if (!name) throw new Error('Give the note a title.');
      const folderParts = String(args.folder || (String(args.note || '').includes('/') ? String(args.note).split('/').slice(0, -1).join('/') : ''))
        .split(/[\\/]+/).map(cleanName).filter(Boolean);
      rel = [...folderParts, name + '.md'].join('/');
      if (v.excluded(rel)) throw new Error('That folder is hidden from ' + brand.name + ', so notes can’t be saved there. Pick another folder.');
      const abs = path.join(root, rel);
      if (!inside(abs)) throw new Error('Notes can only be saved inside the notes folder.');
      let up = path.dirname(abs);                                             // the nearest folder that exists must be inside
      while (!fs.existsSync(up)) up = path.dirname(up);
      const real = fs.realpathSync(up);
      if (real !== root && !inside(real)) throw new Error('Notes can only be saved inside the notes folder.');
      await fs.promises.mkdir(path.dirname(abs), { recursive: true });
      try { await fs.promises.writeFile(abs, body + '\n', { flag: 'wx' }); made = true; }
      catch (e) { if (e.code !== 'EEXIST') throw e; }                       // made meanwhile: add to it instead
    }
    if (!made) {
      const abs = path.join(root, rel);
      if (!inside(fs.realpathSync(abs))) throw new Error('Notes can only be saved inside the notes folder.');
      const fh = await fs.promises.open(abs, 'a+');
      try {
        const { size } = await fh.stat();
        let sep = '';
        if (size) {
          const n = Math.min(2, size), b = Buffer.alloc(n);
          await fh.read(b, 0, n, size - n);
          const tail = b.toString('utf8');
          sep = tail.endsWith('\n\n') ? '' : tail.endsWith('\n') ? '\n' : '\n\n';
        }
        await fh.appendFile(sep + body + '\n');
      } finally { await fh.close(); }
    }
    vault = null;                                                              // pick the change up next time
    const title = path.basename(rel).replace(/\.md$/i, '');
    notify({ tool: 'save', paths: [rel], title, made });
    return text((made ? 'Saved a new note “' : 'Added to “') + title + '” (' + rel + ').');
  }

  const text = (s) => ({ content: [{ type: 'text', text: s }] });
  const when = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  const list = (a) => (Array.isArray(a) ? a : a ? [a] : []);
  const cap = (r) => {
    const c = r && r.content && r.content[0];
    if (c && typeof c.text === 'string' && c.text.length > MAX_CHARS) c.text = c.text.slice(0, MAX_CHARS) + '\n\n[Cut here: too long for one answer. Ask read_note for fewer sections.]';
    return r;
  };

  async function callTool(name, args) {
    const lic = license.status(DATA);
    if (!lic.ok) return text(brand.name + "'s free trial has ended, so it can't share the user's notes any more. Tell the user: to keep using it, open " + brand.name + ' and enter a licence key in the Your AI panel' + (lic.buyUrl ? ' (licences: ' + lic.buyUrl + ')' : '') + '.');
    const v = await getVault();
    const done = (tool, out, paths, whole, extra) => {
      notify(Object.assign({ tool, paths, served: ctx.tokens(out), whole: whole == null ? ctx.tokens(out) : whole }, extra || {}));
      return text(out);
    };
    switch (name) {
      case 'find_context': {
        const r = await ctx.findContext(v, String(args.question || ''), { budget: args.budget, have: list(args.have) });
        return done('context', r.text, r.paths, r.whole, { query: String(args.question || '') });
      }
      case 'read_note': {
        const p = v.find(args.note);
        if (!p) return text('No note called “' + args.note + '” was found. Try find_context or search_notes.');
        const body = (await v.text(p)) || '';
        const links = v.notes.get(p).links, back = v.backlinks(p);
        const r = ctx.readNote(p, body, { section: args.section, full: args.full === true || args.full === 'true', have: list(args.have) });
        const head = '# ' + v.notes.get(p).name + '\nPath: ' + p + '  ·  Changed: ' + when(v.notes.get(p).mtime) + '  ·  ~' + ctx.fmt(r.whole) + ' tokens in all' +
          '\nLinks to: ' + (links.map((l) => v.notes.get(l).name).join(', ') || 'nothing') +
          '\nLinked from: ' + (back.map((l) => v.notes.get(l).name).join(', ') || 'nothing') + '\n\n';
        return done('read', head + r.body, [p], r.whole + ctx.tokens(head), { mode: r.mode });
      }
      case 'search_notes': {
        const limit = Math.max(1, Math.min(30, Number(args.limit) || 8));
        const hits = await v.search(args.query, limit);
        if (!hits.length) return done('search', 'No notes match “' + args.query + '”.', [], null, { query: String(args.query || '') });
        const out = hits.map((h, i) => (i + 1) + '. ' + h.title + '  (' + h.path + ', ~' + ctx.fmt(ctx.tokens(v.notes.get(h.path).text || '')) + ' tokens)\n   ' + h.snippet).join('\n\n');
        return done('search', out, hits.map((h) => h.path), null, { query: String(args.query || '') });
      }
      case 'note_links': {
        const p = v.find(args.note);
        if (!p) return text('No note called “' + args.note + '” was found.');
        const out = v.notes.get(p).links, back = v.backlinks(p);
        const fmtL = (l) => '- ' + v.notes.get(l).name + '  (' + l + ')';
        return done('links', 'Links from ' + v.notes.get(p).name + ':\n' + (out.map(fmtL).join('\n') || '- none') + '\n\nBacklinks:\n' + (back.map(fmtL).join('\n') || '- none'), [p, ...out, ...back].slice(0, 80));
      }
      case 'recent_notes': {
        const limit = Math.max(1, Math.min(50, Number(args.limit) || 15));
        const items = [...v.notes.values()].sort((a, b) => b.mtime - a.mtime).slice(0, limit);
        return done('recent', items.map((n) => '- ' + n.name + '  (' + n.path + ', changed ' + when(n.mtime) + ')').join('\n'), items.map((n) => n.path));
      }
      case 'save_note':
        if (opts.canSave && !opts.canSave()) return text('Saving is turned off for this connection. Tell the user it can be turned on in ' + brand.name + '’s Your AI panel.');
        return saveNote(v, args);
      case 'notes_overview': {
        const g = v.graph();
        const hubs = g.notes.slice().sort((a, b) => b.deg - a.deg).slice(0, 15);
        const many = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');
        return done('overview', 'Notes folder: ' + g.name + '\n' + many(g.notes.length, 'note') + ', ' + many(g.edges.length, 'link') + '.\n\nGroups:\n' +
          g.groups.map((x) => '- ' + x.name + ': ' + many(x.count, 'note')).join('\n') +
          '\n\nMost connected notes:\n' + hubs.map((h) => '- ' + h.name + ' (' + h.deg + ' links, ' + h.path + ')').join('\n'), hubs.map((h) => h.path));
      }
      default:
        throw new Error('Unknown tool: ' + name);
    }
  }

  async function handle(msg) {
    const { id, method, params } = msg;
    if (method === 'initialize') {
      client = clientLabel(params && params.clientInfo);
      return ({ jsonrpc: '2.0', id, result: {
        protocolVersion: (params && params.protocolVersion) || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: brand.id, version: VERSION },
        instructions: INSTRUCTIONS,
      } });
    }
    if (method === 'ping') return ({ jsonrpc: '2.0', id, result: {} });
    if (method === 'tools/list') return ({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    if (method === 'tools/call') {
      try {
        const r = cap(await callTool(params.name, params.arguments || {}));
        return ({ jsonrpc: '2.0', id, result: r });
      } catch (e) {
        return ({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(e.message || e) }], isError: true } });
      }
    }
    if (id !== undefined && id !== null) return ({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
    return null;
  }

  return { handle, forget: () => { vault = null; } };
}

module.exports = { createServer, TOOLS, INSTRUCTIONS, VERSION, clientLabel };
