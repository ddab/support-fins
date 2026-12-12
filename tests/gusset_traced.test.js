// Gussets off a side that isn't straight (web/gusset.js tracedGusset): a hub that
// flares out into a disc, clicked on its upright part or on the curve itself, and a
// side leaning in under the disc. Solids of revolution round Z, so the outward normal
// at a point on +X is in the X-Z plane. Where the straight fin stands, gussetAt gives
// it exactly as before (tests/gusset.test.js pins that).
import { fileURLToPath } from 'node:url';
import { buildTopology, analyze, assert, fins, readSTL } from './_util.js';
import { bucketFill } from '../web/fins/bucket.js';
import { GUSSET, gussetAt, gussetDir, gussetSide } from '../web/gusset.js';
import { PROP } from '../web/prop.js';
import { insidePart } from '../web/inside.js';
import { seatedPartTris } from '../web/fins/seating.js';

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function lathe(profile, n = 96) {
  // (half a facet round, so y = 0 -- where the tests click -- runs through faces, not a seam)
  const t = [], P = (r, z, k) => { const a = ((k % n) + 0.5) / n * 2 * Math.PI; return [r * Math.cos(a), r * Math.sin(a), z]; };
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, z0] = profile[i], [r1, z1] = profile[i + 1];
    for (let k = 0; k < n; k++) {
      const a = P(r0, z0, k), b = P(r0, z0, k + 1), c = P(r1, z1, k + 1), d = P(r1, z1, k);
      if (r0 > 0) t.push(a, b, c);
      if (r1 > 0) t.push(a, c, d);
    }
  }
  const pos = new Float32Array(t.flat());
  return buildTopology({ getAttribute: (k) => (k === 'position' ? { array: pos } : null) });
}
// Clicks a little round from the X axis: a point exactly on a seam of the mesh (or the
// axis a probe ray runs along) reads inside or out unreliably, and no click lands there.
const A = 0.31, CA = Math.cos(A), SA = Math.sin(A);
const turn = (p) => [p[0] * CA - p[1] * SA, p[0] * SA + p[1] * CA, p[2]];
const part = (profile) => {
  const topo = lathe(profile), res = analyze(topo, 45, IDENTITY);
  return { topo, tris: seatedPartTris(topo, IDENTITY, res.offset), opts: { topo, rot: IDENTITY, offset: res.offset, tines: true } };
};
// a hub flaring into a disc (a cable reel's, Body7's): upright at r 20 up to z 15, then
// a quarter round of radius 12 out to the disc's underside at z 27
const ARC = Array.from({ length: 25 }, (_, i) => { const a = Math.PI - (i / 24) * Math.PI / 2; return [32 + 12 * Math.cos(a), 15 + 12 * Math.sin(a)]; });
const FLARE = [[0, 0], [20, 0], ...ARC, [50, 27], [50, 31], [0, 31]];
/** A point on the flare's curve `deg` round from upright, and its outward normal. */
const onCurve = (deg) => {
  const t = (deg * Math.PI) / 180;
  return { p: [32 - 12 * Math.cos(t), 0, 15 + 12 * Math.sin(t)], n: [Math.cos(t), 0, -Math.sin(t)] };
};
// a side leaning in under a disc: r 28 at z 3 up to r 20 at z 20, the disc's underside at z 20
const LEAN = [[0, 0], [28, 0], [28, 3], [20, 20], [50, 20], [50, 24], [0, 24]];
const LEAN_N = (() => { const h = Math.hypot(17, 8); return [17 / h, 0, 8 / h]; })();
const leanAt = (z) => [28 - ((z - 3) / 17) * 8, 0, z];

Deno.test('traced gusset: off the flaring hub, below the curve, out under the disc', () => {
  // (6 mm out from the hub the fin would sit wholly under the curve's steep start, above
  // the hub's upright: nothing to hold it, and it's refused)
  const { tris, opts } = part(FLARE);
  for (const reach of [12, 20]) {
    const r = gussetAt(turn([20, 0, 8]), turn([20 + reach, 0, 8]), turn([1, 0, 0]), tris, opts);
    assert(r.ok, `reach ${reach}: ${r.reason}`);
    assert(r.sideTines >= 2, `reach ${reach}: ${r.sideTines} side tines`);
  }
});

Deno.test('traced gusset: clicked on the flare’s curve itself, the fin fills the corner back to the hub', () => {
  const { tris, opts } = part(FLARE);
  for (const deg of [30, 55]) {
    const { p, n } = onCurve(deg);
    for (const reach of [12, 20]) {
      const r = gussetAt(turn(p), turn([p[0] + reach, 0, p[2]]), turn(n), tris, opts);
      assert(r.ok, `${deg}° round the curve, reach ${reach}: ${r.reason}`);
      // its inner end is back at the hub, the side tines into it
      const rIn = Math.hypot(r.top[0][0], r.top[0][1]);
      assert(rIn < 20 + PROP.sideClear + 1.5, `${deg}°: the fin starts ${rIn.toFixed(2)} out`);
      assert(r.sideTines >= 1, `${deg}°: no side tines`);
      // ...and every column stays clear of the curve over it
      for (const q of r.top) assert(!insidePart(opts.topo, IDENTITY, opts.offset, q[0], q[1], q[2] - PROP.gap), `${deg}°: a column top inside the flare at x ${q[0].toFixed(2)}`);
    }
  }
});

Deno.test('traced gusset: off a side leaning in under the disc, standing on it', () => {
  const { tris, opts } = part(LEAN);
  for (const z of [6, 11.5, 17]) {
    const w = leanAt(z);
    for (const reach of [6, 12]) {
      const r = gussetAt(turn(w), turn([w[0] + reach, 0, w[2]]), turn(LEAN_N), tris, opts);
      assert(r.ok, `z ${z}, reach ${reach}: ${r.reason}`);
      // the inner columns stand on the leaning side, a foot gap or more off it, held by it
      // (from low on the side, back in over it; just under the disc there's no room)
      const xs = r.top.map((q) => Math.hypot(q[0], q[1]));
      if (z < 15) assert(xs[0] < w[0], `z ${z}: the fin doesn't reach in over the side`);
      r.floors.forEach((f, k) => {
        if (xs[k] >= 28) return;
        const side = 3 + ((28 - xs[k]) / 8) * 17;
        assert(f >= side + PROP.footGap - 1e-6, `z ${z}: a floor ${f.toFixed(2)} into the side at ${side.toFixed(2)}`);
      });
    }
  }
});

Deno.test('traced gusset: Draw takes a click on a side leaning up to 70°, but not a roof', () => {
  const { opts } = part(FLARE);
  const lean = (deg) => [Math.cos((deg * Math.PI) / 180), 0, -Math.sin((deg * Math.PI) / 180)];
  assert(gussetDir(opts.topo, IDENTITY, lean(20)) && gussetSide(opts.topo, IDENTITY, lean(20)), 'an upright side');
  assert(!gussetDir(opts.topo, IDENTITY, lean(55)) && gussetSide(opts.topo, IDENTITY, lean(55)), 'a 55° curve');
  assert(!gussetSide(opts.topo, IDENTITY, lean(80)), 'a roof');
});

Deno.test('traced gusset: Auto and the paint bucket find the flare too, with no upright side near the red', () => {
  const topo = lathe(FLARE), res = analyze(topo, 45, IDENTITY);
  // gussets only: before, no side within 30° of upright stood next to the red under the
  // curve, so none went in
  const b = fins.buildFins(topo, res, IDENTITY, { mode: 'auto', bedPad: true, tines: true, coverage: 0.5,
                                                  autoGussets: true, straightWalls: false, rimWalls: false });
  const g = b.fins.filter((f) => f.kind === 'gusset');
  assert(g.length >= 4, `${g.length} gussets`);
  assert(b.bare.area < b.bare.total * 0.9, `bare ${b.bare.area.toFixed(0)} of ${b.bare.total.toFixed(0)} mm²`);
  const big = res.regions.reduce((a, r) => (r.area > a.area ? r : a));
  const f = bucketFill(topo, res, IDENTITY, big.faces[0], 'gusset', { tines: true, coverage: 0.5 });
  assert(f.ok && f.walls.length >= 4, `the bucket: ${f.ok ? f.walls.length + ' gussets' : f.why}`);
});

Deno.test('traced gusset: a notch round a stem hanging from the arm, the fin reaching on past it', () => {
  // c_bracket_stem.stl: a C bracket 30 x 40 x 20 (Y up in the file) -- the upright at
  // x 0..4, the arm under y 36..40 out to x 30 -- with a stem x 13.29..17.29 hanging from
  // the arm down to y 25. One gusset off the upright out to the arm's tip notches round
  // the stem, as one cut by hand did (the plate it was drawn from).
  const pos = readSTL(Deno.readFileSync(fileURLToPath(new URL('./fixtures/c_bracket_stem.stl', import.meta.url))));
  const topo = buildTopology({ getAttribute: (k) => (k === 'position' ? { array: pos } : null) });
  const UP = [1, 0, 0, 0, 0, 1, 0, -1, 0], res = analyze(topo, 45, UP), off = res.offset;
  const tris = seatedPartTris(topo, UP, off);
  const P = (x, y, z) => [x + off.x, -z + off.y, y + off.z];
  const opts = { topo, rot: UP, offset: off, tines: true };
  const r = gussetAt(P(4, 20.3, 9.37), P(29.5, 30, 9.37), [1, 0, 0], tris, opts);
  assert(r.ok, r.reason);
  assert(r.reach > 24 && r.sideTines >= 4, `reach ${r.reach.toFixed(1)}, ${r.sideTines} side tines`);
  const at = (x0, x1) => r.top.filter((q) => q[0] - off.x > x0 && q[0] - off.x < x1).map((q) => q[2] - off.z);
  // under the stem, the gap under its bottom; either side of it, up under the arm
  assert(at(13.29, 17.29).every((y) => y <= 25 + 1e-6), `a top into the stem: ${at(13.29, 17.29).map((y) => y.toFixed(1))}`);
  assert(at(5, 12.5).every((y) => y > 35) && at(18.5, 29).every((y) => y > 35), 'not up under the arm either side of the stem');
  // ...and no closer than the gap to the stem's sides: no top over the arm's height within it
  // (the notch's walls stand right at the gap: a hair inside it)
  assert(at(13.29 - PROP.sideClear + 0.02, 17.29 + PROP.sideClear - 0.02).every((y) => y <= 25 + 1e-6), 'a top against the stem’s side');
  // the notch's walls square, at the gap off the stem's sides, and tined into them: the
  // side tines run up the stem as well as the upright
  const xs = r.top.map((q) => q[0] - off.x), zs = r.top.map((q) => q[2] - off.z);
  const wall = (x0) => xs.some((x, k) => Math.abs(x - x0) < 0.06 && zs[k] > 35) && xs.some((x, k) => Math.abs(x - x0) < 0.12 && zs[k] <= 25 + 1e-6);
  assert(wall(13.29 - PROP.sideClear) && wall(17.29 + PROP.sideClear), `the notch walls aren't square at the gap: ${xs.map((x, k) => x.toFixed(2) + ':' + zs[k].toFixed(1)).join(' ')}`);
  assert(r.sideTines >= 25, `${r.sideTines} side tines: the notch walls have none`);
  // from a tip short of the stem's far side the 50° underside is already over the stem's
  // bottom when it gets there: no room under it, refused
  assert(!gussetAt(P(4, 20.3, 9.37), P(20, 30, 9.37), [1, 0, 0], tris, opts).ok, 'a fin through the stem');
});

Deno.test('traced gusset: tined up the flare’s curve, not only into the hub, until it flattens', () => {
  const { tris, opts } = part(FLARE);
  const build = () => gussetAt(turn([20, 0, 8]), turn([40, 0, 8]), turn([1, 0, 0]), tris, opts);
  const deg = GUSSET.steepTineDeg;
  GUSSET.steepTineDeg = 90;                    // no curve steep enough: the hub's tines alone
  const hub = build();
  GUSSET.steepTineDeg = deg;
  const curve = build();
  assert(hub.ok && curve.ok, `${hub.reason ?? ''} ${curve.reason ?? ''}`);
  // the quarter round climbs past 20° for most of its 12 mm: a tine a station up it
  assert(curve.sideTines >= hub.sideTines + 6, `${hub.sideTines} side tines into the hub, ${curve.sideTines} with the curve's`);
  // ...and where it is flatter than that, none: tined only up to 20° short of level
  GUSSET.steepTineDeg = 80;
  const steepOnly = build();
  GUSSET.steepTineDeg = deg;
  assert(steepOnly.sideTines < curve.sideTines, 'the flatter stretch was tined too');
});
