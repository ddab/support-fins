// Every string a gusset or hoop shows (web/gusset.js's and web/hoop.js's refusals, the Draw buttons, hints and
// readout lines) is translated in every locale, its {placeholders} kept. Each key is
// checked against the source too, so a reworded string can't leave a stale key behind.
import { assert } from 'jsr:@std/assert';

const KEYS = {
  'web/gusset.js': [
    'start a gusset on a side of the part — an upright face under the overhang',
    'gusset too short — reaches {reach}mm out from the side, needs {min}mm',
    'gusset too long — {reach}mm out from the side, at most {max}mm; stand a wall on the plate instead',
    'nothing overhangs there — the gusset has to run out under the overhang',
    'the side doesn’t run far enough down for a gusset this long at {angle}° — reach less far, or start it lower on the side',
    'the gusset runs into the part — start it where the side is flat and clear out to the overhang',
    'too little room under the overhang there for a gusset',
    'the gusset would fuse with a support already standing there — place it clear of that support',
  ],
  'web/hoop.js': [
    'no edge to follow there — click on the overhang the hoop should run round',
    'the overhang’s edge doesn’t come back to this side — use a gusset instead',
    'hoop too long — {len}mm round the edge, at most {max}mm',
  ],
  'web/index.html': [
    'Gusset density',
    'How many gussets and hoops Auto places. Drag RIGHT to set them closer together and keep looking longer on a big part; LEFT for fewer. Walls are set by Wide-face coverage below.',
    'Hoop',
    'A gusset that follows an overhang’s edge round and back to the side, leaving the middle open: click the side, then the overhang',
    'Gusset',
    'A fin off a side of the part, up under an overhang: click the side, then the overhang',
    // Auto can use (fins/gussets.js)
    'Auto can use',
    'Straight walls',
    'from the plate',
    'Gussets',
    'off the side',
    'Hoops',
    'round a hole',
    'Walls that stand on the build plate (or on the part below) under each overhang. Untick to leave the overhangs to the curved walls, gussets and hoops.',
    'Gussets off an upright side of the part: under an overhang no wall reached, and instead of a wall at least 3 times as tall as the gussets that hold the same overhang. Their tines mark the side.',
    "Hoops round the edge of an overhang with a hole in it, or where a gusset can't stand: tined to the side at both ends, the middle left open.",
  ],
  'web/gussetclicks.js': [
    'it needs a side to come off — click a side of the part under this overhang',
  ],
  'web/ui/walls.js': [
    'start a gusset on the overhang it should hold, or on a side of the part under it',
    'Click the point on the overhang to hold, then the side of the part the gusset should come off: it lines up with that point. Or click the side first, then how far out to reach. It runs square off the side, its underside climbing at {angle}° so nothing under it touches the plate. Backspace takes back the first click; Esc or right-click cancels.',
    'can’t place this gusset: {reason}',
    'couldn’t start a gusset there: {reason}',
    'gusset {mm}mm out from the side',
    'Click a side of the part and the overhang above it, in either order. The hoop follows the overhang’s edge out and round back to the side, leaving the middle open, its underside climbing at {angle}° from both ends. Backspace takes back the first click; Esc or right-click cancels.',
    'hoop {mm}mm round the edge',
    '{n} side tine',
    '{n} side tines',
  ],
  'web/ui/readout.js': [
    'Click a side of the part under an overhang, then the overhang itself, to stand a gusset off the side',
    'Click a side of the part under an overhang, then the overhang itself, to stand a hoop round its edge',
    '{n} gusset',
    '{n} gussets',
    '{n} side tine',
    '{n} side tines',
  ],
};

const placeholders = (s) => [...s.matchAll(/{\w+}/g)].map((m) => m[0]).sort().join();
// a source string may be split over lines with ' + ': compare with that glue taken out
const glued = (src) => src.replace(/'\s*\+\s*'/g, '');

Deno.test('gusset strings: in the source, and translated in every locale with their placeholders', async () => {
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
