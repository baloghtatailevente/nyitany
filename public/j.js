'use strict';
{
const $ = (s) => document.querySelector(s);
const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ft = (n) => Math.round(n || 0).toLocaleString('hu-HU') + ' Ft';
const dd = (d) => new Date(d + 'T12:00:00').toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
const slug = decodeURIComponent(location.pathname.split('/')[2] || '');
let E = null, D = { n: '', c: {}, s: 0, a: {}, consent: false, err: '', done: null, busy: false };

// Egy név alá kerül mindenki: a foglaló adja meg az adatait, és jegytípusonként, hány főre foglal.
const fReq = (f) => f.id === 'email' || f.req;
const tt = (id) => E.tts.find((t) => t.id === id);
const people = () => Object.values(D.c).reduce((s, n) => s + n, 0);
// a támogatói jegy csak a fizetendőt növeli, a létszámot nem
const sum = () => Object.entries(D.c).reduce((s, [id, n]) => s + (tt(id)?.price || 0) * n, 0) + (E.support && !needWait() ? D.s * E.support.price : 0);
// várólistánál a szabad helyen túl is választható (legfeljebb 30 fő egy foglalásban)
const maxFor = (t) => { const others = people() - (D.c[t.id] || 0); if (E.waitlist) return Math.max(0, 30 - others); const room = Math.min(30, E.left) - others; return Math.max(0, t.left == null ? room : Math.min(room, t.left)); };
/** Nem fér bele a szabad helyekbe vagy egy jegytípus keretébe: ilyenkor várólistára jelentkezik. */
const needWait = () => !!E.waitlist && (people() > E.left || E.tts.some((t) => t.left != null && (D.c[t.id] || 0) > t.left));

function inp(f, v) {
  const d = `data-d="a.${h(f.id)}"`, id = `g0${h(f.id)}`, star = fReq(f) ? ' *' : '';
  if (f.type === 'checkbox') return `<label class="ck"><input type="checkbox" id="${id}" ${d} ${v ? 'checked' : ''}>${h(f.label)}${star}</label>`;
  if (f.type === 'select') return `<label><span>${h(f.label)}${star}</span><select id="${id}" ${d}><option value="">Válassz</option>${f.opts.map((o) => `<option ${o === v ? 'selected' : ''}>${h(o)}</option>`).join('')}</select></label>`;
  const ac = f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : 'off';
  return `<label><span>${h(f.label)}${star}</span><input id="${id}" ${d} type="${f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : 'text'}" value="${h(v || '')}" autocomplete="${ac}"></label>`;
}
function tickets() {
  return `<div class="tq">${E.tts.map((t) => { const n = D.c[t.id] || 0, mx = maxFor(t); return `<div class="tqr"><div class="nm"><b>${h(t.name)}</b><small>${ft(t.price)} / fő${t.left == null ? '' : t.left > 0 ? `, még ${t.left} db` : E.waitlist ? ', elfogyott (várólista)' : ', elfogyott'}</small></div><div class="stp"><button type="button" class="ghost" data-q="${t.id}" data-s="-1" aria-label="${h(t.name)}: eggyel kevesebb" ${n ? '' : 'disabled'}>−</button><output id="q${t.id}" aria-live="polite">${n}</output><button type="button" class="ghost" data-q="${t.id}" data-s="1" aria-label="${h(t.name)}: eggyel több" ${n < mx ? '' : 'disabled'}>+</button></div></div>`; }).join('')}</div>
<p class="tqsum">${people() ? `Összesen <b>${people()} fő</b>, veled együtt. Mindenki saját QR-kódos belépőt kap, ezeket neked küldjük el.` : 'Add meg, hány főre foglalsz (magadat is beleértve).'}</p>`;
}
function view() {
  const head = `<header class="jhead"><div class="jbody" style="padding-block:0"><small>Jelentkezés</small><h1>${h(E.name)}</h1><p>${dd(E.date)}${E.time ? ', ' + h(E.time) : ''}<br>${h(E.venue)}</p></div></header>`;
  if (D.done && D.done.wait) return head + `<main class="jbody"><div class="done"><h2>Felírtunk a várólistára</h2><p style="margin-top:10px">Most a(z) <b>${D.done.pos}.</b> vagy a sorban. Ha felszabadul hely, a szervezők felvesznek, és ${D.done.email ? `ide küldjük a visszaigazolást a QR-kódos ${D.done.n > 1 ? 'belépőkkel' : 'belépővel'}: <b>${h(D.done.email)}</b>` : 'e-mailben értesítünk'}.</p><p class="sub" style="margin-top:10px">${D.done.email ? 'A várólistára kerülésről is küldtünk egy levelet. ' : ''}Addig nincs teendőd, és fizetni sem kell.</p></div></main>`;
  if (D.done) return head + `<main class="jbody"><div class="done"><h2>Köszönjük a jelentkezést!</h2><p style="margin-top:10px">A foglalást rögzítettük. ${D.done.email ? `A visszaigazolást a QR-kódos ${D.done.n > 1 ? 'belépőkkel' : 'belépővel'} elküldtük ide: <b>${h(D.done.email)}</b>.` : ''}</p><p class="sub" style="margin-top:10px">A befizetés módjáról a szervezők tájékoztatnak. Ha nem találod a levelet, nézd meg a levélszemét mappát is.</p></div></main>`;
  if (!E.open) return head + `<main class="jbody"><div class="empty">A jelentkezés erre az eseményre jelenleg le van zárva.</div></main>`;
  if (!E.left && !E.waitlist) return head + `<main class="jbody"><div class="empty">Sajnos az esemény betelt.</div></main>`;
  const wait = needWait();
  return head + `<main class="jbody">${!E.left ? '<p class="notice">Az esemény betelt, de feliratkozhatsz a várólistára. Ha felszabadul hely, a szervezők felvesznek, és e-mailben megkapod a belépőket.</p>' : ''}<form id="jf" novalidate>
<fieldset class="gb" style="margin-top:0"><legend>Hány főre foglalsz?</legend>${tickets()}</fieldset>
${wait && E.left ? `<p class="notice" style="margin-top:14px">Ennyi jegyre most nincs elég hely${E.left ? ` (szabad hely: ${E.left})` : ''}${E.tts.some((t) => t.left != null && (D.c[t.id] || 0) > t.left) ? ', vagy a választott jegytípus elfogyott' : ''}. Feliratkozhatsz a várólistára, vagy csökkentsd a létszámot.</p>` : ''}
${E.support && !wait ? `<fieldset class="gb"><legend>Támogatás</legend><div class="tq"><div class="tqr"><div class="nm"><b>${h(E.support.name)}</b><small>${ft(E.support.price)} / db</small></div><div class="stp"><button type="button" class="ghost" data-sup="-1" aria-label="${h(E.support.name)}: eggyel kevesebb" ${D.s ? '' : 'disabled'}>−</button><output id="qsup" aria-live="polite">${D.s}</output><button type="button" class="ghost" data-sup="1" aria-label="${h(E.support.name)}: eggyel több" ${D.s < 100 ? '' : 'disabled'}>+</button></div></div></div>
<p class="tqsum">Ha szeretnéd, támogatói jeggyel hozzájárulhatsz a rendezvényhez. Nem jár vele hely, és nem számít a létszámba.</p></fieldset>` : ''}
<fieldset class="gb"><legend>Az adataid</legend><div class="fg"><label><span>Név *</span><input id="g0n" data-d="n" value="${h(D.n)}" autocomplete="name"></label>${E.fields.map((f) => inp(f, D.a[f.id])).join('')}</div></fieldset>
<label class="ck" style="margin-top:18px"><input type="checkbox" id="cons" ${D.consent ? 'checked' : ''}>${h(E.gdprText)} *</label>
${D.err ? `<p class="err" role="alert">${h(D.err)}</p>` : ''}
<div class="mf"><span class="l">${wait ? 'Felvétel esetén fizetendő' : 'Összesen'}: <span class="tot" id="tot">${ft(sum())}</span></span><button class="btn" type="submit" ${D.busy ? 'disabled' : ''}>${D.busy ? 'Küldés…' : wait ? 'Feliratkozom a várólistára' : 'Jelentkezem'}</button></div></form>
<p class="sub" style="margin-top:14px">${E.left ? `Még ${E.left} szabad hely van.` : 'Jelenleg nincs szabad hely.'}</p></main>`;
}
function render() { $('#j').innerHTML = view(); document.title = E ? `Jelentkezés: ${E.name}` : 'Jelentkezés'; }

document.addEventListener('input', (x) => {
  const el = x.target;
  if (el.id === 'cons') { D.consent = el.checked; return; }
  if (el.dataset.d === undefined) return;
  const p = el.dataset.d.split('.'), v = el.type === 'checkbox' ? el.checked : el.value;
  if (p[0] === 'a') { const k = p.slice(1).join('.'); if (v === '' || v === false) delete D.a[k]; else D.a[k] = v; } else D[p[0]] = v;
});
document.addEventListener('change', (x) => { if (x.target.matches('select,input[type=checkbox]')) x.target.dispatchEvent(new Event('input', { bubbles: true })); });
document.addEventListener('click', (x) => {
  const sb = x.target.closest('[data-sup]');
  if (sb) { D.s = Math.max(0, Math.min(100, D.s + Number(sb.dataset.sup))); render(); document.querySelector(`[data-sup="${sb.dataset.sup}"]:not([disabled])`)?.focus(); return; }
  const b = x.target.closest('[data-q]');
  if (!b) return;
  const t = tt(b.dataset.q), n = Math.max(0, Math.min(maxFor(t), (D.c[t.id] || 0) + Number(b.dataset.s)));
  if (n) D.c[t.id] = n; else delete D.c[t.id];
  D.err = ''; render();
  document.querySelector(`[data-q="${t.id}"][data-s="${b.dataset.s}"]:not([disabled])`)?.focus();
});
document.addEventListener('submit', async (x) => {
  x.preventDefault();
  if (!people()) { D.err = 'Add meg, hány főre foglalsz.'; return render(); }
  if (!D.n.trim()) { D.err = 'Add meg a nevedet.'; return render(); }
  for (const f of E.fields) if (fReq(f) && !D.a[f.id]) { D.err = `Hiányzik: ${f.label}`; return render(); }
  if (!D.consent) { D.err = 'Az adatkezelési hozzájárulás nélkül nem tudjuk fogadni a jelentkezést.'; return render(); }
  // Egy név alatt foglalunk: a foglaló az első vendég, a kísérők nevét a szerver adja („Név +1”).
  const guests = [];
  for (const t of E.tts) for (let k = 0; k < (D.c[t.id] || 0); k++) guests.push({ name: guests.length ? '' : D.n, ticketTypeId: t.id, answers: guests.length ? {} : D.a });
  D.err = ''; D.busy = true; render();
  if (needWait()) {
    try {
      const r = await fetch(`/api/public/${encodeURIComponent(slug)}/waitlist`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: JSON.stringify({ consent: true, guests }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'A feliratkozást nem sikerült elküldeni.');
      D.done = { wait: true, email: d.email || '', pos: d.pos, n: guests.length };
    } catch (e) { D.err = e.message; }
    D.busy = false; render(); window.scrollTo(0, 0); return;
  }
  try {
    const r = await fetch(`/api/public/${encodeURIComponent(slug)}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: JSON.stringify({ consent: true, guests, supportQty: E.support ? D.s : 0 }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'A jelentkezést nem sikerült elküldeni.');
    D.done = { email: d.email || '', n: guests.length };
  } catch (e) { D.err = e.message; }
  D.busy = false; render(); window.scrollTo(0, 0);
});

(async () => {
  try {
    const r = await fetch(`/api/public/${encodeURIComponent(slug)}`);
    if (!r.ok) throw new Error();
    E = await r.json();
    const avail = E.tts.filter((t) => t.left == null || t.left > 0);
    if (avail.length && E.left) D.c[avail[0].id] = 1;
    else if (E.waitlist && E.tts.length) D.c[E.tts[0].id] = 1; // betelt: rögtön a várólistás űrlap
    render();
  } catch (_) { $('#j').innerHTML = '<main class="jbody"><div class="empty">Ez a jelentkezési oldal nem található. Ellenőrizd a linket.</div></main>'; }
})();
}
