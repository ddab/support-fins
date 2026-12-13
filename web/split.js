/**
 * Split: cut a part in two across a level plane, with a glue seam between the halves.
 *
 * The lower half keeps a SKIRT: a thin wall round the outside of the cut that stands up
 * past it, so the upper half drops inside it and can't slide while the glue sets. Seen
 * across the wall (`g` the gap left for glue, `c` the clearance at the side):
 *
 *        upper  |
 *      _________|  | |      <- height above the cut
 *          g      c| |
 *      ____________| |
 *        lower       |      <- root, straight down below the cut
 *               |   /
 *               |  /        <- and tapered back into the wall, so it prints unsupported
 *               | /
 *
 * The skirt goes OUTSIDE, INSIDE (it lines the hollow, the outside left clean) or BOTH. The
 * hollow is any bore, and any space whose walls face each other: between the two walls a
 * box or tube leaves when cut lengthwise, or the trough of a channel. (A trough is open to
 * the outside, so OUTSIDE follows it as well, unless its walls are joined both above and
 * below the cut, as a tube's are: two things standing side by side are not. In the same way
 * it goes round what stands inside the part but is a piece of its own once cut.) Either way it
 * follows what the two halves share at the cut, so a cut flush with a ledge puts it round
 * what stands on the ledge. Pure geometry, no DOM: positions in print space, Z up. The booleans
 * are Manifold's (cut.js), which needs a closed solid.
 */
import { manifold, partSolid } from './cut.js';

export const SPLIT = {
  gap: 0.2,          // mm of the part taken out above the cut, for the glue
  height: 0.6,       // mm the skirt stands up past the cut
  clearance: 0.2,    // mm between the skirt and the upper half's side
  thick: 0.5,        // mm of skirt wall
  root: 0.4,         // mm its outside runs straight down below the cut...
  lean: 31,          // deg off upright the taper under that runs back into the wall
  least: 0.2,        // mm: thinner than this the skirt is left out (an upper half that flares over it)
  crumb: 1,          // mm: a shorter stretch than this left between masked areas goes too
  tol: 0.005,        // mm the cut's outline may be simplified by
  needle: 0.003,     // mm: a triangle narrower than this is a stray of the joining
  weld: 0.002,       // mm: detail finer than this the joining left behind is cleaned off
  film: 0.003,       // mm cleared off the upper half when the cut is flush with a face
  maxEdges: 1500,    // ...more when it still has more edges than this
  round: 32,         // segments to a full circle on its corners
};

/** A part ready to be split over and over (the preview): a closed solid, or null when
 *  the mesh isn't one. `positions` in any frame; free it with .delete(). */
export async function solidOf(positions) {
  return partSolid(await manifold(), positions);
}

/**
 * Split `solid` (solidOf), stood by `turn` (a column-major 4x4: print space, Z up, the
 * cut level), at height `at`. `opts`: { gap, height, clearance, thick }, as SPLIT; `side`
 * is 'outside' (the default), 'inside' or 'both'; `flush` says a face of the part lies in the cut; `skirt` false
 * is a plain cut; `preview` true returns the skirt alone.
 *
 * `masks` leaves the skirt out of areas, seen from above and taken in turn, the later over
 * the earlier: { out, dots: [[x, y, r]...] } a brush stroke, or { out, strips: [[ax, ay, bx,
 * by, nx, ny]...] } the wall from a to b, n its way out. `out` false puts the skirt back.
 * `bare` starts from no skirt, for masks to put it where it's wanted. A preview then also
 * has `gone`, the skirt left out, and `inner`: an outside one leaves walls in the middle bare.
 *
 * `piece` [x, y], seen from above, cuts off only the piece there: what hangs together on one
 * side of the cut, the rest of the part left whole. What stood past the cut on it stands
 * past it still. Nothing changes where the cut crosses one piece only. `pieces` in a preview
 * is how many it crosses, `area` [x0, y0, x1, y1] where the one cut off is, and `tall` how
 * high the two come out; `cutOff` is which of them it is, 'lower' or 'upper'.
 *
 * `loose` has the same halves piece by piece, { lower: [...], upper: [...] }, the biggest
 * first: a cut that takes off what held several things together leaves them apart.
 *
 * Returns { lower, upper, loose, skirt, kept, none } -- triangle soups, the share of the skirt that
 * could stand, and why none of an inside one could: 'solid' (nothing hollow at the cut) or
 * 'narrow' (too tight to line), or 'masked' -- or { why }: 'miss' (nothing on one side of the cut).
 */
export async function splitSolid(solid, turn, at, opts = {}) {
  const M = await manifold(), { CrossSection } = M;
  const o = { ...SPLIT, side: 'outside', masks: [], bare: false, ...opts }, { gap, height } = o;
  const plain = opts.skirt === false || !(height > 0);
  const owned = [], own = (x) => { owned.push(x); return x; };
  const halves = (own) => {
    const part = own(solid.transform(turn)), from = at + (opts.flush ? Math.max(gap, SPLIT.film) : gap);
    const lower = own(part.trimByPlane([0, 0, -1], -at));
    const upper = own(part.trimByPlane([0, 0, 1], from));
    const h = { part, lower, upper, miss: lower.isEmpty() || upper.isEmpty() };
    if (h.miss) return h;
    h.sides = sidesOf(own, part, lower, at, gap);
    h.pieces = Math.max(h.sides.up.length, h.sides.low.length);
    return o.piece && h.pieces > 1 ? onePiece(M, own, h, at, from, o.piece, plain ? 0 : height) : h;
  };
  try {
    if (opts.preview) {
      // the masks alone changed, as they do while one is brushed: the rest is as it was
      const key = JSON.stringify([[...turn], at, gap, height, o.clearance, o.thick, o.side, !!opts.flush, plain, o.piece ?? null]);
      if (last?.solid !== solid || last.key !== key) {
        forgetSplit();
        const mine = [], keep = (x) => { mine.push(x); return x; };
        last = { solid, key, owned: mine };
        const h = last.halves = halves(keep);
        last.miss = h.miss;
        if (!h.miss && !plain) last.seam = seamOf(M, keep, h, at, o);
      }
      if (last.miss) return { why: 'miss' };
      const s = last.seam && masked(CrossSection, own, last.seam, at, o);
      const { pieces, area = null, tall = null } = last.halves;
      return { skirt: soup(s?.solid), gone: soup(s?.gone), kept: s?.kept ?? 1, none: s?.none ?? null, inner: !!last.seam?.inner, pieces, area, tall };
    }
    const h = halves(own), { lower, upper } = h;
    if (h.miss) return { why: 'miss' };
    const skirt = plain ? null : masked(CrossSection, own, seamOf(M, own, h, at, o), at, o);
    // each half shell by shell, less the films microns thick that joining the skirt leaves
    // loose beside a wall it was trimmed along
    let low = shellsOf(own, lower), seam = null;
    if (skirt?.solid) {
      low = shellsOf(own, own(own(lower.add(skirt.solid)).simplify(SPLIT.weld))).filter((s) => Math.abs(s.v) > SPLIT.film ** 2);
      seam = [at - height - 5 * (o.clearance + o.thick), at + height + 1];
    }
    const pieces = (shells, seam) => looseOf(own, shells).map((p) => join(p.map((s) => soup(s.m, seam))));
    const loose = { lower: pieces(low, seam), upper: pieces(shellsOf(own, upper)) };
    const whole = { lower: join(loose.lower), upper: join(loose.upper) };
    return { ...whole, loose, skirt: soup(skirt?.solid), kept: skirt?.kept ?? 1, none: skirt?.none ?? null, cutOff: h.cutOff ?? null };
  } catch (e) {
    forgetSplit();          // it may be half made
    throw e;
  } finally {
    for (const x of owned) x.delete();
  }
}

let last = null;            // the newest preview's { solid, key, owned, miss, seam }
/** Free what the last preview kept. */
export function forgetSplit() {
  for (const x of last?.owned ?? []) x.delete();
  last = null;
}
/**
 * How much of void `v`'s wall looks straight across it at more wall, 0..1: a trough or a
 * gap between two walls does, the corner of an L or a dent doesn't. `edge` is the hull it
 * was cut from, whose own line is the void's open mouth.
 */
function facing(v, edge) {
  const rim = edge.toPolygons().flatMap((p) => p.map((a, i) => [a, p[(i + 1) % p.length]]));
  const onRim = ([x, y]) => rim.some(([a, b]) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1e-12;
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < 2e-3;
  });
  const sides = v.toPolygons().flatMap((p) => p.map((a, i) => {
    const b = p[(i + 1) % p.length], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return { a, b, m, len: Math.hypot(b[0] - a[0], b[1] - a[1]), open: onRim(m) && onRim(a) && onRim(b) };
  })).filter((e) => e.len > 1e-6);
  const walls = sides.filter((e) => !e.open), every = Math.ceil(walls.length / 200);
  let seen = 0, all = 0;
  for (let i = 0; i < walls.length; i += every) {
    const { a, b, m, len } = walls[i], d = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    let best = Infinity, wall = false;
    for (const e of sides) {
      const ex = e.b[0] - e.a[0], ey = e.b[1] - e.a[1], det = ex * d[1] - ey * d[0];
      if (e === walls[i] || Math.abs(det) < 1e-12) continue;
      const qx = e.a[0] - m[0], qy = e.a[1] - m[1];
      const t = (ex * qy - ey * qx) / det, u = (d[0] * qy - d[1] * qx) / det;
      if (t > 1e-6 && t < best && u >= 0 && u <= 1) { best = t; wall = !e.open; }
    }
    all += len;
    if (wall) seen += len;
  }
  return all ? seen / all : 0;
}

/**
 * The line the skirt follows -- the edge of `ref`, what the cross-sections either side of
 * the cut share -- and the space beside it the skirt may use: { ref, allow, all }, `all` a
 * square round everything; `inner` says an outside skirt leaves walls in the middle bare. Or { none } (splitSolid).
 */
function lineOf(CrossSection, own, round, low, up, joined, { out, side, clearance }) {
  const empty = () => { const q = own(CrossSection.square([1, 1])); return own(q.subtract(q)); };
  const some = (list) => (list.length ? own(CrossSection.union(list)) : empty());
  const pieces = (cs) => (cs.isEmpty() ? [] : cs.decompose().map(own));
  const ref = some(pieces(own(up.intersect(low))).filter((c) => c.area() > 0.1));
  if (ref.isEmpty()) return { ref };
  const b = own(low.add(ref)).bounds(), m = 10 + out;
  const all = own(own(CrossSection.square([b.max[0] - b.min[0] + 2 * m, b.max[1] - b.min[1] + 2 * m])).translate([b.min[0] - m, b.min[1] - m]));
  const bores = [], troughs = [], between = [], tight = [], hull = own(ref.hull()), walls = pieces(ref);
  const roomy = (c) => !round(c, -out - SPLIT.thick / 2).isEmpty();   // not all but closed by it
  const inHull = own(hull.subtract(round(round(ref, 1e-3), -1e-3)));
  const outer = own(all.subtract(hull));
  for (const v of pieces(inHull)) {
    if (v.area() < 0.05) continue;
    // a bore is a void that doesn't reach the hull's edge
    const open = !own(round(v, 5e-3).intersect(outer)).isEmpty();
    if (!open) { (roomy(v) ? bores : tight).push(v); continue; }
    if (!roomy(v) || facing(v, hull) <= 0.1) continue;
    troughs.push(v);
    // between walls that are one thing above the cut and below it, it is the inside of
    // something cut lengthwise; otherwise they are as much the part's outside
    const near = round(v, 5e-3), by = walls.filter((w) => !own(w.intersect(near)).isEmpty());
    if (by.length > 1 && joined(by)) between.push(v);
  }
  // (grown a hair, then held off the part: else a film is left along its wall)
  const air = own(all.subtract(ref)), snug = (list) => own(round(some(list), 0.01).intersect(air));
  const hollow = snug([...bores, ...troughs]), shut = snug(tight);
  if (side === 'inside' && hollow.isEmpty()) return { none: tight.length ? 'narrow' : 'solid' };
  const allow = side === 'inside' ? hollow
    : own(side === 'both' ? air.subtract(shut) : own(air.subtract(snug([...bores, ...between]))).subtract(shut));
  if (side !== 'outside') return { ref, allow, all, inner: false };
  // What stands in a closed space without being one thing with the wall round it, both above
  // the cut and below, is a piece of its own there, and its outside is the part's too.
  const shutIn = [...bores, ...between], wide = (w) => { const b = w.bounds(); return (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]); };
  const rings = [], done = new Set();
  for (const v of bores) {
    if (v.numContour() < 2) continue;
    const near = round(v, 5e-3), by = walls.filter((w) => !own(w.intersect(near)).isEmpty()).sort((a, b) => wide(b) - wide(a));
    for (const w of by.slice(1)) {
      if (joined([by[0], w])) continue;
      // held off the walls beside it, or the skirt would glue the two together
      const ring = own(round(w, out + 0.02).intersect(snug([v])));
      rings.push(own(ring.subtract(round(some(by.filter((x) => x !== w)), clearance))));
      done.add(w);
    }
  }
  // walls it still passes by: those between one closed space and another, or standing in one
  const inner = walls.some((w) => {
    if (done.has(w)) return false;
    const near = round(w, 5e-3), on = shutIn.filter((v) => !own(v.intersect(near)).isEmpty());
    return on.length > 1 || on.some((v) => v.numContour() > 1 && !own(round(v, 5e-3).hull().subtract(own(w.hull()))).isEmpty());
  });
  return { ref, allow: rings.length ? own(own(allow.add(some(rings))).subtract(shut)) : allow, all, inner };
}

/** What the part is in on either side of the cut, each piece with its outline there:
 *  { up, low }, lists of { m, cs }. Films a cut flush with a face leaves don't count. */
function sidesOf(own, part, lower, at, gap) {
  const z = at + Math.max(gap, SPLIT.film) + 1e-3;
  const list = (m, z) => m.decompose().map(own).map((m) => ({ m, cs: own(m.slice(z)) })).filter((p) => p.cs.area() > 0.1);
  return { up: list(own(part.trimByPlane([0, 0, 1], at)), z), low: list(lower, at - 1e-3) };
}

/** The closed surfaces `m` is made of, { m, v }, `v` its volume: below 0 for a space closed
 *  off inside, which is inside out. (Manifold.compose would lose those: join the soups.) */
const shellsOf = (own, m) => m.decompose().map(own).map((m) => ({ m, v: m.volume() }));

/** `shells` (shellsOf) as separate pieces, the biggest first, each a list: a closed-off space
 *  goes with the piece it is in, and crumbs with the biggest. */
function looseOf(own, shells) {
  const big = (s) => s.v > SPLIT.crumb ** 3;
  const pieces = shells.filter(big).sort((a, b) => b.v - a.v).map((s) => [s]);
  if (pieces.length < 2) return [shells];
  for (const s of shells) {
    if (big(s)) continue;
    let home = pieces[0];
    if (s.v < 0) {
      const [x, y, z] = s.m.getMesh().vertProperties;
      home = pieces.filter(([p]) => nearness(own(p.m.slice(z)), [x, y])[0] === 0).pop() ?? home;
    }
    home.push(s);
  }
  return pieces;
}

/** Triangle soups as one. */
function join(soups) {
  if (soups.length === 1) return soups[0];
  const all = new Float32Array(soups.reduce((n, p) => n + p.length, 0));
  let n = 0;
  for (const p of soups) { all.set(p, n); n += p.length; }
  return all;
}

/** How near [x, y] is to outline `cs`, for picking between them: on its wall first, then
 *  in a hollow of it (the smallest), then by distance. */
function nearness(cs, [x, y]) {
  let far = Infinity, within = 0, room = Infinity;
  for (const p of cs.toPolygons()) {
    let odd = false, twice = 0;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, ay] = p[j], [bx, by] = p[i], dx = bx - ax, dy = by - ay;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1e-12)));
      far = Math.min(far, Math.hypot(x - ax - t * dx, y - ay - t * dy));
      if ((ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * dx) odd = !odd;
      twice += ax * by - bx * ay;
    }
    if (!odd) continue;
    within += Math.sign(twice);              // holes run the other way round
    if (twice > 0) room = Math.min(room, twice / 2);
  }
  return within > 0 || far < 0.3 ? [0, far] : room < Infinity ? [1, room] : [2, far];
}

/**
 * `h`, the halves of a whole cut, as the halves of one that takes off only the piece at
 * `spot`. Where that is on one piece above the cut and one below, the smaller is it.
 */
function onePiece({ CrossSection }, own, h, at, from, spot, height) {
  const { part, sides } = h;
  const nearest = (list) => list.map((p) => [p, nearness(p.cs, spot)]).sort(([, a], [, b]) => a[0] - b[0] || a[1] - b[1])[0]?.[0];
  // from the side with more pieces: the other's is what that one stands on
  const [many, few] = sides.up.length >= sides.low.length ? [sides.up, sides.low] : [sides.low, sides.up];
  const a = nearest(many), b = few.find((p) => !own(p.cs.intersect(a.cs)).isEmpty());
  if (!b) return { ...h, miss: true };
  const cut = a.m.volume() <= b.m.volume() ? a : b, above = sides.up.includes(cut);
  const others = (above ? sides.up : sides.low).filter((p) => p !== cut);
  const box = part.boundingBox(), shade = own(cut.m.project());
  // out of the rest goes a column round it, a hair wider so no film is left along its wall;
  // where something else is in the way, the piece itself
  const [lo, hi] = above ? [at, box.max[2] + 1] : [box.min[2] - 1, from];
  let column = own(own(own(shade.offset(0.02, 'Miter')).extrude(hi - lo)).translate([0, 0, lo]));
  if (others.some((p) => own(p.m.intersect(column)).volume() > 1e-6)) {
    column = cut.m;
    if (!above && from > at) column = own(column.add(own(own(shade.extrude(from - at + 0.01)).translate([0, 0, at - 0.01]))));
  }
  const rest = own(part.subtract(column));
  const lower = above ? rest : cut.m, upper = above ? own(cut.m.trimByPlane([0, 0, 1], from)) : rest;
  if (lower.isEmpty() || upper.isEmpty()) return { ...h, miss: true };
  const b2 = cut.cs.bounds(), tall = (m) => { const b = m.boundingBox(); return b.max[2] - b.min[2]; };
  const out = { ...h, lower, upper, cutOff: above ? 'upper' : 'lower', area: [...b2.min, ...b2.max], tall: [Math.max(tall(lower), at + height - lower.boundingBox().min[2]), tall(upper)] };
  if (above) out.ups = cut.cs;
  else {
    out.lows = cut.cs;
    const near = others.map((p) => own(own(p.m.trimByPlane([0, 0, 1], at - 10)).project()));
    out.beside = near.length ? own(CrossSection.union(near)) : null;
  }
  return out;
}

/** The area `masks` (splitSolid) leave the skirt out of, or null; `area` is where they start. A strip covers what stands
 *  beside its stretch of wall, `out` mm off it. */
function maskOf(CrossSection, own, masks, out, area) {
  for (const m of masks) {
    const shapes = m.dots
      ? m.dots.map((p) => own(own(CrossSection.circle(p[2], SPLIT.round)).translate([p[0], p[1]])))
      : m.strips.map(([ax, ay, bx, by, nx, ny]) => {
        const i = -0.3, o = out + 0.5;
        const p = [[ax + nx * i, ay + ny * i], [bx + nx * i, by + ny * i], [bx + nx * o, by + ny * o], [ax + nx * o, ay + ny * o]];
        return own(new CrossSection([p], 'NonZero'));
      });
    if (!shapes.length || (!area && !m.out)) continue;
    const add = own(CrossSection.union(shapes));
    area = !area ? add : own(m.out ? area.add(add) : area.subtract(add));
  }
  return area && !area.isEmpty() ? area : null;
}

/** Everything about the skirt along the cut that doesn't depend on the masks, for `masked`
 *  to finish. `full` is null when none of it can stand. */
function seamOf({ Manifold, CrossSection }, own, { part, lower, upper, sides, ups, lows, beside }, at, { gap, height, clearance, thick, side }) {
  const out = clearance + thick, top = at + height;
  const round = (cs, d) => own(cs.offset(d, 'Round', 2, SPLIT.round));
  // just off the cut: a face lying exactly in it has no one outline there
  const up = ups ?? own(part.slice(at + Math.max(gap, SPLIT.film) + 1e-3)), low = lows ?? own(part.slice(at - 1e-3));
  const joined = (walls) => [sides.up, sides.low].every((side) => side.some((p) => walls.every((w) => !own(w.intersect(p.cs)).isEmpty())));
  const line0 = lineOf(CrossSection, own, round, low, up, joined, { out, side, clearance });
  const { ref, all, inner, none } = line0;
  if (none || ref.isEmpty()) return { full: null, none };
  // one piece with the skirt on it has the rest of the part beside it, under the cut as well
  const allow = beside ? own(line0.allow.subtract(round(beside, clearance))) : line0.allow;
  // everything of the upper half the skirt stands beside, seen from above: it has to drop in
  const over = own(own(upper.trimByPlane([0, 0, -1], -top)).project());

  // Below the cut: the skirt's profile swept round the outline, one convex piece to an
  // edge (its ends round, so they meet at the corners), all joined.
  let line = own(ref.simplify(SPLIT.tol));
  for (let tol = SPLIT.tol * 2; line.numVert() > SPLIT.maxEdges && tol < 0.1; tol *= 2) line = own(ref.simplify(tol));
  const slope = out / Math.tan((SPLIT.lean * Math.PI) / 180), pieces = [];
  for (const p of line.toPolygons()) {
    // round each corner: points that both its edges' pieces share, their square-off points
    // among them, so the pieces meet exactly
    const posts = p.map(([x, y], i) => {
      const turns = [p[(i + p.length - 1) % p.length], p[(i + 1) % p.length]]
        .flatMap(([u, v]) => { const a = Math.atan2(v - y, u - x); return [a + Math.PI / 2, a - Math.PI / 2]; });
      const step = (2 * Math.PI) / SPLIT.round;
      const near = (a, c) => Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c)));
      const angles = turns.filter((a, k) => turns.findIndex((c) => near(a, c) < step / 8) === k);
      for (let k = 0; k < SPLIT.round; k++) if (angles.every((c) => near(k * step, c) >= step / 2)) angles.push(k * step);
      const ring = angles.map((a) => [x + out * Math.cos(a), y + out * Math.sin(a)]);
      return [[x, y, at - SPLIT.root - slope], ...ring.map((q) => [...q, at - SPLIT.root]), ...ring.map((q) => [...q, at])];
    });
    for (let i = 0; i < p.length; i++) pieces.push(own(Manifold.hull([...posts[i], ...posts[(i + 1) % p.length]])));
  }
  let under = own(Manifold.union(pieces));

  // Above it: what is left of that same outline once the upper half and its clearance are
  // taken out, a hair inside it: flush, the two faces rounded past each other in slivers
  // that read as overhangs. Thin bits go too: what doesn't survive losing half the least
  // wall all round.
  const reach = round(own(under.slice(at - 1e-3)), -0.002);
  const whole = own(own(reach.intersect(allow)).subtract(round(ref, clearance)));
  const full = sound(own, own(whole.subtract(round(over, clearance))));
  if (full.isEmpty()) return { full: null };
  const kept = Math.min(1, full.area() / Math.max(1e-9, whole.area()));
  // never below the bottom of the part
  under = own(under.trimByPlane([0, 0, 1], lower.boundingBox().min[2]));
  return { full, kept, inner, under, allow, open: own(all.subtract(low)), deep: SPLIT.root + slope + 1 };
}

/** `cs` without its thin bits: what doesn't survive losing half the least wall all round. */
function sound(own, cs) {
  const round = (c, d) => own(c.offset(d, 'Round', 2, SPLIT.round));
  return own(round(round(cs, -SPLIT.least / 2), SPLIT.least / 2 + 0.01).intersect(cs));
}

/** The skirt of `seam` (seamOf), its taper included, less what `masks` leave out: { solid,
 *  kept, none, gone }, `solid` null when none of it can stand. */
function masked(CrossSection, own, seam, at, { height, clearance, thick, masks, bare, preview }) {
  const { full, kept, allow, open, deep } = seam;
  if (!full) return { solid: null, kept: 0, none: seam.none };
  const out = clearance + thick;
  const raise = (cs) => own(own(cs.extrude(height + 0.05)).translate([0, 0, at - 0.05]));
  let mask = maskOf(CrossSection, own, masks, out, bare ? own(full.offset(out, 'Miter')) : null), ring = full, gone = null;
  if (mask) {
    ring = sound(own, own(full.subtract(mask)));
    // a crumb left between two masked areas goes with them
    const crumbs = ring.isEmpty() ? [] : ring.decompose().map(own).filter((c) => c.area() < thick * SPLIT.crumb);
    if (crumbs.length) {
      mask = own(mask.add(own(own(CrossSection.union(crumbs)).offset(out, 'Round', 2, SPLIT.round))));
      ring = own(ring.subtract(mask));
    }
    const lost = sound(own, own(full.intersect(mask)));
    if (!lost.isEmpty()) gone = raise(lost);
  }
  if (ring.isEmpty()) return { solid: null, kept, none: 'masked', gone };
  // points microns apart on a round bore left hairline faces that read as overhangs;
  // less than the hair above, so it stays over the taper
  const stand = raise(own(ring.simplify(0.0015)));

  // the sweep reaches both ways off the line: into the part is fine, through a thin wall
  // into the space behind it that wasn't asked for is not
  let under = seam.under;
  // without the strips microns wide that rounding leaves along the walls: each cut a slit
  const other = own(open.subtract(mask ? own(allow.subtract(mask)) : allow));
  const rest = own(own(other.offset(-SPLIT.film, 'Miter')).offset(SPLIT.film, 'Miter'));
  if (!rest.isEmpty()) {
    under = own(under.subtract(own(own(rest.extrude(deep + 1)).translate([0, 0, at - deep]))));
  }
  // to look at, only what stands out: the half of the sweep inside the part would show where
  // there is no skirt
  if (preview) {
    const out = own(open.offset(-0.01, 'Miter'));
    under = own(under.intersect(own(own(out.extrude(deep + 1)).translate([0, 0, at - deep]))));
  }
  return { solid: own(under.add(stand)), kept, gone };
}

/** A Manifold as a triangle soup, `seam` [from, to] the heights to comb out (combOut). */
function soup(m, seam) {
  if (!m) return null;
  const { vertProperties: v, triVerts, numProp: n } = m.getMesh();
  const t = seam ? combOut(v, triVerts, n, seam) : triVerts, p = new Float32Array(t.length * 3);
  for (let i = 0; i < t.length; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = v[t[i] * n + k];
  return p;
}

/** Joining leaves needles: triangles microns wide lying in a flat face, so thin that
 *  rounding alone can turn one over, and it reads as an overhang. Between the heights
 *  `seam`, one with a short side has it closed up; any other is dealt with its neighbour
 *  across the long side, the two drawn the other way about; a point in the way of either is
 *  taken out. Nothing moves further than a
 *  needle is wide, and it stays closed. Returns the triangles to use. */
function combOut(v, tris, n, [from, to]) {
  const t = Array.from(tris), narrow = SPLIT.needle;
  const at = (i) => [v[i * n], v[i * n + 1], v[i * n + 2]];
  const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const far = (a, b) => Math.hypot(...less(at(a), at(b)));
  const normal = ([a, b, c]) => {
    const p = less(at(b), at(a)), q = less(at(c), at(a));
    return [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  };
  const width = (f) => Math.hypot(...normal(f)) / (Math.max(far(f[0], f[1]), far(f[1], f[2]), far(f[2], f[0])) || 1);
  const face = (f) => [t[f], t[f + 1], t[f + 2]];
  const needle = (f) => t[f] >= 0 && [0, 1, 2].every((k) => { const z = v[t[f + k] * n + 2]; return z > from && z < to; })
    && width(face(f)) < narrow;
  const todo = [];
  for (let f = 0; f < t.length; f += 3) if (needle(f)) todo.push(f);
  if (!todo.length) return tris;
  const round = new Map();          // a point -> the triangles on it
  t.forEach((i, k) => { if (!round.has(i)) round.set(i, new Set()); round.get(i).add(k - (k % 3)); });
  const beside = (i) => new Set([...round.get(i)].flatMap(face).filter((j) => j !== i));
  // would `now` in place of `was` turn a sound triangle over, or leave it hanging?
  const turns = (was, now) => {
    if (width(was) < narrow) return false;
    const a = normal(was), b = normal(now);
    const hangs = (c) => c[2] < -0.7 * Math.hypot(...c);
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] <= 0 || (hangs(b) && !hangs(a));
  };
  const close = (a, b) => {         // a onto b
    const near = beside(b);
    if ([...beside(a)].filter((i) => near.has(i)).length !== 2) return false;
    const moved = [...round.get(a)].filter((f) => !face(f).includes(b));
    if (moved.some((f) => turns(face(f), face(f).map((i) => (i === a ? b : i))))) return false;
    for (const f of round.get(a)) {
      if (face(f).includes(b)) {
        for (const i of face(f)) if (i !== a) round.get(i).delete(f);
        t[f] = t[f + 1] = t[f + 2] = -1;
      } else {
        for (let k = 0; k < 3; k++) if (t[f + k] === a) t[f + k] = b;
        round.get(b).add(f);
      }
    }
    round.delete(a);
    return true;
  };
  const lift = (c) => {             // c out of the middle of its three triangles, where it lies flat in them
    const on = [...round.get(c)], all = [...beside(c)];
    if (on.length !== 3 || all.length !== 3) return false;
    const k = face(on[0]).indexOf(c), a = t[on[0] + ((k + 1) % 3)], b = t[on[0] + ((k + 2) % 3)];
    const one = [a, b, all.find((i) => i !== a && i !== b)], up = normal(one), off = less(at(c), at(a));
    if ([...round.get(a)].some((f) => !on.includes(f) && one.every((i) => face(f).includes(i)))) return false;
    if (Math.abs(off[0] * up[0] + off[1] * up[1] + off[2] * up[2]) > narrow * Math.hypot(...up)) return false;
    if (on.some((f) => turns(face(f), one))) return false;
    for (const f of on) {
      for (const i of face(f)) round.get(i).delete(f);
      t[f] = t[f + 1] = t[f + 2] = -1;
    }
    round.delete(c);
    one.forEach((i, j) => { t[on[0] + j] = i; round.get(i).add(on[0]); });
    todo.push(on[0]);
    return true;
  };
  const deal = (f, a, b, c) => {    // a-b its long side
    const g = [...round.get(a)].find((h) => h !== f && round.get(b).has(h));
    if (g == null) return false;
    const d = face(g).find((i) => i !== a && i !== b), one = [a, d, c], two = [d, b, c];
    if (beside(c).has(d) || Math.min(width(one), width(two)) <= width(face(f)) || turns(face(g), one) || turns(face(g), two)) return false;
    one.forEach((i, k) => { t[f + k] = i; });
    two.forEach((i, k) => { t[g + k] = i; });
    round.get(b).delete(f);
    round.get(d).add(f);
    round.get(a).delete(g);
    round.get(c).add(g);
    todo.push(g);          // it may be a needle now
    return true;
  };
  for (let pass = 0, some = true; some && pass < 8; pass++) {
    some = false;
    for (const f of new Set(todo)) {
      if (!needle(f)) continue;
      const p = face(f), side = [0, 1, 2].map((k) => far(p[k], p[(k + 1) % 3]));
      const s = side.indexOf(Math.min(...side)), l = side.indexOf(Math.max(...side));
      const [a, b] = [p[s], p[(s + 1) % 3]];
      if ((side[s] < narrow && (close(a, b) || close(b, a)))
        || p.some(lift) || deal(f, p[l], p[(l + 1) % 3], p[(l + 2) % 3])) some = true;
    }
  }
  return t.filter((i) => i >= 0);
}
