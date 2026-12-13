/* PCR Tuner · main.js: entry point: loads every module, then reads share links and starts the app. */
import { $, S, SEEN, TRACK_KEYS, defTune, toast, unb64 } from './core.js';
import { VIEWS, go, update } from './router.js';
import { loadBuild } from './presets.js';
import { boxes } from './garage.js';
import { applyLadder, buildGears } from './tune.js';
import './charts.js';
import './race.js';
import './replay.js';
import './share.js';
import './guide.js';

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


export { readHash, start };
