/**
 * Drawn circles: a ring wall from two clicks -- its centre, then a point on its rim.
 * The ring is two half-circle curves (drawarc.js) meeting at the rim click and the
 * point opposite it, the way two curves snapped end to end close a ring: each half
 * comes off the part by itself, where one closed loop would have nothing to grab.
 * Each half is a drawn curve in every other way (draw.js drawnWall): the same
 * contact line, tines, minimum radius and refusals.
 *
 * The circle is laid in plan in print space round the centre's x, y, so it stays
 * round however the part is turned; its height hint is the rim click's.
 */
import { drawnWall } from './draw.js';

/** The two halves of the circle round `c` through `e` (each [x, y, z]), as
 *  [{ a, b, m }, { a, b, m }]: a to b through m, then back round the other side. */
export function circleHalves(c, e) {
  const ux = e[0] - c[0], uy = e[1] - c[1], z = e[2];
  const at = (sx, sy) => [c[0] + sx, c[1] + sy, z];
  const a = at(ux, uy), b = at(-ux, -uy);
  return [{ a, b, m: at(-uy, ux) }, { a: b, b: a, m: at(uy, -ux) }];
}

/**
 * Where the centre click meant, at the rim's height: the point along the sight line
 * from `eye` through the click `hit` (both world / print space) at height `z`. A centre
 * over a hole or a stem lands on whatever the ray meets first -- the stem's side, the
 * far wall -- off the centre seen on screen; the sight line through it is not. `hit`
 * itself when the line runs flat (it never reaches `z`) or `z` is behind the eye.
 */
export function centreAt(eye, hit, z) {
  const dz = hit[2] - eye[2];
  if (Math.abs(dz) < 1e-6) return hit;
  const t = (z - eye[2]) / dz;
  if (!(t > 0)) return hit;
  return [eye[0] + (hit[0] - eye[0]) * t, eye[1] + (hit[1] - eye[1]) * t, z];
}

/** The circle's radius in plan (mm). */
export const circleRadius = (c, e) => Math.hypot(e[0] - c[0], e[1] - c[1]);

/**
 * Stand the circle round `c` through `e`, as drawnWall stands each half (`opts` passed
 * on to both). { ok, tris, length, radius, tines, sideTines, braces, height } with both halves
 * standing, or { ok: false, reason } with the first half's that can't.
 */
export function drawnCircle(c, e, tris, zBed = 0, opts = {}) {
  const radius = circleRadius(c, e);
  const out = [];
  let length = 0, tines = 0, sideTines = 0, braces = 0, height = 0;
  for (const h of circleHalves(c, e)) {
    const r = drawnWall(h.a, h.b, tris, zBed, { ...opts, through: h.m });
    if (!r.ok) return { ok: false, reason: r.reason, radius };
    for (const t of r.tris) out.push(t);
    length += r.length ?? 0;
    tines += r.tines ?? 0;
    sideTines += r.sideTines ?? 0;
    braces += r.braces ?? 0;
    height = Math.max(height, r.height ?? 0);
  }
  return { ok: true, tris: out, length, radius, tines, sideTines, braces, height };
}
