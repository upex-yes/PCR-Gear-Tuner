/* PCR Tuner · core.js: shared constants, helpers, saved state and the race-model glue (compute). Imports nothing. */

const $ = (id) => document.getElementById(id);
const P = window.PCR, PL = window.PCRPlanner, DB = window.PCR_DB;
const NAMES = window.PCR_CAR_NAMES || {};
for (const c of DB.cars) c.name = NAMES[c.id] || null;
const PRESETS = window.PCR_PRESETS || [];
const RUNS = window.PCR_RUNS || {};

const STORE = 'pcr-app-v4', SAVED = 'pcr-saved-builds', SEEN = 'pcr-app-v4-seen';
const KPH = 1.609344;
const GEARS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
const GEAR_COLORS = ['#ff7a1a', '#ffb347', '#ffd166', '#3ddc97', '#5ab0ff', '#b38cff'];
const SLOTS = [['engine', 'Engine', 'Stock engine'], ['turbo', 'Turbo / supercharger', 'None'], ['intercooler', 'Intercooler', 'None'], ['intake', 'Intake', 'None'], ['pistons', 'Pistons', 'None'], ['exhaust', 'Exhaust', 'None'], ['nos', 'Nitrous', 'None'], ['ecu', 'ECU', 'None']];
const SLOT_LABEL = Object.fromEntries(SLOTS.map(([s, l]) => [s, l]));
const TRACK_KEYS = ['quarter', 'half', 'mile', 'top'];
const TRACK_ITEMS = [['quarter', '¼ mile'], ['half', '½ mile'], ['mile', '1 mile'], ['top', 'Top speed']];

/* ================================================================ helpers */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const f0 = (n) => Number.isFinite(n) ? Math.round(n).toLocaleString() : '–';
const f1 = (n) => Number.isFinite(n) ? n.toFixed(1) : '–';
const f2 = (n) => Number.isFinite(n) ? n.toFixed(2) : '–';
const f3 = (n) => Number.isFinite(n) ? n.toFixed(3) : '–';
const fmt$ = (n) => '$' + Math.round(n).toLocaleString();
const shownPsi = (psi) => Math.max(0, psi - 3);
const sprite = (id) => `assets/cars/${String(id).padStart(3, '0')}.png`;
const clsIcon = (L, size = '') => (L ? `<img class="cls ${size}" src="assets/class/${L}.png" alt="${L}" title="Class ${L}">` : '');
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
const unb64 = (s) => JSON.parse(decodeURIComponent(escape(atob(s))));
const findCar = (id) => DB.cars.find((c) => c.id === id) || null;
const findPart = (slot, id, name) => (DB.parts[slot] || []).find((p) => p.id === id && (name == null || p.name === name)) || (DB.parts[slot] || []).find((p) => p.id === id) || null;
const carName = (c) => (c ? c.name || `Car #${c.id}` : 'No car');
const carSub = (c) => [c.region || 'not sold', c.drive.toUpperCase(), c.hp + ' hp stock', c.weight.toLocaleString() + ' lbs', c.price ? fmt$(c.price) : ''].filter(Boolean).join(' · ');
const statOf = (slot, p) => slot === 'engine' ? `${p.hp} hp · ${p.rev.toLocaleString()} rpm${p.vtec ? ' · VTEC' : ''}` : slot === 'turbo' ? `${shownPsi(p.psi)} psi · ${p.weight} lbs${p.supercharger ? ' · supercharger' : ''}` : slot === 'nos' ? `${p.shot} hp shot` : slot === 'ecu' ? `+${p.rev.toLocaleString()} rpm${p.launchControl ? ' · launch control' : ''}` : `+${p.hp} hp · ${p.weight} lbs`;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400); }
const spd = (mph) => (S.units === 'mph' ? mph : mph * KPH);
const fromSpd = (v) => (S.units === 'mph' ? v : v / KPH);
const uLbl = () => (S.units === 'mph' ? 'mph' : 'km/h');

/* ================================================================ state */
const defTune = () => ({ mode: 'manual', ratios: P.DEFAULT_TUNE.ratios.slice(), fd: P.DEFAULT_TUNE.fd, ladderShift: 8100, ladderAfter: 6900 });
const defaults = () => ({
  v: 4, view: 'presets', mode: 'build',
  build: { car: null, parts: {}, boost: null, ride: 4 },
  manual: { redline: 8200, peakHp: 450, weight: 2800, boost: 0, disp: 3.0, grip: 1300, drive: 'rwd', nos: 0 },
  owned: [],
  drive: { heat: 1, shiftGap: 0.2, nosAt: -1.7, launch: 'auto', launchRpm: 7900, drafting: false, launchType: 'auto' },
  track: 'quarter', shiftMode: 'auto', shiftRpm: 8100, units: 'mph', slot: 'A', tuneGoal: 'time',
  slots: { A: defTune(), B: defTune() },
  find: { goal: 'time', track: 'quarter', car: 'mine', target: '', budget: '', owned: 'free', shop: false, induction: 'any', region: '', drive: '', maxPart: '', noSwap: false, noNos: false, carPrice: false },
  pcat: 'record', ptrack: 'quarter', ghost: 'auto',
  tourn: { league: 'pro', skill: 0.03 },
  rate: { time: '', trap: '' },
});
function merge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') merge(a[k], b[k]); else if (b[k] !== undefined) a[k] = b[k]; } return a; }
function loadState() {
  let s = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved) return merge(s, saved);
    // first run of 4.0: bring over the old planner build and tuner setup
    const oldP = JSON.parse(localStorage.getItem('pcr-planner-v2') || 'null');
    const oldT = JSON.parse(localStorage.getItem('pcr-gear-tuner-v3') || 'null');
    if (oldT && oldT.car) {
      const c = oldT.car; Object.assign(s.manual, { redline: c.redline, peakHp: c.peakHp, weight: c.weight, boost: c.boost, disp: c.disp, grip: c.grip, drive: c.drive, nos: c.nos || 0 });
      if (oldT.slots) for (const k of ['A', 'B']) if (oldT.slots[k]) s.slots[k] = { ...defTune(), ...oldT.slots[k] };
      if (TRACK_KEYS.includes(oldT.track)) s.track = oldT.track;
      if (oldT.units) s.units = oldT.units;
    }
    if (oldP && oldP.car != null) { s.build.car = oldP.car; s.build.parts = oldP.parts || {}; s.build.boost = oldP.boost ?? null; s.owned = oldP.owned || []; if (oldP.tune) s.slots.A = { ...defTune(), ratios: oldP.tune.ratios, fd: oldP.tune.fd }; }
    else if (oldT && oldT.car) s.mode = 'manual';
  } catch (e) { /* start fresh */ }
  return s;
}
let S = loadState();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {} };
const slot = () => S.slots[S.slot];
const other = () => S.slots[S.slot === 'A' ? 'B' : 'A'];
const tuneOf = (s) => ({ ratios: s.ratios.slice(), fd: s.fd });

/* ================================================================ model */
function buildParts() {
  const b = {};
  for (const [s] of SLOTS) { const v = S.build.parts[s]; const p = v && findPart(s, v.id, v.name); if (p) b[s] = p; }
  return b;
}
function buildInfo() {
  if (S.mode !== 'build') return null;
  const car = findCar(S.build.car); if (!car) return null;
  const b = buildParts();
  const spec = PL.buildSpec(car, b);
  spec.rideHeight = +S.build.ride;
  if (spec.turboPsiMax && S.build.boost != null) spec.boostMax = clamp(+S.build.boost + 3, 3, spec.turboPsiMax);
  return { car, b, spec, cls: PL.classRating(spec), garageHp: PL.garageHp(spec) };
}
function modelCar(info = buildInfo()) {
  if (S.mode === 'build') return info ? PL.makeModelCar(info.spec) : null;
  const m = S.manual;
  if (!(m.redline > 1500 && m.peakHp > 0 && m.weight > 0)) return null;
  return P.makeCar({ redline: m.redline, peakHp: m.peakHp, weight: m.weight, displacement: m.disp || 3, boostMax: m.boost > 0 ? m.boost + 3 : 0, grip: m.grip, awd: m.drive === 'awd', nos: m.nos || 0, rideHeight: 0 });
}
/** Neutral drop or clutch drop: the driver's choice, or by drivetrain (AWD can't burn out, so it neutral-drops). */
const isNeutral = (c) => S.drive.launchType === 'neutral' || (S.drive.launchType !== 'clutch' && !!c.awd);
function baseOpts(c) {
  const neutral = isNeutral(c);
  return {
    track: S.track, shift: S.shiftMode === 'auto' ? 'auto' : S.shiftRpm,
    // AWD can't do a burnout (it stages without one, and a clutch drop then launches on cold tires); a neutral drop's kick ignores tire heat
    neutral, startX: c.awd ? 749.9 : 751.6,
    tireHeat: c.awd ? (neutral ? 1 : 86 / 180) : +S.drive.heat, minShiftGap: +S.drive.shiftGap,
    nosAt: c.nos > 0 && S.drive.nosAt > -90 ? +S.drive.nosAt : null,
    drafting: S.track === 'top' && S.drive.drafting ? 0.8 : 0,
  };
}
// tournament leagues by class: Light Cup A-D, Semi-Pro Kings F-R1, Pro League R2 and X
const LEAGUE_NAME = { light: 'Light Cup', king: 'Semi-Pro Kings', pro: 'Pro League' };
const LEAGUE_CLASSES = { light: 'A–D', king: 'F, S, R and R1', pro: 'R2 and X' };
const leagueOfLetter = (L) => (['A', 'B', 'C', 'D'].includes(L) ? 'light' : ['F', 'S', 'R', 'R1'].includes(L) ? 'king' : ['R2', 'X'].includes(L) ? 'pro' : null);
/** The league this car is allowed into (from its class), or the picked one when the class isn't known. */
const tournLeague = (v) => (v && v.info && v.info.cls != null && leagueOfLetter(PL.classLetter(v.info.cls))) || S.tourn.league;
let cache = { key: null, v: null };
function compute() {
  const key = JSON.stringify([S.mode, S.build, S.manual, S.drive, S.track, S.shiftMode, S.shiftRpm, S.slots, S.slot]);
  if (cache.key === key) return cache.v;
  const info = buildInfo(), c = modelCar(info);
  let v = { ok: false, info };
  if (c && c.power > 0) {
    const o = baseOpts(c), tune = tuneOf(slot()), tuneB = tuneOf(other());
    const hasLC = S.mode === 'build' ? !!(info && info.spec.launchControl) : null;
    const lc = S.track === 'top' || o.neutral ? null : P.bestLaunch(c, tune, o);
    let launchRpm = o.neutral ? c.redline - 200 : c.redline - 300, usingLC = false;
    if (S.drive.launch === 'custom') launchRpm = clamp(+S.drive.launchRpm || c.redline - 300, 800, c.redline);
    else if (S.drive.launch === 'auto' && hasLC && lc && lc.gain > 0.001) { launchRpm = lc.rpm - 300; usingLC = true; }
    const opts = { ...o, launchRpm };
    const res = P.simulate(c, tune, { ...opts, trace: true });
    const cmp = P.simulate(c, tuneB, { ...opts, trace: true });
    // the other launch method, for the hint under the Launch method setting
    let alt = null;
    if (S.track !== 'top') {
      const ao = { ...o, neutral: !o.neutral, tireHeat: c.awd ? (o.neutral ? 86 / 180 : 1) : o.tireHeat };
      let altRpm = ao.neutral ? c.redline - 200 : c.redline - 300;
      if (!ao.neutral && hasLC) { const l = P.bestLaunch(c, tune, ao); if (l && l.gain > 0.001) altRpm = l.rpm - 300; }
      const r = P.simulate(c, tune, { ...ao, launchRpm: altRpm }); alt = { neutral: ao.neutral, et: r.et };
    }
    v = { ok: true, info, c, opts, tune, res, cmp, lc, hasLC, usingLC, launchRpm, alt };
  }
  cache = { key, v };
  return v;
}
const isTop = () => S.track === 'top';
const mainNum = (res) => (isTop() ? `${f1(spd(res.topMph))}<small>${uLbl()}</small>` : res.et != null ? `${f3(res.et)}<small>s</small>` : 'DNF');


export { isNeutral, LEAGUE_NAME, LEAGUE_CLASSES, leagueOfLetter, tournLeague, $, P, PL, DB, NAMES, PRESETS, RUNS, STORE, SAVED, SEEN, KPH, GEARS, GEAR_COLORS, SLOTS, SLOT_LABEL, TRACK_KEYS, TRACK_ITEMS, esc, clamp, f0, f1, f2, f3, fmt$, shownPsi, sprite, clsIcon, b64, unb64, findCar, findPart, carName, carSub, statOf, toast, spd, fromSpd, uLbl, defTune, defaults, merge, loadState, S, save, slot, other, tuneOf, buildParts, buildInfo, modelCar, baseOpts, cache, compute, isTop, mainNum };
