/* PCR Tuner · charts.js: RPM-vs-speed and speed-vs-time charts with tooltips. */
import { $, GEARS, GEAR_COLORS, P, RUNS, S, clamp, compute, f0, f1, f2, spd, uLbl } from './core.js';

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


export { niceStep, niceMax, chartGeom, chart, bindTip };
