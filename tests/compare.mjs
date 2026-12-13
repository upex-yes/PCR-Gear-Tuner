// Compare two snapshots from tests/snapshot.mjs. Usage: node tests/compare.mjs <expected.json> <actual.json> [--ignore-canvas]
// --ignore-canvas skips the chart fingerprints, which depend on the platform's fonts (use it on Linux CI).
import { readFileSync } from 'node:fs';
const [a, b] = process.argv.slice(2, 4).map((f) => JSON.parse(readFileSync(f, 'utf8')));
// typeDiag records where the harness clicked to focus each input: pixel positions depend on fonts, so compare only
// whether the input was visible and got focus.
for (const s of [a, b]) for (const d of s.typeDiag || []) { delete d.x; delete d.y; }
const ignore = process.argv.includes('--ignore-canvas') ? new Set(['rpmChart', 'timeChart']) : new Set();
const diffs = [];
(function walk(x, y, path) {
  if (x && y && typeof x === 'object' && typeof y === 'object' && Array.isArray(x) === Array.isArray(y) && (!Array.isArray(x) || x.length === y.length)) {
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (!ignore.has(k)) walk(x[k], y[k], `${path}/${k}`);
  } else if (JSON.stringify(x) !== JSON.stringify(y)) diffs.push(`${path}\n    expected: ${String(JSON.stringify(x)).slice(0, 160)}\n    actual:   ${String(JSON.stringify(y)).slice(0, 160)}`);
})(a, b, '');
if (b.errors && b.errors.length) diffs.unshift('page errors: ' + b.errors.join(' | '));
if (diffs.length) { console.error(`FAIL: ${diffs.length} differences\n  ` + diffs.slice(0, 25).join('\n  ')); process.exit(1); }
console.log('OK: pages match the baseline');
