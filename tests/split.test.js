// Split (web/split.js): a part cut in two with a glue seam, the lower half keeping a skirt
// round the outside. Pinned on the joint it was drawn from (5 mm of a 1.5 mm wall,
// its faces measured off the example's STL), then on closed shapes: what each half keeps, that they go together
// without touching, and that both are closed solids.
import { WEB, assert, assertClose } from './_util.js';

const { solidOf, splitSolid, forgetSplit, SPLIT } = await import(`${WEB}split.js`);
const { manifold } = await import(`${WEB}cut.js`);

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const volume = (p) => { let v = 0; for (let i = 0; i < p.length; i += 9) v += (p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])) / 6; return v; };
const box = (p) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); } return { lo, hi }; };
const same = (a, b, m) => a.forEach((x, i) => assertClose(x, b[i], 0.02, `${m} [${i}]`));

/** A shape of Manifold's own as a soup: `f` ({ Manifold, CrossSection }) builds it. */
async function shape(f) {
  const { vertProperties: v, triVerts: t, numProp: n } = f(await manifold()).getMesh();
  return Float32Array.from({ length: t.length * 3 }, (_, i) => v[t[(i / 3) | 0] * n + (i % 3)]);
}
async function split(positions, at, opts, turn = I) {
  const solid = await solidOf(positions);
  assert(solid, 'not a closed solid');
  const r = await splitSolid(solid, turn, at, opts);
  solid.delete();
  return r;
}
/** Volume two soups share. */
async function shared(a, b) {
  const A = await solidOf(a), B = await solidOf(b);
  assert(A && B, 'a half is not a closed solid');
  return A.intersect(B).volume();
}
/** The halves as they go together: both closed, not touching, the upper free to lift out. */
async function fits(r, height) {
  for (const lift of [0, height / 2, height]) {
    const up = r.upper.slice();
    for (let i = 2; i < up.length; i += 3) up[i] += lift;
    assertClose(await shared(r.lower, up), 0, 1e-3, `${lift} mm up, the halves overlap by`);
  }
}

Deno.test('split: the seam it was drawn from -- gap, skirt and taper where the example has them', async () => {
  // the example's wall: 5 wide, 1.5 thick, 60 tall, cut at 32.4436
  const wall = await shape(({ Manifold }) => Manifold.cube([5, 1.5, 60]));
  const r = await split(wall, 32.4436);
  same(box(r.upper).lo, [0, 0, 32.6436], 'upper from');
  same(box(r.upper).hi, [5, 1.5, 60], 'upper to');
  // the skirt: 0.2 clear of the wall, 0.5 thick, 0.6 up, its taper from 1.56 mm under the cut
  const b = box(r.lower);
  assertClose(b.lo[1], -0.7, 0.01, 'how far out the skirt stands');
  assertClose(b.hi[2], 33.0436, 0.01, 'the skirt’s top');
  const { Manifold } = await manifold(), low = await solidOf(r.lower);
  const strip = (y0, z0, dy, dz) => low.intersect(Manifold.cube([1, dy, dz]).translate([2, y0, z0])).volume() / (dy * dz);
  assertClose(strip(-0.69, 32.5, 0.48, 0.5), 1, 0.01, 'the skirt is not there');
  assertClose(strip(-0.19, 32.5, 0.18, 0.5), 0, 0.01, 'no gap between skirt and wall');
  assertClose(strip(-0.69, 32.05, 0.68, 0.39), 1, 0.01, 'no root under the skirt');
  // the example's own taper line: 0.7 out at 32.0436, back in the wall at 30.88
  assertClose(strip(-0.02, 31.0, 0.02, 0.05), 1, 0.05, 'the taper ends too high');
  assertClose(strip(-0.7, 30.0, 0.7, 0.8), 0, 0.01, 'the taper starts too low');
  await fits(r, SPLIT.height);
});

Deno.test('split: a hollow cup -- skirt outside only, nothing left in the hollow', async () => {
  for (const wall of [2, 0.5]) {
    const cup = await shape(({ Manifold }) => Manifold.cylinder(30, 10, 10, 96).subtract(Manifold.cylinder(30, 10 - wall, 10 - wall, 96).translate([0, 0, 2])));
    const r = await split(cup, 15);
    assert(r.kept > 0.99, `only ${r.kept} of the skirt`);
    assertClose(box(r.lower).hi[0], 10.7, 0.02, 'skirt radius');
    const { Manifold } = await manifold(), low = await solidOf(r.lower);
    assertClose(low.intersect(Manifold.cylinder(27, 9.9 - wall, 9.9 - wall, 96).translate([0, 0, 2.1])).volume(), 0, 1e-3, `wall ${wall}: plastic in the hollow`);
    assert(low.decompose().length === 1, 'the skirt came off the cup');
    await fits(r, SPLIT.height);
  }
});

Deno.test('split: sizes -- no gap, a tall skirt, or none at all', async () => {
  const cube = await shape(({ Manifold }) => Manifold.cube([20, 20, 20]));
  const flat = await split(cube, 8, { gap: 0, skirt: false });
  assertClose(volume(flat.lower) + volume(flat.upper), 8000, 0.01, 'a plain cut loses nothing');
  assert(flat.skirt === null, 'a skirt on a plain cut');
  const r = await split(cube, 8, { gap: 0, height: 3, clearance: 0.1, thick: 1 });
  assertClose(box(r.lower).hi[2], 11, 0.01, 'skirt height');
  assertClose(box(r.lower).lo[0], -1.1, 0.01, 'clearance and thickness');
  assertClose(box(r.upper).lo[2], 8, 1e-4, 'no gap asked for');
  await fits(r, 3);
});

Deno.test('split: an upper half that flares out over the cut still goes in', async () => {
  // a 10 mm post under a 30 mm plate starting 0.3 above the cut on one side
  const t = await shape(({ Manifold }) => Manifold.cube([10, 10, 20]).add(Manifold.cube([15, 10, 8]).translate([5, 0, 10.3])));
  const r = await split(t, 10);
  assert(r.kept > 0.5 && r.kept < 0.9, `kept ${r.kept}`);
  await fits(r, SPLIT.height);
  // a plate all round leaves no room for any: a plain cut, and it says so
  const m = await shape(({ Manifold }) => Manifold.cube([10, 10, 20], true).add(Manifold.cube([30, 30, 5], true).translate([0, 0, 2.8])));
  const n = await split(m, 0);
  assert(n.kept === 0 && n.skirt === null, 'a skirt under the plate');
  await fits(n, SPLIT.height);
});

Deno.test('split: near the bottom the taper stops at the bed; a cut that misses says so', async () => {
  const cube = await shape(({ Manifold }) => Manifold.cube([20, 20, 20]));
  assertClose(box((await split(cube, 1)).lower).lo[2], 0, 1e-4, 'under the bed');
  assert((await split(cube, 25)).why === 'miss' && (await split(cube, 19.9)).why === 'miss', 'split off nothing');
});

Deno.test('split: turned -- cut across another axis, the halves come back standing on it', async () => {
  const bar = await shape(({ Manifold }) => Manifold.cube([60, 10, 10]));
  const turn = [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1];   // x up (z to y, y to x)
  const r = await split(bar, 30, {}, turn);
  assertClose(box(r.upper).hi[2], 60, 1e-3, 'standing on the cut');
  assert(volume(r.lower) > 0 && volume(r.upper) > 0, 'a half inside out');
  await fits(r, SPLIT.height);
});

Deno.test('split: a mesh that is not a closed solid is refused, not cut wrong', async () => {
  const cube = await shape(({ Manifold }) => Manifold.cube([20, 20, 20]));
  assert((await solidOf(cube.slice(0, cube.length - 18))) === null, 'an open box taken for a solid');
});

Deno.test('split: the skirt brings no overhang of its own, masked or not', async () => {
  const dots = Array.from({ length: 12 }, (_, k) => [22.45 * Math.cos(k * 0.06 - 1.6), 22.45 * Math.sin(k * 0.06 - 1.6), 5]);
  for (const n of [64, 96, 128]) {
    const tube = await shape(({ Manifold }) => Manifold.cylinder(55, 22, 22, n).subtract(Manifold.cylinder(55, 11.5, 11.5, n)));
    for (const side of ['inside', 'both']) for (const at of [27.5, 32.5]) for (const masks of [[], [{ out: true, dots }]]) {
      const p = (await split(tube, at, { side, masks })).lower, bad = [];
      for (let i = 0; i < p.length; i += 9) {
        const u = [0, 1, 2].map((k) => p[i + 3 + k] - p[i + k]), v = [0, 1, 2].map((k) => p[i + 6 + k] - p[i + k]);
        const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], a = Math.hypot(...c);
        if (c[2] / a < -0.71 && Math.max(p[i + 2], p[i + 5], p[i + 8]) > 0.01) bad.push([a / 2, ...p.slice(i, i + 9)]);
      }
      assert(await solidOf(p), 'not a closed solid');
      assert(!bad.length, `${n} sides, ${side} at ${at}, ${masks.length ? 'masked' : 'whole'}: ${bad.length} faces hang, e.g. ${bad[0]}`);
    }
  }
});

// --- inside, and flush with a face -----------------------------------------

Deno.test('split: inside a tube -- the skirt lines the bore, the outside stays clean', async () => {
  for (const wall of [4, 0.6]) {
    const tube = await shape(({ Manifold }) => Manifold.cylinder(30, 10, 10, 96).subtract(Manifold.cylinder(30, 10 - wall, 10 - wall, 96)));
    const r = await split(tube, 15, { side: 'inside' });
    assert(r.kept > 0.99 && !r.none, `only ${r.kept} of the skirt`);
    const b = box(r.lower);
    assertClose(b.hi[0], 10, 1e-3, `wall ${wall}: something outside`);
    assertClose(b.hi[2], 15.6, 1e-3, 'skirt height');
    const { Manifold } = await manifold(), low = await solidOf(r.lower);
    assertClose(low.intersect(Manifold.cylinder(30, 10 - wall - 0.73, 10 - wall - 0.73, 96)).volume(), 0, 1e-3, 'the bore closes further than the skirt');
    assert(low.decompose().length === 1, 'the skirt came off');
    await fits(r, SPLIT.height);
  }
});

Deno.test('split: inside needs a hollow -- a solid part and a pinhole say why', async () => {
  const bar = await split(await shape(({ Manifold }) => Manifold.cube([20, 20, 20])), 10, { side: 'inside' });
  assert(bar.none === 'solid' && bar.skirt === null && bar.upper.length, 'a solid bar');
  const pin = await split(await shape(({ Manifold }) => Manifold.cube([20, 20, 20], true).subtract(Manifold.cylinder(30, 0.8, 0.8, 32, true))), 0, { side: 'inside' });
  assert(pin.none === 'narrow' && pin.skirt === null, 'a 1.6 mm hole');
});

Deno.test('split: flush with a ledge -- the skirt stands on it, round what is on top', async () => {
  // a 10 mm post on a 30 mm block, cut at the block's top face
  const t = await shape(({ Manifold }) => Manifold.cube([30, 30, 10]).add(Manifold.cube([10, 10, 20]).translate([10, 10, 9])));
  for (const gap of [0.2, 0]) {
    const r = await split(t, 10, { flush: true, gap });
    assert(r.kept > 0.99, `kept ${r.kept}`);
    assertClose(box(r.skirt).lo[0], 9.3, 0.01, 'the skirt is not round the post');
    assertClose(box(r.upper).hi[0] - box(r.upper).lo[0], 10, 1e-3, 'a film of the block came up with the post');
    await fits(r, SPLIT.height);
  }
  // the other way up, the block carries it just the same
  const over = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
  const up = await shape(({ Manifold }) => Manifold.cube([30, 30, 10]).translate([0, 0, 20]).add(Manifold.cube([10, 10, 21]).translate([10, 10, 0])));
  const r = await split(up, -20, { flush: true }, over);
  assertClose(box(r.skirt).lo[0], 9.3, 0.01, 'turned over');
  await fits(r, SPLIT.height);
});

Deno.test('split: inside, flush with a shoulder in the bore', async () => {
  // the bore opens from 5 to 8 at z = 10: the skirt stands on the shoulder, against the wide bore
  const t = await shape(({ Manifold }) => Manifold.cylinder(30, 12, 12, 64).subtract(Manifold.cylinder(30, 5, 5, 64)).subtract(Manifold.cylinder(30, 8, 8, 64).translate([0, 0, 10])));
  const r = await split(t, 10, { side: 'inside', flush: true });
  assert(r.kept > 0.99, `kept ${r.kept}`);
  assertClose(box(r.skirt).hi[2], 10.6, 1e-3, 'skirt height');
  const { Manifold } = await manifold(), low = await solidOf(r.lower);
  assertClose(low.intersect(Manifold.cylinder(30, 4.9, 4.9, 64)).volume(), 0, 1e-3, 'something in the narrow bore');
  await fits(r, SPLIT.height);
});

Deno.test('split: a box cut lengthwise -- outside, inside and both, on its two walls', async () => {
  // 30 x 50 outside, walls 2, open at both ends in y, cut half way up: two strips
  const t = await shape(({ Manifold }) => Manifold.cube([30, 50, 20]).subtract(Manifold.cube([26, 60, 16]).translate([2, -5, 2])));
  const { Manifold } = await manifold();
  const within = async (p) => (await solidOf(p)).intersect(Manifold.cube([25.9, 49, 15.9]).translate([2.05, 0.5, 2.05])).volume();
  const wide = (r) => box(r.lower).hi[0] - box(r.lower).lo[0];
  const out = await split(t, 10), ins = await split(t, 10, { side: 'inside' }), both = await split(t, 10, { side: 'both' });
  for (const r of [out, ins, both]) { assert(r.kept > 0.99, `kept ${r.kept}`); await fits(r, SPLIT.height); }
  assertClose(await within(out.lower), 0, 1e-3, 'outside: something in the box');
  assertClose(wide(out), 31.4, 0.02, 'outside: no skirt there');
  assert(await within(ins.lower) > 20, 'inside: no skirt there');
  assertClose(wide(ins), 30, 1e-3, 'inside: something outside');
  assert(await within(both.lower) > 20, 'both: none inside');
  assertClose(wide(both), 31.4, 0.02, 'both: none outside');
});

Deno.test('split: a channel has an inside, an L does not', async () => {
  const tall = async (f) => shape(({ Manifold }) => f(Manifold));
  const u = await split(await tall((M) => M.cube([40, 20, 30]).subtract(M.cube([34, 20, 40]).translate([3, 3, -5]))), 15, { side: 'inside' });
  assert(u.kept > 0.99 && u.skirt, 'no skirt in the channel');
  assertClose(box(u.lower).lo[0], 0, 1e-3, 'outside the channel');
  await fits(u, SPLIT.height);
  const l = await tall((M) => M.cube([40, 4, 30]).add(M.cube([4, 40, 30])));
  assert((await split(l, 15, { side: 'inside' })).none === 'solid', 'an L taken for hollow');
  const r = await split(l, 15);       // ...and its outside skirt goes all the way round
  const { Manifold } = await manifold();
  assert((await solidOf(r.lower)).intersect(Manifold.cube([20, 1, 1]).translate([10, 4.1, 14.5])).volume() > 1, 'the L’s inner side was left out');
});

Deno.test('split: outside follows walls set back behind a gap, not just the outermost edge', async () => {
  // a round wall in the middle, joined to a frame that is open on one side
  const p = await shape(({ Manifold: M }) => M.cube([60, 60, 20]).subtract(M.cube([54, 60, 20]).translate([3, 3, 0]))
    .add(M.cylinder(20, 12, 12, 64).translate([30, 30, 0])).add(M.cube([3, 24, 20]).translate([28.5, 0, 0]))
    .subtract(M.cylinder(20, 10, 10, 64).translate([30, 30, 0])));
  const r = await split(p, 10);
  assert(await inBox(r.lower, [42.01, 28, 10.1], [43, 32, 10.6]) > 0.5, 'no skirt on the round wall');
  assert(await inBox(r.lower, [56, 20, 10.1], [56.99, 40, 10.6]) > 2, 'no skirt inside the frame');
  assertClose(await inBox(r.lower, [23, 23, 10.1], [37, 37, 11]), 0, 1e-3, 'skirt in the bore');
  await fits(r, SPLIT.height);
  // the same with the round wall and two more pieces standing free
  const q = await shape(({ Manifold: M }) => M.cube([60, 60, 20]).subtract(M.cube([54, 60, 20]).translate([3, 3, 3]))
    .add(M.cylinder(20, 12, 12, 64).translate([30, 30, 0])).add(M.cube([3, 8, 20]).translate([10, 45, 0])));
  assert(await inBox((await split(q, 10)).lower, [42.01, 28, 10.1], [43, 32, 10.6]) > 0.5, 'no skirt on a free-standing wall');
  // closed all round and held at both ends it takes Both, and the preview says so
  const shut = await shape(({ Manifold: M }) => M.cube([60, 60, 20]).subtract(M.cube([54, 54, 14]).translate([3, 3, 3])).add(M.cylinder(20, 12, 12, 64).translate([30, 30, 0])));
  assert((await split(shut, 10, { preview: true })).inner === true, 'the bare middle wall not told');
  assertClose(await inBox((await split(shut, 10)).lower, [42.01, 28, 10.1], [43, 32, 10.6]), 0, 1e-3, 'skirt inside a closed box');
  assert(await inBox((await split(shut, 10, { side: 'both' })).lower, [42.01, 28, 10.1], [43, 32, 10.6]) > 0.5, 'Both missed the middle');
  assert((await split(await shape(({ Manifold: M }) => M.cylinder(30, 10, 10, 64).subtract(M.cylinder(30, 8, 8, 64))), 15, { preview: true })).inner === false, 'a plain tube nagged about');
  // a box cut lengthwise is two walls: what is between them is still its inside
  const b = await shape(({ Manifold: M }) => M.cube([40, 20, 30]).subtract(M.cube([34, 20, 24]).translate([3, 0, 3])));
  assertClose(await inBox((await split(b, 15)).lower, [3.01, 1, 3.01], [36.99, 19, 30]), 0, 1e-3, 'skirt between the two walls');
});

// --- one piece of several ---------------------------------------------------

/** A plate with a lidded drum on it and a taller open box beside it. */
const drumAndBox = () => shape(({ Manifold: M }) => M.cube([100, 60, 2])
  .add(M.cylinder(18, 20, 20, 96).translate([30, 30, 2])).subtract(M.cylinder(16, 18, 18, 96).translate([30, 30, 2]))
  .add(M.cube([20, 50, 38]).translate([70, 5, 2])).subtract(M.cube([16, 46, 40]).translate([72, 7, 2])));

Deno.test('split: outside goes all round two things standing side by side', async () => {
  const r = await split(await drumAndBox(), 12, { preview: true });
  assert(r.pieces === 2 && !r.none, `${r.pieces} pieces, ${r.none}`);
  // the sides that face each other
  assert(await inBox(r.skirt, [50.01, 28, 12.1], [51, 32, 12.6]) > 0.5, 'no skirt on the drum beside the box');
  assert(await inBox(r.skirt, [69, 20, 12.1], [69.99, 40, 12.6]) > 2, 'no skirt on the box beside the drum');
});

for (const [name, at] of [['part way up', 12], ['right under its lid', 18]]) {
  Deno.test(`split: one piece -- the drum comes off ${name}, the box beside it stays whole`, async () => {
    const p = await drumAndBox(), r = await split(p, at, { piece: [11, 30] });
    assert(r.cutOff === 'upper');
    same(box(r.upper).lo, [10, 10, at + 0.2], 'drum from');
    same(box(r.upper).hi, [50, 50, 20], 'drum to');
    assertClose(box(r.lower).hi[2], 40, 1e-3, 'the box was cut');
    await fits(r, SPLIT.height);
    const { Manifold } = await manifold(), low = await solidOf(r.lower), whole = await solidOf(p);
    const beside = Manifold.cube([24, 58, 40]).translate([68, 1, 0]);
    assertClose(low.intersect(beside).volume(), whole.intersect(beside).volume(), 1e-2, 'something happened to the box');
    for (const [x, y] of [[50.45, 30], [9.55, 30], [30, 50.45], [30, 9.55]]) {
      assert(await inBox(r.lower, [x - 0.2, y - 0.2, at + 0.1], [x + 0.2, y + 0.2, at + 0.5]) > 0.05, `no skirt at ${x}, ${y}`);
    }
    assertClose(await inBox(r.lower, [17, 17, at + 0.01], [43, 43, 40]), 0, 1e-3, 'left in the drum');
    assert(low.decompose().length === 1, 'loose bits');
  });
}

Deno.test('split: one piece, the skirt on it -- held off the rest of the part', async () => {
  // upside down: the drum is the lower half
  const flip = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
  const r = await split(await drumAndBox(), -12, { piece: [30, -11] }, flip);
  assert(r.cutOff === 'lower');
  same(box(r.lower).lo, [9.3, -50.7, -20], 'drum from');
  assertClose(box(r.upper).lo[2], -40, 1e-3, 'the box was cut');
  await fits(r, 0);
  // a box 0.5 mm off has no room for it
  const close = await shape(({ Manifold: M }) => M.cube([60, 30, 2]).add(M.cube([20, 20, 20]).translate([5, 5, 0])).add(M.cube([20, 20, 30]).translate([25.5, 5, 0])));
  const c = await split(close, -12, { piece: [6, -6] }, flip);
  assertClose(box(c.lower).lo[0], 4.3, 0.02, 'no skirt on the free side');
  assertClose(await shared(c.lower, c.upper), 0, 1e-3, 'the skirt runs into the piece beside it');
});

Deno.test('split: outside goes round what stands in the part but is a piece of its own once cut', async () => {
  // a tub with a drum in it, and a post 1 mm off the tub's wall
  const inside = (M) => [M.cylinder(30, 12, 12, 64).subtract(M.cylinder(30, 10, 10, 64)).translate([30, 30, 0]), M.cube([5, 10, 30]).translate([51, 25, 0])];
  const tub = (M) => M.cube([60, 60, 30]).subtract(M.cube([54, 54, 40]).translate([3, 3, 3]));
  const add = (a, list) => list.reduce((m, x) => m.add(x), a);
  const stood = await shape(({ Manifold: M }) => add(tub(M), inside(M)));       // on its floor
  const hung = await shape(({ Manifold: M }) => add(tub(M).add(M.cube([60, 60, 3]).translate([0, 0, 30])), inside(M).map((m) => m.subtract(M.cube([60, 60, 8])))));       // from its lid
  for (const [name, p, n] of [['stood', stood, [1, 3]], ['hung', hung, [3, 1]]]) {
    const r = await split(p, 25);
    assert(r.loose.lower.length === n[0] && r.loose.upper.length === n[1], `${name}: ${r.loose.lower.length} and ${r.loose.upper.length} pieces`);
    assert(await inBox(r.lower, [42.01, 28, 25.1], [43, 32, 25.6]) > 0.5, `${name}: no skirt on the drum`);
    assert(await inBox(r.lower, [50, 26, 25.1], [50.99, 34, 25.6]) > 1, `${name}: no skirt on the post`);
    assertClose(await inBox(r.lower, [23, 23, 25.1], [37, 37, 26]), 0, 1e-3, `${name}: skirt in the drum`);
    assertClose(await inBox(r.lower, [3.01, 3.01, 25.1], [17, 56.9, 26]), 0, 1e-3, `${name}: skirt inside the tub`);
    assert((await split(p, 25, { preview: true })).inner === false, `${name}: nagged about`);
    await fits(r, SPLIT.height);
  }
});

Deno.test('split: what the cut leaves loose comes back piece by piece, a hollow staying in its own', async () => {
  // a lid with a tub under it, and in the tub a post and a box with a space closed off inside
  const lid = await shape(({ Manifold: M }) => {
    const cube = (s, at) => M.cube(s).translate(at);
    return cube([100, 60, 40], [0, 0, 0]).subtract(cube([96, 56, 36], [2, 2, 2]))
      .add(cube([10, 10, 30], [10, 10, 9])).add(cube([30, 30, 30], [50, 10, 9])).subtract(cube([20, 20, 10], [55, 15, 20]));
  });
  for (const opts of [{}, { skirt: false }]) {
    const r = await split(lid, 37, opts), { lower, upper } = r.loose;
    assert(lower.length === 3 && upper.length === 1, `${lower.length} and ${upper.length} pieces`);
    assertClose(lower.reduce((v, p) => v + volume(p), 0), volume(r.lower), 0.5, 'some of it went missing');
    assertClose(box(lower[0]).lo[2], 0, 1e-3, 'the tub is not first');
    assertClose(box(lower[1]).lo[2], 9, 1e-3, 'the box');
    for (const p of lower) assert(await solidOf(p), 'a piece is not a closed solid');
    assertClose(volume(lower[1]), 30 * 30 * 28 - 20 * 20 * 10, opts.skirt === false ? 1 : 200, 'the space in the box');
  }
  const one = await split(lid, 5);
  assert(one.loose.lower.length === 1 && one.loose.upper.length === 1, 'nothing came loose here');
});

// --- areas the skirt is left out of ----------------------------------------

/** Volume of `p` in the box lo..hi. */
async function inBox(p, lo, hi) {
  const { Manifold } = await manifold();
  return (await solidOf(p)).intersect(Manifold.cube(hi.map((v, k) => v - lo[k])).translate(lo)).volume();
}

Deno.test('split: masked -- no skirt or taper there, the rest as it was', async () => {
  const cube = await shape(({ Manifold }) => Manifold.cube([20, 20, 20]));
  const all = await split(cube, 10), side = { out: true, strips: [[20, 0, 20, 20, 1, 0]] };
  const r = await split(cube, 10, { masks: [side] });
  assertClose(await inBox(r.lower, [20.01, 1, 0], [25, 19, 20]), 0, 1e-4, 'a skirt on the masked side');
  assertClose(await inBox(r.lower, [-5, 1, 0], [0, 19, 20]), await inBox(all.lower, [-5, 1, 0], [0, 19, 20]), 1e-2, 'the far side changed');
  assert((await solidOf(r.lower)).decompose().length === 1, 'a piece came loose');
  assert(r.kept > 0.99, 'a masked area counted as no room');
  await fits(r, SPLIT.height);
  // a brush dab in the middle of a side, then half of it put back
  const dab = { out: true, dots: [[0, 10, 3]] }, back = { out: false, dots: [[0, 12, 2]] };
  const one = await split(cube, 10, { masks: [dab] }), two = await split(cube, 10, { masks: [dab, back] });
  assertClose(await inBox(one.lower, [-5, 8, 0], [-0.01, 12, 20]), 0, 1e-4, 'the dab left some');
  assert(await inBox(two.lower, [-5, 11, 0], [-0.01, 12, 20]) > 0.3, 'nothing put back');
  assertClose(await inBox(two.lower, [-5, 8, 0], [-0.01, 9.5, 20]), 0, 1e-4, 'too much put back');
});

Deno.test('split: masked all over is a plain cut that says so; a preview shows what went', async () => {
  const cube = await shape(({ Manifold }) => Manifold.cube([20, 20, 20]));
  const r = await split(cube, 10, { masks: [{ out: true, dots: [[10, 10, 30]] }] });
  assert(r.none === 'masked' && r.skirt === null, `none: ${r.none}`);
  assertClose(volume(r.lower), 4000, 0.01, 'something left on the lower half');
  const p = await split(cube, 10, { preview: true, masks: [{ out: true, dots: [[0, 10, 3]] }] });
  assert(p.gone && p.skirt, 'nothing to show');
  assertClose(box(p.gone).hi[1] - box(p.gone).lo[1], 6, 0.2, 'the stretch that went');
});

Deno.test('split: masked one side of a thin tube -- crumbs go, overhangs don’t come', async () => {
  const tube = await shape(({ Manifold }) => Manifold.cylinder(30, 10, 10, 96).subtract(Manifold.cylinder(30, 9, 9, 96)));
  // two dabs with a 0.4 mm stretch between them
  const masks = [{ out: true, dots: [[10.4, -2.2, 2], [10.4, 2.2, 2]] }];
  for (const s of ['outside', 'inside', 'both']) {
    const r = await split(tube, 15, { side: s, masks });
    await fits(r, SPLIT.height);
    assert((await solidOf(r.lower)).decompose().length === 1, `${s}: a piece came loose`);
    if (s === 'outside') assertClose(await inBox(r.lower, [10.01, -2, 0], [12, 2, 30]), 0, 1e-3, 'a crumb left standing');
  }
});

Deno.test('split: a preview kept from the last one is the same as a fresh one', async () => {
  const solid = await solidOf(await shape(({ Manifold }) => Manifold.cube([20, 20, 20])));
  const masks = [{ out: true, dots: [[0, 10, 3]] }], show = (o) => splitSolid(solid, I, 10, { preview: true, ...o });
  const whole = await show(), dabbed = await show({ masks }), again = await show();
  assertClose(volume(whole.skirt), volume(again.skirt), 1e-6, 'the mask stayed on');
  assert(volume(dabbed.skirt) < volume(whole.skirt) - 0.1, 'the mask did nothing');
  forgetSplit();
  assertClose(volume((await show({ masks })).skirt), volume(dabbed.skirt), 1e-6, 'fresh and kept differ');
  assert(box((await show({ height: 2 })).skirt).hi[2] > 11.9, 'a new height was missed');
  forgetSplit();
});

Deno.test('split: bare -- skirt only where it is put', async () => {
  const cube = await shape(({ Manifold }) => Manifold.cube([20, 20, 20]));
  const none = await split(cube, 10, { bare: true });
  assert(none.none === 'masked' && none.skirt === null, `none: ${none.none}`);
  assertClose(volume(none.lower), 4000, 0.01, 'something on the lower half');
  const on = { out: false, strips: [[20, 0, 20, 20, 1, 0]] }, dab = { out: false, dots: [[0, 10, 3]] };
  const r = await split(cube, 10, { bare: true, masks: [on, dab] }), all = await split(cube, 10);
  assertClose(await inBox(r.lower, [20.01, 1, 0], [25, 19, 20]), await inBox(all.lower, [20.01, 1, 0], [25, 19, 20]), 1e-2, 'the side put on');
  assert(await inBox(r.lower, [-5, 8, 0], [-0.01, 12, 20]) > 0.5, 'no skirt under the dab');
  assertClose(await inBox(r.lower, [-5, 14, 0], [-0.01, 20, 20]), 0, 1e-4, 'skirt past the dab');
  assertClose(await inBox(r.lower, [2, 20.01, 0], [18, 25, 20]), 0, 1e-4, 'skirt on a side not asked for');
  assert((await solidOf(r.lower)).decompose().length === 1, 'a piece came loose');
  await fits(r, SPLIT.height);
  const p = await split(cube, 10, { bare: true, preview: true });
  assert(p.gone && !p.skirt, 'nothing to brush along');
});
