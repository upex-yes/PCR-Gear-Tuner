// Physics regression test. Replays scripted runs from the real game (tests/fixtures/scripted-runs.json, plus
// tests/fixtures/heat-runs.json: two builds at tire heats 161-224) through the
// race model with their exact inputs, and checks two things for each:
//   1. unchanged: the prediction matches tests/fixtures/physics-expected.json within PIN s (catches accidental changes)
//   2. accurate:  the prediction is within ACCURACY s of the real game, and the RMS over all runs is under RMS_MAX s
// After a deliberate physics change, re-record the expected values: node tests/physics.test.mjs --update
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const P = require(root + 'physics.js'), PL = require(root + 'planner.js'), db = require(root + 'data/pcr-db.json');
const fx = { runs: ['scripted-runs', 'heat-runs'].flatMap((f) => JSON.parse(readFileSync(root + `tests/fixtures/${f}.json`, 'utf8')).runs) };
const EXPECTED = root + 'tests/fixtures/physics-expected.json';
const PIN = 0.002, ACCURACY = 0.06, RMS_MAX = 0.03;
const update = process.argv.includes('--update');

export function replay(run) {
  const car = db.cars.find((c) => c.id === run.carId); const b = {};
  for (const [s, [pid]] of Object.entries(run.parts)) b[s] = (db.parts[s] || []).find((x) => x.id === pid) || { id: pid };
  const spec = PL.buildSpec(car, b); if (run.boost != null && spec.turboPsiMax) spec.boostMax = Math.min(spec.turboPsiMax, run.boost + 3);
  const m = PL.makeModelCar(spec), x = run.inputs;
  const o = { ...PL.raceOpts(spec, { track: 'quarter' }), startX: x.startX, launchRpm: x.launchRpm, tireHeat: x.neutral ? 1 : x.heatAtGreen / 180, shiftFrames: x.shiftFrames };
  if (spec.nos) o.nosAt = x.nitrousFromGreen != null ? (x.nitrousFromGreen - 30) / 30 : null;
  if (x.neutral) o.neutral = true;
  return P.simulate(m, { ratios: x.effRatios, fd: 3.54 }, o).et; // effective ratios measured in the game; fdFactor(3.54) = 1
}

const expected = (() => { try { return JSON.parse(readFileSync(EXPECTED, 'utf8')); } catch { return {}; } })();
const rows = [], fails = []; let se = 0;
for (const run of fx.runs) {
  const et = replay(run), err = et - run.real.et; se += err * err;
  const exp = expected[run.id], drift = exp == null ? null : et - exp;
  if (!update) {
    if (exp == null) fails.push(`${run.id}: no expected value recorded (run with --update)`);
    else if (Math.abs(drift) > PIN) fails.push(`${run.id}: prediction moved ${drift > 0 ? '+' : ''}${drift.toFixed(4)} s (${exp.toFixed(4)} → ${et.toFixed(4)})`);
    if (Math.abs(err) > ACCURACY) fails.push(`${run.id}: ${err.toFixed(3)} s from the real game (limit ±${ACCURACY})`);
  }
  rows.push([run.id, run.real.et.toFixed(3), et.toFixed(3), (err >= 0 ? '+' : '') + err.toFixed(3), drift == null ? '' : (drift >= 0 ? '+' : '') + drift.toFixed(4)]);
  expected[run.id] = +et.toFixed(6);
}
const rms = Math.sqrt(se / fx.runs.length);
console.log('run               real    model   error   change');
for (const r of rows) console.log(`${r[0].padEnd(17)} ${r[1].padStart(6)}  ${r[2].padStart(6)}  ${r[3].padStart(6)}  ${r[4]}`);
console.log(`RMS ${rms.toFixed(3)} s over ${fx.runs.length} scripted runs (limit ${RMS_MAX})`);
if (!update && rms > RMS_MAX) fails.push(`RMS ${rms.toFixed(3)} s is over ${RMS_MAX}`);
if (update) { writeFileSync(EXPECTED, JSON.stringify(expected, null, 1) + '\n'); console.log('recorded expected values in tests/fixtures/physics-expected.json'); process.exit(0); }
if (fails.length) { console.error('\nFAIL\n  ' + fails.join('\n  ')); process.exit(1); }
console.log('\nOK');
