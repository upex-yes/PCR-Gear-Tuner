/* PCR Tuner · share.js: share links, the share card image, .txt export and the Tune page copy of "Take it with you". */
import { $, GEARS, P, PL, S, SLOTS, b64, carName, carSub, compute, f0, f1, f2, f3, isTop, shownPsi, slot, spd, sprite, statOf, toast, uLbl } from './core.js';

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
  const lc = v.usingLC ? `Launch control ${f0(v.lc.rpm)} rpm` : v.opts.neutral ? `Neutral launch${v.c.awd ? ' (AWD)' : ''}` : `Launch ~${f0(v.launchRpm)} rpm`;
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

// tune page copy of "Take it with you"
[['shareBtnT', 'shareBtn'], ['saveBtnT', 'saveBtn2'], ['cardBtnT', 'cardBtn'], ['exportBtnT', 'exportBtn']].forEach(([a, b]) => { const el = $(a); if (el) el.addEventListener('click', () => $(b).click()); });


export { shareUrl, share, loadImg, makeCard, setupLines };
