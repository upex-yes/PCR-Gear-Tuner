// Build tests/fixtures/scripted-runs.json from scripted emulator runs (logs from autodrive.py: auto-*.csv + .json).
// Usage: node tests/make-fixtures.cjs <logs dir>. Keeps the latest valid run per build, with every input the replay needs.
//        node tests/make-fixtures.cjs <logs dir> --all <file regex> <out.json>   keeps every matching run (e.g. tests/fixtures/heat-runs.json).
const fs = require('fs'), path = require('path');
const LOG = process.argv[2]; if (!LOG) { console.error('usage: node tests/make-fixtures.cjs <logs dir>'); process.exit(2); }
const ALL = process.argv.indexOf('--all'), MATCH = ALL > 0 ? new RegExp(process.argv[ALL + 1]) : /^auto-.*\.json$/;
const files = fs.readdirSync(LOG).filter((f) => MATCH.test(f) && f.endsWith('.json')).sort();
const byId = {};
for (const jf of files) {
  const meta = JSON.parse(fs.readFileSync(path.join(LOG, jf))); if (!meta.result || meta.result.junk) continue;
  const csvf = path.join(LOG, jf.replace('.json', '.csv')); if (fs.existsSync(csvf)) byId[ALL > 0 ? jf : meta.plan.id] = { meta, csvf, file: jf };
}
const runs = [];
for (const [id, { meta, csvf, file }] of Object.entries(byId)) {
  const L = fs.readFileSync(csvf, 'utf8').trim().split('\n'); const H = L[0].split(',');
  const R = L.slice(1).map((l) => { const v = l.split(','); const o = {}; H.forEach((h, i) => (o[h] = isNaN(+v[i]) ? v[i] : +v[i])); return o; });
  const gi = R.findIndex((r) => r.phase === 'race'); if (gi < 1) continue;
  const race = R.slice(gi), pre = R.slice(0, gi), plan = meta.plan;
  const stage = pre.filter((r) => r.phase === 'stage' && r.g === 6);
  const shiftFrames = []; for (let k = 1; k < race.length; k++) if (race[k].g > race[k - 1].g) shiftFrames.push(k);
  let nosStart = null; for (let i = 1; i < R.length; i++) if (R[i].nos_hp > 0.5 && R[i - 1].nos_hp <= 0.5) { nosStart = i - gi; break; }
  // the gearing the game actually ran: rpm/speed per gear, outside shift bogs
  const gm = {}; for (const x of race) if (x.slip === 0 && x.xspeed > 5 && x.g >= 1 && x.g <= 6) (gm[x.g] = gm[x.g] || []).push((x.RPM - 800 - x.gas_rpm) / (x.xspeed * 90));
  const med = (v) => v.sort((a, b) => a - b)[v.length >> 1];
  const effRatios = plan.tune.ratios.map((rr, i) => +(gm[i + 1] ? med(gm[i + 1]) : (rr * (plan.tune.fd + 0.01)) / 3.55).toFixed(6));
  runs.push({
    id, source: file, carId: plan.carId, parts: plan.parts, boost: plan.boost ?? null, tune: plan.tune,
    inputs: { neutral: plan.launch === 'neutral', launchRpm: stage.length ? stage[stage.length - 1].RPM : plan.launchRpm, heatAtGreen: +race[0].heat.toFixed(2),
      nitrousFromGreen: nosStart, shiftFrames, startX: +pre[pre.length - 1].xpos.toFixed(4), effRatios },
    real: { et: +meta.result.time.toFixed(4) },
  });
}
runs.sort((a, b) => a.id.localeCompare(b.id));
const out = ALL > 0 ? process.argv[ALL + 2] : path.join(__dirname, 'fixtures', 'scripted-runs.json');
fs.writeFileSync(out, JSON.stringify({ about: 'Scripted, frame-perfect runs in the real game (Android emulator, every internal variable logged per frame). Built by tests/make-fixtures.cjs.', runs }, null, 1));
console.log(`wrote ${runs.length} runs to ${out}`);
