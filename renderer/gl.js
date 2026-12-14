/* Myelin: WebGL2 renderer. Everything is drawn additively, so dense places glow
   softly and empty places stay dark. Points morph between three forms on the GPU. */
(function () {
  'use strict';
  const NM = (window.NM = window.NM || {});
  const MAX_GROUPS = 24;
  const ONES = new Float32Array(MAX_GROUPS).fill(1);

  const COMMON = `#version 300 es
precision highp float;
uniform mat4 uMVP;
uniform vec2 uPan;
uniform float uDist;
uniform float uPx;
uniform float uBright; // overall brightness, 1 = as designed
uniform float uOrbK;   // impulses and lit notes
uniform float uNoteK;  // the notes' own points
uniform float uCap;    // the size, in pixels, past which a point grows only slowly as you come close
float depthFade(float w) { return clamp((w - (uDist - 1.15)) / 2.3, 0.0, 1.0); }
// How grown a note is, 0..1: one texel per note, see Renderer.setGrowth.
uniform highp sampler2D uGrow;
float grownAt(float fi) {
  int i = int(fi + 0.5), w = textureSize(uGrow, 0).x;
  return texelFetch(uGrow, ivec2(i % w, i / w), 0).r;
}
vec4 place(vec3 p) { vec4 c = uMVP * vec4(p, 1.0); c.xy += uPan * c.w; return c; }
`;

  const VS_CLOUD = COMMON + `
layout(location=0) in vec3 aA;
layout(location=1) in vec3 aB;
layout(location=2) in vec3 aC;
layout(location=3) in vec4 aM;
layout(location=4) in float aN; // the note this point belongs to, or -1 - (when it fills in) for the form's own points
layout(location=5) in vec3 aD; // the charts: timeline, bars, wheel
layout(location=6) in vec3 aE;
layout(location=7) in vec3 aF;
uniform float uFloor;     // brightness of a note nobody has used yet (1 = growth off)
uniform float uFillFloor; // same for the form's own points
uniform float uGM[${MAX_GROUPS}]; // how far each group has filled in, 0..1
uniform vec3 uW;
uniform vec3 uW2;
uniform vec3 uFormA;
uniform vec3 uFormA2;
uniform float uTint;
uniform float uTime;
uniform float uGlow;
uniform vec3 uColors[${MAX_GROUPS}];
uniform float uGA[${MAX_GROUPS}];
out vec3 vC; out float vA; out float vS; out float vHaze; out float vNear;
void main() {
  vec4 c = place(aA * uW.x + aB * uW.y + aC * uW.z + aD * uW2.x + aE * uW2.y + aF * uW2.z);
  gl_Position = c;
  int g = int(aM.z + 0.5);
  float tw = 0.9 + 0.1 * sin(uTime * (0.4 + aM.w) + aM.w * 40.0);
  float lv;
  if (aN >= 0.0) lv = mix(uFloor, 1.0, grownAt(aN));
  else { float th = -1.0 - aN; lv = mix(uFillFloor, 1.0, smoothstep(th, th + 0.15, uGM[g] * 1.15)); }
  vA = aM.y * uGA[g] * mix(1.0, 0.25, depthFade(c.w)) * tw * uGlow * (dot(uW, uFormA) + dot(uW2, uFormA2)) * lv * uBright * (aN >= 0.0 ? uNoteK : 1.0);
  vec3 gc = uColors[g];
  gc = max(vec3(0.0), mix(vec3(dot(gc, vec3(0.3, 0.59, 0.11))), gc, 1.7)); // points are tiny: lift saturation so colour reads
  vC = mix(vec3(0.78, 0.79, 0.82), gc, uTint);
  // Up close, points stop swelling: past uCap they grow slowly, so zooming in shows more
  // sharp points instead of bigger blurs. The large soft glows that give the form its body
  // (the form's own points, drawn big and faint) fade out instead, before they turn into blobs.
  float s0 = aM.x * uPx * uDist / c.w;
  float haze = aN < 0.0 && aM.x > 5.0 ? 1.0 : 0.0;
  vHaze = haze;
  vA *= mix(1.0, 1.0 - smoothstep(uCap * 1.2, uCap * 3.0, s0), haze);
  vS = max(1.0, haze > 0.5 ? s0 : (s0 > uCap ? uCap + (s0 - uCap) * 0.18 : s0));
  vNear = smoothstep(uCap * 0.45, uCap * 0.85, vS); // 0 at the sizes the brain is designed at, 1 once a point is big on screen
  gl_PointSize = vS;
}`;
  const FS_CLOUD = `#version 300 es
precision highp float;
in vec3 vC; in float vA; in float vS; in float vHaze; in float vNear;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  float r = sqrt(d), px = vS * 0.5; // distance from the centre, 0..1, and the radius in pixels
  // As designed: small points are crisp dots; bigger ones (hubs) get a soft edge.
  float edge = 1.0 - smoothstep(0.6, 1.0, d);
  float a = mix(edge, exp(-d * 2.6), clamp((vS - 4.0) / 5.0, 0.0, 1.0));
  // Close up, a soft edge becomes a blur, so a big point is drawn like a star instead: a
  // core brightest in the middle with an edge one pixel wide at any size, and a faint glow.
  float core = clamp((0.5 - r) * px + 0.5, 0.0, 1.0) * (1.0 - 0.45 * smoothstep(0.0, 0.5, r));
  float glow = exp(-d * 7.0) * 0.3 + exp(-d * 2.5) * 0.08;
  a = mix(a, core + glow * (1.0 - core), vNear * (1.0 - vHaze));
  o = vec4(vC * vA * a, 1.0);
}`;

  // Links are curves, not straight cuts: each bows toward the body (the brain's
  // centre, or the spinal cord), and grows in from its first note while connecting.
  const VS_LINES = COMMON + `
layout(location=0) in float aT;
layout(location=1) in vec4 aE;
uniform highp sampler2D uPos;
uniform vec3 uW;
uniform vec3 uW2;
uniform vec3 uFormL;
uniform vec3 uFormL2;
uniform vec3 uBend;
uniform vec3 uBend2;
uniform vec3 uAxis;
uniform float uLineA;
uniform float uTint;
uniform float uReveal;
uniform float uLineFloor;
uniform vec3 uColors[${MAX_GROUPS}];
uniform float uGA[${MAX_GROUPS}];
out vec3 vC;
vec3 tx(int i, int w) { return texelFetch(uPos, ivec2(i % w, i / w), 0).xyz; }
vec3 at(float fi) {
  int i = int(fi + 0.5) * 6;
  int w = textureSize(uPos, 0).x;
  return tx(i, w) * uW.x + tx(i + 1, w) * uW.y + tx(i + 2, w) * uW.z
       + tx(i + 3, w) * uW2.x + tx(i + 4, w) * uW2.y + tx(i + 5, w) * uW2.z;
}
void main() {
  vec3 p0 = at(aE.x), p1 = at(aE.y);
  vec3 mid = 0.5 * (p0 + p1);
  vec3 core = vec3(0.0, 0.05, 0.0) * uW.x + vec3(uAxis.x, mid.y, uAxis.y) * uW.y;
  // In the spinal form only links below the brain bend in to the cord.
  vec3 bend = uBend * vec3(1.0, clamp((uAxis.z - mid.y) / 0.4, 0.0, 1.0), 1.0);
  vec3 ctrl = mix(mid, core, (dot(uW, bend) + dot(uW2, uBend2)) * min(1.0, length(p1 - p0) * 1.8));
  float grow = clamp((uReveal * 1.35 - aE.w) / 0.35, 0.0, 1.0);
  float t = min(aT, grow), s = 1.0 - t;
  vec4 c = place(s * s * p0 + 2.0 * s * t * ctrl + t * t * p1);
  gl_Position = c;
  int g = int(aE.z + 0.5);
  vec3 col = mix(vec3(0.7, 0.71, 0.75), mix(uColors[g], vec3(0.62, 0.65, 0.74), 0.45), uTint);
  vC = col * uLineA * uGA[g] * mix(1.0, 0.22, depthFade(c.w)) * (dot(uW, uFormL) + dot(uW2, uFormL2)) * step(0.0001, grow)
    * mix(uLineFloor, 1.0, min(grownAt(aE.x), grownAt(aE.y))) * uBright;
}`;
  const FS_FLAT = `#version 300 es
precision highp float;
in vec3 vC;
out vec4 o;
void main() { o = vec4(vC, 1.0); }`;

  // Dynamic glowing sprites: orbs, lit notes, pulses.
  const VS_SPRITES = COMMON + `
layout(location=0) in vec3 aP;
layout(location=1) in vec4 aCol;
layout(location=2) in float aSize;
out vec4 vCol;
out float vSharp;
void main() {
  vec4 c = place(aP);
  gl_Position = c;
  vCol = vec4(aCol.rgb, aCol.a * mix(1.0, 0.45, depthFade(c.w)) * uBright * uOrbK);
  vSharp = aSize < 0.0 ? 1.0 : 0.0;
  gl_PointSize = max(2.0, abs(aSize) * uPx * pow(uDist / c.w, 0.6));
}`;
  const FS_SPRITES = `#version 300 es
precision highp float;
in vec4 vCol;
in float vSharp;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  float soft = exp(-d * 14.0) * 0.9 + exp(-d * 3.2) * 0.35 + exp(-d * 1.1) * 0.08;
  float sharp = exp(-d * 60.0) * 1.6 + exp(-d * 9.0) * 0.32 + exp(-d * 2.5) * 0.05;
  float a = mix(soft, sharp, vSharp);
  o = vec4(vCol.rgb * vCol.a * a, 1.0);
}`;

  const VS_DLINES = COMMON + `
layout(location=0) in vec3 aP;
layout(location=1) in vec4 aCol;
out vec3 vC;
void main() {
  vec4 c = place(aP);
  gl_Position = c;
  vC = aCol.rgb * aCol.a * mix(1.0, 0.4, depthFade(c.w)) * uBright * uOrbK;
}`;

  /* ---------- tiny matrix helpers (column-major) */
  const M4 = {
    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
    },
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    translate(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); },
    rotX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
    rotY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
  };
  NM.M4 = M4;


  // Post: the scene is drawn into a multisampled buffer, resolved, then a blurred,
  // small copy of only its bright parts is added back on top: a soft halo round
  // dense or lit points, while the dark background and fine lines stay as they are.
  const VS_QUAD = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
  const FS_BLUR = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
uniform float uLod;
uniform float uCut;
out vec4 o;
vec3 tap(vec2 uv) { return max(textureLod(uTex, uv, uLod).rgb - uCut, 0.0); }
void main() {
  float w[5] = float[](0.227, 0.1945, 0.1216, 0.054, 0.0162);
  vec3 c = tap(vUv) * w[0];
  for (int i = 1; i < 5; i++) c += (tap(vUv + uDir * float(i)) + tap(vUv - uDir * float(i))) * w[i];
  o = vec4(c, 1.0);
}`;
  const FS_COMP = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomK;
out vec4 o;
void main() {
  vec3 c = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * uBloomK;
  // Soft-limit the brightest channel and scale the others with it, so dense areas
  // stay their colour instead of clipping to white.
  float m = max(c.r, max(c.g, c.b));
  float t = m < 0.62 ? m : 0.62 + 0.38 * (1.0 - exp(-(m - 0.62) / 0.38));
  c *= m > 0.0 ? t / m : 0.0;
  o = vec4(c, 1.0);
}`;

  function compile(gl, vs, fs) {
    const mk = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = (this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' }));
      if (!gl) throw new Error('WebGL2 is not available.');
      this.cloud = compile(gl, VS_CLOUD, FS_CLOUD);
      this.lines = compile(gl, VS_LINES, FS_FLAT);
      this.sprites = compile(gl, VS_SPRITES, FS_SPRITES);
      this.dlines = compile(gl, VS_DLINES, FS_FLAT);
      this.cloudVao = null; this.lineVao = null;
      this.cloudCount = 0; this.lineCount = 0;
      // Dynamic buffers: 8 floats per sprite (xyz rgba size), 7 per line vertex (xyz rgba).
      this.spriteBuf = gl.createBuffer();
      this.spriteVao = this.dynVao(this.spriteBuf, true);
      this.dlineBuf = gl.createBuffer();
      this.dlineVao = this.dynVao(this.dlineBuf, false);
      this.blur = compile(gl, VS_QUAD, FS_BLUR);
      this.comp = compile(gl, VS_QUAD, FS_COMP);
      this.quadVao = gl.createVertexArray();
      // A float buffer keeps light that adds up past 1.0, so it can be tone-mapped.
      this.hdr = !!gl.getExtension('EXT_color_buffer_float');
      this.fmt = this.hdr ? gl.RGBA16F : gl.RGBA8;
      this.samples = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, this.fmt, gl.SAMPLES)[0] || 0);
      this.targets = null;
    }

    // Render targets for the post pass, rebuilt when the canvas changes size.
    makeTargets() {
      const gl = this.gl, w = this.canvas.width, h = this.canvas.height;
      const old = this.targets;
      if (old && old.w === w && old.h === h) return old;
      if (old) {
        gl.deleteFramebuffer(old.ms); gl.deleteRenderbuffer(old.rb);
        for (const t of [old.scene, old.a, old.b]) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
      }
      const tex = (tw, th, mip) => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, this.fmt, tw, th, 0, gl.RGBA, this.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { tex: t, fb, w: tw, h: th };
      };
      const rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, this.fmt, w, h);
      const ms = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2);
      this.targets = ok ? { w, h, ms, rb, scene: tex(w, h, true), a: tex(bw, bh), b: tex(bw, bh) } : null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return this.targets;
    }

    bloomPass(T, k) {
      const gl = this.gl, w = T.w, h = T.h;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.fb);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindTexture(gl.TEXTURE_2D, T.scene.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(this.quadVao);
      gl.useProgram(this.blur.p);
      const u = this.blur.u;
      gl.uniform1i(u.uTex, 0);
      gl.activeTexture(gl.TEXTURE0);
      const pass = (src, dst, dx, dy, lod, cut) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform2f(u.uDir, dx * 1.5 / dst.w, dy * 1.5 / dst.h);
        gl.uniform1f(u.uLod, lod);
        gl.uniform1f(u.uCut, cut);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      pass(T.scene, T.a, 1, 0, 2, 0.05);
      pass(T.a, T.b, 0, 1, 0, 0);
      pass(T.b, T.a, 1, 0, 0, 0);
      pass(T.a, T.b, 0, 1, 0, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.useProgram(this.comp.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.scene.tex); gl.uniform1i(this.comp.u.uScene, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.b.tex); gl.uniform1i(this.comp.u.uBloom, 1);
      gl.uniform1f(this.comp.u.uBloomK, k);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE0);
    }

    dynVao(buf, withSize) {
      const gl = this.gl, vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const stride = (withSize ? 8 : 7) * 4;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
      if (withSize) { gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 28); }
      gl.bindVertexArray(null);
      return vao;
    }

    staticVao(A, B, C, M, Nn, D, E, F) {
      const gl = this.gl, vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      [[A, 3], [B, 3], [C, 3], [M, 4], [Nn, 1], [D, 3], [E, 3], [F, 3]].forEach(([data, size], i) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0);
      });
      gl.bindVertexArray(null);
      return vao;
    }

    setCloud(cloud, edges, noteGroups) {
      const gl = this.gl;
      this.cloudVao = this.staticVao(cloud.A.subarray(0, cloud.count * 3), cloud.B.subarray(0, cloud.count * 3), cloud.C.subarray(0, cloud.count * 3), cloud.M.subarray(0, cloud.count * 4), cloud.note.subarray(0, cloud.count),
      cloud.D.subarray(0, cloud.count * 3), cloud.E.subarray(0, cloud.count * 3), cloud.F.subarray(0, cloud.count * 3));
      this.cloudCount = cloud.count;
      this.axis = cloud.spineAxis || [0, 0, 1];
      // Note positions in a float texture (six texels per note, one per form),
      // so the link shader can find both ends of a link in any form.
      const N = cloud.primary.length, TW = 4096, TH = Math.max(1, Math.ceil((N * 6) / TW));
      const tex = new Float32Array(TW * TH * 4);
      for (let i = 0; i < N; i++) {
        const p = cloud.primary[i];
        [cloud.A, cloud.B, cloud.C, cloud.D, cloud.E, cloud.F].forEach((src, f) => {
          const o = (i * 6 + f) * 4;
          tex[o] = src[p * 3]; tex[o + 1] = src[p * 3 + 1]; tex[o + 2] = src[p * 3 + 2]; tex[o + 3] = 1;
        });
      }
      if (this.posTex) gl.deleteTexture(this.posTex);
      this.posTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.posTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TW, TH, 0, gl.RGBA, gl.FLOAT, tex);
      this.setGrowth(new Float32Array(N).fill(1));
      // One instance per link: both notes, the first note's group, and when it connects.
      const E = edges.length, inst = new Float32Array(E * 4);
      edges.forEach(([a, b], i) => { inst[i * 4] = a; inst[i * 4 + 1] = b; inst[i * 4 + 2] = noteGroups[a]; inst[i * 4 + 3] = Math.random(); });
      const ts = new Float32Array(NM.CURVE_SEGS + 1);
      for (let k = 0; k <= NM.CURVE_SEGS; k++) ts[k] = k / NM.CURVE_SEGS;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const tb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, ts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, inst, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.bindVertexArray(null);
      this.lineVao = vao;
      this.lineCount = E;
    }

    // How grown each note is (0..1), one float per note in note order.
    setGrowth(g) {
      const gl = this.gl, TW = 4096, TH = Math.max(1, Math.ceil(g.length / TW));
      const data = new Float32Array(TW * TH);
      data.set(g);
      if (!this.growTex || this.growH !== TH) {
        if (this.growTex) gl.deleteTexture(this.growTex);
        this.growTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.growTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, TW, TH, 0, gl.RED, gl.FLOAT, data);
        this.growH = TH;
      } else {
        gl.bindTexture(gl.TEXTURE_2D, this.growTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TW, TH, gl.RED, gl.FLOAT, data);
      }
    }

    resize(w, h, dpr) {
      this.W = w; this.H = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }

    // Camera: orbit (yaw, pitch) round a look-at point at distance dist; pan in screen space.
    setCamera(cam) {
      const P = M4.perspective((30 * Math.PI) / 180, this.W / this.H, 0.05, 60);
      const V = M4.mul(M4.translate(0, 0, -cam.dist), M4.mul(M4.rotX(cam.pitch), M4.mul(M4.rotY(cam.yaw), M4.translate(-cam.look[0], -cam.look[1], -cam.look[2]))));
      this.mvp = M4.mul(P, V);
      this.pan = cam.pan;
      this.dist = cam.dist;
    }

    // Same projection in JavaScript, for picking and labels. Returns [x, y, w] in CSS pixels.
    project(x, y, z, out) {
      const m = this.mvp;
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
      const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      const nx = cx / cw + this.pan[0], ny = cy / cw + this.pan[1];
      out[0] = (nx * 0.5 + 0.5) * this.W; out[1] = (1 - (ny * 0.5 + 0.5)) * this.H; out[2] = cw;
      return out;
    }

    setUniforms(prog, f) {
      const gl = this.gl, u = prog.u;
      gl.useProgram(prog.p);
      if (u.uMVP) gl.uniformMatrix4fv(u.uMVP, false, this.mvp);
      if (u.uPan) gl.uniform2f(u.uPan, this.pan[0], this.pan[1]);
      if (u.uDist) gl.uniform1f(u.uDist, this.dist);
      if (u.uPx) gl.uniform1f(u.uPx, f.px);
      if (u.uBright) gl.uniform1f(u.uBright, f.bright == null ? 1 : f.bright);
      if (u.uOrbK) gl.uniform1f(u.uOrbK, f.orbK == null ? 1 : f.orbK);
      if (u.uNoteK) gl.uniform1f(u.uNoteK, f.noteK == null ? 1 : f.noteK);
      if (u.uCap) gl.uniform1f(u.uCap, f.cap || 1e4);
      if (u.uW) gl.uniform3f(u.uW, f.w[0], f.w[1], f.w[2]);
      if (u.uW2) gl.uniform3f(u.uW2, f.w[3] || 0, f.w[4] || 0, f.w[5] || 0);
      if (u.uFormA) gl.uniform3f(u.uFormA, 1.7, 1.0, 0.82);
      if (u.uFormA2) gl.uniform3f(u.uFormA2, 1.0, 0.95, 1.05);
      if (u.uFormL) gl.uniform3f(u.uFormL, 0.45, 0.05, 0.7);
      if (u.uFormL2) gl.uniform3f(u.uFormL2, 0.06, 0, 0.6); // links: faint on the timeline, none on the bars, chords in the wheel
      if (u.uBend) gl.uniform3f(u.uBend, NM.BEND[0], NM.BEND[1], NM.BEND[2]);
      if (u.uBend2) gl.uniform3f(u.uBend2, NM.BEND[3], NM.BEND[4], NM.BEND[5]);
      if (u.uAxis) gl.uniform3f(u.uAxis, this.axis[0], this.axis[1], this.axis[2]);
      if (u.uTint) gl.uniform1f(u.uTint, f.tint == null ? 1 : f.tint);
      if (u.uReveal) gl.uniform1f(u.uReveal, f.reveal == null ? 1 : f.reveal);
      if (u.uPos) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.posTex); gl.uniform1i(u.uPos, 0); }
      if (u.uTime) gl.uniform1f(u.uTime, f.time);
      if (u.uGlow) gl.uniform1f(u.uGlow, f.glow);
      if (u.uLineA) gl.uniform1f(u.uLineA, f.lineA);
      if (u.uColors) gl.uniform3fv(u.uColors, f.colors);
      if (u.uGA) gl.uniform1fv(u.uGA, f.groupA);
      if (u.uGrow) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.growTex); gl.uniform1i(u.uGrow, 1); gl.activeTexture(gl.TEXTURE0); }
      if (u.uFloor) gl.uniform1f(u.uFloor, f.floor == null ? 1 : f.floor);
      if (u.uFillFloor) gl.uniform1f(u.uFillFloor, f.fillFloor == null ? 1 : f.fillFloor);
      if (u.uLineFloor) gl.uniform1f(u.uLineFloor, f.lineFloor == null ? 1 : f.lineFloor);
      if (u.uGM) gl.uniform1fv(u.uGM, f.groupM || ONES);
    }

    draw(f, sprites, spriteN, dlines, dlineN) {
      const gl = this.gl;
      const bloom = f.bloom == null ? 1 : f.bloom;
      const T = bloom > 0 && this.samples > 0 ? this.makeTargets() : null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, T ? T.ms : null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      const bg = f.bg || [0.016, 0.016, 0.024];
      gl.clearColor(bg[0], bg[1], bg[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      if (this.lineVao && this.lineCount && f.lineA > 0) {
        this.setUniforms(this.lines, f);
        gl.bindVertexArray(this.lineVao);
        gl.drawArraysInstanced(gl.LINE_STRIP, 0, NM.CURVE_SEGS + 1, this.lineCount);
      }
      if (this.cloudVao) {
        this.setUniforms(this.cloud, f);
        gl.bindVertexArray(this.cloudVao);
        gl.drawArrays(gl.POINTS, 0, this.cloudCount);
      }
      if (dlineN) {
        this.setUniforms(this.dlines, f);
        gl.bindVertexArray(this.dlineVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dlineBuf);
        gl.bufferData(gl.ARRAY_BUFFER, dlines.subarray(0, dlineN * 7), gl.STREAM_DRAW);
        gl.drawArrays(gl.LINES, 0, dlineN);
      }
      if (spriteN) {
        this.setUniforms(this.sprites, f);
        gl.bindVertexArray(this.spriteVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf);
        gl.bufferData(gl.ARRAY_BUFFER, sprites.subarray(0, spriteN * 8), gl.STREAM_DRAW);
        gl.drawArrays(gl.POINTS, 0, spriteN);
      }
      if (T) this.bloomPass(T, 1.1 * bloom);
      gl.bindVertexArray(null);
    }
  }

  NM.Renderer = Renderer;
  NM.MAX_GROUPS = MAX_GROUPS;
  NM.CURVE_SEGS = 24;
  NM.BEND = [0.4, 0.85, 0.22, 0, 0, 0.92]; // how far links bow toward the body, per form (the wheel's cross its middle)

  // The same curve in JavaScript, for signals and highlighted links.
  // a and b are the two notes' positions in the current form.
  NM.bendPoint = function (a, b, t, w, axis, out) {
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2;
    const cx = axis[0] * w[1], cy = 0.05 * w[0] + my * w[1], cz = axis[1] * w[1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const low = Math.min(1, Math.max(0, ((axis[2] == null ? 1 : axis[2]) - my) / 0.4));
    const k = (NM.BEND[0] * w[0] + NM.BEND[1] * low * w[1] + NM.BEND[2] * w[2] + NM.BEND[5] * (w[5] || 0)) * Math.min(1, len * 1.8);
    const qx = mx + (cx - mx) * k, qy = my + (cy - my) * k, qz = mz + (cz - mz) * k;
    const s = 1 - t;
    out[0] = s * s * a[0] + 2 * s * t * qx + t * t * b[0];
    out[1] = s * s * a[1] + 2 * s * t * qy + t * t * b[1];
    out[2] = s * s * a[2] + 2 * s * t * qz + t * t * b[2];
    return out;
  };
})();
