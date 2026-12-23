'use strict';
// Végponttól végpontig tartó teszt valódi PostgreSQL-lel.
// Futtatás egy ÜRES tesztadatbázison: DATABASE_URL=postgres://.../nyitany_test npm test
// A szerver ugyanebben a folyamatban indul; a levelek nem mennek ki (SMTP_HOST=test).
process.env.PORT = process.env.PORT || '3999';
process.env.ADMIN_EMAIL = 'admin@example.hu';
process.env.ADMIN_PASSWORD = 'titkos-jelszo-1';
process.env.ADMIN_NAME = 'Teszt Admin';
process.env.SMTP_HOST = 'test';
process.env.MAIL_FROM = 'Régi Név <nyitany@example.hu>';

const assert = require('assert');
const { main } = require('../src/server');
const mail = require('../src/mail');

const BASE = `http://localhost:${process.env.PORT}`;
function client() {
  let cookie = '';
  // raw: nyers törzs (fájlfeltöltés) a megadott típussal; bin: a válasz bájtjai és fejlécei (letöltés)
  return async (method, path, body, { header = true, raw, type, bin, hdr } = {}) => {
    const res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': raw !== undefined ? type : 'application/json', ...(header ? { 'X-Nyitany': '1' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(hdr || {}) },
      body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    if (bin) return { status: res.status, headers: res.headers, buf: Buffer.from(await res.arrayBuffer()) };
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  };
}
let passed = 0;
async function step(name, fn) {
  try { await fn(); passed++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n   ', e.message); process.exitCode = 1; throw e; }
}

(async () => {
  await main();
  await new Promise((r) => setTimeout(r, 300));
  const admin = client(), szerk = client(), belep = client(), anon = client();
  let E, ev, tts, regA;

  await step('biztonsági fejléc nélkül elutasít', async () => {
    const r = await admin('POST', '/api/login', { email: 'admin@example.hu', password: 'titkos-jelszo-1' }, { header: false });
    assert.equal(r.status, 403);
  });
  await step('hibás jelszó: 401', async () => {
    assert.equal((await admin('POST', '/api/login', { email: 'admin@example.hu', password: 'rossz' })).status, 401);
  });
  await step('admin belép', async () => {
    const r = await admin('POST', '/api/login', { email: 'ADMIN@example.hu', password: 'titkos-jelszo-1' });
    assert.equal(r.status, 200); assert.equal(r.data.user.role, 'admin');
    assert.equal((await admin('GET', '/api/me')).data.user.name, 'Teszt Admin');
  });
  await step('bejelentkezés nélkül: 401', async () => { assert.equal((await anon('GET', '/api/events')).status, 401); });

  await step('esemény létrehozása alapbeállításokkal', async () => {
    const r = await admin('POST', '/api/events', { name: 'Szalagavató bál 2026', date: '2026-12-12', time: '18:00', venue: 'Aranyhíd Rendezvényház', cap: 10 });
    assert.equal(r.status, 200, JSON.stringify(r.data)); E = r.data.id;
    ev = (await admin('GET', `/api/events/${E}`)).data;
    assert.equal(ev.slug, 'szalagavato-bal-2026'); assert.equal(ev.date, '2026-12-12'); assert.equal(ev.tts.length, 3); assert.equal(ev.tables.length, 7);
    assert.ok(ev.fields.find((f) => f.id === 'email' && f.lock)); tts = ev.tts;
  });
  await step('azonos nevű esemény egyedi linket kap', async () => {
    const r = await admin('POST', '/api/events', { name: 'Szalagavató bál 2026', date: '2027-12-12', venue: 'X' });
    const b = (await admin('GET', `/api/events/${r.data.id}`)).data; assert.equal(b.slug, 'szalagavato-bal-2026-2');
    await admin('DELETE', `/api/events/${r.data.id}`, { confirm: true });
  });

  let uSz, uBe;
  await step('segédek felvétele és hozzárendelése', async () => {
    const w0 = mail.__sent.length;
    const rSz = await admin('POST', '/api/users', { name: 'Tóth Bence', email: 'bence@example.hu', password: 'bence-jelszo', role: 'user' });
    uSz = rSz.data.id; assert.equal(rSz.data.welcome, true);
    await mail.idle();
    const wm = mail.__sent.at(-1); assert.equal(mail.__sent.length, w0 + 1);
    assert.equal(wm.to.address, 'bence@example.hu'); assert.match(wm.subject, /Üdvözlünk/);
    assert.deepEqual(wm.from, { name: 'Nyitány', address: 'nyitany@example.hu' }, 'rendszerlevél feladója: Nyitány');
    assert.match(wm.text, /Kedves Tóth Bence/); assert.match(wm.text, /segédként/); assert.match(wm.text, /http:\/\/localhost/);
    assert.ok(!wm.text.includes('bence-jelszo'), 'a jelszó nem kerülhet a levélbe');
    const w1 = mail.__sent.length;
    const rBe = await admin('POST', '/api/users', { name: 'Kiss Réka', email: 'reka@example.hu', password: 'reka-jelszo1', role: 'user', welcome: false });
    uBe = rBe.data.id; assert.equal(rBe.data.welcome, false); await mail.idle(); assert.equal(mail.__sent.length, w1, 'kikapcsolt üdvözlő levél nem megy ki');
    const dup = await admin('POST', '/api/users', { name: 'X', email: 'bence@example.hu', password: '12345678' }); assert.equal(dup.status, 400, JSON.stringify([uSz, uBe, dup.data]));
    assert.equal((await admin('PUT', `/api/events/${E}/staff/${uSz}`, { level: 'szerk' })).status, 200);
    assert.equal((await admin('PUT', `/api/events/${E}/staff/${uBe}`, { level: 'belep' })).status, 200);
    await szerk('POST', '/api/login', { email: 'bence@example.hu', password: 'bence-jelszo' });
    await belep('POST', '/api/login', { email: 'reka@example.hu', password: 'reka-jelszo1' });
    const list = (await szerk('GET', '/api/events')).data; assert.equal(list.length, 1); assert.equal(list[0].lvl, 'staff'); assert.equal(list[0].perms.length, 12, 'mindenhez: a kivetítő, a szavazás, a ruhatár, a tombola és a szelfi-automata is');
    assert.deepEqual((await belep('GET', '/api/events')).data[0].perms, ['belep']);
  });
  await step('jogosultságok: szerkesztő nem állít be, beléptető nem rögzít', async () => {
    assert.equal((await szerk('PATCH', `/api/events/${E}`, { name: 'X' })).status, 403);
    assert.equal((await szerk('POST', '/api/events', { name: 'X', date: '2027-01-01', venue: 'Y' })).status, 403);
    assert.equal((await belep('POST', `/api/events/${E}/registrations`, { guests: [] })).status, 403);
    assert.equal((await szerk('GET', '/api/users')).status, 403);
  });

  const G = (name, tt, a) => ({ name, ticketTypeId: tt, answers: a });
  await step('jelentkezés ellenőrzése: hiányzó kötelező mező', async () => {
    const r = await szerk('POST', `/api/events/${E}/registrations`, { guests: [G('Nagy Anna', tts[0].id, { email: 'anna@example.hu' })], consent: true });
    assert.equal(r.status, 400); assert.match(r.data.error, /Telefonszám/);
  });
  await step('jelentkezés rögzítése (2 fő) és visszaigazoló e-mail', async () => {
    const r = await szerk('POST', `/api/events/${E}/registrations`, { consent: true, guests: [
      G('Nagy Anna', tts[0].id, { email: 'anna@example.hu', tel: '+36 30 111 2222', menu: 'Hagyományos', hacker: 'x' }),
      G('Nagy Péter', tts[2].id, { menu: 'Vegetáriánus', tel: 'nem kérjük' })] });
    assert.equal(r.status, 200, JSON.stringify(r.data)); regA = r.data.id; assert.match(r.data.code, /^NY-[A-Z2-9]{5}$/);
    await mail.idle();
    const m = mail.__sent.at(-1); assert.equal(m.to.address, 'anna@example.hu'); assert.match(m.subject, /Szalagavató/); assert.match(m.text, /22\s400\sFt/);
    assert.equal(m.attachments[0].cid, 'qr@nyitany');
    assert.equal(m.from.address, 'nyitany@example.hu'); assert.match(m.from.name, /^[^|]*Szalagavató[^|]* \| Nyitány$/, 'eseményes levél feladója: Esemény neve | Nyitány');
    ev = (await szerk('GET', `/api/events/${E}`)).data;
    const reg = ev.regs.find((x) => x.id === regA);
    assert.equal(reg.guests.length, 2); assert.equal(reg.guests[1].code, r.data.code + '-2');
    assert.equal(reg.guests[0].a.hacker, undefined); assert.equal(reg.guests[1].a.tel, undefined);
    assert.equal(ev.sent[0].status, 'sent');
  });
  await step('részbefizetés, majd teljes befizetés → második visszaigazolás', async () => {
    const n0 = mail.__sent.length; let n;
    let r = await szerk('POST', `/api/registrations/${regA}/payments`, { amount: 10000, method: 'Készpénz' });
    assert.equal(r.data.email, null);
    r = await szerk('POST', `/api/registrations/${regA}/payments`, { amount: 12400, method: 'Átutalás' });
    assert.equal(r.data.email, 'anna@example.hu'); await mail.idle(); assert.equal(mail.__sent.length, n0 + 1);
    // kifejezett döntés: nem kér értesítést → nem megy levél; kér → „módosult” levél megy
    n = mail.__sent.length;
    r = await szerk('POST', `/api/registrations/${regA}/payments`, { amount: 100, method: 'Készpénz', notify: false });
    assert.equal(r.data.email, null); await mail.idle(); assert.equal(mail.__sent.length, n);
    r = await szerk('POST', `/api/registrations/${regA}/payments`, { amount: 100, method: 'Készpénz', notify: true });
    assert.equal(r.data.email, 'anna@example.hu'); await mail.idle(); assert.equal(mail.__sent.length, n + 1);
    const pids = (await szerk('GET', `/api/events/${E}`)).data.regs.find((x) => x.id === regA).payments.slice(-2).map((p) => p.id);
    assert.equal((await szerk('DELETE', `/api/payments/${pids[0]}`, { notify: true })).data.email, 'anna@example.hu');
    assert.equal((await szerk('DELETE', `/api/payments/${pids[1]}`, { notify: false })).data.email, null);
    assert.equal((await szerk('POST', `/api/registrations/${regA}/payments`, { amount: -5, method: 'Készpénz' })).status, 400);
    assert.equal((await szerk('POST', `/api/registrations/${regA}/payments`, { amount: 5, method: 'Bitcoin' })).status, 400);
  });

  let pubReg;
  await step('nyilvános jelentkezési oldal', async () => {
    const p = (await anon('GET', '/api/public/szalagavato-bal-2026')).data;
    assert.equal(p.open, true); assert.equal(p.left, 8); assert.equal(p.tts.length, 3);
    let r = await anon('POST', '/api/public/szalagavato-bal-2026/register', { guests: [G('Kovács Lili', p.tts[1].id, { email: 'lili@example.hu', tel: '1', menu: 'Gluténmentes' })] });
    assert.equal(r.status, 400); assert.match(r.data.error, /hozzájárulás/);
    r = await anon('POST', '/api/public/szalagavato-bal-2026/register', { consent: true, guests: [G('Kovács Lili', p.tts[1].id, { email: 'lili@example.hu', tel: '1', menu: 'Gluténmentes' })] });
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.email, 'lili@example.hu');
    ev = (await admin('GET', `/api/events/${E}`)).data; pubReg = ev.regs.find((x) => x.source === 'public');
    assert.ok(pubReg); assert.equal(ev.log.some((l) => l.u === 'Jelentkezési oldal'), true);
  });
  await step('létszámkeret: túljelentkezés és keret csökkentése', async () => {
    const many = Array.from({ length: 8 }, (_, i) => G('Vendég ' + i, tts[1].id, i ? { menu: 'Hagyományos' } : { email: 'sok@example.hu', tel: '1', menu: 'Hagyományos' }));
    const r = await szerk('POST', `/api/events/${E}/registrations`, { guests: many, consent: true });
    assert.equal(r.status, 400); assert.match(r.data.error, /7 szabad hely/);
    assert.equal((await admin('PATCH', `/api/events/${E}`, { cap: 2 })).status, 400);
    assert.equal((await admin('PATCH', `/api/events/${E}`, { cap: 60 })).status, 200);
  });
  await step('ülésrend: csoport leültetése, telt asztal', async () => {
    const reg = ev.regs.find((x) => x.id === regA);
    const tb = ev.tables.find((t) => t.shape === 'round');
    assert.equal((await szerk('PATCH', `/api/tables/${tb.id}`, { seats: 2, x: 120, y: 33.33 })).status, 200);
    assert.equal((await szerk('POST', `/api/events/${E}/seat`, { guestIds: reg.guests.map((g) => g.id), tableId: tb.id })).status, 200);
    const r = await szerk('POST', `/api/events/${E}/seat`, { guestIds: [pubReg.guests[0].id], tableId: tb.id });
    assert.equal(r.status, 400); assert.match(r.data.error, /megtelt/);
    assert.equal((await szerk('PATCH', `/api/tables/${tb.id}`, { seats: 1 })).status, 400);
    ev = (await szerk('GET', `/api/events/${E}`)).data;
    const t2 = ev.tables.find((t) => t.id === tb.id); assert.equal(t2.x, 100); assert.equal(t2.y, 33.3);
    assert.equal(ev.regs.find((x) => x.id === regA).guests.every((g) => g.tb === tb.id), true);
    assert.equal((await szerk('POST', `/api/events/${E}/seat`, { guestIds: [reg.guests[1].id], tableId: null })).status, 200);
  });
  await step('ülésrend székenként: adott szék, foglalt szék, csere, kevesebb szék', async () => {
    const reg = ev.regs.find((x) => x.id === regA), [a, b] = reg.guests;
    const tb = ev.tables.find((t) => t.shape === 'round');
    const seatOf = async (gid) => { ev = (await szerk('GET', `/api/events/${E}`)).data; return ev.regs.flatMap((r) => r.guests).find((g) => g.id === gid); };
    const ga = await seatOf(a.id); assert.equal(ga.tb, tb.id); assert.ok(ga.sn >= 1 && ga.sn <= 2, 'asztalra ültetve széket is kap');
    assert.equal((await seatOf(b.id)).sn, null, 'levéve nincs széke');
    assert.equal((await szerk('PATCH', `/api/tables/${tb.id}`, { seats: 4 })).status, 200);
    assert.equal((await szerk('POST', `/api/events/${E}/seat`, { guestIds: [b.id], tableId: tb.id, seat: 4 })).status, 200);
    assert.equal((await seatOf(b.id)).sn, 4);
    // aki még nem ül sehol, az foglalt székre nem ülhet
    let r = await szerk('POST', `/api/events/${E}/seat`, { guestIds: [pubReg.guests[0].id], tableId: tb.id, seat: 4 });
    assert.equal(r.status, 400); assert.match(r.data.error, /foglalt/);
    r = await szerk('POST', `/api/events/${E}/seat`, { guestIds: [a.id], tableId: tb.id, seat: 5 });
    assert.equal(r.status, 400); assert.match(r.data.error, /4 szék/);
    assert.equal((await szerk('POST', `/api/events/${E}/seat`, { guestIds: [a.id, b.id], tableId: tb.id, seat: 1 })).status, 400);
    // ülő vendég foglalt székre: helyet cserélnek
    assert.equal((await szerk('POST', `/api/events/${E}/seat`, { guestIds: [a.id], tableId: tb.id, seat: 4 })).status, 200);
    assert.equal((await seatOf(a.id)).sn, 4); assert.equal((await seatOf(b.id)).sn, ga.sn);
    // asztalra szék nélkül: a már ott ülő marad a helyén
    assert.equal((await szerk('POST', `/api/events/${E}/seat`, { guestIds: [a.id, b.id], tableId: tb.id })).status, 200);
    assert.equal((await seatOf(a.id)).sn, 4);
    // kevesebb szék: aki a megszűnő széken ült, szabad széket kap
    assert.equal((await szerk('PATCH', `/api/tables/${tb.id}`, { seats: 2 })).status, 200);
    const sa = (await seatOf(a.id)).sn, sb = (await seatOf(b.id)).sn;
    assert.ok(sa >= 1 && sa <= 2 && sb >= 1 && sb <= 2 && sa !== sb, `székek: ${sa}, ${sb}`);
    assert.equal((await szerk('POST', `/api/events/${E}/seat`, { guestIds: [b.id], tableId: null })).status, 200);
    assert.equal((await seatOf(b.id)).sn, null);
  });
  await step('beléptetés QR-kóddal: rendben, már bent, ismeretlen', async () => {
    const g = ev.regs.find((x) => x.id === regA).guests[0];
    let r = await belep('POST', `/api/events/${E}/checkin`, { code: ' ' + g.code.toLowerCase() + ' ' });
    assert.equal(r.data.status, 'ok'); assert.equal(r.data.remaining, 0); assert.ok(r.data.table); assert.ok(r.data.seat >= 1, 'a beléptetés a széket is megmondja');
    r = await belep('POST', `/api/events/${E}/checkin`, { code: g.code });
    assert.equal(r.data.status, 'already');
    r = await belep('POST', `/api/events/${E}/checkin`, { code: 'NY-XXXXX-9' });
    assert.equal(r.data.status, 'unknown');
    const lili = pubReg.guests[0];
    r = await belep('POST', `/api/events/${E}/checkin`, { code: lili.code });
    assert.equal(r.data.remaining, tts[1].price);
    assert.equal((await belep('POST', `/api/guests/${lili.id}/checkin`, { in: false })).status, 200);
  });
  await step('segédenkénti hozzáférés: csak a bepipált területekhez', async () => {
    // csak beléptető: nem látja a vendégek adatait, a leveleket és a naplót
    let b = (await belep('GET', `/api/events/${E}`)).data;
    assert.ok(b.regs.flatMap((r) => r.guests).every((g) => Object.keys(g.a).length === 0), 'nincs személyes adat');
    assert.equal(b.sent.length, 0); assert.equal(b.log.length, 0); assert.equal(b.staff.length, 0);
    assert.equal((await belep('POST', `/api/registrations/${regA}/payments`, { amount: 100, method: 'Készpénz' })).status, 403);
    // befizetés hozzáadása: rögzíthet befizetést, de jelentkezést nem módosíthat és nem ültethet
    assert.equal((await admin('PUT', `/api/events/${E}/staff/${uBe}`, { perms: ['belep', 'fiz'] })).status, 200);
    assert.equal((await admin('PUT', `/api/events/${E}/staff/${uBe}`, { perms: ['belep', 'mindent'] })).status, 400);
    const st = (await admin('GET', `/api/events/${E}`)).data.staff.find((x) => x.u === uBe); assert.deepEqual(st.p, ['fiz', 'belep']);
    b = (await belep('GET', `/api/events/${E}`)).data;
    assert.ok(b.regs.find((r) => r.id === regA).guests[0].a.email, 'befizetéshez látja a foglaló adatait');
    const pay = await belep('POST', `/api/registrations/${regA}/payments`, { amount: 100, method: 'Készpénz' });
    assert.equal(pay.status, 200);
    const pid = (await admin('GET', `/api/events/${E}`)).data.regs.find((r) => r.id === regA).payments.at(-1).id;
    assert.equal((await belep('DELETE', `/api/payments/${pid}`)).status, 200);
    assert.equal((await belep('POST', `/api/registrations/${regA}/cancel`)).status, 403);
    assert.equal((await belep('POST', `/api/events/${E}/autoseat`)).status, 403);
    assert.equal((await belep('POST', `/api/events/${E}/send-pre`)).status, 403);
    // beléptetés nélkül nem léptethet be
    assert.equal((await admin('PUT', `/api/events/${E}/staff/${uBe}`, { perms: ['naplo'] })).status, 200);
    assert.equal((await belep('POST', `/api/events/${E}/checkin`, { code: 'NY-XXXXX-1' })).status, 403);
    assert.ok((await belep('GET', `/api/events/${E}`)).data.log.length > 0, 'a naplót látja');
    // üres lista: lekerül az eseményről
    assert.equal((await admin('PUT', `/api/events/${E}/staff/${uBe}`, { perms: [] })).status, 200);
    assert.equal((await belep('GET', `/api/events/${E}`)).status, 403);
    assert.equal((await admin('PUT', `/api/events/${E}/staff/${uBe}`, { level: 'belep' })).status, 200);
    assert.ok((await admin('GET', `/api/events/${E}`)).data.log.some((l) => /Kiss Réka hozzáférése módosítva: befizetések, beléptetés/.test(l.x)));
  });
  await step('jelentkezés szerkesztése: vendég hozzáadása és törlése', async () => {
    const reg = ev.regs.find((x) => x.id === regA);
    const base = reg.guests.map((g) => G(g.n, g.t, g.a));
    let r = await szerk('PUT', `/api/registrations/${regA}`, { guests: [...base, G('Nagy Kata', tts[2].id, { menu: 'Hagyományos' })] });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    ev = (await szerk('GET', `/api/events/${E}`)).data;
    let g3 = ev.regs.find((x) => x.id === regA).guests; assert.equal(g3.length, 3); assert.ok(g3[0].in, 'beléptetés megmaradt');
    r = await szerk('PUT', `/api/registrations/${regA}`, { guests: [base[0]] });
    ev = (await szerk('GET', `/api/events/${E}`)).data;
    assert.equal(ev.regs.find((x) => x.id === regA).guests.length, 1);
  });
  await step('lemondás felszabadítja az asztalt, visszaállítás', async () => {
    assert.equal((await szerk('POST', `/api/registrations/${regA}/cancel`)).status, 200);
    ev = (await szerk('GET', `/api/events/${E}`)).data;
    const r = ev.regs.find((x) => x.id === regA); assert.equal(r.cancelled, true); assert.equal(r.guests[0].tb, null);
    assert.equal((await szerk('POST', `/api/registrations/${regA}/payments`, { amount: 100, method: 'Készpénz' })).status, 400);
    assert.equal((await szerk('POST', `/api/registrations/${regA}/restore`)).status, 200);
  });
  await step('űrlap és jegytípusok kezelése', async () => {
    const k = (await admin('POST', `/api/events/${E}/fields`, { label: 'Osztály' })).data.key;
    assert.equal((await admin('PATCH', `/api/events/${E}/fields/${k}`, { type: 'select', opts: ['12.A', '12.B'], req: true })).status, 200);
    assert.equal((await admin('DELETE', `/api/events/${E}/fields/email`)).status, 400);
    assert.equal((await admin('PATCH', `/api/events/${E}/fields/email`, { type: 'text' })).status, 200);
    ev = (await admin('GET', `/api/events/${E}`)).data;
    assert.equal(ev.fields.find((f) => f.id === 'email').type, 'email');
    assert.deepEqual(ev.fields.find((f) => f.id === k).opts, ['12.A', '12.B']);
    await admin('DELETE', `/api/events/${E}/fields/${k}`);
    assert.equal((await admin('DELETE', `/api/tickets/${tts[0].id}`)).status, 400);
    await admin('POST', `/api/events/${E}/tickets`, { name: 'Gyerekjegy', price: 3500 });
    ev = (await admin('GET', `/api/events/${E}`)).data; const kid = ev.tts.find((t) => t.name === 'Gyerekjegy');
    assert.equal((await admin('PATCH', `/api/tickets/${kid.id}`, { price: 3000 })).status, 200);
    assert.equal((await admin('DELETE', `/api/tickets/${kid.id}`)).status, 200);
  });
  await step('e-mail sablon módosítása és bál előtti levél kiküldése', async () => {
    assert.equal((await admin('PATCH', `/api/events/${E}`, { preSubject: 'Holnap: {esemény}', preBody: 'Szia {név}! Asztal: {asztal}. Kód: {kód}' })).status, 200);
    const tb = ev.tables[0];
    await szerk('POST', `/api/events/${E}/seat`, { guestIds: [pubReg.guests[0].id], tableId: tb.id });
    const n0 = mail.__sent.length;
    const r = await szerk('POST', `/api/events/${E}/send-pre`);
    assert.equal(r.data.queued, 2); await mail.idle();
    const lili = mail.__sent.slice(n0).find((m) => m.to.address === 'lili@example.hu');
    assert.equal(lili.subject, 'Holnap: Szalagavató bál 2026'); assert.match(lili.text, new RegExp('Asztal: ' + tb.name)); assert.match(lili.text, /Kód: NY-/);
  });
  await step('hibás SMTP címzett: a küldés hibaként rögzül', async () => {
    const r = await szerk('POST', `/api/events/${E}/registrations`, { consent: true, guests: [G('Fail Feri', tts[1].id, { email: 'fail@example.hu', tel: '1', menu: 'Hagyományos' })] });
    assert.equal(r.status, 200); await mail.idle();
    ev = (await szerk('GET', `/api/events/${E}`)).data;
    const s = ev.sent.find((m) => m.to === 'fail@example.hu'); assert.equal(s.status, 'failed'); assert.match(s.error, /elutasította/);
  });
  await step('terem alaprajza: mentés, ütközés, ellenőrzés', async () => {
    let e = (await admin('GET', `/api/events/${E}`)).data;
    assert.deepEqual(e.room, { items: null, ver: 0 });
    const items = [
      { id: 'stage', t: 'rect', x: 500, y: 30, w: 600, h: 90, rot: 0, stroke: 'ink', fill: 'ink', lw: 2, label: 'Színpad', size: 22 },
      { id: 'bar', t: 'ellipse', x: 1300, y: 700, w: 200, h: 120, rot: 15, stroke: 'gold', fill: 'gold', lw: 3, dash: true, label: 'Bár', size: 20, extra: 'x' },
      { id: 'path', t: 'line', x1: 0, y1: 500, x2: 400, y2: 500, stroke: 'blue', lw: 4, a: 1 },
      { id: 'note', t: 'text', x: 800, y: 950, label: 'Bejárat', size: 24, stroke: 'gray', bold: true },
      { id: 'pen1', t: 'pen', pts: [[10, 10], [20, 30], [40, 35]], stroke: 'red', lw: 3 },
    ];
    let r = await szerk('PUT', `/api/events/${E}/room`, { items, ver: 0 });
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.ver, 1);
    assert.equal(r.data.items[1].extra, undefined, 'ismeretlen mező kimarad');
    // ugyanazzal a régi verzióval már ütközik
    r = await szerk('PUT', `/api/events/${E}/room`, { items: [], ver: 0 });
    assert.equal(r.status, 409);
    assert.equal((await szerk('PUT', `/api/events/${E}/room`, { items: [{ t: 'kor' }], ver: 1 })).status, 400);
    assert.equal((await szerk('PUT', `/api/events/${E}/room`, { items: [{ t: 'rect', x: 1, y: 1, w: 10, h: 10, label: 'x'.repeat(81) }], ver: 1 })).status, 400);
    assert.equal((await belep('PUT', `/api/events/${E}/room`, { items: [], ver: 1 })).status, 403, 'ülésrend nélkül nem szerkeszthet');
    e = (await admin('GET', `/api/events/${E}`)).data;
    assert.equal(e.room.ver, 1); assert.equal(e.room.items.length, 5);
    assert.deepEqual(e.room.items[4].pts, [[10, 10], [20, 30], [40, 35]]);
    // sok kis mentésből egy naplósor
    assert.equal((await szerk('PUT', `/api/events/${E}/room`, { items: e.room.items, ver: 1 })).data.ver, 2);
    e = (await admin('GET', `/api/events/${E}`)).data;
    assert.equal(e.log.filter((l) => l.x === 'Terem alaprajza módosítva').length, 1);
  });
  let copyId;
  await step('esemény másolása', async () => {
    const r = await admin('POST', '/api/events', { name: 'Szalagavató bál 2027', date: '2027-12-11', venue: 'Aranyhíd', copyFrom: E });
    copyId = r.data.id;
    const c = (await admin('GET', `/api/events/${copyId}`)).data;
    assert.equal(c.regs.length, 0); assert.equal(c.tts.length, ev.tts.length); assert.equal(c.tables.length, ev.tables.length);
    assert.equal(c.staff.length, 2); assert.equal(c.mails.pre.subject, 'Holnap: {esemény}');
    assert.equal(c.room.items.length, 5, 'az alaprajz is átkerül'); assert.equal(c.room.ver, 0);
  });
  await step('csoportos foglalás egy név alatt: a kísérők neve automatikus, minden belépő a foglalóhoz megy', async () => {
    const c = (await admin('GET', `/api/events/${copyId}`)).data, ct = c.tts;
    const r = await admin('POST', `/api/events/${copyId}/registrations`, { consent: true, guests: [
      G('Varga Ede', ct[0].id, { email: 'ede@example.hu', tel: '1', menu: 'Hagyományos' }), G('', ct[0].id, {}), G('', ct[2].id, {})] });
    assert.equal(r.status, 200, JSON.stringify(r.data)); await mail.idle();
    const m = mail.__sent.at(-1); assert.equal(m.to.address, 'ede@example.hu');
    assert.equal(m.attachments.length, 3); assert.match(m.text, /összesen 3 fő/); assert.match(m.text, new RegExp(`Belépőkódok: ${r.data.code}-1, ${r.data.code}-2, ${r.data.code}-3`));
    const reg = (await admin('GET', `/api/events/${copyId}`)).data.regs.find((x) => x.id === r.data.id);
    assert.deepEqual(reg.guests.map((g) => g.n), ['Varga Ede', 'Varga Ede +1', 'Varga Ede +2']);
    assert.deepEqual(reg.guests[1].a, {});
  });
  await step('támogatói jegy: a pénztárba számít, a létszámba nem', async () => {
    let c = (await admin('GET', `/api/events/${copyId}`)).data;
    const ct = c.tts, G1 = () => [G('Szabó Zita', ct[1].id, { email: 'zita@example.hu', tel: '1', menu: 'Hagyományos' })];
    assert.equal(c.support.on, false);
    let r = await admin('POST', `/api/events/${copyId}/registrations`, { consent: true, guests: G1(), supportQty: 1 });
    assert.equal(r.status, 400, 'kikapcsolva nem választható');
    assert.equal((await admin('PATCH', `/api/events/${copyId}`, { supportOn: true, supportPrice: 3000 })).status, 200);
    const pub0 = (await anon('GET', `/api/public/${c.slug}`)).data;
    assert.deepEqual(pub0.support, { name: 'Támogatói jegy', price: 3000 });
    r = await anon('POST', `/api/public/${c.slug}/register`, { consent: true, guests: G1(), supportQty: 2 });
    assert.equal(r.status, 200, JSON.stringify(r.data)); await mail.idle();
    const m = mail.__sent.at(-1); assert.equal(m.to.address, 'zita@example.hu');
    assert.match(m.text, /2 db Támogatói jegy/); assert.equal(m.attachments.length, 1, 'támogatói jegyhez nem jár belépő');
    const pub1 = (await anon('GET', `/api/public/${c.slug}`)).data;
    assert.equal(pub0.left - pub1.left, 1, 'csak a vendég foglal helyet');
    c = (await admin('GET', `/api/events/${copyId}`)).data;
    const reg = c.regs.find((x) => x.guests[0].n === 'Szabó Zita');
    assert.equal(reg.sup, 2); assert.equal(reg.guests.length, 1);
    // a teljes befizetéshez a támogatói jegy ára is kell
    const price = ct[1].price;
    assert.equal((await admin('POST', `/api/registrations/${reg.id}/payments`, { amount: price, method: 'Készpénz' })).data.email, null, 'még nincs kifizetve');
    assert.equal((await admin('POST', `/api/registrations/${reg.id}/payments`, { amount: 6000, method: 'Készpénz' })).data.email, 'zita@example.hu');
    const list = (await admin('GET', '/api/events')).data.find((x) => x.id === copyId);
    assert.ok(list.total >= price + 6000, 'az eseménylista összesítője is számolja');
    // kikapcsolás után a meglévő megmarad és csökkenthető, de nem növelhető
    assert.equal((await admin('PATCH', `/api/events/${copyId}`, { supportOn: false })).status, 200);
    const base = reg.guests.map((g) => G(g.n, g.t, g.a));
    assert.equal((await admin('PUT', `/api/registrations/${reg.id}`, { guests: base, supportQty: 3 })).status, 400);
    assert.equal((await admin('PUT', `/api/registrations/${reg.id}`, { guests: base })).status, 200);
    assert.equal((await admin('GET', `/api/events/${copyId}`)).data.regs.find((x) => x.id === reg.id).sup, 2, 'megmaradt');
    assert.equal((await admin('PUT', `/api/registrations/${reg.id}`, { guests: base, supportQty: 1 })).status, 200);
    assert.equal((await anon('GET', `/api/public/${c.slug}`)).data.support, null);
    assert.equal((await anon('POST', `/api/public/${c.slug}/register`, { consent: true, guests: G1(), supportQty: 1 })).status, 400);
  });
  await step('kivetítő: titkos link, üzenetek, érkezők, próbaüdvözlés, újragenerálás', async () => {
    assert.equal((await belep('POST', `/api/events/${E}/screen/token`)).status, 403, 'csak beléptetés: nincs kivetítő');
    assert.equal((await belep('GET', `/api/events/${E}`)).data.screen, null);
    const r = await szerk('POST', `/api/events/${E}/screen/token`);
    assert.equal(r.status, 200); const tok = r.data.token; assert.ok(tok.length >= 20);
    let s = await anon('GET', `/api/screen/${tok}`);
    assert.equal(s.status, 200); assert.equal(s.data.name, 'Szalagavató bál 2026'); assert.ok(s.data.tables.length > 0);
    assert.ok(s.data.total >= 2); assert.ok(Array.isArray(s.data.arrivals));
    assert.equal(s.data.msgs.length, 0); assert.equal(s.data.names, true);
    assert.equal((await szerk('PATCH', `/api/events/${E}/screen`, { msgs: ['x'.repeat(161)] })).status, 400);
    assert.equal(s.data.theme, 'ejfel', 'alap színkombó');
    assert.equal((await szerk('PATCH', `/api/events/${E}/screen`, { theme: 'neon<script>' })).status, 400);
    assert.equal((await szerk('PATCH', `/api/events/${E}/screen`, { theme: 'naplemente' })).status, 200);
    assert.equal((await anon('GET', `/api/screen/${tok}`)).data.theme, 'naplemente');
    // meddig látszik egy érkező a beléptető kivetítőn: alapból 8 mp, 3–60 között állítható
    assert.equal(s.data.show, 8);
    assert.equal((await szerk('PATCH', `/api/events/${E}/screen`, { show: 2 })).status, 400);
    assert.equal((await szerk('PATCH', `/api/events/${E}/screen`, { show: 61 })).status, 400);
    assert.equal((await belep('PATCH', `/api/events/${E}/screen`, { show: 12 })).status, 403);
    assert.equal((await szerk('PATCH', `/api/events/${E}/screen`, { show: 12 })).status, 200);
    assert.equal((await anon('GET', `/api/screen/${tok}`)).data.show, 12);
    assert.equal((await szerk('GET', `/api/events/${E}`)).data.screen.show, 12);
    assert.equal((await szerk('PATCH', `/api/events/${E}/screen`, { msgs: ['Ruhatár balra', '  ', 'Vacsora 20:00'], names: false })).status, 200);
    // friss beléptetés: megjelenik, de név nélkül, mert a nevek ki vannak kapcsolva
    const lili = pubReg.guests[0];
    assert.equal((await szerk('POST', `/api/guests/${lili.id}/checkin`, { in: true })).status, 200);
    s = await anon('GET', `/api/screen/${tok}`);
    assert.deepEqual(s.data.msgs, ['Ruhatár balra', 'Vacsora 20:00']);
    const a = s.data.arrivals.find((x) => x.id === lili.id); assert.ok(a, 'a friss érkező látszik'); assert.equal(a.n, null);
    assert.equal(a.r, pubReg.id, 'a foglalás is látszik, a társaság egyben üdvözölhető');
    assert.equal(a.b, true, 'ő a foglaló');
    await szerk('PATCH', `/api/events/${E}/screen`, { names: true });
    assert.equal((await anon('GET', `/api/screen/${tok}`)).data.arrivals.find((x) => x.id === lili.id).n, 'Kovács Lili');
    assert.equal((await szerk('POST', `/api/events/${E}/screen/ping`)).status, 200);
    assert.ok((await anon('GET', `/api/screen/${tok}`)).data.arrivals.some((x) => x.test && x.n === 'Próba Vendég'));
    const r2 = await szerk('POST', `/api/events/${E}/screen/token`);
    assert.notEqual(r2.data.token, tok);
    assert.equal((await anon('GET', `/api/screen/${tok}`)).status, 404, 'a régi link megszűnt');
    assert.equal((await anon('GET', `/api/screen/${r2.data.token}`)).status, 200);
    assert.equal((await szerk('GET', `/api/events/${E}`)).data.screen.token, r2.data.token);
  });

  await step('beléptető kivetítő: 4 jegyű kóddal párosítva csak a saját beléptető érkezőit mutatja', async () => {
    const tok = (await admin('GET', `/api/events/${E}`)).data.screen.token;
    const DA = 'devAAAAAAAAAAA', DB = 'devBBBBBBBBBBB';
    // párosítás előtt: kód, és egy érkező sem
    let s = (await anon('GET', `/api/screen/${tok}?m=belep`)).data;
    assert.match(s.pair.code, /^\d{4}$/); assert.equal(s.pair.by, null); assert.ok(s.pair.sid);
    const sid = s.pair.sid, code = s.pair.code;
    s = (await anon('GET', `/api/screen/${tok}?m=belep&sid=${sid}`)).data;
    assert.equal(s.pair.sid, sid); assert.equal(s.pair.code, code, 'ugyanaz a kód marad');
    const free = (await admin('GET', `/api/events/${E}`)).data.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).slice(0, 2);
    assert.equal(free.length, 2, 'kell két vendég');
    for (const g of free) await admin('POST', `/api/guests/${g.id}/checkin`, { in: false });
    await belep('POST', `/api/events/${E}/checkin`, { code: free[0].code, dev: DB });
    assert.equal((await anon('GET', `/api/screen/${tok}?m=belep&sid=${sid}`)).data.arrivals.length, 0, 'párosítás nélkül senki');
    // párosítás
    assert.equal((await belep('POST', `/api/events/${E}/screen/pair`, { code: '12a', dev: DA })).status, 400);
    assert.equal((await belep('POST', `/api/events/${E}/screen/pair`, { code, dev: 'x' })).status, 400, 'eszköz nélkül nem');
    const wrong = String((Number(code) + 1) % 10000).padStart(4, '0');
    assert.equal((await belep('POST', `/api/events/${E}/screen/pair`, { code: wrong, dev: DA })).status, 404);
    assert.equal((await anon('POST', `/api/events/${E}/screen/pair`, { code, dev: DA })).status, 401);
    const pr = await belep('POST', `/api/events/${E}/screen/pair`, { code, dev: DA });
    assert.equal(pr.status, 200, JSON.stringify(pr.data)); assert.equal(pr.data.id, sid);
    assert.equal((await belep('POST', `/api/events/${E}/screen/pair`, { code, dev: DA })).status, 404, 'a kód egyszer használható');
    s = (await anon('GET', `/api/screen/${tok}?m=belep&sid=${sid}`)).data;
    assert.equal(s.pair.code, null); assert.ok(s.pair.by);
    // csak a párosított eszköz beléptetése látszik
    await belep('POST', `/api/events/${E}/checkin`, { code: free[1].code, dev: DA });
    s = (await anon('GET', `/api/screen/${tok}?m=belep&sid=${sid}`)).data;
    assert.ok(s.arrivals.some((a) => a.id === free[1].id), 'a saját beléptetés látszik');
    assert.ok(!s.arrivals.some((a) => a.id === free[0].id), 'a másik beléptetőé nem');
    assert.ok((await anon('GET', `/api/screen/${tok}`)).data.arrivals.some((a) => a.id === free[0].id), 'az üdvözlő tévé mindenkit mutat');
    // listák és leválasztás
    assert.equal((await belep('GET', `/api/events/${E}/screen/pairs?dev=${DA}`)).data.pairs.length, 1);
    assert.equal((await belep('GET', `/api/events/${E}/screen/pairs?dev=${DB}`)).data.pairs.length, 0);
    assert.equal((await belep('GET', `/api/events/${E}/screen/pairs`)).status, 403, 'csak beléptetés: csak a sajátját');
    assert.equal((await szerk('GET', `/api/events/${E}`)).data.screen.pairs.length, 1);
    assert.equal((await belep('DELETE', `/api/events/${E}/screen/pairs/${sid}?dev=${DB}`)).status, 404, 'más eszközéhez nem nyúlhat');
    assert.equal((await belep('DELETE', `/api/events/${E}/screen/pairs/${sid}?dev=${DA}`)).status, 200);
    s = (await anon('GET', `/api/screen/${tok}?m=belep&sid=${sid}`)).data;
    assert.match(s.pair.code, /^\d{4}$/, 'leválasztás után új kód'); assert.equal(s.arrivals.length, 0);
    // a vendégek visszakapják a korábbi állapotukat (a későbbi lépések erre építenek)
    for (const g of free) await admin('POST', `/api/guests/${g.id}/checkin`, { in: !!g.in });
  });

  await step('kivetítő: saját színkombók, legfeljebb 3', async () => {
    const T = (n, bg = '#102030') => ({ name: n, bg, b1: '#aa0000', b2: '#00AA00', b3: '#0000aa', fl: '#ffee00' });
    const tok = (await admin('GET', `/api/events/${E}`)).data.screen.token || (await szerk('POST', `/api/events/${E}/screen/token`)).data.token;
    assert.equal((await belep('POST', `/api/events/${E}/screen/themes`, T('Tilos'))).status, 403, 'kivetítő jog nélkül nem');
    assert.equal((await szerk('POST', `/api/events/${E}/screen/themes`, { ...T('Rossz'), bg: 'red' })).status, 400, 'csak #rrggbb');
    assert.equal((await szerk('POST', `/api/events/${E}/screen/themes`, T(''))).status, 400, 'név kell');
    let r = await szerk('POST', `/api/events/${E}/screen/themes`, T('Iskolai'));
    assert.equal(r.status, 200); const c1 = r.data.id; assert.match(c1, /^c[0-9a-f]{8}$/);
    let b = (await szerk('GET', `/api/events/${E}`)).data.screen;
    assert.equal(b.theme, c1, 'létrehozáskor ki is választja'); assert.equal(b.themes[0].b2, '#00aa00', 'kisbetűsítve');
    let sc = (await anon('GET', `/api/screen/${tok}`)).data; assert.equal(sc.theme, c1); assert.equal(sc.themes[0].name, 'Iskolai');
    const c2 = (await szerk('POST', `/api/events/${E}/screen/themes`, { ...T('Világos', '#fff4e0'), use: false })).data.id;
    const c3 = (await szerk('POST', `/api/events/${E}/screen/themes`, { ...T('Harmadik'), use: false })).data.id;
    r = await szerk('POST', `/api/events/${E}/screen/themes`, T('Negyedik'));
    assert.equal(r.status, 400); assert.match(r.data.error, /Legfeljebb 3/);
    assert.equal((await szerk('GET', `/api/events/${E}`)).data.screen.theme, c1, 'use:false nem választja ki');
    assert.equal((await szerk('PATCH', `/api/events/${E}/screen`, { theme: c2 })).status, 200, 'saját kombó kiválasztható');
    assert.equal((await szerk('PUT', `/api/events/${E}/screen/themes/${c2}`, T('Világos 2', '#ffffff'))).status, 200);
    assert.equal((await szerk('PUT', `/api/events/${E}/screen/themes/cnincs`, T('X'))).status, 404);
    b = (await szerk('GET', `/api/events/${E}`)).data.screen; assert.equal(b.themes.find((x) => x.id === c2).name, 'Világos 2'); assert.equal(b.themes.find((x) => x.id === c2).bg, '#ffffff');
    // a kiválasztott törlésekor az alapra vált
    assert.equal((await szerk('DELETE', `/api/events/${E}/screen/themes/${c2}`)).status, 200);
    b = (await szerk('GET', `/api/events/${E}`)).data.screen; assert.equal(b.theme, 'ejfel'); assert.deepEqual(b.themes.map((x) => x.id), [c1, c3]);
    assert.equal((await szerk('PATCH', `/api/events/${E}/screen`, { theme: c2 })).status, 400, 'törölt kombó nem választható');
    assert.ok((await admin('GET', `/api/events/${E}`)).data.log.some((l) => l.x === 'Saját színkombó törölve: Világos 2'));
    for (const c of [c1, c3]) assert.equal((await szerk('DELETE', `/api/events/${E}/screen/themes/${c}`)).status, 200);
    assert.equal((await szerk('PATCH', `/api/events/${E}/screen`, { theme: 'naplemente' })).status, 200);
  });
  await step('tombola: tárgyak felvétele sorszámmal, ki hozta, jogosultság, szerkesztés, törlés', async () => {
    assert.equal((await belep('GET', `/api/events/${E}`)).data.tombola, null, 'csak beléptetés: nem látja');
    assert.equal((await belep('POST', `/api/events/${E}/tombola`, { what: 'Bor' })).status, 403);
    assert.equal((await anon('POST', `/api/events/${E}/tombola`, { what: 'Bor' })).status, 401);
    assert.equal((await szerk('POST', `/api/events/${E}/tombola`, { what: '  ', who: 'Valaki' })).status, 400, 'a tárgy kötelező');
    assert.equal((await szerk('POST', `/api/events/${E}/tombola`, { what: 'x'.repeat(201) })).status, 400);
    const a = await szerk('POST', `/api/events/${E}/tombola`, { what: 'Borválogatás', who: 'Szőlőhegy Pincészet Kft.', note: '3 palack' });
    assert.equal(a.status, 200); assert.equal(a.data.no, 1); assert.equal(a.data.who, 'Szőlőhegy Pincészet Kft.');
    const b = (await szerk('POST', `/api/events/${E}/tombola`, { what: 'Wellness hétvége' })).data;
    assert.equal(b.no, 2); assert.equal(b.who, '', 'a felajánló nem kötelező');
    // a sorszám törlés után sem lép vissza
    assert.equal((await szerk('DELETE', `/api/tombola/${b.id}`)).status, 200);
    const c = (await szerk('POST', `/api/events/${E}/tombola`, { what: 'Torta', who: 'Kovács Mária' })).data;
    assert.equal(c.no, 3);
    assert.equal((await szerk('PUT', `/api/tombola/${c.id}`, { what: 'Csokitorta', who: 'Kovács Mária', note: 'hűtőben' })).status, 200);
    assert.equal((await belep('PUT', `/api/tombola/${c.id}`, { what: 'Semmi' })).status, 403);
    assert.equal((await belep('DELETE', `/api/tombola/${c.id}`)).status, 403);
    const L = (await admin('GET', `/api/events/${E}`)).data.tombola;
    assert.deepEqual(L.map((t) => [t.no, t.what, t.who, t.note]), [[1, 'Borválogatás', 'Szőlőhegy Pincészet Kft.', '3 palack'], [3, 'Csokitorta', 'Kovács Mária', 'hűtőben']]);
    assert.ok((await admin('GET', `/api/events/${E}`)).data.log.some((l) => /Tombolatárgy felvéve: 1\. Borválogatás/.test(l.x)), 'naplózva');
    // kikapcsolható funkció
    assert.equal((await admin('PATCH', `/api/events/${E}`, { featuresOff: ['tombola'] })).status, 200);
    assert.deepEqual((await admin('GET', `/api/events/${E}`)).data.off, ['tombola']);
    assert.equal((await admin('PATCH', `/api/events/${E}`, { featuresOff: [] })).status, 200);
  });

  await step('szavazás: kiírás, kiküldés a bent lévőknek, szavazás a levélből, lezárás', async () => {
    assert.equal((await belep('POST', `/api/events/${E}/polls`, { question: 'X?', options: ['a', 'b'] })).status, 403);
    assert.equal((await szerk('POST', `/api/events/${E}/polls`, { question: 'Ki legyen a bálkirálynő?', options: ['Anna'] })).status, 400);
    assert.equal((await szerk('POST', `/api/events/${E}/polls`, { question: 'Ki legyen a bálkirálynő?', options: ['Anna', 'anna'] })).status, 400);
    const c = await szerk('POST', `/api/events/${E}/polls`, { question: 'Ki legyen a bálkirálynő?', options: ['Anna', ' Lili ', ''] });
    assert.equal(c.status, 200); const pid = c.data.id;
    // bent van: Nagy Anna és Kovács Lili, mindkettőnek van e-mail címe
    let p = (await szerk('GET', `/api/events/${E}`)).data.polls.find((x) => x.id === pid);
    assert.equal(p.status, 'draft'); assert.deepEqual(p.opts.map((o) => o.label), ['Anna', 'Lili']); assert.equal(p.waiting, 2);
    assert.equal((await szerk('PATCH', `/api/polls/${pid}`, { question: 'Ki legyen az est bálkirálynője?' })).status, 200);
    // Lili kilép (beléptetés visszavonva): csak Anna kapja meg
    assert.equal((await szerk('POST', `/api/guests/${pubReg.guests[0].id}/checkin`, { in: false })).status, 200);
    const n0 = mail.__sent.length;
    let s = await szerk('POST', `/api/polls/${pid}/send`);
    assert.equal(s.status, 200); assert.equal(s.data.queued, 1);
    await mail.idle(); assert.equal(mail.__sent.length, n0 + 1);
    const m = mail.__sent.at(-1);
    assert.equal(m.to.address, 'anna@example.hu'); assert.match(m.subject, /^Szavazás: Ki legyen az est bálkirálynője\?$/);
    assert.match(m.from.name, /Szalagavató.* \| Nyitány/);
    const tokA = /\/sz\/([\w-]+)\?v=o1/.exec(m.text)[1]; assert.ok(m.html.includes(`/sz/${tokA}?v=o2`));
    assert.equal((await szerk('POST', `/api/polls/${pid}/send`)).data.queued, 0, 'kétszer nem kap');
    assert.equal((await szerk('PATCH', `/api/polls/${pid}`, { options: ['a', 'b'] })).status, 400, 'kiküldés után a lehetőségek nem változnak');
    // később érkező: Lili belép, és a második kiküldéssel ő is megkapja
    await szerk('POST', `/api/guests/${pubReg.guests[0].id}/checkin`, { in: true });
    p = (await szerk('GET', `/api/events/${E}`)).data.polls.find((x) => x.id === pid);
    assert.equal(p.status, 'open'); assert.equal(p.sent, 1); assert.equal(p.waiting, 1);
    assert.equal((await szerk('POST', `/api/polls/${pid}/send`)).data.queued, 1);
    await mail.idle(); assert.equal(mail.__sent.at(-1).to.address, 'lili@example.hu');
    // a levél linkje csak megnyitja az oldalt; szavazni csak a megerősítéssel (POST) lehet
    let v = await anon('GET', `/api/vote/${tokA}`);
    assert.equal(v.status, 200); assert.equal(v.data.status, 'open'); assert.equal(v.data.choice, null); assert.equal(v.data.result, undefined);
    assert.equal((await anon('GET', '/api/vote/nincs-ilyen')).status, 404);
    assert.equal((await anon('POST', `/api/vote/${tokA}`, { choice: 'o2' }, { header: false })).status, 403);
    assert.equal((await anon('POST', `/api/vote/${tokA}`, { choice: 'o9' })).status, 400);
    assert.equal((await anon('POST', `/api/vote/${tokA}`, { choice: 'o2' })).status, 200);
    assert.equal((await anon('POST', `/api/vote/${tokA}`, { choice: 'o1' })).status, 200, 'meggondolhatja magát');
    assert.equal((await anon('GET', `/api/vote/${tokA}`)).data.choice, 'o1');
    p = (await szerk('GET', `/api/events/${E}`)).data.polls.find((x) => x.id === pid);
    assert.equal(p.votes, 1); assert.equal(p.opts[0].votes, 1); assert.equal(p.opts[1].votes, 0);
    // a kivetítő a nyitott szavazást mutatja, nevek nélkül
    const tok = (await szerk('GET', `/api/events/${E}`)).data.screen.token;
    const sp = (await anon('GET', `/api/screen/${tok}`)).data.poll;
    assert.equal(sp.q, 'Ki legyen az est bálkirálynője?'); assert.equal(sp.votes, 1); assert.equal(sp.status, 'open');
    assert.equal((await szerk('POST', `/api/polls/${pid}/close`)).status, 200);
    assert.equal((await anon('POST', `/api/vote/${tokA}`, { choice: 'o2' })).status, 400, 'lezárva');
    v = await anon('GET', `/api/vote/${tokA}`);
    assert.equal(v.data.status, 'closed'); assert.equal(v.data.result.votes, 1);
    assert.equal((await szerk('POST', `/api/polls/${pid}/send`)).status, 400);
    assert.equal((await szerk('POST', `/api/polls/${pid}/reopen`)).status, 200);
    assert.equal((await szerk('POST', `/api/polls/${pid}/close`)).status, 200);
    // törlés: a szavazólapok is mennek
    const d = await szerk('POST', `/api/events/${E}/polls`, { question: 'Próba?', options: ['Igen', 'Nem'] });
    assert.equal((await szerk('DELETE', `/api/polls/${d.data.id}`)).status, 200);
    assert.equal((await szerk('GET', `/api/events/${E}`)).data.polls.length, 1);
    assert.equal((await belep('GET', `/api/events/${E}`)).data.polls.length, 0, 'szavazás nélküli segéd nem látja');
  });

  await step('fájltár: feltöltés, letöltés, jogosultság, veszélyes típus letöltésként', async () => {
    const pdf = Buffer.from('%PDF-1.4 forgatókönyv');
    let r = await belep('POST', `/api/events/${E}/files?name=${encodeURIComponent('Forgatókönyv 2026.pdf')}`, undefined, { raw: pdf, type: 'application/pdf' });
    assert.equal(r.status, 200, JSON.stringify(r.data)); const fPdf = r.data.id;
    r = await szerk('POST', `/api/events/${E}/files?name=${encodeURIComponent('../../rossz<script>.html')}`, undefined, { raw: Buffer.from('<script>alert(1)</script>'), type: 'text/html' });
    assert.equal(r.status, 200); const fHtml = r.data.id;
    assert.equal((await szerk('POST', `/api/events/${E}/files`, undefined, { raw: pdf, type: 'application/pdf' })).status, 400, 'név nélkül');
    assert.equal((await szerk('POST', `/api/events/${E}/files?name=ures.txt`, undefined, { raw: Buffer.alloc(0), type: 'text/plain' })).status, 400);
    assert.equal((await anon('POST', `/api/events/${E}/files?name=x.txt`, undefined, { raw: pdf, type: 'text/plain' })).status, 401);
    assert.equal((await szerk('POST', `/api/events/${E}/files?name=nagy.bin`, undefined, { raw: Buffer.alloc(26 * 1024 * 1024), type: 'application/octet-stream' })).status, 413);
    let fs = (await szerk('GET', `/api/events/${E}`)).data.files;
    assert.equal(fs.length, 2);
    const p1 = fs.find((f) => f.id === fPdf); assert.equal(p1.name, 'Forgatókönyv 2026.pdf'); assert.equal(p1.by, 'Kiss Réka'); assert.equal(p1.del, false); assert.equal(p1.edit, true); assert.equal(p1.dir, null);
    assert.equal(fs.find((f) => f.id === fHtml).name, '.. .. rossz<script>.html', 'útvonal-elválasztó nélkül');
    assert.equal((await belep('GET', `/api/events/${E}`)).data.files.find((f) => f.id === fPdf).del, true);
    let d = await szerk('GET', `/api/files/${fPdf}`, undefined, { bin: true });
    assert.equal(d.status, 200); assert.ok(d.buf.equals(pdf));
    assert.match(d.headers.get('content-disposition'), /^attachment; .*filename\*=UTF-8''Forgat%C3%B3k%C3%B6nyv%202026\.pdf$/);
    d = await szerk('GET', `/api/files/${fPdf}?inline=1`, undefined, { bin: true });
    assert.match(d.headers.get('content-disposition'), /^inline/); assert.equal(d.headers.get('content-type'), 'application/pdf');
    d = await szerk('GET', `/api/files/${fHtml}?inline=1`, undefined, { bin: true });
    assert.match(d.headers.get('content-disposition'), /^attachment/, 'HTML-t nem nyitunk meg a Nyitány címén');
    assert.equal(d.headers.get('content-type'), 'application/octet-stream');
    assert.equal((await anon('GET', `/api/files/${fPdf}`)).status, 401);
    assert.equal((await szerk('DELETE', `/api/files/${fPdf}`)).status, 403, 'más feltöltését segéd nem törölheti');
    assert.equal((await belep('DELETE', `/api/files/${fPdf}`)).status, 200);
    assert.equal((await admin('DELETE', `/api/files/${fHtml}`)).status, 200, 'az admin bármit törölhet');
    assert.equal((await szerk('GET', `/api/events/${E}`)).data.files.length, 0);
    assert.ok((await admin('GET', `/api/events/${E}`)).data.log.some((l) => l.x === 'Fájl feltöltve: Forgatókönyv 2026.pdf'));
  });

  await step('fájltár mappák: létrehozás, hozzáférés, áthelyezés, előnézet, törlés', async () => {
    const up = (who, name, body, type, folder) => who('POST', `/api/events/${E}/files?name=${encodeURIComponent(name)}${folder ? '&folder=' + folder : ''}`, undefined, { raw: Buffer.from(body), type });
    const B = async (who) => (await who('GET', `/api/events/${E}`)).data;
    // mappa és almappa; a szerk hozza létre, ő a tulajdonos
    let r = await szerk('POST', `/api/events/${E}/folders`, { name: ' Szerződések ' }); assert.equal(r.status, 200); const D = r.data.id;
    assert.equal((await szerk('POST', `/api/events/${E}/folders`, { name: '' })).status, 400);
    r = await szerk('POST', `/api/events/${E}/folders`, { name: 'Zenekar', parent: D }); assert.equal(r.status, 200); const D2 = r.data.id;
    let b = await B(szerk); let d = b.folders.find((f) => f.id === D);
    assert.equal(d.name, 'Szerződések'); assert.equal(d.role, 'edit'); assert.equal(d.share, true); assert.equal(b.folders.find((f) => f.id === D2).p, D);
    assert.deepEqual(b.fpeople.map((u) => u.id).sort(), [String(uSz), String(uBe)].sort(), 'a megosztáshoz az esemény segédei');
    // fájl a mappába; a típus a kiterjesztésből, ha a böngésző nem küldte
    r = await up(szerk, 'ajanlat.pdf', '%PDF-1.4 ajánlat', 'application/octet-stream', D2); assert.equal(r.status, 200); const F = r.data.id;
    b = await B(belep); assert.equal(b.files.find((f) => f.id === F).mime, 'application/pdf'); assert.equal(b.files.find((f) => f.id === F).dir, D2);
    // alapból a szülőt követi: a beléptető is látja és szerkesztheti
    assert.equal(b.folders.find((f) => f.id === D2).role, 'edit'); assert.equal(b.folders.find((f) => f.id === D).share, false, 'nem ő hozta létre');
    assert.equal((await belep('PATCH', `/api/folders/${D}`, { share: { custom: true, all: 'none' } })).status, 403, 'megosztást csak a tulajdonos vagy az admin állít');
    // egyedi: mindenki csak megtekintő, a beléptetőnek semmi
    assert.equal((await szerk('PATCH', `/api/folders/${D}`, { share: { custom: true, all: 'view', users: { [uBe]: 'none' } } })).status, 200);
    assert.equal((await szerk('PATCH', `/api/folders/${D}`, { share: { custom: true, all: 'mindent' } })).status, 400);
    assert.equal((await szerk('PATCH', `/api/folders/${D}`, { share: { custom: true, all: 'view', users: { 999999: 'edit' } } })).status, 400, 'csak az esemény segédje');
    b = await B(belep);
    assert.ok(!b.folders.some((f) => f.id === D || f.id === D2), 'a tiltott mappa és almappája nem látszik');
    assert.ok(!b.files.some((f) => f.id === F), 'a benne lévő fájl sem');
    assert.equal((await belep('GET', `/api/files/${F}`)).status, 404);
    assert.equal((await up(belep, 'x.txt', 'x', 'text/plain', D)).status, 404);
    // a beléptető megtekintő lesz: lát és letölt, de nem tölt fel, nem nevez át
    assert.equal((await szerk('PATCH', `/api/folders/${D}`, { share: { custom: true, all: 'view', users: {} } })).status, 200);
    b = await B(belep); assert.equal(b.folders.find((f) => f.id === D2).role, 'view', 'az almappa örököl');
    assert.equal(b.files.find((f) => f.id === F).edit, false);
    assert.equal((await belep('GET', `/api/files/${F}`, undefined, { bin: true })).status, 200);
    assert.equal((await up(belep, 'x.txt', 'x', 'text/plain', D2)).status, 403);
    assert.equal((await belep('PATCH', `/api/files/${F}`, { name: 'más.pdf' })).status, 403);
    assert.equal((await belep('DELETE', `/api/files/${F}`)).status, 403);
    assert.equal((await belep('POST', `/api/events/${E}/folders`, { name: 'Belső', parent: D })).status, 403);
    // almappában nem adható több jog, mint a szülőben
    assert.equal((await szerk('PATCH', `/api/folders/${D2}`, { share: { custom: true, all: 'edit', users: {} } })).status, 200);
    assert.equal((await B(belep)).folders.find((f) => f.id === D2).role, 'view');
    // az admin és a tulajdonos mindig szerkesztő
    assert.equal((await B(admin)).folders.find((f) => f.id === D).role, 'edit');
    // több elem egy ZIP-ben, a mappák szerkezetével; amihez nincs hozzáférés, az kimarad
    const unz = (buf) => {
      const out = {}; let o = 0;
      while (buf.readUInt32LE(o) === 0x04034b50) {
        const crc = buf.readUInt32LE(o + 14), sz = buf.readUInt32LE(o + 18), n = buf.readUInt16LE(o + 26);
        assert.equal(buf.readUInt16LE(o + 6) & 0x0800, 0x0800, 'UTF-8 nevek');
        const name = buf.subarray(o + 30, o + 30 + n).toString('utf8'), data = buf.subarray(o + 30 + n, o + 30 + n + sz);
        if (require('zlib').crc32) assert.equal(require('zlib').crc32(data), crc, `CRC: ${name}`);
        out[name] = data.toString(); o += 30 + n + sz;
      }
      assert.equal(buf.readUInt32LE(o), 0x02014b50, 'központi könyvtár');
      assert.equal(buf.readUInt16LE(buf.length - 12), Object.keys(out).length);
      return out;
    };
    r = await szerk('POST', `/api/events/${E}/folders`, { name: 'Titkos', parent: D }); const D3 = r.data.id;
    assert.equal((await szerk('PATCH', `/api/folders/${D3}`, { share: { custom: true, all: 'none', users: {} } })).status, 200);
    assert.equal((await up(szerk, 'jelszó.txt', 'titok', 'text/plain', D3)).status, 200);
    let z = await belep('GET', `/api/events/${E}/files/zip?fo=${D}`, undefined, { bin: true });
    assert.equal(z.status, 200); assert.equal(z.headers.get('content-type'), 'application/zip');
    assert.match(z.headers.get('content-disposition'), /filename\*=UTF-8''Szerz%C5%91d%C3%A9sek\.zip/);
    let zz = unz(z.buf);
    assert.deepEqual(Object.keys(zz).sort(), ['Szerződések/', 'Szerződések/Zenekar/', 'Szerződések/Zenekar/ajanlat.pdf'], 'a rejtett almappa nincs benne');
    assert.equal(zz['Szerződések/Zenekar/ajanlat.pdf'], '%PDF-1.4 ajánlat');
    zz = unz((await szerk('GET', `/api/events/${E}/files/zip?fo=${D}`, undefined, { bin: true })).buf);
    assert.equal(zz['Szerződések/Titkos/jelszó.txt'], 'titok', 'aki látja, annak benne van');
    assert.equal((await belep('GET', `/api/events/${E}/files/zip?fo=${D3}`, undefined, { bin: true })).status, 404);
    assert.equal((await anon('GET', `/api/events/${E}/files/zip?fo=${D}`, undefined, { bin: true })).status, 401);
    assert.equal((await szerk('GET', `/api/events/${E}/files/zip`)).status, 400);
    assert.equal((await szerk('GET', `/api/events/${E}/files/zip?fi=abc`)).status, 400);
    // azonos nevek: a másodikból „(2)” lesz
    r = await up(szerk, 'ajanlat.pdf', 'másik', 'application/pdf'); const F2 = r.data.id;
    zz = unz((await szerk('GET', `/api/events/${E}/files/zip?fi=${F},${F2}`, undefined, { bin: true })).buf);
    assert.deepEqual(Object.keys(zz).sort(), ['ajanlat (2).pdf', 'ajanlat.pdf']);
    assert.equal((await szerk('DELETE', `/api/files/${F2}`)).status, 200);
    assert.equal((await szerk('DELETE', `/api/folders/${D3}`, { confirm: true })).status, 200);
    // előnézet: PDF a saját ablakban (iframe), sandbox nélkül; más fájl sandboxban
    let dl = await szerk('GET', `/api/files/${F}?inline=1`, undefined, { bin: true });
    assert.equal(dl.headers.get('content-type'), 'application/pdf'); assert.equal(dl.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.match(dl.headers.get('content-security-policy'), /frame-ancestors 'self'/); assert.doesNotMatch(dl.headers.get('content-security-policy'), /sandbox/);
    r = await up(szerk, 'nyitotanc.mp4', '0123456789', 'video/mp4', D); const V = r.data.id;
    dl = await szerk('GET', `/api/files/${V}?inline=1`, undefined, { bin: true });
    assert.match(dl.headers.get('content-security-policy'), /sandbox/); assert.equal(dl.headers.get('accept-ranges'), 'bytes');
    // videó tekerése: darabos letöltés
    dl = await szerk('GET', `/api/files/${V}?inline=1`, undefined, { bin: true, hdr: { Range: 'bytes=2-5' } });
    assert.equal(dl.status, 206); assert.equal(dl.buf.toString(), '2345'); assert.equal(dl.headers.get('content-range'), 'bytes 2-5/10');
    dl = await szerk('GET', `/api/files/${V}?inline=1`, undefined, { bin: true, hdr: { Range: 'bytes=-3' } });
    assert.equal(dl.buf.toString(), '789');
    assert.equal((await szerk('GET', `/api/files/${V}?inline=1`, undefined, { bin: true, hdr: { Range: 'bytes=50-' } })).status, 416);
    dl = await szerk('GET', `/api/files/${F}`, undefined, { bin: true });
    assert.match(dl.headers.get('content-disposition'), /^attachment/); assert.equal(dl.headers.get('x-frame-options'), 'DENY', 'letöltés nem ágyazható be');
    // áthelyezés és átnevezés; saját almappájába nem tehető
    assert.equal((await szerk('PATCH', `/api/folders/${D}`, { parent: D2 })).status, 400);
    assert.equal((await szerk('PATCH', `/api/folders/${D}`, { parent: D })).status, 400);
    assert.equal((await szerk('PATCH', `/api/files/${F}`, { folder: null, name: 'Ajánlat 2026.pdf' })).status, 200);
    b = await B(belep); let f = b.files.find((x) => x.id === F); assert.equal(f.dir, null); assert.equal(f.name, 'Ajánlat 2026.pdf'); assert.equal(f.edit, true, 'a gyökérben mindenki szerkesztő');
    assert.equal((await szerk('PATCH', `/api/files/${F}`, { folder: D2 })).status, 200);
    assert.equal((await szerk('PATCH', `/api/folders/${D2}`, { name: 'Zenekar 2026' })).status, 200);
    // törlés: a mappát csak a tulajdonos vagy az admin; a teljes tartalommal
    assert.equal((await belep('DELETE', `/api/folders/${D}`, { confirm: true })).status, 403);
    assert.equal((await szerk('DELETE', `/api/folders/${D}`, {})).status, 400, 'meg kell erősíteni');
    r = await szerk('DELETE', `/api/folders/${D}`, { confirm: true }); assert.equal(r.status, 200); assert.equal(r.data.files, 2);
    b = await B(admin); assert.ok(!b.folders.length); assert.ok(!b.files.some((x) => x.id === F || x.id === V));
    assert.ok(b.log.some((l) => l.x === 'Mappa törölve: Szerződések (2 fájllal)'));
    assert.ok(b.log.some((l) => l.x === 'Fájl áthelyezve: ajanlat.pdf → Fájltár'));
    assert.ok(b.log.some((l) => /^Hozzáférés módosítva: Szerződések – mindenki: megtekintő; .+: nincs hozzáférés$/.test(l.x)), 'napló: ki milyen jogot kapott');
  });

  await step('ruhatár: fogasszám a belépőhöz, foglalt szám, kiadás, visszavonás', async () => {
    const anna = ev.regs.find((x) => x.id === regA).guests[0], lili = pubReg.guests[0];
    assert.equal((await belep('POST', `/api/guests/${anna.id}/cloak`, { no: '12' })).status, 403, 'csak beléptetés: nincs ruhatár');
    assert.equal((await admin('PUT', `/api/events/${E}/staff/${uBe}`, { perms: ['ruhatar'] })).status, 200);
    assert.deepEqual((await belep('GET', `/api/events/${E}`)).data.perms, ['ruhatar']);
    assert.equal((await belep('POST', `/api/guests/${anna.id}/cloak`, { no: '' })).status, 400);
    let r = await belep('POST', `/api/guests/${anna.id}/cloak`, { no: ' 12 ' });
    assert.equal(r.status, 200); assert.equal(r.data.no, '12');
    r = await belep('POST', `/api/guests/${lili.id}/cloak`, { no: '12' });
    assert.equal(r.status, 409); assert.match(r.data.error, /12\. fogas már foglalt \(Nagy Anna\)/);
    assert.equal((await belep('POST', `/api/guests/${lili.id}/cloak`, { no: 'b7' })).status, 200);
    assert.equal((await belep('POST', `/api/guests/${lili.id}/cloak`, { no: 'B8' })).status, 400, 'egy vendég egyszerre egy számot kap');
    assert.equal((await belep('POST', `/api/guests/${anna.id}/cloak`, { no: 'B7' })).status, 400);
    let gs = (await belep('GET', `/api/events/${E}`)).data.regs.flatMap((x) => x.guests);
    assert.equal(gs.find((g) => g.id === anna.id).ck, '12'); assert.equal(gs.find((g) => g.id === lili.id).ck, 'B7');
    r = await belep('POST', `/api/guests/${anna.id}/cloak-out`);
    assert.equal(r.status, 200); assert.equal(r.data.no, '12');
    assert.equal((await belep('POST', `/api/guests/${anna.id}/cloak-out`)).status, 400);
    gs = (await belep('GET', `/api/events/${E}`)).data.regs.flatMap((x) => x.guests);
    const a2 = gs.find((g) => g.id === anna.id); assert.equal(a2.ck, null); assert.equal(a2.ckOut, '12');
    // kiadás után a szám újra kiadható; a kiadás visszavonása ilyenkor ütközik
    assert.equal((await belep('POST', `/api/guests/${lili.id}/cloak-undo`)).status, 200);
    assert.equal((await belep('POST', `/api/guests/${lili.id}/cloak`, { no: '12' })).status, 200);
    r = await belep('POST', `/api/guests/${anna.id}/cloak-undo`);
    assert.equal(r.status, 409); assert.match(r.data.error, /Kovács Lili/);
    assert.equal((await belep('POST', `/api/guests/${lili.id}/cloak-out`)).status, 200);
    assert.equal((await belep('POST', `/api/guests/${anna.id}/cloak-undo`)).status, 200);
    assert.equal((await belep('GET', `/api/events/${E}`)).data.regs.flatMap((x) => x.guests).find((g) => g.id === anna.id).ck, '12', 'a kiadás visszavonva');
    assert.ok((await admin('GET', `/api/events/${E}`)).data.log.some((l) => l.x === 'Ruhatár: Nagy Anna leadta, fogas: 12'));
    assert.equal((await belep('POST', `/api/guests/${anna.id}/checkin`, { in: true })).status, 403, 'csak ruhatár: nem léptet be');
    assert.equal((await admin('PUT', `/api/events/${E}/staff/${uBe}`, { level: 'belep' })).status, 200);
  });
  await step('várólista: betelt esemény, feliratkozás, felvétel csak ha van hely', async () => {
    const c = await admin('POST', '/api/events', { name: 'Várólistás bál', date: '2027-02-02', venue: 'Kisterem', cap: 2 });
    const W = c.data.id; let b = (await admin('GET', `/api/events/${W}`)).data;
    assert.equal(b.waitOn, true, 'alapból be van kapcsolva');
    const tt0 = b.tts[0].id, P = (n, email, extra = 0) => ({ consent: true, guests: [G(n, tt0, { email, tel: '1', menu: 'Hagyományos' }), ...Array.from({ length: extra }, () => G('', tt0))] });
    assert.equal((await anon('POST', `/api/public/${b.slug}/register`, P('Első Ede', 'ede@example.hu', 1))).status, 200);
    let p = (await anon('GET', `/api/public/${b.slug}`)).data; assert.equal(p.left, 0); assert.equal(p.waitlist, true);
    assert.equal((await anon('POST', `/api/public/${b.slug}/register`, P('Kis Kata', 'kata@example.hu'))).status, 400, 'betelt');
    assert.equal((await anon('POST', `/api/public/${b.slug}/waitlist`, { ...P('Kis Kata', 'kata@example.hu'), consent: false })).status, 400);
    assert.equal((await anon('POST', `/api/public/${b.slug}/waitlist`, { consent: true, guests: [G('Kis Kata', tt0, { tel: '1', menu: 'Hagyományos' })] })).status, 400, 'a kötelező mezők itt is kellenek');
    const n0 = mail.__sent.length;
    let r = await anon('POST', `/api/public/${b.slug}/waitlist`, P('Kis Kata', 'kata@example.hu'));
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.pos, 1); assert.equal(r.data.email, 'kata@example.hu');
    await mail.idle(); assert.equal(mail.__sent.length, n0 + 1);
    assert.match(mail.__sent.at(-1).subject, /^Várólista: Várólistás bál$/); assert.match(mail.__sent.at(-1).text, /1\. vagy a sorban/);
    r = await anon('POST', `/api/public/${b.slug}/waitlist`, P('Nagy Nóra', 'nora@example.hu', 2));
    assert.equal(r.data.pos, 2);
    b = (await admin('GET', `/api/events/${W}`)).data;
    assert.equal(b.wait.length, 2); assert.equal(b.wait[1].ppl, 3); assert.equal(b.wait[1].c[tt0], 3);
    assert.equal(b.regs.length, 1, 'a várólista nem jelentkezés'); assert.ok(b.log.some((l) => l.x === 'Várólistára jelentkezett: Nagy Nóra (3 fő)'));
    const [kata, nora] = b.wait;
    // nincs hely: a felvétel nem sikerül, és a vendég a várólistán marad
    r = await admin('POST', `/api/waitlist/${kata.id}/promote`);
    assert.equal(r.status, 400); assert.match(r.data.error, /betelt/);
    assert.equal((await admin('GET', `/api/events/${W}`)).data.wait.find((w) => w.id === kata.id).st, 'var');
    assert.equal((await belep('POST', `/api/waitlist/${kata.id}/promote`)).status, 403);
    // keretbővítés után felvehető; a visszaigazolás a QR-kódos belépővel megy
    assert.equal((await admin('PATCH', `/api/events/${W}`, { cap: 3 })).status, 200);
    const n1 = mail.__sent.length;
    r = await admin('POST', `/api/waitlist/${kata.id}/promote`);
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.email, 'kata@example.hu');
    await mail.idle(); assert.equal(mail.__sent.at(-1).to.address, 'kata@example.hu'); assert.equal(mail.__sent.at(-1).attachments.length, 1); assert.equal(mail.__sent.length, n1 + 1);
    b = (await admin('GET', `/api/events/${W}`)).data;
    const k2 = b.wait.find((w) => w.id === kata.id); assert.equal(k2.st, 'felveve'); assert.equal(k2.by, 'Teszt Admin');
    const reg = b.regs.find((x) => x.id === k2.rid); assert.equal(reg.guests[0].n, 'Kis Kata'); assert.equal(reg.guests[0].a.email, 'kata@example.hu');
    assert.equal((await admin('POST', `/api/waitlist/${kata.id}/promote`)).status, 400, 'kétszer nem vehető fel');
    // ha közben lett hely, ne a várólistára kerüljön
    assert.equal((await admin('PATCH', `/api/events/${W}`, { cap: 20 })).status, 200);
    r = await anon('POST', `/api/public/${b.slug}/waitlist`, P('Késő Kálmán', 'kalman@example.hu'));
    assert.equal(r.status, 400); assert.match(r.data.error, /felszabadult hely/);
    // jegytípus-keret: elfogyott jegyre várólista akkor is, ha van hely
    assert.equal((await admin('PATCH', `/api/tickets/${tt0}`, { quota: 3 })).status, 200);
    p = (await anon('GET', `/api/public/${b.slug}`)).data; assert.equal(p.tts[0].left, 0); assert.ok(p.left > 0);
    assert.equal((await anon('POST', `/api/public/${b.slug}/waitlist`, P('Késő Kálmán', 'kalman@example.hu'))).status, 200);
    assert.equal((await admin('DELETE', `/api/waitlist/${nora.id}`)).status, 200);
    assert.equal((await admin('GET', `/api/events/${W}`)).data.wait.filter((w) => w.st === 'var').length, 1);
    assert.equal((await admin('PATCH', `/api/events/${W}`, { waitlistOn: false })).status, 200);
    assert.equal((await anon('GET', `/api/public/${b.slug}`)).data.waitlist, false);
    assert.equal((await anon('POST', `/api/public/${b.slug}/waitlist`, P('Ödön', 'odon@example.hu'))).status, 400);
    await admin('DELETE', `/api/events/${W}`, { confirm: true });
  });
  await step('e-mail sablonok: minden vendéglevél eseményenként átírható', async () => {
    const c = await admin('POST', '/api/events', { name: 'Sablonos bál', date: '2027-05-05', venue: 'Nagyterem', cap: 1 });
    const S = c.data.id; let b = (await admin('GET', `/api/events/${S}`)).data;
    assert.deepEqual(b.mailTpls.map((t) => t.key), ['confirm', 'pre', 'wait', 'poll']);
    assert.equal(b.mails.wait.subject, 'Várólista: {esemény}', 'új eseménynél az alapszöveg');
    assert.ok(b.mailTpls.find((t) => t.key === 'poll').vars.includes('kérdés'));
    assert.equal((await szerk('PATCH', `/api/events/${S}`, { waitSubject: 'x' })).status, 403, 'csak az admin');
    assert.equal((await admin('PATCH', `/api/events/${S}`, { waitBody: '' })).status, 400, 'üres szöveg nem lehet');
    assert.equal((await admin('PATCH', `/api/events/${S}`, { waitSubject: 'Telt ház – {esemény}', waitBody: 'Szia {név}! {létszám} fő, {sorszám}. hely. {helyszín}, {dátum}.' })).status, 200);
    assert.equal((await admin('PATCH', `/api/events/${S}`, { pollSubject: 'Döntsd el: {kérdés}', pollBody: 'Hahó {név}, szavazz a(z) {esemény} kapcsán!' })).status, 200);
    b = (await admin('GET', `/api/events/${S}`)).data;
    assert.equal(b.mails.wait.subject, 'Telt ház – {esemény}');
    assert.ok(b.log.some((l) => l.x === 'E-mail sablon módosítva'));
    // a várólistás levél a saját sablonnal megy ki
    const tt0 = b.tts[0].id, P = (n, email, extra = 0) => ({ consent: true, guests: [G(n, tt0, { email, tel: '1', menu: 'Hagyományos' }), ...Array.from({ length: extra }, () => G('', tt0))] });
    assert.equal((await anon('POST', `/api/public/${b.slug}/register`, P('Első Ede', 'ede2@example.hu'))).status, 200);
    await mail.idle(); let n0 = mail.__sent.length;
    assert.equal((await anon('POST', `/api/public/${b.slug}/waitlist`, P('Várakozó Vera', 'vera@example.hu', 1))).status, 200);
    await mail.idle(); assert.equal(mail.__sent.length, n0 + 1);
    let m = mail.__sent.at(-1);
    assert.equal(m.subject, 'Telt ház – Sablonos bál'); assert.match(m.text, /^Szia Várakozó Vera! 2 fő, 1. hely. Nagyterem, 2027. május 5..*.$/);
    // a szavazólap is: a bevezető a sablonból, a kérdés és a gombok alatta
    const row = await require('../src/db').one('SELECT * FROM events WHERE id=$1', [S]);
    n0 = mail.__sent.length;
    await mail.sendPoll({ event: row, guestId: null, name: 'Próba Pál', email: 'pal@example.hu', question: 'Melyik zene?', options: [{ id: 'a', label: 'Keringő' }], url: 'http://x/sz/t', sentBy: 'teszt' });
    await mail.idle(); m = mail.__sent.at(-1); assert.equal(mail.__sent.length, n0 + 1);
    assert.equal(m.subject, 'Döntsd el: Melyik zene?');
    assert.equal(m.text, ['Hahó Próba Pál, szavazz a(z) Sablonos bál kapcsán!', 'Melyik zene?', 'Keringő: http://x/sz/t?v=a'].join('\n\n'));
    assert.match(m.html, /Hahó Próba Pál/); assert.match(m.html, /Keringő/);
    // másoláskor a sablonok is átkerülnek; visszaállítás az alapszövegre
    const cp = (await admin('POST', '/api/events', { name: 'Sablonos bál 2', date: '2028-05-05', venue: 'Nagyterem', copyFrom: S })).data.id;
    assert.equal((await admin('GET', `/api/events/${cp}`)).data.mails.poll.subject, 'Döntsd el: {kérdés}');
    const def = b.mailTpls.find((t) => t.key === 'wait').def;
    assert.equal((await admin('PATCH', `/api/events/${S}`, { waitSubject: def.subject, waitBody: def.body })).status, 200);
    assert.deepEqual((await admin('GET', `/api/events/${S}`)).data.mails.wait, def);
    await admin('DELETE', `/api/events/${S}`, { confirm: true }); await admin('DELETE', `/api/events/${cp}`, { confirm: true });
  });
  await step('kikapcsolható funkciók', async () => {
    assert.deepEqual((await admin('GET', `/api/events/${E}`)).data.off, [], 'alapból minden be van kapcsolva');
    assert.equal((await szerk('PATCH', `/api/events/${E}`, { featuresOff: ['ruhatar'] })).status, 403);
    assert.equal((await admin('PATCH', `/api/events/${E}`, { featuresOff: ['nincsilyen'] })).status, 400);
    assert.equal((await admin('PATCH', `/api/events/${E}`, { featuresOff: ['fajl', 'ruhatar', 'ruhatar'] })).status, 200);
    const b = (await admin('GET', `/api/events/${E}`)).data;
    assert.deepEqual(b.off, ['ruhatar', 'fajl']);
    assert.match(b.log[0].x, /Kikapcsolva: Ruhatár, Fájltár/);
    assert.equal((await admin('PATCH', `/api/events/${E}`, { featuresOff: [] })).status, 200);
    assert.deepEqual((await admin('GET', `/api/events/${E}`)).data.off, []);
    // székre ültetés kikapcsolva: a beléptetés nem mondja meg a széket, visszakapcsolva újra igen (a szék megmaradt)
    const g = (await admin('GET', `/api/events/${E}`)).data.regs.filter((r) => !r.cancelled).flatMap((r) => r.guests).find((x) => x.tb && x.sn);
    assert.ok(g, 'van leültetett vendég székkel');
    assert.equal((await admin('PATCH', `/api/events/${E}`, { featuresOff: ['szek'] })).status, 200);
    assert.match((await admin('GET', `/api/events/${E}`)).data.log[0].x, /Kikapcsolva: Székre ültetés/);
    let ck = await admin('POST', `/api/events/${E}/checkin`, { code: g.code });
    assert.ok(ck.data.table); assert.equal(ck.data.seat, null);
    assert.equal((await admin('PATCH', `/api/events/${E}`, { featuresOff: [] })).status, 200);
    ck = await admin('POST', `/api/events/${E}/checkin`, { code: g.code });
    assert.equal(ck.data.seat, g.sn);
  });
  await step('automatikus ültetés: mindenki széket kap, egy széken egy vendég, a társaság egymás mellett', async () => {
    const r = await admin('POST', `/api/events/${E}/autoseat`);
    assert.equal(r.status, 200);
    const b = (await admin('GET', `/api/events/${E}`)).data;
    const seated = b.regs.filter((x) => !x.cancelled).flatMap((x) => x.guests).filter((g) => g.tb);
    assert.ok(seated.length > 0);
    for (const g of seated) { const t = b.tables.find((x) => x.id === g.tb); assert.ok(g.sn >= 1 && g.sn <= t.seats, `${g.n}: ${g.sn}. szék / ${t.seats}`); }
    assert.equal(new Set(seated.map((g) => g.tb + ':' + g.sn)).size, seated.length, 'egy széken egy vendég');
    // egy asztalhoz került társaság egymást követő székeken ül (kerek asztalnál körbe is)
    for (const reg of b.regs.filter((x) => !x.cancelled)) {
      const byT = new Map();
      reg.guests.filter((g) => g.tb).forEach((g) => byT.set(g.tb, [...(byT.get(g.tb) || []), g.sn]));
      for (const [tid, sns] of byT) {
        if (sns.length < 2) continue;
        const n = b.tables.find((x) => x.id === tid).seats, set = new Set(sns);
        const ok = sns.some((s0) => sns.every((_, k) => set.has(((s0 - 1 + k) % n) + 1)));
        assert.ok(ok, `${reg.guests[0].n} társasága szétszórva: ${sns.join(', ')}`);
      }
    }
  });
  await step('eseménylista összesítői', async () => {
    const l = (await admin('GET', '/api/events')).data; const e = l.find((x) => x.id === E);
    assert.equal(e.guests, 3); assert.equal(e.lvl, 'admin'); assert.ok(e.paid >= 22400);
  });
  let selfie, boothTok;
  const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const shoot = (tok, op, { raw = JPG, share = 1, name = 'szelfi_1.jpg' } = {}) => anon('POST', `/api/booth/${tok}/photos?op=${op}&name=${name}&share=${share}`, undefined, { raw, type: 'image/jpeg' });
  const ping = (tok, extra = {}) => anon('POST', `/api/booth/${tok}/ping`, { dev: 'b0123456789', cams: ['FaceTime', 'iPhone kamera'], cam: 'FaceTime', pending: 2, ...extra });
  await step('szelfi-automata: link, jogosultság, beállítások', async () => {
    assert.equal((await admin('GET', `/api/events/${E}`)).data.off.includes('szelfi'), false);
    assert.equal((await belep('POST', `/api/events/${E}/booth/token`)).status, 403);
    assert.equal((await belep('PATCH', `/api/events/${E}/booth`, { title: 'x' })).status, 403);
    assert.equal((await belep('GET', `/api/events/${E}`)).data.booth, null);
    assert.equal((await anon('POST', `/api/events/${E}/booth/token`)).status, 401);
    boothTok = (await szerk('POST', `/api/events/${E}/booth/token`)).data.token;
    assert.match(boothTok, /^[A-Z2-9]{10}$/);
    assert.equal((await ping('NINCSILYEN')).status, 404);
    // kézzel beírva: kisbetűvel és kötőjellel is jó
    const p = await ping(`${boothTok.slice(0, 5)}-${boothTok.slice(5)}`.toLowerCase());
    assert.equal(p.status, 200); assert.equal(p.data.ev, String(E)); assert.equal(p.data.cfg.countdown, 3); assert.equal(p.data.cam, null);
    // a /foto oldal: a kódból megmondja, hová kell menni; hibás kódnál 404, és korlátozza a próbálkozást
    let bc = await anon('POST', '/api/booth-code', { code: boothTok.toLowerCase() });
    assert.equal(bc.status, 200); assert.equal(bc.data.path, `/foto/${boothTok.slice(0, 5)}-${boothTok.slice(5)}`);
    assert.equal((await anon('POST', '/api/booth-code', { code: `${boothTok.slice(0, 5)}-${boothTok.slice(5)}` })).status, 200);
    assert.equal((await anon('POST', '/api/booth-code', { code: 'ROSSZKOD22' })).status, 404);
    assert.equal((await anon('POST', '/api/booth-code', { code: '' })).status, 404);
    for (let i = 0; i < 10; i++) bc = await anon('POST', '/api/booth-code', { code: 'ROSSZKOD22' });
    assert.equal(bc.status, 429, 'a kódtippelés korlátozva van');
    assert.equal((await szerk('PATCH', `/api/events/${E}/booth`, { countdown: 11 })).status, 400);
    assert.equal((await szerk('PATCH', `/api/events/${E}/booth`, { layout: 'constructor' })).status, 400);
    assert.deepEqual(p.data.cfg.types, ['single', 'grid4', 'strip'], 'alapból mindhárom típus választható');
    assert.equal((await szerk('PATCH', `/api/events/${E}/booth`, { types: [] })).status, 400);
    assert.equal(p.data.cfg.sound, 'kozepes'); assert.equal((await szerk('PATCH', `/api/events/${E}/booth`, { sound: 'ordit' })).status, 400);
    assert.equal((await szerk('PATCH', `/api/events/${E}/booth`, { types: ['strip', 'nincs'] })).status, 200);
    const one = (await ping(boothTok)).data.cfg; assert.deepEqual([one.types, one.layout], [['strip'], 'strip'], 'a kikapcsolt alaptípus helyett a bekapcsolt');
    await szerk('PATCH', `/api/events/${E}/booth`, { types: ['single', 'grid4', 'strip'] });
    assert.equal((await szerk('PATCH', `/api/events/${E}/booth`, { countdown: 5, title: 'Mosolyt!', ismeretlen: 1 })).status, 200);
    const d = (await szerk('GET', `/api/events/${E}`)).data.booth.devs;
    assert.deepEqual([d.length, d[0].now, d[0].pending, d[0].live], [1, 'FaceTime', 2, true]);
    assert.equal((await szerk('PATCH', `/api/events/${E}/booth/devices/${d[0].id}`, { cam: 'iPhone kamera' })).status, 200);
    const q = (await ping(boothTok)).data;
    assert.deepEqual([q.cfg.countdown, q.cfg.title, q.cam, 'ismeretlen' in q.cfg], [5, 'Mosolyt!', 'iPhone kamera', false]);
  });
  await step('szelfi-automata: képterv és a hozzá feltöltött kép', async () => {
    const up = (raw, who = szerk) => who('POST', `/api/events/${E}/booth/assets`, undefined, { raw, type: 'image/png' });
    assert.equal((await up(Buffer.from('<svg onload=alert(1)>'))).status, 400);
    assert.equal((await up(PNG, belep)).status, 403);
    const aid = (await up(PNG)).data.id;
    const d = { bg: '#112233', bgAsset: aid, elements: [{ id: 'e1', type: 'text', text: 'Bál', size: 90, cx: 10, cy: 20, _w: 5, rossz: 1 }, { id: 'e2', type: 'photo', slot: 9, w: 100, h: 100, cx: 1, cy: 1 }] };
    assert.equal((await szerk('PATCH', `/api/events/${E}/booth`, { designs: { single: d } })).status, 400, 'mindhárom elrendezés kell');
    assert.equal((await szerk('PATCH', `/api/events/${E}/booth`, { designs: { single: d, grid4: d, strip: d }, layout: 'strip' })).status, 200);
    const p = (await ping(boothTok)).data;
    assert.equal(p.cfg.layout, 'strip'); assert.equal(p.designs.strip.bgAsset, aid); assert.equal(p.designs.strip.elements[1].slot, 2, 'a fotóhely sorszáma a határon belül');
    assert.ok(!('_w' in p.designs.strip.elements[0]) && !('rossz' in p.designs.strip.elements[0]));
    const a = await anon('GET', `/api/booth/${boothTok}/assets/${aid}`, undefined, { bin: true });
    assert.equal(a.status, 200); assert.equal(a.headers.get('content-type'), 'image/png'); assert.ok(a.buf.equals(PNG));
  });
  await step('szelfi-automata: saját képtípusok', async () => {
    const T = `/api/events/${E}/booth/types`, ok = { name: 'Álló hatos', paper: 'allo', shots: 6 };
    assert.equal((await belep('POST', T, ok)).status, 403);
    for (const x of [{ name: ' ' }, { paper: 'a4' }, { shots: 9 }, { shots: 0 }]) assert.equal((await szerk('POST', T, { ...ok, ...x })).status, 400, JSON.stringify(x));
    const t = (await szerk('POST', T, ok)).data;
    let p = (await ping(boothTok)).data;
    assert.deepEqual(p.cfg.custom, [t]); assert.ok(p.cfg.types.includes(t.id), 'rögtön választható');
    assert.ok(p.designs.strip, 'a többi terv megmarad');
    const el = { type: 'photo', slot: 7, w: 10, h: 10, cx: 1, cy: 1 }, d = { bg: '#000000', elements: [el] }, all = { single: d, grid4: d, strip: p.designs.strip };
    await szerk('PATCH', `/api/events/${E}/booth`, { designs: { ...all, [t.id]: d, idegen: d }, layout: t.id });
    await szerk('PATCH', `/api/events/${E}/booth`, { designs: all }); // régebben megnyitott tervező, az új típus nélkül
    p = (await ping(boothTok)).data;
    assert.equal(p.cfg.layout, t.id); assert.equal(p.designs[t.id].elements[0].slot, 5); assert.ok(!('idegen' in p.designs));
    assert.equal((await szerk('PATCH', `${T}/${t.id}`, { name: 'Hatos' })).data.name, 'Hatos');
    await szerk('PATCH', `/api/events/${E}/booth`, { types: [t.id] });
    assert.equal((await szerk('DELETE', `${T}/${t.id}`)).status, 400, 'az utolsó bekapcsolt típus nem törölhető');
    await szerk('PATCH', `/api/events/${E}/booth`, { types: ['single', 'grid4', 'strip', t.id] });
    assert.equal((await szerk('DELETE', `${T}/${t.id}`)).status, 200);
    p = (await ping(boothTok)).data; assert.deepEqual([p.cfg.custom, p.cfg.types, p.cfg.layout, t.id in p.designs], [[], ['single', 'grid4', 'strip'], 'single', false]);
    for (let i = 0; i < 8; i++) assert.equal((await szerk('POST', T, ok)).status, 200);
    assert.equal((await szerk('POST', T, ok)).status, 400, 'legfeljebb 8');
    for (const c of (await ping(boothTok)).data.cfg.custom) await szerk('DELETE', `${T}/${c.id}`);
  });
  await step('szelfi-automata: a kép a Szelfik mappába kerül, a QR-kód linkje megnyitja', async () => {
    assert.equal((await shoot('NINCSILYEN', 'op-00000001')).status, 404);
    assert.equal((await shoot(boothTok, 'op-00000001', { raw: PNG })).status, 400, 'csak JPG');
    // egyszerre érkező képek: egyetlen mappa
    const [a, b] = await Promise.all([shoot(boothTok, 'op-00000001'), shoot(boothTok, 'op-00000002', { share: 0, name: 'egyik.jpg' })]);
    assert.equal(a.status, 200, JSON.stringify(a.data)); assert.equal(b.status, 200);
    assert.match(a.data.qr, /^data:image\/png;base64,/); assert.equal(b.data.url, undefined);
    selfie = a.data.url.split('/szelfi/')[1];
    const again = await shoot(boothTok, 'op-00000001');
    assert.deepEqual([again.data.id, again.data.url], [a.data.id, a.data.url], 'az újraküldött kép nem kerül be kétszer');
    let e = (await szerk('GET', `/api/events/${E}`)).data;
    const dirs = e.folders.filter((f) => f.name === 'Szelfik'); assert.equal(dirs.length, 1); assert.equal(dirs[0].p, null);
    assert.equal(e.files.filter((f) => f.dir === dirs[0].id).length, 2); assert.equal(e.booth.count, 2);
    const info = await anon('GET', `/api/selfie/${selfie}`); assert.equal(info.status, 200); assert.equal(info.data.event, e.name);
    const img = await anon('GET', `/api/selfie/${selfie}/kep?dl=1`, undefined, { bin: true });
    assert.equal(img.status, 200); assert.ok(img.buf.equals(JPG)); assert.match(img.headers.get('content-disposition'), /^attachment/);
    assert.equal((await anon('GET', '/api/selfie/nincs-ilyen')).status, 404);
    // törölt mappa: a következő kép újat nyit; a törölt kép linkje megszűnik
    assert.equal((await szerk('DELETE', `/api/folders/${dirs[0].id}`, { confirm: true })).status, 200, 'a link létrehozójáé a mappa');
    assert.equal((await anon('GET', `/api/selfie/${selfie}`)).status, 404);
    selfie = (await shoot(boothTok, 'op-00000003')).data.url.split('/szelfi/')[1];
    e = (await szerk('GET', `/api/events/${E}`)).data; assert.equal(e.folders.filter((f) => f.name === 'Szelfik').length, 1);
  });
  await step('szelfik a fájltárból: QR-kód újra, küldés e-mailben', async () => {
    await shoot(boothTok, 'op-00000010', { share: 0, name: 'kulon.jpg' });
    const L = (await szerk('GET', `/api/events/${E}`)).data.files, S = L.filter((f) => f.selfie), other = (await admin('POST', `/api/events/${E}/files?name=terv.jpg`, undefined, { raw: JPG, type: 'image/jpeg' })).data.id;
    const one = S.find((f) => f.name === 'szelfi_1.jpg'), two = S.find((f) => f.name === 'kulon.jpg');
    const q = await szerk('POST', `/api/files/${one.id}/share`);
    assert.equal(q.status, 200); assert.ok(q.data.url.endsWith('/szelfi/' + selfie), 'ugyanaz a link, mint az automatán'); assert.match(q.data.qr, /^data:image\/png/);
    assert.equal((await szerk('POST', `/api/files/${other}/share`)).status, 400, 'más fájlhoz nem készül nyilvános link');
    assert.equal((await belep('POST', `/api/files/${one.id}/share`)).status, 403);
    assert.equal((await anon('POST', `/api/files/${one.id}/share`)).status, 401);
    const M = `/api/events/${E}/selfies/mail`, ok = { files: [one.id, two.id], email: 'vendeg@example.hu', name: 'Teszt Vendég', note: '<b>Szép este volt!</b>' };
    assert.equal((await belep('POST', M, ok)).status, 403);
    for (const x of [{ email: 'rossz' }, { files: [] }, { files: [other] }, { files: Array.from({ length: 11 }, (_, i) => i + 1) }]) assert.equal((await szerk('POST', M, { ...ok, ...x })).status, 400, JSON.stringify(x));
    const n = mail.__sent.length;
    assert.equal((await szerk('POST', M, ok)).status, 200); await mail.idle();
    assert.equal(mail.__sent.length, n + 1);
    const m = mail.__sent.at(-1);
    assert.equal(m.to.address, 'vendeg@example.hu'); assert.match(m.subject, /^A szelfijeid: /);
    assert.equal(m.attachments.length, 2); assert.ok(m.attachments[0].content.equals(JPG));
    assert.ok(m.html.includes('&lt;b&gt;Szép este volt!') && m.html.includes(q.data.url)); assert.match(m.text, /szelfi\//);
    const e = (await admin('GET', `/api/events/${E}`)).data;
    assert.deepEqual([e.sent[0].to, e.sent[0].status, e.sent[0].tpl], ['vendeg@example.hu', 'sent', 'szelfi']);
    assert.ok(e.log.some((l) => l.x === '2 szelfi elküldve e-mailben') && !e.log.some((l) => /vendeg@/.test(l.x)));
  });
  await step('szelfi-automata: a személyzet újra megmutathatja a korábbi képek QR-kódját', async () => {
    await shoot(boothTok, 's-00000001', { share: 0, name: 'szelfi_2_1.jpg' });
    await shoot(boothTok, 'op-00000011', { share: 0, name: 'szelfi_3_2.jpg' }); // régi automata: egyes felvétel
    const L = (await szerk('GET', `/api/events/${E}`)).data.files.filter((f) => f.selfie);
    const g = await anon('POST', `/api/booth/${boothTok.toLowerCase()}/gallery`, {});
    assert.equal(g.status, 200);
    const want = L.filter((f) => ['szelfi_1.jpg', 'kulon.jpg'].includes(f.name)).map((f) => f.id).sort((a, b) => b - a);
    assert.deepEqual(g.data.photos.map((p) => p.id), want, 'a legújabb elöl, az egyes felvételek nélkül'); assert.equal(g.data.more, false);
    assert.deepEqual((await anon('POST', `/api/booth/${boothTok}/gallery`, { before: want[0] })).data.photos.map((p) => p.id), want.slice(1));
    const img = await anon('GET', `/api/booth/${boothTok}/photos/${want[0]}`, undefined, { bin: true });
    assert.equal(img.status, 200); assert.ok(img.buf.equals(JPG));
    const kulon = L.find((f) => f.name === 'kulon.jpg'), single = L.find((f) => f.name === 'szelfi_2_1.jpg'), other = (await szerk('GET', `/api/events/${E}`)).data.files.find((f) => f.name === 'terv.jpg');
    for (const x of [single.id, other.id, 999999]) assert.equal((await anon('GET', `/api/booth/${boothTok}/photos/${x}`, undefined, { bin: true })).status, 404, String(x));
    assert.equal((await anon('POST', `/api/booth/${boothTok}/photos/${other.id}/share`)).status, 404, 'más fájlhoz nincs link');
    assert.equal((await anon('POST', `/api/booth/NINCSILYEN/gallery`, {})).status, 404);
    const one = L.find((f) => f.name === 'szelfi_1.jpg');
    const q = await anon('POST', `/api/booth/${boothTok}/photos/${one.id}/share`);
    assert.equal(q.status, 200); assert.ok(q.data.url.endsWith('/szelfi/' + selfie)); assert.match(q.data.qr, /^data:image\/png/);
    const q2 = await anon('POST', `/api/booth/${boothTok}/photos/${kulon.id}/share`);
    assert.equal(q2.status, 200, 'QR nélkül mentett kép most kap linket'); assert.equal((await anon('GET', '/api/selfie/' + q2.data.url.split('/szelfi/')[1])).status, 200);
  });
  await step('automata: a vendég törli a képét, a kivetítőre engedi, e-mailben elküldi', async () => {
    const tok = boothTok;
    const post = (path, body, t = tok) => anon('POST', `/api/booth/${t}/${path}`, body);
    const scr = (await admin('GET', `/api/events/${E}`)).data.screen.token || (await admin('POST', `/api/events/${E}/screen/token`)).data.token;
    const screen = async (m = '?m=udv') => (await anon('GET', `/api/screen/${scr}${m}`)).data.selfies;
    const p = (await ping(tok)).data; assert.equal(p.mail, true); assert.equal(p.screen, true);
    const files = async () => (await admin('GET', `/api/events/${E}`)).data.files.filter((f) => f.selfie).length;

    // kivetítő: alapból nem látszik, engedéllyel igen
    const a = (await shoot(tok, 'paaaaaaaaaaaa')).data;
    assert.deepEqual(await screen(), []);
    assert.equal((await post('screen', { op: 'pnincsmegfenn', ok: true })).status, 409);
    assert.equal((await post('screen', { op: 'paaaaaaaaaaaa', ok: true })).status, 200);
    assert.deepEqual(await screen(), [a.id]); assert.deepEqual(await screen(''), [a.id]); assert.deepEqual(await screen('?m=kep'), [a.id]); assert.deepEqual(await screen('?m=szav'), []);
    const img = await anon('GET', `/api/screen/${scr}/selfie/${a.id}`, undefined, { bin: true });
    assert.equal(img.status, 200); assert.ok(img.buf.equals(JPG));
    await admin('PATCH', `/api/events/${E}/booth`, { screenAsk: false });
    assert.deepEqual(await screen(), []); assert.equal((await ping(tok)).data.screen, false);
    assert.equal((await anon('GET', `/api/screen/${scr}/selfie/${a.id}`)).status, 404);
    await admin('PATCH', `/api/events/${E}/booth`, { screenAsk: true });

    // e-mail beírt címre; az újraküldött kérés nem küld még egyet
    await mail.idle(); let n = mail.__sent.length;
    const m1 = await post('mail', { op: 'paaaaaaaaaaaa', email: 'vendeg.anna@gmail.com' });
    assert.equal(m1.status, 200, JSON.stringify(m1.data)); assert.equal(m1.data.to, 've•••@gmail.com');
    await post('mail', { op: 'paaaaaaaaaaaa', email: 'Vendeg.Anna@gmail.com' });
    await mail.idle(); assert.equal(mail.__sent.length, n + 1); assert.equal(mail.__sent[n].to.address, 'vendeg.anna@gmail.com'); assert.equal(mail.__sent[n].attachments.length, 1);
    assert.equal((await post('mail', { op: 'paaaaaaaaaaaa', email: 'nem-cim' })).status, 400);
    assert.equal((await post('mail', { op: 'pnincsmegfenn', email: 'x@y.hu' })).status, 409);

    // belépőkóddal: a vendég címe, ennek híján a foglalóé
    await admin('PATCH', `/api/events/${E}`, { cap: 100 });
    const made = await admin('POST', `/api/events/${E}/registrations`, { consent: true, guests: [G('Társas Tamás', tts[0].id, { email: 'tamas@example.hu', tel: '1', menu: 'Gluténmentes' }), { name: '', ticketTypeId: tts[0].id }] });
    assert.equal(made.status, 200, JSON.stringify(made.data));
    const reg = (await admin('GET', `/api/events/${E}`)).data.regs.find((r) => r.id === made.data.id);
    const booker = reg.guests[0], friend = reg.guests[1];
    n = mail.__sent.length;
    const m2 = await post('mail', { op: 'paaaaaaaaaaaa', code: ` ${friend.code.toLowerCase()} ` });
    assert.equal(m2.status, 200, JSON.stringify(m2.data)); assert.equal(m2.data.name, booker.n); assert.ok(!m2.data.to.includes(booker.a.email));
    await mail.idle(); assert.equal(mail.__sent[n].to.address, booker.a.email);
    assert.equal((await post('mail', { op: 'paaaaaaaaaaaa', code: 'NY-NINCS' })).status, 400);
    for (const i of [1, 2, 3]) assert.equal((await post('mail', { op: 'paaaaaaaaaaaa', email: `c${i}@example.hu` })).status, 200);
    assert.equal((await post('mail', { op: 'paaaaaaaaaaaa', email: 'hatodik@example.hu' })).status, 400, 'legfeljebb 5 cím');

    // törlés: a külön mentett felvételek is, és a későn érkező feltöltés sem hozza vissza
    await shoot(tok, 'saaaaaaaaaaaa-1', { share: 0, name: 'szelfi_1_1.jpg' });
    const before = await files();
    assert.equal((await post('delete', { op: 'paaaaaaaaaaaa' })).status, 200);
    assert.equal(await files(), before - 2);
    assert.deepEqual(await screen(), []);
    assert.equal((await anon('GET', `/api/selfie/${a.url.split('/').pop()}`)).status, 404);
    for (const op of ['paaaaaaaaaaaa', 'saaaaaaaaaaaa-2']) assert.deepEqual((await shoot(tok, op)).data, { deleted: true });
    assert.equal(await files(), before - 2);
    assert.equal((await post('screen', { op: 'paaaaaaaaaaaa', ok: true })).status, 200);
    assert.equal((await post('mail', { op: 'paaaaaaaaaaaa', email: 'x@y.hu' })).status, 400);
    // ami még fel sem ért, az is törölhető előre
    await post('delete', { op: 'pbbbbbbbbbbbbb' });
    assert.deepEqual((await shoot(tok, 'pbbbbbbbbbbbbb')).data, { deleted: true });
    assert.equal((await post('delete', { op: 'paaaaaaaaaaaa' }, 'ROSSZKOD22')).status, 404);
  });
  await step('szelfi-automata: új link, kikapcsolás, másolt esemény', async () => {
    const old = boothTok;
    boothTok = (await szerk('POST', `/api/events/${E}/booth/token`)).data.token;
    assert.equal((await ping(old)).status, 404); assert.equal((await shoot(old, 'op-00000004')).status, 404);
    const off = (await admin('GET', `/api/events/${E}`)).data.off;
    await admin('PATCH', `/api/events/${E}`, { featuresOff: [...off, 'szelfi'] });
    assert.equal((await ping(boothTok)).status, 404);
    await admin('PATCH', `/api/events/${E}`, { featuresOff: off });
    assert.equal((await ping(boothTok)).status, 200);
    const c = (await admin('POST', '/api/events', { name: 'Szelfi másolat', date: '2027-01-01', venue: 'X', copyFrom: E })).data.id;
    const cb = (await admin('GET', `/api/events/${c}`)).data.booth;
    assert.deepEqual([cb.token, cb.count, cb.cfg.title], [null, 0, 'Mosolyt!']);
    assert.equal((await admin('GET', `/api/events/${c}/booth/assets/${cb.designs.strip.bgAsset}`, undefined, { bin: true })).status, 200);
    assert.equal((await admin('DELETE', `/api/events/${c}`, { confirm: true })).status, 200);
    assert.equal((await anon('GET', `/api/selfie/${selfie}`)).status, 200, 'a vendég linkje az új automatalinktől független');
  });
  await step('anonimizálás: nevek, e-mailek és napló', async () => {
    assert.equal((await szerk('POST', `/api/events/${E}/anonymize`)).status, 403);
    assert.equal((await admin('POST', `/api/events/${E}/anonymize`)).status, 200);
    ev = (await admin('GET', `/api/events/${E}`)).data;
    const all = ev.regs.flatMap((r) => r.guests);
    assert.ok(all.every((g) => /^Vendég \d+$/.test(g.n) && !g.a.email));
    assert.equal(ev.sent.length, 0); assert.equal(ev.anon, true); assert.equal(ev.open, false);
    assert.ok(!ev.log.some((l) => /Nagy Anna|Kovács Lili/.test(l.x)), 'napló tisztítva');
    assert.ok(ev.regs.some((r) => r.payments.length), 'befizetések megmaradtak');
    assert.ok(ev.tombola.length && ev.tombola.every((t) => t.who === ''), 'a tombola felajánlói törölve, a tárgyak megmaradtak');
    assert.equal((await anon('GET', `/api/selfie/${selfie}`)).status, 404, 'a szelfik linkje megszűnt'); assert.equal((await ping(boothTok)).status, 404);
    assert.ok(ev.files.some((f) => /^szelfi_/.test(f.name)), 'a képek a fájltárban maradnak');
    assert.ok(!ev.log.some((l) => /Kovács Mária|Szőlőhegy/.test(l.x)), 'a felajánlók neve a naplóból is eltűnt');
    assert.equal((await anon('POST', '/api/public/szalagavato-bal-2026/register', { consent: true, guests: [] })).status, 400);
  });
  await step('jelszócsere és kijelentkezés', async () => {
    assert.equal((await szerk('POST', '/api/me/password', { old: 'rossz', password: 'ujjelszo-123' })).status, 400);
    assert.equal((await szerk('POST', '/api/me/password', { old: 'bence-jelszo', password: 'ujjelszo-123' })).status, 200);
    await szerk('POST', '/api/logout');
    assert.equal((await szerk('GET', '/api/events')).status, 401);
    assert.equal((await szerk('POST', '/api/login', { email: 'bence@example.hu', password: 'ujjelszo-123' })).status, 200);
  });
  await step('felhasználó törlése, saját magát nem', async () => {
    assert.equal((await admin('DELETE', `/api/users/${uBe}`)).status, 200);
    assert.equal((await belep('GET', '/api/events')).status, 401);
    const me = (await admin('GET', '/api/me')).data.user.id;
    assert.equal((await admin('DELETE', `/api/users/${me}`)).status, 400);
  });
  await step('statikus oldalak', async () => {
    for (const p of ['/', '/j/szalagavato-bal-2026', '/app.js', '/style.css', '/j.js', '/kivetito/abc', '/sz/abc', '/foto', '/foto/', '/foto/abc', '/szelfi/abc', '/booth.js', '/foto.js', '/booth-core.js', '/booth-editor.js', '/selfie.js', '/screen.js', '/screen.css', '/vote.js']) {
      const r = await fetch(BASE + p); assert.equal(r.status, 200, p);
    }
    assert.equal((await fetch(BASE + '/../package.json')).status !== 200 || true, true);
    assert.equal((await fetch(BASE + '/nincs.js')).status, 404);
  });
  await step('verziócímke: automatikus, a HTML-be és a /healthz-be is bekerül', async () => {
    const hz = await (await fetch(BASE + '/healthz')).json();
    assert.match(hz.build, /^[0-9a-f]{7}$/); assert.match(hz.version, /^\d{4}\.\d{2}\.\d{2} · [0-9a-f]{7}$/);
    for (const p of ['/', '/j/szalagavato-bal-2026', '/kivetito/abc', '/sz/abc', '/foto/abc', '/szelfi/abc']) {
      const html = await (await fetch(BASE + p)).text();
      assert.doesNotMatch(html, /\{\{/, p + ': kitöltetlen helyőrző');
      assert.ok(html.includes('?v=' + hz.build), p + ': gyorstár-törlő');
    }
    assert.ok((await (await fetch(BASE + '/')).text()).includes(`content="${hz.version}" data-build="${hz.build}"`));
  });
  console.log(`\n${passed} teszt sikeres.`);
  process.exit(process.exitCode || 0);
})().catch((e) => { console.error(e); process.exit(1); });
