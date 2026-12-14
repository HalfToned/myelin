#!/usr/bin/env node
'use strict';
/*
 * How many tokens Myelin saves an AI assistant, measured on a real notes folder.
 *
 *   node tools/benchmark.js <notes folder> [--questions 40] [--seed 7] [--budget 2000] [--out report.md]
 *
 * Questions are drawn at random (seeded, so a run can be repeated), not picked by hand:
 *   - topic questions: a note's title, as if asking "what do my notes say about X"
 *   - detail questions: the rarest words of a random paragraph inside a note, as if asking
 *     for one specific fact
 *
 * Without Myelin, the assistant does what Claude Code and Codex do on their own: search the
 * folder for the words (a list of matching files), then open the three best files whole
 * (each capped at 25,000 tokens, like their file readers).
 * With Myelin, it makes one find_context call. If the note it needed was not in the answer
 * but was in the answer's list of other matches, it makes one follow-up read of that section.
 *
 * Both are counted the same way (about 4 characters a token), and both are checked for
 * whether the note the question came from was actually reached. Only totals are printed,
 * so a report never shows the folder's contents.
 */
const path = require('path');
const fs = require('fs');
const { Vault } = require('../src/vault');
const ctx = require('../src/context');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const root = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
if (!root) { console.error('Usage: node tools/benchmark.js <notes folder> [--questions 40] [--seed 7] [--budget 2000] [--out report.md]'); process.exit(1); }
const N = Number(opt('questions', 40)), SEED = Number(opt('seed', 7)), BUDGET = Number(opt('budget', 2000)), OUT = opt('out', null);

const tok = ctx.tokens;
const READ_CAP = 25000;
function rng(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

(async () => {
  const v = await new Vault(root, { keepText: true }).load();
  const notes = [...v.notes.values()].filter((n) => n.text && tok(n.text) >= 150);
  if (notes.length < 10) { console.error('This folder has too few notes with text to measure.'); process.exit(1); }
  const lower = new Map(notes.map((n) => [n.path, n.text.toLowerCase()]));
  const df = new Map();
  for (const n of notes) for (const t of new Set(ctx.terms(n.text))) df.set(t, (df.get(t) || 0) + 1);
  const rand = rng(SEED);
  const pickNote = () => notes[Math.floor(rand() * notes.length)];

  // Build the questions.
  const qs = [];
  let guard = 0;
  while (qs.length < N && guard++ < N * 50) {
    const n = pickNote();
    if (qs.length % 2 === 0) {
      const words = ctx.terms(n.name.replace(/[-_]/g, ' ')).filter((t) => !/^\d+$/.test(t));
      if (words.length) qs.push({ kind: 'topic', q: words.join(' '), target: n.path });
    } else {
      const paras = n.text.split(/\n{2,}/).filter((p) => !/^\s*(#|---|```)/.test(p) && ctx.terms(p).length >= 8);
      if (!paras.length) continue;
      const para = paras[Math.floor(rand() * paras.length)];
      const words = [...new Set(ctx.terms(para))].filter((t) => t.length > 3 && !/^\d+$/.test(t)).sort((a, b) => (df.get(a) || 0) - (df.get(b) || 0)).slice(0, 4);
      if (words.length >= 3) qs.push({ kind: 'detail', q: words.join(' '), target: n.path, para });
    }
  }

  const rows = [];
  for (const { kind, q, target, para } of qs) {
    const ts = ctx.terms(q);
    // Without Myelin: list the files that mention any of the words, then open the best three whole.
    const scored = [];
    for (const n of notes) {
      const low = lower.get(n.path), name = n.name.toLowerCase();
      let hits = 0, count = 0;
      for (const t of ts) { if (low.includes(t) || name.includes(t)) hits++; let i = low.indexOf(t); while (i >= 0 && count < 500) { count++; i = low.indexOf(t, i + t.length); } }
      if (hits) scored.push({ n, s: hits * 1000 + (ts.some((t) => name.includes(t)) ? 500 : 0) + Math.min(count, 499) });
    }
    scored.sort((a, b) => b.s - a.s);
    const listing = scored.slice(0, 250).map((x) => path.join(root, x.n.path)).join('\n');
    const opened = scored.slice(0, 3).map((x) => x.n);
    const without = tok(listing) + opened.reduce((a, n) => a + Math.min(READ_CAP, tok(n.text)), 0);
    const withoutHit = opened.some((n) => n.path === target);

    // With Myelin: one find_context call, and one follow-up section read if needed.
    const r = await ctx.findContext(v, q, { budget: BUDGET });
    let withM = tok(r.text);
    const inSec = (x) => x.path === target && (kind === 'topic' || x.text.includes(para.slice(0, 80)));
    let hit = r.sent.some(inSec), followed = false;
    if (!hit) {
      const m = r.more.slice(0, 8).find((x) => x.path === target); // the assistant only sees the first 8
      if (m) {
        const sec = ctx.sections(target, v.notes.get(target).text)[m.n - 1];
        withM += sec.tokens + 60; followed = true;
        hit = inSec({ path: target, text: sec.text });
      }
    }
    rows.push({ kind, without, withM, withoutHit, hit, followed });
  }

  // Summaries.
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
  const pct = (x) => Math.round(x * 100) + '%';
  const part = (label, rs) => {
    const saved = rs.map((r) => 1 - r.withM / r.without);
    return {
      label, n: rs.length,
      without: sum(rs, (r) => r.without), withM: sum(rs, (r) => r.withM),
      total: 1 - sum(rs, (r) => r.withM) / sum(rs, (r) => r.without),
      median: median(saved), worst: Math.min(...saved), best: Math.max(...saved),
      hitWithout: rs.filter((r) => r.withoutHit).length / rs.length,
      hitWith: rs.filter((r) => r.hit).length / rs.length,
      followUps: rs.filter((r) => r.followed).length,
    };
  };
  const parts = [part('All questions', rows), part('Topic questions', rows.filter((r) => r.kind === 'topic')), part('Detail questions', rows.filter((r) => r.kind === 'detail'))];
  const allTok = sum(notes, (n) => tok(n.text));
  const fmtN = (x) => Math.round(x).toLocaleString('en-US');
  let md = '# Myelin token savings\n\n';
  md += 'Measured ' + new Date().toISOString().slice(0, 10) + ' on a real notes folder: ' + fmtN(v.notes.size) + ' notes, about ' + fmtN(allTok) + ' tokens of text. ';
  md += qs.length + ' questions drawn at random (seed ' + SEED + '), half by topic and half asking for a detail inside a note. Myelin budget: ' + fmtN(BUDGET) + ' tokens per call.\n\n';
  md += '| | Questions | Tokens without Myelin | Tokens with Myelin | Fewer tokens (total) | Fewer tokens (median question) | Range | Found the right note without / with Myelin |\n|---|---|---|---|---|---|---|---|\n';
  for (const p of parts) md += '| ' + p.label + ' | ' + p.n + ' | ' + fmtN(p.without) + ' | ' + fmtN(p.withM) + ' | **' + pct(p.total) + '** | ' + pct(p.median) + ' | ' + pct(p.worst) + ' to ' + pct(p.best) + ' | ' + pct(p.hitWithout) + ' / ' + pct(p.hitWith) + ' |\n';
  md += '\nFollow-up section reads were needed for ' + parts[0].followUps + ' of ' + parts[0].n + ' questions (counted in the Myelin totals).\n\n';
  md += '**Without Myelin** means: search the folder for the words, get the list of matching files, then open the three best files whole (each capped at 25,000 tokens), which is how Claude Code and Codex work through a folder on their own. ';
  md += '**With Myelin** means one `find_context` call, plus one section read when the needed note was listed but not sent. Tokens are estimated at four characters each, the same way for both. ';
  md += 'A question counts as found when the note it was drawn from (for detail questions, the exact paragraph) reached the assistant.\n';
  if (OUT) { fs.writeFileSync(OUT, md); console.log('Wrote ' + OUT); }
  console.log(md);
})();
