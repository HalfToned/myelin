'use strict';
// Token saving for AI assistants: notes are split into sections, so an assistant can take
// an outline first, then only the parts it needs, and skip what it already has.
const crypto = require('crypto');

// A rough token count. Claude's and Codex's tokenizers differ a little; ~4 characters a token
// is close for English prose and Markdown.
const tokens = (s) => Math.ceil((s ? s.length : 0) / 4);
const fmt = (n) => (n >= 10000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));

// Notes at or under this size are sent whole: an outline would not save anything worth having.
const SMALL = 1200;
// Sections bigger than this are cut into parts at paragraph breaks.
const PART = 1500;

const tagOf = (...parts) => crypto.createHash('sha1').update(parts.join('\0')).digest('hex').slice(0, 7);

// Split a note into sections by its headings (not those inside code blocks). The text before
// the first heading is its own section; front matter is too.
function sections(rel, text) {
  const lines = text.split('\n');
  const out = [];
  let fence = false, cur = null;
  const crumbs = [];
  const start = (heading, level, title) => {
    cur = { heading, level, title, lines: [] };
    out.push(cur);
  };
  let i = 0;
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) { start('Properties', 0, 'Properties'); cur.lines = lines.slice(0, end + 1); i = end + 1; }
  }
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    const m = !fence && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
    if (m) {
      const level = m[1].length, title = m[2].trim();
      crumbs.length = level - 1;
      crumbs[level - 1] = title;
      start(crumbs.filter(Boolean).join(' › '), level, title);
      cur.lines.push(l);
      continue;
    }
    if (!cur) start('Start', 0, 'Start');
    cur.lines.push(l);
  }
  // Cut big sections into parts so a note with no headings still comes in pieces.
  const done = [];
  for (const s of out) {
    const body = s.lines.join('\n').replace(/\s+$/, '');
    if (!body.trim()) continue;
    if (tokens(body) <= PART * 1.3) { done.push({ heading: s.heading, level: s.level, text: body }); continue; }
    const paras = body.split(/\n{2,}/);
    let acc = [], part = 1;
    const flush = () => {
      if (!acc.length) return;
      done.push({ heading: s.heading + (part > 1 || paras.length > 1 ? ' (part ' + part + ')' : ''), level: s.level, text: acc.join('\n\n') });
      acc = []; part++;
    };
    for (const p of paras) {
      if (acc.length && tokens(acc.join('\n\n') + p) > PART) flush();
      if (tokens(p) > PART * 1.3) { // one huge paragraph: cut it by characters
        flush();
        for (let k = 0; k < p.length; k += PART * 4) { acc.push(p.slice(k, k + PART * 4)); flush(); }
      } else acc.push(p);
    }
    flush();
  }
  return done.map((s, k) => Object.assign(s, { n: k + 1, tokens: tokens(s.text), tag: tagOf(rel, s.heading, s.text) }));
}

const noteTag = (rel, text) => tagOf(rel, text);

function outline(rel, text) {
  const secs = sections(rel, text);
  return secs.map((s) => {
    const first = s.text.split('\n').find((l, k) => (k > 0 || s.level === 0) && l.trim() && !/^#{1,6}\s/.test(l)) || '';
    const peek = first.replace(/\s+/g, ' ').trim().slice(0, 90);
    return '§' + s.n + '  ' + '  '.repeat(Math.max(0, s.level - 1)) + s.heading + '  (~' + fmt(s.tokens) + ' tokens)' + (peek ? '\n     ' + peek + (first.length > 90 ? '…' : '') : '');
  }).join('\n');
}

// Pick sections by number (3, "§3", "3-5"), by heading text, or by words they contain.
function pick(secs, want) {
  const list = Array.isArray(want) ? want : String(want).split(/\s*,\s*/);
  const picked = new Set();
  for (const w of list) {
    const s = String(w).trim();
    const range = /^§?(\d+)\s*(?:-|–|to)\s*§?(\d+)$/.exec(s);
    const num = /^§?(\d+)$/.exec(s);
    if (range) { for (let k = +range[1]; k <= +range[2]; k++) if (secs[k - 1]) picked.add(k - 1); continue; }
    if (num) { if (secs[+num[1] - 1]) picked.add(+num[1] - 1); continue; }
    const low = s.toLowerCase();
    let hit = secs.findIndex((x) => x.heading.toLowerCase() === low);
    if (hit < 0) hit = secs.findIndex((x) => x.heading.toLowerCase().includes(low));
    if (hit >= 0) { picked.add(hit); for (let k = hit + 1; k < secs.length && /\(part \d+\)$/.test(secs[k].heading) && secs[k].heading.startsWith(secs[hit].heading.replace(/ \(part \d+\)$/, '')); k++) picked.add(k); continue; }
    secs.forEach((x, k) => { if (x.text.toLowerCase().includes(low)) picked.add(k); });
  }
  return [...picked].sort((a, b) => a - b).map((k) => secs[k]);
}

const STOP = new Set('a an and are as at be but by can do does for from has have how i if in into is it its me my not of on or so that the their them then there these they this to was we what when where which who why will with you your about'.split(' '));
const terms = (q) => [...new Set(String(q || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 1 && !STOP.has(t)))];

// Score a section for a question: words in it (with diminishing returns), more for the heading,
// and a lift when it holds most of the question's words. The note's title counts as a heading,
// so a note called "Coffee order" is found for "coffee" even if its text never says the word.
function score(sec, ts, idf, title) {
  const low = sec.text.toLowerCase(), head = ((title || '') + ' › ' + sec.heading).toLowerCase();
  let s = 0, found = 0;
  for (const t of ts) {
    let c = 0, i = low.indexOf(t);
    while (i >= 0 && c < 30) { c++; i = low.indexOf(t, i + t.length); }
    if (c || head.includes(t)) found++;
    s += (idf.get(t) || 1) * (c / (c + 1.5) + (head.includes(t) ? 1.2 : 0));
  }
  if (!found) return 0;
  s *= 0.5 + found / ts.length;
  if (sec.heading === 'Properties') s *= 0.25; // front matter is rarely what is wanted
  return s / Math.pow(Math.max(1, sec.tokens / 400), 0.25); // a little preference for focused sections
}

/*
 * The best sections across the notes for a question, within a token budget.
 * Returns the text to send and what it saved compared with reading those notes whole.
 */
async function findContext(vault, question, opts = {}) {
  const budget = Math.max(300, Math.min(12000, Number(opts.budget) || 2000));
  const have = new Set((opts.have || []).map(String));
  const ts = terms(question);
  if (!ts.length) return { text: 'Ask with a few words that describe what you need.', served: 0, whole: 0, paths: [] };
  const hits = await vault.search(ts.join(' '), 14);
  const cands = [];
  const docs = [];
  for (const h of hits) {
    const text = (await vault.text(h.path)) || '';
    const secs = sections(h.path, text);
    docs.push({ path: h.path, name: vault.notes.get(h.path).name, secs, whole: tokens(text), rank: h.score });
  }
  // How rare each word is across these sections: rare words matter more.
  const all = docs.flatMap((d) => d.secs);
  const idf = new Map(ts.map((t) => {
    const df = all.filter((s) => s.text.toLowerCase().includes(t)).length;
    return [t, Math.log(1 + (all.length + 1) / (df + 0.5))];
  }));
  const top = Math.max(1, ...docs.map((d) => d.rank));
  for (const d of docs) for (const s of d.secs) {
    const sc = score(s, ts, idf, d.name) * (0.7 + 0.3 * d.rank / top);
    if (sc > 0) cands.push({ d, s, sc });
  }
  cands.sort((a, b) => b.sc - a.sc);
  const chosen = [], skipped = [], more = [];
  let used = 0;
  const room = budget - 160; // leave room for the headings and the list of other matches
  const best = cands.length ? cands[0].sc : 0;
  for (const c of cands) {
    if (have.has(c.s.tag)) { skipped.push(c); continue; }
    if (c.sc < best * 0.2 && chosen.length) { more.push(c); continue; } // much weaker than the best match: list it, don't send it
    const cost = c.s.tokens + 25;
    if (used + cost <= room || !chosen.length && c.s.tokens <= budget * 1.5) { chosen.push(c); used += cost; }
    else more.push(c);
  }
  // "Note › Heading", without repeating the note's name when its first heading is the same.
  const label = (d, sec) => {
    const parts = sec.heading.split(' › ');
    if (parts.length && parts[0].replace(/ \(part \d+\)$/, '').toLowerCase() === d.name.toLowerCase()) parts.shift();
    return d.name + (parts.length ? ' › ' + parts.join(' › ') : '') + (/\(part \d+\)$/.test(sec.heading) && !parts.length ? ' ' + /\(part \d+\)$/.exec(sec.heading)[0] : '');
  };
  // Keep each note's sections together and in reading order.
  const order = [...new Set(chosen.map((c) => c.d))];
  const parts = [];
  for (const d of order) {
    for (const c of chosen.filter((x) => x.d === d).sort((a, b) => a.s.n - b.s.n)) {
      parts.push('## ' + label(d, c.s) + '\n(' + d.path + ', §' + c.s.n + ', v:' + c.s.tag + ')\n\n' + c.s.text);
    }
  }
  let text = parts.length
    ? 'Best matches for “' + question + '” (~' + fmt(used) + ' of ' + fmt(budget) + ' tokens):\n\n' + parts.join('\n\n---\n\n')
    : 'Nothing new matches “' + question + '”.';
  if (skipped.length) text += '\n\nAlready with you, unchanged (not sent again): ' + skipped.slice(0, 12).map((c) => c.d.name + ' §' + c.s.n).join(', ') + '.';
  if (more.length) {
    text += '\n\nAlso matched, not sent (read_note with section to get one):\n' +
      more.slice(0, 8).map((c) => '- ' + label(c.d, c.s) + '  (' + c.d.path + ', §' + c.s.n + ', ~' + fmt(c.s.tokens) + ' tokens)').join('\n');
  }
  const used_docs = [...new Set([...chosen, ...skipped].map((c) => c.d))];
  return {
    text,
    sent: chosen.map((c) => ({ path: c.d.path, n: c.s.n, text: c.s.text })),
    more: more.map((c) => ({ path: c.d.path, n: c.s.n, tokens: c.s.tokens })),
    served: tokens(text),
    whole: used_docs.reduce((a, d) => a + d.whole, 0),
    paths: used_docs.map((d) => d.path).concat(more.slice(0, 4).map((c) => c.d.path)),
  };
}

/*
 * One note: whole when small or asked for, else an outline; or just the sections asked for.
 * Anything whose version tag the assistant already has is not sent again.
 */
function readNote(rel, text, opts = {}) {
  const have = new Set((opts.have || []).map(String));
  const whole = tokens(text);
  const ntag = noteTag(rel, text);
  const secs = sections(rel, text);
  if (opts.section != null && opts.section !== '') {
    const got = pick(secs, opts.section);
    if (!got.length) return { body: 'No section matches “' + opts.section + '”. The outline:\n\n' + outline(rel, text), whole, mode: 'outline' };
    const fresh = got.filter((s) => !have.has(s.tag));
    const old = got.filter((s) => have.has(s.tag));
    let body = fresh.map((s) => '§' + s.n + ' ' + s.heading + '  (v:' + s.tag + ')\n\n' + s.text).join('\n\n---\n\n');
    if (old.length) body += (body ? '\n\n' : '') + 'Unchanged since you read them (not sent again): ' + old.map((s) => '§' + s.n).join(', ') + '.';
    return { body, whole, mode: 'sections' };
  }
  if (have.has(ntag)) return { body: 'Unchanged since you read it (v:' + ntag + '), so it was not sent again.', whole, mode: 'unchanged' };
  if (opts.full || whole <= SMALL || secs.length < 2) {
    const cut = text.length > 240000 ? text.slice(0, 240000) + '\n\n[…cut at about 60,000 tokens; ask for sections to read the rest]' : text;
    return { body: '(v:' + ntag + ')\n\n' + cut, whole, mode: 'whole' };
  }
  return {
    body: 'This note is ~' + fmt(whole) + ' tokens, so here is its outline. Ask read_note again with section (numbers like "2" or "3-5", or a heading) for the parts you need, or full: true for everything.\n\n' + outline(rel, text),
    whole, mode: 'outline',
  };
}

module.exports = { tokens, fmt, sections, outline, pick, terms, findContext, readNote, noteTag, SMALL };
