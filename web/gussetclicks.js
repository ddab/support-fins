/**
 * Draw's two gusset (or hoop) clicks, in either order: a side of the part then the
 * overhang, or the overhang then the side. Apart from the page (ui/walls.js) so a test
 * can walk it.
 *
 * A fin runs square off its side. Side first, the second click only sets how far out it
 * goes. Overhang first, the first click is the spot to hold, so the side click picks
 * WHICH side and how high, and the fin slides along that side to run through the spot
 * (`lineUp`).
 */
import { GUSSET, gussetDir, gussetSide, sideNormal } from './gusset.js';

const ALIGN = {
  miss: 8,      // deg: how far off square a fin may leave a facet to run through the spot
                // (a round hub's facets: between two, neither faces it exactly)
  same: 0.5,    // deg: spots this close to the squarest count as square as it
  wall: 2,      // mm: spots this much nearer or further from the overhang point than the one
                // nearest the click are another wall (a hollow hub's far side, seen through it)
  nudge: [0, 0.1, -0.1, 0.3, -0.3],   // mm along the side: a spot right on a seam between
                // facets can read as blocked, so the fin's inner end may stand just beside it
};
const deg = Math.PI / 180;

/** The face's normal in print space. */
function printNormal(topo, rot, face) {
  const n = sideNormal(topo, face);
  return [0, 1, 2].map((i) => rot[i] * n[0] + rot[3 + i] * n[1] + rot[6 + i] * n[2]);
}

/** Is face `face` an underside: facing down, and leaning past what is plainly a side? */
export const underside = (topo, rot, face) =>
  printNormal(topo, rot, face)[2] < -Math.sin(GUSSET.maxUpright * deg);

/** May a gusset's first click land on face `face`: a side, or the underside to hold? */
export const gussetStart = (topo, rot, face) => !!gussetSide(topo, rot, face) || underside(topo, rot, face);

/**
 * Where on the side clicked at `w` (face `face`) a fin must stand to run through `o`:
 * the spot at w's height that `o` is most squarely out from, nearest the click, as a list of { w, side }
 * (side: an outward normal in the part's own frame, as gussetAt takes): that spot, then
 * a hair either side of it, to try in turn. Null when that side has no such spot (`o` is
 * past its end).
 */
export function lineUp(w, face, o, topo, rot, tris) {
  const from = gussetDir(topo, rot, face, GUSSET.maxLean);
  if (!from) return null;
  const z = w[2];
  const spots = [];
  for (let f = 0; f * 9 < tris.length; f++) {
    const seg = cut(tris, f * 9, z);
    if (!seg) continue;
    const d = gussetDir(topo, rot, f, GUSSET.maxLean);
    if (!d || d[0] * from[0] + d[1] * from[1] <= 0.01) continue;   // another side, round a corner
    const [a, b] = seg, ex = b[0] - a[0], ey = b[1] - a[1], len2 = ex * ex + ey * ey;
    if (len2 < 1e-12) continue;
    const k = Math.max(0, Math.min(1, ((o[0] - a[0]) * ex + (o[1] - a[1]) * ey) / len2));
    const q = [a[0] + ex * k, a[1] + ey * k];
    const rx = o[0] - q[0], ry = o[1] - q[1], r = Math.hypot(rx, ry);
    if (r < 1e-6) continue;
    const miss = Math.acos(Math.min(1, (rx * d[0] + ry * d[1]) / r)) / deg;
    if (miss > ALIGN.miss) continue;
    spots.push({ miss, r, away: Math.hypot(q[0] - w[0], q[1] - w[1]), q, f, dir: [rx / r, ry / r] });
  }
  if (!spots.length) return null;
  // on the wall the click is nearest, the squarest; of those as square, the nearest
  const nearest = (list) => list.reduce((a, b) => (b.away < a.away ? b : a));
  const wall = nearest(spots), on = spots.filter((s) => Math.abs(s.r - wall.r) <= ALIGN.wall);
  const least = Math.min(...on.map((s) => s.miss)) + ALIGN.same;
  const best = nearest(on.filter((s) => s.miss <= least));
  // the facet's own lean, turned to face `o`, back in the part's frame
  const nz = printNormal(topo, rot, best.f)[2], h = Math.sqrt(Math.max(0, 1 - nz * nz)), [dx, dy] = best.dir;
  return ALIGN.nudge.map((t) => {
    const x = best.q[0] - dy * t, y = best.q[1] + dx * t, r = Math.hypot(o[0] - x, o[1] - y);
    const n = [((o[0] - x) / r) * h, ((o[1] - y) / r) * h, nz];
    return { w: [x, y, z],
             side: [0, 1, 2].map((i) => rot[i * 3] * n[0] + rot[i * 3 + 1] * n[1] + rot[i * 3 + 2] * n[2]) };
  });
}

/** The segment triangle `t[i..i+8]` cuts at height `z`, or null. */
function cut(t, i, z) {
  const out = [];
  for (let e = 0; e < 3; e++) {
    const p = i + e * 3, q = i + ((e + 1) % 3) * 3, a = t[p + 2], b = t[q + 2];
    if ((a < z) === (b < z)) continue;
    const k = (z - a) / (b - a);
    out.push([t[p] + (t[q] - t[p]) * k, t[p + 1] + (t[q + 1] - t[p + 1]) * k]);
  }
  return out.length === 2 ? out : null;
}

/**
 * The fin two clicks stand: `a` on face `fa`, then `b` on face `fb` (print space).
 * `fin`: gussetAt or hoopAt; `hoop`: which (a hoop follows the overhang's edge, so it
 * isn't lined up). Returns { r, w, o, side }: the fin's result, and the side point,
 * overhang point and side (a normal) that stand it again. `r.noSide`: the overhang is
 * clicked and `b` isn't on a side, so a hover there is still on its way to one.
 *
 * Side first is tried first, exactly as it always was. A flare's curve can be either
 * (a side to start from, or the overhang to hold): the order that stands is the one meant.
 */
export function finFromClicks(fin, a, fa, b, fb, tris, opts, hoop = false) {
  const { topo, rot } = opts;
  const dir = gussetSide(topo, rot, fa);
  let first = null;
  if (dir) {
    first = { r: fin(a, b, fa, tris, opts), w: a, o: b, side: sideNormal(topo, fa) };
    if (first.r.ok || !underside(topo, rot, fa)) return first;
  }
  let then;
  if (!gussetSide(topo, rot, fb)) {
    const reason = 'it needs a side to come off — click a side of the part under this overhang';
    then = { r: { ok: false, noSide: true, reason }, w: b, o: a, side: null };
  } else {
    const spots = (hoop ? null : lineUp(b, fb, a, topo, rot, tris)) ?? [{ w: b, side: sideNormal(topo, fb) }];
    for (const { w, side } of spots) {
      const r = fin(w, a, side, tris, opts);
      if (r.ok) return { r, w, o: a, side };
      then ??= { r, w, o: a, side };
    }
  }
  // neither stands: the reason for the order the clicks read as
  return first && (b[0] - a[0]) * dir[0] + (b[1] - a[1]) * dir[1] > 0 ? first : then;
}
