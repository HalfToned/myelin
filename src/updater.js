'use strict';
/*
 * In-app updates. The website's latest.json names the newest version and, for each platform, the
 * file to download with its SHA-256:
 *   { "version": "1.2.0", "notes": "…", "url": "https://…/#download",
 *     "files": { "mac": { "url": "https://…/Myelin-1.2.0.dmg", "sha256": "…", "size": 123 }, "win": …, "linux-x64": …, "linux-arm64": … } }
 *
 * install() downloads the file for this computer, checks its SHA-256, then swaps the app:
 *   Mac:     copies the .app out of the disk image next to the installed one; once this app has
 *            quit, a small script puts it in place and opens it.
 *   Windows: runs the installer silently (per user, no admin), which waits for the app to close,
 *            installs over it and starts the new version.
 *   Linux:   writes the new AppImage beside the running one, swaps the file and starts it.
 * Anything it can't do (an app it can't write to, a copy run from the disk image) returns
 * { manual: true } so the caller can send the user to the download page instead.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const brand = require('./brand');

const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { timeout: 120000 }, (e, out, err) => (e ? no(new Error((err || e.message || '').toString().trim())) : ok(out))));

function platformKey() {
  if (process.platform === 'darwin') return 'mac';
  if (process.platform === 'win32') return 'win';
  if (process.platform === 'linux') return process.arch === 'arm64' ? 'linux-arm64' : 'linux-x64';
  return null;
}

// Where the running app lives, and whether it can be replaced in place.
function target(app) {
  if (!app.isPackaged) return { manual: 'This is a development build.' };
  if (process.platform === 'darwin') {
    const bundle = path.resolve(process.execPath, '..', '..', '..');
    if (!/\.app$/.test(bundle)) return { manual: 'Can’t find the app.' };
    if (bundle.startsWith('/Volumes/')) return { manual: 'It is running from the disk image.' };
    try { fs.accessSync(path.dirname(bundle), fs.constants.W_OK); fs.accessSync(bundle, fs.constants.W_OK); } catch (e) { return { manual: 'Its folder can’t be written to.' }; }
    return { bundle };
  }
  if (process.platform === 'win32') return { exe: process.execPath };
  if (process.platform === 'linux') {
    const img = process.env.APPIMAGE;
    if (!img) return { manual: 'Only the AppImage can update itself.' };
    try { fs.accessSync(path.dirname(img), fs.constants.W_OK); } catch (e) { return { manual: 'Its folder can’t be written to.' }; }
    return { appimage: img };
  }
  return { manual: 'This system isn’t supported.' };
}

function fileFor(info) {
  const f = info && info.files && info.files[platformKey()];
  if (!f || !/^(https:\/\/|http:\/\/127\.0\.0\.1[:/])/.test(f.url || '') || !/^[0-9a-f]{64}$/i.test(f.sha256 || '')) return null;
  return f;
}

// Download to dest, reporting progress (0..1), and check the SHA-256 as it streams.
async function download(net, f, dest, onProgress) {
  const r = await net.fetch(f.url, { cache: 'no-store' });
  if (!r.ok || !r.body) throw new Error('The download server answered ' + r.status + '.');
  const total = Number(r.headers.get('content-length')) || f.size || 0;
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(dest);
  let got = 0, last = 0;
  const reader = r.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise((ok) => out.once('drain', ok));
      const now = Date.now();
      if (total && onProgress && now - last > 120) { last = now; onProgress(Math.min(0.99, got / total)); }
    }
  } finally { await new Promise((ok) => out.end(ok)); }
  if (hash.digest('hex').toLowerCase() !== f.sha256.toLowerCase()) { await fsp.rm(dest, { force: true }); throw new Error('The download didn’t match its checksum, so it wasn’t installed.'); }
  if (onProgress) onProgress(1);
}

async function installMac(t, dmg, work, app) {
  const mount = path.join(work, 'mnt');
  await fsp.mkdir(mount, { recursive: true });
  await run('hdiutil', ['attach', dmg, '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount]);
  const staged = t.bundle.replace(/\.app$/, '') + '.update.app';
  try {
    const src = (await fsp.readdir(mount)).find((n) => n.endsWith('.app'));
    if (!src) throw new Error('The disk image has no app in it.');
    await fsp.rm(staged, { recursive: true, force: true });
    await run('ditto', [path.join(mount, src), staged]);
  } finally { await run('hdiutil', ['detach', mount, '-force']).catch(() => {}); }
  await run('xattr', ['-dr', 'com.apple.quarantine', staged]).catch(() => {});
  // After this app quits: swap the bundles (keeping the old one until the new one is in), then open it.
  const q = (s) => "'" + s.replace(/'/g, "'\\''") + "'";
  const old = t.bundle.replace(/\.app$/, '') + '.old.app';
  const script = path.join(work, 'swap.sh');
  await fsp.writeFile(script, [
    '#!/bin/sh',
    'while kill -0 ' + process.pid + ' 2>/dev/null; do sleep 0.2; done',
    'rm -rf ' + q(old),
    'if mv ' + q(t.bundle) + ' ' + q(old) + ' && mv ' + q(staged) + ' ' + q(t.bundle) + '; then rm -rf ' + q(old) + '; else [ -d ' + q(t.bundle) + ' ] || mv ' + q(old) + ' ' + q(t.bundle) + '; fi',
    // A test run (with its own data folder) starts the new app directly, so it keeps those settings.
    brand.env('DATA') ? q(path.join(t.bundle, 'Contents', 'MacOS', path.basename(process.execPath))) + ' >/dev/null 2>&1 &' : 'open ' + q(t.bundle),
    'rm -rf ' + q(work),
    '',
  ].join('\n'), { mode: 0o755 });
  spawn('/bin/sh', [script], { detached: true, stdio: 'ignore' }).unref();
  app.quit();
}

async function installWin(exe, app) {
  spawn(exe, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => app.quit(), 300);
}

async function installLinux(t, file, app) {
  const next = t.appimage + '.update';
  await fsp.copyFile(file, next);
  await fsp.chmod(next, 0o755);
  await fsp.rename(next, t.appimage);
  // Start it once this copy has quit: only one copy may run at a time.
  spawn('/bin/sh', ['-c', 'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; exec "$2"', 'sh', String(process.pid), t.appimage], { detached: true, stdio: 'ignore' }).unref();
  app.quit();
}

/*
 * Download, check and install info's version. onProgress(fraction) while downloading.
 * Resolves { manual: reason } when it can't update in place; otherwise the app quits.
 */
async function install({ app, net, info, onProgress }) {
  const t = target(app);
  if (t.manual) return { manual: t.manual };
  const f = fileFor(info);
  if (!f) return { manual: 'There’s no download for this computer in the update file.' };
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'myelin-update-'));
  const file = path.join(work, path.basename(new URL(f.url).pathname));
  await download(net, f, file, onProgress);
  if (process.platform === 'darwin') return installMac(t, file, work, app);
  if (process.platform === 'win32') return installWin(file, app);
  return installLinux(t, file, app);
}

module.exports = { install, platformKey, fileFor, download };
