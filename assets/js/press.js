import { VERT, FRAG } from './shader.js';
import { setType, setBars } from './type.js';

/* The press. Each .press on the page is flattened into a few layers (panels
   and headlines, the engraving, its tones, the small print) that one shared
   WebGL context prints together, badly. Under the pointer the print comes
   good. */

/* How bad, from 0 to 1. Chosen by eye. */
const PRINT = { fuzz: .45, shift: .20, grain: .05, tear: .02 };

/* Dark to light, for the parts of a shell that turn into characters. */
const RAMP = '@#%&8630$[{(/|!+~-. ';
const SUB = 3; /* characters along the side of a cell */

export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const press = { kick: 0, detail: 2 }; /* scroll jolt; canvas pixels per CSS pixel, at most */
export const plates = [];

const css = getComputedStyle(document.documentElement);
const token = (name) => css.getPropertyValue(name).trim();
const rgb = (name) => [1, 3, 5].map((i) => parseInt(token(name).slice(i, i + 2), 16));
const PIXELS = ['--oxblood', '--olive', '--peach', '--green', '--paper', '--red'].map(rgb);

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};

/* One plate per task, so making them never holds up the page for long. */
let line = Promise.resolve();
const turn = () => (line = line.then(() => new Promise((done) => setTimeout(done))));

/* ── The context every plate shares ── */
const canvas = document.createElement('canvas');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
const LAYERS = ['uPanel', 'uShell', 'uTone', 'uText', 'uSmall', 'uCell', 'uGlyph'];
let U = {}, glyphs = {};

function setup() {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(kind); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.error(gl.getProgramInfoLog(program)); return false; }
  gl.useProgram(program); gl.enable(gl.SCISSOR_TEST);
  U = {}; glyphs = {};
  for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--;) { const { name } = gl.getActiveUniform(program, i); U[name] = gl.getUniformLocation(program, name); }
  LAYERS.forEach((name, i) => gl.uniform1i(U[name], i));
  for (const [name, colour] of [['uInk', '--ink'], ['uPaper', '--paper'], ['uGround', '--apricot']]) gl.uniform3f(U[name], ...rgb(colour).map((v) => v / 255));
  gl.uniform4f(U.uPrint, PRINT.fuzz, PRINT.shift, PRINT.grain, PRINT.tear);
  gl.uniform2f(U.uRamp, RAMP.length, SUB);
  return true;
}

/* `source` is a canvas, an image or, with a width and height, plain RGBA. */
function texture(source, { near, mip, masks, w, h } = {}) {
  const t = gl.createTexture(), smooth = near ? gl.NEAREST : gl.LINEAR;
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : smooth);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!mip);
  if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
  else gl.texImage2D(gl.TEXTURE_2D, 0, masks ? gl.RG8 : gl.RGBA, masks ? gl.RG : gl.RGBA, gl.UNSIGNED_BYTE, source);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}

/* The ramp as a strip of square characters, `q` pixels each. */
function ramp(q) {
  if (glyphs.q !== q) {
    if (glyphs.strip) gl.deleteTexture(glyphs.strip);
    const s = Math.ceil(q), g = sheet(s * RAMP.length, s);
    g.fillRect(0, 0, g.canvas.width, s); g.fillStyle = '#f00'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${q * 1.2}px ${token('--mono')}`;
    [...RAMP].forEach((letter, i) => g.fillText(letter, (i + .5) * s, s / 2));
    glyphs = { q, strip: texture(g.canvas, { masks: true }) };
  }
  return glyphs.strip;
}

/* Without WebGL the page stays as the stylesheet drew it. */
export const works = !!gl && setup();

/* A browser may take the context back; print again once it returns. */
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); for (const p of plates) p.drop(); });
canvas.addEventListener('webglcontextrestored', () => { if (setup()) for (const p of plates) p.prepare(); });

/* ── One plate ── */
export class Plate {
  near = false; over = false; heal = 0; moved = 0; run = 0; glitch = 0; link = null; lines = new Float32Array(12); type = [1, 0, 0]; back = [0, 0, 0]; light = new Set(); layers = []; pointer = [-1e5, -1e5];

  constructor(cv) {
    this.cv = cv; this.out = cv.getContext('2d', { alpha: false }); this.box = cv.parentElement; this.cut = cv.dataset.cut;
    const at = (e) => { const r = cv.getBoundingClientRect(); this.pointer = [(e.clientX - r.left) * this.d, (e.clientY - r.top) * this.d]; this.over = true; this.moved = e.timeStamp; };
    for (const type of ['pointermove', 'pointerdown']) this.box.addEventListener(type, at, { passive: true });
    this.box.addEventListener('pointerleave', () => { this.over = false; this.touch(null); });
    this.box.addEventListener('pointerover', (e) => { this.touch(e.target.closest('a')); this.moved = e.timeStamp; });
    /* Layers and pixels exist only near the viewport. */
    new IntersectionObserver((e) => { this.near = e.at(-1).isIntersecting; if (this.near) this.prepare(); else this.drop(); }, { rootMargin: '60% 0px' }).observe(this.box);
    let was; new ResizeObserver(([e]) => { const size = `${e.contentRect.width} ${e.contentRect.height}`; if (was && was !== size) this.prepare(); was = size; }).observe(this.box);
  }

  /* Back to what the stylesheet draws. */
  drop() { this.free(); this.box.classList.remove('inked'); this.cv.width = this.cv.height = 0; }
  free() { for (const t of this.layers) gl.deleteTexture(t); this.layers = []; }

  /* The link that glitches: where its lines are, for the shader. */
  touch(link) {
    if (link === this.link) return;
    this.link = link; if (!link) return;
    const r = this.box.getBoundingClientRect(); this.glitch = still ? .3 : 1; this.lines.fill(0);
    const text = document.createRange(); text.selectNodeContents(link);
    const rows = [...text.getClientRects()].slice(0, 3), { fontSize, fontFamily } = getComputedStyle(link), size = parseFloat(fontSize) * this.d;
    rows.forEach((b, i) => this.lines.set([b.left - r.left, b.top - r.top, b.width, b.height].map((v) => v * this.d), i * 4));
    /* What it turns into: see uType and uBack. */
    const kind = link.closest('[data-ink]') ? 0 : fontFamily.includes('monospace') ? 2 : 1;
    this.type = [kind > 1 ? size * .6 : Math.min(this.c / 2, size * .27), kind, +this.light.has(link)];
    if (!kind) this.back = getComputedStyle(this.box.querySelector('.p2')).backgroundColor.match(/\d+/g).map((v) => v / 255);
  }

  /* Does it need more than the idle pace? */
  busy(now) { return this.layers.length && (now - this.moved < 150 || (still ? !this.link && this.glitch : this.glitch) > .01 || Math.abs(this.over - this.heal) > .01); }

  async prepare() {
    if (!this.near) return;
    const run = ++this.run, { src } = this.cv.dataset;
    if (src && !this.img) { const img = new Image(); img.src = src; try { await img.decode(); this.img = img; } catch { /* prints without its shell */ } }
    await turn();
    if (run === this.run && this.near && !gl.isContextLost()) this.make();
  }

  make() {
    const { cv, box: el, img } = this, r = el.getBoundingClientRect(), small = innerWidth <= 760;
    const d = this.d = Math.min(devicePixelRatio, press.detail), W = Math.round(r.width * d), H = Math.round(r.height * d); if (!W || !H) return;
    const c = this.c = Math.round((small ? 22 : Math.max(30, r.width / 40)) * d), cols = this.cols = Math.ceil(W / c), rows = this.rows = Math.ceil(H / c);
    const box = (b) => [(b.left - r.left) * d, (b.top - r.top) * d, b.width * d, b.height * d];
    const all = (q) => el.querySelectorAll(q);
    el.classList.remove('inked'); cv.width = W; cv.height = H;
    const light = (e) => parseInt(getComputedStyle(e).color.slice(4)) > 127; /* paper, not ink */
    this.light = new Set([...all('a')].filter(light));

    /* Panels, then headlines, exactly where the stylesheet puts them. */
    const panel = sheet(W, H);
    for (const p of all('.pn, aside, .side')) { const [x, y, w, h] = box(p.getBoundingClientRect()); panel.fillStyle = getComputedStyle(p).backgroundColor; panel.fillRect(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h)); }
    for (const h of all('[data-ink]')) {
      panel.fillStyle = getComputedStyle(h).color;
      if ('split' in h.dataset) { const at = box(el.querySelector('.p2').getBoundingClientRect())[0] / W, two = panel.fillStyle = panel.createLinearGradient(0, 0, W, 0); two.addColorStop(at, token('--ink')); two.addColorStop(at, token('--paper')); panel.fillStyle = two; }
      setType(panel, h, box, d); setBars(panel, h, box);
    }

    /* The small print is a mask, over everything: red is ink, green is paper. */
    const text = sheet(W, H); text.fillRect(0, 0, W, H); text.globalCompositeOperation = 'lighter';
    for (const p of all('[data-text]')) { text.fillStyle = light(p) ? '#0f0' : '#f00'; setType(text, p, box, d); setBars(panel, p, box); }

    /* Cells with words in them: stray pixels keep off, and the smaller the
       type the gentler the print. */
    this.words = new Uint8Array(cols * rows); const calm = new Uint8Array(cols * rows * 4);
    for (const t of all('[data-ink], [data-text]')) {
      const [x, y, w, h] = box(t.getBoundingClientRect()), v = 255 * clamp((130 - parseFloat(getComputedStyle(t).fontSize)) / 112);
      const each = (pad, put) => { for (let j = Math.floor(Math.max(0, y - pad) / c); j <= Math.min(rows - 1, (y + h + pad) / c); j++) for (let i = Math.floor(Math.max(0, x - pad) / c); i <= Math.min(cols - 1, (x + w + pad) / c); i++) put(j * cols + i); };
      each(0, (k) => { this.words[k] = 1; }); each(c / 2, (k) => { calm[k * 4] = Math.max(calm[k * 4], v); });
    }

    this.rect = [0, 0, 1, 1]; this.cells = new Uint8Array(cols * rows * 4).fill(4);
    if (img) {
      const [x, y, w, h] = (small ? cv.dataset.fitm : cv.dataset.fit).split(',').map(Number), high = small && !el.classList.contains('hero') ? W * 1.18 : H;
      const s = Math.min(W * w / img.width, high * h / img.height);
      this.rect = [W * x - img.width * s / 2, high * y - img.height * s / 2, img.width * s, img.height * s];
    }
    const tone = this.sort();
    this.free();
    this.layers = [texture(panel.canvas), texture(img || sheet(1, 1).canvas, { mip: true }), texture(tone, { near: true, w: cols * SUB, h: rows * SUB }), texture(text.canvas, { masks: true }), texture(calm, { w: cols, h: rows }), texture(this.cells, { near: true, w: cols, h: rows })];
    this.print(performance.now(), 0, H); el.classList.add('inked');
  }

  /* Reads the shell in cells. Returns, for each character in a cell: how light
     it is, which character that makes, and whether there is any shell there.
     Keeps, for each cell: how covered it is, how close to the shell, and the
     colour of its pixel. */
  sort() {
    const { cols, rows, c, rect, img, cells } = this, w = cols * SUB, h = rows * SUB, q = c / SUB, n = cols * rows;
    const cover = this.cover = new Float32Array(n), close = this.close = new Float32Array(n), tone = new Uint8Array(w * h * 4);
    if (!img) return tone;
    const g = sheet(w, h); g.imageSmoothingQuality = 'high'; g.drawImage(img, ...rect.map((v) => v / q));
    const px = g.getImageData(0, 0, w, h).data, sum = new Float32Array(n * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const e = (y * w + x) * 4, k = Math.floor(y / SUB) * cols + Math.floor(x / SUB), a = px[e + 3] / 255, light = (px[e] * .3 + px[e + 1] * .59 + px[e + 2] * .11) / 255;
      cover[k] += a / (SUB * SUB); for (let i = 0; i < 3; i++) sum[k * 3 + i] += px[e + i] * a / (SUB * SUB);
      tone[e] = light * 255; tone[e + 1] = Math.min(RAMP.length - 1, light ** 1.25 * RAMP.length + hash(x, y) * 2.4); tone[e + 3] = a < .42 ? 0 : 255;
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      for (let b = Math.max(0, j - 2); b <= Math.min(rows - 1, j + 2); b++) for (let a = Math.max(0, i - 3); a <= Math.min(cols - 1, i + 3); a++) close[k] = Math.max(close[k], cover[b * cols + a] * (Math.abs(a - i) + Math.abs(b - j) < 2 ? 1 : .5));
      const own = cover[k] > .5 && hash(i + 7, j + 3) < .45, pixel = PIXELS[Math.floor(noise(i * .45 + 5, j * .8 + 40) * 1.5 * PIXELS.length + hash(i, j) * 1.6) % PIXELS.length];
      for (let m = 0; m < 3; m++) cells[k * 4 + m] = own ? Math.round(sum[k * 3 + m] / cover[k] / 42) * 42 : pixel[m];
    }
    return tone;
  }

  /* Decides what each cell shows: 0 engraving, 1 characters, 2 halftone,
     3 pixel, 4 nothing. */
  decay(T) {
    const { cols, rows, c, cells, cover, close, words, rect, pointer, heal } = this, redacted = this.cut === 'redacted';
    const reach = ((redacted ? 90 : 210) * this.d) ** 2, cure = heal * (redacted ? .5 : 1.1);
    for (let j = 0, k = 0; j < rows; j++) for (let i = 0; i < cols; i++, k++) {
      if (!close[k]) continue;
      const across = (i * c - rect[0]) / rect[2], fine = noise(i * .9 + T * 1.7, j * .9 + 11);
      let v = noise(i * .21 + 3, j * .33 + T) * .72 + fine * .38;
      v += this.cut === 'spire' ? .42 - across * .95 : redacted ? .5 : Math.abs(across - .5) * .3 - .1;
      if (cure > .01) v -= cure * Math.exp(-(((i + .5) * c - pointer[0]) ** 2 + ((j + .5) * c - pointer[1]) ** 2) / reach);
      if (cover[k] >= .02) cells[k * 4 + 3] = v <= .6 ? 0 : fine > .72 && !words[k] ? 3 : fine < .33 ? 2 : 1;
      else cells[k * 4 + 3] = !words[k] && v > (close[k] > .6 ? .62 : close[k] > .05 ? .74 : 9) && noise(i * .55 + 20, j * .55 + T) > (redacted ? .6 : .5) ? 3 : 4;
    }
  }

  /* Prints the rows of pixels from `top` to `end`: by default, what is on
     screen. */
  print(now, top = -this.box.getBoundingClientRect().top * this.d, end = top + innerHeight * this.d) {
    const { width: W, height: H } = this.cv, { d, c, rect, layers } = this;
    top = Math.floor(clamp(top, 0, H)); end = Math.ceil(clamp(end, 0, H));
    if (!layers.length || end <= top) return;
    this.heal += (this.over - this.heal) * .18;
    this.glitch += this.link ? (.3 - this.glitch) * .12 : -this.glitch * .3;
    this.decay(still ? 3 : now / 9000);

    if (canvas.width < W || canvas.height < H) { canvas.width = Math.max(canvas.width, W); canvas.height = Math.max(canvas.height, H); }
    const strip = ramp(c / SUB);
    [...layers, strip].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.activeTexture(gl.TEXTURE0 + LAYERS.indexOf('uCell')); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.cols, this.rows, gl.RGBA, gl.UNSIGNED_BYTE, this.cells);
    gl.uniform2f(U.R, W, H); gl.uniform4f(U.uRect, ...rect); gl.uniform1f(U.D, d); gl.uniform1f(U.C, c);
    gl.uniform1f(U.T, still ? 4.2 : now / 1000 % 900); gl.uniform1f(U.uKick, press.kick);
    gl.uniform2f(U.uPointer, ...this.pointer); gl.uniform1f(U.uHeal, this.heal); gl.uniform1f(U.uReach, 190 * d);
    gl.uniform4fv(U['uLink[0]'], this.lines); gl.uniform1f(U.uGlitch, this.glitch); gl.uniform3f(U.uType, ...this.type); gl.uniform3f(U.uBack, ...this.back);
    gl.uniform1f(U.uRedact, this.cut === 'redacted' ? 1 : 0); gl.uniform1f(U.uWide, Math.min(1, .5 + W / d / 2400));
    gl.uniform1f(U.uLod, this.img ? Math.max(0, Math.log2(this.img.width / rect[2])) : 0);
    gl.viewport(0, 0, W, H); gl.scissor(0, H - end, W, end - top);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.out.drawImage(canvas, 0, canvas.height - H + top, W, end - top, 0, top, W, end - top);
  }
}
