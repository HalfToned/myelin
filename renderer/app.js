/* Myelin: the app — camera, orbs, labels, interface and events. */
(function () {
  'use strict';
const MOD = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+';
  const NM = window.NM, api = window.nebula;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const TAU = Math.PI * 2;

  function h(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  const svg = (d) => '<svg viewBox="0 0 16 16">' + d + '</svg>';
  const ICONS = {
    search: svg('<circle cx="7" cy="7" r="4.6"/><path d="M10.5 10.5 14 14"/>'),
    plug: svg('<path d="M6 1.8v3M10 1.8v3M4.4 4.8h7.2v2.6a3.6 3.6 0 0 1-7.2 0zM8 11v3.2"/>'),
    sliders: svg('<path d="M2 4.5h7.5M13 4.5h1M2 11.5h2M7.5 11.5H14"/><circle cx="11.2" cy="4.5" r="1.6"/><circle cx="5.8" cy="11.5" r="1.6"/>'),
    close: svg('<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/>'),
    layout: svg('<rect x="2" y="2.8" width="12" height="10.4" rx="2"/><path d="M6 2.8v10.4"/>'),
    update: svg('<path d="M8 2v8M4.6 6.8 8 10.2l3.4-3.4M3 13.6h10"/>'),
  };

  /* ---------- palettes: muted on purpose, so the cloud glows rather than shouts */
  const THEMES = [
    { id: 'spectrum', name: 'Spectrum', colors: null }, // vivid, one hue per group
    { id: 'silvergold', name: 'Silver & gold', colors: ['#d8b56d', '#c9cdd5', '#b8954a', '#e6e8ec', '#caa760', '#a8adb7'] },
    { id: 'bw', name: 'Black & white', colors: ['#f2f3f5', '#c4c6cc', '#e0e1e5', '#a9abb2', '#d3d4d9', '#b8bac0'] },
    { id: 'dusk', name: 'Dusk', colors: ['#8ea6c8', '#c4a07f', '#a18fc2', '#8cbfae', '#c38f9a', '#b5ba8a', '#7fadc6', '#c2ad8e', '#9c9fc4', '#a9c19a'] },
    { id: 'graph', name: 'Graph', colors: null },
    { id: 'ember', name: 'Ember', colors: ['#c9836b', '#a65e4b', '#d8a17f', '#8f4e3f', '#dfb796', '#b36e57'] },
    { id: 'tide', name: 'Tide', colors: ['#7395b8', '#5e7fa3', '#90b2cb', '#506e8e', '#a9c4d6', '#6789ad'] },
    { id: 'moss', name: 'Moss', colors: ['#819f7b', '#a4b98b', '#617f64', '#c0cd9f', '#8ba893', '#6f8f6a'] },
    { id: 'aurora', name: 'Aurora', colors: ['#7cc2a7', '#7fa5d6', '#9a8ace', '#c48fc6', '#a7c58b', '#79b6c4'] },
    { id: 'bloom', name: 'Bloom', colors: ['#d48d8d', '#d4a67d', '#c9b47d', '#c88ca7', '#a38cc6', '#d49a8a'] },
  ];
  const FORMS = [
    { id: 'brain', name: 'Brain' },
    { id: 'body', name: 'Spinal cord' },
    { id: 'clusters', name: 'Clusters' },
    // Charts: the same points, laid out flat to answer a question.
    { id: 'timeline', name: 'Timeline', chart: true },
    { id: 'bars', name: 'Bars', chart: true },
    { id: 'wheel', name: 'Wheel', chart: true },
  ];
  const isChart = (id) => FORMS.some((f) => f.id === id && f.chart);
  const DEFAULT_VIEW = {
    theme: 'spectrum', colorBy: 'folder', viewV: 2, groupBy: 'even', order: 'newest', spread: 0.5, scaffold: 0.5, form: 'brain', formT: 0,
    turning: true, speed: 1, links: true, lineAlpha: 0.5, tokenPrice: 3, pointSize: 1, glow: 0.8, orbs: 1, labels: true,
    marks: true, impulses: true, claudeShow: true, hideUnsorted: false, split: 0, grow: true,
    // Light: each 1 = as designed.
    bright: 1, noteBright: 1, orbBright: 1, bloomK: 1, bg: 'black',
    // Colour overrides: folder key -> '#hex', and the assistants' colours ('' = default).
    folderColors: {}, claudeColor: '', codexColor: '',
    // The greeting on the left: 'off' | 'arrival' (fades after a while) | 'always'.
    greet: 'arrival', userName: '', lastVisit: 0, recapNotes: true, recapAI: true, recapTokens: false, recapRevisit: true, recapBusiest: true,
    tableCols: ['folder', 'group', 'born', 'mtime', 'links'],
    // The full interface. Off by default, so the mind stands alone; \\ or the panel icon brings it in.
    panelsOn: false,
    panels: { sidebar: true, search: true, timeline: true, histogram: true, minimap: true, rings: true },
  };
  const CLAUDE_DEF = [227, 161, 127], CODEX_DEF = [128, 186, 255];
  let CLAUDE_RGB = CLAUDE_DEF, CODEX_RGB = CODEX_DEF;
  const rgbFor = (who) => (who === 'Codex' ? CODEX_RGB : CLAUDE_RGB);
  const BACKGROUNDS = [['black', 'Black', [0, 0, 0]], ['ink', 'Ink', [5, 8, 17]], ['graphite', 'Graphite', [17, 17, 20]], ['warm', 'Warm', [12, 9, 7]]];
  const SIDE = -Math.PI / 2; // the spinal form is seen side on, like an anatomy plate

  const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mute = (rgb, k) => { const l = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11; return rgb.map((v) => Math.round(v + (l - v) * k)); };
  // The opposite of mute: further from grey, so a colour survives the bright core and the glow.
  const vivid = (rgb, k = 1.25) => { const l = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11; return rgb.map((v) => Math.max(0, Math.min(255, Math.round(v + (v - l) * k)))); };
  const AMBIENT_RGB = [238, 238, 242]; // the brain's own impulses are white; colour means an assistant used the note
  const hsl = (hdeg, sat, l) => {
    const f = (n) => { const k = (n + hdeg / 30) % 12, a = sat * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

  /* ---------- state */
  let S = Object.assign({}, DEFAULT_VIEW);
  let R = null, graph = null, cloud = null, source = null; // source: the graph as it came; graph: as shown (maybe by date)
  let notes = [], adj = [], byName = new Map(), byPath = new Map();
  let groupRgb = [], colorsF = new Float32Array(NM.MAX_GROUPS * 3), groupA = new Float32Array(NM.MAX_GROUPS).fill(1);
  let recent = [], hubs = [];
  // Growth: the brain fills out as the folder does (see growTargets).
  let gTarget = null, gShown = null, growing = false, shownPaths = null;
  const gmTarget = new Float32Array(NM.MAX_GROUPS), gmShown = new Float32Array(NM.MAX_GROUPS);
  const cam = { sway: 0, yaw: 1.2, pitch: 0.1, zoom: 0.45, tZoom: 1, pan: [0, 0], look: [0, 0, 0], tLook: [0, 0, 0], dist: 5 };
  // The figure always sits at the centre of the open space. frameX nudges it right on the blank
  // start screen; panels (the sidebar, a drawer) move that centre, and the figure drifts after it.
  let frameX = 0;
  const W3 = [1, 0, 0, 0, 0, 0]; // how much of each form is showing: brain, cord, clusters, timeline, bars, wheel
  let orbs = [];
  const pulses = new Map();      // note -> { v, rgb }
  const claudeLit = new Map();   // note -> [seconds left, colour] while an assistant reads it
  let claudeCursor = -1;
  let hover = -1, selected = -1, active = -1, isolate = -1, preview = -1, follow = -1;
  let NAME = document.title; // the app's name, from brand.json
  let mouse = null, drag = null, time = 0, last = 0, spawnAcc = 0;
  // The build-up when a folder opens: links connect, colour comes in, signals start.
  const T_CONNECT = 3.0, T_COLOUR = 2.6, T_FIRE = 3.5;
  let intro = null, tint = 0, reveal = 0, fire = 0, readFrac = 0;
  let blank = null; // the white, empty mind shown before a folder is chosen
  let claudeInfo = null, cloudInfo = null, activity = [], vaults = [];
  let usage = { served: 0, whole: 0, calls: 0, today: { served: 0, whole: 0, calls: 0 }, by: {} };
  const sprites = new Float32Array(8 * 4000), dlines = new Float32Array(7 * 4000);
  const tmp = [0, 0, 0], P = [0, 0, 0];

  const ui = {};
  let saveT = null;
  function saveView() { clearTimeout(saveT); saveT = setTimeout(() => api.saveView(S), 400); }
  function set(key, value) {
    S[key] = value;
    if (key === 'form') S.formT = FORMS.findIndex((f) => f.id === value);
    if (key === 'formT') { const f = FORMS[Math.round(value)].id; if (f !== S.form) { S.form = f; if (f === 'body') turnSide(); else if (isChart(f)) turnFront(); } }
    saveView(); syncControls();
    if (key === 'theme' || key === 'folderColors') applyTheme();
    if (key === 'claudeColor' || key === 'codexColor' || key === 'bg') applyAccents();
    if (key === 'greet' || key === 'userName' || /^recap/.test(key)) renderGreeting(true);
    if (key === 'colorBy' || key === 'groupBy' || key === 'order') rebuild(true);
    if (key === 'spread' || key === 'scaffold' || key === 'marks' || key === 'split') rebuild(false);
    if (key === 'form') { if (value === 'body') turnSide(); else if (isChart(value)) turnFront(); }
    if (key === 'form' || key === 'formT') syncForms();
    if (key === 'panelsOn' || key === 'panels' || key === 'colorBy') syncPanels();
  }
  function turnSide() { const k = Math.round((cam.yaw - SIDE) / TAU); cam.tYaw = k * TAU + SIDE; }
  function turnFront() { cam.tYaw = Math.round(cam.yaw / TAU) * TAU; } // charts are read face on
  function setPanel(k, v) { set('panels', Object.assign({}, S.panels, { [k]: v })); if (v && !S.panelsOn) set('panelsOn', true); }

  /* ---------- boot */
  async function boot() {
    const st = await api.state();
    const saved = (st.settings && st.settings.view) || {};
    S = Object.assign({}, DEFAULT_VIEW, saved);
    S.panels = Object.assign({}, DEFAULT_VIEW.panels, S.panels || {});
    if (S.theme === 'mono') S.theme = 'bw';
    // Settings saved before version 2 had Date as the default colouring: move them to Folder.
    if (Object.keys(saved).length && saved.viewV !== DEFAULT_VIEW.viewV) {
      S.colorBy = 'folder';
      if (S.theme === 'dusk') S.theme = 'spectrum';
      S.viewV = DEFAULT_VIEW.viewV;
      saveView();
    }
    prevVisit = S.lastVisit || 0;
    S.lastVisit = Date.now(); saveView();
    applyAccents();
    S.formT = Math.max(0, FORMS.findIndex((f) => f.id === S.form));
    W3.fill(0); W3[Math.round(S.formT)] = 1;
    NAME = (st.brand && st.brand.name) || document.title;
    vaults = st.vaults || [];
    claudeInfo = st.claude;
    if (st.claude && st.claude.usage) usage = st.claude.usage;
    if (S.form === 'body') cam.yaw = SIDE;
    document.body.classList.add('platform-' + (st.platform === 'darwin' ? 'mac' : st.platform === 'win32' ? 'win' : 'linux'));
    buildChrome(st);
    try { R = new NM.Renderer(document.getElementById('gl')); }
    catch (e) { h('div', 'fatal', document.body, NAME + ' needs WebGL 2, which this computer does not offer. (' + e.message + ')'); return; }
    resize();
    window.addEventListener('resize', resize);
    bindInput();
    api.on('graph', (g) => setGraph(g));
    api.on('progress', onProgress);
    api.on('note-changed', onChanged);
    api.on('note-opened', onOpened);
    api.on('claude', onClaude);
    api.on('cloud', (c) => { cloudInfo = c; if (ui.drawerKind === 'claude') renderClaude(); });
    api.on('update', (u) => { showUpdate(u); if (u.open) toggleUpdate(true); });
    api.on('update-progress', (p) => updateProgress(p));
    api.updateInfo().then((u) => { if (u) showUpdate(u); }).catch(() => {});
    api.on('menu', (cmd) => {
      if (cmd === 'settings') toggleDrawer('settings');
      else if (cmd === 'search') openPalette();
      else if (cmd === 'tour') startTour();
      else if (cmd === 'open-folder') showWelcome(vaults, !!graph);
    });
    if (st.graph) setGraph(st.graph);
    else { showBlank(); if (!st.loading) showWelcome(vaults); }
    requestAnimationFrame(frame);
    // Trial over: open the panel where the licence key goes, once, quietly.
    const lic = st.claude && st.claude.license;
    if (lic && lic.required && !lic.ok) setTimeout(() => openDrawer('claude'), 1200);
  }

  function resize() {
    if (!R) return;
    R.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1));
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayOf = (t) => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / 86400000);
  const fmtDay = (d, withYear) => { const t = new Date(d * 86400000); return t.getUTCDate() + ' ' + MONTHS[t.getUTCMonth()] + (withYear ? ' ' + t.getUTCFullYear() : ''); };
  // Colour by date. Group by "even" splits the notes, oldest to newest, into slices of
  // about the same size (never splitting a day), so the whole spectrum shows however
  // the dates bunch up; "month" and "year" are calendar groups. Each group keeps its
  // rank (0 = newest) for its colour, and its first and last day for the timeline.
  function byDate(g) {
    const N = g.notes.length;
    if (!N) return g;
    const dated = [], undated = [];
    g.notes.forEach((n, i) => { const t = n.born || n.mtime; if (t > 0) dated.push([dayOf(t), i]); else undated.push(i); });
    dated.sort((a, b) => a[0] - b[0]);
    const D = dated.length;
    let spans = []; // [lo, hi, name] into dated, oldest first
    if (S.groupBy === 'month' || S.groupBy === 'year') {
      const yearly = S.groupBy === 'year';
      const keyOf = (d) => { const t = new Date(d * 86400000); return yearly ? t.getUTCFullYear() : t.getUTCFullYear() * 12 + t.getUTCMonth(); };
      const nameOf = (k) => (yearly ? String(k) : MONTHS[k % 12] + ' ' + Math.floor(k / 12));
      for (let j = 0; j < D;) { const k = keyOf(dated[j][0]); let e = j; while (e < D && keyOf(dated[e][0]) === k) e++; spans.push([j, e, nameOf(k)]); j = e; }
      const cap = NM.MAX_GROUPS - 1;
      if (spans.length > cap) { const cut = spans.length - cap + 1; spans = [[0, spans[cut - 1][1], 'Before ' + spans[cut][2]]].concat(spans.slice(cut)); }
    } else if (D) {
      const want = Math.max(1, Math.min(16, Math.round(D / 6)));
      const cuts = [0];
      for (let k = 1; k < want; k++) {
        const prev = cuts[cuts.length - 1], t = Math.max(prev + 1, Math.round((k * D) / want));
        if (t >= D) break;
        // Never split a day: cut at the start or the end of the day's run, whichever is nearer.
        let s0 = t, e0 = t;
        while (s0 > prev && dated[s0][0] === dated[s0 - 1][0]) s0--;
        while (e0 < D && dated[e0][0] === dated[e0 - 1][0]) e0++;
        const c = s0 > prev && t - s0 <= e0 - t ? s0 : e0;
        if (c < D && c > prev) cuts.push(c);
      }
      cuts.push(D);
      const label = (d0, d1) => {
        const a = new Date(d0 * 86400000), b = new Date(d1 * 86400000);
        if (d0 === d1) return fmtDay(d0, true);
        if (a.getUTCFullYear() !== b.getUTCFullYear()) return MONTHS[a.getUTCMonth()] + ' ' + a.getUTCFullYear() + ' – ' + MONTHS[b.getUTCMonth()] + ' ' + b.getUTCFullYear();
        if (a.getUTCMonth() === b.getUTCMonth()) return a.getUTCDate() + '–' + fmtDay(d1, true);
        return fmtDay(d0, false) + ' – ' + fmtDay(d1, true);
      };
      for (let k = 0; k + 1 < cuts.length; k++) spans.push([cuts[k], cuts[k + 1], label(dated[cuts[k]][0], dated[cuts[k + 1] - 1][0])]);
    }
    const L = spans.length;
    const order = spans.map((sp, k) => k);
    if (S.order !== 'oldest') order.reverse();
    const groups = [], group = new Int32Array(N);
    for (const k of order) {
      const [lo, hi, name] = spans[k], gi = groups.length;
      groups.push({ key: 'd' + k, name, color: null, count: hi - lo, rank: L - 1 - k, d0: dated[lo][0], d1: dated[hi - 1][0] });
      for (let j = lo; j < hi; j++) group[dated[j][1]] = gi;
    }
    if (undated.length) {
      const gi = groups.length;
      groups.push({ key: 'undated', name: 'Undated', color: null, count: undated.length, rank: -1 });
      for (const i of undated) group[i] = gi;
    }
    const out = g.notes.map((n, i) => Object.assign({}, n, { group: group[i] }));
    return Object.assign({}, g, { groups, notes: out, byDate: true });
  }
  const cloudOpts = () => ({ spread: S.spread, scaffold: S.scaffold, marks: S.marks, split: S.split });
  let rebuildT = null;
  function rebuild(now) {
    clearTimeout(rebuildT);
    if (!source) { if (blank) showBlank(); return; }
    if (now) setGraph(source); else rebuildT = setTimeout(() => setGraph(source), 160);
  }

  function setGraph(g) {
    source = g;
    if (!g.notes.length) {
      // A folder with no Markdown notes: keep the white mind and say so.
      graph = null; notes = []; cloud = null;
      ui.progress.classList.remove('is-on');
      document.body.classList.remove('is-intro');
      showBlank();
      showWelcome(vaults, false, 'There are no Markdown notes in “' + g.name + '” yet. Choose another folder, or add notes there and they will appear here.');
      return;
    }
    if (S.colorBy === 'date') g = byDate(g);
    const keep = (i) => (i >= 0 && notes[i] ? notes[i].path : null);
    const kSel = keep(selected), kAct = keep(active);
    const fresh = !graph || graph.root !== g.root;
    graph = g;
    blank = null;
    notes = g.notes;
    byPath = new Map(notes.map((n, i) => [n.path, i]));
    byName = new Map();
    notes.forEach((n, i) => { const k = n.name.toLowerCase(); if (!byName.has(k)) byName.set(k, i); });
    adj = notes.map(() => []);
    for (const [a, b] of g.edges) { adj[a].push(b); adj[b].push(a); }
    cloud = NM.buildCloud(g, cloudOpts());
    R.setCloud(cloud, g.edges, notes.map((n) => n.group));
    growTargets(fresh);
    recent = notes.map((n, i) => i).filter((i) => adj[i].length).sort((a, b) => notes[b].mtime - notes[a].mtime).slice(0, 160);
    hubs = notes.map((n, i) => i).sort((a, b) => notes[b].deg - notes[a].deg).slice(0, 24);
    selected = kSel != null && byPath.has(kSel) ? byPath.get(kSel) : -1;
    active = kAct != null && byPath.has(kAct) ? byPath.get(kAct) : -1;
    hover = -1; isolate = -1; preview = -1; follow = -1;
    orbs = []; pulses.clear(); claudeLit.clear(); claudeCursor = -1;
    seen = loadSeen();
    applyTheme();
    renderLegend();
    renderPanels();
    ui.vaultBtn.textContent = g.name;
    renderStats();
    hideWelcome();
    document.body.classList.remove('is-blank');
    frameX = 0;
    if (fresh) { startIntro(); greetShownAt = 0; setTimeout(() => renderGreeting(false), intro ? 5200 : 400); }
  }

  /* ---------- blank start, and the build-up when a folder opens */
  function showBlank() {
    blank = NM.buildCloud({ notes: [], groups: [{ key: '', name: '', color: null, count: 0 }], edges: [] }, cloudOpts());
    cloud = blank;
    R.setCloud(blank, [], []);
    tint = 0; reveal = 0; fire = 0; readFrac = 0;
    document.body.classList.add('is-blank');
    frameX = 0.3; cam.pan = [0.3, 0];
  }
  function onProgress(p) {
    if (p.phase === 'start') {
      hideWelcome();
      frameX = 0;
      setProgress('Reading notes', '', 0);
    } else if (p.phase === 'error') {
      ui.progress.classList.remove('is-on');
      document.body.classList.remove('is-intro');
      if (!graph) showWelcome(vaults);
      toast('Could not open that folder', p.message || '', true);
    } else if (p.phase === 'reading') {
      readFrac = p.total ? p.done / p.total : 1;
      setProgress('Reading notes', p.done.toLocaleString() + ' / ' + p.total.toLocaleString(), readFrac * 0.3);
    }
  }
  function setProgress(label, count, f) {
    ui.progress.classList.add('is-on');
    document.body.classList.add('is-intro');
    if (ui.pLabel.textContent !== label) ui.pLabel.textContent = label;
    if (ui.pCount.textContent !== count) ui.pCount.textContent = count;
    ui.pBar.style.setProperty('--f', clamp(f, 0, 1).toFixed(4));
  }
  function startIntro() {
    intro = { t: 0 };
    tint = 0; reveal = 0; fire = 0;
    setProgress('Connecting links', '0 / ' + graph.edges.length.toLocaleString(), 0.3);
  }
  const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  function updateIntro(dt) {
    if (!intro) return;
    intro.t += dt;
    const t = intro.t, E = graph.edges.length;
    reveal = ease(t / T_CONNECT);
    tint = ease((t - T_CONNECT) / T_COLOUR);
    fire = ease((t - T_CONNECT - T_COLOUR * 0.5) / T_FIRE);
    if (t < T_CONNECT) setProgress('Connecting links', Math.round(E * reveal).toLocaleString() + ' / ' + E.toLocaleString(), 0.3 + 0.45 * reveal);
    else if (t < T_CONNECT + T_COLOUR) setProgress('Bringing in colour', graph.groups.length + (graph.byDate ? (graph.groups.length === 1 ? ' period' : ' periods') : (graph.groups.length === 1 ? ' folder' : ' folders')), 0.75 + 0.25 * tint);
    else if (!intro.done) {
      intro.done = true;
      setProgress('Ready', notes.length.toLocaleString() + ' notes', 1);
      setTimeout(() => { ui.progress.classList.remove('is-on'); document.body.classList.remove('is-intro'); }, 900);
      // The first impulses: out from the busiest notes.
      hubs.slice(0, 6).forEach((hb, k) => setTimeout(() => burst(hb, null, 10), 300 + k * 450));
    }
    if (t > T_CONNECT + T_COLOUR + T_FIRE) intro = null;
  }

  function applyTheme() {
    if (!graph) return;
    const th = THEMES.find((t) => t.id === S.theme) || THEMES[0];
    const base = THEMES.find((t) => t.id === 'dusk').colors; // fallback for groups with no colour of their own
    const G = graph.groups.length;
    groupRgb = graph.groups.map((g, i) => {
      // By date: a vivid spectrum from red (newest) through to violet (oldest).
      if (graph.byDate) {
        if (g.rank < 0) return [150, 152, 162];
        const Gd = graph.groups.filter((x) => x.rank >= 0).length;
        return hsl(Gd > 1 ? (g.rank / (Gd - 1)) * 275 : 0, 0.92, 0.58);
      }
      const own = S.folderColors && S.folderColors[g.key] && NM.controls.fromHex(S.folderColors[g.key]);
      if (own) return own;
      if (g.key === 'other') return [140, 142, 152]; // the leftover folders stay quiet
      const Gs = graph.groups.filter((x) => x.key !== 'other').length;
      if (th.id === 'spectrum') return hsl(Gs > 1 ? (i / (Gs - 1)) * 290 : 200, 0.88, 0.6);
      if (th.id === 'graph') return g.color ? mute(hex(g.color), 0.28) : hex(base[i % base.length]);
      const list = th.colors;
      const c = hex(list[i % list.length]);
      return i >= list.length ? mix(c, [255, 255, 255], 0.18) : c;
    });
    colorsF.fill(0);
    groupRgb.forEach((c, i) => { if (i < NM.MAX_GROUPS) { colorsF[i * 3] = c[0] / 255; colorsF[i * 3 + 1] = c[1] / 255; colorsF[i * 3 + 2] = c[2] / 255; } });
    renderLegend();
    renderPanels();
  }

  // The assistants' colours and the background, as chosen in Customize.
  function applyAccents() {
    CLAUDE_RGB = (S.claudeColor && NM.controls.fromHex(S.claudeColor)) || CLAUDE_DEF;
    CODEX_RGB = (S.codexColor && NM.controls.fromHex(S.codexColor)) || CODEX_DEF;
    const st = document.documentElement.style;
    st.setProperty('--claude', 'rgb(' + CLAUDE_RGB.join(',') + ')');
    st.setProperty('--codex', 'rgb(' + CODEX_RGB.join(',') + ')');
    const bg = (BACKGROUNDS.find((b) => b[0] === S.bg) || BACKGROUNDS[0])[2];
    st.setProperty('--bg', 'rgb(' + bg.join(',') + ')');
    bgF = bg.map((v) => v / 255);
  }
  let bgF = [0.016, 0.016, 0.024];

  /* ---------- positions */
  function worldPos(ni, out) {
    const p = cloud.primary[ni] * 3, A = cloud.A, B = cloud.B, C = cloud.C, D = cloud.D, E = cloud.E, F = cloud.F;
    for (let k = 0; k < 3; k++) {
      const q = p + k;
      out[k] = A[q] * W3[0] + B[q] * W3[1] + C[q] * W3[2] + D[q] * W3[3] + E[q] * W3[4] + F[q] * W3[5];
    }
    return out;
  }

  /* ---------- signals: impulses that run along the curved links, there and back */
  function spawnOrb(a, b, o) {
    if (a < 0 || b < 0 || a === b) return;
    if (orbs.length > (o.burst ? 220 : 70)) return;
    worldPos(a, P); worldPos(b, tmp);
    const len = Math.hypot(P[0] - tmp[0], P[1] - tmp[1], P[2] - tmp[2]);
    orbs.push({
      a, b, t: 0, leg: 0, legs: o.legs || 2,
      dur: o.dur || 0.45 + len * 0.55 + Math.random() * 0.25,
      rest: 0.15 + Math.random() * 0.35,
      delay: o.delay || 0,
      rgb: o.rgb || AMBIENT_RGB,
      size: o.size || 5,
      alpha: o.alpha || 0.95,
      claude: !!o.claude,
    });
  }
  function spawnAmbient() {
    let a;
    if (recent.length && Math.random() < 0.6) a = recent[Math.floor(Math.pow(Math.random(), 2) * recent.length)];
    else a = Math.floor(Math.random() * notes.length);
    if (!adj[a] || !adj[a].length) return;
    spawnOrb(a, adj[a][Math.floor(Math.random() * adj[a].length)], { legs: 2 });
  }
  function burst(ni, rgb, max) {
    if (ni < 0 || !adj[ni]) return;
    const nb = adj[ni].slice().sort(() => Math.random() - 0.5).slice(0, max || 28);
    nb.forEach((j, k) => spawnOrb(ni, j, { legs: 2, delay: k * 0.04, size: 5.5, burst: true, rgb }));
    pulse(ni, 1, rgb);
  }
  function pulse(ni, v, rgb) {
    if (ni < 0) return;
    const p = pulses.get(ni);
    pulses.set(ni, { v: Math.max(v, p ? p.v : 0), rgb: rgb || mix(groupRgb[notes[ni].group], [255, 255, 255], 0.5) });
  }

  /* ---------- events from the folder and from Claude */
  function onOpened(e) {
    const i = byPath.get(e.path);
    if (i === undefined) return;
    active = i;
    burst(i);
  }
  function onChanged(e) {
    const i = byPath.get(e.path);
    if (i === undefined) return;
    const warm = [236, 204, 158];
    pulse(i, 0.8, warm);
    const added = (e.added || []).map((p) => byPath.get(p)).filter((j) => j !== undefined);
    for (const j of added) spawnOrb(i, j, { legs: 1, size: 6, rgb: warm, burst: true });
    if (!added.length && adj[i].length) spawnOrb(i, adj[i][Math.floor(Math.random() * adj[i].length)], { legs: 2, rgb: warm });
    notes[i].mtime = Date.now();
    if (!recent.includes(i) && adj[i].length) recent.unshift(i);
  }
  // An assistant (Claude or Codex) used the notes: light what it read, and count the tokens.
  function onClaude(act) {
    const who = act.client || 'Claude';
    const rgb = rgbFor(who);
    if (act.served != null) addUsage(who, act.served, act.whole);
    const idx = (act.paths || []).map((p) => byPath.get(p)).filter((j) => j !== undefined).slice(0, 30);
    const show = S.claudeShow;
    let from = claudeCursor >= 0 ? claudeCursor : hubs[0] !== undefined ? hubs[0] : idx[0];
    if (show) idx.forEach((j, k) => {
      spawnOrb(from, j, { legs: 1, claude: true, rgb: vivid(rgb), size: 6.5, delay: k * 0.16, burst: true, alpha: 0.9 });
      claudeLit.set(j, [16 + k * 0.16, rgb]);
    });
    if (idx.length) claudeCursor = idx[0];
    const verb = { context: 'pulled context on', search: 'searched', read: 'read', links: 'followed links from', recent: 'looked at recent notes', overview: 'took an overview', save: act.made ? 'saved a new note' : 'added to' }[act.tool] || act.tool;
    let what = '';
    if (act.tool === 'search' || act.tool === 'context') what = '“' + (act.query || '') + '”  ·  ' + idx.length + ' notes';
    else if (act.tool === 'read' || act.tool === 'links') what = idx.length ? notes[idx[0]].name : '';
    else if (act.tool === 'save') what = act.title || '';
    else what = idx.length + ' notes';
    if (act.via === 'cloud') what = (what ? what + '  ·  ' : '') + 'in the cloud';
    const saved = act.served != null ? Math.max(0, (act.whole || 0) - act.served) : 0;
    if (show) toast(verb, what, who);
    activity.unshift({ who, verb, what: what + (saved > 0 ? '  ·  ' + fmtTok(saved) + ' tokens saved' : ''), at: Date.now() });
    activity = activity.slice(0, 30);
    ui.claudeBtn.classList.add('has-dot');
    clearTimeout(ui.dotT);
    ui.dotT = setTimeout(() => ui.claudeBtn.classList.remove('has-dot'), 20000);
    if (ui.drawerKind === 'claude') renderClaude();
  }
  const fmtTok = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n)));
  function addUsage(who, served, whole) {
    whole = Math.max(served, whole || 0);
    const b = usage.by[who] || (usage.by[who] = { served: 0, whole: 0, calls: 0 });
    for (const t of [usage, usage.today, b]) { t.served += served; t.whole += whole; t.calls++; }
  }
  const savedTok = (u) => Math.max(0, u.whole - u.served);
  function renderStats() {
    if (!ui.stats) return;
    const parts = [];
    if (graph) parts.push(notes.length.toLocaleString() + ' notes', graph.edges.length.toLocaleString() + ' links');
    ui.stats.textContent = parts.join('  ·  ');
  }
  // A short line at the bottom right: by an assistant (who), or from the app itself (who === true).
  function toast(verb, what, who) {
    const plain = who === true;
    const t = h('div', 'toast' + (plain ? ' plain' : '') + (who === 'Codex' ? ' codex' : ''), ui.toasts);
    h('b', null, t, plain ? verb : (who || 'Claude') + ' ' + verb);
    if (what) h('span', null, t, what);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 700); }, 5200);
    while (ui.toasts.children.length > 3) ui.toasts.firstChild.remove();
  }

  /* ---------- frame */
  /* ---------- growth: the brain fills out as the folder does.
     A folder with a few notes is a faint outline of the brain with its notes in it; as
     notes are added, the rest of the brain fills in, until about 1,200 notes' worth
     (long notes count for more) shows the whole brain. Notes added while the app is
     open grow in where they land. */
  const FULL = 1200;
  function fullness() {
    let chars = 0;
    for (const n of notes) chars += n.size || 0;
    return clamp(Math.sqrt((notes.length + chars / 2000) / FULL), 0, 1);
  }
  function growTargets(fresh) {
    if (!notes.length) return;
    const N = notes.length;
    const before = !fresh && gShown && shownPaths ? new Map(shownPaths.map((p, i) => [p, gShown[i]])) : null;
    gTarget = new Float32Array(N).fill(1);
    gShown = new Float32Array(N);
    notes.forEach((n, i) => { gShown[i] = !before ? 1 : before.has(n.path) ? before.get(n.path) : 0; });
    shownPaths = notes.map((n) => n.path);
    gmTarget.fill(fullness());
    if (fresh) gmShown.set(gmTarget);
    R.setGrowth(gShown);
    growing = true;
    // The first time a folder is still small, say why the brain is faint.
    if (fresh && S.grow && gmTarget[0] < 0.4 && !localStorage.getItem('grow-hint')) {
      localStorage.setItem('grow-hint', '1');
      setTimeout(() => toast('Your ' + NAME + ' is just starting', 'The brain fills out as you add notes.', true), 6500);
    }
  }
  function stepGrowth(dt) {
    if (!growing || !gShown) return;
    const k = Math.min(1, dt * 1.2);
    let moving = false;
    for (let i = 0; i < gShown.length; i++) {
      const d = gTarget[i] - gShown[i];
      if (d === 0) continue;
      if (Math.abs(d) < 0.004) gShown[i] = gTarget[i]; else { gShown[i] += d * k; moving = true; }
    }
    for (let g = 0; g < NM.MAX_GROUPS; g++) {
      const d = gmTarget[g] - gmShown[g];
      if (Math.abs(d) < 0.002) gmShown[g] = gmTarget[g]; else { gmShown[g] += d * k * 0.5; moving = true; }
    }
    R.setGrowth(gShown);
    growing = moving;
  }

  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, last ? (ts - last) / 1000 : 0.016);
    last = ts;
    time += dt;
    if (!R) return;
    if (!graph) { if (blank) drawBlank(dt); else R.draw({ w: W3, px: 1, time, glow: 0, lineA: 0, colors: colorsF, groupA }, sprites, 0, dlines, 0); return; }
    update(dt);
    draw();
    if (onP('minimap') && (mmAcc += dt) > 1 / 30) { mmAcc = 0; drawMinimap(); }
  }
  let mmAcc = 1;
  // Idle turning: how long after the last touch it starts again, and how far in it is (0..1).
  const IDLE_AFTER = 2.5;
  let lastTouch = -10, spinK = 0, swayT = 0;
  const touch = () => { lastTouch = time; };

  function morphAndCamera(dt) {
    // Morph between forms.
    // The Form slider can rest between two shapes: Brain 0, Spinal cord 1, Clusters 2,
    // then the charts: Timeline 3, Bars 4, Wheel 5.
    const ft = clamp(S.formT, 0, W3.length - 1);
    const k = 1 - Math.exp(-dt * 2.2);
    let sum = 0;
    for (let i = 0; i < W3.length; i++) { W3[i] += (Math.max(0, 1 - Math.abs(ft - i)) - W3[i]) * k; sum += W3[i]; }
    for (let i = 0; i < W3.length; i++) W3[i] /= sum;
    const chartW = W3[3] + W3[4] + W3[5];

    if (cam.tYaw != null) {
      cam.yaw += (cam.tYaw - cam.yaw) * (1 - Math.exp(-dt * 2.5));
      cam.pitch += (0.04 - cam.pitch) * (1 - Math.exp(-dt * 2.5));
      if (Math.abs(cam.tYaw - cam.yaw) < 0.01 || drag) cam.tYaw = null;
    }
    // Left alone, the mind turns slowly and sways a little, as if breathing. Touching it
    // (dragging, scrolling, pointing at a note, the minimap) holds it still; a few seconds
    // after you let go it eases back into motion.
    const idle = time - lastTouch > IDLE_AFTER && !drag && hover < 0 && cam.tYaw == null;
    spinK += ((S.turning && idle ? 1 : 0) - spinK) * (1 - Math.exp(-dt * (idle ? 0.6 : 4)));
    cam.yaw += dt * 0.085 * S.speed * spinK * (W3[1] > 0.5 ? 0.7 : 1) * (1 - chartW); // a chart holds still, face on
    swayT += dt * spinK * S.speed;
    cam.sway = 0.07 * Math.sin(swayT * 0.21) * spinK;
    const kc = 1 - Math.exp(-dt * 4);
    // Keep the figure centred in the space the panels leave free, drifting there smoothly.
    const leftIn = document.body.classList.contains('has-sidebar') ? 188 : 0;
    const rightIn = ui.drawerKind && R.W > 700 ? 352 : 0;
    const kp = 1 - Math.exp(-dt * 3.5);
    cam.pan[0] += (frameX + (leftIn - rightIn) / Math.max(1, R.W) - cam.pan[0]) * kp;
    cam.pan[1] += (0 - cam.pan[1]) * kp;
    cam.zoom += (cam.tZoom - cam.zoom) * (1 - Math.exp(-dt * (cam.zoom < 0.9 && time < 4 ? 1.3 : 6)));
    if (follow >= 0) worldPos(follow, cam.tLook);
    for (let i = 0; i < 3; i++) cam.look[i] += (cam.tLook[i] - cam.look[i]) * kc;
    const ext = W3.reduce((s, w, i) => s + w * (cloud.extents[i] || 1), 0);
    cam.dist = (4.9 * ext) / cam.zoom;
    // In the spinal form, frame the brain and upper cord; the cord runs off the bottom.
    const lift = 0.45 * W3[1];
    // With the table open, the figure moves up and shrinks into the space above it.
    tableK += ((TB.open ? 1 : 0) - tableK) * (1 - Math.exp(-dt * 5));
    R.setCamera(Object.assign({}, cam, {
      pitch: cam.pitch + cam.sway,
      yaw: cam.yaw + 0.16 * Math.sin(swayT * 0.17) * spinK * chartW, // a chart sways a little, so it still reads as made of points in space
      look: [cam.look[0], cam.look[1] + lift, cam.look[2]],
      pan: [cam.pan[0], cam.pan[1] + 0.44 * tableK],
      dist: cam.dist * (1 + tableK * (0.43 + 0.75 * W3[1])), // the tall spinal form needs to shrink more to fit above the table
    }));
  }
  function drawBlank(dt) {
    morphAndCamera(dt);
    groupA.fill(1);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    R.draw({ w: W3, time, tint: 0, reveal: 0, glow: 1.5, bloom: 0.5,
      px: dpr * S.pointSize * 1.35 * clamp(Math.pow(cam.zoom, 0.45), 0.7, 2.6) * clamp(R.H / 900, 0.75, 1.4),
      cap: dpr * S.pointSize * 13,
      lineA: 0, colors: colorsF, groupA }, sprites, 0, dlines, 0);
  }

  function update(dt) {
    morphAndCamera(dt);
    stepGrowth(dt);
    updateIntro(dt);

    // Isolate a group (legend), or preview one on hover.
    const iso = preview >= 0 ? preview : isolate;
    for (let g = 0; g < NM.MAX_GROUPS; g++) {
      groupA[g] = iso < 0 ? 1 : g === iso ? 1.35 : 0.14;
      if (S.hideUnsorted && g !== iso && isUnsorted(g)) groupA[g] *= 0.1;
    }

    // Hover.
    const nh = mouse && !drag ? pick(mouse.x, mouse.y) : tableHover; // a table row lights its note
    if (nh !== hover) { hover = nh; if (mouse || hover < 0) updateTip(); }
    if (hover >= 0 && mouse) placeTip();
    document.getElementById('gl').classList.toggle('is-hover', hover >= 0);

    // Orbs.
    if (S.impulses && S.orbs > 0 && graph.edges.length && fire > 0) {
      spawnAcc += dt * fire * S.orbs * clamp(0.6 + graph.edges.length / 1200, 0.6, 3.5);
      while (spawnAcc >= 1) { spawnAcc -= 1; spawnAmbient(); }
    }
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i];
      if (o.delay > 0) { o.delay -= dt; continue; }
      o.t += dt / o.dur;
      if (o.t >= 1) {
        const arrived = o.leg % 2 === 0 ? o.b : o.a;
        pulse(arrived, o.claude ? 0.9 : 0.55, o.claude ? o.rgb : null);
        o.leg++;
        if (o.leg >= o.legs) { orbs[i] = orbs[orbs.length - 1]; orbs.pop(); continue; }
        o.t = 0;
        o.delay = o.rest; // a short pause at the far note before it fires back
      }
    }
    for (const [i, p] of pulses) { p.v -= dt * 1.5; if (p.v <= 0) pulses.delete(i); }
    for (const [i, v] of claudeLit) { const n = v[0] - dt; if (n <= 0) claudeLit.delete(i); else v[0] = n; }
  }

  function pick(mx, my) {
    let best = -1, bd = 1e9;
    for (let i = 0; i < notes.length; i++) {
      worldPos(i, P);
      R.project(P[0], P[1], P[2], tmp);
      const dx = tmp[0] - mx, dy = tmp[1] - my, d = dx * dx + dy * dy;
      if (d > 140) continue;
      const score = d + tmp[2] * 20; // prefer the nearer of two overlapping notes
      if (score < bd) { bd = score; best = i; }
    }
    return best;
  }

  function draw() {
    let sn = 0, ln = 0;
    const sp = (x, y, z, rgb, a, size) => {
      if (sn >= 4000) return;
      const o = sn * 8;
      sprites[o] = x; sprites[o + 1] = y; sprites[o + 2] = z;
      sprites[o + 3] = rgb[0] / 255; sprites[o + 4] = rgb[1] / 255; sprites[o + 5] = rgb[2] / 255; sprites[o + 6] = a; sprites[o + 7] = size;
      sn++;
    };
    const line = (p, q, rgb, a) => {
      if (ln >= 3998) return;
      for (const v of [p, q]) {
        const o = ln * 7;
        dlines[o] = v[0]; dlines[o + 1] = v[1]; dlines[o + 2] = v[2];
        dlines[o + 3] = rgb[0] / 255; dlines[o + 4] = rgb[1] / 255; dlines[o + 5] = rgb[2] / 255; dlines[o + 6] = a;
        ln++;
      }
    };
    const pa = [0, 0, 0], pb = [0, 0, 0], q0 = [0, 0, 0], q1 = [0, 0, 0];
    const axis = cloud.spineAxis;
    // A stretch of the curved link from t0 to t1, fading from a0 to a1.
    const arc = (A, B, t0, t1, n, rgb, a0, a1) => {
      NM.bendPoint(A, B, t0, W3, axis, q0);
      for (let k = 1; k <= n; k++) {
        const u = t0 + ((t1 - t0) * k) / n;
        NM.bendPoint(A, B, u, W3, axis, q1);
        line(q0, q1, rgb, a0 + ((a1 - a0) * k) / n);
        q0[0] = q1[0]; q0[1] = q1[1]; q0[2] = q1[2];
      }
    };

    // What is lit: the hovered or selected note, its links and neighbours.
    const lit = hover >= 0 ? hover : selected;
    if (lit >= 0) {
      const c = mix(groupRgb[notes[lit].group], [255, 255, 255], 0.35);
      worldPos(lit, pa);
      for (const j of adj[lit].slice(0, 300)) {
        worldPos(j, pb);
        arc(pa, pb, 0, 1, 12, c, 0.3, 0.3);
        sp(pb[0], pb[1], pb[2], mix(groupRgb[notes[j].group], [255, 255, 255], 0.3), 0.55, 4.5);
      }
      sp(pa[0], pa[1], pa[2], [255, 252, 246], 0.95, 10);
    }
    if (active >= 0 && active !== lit) { worldPos(active, pa); sp(pa[0], pa[1], pa[2], [240, 226, 200], 0.7, 8); }
    for (const [i, p] of pulses) { worldPos(i, pa); sp(pa[0], pa[1], pa[2], p.rgb, Math.min(1, p.v) * 0.9, -(4 + p.v * 7)); }
    for (const [i, [t, c]] of claudeLit) { worldPos(i, pa); sp(pa[0], pa[1], pa[2], c, 0.35 + 0.4 * Math.min(1, t / 6), 6.5); }

    // The charts' baselines.
    for (const ax of cloud.axes || []) { const a = W3[ax.f]; if (a > 0.02) line(ax.a, ax.b, [200, 200, 206], 0.3 * a); }

    // Signals: a crisp head running along the curve, a short bright streak behind
    // it, and the nerve it travels on lit faintly for the length of the trip.
    for (const o of orbs) {
      if (o.delay > 0) continue;
      const fwd = o.leg % 2 === 0;
      worldPos(fwd ? o.a : o.b, pa); worldPos(fwd ? o.b : o.a, pb);
      const e = o.t * 0.7 + o.t * o.t * (3 - 2 * o.t) * 0.3;
      const flick = 0.82 + Math.random() * 0.18;
      let a = o.alpha * flick;
      if (o.leg === 0) a *= Math.min(1, o.t * 6);
      NM.bendPoint(pa, pb, e, W3, axis, P);
      sp(P[0], P[1], P[2], o.rgb, a, -o.size);
      arc(pa, pb, Math.max(0, e - 0.2), e, 6, o.rgb, 0, 0.55 * a);
      arc(pa, pb, 0, 1, 10, o.rgb, (o.claude ? 0.14 : 0.07) * a, (o.claude ? 0.14 : 0.07) * a);
    }

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    R.draw({
      w: W3, time,
      px: dpr * S.pointSize * 1.35 * clamp(Math.pow(cam.zoom, 0.45), 0.7, 2.6) * clamp(R.H / 900, 0.75, 1.4),
      cap: dpr * S.pointSize * 13,
      glow: S.glow * (1 + 1.0 * (1 - tint)), bloom: (0.5 + 0.5 * tint) * S.bloomK, tint, reveal,
      bright: S.bright, noteK: S.noteBright, orbK: S.orbBright, bg: bgF,
      lineA: S.links ? S.lineAlpha * 0.12 * clamp(Math.sqrt(2500 / Math.max(1, graph.edges.length)), 0.55, 2.4) : 0,
      colors: colorsF, groupA,
      floor: S.grow ? 0 : 1, fillFloor: S.grow ? 0.3 : 1, lineFloor: S.grow ? 0 : 1, groupM: S.grow ? gmShown : null,
    }, sprites, sn, dlines, ln);
    drawLabels(lit);
  }

  /* ---------- labels */
  const pool = [];
  function labelEl(i) {
    while (pool.length <= i) pool.push(h('div', 'lbl', ui.labels));
    return pool[i];
  }
  function drawLabels(lit) {
    let n = 0;
    const W = R.W, H = R.H;
    const put = (x, y, text, cls, alpha) => {
      if (x < -200 || x > W + 50 || y < -20 || y > H + 20) return;
      const e = labelEl(n++);
      if (e.textContent !== text) e.textContent = text;
      if (e.className !== 'lbl ' + cls) e.className = 'lbl ' + cls;
      e.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)';
      e.style.opacity = alpha;
    };
    const pa = [0, 0, 0];
    if (S.labels && graph) {
      // Group names, in the cluster form and the charts (and when a folder is singled out).
      const chartW = W3[3] + W3[4] + W3[5];
      const gA = Math.max(W3[2] + chartW, isolate >= 0 || preview >= 0 ? 0.6 : 0);
      if (gA > 0.05) {
        graph.groups.forEach((g, gi) => {
          const iso = preview >= 0 ? preview : isolate;
          if (iso >= 0 && iso !== gi && W3[2] + chartW < 0.5) return;
          const an = cloud.anchors[gi];
          let x = 0, y = 0, z = 0;
          for (let f = 0; f < W3.length; f++) { x += an[f][0] * W3[f]; y += an[f][1] * W3[f]; z += an[f][2] * W3[f]; }
          R.project(x, y, z, tmp);
          let t = g.name;
          if (W3[4] > 0.5 && t.length > 14) t = t.slice(0, 13) + '…'; // bars stand close together
          const a = gA * (lit >= 0 ? 0.35 : 0.9) * (iso >= 0 && iso !== gi ? 0.3 : 1);
          // Timeline lanes are named from their left end; everything else is centred.
          const half = t.length * 3.6 + 8;
          put(tmp[0] - half * (1 - W3[3]), tmp[1] - 10, t, chartW > W3[2] ? 'is-axis' : 'is-group', a);
        });
      }
      // Dates under the timeline, counts over the bars.
      for (const tk of cloud.ticks || []) {
        const a = W3[tk.f];
        if (a < 0.05) continue;
        R.project(tk.p[0], tk.p[1], tk.p[2], tmp);
        put(tmp[0] - tk.t.length * 3.1, tmp[1] + (tk.under ? 6 : -16), tk.t, 'is-tick', a * (lit >= 0 ? 0.4 : 0.85));
      }
    }
    const nameAt = (i, cls, a) => {
      worldPos(i, pa); R.project(pa[0], pa[1], pa[2], tmp);
      let t = notes[i].name; if (t.length > 44) t = t.slice(0, 43) + '…';
      put(tmp[0] + 10, tmp[1] - 8, t, cls, a);
    };
    if (lit >= 0) {
      if (S.labels) adj[lit].slice(0, 18).forEach((j) => nameAt(j, '', 0.75));
      nameAt(lit, 'is-main', 1);
    }
    if (active >= 0 && active !== lit) nameAt(active, '', 0.85);
    let c = 0;
    for (const [i, [t]] of claudeLit) { if (c++ > 10 || i === lit) continue; nameAt(i, 'is-claude', Math.min(1, t / 4)); }
    for (let i = n; i < pool.length; i++) if (pool[i].style.opacity !== '0') pool[i].style.opacity = 0;
  }

  /* ---------- tooltip */
  function updateTip() {
    const t = ui.tip;
    if (hover < 0) { t.classList.remove('is-on'); return; }
    const n = notes[hover];
    t.firstChild.textContent = n.name;
    t.lastChild.textContent = (graph.groups[n.group] ? graph.groups[n.group].name + '  ·  ' : '') + adj[hover].length + (adj[hover].length === 1 ? ' link' : ' links');
    t.classList.add('is-on');
  }
  function placeTip() {
    const t = ui.tip, x = Math.min(mouse.x + 16, window.innerWidth - t.offsetWidth - 12), y = Math.min(mouse.y + 18, window.innerHeight - t.offsetHeight - 12);
    t.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
  }

  /* ---------- input */
  function bindInput() {
    const c = document.getElementById('gl');
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      touch();
      c.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
    });
    c.addEventListener('pointermove', (e) => {
      mouse = { x: e.clientX, y: e.clientY };
      if (!drag) return;
      touch();
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 4) drag.moved = true;
      if (drag.moved) {
        c.classList.add('is-drag');
        cam.yaw += dx * 0.0055; cam.pitch = clamp(cam.pitch + dy * 0.0055, -1.35, 1.35);
      }
      drag.x = e.clientX; drag.y = e.clientY;
    });
    c.addEventListener('pointerup', (e) => {
      const d = drag; drag = null; c.classList.remove('is-drag');
      if (d && !d.moved) {
        const i = pick(e.clientX, e.clientY);
        if (i >= 0) openNote(i);
        else { selected = -1; isolate = -1; follow = -1; renderLegend(); if (ui.drawerKind === 'reader') closeDrawer(); }
      }
    });
    c.addEventListener('pointerleave', () => { mouse = null; });
    c.addEventListener('dblclick', (e) => { const i = pick(e.clientX, e.clientY); if (i >= 0) flyTo(i); });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      touch();
      // Zoom about the figure's centre, never toward the cursor, so it can't wander off screen.
      cam.tZoom = clamp(cam.tZoom * Math.exp(-e.deltaY * 0.0016), 0.35, 16); cam.zoom = cam.tZoom;
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key === ',') { e.preventDefault(); toggleDrawer('settings'); return; }
      if (e.key === 'Escape') { if (tour) endTour(); else if (TB.open && !ui.drawerKind) toggleTable(false); else if (ui.palette.classList.contains('is-open')) closePalette(); else if (ui.drawerKind) closeDrawer(); else { selected = -1; isolate = -1; follow = -1; renderLegend(); } return; }
      if (typing) return;
      if (e.key === ' ') { e.preventDefault(); set('turning', !S.turning); }
      else if (e.key >= '1' && e.key <= String(FORMS.length) && e.key.length === 1) set('form', FORMS[+e.key - 1].id);
      else if (e.key === 'r' || e.key === 'R') resetView();
      else if (e.key === '\\') set('panelsOn', !S.panelsOn);
      else if (e.key === 't' || e.key === 'T') toggleTable();
      else if (e.key === '/') { e.preventDefault(); openPalette(); }
    });
  }
  function resetView() { cam.tZoom = 1; cam.tLook = [0, 0, 0]; follow = -1; selected = -1; isolate = -1; renderLegend(); }
  function flyTo(i) { follow = i; cam.tZoom = Math.max(cam.tZoom, 3); }

  /* ---------- chrome */
  function buildChrome(st) {
    const root = document.getElementById('ui');
    ui.labels = document.getElementById('labels');

    ui.greet = h('div', 'greet', root);
    const top = h('div', 'topbar', root);
    const brand = h('div', 'brand', top);
    h('span', 'wordmark', brand, NAME);
    ui.vaultBtn = h('button', 'vault-btn', brand, '');
    ui.vaultBtn.title = 'Choose another notes folder';
    ui.vaultBtn.addEventListener('click', () => showWelcome(vaults, true));
    const tools = h('div', 'tools', top);
    const iconBtn = (name, title, fn) => { const b = h('button', 'icon', tools); b.innerHTML = ICONS[name]; b.title = title; b.addEventListener('click', fn); return b; };
    ui.updateBtn = iconBtn('update', 'Update available', () => toggleUpdate());
    ui.updateBtn.classList.add('update');
    ui.updateBtn.hidden = true;
    ui.searchBtn = iconBtn('search', 'Search notes  ' + MOD + 'K', openPalette);
    ui.claudeBtn = iconBtn('plug', 'Claude', () => toggleDrawer('claude'));
    h('span', 'dot', ui.claudeBtn);
    ui.settingsBtn = iconBtn('sliders', 'Customize  ' + MOD + ',', () => toggleDrawer('settings'));
    ui.panelsBtn = iconBtn('layout', 'Full interface  \\', () => set('panelsOn', !S.panelsOn));
    buildPanels(root, top);

    ui.legend = h('div', 'legend', root);
    ui.forms = h('div', 'forms', root);
    FORMS.forEach((f, i) => {
      if (f.chart && !FORMS[i - 1].chart) h('span', 'form-sep', ui.forms);
      const b = h('button', 'form-btn', ui.forms, f.name);
      b.title = f.name + '  (' + (i + 1) + ')';
      b.dataset.form = f.id;
      b.addEventListener('click', () => set('form', f.id));
    });
    syncForms();
    ui.stats = h('div', 'stats', root);
    ui.toasts = h('div', 'toasts', root);
    ui.tip = h('div', 'tip', root);
    h('div', 't1', ui.tip); h('div', 't2', ui.tip);

    ui.drawer = h('div', 'drawer', root);
    const head = h('div', 'drawer-head', ui.drawer);
    ui.drawerTitle = h('div', 'drawer-title', head);
    const x = h('button', 'icon', head); x.innerHTML = ICONS.close; x.addEventListener('click', closeDrawer);
    ui.drawerBody = h('div', 'drawer-body', ui.drawer);

    ui.palette = h('div', 'palette-wrap', root);
    ui.palette.addEventListener('mousedown', (e) => { if (e.target === ui.palette) closePalette(); });
    const pal = h('div', 'palette', ui.palette);
    ui.q = h('input', null, pal);
    ui.q.placeholder = 'Search your notes';
    ui.q.spellcheck = false;
    ui.results = h('div', 'results', pal);
    ui.q.addEventListener('input', renderResults);
    ui.q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); ui.sel = clamp(ui.sel + (e.key === 'ArrowDown' ? 1 : -1), 0, ui.hits.length - 1); paintSel(); }
      if (e.key === 'Enter' && ui.hits[ui.sel] !== undefined) { const i = ui.hits[ui.sel]; closePalette(); flyTo(i); openNote(i); }
    });

    ui.welcome = h('div', 'welcome', root);
    ui.progress = h('div', 'progress', root);
    const pr = h('div', 'p-row', ui.progress);
    ui.pLabel = h('span', null, pr, '');
    ui.pCount = h('span', 'c', pr, '');
    ui.pBar = h('div', 'p-bar', ui.progress);
    h('i', null, ui.pBar);
  }

  function syncForms() {
    if (!ui.forms) return;
    for (const b of ui.forms.children) b.classList.toggle('is-on', b.dataset.form === S.form);
    renderSidebar();
  }

  function renderLegend() {
    if (!ui.legend || !graph) return;
    const L = ui.legend;
    L.replaceChildren();
    L.classList.toggle('has-iso', isolate >= 0);
    graph.groups.forEach((g, gi) => {
      const it = h('button', 'legend-item' + (isolate === gi ? ' is-on' : ''), L);
      const sw = h('span', 'swatch', it);
      const c = groupRgb[gi] || [180, 180, 190];
      sw.style.background = 'rgb(' + c.join(',') + ')';
      h('span', null, it, g.name);
      h('span', 'n', it, String(g.count));
      it.addEventListener('mouseenter', () => { preview = gi; });
      it.addEventListener('mouseleave', () => { preview = -1; });
      it.addEventListener('click', () => { isolate = isolate === gi ? -1 : gi; renderLegend(); renderTable(); });
    });
  }

  /* ---------- the full interface: sidebar, search bar, timeline, activity chart,
     minimap and progress rings. All of it steps aside with one switch (\ or the
     panel icon), so by default the mind stands alone. */
  const onP = (k) => S.panelsOn && S.panels[k];
  let seen = new Set(), tour = null, tlAll = false;
  const tlShut = new Set();
  const seenKey = () => 'st-seen:' + (graph ? graph.root : '');
  function loadSeen() { try { return new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]')); } catch (e) { return new Set(); } }
  function markSeen(p) { if (seen.has(p)) return; seen.add(p); try { localStorage.setItem(seenKey(), JSON.stringify([...seen])); } catch (e) { /* full */ } renderRings(); }
  function isUnsorted(gi) { const g = graph && graph.groups[gi]; return !!g && (g.key === 'f:' || g.key === 'other' || g.key === 'undated'); }

  function buildPanels(root, top) {
    ui.searchbar = h('button', 'searchbar', top);
    ui.searchbar.innerHTML = ICONS.search;
    h('span', null, ui.searchbar, 'Search notes');
    h('kbd', null, ui.searchbar, MOD + 'K');
    ui.searchbar.addEventListener('click', openPalette);
    ui.sidebar = h('nav', 'sidebar', root);
    ui.rings = h('div', 'rings', root);
    ui.timeline = h('div', 'timeline', root);
    ui.histo = h('div', 'histo', root);
    ui.minimap = h('div', 'minimap', root);
    ui.mm = h('canvas', null, ui.minimap);
    ui.mm.title = 'Click or drag to look there';
    let mmDrag = false;
    ui.mm.addEventListener('pointerdown', (e) => { touch(); mmDrag = true; try { ui.mm.setPointerCapture(e.pointerId); } catch (err) { /* no live pointer */ } mmLookAt(e); });
    ui.mm.addEventListener('pointermove', (e) => { if (mmDrag) { touch(); mmLookAt(e); } });
    ui.mm.addEventListener('pointerup', () => { mmDrag = false; });
    ui.mm.addEventListener('pointercancel', () => { mmDrag = false; });
    ui.mm.addEventListener('wheel', (e) => { e.preventDefault(); touch(); cam.tZoom = clamp(cam.tZoom * Math.exp(-e.deltaY * 0.0016), 0.35, 16); cam.zoom = cam.tZoom; }, { passive: false });
    ui.table = h('div', 'table-panel', root);
    ui.coach = h('div', 'coach', root);
    syncPanels();
  }

  /* ---------- the greeting on the left: good morning, the name, and a short recap */
  let prevVisit = 0, greetShownAt = 0, greetTimer = null;
  const ARRIVAL_MS = 30000;
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
  const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times');
  function sinceLabel(t) {
    const now = new Date(), d = new Date(t);
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (t >= day0) return d.getHours() < 12 ? 'Since this morning' : 'Since earlier today';
    if (t >= day0 - 86400000) return 'Since yesterday';
    if (t >= day0 - 6 * 86400000) return 'Since ' + d.toLocaleDateString(undefined, { weekday: 'long' });
    return 'Since ' + d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  }
  function untouched(ms) {
    const days = Math.round(ms / 86400000);
    if (days < 60) return plural(days, 'day');
    if (days < 730) return plural(Math.round(days / 30), 'month');
    return plural(Math.round(days / 365), 'year');
  }
  function greetHidden() {
    return S.greet === 'off' || !graph || !notes.length || document.body.classList.contains('is-blank')
      || (S.panelsOn && S.panels.sidebar) || document.body.classList.contains('has-table') || (ui.welcome && ui.welcome.classList.contains('is-open'));
  }
  async function renderGreeting(fromSettings) {
    const G = ui.greet;
    if (!G) return;
    clearTimeout(greetTimer);
    if (greetHidden()) { G.classList.remove('is-on'); return; }
    const now = Date.now(), hr = new Date().getHours();
    const part = hr >= 5 && hr < 12 ? 'Good morning' : hr >= 12 && hr < 17 ? 'Good afternoon' : 'Good evening';
    // The recap covers time since the last visit; if that was under an hour ago, the last day.
    const since = prevVisit && now - prevVisit > 3600000 && now - prevVisit < 60 * 86400000 ? prevVisit : now - 86400000;
    let ai = null;
    if (S.recapAI || S.recapTokens) { try { ai = await api.recap(since); } catch (e) { ai = null; } }
    if (!graph || greetHidden()) return;
    G.replaceChildren();
    h('div', 'greet-hi', G, part + (S.userName ? ', ' + S.userName : ''));
    h('div', 'greet-date', G, new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }));
    const lines = [];
    if (S.recapNotes) {
      let made = 0, edited = 0;
      for (const n of notes) { if ((n.born || 0) > since) made++; else if (n.mtime > since) edited++; }
      lines.push(made || edited ? [made ? plural(made, 'new note') : '', edited ? plural(edited, 'note') + ' changed' : ''].filter(Boolean).join(', ') : 'No changes to your notes');
    }
    if (S.recapAI && ai) {
      const by = Object.entries(ai.by).sort((a, b) => b[1] - a[1]);
      lines.push(by.length ? by.map(([who, n], k) => (k ? who + ' ' + times(n) : who + ' used your notes ' + times(n))).join(', ') : 'Claude and Codex haven’t used your notes');
    }
    if (S.recapTokens && ai && ai.whole > ai.served) lines.push(fmtTok(ai.whole - ai.served) + ' tokens saved');
    if (lines.length) {
      const sec = h('div', 'greet-sec', G);
      h('div', 'greet-label', sec, since === prevVisit ? sinceLabel(since) : 'In the last day');
      for (const l of lines) h('div', 'greet-line', sec, l);
    }
    if (S.recapBusiest && graph.groups.length > 1) {
      const wk = now - 7 * 86400000, cnt = new Map();
      for (const n of notes) if (n.mtime > wk) cnt.set(n.group, (cnt.get(n.group) || 0) + 1);
      const top = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
      if (top && graph.groups[top[0]]) {
        const sec = h('div', 'greet-sec', G);
        h('div', 'greet-label', sec, 'Busiest this week');
        const b = h('button', 'greet-line greet-link', sec, graph.groups[top[0]].name + '  ·  ' + plural(top[1], 'note'));
        const gi = top[0];
        b.addEventListener('click', () => { isolate = isolate === gi ? -1 : gi; renderLegend(); });
      }
    }
    if (S.recapRevisit) {
      // A well-linked note nobody has touched in a while: a different one each day.
      const old = now - 45 * 86400000;
      const cands = notes.map((n, i) => i).filter((i) => notes[i].mtime < old && adj[i].length && !/^(readme|index|license|changelog|todo|untitled.*)$/i.test(notes[i].name)).sort((a, b) => adj[b].length - adj[a].length).slice(0, 40);
      if (cands.length) {
        const i = cands[Math.floor(now / 86400000) % cands.length];
        const sec = h('div', 'greet-sec', G);
        h('div', 'greet-label', sec, 'Revisit');
        const b = h('button', 'greet-line greet-link', sec, notes[i].name);
        h('div', 'greet-sub', sec, 'Untouched for ' + untouched(now - notes[i].mtime));
        b.addEventListener('click', () => { flyTo(i); openNote(i); });
      }
    }
    G.classList.remove('is-hidden');
    G.classList.add('is-on');
    if (!greetShownAt || fromSettings) greetShownAt = now;
    // On arrival: it steps back after a while, unless the pointer is resting on it.
    if (S.greet === 'arrival') {
      const left = Math.max(4000, ARRIVAL_MS - (now - greetShownAt));
      greetTimer = setTimeout(function fade() {
        if (G.matches(':hover')) { greetTimer = setTimeout(fade, 3000); return; }
        G.classList.remove('is-on');
      }, left);
    }
  }

  const greetContext = () => { if (ui.greet) ui.greet.classList.toggle('is-hidden', greetHidden()); };
  function syncPanels() {
    greetContext();
    if (!ui.sidebar) return;
    const b = document.body.classList;
    for (const k of Object.keys(DEFAULT_VIEW.panels)) b.toggle('has-' + k, !!onP(k));
    b.toggle('has-tl', !!(onP('timeline') && graph && graph.byDate));
    if (ui.panelsBtn) ui.panelsBtn.classList.toggle('is-on', S.panelsOn);
    renderPanels();
  }
  function renderPanels() { renderSidebar(); renderRings(); renderTimeline(); renderHisto(); renderTable(); mmAcc = 1; }

  function renderSidebar() {
    const SB = ui.sidebar;
    if (!SB || !onP('sidebar')) return;
    SB.replaceChildren();
    const grp = (title) => { const g = h('div', 'sb-group', SB); if (title) h('div', 'sb-title', g, title); return g; };
    const item = (g, label, fn, on, count) => {
      const b = h('button', 'sb-item' + (on ? ' is-on' : ''), g);
      h('span', null, b, label);
      if (count != null) h('span', 'n', b, String(count));
      b.addEventListener('click', fn);
    };
    const shape = grp('Shape');
    FORMS.forEach((f) => item(shape, f.name, () => set('form', f.id), S.form === f.id));
    const nb = grp('Notes');
    const today = todayNotes().length;
    item(nb, 'Today', () => toggleDrawer('today'), ui.drawerKind === 'today', today || null);
    item(nb, 'Timeline', () => { if (S.colorBy !== 'date') set('colorBy', 'date'); setPanel('timeline', !S.panels.timeline || S.colorBy !== 'date'); }, onP('timeline') && S.colorBy === 'date');
    item(nb, 'Files', () => toggleDrawer('files'), ui.drawerKind === 'files');
    item(nb, 'Numbers', () => toggleDrawer('numbers'), ui.drawerKind === 'numbers');
    item(nb, 'Table', () => toggleTable(), TB.open);
    item(nb, 'Review', review, false, graph ? notes.length - seenCount() : null);
    const ai = grp('Claude');
    item(ai, 'Your AI', () => toggleDrawer('claude'), ui.drawerKind === 'claude');
    const help = grp('');
    item(help, 'Walkthrough', startTour, !!tour);
    item(help, 'Customize', () => toggleDrawer('settings'), ui.drawerKind === 'settings');
  }
  const seenCount = () => notes.reduce((a, n) => a + (seen.has(n.path) ? 1 : 0), 0);
  function todayNotes() {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    return notes.map((n, i) => i).filter((i) => Math.max(notes[i].mtime || 0, notes[i].born || 0) >= t0.getTime()).sort((a, b) => notes[b].mtime - notes[a].mtime);
  }
  // Review: the note you have gone longest without touching, and have not read here.
  function review() {
    if (!graph) return;
    let best = -1;
    notes.forEach((n, i) => { if (!seen.has(n.path) && (best < 0 || n.mtime < notes[best].mtime)) best = i; });
    if (best < 0) { toast('Every note reviewed', '', true); return; }
    flyTo(best); openNote(best);
  }

  function ring(parent, label, f, title, fn) {
    const b = h('button', 'ring', parent);
    b.title = title;
    const r = 11, c = 2 * Math.PI * r;
    b.innerHTML = '<svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="' + r + '" class="bg"/><circle cx="14" cy="14" r="' + r + '" class="fg" stroke-dasharray="' + (c * f).toFixed(2) + ' ' + c.toFixed(2) + '"/></svg>';
    const t = h('span', null, b);
    h('b', null, t, Math.round(f * 100) + '%');
    h('span', null, t, label);
    b.addEventListener('click', fn);
  }
  function renderRings() {
    const R2 = ui.rings;
    if (!R2 || !onP('rings') || !graph) return;
    R2.replaceChildren();
    const N = Math.max(1, notes.length);
    ring(R2, 'Linked', notes.filter((n, i) => adj[i].length).length / N, 'Notes with at least one link', () => toggleDrawer('numbers'));
    ring(R2, 'Reviewed', seenCount() / N, 'Notes you have opened here. Click for the next one to review.', review);
  }

  // The timeline: periods newest first (or oldest), by year when grouped by month.
  function renderTimeline() {
    const T = ui.timeline;
    if (!T) return;
    T.replaceChildren();
    if (!graph || !graph.byDate || !onP('timeline')) return;
    const head = h('div', 'tl-head', T);
    h('span', null, head, 'Timeline');
    const ord = h('button', 'tl-order', head, S.order === 'oldest' ? 'Oldest first' : 'Newest first');
    ord.title = 'Order';
    ord.addEventListener('click', () => set('order', S.order === 'oldest' ? 'newest' : 'oldest'));
    const body = h('div', 'tl-body', T);
    const max = Math.max(1, ...graph.groups.map((g) => g.count));
    const row = (gi, indent) => {
      const g = graph.groups[gi];
      const it = h('button', 'tl-row' + (indent ? ' in' : '') + (isolate === gi ? ' is-on' : ''), body);
      const sw = h('span', 'swatch', it);
      sw.style.background = 'rgb(' + (groupRgb[gi] || [180, 180, 190]).join(',') + ')';
      h('span', 'nm', it, indent ? g.name.replace(/ \d{4}$/, '') : g.name);
      const bar = h('span', 'bar', it); bar.style.setProperty('--w', (g.count / max) * 100 + '%');
      h('span', 'n', it, String(g.count));
      it.addEventListener('mouseenter', () => { preview = gi; });
      it.addEventListener('mouseleave', () => { preview = -1; });
      it.addEventListener('click', () => { isolate = isolate === gi ? -1 : gi; renderLegend(); renderTimeline(); renderTable(); });
    };
    const LIMIT = 9;
    let shown = 0, hidden = 0;
    if (S.groupBy === 'month') {
      const years = [];
      graph.groups.forEach((g, gi) => {
        const y = g.rank < 0 ? 'Undated' : /^\w{3} (\d{4})$/.test(g.name) ? g.name.slice(4) : g.name;
        let Y = years.find((x) => x.y === y);
        if (!Y) { Y = { y, list: [], n: 0 }; years.push(Y); }
        Y.list.push(gi); Y.n += g.count;
      });
      for (const Y of years) {
        if (Y.list.length === 1 && !/^\d{4}$/.test(Y.y)) { row(Y.list[0], false); continue; }
        if (!tlAll && shown >= LIMIT) { hidden += Y.list.length; continue; }
        const shut = tlShut.has(Y.y);
        const yr = h('button', 'tl-year' + (shut ? ' shut' : ''), body);
        h('span', 'nm', yr, Y.y);
        h('span', 'n', yr, String(Y.n));
        yr.addEventListener('click', () => { if (shut) tlShut.delete(Y.y); else tlShut.add(Y.y); renderTimeline(); });
        shown++;
        if (!shut) for (const gi of Y.list) { row(gi, true); shown++; }
      }
    } else {
      graph.groups.forEach((g, gi) => { if (tlAll || shown < LIMIT || g.rank < 0) { row(gi, false); shown++; } else hidden++; });
    }
    if (hidden || tlAll) {
      const m = h('button', 'tl-more', body, tlAll ? 'Fewer' : hidden + ' more');
      m.addEventListener('click', () => { tlAll = !tlAll; renderTimeline(); });
    }
    const gb = h('div', 'tl-foot', T);
    for (const [v, t] of [['even', 'Even'], ['month', 'Month'], ['year', 'Year']]) {
      const b = h('button', S.groupBy === v ? 'is-on' : null, gb, t);
      b.addEventListener('click', () => set('groupBy', v));
    }
  }

  // Activity over time: how many notes were made, by month (or week, or day).
  function renderHisto() {
    const H = ui.histo;
    if (!H) return;
    H.replaceChildren();
    if (!graph || !onP('histogram')) return;
    const days = notes.map((n) => { const t = n.born || n.mtime; return t > 0 ? dayOf(t) : null; });
    const ds = days.filter((d) => d != null);
    if (!ds.length) return;
    let d0 = Math.min(...ds), d1 = Math.max(...ds);
    const span = d1 - d0 + 1, unit = span > 400 ? 'month' : span > 70 ? 'week' : 'day';
    const keyOf = (d) => { if (unit === 'day') return d - d0; if (unit === 'week') return Math.floor((d - d0) / 7); const a = new Date(d * 86400000), b = new Date(d0 * 86400000); return (a.getUTCFullYear() - b.getUTCFullYear()) * 12 + a.getUTCMonth() - b.getUTCMonth(); };
    const B = keyOf(d1) + 1, cnt = new Array(B).fill(0), grp = Array.from({ length: B }, () => new Map()), first = new Array(B).fill(null);
    days.forEach((d, i) => { if (d == null) return; const k = keyOf(d); cnt[k]++; const m = grp[k]; m.set(notes[i].group, (m.get(notes[i].group) || 0) + 1); if (first[k] == null || d < first[k]) first[k] = d; });
    const max = Math.max(...cnt);
    const head = h('div', 'hi-head', H);
    h('span', null, head, 'Notes over time');
    const lbl = h('span', 'n', head, ds.length + ' dated');
    const bars = h('div', 'hi-bars', H);
    for (let k = 0; k < B; k++) {
      const b = h('i', null, bars);
      let top = -1, tn = 0;
      for (const [g, n] of grp[k]) if (n > tn) { tn = n; top = g; }
      b.style.height = cnt[k] ? Math.max(6, Math.sqrt(cnt[k] / max) * 100) + '%' : '2px';
      b.style.background = cnt[k] ? 'rgb(' + (groupRgb[top] || [180, 180, 190]).join(',') + ')' : 'rgba(255,255,255,0.08)';
      const when = first[k] == null ? '' : unit === 'month' ? MONTHS[new Date(first[k] * 86400000).getUTCMonth()] + ' ' + new Date(first[k] * 86400000).getUTCFullYear() : (unit === 'week' ? 'Week of ' : '') + fmtDay(first[k], true);
      b.addEventListener('mouseenter', () => { if (cnt[k]) { preview = top; lbl.textContent = when + ' · ' + cnt[k]; } });
      b.addEventListener('mouseleave', () => { preview = -1; lbl.textContent = ds.length + ' dated'; });
      b.addEventListener('click', () => { if (top >= 0) { isolate = isolate === top ? -1 : top; renderLegend(); renderTimeline(); } });
    }
    const ax = h('div', 'hi-axis', H);
    h('span', null, ax, fmtDay(d0, true));
    h('span', null, ax, fmtDay(d1, true));
  }

  // The minimap: the whole figure seen from the camera's own angle (it turns as the
  // view turns), zoomed out to fit, with a box for what is on screen. Click or drag
  // in it to move the view there; the depth stays that of what you are looking at.
  const MMW = 150, MMH = 150;
  function mmFrame() {
    // Rotation of the main camera (view space = Rot * world), and the visible area at the look point.
    const m = NM.M4.mul(NM.M4.rotX(cam.pitch + cam.sway), NM.M4.rotY(cam.yaw));
    const halfH = R.dist * Math.tan((15 * Math.PI) / 180), halfW = (halfH * R.W) / R.H;
    const look = [cam.look[0], cam.look[1] + 0.45 * W3[1], cam.look[2]];
    return { m, halfH, halfW, look, pan: R.pan || [0, 0] };
  }
  const rot = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]];
  const unrot = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[4] * v[0] + m[5] * v[1] + m[6] * v[2], m[8] * v[0] + m[9] * v[1] + m[10] * v[2]];
  function drawMinimap() {
    const c = ui.mm;
    if (!c || !graph || !R) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== MMW * dpr || c.style.width !== MMW + 'px') { c.width = MMW * dpr; c.height = MMH * dpr; c.style.width = MMW + 'px'; c.style.height = MMH + 'px'; }
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, MMW, MMH);
    const F = mmFrame();
    // Centre and radius of the whole figure: they do not change as it turns, so the map holds still.
    const step = Math.max(1, Math.floor(notes.length / 2500));
    const pts = [];
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < notes.length; i += step) {
      worldPos(i, P);
      pts.push(P[0], P[1], P[2], notes[i].group);
      for (let k = 0; k < 3; k++) { if (P[k] < lo[k]) lo[k] = P[k]; if (P[k] > hi[k]) hi[k] = P[k]; }
    }
    const C = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    let rad = 0.1;
    for (let j = 0; j < pts.length; j += 4) rad = Math.max(rad, Math.hypot(pts[j] - C[0], pts[j + 1] - C[1], pts[j + 2] - C[2]));
    const s = (Math.min(MMW, MMH) / 2 - 8) / rad;
    const toMap = (p) => { const v = rot(F.m, [p[0] - C[0], p[1] - C[1], p[2] - C[2]]); return [MMW / 2 + v[0] * s, MMH / 2 - v[1] * s, v[2]]; };
    ui.mmMap = { C, s, F };
    // Far points first, so near ones sit on top, as in the main view.
    const order = [];
    for (let j = 0; j < pts.length; j += 4) { const q = toMap([pts[j], pts[j + 1], pts[j + 2]]); order.push([q[2], q[0], q[1], pts[j + 3]]); }
    order.sort((a, b) => a[0] - b[0]);
    for (const [, qx, qy, g] of order) {
      const col = groupRgb[g] || [180, 180, 190], a = groupA[g] > 0.5 ? 0.75 : 0.18;
      x.fillStyle = 'rgba(' + col.join(',') + ',' + a + ')';
      x.fillRect(qx - 0.6, qy - 0.6, 1.3, 1.3);
    }
    const mark = (i, col, r) => { if (i < 0) return; worldPos(i, P); const q = toMap(P); x.fillStyle = col; x.beginPath(); x.arc(q[0], q[1], r, 0, TAU); x.fill(); };
    mark(selected, '#fff', 2.6); mark(hover, 'rgba(255,255,255,0.8)', 2);
    // What is on screen: the visible area at the look point, moved by the screen offset.
    const L = toMap(F.look);
    const cx = L[0] - F.pan[0] * F.halfW * s, cy = L[1] + F.pan[1] * F.halfH * s;
    const w = 2 * F.halfW * s, hgt = 2 * F.halfH * s;
    // Only when the view shows part of the figure: a box round the whole map says nothing.
    const all = cx - w / 2 <= 4 && cx + w / 2 >= MMW - 4 && cy - hgt / 2 <= 4 && cy + hgt / 2 >= MMH - 4;
    x.strokeStyle = 'rgba(255,255,255,0.4)'; x.lineWidth = 1;
    if (!all) x.strokeRect(cx - w / 2, cy - hgt / 2, w, hgt);
    x.fillStyle = 'rgba(255,255,255,0.55)';
    x.fillRect(cx - 1, cy - 1, 2, 2);
  }
  // A point in the minimap becomes the centre of the screen.
  function mmLookAt(e) {
    const M = ui.mmMap;
    if (!M) return;
    const r = ui.mm.getBoundingClientRect(), F = mmFrame();
    const vx = (e.clientX - r.left - MMW / 2) / M.s, vy = -(e.clientY - r.top - MMH / 2) / M.s;
    // Keep the depth of the current look point. The point goes where the look point is
    // drawn: the screen centre, or the middle of the space above the table when it is open.
    const Lv = rot(F.m, [F.look[0] - M.C[0], F.look[1] - M.C[1], F.look[2] - M.C[2]]);
    const v = [vx, vy, Lv[2]];
    const w = unrot(F.m, v);
    cam.tLook = [w[0] + M.C[0], w[1] + M.C[1] - 0.45 * W3[1], w[2] + M.C[2]];
    follow = -1;
    mmAcc = 1;
  }

  /* ---------- drawers for the sidebar's views */
  function noteRow(parent, i, right) {
    const r = h('button', 'list-row', parent);
    const sw = h('span', 'swatch', r);
    sw.style.background = 'rgb(' + (groupRgb[notes[i].group] || [180, 180, 190]).join(',') + ')';
    h('span', 'nm', r, notes[i].name);
    if (right) h('span', 'n', r, right);
    r.addEventListener('click', () => { flyTo(i); openNote(i); });
  }
  function renderToday() {
    ui.drawerTitle.textContent = 'Today';
    const B = ui.drawerBody; B.replaceChildren();
    const list = todayNotes();
    const s1 = h('div', 'sec', B);
    if (list.length) {
      h('div', 'sec-title', s1, list.length + (list.length === 1 ? ' note made or changed today' : ' notes made or changed today'));
      list.slice(0, 60).forEach((i) => noteRow(s1, i, new Date(notes[i].mtime).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })));
    } else {
      h('div', 'muted', s1, 'Nothing new today yet. The most recent:');
      notes.map((n, i) => i).sort((a, b) => notes[b].mtime - notes[a].mtime).slice(0, 12).forEach((i) => noteRow(s1, i, ago(notes[i].mtime)));
    }
  }
  function renderFiles() {
    ui.drawerTitle.textContent = 'Files';
    const B = ui.drawerBody; B.replaceChildren();
    const by = new Map();
    notes.forEach((n, i) => { const f = n.path.includes('/') ? n.path.slice(0, n.path.indexOf('/')) : ''; if (!by.has(f)) by.set(f, []); by.get(f).push(i); });
    const folders = [...by.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)));
    const s1 = h('div', 'sec', B);
    for (const f of folders) {
      const list = by.get(f).sort((a, b) => notes[a].name.localeCompare(notes[b].name));
      const head = h('button', 'tl-year shut', s1);
      h('span', 'nm', head, f || 'Top level');
      h('span', 'n', head, String(list.length));
      const box = h('div', 'files-box', s1);
      box.style.display = 'none';
      head.addEventListener('click', () => {
        const open = box.style.display === 'none';
        box.style.display = open ? '' : 'none';
        head.classList.toggle('shut', !open);
        if (open && !box.childNodes.length) { list.slice(0, 300).forEach((i) => noteRow(box, i)); if (list.length > 300) h('div', 'muted small', box, (list.length - 300) + ' more: use search'); }
      });
    }
  }
  function renderNumbers() {
    ui.drawerTitle.textContent = 'Numbers';
    const B = ui.drawerBody; B.replaceChildren();
    const N = notes.length, E = graph.edges.length, linked = notes.filter((n, i) => adj[i].length).length;
    const grid = h('div', 'stat-grid', h('div', 'sec', B));
    const stat = (v, l) => { const c = h('div', 'stat', grid); h('b', null, c, v); h('span', null, c, l); };
    const folders = new Set(notes.map((n) => (n.path.includes('/') ? n.path.split('/')[0] : ''))).size;
    stat(N.toLocaleString(), 'notes'); stat(E.toLocaleString(), 'links'); stat(String(folders), 'folders');
    stat(Math.round((linked / Math.max(1, N)) * 100) + '%', 'linked'); stat((N - linked).toLocaleString(), 'with no links'); stat((N ? (2 * E) / N : 0).toFixed(1), 'links per note');
    const s2 = h('div', 'sec', B);
    h('div', 'sec-title', s2, 'Most linked');
    notes.map((n, i) => i).sort((a, b) => adj[b].length - adj[a].length).slice(0, 8).forEach((i) => noteRow(s2, i, String(adj[i].length)));
    const s3 = h('div', 'sec', B);
    h('div', 'sec-title', s3, 'Busiest days');
    const per = new Map();
    notes.forEach((n) => { const t = n.born || n.mtime; if (t > 0) { const d = dayOf(t); per.set(d, (per.get(d) || 0) + 1); } });
    [...per.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).forEach(([d, c]) => { const r = h('div', 'list-row', s3); h('span', 'nm', r, fmtDay(d, true)); h('span', 'n', r, c + ' notes'); });
  }

  /* ---------- demo brain */
  function loadDemo() {
    hideWelcome();
    setGraph(NM.demo.graph);
  }

  /* ---------- walkthrough */
  const TOUR = [
    { sel: null, t: 'Every point is a note', p: 'Drag to turn it, scroll to zoom, click a note to read it. Double-click to fly to one.' },
    { sel: '.forms', t: 'Three shapes, same notes', p: 'Brain, spinal cord or clusters. Press 1, 2 or 3, or slide between them in View settings.' },
    { sel: () => (onP('timeline') && graph && graph.byDate ? '.timeline' : '.legend'), t: () => (graph && graph.byDate ? 'Colour is time' : 'Colour is your folders'), p: () => (graph && graph.byDate ? 'Newest notes are red, the oldest violet. Hover over a period to light it up; click to keep it lit.' : 'Each top-level folder has its own colour and its own part of the brain. Hover over one to light it up; click to keep it lit. You can colour by date instead in View settings.') },
    { sel: () => (onP('search') ? '.searchbar' : '.tools .icon:first-child'), t: 'Find a note', p: 'Press ' + MOD + 'K and start typing. The cloud flies to what you pick.' },
    { sel: '.tools .icon:nth-child(2)', t: 'Fewer tokens for your AI', p: 'Connect Claude or Codex. They get only the parts of notes they need, and what they read lights up here, live: orange for Claude, blue for Codex.' },
    { sel: '.tools .icon:last-child', t: 'As much or as little as you like', p: 'Press \\ to bring in the sidebar, timeline, chart and minimap, and again to put them away.' },
  ];
  function startTour() { if (ui.drawerKind) closeDrawer(); tour = { i: 0 }; showStep(); renderSidebar(); }
  function endTour() { tour = null; ui.coach.classList.remove('is-on'); document.querySelectorAll('.coach-target').forEach((e) => e.classList.remove('coach-target')); renderSidebar(); }
  function showStep() {
    document.querySelectorAll('.coach-target').forEach((e) => e.classList.remove('coach-target'));
    const st = TOUR[tour.i], C = ui.coach;
    C.replaceChildren();
    h('div', 'step', C, (tour.i + 1) + ' of ' + TOUR.length);
    h('div', 'ttl', C, typeof st.t === 'function' ? st.t() : st.t);
    h('p', null, C, typeof st.p === 'function' ? st.p() : st.p);
    const acts = h('div', 'reader-actions', C);
    const skip = h('button', 'btn subtle', acts, 'Skip'); skip.addEventListener('click', endTour);
    const last = tour.i === TOUR.length - 1;
    const nx = h('button', 'btn primary', acts, last ? 'Done' : 'Next');
    nx.addEventListener('click', () => { if (last) endTour(); else { tour.i++; showStep(); } });
    const sel = typeof st.sel === 'function' ? st.sel() : st.sel;
    const el = sel && document.querySelector(sel);
    if (el) el.classList.add('coach-target');
    C.classList.add('is-on');
  }

  /* ---------- table builder: your notes as rows, with the columns you choose.
     Filter, sort, light up a row in the cloud, copy it all as CSV. */
  const COLS = [
    { id: 'name', name: 'Name', fixed: true, get: (n) => n.name },
    { id: 'folder', name: 'Folder', get: (n) => (n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : '') },
    { id: 'group', name: () => (graph && graph.byDate ? 'Period' : 'Group'), get: (n) => (graph.groups[n.group] ? graph.groups[n.group].name : '') },
    { id: 'born', name: 'Created', num: true, get: (n) => n.born || 0, fmt: (v) => (v ? fmtDay(dayOf(v), true) : '') },
    { id: 'mtime', name: 'Modified', num: true, get: (n) => n.mtime || 0, fmt: (v) => (v ? fmtDay(dayOf(v), true) : '') },
    { id: 'links', name: 'Links', num: true, get: (n, i) => adj[i].length },
    { id: 'size', name: 'Size', num: true, get: (n) => n.size || 0, fmt: (v) => (v < 1024 ? v + ' B' : (v / 1024).toFixed(v < 10240 ? 1 : 0) + ' KB') },
    { id: 'seen', name: 'Reviewed', get: (n) => (seen.has(n.path) ? 'Yes' : '') },
  ];
  const colName = (c) => (typeof c.name === 'function' ? c.name() : c.name);
  const TB = { open: false, q: '', sort: 'mtime', dir: -1, limit: 300 };
  function toggleTable(v) {
    TB.open = v != null ? v : !TB.open;
    mouse = null; // a panel may now sit under a still cursor
    document.body.classList.toggle('has-table', TB.open);
    greetContext();
    if (TB.open) { TB.limit = 300; renderTable(); setTimeout(() => ui.tbQ && ui.tbQ.focus(), 30); }
    renderSidebar();
  }
  function tableRows() {
    const q = TB.q.trim().toLowerCase();
    const iso = isolate;
    const rows = [];
    notes.forEach((n, i) => {
      if (iso >= 0 && n.group !== iso) return;
      if (q && !(n.name.toLowerCase().includes(q) || n.path.toLowerCase().includes(q))) return;
      rows.push(i);
    });
    const c = COLS.find((x) => x.id === TB.sort) || COLS[0];
    rows.sort((a, b) => {
      const va = c.get(notes[a], a), vb = c.get(notes[b], b);
      return (c.num ? va - vb : String(va).localeCompare(String(vb))) * TB.dir;
    });
    return rows;
  }
  function renderTable() {
    const P = ui.table;
    if (!P || !TB.open || !graph) return;
    P.replaceChildren();
    const cols = COLS.filter((c) => c.fixed || S.tableCols.includes(c.id));
    const head = h('div', 'tb-head', P);
    h('span', 'tb-title', head, 'Table');
    ui.tbQ = h('input', 'tb-q', head);
    ui.tbQ.placeholder = 'Filter by name or folder';
    ui.tbQ.value = TB.q;
    ui.tbQ.spellcheck = false;
    ui.tbQ.addEventListener('input', () => { TB.q = ui.tbQ.value; TB.limit = 300; renderBody(); });
    if (isolate >= 0) {
      const chip = h('button', 'tb-chip', head, (graph.byDate ? 'Period: ' : 'Group: ') + graph.groups[isolate].name + '  ×');
      chip.title = 'Showing only this one. Click to show all.';
      chip.addEventListener('click', () => { isolate = -1; renderLegend(); renderTimeline(); renderTable(); });
    }
    const pick = h('div', 'tb-cols', head);
    for (const c of COLS) {
      if (c.fixed) continue;
      const b = h('button', S.tableCols.includes(c.id) ? 'is-on' : null, pick, colName(c));
      b.addEventListener('click', () => {
        const on = S.tableCols.includes(c.id);
        set('tableCols', on ? S.tableCols.filter((x) => x !== c.id) : COLS.filter((x) => x.id === c.id || S.tableCols.includes(x.id)).map((x) => x.id));
        renderTable();
      });
    }
    const count = h('span', 'tb-count', head);
    const cp = h('button', 'btn subtle', head, 'Copy CSV');
    cp.addEventListener('click', () => {
      const esc2 = (v) => { const t = String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
      const lines = [cols.map((c) => esc2(colName(c))).join(',')];
      for (const i of tableRows()) lines.push(cols.map((c) => { const v = c.get(notes[i], i); return esc2(c.fmt ? c.fmt(v) : v); }).join(','));
      api.copy(lines.join('\n'));
      cp.textContent = 'Copied'; setTimeout(() => (cp.textContent = 'Copy CSV'), 1400);
    });
    const x = h('button', 'icon', head); x.innerHTML = ICONS.close; x.title = 'Close  (T)';
    x.addEventListener('click', () => toggleTable(false));

    const wrap = h('div', 'tb-wrap', P);
    const table = h('table', null, wrap);
    const tr = h('tr', null, h('thead', null, table));
    for (const c of cols) {
      const th = h('th', c.num ? 'num' : null, tr, colName(c) + (TB.sort === c.id ? (TB.dir > 0 ? '  ↑' : '  ↓') : ''));
      th.addEventListener('click', () => { if (TB.sort === c.id) TB.dir = -TB.dir; else { TB.sort = c.id; TB.dir = c.num ? -1 : 1; } renderTable(); });
    }
    const tbody = h('tbody', null, table);
    function renderBody() {
      tbody.replaceChildren();
      const rows = tableRows();
      count.textContent = rows.length.toLocaleString() + (rows.length === 1 ? ' note' : ' notes');
      for (const i of rows.slice(0, TB.limit)) {
        const r = h('tr', selected === i ? 'is-sel' : null, tbody);
        cols.forEach((c, k) => {
          const v = c.get(notes[i], i), td = h('td', c.num ? 'num' : null, r);
          if (k === 0) { const sw = h('span', 'swatch', td); sw.style.background = 'rgb(' + (groupRgb[notes[i].group] || [180, 180, 190]).join(',') + ')'; }
          h('span', null, td, c.fmt ? c.fmt(v) : String(v));
        });
        r.addEventListener('mouseenter', () => { tableHover = i; });
        r.addEventListener('mouseleave', () => { if (tableHover === i) tableHover = -1; });
        r.addEventListener('click', () => { flyTo(i); openNote(i); renderBody(); });
      }
      if (rows.length > TB.limit) {
        const more = h('td', 'tb-more', h('tr', null, tbody), 'Show ' + Math.min(300, rows.length - TB.limit) + ' more of ' + (rows.length - TB.limit).toLocaleString());
        more.colSpan = cols.length;
        more.addEventListener('click', () => { TB.limit += 300; renderBody(); });
      }
    }
    renderBody();
  }
  let tableHover = -1, tableK = 0;

  /* ---------- drawers */
  function toggleDrawer(kind) { if (ui.drawerKind === kind) closeDrawer(); else openDrawer(kind); }
  function openDrawer(kind) {
    mouse = null;
    ui.drawerKind = kind;
    ui.drawer.classList.add('is-open');
    ui.settingsBtn.classList.toggle('is-on', kind === 'settings');
    ui.claudeBtn.classList.toggle('is-on', kind === 'claude');
    if (kind === 'settings') renderSettings();
    if (kind === 'claude') renderClaude();
    if (kind === 'today') renderToday();
    if (kind === 'files') renderFiles();
    if (kind === 'numbers') renderNumbers();
    renderSidebar();
  }
  function closeDrawer() {
    ui.drawerKind = null;
    ui.drawer.classList.remove('is-open');
    renderSidebar();
    ui.settingsBtn.classList.remove('is-on');
    ui.claudeBtn.classList.remove('is-on');
    if (selected >= 0 && hover < 0) selected = -1;
  }

  const controls = [];
  function syncControls() { for (const f of controls) f(); }

  /* ---------- Customize: everything adjustable, in plain sections, each with its own reset */
  // Sliders show 0..100 in steps of 5; this maps each to its setting's own range.
  const RANGES = {
    bright: [0, 2], noteBright: [0, 2], scaffold: [0, 1], lineAlpha: [0, 1], orbBright: [0, 2], bloomK: [0, 2],
    pointSize: [0.25, 1.75], split: [0, 1], spread: [0, 1], speed: [0, 2], orbs: [0, 2],
  };
  const toPos = (k, v) => ((v - RANGES[k][0]) / (RANGES[k][1] - RANGES[k][0])) * 100;
  const fromPos = (k, p) => RANGES[k][0] + (p / 100) * (RANGES[k][1] - RANGES[k][0]);
  const SECTIONS = {
    greeting: ['greet', 'userName', 'recapNotes', 'recapAI', 'recapTokens', 'recapRevisit', 'recapBusiest'],
    colour: ['colorBy', 'groupBy', 'order', 'theme', 'folderColors', 'claudeColor', 'codexColor', 'bg'],
    light: ['bright', 'noteBright', 'scaffold', 'lineAlpha', 'orbBright', 'bloomK'],
    brain: ['form', 'formT', 'split', 'spread', 'pointSize', 'grow'],
    motion: ['turning', 'speed', 'impulses', 'orbs'],
    show: ['marks', 'links', 'labels', 'claudeShow', 'hideUnsorted', 'panelsOn', 'panels'],
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const changed = (keys) => keys.some((k) => !same(S[k], DEFAULT_VIEW[k]));
  const undoFor = {}; // section -> { values, until }
  function resetKeys(keys) {
    const before = {};
    for (const k of keys) before[k] = JSON.parse(JSON.stringify(S[k]));
    for (const k of keys) if (!same(S[k], DEFAULT_VIEW[k])) set(k, JSON.parse(JSON.stringify(DEFAULT_VIEW[k])));
    return before;
  }
  let openColour = null; // which colour row has its wheel open

  function renderSettings() {
    ui.drawerTitle.textContent = 'Customize';
    const B = ui.drawerBody;
    const scroll = B.scrollTop;
    B.replaceChildren();
    controls.length = 0;
    const C = NM.controls;
    const redraw = () => { renderSettings(); };

    const section = (id, title) => {
      const s = h('div', 'cz-sec', B);
      const head = h('div', 'cz-head', s);
      h('span', null, head, title);
      const rs = h('button', 'cz-reset', head);
      const sync = () => {
        const u = undoFor[id];
        if (u && u.until > Date.now()) { rs.textContent = 'Undo'; rs.hidden = false; return; }
        rs.textContent = 'Reset';
        rs.hidden = !changed(SECTIONS[id]);
      };
      rs.addEventListener('click', () => {
        const u = undoFor[id];
        if (u && u.until > Date.now()) {
          delete undoFor[id];
          for (const k of Object.keys(u.values)) set(k, u.values[k]);
        } else {
          undoFor[id] = { values: resetKeys(SECTIONS[id]), until: Date.now() + 8000 };
          setTimeout(() => { if (ui.drawerKind === 'settings') syncControls(); }, 8100);
        }
        if (id === 'colour' || id === 'brain') syncForms();
        redraw();
      });
      controls.push(sync); sync();
      return s;
    };
    const row = (parent, label, cls) => { const r = h('div', 'cz-row' + (cls ? ' ' + cls : ''), parent); h('span', 'cz-label', r, label); return r; };
    const hint = (parent, text) => h('div', 'cz-hint', parent, text);
    const slider = (parent, label, key, fmt) => {
      const r = row(parent, label);
      const v = h('span', 'cz-val');
      const ctl = C.slider(r, {
        label, value: toPos(key, S[key]), def: toPos(key, DEFAULT_VIEW[key]),
        onInput: (p) => { set(key, fromPos(key, p)); v.textContent = fmt ? fmt(p) : p; },
      });
      r.appendChild(v);
      const sync = () => { const p = Math.round(toPos(key, S[key]) / 5) * 5; ctl.set(p); v.textContent = fmt ? fmt(p) : p; };
      controls.push(sync); sync();
      return r;
    };
    const toggle = (parent, label, key, sub) => {
      const r = row(parent, label, sub ? 'sub' : '');
      const ctl = C.toggle(r, { label, value: !!S[key], onChange: (on) => set(key, on) });
      controls.push(() => ctl.set(!!S[key]));
      return r;
    };
    const choice = (parent, label, key, options, after) => {
      const r = row(parent, label);
      const ctl = C.segmented(r, { value: S[key], options, onChange: (v) => { set(key, v); if (after) after(v); } });
      controls.push(() => ctl.set(S[key]));
      return r;
    };
    // A colour you can open into the wheel.
    const colourRow = (parent, id, label, current, fallback, onPick, onReset, extra) => {
      const r = h('button', 'cz-row cz-colour' + (openColour === id ? ' is-open' : ''), parent);
      const dot = h('i', 'cz-dot', r);
      dot.style.background = current || fallback;
      h('span', 'cz-label', r, label);
      if (extra) h('span', 'cz-count', r, extra);
      if (current) h('span', 'cz-custom', r, 'Custom');
      r.addEventListener('click', () => { openColour = openColour === id ? null : id; redraw(); });
      if (openColour === id) {
        const box = h('div', 'cz-wheel', parent);
        C.colorWheel(box, {
          value: current || fallback,
          onInput: (hx) => { dot.style.background = hx; onPick(hx); },
          onReset: () => { onReset(); openColour = null; redraw(); },
        });
      }
    };
    const rgbCss = (c) => C.toHex(c);

    /* Greeting */
    const gs = section('greeting', 'Greeting');
    choice(gs, 'Show', 'greet', [['off', 'Off'], ['arrival', 'On arrival'], ['always', 'Always']], redraw);
    const nr = row(gs, 'Your name');
    const name = h('input', 'cz-input', nr);
    name.placeholder = 'Add your name';
    name.value = S.userName || '';
    name.maxLength = 40;
    name.addEventListener('keydown', (e) => e.stopPropagation());
    name.addEventListener('input', () => set('userName', name.value.trim()));
    if (S.greet !== 'off') {
      hint(gs, 'Show in the recap:');
      toggle(gs, 'New and changed notes', 'recapNotes', true);
      toggle(gs, 'Claude and Codex', 'recapAI', true);
      toggle(gs, 'Tokens saved', 'recapTokens', true);
      toggle(gs, 'Busiest folder', 'recapBusiest', true);
      toggle(gs, 'A note to revisit', 'recapRevisit', true);
    }

    /* Colour */
    const cs = section('colour', 'Colour');
    choice(cs, 'Colour by', 'colorBy', [['folder', 'Folder'], ['date', 'Date']], redraw);
    if (S.colorBy === 'date') {
      choice(cs, 'Group by', 'groupBy', [['even', 'Even'], ['month', 'Month'], ['year', 'Year']]);
      choice(cs, 'Order', 'order', [['newest', 'Newest'], ['oldest', 'Oldest']]);
    } else {
      const grid = h('div', 'cz-themes', cs);
      for (const th of THEMES) {
        const b = h('button', 'cz-theme', grid);
        const sw = h('i', null, b);
        const cols = th.id === 'spectrum' ? [0, 1, 2, 3, 4, 5].map((k) => rgbCss(hsl(k * 58, 0.88, 0.6)))
          : th.colors ? th.colors.slice(0, 6)
            : (graph ? graph.groups.slice(0, 6).map((g) => g.color || '#8ea6c8') : ['#ffb347', '#3d7bd9', '#c8552b', '#4fb3e8', '#d6b27c', '#9b7fd1']);
        sw.style.background = 'conic-gradient(' + cols.map((c, k) => c + ' ' + (k * 100 / cols.length) + '% ' + ((k + 1) * 100 / cols.length) + '%').join(',') + ')';
        h('span', null, b, th.name);
        const sync = () => b.classList.toggle('is-on', S.theme === th.id);
        b.addEventListener('click', () => set('theme', th.id));
        controls.push(sync); sync();
      }
      if (graph && graph.groups.length) {
        const fh = h('div', 'cz-subhead', cs);
        h('span', null, fh, 'Folder colours');
        if (Object.keys(S.folderColors || {}).length) {
          const clr = h('button', 'link', fh, 'Clear all');
          clr.addEventListener('click', () => { set('folderColors', {}); openColour = null; redraw(); });
        }
        graph.groups.forEach((g, gi) => {
          if (g.key === 'undated') return;
          colourRow(cs, 'f:' + g.key, g.name, S.folderColors[g.key], rgbCss(groupRgb[gi] || [180, 180, 190]),
            (hx) => set('folderColors', Object.assign({}, S.folderColors, { [g.key]: hx })),
            () => { const fc = Object.assign({}, S.folderColors); delete fc[g.key]; set('folderColors', fc); },
            String(g.count));
        });
      }
    }
    const ah = h('div', 'cz-subhead', cs);
    h('span', null, ah, 'Assistants and background');
    colourRow(cs, 'a:claude', 'Claude', S.claudeColor, rgbCss(CLAUDE_DEF), (hx) => set('claudeColor', hx), () => set('claudeColor', ''));
    colourRow(cs, 'a:codex', 'Codex', S.codexColor, rgbCss(CODEX_DEF), (hx) => set('codexColor', hx), () => set('codexColor', ''));
    choice(cs, 'Background', 'bg', BACKGROUNDS.map((b) => [b[0], b[1]]));

    /* Light */
    const ls = section('light', 'Light');
    slider(ls, 'Brightness', 'bright');
    slider(ls, 'Notes', 'noteBright');
    slider(ls, 'Brain outline', 'scaffold');
    slider(ls, 'Links', 'lineAlpha');
    slider(ls, 'Impulses', 'orbBright');
    slider(ls, 'Glow', 'bloomK');
    hint(ls, 'Double-click a slider to put it back.');

    /* Brain */
    const bs = section('brain', 'Brain');
    choice(bs, 'Shape', 'form', FORMS.map((f) => [f.id, f.id === 'body' ? 'Cord' : f.name]));
    slider(bs, 'Split', 'split', (p) => (p ? p : 'Off'));
    slider(bs, 'Cord haze', 'spread');
    slider(bs, 'Point size', 'pointSize');
    toggle(bs, 'Fill out as notes are added', 'grow');
    hint(bs, 'A folder with few notes shows a faint outline that fills in as it grows.');

    /* Motion */
    const ms = section('motion', 'Motion');
    toggle(ms, 'Turn when idle', 'turning');
    slider(ms, 'Turning speed', 'speed');
    toggle(ms, 'Impulses', 'impulses');
    slider(ms, 'How many', 'orbs');

    /* Show */
    const ss = section('show', 'Show');
    toggle(ss, 'Notes', 'marks');
    toggle(ss, 'Links', 'links');
    toggle(ss, 'Names', 'labels');
    toggle(ss, 'Claude and Codex activity', 'claudeShow');
    toggle(ss, 'Hide unsorted', 'hideUnsorted');
    toggle(ss, 'Full interface', 'panelsOn');
    const ptoggle = (label, k) => {
      const r = row(ss, label, 'sub');
      const ctl = C.toggle(r, { label, value: !!S.panels[k], onChange: (on) => setPanel(k, on) });
      controls.push(() => { ctl.set(!!S.panels[k]); r.classList.toggle('is-off', !S.panelsOn); });
    };
    ptoggle('Sidebar', 'sidebar'); ptoggle('Search bar', 'search'); ptoggle('Timeline', 'timeline');
    ptoggle('Activity chart', 'histogram'); ptoggle('Minimap', 'minimap'); ptoggle('Progress rings', 'rings');

    /* Folder and the rest */
    const fs = h('div', 'cz-sec', B);
    h('div', 'cz-head', fs).appendChild(document.createTextNode('Notes folder'));
    h('div', 'path', fs, graph ? graph.root : 'None chosen');
    const fr = h('div', 'cz-links', fs);
    const ch = h('button', 'link', fr, 'Choose another');
    ch.addEventListener('click', () => api.chooseFolder());
    const tb = h('button', 'link', fr, 'Table'); tb.addEventListener('click', () => { closeDrawer(); toggleTable(true); });
    const wt = h('button', 'link', fr, 'Walkthrough'); wt.addEventListener('click', startTour);
    const dm = h('button', 'link', fr, 'Demo brain'); dm.addEventListener('click', loadDemo);

    const all = h('div', 'cz-all', B);
    const ra = h('button', 'cz-reset-all', all);
    const syncAll = () => {
      const u = undoFor.all;
      ra.textContent = u && u.until > Date.now() ? 'Undo reset' : 'Reset everything';
      ra.disabled = !(u && u.until > Date.now()) && !Object.values(SECTIONS).some(changed);
    };
    ra.addEventListener('click', () => {
      const u = undoFor.all;
      if (u && u.until > Date.now()) { delete undoFor.all; for (const k of Object.keys(u.values)) set(k, u.values[k]); }
      else {
        undoFor.all = { values: resetKeys([].concat(...Object.values(SECTIONS))), until: Date.now() + 8000 };
        setTimeout(() => { if (ui.drawerKind === 'settings') syncControls(); }, 8100);
      }
      syncForms(); syncPanels(); openColour = null; redraw();
    });
    controls.push(syncAll); syncAll();
    h('div', 'cz-hint', all, 'Your notes are never changed by any of this.');

    // Required by the anatomy data's CC BY-SA licence (see renderer/anatomy-LICENSE.txt).
    h('div', 'credit', B, 'Anatomy from Z-Anatomy (CC BY-SA 4.0), derived from BodyParts3D, © The Database Center for Life Science (CC BY-SA 2.1 Japan).');
    B.scrollTop = scroll;
  }

  async function renderClaude() {
    ui.drawerTitle.textContent = 'Your AI';
    const B = ui.drawerBody;
    try { claudeInfo = await api.claudeStatus(); } catch (e) { /* keep last */ }
    // The log on disk also has calls made while the app was closed; never step back from what was counted live.
    if (claudeInfo && claudeInfo.usage && claudeInfo.usage.calls >= usage.calls) usage = claudeInfo.usage;
    B.replaceChildren();
    // A terminal command, tucked behind a link: the buttons are the main way in.
    const copyBtn = (sec, text, label) => {
      const tg = h('button', 'term-toggle', sec, label);
      const box = h('div', 'term', sec);
      box.hidden = true;
      tg.addEventListener('click', () => { box.hidden = !box.hidden; });
      sec = box;
      const code = h('div', 'code', sec, text || '');
      const cp = h('button', 'btn subtle', sec, 'Copy');
      cp.addEventListener('click', () => { api.copy(code.textContent); cp.textContent = 'Copied'; setTimeout(() => (cp.textContent = 'Copy'), 1400); });
    };

    // The meter.
    const m = h('div', 'sec meter', B);
    const saved = savedTok(usage);
    if (usage.calls) {
      h('div', 'meter-big', m, fmtTok(saved));
      h('div', 'meter-label', m, 'tokens saved');
      const pct = usage.whole ? Math.round((saved / usage.whole) * 100) : 0;
      h('p', 'para small', m, 'Claude and Codex were sent ' + fmtTok(usage.served) + ' tokens from your notes instead of ' + fmtTok(usage.whole) + ' for reading the same notes whole: ' + pct + '% less, over ' + usage.calls.toLocaleString() + (usage.calls === 1 ? ' request.' : ' requests.'));
      const price = h('div', 'meter-price', m);
      const usd = (saved * (S.tokenPrice || 0)) / 1e6;
      h('span', null, price, '≈ $' + (usd >= 100 ? Math.round(usd).toLocaleString() : usd.toFixed(2)) + ' at $');
      const inp = h('input', 'price-in', price);
      inp.type = 'number'; inp.min = '0'; inp.step = '0.25'; inp.value = String(S.tokenPrice);
      inp.title = 'What your model charges per million input tokens';
      inp.addEventListener('change', () => { set('tokenPrice', Math.max(0, Number(inp.value) || 0)); renderClaude(); });
      h('span', null, price, 'per million input tokens');
      const rows = h('div', 'meter-rows', m);
      const row = (label, u) => { const r = h('div', 'meter-row', rows); h('span', null, r, label); h('span', 'n', r, fmtTok(savedTok(u)) + ' saved · ' + u.calls + (u.calls === 1 ? ' request' : ' requests')); };
      if (usage.today.calls) row('Today', usage.today);
      for (const [who, u] of Object.entries(usage.by)) row(who, u);
    } else {
      h('div', 'meter-label', m, 'Token meter');
      h('p', 'para small', m, 'Once Claude or Codex uses your notes, this counts the tokens they were sent and how many they would have used reading the same notes whole.');
    }

    // Claude.
    const s1 = h('div', 'sec', B);
    h('div', 'sec-title', s1, 'Claude');
    const on = claudeInfo && claudeInfo.desktop && claudeInfo.desktop.connected;
    const st = h('div', 'status' + (on ? ' on' : ''), s1);
    h('i', null, st);
    const codeOn = claudeInfo && claudeInfo.code && claudeInfo.code.connected;
    h('span', null, st, on ? 'Connected to Claude Desktop' + (codeOn ? ' and Claude Code' : '') : 'Claude Desktop is not connected');
    h('p', 'para small', s1, on
      ? 'If you just connected, quit Claude completely (' + (MOD === '⌘' ? '⌘Q' : 'right-click its icon by the clock, then Quit') + ') and open it again. What Claude reads lights up orange.'
      : 'Claude gets only the parts of your notes it needs. It can add to your notes when you ask, but never deletes or rewrites them.');
    const r1 = h('div', 'reader-actions', s1);
    if (on) {
      const b1 = h('button', 'btn', r1, 'Disconnect');
      b1.addEventListener('click', async () => { claudeInfo = await api.claudeDisconnect(); renderClaude(); });
    } else {
      const b1 = h('button', 'btn primary', r1, 'Connect to Claude Desktop');
      b1.addEventListener('click', async () => { claudeInfo = await api.claudeConnect(); renderClaude(); });
    }
    if (!codeOn) copyBtn(s1, claudeInfo && claudeInfo.codeCommand, 'Using Claude Code? Add it with one terminal command');

    // Codex.
    const s2 = h('div', 'sec', B);
    h('div', 'sec-title', s2, 'Codex');
    const con = claudeInfo && claudeInfo.codex && claudeInfo.codex.connected;
    const st2 = h('div', 'status' + (con ? ' on codex' : ''), s2);
    h('i', null, st2);
    h('span', null, st2, con ? 'Connected to Codex' : 'Codex is not connected');
    h('p', 'para small', s2, con
      ? 'Works in the Codex app and the codex command. Start a new Codex session if you just connected. What Codex reads lights up blue.'
      : 'Adds ' + NAME + ' to Codex, for both the Codex app and the codex command.');
    const r2 = h('div', 'reader-actions', s2);
    if (con) {
      const b2 = h('button', 'btn', r2, 'Disconnect');
      b2.addEventListener('click', async () => { claudeInfo = await api.codexDisconnect(); renderClaude(); });
    } else {
      const b2 = h('button', 'btn primary', r2, 'Connect to Codex');
      b2.addEventListener('click', async () => { claudeInfo = await api.codexConnect(); renderClaude(); });
    }
    copyBtn(s2, claudeInfo && claudeInfo.codexCommand, 'Prefer the terminal? The codex command');

    // Claude in the cloud: claude.ai, the phone app and cloud chats, through Myelin's relay.
    try { cloudInfo = (api.cloudState && (await api.cloudState())) || null; } catch (e) { cloudInfo = null; }
    if (cloudInfo && cloudInfo.available) {
      const s6 = h('div', 'sec', B);
      h('div', 'sec-title', s6, 'Claude on the web and phone');
      if (!cloudInfo.on) {
        h('p', 'para small', s6, 'Use your notes in claude.ai, the Claude phone app and Claude chats that run in the cloud. ' + NAME + ' stays on this computer and answers them through a private address.');
        const r6 = h('div', 'reader-actions', s6);
        const b6 = h('button', 'btn primary', r6, 'Turn on');
        b6.addEventListener('click', async () => { b6.disabled = true; cloudInfo = await api.cloudOn(); renderClaude(); });
        h('p', 'para small muted', s6, 'While it’s on, the parts of your notes Claude asks for pass through ' + NAME + '’s relay on their way to Claude. Nothing is kept there.');
      } else {
        const ok = cloudInfo.status === 'connected';
        const st6 = h('div', 'status' + (ok ? ' on' : ''), s6);
        h('i', null, st6);
        h('span', null, st6, {
          connected: 'Ready for Claude in the cloud',
          connecting: 'Connecting…',
          offline: 'Offline. Trying again…',
          'wrong-key': 'This address has a different key. Turn it off, then on again.',
          'trial-ended': 'Your free trial has ended. Enter a licence key below.',
        }[cloudInfo.status] || cloudInfo.status);
        h('p', 'para small', s6, 'Add it to Claude once: open Customize, then Connectors, then Add custom connector. Name it ' + NAME + ', paste the address, choose API key, send it as Authorization: Bearer, and paste the key.');
        const addr = h('div', 'code', s6, cloudInfo.address);
        const r6 = h('div', 'reader-actions', s6);
        const ca = h('button', 'btn primary', r6, 'Copy address');
        ca.addEventListener('click', () => { api.copy(addr.textContent); ca.textContent = 'Copied'; setTimeout(() => (ca.textContent = 'Copy address'), 1400); });
        const ck = h('button', 'btn', r6, 'Copy key');
        ck.addEventListener('click', async () => { api.copy(await api.cloudKey()); ck.textContent = 'Copied'; setTimeout(() => (ck.textContent = 'Copy key'), 1400); });
        const sr = h('div', 'cz-row', s6);
        h('span', 'cz-label', sr, 'Claude in the cloud can save notes');
        NM.controls.toggle(sr, { label: 'Claude in the cloud can save notes', value: cloudInfo.canSave, onChange: async (v) => { cloudInfo = await api.cloudCanSave(v); } });
        h('p', 'para small muted', s6, 'Keep this computer awake and ' + NAME + ' open: Claude in the cloud reaches your notes through it. Anyone with both the address and the key can read your notes while it’s on, so keep the key private.');
        const r7 = h('div', 'reader-actions', s6);
        const nk = h('button', 'btn subtle', r7, 'New key');
        nk.addEventListener('click', async () => {
          const r = await api.cloudNewKey();
          if (r && r.ok) { api.copy(r.key); nk.textContent = 'New key copied. Paste it into the connector in Claude.'; }
          else if (r && !r.cancelled) nk.textContent = 'Couldn’t change the key while offline. Try again.';
        });
        const off = h('button', 'btn subtle', r7, 'Turn off');
        off.addEventListener('click', async () => { cloudInfo = await api.cloudOff(); renderClaude(); });
      }
    }

    // Notes as memory: a prompt to hand the assistant, once one is connected.
    if (on || con) {
      const s5 = h('div', 'sec', B);
      h('div', 'sec-title', s5, 'Notes as memory');
      h('p', 'para small', s5, 'Give this to Claude or Codex once. From then on it checks your notes before answering and saves what you tell it, so nothing has to be explained twice.');
      const pr = h('div', 'code prompt', s5, memoryPrompt());
      const r5 = h('div', 'reader-actions', s5);
      const cp = h('button', 'btn primary', r5, 'Copy prompt');
      cp.addEventListener('click', () => { api.copy(pr.textContent); cp.textContent = 'Copied'; setTimeout(() => (cp.textContent = 'Copy prompt'), 1400); });
      h('p', 'para small muted', s5, 'Where to paste it: Claude, in Settings under your personal preferences (it then applies on the web, phone and desktop), or in a project’s instructions. Claude Code, in CLAUDE.md. Codex, in AGENTS.md. Or just send it as your first message.');
    }

    // Licence (only when the build has licensing switched on).
    const lic = claudeInfo && claudeInfo.license;
    if (lic && lic.required) {
      const s4 = h('div', 'sec', B);
      h('div', 'sec-title', s4, 'Licence');
      if (lic.licensed) h('p', 'para small', s4, 'Licensed to ' + (lic.name || 'you') + '. Thank you.');
      else {
        h('p', 'para small', s4, lic.ok
          ? 'Free trial: ' + lic.daysLeft + (lic.daysLeft === 1 ? ' day' : ' days') + ' left.'
          : 'Your free trial has ended. Claude and Codex can’t read your notes through ' + NAME + ' until you add a licence key. The brain itself keeps working.');
        const row = h('div', 'license-row', s4);
        const inp = h('input', 'license-in', row);
        inp.placeholder = 'Licence key'; inp.spellcheck = false; inp.autocomplete = 'off';
        const go = h('button', 'btn primary', row, 'Activate');
        const activate = async () => {
          const r = await api.licenseActivate(inp.value);
          if (r.state) claudeInfo = r.state;
          if (r.ok) { toast('Licence activated', '', true); renderClaude(); }
          else { inp.classList.add('bad'); toast('That licence key isn’t valid', 'Check it was copied whole.', true); }
        };
        go.addEventListener('click', activate);
        inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') activate(); });
        inp.addEventListener('input', () => inp.classList.remove('bad'));
        if (lic.buyUrl) { const a = h('a', 'term-toggle', s4, 'Buy a licence'); a.href = lic.buyUrl; a.target = '_blank'; }
      }
    }

    // What they did.
    const s3 = h('div', 'sec', B);
    h('div', 'sec-title', s3, 'Recent activity');
    if (!activity.length) h('div', 'muted small', s3, 'Nothing yet. Ask Claude or Codex something that needs your notes.');
    const ul = h('ul', 'activity', s3);
    for (const a of activity.slice(0, 14)) {
      const li = h('li', a.who === 'Codex' ? 'codex' : null, ul);
      h('span', null, li, (a.who || 'Claude') + ' ' + a.verb + (a.what ? '  ' + a.what : ''));
      h('span', 'when', li, ago(a.at));
    }
  }
  const memoryPrompt = () => [
    'Use my ' + NAME + ' notes as your long-term memory.',
    '',
    '* ' + NAME + ' runs on my computer. Chats on the web and phone reach it through the ' + NAME + ' connector. If you don\'t see find_context or save_note right away, search your tools for "' + NAME.toLowerCase() + '" first. Only say ' + NAME + ' is unavailable if that search finds nothing. Then tell me to open ' + NAME + ' on my computer and, in a web or phone chat, to check that the ' + NAME + ' connector is turned on.',
    '* Before you answer, check my notes with find_context for anything related, and use what you find. Read more of a note only if you need it.',
    '* Save what I tell you to my notes with save_note: facts about me, decisions, plans, ideas, preferences, people and project details. If there\'s already a note on that topic, add to it. If not, make a new note with a clear title. Keep it short, in plain Markdown, with [[links]] to related notes.',
    '* Don\'t ask before saving. Just say in a few words what you saved and where.',
    '* Never save passwords, keys or card numbers.',
  ].join('\n');
  /* ---------- updates: a white button in the toolbar, and a small box under it */
  let upd = null, updState = 'idle';
  function showUpdate(u) {
    upd = u;
    ui.updateBtn.hidden = false;
    ui.updateBtn.title = 'Update to ' + NAME + ' ' + u.version;
    if (ui.updBox && ui.updBox.classList.contains('is-open')) renderUpdate();
  }
  function toggleUpdate(force) {
    if (!upd) return;
    if (!ui.updBox) {
      ui.updBox = h('div', 'upd', document.body);
      document.addEventListener('pointerdown', (e) => {
        if (ui.updBox.classList.contains('is-open') && updState !== 'busy' && !ui.updBox.contains(e.target) && !ui.updateBtn.contains(e.target)) closeUpdate();
      });
      window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.updBox.classList.contains('is-open') && updState !== 'busy') { e.stopPropagation(); closeUpdate(); } }, true);
    }
    const open = force === true || !ui.updBox.classList.contains('is-open');
    if (!open) return closeUpdate();
    const r = ui.updateBtn.getBoundingClientRect();
    ui.updBox.style.right = Math.max(12, window.innerWidth - r.right) + 'px';
    if (updState !== 'busy') updState = 'idle';
    renderUpdate();
    ui.updBox.classList.add('is-open');
    ui.updateBtn.classList.add('is-on');
  }
  function closeUpdate() { ui.updBox.classList.remove('is-open'); ui.updateBtn.classList.remove('is-on'); }
  function renderUpdate(msg) {
    const B = ui.updBox;
    B.replaceChildren();
    h('div', 'upd-title', B, 'Update to ' + NAME + ' ' + upd.version);
    h('div', 'upd-sub', B, 'You have ' + upd.current + '.');
    if (updState === 'busy') {
      const bar = h('div', 'upd-bar', B); ui.updFill = h('i', null, bar);
      ui.updLine = h('div', 'upd-sub', B, 'Downloading…');
      return;
    }
    if (updState === 'manual') {
      h('p', 'upd-notes', B, NAME + ' can’t update itself here' + (msg ? ' (' + msg.replace(/\.$/, '') + ')' : '') + ', so the download page is open in your browser. Install it from there.');
      const a = h('div', 'upd-actions', B); const ok = h('button', 'btn primary', a, 'OK'); ok.addEventListener('click', closeUpdate);
      return;
    }
    if (updState === 'error') {
      h('p', 'upd-notes', B, 'The update didn’t finish: ' + (msg || 'something went wrong') + ' Nothing was changed.');
      const a = h('div', 'upd-actions', B);
      const again = h('button', 'btn primary', a, 'Try again'); again.addEventListener('click', startUpdate);
      const page = h('button', 'btn', a, 'Download page'); page.addEventListener('click', () => { api.updatePage(); closeUpdate(); });
      return;
    }
    if (upd.notes) h('p', 'upd-notes', B, upd.notes);
    h('p', 'upd-sub', B, NAME + ' will close, update and open again. Your notes and settings stay as they are.');
    const a = h('div', 'upd-actions', B);
    const go = h('button', 'btn primary', a, 'Update and restart'); go.addEventListener('click', startUpdate);
    const later = h('button', 'btn', a, 'Later'); later.addEventListener('click', closeUpdate);
  }
  async function startUpdate() {
    updState = 'busy'; renderUpdate();
    const r = await api.updateInstall().catch((e) => ({ error: String(e && e.message || e) }));
    if (r && r.ok) { if (ui.updLine) ui.updLine.textContent = 'Installing. ' + NAME + ' will open again in a moment.'; return; }
    updState = r && r.manual ? 'manual' : 'error';
    renderUpdate(r && (r.manual || r.error));
  }
  function updateProgress(p) {
    if (!ui.updFill) return;
    ui.updFill.style.width = Math.round(p * 100) + '%';
    if (ui.updLine) ui.updLine.textContent = p >= 1 ? 'Installing. ' + NAME + ' will open again in a moment.' : 'Downloading… ' + Math.round(p * 100) + '%';
  }

  const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? s + 's' : s < 3600 ? Math.round(s / 60) + 'm' : Math.round(s / 3600) + 'h'; };

  /* ---------- note reader */
  async function openNote(i) {
    selected = i;
    burst(i);
    const n = notes[i];
    ui.drawerKind = 'reader';
    ui.drawer.classList.add('is-open');
    ui.settingsBtn.classList.remove('is-on');
    ui.claudeBtn.classList.remove('is-on');
    ui.drawerTitle.textContent = graph.groups[n.group] ? graph.groups[n.group].name : '';
    const B = ui.drawerBody;
    B.replaceChildren();
    h('div', 'reader-title', B, n.name);
    const meta = h('div', 'reader-meta', B);
    h('span', null, meta, n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : 'Top level');
    const acts = h('div', 'reader-actions', B);
    if (graph.isObsidian) { const o = h('button', 'btn', acts, 'Open in Obsidian'); o.addEventListener('click', () => api.openInObsidian(n.path)); }
    if (!graph.demo) { const rv = h('button', 'btn subtle', acts, 'Show in folder'); rv.addEventListener('click', () => api.reveal(n.path)); }
    markSeen(n.path);
    renderSidebar();
    const data = graph.demo ? await NM.demo.readNote(n.path) : await api.readNote(n.path);
    if (!data || selected !== i) return;
    h('span', null, meta, '·');
    h('span', null, meta, new Date(data.mtime).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }));
    const linked = [...new Set([...data.links, ...data.backlinks])].map((p) => byPath.get(p)).filter((j) => j !== undefined);
    if (linked.length) {
      const s = h('div', 'sec', B);
      h('div', 'sec-title', s, linked.length + (linked.length === 1 ? ' connection' : ' connections'));
      const chips = h('div', 'chips', s);
      linked.slice(0, 40).forEach((j) => { const c = h('button', 'chip', chips, notes[j].name); c.addEventListener('click', () => { flyTo(j); openNote(j); }); });
    }
    const body = h('div', 'sec', B);
    const md = h('div', 'md', body);
    md.innerHTML = renderMarkdown(data.text);
    md.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (!a) return;
      e.preventDefault();
      if (a.dataset.t) { const j = byName.get(a.dataset.t.toLowerCase().split('/').pop()); if (j !== undefined) { flyTo(j); openNote(j); } }
      else if (a.dataset.href && /^https?:/.test(a.dataset.href)) window.open(a.dataset.href);
    });
  }

  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function inline(s) {
    let t = esc(s);
    const codes = [];
    t = t.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    t = t.replace(/!\[\[([^\]]+)\]\]/g, '<span class="img">[$1]</span>');
    t = t.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (m, target, alias) => {
      const ok = byName.has(target.trim().toLowerCase().split('/').pop());
      return '<a data-t="' + target.trim() + '"' + (ok ? '' : ' class="missing"') + '>' + (alias || target) + '</a>';
    });
    t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '<span class="img">[image]</span>');
    t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a data-href="$2">$1</a>');
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    t = t.replace(/(^|[\s(])_([^_\n]+)_/g, '$1<em>$2</em>');
    t = t.replace(/\u0000(\d+)\u0000/g, (m, i) => '<code>' + codes[+i] + '</code>');
    return t;
  }
  function renderMarkdown(src) {
    const lines = src.replace(/\r/g, '').replace(/^---\n[\s\S]*?\n---\n?/, '').split('\n');
    let out = '', para = [], list = null;
    const flushP = () => { if (para.length) { out += '<p>' + inline(para.join(' ')) + '</p>'; para = []; } };
    const flushL = () => { if (list) { out += '</' + list + '>'; list = null; } };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^```/.test(l)) {
        flushP(); flushL();
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        out += '<pre><code>' + esc(buf.join('\n')) + '</code></pre>';
        continue;
      }
      let m;
      if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { flushP(); flushL(); const lv = Math.min(4, m[1].length); out += '<h' + lv + '>' + inline(m[2]) + '</h' + lv + '>'; continue; }
      if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(l)) { flushP(); flushL(); out += '<hr>'; continue; }
      if ((m = /^\s*[-*+]\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(l))) { flushP(); if (list !== 'ul') { flushL(); out += '<ul>'; list = 'ul'; } out += '<li>' + inline(m[1]) + '</li>'; continue; }
      if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(l))) { flushP(); if (list !== 'ol') { flushL(); out += '<ol>'; list = 'ol'; } out += '<li>' + inline(m[1]) + '</li>'; continue; }
      if ((m = /^>\s?(.*)$/.exec(l))) { flushP(); flushL(); out += '<blockquote>' + inline(m[1].replace(/^\[!(\w+)\]\s*/, '')) + '</blockquote>'; continue; }
      if (/^\s*\|/.test(l)) { flushP(); flushL(); const buf = [l]; while (i + 1 < lines.length && /^\s*\|/.test(lines[i + 1])) buf.push(lines[++i]); out += '<pre>' + esc(buf.join('\n')) + '</pre>'; continue; }
      if (!l.trim()) { flushP(); flushL(); continue; }
      flushL();
      para.push(l.trim());
    }
    flushP(); flushL();
    return out || '<p class="muted">This note is empty.</p>';
  }

  /* ---------- search palette */
  function openPalette() {
    if (!graph) return;
    ui.palette.classList.add('is-open');
    ui.q.value = '';
    renderResults();
    setTimeout(() => ui.q.focus(), 10);
  }
  function closePalette() { ui.palette.classList.remove('is-open'); ui.q.blur(); }
  function renderResults() {
    const q = ui.q.value.trim().toLowerCase();
    ui.results.replaceChildren();
    ui.hits = [];
    ui.sel = 0;
    if (!q) return;
    const scored = [];
    notes.forEach((n, i) => {
      const nm = n.name.toLowerCase();
      let s = nm === q ? 100 : nm.startsWith(q) ? 60 : nm.includes(q) ? 30 : n.path.toLowerCase().includes(q) ? 10 : 0;
      if (s) scored.push([i, s + Math.min(20, n.deg)]);
    });
    scored.sort((a, b) => b[1] - a[1]);
    ui.hits = scored.slice(0, 9).map((x) => x[0]);
    ui.hits.forEach((i, k) => {
      const n = notes[i];
      const r = h('div', 'result', ui.results);
      const sw = h('span', 'swatch', r);
      sw.style.background = 'rgb(' + (groupRgb[n.group] || [180, 180, 190]).join(',') + ')';
      h('span', null, r, n.name);
      h('span', 'where', r, n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : '');
      r.addEventListener('mouseenter', () => { ui.sel = k; paintSel(); });
      r.addEventListener('mousedown', (e) => { e.preventDefault(); closePalette(); flyTo(i); openNote(i); });
    });
    paintSel();
  }
  function paintSel() { [...ui.results.children].forEach((r, k) => r.classList.toggle('is-sel', k === ui.sel)); }

  /* ---------- welcome */
  // The graph arrives through the 'graph' event, after the reading progress.
  function showWelcome(vaults, canClose, message) {
    const W = ui.welcome;
    if (ui.greet) ui.greet.classList.add('is-hidden');
    W.replaceChildren();
    const card = h('div', 'welcome-card', W);
    h('div', 'eyebrow', card, 'Fewer tokens for Claude and Codex');
    h('h1', null, card, NAME);
    h('p', null, card, message || 'Open a folder of notes. Claude and Codex get just the parts they need from it, so they spend fewer tokens, and you watch it happen: every note a point, every link a nerve. An Obsidian vault works, and so does any folder of Markdown files.');
    if (vaults.length) {
      const list = h('div', 'vault-list', card);
      for (const v of vaults) {
        const r = h('button', 'vault-row', list);
        h('span', 'nm', r, v.name);
        h('span', 'pth', r, v.path);
        r.addEventListener('click', () => api.openVault(v.path));
      }
    }
    const acts = h('div', 'reader-actions', card);
    const b = h('button', 'btn' + (vaults.length ? '' : ' primary'), acts, vaults.length ? 'Another folder…' : 'Choose a folder…');
    b.addEventListener('click', () => api.chooseFolder());
    if (canClose && graph) { const c = h('button', 'btn subtle', acts, 'Cancel'); c.addEventListener('click', hideWelcome); }
    const more = h('div', 'welcome-more', card);
    const d = h('button', null, more, 'Show a demo brain');
    d.addEventListener('click', loadDemo);
    W.classList.add('is-open');
  }
  function hideWelcome() { ui.welcome.classList.remove('is-open'); greetContext(); }

  window.__nm = { get S() { return S; }, get ui() { return ui; }, get R() { return R; }, worldPos, get W3() { return W3; }, set, setPanel, toggleTable, startTour, loadDemo, cam, onClaude, onOpened, onChanged, openNote, flyTo, get notes() { return notes; }, get growth() { return { shown: gShown, target: gTarget, gm: gmShown }; } };
  boot();
})();
