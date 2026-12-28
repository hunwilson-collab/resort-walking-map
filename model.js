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
export const BOX = { x0: -345, x1: 235, z0: -285, z1: 285 }; // the resort, drawn in full detail
export const WIDE = { x0: D.box[0], x1: D.box[1], z0: D.box[2], z1: D.box[3] }; // edge of the model: both golf courses
const chunks = l => { const o = []; for (let i = 0; i < l.length - 1; i += 10) { const p = l.slice(i, i + 11), xs = p.map(q => q[0]), zs = p.map(q => q[1]); o.push({ p, a: Math.min(...xs), b: Math.max(...xs), c: Math.min(...zs), d: Math.max(...zs) }); } return o; };
const coast = chunks(D.coast), isles = D.isles.map(p => ({ p, c: mid(p), r: Math.max(...p.map(q => dist(q, mid(p)))) }));
const toCoast = p => { let m = 120; for (const k of coast) if (Math.hypot(Math.max(k.a - p[0], 0, p[0] - k.b), Math.max(k.c - p[1], 0, p[1] - k.d)) < m) m = Math.min(m, lineD(p, k.p)); return m; }; // capped: nothing cares beyond 120 m
export const shore = p => toCoast(p) * (inside(p, D.land) ? 1 : -1); // metres inland, negative at sea
const lift = (g, x, z) => {
  const u = clamp((x - g.x0) / g.s, 0, g.h[0].length - 1.001), v = clamp((z - g.z0) / g.s, 0, g.h.length - 1.001), i = u | 0, j = v | 0;
  const e = t => t * t * (3 - 2 * t), a = e(u - i), b = e(v - j), h = g.h;
  return (h[j][i] * (1 - a) + h[j][i + 1] * a) * (1 - b) + (h[j + 1][i] * (1 - a) + h[j + 1][i + 1] * a) * b;
};
function dem(x, z) { // fine heights at the resort, easing into the coarser ones around it
  const k = smooth(Math.max(BOX.x0 - x, x - BOX.x1, BOX.z0 - z, z - BOX.z1), 0, 100);
  return (k < 1 ? lift(D.dem, x, z) * (1 - k) : 0) + (k > 0 ? lift(D.demw, x, z) * k : 0);
}
function land(x, z) { 
  const s = shore([x, z]);
  if (s < 0) {
    for (const i of isles) if (Math.hypot(x - i.c[0], z - i.c[1]) < i.r + 2 && inside([x, z], i.p)) return Math.min(5, .8 + lineD([x, z], [...i.p, i.p[0]]) * .35);
    return -Math.min(10, .5 + -s * .11);
  }
  const far = smooth(Math.max(BOX.x0 + 30 - x, x - BOX.x1 + 30, BOX.z0 + 40 - z, z - BOX.z1 + 40), 0, 150), y = Math.max(0, dem(x, z) - 1); // 0 at the resort, 1 out on the golf courses
  const wild = far && Math.min(s * .07, 1.5) + smooth(s, 12, 70) * y * 1.8, near = far < 1 && Math.min(s * .09, 2.8) + smooth(s, 14, 118) * y * 1.15; // the survey picks up treetops by the beach, so the resort rises gently from a low sandy shore
  return wild * far + near * (1 - far);
}
/* levelled areas: pool decks, lawns and ramps. Ground above them is cut back to a slope; below them it stays, so the deck shows its wall */
const ends = p => { const xs = p.map(q => q[0]), zs = p.map(q => q[1]); return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; };
const TER = D.terr.map(t => ({ ...t, bb: ends(t.p), ring: [...t.p, t.p[0]] })), TB = TER.reduce((a, t) => [Math.min(a[0], t.bb[0]), Math.max(a[1], t.bb[1]), Math.min(a[2], t.bb[2]), Math.max(a[3], t.bb[3])], [1e9, -1e9, 1e9, -1e9]);
const level = (t, x, z) => t.k ? Math.min(t.hi ?? 99, t.y + t.k * ((x - t.o[0]) * t.e[0] + (z - t.o[1]) * t.e[1])) : t.y;
export function H(x, z) {
  let h = land(x, z);
  if (x < TB[0] - 26 || x > TB[1] + 26 || z < TB[2] - 26 || z > TB[3] + 26) return h;
  let on = null; const p = [x, z];
  for (const t of TER) {
    if (x < t.bb[0] - 26 || x > t.bb[1] + 26 || z < t.bb[2] - 26 || z > t.bb[3] + 26) continue;
    if (inside(p, t.p)) { on = level(t, x, z); continue; }
    const d = lineD(p, t.ring), y = level(t, x, z);
    if (h > y) h = y + (h - y) * smooth(d, 0, t.cut ?? 16); else if (t.b) h = y + (h - y) * smooth(d, 0, t.b);
  }
  return on ?? h;
}
const DK = TER.filter(t => t.deck);
function Hmesh(x, z) { // the ground sheet dips under decks and beside them, so it never pokes through the paving
  const p = [x, z]; let k = 0;
  for (const t of DK) if (x > t.bb[0] - 3 && x < t.bb[1] + 3 && z > t.bb[2] - 3 && z < t.bb[3] + 3) { if (inside(p, t.p)) { k = 2; break; } if (lineD(p, t.ring) < 2.4) k = 1; }
  let h = H(x, z); if (!k) return h;
  for (let i = 0; i < 8; i++) h = Math.min(h, H(x + Math.cos(i * .785) * 2, z + Math.sin(i * .785) * 2));
  return h - (k > 1 ? .5 : .1);
}

/* ---------- ground picture, painted once at start ---------- */
function paint(box, S) {
  const W = box.x1 - box.x0, L = box.z1 - box.z0, c = document.createElement('canvas'), fine = box === BOX;
  c.width = W * S; c.height = L * S;
  const g = c.getContext('2d'); g.setTransform(S, 0, 0, S, -box.x0 * S, -box.z0 * S); g.lineJoin = g.lineCap = 'round';
  const trace = p => { p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...q)); g.closePath(); };
  const poly = (p, f, h = []) => { g.beginPath(); trace(p); h.forEach(trace); g.fillStyle = f; g.fill('evenodd'); };
  const line = (p, w, f) => { g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...q)); g.lineWidth = w; g.strokeStyle = f; g.stroke(); };
  seed = 11; // the same speckle on both pictures, so they meet without a seam
  const blobs = (n, cols, r0, r1, a) => { g.globalAlpha = a; for (let i = 0; i < n; i++) { const x = WIDE.x0 + rnd() * (WIDE.x1 - WIDE.x0), z = WIDE.z0 + rnd() * (WIDE.z1 - WIDE.z0), u = r0 + rnd() * r1, v = r0 + rnd() * r1, t = rnd() * 3; if (x < box.x0 - 12 || x > box.x1 + 12 || z < box.z0 - 12 || z > box.z1 + 12) continue; g.fillStyle = cols[i % cols.length]; g.beginPath(); g.ellipse(x, z, u, v, t, 0, 7); g.fill(); } g.globalAlpha = 1; };
  g.fillStyle = '#5da83f'; g.fillRect(box.x0, box.z0, W, L);
  blobs(22000, ['#4b9638', '#6cb84a', '#7cc255', '#3f8a35'], 2, 9, .35);
  // golf: rough, then fairways, sand, tees and greens
  g.globalAlpha = .55; poly(D.course, '#7cc64e'); g.globalAlpha = 1;
  const golf = (k, f) => { for (const q of D.golf) if (q.k === k) poly(q.p, f, q.h); };
  golf('range', '#8fd055'); golf('waste', '#f3dca4');
  for (const h of D.holes) if (h.f) { line(h.f, h.par > 3 ? 35 : 24, '#7fc94c'); line(h.f, h.par > 3 ? 31 : 20, '#93d556'); }
  golf('fairway', '#93d556');
  for (const p of D.lakes) { poly(p, '#1aa3c4'); line([...p, p[0]], 3, '#7fd8dd'); line([...p, p[0]], 1.2, '#f2e6bd'); }
  for (const q of D.golf) if (q.k === 'bunker') { line([...q.p, q.p[0]], 1.6, '#cfae6c'); poly(q.p, '#ffedc0', q.h); }
  golf('tee', '#b4ec76'); for (const q of D.golf) if (q.k === 'green') { line([...q.p, q.p[0]], 3, '#7cc64e'); poly(q.p, '#c9f58a'); }
  for (const p of D.beaches) poly(p, '#ffe3a6');
  // sand, then sea floor by depth
  poly([...D.water, ...[...D.inland].reverse()], '#ffe3a6');
  line(D.inland, 5, '#e9cf8c'); line(D.inland.map(p => [p[0] + 3, p[1]]), 3, '#86b356');
  g.save(); g.beginPath(); trace([[-9000, -9000], [9000, -9000], [9000, 9000], [-9000, 9000]]); trace(D.land); D.isles.forEach(trace); g.clip('evenodd');
  g.fillStyle = '#0c7f95'; g.fillRect(box.x0, box.z0, W, L);
  const shores = [D.coast, ...D.isles.map(p => [...p, p[0]])];
  for (const [w, f] of [[150, '#138fa3'], [112, '#1ba6b4'], [78, '#35bfc4'], [48, '#66d6d0'], [24, '#a9ebdc'], [8, '#fff0c4']]) shores.forEach((l, i) => line(l, i ? w / 2 : w, f));
  g.restore(); shores.forEach(l => line(l, 2.4, '#ffffff')); line(D.water.map(p => [p[0] - 9, p[1]]), 1.2, '#ffffffbb');
  if (fine) for (const p of D.sand) { line([...p, p[0]], 3, '#e9cf8c'); poly(p, '#ffe3a6'); }
  // paved areas, with a darker lip so they read from above
  if (fine) for (const { p } of D.decks) { g.shadowColor = '#0006'; g.shadowBlur = 14; poly(p, '#f3dfbd'); g.shadowBlur = 0; }
  { const c = D.canal, P = (s, n) => [c.o[0] + s * c.e[0] + n * c.n[0], c.o[1] + s * c.e[1] + n * c.n[1]]; for (const k of [-1, 1]) poly([P(6, k * 6.6), P(61, k * 6.6), P(61, k * 14), P(6, k * 14)], '#83c14e'); poly([P(60.5, -6.6), P(66.5, -6.6), P(66.5, 6.6), P(60.5, 6.6)], '#e6cfa6'); }
  for (const p of D.parking) poly(p, '#a5a3a0');
  poly(D.arrival, '#d99a6c'); line([...D.arrival, D.arrival[0]], .8, '#b87548');
  for (const p of D.roads) line(p, 8, '#7f9a5e'); for (const p of D.roads) line(p, 6.4, '#a9a7a3');
  for (const p of D.paths) line(p, fine ? 3.1 : 4.4, '#c79e68'); for (const p of D.paths) line(p, fine ? 2.3 : 3.2, '#ffedc8');
  if (!fine) { // shade under trees and houses, since real shadows are only worked out at the resort
    g.fillStyle = '#1d4a2266'; for (const [x, z, k] of D.trees) { g.beginPath(); g.ellipse(x + 2.4 * k, z - .5, 4.2 * k, 3.2 * k, 0, 0, 7); g.fill(); }
    for (const [x, z, w, d, a] of D.houses) { g.save(); g.translate(x + 2, z); g.rotate(a * Math.PI / 180); g.fillRect(-w / 2 - 1, -d / 2 - 1, w + 2, d + 2); g.restore(); }
  } else {
    poly(D.court, '#2f7fd0'); line([...D.court, D.court[0]], .5, '#fff'); g.fillStyle = '#ffffff';
    // soft contact shade under buildings
    g.shadowColor = '#12301088'; g.shadowBlur = 26;
    for (const b of D.buildings) poly(b.p, '#6a7a48');
    for (const b of D.blocks) { g.save(); g.translate(...b.c); g.rotate(b.a * Math.PI / 180); g.fillStyle = '#c9b48c'; g.fillRect(-b.w / 2, -b.d / 2, b.w, b.d); g.restore(); }
    g.shadowBlur = 0;
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

/* ---------- a small kit of parts ---------- */
const C = Object.fromEntries(Object.entries({
  wall: '#f3d9ac', wall2: '#e9c78f', white: '#fff6e6', stone: '#b9a68a', wood: '#7d4d2b', dark: '#4c3222', glass: '#2b5a68', tile: '#ffffff', grey: '#b3aaa6', thatch: '#e2bd76', slab: '#efe6d6', pool: '#19b4e0', deck: '#f3dfbd', rail: '#fffaf0', blue: '#2d7fc0', floor: '#d9b98a', cream: '#f3e4c8', log: '#8f5d36', slat: '#b9ab98', terra: '#c4693f', maroon: '#8a3b31', deep: '#1f66cc', hedge: '#8fb43a', trav: '#ecd7b2', chalk: '#f7f2e8', turf: '#7fc24a', shoal: '#a5e6e4', bar: '#a9d3d3', teal: '#1ba9c9', reed: '#b09a76'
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
  if (p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) < 0) p = [...p].reverse(); // faces must point outwards or they shade themselves
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; kit.quad([a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], [b[0], y0, b[1]], col); });
  for (const t of T.ShapeUtils.triangulateShape(p.map(q => new T.Vector2(...q)), [])) { const [a, b, c] = t.map(i => [p[i][0], y1, p[i][1]]); (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0 ? kit.tri(a, b, c, col) : kit.tri(a, c, b, col); }
}
const grow = (p, k) => { const c = mid(p); return p.map(q => { const l = dist(q, c) || 1; return [c[0] + (q[0] - c[0]) * (l + k) / l, c[1] + (q[1] - c[1]) * (l + k) / l]; }); };
const low = p => Math.min(...p.map(q => H(...q))), high = p => Math.max(...p.map(q => H(...q)));

/* guest casitas, modelled on photos: two storeys of cream stucco, two recessed patios below, two balconies above behind
   stepped stucco walls with timber rails, slatted pergolas on log posts, and one low tiled roof with a sunken red flat at the back */
Frame.prototype.wellRoof = function (u0, u1, v0, v1, y, h, W0, W1, V0, V1, o = .8) {
  u0 -= o; u1 += o; v0 -= o; v1 += o; this.box(u0 + .1, u1 - .1, v0 + .1, v1 - .1, y - .25, y, C.log);
  const O = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], I = [[W0, V0], [W1, V0], [W1, V1], [W0, V1]], p = (q, k) => this.at(q[0], q[1], k), top = y + h;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, L = dist(O[i], O[j]), run = [V0 - v0, u1 - W1, v1 - V1, W0 - u0][i], n = Math.hypot(run, h), a = i === 0 ? W0 - u0 : i === 1 ? V0 - v0 : i === 2 ? u1 - W1 : v1 - V1, l = dist(I[i], I[j]);
    roof.quad(p(O[i], y), p(O[j], y), p(I[j], top), p(I[i], top), C.tile, [[0, 0], [L, 0], [a + l, n], [a, n]]);
    solid.quad(p(I[i], top), p(I[j], top), p(I[j], top - .9), p(I[i], top - .9), C.cream);
  }
  solid.quad(p(I[0], top - .9), p(I[3], top - .9), p(I[2], top - .9), p(I[1], top - .9), C.maroon);
};
Frame.prototype.slats = function (u0, u1, v0, v1, y, every = .55) { // a pergola top: beams along the front and back, slats across
  for (const v of [v0 + .15, v1 - .15]) this.box(u0 - .15, u1 + .15, v - .12, v + .12, y - .28, y, C.log);
  const n = Math.round((u1 - u0) / every); for (let i = 0; i <= n; i++) { const u = u0 + (u1 - u0) * i / n; this.box(u - .13, u + .13, v0 - .35, v1, y, y + .14, C.slat); }
};
Frame.prototype.rail = function (u0, u1, v, y) { // timber rail between the stucco piers
  this.box(u0, u1, v - .07, v + .07, y + .62, y + .76, C.log); this.box(u0, u1, v - .05, v + .05, y + .1, y + .2, C.log);
  const n = Math.max(3, Math.round((u1 - u0) / .5)); for (let i = 0; i <= n; i++) { const u = u0 + (u1 - u0) * i / n; this.box(u - .04, u + .04, v - .04, v + .04, y + .15, y + .65, C.log); }
};
Frame.prototype.doors = function (u0, u1, v, y0, y1, n = 3) { // glass doors in a timber frame
  this.box(u0 - .15, u1 + .15, v - .1, v + .05, y0, y1 + .15, C.log); const w = (u1 - u0) / n; for (let i = 0; i < n; i++) this.box(u0 + i * w + .07, u0 + (i + 1) * w - .07, v - .16, v, y0 + .1, y1, C.glass);
};
function casita(b) {
  const p = b.p, W = b.w / 2, E = b.d / 2, f = new Frame(b.c, b.f * Math.PI / 180, 0); f.y = high(p) * .45 + low(p) * .55; const B = low(p) - f.y - 2.5, floor = (u0, u1, v0, v1, y) => { f.box(u0, u1, v0, v1, B, y - .06, C.stone); f.box(u0, u1, v0, v1, y - .06, y, C.terra); };
  if (b.k === 'villa' || b.pool) { // beachfront villas: broad tiled roof, slatted shade, tiled terrace and a bowed plunge pool
    const v0 = -E, vb = -E + 2.6, big = b.k === 'villa', S = big ? 5.2 : 6.1;
    f.box(-W, W, vb, E, B, S, C.cream); f.box(-W - .1, W + .1, vb - .1, E + .1, B, .35, C.stone);
    const n = big ? 5 : 4; for (let i = 0; i < n; i++) { const a = -W + b.w * i / n; f.doors(a + .7, a + b.w / n - .7, vb - .02, .4, 2.6, 3); if (!big) f.doors(a + .7, a + b.w / n - .7, vb - .02, 3.5, 5.5, 3); }
    floor(-W, W, v0 - 3.2, vb, .32);
    if (!big) { f.box(-W, W, v0 + .2, vb, 2.8, 3.15, C.cream); f.box(-W, W, v0 + .2, v0 + .55, 3.1, 3.7, C.cream); for (let i = 0; i < n; i++) f.rail(-W + b.w * i / n + .6, -W + b.w * (i + 1) / n - .6, v0 + .35, 3.65); }
    for (let i = 0; i <= n; i++) { const u = -W + .4 + (b.w - .8) * i / n; f.box(u - .38, u + .38, v0 + .1, v0 + .8, B, big ? S - .6 : 4.4, C.cream); if (!big) f.box(u - .14, u + .14, v0 + .3, v0 + .58, 4.4, S - .4, C.log); }
    f.slats(-W * (big ? .3 : 1), W * (big ? .3 : 1), v0 - .3, vb + .3, S - .35, .6);
    f.wellRoof(-W, W, big ? v0 + .9 : vb, E, S, big ? 2.6 : 2.3, -W * .42, W * .42, E * .05, E * .55);
    f.box(-W - .5, -W + 3, E - 3.4, E + .4, B, S - .6, C.cream); f.box(-W - .3, -W + 2.8, E - 3.2, E + .2, S - .6, S - .5, C.maroon);
    // pool: bowed on the sea side, split by a white step
    const w = big ? W * .72 : W * .82, a = v0 - 3.2, arc = k => { const o = []; for (let i = 0; i <= 12; i++) { const t = i / 12 * 2 - 1; o.push([t * (w + k), a - 2.9 - k + t * t * 1.5]); } return [...o, [w + k, a + k * .5], [-w - k, a + k * .5]]; }, wd = l => l.map(q => { const r = f.at(q[0], q[1], 0); return [r[0], r[2]]; });
    prism(wd(arc(.4)), low(p) - 3, f.y + .25, C.stone); prism(wd(arc(.42)), f.y - .1, f.y + .27, C.white); prism(wd(arc(0)), f.y, f.y + .34, C.pool, water); f.box(w * .12, w * .12 + .5, a - 3.1, a, B, .5, C.white);
    return;
  }
  // each house follows its own measurements: size, lower pergola, side doors, stairs, garden wall and entrance wing
  const v0 = -E, vb = -E + 3.1, s = b.lp ? (b.lp === 'l' ? 1 : -1) : 0, F1 = 3.05, S = 6.05, mid_ = .04 * b.w * s, sd = q => q === 'l' ? 1 : -1; // F1: balcony floor, S: eaves
  f.box(-W, W, vb, E, B, S, C.cream); f.box(-W - .08, W + .08, vb, E + .08, B, .3, C.stone);
  for (const k of [-1, 1]) {
    const u0 = k < 0 ? -W : mid_, u1 = k < 0 ? mid_ : W, w = u1 - u0, v = v0 + (!s ? .3 : k === s ? 0 : .9), P = .55;
    f.doors(u0 + w * .2, u1 - w * .16, vb, .3, 2.45, b.big ? 4 : 3); f.doors(u0 + w * .2, u1 - w * .16, vb, F1 + .15, S - .75, b.big ? 4 : 3);
    floor(u0, u1, v - .3, vb, .28);                                                   // garden patio
    f.box(u0, u0 + P, v, vb, B, F1, C.cream); f.box(u1 - P, u1, v, vb, B, F1, C.cream);             // side walls of the patio
    f.box(u0, u1, v, v + .4, F1 - .75, F1 + .5, C.cream); f.box(u0, u1, v, vb, F1 - .3, F1, C.cream); f.box(u0 + .1, u1 - .1, v + .4, vb, F1, F1 + .06, C.terra); // balcony floor and low wall
    const c0 = w * .26, c1 = w * .16, L = k < 0 ? c1 : c0, R = k < 0 ? c0 : c1;                    // raised stucco corners, larger towards the middle
    f.box(u0, u0 + L, v - .05, v + .45, F1 - .75, F1 + 1.15, C.cream); f.box(u1 - R, u1, v - .05, v + .45, F1 - .75, F1 + 1.15, C.cream);
    f.box(k < 0 ? u0 : u1 - .4, k < 0 ? u0 + .4 : u1, v, vb, F1, F1 + 1.15, C.cream);              // side wall, waist high
    f.rail(u0 + L, u1 - R, v + .2, F1 + .42);
    for (const u of [u0 + .3, u1 - .3]) f.box(u - .15, u + .15, v + .08, v + .38, F1 + 1.1, S - .5, C.log);
    f.slats(u0 + .1, u1 - .1, v - .1, vb + .2, S - .42);
    f.box(u0 + w * .3, u0 + w * .3 + .85, vb - 2.1, vb - .3, F1 + .06, F1 + .5, C.white);           // daybed
  }
  f.box(mid_ - .35, mid_ + .35, v0 + .9, vb, F1, S - .5, C.cream);                                // wall between the two balconies
  if (s) { const u0 = s > 0 ? mid_ : -W, u1 = s > 0 ? W : mid_; f.slats(u0 + .2, u1 - .1, v0 - 3.4, v0, 2.55); for (const u of [u0 + .4, u1 - .3]) f.box(u - .14, u + .14, v0 - 3.3, v0 - 3, B, 2.3, C.log); floor(u0, u1, v0 - 3.6, v0, .25); }
  if (b.plunge) { const q = [[-3.6, v0 - 5.2], [.2, v0 - 5.2], [.2, v0 - 1.6], [-3.6, v0 - 1.6]].map(r => { const t = f.at(r[0], r[1], 0); return [t[0], t[2]]; }); prism(grow(q, .5), low(q) - 2, f.y + .3, C.white); prism(q, f.y, f.y + .38, C.pool, water); floor(.6, W, v0 - 5, v0, .28); }
  f.windows(-W * .8, W * .8, E + .06, F1 + 1, F1 + 2, 4); f.windows(-W * .8, W * .8, E + .06, 1, 1.9, 4);
  const back = E - (b.big ? .6 : 2.2);
  if (!b.big) { f.box(-W, W, back, E, S - .2, S + .35, C.cream); f.box(-W * .55, W * .55, back, E - .3, S + .3, S + .95, C.maroon); } // raised red flat at the back
  b.big ? f.wellRoof(-W, W, vb + .2, back, S, 2.1, -W * .5, W * .55, 0, E - 2) : f.wellRoof(-W, W, vb + .2, back, S, 1.9, -W * .52, W * .5, E * .16, back - 1.4);
  if (b.big) { const k = Math.sign(b.wing[0]), u = k * W * .55, q = [Math.min(u, u + k * 1.4), Math.max(u, u + k * 1.4)]; f.box(q[0] - 1, q[1] + 1, .5, 3.4, S, S + 2.4, C.white); f.box(q[0] - .7, q[1] + .7, .8, 3.1, S + 2.4, S + 2.42, C.maroon); } // white plant box on the roof
  else { f.box(W * .5 - .2, W * .5 + 1, E * .2, E * .2 + 1.6, S, S + 2.5, C.cream); f.box(W * .5 - .3, W * .5 + 1.1, E * .2 - .1, E * .2 + 1.7, S + 2.5, S + 2.65, C.white); }
  // Entrances, after a guest photo of 4303: a straight flight climbs along the side wall to a landing with the room door under a log pergola,
  // with a square pillar and planter at its foot. Sides without stairs have the same pergola over a ground-floor door.
  for (const [q, back_] of b.can ?? []) {
    const k = sd(q), u = W * k, v = vb + back_, up = (b.st ?? '').includes(q), y = up ? F1 : .24, x = (a, c) => [Math.min(u + a * k, u + c * k), Math.max(u + a * k, u + c * k)];
    f.box(...x(0, 1.7), v - 1.3, v + 1.2, B, y, up ? C.cream : C.terra); if (up) f.box(...x(0, 1.6), v - 1.2, v + 1.2, y, y + .05, C.terra);
    f.box(...x(-.05, .1), v - .55, v + .55, y, y + 2.15, C.log);                                            // the door
    f.box(...x(0, 1.7), v - 1.5, v - 1.25, B, y + (up ? 2.3 : 1), C.cream);                                 // end wall
    if (up) f.box(...x(1.5, 1.75), v - 1.3, v + 1.2, y, y + .95, C.cream);
    for (const e of [v - 1.2, v + 1.1]) { f.box(...x(1.45, 1.67), e - .11, e + .11, B, y + 2.3, C.log); f.box(...x(-.05, 2), e - .1, e + .1, y + 2.3, y + 2.5, C.log); }
    for (let i = 0; i < 7; i++) f.box(...x(.1 + i * .27, .24 + i * .27), v - 1.6, v + 1.5, y + 2.5, y + 2.62, C.slat);
    if (!up) continue;
    const v2 = v + 1.2, turn = b.turn === q, v1 = turn ? E - .8 : Math.min(E + 1, v2 + 5), n = 12, px = turn ? 1.95 : 1.35, pv = turn ? v1 - .9 : v1 + .35; // turn: the path comes up beside the stairs and doubles back round the pillar, as at 4303
    if (turn) f.box(...x(1.75, 2.7), v - 1.2, pv - .1, B, .75, C.hedge);
    for (let i = 0; i < n; i++) f.box(...x(.02, 1.45), v1 - (i + 1) * (v1 - v2) / n, v1 - i * (v1 - v2) / n, B, F1 * (i + 1) / n, C.trav);
    for (let i = 0; i < 4; i++) f.box(...x(1.45, 1.68), v1 - (i + 1) * (v1 - v2) / 4, v1 - i * (v1 - v2) / 4, B, F1 * (i + 1) / 4 + .35, C.cream);
    f.box(...x(px, px + .8), pv, pv + .8, B, 1.15, C.cream); f.box(...x(px + .08, px + .72), pv + .08, pv + .72, 1.15, 1.55, C.stone); f.box(...x(px - .05, px + .85), pv - .05, pv + .85, 1.55, 1.8, C.hedge); // pillar and planter
    f.box(u * .72 - .55, u * .72 + .55, E, E + .1, .24, 2.35, C.log); for (let i = 0; i < 6; i++) f.box(u * .72 - 1.1, u * .72 + 1.1, E + .1 + i * .27, E + .24 + i * .27, 2.6, 2.72, C.slat); // ground-floor door at the back corner
  }
  if (b.cw) { const k = sd(b.cw), a = [...Array(9)].map((_, i) => { const t = i / 8, r = f.at(k * (W + 3 - 1.6 * t * t), E - 5.5 + t * 8, 0); return [r[0], r[2]]; }); strip(a, .3, 1, C.white); } // curved garden wall beside the path
  if (b.wing) { // entrance wing with a covered porch
    const [u, m, w, l] = b.wing, v = vb + m, h = 4.3; f.box(u - w / 2, u + w / 2, v - 2.6, v + 2.6, B, h, C.cream); f.hip(u - w / 2, u + w / 2, v - 2.6, v + 2.6, h, 1.5, C.tile, .5);
    f.box(u - 1.5, u + 1.5, v + 2.6, v + 2.6 + l * .55, B, 3.3, C.cream); f.box(u - 1.4, u + 1.4, v + 2.6, v + 2.5 + l * .55, 3.3, 3.36, C.maroon);
    f.box(u - .65, u + .65, v + 2.6 + l * .55, v + 2.68 + l * .55, .2, 2.4, C.log); floor(u - 1.6, u + 1.6, v + 2.6, v + 3 + l, .2);
    for (let i = 0; i < 6; i++) f.box(u - 1.5, u + 1.5, v + 2.7 + l * (.55 + i * .08), v + 2.85 + l * (.55 + i * .08), 2.9, 3.05, C.slat); for (const e of [-1.35, 1.35]) f.box(u + e - .16, u + e + .16, v + 2.4 + l, v + 2.72 + l, B, 2.9, C.cream);
  }
}
/* a low wall or rim that follows a line; it steps down with the ground */
function strip(p, w, h, col, y = null, y0 = null) {
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], l = dist(a, b), n = y === null ? Math.max(1, Math.round(l / 3)) : 1, t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let k = 0; k < n; k++) { const q = j => [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n], c = q(k + .5), g = y ?? Math.max(H(...q(k)), H(...q(k + 1))); new Frame(c, t, 0).box(-l / n / 2 - w * .3, l / n / 2 + w * .3, -w / 2, w / 2, y0 ?? Math.min(H(...q(k)), H(...q(k + 1))) - 1.2, g + h, col); }
  }
}
/* pool decks, pools, terraces, steps and the bar */
function pools() {
  const ax = Math.atan2(-D.canal.e[1], -D.canal.e[0]);
  for (const d of D.decks) prism(d.p, d.y - 5, d.y, d.c === 'log' ? C.floor : d.c ? C.chalk : C.trav);
  for (const p of D.turf.p) prism(p, D.turf.y - .2, D.turf.y + .07, C.turf);
  for (const q of D.hedge) prism(q.p, q.y - .2, q.y + .75, C.hedge);
  for (const q of D.pools) {
    if (q.own) continue; const y = q.y ?? high(q.p) + .3, ring = [...q.p, q.p[0]];
    if (q.e || q.y === null) prism(q.p, y - 5, y - .05, C.white); strip(ring, .5, .1, C.white, y, y - (q.e || q.y === null ? 4 : .4));
    prism(q.p, y - .3, y + .13, C.pool, water);
    if (q.beach) prism([...Array(20)].map((_, i) => [q.beach[0][0] + Math.cos(i * .314) * q.beach[1], q.beach[0][1] + Math.sin(i * .314) * q.beach[1]]), y, y + .16, C.shoal, water);
  }
  for (const w of D.walls) strip(w.p, .32, w.h, C.white);
  for (const { a, b, w, t, l } of D.steps) { const n = Math.max(3, Math.round((t - l) / .27)), L = dist(a, b), f = new Frame(a, Math.atan2(b[1] - a[1], b[0] - a[0]), 0); for (let i = 0; i < n; i++) f.box(L * i / n, L * (i + 1) / n, -w / 2, w / 2, l - 2, t - (t - l) * i / n + .08, C.trav); }
  for (const [c, w, d] of D.cabanas) { const f = new Frame(c, ax, H(...c)); for (const u of [-d / 2 + .2, d / 2 - .2]) for (const v of [-w / 2 + .2, 0, w / 2 - .2]) f.box(u - .14, u + .14, v - .14, v + .14, 0, 2.7, C.wood); for (let v = -w / 2; v <= w / 2; v += .5) f.box(-d / 2 - .2, d / 2 + .2, v - .14, v + .14, 2.7, 2.86, C.log); f.box(-1, 1, -w / 2 + .6, w / 2 - .6, 0, .5, C.white); }
  { const { c, w, d } = D.bar, f = new Frame(c, ax, H(...c)), U = d / 2, V = w / 2; // open-air bar: timber frame, glass roof, L-shaped counter with stools
    for (const u of [-U, 0, U]) for (const v of [-V, 0, V]) if (u || v) f.box(u - .2, u + .2, v - .2, v + .2, -1, 3.3, C.wood);
    for (const v of [-V, 0, V]) f.box(-U - .7, U + .7, v - .15, v + .15, 3.3, 3.65, C.wood); for (let i = 0; i <= 8; i++) { const u = -U + d * i / 8; f.box(u - .1, u + .1, -V - .7, V + .7, 3.65, 3.85, C.log); }
    f.box(-U + .3, U - .3, -V + .3, V - .3, 3.87, 3.95, C.bar);
    f.box(-2.6, 2.6, -1.3, -.6, 0, 1.15, C.cream); f.box(-2.75, 2.75, -1.45, -.45, 1.15, 1.27, C.wood); f.box(-2.6, -1.9, -.6, 2.2, 0, 1.15, C.cream); f.box(-2.75, -1.75, -.6, 2.35, 1.15, 1.27, C.wood); f.box(.2, 2.6, 1.6, 2.2, 0, 2.2, C.wood);
    for (let u = -2.2; u < 2.7; u += .85) { f.box(u - .2, u + .2, -2.25, -1.85, .7, .8, C.wood); f.box(u - .05, u + .05, -2.1, -2, 0, .7, C.dark); } }
}

/* the palm canal: straight from the lobby mirror pool to the adult pool, dropping in steps */
function canal() {
  const c = D.canal, P = (s, n) => [c.o[0] + s * c.e[0] + n * c.n[0], c.o[1] + s * c.e[1] + n * c.n[1]], Q = (a, b, n0, n1) => [P(a, n0), P(b, n0), P(b, n1), P(a, n1)];
  c.parts.forEach(([a, b, w], i) => { const q = Q(a, b, -w, w), y = high(q) + .15; prism(Q(a, b - .3, -w - .35, w + .35), low(q) - 1, y + .06, C.white); prism(q, y - .3, y + .14, C.deep, water); if (i < 3) prism(Q(b, b - .3, -w, w), low(q) - 1, y + .1, C.pool, water); });
  { const m = c.mirror, q = Q(m.s - m.d, m.s + m.d, -m.l, m.l), y = high(q) + .5; prism(Q(m.s - m.d - .4, m.s + m.d + .5, -m.l - .4, m.l + .4), low(q) - 1, y + .1, C.white); prism(q, y - .2, y + .16, C.deep, water); }
  const run = (n0, n1, h, col, s0 = 7, s1 = 60) => { for (let s = s0; s < s1; s += 6) { const q = Q(s, Math.min(s1, s + 6), n0, n1); prism(q, low(q) - 1, high(q) + h, col); } };
  for (const k of [-1, 1]) { run(k * 6.1, k * 6.6, .75, C.white); run(k * 2.75, k * 3.35, .5, C.hedge); }
  { const q = Q(3.6, 4, -2, 2), y = high(q); for (let n = -2.4; n < 2.5; n += .6) { const p = P(3.5, n); new Frame(p, 0, y).box(-.06, .06, -.06, .06, -1, 1.1, C.log); } prism(Q(3.4, 3.6, -2.6, 2.6), y + 1, y + 1.12, C.log); } // timber rail across the foot
}

/* larger buildings */
function block(b) {
  const f = new Frame(b.c, b.a * Math.PI / 180, 0), W = b.w / 2, E = b.d / 2, pts = [[-W, -E], [W, -E], [W, E], [-W, E]].map(q => { const r = f.at(...q, 0); return [r[0], r[2]]; });
  f.y = high(pts) - .4; const B = low(pts) - f.y - 1;
  const n = Math.max(2, Math.round(b.w / 4)), k = b.k;
  if (k === 'thatch') { f.box(-W, W, -E, E, B, .3, C.floor); f.posts(-W + .5, W - .5, -E + .5, E - .5, 3.2, 4.5); if (W > 4) { f.box(-W * .6, W * .6, -E * .6, E * .6, .3, 3, C.wall); f.windows(-W * .6, W * .6, -E * .6, .8, 2.7, n); f.windows(-W * .6, W * .6, E * .6, .8, 2.7, n); }
    for (const [o, y0, h] of [[1, 3.1, Math.min(W, E) * .85]]) { const l = W >= E, s = Math.min(W, E) + o, a = f.at(-W - o, -E - o, y0), b = f.at(W + o, -E - o, y0), c = f.at(W + o, E + o, y0), d = f.at(-W - o, E + o, y0), p = l ? f.at(-W - o + s, 0, y0 + h) : f.at(0, -E - o + s, y0 + h), q = l ? f.at(W + o - s, 0, y0 + h) : f.at(0, E + o - s, y0 + h);
      if (l) { solid.quad(a, p, q, b, C.reed); solid.quad(c, q, p, d, C.reed); solid.tri(b, q, c, C.reed); solid.tri(d, p, a, C.reed); } else { solid.quad(b, p, q, c, C.reed); solid.quad(d, q, p, a, C.reed); solid.tri(a, p, b, C.reed); solid.tri(c, q, d, C.reed); } }
  } else if (k === 'glass') { f.box(-W, W, -E, E, B, .3, C.floor); f.posts(-W + .2, W - .2, -E + .2, E - .2, 3.2, 4, C.wood, .15); f.box(-W, W, -E, E, 3.2, 3.35, C.bar); }
  else if (k === 'perg') { f.posts(-W + .2, W - .2, -E + .2, E - .2, 3, 4, C.wood, .15); const q = W >= E; for (let i = 0, c = Math.round((q ? W : E) * 2 / .6); i <= c; i++) { const u = (q ? -W : -E) + (q ? W : E) * 2 * i / c; q ? f.box(u - .15, u + .15, -E - .2, E + .2, 3, 3.16, C.slat) : f.box(-W - .2, W + .2, u - .15, u + .15, 3, 3.16, C.slat); } }
  else if (k === 'hall') {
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
  prism(grow(p, 1), y + h, y + h + .55, C.wood); prism(grow(p, 1.4), y + h + .3, y + h + 1, C.slab); for (const w of s.wings ?? []) { prism(w, y + h - .5, y + h - .3, C.bar); for (let i = 0; i < w.length; i += 2) new Frame(w[i], 0, y).box(-.12, .12, -.12, .12, 0, h - .5, C.wood); }
  if (s.up) { prism(grow(s.up, -.8), y + h + 1, y + h + 2.8, C.glass); prism(grow(s.up, 1), y + h + 2.8, y + h + 3.6, C.white); }
}

/* ---------- put it all together ---------- */
export function build(scene) {
  // ground: one grid, closely spaced at the resort and coarser over the golf courses, split in two so each part has its own picture
  const axis = (a, b, c, d, s, f) => { const o = [], run = (p, q, n) => { for (let i = 0; i < n; i++) o.push(p + (q - p) * i / n); }; run(a, b, Math.ceil((b - a) / s)); const i0 = o.length; run(b, c, Math.ceil((c - b) / f)); const i1 = o.length; run(c, d, Math.ceil((d - c) / s)); o.push(d); return { o, i0, i1 }; };
  const X = axis(WIDE.x0, BOX.x0, BOX.x1, WIDE.x1, 15, 4), Z = axis(WIDE.z0, BOX.z0, BOX.z1, WIDE.z1, 15, 4);
  { const lo = Z.o.findIndex(z => z > -1050), hi = Z.o.findIndex(z => z > -940), l = []; for (let z = Z.o[lo]; z < Z.o[hi] - 2; z += 4) l.push(z); const n = l.length - (hi - lo); Z.o.splice(lo, hi - lo, ...l); Z.i0 += n; Z.i1 += n; } // finer rows across the island green
  const fine = (A, lo, hi, s) => { const a = A.o.findIndex(v => v >= lo), b = A.o.findIndex(v => v >= hi), n = Math.ceil((A.o[b] - A.o[a]) / s), l = [...Array(n)].map((_, i) => A.o[a] + (A.o[b] - A.o[a]) * i / n), k = l.length - (b - a); A.o.splice(a, b - a, ...l); if (A.i0 > a) A.i0 += k; A.i1 += k; };
  fine(X, -200, -26, 2); fine(Z, -218, -150, 2); fine(Z, -86, -8, 2); fine(Z, 46, 126, 2); // the terraces need closer rows
  const nx = X.o.length;
  const ys = new Float32Array(nx * Z.o.length); Z.o.forEach((z, j) => X.o.forEach((x, i) => { ys[j * nx + i] = Hmesh(x, z); }));
  const pos = []; Z.o.forEach((z, j) => X.o.forEach((x, i) => pos.push(x, ys[j * nx + i], z)));
  const all = [], inn = [], rest = [];
  for (let j = 1; j < Z.o.length; j++) for (let i = 1; i < nx; i++) { const a = j * nx + i, b = a - 1, c = a - nx, d = c - 1, q = [d, b, a, d, a, c]; all.push(...q); (i > X.i0 && i <= X.i1 && j > Z.i0 && j <= Z.i1 ? inn : rest).push(...q); }
  const whole = new T.BufferGeometry(); whole.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); whole.setIndex(all); whole.computeVertexNormals();
  const part = (ix, box, S) => { const g = new T.BufferGeometry(), uv = []; for (let i = 0; i < pos.length; i += 3) uv.push((pos[i] - box.x0) / (box.x1 - box.x0), 1 - (pos[i + 2] - box.z0) / (box.z1 - box.z0)); g.setAttribute('position', whole.attributes.position); g.setAttribute('normal', whole.attributes.normal); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const m = new T.Mesh(g, new T.MeshLambertMaterial({ map: paint(box, S) })); m.receiveShadow = true; scene.add(m); return m; };
  const ground = [part(inn, BOX, 5), part(rest, WIDE, 1.4)]; // 2900 and 3710 pixels at most, within what phones allow
  const rim = []; for (let i = 0; i < nx - 1; i++) rim.push([X.o[i], WIDE.z0]); for (const z of Z.o.slice(0, -1)) rim.push([WIDE.x1, z]); for (let i = nx - 1; i > 0; i--) rim.push([X.o[i], WIDE.z1]); for (let j = Z.o.length - 1; j > 0; j--) rim.push([WIDE.x0, Z.o[j]]);
  const cx = (WIDE.x0 + WIDE.x1) / 2, cz = (WIDE.z0 + WIDE.z1) / 2;
  const rock = new Kit(), cols = ['#6fae45', '#a9743f', '#c08a52', '#966238', '#ab7a4c', '#7d5233'].map(c => new T.Color(c)), lev = [0, -5, -18, -30, -46, -64];
  const out = rim.map((p, i) => lev.map((l, k) => { const w = k ? Math.sin(i * .37 + k * 2) * 3 + Math.sin(i * .11 + k) * 5 - k * k * 1.5 : 0, d = dist(p, [cx, cz]), y = H(...p); return [p[0] + (p[0] - cx) / d * w, k ? Math.min(l, y - k * 2) : y, p[1] + (p[1] - cz) / d * w]; }));
  out.forEach((a, i) => { const b = out[(i + 1) % out.length]; for (let k = 1; k < lev.length; k++) rock.quad(a[k - 1], b[k - 1], b[k], a[k], cols[k]); });
  scene.add(rock.mesh(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true })));
  // sea: a clear sheet with a visible cut edge
  const sea = new T.PlaneGeometry(WIDE.x1 - WIDE.x0, WIDE.z1 - WIDE.z0).rotateX(-Math.PI / 2).translate(cx, 0, cz), seaM = new T.MeshPhongMaterial({ color: '#2cc3d0', transparent: true, opacity: .34, shininess: 120, specular: '#ffffff', depthWrite: false });
  scene.add(new T.Mesh(sea, seaM));
  const edge = new Kit(); rim.forEach((a, i) => { const b = rim[(i + 1) % rim.length]; if (H(...a) < 0 && H(...b) < 0) edge.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], H(...b), b[1]], [a[0], H(...a), a[1]], C.pool); });
  scene.add(edge.mesh(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, transparent: true, opacity: .75 })));

  pools();
  canal(); D.buildings.forEach(casita); D.blocks.forEach(block); D.slabs.forEach(slab);
  for (const [x, z, w, d, a, tiled] of D.houses) { const f = new Frame([x, z], a * Math.PI / 180, H(x, z) - .3); f.box(-w / 2, w / 2, -d / 2, d / 2, -4, 4.6, tiled ? C.wall : C.white); f.hip(-w / 2, w / 2, -d / 2, d / 2, 4.6, tiled ? Math.min(3.4, Math.min(w, d) * .24) : .5, tiled ? C.tile : C.slab, .6); }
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
  scene.add(water.mesh(new T.MeshPhongMaterial({ ...both, shininess: 90, specular: '#28424c', emissive: '#0a5f86', emissiveIntensity: .35 })));

  /* planting: kept off paths, pools and buildings. Tree positions are illustrative. */
  const inst = (g, m, list, y, ks = 1) => { const o = new T.InstancedMesh(g, m, list.length), M = new T.Matrix4(), r = new T.Quaternion(), up = new T.Vector3(0, 1, 0), tint = new T.Color(); list.forEach((p, i) => { const k = (p[2] ?? 1) * ks; M.compose(new T.Vector3(p[0], H(p[0], p[1]) + y * k, p[1]), r.setFromAxisAngle(up, p[3] ?? i * 1.7), new T.Vector3(k, k, k)); o.setMatrixAt(i, M); o.setColorAt(i, tint.setScalar(.82 + (i * 53 % 40) / 100)); }); o.castShadow = true; o.receiveShadow = true; scene.add(o); return o; };
  const boxes = D.blocks.map(b => { const r = b.a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.c[0] + i * b.w / 2 * c - j * b.d / 2 * s, b.c[1] + i * b.w / 2 * s + j * b.d / 2 * c]); });
  const here = l => l.some(q => q[0] > BOX.x0 - 60 && q[0] < BOX.x1 + 60 && Math.abs(q[1]) < 350);
  const solidP = [...D.buildings.map(b => b.p), ...boxes, ...D.slabs.map(s => s.p), ...D.pools.map(p => p.p), ...D.sand, D.court, D.arrival, ...D.parking], open = [...D.buildings.map(b => { const f = new Frame(b.c, b.f * Math.PI / 180, 0), w = b.w / 2 + 1; return [[-w, -b.d / 2 - 11], [w, -b.d / 2 - 11], [w, 0], [-w, 0]].map(q => { const r = f.at(...q, 0); return [r[0], r[2]]; }); }), ...D.decks.map(d => d.p), ...D.hedge.map(h => h.p), ...D.terr.filter(t => t.b && !t.k).map(t => t.p), ...D.golf.filter(g => here(g.p)).map(g => g.p)];
  const nearP = (p, q, r) => inside(p, q) || lineD(p, [...q, q[0]]) < r;
  const walk = [...D.paths.map(l => [l, 2.6]), ...D.roads.map(l => [l, 6]), ...D.holes.map(h => [h.l, 14])].filter(([l]) => here(l));
  const free = (p, r) => p[0] > BOX.x0 + 12 && p[0] < BOX.x1 - 4 && Math.abs(p[1]) < 281 && shore(p) > 24 && lineD(p, D.inland) > 2.5 && inside(p, [...D.inland, [900, 900], [900, -900]]) && !walk.some(([l, w]) => lineD(p, l) < w) && !open.some(q => inside(p, q)) && !solidP.some(q => nearP(p, q, r));
  const palms = [], fans = [], trees = [], bush = [];
  // the double rows of tall fan palms along the canal
  { const c = D.canal; for (const k of [-1, 1]) for (const [n, o] of [[8.2, 0], [11.8, 2.6]]) for (let t = 8 + o; t < 64; t += 5.2) fans.push([c.o[0] + t * c.e[0] + (k * n + rnd() - .5) * c.n[0], c.o[1] + t * c.e[1] + (k * n + rnd() - .5) * c.n[1], 1 + rnd() * .3, rnd() * 6]); }
  for (const p of D.fans) fans.push([...p, .72, rnd() * 6]);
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
  // fan palms: a tall pale trunk with a small round head, and a skirt of dry leaves below it
  { const k = new Kit(), dry = new T.Color('#c98f3f'), lf = [new T.Color('#6cbf3f'), new T.Color('#4fa838')];
    [[1.25, 1.75, 7], [.5, 2.15, 10], [-.05, 2.2, 10], [-.6, 1.9, 9], [-1.15, 1.7, 7]].forEach(([el, L, n], r) => { for (let i = 0; i < n; i++) { // blades fanned into a ball
      const a = (i + r * .5) * Math.PI * 2 / n, c = Math.cos(a), t = Math.sin(a), q = (l, w, d = 0) => { const h = Math.cos(el) * l, y = Math.sin(el) * l - d; return [c * h - t * w, y, t * h + c * w]; }, col = r > 3 ? dry : lf[r % 2]; k.tri(q(.15, 0), q(L * .72, -.42), q(L, 0, .3), col); k.tri(q(.15, 0), q(L, 0, .3), q(L * .72, .42), col); } });
    inst(k.mesh(null).geometry, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true }), fans, 14);
    inst(new T.CylinderGeometry(.17, .33, 14.4, 6), G('#c9b8a0'), fans, 6.9); }
  const crown = new T.IcosahedronGeometry(3.1, 1); { const a = crown.attributes.position; for (let i = 0; i < a.count; i++) { const n = 1 + .13 * Math.sin(a.getX(i) * 2.1 + a.getZ(i) * 1.7) + .1 * Math.sin(a.getY(i) * 3); a.setXYZ(i, a.getX(i) * n, a.getY(i) * n * .8, a.getZ(i) * n); } crown.computeVertexNormals(); }
  inst(crown, G('#3f9a37'), trees, 3.6); inst(new T.CylinderGeometry(.3, .45, 3, 5), G('#7d5a3a'), trees, 1);
  inst(new T.IcosahedronGeometry(1.15, 0), G('#69bd45'), bush, .5);

  // the golf side: simpler trees in patches, so a phone skips the ones out of view, and a flag on every green
  { const cells = {}; for (const t of D.trees) (cells[Math.floor(t[0] / 550) + ',' + Math.floor(t[1] / 550)] ??= []).push(t);
    const far = new T.IcosahedronGeometry(3.6, 0).scale(1, .85, 1), m = G('#46a03b'); for (const l of Object.values(cells)) inst(far, m, l, 3.1).castShadow = false; }
  { const f = new T.PlaneGeometry(4, 2.4).translate(2, 0, 0); for (const c of ['P', 'B']) inst(f, new T.MeshBasicMaterial({ color: c === 'P' ? '#e8402a' : '#1f6fe0', side: T.DoubleSide }), D.holes.filter(h => h.c === c).map(h => [...h.l.at(-1), 1, .6]), 8.6); inst(new T.CylinderGeometry(.14, .14, 10, 5), G('#ffffff'), D.holes.map(h => h.l.at(-1)), 4.9); }

  // white umbrellas along the sand and around the pools
  const um = [], sq = [];
  for (let i = 1; i < D.inland.length; i++) { const [a, b] = [D.inland[i - 1], D.inland[i]], l = dist(a, b); for (let s = 0; s < l; s += 7) { const p = [a[0] + (b[0] - a[0]) * s / l - 6, a[1] + (b[1] - a[1]) * s / l]; if (p[1] > -160 && p[1] < 150 && shore(p) > 6 && !solidP.some(q => nearP(p, q, 3)) && rnd() > .15) um.push([...p, 1]); } }
  { const t = Math.atan2(D.canal.e[1], D.canal.e[0]); for (const p of D.umb) sq.push([...p, 1, t]); }
  inst(new T.ConeGeometry(1.9, .9, 8), G('#ffffff'), um, 2.7); inst(new T.CylinderGeometry(.08, .08, 2.6, 4), G('#8a5a34'), um, 1.2);
  { const g = new T.ConeGeometry(2.3, 1, 4).rotateY(Math.PI / 4); inst(g, G('#ffffff'), sq.map(p => [p[0], p[1], 1, -p[3]]), 2.8); inst(new T.CylinderGeometry(.08, .08, 2.6, 4), G('#8a5a34'), sq, 1.2); inst(new T.BoxGeometry(2.4, .4, 1.5), G('#fff6e6'), sq.map(p => [p[0], p[1], 1, -p[3]]), .3); }
  { const bed = new T.BoxGeometry(.8, .35, 2); inst(bed, G('#fff3dc'), um.map(p => [p[0] - 1.4, p[1] + .7, 1, 1.5]), .4); inst(bed, G('#fff3dc'), um.map(p => [p[0] - 1.4, p[1] - .7, 1, 1.5]), .4); }

  // invisible boxes for tapping guest buildings
  const boxesM = D.buildings.map(b => { const xs = b.p.map(p => p[0]), zs = b.p.map(p => p[1]), m = new T.Mesh(new T.BoxGeometry(Math.max(...xs) - Math.min(...xs), 9, Math.max(...zs) - Math.min(...zs)), new T.MeshBasicMaterial({ visible: false })); const c = mid(b.p); m.position.set(c[0], H(...c) + 4, c[1]); m.userData.id = 'b' + (b.n ?? 'Pres'); scene.add(m); return m; });
  return { ground, tap: boxesM };
}
