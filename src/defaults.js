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
};

module.exports = { ticketTypes, fields, tables, mails };
