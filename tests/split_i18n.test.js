// Every string Split shows (ui/split.js's messages, index.html's button and panel, the
// Undo toast) is translated in every locale, its {placeholders} kept, and still in the
// source it is listed under.
import { assert } from 'jsr:@std/assert';

const KEYS = {
  'web/ui/split.js': [
    'Click the piece to cut off.',
    'The cut goes through {n} separate pieces. Pick One piece to cut off just one.',
    'Outside skips walls and holes closed off inside the part. Pick Both to give them skirt too.',
    'Working it out…',
    'No skirt yet. Pick Add skirt and brush it on where you want it.',
    'Drag over the skirt to take it off there. Drag off the part to turn the view.',
    'Drag along the cut to put skirt there. Drag off the part to turn the view.',
    'Click a flat side of the part to take the skirt off all of it.',
    'Click a flat side of the part to put skirt on all of it.',
    'The cut doesn’t cross that side, so there’s no skirt on it.',
    'The skirt is left out everywhere. The halves will meet flat.',
    'The part isn’t hollow at this cut, so there’s no inside for a skirt. The halves will meet flat.',
    'The hollow is too narrow here for a skirt inside it. The halves will meet flat.',
    'That face is the end of the part, so there’s nothing to cut off there.',
    'Halves {a} and {b} mm tall',
    'This part isn’t a closed solid, so it can’t be split. Repair the mesh first.',
    'The cut misses the part. Move it.',
    'Couldn’t split there. Try moving the cut a little.',
    'No room for a skirt here: the other half is wider than the cut. The halves will meet flat.',
    'The skirt is thinner, or left out, where the other half gets wider past the cut.',
    'Colours and slicer settings from the file don’t carry over to the halves.',
  ],
  'web/ui/plates.js': [
    'Split {name} in two',
    'Split {name} into {n} pieces',
  ],
  'web/index.html': [
    'Cut off',
    'Everything',
    'One piece',
    'Everything: the cut goes right across the part. One piece: only the piece you click comes off, and anything beside it stays whole.',
    'Place cut: a click moves the cut. Add: put skirt where you brush or click. Remove: take it off there.',
    'Add skirt',
    'Remove',
    'Clear all',
    'Skirt',
    'All round',
    'Brush on',
    'All round: the whole cut gets a skirt, and you can remove parts of it. Brush on: start with none and brush it on where you want it.',
    'Clicks',
    'Place cut',
    'Brush',
    'Flat side',
    'How wide the brush is.',
    'Cuts the part in two to glue back together. One half gets a thin skirt that lines the other up.',
    'Or click the part: a flat face square to the cut puts it flush with that face, anywhere else at the layer you click.',
    'Skirt on',
    'Which half carries the skirt. Each half is laid on the plate so its skirt points up and prints without support.',
    'Skirt side',
    'Outside wraps the skirt round the part. Inside lines the hollow with it and leaves the outside clean. Both does the two, for the firmest hold.',
    'Both',
    'Outside',
    'Inside',
    'Split',
    'Cut the part in two, with a seam to glue the halves back together after printing.',
    'Split part',
    'Cancel',
    'Cut across',
    'Glue gap',
    'How much is taken out at the cut to leave room for glue. 0 makes the halves meet exactly.',
    'Skirt height',
    'How far the skirt stands up past the cut. 0 leaves it out, for a plain cut.',
    'Skirt clearance',
    'Space between the skirt and the side of the other half. More goes together more easily; less lines the halves up better.',
    'Skirt thickness',
    'How thick the skirt is. Keep it at least as wide as one line from your nozzle.',
  ],
};

const placeholders = (s) => [...s.matchAll(/{\w+}/g)].map((m) => m[0]).sort().join();
// a source string may be split over lines with ' + ': compare with that glue taken out
const glued = (src) => src.replace(/'\s*\+\s*'/g, '');

Deno.test('split strings: in the source, and translated in every locale with their placeholders', async () => {
  const dicts = {};
  for (const lang of ['de', 'nl', 'pt', 'zh', 'ar']) dicts[lang] = (await import(`../web/i18n/${lang}.js`)).default;
  for (const [file, keys] of Object.entries(KEYS)) {
    const src = glued(await Deno.readTextFile(new URL(`../${file}`, import.meta.url)));
    for (const key of keys) {
      assert(src.includes(key), `${file} no longer says: ${key}`);
      for (const [lang, dict] of Object.entries(dicts)) {
        const v = dict[key];
        assert(v && v !== key, `${lang}: missing ${key}`);
        for (const form of typeof v === 'string' ? [v] : Object.values(v)) {
          assert(placeholders(form) === placeholders(key), `${lang}: ${key} -> ${form} changed its placeholders`);
        }
      }
    }
  }
});
