'use strict';
// Új esemény alapbeállításai. Létrehozás után a Beállítások lapon minden átírható.

const ticketTypes = [
  { name: 'Vacsorás jegy', price: 15900 },
  { name: 'Belépőjegy', price: 9900 },
  { name: 'Diákjegy', price: 6500 },
];

const fields = [
  { key: 'email', label: 'E-mail cím', type: 'email', required: true, who: 'mind', options: [], locked: true },
  { key: 'tel', label: 'Telefonszám', type: 'tel', required: true, who: 'foglalo', options: [], locked: false },
  { key: 'menu', label: 'Menü', type: 'select', required: true, who: 'mind', options: ['Hagyományos', 'Vegetáriánus', 'Gluténmentes'], locked: false },
  { key: 'allergia', label: 'Ételallergia', type: 'text', required: false, who: 'mind', options: [], locked: false },
];

const tables = [
  { name: 'Díszasztal', shape: 'rect', seats: 10, x: 50, y: 25 },
  { name: '1. asztal', shape: 'round', seats: 8, x: 13, y: 32 },
  { name: '2. asztal', shape: 'round', seats: 8, x: 13, y: 70 },
  { name: '3. asztal', shape: 'round', seats: 8, x: 33, y: 82 },
  { name: '4. asztal', shape: 'round', seats: 8, x: 67, y: 82 },
  { name: '5. asztal', shape: 'round', seats: 8, x: 87, y: 70 },
  { name: '6. asztal', shape: 'round', seats: 8, x: 87, y: 32 },
];

const mails = {
  confirm_subject: 'Sikeres jelentkezés: {esemény}',
  confirm_body: 'Kedves {név}!\n\nKöszönjük a jelentkezésedet, a helyedet rögzítettük.\n\nEsemény: {esemény}\nIdőpont: {dátum}\nHelyszín: {helyszín}\n\nJegyek: {jegyek}\nFizetendő: {fizetendő}, ebből befizetve: {befizetve}.\nHátralék: {hátralék}\n\nA belépéshez mutasd fel a lenti QR-kódot.\n\nÜdvözlettel:\na szervezők',
  pre_subject: 'Hamarosan találkozunk: {esemény}',
  pre_body: 'Kedves {név}!\n\nMár csak néhány nap, és kezdődik a(z) {esemény}!\n\nIdőpont: {dátum}\nHelyszín: {helyszín}\nA helyed: {asztal}\n\nA belépéshez hozd magaddal a lenti QR-kódot, telefonon is jó.\n\nVárunk szeretettel:\na szervezők',
  wait_subject: 'Várólista: {esemény}',
  wait_body: 'Kedves {név}!\n\nAz esemény jelenleg betelt, ezért felírtunk a várólistára ({létszám} fő). Most a(z) {sorszám}. vagy a sorban.\n\nHa felszabadul hely, a szervezők felvesznek, és e-mailben megkapod a visszaigazolást a QR-kódos belépővel. Addig nincs teendőd.\n\nÜdvözlettel:\na szervezők',
  change_subject: 'Módosult a foglalásod: {esemény}',
  change_body: 'Kedves {név}!\n\nA(z) {esemény} foglalásod adatai módosultak.\n\nJegyek: {jegyek}\nFizetendő: {fizetendő}, ebből befizetve: {befizetve}.\nHátralék: {hátralék}\n\nIdőpont: {dátum}\nHelyszín: {helyszín}\n\nA belépéshez mutasd fel a lenti QR-kódot.\n\nÜdvözlettel:\na szervezők',
  poll_subject: 'Szavazás: {kérdés}',
  poll_body: 'Kedves {név}!\n\nSzavazást írtunk ki. Koppints a választásodra, és a megnyíló oldalon erősítsd meg. Amíg a szavazás nyitva van, meggondolhatod magad.',
};
// A vendégeknek menő levelek: kulcs, megnevezés, mikor megy ki, és a beszúrható mezők. A Beállítások
// E-mail sablonok fülén eseményenként átírhatók (events.mail_<kulcs>_subject / _body).
const BASE_VARS = ['név', 'esemény', 'dátum', 'helyszín'];
const REG_VARS = [...BASE_VARS, 'asztal', 'jegyek', 'fizetendő', 'befizetve', 'hátralék', 'kód'];
const templates = [
  { key: 'confirm', name: 'Visszaigazolás', when: 'Automatikusan megy ki a foglalónak minden új jelentkezéskor (a várólistáról felvettnek is), és amikor a teljes összeg befizetésre kerül. A QR-kódos belépők a szöveg alá kerülnek.', vars: REG_VARS },
  { key: 'change', name: 'Foglalás módosítva', when: 'Befizetés rögzítésekor vagy törlésekor a felület megkérdezi, hogy kimenjen-e. A foglalónak megy, a QR-kódos belépőkkel.', vars: REG_VARS },
  { key: 'pre', name: 'Bál előtti levél', when: 'Az E-mail lapon küldöd ki egyszerre mindenkinek, akinek van e-mail címe. Mindenki a saját nevét, asztalát és QR-kódját kapja.', vars: REG_VARS },
  { key: 'wait', name: 'Várólista', when: 'Automatikusan megy ki, amikor valaki a betelt eseményre a várólistára jelentkezik.', vars: [...BASE_VARS, 'létszám', 'sorszám'] },
  { key: 'poll', name: 'Szavazólap', when: 'A Szavazás lapon a Kiküldés gombbal megy ki. A kérdés és a szavazógombok automatikusan a szöveg alá kerülnek.', vars: [...BASE_VARS, 'kérdés'] },
];

module.exports = { ticketTypes, fields, tables, mails, templates };
