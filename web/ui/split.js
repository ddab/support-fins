import { t } from './i18n.js';
/**
 * Split (the top bar's button): cut the part in two across a bed axis with a glue seam
 * between the halves (split.js draws it), each half a model of its own on the plate.
 *
 * While its panel is open the cut shows on the part -- a sheet where it goes and the
 * skirt itself -- and follows the sliders, clicks on the part and the part's pose. Nothing
 * is changed until Split part; the toast's Undo (plates.js splitLive) brings the whole
 * part back.
 *
 * Clicks place the cut, or (Add skirt, Remove) say where the skirt goes: with a brush, or a
 * whole flat side at a time, starting from all of it or from none (Brush on). These masks
 * are kept on the PART, so they stay on their stretch of wall when the cut moves along it
 * or the part is turned.
 *
 * One piece: the cut takes off only the piece clicked, `pick`, also kept on the part.
 *
 * The geometry is worked out in a Worker (splitworker.js). While the brush is down nothing
 * is: the stroke is only coloured onto the skirt already showing, and drawn for real after.
 *
 * A half the cut leaves in several loose pieces comes back as that many models.
 *
 * The halves come back stood on the cut, the skirt pointing up, whichever way the cut
 * ran: that is how the skirt prints without support.
 */
import * as THREE from 'three';
import { el } from './dom.js';
import { scene, renderer, camera, controls, raycaster, requestRender } from './scene.js';
import { part, partName, topology } from './part.js';
import { pickFace, setGizmo, layActive } from './pose.js';
import { planeBusy } from './section.js';
import { splitLive, isBusy } from './plates.js';
import { faceAdjacency } from '../planes.js';
import { SPLIT } from '../split.js';

const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const SLIDE = 1000;
const EDGE = 0.1;           // mm of the part a cut leaves at either end
const SQUARE = 0.9999;      // a face this square to the cut (cosine) is one to cut flush with
const FIELDS = { gap: 'split-gap', height: 'split-height', clearance: 'split-clear', thick: 'split-thick' };
const KEY = 'sf.split';

let open = false, axis = 'z', flip = false, side = 'outside';
let at = 0;                 // the skirt half's cut face, mm along the axis from the part's low end
let flush = false;          // a click put it on a face of the part
let span = 0;               // the part's length along it
let stood = null;           // the part's box stood on the cut, as last measured (stance)
let asked = 0;              // the newest preview asked for: an older one landing late is dropped
let tool = 'cut', using = 'brush';      // what a click does: 'cut', 'out', 'back'; and with what
// the masks, in the order made: { out, dir, dots: [{ p: Vector3, r }] } or { out, dir, faces },
// in the part's frame, `dir` the cut's axis there
let masks = [];
let bare = false;           // start from no skirt, and brush it on
let one = false, pick = null;           // cut off one piece only: the one at this point, on the part
let area = null;            // where that is, as the last preview found
let stroke = null;          // { id, mask, orbit } while the brush is down
let closed = false;         // the part is a closed solid, as the last preview found
let drawing = false, again = false;     // a preview is being worked out; another is wanted after it

// ---------------------------------------------------------------- the fields

try {
  const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  bare = kept.bare === true;
  for (const [k, id] of Object.entries(FIELDS)) if (Number.isFinite(kept[k])) el(id).value = kept[k];
} catch { /* storage off, or junk in it */ }

/** The seam's sizes off the fields, each held to its own limits. */
function sizes() {
  const out = {};
  for (const [k, id] of Object.entries(FIELDS)) {
    const f = el(id), v = f.valueAsNumber;
    out[k] = Number.isFinite(v) ? Math.min(+f.max, Math.max(+f.min, v)) : SPLIT[k];
  }
  return out;
}

const keepSizes = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...sizes(), bare })); } catch { /* storage off */ } };

// ------------------------------------------------------------------ the worker

let worker = null, sentFor = null, jobs = 0;        // sentFor: the geometry the worker has
const CLOSED = 'closed';                            // its panel went away meanwhile
const waiting = new Map();                          // id -> [resolve, reject]

function stopWorker(why) {
  worker?.terminate();
  worker = sentFor = null;
  for (const [, reject] of waiting.values()) reject(new Error(why));
  waiting.clear();
}

/** Have the part cut: split.js's splitSolid, or { open: true } when it isn't a closed solid. */
function cutPart(turn, cut, opts) {
  if (!worker) {
    worker = new Worker(new URL('../splitworker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) w?.[1](new Error(data.error)); else w?.[0](data.open ? { open: true } : data.r);
    };
    worker.onerror = (e) => { e.preventDefault(); stopWorker(e.message || 'worker failed'); };
  }
  const id = ++jobs, fresh = sentFor !== part.geometry;
  sentFor = part.geometry;
  worker.postMessage({ id, turn: [...turn.elements], at: cut, opts,
    positions: fresh ? Float32Array.from(part.geometry.getAttribute('position').array) : null });
  return new Promise((resolve, reject) => { waiting.set(id, [resolve, reject]); });
}

// ------------------------------------------------------------------ on screen

const show = new THREE.Group();          // print space, the cut's axis along its own Z
show.visible = false;
const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
  color: 0xffb454, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false,
}));
const skirt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({
  color: 0xffb454, roughness: 0.6, side: THREE.DoubleSide,
}));
// the skirt again, faint through the part: an inside one is out of sight
const through = new THREE.Mesh(skirt.geometry, new THREE.MeshBasicMaterial({
  color: 0xffb454, transparent: true, opacity: 0.3, depthTest: false, depthWrite: false,
}));
// where a click would put the cut
const aim = new THREE.Mesh(sheet.geometry, new THREE.MeshBasicMaterial({
  color: 0x4da3ff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false,
}));
aim.visible = false;
// the skirt that has been left out, and the brush
const gone = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
  color: 0xe0187a, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false,
}));
const brush = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 64), new THREE.MeshBasicMaterial({
  color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
}));
brush.visible = false;

// Strokes not yet in the geometry, seen from above the cut: red where skirt is coming off,
// green where it is going on. The skirt shows it at once, whatever the part takes to work out.
const PAINT = 1024;
const paint = document.createElement('canvas').getContext('2d');
paint.canvas.width = paint.canvas.height = PAINT;
const painted = new THREE.CanvasTexture(paint.canvas);
painted.generateMipmaps = false;
painted.minFilter = THREE.LinearFilter;
const frame = { value: new THREE.Vector3(0, 0, 1) };       // its low corner and size, mm
/** Have `m` show `color` where the paint's `channel` is. */
function paintable(m, channel, color, opacity) {
  m.onBeforeCompile = (s) => {
    s.uniforms.paint = { value: painted };
    s.uniforms.frame = frame;
    s.uniforms.paintColor = { value: new THREE.Color(color) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAbove;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAbove = position.xy;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAbove;\nuniform sampler2D paint;\nuniform vec3 frame;\nuniform vec3 paintColor;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (texture2D(paint, (vAbove - frame.xy) / frame.z).${channel} > 0.5) diffuseColor = vec4(paintColor, ${opacity.toFixed(2)});`);
  };
  m.customProgramCacheKey = () => `split-${channel}-${opacity}`;
}
paintable(skirt.material, 'r', 0xe0187a, 1);
paintable(through.material, 'r', 0xe0187a, 0.3);
paintable(gone.material, 'g', 0xffb454, 0.95);

function paintDot(x, y, r, out) {
  const k = PAINT / frame.value.z;
  paint.fillStyle = out ? '#f00' : '#0f0';
  paint.beginPath();
  paint.arc((x - frame.value.x) * k, PAINT - (y - frame.value.y) * k, r * k, 0, 2 * Math.PI);
  paint.fill();
  painted.needsUpdate = true;
}

/** Paint afresh: only the strokes from mask `from` on, which the skirt showing hasn't got. */
function repaint(from, turn) {
  paint.fillStyle = '#000';
  paint.fillRect(0, 0, PAINT, PAINT);
  painted.needsUpdate = true;
  const v = new THREE.Vector3();
  for (const m of masks.slice(from)) {
    for (const d of m.dots ?? []) { v.copy(d.p).applyMatrix4(turn); paintDot(v.x, v.y, d.r, m.out); }
  }
}

gone.renderOrder = 1;
brush.renderOrder = 2;
gone.raycast = brush.raycast = sheet.raycast = skirt.raycast = through.raycast = aim.raycast = () => {};     // seen, never picked
show.add(sheet, skirt, through, aim, gone, brush);
scene.add(show);

/** The turn that stands the cut's axis up, the half that gets the skirt below. */
const upright = () => new THREE.Quaternion().setFromUnitVectors(
  AXES[axis].clone().multiplyScalar(flip ? -1 : 1), AXES.z);

let stoodFor = null;        // what `stood` was measured on, and how it stood
const stoodBy = new THREE.Matrix4();
/** The part stood on the cut: its matrix, its box there, and the height to cut at. */
function stance() {
  part.updateMatrixWorld();
  const turn = new THREE.Matrix4().makeRotationFromQuaternion(upright()).multiply(part.matrixWorld);
  // a walk over every point: only when the part or the way it stands is another
  if (!stood || stoodFor !== part.geometry || !stoodBy.equals(turn)) {
    const v = new THREE.Vector3(), p = part.geometry.getAttribute('position');
    stood = new THREE.Box3();
    for (let i = 0; i < p.count; i++) stood.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(turn));
    stoodFor = part.geometry;
    stoodBy.copy(turn);
  }
  const box = stood;
  span = box.max.z - box.min.z;
  // `at` is from the axis's own low end: turned over, that end is on top. The gap always
  // comes off the other half, so the skirt's half keeps the face it was put on.
  return { turn, box, cut: flip ? box.max.z - at : box.min.z + at };
}

/** `v` kept far enough in that there is something on both sides of the cut. */
function hold(v, gap) {
  const lo = EDGE + (flip ? gap : 0), hi = span - EDGE - (flip ? 0 : gap);
  return Math.min(Math.max(v, lo), Math.max(lo, hi));
}

const say = (id, text) => { el(id).textContent = text; el(id).hidden = !text; };

/** Show the cut as it is set now. Off the main path: a change made meanwhile wins. */
async function preview(recentre = false) {
  if (!open || !part) return;
  const o = sizes();
  asked++;
  if (recentre) { at = 0; stance(); at = span / 2; }
  let s = stance();
  const held = hold(at, o.gap);
  if (held !== at) { at = held; flush = false; s = stance(); }
  const { turn, box, cut } = s;
  const slider = el('split-at');
  slider.value = String(Math.round((at / (span || 1)) * SLIDE));
  if (document.activeElement !== el('split-mm')) el('split-mm').value = at.toFixed(1);
  for (const b of el('split-axis').children) {
    b.classList.toggle('primary', b.dataset.axis === axis);
    b.setAttribute('aria-pressed', String(b.dataset.axis === axis));
  }
  const halves = { x: ['Left', 'Right'], y: ['Front', 'Back'], z: ['Bottom', 'Top'] }[axis];
  for (const [k, b] of [...el('split-half').children].entries()) {
    b.textContent = t(halves[k]);
    b.classList.toggle('primary', flip === !!k);
    b.setAttribute('aria-pressed', String(flip === !!k));
  }
  for (const b of el('split-side').children) {
    b.classList.toggle('primary', b.dataset.side === side);
    b.setAttribute('aria-pressed', String(b.dataset.side === side));
  }
  const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  show.quaternion.copy(upright()).invert();
  const spread = () => {
    const [x0, y0, x1, y1] = one && area ? area : [box.min.x, box.min.y, box.max.x, box.max.y];
    sheet.position.set((x0 + x1) / 2, (y0 + y1) / 2, cut + o.gap / 2);
    sheet.scale.set(x1 - x0 + 12, y1 - y0 + 12, 1);
  };
  spread();
  show.visible = true;
  requestRender();
  const heights = (a, b) => say('split-sizes', t('Halves {a} and {b} mm tall', { a: a.toFixed(1), b: b.toFixed(1) }));
  if (!one) heights(cut - box.min.z + o.height, box.max.z - cut - o.gap);

  // one at a time: what changes meanwhile is drawn after, from how it stands then
  if (drawing) { again = true; return; }
  drawing = true;
  const geometry = part.geometry, got = masks.length, way = axis + flip;
  let r;
  // a dense part takes seconds to take in the first time
  const slow = sentFor !== geometry && setTimeout(() => say('split-msg', t('Working it out…')), 300);
  try { r = await cutPart(turn, cut, { ...o, side, flush, bare, piece: pieceAt(turn), masks: maskOpts(turn, cut, o.gap), preview: true }); }
  catch (e) {
    if (e.message !== CLOSED) { console.error('split:', e); r = { why: 'failed' }; }
  }
  clearTimeout(slow);
  drawing = false;
  if (!open || part?.geometry !== geometry) { again = false; if (open) preview(); return; }
  if (again) { again = false; preview(); }
  // one a step behind still shows, so a slider drags the skirt along; not turned another way
  if (!r || way !== axis + flip) return;
  closed = !r.open;
  area = r.area ?? null;
  if (one) {
    spread();
    if (r.tall) heights(...r.tall); else say('split-sizes', '');
  }
  const unpicked = one && !pick && r.pieces > 1;      // which one?
  if (unpicked) r.skirt = r.gone = null;
  skirt.geometry.dispose();
  skirt.geometry = through.geometry = new THREE.BufferGeometry();
  skirt.visible = through.visible = !!r.skirt;
  if (r.skirt) {
    skirt.geometry.setAttribute('position', new THREE.BufferAttribute(r.skirt, 3));
    skirt.geometry.computeVertexNormals();
  }
  gone.geometry.dispose();
  gone.geometry = new THREE.BufferGeometry();
  gone.visible = !!r.gone;
  if (r.gone) gone.geometry.setAttribute('position', new THREE.BufferAttribute(r.gone, 3));
  const across = Math.max(size.x, size.y) + 12;
  frame.value.set(mid.x - across / 2, mid.y - across / 2, across);
  repaint(got, turn);
  el('split-go').disabled = r.open || !!r.why || unpicked;
  const u = geometry.userData;
  say('split-msg', r.open ? t('This part isn’t a closed solid, so it can’t be split. Repair the mesh first.')
    : r.why === 'miss' ? t('The cut misses the part. Move it.')
      : r.why ? t('Couldn’t split there. Try moving the cut a little.')
        : unpicked ? t('Click the piece to cut off.')
        : r.none === 'solid' ? t('The part isn’t hollow at this cut, so there’s no inside for a skirt. The halves will meet flat.')
          : r.none === 'narrow' ? t('The hollow is too narrow here for a skirt inside it. The halves will meet flat.')
            : r.none === 'masked' ? (bare && !masks.length ? t('No skirt yet. Pick Add skirt and brush it on where you want it.')
              : t('The skirt is left out everywhere. The halves will meet flat.'))
              : r.kept === 0 ? t('No room for a skirt here: the other half is wider than the cut. The halves will meet flat.')
          : r.kept < 0.9 ? t('The skirt is thinner, or left out, where the other half gets wider past the cut.')
            : !one && r.pieces > 1 ? t('The cut goes through {n} separate pieces. Pick One piece to cut off just one.', { n: r.pieces })
            : r.inner ? t('Outside skips walls and holes closed off inside the part. Pick Both to give them skirt too.')
              : u.slicer || u.colors ? t('Colours and slicer settings from the file don’t carry over to the halves.') : '');
  requestRender();
}

// ------------------------------------------------------ clicks on the part

/** The piece picked, seen from above the cut, as split.js wants it. */
function pieceAt(turn) {
  if (!one || !pick) return null;
  const p = pick.clone().applyMatrix4(turn);
  return [p.x, p.y];
}

/** Is flat face `f` a top, with nothing standing on it? `dir` is up. */
function isTop(f, dir) {
  const { start, nbr } = faceAdjacency(topology), src = part.geometry.getAttribute('position').array;
  const side = flatSide(f), own = new Set(side), p = new THREE.Vector3();
  const high = (g) => Math.max(...[0, 1, 2].map((k) => p.fromArray(src, g * 9 + k * 3).applyMatrix4(part.matrixWorld).dot(dir)));
  const level = high(f);
  return side.every((g) => nbr.slice(start[g], start[g + 1]).every((h) => own.has(h) || high(h) < level + 0.01));
}

/** The part's split panel is open: clicks on the part are its own (app.js). */
export const splitActive = () => open && !layActive();

/** Where a click on `hit` puts the cut: { at, flush, flip } -- `at` null on a face that is
 *  the part's own end, where there is nothing to cut off. */
function aimed(hit) {
  const dir = AXES[axis], n = new THREE.Vector3().fromArray(topology.nrm, hit.faceIndex * 3).applyQuaternion(part.quaternion);
  const square = n.dot(dir), box = stood;
  const pos = hit.point.dot(dir), low = flip ? -box.max.z : box.min.z, v = pos - low;
  // the top of a piece picks it: the cut stays where it is if that is under it, or comes down
  if (one && square >= SQUARE && isTop(hit.faceIndex, dir)) {
    return at < v - EDGE ? { at, flush, flip } : { at: Math.max(EDGE, v - 2), flush: false, flip };
  }
  if (Math.abs(square) < SQUARE) return { at: v, flush: false, flip };
  // flush: the half the face belongs to carries the skirt, which then stands on it
  if (v < EDGE || v > span - EDGE) return { at: null };
  return { at: v, flush: true, flip: square < 0 };
}

// ------------------------------------------------ where the skirt is left out

const q = new THREE.Quaternion();
/** The cut's axis in the part's own frame. */
const axisOnPart = () => AXES[axis].clone().applyQuaternion(q.copy(part.quaternion).invert());

/** `m`'s faces where they meet the cut, as split.js wants a strip of wall. */
function strips(faces, turn, cut, gap) {
  const src = part.geometry.getAttribute('position').array, out = [];
  const v = [0, 1, 2].map(() => new THREE.Vector3());
  for (const f of faces) {
    v.forEach((p, k) => p.fromArray(src, f * 9 + k * 3).applyMatrix4(turn));
    const n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
    const l = Math.hypot(n.x, n.y);
    if (l < 1e-9) continue;
    // both sides of the cut: at a step the wall may be on one of them only
    for (const z of [cut - 1e-3, cut + Math.max(gap, SPLIT.film) + 1e-3]) {
      const ends = [];
      for (let k = 0; k < 3; k++) {
        const a = v[k], b = v[(k + 1) % 3];
        if ((a.z < z) === (b.z < z)) continue;
        const u = (z - a.z) / (b.z - a.z);
        ends.push(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u);
      }
      if (ends.length === 4 && Math.hypot(ends[0] - ends[2], ends[1] - ends[3]) > 1e-4) out.push([...ends, n.x / l, n.y / l]);
    }
  }
  return out;
}

/** The masks as the split takes them, for the part stood by `turn`. One made for a cut the
 *  other way is kept, but has no say in this one. */
function maskOpts(turn, cut, gap) {
  const dir = axisOnPart(), v = new THREE.Vector3();
  return masks.filter((m) => Math.abs(m.dir.dot(dir)) > 0.999).map((m) => (m.dots
    ? { out: m.out, dots: m.dots.map((d) => { v.copy(d.p).applyMatrix4(turn); return [v.x, v.y, d.r]; }) }
    : { out: m.out, strips: strips(m.faces, turn, cut, gap) }));
}

const brushSize = () => {
  const f = el('split-brush'), v = f.valueAsNumber;
  return Number.isFinite(v) ? Math.min(+f.max, Math.max(+f.min, v)) : 10;
};

/** The point of the part under the pointer (or of the skirt, where it stands out past the
 *  part), in `show`'s frame; null off both. */
function brushAt(ev) {
  let hit = pickFace(ev);               // aims the raycaster too
  if (!hit) {
    const hits = [];
    for (const m of [skirt, gone]) if (m.visible) THREE.Mesh.prototype.raycast.call(m, raycaster, hits);
    hit = hits.sort((a, b) => a.distance - b.distance)[0];
  }
  return hit ? hit.point.clone().applyQuaternion(upright()) : null;
}

/** How wide the brush, a ball at `p`, is where the skirt runs: 0 when it doesn't reach it. */
function reach(p) {
  const { height, gap } = sizes(), cut = sheet.position.z - gap / 2, R = brushSize() / 2;
  const off = Math.max(0, cut - 1 - p.z, p.z - cut - height);
  return off < R ? Math.sqrt(R * R - off * off) : 0;
}

function showBrush(p) {
  brush.visible = !!p;
  if (p) {
    brush.position.copy(p);
    brush.scale.setScalar(brushSize() / 2);
    brush.quaternion.copy(upright()).multiply(camera.quaternion);       // a plain circle to the eye
    brush.material.opacity = reach(p) ? 0.95 : 0.4;
  }
  renderer.domElement.style.cursor = p ? 'crosshair' : '';
  requestRender();
}

function dab(p) {
  const r = reach(p), { dots, out } = stroke.mask;
  if (!r) return;
  const on = part.worldToLocal(p.clone().applyQuaternion(q.copy(upright()).invert())), last = dots.at(-1);
  if (last && last.p.distanceTo(on) < r / 8 && r <= last.r) return;
  dots.push({ p: on, r });
  paintDot(p.x, p.y, r, out);
}

/** Dab from where the pointer was to where it is: a quick drag skips, so the way between is
 *  picked too, each point on the part itself. */
function drag(e) {
  const { x, y } = stroke, dx = e.clientX - x, dy = e.clientY - y;
  const n = Math.min(24, Math.max(1, Math.ceil(Math.hypot(dx, dy) / 5)));
  let p = null;
  for (let k = 1; k <= n; k++) {
    p = brushAt({ clientX: x + (dx * k) / n, clientY: y + (dy * k) / n });
    if (p) dab(p);
  }
  stroke.x = e.clientX;
  stroke.y = e.clientY;
  showBrush(p);
}

// The brush takes the press ahead of the orbit (capture, as section.js's sheet does); a
// press off the part still turns the view.
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (stroke) {                 // a second finger: that was a pinch, not a stroke
    masks = masks.filter((m) => m !== stroke.mask);
    endStroke();
    return;
  }
  if (!splitActive() || tool === 'cut' || using !== 'brush' || e.button !== 0 || e.ctrlKey || planeBusy()) return;
  if (!brushAt(e)) return;
  stroke = { id: e.pointerId, orbit: controls.enabled, mask: { out: tool === 'out', dir: axisOnPart(), dots: [] }, x: e.clientX, y: e.clientY };
  masks.push(stroke.mask);
  controls.enabled = false;
  renderer.domElement.setPointerCapture(e.pointerId);
  drag(e);
}, { capture: true });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!stroke || e.pointerId !== stroke.id) return;
  drag(e);
}, { capture: true });
function endStroke() {
  controls.enabled = stroke.orbit;
  if (!stroke.mask.dots.length) masks = masks.filter((m) => m !== stroke.mask);      // it never met the skirt
  stroke = null;
  preview();
  syncTools();
}
for (const type of ['pointerup', 'pointercancel']) {
  renderer.domElement.addEventListener(type, (e) => { if (stroke?.id === e.pointerId) endStroke(); }, { capture: true });
}

/** The flat face `f` is part of: every face joined to it in the same plane. */
function flatSide(f) {
  const { start, nbr } = faceAdjacency(topology), N = topology.nrm;
  const seen = new Set([f]), todo = [f];
  while (todo.length) {
    const g = todo.pop();
    for (let k = start[g]; k < start[g + 1]; k++) {
      const h = nbr[k];
      if (seen.has(h) || N[h * 3] * N[f * 3] + N[h * 3 + 1] * N[f * 3 + 1] + N[h * 3 + 2] * N[f * 3 + 2] < 0.9998) continue;
      seen.add(h);
      todo.push(h);
    }
  }
  return [...seen];
}

function maskSide(hit) {
  const faces = flatSide(hit.faceIndex), { turn, cut } = stance();
  if (!strips(faces, turn, cut, sizes().gap).length) {
    say('split-msg', t('The cut doesn’t cross that side, so there’s no skirt on it.'));
    return;
  }
  masks.push({ out: tool === 'out', dir: axisOnPart(), faces });
  syncTools();
  preview();
}

/** Take the last mask back (its button, Ctrl+Z): false when there is none. */
export function splitUndo() {
  if (!open || stroke || !masks.length) return false;
  masks.pop();
  syncTools();
  preview();
  return true;
}

/** The buttons and hint for the tool in hand. */
function syncTools() {
  for (const [id, key, v] of [['split-tool', 'tool', tool], ['split-with', 'with', using], ['split-bare', 'bare', bare ? '1' : '0'], ['split-one', 'one', one ? '1' : '0']]) {
    for (const b of el(id).children) {
      b.classList.toggle('primary', b.dataset[key] === v);
      b.setAttribute('aria-pressed', String(b.dataset[key] === v));
    }
  }
  el('split-panel').classList.toggle('masking', tool !== 'cut');
  el('split-mask').hidden = tool === 'cut';
  el('split-brush-fld').hidden = using !== 'brush';
  el('split-masked').hidden = !masks.length;
  el('split-mask-hint').textContent = using === 'brush'
    ? (tool === 'out' ? t('Drag over the skirt to take it off there. Drag off the part to turn the view.')
      : t('Drag along the cut to put skirt there. Drag off the part to turn the view.'))
    : (tool === 'out' ? t('Click a flat side of the part to take the skirt off all of it.')
      : t('Click a flat side of the part to put skirt on all of it.'));
}

function setTool(v) {
  tool = v;
  splitLeave();
  syncTools();
}

/** Pointer move: show where a click would cut, or the brush. */
export function splitHover(ev) {
  if (stroke) return;
  if (tool !== 'cut') {
    if (using === 'brush') showBrush(brushAt(ev));
    else renderer.domElement.style.cursor = pickFace(ev) ? 'pointer' : '';
    return;
  }
  const hit = pickFace(ev), a = hit && aimed(hit);
  aim.visible = a?.at != null;
  renderer.domElement.style.cursor = aim.visible ? 'pointer' : '';
  if (aim.visible) {
    aim.position.copy(sheet.position).setZ(flip ? stood.max.z - a.at : stood.min.z + a.at);
    aim.scale.copy(sheet.scale);
    if (one) {         // it may be about another piece than the one the sheet is on
      const p = hit.point.clone().applyQuaternion(upright());
      aim.position.set(p.x, p.y, aim.position.z);
      aim.scale.set(16, 16, 1);
    }
    aim.material.opacity = a.flush ? 0.5 : 0.25;       // it has found a face
  }
  requestRender();
}
export function splitLeave() {
  if (stroke) return;
  aim.visible = brush.visible = false;
  renderer.domElement.style.cursor = '';
  requestRender();
}

/** A click on the part: the cut goes there, or the side it is on is masked. */
export function splitClick(ev) {
  if (tool !== 'cut' && using === 'brush') return;      // the press was the dab
  const hit = pickFace(ev);
  if (!hit) return;
  if (tool !== 'cut') { maskSide(hit); return; }
  const a = aimed(hit);
  if (a.at == null) { say('split-msg', t('That face is the end of the part, so there’s nothing to cut off there.')); return; }
  ({ at, flush, flip } = a);
  if (one) pick = part.worldToLocal(hit.point.clone());
  splitLeave();
  preview();
}

let queued = 0;
const soon = () => { cancelAnimationFrame(queued); queued = requestAnimationFrame(() => preview()); };

/** The part turned or reseated (part.js shade): the cut stays square to the bed. */
let settle = 0;
export function followSplit() {
  if (!open) return;
  flush = false;
  show.visible = false;         // mid-turn it would hang where the part was
  clearTimeout(settle);
  settle = setTimeout(() => preview(), 120);
}

function setOpen(on) {
  on = on && !!part;
  if (on === open) return;
  open = on;
  asked++;
  el('split-panel').hidden = !open;
  el('split-toggle').classList.toggle('primary', open);
  el('split-toggle').setAttribute('aria-expanded', String(open));
  if (open) {
    axis = 'z';
    flip = flush = false;
    side = bare ? 'both' : 'outside';
    tool = 'cut';
    masks = [];
    one = false;
    pick = area = null;
    syncTools();
    say('split-msg', '');
    el('split-go').disabled = true;
    preview(true);
  } else {
    if (stroke) endStroke();
    splitLeave();
    show.visible = false;
    if (!waiting.size) worker?.postMessage({ drop: true }); else stopWorker(CLOSED);
    sentFor = stood = null;
    requestRender();
  }
  setGizmo();      // the rotate rings step aside: they would take the clicks
}

// ------------------------------------------------------------------ the split

/** A half as a geometry setPart can stand up. */
function geometryOf(positions) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return g;
}

async function split() {
  if (!open || !part || !closed || isBusy()) return;
  const o = sizes(), { turn, cut } = stance(), geometry = part.geometry;
  const mine = ++asked;
  let r;
  try { r = await cutPart(turn, cut, { ...o, side, flush, bare, piece: pieceAt(turn), masks: maskOpts(turn, cut, o.gap) }); }
  catch (e) { console.error('split:', e); r = { why: 'failed' }; }
  if (mine !== asked || part?.geometry !== geometry || isBusy()) return;
  if (r.why) { say('split-msg', t('Couldn’t split there. Try moving the cut a little.')); return; }
  const dot = partName.lastIndexOf('.'), stem = dot > 0 ? partName.slice(0, dot) : partName;
  const names = { lower: ['piece', 'rest'], upper: ['rest', 'piece'] }[r.cutOff] ?? ['lower', 'upper'];
  // the rest of the part may reach past the cut: it can't stand on it, so it goes the other way up
  if (r.cutOff === 'lower') for (const p of r.loose.upper) for (let i = 0; i < p.length; i += 3) { p[i + 1] *= -1; p[i + 2] *= -1; }
  setOpen(false);
  // what the cut left loose is a model of its own, or it would hang where it was
  splitLive([r.loose.lower, r.loose.upper].flatMap((list, k) => list.map((p, i) => (
    { geometry: geometryOf(p), name: `${stem}-${names[k]}${list.length > 1 ? `-${i + 1}` : ''}.stl` }))));
}

// --------------------------------------------------------------- the controls

el('split-toggle').addEventListener('click', () => {
  setOpen(!open);
  // a phone keeps the button in the ☰ sheet: fold it, or it covers the panel
  if (open && el('topbar').classList.contains('more-open')) el('more-btn').click();
});
el('split-close').addEventListener('click', () => { setOpen(false); el('split-toggle').focus(); });
el('split-go').addEventListener('click', split);
for (const b of el('split-half').children) {
  b.addEventListener('click', () => { flip = b.dataset.flip === '1'; flush = false; preview(); });
}
for (const b of el('split-side').children) {
  b.addEventListener('click', () => { side = b.dataset.side; preview(); });
}
for (const b of el('split-axis').children) {
  b.addEventListener('click', () => { if (axis !== b.dataset.axis) { axis = b.dataset.axis; flip = flush = false; preview(true); } });
}
el('split-at').addEventListener('input', (e) => { at = (e.target.valueAsNumber / SLIDE) * span; flush = false; soon(); });
el('split-mm').addEventListener('change', (e) => {
  if (Number.isFinite(e.target.valueAsNumber)) { at = e.target.valueAsNumber; flush = false; }
  e.target.blur();
  preview();
});
for (const id of Object.values(FIELDS)) {
  el(id).addEventListener('change', () => {
    const o = sizes();
    for (const [k, f] of Object.entries(FIELDS)) el(f).value = o[k];
    keepSizes();
    preview();
  });
}
for (const b of el('split-one').children) {
  b.addEventListener('click', () => {
    one = b.dataset.one === '1';
    pick = area = null;
    if (one) setTool('cut'); else syncTools();       // the next click picks it
    preview();
  });
}
for (const b of el('split-tool').children) b.addEventListener('click', () => setTool(b.dataset.tool));
for (const b of el('split-with').children) {
  b.addEventListener('click', () => { using = b.dataset.with; setTool(tool); });
}
for (const b of el('split-bare').children) {
  b.addEventListener('click', () => {
    bare = b.dataset.bare === '1';
    masks = [];
    if (bare) { using = 'brush'; side = 'both'; }      // every wall there to be brushed
    else side = 'outside';
    setTool(bare ? 'back' : 'cut');
    keepSizes();
    preview();
  });
}
el('split-mask-undo').addEventListener('click', splitUndo);
el('split-mask-clear').addEventListener('click', () => { masks = []; syncTools(); preview(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && !stroke && tool !== 'cut') setTool('cut'); });
// another part, plate or scale: this cut was the old one's
document.addEventListener('partchange', () => setOpen(false));
window.addEventListener('languagechange', () => { syncTools(); preview(); });
