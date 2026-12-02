'use strict';
/* Az alkalmazás verziója: a legfrissebb kódfájl dátuma + a kód tartalmából számolt rövid lenyomat,
   pl. „2026.12.02 · 165bf0b”. Minden kódváltozásnál magától változik (nem kell kézzel léptetni),
   és git nélkül, a Docker-képben is működik. A lenyomat a statikus fájlok ?v= gyorstár-törlője is. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DIRS = ['src', 'public', 'db'];

function files(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

const hash = crypto.createHash('sha256');
let newest = 0;
for (const d of DIRS) {
  const dir = path.join(ROOT, d);
  if (!fs.existsSync(dir)) continue;
  for (const f of files(dir).sort()) {
    hash.update(path.relative(ROOT, f).split(path.sep).join('/') + '\0');
    hash.update(fs.readFileSync(f));
    newest = Math.max(newest, fs.statSync(f).mtimeMs);
  }
}

const build = hash.digest('hex').slice(0, 7);
// magyar idő szerinti dátum (a konténer UTC-ben fut), ÉÉÉÉ.HH.NN alakban
const version = new Date(newest || Date.now()).toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' }).replaceAll('-', '.');

module.exports = { version, build, label: `${version} · ${build}` };
