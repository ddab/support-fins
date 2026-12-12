// Draw's two gusset clicks in either order (web/gussetclicks.js): the overhang first, the
// gusset lines up with that spot; the side first, exactly as it always was.
import { fileURLToPath } from 'node:url';
import { buildTopology, analyze, assert, readSTL, loadModel } from './_util.js';
import { gussetAt } from '../web/gusset.js';
import { hoopAt } from '../web/hoop.js';
import { finFromClicks, gussetStart, lineUp } from '../web/gussetclicks.js';
import { seatedPartTris } from '../web/fins/seating.js';

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], UP = [1, 0, 0, 0, 0, 1, 0, -1, 0];
function part(pos, rot) {
  const topo = buildTopology({ getAttribute: (k) => (k === 'position' ? { array: pos } : null) });
  const offset = analyze(topo, 45, rot).offset;
  return { topo, rot, offset, tris: seatedPartTris(topo, rot, offset), opts: { topo, rot, offset, tines: true } };
}
/** The C bracket (gusset_traced.test.js), its points in the file's own frame. */
function bracket() {
  const p = part(readSTL(Deno.readFileSync(fileURLToPath(new URL('./fixtures/c_bracket_stem.stl', import.meta.url)))), UP);
  return { ...p, P: (x, y, z) => [x + p.offset.x, -z + p.offset.y, y + p.offset.z] };
}
/** A lathe of [r, z] rings, `n` facets: a hub under a disc, or one flaring into it. */
function lathe(prof, n = 48) {
  const t = [], at = ([r, z], k) => { const a = (2 * Math.PI * (k + 0.5)) / n; return [r * Math.cos(a), r * Math.sin(a), z]; };
  const tri = (a, b, c) => { if (Math.hypot(...[0, 1, 2].map((i) => (b[(i + 1) % 3] - a[(i + 1) % 3]) * (c[(i + 2) % 3] - a[(i + 2) % 3]) - (b[(i + 2) % 3] - a[(i + 2) % 3]) * (c[(i + 1) % 3] - a[(i + 1) % 3]))) > 1e-9) t.push(...a, ...b, ...c); };
  for (let i = 0; i + 1 < prof.length; i++) for (let k = 0; k < n; k++) {
    const a = at(prof[i], k), b = at(prof[i], k + 1), c = at(prof[i + 1], k + 1), d = at(prof[i + 1], k);
    tri(a, b, c); tri(a, c, d);
  }
  return new Float32Array(t);
}
/** The face under print point `q`: the one whose plane and triangle it lies on. */
function faceAt({ tris }, q) {
  let best = -1, d0 = 0.3;
  for (let f = 0; f * 9 < tris.length; f++) {
    const v = [0, 3, 6].map((i) => [0, 1, 2].map((j) => tris[f * 9 + i + j]));
    const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const n = cr(sub(v[1], v[0]), sub(v[2], v[0])), L = Math.hypot(...n), d = Math.abs(dot(sub(q, v[0]), n)) / L;
    if (d < d0 && v.every((a, i) => dot(cr(sub(v[(i + 1) % 3], a), sub(q, a)), n) > -0.3 * L)) { d0 = d; best = f; }
  }
  assert(best >= 0, `no face at ${q}`);
  return best;
}
const click = (p, a, b) => finFromClicks(gussetAt, a, faceAt(p, a), b, faceAt(p, b), p.tris, p.opts);
const tipOf = (r) => r.top.at(-1);
const off = (r, q) => Math.hypot(tipOf(r)[0] - q[0], tipOf(r)[1] - q[1]);

Deno.test('gusset clicks: overhang first on a flat side — ends at the spot, wherever along the side the second click is', () => {
  const p = bracket(), spot = p.P(27, 36, 5.2);
  for (const z of [3.1, 9.37, 16.4]) {
    const c = click(p, spot, p.P(4, 20.3, z));
    assert(c.r.ok, `z ${z}: ${c.r.reason}`);
    assert(off(c.r, spot) < 0.1, `z ${z}: the tip is ${off(c.r, spot).toFixed(2)} mm off the spot`);
    // ...and stands again from what Draw keeps
    assert(gussetAt(c.w, c.o, c.side, p.tris, p.opts).ok, "won't stand again");
  }
});

Deno.test('gusset clicks: side first — the gusset gussetAt always gave', () => {
  const p = bracket(), w = p.P(4, 20.3, 9.37), o = p.P(27, 36, 5.2);
  const c = click(p, w, o), g = gussetAt(w, o, faceAt(p, w), p.tris, p.opts);
  assert(c.r.ok && g.ok && c.w === w && c.o === o, c.r.reason);
  assert(JSON.stringify(c.r.tris) === JSON.stringify(g.tris), 'a different gusset');
});

Deno.test('gusset clicks: overhang first round a hub — turned to face the spot', () => {
  const p = part(lathe([[0, 0], [10, 0], [10, 30], [30, 30], [30, 34], [0, 34]]), I);
  const on = (r, a, z) => [r * Math.cos(a) + p.offset.x, r * Math.sin(a) + p.offset.y, z + p.offset.z];
  for (const a of [0.31, 1.07, 2.5]) {
    const spot = on(22, a, 30), c = click(p, spot, on(9.98, a + 0.6, 15));
    assert(c.r.ok, c.r.reason);
    assert(off(c.r, spot) < 0.1, `the tip is ${off(c.r, spot).toFixed(2)} mm off the spot`);
  }
});

Deno.test('gusset clicks: overhang first round a hollow hub — every way round, off the near wall, seams and all', () => {
  const p = part(lathe([[8, 0], [10, 0], [10, 30], [30, 30], [30, 34], [8, 34], [8, 0]]), I);
  const on = (r, a, z) => [r * Math.cos(a) + p.offset.x, r * Math.sin(a) + p.offset.y, z + p.offset.z];
  // a facet's middle, its edge and between, all round
  for (let k = 0; k < 24; k++) {
    const a = (2 * Math.PI * (k + [0, 0.25, 0.5][k % 3])) / 24 + 0.001, spot = on(24, a, 30);
    const c = click(p, spot, on(9.98, a + 0.3, 15));
    assert(c.r.ok, `${a.toFixed(2)}: ${c.r.reason}`);
    assert(off(c.r, spot) < 0.1 && c.r.reach < 15, `${a.toFixed(2)}: reach ${c.r.reach.toFixed(1)}, tip ${off(c.r, spot).toFixed(2)} off`);
  }
});

Deno.test('gusset clicks: overhang first on a flare, a spot that could be a side itself', () => {
  const arc = Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI / 2; return [30 - 20 * Math.cos(a), 20 + 20 * Math.sin(a)]; });
  const p = part(lathe([[0, 0], [10, 0], ...arc, [45, 40], [45, 44], [0, 44]], 96), I);
  const on = (r, a, z) => [r * Math.cos(a) + p.offset.x, r * Math.sin(a) + p.offset.y, z + p.offset.z];
  const t = (63 * Math.PI) / 180, spot = on(30 - 20 * Math.cos(t), 0.31, 20 + 20 * Math.sin(t));
  assert(gussetStart(p.topo, p.rot, faceAt(p, spot)), 'no start on the flare');
  const c = click(p, spot, on(10, 0.5, 14));
  assert(c.o === spot, 'the spot was taken for the side');
  assert(c.r.ok, c.r.reason);
  assert(off(c.r, spot) < 0.15, `the tip is ${off(c.r, spot).toFixed(2)} mm off the spot`);
});

Deno.test('gusset clicks: refusals — a second click that is no side says so; a top face starts nothing', () => {
  const p = bracket(), spot = p.P(27, 36, 5.2);
  const c = click(p, spot, p.P(22, 36, 5.2));
  assert(!c.r.ok && /needs a side/.test(c.r.reason), c.r.reason);
  assert(!gussetStart(p.topo, p.rot, faceAt(p, p.P(20, 40, 5.2))), 'a gusset started on the top');
  // the spot past the side's end: no place on it faces the spot
  const w = p.P(4, 20.3, 9.37);
  assert(lineUp(w, faceAt(p, w), p.P(27, 36, 40), p.topo, p.rot, p.tris) === null, 'lined up off the end of the side');
});

Deno.test('gusset clicks: a hoop from the overhang is the hoop from the side', () => {
  const topo = loadModel('hoop_tab'), rot = [1, 0, 0, 0, 0, 1, 0, -1, 0], offset = analyze(topo, 45, rot).offset;
  const tris = seatedPartTris(topo, rot, offset), opts = { topo, rot, offset, tines: true };
  const at = (x, y, z) => [x + offset.x, -z + offset.y, y + offset.z];
  const w = at(2.5, 6, 7.5), o = at(6.5, 10, 7.5);
  const fw = faceAt({ tris }, w), fo = faceAt({ tris }, o), h = hoopAt(w, o, fw, tris, opts);
  const c = finFromClicks(hoopAt, o, fo, w, fw, tris, opts, true);
  assert(h.ok && c.r.ok, h.reason ?? c.r.reason);
  assert(JSON.stringify(c.r.tris) === JSON.stringify(h.tris), 'a different hoop');
});
