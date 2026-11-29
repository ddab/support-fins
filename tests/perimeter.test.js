// Perimeter first (Edge walls above Straight walls in the "Auto can use" order,
// ui/autoorder.js; prop/rim.js, prop.js buildProps): every overhang's free
// edge gets its rim walls, level or not, forced past the cost race -- the rows then
// filling only beyond RIM.perimeterReach of the rim -- but never where the region
// would hold less than Auto's own walls held it. Not in the default order: Auto unchanged.
import { fileURLToPath } from 'node:url';
import { buildTopology, analyze, fins, loadModel, assert, readSTL } from './_util.js';
import { clipToRim, RIM } from '../web/prop/rim.js';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const UP = [1, 0, 0, 0, 0, 1, 0, -1, 0];
const example = (name) => {
  const pos = readSTL(Deno.readFileSync(`${FIXTURES}${name}.stl`));
  return buildTopology({ getAttribute: (k) => (k === 'position' ? { array: pos } : null) });
};
const build = (topo, rot, extra = {}) =>
  fins.buildFins(topo, analyze(topo, 45, rot), rot, { mode: 'auto', bedPad: true, tines: true, coverage: 0.5, ...extra });
const rims = (b) => b.props.filter((q) => q.rimWall).length;

Deno.test('perimeter first: unticked builds exactly what Auto did', () => {
  const topo = example('issue25_spiral');
  const plain = build(topo, IDENTITY), off = build(topo, IDENTITY, { perimeterFirst: false });
  assert(plain.triangles.length === off.triangles.length && plain.fins.length === off.fins.length,
         `${plain.triangles.length} vs ${off.triangles.length} triangles`);
});

Deno.test('perimeter first: the spiral ramp is held along its free edge, and less of it is left bare', () => {
  const topo = example('issue25_spiral');
  const plain = build(topo, IDENTITY), edge = build(topo, IDENTITY, { perimeterFirst: true });
  assert(rims(plain) === 0 && rims(edge) >= 2, `rim walls ${rims(plain)} -> ${rims(edge)}`);
  assert(edge.bare.area < plain.bare.area - 20, `bare ${plain.bare.area.toFixed(1)} -> ${edge.bare.area.toFixed(1)} mm²`);
});

Deno.test('perimeter first: never leaves more red bare than Auto did', () => {
  for (const [name, topo, rot] of [['boss_tube', loadModel('boss_tube'), UP], ['eyelet_rim', loadModel('eyelet_rim'), UP],
                                   ['hoop_tab', loadModel('hoop_tab'), UP], ['dome_ceiling', example('dome_ceiling'), IDENTITY]]) {
    const plain = build(topo, rot), edge = build(topo, rot, { perimeterFirst: true });
    assert(edge.bare.area <= plain.bare.area + 0.1, `${name}: bare ${plain.bare.area.toFixed(1)} -> ${edge.bare.area.toFixed(1)} mm²`);
  }
});

Deno.test('perimeter first: rows stop short of the rim by its reach, not just its clearance', () => {
  const rim = [Array.from({ length: 11 }, (_, i) => [i, 0, 10])];               // along y = 0
  const row = (y) => Array.from({ length: 11 }, (_, i) => [i, y, 10]);
  const rows = [row(2), row(5), row(9)];
  assert(clipToRim(rows, rim).length === 3, 'the usual clearance dropped a row 2 mm off');
  const kept = clipToRim(rows, rim, RIM.perimeterReach);
  assert(kept.length === 1 && kept[0][0][1] === 9, `kept rows at y ${kept.map((r) => r[0][1])}`);
});
