/* Myelin: the settings controls. A notched slider that stops every 5 (0, 5 … 100),
   a switch, a segmented choice, and a colour wheel. Plain DOM, no framework. */
(function () {
  'use strict';
  const NM = (window.NM = window.NM || {});

  function el(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------- notched slider: positions 0..100 in steps of 5 */
  // opts: { value, def, onInput(pos), label }  ->  { el, set(pos) }
  function slider(parent, opts) {
    const STEP = 5;
    const root = el('div', 'ns', parent);
    root.tabIndex = 0;
    root.setAttribute('role', 'slider');
    root.setAttribute('aria-valuemin', '0');
    root.setAttribute('aria-valuemax', '100');
    if (opts.label) root.setAttribute('aria-label', opts.label);
    const track = el('div', 'ns-track', root);
    const fill = el('div', 'ns-fill', track);
    const def = el('i', 'ns-def', track);
    const thumb = el('div', 'ns-thumb', track);
    let pos = 0;
    const show = (p) => {
      pos = p;
      fill.style.width = p + '%';
      thumb.style.left = p + '%';
      root.setAttribute('aria-valuenow', String(p));
    };
    if (opts.def != null) def.style.left = opts.def + '%'; else def.remove();
    const commit = (p) => {
      p = clamp(Math.round(p / STEP) * STEP, 0, 100);
      if (p === pos) return;
      show(p);
      opts.onInput(p);
    };
    const at = (e) => { const r = track.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * 100; };
    root.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      root.focus();
      root.classList.add('is-drag');
      try { root.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
      commit(at(e));
      const move = (ev) => commit(at(ev));
      const up = () => { root.classList.remove('is-drag'); root.removeEventListener('pointermove', move); root.removeEventListener('pointerup', up); root.removeEventListener('pointercancel', up); };
      root.addEventListener('pointermove', move);
      root.addEventListener('pointerup', up);
      root.addEventListener('pointercancel', up);
    });
    // Double-click puts it back where it started.
    root.addEventListener('dblclick', () => { if (opts.def != null) commit(opts.def); });
    root.addEventListener('keydown', (e) => {
      const big = e.shiftKey ? 25 : STEP;
      const k = { ArrowRight: big, ArrowUp: big, ArrowLeft: -big, ArrowDown: -big, PageUp: 25, PageDown: -25 }[e.key];
      if (k != null) { commit(pos + k); e.preventDefault(); e.stopPropagation(); }
      else if (e.key === 'Home') { commit(0); e.preventDefault(); e.stopPropagation(); }
      else if (e.key === 'End') { commit(100); e.preventDefault(); e.stopPropagation(); }
    });
    show(clamp(Math.round((opts.value || 0) / STEP) * STEP, 0, 100));
    return { el: root, set: (p) => show(clamp(Math.round(p / STEP) * STEP, 0, 100)) };
  }

  /* ---------- switch */
  function toggle(parent, opts) {
    const b = el('button', 'sw', parent);
    b.setAttribute('role', 'switch');
    if (opts.label) b.setAttribute('aria-label', opts.label);
    const set = (on) => { b.classList.toggle('is-on', !!on); b.setAttribute('aria-checked', on ? 'true' : 'false'); };
    b.addEventListener('click', () => { const on = !b.classList.contains('is-on'); set(on); opts.onChange(on); });
    set(opts.value);
    return { el: b, set };
  }

  /* ---------- segmented choice */
  function segmented(parent, opts) {
    const g = el('div', 'segs', parent);
    const btns = opts.options.map(([val, text]) => {
      const b = el('button', null, g, text);
      b.addEventListener('click', () => { set(val); opts.onChange(val); });
      return [val, b];
    });
    const set = (v) => { for (const [val, b] of btns) b.classList.toggle('is-on', val === v); };
    set(opts.value);
    return { el: g, set };
  }

  /* ---------- colour helpers */
  const toHex = (rgb) => '#' + rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  const fromHex = (h) => {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(h || '').trim());
    if (!m) return null;
    let s = m[1];
    if (s.length === 3) s = s.split('').map((c) => c + c).join('');
    const n = parseInt(s, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  function hsv2rgb(h, s, v) {
    const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5) * 255, f(3) * 255, f(1) * 255];
  }
  function rgb2hsv(rgb) {
    const [r, g, b] = rgb.map((x) => x / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
  }

  /* ---------- colour wheel: hue round the edge, strength towards it, and a notched
     brightness slider; plus a few ready colours and a hex field. */
  const SWATCHES = ['#e8eaef', '#b9bdc7', '#d6b26a', '#e3a17f', '#e07a6a', '#d88fb8', '#a78fe0', '#7fa5e6', '#6cc3d6', '#7cc8a0', '#b7cf7a', '#e9cf6e'];
  let wheelImg = null;
  function wheelImage(px) {
    if (wheelImg && wheelImg.px === px) return wheelImg.data;
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d'), img = g.createImageData(px, px), R = px / 2;
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
      const dx = x + 0.5 - R, dy = y + 0.5 - R, r = Math.hypot(dx, dy) / R, o = (y * px + x) * 4;
      if (r > 1) { img.data[o + 3] = 0; continue; }
      const rgb = hsv2rgb((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, r, 1);
      img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2];
      img.data[o + 3] = r > 0.985 ? Math.round(255 * (1 - r) / 0.015) : 255; // soft edge
    }
    g.putImageData(img, 0, 0);
    wheelImg = { px, data: c };
    return c;
  }
  // opts: { value: '#hex', onInput('#hex'), onReset() }
  function colorWheel(parent, opts) {
    const root = el('div', 'cw', parent);
    const top = el('div', 'cw-top', root);
    const wrap = el('div', 'cw-wheel', top);
    const canvas = el('canvas', null, wrap);
    const SIZE = 132, dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(SIZE * dpr);
    canvas.style.width = canvas.style.height = SIZE + 'px';
    canvas.getContext('2d').drawImage(wheelImage(canvas.width), 0, 0);
    const mark = el('i', 'cw-mark', wrap);
    const side = el('div', 'cw-side', top);
    const sw = el('div', 'cw-sw', side);
    const hexRow = el('div', 'cw-hex', side);
    const chip = el('i', null, hexRow);
    const input = el('input', null, hexRow);
    input.spellcheck = false; input.maxLength = 7;
    const brRow = el('div', 'cw-br', root);
    el('span', null, brRow, 'Brightness');
    let hsv = rgb2hsv(fromHex(opts.value) || [200, 200, 210]);
    const out = () => toHex(hsv2rgb(hsv[0], hsv[1], hsv[2]));
    const paint = (fromInput) => {
      const a = hsv[0] * Math.PI / 180, r = hsv[1] * SIZE / 2;
      mark.style.transform = 'translate(' + (SIZE / 2 + Math.cos(a) * r) + 'px,' + (SIZE / 2 + Math.sin(a) * r) + 'px)';
      canvas.style.filter = 'brightness(' + (0.25 + 0.75 * hsv[2]) + ')';
      const hx = out();
      chip.style.background = hx;
      mark.style.background = hx;
      if (!fromInput) input.value = hx;
    };
    const emit = () => { paint(); opts.onInput(out()); };
    const pick = (e) => {
      const r = canvas.getBoundingClientRect();
      const dx = e.clientX - r.left - SIZE / 2, dy = e.clientY - r.top - SIZE / 2;
      hsv[0] = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
      hsv[1] = clamp(Math.hypot(dx, dy) / (SIZE / 2), 0, 1);
      if (hsv[2] < 0.2) hsv[2] = 0.85;
      bright.set(hsv[2] * 100);
      emit();
    };
    wrap.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { wrap.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
      pick(e);
      const move = (ev) => pick(ev);
      const up = () => { wrap.removeEventListener('pointermove', move); wrap.removeEventListener('pointerup', up); };
      wrap.addEventListener('pointermove', move);
      wrap.addEventListener('pointerup', up);
    });
    const bright = slider(brRow, { value: hsv[2] * 100, label: 'Brightness', onInput: (p) => { hsv[2] = p / 100; emit(); } });
    for (const c of SWATCHES) {
      const b = el('button', null, sw);
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => { hsv = rgb2hsv(fromHex(c)); bright.set(hsv[2] * 100); emit(); });
    }
    input.addEventListener('input', () => {
      const rgb = fromHex(input.value);
      if (!rgb) return;
      hsv = rgb2hsv(rgb); bright.set(hsv[2] * 100); paint(true); opts.onInput(out());
    });
    input.addEventListener('keydown', (e) => e.stopPropagation());
    if (opts.onReset) {
      const rs = el('button', 'link', root, 'Use the theme’s colour');
      rs.addEventListener('click', opts.onReset);
    }
    paint();
    return { el: root };
  }

  NM.controls = { slider, toggle, segmented, colorWheel, toHex, fromHex };
})();
