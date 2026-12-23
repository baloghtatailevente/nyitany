'use strict';
const db = require('./db');
const mail = require('./mail');
const D = require('./defaults');
const crypto = require('crypto');
const QRCode = require('qrcode');
const { HttpError, bad, slugify, randomCode, hashPassword, verifyPassword, isoDate, ms, str, int, isEmail, ft } = require('./util');

const METHODS = ['Készpénz', 'Átutalás', 'Bankkártya'];
const routes = [];
/** Útvonal: auth = 'user' (bejelentkezett), 'admin', vagy 'public'. opts.raw: nyers törzs (fájl), legfeljebb ennyi bájt.
    opts.pre: a törzs beolvasása előtt fut (nyilvános feltöltésnél itt derül ki, hogy érvényes-e a link). */
function R(method, pattern, auth, handler, opts = {}) {
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$');
  routes.push({ method, re, auth, handler, raw: opts.raw || 0, pre: opts.pre || null });
}

const forbidden = () => new HttpError(403, 'Ehhez nincs jogosultságod.');
const notFound = (what) => new HttpError(404, `Nem található: ${what}`);
const id = (v, name = 'azonosító') => int(v, name, { min: 1, max: 2147483647 });

/**
 * Területek, amelyekhez egy segéd eseményenként hozzáférhet. Az adminisztrátor mindenhez hozzáfér,
 * a Beállítások lap pedig csak az övé.
 */
const AREAS = ['attekintes', 'jel', 'fiz', 'ules', 'belep', 'ruhatar', 'kivetito', 'szavazas', 'tombola', 'szelfi', 'email', 'naplo'];
const AREA_NAMES = { attekintes: 'áttekintés', jel: 'jelentkezések', fiz: 'befizetések', ules: 'ülésrend', belep: 'beléptetés', ruhatar: 'ruhatár', kivetito: 'kivetítő', szavazas: 'szavazás', tombola: 'tombola', szelfi: 'szelfi-automata', email: 'e-mail', naplo: 'napló' };
const cleanPerms = (v) => (Array.isArray(v) ? AREAS.filter((a) => v.includes(a)) : []);
// a régi level oszlop is kitöltve marad (a NOT NULL és a CHECK miatt)
const levelFor = (perms) => (perms.length === 1 && perms[0] === 'belep' ? 'belep' : 'szerk');

async function accessOf(user, eventId) {
  if (user.role === 'admin') return { lvl: 'admin', perms: AREAS, uid: user.id };
  const r = await db.one('SELECT perms FROM event_staff WHERE event_id=$1 AND user_id=$2', [eventId, user.id]);
  return r ? { lvl: 'staff', perms: cleanPerms(r.perms), uid: user.id } : null;
}
/** kind: 'any' (bármely hozzárendelt), 'admin', egy terület (pl. 'jel'), vagy területek tömbje (bármelyik elég). */
async function need(user, eventId, kind) {
  const e = await db.one('SELECT id FROM events WHERE id=$1', [eventId]);
  if (!e) throw notFound('esemény');
  const acc = await accessOf(user, eventId);
  if (!acc) throw forbidden();
  if (kind === 'admin' && acc.lvl !== 'admin') throw forbidden();
  if (kind !== 'any' && kind !== 'admin' && ![].concat(kind).some((k) => acc.perms.includes(k))) throw forbidden();
  return acc;
}
async function eventOf(table, rowId) {
  const allowed = { tombola_items: 1, ticket_types: 1, seat_tables: 1, registrations: 1, guests: 1, polls: 1, event_files: 1, file_folders: 1, waitlist: 1 };
  if (!allowed[table]) throw new Error('bad table');
  const r = await db.one(`SELECT event_id FROM ${table} WHERE id=$1`, [rowId]);
  if (!r) throw notFound('elem');
  return r.event_id;
}
const log = (t, eventId, who, text) => t.run('INSERT INTO audit_log (event_id, user_name, text) VALUES ($1,$2,$3)', [eventId, who, text]);

async function regMoney(t, regId) {
  const r = await t.one(
    `SELECT ((SELECT COALESCE(SUM(tt.price),0) FROM guests g JOIN ticket_types tt ON tt.id=g.ticket_type_id WHERE g.registration_id=$1)
             + (SELECT r.support_qty * e.support_price FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.id=$1))::int AS total,
            (SELECT COALESCE(SUM(amount),0) FROM payments WHERE registration_id=$1)::int AS paid`, [regId]);
  return { total: Number(r.total), paid: Number(r.paid) };
}
const fullyPaid = (m) => m.total > 0 && m.paid >= m.total;
const activeCount = async (t, eventId) => Number((await t.one(
  `SELECT COUNT(*)::int AS c FROM guests g JOIN registrations r ON r.id=g.registration_id WHERE r.event_id=$1 AND NOT r.cancelled`, [eventId])).c);

/** Jegytípusonként eladott darabszám; excludeRegId jelentkezése kimarad a számolásból. */
const soldByType = (t, eid, excludeRegId = null) => t.q(
  `SELECT tt.id, tt.name, tt.quota,
     (SELECT COUNT(*)::int FROM guests g JOIN registrations r ON r.id=g.registration_id
      WHERE g.ticket_type_id=tt.id AND NOT r.cancelled AND ($2::int IS NULL OR r.id <> $2)) AS sold
   FROM ticket_types tt WHERE tt.event_id=$1`, [eid, excludeRegId]);

/** want: Map(jegytípus id -> hány darab kerül bele). Hibát dob, ha nem fér a keretbe. */
async function checkQuota(t, eid, want, excludeRegId = null) {
  if (!want || !want.size) return;
  for (const row of await soldByType(t, eid, excludeRegId)) {
    if (row.quota == null) continue;
    const add = want.get(Number(row.id)) || 0;
    if (!add) continue;
    const free = Number(row.quota) - Number(row.sold);
    if (add > free) throw bad(free > 0 ? `${row.name}: már csak ${free} jegy maradt, ${add} kellene.` : `${row.name}: elfogyott.`);
  }
}
const countByType = (gs) => { const m = new Map(); for (const g of gs) m.set(Number(g.tt), (m.get(Number(g.tt)) || 0) + 1); return m; };

// ---------------------------------------------------------------- belépés
R('POST', '/api/login', 'public', async (ctx) => {
  ctx.limit('login', 10, 60_000);
  const email = str(ctx.body.email, 'e-mail cím', { min: 1, max: 200 });
  const pw = str(ctx.body.password, 'jelszó', { min: 1, max: 200 });
  const u = await db.one('SELECT * FROM users WHERE lower(email)=lower($1) AND active', [email]);
  if (!u || !(await verifyPassword(pw, u.pass_hash))) throw new HttpError(401, 'Hibás e-mail cím vagy jelszó.');
  await ctx.startSession(u.id);
  return { user: pubUser(u) };
});
R('POST', '/api/logout', 'public', async (ctx) => { await ctx.endSession(); return { ok: true }; });
R('GET', '/api/me', 'user', async (ctx) => ({ user: pubUser(ctx.user), smtp: mail.smtpConfigured() }));
R('POST', '/api/me/password', 'user', async (ctx) => {
  const old = str(ctx.body.old, 'jelenlegi jelszó', { min: 1, max: 200 });
  const pw = str(ctx.body.password, 'új jelszó', { min: 8, max: 200 });
  const u = await db.one('SELECT pass_hash FROM users WHERE id=$1', [ctx.user.id]);
  if (!(await verifyPassword(old, u.pass_hash))) throw bad('A jelenlegi jelszó nem stimmel.');
  await db.run('UPDATE users SET pass_hash=$2 WHERE id=$1', [ctx.user.id, await hashPassword(pw)]);
  return { ok: true };
});
/** Az alkalmazás nyilvános címe a levelekbe: APP_URL, ennek híján a kérés Origin/Host fejléce. */
const appUrl = (req) => {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  if (process.env.DOMAIN) return `https://${process.env.DOMAIN}`;
  if (req.headers.origin) return req.headers.origin;
  return `http://${req.headers.host || 'localhost'}`;
};
const pubUser = (u) => ({ id: String(u.id), name: u.name, email: u.email, role: u.role });

// ---------------------------------------------------------------- felhasználók
R('GET', '/api/users', 'admin', async () => {
  const users = await db.q('SELECT id, name, email, role, active FROM users ORDER BY role, name');
  const staff = await db.q('SELECT s.user_id, s.perms, e.id, e.name FROM event_staff s JOIN events e ON e.id=s.event_id ORDER BY e.event_date DESC');
  return users.map((u) => ({ ...pubUser(u), active: u.active, events: staff.filter((s) => s.user_id === u.id).map((s) => ({ id: String(s.id), name: s.name, perms: cleanPerms(s.perms) })) }));
});
R('POST', '/api/users', 'admin', async (ctx) => {
  const name = str(ctx.body.name, 'név', { min: 1, max: 120 });
  const email = str(ctx.body.email, 'e-mail cím', { min: 3, max: 200 });
  if (!isEmail(email)) throw bad('Hibás e-mail cím.');
  const role = ctx.body.role === 'admin' ? 'admin' : 'user';
  const pw = str(ctx.body.password, 'jelszó', { min: 8, max: 200 });
  if (await db.one('SELECT 1 AS x FROM users WHERE lower(email)=lower($1)', [email])) throw bad('Ezzel az e-mail címmel már van felhasználó.');
  const u = await db.one('INSERT INTO users (name, email, role, pass_hash) VALUES ($1,$2,$3,$4) RETURNING *', [name, email, role, await hashPassword(pw)]);
  const welcome = ctx.body.welcome === false ? false
    : mail.sendWelcome({ name: u.name, email: u.email, role: u.role, loginUrl: appUrl(ctx.req), invitedBy: ctx.user.name });
  return { ...pubUser(u), welcome };
});
R('PATCH', '/api/users/:uid', 'admin', async (ctx) => {
  const uid = id(ctx.params.uid);
  const u = await db.one('SELECT * FROM users WHERE id=$1', [uid]);
  if (!u) throw notFound('felhasználó');
  const b = ctx.body;
  if (b.name !== undefined) await db.run('UPDATE users SET name=$2 WHERE id=$1', [uid, str(b.name, 'név', { min: 1, max: 120 })]);
  if (b.role !== undefined) {
    if (uid === ctx.user.id) throw bad('A saját szerepkörödet nem módosíthatod.');
    await db.run('UPDATE users SET role=$2 WHERE id=$1', [uid, b.role === 'admin' ? 'admin' : 'user']);
  }
  if (b.password !== undefined) {
    await db.run('UPDATE users SET pass_hash=$2 WHERE id=$1', [uid, await hashPassword(str(b.password, 'jelszó', { min: 8, max: 200 }))]);
    await db.run('DELETE FROM sessions WHERE user_id=$1', [uid]);
  }
  return { ok: true };
});
R('DELETE', '/api/users/:uid', 'admin', async (ctx) => {
  const uid = id(ctx.params.uid);
  if (uid === ctx.user.id) throw bad('Saját magadat nem törölheted.');
  await db.run('DELETE FROM users WHERE id=$1', [uid]);
  return { ok: true };
});

// ---------------------------------------------------------------- események
R('GET', '/api/events', 'user', async (ctx) => {
  const admin = ctx.user.role === 'admin';
  const rows = await db.q(
    `SELECT e.id, e.name, e.slug, e.event_date, e.event_time, e.venue, e.capacity, e.anonymized, s.perms,
       (SELECT COUNT(*) FROM guests g JOIN registrations r ON r.id=g.registration_id WHERE r.event_id=e.id AND NOT r.cancelled)::int AS guests,
       (SELECT COALESCE(SUM(p.amount),0) FROM payments p JOIN registrations r ON r.id=p.registration_id WHERE r.event_id=e.id AND NOT r.cancelled)::int AS paid,
       ((SELECT COALESCE(SUM(tt.price),0) FROM guests g JOIN registrations r ON r.id=g.registration_id JOIN ticket_types tt ON tt.id=g.ticket_type_id WHERE r.event_id=e.id AND NOT r.cancelled)
        + (SELECT COALESCE(SUM(r.support_qty),0) FROM registrations r WHERE r.event_id=e.id AND NOT r.cancelled) * e.support_price)::int AS total
     FROM events e LEFT JOIN event_staff s ON s.event_id=e.id AND s.user_id=$1
     WHERE $2 OR s.user_id IS NOT NULL
     ORDER BY e.event_date DESC`, [ctx.user.id, admin]);
  return rows.map((e) => ({ id: String(e.id), name: e.name, slug: e.slug, date: isoDate(e.event_date), time: e.event_time, venue: e.venue, cap: e.capacity,
    anon: e.anonymized, lvl: admin ? 'admin' : 'staff', perms: admin ? AREAS : cleanPerms(e.perms), guests: Number(e.guests), paid: Number(e.paid), total: Number(e.total) }));
});

/** Eseményenként kikapcsolható funkciók. */
const FEATURES = ['ruhatar', 'kivetito', 'szavazas', 'tombola', 'szelfi', 'fajl', 'szek'];
const FEATURE_NAMES = { ruhatar: 'Ruhatár', kivetito: 'Kivetítő', szavazas: 'Szavazás', tombola: 'Tombola', szelfi: 'Szelfi-automata', fajl: 'Fájltár', szek: 'Székre ültetés' };
/** Székre ültetés: kikapcsolva a széket sehol nem mutatjuk (a háttérben megmarad, visszakapcsoláskor újra látszik). */
const seatsOn = (e) => !(e.features_off || []).includes('szek');

function eventInput(b, partial) {
  const o = {};
  const has = (k) => b[k] !== undefined;
  if (!partial || has('name')) o.name = str(b.name, 'esemény neve', { min: 1, max: 200 });
  if (!partial || has('date')) {
    o.event_date = str(b.date, 'dátum', { min: 1, max: 10 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.event_date) || isNaN(new Date(o.event_date + 'T12:00:00Z'))) throw bad('Hibás dátum.');
  }
  if (has('time')) { o.event_time = str(b.time, 'kezdés', { max: 5 }); if (o.event_time && !/^\d{2}:\d{2}$/.test(o.event_time)) throw bad('Hibás időpont.'); }
  if (!partial || has('venue')) o.venue = str(b.venue, 'helyszín', { min: 1, max: 200 });
  if (has('cap')) o.capacity = int(b.cap, 'létszámkeret', { min: 1, max: 100000 });
  if (has('open')) o.is_open = !!b.open;
  if (has('waitlistOn')) o.waitlist_on = !!b.waitlistOn;
  if (has('featuresOff')) {
    if (!Array.isArray(b.featuresOff) || b.featuresOff.some((k) => !FEATURES.includes(k))) throw bad('Hibás funkciólista.');
    o.features_off = FEATURES.filter((k) => b.featuresOff.includes(k));
  }
  if (has('gdprText')) o.gdpr_text = str(b.gdprText, 'hozzájárulás szövege', { min: 1, max: 1000 });
  if (has('gdprDays')) o.gdpr_days = int(b.gdprDays, 'törlési idő', { min: 1, max: 3650 });
  if (has('supportOn')) o.support_on = !!b.supportOn;
  if (has('supportName')) o.support_name = str(b.supportName, 'támogatói jegy neve', { min: 1, max: 120 });
  if (has('supportPrice')) o.support_price = int(b.supportPrice, 'támogatói jegy ára', { min: 0, max: 10_000_000 });
  for (const [k, col] of D.templates.flatMap((t) => [[t.key + 'Subject', `mail_${t.key}_subject`], [t.key + 'Body', `mail_${t.key}_body`]]))
    if (has(k)) o[col] = str(b[k], 'e-mail sablon', { min: 1, max: col.endsWith('subject') ? 300 : 20000 });
  return o;
}

R('POST', '/api/events', 'admin', async (ctx) => {
  const o = eventInput(ctx.body, false);
  o.capacity = ctx.body.cap !== undefined ? o.capacity : 100;
  const copyFrom = ctx.body.copyFrom ? id(ctx.body.copyFrom) : null;
  const newId = await db.tx(async (t) => {
    const src = copyFrom ? await t.one('SELECT * FROM events WHERE id=$1', [copyFrom]) : null;
    if (copyFrom && !src) throw notFound('másolandó esemény');
    let slug = slugify(o.name), n = 1;
    while (await t.one('SELECT 1 AS x FROM events WHERE slug=$1', [n > 1 ? `${slug}-${n}` : slug])) n++;
    if (n > 1) slug = `${slug}-${n}`;
    const m = src ? { confirm_subject: src.mail_confirm_subject, confirm_body: src.mail_confirm_body, pre_subject: src.mail_pre_subject, pre_body: src.mail_pre_body } : D.mails;
    const e = await t.one(
      `INSERT INTO events (name, slug, event_date, event_time, venue, capacity, gdpr_text, gdpr_days, mail_confirm_subject, mail_confirm_body, mail_pre_subject, mail_pre_body)
       VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7, 'Hozzájárulok, hogy a szervezők a megadott adataimat az esemény lebonyolításához kezeljék.'),COALESCE($8,30),$9,$10,$11,$12) RETURNING id`,
      [o.name, slug, o.event_date, o.event_time || '', o.venue, o.capacity, src ? src.gdpr_text : null, src ? src.gdpr_days : null, m.confirm_subject, m.confirm_body, m.pre_subject, m.pre_body]);
    if (src) {
      await t.run('UPDATE events SET support_on=$2, support_name=$3, support_price=$4, room_items=$5, screen_msgs=$6::jsonb, screen_names=$7, screen_theme=$8, waitlist_on=$9, features_off=$10, mail_wait_subject=$11, mail_wait_body=$12, mail_poll_subject=$13, mail_poll_body=$14, screen_themes=$15::jsonb, screen_show=$16, mail_change_subject=$17, mail_change_body=$18 WHERE id=$1', [e.id, src.support_on, src.support_name, src.support_price, src.room_items == null ? null : JSON.stringify(src.room_items), JSON.stringify(src.screen_msgs || []), src.screen_names, src.screen_theme, src.waitlist_on, src.features_off || [], src.mail_wait_subject, src.mail_wait_body, src.mail_poll_subject, src.mail_poll_body, JSON.stringify(src.screen_themes || []), src.screen_show, src.mail_change_subject, src.mail_change_body]);
      // a szelfi-automata beállításai és képtervei is átjönnek, a link és a képek nem
      await t.run('UPDATE events SET booth_cfg=$2::jsonb, booth_designs=$3::jsonb WHERE id=$1', [e.id, JSON.stringify(src.booth_cfg || {}), src.booth_designs ? JSON.stringify(src.booth_designs) : null]);
      await t.run('INSERT INTO booth_assets (event_id, id, mime, data) SELECT $1, id, mime, data FROM booth_assets WHERE event_id=$2', [e.id, src.id]);
      await t.run('INSERT INTO ticket_types (event_id, name, price, quota, sort) SELECT $1, name, price, quota, sort FROM ticket_types WHERE event_id=$2', [e.id, src.id]);
      await t.run('INSERT INTO form_fields (event_id, key, label, type, required, who, options, locked, sort) SELECT $1, key, label, type, required, who, options, locked, sort FROM form_fields WHERE event_id=$2', [e.id, src.id]);
      await t.run('INSERT INTO seat_tables (event_id, name, shape, seats, x, y) SELECT $1, name, shape, seats, x, y FROM seat_tables WHERE event_id=$2 ORDER BY id', [e.id, src.id]);
      await t.run('INSERT INTO event_staff (event_id, user_id, level, perms) SELECT $1, user_id, level, perms FROM event_staff WHERE event_id=$2', [e.id, src.id]);
    } else {
      for (const [i, tt] of D.ticketTypes.entries()) await t.run('INSERT INTO ticket_types (event_id, name, price, sort) VALUES ($1,$2,$3,$4)', [e.id, tt.name, tt.price, i]);
      for (const [i, f] of D.fields.entries()) await t.run('INSERT INTO form_fields (event_id, key, label, type, required, who, options, locked, sort) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)', [e.id, f.key, f.label, f.type, f.required, f.who, JSON.stringify(f.options), f.locked, i]);
      for (const tb of D.tables) await t.run('INSERT INTO seat_tables (event_id, name, shape, seats, x, y) VALUES ($1,$2,$3,$4,$5,$6)', [e.id, tb.name, tb.shape, tb.seats, tb.x, tb.y]);
    }
    await log(t, e.id, ctx.user.name, src ? `Esemény létrehozva a(z) ${src.name} másolataként` : 'Esemény létrehozva');
    return e.id;
  });
  return { id: String(newId) };
});

R('GET', '/api/events/:eid', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  return bundle(eid, await need(ctx.user, eid, 'any'));
});

R('PATCH', '/api/events/:eid', 'admin', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'admin');
  const o = eventInput(ctx.body, true);
  const keys = Object.keys(o);
  if (!keys.length) return { ok: true };
  if (o.capacity !== undefined && o.capacity < await activeCount(db, eid)) throw bad('A létszámkeret nem lehet kevesebb a már jelentkezett vendégeknél.');
  const old = keys.includes('features_off') ? await db.one('SELECT features_off FROM events WHERE id=$1', [eid]) : null;
  await db.run(`UPDATE events SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')} WHERE id=$1`, [eid, ...keys.map((k) => o[k])]);
  const what = old ? featureLog(old.features_off || [], o.features_off) : keys.some((k) => k.startsWith('support_')) ? `Támogatói jegy: ${o.support_on === false ? 'kikapcsolva' : o.support_on ? 'bekapcsolva' : 'módosítva'}` : keys.some((k) => k.startsWith('mail_')) ? 'E-mail sablon módosítva' : keys.some((k) => k.startsWith('gdpr')) ? 'Adatvédelmi beállítás módosítva' : keys.includes('waitlist_on') ? `Várólista ${o.waitlist_on ? 'bekapcsolva' : 'kikapcsolva'}` : 'Alapadatok módosítva';
  await log(db, eid, ctx.user.name, what);
  return { ok: true };
});

function featureLog(before, after) {
  const on = before.filter((k) => !after.includes(k)).map((k) => FEATURE_NAMES[k]);
  const off = after.filter((k) => !before.includes(k)).map((k) => FEATURE_NAMES[k]);
  return [on.length ? `Bekapcsolva: ${on.join(', ')}` : '', off.length ? `Kikapcsolva: ${off.join(', ')}` : ''].filter(Boolean).join('; ') || 'Funkciók módosítva';
}

R('DELETE', '/api/events/:eid', 'admin', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'admin');
  if (ctx.body.confirm !== true) throw bad('A törlést meg kell erősíteni.');
  await db.run('DELETE FROM events WHERE id=$1', [eid]);
  return { ok: true };
});

async function bundle(eid, acc) {
  const can = (...a) => a.some((k) => acc.perms.includes(k));
  const e = await db.one('SELECT * FROM events WHERE id=$1', [eid]);
  const [staff, tts, fields, tables, regs, guests, pays, logRows, sent, files, polls, wait] = await Promise.all([
    db.q('SELECT user_id, perms FROM event_staff WHERE event_id=$1', [eid]),
    db.q('SELECT id, name, price, quota FROM ticket_types WHERE event_id=$1 ORDER BY sort, id', [eid]),
    db.q('SELECT * FROM form_fields WHERE event_id=$1 ORDER BY sort, key', [eid]),
    db.q('SELECT * FROM seat_tables WHERE event_id=$1 ORDER BY id', [eid]),
    db.q('SELECT * FROM registrations WHERE event_id=$1 ORDER BY created_at', [eid]),
    db.q('SELECT * FROM guests WHERE event_id=$1 ORDER BY registration_id, pos', [eid]),
    db.q('SELECT p.* FROM payments p JOIN registrations r ON r.id=p.registration_id WHERE r.event_id=$1 ORDER BY p.created_at', [eid]),
    db.q('SELECT user_name, text, created_at FROM audit_log WHERE event_id=$1 ORDER BY created_at DESC, id DESC LIMIT 500', [eid]),
    db.q('SELECT * FROM emails_sent WHERE event_id=$1 ORDER BY created_at DESC, id DESC LIMIT 300', [eid]),
    filesBundle(eid, acc),
    can('szavazas') ? pollList(eid) : [],
    can('jel') ? db.q('SELECT * FROM waitlist WHERE event_id=$1 ORDER BY created_at, id', [eid]) : [],
  ]);
  // a vendégek megadott adatai (e-mail, telefon, válaszok) csak annak járnak, aki a jelentkezésekkel vagy levelekkel dolgozik
  const personal = can('jel', 'fiz', 'email');
  const tombola = can('tombola') ? await db.q('SELECT * FROM tombola_items WHERE event_id=$1 ORDER BY no', [eid]) : [];
  const pairs = can('kivetito') ? await db.q('SELECT * FROM screen_pairs WHERE event_id=$1 AND dev IS NOT NULL ORDER BY paired_at', [eid]) : [];
  return {
    id: String(e.id), name: e.name, slug: e.slug, date: isoDate(e.event_date), time: e.event_time, venue: e.venue, cap: e.capacity,
    support: { on: e.support_on, name: e.support_name, price: Number(e.support_price) },
    room: { items: e.room_items || null, ver: Number(e.room_ver) },
    screen: can('kivetito') ? { token: e.screen_token, msgs: e.screen_msgs || [], names: e.screen_names, theme: e.screen_theme, themes: e.screen_themes || [], show: Number(e.screen_show), pairs: pairs.map(pairOut) } : null,
    files: files.files, folders: files.folders, fused: files.used, fpeople: files.people,
    polls,
    booth: can('szelfi') ? await boothBundle(e) : null,
    tombola: can('tombola') ? tombola.map(tombolaOut) : null,
    open: e.is_open, waitOn: e.waitlist_on, anon: e.anonymized, off: e.features_off || [],
    // várólista: a jelentkezések kezelője látja (a vendégek adataival együtt)
    wait: wait.map((w) => ({ id: String(w.id), n: w.name, email: w.email, a: w.answers || {}, c: w.tickets || {}, ppl: Number(w.people), st: w.status, rid: w.reg_id ? String(w.reg_id) : null, t: ms(w.created_at), doneT: ms(w.done_at), by: w.done_by })), lvl: acc.lvl, perms: acc.perms, smtp: mail.smtpConfigured(),
    gdpr: { text: e.gdpr_text, days: e.gdpr_days },
    // a vendégeknek menő levelek sablonjai (ami nincs átírva, az az alapszöveg), az alapszövegek és a beszúrható mezők
    mails: Object.fromEntries(D.templates.map((t) => [t.key, mail.tplOf(e, t.key)])),
    mailTpls: D.templates.map((t) => ({ key: t.key, name: t.name, when: t.when, vars: t.vars, def: { subject: D.mails[t.key + '_subject'], body: D.mails[t.key + '_body'] } })),
    staff: acc.lvl === 'admin' ? staff.map((s) => ({ u: String(s.user_id), p: cleanPerms(s.perms) })) : [],
    tts: tts.map((t) => ({ id: String(t.id), name: t.name, price: Number(t.price), quota: t.quota == null ? null : Number(t.quota) })),
    fields: fields.map((f) => ({ id: f.key, label: f.label, type: f.type, req: f.required, who: f.who, opts: f.options || [], lock: f.locked })),
    tables: tables.map((t) => ({ id: String(t.id), name: t.name, shape: t.shape, seats: Number(t.seats), x: Number(t.x), y: Number(t.y) })),
    regs: regs.map((r) => ({
      id: String(r.id), code: r.code, t: ms(r.created_at), consent: r.consent, cancelled: r.cancelled, source: r.source, sup: Number(r.support_qty),
      guests: guests.filter((g) => g.registration_id === r.id).map((g) => ({ id: String(g.id), code: g.code, n: g.name, t: String(g.ticket_type_id), a: personal ? g.answers || {} : {}, tb: g.table_id ? String(g.table_id) : null, sn: g.table_id && g.seat_no ? Number(g.seat_no) : null, in: !!g.checked_in_at, inT: ms(g.checked_in_at),
        ck: g.cloak_no && !g.cloak_out_at ? g.cloak_no : null, ckT: ms(g.cloak_in_at), ckOut: g.cloak_no && g.cloak_out_at ? g.cloak_no : null, ckOutT: ms(g.cloak_out_at) })),
      payments: pays.filter((p) => p.registration_id === r.id).map((p) => ({ id: String(p.id), amount: Number(p.amount), method: p.method, by: p.recorded_by, t: ms(p.created_at) })),
    })),
    log: !can('naplo', 'attekintes') ? [] : logRows.map((l) => ({ t: ms(l.created_at), u: l.user_name, x: l.text })),
    sent: !can('email') ? [] : sent.map((m) => ({ t: ms(m.created_at), to: m.to_email, name: m.to_name, subj: m.subject, tpl: m.template, by: m.sent_by, status: m.status, error: m.error })),
  };
}

// ---------------------------------------------------------------- jegytípusok
R('POST', '/api/events/:eid/tickets', 'admin', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'admin');
  const name = str(ctx.body.name || 'Új jegytípus', 'megnevezés', { min: 1, max: 120 });
  const price = int(ctx.body.price ?? 5000, 'ár', { min: 0, max: 10_000_000 });
  await db.run('INSERT INTO ticket_types (event_id, name, price, sort) VALUES ($1,$2,$3,(SELECT COALESCE(MAX(sort),0)+1 FROM ticket_types WHERE event_id=$1))', [eid, name, price]);
  await log(db, eid, ctx.user.name, `Új jegytípus: ${name}, ${ft(price)}`);
  return { ok: true };
});
R('PATCH', '/api/tickets/:tid', 'admin', async (ctx) => {
  const tid = id(ctx.params.tid);
  const eid = await eventOf('ticket_types', tid);
  await need(ctx.user, eid, 'admin');
  const t = await db.one('SELECT * FROM ticket_types WHERE id=$1', [tid]);
  const name = ctx.body.name !== undefined ? str(ctx.body.name, 'megnevezés', { min: 1, max: 120 }) : t.name;
  const price = ctx.body.price !== undefined ? int(ctx.body.price, 'ár', { min: 0, max: 10_000_000 }) : t.price;
  let quota = t.quota;
  if (ctx.body.quota !== undefined) {
    const raw = ctx.body.quota;
    quota = raw === null || raw === '' || Number(raw) === 0 ? null : int(raw, 'keret', { min: 1, max: 100_000 });
    if (quota != null) {
      const sold = Number((await db.one('SELECT COUNT(*)::int AS c FROM guests g JOIN registrations r ON r.id=g.registration_id WHERE g.ticket_type_id=$1 AND NOT r.cancelled', [tid])).c);
      if (quota < sold) throw bad(`Ebből a jegytípusból már ${sold} darab kelt el, a keret nem lehet ennél kevesebb.`);
    }
  }
  await db.run('UPDATE ticket_types SET name=$2, price=$3, quota=$4 WHERE id=$1', [tid, name, price, quota]);
  await log(db, eid, ctx.user.name, `Jegytípus módosítva: ${name}, ${ft(price)}${quota == null ? '' : `, keret: ${quota}`}`);
  return { ok: true };
});
R('DELETE', '/api/tickets/:tid', 'admin', async (ctx) => {
  const tid = id(ctx.params.tid);
  const eid = await eventOf('ticket_types', tid);
  await need(ctx.user, eid, 'admin');
  if (await db.one('SELECT 1 AS x FROM guests WHERE ticket_type_id=$1 LIMIT 1', [tid])) throw bad('Ezt a jegytípust már választották, ezért nem törölhető.');
  const t = await db.one('DELETE FROM ticket_types WHERE id=$1 RETURNING name', [tid]);
  await log(db, eid, ctx.user.name, `Jegytípus törölve: ${t.name}`);
  return { ok: true };
});

// ---------------------------------------------------------------- űrlapmezők
const FIELD_TYPES = ['text', 'email', 'tel', 'select', 'checkbox'];
R('POST', '/api/events/:eid/fields', 'admin', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'admin');
  const key = 'f' + randomCode(6).toLowerCase();
  await db.run(`INSERT INTO form_fields (event_id, key, label, type, sort) VALUES ($1,$2,$3,'text',(SELECT COALESCE(MAX(sort),0)+1 FROM form_fields WHERE event_id=$1))`,
    [eid, key, str(ctx.body.label || 'Új kérdés', 'kérdés', { min: 1, max: 200 })]);
  await log(db, eid, ctx.user.name, 'Új űrlapmező');
  return { key };
});
R('PATCH', '/api/events/:eid/fields/:key', 'admin', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'admin');
  const f = await db.one('SELECT * FROM form_fields WHERE event_id=$1 AND key=$2', [eid, ctx.params.key]);
  if (!f) throw notFound('űrlapmező');
  const b = ctx.body;
  const label = b.label !== undefined ? str(b.label, 'kérdés', { min: 1, max: 200 }) : f.label;
  let { type, required, who } = f;
  let options = f.options || [];
  if (!f.locked) {
    if (b.type !== undefined) { if (!FIELD_TYPES.includes(b.type)) throw bad('Hibás mezőtípus.'); type = b.type; }
    if (b.req !== undefined) required = !!b.req;
    if (b.who !== undefined) who = b.who === 'foglalo' ? 'foglalo' : 'mind';
  }
  if (b.opts !== undefined) {
    if (!Array.isArray(b.opts) || b.opts.length > 50) throw bad('Hibás lehetőségek.');
    options = b.opts.map((o) => str(o, 'lehetőség', { max: 120 })).filter(Boolean);
  }
  if (type === 'select' && !options.length) options = ['Igen', 'Nem'];
  await db.run('UPDATE form_fields SET label=$3, type=$4, required=$5, who=$6, options=$7::jsonb WHERE event_id=$1 AND key=$2', [eid, f.key, label, type, required, who, JSON.stringify(options)]);
  await log(db, eid, ctx.user.name, `Űrlapmező módosítva: ${label}`);
  return { ok: true };
});
R('DELETE', '/api/events/:eid/fields/:key', 'admin', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'admin');
  const f = await db.one('SELECT * FROM form_fields WHERE event_id=$1 AND key=$2', [eid, ctx.params.key]);
  if (!f) throw notFound('űrlapmező');
  if (f.locked) throw bad('Az e-mail mező nem törölhető, mert erre megy a visszaigazolás.');
  await db.run('DELETE FROM form_fields WHERE event_id=$1 AND key=$2', [eid, f.key]);
  await log(db, eid, ctx.user.name, `Űrlapmező törölve: ${f.label}`);
  return { ok: true };
});

// ---------------------------------------------------------------- segédek
R('PUT', '/api/events/:eid/staff/:uid', 'admin', async (ctx) => {
  const eid = id(ctx.params.eid), uid = id(ctx.params.uid);
  await need(ctx.user, eid, 'admin');
  const u = await db.one('SELECT * FROM users WHERE id=$1', [uid]);
  if (!u) throw notFound('felhasználó');
  // perms: a területek listája; a régi level ('szerk' = mindenhez, 'belep' = csak beléptetés) is elfogadott
  const b = ctx.body;
  if (b.level !== undefined && b.level !== null && !['szerk', 'belep'].includes(b.level)) throw bad('Hibás jogosultság.');
  if (b.perms !== undefined && (!Array.isArray(b.perms) || b.perms.some((p) => !AREAS.includes(p)))) throw bad('Hibás jogosultság.');
  const perms = b.perms !== undefined ? cleanPerms(b.perms) : b.level === 'szerk' ? AREAS : b.level === 'belep' ? ['belep'] : [];
  const was = await db.one('SELECT 1 AS x FROM event_staff WHERE event_id=$1 AND user_id=$2', [eid, uid]);
  if (perms.length) {
    await db.run(`INSERT INTO event_staff (event_id, user_id, level, perms) VALUES ($1,$2,$3,$4)
      ON CONFLICT (event_id, user_id) DO UPDATE SET level=EXCLUDED.level, perms=EXCLUDED.perms`, [eid, uid, levelFor(perms), perms]);
  } else await db.run('DELETE FROM event_staff WHERE event_id=$1 AND user_id=$2', [eid, uid]);
  await log(db, eid, ctx.user.name, perms.length ? `${u.name} ${was ? 'hozzáférése módosítva' : 'hozzáadva'}: ${perms.map((p) => AREA_NAMES[p]).join(', ')}` : `${u.name}: eltávolítva az eseményről`);
  return { ok: true };
});

// ---------------------------------------------------------------- jelentkezések
async function parseGuests(t, eid, input) {
  if (!Array.isArray(input) || !input.length) throw bad('Legalább egy vendéget meg kell adni.');
  if (input.length > 30) throw bad('Egy jelentkezésben legfeljebb 30 vendég lehet.');
  const ttIds = new Set((await t.q('SELECT id FROM ticket_types WHERE event_id=$1', [eid])).map((x) => Number(x.id)));
  const fields = await t.q('SELECT * FROM form_fields WHERE event_id=$1 ORDER BY sort', [eid]);
  let booker = '';
  return input.map((g, i) => {
    g = g && typeof g === 'object' ? g : {};
    // A kísérőknek nem kell nevet megadni: üresen a foglaló nevéből kapnak egyet („Kovács Anna +1”).
    let name = str(g.name, i ? `${i + 1}. vendég neve` : 'foglaló neve', { min: i ? 0 : 1, max: 120 });
    if (!i) booker = name;
    else if (!name) name = `${booker} +${i}`.slice(0, 120);
    const tt = Number(g.ticketTypeId);
    if (!ttIds.has(tt)) throw bad(`Válassz jegytípust: ${name}`);
    const src = g.answers && typeof g.answers === 'object' ? g.answers : {};
    const a = {};
    for (const f of fields) {
      if (f.who === 'foglalo' && i > 0) continue;
      // Minden kérdést csak a foglalótól kérünk; a kísérőknél (régebbi jelentkezésekben) nem kötelező.
      const req = i === 0 && (f.key === 'email' || f.required);
      let v = src[f.key];
      if (f.type === 'checkbox') {
        v = v === true || v === 'true';
        if (req && !v) throw bad(`Kötelező: ${f.label} (${name})`);
        if (v) a[f.key] = true;
        continue;
      }
      v = v == null ? '' : String(v).trim().slice(0, 500);
      if (!v) { if (req) throw bad(`Hiányzik: ${f.label} (${name})`); continue; }
      if (f.type === 'email' && !isEmail(v)) throw bad(`Hibás e-mail cím: ${v}`);
      if (f.type === 'select' && !(f.options || []).includes(v)) throw bad(`Hibás választás: ${f.label}`);
      a[f.key] = v;
    }
    return { name, tt, a };
  });
}

/** Támogatói jegyek száma. Csak bekapcsolt támogatói jegynél nőhet; a már meglévő darabszám kikapcsolás után is megmaradhat. */
function parseSupport(e, v, before = 0) {
  const n = v === undefined || v === null || v === '' ? before : int(v, 'támogatói jegyek száma', { min: 0, max: 100 });
  if (n > before && !e.support_on) throw bad(`${e.support_name}: jelenleg nem választható.`);
  return n;
}

async function createRegistration(eid, body, who, source) {
  const res = await db.tx(async (t) => {
    await t.q('SELECT pg_advisory_xact_lock($1)', [eid]);
    const e = await t.one('SELECT * FROM events WHERE id=$1', [eid]);
    if (e.anonymized) throw bad('Ez az esemény már lezárult.');
    if (source === 'public' && !e.is_open) throw bad('A jelentkezés erre az eseményre le van zárva.');
    if (source === 'public' && body.consent !== true) throw bad('Az adatkezelési hozzájárulás nélkül nem tudunk jelentkezést fogadni.');
    const gs = await parseGuests(t, eid, body.guests);
    const left = e.capacity - (await activeCount(t, eid));
    if (gs.length > left) throw bad(left > 0 ? `Sajnos csak ${left} szabad hely maradt.` : 'Sajnos az esemény betelt.');
    await checkQuota(t, eid, countByType(gs));
    const sup = parseSupport(e, body.supportQty);
    let code;
    for (let i = 0; i < 20; i++) {
      code = 'NY-' + randomCode(5);
      if (!(await t.one('SELECT 1 AS x FROM registrations WHERE code=$1', [code]))) break;
    }
    const r = await t.one('INSERT INTO registrations (event_id, code, consent, source, support_qty) VALUES ($1,$2,$3,$4,$5) RETURNING id', [eid, code, body.consent === true, source, sup]);
    let total = sup * Number(e.support_price);
    for (const [i, g] of gs.entries()) {
      await t.run('INSERT INTO guests (registration_id, event_id, pos, code, name, ticket_type_id, answers) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)',
        [r.id, eid, i + 1, `${code}-${i + 1}`, g.name, g.tt, JSON.stringify(g.a)]);
      total += Number((await t.one('SELECT price FROM ticket_types WHERE id=$1', [g.tt])).price);
    }
    let paid = false;
    if (source === 'staff' && body.payNow === true && total > 0) {
      const method = METHODS.includes(body.method) ? body.method : METHODS[0];
      await t.run('INSERT INTO payments (registration_id, amount, method, recorded_by) VALUES ($1,$2,$3,$4)', [r.id, total, method, who]);
      paid = true;
    }
    await log(t, eid, who, `Új jelentkezés: ${gs[0].name} (${gs.length} fő${sup ? `, ${sup} db ${e.support_name.toLowerCase()}` : ''})${paid ? ', befizetve' : ''}`);
    return { regId: r.id, code, email: gs[0].a.email || null };
  });
  await mail.sendTemplate(res.regId, 'confirm', who);
  return res;
}

R('POST', '/api/events/:eid/registrations', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'jel');
  const r = await createRegistration(eid, ctx.body, ctx.user.name, 'staff');
  return { id: String(r.regId), code: r.code, email: r.email };
});

R('PUT', '/api/registrations/:rid', 'user', async (ctx) => {
  const rid = id(ctx.params.rid);
  const eid = await eventOf('registrations', rid);
  await need(ctx.user, eid, 'jel');
  await db.tx(async (t) => {
    await t.q('SELECT pg_advisory_xact_lock($1)', [eid]);
    const reg = await t.one('SELECT * FROM registrations WHERE id=$1', [rid]);
    const e = await t.one('SELECT capacity, support_on, support_name FROM events WHERE id=$1', [eid]);
    const gs = await parseGuests(t, eid, ctx.body.guests);
    const sup = parseSupport(e, ctx.body.supportQty, Number(reg.support_qty));
    await t.run('UPDATE registrations SET support_qty=$2 WHERE id=$1', [rid, sup]);
    const old = await t.q('SELECT id, pos FROM guests WHERE registration_id=$1 ORDER BY pos', [rid]);
    if (!reg.cancelled && gs.length > old.length && gs.length - old.length > e.capacity - (await activeCount(t, eid))) throw bad('Nincs elég szabad hely a további vendégekhez.');
    if (!reg.cancelled) await checkQuota(t, eid, countByType(gs), rid);
    for (const [i, g] of gs.entries()) {
      if (old[i]) await t.run('UPDATE guests SET name=$2, ticket_type_id=$3, answers=$4::jsonb WHERE id=$1', [old[i].id, g.name, g.tt, JSON.stringify(g.a)]);
      else await t.run('INSERT INTO guests (registration_id, event_id, pos, code, name, ticket_type_id, answers) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)',
        [rid, eid, i + 1, `${reg.code}-${i + 1}`, g.name, g.tt, JSON.stringify(g.a)]);
    }
    await t.run('DELETE FROM guests WHERE registration_id=$1 AND pos>$2', [rid, gs.length]);
    await log(t, eid, ctx.user.name, `Jelentkezés módosítva: ${gs[0].name}`);
  });
  return { ok: true };
});

R('POST', '/api/registrations/:rid/cancel', 'user', async (ctx) => {
  const rid = id(ctx.params.rid);
  const eid = await eventOf('registrations', rid);
  await need(ctx.user, eid, 'jel');
  await db.tx(async (t) => {
    await t.run('UPDATE registrations SET cancelled=true WHERE id=$1', [rid]);
    await t.run('UPDATE guests SET table_id=NULL, seat_no=NULL WHERE registration_id=$1', [rid]);
    const b = await t.one('SELECT name FROM guests WHERE registration_id=$1 ORDER BY pos LIMIT 1', [rid]);
    await log(t, eid, ctx.user.name, `Jelentkezés lemondva: ${b.name}`);
  });
  return { ok: true };
});
R('POST', '/api/registrations/:rid/restore', 'user', async (ctx) => {
  const rid = id(ctx.params.rid);
  const eid = await eventOf('registrations', rid);
  await need(ctx.user, eid, 'jel');
  await db.tx(async (t) => {
    await t.q('SELECT pg_advisory_xact_lock($1)', [eid]);
    const n = Number((await t.one('SELECT COUNT(*)::int AS c FROM guests WHERE registration_id=$1', [rid])).c);
    const e = await t.one('SELECT capacity FROM events WHERE id=$1', [eid]);
    if (n > e.capacity - (await activeCount(t, eid))) throw bad('Nincs elég szabad hely a visszaállításhoz.');
    await checkQuota(t, eid, countByType((await t.q('SELECT ticket_type_id AS tt FROM guests WHERE registration_id=$1', [rid]))), rid);
    await t.run('UPDATE registrations SET cancelled=false WHERE id=$1', [rid]);
    const b = await t.one('SELECT name FROM guests WHERE registration_id=$1 ORDER BY pos LIMIT 1', [rid]);
    await log(t, eid, ctx.user.name, `Jelentkezés visszaállítva: ${b.name}`);
  });
  return { ok: true };
});
R('POST', '/api/registrations/:rid/resend', 'user', async (ctx) => {
  const rid = id(ctx.params.rid);
  const eid = await eventOf('registrations', rid);
  await need(ctx.user, eid, 'jel');
  const n = await mail.sendTemplate(rid, 'confirm', ctx.user.name);
  if (!n) throw bad('A foglalónak nincs e-mail címe.');
  const b = await db.one(`SELECT answers->>'email' AS email FROM guests WHERE registration_id=$1 ORDER BY pos LIMIT 1`, [rid]);
  await log(db, eid, ctx.user.name, `Visszaigazolás újraküldve: ${b.email}`);
  return { email: b.email };
});

// ---------------------------------------------------------------- befizetések
R('POST', '/api/registrations/:rid/payments', 'user', async (ctx) => {
  const rid = id(ctx.params.rid);
  const eid = await eventOf('registrations', rid);
  await need(ctx.user, eid, 'fiz');
  const amount = int(ctx.body.amount, 'összeg', { min: 1, max: 10_000_000 });
  const method = METHODS.includes(ctx.body.method) ? ctx.body.method : null;
  if (!method) throw bad('Hibás fizetési mód.');
  const res = await db.tx(async (t) => {
    const reg = await t.one('SELECT * FROM registrations WHERE id=$1', [rid]);
    if (reg.cancelled) throw bad('Lemondott jelentkezéshez nem rögzíthető befizetés.');
    const before = await regMoney(t, rid);
    await t.run('INSERT INTO payments (registration_id, amount, method, recorded_by) VALUES ($1,$2,$3,$4)', [rid, amount, method, ctx.user.name]);
    const after = await regMoney(t, rid);
    const b = await t.one('SELECT name FROM guests WHERE registration_id=$1 ORDER BY pos LIMIT 1', [rid]);
    await log(t, eid, ctx.user.name, `Befizetés rögzítve: ${b.name}, ${ft(amount)} (${method.toLowerCase()})`);
    return { becamePaid: !fullyPaid(before) && fullyPaid(after) };
  });
  let email = null;
  // A felület kifejezetten rákérdez (notify igen/nem); e nélkül a régi viselkedés: teljes befizetéskor visszaigazolás.
  const notify = typeof ctx.body.notify === 'boolean' ? ctx.body.notify : res.becamePaid;
  if (notify && await mail.sendTemplate(rid, typeof ctx.body.notify === 'boolean' ? 'change' : 'confirm', ctx.user.name))
    email = (await db.one(`SELECT answers->>'email' AS email FROM guests WHERE registration_id=$1 ORDER BY pos LIMIT 1`, [rid])).email;
  return { ok: true, email };
});
R('DELETE', '/api/payments/:pid', 'user', async (ctx) => {
  const pid = id(ctx.params.pid);
  const p = await db.one('SELECT p.*, r.event_id FROM payments p JOIN registrations r ON r.id=p.registration_id WHERE p.id=$1', [pid]);
  if (!p) throw notFound('befizetés');
  await need(ctx.user, p.event_id, 'fiz');
  await db.run('DELETE FROM payments WHERE id=$1', [pid]);
  const b = await db.one('SELECT name FROM guests WHERE registration_id=$1 ORDER BY pos LIMIT 1', [p.registration_id]);
  await log(db, p.event_id, ctx.user.name, `Befizetés törölve: ${b.name}, ${ft(p.amount)}`);
  let email = null;
  if (ctx.body.notify === true && await mail.sendTemplate(p.registration_id, 'change', ctx.user.name))
    email = (await db.one(`SELECT answers->>'email' AS email FROM guests WHERE registration_id=$1 ORDER BY pos LIMIT 1`, [p.registration_id])).email;
  return { ok: true, email };
});

// ---------------------------------------------------------------- ülésrend
// A terem alaprajza: alakzatok a 1600 × 1000-es teremben (16:10, mint a felületen).
const ROOM_COLORS = ['ink', 'gray', 'red', 'blue', 'green', 'gold', 'purple'];
const ROOM_FILLS = ['none', 'bg', ...ROOM_COLORS];
function cleanRoom(input) {
  if (input === null) return null;
  if (!Array.isArray(input)) throw bad('Hibás alaprajz.');
  if (input.length > 300) throw bad('Az alaprajzon legfeljebb 300 elem lehet.');
  const n = (v, min, max, d = 0) => { const x = Number(v); return Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x * 10) / 10)) : d; };
  const col = (v, list, d) => (list.includes(v) ? v : d);
  const P = [-400, 2000]; // kicsit túl is nyúlhat a termen
  const ids = new Set();
  return input.map((raw, i) => {
    const o = raw && typeof raw === 'object' ? raw : {};
    if (!['rect', 'ellipse', 'line', 'text', 'pen'].includes(o.t)) throw bad('Hibás alaprajz-elem.');
    const id = typeof o.id === 'string' && /^[\w-]{1,24}$/.test(o.id) && !ids.has(o.id) ? o.id : `i${i}-${randomCode(4)}`;
    ids.add(id);
    const it = { id, t: o.t, stroke: col(o.stroke, ROOM_COLORS, 'ink'), lw: n(o.lw, 1, 12, 2), dash: o.dash === true };
    const label = () => str(o.label ?? '', 'felirat', { max: 80 });
    if (o.t === 'rect' || o.t === 'ellipse') Object.assign(it, { x: n(o.x, ...P), y: n(o.y, ...P), w: n(o.w, 4, 2400, 100), h: n(o.h, 4, 2400, 100), rot: n(o.rot, -360, 360), fill: col(o.fill, ROOM_FILLS, 'none'), label: label(), size: n(o.size, 8, 160, 22) });
    else if (o.t === 'line') Object.assign(it, { x1: n(o.x1, ...P), y1: n(o.y1, ...P), x2: n(o.x2, ...P), y2: n(o.y2, ...P), a: [0, 1, 2].includes(o.a) ? o.a : 0 });
    else if (o.t === 'text') Object.assign(it, { x: n(o.x, ...P), y: n(o.y, ...P), rot: n(o.rot, -360, 360), label: label() || 'Felirat', size: n(o.size, 8, 160, 28), bold: o.bold === true });
    else {
      if (!Array.isArray(o.pts) || o.pts.length < 2 || o.pts.length > 600) throw bad('Hibás szabadkézi vonal.');
      it.pts = o.pts.map((q) => [n(q && q[0], ...P), n(q && q[1], ...P)]);
    }
    return it;
  });
}
R('PUT', '/api/events/:eid/room', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'ules');
  const items = cleanRoom(ctx.body.items);
  const ver = int(ctx.body.ver, 'verzió', { min: 0 });
  const r = await db.one('UPDATE events SET room_items=$3::jsonb, room_ver=room_ver+1 WHERE id=$1 AND room_ver=$2 RETURNING room_ver', [eid, ver, items === null ? null : JSON.stringify(items)]);
  if (!r) throw new HttpError(409, 'Közben valaki más is módosította a terem alaprajzát.');
  // szerkesztés közben sok kis mentés megy: egy szerkesztésről elég egy naplósor negyedóránként
  const recent = await db.one(`SELECT 1 AS x FROM audit_log WHERE event_id=$1 AND user_name=$2 AND text='Terem alaprajza módosítva' AND created_at > now() - interval '15 minutes'`, [eid, ctx.user.name]);
  if (!recent) await log(db, eid, ctx.user.name, 'Terem alaprajza módosítva');
  return { ver: Number(r.room_ver), items };
});

R('POST', '/api/events/:eid/tables', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'ules');
  const name = str(ctx.body.name || 'Új asztal', 'asztal neve', { min: 1, max: 60 });
  const shape = ctx.body.shape === 'rect' ? 'rect' : 'round';
  const seats = int(ctx.body.seats ?? 8, 'férőhely', { min: 1, max: 40 });
  const t = await db.one('INSERT INTO seat_tables (event_id, name, shape, seats, x, y) VALUES ($1,$2,$3,$4,25,52) RETURNING id', [eid, name, shape, seats]);
  await log(db, eid, ctx.user.name, `Új asztal: ${name}`);
  return { id: String(t.id) };
});
R('PATCH', '/api/tables/:tid', 'user', async (ctx) => {
  const tid = id(ctx.params.tid);
  const eid = await eventOf('seat_tables', tid);
  await need(ctx.user, eid, 'ules');
  const t = await db.one('SELECT * FROM seat_tables WHERE id=$1', [tid]);
  const b = ctx.body;
  const name = b.name !== undefined ? str(b.name, 'asztal neve', { min: 1, max: 60 }) : t.name;
  let seats = Number(t.seats);
  if (b.seats !== undefined) {
    seats = int(b.seats, 'férőhely', { min: 1, max: 40 });
    const occ = Number((await db.one('SELECT COUNT(*)::int AS c FROM guests g JOIN registrations r ON r.id=g.registration_id WHERE g.table_id=$1 AND NOT r.cancelled', [tid])).c);
    if (seats < occ) throw bad(`Ennél az asztalnál már ${occ} vendég ül.`);
  }
  const num = (v, d) => { if (v === undefined) return Number(d); const n = Number(v); if (!isFinite(n)) throw bad('Hibás pozíció.'); return Math.min(100, Math.max(0, Math.round(n * 10) / 10)); };
  await db.tx(async (tx) => {
    await tx.run('UPDATE seat_tables SET name=$2, seats=$3, x=$4, y=$5 WHERE id=$1', [tid, name, seats, num(b.x, t.x), num(b.y, t.y)]);
    // kevesebb szék lett: aki a megszűnt székeken ült, az a legkisebb szabad széket kapja
    if (seats < Number(t.seats)) {
      const out = await tx.q('SELECT id FROM guests WHERE table_id=$1 AND seat_no > $2 ORDER BY seat_no', [tid, seats]);
      if (out.length) {
        await tx.run('UPDATE guests SET seat_no=NULL WHERE id = ANY($1::int[])', [out.map((g) => g.id)]);
        const free = await freeSeats(tx, tid, seats);
        for (let i = 0; i < out.length; i++) await tx.run('UPDATE guests SET seat_no=$2 WHERE id=$1', [out[i].id, free[i]]);
      }
    }
  });
  return { ok: true };
});
R('DELETE', '/api/tables/:tid', 'user', async (ctx) => {
  const tid = id(ctx.params.tid);
  const eid = await eventOf('seat_tables', tid);
  await need(ctx.user, eid, 'ules');
  const t = await db.tx(async (tx) => {
    await tx.run('UPDATE guests SET seat_no=NULL WHERE table_id=$1', [tid]);
    return tx.one('DELETE FROM seat_tables WHERE id=$1 RETURNING name', [tid]);
  });
  await log(db, eid, ctx.user.name, `Asztal törölve: ${t.name}`);
  return { ok: true };
});
/** Az asztal szabad székeinek sorszáma növekvő sorrendben (a felsorolt vendégek helyét szabadnak tekintve). */
async function freeSeats(t, tableId, seats, exclude = []) {
  const used = new Set((await t.q(`SELECT g.seat_no FROM guests g JOIN registrations r ON r.id=g.registration_id
    WHERE g.table_id=$1 AND g.seat_no IS NOT NULL AND NOT r.cancelled AND NOT (g.id = ANY($2::int[]))`, [tableId, exclude])).map((g) => Number(g.seat_no)));
  const out = [];
  for (let i = 1; i <= seats; i++) if (!used.has(i)) out.push(i);
  return out;
}
/** n szék a szabadok közül: ha lehet, egymás mellett (kerek asztalnál körbe is), különben a legkisebbek. */
function pickSeats(free, n, seats, round) {
  if (n <= 1 || free.length <= n) return free.slice(0, n);
  const set = new Set(free);
  for (const start of free) {
    const run = [];
    for (let k = 0; k < n; k++) {
      let s = start + k;
      if (s > seats) { if (!round) break; s -= seats; }
      if (!set.has(s)) break;
      run.push(s);
    }
    if (run.length === n) return run;
  }
  return free.slice(0, n);
}

/** Vendégek ültetése. tableId null: levétel. seat: egy vendég egy adott székre; ha ott már ül valaki,
 *  a két vendég helyet cserél (aki eddig nem ült sehol, az csak szabad székre ülhet). */
R('POST', '/api/events/:eid/seat', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'ules');
  const ids = Array.isArray(ctx.body.guestIds) ? [...new Set(ctx.body.guestIds.map((v) => id(v, 'vendég')))] : [];
  if (!ids.length || ids.length > 100) throw bad('Nincs kiválasztott vendég.');
  const tableId = ctx.body.tableId == null || ctx.body.tableId === '' ? null : id(ctx.body.tableId, 'asztal');
  const seat = ctx.body.seat == null || ctx.body.seat === '' ? null : int(ctx.body.seat, 'szék', { min: 1, max: 40 });
  if (seat && (!tableId || ids.length !== 1)) throw bad('Széket csak egy vendégnek, asztallal együtt lehet megadni.');
  await db.tx(async (t) => {
    await t.q('SELECT pg_advisory_xact_lock($1)', [eid]);
    const gs = await t.q('SELECT g.id, g.name, g.table_id, g.seat_no FROM guests g JOIN registrations r ON r.id=g.registration_id WHERE g.id = ANY($1::int[]) AND g.event_id=$2 AND NOT r.cancelled', [ids, eid]);
    if (gs.length !== ids.length) throw bad('Néhány vendég nem ehhez az eseményhez tartozik, vagy lemondta a részvételt.');
    if (!tableId) {
      await t.run('UPDATE guests SET table_id=NULL, seat_no=NULL WHERE id = ANY($1::int[])', [ids]);
      await log(t, eid, ctx.user.name, `Ültetés: ${gs.map((g) => g.name).join(', ')} levéve`);
      return;
    }
    const tb = await t.one('SELECT * FROM seat_tables WHERE id=$1 AND event_id=$2', [tableId, eid]);
    if (!tb) throw notFound('asztal');
    const n = Number(tb.seats);
    if (seat) {
      if (seat > n) throw bad(`${tb.name}: csak ${n} szék van.`);
      const g = gs[0];
      if (Number(g.table_id) === tableId && Number(g.seat_no) === seat) return;
      const other = await t.one(`SELECT g.id, g.name FROM guests g JOIN registrations r ON r.id=g.registration_id
        WHERE g.table_id=$1 AND g.seat_no=$2 AND NOT r.cancelled AND g.id<>$3`, [tableId, seat, g.id]);
      if (other) {
        if (!g.table_id || !g.seat_no) throw bad(`${tb.name} ${seat}. széke foglalt (${other.name}).`);
        // csere: előbb mindkettőt levesszük a székről, hogy az egyedi index ne akadjon el
        await t.run('UPDATE guests SET seat_no=NULL WHERE id = ANY($1::int[])', [[g.id, other.id]]);
        await t.run('UPDATE guests SET table_id=$2, seat_no=$3 WHERE id=$1', [other.id, g.table_id, g.seat_no]);
        await t.run('UPDATE guests SET table_id=$2, seat_no=$3 WHERE id=$1', [g.id, tableId, seat]);
        await log(t, eid, ctx.user.name, `Ültetés: ${g.name} és ${other.name} helyet cserélt`);
        return;
      }
      if (Number(g.table_id) !== tableId) {
        const occ = Number((await t.one('SELECT COUNT(*)::int AS c FROM guests g JOIN registrations r ON r.id=g.registration_id WHERE g.table_id=$1 AND NOT r.cancelled', [tableId])).c);
        if (occ >= n) throw bad(`${tb.name} megtelt.`);
      }
      await t.run('UPDATE guests SET table_id=$2, seat_no=$3 WHERE id=$1', [g.id, tableId, seat]);
      await log(t, eid, ctx.user.name, `Ültetés: ${g.name} → ${tb.name}, ${seat}. szék`);
      return;
    }
    // asztalra, szék nélkül: aki már ennél az asztalnál ül, az marad a helyén; a többiek szabad széket kapnak
    const move = gs.filter((g) => Number(g.table_id) !== tableId || !g.seat_no);
    if (!move.length) return;
    const free = await freeSeats(t, tableId, n, move.map((g) => g.id));
    const occ = Number((await t.one('SELECT COUNT(*)::int AS c FROM guests g JOIN registrations r ON r.id=g.registration_id WHERE g.table_id=$1 AND NOT r.cancelled AND NOT (g.id = ANY($2::int[]))', [tableId, move.map((g) => g.id)])).c);
    const room = Math.min(n - occ, free.length);
    if (move.length > room) throw bad(room > 0 ? `${tb.name}: csak ${room} szabad hely van, a csoport ${move.length} fős.` : `${tb.name} megtelt.`);
    const seats = pickSeats(free, move.length, n, tb.shape === 'round');
    await t.run('UPDATE guests SET seat_no=NULL WHERE id = ANY($1::int[])', [move.map((g) => g.id)]);
    for (let i = 0; i < move.length; i++) await t.run('UPDATE guests SET table_id=$2, seat_no=$3 WHERE id=$1', [move[i].id, tableId, seats[i]]);
    await log(t, eid, ctx.user.name, `Ültetés: ${move.map((g) => g.name).join(', ')} → ${tb.name}`);
  });
  return { ok: true };
});

// ---------------------------------------------------------------- tömeges műveletek
R('POST', '/api/events/:eid/bulk', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'jel');
  const action = ctx.body.action;
  if (!['cancel', 'restore'].includes(action)) throw bad('Ismeretlen művelet.');
  const ids = Array.isArray(ctx.body.ids) ? [...new Set(ctx.body.ids.map((v) => id(v, 'jelentkezés')))] : [];
  if (!ids.length) throw bad('Nincs kiválasztott jelentkezés.');
  if (ids.length > 500) throw bad('Egyszerre legfeljebb 500 jelentkezés kezelhető.');
  const out = await db.tx(async (t) => {
    await t.q('SELECT pg_advisory_xact_lock($1)', [eid]);
    const e = await t.one('SELECT capacity, anonymized FROM events WHERE id=$1', [eid]);
    if (e.anonymized) throw bad('Ez az esemény már lezárult.');
    const regs = await t.q('SELECT id, cancelled FROM registrations WHERE id = ANY($1::int[]) AND event_id=$2', [ids, eid]);
    if (regs.length !== ids.length) throw bad('Néhány jelentkezés nem ehhez az eseményhez tartozik.');
    const target = regs.filter((r) => r.cancelled === (action === 'restore'));
    if (!target.length) return { changed: 0, skipped: regs.length };
    const tids = target.map((r) => r.id);
    if (action === 'restore') {
      // a létszámkeretet és a jegytípus-kereteket együtt, egyben kell nézni
      const gs = await t.q('SELECT ticket_type_id AS tt FROM guests WHERE registration_id = ANY($1::int[])', [tids]);
      if (gs.length > e.capacity - (await activeCount(t, eid))) throw bad('Nincs elég szabad hely az összes visszaállításához.');
      const want = countByType(gs);
      for (const row of await soldByType(t, eid)) {
        if (row.quota == null) continue;
        const add = want.get(Number(row.id)) || 0;
        if (!add) continue;
        const free = Number(row.quota) - Number(row.sold);
        if (add > free) throw bad(`${row.name}: csak ${Math.max(0, free)} fér még bele, ${add} kellene.`);
      }
    }
    await t.run('UPDATE registrations SET cancelled=$2 WHERE id = ANY($1::int[])', [tids, action === 'cancel']);
    if (action === 'cancel') await t.run('UPDATE guests SET table_id=NULL, seat_no=NULL WHERE registration_id = ANY($1::int[])', [tids]);
    await log(t, eid, ctx.user.name, `${target.length} jelentkezés ${action === 'cancel' ? 'lemondva' : 'visszaállítva'} (tömeges művelet)`);
    return { changed: target.length, skipped: regs.length - target.length };
  });
  return out;
});

/** Bál előtti levél a megadott jelentkezéseknek (ids nélkül: mindenkinek). */
R('POST', '/api/events/:eid/send-pre-some', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'email');
  const ids = Array.isArray(ctx.body.ids) ? [...new Set(ctx.body.ids.map((v) => id(v, 'jelentkezés')))] : [];
  if (!ids.length) throw bad('Nincs kiválasztott jelentkezés.');
  if (ids.length > 500) throw bad('Egyszerre legfeljebb 500 jelentkezés kezelhető.');
  const rows = await db.q(`SELECT g.id, g.registration_id FROM guests g JOIN registrations r ON r.id=g.registration_id
    WHERE g.event_id=$1 AND NOT r.cancelled AND r.id = ANY($2::int[]) AND COALESCE(g.answers->>'email','') <> ''`, [eid, ids]);
  const byReg = new Map();
  for (const r of rows) { if (!byReg.has(r.registration_id)) byReg.set(r.registration_id, []); byReg.get(r.registration_id).push(r.id); }
  let n = 0;
  for (const [rid, gids] of byReg) n += await mail.sendTemplate(rid, 'pre', ctx.user.name, gids);
  await log(db, eid, ctx.user.name, `Bál előtti levél kiküldve ${n} címzettnek (kijelölt jelentkezések)`);
  return { queued: n, smtp: mail.smtpConfigured() };
});

// ---------------------------------------------------------------- automatikus ültetés
/** Csoportonként (jelentkezésenként) ülteti le a még hely nélküli vendégeket. A már leültetetteket nem mozgatja. */
R('POST', '/api/events/:eid/autoseat', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'ules');
  const out = await db.tx(async (t) => {
    await t.q('SELECT pg_advisory_xact_lock($1)', [eid]);
    const tables = await t.q('SELECT id, name, seats, shape FROM seat_tables WHERE event_id=$1 ORDER BY id', [eid]);
    if (!tables.length) throw bad('Előbb vegyél fel asztalokat.');
    const taken = await t.q(`SELECT g.table_id, COUNT(*)::int AS c FROM guests g JOIN registrations r ON r.id=g.registration_id
      WHERE g.event_id=$1 AND NOT r.cancelled AND g.table_id IS NOT NULL GROUP BY g.table_id`, [eid]);
    const free = new Map(tables.map((tb) => [Number(tb.id), Number(tb.seats)]));
    for (const row of taken) free.set(Number(row.table_id), (free.get(Number(row.table_id)) || 0) - Number(row.c));

    const gs = await t.q(`SELECT g.id, g.registration_id, g.pos FROM guests g JOIN registrations r ON r.id=g.registration_id
      WHERE g.event_id=$1 AND NOT r.cancelled AND g.table_id IS NULL ORDER BY g.registration_id, g.pos`, [eid]);
    const groups = [];
    for (const g of gs) {
      const last = groups[groups.length - 1];
      if (last && last.rid === g.registration_id) last.ids.push(Number(g.id));
      else groups.push({ rid: g.registration_id, ids: [Number(g.id)] });
    }
    // nagy csoportok előre: nekik nehezebb egyben helyet találni
    groups.sort((a, b) => b.ids.length - a.ids.length);

    const plan = new Map(); // asztal id -> vendég id-k
    let seated = 0, split = 0;
    const put = (tid, ids) => { if (!plan.has(tid)) plan.set(tid, []); plan.get(tid).push(...ids); free.set(tid, free.get(tid) - ids.length); seated += ids.length; };
    const bestFit = (n) => {
      // a legszorosabb asztal, ahová a csoport még egyben befér
      let best = null;
      for (const [tid, f] of free) if (f >= n && (best === null || f < free.get(best))) best = tid;
      return best;
    };
    for (const grp of groups) {
      const fit = bestFit(grp.ids.length);
      if (fit !== null) { put(fit, grp.ids); continue; }
      // nem fér egyben: a legnagyobb asztalokra bontjuk szét
      let rest = grp.ids.slice(), used = false;
      while (rest.length) {
        let big = null;
        for (const [tid, f] of free) if (f > 0 && (big === null || f > free.get(big))) big = tid;
        if (big === null) break;
        const take = rest.splice(0, Math.min(free.get(big), rest.length));
        put(big, take); used = true;
      }
      if (used) split++;
    }
    // a csoportok sorrendjében kapnak széket, így egy társaság lehetőleg egymás mellé kerül
    for (const [tid, ids] of plan) {
      const tb = tables.find((x) => Number(x.id) === tid);
      let free = await freeSeats(t, tid, Number(tb.seats));
      for (let i = 0; i < ids.length;) {
        const rid = gs.find((g) => Number(g.id) === ids[i]).registration_id;
        let j = i; while (j < ids.length && gs.find((g) => Number(g.id) === ids[j]).registration_id === rid) j++;
        const seats = pickSeats(free, j - i, Number(tb.seats), tb.shape === 'round');
        for (let k = i; k < j; k++) await t.run('UPDATE guests SET table_id=$2, seat_no=$3 WHERE id=$1', [ids[k], tid, seats[k - i]]);
        free = free.filter((x) => !seats.includes(x));
        i = j;
      }
    }
    const leftOut = gs.length - seated;
    if (seated) await log(t, eid, ctx.user.name, `Automatikus ültetés: ${seated} vendég leültetve${split ? `, ebből ${split} csoport több asztalra osztva` : ''}${leftOut ? `, ${leftOut} vendégnek nem jutott hely` : ''}`);
    return { seated, split, leftOut, pending: gs.length };
  });
  return out;
});

// ---------------------------------------------------------------- beléptetés
/** A beléptető eszköz azonosítója (a böngészőjében tárolva). Hibás vagy hiányzó érték: nincs eszköz,
    a beléptetés attól még megtörténik, csak párosított kivetítőn nem jelenik meg. */
const devOf = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(v) ? v : null);
R('POST', '/api/events/:eid/checkin', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'belep');
  const code = str(ctx.body.code, 'kód', { min: 1, max: 80 }).toUpperCase().replace(/\s+/g, '');
  const op = ctx.body.op === undefined || ctx.body.op === null ? null : str(ctx.body.op, 'művelet azonosító', { min: 1, max: 40 });
  const g = await db.one(`SELECT g.*, r.cancelled, tt.name AS ticket, st.name AS table_name, NOT ('szek' = ANY(ev.features_off)) AS seat_on
    FROM guests g JOIN events ev ON ev.id=g.event_id JOIN registrations r ON r.id=g.registration_id JOIN ticket_types tt ON tt.id=g.ticket_type_id LEFT JOIN seat_tables st ON st.id=g.table_id
    WHERE g.event_id=$1 AND g.code=$2`, [eid, code]);
  if (!g) return { status: 'unknown', code };
  const base = { name: g.name, code: g.code, ticket: g.ticket, table: g.table_name, seat: g.seat_on && g.table_name && g.seat_no ? Number(g.seat_no) : null };
  if (g.cancelled) return { status: 'cancelled', ...base };
  if (op && g.checkin_op === op) { const m0 = await regMoney(db, g.registration_id); return { status: 'ok', ...base, remaining: Math.max(0, m0.total - m0.paid) }; }
  const upd = await db.one('UPDATE guests SET checked_in_at=now(), checkin_op=COALESCE($2, checkin_op), checkin_dev=$3 WHERE id=$1 AND checked_in_at IS NULL RETURNING checked_in_at', [g.id, op, devOf(ctx.body.dev)]);
  if (!upd) return { status: 'already', ...base, at: ms(g.checked_in_at) };
  await log(db, eid, ctx.user.name, `Beléptetve QR-kóddal: ${g.name}`);
  const m = await regMoney(db, g.registration_id);
  return { status: 'ok', ...base, remaining: Math.max(0, m.total - m.paid) };
});
/** Offline sorban állt beléptetések kiküldése. Ugyanaz a művelet kétszer küldve
    nem ad hamis "már bent van" választ: a művelet azonosítója a vendég sorában marad. */
R('POST', '/api/events/:eid/checkin-batch', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'belep');
  const ops = Array.isArray(ctx.body.ops) ? ctx.body.ops : [];
  if (!ops.length) throw bad('Nincs kiküldendő beléptetés.');
  if (ops.length > 200) throw bad('Egyszerre legfeljebb 200 beléptetés küldhető.');
  const results = [];
  const dev = devOf(ctx.body.dev);
  let fresh = 0;
  for (const raw of ops) {
    const o = raw && typeof raw === 'object' ? raw : {};
    const op = str(o.op, 'művelet azonosító', { min: 1, max: 40 });
    const code = str(o.code, 'kód', { min: 1, max: 80 }).toUpperCase().replace(/\s+/g, '');
    const atMs = Number(o.at);
    const at = Number.isFinite(atMs) && atMs > 0 ? new Date(Math.min(atMs, Date.now())) : new Date();
    const g = await db.one(`SELECT g.*, r.cancelled, tt.name AS ticket, st.name AS table_name, NOT ('szek' = ANY(ev.features_off)) AS seat_on
      FROM guests g JOIN events ev ON ev.id=g.event_id JOIN registrations r ON r.id=g.registration_id JOIN ticket_types tt ON tt.id=g.ticket_type_id LEFT JOIN seat_tables st ON st.id=g.table_id
      WHERE g.event_id=$1 AND g.code=$2`, [eid, code]);
    if (!g) { results.push({ op, code, status: 'unknown' }); continue; }
    const base = { op, code, name: g.name, ticket: g.ticket, table: g.table_name, seat: g.seat_on && g.table_name && g.seat_no ? Number(g.seat_no) : null };
    if (g.checkin_op === op) { results.push({ ...base, status: 'ok', at: ms(g.checked_in_at) }); continue; }
    if (g.cancelled) { results.push({ ...base, status: 'cancelled' }); continue; }
    const upd = await db.one(
      'UPDATE guests SET checked_in_at=$2, checkin_op=$3, checkin_dev=$4 WHERE id=$1 AND checked_in_at IS NULL RETURNING checked_in_at',
      [g.id, at, op, dev]);
    if (!upd) { results.push({ ...base, status: 'already', at: ms(g.checked_in_at) }); continue; }
    fresh++;
    results.push({ ...base, status: 'ok', at: ms(upd.checked_in_at) });
  }
  if (fresh) await log(db, eid, ctx.user.name, `${fresh} offline beléptetés szinkronizálva`);
  return { results };
});

R('POST', '/api/guests/:gid/checkin', 'user', async (ctx) => {
  const gid = id(ctx.params.gid);
  const eid = await eventOf('guests', gid);
  await need(ctx.user, eid, 'belep');
  const on = ctx.body.in === true;
  const g = on
    ? await db.one('UPDATE guests SET checkin_dev=CASE WHEN checked_in_at IS NULL THEN $2 ELSE checkin_dev END, checked_in_at=COALESCE(checked_in_at, now()) WHERE id=$1 RETURNING name', [gid, devOf(ctx.body.dev)])
    : await db.one('UPDATE guests SET checked_in_at=NULL, checkin_dev=NULL WHERE id=$1 RETURNING name', [gid]);
  await log(db, eid, ctx.user.name, on ? `Beléptetve: ${g.name}` : `Beléptetés visszavonva: ${g.name}`);
  return { ok: true };
});

// ---------------------------------------------------------------- e-mail
R('POST', '/api/events/:eid/send-pre', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'email');
  const rows = await db.q(`SELECT g.id, g.registration_id FROM guests g JOIN registrations r ON r.id=g.registration_id
    WHERE g.event_id=$1 AND NOT r.cancelled AND COALESCE(g.answers->>'email','') <> ''`, [eid]);
  const byReg = new Map();
  for (const r of rows) { if (!byReg.has(r.registration_id)) byReg.set(r.registration_id, []); byReg.get(r.registration_id).push(r.id); }
  let n = 0;
  for (const [rid, gids] of byReg) n += await mail.sendTemplate(rid, 'pre', ctx.user.name, gids);
  await log(db, eid, ctx.user.name, `Bál előtti levél kiküldve ${n} címzettnek`);
  return { queued: n, smtp: mail.smtpConfigured() };
});

// ---------------------------------------------------------------- adatvédelem
async function anonymize(eid, who) {
  await db.tx(async (t) => {
    const gs = await t.q('SELECT id, name FROM guests WHERE event_id=$1 ORDER BY id', [eid]);
    for (const [i, g] of gs.entries()) {
      const nn = `Vendég ${i + 1}`;
      await t.run(`UPDATE guests SET name=$2, answers='{}'::jsonb WHERE id=$1`, [g.id, nn]);
      if (g.name) await t.run('UPDATE audit_log SET text=replace(text, $2, $3) WHERE event_id=$1', [eid, g.name, nn]);
    }
    await t.run('DELETE FROM emails_sent WHERE event_id=$1', [eid]);
    await t.run(`UPDATE event_files SET screen_ok=false, booth_mailed='{}' WHERE event_id=$1 AND booth_op IS NOT NULL`, [eid]);
    await t.run('DELETE FROM waitlist WHERE event_id=$1', [eid]);
    // a tombola felajánlóinak neve a naplóból is eltűnik
    for (const d of await t.q(`SELECT DISTINCT donor FROM tombola_items WHERE event_id=$1 AND donor <> ''`, [eid])) {
      await t.run('UPDATE audit_log SET text=replace(text, $2, $3) WHERE event_id=$1', [eid, `(${d.donor})`, '(felajánló)']);
    }
    await t.run(`UPDATE tombola_items SET donor='' WHERE event_id=$1`, [eid]);
    await t.run(`UPDATE poll_ballots SET email='' WHERE poll_id IN (SELECT id FROM polls WHERE event_id=$1)`, [eid]);
    // a szelfik a fájltárban maradnak, de a vendégeknek adott linkek és az automata linkje megszűnnek
    await t.run('UPDATE event_files SET share_token=NULL WHERE event_id=$1 AND share_token IS NOT NULL', [eid]);
    await t.run('DELETE FROM booth_devices WHERE event_id=$1', [eid]);
    await t.run('UPDATE events SET anonymized=true, is_open=false, booth_token=NULL WHERE id=$1', [eid]);
    await log(t, eid, who, 'Személyes adatok anonimizálva');
  });
}
R('POST', '/api/events/:eid/anonymize', 'admin', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'admin');
  await anonymize(eid, ctx.user.name);
  return { ok: true };
});
async function autoAnonymize() {
  const due = await db.q(`SELECT id FROM events WHERE NOT anonymized AND event_date + gdpr_days < CURRENT_DATE`);
  for (const e of due) { await anonymize(e.id, 'Automatikus adattörlés'); console.log(`Esemény #${e.id} adatai anonimizálva (lejárt a megőrzési idő).`); }
}

// ---------------------------------------------------------------- nyilvános jelentkezés
async function publicEvent(slug) {
  const e = await db.one('SELECT * FROM events WHERE slug=$1', [String(slug).slice(0, 80)]);
  if (!e) throw notFound('esemény');
  return e;
}
R('GET', '/api/public/:slug', 'public', async (ctx) => {
  const e = await publicEvent(ctx.params.slug);
  const [tts, fields] = await Promise.all([
    db.q(`SELECT tt.id, tt.name, tt.price, tt.quota,
       (SELECT COUNT(*)::int FROM guests g JOIN registrations r ON r.id=g.registration_id WHERE g.ticket_type_id=tt.id AND NOT r.cancelled) AS sold
     FROM ticket_types tt WHERE tt.event_id=$1 ORDER BY tt.sort, tt.id`, [e.id]),
    db.q('SELECT key, label, type, required, who, options FROM form_fields WHERE event_id=$1 ORDER BY sort, key', [e.id]),
  ]);
  return {
    name: e.name, date: isoDate(e.event_date), time: e.event_time, venue: e.venue,
    support: e.support_on ? { name: e.support_name, price: Number(e.support_price) } : null,
    open: e.is_open && !e.anonymized, waitlist: e.waitlist_on, left: Math.max(0, e.capacity - (await activeCount(db, e.id))), gdprText: e.gdpr_text,
    tts: tts.map((t) => ({ id: String(t.id), name: t.name, price: Number(t.price), left: t.quota == null ? null : Math.max(0, Number(t.quota) - Number(t.sold)) })),
    fields: fields.map((f) => ({ id: f.key, label: f.label, type: f.type, req: f.required, who: f.who, opts: f.options || [] })),
  };
});
R('POST', '/api/public/:slug/register', 'public', async (ctx) => {
  ctx.limit('public', 20, 10 * 60_000);
  const e = await publicEvent(ctx.params.slug);
  const r = await createRegistration(e.id, { guests: ctx.body.guests, supportQty: ctx.body.supportQty, consent: ctx.body.consent === true }, 'Jelentkezési oldal', 'public');
  return { ok: true, email: r.email };
});

// ---------------------------------------------------------------- kivetítő
// A tévé/kivetítő bejelentkezés nélkül, egy titkos linkkel nyitja meg az oldalt. A link csak
// a terem rajzát, az asztalneveket és az épp beléptetett vendégek nevét adja ki; újragenerálható.
const newToken = () => crypto.randomBytes(18).toString('base64url');
const SCREEN_THEMES = ['ejfel', 'naplemente', 'smaragd', 'pezsgo', 'jeg', 'rozsa', 'bordo'];
R('POST', '/api/events/:eid/screen/token', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'kivetito');
  const had = await db.one('SELECT screen_token FROM events WHERE id=$1', [eid]);
  const token = newToken();
  await db.run('UPDATE events SET screen_token=$2 WHERE id=$1', [eid, token]);
  await log(db, eid, ctx.user.name, had.screen_token ? 'Kivetítő link újragenerálva (a régi link megszűnt)' : 'Kivetítő link létrehozva');
  return { token };
});
R('PATCH', '/api/events/:eid/screen', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'kivetito');
  const b = ctx.body;
  if (b.msgs !== undefined) {
    if (!Array.isArray(b.msgs) || b.msgs.length > 30) throw bad('Legfeljebb 30 üzenet lehet.');
    const msgs = b.msgs.map((m) => str(m, 'üzenet', { max: 160 })).filter(Boolean);
    await db.run('UPDATE events SET screen_msgs=$2::jsonb WHERE id=$1', [eid, JSON.stringify(msgs)]);
  }
  if (b.names !== undefined) await db.run('UPDATE events SET screen_names=$2 WHERE id=$1', [eid, !!b.names]);
  if (b.show !== undefined) await db.run('UPDATE events SET screen_show=$2 WHERE id=$1', [eid, int(b.show, 'megjelenítési idő (3–60 másodperc)', { min: 3, max: 60 })]);
  if (b.theme !== undefined) {
    const own = (await db.one('SELECT screen_themes FROM events WHERE id=$1', [eid])).screen_themes || [];
    if (!SCREEN_THEMES.includes(b.theme) && !own.some((t) => t.id === b.theme)) throw bad('Ismeretlen színkombó.');
    await db.run('UPDATE events SET screen_theme=$2 WHERE id=$1', [eid, b.theme]);
  }
  await log(db, eid, ctx.user.name, 'Kivetítő beállításai módosítva');
  return { ok: true };
});
// --- saját színkombók (eseményenként legfeljebb 3)
const SCREEN_THEMES_MAX = 3;
const HEX = /^#[0-9a-f]{6}$/i;
function themeInput(b) {
  const name = str(b.name, 'színkombó neve', { min: 1, max: 40 });
  const o = { name };
  for (const k of ['bg', 'b1', 'b2', 'b3', 'fl']) {
    if (!HEX.test(String(b[k] || ''))) throw bad('Hibás szín: ' + k);
    o[k] = String(b[k]).toLowerCase();
  }
  return o;
}
async function ownThemes(eid) { return (await db.one('SELECT screen_themes FROM events WHERE id=$1', [eid])).screen_themes || []; }
const saveThemes = (eid, list) => db.run('UPDATE events SET screen_themes=$2::jsonb WHERE id=$1', [eid, JSON.stringify(list)]);
R('POST', '/api/events/:eid/screen/themes', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'kivetito');
  const t = themeInput(ctx.body), list = await ownThemes(eid);
  if (list.length >= SCREEN_THEMES_MAX) throw bad(`Legfeljebb ${SCREEN_THEMES_MAX} saját színkombó lehet. Törölj vagy írj át egy meglévőt.`);
  t.id = 'c' + crypto.randomBytes(4).toString('hex');
  await saveThemes(eid, [...list, t]);
  // az új kombó rögtön ki is lesz választva
  if (ctx.body.use !== false) await db.run('UPDATE events SET screen_theme=$2 WHERE id=$1', [eid, t.id]);
  await log(db, eid, ctx.user.name, `Saját színkombó létrehozva: ${t.name}`);
  return { id: t.id };
});
R('PUT', '/api/events/:eid/screen/themes/:tid', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'kivetito');
  const list = await ownThemes(eid), i = list.findIndex((t) => t.id === ctx.params.tid);
  if (i < 0) throw notFound('színkombó');
  list[i] = { ...themeInput(ctx.body), id: list[i].id };
  await saveThemes(eid, list);
  await log(db, eid, ctx.user.name, `Saját színkombó módosítva: ${list[i].name}`);
  return { ok: true };
});
R('DELETE', '/api/events/:eid/screen/themes/:tid', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'kivetito');
  const list = await ownThemes(eid), t = list.find((x) => x.id === ctx.params.tid);
  if (!t) throw notFound('színkombó');
  await saveThemes(eid, list.filter((x) => x !== t));
  // ha ez volt kiválasztva, a kivetítő az alap színkombóra vált
  await db.run(`UPDATE events SET screen_theme='ejfel' WHERE id=$1 AND screen_theme=$2`, [eid, t.id]);
  await log(db, eid, ctx.user.name, `Saját színkombó törölve: ${t.name}`);
  return { ok: true };
});
/** Próbaüdvözlés: a kivetítők néhány másodpercig egy próbavendéget mutatnak. */
R('POST', '/api/events/:eid/screen/ping', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'kivetito');
  await db.run('UPDATE events SET screen_ping=now() WHERE id=$1', [eid]);
  return { ok: true };
});

// --- beléptető kivetítők párosítása
// A beléptetés módban nyitott kivetítő (?m=belep) a szervertől saját azonosítót és egy 4 jegyű kódot kap.
// A beléptető a telefonján beírja a kódot; onnantól a kivetítő csak az ő eszközén beléptetett vendégeket mutatja.
const PAIR_LIVE = "interval '30 seconds'"; // ennyi ideje kellett jelentkeznie a kivetítőnek, hogy a kódja érvényes legyen
/** Új, az eseményen épp nem használt kód (0000–9999). */
async function freePairCode(eid) {
  await db.run(`DELETE FROM screen_pairs WHERE event_id=$1 AND dev IS NULL AND seen_at < now() - interval '10 minutes'`, [eid]);
  const used = new Set((await db.q('SELECT code FROM screen_pairs WHERE event_id=$1 AND code IS NOT NULL', [eid])).map((r) => r.code));
  for (let i = 0; i < 50; i++) {
    const c = String(crypto.randomInt(10000)).padStart(4, '0');
    if (!used.has(c)) return c;
  }
  throw new HttpError(503, 'Most nincs szabad párosító kód, próbáld újra.');
}
/** A kivetítő párosítási állapota; ha még nincs (vagy idegen az azonosító), újat kap. */
async function screenPair(eid, sid) {
  let p = sid ? await db.one('UPDATE screen_pairs SET seen_at=now() WHERE id=$1 AND event_id=$2 RETURNING *', [sid, eid]) : null;
  if (!p) {
    for (let i = 0; !p; i++) {
      try { p = await db.one('INSERT INTO screen_pairs (id, event_id, code) VALUES ($1,$2,$3) RETURNING *', [newToken(), eid, await freePairCode(eid)]); }
      catch (err) { if (err.code !== '23505' || i >= 3) throw err; } // két kivetítő egyszerre kapta ugyanazt a kódot
    }
  } else if (!p.dev && !p.code) {
    // leválasztották: új kód
    for (let i = 0; !p.code; i++) {
      try { p = await db.one('UPDATE screen_pairs SET code=$2 WHERE id=$1 RETURNING *', [p.id, await freePairCode(eid)]); }
      catch (err) { if (err.code !== '23505' || i >= 3) throw err; }
    }
  }
  return p;
}
const pairOut = (p) => ({ id: p.id, by: p.dev_name, at: ms(p.paired_at), seen: ms(p.seen_at), live: Date.now() - ms(p.seen_at) < 30_000 });
R('POST', '/api/events/:eid/screen/pair', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'belep');
  ctx.limit('pair', 20, 60_000);
  const dev = devOf(ctx.body.dev);
  if (!dev) throw bad('Hiányzik az eszköz azonosítója. Töltsd újra az oldalt.');
  const code = String(ctx.body.code ?? '').replace(/\D/g, '');
  if (code.length !== 4) throw bad('A kód 4 számjegyből áll.');
  const p = await db.one(`UPDATE screen_pairs SET dev=$3, dev_name=$4, code=NULL, paired_at=now()
    WHERE event_id=$1 AND code=$2 AND seen_at > now() - ${PAIR_LIVE} RETURNING *`, [eid, code, dev, ctx.user.name]);
  if (!p) throw new HttpError(404, 'Nincs ilyen kód. Nézd meg újra a kivetítőn, és hogy ugyanahhoz az eseményhez tartozik-e.');
  await log(db, eid, ctx.user.name, 'Beléptető kivetítő párosítva');
  return pairOut(p);
});
/** Az eseményen párosított kivetítők; dev megadásával csak az ehhez az eszközhöz párosítottak. */
R('GET', '/api/events/:eid/screen/pairs', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  const acc = await need(ctx.user, eid, ['belep', 'kivetito']);
  const dev = devOf(ctx.query.get('dev'));
  // aki csak beléptet, a saját eszközéhez párosítottakat látja
  if (!dev && !acc.perms.includes('kivetito')) throw forbidden();
  const rows = await db.q(`SELECT * FROM screen_pairs WHERE event_id=$1 AND dev IS NOT NULL AND ($2::text IS NULL OR dev=$2) ORDER BY paired_at`, [eid, dev]);
  return { pairs: rows.map(pairOut) };
});
R('DELETE', '/api/events/:eid/screen/pairs/:sid', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  const acc = await need(ctx.user, eid, ['belep', 'kivetito']);
  const dev = devOf(ctx.query.get('dev'));
  if (!dev && !acc.perms.includes('kivetito')) throw forbidden();
  const n = await db.run('UPDATE screen_pairs SET dev=NULL, dev_name=NULL, paired_at=NULL WHERE id=$1 AND event_id=$2 AND dev IS NOT NULL AND ($3::text IS NULL OR dev=$3)', [String(ctx.params.sid).slice(0, 64), eid, dev]);
  if (!n) throw notFound('párosított kivetítő');
  await log(db, eid, ctx.user.name, 'Beléptető kivetítő leválasztva');
  return { ok: true };
});

/** A szavazás eredménye lehetőségenként (nevek nélkül). */
async function pollTally(pollId) {
  const rows = await db.q('SELECT choice, COUNT(*)::int AS c FROM poll_ballots WHERE poll_id=$1 AND choice IS NOT NULL GROUP BY choice', [pollId]);
  return Object.fromEntries(rows.map((r) => [r.choice, Number(r.c)]));
}
const pollPublic = (p, tally) => ({
  q: p.question, status: p.status,
  opts: (p.options || []).map((o) => ({ id: o.id, label: o.label, votes: tally[o.id] || 0 })),
  votes: Object.values(tally).reduce((s, n) => s + n, 0),
});

R('GET', '/api/screen/:token', 'public', async (ctx) => {
  ctx.limit('screen', 400, 60_000);
  const tok = String(ctx.params.token).slice(0, 64);
  const e = await db.one('SELECT * FROM events WHERE screen_token=$1', [tok]);
  if (!e) throw notFound('kivetítő (a link megszűnt vagy hibás)');
  // beléptetés módban a kivetítő párosítva csak a saját beléptetőjének érkezőit kapja, párosítás nélkül senkit
  const pair = ctx.query.get('m') === 'belep' ? await screenPair(e.id, String(ctx.query.get('sid') || '').slice(0, 64)) : null;
  const [tables, arrivals, cnt, poll] = await Promise.all([
    db.q('SELECT id, name, shape, seats, x, y FROM seat_tables WHERE event_id=$1 ORDER BY id', [e.id]),
    // csak a frissen érkezők: az offline beléptetés később szinkronizált, régi időpontú sorai nem villannak fel
    db.q(`SELECT g.id, g.name, g.pos, g.table_id, g.seat_no, g.checked_in_at, g.registration_id FROM guests g JOIN registrations r ON r.id=g.registration_id
      WHERE g.event_id=$1 AND NOT r.cancelled AND g.checked_in_at > now() - interval '90 seconds' AND ($2::boolean OR g.checkin_dev = $3)
      ORDER BY g.checked_in_at, g.id LIMIT 30`, [e.id, !pair, pair ? pair.dev : null]),
    db.one(`SELECT COUNT(*)::int AS total, COUNT(g.checked_in_at)::int AS inn FROM guests g JOIN registrations r ON r.id=g.registration_id WHERE g.event_id=$1 AND NOT r.cancelled`, [e.id]),
    db.one(`SELECT * FROM polls WHERE event_id=$1 AND status <> 'draft' ORDER BY (status='open') DESC, created_at DESC LIMIT 1`, [e.id]),
  ]);
  const tName = (tid) => (tables.find((t) => t.id === tid) || {}).name || null;
  const names = e.screen_names && !e.anonymized;
  // r: a foglalás, b: ő a foglaló; az egy társaságba tartozókat a kivetítő egy üdvözlésben mutatja
  const arr = arrivals.map((g) => ({ id: String(g.id), n: names ? g.name : null, tb: g.table_id ? String(g.table_id) : null, table: tName(g.table_id), sn: seatsOn(e) && g.table_id && g.seat_no ? Number(g.seat_no) : null, t: ms(g.checked_in_at), r: String(g.registration_id), b: g.pos === 1 }));
  if (e.screen_ping && Date.now() - ms(e.screen_ping) < 15_000 && (!pair || pair.dev)) {
    const t0 = tables[0];
    arr.push({ id: 'proba-' + ms(e.screen_ping), n: names ? 'Próba Vendég' : null, tb: t0 ? String(t0.id) : null, table: t0 ? t0.name : null, sn: t0 && seatsOn(e) ? 1 : null, t: ms(e.screen_ping), r: 'proba', test: true });
  }
  // a vendégek által engedélyezett legfrissebb szelfik: az üdvözlő tévén a köszöntővel váltakozva, a képek nézetben
  // (m=kep) egymagukban; itt csak az azonosítójuk megy
  const mode = ctx.query.get('m');
  const selfies = (!mode || mode === 'udv' || mode === 'kep') && screenSelfiesOn(e)
    ? (await db.q(`SELECT id FROM event_files WHERE event_id=$1 AND screen_ok AND booth_op IS NOT NULL ORDER BY id DESC LIMIT ${mode === 'kep' ? 200 : 30}`, [e.id])).map((r) => String(r.id)) : [];
  return {
    selfies,
    name: e.name, date: isoDate(e.event_date), time: e.event_time, venue: e.venue,
    msgs: e.screen_msgs || [], names, theme: e.screen_theme, themes: e.screen_themes || [], show: Number(e.screen_show),
    room: e.room_items || null,
    tables: tables.map((t) => ({ id: String(t.id), name: t.name, shape: t.shape, seats: Number(t.seats), x: Number(t.x), y: Number(t.y) })),
    arrivals: mode === 'kep' ? [] : arr, inn: Number(cnt.inn), total: Number(cnt.total),
    poll: poll ? pollPublic(poll, await pollTally(poll.id)) : null,
    pair: pair ? { sid: pair.id, code: pair.code, by: pair.dev ? pair.dev_name : null } : null,
    now: Date.now(),
  };
});

R('GET', '/api/screen/:token/selfie/:fid', 'public', async (ctx) => {
  ctx.limit('screenimg', 600, 60_000);
  const e = await db.one('SELECT * FROM events WHERE screen_token=$1', [String(ctx.params.token).slice(0, 64)]);
  const fid = Number(ctx.params.fid);
  const f = e && screenSelfiesOn(e) && Number.isSafeInteger(fid) && fid > 0
    ? await db.one('SELECT data FROM event_files WHERE event_id=$1 AND id=$2 AND screen_ok AND booth_op IS NOT NULL', [e.id, fid]) : null;
  if (!f) throw notFound('kép');
  ctx.res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': f.data.length, 'Cache-Control': 'private, max-age=600', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  ctx.res.end(f.data);
});

// ---------------------------------------------------------------- tombola
// Csak nyilvántartás: mit ajánlottak fel, és ki hozta. A sorszám eseményenként folyamatos, törléskor sem lép vissza.
const tombolaOut = (t) => ({ id: String(t.id), no: Number(t.no), what: t.what, who: t.donor, note: t.note, by: t.created_by, t: ms(t.created_at) });
function tombolaInput(b) {
  return {
    what: str(b.what, 'mi az', { min: 1, max: 200 }),
    donor: str(b.who ?? '', 'ki hozta', { max: 200 }),
    note: str(b.note ?? '', 'megjegyzés', { max: 500 }),
  };
}
R('POST', '/api/events/:eid/tombola', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'tombola');
  const o = tombolaInput(ctx.body);
  const t = await db.tx(async (tx) => {
    // eseményenkénti számláló: két egyszerre felvett tárgy sem kap egyforma sorszámot, és törlés után sem lép vissza
    const n = await tx.one('UPDATE events SET tombola_seq = tombola_seq + 1 WHERE id=$1 RETURNING tombola_seq AS no', [eid]);
    const row = await tx.one('INSERT INTO tombola_items (event_id, no, what, donor, note, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [eid, n.no, o.what, o.donor, o.note, ctx.user.name]);
    await log(tx, eid, ctx.user.name, `Tombolatárgy felvéve: ${row.no}. ${o.what}${o.donor ? ` (${o.donor})` : ''}`);
    return row;
  });
  return tombolaOut(t);
});
R('PUT', '/api/tombola/:tid', 'user', async (ctx) => {
  const tid = id(ctx.params.tid);
  const eid = await eventOf('tombola_items', tid);
  await need(ctx.user, eid, 'tombola');
  const o = tombolaInput(ctx.body);
  const t = await db.one('UPDATE tombola_items SET what=$2, donor=$3, note=$4 WHERE id=$1 RETURNING *', [tid, o.what, o.donor, o.note]);
  await log(db, eid, ctx.user.name, `Tombolatárgy módosítva: ${t.no}. ${t.what}`);
  return tombolaOut(t);
});
R('DELETE', '/api/tombola/:tid', 'user', async (ctx) => {
  const tid = id(ctx.params.tid);
  const eid = await eventOf('tombola_items', tid);
  await need(ctx.user, eid, 'tombola');
  const t = await db.one('DELETE FROM tombola_items WHERE id=$1 RETURNING *', [tid]);
  await log(db, eid, ctx.user.name, `Tombolatárgy törölve: ${t.no}. ${t.what}`);
  return { ok: true };
});

// ---------------------------------------------------------------- szavazás
// A szavazólap e-mailben megy ki, vendégenként egy titkos kóddal. A levélben lévő gomb csak
// megnyitja a szavazóoldalt; a szavazat a megerősítő koppintással rögzül. Így a levelezőprogramok
// linkellenőrzője (ami minden linket megnyit) nem tud helyettük szavazni.
function cleanOptions(v) {
  if (!Array.isArray(v)) throw bad('Hibás lehetőségek.');
  const labels = v.map((o) => str(o, 'lehetőség', { max: 120 })).filter(Boolean);
  if (labels.length < 2) throw bad('Legalább két lehetőség kell.');
  if (labels.length > 12) throw bad('Legfeljebb 12 lehetőség lehet.');
  if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) throw bad('Két lehetőség nem lehet ugyanaz.');
  return labels.map((label, i) => ({ id: 'o' + (i + 1), label }));
}
/** Akiknek még kimehet a szavazólap: van e-mail címük, nem mondták le, (ha kell) már bent vannak,
    és erre a címre még nem ment szavazólap. Egy e-mail címre egy szavazat jut. */
async function pollTargets(t, poll) {
  const rows = await t.q(`SELECT g.id, g.name, g.answers->>'email' AS email FROM guests g JOIN registrations r ON r.id=g.registration_id
    WHERE g.event_id=$1 AND NOT r.cancelled AND COALESCE(g.answers->>'email','') <> '' ${poll.audience === 'bent' ? 'AND g.checked_in_at IS NOT NULL' : ''}
    ORDER BY g.checked_in_at NULLS LAST, g.id`, [poll.event_id]);
  const had = new Set((await t.q('SELECT lower(email) AS e FROM poll_ballots WHERE poll_id=$1', [poll.id])).map((x) => x.e));
  const out = [];
  for (const g of rows) { const k = g.email.toLowerCase(); if (had.has(k)) continue; had.add(k); out.push(g); }
  return out;
}
async function pollList(eid) {
  const polls = await db.q('SELECT * FROM polls WHERE event_id=$1 ORDER BY created_at DESC, id DESC', [eid]);
  const out = [];
  for (const p of polls) {
    const [tally, sent, waiting] = await Promise.all([
      pollTally(p.id),
      db.one('SELECT COUNT(*)::int AS c FROM poll_ballots WHERE poll_id=$1', [p.id]),
      p.status === 'closed' ? [] : pollTargets(db, p),
    ]);
    out.push({ id: String(p.id), ...pollPublic(p, tally), audience: p.audience, by: p.created_by, t: ms(p.created_at), sent: Number(sent.c), waiting: waiting.length });
  }
  return out;
}
async function pollOf(ctx) {
  const pid = id(ctx.params.pid);
  const eid = await eventOf('polls', pid);
  await need(ctx.user, eid, 'szavazas');
  return { pid, eid, p: await db.one('SELECT * FROM polls WHERE id=$1', [pid]) };
}
R('POST', '/api/events/:eid/polls', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'szavazas');
  const q = str(ctx.body.question, 'kérdés', { min: 1, max: 300 });
  const opts = cleanOptions(ctx.body.options);
  const audience = ctx.body.audience === 'mind' ? 'mind' : 'bent';
  const p = await db.one('INSERT INTO polls (event_id, question, options, audience, created_by) VALUES ($1,$2,$3::jsonb,$4,$5) RETURNING id', [eid, q, JSON.stringify(opts), audience, ctx.user.name]);
  await log(db, eid, ctx.user.name, `Új szavazás: ${q}`);
  return { id: String(p.id) };
});
R('PATCH', '/api/polls/:pid', 'user', async (ctx) => {
  const { pid, eid, p } = await pollOf(ctx);
  const b = ctx.body;
  const draft = p.status === 'draft';
  if ((b.question !== undefined || b.options !== undefined) && !draft) throw bad('A kiküldött szavazás kérdése és lehetőségei már nem módosíthatók.');
  const q = b.question !== undefined ? str(b.question, 'kérdés', { min: 1, max: 300 }) : p.question;
  const opts = b.options !== undefined ? cleanOptions(b.options) : p.options;
  const audience = b.audience !== undefined ? (b.audience === 'mind' ? 'mind' : 'bent') : p.audience;
  await db.run('UPDATE polls SET question=$2, options=$3::jsonb, audience=$4 WHERE id=$1', [pid, q, JSON.stringify(opts), audience]);
  await log(db, eid, ctx.user.name, `Szavazás módosítva: ${q}`);
  return { ok: true };
});
R('DELETE', '/api/polls/:pid', 'user', async (ctx) => {
  const { pid, eid, p } = await pollOf(ctx);
  await db.run('DELETE FROM polls WHERE id=$1', [pid]);
  await log(db, eid, ctx.user.name, `Szavazás törölve: ${p.question}`);
  return { ok: true };
});
/** Kiküldés: akinek még nem ment szavazólap, most megkapja (később érkezőknek újra megnyomható). */
R('POST', '/api/polls/:pid/send', 'user', async (ctx) => {
  const { pid, eid, p } = await pollOf(ctx);
  if (p.status === 'closed') throw bad('A lezárt szavazásra már nem lehet szavazólapot küldeni.');
  const e = await db.one('SELECT * FROM events WHERE id=$1', [eid]);
  if (e.anonymized) throw bad('Ez az esemény már lezárult.');
  const base = appUrl(ctx.req);
  const made = await db.tx(async (t) => {
    await t.q('SELECT pg_advisory_xact_lock($1, $2)', [eid, pid]);
    const targets = await pollTargets(t, p);
    const out = [];
    for (const g of targets) {
      const token = newToken();
      await t.run('INSERT INTO poll_ballots (poll_id, guest_id, email, token) VALUES ($1,$2,$3,$4)', [pid, g.id, g.email.toLowerCase(), token]);
      out.push({ ...g, token });
    }
    if (p.status === 'draft') await t.run(`UPDATE polls SET status='open' WHERE id=$1`, [pid]);
    if (out.length) await log(t, eid, ctx.user.name, `Szavazólap kiküldve ${out.length} címzettnek: ${p.question}`);
    return out;
  });
  for (const g of made) await mail.sendPoll({ event: e, guestId: g.id, name: g.name, email: g.email, question: p.question, options: p.options, url: `${base}/sz/${g.token}`, sentBy: ctx.user.name });
  return { queued: made.length, smtp: mail.smtpConfigured() };
});
R('POST', '/api/polls/:pid/close', 'user', async (ctx) => {
  const { pid, eid, p } = await pollOf(ctx);
  if (p.status !== 'open') throw bad('Csak nyitott szavazás zárható le.');
  await db.run(`UPDATE polls SET status='closed' WHERE id=$1`, [pid]);
  await log(db, eid, ctx.user.name, `Szavazás lezárva: ${p.question}`);
  return { ok: true };
});
R('POST', '/api/polls/:pid/reopen', 'user', async (ctx) => {
  const { pid, eid, p } = await pollOf(ctx);
  if (p.status !== 'closed') throw bad('Csak lezárt szavazás nyitható újra.');
  await db.run(`UPDATE polls SET status='open' WHERE id=$1`, [pid]);
  await log(db, eid, ctx.user.name, `Szavazás újranyitva: ${p.question}`);
  return { ok: true };
});

async function ballotOf(token) {
  const b = await db.one(`SELECT b.*, p.question, p.options, p.status, p.event_id, e.name AS event_name, e.anonymized
    FROM poll_ballots b JOIN polls p ON p.id=b.poll_id JOIN events e ON e.id=p.event_id WHERE b.token=$1`, [String(token).slice(0, 64)]);
  if (!b) throw notFound('szavazólap (a link hibás, vagy a szavazást törölték)');
  return b;
}
R('GET', '/api/vote/:token', 'public', async (ctx) => {
  ctx.limit('vote', 60, 60_000);
  const b = await ballotOf(ctx.params.token);
  const res = { event: b.event_name, q: b.question, status: b.status, opts: (b.options || []).map((o) => ({ id: o.id, label: o.label })), choice: b.choice };
  if (b.status === 'closed') res.result = pollPublic(b, await pollTally(b.poll_id));
  return res;
});
R('POST', '/api/vote/:token', 'public', async (ctx) => {
  ctx.limit('vote', 60, 60_000);
  const b = await ballotOf(ctx.params.token);
  if (b.status !== 'open' || b.anonymized) throw bad('Ez a szavazás már lezárult.');
  const choice = str(ctx.body.choice, 'választás', { min: 1, max: 10 });
  if (!(b.options || []).some((o) => o.id === choice)) throw bad('Ismeretlen lehetőség.');
  // amíg nyitva van, meg lehet gondolni: a legutolsó választás számít
  await db.run('UPDATE poll_ballots SET choice=$2, voted_at=now() WHERE id=$1', [b.id, choice]);
  return { ok: true, choice };
});

// ---------------------------------------------------------------- fájltár
// Közös fájlok az eseményhez, mappákban (mint egy Google Drive). A gyökérben mindenki dolgozhat, aki
// az eseményhez hozzá van rendelve. Mappánként egyedi hozzáférés állítható be: mindenkinek az eseményen
// (nincs / megtekintő / szerkesztő), és ezt személyenként felül lehet írni. Egyedi beállítás nélkül a mappa
// a szülőjét örökli. Almappában legfeljebb annyi jog lehet, amennyi a szülőben: aki a szülőt nem látja,
// a benne lévőket sem. Az adminisztrátor és a mappa létrehozója mindig szerkesztő (ha a szülőhöz hozzáfér).
// Megtekintő: lát, megnyit, letölt. Szerkesztő: ezen felül feltölt, mappát hoz létre, átnevez, áthelyez, töröl.
const FILE_MAX = 25 * 1024 * 1024;
const EVENT_FILES_MAX = 500 * 1024 * 1024;
// a böngészőben megnyitható (nem letöltendő) típusok; minden más letöltésként megy ki,
// hogy feltöltött HTML vagy SVG ne futhasson a Nyitány címén
const INLINE = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'text/plain', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm', 'video/mp4', 'video/webm']);
// ha a böngésző nem küld típust, a kiterjesztésből találjuk ki (az előnézethez kell)
const EXT_MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', txt: 'text/plain', csv: 'text/csv', md: 'text/markdown', json: 'application/json', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const RANK = { none: 0, view: 1, edit: 2 };
const ROLE_HU = { none: 'nincs hozzáférés', view: 'megtekintő', edit: 'szerkesztő' };
const cleanName = (v) => String(v || '').replace(/[\u0000-\u001f\u007f/\\]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
const minRole = (a, b) => (RANK[a] <= RANK[b] ? a : b);

/** Az esemény mappái, és hogy a felhasználó milyen szerepben fér hozzájuk (null: gyökér). */
async function fileAccess(eid, acc) {
  const rows = await db.q('SELECT * FROM file_folders WHERE event_id=$1 ORDER BY id', [eid]);
  const by = new Map(rows.map((r) => [r.id, r]));
  const memo = new Map();
  const role = (fid) => {
    if (fid == null) return 'edit';
    if (memo.has(fid)) return memo.get(fid);
    const f = by.get(fid);
    if (!f) return 'none';
    memo.set(fid, 'none'); // körkörös hivatkozás ellen
    const parent = role(f.parent_id);
    let r;
    if (parent === 'none') r = 'none';
    else if (acc.lvl === 'admin' || f.owner_id === acc.uid) r = 'edit';
    else if (!f.share_custom) r = parent;
    else r = minRole((f.share_users || {})[acc.uid] || f.share_all, parent);
    memo.set(fid, r);
    return r;
  };
  const canShare = (f) => acc.lvl === 'admin' || (f.owner_id === acc.uid && role(f.id) === 'edit');
  return { rows, by, role, canShare };
}
/** A mappa, a felhasználó legalább `min` szerepével; különben 403/404. */
async function folderFor(user, fid, min) {
  const eid = await eventOf('file_folders', fid);
  const acc = await need(user, eid, 'any');
  const fa = await fileAccess(eid, acc);
  const r = fa.role(fid);
  if (r === 'none') throw notFound('mappa');
  if (RANK[r] < RANK[min]) throw new HttpError(403, 'Ehhez a mappához csak megtekintő jogod van.');
  return { eid, acc, fa, f: fa.by.get(fid) };
}
/** Célmappa (feltöltés, áthelyezés, új mappa): null a gyökér. Szerkesztői jog kell hozzá. */
function targetDir(fa, raw) {
  if (raw === null || raw === undefined || raw === '' || raw === 'root') return null;
  const t = id(raw, 'mappa');
  if (!fa.by.has(t) || fa.role(t) === 'none') throw notFound('mappa');
  if (fa.role(t) !== 'edit') throw new HttpError(403, 'Ebbe a mappába csak megtekintő jogod van.');
  return t;
}
/** Fájlt törölhet: a feltöltője, az adminisztrátor, és annak a mappának a létrehozója, amelyben van. */
const canDelFile = (acc, fa, f) => acc.lvl === 'admin' || f.uploader_id === acc.uid || (f.folder_id != null && fa.by.get(f.folder_id)?.owner_id === acc.uid && fa.role(f.folder_id) === 'edit');
async function fileFor(user, fileId, min) {
  const eid = await eventOf('event_files', fileId);
  const acc = await need(user, eid, 'any');
  const fa = await fileAccess(eid, acc);
  const f = await db.one('SELECT id, name, mime, size, folder_id, uploader_id FROM event_files WHERE id=$1', [fileId]);
  const r = fa.role(f.folder_id);
  if (r === 'none') throw notFound('fájl');
  if (RANK[r] < RANK[min]) throw new HttpError(403, 'Ebben a mappában csak megtekintő jogod van.');
  return { eid, acc, fa, f, role: r };
}
/** Mappa elérési útja a naplóhoz: „Zene / Nyitótánc”. */
const dirPath = (fa, fid) => { const p = []; for (let x = fid, n = 0; x != null && n < 50; x = fa.by.get(x)?.parent_id, n++) p.unshift(fa.by.get(x)?.name || '?'); return p.join(' / '); };

/** A fájltár a bundle-be: csak az látszik, amihez a felhasználónak van hozzáférése. */
async function filesBundle(eid, acc) {
  const [fa, files, used, people] = await Promise.all([
    fileAccess(eid, acc),
    db.q('SELECT id, name, mime, size, folder_id, uploaded_by, uploader_id, created_at, booth_op IS NOT NULL AS selfie FROM event_files WHERE event_id=$1 ORDER BY lower(name), id', [eid]),
    db.one('SELECT COALESCE(SUM(size),0)::bigint AS s FROM event_files WHERE event_id=$1', [eid]),
    db.q('SELECT u.id, u.name FROM event_staff s JOIN users u ON u.id=s.user_id WHERE s.event_id=$1 AND u.role <> $2 ORDER BY lower(u.name)', [eid, 'admin']),
  ]);
  const folders = fa.rows.filter((f) => fa.role(f.id) !== 'none').map((f) => {
    const sh = fa.canShare(f);
    return {
      id: String(f.id), p: f.parent_id == null ? null : String(f.parent_id), name: f.name, by: f.owner_name, t: ms(f.created_at), role: fa.role(f.id), share: sh,
      // ki és hogyan fér hozzá: a megosztás beállítója látja részletesen, más csak azt, hogy korlátozott-e
      acl: { custom: f.share_custom, all: f.share_all, users: sh ? f.share_users || {} : {} },
    };
  });
  return {
    folders,
    files: files.filter((f) => fa.role(f.folder_id) !== 'none').map((f) => {
      const r = fa.role(f.folder_id);
      return { id: String(f.id), name: f.name, mime: f.mime, size: Number(f.size), dir: f.folder_id == null ? null : String(f.folder_id), by: f.uploaded_by, t: ms(f.created_at), edit: r === 'edit', del: canDelFile(acc, fa, f), ...(f.selfie ? { selfie: true } : {}) };
    }),
    used: Number(used.s), people: people.map((u) => ({ id: String(u.id), name: u.name })),
  };
}

// --- mappák
R('POST', '/api/events/:eid/folders', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  const acc = await need(ctx.user, eid, 'any');
  const fa = await fileAccess(eid, acc);
  const parent = targetDir(fa, ctx.body.parent);
  const name = cleanName(ctx.body.name);
  if (!name) throw bad('Add meg a mappa nevét.');
  if (fa.rows.length >= 2000) throw bad('Túl sok mappa.');
  const f = await db.one('INSERT INTO file_folders (event_id, parent_id, name, owner_id, owner_name) VALUES ($1,$2,$3,$4,$5) RETURNING id', [eid, parent, name, ctx.user.id, ctx.user.name]);
  await log(db, eid, ctx.user.name, `Mappa létrehozva: ${parent == null ? '' : dirPath(fa, parent) + ' / '}${name}`);
  return { id: String(f.id) };
});
R('PATCH', '/api/folders/:fid', 'user', async (ctx) => {
  const fid = id(ctx.params.fid);
  const b = ctx.body;
  const { eid, fa, f } = await folderFor(ctx.user, fid, b.share !== undefined && b.name === undefined && b.parent === undefined ? 'view' : 'edit');
  const o = {}, what = [];
  if (b.name !== undefined) {
    o.name = cleanName(b.name);
    if (!o.name) throw bad('Add meg a mappa nevét.');
    if (o.name !== f.name) what.push(`Mappa átnevezve: ${f.name} → ${o.name}`);
  }
  if (b.parent !== undefined) {
    const to = targetDir(fa, b.parent);
    // saját magába vagy egy almappájába nem tehető
    for (let x = to, n = 0; x != null && n < 100; x = fa.by.get(x)?.parent_id, n++) if (x === fid) throw bad('Egy mappa nem tehető saját magába vagy egy almappájába.');
    if (to !== f.parent_id) { o.parent_id = to; what.push(`Mappa áthelyezve: ${f.name} → ${to == null ? 'Fájltár' : dirPath(fa, to)}`); }
  }
  if (b.share !== undefined) {
    if (!fa.canShare(f)) throw new HttpError(403, 'A hozzáférést a mappa létrehozója vagy az adminisztrátor állíthatja be.');
    const s = b.share || {};
    const all = s.all === undefined ? f.share_all : String(s.all);
    if (!RANK.hasOwnProperty(all)) throw bad('Hibás hozzáférési szint.');
    const staff = new Set((await db.q('SELECT user_id FROM event_staff WHERE event_id=$1', [eid])).map((r) => String(r.user_id)));
    const users = {};
    for (const [k, v] of Object.entries(s.users || {})) {
      if (!staff.has(String(k))) throw bad('Csak az eseményhez rendelt segédnek adható hozzáférés.');
      if (!RANK.hasOwnProperty(v)) throw bad('Hibás hozzáférési szint.');
      users[String(k)] = v;
    }
    o.share_custom = !!s.custom; o.share_all = all; o.share_users = JSON.stringify(users);
    const names = Object.keys(users).length ? (await db.q('SELECT id, name FROM users WHERE id = ANY($1::int[])', [Object.keys(users).map(Number)])) : [];
    what.push(`Hozzáférés módosítva: ${dirPath(fa, fid)} – ${!o.share_custom ? 'a szülőmappát követi' : `mindenki: ${ROLE_HU[all]}${names.length ? '; ' + names.map((u) => `${u.name}: ${ROLE_HU[users[String(u.id)]]}`).join(', ') : ''}`}`);
  }
  const keys = Object.keys(o);
  if (!keys.length) return { ok: true };
  await db.run(`UPDATE file_folders SET ${keys.map((k, i) => `${k}=$${i + 2}${k === 'share_users' ? '::jsonb' : ''}`).join(', ')} WHERE id=$1`, [fid, ...keys.map((k) => o[k])]);
  for (const w of what) await log(db, eid, ctx.user.name, w);
  return { ok: true };
});
R('DELETE', '/api/folders/:fid', 'user', async (ctx) => {
  const fid = id(ctx.params.fid);
  const { eid, fa, f } = await folderFor(ctx.user, fid, 'edit');
  // a teljes tartalom törlődik, abból is, amit a törlő esetleg nem lát: ezért csak a létrehozó vagy az admin
  if (!fa.canShare(f)) throw new HttpError(403, 'Mappát a létrehozója vagy az adminisztrátor törölhet.');
  if (ctx.body.confirm !== true) throw bad('A törlést meg kell erősíteni.');
  const path = dirPath(fa, fid);
  const n = await db.one(`WITH RECURSIVE t AS (SELECT id FROM file_folders WHERE id=$1 UNION ALL SELECT c.id FROM file_folders c JOIN t ON c.parent_id=t.id)
    SELECT (SELECT COUNT(*) FROM event_files WHERE folder_id IN (SELECT id FROM t))::int AS files`, [fid]);
  await db.run('DELETE FROM file_folders WHERE id=$1', [fid]);
  await log(db, eid, ctx.user.name, `Mappa törölve: ${path}${n.files ? ` (${n.files} fájllal)` : ''}`);
  return { ok: true, files: n.files };
});

// --- fájlok
R('POST', '/api/events/:eid/files', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  const acc = await need(ctx.user, eid, 'any');
  const fa = await fileAccess(eid, acc);
  const dir = targetDir(fa, ctx.query.get('folder'));
  const name = cleanName(ctx.query.get('name'));
  if (!name) throw bad('Hiányzik a fájl neve.');
  const buf = ctx.raw;
  if (!buf || !buf.length) throw bad('Üres fájl.');
  let mime = /^[\w.+-]+\/[\w.+-]+$/.test(String(ctx.req.headers['content-type'] || '')) ? String(ctx.req.headers['content-type']).toLowerCase() : 'application/octet-stream';
  if (mime === 'application/octet-stream') mime = EXT_MIME[(name.match(/\.([a-z0-9]{1,8})$/i) || [])[1]?.toLowerCase()] || mime;
  const used = Number((await db.one('SELECT COALESCE(SUM(size),0)::bigint AS s FROM event_files WHERE event_id=$1', [eid])).s);
  if (used + buf.length > EVENT_FILES_MAX) throw bad('Betelt az esemény fájltára (500 MB). Törölj régi fájlokat.');
  const f = await db.one('INSERT INTO event_files (event_id, folder_id, name, mime, size, data, uploaded_by, uploader_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
    [eid, dir, name, mime, buf.length, buf, ctx.user.name, ctx.user.id]);
  await log(db, eid, ctx.user.name, `Fájl feltöltve: ${dir == null ? '' : dirPath(fa, dir) + ' / '}${name}`);
  return { id: String(f.id) };
}, { raw: FILE_MAX });
R('GET', '/api/files/:fid', 'user', async (ctx) => {
  const { f } = await fileFor(ctx.user, id(ctx.params.fid), 'view');
  const inline = ctx.query.get('inline') === '1' && INLINE.has(f.mime);
  const enc = encodeURIComponent(f.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  const ascii = f.name.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '') || 'fajl';
  const size = Number(f.size);
  // a videó és a hang tekeréséhez a böngésző darabokat kér (Range)
  const m = inline && /^bytes=(\d*)-(\d*)$/.exec(String(ctx.req.headers.range || ''));
  let start = 0, end = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(Number(m[2]), size - 1); } else start = Math.max(0, size - Number(m[2]));
    if (start > end || start >= size) { ctx.res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return ctx.res.end(); }
  }
  const part = !!(m && (m[1] || m[2]));
  const d = await db.one('SELECT substring(data from $2 for $3) AS data FROM event_files WHERE id=$1', [f.id, start + 1, end - start + 1]);
  ctx.res.writeHead(part ? 206 : 200, {
    'Content-Type': inline ? f.mime : 'application/octet-stream',
    'Content-Length': d.data.length,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${enc}`,
    'Cache-Control': 'private, no-store',
    ...(inline ? { 'Accept-Ranges': 'bytes' } : {}),
    ...(part ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
    // az előnézet a Nyitány saját ablakában (iframe) jelenik meg; a PDF-nézőt a sandbox letiltaná
    ...(inline ? { 'X-Frame-Options': 'SAMEORIGIN' } : {}),
    'Content-Security-Policy': `default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'${f.mime === 'application/pdf' && inline ? '' : '; sandbox'}`,
  });
  ctx.res.end(d.data);
});
R('PATCH', '/api/files/:fid', 'user', async (ctx) => {
  const { eid, fa, f } = await fileFor(ctx.user, id(ctx.params.fid), 'edit');
  const b = ctx.body, o = {}, what = [];
  if (b.name !== undefined) {
    o.name = cleanName(b.name);
    if (!o.name) throw bad('Add meg a fájl nevét.');
    if (o.name !== f.name) what.push(`Fájl átnevezve: ${f.name} → ${o.name}`);
  }
  if (b.folder !== undefined) {
    const to = targetDir(fa, b.folder);
    if (to !== f.folder_id) { o.folder_id = to; what.push(`Fájl áthelyezve: ${f.name} → ${to == null ? 'Fájltár' : dirPath(fa, to)}`); }
  }
  const keys = Object.keys(o);
  if (!keys.length) return { ok: true };
  await db.run(`UPDATE event_files SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')} WHERE id=$1`, [f.id, ...keys.map((k) => o[k])]);
  for (const w of what) await log(db, eid, ctx.user.name, w);
  return { ok: true };
});
R('DELETE', '/api/files/:fid', 'user', async (ctx) => {
  const { eid, acc, fa, f } = await fileFor(ctx.user, id(ctx.params.fid), 'view');
  if (!canDelFile(acc, fa, f)) throw new HttpError(403, 'Csak a saját feltöltésedet törölheted (vagy a mappa létrehozója, illetve az adminisztrátor).');
  await db.run('DELETE FROM event_files WHERE id=$1', [f.id]);
  await log(db, eid, ctx.user.name, `Fájl törölve: ${f.folder_id == null ? '' : dirPath(fa, f.folder_id) + ' / '}${f.name}`);
  return { ok: true };
});

// --- több fájl és mappa letöltése egy ZIP-ben (tömörítés nélkül: a képek, PDF-ek, videók amúgy is tömörítettek)
const CRC_T = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
const ZIP_TF = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
/** MS-DOS idő és dátum (a ZIP így tárolja), magyar idő szerint. */
function dosTime(d) {
  const [y, mo, da, h, mi, s] = ZIP_TF.format(d || new Date()).match(/\d+/g).map(Number);
  return { time: (h << 11) | (mi << 5) | (s >> 1), date: (Math.max(0, y - 1980) << 9) | (mo << 5) | da };
}
/** Ismétlődő név a ZIP-ben: „kép.jpg” → „kép (2).jpg”. */
function zipUnique(used, p) {
  let q = p;
  for (let n = 2; used.has(q.toLowerCase()); n++) { const m = /^(.*?)(\.[^./]{1,8})?$/.exec(p); q = `${m[1]} (${n})${m[2] || ''}`; }
  used.add(q.toLowerCase());
  return q;
}
R('GET', '/api/events/:eid/files/zip', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  const acc = await need(ctx.user, eid, 'any');
  const fa = await fileAccess(eid, acc);
  const list = (k) => String(ctx.query.get(k) || '').split(',').filter(Boolean).slice(0, 5000).map((x) => id(x, k === 'fi' ? 'fájl' : 'mappa'));
  const fis = new Set(list('fi')), fos = list('fo');
  if (!fis.size && !fos.length) throw bad('Nincs kijelölve semmi.');
  // a kijelölt mappák és a látható almappáik, az útvonalukkal a ZIP-en belül
  const kids = new Map();
  for (const f of fa.rows) { if (!kids.has(f.parent_id)) kids.set(f.parent_id, []); kids.get(f.parent_id).push(f); }
  const used = new Set(), dirs = new Map();
  const walk = (f, pre) => {
    if (dirs.has(f.id) || fa.role(f.id) === 'none') return;
    dirs.set(f.id, zipUnique(used, pre + f.name));
    for (const c of kids.get(f.id) || []) walk(c, dirs.get(f.id) + '/');
  };
  for (const d of fos) { if (!fa.by.has(d) || fa.role(d) === 'none') throw notFound('mappa'); walk(fa.by.get(d), ''); }
  const rows = await db.q(`SELECT id, name, size, folder_id, created_at FROM event_files WHERE event_id=$1 AND (id = ANY($2::int[]) OR folder_id = ANY($3::int[])) ORDER BY lower(name), id`, [eid, [...fis], [...dirs.keys()]]);
  const files = rows.filter((f) => fa.role(f.folder_id) !== 'none' && (dirs.has(f.folder_id) || fis.has(f.id)))
    .map((f) => ({ ...f, path: zipUnique(used, (dirs.has(f.folder_id) ? dirs.get(f.folder_id) + '/' : '') + f.name) }));
  if (!files.length && !dirs.size) throw notFound('fájl');
  const entries = [...[...dirs.entries()].map(([fid, p]) => ({ path: p + '/', dir: true, t: fa.by.get(fid).created_at })), ...files.map((f) => ({ path: f.path, id: f.id, t: f.created_at }))];
  if (entries.length > 65000) throw bad('Egyszerre legfeljebb 65 000 elem tölthető le.');
  const one = fos.length === 1 && !fis.size ? fa.by.get(fos[0]).name : fos.length + fis.size === 1 && files.length === 1 ? files[0].name.replace(/\.[^.]{1,8}$/, '') : `${(await db.one('SELECT name FROM events WHERE id=$1', [eid])).name} – fájlok`;
  const zname = cleanName(one) + '.zip';
  const enc = encodeURIComponent(zname).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  const ascii = zname.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '') || 'fajlok.zip';
  const res = ctx.res;
  res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${enc}`, 'Cache-Control': 'private, no-store' });
  // ha a böngésző megszakítja a letöltést, a 'drain' soha nem jön: a 'close' is továbbengedi
  const put = (b) => {
    if (res.destroyed || res.write(b)) return null;
    return new Promise((ok) => { const go = () => { res.off('drain', go); res.off('close', go); ok(); }; res.on('drain', go); res.on('close', go); });
  };
  const cd = [];
  let off = 0;
  try {
    for (const x of entries) {
      if (res.destroyed) return;
      const data = x.dir ? Buffer.alloc(0) : (await db.one('SELECT data FROM event_files WHERE id=$1', [x.id]))?.data;
      if (!data) continue; // közben törölték
      const name = Buffer.from(x.path, 'utf8'), crc = crc32(data), { time, date } = dosTime(x.t);
      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
      lh.writeUInt16LE(time, 10); lh.writeUInt16LE(date, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22);
      lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
      const ch = Buffer.alloc(46);
      ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
      ch.writeUInt16LE(time, 12); ch.writeUInt16LE(date, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24);
      ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(x.dir ? 0x10 : 0, 38); ch.writeUInt32LE(off, 42);
      cd.push(ch, name);
      await put(Buffer.concat([lh, name]));
      if (data.length) await put(data);
      if (res.destroyed) return;
      off += 30 + name.length + data.length;
    }
    const cdb = Buffer.concat(cd), end = Buffer.alloc(22), n = cd.length / 2;
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(n, 8); end.writeUInt16LE(n, 10); end.writeUInt32LE(cdb.length, 12); end.writeUInt32LE(off, 16);
    await put(Buffer.concat([cdb, end]));
    res.end();
  } catch (err) { res.destroy(err); }
});

// ---------------------------------------------------------------- szelfi-automata
// A fotós gép (laptop, tablet kamerával) bejelentkezés nélkül, egy titkos linkkel nyitja meg az oldalt (/foto/<kód>).
// Minden beállítás az adminban van; az automata néhány másodpercenként jelentkezik (ping), és megkapja őket.
// A kész képek a fájltár „Szelfik” mappájába kerülnek; a vendég a képernyőn lévő QR-kóddal töltheti le a sajátját.
const BOOTH_PHOTO_MAX = 10 * 1024 * 1024;
const BOOTH_ASSET_MAX = 12 * 1024 * 1024;
const BOOTH_ASSETS_MAX = 80 * 1024 * 1024;
const BOOTH_FOLDER = 'Szelfik';
const BOOTH_BY = 'Szelfi-automata';
const BOOTH_LAYOUTS = { single: 1, grid4: 4, strip: 3 };
// saját képtípusok (booth_cfg.custom): [{id, name, paper, shots}]; a lapforma és a fotószám utólag nem változik, mert a terv ehhez igazodik
const BOOTH_PAPERS = ['fekvo', 'allo', 'csik'];
const BOOTH_CUSTOM_MAX = 8;
const BOOTH_SHOTS_MAX = 8;
/** Az esemény összes képtípusa: {azonosító: hány fotó}. */
const boothLayouts = (e) => ({ ...BOOTH_LAYOUTS, ...Object.fromEntries(((e.booth_cfg || {}).custom || []).map((c) => [c.id, c.shots])) });
const BOOTH_SOUND = ['ki', 'halk', 'kozepes', 'hangos'];
const BOOTH_RES = ['1280x720', '1920x1080', '3840x2160'];
const BOOTH_DEF = {
  // types: amiből a vendég választhat (egynél nincs választás); layout: az alapértelmezett típus
  types: ['single', 'grid4', 'strip'], layout: 'grid4', res: '1920x1080', countdown: 3, title: 'Készíts egy szelfit!', subtitle: 'Érintsd meg a képernyőt vagy nyomd meg a gombot',
  mirrorPreview: true, mirrorPhoto: false, showCancel: true, autoSave: true, saveSingles: false, showQr: true,
  printEnabled: true, mailEnabled: true, screenAsk: true, idleTimeout: 30, sound: 'kozepes', hideCursor: false, fullscreen: true,
};
function boothCfg(e) {
  const c = structuredClone({ ...BOOTH_DEF, custom: [], ...(e.booth_cfg || {}) }); // másolat: a hívó módosíthatja
  if (!c.types.includes(c.layout)) c.layout = c.types[0]; // az alapértelmezett típust kikapcsolták
  return c;
}
function boothCfgInput(b, layouts) {
  const o = {};
  for (const k of Object.keys(BOOTH_DEF)) {
    if (b[k] === undefined) continue;
    if (typeof BOOTH_DEF[k] === 'boolean') o[k] = !!b[k];
    else if (k === 'types') {
      o[k] = Object.keys(layouts).filter((l) => Array.isArray(b[k]) && b[k].includes(l));
      if (!o[k].length) throw bad('Legalább egy képtípus maradjon bekapcsolva.');
    } else if (k === 'layout') { if (!Object.hasOwn(layouts, b[k])) throw bad('Ismeretlen elrendezés.'); o[k] = b[k]; }
    else if (k === 'res') { if (!BOOTH_RES.includes(b[k])) throw bad('Ismeretlen felbontás.'); o[k] = b[k]; }
    else if (k === 'sound') { if (!BOOTH_SOUND.includes(b[k])) throw bad('Ismeretlen hangerő.'); o[k] = b[k]; }
    else if (k === 'countdown') o[k] = int(b[k], 'visszaszámlálás (1–10 másodperc)', { min: 1, max: 10 });
    else if (k === 'idleTimeout') o[k] = int(b[k], 'visszatérés ideje (5–600 másodperc)', { min: 5, max: 600 });
    else o[k] = str(b[k], k === 'title' ? 'cím' : 'alcím', { max: 200 });
  }
  return o;
}
/** Képterv ellenőrzése: csak az ismert mezők maradnak meg, ésszerű határok között. */
const ASSET_ID = /^[A-Za-z0-9_-]{6,40}$/;
function boothDesignInput(shots, d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.elements)) throw bad('Hibás képterv.');
  if (d.elements.length > 150) throw bad('Túl sok elem van a képterven (legfeljebb 150).');
  const num = (v, min, max, def) => { const n = Number(v); return v == null || !Number.isFinite(n) ? def : Math.min(max, Math.max(min, n)); };
  const col = (v, def) => (/^#[0-9a-f]{6}$/i.test(String(v)) ? String(v).toLowerCase() : def);
  const asset = (v) => (ASSET_ID.test(String(v || '')) ? String(v) : null);
  const els = [];
  for (const [i, x] of d.elements.entries()) {
    if (!x || typeof x !== 'object') throw bad('Hibás képterv.');
    const el = { id: /^[A-Za-z0-9_-]{1,40}$/.test(String(x.id)) ? String(x.id) : 'e' + i, type: x.type, cx: num(x.cx, -5000, 5000, 0), cy: num(x.cy, -5000, 5000, 0), rot: num(x.rot, -360, 360, 0) };
    if (x.type !== 'photo') el.opacity = num(x.opacity, 0, 100, 100);
    if (x.type !== 'text') { el.w = num(x.w, 1, 8000, 100); el.h = num(x.h, 1, 8000, 100); }
    if (x.type === 'photo') Object.assign(el, { slot: num(x.slot, 0, shots - 1, 0) | 0, radius: num(x.radius, 0, 50, 0), border: num(x.border, 0, 200, 0), borderColor: col(x.borderColor, '#ffffff') });
    else if (x.type === 'text') Object.assign(el, {
      text: String(x.text ?? '').slice(0, 1000), font: String(x.font || '').slice(0, 120), size: num(x.size, 4, 1000, 60), color: col(x.color, '#222222'), bold: !!x.bold, italic: !!x.italic,
      align: ['left', 'center', 'right'].includes(x.align) ? x.align : 'center', stroke: col(x.stroke, '#ffffff'), strokeW: num(x.strokeW, 0, 100, 0), shadow: !!x.shadow,
    });
    else if (x.type === 'emoji') el.char = String(x.char || '').slice(0, 16);
    else if (x.type === 'image') { el.asset = asset(x.asset); if (!el.asset) continue; } else throw bad('Ismeretlen elem a képterven.');
    els.push(el);
  }
  return { bg: col(d.bg, '#ffffff'), bgAsset: asset(d.bgAsset), elements: els };
}
const boothAssetIds = (ds) => [...new Set(Object.values(ds || {}).flatMap((d) => [d.bgAsset, ...d.elements.map((x) => x.asset)]).filter(Boolean))];
/** A képtípus a fájl eleje alapján (a küldött típusban nem bízunk). */
function imageType(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
/** A vendégeknek mutatott címek alapja, ha a szerveren be van állítva (különben az automata böngészőjének címe). */
const fixedBase = () => (process.env.APP_URL || process.env.DOMAIN ? appUrl({ headers: {} }) : null);

async function boothBundle(e) {
  const [devs, n] = await Promise.all([
    db.q('SELECT * FROM booth_devices WHERE event_id=$1 ORDER BY id', [e.id]),
    db.one('SELECT COUNT(*)::int AS c, COALESCE(SUM(size),0)::bigint AS s FROM event_files WHERE event_id=$1 AND booth_op IS NOT NULL', [e.id]),
  ]);
  return {
    token: e.booth_token, cfg: boothCfg(e), designs: e.booth_designs || null, base: fixedBase(), count: Number(n.c), size: Number(n.s), max: EVENT_FILES_MAX,
    devs: devs.map((d) => ({ id: d.id, cams: d.cams || [], cam: d.cam, now: d.cam_now, pending: Number(d.pending), note: d.note, seen: ms(d.seen_at), live: Date.now() - ms(d.seen_at) < 30_000 })),
  };
}

// --- admin
R('POST', '/api/events/:eid/booth/token', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'szelfi');
  const had = await db.one('SELECT booth_token, anonymized FROM events WHERE id=$1', [eid]);
  if (had.anonymized) throw bad('Az esemény adatai már anonimizálva vannak, új automatalink nem hozható létre.');
  const token = randomCode(10);
  await db.run('UPDATE events SET booth_token=$2, booth_owner_id=$3 WHERE id=$1', [eid, token, ctx.user.id]);
  await db.run('DELETE FROM booth_devices WHERE event_id=$1', [eid]);
  await log(db, eid, ctx.user.name, had.booth_token ? 'Szelfi-automata link újragenerálva (a régi link megszűnt)' : 'Szelfi-automata link létrehozva');
  return { token };
});
R('DELETE', '/api/events/:eid/booth/token', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'szelfi');
  await db.run('UPDATE events SET booth_token=NULL WHERE id=$1', [eid]);
  await db.run('DELETE FROM booth_devices WHERE event_id=$1', [eid]);
  await log(db, eid, ctx.user.name, 'Szelfi-automata link megszüntetve');
  return { ok: true };
});
R('PATCH', '/api/events/:eid/booth', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'szelfi');
  const e = await db.one('SELECT booth_cfg, booth_designs FROM events WHERE id=$1', [eid]), layouts = boothLayouts(e);
  const o = boothCfgInput(ctx.body, layouts);
  let designs = null;
  if (ctx.body.designs !== undefined) {
    designs = {};
    for (const [l, shots] of Object.entries(layouts)) {
      const d = (ctx.body.designs || {})[l], old = (e.booth_designs || {})[l];
      // a szerkesztés közben más által felvett saját típus terve megmarad
      if (d === undefined && !BOOTH_LAYOUTS[l]) { if (old) designs[l] = old; continue; }
      designs[l] = boothDesignInput(shots, d);
    }
  }
  if (!designs && !Object.keys(o).length) return { ok: true };
  await db.run('UPDATE events SET booth_cfg = booth_cfg || $2::jsonb, booth_designs = COALESCE($3::jsonb, booth_designs) WHERE id=$1', [eid, JSON.stringify(o), designs ? JSON.stringify(designs) : null]);
  // a már nem használt hátterek, logók törlése; egy napig megmaradnak, mert egy másik nyitott tervező még hivatkozhat rájuk
  if (designs) await db.run(`DELETE FROM booth_assets WHERE event_id=$1 AND created_at < now() - interval '1 day' AND NOT (id = ANY($2::text[]))`, [eid, boothAssetIds(designs)]);
  await log(db, eid, ctx.user.name, designs ? 'Szelfi-automata: képterv módosítva' : 'Szelfi-automata: beállítás módosítva');
  return { ok: true };
});
/** Saját képtípus felvétele, átnevezése, törlése. fn a beállításokat módosítja, az esemény sorának zárolása mellett. */
async function boothTypes(ctx, fn) {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'szelfi');
  return db.tx(async (t) => {
    const e = await t.one('SELECT id, booth_cfg, booth_designs FROM events WHERE id=$1 FOR UPDATE', [eid]);
    const c = boothCfg(e), designs = e.booth_designs;
    const r = fn(c, designs);
    await t.run('UPDATE events SET booth_cfg = booth_cfg || $2::jsonb, booth_designs=$3::jsonb WHERE id=$1', [eid, JSON.stringify({ custom: c.custom, types: c.types }), designs ? JSON.stringify(designs) : null]);
    await log(t, eid, ctx.user.name, r.log);
    return r.out;
  });
}
const typeName = (b) => str(b.name, 'a képtípus neve', { min: 1, max: 40 });
const typeAt = (c, tid) => { const i = c.custom.findIndex((x) => x.id === tid); if (i < 0) throw notFound('képtípus'); return i; };
R('POST', '/api/events/:eid/booth/types', 'user', (ctx) => boothTypes(ctx, (c) => {
  const b = ctx.body;
  if (c.custom.length >= BOOTH_CUSTOM_MAX) throw bad(`Legfeljebb ${BOOTH_CUSTOM_MAX} saját képtípus lehet.`);
  if (!BOOTH_PAPERS.includes(b.paper)) throw bad('Ismeretlen lapforma.');
  const x = { id: 's' + crypto.randomBytes(5).toString('hex'), name: typeName(b), paper: b.paper, shots: int(b.shots, `fotók száma (1–${BOOTH_SHOTS_MAX})`, { min: 1, max: BOOTH_SHOTS_MAX }) };
  c.custom.push(x); c.types.push(x.id);
  return { out: x, log: `Szelfi-automata: saját képtípus felvéve: ${x.name}` };
}));
R('PATCH', '/api/events/:eid/booth/types/:tid', 'user', (ctx) => boothTypes(ctx, (c) => {
  const x = c.custom[typeAt(c, ctx.params.tid)], old = x.name;
  x.name = typeName(ctx.body);
  return { out: x, log: `Szelfi-automata: képtípus átnevezve: ${old} → ${x.name}` };
}));
R('DELETE', '/api/events/:eid/booth/types/:tid', 'user', (ctx) => boothTypes(ctx, (c, designs) => {
  const i = typeAt(c, ctx.params.tid), [x] = c.custom.splice(i, 1);
  c.types = c.types.filter((l) => l !== x.id);
  if (!c.types.length) throw bad('Ez az egyetlen bekapcsolt képtípus. Előbb kapcsolj be egy másikat.');
  if (designs) delete designs[x.id];
  return { out: { ok: true }, log: `Szelfi-automata: saját képtípus törölve: ${x.name}` };
}));
/** Egy automata (gép) kamerájának kiválasztása, illetve próbanyomtatás kérése. */
R('PATCH', '/api/events/:eid/booth/devices/:dev', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'szelfi');
  const b = ctx.body, dev = String(ctx.params.dev).slice(0, 40);
  let n = 0;
  if (b.cam !== undefined) n = await db.run('UPDATE booth_devices SET cam=$3 WHERE event_id=$1 AND id=$2', [eid, dev, b.cam ? str(b.cam, 'kamera', { max: 200 }) : null]);
  if (b.print) n = await db.run('UPDATE booth_devices SET print_at=now() WHERE event_id=$1 AND id=$2', [eid, dev]);
  if (!n) throw notFound('automata');
  return { ok: true };
});
R('POST', '/api/events/:eid/booth/assets', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'szelfi');
  const mime = ctx.raw && imageType(ctx.raw);
  if (!mime) throw bad('Csak PNG, JPG vagy WebP kép tölthető fel.');
  const used = Number((await db.one('SELECT COALESCE(SUM(length(data)),0)::bigint AS s FROM booth_assets WHERE event_id=$1', [eid])).s);
  if (used + ctx.raw.length > BOOTH_ASSETS_MAX) throw bad('Túl sok kép van a tervekhez feltöltve (80 MB). Mentsd a tervet a felesleges képek nélkül, és próbáld újra holnap.');
  const aid = newToken();
  await db.run('INSERT INTO booth_assets (event_id, id, mime, data) VALUES ($1,$2,$3,$4)', [eid, aid, mime, ctx.raw]);
  return { id: aid };
}, { raw: BOOTH_ASSET_MAX });
async function sendAsset(ctx, eid) {
  const a = await db.one('SELECT mime, data FROM booth_assets WHERE event_id=$1 AND id=$2', [eid, String(ctx.params.aid).slice(0, 64)]);
  if (!a) throw notFound('kép');
  // a kép azonosítóhoz tartozó tartalom sosem változik
  ctx.res.writeHead(200, { 'Content-Type': a.mime, 'Content-Length': a.data.length, 'Cache-Control': 'private, max-age=86400', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  ctx.res.end(a.data);
}
R('GET', '/api/events/:eid/booth/assets/:aid', 'user', async (ctx) => {
  const eid = id(ctx.params.eid);
  await need(ctx.user, eid, 'szelfi');
  return sendAsset(ctx, eid);
});

// --- az automata (nyilvános, a titkos linkkel)
/** A kézzel beírt kód kis- és nagybetűvel, kötőjellel vagy anélkül is jó. */
async function boothOf(ctx) {
  ctx.limit('booth', 400, 60_000);
  const tok = String(ctx.params.token).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  const e = tok ? await db.one('SELECT * FROM events WHERE booth_token=$1', [tok]) : null;
  if (!e) throw new HttpError(404, 'Ez az automatalink megszűnt vagy hibás. Kérj újat a szervezőktől.');
  if (e.anonymized || (e.features_off || []).includes('szelfi')) throw new HttpError(404, 'A szelfi-automata ennél az eseménynél ki van kapcsolva.');
  return e;
}
/** A /foto oldalon beírt kód: ha az egy automata kódja, megmondja, hová kell továbblépni. Szigorú próbálkozási korláttal. */
R('POST', '/api/booth-code', 'public', async (ctx) => {
  ctx.limit('boothcode', 10, 60_000);
  const tok = String(ctx.body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  const e = tok ? await db.one('SELECT booth_token, anonymized, features_off FROM events WHERE booth_token=$1', [tok]) : null;
  if (!e || e.anonymized || (e.features_off || []).includes('szelfi')) throw new HttpError(404, 'Ez nem az automata kódja.');
  return { path: `/foto/${tok.slice(0, 5)}-${tok.slice(5)}` };
});
R('POST', '/api/booth/:token/ping', 'public', async (ctx) => {
  const e = await boothOf(ctx), b = ctx.body;
  const dev = devOf(b.dev);
  if (!dev) throw bad('Hiányzik az eszköz azonosítója.');
  const cams = (Array.isArray(b.cams) ? b.cams : []).slice(0, 20).map((c) => String(c).slice(0, 200)).filter(Boolean);
  const n = Number(b.pending), pending = Number.isInteger(n) && n > 0 ? Math.min(n, 100000) : 0;
  if (!(await db.one('SELECT 1 AS x FROM booth_devices WHERE event_id=$1 AND id=$2', [e.id, dev]))
    && Number((await db.one('SELECT COUNT(*)::int AS c FROM booth_devices WHERE event_id=$1', [e.id])).c) >= 50) throw new HttpError(429, 'Túl sok gép nyitotta meg ezt a linket.');
  const d = await db.one(`INSERT INTO booth_devices (event_id, id, cams, cam_now, pending, note) VALUES ($1,$2,$3::jsonb,$4,$5,$6)
    ON CONFLICT (event_id, id) DO UPDATE SET cams=EXCLUDED.cams, cam_now=EXCLUDED.cam_now, pending=EXCLUDED.pending, note=EXCLUDED.note, seen_at=now() RETURNING cam, print_at`,
  [e.id, dev, JSON.stringify(cams), String(b.cam || '').slice(0, 200), pending, String(b.note || '').slice(0, 300)]);
  const cfg = boothCfg(e);
  // mail, screen: a vendég az elkészült képnél e-mailben is elküldheti, illetve engedheti a kivetítőre
  return { ev: String(e.id), name: e.name, cfg, designs: e.booth_designs || null, cam: d.cam, print: ms(d.print_at),
    mail: cfg.mailEnabled && mail.smtpConfigured(), screen: !!e.screen_token && screenSelfiesOn(e) };
});
R('GET', '/api/booth/:token/assets/:aid', 'public', async (ctx) => sendAsset(ctx, (await boothOf(ctx)).id));
/** A „Szelfik” mappa; ha még nincs (vagy törölték), létrejön. A hívó az esemény sorát már zárolta. */
async function boothFolder(t, e) {
  if (e.booth_folder_id) return e.booth_folder_id;
  let f = await t.one('SELECT id FROM file_folders WHERE event_id=$1 AND parent_id IS NULL AND lower(name)=lower($2) ORDER BY id LIMIT 1', [e.id, BOOTH_FOLDER]);
  if (!f) {
    const u = e.booth_owner_id ? await t.one('SELECT id, name FROM users WHERE id=$1', [e.booth_owner_id]) : null;
    f = await t.one('INSERT INTO file_folders (event_id, parent_id, name, owner_id, owner_name) VALUES ($1,NULL,$2,$3,$4) RETURNING id', [e.id, BOOTH_FOLDER, u ? u.id : null, u ? u.name : BOOTH_BY]);
    await log(t, e.id, BOOTH_BY, `Mappa létrehozva: ${BOOTH_FOLDER}`);
  }
  await t.run('UPDATE events SET booth_folder_id=$2 WHERE id=$1', [e.id, f.id]);
  return f.id;
}
R('POST', '/api/booth/:token/photos', 'public', async (ctx) => {
  const buf = ctx.raw, op = String(ctx.query.get('op') || ''), share = ctx.query.get('share') === '1';
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(op)) throw bad('Hiányzik a kép azonosítója.');
  if (!buf || imageType(buf) !== 'image/jpeg') throw bad('Csak JPG kép küldhető.');
  const name = (cleanName(ctx.query.get('name')).replace(/\.jpe?g$/i, '').slice(0, 120) || 'szelfi') + '.jpg';
  const f = await db.tx(async (t) => {
    // az esemény sorának zárolásával két egyszerre érkező kép sem nyit két mappát, és nem lépi túl a keretet
    const e = await t.one('SELECT id, booth_folder_id, booth_owner_id FROM events WHERE id=$1 FOR UPDATE', [ctx.booth.id]);
    const old = await t.one('SELECT id, share_token FROM event_files WHERE event_id=$1 AND booth_op=$2', [e.id, op]);
    if (old) return old; // újraküldött kép: már megvan
    if (await t.one('SELECT 1 AS x FROM booth_deleted WHERE event_id=$1 AND op=$2', [e.id, mainOp(op)])) return null; // a vendég közben törölte
    const used = Number((await t.one('SELECT COALESCE(SUM(size),0)::bigint AS s FROM event_files WHERE event_id=$1', [e.id])).s);
    if (used + buf.length > EVENT_FILES_MAX) throw new HttpError(507, 'Betelt az esemény fájltára (500 MB).');
    return t.one(`INSERT INTO event_files (event_id, folder_id, name, mime, size, data, uploaded_by, booth_op, share_token) VALUES ($1,$2,$3,'image/jpeg',$4,$5,$6,$7,$8) RETURNING id, share_token`,
      [e.id, await boothFolder(t, e), name, buf.length, buf, BOOTH_BY, op, share ? newToken() : null]);
  });
  if (!f) return { deleted: true };
  // a képek egyenként nem kerülnek a naplóba: egy este több száz is készülhet
  if (!f.share_token) return { id: String(f.id) };
  const url = `${appUrl(ctx.req)}/szelfi/${f.share_token}`;
  return { id: String(f.id), url, qr: await QRCode.toDataURL(url, { margin: 2, width: 480, errorCorrectionLevel: 'M' }) };
}, { raw: BOOTH_PHOTO_MAX, pre: async (ctx) => { ctx.booth = await boothOf(ctx); } });

// --- amit a vendég az elkészült képével tehet: törlés, kivetítő, e-mail
// Mindegyik a kép automatán kapott azonosítójával (op) kéri, amit csak az a gép ismer, amelyiken a kép készült, és
// mindegyik megismételhető: az automata addig küldi, amíg választ nem kap (hálózat nélkül később).
const OP_RE = /^[A-Za-z0-9_-]{8,64}$/;
/** A külön mentett felvételek azonosítója a kész képéből származik: p<x> → s<x>-1, s<x>-2, … */
const mainOp = (op) => { const m = /^s(.+)-\d+$/.exec(op); return m ? 'p' + m[1] : op; };
function opOf(ctx) {
  const op = String(ctx.body.op || '');
  if (!OP_RE.test(op)) throw bad('Hiányzik a kép azonosítója.');
  return op;
}
const wasDeleted = async (eid, op) => !!(await db.one('SELECT 1 AS x FROM booth_deleted WHERE event_id=$1 AND op=$2', [eid, op]));
/** A kép még nem ért fel: az automata később újra kéri. */
const notYet = () => new HttpError(409, 'A kép még nem töltődött fel.');
R('POST', '/api/booth/:token/delete', 'public', async (ctx) => {
  const e = await boothOf(ctx), op = opOf(ctx);
  const singles = 's' + op.slice(1) + '-';
  await db.tx(async (t) => {
    await t.one('SELECT id FROM events WHERE id=$1 FOR UPDATE', [e.id]); // a feltöltéssel egy sorban
    await t.run('INSERT INTO booth_deleted (event_id, op) VALUES ($1,$2) ON CONFLICT DO NOTHING', [e.id, op]);
    await t.run('DELETE FROM event_files WHERE event_id=$1 AND (booth_op=$2 OR left(booth_op, $3)=$4)', [e.id, op, singles.length, singles]);
  });
  return { ok: true };
});
/** A kivetítőn mutathatók-e szelfik ennél az eseménynél. */
const screenSelfiesOn = (e) => !e.anonymized && boothCfg(e).screenAsk && !(e.features_off || []).some((f) => f === 'szelfi' || f === 'kivetito');
R('POST', '/api/booth/:token/screen', 'public', async (ctx) => {
  const e = await boothOf(ctx), op = opOf(ctx);
  const n = await db.run('UPDATE event_files SET screen_ok=$3 WHERE event_id=$1 AND booth_op=$2', [e.id, op, !!ctx.body.ok]);
  if (!n && !(await wasDeleted(e.id, op))) throw notYet();
  return { ok: true };
});
const BOOTH_MAIL_MAX = 5; // ennyi különböző címre mehet el egy kép
const maskEmail = (s) => { const [u, d] = String(s).split('@'); return `${u.slice(0, u.length > 3 ? 2 : 1)}•••@${d}`; };
/** A beléptető QR-kódjához tartozó cím: a vendégé, ennek híján a foglalóé (a társaknak többnyire nincs sajátjuk). */
async function passRecipient(eid, code) {
  const g = await db.one(`SELECT g.id, g.name, g.answers, g.registration_id FROM guests g JOIN registrations r ON r.id=g.registration_id
    WHERE g.event_id=$1 AND g.code=$2 AND NOT r.cancelled`, [eid, String(code).toUpperCase().replace(/\s+/g, '').slice(0, 40)]);
  if (!g) throw bad('Ez a belépő nem ehhez az eseményhez tartozik.');
  if (g.answers && isEmail(g.answers.email)) return { guestId: g.id, name: g.name, email: g.answers.email };
  const b = await db.one('SELECT id, name, answers FROM guests WHERE registration_id=$1 ORDER BY pos LIMIT 1', [g.registration_id]);
  if (b && b.answers && isEmail(b.answers.email)) return { guestId: b.id, name: b.name, email: b.answers.email };
  throw bad('Ehhez a belépőhöz nincs e-mail cím. Írd be kézzel!');
}
R('POST', '/api/booth/:token/mail', 'public', async (ctx) => {
  const e = await boothOf(ctx), op = opOf(ctx), b = ctx.body;
  ctx.limit('boothmail', 40, 10 * 60_000); // egy automatának bőven elég, a levélkeretet pedig védi
  if (!boothCfg(e).mailEnabled || !mail.smtpConfigured()) throw bad('Az e-mail küldés ki van kapcsolva.');
  let to;
  if (b.code !== undefined) to = await passRecipient(e.id, b.code);
  else {
    const email = String(b.email || '').trim();
    if (email.length > 200 || !isEmail(email)) throw bad('Hibás e-mail cím.');
    to = { guestId: null, name: '', email };
  }
  // vendégnél a neve jelenik meg, hogy lássa, a jó belépőt olvasta be; a teljes címet az automata képernyője sosem mutatja
  const out = { ok: true, to: maskEmail(to.email), name: to.name };
  const hash = crypto.createHash('sha256').update(to.email.toLowerCase()).digest('hex');
  const photo = await db.tx(async (t) => {
    const f = await t.one(`SELECT id, name, size, booth_mailed, created_at < now() - interval '1 day' AS old FROM event_files WHERE event_id=$1 AND booth_op=$2 FOR UPDATE`, [e.id, op]);
    if (!f) return null;
    if (f.booth_mailed.includes(hash)) return { sent: true };
    if (f.old) throw bad('Ezt a képet innen már nem lehet elküldeni. Kérd a szervezőktől.');
    if (f.booth_mailed.length >= BOOTH_MAIL_MAX) throw bad('Ezt a képet már túl sok címre elküldtük.');
    const r = await t.one('UPDATE event_files SET booth_mailed=booth_mailed || $2::text, share_token=COALESCE(share_token, $3) WHERE id=$1 RETURNING share_token', [f.id, hash, newToken()]);
    return { id: f.id, name: f.name, size: Number(f.size), url: `${appUrl(ctx.req)}/szelfi/${r.share_token}` };
  });
  if (!photo) { if (await wasDeleted(e.id, op)) throw bad('Ezt a képet törölték.'); throw notYet(); }
  if (!photo.sent) {
    const full = await db.one('SELECT *, (event_date + gdpr_days)::date AS until FROM events WHERE id=$1', [e.id]);
    await mail.sendSelfies({ event: full, guestId: to.guestId, name: to.name, email: to.email, note: '', photos: [photo], until: full.until, sentBy: BOOTH_BY });
  }
  return out;
});

// --- az automata zárolt felülete: a személyzet (az automata kódjával) újra megmutathatja a korábbi képek QR-kódját.
// A külön mentett egyes felvételek nem kellenek ide, csak a kész képek (a régieket a nevükről ismerjük fel).
const BOOTH_GALLERY = `event_id=$1 AND booth_op IS NOT NULL AND booth_op NOT LIKE 's%' AND NOT (share_token IS NULL AND name ~ '_[0-9]+\\.jpg$')`;
R('POST', '/api/booth/:token/gallery', 'public', async (ctx) => {
  const e = await boothOf(ctx), before = Number(ctx.body.before) || null, n = 12;
  const rows = await db.q(`SELECT id, created_at FROM event_files WHERE ${BOOTH_GALLERY} ${before ? 'AND id < $2' : ''} ORDER BY id DESC LIMIT ${n + 1}`, before ? [e.id, before] : [e.id]);
  return { photos: rows.slice(0, n).map((r) => ({ id: String(r.id), t: ms(r.created_at) })), more: rows.length > n };
});
async function boothPhoto(ctx, cols) {
  const e = await boothOf(ctx), fid = Number(ctx.params.fid);
  const f = Number.isSafeInteger(fid) && fid > 0 ? await db.one(`SELECT ${cols} FROM event_files WHERE ${BOOTH_GALLERY} AND id=$2`, [e.id, fid]) : null;
  if (!f) throw new HttpError(404, 'Ez a kép már nincs meg.');
  return f;
}
R('GET', '/api/booth/:token/photos/:fid', 'public', async (ctx) => {
  const f = await boothPhoto(ctx, 'data');
  ctx.res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': f.data.length, 'Cache-Control': 'private, max-age=3600', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  ctx.res.end(f.data);
});
R('POST', '/api/booth/:token/photos/:fid/share', 'public', async (ctx) => {
  const f = await boothPhoto(ctx, 'id');
  // ha a képhez még nem volt link (pl. a QR-kód ki volt kapcsolva), most kap
  const r = await db.one('UPDATE event_files SET share_token=COALESCE(share_token, $2) WHERE id=$1 RETURNING share_token', [f.id, newToken()]);
  const url = `${appUrl(ctx.req)}/szelfi/${r.share_token}`;
  return { url, qr: await QRCode.toDataURL(url, { margin: 2, width: 480, errorCorrectionLevel: 'M' }) };
});

// --- a fájltárból: a kész szelfi QR-kódjának újbóli megmutatása és elküldése e-mailben
// Csak az automata képeire: ezek a vendégeknek készültek. Más fájlhoz (szerződés, forgatókönyv) nem adunk nyilvános linket.
async function selfieShare(ctx, fileId) {
  const { eid, f } = await fileFor(ctx.user, fileId, 'view');
  await need(ctx.user, eid, ['szelfi', 'email']);
  const e = await db.one('SELECT *, (event_date + gdpr_days)::date AS until FROM events WHERE id=$1', [eid]);
  if (e.anonymized) throw bad('Az esemény adatai már anonimizálva vannak, a szelfik nem oszthatók meg.');
  // akinek már adtunk linket, ugyanazt kapja; a külön mentett felvételek most kapnak először
  const r = await db.one('UPDATE event_files SET share_token=COALESCE(share_token, $2) WHERE id=$1 AND booth_op IS NOT NULL RETURNING share_token', [f.id, newToken()]);
  if (!r) throw bad('Csak a szelfi-automata képei oszthatók meg így.');
  return { e, photo: { id: f.id, name: f.name, size: Number(f.size), url: `${appUrl(ctx.req)}/szelfi/${r.share_token}` } };
}
R('POST', '/api/files/:fid/share', 'user', async (ctx) => {
  const { e, photo } = await selfieShare(ctx, id(ctx.params.fid));
  return { url: photo.url, until: isoDate(e.until), qr: await QRCode.toDataURL(photo.url, { margin: 2, width: 720, errorCorrectionLevel: 'M' }) };
});
const SELFIE_MAIL_MAX = 10;
R('POST', '/api/events/:eid/selfies/mail', 'user', async (ctx) => {
  const eid = id(ctx.params.eid), b = ctx.body;
  await need(ctx.user, eid, ['szelfi', 'email']);
  const email = str(b.email, 'e-mail cím', { min: 3, max: 200 });
  if (!isEmail(email)) throw bad('Hibás e-mail cím.');
  const name = str(b.name ?? '', 'név', { max: 120 }), note = str(b.note ?? '', 'üzenet', { max: 1000 });
  const ids = [...new Set((Array.isArray(b.files) ? b.files : []).map((x) => id(x, 'fájl')))];
  if (!ids.length) throw bad('Válassz ki legalább egy képet.');
  if (ids.length > SELFIE_MAIL_MAX) throw bad(`Egy levélben legfeljebb ${SELFIE_MAIL_MAX} kép mehet.`);
  if (!mail.smtpConfigured()) throw bad('Az e-mail küldés nincs beállítva a szerveren (SMTP).');
  for (const x of ids) if (Number(await eventOf('event_files', x)) !== eid) throw notFound('fájl');
  ctx.limit('selfiemail', 100, 10 * 60_000);
  const photos = []; let e = null;
  for (const x of ids) { const s = await selfieShare(ctx, x); e = s.e; photos.push(s.photo); }
  await mail.sendSelfies({ event: e, name, email, note, photos, until: e.until, sentBy: ctx.user.name });
  // a címzett csak az Elküldött levelek közé kerül, a naplóba nem (azt az anonimizálás nem törli)
  await log(db, eid, ctx.user.name, `${photos.length} szelfi elküldve e-mailben`);
  return { ok: true };
});

// --- a vendég képe (a QR-kód ide vezet)
async function selfieOf(ctx, cols) {
  ctx.limit('selfie', 1200, 60_000); // a helyszíni wifin sok vendég egy címről jön
  const s = await db.one(`SELECT ${cols} FROM event_files f JOIN events e ON e.id=f.event_id WHERE f.share_token=$1`, [String(ctx.params.share).slice(0, 64)]);
  if (!s) throw new HttpError(404, 'Ez a kép már nem érhető el.');
  return s;
}
R('GET', '/api/selfie/:share', 'public', async (ctx) => {
  const s = await selfieOf(ctx, 'e.name, e.event_date, (e.event_date + e.gdpr_days)::date AS until, f.name AS file');
  return { event: s.name, date: isoDate(s.event_date), until: isoDate(s.until), file: s.file };
});
R('GET', '/api/selfie/:share/kep', 'public', async (ctx) => {
  const s = await selfieOf(ctx, 'f.data');
  ctx.res.writeHead(200, {
    'Content-Type': 'image/jpeg', 'Content-Length': s.data.length, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex',
    'Content-Disposition': `${ctx.query.get('dl') === '1' ? 'attachment' : 'inline'}; filename="szelfi.jpg"`, 'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  ctx.res.end(s.data);
});

// ---------------------------------------------------------------- ruhatár
// A fogasszám a vendég belépőjéhez kötődik: leadáskor beolvassák a QR-kódot és beírják a fogas számát,
// kiadáskor újra beolvassák, és a rendszer megmondja, melyik fogason van. Kiadás után a szám újra kiadható.
async function cloakGuest(ctx) {
  const gid = id(ctx.params.gid);
  const eid = await eventOf('guests', gid);
  await need(ctx.user, eid, 'ruhatar');
  const g = await db.one('SELECT g.*, r.cancelled FROM guests g JOIN registrations r ON r.id=g.registration_id WHERE g.id=$1', [gid]);
  return { gid, eid, g };
}
R('POST', '/api/guests/:gid/cloak', 'user', async (ctx) => {
  const { gid, eid, g } = await cloakGuest(ctx);
  if (g.cancelled) throw bad(`${g.name}: lemondott jelentkezés.`);
  const no = str(ctx.body.no, 'fogasszám', { min: 1, max: 12 }).toUpperCase();
  if (g.cloak_no && !g.cloak_out_at) throw bad(`${g.name} már leadott egy kabátot, a száma: ${g.cloak_no}.`);
  const taken = await db.one(`SELECT name FROM guests WHERE event_id=$1 AND lower(cloak_no)=lower($2) AND cloak_out_at IS NULL AND cloak_no IS NOT NULL`, [eid, no]);
  if (taken) throw new HttpError(409, `A(z) ${no}. fogas már foglalt (${taken.name}).`);
  await db.run('UPDATE guests SET cloak_no=$2, cloak_in_at=now(), cloak_out_at=NULL WHERE id=$1', [gid, no]);
  await log(db, eid, ctx.user.name, `Ruhatár: ${g.name} leadta, fogas: ${no}`);
  return { no };
});
R('POST', '/api/guests/:gid/cloak-out', 'user', async (ctx) => {
  const { gid, eid, g } = await cloakGuest(ctx);
  if (!g.cloak_no || g.cloak_out_at) throw bad(`${g.name} nem adott le kabátot.`);
  await db.run('UPDATE guests SET cloak_out_at=now() WHERE id=$1', [gid]);
  await log(db, eid, ctx.user.name, `Ruhatár: ${g.name} elvitte, fogas: ${g.cloak_no}`);
  return { no: g.cloak_no };
});
/** Elírás javítása: az utolsó ruhatári lépés visszavonása (leadás törlése, vagy kiadás visszavétele). */
R('POST', '/api/guests/:gid/cloak-undo', 'user', async (ctx) => {
  const { gid, eid, g } = await cloakGuest(ctx);
  if (!g.cloak_no) throw bad('Nincs mit visszavonni.');
  if (g.cloak_out_at) {
    const taken = await db.one(`SELECT name FROM guests WHERE event_id=$1 AND lower(cloak_no)=lower($2) AND cloak_out_at IS NULL AND id<>$3`, [eid, g.cloak_no, gid]);
    if (taken) throw new HttpError(409, `A(z) ${g.cloak_no}. fogast azóta ${taken.name} kapta meg.`);
    await db.run('UPDATE guests SET cloak_out_at=NULL WHERE id=$1', [gid]);
    await log(db, eid, ctx.user.name, `Ruhatár: kiadás visszavonva, ${g.name}, fogas: ${g.cloak_no}`);
  } else {
    await db.run('UPDATE guests SET cloak_no=NULL, cloak_in_at=NULL WHERE id=$1', [gid]);
    await log(db, eid, ctx.user.name, `Ruhatár: leadás visszavonva, ${g.name}, fogas: ${g.cloak_no}`);
  }
  return { ok: true };
});

// ---------------------------------------------------------------- várólista
/** Jegytípusonkénti darabszám a vendéglistából: { jegytípus id: db }. */
const ticketCounts = (gs) => { const o = {}; for (const g of gs) o[g.tt] = (o[g.tt] || 0) + 1; return o; };
R('POST', '/api/public/:slug/waitlist', 'public', async (ctx) => {
  ctx.limit('public', 20, 10 * 60_000);
  const e = await publicEvent(ctx.params.slug);
  if (e.anonymized || !e.is_open) throw bad('A jelentkezés erre az eseményre le van zárva.');
  if (!e.waitlist_on) throw bad('Ennél az eseménynél nincs várólista.');
  if (ctx.body.consent !== true) throw bad('Az adatkezelési hozzájárulás nélkül nem tudunk jelentkezést fogadni.');
  const res = await db.tx(async (t) => {
    await t.q('SELECT pg_advisory_xact_lock($1)', [e.id]);
    // ugyanaz az ellenőrzés, mint a jelentkezésnél: név, jegytípus, kötelező kérdések
    const gs = await parseGuests(t, e.id, ctx.body.guests);
    // ha mégis van elég hely, ne a várólistára kerüljön, hanem jelentkezzen rendesen
    let fits = gs.length <= e.capacity - (await activeCount(t, e.id));
    if (fits) { try { await checkQuota(t, e.id, countByType(gs)); } catch (_) { fits = false; } }
    if (fits) throw bad('Közben felszabadult hely: jelentkezz közvetlenül, a Jelentkezem gombbal.');
    const w = await t.one(`INSERT INTO waitlist (event_id, name, email, answers, tickets, people, consent) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,true) RETURNING id`,
      [e.id, gs[0].name, gs[0].a.email || '', JSON.stringify(gs[0].a), JSON.stringify(ticketCounts(gs)), gs.length]);
    const pos = Number((await t.one(`SELECT COUNT(*)::int AS c FROM waitlist WHERE event_id=$1 AND status='var' AND id <= $2`, [e.id, w.id])).c);
    await log(t, e.id, 'Jelentkezési oldal', `Várólistára jelentkezett: ${gs[0].name} (${gs.length} fő)`);
    return { name: gs[0].name, email: gs[0].a.email || '', people: gs.length, pos };
  });
  if (res.email) await mail.sendWaitlist({ event: e, name: res.name, email: res.email, people: res.people, pos: res.pos });
  return { ok: true, email: res.email, pos: res.pos };
});
/** Felvétel a várólistáról: rendes jelentkezés lesz belőle (a hely és a jegykeret ellenőrzésével), a vendég megkapja a visszaigazolást. */
R('POST', '/api/waitlist/:wid/promote', 'user', async (ctx) => {
  const wid = id(ctx.params.wid);
  const eid = await eventOf('waitlist', wid);
  await need(ctx.user, eid, 'jel');
  // előbb lefoglaljuk a sort, hogy dupla kattintásra se legyen belőle két jelentkezés
  const w = await db.one(`UPDATE waitlist SET status='felveve', done_at=now(), done_by=$2 WHERE id=$1 AND status='var' RETURNING *`, [wid, ctx.user.name]);
  if (!w) throw bad('Ez a vendég már nincs a várólistán.');
  const tts = await db.q('SELECT id FROM ticket_types WHERE event_id=$1 ORDER BY sort, id', [eid]);
  const guests = [];
  for (const tt of tts) for (let k = 0; k < (Number((w.tickets || {})[tt.id]) || 0); k++)
    guests.push({ name: guests.length ? '' : w.name, ticketTypeId: tt.id, answers: guests.length ? {} : w.answers });
  try {
    if (guests.length !== w.people) throw bad('A várólistás jelentkezés egyik jegytípusát azóta törölték. Rögzítsd kézzel.');
    const r = await createRegistration(eid, { guests, consent: w.consent }, ctx.user.name, 'staff');
    await db.run('UPDATE waitlist SET reg_id=$2 WHERE id=$1', [wid, r.regId]);
    await log(db, eid, ctx.user.name, `Várólistáról felvéve: ${w.name} (${w.people} fő)`);
    return { id: String(r.regId), email: r.email };
  } catch (err) {
    await db.run(`UPDATE waitlist SET status='var', done_at=NULL, done_by=NULL WHERE id=$1`, [wid]);
    throw err;
  }
});
R('DELETE', '/api/waitlist/:wid', 'user', async (ctx) => {
  const wid = id(ctx.params.wid);
  const eid = await eventOf('waitlist', wid);
  await need(ctx.user, eid, 'jel');
  const w = await db.one('DELETE FROM waitlist WHERE id=$1 RETURNING name, people', [wid]);
  await log(db, eid, ctx.user.name, `Levéve a várólistáról: ${w.name} (${w.people} fő)`);
  return { ok: true };
});

// ---------------------------------------------------------------- indulás
async function ensureAdmin() {
  const n = await db.one('SELECT COUNT(*)::int AS c FROM users');
  if (Number(n.c) > 0) return;
  const email = process.env.ADMIN_EMAIL, pw = process.env.ADMIN_PASSWORD;
  if (!email || !pw || pw.length < 8) {
    console.warn('Nincs még felhasználó. Állítsd be az ADMIN_EMAIL és ADMIN_PASSWORD (legalább 8 karakter) változót, és indítsd újra.');
    return;
  }
  await db.run(`INSERT INTO users (name, email, role, pass_hash) VALUES ($1,$2,'admin',$3)`, [process.env.ADMIN_NAME || 'Adminisztrátor', email, await hashPassword(pw)]);
  console.log(`Első adminisztrátor létrehozva: ${email}`);
}
function startJobs() {
  const run = () => Promise.all([autoAnonymize(), db.run('DELETE FROM sessions WHERE expires_at < now()'), db.run(`DELETE FROM screen_pairs WHERE seen_at < now() - interval '2 days'`), db.run(`DELETE FROM booth_devices WHERE seen_at < now() - interval '30 days'`)]).catch((e) => console.error('Háttérfeladat hiba:', e.message));
  run();
  return setInterval(run, 60 * 60 * 1000);
}

module.exports = { routes, ensureAdmin, startJobs };
