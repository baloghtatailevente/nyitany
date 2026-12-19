'use strict';
/* Szelfi-automata: bejelentkezés nélkül, a titkos linkkel nyílik meg (/foto/<kód>) a fotós gépen.
   Itt nincs beállítás: pár másodpercenként jelentkezik a szervernél (ping), és onnan kapja meg, amit az
   adminban beállítottak. A változás csak a kezdőképernyőn lép életbe, fotózás közben nem.
   A kész kép előbb ezen a gépen tárolódik (IndexedDB), és onnan megy fel a fájltárba: ha nincs hálózat,
   a fotózás megy tovább, a képek pedig a kapcsolat visszatértekor maguktól felkerülnek. */
{
const B = window.NYBOOTH;
const $ = (s) => document.querySelector(s);
const video = $('#video');
const token = decodeURIComponent(location.pathname.split('/')[2] || '');
const API = '/api/booth/' + encodeURIComponent(token);
const PING_MS = 5000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const show = (el) => el.classList.remove('hidden');
const hide = (el) => el.classList.add('hidden');
const rnd = (p) => { const b = new Uint8Array(12); crypto.getRandomValues(b); return p + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(''); };
let toastT;
function toast(msg, ms = 2500) {
  const t = $('#toast'); t.textContent = msg; t.style.opacity = 1;
  clearTimeout(toastT); toastT = setTimeout(() => (t.style.opacity = 0), ms);
}
/** Ennek a gépnek az azonosítója: az adminban ehhez tartozik a kiválasztott kamera. */
const DEV = (() => {
  let v = '';
  try { v = localStorage.getItem('ny-booth-dev') || ''; } catch (_) {}
  if (!/^b[0-9a-f]{24}$/.test(v)) { v = rnd('b'); try { localStorage.setItem('ny-booth-dev', v); } catch (_) {} }
  return v;
})();

// ------------------------------------------------------------------ állapot a szerverről
let D = null;              // a legutóbb életbe léptetett válasz
let next = null;           // a frissebb válasz, ami a kezdőképernyőre vár
let designs = null;
const ASSETS = {};
let assetsOk = true, printSeen = null, gone = false;
// state: idle (kezdőképernyő), choose (típusválasztás), shooting, review, staff (személyzet, kóddal)
let state = 'idle', lastLayout = null, chooseT = null, lastUrl = null, reviewTimer = null, sessionId = 0, curOp = null;
const cfg = () => D.cfg;

async function call(path, opts = {}, timeout = 10000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(API + path, { method: 'POST', credentials: 'omit', cache: 'no-store', ...opts, headers: { 'X-Nyitany': '1', ...(opts.headers || {}) }, signal: ctl.signal });
    const d = await r.json().catch(() => null);
    if (!r.ok) { const e = new Error((d && d.error) || `Hiba történt (${r.status})`); e.status = r.status; throw e; }
    if (!d) throw new Error('Hibás válasz.');
    return d;
  } finally { clearTimeout(t); }
}
let pinging = false;
async function ping() {
  if (pinging) return;
  pinging = true;
  try {
    const d = await call('/ping', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dev: DEV, cams: camLabels, cam: camNow, pending: pendingCount(), note: [note, qNote].filter(Boolean).join(' ') }) });
    next = d;
    if (gone) { gone = false; hide($('#error')); }
    await applyNext();
    flush();
  } catch (e) {
    if (e.status === 404) {
      gone = true;
      if (state === 'choose') leaveChoose();
      if (state === 'staff') leaveStaff();
      if (state === 'idle') { stopCamera(); error('Az automata nem érhető el', e.message); }
    } else if (!D) error('Nincs kapcsolat a szerverrel', 'Ellenőrizd a hálózatot. Az oldal magától újrapróbálja.');
  } finally { pinging = false; }
}
/** Az új beállítások életbe léptetése; csak a kezdőképernyőn, hogy fotózás közben semmi ne változzon. */
async function applyNext() {
  if (!next || state !== 'idle') return;
  const n = next, old = D;
  next = null;
  const first = !old;
  const newDesigns = first || old.ev !== n.ev || old.name !== n.name || JSON.stringify(old.cfg.custom) !== JSON.stringify(n.cfg.custom) || JSON.stringify(old.designs) !== JSON.stringify(n.designs);
  if (newDesigns || !assetsOk) {
    B.setCustom(n.cfg.custom, true);
    const ds = newDesigns ? B.fullDesigns(n.designs, n.name) : designs;
    const ok = await B.loadAssets(ds, (id) => `${API}/assets/${encodeURIComponent(id)}`, ASSETS);
    if (state !== 'idle') { next = next || n; return; } // közben elindult egy fotózás: majd utána
    designs = ds; assetsOk = ok;
  }
  D = n;
  applyCfg();
  // nem várunk rá: az engedélykérés alatt is jelentkezzen a gép
  if (first || old.cam !== n.cam || old.cfg.res !== n.cfg.res || (!stream && !opening)) startCamera();
  // próbanyomtatás az adminból; a megnyitás előtti kérést nem ismételjük meg
  if (printSeen === null) printSeen = n.print || 0;
  else if (n.print && n.print > printSeen) { printSeen = n.print; testPrint(); }
}
function applyCfg() {
  const c = cfg();
  document.title = 'Szelfi-automata: ' + D.name;
  video.classList.toggle('mirror', !!c.mirrorPreview);
  document.body.classList.toggle('nocursor', !!c.hideCursor);
  $('#idleTitle').textContent = c.title;
  $('#idleSub').textContent = c.subtitle;
  $('#printBtn').classList.toggle('hidden', !c.printEnabled);
  setPage(c.layout);
}
const setPage = (l) => { $('#pageStyle').textContent = `@page { size:${B.PAGE[l]}; margin:0; }`; };

// ------------------------------------------------------------------ kamera
let opening = 0, qNote = ''; // opening: épp kamerát nyitunk (pl. az engedélykérés kint van)
let stream = null, camLabels = [], camNow = '', note = '', camSeq = 0;
function error(title, text) {
  $('#errorTitle').textContent = title; $('#errorText').textContent = text;
  hide($('#idle')); show($('#error'));
}
function stopCamera() { camSeq++; if (stream) stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); stream = null; camNow = ''; }
async function listCams() {
  let devs = [];
  try { devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.label); } catch (_) {}
  if (devs.length) camLabels = [...new Set(devs.map((d) => d.label))];
  return devs;
}
async function startCamera() {
  stopCamera();
  if (!D) return;
  const seq = camSeq;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    note = window.isSecureContext ? 'A böngésző nem támogatja a kamerát.' : 'A kamera csak https:// címen vagy localhoston működik.';
    error('📷 A kamera itt nem használható', window.isSecureContext ? 'Ez a böngésző nem támogatja a kamerát. Használj friss Google Chrome-ot vagy Microsoft Edge-et.' : 'A böngésző csak biztonságos (https://) címen, vagy azon a gépen engedi a kamerát, amelyiken a Nyitány fut (http://localhost). Nyisd meg ezt az oldalt így.');
    return;
  }
  const [w, hgt] = cfg().res.split('x').map(Number);
  const base = { width: { ideal: w }, height: { ideal: hgt } };
  const open = (id) => navigator.mediaDevices.getUserMedia({ video: id ? { ...base, deviceId: { exact: id } } : base, audio: false });
  let s = null;
  opening++;
  try {
    // a kamerák nevét a böngésző csak az engedély után adja ki, ezért előbb bármelyiket megnyitjuk
    let devs = await listCams();
    const pick = () => (D.cam ? devs.find((d) => d.label === D.cam) : devs.find((d) => /camo|ivcam|iphone|epoccam|continuity/i.test(d.label)));
    let want = pick();
    s = await open(want && want.deviceId).catch((e) => { if (!want) throw e; return open(); });
    devs = await listCams();
    const now = s.getVideoTracks()[0].getSettings().deviceId, better = pick();
    if (better && better.deviceId !== now && (!want || want.deviceId !== better.deviceId)) {
      s.getTracks().forEach((t) => t.stop());
      s = await open(better.deviceId).catch(() => open());
    }
    if (seq !== camSeq) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
    const tr = s.getVideoTracks()[0];
    camNow = tr.label || '';
    note = D.cam && camNow !== D.cam ? `A kiválasztott kamera (${D.cam}) nem elérhető, másikat használok.` : '';
    // kihúzott kamera: újrapróbáljuk, amíg vissza nem jön
    tr.onended = () => { if (stream === s) { if (state === 'shooting') cancelSession(); startCamera(); } };
    video.srcObject = s;
    await video.play().catch(() => {});
    hide($('#error'));
    if (state === 'idle') show($('#idle'));
  } catch (e) {
    if (s) s.getTracks().forEach((t) => t.stop());
    if (seq !== camSeq) return;
    note = 'Nem érhető el a kamera (' + (e && e.name ? e.name : e) + ').';
    error('📷 Nem érem el a kamerát', 'Ellenőrizd, hogy a kamera csatlakoztatva van, más program nem használja, és a böngésző kapott hozzá engedélyt. Telefon kamerájánál a webkamera-alkalmazás (pl. Camo vagy iVCam) is fusson a telefonon és a gépen is. (Hiba: ' + (e && e.name ? e.name : e) + ')');
  } finally { opening--; }
}
function grab() {
  const vw = video.videoWidth, vh = video.videoHeight;
  const c = document.createElement('canvas'); c.width = vw; c.height = vh;
  const ctx = c.getContext('2d');
  if (cfg().mirrorPhoto) { ctx.translate(vw, 0); ctx.scale(-1, 1); }
  ctx.drawImage(video, 0, 0, vw, vh);
  return c;
}

// ------------------------------------------------------------------ feltöltési sor
// Q: a várakozó képek adatai; maga a kép az IndexedDB-ben van (ha az nem elérhető, a memóriában).
const Q = new Map();
const pendingCount = () => (D ? [...Q.values()].filter((i) => i.ev === D.ev).length : 0);
let idb = null;
const idbReady = new Promise((res) => {
  try {
    const r = indexedDB.open('nyitany-foto', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'op' });
    r.onsuccess = () => { idb = r.result; res(); };
    r.onerror = () => res(); r.onblocked = () => res();
  } catch (_) { res(); }
});
const tx = (mode, fn) => new Promise((res, rej) => {
  if (!idb) return rej(new Error('idb'));
  const t = idb.transaction('q', mode), rq = fn(t.objectStore('q'));
  t.oncomplete = () => res(rq.result); t.onerror = t.onabort = () => rej(t.error || new Error('idb'));
});
async function enqueue(it, blob) {
  const full = { ...it, ev: D.ev, t: Date.now(), blob };
  await idbReady;
  try { await tx('readwrite', (s) => s.put(full)); Q.set(it.op, { ...full, blob: null }); } catch (_) { Q.set(it.op, full); }
}
async function loadQueue() {
  await idbReady;
  try { for (const it of await tx('readonly', (s) => s.getAll())) Q.set(it.op, { ...it, blob: null }); } catch (_) {}
}
let flushing = false, flushAgain = false;
const skip = new Set(); // amit a szerver visszautasított: újratöltésig nem próbáljuk újra, de nem is dobjuk el
async function flush() {
  if (!D) return;
  if (flushing) { flushAgain = true; return; }
  flushing = true;
  try {
    for (;;) {
      // a képernyőn lévő kép az első, hogy a QR-kódja minél előbb meglegyen; utána a legrégebbi
      const wait = [...Q.values()].filter((i) => i.ev === D.ev && !skip.has(i.op)).sort((a, b) => (b.op === curOp) - (a.op === curOp) || a.t - b.t);
      const it = wait[0];
      if (!it) break;
      let blob = it.blob;
      if (!blob) { const rec = await tx('readonly', (s) => s.get(it.op)).catch(() => null); blob = rec && rec.blob; }
      if (!blob) { skip.add(it.op); continue; }
      try {
        const r = await call(`/photos?op=${it.op}&name=${encodeURIComponent(it.name)}${it.share ? '&share=1' : ''}`, { headers: { 'Content-Type': 'image/jpeg' }, body: blob }, 45000);
        Q.delete(it.op); qNote = '';
        await tx('readwrite', (s) => s.delete(it.op)).catch(() => {});
        if (it.op === curOp && r.qr && !dropped.has(it.op)) showQr(r.qr);
      } catch (e) {
        if (!Q.has(it.op)) continue; // feltöltés közben törölték
        if (it.op === curOp) qrFailed();
        if (e.status === 400 || e.status === 413) { skip.add(it.op); continue; }
        if (e.status === 507) qNote = 'Betelt az esemény fájltára: a képek ezen a gépen várnak.';
        break; // hálózati vagy szerverhiba: a következő jelentkezéskor újra
      }
    }
    await runActs();
  } finally {
    flushing = false;
    if (flushAgain) { flushAgain = false; flush(); }
  }
}

// ------------------------------------------------------------------ teendők a kész képpel
// Törlés, kivetítő, e-mail: ha nincs hálózat, vagy a kép még nem ért fel, itt várnak (újratöltés után is).
const ACT_KEY = 'ny-booth-acts', ACT_MAX_AGE = 24 * 3600 * 1000;
let acts = [];
try { acts = JSON.parse(localStorage.getItem(ACT_KEY) || '[]').filter((a) => a && Date.now() - a.t < ACT_MAX_AGE); } catch (_) {}
const saveActs = () => { try { localStorage.setItem(ACT_KEY, JSON.stringify(acts)); } catch (_) {} };
/** A törölt képek: a még mentés alatt álló felvételeik sem kerülhetnek a sorba. */
const dropped = new Set(acts.filter((a) => a.kind === 'delete').map((a) => a.op));
const singleOp = (op, i) => `s${op.slice(1)}-${i}`;
const waiting = new Map(); // teendő → akit az eredmény érdekel (a képernyőn váró vendég)
function addAct(a, onResult) {
  const act = { ...a, ev: D.ev, t: Date.now() };
  // egy képhez egy kivetítős döntés tartozik: a legutóbbi
  if (act.kind === 'screen') acts = acts.filter((x) => !(x.kind === 'screen' && x.op === act.op));
  acts.push(act); saveActs();
  if (onResult) waiting.set(act, onResult);
  flush();
  return act;
}
async function runActs() {
  for (const a of [...acts]) {
    if (a.ev !== D.ev || !acts.includes(a)) continue;
    if (a.kind !== 'delete' && Q.has(a.op)) continue; // előbb a képnek kell felérnie
    const { kind, ev, t, ...body } = a;
    let res = null, err = null;
    try { res = await call('/' + kind, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 20000); } catch (e) { err = e; }
    if (err && err.status !== 400) { if (err.status === 409) continue; break; }
    acts = acts.filter((x) => x !== a); saveActs();
    const cb = waiting.get(a); waiting.delete(a);
    if (cb) cb(res, err);
    else if (err && kind === 'mail') toast(err.message, 5000);
  }
}
async function dropPhoto(op) {
  dropped.add(op);
  acts = acts.filter((a) => a.op !== op);
  for (const k of [...Q.keys()]) {
    if (k !== op && !k.startsWith(singleOp(op, ''))) continue;
    Q.delete(k);
    await tx('readwrite', (s) => s.delete(k)).catch(() => {});
  }
  addAct({ kind: 'delete', op });
}
const toBlob = (c) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('kép'))), 'image/jpeg', 0.92));
const stamp = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};
async function saveShots(comp, shots, op, c) {
  const st = stamp();
  // ha a vendég közben törölte a képet, ami még hátravan, már nem kerül a sorba
  const put = async (it, canvas) => { const blob = await toBlob(canvas); if (!dropped.has(op)) await enqueue(it, blob); };
  try {
    await put({ op, name: `szelfi_${st}.jpg`, share: !!c.showQr }, comp);
    flush();
    if (c.saveSingles) for (let i = 0; i < shots.length; i++) await put({ op: singleOp(op, i + 1), name: `szelfi_${st}_${i + 1}.jpg`, share: false }, shots[i]);
    flush();
  } catch (_) { toast('A képet nem sikerült elmenteni.'); if (op === curOp) qrFailed(); }
}

// ------------------------------------------------------------------ QR-kód
const QR_TXT = 'Olvasd be a telefonoddal, és tiéd a kép';
function qrWait() {
  $('#qrCode').className = 'code wait'; $('#qrCode').innerHTML = '<div class="spin"></div>';
  $('#qrText').textContent = 'Készül a QR-kód…';
  show($('#qrBox')); $('#shown').classList.add('withqr');
}
function showQr(src) {
  if (state !== 'review') return;
  const im = new Image(); im.alt = 'QR-kód a kép letöltéséhez'; im.src = src;
  $('#qrCode').className = 'code'; $('#qrCode').replaceChildren(im);
  $('#qrText').textContent = QR_TXT;
  show($('#qrBox')); $('#shown').classList.add('withqr');
  startReviewTimer(sessionId); // legyen idő beolvasni
}
function qrFailed() {
  if (state !== 'review' || $('#qrBox').classList.contains('hidden')) return;
  $('#qrCode').className = 'code wait'; $('#qrCode').textContent = '';
  $('#qrText').textContent = 'A QR-kód most nem készült el. A képet megőriztük, a szervezőktől elkérheted.';
}
function qrOff() { hide($('#qrBox')); $('#shown').classList.remove('withqr'); }

// ------------------------------------------------------------------ fotózás
async function wait(ms, my) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (my !== sessionId) return false; await sleep(Math.min(100, Math.max(1, end - Date.now()))); }
  return my === sessionId;
}
async function countdown(n, my) {
  const wrap = $('#countWrap'), el = $('#count');
  show(wrap);
  for (let i = n; i >= 1; i--) {
    if (my !== sessionId) return false;
    el.textContent = i; sound(i === 1 ? 'last' : 'tick');
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    if (!(await wait(1000, my))) return false;
  }
  hide(wrap);
  return true;
}
function flash() {
  const f = $('#flash'); f.classList.add('on');
  requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
}
function cancelSession() {
  if (state !== 'shooting') return;
  sessionId++;
  ['#countWrap', '#shotInfo', '#cancelBtn', '#processing'].forEach((s) => hide($(s)));
  state = 'idle'; show($('#idle'));
  toast('Fotózás leállítva'); sound('cancel');
  applyNext();
}
// --- típusválasztás: több bekapcsolt típusnál koppintás után a vendég választ, egynél rögtön indul a fotózás
const sound = (n) => B.play(n, cfg().sound);
const ready = () => !gone && !!D && !!stream && !!video.videoWidth;
function begin() {
  if (state !== 'idle' || !ready()) return;
  const c = cfg();
  if (c.types.length < 2) { startSession(c.layout); return; }
  sound('tap');
  state = 'choose'; hide($('#idle'));
  $('#types').replaceChildren(...c.types.map((l) => {
    const b = document.createElement('button'), pic = document.createElement('div'), t = document.createElement('b'), s = document.createElement('span');
    b.className = 'type'; b.dataset.type = l; pic.className = 'pic';
    const [W, H] = B.SIZE[l], k = 700 / Math.max(W, H), cv = document.createElement('canvas');
    cv.width = Math.round(W * k); cv.height = Math.round(H * k);
    const x = cv.getContext('2d'); x.scale(k, k); B.renderDesign(x, l, designs[l], () => null, false, ASSETS);
    pic.append(cv); [t.textContent, s.textContent] = B.NAMES[l]; b.append(pic, t, s);
    return b;
  }));
  // háromnál több típusnál kisebb kártyák, két sorban
  const many = c.types.length > 3;
  $('#types').classList.toggle('many', many); $('#types').classList.toggle('lots', c.types.length > 6); $('#types').style.setProperty('--cols', Math.ceil(c.types.length / 2));
  show($('#choose'));
  // egyetlen USB-s gombbal is megy: az alapértelmezett típus van kijelölve, az újabb gombnyomás elindítja
  $(`#types [data-type=${c.layout}]`).focus();
  clearTimeout(chooseT); chooseT = setTimeout(chooseBack, 30000);
}
function leaveChoose() { clearTimeout(chooseT); hide($('#choose')); if (document.activeElement) document.activeElement.blur(); state = 'idle'; show($('#idle')); }
function chooseBack() { if (state !== 'choose') return; leaveChoose(); applyNext(); }
function choose(l) { if (state !== 'choose') return; leaveChoose(); startSession(l); }

async function startSession(layout) {
  if (state !== 'idle' || !ready()) return;
  if (!cfg().types.includes(layout)) layout = cfg().layout;
  lastLayout = layout; setPage(layout);
  // a teljes képernyőt a böngésző csak koppintásra vagy billentyűre engedi
  if (cfg().fullscreen && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  state = 'shooting'; const my = ++sessionId, c = cfg();
  hide($('#idle'));
  if (c.showCancel) show($('#cancelBtn'));
  const n = B.SHOTS[layout], shots = [];
  for (let i = 0; i < n; i++) {
    const info = $('#shotInfo');
    if (n > 1) { info.textContent = `${i + 1}. kép / ${n}`; show(info); }
    if (!(await countdown(c.countdown, my))) return;
    shots.push(grab()); flash(); sound('shutter');
    if (!(await wait(i < n - 1 ? 1100 : 500, my))) return;
  }
  hide($('#cancelBtn')); hide($('#shotInfo')); show($('#processing'));
  await sleep(30);
  if (my !== sessionId) return;
  const comp = B.compose(layout, designs[layout], shots, ASSETS);
  lastUrl = comp.toDataURL('image/jpeg', 0.92);
  $('#reviewImg').src = lastUrl; $('#printImg').src = lastUrl;
  hide($('#processing'));
  const pb = $('#printBtn'); pb.disabled = false; pb.textContent = '🖨️ Nyomtatás';
  curOp = rnd('p');
  state = 'review';
  if (c.autoSave && c.showQr) qrWait(); else qrOff();
  extraBtns(c);
  show($('#review')); sound('done');
  startReviewTimer(my);
  if (c.autoSave) saveShots(comp, shots, curOp, c);
}
function startReviewTimer(my) {
  clearInterval(reviewTimer);
  if (panel) return; // nyitott ablaknál annak a saját órája jár
  let left = cfg().idleTimeout;
  const el = $('#reviewTimer');
  const tick = () => { el.textContent = `Visszatérés a kezdőképernyőre ${left} mp múlva`; };
  tick();
  reviewTimer = setInterval(() => {
    if (state !== 'review' || my !== sessionId) { clearInterval(reviewTimer); return; }
    left--; tick();
    if (left <= 0) goIdle();
  }, 1000);
}
function goIdle() {
  closePanel(false);
  clearInterval(reviewTimer); hide($('#review')); qrOff(); curOp = null;
  // a vendég képe ne maradjon a képernyő mögött
  $('#reviewImg').removeAttribute('src');
  state = 'idle'; show($('#idle'));
  applyNext();
}
async function testPrint() {
  const img = $('#printImg');
  setPage(lastUrl ? lastLayout : cfg().layout);
  img.src = lastUrl || B.compose(cfg().layout, designs[cfg().layout], [], ASSETS).toDataURL('image/jpeg', 0.92);
  try { await img.decode(); } catch (_) {}
  window.print();
}

// ------------------------------------------------------------------ a kész kép: e-mail, kivetítő, törlés
// Csak mentett képnél van értelmük. A megnyitott ablak (panel) alatt a visszatérés órája áll; ha percekig
// senki nem nyúl hozzá, az automata magától a kezdőképernyőre megy.
let panel = null, panelT = null, scanT = null, scanSeq = 0;
const PANEL_IDLE = 90_000;
function extraBtns(c) {
  $('#extraBtns').classList.toggle('hidden', !c.autoSave);
  $('#mailBtn').classList.toggle('hidden', !D.mail);
  $('#screenBtn').classList.toggle('hidden', !D.screen);
  setScreenBtn(false);
}
function setScreenBtn(on) {
  const b = $('#screenBtn');
  b.setAttribute('aria-pressed', String(on));
  b.textContent = on ? '✓ Kikerül a kivetítőre' : '📺 Mehet a kivetítőre?';
}
function panelTick() { clearTimeout(panelT); panelT = setTimeout(goIdle, PANEL_IDLE); }
function openPanel(sel) {
  if (state !== 'review' || panel) return false;
  if (document.activeElement) document.activeElement.blur();
  panel = sel; clearInterval(reviewTimer); show($(sel)); panelTick();
  return true;
}
function closePanel(resume = true) {
  if (!panel) return;
  stopScan(); clearTimeout(panelT); hide($(panel)); panel = null;
  if (document.activeElement) document.activeElement.blur();
  $('#mailIn').value = ''; // a cím ne maradjon a gépen a következő vendégnek
  if (resume && state === 'review') startReviewTimer(sessionId);
}

// --- e-mail
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAINS = ['@gmail.com', '@freemail.hu', '@citromail.hu', '@hotmail.com', '@outlook.com', '@icloud.com', '@yahoo.com'];
$('#domains').replaceChildren(...DOMAINS.map((d) => { const b = document.createElement('button'); b.textContent = d; b.dataset.d = d; return b; }));
$('#mailKeys').replaceChildren(...['1234567890', 'qwertzuiop', 'asdfghjkl', 'yxcvbnm', '._-+@'].map((row, r) => {
  const div = document.createElement('div');
  const key = (k, label = k, cls = '') => { const b = document.createElement('button'); b.textContent = label; b.dataset.k = k; b.className = cls; return b; };
  div.append(...[...row].map((k) => key(k)));
  if (r === 4) div.append(key('del', '⌫', 'wide'));
  return div;
}));
$('#mailKeys [data-k=del]').setAttribute('aria-label', 'Törlés');
function openMail() {
  $('#mailIn').value = ''; $('#mailErr').textContent = ''; $('#mailOk').disabled = false;
  show($('#mailType')); hide($('#mailScan'));
  if (openPanel('#mail')) $('#mailIn').focus();
}
/** A cím (vagy a beolvasott belépőkód) elküldése; a választ pár másodpercig megvárjuk, utána a háttérben megy tovább. */
function sendMail(what, onError) {
  const my = sessionId, op = curOp;
  const here = () => state === 'review' && my === sessionId && panel === '#mail';
  const done = (msg) => { if (!here()) return; closePanel(); toast(msg, 6000); };
  const late = setTimeout(() => done('Elküldjük, amint a kép feltöltődött.'), 6000);
  addAct({ kind: 'mail', op, ...what }, (res, err) => {
    clearTimeout(late);
    if (!here()) { if (err) toast(err.message, 5000); return; }
    if (err) onError(err.message);
    else done(`✓ Elküldtük ide: ${res.name ? res.name + ', ' : ''}${res.to}`);
  });
}
function submitMail() {
  const v = $('#mailIn').value.trim();
  if ($('#mailOk').disabled) return;
  if (!EMAIL_OK.test(v)) { $('#mailErr').textContent = 'Ez még nem teljes e-mail cím.'; return; }
  $('#mailOk').disabled = true; $('#mailErr').textContent = 'Küldöm…';
  sendMail({ email: v }, (msg) => { $('#mailOk').disabled = false; $('#mailErr').textContent = msg; });
}

// --- a belépő QR-kódjának beolvasása
function stopScan() { scanSeq++; clearTimeout(scanT); $('#scanVideo').srcObject = null; }
function openScan() {
  if (!stream) return;
  stopScan();
  const my = scanSeq, v = $('#scanVideo'), cv = document.createElement('canvas');
  hide($('#mailType')); show($('#mailScan')); $('#scanErr').textContent = '';
  if (document.activeElement) document.activeElement.blur();
  v.srcObject = stream; v.play().catch(() => {});
  let last = '', lastT = 0;
  const loop = () => {
    if (my !== scanSeq) return;
    let code = null;
    if (v.readyState >= 2 && v.videoWidth && window.jsQR) {
      const k = Math.min(1, 800 / v.videoWidth);
      cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k);
      const x = cv.getContext('2d', { willReadFrequently: true });
      x.drawImage(v, 0, 0, cv.width, cv.height);
      const q = window.jsQR(x.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
      code = q && q.data;
    }
    // ugyanazt a rossz kódot ne küldjük el újra meg újra
    if (code && (code !== last || Date.now() - lastT > 4000)) {
      last = code; lastT = Date.now(); panelTick(); sound('tap');
      $('#scanErr').textContent = 'Küldöm…';
      sendMail({ code: String(code).slice(0, 40) }, (msg) => { if (my === scanSeq) { $('#scanErr').textContent = msg; lastT = Date.now(); scanT = setTimeout(loop, 500); } });
      return;
    }
    scanT = setTimeout(loop, 150);
  };
  loop();
}
function closeScan() { stopScan(); hide($('#mailScan')); show($('#mailType')); $('#mailOk').disabled = false; $('#mailErr').textContent = ''; }

$('#mailBtn').addEventListener('click', openMail);
$('#mailBack').addEventListener('click', () => closePanel());
$('#mailOk').addEventListener('click', submitMail);
$('#scanBtn').addEventListener('click', openScan);
$('#scanBack').addEventListener('click', closeScan);
$('#mailIn').addEventListener('input', () => { $('#mailErr').textContent = ''; });
$('#domains').addEventListener('click', (e) => {
  const b = e.target.closest('[data-d]'); if (!b) return;
  const i = $('#mailIn');
  i.value = i.value.split('@')[0].trim() + b.dataset.d; $('#mailErr').textContent = '';
});
$('#mailKeys').addEventListener('click', (e) => {
  const b = e.target.closest('[data-k]'); if (!b) return;
  const i = $('#mailIn');
  i.value = b.dataset.k === 'del' ? i.value.slice(0, -1) : (i.value + b.dataset.k).slice(0, 200);
  $('#mailErr').textContent = '';
});
// a képernyő-billentyű ne vegye el a fókuszt a mezőtől, így az Enter utána is küld
['#mailKeys', '#domains'].forEach((s) => $(s).addEventListener('pointerdown', (e) => e.preventDefault()));
['#mail', '#delAsk'].forEach((s) => $(s).addEventListener('pointerdown', panelTick, true));

// --- kivetítő, törlés
$('#screenBtn').addEventListener('click', () => {
  const on = $('#screenBtn').getAttribute('aria-pressed') !== 'true';
  $('#screenBtn').blur(); // különben a következő USB-gombnyomás (Enter) visszakapcsolná a Kész helyett
  setScreenBtn(on); addAct({ kind: 'screen', op: curOp, ok: on });
  startReviewTimer(sessionId);
});
$('#delBtn').addEventListener('click', () => openPanel('#delAsk'));
$('#delNo').addEventListener('click', () => closePanel());
$('#delYes').addEventListener('click', () => {
  if (state !== 'review' || !curOp) return;
  const op = curOp;
  lastUrl = null; $('#printImg').removeAttribute('src'); // a törölt kép próbanyomtatásra se maradjon meg
  goIdle(); dropPhoto(op); toast('A képet töröltük.');
});

// ------------------------------------------------------------------ személyzet
// A kezdőképernyő sarkában lévő fejecskével, az automata kódjával (ami a link végén is áll) lehet belépni,
// és újra megmutatni a korábbi képek QR-kódját. Egy idő után magától visszazár.
const norm = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const STAFF_IDLE = 90;
let staffT = null, staffLeft = 0, wrong = 0, lockedUntil = 0, galNext = null, galLoading = false, oneSeq = 0;
// magyar (QWERTZ) kiosztás, a valódi billentyűzet eltolásaival; a kódban csak CODE_CHARS-beli karakter lehet,
// a többi (ékezetesek, írásjelek) látszik, de nem nyomható
const CODE_OK = /^[A-Z0-9]$/;
const KB_ROWS = [ // [eltolás billentyűszélességben, billentyűk]
  [0, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'Ö', 'Ü', 'Ó', ['del', '⌫', 2]]],
  [1.5, [...'QWERTZUIOPŐÚ']],
  [1.75, [...'ASDFGHJKLÉÁŰ', ['enter', '⏎', 1.25]]],
  [1.25, [...'ÍYXCVBNM', ',', '.', '-']],
];
$('#keys').replaceChildren(...KB_ROWS.flatMap(([off, keys], r) => {
  let col = Math.round(off * 4) + 1;
  return keys.map((k) => {
    const [code, label, w] = Array.isArray(k) ? k : [k, k, 1];
    const b = document.createElement('button'); b.textContent = label; b.dataset.k = code;
    b.style.gridRow = String(r + 1); b.style.gridColumn = `${col} / span ${Math.round(w * 4)}`; col += Math.round(w * 4);
    if (code === 'del') b.setAttribute('aria-label', 'Törlés');
    else if (code === 'enter') b.setAttribute('aria-label', 'Belépés');
    else if (!CODE_OK.test(code)) { b.disabled = true; b.tabIndex = -1; }
    if (w !== 1) b.className = 'wide';
    return b;
  });
}));
function fmtCode() {
  const el = $('#codeIn'), v = norm(el.value).slice(0, 20);
  el.value = v.length > 5 && v.length <= 10 ? v.slice(0, 5) + '-' + v.slice(5) : v;
}
function staffTick() { staffLeft = STAFF_IDLE; }
function openStaff(e) {
  if (e) e.stopPropagation();
  if (state !== 'idle') return;
  state = 'staff'; hide($('#idle'));
  $('#codeIn').value = ''; $('#codeErr').textContent = '';
  show($('#lock')); hide($('#gal')); hide($('#galOne')); show($('#staff'));
  $('#codeIn').focus();
  staffTick(); clearInterval(staffT);
  staffT = setInterval(() => { if (--staffLeft <= 0) leaveStaff(); }, 1000);
}
function leaveStaff() {
  if (state !== 'staff') return;
  clearInterval(staffT); oneSeq++;
  hide($('#staff'));
  // a vendégek képei ne maradjanak a lapon
  $('#galGrid').replaceChildren(); $('#oneImg').removeAttribute('src'); $('#oneQr').replaceChildren();
  if (document.activeElement) document.activeElement.blur();
  state = 'idle'; show($('#idle'));
  applyNext();
}
function tryCode() {
  const err = $('#codeErr'), inp = $('#codeIn');
  if (Date.now() < lockedUntil) { err.textContent = `Túl sok hibás próbálkozás. Várj ${Math.ceil((lockedUntil - Date.now()) / 1000)} másodpercet.`; return; }
  if (!norm(inp.value)) { err.textContent = 'Írd be a kódot.'; return; }
  if (norm(inp.value) !== norm(token)) {
    if (++wrong >= 5) { wrong = 0; lockedUntil = Date.now() + 30000; }
    err.textContent = 'Ez nem az automata kódja.'; inp.value = '';
    inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake');
    return;
  }
  wrong = 0; inp.value = ''; err.textContent = '';
  hide($('#lock')); show($('#gal'));
  $('#galGrid').replaceChildren(); galNext = null;
  loadGallery();
}
const hhmm = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return `${d.getMonth() + 1}.${p(d.getDate())}. ${p(d.getHours())}:${p(d.getMinutes())}`; };
async function loadGallery() {
  if (galLoading) return;
  galLoading = true;
  const grid = $('#galGrid'), more = $('#galMore');
  if (more) more.remove();
  try {
    const d = await call('/gallery', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ before: galNext }) });
    if (state !== 'staff') return;
    grid.append(...d.photos.map((p) => {
      const b = document.createElement('button'), im = new Image(), s = document.createElement('span');
      b.dataset.id = p.id; im.loading = 'lazy'; im.decoding = 'async'; im.alt = 'Szelfi'; im.src = `${API}/photos/${p.id}`; s.textContent = hhmm(p.t);
      b.append(im, s); return b;
    }));
    galNext = d.photos.length ? d.photos[d.photos.length - 1].id : null;
    if (!grid.children.length) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'Még nem készült kép, vagy a hálózat miatt még nem került fel.'; grid.append(p); }
    if (d.more) { const b = document.createElement('button'); b.id = 'galMore'; b.className = 'big'; b.style.gridColumn = '1/-1'; b.textContent = 'Több kép'; grid.append(b); }
  } catch (e) {
    if (state === 'staff') toast(e.status ? e.message : 'Nincs kapcsolat a szerverrel.', 4000);
  } finally { galLoading = false; }
}
async function openOne(fid) {
  const my = ++oneSeq;
  hide($('#gal')); show($('#galOne'));
  $('#oneImg').src = `${API}/photos/${fid}`;
  $('#oneQr').className = 'code wait'; $('#oneQr').innerHTML = '<div class="spin"></div>'; $('#oneTxt').textContent = 'Készül a QR-kód…';
  try {
    const d = await call(`/photos/${encodeURIComponent(fid)}/share`);
    if (my !== oneSeq) return;
    const im = new Image(); im.alt = 'QR-kód a kép letöltéséhez'; im.src = d.qr;
    $('#oneQr').className = 'code'; $('#oneQr').replaceChildren(im); $('#oneTxt').textContent = QR_TXT;
  } catch (e) {
    if (my !== oneSeq) return;
    $('#oneQr').className = 'code wait'; $('#oneQr').textContent = ''; $('#oneTxt').textContent = e.status ? e.message : 'Nincs kapcsolat, próbáld újra.';
  }
}
function backToGal() { oneSeq++; hide($('#galOne')); $('#oneImg').removeAttribute('src'); show($('#gal')); }
$('#staffBtn').addEventListener('click', openStaff);
$('#staff').addEventListener('pointerdown', staffTick, true);
$('#keys').addEventListener('click', (e) => {
  const b = e.target.closest('[data-k]'); if (!b) return;
  if (b.dataset.k === 'enter') return tryCode();
  const inp = $('#codeIn');
  inp.value = b.dataset.k === 'del' ? norm(inp.value).slice(0, -1) : inp.value + b.dataset.k;
  fmtCode(); $('#codeErr').textContent = '';
});
$('#codeIn').addEventListener('input', () => { fmtCode(); $('#codeErr').textContent = ''; });
$('#codeOk').addEventListener('click', tryCode);
$('#lockBack').addEventListener('click', leaveStaff);
$('#galExit').addEventListener('click', leaveStaff);
$('#oneBack').addEventListener('click', backToGal);
$('#galGrid').addEventListener('click', (e) => {
  if (e.target.closest('#galMore')) return loadGallery();
  const b = e.target.closest('[data-id]'); if (b) openOne(b.dataset.id);
});

$('#idle').addEventListener('click', begin);
$('#types').addEventListener('click', (e) => { const b = e.target.closest('[data-type]'); if (b) choose(b.dataset.type); });
$('#chooseBack').addEventListener('click', chooseBack);
$('#doneBtn').addEventListener('click', goIdle);
// ugyanaz a típus még egyszer; másikat a Kész után lehet választani
const again = () => { const l = lastLayout; goIdle(); startSession(l); };
$('#againBtn').addEventListener('click', again);
$('#printBtn').addEventListener('click', () => {
  const b = $('#printBtn'); if (b.disabled) return;
  b.disabled = true; b.textContent = '✓ Nyomtatásra küldve';
  window.print();
  if (state === 'review') startReviewTimer(sessionId);
});
$('#cancelBtn').addEventListener('click', (e) => { e.stopPropagation(); cancelSession(); });
const retry = () => { if (gone || !D) ping(); else startCamera(); };
$('#retryBtn').addEventListener('click', retry);
window.addEventListener('afterprint', () => { if (state === 'review') startReviewTimer(sessionId); });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('keydown', (e) => {
  const k = e.key;
  // a gombon lévő Enter/Szóköz a gombot nyomja meg, ne indítson el mellette mást is
  if ((k === ' ' || k === 'Enter') && e.target.closest && e.target.closest('button')) { if (e.repeat) e.preventDefault(); return; }
  if (state === 'staff') {
    staffTick();
    if (k === 'Escape') { e.preventDefault(); if (!$('#galOne').classList.contains('hidden')) backToGal(); else leaveStaff(); }
    else if (k === 'Enter' && !$('#lock').classList.contains('hidden')) { e.preventDefault(); tryCode(); }
    return;
  }
  if (state === 'shooting' && cfg().showCancel && (k === 'Escape' || k === 'Backspace')) { e.preventDefault(); cancelSession(); }
  else if (state === 'idle' && (k === ' ' || k === 'Enter')) { e.preventDefault(); if (!e.repeat) begin(); }
  else if (state === 'choose') {
    const bs = [...document.querySelectorAll('.type')], i = bs.indexOf(document.activeElement);
    if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); chooseBack(); }
    else if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
    else if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); bs[(i <= 0 ? bs.length : i) - 1].focus(); }
    else if (bs[Number(k) - 1]) choose(bs[Number(k) - 1].dataset.type);
    else if (k === ' ' || k === 'Enter') { e.preventDefault(); if (!e.repeat) choose(cfg().layout); }
  }
  else if (state === 'review' && panel) {
    panelTick();
    if (k === 'Escape') { e.preventDefault(); closePanel(); }
    else if (k === 'Enter' && panel === '#mail' && e.target === $('#mailIn')) { e.preventDefault(); if (!e.repeat) submitMail(); }
  }
  else if (state === 'review') {
    if (e.repeat) return;
    if (k === ' ' || k === 'Enter') { e.preventDefault(); goIdle(); }
    else if (k === 'Escape') again();
    else if ((k === 'p' || k === 'P') && cfg().printEnabled) $('#printBtn').click();
  }
});

// ------------------------------------------------------------------ indulás
// a képernyő ne aludjon el
async function keepAwake() { try { await navigator.wakeLock.request('screen'); } catch (_) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', async () => {
  await listCams();
  // visszadugták a kiválasztott kamerát
  if (D && D.cam && state === 'idle' && camNow !== D.cam && camLabels.includes(D.cam)) startCamera();
});
(async () => {
  keepAwake();
  await loadQueue();
  await ping();
  setInterval(() => { ping(); }, PING_MS);
})();
}
