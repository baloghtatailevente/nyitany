'use strict';
// Böngészős teszt a ruhatárra, a kivetítőre, a szavazásra és a fájltárra (Playwright).
// A szervernek futnia kell: BASE=http://localhost:3998 node test/ui.extras.js
const { chromium } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:3998';
const SHOTS = process.env.SHOTS || '/tmp/shots';

let COOKIE = '';
async function call(m, p, b) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1', ...(COOKIE ? { Cookie: COOKIE } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  if (sc.length) COOKIE = sc.map((s) => s.split(';')[0]).join('; ');
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(m + ' ' + p + ' → ' + r.status + ' ' + JSON.stringify(d));
  return d;
}

(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true });
  // tesztadat az API-n át: egy esemény, három társaság, ketten már bent vannak
  await call('POST', '/api/login', { email: 'admin@example.hu', password: 'titkos-jelszo-1' });
  const { id: eid } = await call('POST', '/api/events', { name: 'Tavaszi bál ' + Date.now().toString(36), date: '2027-03-20', venue: 'Vigadó', time: '19:00', cap: 80 });
  let e = await call('GET', '/api/events/' + eid);
  const tt = e.tts[0].id;
  const reg = async (n, email, extra = 0) => call('POST', `/api/events/${eid}/registrations`, { consent: true, guests: [{ name: n, ticketTypeId: tt, answers: { email, tel: '1', menu: 'Hagyományos' } }, ...Array.from({ length: extra }, () => ({ name: '', ticketTypeId: tt, answers: {} }))] });
  await reg('Szabó Eszter', 'eszter@example.hu', 1);
  await reg('Kovács Márk', 'mark@example.hu');
  await reg('Tóth Dóra', 'dora@example.hu');
  await reg('Nagy Lili', 'lili@example.hu', 2);
  await call('POST', `/api/events/${eid}/autoseat`);
  e = await call('GET', '/api/events/' + eid);
  const G = e.regs.flatMap((r) => r.guests);
  const eszter = G.find((g) => g.n === 'Szabó Eszter'), mark = G.find((g) => g.n === 'Kovács Márk');
  for (const g of [eszter, mark]) await call('POST', `/api/events/${eid}/checkin`, { code: g.code });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'hu-HU' });
  await ctx.route(/cdnjs|jsdelivr|fonts\.g/, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  const watch = (p) => { p.on('pageerror', (x) => errors.push(x.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(m.text()); }); };
  watch(page);
  const ok = (n) => console.log('  ✓', n);

  await page.goto(BASE);
  await page.fill('#le', 'admin@example.hu');
  await page.fill('#lp', 'titkos-jelszo-1');
  await page.click('#lf button[type=submit]');
  await page.waitForSelector('text=Események');
  await page.goto(`${BASE}/#esemeny-${eid}-ruhatar`);
  await page.reload();

  // --- ruhatár
  await page.waitForSelector('#kq');
  await page.fill('#kq', 'Szabó');
  await page.click('#cklist [data-act=ckpick] >> nth=0');
  await page.waitForSelector('#ckno');
  assert.equal(await page.inputValue('#ckno'), '1', 'a legkisebb szabad szám az ajánlat');
  await page.fill('#ckno', '57');
  await page.press('#ckno', 'Enter');
  await page.waitForSelector('#scanres >> text=Leadva: Szabó Eszter');
  assert.match(await page.textContent('#scanres'), /Fogas: 57/);
  assert.match(await page.textContent('#ckc2'), /1\s*kabát/);
  ok('ruhatár: leadás fogasszámmal, Enterrel');
  // beolvasó pisztoly / kézi kód: a belépőkódra a vendég kabátja jön fel
  await page.fill('#kq', eszter.code);
  await page.press('#kq', 'Enter');
  await page.waitForSelector('.cka.on .ckno b');
  assert.equal((await page.textContent('.cka.on .ckno b')).trim(), '57');
  await page.screenshot({ path: `${SHOTS}/ruhatar.png`, fullPage: true });
  await page.click('.cka [data-act=ckout]');
  await page.waitForSelector('#scanres >> text=Kiadva: Szabó Eszter');
  assert.match(await page.textContent('#cklist'), /57\. fogasról elvitte/);
  ok('ruhatár: kiadás a belépőkód alapján');
  // foglalt szám jelzése
  await page.fill('#kq', 'Kovács');
  await page.click('#cklist [data-act=ckpick] >> nth=0');
  await page.fill('#ckno', '3'); await page.press('#ckno', 'Enter');
  await page.waitForSelector('#scanres >> text=Leadva: Kovács Márk');
  await page.fill('#kq', 'Tóth');
  await page.click('#cklist [data-act=ckpick] >> nth=0');
  assert.equal(await page.inputValue('#ckno'), '1');
  await page.fill('#ckno', '3'); await page.press('#ckno', 'Enter');
  await page.waitForSelector('.toast >> text=/3\\. fogas már foglalt/');
  ok('ruhatár: foglalt szám jelzése');

  // --- kivetítő
  await page.click('.railnav [data-act=tab][data-id=kivetito]');
  await page.click('[data-act=scrtok]');
  await page.waitForSelector('.scrc');
  assert.equal(await page.locator('.scrc').count(), 4);
  await page.fill('[data-f="scr.msgs"]', 'Ruhatár a bejárattól balra\nVacsora 20:00-kor\nNyitótánc 21:00-kor');
  await page.locator('[data-f="scr.msgs"]').blur();
  await page.waitForSelector('.toast >> text=Üzenetek mentve');
  await page.screenshot({ path: `${SHOTS}/kivetito-beall.png`, fullPage: true });
  const links = await page.$$eval('.scrc code', (c) => c.map((x) => x.textContent));
  ok('kivetítő: linkek és üzenetek');

  const tv = await ctx.newPage(); watch(tv);
  await tv.setViewportSize({ width: 1600, height: 900 });
  await tv.goto(links[1]);
  await tv.waitForSelector('#L0.on .sc-idle h1');
  assert.match(await tv.textContent('.rot'), /Ruhatár a bejárattól balra/);
  await tv.screenshot({ path: `${SHOTS}/tv-udv.png` });
  // belépéskor ráúszik az érkező neve és asztala
  const dora = G.find((g) => g.n === 'Tóth Dóra');
  await call('POST', `/api/events/${eid}/checkin`, { code: dora.code });
  // az üdvözlő szöveg elhalványul, a helyén a vendég neve és asztala jelenik meg
  // (a teszt elején belépett két vendég is sorra kerülhet előtte, ha a kivetítő pár másodpercen belül nyílt meg)
  await tv.waitForSelector('.layer.on .gname >> text=Tóth Dóra', { timeout: 20000 });
  assert.equal(await tv.locator('#L0.on').count(), 0, 'az üdvözlő réteg eltűnt');
  assert.match(await tv.textContent('.layer.on .tbl'), /asztal/);
  await tv.waitForTimeout(1200);
  await tv.screenshot({ path: `${SHOTS}/tv-udv-erkezo.png` });
  ok('üdvözlő tévé: üzenetek, az üdvözlés helyére áttűnik a vendég neve és asztala');

  // beléptető kivetítő: előbb egy 4 jegyű kódot mutat, ezt a beléptető a saját telefonján írja be
  await tv.goto(links[0]);
  await tv.waitForSelector('#L0.on .pcode');
  const pcode = (await tv.textContent('.pcode')).trim();
  assert.match(pcode, /^\d{4}$/);
  await tv.screenshot({ path: `${SHOTS}/tv-belep-kod.png` });
  await page.bringToFront();
  await page.click('.railnav [data-act=tab][data-id=belep]');
  await page.waitForSelector('#pairln >> text=Nincs párosított kivetítő');
  await page.click('[data-act=pair]');
  await page.fill('#pcode', '1');
  await page.fill('#pcode', pcode); // a negyedik számjegynél magától párosít
  await page.waitForSelector('.toast >> text=Kivetítő párosítva');
  await page.waitForSelector('#pairln >> text=Kivetítő párosítva');
  const DEV = await page.evaluate(() => localStorage.getItem('ny-dev'));
  await tv.bringToFront();
  await tv.waitForSelector('#L0.on .sc-idle h1', { timeout: 8000 });
  assert.equal(await tv.locator('.pcode').count(), 0);
  assert.match(await tv.textContent('#foot'), /Beléptető: Teszt Admin|Beléptető: /);
  ok('beléptető kivetítő: párosítás a kivetítőn látszó 4 jegyű kóddal');
  // ugyanabban a böngészőben nyitott második kivetítő külön kivetítő: saját kód, külön párosítás
  const tv2 = await ctx.newPage(); watch(tv2);
  await tv2.goto(links[0]);
  await tv2.waitForSelector('#L0.on .pcode');
  assert.notEqual((await tv2.textContent('.pcode')).trim(), pcode, 'a második lap új kódot kap');
  // megkettőzött lap (örökli a sessionStorage-et): a később nyitott eldobja az azonosítót, az első párosítva marad
  const sid1 = await tv.evaluate(() => sessionStorage.getItem('ny-scr-sid'));
  assert.ok(sid1);
  const tv3 = await ctx.newPage(); watch(tv3);
  await tv3.addInitScript((v) => sessionStorage.setItem('ny-scr-sid', v), sid1);
  await tv3.goto(links[0]);
  await tv3.waitForSelector('#L0.on .pcode');
  assert.notEqual(await tv3.evaluate(() => sessionStorage.getItem('ny-scr-sid')), sid1);
  await tv.bringToFront();
  await tv.reload();
  await tv.waitForSelector('#L0.on .sc-idle h1', { timeout: 8000 });
  assert.equal(await tv.locator('.pcode').count(), 0, 'újratöltés után is párosítva');
  await tv2.close(); await tv3.close();
  ok('beléptető kivetítő: minden lap külön párosítandó, újratöltéskor megmarad');
  await page.bringToFront();
  await page.click('.railnav [data-act=tab][data-id=kivetito]');
  await page.waitForSelector('.sec h3 >> text=Beléptető kivetítők');
  await page.waitForSelector('.sec [data-act=unpair]', { timeout: 6000 }); // a Kivetítő lapon is látszik
  await page.click('[data-act=scrping]');
  await page.waitForSelector('.toast >> text=Próbaüdvözlés elküldve');
  await tv.bringToFront();
  await tv.waitForSelector('.layer.on .gname >> text=Próba Vendég', { timeout: 8000 });
  await tv.waitForTimeout(1200);
  assert.equal(await tv.locator('.map .tb.me').count(), 1, 'az asztal ki van emelve');
  assert.match(await tv.textContent('.layer.on .tbl em'), /1\. szék/, 'a próbavendég széke is látszik');
  await tv.screenshot({ path: `${SHOTS}/tv-belep.png` });
  ok('beléptetés kivetítő: név, asztal, kiemelt asztal a teremben');
  // egy társaság: aki az épp kint lévő foglaló után lép be, ugyanahhoz az üdvözléshez adódik hozzá
  const lilik = G.filter((g) => g.n.startsWith('Nagy Lili'));
  await call('POST', `/api/events/${eid}/checkin`, { code: lilik[0].code, dev: DEV });
  await tv.waitForSelector('.layer.on .gname >> text=Nagy Lili', { timeout: 20000 });
  const layer = await tv.$eval('.layer.on', (l) => l.id);
  await call('POST', `/api/events/${eid}/checkin`, { code: lilik[1].code, dev: DEV });
  await tv.waitForSelector(`#${layer}.on .gname .more >> text=+ 1 fő`, { timeout: 6000 });
  assert.equal(await tv.locator('.layer.on').count(), 1, 'nem vált külön képre');
  assert.equal((await tv.textContent(`#${layer} .gname`)).trim(), 'Nagy Lili+ 1 fő', 'egy név és a többiek létszáma');
  await call('POST', `/api/events/${eid}/checkin`, { code: lilik[2].code, dev: DEV });
  await tv.waitForSelector(`#${layer}.on .gname .more >> text=+ 2 fő`, { timeout: 6000 });
  assert.match(await tv.textContent(`#${layer} .tbl span`), /A helyetek|Az asztal(otok|aitok)/);
  // ha van székük, a szék is kiíródik, és a rajzon is ki van emelve
  if (lilik.some((g) => g.tb)) { assert.match(await tv.textContent(`#${layer} .tbl`), /\d+\. szék/); assert.ok(await tv.locator(`#${layer} .map .seat.on`).count() >= 1, 'a szék ki van emelve'); }
  await tv.screenshot({ path: `${SHOTS}/tv-tarsasag.png` });
  ok('egy foglalás tagjai egy üdvözlésben');

  // színkombó: a lapon kiválasztva a nyitott kivetítő átvált
  await page.bringToFront();
  await page.click('[data-act=scrtheme][data-id=smaragd]');
  await page.waitForSelector('.thsw.on[data-id=smaragd]');
  await tv.bringToFront();
  await tv.waitForFunction(() => document.body.dataset.theme === 'smaragd', null, { timeout: 6000 });
  ok('színkombó váltása');

  // --- szavazás
  await page.click('.railnav [data-act=tab][data-id=szavazas]');
  await page.click('[data-act=pnew]');
  await page.fill('#pq', 'Ki legyen az est bálkirálynője?');
  await page.fill('#po', 'Szabó Eszter\nTóth Dóra\nNagy Lili');
  await page.click('[data-act=psave]');
  await page.waitForSelector('.poll');
  assert.match(await page.textContent('.poll [data-act=psend]'), /Kiküldés \(4\)/, 'a négy bent lévő e-mail címes vendég kapja');
  await page.click('.poll [data-act=psend]');
  await page.click('[data-act=psend-ok]');
  await page.waitForSelector('.toast >> text=4 szavazólap küldése elindult');
  await page.waitForSelector('.poll .badge >> text=Nyitott');
  await page.screenshot({ path: `${SHOTS}/szavazas.png`, fullPage: true });
  ok('szavazás: kiírás és kiküldés a bent lévőknek');
  await tv.goto(links[2]);
  await tv.waitForSelector('.sc-poll h1 >> text=bálkirálynője');
  assert.equal(await tv.locator('.bar').count(), 3);
  await tv.screenshot({ path: `${SHOTS}/tv-szavazas.png` });
  ok('szavazás a kivetítőn');

  // --- szavazóoldal: hibás link
  await tv.goto(`${BASE}/sz/nincs-ilyen-kod`);
  await tv.waitForSelector('.empty >> text=/szavazólap/');
  ok('szavazóoldal: hibás link üzenete');

  // --- fájltár
  await page.click('.railnav [data-act=tab][data-id=fajl]');
  await page.setInputFiles('#fup', { name: 'Forgatókönyv.txt', mimeType: 'text/plain', buffer: Buffer.from('18:00 kapunyitás\n19:00 köszöntő') });
  await page.waitForSelector('.ftile:has-text("Forgatókönyv.txt")');
  await page.screenshot({ path: `${SHOTS}/fajltar.png`, fullPage: true });
  // előnézet letöltés nélkül, a fájltár ablakában
  await page.click('.ftile:has-text("Forgatókönyv.txt") .fopen');
  await page.waitForSelector('.pvtxt >> text=kapunyitás');
  const href = await page.getAttribute('.pva a:has-text("Letöltés")', 'href');
  const body = await page.evaluate(async (u) => (await fetch(u)).text(), href);
  assert.match(body, /kapunyitás/);
  await page.click('.pva [data-act=fmenu]');
  await page.click('[data-act=fdel]');
  await page.click('[data-act=fdel-ok]');
  await page.waitForSelector('.empty >> text=Még nincs fájl a fájltárban');
  ok('fájltár: feltöltés, előnézet, törlés');

  // --- fájltár: több elem kijelölése, tömeges műveletek
  await page.setInputFiles('#fup', ['a', 'b', 'c'].map((n) => ({ name: `${n}.txt`, mimeType: 'text/plain', buffer: Buffer.from(`${n} tartalom`) })));
  await page.waitForSelector('.toast >> text=3 fájl feltöltve');
  await page.click('[data-act=fnewdir]'); await page.fill('#fnin', 'Archív'); await page.click('[data-act=fnsave]');
  await page.waitForSelector('.ftile.dir:has-text("Archív")');
  // négyzet, majd Shift-kattintás: tartomány
  await page.hover('.ftile:has-text("a.txt")');
  await page.click('.ftile:has-text("a.txt") .fsel input');
  await page.waitForSelector('.fbulk >> text=1 kijelölve');
  await page.click('.ftile:has-text("c.txt") .fsel input', { modifiers: ['Shift'] });
  await page.waitForSelector('.fbulk >> text=3 kijelölve');
  assert.equal(await page.locator('.ftile.sel').count(), 3);
  const zipHref = await page.getAttribute('.fbulk a:has-text("Letöltés ZIP-ben")', 'href');
  const zipHead = await page.evaluate(async (u) => { const r = await fetch(u); return { t: r.headers.get('content-type'), b: [...new Uint8Array(await r.arrayBuffer())].slice(0, 2) }; }, zipHref);
  assert.equal(zipHead.t, 'application/zip'); assert.deepEqual(zipHead.b, [0x50, 0x4b]);
  // Esc: kijelölés megszüntetése; Ctrl+A: az egész mappa (a mappa is)
  await page.keyboard.press('Escape');
  await page.waitForSelector('.fbulk', { state: 'detached' });
  await page.keyboard.press('ControlOrMeta+a');
  await page.waitForSelector('.fbulk >> text=4 kijelölve');
  // Ctrl-kattintás a mappán: kiveszi a kijelölésből, nem nyitja meg
  await page.click('.ftile.dir:has-text("Archív") .fopen', { modifiers: ['ControlOrMeta'] });
  await page.waitForSelector('.fbulk >> text=3 kijelölve');
  await page.screenshot({ path: `${SHOTS}/fajltar-kijeloles.png`, fullPage: true });
  await page.click('.fbulk [data-act=fselmove]');
  await page.check('.fmvl input[name=fmvto] >> nth=1');
  await page.click('[data-act=fmvsave]');
  await page.waitForSelector('.toast >> text=3 elem áthelyezve ide: Archív');
  assert.equal(await page.locator('.fbulk').count(), 0);
  // listanézetben: az összes kijelölése a fejlécben, aztán tömeges törlés
  await page.click('.ftile.dir:has-text("Archív") .fopen');
  await page.click('[data-act=fviewm][data-id=list]');
  await page.check('#fselall');
  await page.waitForSelector('.fbulk >> text=3 kijelölve');
  assert.equal(await page.locator('.frow.sel').count(), 3);
  await page.click('.fbulk [data-act=fseldel]');
  await page.waitForSelector('.mp >> text=3 elem törlése');
  await page.click('[data-act=fseldel-ok]');
  await page.waitForSelector('.toast >> text=3 elem törölve');
  await page.waitForSelector('.empty >> text=Ez a mappa üres');
  await page.click('[data-act=fviewm][data-id=grid]');
  await page.click('.crumb[data-id=""]');
  ok('fájltár: kijelölés (négyzet, Shift, Ctrl, Ctrl+A, Esc), ZIP, tömeges áthelyezés és törlés');

  // --- várólista: betelt eseményre a vendég feliratkozik, a szervező felveszi
  const { id: wid } = await call('POST', '/api/events', { name: 'Telt házas bál ' + Date.now().toString(36), date: '2027-04-10', venue: 'Kisterem', cap: 1 });
  const we = await call('GET', '/api/events/' + wid);
  await call('POST', `/api/events/${wid}/registrations`, { consent: true, guests: [{ name: 'Teli Tamás', ticketTypeId: we.tts[0].id, answers: { email: 'tamas@example.hu', tel: '1', menu: 'Hagyományos' } }] });
  const pub = await ctx.newPage(); watch(pub);
  await pub.setViewportSize({ width: 390, height: 844 });
  await pub.goto(`${BASE}/j/${we.slug}`);
  await pub.waitForSelector('.notice >> text=betelt');
  assert.match(await pub.textContent('#jf button[type=submit]'), /Feliratkozom a várólistára/);
  await pub.click('[data-q][data-s="1"] >> nth=0');
  await pub.fill('#g0n', 'Várakozó Vera');
  await pub.fill('#g0email', 'vera@example.hu');
  await pub.fill('#g0tel', '+36 30 555 1234');
  await pub.selectOption('#g0menu', 'Vegetáriánus');
  await pub.check('#cons');
  await pub.screenshot({ path: `${SHOTS}/varolista-urlap.png`, fullPage: true });
  await pub.click('#jf button[type=submit]');
  await pub.waitForSelector('.done h2 >> text=Felírtunk a várólistára');
  assert.match(await pub.textContent('.done'), /1\. vagy a sorban/);
  await pub.screenshot({ path: `${SHOTS}/varolista-kesz.png`, fullPage: true });
  ok('várólista: feliratkozás a betelt esemény oldalán');
  await page.goto(`${BASE}/#esemeny-${wid}-jel`); await page.reload();
  await page.click('[data-act=rf][data-id=varolista]');
  await page.waitForSelector('table >> text=Várakozó Vera');
  assert.equal(await page.locator('[data-act=wpromote][disabled]').count(), 1, 'nincs hely: a Felvétel nem nyomható');
  await call('PATCH', `/api/events/${wid}`, { cap: 5 });
  await page.reload(); await page.click('[data-act=rf][data-id=varolista]');
  await page.screenshot({ path: `${SHOTS}/varolista-admin.png`, fullPage: true });
  await page.click('[data-act=wpromote]:not([disabled])');
  await page.click('[data-act=wpromote-ok]');
  await page.waitForSelector('.toast >> text=vera@example.hu');
  await page.waitForSelector('.empty >> text=Senki nincs a várólistán');
  assert.match(await page.textContent('.feed'), /Várakozó Vera \(2 fő\)/);
  await page.click('[data-act=rf][data-id=mind]');
  await page.waitForSelector('#rtb >> text=Várakozó Vera');
  ok('várólista: felvétel jelentkezőnek, ha van hely');

  // --- tombola: tárgyak felvétele (mi az, ki hozta), keresés, szerkesztés, törlés
  await page.goto(`${BASE}/#esemeny-${eid}-tombola`); await page.reload();
  await page.waitForSelector('.empty >> text=Még nincs tombolatárgy');
  await page.fill('#tbw', 'Borválogatás, 3 palack');
  await page.fill('#tbd', 'Szőlőhegy Pincészet');
  await page.fill('#tbn', 'a pult mögött');
  await page.press('#tbn', 'Enter');
  await page.waitForSelector('.toast >> text=Felvéve: 1. Borválogatás');
  assert.equal(await page.inputValue('#tbd'), 'Szőlőhegy Pincészet', 'a felajánló kitöltve marad');
  assert.equal(await page.inputValue('#tbw'), '', 'a tárgy mező kiürül');
  await page.fill('#tbw', 'Pezsgő');
  await page.click('#tbf button[type=submit]');
  await page.waitForSelector('.toast >> text=Felvéve: 2. Pezsgő');
  await page.fill('#tbd', '');
  await page.fill('#tbw', 'Wellness hétvége');
  await page.click('#tbf button[type=submit]');
  await page.waitForSelector('#tblist >> text=Wellness hétvége');
  assert.equal(await page.locator('#tblist tbody tr').count(), 3);
  assert.match(await page.textContent('#tbsum'), /3 tárgy, 1 felajánlótól/);
  assert.match(await page.textContent('.railnav [data-id=tombola]'), /3/, 'a menüben a darabszám');
  await page.screenshot({ path: `${SHOTS}/tombola.png`, fullPage: true });
  await page.fill('#tq', 'szőlő');
  assert.equal(await page.locator('#tblist tbody tr').count(), 2, 'keresés a felajánlóra is');
  await page.fill('#tq', '');
  await page.click('#tblist tr:has-text("Wellness") [data-act=tombedit]');
  await page.fill('#tbed', 'Nagy Lili');
  await page.click('[data-act=tombsave]');
  await page.waitForSelector('#tblist tr:has-text("Wellness") >> text=Nagy Lili');
  await page.click('#tblist tr:has-text("Pezsgő") [data-act=tombedit]');
  await page.click('[data-act=tombdel]');
  await page.click('[data-act=tombdel-ok]');
  await page.waitForSelector('.toast >> text=Törölve');
  assert.equal(await page.locator('#tblist tbody tr').count(), 2);
  assert.match(await page.textContent('#tblist'), /3\./, 'a sorszámok nem tolódnak el');
  ok('tombola: felvétel (mi az, ki hozta), keresés, szerkesztés, törlés');

  // --- mobilon a ruhatár és a kivetítő lap sem lóg ki
  await page.setViewportSize({ width: 390, height: 844 });
  for (const tab of ['ruhatar', 'kivetito', 'szavazas', 'tombola', 'fajl']) {
    await page.goto(`${BASE}/#esemeny-${eid}-${tab}`); await page.reload();
    await page.waitForSelector('.colmain .wrap');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `${tab}: ${over}px vízszintes kilógás`);
  }
  await page.goto(`${BASE}/#esemeny-${eid}-ruhatar`); await page.reload(); await page.waitForSelector('#kq');
  await page.screenshot({ path: `${SHOTS}/ruhatar-mobil.png`, fullPage: true });
  ok('mobilon nincs vízszintes kilógás');

  assert.deepEqual(errors, [], 'JavaScript hibák: ' + errors.join(' | '));
  ok('nincs JavaScript hiba');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
