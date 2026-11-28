// Every string Draw's Circle shows (ui/walls.js's hint and messages, the readout's
// lead and count, index.html's button, fins/bucket.js's refusals) is translated in
// every locale, its {placeholders} kept. Each key is checked against the source too,
// so a reworded string can't leave a stale key behind.
import { assert } from 'jsr:@std/assert';

const KEYS = {
  'web/fins/bucket.js': [
    'that overhang isn’t round — Circle fills a round overhang, or a ring round a hole',
    'no ring fits under that overhang',
  ],
  'web/ui/walls.js': [
    'circle {mm}mm across',
    'can’t place this circle: {reason}',
    'couldn’t place that circle: {reason}',
    'Click the centre of a ring wall, then a point on the red faces for its rim. The ring stands as two half circles, so each half breaks away by itself. Backspace takes back the centre; Esc or right-click cancels.',
  ],
  'web/ui/readout.js': [
    'Click the centre of a ring, then a point on the overhang for its rim, to lay a round breakaway wall under it',
    '{n} circle',
    '{n} circles',
  ],
  'web/index.html': [
    'Circle',
    'A ring wall under a round overhang: click its centre, then its rim',
  ],
};

const placeholders = (s) => [...s.matchAll(/{\w+}/g)].map((m) => m[0]).sort().join();
// a source string may be split over lines with ' + ': compare with that glue taken out
const glued = (src) => src.replace(/'\s*\+\s*'/g, '');

Deno.test('circle strings: in the source, and translated in every locale with their placeholders', async () => {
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
