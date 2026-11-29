/**
 * The "Auto can use" list: which kinds of support Auto and Full coverage may place,
 * and in what order -- a ticked kind higher up gets first claim on the red, the ones
 * below it only what's left. The order is a field like any other setting (#auto-order,
 * a comma list), so undo and a saved session carry it; the page draws the list in it.
 *
 * What the order means to the engine (orderOpts):
 *   Edge walls above Straight walls   Perimeter first: every overhang's free edge gets
 *                                     its walls, the rows fill only beyond them
 *                                     (prop/rim.js). Below: a rim only where it pays.
 *   Straight walls unticked           the rows go; edge walls stay if ticked
 *   gussets or hoops above every      they claim the red first, the walls keep clear and
 *   ticked wall                       fill what they leave (fins/gussets.js gussetsFirst)
 *   Hoops above Gussets               a hoop is tried first everywhere, not only round a hole
 * Curved walls bend whatever walls stand where an overhang curves: their place among
 * the walls changes nothing, only whether they're above the gussets.
 *
 * Apart from the page (ui/settings.js wires it) so a test can walk it.
 */
export const USES = ['straight', 'edge', 'curved', 'gussets', 'hoops'];
/** Each kind's checkbox on the page. */
export const USE_BOX = { straight: 'straight-walls', edge: 'edge-walls', curved: 'curved-walls', gussets: 'auto-gussets', hoops: 'auto-hoops' };
/** Auto as it always was: walls, then a rim where it pays, then the rest. */
export const DEFAULT_ORDER = USES.join(',');

const WALLS = ['edge', 'straight', 'curved'], FINS = ['gussets', 'hoops'];

/** A saved order as a list of every kind once: unknown ones dropped, missing ones
 *  added in their default place at the end (a session from before a kind existed). */
export function orderOf(value) {
  const seen = (typeof value === 'string' ? value.split(',') : []).map((s) => s.trim()).filter((s, i, a) => USES.includes(s) && a.indexOf(s) === i);
  return [...seen, ...USES.filter((u) => !seen.includes(u))];
}

/** `order` with kind `use` moved `by` places (clamped to the list). */
export function moved(order, use, by) {
  const out = [...order], i = out.indexOf(use);
  if (i < 0) return out;
  const j = Math.max(0, Math.min(out.length - 1, i + by));
  out.splice(i, 1);
  out.splice(j, 0, use);
  return out;
}

/** `order` with `use` dropped before `before` (null: at the end) -- a drag. */
export function droppedAt(order, use, before) {
  const out = order.filter((u) => u !== use);
  const j = before === null ? out.length : out.indexOf(before);
  out.splice(j < 0 ? out.length : j, 0, use);
  return out;
}

/** The build options `order` (kinds, first claim first) with the kinds `on` ticked asks for. */
export function orderOpts(order, on) {
  const at = (u) => order.indexOf(u);
  const first = (kinds) => Math.min(...kinds.filter((u) => on[u]).map(at), Infinity);
  return {
    straightWalls: on.straight ? undefined : false,
    rimWalls: on.edge ? undefined : false,
    perimeterFirst: on.edge && (!on.straight || at('edge') < at('straight')) ? true : undefined,
    curvedWalls: on.curved ? true : undefined,
    autoGussets: on.gussets ? true : undefined,
    autoHoops: on.hoops ? true : undefined,
    gussetsFirst: first(FINS) < first(WALLS) ? true : undefined,
    hoopsFirst: on.hoops && on.gussets && at('hoops') < at('gussets') ? true : undefined,
  };
}
