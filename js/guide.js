/* PCR Tuner · guide.js: the in-app guide viewer (renders the docs' Markdown). */
import { $, S, esc } from './core.js';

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

export { mdInline, mdToHtml, docCache, openDoc };
