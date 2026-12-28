// Coordinates: metres from the map origin. x = east, z = south, y = up.
import * as T from 'three';
import { MapControls } from './vendor/MapControls.js';
import D from './mapdata.js';
import { build, H, WIDE } from './model.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('This browser would not save that. Check it is not in private mode.'); return false; } };

/* ---------- scene ---------- */
const canvas = $('map');
let renderer;
try { renderer = new T.WebGLRenderer({ canvas, antialias: true }); }
catch (e) { $('sheet').innerHTML = '<h1>This phone cannot draw the 3D map</h1><p>Try opening it in Safari or Chrome.</p>'; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new T.Scene();
{ const c = document.createElement('canvas'); c.width = 2; c.height = 256; const g = c.getContext('2d'), k = g.createLinearGradient(0, 0, 0, 256); k.addColorStop(0, '#3ba7a4'); k.addColorStop(.55, '#6fd0c6'); k.addColorStop(1, '#a9e6da'); g.fillStyle = k; g.fillRect(0, 0, 2, 256); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; scene.background = t; }
scene.add(new T.HemisphereLight('#dff4ff', '#d8b88a', 1.75));
const sun = new T.DirectionalLight('#ffe9bd', 3.3);
sun.position.set(-470, 330, 90); sun.target.position.set(-55, 0, 0); sun.castShadow = true; scene.add(sun, sun.target);
Object.assign(sun.shadow.camera, { left: -340, right: 340, top: 340, bottom: -340, near: 50, far: 1100 });
{ const z = innerWidth < 900 ? 2048 : 4096; sun.shadow.mapSize.set(z, z); } sun.shadow.normalBias = .5; sun.shadow.bias = -.0004;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; // nothing moves, so shadows are worked out once
const cam = new T.PerspectiveCamera(32, 1, 8, 16000);
const ctl = new MapControls(cam, canvas);
Object.assign(ctl, { enableDamping: false, minDistance: 45, maxDistance: 6800, maxPolarAngle: 1.38, zoomSpeed: 1.2, zoomToCursor: true });
const { ground: land, tap: pickable } = build(scene);

function ribbon(line, w, up) { // a band laid over the ground
  const pts = [line[0]], v = [], ix = [];
  for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], n = Math.ceil(dist(a, b) / 4); for (let k = 1; k <= n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
  const Y = p => Math.max(0, H(...p)) + up, put = (x, y, z) => v.push(x, y, z) / 3 - 1;
  pts.forEach((b, i) => {
    const y = Y(b), a = pts[i - 1];
    if (a) { const l = dist(a, b) || 1, nx = (b[1] - a[1]) / l * w / 2, nz = -(b[0] - a[0]) / l * w / 2, y0 = Y(a), k = put(a[0] + nx, y0, a[1] + nz); put(b[0] + nx, y, b[1] + nz); put(b[0] - nx, y, b[1] - nz); put(a[0] - nx, y0, a[1] - nz); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    const c = put(b[0], y, b[1]); for (let k = 0; k < 9; k++) put(b[0] + Math.cos(k * Math.PI / 4) * w / 2, y, b[1] + Math.sin(k * Math.PI / 4) * w / 2); for (let k = 0; k < 8; k++) ix.push(c, c + 1 + k, c + 2 + k);
  });
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(ix); return g;
}

/* ---------- places, pins ---------- */
let pins = load('pins', []), moved = load('moved', {});
const places = () => [...D.places.map(p => moved[p.id] ? { ...p, p: moved[p.id], door: undefined } : p), ...pins.map(p => ({ ...p, cat: 'mine' }))];
const find = id => places().find(p => p.id === id);

/* ---------- routing ---------- */
const adj = D.nodes.map(() => []);
for (const [a, b, w] of D.edges) { const l = dist(D.nodes[a], D.nodes[b]); adj[a].push([b, l, w]); adj[b].push([a, l, w]); }
const inPoly = (p, q) => { let r = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
const boxPoly = (x, z, w, d, a) => { const t = a * Math.PI / 180, c = Math.cos(t), n = Math.sin(t); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * w / 2 * c - j * d / 2 * n, z + i * w / 2 * n + j * d / 2 * c]); };
const walls = [...D.buildings.map(b => b.p), ...D.slabs.map(b => b.p), ...D.pools.map(b => b.p), ...D.lakes, ...D.blocks.map(b => boxPoly(...b.c, b.w, b.d, b.a)), ...D.houses.map(h => boxPoly(...h))].map(p => { const xs = p.map(q => q[0]), zs = p.map(q => q[1]); return { p, a: Math.min(...xs), b: Math.max(...xs), c: Math.min(...zs), d: Math.max(...zs) }; });
function snaps(p) { // ways onto the paths: the closest one, plus others not much further that do not cut through a building or water
  let l = [];
  for (const [a, b, w] of D.edges) {
    const A = D.nodes[a], B = D.nodes[b], dx = B[0] - A[0], dz = B[1] - A[1], L = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dz) / L)), q = [A[0] + t * dx, A[1] + t * dz];
    l.push({ d: dist(p, q), q, a, b, w });
  }
  l.sort((m, n) => m.d - n.d); const r = Math.max(45, l[0].d + 40); l = l.filter(s => s.d < r);
  const near = walls.filter(q => q.a < p[0] + r && q.b > p[0] - r && q.c < p[1] + r && q.d > p[1] - r && !inPoly(p, q.p));
  return l.filter((s, i) => !i || !near.some(q => { for (let k = 1; k < 16; k++) if (inPoly([p[0] + (s.q[0] - p[0]) * k / 16, p[1] + (s.q[1] - p[1]) * k / 16], q.p)) return true; }));
}
const OFF = 1.6; // walking off the drawn paths counts as longer
function reach(from) { // cheapest way from one spot to every path corner, so a whole list of places needs only one search
  const S = snaps(from), N = D.nodes, cost = N.map(() => Infinity), prev = [], first = [], done = [], heap = [];
  const push = (c, n) => { let i = heap.push([c, n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (; ;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[i][0] <= heap[k][0]) break;[heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return t; };
  for (const s of S) for (const n of [s.a, s.b]) { const c = s.d * OFF + dist(s.q, N[n]) * s.w; if (c < cost[n]) { cost[n] = c; first[n] = s; push(c, n); } }
  while (heap.length) { const [m, u] = pop(); if (done[u]) continue; done[u] = true; for (const [v, l, w] of adj[u]) if (m + l * w < cost[v]) { cost[v] = m + l * w; prev[v] = u; push(cost[v], v); } }
  return { from, S, cost, prev, first };
}
function route(from, to, R = reach(from)) { // always answers: at worst, a straight line
  const straight = { pts: [from, to], m: dist(from, to), lead: dist(from, to), tail: 0, turns: [] };
  if (straight.m < 12) return straight;
  const { S, cost, prev, first } = R, N = D.nodes; let best = { c: Infinity };
  for (const e of snaps(to)) {
    for (const n of [e.a, e.b]) { const c = cost[n] + dist(N[n], e.q) * e.w + e.d * OFF; if (c < best.c) best = { c, e, n }; }
    for (const s of S) if (s.a === e.a && s.b === e.b) { const c = (s.d + e.d) * OFF + dist(s.q, e.q) * e.w; if (c < best.c) best = { c, e, s }; }
  }
  if (!isFinite(best.c) || straight.m * OFF < best.c && clear(from, to)) return straight;
  const mid = [], fork = []; let s = best.s;
  if (!s) for (let n = best.n; ; n = prev[n]) { mid.unshift(N[n]); fork.unshift(adj[n].length > 2); if (prev[n] === undefined) { s = first[n]; break; } }
  const raw = [from, s.q, ...mid, best.e.q, to], forks = [false, true, ...fork, true, false], pts = [], fk = [];
  raw.forEach((p, i) => { if (pts.length && dist(p, pts.at(-1)) < .4) fk[fk.length - 1] ||= forks[i]; else { pts.push(p); fk.push(forks[i]); } });
  let m = 0; for (let i = 1; i < pts.length; i++) m += dist(pts[i - 1], pts[i]);
  return { pts, m, fk, lead: s.d, tail: best.e.d };
}
const clear = (a, b) => dist(a, b) < 60 && !walls.some(q => { if (inPoly(a, q.p) || inPoly(b, q.p)) return false; for (let k = 1; k < 16; k++) if (inPoly([a[0] + (b[0] - a[0]) * k / 16, a[1] + (b[1] - a[1]) * k / 16], q.p)) return true; });

/* a route being followed: the line is worked out once and then stays put */
const bearing = (a, b) => (Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI + 360) % 360, turnOf = (a, b) => (b - a + 540) % 360 - 180;
function follower(r) {
  const cum = [0]; for (let i = 1; i < r.pts.length; i++) cum.push(cum[i - 1] + dist(r.pts[i - 1], r.pts[i]));
  const total = cum.at(-1), at = m => { m = Math.max(0, Math.min(total, m)); let i = 1; while (i < cum.length - 1 && cum[i] < m) i++; const a = r.pts[i - 1], b = r.pts[i], k = (m - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
  const near = (p, lo, hi) => { let o = { d: Infinity }; for (let i = 1; i < cum.length; i++) { if (cum[i] < lo || cum[i - 1] > hi) continue; const a = r.pts[i - 1], b = r.pts[i], L = cum[i] - cum[i - 1] || 1; let t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L); t = Math.max(0, (lo - cum[i - 1]) / L, Math.min(1, (hi - cum[i - 1]) / L, t)); const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = dist(p, q); if (d < o.d) o = { d, m: cum[i - 1] + t * L, q }; } return o; };
  const steps = []; // turns worth announcing: at a fork, or sharp enough to need saying anyway
  for (let i = 1; i < cum.length - 1; i++) {
    const a = turnOf(bearing(at(cum[i] - 10), at(cum[i])), bearing(at(cum[i]), at(cum[i] + 10)));
    if (Math.abs(a) < (r.fk?.[i] ? 38 : 75) || cum[i] < 6 || total - cum[i] < 6) continue;
    const last = steps.at(-1); if (last && cum[i] - last.m < 16) { if (Math.abs(a) > Math.abs(last.a)) steps[steps.length - 1] = { m: cum[i], a, p: r.pts[i] }; continue; }
    steps.push({ m: cum[i], a, p: r.pts[i] });
  }
  for (const s of steps) {
    const w = Math.abs(s.a), side = s.a > 0 ? 'right' : 'left', by = landmark(s.p); s.kind = side;
    s.text = (w > 135 ? `Turn sharply ${side}` : w < 55 ? `Bear ${side}` : `Turn ${side}`) + (by ? ` by ${by}` : '');
  }
  return { r, cum, total, at, near, steps, m: 0 };
}
function landmark(p) { let b = null, d = 26; for (const q of D.places) if (['food', 'pool', 'service', 'room'].includes(q.cat) && q.id !== sel.id) { const e = dist(moved[q.id] ?? q.p, p); if (e < d) { d = e; b = q; } } return b && b.name.replace(/^Building/, 'building').replace(/^Beach by.*/, 'the beach path').replace(/^Front desk.*/, 'the front desk'); }
const compassWord = b => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(b / 45) % 8];

const mins = m => { const t = Math.max(1, Math.round(m / 75)); return t + ' min'; }; // relaxed 4.5 km/h
const metres = m => m < 1000 ? Math.round(m / 5) * 5 + ' m' : (m / 1000).toFixed(1) + ' km';

/* ---------- location ---------- */
const dot = new T.Group(), top3 = o => { o.renderOrder = 9; return o; };
const over = (c, op = 1) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthTest: false, side: T.DoubleSide });
const halo = top3(new T.Mesh(new T.CircleGeometry(1, 40).rotateX(-Math.PI / 2), over('#1c6fe8', .16)));
const disc = new T.Group();
const cone = top3(new T.Mesh(new T.CircleGeometry(4.200, 12, Math.PI / 2 - .55, 1.1).rotateX(-Math.PI / 2), over('#1c6fe8', .55)));
disc.add(cone, top3(new T.Mesh(new T.CircleGeometry(1.5, 24).rotateX(-Math.PI / 2), over('#ffffff'))), top3(new T.Mesh(new T.CircleGeometry(1.1, 24).rotateX(-Math.PI / 2), over('#1c6fe8'))));
dot.add(halo, disc); dot.visible = false; dot.position.y = 1; scene.add(dot); cone.visible = false;
let me = null, far = null, heading = null, watch = null, mode = 0; // mode 0 off, 1 follow, 2 follow and turn with me
const toXZ = (la, lo) => [(lo - D.origin[1]) * D.k[0], -(la - D.origin[0]) * D.k[1]];

let fix = null, wild = 0, away = 0, lastFix = 0, lost = false; // fix = steadied position: { p, v (variance), t }
const onMap = p => p[0] > WIDE.x0 - 60 && p[0] < WIDE.x1 + 60 && p[1] > WIDE.z0 - 60 && p[1] < WIDE.z1 + 60;
function steady(p, acc, t) { // weigh each reading by how good the phone says it is, and ignore lone jumps
  const a = Math.max(4, acc);
  if (!fix || t - fix.t > 45000) { fix = { p, v: a * a, t }; wild = 0; return true; }
  const dt = Math.max(.2, (t - fix.t) / 1000), d = dist(p, fix.p);
  if (d > 25 + 7 * dt + Math.min(a, 40) && ++wild < 4) return false;
  if (wild >= 4) { fix = { p, v: a * a, t }; wild = 0; return true; }
  wild = 0; const v = fix.v + (2.2 * dt) ** 2, k = v / (v + a * a);
  fix = { p: [fix.p[0] + (p[0] - fix.p[0]) * k, fix.p[1] + (p[1] - fix.p[1]) * k], v: (1 - k) * v, t }; return true;
}
function onPos(g) {
  const p = toXZ(g.coords.latitude, g.coords.longitude), acc = g.coords.accuracy, t = Date.now(), first = !me && !far;
  if (!onMap(p)) { // one bad reading never throws your place away: it takes several good ones
    if (me && (acc > 150 || ++away < 4)) return;
    if (!me && acc > 3000) return;
    const off = Math.hypot(...p); me = null; fix = null; dot.visible = false; mode = 0; far = off;
    if (sel.live) { stopLive(); renderNav(); }
    if (first || away === 4) toast(`You are about ${metres(off)} from the resort. Your dot appears once you are there.`, 6000);
    side(); draw(); return;
  }
  away = 0; lastFix = t; if (lost) { lost = false; renderLive(); }
  if (me && acc > 120) return; // a phone-mast guess, not GPS
  if (!steady(p, acc, t)) return;
  if (far) $('toast').hidden = true;
  me = fix.p; far = null; dot.visible = true; halo.scale.setScalar(Math.max(3, Math.min(120, acc)));
  if (first && acc > 30) toast(`GPS is only good to about ${metres(acc)} right now. It improves in the open.`);
  if (sel.live) track(acc, t); else if (sel.nav && sel.wait) { sel.wait = false; sel.from = 'me'; plan(); }
  const q = sel.live && trip?.on ? trip.at(trip.m) : me; dot.position.set(q[0], Math.max(0, H(...q)) + 1.5, q[1]);
  if (mode) follow();
  side(); draw();
}
function onErr(e) {
  if (e.code === 1) { stopWatch(); sel.wait = false; if (sel.live) { stopLive(); } if (sel.nav) { if (sel.from === 'me') sel.from = sel.id === 'lobby' ? 'bar' : 'lobby'; plan(); } toast('Location is off for this page. Turn it on in your phone\'s browser settings, then tap the arrow again.', 7000); }
  else if (!me) toast('Still looking for GPS. It works best outdoors.');
  side();
}
const stopWatch = () => { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; mode = 0; me = null; fix = null; dot.visible = false; draw(); };
const startWatch = () => {
  if (!navigator.geolocation) return toast('This browser has no location support.');
  if (watch === null) watch = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
};
setInterval(() => { if (sel.live && !trip?.there && !lost && Date.now() - lastFix > 15000) { lost = true; renderLive(); } }, 3000);
let compassOn = false;
async function startCompass() { // iPhones only allow this from a tap
  if (compassOn) return;
  try {
    const E = window.DeviceOrientationEvent; if (!E) return;
    if (E.requestPermission && await E.requestPermission() !== 'granted') return;
    compassOn = true;
    const f = e => {
      let h = e.webkitCompassHeading; if (h == null) { if (!e.absolute || e.alpha == null) return; h = 360 - e.alpha; }
      h = (h + (screen.orientation?.angle ?? 0)) % 360;
      if (heading !== null) { const d = turnOf(heading, h); if (Math.abs(d) < 2) return; h = (heading + d * .4 + 360) % 360; }
      heading = h; cone.visible = true; if (mode === 2) follow(); draw();
    };
    addEventListener('deviceorientationabsolute', f); addEventListener('deviceorientation', f);
  } catch { /* no compass: the dot still works */ }
}
function follow() {
  if (!me) return;
  if (sel.live && trip && mode === 2) { // look along the way you are walking, with you low on the screen
    const p = trip.on ? trip.at(trip.m) : me, az = heading ?? bearing(p, trip.at(trip.m + 12)), d = trip.d ?? view().d, a = az * Math.PI / 180;
    return fly({ t: [p[0] + Math.sin(a) * d * .1, p[1] - Math.cos(a) * d * .1], az: trip.there ? undefined : az, d, pol: trip.d ? .82 : undefined, ms: 350 }); // after a tap on Flat, trip.d is cleared
  }
  fly({ t: me, az: mode === 2 && heading !== null ? heading : undefined, ms: 250 });
}
$('locate').onclick = () => {
  startCompass(); startWatch(); if (sel.live) return recenter();
  if (!me) { mode = 1; if (far) toast(`You are about ${metres(far)} from the resort.`); else toast('Finding you…'); }
  else { mode = mode === 1 ? 2 : 1; if (mode === 2) toast(heading === null ? 'No compass reading yet.' : 'The map now turns with you.'); fly({ t: me, d: Math.min(view().d, 260), az: mode === 2 && heading !== null ? heading : undefined }); }
  side();
};

/* ---------- camera ---------- */
// az = compass direction the camera looks towards; pol = tilt from straight down; d = distance
const ty = (x, z) => Math.max(8, H(x, z)); // look at the ground, which climbs inland
const view = () => { const o = cam.position.clone().sub(ctl.target), s = new T.Spherical().setFromVector3(o); return { t: [ctl.target.x, ctl.target.z], az: (360 - s.theta * 180 / Math.PI) % 360, pol: s.phi, d: s.radius }; };
function put(v) { const s = new T.Spherical(v.d, Math.max(.001, v.pol), -v.az * Math.PI / 180); ctl.target.set(v.t[0], ty(...v.t), v.t[1]); cam.position.setFromSpherical(s).add(ctl.target); ctl.update(); draw(); }
let anim = 0;
function fly({ t, az, pol, d, ms = 600 }) {
  const a = view(), b = { t: t ?? a.t, az: az ?? a.az, pol: pol ?? a.pol, d: d ?? a.d }, id = ++anim, t0 = performance.now(), turn = (b.az - a.az + 540) % 360 - 180;
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) ms = 1;
  const step = now => {
    if (id !== anim) return;
    const k = Math.min(1, Math.max(0, (now - t0) / ms)), e = k * (2 - k), m = (x, y) => x + (y - x) * e;
    put({ t: [m(a.t[0], b.t[0]), m(a.t[1], b.t[1])], az: a.az + turn * e, pol: m(a.pol, b.pol), d: m(a.d, b.d) });
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function fit(pts) {
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...zs) - Math.min(...zs);
  const d = Math.max(200, (h + 60) / .33, (w + 60) / (.55 * Math.min(1.2, cam.aspect)));
  fly({ t: [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...zs) + Math.min(...zs)) / 2 + d * .03], d: Math.min(6000, d), az: 0, pol: Math.min(view().pol, .75) });
}
ctl.addEventListener('start', () => { anim++; if (mode) { mode = 0; side(); } $('recenter').hidden = !sel.live; });
ctl.addEventListener('change', () => { // keep the resort in reach
  const x = Math.max(WIDE.x0 + 60, Math.min(WIDE.x1 - 60, ctl.target.x)), z = Math.max(WIDE.z0 + 60, Math.min(WIDE.z1 - 60, ctl.target.z)), y = ty(x, z) - ctl.target.y;
  cam.position.x += x - ctl.target.x; cam.position.y += y; cam.position.z += z - ctl.target.z; ctl.target.set(x, y + ctl.target.y, z); draw();
});
$('north').onclick = () => { if (mode === 2) mode = 1; fly({ az: 0 }); side(); };
$('tilt').onclick = () => { if (trip) trip.d = null; fly({ pol: view().pol > .3 ? 0 : .95 }); };
function side() { $('locate').classList.toggle('on', mode > 0); }

/* ---------- drawing on demand ---------- */
let queued = false, lastT = 0, slow = 0, step = 0;
function pace(t) { // on a slow phone, drop resolution first, then shadows
  const d = t - lastT; lastT = t; if (d > 250) return; slow = d > 45 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 14 && step < 2) { slow = 0; if (++step === 1) renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); else sun.castShadow = false; resize(); }
}
function draw() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
const els = new Map(), v3 = new T.Vector3();
const PRI = { golf: 1.8, food: 4, pool: 3, service: 2, room: 1.5, wc: 1, mine: 6 };
const KEY = new Set(['lobby', 'spa', 'kids', 'gym', 'poolfam', 'pooladult', 'poolbreeze']), REACH = { golf: 700, food: 1300, mine: 1500, pool: 420, service: 330, room: 520, wc: 300 }; // how far out each kind of label shows
function paint(t) {
  queued = false; pace(t);
  const v = view(), k = Math.max(.6, v.d / 130); if (trip && Math.abs(Math.log(lineW(v.d) / trip.w)) > .35) drawLine();
  disc.scale.setScalar(k); if (heading !== null) disc.rotation.y = -heading * Math.PI / 180;
  renderer.render(scene, cam);
  $('north').firstElementChild.style.transform = `rotate(${-v.az}deg)`;
  $('tilt').textContent = v.pol > .3 ? 'Flat' : '3D';
  const W = innerWidth, VH = innerHeight, used = [[W - 68, 0, W, 250], ...(sel.live ? [[0, 0, W, 120]] : [])], list = places().filter(p => p.p).sort((a, b) => (b.id === sel.id) * 9 + PRI[b.cat] - (a.id === sel.id) * 9 - PRI[a.cat]);
  const seen = new Set();
  for (const p of list) {
    if (p.id !== sel.id && p.id !== sel.from && !(KEY.has(p.id) && v.d < 800) && !(p.id === 'lobby' && v.d > 1500) && p.cat !== tab && v.d > REACH[p.cat]) continue;
    let e = els.get(p.id);
    if (!e) { e = document.createElement('button'); els.set(p.id, e); $('labels').append(e); e.onclick = () => pick(p.id); }
    seen.add(p.id);
    const nm = p.cat === 'room' ? p.name.replace('Building ', '') : p.cat === 'wc' ? 'WC' : p.n ? String(p.n) : p.id === 'lobby' && v.d > 1500 ? 'The St. Regis' : p.name; if (e.textContent !== nm) { e.textContent = nm; e.w = 0; }
    const cls = `lb ${p.cat} ${p.c ?? ''} ${p.id === sel.id ? 'on' : ''}`; if (e.className !== cls) e.className = cls;
    const lp = p.lp && !(sel.nav && p.id === sel.id) ? p.lp : p.p; v3.set(lp[0], Math.max(0, H(...lp)) + (p.cat === 'pool' || p.cat === 'mine' || p.cat === 'golf' ? 3 : 10), lp[1]).project(cam);
    e.hidden = false; e.w ||= e.offsetWidth;
    const ax = (v3.x + 1) / 2 * W - 13, x = ax < W - 20 ? Math.min(ax, W - e.w - 6) : ax, y = (1 - v3.y) / 2 * VH - 13, box = [x, y, x + e.w, y + 27];
    const hit = v3.z > 1 || x < -e.w || x > W || y < -30 || y > VH || (sel.nav && p.id !== sel.id && p.id !== sel.from) || used.some(u => box[0] < u[2] + 3 && box[2] > u[0] - 3 && box[1] < u[3] + 3 && box[3] > u[1] - 3);
    if (hit) { e.hidden = true; continue; }
    used.push(box); e.style.transform = `translate(${x}px,${y}px)`;
  }
  for (const [id, e] of els) if (!seen.has(id)) { e.remove(); els.delete(id); }
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.setViewOffset(innerWidth, innerHeight, 0, innerWidth < 900 ? innerHeight * .1 : 0, innerWidth, innerHeight); cam.updateProjectionMatrix(); draw(); }
addEventListener('resize', resize);

/* ---------- panel ---------- */
const sel = { id: null, nav: false, live: false, wait: false, from: 'me', end: null };
let trip = null;
let tab = load('tab2', 'food'), open = innerWidth > 899, toastT, lock = null;
function toast(s, ms = 3800) { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms); }
const sheet = $('sheet');
const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
let near = null; const nearTo = p => { if (!me) return ''; if (!near || dist(near.from, me) > 5) near = reach(me); return metres(route(me, p, near).m); };

function home() {
  endNav(); sel.id = null; sheet._h = null;
  const l = places().filter(p => p.cat === tab || (tab === 'service' && p.cat === 'wc')).sort((a, b) => tab === 'room' ? a.name.localeCompare(b.name) : 0);
  if (me && tab !== 'room' && tab !== 'golf') l.sort((a, b) => (a.p ? dist(a.p, me) : 1e6) - (b.p ? dist(b.p, me) : 1e6));
  sheet.innerHTML = `<div class="top"><div><h1>Where to?</h1></div><button class="x" id="fold" aria-label="${open ? 'Hide' : 'Show'} list">${open ? '–' : '+'}</button></div>
  <div class="chips">${[['food', 'Food'], ['pool', 'Pools'], ['room', 'Rooms'], ['golf', 'Golf'], ['service', 'Services'], ['mine', 'Pins']].map(([k, n]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${n}</button>`).join('')}</div>
  ${open ? `<div class="list">${tab === 'room' ? `<p>Your building is the first two digits of your room number. Room 4101 is in building 4100.</p><div class="nums">${l.map(p => `<button data-id="${p.id}">${p.name.replace('Building ', '')}</button>`).join('')}</div>` : tab === 'golf' ? golfList(l) : l.map(p => `<button class="row ${p.cat}" data-id="${esc(p.id)}"><i></i><b>${esc(p.name)}</b><span>${nearTo(p.door ?? p.p)}</span></button>`).join('') || '<p>No pins yet. Tap + to save your room, a favorite chair or a meeting spot.</p>'}
  <p class="credit">Unofficial map. Trees are illustrative and slopes are drawn steeper than life. Hours can change, so check with the resort: +52 329 291 5800. Map data © OpenStreetMap contributors. Elevation: Mapzen Terrain Tiles (NASA, USGS, INEGI).</p></div>` : ''}`;
  sheet.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const was = tab; tab = b.dataset.t; open = true; if (tab === 'golf') { mode = 0; side(); fly(golfView()); } else if (was === 'golf') { if (me) { mode = 1; side(); fly({ t: me, d: 420, pol: .8 }); } else fly(startView()); } save('tab2', tab); home(); });
  sheet.querySelectorAll('[data-id]').forEach(b => b.onclick = () => pick(b.dataset.id));
  on('fold', () => { open = !open; home(); });
  draw();
}
const golfList = l => ['P', 'B'].map(c => `<h2>${c === 'P' ? 'Pacifico course' : 'Bahia course'}</h2><div class="nums six ${c}">${l.filter(p => p.c === c).map(p => `<button data-id="${p.id}" aria-label="${p.name}">${p.n}</button>`).join('')}</div>`).join('') + '<h2>Also here</h2>' + l.filter(p => !p.c).map(p => `<button class="row golf" data-id="${p.id}"><i></i><b>${esc(p.name)}</b><span>${nearTo(p.p)}</span></button>`).join('') + '<p>Hole numbers, tees and greens are from OpenStreetMap. Some fairway edges are approximate.</p>';
const golfView = () => ({ t: innerWidth < 700 ? [640, 640] : [500, 0], az: 0, pol: .4, d: Math.min(6600, 3100 / Math.min(1, cam.aspect * .95)) });
const startView = () => innerWidth < 700 ? { t: [-58, 28], az: 10, pol: .8, d: 1220 } : { t: [-75, 25], az: 28, pol: .92, d: 800 };
function pick(id) {
  const p = find(id); if (!p) return home();
  if (placing) return;
  endNav(); sel.id = id; sheet._h = null;
  const mine = p.cat === 'mine';
  sheet.innerHTML = `<div class="top"><div><h1>${esc(p.name)}</h1></div><button class="x" id="back" aria-label="Close">×</button></div>
  ${p.where ? `<p>${esc(p.where)}</p>` : ''}${p.hours ? `<p>${esc(p.hours)}</p>` : ''}
  <div class="acts">${p.n ? '<button class="go" id="go">Walk to tee</button><button id="green">Walk to green</button><button id="prev">Previous hole</button><button id="next">Next hole</button>' : '<button class="go" id="go">Directions</button>'}${mine ? '<button id="edit">Rename</button><button id="del">Delete</button>' : `${p.cat === 'room' ? '<button id="room">Save as my room</button>' : ''}${p.cat === 'golf' ? '' : '<button id="fix">Fix position</button>'}`}${moved[id] ? '<button id="undo">Undo my fix</button>' : ''}</div>`;
  on('back', home); on('go', () => nav()); on('green', () => nav(p.end)); on('prev', () => pick(`g${p.c}${(p.n + 16) % 18 + 1}`)); on('next', () => pick(`g${p.c}${p.n % 18 + 1}`));
  on('edit', () => form(p)); on('fix', () => place(p));
  on('room', () => form({ p: p.p, name: 'My room' }));
  on('undo', () => { delete moved[id]; save('moved', moved); pick(id); });
  let sure = false;
  on('del', e => { if (!sure) { sure = true; e.target.textContent = 'Tap again to delete'; return; } pins = pins.filter(q => q.id !== id); save('pins', pins); home(); });
  if (p.p) { mode = 0; side(); }
  if (p.n) fly({ t: [(p.p[0] + p.end[0]) / 2, (p.p[1] + p.end[1]) / 2], az: bearing(p.p, p.end), pol: .8, d: Math.max(420, dist(p.p, p.end) / .42) });
  else if (p.p) fly({ t: p.lp ?? p.p, d: Math.min(view().d, 300), pol: Math.max(.6, view().pol) });
  draw();
}

/* walking: first a preview, then live guidance */
const LOOK = { left: 'M18 21v-8a4 4 0 0 0-4-4H4M9 4L4 9l5 5', right: 'M6 21v-8a4 4 0 0 1 4-4h10M15 4l5 5-5 5', ahead: 'M12 21V4M5 11l7-7 7 7', there: 'M12 21s-7-6.500-7-12a7 7 0 0 1 14 0c0 5.500-7 12-7 12zM12 9.500v0' };
const arrow = k => `<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="${LOOK[k]}"/></svg>`;
const goal = () => { const p = find(sel.id); return p && (sel.end ?? p.door ?? p.p); };
const goalName = () => { const p = find(sel.id); return p ? p.n ? `${p.name} ${sel.end ? 'green' : 'tee'}` : p.name : ''; };
function nav(end = null) {
  Object.assign(sel, { nav: true, live: false, end, wait: !me, from: me ? 'me' : sel.id === 'lobby' ? 'bar' : 'lobby' });
  if (!me) startWatch();
  mode = 0; side(); plan();
}
function plan() { // work the route out once and show all of it
  const to = goal(), from = sel.from === 'me' ? me : (find(sel.from)?.door ?? find(sel.from)?.p);
  if (!to || !from) { sel.from = sel.id === 'lobby' ? 'bar' : 'lobby'; if (!to) return home(); return plan(); }
  setTrip(from, to); fit(trip.r.pts); renderNav();
}
function setTrip(from, to) { dropLine(); trip = follower(route([...from], to)); trip.w = 0; trip.on = true; trip.off = 0; drawLine(); }
function go() {
  if (!me) return toast('Still finding you. It works best outdoors.');
  if (sel.from !== 'me' || dist(me, trip.r.pts[0]) > 10) { sel.from = 'me'; setTrip(me, goal()); }
  sel.live = true; lost = false; lastFix = Date.now(); document.body.classList.add('live');
  navigator.wakeLock?.request('screen').then(l => { if (sel.live) lock = l; else l.release(); }).catch(() => { });
  startCompass(); track(5, Date.now()); recenter();
}
function recenter() { mode = 2; $('recenter').hidden = true; trip.d = 210; follow(); side(); }
$('recenter').onclick = recenter;
function track(acc, t) { // where along the fixed line am I?
  if (trip.there) return;
  const tol = Math.max(22, Math.min(50, acc * 2)); let n = trip.near(me, trip.m - 25, trip.m + 70);
  if (n.d > tol) { const far = trip.near(me, 0, trip.total); if (far.d <= tol && far.m > trip.m) n = far; } // rejoined further along
  if (n.d <= tol) { trip.off = 0; trip.on = true; if (n.m > trip.m || trip.m - n.m > 14) trip.m = n.m; } // small backward wobbles are GPS, not walking
  else if (acc <= 60) {
    if (!trip.off++) { trip.since = t; trip.left = me; } if (trip.off > 3) trip.on = false;
    if (trip.off >= 5 && t - trip.since >= 6000 && dist(me, trip.left) > 8) { const d = trip.d; setTrip(me, goal()); trip.d = d; toast('New route from here.', 2500); }
  }
  if (trip.total - trip.m < 10 || dist(me, goal()) < (find(sel.id)?.cat === 'room' ? 22 : 14)) { trip.there = true; lock?.release?.(); lock = null; }
  drawLine(true); renderLive();
}
function stopLive() { sel.live = false; document.body.classList.remove('live'); $('turn').hidden = $('recenter').hidden = true; lost = false; lock?.release?.(); lock = null; if (mode === 2) mode = me ? 1 : 0; }
function endNav() { stopLive(); sel.nav = sel.wait = false; sel.end = null; dropLine(); trip = null; }

const lineW = d => Math.max(2.2, Math.min(30, d / 120)), dropMesh = o => { scene.remove(o); o.geometry.dispose(); o.material.dispose(); };
function dropLine() { trip?.o?.forEach(dropMesh); if (trip) trip.o = null; }
function drawLine(moved) { // grey for the part already walked, colour for what is left, dots where there is no mapped path
  if (!trip) return; const w = trip.w && moved ? trip.w : lineW(trip.d && mode === 2 ? trip.d : view().d); dropLine(); trip.w = w; trip.o = [];
  const { cum, total, r, at } = trip, cutAt = (a, b) => [at(a), ...r.pts.filter((_, i) => cum[i] > a + .1 && cum[i] < b - .1), at(b)];
  const add = (g, c, y) => { const o = new T.Mesh(g, new T.MeshBasicMaterial({ color: c, side: T.DoubleSide, depthTest: false })); o.renderOrder = y; scene.add(o); trip.o.push(o); };
  const m = trip.there ? total : trip.m, a = r.lead > 5 ? Math.min(total, r.lead) : 0, b = r.tail > 5 ? Math.max(a, total - r.tail) : total;
  if (m > 1) add(ribbon(cutAt(0, m), w, 1.2), '#8d9a9c', 4);
  if (Math.max(a, m) < b - .5) { const l = cutAt(Math.max(a, m), b); add(ribbon(l, w * 1.6, 1.2), '#ffffff', 5); add(ribbon(l, w, 1.2), '#1c6fe8', 6); }
  const dots = []; for (const [p, q] of [[Math.max(0, m), a], [Math.max(b, m), total]]) for (let k = p; k < q; k += w * 1.9) dots.push(at(k));
  if (dots.length) for (const [f, c, y] of [[1.35, '#ffffff', 5], [.95, '#1c6fe8', 6]]) { const v = [], g = new T.BufferGeometry(); for (const q of dots) { const h = Math.max(0, H(...q)) + 1.2; for (let k = 0; k < 10; k++) for (const j of [null, k, k + 1]) v.push(q[0] + (j === null ? 0 : Math.cos(j * Math.PI / 5) * w * f / 2), h, q[1] + (j === null ? 0 : Math.sin(j * Math.PI / 5) * w * f / 2)); } g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); add(g, c, y); }
  draw();
}

const feet = (id, h) => { const e = $(id); if (e._h !== h) { e._h = h; e.innerHTML = h; } }; // only touch the page when the words change
const clock = m => new Date(Date.now() + m / 75 * 60000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function lastWord() { const { r, total, at } = trip; const a = turnOf(bearing(at(total - r.tail - 10), at(total - r.tail)), bearing(at(total - r.tail), at(total))); return r.tail > 4 && Math.abs(a) > 35 && Math.abs(a) < 150 ? `${goalName()} is on your ${a > 0 ? 'right' : 'left'}` : `Arrive at ${goalName()}`; }
const setOff = () => { const { r } = trip; return r.lead > 8 ? 'Walk to the path' : `Head ${compassWord(bearing(trip.at(0), trip.at(15)))}`; };
function stepList() {
  const l = [{ m: 0, text: setOff(), kind: 'ahead' }, ...trip.steps, { m: trip.total, text: lastWord(), kind: 'there' }];
  return `<ol class="steps">${l.map((s, i) => `<li class="${s.m < trip.m - 3 ? 'past' : ''}">${arrow(s.kind)}<b>${esc(s.text)}</b><span>${i < l.length - 1 ? metres(Math.max(5, l[i + 1].m - s.m)) : ''}</span></li>`).join('')}</ol>`;
}
let showSteps = false;
function renderLive() {
  if (!sel.live || !trip) return;
  const left = Math.max(0, trip.total - trip.m), next = trip.steps.find(s => s.m > trip.m + 3), then = next && trip.steps.find(s => s.m > next.m);
  let k, big, small;
  if (trip.there) { k = 'there'; big = 'You have arrived'; small = goalName(); }
  else if (!trip.on) { k = 'ahead'; big = 'Head back to the blue line'; small = 'Or keep going and the route will update.'; }
  else if (next) { const d = next.m - trip.m; k = d > 120 ? 'ahead' : next.kind; big = d < 9 ? next.text : `${metres(Math.max(5, d))}`; small = d < 9 ? (then && then.m - next.m < 40 ? 'Then ' + then.text.toLowerCase() : 'Now') : d > 120 ? `Keep following the path, then ${next.text[0].toLowerCase()}${next.text.slice(1)}` : next.text; }
  else { k = left < 25 ? 'there' : 'ahead'; big = metres(Math.max(5, left)); small = lastWord(); }
  if (lost && !trip.there) small = 'GPS signal lost. Keep following the line.';
  $('turn').hidden = false; feet('turn', `${arrow(k)}<div><b>${esc(big)}</b><span>${esc(small)}</span></div>`);
  // the buttons stay in place between updates, so a tap is never lost to a redraw
  const state = [trip.there, showSteps, trip.steps.filter(s => s.m < trip.m - 3).length, trip.total].join();
  if (sheet._h !== state) {
    const y = sheet.querySelector('.list')?.scrollTop ?? 0; sheet._h = state;
    sheet.innerHTML = `<div class="top"><div><p class="big" id="eta"></p><p id="rest"></p></div>${trip.there ? '' : `<button id="list">${showSteps ? 'Hide steps' : 'Steps'}</button>`}<button class="${trip.there ? 'go' : 'end'}" id="stop">${trip.there ? 'Done' : 'End'}</button></div>${showSteps && !trip.there ? `<div class="list">${stepList()}</div>` : ''}`;
    if (showSteps && !trip.there) sheet.querySelector('.list').scrollTop = y;
    on('stop', home); on('list', () => { showSteps = !showSteps; renderLive(); });
  }
  const say = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  say('eta', trip.there ? 'Here' : mins(left)); say('rest', trip.there ? goalName() : `${metres(left)}, arrive ${clock(left)}`);
}
function renderNav() {
  const p = find(sel.id); if (!p || !trip) return home();
  if (document.activeElement?.id === 'from') return;
  const opts = [{ id: 'me', name: me ? 'Where I am' : 'Where I am (finding you)' }, ...places().filter(q => q.p && q.id !== p.id)], r = trip.r, cur = sel.wait ? 'me' : sel.from;
  sheet._h = null;
  sheet.innerHTML = `<div class="top"><div><h1>${esc(goalName())}</h1><p class="big">${mins(r.m)}, ${metres(r.m)}</p></div><button class="x" id="back" aria-label="Close directions">×</button></div>
  ${sel.wait ? '<p class="note">Finding you. Until then, this is the way from the front desk.</p>'.replace('the front desk', esc(find(sel.from).name)) : r.lead > 30 || r.tail > 30 ? '<p class="note">The dotted part has no mapped path. Take the easiest way across.</p>' : ''}
  <label for="from">Start from</label><select id="from">${opts.map(q => `<option value="${esc(q.id)}" ${q.id === cur ? 'selected' : ''}>${esc(q.name)}</option>`).join('')}</select>
  <div class="acts">${cur === 'me' ? '<button class="go" id="start">Start</button>' : ''}<button id="list">${showSteps ? 'Hide steps' : 'Steps'}</button></div>${showSteps ? `<div class="list">${stepList()}</div>` : ''}`;
  on('back', () => { const id = sel.id; endNav(); pick(id); }); on('start', go); on('list', () => { showSteps = !showSteps; renderNav(); });
  $('from').onchange = e => { const v = e.target.value; e.target.blur(); if (v === 'me' && !me) { sel.wait = true; startWatch(); renderNav(); } else { sel.wait = false; sel.from = v; plan(); } };
}

/* saving pins and fixing positions */
let placing = false;
function place(p, start) { // p = existing place to correct, or null for a new pin
  endNav(); placing = true; mode = 0; side(); $('cross').hidden = false;
  if (start) fly({ t: start, d: Math.min(view().d, 260) }); else if (p?.p) fly({ t: p.p, d: Math.min(view().d, 260) });
  sheet.innerHTML = `<div class="top"><div><h1>${p ? 'Move ' + esc(p.name) : 'Save a pin'}</h1><p>Slide the map until the marker is on the spot.</p></div><button class="x" id="back" aria-label="Cancel">×</button></div>
  <div class="acts"><button class="go" id="here">Use marker</button>${me ? '<button id="mine">Use where I am</button>' : ''}</div>`;
  const stop = () => { placing = false; $('cross').hidden = true; };
  const done = q => { stop(); q = q.map(n => Math.round(n * 10) / 10); if (p) { moved[p.id] = q; save('moved', moved); pick(p.id); } else form({ p: q }); };
  on('back', () => { stop(); p ? pick(p.id) : home(); });
  on('here', () => { const q = ground(innerWidth / 2, $('cross').getBoundingClientRect().bottom); q ? done(q) : toast('Point the marker at the ground.'); });
  on('mine', () => done([...me]));
}
$('add').onclick = () => { if (!placing) { sel.id = null; place(null); } };
function form(p) {
  sheet.innerHTML = `<form id="f"><div class="top"><div><h1>${p.id ? 'Rename pin' : 'Name this pin'}</h1></div><button type="button" class="x" id="back" aria-label="Cancel">×</button></div>
  <label for="nm">Name</label><input id="nm" maxlength="30" autocomplete="off" value="${esc(p.name ?? '')}">
  <div class="chips">${['My room', 'Pool chair', 'Meet here'].map(n => `<button type="button" data-n="${n}">${n}</button>`).join('')}</div><div class="acts"><button class="go">Save pin</button></div></form>`;
  on('back', () => p.id ? pick(p.id) : home());
  sheet.querySelectorAll('[data-n]').forEach(b => b.onclick = () => $('nm').value = b.dataset.n);
  $('f').onsubmit = e => {
    e.preventDefault(); const name = $('nm').value.trim() || 'My pin';
    if (p.id) pins = pins.map(q => q.id === p.id ? { ...q, name } : q); else { p = { id: 'pin' + Date.now(), p: p.p }; pins.push({ ...p, name }); }
    $('nm').blur(); save('pins', pins); tab = 'mine'; pick(p.id);
  };
}

/* tapping the map */
const ray = new T.Raycaster();
const aim = (x, y) => ray.setFromCamera(new T.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), cam);
const ground = (x, y) => { aim(x, y); const q = ray.intersectObjects(land)[0]?.point; return q && [q.x, q.z]; };
let down = null, touches = 0;
canvas.addEventListener('pointerdown', e => { touches++; down = touches === 1 ? [e.clientX, e.clientY, e.timeStamp] : null; });
const upd = () => touches = Math.max(0, touches - 1);
canvas.addEventListener('pointercancel', () => { upd(); down = null; });
canvas.addEventListener('pointerup', e => {
  upd(); if (!down || placing || sel.nav) return;
  if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 9 || e.timeStamp - down[2] > 500) return;
  aim(e.clientX, e.clientY);
  const b = ray.intersectObjects(pickable)[0]; if (b) pick(b.object.userData.id);
});

/* ---------- start ---------- */
resize();
put(startView());
home();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { draw(); if (watch !== null) { navigator.geolocation.clearWatch(watch); watch = null; startWatch(); } // phones often stop GPS while the screen is off
  if (sel.live && !trip?.there) navigator.wakeLock?.request('screen').then(l => lock = l).catch(() => { }); } });
if ('serviceWorker' in navigator) {
  // a newer map downloads in the background; it is shown at once unless someone is following directions
  let busy = 0; const had = !!navigator.serviceWorker.controller; for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => busy = Date.now(), { capture: true, passive: true });
  let fresh = false; const swap = () => { if (fresh && !trip && Date.now() - busy > 4000) { fresh = false; location.reload(); } };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; fresh = true; swap(); if (fresh) toast('A newer map is ready. It will show when you pause.'); });
  setInterval(swap, 2000); document.addEventListener('visibilitychange', () => { if (!document.hidden) navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => { }); });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready).then(() => {
    if (!load('told', false)) { save('told', true); toast('Saved for offline use.'); }
  }).catch(() => toast('Offline copy could not be saved. The map still works while you are connected.'));
}
navigator.storage?.persist?.();
