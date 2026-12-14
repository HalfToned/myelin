/* Made-up notes: the "demo brain" anyone can open from the welcome card. In a plain
   browser (no Electron) this also stands in for the app's API, so the interface can be
   previewed and tested. */
(function () {
  'use strict';
  const real = !!window.nebula;
  const params = new URLSearchParams(location.search);
  const N = parseInt(params.get('n') || '1200', 10);
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const folders = [['Projects', 0.24, '#ffb347'], ['Research', 0.18, '#3d7bd9'], ['Journal', 0.15, null], ['Reading', 0.1, '#c8552b'], ['Ideas', 0.09, null], ['People', 0.07, null], ['Design', 0.06, '#4fb3e8'], ['Code', 0.05, null], ['Travel', 0.03, '#d6b27c'], ['Recipes', 0.03, null]];
  const words = ['orbit', 'signal', 'garden', 'lantern', 'atlas', 'ember', 'harbor', 'prism', 'echo', 'meadow', 'vector', 'quartz', 'tide', 'compass', 'cipher', 'fable', 'drift', 'summit', 'ripple', 'beacon', 'thread', 'canvas', 'pulse', 'field'];
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const notes = [], groups = [], byFolder = [];
  folders.forEach(([f, share, color], gi) => {
    const count = Math.max(6, Math.round(N * share));
    groups.push({ key: f, name: f, color, count });
    byFolder.push([]);
    for (let i = 0; i < count; i++) {
      const name = i === 0 ? f + ' map' : cap(words[(rnd() * words.length) | 0]) + ' ' + words[(rnd() * words.length) | 0] + ' ' + (i + 1);
      byFolder[gi].push(notes.length);
      notes.push({ path: f + '/' + name + '.md', name, group: gi, deg: 0, size: Math.round(200 + Math.pow(rnd(), 2) * 20000), mtime: Date.now() - rnd() * 1e10, born: Date.now() - Math.pow(rnd(), 0.7) * 1.3e11 });
    }
  });
  const seen = new Set(), edges = [];
  const link = (a, b) => { if (a === b) return; const k = a < b ? a + ':' + b : b + ':' + a; if (seen.has(k)) return; seen.add(k); edges.push([a, b]); notes[a].deg++; notes[b].deg++; };
  byFolder.forEach((list) => { for (let i = 1; i < list.length; i++) if (rnd() < 0.5) link(list[0], list[i]); });
  notes.forEach((n, a) => {
    const k = 1 + ((rnd() * 3) | 0);
    for (let j = 0; j < k; j++) {
      const pool = rnd() < 0.8 ? byFolder[n.group] : null;
      const pickOne = () => (pool ? pool[(rnd() * pool.length) | 0] : (rnd() * notes.length) | 0);
      let b = pickOne(); const c = pickOne();
      if (notes[c].deg > notes[b].deg) b = c;
      link(a, b);
    }
  });
  const graph = { root: real ? 'demo:' : '/Users/you/Notes', name: real ? 'Demo brain' : 'Notes', isObsidian: !real, demo: real, groups, notes, edges };
  const readDemo = async (p) => {
    const i = notes.findIndex((n) => n.path === p);
    if (i < 0) return null;
    const nb = edges.filter((e) => e[0] === i || e[1] === i).map((e) => notes[e[0] === i ? e[1] : e[0]]);
    return { path: p, name: notes[i].name, mtime: notes[i].mtime, links: nb.map((n) => n.path), backlinks: [],
      text: '# ' + notes[i].name + '\n\nA note about **' + notes[i].name.toLowerCase() + '**, with links to ' + nb.slice(0, 3).map((n) => '[[' + n.name + ']]').join(', ') + '.\n\n## Thoughts\n\n- First thing worth keeping\n- Second, with `inline code`\n- Third, see [[' + (nb[0] ? nb[0].name : 'Nowhere') + ']]\n\n> A quiet quote to end on.\n' };
  };
  window.NM = window.NM || {};
  window.NM.demo = { graph, readNote: readDemo };
  if (real) return;
  const handlers = {};
  const emit = (ch, d) => (handlers[ch] || []).forEach((f) => f(d));
  // Opening a folder: reading progress, then the graph, as the real app sends them.
  async function load() {
    emit('progress', { phase: 'start', root: graph.root, name: graph.name });
    const total = notes.length;
    for (let done = 0; done < total; done += 64) {
      await new Promise((r) => setTimeout(r, 22));
      emit('progress', { phase: 'reading', done: Math.min(total, done + 64), total });
    }
    emit('graph', graph);
    return graph;
  }
  let view = {};
  try { view = JSON.parse(localStorage.getItem('nm-view') || '{}'); } catch (e) { /* none */ }
  window.nebula = {
    state: async () => ({ settings: { view }, graph: params.has('loaded') ? graph : null, vaults: [{ name: 'Notes', path: '/Users/you/Notes' }, { name: 'Work', path: '/Users/you/Work' }], claude: { desktop: { connected: false, claudeInstalled: true, path: '~/Library/Application Support/Claude/claude_desktop_config.json' }, codeCommand: 'claude mcp add myelin --scope user -e ELECTRON_RUN_AS_NODE=1 -- "/Applications/Myelin.app/Contents/MacOS/Myelin" ".../mcp/server.js"', codex: { connected: false, installed: true, path: '~/.codex/config.toml' }, codexCommand: 'codex mcp add myelin -- …', usage: { served: 0, whole: 0, calls: 0, today: { served: 0, whole: 0, calls: 0 }, by: {} } }, platform: 'darwin' }),
    chooseFolder: async () => load(),
    openVault: async () => load(),
    readNote: readDemo,
    openInObsidian: async () => {}, reveal: async () => {},
    saveView: async (v) => { localStorage.setItem('nm-view', JSON.stringify(v)); },
    claudeStatus: async () => (await window.nebula.state()).claude,
    claudeConnect: async () => (await window.nebula.state()).claude,
    claudeDisconnect: async () => (await window.nebula.state()).claude,
    codexConnect: async () => (await window.nebula.state()).claude,
    codexDisconnect: async () => (await window.nebula.state()).claude,
    recap: async () => ({ by: { Codex: 9, Claude: 2 }, served: 21000, whole: 140000 }),
    licenseActivate: async () => ({ ok: false, state: (await window.nebula.state()).claude }),
    copy: async () => {},
    on: (ch, cb) => { (handlers[ch] = handlers[ch] || []).push(cb); },
  };
  if (!params.has('still') && params.has('loaded')) {
    const any = () => notes[(Math.random() * notes.length) | 0].path;
    setInterval(() => emit('note-opened', { path: any() }), 9000);
    setInterval(() => emit('claude', { tool: 'search', query: words[(Math.random() * words.length) | 0], paths: [any(), any(), any(), any(), any()] }), 11000);
  }
})();
