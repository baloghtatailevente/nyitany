'use strict';
/* Szavazóoldal: a szavazólevél gombjai ide vezetnek (/sz/<kód>?v=<lehetőség>).
   A szavazat csak a Szavazok gombbal rögzül, így a levelezők linkellenőrzője nem szavazhat helyettünk. */
{
const $ = (s) => document.querySelector(s);
const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const token = decodeURIComponent(location.pathname.split('/')[2] || '');
let P = null, pick = new URLSearchParams(location.search).get('v'), err = '', busy = false, justVoted = false;

function results(r) {
  const mx = Math.max(1, ...r.opts.map((o) => o.votes)), top = Math.max(...r.opts.map((o) => o.votes));
  return `<div class="rows" style="margin-top:8px">${r.opts.map((o) => `<div class="row"><span>${o.votes === top && top ? '<b>' + h(o.label) + '</b>' : h(o.label)}</span><span class="tr"><i style="width:${o.votes / mx * 100}%"></i></span><span class="v"><b>${o.votes}</b>${r.votes ? ` · ${Math.round(o.votes / r.votes * 100)}%` : ''}</span></div>`).join('')}</div><p class="sub" style="margin-top:12px">Összesen ${r.votes} szavazat.</p>`;
}
function view() {
  if (!P) return `<main class="jbody"><div class="empty">${h(err || 'Betöltés…')}</div></main>`;
  const head = `<header class="jhead"><div class="jbody" style="padding-block:0"><small>Szavazás · ${h(P.event)}</small><h1>${h(P.q)}</h1></div></header>`;
  const mine = P.opts.find((o) => o.id === P.choice);
  if (P.status === 'closed') return head + `<main class="jbody"><div class="done" style="border-color:var(--ink);background:var(--soft)"><h2 style="color:var(--ink)">A szavazás lezárult</h2><p>${mine ? `A te szavazatod: <b>${h(mine.label)}</b>.` : 'Erre a szavazásra nem adtál le szavazatot.'}</p></div>${P.result ? `<h3>Eredmény</h3>${results(P.result)}` : ''}</main>`;
  if (P.status !== 'open') return head + `<main class="jbody"><div class="empty">Ez a szavazás még nem indult el.</div></main>`;
  const sel = pick && P.opts.some((o) => o.id === pick) ? pick : P.choice;
  return head + `<main class="jbody">
${mine ? `<div class="done"><h2>${justVoted ? 'Köszönjük, a szavazatodat rögzítettük!' : 'Már szavaztál'}</h2><p>A te szavazatod: <b>${h(mine.label)}</b>. Amíg a szavazás nyitva van, meggondolhatod magad: válassz mást, és nyomd meg újra a gombot.</p></div>` : '<p class="sub" style="margin:0 0 6px">Válassz egy lehetőséget, aztán nyomd meg a Szavazok gombot.</p>'}
<div class="vopts" role="radiogroup" aria-label="${h(P.q)}">${P.opts.map((o) => `<button type="button" class="vopt ${sel === o.id ? 'on' : ''}" role="radio" aria-checked="${sel === o.id}" data-o="${h(o.id)}"><i></i>${h(o.label)}</button>`).join('')}</div>
${err ? `<p class="err" role="alert">${h(err)}</p>` : ''}
<button class="btn vgo" id="go" ${sel && sel !== P.choice && !busy ? '' : 'disabled'}>${busy ? 'Küldés…' : mine && sel === P.choice ? 'Ez a szavazatod' : mine ? 'Szavazat módosítása' : 'Szavazok'}</button>
<p class="sub" style="margin-top:14px">Egy szavazólapon egy szavazat van. Ezt az oldalt ne küldd tovább: a link a te szavazatodat rögzíti.</p></main>`;
}
const render = () => { $('#v').innerHTML = view(); };
async function load() {
  try {
    const r = await fetch('/api/vote/' + encodeURIComponent(token), { cache: 'no-store' });
    const d = await r.json().catch(() => null);
    if (!r.ok) { err = (d && d.error) || 'A szavazás nem érhető el.'; P = null; }
    else { P = d; err = ''; document.title = 'Szavazás: ' + d.q; }
  } catch (_) { err = 'Nincs kapcsolat. Ellenőrizd az internetet, és töltsd újra az oldalt.'; }
  render();
}
document.addEventListener('click', async (x) => {
  const o = x.target.closest('[data-o]');
  if (o) { pick = o.dataset.o; err = ''; justVoted = false; render(); return; }
  if (x.target.closest('#go') && pick && !busy) {
    busy = true; err = ''; render();
    try {
      const r = await fetch('/api/vote/' + encodeURIComponent(token), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: JSON.stringify({ choice: pick }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d && d.error) || 'A szavazat nem ment át. Próbáld újra.');
      justVoted = true; busy = false; await load(); return;
    } catch (e) { err = e.message === 'Failed to fetch' ? 'Nincs kapcsolat. Próbáld újra.' : e.message; }
    busy = false; render();
  }
});
load();
}
