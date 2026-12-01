'use strict';
{
const $ = (s) => document.querySelector(s);
const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ft = (n) => Math.round(n || 0).toLocaleString('hu-HU') + ' Ft';
const dd = (d) => new Date(d + 'T12:00:00').toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
const slug = decodeURIComponent(location.pathname.split('/')[2] || '');
let E = null, D = { gs: [{ n: '', t: '', a: {} }], consent: false, err: '', done: null, busy: false };

const fFor = (i) => E.fields.filter((f) => f.who === 'mind' || i === 0);
const fReq = (f, i) => (f.id === 'email' ? i === 0 : f.req);
const tt = (id) => E.tts.find((t) => t.id === id);
const sum = () => D.gs.reduce((s, g) => s + (tt(g.t)?.price || 0), 0);

function inp(f, i, v) {
  const d = `data-d="${i}.a.${h(f.id)}"`, id = `g${i}${h(f.id)}`, star = fReq(f, i) ? ' *' : '';
  if (f.type === 'checkbox') return `<label class="ck"><input type="checkbox" id="${id}" ${d} ${v ? 'checked' : ''}>${h(f.label)}${star}</label>`;
  if (f.type === 'select') return `<label><span>${h(f.label)}${star}</span><select id="${id}" ${d}><option value="">Válassz</option>${f.opts.map((o) => `<option ${o === v ? 'selected' : ''}>${h(o)}</option>`).join('')}</select></label>`;
  const ac = i === 0 ? (f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : 'off') : 'off';
  return `<label><span>${h(f.label)}${star}</span><input id="${id}" ${d} type="${f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : 'text'}" value="${h(v || '')}" autocomplete="${ac}"></label>`;
}
function view() {
  const head = `<header class="jhead"><div class="jbody" style="padding-block:0"><small>Jelentkezés</small><h1>${h(E.name)}</h1><p>${dd(E.date)}${E.time ? ', ' + h(E.time) : ''}<br>${h(E.venue)}</p></div></header>`;
  if (D.done) return head + `<main class="jbody"><div class="done"><h2>Köszönjük a jelentkezést!</h2><p style="margin-top:10px">A helyedet rögzítettük. ${D.done ? `A visszaigazolást a QR-kódos belépővel elküldtük ide: <b>${h(D.done)}</b>.` : ''}</p><p class="sub" style="margin-top:10px">A befizetés módjáról a szervezők tájékoztatnak. Ha nem találod a levelet, nézd meg a levélszemét mappát is.</p></div></main>`;
  if (!E.open) return head + `<main class="jbody"><div class="empty">A jelentkezés erre az eseményre jelenleg le van zárva.</div></main>`;
  if (!E.left) return head + `<main class="jbody"><div class="empty">Sajnos az esemény betelt.</div></main>`;
  return head + `<main class="jbody"><h3 style="margin-top:0">Jegyárak</h3><div class="prices">${E.tts.map((t) => `<div><span>${h(t.name)}${t.left == null ? '' : t.left > 0 ? ` <small>(még ${t.left} db)</small>` : ' <small>(elfogyott)</small>'}</span><b class="nw">${ft(t.price)}</b></div>`).join('')}</div>
<form id="jf" novalidate>${D.gs.map((g, i) => `<fieldset class="gb"><legend>${i ? `${i + 1}. vendég` : 'Te (a foglaló)'}</legend><div class="fg"><label><span>Név *</span><input id="g${i}n" data-d="${i}.n" value="${h(g.n)}" autocomplete="${i ? 'off' : 'name'}"></label><label><span>Jegytípus *</span><select id="g${i}t" data-d="${i}.t"><option value="">Válassz</option>${E.tts.map((t) => { const inDraft = D.gs.filter((x, k) => k !== i && x.t === t.id).length, out = t.left != null && t.id !== g.t && inDraft >= t.left; return `<option value="${t.id}" ${t.id === g.t ? 'selected' : ''} ${out ? 'disabled' : ''}>${h(t.name)}, ${ft(t.price)}${t.left == null ? '' : out ? ' – elfogyott' : ` – még ${t.left - inDraft} db`}</option>`; }).join('')}</select></label>${fFor(i).map((f) => inp(f, i, g.a[f.id])).join('')}</div>${i ? `<button type="button" class="link" data-rm="${i}">Vendég eltávolítása</button>` : ''}</fieldset>`).join('')}
${D.gs.length < Math.min(30, E.left) ? `<button type="button" class="ghost" style="margin-top:12px" id="add">+ Még valakit hozok magammal</button>` : ''}
<label class="ck" style="margin-top:18px"><input type="checkbox" id="cons" ${D.consent ? 'checked' : ''}>${h(E.gdprText)} *</label>
${D.err ? `<p class="err" role="alert">${h(D.err)}</p>` : ''}
<div class="mf"><span class="l">Összesen: <span class="tot" id="tot">${ft(sum())}</span></span><button class="btn" type="submit" ${D.busy ? 'disabled' : ''}>${D.busy ? 'Küldés…' : 'Jelentkezem'}</button></div></form>
<p class="sub" style="margin-top:14px">Még ${E.left} szabad hely van.</p></main>`;
}
function render() { $('#j').innerHTML = view(); document.title = E ? `Jelentkezés: ${E.name}` : 'Jelentkezés'; }

document.addEventListener('input', (x) => {
  const el = x.target;
  if (el.id === 'cons') { D.consent = el.checked; return; }
  if (el.dataset.d === undefined) return;
  const p = el.dataset.d.split('.'), g = D.gs[+p[0]], v = el.type === 'checkbox' ? el.checked : el.value;
  if (p[1] === 'a') { const k = p.slice(2).join('.'); if (v === '' || v === false) delete g.a[k]; else g.a[k] = v; } else g[p[1]] = v;
  const t = $('#tot'); if (t) t.textContent = ft(sum());
});
document.addEventListener('change', (x) => { if (x.target.matches('select,input[type=checkbox]')) x.target.dispatchEvent(new Event('input', { bubbles: true })); });
document.addEventListener('click', (x) => {
  if (x.target.id === 'add') { D.gs.push({ n: '', t: D.gs[D.gs.length - 1].t, a: {} }); render(); $(`#g${D.gs.length - 1}n`)?.focus(); }
  const rm = x.target.dataset && x.target.dataset.rm;
  if (rm) { D.gs.splice(+rm, 1); render(); }
});
document.addEventListener('submit', async (x) => {
  x.preventDefault();
  for (const [i, g] of D.gs.entries()) {
    const who = i ? `${i + 1}. vendég` : 'saját';
    if (!g.n.trim()) { D.err = `Add meg a(z) ${who} nevét.`; return render(); }
    if (!g.t) { D.err = `Válassz jegytípust: ${g.n}`; return render(); }
    for (const f of fFor(i)) if (fReq(f, i) && !g.a[f.id]) { D.err = `Hiányzik: ${f.label} (${g.n})`; return render(); }
  }
  if (!D.consent) { D.err = 'Az adatkezelési hozzájárulás nélkül nem tudjuk fogadni a jelentkezést.'; return render(); }
  D.err = ''; D.busy = true; render();
  try {
    const r = await fetch(`/api/public/${encodeURIComponent(slug)}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: JSON.stringify({ consent: true, guests: D.gs.map((g) => ({ name: g.n, ticketTypeId: g.t, answers: g.a })) }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'A jelentkezést nem sikerült elküldeni.');
    D.done = d.email || ' ';
  } catch (e) { D.err = e.message; }
  D.busy = false; render(); window.scrollTo(0, 0);
});

(async () => {
  try {
    const r = await fetch(`/api/public/${encodeURIComponent(slug)}`);
    if (!r.ok) throw new Error();
    E = await r.json();
    const avail = E.tts.filter((t) => t.left == null || t.left > 0);
    if (avail.length === 1) D.gs[0].t = avail[0].id;
    render();
  } catch (_) { $('#j').innerHTML = '<main class="jbody"><div class="empty">Ez a jelentkezési oldal nem található. Ellenőrizd a linket.</div></main>'; }
})();
}
