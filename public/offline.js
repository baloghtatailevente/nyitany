'use strict';
/* Offline beléptetés.
   A bál napján a bejáratnál gyakran gyenge a hálózat, ezért a vendéglistát helyben tartjuk,
   és a beléptetéseket sorba tesszük, amíg vissza nem jön a kapcsolat.
   Csak az kerül a telefonra, ami a bejáratnál kell: név, kód, jegytípus, asztal, hátralék.
   E-mail cím és űrlapválaszok nem. */
(function () {
  const K = {
    user: 'ny-off-user',
    ev: (id) => 'ny-off-ev-' + id,
    q: (id) => 'ny-off-q-' + id,
    last: 'ny-off-last',
  };
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } };
  const del = (k) => { try { localStorage.removeItem(k); } catch (_) {} };
  const norm = (c) => String(c || '').toUpperCase().replace(/\s+/g, '');
  const opId = () => 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const evKeys = () => { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf('ny-off-ev-') === 0) out.push(k); } } catch (_) {} return out; };

  let cur = null; // az éppen nyitott esemény azonosítója

  const api = {
    /** Melyik esemény beléptetőjén állunk. */
    use(eventId) { cur = eventId ? String(eventId) : null; if (cur) put(K.last, cur); },
    lastEvent: () => get(K.last, null),
    newOp: opId,
    /** Bármelyik eseményen vár-e kiküldetlen beléptetés. */
    pendingAny() { return evKeys().some((k) => api.queue(k.slice('ny-off-ev-'.length)).length > 0); },
    dropQueue(id) { del(K.q(id || cur)); },

    saveUser(u) { if (u) put(K.user, { id: u.id, name: u.name, email: u.email, role: u.role }); },
    user: () => get(K.user, null),
    forgetUser() { del(K.user); },

    /** A teljes eseménycsomagból kimenti azt, ami a bejáratnál kell. */
    saveEvent(e) {
      if (!e) return;
      const tn = (id) => (e.tts.find((t) => t.id === id) || {}).name || '';
      const tbn = (id) => (e.tables.find((t) => t.id === id) || {}).name || '';
      const guests = [];
      for (const r of e.regs) {
        const total = r.guests.reduce((s, g) => s + ((e.tts.find((t) => t.id === g.t) || {}).price || 0), 0);
        const paid = r.payments.reduce((s, p) => s + p.amount, 0);
        const rem = r.cancelled ? 0 : Math.max(0, total - paid);
        for (const g of r.guests) guests.push({ id: g.id, code: g.code, n: g.n, tn: tn(g.t), tb: tbn(g.tb), sn: g.tb && !(e.off || []).includes('szek') ? g.sn || null : null, rem, c: !!r.cancelled, in: !!g.in, inT: g.inT || null });
      }
      put(K.ev(e.id), { id: e.id, name: e.name, date: e.date, time: e.time, venue: e.venue, lvl: e.lvl, at: Date.now(), guests });
    },
    event: (id) => get(K.ev(id || cur), null),
    savedAt(id) { const e = get(K.ev(id || cur), null); return e ? e.at : null; },

    queue: (id) => get(K.q(id || cur), []),
    pending(id) { return api.queue(id).length; },

    /** Helyi beléptetés: ugyanazt a választ adja vissza, mint a szerver, plusz offline:true. */
    localCheckin(code, op) {
      const e = api.event();
      const c = norm(code);
      if (!e) return { status: 'nodata', code: c };
      const g = e.guests.find((x) => norm(x.code) === c);
      if (!g) return { status: 'unknown', code: c, offline: true };
      const base = { name: g.n, code: g.code, ticket: g.tn, table: g.tb || null, seat: g.tb ? g.sn || null : null, offline: true };
      if (g.c) return { status: 'cancelled', ...base };
      if (g.in) return { status: 'already', ...base, at: g.inT };
      const at = Date.now();
      g.in = true; g.inT = at;
      put(K.ev(e.id), e);
      const q = api.queue(e.id);
      q.push({ op: op || opId(), code: g.code, at, name: g.n });
      put(K.q(e.id), q);
      return { status: 'ok', ...base, remaining: g.rem };
    },

    /** A sorban álló beléptetések a helyi listára vetítve (újratöltés után is látszanak). */
    applyTo(ev) {
      if (!ev || String(ev.id) !== String(cur)) return ev;
      const q = api.queue(ev.id);
      if (!q.length) return ev;
      const codes = new Set(q.map((o) => norm(o.code)));
      for (const r of ev.regs) for (const g of r.guests) {
        if (codes.has(norm(g.code)) && !g.in) { g.in = true; g.inT = (q.find((o) => norm(o.code) === norm(g.code)) || {}).at || Date.now(); g.offlinePending = true; }
      }
      return ev;
    },

    /** A sor kiküldése. send(path, body) a hívó API-függvénye. Csak a nyugtázott műveletek törlődnek. */
    async sync(send, id, dev) {
      const eid = id || cur;
      if (!eid) return { sent: 0 };
      const q = api.queue(eid);
      if (!q.length) return { sent: 0 };
      const batch = q.slice(0, 200);
      const r = await send(`/api/events/${eid}/checkin-batch`, { dev, ops: batch.map((o) => ({ op: o.op, code: o.code, at: o.at })) });
      const acked = new Set((r.results || []).map((x) => x.op));
      const rest = api.queue(eid).filter((o) => !acked.has(o.op));
      if (rest.length) put(K.q(eid), rest); else del(K.q(eid));
      const conflicts = (r.results || []).filter((x) => x.status === 'already' || x.status === 'unknown' || x.status === 'cancelled');
      return { sent: batch.length, left: rest.length, conflicts, results: r.results || [] };
    },

    /** Kijelentkezéskor: csak akkor törlünk, ha nincs elküldetlen beléptetés. */
    clearIfIdle() {
      if (api.pendingAny()) return false;
      for (const k of evKeys()) del(k);
      api.forgetUser();
      del(K.last);
      return true;
    },
  };

  window.NYOFF = api;
})();
