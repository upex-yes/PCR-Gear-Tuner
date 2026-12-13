/* PCR Tuner 4.0 — one app: presets, garage, tune, race. */
(() => {
'use strict';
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
  drive: { heat: 1, shiftGap: 0.2, nosAt: -1.7, launch: 'auto', launchRpm: 7900, drafting: false },
  track: 'quarter', shiftMode: 'auto', shiftRpm: 8100, units: 'mph', slot: 'A',
  slots: { A: defTune(), B: defTune() },
  find: { track: 'quarter', car: 'mine', target: '', budget: '', owned: 'free', shop: false, induction: 'any', region: '', drive: '', maxPart: '', noSwap: false, noNos: false, carPrice: false },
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
function baseOpts(c) {
  return {
    track: S.track, shift: S.shiftMode === 'auto' ? 'auto' : S.shiftRpm,
    // AWD can't do a burnout, so it neutral-launches (that launch ignores tire heat)
    neutral: !!c.awd, startX: c.awd ? 749.9 : 751.6,
    tireHeat: c.awd ? 1 : +S.drive.heat, minShiftGap: +S.drive.shiftGap,
    nosAt: c.nos > 0 && S.drive.nosAt > -90 ? +S.drive.nosAt : null,
    drafting: S.track === 'top' && S.drive.drafting ? 0.8 : 0,
  };
}
let cache = { key: null, v: null };
function compute() {
  const key = JSON.stringify([S.mode, S.build, S.manual, S.drive, S.track, S.shiftMode, S.shiftRpm, S.slots, S.slot]);
  if (cache.key === key) return cache.v;
  const info = buildInfo(), c = modelCar(info);
  let v = { ok: false, info };
  if (c && c.power > 0) {
    const o = baseOpts(c), tune = tuneOf(slot()), tuneB = tuneOf(other());
    const hasLC = S.mode === 'build' ? !!(info && info.spec.launchControl) : null;
    const lc = S.track === 'top' || c.awd ? null : P.bestLaunch(c, tune, o);
    let launchRpm = c.awd ? c.redline - 200 : c.redline - 300, usingLC = false;
    if (S.drive.launch === 'custom') launchRpm = clamp(+S.drive.launchRpm || c.redline - 300, 800, c.redline);
    else if (S.drive.launch === 'auto' && hasLC && lc && lc.gain > 0.001) { launchRpm = lc.rpm - 300; usingLC = true; }
    const opts = { ...o, launchRpm };
    const res = P.simulate(c, tune, { ...opts, trace: true });
    const cmp = P.simulate(c, tuneB, { ...opts, trace: true });
    v = { ok: true, info, c, opts, tune, res, cmp, lc, hasLC, usingLC, launchRpm };
  }
  cache = { key, v };
  return v;
}
const isTop = () => S.track === 'top';
const mainNum = (res) => (isTop() ? `${f1(spd(res.topMph))}<small>${uLbl()}</small>` : res.et != null ? `${f3(res.et)}<small>s</small>` : 'DNF');

/* ================================================================ routing */
const VIEWS = ['presets', 'garage', 'tune', 'race'];
function go(view, opts = {}) {
  if (!VIEWS.includes(view)) view = 'presets';
  S.view = view; save();
  document.querySelectorAll('.view').forEach((el) => el.classList.toggle('on', el.dataset.view === view));
  document.querySelectorAll('.nav button').forEach((b) => b.setAttribute('aria-current', b.dataset.go === view ? 'page' : 'false'));
  if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
  if (!opts.noScroll) window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  render();
  if (view === 'race' && opts.play) setTimeout(() => replay.play(), 250);
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) { e.preventDefault(); go(b.dataset.go); } });
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (VIEWS.includes(h) && h !== S.view) go(h); });

let raf = 0;
function update() { save(); if (!raf) { raf = 1; queueMicrotask(() => { raf = 0; render(); }); } }
function render() {
  renderCarbar();
  if (S.view === 'presets') renderPresets();
  if (S.view === 'garage') renderGarage();
  if (S.view === 'tune') renderTune();
  if (S.view === 'race') renderRace();
  $('unitBtn').textContent = uLbl();
}

/* ================================================================ segmented controls */
function seg(id, items, get, set) {
  const el = $(id);
  if (items) el.innerHTML = items.map(([v, t]) => `<button data-v="${v}">${t}</button>`).join('');
  const paint = () => el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(get()))));
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { set(b.dataset.v); paint(); update(); } });
  paint();
  return paint;
}
const TRACK_ITEMS = [['quarter', '¼ mile'], ['half', '½ mile'], ['mile', '1 mile'], ['top', 'Top speed']];

/* ================================================================ car bar */
function renderCarbar() {
  const v = compute(), info = v.info;
  let thumb, name, sub;
  if (S.mode === 'build' && info) {
    thumb = `<img class="px" src="${sprite(info.car.id)}" alt="">`;
    name = carName(info.car);
    sub = `${clsIcon(PL.classLetter(info.cls), 'sm')} Class ${info.cls} · ${f0(info.garageHp)} hp · ${f0(info.spec.weight)} lbs`;
  } else if (S.mode === 'manual') {
    thumb = '<svg width="34" height="34" style="color:var(--faint)"><use href="#i-garage"/></svg>';
    name = 'Custom car (dyno numbers)';
    sub = `${f0(S.manual.peakHp)} hp dyno · ${f0(S.manual.weight)} lbs · ${f0(S.manual.redline)} rpm`;
  } else {
    $('carbar').innerHTML = `<div class="thumb"><svg width="34" height="34" style="color:var(--faint)"><use href="#i-garage"/></svg></div><div class="who"><b>No car yet</b><small>Load a preset or pick a car in the Garage</small></div><button class="btn primary sm go" data-go="garage">Pick a car</button>`;
    return;
  }
  const res = v.ok ? v.res : null;
  const right = res ? `<div class="res"><b>${mainNum(res)}</b><span>${isTop() ? (S.drive.drafting ? 'top speed, drafting' : 'top speed') : `${f1(spd(res.trap))} ${uLbl()} · ${P.TRACKS[S.track].label}`}</span></div>` : '';
  $('carbar').innerHTML = `<div class="thumb">${thumb}</div><div class="who"><b>${esc(name)}</b><small>${sub}</small></div>${right}<button class="btn sm go" data-go="${S.view === 'race' ? 'tune' : 'race'}">${S.view === 'race' ? 'Tune ›' : 'Race ›'}</button>`;
}

/* ================================================================ PRESETS */
const PCATS = [['record', 'Proven tunes'], ['community', 'Community'], ['class', 'Best per class'], ['tournament', 'Tournament'], ['budget', 'Budget'], ['top', 'Top speed']];
const paintPcat = seg('pcat', PCATS, () => S.pcat, (v) => { S.pcat = v; });
const paintPtrack = seg('ptrack', TRACK_ITEMS.slice(0, 3), () => S.ptrack, (v) => { S.ptrack = v; });
$('heroCars').innerHTML = [93, 140].map((id) => `<img class="px" src="${sprite(id)}" alt="">`).join('');
const PNOTES = {
  record: 'Real runs: the ¼-mile world record and the best tunes from the official PCR Discord tuning forum, with their posted times and full credit to their authors. Max-parts builds use the forum\'s pinned parts list and match the class in each screenshot to within a couple of points (suspension setups vary between players).',
  community: 'Every build and tune shared by the community: the PCR Discord tuning forum and runs submitted through the app, credited to the people who made them. Got a run of your own? Load your build, enter your time in Rate my run on the Race page and press Submit this run.',
  class: 'The quickest build in each class, from every car and part in the game. Predicted by the race model (about ±0.05 s for a clean run).',
  tournament: 'Builds picked by the model for tournament win odds, not just time (most use a glitch 6th), plus tournament setups from the PCR Discord. Your class decides your league: Light Cup is A–D, Semi-Pro Kings F–R1, Pro League R2 and X. The opponent is a copy of your car and tune with a random power roll each round and a 0.067 s head start on the clock; a zeroed 6th leaves it a dead top gear. Load one and check the Tournament odds card on the Race page, or race the opponent in the replay.',
  budget: 'Shop parts only, with the car\'s price included. Predicted by the race model.',
  top: 'Top-speed builds. With a full draft behind another car, the game\'s hard limit of 400 mph becomes the ceiling.',
};
function renderPresets() {
  paintPcat(); paintPtrack();
  $('ptrack').style.display = S.pcat === 'class' ? '' : 'none';
  const list = S.pcat === 'community'
    ? PRESETS.filter((p) => p.credit).sort((a, b) => { const tr = (p) => ['quarter', 'half', 'mile', 'top'].indexOf(p.track), et = (p) => (p.real ? p.real.et : p.result.et) ?? -(p.result.top || 0); return tr(a) - tr(b) || et(a) - et(b); })
    : PRESETS.filter((p) => p.cat === S.pcat && (S.pcat !== 'class' || p.track === S.ptrack));
  $('pnote').textContent = PNOTES[S.pcat] || '';
  if (!PRESETS.length) { $('pgrid').innerHTML = '<div class="empty">Presets are still being generated. Reload in a moment.</div>'; return; }
  $('pgrid').innerHTML = list.map((p) => {
    const r = p.result;
    const tag = p.verified ? '<span class="tag ok">Real run</span>' : p.credit ? '<span class="tag pred">Community</span>' : '<span class="tag pred">Predicted</span>';
    const big = p.real ? `<b>${p.real.approx ? '~' + f1(p.real.et) : f3(p.real.et)}</b><span>s real${p.real.trap ? ' · ' + f0(spd(p.real.trap)) + ' ' + uLbl() : ''} · ${P.TRACKS[p.track].label}<br>model predicts ${f3(r.et)} s</span>`
      : p.track === 'top' ? `<b>${f1(spd(r.top))}</b><span>${uLbl()} top speed</span>` : `<b>${f3(r.et)}</b><span>s · ${f0(spd(r.trap))} ${uLbl()} · ${P.TRACKS[p.track].label}</span>`;
    const chips = [`${f0(r.garageHp)} hp`, `${f0(r.weight)} lbs`, `class ${r.cls}`, r.cost ? fmt$(r.cost) + ' parts' : ''].filter(Boolean).map((t) => `<span class="chip">${t}</span>`).join('');
    return `<article class="pcard">
      <div class="stage">${clsIcon(r.letter, 'lg')}${tag}<img class="px car" src="${sprite(p.carId)}" alt="${esc(p.carName)}" loading="lazy"></div>
      <div class="body">
        <div class="t">${esc(p.title)}</div>
        <div class="s">${esc(p.sub)}</div>
        <div class="car">${esc(p.carName)}</div>
        ${p.credit ? `<div class="credit">Tune by <b>${esc(p.credit.name || 'the PCR Discord community')}</b> · ${esc(p.credit.src)}</div>` : ''}
        ${p.note ? `<div class="s">${esc(p.note)}</div>` : ''}
        <div class="num">${big}</div>
        <div class="chips">${chips}</div>
        ${p.track === 'top' ? '' : `<div class="fit">Also fit: 350-grip tires · VX Slams or Bags at −4.5 in · lightest seat if you're over ${f0(r.weight)} lbs</div>`}
        <div class="row"><button class="btn primary sm" data-load="${esc(p.id)}"><svg><use href="#i-play"/></svg>Load &amp; race</button><button class="btn ghost sm" data-loadg="${esc(p.id)}">Open in garage</button></div>
      </div></article>`;
  }).join('') || '<div class="empty">Nothing here yet.</div>';
}
$('pgrid').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-load],button[data-loadg]'); if (!b) return;
  const p = PRESETS.find((x) => x.id === (b.dataset.load || b.dataset.loadg)); if (!p) return;
  loadBuild({ carId: p.carId, parts: p.parts, boost: p.boost, tune: p.tune, track: p.track, drive: { ...p.drive, drafting: p.drafting > 0 } });
  toast(`Loaded: ${p.title}`);
  go(b.dataset.load ? 'race' : 'garage', { play: !!b.dataset.load });
});
/** Load a car + parts (as [id, name] or {id, name}) + tune into the app. */
function loadBuild({ carId, parts, boost = null, tune, track, drive }) {
  S.mode = 'build';
  S.build = { car: carId, parts: {}, boost, ride: 4 };
  for (const [s, v] of Object.entries(parts || {})) S.build.parts[s] = Array.isArray(v) ? { id: v[0], name: v[1] } : { id: v.id, name: v.name };
  if (tune) { S.slot = 'A'; S.slots.A = { ...defTune(), ratios: tune.ratios.slice(), fd: tune.fd }; }
  if (track && TRACK_KEYS.includes(track)) S.track = track;
  if (drive) S.drive = { ...S.drive, ...drive };
  S.shiftMode = 'auto';
  boxes.forEach((b) => b.refresh());
  buildGears();
}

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
$('fClass').innerHTML = `<button data-v="">Any</button>` + PL.CLASS_LETTERS.map((L) => `<button data-v="${L}" aria-label="Class ${L}">${clsIcon(L, 'lg')}</button>`).join('');
$('fClass').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { S.find.target = b.dataset.v; paintFind(); save(); } });
const FIND_FIELDS = { fBudget: 'budget', fOwned: 'owned', fInduction: 'induction', fRegion: 'region', fDrive: 'drive', fMaxPart: 'maxPart' };
const FIND_CHECKS = { fShop: 'shop', fNoSwap: 'noSwap', fNoNos: 'noNos', fCarPrice: 'carPrice' };
Object.entries(FIND_FIELDS).forEach(([id, k]) => $(id).addEventListener('change', () => { S.find[k] = $(id).value; save(); }));
Object.entries(FIND_CHECKS).forEach(([id, k]) => $(id).addEventListener('change', () => { S.find[k] = $(id).checked; save(); }));
function paintFind() {
  paintFTrack(); paintFCar();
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
      findResults = out.results; renderFind(F.track);
    } catch (err) { $('findList').innerHTML = `<div class="empty">Something went wrong: ${esc(err.message)}</div>`; }
    btn.classList.remove('busy'); btn.lastChild.textContent = 'Find builds'; $('prog').style.display = 'none'; $('progText').textContent = '';
  }, 30);
});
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
      <div class="top"><span class="rk">#${i + 1}</span><span class="et">${main}</span>${clsIcon(PL.classLetter(r.classRating), 'sm')}<span class="muted" style="font-size:12px">class ${r.classRating}</span>${gain}</div>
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
  toast('Build loaded with its tune'); go('race', { play: true });
});
$('shareBuildBtn').addEventListener('click', share);

/* ================================================================ TUNE */
const paintTrack = seg('trackSeg', TRACK_ITEMS, () => S.track, (v) => { S.track = v; });
const paintSlot = seg('slotSeg', null, () => S.slot, (v) => { S.slot = v; buildGears(); });
const paintRatio = seg('ratioSeg', null, () => slot().mode, (v) => { slot().mode = v; if (v === 'ladder') applyLadder(); buildGears(); });
const paintShift = seg('shiftSeg', null, () => S.shiftMode, (v) => { S.shiftMode = v; });
$('draftIn').addEventListener('change', () => { S.drive.drafting = $('draftIn').checked; update(); });
[['d_heat', 'heat'], ['d_shift', 'shiftGap'], ['d_nos', 'nosAt'], ['d_launch', 'launch']].forEach(([id, k]) => $(id).addEventListener('change', () => { S.drive[k] = k === 'launch' ? $(id).value : parseFloat($(id).value); update(); }));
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
    const o = P.optimize(v.c, { ...v.opts, restarts: 8 });
    setTune(o.tune);
    btn.classList.remove('busy'); btn.lastChild.textContent = 'Best tune for track';
    const r = compute().res; toast(isTop() ? `Top speed ${f1(spd(r.topMph))} ${uLbl()}` : `${f3(r.et)} s at ${f1(spd(r.trap))} ${uLbl()}`);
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
  const state = v.usingLC ? '<span class="chip good">In this prediction</span>' : v.hasLC === false ? '<span class="chip warn">Needs a +2STEP or FLUX ECU</span>' : S.drive.launch !== 'auto' ? '<button class="btn sm ghost" id="lcUse">Use it</button>' : '<span class="chip">Fit a +2STEP or FLUX ECU</span>';
  return `<div class="lc"><div class="txt"><div class="k">Set launch control to</div><div class="v">${f0(lc.rpm)}<small>rpm</small></div><div class="d"><b>${lc.gain.toFixed(3)} s</b> quicker than launching off the limiter</div></div>${state}</div>`;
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
function renderTune() {
  paintTrack(); paintSlot(); paintRatio(); paintShift();
  $('draftRow').hidden = S.track !== 'top'; $('draftIn').checked = !!S.drive.drafting;
  setSel('d_heat', S.drive.heat); setSel('d_shift', S.drive.shiftGap); setSel('d_nos', S.drive.nosAt); $('d_launch').value = S.drive.launch;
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

/* ================================================================ charts */
const niceStep = (raw) => { const p = Math.pow(10, Math.floor(Math.log10(raw))); const n = raw / p; return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p; };
const niceMax = (v) => { const s = niceStep(v / 5); return Math.ceil(v / s) * s; };
const chartGeom = {};
function chart(kind) {
  const cv = $(kind === 'rpm' ? 'rpmChart' : 'timeChart'), legendEl = $(kind === 'rpm' ? 'rpmLegend' : 'timeLegend');
  const ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
  const W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const v = compute(); if (!v.ok) { legendEl.innerHTML = ''; return; }
  const { c, res, tune } = v;
  const pad = { l: 44, r: 14, t: 22, b: 26 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  ctx.font = '11px ' + getComputedStyle(document.body).fontFamily;
  const line = (a, b, c2, d) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c2, d); ctx.stroke(); };
  const path = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
  const axes = (xMax, yMin, yMax, X, Y, xu, yu, yf) => {
    ctx.strokeStyle = '#1c2537'; ctx.fillStyle = '#566175'; ctx.lineWidth = 1;
    const yStep = niceStep((yMax - yMin) / 5), xStep = niceStep(xMax / 6);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let y = yMin; y <= yMax + 1e-9; y += yStep) { line(pad.l, Y(y), pad.l + iw, Y(y)); ctx.fillText(yf(y), pad.l - 6, Y(y)); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let x = xStep; x <= xMax + 1e-9; x += xStep) ctx.fillText(+x.toFixed(2), Math.min(X(x), pad.l + iw - 8), pad.t + ih + 7);
    ctx.textAlign = 'right'; ctx.fillText(xu, pad.l - 6, pad.t + ih + 7);
    ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(yu, 6, 4); ctx.restore();
  };
  const legend = [];
  const effs = tune.ratios.map((r, i) => P.effectiveRatio(r, i, tune.fd));
  if (kind === 'rpm') {
    const xMax = niceMax(spd(Math.max(res.topMph, Math.min(400, P.mphAt(c.redline, Math.min(...effs.filter((e) => e > 0.05))))) * 1.04));
    const yMax = Math.ceil((c.redline + 400) / 1000) * 1000;
    const X = (mph) => pad.l + spd(mph) / xMax * iw, Y = (r) => pad.t + ih - r / yMax * ih;
    axes(xMax, 0, yMax, X, Y, uLbl(), 'rpm', (val) => val / 1000 + 'k');
    const dy = P.dyno(c, 50); const peak = Math.max(...dy.pts.map((p) => p.drive * p.rpm));
    const band = dy.pts.filter((p) => p.drive * p.rpm >= peak * 0.92);
    if (band.length) { ctx.fillStyle = '#3ddc9714'; ctx.fillRect(pad.l, Y(band[band.length - 1].rpm), iw, Y(band[0].rpm) - Y(band[band.length - 1].rpm)); legend.push(['#3ddc9740', 'Power band']); }
    ctx.strokeStyle = '#ff5d6c'; ctx.setLineDash([4, 4]); line(pad.l, Y(c.redline), pad.l + iw, Y(c.redline)); ctx.setLineDash([]);
    effs.forEach((e, i) => { if (e > 0.05) { ctx.strokeStyle = GEAR_COLORS[i] + '55'; line(X(0), Y(1300), X(Math.min(P.mphAt(c.redline, e), xMax)), Y(1300 + (c.redline - 1300) * Math.min(1, xMax / Math.max(1e-6, P.mphAt(c.redline, e))))); } });
    ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; let prev = null;
    for (const p of res.trace) { if (prev) { ctx.strokeStyle = GEAR_COLORS[(p.gear - 1) % 6]; line(X(prev.mph), Y(prev.rpm), X(p.mph), Y(p.rpm)); } prev = p; }
    ctx.lineWidth = 1;
    effs.forEach((_, i) => legend.push([GEAR_COLORS[i], GEARS[i]]));
    chartGeom.rpm = { X, cv, key: 'mph' };
  } else {
    const ghostTrace = S.track === 'quarter' && RUNS.wrQuarter ? RUNS.wrQuarter.map(([t, mph]) => ({ t, mph })) : null;
    const tEnd = Math.max(res.trace.length / P.FPS, ghostTrace ? 5.8 : 0);
    const xMax = niceMax(tEnd), yMax = niceMax(spd(Math.max(res.topMph, ghostTrace ? 220 : 0)) * 1.05);
    const X = (t) => pad.l + t / xMax * iw, Y = (val) => pad.t + ih - val / yMax * ih;
    axes(xMax, 0, yMax, X, Y, 's', uLbl(), (val) => String(val));
    if (ghostTrace) { ctx.strokeStyle = '#ffffff60'; ctx.lineWidth = 1.5; ctx.setLineDash([2, 3]); path(ghostTrace.map((p) => [X(p.t), Y(spd(p.mph))])); ctx.setLineDash([]); legend.push(['#ffffff80', 'World record 5.796']); }
    ctx.strokeStyle = '#8b97ab88'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); path(v.cmp.trace.map((p) => [X(p.t), Y(spd(p.mph))])); ctx.setLineDash([]);
    legend.unshift(['#8b97ab', 'Setup ' + (S.slot === 'A' ? 'B' : 'A')]);
    ctx.lineWidth = 2.5; let prev = null;
    for (const p of res.trace) { if (prev) { ctx.strokeStyle = GEAR_COLORS[(p.gear - 1) % 6]; line(X(prev.t), Y(spd(prev.mph)), X(p.t), Y(spd(p.mph))); } prev = p; }
    ctx.lineWidth = 1; legend.unshift([GEAR_COLORS[0], 'Setup ' + S.slot]);
    chartGeom.time = { X, cv, key: 't' };
  }
  legendEl.innerHTML = legend.map(([col, t]) => `<span><i style="background:${col}"></i>${t}</span>`).join('');
}
function bindTip(kind) {
  const cv = $(kind === 'rpm' ? 'rpmChart' : 'timeChart'), tip = $(kind === 'rpm' ? 'rpmTip' : 'timeTip');
  const onPoint = (e) => {
    const g = chartGeom[kind], v = compute(); if (!g || !v.ok) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
    let best = null, bd = 1e9;
    for (const p of v.res.trace) { const d = Math.abs(g.X(p[g.key]) - x); if (d < bd) { bd = d; best = p; } }
    if (!best || bd > 30) { tip.style.display = 'none'; return; }
    tip.innerHTML = `${GEARS[best.gear - 1]} · ${f0(best.rpm)} rpm · ${f1(spd(best.mph))} ${uLbl()} · ${f2(best.t)} s`;
    tip.style.display = 'block';
    tip.style.left = clamp(x - tip.offsetWidth / 2, 4, r.width - tip.offsetWidth - 4) + 'px'; tip.style.top = '30px';
  };
  cv.addEventListener('pointermove', onPoint); cv.addEventListener('pointerdown', onPoint);
  cv.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
  new ResizeObserver(() => chart(kind)).observe(cv);
}
bindTip('rpm'); bindTip('time');

/* ================================================================ RACE */
function ghostOptions() {
  const opts = [];
  if (S.track === 'quarter' && RUNS.wrQuarter) opts.push(['wr', 'vs world record (5.796)']);
  opts.push(['b', `vs Setup ${S.slot === 'A' ? 'B' : 'A'}`]);
  if (S.track === 'quarter') opts.push(['tourn', `vs tournament opponent (${LEAGUE_NAME[tournLeague(compute())]} final)`]);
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
function ghostKey() { const o = ghostOptions().map(([k]) => k); return o.includes(S.ghost) ? S.ghost : o[0]; }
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
  if (!v.ok || g === 'none' || g === 'wr' || g === 'tourn') { card.hidden = true; return; }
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
    add('Cold tires (no burnout)', 'Burn out until the TIRE HEAT bar turns red, then let go.', { tireHeat: 86 / 180 });
    add('Short burnout', 'Keep burning until the bar turns red; it cools into the green zone by the lights.', { tireHeat: 0.8 });
  }
  if (hasNos) {
    add('Nitrous pressed at the green', 'Press nitrous about 1.7 s before the green so it\'s at full strength at launch.', { nosAt: 0 });
    add('Nitrous 1 s into the run', 'Press nitrous during the countdown, not after launch.', { nosAt: 1 });
  }
  add('Launching at low revs', v.usingLC ? `Set launch control to ${f0(v.lc.rpm)} rpm and hold the throttle down while staged.` : 'Hold the throttle pinned while staged.', { launchRpm: Math.max(3000, c.redline - 3500) });
  add('Shifting early (1,000 rpm short)', 'Shift at the limiter (or the frame before).', { shift: c.redline - 1000 });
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
    <p class="note">The opponent is a copy of your car and tune with a random power roll each round, measured in real tournament rounds. Its time counts from its own launch, two frames after the green, so it effectively starts 0.067 s ahead.</p>`;
  const gb = $('tGlitch'); if (gb) gb.addEventListener('click', () => { slot().ratios[5] = 0; slot().mode = 'manual'; update(); toast('6th gear zeroed: the opponent gets a dead top gear'); });
}
/** Step-by-step instructions for driving this exact run. */
function runSheet(v) {
  const { c, res } = v, steps = [];
  if (c.awd) steps.push(['Burnout', 'None: AWD cars can\'t do a burnout, so warm tires don\'t matter. Use the neutral launch below.']);
  else steps.push(['Burnout', +S.drive.heat >= 1 ? 'Burn out until the TIRE HEAT bar turns red, then let go. It cools into the green zone by the time the lights drop.' : 'Do a burnout first: warm tires launch much harder.']);
  if (!isTop()) {
    if (c.awd) steps.push(['Stage', `During the countdown, shift down into <b>N</b> and hold the throttle on the limiter (about <b>${f0(v.launchRpm)} rpm</b>).`]);
    else steps.push(['Stage', v.usingLC ? `Set launch control to <b>${f0(v.lc.rpm)} rpm</b>. Hold the clutch in and the throttle down while the countdown runs.` : `Hold the clutch in and the throttle pinned (about <b>${f0(v.launchRpm)} rpm</b>) while the countdown runs.`]);
  }
  if (c.nos > 0 && S.drive.nosAt > -90) steps.push(['Nitrous', S.drive.nosAt < 0 ? `Press nitrous about <b>${-S.drive.nosAt} s before the green</b> (roughly a second into the countdown). It takes 1 s to kick in and is at full strength when the lights drop.` : S.drive.nosAt === 0 ? 'Press nitrous at launch.' : `Press nitrous ${S.drive.nosAt} s into the run.`]);
  steps.push(['Launch', c.awd ? 'Shift into 1st on the green and keep the throttle down. The timer starts at the green, not when you move.' : 'Drop the clutch on the green. The timer starts at the green, not when you move.']);
  res.shifts.forEach((s) => steps.push([`${GEARS[s.from - 1]} → ${GEARS[s.from]}`, `at <b>${f0(spd(s.mph))} ${uLbl()}</b> · ${f0(s.rpm)} rpm · ${f2(s.t)} s`]));
  steps.push(['Finish', isTop() ? `Hold it flat: ${f1(spd(res.topMph))} ${uLbl()} in ${GEARS[res.finishedGear - 1]}.` : `Cross the line in ${GEARS[res.finishedGear - 1]} at ${f1(spd(res.trap))} ${uLbl()}.`]);
  return `<h2>How to drive it</h2><table style="margin-top:0"><tbody>${steps.map(([k, t]) => `<tr><td style="white-space:nowrap;color:var(--muted);width:1%"><b>${k}</b></td><td style="text-align:left">${t}</td></tr>`).join('')}</tbody></table>
    <p class="note">Shift at the limiter. Every shift costs a frame with no drive and drops boost to about 10%, so fewer, well-timed shifts win. The countdown starts once both cars have finished their burnouts (4.3 s). Full guide: <a href="docs/TECHNIQUE.md">technique</a>.</p>`;
}

/* ---------------- replay */
const replay = (() => {
  const cv = $('replay'), ctx = cv.getContext('2d');
  const imgs = {};
  const img = (id) => { if (!imgs[id]) { imgs[id] = new Image(); imgs[id].src = sprite(id); imgs[id].onload = () => draw(); } return imgs[id]; };
  let t = 0, playing = false, t0 = 0, data = null, rafId = 0;
  function makeData() {
    const v = compute(); if (!v.ok) return null;
    const START = P.START_X || 745;
    const me = { label: 'You', id: v.info ? v.info.car.id : null, frames: [{ t: 0, x: START, mph: 0 }].concat(v.res.trace.map((p) => ({ t: p.t, x: p.x, mph: p.mph }))), et: v.res.et };
    let ghost = null; const g = ghostKey();
    if (g === 'wr') {
      const tr = RUNS.wrQuarter; const frames = [{ t: 0, x: START, mph: 0 }]; let x = START;
      for (let i = 1; i < tr.length; i++) { const [ta, va] = tr[i - 1], [tb, vb] = tr[i]; for (let tt = ta + 1 / 30; tt <= tb + 1e-9; tt += 1 / 30) { const m = va + (vb - va) * (tt - ta) / (tb - ta); x += m / 2; frames.push({ t: tt, x, mph: m }); } }
      while (frames[frames.length - 1].t < 5.796) { const l = frames[frames.length - 1]; frames.push({ t: l.t + 1 / 30, x: l.x + 217 / 2, mph: 217 }); }
      ghost = { label: 'World record', id: 140, frames, et: 5.796 };
    } else if (g === 'b') ghost = { label: 'Setup ' + (S.slot === 'A' ? 'B' : 'A'), id: me.id, frames: [{ t: 0, x: START, mph: 0 }].concat(v.cmp.trace.map((p) => ({ t: p.t, x: p.x, mph: p.mph }))), et: v.cmp.et };
    else if (g === 'tourn') {
      // the league's final-round opponent at a typical power roll; it launches 2 frames after the green and its clock starts then
      const [lo, hi] = P.LEAGUES[tournLeague(v)][2];
      const r = P.simulateOpponent(v.c, v.tune, { ...v.opts, launchRpm: v.launchRpm }, { roll: (lo + hi) / 2, shiftDelay: 1, kick: 0.94, trace: true });
      const D = 2 / 30;
      ghost = { label: 'Tournament opponent', id: me.id, frames: [{ t: 0, x: START, mph: 0 }, { t: D, x: START, mph: 0 }].concat(r.trace.map((p) => ({ t: p.t + D, x: p.x, mph: p.mph }))), et: r.et };
    }
    else if (g.startsWith('saved:') || g.startsWith('preset:')) { const o = otherRun(g); if (o) ghost = { label: o.label, id: o.carId, frames: [{ t: 0, x: START, mph: 0 }].concat(o.res.trace.map((p) => ({ t: p.t, x: p.x, mph: p.mph }))), et: o.res.et }; }
    const units = P.TRACKS[S.track].units;
    const end = Math.max(me.frames[me.frames.length - 1].t, ghost ? ghost.frames[ghost.frames.length - 1].t : 0);
    return { me, ghost, units: Number.isFinite(units) ? units : null, end, top: isTop() };
  }
  const at = (run, time) => {
    const fr = run.frames; if (time <= 0) return fr[0];
    const i = Math.min(fr.length - 1, Math.max(0, Math.floor(time * 30)));
    const a = fr[i], b = fr[Math.min(fr.length - 1, i + 1)]; const k = clamp((time - a.t) * 30, 0, 1);
    return { t: time, x: a.x + (b.x - a.x) * k, mph: a.mph + (b.mph - a.mph) * k };
  };
  function draw() {
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
    if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingEnabled = false;
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.42); sky.addColorStop(0, '#3d6fb8'); sky.addColorStop(1, '#8fb6e6');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H * 0.42);
    if (!data) { ctx.fillStyle = '#0b0f19'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#8a96ab'; ctx.font = '14px ' + getComputedStyle(document.body).fontFamily; ctx.textAlign = 'center'; ctx.fillText('Pick a car to race', W / 2, H / 2); return; }
    const me = at(data.me, t), gh = data.ghost ? at(data.ghost, t) : null;
    const scale = clamp(H / 230 * 0.62, 0.42, 0.75);
    const camX = me.x - (W * 0.32) / scale;
    const sx = (x) => (x - camX) * scale;
    const yTrack = H * 0.42, laneH = (H - yTrack) / 2;
    // grandstand / fence (parallax)
    ctx.fillStyle = '#5a6a80'; ctx.fillRect(0, yTrack - 26, W, 26);
    ctx.fillStyle = '#4a586c'; const off = (camX * scale * 0.5) % 40; for (let x = -off; x < W; x += 40) ctx.fillRect(x, yTrack - 26, 3, 26);
    ctx.fillStyle = '#2f3a4b'; ctx.fillRect(0, yTrack - 4, W, 4);
    // asphalt
    ctx.fillStyle = '#262a33'; ctx.fillRect(0, yTrack, W, H - yTrack);
    ctx.fillStyle = '#1e2129'; ctx.fillRect(0, yTrack + laneH - 2, W, 4);
    ctx.fillStyle = '#d8d8d8'; const doff = (camX * scale) % 60; for (let x = -doff; x < W; x += 60) ctx.fillRect(x, yTrack + laneH - 1, 30, 2);
    ctx.fillStyle = '#b22'; for (let x = -((camX * scale) % 24); x < W; x += 24) ctx.fillRect(x, H - 6, 12, 6);
    // distance boards + start/finish
    ctx.font = 'bold 11px ' + getComputedStyle(document.body).fontFamily; ctx.textAlign = 'center';
    const step = 1500;
    for (let d = Math.floor(camX / step) * step; sx(d) < W + 40; d += step) { if (d <= 0) continue; const X = sx(d); ctx.fillStyle = '#ffffff22'; ctx.fillRect(X, yTrack, 2, H - yTrack); ctx.fillStyle = '#e9eef7aa'; ctx.fillText(`${Math.round((d - 745) * 5280 / 60000)} ft`, X, yTrack - 32); }
    const line = (x, col) => { const X = sx(x); if (X < -20 || X > W + 20) return; for (let i = 0; i < (H - yTrack) / 8; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#fff' : col; ctx.fillRect(X + j * 6, yTrack + i * 8, 6, 8); } };
    line(745, '#3ddc97');
    if (data.units) line(data.units, '#111');
    // cars
    const drawCar = (run, pos, lane, alpha) => {
      const w = 220 * scale, h = 70 * scale, X = sx(pos.x) - w * 0.85, Y = yTrack + lane * laneH + laneH / 2 - h / 2 - 4;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#0006'; ctx.beginPath(); ctx.ellipse(X + w / 2, Y + h - 4, w * 0.45, 5, 0, 0, Math.PI * 2); ctx.fill();
      if (run.id != null && img(run.id).complete && img(run.id).naturalWidth) ctx.drawImage(img(run.id), X, Y, w, h);
      else { ctx.fillStyle = lane ? '#ff7a1a' : '#5ab0ff'; ctx.fillRect(X, Y + h * 0.4, w, h * 0.45); }
      if (pos.mph > 120 && playing) { ctx.strokeStyle = '#ffffff30'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(X - 10 - k * 14, Y + h * (0.35 + k * 0.12)); ctx.lineTo(X - 40 - k * 22 - pos.mph / 6, Y + h * (0.35 + k * 0.12)); ctx.stroke(); } }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0b0f18cc'; const label = `${run.label} · ${f0(spd(pos.mph))} ${uLbl()}`; ctx.font = '600 11px ' + getComputedStyle(document.body).fontFamily;
      const tw = ctx.measureText(label).width + 12; const lx = clamp(X + w / 2 - tw / 2, 4, W - tw - 4); ctx.fillRect(lx, Y - 16, tw, 16); ctx.fillStyle = lane ? '#ffb347' : '#cfd7e6'; ctx.textAlign = 'left'; ctx.fillText(label, lx + 6, Y - 4);
    };
    if (gh && data.ghost) drawCar(data.ghost, gh, 0, 0.55);
    drawCar(data.me, me, 1, 1);
    // timer
    ctx.fillStyle = '#0b0f18d9'; ctx.fillRect(W - 150, 10, 138, 44); ctx.strokeStyle = '#2d3a54'; ctx.strokeRect(W - 150.5, 10.5, 138, 44);
    ctx.fillStyle = '#ffb347'; ctx.font = '800 22px ' + getComputedStyle(document.body).fontFamily; ctx.textAlign = 'right';
    const shownT = data.top ? t : Math.min(t, data.me.et ?? t);
    ctx.fillText(shownT.toFixed(3), W - 22, 40);
    ctx.fillStyle = '#8a96ab'; ctx.font = '600 10px ' + getComputedStyle(document.body).fontFamily; ctx.fillText(data.top ? 'ELAPSED' : 'TIME', W - 22, 50);
    if (!playing && t >= data.end && data.me.et != null) {
      const msg = data.ghost && data.ghost.et != null ? (data.me.et <= data.ghost.et ? `You win by ${(data.ghost.et - data.me.et).toFixed(3)} s` : `${data.ghost.label} wins by ${(data.me.et - data.ghost.et).toFixed(3)} s`) : `${data.me.et.toFixed(3)} s`;
      ctx.fillStyle = '#0b0f18e6'; ctx.font = '800 18px ' + getComputedStyle(document.body).fontFamily; const tw = ctx.measureText(msg).width + 28;
      ctx.fillRect(W / 2 - tw / 2, 14, tw, 34); ctx.fillStyle = '#e9eef7'; ctx.textAlign = 'center'; ctx.fillText(msg, W / 2, 38);
    }
  }
  function frame(now) {
    // top-speed runs can last a minute: play them faster so they finish in about 12 s
    const rate = data.top ? Math.max(1, data.end / 12) : 1;
    t = (now - t0) / 1000 * rate;
    if (t >= data.end + 0.6 * rate) { t = data.end; playing = false; draw(); $('playBtn').lastChild.textContent = 'Race again'; return; }
    draw(); rafId = requestAnimationFrame(frame);
  }
  return {
    play() { data = makeData(); if (!data) return; cancelAnimationFrame(rafId); playing = true; t = 0; t0 = performance.now(); $('playBtn').lastChild.textContent = 'Racing…'; rafId = requestAnimationFrame(frame); },
    reset() { cancelAnimationFrame(rafId); playing = false; data = makeData(); t = 0; draw(); $('playBtn').lastChild.textContent = 'Race'; },
    draw,
  };
})();
$('playBtn').addEventListener('click', () => replay.play());
new ResizeObserver(() => replay.draw()).observe($('replay'));

/* ================================================================ share / export */
function shareUrl() {
  const o = { v: 4, mode: S.mode, build: S.mode === 'build' ? S.build : undefined, manual: S.mode === 'manual' ? S.manual : undefined, tune: { ratios: slot().ratios, fd: slot().fd }, track: S.track, drive: S.drive, shiftMode: S.shiftMode, shiftRpm: S.shiftRpm };
  return location.origin + location.pathname + '#s=' + b64(o);
}
async function share() {
  const v = compute();
  if (S.mode === 'build' && !v.info) { toast('Pick a car first'); return; }
  const url = shareUrl();
  try { if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title: 'PCR build', url }); return; } await navigator.clipboard.writeText(url); toast('Link copied'); }
  catch (e) { prompt('Copy this link:', url); }
}
$('shareBtn').addEventListener('click', share);
/* ---------------- share card (PNG) */
const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
async function makeCard() {
  const v = compute(); if (!v.ok) { toast('Load a car first'); return null; }
  const W = 1200, H = 675, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1b2540'); g.addColorStop(0.55, '#121a2c'); g.addColorStop(0.551, '#0d1220'); g.addColorStop(1, '#0b0f19');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const font = (w, sz) => `${w} ${sz}px -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  const txt = (t, X, Y, f, c = '#e8edf7', align = 'left') => { x.font = f; x.fillStyle = c; x.textAlign = align; x.fillText(t, X, Y); };
  // header
  txt('PCR Tuner', 48, 64, font(800, 30), '#ff7a3d'); txt('Pixel Car Racer, by the numbers', 210, 64, font(500, 18), '#8b97ad');
  const info = v.info, car = info ? info.car : null;
  txt(car ? carName(car) : 'Custom car', 48, 118, font(800, 44));
  const L = info ? PL.classLetter(info.cls) : null;
  if (L) { const ci = await loadImg(`assets/class/${L}.png`); if (ci) x.drawImage(ci, 48, 136, 36, 36); txt(`Class ${info.cls} · ${f0(info.garageHp)} hp · ${f0(info.spec.weight)} lbs`, 94, 162, font(600, 20), '#b8c2d6'); }
  // car sprite, pixel-scaled
  if (car) { const im = await loadImg(sprite(car.id)); if (im) { const sc = Math.floor(Math.min(520 / im.width, 210 / im.height)); x.drawImage(im, 48, 360 - im.height * sc, im.width * sc, im.height * sc); } }
  // result
  const top = isTop();
  txt(top ? f1(spd(v.res.topMph)) : f3(v.res.et), 640, 150, font(800, 72), '#ffb547');
  txt(top ? uLbl() + ' top speed' : `s · ${f1(spd(v.res.trap))} ${uLbl()} · ${P.TRACKS[S.track].label}`, 640, 186, font(600, 22), '#b8c2d6');
  txt('predicted by the PCR Tuner race model', 640, 214, font(500, 16), '#8b97ad');
  // tune
  const t = v.tune; let y = 270;
  txt('TUNE', 640, y, font(800, 15), '#8b97ad');
  t.ratios.forEach((r, i) => { const cx = 640 + i * 88; txt(GEARS[i], cx, y + 30, font(600, 15), '#8b97ad'); txt(r ? r.toFixed(2) : '0', cx, y + 60, font(800, 28)); });
  txt(`Final drive ${(+t.fd).toFixed(2)}`, 640, y + 98, font(700, 20));
  const lc = v.usingLC ? `Launch control ${f0(v.lc.rpm)} rpm` : v.c.awd ? 'Neutral launch (AWD)' : `Launch ~${f0(v.launchRpm)} rpm`;
  const nos = v.c.nos > 0 && S.drive.nosAt > -90 ? ` · nitrous ${S.drive.nosAt < 0 ? -S.drive.nosAt + ' s before the green' : 'at launch'}` : '';
  txt(lc + nos, 640, y + 128, font(500, 17), '#b8c2d6');
  // parts
  if (info) {
    txt('PARTS', 48, 410, font(800, 15), '#8b97ad');
    const SHORT = { turbo: 'Turbo', intercooler: 'Intercooler', nos: 'Nitrous' };
    const ps = SLOTS.map(([s2, lbl]) => [SHORT[s2] || lbl, info.b[s2] ? info.b[s2].name : null]).filter(([, n]) => n);
    ps.slice(0, 8).forEach(([lbl, n], i) => { const cx = 48 + (i % 2) * 540, cy = 444 + Math.floor(i / 2) * 34; txt(lbl, cx, cy, font(600, 15), '#8b97ad'); txt(n, cx + 150, cy, font(700, 18)); });
  }
  // footer
  x.fillStyle = '#ffffff12'; x.fillRect(0, H - 56, W, 56);
  txt('upex-yes.github.io/PCR-Gear-Tuner', 48, H - 21, font(700, 20), '#ff7a3d');
  txt('Physics measured in the real game · not affiliated with Studio Furukawa', W - 48, H - 21, font(500, 15), '#8b97ad', 'right');
  return cv;
}
$('cardBtn').addEventListener('click', async () => {
  const cv = await makeCard(); if (!cv) return;
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  const name = `pcr-tune-${(compute().info ? carName(compute().info.car) : 'car').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'PCR Tuner build' }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Card saved');
});
/** The build, tune and predicted run as plain text (Export .txt and run submissions). */
function setupLines(v) {
  const L = [];
  if (S.mode === 'build') {
    const { car, b, spec, cls, garageHp } = v.info;
    L.push(`Car: ${carName(car)} (#${car.id}, ${carSub(car)})`);
    for (const [s, label, none] of SLOTS) L.push(`${(label + ':').padEnd(22)} ${b[s] ? `${b[s].name} (${statOf(s, b[s])})` : none}`);
    if (spec.turboPsiMax) L.push(`${'Boost:'.padEnd(22)} ${shownPsi(spec.boostMax)} psi (as shown)`);
    L.push(`${'Suspension:'.padEnd(22)} ${S.build.ride >= 4 ? 'VX Slams or Bags, lowered −4.5 in' : 'stock springs'}`, `Garage HP ${f0(garageHp)} · Class ${cls} · ${f0(spec.weight)} lbs · Rev limiter ${f0(spec.redline)}`);
  } else { const m = S.manual; L.push(`Custom car: ${f0(m.peakHp)} hp dyno, ${f0(m.redline)} rpm, ${f0(m.weight)} lbs, ${m.boost} psi, grip ${m.grip}, nitrous ${m.nos}`); }
  L.push('', `Gears: ${v.tune.ratios.map(f2).join(' / ')}`, `Final drive: ${f2(v.tune.fd)}`, '');
  L.push(`${P.TRACKS[S.track].label}: ${isTop() ? f1(spd(v.res.topMph)) + ' ' + uLbl() : f3(v.res.et) + ' s at ' + f1(spd(v.res.trap)) + ' ' + uLbl()}`);
  if (v.usingLC) L.push(`Launch control: ${f0(v.lc.rpm)} rpm`);
  v.res.shifts.forEach((s) => L.push(`Shift ${s.from}→${s.from + 1}: ${f0(spd(s.mph))} ${uLbl()}, ${f0(s.rpm)} rpm, ${f2(s.t)} s`));
  return L;
}
$('exportBtn').addEventListener('click', () => {
  const v = compute(); if (!v.ok) { toast('Nothing to export yet'); return; }
  const L = ['PCR Tuner — build & tune', new Date().toLocaleString(), '', ...setupLines(v)];
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([L.join('\n')], { type: 'text/plain' }));
  a.download = `PCR_${S.mode === 'build' && v.info ? 'car' + v.info.car.id : 'custom'}_${S.track}.txt`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

/* ================================================================ misc */
$('unitBtn').addEventListener('click', () => { S.units = S.units === 'mph' ? 'kph' : 'mph'; update(); });
$('helpBtn').addEventListener('click', () => $('helpDlg').showModal());
$('helpClose').addEventListener('click', () => $('helpDlg').close());

/* ================================================================ init: share links */
function readHash() {
  const h = location.hash;
  try {
    if (h.startsWith('#s=')) {
      const o = unb64(h.slice(3));
      S.mode = o.mode === 'manual' ? 'manual' : 'build';
      if (o.build) S.build = { car: null, parts: {}, boost: null, ride: 4, ...o.build };
      if (o.manual) S.manual = { ...S.manual, ...o.manual };
      if (o.tune) { S.slot = 'A'; S.slots.A = { ...defTune(), ratios: o.tune.ratios, fd: o.tune.fd }; }
      if (TRACK_KEYS.includes(o.track)) S.track = o.track;
      if (o.drive) S.drive = { ...S.drive, ...o.drive };
      if (o.shiftMode) { S.shiftMode = o.shiftMode; S.shiftRpm = o.shiftRpm ?? S.shiftRpm; }
      toast('Shared build loaded'); return 'race';
    }
    if (h.startsWith('#b=')) { // planner v3 links
      const o = unb64(h.slice(3)); const parts = {}; for (const [k, val] of Object.entries(o.p || {})) parts[k] = val;
      loadBuild({ carId: o.c, parts, boost: o.b ?? null, tune: o.t ? { ratios: o.t.slice(0, 6), fd: o.t[6] } : null });
      toast('Shared build loaded'); return 'garage';
    }
    if (h.startsWith('#t=')) { // tuner v3 links
      const o = unb64(h.slice(3)); const c = o.car || {};
      S.mode = 'manual'; Object.assign(S.manual, { redline: c.redline, peakHp: c.peakHp, weight: c.weight, boost: c.boost, disp: c.disp, grip: c.grip, drive: c.drive, nos: c.nos || 0 });
      if (o.slots && o.slots.A) S.slots.A = { ...defTune(), ...o.slots.A }; S.slot = 'A';
      if (TRACK_KEYS.includes(o.track)) S.track = o.track;
      if (c.heat != null) S.drive.heat = c.heat; if (c.shiftGap != null) S.drive.shiftGap = c.shiftGap; if (c.nosAt != null) S.drive.nosAt = c.nosAt;
      toast('Shared tune loaded'); return 'tune';
    }
  } catch (e) { toast("Couldn't read that link"); }
  const v = h.slice(1); return VIEWS.includes(v) ? v : null;
}
const start = readHash();
for (const k of ['A', 'B']) if (S.slots[k].mode === 'ladder') { const cur = S.slot; S.slot = k; applyLadder(); S.slot = cur; }
buildGears();
boxes.forEach((b) => b.refresh());
go(start || (S.build.car != null || S.mode === 'manual' ? S.view || 'garage' : 'presets'), { noScroll: true });
if (!localStorage.getItem(SEEN)) { try { localStorage.setItem(SEEN, '1'); } catch (e) {} setTimeout(() => $('helpDlg').showModal(), 500); }

// tune page copy of "Take it with you"
[['shareBtnT', 'shareBtn'], ['saveBtnT', 'saveBtn2'], ['cardBtnT', 'cardBtn'], ['exportBtnT', 'exportBtn']].forEach(([a, b]) => { const el = $(a); if (el) el.addEventListener('click', () => $(b).click()); });

/* ================================================================ guide viewer (renders the docs' Markdown in a popup) */
function mdInline(t) {
  return esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, href) => `<a href="${href}">${txt}</a>`);
}
function mdToHtml(src) {
  const L = src.replace(/\r/g, '').split('\n'), out = []; let i = 0;
  const isTable = (k) => /^\s*\|.*\|\s*$/.test(L[k] || '') && /^\s*\|?\s*:?-{2,}/.test(L[k + 1] || '');
  while (i < L.length) {
    const l = L[i];
    if (/^```/.test(l)) { const buf = []; i++; while (i < L.length && !/^```/.test(L[i])) buf.push(esc(L[i++])); i++; out.push(`<pre><code>${buf.join('\n')}</code></pre>`); continue; }
    const h = l.match(/^(#{1,4})\s+(.*)/); if (h) { out.push(`<h${h[1].length}>${mdInline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (isTable(i)) {
      const row = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => mdInline(c.trim()));
      const head = row(L[i]); i += 2; const body = [];
      while (i < L.length && /^\s*\|/.test(L[i])) body.push(row(L[i++]));
      out.push(`<table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`); continue;
    }
    if (/^\s*([-*+]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l), items = [];
      while (i < L.length && /^\s*([-*+]|\d+\.)\s+/.test(L[i])) {
        let it = L[i++].replace(/^\s*([-*+]|\d+\.)\s+/, '');
        while (i < L.length && /^\s{2,}\S/.test(L[i]) && !/^\s*([-*+]|\d+\.)\s+/.test(L[i])) it += ' ' + L[i++].trim();
        items.push(`<li>${mdInline(it)}</li>`);
      }
      out.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`); continue;
    }
    if (/^>\s?/.test(l)) { const buf = []; while (i < L.length && /^>\s?/.test(L[i])) buf.push(L[i++].replace(/^>\s?/, '')); out.push(`<blockquote>${mdInline(buf.join(' '))}</blockquote>`); continue; }
    if (!l.trim()) { i++; continue; }
    const buf = [l]; i++;
    while (i < L.length && L[i].trim() && !/^(#{1,4}\s|```|>|\s*([-*+]|\d+\.)\s+|\s*\|)/.test(L[i])) buf.push(L[i++]);
    out.push(`<p>${mdInline(buf.join(' '))}</p>`);
  }
  return out.join('\n');
}
const docCache = {};
async function openDoc(path) {
  const dlg = $('docDlg'), body = $('docBody');
  $('docTabs').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.doc === path)));
  $('docTabs').style.display = /TECHNIQUE/.test(path) ? '' : 'none';
  if (!dlg.open) dlg.showModal();
  body.innerHTML = '<p class="note">Loading…</p>';
  try {
    if (!docCache[path]) { const r = await fetch(path); if (!r.ok) throw new Error(r.status); docCache[path] = await r.text(); }
    body.innerHTML = mdToHtml(docCache[path]); body.scrollTop = 0; body.dataset.base = path.replace(/[^/]*$/, '');
  } catch (e) { body.innerHTML = `<p class="note">Couldn't load the guide here. <a href="${esc(path)}" target="_blank" rel="noopener">Open it directly</a>.</p>`; }
}
// any link to a docs Markdown file opens in the viewer; links inside a doc resolve relative to it
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]'); if (!a) return;
  const raw = a.getAttribute('href'); if (/^(https?:|mailto:|#)/.test(raw)) return;
  const inDoc = a.closest('#docBody');
  const path = inDoc ? (inDoc.dataset.base || '') + raw.replace(/^\.\//, '') : raw;
  const clean = path.split('#')[0];
  if (/\.md$/i.test(clean) && /^docs\//.test(clean)) { e.preventDefault(); openDoc(clean); }
  else if (inDoc) { e.preventDefault(); window.open(path, '_blank', 'noopener'); }
});
$('docTabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-doc]'); if (b) openDoc(b.dataset.doc); });
$('docClose').addEventListener('click', () => $('docDlg').close());
$('docDlg').addEventListener('click', (e) => { if (e.target === $('docDlg')) $('docDlg').close(); });
})();
