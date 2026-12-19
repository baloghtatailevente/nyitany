'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');
const { routes, ensureAdmin, startJobs } = require('./api');
const { HttpError } = require('./util');
const VERSION = require('./version');

const PORT = Number(process.env.PORT || 3000);
const COOKIE = 'nyitany_sid';
const SESSION_DAYS = 30;
const SECURE = process.env.COOKIE_SECURE === 'true';
const TRUST_PROXY = process.env.TRUST_PROXY === 'true';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// --- egyszerű, memóriában tartott korlátozás a belépésre és a nyilvános jelentkezésre
const hits = new Map();
function limiter(ip) {
  return (key, max, windowMs) => {
    const k = key + '|' + ip, now = Date.now();
    const arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) throw new HttpError(429, 'Túl sok próbálkozás. Várj egy kicsit, és próbáld újra.');
    arr.push(now);
    hits.set(k, arr);
  };
}
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.some((t) => now - t < 15 * 60_000)) hits.delete(k); }, 5 * 60_000).unref();

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setCookie(res, value, maxAge) {
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${SECURE ? '; Secure' : ''}`);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 512 * 1024) { reject(new HttpError(413, 'Túl nagy kérés.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : {});
      } catch (_) { reject(new HttpError(400, 'Hibás JSON.')); }
    });
    req.on('error', reject);
  });
}

/** Nyers kérés (fájlfeltöltés): a teljes törzs egy Bufferben, legfeljebb max bájt. */
function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > max) { reject(new HttpError(413, `A fájl túl nagy (legfeljebb ${Math.round(max / 1048576)} MB).`)); req.resume(); return; }
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { reject(new HttpError(413, `A fájl túl nagy (legfeljebb ${Math.round(max / 1048576)} MB).`)); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

// A HTML-oldalakban a {{BUILD}} és {{VERSION}} helyére az aktuális verzió kerül (gyorstár-törlés + verziócímke).
const htmlCache = new Map();
function renderHtml(full) {
  if (!htmlCache.has(full)) {
    htmlCache.set(full, fs.readFileSync(full, 'utf8').replaceAll('{{BUILD}}', VERSION.build).replaceAll('{{VERSION}}', VERSION.label));
  }
  return htmlCache.get(full);
}

function serveStatic(req, res, urlPath) {
  let file;
  if (urlPath === '/' || urlPath === '/index.html') file = 'index.html';
  else if (/^\/j\/[^/]+\/?$/.test(urlPath)) file = 'j.html';
  else if (/^\/kivetito\/[^/]+\/?$/.test(urlPath)) file = 'screen.html';
  else if (/^\/foto\/?$/.test(urlPath)) file = 'foto.html';
  else if (/^\/foto\/[^/]+\/?$/.test(urlPath)) file = 'booth.html';
  else if (/^\/szelfi\/[^/]+\/?$/.test(urlPath)) file = 'selfie.html';
  else if (/^\/sz\/[^/]+\/?$/.test(urlPath)) file = 'vote.html';
  else file = urlPath.replace(/^\/+/, '');
  let full = path.normalize(path.join(PUBLIC_DIR, file));
  if (!full.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(404); return res.end(); }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) {
      // ismeretlen útvonal: az alkalmazás főoldala (az kezeli a navigációt)
      if (path.extname(file)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nem található'); }
      full = path.join(PUBLIC_DIR, 'index.html');
    }
    const ext = path.extname(full);
    if (ext === '.html') {
      res.writeHead(200, { 'Content-Type': TYPES[ext], 'Cache-Control': 'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : renderHtml(full));
    }
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300' });
    fs.createReadStream(full).pipe(res);
  });
}

async function handle(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');

  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (p === '/healthz') return send(res, 200, { ok: true, version: VERSION.label, build: VERSION.build });
  if (!p.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return serveStatic(req, res, p);
  }

  const ip = (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '';
  try {
    let route = null, params = {};
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = r.re.exec(p);
      if (m) { route = r; params = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)])); break; }
    }
    if (!route) throw new HttpError(404, 'Ismeretlen végpont.');
    // CSRF-védelem: módosító kérésekhez egyedi fejléc kell, amit idegen oldal nem tud elküldeni
    if (req.method !== 'GET' && req.headers['x-nyitany'] !== '1') throw new HttpError(403, 'Hiányzó biztonsági fejléc.');
    // előbb a belépést nézzük, hogy nagy feltöltést csak bejelentkezett felhasználótól olvassunk be
    const token = cookies(req)[COOKIE];
    let user = null;
    if (token) {
      user = await db.one(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires_at > now() AND u.active`, [sha(token)]);
    }
    if (route.auth !== 'public' && !user) throw new HttpError(401, 'Jelentkezz be újra.');
    if (route.auth === 'admin' && user.role !== 'admin') throw new HttpError(403, 'Ehhez adminisztrátori jogosultság kell.');
    const ctx = {
      req, res, params, body: {}, raw: null, user, ip, query: url.searchParams,
      limit: limiter(ip),
      startSession: async (userId) => {
        const t = crypto.randomBytes(32).toString('hex');
        await db.run(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1,$2, now() + interval '${SESSION_DAYS} days')`, [sha(t), userId]);
        setCookie(res, t, SESSION_DAYS * 86400);
      },
      endSession: async () => {
        if (token) await db.run('DELETE FROM sessions WHERE token=$1', [sha(token)]);
        setCookie(res, '', 0);
      },
    };
    if (route.pre) await route.pre(ctx);
    if (route.raw) ctx.raw = await readRaw(req, route.raw);
    else if (req.method !== 'GET') ctx.body = await readBody(req);
    const out = await route.handler(ctx);
    if (res.headersSent) return; // a végpont maga válaszolt (pl. fájlletöltés)
    send(res, 200, out === undefined ? { ok: true } : out);
  } catch (err) {
    if (res.headersSent) { res.end(); return; }
    if (err instanceof HttpError) return send(res, err.status, { error: err.message });
    if (err && err.code === '23505') return send(res, 409, { error: 'Ez az érték már foglalt.' });
    console.error(err);
    send(res, 500, { error: 'Váratlan hiba történt. Próbáld újra.' });
  }
}

async function main() {
  await db.migrate();
  await ensureAdmin();
  const jobs = startJobs();
  const server = http.createServer((req, res) => { handle(req, res).catch((e) => { console.error(e); try { send(res, 500, { error: 'Váratlan hiba.' }); } catch (_) {} }); });
  server.listen(PORT, () => console.log(`Nyitány ${VERSION.label} fut: http://localhost:${PORT}`));
  const stop = () => { clearInterval(jobs); server.close(() => db.end().then(() => process.exit(0))); setTimeout(() => process.exit(0), 5000).unref(); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (require.main === module) main().catch((e) => { console.error('Indítási hiba:', e); process.exit(1); });
module.exports = { handle, main };
