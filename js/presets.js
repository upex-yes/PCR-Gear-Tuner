/* PCR Tuner · presets.js: the Presets page: category tabs, preset cards and loading a build. */
import { $, P, PRESETS, S, TRACK_ITEMS, TRACK_KEYS, clsIcon, defTune, esc, f0, f1, f3, fmt$, spd, sprite, toast, uLbl } from './core.js';
import { go, registerPage, seg } from './router.js';
import { boxes, num } from './garage.js';
import { buildGears } from './tune.js';
import { replay } from './replay.js';
import { start } from './main.js';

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

registerPage('presets', renderPresets);


export { PCATS, paintPcat, paintPtrack, PNOTES, renderPresets, loadBuild };
