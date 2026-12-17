'use strict';
/* A vendég képe: a szelfi-automata QR-kódja ide vezet (/szelfi/<kulcs>). Mentés és megosztás egy gombbal. */
{
const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dd = (d) => new Date(d + 'T12:00:00').toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
const token = decodeURIComponent(location.pathname.split('/')[2] || '');
const API = '/api/selfie/' + encodeURIComponent(token), v = document.querySelector('#v');
let file = null;
(async () => {
  let d;
  try {
    const r = await fetch(API, { cache: 'no-store' });
    d = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error((d && d.error) || 'Ez a kép nem érhető el.'), { known: true });
  } catch (e) {
    v.innerHTML = `<div class="empty">${h(e.known ? e.message : 'Nincs kapcsolat. Ellenőrizd az internetet, és töltsd újra az oldalt.')}</div>`;
    return;
  }
  document.title = 'A szelfid: ' + d.event;
  v.innerHTML = `<small>${h(d.event)} · ${h(dd(d.date))}</small><h1>Itt a képed!</h1>
<img src="${API}/kep" alt="Az elkészült szelfi">
<div class="go"><a class="btn" href="${API}/kep?dl=1" download="${h(d.file)}">Letöltés</a><button class="ghost" id="share" hidden>Megosztás</button></div>
<p class="sub">Telefonon a képre hosszan nyomva is elmentheted. A link ${h(dd(d.until))} napjáig működik. Aki megkapja a linket, láthatja a képet.</p>`;
  // a megosztáshoz a képnek előre meg kell lennie, mert a telefon csak közvetlenül koppintásra engedi
  if (!navigator.canShare || !window.File) return;
  try {
    const b = await (await fetch(API + '/kep', { cache: 'no-store' })).blob();
    file = new File([b], d.file, { type: 'image/jpeg' });
    if (navigator.canShare({ files: [file] })) document.querySelector('#share').hidden = false;
  } catch (_) {}
})();
document.addEventListener('click', (x) => { if (x.target.id === 'share' && file) navigator.share({ files: [file] }).catch(() => {}); });
}
