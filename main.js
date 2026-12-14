'use strict';
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, clipboard, net, safeStorage, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { Vault } = require('./src/vault');
const claude = require('./src/claude');
const codex = require('./src/codex');
const brand = require('./src/brand');
const license = require('./src/license');
const { Relay, newId, newKey } = require('./src/relay');

app.setName(brand.name);
app.setPath('userData', brand.env('DATA') || path.join(app.getPath('appData'), brand.name));
const DATA = app.getPath('userData');

fs.mkdirSync(DATA, { recursive: true });
// In a packaged app the MCP script must live outside the asar archive.
const UNPACKED = __dirname.replace(/app\.asar$/, 'app.asar.unpacked');
let MCP_SCRIPT = path.join(UNPACKED, 'mcp', 'server.js');

// A Linux AppImage runs from a temporary mount that changes every launch, so the
// connector is copied to the data folder, where Claude and Codex can always find it.
if (process.env.APPIMAGE) {
  try {
    const dest = path.join(DATA, 'connector');
    for (const f of ['mcp', 'src', 'brand.json', 'package.json']) fs.cpSync(path.join(UNPACKED, f), path.join(dest, f), { recursive: true });
    MCP_SCRIPT = path.join(dest, 'mcp', 'server.js');
  } catch (e) { console.error(e); }
}

const SETTINGS_FILE = path.join(DATA, 'settings.json');
let settings = { root: null, exclude: [], view: {} };
try { settings = Object.assign(settings, JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))); } catch (e) { /* first run */ }
const saveSettings = () => fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));

let win = null, vault = null, graph = null, watcher = null;
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };

function obsidianVaults() {
  const p = process.platform === 'darwin'
    ? path.join(os.homedir(), 'Library', 'Application Support', 'obsidian', 'obsidian.json')
    : process.platform === 'win32'
      ? path.join(process.env.APPDATA || '', 'obsidian', 'obsidian.json')
      : path.join(os.homedir(), '.config', 'obsidian', 'obsidian.json');
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Object.values(j.vaults || {}).filter((v) => v.path && fs.existsSync(v.path))
      .sort((a, b) => (b.ts || 0) - (a.ts || 0)).map((v) => ({ path: v.path, name: path.basename(v.path) }));
  } catch (e) { return []; }
}

async function openVault(root) {
  if (watcher) { watcher.close(); watcher = null; }
  vault = new Vault(root, { exclude: settings.exclude });
  send('progress', { phase: 'start', root, name: path.basename(root) });
  await vault.load((p) => send('progress', p));
  graph = vault.graph();
  settings.root = root;
  saveSettings();
  watch(root);
  send('graph', graph);
  return graph;
}

let rebuildT = null;
function rebuildSoon() {
  clearTimeout(rebuildT);
  rebuildT = setTimeout(async () => {
    if (!vault) return;
    await vault.load();
    graph = vault.graph();
    send('graph', graph);
  }, 1200);
}

function watch(root) {
  const pending = new Map();
  let lastOpened = null;
  try {
    watcher = fs.watch(root, { recursive: true }, (ev, file) => {
      if (!file) return;
      const rel = file.split(path.sep).join('/');
      if (/(^|\/)(node_modules|\.git|\.trash)(\/|$)/.test(rel)) return;
      if (rel === '.obsidian/workspace.json') {
        // Obsidian rewrites this when you open a note: that's how we see what you opened.
        clearTimeout(pending.get(rel));
        pending.set(rel, setTimeout(() => {
          try {
            const w = JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
            const open = (w.lastOpenFiles || [])[0];
            if (open && open !== lastOpened) { lastOpened = open; send('note-opened', { path: open }); }
          } catch (e) { /* half-written */ }
        }, 150));
        return;
      }
      if (rel === '.obsidian/graph.json') return rebuildSoon();
      if (!/\.md$/i.test(rel) || rel.startsWith('.')) return;
      clearTimeout(pending.get(rel));
      pending.set(rel, setTimeout(async () => {
        pending.delete(rel);
        const r = await vault.update(rel);
        if (!r) return;
        if (r.created || r.removed) return rebuildSoon();
        send('note-changed', { path: rel, added: r.added });
      }, 250));
    });
  } catch (e) {
    console.error('Could not watch the folder:', e.message);
  }
}

function inVault(rel) {
  if (!vault || typeof rel !== 'string' || !vault.notes.has(rel)) return null;
  const abs = path.resolve(vault.root, rel);
  return abs.startsWith(path.resolve(vault.root) + path.sep) ? abs : null;
}

function claudeState() {
  return {
    desktop: claude.desktopStatus(), code: claude.codeStatus(), codeCommand: claude.codeCommand(MCP_SCRIPT, DATA),
    codex: codex.status(), codexCommand: codex.command(MCP_SCRIPT, DATA),
    usage: usageTotals(),
    license: license.status(DATA),
  };
}

// Tokens served to assistants, and what reading those notes whole would have cost.
// The MCP server appends one line per call to usage.jsonl.
function usageTotals() {
  const t = { served: 0, whole: 0, calls: 0, today: { served: 0, whole: 0, calls: 0 }, by: {} };
  let raw = '';
  try { raw = fs.readFileSync(path.join(DATA, 'usage.jsonl'), 'utf8'); } catch (e) { return t; }
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  for (const line of raw.split('\n')) {
    if (!line) continue;
    let u; try { u = JSON.parse(line); } catch (e) { continue; }
    const served = Number(u.served) || 0, whole = Math.max(served, Number(u.whole) || 0);
    t.served += served; t.whole += whole; t.calls++;
    if (u.at >= midnight.getTime()) { t.today.served += served; t.today.whole += whole; t.today.calls++; }
    const b = t.by[u.client || 'Claude'] || (t.by[u.client || 'Claude'] = { served: 0, whole: 0, calls: 0 });
    b.served += served; b.whole += whole; b.calls++;
  }
  return t;
}

/* ---------- IPC */

// The last folder opens after the window is up, so a big folder never leaves you
// looking at nothing: the window shows at once and the reading progress plays in it.
let pendingRoot = null, loading = false;
function loadPending() {
  const root = pendingRoot;
  pendingRoot = null;
  if (!root) return;
  loading = true;
  openVault(root)
    .catch((e) => { console.error(e); send('progress', { phase: 'error', message: e.message }); })
    .finally(() => { loading = false; });
}
ipcMain.handle('state', async () => {
  const st = { brand: { name: brand.name }, settings, graph, loading: !graph && (loading || !!pendingRoot), vaults: obsidianVaults(), claude: claudeState(), platform: process.platform };
  if (pendingRoot) setTimeout(loadPending, 60); // after the page has started listening
  return st;
});
const tryOpen = (root) => openVault(root).catch((e) => { send('progress', { phase: 'error', message: e.message }); return null; });
ipcMain.handle('choose-folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose your notes folder', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return tryOpen(r.filePaths[0]);
});
ipcMain.handle('open-vault', async (_e, p) => (typeof p === 'string' && fs.existsSync(p) ? tryOpen(p) : null));
ipcMain.handle('read-note', async (_e, rel) => {
  const abs = inVault(rel);
  if (!abs) return null;
  const n = vault.notes.get(rel);
  let text;
  try { text = fs.readFileSync(abs, 'utf8').slice(0, 200000); } catch (e) { return null; } // moved or deleted just now
  return { path: rel, name: n.name, mtime: n.mtime, text, links: n.links, backlinks: vault.backlinks(rel) };
});
ipcMain.handle('open-in-obsidian', async (_e, rel) => {
  const abs = inVault(rel);
  if (abs) shell.openExternal('obsidian://open?path=' + encodeURIComponent(abs));
});
ipcMain.handle('reveal', async (_e, rel) => { const abs = inVault(rel); if (abs) shell.showItemInFolder(abs); });
ipcMain.handle('save-view', async (_e, v) => { settings.view = Object.assign({}, settings.view, v); saveSettings(); });
ipcMain.handle('claude-status', async () => claudeState());
// For the greeting: what Claude and Codex did since a moment in time.
ipcMain.handle('recap', async (_e, since) => {
  const out = { by: {}, served: 0, whole: 0 };
  let raw = '';
  try { raw = fs.readFileSync(path.join(DATA, 'usage.jsonl'), 'utf8'); } catch (e) { return out; }
  for (const line of raw.split('\n')) {
    if (!line) continue;
    try {
      const j = JSON.parse(line);
      if (!(j.at >= since)) continue;
      out.by[j.client || 'Claude'] = (out.by[j.client || 'Claude'] || 0) + 1;
      out.served += j.served || 0; out.whole += Math.max(j.served || 0, j.whole || 0);
    } catch (e) { /* a half-written line */ }
  }
  return out;
});
ipcMain.handle('claude-connect', async () => {
  const st = claude.desktopStatus(), code = claude.codeStatus();
  const files = st.paths.concat(code.installed ? [code.path] : []);
  const r = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Connect', 'Cancel'],
    defaultId: 0, cancelId: 1,
    message: 'Connect ' + brand.name + ' to Claude Desktop?',
    detail: 'This adds ' + brand.name + ' to Claude Desktop’s list of connectors' + (code.installed ? ' and to Claude Code’s (the Code tab and the claude command)' : '') + ', so Claude can search and read your notes when you ask it to. The tools read your notes, and can add to them when you ask; they never delete or rewrite anything.\n\nYour current Claude config is backed up first:\n' + files.join('\n'),
  });
  if (r.response !== 0) return claudeState();
  try { claude.connectDesktop(MCP_SCRIPT, DATA); }
  catch (e) { dialog.showErrorBox('Could not connect', e.message); return claudeState(); }
  try { claude.connectCode(MCP_SCRIPT, DATA); } catch (e) { console.error('Claude Code', e); }
  return claudeState();
});
ipcMain.handle('claude-disconnect', async () => {
  claude.disconnectDesktop();
  try { claude.disconnectCode(DATA); } catch (e) { console.error('Claude Code', e); }
  return claudeState();
});
ipcMain.handle('codex-connect', async () => {
  const st = codex.status();
  const r = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Connect', 'Cancel'],
    defaultId: 0, cancelId: 1,
    message: 'Connect ' + brand.name + ' to Codex?',
    detail: 'This adds ' + brand.name + ' to Codex’s list of tools (in the Codex app and the codex command), so Codex can find what it needs in your notes with fewer tokens. The tools read your notes, and can add to them when you ask; they never delete or rewrite anything.\n\nYour current Codex config is backed up first:\n' + st.path,
  });
  if (r.response !== 0) return claudeState();
  try { codex.connect(MCP_SCRIPT, DATA); }
  catch (e) { dialog.showErrorBox('Could not connect', e.message); }
  return claudeState();
});
ipcMain.handle('codex-disconnect', async () => { codex.disconnect(); return claudeState(); });
ipcMain.handle('license-activate', async (_e, key) => ({ ok: license.activate(DATA, key), state: claudeState() }));
ipcMain.handle('copy', async (_e, t) => { clipboard.writeText(String(t)); });

/* ---------- Claude in the cloud: the connector for claude.ai, the phone app and cloud chats */

// The key is kept encrypted with the system keychain where there is one. Test runs (with a
// separate data folder) leave the real keychain alone.
const sealKey = (k) => (!brand.env('DATA') && safeStorage.isEncryptionAvailable() ? 'enc:' + safeStorage.encryptString(k).toString('base64') : 'plain:' + k);
const openKey = (s) => {
  if (typeof s !== 'string') return '';
  if (s.startsWith('plain:')) return s.slice(6);
  try { return safeStorage.decryptString(Buffer.from(s.slice(4), 'base64')); } catch (e) { return ''; }
};
const RELAY_URL = brand.env('RELAY_URL') || brand.relayUrl;
let relay = null;
const licenceKey = () => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'license.json'), 'utf8')).key || ''; } catch (e) { return ''; } };
function cloudState() {
  const c = settings.cloud || {};
  return { available: !!RELAY_URL, on: !!c.on, address: relay ? relay.address : '', status: relay ? relay.status : 'offline', canSave: c.canSave !== false };
}
function startRelay() {
  const c = settings.cloud;
  if (!RELAY_URL || !c || !c.on || !c.deviceId) return;
  const key = openKey(c.key);
  if (!key) return;
  if (relay) relay.stop();
  relay = new Relay({
    url: RELAY_URL, deviceId: c.deviceId, key, dataDir: DATA, licence: licenceKey,
    canSave: () => (settings.cloud || {}).canSave !== false,
    onActivity: (act) => send('claude', act),
    onStatus: () => send('cloud', cloudState()),
  });
  relay.start();
}
ipcMain.handle('cloud-state', async () => cloudState());
ipcMain.handle('cloud-on', async () => {
  if (!RELAY_URL) return cloudState();
  const key = newKey();
  settings.cloud = { on: true, deviceId: newId(), key: sealKey(key), canSave: true };
  saveSettings();
  startRelay();
  return Object.assign(cloudState(), { key });
});
ipcMain.handle('cloud-off', async () => {
  const r = await dialog.showMessageBox(win, {
    type: 'question', buttons: ['Turn off', 'Cancel'], defaultId: 0, cancelId: 1,
    message: 'Turn off Claude in the cloud?',
    detail: 'The connector address and key stop working at once. To use it again you’ll get a new address and key, and add the connector in Claude again.',
  });
  if (r.response !== 0) return cloudState();
  if (relay) await relay.forget();
  relay = null;
  settings.cloud = { on: false };
  saveSettings();
  return cloudState();
});
ipcMain.handle('cloud-key', async () => openKey((settings.cloud || {}).key));
ipcMain.handle('cloud-new-key', async () => {
  if (!relay || relay.status !== 'connected') return { ok: false, state: cloudState() };
  const q = await dialog.showMessageBox(win, {
    type: 'question', buttons: ['Make a new key', 'Cancel'], defaultId: 0, cancelId: 1,
    message: 'Make a new key?',
    detail: 'The old key stops working at once. You’ll need to paste the new one into the connector in Claude (Customize, then Connectors).',
  });
  if (q.response !== 0) return { ok: false, cancelled: true, state: cloudState() };
  const key = newKey();
  const ok = await relay.rekey(key);
  if (ok) { settings.cloud.key = sealKey(key); saveSettings(); }
  return { ok, key: ok ? key : '', state: cloudState() };
});
ipcMain.handle('cloud-can-save', async (_e, on) => {
  settings.cloud = Object.assign({}, settings.cloud, { canSave: !!on });
  saveSettings();
  return cloudState();
});

/* ---------- window */

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 720, minHeight: 520,
    backgroundColor: '#050507',
    title: brand.name,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    autoHideMenuBar: process.platform !== 'darwin',
    trafficLightPosition: { x: 18, y: 18 },
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  // Test hook: take a picture of the window and quit. Development builds only.
  if (brand.env('SNAPSHOT') && !app.isPackaged) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      if (brand.env('EVAL')) await win.webContents.executeJavaScript(brand.env('EVAL'));
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(brand.env('SNAPSHOT'), img.toPNG());
        app.quit();
      }, Number(brand.env('WAIT') || 2500));
    }, 1500));
  }
}

// A downloaded app should live in Applications: Claude starts the notes connection
// from the app's own path, so a copy run from the disk image would break it later.
async function offerMove() {
  if (process.platform !== 'darwin' || !app.isPackaged || app.isInApplicationsFolder()) return;
  if (settings.declinedMove) return;
  const r = await dialog.showMessageBox({
    type: 'question', buttons: ['Move to Applications', 'Not now'], defaultId: 0, cancelId: 1,
    message: 'Move ' + brand.name + ' to your Applications folder?',
    detail: 'Claude connects to ' + brand.name + ' where it is installed, so it works best from Applications.',
  });
  if (r.response === 0) {
    try { app.moveToApplicationsFolder(); } catch (e) { dialog.showErrorBox('Could not move it', e.message); }
  } else { settings.declinedMove = true; saveSettings(); }
}

// Updates: brand.json's updateUrl points at latest.json on the website (see src/updater.js).
// The app checks it once a day. When there is a newer version, a white update button appears
// in the toolbar; nothing is downloaded until the user clicks it and chooses to update. The
// last answer is kept, so the button is still there after a restart. Empty updateUrl: off.
const updater = require('./src/updater');
let updateInfo = null;
function offerUpdate(info, open) {
  updateInfo = info;
  send('update', { version: info.version, notes: info.notes || '', current: app.getVersion(), open: !!open });
}
const newer = (a, b) => {
  const x = String(a).split(/[.-]/).map(Number), y = String(b).split(/[.-]/).map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
};
async function checkForUpdate(manual) {
  const testUrl = app.isPackaged ? '' : brand.env('UPDATE_URL');
  const url = testUrl || require('./brand.json').updateUrl;
  const told = (message, detail) => manual && dialog.showMessageBox(win, { type: 'info', message, detail: detail || '' });
  if (!url || (!app.isPackaged && !testUrl && !manual)) return told('Update checks are off in this build.');
  if (!manual && !testUrl && Date.now() - (settings.lastUpdateCheck || 0) < 86400000) return;
  settings.lastUpdateCheck = Date.now(); saveSettings();
  let info;
  try {
    const r = await net.fetch(url, { cache: 'no-store' });
    if (!r.ok) return told('Couldn’t check for updates.', 'The update server answered ' + r.status + '.');
    info = await r.json();
  } catch (e) { return told('Couldn’t check for updates.', 'Check your internet connection and try again.'); } // offline: try again tomorrow
  if (!info || !info.version || !newer(info.version, app.getVersion())) { settings.updateInfo = null; saveSettings(); return told('You have the latest version.', brand.name + ' ' + app.getVersion()); }
  if (!/^(https:\/\/|http:\/\/127\.0\.0\.1[:/])/.test(info.url || '')) return;
  console.log('Update available:', info.version);
  settings.updateInfo = info; saveSettings();
  offerUpdate(info, manual);
}
ipcMain.handle('update-info', () => {
  const i = updateInfo || settings.updateInfo;
  if (!i || !i.version || !newer(i.version, app.getVersion())) return null;
  updateInfo = i;
  return { version: i.version, notes: i.notes || '', current: app.getVersion() };
});
ipcMain.handle('update-install', async () => {
  const info = updateInfo;
  if (!info) return { error: 'No update is waiting.' };
  try {
    const r = await updater.install({ app, net, info, onProgress: (p) => send('update-progress', p) });
    if (r && r.manual) { if (info.url) shell.openExternal(info.url); return { manual: r.manual }; }
    return { ok: true };
  } catch (e) {
    console.error('update failed', e);
    return { error: String(e.message || e) };
  }
});
ipcMain.handle('update-page', () => { if (updateInfo && updateInfo.url) shell.openExternal(updateInfo.url); });

/* ---------- menus: the standard ones, with About and Help pointing at our own pages */
function buildMenu() {
  const mac = process.platform === 'darwin';
  const site = (p) => () => shell.openExternal(brand.website + p);
  const sendTo = (ch) => () => send('menu', ch);
  const help = [];
  if (brand.website) help.push({ label: brand.name + ' Website', click: site('') }, { label: 'Getting Started', click: site('/guide') });
  help.push({ label: 'Take the Walkthrough', click: sendTo('tour') });
  if (brand.support) help.push({ type: 'separator' }, { label: 'Get Help on Discord…', click: () => shell.openExternal(brand.support) });
  if (brand.website) help.push({ type: 'separator' }, { label: 'Privacy Policy', click: site('/privacy') }, { label: 'Licence Agreement', click: site('/terms') });
  help.push({ label: 'Third-Party Notices', click: () => shell.openPath(path.join(UNPACKED, 'THIRD_PARTY_NOTICES.md')) });
  if (!mac) help.push({ type: 'separator' }, { label: 'About ' + brand.name, click: () => app.showAboutPanel() });
  const template = [
    ...(mac ? [{ role: 'appMenu', submenu: [
      { role: 'about' }, { label: 'Check for Updates…', click: () => checkForUpdate(true) }, { type: 'separator' },
      { label: 'Customize…', accelerator: 'Cmd+,', click: sendTo('settings') }, { type: 'separator' },
      { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' },
    ] }] : []),
    { role: 'fileMenu', submenu: [
      { label: 'Open Notes Folder…', accelerator: 'CmdOrCtrl+O', click: sendTo('open-folder') },
      ...(mac ? [] : [{ label: 'Customize…', accelerator: 'Ctrl+,', click: sendTo('settings') }, { label: 'Check for Updates…', click: () => checkForUpdate(true) }]),
      { type: 'separator' }, mac ? { role: 'close' } : { role: 'quit' },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Search Notes', accelerator: 'CmdOrCtrl+K', click: sendTo('search') },
      { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' },
      ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }]),
    ] },
    { role: 'windowMenu' },
    { role: 'help', submenu: help },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  app.setAboutPanelOptions({
    applicationName: brand.name, applicationVersion: app.getVersion(), version: '',
    copyright: '© 2026 ' + brand.developer + '. Brain and spinal-cord shapes from Z-Anatomy (CC BY-SA 4.0).',
    website: brand.website || undefined, iconPath: path.join(__dirname, 'build', 'icon.png'),
  });
}

// Only one copy runs at a time: a second launch brings the first window forward.
const primary = !!brand.env('DATA') || app.requestSingleInstanceLock();
if (!primary) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(async () => {
  if (!primary) return;
  buildMenu();
  await offerMove();
  if (app.isPackaged) {
    try { claude.repairDesktop(MCP_SCRIPT, DATA); } catch (e) { console.error(e); }
    try { claude.repairCode(MCP_SCRIPT, DATA); } catch (e) { console.error(e); }
    try { codex.repair(MCP_SCRIPT, DATA); } catch (e) { console.error(e); }
  }
  license.status(DATA, { start: true });
  claude.startBridge(DATA, (act) => send('claude', act));
  startRelay();
  powerMonitor.on('resume', () => { if (relay) relay.nudge(); });
  const startRoot = brand.env('ROOT') || settings.root;
  if (startRoot && fs.existsSync(startRoot)) pendingRoot = startRoot;
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  setTimeout(checkForUpdate, 8000);
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
