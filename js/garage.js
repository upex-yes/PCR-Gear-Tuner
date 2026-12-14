/* PCR Tuner · garage.js: the Garage page: car and part search, stats, saved builds and "Find a better build". */
import { LEAGUE_NAME, baseOpts, leagueOfLetter, $, DB, P, PL, S, SAVED, SLOTS, SLOT_LABEL, TRACK_ITEMS, carName, carSub, clamp, clsIcon, compute, defTune, esc, f0, f1, f2, f3, findCar, findPart, fmt$, isTop, save, shownPsi, slot, spd, sprite, statOf, toast, uLbl } from './core.js';
import { registerPage, seg, update } from './router.js';
import { loadBuild } from './presets.js';
import { buildGears } from './tune.js';
import { share } from './share.js';

/* ================================================================ search boxes */
const boxes = [];
function searchBox(input, { items, onPick, emptyLabel, display }) {
  const list = document.createElement('div'); list.className = 'ac'; list.hidden = true; list.setAttribute('role', 'listbox');
  input.parentNode.appendChild(list);
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'false');
  let rows = [], on = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); on = -1; };
  const open = () => {
    rows = items(input.value.trim().toLowerCase());
    if (emptyLabel) rows.unshift({ value: null, title: emptyLabel });
    list.innerHTML = rows.map((r, i) => `<div data-i="${i}">${r.img ? `<img class="px" src="${r.img}" alt="" loading="lazy">` : ''}<span class="tx"><b>${esc(r.title)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>${r.tag ? `<span class="tg">${esc(r.tag)}</span>` : ''}</div>`).join('') || '<div><small>Nothing matches. Try fewer letters.</small></div>';
    list.hidden = false; input.setAttribute('aria-expanded', 'true'); on = -1;
  };
  const refresh = () => { input.value = display(); input.classList.toggle('picked', !!input.value); };
  const pick = (r) => { onPick(r ? r.value : null); close(); refresh(); };
  input.addEventListener('input', open);
  input.addEventListener('focus', () => { input.select(); open(); });
  input.addEventListener('keydown', (e) => {
    const els = [...list.querySelectorAll('div[data-i]')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (list.hidden) open();
      on = clamp(on + (e.key === 'ArrowDown' ? 1 : -1), 0, els.length - 1);
      els.forEach((el, i) => el.classList.toggle('on', i === on)); if (els[on]) els[on].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const first = emptyLabel && rows.length > 1 && input.value.trim() ? 1 : 0;
      const r = rows[on >= 0 ? on : first]; if (r) pick(r);
    } else if (e.key === 'Escape') { close(); refresh(); input.blur(); }
  });
  list.addEventListener('mousedown', (e) => { const el = e.target.closest('div[data-i]'); if (el) { e.preventDefault(); pick(rows[+el.dataset.i]); } });
  input.addEventListener('blur', () => setTimeout(() => { close(); refresh(); }, 150));
  refresh();
  const box = { refresh }; boxes.push(box); return box;
}
const words = (q) => q.split(/\s+/).filter(Boolean).map((w) => w.replace(/^#/, ''));
function carItems(q) {
  const ws = words(q);
  const hay = (c) => `${c.id} ${c.name || ''} ${c.region || 'not sold'} ${c.drive}`.toLowerCase();
  const exact = (c) => (ws.length === 1 && ws[0] === String(c.id) ? 1 : 0);
  return DB.cars.filter((c) => ws.every((w) => hay(c).includes(w)))
    .sort((a, b) => exact(b) - exact(a) || (a.name || '~').localeCompare(b.name || '~'))
    .slice(0, 80).map((c) => ({ value: c.id, title: carName(c), sub: `#${c.id} · ${carSub(c)}`, img: sprite(c.id) }));
}
function partItems(slot, q) {
  const ws = words(q);
  const strength = (p) => p.hp ?? p.psi ?? p.shot ?? p.rev ?? 0;
  return (DB.parts[slot] || []).filter((p) => ws.every((w) => `${p.name} ${statOf(slot, p)}`.toLowerCase().includes(w)))
    .sort((a, b) => strength(b) - strength(a) || (a.price || 0) - (b.price || 0)).slice(0, 60)
    .map((p) => ({ value: { id: p.id, name: p.name }, title: p.name, sub: `${statOf(slot, p)} · ${p.price ? fmt$(p.price) : 'free'}`, tag: [p.inShop ? '' : 'crate', slot === 'intake' && PL.heavyIntake(p) ? 'SC / gem turbo only' : ''].filter(Boolean).join(' · ') }));
}

/* ================================================================ GARAGE */
searchBox($('carInput'), {
  items: carItems, emptyLabel: null,
  onPick: (v) => { if (v != null) { S.mode = 'build'; S.build.car = v; paintMode(); update(); } },
  display: () => { const c = findCar(S.build.car); return c ? `${carName(c)}  ·  #${c.id}` : ''; },
});
$('slots').innerHTML = SLOTS.map(([s, label]) => `<div class="field ac-wrap"><label for="p_${s}">${label}</label><input id="p_${s}" type="text" autocomplete="off" spellcheck="false"></div>`).join('');
for (const [s, , none] of SLOTS) {
  $('p_' + s).placeholder = none;
  searchBox($('p_' + s), {
    items: (q) => partItems(s, q), emptyLabel: none,
    onPick: (v) => { if (v) S.build.parts[s] = v; else delete S.build.parts[s]; if (s === 'turbo') S.build.boost = null; update(); },
    display: () => (S.build.parts[s] ? S.build.parts[s].name : ''),
  });
}
const paintMode = seg('modeSeg', null, () => S.mode, (v) => { S.mode = v; });
$('boostIn').addEventListener('input', () => { const v = parseFloat($('boostIn').value); S.build.boost = Number.isFinite(v) ? v : null; update(); });
$('rideIn').addEventListener('change', () => { S.build.ride = +$('rideIn').value; update(); });
const MAN = ['redline', 'peakHp', 'weight', 'boost', 'grip', 'nos', 'disp'];
MAN.forEach((k) => $('m_' + k).addEventListener('input', () => { const v = parseFloat($('m_' + k).value); if (Number.isFinite(v)) { S.manual[k] = v; update(); } }));
$('m_drive').addEventListener('change', () => { S.manual.drive = $('m_drive').value; update(); });
$('clearBtn').addEventListener('click', () => { if (!confirm('Clear the car and its parts?')) return; S.build = { car: null, parts: {}, boost: null, ride: 4 }; boxes.forEach((b) => b.refresh()); update(); });

// owned parts
searchBox($('ownAdd'), {
  items: (q) => SLOTS.flatMap(([s]) => partItems(s, q).map((r) => ({ ...r, value: { slot: s, ...r.value }, sub: SLOT_LABEL[s] + ' · ' + r.sub }))).slice(0, 60),
  onPick: (v) => { if (v) { const k = PL.partKey(v.slot, v); if (!S.owned.includes(k)) S.owned.push(k); update(); } },
  emptyLabel: null, display: () => '',
});
const ownedPart = (k) => { const [s, id, ...nm] = k.split('#'); return { slot: s, p: findPart(s, +id, nm.join('#')) }; };
$('ownChips').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) { S.owned.splice(+b.dataset.i, 1); update(); } });

function statBar(label, val, frac, cls = '') {
  return `<div class="stat"><div class="k"><span>${label}</span><b>${val}</b></div><div class="bar"><i class="${cls}" style="width:${clamp(frac, 0.02, 1) * 100}%"></i></div></div>`;
}
function renderGarage() {
  paintMode();
  $('buildPane').hidden = S.mode !== 'build'; $('manualPane').hidden = S.mode !== 'manual';
  const v = compute(), info = v.info, c = v.ok ? v.c : null;
  // stage
  if (S.mode === 'build' && info) {
    const L = PL.classLetter(info.cls);
    $('stage').innerHTML = `<div class="badge">${clsIcon(L, 'lg')}${info.cls}</div><span class="chip reg">${esc(info.car.region || 'Not sold')} · ${info.car.drive.toUpperCase()}</span><img class="px car" src="${sprite(info.car.id)}" alt="${esc(carName(info.car))}">`;
  } else if (S.mode === 'manual') {
    $('stage').innerHTML = `<div class="placeholder"><svg width="48" height="48" style="color:var(--faint)"><use href="#i-garage"/></svg><br>Custom car from dyno numbers</div>`;
  } else {
    $('stage').innerHTML = `<div class="placeholder"><b style="font-size:17px;color:var(--text)">Pick your car</b><br>Search below, or load one from Presets</div>`;
  }
  // stats
  if (c && S.mode === 'build') {
    const sp = info.spec;
    const peak = (nos) => { let best = 0; for (let r = 1000; r <= sp.redline; r += 25) best = Math.max(best, P.engineAt(c, r, sp.boostMax, nos).HP); return best; };
    const dyn = peak(0);
    $('statsSrc').innerHTML = `<span class="muted" style="font-size:12px">${esc(carName(info.car))} · #${info.car.id}</span>`;
    $('statsBody').innerHTML = `<div class="stats">
      ${statBar('Power', f0(info.garageHp) + ' hp', info.garageHp / 4000, info.garageHp > 2000 ? 'blue' : '')}
      ${statBar('Top speed', f0(spd(c.maxXspeed * 2 * (S.drive.drafting && S.track === 'top' ? 1.8 : 1))) + ' ' + uLbl(), c.maxXspeed * 2 / 300)}
      ${statBar('Weight', f0(sp.weight) + ' lbs', sp.weight / 5000)}
      ${statBar('Grip', f0(sp.grip + 350), (sp.grip + 350) / 2000)}
    </div>
    <div class="chips" style="margin-top:14px">
      <span class="chip">Dyno <b>${f0(dyn)}</b> hp${sp.nos ? ` · <b>${f0(peak(sp.nos))}</b> with nitrous` : ''}</span>
      <span class="chip">Rev limiter <b>${f0(sp.redline)}</b></span>
      <span class="chip">${sp.turboPsiMax ? `Boost <b>${shownPsi(sp.boostMax)}</b> psi` : 'No boost'}</span>
      <span class="chip ${sp.launchControl ? 'good' : ''}">${sp.launchControl ? 'Launch control' : 'No launch control'}</span>
      <span class="chip">Weight factor <b>${c.weightToPower.toFixed(2)}×</b></span>
    </div>`;
  } else if (c) {
    $('statsSrc').textContent = '';
    $('statsBody').innerHTML = `<div class="stats">
      ${statBar('Dyno peak', f0(S.manual.peakHp) + ' hp', S.manual.peakHp / 4000)}
      ${statBar('Top speed', f0(spd(c.maxXspeed * 2)) + ' ' + uLbl(), c.maxXspeed * 2 / 300)}
      ${statBar('Weight', f0(S.manual.weight) + ' lbs', S.manual.weight / 5000)}
      ${statBar('Grip', f0(S.manual.grip), S.manual.grip / 2000)}
    </div><div class="chips" style="margin-top:14px"><span class="chip">Peak HP at <b>${f0(c.peakHpRpm)}</b> rpm</span><span class="chip">Peak TQ <b>${f0(c.peakTq)}</b></span></div>`;
  } else {
    $('statsSrc').textContent = '';
    $('statsBody').innerHTML = '<div class="empty" style="padding:14px">Stats show up once you pick a car.</div>';
  }
  // parts pane
  const t = S.build.parts.turbo && findPart('turbo', S.build.parts.turbo.id, S.build.parts.turbo.name);
  $('boostField').style.visibility = t ? 'visible' : 'hidden';
  $('boostIn').placeholder = t ? `Max ${shownPsi(t.psi)}` : '';
  if (document.activeElement !== $('boostIn')) $('boostIn').value = S.build.boost ?? '';
  $('rideIn').value = String(S.build.ride);
  $('fitWarn').innerHTML = info && !PL.intakeFits(info.b) ? `<div class="fitwarn">The game won't let you fit the <b>${esc(info.b.intake.name)}</b> ${info.b.turbo ? `with the ${esc(info.b.turbo.name)}` : 'without forced induction'}. Intakes weighing 14 lbs or more need a supercharger or a 20 lb gem turbo.</div>` : '';
  $('ownChips').innerHTML = S.owned.map((k, i) => { const { slot: s, p } = ownedPart(k); return p ? `<span class="ochip">${esc(p.name)} <small>${esc(SLOT_LABEL[s])}</small><button data-i="${i}" aria-label="Remove">×</button></span>` : ''; }).join('');
  MAN.forEach((k) => { if (document.activeElement !== $('m_' + k)) $('m_' + k).value = S.manual[k]; }); $('m_drive').value = S.manual.drive;
  renderSaved();
  paintFind();
}

/* ---------------- saved builds */
const getSaved = () => { try { return JSON.parse(localStorage.getItem(SAVED) || '[]'); } catch (e) { return []; } };
const putSaved = (l) => { try { localStorage.setItem(SAVED, JSON.stringify(l)); } catch (e) { toast("Couldn't save: browser storage is full or blocked"); } };
function renderSaved() {
  const list = getSaved();
  $('savedList').innerHTML = list.length ? list.map((b, i) => {
    const carId = b.carId ?? b.car ?? b.build?.car;
    const c = findCar(carId);
    return `<div class="saved">${c ? `<img class="s px" src="${sprite(c.id)}" alt="">` : ''}<div class="nm"><b>${esc(b.name)} ${clsIcon(PL.classLetter(b.cls), 'sm')}</b><small>${esc([c ? carName(c) : b.mode === 'manual' ? 'Custom car' : '', b.result, new Date(b.savedAt).toLocaleDateString()].filter(Boolean).join(' · '))}</small></div>
      <button class="btn sm" data-sload="${i}">Load</button><button class="btn sm ghost" data-sdel="${i}" aria-label="Delete">✕</button></div>`;
  }).join('') : '<div class="note" style="margin:0">Nothing saved yet. Saved builds stay in this browser.</div>';
}
$('savedList').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const list = getSaved(); const i = +(b.dataset.sload ?? b.dataset.sdel); const x = list[i]; if (!x) return;
  if (b.dataset.sload != null) {
    if (x.v === 4) {
      S.mode = x.mode; if (x.build) S.build = JSON.parse(JSON.stringify(x.build)); if (x.manual) S.manual = { ...S.manual, ...x.manual };
      if (x.tune) { S.slot = 'A'; S.slots.A = { ...defTune(), ...x.tune }; }
      if (x.track) S.track = x.track; if (x.drive) S.drive = { ...S.drive, ...x.drive };
      boxes.forEach((bx) => bx.refresh()); buildGears();
    } else loadBuild({ carId: x.car, parts: x.parts || {}, boost: x.boost, tune: x.tune, track: x.track });
    update(); toast(`Loaded "${x.name}"`);
  } else if (confirm(`Delete "${x.name}"?`)) { list.splice(i, 1); putSaved(list); renderSaved(); }
});
function openSave() {
  const v = compute();
  if (S.mode === 'build' && !v.info) { toast('Pick a car first'); return; }
  const base = S.mode === 'build' ? carName(v.info.car) : 'Custom car';
  $('saveName').value = v.ok ? `${base} ${isTop() ? f0(v.res.topMph) + ' mph' : f2(v.res.et) + 's ' + P.TRACKS[S.track].label}` : base;
  $('saveDlg').showModal(); $('saveName').select();
}
$('saveBtn').addEventListener('click', openSave); $('saveBtn2').addEventListener('click', openSave);
$('saveCancel').addEventListener('click', () => $('saveDlg').close());
$('saveName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('saveOk').click(); } });
$('saveOk').addEventListener('click', () => {
  const name = $('saveName').value.trim(); if (!name) { toast('Give it a name'); return; }
  const v = compute(); const list = getSaved();
  const i = list.findIndex((b) => b.name.toLowerCase() === name.toLowerCase());
  if (i >= 0 && !confirm(`Replace "${list[i].name}"?`)) return;
  const entry = { v: 4, name, savedAt: Date.now(), mode: S.mode, build: S.mode === 'build' ? JSON.parse(JSON.stringify(S.build)) : null, manual: S.mode === 'manual' ? { ...S.manual } : null,
    carId: S.mode === 'build' ? S.build.car : null, tune: JSON.parse(JSON.stringify(slot())), track: S.track, drive: { ...S.drive }, cls: v.info ? v.info.cls : null,
    result: v.ok ? (isTop() ? f1(v.res.topMph) + ' mph' : f3(v.res.et) + ' s ' + P.TRACKS[S.track].label) : '' };
  if (i >= 0) list[i] = entry; else list.unshift(entry);
  putSaved(list); $('saveDlg').close(); renderSaved(); toast('Saved');
});

/* ---------------- find a better build */
const paintFTrack = seg('fTrack', TRACK_ITEMS, () => S.find.track, (v) => { S.find.track = v; });
const paintFCar = seg('fCar', null, () => S.find.car, (v) => { S.find.car = v; });
const paintFGoal = seg('fGoal', null, () => S.find.goal || 'time', (v) => { S.find.goal = v; });
$('fClass').innerHTML = `<button data-v="">Any</button>` + PL.CLASS_LETTERS.map((L) => `<button data-v="${L}" aria-label="Class ${L}">${clsIcon(L, 'lg')}</button>`).join('');
$('fClass').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { S.find.target = b.dataset.v; paintFind(); save(); } });
const FIND_FIELDS = { fBudget: 'budget', fOwned: 'owned', fInduction: 'induction', fRegion: 'region', fDrive: 'drive', fMaxPart: 'maxPart' };
const FIND_CHECKS = { fShop: 'shop', fNoSwap: 'noSwap', fNoNos: 'noNos', fCarPrice: 'carPrice' };
Object.entries(FIND_FIELDS).forEach(([id, k]) => $(id).addEventListener('change', () => { S.find[k] = $(id).value; save(); }));
Object.entries(FIND_CHECKS).forEach(([id, k]) => $(id).addEventListener('change', () => { S.find[k] = $(id).checked; save(); }));
function paintFind() {
  paintFTrack(); paintFCar(); paintFGoal(); $('fGoalRow').hidden = S.find.track !== 'quarter';
  $('fClass').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === (S.find.target || ''))));
  Object.entries(FIND_FIELDS).forEach(([id, k]) => { if (document.activeElement !== $(id)) $(id).value = S.find[k] ?? ''; });
  Object.entries(FIND_CHECKS).forEach(([id, k]) => { $(id).checked = !!S.find[k]; });
}
function ownedKeys() { const keys = new Set(S.owned); for (const [s] of SLOTS) { const v = S.build.parts[s]; if (v) keys.add(PL.partKey(s, v)); } return [...keys]; }
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
let findResults = [];
$('findBtn').addEventListener('click', () => {
  const F = S.find;
  if (F.car === 'mine' && !(S.mode === 'build' && findCar(S.build.car))) { toast('Pick a car first, or choose "Any car"'); return; }
  const R = {
    track: F.track, carId: F.car === 'mine' ? S.build.car : null, myCarId: S.build.car,
    region: F.region || null, drive: F.drive || null, budget: num(F.budget), maxPartPrice: num(F.maxPart), includeCarPrice: !!F.carPrice,
    shopOnly: !!F.shop, noSwap: !!F.noSwap, noNitrous: !!F.noNos, induction: F.induction, owned: ownedKeys(), ownedMode: F.owned,
    targetLetter: F.target || null, tireHeat: +S.drive.heat, minShiftGap: +S.drive.shiftGap, nosAt: S.drive.nosAt > -90 ? +S.drive.nosAt : -1.7,
    drafting: F.track === 'top' && S.drive.drafting ? 0.8 : 0,
  };
  const btn = $('findBtn'); btn.classList.add('busy'); btn.lastChild.textContent = 'Searching…';
  $('prog').style.display = 'block'; $('prog').firstElementChild.style.width = '0';
  setTimeout(() => {
    try {
      const out = PL.plan(DB, R, (f, msg) => { $('prog').firstElementChild.style.width = Math.round(f * 100) + '%'; $('progText').textContent = msg; });
      findResults = out.results;
      if ((F.goal || 'time') === 'tourn' && F.track === 'quarter') rankForTournament(findResults);
      renderFind(F.track);
    } catch (err) { $('findList').innerHTML = `<div class="empty">Something went wrong: ${esc(err.message)}</div>`; }
    btn.classList.remove('busy'); btn.lastChild.textContent = 'Find builds'; $('prog').style.display = 'none'; $('progText').textContent = '';
  }, 30);
});
/**
 * Tournaments: give each build its best tournament tune (its own, or with a glitch 6th) and rank by the
 * chance of winning its league (from its class), quickest first on a tie.
 */
function rankForTournament(results) {
  for (const r of results) {
    const c = PL.makeModelCar(r.spec), o = { ...baseOpts(c), track: 'quarter' };
    let launchRpm = o.neutral ? c.redline - 200 : c.redline - 300;
    if (!o.neutral && r.spec.launchControl) { const lc = P.bestLaunch(c, r.tune, o); if (lc && lc.gain > 0.001) launchRpm = lc.rpm - 300; }
    const league = leagueOfLetter(PL.classLetter(r.classRating)) || S.tourn.league;
    const t = P.tournamentTune(c, r.tune, { ...o, launchRpm }, { league, sigma: +S.tourn.skill, samples: 300 });
    if (!t.best) continue;
    r.tune = t.best.tune; r.res = P.simulate(c, r.tune, { ...o, launchRpm }); r.sc = r.res.et;
    r.tourn = { league, odds: t.best.odds.champion, glitch: t.best.glitch };
  }
  results.sort((a, b) => (b.tourn ? b.tourn.odds : -1) - (a.tourn ? a.tourn.odds : -1) || a.sc - b.sc);
}
function renderFind(track) {
  if (!findResults.length) { $('findList').innerHTML = '<div class="empty">No build fits. Try a bigger budget or fewer filters.</div>'; return; }
  const top = track === 'top';
  const v = compute(); const mine = v.ok && S.track === track ? (top ? -v.res.topMph : v.res.et) : null;
  $('findList').innerHTML = findResults.map((r, i) => {
    const t = r.res;
    const main = top ? `${f1(spd(t.topMph))}<small> ${uLbl()}</small>` : `${f3(t.et)}<small> s · ${f0(spd(t.trap))} ${uLbl()}</small>`;
    const gain = mine != null && r.car.id === S.build.car && r.sc < mine - 0.005 ? `<span class="chip good">${top ? '+' + f1(spd(mine - r.sc)) + ' ' + uLbl() : '−' + f3(mine - r.sc) + ' s'} vs now</span>` : '';
    const myParts = r.car.id === S.build.car ? S.build.parts : null;
    const plist = SLOTS.map(([s]) => {
      const p = r.parts[s]; const has = p && !p.none;
      const chg = myParts && ((myParts[s] && myParts[s].id) !== (has ? p.id : undefined));
      return `<div><b>${s === 'turbo' ? 'Turbo / SC' : SLOT_LABEL[s]}</b><span class="${chg ? 'chg' : ''}">${has ? esc(p.name) : '—'}</span>${has && p.owned ? '<span class="own">owned</span>' : ''}</div>`;
    }).join('');
    return `<div class="build"><div class="im"><img class="px" src="${sprite(r.car.id)}" alt=""></div>
      <div class="top"><span class="rk">#${i + 1}</span><span class="et">${main}</span>${clsIcon(PL.classLetter(r.classRating), 'sm')}<span class="muted" style="font-size:12px">class ${r.classRating}</span>${gain}${r.tourn ? `<span class="chip good">${Math.round(r.tourn.odds * 100)}% to win the ${LEAGUE_NAME[r.tourn.league]}${r.tourn.glitch ? ' · glitch 6th' : ''}</span>` : ''}</div>
      <div class="car">${esc(carName(r.car))} · ${f0(PL.garageHp(r.spec))} hp · ${f0(r.spec.weight)} lbs · ${r.cost ? fmt$(r.cost) + ' to buy' : 'nothing to buy'}</div>
      <div class="plist">${plist}</div>
      <div class="row"><button class="btn primary sm" data-use="${i}">Use this build</button></div></div>`;
  }).join('');
}
$('findList').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-use]'); if (!b) return;
  const r = findResults[+b.dataset.use]; if (!r) return;
  // parts you swap out are still yours
  for (const [s] of SLOTS) { const v = S.build.parts[s]; if (v && (!r.parts[s] || r.parts[s].none || r.parts[s].id !== v.id)) { const k = PL.partKey(s, v); if (!S.owned.includes(k)) S.owned.push(k); } }
  const parts = {}; for (const [s] of SLOTS) { const p = r.parts[s]; if (p && !p.none) parts[s] = { id: p.id, name: p.name }; }
  for (const [s, v] of Object.entries(parts)) { const k = PL.partKey(s, v); S.owned = S.owned.filter((x) => x !== k); }
  loadBuild({ carId: r.car.id, parts, tune: r.tune, track: S.find.track });
  update(); toast('Build loaded with its tune'); window.scrollTo({ top: 0, behavior: 'smooth' });
});
$('shareBuildBtn').addEventListener('click', share);

registerPage('garage', renderGarage);


export { boxes, searchBox, words, carItems, partItems, paintMode, MAN, ownedPart, statBar, renderGarage, getSaved, putSaved, renderSaved, openSave, paintFTrack, paintFCar, FIND_FIELDS, FIND_CHECKS, paintFind, ownedKeys, num, findResults, renderFind };
