// The dice, the metal tray and the board you touch. Ported from src\WordTumble\Rendering.
'use strict';

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = c => `rgb(${c.map(v => Math.round(255 * Math.min(1, Math.max(0, v)))).join(' ')})`;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (from, to, x) => { const t = clamp((x - from) / (to - from), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

function chance(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) >>> 0;
  h = Math.imul(h ^ h >>> 13, 1274126177) >>> 0;
  return ((h ^ h >>> 16) & 0xFFFFFF) / 0xFFFFFF;
}
/** Soft random bumps, 0 to 1. */
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  return (chance(ix, iy) * (1 - fx) + chance(ix + 1, iy) * fx) * (1 - fy) + (chance(ix, iy + 1) * (1 - fx) + chance(ix + 1, iy + 1) * fx) * fy;
}
function picture(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), image = g.createImageData(size, size), d = image.data;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const p = paint((x + 0.5) / size, (y + 0.5) / size);
    if (p) { d[i] = p[0] * 255; d[i + 1] = p[1] * 255; d[i + 2] = p[2] * 255; d[i + 3] = p[3] * 255; }
  }
  g.putImageData(image, 0, 0);
  return c;
}

// ---- Colours ---------------------------------------------------------------------------------------------------------

const LOOK = { accent: '#b0125b', second: '#0b6fa8', ink: '#0b2233', cycle: [1, 1, 1], offset: [0, 0.38, 0.55], vivid: 0.85 };
/** The dice colour at a point in the rainbow. */
const rainbow = p => LOOK.cycle.map((c, i) => 0.5 + 0.5 * Math.cos(TAU * (p * c + LOOK.offset[i])));

// ---- Dice ------------------------------------------------------------------------------------------------------------

const PHASES = 12;
/** One prismatic sphere. The middle stays pale and pearly so that the dark letter always stands out. */
function sphere(phase, pixels) {
  return picture(pixels, (u, v) => {
    const x = (u * 2 - 1) * 1.02, y = (v * 2 - 1) * 1.02, r2 = x * x + y * y, r = Math.sqrt(r2);
    const cover = clamp((1 - r) * pixels / 2 / 1.02 + 0.5, 0, 1);
    if (cover <= 0) return null;
    const z = Math.sqrt(Math.max(0, 1 - r2));
    // Colour bands like oil on water: tighter towards the edge, bent by a slow swirl.
    const film = phase + 1.15 * (1 - z) + 0.28 * x - 0.20 * y + 0.55 * (noise(x * 1.7 + 5 + phase * 2, y * 1.7 + 9) - 0.5);
    const colour = rainbow(film);
    let c = mix(colour.map(k => 0.977 + k * 0.02), mix(colour, [1, 1, 1], 0.12), LOOK.vivid * (0.17 + 0.83 * smooth(0.42, 0.93, r)));
    // A soft second rainbow where light gathers after passing through, opposite the lamp.
    const through = Math.exp(-(((r - 0.80) / 0.10) ** 2)) * smooth(0.15, 0.95, (x * 0.55 + y * 0.83) / Math.max(r, 0.01));
    if (through > 0.01) c = mix(c, rainbow(film * 1.8 + 0.4).map(k => k * 0.45 + 0.6), 0.75 * through);
    // Round it off, then add the lamp: a curved window near the top left and a small crisp dot, both clear of the letter.
    const light = (0.90 + 0.16 * (-0.45 * x - 0.65 * y + 0.6 * z)) * (1 - 0.55 * smooth(0.90, 1, r)) * (1 - 0.16 * smooth(0.2, 1, y) * smooth(0.5, 0.9, r));
    const lamp = 0.92 * smooth(0.085, 0.05, Math.abs(r - 0.80)) * smooth(0.62, 0.48, Math.abs(Math.atan2(y, x) - Math.atan2(-0.8, -0.6))) + Math.exp(-((x - 0.50) ** 2 + (y + 0.66) ** 2) * 420);
    c = mix(c.map(k => k * light), [1, 1, 1], clamp(lamp, 0, 1));
    return [c[0], c[1], c[2], cover];
  });
}

class DiceArt {
  constructor() { this.ready = []; }
  /** Made when first wanted; the rest follow quietly, so a spin does not stutter. */
  frame(phase) {
    const k = Math.floor((phase - Math.floor(phase)) * PHASES) % PHASES;
    return this.ready[k] ??= sphere(k / PHASES, 200);
  }
  fill() {
    const k = Array.from({ length: PHASES }, (_, i) => i).find(i => !this.ready[i]);
    if (k === undefined) return;
    this.frame((k + 0.5) / PHASES);
    setTimeout(() => this.fill(), 30);
  }
}

// ---- The tray --------------------------------------------------------------------------------------------------------

const SILVER = [0.86, 0.88, 0.92], SHINE = 0.7;

// The room reflected in the metal, looked up by which way the surface tilts.
const MAP = 256, SHARP = new Float32Array(MAP * MAP), SOFT = new Float32Array(MAP * MAP), GLINT = new Float32Array(MAP * MAP);
for (let j = 0; j < MAP; j++) for (let i = 0; i < MAP; i++) {
  let nx = (i + 0.5) / MAP * 2 - 1, ny = (j + 0.5) / MAP * 2 - 1, l = nx * nx + ny * ny;
  if (l > 0.98) { const k = Math.sqrt(0.98 / l); nx *= k; ny *= k; l = 0.98; }
  const nz = Math.sqrt(1 - l), rx = 2 * nz * nx, ry = 2 * nz * ny, at = j * MAP + i;
  const lamp = smooth(0.42, 0.22, Math.abs(rx + 0.42)) * smooth(0.34, 0.2, Math.abs(ry + 0.55));
  SHARP[at] = 0.66 - 0.32 * ry + 0.62 * lamp + 0.34 * smooth(0.16, 0.05, Math.abs(ry - 0.52 - rx * 0.2)) - 0.22 * smooth(0.28, 0.08, Math.abs(ry - 0.24));
  SOFT[at] = 0.70 - 0.26 * ry - 0.16 * rx;
  GLINT[at] = Math.exp(-((nx + 0.30) ** 2 + (ny + 0.40) ** 2) * 42);
}

/** The tray, lit pixel by pixel. The shape is worked out once; the light is redone for each angle, so reflections slide across the metal. */
class Tray {
  constructor(cells, px, rim) {
    const count = px * px, k0 = rim / 0.4;      // the frame keeps its shape when it is slimmer
    this.px = px;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = px;
    this.g = this.canvas.getContext('2d');
    this.image = this.g.createImageData(px, px);
    const s = this.s = new Float32Array(count * 4);        // tilt x, tilt y, shade, cover
    const span = cells + 2 * rim, half = span / 2, corner = 0.5, texel = span / px;
    for (let py = 0, i = 0; py < px; py++) for (let qx = 0; qx < px; qx++, i += 4) {
      const x = (qx + 0.5) * texel - half, y = (py + 0.5) * texel - half;
      const dx = Math.abs(x) - (half - corner), dy = Math.abs(y) - (half - corner), ox = Math.max(dx, 0), oy = Math.max(dy, 0), len = Math.hypot(ox, oy);
      const inside = corner - len - Math.min(Math.max(dx, dy), 0);
      const cover = clamp(inside / texel + 0.5, 0, 1);
      if (!cover) continue;
      const ex = len > 1e-6 ? ox / len * Math.sign(x) : dx > dy ? Math.sign(x) : 0, ey = len > 1e-6 ? oy / len * Math.sign(y) : dx > dy ? 0 : Math.sign(y);
      let nx = 0, ny = 0, shade = 1;
      if (inside < 0.14 * k0) { const k = 0.85 * (1 - inside / (0.14 * k0)); nx = ex * k; ny = ey * k; }
      else if (inside > rim - 0.16 * k0 && inside < rim - 0.04 * k0) { const k = Math.sin((inside - rim + 0.16 * k0) / (0.12 * k0) * Math.PI) * 0.8; nx = -ex * k; ny = -ey * k; shade = 0.9; }
      else if (inside >= rim - 0.04 * k0) {
        shade = 0.82;
        const cx = x + cells / 2, cy = y + cells / 2, wx = cx - Math.floor(cx) - 0.5, wy = cy - Math.floor(cy) - 0.5, r = Math.hypot(wx, wy);
        if (cx >= 0 && cy >= 0 && cx < cells && cy < cells) {
          if (r < 0.42) { const k = (r / 0.42) ** 1.5 * 0.8 / Math.max(r, 1e-6); nx = -wx * k; ny = -wy * k; shade = 0.42 + 0.3 * r / 0.42; }
          else if (r < 0.475) { const k = Math.sin((r - 0.42) / 0.055 * Math.PI) * 0.7 / r; nx = wx * k; ny = wy * k; shade = 0.95; }
        }
      }
      s[i] = nx; s[i + 1] = ny; s[i + 2] = shade; s[i + 3] = cover;
    }
  }

  light(degrees) {
    const { s, px } = this, out = this.image.data, a = degrees * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), [red, green, blue] = SILVER;
    for (let py = 0, i = 0, o = 0; py < px; py++) {
      const by = (py * 2 / px - 1) * 0.30;
      for (let qx = 0; qx < px; qx++, i += 4, o += 4) {
        const cover = s[i + 3];
        if (cover <= 0) continue;
        // Turn the tilt into the room's frame. A little of the position is added so flat metal shows a sheen.
        const x = s[i] + (qx * 2 / px - 1) * 0.30, y = s[i + 1] + by;
        let fx = clamp((x * cos - y * sin + 1) * 128 - 0.5, 0, MAP - 1.01), fy = clamp((x * sin + y * cos + 1) * 128 - 0.5, 0, MAP - 1.01);
        const ix = fx | 0, iy = fy | 0, at = iy * MAP + ix;
        fx -= ix; fy -= iy;
        const a0 = (1 - fx) * (1 - fy), a1 = fx * (1 - fy), a2 = (1 - fx) * fy, a3 = fx * fy;
        const sharp = SHARP[at] * a0 + SHARP[at + 1] * a1 + SHARP[at + MAP] * a2 + SHARP[at + MAP + 1] * a3;
        const soft = SOFT[at] * a0 + SOFT[at + 1] * a1 + SOFT[at + MAP] * a2 + SOFT[at + MAP + 1] * a3;
        const glint = GLINT[at] * a0 + GLINT[at + 1] * a1 + GLINT[at + MAP] * a2 + GLINT[at + MAP + 1] * a3;
        const shade = s[i + 2], lit = (soft + (sharp - soft) * SHINE) * 1.16 * shade, add = glint * 0.75 * SHINE * shade * cover;
        const total = Math.min(1, cover + add * 0.6), k = 255 / Math.max(total, 1e-3);
        out[o] = (red * lit * cover + add) * k;
        out[o + 1] = (green * lit * cover + add) * k;
        out[o + 2] = (blue * lit * cover + add) * k;
        out[o + 3] = total * 255;
      }
    }
    this.g.putImageData(this.image, 0, 0);
  }
}

// ---- The board -------------------------------------------------------------------------------------------------------

const FACE = '900 100px "SF Pro Rounded", ui-rounded, -apple-system, "Segoe UI Black", "Arial Black", system-ui, sans-serif';
const SHAKE = 1.25, BLEED = 14;      // the canvas reaches a little past its box, for shadows and points flying off
/** One die on its own, for buttons and headings: a letter, a number, or dots when given a count. */
function loneDie(art, text, phase, dots = 0) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), s = c.width = c.height = 132, r = s / 2 - 5;
  g.drawImage(art.frame(phase), s / 2 - r, s / 2 - r, r * 2, r * 2);
  g.fillStyle = LOOK.ink;
  if (dots) {
    const d = 21, at = [[[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]]][dots - 1];
    for (const [x, y] of at) { g.beginPath(); g.arc(s / 2 + x * d, s / 2 + y * d, 10.5, 0, TAU); g.fill(); }
  } else {
    g.font = FACE.replace('100px', text.length > 1 ? '62px' : '78px');
    g.textAlign = 'center';
    g.strokeStyle = 'rgb(255 255 255 / .5)';
    g.lineWidth = 6;
    g.lineJoin = 'round';
    const y = s / 2 + g.measureText('H').actualBoundingBoxAscent / 2;
    g.strokeText(text, s / 2, y);
    g.fillText(text, s / 2, y);
  }
  c.setAttribute('aria-hidden', 'true');
  return c;
}

/** Tracing words by dragging, tapping or typing, spinning, and the animations. It knows nothing about scoring. */
class BoardView {
  constructor(box) {
    this.box = box;
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = `position:absolute;left:-${BLEED}px;top:-${BLEED}px;pointer-events:none`;   // it overlaps its neighbours, so it must not take their taps
    box.append(this.canvas);
    this.g = this.canvas.getContext('2d');
    Object.assign(this, { board: null, rim: 0.24, fingers: new Map(), twist: null, upright: true, hidden: false, canPlay: false, typed: '', path: [], byTouch: false,
      dragging: false, angle: 0, target: 0, speed: 0, lit: [], shown: [], flash: null, pops: [], shakeStart: -10, tumble: [], onWord: () => {}, onEnter: () => {}, onAdd: () => {}, onTouch: () => {}, onTwist: () => {}, width: 0, height: 0 });
    this.shadow = picture(48, (u, v) => [0, 0, 0, 0.62 * smooth(1, 0.35, Math.hypot(u - 0.5, v - 0.5) * 2)]);
    this.art = new DiceArt();
    setTimeout(() => this.art.fill(), 400);
    new ResizeObserver(() => this.resize()).observe(box);
    box.addEventListener('pointerdown', e => {
      e.preventDefault();
      try { box.setPointerCapture(e.pointerId); } catch { }
      if (this.fingers.size > 1) return;
      if (!this.fingers.size && !this.twist) { this.onTouch(); this.before = { path: this.path, byTouch: this.byTouch, typed: this.typed }; }
      this.fingers.set(e.pointerId, this.spot(e));
      if (this.fingers.size === 2) this.startTwist(); else this.press(this.spot(e));
    });
    box.addEventListener('pointermove', e => {
      if (!this.fingers.has(e.pointerId)) return;
      this.fingers.set(e.pointerId, this.spot(e));
      if (this.twist) this.follow();
      else for (const m of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) this.drag(this.spot(m));
    });
    const lift = (e, cancelled) => {
      if (!this.fingers.delete(e.pointerId)) return;
      if (this.twist) { this.endTwist(); if (!this.fingers.size) this.twist = null; }
      else if (cancelled) { if (this.dragging) this.clear(); }
      else this.release();
    };
    box.addEventListener('pointerup', e => lift(e, false));
    box.addEventListener('pointercancel', e => lift(e, true));
    box.addEventListener('touchstart', e => e.preventDefault(), { passive: false });      // no magnifier, no double-tap zoom
  }
  spot(e) { const r = this.box.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  resize() {
    const w = this.box.clientWidth, h = this.box.clientHeight, dpr = Math.min(3, devicePixelRatio || 1);
    if (!w || !h || w === this.width && h === this.height && dpr === this.dpr) return;
    Object.assign(this, { width: w, height: h, dpr });
    this.canvas.width = Math.round((w + 2 * BLEED) * dpr);
    this.canvas.height = Math.round((h + 2 * BLEED) * dpr);
    this.canvas.style.width = w + 2 * BLEED + 'px';
    this.canvas.style.height = h + 2 * BLEED + 'px';
    this.fine = null;
    this.draw();
  }

  // ---- Appearance
  /** Width of the frame, in dice. A slimmer frame leaves more room for the dice. */
  setRim(rim) { if (rim !== this.rim) { this.rim = rim; this.fine = this.coarse = null; this.draw(); } }
  setUpright(on) { this.upright = on; this.draw(); }
  setHidden(on) { this.hidden = on; this.draw(); }

  // ---- Where things are
  get unit() {
    const a = this.angle * Math.PI / 180, reach = Math.max(1, (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a))) * 0.94);
    return Math.max(8, Math.min(this.width, this.height) * 0.99 / ((this.board?.size ?? 4) + 2 * this.rim) / reach);
  }
  centre(cell) {
    const n = this.board.size, x = cell % n - (n - 1) / 2, y = Math.floor(cell / n) - (n - 1) / 2, a = this.angle * Math.PI / 180, u = this.unit;
    return { x: this.width / 2 + (x * Math.cos(a) - y * Math.sin(a)) * u, y: this.height / 2 + (x * Math.sin(a) + y * Math.cos(a)) * u };
  }
  /** The die under a point. When dragging, corners are left out, so diagonal strokes do not clip the dice in between. */
  cellAt(p, reach) {
    const u = this.unit;
    for (let i = 0; i < this.board.faces.length; i++) { const c = this.centre(i); if (Math.hypot(p.x - c.x, p.y - c.y) < reach * u) return i; }
    return -1;
  }

  deal(board, shake) {
    if (this.board?.size !== board.size) this.fine = this.coarse = null;
    Object.assign(this, { board, tumble: board.faces.map(() => Math.random()), typed: '', path: [], flash: null, lit: [], shown: [], pops: [], angle: 0, target: 0, speed: 0, shakeStart: shake && !this.still ? this.now : -10 });
    this.fine?.light(0);
    this.onWord('', true);
    this.go();
  }
  get now() { return performance.now() / 1000; }

  // ---- Marks on the dice
  light(cells) { this.lit = [...cells]; this.go(); }
  showTrace(path) { this.shown = path; this.go(); }
  flashPath(path, colour) { this.flash = { path, colour, start: this.now }; this.go(); }
  pop(path, text, big) { if (path.length) { this.pops.push({ at: this.centre(path.at(-1)), text, big, start: this.now }); this.go(); } }

  // ---- Typing, for a keyboard
  type(c) {
    if (!this.canPlay || this.typed.length >= 40) return;
    if (this.byTouch) this.clear();
    this.typed += c.toUpperCase();
    this.retrace();
  }
  backspace() {
    if (!this.typed || !this.canPlay) return;
    if (this.byTouch && this.path?.length) { this.setPath(this.path.slice(0, -1)); return; }
    this.typed = this.typed.slice(0, -1);
    this.retrace();
  }
  retrace() {
    this.path = this.board.trace(this.typed, this.path);
    this.shown = [];
    this.onWord(this.typed, this.path !== null);
    this.go();
  }
  clear() {
    Object.assign(this, { typed: '', path: [], byTouch: false, dragging: false });
    this.onWord('', true);
    this.go();
  }
  enter() {
    if (!this.typed || !this.canPlay) return;
    const word = this.typed, path = this.path ?? [];
    this.clear();
    this.onEnter(word, path);
  }

  // ---- Touch
  setPath(path) {
    const longer = path.length > (this.path?.length ?? 0);
    Object.assign(this, { byTouch: true, path, shown: [], typed: this.board.spell(path) });
    this.onWord(this.typed, true);
    if (longer) this.onAdd(this.typed.length);
    this.go();
  }
  press(p) {
    const cell = this.board && this.canPlay ? this.cellAt(p, 0.5) : -1;
    if (cell < 0) return;
    Object.assign(this, { dragging: true, moved: false, from: p, again: false });
    const path = this.byTouch && this.path ? this.path : [], at = path.indexOf(cell);
    if (at >= 0 && at === path.length - 1) this.again = path.length > 1;      // tapping the last die once more enters the word
    else if (at >= 0) this.setPath(path.slice(0, at + 1));
    else if (path.length && this.board.touching(path.at(-1), cell)) this.setPath([...path, cell]);
    else { this.path = []; this.setPath([cell]); }
  }
  drag(p) {
    if (!this.dragging || !this.canPlay) return;
    // Follow the whole stroke, so a quick drag does not skip a die.
    const dx = p.x - this.from.x, dy = p.y - this.from.y, steps = Math.max(1, Math.floor(Math.hypot(dx, dy) / (this.unit * 0.15)));
    for (let i = 1; i <= steps; i++) this.over({ x: this.from.x + dx * i / steps, y: this.from.y + dy * i / steps });
    this.from = p;
  }
  over(p) {
    const path = this.path, cell = path?.length ? this.cellAt(p, 0.38) : -1;
    if (cell < 0 || cell === path.at(-1)) return;
    if (path.length > 1 && cell === path.at(-2)) { this.moved = true; this.setPath(path.slice(0, -1)); }
    else if (!path.includes(cell) && this.board.touching(path.at(-1), cell)) { this.moved = true; this.setPath([...path, cell]); }
  }
  release() {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.moved ? this.path?.length > 1 : this.again) this.enter();
  }

  // ---- Spinning: two fingers twist the board. One finger never moves it, so spelling cannot spin it by accident.
  between() { const [a, b] = [...this.fingers.values()]; return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; }
  startTwist() {
    // The first finger had begun a word: put back what was there before.
    Object.assign(this, this.before, { dragging: false, shown: [] });
    this.onWord(this.typed, this.path !== null);
    this.twist = { last: this.between(), turned: 0, from: Math.round(this.target / 90) * 90, live: this.canPlay };
    this.speed = 0;
    this.go();
  }
  follow() {
    if (!this.twist.live || this.fingers.size < 2) return;
    const now = this.between();
    this.twist.turned += ((now - this.twist.last + 540) % 360) - 180;      // the short way round
    this.twist.last = now;
    if (!this.still) this.target = this.twist.from + this.twist.turned;
    this.go();
  }
  /** Settles on the next side in the direction of the twist. A small wobble goes back. */
  endTwist() {
    if (!this.twist.live) return;
    this.twist.live = false;
    const { from, turned } = this.twist, far = Math.abs(turned);
    if (far >= 18) this.onTwist();
    this.target = from + (far < 18 ? 0 : Math.sign(turned) * Math.max(1, Math.round(far / 90))) * 90;
    this.go();
  }

  /** Spins by quarter turns, for the arrow keys. */
  turn(quarters) { this.target = Math.round(this.target / 90 + quarters) * 90; this.go(); }

  // ---- Animation
  go() { if (!this.running) { this.running = true; this.last = this.now; requestAnimationFrame(() => this.step()); } }
  step() {
    const now = this.now, dt = Math.min(0.05, now - this.last);
    this.last = now;
    let turning = false;
    if (this.still) { if (this.angle !== this.target) { this.angle = this.target %= 360; this.fine?.light(this.angle); } this.speed = 0; }
    else if (this.twist?.live) { turning = true; this.angle += (this.target - this.angle) * Math.min(1, dt * 30); }      // under the fingers
    else if (Math.abs(this.target - this.angle) > 0.05 || Math.abs(this.speed) > 1) {
      // A spring pulls towards the resting side; steps are small so it stays steady at low frame rates.
      for (let i = 0; i < 5; i++) { this.speed += ((this.target - this.angle) * 70 - this.speed * 13) * dt / 5; this.angle += this.speed * dt / 5; }
      turning = !(Math.abs(this.target - this.angle) < 0.05 && Math.abs(this.speed) < 1);
      if (!turning) { this.angle = this.target %= 360; this.speed = 0; this.fine?.light(this.angle); }
    }
    if (turning) { this.coarse ??= new Tray(this.board.size, 300, this.rim); this.coarse.light(this.angle); }
    this.quick = turning;
    this.pops = this.pops.filter(p => now - p.start < 1.3);
    if (this.flash && now - this.flash.start > 0.7) this.flash = null;
    this.draw();
    if (turning || now - this.shakeStart < SHAKE + 0.1 || this.pops.length || this.flash || this.lit.length && !this.still) requestAnimationFrame(() => this.step());
    else this.running = false;
  }

  draw() {
    if (!this.board || !this.art || !this.width) return;
    const g = this.g, { size: n, faces } = this.board, unit = this.unit, now = this.now, shake = clamp((now - this.shakeStart) / SHAKE, 0, 1), path = this.path ?? [], theme = LOOK;
    if (!this.fine) {
      const px = Math.min(1100, Math.round(Math.min(this.width, this.height) * Math.min(this.dpr, 2.5)));
      this.fine = new Tray(n, px, this.rim);
      this.fine.light(this.angle);
      this.coarse ??= new Tray(n, 300, this.rim);
    }
    g.setTransform(this.dpr, 0, 0, this.dpr, BLEED * this.dpr, BLEED * this.dpr);
    g.clearRect(-BLEED, -BLEED, this.width + 2 * BLEED, this.height + 2 * BLEED);
    const side = unit * (n + 2 * this.rim);
    g.save();
    g.translate(this.width / 2, this.height / 2);
    g.rotate(this.angle * Math.PI / 180);
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.quick && this.coarse ? this.coarse.canvas : this.fine.canvas, -side / 2, -side / 2, side, side);
    g.restore();

    if (this.shown.length) this.trail(this.shown, theme.second, unit, 1);
    if (this.flash) this.trail(this.flash.path, this.flash.colour, unit, 1 - (now - this.flash.start) / 0.7);
    this.trail(path, theme.accent, unit, 1);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = FACE;
    const cap = this.cap ??= g.measureText('H').actualBoundingBoxAscent || 71;
    for (let i = 0; i < faces.length; i++) {
      const p = this.centre(i), tumble = this.tumble[i];
      let face = faces[i], r = unit * 0.43, lean = this.upright ? 0 : this.angle, phase = tumble * 0.35 + (i % n + Math.floor(i / n)) * 0.055 + this.angle / 240;
      const own = clamp((shake - 0.25 * tumble) / 0.75, 0, 1);
      if (own < 1) {
        // Rattling in the tray: jump about, show other faces, then drop into place.
        const wild = (1 - own) ** 2, k = now * (11 + 7 * tumble) + i;
        p.x += Math.sin(k * 1.3) * unit * 0.55 * wild;
        p.y += Math.cos(k * 1.7) * unit * 0.55 * wild - Math.abs(Math.sin(own * 9)) * unit * 0.25 * wild;
        lean += 540 * wild * (tumble - 0.5);
        phase += wild * 2;
        if (own < 0.8) face = Board.dice[(i + Math.floor(now * 14)) % 25][Math.floor(now * 14 + i) % 6];
        r *= 1 + 0.12 * wild;
      }
      const picked = path.includes(i), flashed = this.flash?.path.includes(i), lit = this.lit.includes(i), shown = this.shown.includes(i);
      if (picked) r *= 1.07;
      g.drawImage(this.shadow, p.x - r * 1.12, p.y - r * 0.94, r * 2.36, r * 2.36);
      if (picked || flashed || lit || shown) {
        const pulse = lit && !picked && !this.still ? 0.5 + 0.5 * Math.sin(now * 5) : 1;
        g.globalAlpha = 0.35 + 0.65 * pulse;
        g.fillStyle = picked ? theme.accent : flashed ? this.flash.colour : lit ? '#ffd23a' : theme.second;
        g.beginPath();
        g.arc(p.x, p.y, r * (1.12 + 0.05 * pulse), 0, TAU);
        g.fill();
        g.globalAlpha = 1;
      }
      g.drawImage(this.art.frame(phase), p.x - r * 1.02, p.y - r * 1.02, r * 2.04, r * 2.04);
      if (this.hidden) continue;
      const text = face === 'QU' ? 'Qu' : face, scale = r * 0.0128 * (text.length > 1 ? 0.78 : 1);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(lean * Math.PI / 180);
      g.scale(scale, scale);
      g.strokeStyle = 'rgb(255 255 255 / .5)';
      g.lineWidth = 8;
      g.lineJoin = 'round';
      g.strokeText(text, 0, cap / 2);
      g.fillStyle = theme.ink;
      g.fillText(text, 0, cap / 2);
      // When letters turn with the board, a bar shows which way up M, W, N and Z are.
      if (!this.upright && 'MWNZ'.includes(face)) g.fillRect(-32, cap / 2 + 9, 64, 9);
      g.restore();
    }
    for (const p of this.pops) this.drawPop(p, now, unit);
  }

  trail(path, colour, unit, opacity) {
    if (path.length < 2) return;
    const g = this.g;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    path.forEach((c, i) => { const p = this.centre(c); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
    for (const [c, w, o] of [[colour, 0.34, 0.35], [colour, 0.20, 1], ['#fff', 0.06, 0.8]]) { g.globalAlpha = o * opacity; g.strokeStyle = c; g.lineWidth = w * unit; g.stroke(); }
    g.globalAlpha = 1;
  }

  drawPop(pop, now, unit) {
    const g = this.g, t = clamp((now - pop.start) / 1.3, 0, 1), rise = 1 - (1 - t) ** 3, size = clamp(unit * 0.55, 26, 52) * (pop.big ? 1.35 : 1), bits = pop.big ? 22 : 12;
    g.save();
    g.globalAlpha = Math.min(1, (1 - t) * 2.2);
    if (!this.still) for (let i = 0; i < bits; i++) {
      const a = i * TAU / bits + 0.3, d = Math.max(unit, 40) * (0.5 + 0.1 * (i * 7 % 5)) * (pop.big ? 1.9 : 1.2) * rise, x = pop.at.x + Math.cos(a) * d, y = pop.at.y + Math.sin(a) * d + unit * 0.5 * t * t, s = Math.max(9, unit * 0.16) * (1 - 0.5 * t);
      g.save();
      g.translate(x, y);
      g.fillStyle = css(rainbow(i / bits)); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, s * 0.45, 0, TAU); g.fill(); g.stroke();
      g.restore();
    }
    g.translate(clamp(pop.at.x, 30, this.width - 30), Math.max(size * 0.6, pop.at.y - unit * 0.9 * rise));
    g.rotate(-0.1);
    g.scale(size / 100, size / 100);
    g.font = FACE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 20;
    g.strokeStyle = '#fff';
    g.strokeText(pop.text, 0, 0);
    g.fillStyle = LOOK.accent;
    g.fillText(pop.text, 0, 0);
    g.restore();
  }
}

// ---- Sounds ----------------------------------------------------------------------------------------------------------

/** Small synthesized effects, made from the same recipes as on the PC. The browser allows sound only after the first touch. */
class Sounds {
  constructor() { this.enabled = true; this.made = {}; }
  wake() {
    try {
      this.audio ??= new (window.AudioContext || window.webkitAudioContext)();
      if (this.audio.state !== 'running') this.audio.resume().catch(() => {});
    } catch { }
  }
  play(name, k = 0) {
    if (!this.enabled || !this.audio || this.audio.state !== 'running') return;
    const source = this.audio.createBufferSource();
    source.buffer = this.made[name + k] ??= this.make(...Sounds.recipe(name, k));
    source.connect(this.audio.destination);
    source.start();
  }
  make(seconds, wave) {
    const rate = 22050, n = Math.floor(seconds * rate), buffer = this.audio.createBuffer(1, n, rate), d = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = clamp(wave(i / rate) * 1.4, -1, 1) * Math.min(1, (i + 1) / 60, (n - i) / 60);   // no clicks at either end
    return buffer;
  }
  static recipe(name, k) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5, 1568, 1760], tone = (hz, t) => Math.sin(TAU * hz * t);
    const bell = (hz, t, fade) => t < 0 ? 0 : (tone(hz, t) + 0.35 * tone(hz * 2, t) + 0.12 * tone(hz * 3.01, t)) * Math.exp(-t * fade);
    const run = (notes, gap, fade) => t => notes.reduce((s, hz, i) => s + bell(hz, t - i * gap, fade), 0);
    switch (name) {
      case 'pick': return [0.12, t => 0.10 * bell(scale[k], t, 34)];
      case 'good': { const tune = run(Array.from({ length: 2 + k }, (_, i) => scale[i * 2 % 10] * (i >= 5 ? 2 : 1)), 0.075, 8); return [0.55 + k * 0.09, t => 0.12 * tune(t)]; }
      case 'bonus': { const tune = run([1046.5, 1318.5, 1568, 2093], 0.07, 6); return [0.8, t => 0.10 * tune(t)]; }
      case 'bad': return [0.26, t => 0.16 * (tone(196 - 90 * t, t) + 0.5 * tone(207 - 90 * t, t)) * Math.exp(-t * 11)];
      case 'again': return [0.2, t => 0.10 * (bell(659, t, 24) + bell(659, t - 0.09, 24))];
      case 'rattle': {
        const knocks = Array.from({ length: 46 }, () => [1.12 * Math.random() ** 0.8, 900 + 1500 * Math.random(), 0.3 + 0.7 * Math.random()]);
        return [1.3, t => 0.24 * knocks.reduce((s, [at, hz, loud]) => t >= at && t < at + 0.05 ? s + loud * (tone(hz, t - at) + 0.5 * tone(hz * 2.7, t - at)) * Math.exp(-(t - at) * 130) : s, 0)];
      }
      case 'tick': return [0.07, t => 0.14 * tone(1400, t) * Math.exp(-t * 70)];
      case 'gong': return [1.9, t => 0.17 * (tone(262, t) + 0.6 * tone(393.5, t) + 0.4 * tone(527, t) + 0.25 * tone(787, t)) * Math.exp(-t * 2.4)];
      case 'hint': return [0.5, t => 0.09 * (bell(880, t, 9) + bell(1174.7, t - 0.1, 9))];
      default: { const tune = run([523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5], 0.13, 4); return [1.7, t => 0.12 * tune(t)]; }
    }
  }
}
