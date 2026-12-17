'use strict';
const nodemailer = require('nodemailer');
const QRCode = require('qrcode');
const db = require('./db');
const D = require('./defaults');
const { ft, huDate } = require('./util');

const SMTP_HOST = process.env.SMTP_HOST || '';
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const MAIL_FROM = process.env.MAIL_FROM || 'nyitany@localhost';
// A MAIL_FROM-ból csak a címet használjuk; a feladó neve eseményes levélnél „Esemény neve | Nyitány”
// (elöl az esemény, hogy a postafiók levágásakor is látszódjon), rendszerlevélnél „Nyitány”.
const FROM_ADDRESS = (MAIL_FROM.match(/<([^>]+)>/) || [, MAIL_FROM])[1].trim();
const SYSTEM_NAME = 'Nyitány';
const sender = (eventName) => {
  const ev = String(eventName || '').replace(/[\r\n]+/g, ' ').trim();
  return { name: ev ? `${ev} | ${SYSTEM_NAME}` : SYSTEM_NAME, address: FROM_ADDRESS };
};

let transport = null;
const testSent = [];
if (SMTP_HOST === 'test') {
  // csak automata tesztekhez: a leveleket memóriában tartja (a "fail" szót tartalmazó címet elutasítja)
  transport = { sendMail: async (m) => { if (String(m.to.address).includes('fail')) throw new Error('SMTP elutasította'); testSent.push(m); return {}; } };
} else if (SMTP_HOST) {
  transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : SMTP_PORT === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
  });
}

const VARS = ['név', 'esemény', 'dátum', 'helyszín', 'asztal', 'jegyek', 'fizetendő', 'befizetve', 'hátralék', 'kód'];
const fill = (s, v) => String(s).replace(/\{([^}]+)\}/g, (m, k) => (k in v ? v[k] : m));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** A sablonváltozók egy vendégre. ctx: {event, reg, guests, tts, tables, paid} */
function vars(ctx, guest) {
  const { event, guests, tts, tables, paid } = ctx;
  const tName = (id) => (tts.find((t) => t.id === id) || {}).name || '';
  const price = (id) => (tts.find((t) => t.id === id) || {}).price || 0;
  const sup = Number(ctx.reg.support_qty) || 0;
  const total = guests.reduce((s, g) => s + price(g.ticket_type_id), 0) + sup * Number(event.support_price);
  const isBooker = guests[0] && guests[0].id === guest.id;
  const tableName = (g) => (tables.find((t) => t.id === g.table_id) || {}).name;
  const tableNames = [...new Set((isBooker ? guests : [guest]).map(tableName).filter(Boolean))];
  const counts = [];
  for (const g of guests) { const n = tName(g.ticket_type_id), c = counts.find((x) => x.n === n); if (c) c.c++; else counts.push({ n, c: 1 }); }
  return {
    'név': guest.name,
    'esemény': event.name,
    'dátum': huDate(event.event_date) + (event.event_time ? ', ' + event.event_time : ''),
    'helyszín': event.venue,
    'asztal': tableNames.length ? tableNames.join(', ') : 'az ülésrend még készül',
    'jegyek': isBooker ? counts.map((x) => `${x.c} db ${x.n}`).join(', ') + (guests.length > 1 ? ` (összesen ${guests.length} fő)` : '') + (sup ? `, valamint ${sup} db ${event.support_name}` : '') : tName(guest.ticket_type_id),
    'fizetendő': ft(total),
    'befizetve': ft(paid),
    'hátralék': ft(Math.max(0, total - paid)),
    'kód': guest.code,
  };
}

/** Egy esemény sablonja (tárgy és szöveg); ami nincs átírva, az az alapszöveg. */
function tplOf(event, key) {
  return {
    subject: event[`mail_${key}_subject`] || D.mails[key + '_subject'],
    body: event[`mail_${key}_body`] || D.mails[key + '_body'],
  };
}
/** Az eseményhez tartozó, minden sablonban használható mezők. */
const eventVars = (event) => ({
  'esemény': event.name,
  'dátum': huDate(event.event_date) + (event.event_time ? ', ' + event.event_time : ''),
  'helyszín': event.venue,
});

async function loadCtx(regId) {
  const reg = await db.one('SELECT * FROM registrations WHERE id=$1', [regId]);
  if (!reg) return null;
  const event = await db.one('SELECT * FROM events WHERE id=$1', [reg.event_id]);
  const guests = await db.q('SELECT * FROM guests WHERE registration_id=$1 ORDER BY pos', [regId]);
  const tts = await db.q('SELECT id, name, price FROM ticket_types WHERE event_id=$1', [reg.event_id]);
  const tables = await db.q('SELECT id, name FROM seat_tables WHERE event_id=$1', [reg.event_id]);
  const p = await db.one('SELECT COALESCE(SUM(amount),0)::int AS s FROM payments WHERE registration_id=$1', [regId]);
  return { event, reg, guests, tts, tables, paid: Number(p.s) };
}

/** A levélben küldött belépők: a foglaló a társaság összes belépőjét megkapja, más csak a sajátját. */
const passesFor = (ctx, g) => (ctx.guests[0] && ctx.guests[0].id === g.id ? ctx.guests : [g]);

async function deliver(row, guest, passes, subject, text, eventName) {
  if (!transport) {
    await db.run(`UPDATE emails_sent SET status='failed', error=$2 WHERE id=$1`, [row.id, 'Nincs beállítva SMTP szerver (SMTP_HOST)']);
    return false;
  }
  try {
    const many = passes.length > 1;
    const attachments = [];
    let boxes = '';
    for (const [i, p] of passes.entries()) {
      const cid = i ? `qr${i}@nyitany` : 'qr@nyitany';
      attachments.push({ filename: `belepo-${p.code}.png`, content: await QRCode.toBuffer(p.code, { width: 360, margin: 1 }), cid });
      boxes += `<div style="margin-top:${i ? 12 : 20}px;padding:14px;border:1px dashed #d9c3cb;border-radius:12px;text-align:center">
${many ? `<div style="margin-bottom:8px;font-weight:bold">${i + 1}. belépő</div>` : ''}<img src="cid:${cid}" width="180" height="180" alt="QR-kód: ${esc(p.code)}" style="display:block;margin:0 auto">
<div style="margin-top:8px;font:bold 16px monospace">${esc(p.code)}</div></div>`;
    }
    const note = many ? `<p style="margin:20px 0 0;font-weight:bold">${passes.length} belépő: mindenki egy kóddal lép be. Továbbküldheted őket a társaságodnak, vagy a bejáratnál egyszerre is felmutathatod.</p>` : '';
    const html = `<!doctype html><html><body style="margin:0;background:#f6eef1;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#1d1318">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">
<div style="background:#7a1f3d;color:#ffffff;padding:18px 24px;font:bold 22px Georgia,serif">${esc(eventName)}</div>
<div style="padding:22px 24px;font-size:15px;line-height:1.6">${esc(text).replace(/\n/g, '<br>')}
${note}${boxes}</div></div></body></html>`;
    await transport.sendMail({
      from: sender(eventName),
      to: { name: guest.name, address: row.to_email },
      subject,
      text: `${text}\n\n${many ? 'Belépőkódok: ' : 'Belépőkód: '}${passes.map((p) => p.code).join(', ')}`,
      html,
      attachments,
    });
    await db.run(`UPDATE emails_sent SET status='sent', error=NULL WHERE id=$1`, [row.id]);
    return true;
  } catch (err) {
    console.error('E-mail hiba:', err.message);
    await db.run(`UPDATE emails_sent SET status='failed', error=$2 WHERE id=$1`, [row.id, String(err.message).slice(0, 500)]);
    return false;
  }
}

/**
 * Sablon kiküldése egy jelentkezés megadott vendégeinek (alapból a foglalónak).
 * Visszaadja a címzettek számát; a tényleges küldés a háttérben történik.
 */
async function sendTemplate(regId, template, sentBy, guestIds = null) {
  const ctx = await loadCtx(regId);
  if (!ctx) return 0;
  const targets = (guestIds ? ctx.guests.filter((g) => guestIds.includes(g.id)) : ctx.guests.slice(0, 1))
    .filter((g) => g.answers && g.answers.email);
  const { subject: subjT, body: bodyT } = tplOf(ctx.event, template);
  const jobs = [];
  for (const g of targets) {
    const v = vars(ctx, g);
    const subject = fill(subjT, v).slice(0, 300);
    const text = fill(bodyT, v);
    const row = await db.one(
      `INSERT INTO emails_sent (event_id, guest_id, to_email, to_name, subject, template, sent_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, to_email`,
      [ctx.event.id, g.id, g.answers.email, g.name, subject, template, sentBy]
    );
    jobs.push(() => deliver(row, g, passesFor(ctx, g), subject, text, ctx.event.name));
  }
  queue(jobs);
  return targets.length;
}

/**
 * Üdvözlő levél egy újonnan felvett felhasználónak: hogyan lép be, mit lát.
 * A jelszót szándékosan NEM küldjük el: azt az adminisztrátor személyesen adja át.
 * Visszaadja, hogy sorba állt-e a levél (false, ha nincs SMTP).
 */
function sendWelcome({ name, email, role, loginUrl, invitedBy }) {
  if (!transport) return false;
  const admin = role === 'admin';
  const subject = 'Üdvözlünk a Nyitányban!';
  const text = `Kedves ${name}!

${invitedBy} felvett téged a Nyitányba, a bálok és rendezvények szervezőfelületére, ${admin ? 'adminisztrátorként' : 'segédként'}.

Belépés: ${loginUrl}
Felhasználónév: ${email}
Kezdő jelszó: ${invitedBy} személyesen adja át neked.

${admin
    ? 'Adminisztrátorként minden eseményt látsz, új eseményt hozhatsz létre, és te kezeled a felhasználókat is.'
    : 'Segédként azokon az eseményeken dolgozol, amelyekhez hozzárendelnek, és csak azokat a lapokat látod, amelyekhez hozzáférést kaptál (például jelentkezések, befizetések, ülésrend, beléptetés).'}

Első lépések:
1. Nyisd meg a fenti címet, és lépj be az e-mail címeddel és a kapott jelszóval.
2. A menü alján a Jelszó gombbal cseréld le a kezdő jelszót egy sajátra.
3. ${admin ? 'Az Események oldalon hozd létre vagy nyisd meg az első eseményt.' : 'Az Események oldalon megtalálod azokat a rendezvényeket, amelyeken dolgozol. Ha még üres, szólj az adminisztrátornak.'}

Ha nem számítottál erre a levélre, nyugodtan hagyd figyelmen kívül.`;
  const html = `<!doctype html><html><body style="margin:0;background:#f6eef1;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#1d1318">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">
<div style="background:#7a1f3d;color:#ffffff;padding:18px 24px;font:bold 22px Georgia,serif">Üdvözlünk a Nyitányban!</div>
<div style="padding:22px 24px;font-size:15px;line-height:1.6">${esc(text).replace(/\n/g, '<br>')}
<p style="margin:24px 0 0;text-align:center"><a href="${esc(loginUrl)}" style="display:inline-block;background:#7a1f3d;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:bold">Belépés</a></p>
</div></div></body></html>`;
  queue([async () => {
    try { await transport.sendMail({ from: sender(), to: { name, address: email }, subject, text, html }); }
    catch (err) { console.error('Üdvözlő e-mail hiba:', err.message); }
  }]);
  return true;
}

/**
 * Szavazólap egy vendégnek. A gombok a szavazóoldalt nyitják meg az adott lehetőséggel előre kijelölve;
 * a szavazat ott, egy megerősítő koppintással rögzül (a levelezők linkellenőrzője így nem szavazhat).
 */
async function sendPoll({ event, guestId, name, email, question, options, url, sentBy }) {
  const eventId = event.id, eventName = event.name, T = tplOf(event, 'poll');
  const v = { 'név': name, ...eventVars(event), 'kérdés': question };
  const subject = fill(T.subject, v).replace(/[\r\n]+/g, ' ').slice(0, 300);
  const intro = fill(T.body, v);
  const row = await db.one(
    `INSERT INTO emails_sent (event_id, guest_id, to_email, to_name, subject, template, sent_by)
     VALUES ($1,$2,$3,$4,$5,'poll',$6) RETURNING id, to_email`, [eventId, guestId, email, name, subject, sentBy]);
  const text = `${intro}\n\n${question}\n\n${options.map((o) => `${o.label}: ${url}?v=${o.id}`).join('\n')}`
  const btn = (o) => `<a href="${esc(url)}?v=${encodeURIComponent(o.id)}" style="display:block;margin:0 0 10px;padding:14px 18px;border:2px solid #7a1f3d;border-radius:10px;color:#7a1f3d;text-decoration:none;font-weight:bold;font-size:16px;text-align:center">${esc(o.label)}</a>`;
  const html = `<!doctype html><html><body style="margin:0;background:#f6eef1;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#1d1318">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">
<div style="background:#7a1f3d;color:#ffffff;padding:18px 24px;font:bold 22px Georgia,serif">${esc(eventName)}</div>
<div style="padding:22px 24px;font-size:15px;line-height:1.6"><p style="margin:0 0 18px">${esc(intro).replace(/\n/g, '<br>')}</p>
<p style="margin:0 0 18px;font-size:20px;font-weight:bold;line-height:1.3">${esc(question)}</p>
${options.map(btn).join('')}
<p style="margin:18px 0 0;font-size:13px;color:#6e6e6e">Ezt a levelet ne továbbítsd: a gombok a te szavazatodat rögzítik.</p>
</div></div></body></html>`;
  queue([async () => {
    if (!transport) { await db.run(`UPDATE emails_sent SET status='failed', error=$2 WHERE id=$1`, [row.id, 'Nincs beállítva SMTP szerver (SMTP_HOST)']); return; }
    try {
      await transport.sendMail({ from: sender(eventName), to: { name, address: email }, subject, text, html });
      await db.run(`UPDATE emails_sent SET status='sent', error=NULL WHERE id=$1`, [row.id]);
    } catch (err) {
      console.error('E-mail hiba:', err.message);
      await db.run(`UPDATE emails_sent SET status='failed', error=$2 WHERE id=$1`, [row.id, String(err.message).slice(0, 500)]);
    }
  }]);
}

/** Egyszerű, QR-kód nélküli értesítő levél egy eseményhez (pl. várólista). */
async function sendNotice({ eventId, eventName, guestId = null, name, email, subject, text, template, sentBy }) {
  subject = String(subject).replace(/[\r\n]+/g, ' ').slice(0, 300);
  const row = await db.one(
    `INSERT INTO emails_sent (event_id, guest_id, to_email, to_name, subject, template, sent_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [eventId, guestId, email, name, subject, template, sentBy]);
  const html = `<!doctype html><html><body style="margin:0;background:#f6eef1;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#1d1318">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">
<div style="background:#7a1f3d;color:#ffffff;padding:18px 24px;font:bold 22px Georgia,serif">${esc(eventName)}</div>
<div style="padding:22px 24px;font-size:15px;line-height:1.6">${esc(text).replace(/\n/g, '<br>')}</div></div></body></html>`;
  queue([async () => {
    if (!transport) { await db.run(`UPDATE emails_sent SET status='failed', error=$2 WHERE id=$1`, [row.id, 'Nincs beállítva SMTP szerver (SMTP_HOST)']); return; }
    try {
      await transport.sendMail({ from: sender(eventName), to: { name, address: email }, subject, text, html });
      await db.run(`UPDATE emails_sent SET status='sent', error=NULL WHERE id=$1`, [row.id]);
    } catch (err) {
      console.error('E-mail hiba:', err.message);
      await db.run(`UPDATE emails_sent SET status='failed', error=$2 WHERE id=$1`, [row.id, String(err.message).slice(0, 500)]);
    }
  }]);
}

/**
 * Szelfik egy vendégnek: a képek a levélben (mellékletként is menthetők), mindegyik alatt letöltési linkkel.
 * Ha együtt túl nagyok egy levélhez, csak a linkek mennek. photos: [{id, name, size, url}]
 */
const SELFIE_ATTACH_MAX = 15 * 1024 * 1024;
async function sendSelfies({ event, guestId = null, name, email, note, photos, until, sentBy }) {
  const many = photos.length > 1, subject = `${many ? 'A szelfijeid' : 'A szelfid'}: ${event.name}`.replace(/[\r\n]+/g, ' ').slice(0, 300);
  const row = await db.one(
    `INSERT INTO emails_sent (event_id, guest_id, to_email, to_name, subject, template, sent_by)
     VALUES ($1,$2,$3,$4,$5,'szelfi',$6) RETURNING id`, [event.id, guestId, email, name, subject, sentBy]);
  const intro = `Kedves ${name || 'Vendégünk'}!\n\n${note ? note + '\n\n' : ''}Itt ${many ? `van a(z) ${photos.length} kép, amely` : 'a kép, amely'} a(z) ${event.name} szelfi-automatájával készült rólad.`;
  const foot = `A letöltési ${many ? 'linkek' : 'link'} eddig működik: ${huDate(until)}.`;
  const attach = photos.reduce((s, p) => s + Number(p.size), 0) <= SELFIE_ATTACH_MAX;
  const box = (p, i) => `<div style="margin-top:20px;text-align:center">${attach ? `<img src="cid:szelfi${i}@nyitany" width="512" alt="Szelfi" style="display:block;width:100%;max-width:512px;height:auto;margin:0 auto 12px">` : ''}
<a href="${esc(p.url)}" style="display:inline-block;background:#7a1f3d;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:bold">${many ? `${i + 1}. kép letöltése` : 'Kép letöltése'}</a></div>`;
  const html = `<!doctype html><html><body style="margin:0;background:#f6eef1;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#1d1318">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">
<div style="background:#7a1f3d;color:#ffffff;padding:18px 24px;font:bold 22px Georgia,serif">${esc(event.name)}</div>
<div style="padding:22px 24px;font-size:15px;line-height:1.6">${esc(intro).replace(/\n/g, '<br>')}
${photos.map(box).join('')}
<p style="margin:20px 0 0;font-size:13px;color:#6e6e6e">${esc(foot)}</p></div></div></body></html>`;
  queue([async () => {
    if (!transport) { await db.run(`UPDATE emails_sent SET status='failed', error=$2 WHERE id=$1`, [row.id, 'Nincs beállítva SMTP szerver (SMTP_HOST)']); return; }
    try {
      // a képeket csak küldéskor olvassuk be, hogy a sorban álló levelek ne foglaljanak memóriát
      const attachments = [];
      if (attach) for (const [i, p] of photos.entries()) {
        const f = await db.one('SELECT data FROM event_files WHERE id=$1', [p.id]);
        if (!f) throw new Error('A képet közben törölték.');
        attachments.push({ filename: p.name, content: f.data, contentType: 'image/jpeg', cid: `szelfi${i}@nyitany` });
      }
      await transport.sendMail({ from: sender(event.name), to: { name, address: email }, subject, text: `${intro}\n\n${photos.map((p) => p.url).join('\n')}\n\n${foot}`, html, attachments });
      await db.run(`UPDATE emails_sent SET status='sent', error=NULL WHERE id=$1`, [row.id]);
    } catch (err) {
      console.error('E-mail hiba:', err.message);
      await db.run(`UPDATE emails_sent SET status='failed', error=$2 WHERE id=$1`, [row.id, String(err.message).slice(0, 500)]);
    }
  }]);
}

/** Visszaigazolás a várólistára feliratkozónak, az esemény sablonjával. */
function sendWaitlist({ event, name, email, people, pos }) {
  const T = tplOf(event, 'wait');
  const v = { 'név': name, ...eventVars(event), 'létszám': String(people), 'sorszám': String(pos) };
  return sendNotice({ eventId: event.id, eventName: event.name, name, email, template: 'varolista', sentBy: 'Jelentkezési oldal', subject: fill(T.subject, v), text: fill(T.body, v) });
}

// Egyszerű sor: egyszerre egy levél megy ki, hogy az SMTP szolgáltató ne fojtsa vissza.
const pending = [];
let running = false;
function queue(jobs) {
  pending.push(...jobs);
  if (running) return;
  running = true;
  (async () => {
    while (pending.length) {
      const job = pending.shift();
      try { await job(); } catch (e) { console.error(e); }
    }
    running = false;
  })();
}
const idle = () => new Promise((r) => { const t = setInterval(() => { if (!running && !pending.length) { clearInterval(t); r(); } }, 50); });

module.exports = { __sent: testSent, sendTemplate, sendWelcome, sendPoll, sendNotice, sendSelfies, sendWaitlist, tplOf, VARS, fill, vars, smtpConfigured: () => !!transport, idle };
