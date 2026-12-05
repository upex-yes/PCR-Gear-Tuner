/*
 * PCR Gear Tuner — Pixel Car Racer drivetrain & drag-race model.
 *
 * Every formula and constant here was read out of the game's own race code
 * (ob_car Step/Begin-Step events). See docs/GAME_PHYSICS.md for the derivation.
 * Units follow the game: "xspeed" is the internal speed (MPH on the HUD = 2 × xspeed),
 * distance is in track units (1 mile = 60,000), and the game runs at 30 frames/second.
 */
(function (root) {
  'use strict';

  const FPS = 30;
  const UNITS_PER_MILE = 60000;
  const TRACKS = {
    quarter: { id: 'quarter', label: '¼ mile', units: 15000 },
    half: { id: 'half', label: '½ mile', units: 30000 },
    mile: { id: 'mile', label: '1 mile', units: 60000 },
    top: { id: 'top', label: 'Top speed', units: Infinity },
  };
  const GEAR_MIN = [0.5, 0.25, 0.05, 0.01, 0.01, 0.01]; // per-gear floor on the effective ratio
  const GEAR_MAX = 6;
  const RATIO_LIMITS = { min: 0, max: 4, step: 0.01 }; // in-game tuning sliders
  const FD_LIMITS = { min: 0, max: 5, step: 0.01 };
  const IDLE_RPM = 800;
  const GAS_RPM = 500; // added to RPM while the throttle is held
  const DEFAULT_TUNE = { ratios: [3.25, 1.894, 1.259, 0.937, 0.671, 0.525], fd: 3.55 };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  // GameMaker's "approach" used for every smoothed value: lerp, snapping once within 0.01.
  const approach = (cur, target, t) => (Math.abs(cur - target) - 0.01 <= 0 ? target : lerp(cur, target, t));

  /** Final-drive multiplier. Anything above ~5.31 is wasted (capped at 1.5×). */
  function fdFactor(fd) { return clamp((fd + 0.01) / 3.55, 0.01, 1.5); }

  /** Ratio the physics actually uses for gear i (0-based). */
  function effectiveRatio(ratio, i, fd) { return clamp(ratio * fdFactor(fd), GEAR_MIN[i] ?? 0.01, GEAR_MAX); }

  /** Steady-throttle RPM ↔ speed. gasRpm is 500 with the throttle held, 0 just after a shift. */
  function rpmAt(mph, eff, gasRpm = GAS_RPM) { return (mph / 4) * eff * 180 + IDLE_RPM + gasRpm; }
  function mphAt(rpm, eff, gasRpm = GAS_RPM) { return eff > 0 ? Math.max(0, (rpm - IDLE_RPM - gasRpm) * 4 / (180 * eff)) : 0; }

  /* ------------------------------------------------------------------ engine */

  function boostHp(car, rpm, boost) {
    if (!car.boostMax) return 0;
    const b = clamp(boost - 3, 0, car.boostMax);
    return b * 0.1360544217687075 * car.power * clamp(Math.abs(rpm) / (car.redline + 500), 0, 1) * 0.5;
  }

  /** The game's HP / TQ curves and the per-frame drive force ("hp") derived from them. */
  function engineAt(car, rpm, boost = car.boostMax) {
    const r = Math.max(Math.abs(rpm), 1);
    const R = car.redline;
    const bhp = boostHp(car, r, boost);
    const cp = car.power + bhp;
    const f = r / (R - 100);
    const HP = (cp * f * (r / 5252) - (clamp(r - (R - R * 0.13), 1, 2000) / 2000) * (cp * f)) * 0.85;
    const TQ = HP * (5252 / r) - (clamp(r - 5352, 0, 2000) / 3500) * (cp * f) * 0.25
      + cp * (1 - clamp(r / 5252, 0, 1)) * car.liter;
    const drive = Math.abs(Math.abs(HP) / 5252 + Math.abs(TQ + bhp * 0.5) / 5252) * 0.7;
    return { HP, TQ, drive, carPower: cp };
  }

  /** Dyno sweep, like the in-game dyno (4th gear at 1.00). */
  function dyno(car, step = 25) {
    const pts = [];
    let peakHp = { v: -Infinity, rpm: 0 }, peakTq = { v: -Infinity, rpm: 0 };
    for (let r = 1000; r <= car.redline; r += step) {
      const e = engineAt(car, r);
      pts.push({ rpm: r, hp: e.HP, tq: e.TQ, drive: e.drive });
      if (e.HP > peakHp.v) peakHp = { v: e.HP, rpm: r };
      if (e.TQ > peakTq.v) peakTq = { v: e.TQ, rpm: r };
    }
    return { pts, peakHp, peakTq };
  }

  /**
   * Build a car from what the player can read in-game.
   * redline: rev limiter seen on the dyno; peakHp: dyno peak; weight: lbs;
   * displacement: litres (game stores litres/10); boostMax: turbo psi (0 = NA).
   */
  function makeCar({ redline, peakHp, weight, displacement = 3.0, boostMax = 0, rideHeight = 0, grip = 1300, awd = false }) {
    const car = { redline, weight, liter: displacement / 10, boostMax, power: 1, rideHeight, grip, awd };
    // HP is linear in base power, so scale a unit-power engine to hit the dyno peak.
    const unit = dyno(car).peakHp.v;
    car.power = unit > 0 ? peakHp / unit : 0;
    const d = dyno(car);
    car.peakHpRpm = d.peakHp.rpm;
    car.peakTq = d.peakTq.v;
    car.peakTqRpm = d.peakTq.rpm;
    // Aerodynamic ceiling (internal units; ×2 for MPH).
    car.maxXspeed = Math.round(((redline - 800) / 180) / 0.75) * 1.6
      + (car.power + boostMax * 54) * 0.01 + clamp(rideHeight, -1, 4) * 0.63;
    car.weightToPower = clamp((3000 / Math.max(weight, 1)) * 0.5 + 0.5, 0.5, 1.2);
    return car;
  }

  /* -------------------------------------------------------------- simulation */

  /**
   * Simulate a full-throttle pass frame by frame.
   * tune: { ratios: [6], fd }
   * opts: { track: 'quarter'|'half'|'mile'|'top', shift: 'auto' | number | number[],
   *         launchRpm, warmTires (default true) or tireHeat 0..1, minShiftGap (s, default 0.3), maxFrames, trace }
   */
  function simulate(car, tune, opts = {}) {
    const track = TRACKS[opts.track || 'quarter'];
    const n = tune.ratios.length;
    const eff = tune.ratios.map((r, i) => effectiveRatio(r, i, tune.fd));
    const gear = eff.slice(); // live copy; the shift "bog" temporarily lowers an entry
    const shiftAt = (g) => {
      if (opts.shift === 'auto' || opts.shift == null) return null;
      return Array.isArray(opts.shift) ? opts.shift[g] : opts.shift;
    };
    const maxFrames = opts.maxFrames || (track.units === Infinity ? FPS * 120 : FPS * 90);
    const launchRpm = clamp(opts.launchRpm ?? car.redline - 300, IDLE_RPM, car.redline);

    let v = 0, x = 0, g = 0, frame = 0;
    let gasRpm = GAS_RPM, curGas = GAS_RPM;
    let boost = car.boostMax, boostSet = car.boostMax;
    let rpm = IDLE_RPM + curGas;
    // Launch: revving in neutral stores RPM/90000 of extra push, applied for 10 frames in 1st.
    let powerCx = launchRpm / 90000, curPowerCx = 0, powerCount = 0;
    let slip = 0, gearO = 0, bogS = 0, curBog = 0;

    // ---- Clutch-drop launch (ob_car Step, "launch" block)
    // Tire heat factor: ~1 after a burnout, ~0 on cold tires (AWD always counts as 1).
    // tire_heat runs 60..275; factor = heat/180 up to 180, then falls off. Cold tires (60) → 1/3.
    const heat = car.awd ? 1 : clamp(opts.tireHeat ?? (opts.warmTires === false ? 1 / 3 : 1), 0, 1);
    const le = engineAt(car, launchRpm, boost);
    const gripTerm = 0.5 + clamp((car.grip / 1500) * 0.5, 0, 0.5);
    const rpmTerm = 1 - clamp(launchRpm / 4000, 0, 1);
    // traction target (wheel_spin) and the surface grip (no_traction), both 0..1
    let ws = clamp(gripTerm * clamp(1 - ((le.HP + le.TQ) * 0.5 - 80) * 0.0007, 0.3, 1) * heat + rpmTerm, 0, 1);
    let nt = clamp(gripTerm * clamp(1 - ((le.HP + le.TQ) * 2 - 80) * 0.0007, 0.3, 1) * heat + rpmTerm, 0, 1);
    let tract = 1; // current_car_xpos: eases toward ws
    let tus = 0.5; // traction_update_speed
    // the instant kick: drive × round(RPM/200, max 40) × heat
    v = le.drive * Math.round(clamp(launchRpm / 200, 0.5, 40)) * clamp(heat + 0.1, 0.1, 1);
    const launchKick = v;
    rpm = Math.round((v / 2) * gear[0] * 180 + IDLE_RPM + curGas);
    const firstEff = eff[0];
    const minGapFrames = Math.round((opts.minShiftGap ?? 0.3) * FPS); // human shift reaction
    let lastShift = 0;
    const gasRate = clamp(car.power * 0.0007, 0.2, 0.8);
    const shifts = [];
    const trace = opts.trace ? [] : null;
    let finishT = null, peakV = 0, stallFrames = 0, limiterFramesTop = 0;
    const reach = []; // first time (s) each whole MPH was reached

    while (frame < maxFrames) {
      // ---- Begin step: smoothed values
      curPowerCx = approach(curPowerCx, powerCx, 0.5);
      curGas = approach(curGas, gasRpm, gasRate);
      boost = approach(boost, boostSet, 0.8);
      curBog = approach(curBog, bogS, 0.5);
      tract = approach(tract, ws, clamp(tus, 0, 1));

      // ---- Step: drive force from last frame's RPM
      const e = engineAt(car, rpm, boost);
      // launch push lasts 10 frames (the game counts them in 1st; we count in any gear so
      // instant auto-shifts can't carry it forever)
      if (powerCx > 0) { powerCount++; if (powerCount > 10) { powerCx = 0; powerCount = 0; } }
      const wind = tract >= 1 ? clamp(1 - v / car.maxXspeed, 0, 1) : 1;
      v = clamp(v, -35, 200);
      let runAcc = (0.1 + e.drive) * wind * car.weightToPower;
      if (rpm >= car.redline) { runAcc = 0; if (g === n - 1) limiterFramesTop++; } // limiter: no drive
      // ---- traction recovery (wheel_spin / no_traction)
      tus = 1 - clamp((rpm / 7000) * 2, 0, 1) + 0.05;
      if (g === 0 || car.awd) {
        if (car.awd || firstEff < 2.5) {
          ws = clamp(ws + 0.01, 0, 1);
          if (nt < 1) nt += 0.0007;
          if (tract < 1) tract += 0.005;
        }
        if (rpm > 4000 && g === 0 && (!car.awd || firstEff >= 2.5)) {
          ws = clamp(ws + 0.01 / (1 - clamp(rpm / 10800, 0.01, 1)), 0, 1);
          if (nt < 0.2 && tract > 0.5) tract -= 0.005;
        }
      } else {
        ws = clamp(ws + 0.05, 0, 1);
        if (tract < 1) tract = Math.min(1, tract + 0.01);
      }
      if (v > 90) ws = 1;
      if (nt < 1) nt = clamp(nt + 0.02, 0, 1);

      v += (runAcc + curPowerCx) * gear[g];
      x += v * clamp(tract, 0, 1) * clamp(nt, 0, 1);
      frame++;

      // turbo spool (boost drops to 10% on each shift, then rebuilds)
      if (car.boostMax) boostSet = clamp(boostSet + 0.8 + clamp(rpm * 0.0001, 0, 1) - 1, 0, car.boostMax);

      // ---- shift "bog" recovery (clutch_slip state machine)
      if (slip === 2) { bogS = gearO; gear[g] = curBog; if (Math.abs(gear[g] - gearO) < 1e-9) slip = 0; }

      // ---- End of step: RPM from road speed
      rpm = Math.round((v / 2) * gear[g] * 180 + IDLE_RPM + curGas);
      peakV = Math.max(peakV, v);
      for (let m = reach.length; m <= Math.floor(v * 2); m++) reach[m] = frame / FPS;

      if (trace) trace.push({ t: frame / FPS, mph: v * 2, rpm: Math.min(rpm, car.redline), gear: g + 1, x });

      // finish line: game interpolates the last frame
      if (x + v >= track.units && finishT === null) {
        const frac = v > 0 ? clamp((track.units - x) / v, 0, 1) : 0;
        finishT = (frame + frac) / FPS;
        break;
      }

      // ---- shifting
      if (g < n - 1 && frame - lastShift >= minGapFrames) {
        const target = shiftAt(g);
        let doShift;
        if (target == null) {
          // shift as soon as the next gear pulls harder (or at the limiter)
          const nextRpm = Math.round((v / 2) * eff[g + 1] * 180 + IDLE_RPM);
          const now = (0.1 + e.drive) * gear[g];
          const nxt = (0.1 + engineAt(car, nextRpm, boost * 0.1).drive) * eff[g + 1];
          doShift = rpm >= car.redline - 25 || nxt >= now;
        } else {
          doShift = rpm >= Math.min(target, car.redline);
        }
        if (doShift) {
          shifts.push({ from: g + 1, t: frame / FPS, rpm: Math.min(rpm, car.redline), mph: v * 2 });
          lastShift = frame;
          gear[g] = eff[g];
          g++;
          gasRpm = GAS_RPM; curGas = 0; boostSet *= 0.1; boost = Math.min(boost, boostSet + (boost - boostSet) * 0.2);
          // bog: lowers the new gear's ratio by up to 0.3 when shifting under ~6,700 RPM
          gearO = gear[g];
          const bog = clamp(1 - rpm * 0.00015, 0, 0.3);
          gear[g] = gearO - bog; curBog = gear[g]; bogS = gear[g]; slip = bog > 0 ? 2 : 0;
          rpm = Math.round((v / 2) * gear[g] * 180 + IDLE_RPM + curGas);
        }
      }

      // top-speed runs end once the car stops gaining speed
      if (track.units === Infinity) {
        if (v <= peakV + 1e-4 && runAcc * gear[g] < 1e-4 && g === n - 1) { if (++stallFrames > FPS) break; }
        else stallFrames = 0;
      }
    }

    return {
      track: track.id,
      et: finishT,
      trap: v * 2,
      topMph: peakV * 2,
      frames: frame,
      shifts,
      trace,
      finishedGear: g + 1,
      finishRpm: Math.min(rpm, car.redline),
      hitLimiter: rpm >= car.redline,
      limiterFramesTop,
      reach,
      launchKickMph: launchKick * 2,
      timeTo: (mph) => reach[Math.max(0, Math.ceil(mph))] ?? null,
    };
  }

  /* ---------------------------------------------------------------- planning */

  /** Fit a tune from effective (physics) ratios: choose FD so ratios stay within sliders. */
  function tuneFromEffective(effs, fd) {
    const f = fdFactor(fd);
    return { fd: round2(fd), ratios: effs.map((e) => clamp(round2(e / f), RATIO_LIMITS.min, RATIO_LIMITS.max)) };
  }
  const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

  /** Geometric ladder: each gear = previous × (after / before). */
  function geometric(first, shiftRpm, afterRpm, n = 6) {
    const k = afterRpm / shiftRpm;
    const out = [round2(first)];
    for (let i = 1; i < n; i++) out.push(round2(out[i - 1] * k));
    return out;
  }

  /**
   * Speed-based ladder that keeps every shift landing at the same post-shift RPM
   * in the game's own RPM model (accounts for the 1,300 RPM offset).
   */
  function ladder(first, shiftRpm, afterRpm, n = 6) {
    const base = IDLE_RPM + GAS_RPM; // steady-throttle RPM = 45·ratio·mph + 1300
    const k = Math.max(afterRpm - base, 1) / Math.max(shiftRpm - base, 1);
    const out = [round2(first)];
    for (let i = 1; i < n; i++) out.push(round2(out[i - 1] * k));
    return out;
  }

  /** FD that puts top gear at `rpm` exactly at `mph` (steady throttle). */
  function fdForSpeed(topRatio, mph, rpm) {
    if (!(mph > 0) || !(topRatio > 0)) return null;
    const eff = ((rpm - IDLE_RPM - GAS_RPM) * 4) / (180 * mph); // needed effective ratio
    const f = eff / topRatio;
    return f * 3.55 - 0.01;
  }

  /**
   * Search for the quickest tune for a track. Optimises 1st gear, gear spacing
   * (with per-gear fine adjustments) and final drive.
   */
  function optimize(car, opts = {}) {
    const track = opts.track || 'quarter';
    const n = opts.gears || 6;
    const shiftRpm = opts.shift === 'auto' || opts.shift == null ? 'auto' : opts.shift;
    // top speed: highest speed first, then the quickest to get within 2 mph of it
    const goal = track === 'top' ? (r) => -Math.floor(r.topMph * 2) * 1000 + (r.timeTo(r.topMph - 2) ?? 999) : (r) => (r.et ?? 1e9);
    const evalTune = (t) => {
      const r = simulate(car, t, { ...opts, track, shift: shiftRpm });
      return { r, score: goal(r) };
    };
    // parameterise in effective-ratio space: e1, spacing k, plus per-gear tweaks
    const build = (p) => {
      const effs = [p[0]];
      for (let i = 1; i < n; i++) effs.push(effs[i - 1] * p[1] * (1 + (p[i + 1] || 0)));
      const fd = clamp(p[n + 1], 0.5, FD_LIMITS.max);
      return tuneFromEffective(effs, fd);
    };
    let best = null;
    const tryP = (p) => {
      const t = build(p);
      // every gear must be at least 3% shorter than the one before
      if (t.ratios.some((x, i) => x <= 0 || (i && x > t.ratios[i - 1] * 0.97))) return null;
      const res = evalTune(t);
      if (!best || res.score < best.score) best = { p: p.slice(), t, ...res };
      return res.score;
    };
    // coarse grid over 1st gear and spacing
    for (let e1 = 0.75; e1 <= 6; e1 += 0.25) {
      for (let k = 0.55; k <= 0.95; k += 0.04) {
        const p = [e1, k]; for (let i = 0; i < n - 1; i++) p.push(0); p.push(3.55);
        tryP(p);
      }
    }
    // coordinate refinement (includes FD, which only matters through the clamps)
    let steps = [0.1, 0.02].concat(Array(n - 1).fill(0.04), [0.25]);
    for (let round = 0; round < 6; round++) {
      let improved = false;
      for (let i = 0; i < best.p.length; i++) {
        for (const dir of [1, -1]) {
          const p = best.p.slice(); p[i] += dir * steps[i];
          const before = best.score;
          tryP(p);
          if (best.score < before - 1e-9) improved = true;
        }
      }
      if (!improved) steps = steps.map((s) => s / 2);
    }
    return { tune: best.t, result: best.r };
  }

  /**
   * "Best final drive": keep the ratios, search the final drive for the quickest run
   * (or, for top-speed runs, the highest top speed reached soonest).
   */
  function fitFinalDrive(car, tune, opts = {}) {
    const track = opts.track || 'quarter';
    const run = (fd) => simulate(car, { ratios: tune.ratios, fd }, { ...opts, track });
    const score = (r) => track === 'top'
      ? -Math.floor(r.topMph * 2) * 1000 + (r.timeTo(r.topMph - 2) ?? 999)
      : (r.et ?? 1e9);
    let best = null;
    const tryFd = (fd) => {
      fd = Math.round(clamp(fd, 0.3, FD_LIMITS.max) * 100) / 100;
      const r = run(fd), sc = score(r);
      if (!best || sc < best.sc - 1e-9) best = { fd, r, sc };
    };
    for (let fd = 0.3; fd <= FD_LIMITS.max + 1e-9; fd += 0.1) tryFd(fd);
    const c = best.fd;
    for (let fd = c - 0.1; fd <= c + 0.1 + 1e-9; fd += 0.01) tryFd(fd);
    return { fd: best.fd, result: best.r, capped: best.fd >= FD_LIMITS.max ? 'high' : best.fd <= 0.3 ? 'low' : null };
  }

  const api = {
    FPS, UNITS_PER_MILE, TRACKS, GEAR_MIN, RATIO_LIMITS, FD_LIMITS, IDLE_RPM, GAS_RPM, DEFAULT_TUNE,
    clamp, round2, fdFactor, effectiveRatio, rpmAt, mphAt, engineAt, dyno, makeCar,
    simulate, geometric, ladder, fdForSpeed, tuneFromEffective, optimize, fitFinalDrive,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PCR = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
