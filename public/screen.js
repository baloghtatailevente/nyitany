'use strict';
/* Kivetítő: bejelentkezés nélkül, a titkos linkkel nyílik meg (/kivetito/<kód>?m=belep|udv|szav|kep).
   Két másodpercenként lekéri az állapotot; az új érkezőket sorba állítja, és egyenként mutatja. */
{
const $ = (s) => document.querySelector(s);
const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dd = (d) => new Date(d + 'T12:00:00').toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
const token = decodeURIComponent(location.pathname.split('/')[2] || '');
const qm = new URLSearchParams(location.search).get('m');
const MODE = ['belep', 'udv', 'szav', 'kep'].includes(qm) ? qm : 'udv';
const POLL_MS = 2000;
// ennyi ideig látszik egy érkező; ha többen várnak, rövidebb ideig, hogy a sor ne maradjon le
// a beléptetésnél az idő a Kivetítő lapon állítható (D.show másodperc)
const SHOW_ADD = 4000;
const showMs = () => (MODE === 'belep' ? Math.min(60, Math.max(3, Number(D && D.show) || 8)) * 1000 : 6500);
const busyMs = () => Math.min(showMs(), MODE === 'belep' ? 4500 : 4000);
const MSG_MS = 7000;
// Beléptetés módban a kivetítő saját azonosítója: ezzel ismeri fel a szerver, hogy melyik beléptetőhöz párosították.
// Minden lap (ablak) külön kivetítő, külön párosítással: az azonosító a lap sessionStorage-ében van, így
// újratöltéskor megmarad, de egy másik lap vagy ablak nem kapja meg. A megkettőzött lap viszont örökli a
// sessionStorage-et: ezért a lapok jelzik egymásnak, melyik azonosítót használják, és ütközéskor a később
// nyitott lap eldobja, és új kódot kér.
const SID_KEY = 'ny-scr-sid';
const born = Date.now() + Math.random();
const chan = MODE === 'belep' && 'BroadcastChannel' in window ? new BroadcastChannel('ny-scr-sid') : null;
let sid = '';
const taken = new Set();
function setSid(v) {
  sid = v;
  try { if (v) sessionStorage.setItem(SID_KEY, v); else sessionStorage.removeItem(SID_KEY); } catch (_) {}
  if (chan && v) chan.postMessage({ has: v, born });
}
if (chan) chan.onmessage = ({ data: m }) => {
  if (!m) return;
  if (m.ask && sid) chan.postMessage({ has: sid, born });
  if (!m.has) return;
  taken.add(m.has);
  if (m.has !== sid || m.born === born) return;
  if (m.born < born) { setSid(''); queue.length = 0; cur = null; load(); } // a régebbi lapé marad
  else chan.postMessage({ has: sid, born });
};
/** Induláskor: a lap korábbi azonosítója (újratöltés), ha egy másik lap nem használja épp. */
async function pickSid() {
  let own = '';
  try { own = sessionStorage.getItem(SID_KEY) || ''; } catch (_) {}
  if (own && chan) { chan.postMessage({ ask: 1 }); await new Promise((r) => setTimeout(r, 300)); }
  setSid(own && !taken.has(own) ? own : '');
}
const unpaired = () => MODE === 'belep' && D && D.pair && !D.pair.by;

let D = null, gone = null, offline = false, first = true;
const seen = new Set();
const queue = [];
/** Új érkező: ha a társasága épp a képernyőn van, oda kerül; ha a sorban vár, ahhoz csatlakozik. */
function addArrival(a) {
  if (cur && !a.test && cur.r === a.r) {
    cur.items.push(a); cur.added = a;
    // hogy a később érkezőt is el lehessen olvasni, kicsit tovább marad kint
    curUntil = Math.max(curUntil, Date.now() + SHOW_ADD);
    curAt = Math.max(curAt, Date.now() + SHOW_ADD - busyMs()); // ha mások is várnak, akkor is kapjon ennyi időt
    return;
  }
  const q = !a.test && queue.find((g) => g.r === a.r);
  if (q) { q.items.push(a); return; }
  queue.push({ key: a.id + ':' + a.t, r: a.r, test: !!a.test, items: [a], added: null });
}
let cur = null, curAt = 0, curUntil = 0, msgI = 0, msgAt = Date.now();

// --- a terem rajza (ugyanaz az adat, mint az ülésrendnél; 1600 × 1000 egység, az asztalok százalékban)
const RW = 1600, RH = 1000;
const DEF_ROOM = [
  { t: 'rect', x: 528, y: 30, w: 544, h: 80, rot: 0, stroke: 'ink', fill: 'ink', lw: 2, label: 'Színpad', size: 22 },
  { t: 'rect', x: 576, y: 400, w: 448, h: 280, rot: 0, stroke: 'gray', fill: 'bg', lw: 2, dash: true, label: 'Táncparkett', size: 22 },
  { t: 'line', x1: 725, y1: 995, x2: 875, y2: 995, stroke: 'ink', lw: 10, a: 0 },
  { t: 'text', x: 800, y: 962, rot: 0, label: 'Bejárat', size: 22, stroke: 'gray' },
];
const pc = (c) => `var(--pc-${c})`;
const pf = (c) => (c === 'none' ? 'none' : `var(--pf-${c})`);
function arrowHead(x1, y1, x2, y2, lw, col) {
  const a = Math.atan2(y2 - y1, x2 - x1), L = 14 + lw * 3, W = 0.45;
  const p = (k) => `${x2 - L * Math.cos(a + k)},${y2 - L * Math.sin(a + k)}`;
  return `<polygon points="${x2},${y2} ${p(W)} ${p(-W)}" style="fill:${pc(col)}"/>`;
}
function itemSvg(it) {
  const da = it.dash ? ` stroke-dasharray="${it.lw * 4} ${it.lw * 3}"` : '';
  const st = `stroke:${pc(it.stroke)};stroke-width:${it.lw}`;
  if (it.t === 'rect' || it.t === 'ellipse') {
    const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
    const shape = it.t === 'rect' ? `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}"` : `<ellipse cx="${cx}" cy="${cy}" rx="${it.w / 2}" ry="${it.h / 2}"`;
    const lab = it.label ? `<text x="${cx}" y="${cy}" class="rl" style="font-size:${it.size}px;fill:${it.fill === 'ink' ? 'var(--bg)' : 'var(--ink)'}">${h(it.label)}</text>` : '';
    return `<g transform="rotate(${it.rot || 0} ${cx} ${cy})">${shape} style="fill:${pf(it.fill)};${st}"${da}/>${lab}</g>`;
  }
  if (it.t === 'line') return `<g><line x1="${it.x1}" y1="${it.y1}" x2="${it.x2}" y2="${it.y2}" style="${st};stroke-linecap:${it.a ? 'butt' : 'round'}"${da}/>${it.a ? arrowHead(it.x1, it.y1, it.x2, it.y2, it.lw, it.stroke) : ''}${it.a === 2 ? arrowHead(it.x2, it.y2, it.x1, it.y1, it.lw, it.stroke) : ''}</g>`;
  if (it.t === 'pen') return `<path d="M${it.pts.map((p) => `${p[0]} ${p[1]}`).join(' L')}" style="${st};fill:none;stroke-linecap:round;stroke-linejoin:round"${da}/>`;
  return `<g transform="rotate(${it.rot || 0} ${it.x} ${it.y})"><text x="${it.x}" y="${it.y}" class="rl" style="font-size:${it.size}px;fill:${pc(it.stroke)};font-weight:${it.bold ? 700 : 500}">${h(it.label)}</text></g>`;
}
/** A székek elrendezése ugyanaz, mint az ülésrendnél (public/app.js tbV): kerek asztalnál körben az 1. székkel
    felül, szögletesnél fent balról jobbra, lent jobbról balra. A méretek a felület pixelében, K-val szorozva. */
const K = 2.05;
function seatGeo(n) { const sz = n <= 12 ? 22 : n <= 20 ? 18 : 14, gap = sz + 6; return { sz, gap, rad: Math.max(64, (n * gap) / (2 * Math.PI)) }; }
function seatXY(t, i) {
  const n = +t.seats, { gap, rad } = seatGeo(n);
  if (t.shape === 'round') { const a = -Math.PI / 2 + i / n * 2 * Math.PI; return [rad * Math.cos(a) * K, rad * Math.sin(a) * K]; }
  const half = Math.ceil(n / 2), top = i < half, k = top ? i : n - 1 - i, m = top ? half : n - half;
  return [(k - (m - 1) / 2) * gap * K, (top ? -43 : 43) * K];
}
/** Asztal a rajzon; a felületen 780 px széles terem méreteiből átszámolva. A kiemelt asztalnál a székek is
    látszanak, az érkezők széke (mine) kitöltve, a sorszámával. */
function tableSvg(t, me, mine = []) {
  const x = t.x / 100 * RW, y = t.y / 100 * RH, n = +t.seats, half = Math.ceil(n / 2), { sz, gap } = seatGeo(n);
  const shape = t.shape === 'round'
    ? `<circle cx="${x}" cy="${y}" r="82"/>${me ? `<circle class="ring" cx="${x}" cy="${y}" r="82"/>` : ''}`
    : (() => { const w = Math.max(170, half * gap + 36) * K - 74, hh = 98; return `<rect x="${x - w / 2}" y="${y - hh / 2}" width="${w}" height="${hh}"/>${me ? `<rect class="ring" x="${x - w / 2}" y="${y - hh / 2}" width="${w}" height="${hh}"/>` : ''}`; })();
  let seats = '';
  if (me && mine.length) {
    for (let i = 0; i < n; i++) {
      const [dx, dy] = seatXY(t, i), on = mine.includes(i + 1), r = (sz / 2) * K * (on ? 1.5 : 0.8);
      seats += `<g class="seat ${on ? 'on' : ''}"><circle cx="${x + dx}" cy="${y + dy}" r="${r}"/>${on ? `<text x="${x + dx}" y="${y + dy}">${i + 1}</text>` : ''}</g>`;
    }
  }
  return `<g class="tb ${me ? 'me' : ''}">${shape}<text x="${x}" y="${y}">${h(t.name)}</text>${seats}</g>`;
}
function mapSvg(d, tbs, seatsOf = () => []) {
  const items = d.room || DEF_ROOM;
  // a kiemelt asztal kerül legfelülre, hogy a többi ne takarja
  const tables = d.tables.slice().sort((a, b) => tbs.includes(a.id) - tbs.includes(b.id));
  return `<div class="map"><svg viewBox="0 0 ${RW} ${RH}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${items.map(itemSvg).join('')}${tables.map((t) => tableSvg(t, tbs.includes(t.id), seatsOf(t.id))).join('')}</svg></div>`;
}

// --- nézetek
// A színpad három rétegből áll: a nyugalmi kép (L0) és két vendégréteg (LA, LB). Új érkezőnél a soron
// következő vendégréteg kapja a nevet, és áttűnéssel cserélődik: a régi szöveg elmosódva eltűnik,
// a helyén megjelenik az új. Így vendégről vendégre is folyamatos az átmenet.
const when = (d) => `${dd(d.date)}${d.time ? ', ' + h(d.time) : ''} · ${h(d.venue)}`;
function idleHtml() {
  const d = D;
  // a képek nézet üresen: amíg nincs engedélyezett kép
  if (MODE === 'kep') return `<div class="sc-idle sc-empty"><span class="kick">${h(d.name)}</span><h1>Hamarosan jönnek a képek</h1><p>Készíts egy szelfit, és engedd, hogy itt is megjelenjen.</p></div>`;
  if (unpaired()) {
    const c = String(d.pair.code || '');
    return `<div class="sc-idle sc-pair" data-k="${h(c)}"><span class="kick">Kivetítő párosítása</span><div class="pcode" aria-label="Párosító kód: ${h(c.split('').join(' '))}">${c.split('').map((x) => `<i>${h(x)}</i>`).join('')}</div><p>A beléptető telefonján: Beléptetés, Kivetítő párosítása, és írd be ezt a kódot.<br>Ezután itt csak az ő beléptetései jelennek meg.</p></div>`;
  }
  if (MODE === 'belep') return `<div class="sc-idle"><span class="kick">Üdvözlünk</span><h1>${h(d.name)}</h1><p>A belépéshez mutasd fel a QR-kódodat.</p></div>`;
  if (MODE === 'udv') {
    const msgs = d.msgs.length ? d.msgs : [when(d)];
    return `<div class="sc-idle"><span class="kick">Üdvözlünk</span><h1>${h(d.name)}</h1><div class="rot"><span>${d.msgs.length ? h(msgs[msgI % msgs.length]) : msgs[0]}</span></div></div>`;
  }
  const p = d.poll;
  if (!p) return `<div class="sc-idle"><span class="kick">Szavazás</span><h1>Hamarosan</h1><p>Amint kimegy a szavazás, itt látszik az állása.</p></div>`;
  return `<div class="sc-poll" data-k="${h(pollKey(p))}"><span class="kick">${p.status === 'closed' ? 'Végeredmény' : 'Szavazás, élőben'}</span><h1>${h(p.q)}</h1><div class="bars">${p.opts.map((o) => `<div class="bar" data-o="${h(o.id)}"><span class="l">${h(o.label)}</span><span class="tr"><i></i></span><span class="v"></span></div>`).join('')}</div></div>`;
}
/** Egy üdvözlés: egy társaság (foglalás) éppen belépett tagjai. A később érkező társ az épp kint lévő
    üdvözléshez adódik hozzá (a „+ N fő” nő), nem kap külön képet. */
const queuedPeople = () => queue.reduce((n, g) => n + g.items.length, 0);
function guestHtml(g) {
  const its = g.items, many = its.length > 1;
  const tbs = [...new Set(its.map((a) => a.tb).filter(Boolean))];
  const tnames = tbs.map((id) => (D.tables.find((x) => x.id === id) || {}).name).filter(Boolean);
  // egy név (a foglalóé, ha ő is belépett, különben az elsőként érkezőé), a többiek csak létszámmal: „Nagy Lili + 3 fő”
  const lead = its.find((a) => a.b) || its[0], rest = its.length - 1;
  const nm = `<span>${lead.n ? h(lead.n) : many ? 'Üdvözlünk!' : 'Kedves vendégünk!'}</span>`;
  const more = rest ? `<span class="more ${g.added ? 'add' : ''}">${lead.n ? `+ ${rest} fő` : `${its.length} fő`}</span>` : '';
  // asztalonként az érkezők székei: „5. szék”, „4., 5. és 6. szék”
  const seatsOf = (tid) => [...new Set(its.filter((a) => a.tb === tid && a.sn).map((a) => a.sn))].sort((a, b) => a - b);
  const seatTxt = (l) => (l.length ? (l.length > 1 ? l.slice(0, -1).join('., ') + '. és ' + l[l.length - 1] : l[0]) + '. szék' : '');
  const hasSeat = tbs.some((id) => seatsOf(id).length);
  const lab = hasSeat ? (many ? 'A helyetek' : 'A helyed') : tnames.length > 1 ? 'Az asztalaitok' : many ? 'Az asztalotok' : 'Az asztalod';
  const place = tbs.map((id) => { const t = D.tables.find((x) => x.id === id); if (!t) return ''; const st = seatTxt(seatsOf(id)); return `<b>${h(t.name)}</b>${st ? `<em>${h(st)}</em>` : ''}`; }).filter(Boolean);
  const tbl = tnames.length ? `<div class="tbl"><span>${lab}</span>${place.join('')}</div>`
    : (MODE === 'belep' ? `<div class="tbl none"><span>${lab}</span><b>A helyeteket a szervezők mutatják meg.</b></div>` : '');
  const q = queuedPeople();
  const text = `<div class="gtxt"><span class="kick">${g.test ? 'Próba' : 'Üdvözlünk'}</span><h1 class="gname">${nm}${more}</h1>${tbl}${q ? `<p class="sc-queue">Utána még ${q} vendég érkezett.</p>` : ''}</div>`;
  return MODE === 'belep' && tbs.length ? `<div class="sc-hi">${text}${mapSvg(D, tbs, seatsOf)}</div>` : `<div class="sc-hi solo">${text}</div>`;
}
const pollKey = (p) => JSON.stringify([p.q, p.status, p.opts.map((o) => o.id)]);
/** A szavazás oszlopait helyben frissítjük, hogy a változás animálva látszódjon. */
function fillBars() {
  const p = D && D.poll; if (!p) return;
  const mx = Math.max(1, ...p.opts.map((o) => o.votes)), top = Math.max(...p.opts.map((o) => o.votes));
  for (const o of p.opts) {
    const el = document.querySelector(`.bar[data-o="${CSS.escape(o.id)}"]`); if (!el) continue;
    el.querySelector('i').style.width = (o.votes / mx * 100) + '%';
    el.querySelector('.v').innerHTML = `${o.votes}<small>${p.votes ? Math.round(o.votes / p.votes * 100) : 0}%</small>`;
    el.classList.toggle('win', p.status === 'closed' && top > 0 && o.votes === top);
  }
}
function footHtml() {
  const d = D;
  if (MODE === 'belep') return `<span>${when(d)}${d.pair && d.pair.by ? ` · Beléptető: ${h(d.pair.by)}` : ''}</span><span>Bent: <b>${d.inn}</b> / ${d.total} vendég</span>`;
  if (MODE === 'szav') return `<span>${d.poll ? (d.poll.status === 'open' ? 'A szavazás nyitva van' : 'A szavazás lezárult') : ''}</span><span>${d.poll ? `<b>${d.poll.votes}</b> szavazat${d.poll.status === 'open' ? ' · szavazni a levélben kapott gombbal lehet' : ''}` : ''}</span>`;
  return `<span>${when(d)}</span><span></span>`;
}

// --- háttér: elmosott, lassan vándorló színfoltok, előttük a világosabb szín folyik ide-oda
const THEMES = ['ejfel', 'naplemente', 'smaragd', 'pezsgo', 'jeg', 'rozsa', 'bordo'];
const BG = `<div class="bg" aria-hidden="true"><i class="b b1"></i><i class="b b2"></i><i class="b b3"></i><i class="b b4"></i></div>
<div class="flows" aria-hidden="true"><i class="flow f1"></i><i class="flow f2"></i><i class="flow f3"></i></div>`;
// a folyó foltok: időnként új, véletlen helyet, méretet és formát kapnak, és lassan átfolynak oda
const rnd = (a, b) => a + Math.random() * (b - a);
const blobRadius = () => { const v = () => Math.round(rnd(28, 72)); const a = v(), b = v(), c = v(), d = v(); return `${a}% ${100 - a}% ${b}% ${100 - b}% / ${c}% ${d}% ${100 - d}% ${100 - c}%`; };
function flowOne(el, first) {
  const dur = first ? 0 : rnd(11, 18);
  el.style.transitionDuration = `${dur}s, ${dur}s, .9s, 1.2s`; // forma és hely lassan, a halványítás gyorsan
  el.style.transform = `translate(${rnd(-15, 85).toFixed(1)}vw, ${rnd(-15, 75).toFixed(1)}vh) rotate(${rnd(0, 360).toFixed(0)}deg) scale(${rnd(.8, 1.7).toFixed(2)}, ${rnd(.7, 1.5).toFixed(2)})`;
  el.style.borderRadius = blobRadius();
  setTimeout(() => flowOne(el), (first ? 60 : dur * 1000 * rnd(.55, .85)));
}
function startFlows() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.flow:not([data-on])').forEach((el) => { el.dataset.on = '1'; flowOne(el, true); });
}
const qt = new URLSearchParams(location.search).get('t');
// saját színkombó: a színek CSS-változóként a body-ra kerülnek; a szöveg színe az alapszín világosságából
const lum = (hex) => { const n = parseInt(String(hex).slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
function themeVars(t) {
  const light = lum(t.bg) > 0.35;
  // világos alapon a túl világos folyó szín nem olvasható kiemelésnek: ott az első folt a kiemelés
  return { '--bg': t.bg, '--b1': t.b1, '--b2': t.b2, '--b3': t.b3, '--b4': t.b1, '--fl': t.fl, '--sh': light && lum(t.fl) > 0.5 ? t.b1 : t.fl, '--ink': light ? '#1a1a1a' : '#ffffff', '--dark': light ? '0' : '1' };
}
function applyTheme() {
  // a ?t= paraméterrel tévénként más színkombó is kérhető
  const own = (D && D.themes) || [], ok = (x) => THEMES.includes(x) || own.some((c) => c.id === x);
  const t = ok(qt) ? qt : ok(D && D.theme) ? D.theme : 'ejfel';
  const c = own.find((x) => x.id === t), key = c ? JSON.stringify(c) : t, b = document.body;
  if (b.dataset.tk === key) return;
  b.dataset.tk = key;
  for (const k of ['--bg', '--b1', '--b2', '--b3', '--b4', '--fl', '--sh', '--ink', '--dark']) b.style.removeProperty(k);
  if (c) { b.dataset.theme = 'sajat'; for (const [k, v] of Object.entries(themeVars(c))) b.style.setProperty(k, v); }
  else b.dataset.theme = t;
}

let built = false, slot = 'B', shownKey = null;
const last = {};
function put(sel, html) { const el = $(sel); if (el && last[sel] !== html) { el.innerHTML = html; last[sel] = html; return true; } return false; }
function clock() { const el = $('#clock'); if (el) el.textContent = new Date().toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' }); }
let shownN = 0;
// --- szelfik az üdvözlő tévén: a köszöntő és a képek váltják egymást; a még nem látott kép megy elsőnek.
// Külön rétegen, hogy az üzenetek váltása ne töltse újra a képet. Érkező vendég mindig megelőzi.
const PHOTO_MS = 8000;
const photoUrl = (id) => `/api/screen/${encodeURIComponent(token)}/selfie/${encodeURIComponent(id)}`;
const shownPhotos = new Set();
let photo = null, photoAt = Date.now(), photoI = 0, photoBusy = false;
function nextPhoto() {
  const list = D.selfies;
  return list.find((id) => !shownPhotos.has(id)) || list[photoI++ % list.length];
}
function photoTick(now) {
  const only = MODE === 'kep'; // csak képek: köztük nincs köszöntő, a következő rögtön áttűnik a helyére
  if ((MODE !== 'udv' && !only) || !D || !built || photoBusy) return false;
  const list = D.selfies || [];
  // törölt vagy visszavont kép azonnal lekerül
  if (photo && (cur || !list.includes(photo))) { photo = null; photoAt = only ? 0 : now; $('#ph').replaceChildren(); return true; }
  if (cur) { photoAt = now; return false; }
  if (photo) {
    if (now - photoAt < PHOTO_MS) return false;
    if (!only) { photo = null; photoAt = now; return true; }
  } else if (!only && now - photoAt < MSG_MS) return false;
  if (!list.length) return false;
  const id = nextPhoto(), img = new Image();
  if (id === photo) { photoAt = now; return false; } // egyetlen kép van: marad
  photoBusy = true; img.alt = 'Vendégünk szelfije'; img.src = photoUrl(id);
  img.decode().then(() => {
    photoBusy = false;
    if (cur || !built || !(D && D.selfies.includes(id))) return;
    photo = id; photoAt = Date.now(); shownPhotos.add(id);
    // a régi kép az új áttűnéséig alatta marad
    const box = $('#ph'), old = [...box.children];
    box.append(img);
    setTimeout(() => old.forEach((x) => x.remove()), 1000);
    draw();
  }, () => { photoBusy = false; shownPhotos.add(id); photoAt = Date.now(); });
  return false;
}
function stage() {
  const key = cur ? cur.key : null;
  $('#ph').classList.toggle('on', !key && !!photo);
  $('#L0').classList.toggle('on', !key && !photo);
  document.body.classList.toggle('guest', !!key || !!photo);
  if (key && key === shownKey && cur.items.length !== shownN) {
    // ugyanaz a társaság, újabb tag lépett be: a létszám nő a mostani képen, áttűnés nélkül
    shownN = cur.items.length; $('#L' + slot).innerHTML = guestHtml(cur); return;
  }
  if (key === shownKey) return;
  shownN = cur ? cur.items.length : 0;
  shownKey = key;
  if (key) { slot = slot === 'A' ? 'B' : 'A'; const el = $('#L' + slot); el.innerHTML = guestHtml(cur); void el.offsetWidth; }
  // a vendég nevénél (és a képnél) az alakzatok halványulnak, hogy ne takarjanak
  $('#LA').classList.toggle('on', !!key && slot === 'A');
  $('#LB').classList.toggle('on', !!key && slot === 'B');
}
function draw() {
  const root = $('#s');
  if (D) applyTheme();
  if (gone) { built = false; root.innerHTML = `${BG}<div class="sc-msg"><div><b>Ez a kivetítő link nem működik</b>${h(gone)}<br>Kérd el a szervezőktől az új linket (Kivetítő lap).</div></div>`; startFlows(); return; }
  if (!D) { if (offline) root.innerHTML = `${BG}<div class="sc-msg"><div><b>Nincs kapcsolat a szerverrel</b>Újrapróbálom…</div></div>`; startFlows(); return; }
  if (!built) {
    root.innerHTML = `${BG}<div class="sc"><div class="sc-top"><span class="ev" id="ev"></span><span class="clock" id="clock"></span></div>
<div class="stage"><div class="layer on" id="L0"></div><div class="layer sc-photo" id="ph"></div><div class="layer" id="LA"></div><div class="layer" id="LB"></div></div>
<div class="sc-foot" id="foot"></div></div><div id="off"></div>`;
    built = true; shownKey = null; photo = null; photoAt = Date.now(); for (const k of Object.keys(last)) delete last[k];
    startFlows();
  }
  // az esemény neve fent kicsiben, ha a nagy cím épp mást mutat
  put('#ev', MODE === 'szav' || cur || photo || unpaired() ? h(D.name) : '');
  if (put('#L0', idleHtml()) || MODE === 'szav') fillBars();
  stage();
  put('#foot', footHtml());
  put('#off', offline ? '<span class="off">Nincs kapcsolat, újrapróbálom</span>' : '');
  clock();
}

// --- adatok
async function load() {
  try {
    const asked = sid, q = MODE === 'belep' ? `?m=belep&sid=${encodeURIComponent(sid)}` : `?m=${MODE}`;
    const r = await fetch('/api/screen/' + encodeURIComponent(token) + q, { cache: 'no-store' });
    const d = await r.json().catch(() => null);
    if (r.status === 404) { gone = (d && d.error) || 'A link megszűnt.'; D = null; draw(); return; }
    if (!r.ok || !d) throw new Error('hiba');
    gone = null; offline = false;
    if (asked !== sid) return; // közben eldobtuk az azonosítót (másik lap használja): ez a válasz már nem a miénk
    if (d.pair && d.pair.sid !== sid) setSid(d.pair.sid);
    // leválasztották: ami épp kint volt vagy várt, már nem ennek a kivetítőnek szól
    if (d.pair && !d.pair.by) { queue.length = 0; cur = null; }
    for (const a of d.arrivals) {
      const k = a.id + ':' + a.t;
      if (seen.has(k)) continue;
      seen.add(k);
      // a kivetítő megnyitásakor (vagy újratöltésekor) a már korábban érkezetteket nem játsszuk le újra
      if (first && d.now - a.t > 3000) continue;
      if (MODE === 'szav' || MODE === 'kep') continue; // a szavazásnál és a képeknél nincs üdvözlés
      addArrival(a);
    }
    if (seen.size > 2000) { const keep = [...seen].slice(-500); seen.clear(); keep.forEach((k) => seen.add(k)); }
    first = false;
    D = d;
  } catch (_) { offline = true; }
  draw();
}
function tick() {
  const now = Date.now();
  let changed = false;
  // ha közben újabb vendég érkezett, a mostani rövidebb ideig marad kint
  if (cur && queue.length) curUntil = Math.min(curUntil, curAt + busyMs());
  if (cur && now >= curUntil) { cur = null; changed = true; }
  if (!cur && queue.length && D) { cur = queue.shift(); curAt = now; curUntil = now + (queue.length ? busyMs() : showMs()); changed = true; }
  if (MODE === 'udv' && D && D.msgs.length > 1 && now - msgAt >= MSG_MS) { msgI++; msgAt = now; changed = true; }
  if (photoTick(now)) changed = true;
  if (changed) draw(); else clock();
}

// --- tévén: teljes képernyő koppintásra, a kurzor eltűnik, a kijelző ne aludjon el
document.addEventListener('click', () => { if (!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); });
let idleT = null;
document.addEventListener('mousemove', () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 3000); });
async function wake() { try { if (navigator.wakeLock && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (_) {} }
document.addEventListener('visibilitychange', wake);
wake();

document.title = { belep: 'Kivetítő: beléptetés', udv: 'Üdvözlő tévé', szav: 'Kivetítő: szavazás', kep: 'Kivetítő: képek' }[MODE];
document.body.classList.toggle('photos', MODE === 'kep');
(MODE === 'belep' ? pickSid() : Promise.resolve()).then(() => {
  load();
  setInterval(load, POLL_MS);
  setInterval(tick, 250);
});
}
