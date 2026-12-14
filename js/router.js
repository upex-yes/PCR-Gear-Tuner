/* PCR Tuner · router.js: views and navigation, the update/render loop, segmented controls and the car bar. Pages register themselves here. */
import { $, P, PL, S, carName, clsIcon, compute, esc, f0, f1, isTop, mainNum, save, spd, sprite, uLbl } from './core.js';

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
  if (view === 'race' && opts.play) setTimeout(() => pages.play && pages.play(), 250);
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) { e.preventDefault(); go(b.dataset.go); } });
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (VIEWS.includes(h) && h !== S.view) go(h); });

let raf = 0;
function update() { save(); if (!raf) { raf = 1; queueMicrotask(() => { raf = 0; render(); }); } }
/** Each page module registers how to draw itself (and the replay registers 'play'), so the router imports no pages. */
const pages = {};
function registerPage(name, fn) { pages[name] = fn; }
function render() {
  renderCarbar();
  if (pages[S.view]) pages[S.view]();



  $('unitBtn').textContent = uLbl();
}

/* ================================================================ segmented controls */
function seg(id, items, get, set) {
  const el = $(id);
  if (items) el.innerHTML = items.map(([v, t]) => `<button data-v="${v}">${t}</button>`).join('');
  const paint = () => {
    el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(get()))));
    // a bar that scrolls sideways (narrow screens): keep the selected button in view
    if (el.scrollWidth > el.clientWidth) { const on = el.querySelector('button[aria-pressed=true]'); if (on) el.scrollLeft = Math.max(0, on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2); }
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { set(b.dataset.v); paint(); update(); } });
  paint();
  return paint;
}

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


export { VIEWS, go, raf, update, pages, registerPage, render, seg, renderCarbar };
