// The sculpted resort: ground, water, buildings and planting.
// Coordinates: metres from the map origin. x = east, z = south, y = up.
import * as T from 'three';
import D from './mapdata.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const segD = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz); };
const lineD = (p, l) => { let m = 1e9; for (let i = 1; i < l.length; i++) m = Math.min(m, segD(p, l[i - 1], l[i])); return m; };
const inside = (p, poly) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = [poly[i], poly[j]]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
const mid = p => [0, 1].map(i => p.reduce((s, q) => s + q[i], 0) / p.length);
let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

/* ---------- the shape of the ground ---------- */
export const BOX = { x0: -345, x1: 235, z0: -285, z1: 285 }; // edge of the model
const xWater = z => { const l = D.water; for (let i = 1; i < l.length; i++) if (z <= l[i][1]) { const [a, b] = [l[i - 1], l[i]]; return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]); } return l.at(-1)[0]; };
const shore = p => lineD(p, D.water) * (p[0] > xWater(p[1]) ? 1 : -1); // metres inland, negative at sea
function dem(x, z) {
  const g = D.dem, u = clamp((x - g.x0) / g.s, 0, g.h[0].length - 1.001), v = clamp((z - g.z0) / g.s, 0, g.h.length - 1.001), i = u | 0, j = v | 0;
  const e = t => t * t * (3 - 2 * t), a = e(u - i), b = e(v - j), h = g.h;
  return (h[j][i] * (1 - a) + h[j][i + 1] * a) * (1 - b) + (h[j + 1][i] * (1 - a) + h[j + 1][i + 1] * a) * b;
}
export function H(x, z) { // slopes are drawn 1.8 times steeper than life so they read at a glance
  const s = shore([x, z]);
  if (s < 0) return -Math.min(10, .5 + -s * .11);
  return Math.min(s * .07, 1.5) + smooth(s, 12, 70) * Math.max(0, dem(x, z) - 1) * 1.8;
}

/* ---------- ground picture, painted once at start ---------- */
function paint() {
  const S = 5, W = BOX.x1 - BOX.x0, L = BOX.z1 - BOX.z0, c = document.createElement('canvas');
  c.width = W * S; c.height = L * S;
  const g = c.getContext('2d'); g.setTransform(S, 0, 0, S, -BOX.x0 * S, -BOX.z0 * S); g.lineJoin = g.lineCap = 'round';
  const poly = (p, f) => { g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...q)); g.closePath(); g.fillStyle = f; g.fill(); };
  const line = (p, w, f) => { g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...q)); g.lineWidth = w; g.strokeStyle = f; g.stroke(); };
  const blobs = (n, cols, r0, r1, a) => { g.globalAlpha = a; for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.beginPath(); g.ellipse(BOX.x0 + rnd() * W, BOX.z0 + rnd() * L, r0 + rnd() * r1, r0 + rnd() * r1, rnd() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; };
  g.fillStyle = '#5da83f'; g.fillRect(BOX.x0, BOX.z0, W, L);
  blobs(1500, ['#4b9638', '#6cb84a', '#7cc255', '#3f8a35'], 2, 9, .35);
  const col = { fairway: '#93d556', green: '#b7ec74', tee: '#a5e065', bunker: '#ffe9b0' };
  for (const k in col) for (const q of D.golf.filter(q => q.k === k)) { poly(q.p, col[k]); if (k === 'bunker') line([...q.p, q.p[0]], 1, '#d8b878'); }
  // sand, then sea floor by depth
  poly([...D.water, ...[...D.inland].reverse()], '#ffe3a6');
  line(D.inland, 5, '#e9cf8c'); line(D.inland.map(p => [p[0] + 3, p[1]]), 3, '#86b356');
  g.save(); g.beginPath(); [[-2000, -2000], ...D.water, [-2000, 2000]].forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...q)); g.clip();
  g.fillStyle = '#0c7f95'; g.fillRect(BOX.x0, BOX.z0, W, L);
  for (const [w, f] of [[150, '#138fa3'], [112, '#1ba6b4'], [78, '#35bfc4'], [48, '#66d6d0'], [24, '#a9ebdc'], [8, '#fff0c4']]) line(D.water, w, f);
  blobs(70, ['#0b6f80'], 2, 8, .3);
  g.restore(); line(D.water, 2.4, '#ffffff'); line(D.water.map(p => [p[0] - 9, p[1]]), 1.2, '#ffffffbb');
  // paved areas, with a darker lip so they read from above
  for (const p of D.decks) { g.shadowColor = '#0006'; g.shadowBlur = 14; poly(p, '#f3dfbd'); g.shadowBlur = 0; }
  for (const p of D.parking) poly(p, '#a5a3a0');
  poly(D.arrival, '#d99a6c'); line([...D.arrival, D.arrival[0]], .8, '#b87548');
  for (const p of D.roads) line(p, 8, '#7f9a5e'); for (const p of D.roads) line(p, 6.4, '#a9a7a3');
  for (const p of D.paths) line(p, 4.4, '#c79e68'); for (const p of D.paths) line(p, 3.2, '#ffedc8');
  poly(D.court, '#2f7fd0'); line([...D.court, D.court[0]], .5, '#fff'); g.fillStyle = '#ffffff';
  // soft contact shade under buildings
  g.shadowColor = '#12301088'; g.shadowBlur = 26;
  for (const b of D.buildings) poly(b.p, '#6a7a48');
  for (const b of D.blocks) { g.save(); g.translate(...b.c); g.rotate(b.a * Math.PI / 180); g.fillStyle = '#c9b48c'; g.fillRect(-b.w / 2, -b.d / 2, b.w, b.d); g.restore(); }
  g.shadowBlur = 0;
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

/* ---------- a small kit of parts ---------- */
const C = Object.fromEntries(Object.entries({
  wall: '#f3d9ac', wall2: '#e9c78f', white: '#fff6e6', stone: '#b9a68a', wood: '#7d4d2b', dark: '#4c3222', glass: '#2b5a68', tile: '#ffffff', grey: '#b3aaa6', thatch: '#e2bd76', slab: '#efe6d6', pool: '#19b4e0', deck: '#f3dfbd', rail: '#fffaf0', blue: '#2d7fc0', floor: '#d9b98a'
}).map(([k, v]) => [k, new T.Color(v)]));
class Kit { // collects coloured triangles; everything of one kind becomes a single mesh
  constructor() { this.v = []; this.c = []; this.t = []; }
  tri(a, b, c, col, uv) { this.v.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.c.push(col.r, col.g, col.b); this.t.push(...(uv ?? [0, 0, 0, 0, 0, 0])); }
  quad(a, b, c, d, col, uv) { this.tri(a, b, c, col, uv && [...uv[0], ...uv[1], ...uv[2]]); this.tri(a, c, d, col, uv && [...uv[0], ...uv[2], ...uv[3]]); }
  mesh(m) { const g = new T.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new T.Float32BufferAttribute(a, k)); f('position', this.v, 3); f('color', this.c, 3); f('uv', this.t, 2); g.computeVertexNormals(); return new T.Mesh(g, m); }
}
const solid = new Kit(), roof = new Kit(), water = new Kit();
class Frame { // local axes: u to the right, v to the back, y up from the base
  constructor(c, ang, y) { this.c = c; this.U = [Math.cos(ang), Math.sin(ang)]; this.V = [-this.U[1], this.U[0]]; this.y = y; }
  at(u, v, y) { return [this.c[0] + u * this.U[0] + v * this.V[0], this.y + y, this.c[1] + u * this.U[1] + v * this.V[1]]; }
  box(u0, u1, v0, v1, y0, y1, col, kit = solid) {
    const p = (u, v, y) => this.at(u, v, y), a = p(u0, v0, y1), b = p(u1, v0, y1), c = p(u1, v1, y1), d = p(u0, v1, y1), e = p(u0, v0, y0), f = p(u1, v0, y0), g = p(u1, v1, y0), h = p(u0, v1, y0);
    kit.quad(a, d, c, b, col); kit.quad(e, a, b, f, col); kit.quad(f, b, c, g, col); kit.quad(g, c, d, h, col); kit.quad(h, d, a, e, col);
  }
  hip(u0, u1, v0, v1, y, h, col = C.tile, o = .9) { // hipped tile roof with a timber edge
    u0 -= o; u1 += o; v0 -= o; v1 += o; this.box(u0 + .1, u1 - .1, v0 + .1, v1 - .1, y - .3, y, C.wood);
    const w = u1 - u0, d = v1 - v0, s = Math.min(w, d) / 2 * .96, um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    const r0 = w >= d ? this.at(u0 + s, vm, y + h) : this.at(um, v0 + s, y + h), r1 = w >= d ? this.at(u1 - s, vm, y + h) : this.at(um, v1 - s, y + h);
    const a = this.at(u0, v0, y), b = this.at(u1, v0, y), c = this.at(u1, v1, y), e = this.at(u0, v1, y), n = Math.hypot(s, h);
    if (w >= d) { const q = (x, z, i, j) => roof.quad(x, z, i, j, col, [[0, 0], [w, 0], [w - s, n], [s, n]]); q(a, b, r1, r0); q(c, e, r0, r1); roof.tri(b, c, r1, col, [0, 0, d, 0, d / 2, n]); roof.tri(e, a, r0, col, [0, 0, d, 0, d / 2, n]); }
    else { const q = (x, z, i, j) => roof.quad(x, z, i, j, col, [[0, 0], [d, 0], [d - s, n], [s, n]]); q(b, c, r1, r0); q(e, a, r0, r1); roof.tri(a, b, r0, col, [0, 0, w, 0, w / 2, n]); roof.tri(c, e, r1, col, [0, 0, w, 0, w / 2, n]); }
  }
  posts(u0, u1, v0, v1, h, every, col = C.wood, t = .3) {
    const nu = Math.max(1, Math.round((u1 - u0) / every)), nv = Math.max(1, Math.round((v1 - v0) / every));
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) if (i === 0 || j === 0 || i === nu || j === nv) { const u = u0 + (u1 - u0) * i / nu, v = v0 + (v1 - v0) * j / nv; this.box(u - t, u + t, v - t, v + t, -1, h, col); }
  }
  windows(u0, u1, v, y0, y1, n) { const w = (u1 - u0) / n; for (let i = 0; i < n; i++) this.box(u0 + i * w + w * .14, u0 + (i + 1) * w - w * .14, v - .08, v + .08, y0, y1, C.glass); }
}
function prism(p, y0, y1, col, kit = solid) { // extruded outline with a flat top
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; kit.quad([a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], [b[0], y0, b[1]], col); });
  for (const t of T.ShapeUtils.triangulateShape(p.map(q => new T.Vector2(...q)), [])) kit.tri(...t.map(i => [p[i][0], y1, p[i][1]]), col);
}
const grow = (p, k) => { const c = mid(p); return p.map(q => { const l = dist(q, c) || 1; return [c[0] + (q[0] - c[0]) * (l + k) / l, c[1] + (q[1] - c[1]) * (l + k) / l]; }); };
const low = p => Math.min(...p.map(q => H(...q))), high = p => Math.max(...p.map(q => H(...q)));

/* guest casitas: two storeys, sand stucco, clay tile, timber terraces towards the sea */
function casita(b) {
  const p = b.p, c = mid(p); let L = 0, ang = 0;
  p.forEach((a, i) => { const e = p[(i + 1) % p.length], l = dist(a, e); if (l > L) { L = l; ang = Math.atan2(e[1] - a[1], e[0] - a[0]); } });
  // turn in quarter steps until the front (-v) looks most nearly west
  let A = ang; for (let k = 1; k < 4; k++) if (Math.sin(ang + k * Math.PI / 2) < Math.sin(A)) A = ang + k * Math.PI / 2;
  const ext = k => { const ax = k ? [-Math.sin(A), Math.cos(A)] : [Math.cos(A), Math.sin(A)], q = p.map(r => (r[0] - c[0]) * ax[0] + (r[1] - c[1]) * ax[1]); return Math.max(...q) - Math.min(...q); };
  const W = ext(0) * .96, Dp = ext(1) * .96, f = new Frame(c, A, high(p) - .4), B = low(p) - f.y - 1;
  const villa = b.k === 'villa' || b.pool;
  if (villa) {
    f.box(-W / 2, W / 2, -Dp * .28, Dp / 2, B, 4, C.wall);
    f.box(-W / 2, W / 2, -Dp / 2 - 1, -Dp * .28, B, .5, C.deck);
    f.windows(-W * .46, W * .46, -Dp * .28 - .05, .7, 3.3, 5);
    f.posts(-W * .46, W * .46, -Dp / 2, -Dp * .34, 4, 4);
    f.hip(-W / 2, W / 2, -Dp / 2, Dp / 2, 4.1, 3);
    f.box(-W * .16, W * .16, 0, Dp * .3, 4, 7.8, C.wall2); f.hip(-W * .16, W * .16, 0, Dp * .3, 7.8, 1.4, C.tile, .5);
    f.box(-W * .42, W * .42, -Dp / 2 - 6, -Dp / 2 - 1, B, .35, C.stone); f.box(-W * .4, W * .4, -Dp / 2 - 5.6, -Dp / 2 - 1.3, 0, .5, C.pool, water);
  } else {
    const wing = (u0, u1, v0, v1, h) => { f.box(u0, u1, v0, v1, B, h, C.wall); f.box(u0 - .1, u1 + .1, v0 - .1, v1 + .1, B, .5, C.stone); f.windows(u0 + .3, u1 - .3, v0, .7, 2.5, 2); f.windows(u0 + .3, u1 - .3, v0, 3.6, 5.2, 2); f.windows(u0 + .5, u1 - .5, v1, 3.6, 4.9, 2); f.hip(u0, u1, v0, v1, h, 1.9, C.tile, .8); };
    wing(-W / 2, -W * .1, -Dp * .4, Dp * .34, 5.7); wing(W * .1, W / 2, -Dp * .3, Dp * .44, 5.7);
    f.box(-W * .22, W * .22, -Dp * .16, Dp / 2, B, 6.5, C.wall2); f.hip(-W * .22, W * .22, -Dp * .16, Dp / 2, 6.5, 1.9);
    for (const s of [-1, 1]) { // terraces with timber pergolas
      const u0 = s < 0 ? -W / 2 : W * .1, u1 = s < 0 ? -W * .1 : W / 2, v = s < 0 ? -Dp * .4 : -Dp * .3;
      f.box(u0, u1, v - 2.4, v, B, .4, C.deck); f.box(u0, u1, v - 2.2, v, 2.8, 3.1, C.wall2); f.box(u0, u1, v - 2.2, v - 2, 3.1, 3.9, C.rail);
      f.posts(u0 + .3, u1 - .3, v - 2.1, v - 2.1, 2.8, 9, C.wood, .16);
    }
    f.box(-W * .06, W * .06, Dp / 2, Dp / 2 + .15, 0, 2.3, C.wood);
  }
}

/* larger buildings */
function block(b) {
  const f = new Frame(b.c, b.a * Math.PI / 180, 0), W = b.w / 2, E = b.d / 2, pts = [[-W, -E], [W, -E], [W, E], [-W, E]].map(q => { const r = f.at(...q, 0); return [r[0], r[2]]; });
  f.y = high(pts) - .4; const B = low(pts) - f.y - 1;
  const n = Math.max(2, Math.round(b.w / 4)), k = b.k;
  if (k === 'hall') {
    f.box(-W, W, -E, E, B, 4.6, C.wall); f.box(-W - .12, W + .12, -E - .12, E + .12, B, .7, C.stone);
    f.windows(-W + .5, W - .5, -E, .9, 3.8, n); f.windows(-W + .5, W - .5, E, .9, 3.8, n);
    f.hip(-W, W, -E, E, 4.6, Math.min(W, E) * .42, C.tile, 1.3);
    f.box(-W * .4, W * .4, -E * .32, E * .32, 5, 5.6 + Math.min(W, E) * .36, C.wall2); f.hip(-W * .4, W * .4, -E * .32, E * .32, 5.6 + Math.min(W, E) * .36, 1.7, C.tile, .7);
  } else if (k === 'lobby') { // open-air pavilion on stone columns
    f.box(-W, W, -E, E, B, .5, C.floor); f.posts(-W + .6, W - .6, -E + .6, E - .6, 5.4, 5.5, C.white, .5);
    f.box(-W * .95, -W * .6, -E * .8, E * .8, .5, 5, C.wall); f.box(W * .6, W * .95, -E * .8, E * .8, .5, 5, C.wall);
    f.hip(-W, W, -E, E, 5.4, 2.4, C.tile, 1.4); f.box(-W * .55, W * .55, -E * .4, E * .4, 6.6, 8.1, C.wood); f.hip(-W * .55, W * .55, -E * .4, E * .4, 8.1, 2.1, C.tile, 1);
  } else if (k === 'porte') { f.posts(-W, W, -E, E, 4.6, 12, C.white, .55); f.hip(-W, W, -E, E, 4.6, 2.4, C.tile, 1.2); }
  else if (k === 'grey') { // Sea Breeze: dark timber, muted roof
    f.box(-W, W, -E, E, B, .5, C.deck); f.box(-W * .8, W * .8, -E * .8, E * .8, .5, 4.2, C.wood); f.windows(-W * .8, W * .8, -E * .8, .8, 3.7, n); f.windows(-W * .8, W * .8, E * .8, .8, 3.7, n);
    f.posts(-W + .4, W - .4, -E + .4, E - .4, 4.4, 5); f.hip(-W, W, -E, E, 4.4, Math.min(W, E) * .6, C.grey, .9);
  } else if (k === 'flat') { f.box(-W, W, -E, E, B, 4, C.white); f.box(-W - .4, W + .4, -E - .4, E + .4, 4, 4.5, C.slab); }
  else if (k === 'open') { f.box(-W, W, -E, E, B, .4, C.deck); f.posts(-W + .4, W - .4, -E + .4, E - .4, 3.8, 4.5); f.box(-W * .5, W * .5, E * .3, E * .75, .4, 2, C.wood); f.hip(-W, W, -E, E, 3.8, 3.4, C.tile, 1); }
  else { f.box(-W, W, -E, E, B, 3.2, C.wall); f.windows(-W + .3, W - .3, -E, .8, 2.6, 2); f.hip(-W, W, -E, E, 3.2, 2, C.tile, .8); }
}
function slab(s) { // sweeping flat roofs on slim posts over glass
  const p = s.p, y = high(p) * .6 + low(p) * .4 + .4, inn = grow(p, -3.2), h = 4.4;
  prism(p, low(p) - 1, y + .25, C.stone); prism(inn, y, y + h, C.glass);
  inn.forEach((q, i) => { const n = inn[(i + 1) % inn.length], m = Math.max(1, Math.round(dist(q, n) / 2.6)); for (let k = 0; k < m; k++) new Frame([q[0] + (n[0] - q[0]) * k / m, q[1] + (n[1] - q[1]) * k / m], 0, y).box(-.22, .22, -.22, .22, 0, h, C.wood); });
  for (const q of grow(p, -1)) new Frame(q, 0, y).box(-.22, .22, -.22, .22, 0, h, C.white);
  prism(grow(p, 1), y + h, y + h + .55, C.wood); prism(grow(p, 1.4), y + h + .3, y + h + 1, s.k === 'mita' ? C.thatch : C.slab);
  if (s.up) { prism(grow(s.up, -.8), y + h + 1, y + h + 2.8, C.glass); prism(grow(s.up, 1), y + h + 2.8, y + h + 3.6, C.white); }
}

/* ---------- put it all together ---------- */
export function build(scene) {
  // ground: a grid pulled into a soft-cornered slab, with rock sides
  const N = 150, cx = (BOX.x0 + BOX.x1) / 2, cz = (BOX.z0 + BOX.z1) / 2, hx = (BOX.x1 - BOX.x0) / 2 - 2, hz = (BOX.z1 - BOX.z0) / 2 - 2, K = .3;
  const at = (i, j) => { const u = i / N * 2 - 1, v = j / N * 2 - 1; return [cx + hx * u * Math.sqrt(1 - K * v * v / 2), cz + hz * v * Math.sqrt(1 - K * u * u / 2)]; };
  const grid = f => { const v = [], t = [], ix = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const [x, z] = at(i, j); v.push(x, f(x, z), z); t.push((x - BOX.x0) / (BOX.x1 - BOX.x0), 1 - (z - BOX.z0) / (BOX.z1 - BOX.z0)); if (i && j) { const a = j * (N + 1) + i, b = a - 1, c = a - N - 1, d = c - 1; ix.push(d, b, a, d, a, c); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(t, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const ground = new T.Mesh(grid(H), new T.MeshLambertMaterial({ map: paint() })); ground.receiveShadow = true; scene.add(ground);
  const rim = []; for (let i = 0; i < N; i++) rim.push(at(i, 0)); for (let j = 0; j < N; j++) rim.push(at(N, j)); for (let i = N; i > 0; i--) rim.push(at(i, N)); for (let j = N; j > 0; j--) rim.push(at(0, j));
  const rock = new Kit(), cols = ['#6fae45', '#a9743f', '#c08a52', '#966238', '#ab7a4c', '#7d5233'].map(c => new T.Color(c)), lev = [0, -2.5, -9, -15, -23, -32];
  const out = rim.map((p, i) => lev.map((l, k) => { const w = k ? Math.sin(i * .37 + k * 2) * 1.6 + Math.sin(i * .11 + k) * 2.6 - k * k * .75 : 0, d = dist(p, [cx, cz]); return [p[0] + (p[0] - cx) / d * w, (k ? Math.min(l, H(...p) - k) : H(...p)), p[1] + (p[1] - cz) / d * w]; }));
  out.forEach((a, i) => { const b = out[(i + 1) % out.length]; for (let k = 1; k < lev.length; k++) rock.quad(a[k - 1], b[k - 1], b[k], a[k], cols[k]); });
  scene.add(rock.mesh(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true })));
  // sea: a clear sheet with a visible cut edge
  const sea = grid(() => 0), seaM = new T.MeshPhongMaterial({ color: '#2cc3d0', transparent: true, opacity: .34, shininess: 120, specular: '#ffffff', depthWrite: false });
  scene.add(new T.Mesh(sea, seaM));
  const edge = new Kit(); rim.forEach((a, i) => { const b = rim[(i + 1) % rim.length]; if (H(...a) < 0 && H(...b) < 0) edge.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], H(...b), b[1]], [a[0], H(...a), a[1]], C.pool); });
  scene.add(edge.mesh(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, transparent: true, opacity: .75 })));

  // pools sit level, with a stone rim that shows on the downhill side
  for (const { p } of D.pools) { const y = high(p) + .35; prism(grow(p, 1), low(p) - 1, y, C.white); prism(p, y - .2, y + .06, C.pool, water); }
  D.buildings.forEach(casita); D.blocks.forEach(block); D.slabs.forEach(slab);
  { const c = D.dome.c, g = new T.Mesh(new T.SphereGeometry(3, 14, 7, 0, 7, 0, Math.PI / 2), new T.MeshLambertMaterial({ color: '#c98b5a' })); g.position.set(c[0], H(...c), c[1]); g.castShadow = true; scene.add(g); }

  // roof tiles
  const tc = document.createElement('canvas'); tc.width = tc.height = 64; const q = tc.getContext('2d');
  q.fillStyle = '#f0803f'; q.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 4; i++) { q.fillStyle = '#cf5c2b'; q.fillRect(i * 16, 0, 5, 64); q.fillStyle = '#ffa263'; q.fillRect(i * 16 + 8, 0, 4, 64); }
  q.fillStyle = '#a3431c80'; q.fillRect(0, 0, 64, 5); q.fillRect(0, 32, 64, 5);
  const tt = new T.CanvasTexture(tc); tt.wrapS = tt.wrapT = T.RepeatWrapping; tt.repeat.set(.42, .42); tt.colorSpace = T.SRGBColorSpace; tt.anisotropy = 4;
  const both = { vertexColors: true, side: T.DoubleSide };
  const parts = [solid.mesh(new T.MeshLambertMaterial(both)), roof.mesh(new T.MeshLambertMaterial({ ...both, map: tt }))];
  for (const m of parts) { m.castShadow = m.receiveShadow = true; scene.add(m); }
  scene.add(water.mesh(new T.MeshPhongMaterial({ ...both, shininess: 160, specular: '#bff4ff', emissive: '#0a5f86', emissiveIntensity: .35 })));

  /* planting: kept off paths, pools and buildings. Tree positions are illustrative. */
  const inst = (g, m, list, y, ks = 1) => { const o = new T.InstancedMesh(g, m, list.length), M = new T.Matrix4(), r = new T.Quaternion(), up = new T.Vector3(0, 1, 0), tint = new T.Color(); list.forEach((p, i) => { const k = (p[2] ?? 1) * ks; M.compose(new T.Vector3(p[0], H(p[0], p[1]) + y * k, p[1]), r.setFromAxisAngle(up, p[3] ?? i * 1.7), new T.Vector3(k, k, k)); o.setMatrixAt(i, M); o.setColorAt(i, tint.setScalar(.82 + (i * 53 % 40) / 100)); }); o.castShadow = true; o.receiveShadow = true; scene.add(o); return o; };
  const boxes = D.blocks.map(b => { const r = b.a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.c[0] + i * b.w / 2 * c - j * b.d / 2 * s, b.c[1] + i * b.w / 2 * s + j * b.d / 2 * c]); });
  const solidP = [...D.buildings.map(b => b.p), ...boxes, ...D.slabs.map(s => s.p), ...D.pools.map(p => p.p), D.court, D.arrival, ...D.parking], open = [...D.decks, ...D.golf.map(g => g.p)];
  const nearP = (p, q, r) => inside(p, q) || lineD(p, [...q, q[0]]) < r;
  const walk = [...D.paths.map(l => [l, 3.4]), ...D.roads.map(l => [l, 6])];
  const free = (p, r) => p[0] > BOX.x0 + 12 && p[0] < BOX.x1 - 12 && Math.abs(p[1]) < 270 && shore(p) > 24 && lineD(p, D.inland) > 2.5 && inside(p, [...D.inland, [900, 900], [900, -900]]) && !walk.some(([l, w]) => lineD(p, l) < w) && !open.some(q => inside(p, q)) && !solidP.some(q => nearP(p, q, r));
  const palms = [], trees = [], bush = [];
  // the double row of palms along the canal
  { const [a, b, c, d] = D.canal; for (const [s, e] of [[a, d], [b, c]]) for (let i = 0; i <= 9; i++) { const m = mid(D.canal), q = [s[0] + (e[0] - s[0]) * i / 9, s[1] + (e[1] - s[1]) * i / 9], o = s === a ? -1 : 1, n = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...n); palms.push([q[0] + n[0] / l * 3 * o, q[1] + n[1] / l * 3 * o, 1.15]); } }
  for (let i = 0; i < 16000 && palms.length + trees.length + bush.length < 1900; i++) {
    const p = [BOX.x0 + rnd() * 580, -280 + rnd() * 560], core = p[0] < 60 && Math.abs(p[1]) < 215;
    if (!free(p, 2.6)) continue;
    const t = rnd(), near = (l, r) => l.some(q => dist(q, p) < r);
    if (t < .4 && palms.length < 480) { if (!near(palms, 5)) palms.push([...p, .8 + rnd() * .5]); }
    else if (t < .72 && trees.length < 800) { if (!near(trees, core ? 6.5 : 5) && free(p, 4)) trees.push([...p, .7 + rnd() * (core ? .4 : .75)]); }
    else if (!near(bush, 3)) bush.push([...p, .6 + rnd() * .7]);
  }
  const fr = new Kit(), leaf = new T.Color('#ffffff');
  for (let k = 0; k < 9; k++) { // each frond arches out and droops
    const a = k * Math.PI * 2 / 9, c = Math.cos(a), s = Math.sin(a), P = (r, w, y) => [c * r - s * w, y, s * r + c * w], pr = [[0, .2, 0], [1.5, .7, .75], [3, .6, .45], [4.3, .05, -.9]];
    for (let i = 1; i < 4; i++) { const [r0, w0, y0] = pr[i - 1], [r1, w1, y1] = pr[i]; fr.quad(P(r0, -w0, y0 - .2), P(r1, -w1, y1 - .2), P(r1, 0, y1 + .1), P(r0, 0, y0 + .1), leaf); fr.quad(P(r0, 0, y0 + .1), P(r1, 0, y1 + .1), P(r1, w1, y1 - .2), P(r0, w0, y0 - .2), leaf); }
  }
  const G = c => new T.MeshLambertMaterial({ color: c, side: T.DoubleSide, flatShading: true });
  inst(fr.mesh(null).geometry, G('#4fb53a'), palms, 9);
  inst(new T.CylinderGeometry(.2, .36, 9.4, 5), G('#b58d5e'), palms, 4.4);
  const crown = new T.IcosahedronGeometry(3.1, 1); { const a = crown.attributes.position; for (let i = 0; i < a.count; i++) { const n = 1 + .13 * Math.sin(a.getX(i) * 2.1 + a.getZ(i) * 1.7) + .1 * Math.sin(a.getY(i) * 3); a.setXYZ(i, a.getX(i) * n, a.getY(i) * n * .8, a.getZ(i) * n); } crown.computeVertexNormals(); }
  inst(crown, G('#3f9a37'), trees, 3.6); inst(new T.CylinderGeometry(.3, .45, 3, 5), G('#7d5a3a'), trees, 1);
  inst(new T.IcosahedronGeometry(1.15, 0), G('#69bd45'), bush, .5);

  // white umbrellas along the sand and around the pools
  const um = [];
  for (let i = 1; i < D.inland.length; i++) { const [a, b] = [D.inland[i - 1], D.inland[i]], l = dist(a, b); for (let s = 0; s < l; s += 7) { const p = [a[0] + (b[0] - a[0]) * s / l - 6, a[1] + (b[1] - a[1]) * s / l]; if (p[1] > -160 && p[1] < 150 && shore(p) > 6 && !solidP.some(q => nearP(p, q, 3)) && rnd() > .15) um.push([...p, 1]); } }
  D.pools.slice(0, 6).forEach(({ p }) => { const o = grow(p, 4); o.forEach((a, i) => { const b = o[(i + 1) % o.length], n = Math.floor(dist(a, b) / 6); for (let k = 0; k < n; k++) { const r = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; if (!solidP.some(q => nearP(r, q, 1.8)) && !um.some(q => dist(q, r) < 5)) um.push([...r, 1]); } }); });
  inst(new T.ConeGeometry(1.9, .9, 8), G('#ffffff'), um, 2.7); inst(new T.CylinderGeometry(.08, .08, 2.6, 4), G('#8a5a34'), um, 1.2);
  { const bed = new T.BoxGeometry(.8, .35, 2); inst(bed, G('#fff3dc'), um.map(p => [p[0] - 1.4, p[1] + .7, 1, 1.5]), .4); inst(bed, G('#fff3dc'), um.map(p => [p[0] - 1.4, p[1] - .7, 1, 1.5]), .4); }

  // invisible boxes for tapping guest buildings
  const boxesM = D.buildings.map(b => { const xs = b.p.map(p => p[0]), zs = b.p.map(p => p[1]), m = new T.Mesh(new T.BoxGeometry(Math.max(...xs) - Math.min(...xs), 9, Math.max(...zs) - Math.min(...zs)), new T.MeshBasicMaterial({ visible: false })); const c = mid(b.p); m.position.set(c[0], H(...c) + 4, c[1]); m.userData.id = 'b' + (b.n ?? 'Pres'); scene.add(m); return m; });
  return { ground, tap: boxesM };
}
