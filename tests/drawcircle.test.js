// Draw's Circle (web/drawcircle.js) and the paint bucket's Circle fill (web/fins/bucket.js):
// a ring wall from its centre and a point on its rim, stood as two half-circle curves,
// on a mushroom -- a 5 mm stem with a 20 mm cap on it, so the cap's underside is a
// flat round overhang with the stem a round hole in it.
import { buildTopology, analyze, assert } from './_util.js';
import { centreAt, circleHalves, circleRadius, drawnCircle } from '../web/drawcircle.js';
import { bucketFill } from '../web/fins/bucket.js';
import { arcThrough } from '../web/drawarc.js';
import { seatedPartTris } from '../web/fins/seating.js';

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** A solid of revolution round Z: `profile` [r, z] pairs from the axis at the bottom
 *  round to the axis at the top, `n` sides (4: a square one). */
function lathe(profile, n = 64) {
  const t = [], P = (r, z, k) => { const a = (k % n) / n * 2 * Math.PI; return [r * Math.cos(a), r * Math.sin(a), z]; };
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
const MUSHROOM = [[0, 0], [5, 0], [5, 10], [20, 10], [20, 14], [0, 14]];
const part = (n = 64) => {
  const topo = lathe(MUSHROOM, n), res = analyze(topo, 45, IDENTITY);
  return { topo, res, tris: seatedPartTris(topo, IDENTITY, res.offset), ctx: { topo, rot: IDENTITY, offset: res.offset } };
};

Deno.test('circle: the halves meet end to end, each a half circle round the centre', () => {
  const c = [3, -2, 10], e = [3 + 6, -2 + 8, 10];
  const [h1, h2] = circleHalves(c, e);
  assert(circleRadius(c, e) === 10, `radius ${circleRadius(c, e)}`);
  assert(h1.a.join() === e.join() && h2.b.join() === e.join(), 'the halves don’t start and end at the rim click');
  assert(h1.b.join() === h2.a.join(), 'the halves don’t meet opposite it');
  for (const h of [h1, h2]) {
    const arc = arcThrough(h.a, h.b, h.m);
    assert(Math.abs(arc.r - 10) < 1e-9 && Math.abs(arc.cx - 3) < 1e-9 && Math.abs(arc.cy + 2) < 1e-9, 'a half off the circle');
    assert(Math.abs(Math.abs(arc.sweep) - Math.PI) < 1e-9, `a half sweeps ${arc.sweep}`);
  }
  // round opposite ways, so together they go all the way round
  assert(Math.sign(arcThrough(h1.a, h1.b, h1.m).sweep) === Math.sign(arcThrough(h2.a, h2.b, h2.m).sweep), 'the halves double back');
});

Deno.test('circle: a centre clicked at an angle lands on the sight line at the rim’s height', () => {
  // looking up at the cap from below and to the side: the click meets the stem's side
  // 4.3 mm off the axis, but the line of sight through it crosses the underside at the centre
  const eye = [0, -30, -60], hit = [0, -30 + 30 * (63 / 70), -60 + 70 * (63 / 70)];   // on the line to (0, 0, 10)
  const c = centreAt(eye, hit, 10);
  assert(Math.hypot(c[0], c[1]) < 1e-9 && c[2] === 10, `centre at ${c}`);
  // a sight line that runs flat never reaches the rim's height: the click stays as it was
  assert(centreAt([0, -30, 10], [0, 0, 10], 4).join() === '0,0,10', 'a flat sight line moved the centre');
  assert(centreAt([0, 0, 50], [0, 0, 40], 60).join() === '0,0,40', 'a height behind the eye moved the centre');
});

Deno.test('circle: a ring under the mushroom’s cap stands, all the way round', () => {
  const { tris, ctx } = part();
  const r = drawnCircle([0, 0, 10], [12, 0, 10], tris, 0, ctx);
  assert(r.ok, r.reason);
  assert(Math.abs(r.length - 2 * Math.PI * 12) < 1, `${r.length.toFixed(1)} mm round`);
  assert(r.radius === 12, `radius ${r.radius}`);
  assert(Math.abs(r.height - 10) < 1, `${r.height.toFixed(1)} mm tall`);
});

Deno.test('circle: one tighter than a curve may bend is refused, and says so', () => {
  const { tris, ctx } = part();
  const r = drawnCircle([8, 8, 10], [11, 8, 10], tris, 0, ctx);
  assert(!r.ok && /too tight/.test(r.reason), r.reason);
});

Deno.test('circle: the bucket rings the cap round the stem, each ring standing again as drawn', () => {
  const { topo, res, tris, ctx } = part();
  const f = bucketFill(topo, res, IDENTITY, res.regions[0].faces[0], 'circle', { tines: true, coverage: 0.5 });
  assert(f.ok && f.walls.every((w) => w.kind === 'circle'), f.why);
  const radii = f.walls.map((w) => circleRadius(w.a, w.b)).sort((a, b) => b - a);
  assert(radii.length === 2 && Math.abs(radii[0] - 18) < 0.1 && Math.abs(radii[1] - 10) < 0.1, `rings at ${radii.map((r) => r.toFixed(1))}`);
  for (const w of f.walls) {
    assert(Math.hypot(w.a[0], w.a[1]) < 0.1, `a ring off centre at ${w.a.map((v) => v.toFixed(2))}`);
    const r = drawnCircle(w.a, w.b, tris, 0, ctx);
    assert(r.ok, `a ring won’t stand again: ${r.reason}`);
  }
});

Deno.test('circle: the bucket refuses an overhang whose edge isn’t round', () => {
  const { topo, res } = part(4);   // the same, square
  const f = bucketFill(topo, res, IDENTITY, res.regions[0].faces[0], 'circle', { tines: true, coverage: 0.5 });
  assert(!f.ok && /isn’t round/.test(f.why), f.why);
});
