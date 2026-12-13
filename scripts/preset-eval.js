'use strict';
// How a preset's result is calculated: shared by the generator (scripts/gen-presets.js) and the presets test.
const P = require('../physics.js');
const PL = require('../planner.js');
const db = require('../data/pcr-db.json');

/** Race a car + parts + tune through the model, with the app's default driving settings. */
function evaluate(carId, b, tune, track, extra = {}) {
  const car = db.cars.find((c) => c.id === carId);
  const spec = PL.buildSpec(car, b);
  if (extra.boost != null && spec.turboPsiMax) spec.boostMax = Math.min(spec.turboPsiMax, extra.boost + 3);
  const model = PL.makeModelCar(spec);
  const o = { ...PL.raceOpts(spec, { track, drafting: extra.drafting }), ...extra.opts };
  let res = P.simulate(model, tune, o), launch = null;
  if (spec.launchControl && track !== 'top') {
    launch = P.bestLaunch(model, tune, o);
    if (launch && launch.gain > 0.001) res = P.simulate(model, tune, { ...o, launchRpm: launch.rpm - 300 });
  }
  return { spec, res, launch, cls: PL.classRating(spec), garageHp: Math.round(PL.garageHp(spec)) };
}

/** A preset's stored parts ({ slot: [id, name] }) as part objects. */
function partsFromPreset(parts) {
  const b = {};
  for (const [slot, [id, name]] of Object.entries(parts || {})) b[slot] = db.parts[slot].find((p) => p.id === id && p.name === name) || db.parts[slot].find((p) => p.id === id);
  return b;
}

module.exports = { evaluate, partsFromPreset };
