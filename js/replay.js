/* PCR Tuner · replay.js: the animated race replay. */
import { $, P, RUNS, S, clamp, compute, f0, isTop, spd, sprite, uLbl } from './core.js';
import { registerPage } from './router.js';
import { ghostKey, otherRun, tournLeague } from './race.js';

/* ---------------- replay */
const replay = (() => {
  const cv = $('replay'), ctx = cv.getContext('2d');
  const imgs = {};
  const img = (id) => { if (!imgs[id]) { imgs[id] = new Image(); imgs[id].src = sprite(id); imgs[id].onload = () => draw(); } return imgs[id]; };
  let t = 0, playing = false, t0 = 0, data = null, rafId = 0;
  let lastOpp = null;
  function makeData(reroll = false) {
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
    else if (g.startsWith('tourn')) {
      // A tournament opponent rolled the way the game does (power, reaction, shift delays, burnout, and a random car with
      // your drivetrain): a new one every time you press Race. It copies your car's performance; its clock runs from the green.
      const round = +(g.split(':')[1] ?? 2), lg = tournLeague(v);
      const drive = v.c.awd ? 'awd' : (v.info ? v.info.car.drive : S.manual.drive) || 'rwd';
      const key = JSON.stringify([lg, round, drive]);
      if (reroll || !lastOpp || lastOpp.key !== key) lastOpp = { key, o: P.rollOpponent(lg, round, Math.random, drive) };
      const o = lastOpp.o, r = P.simulateOpponent(v.c, v.tune, { ...v.opts, launchRpm: v.launchRpm }, { ...o, trace: true });
      // Its clock counts from the green and its first moving frame is frame L after it, so its trace (whose first point is at
      // 1/30 s) is shifted by L frames: then the car is drawn crossing the line exactly at its reported time.
      const L = Math.max(1, o.reaction) + 1;
      const frames = Array.from({ length: L + 1 }, (_, i) => ({ t: i / 30, x: START, mph: 0 })).concat(r.trace.map((p) => ({ t: p.t + L / 30, x: p.x, mph: p.mph })));
      const pct = Math.round(o.roll * 100);
      ghost = { label: `Opponent (${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}% power)`, id: o.carId, frames, et: r.et };
      window.__lastOpponent = { ...o, et: r.et }; // for tests
    }
    else if (g.startsWith('saved:') || g.startsWith('preset:')) { const o = otherRun(g); if (o) ghost = { label: o.label, id: o.carId, frames: [{ t: 0, x: START, mph: 0 }].concat(o.res.trace.map((p) => ({ t: p.t, x: p.x, mph: p.mph }))), et: o.res.et }; }
    // The trace stops on the last whole frame before the line; the finish lands partway through the next one.
    // Add that frame so the car reaches the line and the replay doesn't end (and freeze its clock) short of the time.
    const units = P.TRACKS[S.track].units;
    const toLine = (run) => { const fr = run.frames, l = fr[fr.length - 1], k = fr[fr.length - 2]; if (Number.isFinite(units) && run.et != null && k && l.x < units) fr.push({ t: l.t + 1 / 30, x: l.x + (l.x - k.x), mph: l.mph }); };
    toLine(me); if (ghost) toLine(ghost);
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
    play() { data = makeData(true); if (!data) return; cancelAnimationFrame(rafId); playing = true; t = 0; t0 = performance.now(); $('playBtn').lastChild.textContent = 'Racing…'; rafId = requestAnimationFrame(frame); },
    reset() { cancelAnimationFrame(rafId); playing = false; data = makeData(); t = 0; draw(); $('playBtn').lastChild.textContent = 'Race'; },
    draw,
  };
})();
$('playBtn').addEventListener('click', () => replay.play());
new ResizeObserver(() => replay.draw()).observe($('replay'));

registerPage('play', () => replay.play());


export { replay };
