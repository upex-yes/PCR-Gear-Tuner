// Planner benchmark: how close each search setting gets to a slow, thorough reference search.
// node tests/planner-bench.cjs [variant ...]   (variants: old, joint, more, pairs, ref)
const PL = require('../planner.js'), db = require('../data/pcr-db.json');
const base = { tireHeat: 1, minShiftGap: 0.2, nosAt: -1.7, owned: [], ownedMode: 'ignore' };
const SCEN = [
  ['Miata NA ¼', { track: 'quarter', carId: 32, myCarId: 32 }],
  ['Miata NA ¼ $500k', { track: 'quarter', carId: 32, myCarId: 32, budget: 5e5 }],
  ['Ghia ¼ class C', { track: 'quarter', carId: 93, myCarId: 93, targetLetter: 'C' }],
  ['205 GTI ½ mile', { track: 'half', carId: 140, myCarId: 140 }],
  ['Any ¼ $3M', { track: 'quarter', budget: 3e6 }],
  ['Any ¼ class C', { track: 'quarter', targetLetter: 'C' }],
  ['Any ¼ class R2', { track: 'quarter', targetLetter: 'R2' }],
  ['Any AWD ¼ class S', { track: 'quarter', drive: 'awd', targetLetter: 'S' }],
];
const VAR = {
  // the planner as it was in 4.3.6: gears tuned for a fixed launch, no budget trades, 2 tuned builds per car
  old: { joint: false, trade: false, perCar: 2, finalists: 12, refine: 0 },
  now: {},
  // slow and thorough: the yardstick
  ref: { beam: 8, screen: 30, improveCars: 20, perCar: 10, finalists: 40, restarts: 16 },
};
const pick = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(VAR);
const fmt = (r) => (r ? r.sc.toFixed(3) : '  —  ');
for (const [name, R] of SCEN) {
  const row = [];
  for (const v of pick) {
    const t = Date.now(); const out = PL.plan(db, { ...base, ...R, ...VAR[v] }, () => {});
    const best = out.results.find((r) => r.classRating >= (R.targetLetter ? PL.CLASS_LETTERS.indexOf(R.targetLetter) * 100 + 1 : 0)) || out.results[0];
    row.push(`${v} ${fmt(best)} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  }
  console.log(name.padEnd(19), row.join('  '));
}
