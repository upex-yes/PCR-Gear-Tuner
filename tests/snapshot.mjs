// Behaviour snapshot of the app: drives headless Chrome through fixed scenarios and records what every card shows.
// Usage: node tests/snapshot.mjs <out.json> [baseUrl]   (needs a static server, e.g. node scripts/serve.js . 8765)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const OUT = process.argv[2] || 'snapshot.json';
const BASE = process.argv[3] || 'http://127.0.0.1:8765/';
const CHROME = process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const SLOW = +process.env.SLOW || 1; // timing multiplier for slow machines (CI)
const PORT = 9400 + Math.floor(Math.random() * 400);
const prof = mkdtempSync(join(tmpdir(), 'pcr-snap-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--lang=en-US', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms * SLOW));
const typeDiag = [], helpSeen = []; let ws, id = 0; const pend = new Map(); const errors = [];
async function connect() {
  for (let i = 0; i < 50; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json(); return l; } catch { await sleep(200); } }
  throw new Error('chrome did not start');
}
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) { const d = r.exceptionDetails.exception?.description || r.exceptionDetails.text; errors.push('eval: ' + d.slice(0, 200)); return null; }
  return r.result.value;
}
async function open(url) {
  await send('Page.navigate', { url: 'about:blank' }); await sleep(300);
  await send('Page.navigate', { url }); await sleep(2500); await send('Page.bringToFront');
  await ev(`(()=>{window.__opened=[];window.open=(u)=>{window.__opened.push(u);return null};window.__clip=[];navigator.clipboard&&(navigator.clipboard.writeText=async(t)=>{window.__clip.push(t)});window.__blobs=[];const _c=URL.createObjectURL;URL.createObjectURL=(b)=>{window.__blobs.push(b);return _c(b)};HTMLAnchorElement.prototype.click=function(){window.__clicked=(window.__clicked||[]).concat(this.download||this.href)};window.confirm=()=>true;window.prompt=()=>null;return 1})()`);
  helpSeen.push(await ev(`(()=>{const d=document.getElementById('helpDlg');const o=!!(d&&d.open);if(o)document.getElementById('helpClose').click();return o})()`));
}
const text = (sel) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e?e.innerText.replace(/\\s+/g,' ').trim():null})()`;
const hashCanvas = (sel) => `(()=>{const c=document.querySelector(${JSON.stringify(sel)});return c&&c.width?c.toDataURL():null})()`;
const H = (s) => s == null ? null : createHash('sha1').update(s).digest('hex').slice(0, 12);
async function cards() {
  const o = {};
  for (const s of ['#carbar', '#stage', '#statsCard', '#tuneResult', '#gearTable', '#raceResult', '#h2hBody', '#rateBody', '#shiftCard', '#tournBody', '#pnote']) o[s] = await ev(text(s));
  o.gears = await ev(`[...document.querySelectorAll('#gears input[type=number]')].map(i=>i.value).join(' ')`);
  o.ghostOptions = await ev(`[...document.querySelectorAll('#ghostSel option')].map(o=>o.value+'='+o.textContent).join(' | ')`);
  o.parts = await ev(`[...document.querySelectorAll('#partsCard input')].map(i=>i.value).join(' | ')`);
  o.rpmChart = H(await ev(hashCanvas('#rpmChart'))); o.timeChart = H(await ev(hashCanvas('#timeChart')));
  return o;
}
async function view(v) { await ev(`document.querySelector('[data-go="${v}"]').click()`); await sleep(500); }
async function loadPreset(pid) {
  await view('presets'); const cats = await ev(`[...document.querySelectorAll('#pcat button')].map(b=>b.dataset.v)`);
  for (const c of cats || []) { await ev(`document.querySelector('#pcat button[data-v="${c}"]').click()`); await sleep(250);
    if (await ev(`!!document.querySelector('[data-load="${pid}"]')`)) { await ev(`document.querySelector('[data-load="${pid}"]').click()`); await sleep(1500); return true; } }
  for (const t of ['half', 'mile']) { await ev(`document.querySelector('#pcat button[data-v="class"]').click()`); await ev(`(document.querySelector('#ptrack button[data-v="${t}"]')||{click(){}}).click()`); await sleep(250);
    if (await ev(`!!document.querySelector('[data-load="${pid}"]')`)) { await ev(`document.querySelector('[data-load="${pid}"]').click()`); await sleep(1500); return true; } }
  return false;
}
async function typeInto(idSel, s) {
  const r = await ev(`(()=>{const e=document.querySelector('${idSel}');e.scrollIntoView({block:'center'});e.value='';const b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2,vis:!!e.offsetParent}})()`);
  if (r) { await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 }); await sleep(150); }
  typeDiag.push({ sel: idSel, ...(r || {}), active: await ev('document.activeElement && document.activeElement.id') }); for (const ch of s) { await send('Input.insertText', { text: ch }); await sleep(60); } await ev(`document.activeElement.blur()`); await sleep(500); }

(async () => {
  const t = await connect();
  ws = new WebSocket(t.webSocketDebuggerUrl);
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description?.split('\n')[0] || d.params.exceptionDetails.text); if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push('log: ' + d.params.entry.text); if (d.id && pend.has(d.id)) { pend.get(d.id)(d.result); pend.delete(d.id); } };
  await new Promise((r) => (ws.onopen = r));
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const snap = { scenarios: {} };
  await open(BASE + 'index.html#presets');
  snap.firstLoad = { carbar: await ev(text('#carbar')), hero: await ev(text('.hero, #heroCars')) };
  // every preset category
  const cats = await ev(`[...document.querySelectorAll('#pcat button')].map(b=>b.dataset.v)`); snap.presetTabs = {};
  for (const c of cats || []) { await ev(`document.querySelector('#pcat button[data-v="${c}"]').click()`); await sleep(300);
    snap.presetTabs[c] = { note: await ev(text('#pnote')), cards: await ev(`[...document.querySelectorAll('#pgrid .pcard')].map(e=>e.innerText.replace(/\\s+/g,' ').trim())`) }; }
  // presets end to end
  for (const pid of ['wr-quarter', 'c-ghia-lt5', 'tourn-r2', 'class-quarter-C', 'budget-3000000', 'top-speed', 'class-mile-X']) {
    const ok = await loadPreset(pid); const s = { loaded: ok };
    await view('garage'); s.garage = await cards(); await view('tune'); s.tune = await cards(); await view('race'); s.race = await cards();
    s.replayDrawn = await ev(`(()=>{const c=document.getElementById('replay');if(!c||!c.width)return false;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=3;i<d.length;i+=40)if(d[i])return true;return false})()`); // pixels vary with image-load timing
    snap.scenarios[pid] = s;
  }
  // interactions on the Ghia
  await loadPreset('c-ghia-lt5'); const I = {};
  await view('race'); await typeInto('#rateTime', '6.123'); I.rate = await ev(text('#rateBody'));
  await ev(`document.getElementById('submitRun')&&document.getElementById('submitRun').click()`); await sleep(300); I.submit = await ev(`window.__opened.slice(-1)[0]||null`);
  await ev(`(()=>{const s=document.getElementById('ghostSel');s.value='preset:c-205-lt5';s.dispatchEvent(new Event('change'));return 1})()`); await sleep(800); I.h2h = await ev(text('#h2hBody'));
  await ev(`(()=>{const s=document.getElementById('ghostSel');s.value='tourn';s.dispatchEvent(new Event('change'));return 1})()`); await sleep(600);
  await ev(`document.getElementById('playBtn').click()`); await sleep(1500); I.replayAfterPlay = await ev(`!!document.getElementById('replay').width`);
  await view('tune'); await ev(`document.getElementById('optBtn').click()`); await sleep(4000); I.bestTune = await cards();
  await ev(`document.getElementById('fitBtn').click()`); await sleep(2000); I.bestFd = (await cards())['#tuneResult'];
  await ev(`document.getElementById('glitchBtn').click()`); await sleep(800); I.glitch = (await cards()).gears;
  await ev(`document.querySelector('#slotSeg button[data-v="B"]').click()`); await sleep(600); I.slotB = await cards();
  await ev(`document.querySelector('#slotSeg button[data-v="A"]').click()`); await sleep(600);
  await view('garage'); await ev(`(()=>{const s=document.getElementById('rideIn');s.value='0';s.dispatchEvent(new Event('change'));return 1})()`); await sleep(800); I.stockSuspension = await cards();
  await ev(`(()=>{const s=document.getElementById('rideIn');s.value='4';s.dispatchEvent(new Event('change'));return 1})()`); await sleep(500);
  await ev(`document.getElementById('unitBtn').click()`); await sleep(800); I.kph = await cards(); await ev(`document.getElementById('unitBtn').click()`); await sleep(500);
  await ev(`document.getElementById('shareBtn').click()`); await sleep(500); I.share = await ev(`window.__clip.slice(-1)[0]||null`);
  await ev(`document.getElementById('exportBtn').click()`); await sleep(500); I.export = await ev(`(async()=>{const b=window.__blobs.slice(-1)[0];return b?(await b.text()).split('\\n').slice(2).join('\\n'):null})()`);
  await ev(`document.getElementById('exportBtnT').click()`); await sleep(300); I.exportFromTune = await ev(`window.__blobs.length`);
  await ev(`document.querySelector('[data-go="presets"]').click()`); await sleep(300);
  await ev(`[...document.querySelectorAll('a')].find(a=>/Driving guide/.test(a.textContent)).dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}))`); await sleep(2000); I.guide = await ev(`(document.getElementById('docDlg').open?'open: ':'closed: ')+[...document.querySelectorAll('#docBody h1,#docBody h2')].map(h=>h.textContent).join(' | ')`); await ev(`document.getElementById('docClose').click()`);
  snap.interactions = I;
  // share link round trip, in a clean page
  if (I.share) { await open(I.share); await sleep(500); snap.shareLink = { garage: (await view('race'), await cards()) }; }
  // persistence: reload keeps the state
  await open(BASE + 'index.html#race'); snap.reload = await cards();
  snap.errors = errors; snap.typeDiag = typeDiag; snap.helpDialogOnOpen = helpSeen;
  writeFileSync(OUT, JSON.stringify(snap, null, 1));
  console.log(`wrote ${OUT}: ${Object.keys(snap.scenarios).length} presets, ${errors.length} errors`);
  ws.close(); chrome.kill(); await sleep(800); try { rmSync(prof, { recursive: true, force: true }); } catch {} process.exit(0);
})().catch((e) => { console.error(e); chrome.kill(); process.exit(1); });
