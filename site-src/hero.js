/* The turning white brain behind the wordmark. Plain WebGL, no libraries.
 * On load every point glides in from beyond the edge of the screen to its place in the brain,
 * which keeps turning the whole time. The cursor doesn't move it. */
(function () {
  'use strict';
  const cv = document.getElementById('brain');
  const gl = cv && cv.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true });
  if (!gl) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The arrival: each point takes FLY seconds, starting up to SPREAD seconds after the first.
  const FLY = 2.1, SPREAD = 1.5;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pg = gl.createProgram();
  gl.attachShader(pg, sh(gl.VERTEX_SHADER, `
    attribute vec4 p; attribute vec3 f;
    uniform float a, tilt, sc, dpr, t, fly, spread; uniform vec2 asp, off;
    varying float v;
    void main() {
      vec3 q = p.xyz / 32767.0 * 1.25;
      float c = cos(a), s = sin(a);
      q = vec3(q.x * c + q.z * s, q.y, -q.x * s + q.z * c);
      float ct = cos(tilt), st = sin(tilt);
      q = vec3(q.x, q.y * ct - q.z * st, q.y * st + q.z * ct);
      float w = 3.4 - q.z;
      vec2 home = q.xy * sc * 3.4 / w * asp + off;
      // Flight: from a spot past the screen edge (angle f.x, distance f.y) along a curve home.
      float k = clamp((t - f.z * spread) / fly, 0.0, 1.0);
      float e = 1.0 - pow(1.0 - k, 4.0);
      vec2 from = vec2(cos(f.x), sin(f.x)) * f.y - home;
      float turn = (1.0 - e) * 0.9, tc = cos(turn), ts = sin(turn);
      vec2 rel = vec2(from.x * tc - from.y * ts, from.x * ts + from.y * tc) * (1.0 - e);
      gl_Position = vec4(home + rel, 0.0, 1.0);
      float d = clamp((q.z + 1.1) / 2.2, 0.0, 1.0);
      v = (0.22 + 0.78 * d) * (0.75 + 0.25 * fract(p.w * 0.618)) * (0.35 + 0.65 * e);
      gl_PointSize = dpr * (1.0 + 0.9 * d);
    }`));
  gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, `
    precision mediump float; varying float v;
    void main() { vec2 c = gl_PointCoord - 0.5; float r = dot(c, c); if (r > 0.25) discard; float k = v * 0.5; gl_FragColor = vec4(k, k, k, k); }`));
  gl.bindAttribLocation(pg, 0, 'p');
  gl.bindAttribLocation(pg, 1, 'f');
  gl.linkProgram(pg);
  gl.useProgram(pg);
  const U = (n) => gl.getUniformLocation(pg, n);
  let count = 0, t = 0;
  fetch(cv.dataset.src).then((r) => r.arrayBuffer()).then((buf) => {
    const v = new Int16Array(buf), n = v.length / 3;
    const data = new Int16Array(n * 4), fly = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      data[i * 4] = v[i * 3]; data[i * 4 + 1] = v[i * 3 + 1]; data[i * 4 + 2] = v[i * 3 + 2]; data[i * 4 + 3] = i % 997;
      fly[i * 3] = Math.random() * Math.PI * 2;              // which side of the screen it comes from
      fly[i * 3 + 1] = 1.55 + Math.random() * 1.1;            // how far out it starts (the screen edge is 1 to 1.42)
      fly[i * 3 + 2] = Math.pow(Math.random(), 1.6);          // when it sets off: most early, a tail of late ones
    }
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.SHORT, false, 0, 0);
    const fb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fb);
    gl.bufferData(gl.ARRAY_BUFFER, fly, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    count = n;
    t = still ? 99 : 0;                                       // reduced motion: no flight, the brain is simply there
    document.documentElement.classList.add('has-brain');
  });
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  let W = 0, H = 0, dpr = 1, last = performance.now(), ang = Math.PI / 2;
  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
  }
  addEventListener('resize', size);
  size();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!still) ang += dt * 0.16;
    if (count) t += dt;                                       // counts only while the page is shown, so nobody misses it
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (count) {
      // Half the brain's length in pixels, and its centre just under the wordmark, so it
      // covers the bottom of the letters.
      const R = Math.min(W * 0.44, H * 0.33), mn = Math.min(W, H);
      const word = document.querySelector('.hero h1').getBoundingClientRect();
      const cy = Math.min(word.bottom + R * 0.22, H - R - 90);
      gl.uniform1f(U('a'), ang);
      gl.uniform1f(U('tilt'), 0.08);
      gl.uniform1f(U('sc'), (2 * R) / mn);
      gl.uniform2f(U('asp'), mn / W, mn / H);
      gl.uniform2f(U('off'), 0, 1 - (2 * cy) / H);
      gl.uniform1f(U('dpr'), dpr);
      gl.uniform1f(U('t'), t);
      gl.uniform1f(U('fly'), FLY);
      gl.uniform1f(U('spread'), SPREAD);
      gl.drawArrays(gl.POINTS, 0, count);
    }
    if (!document.hidden) requestAnimationFrame(frame); else setTimeout(() => requestAnimationFrame(frame), 500);
  }
  requestAnimationFrame(frame);
})();
