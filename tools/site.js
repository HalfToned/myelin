#!/usr/bin/env node
'use strict';
/*
 * Builds the website into website/: the home page, the guide, privacy policy, licence agreement and
 * credits (from the Markdown files, so they always match the app), the update file latest.json, and
 * the brain shape for the home page.   npm run site
 * Upload the whole website/ folder to any static host. Downloads are linked from brand.json's
 * downloadBase; put the files from dist/ there (see RELEASING.md).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'website');
const brand = require('../brand.json');
const pkg = require('../package.json');
const V = pkg.version, NAME = brand.name, DEV = brand.developer || NAME;
const SITE = (brand.website || '').replace(/\/$/, '');
const DL = brand.downloadBase || SITE + '/downloads/';
const FILES = { mac: `${NAME}-${V}.dmg`, win: `${NAME}-${V}-Setup.exe`, linux: `${NAME}-${V}-x86_64.AppImage`, linuxArm: `${NAME}-${V}-arm64.AppImage` };
const BUY = brand.storeUrl || SITE + '/buy';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ---------- a small Markdown reader: enough for our own documents */
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s)<]+)/g, '$1<a href="$2">$2</a>')
    .replace(/(^|[\s(])([\w.+-]+@[\w-]+\.[\w.]+\w)/g, '$1<a href="mailto:$2">$2</a>');
}
function markdown(src) {
  const lines = src.replace(/\r/g, '').split('\n'), out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith('```')) { const b = []; i++; while (i < lines.length && !lines[i].startsWith('```')) b.push(lines[i++]); i++; out.push('<pre><code>' + esc(b.join('\n')) + '</code></pre>'); continue; }
    const hm = l.match(/^(#{1,3}) (.*)/);
    if (hm) { out.push(`<h${hm[1].length}>${inline(hm[2])}</h${hm[1].length}>`); i++; continue; }
    if (l.startsWith('|')) {
      const rows = []; while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
      out.push('<table><thead><tr>' + cells(rows[0]).map((c) => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>' +
        rows.slice(2).map((r) => '<tr>' + cells(r).map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table>');
      continue;
    }
    if (l.startsWith('>')) { const b = []; while (i < lines.length && lines[i].startsWith('>')) b.push(lines[i++].replace(/^> ?/, '')); out.push('<blockquote>' + markdown(b.join('\n')) + '</blockquote>'); continue; }
    if (/^(- |\d+\. )/.test(l)) {
      const ordered = /^\d/.test(l), items = [];
      while (i < lines.length && /^(- |\d+\. |  )/.test(lines[i])) {
        if (/^(- |\d+\. )/.test(lines[i])) items.push(lines[i].replace(/^(- |\d+\. )/, '')); else items[items.length - 1] += ' ' + lines[i].trim();
        i++;
      }
      const t = ordered ? 'ol' : 'ul';
      out.push(`<${t}>` + items.map((x) => '<li>' + inline(x) + '</li>').join('') + `</${t}>`);
      continue;
    }
    const p = []; while (i < lines.length && lines[i].trim() && !/^(#|```|\||>|- |\d+\. )/.test(lines[i])) p.push(lines[i++]);
    out.push('<p>' + inline(p.join(' ')) + '</p>');
  }
  return out.join('\n');
}

/* ---------- page frame */
const head = (title, desc, extra = '') => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}/img/brain.jpg"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#000000">
<link rel="icon" href="/img/favicon.png"><link rel="apple-touch-icon" href="/img/icon-180.png">
<link rel="stylesheet" href="/site.css">${extra}
</head><body>`;
const footer = `<footer><div class="wrap">
<nav><a href="/guide/">Guide</a><a href="/privacy/">Privacy</a><a href="/terms/">Licence</a><a href="/credits/">Credits</a><a href="${esc(brand.support)}">Discord</a></nav>
<div>© 2026 ${esc(DEV)}. Brain shape from Z-Anatomy, CC BY-SA 4.0.</div>
</div></footer>`;
const docPage = (title, md, desc) => head(title + ' — ' + NAME, desc) + `<div class="top"><a href="/">${esc(NAME)}</a></div><main class="doc">${markdown(md)}</main>${footer}</body></html>`;

/* ---------- marks for the assistants. Claude's spark follows Anthropic's mark; the others are plain
   placeholders, not their makers' logos. Swap in official files from each press kit if you like. */
function spark() {
  const rays = [[0, 1], [31, 0.78], [58, 0.95], [92, 0.7], [118, 1], [149, 0.82], [181, 0.97], [208, 0.74], [238, 1], [268, 0.8], [299, 0.96], [329, 0.72]];
  return `<svg viewBox="-20 -20 40 40" aria-label="Claude"><g stroke="#D97757" stroke-width="3.4" stroke-linecap="round">` +
    rays.map(([a, r]) => { const t = (a * Math.PI) / 180, R = 17 * r; return `<line x1="${(Math.cos(t) * 2).toFixed(2)}" y1="${(Math.sin(t) * 2).toFixed(2)}" x2="${(Math.cos(t) * R).toFixed(2)}" y2="${(Math.sin(t) * R).toFixed(2)}"/>`; }).join('') + '</g></svg>';
}
const term = `<svg viewBox="0 0 34 34" aria-hidden="true"><rect x="1" y="1" width="32" height="32" rx="9" fill="none" stroke="currentColor" stroke-opacity="0.5"/><path d="M10 12l5 5-5 5M18 22h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ring = `<svg viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="15.5" fill="none" stroke="currentColor" stroke-opacity="0.4" stroke-dasharray="3 4"/></svg>`;
const apple = `<svg viewBox="0 0 17 20" fill="currentColor" aria-hidden="true"><path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.8-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.6-1-2.6-4.1zM11.6 3c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z"/></svg>`;

/* ---------- the home page */
const B = require('./benchmark-results.json');
const top = Math.max(...B.folders.map((f) => f.saved));
const best = B.folders.find((f) => f.saved === top);
const shot = (img, w, h, title, text, cls = '') => `<figure class="shot ${cls}"><img src="/img/${img}.jpg" width="${w}" height="${h}" loading="lazy" alt="${esc(NAME + ': ' + title)}">
<figcaption><h3>${title}</h3><p>${text}</p></figcaption></figure>`;
const home = head(NAME + ' — fewer tokens for Claude and Codex', `${NAME} cuts the tokens Claude and Codex spend on your notes by up to ${top}%, and shows your notes as a living brain.`,
  '<link rel="preload" href="/fonts/bodoni-moda-black.woff2" as="font" type="font/woff2" crossorigin>') + `
<header class="hero">
  <div class="nav"><b>${esc(DEV)}</b><div class="links"><a href="#tokens">Tokens</a><a href="#pictures">Pictures</a><a href="#download">Download</a><a href="/guide/">Guide</a></div></div>
  <h1>${esc(NAME)}</h1>
  <canvas id="brain" data-src="/brain.bin" data-y="-0.05" aria-hidden="true"></canvas>
  <div class="cta">
    <a class="btn" href="${DL}${FILES.mac}">${apple}Download v${V} for Mac</a>
    <div class="small">Free for ${brand.trialDays} days · <a href="#download">Windows and Linux</a></div>
  </div>
</header>

<section id="tokens"><div class="wrap">
  <div class="eyebrow">For Claude and Codex</div>
  <div class="big">${top}<small>%</small></div>
  <h2 style="margin-top:18px">fewer tokens on your notes.</h2>
  <p class="lead">When Claude or Codex need something from your notes, ${esc(NAME)} hands them only the sections that matter instead of whole files.</p>
  <p class="note">Up to ${top}% fewer tokens, measured on ${best.questions} questions over a ${best.notes.toLocaleString('en')}-note folder. Savings depend on your notes. <a href="/benchmark/">How we measured</a></p>
</div></section>

<section id="ai"><div class="wrap">
  <div class="eyebrow">Works with</div>
  <h2>Made for the assistants<br>you already use.</h2>
  <div class="ais">
    <div class="ai">${spark()}<h3>Claude</h3><p>Claude Desktop and Claude Code. One click in ${esc(NAME)} connects them.</p></div>
    <div class="ai">${term}<h3>Codex</h3><p>The Codex app and the <code>codex</code> command line. One click connects both.</p></div>
    <div class="ai soon">${ring}<h3>Grok <span class="tag">Coming soon</span></h3><p>Support is planned.</p></div>
  </div>
</div></section>

<section id="pictures"><div class="wrap">
  <div class="eyebrow">Your notes, as a nervous system</div>
  <h2>Every point is a note.</h2>
  <p class="lead">Folders become regions, links become fibres, and you can watch Claude and Codex light up the notes they read.</p>
  <div class="shots">
    ${shot('brain', 2400, 1350, 'The brain', 'Every note is a point of light. Click one to read it.', 'wide')}
    <div class="pair">
      ${shot('cord', 1200, 1500, 'The spinal cord', 'Your notes laid out down the cord, oldest at the top.')}
      ${shot('clusters', 1200, 1500, 'Clusters', 'Each folder as its own cluster.')}
    </div>
  </div>
  <p class="note shots-note">Shown in the Black &amp; white theme with a demo brain. Pick your own colours in Customize.</p>
</div></section>

<section id="private"><div class="wrap private">
  <div><div class="eyebrow">Private by design</div><h2>Your notes stay<br>on your computer.</h2></div>
  <ul><li>No account, no analytics, no tracking.</li><li>${esc(NAME)} never deletes, rewrites or uploads your notes. Your AI can only add to them.</li><li>Licence keys are checked on your computer.</li><li>The only thing it sends is a daily check for updates.</li></ul>
</div></section>

<section id="download"><div class="wrap">
  <div class="eyebrow">Download</div>
  <h2>Best on Mac.</h2>
  <p class="lead">${esc(NAME)} is built and tested on the Mac, and that’s where it runs best. Windows and Linux versions are available too.</p>
  <div class="dl">
    <div class="mac"><h3>Mac <span class="tag">Recommended</span></h3><p>macOS 12 or later. One download for Apple silicon and Intel.</p><p class="first-open">First time you open it: <b>System Settings → Privacy &amp; Security → Open Anyway</b>. <a href="/guide/">Why?</a></p><div class="links"><a class="btn" href="${DL}${FILES.mac}">${apple}Download v${V} for Mac</a></div></div>
    <div><h3>Windows</h3><p>Windows 10 and 11, 64-bit. Less tested than the Mac version.</p><p class="first-open">If Windows says it protected your PC: <b>More info → Run anyway</b>.</p><div class="links"><a class="btn ghost" href="${DL}${FILES.win}">Download .exe</a></div></div>
    <div><h3>Linux</h3><p>AppImage, no install. Less tested than the Mac version.</p><div class="links"><a class="btn ghost" href="${DL}${FILES.linux}">x86-64</a><a class="btn ghost" href="${DL}${FILES.linuxArm}">ARM64</a></div></div>
  </div>
  <div class="price"><b>${esc(brand.price || '')}</b><span>once, for every 1.x version. Free for ${brand.trialDays} days first. <a href="${BUY}">Buy a licence</a></span></div>
  <p class="note">Version ${V} · <a href="/guide/">Getting started</a> · <a href="/SHA256SUMS.txt">Checksums</a></p>
</div></section>

<section id="source"><div class="wrap">
  <div class="eyebrow">Source</div>
  <h2>On GitHub${brand.github ? '.' : ', soon.'}</h2>
  <p class="lead">${brand.github ? `<a href="${brand.github}">${esc(brand.github.replace(/^https?:\/\//, ''))}</a>` : 'The code will be published on GitHub. Check back here for the link.'}</p>
</div></section>
${footer}
<script src="/hero.js" defer></script>
</body></html>`;

/* ---------- write it all */
fs.rmSync(OUT, { recursive: true, force: true });
const put = (rel, data) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
put('index.html', home);
const doc = (dir, file, title, desc) => put(dir + '/index.html', docPage(title, fs.readFileSync(path.join(ROOT, file), 'utf8'), desc));
doc('guide', 'GUIDE.md', 'Getting started', 'Install ' + NAME + ', choose your notes and connect Claude and Codex.');
doc('privacy', 'PRIVACY.md', 'Privacy Policy', NAME + ' keeps your notes on your computer.');
doc('terms', 'EULA.md', 'Licence Agreement', 'The licence agreement for ' + NAME + '.');
doc('credits', 'THIRD_PARTY_NOTICES.md', 'Credits', 'Open-source software and data in ' + NAME + '.');
// The public benchmark page leaves out the notes on wording ads and on rerunning the test.
const bench = fs.readFileSync(path.join(ROOT, 'BENCHMARK.md'), 'utf8').replace(/\n## What you can say[\s\S]*$/, '\n').replace('Your work folder (above)', 'The folder above');
put('benchmark/index.html', docPage('Benchmark', bench, 'How ' + NAME + "'s token savings were measured."));
put('buy/index.html', docPage('Buy', `# Buy ${NAME}\n\n**${brand.price}, once.** One licence for you, on every computer you use, for every 1.x version.\n\n` +
  (brand.storeUrl ? `[Buy for ${brand.price}](${brand.storeUrl})` : `Checkout opens soon. Until then, ask on [our Discord](${brand.support}) and we'll sort you out.`) +
  `\n\nCheckout is run by Stripe. It and your bank statement show **Finched**, the business that takes payments for ${NAME}.\n\nRight after you pay, your licence key appears on the next page. Paste it into ${NAME} → Your AI → Licence.\n\nNot sure yet? ${NAME} is free for ${brand.trialDays} days.`, 'Buy a licence for ' + NAME + '.'));
put('thanks/index.html', head('Thank you — ' + NAME, 'Your licence key.', '<meta name="robots" content="noindex">') + `<div class="top"><a href="/">${esc(NAME)}</a></div>
<main class="doc">
  <h1>Thank you.</h1>
  <p id="wait">Getting your licence key…</p>
  <div id="ok" hidden>
    <p>Your licence key, for <strong id="who"></strong>:</p>
    <pre class="licence"><code id="key"></code></pre>
    <p><button class="btn" id="copy" type="button">Copy key</button></p>
    <h2>Turn it on</h2>
    <ol><li>Open ${esc(NAME)} and click the plug icon at the top right (Your AI).</li><li>Paste the key under <strong>Licence</strong> and choose <strong>Activate</strong>.</li></ol>
    <p>Keep this page or the key somewhere safe: you can open this link again to see it. Stripe has emailed you a receipt.</p>
    <p>Haven’t installed ${esc(NAME)} yet? <a href="/#download">Download it</a>, then see the <a href="/guide/">guide</a>.</p>
  </div>
  <div id="err" hidden><p id="errmsg"></p><p>If you’ve paid and this doesn’t clear up, ask on <a href="${esc(brand.support)}">our Discord</a> with your receipt and we’ll send your key.</p></div>
</main>${footer}<script src="/thanks.js"></script></body></html>`);
put('_headers', '/thanks/*\n  X-Robots-Tag: noindex\n  Referrer-Policy: no-referrer\n/api/*\n  X-Robots-Tag: noindex\n');
put('robots.txt', 'User-agent: *\nAllow: /\n');
put('404.html', docPage('Not found', '# Not here\n\nThat page doesn\'t exist. [Go home](/)', ''));
for (const f of ['site.css', 'hero.js', 'thanks.js']) fs.copyFileSync(path.join(ROOT, 'site-src', f), path.join(OUT, f));
fs.cpSync(path.join(ROOT, 'site-src', 'img'), path.join(OUT, 'img'), { recursive: true });
fs.cpSync(path.join(ROOT, 'site-src', 'fonts'), path.join(OUT, 'fonts'), { recursive: true });

// The brain for the home page: the anatomy's brain surface, centred, as 16-bit points.
global.window = {};
require('../renderer/anatomy.js');
const A = window.NM.ANATOMY;
const raw = Buffer.from(A.brain, 'base64'), v = new Int16Array(raw.buffer, raw.byteOffset, raw.length >> 1);
const pts = [];
for (let i = 0; i + 2 < v.length; i += 3) pts.push([v[i] * A.q, v[i + 1] * A.q, v[i + 2] * A.q]);
const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
for (const p of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
const c = lo.map((x, k) => (x + hi[k]) / 2), s = 2 / (hi[2] - lo[2]);
const out = new Int16Array(pts.length * 3);
pts.forEach((p, i) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.round(((p[k] - c[k]) * s / 1.25) * 32767); });
put('brain.bin', Buffer.from(out.buffer));

// Checksums for whatever is in dist/, so people can check their download.
const dist = path.join(ROOT, 'dist');
const files = fs.existsSync(dist) ? Object.values(FILES).filter((f) => fs.existsSync(path.join(dist, f))) : [];
const sums = Object.fromEntries(files.map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(dist, f))).digest('hex')]));
put('SHA256SUMS.txt', files.map((f) => sums[f] + '  ' + f).join('\n') + '\n');
// The update file the app checks. files: what the in-app updater downloads on each platform.
const KEYS = { mac: 'mac', win: 'win', linux: 'linux-x64', linuxArm: 'linux-arm64' };
const upd = {};
for (const [k, f] of Object.entries(FILES)) if (sums[f]) upd[KEYS[k]] = { url: DL + f, sha256: sums[f], size: fs.statSync(path.join(dist, f)).size };
if (files.length && files.length < 4) console.warn('latest.json: only ' + files.length + ' of 4 downloads are in dist/, so the others can’t update in the app.');
put('latest.json', JSON.stringify({ version: V, url: SITE + '/#download', notes: (brand.releaseNotes || '').trim(), files: upd }, null, 2) + '\n');
// The GitHub README's download buttons and platform table, for this version (between its markers).
const README = path.join(ROOT, 'README.md');
if (fs.existsSync(README)) {
  const badge = (text, bg, fg, logo) => `https://img.shields.io/badge/${encodeURIComponent(text.replace(/-/g, '--').replace(/ /g, '_'))}-${bg}?style=for-the-badge${logo ? `&logo=${logo}&logoColor=${fg}` : ''}`;
  const btn = (href, text, logo) => `<a href="${href}"><picture><source media="(prefers-color-scheme: dark)" srcset="${badge(text, 'ffffff', '000000', logo)}"><img alt="${esc(text)}" src="${badge(text, '000000', 'ffffff', logo)}"></picture></a>`;
  const dlBlock = `<p align="center">\n${btn(DL + FILES.mac, `Download v${V} for Mac`, 'apple')}\n</p>\n<p align="center"><sub>Free for ${brand.trialDays} days · <a href="${SITE}/#download">Windows and Linux</a></sub></p>`;
  const platBlock = `<table align="center">
<tr>
<td width="33%" valign="top"><b>Mac</b> <sub>Recommended</sub><br><sub>macOS 12 or later. One download for Apple silicon and Intel.<br>First time you open it: <b>System Settings → Privacy &amp; Security → Open Anyway</b>.</sub><br><br>${btn(DL + FILES.mac, `Download v${V} for Mac`, 'apple')}</td>
<td width="33%" valign="top"><b>Windows</b><br><sub>Windows 10 and 11, 64-bit. Less tested than the Mac version.<br>If Windows says it protected your PC: <b>More info → Run anyway</b>.</sub><br><br><a href="${DL + FILES.win}">Download .exe</a></td>
<td width="33%" valign="top"><b>Linux</b><br><sub>AppImage, no install. Less tested than the Mac version.</sub><br><br><a href="${DL + FILES.linux}">x86-64</a> · <a href="${DL + FILES.linuxArm}">ARM64</a></td>
</tr>
</table>

<p align="center"><b>${esc(brand.price || '')}</b> once, for every 1.x version. Free for ${brand.trialDays} days first. <a href="${BUY}">Buy a licence</a><br><sub>Version ${V} · <a href="${SITE}/guide/">Getting started</a> · <a href="${SITE}/SHA256SUMS.txt">Checksums</a></sub></p>`;
  // A function, not a '$1…$2' string: a price like $29.99 would otherwise be read as '$2' + '9.99'.
  const fill = (s, name, body) => s.replace(new RegExp(`(<!-- ${name}:start -->)[\\s\\S]*?(<!-- ${name}:end -->)`), (m, a, b) => a + '\n' + body + '\n' + b);
  const before = fs.readFileSync(README, 'utf8');
  const after = fill(fill(before, 'download', dlBlock), 'platforms', platBlock);
  if (after !== before) fs.writeFileSync(README, after);
}
console.log(`website/ built: ${fs.readdirSync(OUT).length} entries, ${pts.length.toLocaleString('en')} brain points, ${files.length} checksums.`);
