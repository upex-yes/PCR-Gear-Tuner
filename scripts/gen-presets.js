#!/usr/bin/env node
/*
 * Builds data/presets.json + data/presets.js: one-click builds for the app's Presets page.
 * Every preset is produced by the build planner and the race model, so re-run this after a
 * model change:   node scripts/gen-presets.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const P = require('../physics.js');
const PL = require('../planner.js');
const db = require('../data/pcr-db.json');
const names = require('../data/car-names.json');

const ROOT = path.join(__dirname, '..');
const DRIVE = { heat: 1, shiftGap: 0.2, nosAt: -1.7, launch: 'auto' }; // nitrous ~1.7 s before the green: full shot at launch
const out = [];
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, ...a);

const partsOf = (b) => Object.fromEntries(PL.SLOTS.filter((s) => b[s] && !b[s].none).map((s) => [s, [b[s].id, b[s].name]]));
const r2 = (t) => ({ ratios: t.ratios.map((x) => Math.round(x * 100) / 100), fd: Math.round(t.fd * 100) / 100 });
const carName = (id) => names[id] || `Car #${id}`;

const { evaluate } = require('./preset-eval.js');

function push(p, carId, b, tune, track, extra = {}) {
  const e = evaluate(carId, b, tune, track, extra);
  const cost = PL.cost(db.cars.find((c) => c.id === carId), b, false);
  out.push({
    id: p.id, cat: p.cat, title: p.title, sub: p.sub || '', note: p.note || '', verified: !!p.verified, real: p.real || null, credit: p.credit || null,
    carId, carName: carName(carId), parts: partsOf(b), boost: extra.boost ?? null, tune: r2(tune), track,
    drafting: extra.drafting || 0, drive: { ...DRIVE },
    result: { et: e.res.et, trap: e.res.trap, top: e.res.topMph, finishedGear: e.res.finishedGear, cls: e.cls, letter: PL.classLetter(e.cls), garageHp: e.garageHp, weight: e.spec.weight, cost, launchRpm: e.launch && e.launch.gain >= 0.002 ? e.launch.rpm : null },
  });
  log(p.id.padEnd(22), carName(carId).padEnd(30), track === 'top' ? e.res.topMph.toFixed(1) + ' mph' : e.res.et.toFixed(3) + ' s', 'class', e.cls);
}

const best = (R) => PL.plan(db, R).results[0];

// Keep the existing preset when the new search didn't beat it: the search has some randomness, and near-ties
// shouldn't swap a build people already use for a slightly slower one. Same class/budget rules apply, since those
// don't depend on the race model.
const { partsFromPreset } = require('./preset-eval.js');
const PREV = (() => { try { return new Map(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/presets.json'), 'utf8')).map((p) => [p.id, p])); } catch { return new Map(); } })();
function keepBetter(id, track, cand, score) { // score(e) → higher is better
  const prev = PREV.get(id); if (!prev || prev.track !== track) return cand;
  const pb = partsFromPreset(prev.parts), pt = prev.tune, px = { boost: prev.boost ?? undefined, drafting: prev.drafting || 0 };
  let ep; try { ep = evaluate(prev.carId, pb, pt, track, px); } catch { return cand; }
  const ec = evaluate(cand.carId, cand.b, cand.tune, track, cand.extra || {});
  if (score(ep, prev) >= score(ec) - 1e-9) { log('   keeping the existing', id, '(the new search did not beat it)'); return { carId: prev.carId, b: pb, tune: pt, extra: px, kept: true }; }
  return cand;
}
const quicker = (e) => (e.res.et != null ? -e.res.et : -Infinity);
const partObj = (slot, id) => db.parts[slot].find((p) => p.id === id);

// ---------------------------------------------------------------- records & community
{
  // ¼-mile world record (Speedrun.com, 5.796 s): Peugeot 205 GTI #140. The planner's build matches
  // its garage HP (3,717), weight (2,072) and class (1158); the gearing is read off the video.
  const r = best({ carId: 140, track: 'quarter' });
  // pin the intake that gives the record car's exact garage HP (3,717) and weight (2,072)
  r.parts.intake = partObj('intake', 12); // HILBORN SCOOP
  // gearing measured frame by frame from the record video (v4.3.5): 2nd-5th from the settled rev counter; 1st from its
  // speed and RPM allowing for wheelspin, and confirmed in the game (5.878 s scripted, against 6.090 with the old 2.19 1st)
  const tune = P.tuneFromEffective([1.70, 1.29, 1.08, 0.91, 0.80, 0.76], 3.55);
  push({ id: 'wr-quarter', cat: 'record', verified: true, real: { et: 5.796, trap: 217, src: 'Speedrun.com world record' }, title: '¼ mile world record', sub: '5.796 s on Speedrun.com',
    note: 'Same garage HP, weight and class as the record car. Gearing measured frame by frame from the record video (a tall 1st, about 1.7). Raced by script in the game with launch control at 8,700 and shifts just before the limiter: 5.878 s.' },
  140, r.parts, tune, 'quarter');

}

// ---------------------------------------------------------------- community tunes (PCR Discord tuning forum)
const community = require('../data/community-tunes.json');
function communityPush(t) {
  const b = {};
  const spec = t.parts === 'max' ? community.maxParts : t.parts;
  for (const [slot, id] of Object.entries(spec)) b[slot] = partObj(slot, id);
  if (t.engine) b.engine = db.parts.engine.find((e) => e.name === t.engine);
  const real = t.real ? { et: t.real.et, trap: t.real.trap, approx: !!t.real.approx, src: t.credit ? `${t.credit}'s run` : 'posted run' } : null;
  const sub = t.sub || (t.real ? `${t.real.approx ? '~' : ''}${t.real.et.toFixed(3)} s real · PCR Discord` : 'PCR Discord tuning forum');
  push({ id: t.id, cat: t.cat, title: t.title, sub, note: t.note, verified: !!t.real, real, credit: { name: t.credit, src: 'PCR Discord tuning forum' } },
    t.car, b, { ratios: t.g.slice(0, 6), fd: t.g[6] }, t.track, { boost: t.boost, drafting: t.drafting });
}
community.tunes.filter((t) => t.cat === 'record').sort((a, b) => (a.real ? a.real.et : 99) - (b.real ? b.real.et : 99)).forEach(communityPush);

// ---------------------------------------------------------------- best per class
for (const track of ['quarter', 'half', 'mile']) {
  for (const L of PL.CLASS_LETTERS) {
    const r = best({ track, targetLetter: L });
    if (!r) { log('no build for', track, L); continue; }
    const id = `class-${track}-${L}`;
    const k = keepBetter(id, track, { carId: r.car.id, b: r.parts, tune: r.tune }, (e) => (PL.classLetter(e.cls) === L ? quicker(e) : -Infinity));
    push({ id, cat: 'class', title: `Class ${L} · ${P.TRACKS[track].label}`, sub: 'Quickest build that stays in the class',
      note: '' }, k.carId, k.b, k.tune, track, k.extra);
  }
}

// ---------------------------------------------------------------- budget (shop parts, car price counts)
for (const [budget, label] of [[250000, '$250K'], [1000000, '$1M'], [3000000, '$3M'], [10000000, '$10M']]) {
  const r = best({ track: 'quarter', budget, includeCarPrice: true, shopOnly: true });
  if (!r) continue;
  const k = keepBetter(`budget-${budget}`, 'quarter', { carId: r.car.id, b: r.parts, tune: r.tune }, quicker); // parts and prices don't change with the model
  push({ id: `budget-${budget}`, cat: 'budget', title: `${label} build · ¼ mile`, sub: 'Shop parts only, car price included',
    note: `Everything, car included, fits in ${label}.` }, k.carId, k.b, k.tune, 'quarter', k.extra);
}

// ---------------------------------------------------------------- tournament (picked for win odds)
// The opponent copies your car and tune (power roll per round, clamped gears, 2-frame head start), so the
// quickest build isn't always the best tournament build. For each class: take the planner's top builds, try
// each with its own tune and with a glitch tune (6th zeroed, final drive refitted), and keep the best
// odds in the league that class is allowed into, for "good" driving (±0.03 s), the app's default.
// Light Cup is classes A-D, Semi-Pro Kings F-R1, Pro League R2 and X.
const LEAGUE_NAME = { light: 'Light Cup', king: 'Semi-Pro Kings', pro: 'Pro League' };
const LEAGUE_OF = (L) => (['A', 'B', 'C', 'D'].includes(L) ? 'light' : ['F', 'S', 'R', 'R1'].includes(L) ? 'king' : 'pro');
function tournOdds(spec, tune, league) {
  const c = PL.makeModelCar(spec);
  const o = { ...PL.raceOpts(spec, { track: 'quarter' }), nosAt: DRIVE.nosAt };
  let launchRpm = o.launchRpm;
  if (spec.launchControl) { const l = P.bestLaunch(c, tune, o); if (l && l.gain > 0.001) launchRpm = l.rpm - 300; }
  const base = { ...o, launchRpm };
  const et = P.simulate(c, tune, base).et;
  return { et, ...P.tournamentOdds(c, tune, base, et, { league, sigma: 0.03, samples: 300 }) };
}
function tournamentPick(id, title, sub, R) {
  const res = PL.plan(db, { ...R, track: 'quarter', top: 12, nosAt: DRIVE.nosAt }).results;
  let pick = null;
  for (const r of res) {
    const c = PL.makeModelCar(r.spec);
    for (const glitch of [false, true]) {
      let tune = r.tune;
      if (glitch) {
        tune = { ratios: [...r.tune.ratios.slice(0, 5), 0], fd: r.tune.fd };
        tune = { ratios: tune.ratios, fd: P.fitFinalDrive(c, tune, { ...PL.raceOpts(r.spec, { track: 'quarter' }), nosAt: DRIVE.nosAt }).fd };
      }
      const league = LEAGUE_OF(PL.classLetter(PL.classRating(r.spec)));
      const o = tournOdds(r.spec, tune, league);
      if (!pick || o.champion > pick.o.champion + 1e-9) pick = { r, tune, glitch, o, league };
    }
  }
  if (!pick) return;
  const prev = PREV.get(id);
  if (prev) { // keep the existing tournament build if it still has at least the new pick's odds
    const pb = partsFromPreset(prev.parts); const spec = evaluate(prev.carId, pb, prev.tune, 'quarter', { boost: prev.boost ?? undefined }).spec;
    const league = LEAGUE_OF(PL.classLetter(PL.classRating(spec)));
    if (league === pick.league) { const o = tournOdds(spec, prev.tune, league);
      if (o.champion >= pick.o.champion - 1e-9) { log('   keeping the existing', id, '(the new search did not beat it)'); pick = { r: { car: { id: prev.carId }, parts: pb, spec }, tune: prev.tune, glitch: prev.tune.ratios[5] === 0, o, league, boost: prev.boost }; } }
  }
  const pc = (x) => Math.round(x * 100) + '%';
  const note = `Picked for tournament win odds, not just time: about ${pc(pick.o.champion)} to win a whole ${LEAGUE_NAME[pick.league]} tournament with good driving (±0.03 s). `
    + (pick.glitch ? "Glitch tune: 6th is zeroed, so the opponent's copy gets a dead 6th (raised to 0.25) and shifts into it. You finish in 5th." : 'A normal 6th wins more often here than the glitch tune.');
  push({ id, cat: 'tournament', title: `${title} · ${LEAGUE_NAME[pick.league]}`, sub: sub + (pick.glitch ? ' · glitch 6th' : ''), note }, pick.r.car.id, pick.r.parts, pick.tune, 'quarter', pick.boost != null ? { boost: pick.boost } : {});
  log('   tournament odds', id, LEAGUE_NAME[pick.league], pc(pick.o.champion), pick.glitch ? 'glitch' : 'normal');
}
tournamentPick('tourn-x', 'X class', 'Max power', { targetLetter: 'X' });
tournamentPick('tourn-x-low', 'Low X class', 'Just over the X line', { targetClass: 930, classSlack: 25 });
tournamentPick('tourn-r2', 'R2 class', 'Top of R2', { targetLetter: 'R2' });
tournamentPick('tourn-r1', 'R1 class', 'Top of R1', { targetLetter: 'R1' });
tournamentPick('tourn-r', 'R class', 'Top of R', { targetLetter: 'R' });
tournamentPick('tourn-s', 'S class', 'Top of S', { targetLetter: 'S' });
tournamentPick('tourn-d', 'D class', 'Top of D', { targetLetter: 'D' });
community.tunes.filter((t) => t.cat === 'tournament').forEach(communityPush);
community.tunes.filter((t) => t.cat === 'top').forEach(communityPush);

// ---------------------------------------------------------------- top speed
{
  const topScore = (e) => Math.floor(e.res.topMph * 2) * 1000 - (e.res.timeTo(e.res.topMph - 2) ?? 999); // as the optimizer scores it
  const r0 = best({ track: 'top' });
  const rk = keepBetter('top-speed', 'top', { carId: r0.car.id, b: r0.parts, tune: r0.tune }, topScore);
  const r = { car: { id: rk.carId }, parts: rk.b, tune: rk.tune };
  push({ id: 'top-speed', cat: 'top', title: 'Top speed', sub: 'Highest aero ceiling, no draft', note: 'Predicted top speed on an open road.' }, r.car.id, r.parts, r.tune, 'top');
  const d0 = best({ track: 'top', drafting: 0.8 });
  const dk = keepBetter('top-speed-draft', 'top', { carId: d0.car.id, b: d0.parts, tune: d0.tune, extra: { drafting: 0.8 } }, (e) => e.res.topMph);
  const d = { car: { id: dk.carId }, parts: dk.b, tune: dk.tune };
  push({ id: 'top-speed-draft', cat: 'top', title: '400 mph drafting car', sub: 'Street top speed behind another car',
    note: 'With a full draft, drag nearly disappears and the game\'s hard cap of 400 mph (internal speed 200) becomes the limit. Gear it so top gear reaches 400 before the rev limiter.' },
  d.car.id, d.parts, d.tune, 'top', { drafting: 0.8 });
}

const json = JSON.stringify(out, null, 1);
fs.writeFileSync(path.join(ROOT, 'data/presets.json'), json + '\n');
fs.writeFileSync(path.join(ROOT, 'data/presets.js'), `/* Generated by scripts/gen-presets.js — do not edit by hand. */\nwindow.PCR_PRESETS = ${JSON.stringify(out)};\n`);
log(`wrote ${out.length} presets`);
