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
  const START_X = 745; // ob_car Create: xpos = 745, so a ¼ mile is really 14,255 units
  const LAUNCH_HOLD = 2, LAUNCH_RAMP = 4; // launch traction ramp, fitted to 31 real runs on 11 cars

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
  function engineAt(car, rpm, boost = car.boostMax, nos = 0) {
    const r = Math.max(Math.abs(rpm), 1);
    const R = car.redline;
    const bhp = boostHp(car, r, boost);
    const f = r / (R - 100);
    const vt = car.vtec && r <= car.vtec.rpm ? -car.vtec.delta : 0; // below VTEC: the lower HP figure
    const cp = car.power + vt + bhp + f * nos; // nitrous scales in with RPM
    const HP = (cp * f * (r / 5252) - (clamp(r - (R - R * 0.13), 1, 2000) / 2000) * (cp * f)) * 0.85;
    const TQ = HP * (5252 / r) - (clamp(r - 5352, 0, 2000) / 3500) * (cp * f) * 0.25
      + cp * (1 - clamp(r / 5252, 0, 1)) * car.liter;
    const drive = Math.abs(Math.abs(HP) / 5252 + Math.abs(TQ + bhp * 0.5 + nos * 0.5) / 5252) * 0.7;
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
  function makeCar({ redline, peakHp, power, weight, displacement = 3.0, liter, boostMax = 0, rideHeight = 0, grip = 1300, awd = false, nos = 0, bigTurbo = false, vtec = null }) {
    const car = { redline, weight, liter: liter ?? displacement / 10, boostMax, power: 1, rideHeight, grip, awd, nos, bigTurbo, vtec: null };
    if (power != null) {
      // built from parts: base HP + bolt-ons (VTEC engines swap their HP figure at a set RPM)
      car.power = power;
      if (vtec) car.vtec = { rpm: vtec.rpm, delta: vtec.above - vtec.below, base: vtec.above };
    } else {
      // HP is linear in base power, so scale a unit-power engine to hit the dyno peak.
      const unit = dyno(car).peakHp.v;
      car.power = unit > 0 ? peakHp / unit : 0;
    }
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
   *         launchRpm, warmTires (default true) or tireHeat 0..1, nosAt (s after launch, null = no NOS), minShiftGap (s, default 0.3),
 *         drafting (0..0.8, street top speed behind another car), maxFrames, trace }
   */
  function simulate(car, tune, opts = {}) {
    const track = TRACKS[opts.track || 'quarter'];
    const n = tune.ratios.length;
    const eff = opts.effOverride ? opts.effOverride.slice() : tune.ratios.map((r, i) => effectiveRatio(r, i, tune.fd));
    const gear = eff.slice(); // live copy; the shift "bog" temporarily lowers an entry
    const shiftAt = (g) => {
      if (opts.shift === 'auto' || opts.shift == null) return null;
      return Array.isArray(opts.shift) ? opts.shift[g] : opts.shift;
    };
    const maxFrames = opts.maxFrames || (track.units === Infinity ? FPS * 120 : FPS * 90);
    const launchRpm = clamp(opts.launchRpm ?? car.redline - 300, IDLE_RPM, car.redline);

    // the car starts at xpos 745 (755 in the other lane); the finish line is at the track length
    let v = 0, x = track.units === Infinity ? 0 : (opts.startX ?? START_X), g = 0, frame = 0;
    let gasRpm = GAS_RPM, curGas = GAS_RPM;
    let boost = car.boostMax, boostSet = car.boostMax;
    let rpm = IDLE_RPM + curGas;
    // Launch: revving in neutral stores RPM/90000 of extra push, applied for 10 frames in 1st.
    let powerCx = launchRpm / 90000, curPowerCx = 0, powerCount = 0;
    let slip = 0, gearO = 0, bogS = 0, curBog = 0;

    // ---- Clutch-drop launch (ob_car Step, "launch" block)
    // Tire heat factor: ~1 after a burnout, ~0 on cold tires (AWD always counts as 1).
    // tire_heat runs 60..275; factor = heat/180 up to 180, then falls off. Cold tires (60) → 1/3.
    // tireHeat = tire_heat / 180 (values over 1 = hotter than 180). The kick uses min(1, heat/180); the starting grip
    // peaks at 180 and falls off either side: 1 − |heat − 180| / 180 (logged on 34 clutch launches, 182 to 199 heat).
    // The game's AWD override compares "AWD" while its drivetrain strings are "awd", so it likely never fires: an AWD
    // clutch drop launches on the tires it has (no burnout: about 86 heat; Nismo in the game: cold clutch 6.48 s,
    // neutral 6.195 s). A neutral drop's kick ignores tire heat, so AWD neutral launches keep 1.
    const heatRaw = car.awd && opts.neutral !== false ? 1 : clamp(opts.tireHeat ?? (car.awd ? 86 / 180 : opts.warmTires === false ? 1 / 3 : 1), 0, 2);
    const heat = Math.min(1, heatRaw);
    const gripHeat = opts.gripHeat === false ? heat : heatRaw <= 1 ? heatRaw : Math.max(0, 2 - heatRaw);
    const le = engineAt(car, launchRpm, boost);
    const gripTerm = 0.5 + clamp((car.grip / 1500) * 0.5, 0, 0.5);
    const rpmTerm = 1 - clamp(launchRpm / 4000, 0, 1);
    // traction target (wheel_spin) and the surface grip (no_traction), both 0..1
    let ws = clamp(gripTerm * clamp(1 - ((le.HP + le.TQ) * 0.5 - 80) * 0.0007, 0.3, 1) * heat + rpmTerm, 0, 1);
    let nt = clamp(gripTerm * clamp(1 - ((le.HP + le.TQ) * 2 - 80) * 0.0007, 0.3, 1) * heat + rpmTerm, 0, 1);
    let tract = 1; // current_car_xpos: eases toward ws
    const V5 = opts.v5 !== false; // 4.1 physics (emulator-verified); pass v5:false for the 4.0 model
    // traction_update_speed: set from RPM every frame; at the green it already reflects the launch RPM
    let tus = V5 ? 1 - clamp((launchRpm / 7000) * 2, 0, 1) + 0.05 : 0.5;
    // the instant kick: drive × round(RPM/200, max 40) × heat
    v = le.drive * Math.round(clamp(launchRpm / 200, 0.5, 40)) * clamp(heat + 0.1, 0.1, 1);
    const launchKick = v;
    const drafting = clamp(opts.drafting ?? 0, 0, 0.8); // ob_ai_car sets the player's drafting to clamp(0.8 − gap × 0.0004, 0.002, 0.8)
    // Launch traction ramp (measured, not decoded): after the kick the car holds speed for
    // LAUNCH_HOLD frames, then drive builds to full over LAUNCH_RAMP frames. Shape from two
    // frame-by-frame videos; timing fitted to 31 real runs on 11 cars.
    let launchFrames = 0;
    // Only hard launches spin: scale the hold/ramp by launch output (HP + TQ). Both filmed cars
    // (about 4,800 and 5,300) are at full strength; the taper below 4,500 is an assumption.
    const spin = clamp((le.HP + le.TQ - 1500) / 3000, 0, 1);
    // Less grip, longer to hook up: scale by the decoded launch grip term, relative to the
    // filmed cars (grip 1,200-1,250). An assumption for low-grip cars, neutral for the filmed ones.
    const gripScale = (0.5 + clamp(1250 / 3000, 0, 0.5)) / gripTerm;
    const hold = LAUNCH_HOLD * spin * gripScale, ramp = Math.max(1e-6, LAUNCH_RAMP * spin * gripScale);
    rpm = Math.round((v / 2) * gear[0] * 180 + IDLE_RPM + curGas);
    const firstEff = eff[0];
    let launchBogAmt = 0; // how far the clutch drop bogs 1st (the 2.5 grip test sees the bogged ratio for 4 frames)
    const minGapFrames = Math.round((opts.minShiftGap ?? 0.3) * FPS); // human shift reaction
    let lastShift = 0, pendingShift = false, lastSpool = 0, aiAbove = 0, aiLow = 0, aiBlocked = -1;
    // Nitrous: 30-frame "boot" after pressing, then the shot eases in (lerp 0.1) for
    // round(shot × 0.75) + 90 frames (max 300), then eases out (lerp 0.3).
    const nosShot = car.nos > 0 && opts.nosAt != null ? car.nos : 0;
    const nosPress = nosShot ? Math.round(opts.nosAt * FPS) : Infinity;
    let nosTank = nosShot ? clamp(Math.round(nosShot * 0.75) + 90, 0, 300) : 0;
    // pressed before the green: the 30-frame boot is already partly counted
    let nosHp = 0, nosBoot = nosShot && nosPress < 0 ? Math.min(30, -nosPress) : 0;
    if (V5 && nosShot && nosPress < -30) { // v5: the shot already builds (and the tank drains) before the green
      const pre = Math.min(-nosPress - 30, nosTank); nosHp = nosShot * (1 - Math.pow(0.9, pre)); nosTank -= pre;
    }
    if (V5) { // v5: kick = hp (nitrous included) × round(RPM/200, max 40); warm tires (≥180) give the full kick
      const lk = engineAt(car, launchRpm, boost, nosHp);
      v = lk.drive * Math.round(clamp(launchRpm / 200, 0.5, 40)) * (opts.neutral ? (opts.neutralKick ?? 1.04) : clamp(heat, 0.1, 1));
      gasRpm = GAS_RPM; curGas = 0; // v5: dropping the clutch (or into gear from N) resets current_gas_rpm; it ramps back
      // v5: the drop also bogs 1st like a shift does: ratio lowered by clamp(1 - RPM×0.00015, 0, 0.3), recovering by halves
      const rpmAfter = Math.round((v / 2) * gear[0] * 180 + IDLE_RPM);
      const lbog = clamp(1 - rpmAfter * 0.00015, 0, 0.3); launchBogAmt = opts.neutral ? 0 : lbog;
      if (lbog > 0 && opts.launchBog) { gearO = gear[0]; gear[0] = gearO - lbog; curBog = gear[0]; bogS = gear[0]; slip = 2; }
      // starting grip / wheelspin use the launch output with the pre-green nitrous included
      ws = clamp(gripTerm * clamp(1 - ((lk.HP + lk.TQ) * 0.5 - 80) * 0.0007, 0.3, 1) * gripHeat + rpmTerm, 0, 1);
      // a neutral drop starts grip at the wheel_spin value (logged in 9 neutral launches, 298 to 5,000 HP+TQ); a clutch drop uses the ×2 formula
      nt = opts.neutral ? ws : clamp(gripTerm * clamp(1 - ((lk.HP + lk.TQ) * 2 - 80) * 0.0007, 0.3, 1) * gripHeat + rpmTerm, 0, 1);
    }
    const gasRate = clamp(car.power * 0.0007, 0.2, 0.8);
    const shifts = [];
    const trace = opts.trace ? [] : null;
    let finishT = null, peakV = 0, stallFrames = 0, limiterFramesTop = 0;
    const reach = []; // first time (s) each whole MPH was reached

    if (V5 && opts.neutral) { // v5: a neutral drop takes the green frame to get into 1st; the kick lands a frame later
      if (trace) trace.push({ t: 0, mph: 0, v: 0, rpm: launchRpm, gear: 1, x, tract: 1, nt: 1, ws: 1, boost, nosHp, runAcc: 0 });
      frame = 1;
    }
    while (frame < maxFrames) {
      // ---- Begin step: smoothed values
      // launch push: eases at 0.3 from the frame after the kick, held 10 frames, then fades at 0.3; a shift doesn't cut it (logged)
      if (!V5 || opts.oldPush) curPowerCx = approach(curPowerCx, powerCx, 0.5);
      else if (frame !== (opts.neutral ? 1 : 0)) curPowerCx = approach(curPowerCx, powerCx, 0.3);
      curGas = approach(curGas, gasRpm, gasRate);
      const boostPrev = boost; // v5: the engine reads last frame's boost (verified per frame in the emulator)
      boost = approach(boost, boostSet, 0.8);
      curBog = approach(curBog, bogS, 0.5);
      tract = approach(tract, ws, clamp(V5 && frame === 0 ? (opts.neutral ? 0 : 0.3) : tus, 0, 1)); // v5: the clutch-drop frame uses traction_update_speed 0.3

      // ---- nitrous
      if (nosShot && frame >= nosPress && nosTank > 0) {
        if (nosBoot < 30) nosBoot++;
        else { nosHp = lerp(nosHp, nosShot, 0.1); nosTank--; }
      } else nosHp = lerp(nosHp, 0, 0.3);

      // ---- Step: drive force from last frame's RPM
      const e = engineAt(car, rpm, V5 ? boostPrev : boost, nosHp);
      // launch push: counted in 1st, cleared after 10 frames or on reaching 2nd
      if (powerCx > 0) { if (g === 0 || (V5 && !opts.oldPush)) powerCount++; if (powerCount > 10 || ((!V5 || opts.oldPush) && g >= 1)) { powerCx = 0; powerCount = 0; } }
      // drafting (street top-speed runs): the car ahead adds up to +0.8 to the drag factor
      const wind = tract >= 1 ? clamp(1 - v / car.maxXspeed + drafting, 0, 1) : 1;
      v = clamp(v, -35, 200);
      // [470]-[478]: the weight factor, like drag, only applies once traction has fully hooked up.
      // Fitting 19 community runs on 11 cars (1,900-5,200 lbs) confirmed this decoded rule.
      const w2p = tract >= 1 ? car.weightToPower : 1;
      let runAcc = (0.1 + e.drive) * wind * w2p;
      let noDrive = false;
      if (rpm >= car.redline) { runAcc = 0; noDrive = true; if (g === n - 1) limiterFramesTop++; } // limiter: no drive
      if (V5 && pendingShift && (opts.shiftCutAlways || rpm >= car.redline)) { runAcc = 0; noDrive = true; } // the shift frame loses its drive only when the RPM is at the limiter (673 logged shifts: 421/421 at the limiter, 0/252 below)
      // ---- traction recovery (wheel_spin / no_traction), in the game's block order
      tus = 1 - clamp((rpm / 7000) * 2, 0, 1) + 0.05;
      // the kick frame shows the starting grip untouched: recovery starts the frame after (logged)
      const kickFrame = V5 && opts.kickRecover !== true && frame === (opts.neutral ? 1 : 0);
      const wsK = ws, ntK = nt, tractK = tract;
      // 3rd gear and up: wheel_spin = 1 and traction_update_speed = 0.6, so current_car_xpos snaps to full (game [732]-[735]; logged on the AWD M5/F-Type/Stagea)
      if (V5 && g >= 2 && !opts.no3rdSnap) { tus = 0.6; ws = 1; }
      if (g > 0 && !car.awd) {                 // 2nd gear and up
        ws = clamp(ws + 0.05, 0, 1);
        if (tract < 1) { tract += 0.01; if (opts.noScrub !== true && opts.noScrub !== 'tract' && opts.noScrub !== 'upper+tract') v = Math.max(0, v - 0.125); }
      }
      // the game tests the live 1st ratio: the clutch drop bogs it by clamp(1 − RPM×0.00015, 0, 0.3) for frames 2–5, which can
      // take a ratio just over 2.5 under it (logged: RX-7 2.501, Prius 2.546 recover at 0.07 for exactly those 4 frames)
      const lowRatio = firstEff < 2.5 || (V5 && !opts.noBogGrip && g === 0 && frame >= 2 && frame <= 5 && firstEff - launchBogAmt < 2.5);
      if (car.awd || lowRatio) {         // every gear
        ws = clamp(ws + 0.01, 0, 1);
        if (nt < 1) nt += 0.0007;
        if (tract < 1) { tract += 0.005; if (opts.noScrub !== true && opts.noScrub !== 'tract' && opts.noScrub !== 'upper+tract') v = Math.max(0, v - 0.125); }
      }
      if (rpm > 4000 && g === 0 && (!car.awd || !lowRatio)) {
        ws = clamp(ws + 0.01 / (1 - clamp(rpm / 10800, 0.01, 1)), 0, 1);
        if (nt < 0.2 && tract > 0.5) tract -= 0.005;
      }
      if (v > 90) ws = 1;
      // grip recovers +0.07/frame on AWD or when 1st's effective ratio is under 2.5 (the game's 'every gear' traction block), else +0.02
      // (logged on 48 builds: the split is exact at 2.5 for 2WD; every AWD launch recovers at 0.07)
      if (nt < 1) nt = clamp(nt + (V5 ? (car.awd || lowRatio ? 0.07 : 0.02) : 0.02), 0, 1);
      if (kickFrame) { ws = wsK; nt = ntK; if (opts.kickTract !== true) tract = tractK; }

      launchFrames++;
      if (!V5 && !opts.noHold && spin > 0 && launchFrames < hold + ramp) runAcc *= clamp((launchFrames - hold) / ramp, 0, 1);
      if (!(V5 && frame === 0 && !opts.neutral)) v += (runAcc + curPowerCx) * gear[g]; // v5: the clutch-drop frame is the kick alone
      // wheelspin scrubs speed (run_brake = 0.5): in 1st by surface grip, above 1st by traction
      if (v > 1 && opts.noScrub !== true && opts.noScrub !== 'spin' && !(V5 && frame === 0 && !opts.neutral)) { // (the opponent skips the wheelspin scrub: 'perfect traction')
        if (g === 0) {
          // 1st gear: a flat 0.05/frame while current_car_xpos < 1, not scaled by grip (logged on 48 builds; the grip-scaled
          // scrub made low-power and high-1st-gear cars up to 0.46 s too slow). The 4.0 model keeps the old rule.
          if (V5) { if (tract < 1) v = Math.max(0, v - (opts.scrub1 ?? 0.05)); }
          else if (nt < 1) v = Math.max(0, v - 0.5 * clamp(1 - nt * 0.9, 0.1, 0.9));
        }
        else if (tract < 1 && opts.noScrub !== 'upper' && opts.noScrub !== 'upper+tract') v = Math.max(0, v - 0.5 * clamp(1 - tract * 0.9, 0.1, 0.9));
      }
      // Real runs get full distance for their speed (integrating video speed traces lands exactly
      // on the finish line), so wheelspin costs speed, not distance.
      if (V5 && noDrive) v = Math.max(0, v - (opts.aiShift && rpm >= car.redline && !pendingShift ? (opts.aiLimiterDec ?? 0.62) : gear[g] / 30 + 0.05)); // the opponent bounces off its limiter: RPM drops 300, that frame loses ~0.62 (its run_dec is 0.7) // v5: off the gas, xspeed -= run_dec (gear/30 + 0.05)
      if (opts.ceilDist) { // tournament opponent: x += ceil(xspeed × current_car_xpos × no_traction) (hspeed, game [0x4b3]); its clock runs from the green
        const d = Math.ceil(v * tract * clamp(nt, 0, 1));
        if (finishT === null && d > 0 && x + d >= track.units) finishT = (frame + (track.units - x) / d + (opts.clockOffset ?? 0)) / FPS;
        x += d;
      } else x += (V5 || opts.gameDist) ? v * tract * nt : v; // v5: xpos += xspeed × current_car_xpos × no_traction
      frame++;

      // turbo spool (boost drops to 10% on each shift, then rebuilds)
      if (car.boostMax) {
        let b = boostSet;
        if (V5 && frame === (opts.neutral ? 2 : 1)) b *= opts.launchBoostCut ?? (opts.neutral ? 0.24 : 0.6); // v5: clutch drop ×0.6; neutral drop ×0.4×0.6, a frame later
        if (!V5 && g === 0 && rpm > 2500) b += 0.8 + clamp(rpm * 0.0001, 0, 1); // (pre-v5 mistranslation: game g==0 is not 1st)
        lastSpool = rpm > 1500 ? 0.8 + clamp(rpm * 0.0001, 0, 1.5) : 0;
        if (rpm > 1500) b += 0.8 + clamp(rpm * 0.0001, 0, 1.5);
        else b -= 1; // only bleeds off below 1,500 RPM
        boostSet = clamp(b, 0, car.boostMax);
        if (car.bigTurbo) boostSet *= clamp(rpm / 5250 + 0.1, 0, 1); // big turbos lag at low RPM
      }

      // ---- shift "bog" recovery (clutch_slip state machine)
      if (slip === 2) { bogS = gearO; gear[g] = curBog; if (Math.abs(gear[g] - gearO) < 1e-9) slip = 0; }

      // ---- End of step: RPM from road speed
      const rpmPrevEnd = rpm; // (for anticipating the limiter when shifting)
      rpm = Math.round((v / 2) * gear[g] * 180 + IDLE_RPM + curGas);
      peakV = Math.max(peakV, v);
      for (let m = reach.length; m <= Math.floor(v * 2); m++) reach[m] = frame / FPS;

      if (trace) trace.push({ t: frame / FPS, mph: v * 2, v, rpm: Math.min(rpm, car.redline), rpmRaw: rpm, gear: g + 1, x, tract, nt, ws, boost, nosHp, runAcc, pcx: curPowerCx });

      // finish line: game interpolates the last frame
      if (opts.ceilDist && finishT !== null) break;
      if (!opts.ceilDist && x + v >= track.units && finishT === null) {
        const frac = v > 0 ? clamp((track.units - x) / v, 0, 1) : 0;
        finishT = (frame + frac) / FPS;
        break;
      }

      // ---- shifting
      if (opts.aiShift && g > 0) { // the opponent drops out of a dead gear (e.g. a glitch-zeroed 6th) after ~20 frames bogged
        aiLow = rpm < 4000 ? aiLow + 1 : 0;
        if (aiLow >= 20) { aiLow = 0; aiBlocked = g; gear[g] = eff[g]; g--; slip = 0; rpm = Math.round((v / 2) * gear[g] * 180 + IDLE_RPM + curGas); }
      }
      if (V5 && pendingShift) {
        // v5: end of the shift frame — the new gear takes over; this frame's RPM stayed on the old gear
        pendingShift = false;
        gear[g] = eff[g];
        g++;
        gasRpm = GAS_RPM; curGas = 0;
        if (car.boostMax) boostSet = (boostSet - lastSpool) * 0.1 + lastSpool; // boost_set *= 0.1, then this frame's spool
        gearO = gear[g];
        const bog = clamp(1 - rpm * 0.00015, 0, 0.3);
        gear[g] = gearO - bog; curBog = gear[g]; bogS = gear[g]; slip = bog > 0 ? 2 : 0;
      } else if (opts.shiftFrames ? (g < n - 1 && opts.shiftFrames.includes(frame)) : (g < n - 1 && frame - lastShift >= minGapFrames && (opts.aiShift || eff[g + 1] >= 0.1))) { // never shift into a zeroed (glitch) gear yourself
        const target = shiftAt(g);
        let doShift;
        if (opts.aiShift && !opts.shiftFrames) { // tournament opponent: shift once RPM has been at REV_LIMIT − 500 for its rolled delay
          aiAbove = rpm >= car.redline - 500 ? aiAbove + 1 : 0;
          // the wait is rolled per shift: difficulty_offset_shift + irandom(4) (logged: 0–4 extra frames, mean 2.1)
          doShift = aiAbove > 0 && aiAbove > (opts.aiShift.delays ? opts.aiShift.delays[g] ?? opts.aiShift.delay ?? 1 : opts.aiShift.delay ?? 1) - (opts.aiShift.armOffset ?? 1) && g + 1 !== aiBlocked; // shift_up arms at REV_LIMIT-500, then waits shift_delay frames
          if (doShift) aiAbove = 0;
        } else if (opts.shiftFrames) doShift = true; else if (target == null) {
          // shift as soon as the next gear pulls harder (or at the limiter)
          const nextRpm = Math.round((v / 2) * eff[g + 1] * 180 + IDLE_RPM);
          const now = (0.1 + e.drive) * gear[g];
          const nxt = (0.1 + engineAt(car, nextRpm, boost * 0.1).drive) * eff[g + 1];
          // a shift whose frame starts at the limiter loses that frame's drive, so shift the frame before the RPM would get there
          const hitsLimiter = V5 && !opts.shiftCutAlways ? rpm + Math.max(0, rpm - rpmPrevEnd) >= car.redline : rpm >= car.redline - 25;
          doShift = hitsLimiter || nxt >= now;
        } else {
          doShift = rpm >= Math.min(target, car.redline) || (V5 && !opts.shiftCutAlways && target >= car.redline - 25 && rpm + Math.max(0, rpm - rpmPrevEnd) >= car.redline);
        }
        if (doShift && V5 && !opts.aiShift) { // (the opponent's shifts are instant: it keeps drive through the shift)
          shifts.push({ from: g + 1, t: frame / FPS, rpm: Math.min(rpm, car.redline), mph: v * 2 });
          lastShift = frame; pendingShift = true;
        } else if (doShift) {
          shifts.push({ from: g + 1, t: frame / FPS, rpm: Math.min(rpm, car.redline), mph: v * 2 });
          lastShift = frame;
          gear[g] = eff[g];
          g++;
          gasRpm = GAS_RPM; curGas = 0;
          if (opts.aiShift) boostSet = (boostSet - lastSpool) * 0.1 + lastSpool; // opponent: same boost path as yours (logged)
          else { boostSet *= 0.1; boost = Math.min(boost, boostSet + (boost - boostSet) * 0.2); }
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
   * Search for the quickest tune for a track: a coarse grid over 1st gear and
   * spacing, then random restarts, each polished by coordinate descent over all
   * six ratios and the final drive (in the game's 0.01 steps).
   */
  function optimize(car, opts = {}) {
    const track = opts.track || 'quarter';
    const n = opts.gears || 6;
    const shift = opts.shift === 'auto' || opts.shift == null ? 'auto' : opts.shift;
    const goal = track === 'top'
      ? (r) => -Math.floor(r.topMph * 2) * 1000 + (r.timeTo(r.topMph - 2) ?? 999)
      : (r) => (r.et ?? 1e9);
    const r2 = (x) => Math.round(x * 100) / 100;
    // every gear must be at least 3% shorter than the one before
    const valid = (t) => t.fd >= 0.3 && t.fd <= FD_LIMITS.max &&
      t.ratios.every((x, i) => x > 0 && x <= RATIO_LIMITS.max && (i === 0 || x <= t.ratios[i - 1] * 0.97));
    const cache = new Map();
    const score = (t) => {
      const key = t.ratios.join(',') + '|' + t.fd;
      if (cache.has(key)) return cache.get(key);
      const res = simulate(car, t, { ...opts, track, shift });
      const out = { sc: goal(res), res };
      cache.set(key, out);
      return out;
    };
    let best = null;
    const consider = (t) => { if (!valid(t)) return null; const s = score(t); if (!best || s.sc < best.sc) best = { t, ...s }; return s; };
    const ladderTune = (first, k, fd) => {
      const effs = [first];
      for (let i = 1; i < n; i++) effs.push(effs[i - 1] * k);
      return tuneFromEffective(effs, fd);
    };
    // 1) coarse grid of geometric ladders; keep the few best distinct ones as starting points
    const grid = [];
    for (let e1 = 0.75; e1 <= 6; e1 += 0.25) for (let k = 0.55; k <= 0.95; k += 0.04) { const t = ladderTune(e1, k, 3.55); const s = consider(t); if (s) grid.push({ t, sc: s.sc }); }
    grid.sort((a, b) => a.sc - b.sc);
    // 2) polish: one gear, the final drive (all gears), all gears scaled, or a gear and its neighbour together
    const polish = (start) => {
      let cur = start, cs = score(start).sc, step = 0.16;
      for (let it = 0; it < 300 && step >= 0.01; it++) {
        let improved = false;
        const tryT = (t) => { if (!valid(t)) return; const s = score(t).sc; if (s < cs - 1e-9) { cur = t; cs = s; improved = true; } };
        for (let i = 0; i <= n; i++) for (const d of [1, -1]) {
          const t = { ratios: cur.ratios.slice(), fd: cur.fd };
          if (i < n) t.ratios[i] = r2(t.ratios[i] + d * step); else t.fd = r2(t.fd + d * step * 2);
          tryT(t);
        }
        for (const d of [1, -1]) tryT({ ratios: cur.ratios.map((x) => r2(x * (1 + d * step / 4))), fd: cur.fd });
        for (let i = 0; i < n - 1; i++) for (const d of [1, -1]) { const t = { ratios: cur.ratios.slice(), fd: cur.fd }; t.ratios[i] = r2(t.ratios[i] + d * step); t.ratios[i + 1] = r2(t.ratios[i + 1] + d * step); tryT(t); }
        if (!improved) step = r2(step / 2) || 0;
      }
      consider(cur);
      return cur;
    };
    const starts = [];
    for (const g of grid) { if (starts.length >= (opts.starts ?? 3)) break; if (!starts.some((s) => Math.abs(s.ratios[0] - g.t.ratios[0]) < 0.3)) starts.push(g.t); }
    for (const s of starts) polish(s);
    if (opts.start && valid(opts.start)) polish({ ratios: opts.start.ratios.slice(0, n), fd: opts.start.fd });
    // 3) nudges around the best so far (deterministic seed so the same car gives the same answer)
    let seed = 12345;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const restarts = opts.restarts ?? 24;
    for (let k = 0; k < restarts; k++) {
      if (k % 4 === 3) { // every fourth: a fresh random tune, to escape a poor basin
        const ratios = []; let x = 0.8 + rnd() * 3;
        for (let i = 0; i < n; i++) { ratios.push(r2(Math.min(x, 4))); x *= 0.6 + rnd() * 0.35; }
        const t = { ratios, fd: r2(1 + rnd() * 4) }; if (valid(t)) polish(t); continue;
      }
      const amp = 0.04 + 0.12 * rnd();
      const t = { ratios: best.t.ratios.map((x) => r2(clamp(x * (1 + amp * (2 * rnd() - 1)), 0.01, 4))), fd: r2(clamp(best.t.fd * (1 + amp * (2 * rnd() - 1)), 0.3, FD_LIMITS.max)) };
      t.ratios.sort((a, b) => b - a);
      if (valid(t)) polish(t);
    }
    if (opts.tidy !== false) { const td = tidyTune(car, best.t, { ...opts, track, shift }); return { tune: td.tune, result: td.result }; }
    return { tune: best.t, result: best.res };
  }

  /**
   * Tidy a tune: top gears that don't change the result (never reached, or only in the last frames) get a plain 15%
   * step from the gear before, so the tune doesn't show a stray ratio. Every gear is held to the untidied time
   * (within 0.5 ms; exact for top speed), from the top gear down, stopping at the first gear that matters.
   */
  function tidyTune(car, tune, opts = {}) {
    const n = tune.ratios.length, top = (opts.track || 'quarter') === 'top';
    const goal = (r) => (top ? -Math.floor(r.topMph * 2) * 1000 + (r.timeTo(r.topMph - 2) ?? 999) : r.et ?? 1e9);
    const r0 = simulate(car, tune, opts), ref = goal(r0), tol = top ? 1e-9 : 0.0005;
    let best = { t: tune, res: r0 };
    for (let i = n - 1; i >= 1; i--) {
      const t = { ratios: best.t.ratios.slice(), fd: best.t.fd };
      for (let j = i; j < n; j++) t.ratios[j] = round2(t.ratios[j - 1] * 0.85);
      if (!(best.t.ratios[i] > 0)) break; // a zeroed gear is deliberate (the tournament glitch)
      if (t.ratios.every((x, k) => x === best.t.ratios[k])) continue;
      const res = simulate(car, t, opts);
      if (goal(res) <= ref + tol) best = { t, res }; else break;
    }
    return { tune: best.t, result: best.res };
  }

  /**
   * Gearing and launch control together. optimize() tunes the gears for one launch RPM, but a launch-control car
   * then launches wherever bestLaunch() puts the setting, and the best gears depend on that drop. Alternate the two
   * until the setting stops moving. Returns { tune, result, launch, opts } (opts carries the launch RPM raced).
   */
  function optimizeWithLaunch(car, opts = {}, { launchControl = true, rounds = 3 } = {}) {
    const tidy = opts.tidy !== false;
    let o = { ...opts, tidy: false }, opt = optimize(car, o);
    const done = (r, launch, oo) => { const { tidy: _t, ...clean } = oo; const td = tidy ? tidyTune(car, r.tune, clean) : r; return { tune: td.tune, result: td.result, launch, opts: clean }; };
    if (!launchControl || opts.neutral || (opts.track || 'quarter') === 'top') return done(opt, null, o);
    let launch = null;
    for (let k = 0; k < rounds; k++) {
      const l = bestLaunch(car, opt.tune, opts);
      if (!l || l.gain <= 0.001) break;
      const sameAsBefore = launch && l.rpm === launch.rpm;
      launch = l; o = { ...opts, tidy: false, launchRpm: l.rpm - 300 };
      if (sameAsBefore) break;
      const next = optimize(car, { ...o, start: opt.tune });
      const cur = simulate(car, opt.tune, o);
      opt = (next.result.et ?? 1e9) < (cur.et ?? 1e9) ? next : { tune: opt.tune, result: cur };
    }
    if (launch) opt = { tune: opt.tune, result: simulate(car, opt.tune, o) };
    return done(opt, launch, o);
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

  /**
   * Best launch control setting for a car and tune. With launch control the game adds 400 RPM per
   * frame and drops 600 when it reaches the setting, so you release somewhere in the few hundred RPM
   * below it. Each setting is scored by the average run over those release points.
   * Returns { rpm, et, limiterEt, gain } (gain = seconds saved vs launching off the rev limiter).
   */
  function bestLaunch(car, tune, opts = {}) {
    const track = opts.track || 'quarter';
    if (track === 'top') return null;
    const run = (r) => simulate(car, tune, { ...opts, launchRpm: r }).et ?? Infinity;
    const scoreAt = (L) => { const pts = [L - 500, L - 300, L - 100].map((r) => clamp(r, 5000, car.redline)); return pts.reduce((a, r) => a + run(r), 0) / pts.length; };
    let best = { rpm: null, et: Infinity };
    const top = Math.floor(car.redline / 100) * 100;
    for (let L = 5500; L <= top; L += 100) { const et = scoreAt(L); if (et < best.et - 1e-6) best = { rpm: L, et }; }
    if (best.rpm == null) return null;
    // (the game's launch control setting moves in 100 RPM steps, so there's no finer search)
    // the best spot is a broad plateau: keep the setting you already use if it's within 2 ms of the best
    const pref = opts.preferRpm != null ? Math.round(opts.preferRpm / 100) * 100 : null;
    if (pref != null && pref >= 5500 && pref <= car.redline) {
      const et = scoreAt(pref); if (et <= best.et + 0.002) best = { rpm: pref, et };
    }
    const limiterEt = run(car.redline - 300);
    return { rpm: best.rpm, et: best.et, limiterEt, gain: limiterEt - best.et };
  }

  /* ------------------------------------------------------------- tournaments */
  // The tournament opponent (ob_ai_car, checked against logged tournament rounds in the emulator) is your own car
  // and tune with: power × (1 + the round's roll); all six gears with its own clamps (FD 2..6; minimum effective
  // ratios 2/1.5/1/0.75/0.5/0.25, so a zeroed 6th becomes 0.25); shifts after RPM has sat at REV_LIMIT − 500 for a
  // rolled few frames; a launch kick scaled by its own random burnout (heat factor ~0.88..1); and a displayed time
  // counted from its own launch, two frames after the green (so it effectively starts 0.067 s ahead).
  const OPP_MIN = [2, 1.5, 1, 0.75, 0.5, 0.25], OPP_MAX = [6, 6, 6, 5, 5, 5];
  const LEAGUES = {
    light: [[-0.30, 0], [-0.25, 0.01], [-0.20, 0.02]],
    king: [[-0.25, -0.05], [-0.15, 0], [-0.09, 0.02]],
    pro: [[-0.19, -0.09], [-0.10, 0], [-0.06, 0.03]],
  };
  // Everything the game rolls for the opponent each round (ob_ai_car Step, decoded v4.3.4): power roll, reaction
  // (frames before it moves; its clock still runs from the green), and difficulty_offset_shift (each shift then waits
  // that + irandom(3) frames after reaching REV_LIMIT − 500). irandom(n) is 0..n inclusive.
  const LEAGUE_AI = {
    light: [{ reaction: [3, 1], shift: [2, 8] }, { reaction: [2, 1], shift: [1, 7] }, { reaction: [2, 0], shift: [0, 5] }],
    king: [{ reaction: [2, 1], shift: [4, 7] }, { reaction: [2, 1], shift: [0, 5] }, { reaction: [2, 0], shift: [0, 3] }],
    pro: [{ reaction: [2, 1], shift: [0, 5] }, { reaction: [2, 1], shift: [0, 4] }, { reaction: [2, 0], shift: [0, 3] }],
  };
  // The opponent's looks (car_choose_random, sampled in the game): a random car with your drivetrain, from a smaller
  // pool in Light Cup. Repeats are weights. Its performance is always a copy of your car.
  const OPP_CARS = {
    rwd: { light: [13, 22, 35, 41, 46, 47, 51, 56, 66, 74, 78, 89],
      other: [3, 7, 8, 9, 10, 11, 13, 14, 15, 17, 18, 19, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 34, 35, 36, 37, 41, 42, 43, 44, 46, 47, 49, 50, 51, 52, 56, 59, 60, 61, 62, 66, 68, 70, 71, 74, 75, 76, 78, 79, 80, 81, 88, 89] },
    awd: { light: [64, 77, 83, 86, 87, 87], other: [2, 6, 20, 30, 38, 45, 53, 54, 57, 64, 67, 77, 83, 85, 86, 87, 87] },
    fwd: { light: [4, 5, 12, 39, 48, 55, 58, 63, 65, 69, 72, 73, 82], other: [0, 1, 4, 5, 12, 16, 21, 39, 40, 40, 48, 55, 58, 63, 65, 69, 72, 73, 82, 84] },
  };
  const irandom = (rnd, n) => Math.floor(rnd() * (n + 1)), irange = (rnd, a, b) => a + irandom(rnd, b - a);
  /** One round's opponent, rolled the way the game does. round: 0 quarterfinal, 1 semifinal, 2 final. */
  function rollOpponent(league, round, rnd = Math.random, drive = 'rwd') {
    const [lo, hi] = LEAGUES[league][round], ai = LEAGUE_AI[league][round];
    const reaction = irandom(rnd, ai.reaction[0]) + ai.reaction[1];
    const d = irange(rnd, ai.shift[0], ai.shift[1]);
    const pool = (OPP_CARS[drive] || OPP_CARS.rwd)[league === 'light' ? 'light' : 'other'];
    return { roll: lo + (hi - lo) * rnd(), reaction, shiftDelay: d, shiftDelays: Array.from({ length: 6 }, () => Math.min(30, d + irandom(rnd, 3))),
      kick: 0.88 + 0.12 * rnd(), carId: pool[Math.floor(rnd() * pool.length)] };
  }
  const ROUNDS = ['Quarterfinal', 'Semifinal', 'Final'];
  function opponentGears(tune) {
    const f = fdFactor(clamp(tune.fd, 2, 6));
    return OPP_MIN.map((mn, k) => clamp((tune.ratios[k] || 0) * f, mn, OPP_MAX[k]));
  }
  /** One opponent run: { roll, shiftDelay (frames), kick (0..1) }. Returns the opponent's displayed time. */
  function simulateOpponent(car, tune, base = {}, o = {}) {
    const c = { ...car, power: car.power * (1 + (o.roll ?? 0)) };
    const r = simulate(c, { ratios: [0, 0, 0, 0, 0, 0], fd: tune.fd }, {
      ...base, effOverride: opponentGears(tune).map((r) => r * (o.gearScale ?? 1)), aiShift: { delay: o.shiftDelay ?? 1, delays: o.shiftDelays }, neutral: false,
      shiftFrames: o.shiftFrames, // shiftFrames / shiftDelays: replay a logged round
      tireHeat: o.kick ?? 1, launchRpm: car.redline - 200, startX: 751.6, trace: !!o.trace, noScrub: o.noScrub ?? 'tract', // logged rounds sit between skipping and taking the 0.125 penalty; skipping it errs towards a slightly faster opponent
      nosAt: base.nosAt != null ? -3 : null, // it hits nitrous early: ~246 of a 250 shot at the green (logged)
      // the game's opponent clock (ob_stage End Step): timer2 runs from the GREEN, and it moves by ceil(speed × grip) per frame.
      // It launches max(1, reaction) + 1 frames after the green (logged: reaction 0/1 → frame 2, 3 → frame 4).
      ceilDist: o.ceilDist ?? true, clockOffset: o.launchFrame ?? Math.max(1, o.reaction ?? 1) + 1,
      ...(o.opts || {}), // extra physics options (validation)
    });
    return o.trace ? r : r.et;
  }
  /**
   * Win odds per round. myEt: your clean time; sigma: your run-to-run spread (s).
   * Rolls are uniform in the league's range; shift delay 0..3 frames; kick factor 0.88..1.
   */
  function tournamentOdds(car, tune, base, myEt, { league = 'pro', sigma = 0.02, samples = 400, seed = 7 } = {}) {
    let st = seed >>> 0; const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
    const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const rounds = LEAGUES[league].map(([lo, hi], i) => {
      let wins = 0; const opp = [];
      for (let k = 0; k < samples; k++) {
        const t = simulateOpponent(car, tune, base, rollOpponent(league, i, rnd));
        opp.push(t);
        if (myEt + gauss() * sigma < t) wins++;
      }
      opp.sort((a, b) => a - b);
      return { name: ROUNDS[i], range: [lo, hi], win: wins / samples, oppBest: opp[0], oppMedian: opp[opp.length >> 1], oppWorst: opp[opp.length - 1] };
    });
    return { league, rounds, champion: rounds.reduce((p, r) => p * r.win, 1) };
  }
  /**
   * The best tune for a tournament: the given tune, or the same with a glitch 6th (zeroed; final drive refitted),
   * whichever wins the whole league more often. Returns { best, variants } with { tune, glitch, et, odds } each.
   */
  function tournamentTune(car, tune, base, { league = 'pro', sigma = 0.03, samples = 300, seed = 7 } = {}) {
    const variants = [{ tune, glitch: !(tune.ratios[5] > 0.05) }];
    if (tune.ratios[5] > 0.05) {
      const g = { ratios: [...tune.ratios.slice(0, 5), 0], fd: tune.fd };
      variants.push({ tune: { ratios: g.ratios, fd: fitFinalDrive(car, g, base).fd }, glitch: true });
    }
    let best = null;
    for (const vt of variants) {
      const et = simulate(car, vt.tune, base).et; if (et == null) continue;
      vt.et = et; vt.odds = tournamentOdds(car, vt.tune, base, et, { league, sigma, samples, seed });
      if (!best || vt.odds.champion > best.odds.champion + 1e-9) best = vt;
    }
    return { best, variants };
  }

  const api = {
    FPS, UNITS_PER_MILE, START_X, TRACKS, GEAR_MIN, RATIO_LIMITS, FD_LIMITS, IDLE_RPM, GAS_RPM, DEFAULT_TUNE,
    clamp, round2, fdFactor, effectiveRatio, rpmAt, mphAt, engineAt, dyno, makeCar, optimizeWithLaunch, tidyTune,
    simulate, geometric, ladder, fdForSpeed, tuneFromEffective, optimize, fitFinalDrive, bestLaunch,
    LEAGUES, LEAGUE_AI, OPP_CARS, ROUNDS, opponentGears, simulateOpponent, rollOpponent, tournamentOdds, tournamentTune,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PCR = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
