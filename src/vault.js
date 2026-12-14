'use strict';
// Reads a folder of Markdown notes (an Obsidian vault or any folder) into a graph:
// notes, groups and links. Shared by the app and by the Claude (MCP) server.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const SKIP_DIRS = new Set(['node_modules', '.git', '.obsidian', '.trash', '.Trash', '.DS_Store']);
const WIKI = /!?\[\[([^\]|#^\n]+)(?:[#^][^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g;
const MDLINK = /\[[^\]\n]*\]\(<?([^)>\s]+?\.md)(?:#[^)\s]*)?>?(?:\s+"[^"]*")?\)/gi;

const toPosix = (p) => p.split(path.sep).join('/');
const stripMd = (p) => p.replace(/\.md$/i, '');
const baseName = (p) => stripMd(p.split('/').pop());

function prettyName(seg) {
  let s = (seg.replace(/\/+$/, '').split('/').pop() || seg).replace(/^\d+[-_. ]*/, '').replace(/[-_]+/g, ' ').trim();
  if (!s) s = seg;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function parsePathTerms(q) {
  const inc = [], exc = [];
  const re = /(-?)path:(?:"([^"]+)"|(\S+))/gi;
  let m;
  while ((m = re.exec(q || ''))) (m[1] ? exc : inc).push((m[2] || m[3]).toLowerCase());
  return { inc, exc };
}

async function walk(root) {
  const out = [];
  async function rec(dir, rel) {
    let ents;
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const e of ents) {
      if (SKIP_DIRS.has(e.name) || (e.isDirectory() && e.name.startsWith('.'))) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) await rec(path.join(dir, e.name), r);
      else if (e.isFile() && /\.md$/i.test(e.name)) out.push(r);
    }
  }
  await rec(root, '');
  return out;
}

function extractLinks(text) {
  const t = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const out = [];
  let m;
  WIKI.lastIndex = 0;
  while ((m = WIKI.exec(t))) out.push({ target: m[1].trim(), md: false });
  MDLINK.lastIndex = 0;
  while ((m = MDLINK.exec(t))) {
    if (/^[a-z]+:\/\//i.test(m[1])) continue;
    let target = m[1];
    try { target = decodeURIComponent(target); } catch (e) { /* keep raw */ }
    out.push({ target, md: true });
  }
  return out;
}

class Vault {
  constructor(root, opts = {}) {
    this.root = root;
    this.keepText = !!opts.keepText;
    this.exclude = (opts.exclude || []).map((s) => s.toLowerCase()).filter(Boolean);
    this.notes = new Map(); // rel path -> note
  }

  get name() { return path.basename(this.root); }
  get isObsidian() { return fs.existsSync(path.join(this.root, '.obsidian')); }

  async readConfig() {
    this.graphCfg = null;
    try { this.graphCfg = JSON.parse(await fsp.readFile(path.join(this.root, '.obsidian', 'graph.json'), 'utf8')); } catch (e) { /* none */ }
    const ex = [...this.exclude];
    if (this.graphCfg && typeof this.graphCfg.search === 'string') ex.push(...parsePathTerms(this.graphCfg.search).exc);
    this.allExclude = ex;
  }

  excluded(rel) {
    const lp = rel.toLowerCase();
    return this.allExclude.some((t) => lp.includes(t));
  }

  async load(onProgress) {
    await this.readConfig();
    const files = (await walk(this.root)).filter((r) => !this.excluded(r));
    this.notes.clear();
    const chunk = 64;
    if (onProgress) onProgress({ phase: 'reading', done: 0, total: files.length });
    for (let i = 0; i < files.length; i += chunk) {
      await Promise.all(files.slice(i, i + chunk).map((rel) => this.readNote(rel)));
      if (onProgress) onProgress({ phase: 'reading', done: Math.min(files.length, i + chunk), total: files.length });
    }
    this.resolveAll();
    return this;
  }

  async readNote(rel) {
    const abs = path.join(this.root, rel);
    let st, text;
    try { st = await fsp.stat(abs); text = await fsp.readFile(abs, 'utf8'); } catch (e) { this.notes.delete(rel); return null; }
    const n = {
      path: rel, name: baseName(rel), size: st.size, mtime: st.mtimeMs,
      born: Math.min(st.mtimeMs, st.birthtimeMs || st.mtimeMs), // when the note was first written
      raw: extractLinks(text), links: [],
    };
    if (this.keepText) n.text = text;
    this.notes.set(rel, n);
    return n;
  }

  buildIndex() {
    this.byBase = new Map();
    this.byPath = new Map();
    for (const rel of this.notes.keys()) {
      const b = baseName(rel).toLowerCase();
      if (!this.byBase.has(b)) this.byBase.set(b, []);
      this.byBase.get(b).push(rel);
      this.byPath.set(stripMd(rel).toLowerCase(), rel);
    }
    for (const list of this.byBase.values()) list.sort((a, b) => a.length - b.length);
  }

  resolve(from, link) {
    let t = link.target.replace(/\\/g, '/');
    const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
    if (link.md || t.startsWith('./') || t.startsWith('../')) {
      const joined = path.posix.normalize((dir ? dir + '/' : '') + t);
      const hit = this.byPath.get(stripMd(joined).toLowerCase());
      if (hit) return hit;
    }
    t = stripMd(t).replace(/^\/+/, '');
    const direct = this.byPath.get(t.toLowerCase());
    if (direct) return direct;
    const list = this.byBase.get(t.split('/').pop().toLowerCase());
    if (!list || !list.length) return null;
    if (t.includes('/')) {
      const tail = list.find((p) => stripMd(p).toLowerCase().endsWith(t.toLowerCase()));
      if (tail) return tail;
    }
    return list.find((p) => p.startsWith(dir + '/')) || list[0];
  }

  resolveNote(n) {
    const set = new Set();
    for (const l of n.raw) {
      const r = this.resolve(n.path, l);
      if (r && r !== n.path) set.add(r);
    }
    n.links = [...set];
  }

  resolveAll() {
    this.buildIndex();
    for (const n of this.notes.values()) this.resolveNote(n);
  }

  // Re-read one note after it changed. Tells you which links it gained.
  async update(rel) {
    if (this.excluded(rel)) return null;
    const before = this.notes.get(rel);
    const old = new Set(before ? before.links : []);
    const n = await this.readNote(rel);
    if (!n) return { removed: true };
    if (!before) this.buildIndex();
    this.resolveNote(n);
    return { created: !before, added: n.links.filter((l) => !old.has(l)), note: n };
  }

  backlinks(rel) {
    const out = [];
    for (const n of this.notes.values()) if (n.links.includes(rel)) out.push(n.path);
    return out;
  }

  // Groups: Obsidian Graph view colour groups when there are any, else the top folder.
  graph() {
    const colorDefs = [];
    const cfg = this.graphCfg;
    if (cfg && Array.isArray(cfg.colorGroups)) {
      cfg.colorGroups.forEach((cg, i) => {
        const terms = parsePathTerms(cg.query).inc;
        if (!terms.length || !cg.color) return;
        colorDefs.push({ key: 'cg' + i, name: prettyName(terms[0]), color: '#' + ((cg.color.rgb >>> 0) & 0xffffff).toString(16).padStart(6, '0'), terms });
      });
    }
    const groups = [];
    const byKey = new Map();
    const groupFor = (key, name, color) => {
      let g = byKey.get(key);
      if (!g) { g = { key, name, color, count: 0, idx: 0 }; byKey.set(key, g); groups.push(g); }
      return g;
    };
    const list = [...this.notes.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
    const assign = list.map((n) => {
      const lp = n.path.toLowerCase();
      const d = colorDefs.find((d) => d.terms.some((t) => lp.includes(t)));
      if (d) return groupFor(d.key, d.name, d.color);
      const top = n.path.includes('/') ? n.path.split('/')[0] : '';
      return groupFor('f:' + top, top ? prettyName(top) : 'Loose notes', null);
    });
    assign.forEach((g) => g.count++);
    groups.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, undefined, { numeric: true }));
    // Fold small groups so the legend stays short.
    let final = groups;
    if (groups.length > 24) { // the renderer colours up to 24 groups
      final = groups.slice(0, 23);
      const other = { key: 'other', name: 'Other', color: null, count: 0 };
      for (const g of groups.slice(23)) { other.count += g.count; g.mergeInto = other; }
      final.push(other);
    }
    final.forEach((g, i) => { g.idx = i; });
    const index = new Map(list.map((n, i) => [n.path, i]));
    const deg = new Array(list.length).fill(0);
    const seen = new Set();
    const edges = [];
    list.forEach((n, i) => {
      for (const t of n.links) {
        const j = index.get(t);
        if (j === undefined) continue;
        const k = i < j ? i + ':' + j : j + ':' + i;
        if (seen.has(k)) continue;
        seen.add(k);
        edges.push([i, j]);
        deg[i]++; deg[j]++;
      }
    });
    return {
      root: this.root,
      name: this.name,
      isObsidian: this.isObsidian,
      groups: final.map((g) => ({ key: g.key, name: g.name, color: g.color, count: g.count })),
      notes: list.map((n, i) => {
        let g = assign[i];
        if (g.mergeInto) g = g.mergeInto;
        return { path: n.path, name: n.name, group: g.idx, deg: deg[i], size: n.size, mtime: n.mtime, born: n.born };
      }),
      edges,
    };
  }

  /* ---------- for Claude */

  async text(rel) {
    const n = this.notes.get(rel);
    if (!n) return null;
    if (n.text != null) return n.text;
    try { return await fsp.readFile(path.join(this.root, rel), 'utf8'); } catch (e) { return null; }
  }

  find(ref) {
    if (!ref) return null;
    const r = ref.replace(/\\/g, '/').replace(/^\/+/, '');
    if (this.notes.has(r)) return r;
    if (this.notes.has(r + '.md')) return r + '.md';
    return this.resolve('', { target: r, md: false });
  }

  async search(query, limit = 10) {
    const terms = String(query || '').toLowerCase().split(/\s+/).filter((t) => t.length > 1);
    if (!terms.length) return [];
    const hits = [];
    for (const n of this.notes.values()) {
      const text = (await this.text(n.path)) || '';
      const lt = text.toLowerCase(), ln = n.name.toLowerCase();
      let score = 0, first = -1;
      for (const t of terms) {
        if (ln.includes(t)) score += 8;
        let idx = lt.indexOf(t), c = 0;
        if (idx >= 0 && (first < 0 || idx < first)) first = idx;
        while (idx >= 0 && c < 20) { c++; idx = lt.indexOf(t, idx + t.length); }
        score += Math.min(c, 20) * 1;
      }
      if (score <= 0) continue;
      const allTerms = terms.every((t) => ln.includes(t) || lt.includes(t));
      if (allTerms) score *= 1.6;
      const s = Math.max(0, first - 80);
      const snippet = first >= 0 ? (s > 0 ? '…' : '') + text.slice(s, s + 240).replace(/\s+/g, ' ').trim() + '…' : '';
      hits.push({ path: n.path, title: n.name, score: Math.round(score * 10) / 10, snippet });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }
}

module.exports = { Vault, extractLinks, prettyName };
