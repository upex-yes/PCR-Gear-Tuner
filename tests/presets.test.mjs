// Presets test: every preset's stored result (data/presets.json) must match a fresh run of the same calculation the
// generator uses (scripts/preset-eval.js), on the tune as stored. If this fails after a model change, regenerate:
//   node scripts/gen-presets.js
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const { evaluate, partsFromPreset } = require(root + 'scripts/preset-eval.js');
const presets = require(root + 'data/presets.json');
const TOL = 1e-6;
const fails = [];
for (const p of presets) {
  const e = evaluate(p.carId, partsFromPreset(p.parts), p.tune, p.track, { boost: p.boost, drafting: p.drafting });
  const got = { et: e.res.et, trap: e.res.trap, top: e.res.topMph, cls: e.cls, garageHp: e.garageHp, weight: e.spec.weight,
    launchRpm: e.launch && e.launch.gain >= 0.002 ? e.launch.rpm : null };
  for (const [k, v] of Object.entries(got)) {
    const s = p.result[k];
    const same = v == null || s == null ? v == s : Math.abs(v - s) <= TOL * Math.max(1, Math.abs(s));
    if (!same) fails.push(`${p.id}: ${k} stored ${s} but the model gives ${v}`);
  }
}
console.log(`${presets.length} presets checked`);
if (fails.length) { console.error(`FAIL: ${fails.length} mismatches\n  ` + fails.slice(0, 40).join('\n  ') + '\nRegenerate with: node scripts/gen-presets.js'); process.exit(1); }
console.log('OK');
