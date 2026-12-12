/**
 * GUSSETS -- a breakaway fin that stands off a SIDE of the part instead of the plate.
 *
 * Every other support here hangs straight down from its contact line to whatever is
 * under it: the plate, or a lower piece of the part. Under an upside-down L that is
 * the plate, so the overhang gets a tall wall from the bed even though the L's own
 * upright is right there. A gusset uses the upright: a triangle in the vertical plane
 * square off the side, its inner edge tined to the side at the breakaway gap, its top
 * edge the usual tip under the overhang, and its underside climbing out from the side
 * at GUSSET.angle -- steep enough to print without support of its own, so nothing
 * under it ever reaches the plate.
 *
 *            overhang
 *   ██████████████████████
 *   ██      ▔▔▔▔▔▔▔▔▔▔▔▔ ← tip, PROP.gap under the overhang (tines when Tines is on)
 *   ██≡    ▕          ╱
 *   ██≡    ▕        ╱    ← underside at GUSSET.angle from level
 *   ██≡    ▕      ╱
 *   ██≡    ▕    ╱
 *   ██ ↑   ▕  ╱
 *   ██ tines into the side, one layer tall, at the gap
 *   ██
 *
 * Built from the same pieces as the rest: the body is prop/sweep.js's `sweepBetween`
 * run OUT from the side (its floor line is the sloped underside, so its stations, tip,
 * gap and holes are a part-attached wall's), the top tines are prop/tines.js's comb,
 * and the side tines are sway.js's (kissEnds, one layer, SWAY's widths).
 *
 * Placement is by hand only (Draw > Gusset): a click on the side, then a click on the
 * overhang it should reach. The fin runs square off the side (the clicked face's
 * normal, which the placed gusset keeps); the second click only sets how far it reaches.
 *
 * A SIDE THAT ISN'T STRAIGHT (tracedGusset): a hub that flares out into a disc, a side
 * that leans in under the overhang, a side clicked on its curve. Where the straight fin
 * above won't stand, the fin's inner edge traces the side instead: the side's outline
 * in the fin's plane is found height by height, the stations start at its innermost
 * point, and each column runs from its floor -- the 50° underside, or the side itself
 * where it leans in under the column (standing on it, a foot gap off) -- up to the
 * overhang, the tops off a steep stretch kept clear square to it (steepClear). A part
 * hanging down into the fin's way -- a stem under the arm, a boss, a rib -- is stepped
 * round the same way: the tops beside and under it come down under its bottom, a NOTCH
 * with the gap all round, and the fin reaches on past it to the overhang beyond.
 *
 *            overhang              overhang
 *   ██████████████████       ████████████████████
 *   ██████▙▃▁ ▔▔▔▔▔▔▔╱         ▜██▙ ▔▔▔▔▔▔▔▔▔▔╱
 *   ██▏   ▀█▙ ▏    ╱             ▜█▙ ▏      ╱
 *   ██▏≡    ▏ ▏  ╱      a flare    ▜█▙▁▁▁ ╱     a side leaning in: the columns
 *   ██▏≡    ▏  ╱                     ▜█████     over it stand on it
 */
import { insidePart, nearestPart, solidClearance } from './inside.js';
import { kissEnds } from './kiss.js';
import { PROP, PART_BAND, emitTines, tineStepFor, crestOn, crestPart, contourTop, lowerSag, settleTop } from './prop.js';
import { clearBetween, trimmedEnds } from './prop/attached.js';
import { welds } from './prop/clearance.js';
import { surfaceHitsAt } from './prop/surface.js';
import { sweepBetween } from './prop/sweep.js';
import { loftExtrude } from './solids.js';
import { SWAY } from './sway.js';

export const GUSSET = {
  angle: 50,          // deg from level, the underside's climb: steeper than the 45 a printer holds
  minAngle: 45,       // ...and a setting may not go flatter than this
  minReach: 1,        // mm out from the side: shorter than this is a tine, not a fin (a 2 mm lip takes one, to keep it from drooping)
  maxReach: 40,       // mm: past this a gusset is a sail -- stand a wall on the plate
  endDepth: 2,        // mm: the fin's outer end stands this tall under the overhang, not a knife edge
  wallProbe: 0.5,     // mm into the side: where "is the side solid here?" is asked
  wallShare: 0.8,     // ...and how much of the fin's inner edge must have side behind it
  tineSpacing: 2,     // mm between side tines up the inner edge
  maxUpright: 30,     // deg: the clicked face may lean no further than this from upright
  steepStep: 0.1,     // mm: a station's top comes down this much at a time off a steep side...
  steepDrop: 6,       // mm: ...and no further (past that the fin is refused, as before)
  steepTineDeg: 20,   // deg off level: an overhang climbing steeper than this over the traced fin is tined into
  notchStep: 2,       // mm: a top dropping this much between stations, at an upright face, is a notch's wall
  maxLean: 70,        // deg: a side curving or leaning this far from upright takes a traced gusset
  traceWin: 2,        // mm: the side is followed a half mm of height at a time, this far in or out
  traceDown: 30,      // mm: ...at most this far up or down from the click
};

/** The side's outward normal in part coordinates: `side` is a face index (the click),
 *  or the normal itself, as a placed gusset keeps it -- a reopened session finds faces
 *  by nearest point, and a point on the side's top edge is as near the arm's underside. */
export function sideNormal(topo, side) {
  if (typeof side !== 'number') return side;
  const i = side * 3, n = topo.nrm;
  return [n[i], n[i + 1], n[i + 2]];
}

/** The side's outward normal (`side`: as `sideNormal`), turned to the pose and levelled:
 *  the way the fin runs. Null when it isn't a side (a floor, a roof, or leaning past
 *  GUSSET.maxUpright). */
export function gussetDir(topo, rot, side, maxDeg = GUSSET.maxUpright) {
  const n = sideNormal(topo, side);
  const x = rot[0] * n[0] + rot[3] * n[1] + rot[6] * n[2];
  const y = rot[1] * n[0] + rot[4] * n[1] + rot[7] * n[2];
  const z = rot[2] * n[0] + rot[5] * n[1] + rot[8] * n[2];
  const h = Math.hypot(x, y);
  if (h < 1e-6 || Math.abs(z) > Math.sin((maxDeg * Math.PI) / 180)) return null;
  return [x / h, y / h];
}

/** May a gusset start on face `side` at all: an upright side, or one curving or leaning
 *  as far as GUSSET.maxLean (the traced gusset's)? Draw's first click asks this. */
export const gussetSide = (topo, rot, side) => gussetDir(topo, rot, side, GUSSET.maxLean);

/** The underside the fin holds up at (x, y): the lowest down-facing surface above
 *  `zMin`. Null when there is none (open sky over that station). */
export function undersideAt(tris, x, y, zMin) {
  let best = null;
  for (const [z, nz] of surfaceHitsAt(tris, x, y)) {
    if (nz < 0 && z > zMin && (best === null || z < best)) best = z;
  }
  return best;
}

/**
 * The gusset off the side at `w` (print space, a point on the side `side`: its face
 * index or its normal, as `sideNormal`) out to the overhang at `o`. `tris`: the part in print space; `opts`: { topo, rot, offset,
 * angle?, tines?, tineDensity?, layerHeight?, supports? } (topo, rot and offset are required:
 * the side and the clearance are checked against the solid). `supports`: the other
 * supports standing, as fins/fill.js's boxGrid, for the gusset to keep PROP.sideClear off.
 *
 * Returns { ok: true, tris, reach, height, tines, sideTines, top, floors } or
 * { ok: false, reason, why, params }: `reason` in English, `why` the same with its
 * numbers as {placeholders} and `params` those numbers, for the UI to translate.
 */
export function gussetAt(w, o, side, tris, opts) {
  const { topo, rot, offset } = opts;
  // The straight fin first, off an upright side: exactly the gusset it always was.
  // Where it won't stand -- or the side curves or leans past upright -- the traced one.
  const upright = gussetDir(topo, rot, side);
  const straight = upright ? straightGusset(w, o, upright, tris, opts) : null;
  if (straight?.ok) return straight;
  const lean = gussetDir(topo, rot, side, GUSSET.maxLean);
  if (!lean) return straight ?? { ok: false, reason: 'start a gusset on a side of the part — an upright face under the overhang' };
  const traced = tracedGusset(w, o, lean, tris, opts);
  return traced.ok ? traced : straight ?? traced;
}

/** The straight fin off an upright side at `w`, running `dir`: gussetAt's first try. */
function straightGusset(w, o, dir, tris, opts) {
  const { topo, rot, offset } = opts;
  const [nx, ny] = dir;
  const reach = (o[0] - w[0]) * nx + (o[1] - w[1]) * ny;
  if (reach < GUSSET.minReach) {
    return refused('gusset too short — reaches {reach}mm out from the side, needs {min}mm',
                   { reach: Math.max(0, reach).toFixed(1), min: GUSSET.minReach });
  }
  if (reach > GUSSET.maxReach) {
    return refused('gusset too long — {reach}mm out from the side, at most {max}mm; stand a wall on the plate instead',
                   { reach: reach.toFixed(0), max: GUSSET.maxReach });
  }
  const angle = Math.max(GUSSET.minAngle, Number.isFinite(opts.angle) ? opts.angle : GUSSET.angle);
  const slope = Math.tan((angle * Math.PI) / 180);
  const layerH = opts.layerHeight ?? PROP.tineH;

  // Stations out from the side: the first at sideClear (the inner end stands off the
  // side as a flank must -- `welds` fails one closer than 0.205 -- and the tines bridge
  // it), then every stationStep to the clicked reach.
  const u0 = PROP.sideClear;
  let u1 = reach;
  const n = Math.max(PROP.minStations, Math.ceil((u1 - u0) / PROP.stationStep) + 1);
  const at = (u) => [w[0] + nx * u, w[1] + ny * u];
  let top = [];
  for (let k = 0; k < n; k++) {
    const u = u0 + ((u1 - u0) * k) / (n - 1);
    const [x, y] = at(u);
    const z = undersideAt(tris, x, y, w[2]);
    if (z === null) return { ok: false, reason: 'nothing overhangs there — the gusset has to run out under the overhang' };
    top.push([x, y, z]);
  }
  settled(top, tris);

  // The underside: up from the inner end at `slope` to GUSSET.endDepth under the outer
  // tip. A station whose underside would sink under the plate stands on it instead
  // (sweepBetween's floor of 0): a fin that long off a side that low is half a wall.
  const zEnd = top[n - 1][2] - PROP.gap - Math.max(GUSSET.endDepth, PROP.minHeight + PROP.footGap + 0.1);
  let floors = top.map((p, k) => {
    const u = u0 + ((u1 - u0) * k) / (n - 1);
    const z = zEnd - (u1 - u) * slope;
    return [p[0], p[1], z < 0.5 ? 0 : z];
  });

  // The body keeps clear of the part the way a drawn part wall does (draw.js): its ends
  // trimmed while clearBetween refuses them (trimmedEnds), then every station kept
  // checked. The outer end may come in -- a lip hanging off the overhang shortens the
  // reach -- but the inner end is what the side tines hold, so it may not move.
  const keep = trimmedEnds(top, floors, topo, rot, offset);
  if (!keep || keep[0] > 0) return intoPart();
  if (keep[1] < n) {
    top = top.slice(0, keep[1]);
    floors = floors.slice(0, keep[1]);
    u1 = u0 + ((u1 - u0) * (keep[1] - 1)) / (n - 1);
    if (u1 < GUSSET.minReach) return intoPart();
  }
  for (let k = 1; k < top.length - 1; k++) {
    if (!clearBetween(top, floors, k, topo, rot, offset)) return intoPart();
  }

  // The side has to be there behind the inner edge, all the way down it: an L whose
  // upright stops short (or a click past the side's end) leaves the fin hanging.
  const zLo = floors[0][2] + PROP.footGap, zHi = top[0][2] - PROP.gap;
  if (!sideHolds(topo, rot, offset, at(-GUSSET.wallProbe), zLo, zHi, layerH)) {
    return refused('the side doesn’t run far enough down for a gusset this long at {angle}° — reach less far, or start it lower on the side',
                   { angle });
  }

  if (crestOn()) crestPart(tris, layerH);
  // ...and then the swept body is MEASURED against the whole part, as Auto's walls are
  // (prop.js): the stations above are a mm apart, and a rib thinner than that between
  // two of them is seen only by the solid's own triangles (solidClearance).
  const out = sweptClear(top, floors, topo, rot, offset);
  if (!out) return intoPart();
  if (out.thin) return { ok: false, reason: 'too little room under the overhang there for a gusset' };
  let height = 0;
  for (let k = 0; k < top.length; k++) height = Math.max(height, top[k][2] - PROP.gap - floors[k][2]);

  const sideTines = sideTinesAt(topo, rot, offset, at(u0), dir, u0, zLo, zHi, layerH, out);
  // Top tines: the comb every drawn wall gets along its contact line, when Tines is
  // on. Horizontal tines bite sideways, so a sloped underside takes them and a flat
  // one doesn't (FIN-SPEC, why the tines must be horizontal).
  const tines = opts.tines
    ? emitTines(top, tris, topo, rot, offset, out, tineStepFor(opts.tineDensity ?? 1), undefined, layerH)
    : 0;
  // Last, the other supports: one standing within sideClear -- an Auto wall under the
  // same arm, a brace on the same side, a wall or gusset placed before -- would fuse
  // with this one into a piece that doesn't break away (the list drawn walls' ribs keep
  // clear of, ui/walls.js).
  if (opts.supports?.hits(out, PROP.sideClear)) {
    return { ok: false, reason: 'the gusset would fuse with a support already standing there — place it clear of that support' };
  }

  return { ok: true, tris: out, reach: u1, height, angle, tines, sideTines, top, floors: floors.map((f) => f[2]) };
}

/**
 * The traced gusset (see the top of this file): the fin off a side that curves or leans,
 * from the click `w` on it along `dir` (its levelled normal) out to `o`. Same options and
 * result as gussetAt; `traced: true` on a fin that stands.
 */
export function tracedGusset(w, o, dir, tris, opts) {
  const { topo, rot, offset } = opts;
  const [nx, ny] = dir;
  const at = (u) => [w[0] + nx * u, w[1] + ny * u];
  const reach = (o[0] - w[0]) * nx + (o[1] - w[1]) * ny;
  if (reach < GUSSET.minReach) {
    return refused('gusset too short — reaches {reach}mm out from the side, needs {min}mm',
                   { reach: Math.max(0, reach).toFixed(1), min: GUSSET.minReach });
  }
  if (reach > GUSSET.maxReach) {
    return refused('gusset too long — {reach}mm out from the side, at most {max}mm; stand a wall on the plate instead',
                   { reach: reach.toFixed(0), max: GUSSET.maxReach });
  }
  const angle = Math.max(GUSSET.minAngle, Number.isFinite(opts.angle) ? opts.angle : GUSSET.angle);
  const slope = Math.tan((angle * Math.PI) / 180);
  const layerH = opts.layerHeight ?? PROP.tineH;
  const nothing = { ok: false, reason: 'nothing overhangs there — the gusset has to run out under the overhang' };

  // The tip, under the overhang the click reaches (the click may be on the overhang
  // itself, a flare's curve: just under it), and the 50° underside back from it.
  const tip = at(reach);
  const zTip = undersideAt(tris, tip[0], tip[1], w[2] - 0.5);
  if (zTip === null) return nothing;
  const zEnd = zTip - PROP.gap - Math.max(GUSSET.endDepth, PROP.minHeight + PROP.footGap + 0.1);
  const slopeFloor = (u) => zEnd - (reach - u) * slope;

  // The side's outline in the fin's plane, followed up and down from the click: at each
  // height the surface is looked for within GUSSET.traceWin of where it was a step
  // before, so a rib or a lip out along the fin is never taken for the side. Where the
  // side turns flat -- into the overhang, or under it -- the trace stops.
  const inside = (u, z) => insidePart(topo, rot, offset, ...at(u), z);
  const surfaceNear = (u0, z) => {
    let u = u0 + GUSSET.traceWin;
    if (inside(u, z)) return null;                  // moved out further than a step allows
    while (u > u0 - GUSSET.traceWin && !inside(u - 0.1, z)) u -= 0.1;
    if (u <= u0 - GUSSET.traceWin) return null;     // ...or in further
    let lo = u - 0.1, hi = u;                       // inside at lo, outside at hi
    for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (inside(m, z)) lo = m; else hi = m; }
    return hi;
  };
  const traced = new Map();                         // height (in half mm) -> the side's u
  const s0 = surfaceNear(0, w[2]);
  if (s0 === null) return { ok: false, reason: 'start a gusset on a side of the part — an upright face under the overhang' };
  traced.set(Math.round(w[2] * 2), s0);
  for (const step of [0.5, -0.5]) {
    let s = s0;
    for (let z = w[2] + step; z > 0.25 && z < zTip && Math.abs(z - w[2]) <= GUSSET.traceDown; z += step) {
      s = surfaceNear(s, z);
      if (s === null) break;
      traced.set(Math.round(z * 2), s);
    }
  }
  const outline = (z) => traced.get(Math.round(z * 2)) ?? null;
  // Only the heights the fin spans count -- from its floor where it meets the side up --
  // and the floor depends on where that is: found again from there, until it settles
  // (a hub's bottom chamfer tucked in far below the fin is not its side).
  const innermost = (zFrom) => {
    let u = Infinity;
    for (const [k, s] of traced) if (k / 2 >= zFrom && k / 2 < zTip - PROP.gap) u = Math.min(u, s);
    return u;
  };
  let uSide = innermost(Math.max(0.3, w[2] - GUSSET.traceDown));
  for (let i = 0; i < 3 && Number.isFinite(uSide); i++) {
    const next = innermost(Math.max(0.3, w[2] - GUSSET.traceDown, slopeFloor(uSide)));
    if (!Number.isFinite(next) || Math.abs(next - uSide) < 0.05) { uSide = Number.isFinite(next) ? next : uSide; break; }
    uSide = next;
  }
  if (!Number.isFinite(uSide)) return { ok: false, reason: 'start a gusset on a side of the part — an upright face under the overhang' };

  // A column at each station: from its floor -- the 50° underside, or the part right
  // under it plus the foot gap where that is higher (a side leaning in under the fin)
  // -- up to the lowest overhang above that floor.
  const u0 = uSide + PROP.sideClear;
  const n = Math.max(PROP.minStations, Math.ceil((reach - u0) / PROP.stationStep) + 1);
  const cols = [];
  for (let k = 0; k < n; k++) {
    const u = u0 + ((reach - u0) * k) / (n - 1);
    const [x, y] = at(u);
    const hits = surfaceHitsAt(tris, x, y);
    const fS = Math.max(0, slopeFloor(u));
    let z = null;
    for (const [hz, nz] of hits) if (nz < 0 && hz > fS + 1e-6 && (z === null || hz < z)) z = hz;
    if (z === null) { cols.push(null); continue; }
    let under = -Infinity;
    for (const [hz, nz] of hits) if (nz > 0 && hz < z && hz > under) under = hz;
    const onPart = under + PROP.footGap > fS;
    cols.push({ u, top: [x, y, z], floor: [x, y, onPart ? under + PROP.footGap : (fS < 0.5 ? 0 : fS)], onPart });
  }
  // The fin is the run of columns in from the tip, as far as they have room.
  let first = n;
  while (first > 0 && cols[first - 1] && cols[first - 1].top[2] - PROP.gap - cols[first - 1].floor[2] >= PROP.minHeight) first--;
  if (first > n - PROP.minStations || !cols[n - 1]) return first >= n ? nothing : intoPart();
  let run = cols.slice(first);
  let top = settled(run.map((c) => [...c.top]), tris);
  let floors = run.map((c) => [...c.floor]);
  const room = () => top.map((q, k) => q[2] - PROP.gap - floors[k][2] - PROP.minHeight);
  // A side that curves out into the overhang (a hub flaring into a disc) is the side
  // going on, not a roof: its steep stretch hangs over the fin's inner stations, and a
  // gap measured straight down is no gap against it. And a part hanging down into the
  // fin's way (a stem under the arm, a boss, a rib) has sides the fin's top would butt
  // against. Either way those tops come down until the gap holds square to the part --
  // under a hanging part, all the way under it: a NOTCH round it, the fin reaching on
  // past it to the overhang beyond -- as far as the column has room.
  steepClear(top, dir, topo, rot, offset, null, room());
  // the floors on a side leaning in under the fin keep the foot gap square to it too
  steepClear(floors, dir, topo, rot, offset, run.map((c) => c.onPart), room());
  // ...and again: a top brought down off a steep stretch can leave an inner column with
  // too little room
  let a = 0;
  while (a < top.length && top[a][2] - PROP.gap - floors[a][2] < PROP.minHeight) a++;
  const keep = trimmedEnds(top.slice(a), floors.slice(a), topo, rot, offset);
  if (!keep) return intoPart();
  const lo = a + keep[0], hi = a + keep[1];
  top = top.slice(lo, hi); floors = floors.slice(lo, hi); run = run.slice(lo, hi);
  if (top.length < PROP.minStations) return intoPart();
  for (let k = 1; k < top.length - 1; k++) {
    if (!clearBetween(top, floors, k, topo, rot, offset)) return intoPart();
  }

  // A notch's walls (a stem, a rib, a boss hanging into the fin): where the top drops
  // more than GUSSET.notchStep from one station to the next and the part beyond is an
  // upright face all the way, the step is made square -- found to a tenth of a mm, the
  // side gap off the face -- and tined into it, as the inner edge is into the side.
  // A smooth slope (a flare) has no such face, and keeps its top as it is.
  const edges = [];
  const solidAt = (u, z) => insidePart(topo, rot, offset, ...at(u), z);
  for (let k = 0; k + 1 < top.length; k++) {
    const dz = top[k + 1][2] - top[k][2];
    if (Math.abs(dz) < GUSSET.notchStep) continue;
    const hi = dz < 0 ? k : k + 1, lo = dz < 0 ? k + 1 : k, s = dz < 0 ? 1 : -1;   // s: towards the face
    const zLow = top[lo][2], zHigh = top[hi][2] - PROP.gap;
    const heights = [0.2, 0.5, 0.8].map((f) => zLow + 0.3 + (zHigh - zLow - 0.6) * f);
    // a column at u, full height, keeps the gap off the face
    const clear = (u) => heights.every((z) => !solidAt(u + s * PROP.sideClear, z));
    let a = run[hi].u, b = run[lo].u;
    if (!clear(a)) continue;
    // (stepped, not halved: past a rib thinner than the pitch a column is clear again)
    const step = 0.05 * Math.sign(b - a);
    while (Math.abs(b - a) > 0.05 && clear(a + step)) a += step;
    for (let i = 0, c = a + step; i < 5; i++) { const m = (a + c) / 2; if (clear(m)) a = m; else c = m; }
    // clear all the way to the low station: it stands full height too (brought down
    // only for its probe half a station on), and the wall lies one station further
    // (clear of the face, and every other way too: the top edge's own probes, all but
    // the one half a station on towards the face, which the gap above stands for)
    const half = PROP.th / 2;
    if (Math.abs(a - run[lo].u) < 0.06 && clear(run[lo].u)
        && edgeClear(top[lo], top[hi][2] - PROP.gap, dir, [[0, 0], [0, half], [0, -half], [-s * PROP.stationStep / 2, 0]], topo, rot, offset, true)) {
      top[lo][2] = top[hi][2];
      if (s < 0) k = Math.max(-1, k - 2);
      continue;
    }
    // ...and an upright face there, solid just past the gap at every height (just past:
    // a rib may be thinner than a station's pitch)
    if (!heights.every((z) => solidAt(a + s * (PROP.sideClear + 0.05), z))) continue;
    const fAt = (u) => {
      const t = (u - run[k].u) / (run[k + 1].u - run[k].u);
      return floors[k][2] + (floors[k + 1][2] - floors[k][2]) * t;
    };
    const col = (u, z) => ({ u, top: [...at(u), z], floor: [...at(u), fAt(u)], onPart: false });
    // the wall: the high station's own place when the edge is at it, else a new one; and
    // a low one 0.05 mm past it, under the part -- unless the low station is already there
    const lowU = a + s * 0.05;
    const add = [];
    if (Math.abs(a - run[hi].u) >= 0.06) add.push(col(a, top[hi][2]));
    if (Math.abs(lowU - run[lo].u) >= 0.06) add.push(col(lowU, zLow));
    if (s < 0) add.reverse();
    top.splice(k + 1, 0, ...add.map((c) => c.top));
    floors.splice(k + 1, 0, ...add.map((c) => c.floor));
    run.splice(k + 1, 0, ...add);
    edges.push({ u: a, s, zLo: zLow + layerH, zHi: zHigh });
    k += add.length;
  }

  // The inner end: standing on the side, the side holds it; else the side has to be
  // there behind it, as for the straight fin, and the side tines go in.
  const uIn = run[0].u, held = run[0].onPart;
  const zLo = floors[0][2] + PROP.footGap, zHi = top[0][2] - PROP.gap;
  // (asked height by height against the traced side, not one line behind the end: a
  // side that curves has its solid where the outline is, and a thin-walled part's
  // hollow lies just behind it)
  const holds = () => {
    let behind = 0, asked = 0;
    const ask = (z) => {
      asked++;
      const s = outline(z);
      if (s !== null && uIn - s <= PROP.sideClear + SWAY.tineSpanMax && insidePart(topo, rot, offset, ...at(s - GUSSET.wallProbe), z)) behind++;
    };
    for (let z = zLo + 0.25; z < zHi - 0.25; z += 0.5) ask(z);
    if (!asked) ask((zLo + zHi) / 2);
    const s0 = outline(Math.floor(zLo / layerH) * layerH + layerH / 2);
    return behind >= GUSSET.wallShare * asked && s0 !== null && uIn - s0 <= PROP.sideClear + SWAY.tineSpanMax;
  };
  const sideHeld = holds();
  if (!held && !sideHeld) {
    return refused('the side doesn’t run far enough down for a gusset this long at {angle}° — reach less far, or start it lower on the side',
                   { angle });
  }
  if (crestOn()) crestPart(tris, layerH);
  const out = sweptClear(top, floors, topo, rot, offset);
  if (!out) return intoPart();
  if (out.thin) return { ok: false, reason: 'too little room under the overhang there for a gusset' };
  let height = 0;
  for (let k = 0; k < top.length; k++) height = Math.max(height, top[k][2] - PROP.gap - floors[k][2]);
  // (tined to the side wherever the side holds it, standing on the part or not -- a
  // fin on a bracket's foot still leans on the upright beside it)
  let sideTines = !sideHeld ? 0 : sideTinesAt(topo, rot, offset, at(uIn), dir, PROP.sideClear, zLo, zHi, layerH, out);
  // ...and the notch walls into the face they stand off
  for (const e of edges) {
    sideTines += sideTinesAt(topo, rot, offset, at(e.u), [-e.s * nx, -e.s * ny], PROP.sideClear, e.zLo, e.zHi, layerH, out);
  }
  // ...and up a steep curve over the fin -- a hub's flare, more than GUSSET.steepTineDeg
  // off level -- one in each station's top layer, sideways across the gap into it: a top
  // tine can't reach it there (the top came down to keep the gap square to the curve)
  sideTines += curveTines(run, top, edges, dir, at, topo, rot, offset, layerH, out);
  const tines = opts.tines
    ? emitTines(top, tris, topo, rot, offset, out, tineStepFor(opts.tineDensity ?? 1), undefined, layerH)
    : 0;
  if (opts.supports?.hits(out, PROP.sideClear)) {
    return { ok: false, reason: 'the gusset would fuse with a support already standing there — place it clear of that support' };
  }
  const u1 = run.at(-1).u;
  return { ok: true, tris: out, reach: u1 - (uIn - PROP.sideClear), height, angle, tines, sideTines, top,
           floors: floors.map((f) => f[2]), traced: true };
}

/**
 * The traced fin's tines up a steep curve over it: at each station where the overhang
 * above (`run[k].top`, as found, before the top came down off it) climbs more than
 * GUSSET.steepTineDeg from level between its neighbours, one side tine in the top layer
 * under the station's top (`top`), along the fin towards the curve -- the way the
 * surface over it comes nearer -- where the part is within a tine's span. Not at a
 * notch's wall (`edges`, tined already). Appended to `out`; returns how many.
 */
function curveTines(run, top, edges, dir, at, topo, rot, offset, layerH, out) {
  const tan = Math.tan((GUSSET.steepTineDeg * Math.PI) / 180);
  let n = 0;
  for (let k = 1; k + 1 < run.length; k++) {
    const du = run[k + 1].u - run[k - 1].u, dz = run[k + 1].top[2] - run[k - 1].top[2];
    if (!(du > 0) || Math.abs(dz) < tan * du) continue;
    if (edges.some((e) => Math.abs(e.u - run[k].u) < 0.1)) continue;
    const zHi = top[k][2] - PROP.gap, zLo = zHi - layerH;   // (the one whole layer under the top)
    const cell = Math.floor(zLo / layerH + 1e-9) * layerH, zMid = cell + layerH / 2;
    if (zMid > zHi) continue;
    // the curve comes nearer the way the overhang climbs: back along the fin where it
    // rises outward (a flare), on along it where it falls
    const way = dz > 0 ? -1 : 1, p = at(run[k].u);
    let d = null;
    for (let t = 0.05; t <= PROP.sideClear + SWAY.tineSpanMax; t += 0.05) {
      if (insidePart(topo, rot, offset, p[0] + way * dir[0] * t, p[1] + way * dir[1] * t, zMid)) { d = t; break; }
    }
    if (d === null) continue;
    n += sideTinesAt(topo, rot, offset, p, [-way * dir[0], -way * dir[1]], d, zLo, zHi, layerH, out);
  }
  return n;
}

/**
 * Lower each station of a fin's `top` (running along `dir`, levelled) until its top
 * edge -- the centre, the faces either side and the station's ends along the fin, at
 * the gap under it -- keeps clear of the part (`welds`), in GUSSET.steepStep steps, at
 * most GUSSET.steepDrop. Only a steep surface is ever in the way: under a flat roof the
 * vertical gap is the clearance and nothing moves. The traced gusset's: the straight
 * fin keeps its own rules (a rib or lip in its way refuses or trims it).
 * `up` (a flag per station): those are floors standing on the part instead, raised
 * until their bottom edge keeps clear (a side leaning in under the fin).
 */
export function steepClear(top, dir, topo, rot, offset, up = null, room = null) {
  const half = PROP.th / 2, along = PROP.stationStep / 2;
  for (let k = 0; k < top.length; k++) {
    const p = top[k];
    if (up && !up[k]) continue;
    // (a top not back past the inner end: the side is right behind it; a floor on a
    // side leaning in has that side behind it to keep clear of)
    const probes = [[0, 0], [0, half], [0, -half], [along, 0], ...(k > 0 || up ? [[-along, 0]] : [])];
    const z0 = p[2], sign = up ? -1 : 1;
    // (as far as the column has room for, given; else GUSSET.steepDrop)
    const most = room ? room[k] : GUSSET.steepDrop;
    for (let drop = 0; drop <= most; drop += GUSSET.steepStep) {
      const z = up ? z0 + drop : z0 - drop - PROP.gap;
      if (edgeClear(p, z, dir, probes, topo, rot, offset, !up)) { p[2] = z0 - sign * drop; break; }
    }
  }
  return top;
}

/**
 * Is a fin's top (or floor) edge at station `p`, height `z`, clear of the part: every
 * probe -- [along the fin, across it] offsets, `dir` the fin's way -- off it by more
 * than `welds` allows, and with `inside`, none in it (a top's probe half a station on
 * inside a stem's side is as near as it gets; a floor on a leaning side always has
 * that side right behind it).
 */
function edgeClear(p, z, dir, probes, topo, rot, offset, inside) {
  return !probes.some(([a, s]) => {
    const x = p[0] + dir[0] * a - dir[1] * s, y = p[1] + dir[1] * a + dir[0] * s;
    if (inside && insidePart(topo, rot, offset, x, y, z)) return true;
    const hit = nearestPart(topo, rot, offset, x, y, z);
    return hit && welds(hit);
  });
}

/** The body would cut into the part (or weld to it), wherever it was found. */
export function intoPart() {
  return { ok: false, reason: 'the gusset runs into the part — start it where the side is flat and clear out to the overhang' };
}

/**
 * Settle a fin's top under the overhang the way a drawn wall's is (draw.js drawnLine):
 * lowered for the tip's width where the underside slopes across it (contourTop), where
 * it sags between stations (lowerSag), and so its closest approach is the gap
 * (settleTop) -- all within PART_BAND of the overhang, never onto a floor below. A
 * round boss's underside, a groove or a step in it, take the fin's top as they come.
 */
export function settled(top, tris) {
  contourTop(top, tris, PART_BAND);
  lowerSag(top, tris, PART_BAND);
  settleTop(top, tris, 0.25, PART_BAND);
  return top;
}

/**
 * Sweep a fin (sweepBetween) and measure it against the part (solidClearance, `welds`),
 * and where it comes too near, lower the stations round the place it does to the lowest
 * of them and sweep again, as Auto trims a wall where it welds (prop.js): a groove in
 * the underside, which a station dips into and the top's corner then meets sideways, is
 * bridged under instead. Up to 4 tries. The triangles, `{ thin: true }` when a station
 * has too little room left, or null when it can't be cleared.
 */
export function sweptClear(top, floors, topo, rot, offset) {
  for (let tries = 0; tries < 4; tries++) {
    const out = [];
    if (!sweepBetween(top, floors, out, PROP.minHeightSquat)) return { thin: true };
    const hit = solidClearance(topo, rot, offset, out, 0.25);
    if (!hit || !welds(hit)) return out;
    let k = 0, dBest = Infinity;
    for (let i = 0; i < top.length; i++) {
      const d = Math.hypot(top[i][0] - hit.x, top[i][1] - hit.y);
      if (d < dBest) { dBest = d; k = i; }
    }
    const near = [k - 1, k, k + 1].filter((i) => i >= 0 && i < top.length);
    const lo = Math.min(...near.map((i) => top[i][2]));
    if (near.every((i) => top[i][2] - lo < 1e-6)) return null;   // nothing to lower: it isn't the top
    for (const i of near) top[i] = [top[i][0], top[i][1], lo];
  }
  return null;
}

/**
 * Is the side there behind an end of the fin, all the way down it? `b` is a point
 * GUSSET.wallProbe inside the side, behind the end; the end's edge runs from `zLo`
 * (its lowest point) to `zHi` (its top). An L whose upright stops short (or a click past
 * the side's end) leaves the fin hanging. And right at the bottom: the fin's lowest
 * layer is its first, and only a tine into the side there keeps it from printing in
 * air (`sideTineLevels`).
 */
export function sideHolds(topo, rot, offset, b, zLo, zHi, layerH) {
  let behind = 0, asked = 0;
  for (let z = zLo + 0.25; z < zHi - 0.25; z += 0.5) {
    asked++;
    if (insidePart(topo, rot, offset, b[0], b[1], z)) behind++;
  }
  const zFirst = Math.floor(zLo / layerH) * layerH;
  return asked > 0 && behind >= GUSSET.wallShare * asked
    && insidePart(topo, rot, offset, b[0], b[1], zFirst + layerH / 2);
}

/**
 * Side tines up an end of the fin standing `u` off the side, at `p` (x, y), the side's
 * levelled normal `dir`, its edge from `zLo` to `zHi`: one layer each, from just inside
 * the fin's end across the gap into the side (sway.js's tine, kissed), appended to
 * `out`; returns how many. Always built, Tines on or off: the side is all that holds the
 * fin up until the overhang prints over it. The first sits in the fin's very first
 * layer and the last in its top layer, so neither end of the edge starts or finishes
 * in air.
 */
export function sideTinesAt(topo, rot, offset, p, dir, u, zLo, zHi, layerH, out) {
  const tw = SWAY.tineW / 2;
  const [ox, oy] = p, ax = -dir[0], ay = -dir[1];
  let n = 0;
  for (const bot of sideTineLevels(zLo, zHi, layerH)) {
    const tp = bot + layerH;
    const e = kissEnds(topo, rot, offset, ox, oy, ax, ay, bot, tp,
                       { half: tw, back: SWAY.tineOverlap, reach: u + SWAY.tineReach });
    if (Math.max(...e.bot, ...e.top) > u + SWAY.tineSpanMax) continue;   // a bridge, not a tine
    const P = (a, b, zz) => [ox + ax * a - ay * b, oy + ay * a + ax * b, zz];
    const outline = (h) => [[-SWAY.tineOverlap, -tw], [e[h][0], -tw], [e[h][1], tw], [-SWAY.tineOverlap, tw]];
    const local = [];
    loftExtrude(outline('bot'), outline('top'), bot, tp, P, local);
    pushOutward(local, out);
    n++;
  }
  return n;
}

/**
 * The layer cells (their bottoms) the side tines sit in, for an inner edge running
 * from `zLo` (the fin's lowest point) to `zHi` (its top, under the gap): the cell
 * holding zLo, the last whole cell under zHi, and as many evenly between as keep
 * them no more than GUSSET.tineSpacing apart.
 */
export function sideTineLevels(zLo, zHi, layerH) {
  const first = Math.floor(zLo / layerH + 1e-9);
  const last = Math.floor(zHi / layerH + 1e-9) - 1;
  if (last <= first) return [first * layerH];
  const gaps = Math.ceil(((last - first) * layerH) / GUSSET.tineSpacing - 1e-9);
  const cells = new Set();
  for (let i = 0; i <= gaps; i++) cells.add(Math.round(first + ((last - first) * i) / gaps));
  return [...cells].sort((a, b) => a - b).map((c) => c * layerH);
}

/** A refusal whose reason carries numbers: `why` with them filled in as `reason`. */
export function refused(why, params) {
  const reason = why.replace(/{(\w+)}/g, (_, k) => String(params[k]));
  return { ok: false, reason, why, params };
}

/** Append a closed solid wound outward (positive volume), flipping it if not. */
function pushOutward(local, out) {
  let V = 0;
  for (let i = 0; i < local.length; i += 3) {
    const a = local[i], b = local[i + 1], c = local[i + 2];
    V += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2])
       + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  if (V < 0) for (let i = 0; i < local.length; i += 3) out.push(local[i], local[i + 2], local[i + 1]);
  else for (const v of local) out.push(v);
}
