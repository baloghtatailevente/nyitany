/* Témaválasztás. A fejben, a lap kirajzolása előtt fut, hogy ne villanjon fel a rossz szín.
   Három állapot: auto (a gép beállítását követi), light, dark. */
(function () {
  var K = 'nyitany-theme';
  function read() { try { var v = localStorage.getItem(K); return v === 'light' || v === 'dark' ? v : 'auto'; } catch (_) { return 'auto'; } }
  function put(t) { if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t; }
  put(read());
  window.nyitanyTheme = {
    get: read,
    set: function (t) { try { if (t === 'auto') localStorage.removeItem(K); else localStorage.setItem(K, t); } catch (_) {} put(t); },
    next: function () { var t = read(); return t === 'auto' ? 'light' : t === 'light' ? 'dark' : 'auto'; },
  };
})();

/* A betűtípus külső szerverről jön: ne blokkolja a kirajzolást, ha lassú vagy elérhetetlen
   (a bejáratnál ez a különbség a működő és a nem működő beléptetés között). */
(function () {
  var f = document.getElementById('fontcss');
  if (!f) return;
  var on = function () { f.media = 'all'; };
  if (f.sheet) on(); else f.addEventListener('load', on);
})();
