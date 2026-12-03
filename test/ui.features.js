'use strict';
// Böngészős teszt az új funkciókra. A szervernek futnia kell: BASE=http://localhost:3998
const { chromium } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:3998';
const SHOTS = process.env.SHOTS || '/tmp/shots-f';

(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'hu-HU' });
  // a külső CDN-eket nem engedjük: így derül ki, hogy nélkülük is működik-e
  await ctx.route(/cdnjs|jsdelivr|fonts\.g/, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
  const ok = (n) => console.log('  ✓', n);
  const evId = () => page.evaluate(() => location.hash.split('-')[1]);
  const get = (p) => page.evaluate((u) => fetch(u).then((r) => r.json()), p);

  await page.goto(BASE);
  await page.fill('#le', 'admin@example.hu');
  await page.fill('#lp', 'titkos-jelszo-1');
  await page.click('#lf button[type=submit]');
  await page.waitForSelector('.rail');

  await page.click('[data-act=newev]');
  await page.fill('#nn', 'Szalagavató bál');
  await page.fill('#nd', '2027-01-30');
  await page.fill('#nv', 'Sportcsarnok');
  await page.fill('#nc', '200');
  await page.click('[data-act=evsave]');
  await page.waitForSelector('h3:has-text("Jegytípusok")');
  const ev = await evId();
  ok('esemény létrehozva');

  // ---------- 1. jegytípusonkénti keret ----------
  const quota = page.locator('input[data-f$=".quota"]').first();
  await quota.fill('2');
  await quota.dispatchEvent('change');
  await page.waitForSelector('.toast:has-text("Mentve")');
  let e = await get('/api/events/' + ev);
  assert.equal(e.tts[0].quota, 2, 'a keret elmentődött');
  ok('jegytípus keretének beállítása');

  // két jegy belefér
  await page.click('[data-act=tab][data-id=jel]');
  const addReg = async (name, email, n) => {
    await page.click('[data-act=newreg]');
    await page.fill('#d0n', name);
    await page.fill('#d0email', email);
    await page.fill('#d0tel', '+36301112233');
    await page.selectOption('#d0menu', 'Hagyományos');
    // egy név alá kerül mindenki: csak a létszámot kell növelni
    for (let i = 1; i < n; i++) await page.click('.tqr >> nth=0 >> [data-act=dq][data-s="1"]');
    await page.click('[data-act=dg-save]');
  };
  await addReg('Tóth Anna', 'anna@example.hu', 2);
  await page.waitForSelector('#rtb tr:has-text("Tóth Anna")');
  ok('két jegy a kereten belül');

  // a harmadik már nem
  await page.click('[data-act=newreg]');
  await page.fill('#d0n', 'Kiss Béla');
  await page.fill('#d0email', 'bela@example.hu');
  await page.fill('#d0tel', '+36301112234');
  await page.selectOption('#d0menu', 'Hagyományos');
  assert.equal(await page.locator('.tqr >> nth=0 >> output').textContent(), '0', 'az elfogyott jegy nincs előre kiválasztva');
  assert.equal(await page.locator('.tqr >> nth=0 >> [data-act=dq][data-s="1"]').isDisabled(), true, 'az elfogyott jegy nem növelhető');
  assert.match(await page.locator('.tqr >> nth=0').textContent(), /elfogyott/);
  ok('a keret felett nem választható');
  await page.click('[data-act=x]');

  // a keret feloldása után mehet
  await page.click('[data-act=tab][data-id=beall]');
  await page.click('[data-act=stab][data-id=jegy]');
  const q2 = page.locator('input[data-f$=".quota"]').first();
  await q2.fill('');
  await q2.dispatchEvent('change');
  await page.waitForSelector('.toast:has-text("Mentve")');
  await page.click('[data-act=tab][data-id=jel]');
  await addReg('Kiss Béla', 'bela@example.hu', 1);
  await page.waitForSelector('#rtb tr:has-text("Kiss Béla")');
  await addReg('Nagy Dóra', 'dora@example.hu', 3);
  await page.waitForSelector('#rtb tr:has-text("Nagy Dóra")');
  ok('a keret törlése után újra felvehető');

  // a keret nem vihető a már eladott darabszám alá
  await page.click('[data-act=tab][data-id=beall]');
  await page.click('[data-act=stab][data-id=jegy]');
  const q3 = page.locator('input[data-f$=".quota"]').first();
  await q3.fill('1');
  await q3.dispatchEvent('change');
  await page.waitForSelector('.toast:has-text("kelt el")');
  ok('a keret nem csökkenthető az eladott darab alá');

  // ---------- 2. tömeges műveletek ----------
  await page.click('[data-act=tab][data-id=jel]');
  await page.waitForSelector('#pickall');
  await page.click('#pickall');
  await page.waitForSelector('.bulk');
  let txt = await page.locator('.bulk b').textContent();
  assert.match(txt, /3 jelentkezés/, 'mindhárom kijelölve, kaptam: ' + txt);
  ok('összes kijelölése');

  // egy kijelölés levétele
  await page.click('#rtb tr:has-text("Kiss Béla") .pickcell');
  await page.waitForSelector('.bulk b:has-text("2 jelentkezés")');
  ok('egyedi kijelölés levétele');

  await page.click('[data-act=bulk-cancel]');
  await page.click('[data-act=bulk-cancel-ok]');
  await page.waitForSelector('.toast:has-text("2 jelentkezés lemondva")');
  e = await get('/api/events/' + ev);
  assert.equal(e.regs.filter((r) => r.cancelled).length, 2);
  assert.ok(e.regs.filter((r) => r.cancelled).every((r) => r.guests.every((g) => !g.tb)), 'a lemondottak asztala felszabadult');
  ok('tömeges lemondás');

  await page.click('[data-act=rf][data-id=lemondva]');
  await page.waitForSelector('#pickall');
  await page.click('#pickall');
  await page.click('[data-act=bulk-restore]');
  await page.waitForSelector('.toast:has-text("2 jelentkezés visszaállítva")');
  e = await get('/api/events/' + ev);
  assert.equal(e.regs.filter((r) => r.cancelled).length, 0);
  ok('tömeges visszaállítás');

  // ---------- 3. automatikus ülésrend ----------
  await page.click('[data-act=tab][data-id=ules]');
  await page.waitForSelector('.room');
  // három asztal: 2, 4 és 8 fős
  for (const [nev, db] of [['Bal asztal', '2'], ['Jobb asztal', '4'], ['Nagy asztal', '8']]) {
    await page.click('[data-act=addtable]');
    await page.fill('#tn', nev);
    await page.fill('#tc', db);
    await page.click('[data-act=tbsave]');
    await page.waitForSelector(`.tb[aria-label^="${nev}"]`);
  }
  await page.click('[data-act=autoseat]');
  await page.click('[data-act=autoseat-ok]');
  await page.waitForSelector('.toast:has-text("vendég leültetve")');
  e = await get('/api/events/' + ev);
  const gs = e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests);
  assert.ok(gs.every((g) => g.tb), 'mindenki kapott helyet');
  // a csoportok egyben maradtak
  for (const r of e.regs.filter((x) => !x.cancelled)) {
    const t = new Set(r.guests.map((g) => g.tb));
    assert.equal(t.size, 1, `${r.guests[0].n} csoportja szétszakadt`);
  }
  // az asztalok nincsenek túltöltve
  for (const t of e.tables) {
    const c = gs.filter((g) => g.tb === t.id).length;
    assert.ok(c <= t.seats, `${t.name}: ${c} fő / ${t.seats} hely`);
  }
  ok('automatikus ültetés: mindenki leült, a csoportok egyben');

  // ismételt futtatás nem mozgat semmit
  const before = JSON.stringify(gs.map((g) => [g.id, g.tb]).sort());
  const r2 = await page.evaluate((id) => fetch(`/api/events/${id}/autoseat`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' } }).then((r) => r.json()), ev);
  assert.equal(r2.seated, 0, 'másodszorra nincs mit ültetni');
  e = await get('/api/events/' + ev);
  const after = JSON.stringify(e.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).map((g) => [g.id, g.tb]).sort());
  assert.equal(before, after, 'a második futás nem rendezte át a meglévőt');
  ok('az ültetés nem mozgatja a már leültetetteket');

  // ---------- 3/b. a terem alaprajzának szerkesztése ----------
  await page.reload();
  await page.waitForSelector('#rsvg');
  assert.equal(await page.locator('#rsvg [data-ri]').count(), 4, 'alap alaprajz: színpad, parkett, bejárat, felirat');
  await page.click('[data-act=redit]');
  await page.waitForSelector('.rtools');
  const rb = await page.locator('#rsvg').boundingBox();
  const at = (ux, uy) => ({ x: rb.x + ux / 1600 * rb.width, y: rb.y + uy / 1000 * rb.height });
  const rdrag = async (a, c) => { const A = at(...a), C = at(...c); await page.mouse.move(A.x, A.y); await page.mouse.down(); await page.mouse.move(C.x, C.y, { steps: 6 }); await page.mouse.up(); };
  const room = async () => { await page.waitForTimeout(900); return (await get('/api/events/' + ev)).room; };
  await page.click('[data-act=rtool][data-id=rect]');
  await rdrag([100, 140], [300, 300]);
  await page.fill('#rlabel', 'Ruhatár'); await page.locator('#rlabel').blur();
  await page.click('[data-act=rtool][data-id=arrow]');
  await rdrag([1200, 900], [1000, 700]);
  await page.click('[data-act=rtool][data-id=text]');
  await rdrag([800, 300], [800, 300]);
  let rm = await room();
  assert.equal(rm.items.length, 7, 'három új elem: ' + rm.items.map((i) => i.t).join(','));
  assert.ok(rm.items.some((i) => i.t === 'rect' && i.label === 'Ruhatár'));
  assert.ok(rm.items.some((i) => i.t === 'line' && i.a === 1));
  ok('alakzat, nyíl és felirat rajzolása, automatikus mentés');
  await page.click('[data-act=rtool][data-id=sel]');
  await rdrag([200, 220], [400, 420]);
  await page.fill('[data-rp=rot]', '30'); await page.locator('[data-rp=rot]').dispatchEvent('change');
  await page.click('[data-act=rpc][data-k=fill][data-id=green]');
  rm = await room();
  const ruha = rm.items.find((i) => i.label === 'Ruhatár');
  assert.deepEqual([ruha.x, ruha.y, ruha.rot, ruha.fill], [300, 340, 30, 'green']);
  ok('mozgatás, forgatás, kitöltés');
  await page.keyboard.press('Delete');
  await page.waitForTimeout(100);
  assert.equal(await page.locator('#rsvg [data-ri]').count(), 6);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(100);
  assert.equal(await page.locator('#rsvg [data-ri]').count(), 7, 'visszavonás');
  ok('törlés és visszavonás');
  await page.click('[data-act=redit]');
  await page.reload();
  await page.waitForSelector('#rsvg');
  assert.equal(await page.locator('#rsvg [data-ri]').count(), 7, 'újratöltés után is megvan');
  ok('az alaprajz megmarad');

  // ---------- 4. nyomtatható ülésrend ----------
  await page.reload();
  await page.waitForSelector('.room');
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.click('[data-act=print]');
  await page.waitForFunction(() => window.__printed > 0, null, { timeout: 5000 });
  const prn = await page.evaluate(() => document.querySelector('#print').innerHTML);
  assert.ok(prn.includes('Nagy asztal'), 'az asztal neve rajta van a nyomtatáson');
  assert.ok(prn.includes('Tóth Anna'), 'a vendég neve rajta van');
  assert.ok(prn.includes('pr-card'), 'asztalkártyák is készültek');
  // sötét témában is olvasható marad (fekete betű fehér lapon)
  await page.evaluate(() => window.nyitanyTheme.set('dark'));
  await page.emulateMedia({ media: 'print' });
  const col = await page.evaluate(() => {
    const box = document.querySelector('#print');
    box.hidden = false;
    const td = box.querySelector('td');
    const c = getComputedStyle(td).color, b = getComputedStyle(document.body).backgroundColor;
    return { c, b };
  });
  assert.equal(col.c, 'rgb(0, 0, 0)', 'nyomtatásban fekete a szöveg, kaptam: ' + col.c);
  assert.equal(col.b, 'rgb(255, 255, 255)', 'nyomtatásban fehér a lap, kaptam: ' + col.b);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.nyitanyTheme.set('auto'));
  ok('nyomtatható ülésrend sötét témában is olvasható');

  // ---------- 5. offline beléptetés ----------
  await page.click('[data-act=tab][data-id=belep]');
  await page.waitForSelector('#cq');
  // a vendéglista lementődött a böngészőbe
  const saved = await page.evaluate(() => { const e = window.NYOFF.event(); return e ? e.guests.length : 0; });
  assert.ok(saved >= 6, 'a vendéglista helyben is megvan: ' + saved);
  // ne szivárogjon e-mail cím a helyi listába
  const leak = await page.evaluate(() => JSON.stringify(window.NYOFF.event()).includes('@example.hu'));
  assert.equal(leak, false, 'a helyi lista nem tartalmaz e-mail címet');
  ok('vendéglista helyben, személyes adat nélkül');

  const codes = (await get('/api/events/' + ev)).regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).map((g) => g.code);

  await ctx.setOffline(true);
  await page.fill('#cq', codes[0]);
  await page.press('#cq', 'Enter');
  await page.waitForSelector('.sr-ok:has-text("Beléptetve"), .sr-warn:has-text("Beléptetve")', { timeout: 10000 });
  const d1 = await page.locator('#scanres .sr').textContent();
  assert.match(d1, /offline rögzítve/, 'offline jelzés a kártyán, kaptam: ' + d1);
  await page.fill('#cq', codes[1]);
  await page.press('#cq', 'Enter');
  await page.waitForSelector('.offbar.bad');
  await page.waitForFunction(() => window.NYOFF.pending() === 2, null, { timeout: 10000 });
  let pend = await page.evaluate(() => window.NYOFF.pending());
  assert.equal(pend, 2, 'két beléptetés vár a sorban, kaptam: ' + pend);
  ok('offline beléptetés sorba kerül');

  // ugyanaz a kód másodszor: már bent van, nem kerül újra a sorba
  await page.fill('#cq', codes[0]);
  await page.press('#cq', 'Enter');
  await page.waitForSelector('.sr-warn:has-text("már bent van")');
  pend = await page.evaluate(() => window.NYOFF.pending());
  assert.equal(pend, 2, 'nem duplázódott a sor');
  ok('offline dupla beolvasás jelzése');

  // ismeretlen kód offline is felismerhető
  await page.fill('#cq', 'NY-XXXXX-9');
  await page.press('#cq', 'Enter');
  await page.waitForSelector('.sr-bad:has-text("Ismeretlen kód")');
  ok('ismeretlen kód offline');

  // offline újratöltés: a service worker kiszolgálja a felületet
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#cq', { timeout: 15000 });
  const offTitle = await page.locator('.offbar b').textContent();
  assert.match(offTitle, /Offline mód/, 'offline módban indult, kaptam: ' + offTitle);
  pend = await page.evaluate(() => window.NYOFF.pending());
  assert.equal(pend, 2, 'a sor túlélte az újratöltést');
  const stillIn = await page.locator('#ckres').textContent();
  assert.match(stillIn, /Beléptetve/, 'a helyben beléptetettek látszanak');
  await page.screenshot({ path: SHOTS + '/offline.png' });
  ok('offline újratöltés után is működik a beléptetés');

  // amíg van sor, kézi kiküldés gomb is van
  assert.ok(await page.locator('[data-act=sync]').count() > 0, 'kézi kiküldés gomb');

  // vissza online: a sor magától kimegy (az "online" eseményre indul a szinkron)
  await ctx.setOffline(false);
  await page.waitForFunction(() => window.NYOFF.pending() === 0, null, { timeout: 30000 });
  e = await get('/api/events/' + ev);
  const inNow = e.regs.flatMap((r) => r.guests).filter((g) => g.in);
  assert.equal(inNow.length, 2, 'a szerveren is két beléptetés van: ' + inNow.length);
  assert.ok(e.log.some((l) => /offline beléptetés szinkronizálva/.test(l.x)), 'a napló rögzítette a szinkronizálást');
  ok('a sor kiküldése a szerverre');

  // ugyanaz a köteg kétszer: nincs hamis "már bent van"
  const ops = inNow.map((g, i) => ({ op: 'teszt-ismetles-' + i, code: g.code, at: Date.now() }));
  const first = await page.evaluate(([id, ops]) => fetch(`/api/events/${id}/checkin-batch`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: JSON.stringify({ ops }) }).then((r) => r.json()), [ev, ops]);
  const second = await page.evaluate(([id, ops]) => fetch(`/api/events/${id}/checkin-batch`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: JSON.stringify({ ops }) }).then((r) => r.json()), [ev, ops]);
  // ezek már bent voltak, tehát "already" – de a MÁSODIK küldés ugyanazt adja, nem romlik el
  assert.deepEqual(first.results.map((r) => r.status), second.results.map((r) => r.status), 'a megismételt köteg ugyanazt adja');
  ok('a köteg újraküldése nem ad más eredményt');

  // friss kód: első küldés ok, a megismételt ugyanazzal az op-azonosítóval szintén ok
  const freshCode = codes.find((c) => !inNow.some((g) => g.code === c));
  const op = { op: 'teszt-egyedi-1', code: freshCode, at: Date.now() };
  const a1 = await page.evaluate(([id, op]) => fetch(`/api/events/${id}/checkin-batch`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: JSON.stringify({ ops: [op] }) }).then((r) => r.json()), [ev, op]);
  const a2 = await page.evaluate(([id, op]) => fetch(`/api/events/${id}/checkin-batch`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: JSON.stringify({ ops: [op] }) }).then((r) => r.json()), [ev, op]);
  assert.equal(a1.results[0].status, 'ok');
  assert.equal(a2.results[0].status, 'ok', 'ugyanaz a művelet megismételve nem lesz "már bent van"');
  ok('az elveszett válasz miatti újraküldés nem ad hamis duplikátumot');

  // a frissítés után a service worker az új kódot szolgálja ki
  await page.reload();
  await page.waitForSelector('#cq');
  const fresh = await page.evaluate(() => !!window.NYOFF);
  assert.ok(fresh, 'online újratöltés után is ép a felület');
  ok('online újratöltés');

  // ---------- 6. offline élethelyzetek ----------
  // friss böngésző: belépés, majd offline újratöltés online újratöltés NÉLKÜL
  const ctx2 = await browser.newContext({ viewport: { width: 420, height: 880 }, locale: 'hu-HU' });
  await ctx2.route(/cdnjs|jsdelivr|fonts\.g/, (r) => r.abort());
  const ph = await ctx2.newPage();
  ph.on('pageerror', (e) => errors.push('telefon: ' + e.message));
  await ph.goto(BASE);
  await ph.fill('#le', 'admin@example.hu');
  await ph.fill('#lp', 'titkos-jelszo-1');
  await ph.click('#lf button[type=submit]');
  await ph.waitForSelector('.rail');
  await ph.goto(`${BASE}/#esemeny-${ev}-belep`);
  await ph.waitForSelector('#cq');
  await ph.waitForFunction(() => window.NYOFF && window.NYOFF.event() && window.NYOFF.event().guests.length > 0, null, { timeout: 10000 });
  await ctx2.setOffline(true);
  await ph.reload({ waitUntil: 'domcontentloaded' });
  await ph.waitForSelector('#cq', { timeout: 20000 });
  assert.match(await ph.locator('.offbar b').textContent(), /Offline mód/, 'belépés után offline újraindul');
  ok('belépés után közvetlenül is működik az offline újratöltés');

  // offline módban nincs olyan gomb, ami hálózat nélkül úgysem működne
  assert.equal(await ph.locator('[data-act=export]').count(), 0, 'offline nincs Excel export');
  assert.equal(await ph.locator('[data-act=users]').count(), 0, 'offline nincs Felhasználók menü');
  ok('offline módban csak a beléptetés érhető el');

  // névre keresett beléptetés offline is megy
  const free = codes.filter((c) => !inNow.some((g) => g.code === c) && c !== freshCode);
  assert.ok(free.length, 'maradt még be nem léptetett vendég (ha nem, valahol több beléptetés ment át a kelleténél)');
  const gName = (await get('/api/events/' + ev)).regs.flatMap((r) => r.guests).find((g) => g.code === free[0]).n;
  await ph.fill('#cq', gName);
  await ph.waitForSelector(`#ckres .ckr:has-text("${gName}")`);
  await ph.click('#ckres [data-act=ckin]');
  await ph.waitForFunction(() => window.NYOFF.pending() === 1, null, { timeout: 10000 });
  ok('névre keresve is be lehet léptetni offline');

  // vissza online, de a kötegküldés nem megy át: a háttérfrissítés nem törölheti
  // a helyi "bent van" állapotot, különben ugyanaz a vendég kétszer beléphetne
  await ctx2.route('**/checkin-batch', (r) => r.abort());
  await ctx2.setOffline(false);
  await ph.evaluate(() => fetch('/api/me').catch(() => {}));
  await ph.waitForTimeout(1500);
  await ph.evaluate(() => window.NYOFF.pending());
  // kikényszerítjük a háttérfrissítést
  await ph.evaluate(() => fetch('/api/events/' + location.hash.split('-')[1]).then((r) => r.json()));
  await ph.waitForTimeout(16000);
  let p2 = await ph.evaluate(() => window.NYOFF.pending());
  assert.equal(p2, 1, 'a sor megmaradt a sikertelen szinkron után: ' + p2);
  await ctx2.setOffline(true);
  await ph.fill('#cq', free[0]);
  await ph.press('#cq', 'Enter');
  await ph.waitForSelector('.sr-warn:has-text("már bent van")', { timeout: 10000 });
  p2 = await ph.evaluate(() => window.NYOFF.pending());
  assert.equal(p2, 1, 'nem került újra a sorba: ' + p2);
  ok('a háttérfrissítés nem engedi kétszer beléptetni ugyanazt');

  // a sor eldobása után lehet kilépni
  await ctx2.unroute('**/checkin-batch');
  await ctx2.setOffline(false);
  await ph.waitForFunction(() => window.NYOFF.pending() === 0, null, { timeout: 30000 });
  await ph.click('[data-act=logout]');
  await ph.waitForSelector('#lf', { timeout: 10000 });
  const leftOver = await ph.evaluate(() => { let n = 0; for (let i = 0; i < localStorage.length; i++) if (String(localStorage.key(i)).indexOf('ny-off-ev-') === 0) n++; return n; });
  assert.equal(leftOver, 0, 'kilépéskor törlődött minden helyi vendéglista, maradt: ' + leftOver);
  ok('kilépéskor törlődik a helyi vendéglista');
  await ctx2.close();

  assert.deepEqual(errors, [], 'JS hibák: ' + errors.join(' | '));
  ok('nincs JavaScript hiba');
  await browser.close();
})().catch((e) => { console.error('  ✗', e.message); process.exit(1); });
