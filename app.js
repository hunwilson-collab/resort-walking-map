// Coordinates: metres from the map origin. x = east, z = south, y = up.
import * as T from 'three';
import { MapControls } from './vendor/MapControls.js';
import D from './mapdata.js';
import { build, H } from './model.js';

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
const cam = new T.PerspectiveCamera(32, 1, 8, 4000);
const ctl = new MapControls(cam, canvas);
Object.assign(ctl, { enableDamping: false, minDistance: 45, maxDistance: 1500, maxPolarAngle: 1.38, zoomSpeed: 1.2, zoomToCursor: true });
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
const places = () => [...D.places.map(p => moved[p.id] ? { ...p, p: moved[p.id] } : p), ...pins.map(p => ({ ...p, cat: 'mine' }))];
const find = id => places().find(p => p.id === id);

/* ---------- routing ---------- */
const adj = D.nodes.map(() => []);
for (const [a, b, w, x] of D.edges) { const l = dist(D.nodes[a], D.nodes[b]); adj[a].push([b, l, w, x]); adj[b].push([a, l, w, x]); }
const inPoly = (p, q) => { let r = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
const walls = [...D.buildings.map(b => b.p), ...D.slabs.map(b => b.p), ...D.pools.map(b => b.p), ...D.blocks.map(b => { const t = b.a * Math.PI / 180, c = Math.cos(t), n = Math.sin(t); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.c[0] + i * b.w / 2 * c - j * b.d / 2 * n, b.c[1] + i * b.w / 2 * n + j * b.d / 2 * c]); })];
function snaps(p) { // ways onto the paths: the closest one, plus any within 45 m that do not cut through a building or pool
  const l = D.edges.map(([a, b, w, x]) => {
    const A = D.nodes[a], B = D.nodes[b], dx = B[0] - A[0], dz = B[1] - A[1], L = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dz) / L)), q = [A[0] + t * dx, A[1] + t * dz];
    return { d: dist(p, q), q, a, b, w, x };
  }).sort((m, n) => m.d - n.d);
  const block = walls.filter(q => !inPoly(p, q));
  return l.filter((s, i) => !i || (s.d < 45 && !block.some(q => { for (let k = 1; k < 16; k++) if (inPoly([p[0] + (s.q[0] - p[0]) * k / 16, p[1] + (s.q[1] - p[1]) * k / 16], q)) return true; })));
}
const OFF = 1.6; // walking off the drawn paths counts as longer
function route(from, to) {
  if (dist(from, to) < 12) return { pts: [from, to], m: dist(from, to), approx: false };
  const S = snaps(from), E = snaps(to), N = D.nodes, cost = N.map(() => Infinity), prev = [], ap = [], first = [], done = new Set(), q = new Set();
  for (const s of S) for (const n of [s.a, s.b]) { const c = s.d * OFF + dist(s.q, N[n]) * s.w; if (c < cost[n]) { cost[n] = c; ap[n] = s.x; first[n] = s; q.add(n); } }
  while (q.size) {
    let u, m = Infinity; for (const n of q) if (cost[n] < m) { m = cost[n]; u = n; }
    q.delete(u); done.add(u);
    for (const [v, l, w, x] of adj[u]) if (!done.has(v) && m + l * w < cost[v]) { cost[v] = m + l * w; prev[v] = u; ap[v] = ap[u] || x; q.add(v); }
  }
  let best = { c: Infinity };
  for (const e of E) {
    for (const n of [e.a, e.b]) { const c = cost[n] + dist(N[n], e.q) * e.w + e.d * OFF; if (c < best.c) best = { c, e, n }; }
    for (const s of S) if (s.a === e.a && s.b === e.b) { const c = (s.d + e.d) * OFF + dist(s.q, e.q) * e.w; if (c < best.c) best = { c, e, s }; }
  }
  if (!isFinite(best.c)) return null;
  const { e } = best, mid = []; let s = best.s, n = best.n;
  if (!s) for (; ; n = prev[n]) { mid.unshift(N[n]); if (prev[n] === undefined) { s = first[n]; break; } }
  const pts = [from, s.q, ...mid, e.q, to];
  let m = 0; for (let i = 1; i < pts.length; i++) m += dist(pts[i - 1], pts[i]);
  return { pts, m, approx: Math.max(s.d, e.d) > 22 };
}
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

function onPos(g) {
  const p = toXZ(g.coords.latitude, g.coords.longitude), off = Math.hypot(...p), first = !me && !far;
  if (off > 700) {
    me = null; dot.visible = false; mode = 0; far = off;
    if (first) toast(`You are about ${metres(off)} from the resort. Your dot appears once you are there.`, 6000);
  } else {
    if (far) $('toast').hidden = true;
    me = p; far = null; dot.visible = true; dot.position.set(p[0], Math.max(0, H(...p)) + 1.5, p[1]); halo.scale.setScalar(Math.max(3, g.coords.accuracy));
    if (first && g.coords.accuracy > 30) toast(`GPS is only good to about ${metres(g.coords.accuracy)} right now. It improves in the open.`);
    if (mode) follow();
    if (sel.nav && sel.from === 'me') { drawRoute(); renderNav(); }
  }
  side(); draw();
}
function onErr(e) {
  if (e.code === 1) { stopWatch(); toast('Location is off for this page. Turn it on in your phone\'s browser settings, then tap the arrow again.', 7000); }
  else if (!me) toast('Still looking for GPS. It works best outdoors.');
  side();
}
const stopWatch = () => { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; mode = 0; me = null; dot.visible = false; draw(); };
const startWatch = () => {
  if (!navigator.geolocation) return toast('This browser has no location support.');
  if (watch === null) watch = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
};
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
      if (heading !== null && Math.abs((h - heading + 540) % 360 - 180) < 2) return;
      heading = h; cone.visible = true; if (mode === 2) follow(); draw();
    };
    addEventListener('deviceorientationabsolute', f); addEventListener('deviceorientation', f);
  } catch { /* no compass: the dot still works */ }
}
function follow() { if (me) fly({ t: me, az: mode === 2 && heading !== null ? heading : undefined, ms: 250 }); }
$('locate').onclick = () => {
  startCompass(); startWatch();
  if (!me) { mode = 1; if (far) toast(`You are about ${metres(far)} from the resort.`); else toast('Finding you…'); }
  else { mode = mode === 1 ? 2 : 1; if (mode === 2) toast(heading === null ? 'No compass reading yet.' : 'The map now turns with you.'); fly({ t: me, d: Math.min(view().d, 260), az: mode === 2 && heading !== null ? heading : undefined }); }
  side();
};

/* ---------- camera ---------- */
// az = compass direction the camera looks towards; pol = tilt from straight down; d = distance
const TY = 8;
const view = () => { const o = cam.position.clone().sub(ctl.target), s = new T.Spherical().setFromVector3(o); return { t: [ctl.target.x, ctl.target.z], az: (360 - s.theta * 180 / Math.PI) % 360, pol: s.phi, d: s.radius }; };
function put(v) { const s = new T.Spherical(v.d, Math.max(.001, v.pol), -v.az * Math.PI / 180); ctl.target.set(v.t[0], TY, v.t[1]); cam.position.setFromSpherical(s).add(ctl.target); ctl.update(); draw(); }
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
  fly({ t: [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...zs) + Math.min(...zs)) / 2 + d * .03], d: Math.min(1100, d), az: 0, pol: Math.min(view().pol, .75) });
}
ctl.addEventListener('start', () => { anim++; if (mode) { mode = 0; side(); } });
ctl.addEventListener('change', () => { // keep the resort in reach
  const x = Math.max(-260, Math.min(200, ctl.target.x)), z = Math.max(-260, Math.min(260, ctl.target.z)), y = TY - ctl.target.y;
  cam.position.x += x - ctl.target.x; cam.position.y += y; cam.position.z += z - ctl.target.z; ctl.target.set(x, TY, z); draw();
});
$('north').onclick = () => { if (mode === 2) mode = 1; fly({ az: 0 }); side(); };
$('tilt').onclick = () => fly({ pol: view().pol > .3 ? 0 : .95 });
function side() { $('locate').classList.toggle('on', mode > 0); }

/* ---------- drawing on demand ---------- */
let queued = false, lastT = 0, slow = 0, step = 0;
function pace(t) { // on a slow phone, drop resolution first, then shadows
  const d = t - lastT; lastT = t; if (d > 250) return; slow = d > 45 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 14 && step < 2) { slow = 0; if (++step === 1) renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); else sun.castShadow = false; resize(); }
}
function draw() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
const els = new Map(), v3 = new T.Vector3();
const PRI = { food: 4, pool: 3, service: 2, room: 1.5, wc: 1, mine: 6 };
const KEY = new Set(['lobby', 'spa', 'kids', 'gym', 'poolfam', 'pooladult', 'poolbreeze']), REACH = { food: 1300, mine: 1500, pool: 420, service: 330, room: 520, wc: 300 }; // how far out each kind of label shows
function paint(t) {
  queued = false; pace(t);
  const v = view(), k = Math.max(.6, v.d / 130);
  disc.scale.setScalar(k); if (heading !== null) disc.rotation.y = -heading * Math.PI / 180;
  renderer.render(scene, cam);
  $('north').firstElementChild.style.transform = `rotate(${-v.az}deg)`;
  $('tilt').textContent = v.pol > .3 ? 'Flat' : '3D';
  const W = innerWidth, VH = innerHeight, used = [[W - 68, 0, W, 250]], list = places().filter(p => p.p).sort((a, b) => (b.id === sel.id) * 9 + PRI[b.cat] - (a.id === sel.id) * 9 - PRI[a.cat]);
  const seen = new Set();
  for (const p of list) {
    if (p.id !== sel.id && p.id !== sel.from && !(KEY.has(p.id) && v.d < 800) && p.cat !== tab && v.d > REACH[p.cat]) continue;
    let e = els.get(p.id);
    if (!e) { e = document.createElement('button'); els.set(p.id, e); $('labels').append(e); e.onclick = () => pick(p.id); }
    seen.add(p.id);
    const nm = p.cat === 'room' ? p.name.replace('Building ', '') : p.cat === 'wc' ? 'WC' : p.name; if (e.textContent !== nm) { e.textContent = nm; e.w = 0; }
    const cls = `lb ${p.cat} ${p.id === sel.id ? 'on' : ''}`; if (e.className !== cls) e.className = cls;
    v3.set(p.p[0], Math.max(0, H(...p.p)) + (p.cat === 'pool' || p.cat === 'mine' ? 3 : 10), p.p[1]).project(cam);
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
const sel = { id: null, nav: false, from: 'me' };
let tab = load('tab2', 'food'), open = innerWidth > 899, line = null, toastT, lock = null;
function toast(s, ms = 3800) { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms); }
const sheet = $('sheet');
const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
const nearTo = p => me ? metres(route(me, p)?.m ?? dist(me, p)) : '';

function home() {
  sel.id = null; endNav();
  const l = places().filter(p => p.cat === tab || (tab === 'service' && p.cat === 'wc')).sort((a, b) => tab === 'room' ? a.name.localeCompare(b.name) : 0);
  if (me && tab !== 'room') l.sort((a, b) => (a.p ? dist(a.p, me) : 1e6) - (b.p ? dist(b.p, me) : 1e6));
  sheet.innerHTML = `<div class="top"><div><h1>Where to?</h1></div><button class="x" id="fold" aria-label="${open ? 'Hide' : 'Show'} list">${open ? '–' : '+'}</button></div>
  <div class="chips">${[['food', 'Food'], ['pool', 'Pools'], ['room', 'Rooms'], ['service', 'Services'], ['mine', 'Pins']].map(([k, n]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${n}</button>`).join('')}</div>
  ${open ? `<div class="list">${tab === 'room' ? `<p>Your building is the first two digits of your room number. Room 4101 is in building 4100.</p><div class="nums">${l.map(p => `<button data-id="${p.id}">${p.name.replace('Building ', '')}</button>`).join('')}</div>` : l.map(p => `<button class="row ${p.cat}" data-id="${esc(p.id)}"><i></i><b>${esc(p.name)}</b><span>${nearTo(p.p)}</span></button>`).join('') || '<p>No pins yet. Tap + to save your room, a favorite chair or a meeting spot.</p>'}
  <p class="credit">Unofficial map. Trees are illustrative and slopes are drawn steeper than life. Hours can change, so check with the resort: +52 329 291 5800. Map data © OpenStreetMap contributors. Elevation: Mapzen Terrain Tiles (NASA, USGS, INEGI).</p></div>` : ''}`;
  sheet.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; open = true; save('tab2', tab); home(); });
  sheet.querySelectorAll('[data-id]').forEach(b => b.onclick = () => pick(b.dataset.id));
  on('fold', () => { open = !open; home(); });
  draw();
}
function pick(id) {
  const p = find(id); if (!p) return home();
  if (placing) return;
  endNav(); sel.id = id;
  const mine = p.cat === 'mine';
  sheet.innerHTML = `<div class="top"><div><h1>${esc(p.name)}</h1></div><button class="x" id="back" aria-label="Close">×</button></div>
  ${p.where ? `<p>${esc(p.where)}</p>` : ''}${p.hours ? `<p>${esc(p.hours)}</p>` : ''}
  <div class="acts">${p.p ? '<button class="go" id="go">Walk there</button>' : ''}${mine ? '<button id="edit">Rename</button><button id="del">Delete</button>' : `${p.cat === 'room' ? '<button id="room">Save as my room</button>' : ''}<button id="fix">Fix position</button>`}${moved[id] ? '<button id="undo">Undo my fix</button>' : ''}</div>`;
  on('back', home); on('go', () => nav());
  on('edit', () => form(p)); on('fix', () => place(p));
  on('room', () => form({ p: p.p, name: 'My room' }));
  on('undo', () => { delete moved[id]; save('moved', moved); pick(id); });
  let sure = false;
  on('del', e => { if (!sure) { sure = true; e.target.textContent = 'Tap again to delete'; return; } pins = pins.filter(q => q.id !== id); save('pins', pins); home(); });
  if (p.p && !mode) fly({ t: p.p, d: Math.min(view().d, 300), pol: Math.max(.6, view().pol) });
  draw();
}

/* walking */
function nav() {
  sel.nav = true; sel.from = me ? 'me' : (sel.id === 'lobby' ? 'bar' : 'lobby');
  if (!me) { startWatch(); }
  mode = 0; side();
  if (drawRoute()) fit(line.r.pts);
  renderNav();
  navigator.wakeLock?.request('screen').then(l => { if (sel.nav) lock = l; else l.release(); }).catch(() => { });
}
function endNav() { sel.nav = false; if (line) { line.o.forEach(o => { scene.remove(o); o.geometry.dispose(); o.material.dispose(); }); line = null; } lock?.release?.(); lock = null; }
function drawRoute() {
  const to = find(sel.id)?.p, from = sel.from === 'me' ? me : find(sel.from)?.p;
  if (line) { line.o.forEach(o => { scene.remove(o); o.geometry.dispose(); o.material.dispose(); }); line = null; }
  const r = to && from && route(from, to); if (!r) return false;
  const mk = (pts, w, c, y) => { const o = new T.Mesh(ribbon(pts, w, 1.2), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide, depthTest: false })); o.renderOrder = y; scene.add(o); return o; };
  line = { r, o: [mk(r.pts, 6, '#ffffff', 5), mk(r.pts, 3.8, '#d6236a', 6)] };
  draw(); return true;
}
function renderNav() {
  const p = find(sel.id), r = line?.r, there = r && sel.from === 'me' && dist(me, p.p) < 15;
  const opts = [...(me ? [{ id: 'me', name: 'Where I am' }] : []), ...places().filter(q => q.p && q.id !== p.id)];
  if (document.activeElement?.id === 'from') return;
  sheet.innerHTML = `<div class="top"><div><p>${there ? 'You have arrived' : 'Walking to'}</p><h1>${esc(p.name)}</h1></div><button class="x" id="back" aria-label="End directions">×</button></div>
  ${r ? `<p class="big">${mins(r.m)}, ${metres(r.m)}</p>${r.approx ? '<p class="note">One stretch has no mapped path, so follow the paths you see.</p>' : ''}` : '<p>No walking route found from there.</p>'}
  <label for="from">Start from</label><select id="from">${opts.map(q => `<option value="${esc(q.id)}" ${q.id === sel.from ? 'selected' : ''}>${esc(q.name)}</option>`).join('')}</select>`;
  on('back', () => pick(p.id));
  $('from').onchange = e => { sel.from = e.target.value; e.target.blur(); if (drawRoute()) fit(line.r.pts); renderNav(); };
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
const ground = (x, y) => { aim(x, y); const q = ray.intersectObject(land)[0]?.point; return q && [q.x, q.z]; };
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
put(innerWidth < 700 ? { t: [-58, 28], az: 10, pol: .8, d: 1220 } : { t: [-75, 25], az: 28, pol: .92, d: 800 });
home();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { draw(); if (sel.nav) navigator.wakeLock?.request('screen').then(l => lock = l).catch(() => { }); } });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    if (!load('told', false)) { save('told', true); toast('Saved for offline use.'); }
  }).catch(() => toast('Offline copy could not be saved. The map still works while you are connected.'));
}
navigator.storage?.persist?.();
