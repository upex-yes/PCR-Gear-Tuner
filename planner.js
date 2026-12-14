/*
 * PCR Gear Tuner — build planner.
 * Finds strong car + part combinations under restrictions, using the race model in physics.js
 * and the car/part database in data/pcr-db.json. Works in the browser and in Node.
 */
(function (root) {
  'use strict';
  const P = root.PCR || (typeof require !== 'undefined' ? require('./physics.js') : null);

  const SLOTS = ['engine', 'turbo', 'intercooler', 'intake', 'pistons', 'exhaust', 'nos', 'ecu'];
  const NONE = (slot) => ({ name: slot === 'engine' ? 'Stock engine' : 'None', price: 0, inShop: true, none: true });

  /* ------------------------------------------------------------ build stats */

  /** Turn a car + chosen parts into everything the race model needs. */
  const MAX_RIDE = 4;
  function buildSpec(car, b) {
    const e = b.engine && !b.engine.none ? b.engine : null;
    const hpPart = (p) => (p && !p.none ? p.hp || 0 : 0);
    const wPart = (p) => (p && !p.none ? p.weight || 0 : 0);
    const baseHp = e ? (e.vtec ? e.vtec.above : e.hp) : car.hp;
    const power = baseHp + hpPart(b.intercooler) + hpPart(b.intake) + hpPart(b.pistons) + hpPart(b.exhaust);
    const redline = (e ? e.rev : car.rev) + (b.ecu && !b.ecu.none ? b.ecu.rev : 0);
    const weight = car.weight + wPart(b.turbo) + wPart(b.intercooler) + wPart(b.intake) + wPart(b.pistons) + wPart(b.nos) + wPart(b.exhaust);
    const t = b.turbo && !b.turbo.none ? b.turbo : null;
    return {
      power, redline, weight,
      liter: e ? e.liter : car.liter,
      grip: car.grip,
      awd: car.drive === 'awd',
      boostMax: t ? t.psi : 0,
      turboPsiMax: t ? t.psi : 0,
      bigTurbo: t ? !!t.bigTurbo : false,
      nos: b.nos && !b.nos.none ? b.nos.shot : 0,
      vtec: e && e.vtec ? e.vtec : null,
      launchControl: !!(b.ecu && b.ecu.launchControl),
      // VX Slams/Bags lowered to −4.5 in. Measured in the game: the class term uses the suspension part's maximum drop (car_s[44], 5 for Slams, 5.5 for Bags,
      // clamped at 4 → +8 class; stock springs 0), not the slider. The slider (car_s[6]) raises the aero ceiling up to 4 in; below −4.5 in the car scrapes.
      rideHeight: MAX_RIDE,
    };
  }

  /**
   * Intake fitment (ob_tune_buttons Draw_64, the garage equip button): an intake weighing 14 lbs
   * or more can only be equipped when the part in the turbo slot weighs 1-55 lbs (superchargers,
   * plus the 20 lb gem turbos). With a heavier turbo or no forced induction it can't be fitted.
   */
  const heavyIntake = (p) => !!(p && !p.none && (p.weight || 0) >= 14);
  const allowsHeavyIntake = (t) => !!(t && !t.none && (t.weight || 0) > 0 && t.weight <= 55);
  const intakeFits = (b) => !heavyIntake(b.intake) || allowsHeavyIntake(b.turbo);

  /** Garage HP: parts HP plus the turbo's HP stat (rated at the turbo's max psi). */
  function garageHp(spec) {
    const turboHp = spec.turboPsiMax ? Math.min(4000, Math.max(0, Math.round((spec.turboPsiMax - 3) * 0.1360544217687075 * spec.power * 0.55))) : 0;
    return spec.power + turboHp;
  }

  /** The game's class rating (garage grip counts slick tires: +350; ride height assumed stock). */
  function classRating(spec, tireGrip = 350, rideHeight = spec.rideHeight ?? 0) {
    return Math.round(garageHp(spec) * 0.26 + (spec.redline - 7000) * 0.057 + spec.nos * 0.15 + (spec.grip + tireGrip) * 0.0095 + Math.max(-1, Math.min(4, rideHeight)) * 2);
  }

  function cost(car, b, includeCar, ownedCarId) {
    let c = includeCar && car.id !== ownedCarId ? car.price || 0 : 0;
    for (const s of SLOTS) if (b[s] && !b[s].none) c += b[s].price || 0;
    return c;
  }

  /* -------------------------------------------------------------- candidates */

  // what "better" means per slot (all bigger-is-better), plus weight and price (smaller is better)
  const PERF = {
    engine: (p) => [p.vtec ? p.vtec.above : p.hp || 0, p.rev || 0],
    turbo: (p) => [p.psi || 0, p.bigTurbo ? 0 : 1],
    intercooler: (p) => [p.hp || 0], intake: (p) => [p.hp || 0], pistons: (p) => [p.hp || 0], exhaust: (p) => [p.hp || 0],
    nos: (p) => [p.shot || 0],
    ecu: (p) => [p.rev || 0, p.launchControl ? 1 : 0],
  };

  /** Keep only parts that aren't beaten on every count by another allowed part. */
  function paretoParts(list, slot, usePrice, classCap) {
    // under a class cap a weaker part can be the right choice (class rises with hp, boost, revs and nitrous)
    const vec = (p) => { const perf = PERF[slot](p); return [...perf, ...(classCap ? perf.map((x) => -x) : []), -(p.weight || 0), usePrice ? -(p.price || 0) : 0]; };
    const out = [];
    for (const p of list) {
      const v = vec(p);
      const dominated = list.some((q) => {
        if (q === p) return false;
        const w = vec(q);
        let ge = true, gt = false;
        for (let i = 0; i < v.length; i++) { if (w[i] < v[i]) ge = false; if (w[i] > v[i]) gt = true; }
        return ge && gt;
      });
      // drop exact duplicates (same stats, e.g. colour variants) except the cheapest
      if (!dominated && !out.some((q) => vec(q).every((x, i) => x === v[i]))) out.push(p);
    }
    return out;
  }

  const partKey = (slot, p) => slot + '#' + p.id + '#' + p.name;

  function allowedParts(db, slot, R) {
    const owned = R.owned ? new Set(R.owned) : null;
    const isOwned = (p) => !!(owned && owned.has(partKey(slot, p)));
    let list = db.parts[slot] || [];
    if (owned && R.ownedMode === 'only') list = list.filter(isOwned);
    // parts you own are free and allowed even if they're crate items or over a price cap
    if (owned && R.ownedMode !== 'ignore') list = list.map((p) => (isOwned(p) ? { ...p, price: 0, owned: true } : p));
    list = list.filter((p) => p.owned || !(R.shopOnly && !p.inShop));
    if (R.maxPartPrice != null) list = list.filter((p) => p.owned || (p.price || 0) <= R.maxPartPrice);
    if (R.exclude) list = list.filter((p) => !R.exclude.includes(slot + ':' + p.name));
    if (slot === 'nos' && R.noNitrous) list = [];
    if (slot === 'engine' && R.noSwap) list = [];
    if (slot === 'turbo' && R.induction === 'na') list = [];
    if (slot === 'turbo' && R.induction === 'turbo') list = list.filter((p) => !p.supercharger);
    if (slot === 'turbo' && R.induction === 'supercharger') list = list.filter((p) => p.supercharger);
    // cheapest copy of identical parts first, so de-duplication keeps it
    list = list.slice().sort((a, b) => (a.price || 0) - (b.price || 0));
    const usePrice = R.budget != null, classCap = R.maxClass != null || R.targetClass != null || R.minClassSoft != null;
    const pruned = paretoParts(list, slot, usePrice, classCap);
    const withNone = [NONE(slot), ...pruned];
    // "none" only makes sense when something forbids every option, or for budget and class-capped builds
    return usePrice || classCap || pruned.length === 0 || slot === 'engine' ? withNone : pruned;
  }

  /* ---------------------------------------------------------------- scoring */

  function makeModelCar(spec) {
    return P.makeCar({ redline: spec.redline, power: spec.power, weight: spec.weight, liter: spec.liter,
      boostMax: spec.boostMax, grip: spec.grip, awd: spec.awd, nos: spec.nos, bigTurbo: spec.bigTurbo, vtec: spec.vtec, rideHeight: spec.rideHeight ?? 0 });
  }

  function raceOpts(spec, R) {
    // AWD can't do a burnout, so it neutral-launches (rev on the limiter in N, into 1st on the green);
    // 2WD does a burnout to warm the tires and clutch-launches against launch control.
    const neutral = (R.launch ?? (spec.awd ? 'neutral' : 'clutch')) === 'neutral';
    return {
      track: R.track || 'quarter', shift: 'auto', neutral,
      tireHeat: neutral ? 1 : (spec.awd ? 86 / 180 : (R.tireHeat ?? 1)), minShiftGap: R.minShiftGap ?? 0.2,
      // nitrous pressed ~1.7 s before the green is already at full strength when the lights drop
      nosAt: spec.nos ? (R.nosAt ?? -1.7) : null,
      launchRpm: neutral ? spec.redline - 200 : spec.launchControl ? Math.max(5000, spec.redline - 700) : spec.redline - 300,
      startX: neutral ? 749.9 : 751.6, // where the car actually sits when staged (after a burnout: 751.6)
      drafting: R.drafting ?? 0,
    };
  }

  const score = (res, track) => (track === 'top' ? -res.topMph : res.et ?? 1e9);

  /** Quick estimate: a sensible gear ladder with a coarse final-drive search. */
  function quickEval(spec, R) {
    const car = makeModelCar(spec);
    const o = raceOpts(spec, R);
    let best = null;
    for (const e1 of o.track === 'top' ? [2.4] : [1.4, 1.8, 2.4, 3.2]) {
      const effs = [e1]; for (let i = 1; i < 6; i++) effs.push(effs[i - 1] * 0.78);
      const t = P.tuneFromEffective(effs, 3.55);
      for (const fd of [2.2, 3.0, 3.8, 4.6]) {
        const res = P.simulate(car, { ratios: t.ratios, fd }, o);
        const sc = score(res, o.track);
        if (!best || sc < best.sc) best = { sc, res };
      }
    }
    return best;
  }

  /** Full evaluation: the auto-tuner on this build. */
  function fullEval(spec, R) {
    const car = makeModelCar(spec);
    const o = raceOpts(spec, R);
    if (R.joint !== false) {
      // gears and launch control together: the best gears depend on where the clutch drops
      const j = P.optimizeWithLaunch(car, { ...o, restarts: R.restarts ?? 8 }, { launchControl: !!spec.launchControl });
      return { sc: score(j.result, o.track), res: j.result, tune: j.tune, opts: j.opts, launch: j.launch };
    }
    const opt = P.optimize(car, { ...o, restarts: R.restarts ?? 8 });
    let res = opt.result, opts = o, launch = null;
    // builds with a launch-control ECU: find the best setting and race with it
    if (spec.launchControl && o.track !== 'top') {
      launch = P.bestLaunch(car, opt.tune, o);
      if (launch && launch.gain > 0.001) { opts = { ...o, launchRpm: launch.rpm - 300 }; res = P.simulate(car, opt.tune, opts); }
    }
    return { sc: score(res, o.track), res, tune: opt.tune, opts, launch };
  }

  /* ----------------------------------------------------------------- search */

  /**
   * plan(db, restrictions) → ranked builds.
   * restrictions: { track, carId | carIds, drive ('rwd'|'fwd'|'awd'), budget, includeCarPrice,
   *   shopOnly, maxPartPrice, noNitrous, noSwap, induction ('any'|'na'|'turbo'|'supercharger'),
   *   maxClass, maxWeight, exclude: ['slot:name'], tireHeat, minShiftGap, nosAt, top (results) }
   */
  // class letters: each covers 100 points, frame = floor((class - 1) / 100) in the game's badge sprite
  const CLASS_LETTERS = ['A', 'B', 'C', 'D', 'F', 'S', 'R', 'R1', 'R2', 'X'];
  const classLetter = (n) => (n == null || !Number.isFinite(+n) ? null : CLASS_LETTERS[Math.max(0, Math.min(9, Math.floor((Math.round(+n) - 1) / 100)))]);

  function plan(db, R = {}, progress) {
    const track = R.track || 'quarter';
    // target class letter: the quickest build that stays inside that letter's 100-point band
    if (R.targetLetter && CLASS_LETTERS.includes(R.targetLetter)) {
      const i = CLASS_LETTERS.indexOf(R.targetLetter), lo = i * 100 + 1, hi = i === 9 ? Infinity : (i + 1) * 100;
      R = { ...R, maxClass: hi === Infinity ? R.maxClass : R.maxClass == null ? hi : Math.min(R.maxClass, hi), minClassSoft: lo };
    }
    // target class number: aim at it, allowing a little slack that never crosses into the next letter
    if (R.targetClass != null) {
      const t = Math.round(R.targetClass), slack = R.classSlack ?? 10;
      const letterTop = t <= 900 ? Math.ceil(Math.max(t, 1) / 100) * 100 : Infinity;
      const hi = Math.min(t + slack, letterTop);
      R = { ...R, maxClass: R.maxClass == null ? hi : Math.min(R.maxClass, hi), minClassSoft: t - slack };
    }
    let cars = db.cars.filter((c) => c.weight && c.hp && c.rev);
    if (R.carId != null) cars = cars.filter((c) => c.id === R.carId);
    if (R.carIds) cars = cars.filter((c) => R.carIds.includes(c.id));
    if (R.drive) cars = cars.filter((c) => c.drive === R.drive);
    if (R.region) cars = cars.filter((c) => c.region === R.region);
    if (R.includeCarPrice && R.budget != null) cars = cars.filter((c) => c.id === R.myCarId || (c.price != null && c.price <= R.budget));

    const cand = Object.fromEntries(SLOTS.map((s) => [s, allowedParts(db, s, R)]));
    const okBuild = (car, b, spec) =>
      intakeFits(b) &&
      (R.budget == null || cost(car, b, R.includeCarPrice, R.myCarId) <= R.budget) &&
      (R.maxClass == null || classRating(spec) <= R.maxClass) &&
      (R.maxWeight == null || spec.weight <= R.maxWeight);

    // greedy start per car: the best-performing allowed part in each slot that still fits
    const ordered = ['engine', 'turbo', 'nos', 'ecu', 'pistons', 'intercooler', 'exhaust', 'intake'];
    const evalCache = new Map();
    const keyOf = (car, b) => car.id + '|' + SLOTS.map((s) => (b[s] ? b[s].name + '#' + (b[s].id ?? '') : '-')).join('|');
    const quick = (car, b) => {
      const k = keyOf(car, b);
      if (evalCache.has(k)) return evalCache.get(k);
      const spec = buildSpec(car, b);
      const r = okBuild(car, b, spec) ? { ...quickEval(spec, R), spec } : null;
      evalCache.set(k, r);
      return r;
    };

    // the same estimate ignoring budget, class and weight limits: how good an unaffordable upgrade would be
    const rawCache = new Map();
    const quickRaw = (car, b) => {
      const k = keyOf(car, b);
      if (rawCache.has(k)) return rawCache.get(k);
      const spec = buildSpec(car, b);
      const r = intakeFits(b) ? { ...quickEval(spec, R), spec } : null;
      rawCache.set(k, r);
      return r;
    };
    const limited = R.budget != null || R.maxClass != null || R.maxWeight != null;

    // stand-in for slots not chosen yet: the strongest part, or the cheapest when on a budget
    const strongest = (slot) => cand[slot].reduce((a, p) => (PERF[slot](p)[0] > PERF[slot](a)[0] ? p : a), cand[slot][0]);
    const fill = Object.fromEntries(SLOTS.map((s) => [s, R.budget != null || R.maxClass != null || R.maxWeight != null ? cand[s][0] : strongest(s)]));
    // with a class cap, pick from more finalists so near-target builds aren't crowded out

    // fill unchosen slots with stand-ins; if the stand-in intake can't fit this turbo, use the best one that can
    const lightIntake = cand.intake.filter((p) => !heavyIntake(p)).reduce((a, p) => (!a || (R.budget != null ? (p.price || 0) < (a.price || 0) : PERF.intake(p)[0] > PERF.intake(a)[0]) ? p : a), null);
    const fillIn = (full) => {
      const intakeChosen = !!full.intake;
      for (const s of ordered) if (!full[s]) full[s] = fill[s];
      if (!intakeChosen && !intakeFits(full) && lightIntake) full.intake = lightIntake;
      return full;
    };
    // 0) pre-screen: score every car with a greedy build and keep the most promising ones
    if (cars.length > (R.screen ?? 20)) {
      const greedy = (car) => {
        let b = {};
        for (const slot of ordered) {
          let bestP = null, bestSc = Infinity;
          for (const p of cand[slot]) {
            const full = { ...b, [slot]: p };
            fillIn(full);
            const r = quick(car, full);
            if (r && r.sc < bestSc) { bestSc = r.sc; bestP = p; }
          }
          if (!bestP) return Infinity;
          b[slot] = bestP;
        }
        const r = quick(car, b); return r ? r.sc : Infinity;
      };
      const ranked = cars.map((car, i) => { if (progress) progress(i / cars.length * 0.3, `Screening car ${i + 1} of ${cars.length}`); return { car, sc: greedy(car) }; })
        .filter((x) => Number.isFinite(x.sc)).sort((a, b) => a.sc - b.sc);
      cars = ranked.slice(0, R.screen ?? 14).map((x) => x.car);
    }

    // 1) beam search over slots, per car
    const beamWidth = R.beam ?? (cars.length > 1 ? 2 : 5);
    let pool = [];
    cars.forEach((car, ci) => {
      let beam = [{ b: {}, sc: 0 }];
      for (const slot of ordered) {
        const next = [];
        for (const st of beam) for (const p of cand[slot]) {
          const b = { ...st.b, [slot]: p };
          // fill unchosen slots with their strongest allowed option for a fair partial score
          const full = { ...b };
          fillIn(full);
          const r = quick(car, full);
          if (r) next.push({ b, sc: r.sc });
        }
        next.sort((x, y) => x.sc - y.sc);
        // keep the best few for every engine choice, so an expensive engine can't crowd out the rest
        const perEngine = new Map(); beam = [];
        for (const st of next) {
          const k = st.b.engine ? st.b.engine.name : '';
          const c = perEngine.get(k) || 0;
          if (c < beamWidth) { perEngine.set(k, c + 1); beam.push(st); }
        }
        if (!beam.length) break;
      }
      for (const st of beam) pool.push({ car, b: st.b, sc: st.sc });
      if (progress) progress(0.3 + (ci + 1) / cars.length * 0.4, `Searching parts for car ${ci + 1} of ${cars.length}`);
    });

    // 1b) improve each car's best builds by swapping one part at a time (fixes greedy budget choices)
    const improve = (car, b) => {
      let cur = { ...b }; for (const s2 of ordered) if (!cur[s2]) cur[s2] = cand[s2][0];
      if (!intakeFits(cur) && lightIntake) cur.intake = lightIntake;
      let best = quick(car, cur); if (!best) return null;
      for (let pass = 0; pass < 4; pass++) {
        let changed = false;
        for (const s2 of ordered) for (const p of cand[s2]) {
          if (p === cur[s2]) continue;
          const t = { ...cur, [s2]: p }; const r = quick(car, t);
          if (r && r.sc < best.sc - 1e-9) { cur = t; best = r; changed = true; }
        }
        // trade: an upgrade that doesn't fit the budget or class on its own, paid for by a change in another slot
        if (!changed && limited && R.trade !== false) {
          for (const sa of ordered) {
            if (changed) break;
            const ups = cand[sa].filter((p) => p !== cur[sa]).map((p) => ({ p, r: quickRaw(car, { ...cur, [sa]: p }) }))
              .filter((x) => x.r && x.r.sc < best.sc - 1e-9).sort((x, y) => x.r.sc - y.r.sc).slice(0, R.tradeAlts ?? 4);
            for (const { p: pa } of ups) for (const sb of ordered) {
              if (sb === sa) continue;
              for (const pb of cand[sb]) {
                if (pb === cur[sb]) continue;
                const t = { ...cur, [sa]: pa, [sb]: pb }; const r = quick(car, t);
                if (r && r.sc < best.sc - 1e-9) { cur = t; best = r; changed = true; }
              }
            }
          }
        }
        if (!changed) break;
      }
      return { car, b: cur, sc: best.sc };
    };
    const byCar = new Map();
    for (const p of pool) if (!byCar.has(p.car.id) || p.sc < byCar.get(p.car.id).sc) byCar.set(p.car.id, p);
    const topCars = [...byCar.values()].sort((x, y) => x.sc - y.sc).slice(0, R.improveCars ?? 8);
    topCars.forEach((p, i) => {
      const r = improve(p.car, p.b); if (r) pool.push(r);
      if (progress) progress(0.7 + 0.05 * (i + 1) / topCars.length, 'Refining part choices');
    });

    // 2) keep the best few per car, then the best overall
    pool.sort((x, y) => x.sc - y.sc);
    const perCar = new Map(); const finalists = [];
    const seen = new Set();
    for (const p of pool) {
      const key = keyOf(p.car, p.b); if (seen.has(key)) continue; seen.add(key);
      const n = perCar.get(p.car.id) || 0;
      if (n >= (R.perCar ?? 4)) continue;
      perCar.set(p.car.id, n + 1); finalists.push(p);
      if (finalists.length >= (R.finalists ?? 16)) break;
    }

    // 3) full auto-tuned simulation of the finalists
    const results = finalists.map((f, i) => {
      const spec = buildSpec(f.car, f.b);
      const full = fullEval(spec, R);
      if (progress) progress(0.7 + 0.3 * (i + 1) / finalists.length, `Tuning finalist ${i + 1} of ${finalists.length}`);
      return { car: f.car, parts: f.b, spec, classRating: classRating(spec), cost: cost(f.car, f.b, R.includeCarPrice, R.myCarId), ...full };
    });
    // with a target class, builds that land near it come first
    const near = (r) => (R.minClassSoft == null || r.classRating >= R.minClassSoft ? 0 : 1);
    results.sort((x, y) => near(x) - near(y) || x.sc - y.sc);
    // the top few get a deeper gear search (it rarely moves more than a few ms, but those are the ones you'll race)
    const deep = R.refine ?? 5;
    for (let i = 0; i < Math.min(deep, results.length); i++) {
      const r = results[i], again = fullEval(r.spec, { ...R, restarts: R.refineRestarts ?? 24 });
      if (again.sc < r.sc - 1e-9) results[i] = { ...r, ...again };
      if (progress) progress(1, 'Polishing the best tunes');
    }
    results.sort((x, y) => near(x) - near(y) || x.sc - y.sc);
    return { results: results.slice(0, R.top ?? 10), evaluated: evalCache.size, candidates: Object.fromEntries(SLOTS.map((s) => [s, cand[s].length])) };
  }

  const api = { SLOTS, intakeFits, heavyIntake, allowsHeavyIntake, fullEval, CLASS_LETTERS, classLetter, partKey, buildSpec, classRating, garageHp, cost, plan, allowedParts, makeModelCar, raceOpts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PCRPlanner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
