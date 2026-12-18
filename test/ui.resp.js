'use strict';
// Reszponzív ellenőrzés: vízszintes kilógás és egymásra csúszó elemek keresése több szélességen.
// Használat:  BASE=http://localhost:3998 SLUG=... node test/ui.resp.js
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:3998';
const SLUG = process.env.SLUG || 'szalagavato-bal-2026';
const SHOTS = process.env.SHOTS || '/tmp/respshots';
const WIDTHS = (process.env.WIDTHS || '360,390,768,1024').split(',').map(Number);

/** A lapon futó vizsgálat: kilógás + átfedés. */
const PROBE = () => {
  const vw = document.documentElement.clientWidth;
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
    (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '');
  /** Igaz, ha valamelyik őse levágja (akkor nem okoz oldalgörgetést). */
  const clipped = (el) => {
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (o.overflowX !== 'visible' || o.overflowY !== 'visible') return name(p);
    }
    return null;
  };
  const vis = [...document.querySelectorAll('body *')].filter((el) => {
    if (!el.getClientRects().length) return false;
    if (el.closest('svg')) return false; // díszítő rajz, nem elrendezés
    const st = getComputedStyle(el);
    return st.visibility !== 'hidden' && st.opacity !== '0';
  });

  // 1) kilógás a nézetből, csak ami tényleg kilátszik
  const over = [], contained = [];
  const reported = new Set();
  for (const el of vis) {
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    const out = Math.round(Math.max(r.right - vw, -r.left));
    if (out <= 2) continue;
    let anc = el.parentElement, dup = false;
    while (anc && anc !== document.body) { if (reported.has(anc)) { dup = true; break; } anc = anc.parentElement; }
    reported.add(el);
    if (dup) continue;
    const c = clipped(el);
    (c ? contained : over).push({ sel: name(el), out, w: Math.round(r.width), in: c });
  }

  // 2) testvérek átfedése (szöveg egymáson)
  const laps = [];
  const boxy = (el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  for (const parent of vis) {
    const st = getComputedStyle(parent);
    if (st.position === 'relative' && parent.querySelector(':scope > [style*="position:absolute"]')) continue;
    const kids = [...parent.children].filter((k) => {
      const ks = getComputedStyle(k);
      // sorban folyó (inline) testvérek ugyanazon a sorhelyen osztoznak: ez nem átfedés
      if (ks.display.startsWith('inline') && ks.display !== 'inline-block' && ks.display !== 'inline-flex' && ks.display !== 'inline-grid') return false;
      // a ragadós sáv szándékosan úszik a tartalom fölé
      if (ks.position === 'sticky') return false;
      return k.getClientRects().length && boxy(k) && ks.position !== 'absolute' && ks.position !== 'fixed' && ks.float === 'none';
    });
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 3 && oy > 3) laps.push({ a: name(kids[i]), b: name(kids[j]), ox: Math.round(ox), oy: Math.round(oy) });
    }
  }

  // 2b) a felső menüszalag gombjai egymásra csúsznak-e (külön nav-okban is)
  const navbtn = [...document.querySelectorAll('.railmid button, .railmain button')].filter((el) => el.getClientRects().length);
  for (let i = 0; i < navbtn.length; i++) for (let j = i + 1; j < navbtn.length; j++) {
    const a = navbtn[i].getBoundingClientRect(), b = navbtn[j].getBoundingClientRect();
    const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (ox > 1 && oy > 1) laps.push({ a: 'menü:' + navbtn[i].textContent.trim().slice(0, 18), b: 'menü:' + navbtn[j].textContent.trim().slice(0, 18), ox: Math.round(ox), oy: Math.round(oy) });
  }

  // 2c) kilógó szöveg: a doboz összenyomódott, de a felirat nem fér bele és kifolyik
  const spill = [];
  for (const el of document.querySelectorAll('button,a,.chip,th,td,label,h1,h2,h3')) {
    if (!el.getClientRects().length || el.closest('svg')) continue;
    const st = getComputedStyle(el);
    if (st.overflowX !== 'visible' || st.textOverflow === 'ellipsis') continue;
    const d = el.scrollWidth - el.clientWidth;
    if (d > 2 && el.clientWidth > 0) spill.push(`${name(el)} +${d}px „${el.textContent.trim().slice(0, 24)}”`);
  }

  // 3) iOS-ráközelítés: 16px alatti beviteli mező
  const small = [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]),select,textarea')]
    .filter((el) => el.getClientRects().length && parseFloat(getComputedStyle(el).fontSize) < 16)
    .map((el) => name(el) + ' ' + getComputedStyle(el).fontSize);

  // 4) túl kicsi koppintható felület
  const tiny = (vw > 760 ? [] : [...document.querySelectorAll('button,a,input[type=checkbox],select')])
    .filter((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width) return false;
      // ha a címke vagy egy kattintható szülő a valódi koppintófelület, az számít
      if (el.closest('label')) return false;
      const host = el.parentElement && el.parentElement.closest('[data-act]');
      if (host && host !== el) { const h = host.getBoundingClientRect(); if (h.height >= 30 && h.width >= 30) return false; }
      return r.height < 24 || r.width < 20;
    })
    .map((el) => name(el) + ` ${Math.round(el.getBoundingClientRect().width)}×${Math.round(el.getBoundingClientRect().height)}`);

  // 4b) nyitott párbeszéd: a fő műveletgomb legyen elérhető görgetés nélkül
  const dlg = [];
  const mp = document.querySelector('.ov .mp');
  if (mp) {
    const act = [...mp.querySelectorAll('.mf button,.mf .btn')].pop();
    if (!act) dlg.push('a párbeszédnek nincs műveletgombja');
    else {
      const r = act.getBoundingClientRect();
      if (r.bottom > window.innerHeight + 1 || r.top < 0) dlg.push(`a párbeszéd „${act.textContent.trim().slice(0, 20)}” gombja nem látszik (top=${Math.round(r.top)}, bottom=${Math.round(r.bottom)}, vh=${window.innerHeight})`);
    }
  }

  // 5) oldalra görgő táblázat: a jobb szélső műveletgomb kilóg a látóterből
  const sideways = [...document.querySelectorAll('.scroll')]
    .filter((el) => el.scrollWidth - el.clientWidth > 4)
    .map((el) => `${name(el.querySelector('table') || el)} +${el.scrollWidth - el.clientWidth}px`);

  return { vw, dlg, spill: [...new Set(spill)].slice(0, 6), docScroll: document.documentElement.scrollWidth - vw, over, contained: contained.slice(0, 6), laps: laps.slice(0, 8), small: [...new Set(small)].slice(0, 6), tiny: [...new Set(tiny)].slice(0, 6), sideways: sideways.slice(0, 4) };
};

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  let bad = 0, checks = 0;
  const log = [];

  for (const w of WIDTHS) {
    const H = w < 760 ? 664 : 800; // mobil Safari ennyi magasat ad egy 390-es telefonon
    const ctx = await browser.newContext({ viewport: { width: w, height: H }, locale: 'hu-HU', hasTouch: w < 760, isMobile: false });
    await ctx.route(/cdnjs|jsdelivr|fonts\.g/, (r) => r.abort());
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => { errs.push(e.message); console.log('    [JS hiba] ' + e.message); });

    const check = async (label) => {
      checks++;
      await page.waitForTimeout(280);
      const r = await page.evaluate(PROBE);
      const file = `${SHOTS}/${w}-${label.replace(/[^a-z0-9]+/gi, '_')}.png`;
      await page.screenshot({ path: file, fullPage: true });
      const lines = [];
      if (r.docScroll > 2) lines.push(`oldalgörgetés +${r.docScroll}px`);
      for (const o of r.over) lines.push(`kilóg +${o.out}px  ${o.sel} (w=${o.w})`);
      for (const l of r.laps) lines.push(`átfedés ${l.ox}×${l.oy}px  ${l.a}  ⨯  ${l.b}`);
      for (const t of r.spill) lines.push(`kifolyó felirat  ${t}`);
      if (w <= 600) for (const s of r.small) lines.push(`kis betű (iOS ráközelít)  ${s}`);
      for (const t of r.tiny) lines.push(`apró koppintófelület  ${t}`);
      for (const t of r.sideways) lines.push(`oldalra görgő táblázat  ${t}`);
      for (const t of r.dlg) lines.push(t);
      if (lines.length) { bad++; console.log(`✗ ${w}px ${label}`); for (const l of lines) console.log('    ' + l); log.push({ w, label, lines }); }
      else console.log(`✓ ${w}px ${label}`);
    };

    await page.goto(BASE + '/j/' + SLUG);
    await page.waitForSelector('.jbody');
    await check('nyilvanos-jelentkezes');

    await page.goto(BASE);
    await page.waitForSelector('#le');
    await check('belepes');
    await page.fill('#le', 'admin@example.hu');
    await page.fill('#lp', 'titkos-jelszo-1');
    await page.click('#lf button[type=submit]');
    await page.waitForSelector('text=Események');
    await check('esemenyek');

    await page.click('[data-act=users]');
    await page.waitForTimeout(400);
    await check('felhasznalok');

    await page.click('[data-act=home]');
    await page.waitForTimeout(300);
    await page.locator('.evc [data-act=openev]').first().click();
    await page.waitForSelector('[data-act=tab]');
    for (const [id, nev] of [['attekintes', 'attekintes'], ['jel', 'jelentkezesek'], ['ules', 'ulesrend'], ['belep', 'belepteto'], ['ruhatar', 'ruhatar'], ['kivetito', 'kivetito'], ['szavazas', 'szavazas'], ['fajl', 'fajltar'], ['email', 'email'], ['naplo', 'naplo'], ['beall', 'beallitasok']]) {
      const b = page.locator(`[data-act=tab][data-id=${id}]`);
      if (!(await b.count())) { console.log(`  (nincs fül: ${id})`); continue; }
      await b.first().click();
      await check('ev-' + nev);
      if (id === 'ules') {
        await page.click('[data-act=smode][data-id=graf]');
        await check('ev-ulesrend-grafikus');
        await page.click('[data-act=smode][data-id=lista]');
        await check('ev-ulesrend-lista');
      }
    }

    // fájltár: kijelölés rácsban és listában
    await page.locator('[data-act=tab][data-id=fajl]').first().click();
    const fck = page.locator('.ftile:not(.dir) .fsel input');
    if (await fck.count()) {
      await fck.first().click();
      await check('fajltar-kijeloles');
      await page.click('[data-act=fviewm][data-id=list]');
      await check('fajltar-kijeloles-lista');
      await page.click('[data-act=fselnone]');
      await page.click('[data-act=fviewm][data-id=grid]');
      await page.waitForTimeout(200);
    }

    // jelentkezések: kijelölősáv és a részletek modál
    await page.locator('[data-act=tab][data-id=jel]').first().click();
    await page.waitForTimeout(300);
    const pick = page.locator('#rtb .pickcell').first();
    if (await pick.count()) {
      await pick.click();
      await check('tomeges-sav');
      await page.locator('[data-act=bulk-all]').first().click();
      await check('tomeges-mind');
      await page.locator('[data-act=bulk-none]').first().click();
      await page.waitForTimeout(200);
    }
    const row = page.locator('#rtb tr[data-act=openreg]').first();
    if (await row.count()) {
      await row.locator('td.cardh, td.mono').first().click();
      await page.waitForSelector('.ov');
      await check('modal-jelentkezes');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }
    const nr = page.locator('[data-act=newreg]');
    if (await nr.count()) { await nr.first().click(); await page.waitForSelector('.ov'); await check('modal-uj-jelentkezes'); await page.keyboard.press('Escape'); }

    // beléptetés kézi kóddal: a válasz legyen látható
    await page.locator('[data-act=tab][data-id=belep]').first().click();
    await page.waitForTimeout(350);
    const cq = page.locator('#cq');
    if (await cq.count()) {
      await cq.fill('Szabó');
      await page.waitForTimeout(350);
      // Fontos sorrend: előbb kattintunk, és csak utána készítünk képet. A teljes oldalas
      // képkészítés átrendezi a lapot (a kamera magassága vh-ban van), és a rá következő
      // kattintás mellémehet — ez a mérés hibája lenne, nem az alkalmazásé.
      // 1) névre keresve a beléptetés visszajelzése buborékban jön: legyen a képen
      const go = page.locator('#ckres [data-act=ckin]').first();
      if (await go.count()) {
        await go.click();
        await page.waitForSelector('.toast');
        await check('belepteto-nevre-keresve');
        const t = await page.evaluate(() => {
          const el = document.querySelector('.toast');
          if (!el) return 'nincs visszajelzés';
          const r = el.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= window.innerHeight + 1 && r.left >= -1 && r.right <= window.innerWidth + 1 ? '' : 'a visszajelzés a nézeten kívül';
        });
        checks++;
        if (t) { bad++; console.log(`✗ ${w}px belepteto-valasz-lathato\n    ${t}`); log.push({ w, label: 'belepteto-valasz-lathato', lines: [t] }); }
        else console.log(`✓ ${w}px belepteto-valasz-lathato`);
      }
      // 1b) kóddal beléptetve a válasz a kamera alatt jelenik meg: legyen teljesen a képen
      const code = await page.evaluate(async () => {
        const r = await fetch('/api/events/' + location.hash.split('-')[1]);
        const e = await r.json();
        const g = e.regs.flatMap((x) => (x.cancelled ? [] : x.guests)).find((x) => !x.in);
        return g ? g.code : null;
      });
      if (code) {
        await cq.fill(code);
        await page.press('#cq', 'Enter');
        await page.waitForSelector('#scanres .sr');
        await page.waitForTimeout(1200); // a lágy görgetés fusson le
        await check('belepteto-kodos-valasz');
        checks++;
        const srv = await page.evaluate(() => {
          const el = document.querySelector('#scanres .sr');
          if (!el) return 'nincs beolvasási válasz';
          const r = el.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= window.innerHeight + 1 ? '' : `a kódos beléptetés válasza nem látszik (top=${Math.round(r.top)}, bottom=${Math.round(r.bottom)}, vh=${window.innerHeight})`;
        });
        if (srv) { bad++; console.log(`✗ ${w}px kodos-valasz-lathato\n    ${srv}`); log.push({ w, label: 'kodos-valasz-lathato', lines: [srv] }); }
        else console.log(`✓ ${w}px kodos-valasz-lathato`);
      }

      // 1c) offline sáv: hálózat nélkül is nézzük meg a beléptető lapot
      if (w <= 600) {
        await ctx.setOffline(true);
        const code2 = await page.evaluate(() => {
          const ev = window.NYOFF && window.NYOFF.event();
          const g = ev && Array.isArray(ev.guests) ? ev.guests.find((x) => !x.in && !x.c) : null;
          return g ? g.code : null;
        });
        if (code2) {
          await cq.fill(code2);
          await page.press('#cq', 'Enter');
          await page.waitForFunction(() => window.NYOFF && window.NYOFF.pending() > 0, null, { timeout: 15000 }).catch(() => {});
          await page.waitForTimeout(500);
          await check('belepteto-offline-sav');
        }
        await ctx.setOffline(false);
        await page.waitForTimeout(1200);
      }

      // 2) QR-beolvasás válaszhelye a kamera alatt: ne az első képernyő alá essen
      checks++;
      const sr = await page.evaluate(() => {
        const el = document.getElementById('scanres');
        if (!el) return 'nincs #scanres';
        const top = el.getBoundingClientRect().top + window.scrollY;
        return top < window.innerHeight ? '' : `a beolvasás válaszhelye az első képernyő alatt kezdődik (${Math.round(top)}px > ${window.innerHeight}px)`;
      });
      if (sr) { bad++; console.log(`✗ ${w}px beolvasas-valaszhely\n    ${sr}`); log.push({ w, label: 'beolvasas-valaszhely', lines: [sr] }); }
      else console.log(`✓ ${w}px beolvasas-valaszhely`);
    }

    if (errs.length) { bad++; console.log(`✗ ${w}px JS hiba: ${errs.slice(0, 3).join(' | ')}`); log.push({ w, label: 'js', lines: errs.slice(0, 3) }); }
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(SHOTS + '/report.json', JSON.stringify(log, null, 1));
  console.log(`\n${checks} ellenőrzés, ${bad} gondos. Képek: ${SHOTS}`);
  process.exit(bad ? 1 : 0);
})();
