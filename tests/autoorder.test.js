// The "Auto can use" list (web/ui/autoorder.js): its order read back from a saved
// field, moved by an arrow or a drag, and what each order asks the engine for -- the
// default order and boxes being exactly Auto's old options. And the engine (fins.js,
// fins/gussets.js) following the two orders the old boxes couldn't say: gussets
// before the walls, and edge walls with the rows unticked.
import { analyze, fins, loadModel, assert } from './_util.js';
import { DEFAULT_ORDER, droppedAt, moved, orderOf, orderOpts, USES } from '../web/ui/autoorder.js';

const UP = [1, 0, 0, 0, 0, 1, 0, -1, 0];
const ON = { straight: true, edge: true, curved: false, gussets: false, hoops: false };
const set = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const same = (a, b) => JSON.stringify(set(a)) === JSON.stringify(set(b));

Deno.test('auto order: a saved order reads back whole, whatever it held', () => {
  assert(orderOf(DEFAULT_ORDER).join() === USES.join(), 'the default');
  assert(orderOf('gussets,straight').join() === 'gussets,straight,edge,curved,hoops', 'missing kinds go at the end');
  assert(orderOf('hoops,banana,hoops,edge').join() === 'hoops,edge,straight,curved,gussets', 'unknown and repeated kinds dropped');
  assert(orderOf(undefined).join() === USES.join() && orderOf('').join() === USES.join(), 'nothing saved');
});

Deno.test('auto order: an arrow steps a row one place, a drag drops it before another', () => {
  const o = orderOf(DEFAULT_ORDER);
  assert(moved(o, 'gussets', -1).join() === 'straight,edge,gussets,curved,hoops', 'up');
  assert(moved(o, 'straight', -1).join() === o.join() && moved(o, 'hoops', 1).join() === o.join(), 'past the ends');
  assert(droppedAt(o, 'hoops', 'straight').join() === 'hoops,straight,edge,curved,gussets', 'to the top');
  assert(droppedAt(o, 'straight', null).join() === 'edge,curved,gussets,hoops,straight', 'to the end');
});

Deno.test('auto order: the default order and boxes ask for exactly what Auto always built', () => {
  assert(same(orderOpts(orderOf(DEFAULT_ORDER), ON), {}), JSON.stringify(set(orderOpts(orderOf(DEFAULT_ORDER), ON))));
  // ...and the old boxes, one at a time, ask for what they did
  assert(same(orderOpts(USES, { ...ON, straight: false }), { straightWalls: false, perimeterFirst: true }), 'Straight walls unticked keeps the edges');
  assert(same(orderOpts(USES, { ...ON, curved: true, gussets: true, hoops: true }), { curvedWalls: true, autoGussets: true, autoHoops: true }), 'the rest ticked');
});

Deno.test('auto order: what each order asks for', () => {
  const opts = (order, on) => set(orderOpts(orderOf(order), { ...ON, ...on }));
  assert(opts('edge,straight', {}).perimeterFirst === true, 'Edge walls above Straight walls is Perimeter first');
  assert(opts('straight,edge', { edge: false }).rimWalls === false, 'Edge walls unticked: no rims');
  assert(opts('gussets,straight', { gussets: true }).gussetsFirst === true, 'gussets above the walls go first');
  assert(opts('straight,gussets', { gussets: true }).gussetsFirst === undefined, 'gussets below the walls');
  // the first TICKED wall is what counts: an unticked one above the gussets doesn't
  assert(opts('curved,gussets,straight', { gussets: true }).gussetsFirst === true, 'an unticked wall above');
  assert(opts('hoops,gussets', { gussets: true, hoops: true }).hoopsFirst === true, 'hoops above gussets');
  assert(opts('gussets,hoops', { gussets: true, hoops: true }).hoopsFirst === undefined, 'gussets above hoops');
});

Deno.test('auto order: gussets first on the boss tube -- the walls fill what they leave, nothing left bare', () => {
  const topo = loadModel('boss_tube'), res = analyze(topo, 45, UP);
  const build = (extra) => fins.buildFins(topo, res, UP, { mode: 'auto', bedPad: true, tines: true, coverage: 0.5, autoGussets: true, ...extra });
  const walls = build({}), first = build({ gussetsFirst: true });
  const gussets = (b) => b.fins.filter((f) => f.kind === 'gusset').length;
  assert(gussets(first) >= gussets(walls), `${gussets(walls)} gussets -> ${gussets(first)}`);
  assert(first.bare.area <= walls.bare.area && first.bare.area < 1, `bare ${walls.bare.area.toFixed(1)} -> ${first.bare.area.toFixed(1)} mm²`);
});

Deno.test('auto order: edge walls with Straight walls unticked keep their edge walls, and only them', () => {
  const topo = loadModel('boss_tube'), res = analyze(topo, 45, UP);
  const b = fins.buildFins(topo, res, UP, { mode: 'auto', bedPad: true, tines: true, coverage: 0.5,
                                           ...orderOpts(USES, { ...ON, straight: false }) });
  const walls = b.fins.filter((f) => f.kind === 'prop' || f.kind === 'wedge');
  assert(walls.length >= 1, 'every wall went with the rows');
  assert(walls.every((f) => b.props.find((q) => q.line === f.line)?.rimWall), 'a row stayed');
});
