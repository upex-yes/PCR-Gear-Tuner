/* PCR Tuner · race.js: the Race page: result, race-against options, head to head, Rate my run, submitting a run, tournament odds, run sheet. */
import { $, GEARS, P, PL, PRESETS, RUNS, S, baseOpts, carName, clamp, clsIcon, compute, esc, f0, f1, f2, f3, findCar, findPart, isTop, save, slot, spd, toast, tuneOf, uLbl } from './core.js';
import { go, registerPage, seg, update } from './router.js';
import { getSaved } from './garage.js';
import { bindLc, kpis, launchHtml, warnings } from './tune.js';
import { chart } from './charts.js';
import { replay } from './replay.js';
import { setupLines, share, shareUrl } from './share.js';

/* ================================================================ RACE */
function ghostOptions() {
  const opts = [];
  if (S.track === 'quarter' && RUNS.wrQuarter) opts.push(['wr', 'vs world record (5.796)']);
  opts.push(['b', `vs Setup ${S.slot === 'A' ? 'B' : 'A'}`]);
  if (S.track === 'quarter') { const lg = LEAGUE_NAME[tournLeague(compute())]; ['quarterfinal', 'semifinal', 'final'].forEach((r, i) => opts.push([`tourn:${i}`, `vs tournament opponent: ${lg} ${r} (new roll each race)`])); }
  getSaved().forEach((b, i) => { if (b.mode === 'build' && b.build && b.build.car) opts.push([`saved:${i}`, `vs saved: ${b.name}`]); });
  PRESETS.filter((p) => p.track === S.track && p.carId).forEach((p) => opts.push([`preset:${p.id}`, `vs ${p.title}`]));
  opts.push(['none', 'Solo run']);
  return opts;
}
/** Simulate another build (a saved build or a preset) with your current driving settings, for the head-to-head. */
let otherCache = { key: null, v: null };
function otherRun(key) {
  const ck = JSON.stringify([key, S.track, S.drive, S.units]);
  if (otherCache.key === ck) return otherCache.v;
  let label, carId, parts, boost = null, ride = 4, tune;
  if (key.startsWith('saved:')) {
    const b = getSaved()[+key.slice(6)]; if (!b || !b.build) return null;
    label = b.name; carId = b.build.car; parts = b.build.parts; boost = b.build.boost; ride = b.build.ride ?? 4; tune = tuneOf(b.tune);
  } else if (key.startsWith('preset:')) {
    const p = PRESETS.find((x) => x.id === key.slice(7)); if (!p) return null;
    label = p.title; carId = p.carId; parts = p.parts; boost = p.boost; tune = { ratios: p.tune.ratios.slice(), fd: p.tune.fd };
  } else return null;
  const car = findCar(carId); if (!car) return null;
  const b = {};
  for (const [s2, val] of Object.entries(parts || {})) { const id = Array.isArray(val) ? val[0] : val && val.id, nm = Array.isArray(val) ? val[1] : val && val.name; const part = findPart(s2, id, nm); if (part) b[s2] = part; }
  const spec = PL.buildSpec(car, b); spec.rideHeight = +ride;
  if (spec.turboPsiMax && boost != null) spec.boostMax = clamp(+boost + 3, 3, spec.turboPsiMax);
  const c = PL.makeModelCar(spec), o = baseOpts(c);
  let launchRpm = c.awd ? c.redline - 200 : c.redline - 300;
  if (!c.awd && spec.launchControl && S.track !== 'top') { const lc = P.bestLaunch(c, tune, o); if (lc && lc.gain > 0.001) launchRpm = lc.rpm - 300; }
  const res = P.simulate(c, tune, { ...o, launchRpm, trace: true });
  const v = { label, carId, res, spec, cls: PL.classRating(spec), garageHp: PL.garageHp(spec), name: carName(car) };
  otherCache = { key: ck, v }; return v;
}
function ghostKey() { const o = ghostOptions().map(([k]) => k), g = S.ghost === 'tourn' ? 'tourn:2' : S.ghost; return o.includes(g) ? g : o[0]; }
$('ghostSel').addEventListener('change', () => { S.ghost = $('ghostSel').value; save(); renderH2H(compute()); replay.reset(); });
function renderRace() {
  const v = compute();
  $('ghostSel').innerHTML = ghostOptions().map(([k, t]) => `<option value="${k}">${t}</option>`).join(''); $('ghostSel').value = ghostKey();
  if (!v.ok) {
    $('raceResult').innerHTML = `<h2>Result</h2><div class="empty">Load a preset or pick a car in the <a href="#garage" data-go="garage">Garage</a>.</div>`;
    $('shiftCard').innerHTML = ''; renderTourn(v); renderRate(v); replay.reset(); chart('time'); return;
  }
  $('raceResult').innerHTML = `<h2>Predicted run <span class="right">${v.info ? clsIcon(PL.classLetter(v.info.cls), 'sm') + ' <span class="muted" style="font-size:12px">class ' + v.info.cls + '</span>' : ''}</span></h2>${kpis(v)}${launchHtml(v)}${warnings(v)}`;
  bindLc();
  $('shiftCard').innerHTML = runSheet(v);
  renderTourn(v);
  renderRate(v);
  renderH2H(v);
  replay.reset();
  chart('time');
}
/* ---------------- head to head */
function renderH2H(v) {
  const card = $('h2hCard'), g = ghostKey();
  if (!v.ok || g === 'none' || g === 'wr' || g.startsWith('tourn')) { card.hidden = true; return; }
  let o;
  if (g === 'b') o = { label: 'Setup ' + (S.slot === 'A' ? 'B' : 'A'), res: v.cmp, spec: v.info && v.info.spec, cls: v.info && v.info.cls, garageHp: v.info && v.info.garageHp, name: v.info ? carName(v.info.car) : '' };
  else o = otherRun(g);
  if (!o) { card.hidden = true; return; }
  card.hidden = false;
  const me = { label: 'You', res: v.res, spec: v.info && v.info.spec, cls: v.info && v.info.cls, garageHp: v.info && v.info.garageHp, name: v.info ? carName(v.info.car) : 'Custom car' };
  const top = isTop();
  const row = (k, a, b, better) => { const wa = better && a != null && b != null && better(a, b), wb = better && a != null && b != null && better(b, a);
    return `<tr><td class="muted">${k}</td><td>${wa ? '<b>' + fmtv(a, k) + '</b>' : fmtv(a, k)}</td><td>${wb ? '<b>' + fmtv(b, k) + '</b>' : fmtv(b, k)}</td></tr>`; };
  const fmtv = (x, k) => x == null ? '–' : typeof x === 'string' ? esc(x) : k === 'Time' ? f3(x) + ' s' : k === 'Trap' || k === 'Top speed' ? f1(spd(x)) + ' ' + uLbl() : k === 'Weight' ? f0(x) + ' lbs' : k === 'Power' ? f0(x) + ' hp' : f0(x);
  const lo = (a, b) => a < b - 1e-9, hi = (a, b) => a > b + 1e-9;
  const rows = [
    row('Car', me.name, o.name), top ? row('Top speed', me.res.topMph, o.res.topMph, hi) : row('Time', me.res.et, o.res.et, lo),
    top ? '' : row('Trap', me.res.trap, o.res.trap, hi), row('Class', me.cls, o.cls), row('Power', me.garageHp, o.garageHp, hi),
    row('Weight', me.spec && me.spec.weight, o.spec && o.spec.weight, lo), row('Shifts', me.res.shifts.length, o.res.shifts.length), row('Finishes in', GEARS[me.res.finishedGear - 1], GEARS[o.res.finishedGear - 1]),
  ].join('');
  const d = top ? me.res.topMph - o.res.topMph : (o.res.et ?? 99) - (me.res.et ?? 99);
  const verdict = Math.abs(d) < (top ? 0.05 : 0.0005) ? 'Dead heat.' : top ? `You're ${f1(Math.abs(spd(d)))} ${uLbl()} ${d > 0 ? 'faster' : 'slower'} at the top.` : `You ${d > 0 ? 'win' : 'lose'} by <b>${Math.abs(d).toFixed(3)} s</b>.`;
  $('h2hBody').innerHTML = `<div class="verdict ${d > 0 ? 'good' : 'bad'}" style="margin-bottom:10px">${verdict} Same driving settings for both. Press Race to watch it.</div>
    <table><thead><tr><th></th><th>You</th><th>${esc(o.label)}</th></tr></thead><tbody>${rows}</tbody></table>`;
}
/* ---------------- rate my run */
['rateTime', 'rateTrap'].forEach((id) => $(id).addEventListener('input', () => { S.rate[id === 'rateTime' ? 'time' : 'trap'] = $(id).value; save(); renderRate(compute()); }));
/** What each common mistake costs on this exact build (time and trap vs the clean run). */
function mistakes(v) {
  const base = { ...v.opts, launchRpm: v.launchRpm }, c = v.c, clean = v.res, hasNos = c.nos > 0;
  const run = (o) => P.simulate(c, v.tune, { ...base, ...o });
  const list = [];
  const add = (name, fix, o, frames) => {
    const r = o ? run(o) : null;
    const dEt = r ? r.et - clean.et : frames / 30, dTrap = r ? spd(r.trap) - spd(clean.trap) : 0;
    if (Number.isFinite(dEt)) list.push({ name, fix, dEt, dTrap });
  };
  add('Late off the line (3 frames)', 'Launch on the green: every frame late costs 0.033 s and the trap stays the same.', null, 3);
  if (c.awd) add('Clutch launch on an AWD car', 'AWD can\'t warm its tires, so use the neutral launch: into N during the countdown, into 1st on the green.', { neutral: false, tireHeat: 86 / 180 });
  else {
    add('Cold tires (no burnout)', 'Do a burnout: aim to have the TIRE HEAT bar on its green line when the lights drop.', { tireHeat: 86 / 180 });
    add('Short burnout', 'Burn a little longer: the bar should still be on its green line (180) at the green.', { tireHeat: 0.8 });
    add('Burnout too long (tires too hot)', 'Let go earlier: tires hotter than the green line (180) launch with less grip. Let go around the orange; they cool about 7 a second while you stage.', { tireHeat: 230 / 180 });
  }
  if (hasNos) {
    add('Nitrous pressed at the green', 'Press nitrous about 1.7 s before the green so it\'s at full strength at launch.', { nosAt: 0 });
    add('Nitrous 1 s into the run', 'Press nitrous during the countdown, not after launch.', { nosAt: 1 });
  }
  add('Launching at low revs', v.usingLC ? `Set launch control to ${f0(v.lc.rpm)} rpm and hold the throttle down while staged.` : 'Hold the throttle pinned while staged.', { launchRpm: Math.max(3000, c.redline - 3500) });
  add('Shifting early (1,000 rpm short)', 'Shift just before the limiter (the Shift @ column in the gear table).', { shift: c.redline - 1000 });
  add('Shifting at the limiter', 'Shift a frame earlier: a shift that touches the limiter loses that frame\'s drive.', { shiftCutAlways: true, shift: c.redline - 1 });
  add('Slow shifts', 'Shift as soon as you reach the limiter; sitting on it gives no drive.', { minShiftGap: 0.6 });
  return list;
}
function renderRate(v) {
  const body = $('rateBody');
  // don't rewrite a box while it's being typed in: a number input reads "6." as "6", which would eat the period
  for (const [id, k] of [['rateTime', 'time'], ['rateTrap', 'trap']]) { const el = $(id); if (document.activeElement !== el && el.value !== String(S.rate[k] ?? '')) el.value = S.rate[k] ?? ''; } $('rateTrapLbl').textContent = `Trap speed, ${uLbl()} (optional)`;
  if (!v.ok || isTop()) { body.innerHTML = v.ok ? '<p class="note">Rate my run works on drag times. Switch to a drag track.</p>' : ''; return; }
  const ms = mistakes(v);
  const t = parseFloat(S.rate.time), trap = parseFloat(S.rate.trap), clean = v.res.et;
  const table = `<table><thead><tr><th>Mistake</th><th>Costs</th><th>Trap</th></tr></thead><tbody>${ms.map((m) => `<tr><td>${m.name}</td><td>+${m.dEt.toFixed(3)} s</td><td>${Math.abs(m.dTrap) < 0.05 ? 'same' : (m.dTrap > 0 ? '+' : '−') + Math.abs(m.dTrap).toFixed(1)}</td></tr>`).join('')}</tbody></table>`;
  if (!(t > 1)) { body.innerHTML = `<p class="note">Enter your real time for this build and tune. A clean run predicts <b>${f3(clean)} s</b>. Here's what the usual mistakes cost on this build:</p>${table}`; return; }
  const gap = t - clean, trapDiff = trap > 0 ? trap - spd(v.res.trap) : null;
  let verdict, cls = 'good';
  if (gap < -0.03) { verdict = `<b>${(-gap).toFixed(3)} s quicker</b> than the model's clean run. Either you've got technique the model doesn't (please share the run!), or the build in the game differs from this one.`; }
  else if (gap <= 0.03) verdict = `<b>A clean run.</b> Within ${Math.abs(gap).toFixed(3)} s of the model's best for this build.`;
  else if (gap <= 0.08) { verdict = `<b>Good run</b>, ${gap.toFixed(3)} s off a clean one.`; cls = 'ok'; }
  else { verdict = `<b>${gap.toFixed(3)} s off</b> a clean run (${f3(clean)} s). There's time to find.`; cls = 'bad'; }
  let likely = '';
  if (gap > 0.03) {
    const late = Math.min(3, Math.max(1, Math.round(gap * 30))); // a real launch delay is a few frames at most
    const scale = (m) => m.name.startsWith('Late off') ? { ...m, dEt: late / 30, name: `Late off the line (~${late} frame${late > 1 ? 's' : ''})` } : m;
    const scored = ms.map(scale).map((m) => {
      const tErr = (m.dEt - gap) / Math.max(0.03, gap * 0.35);
      const pErr = trapDiff == null ? 0 : (m.dTrap - trapDiff) / 2;
      return { ...m, score: tErr * tErr + pErr * pErr };
    }).sort((a, b) => a.score - b.score).slice(0, 2);
    likely = `<div class="sub2">Most likely</div>${scored.map((m) => `<div class="hint"><b>${m.name}</b> (about +${m.dEt.toFixed(3)} s${m.dTrap && Math.abs(m.dTrap) >= 0.05 ? `, trap ${m.dTrap > 0 ? '+' : '−'}${Math.abs(m.dTrap).toFixed(1)}` : ''}). ${m.fix}</div>`).join('')}
      ${trapDiff == null ? '<p class="note">Add your trap speed to tell launch problems (same trap, slower time) from shifting and nitrous problems (lower trap).</p>' : ''}`;
  }
  body.innerHTML = `<div class="verdict ${cls}">${verdict}</div>${likely}<details style="margin-top:10px"><summary class="muted">What each mistake costs on this build</summary>${table}</details>
    <div class="row" style="margin-top:12px;align-items:center"><button class="btn sm" id="submitRun"><svg><use href="#i-share"/></svg>Submit this run</button><span class="note" style="margin:0">Opens a GitHub issue with this build, tune and time filled in. Add a video or screenshot and it helps make the model better.</span></div>`;
  $('submitRun').addEventListener('click', () => submitRun(v, t, trap));
}
/** Open a pre-filled run submission (GitHub issue form, .github/ISSUE_TEMPLATE/submit-run.yml). */
function submitRun(v, t, trap) {
  if (S.mode === 'build' && !v.info) { toast('Pick a car first'); return; }
  const car = S.mode === 'build' ? carName(v.info.car) : 'Custom car';
  const q = new URLSearchParams({
    template: 'submit-run.yml',
    title: `[Run] ${car} · ${t.toFixed(3)} s · ${P.TRACKS[S.track].label}`,
    time: t.toFixed(3), trap: trap > 0 ? `${trap} ${uLbl()}` : '', track: P.TRACKS[S.track].label, car,
    setup: setupLines(v).join('\n') + `\n\nModel's clean run: ${f3(v.res.et)} s`, share: shareUrl(),
  });
  window.open('https://github.com/upex-yes/PCR-Gear-Tuner/issues/new?' + q.toString(), '_blank', 'noopener');
}
/* ---------------- tournament odds */
// tournament leagues by class: Light Cup A-D, Semi-Pro Kings F-R1, Pro League R2 and X
const LEAGUE_NAME = { light: 'Light Cup', king: 'Semi-Pro Kings', pro: 'Pro League' };
const LEAGUE_CLASSES = { light: 'A–D', king: 'F, S, R and R1', pro: 'R2 and X' };
const leagueOfLetter = (L) => (['A', 'B', 'C', 'D'].includes(L) ? 'light' : ['F', 'S', 'R', 'R1'].includes(L) ? 'king' : ['R2', 'X'].includes(L) ? 'pro' : null);
/** The league this car is allowed into (from its class), or the picked one when the class isn't known. */
const tournLeague = (v) => (v && v.info && v.info.cls != null && leagueOfLetter(PL.classLetter(v.info.cls))) || S.tourn.league;
const paintLeague = seg('tLeague', [['light', 'Light Cup'], ['king', 'Semi-Pro Kings'], ['pro', 'Pro League']], () => S.tourn.league, (v) => { S.tourn.league = v; if (typeof replay !== 'undefined') replay.reset(); });
$('tSkill').addEventListener('change', () => { S.tourn.skill = +$('tSkill').value; update(); });
const pct = (x) => `${Math.round(x * 100)}%`;
function renderTourn(v) {
  paintLeague(); $('tSkill').value = String(S.tourn.skill);
  const body = $('tournBody');
  if (!v.ok) { body.innerHTML = '<div class="empty">Load a car to see its odds.</div>'; return; }
  if (S.track !== 'quarter') { body.innerHTML = '<p class="note">Tournaments are ¼ mile only. Switch the track to ¼ mile to see your odds.</p>'; return; }
  const base = { ...v.opts, launchRpm: v.launchRpm };
  const known = !!(v.info && v.info.cls != null), lg = tournLeague(v);
  $('tLeagueField').hidden = known;
  const odds = (tune, et) => P.tournamentOdds(v.c, tune, base, et, { league: lg, sigma: +S.tourn.skill, samples: 300 });
  const o = odds(v.tune, v.res.et);
  const zeroed = (v.tune.ratios[5] || 0) < 0.05;
  const alt = zeroed ? { ...v.tune, ratios: [...v.tune.ratios.slice(0, 5), +(v.tune.ratios[4] * 0.85).toFixed(2)] } : { ...v.tune, ratios: [...v.tune.ratios.slice(0, 5), 0] };
  const oa = odds(alt, P.simulate(v.c, alt, base).et);
  const rows = o.rounds.map((r) => `<tr><td>${r.name}</td><td>${f3(r.oppMedian)} <span class="muted">(${f3(r.oppBest)}–${f3(r.oppWorst)})</span></td><td><b>${pct(r.win)}</b></td></tr>`).join('');
  const diff = oa.champion - o.champion;
  const altLine = zeroed
    ? `This tune has a zeroed 6th (a glitch tune). With a normal 6th instead: <b>${pct(oa.champion)}</b> to win it all (${diff >= 0 ? '+' : ''}${Math.round(diff * 100)} points).`
    : `With 6th set to 0 (the glitch tune): <b>${pct(oa.champion)}</b> to win it all (${diff >= 0 ? '+' : ''}${Math.round(diff * 100)} points).${diff > 0.02 ? ' <button class="btn sm" id="tGlitch">Zero 6th</button>' : ''}`;
  const where = known ? `<p class="note" style="margin-top:0">Class ${v.info.cls} (${PL.classLetter(v.info.cls)}) races in the <b>${LEAGUE_NAME[lg]}</b>, for classes ${LEAGUE_CLASSES[lg]}.</p>` : `<p class="note" style="margin-top:0">${LEAGUE_NAME[lg]} is for classes ${LEAGUE_CLASSES[lg]}.</p>`;
  body.innerHTML = `${where}<table><thead><tr><th>Round</th><th>Opponent's time</th><th>You win</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="kpi" style="margin-top:10px"><span class="muted">Win the whole tournament</span> <b style="font-size:22px">${pct(o.champion)}</b> <span class="muted">· your time ${f3(v.res.et)} s</span></div>
    <p class="note">${altLine}</p>
    ${v.c.awd ? '<p class="note" style="color:var(--warn,#f5b041)">AWD: these odds assume the opponent launches like a 2WD car. Only 2WD opponents have been measured so far, and an AWD copy may launch weaker, so your real odds could be better.</p>' : ''}
    <p class="note">The opponent copies your car's performance and tune, but looks like a random car with your drivetrain. Each round the game rolls its power, how late it reacts to the green and how long it waits on each shift (decoded from the game and checked in real tournament rounds). Its position is rounded up every frame, worth about 2 frames over a quarter mile, so you can cross the line first and still lose. Pick a round under the race replay to race a fresh opponent each time.</p>`;
  const gb = $('tGlitch'); if (gb) gb.addEventListener('click', () => { slot().ratios[5] = 0; slot().mode = 'manual'; update(); toast('6th gear zeroed: the opponent gets a dead top gear'); });
}
/** Step-by-step instructions for driving this exact run. */
function runSheet(v) {
  const { c, res } = v, steps = [];
  if (c.awd) steps.push(['Burnout', 'None: AWD cars can\'t do a burnout, so warm tires don\'t matter. Use the neutral launch below.']);
  else steps.push(['Burnout', +S.drive.heat >= 1 ? 'Burn out, then let go so the TIRE HEAT bar is sitting on its <b>green line</b> (180) when the lights drop. It cools about 7 a second while you stage, so let go around the orange; holding it into the red costs time.' : 'Do a burnout first: warm tires launch much harder.']);
  if (!isTop()) {
    if (c.awd) steps.push(['Stage', `During the countdown, shift down into <b>N</b> and hold the throttle on the limiter (about <b>${f0(v.launchRpm)} rpm</b>).`]);
    else steps.push(['Stage', v.usingLC ? `Set launch control to <b>${f0(v.lc.rpm)} rpm</b>. Hold the clutch in and the throttle down while the countdown runs.` : `Hold the clutch in and the throttle pinned (about <b>${f0(v.launchRpm)} rpm</b>) while the countdown runs.`]);
  }
  if (c.nos > 0 && S.drive.nosAt > -90) steps.push(['Nitrous', S.drive.nosAt < 0 ? `Press nitrous about <b>${-S.drive.nosAt} s before the green</b> (roughly a second into the countdown). It takes 1 s to kick in and is at full strength when the lights drop.` : S.drive.nosAt === 0 ? 'Press nitrous at launch.' : `Press nitrous ${S.drive.nosAt} s into the run.`]);
  steps.push(['Launch', c.awd ? 'Shift into 1st on the green and keep the throttle down. The timer starts at the green, not when you move.' : 'Drop the clutch on the green. The timer starts at the green, not when you move.']);
  res.shifts.forEach((s) => steps.push([`${GEARS[s.from - 1]} → ${GEARS[s.from]}`, `at <b>${f0(spd(s.mph))} ${uLbl()}</b> · ${f0(s.rpm)} rpm · ${f2(s.t)} s`]));
  steps.push(['Finish', isTop() ? `Hold it flat: ${f1(spd(res.topMph))} ${uLbl()} in ${GEARS[res.finishedGear - 1]}.` : `Cross the line in ${GEARS[res.finishedGear - 1]} at ${f1(spd(res.trap))} ${uLbl()}.`]);
  return `<h2>How to drive it</h2><table style="margin-top:0"><tbody>${steps.map(([k, t]) => `<tr><td style="white-space:nowrap;color:var(--muted);width:1%"><b>${k}</b></td><td style="text-align:left">${t}</td></tr>`).join('')}</tbody></table>
    <p class="note">Shift just before the limiter, never at it: a shift that touches the limiter loses a frame of drive. Every shift drops boost to about 10%, so fewer, well-timed shifts win. The countdown starts once both cars have finished their burnouts (4.3 s). Full guide: <a href="docs/TECHNIQUE.md">technique</a>.</p>`;
}

registerPage('race', renderRace);


export { ghostOptions, otherCache, otherRun, ghostKey, renderRace, renderH2H, mistakes, renderRate, submitRun, LEAGUE_NAME, LEAGUE_CLASSES, leagueOfLetter, tournLeague, paintLeague, pct, renderTourn, runSheet };
