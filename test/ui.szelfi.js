'use strict';
// Böngészős teszt a szelfi-automatára (Playwright, a Chromium beépített álkamerájával).
// A szervernek futnia kell: BASE=http://localhost:3998 node test/ui.szelfi.js
const { chromium } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:3998';
const SHOTS = process.env.SHOTS || '/tmp/shots';

(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true });
  const ok = (n) => console.log('  ✓', n);
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream=device-count=2'] });
  const errors = [];
  const open = async (opts) => {
    const c = await browser.newContext({ locale: 'hu-HU', viewport: { width: 1280, height: 800 }, ...opts });
    await c.route(/cdnjs|jsdelivr|fonts\.g/, (r) => r.abort());
    const p = await c.newPage();
    p.on('pageerror', (x) => errors.push(x.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
    return p;
  };
  const page = await open();
  const call = (m, p, b) => page.evaluate(async ([m, p, b]) => { const r = await fetch(p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: b ? JSON.stringify(b) : undefined }); return r.json(); }, [m, p, b]);
  await page.goto(BASE);
  await page.fill('#le', 'admin@example.hu'); await page.fill('#lp', 'titkos-jelszo-1'); await page.click('#lf button[type=submit]');
  await page.waitForSelector('text=Események');
  const { id: eid } = await call('POST', '/api/events', { name: 'Szelfi bál ' + Date.now().toString(36), date: '2027-03-20', venue: 'Vigadó', cap: 80 });

  // --- link létrehozása
  await page.goto(`${BASE}/#esemeny-${eid}-szelfi`); await page.reload();
  await page.click('[data-act=bthtok]');
  const link = (await page.textContent('.burl')).trim();
  assert.match(link, /\/foto\/[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  await page.waitForSelector('text=Még egy gép sem nyitotta meg a linket');
  ok('admin: automatalink létrehozása');

  // --- képtervező
  await page.click('[data-act=bthedit]');
  await page.waitForSelector('#boothed canvas');
  await page.click('#boothed [data-ed=addText]');
  await page.fill('#boothed textarea', 'Boldog bált!');
  await page.click('#boothed [data-emoji="🎉"]');
  await page.setInputFiles('#boothed .bimgf', 'public/icon-192.png');
  await page.waitForSelector('.toast >> text=Kép hozzáadva');
  // húzás az egérrel: a kijelölt kép elmozdul
  const box = await page.locator('#boothed canvas').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2 + 60, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(16000); // a lap közben időzítve frissülne
  assert.ok(await page.locator('#boothed canvas').isVisible(), 'a tervező nyitva marad');
  await page.screenshot({ path: `${SHOTS}/szelfi-tervezo.png` });
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+y');
  await page.click('#boothed [data-be=save]');
  await page.waitForSelector('#boothed', { state: 'detached' });
  const ds = (await call('GET', '/api/events/' + eid)).booth.designs.grid4.elements;
  assert.ok(ds.some((x) => x.text === 'Boldog bált!') && ds.some((x) => x.char === '🎉'));
  const im = ds.find((x) => x.type === 'image'); assert.ok(im && im.cx > 950, 'a húzás elmentve: ' + JSON.stringify(im));
  ok('képtervező: szöveg, matrica, saját kép, húzás, mentés; a lap frissülése nem zárja be');

  // --- beállítások
  await page.fill('[data-f="bth.countdown"]', '1'); await page.press('[data-f="bth.countdown"]', 'Tab');
  await page.waitForSelector('.toast >> text=Mentve');
  await page.fill('[data-f="bth.title"]', 'Mosolyt kérünk!'); await page.press('[data-f="bth.title"]', 'Tab');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/szelfi-admin.png`, fullPage: true });

  // --- az automata (külön, be nem jelentkezett böngésző)
  const booth = await open({ permissions: ['camera'] });
  await booth.goto(link.toLowerCase().replace(/^.*\/foto/, BASE + '/foto'));
  await booth.waitForSelector('#idle:not(.hidden)');
  assert.equal(await booth.textContent('#idleTitle'), 'Mosolyt kérünk!');
  assert.equal(await booth.locator('text=Beállítások').count(), 0);
  await booth.waitForFunction(() => document.querySelector('#video').videoWidth > 0);
  await booth.screenshot({ path: `${SHOTS}/szelfi-kezdo.png` });
  // a hangok tényleg szólnak, és nem torzítanak (hangszóró nélkül, számított hullámformán)
  const peaks = await booth.evaluate(async () => { const o = {}; for (const n of ['tap', 'tick', 'last', 'shutter', 'done', 'cancel']) { const c = new OfflineAudioContext(1, 48000, 48000); window.NYBOOTH.soundOn(c, n, 'hangos'); o[n] = Math.max(...(await c.startRendering()).getChannelData(0).map(Math.abs)); } return o; });
  for (const [n, v] of Object.entries(peaks)) assert.ok(v > 0.1 && v <= 1, `${n}: ${v}`);
  // mikor szólal meg melyik hang
  await booth.evaluate(() => { window.snd = []; const N = window.AudioContext.prototype, r = N.createOscillator; N.createOscillator = function () { window.snd.push(this.state); return r.call(this); }; });
  await booth.click('#idle');
  assert.equal(await booth.locator('.type').count(), 3);
  await booth.waitForTimeout(300);
  await booth.screenshot({ path: `${SHOTS}/szelfi-valaszto.png` });
  await booth.click('#chooseBack'); await booth.waitForSelector('#idle:not(.hidden)');
  // egyetlen gombbal: az első nyomás a választót nyitja, a második az előre kijelölt típust (4 kép) indítja
  await booth.keyboard.press('Enter'); await booth.waitForSelector('#choose:not(.hidden)'); await booth.keyboard.press('Enter');
  await booth.waitForSelector('#countWrap:not(.hidden)');
  assert.match(await booth.textContent('#shotInfo'), /\/ 4/);
  await booth.waitForSelector('#qrCode img', { timeout: 30000 });
  await booth.waitForTimeout(400);
  await booth.screenshot({ path: `${SHOTS}/szelfi-kesz.png` });
  const snd = await booth.evaluate(() => window.snd);
  // 2 koppintás (választó kétszer) + 4 × 1 másodperc + 4 hangból álló dallam
  assert.equal(snd.length, 10, snd.join()); assert.equal(snd.at(-1), 'running', 'a böngésző engedi a hangot');
  let e = await call('GET', '/api/events/' + eid);
  const dir = e.folders.find((f) => f.name === 'Szelfik');
  assert.equal(e.files.filter((f) => f.dir === dir.id && /^szelfi_\d{8}_\d{6}\.jpg$/.test(f.name)).length, 1);
  ok('automata: fotózás, QR-kód, a kép a Szelfik mappában');

  // --- a QR-kód tényleg a vendég képére visz (a beléptető olvasójával dekódolva)
  await booth.addScriptTag({ url: '/vendor/jsQR.js' });
  const url = await booth.evaluate(async () => { const i = document.querySelector('#qrCode img'); await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return window.jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height).data; });
  const phone = await open({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  await phone.goto(url);
  await phone.waitForFunction(() => { const i = document.querySelector('#v img'); return i && i.naturalWidth === 1800; });
  const [dl] = await Promise.all([phone.waitForEvent('download'), phone.click('text=Letöltés')]);
  assert.match(dl.suggestedFilename(), /^szelfi.*\.jpg$/);
  await phone.screenshot({ path: `${SHOTS}/szelfi-vendeg.png`, fullPage: true });
  ok('vendég: a QR-kód a képet nyitja meg, letölthető');

  // --- a fájltárból: QR-kód újra és küldés e-mailben
  await call('POST', `/api/events/${eid}/registrations`, { consent: true, guests: [{ name: 'Szabó Eszter', ticketTypeId: e.tts[0].id, answers: { email: 'eszter@example.hu', tel: '1', menu: 'Hagyományos' } }] });
  await page.reload(); await page.click('[data-act=bthfiles]');
  await page.click('.ftile:not(.dir) .fopen'); await page.click('.pva [data-act=sfqr]');
  await page.waitForFunction(() => { const i = document.querySelector('.sfqr'); return i && i.naturalWidth > 0 && document.querySelector('.sfph').naturalWidth > 0; });
  assert.equal((await page.textContent('.mp .lk code')).trim(), url, 'ugyanaz a link, mint az automatán');
  await page.screenshot({ path: `${SHOTS}/szelfi-fajl-qr.png` });
  await page.click('.mp [data-act=x]');
  await page.click('[data-act=sfmail][data-id=""]');
  await page.click('[data-act=sfsend]'); await page.waitForSelector('#sferr:not([hidden])');
  await page.fill('#sfe', 'eszter@example.hu'); assert.equal(await page.inputValue('#sfn'), 'Szabó Eszter', 'a vendég neve magától kitöltődik');
  await page.check('input[name=sff]'); await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/szelfi-fajl-mail.png` });
  await page.click('[data-act=sfsend]'); await page.waitForSelector('.toast >> text=Kép elküldve');
  await page.waitForTimeout(500);
  const sent = (await call('GET', '/api/events/' + eid)).sent.find((m) => m.tpl === 'szelfi'); assert.deepEqual([sent.to, sent.status], ['eszter@example.hu', 'sent']);
  ok('fájltár: a QR-kód újra megmutatható, a kép e-mailben elküldhető');
  await page.goto(`${BASE}/#esemeny-${eid}-szelfi`); await page.reload();

  // --- hálózat nélkül is megy, és később felkerül (a lap újratöltése után is megvan)
  await booth.click('#doneBtn');
  // --- személyzet: a sarokban lévő fejecske, az automata kódjával a korábbi képek QR-kódja
  await booth.waitForSelector('#staffBtn'); assert.ok(await booth.isVisible('#staffBtn'));
  await booth.click('#staffBtn'); await booth.waitForSelector('#staff:not(.hidden)');
  assert.equal(await booth.isVisible('#choose'), false, 'nem indul el a fotózás');
  for (const k of 'ABCDE') await booth.click(`#keys [data-k="${k}"]`);
  await booth.click('#codeOk'); assert.equal(await booth.textContent('#codeErr'), 'Ez nem az automata kódja.');
  const code = new URL(link).pathname.split('/')[2], raw = code.replace('-', '');
  for (const k of raw.slice(0, 7)) await booth.click(`#keys [data-k="${k}"]`);
  await booth.click('#keys [data-k=del]'); assert.equal(await booth.inputValue('#codeIn'), `${raw.slice(0, 5)}-${raw[5]}`, 'gombokkal, törléssel');
  await booth.fill('#codeIn', code.toLowerCase().replace('-', '')); assert.equal(await booth.inputValue('#codeIn'), code.toUpperCase(), 'kötőjel magától, nagybetűvel');
  assert.ok(await booth.isDisabled('#keys [data-k="Ő"]'), 'magyar kiosztás, az ékezetes betű nem nyomható');
  await booth.screenshot({ path: `${SHOTS}/szelfi-szemelyzet-kod.png` });
  await booth.click('#keys [data-k=enter]');
  await booth.waitForFunction(() => { const i = document.querySelector('#galGrid img'); return i && i.complete && i.naturalWidth > 0; });
  assert.equal(await booth.locator('#galGrid [data-id]').count(), 1, 'csak a kész kép, az egyes felvételek nem');
  await booth.screenshot({ path: `${SHOTS}/szelfi-szemelyzet-kepek.png` });
  await booth.click('#galGrid [data-id]'); await booth.waitForSelector('#oneQr img');
  const url2 = await booth.evaluate(async () => { const i = document.querySelector('#oneQr img'); await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return window.jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height).data; });
  assert.equal(url2, url, 'ugyanaz a link, mint a fotózás után');
  await booth.waitForTimeout(300); await booth.screenshot({ path: `${SHOTS}/szelfi-szemelyzet-qr.png` });
  await booth.evaluate(() => document.fullscreenElement && document.exitFullscreen()); await booth.waitForTimeout(500);
  await booth.setViewportSize({ width: 800, height: 1200 }); await booth.waitForTimeout(300);
  assert.ok(await booth.evaluate(() => [...document.querySelectorAll('#galOne .shown, #oneBack')].every((x) => { const r = x.getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth; })), 'álló képernyőn is elfér');
  await booth.screenshot({ path: `${SHOTS}/szelfi-szemelyzet-qr-allo.png` });
  await booth.click('#oneBack'); await booth.click('#galExit'); await booth.setViewportSize({ width: 1280, height: 800 });
  await booth.waitForSelector('#idle:not(.hidden)');
  assert.equal(await booth.locator('#galGrid img').count(), 0, 'kilépés után nem maradnak képek a lapon');
  ok('személyzet: kóddal belépés, a korábbi kép QR-kódja újra');
  await booth.route('**/photos?*', (r) => r.abort());
  await booth.click('#idle'); await booth.click('[data-type=single]');
  await booth.waitForSelector('#qrText >> text=A képet megőriztük', { timeout: 30000 });
  await booth.reload();
  await booth.waitForSelector('#idle:not(.hidden)');
  await page.waitForTimeout(6000);
  assert.equal((await call('GET', '/api/events/' + eid)).booth.devs[0].pending, 1, 'az admin látja, hogy egy kép vár');
  await booth.unroute('**/photos?*');
  for (let i = 0; i < 20 && (await call('GET', '/api/events/' + eid)).booth.count < 2; i++) await page.waitForTimeout(1000);
  assert.equal((await call('GET', '/api/events/' + eid)).booth.count, 2);
  ok('automata: kiesett hálózatnál a kép a gépen vár, majd magától felkerül');

  // --- kamera és elrendezés az adminból, próbanyomtatás
  await booth.evaluate(() => { window.printed = 0; window.print = () => { window.printed++; }; });
  await page.reload(); await page.waitForSelector('.bdev select');
  const cams = await page.locator('.bdev option').allTextContents(); assert.equal(cams.length, 3, cams.join());
  const other = (await call('GET', '/api/events/' + eid)).booth.devs[0].now === cams[1] ? cams[2] : cams[1];
  await page.selectOption('.bdev select', other);
  await page.waitForSelector('.toast >> text=Kamera kiválasztva');
  await booth.waitForFunction((l) => document.querySelector('#video').srcObject?.getVideoTracks()[0]?.label === l, other, { timeout: 15000 });
  await page.selectOption('[data-f="bth.layout"]', 'strip');
  await page.waitForSelector('.toast >> text=Mentve');
  await booth.waitForFunction(() => document.querySelector('#pageStyle').textContent.includes('4in 6in'), null, { timeout: 15000 });
  await page.click('[data-act=bthprint]');
  await booth.waitForFunction(() => window.printed === 1, null, { timeout: 15000 });
  // csak a csík marad bekapcsolva: nincs választó
  await page.uncheck('[data-f="bth.types"][value=single]'); await page.waitForTimeout(1000);
  await page.uncheck('[data-f="bth.types"][value=grid4]'); await page.waitForTimeout(7000);
  await booth.click('#idle');
  assert.ok(await booth.locator('#choose').isHidden());
  await booth.waitForSelector('#qrCode img', { timeout: 30000 });
  assert.equal(await booth.evaluate(() => document.querySelector('#reviewImg').naturalWidth), 1200, 'csík: két példány egymás mellett');
  await booth.waitForTimeout(400);
  await booth.screenshot({ path: `${SHOTS}/szelfi-csik.png` });
  await booth.evaluate(() => document.fullscreenElement && document.exitFullscreen()); await booth.waitForTimeout(500);
  await booth.setViewportSize({ width: 800, height: 1200 });
  await booth.screenshot({ path: `${SHOTS}/szelfi-allo.png` });
  ok('admin: kamera, elrendezés és próbanyomtatás az automatán is életbe lép');

  await page.check('[data-f="bth.types"][value=single]'); await page.waitForTimeout(1000);
  await page.check('[data-f="bth.types"][value=grid4]'); await page.waitForTimeout(6000);
  await booth.click('#doneBtn'); await booth.waitForTimeout(500); await booth.click('#idle'); await booth.waitForSelector('#choose:not(.hidden)'); await booth.waitForTimeout(300);
  await booth.screenshot({ path: `${SHOTS}/szelfi-valaszto-allo.png` });
  ok('típusválasztás: mindhárom, egy típusnál nincs választó, egy gombbal is megy');

  // --- saját képtípus: létrehozás, terv, választás, fotózás, törlés
  await booth.click('#chooseBack');
  const addType = async (name, paper, shots) => {
    await page.click('[data-act=bthtnew]'); await page.fill('#btn', name); await page.selectOption('#btp', paper); await page.selectOption('#bts', String(shots));
    await page.click('[data-act=bthtadd]'); await page.waitForSelector('#boothed canvas');
  };
  await addType('Álló <b>hatos</b>', 'allo', 6);
  assert.match(await page.locator('.blay option:checked').textContent(), /Álló <b>hatos<\/b> \(6 kép, 10×15 álló\)/);
  await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/szelfi-sajat-terv.png` });
  await page.click('#boothed [data-be=save]'); await page.waitForSelector('#boothed', { state: 'detached' });
  await addType('Páros csík', 'csik', 2); await page.click('#boothed [data-be=close]'); await page.waitForSelector('#boothed', { state: 'detached' });
  await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: `${SHOTS}/szelfi-sajat-admin.png`, fullPage: true });
  await page.waitForTimeout(6000);
  await booth.click('#idle'); assert.equal(await booth.locator('.type').count(), 5);
  await booth.waitForTimeout(300); await booth.screenshot({ path: `${SHOTS}/szelfi-sajat-allo.png` });
  await booth.setViewportSize({ width: 1280, height: 800 }); await booth.waitForTimeout(300); await booth.screenshot({ path: `${SHOTS}/szelfi-sajat-fekvo.png` });
  assert.ok(await booth.evaluate(() => [...document.querySelectorAll('.type, #chooseBack')].every((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; })), 'minden kártya kifér');
  await booth.click('.type:has-text("hatos")');
  await booth.waitForSelector('#qrCode img', { timeout: 40000 }); await booth.waitForTimeout(300);
  assert.deepEqual(await booth.evaluate(() => { const i = document.querySelector('#reviewImg'); return [i.naturalWidth, i.naturalHeight]; }), [1200, 1800]);
  await booth.screenshot({ path: `${SHOTS}/szelfi-sajat-kesz.png` });
  await page.click('.btype:has-text("Páros csík") [data-act=bthtedit]'); await page.click('[data-act=bthtdel]'); await page.click('[data-act=bthtdel-ok]');
  await page.waitForSelector('.toast >> text=Képtípus törölve'); await page.waitForFunction(() => document.querySelectorAll('.btype').length === 4);
  await booth.click('#doneBtn'); await booth.waitForTimeout(6000); await booth.click('#idle'); assert.equal(await booth.locator('.type').count(), 4);
  ok('saját képtípus: létrehozás, terv, választás, fotózás, törlés');

  // --- a kész kép: e-mail (beírva és belépőkóddal), kivetítő, törlés
  // az előző lépés a típusválasztót hagyta nyitva
  if (await booth.isVisible('#chooseBack')) await booth.click('#chooseBack');
  await booth.waitForSelector('#idle:not(.hidden)');
  const reg = (await call('GET', '/api/events/' + eid)).regs.find((r) => r.guests[0].n === 'Szabó Eszter');
  const shootOne = async () => {
    await booth.click('#idle'); await booth.click('[data-type=single]');
    await booth.waitForSelector('#qrCode img', { timeout: 30000 });
  };
  const selfieMails = async () => (await call('GET', '/api/events/' + eid)).sent.filter((m) => m.tpl === 'szelfi').map((m) => m.to);
  const count0 = (await call('GET', '/api/events/' + eid)).booth.count;
  const scr = (await call('GET', '/api/events/' + eid)).screen.token || (await call('POST', `/api/events/${eid}/screen/token`)).token;
  await page.waitForTimeout(6000); // az automata a következő jelentkezéskor tudja meg, hogy van kivetítő
  await shootOne();
  await booth.screenshot({ path: `${SHOTS}/szelfi-gombok.png` });
  await booth.click('#mailBtn'); await booth.waitForSelector('#mail:not(.hidden)');
  for (const k of 'anna.kovacs') await booth.click(`#mailKeys [data-k="${k}"]`);
  await booth.click('[data-d="@freemail.hu"]'); await booth.click('[data-d="@gmail.com"]');
  assert.equal(await booth.inputValue('#mailIn'), 'anna.kovacs@gmail.com', 'a domain gomb lecseréli az előzőt');
  await booth.screenshot({ path: `${SHOTS}/szelfi-email.png` });
  await booth.click('#mailOk');
  await booth.waitForSelector('#toast >> text=Elküldtük ide: an•••@gmail.com');
  assert.ok((await selfieMails()).includes('anna.kovacs@gmail.com'));
  assert.ok(await booth.isVisible('#review'), 'a kép képernyőjére tér vissza');
  // beírás közben a billentyűk nem a kép képernyőjét vezérlik
  await booth.click('#mailBtn'); assert.equal(await booth.inputValue('#mailIn'), '', 'az előző cím nem marad ott');
  await booth.keyboard.type('p k'); await booth.keyboard.press('Enter');
  assert.equal(await booth.textContent('#mailErr'), 'Ez még nem teljes e-mail cím.');
  assert.ok(await booth.isVisible('#mail'));
  ok('automata: e-mail beírt címre, domain gombokkal');

  // --- a belépő QR-kódjával: a beolvasó videójára a kód képe kerül
  await booth.click('#scanBtn'); await booth.waitForSelector('#mailScan:not(.hidden)');
  await booth.evaluate(async (src) => {
    const i = new Image(); i.src = src; await i.decode();
    const c = document.createElement('canvas'); c.width = 640; c.height = 480;
    const x = c.getContext('2d');
    window.qrFeed = setInterval(() => { x.fillStyle = '#fff'; x.fillRect(0, 0, 640, 480); x.drawImage(i, 120, 40, 400, 400); }, 100);
    const v = document.querySelector('#scanVideo'); v.srcObject = c.captureStream(10); await v.play();
  }, await require('qrcode').toDataURL(reg.guests[0].code, { width: 400 }));
  await booth.waitForSelector('#toast >> text=Elküldtük ide: Szabó Eszter, es•••@example.hu', { timeout: 15000 });
  await booth.evaluate(() => clearInterval(window.qrFeed));
  assert.equal((await selfieMails()).filter((x) => x === 'eszter@example.hu').length, 2);
  ok('automata: e-mail a belépő QR-kódja alapján');

  // --- kivetítő
  await booth.click('#screenBtn');
  assert.equal(await booth.getAttribute('#screenBtn', 'aria-pressed'), 'true');
  await booth.screenshot({ path: `${SHOTS}/szelfi-kivetitore.png` });
  await page.waitForTimeout(1000);
  assert.equal((await call('GET', `/api/screen/${scr}`)).selfies.length, 1);
  const tv = await open();
  await tv.goto(`${BASE}/kivetito/${scr}?m=udv`);
  await tv.waitForSelector('#ph.on img', { timeout: 20000 });
  await tv.waitForTimeout(1500); await tv.screenshot({ path: `${SHOTS}/szelfi-tv.png` });
  const wall = await open();
  await wall.goto(`${BASE}/kivetito/${scr}?m=kep`);
  await wall.waitForSelector('#ph.on img', { timeout: 10000 });
  assert.equal(await wall.isVisible('.sc-top'), false); assert.equal(await wall.isVisible('.sc-foot'), false);
  await wall.waitForTimeout(1500); await wall.screenshot({ path: `${SHOTS}/szelfi-fal.png` });
  ok('kivetítő: az engedélyezett kép megjelenik az üdvözlő tévén');
  // a kapcsoló után az Enter (USB-gomb) a Kész, nem kapcsolja vissza
  await booth.click('#screenBtn'); await booth.click('#screenBtn');
  await booth.keyboard.press('Enter'); await booth.waitForSelector('#idle:not(.hidden)');
  await page.waitForTimeout(1000);
  assert.equal((await call('GET', `/api/screen/${scr}`)).selfies.length, 1);
  await shootOne(); await booth.click('#screenBtn');
  await page.waitForTimeout(1000);

  // --- törlés
  await booth.click('#delBtn'); await booth.click('#delNo'); assert.ok(await booth.isVisible('#review'));
  await booth.click('#delBtn'); await booth.screenshot({ path: `${SHOTS}/szelfi-torles.png` });
  await booth.click('#delYes'); await booth.waitForSelector('#idle:not(.hidden)');
  await page.waitForTimeout(2000);
  assert.equal((await call('GET', '/api/events/' + eid)).booth.count, count0 + 1);
  assert.equal((await call('GET', `/api/screen/${scr}`)).selfies.length, 1, 'csak a törölt kép került le');
  await tv.close();
  await wall.waitForTimeout(3000);
  assert.equal(await wall.locator('#ph.on img').count(), 1, 'a megmaradt kép látszik tovább');
  await wall.close();
  ok('automata: a törölt kép eltűnik a fájltárból és a kivetítőről; az Enter a kapcsoló után is Kész');

  // --- hálózat nélkül: a cím és a törlés is megvárja a kapcsolatot, újratöltés után is
  await booth.route(/\/api\/booth\/[^/]+\/(photos|mail|delete)/, (r) => r.abort());
  await booth.click('#idle'); await booth.click('[data-type=single]');
  await booth.waitForSelector('#qrText >> text=A képet megőriztük', { timeout: 30000 });
  await booth.click('#mailBtn'); await booth.fill('#mailIn', 'kesobb@example.hu'); await booth.click('#mailOk');
  await booth.waitForSelector('#toast >> text=Elküldjük, amint', { timeout: 12000 });
  await booth.evaluate(() => document.fullscreenElement && document.exitFullscreen()); await booth.waitForTimeout(500);
  await booth.setViewportSize({ width: 800, height: 1200 });
  await booth.screenshot({ path: `${SHOTS}/szelfi-gombok-allo.png` });
  await booth.click('#mailBtn'); await booth.screenshot({ path: `${SHOTS}/szelfi-email-allo.png` }); await booth.click('#mailBack');
  await booth.setViewportSize({ width: 1280, height: 800 });
  await booth.reload(); await booth.waitForSelector('#idle:not(.hidden)');
  await booth.unroute(/\/api\/booth\/[^/]+\/(photos|mail|delete)/);
  for (let i = 0; i < 20 && !(await selfieMails()).includes('kesobb@example.hu'); i++) await page.waitForTimeout(1000);
  assert.ok((await selfieMails()).includes('kesobb@example.hu'));
  assert.equal(await booth.evaluate(() => localStorage.getItem('ny-booth-acts')), '[]', 'a cím nem marad a gépen');
  ok('automata: hálózat nélkül beírt cím később megkapja a képet');

  // --- megszüntetés (a nyitott választóból is leáll)
  await page.click('[data-act=bthoff]'); await page.click('[data-act=bthoff-ok]');
  await booth.waitForSelector('#error >> text=megszűnt', { timeout: 15000 });
  ok('a megszüntetett link leállítja az automatát');

  await page.setViewportSize({ width: 390, height: 844 }); await page.reload(); await page.waitForSelector('#bprev');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'mobilon nem lóg ki');
  await page.screenshot({ path: `${SHOTS}/szelfi-admin-mobil.png`, fullPage: true });
  await page.click('[data-act=bthedit]'); await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/szelfi-tervezo-mobil.png` });
  assert.deepEqual(errors, [], 'JavaScript hibák: ' + errors.join(' | '));
  ok('mobilnézet, nincs JavaScript hiba');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
