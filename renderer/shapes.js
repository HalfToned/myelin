/* Myelin: the forms a cloud can take (brain, spinal cord, clusters, and three charts:
   a timeline, bars and a wheel), and building the point cloud for a graph of notes. */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const NM = (window.NM = window.NM || {});

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const gauss = (r) => (r() + r() + r() + r() - 2) * 0.87;
  function randDir(r) {
    const u = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - u * u);
    return [s * Math.cos(a), u, s * Math.sin(a)];
  }
  const jitter = (p, r, s) => [p[0] + gauss(r) * s, p[1] + gauss(r) * s, p[2] + gauss(r) * s];
  function shuffle(arr, r) {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  }

  /* ---------------- real anatomy
     The brain, spinal cord and nerve roots are points sampled from Z-Anatomy
     (CC BY-SA 4.0, derived from BodyParts3D), packed in anatomy.js by
     tools/anatomy/pack.py. Units: y up, z to the front, the whole figure in
     y -1.3..1.3. */

  let ANAT = null;
  function anatomy() {
    if (ANAT) return ANAT;
    const A = NM.ANATOMY, q = A.q;
    const bytes = (b64) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
    const points = (b64) => {
      const u = bytes(b64), v = new Int16Array(u.buffer, 0, u.length >> 1), out = [];
      for (let i = 0; i + 2 < v.length; i += 3) out.push([v[i] * q, v[i + 1] * q, v[i + 2] * q]);
      return out;
    };
    const brain = points(A.brain), part = bytes(A.brainPart), lp = points(A.lines);
    const lines = [];
    let o = 0;
    A.lineLen.forEach((n, i) => { lines.push({ kind: A.lineKind[i], pts: lp.slice(o, o + n) }); o += n; });
    // The Brain form shows the brain alone, centred and about 2 units front to back.
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    let neckY = 1e9;
    brain.forEach((p, i) => {
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
      if (part[i] === 1) neckY = Math.min(neckY, p[1]); // the bottom of the cerebellum
    });
    const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2 + (hi[1] - lo[1]) * 0.06, (lo[2] + hi[2]) / 2];
    const s = 2.1 / (hi[2] - lo[2]);
    // The samples lie on the brain's surfaces. Fill its volume too: some points fall
    // inward toward the centre of their own lobe (each hemisphere, the cerebellum,
    // the stem), and some form short fibres just under the surface.
    const rr = mulberry32(0x6a1e);
    const SN = brain.length, cen = new Map();
    const lobe = (i) => part[i] * 2 + (brain[i][0] > 0 ? 1 : 0);
    for (let i = 0; i < SN; i++) {
      const k = lobe(i), e = cen.get(k) || [0, 0, 0, 0];
      e[0] += brain[i][0]; e[1] += brain[i][1]; e[2] += brain[i][2]; e[3]++;
      cen.set(k, e);
    }
    for (const e of cen.values()) { e[0] /= e[3]; e[1] /= e[3]; e[2] /= e[3]; }
    const toward = (p, cc, u) => [cc[0] + (p[0] - cc[0]) * u, cc[1] + (p[1] - cc[1]) * u, cc[2] + (p[2] - cc[2]) * u];
    const parts = Array.from(part);
    for (let n = 0; n < 50000; n++) {
      const i = Math.floor(rr() * SN);
      brain.push(toward(brain[i], cen.get(lobe(i)), 0.2 + 0.8 * Math.sqrt(rr())));
      parts.push(part[i]);
    }
    for (let n = 0; n < 3600; n++) {
      const i = Math.floor(rr() * SN), cc = cen.get(lobe(i)), p = toward(brain[i], cc, 0.86 + 0.14 * rr());
      const out = [p[0] - cc[0], p[1] - cc[1], p[2] - cc[2]], ol = Math.hypot(out[0], out[1], out[2]) || 1;
      let d = randDir(rr);
      const dot = (d[0] * out[0] + d[1] * out[1] + d[2] * out[2]) / ol;
      d = [d[0] - (dot * out[0]) / ol, d[1] - (dot * out[1]) / ol, d[2] - (dot * out[2]) / ol];
      const dl = Math.hypot(d[0], d[1], d[2]) || 1;
      for (let k = -3; k <= 3; k++) {
        const t = (k * 0.0042) / dl;
        brain.push([p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t]);
        parts.push(part[i]);
      }
    }
    shuffle(brain, rr);
    const alone = brain.map((p) => [(p[0] - c[0]) * s, (p[1] - c[1]) * s, (p[2] - c[2]) * s]);
    ANAT = { brain, alone, bcx: c[0], bs: s, lines, dura: points(A.dura), ganglia: points(A.ganglia), neckY };
    return ANAT;
  }

  // A polyline as a curve that sampleNerves can walk along.
  function polyCurve(pts, r, w, kind) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    return { pts, cum, len: cum[cum.length - 1], r, w, kind };
  }
  // Line kinds, as packed: cord, roots, trunk, plexus, cranial, autonomic.
  const LINE_STYLE = [[0.012, 14], [0.0035, 2.6], [0.003, 1.3], [0.003, 1.3], [0.002, 1.0], [0.002, 0.6]];

  function curveAt(c, u) {
    const L = u * c.len, cum = c.cum;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi - 1) { const m = (lo + hi) >> 1; if (cum[m] < L) lo = m; else hi = m; }
    const seg = cum[hi] - cum[lo] || 1, t = (L - cum[lo]) / seg, a = c.pts[lo], b = c.pts[hi];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function sampleNerves(C, n, r) {
    let wsum = 0;
    for (const c of C) wsum += c.len * c.w;
    const out = [];
    let carry = 0;
    for (const c of C) {
      const want = (n * c.len * c.w) / wsum + carry;
      const m = Math.floor(want);
      carry = want - m;
      for (let i = 0; i < m; i++) {
        const u = clamp((i + 0.5 + (r() - 0.5) * 0.5) / m, 0, 1);
        const p = curveAt(c, u), d = randDir(r), rad = Math.abs(gauss(r)) * c.r * (c.kind === 'nerve' && r() < 0.07 ? 7 : 1);
        out.push({ p: [p[0] + d[0] * rad, p[1] + d[1] * rad, p[2] + d[2] * rad], k: c.k0 != null ? c.k0 : -p[1] });
      }
    }
    while (out.length < n) out.push(out[Math.floor(r() * out.length)]);
    return out.slice(0, n);
  }

  // Colour order in the brain: a sweep round the left-right axis, with enough noise
  // that neighbouring groups mingle where they meet, so colours blend, not cut.
  const sweep = (p, r) => {
    const warp = 0.55 * Math.sin(p[0] * 3.1 + p[1] * 2.3 + 0.7) * Math.cos(p[2] * 2.6 - p[1] * 1.7)
      + 0.3 * Math.sin(p[1] * 5.3 + p[2] * 4.1 + p[0] * 2.2);
    return Math.atan2(p[1] - 0.05, p[2]) + warp + gauss(r) * 0.4;
  };



  /* ---------------- the point cloud */

  // Every note gets one bright point, plus dust that grows with its length.
  // Loose dust that is not a note fills the shapes so they read at any vault size.
  NM.buildCloud = function (graph, opts) {
    const spread = opts && opts.spread != null ? opts.spread : 0.5;   // haze round the cord, 0..1
    const scaffold = opts && opts.scaffold != null ? opts.scaffold : 0.5; // brightness of the points that are not notes
    const marks = !(opts && opts.marks === false); // notes as brighter, bigger points
    const split = opts && opts.split ? clamp(opts.split, 0, 1) : 0; // pull the brain's halves apart, 0..1
    const notes = graph.notes, groups = graph.groups;
    const crowd = clamp(Math.sqrt(4000 / Math.max(1, notes.length)), 0.6, 1); // smaller note points in very big folders
    const N = notes.length, G = groups.length;
    const r = mulberry32(0x51ed + N * 7 + G);

    const extra = notes.map((n) => clamp(Math.floor(Math.log2(1 + (n.size || 0) / 900)), 0, 4));
    let dust = extra.reduce((a, b) => a + b, 0);
    const target = clamp(N * 5, 90000, 160000);
    const fillA = 0.34 * Math.sqrt(26000 / target) * (0.1 + 1.3 * scaffold); // more points, each fainter, so notes stand out
    if (N + dust > target) {
      const k = Math.max(0, (target - N) / Math.max(1, dust));
      dust = 0;
      for (let i = 0; i < N; i++) { extra[i] = Math.floor(extra[i] * k); dust += extra[i]; }
    }
    const fillTotal = Math.max(0, target - N - dust);

    const members = groups.map(() => []);
    notes.forEach((n, i) => members[n.group].push(i));
    const fill = groups.map((g, gi) => Math.round(fillTotal * (N ? members[gi].length / N : 1 / G)));
    const need = groups.map((g, gi) => members[gi].length + fill[gi]);
    const needAll = need.reduce((a, b) => a + b, 0);

    // Brain form: the real brain, swept round the left-right axis, one wedge per group.
    const AN = anatomy(), BN = AN.brain.length;
    const off = Math.floor(r() * BN);
    const brain = [];
    for (let i = 0; i < needAll; i++) {
      const j = (off + i) % BN, p = AN.alone[j];
      brain.push({ p: i < BN ? p : jitter(p, r, 0.01), k: sweep(p, r) });
    }
    brain.sort((a, b) => a.k - b.k);
    // Split: each half of the brain (and cerebellum) slides out along the left-right axis.
    const SPLIT = 0.34 * split;
    const apart = (p, cx, k) => [p[0] + (p[0] >= cx ? 1 : -1) * SPLIT * k, p[1], p[2]];
    if (split) for (const d of brain) d.p = apart(d.p, 0, 1);

    // Spinal form: the brain on top in lobe-like patches; the cord, nerve roots and
    // dura below, ordered top to bottom so each group owns a band of the cord.
    const neckY = AN.neckY;
    const bodyBrainN = Math.round(needAll * 0.5), nerveN = needAll - bodyBrainN;
    const bb = [];
    for (let i = 0; i < bodyBrainN; i++) {
      const j = (off + 7919 * i) % BN, p = AN.brain[j];
      bb.push({ p: i < BN ? p : jitter(p, r, 0.006), k: sweep(AN.alone[j], r) });
    }
    bb.sort((a, b) => a.k - b.k);
    if (split) for (const d of bb) d.p = apart(d.p, AN.bcx, 1 / AN.bs);
    const curves = AN.lines.map((l) => polyCurve(l.pts, LINE_STYLE[l.kind][0], LINE_STYLE[l.kind][1], l.kind === 0 ? 'cord' : 'nerve'));
    const shellN = Math.round(nerveN * 0.22);
    const nv = sampleNerves(curves, nerveN - shellN, r);
    for (const d of nv) d.nerve = true;
    const shell = AN.dura.concat(AN.ganglia);
    for (let i = 0; i < shellN; i++) { const p = shell[Math.floor(r() * shell.length)]; nv.push({ p, k: -p[1], nerve: true }); }
    for (const d of nv) d.k += gauss(r) * 0.04; // let neighbouring bands mingle
    nv.sort((a, b) => a.k - b.k);

    // Cluster form: one soft sphere per group around the biggest, then push overlaps apart.
    const cl = groups.map((g, i) => {
      const rad = 0.1 * Math.cbrt(members[i].length + fill[i] * 0.2 + 4);
      if (i === 0) return { x: 0, y: 0, z: 0, r: rad };
      const u = 1 - (2 * (i - 0.5)) / Math.max(1, G - 1), s = Math.sqrt(Math.max(0, 1 - u * u)), a = i * 2.39996, d = 0.5 + 0.16 * Math.sqrt(i);
      return { x: Math.cos(a) * s * d, y: u * d * 0.6, z: Math.sin(a) * s * d, r: rad };
    });
    for (let it = 0; it < 80; it++) {
      for (let i = 0; i < G; i++) for (let j = i + 1; j < G; j++) {
        const A = cl[i], B = cl[j];
        let dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
        const d = Math.hypot(dx, dy, dz) || 0.001, want = A.r + B.r + 0.16;
        if (d >= want) continue;
        const push = (want - d) / 2 / d, kb = i === 0 ? 2 : 1;
        dx *= push; dy *= push; dz *= push;
        if (i > 0) { A.x -= dx; A.y -= dy; A.z -= dz; }
        B.x += dx * kb; B.y += dy * kb; B.z += dz * kb;
      }
    }
    let ext = 0;
    for (const c of cl) ext = Math.max(ext, Math.hypot(c.x, c.y, c.z) + c.r);
    const sc = 1.0 / Math.max(0.3, ext);
    for (const c of cl) { c.x *= sc; c.y *= sc; c.z *= sc; c.r *= sc; }


    // The charts: the same points laid out flat, facing the viewer, a little depth so they
    // still feel solid as the view sways. D: a timeline, one lane per folder, notes at the
    // day they were written. E: one bar per folder, as tall as the folder is big, oldest
    // notes at the bottom. F: a wheel, one arc per folder, links drawn across it.
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const when = notes.map((n) => n.born || n.mtime || 0);
    const dated = when.filter((t) => t > 0).sort((a, b) => a - b);
    let t0 = dated.length ? dated[Math.floor((dated.length - 1) * 0.01)] : Date.now() - 864e5 * 30;
    let t1 = dated.length ? dated[dated.length - 1] : Date.now();
    if (t1 - t0 < 864e5 * 2) { t0 -= 864e5; t1 += 864e5; }
    const TX = 1.3;
    const xAt = (t) => (t > 0 ? -TX + 2 * TX * clamp((t - t0) / (t1 - t0), 0, 1) : -TX - 0.06);
    const gap = Math.min(0.22, 1.75 / Math.max(1, G)), laneH = gap * 0.3;
    const laneY = (gi) => ((G - 1) / 2) * gap - gi * gap;
    // Oldest first inside each folder: the bars and the wheel fill in the order you wrote.
    const byDate = new Map();
    members.forEach((list) => list.slice().sort((a, b) => (when[a] || 0) - (when[b] || 0)).forEach((ni, k) => byDate.set(ni, (k + 0.5) / list.length)));
    const order = groups.map((g, gi) => gi).sort((a, b) => members[b].length - members[a].length);
    const col = new Map(order.map((gi, k) => [gi, k]));
    const bsx = Math.min(0.3, 2.5 / Math.max(1, G)), bw = bsx * 0.55, bBase = -0.85;
    const bMax = Math.max(1, ...members.map((m) => m.length));
    const bx = (gi) => -((G - 1) / 2) * bsx + col.get(gi) * bsx;
    const bH = (gi) => Math.max(0.025, (1.7 * members[gi].length) / bMax);
    const wGap = G > 1 ? 0.05 : 0, wAll = TAU - G * wGap;
    const arcs = [];
    let wa = Math.PI / 2;
    for (let gi = 0; gi < G; gi++) {
      const span = wAll * (needAll ? need[gi] / needAll : 1 / G);
      arcs.push([wa, wa - span]); wa -= span + wGap; // clockwise from the top
    }
    const lane = (gi, x, s) => [x, laneY(gi) + clamp(gauss(r) * laneH * s, -laneH, laneH), gauss(r) * 0.035];
    const bar = (gi, u) => [bx(gi) + (r() - 0.5) * bw, bBase + u * bH(gi), (r() - 0.5) * bw * 0.7];
    const wheel = (gi, u, rad) => { const [a0, a1] = arcs[gi], a = a0 + (a1 - a0) * u; return [Math.cos(a) * rad, Math.sin(a) * rad, gauss(r) * 0.03]; };

    // Words on the charts: dates under the timeline, counts over the bars.
    const ticks = [], axes = [];
    const yb = laneY(G - 1) - gap * 0.7;
    axes.push({ f: 3, a: [-TX, yb, 0], b: [TX, yb, 0] });
    axes.push({ f: 4, a: [-((G - 1) / 2) * bsx - bsx * 0.5, bBase, 0], b: [((G - 1) / 2) * bsx + bsx * 0.5, bBase, 0] });
    {
      const span = t1 - t0, D = new Date(t0);
      const mStep = span > 864e5 * 365 * 3 ? 12 : span > 864e5 * 365 * 1.2 ? 6 : span > 864e5 * 200 ? 3 : span > 864e5 * 60 ? 1 : 0;
      if (mStep) {
        const c = new Date(D.getFullYear(), Math.ceil((D.getMonth() + 1) / mStep) * mStep, 1);
        for (let k = 0; k < 40 && c.getTime() <= t1; k++, c.setMonth(c.getMonth() + mStep)) {
          const t = mStep === 12 ? String(c.getFullYear()) : MON[c.getMonth()] + (c.getMonth() === 0 || k === 0 ? ' ' + c.getFullYear() : '');
          ticks.push({ f: 3, p: [xAt(c.getTime()), yb, 0], t, under: true });
        }
      } else {
        const step = span > 864e5 * 21 ? 7 : span > 864e5 * 8 ? 2 : 1;
        const c = new Date(D.getFullYear(), D.getMonth(), D.getDate() + 1);
        for (let k = 0; k < 40 && c.getTime() <= t1; k++, c.setDate(c.getDate() + step)) ticks.push({ f: 3, p: [xAt(c.getTime()), yb, 0], t: c.getDate() + ' ' + MON[c.getMonth()], under: true });
      }
      if (dated.length < notes.length) ticks.push({ f: 3, p: [-TX - 0.06, yb, 0], t: 'No date', under: true });
    }
    groups.forEach((g, gi) => ticks.push({ f: 4, p: [bx(gi), bBase + bH(gi) + 0.05, 0], t: String(members[gi].length) }));

    // Write the buffers. Each point has six positions (one per form) and a meta
    // vector: size, brightness, group, seed.
    const total = N + dust + fill.reduce((a, b) => a + b, 0);
    const A = new Float32Array(total * 3), B = new Float32Array(total * 3), Cc = new Float32Array(total * 3), M = new Float32Array(total * 4);
    const D = new Float32Array(total * 3), E = new Float32Array(total * 3), F = new Float32Array(total * 3);
    // Which note each point belongs to; the form's own points get -1 - t instead, where t
    // (0..1) is how far their group must have grown before they fill in.
    const note = new Float32Array(total);
    const fillAt = (k) => { const x = Math.sin(k * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
    const primary = new Int32Array(N);
    const anchors = [];
    const hubCut = notes.map((n) => n.deg).sort((a, b) => b - a)[Math.max(0, Math.floor(N * 0.015))] || 1e9;
    let w = 0, bi = 0, bbi = 0, nvi = 0;
    const put = (arr, i, p) => { arr[i * 3] = p[0]; arr[i * 3 + 1] = p[1]; arr[i * 3 + 2] = p[2]; };

    groups.forEach((g, gi) => {
      const brainSlice = shuffle(brain.slice(bi, bi + need[gi]), r); bi += need[gi];
      const nb = Math.round(need[gi] * (bodyBrainN / needAll));
      const bodySlice = shuffle(bb.slice(bbi, bbi + nb).concat(nv.slice(nvi, nvi + (need[gi] - nb))), r);
      bbi += nb; nvi += need[gi] - nb;
      while (bodySlice.length < need[gi]) bodySlice.push(bodySlice[bodySlice.length - 1] || { p: [0, 0, 0] });
      const C = cl[gi];
      const ranked = members[gi].slice().sort((a, b) => notes[b].deg - notes[a].deg);
      const rank = new Map(ranked.map((n, i) => [n, i]));
      const m = members[gi].length;
      let ax = [0, 0, 0], ay = [0, 0, 0];

      members[gi].forEach((ni, k) => {
        const n = notes[ni];
        put(A, w, brainSlice[k].p);
        put(B, w, bodySlice[k].p);
        const u = (rank.get(ni) + 0.5) / m, d = C.r * (0.14 + 0.86 * Math.pow(u, 0.5)) * (0.85 + 0.3 * r()), dir = randDir(r);
        put(Cc, w, [C.x + dir[0] * d, C.y + dir[1] * d * 0.75, C.z + dir[2] * d]);
        put(D, w, lane(gi, xAt(when[ni]), 0.55));
        put(E, w, bar(gi, byDate.get(ni)));
        put(F, w, wheel(gi, byDate.get(ni), 0.86 + 0.13 * r()));
        const hub = n.deg >= hubCut && n.deg > 2;
        if (marks) {
          M[w * 4] = (hub ? 4.4 + Math.min(3, Math.sqrt(n.deg) * 0.3) : 2.6 + Math.min(1.6, Math.sqrt(n.deg) * 0.35)) * crowd;
          M[w * 4 + 1] = hub ? 1.15 : 1.0;
        } else { M[w * 4] = 1.3; M[w * 4 + 1] = 0.55; } // notes shown as part of the form
        M[w * 4 + 2] = gi;
        M[w * 4 + 3] = r();
        primary[ni] = w;
        note[w] = ni;
        for (let q = 0; q < 3; q++) { ax[q] += brainSlice[k].p[q]; ay[q] += bodySlice[k].p[q]; }
        w++;
      });
      for (const ni of members[gi]) {
        const p = primary[ni];
        for (let e = 0; e < extra[ni]; e++) {
          const j = 0.01 + r() * 0.03, d = randDir(r);
          for (const arr of [A, B, Cc, D, E, F]) {
            arr[w * 3] = arr[p * 3] + d[0] * j; arr[w * 3 + 1] = arr[p * 3 + 1] + d[1] * j; arr[w * 3 + 2] = arr[p * 3 + 2] + d[2] * j;
          }
          M[w * 4] = 1.5; M[w * 4 + 1] = 0.42; M[w * 4 + 2] = gi; M[w * 4 + 3] = r();
          note[w] = ni;
          w++;
        }
      }
      for (let k = m; k < need[gi]; k++) {
        put(A, w, brainSlice[k].p);
        const bp = bodySlice[k];
        let haze = false;
        if (bp.nerve && r() < spread * 0.45) {
          // The spread: a haze of points round the cord, widening as it goes down.
          const t = clamp((neckY - bp.p[1]) / (neckY + 1.3), 0, 1), a = r() * TAU;
          const rad = (0.03 + spread * 0.5 * Math.pow(t, 0.8)) * Math.abs(gauss(r));
          put(B, w, [bp.p[0] + Math.cos(a) * rad, bp.p[1] - rad * 0.25 * r(), bp.p[2] + Math.sin(a) * rad]);
          haze = true;
        } else put(B, w, bp.p);
        const d = Math.min(1.4, Math.abs(gauss(r)) * 0.7) * C.r, dir = randDir(r);
        put(Cc, w, [C.x + dir[0] * d, C.y + dir[1] * d * 0.75, C.z + dir[2] * d]);
        // In the timeline most of a folder's own points follow its notes, so a busy month
        // reads as a thicker, brighter stretch of the lane; the rest draw the lane itself.
        const own = m && r() < 0.7 ? members[gi][Math.floor(r() * m)] : -1;
        put(D, w, own >= 0 && when[own] > 0 ? lane(gi, xAt(when[own]) + gauss(r) * 0.012, 0.8) : lane(gi, -TX + r() * 2 * TX, 0.3));
        put(E, w, bar(gi, r()));
        put(F, w, wheel(gi, r(), 0.925 + gauss(r) * 0.028));
        // A few become large, faint, soft glows: the haze that gives the form a body.
        const soft = r() < 0.06;
        M[w * 4] = soft ? 5.5 + r() * 3 : 1.2;
        M[w * 4 + 1] = soft ? fillA * 0.16 : haze ? fillA * 0.6 : fillA; M[w * 4 + 2] = gi; M[w * 4 + 3] = r();
        note[w] = -1 - fillAt(w) * 0.999;
        for (let q = 0; q < 3; q++) { ax[q] += brainSlice[k].p[q]; ay[q] += bodySlice[k].p[q]; }
        w++;
      }
      const cnt = Math.max(1, need[gi]);
      const am = (arcs[gi][0] + arcs[gi][1]) / 2;
      anchors.push([ax.map((v) => v / cnt), ay.map((v) => v / cnt), [C.x, C.y + C.r * 0.95, C.z],
        [-TX, laneY(gi) + laneH + 0.04, 0], [bx(gi), bBase - 0.075, 0], [Math.cos(am) * 1.13, Math.sin(am) * 1.13, 0]]);
    });

    return { count: w, A, B, C: Cc, D, E, F, M, note, primary, anchors, ticks, axes, extents: [1.0, 0.84, 1.05, 1.0, 1.0, 1.22], spineAxis: [0, 0, neckY] };
  };

  NM.util = { mulberry32, clamp };
})();
