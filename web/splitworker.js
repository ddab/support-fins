// Off-main-thread Split: the cut and its seam (split.js) worked out beside the page, so
// the sliders, the view and the skirt brush keep moving while it runs.
//
// One part at a time: `positions` (its triangles, print space not applied) comes with the
// first job for it and is kept, with what split.js remembers of the last preview. Jobs run
// in the order they came. Replies { id, r }, { id, open: true } for a part that isn't a
// closed solid, or { id, error }.
import { solidOf, splitSolid, forgetSplit } from './split.js';

let solid = null;
let chain = Promise.resolve();

async function run({ id, positions, turn, at, opts, drop }) {
  if (drop || positions) {
    forgetSplit();
    solid?.delete();
    solid = null;
    if (drop) return;
    solid = await solidOf(positions);
  }
  if (!solid) { self.postMessage({ id, open: true }); return; }
  const r = await splitSolid(solid, turn, at, opts);
  self.postMessage({ id, r }, Object.values(r).filter((v) => v instanceof Float32Array).map((v) => v.buffer));
}

self.onmessage = ({ data }) => {
  chain = chain.then(() => run(data))
    .catch((err) => self.postMessage({ id: data.id, error: String((err && err.stack) || err) }));
};
