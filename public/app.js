'use strict';
{
// ------------------------------------------------------------------ segédek
const $ = (s) => document.querySelector(s);
const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ft = (n) => Math.round(n || 0).toLocaleString('hu-HU') + ' Ft';
const ini = (n) => String(n).split(' ').map((w) => w[0] || '').slice(0, 2).join('');
const dd = (d) => new Date(d + 'T12:00:00').toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
const tm = (t) => new Date(t).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const hhmm = (t) => (t ? new Date(t).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' }) : '');
const wdd = (d) => new Date(d + 'T12:00:00').toLocaleDateString('hu-HU', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
/** Hány nap van hátra az eseményig (0 = ma, negatív = lezajlott), a helyi naptár szerint. */
const daysTo = (d) => { const n = new Date(); return Math.round((new Date(d + 'T12:00:00') - new Date(n.getFullYear(), n.getMonth(), n.getDate(), 12)) / 864e5); };
const whenTxt = (n) => (n > 1 ? `${n} nap múlva` : n === 1 ? 'holnap' : n === 0 ? 'ma' : n === -1 ? 'tegnap volt' : `${-n} napja volt`);
const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slug = (s) => plain(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const METH = ['Készpénz', 'Átutalás', 'Bankkártya'];
const STL = { fizetve: 'Fizetve', reszben: 'Részben fizetve', foglalt: 'Foglalva', lemondva: 'Lemondva', hatralek: 'Hátralékos' };
const LOGO = '<i aria-hidden="true"></i>';
const VMETA = document.querySelector('meta[name="app-version"]');
const VER = { label: VMETA ? VMETA.content : '', build: VMETA ? VMETA.dataset.build : '', fresh: null };
const VARS = ['név', 'esemény', 'dátum', 'helyszín', 'asztal', 'jegyek', 'fizetendő', 'befizetve', 'hátralék', 'kód'];
const TABS = [['attekintes', 'Áttekintés'], ['jel', 'Jelentkezések'], ['ules', 'Ülésrend'], ['belep', 'Beléptetés'], ['ruhatar', 'Ruhatár'], ['kivetito', 'Kivetítő'], ['szavazas', 'Szavazás'], ['tombola', 'Tombola'], ['szelfi', 'Szelfi-automata'], ['fajl', 'Fájltár'], ['email', 'E-mail'], ['naplo', 'Napló'], ['beall', 'Beállítások']];
const sv = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  events: sv('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 11h18"/>'),
  users: sv('<path d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"/><circle cx="9" cy="7" r="3"/><path d="M22 19v-1a4 4 0 0 0-3-3.9"/>'),
  attekintes: sv('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  jel: sv('<path d="M8 3h8l1 4H7zM5 7h14v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM9 12h6M9 16h4"/>'),
  ules: sv('<circle cx="12" cy="12" r="5"/><circle cx="12" cy="3.5" r="1.5"/><circle cx="12" cy="20.5" r="1.5"/><circle cx="3.5" cy="12" r="1.5"/><circle cx="20.5" cy="12" r="1.5"/>'),
  belep: sv('<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 12h10"/>'),
  email: sv('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
  naplo: sv('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  beall: sv('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 7.5 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H1.5a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 3.2 7.5a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H7.6A1.6 1.6 0 0 0 8.7 1.6V1.5a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1.1h.1a2 2 0 1 1 0 4H21a1.6 1.6 0 0 0-1.6 1.1z"/>'),
  auto: sv('<circle cx="12" cy="12" r="8"/><path d="M12 4v16" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none"/>'),
  light: sv('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  dark: sv('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>'),
};
const THEMES = { auto: 'Rendszer szerint', light: 'Világos', dark: 'Sötét' };
const theme = () => (window.nyitanyTheme ? window.nyitanyTheme.get() : 'auto');
const themeBtn = () => { const t = theme(); return `<button class="tbtn" data-act="theme" aria-label="Téma: ${THEMES[t]}. Kattints a váltáshoz." title="Téma: ${THEMES[t]}">${IC[t]}<span>${THEMES[t]}</span></button>`; };

// táblázatcellák címkéi a mobilnézethez
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c;
    while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
  }
}).observe(document, { childList: true, subtree: true });

// ------------------------------------------------------------------ állapot
const S = { tq: '', tbd: null, mt: 'confirm', fdir: null, fsel: new Set(), fselA: null, fselDir: null, fbusy: null, fview: (() => { try { return localStorage.getItem('ny.fview') || 'grid'; } catch (_) { return 'grid'; } })(), pv: null, stab: 'alap', kq: '', ckg: null, pd: null, upl: null, me: null, smtp: true, offline: false, syncing: false, pend: 0, list: [], users: [], view: 'events', evId: null, tab: 'attekintes', pick: new Set(), seatMode: 'graf', rf: 'mind', q: '', cq: '', sq: '', sel: null, selTable: null, tpl: 'pre', mp: null, m: null, mw: false, draft: null, scan: null, cam: null, camErr: null, camOff: false, loading: false, rEdit: false, rItems: null, rVer: 0, rSel: null, rTool: 'sel', rHist: [], rFut: [], rStat: '', rSnap: (() => { try { return localStorage.getItem('nyitany.snap') !== '0'; } catch (_) { return true; } })() };
let EV = null;
// Telefonon a listás ülésrend a használható alapértelmezés: a grafikus terem 780 px széles.
const narrow = () => window.matchMedia && window.matchMedia('(max-width:767px)').matches;
try { S.seatMode = localStorage.getItem('nyitany-seatmode') || (narrow() ? 'lista' : 'graf'); } catch (_) { S.seatMode = narrow() ? 'lista' : 'graf'; }

/** Hálózati hiba esetén a dobott hibán offline:true van, így meg tudjuk különböztetni
    a szerver válaszától (pl. 401). A beléptetésnél rövid időkorláttal hívjuk, mert a
    rossz wifi inkább lassú, mint hibás. */
async function api(method, path, body, opts) {
  const ms = (opts && opts.timeout) || 0;
  let ctl = null, timer = null;
  if (ms && window.AbortController) { ctl = new AbortController(); timer = setTimeout(() => ctl.abort(), ms); }
  let r;
  try {
    r = await fetch(path, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl ? ctl.signal : undefined });
  } catch (_) {
    const err = new Error('Nincs kapcsolat a szerverrel.');
    err.offline = true;
    throw err;
  } finally { if (timer) clearTimeout(timer); }
  let d = null;
  try { d = await r.json(); } catch (_) {}
  if (r.status === 401 && path !== '/api/login') { S.me = null; stopCam(); closeM(); render(); throw new Error('Jelentkezz be újra.'); }
  if (!r.ok) { const err = new Error((d && d.error) || `Hiba történt (${r.status})`); err.status = r.status; throw err; }
  return d;
}
const OFF = () => window.NYOFF;
/** Ennek a készüléknek az azonosítója: minden beléptetéssel elmegy, és ehhez lehet kivetítőt párosítani. */
const DEV = (() => {
  let v = '';
  try { v = localStorage.getItem('ny-dev') || ''; } catch (_) {}
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(v)) {
    const b = new Uint8Array(12); crypto.getRandomValues(b);
    v = 'd' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('ny-dev', v); } catch (_) {}
  }
  return v;
})();
const apiSend = (path, body) => api('POST', path, body);
async function loadEv() {
  EV = await api('GET', '/api/events/' + S.evId);
  S.offline = false;
  if (OFF()) { OFF().use(EV.id); OFF().applyTo(EV); OFF().saveEvent(EV); S.pend = OFF().pending(); }
}
async function refresh() {
  try {
    if (S.view === 'event') { await loadEv(); if (EV.lvl === 'admin' && !S.users.length) S.users = await api('GET', '/api/users'); }
    else if (S.view === 'users') S.users = await api('GET', '/api/users');
    else S.list = await api('GET', '/api/events');
  } catch (e) {
    if (e.offline) { S.offline = true; render(); return; }
    if (S.me) { toast(e.message); if (S.view === 'event') { S.view = 'events'; setHash(); return refresh(); } }
  }
  render();
  if (S.m) reModal();
}
function setHash() {
  const want = S.view === 'event' ? `#esemeny-${S.evId}-${S.tab}` : S.view === 'users' ? '#felhasznalok' : '#';
  if (location.hash !== want && !(want === '#' && !location.hash)) history.replaceState(null, '', want === '#' ? location.pathname : want);
}
function readHash() {
  const m = /^#esemeny-(\d+)-(\w+)$/.exec(location.hash);
  if (m) { S.view = 'event'; S.evId = m[1]; S.tab = m[2]; }
  else if (location.hash === '#felhasznalok') S.view = 'users';
  else S.view = 'events';
}

const ev = () => EV;
const tt = (e, id) => e.tts.find((t) => t.id === id);
// a támogatói jegy csak a fizetendőt növeli, a létszámot nem
const supTotal = (e, r) => (r.sup || 0) * (e.support?.price || 0);
const total = (e, r) => r.guests.reduce((s, g) => s + (tt(e, g.t)?.price || 0), 0) + supTotal(e, r);
const supShown = (e) => !!e.support && (e.support.on || e.regs.some((r) => r.sup));
const paid = (r) => r.payments.reduce((s, p) => s + p.amount, 0);
const st = (e, r) => (r.cancelled ? 'lemondva' : total(e, r) > 0 && paid(r) >= total(e, r) ? 'fizetve' : paid(r) > 0 ? 'reszben' : 'foglalt');
const badge = (s) => `<span class="badge b-${s}">${STL[s]}</span>`;
/** Állapotszűrő: a „hátralékos” minden aktív jelentkezés, ahol még van fizetnivaló. */
const rfMatch = (e, r, f) => (f === 'varolista' ? false : f === 'mind' ? true : f === 'hatralek' ? !r.cancelled && total(e, r) - paid(r) > 0 : st(e, r) === f);
const isAdmin = () => S.me?.role === 'admin';
const lvl = (e) => e.lvl;
/** Hozzáfér-e az eseményen a megadott területek bármelyikéhez (az admin mindenhez). */
const can = (e, ...a) => !!e && (e.lvl === 'admin' || a.some((k) => (e.perms || []).includes(k)));
const AREAS = [
  ['attekintes', 'Áttekintés', 'számok, teendők, legutóbbi történések'],
  ['jel', 'Jelentkezések', 'rögzítés, módosítás, lemondás, Excel export'],
  ['fiz', 'Befizetések', 'befizetés rögzítése és törlése'],
  ['ules', 'Ülésrend', 'asztalok és ültetés'],
  ['belep', 'Beléptetés', 'QR-kód beolvasása a bejáratnál'],
  ['ruhatar', 'Ruhatár', 'fogasszám a belépőhöz, kabát kiadása'],
  ['kivetito', 'Kivetítő', 'tévé és kivetítő linkjei, üdvözlő üzenetek'],
  ['szavazas', 'Szavazás', 'szavazás kiírása, kiküldése és eredménye'],
  ['tombola', 'Tombola', 'felajánlott tombolatárgyak: mi az és ki hozta'],
  ['szelfi', 'Szelfi-automata', 'fotós gép linkje, beállításai és képterve'],
  ['email', 'E-mail', 'bál előtti levél kiküldése, elküldött levelek'],
  ['naplo', 'Napló', 'ki, mikor, mit csinált'],
];
const permTxt = (p) => (p.length === AREAS.length ? 'mindenhez' : p.map((k) => (AREAS.find((a) => a[0] === k) || [k, k])[1].toLowerCase()).join(', '));
const findR = (e, id) => e.regs.find((r) => r.id === id);
const findG = (e, id) => { for (const r of e.regs) { const g = r.guests.find((x) => x.id === id); if (g) return { g, r }; } return {}; };
const occupants = (e, tid) => e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).filter((g) => g.tb === tid).sort((a, b) => (a.sn || 99) - (b.sn || 99));
/** A vendég helye szövegként: „Asztal 3, 5. szék” (szék nélkül csak az asztal neve). */
const placeOf = (e, g) => { const t = e.tables.find((x) => x.id === g.tb); return t ? t.name + (g.sn && seatsOn(e) ? `, ${g.sn}. szék` : '') : ''; };
const seatTxt = (table, seat) => (table ? 'Asztal: ' + table + (seat ? `, ${seat}. szék` : '') : 'Még nincs asztala');
/** Hány darab vehető még ebből a jegytípusból. null = nincs külön keret. */
function ttLeft(e, ttId, excludeRegId) {
  const t = tt(e, ttId);
  if (!t || t.quota == null) return null;
  const sold = e.regs.filter((r) => !r.cancelled && String(r.id) !== String(excludeRegId || '')).flatMap((r) => r.guests).filter((g) => g.t === ttId).length;
  return Math.max(0, t.quota - sold);
}
function stats(e) {
  const act = e.regs.filter((r) => !r.cancelled), gs = act.flatMap((r) => r.guests);
  const tot = act.reduce((s, r) => s + total(e, r), 0), pd = act.reduce((s, r) => s + paid(r), 0);
  return { act, gs, tot, pd, out: Math.max(0, tot - pd), seated: gs.filter((g) => g.tb).length, inn: gs.filter((g) => g.in).length, seats: e.tables.reduce((s, t) => s + +t.seats, 0) };
}
function toast(m) { const t = $('#toast'); t.innerHTML = `<div class="toast" role="status">${h(m)}</div>`; clearTimeout(toast.k); toast.k = setTimeout(() => (t.innerHTML = ''), 4200); }
function modal(fn, wide) { S.m = fn; S.mw = wide; reModal(); }
function reModal() { if (!S.m) { $('#modal').innerHTML = ''; return; } $('#modal').innerHTML = `<div class="ov" data-act="closeov"><div class="mp ${S.mw === true ? 'wide' : S.mw || ''}" role="dialog" aria-modal="true">${S.m()}</div></div>`; qr(); }
function closeM() { S.m = null; S.draft = null; S.pv = null; S.fm = null; $('#modal').innerHTML = ''; }
function qr() {
  if (!window.QRCode) return;
  document.querySelectorAll('[data-qr]').forEach((el) => {
    if (el.dataset.done === el.dataset.qr) return;
    el.innerHTML = '';
    try { new window.QRCode(el, { text: el.dataset.qr, width: 120, height: 120, colorDark: '#16181c', colorLight: '#ffffff' }); el.dataset.done = el.dataset.qr; } catch (_) {}
  });
}
function vars(e, r, g) {
  const isB = r.guests[0] === g, tot = total(e, r), pd = paid(r);
  const tbs = isB ? [...new Set(r.guests.map((x) => e.tables.find((t) => t.id === x.tb)?.name).filter(Boolean))] : [placeOf(e, g)].filter(Boolean);
  const cnt = [];
  r.guests.forEach((x) => { const n = tt(e, x.t)?.name || '-', c = cnt.find((y) => y.n === n); if (c) c.c++; else cnt.push({ n, c: 1 }); });
  return { 'név': g.n, 'esemény': e.name, 'dátum': dd(e.date) + (e.time ? ', ' + e.time : ''), 'helyszín': e.venue, 'asztal': tbs.length ? tbs.join(', ') : 'az ülésrend még készül',
    'jegyek': isB ? cnt.map((x) => `${x.c} db ${x.n}`).join(', ') + (r.guests.length > 1 ? ` (összesen ${r.guests.length} fő)` : '') + (r.sup ? `, valamint ${r.sup} db ${e.support.name}` : '') : tt(e, g.t)?.name || '', 'fizetendő': ft(tot), 'befizetve': ft(pd), 'hátralék': ft(Math.max(0, tot - pd)), 'kód': g.code };
}
const fill = (s, v) => s.replace(/\{([^}]+)\}/g, (m, k) => (k in v ? v[k] : m));

// ------------------------------------------------------------------ nézetek
function rail() {
  const e = S.view === 'event' && EV && EV.id === S.evId ? EV : null, T = e ? tabsFor(e) : [];
  // a menüpont mellé az a szám kerül, ami miatt érdemes odamenni
  const cnt = {};
  if (e && !S.offline) {
    const s = stats(e), un = s.gs.length - s.seated, failed = e.sent.filter((m) => m.status === 'failed').length;
    cnt.jel = [s.act.length, false];
    if (un > 0) cnt.ules = [un, true];
    if (s.inn) cnt.belep = [`${s.inn}/${s.gs.length}`, false];
    if (failed) cnt.email = [failed, true];
    const coats = s.gs.filter((g) => g.ck).length;
    if (coats) cnt.ruhatar = [coats, false];
    const openPolls = (e.polls || []).filter((p) => p.status === 'open').length;
    if (openPolls) cnt.szavazas = [openPolls, false];
    if (e.tombola && e.tombola.length) cnt.tombola = [e.tombola.length, false];
    if (e.booth && e.booth.count) cnt.szelfi = [e.booth.count, false];
    if (e.files && e.files.length) cnt.fajl = [e.files.length, false];
  }
  const c = (k) => (cnt[k] ? `<span class="cnt ${cnt[k][1] ? 'hot' : ''}">${cnt[k][0]}</span>` : '');
  // A fő menü (Események, Felhasználók) külön dobozban, ikonokkal, hogy ne keveredjen az esemény füleivel.
  // Telefonon saját sávot kap: eseményen belül csak egy „‹ Események” vissza-gomb és az esemény neve.
  return `<aside class="rail ${e ? 'inev' : 'noev'}">
<div class="railtop"><a class="logo" href="#" data-act="home">${LOGO}Nyitány</a></div>
${S.offline ? '' : `<nav class="railmain" aria-label="Fő menü"><button data-act="home" class="${S.view !== 'users' && !e ? 'on' : ''}" ${e ? 'aria-label="Vissza az eseményekhez"' : ''}>${RICO.back}${RICO.ev}<span>Események</span></button>${isAdmin() ? `<button data-act="users" class="${S.view === 'users' ? 'on' : ''}">${RICO.us}<span>Felhasználók</span></button>` : ''}${e ? `<span class="railcur" title="${h(e.name)}">${h(e.name)}</span>` : ''}</nav>`}
<div class="railmid">
${e ? `<div class="railev" title="${h(e.name)}"><small>${h(whenTxt(daysTo(e.date)))}</small><b>${h(e.name)}</b></div>
<nav class="railnav tabs" aria-label="Esemény menü">${T.map((t) => `<button data-act="tab" data-id="${t[0]}" class="${S.tab === t[0] ? 'on' : ''}">${t[1]}${c(t[0])}</button>`).join('')}</nav>` : ''}
</div>
<div class="railbot">${themeBtn()}<div class="me" title="${h(S.me.email)}"><span class="av">${h(ini(S.me.name))}</span><span class="mename">${h(S.me.name)}<small>${isAdmin() ? 'Adminisztrátor' : 'Segéd'}</small></span></div><div class="railacts"><button class="ghost sm" data-act="pw">Jelszó</button><button class="ghost sm" data-act="logout">Kilépés</button></div>${verV()}</div>
</aside>`;
}
const RICO = {
  ev: '<svg class="ri" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2zM5 9v10h14V9z"/></svg>',
  us: '<svg class="ri" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm-7 9v-1.5C2 15.5 5.6 14 9 14s7 1.5 7 4.5V20zm15.5-9a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM18 20v-1.5c0-1.6-.6-2.9-1.6-3.9 2.6.4 5.6 1.6 5.6 3.9V20z"/></svg>',
  back: '<svg class="ri bk" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z"/></svg>',
};
/** Verziócímke; ha közben új verzió került ki, frissítés gombbá válik. */
function verV() {
  if (VER.fresh) return `<button class="ver new" data-act="appreload" title="Most: ${h(VER.label)}, új: ${h(VER.fresh)}">Új verzió: frissítés</button>`;
  return VER.label ? `<span class="ver" title="Nyitány verzió">${h(VER.label)}</span>` : '';
}
function loginV() {
  return `<div class="login"><section class="lside"><span class="logo">${LOGO}Nyitány</span>
<div><h1>A bál, egy helyen.</h1><p style="margin-top:18px">Jelentkezők, befizetések, ülésrend és beléptetés: egy felület a szervezőknek, a pénztárnak és a bejáratnak.</p></div>
<ol><li><b>01</b>Jelentkezés és befizetés</li><li><b>02</b>Ülésrend egy gombbal</li><li><b>03</b>QR-kódos beléptetés, net nélkül is</li></ol></section>
<div class="lcard"><h2>Belépés</h2><p class="sub" style="margin-top:6px">A fiókodat az esemény adminisztrátora hozza létre.</p>
<form id="lf"><label><span>E-mail cím</span><input id="le" type="email" autocomplete="username" required></label><label><span>Jelszó</span><input id="lp" type="password" autocomplete="current-password" required></label><button class="btn" type="submit">Belépés</button><p class="err" id="lerr" hidden></p></form>
<div class="lfoot">${themeBtn()}${verV()}</div></div></div>`;
}
const roleTxt = (e) => (e.lvl === 'admin' ? 'Adminisztrátor' : `Segéd: ${permTxt(e.perms || [])}`);
function eventsV() {
  const L = S.list.map((e) => ({ e, d: daysTo(e.date), pct: e.total ? Math.round(e.paid / e.total * 100) : 0 }));
  const up = L.filter((x) => x.d >= 0).sort((a, b) => a.d - b.d), past = L.filter((x) => x.d < 0).sort((a, b) => b.d - a.d);
  const f = up[0];
  const row = ({ e, d, pct }) => {
    const dt = new Date(e.date + 'T12:00:00'), gp = e.cap ? Math.min(100, e.guests / e.cap * 100) : 0;
    return `<article class="evc ${d < 0 ? 'past' : ''}" data-act="openev" data-id="${e.id}"><div class="stub"><b>${dt.getDate()}</b><span>${dt.toLocaleDateString('hu-HU', { month: 'short' })} ${dt.getFullYear()}</span></div>
<div class="evb"><h2>${h(e.name)}</h2><p class="sub">${h(e.venue)}${e.time ? ', ' + h(e.time) : ''}</p><span class="when ${d >= 0 && d <= 7 ? 'hot' : ''}">${h(whenTxt(d))} · ${roleTxt(e)}${e.anon ? ' · anonimizálva' : ''}</span></div>
<div class="evm"><span><b>${e.guests}</b> / ${e.cap} vendég</span><div class="minibar"><i style="width:${gp}%"></i></div></div>
<div class="evm evpay"><span><b>${pct}%</b> befizetve</span><div class="minibar"><i style="width:${pct}%"></i></div></div>
<div class="acts"><button class="ghost sm" data-act="openev" data-id="${e.id}">Megnyitás</button>${isAdmin() ? `<button class="link" data-act="copyev" data-id="${e.id}">Másolás</button>` : ''}</div></article>`;
  };
  const feat = f ? `<article class="evc feat" data-act="openev" data-id="${f.e.id}"><div class="big ${f.d <= 7 ? 'red' : ''}">${f.d === 0 ? 'Ma' : f.d}</div>
<div class="ft"><small>Következő esemény · ${h(whenTxt(f.d))}</small><h2>${h(f.e.name)}</h2><p class="sub">${wdd(f.e.date)}${f.e.time ? ', ' + h(f.e.time) : ''} · ${h(f.e.venue)}</p>
<div class="acts" style="margin-top:10px"><button class="btn" data-act="openev" data-id="${f.e.id}">Megnyitás</button>${isAdmin() ? `<button class="ghost" data-act="copyev" data-id="${f.e.id}">Másolás új eseménynek</button>` : ''}</div></div>
<div class="fs"><div><span>Vendég</span><b>${f.e.guests}<small class="sub"> / ${f.e.cap}</small></b></div><div><span>Befizetve</span><b>${f.pct}%</b></div>${can(f.e, 'attekintes', 'jel', 'fiz') ? `<div><span>Hátralék</span><b>${ft(Math.max(0, f.e.total - f.e.paid))}</b></div>` : ''}</div></article>` : '';
  const rest = up.slice(1);
  return `<section class="wrap pad"><div class="evrow"><div><h1>Események</h1><p class="sub">${isAdmin() ? 'Minden esemény, amit a csapat szervez.' : 'Az események, amelyekhez hozzá vagy rendelve.'}</p></div>${isAdmin() ? `<button class="btn" data-act="newev">+ Új esemény</button>` : ''}</div>
${S.list.length ? `${feat}${rest.length ? `<p class="evsl">Később</p><div class="evs">${rest.map(row).join('')}</div>` : ''}${past.length ? `<p class="evsl">Lezajlott</p><div class="evs">${past.map(row).join('')}</div>` : ''}`
    : `<div class="empty">${isAdmin() ? 'Még nincs esemény. Hozd létre az elsőt az Új esemény gombbal: a jegytípusokat, az űrlapot és az asztalokat mintával töltjük ki.' : 'Még nem rendeltek hozzá egy eseményhez sem. Szólj az adminisztrátornak.'}</div>`}</section>`;
}
// A Jelentkezések lap a befizetést rögzítőnek is kell; a Beállítások csak az adminé.
// A fájltárat mindenki látja, aki az eseményhez hozzá van rendelve.
// A Beállításokban kikapcsolt funkciók (e.off) lapja senkinek nem jelenik meg.
const FEATS = [['ruhatar', 'Ruhatár', 'kabátok fogasszámmal, a belépő QR-kódjával'], ['kivetito', 'Kivetítő', 'üdvözlő tévé, érkezők, szavazás állása'], ['szavazas', 'Szavazás', 'e-mailes szavazás a vendégeknek'], ['tombola', 'Tombola', 'a felajánlott tárgyak listája: mi az és ki hozta'], ['szelfi', 'Szelfi-automata', 'fotózás a helyszínen; a vendég QR-kóddal viszi el a képét'], ['fajl', 'Fájltár', 'közös fájlok a szervezőknek'], ['szek', 'Székre ültetés', 'az asztalon belül konkrét szék minden vendégnek; a beléptetésnél és a kivetítőn is látszik']];
const featOn = (e, k) => !(e.off || []).includes(k);
/** Székre ültetés bekapcsolva? Kikapcsolva a székek sehol nem látszanak, az ülésrend csak asztalokkal megy. */
const seatsOn = (e) => featOn(e, 'szek');
const tabsFor = (e) => (S.offline ? TABS.filter((t) => t[0] === 'belep') : TABS.filter(([k]) => featOn(e, k) && (k === 'beall' ? e.lvl === 'admin' : k === 'jel' ? can(e, 'jel', 'fiz') : k === 'fajl' ? true : can(e, k))));
/** A kamerás beolvasás lapjai. */
const scanTab = () => S.tab === 'belep' || S.tab === 'ruhatar';
function eventV() {
  const e = ev(), T = tabsFor(e);
  if (!T.length) return `<section class="wrap pad"><div class="empty">Ehhez az eseményhez jelenleg nincs hozzáférésed. Szólj az adminisztrátornak.</div></section>`;
  if (!T.some((t) => t[0] === S.tab)) S.tab = T[0][0];
  const V = { attekintes: overV, jel: regsV, ules: seatV, belep: checkV, ruhatar: cloakV, kivetito: screenV, szavazas: pollV, tombola: tombolaV, szelfi: boothV, fajl: filesV, email: mailV, naplo: logV, beall: setV };
  const lab = (TABS.find((t) => t[0] === S.tab) || ['', ''])[1];
  const smtpNote = e.smtp || (S.tab !== 'email' && S.tab !== 'jel') ? '' : '<p class="notice">Az e-mail küldés nincs beállítva a szerveren (SMTP), ezért a levelek nem mennek ki a vendégeknek. A beállítást a README írja le.</p>';
  return `<header class="ctx"><div class="ctxt"><h1>${h(e.name)}</h1><p class="sub"><b>${lab}</b> · ${dd(e.date)}${e.time ? ', ' + h(e.time) : ''} · ${h(e.venue)}</p></div>
<div class="acts">${can(e, 'jel') && !S.offline ? `<a class="ghost sm" href="/j/${h(e.slug)}" target="_blank" rel="noopener">Jelentkezési oldal</a><button class="ghost sm" data-act="export">Excel export</button>` : ''}</div></header>
<section class="wrap pad">${smtpNote}${V[S.tab](e)}</section>`;
}

/** Ami most tennivaló az eseménnyel, fontossági sorrendben. hi: sürgős (piros jel). */
function todos(e) {
  const s = stats(e), d = daysTo(e.date), ce = can(e, 'jel'), ad = lvl(e) === 'admin', T = [];
  const tabs = tabsFor(e).map((t) => t[0]);
  // csak olyan gomb kerül ki, amit az illető használni is tud
  const B = (act, id, label, primary) => ((act === 'tab' && !tabs.includes(id.split('.')[0])) || (act === 'gofilter' && !tabs.includes('jel')) || (act === 'export' && !ce) || (act === 'autoseat' && !can(e, 'ules')) ? '' : `<button class="${primary ? 'btn' : 'ghost'} sm" data-act="${act}" data-id="${id}">${label}</button>`);
  const owe = s.act.filter((r) => total(e, r) - paid(r) > 0);
  const un = s.gs.length - s.seated, free = s.seats - s.seated;
  const withMail = s.gs.filter((g) => g.a.email).length;
  const free0 = e.cap - s.gs.length;
  const failed = e.sent.filter((m) => m.status === 'failed').length;
  const soldOut = e.tts.filter((t) => t.quota != null && ttLeft(e, t.id) === 0);
  if (d === 0) T.push({ hi: 1, t: 'Ma van a bál', p: 'A beléptetők telefonon nyissák meg a Beléptetés lapot: a vendéglista lekerül a készülékre, és net nélkül is működik.', a: B('tab', 'belep', 'Beléptetés', true) });
  if (!e.smtp) T.push({ hi: 1, t: 'Az e-mail küldés nincs beállítva', p: 'Amíg nincs SMTP, a visszaigazolások és a QR-kódos belépők nem jutnak el a vendégekhez. A beállítást a README írja le.' });
  if (!s.act.length && d >= 0) T.push({ hi: 1, t: 'Még nincs jelentkező', p: e.open ? 'Oszd meg a jelentkezési linket, vagy rögzíts jelentkezést kézzel.' : 'A nyilvános jelentkezés zárva van. Nyisd meg a Beállításokban, vagy rögzíts jelentkezést kézzel.', a: (e.open ? B('copylink', '', 'Link másolása', true) : ad ? B('tab', 'beall.jel', 'Beállítások', true) : '') + (ce && !e.anon ? B('newreg', '', 'Új jelentkezés') : '') });
  if (owe.length) T.push({ hi: d <= 14 ? 1 : 0, t: `${ft(s.out)} hátralék ${owe.length} jelentkezésnél`, p: d >= 0 ? 'Nyisd meg a hátralékosok listáját; a Befizette gombbal egy kattintás a rögzítés.' : 'A bál lezajlott, de ezek a befizetések még nincsenek lezárva.', a: B('gofilter', 'hatralek', 'Hátralékosok', true) });
  const W = waiting(e), wFit = W.filter((w) => waitFits(e, w));
  if (W.length && d >= 0) T.push({ hi: wFit.length ? 1 : 0, t: `${W.reduce((n, w) => n + w.ppl, 0)} fő vár a várólistán`, p: wFit.length ? `Most ${Math.max(0, free0)} szabad hely van: ${wFit.length} várólistás foglalás azonnal felvehető.` : 'Jelenleg nincs elég szabad hely a felvételükhöz. Lemondás vagy keretbővítés után itt jelezzük.', a: B('gofilter', 'varolista', 'Várólista', !!wFit.length) });
  if (failed) T.push({ hi: 1, t: `${failed} levél nem ment ki`, p: 'A hibaüzenetet az E-mail lap Elküldött levelek listája mutatja.', a: B('tab', 'email', 'Megnézem') });
  if (s.gs.length && !e.tables.length && d >= 0) T.push({ hi: d <= 7 ? 1 : 0, t: 'Még nincs asztal az ülésrendben', p: 'Vedd fel az asztalokat, aztán egy gombbal leültetheted a vendégeket.', a: B('tab', 'ules', 'Ülésrend', true) });
  else if (un > 0 && d >= 0) T.push({ hi: d <= 7 ? 1 : 0, t: `${un} vendégnek még nincs helye`, p: free < un ? `Csak ${Math.max(0, free)} szabad hely van az asztaloknál: vegyél fel új asztalt, vagy növeld a férőhelyet.` : 'Az automatikus ültetés a foglalásokat lehetőleg egy asztalnál tartja; a már leültetetteket nem mozgatja.', a: (free > 0 ? B('autoseat', '', 'Automatikus ültetés', true) : '') + B('tab', 'ules', 'Ülésrend') });
  if (withMail && d >= 0 && d <= 21 && !e.sent.some((m) => m.tpl === 'pre')) T.push({ hi: d <= 7 ? 1 : 0, t: 'A bál előtti levél még nem ment ki', p: `${withMail} vendég kapná meg a saját nevével, asztalával és QR-kódos belépőjével.${un > 0 ? ' Érdemes előbb mindenkit leültetni.' : ''}`, a: B('tab', 'email', 'Levél előkészítése') });
  if (s.gs.length >= e.cap && d >= 0) T.push({ hi: 0, t: 'Betelt a létszámkeret', p: `${s.gs.length} vendég, ${e.cap} fős keret. A jelentkezési oldal már nem fogad új jelentkezést.`, a: ad ? B('tab', 'beall.alap', 'Keret módosítása') : '' });
  if (soldOut.length && d >= 0) T.push({ hi: 0, t: `Elfogyott: ${soldOut.map((t) => t.name).join(', ')}`, p: 'Ebből a jegytípusból már nem lehet jelentkezni. A keretet a Beállításokban bővítheted.', a: ad ? B('tab', 'beall.jegy', 'Beállítások') : '' });
  if (d < 0 && !e.anon) T.push({ hi: 0, t: 'A bál lezajlott', p: `A személyes adatok a bál után ${e.gdpr.days} nappal maguktól anonimizálódnak. Előtte érdemes Excelbe menteni, amire szükséged lesz.`, a: B('export', '', 'Excel export') });
  return T.map((x, i) => ({ ...x, i })).sort((a, b) => b.hi - a.hi || a.i - b.i);
}
function overV(e) {
  const s = stats(e), pct = s.tot ? Math.round(s.pd / s.tot * 100) : 0, d = daysTo(e.date), ce = can(e, 'jel');
  const owe = s.act.filter((r) => total(e, r) - paid(r) > 0).length;
  const tcount = e.tts.map((t) => { const g = s.gs.filter((x) => x.t === t.id); return { n: t.name, c: g.length, v: g.length * t.price, q: t.quota }; });
  if (supShown(e)) { const c = s.act.reduce((a, r) => a + (r.sup || 0), 0); tcount.push({ n: `${e.support.name} (nem számít a létszámba)`, c, v: c * e.support.price, q: null }); }
  const mx = Math.max(1, ...tcount.map((x) => x.c)), sc = {};
  s.act.forEach((r) => { const k = st(e, r); sc[k] = (sc[k] || 0) + 1; });
  sc.lemondva = e.regs.filter((r) => r.cancelled).length;
  const sel = e.fields.filter((f) => f.type === 'select');
  const T = todos(e);
  const P = (a, b) => (b ? Math.min(100, a / b * 100) : 0);
  const kpi = (act, id, label, val, sub, meter) => `<button class="kpi" data-act="${act}" data-id="${id}"><span>${label}</span><b>${val}</b><small>${sub}</small>${meter == null ? '' : `<div class="meter"><i style="width:${meter}%"></i></div>`}</button>`;
  return `<div class="hero"><div class="big ${d >= 0 && d <= 7 ? 'red' : ''}">${d === 0 ? 'Ma' : Math.abs(d)}</div>
<div class="herot"><h3 style="margin:0">${d > 0 ? 'nap a bálig' : d === 0 ? 'van a bál' : 'napja volt a bál'}</h3>
<h2>${s.tot ? `${pct}% befizetve, ${s.out ? `${ft(s.out)} van még hátra` : 'nincs hátralék'}` : 'Még nincs jelentkező'}</h2>
<p class="sub">${wdd(e.date)}${e.time ? ', ' + h(e.time) : ''} · ${h(e.venue)}</p>
${ce && !S.offline ? `<div class="share"><span class="badge ${e.open ? 'b-fizetve' : 'b-lemondva'}" style="text-decoration:none">${e.open ? 'A jelentkezés nyitva' : 'A jelentkezés zárva'}</span>${e.open ? '<button class="link" data-act="copylink">Link másolása</button>' : ''}</div>` : ''}</div></div>
<div class="kpis" style="margin-top:36px">
${kpi('tab', 'jel', 'Vendégek', `${s.gs.length}<em>/ ${e.cap}</em>`, `${s.act.length} jelentkezés`, P(s.gs.length, e.cap))}
${kpi('gofilter', 'mind', 'Befizetve', ft(s.pd), `a ${ft(s.tot)} fizetendőből`, P(s.pd, s.tot))}
${kpi('gofilter', 'hatralek', 'Hátralék', ft(s.out), owe ? `${owe} jelentkezésnél` : 'mindenki fizetett', null)}
${kpi('tab', 'ules', 'Leültetve', `${s.seated}<em>/ ${s.gs.length}</em>`, `${s.seats} hely, ${e.tables.length} asztal`, P(s.seated, s.gs.length))}
${kpi('tab', 'belep', 'Beléptetve', `${s.inn}<em>/ ${s.gs.length}</em>`, s.inn ? 'a bejáratnál' : 'a bál napján indul', P(s.inn, s.gs.length))}</div>
<section class="blk" style="margin-top:44px"><div class="blkh"><h3>Teendők</h3><span class="sub">${T.length ? `${T.filter((x) => x.hi).length || 'nincs'} sürgős, ${T.length} összesen` : ''}</span></div>
<ul class="todo">${T.length ? T.map((x) => `<li class="${x.hi ? 'hi' : ''}"><i class="mk"></i><div><b>${h(x.t)}</b><p>${h(x.p)}</p></div>${x.a ? `<div class="acts">${x.a}</div>` : ''}</li>`).join('')
    : '<li class="ok"><i class="mk"></i><div><b>Minden rendben</b><p>Nincs nyitott teendő. Ha jelentkezés, befizetés vagy hiba érkezik, itt jelezzük.</p></div></li>'}</ul></section>
<div class="g2"><div class="panel"><h3>Jelentkezések állapota</h3>
<div class="stl">${['fizetve', 'reszben', 'foglalt', 'lemondva'].map((k) => `<button data-act="gofilter" data-id="${k}"><span class="badge b-${k}" style="text-decoration:none">${STL[k]}</span><b>${sc[k] || 0}</b></button>`).join('')}</div>
<h3>Jegytípusok</h3><div class="rows">${tcount.map((x) => `<div class="row"><span>${h(x.n)}</span><span class="tr"><i style="width:${x.c / mx * 100}%"></i></span><span class="v"><b>${x.c}${x.q != null ? ` / ${x.q}` : ''} db</b> · ${ft(x.v)}</span></div>`).join('') || '<p class="sub">Még nincs jegytípus.</p>'}</div></div>
<div class="panel">${sel.map((f, i) => {
    const c = {};
    s.act.forEach((r) => { const v = r.guests[0]?.a[f.id] || 'Nincs megadva'; c[v] = (c[v] || 0) + 1; });
    const m = Math.max(1, ...Object.values(c));
    return `<h3 ${i ? '' : 'style="margin-top:0"'}>${h(f.label)}</h3><div class="rows">${Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="row"><span>${h(k)}</span><span class="tr"><i style="width:${v / m * 100}%"></i></span><span class="v"><b>${v}</b> foglalás</span></div>`).join('') || '<p class="sub">Még nincs adat.</p>'}</div>`;
  }).join('')}
<div class="sech" style="margin-top:${sel.length ? 28 : 0}px;margin-bottom:4px"><h3 style="margin:0">Legutóbb történt</h3>${e.log.length > 5 ? '<button class="link" data-act="tab" data-id="naplo">Teljes napló</button>' : ''}</div><div class="feed">${e.log.slice(0, 5).map((l) => `<p>${h(l.x)}<small>${tm(l.t)}, ${h(l.u)}</small></p>`).join('') || '<p class="sub">Még nincs bejegyzés.</p>'}</div></div></div>`;
}

function regRows(e) {
  const q = plain(S.q.trim());
  let R = e.regs.slice().sort((a, b) => b.t - a.t);
  if (S.rf !== 'mind') R = R.filter((r) => rfMatch(e, r, S.rf));
  if (q) R = R.filter((r) => plain(r.code + ' ' + r.guests.map((g) => g.n + ' ' + (g.a.email || '')).join(' ')).includes(q));
  const ce = can(e, 'jel', 'email'), cp = can(e, 'fiz');
  return R.map((r) => {
    const s = st(e, r), tot = total(e, r), pd = paid(r);
    return `<tr data-act="openreg" data-id="${r.id}" class="${S.pick.has(r.id) ? 'picked' : ''}">${ce && !e.anon ? `<td class="pickcell" data-act="pick" data-id="${r.id}"><input type="checkbox" aria-label="${h(r.guests[0]?.n || r.code)} kijelölése" ${S.pick.has(r.id) ? 'checked' : ''}></td>` : ''}<td class="mono">${h(r.code)}</td><td class="cardh"><b>${h(r.guests[0]?.n)}</b><br><small>${h(r.guests[0]?.a.email || '')}</small></td><td class="n">${r.guests.length}</td><td class="n">${ft(tot)}</td><td class="n">${ft(pd)}</td><td class="n">${s === 'lemondva' ? '' : ft(Math.max(0, tot - pd))}</td><td>${badge(s)}</td><td>${cp && s !== 'fizetve' && s !== 'lemondva' ? `<button class="ghost sm" data-act="pay" data-id="${r.id}">Befizette</button>` : ''}</td></tr>`;
  }).join('') || `<tr><td colspan="9"><div class="empty">Nincs a szűrésnek megfelelő jelentkezés.</div></td></tr>`;
}
/** A szűrésnek megfelelő jelentkezések azonosítói, a képernyőn látható sorrendben. */
function visibleRegIds(e) {
  const q = plain(S.q.trim());
  let R = e.regs.slice();
  if (S.rf !== 'mind') R = R.filter((r) => rfMatch(e, r, S.rf));
  if (q) R = R.filter((r) => plain(r.code + ' ' + r.guests.map((g) => g.n + ' ' + (g.a.email || '')).join(' ')).includes(q));
  return R.map((r) => r.id);
}
function bulkBar(e) {
  if (!can(e, 'jel', 'email') || e.anon) return '';
  const ids = [...S.pick], n = ids.length;
  const vis = visibleRegIds(e);
  if (!n) return `<p class="sub bulkhint">Jelölj ki sorokat a bal oldali négyzettel, és egyszerre is kezelheted őket.${vis.length ? ` <button class="link" data-act="bulk-all">Mind kijelölése (${vis.length})</button>` : ''}</p>`;
  const picked = ids.map((i) => findR(e, i)).filter(Boolean);
  const guests = picked.reduce((s, r) => s + r.guests.length, 0);
  const canCancel = picked.some((r) => !r.cancelled), canRestore = picked.some((r) => r.cancelled);
  const withMail = picked.filter((r) => !r.cancelled && r.guests.some((g) => g.a.email)).length;
  return `<div class="bulk"><b>${n} jelentkezés</b> <span class="sub">(${guests} fő)</span>
<div class="acts">${vis.length && !vis.every((i) => S.pick.has(i)) ? `<button class="link" data-act="bulk-all">Mind (${vis.length})</button>` : ''}${canCancel && can(e, 'jel') ? '<button class="ghost sm" data-act="bulk-cancel">Lemondás</button>' : ''}${canRestore && can(e, 'jel') ? '<button class="ghost sm" data-act="bulk-restore">Visszaállítás</button>' : ''}${can(e, 'email') ? `<button class="ghost sm" data-act="bulk-mail" ${withMail ? '' : 'disabled'}>Bál előtti levél (${withMail})</button>` : ''}<button class="link" data-act="bulk-none">Kijelölés törlése</button></div></div>`;
}
const waiting = (e) => (e.wait || []).filter((w) => w.st === 'var');
/** Belefér-e most a várólistás foglalás (szabad hely és jegytípus-keretek). */
function waitFits(e, w) {
  if (w.ppl > e.cap - stats(e).gs.length) return false;
  return Object.entries(w.c).every(([id, n]) => { const lf = ttLeft(e, id); return lf == null || n <= lf; });
}
const waitTickets = (e, w) => Object.entries(w.c).map(([id, n]) => `${n} db ${tt(e, id)?.name || 'törölt jegytípus'}`).join(', ');
function waitV(e) {
  const W = waiting(e), done = (e.wait || []).filter((w) => w.st === 'felveve').slice().reverse(), free = Math.max(0, e.cap - stats(e).gs.length);
  return `<p class="sub" style="margin:0 0 12px">${e.waitOn ? 'Ha betelt az esemény vagy egy jegytípus, a jelentkezési oldalon a vendégek feliratkozhatnak a várólistára.' : 'A várólista ki van kapcsolva (Beállítások).'} Most <b>${free}</b> szabad hely van. A Felvétel gombbal rendes jelentkezés lesz belőle, és a foglaló megkapja a visszaigazolást a QR-kódos belépőkkel.</p>
${W.length ? `<div class="scroll"><table class="stack"><thead><tr><th class="n">#</th><th>Foglaló</th><th class="n">Fő</th><th>Jegyek</th><th>Feliratkozott</th><th></th></tr></thead><tbody>${W.map((w, i) => { const fit = waitFits(e, w); return `<tr><td class="n">${i + 1}.</td><td class="cardh"><b>${h(w.n)}</b><br><small>${h(w.email)}${w.a.tel ? ' · ' + h(w.a.tel) : ''}</small></td><td class="n">${w.ppl}</td><td>${h(waitTickets(e, w))}</td><td class="nw">${tm(w.t)}</td><td class="nw">${can(e, 'jel') && !e.anon ? `<button class="${fit ? 'btn' : 'ghost'} sm" data-act="wpromote" data-id="${w.id}" title="${fit ? 'Felvétel jelentkezőnek' : 'Most nincs elég hely vagy jegy'}" ${fit ? '' : 'disabled'}>Felvétel</button> <button class="link" data-act="wdel" data-id="${w.id}">Törlés</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`
    : '<div class="empty">Senki nincs a várólistán.</div>'}
${W.some((w) => !waitFits(e, w)) ? '<p class="sub" style="margin-top:8px">Akinél a Felvétel szürke, annak most nincs elég hely vagy jegy: növeld a létszámkeretet vagy a jegytípus keretét a Beállításokban, vagy várj egy lemondásra.</p>' : ''}
${done.length ? `<h3 style="margin-top:28px">Felvéve a várólistáról</h3><div class="feed">${done.map((w) => `<p>${h(w.n)} (${w.ppl} fő)<small>${tm(w.doneT)}, ${h(w.by || '')}</small></p>`).join('')}</div>` : ''}`;
}
function regsV(e) {
  const cnt = (k) => (k === 'varolista' ? waiting(e).length : e.regs.filter((r) => rfMatch(e, r, k)).length);
  return `<div class="tool"><input id="q" type="search" placeholder="Keresés névre, kódra vagy e-mailre" value="${h(S.q)}" aria-label="Keresés">${can(e, 'jel') && !e.anon ? `<button class="btn" data-act="newreg">+ Új jelentkezés</button>` : ''}</div>
<div class="chips" style="margin-bottom:14px">${['mind', 'hatralek', 'foglalt', 'reszben', 'fizetve', 'lemondva', ...(e.waitOn || waiting(e).length ? ['varolista'] : [])].map((k) => `<button class="chip ${S.rf === k ? 'on' : ''}" data-act="rf" data-id="${k}">${k === 'mind' ? 'Mind' : k === 'varolista' ? 'Várólista' : STL[k]} <b>${cnt(k)}</b></button>`).join('')}</div>
${S.rf === 'varolista' ? waitV(e) : `${bulkBar(e)}<div class="scroll"><table class="stack rt"><thead><tr>${can(e, 'jel', 'email') && !e.anon ? `<th class="pickcell"><input type="checkbox" id="pickall" aria-label="Összes kijelölése" ${(() => { const v = visibleRegIds(e); return v.length && v.every((i) => S.pick.has(i)) ? 'checked' : ''; })()}></th>` : ''}<th>Kód</th><th>Foglaló</th><th class="n">Fő</th><th class="n">Fizetendő</th><th class="n">Befizetve</th><th class="n">Hátralék</th><th>Állapot</th><th></th></tr></thead><tbody id="rtb">${regRows(e)}</tbody></table></div>`}`;
}
function regV() {
  const e = ev(), r = findR(e, S.rid);
  if (!r) return '<p>Ez a jelentkezés már nem létezik.</p><div class="mf"><button class="ghost" data-act="x">Bezárás</button></div>';
  const ce = can(e, 'jel'), cp = can(e, 'fiz'), s = st(e, r), tot = total(e, r), pd = paid(r), b = r.guests[0];
  // A kérdésekre a foglaló válaszol; kísérőnél csak régebbi, vendégenként kitöltött jelentkezésben lehet válasz.
  const F = e.fields.filter((f) => f.id !== 'email' && r.guests.some((g, i) => i && g.a[f.id]));
  const ba = e.fields.filter((f) => !['email', 'tel'].includes(f.id) && b.a[f.id]).map((f) => `${h(f.label)}: <b>${f.type === 'checkbox' ? 'Igen' : h(b.a[f.id])}</b>`);
  return `<div class="mhd"><div><h2>${h(b.n)}</h2><p class="sub"><span class="mono">${h(r.code)}</span>, jelentkezett: ${tm(r.t)}${r.source === 'public' ? ', a jelentkezési oldalon' : ''}</p></div>${badge(s)}</div>
<p style="margin-top:10px;font-size:15px">${h(b.a.email || 'Nincs e-mail cím')}${b.a.tel ? '<br>' + h(b.a.tel) : ''}${ba.length ? '<br>' + ba.join(', ') : ''}<br><small>${r.consent ? 'Adatkezelési hozzájárulás megadva' : 'Nincs rögzített adatkezelési hozzájárulás'}</small></p>
<h3>Vendégek (${r.guests.length})</h3><div class="scroll"><table class="stack"><thead><tr><th>Név</th><th>Jegy</th><th class="n">Ár</th><th>Asztal</th><th>Kód</th>${F.map((f) => `<th>${h(f.label)}</th>`).join('')}</tr></thead><tbody>${r.guests.map((g) => `<tr><td><b>${h(g.n)}</b>${g.in ? ' <span class="in-ok">bent</span>' : ''}</td><td>${h(tt(e, g.t)?.name || '')}</td><td class="n">${ft(tt(e, g.t)?.price)}</td><td>${h(placeOf(e, g))}</td><td class="mono">${h(g.code)}</td>${F.map((f) => `<td>${f.type === 'checkbox' ? (g.a[f.id] ? 'Igen' : '') : h(g.a[f.id] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
${r.sup ? `<p style="margin-top:10px">${h(e.support.name)}: <b>${r.sup} db</b>, ${ft(supTotal(e, r))} <small class="sub">(nem jár vele hely és belépő)</small></p>` : ''}
<h3>Befizetések</h3><div class="paybar"><i style="width:${tot ? Math.min(100, pd / tot * 100) : 0}%"></i></div><p class="legend"><span>Befizetve: <b>${ft(pd)}</b></span><span>Fizetendő: <b>${ft(tot)}</b></span></p>
${r.payments.length ? `<div class="scroll"><table class="stack" style="margin-top:8px"><thead><tr><th>Dátum</th><th>Mód</th><th>Rögzítette</th><th class="n">Összeg</th><th></th></tr></thead><tbody>${r.payments.map((p) => `<tr><td>${tm(p.t)}</td><td>${h(p.method)}</td><td>${h(p.by)}</td><td class="n"><b>${ft(p.amount)}</b></td><td>${cp ? `<button class="link" data-act="paydel" data-id="${p.id}">Törlés</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">Még nem érkezett befizetés.</p>'}
<div class="mf">${(ce || cp) && !e.anon ? `${ce ? `${r.cancelled ? `<button class="ghost l" data-act="restore">Visszaállítás</button>` : `<button class="danger l" data-act="cancelreg">Lemondás</button>`}<button class="ghost" data-act="resend">Visszaigazolás újraküldése</button><button class="ghost" data-act="editreg">Szerkesztés</button>` : '<button class="ghost" data-act="x">Bezárás</button>'}${cp && s !== 'fizetve' && !r.cancelled ? `<button class="btn" data-act="pay" data-id="${r.id}">Befizetés rögzítése</button>` : ''}` : `<button class="ghost" data-act="x">Bezárás</button>`}</div>`;
}
function payV() {
  const e = ev(), r = findR(e, S.pr), rem = Math.max(0, total(e, r) - paid(r));
  return `<h2>Befizetés rögzítése</h2><p class="sub">${h(r.guests[0].n)}, ${h(r.code)}. Hátralék: <b class="nw">${ft(rem)}</b></p>
<div class="fg" style="margin-top:16px"><label><span>Összeg (Ft)</span><input id="pamt" type="number" min="1" step="100" inputmode="numeric" value="${rem}"></label><label><span>Fizetés módja</span><select id="pmet">${METH.map((m) => `<option>${m}</option>`).join('')}</select></label></div>
<label class="ck" style="margin-top:14px"><input type="checkbox" id="pnotify" checked>Küldjünk e-mailt a foglalónak, hogy módosult a foglalás</label>
<div class="mf"><button class="ghost" data-act="${S.fromReg ? 'backreg' : 'x'}">Mégse</button><button class="btn" data-act="paysave">Rögzítés</button></div>`;
}

// --- jelentkezési űrlap (segédeknek)
// Egy név alá kerül az egész társaság: a foglaló adatai egyszer, a jegyek darabszámmal.
// A kísérők a foglaló nevéből kapnak nevet („Kovács Anna +1”), de mindenki saját helyet és QR-kódot kap.
const draftNew = () => ({ rid: null, n: '', a: {}, c: ((t) => (t ? { [t.id]: 1 } : {}))(ev().tts.find((t) => ttLeft(ev(), t.id) !== 0)), old: null, s: 0, payNow: false, method: 'Készpénz', consent: true, err: '' });
function draftEdit(r) {
  const c = {};
  r.guests.forEach((g) => { c[g.t] = (c[g.t] || 0) + 1; });
  return { rid: r.id, n: r.guests[0].n, a: Object.assign({}, r.guests[0].a), c, old: r.guests, s: r.sup || 0, payNow: false, method: 'Készpénz', consent: true, err: '' };
}
const fReq = (f) => f.id === 'email' || f.req;
const dPeople = () => Object.values(S.draft.c).reduce((s, n) => s + n, 0);
const dTotal = () => Object.entries(S.draft.c).reduce((s, [id, n]) => s + (tt(ev(), id)?.price || 0) * n, 0) + S.draft.s * (ev().support?.price || 0);
/** Támogatói jegy léptetője: csak bekapcsolva növelhető, de a meglévő darabszám kikapcsolás után is csökkenthető. */
function supStep(e, n, act) {
  const sp = e.support;
  if (!sp || (!sp.on && !n)) return '';
  return `<fieldset class="gb"><legend>Támogatás</legend><div class="tq"><div class="tqr"><div class="nm"><b>${h(sp.name)}</b><small>${ft(sp.price)} / db${sp.on ? '' : ', már nem választható'}</small></div><div class="stp"><button type="button" class="ghost" ${act}="-1" aria-label="${h(sp.name)}: eggyel kevesebb" ${n ? '' : 'disabled'}>−</button><output>${n}</output><button type="button" class="ghost" ${act}="1" aria-label="${h(sp.name)}: eggyel több" ${sp.on && n < 100 ? '' : 'disabled'}>+</button></div></div></div>
<p class="tqsum">Csak a fizetendő összeget növeli: nem jár vele hely, és nem számít a létszámba.</p></fieldset>`;
}
/** Ennyit lehet legfeljebb választani ebből a jegytípusból (keret, szabad hely, 30 fős korlát). */
function dMax(e, t) {
  const D = S.draft, others = dPeople() - (D.c[t.id] || 0);
  const r = D.rid ? findR(e, D.rid) : null, mine = r && !r.cancelled ? r.guests.length : 0;
  const room = Math.min(30, e.cap - stats(e).gs.length + mine) - others, lf = ttLeft(e, t.id, D.rid);
  return Math.max(D.c[t.id] || 0, Math.min(room, lf == null ? room : lf));
}
function inp(f, v) {
  const d = `data-d="a.${h(f.id)}"`, id = `d0${h(f.id)}`, star = fReq(f) ? ' *' : '', lab = `<span>${h(f.label)}${star}</span>`;
  if (f.type === 'checkbox') return `<label class="ck"><input type="checkbox" id="${id}" ${d} ${v ? 'checked' : ''}>${h(f.label)}${star}</label>`;
  if (f.type === 'select') return `<label>${lab}<select id="${id}" ${d}><option value="">Válassz</option>${(f.opts || []).map((o) => `<option ${o === v ? 'selected' : ''}>${h(o)}</option>`).join('')}</select></label>`;
  return `<label>${lab}<input id="${id}" ${d} type="${f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : 'text'}" value="${h(v || '')}"></label>`;
}
function formV() {
  const e = ev(), D = S.draft, np = dPeople();
  return `<h2>${D.rid ? 'Jelentkezés szerkesztése' : 'Új jelentkezés'}</h2><p class="sub">Egy név alá kerül az egész társaság: elég megadni, hány főre szól a foglalás. A visszaigazolást és minden belépőt a foglaló kapja.</p>
<fieldset class="gb"><legend>Foglaló</legend><div class="fg"><label><span>Név *</span><input id="d0n" data-d="n" value="${h(D.n)}" autocomplete="off"></label>${e.fields.map((f) => inp(f, D.a[f.id])).join('')}</div></fieldset>
<fieldset class="gb"><legend>Létszám</legend><div class="tq">${e.tts.map((t) => { const n = D.c[t.id] || 0, mx = dMax(e, t), lf = ttLeft(e, t.id, D.rid); return `<div class="tqr"><div class="nm"><b>${h(t.name)}</b><small>${ft(t.price)} / fő${lf == null ? '' : lf > 0 ? `, még ${lf} db` : ', elfogyott'}</small></div><div class="stp"><button class="ghost" data-act="dq" data-id="${t.id}" data-s="-1" aria-label="${h(t.name)}: eggyel kevesebb" ${n ? '' : 'disabled'}>−</button><output id="dq${t.id}">${n}</output><button class="ghost" data-act="dq" data-id="${t.id}" data-s="1" aria-label="${h(t.name)}: eggyel több" ${n < mx ? '' : 'disabled'}>+</button></div></div>`; }).join('')}</div>
<p class="tqsum">${np ? `Összesen <b>${np} fő</b>, a foglalóval együtt.` : 'Legalább egy jegyet válassz.'}</p></fieldset>
${supStep(e, D.s, 'data-act="dsup" data-s')}
${!D.rid ? `<div class="fg" style="margin-top:16px;align-items:end"><label class="ck"><input type="checkbox" id="dpay" data-d="payNow" ${D.payNow ? 'checked' : ''}>A teljes összeget már befizette</label><label><span>Fizetés módja</span><select id="dmet" data-d="method">${METH.map((m) => `<option ${m === D.method ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>
<label class="ck" style="margin-top:14px"><input type="checkbox" id="dcons" data-d="consent" ${D.consent ? 'checked' : ''}>A vendég hozzájárult az adatai kezeléséhez</label>` : ''}
${D.err ? `<p class="err" role="alert">${h(D.err)}</p>` : ''}
<div class="mf"><span class="l">Összesen: <span class="tot" id="dtot">${ft(dTotal())}</span></span><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="dg-save">${D.rid ? 'Mentés' : 'Jelentkezés rögzítése'}</button></div>`;
}
/**
 * A vendéglista a mentéshez. Szerkesztéskor a meglévő vendégek (asztal, beléptetés, kézzel adott név)
 * a helyükön maradnak, amíg a jegytípusukból még kell; az újak a végére kerülnek.
 */
function draftGuests(e, D) {
  const need = Object.assign({}, D.c), slots = [];
  for (const g of D.old || []) if (need[g.t] > 0) { slots.push({ t: g.t, g }); need[g.t]--; }
  for (const t of e.tts) for (let k = 0; k < (need[t.id] || 0); k++) slots.push({ t: t.id, g: null });
  const auto = (n) => D.old && n.startsWith(D.old[0].n + ' +') && /\+\d+$/.test(n);
  return slots.map((x, i) => (i ? { name: x.g && !auto(x.g.n) ? x.g.n : '', ticketTypeId: x.t, answers: x.g && x.g !== D.old[0] ? x.g.a : {} } : { name: D.n, ticketTypeId: x.t, answers: D.a }));
}
async function saveDraft() {
  const e = ev(), D = S.draft;
  if (!dPeople()) { D.err = 'Legalább egy jegyet válassz.'; return reModal(); }
  if (!D.n.trim()) { D.err = 'Add meg a foglaló nevét.'; return reModal(); }
  const guests = draftGuests(e, D);
  try {
    if (D.rid) {
      await api('PUT', `/api/registrations/${D.rid}`, { guests, supportQty: D.s });
      S.rid = D.rid; S.draft = null; await loadEv(); render(); modal(regV, true); toast('Módosítások mentve');
    } else {
      const r = await api('POST', `/api/events/${e.id}/registrations`, { guests, supportQty: D.s, consent: D.consent, payNow: D.payNow, method: D.method });
      closeM(); await loadEv(); render();
      toast(r.email ? `Jelentkezés rögzítve. Visszaigazolás megy ide: ${r.email}` : 'Jelentkezés rögzítve');
    }
  } catch (err) { D.err = err.message; reModal(); }
}

// --- ülésrend
function unseatList(e) {
  const q = plain(S.sq.trim());
  return e.regs.filter((r) => !r.cancelled && r.guests.some((g) => !g.tb)).filter((r) => !q || plain(r.guests.map((g) => g.n).join(' ')).includes(q)).map((r) => {
    const u = r.guests.filter((g) => !g.tb);
    return `<div class="grp"><div class="gh ${S.sel === 'r:' + r.id ? 'on' : ''}" draggable="true" data-drag="r:${r.id}" data-act="sel" data-id="r:${r.id}"><span>${h(r.guests[0].n)} csoport</span><small>${u.length} fő</small></div>${u.map((g) => `<span class="gc ${S.sel === 'g:' + g.id ? 'on' : ''}" draggable="true" data-drag="g:${g.id}" data-act="sel" data-id="g:${g.id}">${h(g.n)}</span>`).join('')}</div>`;
  }).join('') || '<p class="sub">Mindenki helyet kapott.</p>';
}
/** Az asztal székei: kerek asztalnál körben, szögletesnél fent balról jobbra, lent jobbról balra (így a sorszám körbe megy). */
function tbV(e, t) {
  const occ = occupants(e, t.id), n = +t.seats, R = t.shape === 'round', half = Math.ceil(n / 2);
  const sz = n <= 12 ? 22 : n <= 20 ? 18 : 14, gap = sz + 6;
  const rad = Math.max(64, (n * gap) / (2 * Math.PI));
  const W = R ? Math.round(2 * rad + sz + 8) : Math.max(170, half * gap + 36), H = R ? W : 112;
  // aki széket kapott, az a saját székén; akinek (régi adat miatt) nincs, az a maradék székeken
  const by = new Map(), rest = [];
  occ.forEach((g) => (g.sn && g.sn <= n && !by.has(g.sn) ? by.set(g.sn, g) : rest.push(g)));
  for (let i = 1; i <= n && rest.length; i++) if (!by.has(i)) by.set(i, rest.shift());
  const ce = can(e, 'ules'), on1 = seatsOn(e);
  let seats = '';
  for (let i = 0; i < n; i++) {
    let x, y;
    if (R) { const a = -Math.PI / 2 + i / n * 2 * Math.PI; x = W / 2 + rad * Math.cos(a); y = H / 2 + rad * Math.sin(a); }
    else { const top = i < half, k = top ? i : n - 1 - i, m = top ? half : n - half; x = (W - (m - 1) * gap) / 2 + k * gap; y = top ? 13 : H - 13; }
    const g = by.get(i + 1), on = g && S.sel === 'g:' + g.id;
    const xy = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${sz}px;height:${sz}px`;
    // székre ültetés nélkül a székek csak a telítettséget mutatják
    if (!on1) { seats += `<span class="st plain ${g ? 'f' : ''}" style="${xy}"${g ? ` title="${h(g.n)}"` : ''}></span>`; continue; }
    const lbl = sz >= 18 ? (g ? h(mono(g.n)) : i + 1) : '';
    seats += `<span class="st ${g ? 'f' : ''} ${on ? 'on' : ''}" data-seat="${i + 1}" data-act="seatat" data-id="${t.id}:${i + 1}" style="${xy}"${ce && g ? ` draggable="true" data-drag="g:${g.id}"` : ''} title="${i + 1}. szék${g ? ': ' + h(g.n) : ', szabad'}">${lbl}</span>`;
  }
  return `<div class="tb ${S.selTable === t.id ? 'sel' : ''} ${occ.length >= n ? 'full' : ''}" data-id="${t.id}" style="left:${t.x}%;top:${t.y}%;width:${W}px;height:${H}px" role="button" tabindex="0" aria-label="${h(t.name)}, ${occ.length} / ${n} fő">${seats}<div class="core ${R ? 'r' : 'q'}"><b>${h(t.name)}</b><span>${occ.length}/${n}</span></div></div>`;
}
/** Monogram a széken: „Kiss Anna” → „KA”. */
const mono = (n) => String(n).trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
/** Székválasztó egy leültetett vendéghez: a szabad székekre átül, a foglaltra helyet cserél. */
function seatSel(e, t, g) {
  const occ = occupants(e, t.id);
  let o = '';
  for (let i = 1; i <= +t.seats; i++) { const x = occ.find((y) => y.sn === i); o += `<option value="${i}" ${g.sn === i ? 'selected' : ''}>${i}. szék${x && x !== g ? ' (csere: ' + h(x.n) + ')' : ''}</option>`; }
  return `<select class="snsel" data-seatof="${g.id}" data-tb="${t.id}" aria-label="${h(g.n)} széke">${g.sn ? '' : '<option value="">–</option>'}${o}</select>`;
}
/** Az asztal székei sorban (a kiválasztott asztal paneljén): szabad székre koppintva oda ül a kijelölt vendég. */
function seatRows(e, t, ce) {
  const occ = occupants(e, t.id);
  let out = '';
  for (let i = 1; i <= +t.seats; i++) {
    const g = occ.find((y) => y.sn === i);
    out += g ? `<li><span class="sno">${i}.</span><span class="gc ${S.sel === 'g:' + g.id ? 'on' : ''}" draggable="${ce}" data-drag="g:${g.id}" ${ce ? `data-act="sel" data-id="g:${g.id}"` : ''}>${h(g.n)}</span>${ce ? `<button data-act="unseat" data-id="${g.id}" aria-label="${h(g.n)} levétele">×</button>` : ''}</li>`
      : `<li class="free"><span class="sno">${i}.</span>${ce ? `<button class="link" data-act="seatat" data-id="${t.id}:${i}" data-seat="${i}">${S.sel ? 'Ide ültetem' : 'szabad'}</button>` : '<small>szabad</small>'}</li>`;
  }
  // régi adat: asztalnál ül, de szék nélkül
  occ.filter((g) => !g.sn).forEach((g) => { out += `<li><span class="sno">–</span><span>${h(g.n)}</span>${ce ? seatSel(e, t, g) : ''}</li>`; });
  return `<ul class="seatlist">${out}</ul>`;
}
function tcardV(e, t, ce) {
  const occ = occupants(e, t.id), free = t.seats - occ.length, opts = e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).filter((g) => !g.tb);
  return `<div class="tcard" data-id="${t.id}"><header><b>${h(t.name)}</b><small class="nw">${occ.length}/${t.seats} fő</small></header><ul>${occ.map((g) => `<li>${!seatsOn(e) ? '' : ce ? seatSel(e, t, g) : `<span class="sno">${g.sn ? g.sn + '.' : ''}</span>`}<span class="nm">${h(g.n)}</span>${ce ? `<button data-act="unseat" data-id="${g.id}" aria-label="${h(g.n)} levétele">×</button>` : ''}</li>`).join('') || '<li><small>Még üres</small></li>'}</ul>${ce && free > 0 && opts.length ? `<select data-addto="${t.id}" aria-label="Vendég hozzáadása: ${h(t.name)}"><option value="">+ Vendég hozzáadása (${free} hely)</option>${opts.map((g) => `<option value="g:${g.id}">${h(g.n)}</option>`).join('')}</select>` : ''}</div>`;
}
function seatV(e) {
  const s = stats(e), ce = can(e, 'ules'), T = S.selTable && e.tables.find((t) => t.id === S.selTable);
  return `<div class="tool"><div class="chips"><button class="chip ${S.seatMode === 'graf' ? 'on' : ''}" data-act="smode" data-id="graf">Grafikus</button><button class="chip ${S.seatMode === 'lista' ? 'on' : ''}" data-act="smode" data-id="lista">Lista</button></div><span class="sub" style="flex:1"><b>${s.seated}</b> / ${s.gs.length} vendég leültetve, ${s.seats} férőhely</span>${ce ? `<button class="ghost" data-act="addtable">+ Új asztal</button><button class="ghost" data-act="autoseat" ${e.tables.length && s.seated < s.gs.length ? '' : 'disabled'}>Automatikus ültetés</button>` : ''}<button class="ghost" data-act="print">Nyomtatható ülésrend</button><button class="ghost" data-act="exportseat">Ülésrend Excelbe</button></div>
<div class="seat"><aside class="side unseat"><h3>Még nincs helye</h3><input id="sq" type="search" placeholder="Keresés" value="${h(S.sq)}" aria-label="Vendég keresése"><div class="uslist" id="uslist">${unseatList(e)}</div></aside>
<div>${S.seatMode === 'graf' ? `${S.rEdit ? roomToolbar() : `<div class="hintrow"><p class="hint">Húzd az asztalokat a helyükre. ${seatsOn(e) ? 'Vendéget vagy egész csoportot a bal oldali listából húzhatsz egy asztalra vagy egy konkrét székre, vagy koppints rá, majd a székre. Ha egy ülő vendéget másik székre teszel, és az foglalt, a kettő helyet cserél.' : 'Vendéget vagy egész csoportot a bal oldali listából húzhatsz egy asztalra, vagy koppints rá, majd az asztalra.'}</p>${ce ? '<button class="ghost sm" data-act="redit">Terem szerkesztése</button>' : ''}</div>`}<div class="roomwrap"><div class="room ${S.rEdit ? `editing tool-${S.rTool}` : ''}" id="room"><svg id="rsvg" class="rsvg" viewBox="0 0 ${RW} ${RH}" preserveAspectRatio="none" aria-label="A terem alaprajza">${roomInner(e)}</svg>${e.tables.map((t) => tbV(e, t)).join('')}</div></div>${S.rEdit ? roomPanel() : ''}
${T && !S.rEdit ? `<div class="panel tpanel"><div class="sech"><h3>${h(T.name)}</h3><button class="link" data-act="closetb">Bezárás</button></div>${ce ? `<div class="fg"><label><span>Asztal neve</span><input data-f="tbl.${T.id}.name" value="${h(T.name)}"></label><label><span>Férőhely</span><input type="number" min="1" max="40" data-f="tbl.${T.id}.seats" value="${T.seats}"></label></div>` : ''}<div style="margin-top:12px">${seatsOn(e) ? seatRows(e, T, ce) : occupants(e, T.id).map((g) => `<span class="gc" draggable="true" data-drag="g:${g.id}">${h(g.n)}${ce ? `<button data-act="unseat" data-id="${g.id}" aria-label="Levétel">×</button>` : ''}</span>`).join('') || '<p class="sub">Még senki nem ül itt.</p>'}</div>${ce ? `<div class="mf"><button class="danger" data-act="deltable">Asztal törlése</button></div>` : ''}</div>` : ''}`
    : `<div class="tcards">${e.tables.map((t) => tcardV(e, t, ce)).join('')}</div>`}</div></div>`;
}
// --- terem alaprajza: alakzatok, vonalak, feliratok
// A terem 1600 × 1000 egység (16:10, mint a felületen); az asztalok továbbra is százalékban állnak.
const RW = 1600, RH = 1000, HS = 18;
const RCOL = [['ink', 'Fekete'], ['gray', 'Szürke'], ['red', 'Piros'], ['blue', 'Kék'], ['green', 'Zöld'], ['gold', 'Arany'], ['purple', 'Lila']];
const RFILL = [['none', 'Nincs'], ['bg', 'Fehér'], ...RCOL];
const RTOOLS = [
  ['sel', 'Kijelölés', '<path d="M5 3l14 8-6 2-3 6z"/>'],
  ['rect', 'Téglalap', '<rect x="4" y="6" width="16" height="12"/>'],
  ['ellipse', 'Ellipszis', '<ellipse cx="12" cy="12" rx="9" ry="6.5"/>'],
  ['line', 'Vonal', '<path d="M4 20 20 4"/>'],
  ['arrow', 'Nyíl', '<path d="M4 20 20 4M11 4h9v9"/>'],
  ['pen', 'Szabadkézi', '<path d="M3 17c3-6 5 2 8-3s4-8 7-5 1 7 3 8"/>'],
  ['text', 'Szöveg', '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'],
];
const DEF_ROOM = [
  { id: 'stage', t: 'rect', x: 528, y: 30, w: 544, h: 80, rot: 0, stroke: 'ink', fill: 'ink', lw: 2, dash: false, label: 'Színpad', size: 22 },
  { id: 'floor', t: 'rect', x: 576, y: 400, w: 448, h: 280, rot: 0, stroke: 'gray', fill: 'bg', lw: 2, dash: true, label: 'Táncparkett', size: 22 },
  { id: 'door', t: 'line', x1: 725, y1: 995, x2: 875, y2: 995, stroke: 'ink', lw: 10, dash: false, a: 0 },
  { id: 'doorl', t: 'text', x: 800, y: 962, rot: 0, label: 'Bejárat', size: 22, stroke: 'gray', dash: false, lw: 2, bold: false },
];
const clone = (v) => JSON.parse(JSON.stringify(v));
const roomItems = (e) => clone(e.room && e.room.items ? e.room.items : DEF_ROOM);
const rItem = (id) => S.rItems.find((i) => i.id === id);
const rNewId = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const pc = (c) => `var(--pc-${c})`;
const pf = (c) => (c === 'none' ? 'none' : `var(--pf-${c})`);
const r1 = (v) => Math.round(v * 10) / 10;
/** A szöveg becsült befoglaló doboza (kijelöléshez). */
const textBox = (it) => { const w = Math.max(30, String(it.label).length * it.size * 0.56), hh = it.size * 1.3; return { x: it.x - w / 2, y: it.y - hh / 2, w, h: hh }; };
const penBox = (it) => { const xs = it.pts.map((p) => p[0]), ys = it.pts.map((p) => p[1]); const x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
/** Nyílhegy a vonal (x1,y1) → (x2,y2) végére. */
function arrowHead(x1, y1, x2, y2, lw, col) {
  const a = Math.atan2(y2 - y1, x2 - x1), L = 14 + lw * 3, W = 0.45;
  const p = (k) => `${r1(x2 - L * Math.cos(a + k))},${r1(y2 - L * Math.sin(a + k))}`;
  return `<polygon points="${r1(x2)},${r1(y2)} ${p(W)} ${p(-W)}" style="fill:${pc(col)}"/>`;
}
function itemSvg(it, edit) {
  const da = it.dash ? ` stroke-dasharray="${it.lw * 4} ${it.lw * 3}"` : '';
  const st = `stroke:${pc(it.stroke)};stroke-width:${it.lw}`;
  const pe = edit ? ' style="cursor:move"' : '';
  if (it.t === 'rect' || it.t === 'ellipse') {
    const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
    const shape = it.t === 'rect' ? `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}"` : `<ellipse cx="${cx}" cy="${cy}" rx="${it.w / 2}" ry="${it.h / 2}"`;
    const lab = it.label ? `<text x="${cx}" y="${cy}" class="rl" style="font-size:${it.size}px;fill:${it.fill === 'ink' ? 'var(--bg)' : 'var(--ink)'}">${h(it.label)}</text>` : '';
    return `<g data-ri="${h(it.id)}" transform="rotate(${it.rot || 0} ${cx} ${cy})"${pe}>${shape} style="fill:${pf(it.fill)};${st};pointer-events:${edit ? 'all' : 'none'}"${da}/>${lab}</g>`;
  }
  if (it.t === 'line') {
    const hit = edit ? `<line x1="${it.x1}" y1="${it.y1}" x2="${it.x2}" y2="${it.y2}" class="rhit"/>` : '';
    return `<g data-ri="${h(it.id)}"${pe}>${hit}<line x1="${it.x1}" y1="${it.y1}" x2="${it.x2}" y2="${it.y2}" style="${st};stroke-linecap:${it.a ? 'butt' : 'round'}"${da}/>${it.a ? arrowHead(it.x1, it.y1, it.x2, it.y2, it.lw, it.stroke) : ''}${it.a === 2 ? arrowHead(it.x2, it.y2, it.x1, it.y1, it.lw, it.stroke) : ''}</g>`;
  }
  if (it.t === 'pen') {
    const d = 'M' + it.pts.map((p) => `${p[0]} ${p[1]}`).join(' L');
    return `<g data-ri="${h(it.id)}"${pe}>${edit ? `<path d="${d}" class="rhit"/>` : ''}<path d="${d}" style="${st};fill:none;stroke-linecap:round;stroke-linejoin:round"${da}/></g>`;
  }
  return `<g data-ri="${h(it.id)}" transform="rotate(${it.rot || 0} ${it.x} ${it.y})"${pe}><text x="${it.x}" y="${it.y}" class="rl rt" style="font-size:${it.size}px;fill:${pc(it.stroke)};font-weight:${it.bold ? 700 : 500};pointer-events:${edit ? 'all' : 'none'}">${h(it.label)}</text></g>`;
}
/** A kijelölt elem kerete és fogantyúi. */
function selSvg(it) {
  if (!it) return '';
  const hd = (x, y, k, cur) => `<rect class="rhd" data-hd="${k}" x="${x - HS / 2}" y="${y - HS / 2}" width="${HS}" height="${HS}" style="cursor:${cur}"/>`;
  if (it.t === 'line') return `<g class="rsel">${hd(it.x1, it.y1, 'p1', 'crosshair')}${hd(it.x2, it.y2, 'p2', 'crosshair')}</g>`;
  if (it.t === 'pen') { const b = penBox(it); return `<g class="rsel"><rect class="rbox" x="${b.x - 6}" y="${b.y - 6}" width="${b.w + 12}" height="${b.h + 12}"/></g>`; }
  const b = it.t === 'text' ? textBox(it) : it, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const rot = `<line class="rbox" x1="${cx}" y1="${b.y}" x2="${cx}" y2="${b.y - 40}"/><circle class="rhd" data-hd="rot" cx="${cx}" cy="${b.y - 40}" r="${HS / 2 + 1}" style="cursor:grab"/>`;
  const handles = it.t === 'text' ? '' : [['nw', b.x, b.y, 'nwse-resize'], ['n', cx, b.y, 'ns-resize'], ['ne', b.x + b.w, b.y, 'nesw-resize'], ['e', b.x + b.w, cy, 'ew-resize'], ['se', b.x + b.w, b.y + b.h, 'nwse-resize'], ['s', cx, b.y + b.h, 'ns-resize'], ['sw', b.x, b.y + b.h, 'nesw-resize'], ['w', b.x, cy, 'ew-resize']].map((q) => hd(q[1], q[2], q[0], q[3])).join('');
  return `<g class="rsel" transform="rotate(${it.rot || 0} ${it.t === 'text' ? it.x : cx} ${it.t === 'text' ? it.y : cy})"><rect class="rbox" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/>${rot}${handles}</g>`;
}
function roomInner(e) {
  const edit = !!S.rEdit, items = edit ? S.rItems : roomItems(e);
  return items.map((it) => itemSvg(it, edit)).join('') + (edit ? selSvg(rItem(S.rSel)) : '');
}
const rDraw = () => { const s = $('#rsvg'); if (s) s.innerHTML = roomInner(ev()); };
const rStatTxt = () => S.rStat || 'Minden változás magától mentődik.';
const rStatShow = () => { const s = $('#rstat'); if (s) s.textContent = rStatTxt(); };

function roomToolbar() {
  return `<div class="rtools" role="toolbar" aria-label="Rajzeszközök">${RTOOLS.map(([k, l, d]) => `<button class="ghost sm rtool ${S.rTool === k ? 'on' : ''}" data-act="rtool" data-id="${k}" aria-pressed="${S.rTool === k}" title="${l}">${sv(d)}<span>${l}</span></button>`).join('')}
<span class="rsep"></span><button class="ghost sm" data-act="rundo" ${S.rHist.length ? '' : 'disabled'} title="Visszavonás (Ctrl+Z)">Visszavonás</button><button class="ghost sm" data-act="rredo" ${S.rFut.length ? '' : 'disabled'} title="Újra (Ctrl+Y)">Újra</button>
<label class="ck rsnap"><input type="checkbox" data-rp="snap" ${S.rSnap ? 'checked' : ''}>Rácshoz igazítás</label><span class="sub rstat" id="rstat" aria-live="polite">${h(rStatTxt())}</span><button class="btn sm" data-act="redit">Kész</button></div>`;
}
function swatches(k, list, cur) {
  return `<div class="sw" role="group" aria-label="${k === 'fill' ? 'Kitöltés' : 'Szín'}">${list.map(([c, n]) => `<button class="swb ${cur === c ? 'on' : ''}" data-act="rpc" data-k="${k}" data-id="${c}" title="${n}" aria-label="${n}" aria-pressed="${cur === c}"><i style="${c === 'none' ? '' : `background:${k === 'fill' ? pf(c) : pc(c)}`}" class="${c === 'none' ? 'nofill' : ''}"></i></button>`).join('')}</div>`;
}
function roomPanel() {
  const it = rItem(S.rSel);
  if (!it) return `<div class="panel rpanel"><h3 style="margin-top:0">Terem szerkesztése</h3><p class="sub">Válassz eszközt fent, és rajzolj a teremre húzással. A szöveget egy kattintással teheted le. Egy elemre kattintva kijelölöd: húzva mozgathatod, a sarkoknál átméretezheted, a felső körrel forgathatod.</p>
<p class="sub" style="margin-top:8px"><b>Billentyűk:</b> Delete törlés, Ctrl+Z visszavonás, Ctrl+D másolat, nyilak mozgatás (Shifttel nagyobbat), Esc kijelölés megszüntetése. Shifttel rajzolva négyzet, kör, illetve 45°-os vonal lesz. Rácshoz igazítás közben az Alt lenyomásával szabadon mozgathatsz.</p>
<p class="sub" style="margin-top:8px">Az asztalokat szerkesztés közben nem lehet mozgatni; a Kész gomb után a megszokott módon húzhatod őket.</p>
<div class="mf" style="justify-content:flex-start"><button class="danger" data-act="rreset">Alap alaprajz visszaállítása</button></div></div>`;
  const shape = it.t === 'rect' || it.t === 'ellipse', TN = { rect: 'Téglalap', ellipse: 'Ellipszis', line: it.a ? 'Nyíl' : 'Vonal', pen: 'Szabadkézi vonal', text: 'Felirat' };
  const num = (k, l, min, max, step = 1) => `<label><span>${l}</span><input type="number" data-rp="${k}" min="${min}" max="${max}" step="${step}" value="${Math.round(it[k] || 0)}"></label>`;
  return `<div class="panel rpanel"><div class="sech"><h3 style="margin:0">${TN[it.t]}</h3><button class="link" data-act="rdesel">Bezárás</button></div>
<div class="fg" style="margin-top:10px">${shape || it.t === 'text' ? `<label style="grid-column:1/-1"><span>${it.t === 'text' ? 'Szöveg' : 'Felirat'}</span><input id="rlabel" data-rp="label" maxlength="80" value="${h(it.label)}"></label>` : ''}
${shape || it.t === 'text' ? num('size', 'Betűméret', 8, 160) : ''}${shape || it.t === 'text' ? num('rot', 'Forgatás (fok)', -180, 180) : ''}
${it.t !== 'text' ? `<label><span>Vonalvastagság</span><input type="range" data-rp="lw" min="1" max="12" value="${it.lw}"></label>` : ''}
${it.t === 'line' ? `<label><span>Nyílhegy</span><select data-rp="a"><option value="0" ${!it.a ? 'selected' : ''}>Nincs</option><option value="1" ${it.a === 1 ? 'selected' : ''}>A végén</option><option value="2" ${it.a === 2 ? 'selected' : ''}>Mindkét végén</option></select></label>` : ''}</div>
<div class="fg" style="margin-top:12px"><div><span class="lbl">${it.t === 'text' ? 'Szín' : 'Vonal színe'}</span>${swatches('stroke', RCOL, it.stroke)}</div>${shape ? `<div><span class="lbl">Kitöltés</span>${swatches('fill', RFILL, it.fill)}</div>` : ''}</div>
<div class="rrow">${it.t !== 'text' ? `<label class="ck"><input type="checkbox" data-rp="dash" ${it.dash ? 'checked' : ''}>Szaggatott</label>` : `<label class="ck"><input type="checkbox" data-rp="bold" ${it.bold ? 'checked' : ''}>Félkövér</label>`}</div>
<div class="mf" style="justify-content:flex-start"><button class="ghost sm" data-act="rfront">Előre hozás</button><button class="ghost sm" data-act="rback">Hátra küldés</button><button class="ghost sm" data-act="rdup">Másolat</button><button class="danger sm" data-act="rdel">Törlés</button></div></div>`;
}

// előzmények és mentés
function rPush(before) { S.rHist.push(before || JSON.stringify(S.rItems)); if (S.rHist.length > 60) S.rHist.shift(); S.rFut = []; }
function rSave() { clearTimeout(S.rT); S.rStat = 'Mentés…'; rStatShow(); S.rT = setTimeout(rFlush, 500); }
async function rFlush() {
  clearTimeout(S.rT); S.rT = null;
  const e = ev(); if (!e || !S.rItems || S.rSaving) { if (S.rSaving) S.rAgain = true; return; }
  S.rSaving = true;
  const items = clone(S.rItems);
  try {
    const r = await api('PUT', `/api/events/${e.id}/room`, { items, ver: S.rVer });
    S.rVer = r.ver; e.room = { items: r.items, ver: r.ver }; S.rStat = 'Mentve';
  } catch (err) {
    if (err.status === 409) {
      toast('Közben valaki más is módosította a terem alaprajzát. Betöltöttem a legfrissebb változatot.');
      S.rSaving = false; S.rAgain = false;
      await loadEv(); S.rItems = roomItems(ev()); S.rVer = ev().room.ver; S.rHist = []; S.rFut = []; S.rSel = null; S.rStat = ''; render(); return;
    }
    S.rStat = 'Nem sikerült menteni: ' + err.message;
  }
  S.rSaving = false; rStatShow();
  if (S.rAgain) { S.rAgain = false; rFlush(); }
}
function rCommit(before) { rPush(before); rSave(); }
function rEnter() { const e = ev(); S.rEdit = true; S.rItems = roomItems(e); S.rVer = e.room ? e.room.ver : 0; S.rHist = []; S.rFut = []; S.rSel = null; S.rTool = 'sel'; S.rStat = ''; S.selTable = null; S.sel = null; }
async function rLeave() { if (!S.rEdit) return; if (S.rT || S.rSaving) await rFlush(); S.rEdit = false; S.rSel = null; S.rItems = null; }
function rUndo() { if (!S.rHist.length) return; S.rFut.push(JSON.stringify(S.rItems)); S.rItems = JSON.parse(S.rHist.pop()); rSave(); render(); } // a kijelölés megmarad: újra-lépésnél az elem kijelölve tér vissza
function rRedo() { if (!S.rFut.length) return; S.rHist.push(JSON.stringify(S.rItems)); S.rItems = JSON.parse(S.rFut.pop()); rSave(); render(); } // a kijelölés megmarad: újra-lépésnél az elem kijelölve tér vissza
function rDup() {
  const it = rItem(S.rSel); if (!it) return;
  rPush(); const c = clone(it); c.id = rNewId();
  const d = 30;
  if (c.t === 'line') { c.x1 += d; c.y1 += d; c.x2 += d; c.y2 += d; } else if (c.t === 'pen') c.pts = c.pts.map((p) => [p[0] + d, p[1] + d]); else { c.x += d; c.y += d; }
  S.rItems.splice(S.rItems.indexOf(it) + 1, 0, c); S.rSel = c.id; rSave(); render();
}
function rDel() { const it = rItem(S.rSel); if (!it) return; rPush(); S.rItems.splice(S.rItems.indexOf(it), 1); S.rSel = null; rSave(); render(); }
function rMove(it, dx, dy) {
  if (it.t === 'line') { it.x1 += dx; it.y1 += dy; it.x2 += dx; it.y2 += dy; } else if (it.t === 'pen') it.pts = it.pts.map((p) => [p[0] + dx, p[1] + dy]); else { it.x += dx; it.y += dy; }
}

// rajzolás és szerkesztés egérrel, ujjal
let rOp = null;
const rPt = (x) => { const r = $('#rsvg').getBoundingClientRect(); return { x: (x.clientX - r.left) / r.width * RW, y: (x.clientY - r.top) / r.height * RH }; };
const snap = (v, x) => (S.rSnap && !x.altKey ? Math.round(v / 20) * 20 : Math.round(v));
/** Shifttel a vonal 45°-os lépésekben áll. */
function lock45(ax, ay, bx, by) { const a = Math.round(Math.atan2(by - ay, bx - ax) / (Math.PI / 4)) * (Math.PI / 4), L = Math.hypot(bx - ax, by - ay); return [r1(ax + L * Math.cos(a)), r1(ay + L * Math.sin(a))]; }
document.addEventListener('pointerdown', (x) => {
  if (!S.rEdit || x.button > 0) return;
  const svg = x.target.closest && x.target.closest('#rsvg'); if (!svg) return;
  x.preventDefault();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const p = rPt(x), hd = x.target.closest('[data-hd]'), g = x.target.closest('[data-ri]'), before = JSON.stringify(S.rItems);
  if (hd && rItem(S.rSel)) rOp = { mode: 'resize', h: hd.dataset.hd, id: S.rSel, orig: clone(rItem(S.rSel)), p0: p, before };
  else if (S.rTool !== 'sel') {
    const sx = snap(p.x, x), sy = snap(p.y, x), id = rNewId(), base = { id, stroke: 'ink', lw: 2, dash: false };
    const T = S.rTool, it = T === 'rect' || T === 'ellipse' ? { ...base, t: T, x: sx, y: sy, w: 0, h: 0, rot: 0, fill: 'bg', label: '', size: 22 }
      : T === 'line' || T === 'arrow' ? { ...base, t: 'line', x1: sx, y1: sy, x2: sx, y2: sy, lw: 3, a: T === 'arrow' ? 1 : 0 }
      : T === 'pen' ? { ...base, t: 'pen', lw: 3, pts: [[r1(p.x), r1(p.y)]] }
      : { ...base, t: 'text', x: sx, y: sy, rot: 0, label: 'Felirat', size: 28, bold: false };
    S.rItems.push(it); S.rSel = id;
    rOp = { mode: 'draw', id, p0: { x: sx, y: sy }, before };
  } else if (g) { S.rSel = g.dataset.ri; rOp = { mode: 'move', id: S.rSel, orig: clone(rItem(S.rSel)), p0: p, before }; }
  else { S.rSel = null; render(); return; }
  try { svg.setPointerCapture(x.pointerId); } catch (_) {}
  rDraw();
});
document.addEventListener('pointermove', (x) => {
  if (!rOp) return;
  const it = rItem(rOp.id); if (!it) return;
  const p = rPt(x);
  if (!rOp.changed && Math.hypot(p.x - rOp.p0.x, p.y - rOp.p0.y) < 3) return;
  rOp.changed = true;
  if (rOp.mode === 'move') {
    const o = rOp.orig, ref = o.t === 'line' ? [o.x1, o.y1] : o.t === 'pen' ? [o.pts[0][0], o.pts[0][1]] : [o.x, o.y];
    const nx = snap(ref[0] + p.x - rOp.p0.x, x), ny = snap(ref[1] + p.y - rOp.p0.y, x);
    Object.assign(it, clone(o)); rMove(it, nx - ref[0], ny - ref[1]);
  } else if (rOp.mode === 'draw') {
    const a = rOp.p0;
    if (it.t === 'pen') { const l = it.pts[it.pts.length - 1]; if (Math.hypot(p.x - l[0], p.y - l[1]) >= 4 && it.pts.length < 600) it.pts.push([r1(p.x), r1(p.y)]); }
    else if (it.t === 'line') { let [bx, by] = [snap(p.x, x), snap(p.y, x)]; if (x.shiftKey) [bx, by] = lock45(a.x, a.y, bx, by); it.x2 = bx; it.y2 = by; }
    else if (it.t === 'text') { it.x = snap(p.x, x); it.y = snap(p.y, x); }
    else {
      let bx = snap(p.x, x), by = snap(p.y, x);
      if (x.shiftKey) { const s = Math.max(Math.abs(bx - a.x), Math.abs(by - a.y)); bx = a.x + Math.sign(bx - a.x || 1) * s; by = a.y + Math.sign(by - a.y || 1) * s; }
      it.x = Math.min(a.x, bx); it.y = Math.min(a.y, by); it.w = Math.abs(bx - a.x); it.h = Math.abs(by - a.y);
    }
  } else if (rOp.mode === 'resize') {
    const o = rOp.orig, k = rOp.h;
    if (k === 'p1' || k === 'p2') {
      const [ox, oy] = k === 'p1' ? [o.x2, o.y2] : [o.x1, o.y1];
      let [bx, by] = [snap(p.x, x), snap(p.y, x)]; if (x.shiftKey) [bx, by] = lock45(ox, oy, bx, by);
      if (k === 'p1') { it.x1 = bx; it.y1 = by; } else { it.x2 = bx; it.y2 = by; }
    } else if (k === 'rot') {
      const b = o.t === 'text' ? { x: o.x, y: o.y, w: 0, h: 0 } : o, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      let ang = Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI + 90;
      ang = x.shiftKey || S.rSnap ? Math.round(ang / 15) * 15 : Math.round(ang);
      if (ang > 180) ang -= 360;
      it.rot = ang;
    } else {
      // átméretezés az elem saját (elforgatott) koordinátáiban: a szemközti oldal helyben marad
      const th = (o.rot || 0) * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), cx = o.x + o.w / 2, cy = o.y + o.h / 2;
      const dx = p.x - cx, dy = p.y - cy;
      let lx = dx * cs + dy * sn, ly = -dx * sn + dy * cs;
      if (!o.rot && S.rSnap && !x.altKey) { lx = snap(cx + lx, x) - cx; ly = snap(cy + ly, x) - cy; }
      let l = -o.w / 2, r = o.w / 2, t = -o.h / 2, b = o.h / 2;
      if (k.includes('w')) l = Math.min(lx, r - 8);
      if (k.includes('e')) r = Math.max(lx, l + 8);
      if (k.includes('n')) t = Math.min(ly, b - 8);
      if (k.includes('s')) b = Math.max(ly, t + 8);
      if (x.shiftKey && k.length === 2) { const s = Math.max(r - l, b - t); if (k.includes('w')) l = r - s; else r = l + s; if (k.includes('n')) t = b - s; else b = t + s; }
      const w = r - l, hh = b - t, mx = (l + r) / 2, my = (t + b) / 2;
      const wx = cx + mx * cs - my * sn, wy = cy + mx * sn + my * cs;
      it.w = r1(w); it.h = r1(hh); it.x = r1(wx - w / 2); it.y = r1(wy - hh / 2);
    }
  }
  rDraw();
});
document.addEventListener('pointerup', () => {
  if (!rOp) return;
  const op = rOp; rOp = null;
  const it = rItem(op.id);
  if (op.mode === 'draw' && it) {
    // egy kattintásra is legyen értelmes méretű elem
    if ((it.t === 'rect' || it.t === 'ellipse') && it.w < 10 && it.h < 10) { const w = it.t === 'rect' ? 160 : 120, hh = it.t === 'rect' ? 100 : 120; it.x = op.p0.x - w / 2; it.y = op.p0.y - hh / 2; it.w = w; it.h = hh; }
    if (it.t === 'line' && Math.hypot(it.x2 - it.x1, it.y2 - it.y1) < 10) it.x2 = it.x1 + 160;
    if (it.t === 'pen' && it.pts.length < 2) { S.rItems.splice(S.rItems.indexOf(it), 1); S.rSel = null; render(); return; }
    S.rTool = 'sel';
    rCommit(op.before); render();
    if (it.t === 'text') { const l = $('#rlabel'); if (l) { l.focus(); l.select(); } }
    return;
  }
  if (op.changed) rCommit(op.before);
  render();
});
document.addEventListener('pointercancel', () => { if (rOp) { S.rItems = JSON.parse(rOp.before); rOp = null; render(); } });
document.addEventListener('keydown', (x) => {
  if (!S.rEdit || S.m || S.view !== 'event' || S.tab !== 'ules') return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox') return;
  const mod = x.ctrlKey || x.metaKey, k = x.key.toLowerCase();
  if (mod && k === 'z') { x.preventDefault(); if (x.shiftKey) rRedo(); else rUndo(); return; }
  if (mod && k === 'y') { x.preventDefault(); rRedo(); return; }
  if (x.key === 'Escape') { if (S.rSel) S.rSel = null; else S.rTool = 'sel'; render(); return; }
  if (!S.rSel) return;
  if (x.key === 'Delete' || x.key === 'Backspace') { x.preventDefault(); rDel(); return; }
  if (mod && k === 'd') { x.preventDefault(); rDup(); return; }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[x.key];
  if (dir) {
    x.preventDefault();
    if (!S.rNudge) { rPush(); S.rNudge = true; }
    const st = x.shiftKey ? 20 : 2;
    rMove(rItem(S.rSel), dir[0] * st, dir[1] * st); rDraw();
    clearTimeout(S.rNudgeT); S.rNudgeT = setTimeout(() => { S.rNudge = false; }, 700);
    rSave();
  }
});
// tulajdonságpanel: gépelés közben élőben frissül, változáskor (egyszer) kerül az előzményekbe
document.addEventListener('focusin', (x) => { if (x.target.dataset && x.target.dataset.rp && S.rEdit) S.rBefore = JSON.stringify(S.rItems); });
function rProp(el, final) {
  const k = el.dataset.rp;
  if (k === 'snap') { S.rSnap = el.checked; try { localStorage.setItem('nyitany.snap', S.rSnap ? '1' : '0'); } catch (_) {} return; }
  const it = rItem(S.rSel); if (!it) return;
  if (k === 'label') it.label = el.value.slice(0, 80);
  else if (k === 'dash' || k === 'bold') it[k] = el.checked;
  else if (k === 'a') it.a = Number(el.value);
  else { const n = Number(el.value); if (!Number.isFinite(n)) return; const lim = { size: [8, 160], rot: [-180, 180], lw: [1, 12] }[k]; it[k] = Math.min(lim[1], Math.max(lim[0], n)); }
  rDraw();
  if (final) { rCommit(S.rBefore || undefined); S.rBefore = JSON.stringify(S.rItems); if (el.type === 'checkbox' || el.tagName === 'SELECT') render(); }
}
document.addEventListener('input', (x) => { if (x.target.dataset && x.target.dataset.rp && S.rEdit && x.target.type !== 'checkbox') rProp(x.target, false); });
document.addEventListener('change', (x) => { if (x.target.dataset && x.target.dataset.rp && S.rEdit) rProp(x.target, true); });

/** Ültetés asztalra (szabad székre), vagy egy vendég esetén egy adott székre (seat). */
async function seatItem(item, tid, seat) {
  const e = ev();
  if (!can(e, 'ules') || !item) return;
  const [k, id] = item.split(':');
  const one = k === 'g' && seat;
  const ids = k === 'r' ? findR(e, id).guests.filter((g) => g.tb !== tid).map((g) => g.id) : [id];
  if (!ids.length) return;
  S.sel = null; $('#toast').innerHTML = '';
  try { await api('POST', `/api/events/${e.id}/seat`, one ? { guestIds: ids, tableId: tid, seat } : { guestIds: ids, tableId: tid }); } catch (err) { toast(err.message); }
  await loadEv(); render();
}

// --- beléptetés
/** A beolvasás eredménye. Minden új eredmény saját azonosítót kap, hogy az újrarajzolás ne indítsa újra az animációt;
 *  a beléptetésnél az eredmény 5 másodperc múlva magától eltűnik, hogy ne takarja a kamerát. */
let scanSeq = 0, scanHideT = null;
function scanV() {
  const r = S.scan; if (!r) return '';
  if (!r.id) {
    r.id = ++scanSeq;
    clearTimeout(scanHideT);
    if (!r.wait && S.tab === 'belep') scanHideT = setTimeout(() => hideScan(r), 5000);
  }
  return `<div class="sr sr-${r.k}" data-sid="${r.id}"><b>${h(r.t)}</b>${r.d ? `<span>${h(r.d)}</span>` : ''}</div>`;
}
function hideScan(r) {
  if (S.scan !== r) return;
  const el = $(`#scanres .sr[data-sid="${r.id}"]`);
  const done = () => { if (S.scan === r) { S.scan = null; if (S.tab === 'belep') updCheck(); } };
  if (!el || (window.matchMedia && window.matchMedia('(prefers-reduced-motion:reduce)').matches)) return done();
  el.classList.add('gone');
  setTimeout(done, 250);
}
function ckCount(e) { const s = stats(e), pct = s.gs.length ? s.inn / s.gs.length * 100 : 0; return `<span class="sub">Bent van</span><div class="ckcount"><b>${s.inn}</b> <span class="sub">/ ${s.gs.length} vendég</span></div><div class="bigbar"><i style="width:${pct}%"></i></div>`; }
function ckRows(e) {
  const q = plain(S.cq.trim());
  let L = e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests.map((g) => ({ g, r })));
  if (q) L = L.filter(({ g, r }) => plain(g.n + ' ' + g.code + ' ' + r.code).includes(q)).slice(0, 12);
  else L = L.filter((x) => x.g.in).sort((a, b) => (b.g.inT || 0) - (a.g.inT || 0)).slice(0, 8);
  return (q ? '' : '<p class="sub">Legutóbb beléptetve</p>') + (L.map(({ g, r }) => {
    const rem = Math.max(0, total(e, r) - paid(r)), pl = placeOf(e, g);
    return `<div class="ckr"><div class="who"><b>${h(g.n)}</b><small><span class="mono">${h(g.code)}</span>, ${h(tt(e, g.t)?.name || '')}${pl ? ', ' + h(pl) : ''}</small>${rem ? `<span class="warnline">Hátralék: ${ft(rem)}</span>` : ''}${g.in ? `<span class="in-ok">Beléptetve ${hhmm(g.inT)}</span>` : ''}</div>${g.in ? (S.offline ? '<span class="sub nw">offline</span>' : `<button class="ghost sm" data-act="ckin" data-id="${g.id}">Visszavonás</button>`) : `<button class="btn sm" data-act="ckin" data-id="${g.id}">Beléptetés</button>`}</div>`;
  }).join('') || `<p class="sub" style="padding:12px 0">${q ? 'Nincs ilyen vendég vagy kód.' : 'Még senki nem lépett be.'}</p>`);
}
const SCANICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/><rect x="7" y="7" width="4" height="4"/><rect x="13" y="13" width="4" height="4"/><path d="M13 7h4v3M7 13v4h3"/></svg>';
const camOK = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext);
function camV() {
  if (S.cam) return `<div class="cam"><video id="camv" playsinline muted autoplay></video><div class="frame"></div><div class="camlbl"><span style="display:flex;align-items:center;gap:7px"><i class="camdot"></i>Élő kamera</span><button data-act="camstop">Leállítás</button></div></div>`;
  // HTTPS nélkül a böngésző nem ad kamerát: ilyenkor a fotós beolvasás a fő gomb, nem egy üres kameradoboz.
  if (!camOK()) return `<p class="notice">Az élő kamerához HTTPS kapcsolat kell (vagy a gépen magán: localhost). Addig fotózd le a QR-kódot, vagy írd be a kódot kézzel.</p>
<label class="btn scanbtn"><input type="file" id="qrfile" accept="image/*" capture="environment" hidden>${SCANICON}QR-kód beolvasása fotóval</label>`;
  const msg = S.camErr ? S.camErr : S.camOff ? 'A kamera le van állítva.' : 'A kamera indul. Ha a böngésző engedélyt kér, fogadd el.';
  return `<div class="cam off"><div class="inner">${SCANICON}<p class="sub">${h(msg)}</p><button class="ghost sm" data-act="camstart">Kamera indítása</button></div></div>`;
}
function offBar() {
  const p = S.pend || (OFF() ? OFF().pending() : 0);
  if (!S.offline && !p) return '';
  const saved = OFF() ? OFF().savedAt() : null;
  return `<div class="offbar ${S.offline ? 'bad' : ''}">
<b>${S.offline ? 'Offline mód' : 'Kapcsolat rendben'}</b>
<span class="sub">${p ? `${p} beléptetés vár kiküldésre` : 'minden beléptetés kiküldve'}${saved ? `, a vendéglista ${hhmm(saved)}-kor frissült` : ''}</span>
${p ? `<button class="ghost sm" data-act="sync" ${S.syncing ? 'disabled' : ''}>${S.syncing ? 'Küldés…' : 'Kiküldés most'}</button><button class="link" data-act="dropq">Sor eldobása</button>` : ''}</div>`;
}
// --- beléptető kivetítő párosítása: a kivetítőn látszó 4 jegyű kódot itt kell beírni
/** Az ehhez a készülékhez párosított kivetítők (null: még nem töltöttük be ehhez az eseményhez). */
async function loadPairs() {
  const e = ev(); if (!e || S.offline) return;
  try { const r = await api('GET', `/api/events/${e.id}/screen/pairs?dev=${DEV}`); S.pairs = r.pairs; S.pairsEv = e.id; }
  catch (_) { S.pairs = S.pairs || []; S.pairsEv = e.id; }
  const l = $('#pairln'); if (l) l.innerHTML = pairLn();
  if (S.m === pairV) reModal();
}
const pairOn = (e) => featOn(e, 'kivetito') && !S.offline;
function pairLn() {
  const n = (S.pairs || []).length;
  return `<span class="sub">${S.pairs == null ? 'Kivetítő…' : n ? `<b class="ok">Kivetítő párosítva</b>${n > 1 ? ` (${n})` : ''}` : 'Nincs párosított kivetítő'}</span><button class="ghost sm" data-act="pair">${n ? 'Kivetítők' : 'Kivetítő párosítása'}</button>`;
}
function pairV() {
  const L = S.pairs || [];
  return `<h2>Kivetítő párosítása</h2>
<p class="sub" style="margin:6px 0 14px">A beléptetés kivetítőjén egy 4 jegyű kód látszik. Írd be ide: onnantól az a kivetítő csak az ezen a készüléken beléptetett vendégeket mutatja. Egy készülékhez több kivetítő is párosítható.</p>
<label><span>Kód a kivetítőn</span><input id="pcode" class="pcodein" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="one-time-code" placeholder="0000" aria-describedby="perr"></label>
<p class="err" id="perr" hidden></p>
${L.length ? `<p class="sub" style="margin-top:18px">Ehhez a készülékhez párosítva</p>${L.map((p, i) => `<div class="ckr"><div class="who"><b>${L.length > 1 ? `${i + 1}. kivetítő` : 'Kivetítő'}</b><small>párosítva ${hhmm(p.at)}${p.live ? '' : ', most nem jelentkezik'}</small></div><button class="ghost sm" data-act="unpair" data-id="${h(p.id)}">Leválasztás</button></div>`).join('')}` : ''}
<div class="mf"><button class="ghost" data-act="x">Bezárás</button><button class="btn" data-act="pairok">Párosítás</button></div>`;
}
async function doPair() {
  const inp = $('#pcode'), code = inp ? inp.value.replace(/\D/g, '') : '';
  if (code.length !== 4) return formErr('perr', 'A kód 4 számjegyből áll.');
  if (inp) inp.disabled = true;
  try { await api('POST', `/api/events/${ev().id}/screen/pair`, { code, dev: DEV }); }
  catch (err) { if (inp) { inp.disabled = false; inp.value = ''; inp.focus(); } return formErr('perr', err.message); }
  closeM(); toast('Kivetítő párosítva: mostantól a te beléptetéseidet mutatja');
  await loadPairs();
}
function checkV(e) {
  if (pairOn(e) && S.pairsEv !== e.id) { S.pairsEv = e.id; S.pairs = null; setTimeout(loadPairs, 0); }
  return offBar() + `<div class="ckbox">
<div class="scanpane"><div class="scanstage ${camOK() ? 'full' : ''}">${camV()}
<div id="scanres" aria-live="polite">${scanV()}</div></div>
${camOK() ? '<p class="sub">Tartsd a vendég QR-kódját a keretbe. Felismeréskor a rendszer pittyen és belépteti.</p><div class="camrow"><label class="filelbl"><input type="file" id="qrfile" accept="image/*" capture="environment" hidden>Beolvasás fotóról</label></div>' : ''}</div>
<div><div class="panel" id="ckc">${ckCount(e)}</div>
${pairOn(e) ? `<div class="pairln" id="pairln">${pairLn()}</div>` : ''}
<p class="or" style="margin:18px 0 12px">vagy keresés kézzel</p>
<label><span>QR-kód vagy név</span><input id="cq" class="ckin" type="search" placeholder="Kód vagy név" value="${h(S.cq)}" autocomplete="off"></label>
<div id="ckres">${ckRows(e)}</div></div></div>`;
}
function primeAudio() { try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; if (!beep.c) beep.c = new C(); if (beep.c.resume) beep.c.resume(); } catch (_) {} }
function beep(ok) {
  try {
    primeAudio(); const c = beep.c; if (!c) return;
    const n = c.currentTime, o = c.createOscillator(), g = c.createGain(), len = ok ? 0.18 : 0.45;
    o.type = ok ? 'sine' : 'square'; o.frequency.value = ok ? 1320 : 220;
    g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(ok ? 0.35 : 0.15, n + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, n + len);
    o.connect(g); g.connect(c.destination); o.start(n); o.stop(n + len + 0.02);
    if (navigator.vibrate) navigator.vibrate(ok ? 80 : [60, 60, 60]);
  } catch (_) {}
}
let detector = null;
try { if ('BarcodeDetector' in window) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (_) {}
const scanCanvas = document.createElement('canvas');
// A keretbe tartott kódot a kép közepéből olvassuk ki: kisebb kép, gyorsabb felismerés.
function readFrame(src, w0, h0, max, crop, invert) {
  const sx = crop ? w0 * (1 - crop) / 2 : 0, sy = crop ? h0 * (1 - crop) / 2 : 0;
  const sw = crop ? w0 * crop : w0, sh = crop ? h0 * crop : h0;
  const sc = Math.min(1, max / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * sc)), hh = Math.max(1, Math.round(sh * sc));
  scanCanvas.width = w; scanCanvas.height = hh;
  const cx = scanCanvas.getContext('2d', { willReadFrequently: true });
  cx.drawImage(src, sx, sy, sw, sh, 0, 0, w, hh);
  const q = window.jsQR ? window.jsQR(cx.getImageData(0, 0, w, hh).data, w, hh, { inversionAttempts: invert || 'dontInvert' }) : null;
  return q && q.data ? q.data : null;
}
// Belépéskor magától indul, hogy a sorban ne kelljen gombot keresni.
function maybeCam() {
  if (S.view !== 'event' || !scanTab()) return;
  if (S.cam || camStarting || S.camErr || S.camOff || !camOK()) return;
  startCam();
}
let camStarting = false;
async function startCam() {
  primeAudio(); S.camErr = null; S.camOff = false;
  if (S.cam || camStarting) return;
  camStarting = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    if (S.view !== 'event' || !scanTab() || S.cam || !S.me) { stream.getTracks().forEach((t) => t.stop()); return; }
    S.cam = { stream, last: '', lastT: 0, busy: false, tick: 0 };
    camStarting = false;
    render();
    scanLoop();
  } catch (err) {
    S.camErr = err.name === 'NotAllowedError' ? 'Nincs engedély a kamerához. Engedélyezd a böngésző címsorában, aztán indítsd újra.'
      : err.name === 'NotFoundError' || err.name === 'OverconstrainedError' ? 'Nem találtam használható kamerát ezen a készüléken.'
      : 'A kamerát nem sikerült elindítani: ' + (err.message || err.name);
    camStarting = false;
    render();
  } finally { camStarting = false; }
}
function stopCam() { if (S.cam) { S.cam.stream.getTracks().forEach((t) => t.stop()); S.cam = null; } }
function attachCam() { const v = $('#camv'); if (v && S.cam && v.srcObject !== S.cam.stream) { v.srcObject = S.cam.stream; v.play().catch(() => {}); } }
async function scanLoop() {
  const c = S.cam;
  if (!c) return;
  const v = $('#camv');
  if (v && v.readyState >= 2 && !c.busy && v.videoWidth) {
    let code = null;
    c.tick++;
    try {
      if (detector) { const r = await detector.detect(v); if (r && r[0]) code = r[0].rawValue; }
      else {
        code = readFrame(v, v.videoWidth, v.videoHeight, 480, 0.8);
        if (!code && c.tick % 3 === 0) code = readFrame(v, v.videoWidth, v.videoHeight, 600);
      }
    } catch (_) {}
    if (code) {
      const now = Date.now();
      if (code !== c.last || now - c.lastT > 4000) { c.last = code; c.lastT = now; c.busy = true; await onScan(code); c.busy = false; }
    }
  }
  setTimeout(() => requestAnimationFrame(scanLoop), 70);
}
async function decodeImg(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    if (detector) { try { const r = await detector.detect(img); if (r && r[0]) return r[0].rawValue; } catch (_) {} }
    for (const max of [1000, 1600, 600]) { const c = readFrame(img, img.naturalWidth, img.naturalHeight, max, 0, 'attemptBoth'); if (c) return c; }
    return null;
  } finally { URL.revokeObjectURL(url); }
}
/** Beolvasott QR-kód: a beléptetésnél belépés, a ruhatárban a vendég kabátjának kezelése. */
const onScan = (code) => (S.tab === 'ruhatar' ? doCloakScan(code) : doCheckin(code));
async function doCheckin(code) {
  try {
    let r;
    const op = OFF() ? OFF().newOp() : null;
    try {
      r = await api('POST', `/api/events/${ev().id}/checkin`, { code, op, dev: DEV }, { timeout: 6000 });
    } catch (err) {
      if (!err.offline || !OFF()) throw err;
      // nincs kapcsolat: helyben léptetünk be, és ugyanazzal az azonosítóval tesszük sorba,
      // így ha a kérés mégis átment, a szerver felismeri és nem lesz belőle hamis duplikátum
      S.offline = true;
      const lr = OFF().localCheckin(code, op);
      S.pend = OFF().pending();
      S.scan = lr.status === 'nodata' ? { k: 'bad', t: 'Nincs letöltött vendéglista', d: 'Csatlakozz a hálózatra egyszer, hogy a lista a telefonra kerüljön.' }
        : lr.status === 'ok' ? { k: lr.remaining ? 'warn' : 'ok', t: 'Beléptetve: ' + lr.name, d: [lr.ticket, seatTxt(lr.table, lr.seat), lr.remaining ? 'Figyelem, hátralék: ' + ft(lr.remaining) : '', 'offline rögzítve'].filter(Boolean).join(', ') }
        : lr.status === 'already' ? { k: 'warn', t: lr.name + ' már bent van', d: 'Korábban beléptetve: ' + (lr.at ? hhmm(lr.at) : 'ismeretlen időpont') }
        : lr.status === 'cancelled' ? { k: 'bad', t: lr.name + ': lemondott jelentkezés', d: 'Ezzel a kóddal nem lehet belépni.' }
        : { k: 'bad', t: 'Ismeretlen kód: ' + lr.code, d: 'Ez a belépő nem ehhez az eseményhez tartozik.' };
      beep(lr.status === 'ok');
      if (lr.status === 'ok' && EV) { const g = EV.regs.flatMap((x) => x.guests).find((x) => x.code === lr.code); if (g) { g.in = true; g.inT = Date.now(); } }
      render();
      return;
    }
    S.scan = r.status === 'ok' ? { k: r.remaining ? 'warn' : 'ok', t: 'Beléptetve: ' + r.name, d: [r.ticket, seatTxt(r.table, r.seat), r.remaining ? 'Figyelem, hátralék: ' + ft(r.remaining) : ''].filter(Boolean).join(', ') }
      : r.status === 'already' ? { k: 'warn', t: r.name + ' már bent van', d: 'Korábban beléptetve: ' + hhmm(r.at) }
      : r.status === 'cancelled' ? { k: 'bad', t: r.name + ': lemondott jelentkezés', d: 'Ezzel a kóddal nem lehet belépni.' }
      : { k: 'bad', t: 'Ismeretlen kód: ' + r.code, d: 'Ez a belépő nem ehhez az eseményhez tartozik.' };
    // Előbb a visszajelzés, csak utána a teljes újratöltés: a sor ne várjon a hálózatra.
    beep(r.status === 'ok');
    updCheck();
    await loadEv();
    updCheck();
  } catch (e) { toast(e.message); }
}
/** Telefonon és tableten a beléptetés kamerája a menüsor alatt kitölti a képernyőt. */
const scanFull = () => window.matchMedia && window.matchMedia('(max-width:1024px)').matches;
function fitScan() {
  const st = $('.scanstage.full');
  if (!st) return;
  if (!scanFull() || !document.body.classList.contains('scanfull')) { st.style.height = ''; return; }
  const top = st.getBoundingClientRect().top + window.scrollY;
  st.style.height = Math.max(320, Math.round(window.innerHeight - top)) + 'px';
}
window.addEventListener('resize', () => fitScan());
function updCheck() {
  const a = $('#scanres');
  // csak új eredménynél írjuk újra, különben az animáció minden frissítéskor újraindulna
  const shown = a && a.firstElementChild ? a.firstElementChild.dataset.sid : '';
  const want = S.scan ? (S.scan.id ? String(S.scan.id) : 'new') : '';
  if (a && want !== shown) a.innerHTML = scanV();
  // telefonon a kamera alatt a válasz a hajtás alá eshet: hozzuk a képernyőre (a lista frissítése után is,
  // mert az elmozdíthatja)
  if (a && S.scan && narrow()) {
    const r = a.getBoundingClientRect();
    if (r.bottom > window.innerHeight || r.top < 0) a.scrollIntoView({ block: a.closest('.scanstage.full') ? 'end' : 'center', behavior: 'smooth' });
  }
  // Csak akkor írjuk újra a listát, ha tényleg változott. A 15 másodperces háttérfrissítés
  // különben kicserélné a gombot épp a koppintás alatt, és a beléptetés elveszne.
  // Az utoljára kiírt szöveghez hasonlítunk, mert az innerHTML visszaolvasva nem azonos
  // azzal, amit beírtunk (a nem törhető szóköz &nbsp;-ként jön vissza).
  const set = (el, html) => { if (el && el.nyLast !== html) { el.innerHTML = html; el.nyLast = html; } };
  set($('#ckc'), ckCount(ev()));
  set($('#ckres'), ckRows(ev()));
  const o = $('.offbar'), ob = offBar() || '<span class="offbar" hidden></span>';
  if (o && o.outerHTML !== ob) o.outerHTML = ob;
}

/** A sorban álló beléptetések kiküldése. loud: kézi indítás, visszajelzéssel. */
async function doSync(loud) {
  if (!OFF() || S.syncing || !OFF().pending()) return;
  S.syncing = true; render();
  try {
    const r = await OFF().sync(apiSend, ev() ? ev().id : null, DEV);
    S.pend = OFF().pending();
    S.offline = false;
    const dup = (r.conflicts || []).filter((c) => c.status === 'already').length;
    const bad = (r.conflicts || []).filter((c) => c.status !== 'already');
    if (loud || dup || bad.length) {
      toast(`${r.sent - (r.conflicts || []).length} beléptetés kiküldve` +
        (dup ? `, ${dup} vendéget időközben más is beléptetett` : '') +
        (bad.length ? `, ${bad.length} kód nem érvényes` : ''));
    }
    try { await loadEv(); } catch (_) {}
  } catch (err) {
    if (err.offline) { S.offline = true; if (loud) toast('Nincs kapcsolat, a beléptetések a sorban maradnak.'); }
    else toast(err.message);
  } finally { S.syncing = false; render(); }
}

// --- e-mail
/** Levél előnézete egy sablonnal (k: confirm, pre, wait, poll), egy kiválasztott vendég adataival. */
function mailPrev(e, k) {
  const T = e.mails[k], reg = k === 'confirm' || k === 'pre';
  const all = e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests.filter((g) => g.a.email).map((g) => ({ g, r })));
  if (reg && !all.length) return '<div class="empty">Még nincs e-mail címmel rendelkező vendég.</div>';
  const cur = all.find((x) => x.g.id === S.mp) || all[0] || null;
  const base = { 'név': cur ? cur.g.n : 'Minta Vendég', 'esemény': e.name, 'dátum': dd(e.date) + (e.time ? ', ' + e.time : ''), 'helyszín': e.venue };
  let v, extra = '', note = '';
  if (reg) {
    v = vars(e, cur.r, cur.g);
    const ps = cur.r.guests[0] === cur.g ? cur.r.guests : [cur.g];
    extra = (ps.length > 1 ? `<p style="margin-top:16px"><b>${ps.length} belépő: mindenki egy kóddal lép be.</b></p>` : '') + ps.map((p, i) => `<div class="qrbox"><div class="qr" data-qr="${h(p.code)}"></div><div><b>${ps.length > 1 ? `${i + 1}. belépő` : 'Belépőkód'}</b><br><span class="mono">${h(p.code)}</span></div></div>`).join('');
  } else if (k === 'wait') {
    v = { ...base, 'létszám': '2', 'sorszám': '1' };
    note = 'Minta adatokkal: 2 fő, 1. a sorban.';
  } else {
    const p = (e.polls || [])[0], q = p ? p.q : 'Ki legyen az est bálkirálynője?', opts = p ? p.opts.map((o) => o.label) : ['Kiss Anna', 'Nagy Dóra', 'Tóth Lili'];
    v = { ...base, 'kérdés': q };
    extra = `<p class="mpq">${h(q)}</p>${opts.map((o) => `<div class="mpbtn">${h(o)}</div>`).join('')}<p class="sub" style="margin-top:12px;font-size:12.5px">Ezt a levelet ne továbbítsd: a gombok a te szavazatodat rögzítik.</p>`;
    note = p ? 'A legutóbbi szavazással.' : 'Minta szavazással.';
  }
  const body = h(fill(T.body, v)).replace(/\n/g, '<br>');
  return `${all.length ? `<label><span>Előnézet ennek a vendégnek</span><select data-f="mp">${all.map((x) => `<option value="${x.g.id}" ${x === cur ? 'selected' : ''}>${h(x.g.n)}</option>`).join('')}</select></label>` : ''}${note ? `<p class="sub" style="margin-top:6px">${note}</p>` : ''}
<div class="mail" style="margin-top:12px"><div class="mh"><div><small>Címzett</small>${h(cur ? cur.g.a.email : 'vendeg@example.hu')}</div><div><small>Tárgy</small><b>${h(fill(T.subject, v))}</b></div></div><div class="mb"><div class="mlogo">${h(e.name)}</div>${body}${extra}</div></div>`;
}
/** Az előnézet frissítése ott, ahol éppen látszik (a sablon a doboz data-k jelzőjéből). */
function updMailPrev(e) { const p = $('#mailprev'); if (p) { p.innerHTML = mailPrev(e, p.dataset.k); qr(); } }
const SST = { sent: 'Elküldve', failed: 'Sikertelen', queued: 'Küldés alatt' };
function mailV(e) {
  const rec = e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests), withE = rec.filter((g) => g.a.email).length, ce = can(e, 'email'), ad = lvl(e) === 'admin';
  return `<div class="mailg"><div><h3 style="margin-top:0">Bál előtti levél</h3><p class="sub">Egyszerre küldöd ki mindenkinek, akinek van e-mail címe. Mindenki a saját nevét, asztalát és QR-kódját kapja.</p>
<p class="sub" style="margin-top:10px">A vendégeknek menő levelek szövegét (visszaigazolás, bál előtti levél, várólista, szavazólap) ${ad ? 'a Beállítások E-mail sablonok fülén írhatod át.' : 'az adminisztrátor írhatja át a Beállításokban.'}</p>
${ad ? '<div style="margin-top:12px"><button class="ghost sm" data-act="tab" data-id="beall.mail">Sablonok szerkesztése</button></div>' : ''}
${ce ? `<div class="mf" style="justify-content:space-between"><small>${withE} címzett${rec.length - withE ? `, ${rec.length - withE} vendégnek nincs e-mail címe` : ''}</small><button class="btn" data-act="sendpre" ${withE ? '' : 'disabled'}>Kiküldés mindenkinek</button></div>` : ''}</div>
<div id="mailprev" data-k="pre">${mailPrev(e, 'pre')}</div></div>
<div class="sech" style="margin-top:22px"><h3>Elküldött levelek</h3><button class="link" data-act="reload">Frissítés</button></div>${e.sent.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Időpont</th><th>Címzett</th><th>Tárgy</th><th>Állapot</th><th>Küldte</th></tr></thead><tbody>${e.sent.slice(0, 100).map((m) => `<tr><td class="nw">${tm(m.t)}</td><td>${h(m.name)}<br><small>${h(m.to)}</small></td><td>${h(m.subj)}</td><td><span class="st-${h(m.status)}" title="${h(m.error || '')}">${SST[m.status] || h(m.status)}</span>${m.error ? `<br><small>${h(m.error)}</small>` : ''}</td><td>${h(m.by)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">Ebből az eseményből még nem ment ki levél.</p>'}`;
}
/** Beállítások › E-mail sablonok: minden vendégnek menő levél tárgya és szövege, élő előnézettel. */
function mailTplV(e) {
  const L = e.mailTpls;
  if (!L.some((t) => t.key === S.mt)) S.mt = L[0].key;
  const k = S.mt, T = e.mails[k], d = L.find((t) => t.key === k);
  const changed = T.subject !== d.def.subject || T.body !== d.def.body;
  return `<div class="chips" style="margin-bottom:18px" aria-label="Sablon">${L.map((t) => `<button class="chip ${t.key === k ? 'on' : ''}" data-act="mtpl" data-id="${t.key}">${h(t.name)}</button>`).join('')}</div>
<div class="mailg"><div><p class="sub">${h(d.when)}</p>
<label style="margin-top:14px;display:block"><span>Tárgy</span><input data-f="mail.${k}.subject" value="${h(T.subject)}" maxlength="300"></label>
<label style="margin-top:12px;display:block"><span>Szöveg</span><textarea id="mbody" data-f="mail.${k}.body">${h(T.body)}</textarea></label>
<small>Kattints egy mezőre, hogy a szövegbe kerüljön:</small><div class="vars">${d.vars.map((v) => `<button data-act="ins" data-id="${h(v)}">{${h(v)}}</button>`).join('')}</div>
<div class="mf" style="justify-content:space-between"><small class="sub">${changed ? 'Az esemény saját szövege.' : 'Ez az alapszöveg.'}</small>${changed ? `<button class="ghost sm" data-act="mreset" data-id="${k}">Alapszöveg visszaállítása</button>` : ''}</div></div>
<div id="mailprev" data-k="${k}">${mailPrev(e, k)}</div></div>`;
}
function logV(e) { return `<p class="sub" style="margin-bottom:12px">Minden változtatás ide kerül: ki, mikor, mit csinált. Törölni nem lehet.</p><div class="scroll"><table class="stack"><thead><tr><th>Időpont</th><th>Ki</th><th>Mi történt</th></tr></thead><tbody>${e.log.map((l) => `<tr><td class="nw">${tm(l.t)}</td><td class="nw">${h(l.u)}</td><td>${h(l.x)}</td></tr>`).join('')}</tbody></table></div>`; }

// --- tombola: a felajánlott tárgyak nyilvántartása (sorsolás nincs)
function tombolaRows(e) {
  const L = e.tombola || [], q = plain(S.tq.trim());
  const R = q ? L.filter((t) => plain(`${t.no} ${t.what} ${t.who} ${t.note}`).includes(q)) : L;
  if (!L.length) return '<div class="empty">Még nincs tombolatárgy. Vedd fel az elsőt fent: mi az, és ki hozta.</div>';
  if (!R.length) return '<p class="sub" style="padding:12px 0">Nincs ilyen tárgy vagy felajánló.</p>';
  return `<div class="scroll"><table class="stack tbtab"><thead><tr><th class="n">Sorszám</th><th>Mi az</th><th>Ki hozta</th><th>Megjegyzés</th><th></th></tr></thead><tbody>${R.map((t) => `<tr><td class="n mono" data-l="Sorszám">${t.no}.</td><td data-l="Mi az"><b>${h(t.what)}</b></td><td data-l="Ki hozta">${t.who ? h(t.who) : '<span class="sub">nincs megadva</span>'}</td><td data-l="Megjegyzés">${h(t.note)}</td><td class="nw"><button class="link" data-act="tombedit" data-id="${t.id}">Szerkesztés</button></td></tr>`).join('')}</tbody></table></div>`;
}
function tombolaSum(e) {
  const L = e.tombola || [], donors = new Set(L.map((t) => plain(t.who.trim())).filter(Boolean)).size;
  return `${L.length} tárgy${donors ? `, ${donors} felajánlótól` : ''}`;
}
function tombolaV(e) {
  if (!e.tombola) return '<div class="empty">Ehhez nincs hozzáférésed.</div>';
  // a „Ki hozta?” mezőhöz javaslat: a korábbi felajánlók és a vendégek neve
  const names = [...new Set([...e.tombola.map((t) => t.who), ...e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests.map((g) => g.n))].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'hu'));
  return `${e.anon ? '' : `<div class="sec"><h3>Új tombolatárgy</h3><form id="tbf" class="tbform" autocomplete="off">
<label><span>Mi az?</span><input id="tbw" maxlength="200" placeholder="például Borválogatás, 3 palack" required></label>
<label><span>Ki hozta?</span><input id="tbd" maxlength="200" list="tbnames" placeholder="név vagy cég"></label>
<label><span>Megjegyzés (nem kötelező)</span><input id="tbn" maxlength="500" placeholder="például értéke, hol van"></label>
<button class="btn" type="submit">Felvétel</button></form>
<datalist id="tbnames">${names.map((n) => `<option value="${h(n)}">`).join('')}</datalist>
<p class="sub" style="margin-top:8px">Felvétel után a „Ki hozta?” kitöltve marad, így ugyanannak a felajánlónak a következő tárgya gyorsan felvehető.</p></div>`}
<div class="sec" style="margin-top:24px"><div class="sech"><h3>Tombolatárgyak</h3><span class="sub" id="tbsum">${tombolaSum(e)}</span></div>
${e.tombola.length ? `<label style="margin-bottom:10px;max-width:420px"><span>Keresés</span><input id="tq" type="search" placeholder="Tárgy, felajánló vagy sorszám" value="${h(S.tq)}"></label>` : ''}
<div id="tblist">${tombolaRows(e)}</div></div>`;
}
function tbFormV() {
  const d = S.tbd;
  return `<h2>${d.no}. tombolatárgy</h2>
<div class="fg" style="margin-top:14px"><label style="grid-column:1/-1"><span>Mi az?</span><input id="tbew" maxlength="200" value="${h(d.what)}"></label>
<label style="grid-column:1/-1"><span>Ki hozta?</span><input id="tbed" maxlength="200" list="tbnames" value="${h(d.who)}"></label>
<label style="grid-column:1/-1"><span>Megjegyzés</span><input id="tben" maxlength="500" value="${h(d.note)}"></label></div>
<p class="sub" style="margin-top:8px">Felvette: ${h(d.by)}, ${tm(d.t)}</p>
<p class="err" id="tberr" hidden></p>
<div class="mf"><button class="danger l" data-act="tombdel">Törlés</button><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="tombsave">Mentés</button></div>`;
}
async function tbAdd() {
  const w = $('#tbw'), d = $('#tbd'), n = $('#tbn');
  if (!w.value.trim()) { w.focus(); return toast('Írd be, mi a tárgy.'); }
  const r = await api('POST', `/api/events/${ev().id}/tombola`, { what: w.value, who: d.value, note: n.value });
  const who = d.value;
  await loadEv(); render();
  // a felajánló kitöltve marad: gyakran ugyanaz több tárgyat hoz
  const d2 = $('#tbd'), w2 = $('#tbw'); if (d2) d2.value = who; if (w2) w2.focus();
  toast(`Felvéve: ${r.no}. ${r.what}`);
}

// --- szelfi-automata
const boothUrl = (e) => `${location.origin}/foto/${e.booth.token.slice(0, 5)}-${e.booth.token.slice(5)}`;
const isLocal = (host) => /^(localhost|127\.|\[?::1)/.test(host);
const B_SND = [['ki', 'Kikapcsolva'], ['halk', 'Halk'], ['kozepes', 'Közepes'], ['hangos', 'Hangos']];
const B_RES = [['1280x720', '1280 × 720'], ['1920x1080', '1920 × 1080 (Full HD)'], ['3840x2160', '3840 × 2160 (4K, ha a kamera tudja)']];
function boothDev(d) {
  const cams = [...new Set([...(d.cams || []), ...(d.cam ? [d.cam] : [])])];
  const st = d.live ? `működik${d.now ? `, kamera: ${h(d.now)}` : ''}` : `most nem jelentkezik (utoljára: ${tm(d.seen)})`;
  return `<div class="ckr bdev"><div class="who"><b>${d.live ? 'Bekapcsolt automata' : 'Automata'}</b><small>${st}</small>${d.pending ? `<small class="warnline">${d.pending} kép vár feltöltésre ezen a gépen</small>` : ''}${d.note ? `<small class="warnline">${h(d.note)}</small>` : ''}</div>
<div class="bdevr"><label><span>Kamera</span><select data-f="bcam.${h(d.id)}"><option value="">Automatikus</option>${cams.map((c) => `<option value="${h(c)}" ${c === d.cam ? 'selected' : ''}>${h(c)}</option>`).join('')}</select></label><button class="ghost" data-act="bthprint" data-id="${h(d.id)}" ${d.live ? '' : 'disabled'}>Próbanyomtatás</button></div></div>`;
}
function boothV(e) {
  const b = e.booth;
  if (!b) return '<div class="empty">Ehhez nincs hozzáférésed.</div>';
  const c = b.cfg, B = window.NYBOOTH;
  B.setCustom(c.custom);
  const ck = (k, t, sub) => `<label class="ck"><input type="checkbox" data-f="bth.${k}" ${c[k] ? 'checked' : ''}>${t}</label>${sub ? `<p class="sub bcks">${sub}</p>` : ''}`;
  const num = (k, t, min, max) => `<label><span>${t}</span><input type="number" min="${min}" max="${max}" data-f="bth.${k}" value="${c[k]}"></label>`;
  const sel = (k, t, L) => `<label><span>${t}</span><select data-f="bth.${k}">${L.map(([v, n]) => `<option value="${v}" ${c[k] === v ? 'selected' : ''}>${h(n)}</option>`).join('')}</select></label>`;
  const txt = (k, t) => `<label><span>${t}</span><input maxlength="200" data-f="bth.${k}" value="${h(c[k])}"></label>`;
  const dir = (e.folders || []).find((f) => !f.p && plain(f.name) === 'szelfik');
  let base = location.hostname; try { if (b.base) base = new URL(b.base).hostname; } catch (_) {}
  const used = `${Math.round((e.fused || 0) / 1048576)} / ${Math.round(b.max / 1048576)} MB`;
  const link = e.anon ? '<p class="notice">Az esemény adatai már anonimizálva vannak, ezért az automata nem használható.</p>'
    : !b.token ? '<p style="max-width:64ch">Egy kamerás gépből (laptop vagy tablet) szelfi-automata lesz: a vendég a képernyőre koppint, visszaszámlálás után elkészül a kép, és QR-kóddal rögtön el is viheti. A gépen csak a linket kell megnyitni, bejelentkezés nélkül.</p><div class="mf" style="justify-content:flex-start"><button class="btn" data-act="bthtok">Automatalink létrehozása</button></div>'
      : `<p class="sub" style="margin-bottom:10px">Ezt írd be a fotós gép böngészőjébe. Kis- és nagybetűvel, kötőjellel vagy anélkül is jó.</p><div class="lk"><code class="burl">${h(boothUrl(e))}</code></div><div class="acts bacts"><a class="btn sm" href="${h(boothUrl(e))}" target="_blank" rel="noopener">Megnyitás</a><button class="ghost sm" data-act="bthcopy">Link másolása</button><button class="ghost sm" data-act="bthnew">Újragenerálás</button><button class="danger sm" data-act="bthoff">Megszüntetés</button></div>
<p class="sub" style="margin-top:10px">A link bejelentkezés nélkül működik, ezért ne tedd ki nyilvánosan. A beállítások itt változtathatók, az automatán nem; a módosítás pár másodperc múlva, a kezdőképernyőn lép életbe.</p>`;
  return `${isLocal(base) && !e.anon ? '<p class="notice">A QR-kódot a vendégek telefonja most nem tudná megnyitni, mert a Nyitány címe localhost. Állíts be saját domaint (DOMAIN vagy APP_URL a .env fájlban); a README „Szelfi-automata” része leírja.</p>' : ''}${featOn(e, 'fajl') ? '' : '<p class="notice">A Fájltár ki van kapcsolva ennél az eseménynél. A képek elmentődnek, de csak akkor látod őket, ha a Beállításokban visszakapcsolod.</p>'}
<div class="sec"><h3>Automatalink</h3>${link}</div>
${b.token ? `<div class="sec" style="margin-top:28px"><h3>Fotós gépek</h3>${b.devs.length ? b.devs.map(boothDev).join('') : '<p class="sub">Még egy gép sem nyitotta meg a linket. Megnyitás után itt választhatod ki, melyik kamerát használja.</p>'}</div>` : ''}
<div class="beallg" style="margin-top:28px"><div class="sec"><div class="sech"><h3>A kép terve</h3><button class="btn sm" data-act="bthedit">Képtervező megnyitása</button></div>
<div class="bprev"><canvas id="bprev" role="img" aria-label="A kép tervének előnézete"></canvas></div><div class="bform"><div class="btypes" role="group" aria-label="Választható képtípusok"><span>Ezek közül választhat a vendég</span>${B.LAYOUTS.map(([v, n]) => `<div class="btype"><label class="ck"><input type="checkbox" data-f="bth.types" value="${v}" ${c.types.includes(v) ? 'checked' : ''}>${h(n)}</label><span class="btacts"><button class="link" data-act="bthedit" data-id="${v}" aria-label="${h(n)}: terv szerkesztése">Terv</button>${c.custom.some((x) => x.id === v) ? `<button class="link" data-act="bthtedit" data-id="${v}" aria-label="${h(n)}: módosítás">Módosítás</button>` : ''}</span></div>`).join('')}${c.custom.length < 8 ? '<div><button class="ghost sm" data-act="bthtnew">+ Saját képtípus</button></div>' : '<p class="sub">Legfeljebb 8 saját képtípus lehet.</p>'}<p class="sub">${c.types.length > 1 ? 'Koppintás után az automatán megjelenik a választó, a típusok előnézetével.' : 'Egy típusnál nincs választó, koppintásra rögtön indul a fotózás.'}</p></div>${c.types.length > 1 ? sel('layout', 'Előre kijelölt típus (ezt mutatja az előnézet)', B.LAYOUTS.filter((l) => c.types.includes(l[0]))) : ''}</div></div>
<div class="sec"><h3>Képek és megosztás</h3><div class="bform">${ck('autoSave', 'Képek mentése a Fájltár Szelfik mappájába')}${ck('showQr', 'QR-kód a kész kép mellett', c.autoSave ? 'A vendég a telefonjával beolvassa, és letölti vagy továbbküldi a képét.' : 'Csak akkor jelenik meg, ha a képek mentése be van kapcsolva.')}${ck('saveSingles', 'Az egyes felvételek mentése külön is', 'Több tárhelyet foglal: minden felvétel külön fájl lesz.')}${ck('mailEnabled', 'E-mail küldés az automatáról', 'A vendég beírja a címét, vagy beolvassa a belépője QR-kódját. A levél az Elküldött levelek közé kerül.')}${ck('screenAsk', 'A vendég engedheti a képét az üdvözlő tévére', 'Csak az kerül ki, amire a vendég rákoppintott. Kikapcsolva a kivetítő egy szelfit sem mutat.')}
<p class="sub">${b.count ? `Eddig ${b.count} kép készült.` : 'Még nem készült kép.'} Az esemény fájltárában ${used} foglalt.</p>${dir && featOn(e, 'fajl') ? `<div><button class="ghost sm" data-act="bthfiles" data-id="${dir.id}">Szelfik mappa megnyitása</button></div>` : ''}</div></div>
<div class="sec"><h3>Fotózás</h3><div class="bform">${num('countdown', 'Visszaszámlálás (másodperc)', 1, 10)}${sel('res', 'Felbontás', B_RES)}<div class="bdevr">${sel('sound', 'Hangeffektek', B_SND)}<button class="ghost" data-act="bthsnd" ${c.sound === 'ki' ? 'disabled' : ''}>Meghallgatás</button></div>${ck('showCancel', 'Mégse gomb fotózás közben')}${ck('mirrorPreview', 'Tükrözött előnézet (mint egy tükör)')}${ck('mirrorPhoto', 'A kész kép is legyen tükrözött')}</div></div>
<div class="sec"><h3>Nyomtatás</h3><div class="bform">${ck('printEnabled', 'Nyomtatás gomb megjelenítése', 'A fotós gépre kötött nyomtatóra küldi, 10×15-ös lapra.')}${num('idleTimeout', 'Visszatérés a kezdőképernyőre (másodperc)', 5, 600)}</div></div>
<div class="sec"><h3>Kezdőképernyő</h3><div class="bform">${txt('title', 'Cím')}${txt('subtitle', 'Alcím')}${ck('fullscreen', 'Teljes képernyő az első koppintásra')}${ck('hideCursor', 'Egérmutató elrejtése')}</div></div></div>`;
}
/** A képterv előnézete a lapon; a hátterek és logók egyszer töltődnek le eseményenként. */
const bpr = { key: '', ev: '', ds: null, assets: {} };
async function boothPrev() {
  const cv = $('#bprev'), e = ev();
  if (!cv || !e || !e.booth) return;
  const B = window.NYBOOTH, key = e.id + e.name + JSON.stringify([e.booth.designs, e.booth.cfg.custom]), l = e.booth.cfg.layout;
  if (bpr.ev !== e.id) { bpr.ev = e.id; bpr.assets = {}; }
  B.setCustom(e.booth.cfg.custom);
  if (bpr.key !== key) { bpr.key = key; bpr.ds = B.fullDesigns(e.booth.designs, e.name); }
  const ds = bpr.ds, store = bpr.assets, [W, H] = B.SIZE[l], s = 900 / Math.max(W, H);
  const draw = () => { cv.width = Math.round(W * s); cv.height = Math.round(H * s); const x = cv.getContext('2d'); x.scale(s, s); B.renderDesign(x, l, ds[l], () => null, false, store); };
  draw();
  await B.loadAssets(ds, (a) => `/api/events/${e.id}/booth/assets/${encodeURIComponent(a)}`, store);
  if (cv.isConnected) draw();
}
const btNew = () => `<h2>Saját képtípus</h2><div class="fg" style="margin-top:14px"><label style="grid-column:1/-1"><span>Név (ezt látja a vendég)</span><input id="btn" maxlength="40" placeholder="például Álló hatos"></label>
<label><span>Lapforma</span><select id="btp">${Object.entries(window.NYBOOTH.PAPERS).map(([k, p]) => `<option value="${k}">${p[0]}</option>`).join('')}</select></label>
<label><span>Hány fotó készüljön</span><select id="bts">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
<p class="sub" style="margin-top:8px">A létrehozás után megnyílik a képtervező, ahol a fotóhelyeket, feliratokat és a hátteret alakíthatod. A lapforma és a fotók száma később nem módosítható.</p>
<p class="err" id="bterr" hidden></p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="bthtadd">Létrehozás</button></div>`;
const btEdit = () => `<h2>Képtípus módosítása</h2><label style="margin-top:14px;display:block"><span>Név (ezt látja a vendég)</span><input id="btn" maxlength="40" value="${h(S.btd.name)}"></label>
<p class="err" id="bterr" hidden></p><div class="mf"><button class="danger l" data-act="bthtdel">Törlés</button><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="bthtsave">Mentés</button></div>`;
function boothEdit(e, layout) {
  window.NYBOOTH.setCustom(e.booth.cfg.custom);
  const url = `/api/events/${e.id}/booth`;
  window.NYBOOTHED.open({
    name: e.name, layout: layout || e.booth.cfg.layout, designs: e.booth.designs, toast,
    url: (a) => `${url}/assets/${encodeURIComponent(a)}`,
    upload: async (blob) => {
      let r;
      try { r = await fetch(url + '/assets', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': blob.type, 'X-Nyitany': '1' }, body: blob }); } catch (_) { throw new Error('Nincs kapcsolat a szerverrel.'); }
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d && d.error) || 'A feltöltés nem sikerült.');
      return d.id;
    },
    save: async (o) => { await api('PATCH', url, o); toast('Képterv mentve, pár másodpercen belül az automatán is életbe lép'); },
    closed: refresh,
  });
}

// --- ruhatár
const allGuests = (e) => e.regs.flatMap((r) => r.guests.map((g) => ({ g, r })));
/** A legkisebb szabad fogasszám (a kézzel adott, nem szám jellegű számokat kihagyja). */
function nextNo(e) {
  const used = new Set(allGuests(e).map((x) => x.g.ck).filter(Boolean).map(String));
  for (let i = 1; i < 100000; i++) if (!used.has(String(i))) return String(i);
  return '';
}
function cloakCount(e) {
  const L = allGuests(e), inn = L.filter((x) => x.g.ck).length, out = L.filter((x) => x.g.ckOut).length;
  return `<span class="sub">Ruhatárban</span><div class="ckcount"><b>${inn}</b> <span class="sub">kabát</span></div><p class="sub" style="margin-top:6px">${out ? `${out} már elvitte` : 'Még senki nem vitte el a kabátját.'}</p>`;
}
function cloakAct(e) {
  const x = S.ckg && findG(e, S.ckg);
  if (!x || !x.g) return '';
  const { g, r } = x, tb = e.tables.find((t) => t.id === g.tb);
  const who = `<div class="who"><b>${h(g.n)}</b><small><span class="mono">${h(g.code)}</span>${tb ? ', ' + h(tb.name) : ''}</small></div>`;
  if (r.cancelled) return `<div class="cka bad">${who}<p>Lemondott jelentkezés, ezzel a belépővel nem adható le kabát.</p><div class="acts"><button class="ghost sm" data-act="ckx">Bezárás</button></div></div>`;
  if (g.ck) return `<div class="cka on">${who}<div class="ckno"><span>Fogas</span><b>${h(g.ck)}</b></div><p class="sub">Leadva ${hhmm(g.ckT)}. Add oda a kabátot, aztán nyomd meg a Kiadva gombot.</p>
<div class="acts"><button class="btn" data-act="ckout" data-id="${g.id}">Kiadva</button><button class="ghost" data-act="ckx">Mégse</button><button class="link" data-act="ckundo" data-id="${g.id}">Leadás visszavonása</button></div></div>`;
  return `<div class="cka">${who}${g.ckOut ? `<p class="sub">Korábban a(z) ${h(g.ckOut)}. fogason volt, ${hhmm(g.ckOutT)}-kor elvitte. <button class="link" data-act="ckundo" data-id="${g.id}">Kiadás visszavonása</button></p>` : ''}
<div class="ckform"><label><span>Fogasszám (a cédulán lévő szám)</span><input id="ckno" inputmode="numeric" autocomplete="off" maxlength="12" value="${h(nextNo(e))}"></label><button class="btn" data-act="ckin2" data-id="${g.id}">Leadás</button><button class="ghost" data-act="ckx">Mégse</button></div></div>`;
}
function cloakRows(e) {
  const q = plain(S.kq.trim());
  let L = allGuests(e).filter((x) => !x.r.cancelled);
  if (q) L = L.filter(({ g, r }) => (g.ck && plain(g.ck) === q) || plain(g.n + ' ' + g.code + ' ' + r.code).includes(q)).sort((a, b) => (b.g.ck && plain(b.g.ck) === q) - (a.g.ck && plain(a.g.ck) === q)).slice(0, 12);
  else L = L.filter((x) => x.g.ck || x.g.ckOut).sort((a, b) => Math.max(b.g.ckT || 0, b.g.ckOutT || 0) - Math.max(a.g.ckT || 0, a.g.ckOutT || 0)).slice(0, 10);
  return (q ? '' : '<p class="sub">Legutóbb</p>') + (L.map(({ g }) => `<div class="ckr"><div class="who"><b>${h(g.n)}</b><small class="mono">${h(g.code)}</small>${g.ck ? `<span class="in-ok">Fogas: ${h(g.ck)}, leadva ${hhmm(g.ckT)}</span>` : g.ckOut ? `<span class="sub">A(z) ${h(g.ckOut)}. fogasról elvitte ${hhmm(g.ckOutT)}</span>` : ''}</div>${g.ck ? `<button class="btn sm" data-act="ckout" data-id="${g.id}">Kiadva</button>` : `<button class="ghost sm" data-act="ckpick" data-id="${g.id}">Leadás</button>`}</div>`).join('')
    || `<p class="sub" style="padding:12px 0">${q ? 'Nincs ilyen vendég, kód vagy fogasszám.' : 'Még senki nem adott le kabátot.'}</p>`);
}
function cloakV(e) {
  return `<div class="ckbox">
<div class="scanpane">${camV()}
<div id="scanres" aria-live="polite">${scanV()}</div>
${camOK() ? '<p class="sub">Leadáskor és kiadáskor is a vendég QR-kódját olvasd be: a rendszer megmondja, kap-e számot, vagy melyik fogason van a kabátja.</p><div class="camrow"><label class="filelbl"><input type="file" id="qrfile" accept="image/*" capture="environment" hidden>Beolvasás fotóról</label></div>' : ''}</div>
<div><div id="ckact">${cloakAct(e)}</div><div class="panel" id="ckc2">${cloakCount(e)}</div>
<p class="or" style="margin:18px 0 12px">vagy keresés kézzel</p>
<label><span>Név, belépőkód vagy fogasszám</span><input id="kq" class="ckin" type="search" placeholder="Név, kód vagy szám" value="${h(S.kq)}" autocomplete="off"></label>
<div id="cklist">${cloakRows(e)}</div></div></div>`;
}
function updCloak() {
  const e = ev(); if (!e || S.tab !== 'ruhatar') return;
  const set = (el, html) => { if (el && el.nyLast !== html) { el.innerHTML = html; el.nyLast = html; } };
  const a = $('#scanres'); if (a) a.innerHTML = scanV();
  // a kitöltés alatt álló fogasszám-mezőt nem írjuk felül
  if (!(document.activeElement && document.activeElement.id === 'ckno')) set($('#ckact'), cloakAct(e));
  set($('#ckc2'), cloakCount(e));
  set($('#cklist'), cloakRows(e));
}
async function doCloakScan(code) {
  const e = ev(), c = String(code).toUpperCase().replace(/\s+/g, '');
  const hit = allGuests(e).find((x) => x.g.code === c);
  if (!hit) { S.ckg = null; S.scan = { k: 'bad', t: 'Ismeretlen kód: ' + c, d: 'Ez a belépő nem ehhez az eseményhez tartozik.' }; beep(false); updCloak(); return; }
  S.scan = null; S.ckg = hit.g.id; beep(!hit.r.cancelled);
  updCloak(); focusCk();
  // közben más is dolgozhatott a ruhatárban: frissítünk, de a megnyitott vendég marad
  try { await loadEv(); updCloak(); } catch (_) {}
}
function focusCk() { const i = $('#ckno'); if (i && !narrow()) { i.focus(); i.select(); } }

// --- kivetítő
const SCREENS = [
  ['belep', 'Beléptetés', 'Nagy betűvel az épp belépő vendég neve és asztala, a terem rajzán kiemelve az asztalával. Két érkezés között az esemény neve és a bent lévők száma látszik.'],
  ['udv', 'Üdvözlő tévé', 'Egész este futó üdvözlőkép: az esemény neve, óra és az alábbi üzenetek váltakozva. Belépéskor az üdvözlés elhalványul, és a helyén néhány másodpercig az érkező neve és asztala látszik.'],
  ['szav', 'Szavazás eredménye', 'A nyitott (vagy a legutóbb lezárt) szavazás állása élőben, oszlopokkal. Nevek nélkül.'],
  ['kep', 'Szelfik', 'Csak a szelfi-automata képei, teljes képernyőn váltakozva: azok, amelyekre a vendég engedélyt adott.'],
];
// a kivetítő színkombói: [azonosító, név, alap, foltok…, a folyó világosabb szín] (a színek a public/screen.css-ben)
const SCR_THEMES = [
  ['ejfel', 'Éjféli neon', '#0d0a2b', '#6d28d9', '#db2777', '#1d4ed8', '#c6ff3d'],
  ['naplemente', 'Naplemente', '#3b0a1a', '#ea580c', '#be123c', '#f59e0b', '#5eead4'],
  ['smaragd', 'Smaragd', '#022c22', '#059669', '#0e7490', '#65a30d', '#fda4af'],
  ['pezsgo', 'Pezsgő', '#1c1609', '#a16207', '#78350f', '#ca8a04', '#fef3c7'],
  ['jeg', 'Jégkristály', '#071526', '#0891b2', '#4f46e5', '#a21caf', '#fde047'],
  ['rozsa', 'Rózsaszín álom', '#ffe4ec', '#fb7185', '#f9a8d4', '#fdba74', '#ffffff'],
  ['bordo', 'Bordó és arany', '#1a0509', '#991b1b', '#881337', '#92400e', '#e7c66b'],
];
const themeSw = (t, on) => `<button class="thsw ${on ? 'on' : ''}" data-act="scrtheme" data-id="${t[0]}" aria-pressed="${on}" title="${h(t[1])}"><i style="background:radial-gradient(circle at 25% 30%,${t[3]} 0 30%,transparent 55%),radial-gradient(circle at 75% 35%,${t[4]} 0 30%,transparent 58%),radial-gradient(circle at 45% 85%,${t[5]} 0 30%,transparent 60%),${t[2]}"><b style="background:${t[6]};filter:blur(5px)"></b></i><span>${h(t[1])}</span></button>`;
// saját színkombók (eseményenként legfeljebb 3): ugyanolyan csempe, alatta Szerkesztés
const SCR_OWN_MAX = 3;
const ownSw = (c) => [c.id, c.name, c.bg, c.b1, c.b2, c.b3, c.fl];
/** A kivetítő ugyanígy számol (public/screen.js): a szöveg színe az alapszín világosságából. */
const lum = (hex) => { const n = parseInt(String(hex).slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const thVars = (d) => { const light = lum(d.bg) > 0.35; return { ink: light ? '#1a1a1a' : '#ffffff', sh: light && lum(d.fl) > 0.5 ? d.b1 : d.fl }; };
/** Kicsinyített kivetítő a szerkesztőben: háttér, foltok, folyó szín, egy érkező vendég. */
const thPrev = (d) => { const v = thVars(d); return `<div class="thpv" style="background:${d.bg};color:${v.ink}"><i style="background:${d.b1};left:-12%;top:-18%"></i><i style="background:${d.b2};right:-16%;top:8%"></i><i style="background:${d.b3};left:22%;bottom:-38%"></i><b style="background:${d.fl}"></b><div class="thpt"><small style="background:${v.sh};color:${d.bg}">Üdvözlünk</small><strong>Kiss Anna</strong><span style="border-color:${v.sh}">3. asztal</span></div></div>`; };
function thFormV() {
  const d = S.thd;
  const col = (k, lab) => `<label class="thcol"><input type="color" data-th="${k}" value="${h(d[k])}" aria-label="${lab}"><span>${lab}</span></label>`;
  return `<h2>${d.id ? 'Színkombó szerkesztése' : 'Saját színkombó'}</h2>
<div class="thform"><div><label><span>Név</span><input id="thname" value="${h(d.name)}" maxlength="40" placeholder="például Iskolai színek"></label>
<div class="thcols">${col('bg', 'Alapszín')}${col('b1', '1. folt')}${col('b2', '2. folt')}${col('b3', '3. folt')}${col('fl', 'Folyó szín')}</div>
<p class="sub">Az alapszín a háttér; a három folt elmosva, lassan vándorol rajta, előttük úszik a folyó szín. A kiemelések (pl. az asztal jele) a folyó színt kapják. A szöveg színét az alapszínhez igazítjuk.</p></div>
<div><div id="thprev">${thPrev(d)}</div><p class="sub" style="margin-top:6px">Előnézet</p></div></div>
<p class="err" id="therr" hidden></p><div class="mf">${d.id ? '<button class="danger l" data-act="scrthdel">Törlés</button>' : ''}<button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="scrthsave">${d.id ? 'Mentés' : 'Létrehozás és kiválasztás'}</button></div>`;
}
const screenUrl = (e, m) => `${location.origin}/kivetito/${e.screen.token}?m=${m}`;
function screenV(e) {
  const sc = e.screen;
  if (!sc) return '<div class="empty">Ehhez nincs hozzáférésed.</div>';
  if (!sc.token) return `<div class="sec"><h3>Kivetítő és üdvözlő tévé</h3><p style="max-width:62ch">A bejáratnál vagy a teremben lévő tévén, kivetítőn megjelenítheted, ki érkezett és hol ül, egy folyamatos üdvözlőképet, vagy a szavazás állását. A tévén csak egy linket kell megnyitni a böngészőben, bejelentkezés nélkül.</p><div class="mf" style="justify-content:flex-start"><button class="btn" data-act="scrtok">Kivetítő link létrehozása</button></div></div>`;
  return `<div class="scrg">${SCREENS.map(([m, t, d]) => `<div class="scrc"><h3>${t}</h3><p class="sub">${d}</p><div class="lk"><code>${h(screenUrl(e, m))}</code></div><div class="acts"><a class="btn sm" href="${h(screenUrl(e, m))}" target="_blank" rel="noopener">Megnyitás</a><button class="ghost sm" data-act="scrcopy" data-id="${m}">Link másolása</button></div></div>`).join('')}</div>
<p class="sub" style="margin-top:14px">A tévén nyisd meg a linket a böngészőben, és tedd teljes képernyőre (F11, vagy koppints a képernyőre). A link bejelentkezés nélkül működik, ezért ne tedd ki nyilvánosan.</p>
<div class="sec" style="margin-top:28px"><h3>Beléptető kivetítők</h3><p class="sub" style="margin-bottom:10px;max-width:72ch">A beléptetés kivetítője megnyitáskor egy 4 jegyű kódot mutat. A beléptető a saját telefonján, a Beléptetés lapon a „Kivetítő párosítása” gombbal írja be, és onnantól az a kivetítő csak az ő beléptetéseit mutatja. Így több bejáratnál mindegyik monitoron a saját vendégei jelennek meg.</p>
${(sc.pairs || []).length ? (sc.pairs || []).map((p) => `<div class="ckr"><div class="who"><b>${h(p.by || 'Beléptető')}</b><small>párosítva ${hhmm(p.at)}${p.live ? ', működik' : ', most nem jelentkezik'}</small></div><button class="ghost sm" data-act="unpair" data-id="${h(p.id)}">Leválasztás</button></div>`).join('') : '<p class="sub">Még nincs párosított beléptető kivetítő.</p>'}</div>
<div class="sec" style="margin-top:28px"><h3>Színkombó</h3><p class="sub" style="margin-bottom:12px">Elmosott színfoltok a háttérben, előttük a világosabb szín lassan folyik ide-oda, folyton változó formában. A változás pár másodpercen belül megjelenik a nyitott kivetítőkön. Ha egy tévén mást szeretnél, a linkhez írd hozzá: <code>&amp;t=</code> és a kombó neve (pl. <code>&amp;t=smaragd</code>).</p>
<div class="thg">${SCR_THEMES.map((t) => themeSw(t, (sc.theme || 'ejfel') === t[0])).join('')}${(sc.themes || []).map((c) => `<div class="thc">${themeSw(ownSw(c), sc.theme === c.id)}<button class="link thedit" data-act="scrthedit" data-id="${h(c.id)}">Szerkesztés</button></div>`).join('')}${(sc.themes || []).length < SCR_OWN_MAX ? '<button class="thnew" data-act="scrthnew"><i aria-hidden="true">+</i><span>Saját színkombó</span></button>' : ''}</div>
<p class="sub" style="margin-top:10px">Saját színkombóból legfeljebb ${SCR_OWN_MAX} lehet eseményenként${(sc.themes || []).length ? ` (most ${(sc.themes || []).length})` : ''}.</p></div>
<div class="beallg" style="margin-top:28px"><div class="sec"><h3>Üzenetek az üdvözlő tévén</h3><label><span>Soronként egy üzenet, váltakozva jelennek meg</span><textarea data-f="scr.msgs" rows="6" placeholder="Ruhatár a bejárattól balra&#10;Vacsora 20:00-kor&#10;Nyitótánc 21:00-kor">${h((sc.msgs || []).join('\n'))}</textarea></label></div>
<div class="sec"><h3>Beállítások</h3><label class="ck"><input type="checkbox" data-f="scr.names" ${sc.names ? 'checked' : ''}>Az érkező vendég nevének mutatása</label><p class="sub" style="margin-top:6px">Kikapcsolva a kivetítő csak az asztalt mutatja, nevet nem.</p>
<div class="mf" style="justify-content:flex-start"><button class="ghost" data-act="scrping">Próbaüdvözlés küldése</button><button class="danger" data-act="scrnew">Link újragenerálása</button></div>
<p class="sub">A próbaüdvözlés néhány másodpercre egy „Próba Vendég”-et mutat minden nyitott kivetítőn, így a helyszínen kipróbálhatod. Újrageneráláskor a régi link azonnal megszűnik.</p></div></div>`;
}

// --- szavazás
const PST = { draft: ['Piszkozat', 'b-foglalt'], open: ['Nyitott', 'b-fizetve'], closed: ['Lezárva', 'b-lemondva'] };
const AUD = { bent: 'a már beléptetett vendégek kapják', mind: 'minden vendég megkapja' };
function pollCard(e, p) {
  const mx = Math.max(1, ...p.opts.map((o) => o.votes));
  const acts = [];
  if (p.status === 'draft') acts.push(`<button class="btn sm" data-act="psend" data-id="${p.id}" ${p.waiting ? '' : 'disabled'}>Kiküldés (${p.waiting})</button>`, `<button class="ghost sm" data-act="pedit" data-id="${p.id}">Szerkesztés</button>`);
  if (p.status === 'open') { if (p.waiting) acts.push(`<button class="btn sm" data-act="psend" data-id="${p.id}">Kiküldés az újaknak (${p.waiting})</button>`); acts.push(`<button class="ghost sm" data-act="pclose" data-id="${p.id}">Lezárás</button>`); }
  if (p.status === 'closed') acts.push(`<button class="ghost sm" data-act="preopen" data-id="${p.id}">Újranyitás</button>`);
  acts.push(`<button class="link" data-act="pdel" data-id="${p.id}">Törlés</button>`);
  const note = p.status === 'draft' ? (p.waiting ? `Kiküldéskor ${p.waiting} címzett kapja meg.` : p.audience === 'bent' ? 'Még nincs bent olyan vendég, akinek van e-mail címe. A bál alatt, beléptetés után küldd ki.' : 'Még nincs e-mail címmel rendelkező vendég.')
    : `${p.sent} szavazólap kiment, ${p.votes} szavazat érkezett${p.sent ? ` (${Math.round(p.votes / p.sent * 100)}%)` : ''}.${p.status === 'open' && p.waiting ? ` Azóta ${p.waiting} újabb vendég kaphatná meg.` : ''}`;
  return `<section class="poll"><div class="sech"><h3 style="text-transform:none;letter-spacing:-.01em;font-size:19px">${h(p.q)}</h3><span class="badge ${PST[p.status][1]}">${PST[p.status][0]}</span></div>
<div class="rows">${p.opts.map((o) => `<div class="row"><span>${h(o.label)}</span><span class="tr"><i style="width:${o.votes / mx * 100}%"></i></span><span class="v"><b>${o.votes}</b> szavazat${p.votes ? ` · ${Math.round(o.votes / p.votes * 100)}%` : ''}</span></div>`).join('')}</div>
<p class="sub" style="margin-top:10px">${note} A szavazólapot ${AUD[p.audience]}, akinek van e-mail címe; egy címre egy szavazat jut.</p>
<div class="acts" style="margin-top:10px">${acts.join('')}</div></section>`;
}
function pollV(e) {
  return `<div class="tool"><p class="sub" style="flex:1;margin:0">Írj ki szavazást, és egy gombbal kiküldheted e-mailben. A vendégek a levélben lévő gombbal szavaznak, a rendszer pedig élőben számol. Az eredményt a kivetítőn is mutathatod.</p><button class="btn" data-act="pnew">+ Új szavazás</button></div>
${e.polls.length ? e.polls.map((p) => pollCard(e, p)).join('') : '<div class="empty">Még nincs szavazás. Például: „Ki legyen az est bálkirálynője?”</div>'}`;
}
function pollFormV() {
  const d = S.pd;
  return `<h2>${d.id ? 'Szavazás szerkesztése' : 'Új szavazás'}</h2>
<div class="fg" style="margin-top:14px;grid-template-columns:1fr"><label><span>Kérdés</span><input id="pq" value="${h(d.q)}" maxlength="300" placeholder="Ki legyen az est bálkirálynője?"></label>
<label><span>Lehetőségek (soronként egy, 2–12 darab)</span><textarea id="po" rows="6" placeholder="Kovács Anna&#10;Nagy Lili&#10;Szabó Réka">${h(d.o)}</textarea></label>
<label><span>Kik kapják meg?</span><select id="pa"><option value="bent" ${d.a === 'bent' ? 'selected' : ''}>Csak a már beléptetett vendégek</option><option value="mind" ${d.a === 'mind' ? 'selected' : ''}>Minden vendég, akinek van e-mail címe</option></select></label></div>
<p class="sub" style="margin-top:10px">Mentés után a Kiküldés gombbal megy ki a levél. Ha később újabb vendégek érkeznek, nekik is kiküldheted.</p>
<p class="err" id="perr2" hidden></p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="psave">Mentés</button></div>`;
}

// --- fájltár: mappák, hozzáférés, előnézet (mint egy Google Drive)
const fsize = (n) => (n >= 1048576 ? (n / 1048576).toLocaleString('hu-HU', { maximumFractionDigits: 1 }) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB');
const INLINE = ['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'text/plain', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm', 'video/mp4', 'video/webm'];
const FROLES = [['none', 'Nincs hozzáférés'], ['view', 'Megtekintő'], ['edit', 'Szerkesztő']];
const froleTxt = (r) => (FROLES.find((x) => x[0] === r) || ['', ''])[1];
const fext = (n) => ((String(n).match(/\.([a-z0-9]{1,8})$/i) || [])[1] || '').toLowerCase();
const TEXT_EXT = ['txt', 'csv', 'tsv', 'md', 'json', 'log', 'xml', 'yml', 'yaml', 'ini', 'srt', 'vtt'];
/** Milyen előnézet jár a fájlhoz: img, svg, pdf, video, audio, text, vagy semmi. */
function pvKind(f) {
  const m = f.mime, x = fext(f.name);
  if (/^image\/(png|jpeg|gif|webp)$/.test(m)) return 'img';
  if (m === 'image/svg+xml' || x === 'svg') return 'svg';
  if (m === 'application/pdf') return 'pdf';
  if (/^video\/(mp4|webm)$/.test(m)) return 'video';
  if (/^audio\//.test(m) && INLINE.includes(m)) return 'audio';
  if (/^text\//.test(m) || m === 'application/json' || TEXT_EXT.includes(x)) return f.size <= 2 * 1048576 ? 'text' : null;
  return null;
}
/** Fájltípus-jelvény: rövid felirat és színcsoport. */
function fbadge(f) {
  const x = fext(f.name), k = pvKind(f);
  const grp = k === 'img' || k === 'svg' ? 'img' : k === 'pdf' ? 'pdf' : k === 'video' || k === 'audio' ? 'med' : ['doc', 'docx', 'odt', 'rtf'].includes(x) ? 'doc' : ['xls', 'xlsx', 'ods', 'csv'].includes(x) ? 'xls' : ['ppt', 'pptx', 'odp', 'key'].includes(x) ? 'ppt' : ['zip', 'rar', '7z'].includes(x) ? 'zip' : 'etc';
  return `<i class="fic fic-${grp}" aria-hidden="true">${h((x || '?').slice(0, 4).toUpperCase())}</i>`;
}
const FOLDER_SVG = '<svg class="fdi" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.4l2 2h8.6A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg>';
const LOCK_SVG = '<svg class="lki" viewBox="0 0 24 24" aria-label="Korlátozott hozzáférés"><path d="M7 10V8a5 5 0 0 1 10 0v2h1v10H6V10zm2 0h6V8a3 3 0 0 0-6 0z"/></svg>';
const fdirOf = (e, id) => (id == null ? null : e.folders.find((f) => f.id === id) || null);
/** A mappa útvonala a gyökértől: [mappa, …]. */
function fpath(e, id) { const p = []; for (let f = fdirOf(e, id), n = 0; f && n < 50; f = fdirOf(e, f.p), n++) p.unshift(f); return p; }
/** Szerep a mappában (a gyökérben mindenki szerkesztő). */
const fdirRole = (e, id) => (id == null ? 'edit' : fdirOf(e, id)?.role || 'none');
/** Korlátozott-e a mappa (vagy egy szülője): nem mindenki szerkesztheti az eseményen. */
const fRestricted = (e, f) => fpath(e, f.id).some((x) => x.acl.custom && (x.acl.all !== 'edit' || Object.values(x.acl.users || {}).some((r) => r !== 'edit')));
/** Mappa hozzáférésének rövid leírása. */
function aclTxt(e, f) {
  const c = fpath(e, f.id).reverse().find((x) => x.acl.custom);
  if (!c) return 'Mindenki szerkesztheti, aki az eseményhez hozzá van rendelve.';
  const n = Object.keys(c.acl.users || {}).length;
  return `${c.id === f.id ? '' : `A(z) „${h(c.name)}” mappa beállítását követi. `}Mindenki az eseményen: ${froleTxt(c.acl.all).toLowerCase()}${n ? `, ${n} személynek külön beállítva` : ''}.`;
}
const fsort = (a, b) => a.name.localeCompare(b.name, 'hu', { numeric: true, sensitivity: 'base' });
function fItems(e) {
  return { dirs: e.folders.filter((f) => f.p === S.fdir).sort(fsort), files: e.files.filter((f) => f.dir === S.fdir).sort(fsort) };
}

function filesV(e) {
  if (S.fdir && !fdirOf(e, S.fdir)) S.fdir = null;
  const here = fdirOf(e, S.fdir), role = fdirRole(e, S.fdir), ed = role === 'edit';
  const { dirs, files } = fItems(e);
  fselPrune(e);
  const sel = (k) => S.fsel.has(k), ck = (k, name) => `<input type="checkbox" data-fsel="${k}" aria-label="Kijelölés: ${h(name)}" ${sel(k) ? 'checked' : ''}>`;
  const crumbs = [`<button class="crumb" data-act="fdir" data-id="" data-fdrop="root">Fájltár</button>`, ...fpath(e, S.fdir).map((f) => `<button class="crumb" data-act="fdir" data-id="${f.id}" data-fdrop="${f.id}">${h(f.name)}</button>`)].join('<span class="crsep" aria-hidden="true">›</span>');
  const grid = S.fview !== 'list';
  const dirEl = (f) => grid
    ? `<div class="ftile dir ${sel('fo:' + f.id) ? 'sel' : ''}" draggable="${ed && f.role === 'edit'}" data-drag="fo:${f.id}" data-fdrop="${f.role === 'edit' ? f.id : ''}"><label class="fsel">${ck('fo:' + f.id, f.name)}</label><button class="fopen" data-act="fdir" data-id="${f.id}">${FOLDER_SVG}<span class="fnm">${h(f.name)}</span>${fRestricted(e, f) ? LOCK_SVG : ''}</button><button class="fmore" data-act="fmenu" data-id="fo:${f.id}" aria-label="Műveletek: ${h(f.name)}">⋯</button></div>`
    : `<tr class="frow dir ${sel('fo:' + f.id) ? 'sel' : ''}" draggable="${ed && f.role === 'edit'}" data-drag="fo:${f.id}" data-fdrop="${f.role === 'edit' ? f.id : ''}"><td class="pickcell"><label class="fselc">${ck('fo:' + f.id, f.name)}</label></td><td class="cardh"><button class="fopen" data-act="fdir" data-id="${f.id}">${FOLDER_SVG}<b>${h(f.name)}</b>${fRestricted(e, f) ? LOCK_SVG : ''}</button></td><td class="n nw">${(() => { const n = e.files.filter((x) => x.dir === f.id).length + e.folders.filter((x) => x.p === f.id).length; return n ? `${n} elem` : 'üres'; })()}</td><td>${h(f.by)}</td><td class="nw">${tm(f.t)}</td><td class="nw">${f.role === 'view' ? '<span class="sub">megtekintő</span>' : ''}</td><td class="nw"><button class="fmore" data-act="fmenu" data-id="fo:${f.id}" aria-label="Műveletek: ${h(f.name)}">⋯</button></td></tr>`;
  const thumb = (f) => (pvKind(f) === 'img' ? `<img src="/api/files/${f.id}?inline=1" alt="" loading="lazy" decoding="async">` : fbadge(f));
  const fileEl = (f) => grid
    ? `<div class="ftile ${sel('fi:' + f.id) ? 'sel' : ''}" draggable="${f.edit}" data-drag="fi:${f.id}"><label class="fsel">${ck('fi:' + f.id, f.name)}</label><button class="fopen" data-act="fview" data-id="${f.id}"><span class="fth">${thumb(f)}</span><span class="fnm">${h(f.name)}</span><span class="sub fmeta">${fsize(f.size)} · ${h(f.by)}</span></button><button class="fmore" data-act="fmenu" data-id="fi:${f.id}" aria-label="Műveletek: ${h(f.name)}">⋯</button></div>`
    : `<tr class="frow ${sel('fi:' + f.id) ? 'sel' : ''}" draggable="${f.edit}" data-drag="fi:${f.id}"><td class="pickcell"><label class="fselc">${ck('fi:' + f.id, f.name)}</label></td><td class="cardh"><button class="fopen" data-act="fview" data-id="${f.id}">${fbadge(f)}<b>${h(f.name)}</b></button></td><td class="n nw">${fsize(f.size)}</td><td>${h(f.by)}</td><td class="nw">${tm(f.t)}</td><td class="nw"><a class="link" href="/api/files/${f.id}" download>Letöltés</a></td><td class="nw"><button class="fmore" data-act="fmenu" data-id="fi:${f.id}" aria-label="Műveletek: ${h(f.name)}">⋯</button></td></tr>`;
  const body = !dirs.length && !files.length
    ? `<div class="empty fempty">${here ? 'Ez a mappa üres.' : 'Még nincs fájl a fájltárban.'}${ed ? ' Húzd ide a fájlokat, vagy használd a Feltöltés gombot.' : ''}</div>`
    : grid
      ? `${dirs.length ? `<h4 class="fgh">Mappák</h4><div class="fgrid dirs">${dirs.map(dirEl).join('')}</div>` : ''}${files.length ? `<h4 class="fgh">Fájlok</h4><div class="fgrid">${files.map(fileEl).join('')}</div>` : ''}`
      : `<div class="scroll"><table class="stack ftab"><thead><tr><th class="pickcell"><input type="checkbox" id="fselall" aria-label="Az összes kijelölése ebben a mappában" ${S.fsel.size && S.fsel.size === dirs.length + files.length ? 'checked' : ''}></th><th>Név</th><th class="n">Méret</th><th>Tulajdonos</th><th>Időpont</th><th></th><th></th></tr></thead><tbody>${dirs.map(dirEl).join('')}${files.map(fileEl).join('')}</tbody></table></div>`;
  return `<div class="ftool"><nav class="crumbs" aria-label="Mappa">${crumbs}</nav>
<div class="acts"><div class="chips"><button class="chip ${grid ? 'on' : ''}" data-act="fviewm" data-id="grid">Rács</button><button class="chip ${grid ? '' : 'on'}" data-act="fviewm" data-id="list">Lista</button></div>
${files.some((f) => canSelfie(e, f)) ? '<button class="ghost sm" data-act="sfmail" data-id="">Szelfi küldése e-mailben</button>' : ''}${here && here.share ? `<button class="ghost sm" data-act="fshare" data-id="${here.id}">Hozzáférés</button>` : ''}${ed ? `<button class="ghost sm" data-act="fnewdir">+ Új mappa</button><label class="btn sm fupb"><input type="file" id="fup" multiple hidden>Feltöltés</label>` : ''}</div></div>
${here ? `<p class="sub facl">${fRestricted(e, here) ? LOCK_SVG : ''}${aclTxt(e, here)}${role === 'view' ? ' <b>Te megtekintő vagy:</b> megnyithatod és letöltheted a fájlokat, de nem módosíthatsz.' : ''}</p>` : ''}
${S.upl ? `<div class="fupl" role="status"><b>${h(S.upl)}</b> <span class="sub">Ne zárd be az oldalt.</span></div>` : ''}
<div id="fbar">${fbarV(e)}</div>
<div id="fdrop" class="fzone ${ed ? 'can' : ''} ${S.fsel.size ? 'selm' : ''}">${body}</div>
<p class="sub" style="margin-top:14px">Az esemény fájltára összesen ${fsize(e.fused || 0)} (a keret 500 MB, fájlonként 25 MB). Kattints egy fájlra az előnézethez; mozgatáshoz húzd egy mappára vagy a fenti útvonalra. Több elemet a négyzetekkel jelölhetsz ki, vagy kattintás közben a Ctrl (Macen ⌘), illetve a Shift billentyűvel; a Ctrl+A az egész mappát kijelöli. A kijelölteket egyszerre töltheted le, helyezheted át vagy törölheted.</p>`;
}

async function uploadFiles(list, dir = S.fdir) {
  const e = ev(), files = [...list];
  if (!files.length || S.upl) return;
  if (fdirRole(e, dir) !== 'edit') { toast('Ebbe a mappába nem tölthetsz fel: csak megtekintő vagy.'); return; }
  const big = files.filter((f) => f.size > 25 * 1048576);
  if (big.length) { toast(`Túl nagy (legfeljebb 25 MB): ${big.map((f) => f.name).join(', ')}`); }
  const ok = files.filter((f) => f.size <= 25 * 1048576 && f.size > 0);
  let done = 0;
  try {
    for (const f of ok) {
      S.upl = `Feltöltés: ${f.name}${ok.length > 1 ? ` (${done + 1}/${ok.length})` : ''}…`; render();
      const r = await fetch(`/api/events/${e.id}/files?name=${encodeURIComponent(f.name)}${dir ? `&folder=${dir}` : ''}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Nyitany': '1' }, body: f });
      if (!r.ok) { let m = `Hiba (${r.status})`; try { m = (await r.json()).error || m; } catch (_) {} throw new Error(`${f.name}: ${m}`); }
      done++;
    }
    if (done) toast(done > 1 ? `${done} fájl feltöltve` : 'Fájl feltöltve');
  } catch (err) { toast(err.message.includes('Failed to fetch') ? 'Nincs kapcsolat a szerverrel.' : err.message); }
  finally { S.upl = null; try { await loadEv(); } catch (_) {} render(); }
}
/** Fájlok és mappák áthelyezése ("fi:ID" / "fo:ID") egy mappába (null: gyökér). Egymás után, a végén egyszer frissít. */
async function fMove(keys, to, btn) {
  const e = ev(), its = [].concat(keys).map((k) => fselItem(e, k)).filter((x) => x && x.mv && x.par !== to && !(x.k === 'fo' && x.id === to));
  if (!its.length || fbusyNow()) return;
  let ok = 0; const bad = [];
  try {
    for (const [i, x] of its.entries()) {
      if (its.length > 1) fbusy(`Áthelyezés: ${i + 1} / ${its.length}…`, btn);
      try { await api('PATCH', x.k === 'fi' ? `/api/files/${x.id}` : `/api/folders/${x.id}`, x.k === 'fi' ? { folder: to } : { parent: to }); ok++; S.fsel.delete(x.key); }
      catch (err) { bad.push(`${x.it.name}: ${err.message}`); }
    }
  } finally { S.fbusy = null; }
  const where = to ? fdirOf(e, to)?.name || 'mappa' : 'Fájltár';
  toast(bad.length ? `${ok ? `${ok} elem áthelyezve ide: ${where}. ` : ''}Nem sikerült: ${errList(bad)}` : ok > 1 ? `${ok} elem áthelyezve ide: ${where}` : `Áthelyezve ide: ${where}`);
  if (btn) closeM();
  await loadEv(); render();
}
/** Tömeges művelet közben: haladás a sávban (és a gombon), újrarajzolás nélkül; közben másik nem indulhat. */
function fbusy(t, btn) { S.fbusy = t; if (btn) { btn.disabled = true; btn.textContent = t; } const bar = $('#fbar'); if (bar) bar.innerHTML = fbarV(ev()); }
const fbusyNow = () => { if (S.fbusy) toast('Várd meg, amíg az előző művelet befejeződik.'); return !!S.fbusy; };
const errList = (bad) => bad.slice(0, 3).join('; ') + (bad.length > 3 ? ` és még ${bad.length - 3}` : '');

// --- több elem kijelölése a fájltárban: a kijelölés mindig az épp nyitott mappára vonatkozik
/** A mappa elemei abban a sorrendben, ahogy a képernyőn látszanak (előbb a mappák). */
const fkeys = (e) => { const { dirs, files } = fItems(e); return [...dirs.map((f) => 'fo:' + f.id), ...files.map((f) => 'fi:' + f.id)]; };
/** Egy kijelölt elem, a rá vonatkozó jogokkal: mv (áthelyezhető), del (törölhető). */
function fselItem(e, key) {
  const [k, id] = String(key).split(':');
  if (k === 'fi') { const f = e.files.find((x) => x.id === id); return f && { key, k, id, it: f, par: f.dir, mv: f.edit, del: f.del }; }
  if (k === 'fo') { const f = fdirOf(e, id); return f && { key, k, id, it: f, par: f.p, mv: f.role === 'edit', del: f.share }; }
  return null;
}
const fselList = (e) => [...S.fsel].map((k) => fselItem(e, k)).filter(Boolean);
/** Mappaváltáskor a kijelölés kiürül; a közben (máshol) törölt elemek kiesnek belőle. */
function fselPrune(e) {
  if (S.fselDir !== S.fdir) { S.fsel.clear(); S.fselA = null; S.fselDir = S.fdir; }
  const ks = new Set(fkeys(e));
  for (const k of S.fsel) if (!ks.has(k)) S.fsel.delete(k);
}
/** A mappa almappái (bármilyen mélyen) és a bennük lévő, látható fájlok. */
function fdirTree(e, id) {
  const sub = e.folders.filter((x) => x.id !== id && fpath(e, x.id).some((y) => y.id === id));
  const ids = new Set([id, ...sub.map((x) => x.id)]);
  return { sub, files: e.files.filter((x) => ids.has(x.dir)) };
}
/** Kijelölés kattintással: sima (egy elem be/ki), Shift (tartomány az előző kattintástól). */
function fselClick(key, range, on) {
  const e = ev(), ks = fkeys(e);
  if (range && S.fselA && ks.includes(S.fselA)) {
    const a = ks.indexOf(S.fselA), b = ks.indexOf(key);
    for (const k of ks.slice(Math.min(a, b), Math.max(a, b) + 1)) S.fsel.add(k);
  } else if (on ?? !S.fsel.has(key)) S.fsel.add(key);
  else S.fsel.delete(key);
  S.fselA = key; S.fselDir = S.fdir;
  updFsel();
}
/** Ctrl/⌘/Shift-kattintás egy fájlon vagy mappán: megnyitás helyett kijelölés. */
const fselMod = (b, x, key) => { if (!b.classList.contains('fopen') || !x || !(x.ctrlKey || x.metaKey || x.shiftKey)) return false; fselClick(key, x.shiftKey); return true; };
function fselAll(on) { const e = ev(); if (on) fkeys(e).forEach((k) => S.fsel.add(k)); else S.fsel.clear(); S.fselDir = S.fdir; updFsel(); }
/** Újrarajzolás nélkül frissíti a négyzeteket és a sávot (a bélyegképek ne töltődjenek újra). */
function updFsel() {
  const e = ev(); if (!e || S.view !== 'event' || S.tab !== 'fajl') return;
  fselPrune(e);
  document.querySelectorAll('input[data-fsel]').forEach((c) => { const on = S.fsel.has(c.dataset.fsel); c.checked = on; c.closest('.ftile,.frow')?.classList.toggle('sel', on); });
  const n = fkeys(e).length, all = $('#fselall');
  if (all) { all.checked = n > 0 && S.fsel.size === n; all.indeterminate = S.fsel.size > 0 && S.fsel.size < n; }
  $('#fdrop')?.classList.toggle('selm', S.fsel.size > 0);
  const bar = $('#fbar'); if (bar) bar.innerHTML = fbarV(e);
}
/** A kijelölés letöltési címe: egy fájl magában, több elem (vagy mappa) ZIP-ben. */
function fselZip(e, L) {
  if (L.length === 1 && L[0].k === 'fi') return `/api/files/${L[0].id}`;
  const fi = L.filter((x) => x.k === 'fi').map((x) => x.id), fo = L.filter((x) => x.k === 'fo').map((x) => x.id);
  return `/api/events/${e.id}/files/zip?${[fi.length ? `fi=${fi.join(',')}` : '', fo.length ? `fo=${fo.join(',')}` : ''].filter(Boolean).join('&')}`;
}
const fcnt = (nd, nf) => [nd ? `${nd} mappa` : '', nf ? `${nf} fájl` : ''].filter(Boolean).join(', ');
function fbarV(e) {
  if (S.fbusy) return `<div class="bulk fbulk" role="status"><b>${h(S.fbusy)}</b> <span class="sub">Ne zárd be az oldalt.</span></div>`;
  const L = fselList(e); if (!L.length) return '';
  const nd = L.filter((x) => x.k === 'fo').length, nf = L.length - nd, total = fkeys(e).length;
  const size = L.reduce((s, x) => s + (x.k === 'fi' ? x.it.size : fdirTree(e, x.id).files.reduce((t, f) => t + f.size, 0)), 0);
  const mv = L.filter((x) => x.mv).length, del = L.filter((x) => x.del).length;
  const selfies = !nd && L.every((x) => canSelfie(e, x.it));
  const zip = fselZip(e, L), tooLong = zip.length > 8000;
  const part = (n, verb) => (n < L.length ? ` title="${L.length}-ből ${n} ${verb}"` : '');
  return `<div class="bulk fbulk" role="region" aria-label="Kijelölt elemek"><b>${L.length} kijelölve</b> <span class="sub">(${fcnt(nd, nf)}${size ? `, ${fsize(size)}` : ''})</span>
<div class="acts">${L.length < total ? `<button class="link" data-act="fselall">Mind (${total})</button>` : ''}${tooLong ? '<button class="ghost sm" data-act="fseltoolong">Letöltés</button>' : `<a class="ghost sm" href="${zip}" download>${L.length === 1 && !nd ? 'Letöltés' : 'Letöltés ZIP-ben'}</a>`}${selfies ? '<button class="ghost sm" data-act="fselmail">Küldés e-mailben</button>' : ''}${mv ? `<button class="ghost sm" data-act="fselmove"${part(mv, 'helyezhető át')}>Áthelyezés…${mv < L.length ? ` (${mv})` : ''}</button>` : ''}${del ? `<button class="ghost sm" data-act="fseldel"${part(del, 'törölhető')}>Törlés${del < L.length ? ` (${del})` : ''}</button>` : ''}<button class="link" data-act="fselnone">Kijelölés megszüntetése</button></div></div>`;
}

// ablakok
function fmenuV() {
  const e = ev(), [k, id] = S.fm.split(':');
  if (k === 'fo') {
    const f = fdirOf(e, id); if (!f) return '<p>A mappa már nem létezik.</p>';
    const ed = f.role === 'edit';
    return `<h2 class="fmh">${FOLDER_SVG}${h(f.name)}</h2><p class="sub">Létrehozta: ${h(f.by)}, ${tm(f.t)} · Te: ${froleTxt(f.role).toLowerCase()}</p>
<div class="fml"><button class="ghost" data-act="fdir" data-id="${f.id}">Megnyitás</button>${f.share ? `<button class="ghost" data-act="fshare" data-id="${f.id}">Hozzáférés…</button>` : ''}${ed ? `<button class="ghost" data-act="fren" data-id="fo:${f.id}">Átnevezés…</button><button class="ghost" data-act="fmove" data-id="fo:${f.id}">Áthelyezés…</button>` : ''}${f.share ? `<button class="danger" data-act="fdeldir" data-id="${f.id}">Mappa törlése</button>` : ''}</div>
<div class="mf"><button class="ghost" data-act="x">Bezárás</button></div>`;
  }
  const f = e.files.find((x) => x.id === id); if (!f) return '<p>A fájl már nem létezik.</p>';
  return `<h2 class="fmh">${fbadge(f)}${h(f.name)}</h2><p class="sub">${fsize(f.size)} · feltöltötte ${h(f.by)}, ${tm(f.t)}</p>
<div class="fml"><button class="ghost" data-act="fview" data-id="${f.id}">${pvKind(f) ? 'Előnézet' : 'Megnyitás'}</button>${selfieBtns(e, f, 'ghost')}<a class="ghost" href="/api/files/${f.id}" download>Letöltés</a>${f.edit ? `<button class="ghost" data-act="fren" data-id="fi:${f.id}">Átnevezés…</button><button class="ghost" data-act="fmove" data-id="fi:${f.id}">Áthelyezés…</button>` : ''}${f.del ? `<button class="danger" data-act="fdel" data-id="${f.id}">Törlés</button>` : ''}</div>
<div class="mf"><button class="ghost" data-act="x">Bezárás</button></div>`;
}
// --- szelfik a fájltárban: QR-kód újra, küldés e-mailben
const canSelfie = (e, f) => !!f && !!f.selfie && !e.anon && can(e, 'szelfi', 'email');
const selfieBtns = (e, f, cls) => (canSelfie(e, f) ? `<button class="${cls}" data-act="sfqr" data-id="${f.id}">QR-kód</button><button class="${cls}" data-act="sfmail" data-id="${f.id}">Küldés e-mailben</button>` : '');
function sfQrV() {
  const d = S.sfq;
  let local = false; try { local = isLocal(new URL(d.url).hostname); } catch (_) {}
  return `<h2>QR-kód a képhez</h2><p class="sub">A vendég a telefonjával beolvassa, és letölti vagy megosztja a képét. A link ${dd(d.until)} napjáig működik.</p>
${local ? '<p class="notice" style="margin:12px 0 0">A vendég telefonja ezt most nem tudná megnyitni, mert a Nyitány címe localhost. Állíts be saját domaint (a README „Szelfi-automata” része leírja).</p>' : ''}
<div class="sfq"><img class="sfqr" src="${h(d.qr)}" alt="QR-kód a kép letöltéséhez"><img class="sfph" src="/api/files/${d.id}?inline=1" alt="A kép"></div>
<div class="lk"><code>${h(d.url)}</code><button class="ghost sm" data-act="sfcopy">Link másolása</button></div>
<div class="mf"><button class="ghost l" data-act="sfmail" data-id="${d.id}">Küldés e-mailben</button><button class="btn" data-act="x">Bezárás</button></div>`;
}
function sfMailV() {
  const e = ev(), d = S.sfm;
  const list = e.files.filter((f) => f.dir === d.dir && f.selfie).sort((a, b) => (d.pre.has(b.id) - d.pre.has(a.id)) || b.t - a.t);
  const gs = [...new Map(e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).filter((g) => g.a.email).map((g) => [g.a.email.toLowerCase(), g])).values()];
  return `<h2>Szelfi küldése e-mailben</h2>
${e.smtp ? '' : '<p class="notice" style="margin:12px 0 0">Az e-mail küldés nincs beállítva a szerveren (SMTP), ezért most nem küldhető levél.</p>'}
${isLocal(location.hostname) && !(e.booth && e.booth.base) ? '<p class="notice" style="margin:12px 0 0">A Nyitányt most localhost címen használod. Ha a szerveren nincs beállítva saját domain, a levélben lévő letöltési linkek a vendégnél nem nyílnak meg, csak a csatolt képek.</p>' : ''}
<div class="fg" style="margin-top:14px"><label><span>E-mail cím</span><input id="sfe" type="email" maxlength="200" list="sfgs" autocomplete="off" placeholder="${gs.length ? 'írd be, vagy kezdd el a vendég nevét' : 'vendeg@example.hu'}"></label>
<label><span>Név a megszólításhoz (nem kötelező)</span><input id="sfn" maxlength="120" autocomplete="off"></label>
<label style="grid-column:1/-1"><span>Üzenet (nem kötelező)</span><textarea id="sfx" rows="2" maxlength="1000" style="min-height:64px"></textarea></label></div>
<datalist id="sfgs">${gs.map((g) => `<option value="${h(g.a.email)}">${h(g.n)}</option>`).join('')}</datalist>
<p class="sub" style="margin:14px 0 8px">Melyik képek menjenek? Egy levélben legfeljebb 10.</p>
<div class="sfl">${list.map((f) => `<label title="${h(f.name)}"><input type="checkbox" name="sff" value="${f.id}" ${d.pre.has(f.id) ? 'checked' : ''}><img src="/api/files/${f.id}?inline=1" alt="${h(f.name)}" loading="lazy" decoding="async"><small>${tm(f.t)}</small></label>`).join('')}</div>
<p class="err" id="sferr" hidden></p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="sfsend" ${e.smtp ? '' : 'disabled'}>Küldés</button></div>`;
}
function fnameV() {
  const d = S.fn;
  return `<h2>${d.k === 'new' ? 'Új mappa' : d.k === 'fo' ? 'Mappa átnevezése' : 'Fájl átnevezése'}</h2>
<label style="margin-top:14px"><span>Név</span><input id="fnin" value="${h(d.v)}" maxlength="200" placeholder="${d.k === 'new' ? 'például Zenék' : ''}"></label>
<p class="err" id="fnerr" hidden></p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="fnsave">${d.k === 'new' ? 'Létrehozás' : 'Mentés'}</button></div>`;
}
function fmoveV() {
  const e = ev(), all = S.fmv.map((k) => fselItem(e, k)).filter(Boolean), L = all.filter((x) => x.mv);
  if (!L.length) return '<p>Már nem létezik.</p><div class="mf"><button class="ghost" data-act="x">Bezárás</button></div>';
  const pars = new Set(L.map((x) => x.par)), cur = pars.size === 1 ? L[0].par : undefined;
  // a mozgatott mappák és az almappáik nem lehetnek célok
  const moved = new Set(L.filter((x) => x.k === 'fo').map((x) => x.id));
  const banned = (f) => fpath(e, f.id).some((x) => moved.has(x.id));
  const nd = moved.size, nf = L.length - nd;
  const item = { name: L.length === 1 ? L[0].it.name : `${L.length} elem (${fcnt(nd, nf)})` };
  const tree = (pid, lvl) => e.folders.filter((f) => f.p === pid).sort(fsort).map((f) => (banned(f) ? '' : `<label class="ck fmvr" style="padding-left:${lvl * 20}px"><input type="radio" name="fmvto" value="${f.id}" ${f.role !== 'edit' ? 'disabled' : ''} ${f.id === cur ? 'checked' : ''}>${FOLDER_SVG}${h(f.name)}${f.role !== 'edit' ? ' <small class="sub">(csak megtekintő)</small>' : ''}</label>${tree(f.id, lvl + 1)}`)).join('');
  return `<h2>Áthelyezés</h2><p class="sub">${h(item.name)}</p>${all.length > L.length ? `<p class="notice" style="margin-top:10px">${all.length - L.length} kijelölt elemet nem helyezhetsz át (csak megtekintő vagy), ezek a helyükön maradnak.</p>` : ''}
<div class="fmvl"><label class="ck fmvr"><input type="radio" name="fmvto" value="" ${cur == null ? 'checked' : ''}><b>Fájltár</b> <small class="sub">(gyökér)</small></label>${tree(null, 1)}</div>
<div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="fmvsave">Áthelyezés</button></div>`;
}
function fshareV() {
  const e = ev(), d = S.fsh, f = fdirOf(e, d.id);
  if (!f) return '<p>A mappa már nem létezik.</p>';
  const par = f.p ? fdirOf(e, f.p) : null;
  const opt = (cur) => FROLES.map(([k, n]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${n}</option>`).join('');
  return `<h2>Hozzáférés: ${h(f.name)}</h2>
<p class="sub">Az adminisztrátor és a mappa létrehozója (${h(f.by)}) mindig szerkesztő. Megtekintő: megnyithatja és letöltheti a fájlokat. Szerkesztő: ezen felül feltölthet, mappát hozhat létre, átnevezhet és áthelyezhet.</p>
<div class="fshm"><label class="ck"><input type="radio" name="fshm" value="inherit" data-sh="custom" ${d.custom ? '' : 'checked'}><span><b>Ugyanaz, mint ${par ? `a(z) „${h(par.name)}” mappában` : 'a fájltár többi részén'}</b><br><small class="sub">${par ? aclTxt(e, par) : 'Mindenki szerkesztheti, aki az eseményhez hozzá van rendelve.'}</small></span></label>
<label class="ck"><input type="radio" name="fshm" value="custom" data-sh="custom" ${d.custom ? 'checked' : ''}><span><b>Egyedi beállítás</b><br><small class="sub">Itt dönthetsz arról, ki mit tehet ebben a mappában és az almappáiban.</small></span></label></div>
${d.custom ? `<div class="fshb"><label class="fshr"><span><b>Mindenki, aki az eseményhez hozzá van rendelve</b></span><select data-sh="all" aria-label="Mindenki">${opt(d.all)}</select></label>
${e.fpeople.length ? `<p class="sub" style="margin:14px 0 4px">Személyenként eltérhetsz ettől:</p>${e.fpeople.map((u) => `<label class="fshr"><span>${h(u.name)}${String(u.id) === String(S.me.id) ? ' <small class="sub">(te)</small>' : ''}</span><select data-sh="u.${u.id}" aria-label="${h(u.name)}"><option value="">Mint mindenki (${froleTxt(d.all).toLowerCase()})</option>${opt(d.users[u.id] || '')}</select></label>`).join('')}` : '<p class="sub" style="margin-top:10px">Az eseményhez még nincs segéd rendelve.</p>'}
${par && fRestricted(e, par) ? `<p class="notice" style="margin-top:12px">A szülőmappa már korlátozott: itt legfeljebb annyi jog adható, amennyi ott van.</p>` : ''}</div>` : ''}
<p class="err" id="fsherr" hidden></p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="fshsave">Mentés</button></div>`;
}
/** Előnézet: a fájltár ablakában, letöltés nélkül; nyilakkal lapozható a mappa fájljai között. */
function fpreviewV() {
  const e = ev(), f = e.files.find((x) => x.id === S.pv);
  if (!f) return '<p>A fájl már nem létezik.</p><div class="mf"><button class="ghost" data-act="x">Bezárás</button></div>';
  const list = e.files.filter((x) => x.dir === f.dir).sort(fsort), i = list.findIndex((x) => x.id === f.id);
  const k = pvKind(f), src = `/api/files/${f.id}?inline=1`;
  let body;
  if (k === 'img') body = `<img src="${src}" alt="${h(f.name)}">`;
  else if (k === 'svg') body = S.pvBlob && S.pvBlob.id === f.id ? `<img src="${S.pvBlob.url}" alt="${h(f.name)}">` : loaderV('Előnézet betöltése…', true);
  else if (k === 'pdf') body = `<iframe src="${src}" title="${h(f.name)}"></iframe>`;
  else if (k === 'video') body = `<video src="${src}" controls autoplay playsinline></video>`;
  else if (k === 'audio') body = `<div class="pvaud">${fbadge(f)}<b>${h(f.name)}</b><audio src="${src}" controls autoplay></audio></div>`;
  else if (k === 'text') body = S.pvText && S.pvText.id === f.id ? `<pre class="pvtxt">${h(S.pvText.t)}</pre>` : loaderV('Előnézet betöltése…', true);
  else body = `<div class="pvmsg">${fbadge(f)}<p><b>Ehhez a fájltípushoz nincs előnézet.</b></p><p class="sub">${h(f.name)} · ${fsize(f.size)}</p><a class="btn" href="/api/files/${f.id}" download>Letöltés</a></div>`;
  return `<div class="pvh"><div class="pvt">${fbadge(f)}<div><b>${h(f.name)}</b><small class="sub">${fsize(f.size)} · ${h(f.by)}, ${tm(f.t)}${list.length > 1 ? ` · ${i + 1} / ${list.length}` : ''}</small></div></div>
<div class="pva">${list.length > 1 ? `<button class="ghost sm" data-act="fpv" data-id="${list[(i - 1 + list.length) % list.length].id}" aria-label="Előző" title="Előző (←)">‹</button><button class="ghost sm" data-act="fpv" data-id="${list[(i + 1) % list.length].id}" aria-label="Következő" title="Következő (→)">›</button>` : ''}${selfieBtns(e, f, 'ghost sm')}${INLINE.includes(f.mime) ? `<a class="ghost sm" href="${src}" target="_blank" rel="noopener">Új lapon</a>` : ''}<a class="ghost sm" href="/api/files/${f.id}" download>Letöltés</a><button class="ghost sm" data-act="fmenu" data-id="fi:${f.id}">⋯</button><button class="ghost sm" data-act="x" aria-label="Bezárás">✕</button></div></div>
<div class="pvb pv-${k || 'none'}">${body}</div>`;
}
/** A szöveges és SVG előnézethez a fájlt be kell tölteni (SVG-t csak képként, blobból mutatunk, így nem futhat). */
async function fpvLoad() {
  const e = ev(), f = e && e.files.find((x) => x.id === S.pv); if (!f) return;
  const k = pvKind(f);
  if ((k === 'text' && S.pvText?.id === f.id) || (k === 'svg' && S.pvBlob?.id === f.id) || (k !== 'text' && k !== 'svg')) return;
  try {
    const r = await fetch(`/api/files/${f.id}`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error(`Hiba (${r.status})`);
    if (k === 'text') { const t = new TextDecoder('utf-8').decode(await r.arrayBuffer()); S.pvText = { id: f.id, t }; }
    else { if (S.pvBlob) URL.revokeObjectURL(S.pvBlob.url); S.pvBlob = { id: f.id, url: URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'image/svg+xml' })) }; }
  } catch (err) { toast('Az előnézet nem töltődött be: ' + err.message); }
  if (S.pv === f.id) reModal();
}
function fpvOpen(id) { S.pv = id; modal(fpreviewV, 'pv'); fpvLoad(); }

function staffBox(e, users) {
  const on = users.filter((u) => e.staff.some((s) => s.u === u.id));
  const off = users.filter((u) => !e.staff.some((s) => s.u === u.id));
  const all = AREAS.map((a) => a[0]);
  const rows = on.map((u) => {
    const p = (e.staff.find((s) => s.u === u.id) || {}).p || [];
    const preset = (val, label) => `<button class="ghost sm ${p.join() === val.join() ? 'on' : ''}" aria-pressed="${p.join() === val.join()}" data-act="staffset" data-id="${u.id}" data-p="${val.join(',')}">${label}</button>`;
    return `<div class="staffr"><div class="ckr"><div class="who"><b>${h(u.name)}</b><small>${h(u.email)}</small></div><div class="staffa">${preset(all, 'Mindenhez')}${preset(['belep'], 'Csak beléptetés')}${preset(['ruhatar'], 'Csak ruhatár')}<button class="link" data-act="rmstaff" data-id="${u.id}">Levétel</button></div></div>
<div class="perms" role="group" aria-label="${h(u.name)} hozzáférése">${AREAS.map(([k, l, d]) => `<label class="ck" title="${h(d)}"><input type="checkbox" data-perm="${u.id}:${k}" ${p.includes(k) ? 'checked' : ''}>${l}</label>`).join('')}</div></div>`;
  }).join('');
  const opt = (L) => off.map((u) => `<option value="${L}:${u.id}">${h(u.name)}${u.email ? ' – ' + h(u.email) : ''}</option>`).join('');
  const add = !users.length ? '<p class="sub">Még nincs felvett segéd. A Felhasználók oldalon vehetsz fel újat.</p>'
    : !off.length ? '<p class="sub">Minden segéd hozzá van rendelve ehhez az eseményhez.</p>'
    : `<label class="addsel"><span>Segéd hozzáadása az eseményhez</span><select data-addstaff="1" aria-label="Segéd hozzáadása"><option value="">Válassz a listából…</option><optgroup label="Mindenhez hozzáfér">${opt('szerk')}</optgroup><optgroup label="Csak beléptetés">${opt('belep')}</optgroup><optgroup label="Csak ruhatár">${opt('ruhatar')}</optgroup></select></label><p class="sub" style="margin-top:6px">Hozzáadás után pipálással állíthatod be pontosan, mihez fér hozzá.</p>`;
  return (rows || '<p class="sub">Ehhez az eseményhez még nincs segéd hozzárendelve.</p>') + `<div class="addrow">${add}</div>`;
}
/** A Beállítások fülei. */
const STABS = [['alap', 'Általános'], ['jegy', 'Jegyek'], ['jel', 'Jelentkezés'], ['mail', 'E-mail sablonok'], ['seged', 'Segédek'], ['adat', 'Adatvédelem']];
function setV(e) {
  const users = S.users.filter((u) => u.role === 'user'), link = `${location.origin}/j/${e.slug}`;
  const cnt = (id) => e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).filter((g) => g.t === id).length;
  const used = (id) => e.regs.some((r) => r.guests.some((g) => g.t === id));
  // fülenként csak a kiválasztott szakaszok készülnek el
  const P = {
    alap: () => `<div class="stab2"><div class="sec"><h3>Alapadatok</h3><div class="fg"><label><span>Esemény neve</span><input data-f="ev.name" value="${h(e.name)}"></label><label><span>Dátum</span><input type="date" data-f="ev.date" value="${h(e.date)}"></label><label><span>Kezdés</span><input type="time" data-f="ev.time" value="${h(e.time || '')}"></label><label><span>Helyszín</span><input data-f="ev.venue" value="${h(e.venue)}"></label><label><span>Létszámkeret (fő)</span><input type="number" min="1" data-f="ev.cap" value="${e.cap}"></label></div></div>
<div class="sec"><h3>Funkciók</h3><p class="sub" style="margin-bottom:10px">Amire ennél az eseménynél nincs szükség, kapcsold ki: a lapja eltűnik a menüből. A már rögzített adatok megmaradnak, visszakapcsoláskor újra elérhetők.</p>${FEATS.map(([k, n, d]) => `<label class="ck" style="margin-bottom:6px"><input type="checkbox" data-f="feat.${k}" ${featOn(e, k) ? 'checked' : ''}><span><b>${n}</b> <small class="sub">${d}</small></span></label>`).join('')}</div>
${e.screen && featOn(e, 'kivetito') ? `<div class="sec"><h3>Beléptetés</h3><label><span>Ennyi ideig látszik egy érkező a beléptető kivetítőn (másodperc)</span><input type="number" data-f="scr.show" min="3" max="60" step="1" value="${h(e.screen.show || 8)}" style="max-width:120px"></label><p class="sub" style="margin-top:6px">3 és 60 másodperc között. Ha közben mások is érkeztek, rövidebb ideig, hogy a sor ne maradjon le.</p></div>` : ''}</div>`,
    jegy: () => `<div class="sec"><div class="sech"><h3>Jegytípusok</h3><button class="ghost sm" data-act="addtt">+ Új jegytípus</button></div><p class="sub" style="margin-bottom:8px">A keret azt mondja meg, legfeljebb hány darab adható el az adott jegytípusból. Üresen hagyva csak az esemény létszámkerete számít.</p><div class="scroll"><table class="stack"><thead><tr><th>Megnevezés</th><th>Ár (Ft)</th><th>Keret (db)</th><th class="n">Eladva</th><th></th></tr></thead><tbody>${e.tts.map((t) => { const c = cnt(t.id), full = t.quota != null && c >= t.quota; return `<tr><td><input aria-label="Megnevezés" data-f="tt.${t.id}.name" value="${h(t.name)}"></td><td><input aria-label="Ár" type="number" min="0" step="100" data-f="tt.${t.id}.price" value="${t.price}" style="max-width:140px"></td><td><input aria-label="Keret" type="number" min="0" step="1" placeholder="nincs korlát" data-f="tt.${t.id}.quota" value="${t.quota == null ? '' : t.quota}" style="max-width:140px"></td><td class="n">${c} db${t.quota == null ? '' : ` / ${t.quota}`}${full ? ' <span class="badge b-foglalt">betelt</span>' : ''}</td><td>${used(t.id) ? '' : `<button class="link" data-act="deltt" data-id="${t.id}">Törlés</button>`}</td></tr>`; }).join('')}</tbody></table></div>
<div class="supbox"><label class="ck"><input type="checkbox" data-f="ev.supportOn" ${e.support.on ? 'checked' : ''}><b>${h(e.support.name)}</b> választható</label>
<p class="sub">Támogatásként vehető jegy: csak a fizetendő összeget növeli, nem jár vele hely, belépő, és nem számít a létszámba.</p>
${e.support.on ? `<div class="fg"><label><span>Megnevezés</span><input data-f="ev.supportName" value="${h(e.support.name)}"></label><label><span>Ár (Ft / db)</span><input type="number" min="0" step="100" data-f="ev.supportPrice" value="${e.support.price}"></label></div>` : ''}</div></div>`,
    jel: () => `<div class="sec"><h3>Nyilvános jelentkezési link</h3><label class="ck" style="margin-bottom:6px"><input type="checkbox" data-f="ev.open" ${e.open ? 'checked' : ''} ${e.anon ? 'disabled' : ''}>A jelentkezés nyitva van</label>
<label class="ck" style="margin-bottom:10px"><input type="checkbox" data-f="ev.waitlistOn" ${e.waitOn ? 'checked' : ''} ${e.anon ? 'disabled' : ''}>Várólista, ha betelt az esemény vagy egy jegytípus</label><div class="lk"><code>${h(link)}</code><button class="ghost" data-act="copylink">Link másolása</button><a class="ghost" href="/j/${h(e.slug)}" target="_blank" rel="noopener">Megnyitás</a></div></div>
<div class="sec"><div class="sech"><h3>Jelentkezési űrlap</h3><button class="ghost sm" data-act="addfld">+ Új mező</button></div><p class="sub" style="margin-bottom:8px">A név és a jegytípus mindig kötelező. Itt állítod be, mi mást kérsz be. Minden kérdést csak a foglaló tölt ki, egyszer az egész társaságra.</p><div class="scroll"><table class="stack"><thead><tr><th>Kérdés</th><th>Típus</th><th>Lehetőségek (vesszővel)</th><th>Kötelező</th><th></th></tr></thead><tbody>${e.fields.map((f) => `<tr><td><input aria-label="Kérdés" data-f="fld.${h(f.id)}.label" value="${h(f.label)}"></td><td>${f.lock ? 'E-mail' : `<select aria-label="Típus" data-f="fld.${h(f.id)}.type">${[['text', 'Szöveg'], ['select', 'Választós'], ['checkbox', 'Igen/nem'], ['tel', 'Telefonszám'], ['email', 'E-mail']].map((o) => `<option value="${o[0]}" ${o[0] === f.type ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>`}</td><td>${f.type === 'select' ? `<input aria-label="Lehetőségek" data-f="fld.${h(f.id)}.opts" value="${h((f.opts || []).join(', '))}">` : ''}</td><td>${f.lock ? 'Foglalónak' : `<label class="ck"><input type="checkbox" data-f="fld.${h(f.id)}.req" ${f.req ? 'checked' : ''}>Igen</label>`}</td><td>${f.lock ? '' : `<button class="link" data-act="delfld" data-id="${h(f.id)}">Törlés</button>`}</td></tr>`).join('')}</tbody></table></div></div>`,
    mail: () => mailTplV(e),
    seged: () => `<div class="sec"><h3>Segédek</h3><p class="sub" style="margin-bottom:10px">Segédenként pipáld be, mihez fér hozzá ezen az eseményen. Amihez nem, azt a lapot nem is látja, és a szerver sem engedi. A Beállítások mindig csak az adminisztrátoré.</p>${staffBox(e, users)}</div>`,
    adat: () => `<div class="sec"><h3>Adatvédelem</h3><div class="fg"><label style="grid-column:1/-1"><span>Hozzájárulás szövege a jelentkezési oldalon</span><input data-f="gdpr.text" value="${h(e.gdpr.text)}"></label><label><span>Személyes adatok törlése a bál után (nap)</span><input type="number" min="1" data-f="gdpr.days" value="${e.gdpr.days}"></label></div>
<p class="sub" style="margin-top:8px">A megadott idő letelte után a rendszer magától anonimizálja a vendégek adatait.</p>
<div class="mf" style="justify-content:flex-start">${e.anon ? '<span class="in-ok">Az esemény személyes adatai anonimizálva. A befizetési összegek és a statisztika megmaradt.</span>' : `<button class="danger" data-act="anon">Személyes adatok anonimizálása most</button>`}<button class="danger" data-act="delev">Esemény törlése</button></div></div>`,
  };
  if (!P[S.stab]) S.stab = 'alap';
  return `<div class="chips stabs" role="tablist" aria-label="Beállítások">${STABS.map(([k, n]) => `<button class="chip ${S.stab === k ? 'on' : ''}" role="tab" aria-selected="${S.stab === k}" data-act="stab" data-id="${k}">${n}</button>`).join('')}</div>
<div class="stabp">${P[S.stab]()}</div>`;
}
function usersV() {
  return `<section class="wrap pad"><div class="evrow"><div><h1>Felhasználók</h1><p class="sub">Az adminisztrátor mindent lát és eseményt hoz létre. A segéd csak azokon az eseményeken dolgozik, amelyekhez hozzárendelted.</p></div><button class="btn" data-act="adduser">+ Új felhasználó</button></div>
<div class="scroll"><table class="stack"><thead><tr><th>Név</th><th>E-mail</th><th>Szerepkör</th><th>Események</th><th></th></tr></thead><tbody>${S.users.map((u) => `<tr><td><b>${h(u.name)}</b></td><td>${h(u.email)}</td><td>${u.id === S.me.id ? 'Adminisztrátor (te)' : `<select aria-label="Szerepkör" data-f="user.${u.id}.role"><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Adminisztrátor</option><option value="user" ${u.role === 'user' ? 'selected' : ''}>Segéd</option></select>`}</td><td>${u.role === 'admin' ? 'Minden esemény' : u.events.map((x) => `${h(x.name)} <small>(${h(permTxt(x.perms))})</small>`).join('<br>') || '<small>Nincs hozzárendelve</small>'}</td><td class="nw">${u.id === S.me.id ? '' : `<button class="link" data-act="resetpw" data-id="${u.id}">Új jelszó</button> <button class="link" data-act="deluser" data-id="${u.id}">Törlés</button>`}</td></tr>`).join('')}</tbody></table></div>
<p class="sub" style="margin-top:14px">Segédet az esemény Beállítások lapján rendelhetsz eseményhez.</p></section>`;
}
function evFormV() {
  const c = S.copyFrom && S.list.find((e) => e.id === S.copyFrom);
  return `<h2>${c ? 'Esemény másolása' : 'Új esemény'}</h2><p class="sub">${c ? `A(z) ${h(c.name)} jegytípusai, űrlapja, asztalai, e-mail sablonjai és segédei átkerülnek. Jelentkezők nem.` : 'A jegytípusokat, az űrlapot és az asztalokat mintával töltjük ki, később átírhatod.'}</p>
<div class="fg" style="margin-top:16px"><label style="grid-column:1/-1"><span>Esemény neve</span><input id="nn" value="${c ? h(c.name) + ' (másolat)' : ''}" placeholder="például Jótékonysági bál"></label><label><span>Dátum</span><input id="nd" type="date" value="${c ? h(c.date) : ''}"></label><label><span>Kezdés</span><input id="nt" type="time" value="${c ? h(c.time || '') : '19:00'}"></label><label><span>Helyszín</span><input id="nv" value="${c ? h(c.venue) : ''}"></label><label><span>Létszámkeret</span><input id="nc" type="number" min="1" value="${c ? c.cap : 100}"></label></div>
<p class="err" id="nerr" hidden></p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="evsave">${c ? 'Másolat létrehozása' : 'Esemény létrehozása'}</button></div>`;
}
const confirmV = (title, text, act, btn, primary) => () => `<h2>${title}</h2><p style="margin-top:10px">${text}</p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="${primary ? 'btn' : 'danger'}" data-act="${act}">${btn}</button></div>`;
/** Betöltésjelző: kerek asztal, körülötte sorban „leülnek” a vendégek (mint a logóban). sm: kis, soron belüli változat. */
const LDR = '<svg class="ldr" viewBox="0 0 48 48" aria-hidden="true"><circle class="lt" cx="24" cy="24" r="8.5"/><circle class="ls" cx="24.0" cy="7.0" r="3.6" style="--i:0"/><circle class="ls" cx="36.0" cy="12.0" r="3.6" style="--i:1"/><circle class="ls" cx="41.0" cy="24.0" r="3.6" style="--i:2"/><circle class="ls" cx="36.0" cy="36.0" r="3.6" style="--i:3"/><circle class="ls" cx="24.0" cy="41.0" r="3.6" style="--i:4"/><circle class="ls" cx="12.0" cy="36.0" r="3.6" style="--i:5"/><circle class="ls" cx="7.0" cy="24.0" r="3.6" style="--i:6"/><circle class="ls" cx="12.0" cy="12.0" r="3.6" style="--i:7"/></svg>';
const loaderV = (text = 'Betöltés…', sm) => `<div class="loading${sm ? ' sm' : ''}" role="status">${LDR}<span>${text}</span></div>`;
const formErr = (id, msg) => { const p = $('#' + id); if (p) { p.hidden = false; p.textContent = msg; } };

/** Indulóképernyő: megnyitáskor (weben és telepített appként is) legalább fél másodpercig a betöltésjelző
    látszik, aztán finoman eltűnik. Ha a betöltés tovább tart, addig marad, amíg az első kép el nem készül. */
const SPLASH_MS = 500;
function hideSplash() {
  const sp = $('#splash'); if (!sp || sp.dataset.out) return;
  sp.dataset.out = '1';
  setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 400); }, Math.max(0, SPLASH_MS - performance.now()));
}
function render() {
  hideSplash();
  const a = $('#app');
  if (!S.me) { stopCam(); a.innerHTML = loginV(); return; }
  if (S.view !== 'event' || !scanTab()) stopCam();
  let b;
  if (S.view === 'users' && isAdmin()) b = usersV();
  else if (S.view === 'event' && EV && EV.id === S.evId) b = eventV();
  else if (S.view === 'event') b = loaderV('Esemény betöltése…');
  else { S.view = 'events'; b = eventsV(); }
  const key = S.view + S.evId + S.tab, same = a.dataset.k === key;
  const box = a.querySelector('.pad>.scroll');
  const sc = box ? box.scrollTop : 0;
  const win = window.scrollY;
  const navbox = a.querySelector('.railmid');
  const navx = navbox ? navbox.scrollLeft : 0;
  a.innerHTML = '<div class="shell">' + rail() + '<main class="colmain" id="colmain">' + b + '</main></div>';
  a.dataset.k = key;
  if (same) {
    const nb = a.querySelector('.pad>.scroll');
    if (nb && sc) nb.scrollTop = sc;
    if (win) window.scrollTo(0, win);
  }
  // Keskeny képernyőn a menü vízszintesen görög. Újrarajzoláskor ott marad, ahol volt;
  // fülváltáskor viszont az aktív gombra húzzuk. Csak a sáv görgetését mozgatjuk, az oldalét nem.
  const mid = a.querySelector('.railmid'), on = a.querySelector('.railmid .railnav button.on');
  if (mid && mid.scrollWidth > mid.clientWidth + 1) {
    if (same) mid.scrollLeft = navx;
    else if (on) {
      const mr = mid.getBoundingClientRect(), br = on.getBoundingClientRect();
      mid.scrollLeft += br.left - mr.left - Math.max(0, (mid.clientWidth - br.width) / 2);
    }
  }
  document.body.classList.toggle('scanfull', S.view === 'event' && S.tab === 'belep');
  fitScan();
  setHash(); qr(); attachCam(); maybeCam(); boothPrev();
  if (S.view === 'event' && S.tab === 'fajl') updFsel();
}

// ------------------------------------------------------------------ nyomtatás
/** Asztalonkénti névsor és asztalkártyák. A tartalom az #app-on kívül áll, hogy az
    időzített újrarajzolás ne törölhesse ki nyomtatás közben. */
function printV(e) {
  const nores = e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).filter((g) => !g.tb);
  const head = `<div class="pr-head"><h1>${h(e.name)}</h1><p>${dd(e.date)}${e.time ? ', ' + h(e.time) : ''} · ${h(e.venue)}</p></div>`;
  const lists = e.tables.map((t) => {
    const occ = seatsOn(e) ? occupants(e, t.id) : occupants(e, t.id).slice().sort((a, b) => a.n.localeCompare(b.n, 'hu')), so = seatsOn(e);
    return `<section class="pr-tb"><h2>${h(t.name)} <small>${occ.length}/${t.seats} fő</small></h2>
<table><thead><tr>${so ? '<th class="n">Szék</th>' : ''}<th>Név</th><th>Jegytípus</th><th>Belépőkód</th><th class="pr-tick">Bejelölve</th></tr></thead><tbody>${occ.map((g) => `<tr>${so ? `<td class="n">${g.sn || ''}</td>` : ''}<td>${h(g.n)}</td><td>${h(tt(e, g.t)?.name || '')}</td><td class="mono">${h(g.code)}</td><td class="pr-tick"></td></tr>`).join('') || `<tr><td colspan="${so ? 5 : 4}"><i>Még üres</i></td></tr>`}</tbody></table></section>`;
  }).join('');
  const rest = nores.length ? `<section class="pr-tb"><h2>Még nincs helye <small>${nores.length} fő</small></h2>
<table><thead><tr><th>Név</th><th>Jegytípus</th><th>Belépőkód</th><th class="pr-tick">Bejelölve</th></tr></thead><tbody>${nores.slice().sort((a, b) => a.n.localeCompare(b.n, 'hu')).map((g) => `<tr><td>${h(g.n)}</td><td>${h(tt(e, g.t)?.name || '')}</td><td class="mono">${h(g.code)}</td><td class="pr-tick"></td></tr>`).join('')}</tbody></table></section>` : '';
  // asztalkártyák: minden asztalhoz egy kitehető lap
  const cards = `<div class="pr-cards">${e.tables.map((t) => `<div class="pr-card"><small>${h(e.name)}</small><b>${h(t.name)}</b><span>${occupants(e, t.id).length}/${t.seats} fő</span></div>`).join('')}</div>`;
  return head + lists + rest + cards;
}
function doPrint() {
  const box = $('#print');
  box.innerHTML = printV(ev());
  box.hidden = false;
  const done = () => { box.hidden = true; box.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
}

// ------------------------------------------------------------------ export
function sheets(e, only) {
  const F = e.fields, act = e.regs;
  const su = [['Asztal', 'Férőhely', 'Szék', 'Vendég', 'Jegytípus', 'Belépőkód', 'Foglalási kód']];
  e.tables.forEach((t) => { const o = occupants(e, t.id); if (!o.length) su.push([t.name, +t.seats, '', '', '', '', '']); o.forEach((g) => { const { r } = findG(e, g.id); su.push([t.name, +t.seats, g.sn || '', g.n, tt(e, g.t)?.name || '', g.code, r.code]); }); });
  act.filter((r) => !r.cancelled).flatMap((r) => r.guests.filter((g) => !g.tb).map((g) => ['Nincs helye', '', '', g.n, tt(e, g.t)?.name || '', g.code, r.code])).forEach((x) => su.push(x));
  // székre ültetés nélkül nincs Szék oszlop
  const noSeat = (rows, i) => { if (!seatsOn(e)) rows.forEach((r) => r.splice(i, 1)); return rows; };
  noSeat(su, 2);
  if (only) return { 'Ülésrend': su };
  const s1 = [['Kód', 'Foglaló', 'E-mail', 'Telefon', 'Létszám', `${e.support.name} (db)`, 'Fizetendő (Ft)', 'Befizetve (Ft)', 'Hátralék (Ft)', 'Állapot', 'Jelentkezett']];
  act.forEach((r) => { const b = r.guests[0] || { a: {} }, tot = total(e, r), pd = paid(r); s1.push([r.code, b.n, b.a.email || '', b.a.tel || '', r.guests.length, r.sup || 0, tot, pd, r.cancelled ? 0 : Math.max(0, tot - pd), STL[st(e, r)], new Date(r.t).toLocaleString('hu-HU')]); });
  const s2 = [['Belépőkód', 'Név', 'Jegytípus', 'Ár (Ft)', 'Asztal', 'Szék', 'Beléptetve', 'Foglaló', 'Állapot', ...F.map((f) => f.label)]];
  act.forEach((r) => r.guests.forEach((g) => s2.push([g.code, g.n, tt(e, g.t)?.name || '', tt(e, g.t)?.price || 0, e.tables.find((t) => t.id === g.tb)?.name || '', g.tb && g.sn ? g.sn : '', g.in ? hhmm(g.inT) || 'Igen' : '', r.guests[0].n, STL[st(e, r)], ...F.map((f) => (f.type === 'checkbox' ? (g.a[f.id] ? 'Igen' : '') : g.a[f.id] || ''))])));
  noSeat(s2, 5);
  const s3 = [['Foglalási kód', 'Foglaló', 'Dátum', 'Összeg (Ft)', 'Mód', 'Rögzítette']];
  act.forEach((r) => r.payments.forEach((p) => s3.push([r.code, r.guests[0].n, new Date(p.t).toLocaleString('hu-HU'), p.amount, p.method, p.by])));
  const gs = act.filter((r) => !r.cancelled).flatMap((r) => r.guests), s4 = [['Jegytípus', 'Ár (Ft)', 'Eladva (db)', 'Érték (Ft)']];
  e.tts.forEach((t) => { const c = gs.filter((g) => g.t === t.id).length; s4.push([t.name, t.price, c, c * t.price]); });
  if (supShown(e)) { const c = act.filter((r) => !r.cancelled).reduce((a, r) => a + (r.sup || 0), 0); s4.push([`${e.support.name} (létszámba nem számít)`, e.support.price, c, c * e.support.price]); }
  const s5 = [['Sorszám', 'Foglaló', 'E-mail', 'Telefon', 'Létszám', 'Jegyek', 'Feliratkozott', 'Állapot']];
  (e.wait || []).forEach((w, i) => s5.push([i + 1, w.n, w.email, w.a.tel || '', w.ppl, waitTickets(e, w), new Date(w.t).toLocaleString('hu-HU'), w.st === 'var' ? 'Vár' : 'Felvéve']));
  return { 'Jelentkezések': s1, 'Vendégek': s2, 'Befizetések': s3, 'Ülésrend': su, 'Jegytípusok': s4, ...(e.wait && e.wait.length ? { 'Várólista': s5 } : {}) };
}
function doExport(only) {
  const e = ev();
  if (!window.XLSX) { toast('Az Excel-készítő nem töltődött be. Ellenőrizd az internetkapcsolatot, és frissítsd az oldalt.'); return; }
  const wb = window.XLSX.utils.book_new();
  for (const [n, rows] of Object.entries(sheets(e, only))) {
    const ws = window.XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = rows[0].map((_, i) => ({ wch: Math.min(42, Math.max(...rows.map((r) => String(r[i] ?? '').length)) + 2) }));
    window.XLSX.utils.book_append_sheet(wb, ws, n);
  }
  window.XLSX.writeFile(wb, slug(e.name) + (only ? '-ulesrend' : '') + '.xlsx');
}

// ------------------------------------------------------------------ események kezelése
document.addEventListener('submit', async (x) => {
  if (x.target.id === 'tbf') { x.preventDefault(); const b = x.target.querySelector('button[type=submit]'); if (b.disabled) return; b.disabled = true; try { await tbAdd(); } catch (err) { toast(err.message); } finally { b.disabled = false; } return; }
  if (x.target.id !== 'lf') return;
  x.preventDefault();
  try {
    const r = await api('POST', '/api/login', { email: $('#le').value.trim(), password: $('#lp').value });
    S.me = r.user;
    if (OFF()) OFF().saveUser(r.user);
    readHash(); await refresh();
  } catch (e) { formErr('lerr', e.message); }
});

async function onAct(a, id, b, x) {
  const e = ev();
  switch (a) {
    case 'home': await rLeave(); S.view = 'events'; S.selTable = null; return refresh();
    case 'users': S.view = 'users'; return refresh();
    case 'logout': {
      if (OFF() && OFF().pendingAny()) { toast('Van még kiküldetlen beléptetés. Előbb küldd ki, vagy dobd el a sort a Beléptetés lapon.'); return; }
      try { await api('POST', '/api/logout'); } catch (_) {}
      if (OFF()) OFF().clearIfIdle();
      S.me = null; EV = null; S.offline = false; render(); return;
    }
    case 'appreload': location.reload(); return;
    case 'pw': modal(() => `<h2>Jelszó módosítása</h2><div class="fg" style="margin-top:14px"><label><span>Jelenlegi jelszó</span><input id="po" type="password" autocomplete="current-password"></label><label><span>Új jelszó (legalább 8 karakter)</span><input id="pn" type="password" autocomplete="new-password"></label></div><p class="err" id="perr" hidden></p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="pwsave">Mentés</button></div>`); return;
    case 'pwsave': try { await api('POST', '/api/me/password', { old: $('#po').value, password: $('#pn').value }); closeM(); toast('Jelszó módosítva'); } catch (err) { formErr('perr', err.message); } return;
    case 'openev': await rLeave(); S.pick.clear(); S.view = 'event'; S.evId = id; S.tab = 'attekintes'; S.stab = 'alap'; S.fdir = null; S.q = ''; S.cq = ''; S.sq = ''; S.rf = 'mind'; S.selTable = null; S.sel = null; S.mp = null; S.scan = null; S.ckg = null; S.kq = ''; S.camErr = null; S.camOff = false; EV = null; render(); return refresh();
    case 'tab': await rLeave(); S.tab = id.split('.')[0]; if (id.includes('.')) S.stab = id.split('.')[1]; S.selTable = null; S.scan = null; S.ckg = null; S.camErr = null; S.camOff = false; if (S.tab === 'belep' || S.tab === 'ruhatar') primeAudio(); render();
      // a párosított beléptető kivetítők közben változhattak (más telefonról): friss lista
      if (S.tab === 'kivetito' && !S.offline) refresh();
      return;
    case 'gofilter': S.tab = 'jel'; S.rf = id; render(); return;
    case 'rf': S.rf = id; render(); return;
    case 'pick': {
      if (S.pick.has(id)) S.pick.delete(id); else S.pick.add(id);
      render(); return;
    }
    case 'bulk-none': S.pick.clear(); render(); return;
    case 'bulk-all': for (const i of visibleRegIds(e)) S.pick.add(i); render(); return;
    case 'bulk-cancel': {
      const n = [...S.pick].map((i) => findR(e, i)).filter((r) => r && !r.cancelled).length;
      modal(confirmV('Kijelöltek lemondása', `${n} jelentkezés kerül lemondott állapotba, és a helyük felszabadul az ülésrendben. Később egyesével vagy tömegesen is visszaállítható.`, 'bulk-cancel-ok', `Lemondás (${n})`));
      return;
    }
    case 'bulk-cancel-ok': {
      const r = await api('POST', `/api/events/${e.id}/bulk`, { action: 'cancel', ids: [...S.pick] });
      closeM(); S.pick.clear(); toast(`${r.changed} jelentkezés lemondva${r.skipped ? `, ${r.skipped} már lemondott volt` : ''}`); return refresh();
    }
    case 'bulk-restore': {
      const r = await api('POST', `/api/events/${e.id}/bulk`, { action: 'restore', ids: [...S.pick] });
      S.pick.clear(); toast(`${r.changed} jelentkezés visszaállítva${r.skipped ? `, ${r.skipped} eleve aktív volt` : ''}`); return refresh();
    }
    case 'bulk-mail': {
      const picked = [...S.pick].map((i) => findR(e, i)).filter(Boolean);
      const n = picked.filter((r) => !r.cancelled).flatMap((r) => r.guests).filter((g) => g.a.email).length;
      modal(confirmV('Bál előtti levél a kijelölteknek', `A levél ${n} címzetthez megy ki, mindenkihez a saját nevével, asztalával és QR-kódjával.`, 'bulk-mail-ok', `Kiküldés (${n})`, true));
      return;
    }
    case 'bulk-mail-ok': {
      const r = await api('POST', `/api/events/${e.id}/send-pre-some`, { ids: [...S.pick] });
      closeM(); toast(r.smtp ? `${r.queued} levél küldése elindult.` : 'Az SMTP nincs beállítva, a levelek nem mentek ki.');
      return refresh();
    }
    case 'autoseat': {
      const un = e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).filter((g) => !g.tb).length;
      modal(confirmV('Automatikus ültetés', `${un} vendégnek nincs még helye. A rendszer csoportonként, a foglalásokat lehetőleg egyben tartva leülteti őket a szabad helyekre. A már leültetett vendégeket nem mozgatja meg.`, 'autoseat-ok', 'Ültetés indítása', true));
      return;
    }
    case 'autoseat-ok': {
      const r = await api('POST', `/api/events/${e.id}/autoseat`);
      closeM(); await loadEv(); render();
      toast(r.seated ? `${r.seated} vendég leültetve${r.split ? `, ${r.split} csoport több asztalra került` : ''}${r.leftOut ? `. ${r.leftOut} vendégnek nem jutott hely.` : '.'}` : 'Nem maradt szabad hely, senkit nem tudtam leültetni.');
      return;
    }
    case 'reload': return refresh();
    case 'theme': if (window.nyitanyTheme) { window.nyitanyTheme.set(window.nyitanyTheme.next()); } render(); if (S.m) reModal(); return;
    case 'staffset': await api('PUT', `/api/events/${e.id}/staff/${id}`, { perms: b.dataset.p.split(',') }); toast('Hozzáférés mentve'); return refresh();
    case 'rmstaff': await api('PUT', `/api/events/${e.id}/staff/${id}`, { level: null }); toast('Levéve az eseményről'); return refresh();
    case 'newev': S.copyFrom = null; modal(evFormV); return;
    case 'copyev': S.copyFrom = id; modal(evFormV); return;
    case 'evsave': {
      try {
        const r = await api('POST', '/api/events', { name: $('#nn').value, date: $('#nd').value, time: $('#nt').value, venue: $('#nv').value, cap: Number($('#nc').value) || 100, copyFrom: S.copyFrom || undefined });
        const copied = !!S.copyFrom; closeM(); S.view = 'event'; S.evId = r.id; S.tab = copied ? 'attekintes' : 'beall'; S.stab = 'jegy'; EV = null;
        await refresh(); toast(copied ? 'Másolat elkészült' : 'Esemény létrehozva. Állítsd be a jegytípusokat és az űrlapot.');
      } catch (err) { formErr('nerr', err.message); }
      return;
    }
    case 'export': doExport(false); return;
    case 'print': doPrint(); return;
    case 'exportseat': doExport(true); return;
    case 'newreg': S.draft = draftNew(); modal(formV); return;
    case 'editreg': S.draft = draftEdit(findR(e, S.rid)); modal(formV); return;
    case 'dq': { const D = S.draft, t = tt(e, id), n = Math.max(0, Math.min(dMax(e, t), (D.c[id] || 0) + Number(b.dataset.s))); if (n) D.c[id] = n; else delete D.c[id]; D.err = ''; reModal(); $(`[data-act=dq][data-id="${id}"][data-s="${b.dataset.s}"]:not([disabled])`)?.focus(); return; }
    case 'dsup': { const D = S.draft; D.s = Math.max(0, Math.min(100, D.s + Number(b.dataset.s))); if (!e.support.on) D.s = Math.min(D.s, findR(e, D.rid)?.sup || 0); reModal(); $(`[data-act=dsup][data-s="${b.dataset.s}"]:not([disabled])`)?.focus(); return; }
    case 'dg-save': return saveDraft();
    case 'openreg': S.rid = id; modal(regV, true); return;
    case 'backreg': modal(regV, true); return;
    case 'pay': S.pr = id; S.fromReg = !!S.m; if (!S.m) S.rid = id; modal(payV); return;
    case 'paysave': {
      const amt = Math.round(+$('#pamt').value);
      if (!(amt > 0)) { toast('Adj meg egy pozitív összeget'); return; }
      try {
        const r = await api('POST', `/api/registrations/${S.pr}/payments`, { amount: amt, method: $('#pmet').value, notify: $('#pnotify').checked });
        await loadEv(); render();
        if (S.fromReg) modal(regV, true); else closeM();
        toast('Befizetés rögzítve' + (r.email ? `, értesítés megy ide: ${r.email}` : ''));
      } catch (err) { toast(err.message); }
      return;
    }
    case 'paydel': S.pdel = id; modal(() => `<h2>Befizetés törlése</h2><p style="margin-top:10px">Biztosan törlöd ezt a befizetést?</p>
<label class="ck" style="margin-top:14px"><input type="checkbox" id="pdnotify" checked>Küldjünk e-mailt a foglalónak, hogy módosult a foglalás</label>
<div class="mf"><button class="ghost" data-act="backreg">Mégse</button><button class="danger" data-act="paydel-ok">Törlés</button></div>`); return;
    case 'paydel-ok': {
      const r = await api('DELETE', `/api/payments/${S.pdel}`, { notify: $('#pdnotify').checked });
      await loadEv(); render(); modal(regV, true);
      toast('Befizetés törölve' + (r.email ? `, értesítés megy ide: ${r.email}` : '')); return;
    }
    case 'cancelreg': await api('POST', `/api/registrations/${S.rid}/cancel`); await loadEv(); render(); reModal(); toast('Lemondva. A helyek felszabadultak az ülésrendben.'); return;
    case 'restore': await api('POST', `/api/registrations/${S.rid}/restore`); await loadEv(); render(); reModal(); return;
    case 'resend': { const r = await api('POST', `/api/registrations/${S.rid}/resend`); toast(`Visszaigazolás megy ide: ${r.email}`); await loadEv(); return; }
    // --- ruhatár
    case 'ckx': S.ckg = null; updCloak(); return;
    case 'ckpick': S.ckg = id; S.scan = null; updCloak(); focusCk(); return;
    case 'ckin2': {
      const { g } = findG(e, id), no = ($('#ckno') ? $('#ckno').value : '').trim();
      if (!no) { toast('Írd be a fogas számát'); focusCk(); return; }
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      const r = await api('POST', `/api/guests/${id}/cloak`, { no });
      S.ckg = null; S.scan = { k: 'ok', t: `Leadva: ${g.n}`, d: `Fogas: ${r.no}` }; beep(true);
      await loadEv(); updCloak(); return;
    }
    case 'ckout': {
      const { g } = findG(e, id);
      const r = await api('POST', `/api/guests/${id}/cloak-out`);
      S.ckg = null; S.scan = { k: 'ok', t: `Kiadva: ${g.n}`, d: `A(z) ${r.no}. fogas felszabadult.` }; beep(true);
      await loadEv(); updCloak(); return;
    }
    case 'ckundo': await api('POST', `/api/guests/${id}/cloak-undo`); toast('Visszavonva'); await loadEv(); updCloak(); return;
    // --- kivetítő
    case 'scrtok': await api('POST', `/api/events/${e.id}/screen/token`); toast('A kivetítő linkek elkészültek'); return refresh();
    case 'scrnew': modal(confirmV('Kivetítő link újragenerálása', 'A mostani linkek azonnal megszűnnek: a nyitott kivetítőkön az új linket kell megnyitni. Akkor használd, ha a link illetéktelen kézbe került.', 'scrnew-ok', 'Újragenerálás')); return;
    case 'scrnew-ok': await api('POST', `/api/events/${e.id}/screen/token`); closeM(); toast('Új linkek készültek, a régiek megszűntek'); return refresh();
    case 'scrcopy': try { await navigator.clipboard.writeText(screenUrl(e, id)); toast('Link kimásolva'); } catch (_) { toast('A másolás nem sikerült, jelöld ki a linket kézzel'); } return;
    case 'scrtheme': await api('PATCH', `/api/events/${e.id}/screen`, { theme: id }); toast(`Színkombó: ${(SCR_THEMES.find((t) => t[0] === id) || ownSw((e.screen.themes || []).find((c) => c.id === id)))[1]}`); return refresh();
    case 'scrthnew': {
      // az éppen kiválasztott kombó színeiből indul
      const cur = SCR_THEMES.find((t) => t[0] === e.screen.theme) || ownSw((e.screen.themes || []).find((c) => c.id === e.screen.theme) || {}) ;
      const base = cur[2] ? cur : SCR_THEMES[0];
      S.thd = { id: null, name: '', bg: base[2], b1: base[3], b2: base[4], b3: base[5], fl: base[6] };
      modal(thFormV, true); $('#thname')?.focus(); return;
    }
    case 'scrthedit': { const c = (e.screen.themes || []).find((x) => x.id === id); if (!c) return; S.thd = { ...c }; modal(thFormV, true); return; }
    case 'scrthsave': {
      const d = S.thd, name = $('#thname').value.trim();
      if (!name) return formErr('therr', 'Adj nevet a színkombónak.');
      const body = { name, bg: d.bg, b1: d.b1, b2: d.b2, b3: d.b3, fl: d.fl };
      try { if (d.id) await api('PUT', `/api/events/${e.id}/screen/themes/${d.id}`, body); else await api('POST', `/api/events/${e.id}/screen/themes`, body); }
      catch (err) { return formErr('therr', err.message); }
      closeM(); toast(d.id ? 'Színkombó mentve: pár másodpercen belül a kivetítőkön is' : `Színkombó létrehozva és kiválasztva: ${name}`); return refresh();
    }
    case 'scrthdel': modal(confirmV('Színkombó törlése', `A(z) „${h(S.thd.name)}” színkombó törlődik. Ha éppen ez látszik a kivetítőn, az az alap színkombóra vált.`, 'scrthdel-ok', 'Törlés')); return;
    case 'scrthdel-ok': await api('DELETE', `/api/events/${e.id}/screen/themes/${S.thd.id}`); closeM(); S.thd = null; toast('Színkombó törölve'); return refresh();
    case 'scrping': await api('POST', `/api/events/${e.id}/screen/ping`); toast('Próbaüdvözlés elküldve: pár másodpercen belül megjelenik a kivetítőkön'); return;
    // --- szavazás
    case 'bthtok': await api('POST', `/api/events/${e.id}/booth/token`); closeM(); toast(e.booth.token ? 'Új automatalink készült, a régi megszűnt' : 'Az automatalink elkészült'); return refresh();
    case 'bthnew': modal(confirmV('Automatalink újragenerálása', 'A mostani link azonnal megszűnik, a fotós gépen az újat kell beírni. Akkor használd, ha a link illetéktelen kézbe került. Az elkészült képek és a vendégeknek adott QR-kódok megmaradnak.', 'bthtok', 'Új link')); return;
    case 'bthoff': modal(confirmV('Automatalink megszüntetése', 'Az automata azonnal leáll. A beállítások, az elkészült képek és a vendégeknek adott QR-kódok megmaradnak, és később új linket hozhatsz létre.', 'bthoff-ok', 'Megszüntetés')); return;
    case 'bthoff-ok': await api('DELETE', `/api/events/${e.id}/booth/token`); closeM(); toast('Az automatalink megszűnt'); return refresh();
    case 'bthcopy': try { await navigator.clipboard.writeText(boothUrl(e)); toast('Link kimásolva'); } catch (_) { toast('A másolás nem sikerült, jelöld ki a linket kézzel'); } return;
    case 'bthprint': await api('PATCH', `/api/events/${e.id}/booth/devices/${encodeURIComponent(id)}`, { print: true }); toast('Próbanyomtatás elküldve: pár másodpercen belül elindul az automatán, ha épp nem fotóznak'); return;
    case 'bthfiles': S.tab = 'fajl'; S.fdir = id || null; return render();
    case 'bthsnd': ['tick', 'tick', 'last', 'shutter', 'done'].forEach((n, i) => window.NYBOOTH.play(n, e.booth.cfg.sound, [0, 0.6, 1.2, 1.8, 2.4][i])); return;
    case 'bthedit': return boothEdit(e, id);
    case 'bthtnew': modal(btNew); $('#btn')?.focus(); return;
    case 'bthtadd': {
      let t;
      try { t = await api('POST', `/api/events/${e.id}/booth/types`, { name: $('#btn').value, paper: $('#btp').value, shots: Number($('#bts').value) }); }
      catch (err) { return formErr('bterr', err.message); }
      closeM(); await refresh(); toast('Képtípus létrehozva, a vendégek már választhatják'); return boothEdit(ev(), t.id);
    }
    case 'bthtedit': S.btd = e.booth.cfg.custom.find((x) => x.id === id); if (!S.btd) return; modal(btEdit); $('#btn')?.focus(); return;
    case 'bthtsave':
      try { await api('PATCH', `/api/events/${e.id}/booth/types/${S.btd.id}`, { name: $('#btn').value }); } catch (err) { return formErr('bterr', err.message); }
      closeM(); toast('Mentve'); return refresh();
    case 'bthtdel': modal(confirmV('Képtípus törlése', `Biztosan törlöd: <b>${h(S.btd.name)}</b>? A terve is törlődik, az elkészült képek megmaradnak.`, 'bthtdel-ok', 'Törlés')); return;
    case 'bthtdel-ok': await api('DELETE', `/api/events/${e.id}/booth/types/${S.btd.id}`); closeM(); toast('Képtípus törölve'); return refresh();
    case 'tombedit': { const t = (e.tombola || []).find((x) => x.id === id); if (!t) return; S.tbd = { ...t }; modal(tbFormV); $('#tbew')?.focus(); return; }
    case 'tombsave': {
      try { await api('PUT', `/api/tombola/${S.tbd.id}`, { what: $('#tbew').value, who: $('#tbed').value, note: $('#tben').value }); }
      catch (err) { return formErr('tberr', err.message); }
      closeM(); S.tbd = null; toast('Mentve'); return refresh();
    }
    case 'tombdel': modal(confirmV('Tombolatárgy törlése', `Biztosan törlöd: <b>${h(S.tbd.no)}. ${h(S.tbd.what)}</b>? A sorszáma nem kerül újra kiosztásra.`, 'tombdel-ok', 'Törlés')); return;
    case 'tombdel-ok': await api('DELETE', `/api/tombola/${S.tbd.id}`); closeM(); S.tbd = null; toast('Törölve'); return refresh();
    case 'pnew': S.pd = { id: null, q: '', o: '', a: 'bent' }; modal(pollFormV); $('#pq')?.focus(); return;
    case 'pedit': { const p = e.polls.find((x) => x.id === id); S.pd = { id, q: p.q, o: p.opts.map((o) => o.label).join('\n'), a: p.audience }; modal(pollFormV); return; }
    case 'psave': {
      const body = { question: $('#pq').value, options: $('#po').value.split('\n').map((x) => x.trim()).filter(Boolean), audience: $('#pa').value };
      try {
        if (S.pd.id) await api('PATCH', `/api/polls/${S.pd.id}`, body); else await api('POST', `/api/events/${e.id}/polls`, body);
        closeM(); S.pd = null; toast('Szavazás mentve. A Kiküldés gombbal mehet ki a levél.'); return refresh();
      } catch (err) { formErr('perr2', err.message); }
      return;
    }
    case 'psend': { const p = e.polls.find((x) => x.id === id); S.pp = id; modal(confirmV('Szavazólap kiküldése', `${p.waiting} vendég kap e-mailt a szavazással (${AUD[p.audience]}, akinek van e-mail címe). A levélben lévő gombokkal szavazhatnak.`, 'psend-ok', `Kiküldés (${p.waiting})`, true)); return; }
    case 'psend-ok': { const r = await api('POST', `/api/polls/${S.pp}/send`); closeM(); toast(!r.smtp ? 'Az SMTP nincs beállítva, a levelek nem mentek ki.' : r.queued ? `${r.queued} szavazólap küldése elindult` : 'Nincs új címzett'); return refresh(); }
    case 'pclose': await api('POST', `/api/polls/${id}/close`); toast('Szavazás lezárva, több szavazat nem érkezhet'); return refresh();
    case 'preopen': await api('POST', `/api/polls/${id}/reopen`); toast('Szavazás újra nyitva'); return refresh();
    case 'pdel': { const p = e.polls.find((x) => x.id === id); S.pp = id; modal(confirmV('Szavazás törlése', `A(z) „${h(p.q)}” szavazás és minden szavazata végleg törlődik. A kiküldött levelekben lévő gombok nem fognak működni.`, 'pdel-ok', 'Törlés')); return; }
    case 'pdel-ok': await api('DELETE', `/api/polls/${S.pp}`); closeM(); toast('Szavazás törölve'); return refresh();
    // --- fájltár
    case 'fdir': if (fselMod(b, x, 'fo:' + id)) return; S.fdir = id || null; if (S.m) closeM(); render(); return;
    case 'fviewm': S.fview = id; try { localStorage.setItem('ny.fview', id); } catch (_) {} render(); return;
    case 'fview': case 'fpv': if (fselMod(b, x, 'fi:' + id)) return; fpvOpen(id); return;
    case 'fmenu': S.fm = id; modal(fmenuV); return;
    case 'fnewdir': S.fn = { k: 'new', v: '' }; modal(fnameV); $('#fnin')?.focus(); return;
    case 'fren': {
      const [k, i] = id.split(':'), it = k === 'fi' ? e.files.find((f) => f.id === i) : fdirOf(e, i);
      S.fn = { k, id: i, v: it.name }; modal(fnameV);
      const inp = $('#fnin'); if (inp) { inp.focus(); const dot = k === 'fi' ? it.name.lastIndexOf('.') : -1; inp.setSelectionRange(0, dot > 0 ? dot : it.name.length); }
      return;
    }
    case 'fnsave': {
      const d = S.fn, v = $('#fnin').value.trim();
      if (!v) return formErr('fnerr', 'Add meg a nevet.');
      try {
        if (d.k === 'new') await api('POST', `/api/events/${e.id}/folders`, { name: v, parent: S.fdir });
        else await api('PATCH', d.k === 'fi' ? `/api/files/${d.id}` : `/api/folders/${d.id}`, { name: v });
      } catch (err) { return formErr('fnerr', err.message); }
      closeM(); toast(d.k === 'new' ? 'Mappa létrehozva' : 'Átnevezve'); return refresh();
    }
    case 'sfqr': { const r = await api('POST', `/api/files/${id}/share`); S.sfq = { id, ...r }; modal(sfQrV); return; }
    case 'sfcopy': try { await navigator.clipboard.writeText(S.sfq.url); toast('Link kimásolva'); } catch (_) { toast('A másolás nem sikerült, jelöld ki a linket kézzel'); } return;
    case 'sfmail': { const f = id && e.files.find((x) => x.id === id); S.sfm = { dir: f ? f.dir : S.fdir, pre: new Set(f ? [f.id] : []) }; modal(sfMailV, true); $('#sfe')?.focus(); return; }
    case 'sfsend': {
      const files = [...document.querySelectorAll('input[name=sff]:checked')].map((x) => x.value);
      b.disabled = true;
      try { await api('POST', `/api/events/${e.id}/selfies/mail`, { files, email: $('#sfe').value.trim(), name: $('#sfn').value, note: $('#sfx').value }); }
      catch (err) { b.disabled = false; return formErr('sferr', err.message); }
      closeM(); toast(files.length > 1 ? `${files.length} kép elküldve, a levél úton van` : 'Kép elküldve, a levél úton van'); return refresh();
    }
    case 'fmove': S.fmv = [id]; modal(fmoveV); return;
    case 'fmvsave': { const r = $('input[name=fmvto]:checked'); if (!r) return; const it = S.fmv; if (it.length > 1) { await fMove(it, r.value || null, b); return; } closeM(); await fMove(it, r.value || null); return; }
    // --- tömeges műveletek a kijelölt elemeken
    case 'fselall': fselAll(true); return;
    case 'fselnone': fselAll(false); return;
    case 'fseltoolong': toast('Ennyi elemet nem lehet egyszerre letölteni. Jelölj ki kevesebbet, vagy töltsd le a szülőmappát egészben.'); return;
    case 'fselmove': if (fbusyNow()) return; S.fmv = [...S.fsel]; modal(fmoveV); return;
    case 'fselmail': if (S.fsel.size > 10) { toast('Egy levélben legfeljebb 10 kép mehet. Jelölj ki kevesebbet.'); return; } S.sfm = { dir: S.fdir, pre: new Set(fselList(e).map((x) => x.id)) }; modal(sfMailV, true); $('#sfe')?.focus(); return;
    case 'fseldel': {
      if (fbusyNow()) return;
      const L = fselList(e), D = L.filter((x) => x.del); if (!D.length) return;
      const df = D.filter((x) => x.k === 'fi'), dd = D.filter((x) => x.k === 'fo');
      const inner = dd.reduce((s, x) => s + fdirTree(e, x.id).files.length, 0), sub = dd.reduce((s, x) => s + fdirTree(e, x.id).sub.length, 0);
      const what = D.length === 1 ? `A(z) „${h(D[0].it.name)}”${dd.length ? ' mappa a teljes tartalmával' : ''}` : `${fcnt(dd.length, df.length)}${dd.length ? ' a mappák teljes tartalmával' : ''}`;
      const inn = inner || sub ? ` (${fcnt(sub, inner).replace('mappa', 'almappa')} a mappákban)` : '';
      const skip = L.length > D.length ? ` <b>${L.length - D.length} kijelölt elemet nem törölhetsz</b>, ezek megmaradnak (fájlt a feltöltője, mappát a létrehozója, illetve az adminisztrátor törölhet).` : '';
      S.fdl = D.map((x) => x.key);
      modal(confirmV(D.length > 1 ? `${D.length} elem törlése` : dd.length ? 'Mappa törlése' : 'Fájl törlése', `${what}${inn} végleg törlődik, a többi szervező sem éri el többé.${skip}`, 'fseldel-ok', 'Törlés')); return;
    }
    case 'fseldel-ok': {
      const L = S.fdl.map((k) => fselItem(e, k)).filter(Boolean); if (fbusyNow()) return;
      let ok = 0, nf = 0; const bad = [];
      try {
        for (const [i, x] of L.entries()) {
          fbusy(L.length > 1 ? `Törlés: ${i + 1} / ${L.length}…` : 'Törlés…', b);
          try { const r = await api('DELETE', x.k === 'fi' ? `/api/files/${x.id}` : `/api/folders/${x.id}`, x.k === 'fo' ? { confirm: true } : undefined); ok++; nf += x.k === 'fi' ? 1 : r.files || 0; S.fsel.delete(x.key); }
          catch (err) { bad.push(`${x.it.name}: ${err.message}`); }
        }
      } finally { S.fbusy = null; }
      closeM();
      toast(bad.length ? `${ok ? `${ok} elem törölve. ` : ''}Nem sikerült: ${errList(bad)}` : ok > 1 ? `${ok} elem törölve${nf ? ` (összesen ${nf} fájl)` : ''}` : 'Törölve');
      return refresh();
    }
    case 'fshare': { const f = fdirOf(e, id); S.fsh = { id, custom: f.acl.custom, all: f.acl.all, users: { ...f.acl.users } }; modal(fshareV); return; }
    case 'fshsave': {
      const d = S.fsh;
      try { await api('PATCH', `/api/folders/${d.id}`, { share: { custom: d.custom, all: d.all, users: d.custom ? d.users : {} } }); } catch (err) { return formErr('fsherr', err.message); }
      closeM(); toast('Hozzáférés mentve'); return refresh();
    }
    case 'fdeldir': {
      const f = fdirOf(e, id), sub = e.folders.filter((x) => fpath(e, x.id).some((y) => y.id === id)).map((x) => x.id), n = e.files.filter((x) => sub.includes(x.dir)).length;
      S.pf = id; modal(confirmV('Mappa törlése', `A(z) „${h(f.name)}” mappa a teljes tartalmával${n ? ` (${n} fájl${sub.length > 1 ? `, ${sub.length - 1} almappa` : ''})` : ''} végleg törlődik.`, 'fdeldir-ok', 'Törlés')); return;
    }
    case 'fdeldir-ok': {
      const r = await api('DELETE', `/api/folders/${S.pf}`, { confirm: true }); closeM();
      if (S.fdir && fpath(e, S.fdir).some((x) => x.id === S.pf)) S.fdir = fdirOf(e, S.pf)?.p || null;
      toast(r.files ? `Mappa törölve (${r.files} fájllal)` : 'Mappa törölve'); return refresh();
    }
    case 'fdel': { const f = e.files.find((x) => x.id === id); S.pf = id; modal(confirmV('Fájl törlése', `A(z) „${h(f.name)}” végleg törlődik, a többi szervező sem éri el többé.`, 'fdel-ok', 'Törlés')); return; }
    case 'fdel-ok': await api('DELETE', `/api/files/${S.pf}`); closeM(); toast('Fájl törölve'); return refresh();
    case 'wpromote': {
      const w = e.wait.find((x) => x.id === id); S.pw = id;
      modal(confirmV('Felvétel a várólistáról', `${h(w.n)} foglalása (${w.ppl} fő: ${h(waitTickets(e, w))}) rendes jelentkezés lesz. ${w.email ? `A visszaigazolás a QR-kódos belépőkkel ide megy: ${h(w.email)}.` : 'Nincs e-mail címe, ezért értesítsd személyesen.'}`, 'wpromote-ok', 'Felvétel', true));
      return;
    }
    case 'wpromote-ok': { const r = await api('POST', `/api/waitlist/${S.pw}/promote`); closeM(); toast(r.email ? `Felvéve. Visszaigazolás megy ide: ${r.email}` : 'Felvéve a jelentkezők közé'); return refresh(); }
    case 'wdel': { const w = e.wait.find((x) => x.id === id); S.pw = id; modal(confirmV('Törlés a várólistáról', `${h(w.n)} (${w.ppl} fő) lekerül a várólistáról. Értesítést nem kap.`, 'wdel-ok', 'Törlés')); return; }
    case 'wdel-ok': await api('DELETE', `/api/waitlist/${S.pw}`); closeM(); toast('Levéve a várólistáról'); return refresh();
    case 'x': closeM(); return;
    case 'redit': if (S.rEdit) { await rLeave(); await loadEv(); } else rEnter(); render(); return;
    case 'rtool': S.rTool = id; S.rSel = null; render(); return;
    case 'rundo': rUndo(); return;
    case 'rredo': rRedo(); return;
    case 'rdel': rDel(); return;
    case 'rdup': rDup(); return;
    case 'rdesel': S.rSel = null; render(); return;
    case 'rfront': case 'rback': { const it = rItem(S.rSel); if (!it) return; rPush(); S.rItems.splice(S.rItems.indexOf(it), 1); if (a === 'rfront') S.rItems.push(it); else S.rItems.unshift(it); rSave(); render(); return; }
    case 'rpc': { const it = rItem(S.rSel); if (!it) return; rPush(); it[b.dataset.k] = id; rSave(); render(); return; }
    case 'rreset': modal(() => `<h2>Alap alaprajz visszaállítása</h2><p class="sub" style="margin-top:8px">Minden rajzolt alakzat, vonal és felirat törlődik, és visszakerül az alap színpad, táncparkett és bejárat. Az asztalok a helyükön maradnak. Visszavonással még visszahozhatod.</p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="danger" data-act="rreset-ok">Visszaállítás</button></div>`); return;
    case 'rreset-ok': closeM(); rPush(); S.rItems = clone(DEF_ROOM); S.rSel = null; rSave(); render(); return;
    case 'smode': await rLeave(); S.seatMode = id; S.selTable = null; try { localStorage.setItem('nyitany-seatmode', id); } catch (_) {} render(); return;
    case 'sel': {
      const was = S.sel;
      S.sel = S.sel === id ? null : id;
      // ülő vendég kijelölése a rajzon és a panelen is látszik: ott teljes újrarajzolás kell
      const seated = (v) => v && v.startsWith('g:') && findG(e, v.slice(2)).g?.tb;
      if (seated(was) || seated(S.sel)) render();
      else { const l = $('#uslist'); if (l) { const sc = l.scrollTop; l.innerHTML = unseatList(e); l.scrollTop = sc; } }
      if (S.sel) toast(!seatsOn(e) ? 'Most koppints arra az asztalra, ahová ülteted' : seated(S.sel) ? 'Most koppints arra a székre, ahová átülteted (foglalt széknél helyet cserélnek)' : 'Most koppints arra az asztalra vagy székre, ahová ülteted');
      return;
    }
    case 'seatat': {
      // szék a rajzon vagy a panelen: kijelölt vendéget ide ültet; különben az ülőt kijelöli, az üreset megnyitja
      const [tid, sn] = id.split(':'), g = occupants(e, tid).find((y) => y.sn === +sn);
      if (S.sel) { await seatItem(S.sel, tid, +sn); return; }
      if (g && can(e, 'ules')) { S.sel = 'g:' + g.id; S.selTable = tid; render(); toast('Most koppints arra a székre, ahová átülteted (foglalt széknél helyet cserélnek)'); return; }
      S.selTable = tid; render();
      return;
    }
    case 'unseat': await api('POST', `/api/events/${e.id}/seat`, { guestIds: [id], tableId: null }); await loadEv(); render(); return;
    case 'closetb': S.selTable = null; render(); return;
    case 'addtable': modal(() => `<h2>Új asztal</h2><div class="fg" style="margin-top:14px"><label><span>Név</span><input id="tn" value="${ev().tables.length + 1}. asztal"></label><label><span>Forma</span><select id="ts"><option value="round">Kerek</option><option value="rect">Téglalap</option></select></label><label><span>Férőhely</span><input id="tc" type="number" min="1" max="40" value="8"></label></div><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="tbsave">Hozzáadás</button></div>`); return;
    case 'tbsave': { const r = await api('POST', `/api/events/${e.id}/tables`, { name: $('#tn').value, shape: $('#ts').value, seats: Number($('#tc').value) || 8 }); closeM(); S.selTable = r.id; S.seatMode = 'graf'; await loadEv(); render(); return; }
    case 'deltable': await api('DELETE', `/api/tables/${S.selTable}`); S.selTable = null; await loadEv(); render(); return;
    case 'ckin': {
      const { g } = findG(e, id);
      try {
        await api('POST', `/api/guests/${id}/checkin`, { in: !g.in, dev: DEV }, { timeout: 6000 });
        await loadEv(); updCheck();
        toast(!g.in ? `${g.n} beléptetve` : 'Visszavonva');
      } catch (err) {
        if (!err.offline || !OFF() || g.in) throw err; // offline visszavonni nem lehet
        S.offline = true;
        const lr = OFF().localCheckin(g.code);
        S.pend = OFF().pending();
        if (lr.status === 'ok') { g.in = true; g.inT = Date.now(); beep(true); toast(`${g.n} beléptetve (offline)`); }
        else if (lr.status === 'already') toast(`${g.n} már bent van`);
        else toast('Ezt a vendéget offline nem találom a helyi listán.');
        render();
      }
      const c = $('#cq'); if (c) { c.focus(); c.select(); }
      return;
    }
    case 'sync': return doSync(true);
    case 'pair': modal(pairV); setTimeout(() => $('#pcode')?.focus(), 30); loadPairs(); return;
    case 'pairok': return doPair();
    case 'unpair': {
      const own = (S.pairs || []).some((p) => p.id === id);
      await api('DELETE', `/api/events/${e.id}/screen/pairs/${encodeURIComponent(id)}${own ? `?dev=${DEV}` : ''}`);
      toast('Leválasztva: a kivetítőn újra a párosító kód látszik');
      if (own) await loadPairs();
      return S.tab === 'kivetito' ? refresh() : undefined;
    }
    case 'dropq': {
      const p = OFF() ? OFF().pending() : 0;
      modal(confirmV('Beléptetési sor eldobása', `${p} olyan beléptetés van, ami még nem jutott el a szerverre. Ha eldobod, ezek véglegesen elvesznek, és az érintett vendégek a szerveren nem lesznek beléptetve. Csak akkor használd, ha a kiküldés sehogy nem sikerül.`, 'dropq-ok', `Eldobás (${p})`));
      return;
    }
    case 'dropq-ok': { if (OFF()) OFF().dropQueue(); S.pend = 0; closeM(); toast('A sor eldobva'); try { await loadEv(); } catch (_) {} render(); return; }
    case 'camstart': return startCam();
    case 'camstop': stopCam(); S.camOff = true; render(); return;
    case 'mtpl': S.mt = id; render(); return;
    case 'mreset': {
      const d = e.mailTpls.find((t) => t.key === id);
      await api('PATCH', `/api/events/${e.id}`, { [id + 'Subject']: d.def.subject, [id + 'Body']: d.def.body });
      toast('Alapszöveg visszaállítva'); return refresh();
    }
    case 'stab': S.stab = id; render(); return;
    case 'ins': {
      const t = $('#mbody'), k = '{' + id + '}', p = t.selectionStart ?? t.value.length;
      t.value = t.value.slice(0, p) + k + t.value.slice(t.selectionEnd ?? p);
      e.mails[S.mt].body = t.value; updMailPrev(e);
      t.focus(); t.selectionStart = t.selectionEnd = p + k.length;
      await api('PATCH', `/api/events/${e.id}`, { [S.mt + 'Body']: t.value });
      return;
    }
    case 'sendpre': { const n = e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).filter((g) => g.a.email).length; modal(confirmV('Bál előtti levél kiküldése', `A levél ${n} címzetthez megy ki, mindenkihez a saját nevével, asztalával és QR-kódjával. Biztosan kiküldöd?`, 'sendpre-ok', `Kiküldés (${n})`, true)); return; }
    case 'sendpre-ok': { const r = await api('POST', `/api/events/${e.id}/send-pre`); closeM(); toast(r.smtp ? `${r.queued} levél küldése elindult. Az állapotot az Elküldött levelek listában látod.` : 'Az SMTP nincs beállítva, a levelek nem mentek ki.'); await loadEv(); render(); setTimeout(() => { if (S.tab === 'email') refresh(); }, 4000); return; }
    case 'addtt': await api('POST', `/api/events/${e.id}/tickets`, {}); return refresh();
    case 'deltt': await api('DELETE', `/api/tickets/${id}`); return refresh();
    case 'addfld': await api('POST', `/api/events/${e.id}/fields`, {}); return refresh();
    case 'delfld': await api('DELETE', `/api/events/${e.id}/fields/${encodeURIComponent(id)}`); return refresh();
    case 'copylink': try { await navigator.clipboard.writeText(`${location.origin}/j/${e.slug}`); toast('Link kimásolva'); } catch (_) { toast('A másolás nem sikerült, jelöld ki a linket kézzel'); } return;
    case 'anon': modal(confirmV('Személyes adatok anonimizálása', `A(z) ${h(e.name)} minden vendégének neve, e-mail címe, telefonszáma és egyéb megadott adata végleg törlődik. A befizetett összegek, a jegyek száma és a statisztika megmarad. Ezt nem lehet visszavonni.`, 'anon-ok', 'Anonimizálás')); return;
    case 'anon-ok': await api('POST', `/api/events/${e.id}/anonymize`); closeM(); toast('Az adatok anonimizálva'); return refresh();
    case 'delev': modal(confirmV('Esemény törlése', `A(z) ${h(e.name)} minden jelentkezése, befizetése, ülésrendje és naplója végleg törlődik. Ezt nem lehet visszavonni. Ha csak a személyes adatokat akarod törölni, használd inkább az anonimizálást.`, 'delev-ok', 'Végleges törlés')); return;
    case 'delev-ok': await api('DELETE', `/api/events/${e.id}`, { confirm: true }); closeM(); S.view = 'events'; EV = null; toast('Esemény törölve'); return refresh();
    case 'adduser': modal(() => `<h2>Új felhasználó</h2><div class="fg" style="margin-top:14px"><label><span>Név</span><input id="un"></label><label><span>E-mail cím</span><input id="ue" type="email"></label><label><span>Szerepkör</span><select id="ur"><option value="user">Segéd</option><option value="admin">Adminisztrátor</option></select></label><label><span>Kezdő jelszó (legalább 8 karakter)</span><input id="up" type="text" autocomplete="off"></label><label class="ck"><input id="uw" type="checkbox" checked>Üdvözlő e-mail küldése (belépési cím és első lépések)</label></div><p class="sub" style="margin-top:10px">A jelszót a levél nem tartalmazza: add át neki személyesen; belépés után a Jelszó gombbal megváltoztathatja.</p><p class="err" id="uerr" hidden></p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="usave">Felvétel</button></div>`); return;
    case 'usave': try { const want = $('#uw').checked; const r = await api('POST', '/api/users', { name: $('#un').value, email: $('#ue').value, role: $('#ur').value, password: $('#up').value, welcome: want }); closeM(); toast(r.welcome ? `Felhasználó felvéve, üdvözlő levél megy ide: ${r.email}` : want ? 'Felhasználó felvéve (üdvözlő levél nem ment ki: nincs beállítva SMTP)' : 'Felhasználó felvéve'); return refresh(); } catch (err) { formErr('uerr', err.message); } return;
    case 'resetpw': S.du = id; modal(() => `<h2>Új jelszó</h2><p class="sub">${h(S.users.find((u) => u.id === S.du)?.name)} minden eszközről kijelentkezik.</p><label style="display:block;margin-top:14px"><span>Új jelszó (legalább 8 karakter)</span><input id="rp" type="text" autocomplete="off"></label><p class="err" id="rerr" hidden></p><div class="mf"><button class="ghost" data-act="x">Mégse</button><button class="btn" data-act="resetpw-ok">Mentés</button></div>`); return;
    case 'resetpw-ok': try { await api('PATCH', `/api/users/${S.du}`, { password: $('#rp').value }); closeM(); toast('Jelszó beállítva'); } catch (err) { formErr('rerr', err.message); } return;
    case 'deluser': { S.du = id; const u = S.users.find((x) => x.id === id); modal(confirmV('Felhasználó törlése', `${h(u.name)} többé nem tud belépni, és lekerül minden eseményről. A naplóban a neve megmarad.`, 'deluser-ok', 'Törlés')); return; }
    case 'deluser-ok': await api('DELETE', `/api/users/${S.du}`); closeM(); return refresh();
    default: return;
  }
}
// fájltár: a négyzetek a kattintásból tudják, hogy Shift-tel (tartomány) jelöltek-e
document.addEventListener('click', (x) => { const c = x.target.closest && x.target.closest('input[data-fsel]'); if (c) fselClick(c.dataset.fsel, x.shiftKey, c.checked); });
document.addEventListener('mousedown', (x) => { if (x.shiftKey && x.target.closest && x.target.closest('.fzone .fopen,.fzone .fsel,.fzone .pickcell')) x.preventDefault(); });
document.addEventListener('click', async (x) => {
  primeAudio();
  const b = x.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act, id = b.dataset.id;
  if (a === 'closeov') { if (x.target === b) closeM(); return; }
  if (b.tagName === 'A') x.preventDefault();
  if (b.dataset.busy) return;
  b.dataset.busy = '1';
  try { await onAct(a, id, b, x); }
  catch (err) { toast(err.message); if (S.view === 'event' && S.me) { try { await loadEv(); render(); if (S.m) reModal(); } catch (_) {} } }
  finally { delete b.dataset.busy; }
});

// beállítási mezők: változáskor mentés a szerverre
const EVMAP = { 'ev.supportOn': 'supportOn', 'ev.supportName': 'supportName', 'ev.supportPrice': 'supportPrice', 'ev.name': 'name', 'ev.date': 'date', 'ev.time': 'time', 'ev.venue': 'venue', 'ev.cap': 'cap', 'ev.open': 'open', 'ev.waitlistOn': 'waitlistOn', 'gdpr.text': 'gdprText', 'gdpr.days': 'gdprDays', 'mail.confirm.subject': 'confirmSubject', 'mail.confirm.body': 'confirmBody', 'mail.pre.subject': 'preSubject', 'mail.pre.body': 'preBody', 'mail.wait.subject': 'waitSubject', 'mail.wait.body': 'waitBody', 'mail.poll.subject': 'pollSubject', 'mail.poll.body': 'pollBody' };
async function setF(el) {
  const e = ev(), f = el.dataset.f, p = f.split('.'), v = el.type === 'checkbox' ? el.checked : el.value;
  try {
    if (f === 'mp') { S.mp = v; updMailPrev(e); return; }
    if (f === 'bth.types') {
      const types = [...document.querySelectorAll('[data-f="bth.types"]:checked')].map((x) => x.value);
      if (!types.length) { el.checked = true; toast('Legalább egy képtípus maradjon bejelölve.'); return; }
      await api('PATCH', `/api/events/${e.id}/booth`, { types }); toast('Mentve, pár másodpercen belül az automatán is életbe lép'); return refresh();
    }
    if (p[0] === 'bth') { await api('PATCH', `/api/events/${e.id}/booth`, { [p[1]]: el.type === 'number' ? Number(v) : v }); toast('Mentve, pár másodpercen belül az automatán is életbe lép'); return refresh(); }
    if (p[0] === 'bcam') { await api('PATCH', `/api/events/${e.id}/booth/devices/${encodeURIComponent(p[1])}`, { cam: v || null }); toast('Kamera kiválasztva, pár másodpercen belül átvált'); return refresh(); }
    if (f === 'scr.msgs') { await api('PATCH', `/api/events/${e.id}/screen`, { msgs: String(v).split('\n').map((x) => x.trim()).filter(Boolean) }); toast('Üzenetek mentve'); return refresh(); }
    if (f === 'scr.show') { await api('PATCH', `/api/events/${e.id}/screen`, { show: Number(v) }); toast(`Mentve: ${Number(v)} másodperc`); return refresh(); }
    if (f === 'scr.names') { await api('PATCH', `/api/events/${e.id}/screen`, { names: !!v }); toast('Mentve'); return refresh(); }
    if (p[0] === 'feat') { const off = (e.off || []).filter((k) => k !== p[1]).concat(v ? [] : [p[1]]); await api('PATCH', `/api/events/${e.id}`, { featuresOff: off }); toast(v ? 'Bekapcsolva' : p[1] === 'szek' ? 'Kikapcsolva: az ülésrend csak asztalokkal megy, a székek nem látszanak' : 'Kikapcsolva, a lap eltűnt a menüből'); return refresh(); }
    if (EVMAP[f]) await api('PATCH', `/api/events/${e.id}`, { [EVMAP[f]]: ['cap', 'days', 'supportPrice'].includes(p[1]) ? Number(v) : v });
    else if (p[0] === 'tt') await api('PATCH', `/api/tickets/${p[1]}`, { [p[2]]: p[2] === 'price' ? Number(v) : p[2] === 'quota' ? (String(v).trim() === '' ? null : Number(v)) : v });
    else if (p[0] === 'fld') await api('PATCH', `/api/events/${e.id}/fields/${encodeURIComponent(p[1])}`, { [p[2]]: p[2] === 'opts' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v });
    else if (p[0] === 'tbl') await api('PATCH', `/api/tables/${p[1]}`, { [p[2]]: p[2] === 'seats' ? Number(v) : v });
    else if (p[0] === 'user') { await api('PATCH', `/api/users/${p[1]}`, { [p[2]]: v }); return refresh(); }
    if (p[0] === 'mail') { toast('Sablon mentve'); return; } // a helyi előnézet már frissült
    toast('Mentve');
  } catch (err) { toast(err.message); }
  await refresh();
}
function setD(el) {
  const D = S.draft; if (!D) return;
  const p = el.dataset.d.split('.'), v = el.type === 'checkbox' ? el.checked : el.value;
  if (p[0] === 'a') { const k = p.slice(1).join('.'); if (v === '' || v === false) delete D.a[k]; else D.a[k] = v; } else D[p[0]] = v;
  const t = $('#dtot'); if (t) t.textContent = ft(dTotal());
}
document.addEventListener('change', async (x) => {
  const el = x.target;
  if (el.id === 'pickall') { const vis = visibleRegIds(ev()); if (el.checked) vis.forEach((i) => S.pick.add(i)); else vis.forEach((i) => S.pick.delete(i)); render(); return; }
  if (el.id === 'fselall') { fselAll(el.checked); return; }
  if (el.id === 'fup') { const fl = [...(el.files || [])]; el.value = ''; return uploadFiles(fl); }
  if (el.id === 'qrfile') { const f = el.files && el.files[0]; el.value = ''; if (!f) return; S.scan = { k: 'warn', t: 'Beolvasás…', wait: true }; updCheck(); const code = await decodeImg(f).catch(() => null); if (code) await onScan(code); else { S.scan = { k: 'bad', t: 'Nem találtam QR-kódot', d: 'Próbáld újra közelebbről és jó fényben.' }; beep(false); if (S.tab === 'ruhatar') updCloak(); else updCheck(); } return; }
  if (el.dataset.sh !== undefined && S.fsh) {
    const k = el.dataset.sh, d = S.fsh;
    if (k === 'custom') d.custom = el.value === 'custom';
    else if (k === 'all') d.all = el.value;
    else if (k.startsWith('u.')) { if (el.value) d.users[k.slice(2)] = el.value; else delete d.users[k.slice(2)]; }
    reModal(); return;
  }
  if (el.dataset.f) return setF(el);
  if (el.dataset.addto) { if (el.value) seatItem(el.value, el.dataset.addto); return; }
  if (el.dataset.seatof) { if (el.value) seatItem('g:' + el.dataset.seatof, el.dataset.tb, +el.value); return; }
  if (el.dataset.perm) {
    const uid = el.dataset.perm.split(':')[0];
    const perms = [...document.querySelectorAll(`[data-perm^="${uid}:"]:checked`)].map((c) => c.dataset.perm.split(':')[1]);
    if (!perms.length) { el.checked = true; toast('Legalább egy terület maradjon bejelölve. Ha le akarod venni az eseményről, használd a Levétel gombot.'); return; }
    try { await api('PUT', `/api/events/${ev().id}/staff/${uid}`, { perms }); toast('Hozzáférés mentve'); } catch (err) { toast(err.message); }
    return refresh();
  }
  if (el.dataset.addstaff) {
    const v = el.value; el.value = '';
    if (!v) return;
    const [level, uid] = v.split(':');
    try { await api('PUT', `/api/events/${ev().id}/staff/${uid}`, level === 'ruhatar' ? { perms: ['ruhatar'] } : { level }); toast(level === 'szerk' ? 'Hozzáadva, mindenhez hozzáfér' : level === 'ruhatar' ? 'Hozzáadva, csak ruhatár' : 'Hozzáadva, csak beléptetés'); } catch (err) { toast(err.message); }
    return refresh();
  }
  if (el.dataset.d !== undefined) setD(el);
});
document.addEventListener('input', (x) => {
  const el = x.target, e = ev();
  if (el.dataset && el.dataset.th && S.thd) { S.thd[el.dataset.th] = el.value; const pv = $('#thprev'); if (pv) pv.innerHTML = thPrev(S.thd); return; }
  if (el.id === 'sfe') {
    const er = $('#sferr'); if (er) er.hidden = true;
    // a listából választott vendég neve magától kitöltődik (amíg kézzel mást nem írtak be)
    const n = $('#sfn'), g = e.regs.flatMap((r) => r.guests).find((x) => x.a.email && x.a.email.toLowerCase() === el.value.trim().toLowerCase());
    if (n && g && (!n.value || n.value === n.dataset.auto)) { n.value = g.n; n.dataset.auto = g.n; }
    return;
  }
  if (el.id === 'q') { S.q = el.value; const t = $('#rtb'); if (t) t.innerHTML = regRows(e); return; }
  if (el.id === 'pcode') { const v = el.value.replace(/\D/g, '').slice(0, 4); if (v !== el.value) el.value = v; if (v.length === 4) doPair(); return; }
  if (el.id === 'cq') { S.cq = el.value; $('#ckres').innerHTML = ckRows(e); return; }
  if (el.id === 'tq') { S.tq = el.value; $('#tblist').innerHTML = tombolaRows(e); return; }
  if (el.id === 'kq') { S.kq = el.value; const l = $('#cklist'); l.innerHTML = cloakRows(e); l.nyLast = l.innerHTML; return; }
  if (el.id === 'sq') { S.sq = el.value; $('#uslist').innerHTML = unseatList(e); return; }
  if (el.dataset.d !== undefined && el.type !== 'checkbox' && el.tagName !== 'SELECT') return setD(el);
  if (el.dataset.f && el.dataset.f.startsWith('mail.')) { const p = el.dataset.f.split('.'); e.mails[p[1]][p[2]] = el.value; updMailPrev(e); }
});
document.addEventListener('keydown', async (x) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(x.target.tagName) && x.target.type !== 'checkbox';
  if (x.key === 'Escape') { if (S.m) closeM(); else if (S.view === 'event' && S.tab === 'fajl' && S.fsel.size && !typing) { fselAll(false); return; } }
  if ((x.ctrlKey || x.metaKey) && !x.altKey && x.key.toLowerCase() === 'a' && !S.m && S.view === 'event' && S.tab === 'fajl' && !typing && ev()) { x.preventDefault(); fselAll(true); return; }
  if (S.pv && S.m === fpreviewV && (x.key === 'ArrowLeft' || x.key === 'ArrowRight') && !/^(INPUT|TEXTAREA|SELECT|VIDEO|AUDIO)$/.test(x.target.tagName)) { const bs = document.querySelectorAll('.pva [data-act=fpv]'); if (bs.length) { x.preventDefault(); bs[x.key === 'ArrowLeft' ? 0 : 1].click(); } return; }
  if (x.key === 'Enter' && x.target.id === 'pcode') { x.preventDefault(); doPair(); return; }
  if (x.key === 'Enter' && x.target.id === 'fnin') { x.preventDefault(); $('[data-act=fnsave]')?.click(); return; }
  if (x.key === '/' && !S.m && !x.ctrlKey && !x.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(x.target.tagName)) {
    const f = $('#q') || $('#cq') || $('#kq') || $('#sq');
    if (f) { x.preventDefault(); f.focus(); f.select(); }
  }
  if (x.key === 'Enter' && x.target.id === 'ckno') { x.preventDefault(); const b = $('[data-act=ckin2]'); if (b) b.click(); return; }
  if (x.key === 'Enter' && x.target.id === 'kq' && S.kq.trim()) {
    // beolvasó pisztoly vagy kézzel beírt kód: pontos kódra a vendég megnyílik; egyetlen találatra is
    x.preventDefault(); const q = S.kq.trim(), e = ev(), up = q.toUpperCase().replace(/\s+/g, '');
    const exact = allGuests(e).find((y) => y.g.code === up) || allGuests(e).find((y) => y.g.ck && y.g.ck.toUpperCase() === up);
    if (exact) { S.kq = ''; x.target.value = ''; await doCloakScan(exact.g.code); }
    return;
  }
  if (x.key === 'Enter' && x.target.id === 'cq' && S.cq.trim()) { x.preventDefault(); const q = S.cq.trim(); S.cq = ''; x.target.value = ''; await doCheckin(q); updCheck(); }
  if ((x.key === 'Enter' || x.key === ' ') && x.target.classList?.contains('tb')) { x.preventDefault(); tableClick(x.target.dataset.id); }
});

function tableClick(tid) { if (S.sel) { seatItem(S.sel, tid); return; } S.selTable = S.selTable === tid ? null : tid; render(); }
let drag = null;
document.addEventListener('pointerdown', (x) => {
  const t = x.target.closest('.tb'); if (!t || x.button > 0 || x.target.closest('.st[data-seat]')) return;
  const room = t.closest('.room');
  drag = { el: t, id: t.dataset.id, rr: room.getBoundingClientRect(), sx: x.clientX, sy: x.clientY, moved: false, edit: can(ev(), 'ules') };
  try { t.setPointerCapture(x.pointerId); } catch (_) {}
});
document.addEventListener('pointermove', (x) => {
  if (!drag || !drag.edit) return;
  if (!drag.moved && Math.hypot(x.clientX - drag.sx, x.clientY - drag.sy) < 6) return;
  drag.moved = true;
  drag.x = Math.min(95, Math.max(5, (x.clientX - drag.rr.left) / drag.rr.width * 100));
  drag.y = Math.min(94, Math.max(6, (x.clientY - drag.rr.top) / drag.rr.height * 100));
  drag.el.style.left = drag.x + '%'; drag.el.style.top = drag.y + '%';
});
document.addEventListener('pointerup', async () => {
  if (!drag) return;
  const d = drag; drag = null;
  const e = ev(), T = e && e.tables.find((t) => t.id === d.id);
  if (!T) return;
  if (d.moved) { T.x = +d.x.toFixed(1); T.y = +d.y.toFixed(1); try { await api('PATCH', `/api/tables/${T.id}`, { x: T.x, y: T.y }); } catch (err) { toast(err.message); await loadEv(); render(); } }
  else tableClick(T.id);
});
document.addEventListener('pointercancel', () => { drag = null; });
document.addEventListener('dragstart', (x) => {
  const c = x.target.closest && x.target.closest('[data-drag]'); if (!c) return;
  // egy kijelölt fájlt vagy mappát húzva az összes kijelölt megy vele
  const k = c.dataset.drag, many = /^f[io]:/.test(k) && S.fsel.has(k) && S.fsel.size > 1;
  x.dataTransfer.setData('text/plain', many ? [...S.fsel].join(',') : k); x.dataTransfer.effectAllowed = 'move';
});
document.addEventListener('dragover', (x) => {
  const t = x.target.closest && x.target.closest('.tb,.tcard,.unseat'); if (!t) return;
  x.preventDefault(); t.classList.add('over');
  // a szék, amire épp ráhúzták, külön is kiemelve
  const st = x.target.closest('.st');
  document.querySelectorAll('.st.over').forEach((n) => { if (n !== st) n.classList.remove('over'); });
  if (st) st.classList.add('over');
});
document.addEventListener('dragend', () => document.querySelectorAll('.st.over,.tb.over').forEach((n) => n.classList.remove('over')));
document.addEventListener('dragleave', (x) => { const t = x.target.closest && x.target.closest('.tb,.tcard'); if (t && !t.contains(x.relatedTarget)) t.classList.remove('over'); });
document.addEventListener('drop', async (x) => {
  const t = x.target.closest && x.target.closest('.tb,.tcard,.unseat'); if (!t) return;
  x.preventDefault();
  const it = x.dataTransfer.getData('text/plain');
  if (t.classList.contains('unseat')) { const [k, gid] = it.split(':'); if (k === 'g' && findG(ev(), gid).g?.tb) { try { await api('POST', `/api/events/${ev().id}/seat`, { guestIds: [gid], tableId: null }); } catch (err) { toast(err.message); } await loadEv(); render(); } return; }
  const st = t.classList.contains('tb') && x.target.closest('.st');
  t.classList.remove('over');
  seatItem(it, t.dataset.id, st && st.dataset.seat ? +st.dataset.seat : undefined);
});

// fájltár: fájlok behúzása a gépről, és áthelyezés húzással (fájl/mappa egy mappára vagy az útvonalra)
const fdropAt = (x) => { const t = x.target.closest && x.target.closest('[data-fdrop]'); return t && t.dataset.fdrop ? t : null; };
const fdropDir = (t) => (t.dataset.fdrop === 'root' ? null : t.dataset.fdrop);
document.addEventListener('dragover', (x) => {
  if (S.tab !== 'fajl' || !x.dataTransfer) return;
  const types = [...x.dataTransfer.types], t = fdropAt(x), z = x.target.closest && x.target.closest('#fdrop');
  if (types.includes('Files')) {
    if (t && fdirRole(ev(), fdropDir(t)) === 'edit') { x.preventDefault(); t.classList.add('over'); }
    else if (z && z.classList.contains('can')) { x.preventDefault(); z.classList.add('over'); }
  } else if (t && types.includes('text/plain')) { x.preventDefault(); x.dataTransfer.dropEffect = 'move'; t.classList.add('over'); }
});
document.addEventListener('dragleave', (x) => {
  const t = x.target.closest && x.target.closest('[data-fdrop],#fdrop');
  if (t && !t.contains(x.relatedTarget)) t.classList.remove('over');
});
document.addEventListener('drop', (x) => {
  if (S.tab !== 'fajl' || !x.dataTransfer) return;
  document.querySelectorAll('.over[data-fdrop],#fdrop.over').forEach((n) => n.classList.remove('over'));
  const t = fdropAt(x), z = x.target.closest && x.target.closest('#fdrop');
  if (x.dataTransfer.files.length) { if (!t && !z) return; x.preventDefault(); uploadFiles(x.dataTransfer.files, t ? fdropDir(t) : S.fdir); return; }
  const it = x.dataTransfer.getData('text/plain');
  if (t && /^f[io]:\d+(,f[io]:\d+)*$/.test(it)) { x.preventDefault(); fMove(it.split(','), fdropDir(t)); }
});
// több eszközös munka: a nyitott eseményt időnként frissítjük
setInterval(async () => {
  if (!S.me || S.view !== 'event' || S.m || drag || S.rEdit || window.NYBOOTHED.isOpen() || document.visibilityState !== 'visible') return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  try { await loadEv(); if (S.tab === 'belep') updCheck(); else if (S.tab === 'ruhatar') updCloak(); else render(); } catch (_) {}
}, 15000);
window.addEventListener('hashchange', () => { if (!S.me) return; const before = S.view + S.evId + S.tab; readHash(); if (before !== S.view + S.evId + S.tab) { if (S.view === 'event' && (!EV || EV.id !== S.evId)) EV = null; refresh(); } });

/** A helyi vendéglistából összerakott, csak a beléptetéshez elegendő esemény. */
function evFromCache(c) {
  const tns = [...new Set(c.guests.map((g) => g.tn).filter(Boolean))];
  const tbs = [...new Set(c.guests.map((g) => g.tb).filter(Boolean))];
  const tts = tns.map((n, i) => ({ id: 't' + i, name: n, price: 0, quota: null }));
  const tables = tbs.map((n, i) => ({ id: 'b' + i, name: n, shape: 'round', seats: 0, x: 50, y: 50 }));
  return {
    id: c.id, name: c.name, date: c.date, time: c.time || '', venue: c.venue, cap: c.guests.length, slug: '',
    open: false, anon: false, lvl: c.lvl === 'admin' ? 'admin' : 'staff', perms: ['belep'], smtp: true, support: null,
    gdpr: { text: '', days: 30 }, mails: { confirm: { subject: '', body: '' }, pre: { subject: '', body: '' } },
    staff: [], fields: [], log: [], sent: [], tts, tables,
    regs: c.guests.map((g) => ({
      id: 'c' + g.id, code: g.code, t: Date.now(), consent: true, cancelled: !!g.c, source: 'staff', payments: [],
      guests: [{ id: g.id, code: g.code, n: g.n, t: (tts.find((t) => t.name === g.tn) || { id: 't0' }).id, a: {}, tb: (tables.find((t) => t.name === g.tb) || {}).id || null, sn: g.sn || null, in: !!g.in, inT: g.inT }],
    })),
  };
}
function bootOffline() {
  const c = OFF() && OFF().event(OFF().lastEvent());
  if (!c) { S.me = null; render(); return false; }
  OFF().use(c.id);
  EV = evFromCache(c);
  S.offline = true; S.view = 'event'; S.evId = c.id; S.tab = 'belep'; S.pend = OFF().pending();
  render();
  return true;
}

window.addEventListener('online', () => { if (OFF() && OFF().pending()) doSync(false); else if (S.offline) refresh(); });
window.addEventListener('offline', () => { S.offline = true; render(); });
setInterval(() => { if (S.me && OFF() && OFF().pending() && navigator.onLine !== false) doSync(false); }, 20000);

// A felület offline is betöltődjön: a saját fájljainkat eltesszük.
// Service workert csak biztonságos környezetben enged a böngésző (HTTPS vagy localhost).
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    const urls = ['/', '/index.html'];
    for (const el of document.querySelectorAll('script[src], link[rel=stylesheet]')) {
      const u = new URL(el.src || el.href, location.href);
      if (u.origin === location.origin) urls.push(u.pathname + u.search);
    }
    const post = () => { const w = reg.active || navigator.serviceWorker.controller; if (w) w.postMessage({ type: 'cache', urls }); };
    if (reg.active) post(); else navigator.serviceWorker.ready.then(post);
  }).catch(() => {});
}

// Új verzió figyelése: induláskor, az ablakba visszatérve és 5 percenként megnézi a szerver verzióját.
async function checkVersion() {
  if (!VER.build || VER.fresh) return;
  try {
    const r = await fetch('/healthz', { cache: 'no-store' });
    const d = await r.json();
    if (d.build && d.build !== VER.build) { VER.fresh = d.version || d.build;
      // csak a címkét cseréli, hogy egy nyitott űrlap vagy a beolvasó kamera ne szakadjon meg
      for (const el of document.querySelectorAll('.ver')) el.outerHTML = verV();
      toast('Új verzió érhető el. Frissítsd az oldalt (menü alján).'); }
  } catch (_) {}
}
setInterval(checkVersion, 5 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVersion(); });
checkVersion();

(async () => {
  try {
    const r = await api('GET', '/api/me', undefined, { timeout: 10000 });
    S.me = r.user; S.smtp = r.smtp;
    if (OFF()) OFF().saveUser(r.user);
    readHash();
    await refresh();
    if (OFF() && OFF().pending()) doSync(false);
  } catch (e) {
    if (e.offline && OFF() && OFF().user()) { S.me = OFF().user(); if (bootOffline()) return; }
    S.me = null; render();
  }
})();
}
