'use strict';
/* /foto: az automata kódjának bekérése (érintőbarát képernyő-billentyűzettel, mint a Személyzet panelen),
   majd átirányítás az automata oldalára (/foto/<kód>). */
const $ = (s) => document.querySelector(s);
const norm = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
// magyar (QWERTZ) kiosztás; a kódban csak A–Z és 0–9 lehet, a többi (ékezetesek, írásjelek) látszik, de nem nyomható
const CODE_OK = /^[A-Z0-9]$/;
const KB_ROWS = [ // [eltolás billentyűszélességben, billentyűk]
  [0, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'Ö', 'Ü', 'Ó', ['del', '⌫', 2]]],
  [1.5, [...'QWERTZUIOPŐÚ']],
  [1.75, [...'ASDFGHJKLÉÁŰ', ['enter', '⏎', 1.25]]],
  [1.25, [...'ÍYXCVBNM', ',', '.', '-']],
];
$('#keys').replaceChildren(...KB_ROWS.flatMap(([off, keys], r) => {
  let col = Math.round(off * 4) + 1;
  return keys.map((k) => {
    const [code, label, w] = Array.isArray(k) ? k : [k, k, 1];
    const b = document.createElement('button'); b.textContent = label; b.dataset.k = code; b.type = 'button';
    b.style.gridRow = String(r + 1); b.style.gridColumn = `${col} / span ${Math.round(w * 4)}`; col += Math.round(w * 4);
    if (code === 'del') b.setAttribute('aria-label', 'Törlés');
    else if (code === 'enter') b.setAttribute('aria-label', 'Belépés');
    else if (!CODE_OK.test(code)) { b.disabled = true; b.tabIndex = -1; }
    if (w !== 1) b.className = 'wide';
    return b;
  });
}));
const inp = $('#codeIn'), err = $('#codeErr');
let wrong = 0, lockedUntil = 0, busy = false;
function fmtCode() {
  const v = norm(inp.value).slice(0, 20);
  inp.value = v.length > 5 && v.length <= 10 ? v.slice(0, 5) + '-' + v.slice(5) : v;
}
const fail = (m) => { err.textContent = m; inp.value = ''; inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake'); };
async function tryCode() {
  if (busy) return;
  if (Date.now() < lockedUntil) { err.textContent = `Túl sok hibás próbálkozás. Várj ${Math.ceil((lockedUntil - Date.now()) / 1000)} másodpercet.`; return; }
  if (!norm(inp.value)) { err.textContent = 'Írd be a kódot.'; return; }
  busy = true; $('#codeOk').disabled = true;
  try {
    const r = await fetch('/api/booth-code', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1' }, body: JSON.stringify({ code: inp.value }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { location.replace(d.path); return; }
    if (r.status === 429) { lockedUntil = Date.now() + 30000; fail('Túl sok próbálkozás, várj egy percet.'); }
    else { if (++wrong >= 5) { wrong = 0; lockedUntil = Date.now() + 30000; } fail('Ez nem az automata kódja.'); }
  } catch (_) { err.textContent = 'Nincs kapcsolat a szerverrel.'; }
  busy = false; $('#codeOk').disabled = false;
}
$('#keys').addEventListener('click', (e) => {
  const b = e.target.closest('[data-k]'); if (!b) return;
  if (b.dataset.k === 'enter') return tryCode();
  inp.value = b.dataset.k === 'del' ? norm(inp.value).slice(0, -1) : inp.value + b.dataset.k;
  fmtCode(); err.textContent = '';
});
inp.addEventListener('input', () => { fmtCode(); err.textContent = ''; });
inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); tryCode(); } });
$('#codeOk').addEventListener('click', tryCode);
inp.focus();
