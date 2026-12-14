/* PCR Tuner · tune.js: the Tune page: gear rows, auto spacing, best tune/final drive, target speed, driving settings, gear table. */
import { LEAGUE_NAME, tournLeague, $, GEARS, P, PL, S, TRACK_ITEMS, clamp, compute, f0, f1, f2, f3, fromSpd, isTop, other, slot, spd, toast, tuneOf, uLbl } from './core.js';
import { go, registerPage, seg, update } from './router.js';
import { chart } from './charts.js';

/* ================================================================ TUNE */
const paintTrack = seg('trackSeg', TRACK_ITEMS, () => S.track, (v) => { S.track = v; });
const paintSlot = seg('slotSeg', null, () => S.slot, (v) => { S.slot = v; buildGears(); });
const paintRatio = seg('ratioSeg', null, () => slot().mode, (v) => { slot().mode = v; if (v === 'ladder') applyLadder(); buildGears(); });
const paintShift = seg('shiftSeg', null, () => S.shiftMode, (v) => { S.shiftMode = v; });
const paintGoal = seg('goalSeg', null, () => S.tuneGoal || 'time', (v) => { S.tuneGoal = v; });
$('draftIn').addEventListener('change', () => { S.drive.drafting = $('draftIn').checked; update(); });
[['d_heat', 'heat'], ['d_shift', 'shiftGap'], ['d_nos', 'nosAt'], ['d_launch', 'launch'], ['d_ltype', 'launchType']].forEach(([id, k]) => $(id).addEventListener('change', () => { S.drive[k] = k === 'launch' || k === 'launchType' ? $(id).value : parseFloat($(id).value); update(); }));
$('d_launchRpm').addEventListener('input', () => { const v = parseFloat($('d_launchRpm').value); if (Number.isFinite(v)) { S.drive.launchRpm = v; update(); } });
$('shiftRpm').addEventListener('input', () => { const v = parseFloat($('shiftRpm').value); if (Number.isFinite(v)) { S.shiftRpm = v; update(); } });
$('ladderShift').addEventListener('input', () => { const v = parseFloat($('ladderShift').value); if (Number.isFinite(v)) { slot().ladderShift = v; applyLadder(); refreshGears(); update(); } });
$('ladderAfter').addEventListener('input', () => { const v = parseFloat($('ladderAfter').value); if (Number.isFinite(v)) { slot().ladderAfter = v; applyLadder(); refreshGears(); update(); } });
const setSel = (id, val) => { const el = $(id); const opt = [...el.options].find((o) => o.value === String(val) || Math.abs(parseFloat(o.value) - parseFloat(val)) < 0.01); if (opt) el.value = opt.value; };

function gearRow(i, label, sub) {
  return `<div class="gear${i === 'fd' ? ' fd' : ''}" data-i="${i}"><div class="gl">${label}<small>${sub}</small></div><div class="mx"></div>
    <div class="ctl"><button type="button" data-d="-1" aria-label="Decrease">−</button><input type="number" inputmode="decimal" step="0.01" aria-label="${label}"><button type="button" data-d="1" aria-label="Increase">+</button></div>
    <input type="range" step="0.01" aria-label="${label} slider"></div>`;
}
function buildGears() {
  const box = $('gears');
  box.innerHTML = GEARS.map((g, i) => gearRow(i, g, '')).join('') + gearRow('fd', 'Final', 'drive');
  box.querySelectorAll('.gear').forEach((row) => {
    const i = row.dataset.i, isFd = i === 'fd', lim = isFd ? P.FD_LIMITS : P.RATIO_LIMITS;
    const range = row.querySelector('input[type=range]'), numIn = row.querySelector('input[type=number]');
    range.min = numIn.min = lim.min; range.max = numIn.max = lim.max;
    const set = (v, from) => {
      v = clamp(P.round2(v), lim.min, lim.max);
      if (isFd) slot().fd = v;
      else { slot().ratios[i] = v; if (slot().mode === 'ladder') { if (+i === 0) applyLadder(); else { slot().mode = 'manual'; paintRatio(); } } }
      refreshGears(from); update();
    };
    range.addEventListener('input', () => set(parseFloat(range.value), range));
    numIn.addEventListener('input', () => { const v = parseFloat(numIn.value); if (Number.isFinite(v)) set(v, numIn); });
    numIn.addEventListener('blur', () => refreshGears());
    row.querySelectorAll('.ctl button').forEach((b) => {
      let t, rep;
      const step = () => set((isFd ? slot().fd : slot().ratios[i]) + 0.01 * +b.dataset.d);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); step(); t = setTimeout(() => { rep = setInterval(step, 60); }, 380); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, () => { clearTimeout(t); clearInterval(rep); }));
    });
  });
  refreshGears();
}
function refreshGears(skip) {
  const v = compute();
  $('gears').querySelectorAll('.gear').forEach((row) => {
    const i = row.dataset.i, isFd = i === 'fd';
    const val = isFd ? slot().fd : slot().ratios[i];
    const lim = isFd ? P.FD_LIMITS : P.RATIO_LIMITS;
    const range = row.querySelector('input[type=range]'), numIn = row.querySelector('input[type=number]');
    if (range !== skip) range.value = val;
    if (numIn !== skip && document.activeElement !== numIn) numIn.value = (+val).toFixed(2);
    range.style.setProperty('--p', ((val - lim.min) / (lim.max - lim.min) * 100) + '%');
    range.disabled = !isFd && slot().mode === 'ladder' && +i > 0;
    const mx = row.querySelector('.mx');
    if (!isFd && v.ok) mx.textContent = `max ${f0(spd(P.mphAt(v.c.redline, P.effectiveRatio(val, +i, slot().fd))))} ${uLbl()}`;
    else mx.textContent = isFd && slot().fd > 5.31 ? 'no effect above 5.31' : '';
  });
}
function applyLadder() { const s = slot(); s.ratios = P.ladder(s.ratios[0], s.ladderShift, s.ladderAfter, 6).map((r) => clamp(r, 0, 4)); }
function setTune(t) { const s = slot(); s.ratios = t.ratios.map(P.round2); s.fd = P.round2(t.fd); s.mode = 'manual'; buildGears(); update(); }

$('optBtn').addEventListener('click', () => {
  const v = compute(); if (!v.ok) { toast('Set up a car first'); return; }
  const btn = $('optBtn'); btn.classList.add('busy'); btn.lastChild.textContent = 'Searching…';
  setTimeout(() => {
    // with launch control on Best, tune the gears and the launch control setting together
    const o = S.drive.launch === 'auto' && v.hasLC ? P.optimizeWithLaunch(v.c, { ...v.opts, restarts: 24 }) : P.optimize(v.c, { ...v.opts, restarts: 24 });
    let note = '';
    if (S.tuneGoal === 'tourn' && S.track === 'quarter') {
      // tournaments: the quickest tune or its glitch-6th version, whichever wins the whole league more often
      const lg = tournLeague(v), t = P.tournamentTune(v.c, o.tune, v.opts, { league: lg, sigma: +S.tourn.skill, samples: 300 });
      setTune(t.best.tune);
      note = `${Math.round(t.best.odds.champion * 100)}% to win the ${LEAGUE_NAME[lg]}${t.best.glitch ? ' with a glitch 6th' : ''} · `;
    } else setTune(o.tune);
    btn.classList.remove('busy'); btn.lastChild.textContent = 'Best tune for track';
    const r = compute().res; toast(isTop() ? `Top speed ${f1(spd(r.topMph))} ${uLbl()}` : `${note}${f3(r.et)} s at ${f1(spd(r.trap))} ${uLbl()}`);
  }, 30);
});
$('fitBtn').addEventListener('click', () => {
  const v = compute(); if (!v.ok) return;
  const f = P.fitFinalDrive(v.c, tuneOf(slot()), v.opts);
  slot().fd = f.fd; refreshGears(); update();
  toast(f.capped === 'high' ? `Best at the max FD (${f2(f.fd)}). Shorter gears may help.` : f.capped === 'low' ? `Best at FD ${f2(f.fd)}. Taller gears may help.` : `Final drive ${f2(f.fd)}`);
});
$('glitchBtn').addEventListener('click', () => { slot().ratios[5] = 0; slot().mode = 'manual'; buildGears(); update(); toast('6th gear zeroed: tournament opponents get a dead top gear'); });
$('copyAB').addEventListener('click', () => { const o = S.slot === 'A' ? 'B' : 'A'; S.slots[o] = JSON.parse(JSON.stringify(slot())); update(); toast(`Copied to Setup ${o}`); });
$('stockBtn').addEventListener('click', () => { setTune(P.DEFAULT_TUNE); toast('Game default gearing'); });
$('targetBtn').addEventListener('click', () => {
  const v = compute(); $('targetLbl').textContent = `Speed (${uLbl()})`;
  if (v.ok) $('targetMph').value = Math.round(spd(isTop() ? v.res.topMph : v.res.trap));
  targetPreview(); $('targetDlg').showModal();
});
function targetCalc() {
  const v = compute(); const mph = fromSpd(parseFloat($('targetMph').value));
  const red = v.ok ? v.c.redline : 8000;
  const rpm = S.shiftMode === 'auto' ? red : Math.min(S.shiftRpm, red);
  return { fd: P.fdForSpeed(slot().ratios[5] || slot().ratios[4], mph, rpm), rpm };
}
function targetPreview() { const { fd, rpm } = targetCalc(); $('targetNote').textContent = fd == null ? '' : fd > 5.31 ? `Needs FD ${f2(fd)}, past the game's limit. Shorten top gear instead.` : fd < 0 ? 'Not reachable with this top gear.' : `Final drive ${f2(fd)} puts top gear at ${f0(rpm)} rpm at that speed.`; }
$('targetMph').addEventListener('input', targetPreview);
$('targetUseSim').addEventListener('click', () => { const v = compute(); if (v.ok) { $('targetMph').value = Math.round(spd(isTop() ? v.res.topMph : v.res.trap)); targetPreview(); } });
$('targetApply').addEventListener('click', () => { const { fd } = targetCalc(); if (fd != null && fd > 0) { slot().fd = clamp(P.round2(fd), 0, 5); refreshGears(); update(); } $('targetDlg').close(); });
$('targetCancel').addEventListener('click', () => $('targetDlg').close());

function kpis(v) {
  const res = v.res, cmp = v.cmp, other = S.slot === 'A' ? 'B' : 'A';
  const d = (val, dp, higher, unit) => {
    if (val == null || !Number.isFinite(val) || Math.abs(val) < Math.pow(10, -dp) / 2) return `<div class="d">${val == null ? '' : 'same as ' + other}</div>`;
    const good = higher ? val > 0 : val < 0;
    return `<div class="d ${good ? 'good' : 'bad'}">${val > 0 ? '+' : '−'}${Math.abs(val).toFixed(dp)} ${unit} vs ${other}</div>`;
  };
  if (isTop()) {
    return `<div class="kpis"><div class="kpi hero"><div class="k">Top speed</div><div class="v">${f1(spd(res.topMph))}<small>${uLbl()}</small></div>${d(spd(res.topMph) - spd(cmp.topMph), 1, true, uLbl())}</div>
      <div class="kpi"><div class="k">Reached in</div><div class="v">${f1(res.timeTo(res.topMph - 2))}<small>s</small></div><div class="d">within 2 ${uLbl()}</div></div>
      <div class="kpi"><div class="k">Top gear</div><div class="v">${GEARS[res.finishedGear - 1]}</div><div class="d">${f0(res.finishRpm)} rpm</div></div></div>`;
  }
  return `<div class="kpis"><div class="kpi hero"><div class="k">Time · ${P.TRACKS[S.track].label}</div><div class="v">${res.et != null ? f3(res.et) + '<small>s</small>' : 'DNF'}</div>${d(cmp.et != null && res.et != null ? res.et - cmp.et : null, 3, false, 's')}</div>
    <div class="kpi"><div class="k">Trap</div><div class="v">${f1(spd(res.trap))}<small>${uLbl()}</small></div>${d(spd(res.trap) - spd(cmp.trap), 1, true, uLbl())}</div>
    <div class="kpi"><div class="k">Finishes in</div><div class="v">${GEARS[res.finishedGear - 1]}</div><div class="d">${f0(res.finishRpm)} rpm</div></div></div>`;
}
function launchHtml(v) {
  if (isTop() || !v.lc) return '';
  const lc = v.lc;
  if (lc.gain < 0.002) return `<div class="lc off"><div class="txt"><div class="k">Launch control</div><div class="v" style="font-size:16px">Not needed</div><div class="d">Launching off the rev limiter is just as quick with this tune.</div></div></div>`;
  // the garage build's ECU has no launch control: don't tell them to set it, say what an upgrade would gain
  if (v.hasLC === false) return `<div class="lc off"><div class="txt"><div class="k">Launch control</div><div class="v" style="font-size:16px">${v.info && v.info.b.ecu ? 'Not on this ECU' : 'No ECU fitted'}</div><div class="d">Launch off the rev limiter. A +2STEP or FLUX ECU set to ${f0(lc.rpm)} rpm would be <b>${lc.gain.toFixed(3)} s</b> quicker.</div></div></div>`;
  const state = v.usingLC ? '<span class="chip good">In this prediction</span>' : v.hasLC && S.drive.launch !== 'auto' ? '<button class="btn sm ghost" id="lcUse">Use it</button>' : '<span class="chip">Needs a +2STEP or FLUX ECU</span>';
  return `<div class="lc"><div class="txt"><div class="k">${v.hasLC ? 'Set launch control to' : 'With launch control, set it to'}</div><div class="v">${f0(lc.rpm)}<small>rpm</small></div><div class="d"><b>${lc.gain.toFixed(3)} s</b> quicker than launching off the limiter</div></div>${state}</div>`;
}
function warnings(v) {
  const res = v.res, tune = v.tune, c = v.c, w = [];
  if (!isTop() && res.limiterFramesTop > P.FPS) w.push(`You sit on the limiter in top gear for ${f1(res.limiterFramesTop / P.FPS)} s before the line. Try <b>Best final drive</b>.`);
  if (tune.fd > 5.31) w.push('Final drive above 5.31 does nothing (the game caps its effect).');
  if (tune.ratios.some((r, i) => i && i < 5 && r > tune.ratios[i - 1])) w.push('A gear is taller than the one before it.');
  if (S.mode === 'build' && v.info && !PL.intakeFits(v.info.b)) w.push('This intake can\'t be fitted with this turbo in the game.');
  if (isTop() && S.drive.drafting && res.topMph >= 399.5) w.push('You hit the game\'s hard cap of 400 mph. More gearing won\'t go faster.');
  return w.length ? `<div class="warn" style="display:block">${w.join('<br>')}</div>` : '';
}
/** What the Launch method setting means for this car, with the model's time difference. */
function launchTypeHint() {
  const v = compute(); if (!v.ok || isTop() || !v.alt || v.res.et == null || v.alt.et == null) return '';
  const awd = !!v.c.awd, neutral = !!v.opts.neutral, d = v.alt.et - v.res.et;
  const name = (n) => (n ? 'neutral drop' : 'clutch drop');
  const why = awd ? 'AWD can\'t do a burnout, so a clutch drop launches on cold tires.' : 'A clutch drop after a burnout gets the full kick on warm tires.';
  const cmp = Math.abs(d) < 0.0005 ? `A ${name(!neutral)} would be the same.` : `A ${name(!neutral)} would be <b>${f3(Math.abs(d))} s ${d > 0 ? 'slower' : 'quicker'}</b> here.`;
  return `Best for ${awd ? 'AWD' : '2WD'}: <b>${awd ? 'neutral drop' : 'clutch drop'}</b>. ${why} ${cmp}`;
}
function renderTune() {
  paintTrack(); paintSlot(); paintRatio(); paintShift(); paintGoal();
  $('goalRow').hidden = S.track !== 'quarter';
  $('goalHint').textContent = (S.tuneGoal || 'time') === 'tourn' ? 'Picks the tune that wins your whole league most often, trying a glitch 6th too (tournaments are ¼ mile only).' : 'Picks the quickest time.';
  $('draftRow').hidden = S.track !== 'top'; $('draftIn').checked = !!S.drive.drafting;
  setSel('d_heat', S.drive.heat); setSel('d_shift', S.drive.shiftGap); setSel('d_nos', S.drive.nosAt); $('d_launch').value = S.drive.launch;
  $('d_ltype').value = S.drive.launchType || 'auto'; $('ltypeHint').innerHTML = launchTypeHint();
  $('launchRpmField').hidden = S.drive.launch !== 'custom'; if (document.activeElement !== $('d_launchRpm')) $('d_launchRpm').value = S.drive.launchRpm;
  $('shiftRpmField').hidden = S.shiftMode !== 'fixed'; if (document.activeElement !== $('shiftRpm')) $('shiftRpm').value = S.shiftRpm;
  $('ladderBox').style.display = slot().mode === 'ladder' ? '' : 'none';
  for (const k of ['ladderShift', 'ladderAfter']) if (document.activeElement !== $(k)) $(k).value = slot()[k];
  $('otherSlot').textContent = S.slot === 'A' ? 'B' : 'A';
  refreshGears();
  const v = compute();
  if (!v.ok) { $('tuneResult').innerHTML = `<h2>Prediction</h2><div class="empty">Pick a car in the <a href="#garage" data-go="garage">Garage</a> or load a preset first.</div>`; $('gearTable').innerHTML = ''; chart('rpm'); return; }
  $('tuneResult').innerHTML = `<h2>Prediction <span class="right"><button class="btn sm primary" data-go="race"><svg><use href="#i-flag"/></svg>Race it</button></span></h2>${kpis(v)}${launchHtml(v)}${warnings(v)}`;
  bindLc();
  gearTable(v);
  chart('rpm');
}
function bindLc() { document.querySelectorAll('#lcUse').forEach((b) => b.addEventListener('click', () => { S.drive.launch = 'auto'; update(); })); }
function gearTable(v) {
  const { c, res, tune } = v;
  const effs = tune.ratios.map((r, i) => P.effectiveRatio(r, i, tune.fd));
  const shiftsBy = Object.fromEntries(res.shifts.map((s) => [s.from, s]));
  const maxTop = P.mphAt(c.redline, Math.min(...effs.filter((e) => e > 0.05)));
  let html = `<thead><tr><th>Gear</th><th>Ratio</th><th>Max ${uLbl()}</th><th>Shift @</th><th>Drops to</th></tr></thead><tbody>`;
  effs.forEach((e, i) => {
    const top = P.mphAt(c.redline, e), sh = shiftsBy[i + 1];
    const at = sh ? sh.rpm : c.redline;
    const after = i < effs.length - 1 && sh ? f0((at - 1300) * (effs[i + 1] / e) + 1300) : '–';
    html += `<tr><td><b>${GEARS[i]}</b></td><td>${f2(tune.ratios[i])}</td><td>${f0(spd(top))}<span class="gb" style="width:${Math.max(2, Math.min(1, top / maxTop) * 40)}px"></span></td><td>${sh ? f0(sh.rpm) : '–'}</td><td>${after}</td></tr>`;
  });
  $('gearTable').innerHTML = html + '</tbody>';
}

registerPage('tune', renderTune);


export { paintTrack, paintSlot, paintRatio, paintShift, setSel, gearRow, buildGears, refreshGears, applyLadder, setTune, targetCalc, targetPreview, kpis, launchHtml, warnings, renderTune, bindLc, gearTable };
