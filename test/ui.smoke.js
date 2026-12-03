'use strict';
// Böngészős füstteszt (Playwright). A szervernek futnia kell: BASE=http://localhost:3998
const { chromium } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:3998';
const SHOTS = process.env.SHOTS || '/tmp/shots';

(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'hu-HU' });
  await ctx.route(/cdnjs|jsdelivr|fonts\.g/, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  const ok = (n) => console.log('  ✓', n);

  await page.goto(BASE);
  await page.fill('#le', 'admin@example.hu');
  await page.fill('#lp', 'titkos-jelszo-1');
  await page.click('#lf button[type=submit]');
  await page.waitForSelector('text=Események');
  ok('belépés');

  await page.click('[data-act=newev]');
  await page.fill('#nn', 'Jótékonysági bál');
  await page.fill('#nd', '2026-12-20');
  await page.fill('#nv', 'Városháza díszterme');
  await page.click('[data-act=evsave]');
  await page.waitForSelector('h3:has-text("Jegytípusok")');
  ok('esemény létrehozása → Beállítások');

  // jegyár módosítása
  const price = page.locator('input[data-f$=".price"]').first();
  await price.fill('17500');
  await price.dispatchEvent('change');
  await page.waitForSelector('.toast:has-text("Mentve")');
  ok('jegyár mentése');

  await page.click('[data-act=tab][data-id=jel]');
  await page.click('[data-act=newreg]');
  await page.fill('#d0n', 'Szabó Eszter');
  await page.fill('#d0email', 'eszter@example.hu');
  await page.fill('#d0tel', '+36 30 123 4567');
  await page.selectOption('#d0menu', 'Vegetáriánus');
  await page.click('.tqr >> nth=0 >> [data-act=dq][data-s="1"]');
  assert.match(await page.locator('.tqsum').textContent(), /2 fő/);
  await page.click('[data-act=dg-save]');
  await page.waitForSelector('#rtb tr:has-text("Szabó Eszter")');
  ok('jelentkezés felvétele a felületen');

  await page.click('#rtb [data-act=pay]');
  await page.click('[data-act=paysave]');
  await page.waitForSelector('#rtb .b-fizetve');
  ok('befizetés rögzítése → Fizetve');
  await page.screenshot({ path: SHOTS + '/1-jelentkezesek.png' });

  await page.click('[data-act=tab][data-id=ules]');
  await page.click('.gh');
  await page.click('.tb >> nth=1');
  await page.waitForSelector('text=Mindenki helyet kapott');
  ok('csoport leültetése kattintással');
  // asztal húzása
  const tb = page.locator('.tb').nth(2), box = await tb.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.mouse.move(box.x + 160, box.y + 40, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(400);
  await page.screenshot({ path: SHOTS + '/2-ulesrend.png' });
  await page.click('[data-act=smode][data-id=lista]');
  await page.waitForSelector('.tcard');
  ok('lista nézet');

  await page.click('[data-act=tab][data-id=belep]');
  const code = await page.evaluate(async () => { const r = await fetch('/api/events/' + location.hash.split('-')[1]); const e = await r.json(); return e.regs[0].guests[0].code; });
  await page.fill('#cq', code.toLowerCase());
  await page.press('#cq', 'Enter');
  await page.waitForSelector('.sr-ok:has-text("Beléptetve: Szabó Eszter")');
  await page.fill('#cq', code);
  await page.press('#cq', 'Enter');
  await page.waitForSelector('.sr-warn:has-text("már bent van")');
  ok('beléptetés kóddal, dupla beléptetés jelzése');
  await page.screenshot({ path: SHOTS + '/3-beleptetes.png' });

  // a sablon a Beállítások E-mail sablonok fülén szerkeszthető, a kiküldés az E-mail lapon
  await page.click('[data-act=tab][data-id=beall]');
  await page.click('[data-act=stab][data-id=mail]');
  await page.click('[data-act=mtpl][data-id=pre]');
  await page.waitForSelector('#mailprev .mail');
  await page.fill('#mbody', 'Szia {név}! Asztal: {asztal}');
  await page.waitForSelector('#mailprev:has-text("Szia Szabó Eszter! Asztal:")');
  await page.locator('#mbody').dispatchEvent('change');
  await page.waitForSelector('.toast:has-text("Sablon mentve")');
  await page.click('[data-act=tab][data-id=email]');
  await page.waitForSelector('#mailprev:has-text("Szia Szabó Eszter! Asztal:")');
  await page.click('[data-act=sendpre]');
  await page.click('[data-act=sendpre-ok]');
  await page.waitForSelector('.toast');
  ok('e-mail előnézet és kiküldés');

  await page.click('[data-act=tab][data-id=attekintes]');
  await page.waitForSelector('h2:has-text("100% befizetve")');
  await page.screenshot({ path: SHOTS + '/4-attekintes.png' });
  ok('áttekintő oldal');

  // nyilvános jelentkezés
  const slug = await page.evaluate(async () => { const r = await fetch('/api/events/' + location.hash.split('-')[1]); return (await r.json()).slug; });
  const pub = await browser.newPage({ viewport: { width: 390, height: 844 } });
  pub.on('pageerror', (e) => errors.push('pub: ' + e.message));
  await pub.goto(`${BASE}/j/${slug}`);
  await pub.waitForSelector('#jf');
  await pub.fill('#g0n', 'Kertész Dóra');
  await pub.click('.tqr >> nth=0 >> [data-q][data-s="1"]');
  assert.match(await pub.locator('.tqsum').textContent(), /2 fő/);
  await pub.fill('#g0email', 'dora@example.hu');
  await pub.fill('#g0tel', '06301112233');
  await pub.selectOption('#g0menu', 'Gluténmentes');
  await pub.click('#jf button[type=submit]');
  await pub.waitForSelector('.err:has-text("hozzájárulás")');
  await pub.check('#cons');
  await pub.click('#jf button[type=submit]');
  await pub.waitForSelector('.done:has-text("dora@example.hu")');
  await pub.screenshot({ path: SHOTS + '/5-nyilvanos.png', fullPage: true });
  ok('nyilvános jelentkezés mobilon');

  await page.click('[data-act=tab][data-id=jel]');
  await page.click('[data-act=reload]').catch(() => {});
  await page.reload();
  await page.waitForSelector('#rtb tr:has-text("Kertész Dóra")');
  ok('a nyilvános jelentkezés megjelenik a listában');

  // mobil nézet
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('[data-act=tab][data-id=ules]');
  await page.click('[data-act=smode][data-id=graf]');
  await page.screenshot({ path: SHOTS + '/6-mobil-ulesrend.png' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, 'vízszintes görgetés mobilon: ' + overflow);
  ok('mobilon nincs vízszintes kilógás');

  // telefonon eseményen belül csak a vissza-gomb látszik; a Felhasználók az eseménylistáról érhető el
  await page.click('.railmain [data-act=home]');
  await page.click('.railmain [data-act=users]');
  await page.waitForSelector('h1:has-text("Felhasználók")');
  ok('felhasználók oldal');

  assert.deepEqual(errors, [], 'JS hibák: ' + errors.join(' | '));
  ok('nincs JavaScript hiba');
  await browser.close();
})().catch((e) => { console.error('  ✗', e.message); process.exit(1); });
