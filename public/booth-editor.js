'use strict';
/* Szelfi-automata képtervezője az adminban: elrendezés, szövegek, matricák, saját képek, háttér.
   Saját rétegben, az #app-on kívül áll, így az oldal időzített újrarajzolása nem törli ki szerkesztés közben.
   NYBOOTHED.open({ name, layout, designs, url(id), upload(blob), save({designs}), toast }) */
window.NYBOOTHED = (() => {
  const { SIZE, LAYOUTS, FONTS, EMOJIS, clone, uid, defaultPhotos, defaultDesign, textEl, renderDesign } = window.NYBOOTH;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let root = null, cv = null, O = null, ASSETS = {}, saved = '', busy = false;
  const $ = (s) => root.querySelector(s);
  const toast = (m) => O.toast(m);
  const ED = { layout: 'grid4', designs: null, sel: null, mode: null, start: null, hist: [], hidx: -1, view: { s: 1, ox: 0, oy: 0 }, guides: { v: false, h: false }, changed: false };
  const curDesign = () => ED.designs[ED.layout];
  const selEl = () => (ED.sel ? curDesign().elements.find((e) => e.id === ED.sel) || null : null);
  const dims = (el) => (el.type === 'text' ? [el._w || 100, el._h || 60] : [el.w, el.h]);
  const snap = () => JSON.stringify(clone(ED.designs));
  const dirty = () => !!root && snap() !== saved;

  function pushHistory() {
    clearTimeout(histT);
    const snap = JSON.stringify(clone({ l: ED.layout, d: ED.designs }));
    if (ED.hist[ED.hidx] === snap) return;
    ED.hist = ED.hist.slice(0, ED.hidx + 1); ED.hist.push(snap);
    if (ED.hist.length > 100) ED.hist.shift();
    ED.hidx = ED.hist.length - 1; updUndo();
  }
  let histT; const histSoon = () => { clearTimeout(histT); histT = setTimeout(pushHistory, 450); };
  function restoreHist(i) {
    const o = JSON.parse(ED.hist[i]); ED.layout = o.l; ED.designs = o.d; ED.hidx = i;
    if (!selEl()) ED.sel = null;
    syncLeft(); buildProps(); drawEditor(); updUndo();
  }
  const undo = () => { pushHistory(); if (ED.hidx > 0) restoreHist(ED.hidx - 1); };
  const redo = () => { if (ED.hidx < ED.hist.length - 1) restoreHist(ED.hidx + 1); };
  function updUndo() { $('[data-be=undo]').disabled = ED.hidx <= 0; $('[data-be=redo]').disabled = ED.hidx >= ED.hist.length - 1; }

  function syncLeft() {
    const d = curDesign();
    $('.blay').value = ED.layout;
    $('.bbg').value = d.bg || '#ffffff';
    $('[data-ed=bgRemove]').hidden = !d.bgAsset;
  }
  function select(id) { ED.sel = id; buildProps(); drawEditor(); }

  function sizeEditor() {
    const r = cv.parentElement.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
    drawEditor();
  }
  function drawEditor() {
    if (!root) return;
    const ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
    const cw = cv.width / dpr, ch = cv.height / dpr, [W, H] = SIZE[ED.layout];
    const s = Math.max(0.01, Math.min((cw - 40) / W, (ch - 96) / H)), ox = (cw - W * s) / 2, oy = (ch - 24 - H * s) / 2 + 8;
    ED.view = { s, ox, oy };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cw, ch);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 30; ctx.fillStyle = '#fff'; ctx.fillRect(ox, oy, W * s, H * s); ctx.restore();
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    renderDesign(ctx, ED.layout, curDesign(), () => null, true, ASSETS);
    ctx.restore();
    // guides
    ctx.strokeStyle = '#ff3ea5'; ctx.lineWidth = 1.5 / s; ctx.setLineDash([]);
    if (ED.guides.v) { ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke(); }
    if (ED.guides.h) { ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke(); }
    // selection
    const el = selEl();
    if (el) {
      const [w, h] = dims(el), hs = 12 / s;
      ctx.save(); ctx.translate(el.cx, el.cy); ctx.rotate((el.rot || 0) * Math.PI / 180);
      ctx.strokeStyle = '#4f8cff'; ctx.lineWidth = 2 / s;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.lineTo(0, -h / 2 - 36 / s); ctx.stroke();
      ctx.fillStyle = '#fff';
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.fillRect(sx * w / 2 - hs / 2, sy * h / 2 - hs / 2, hs, hs); ctx.strokeRect(sx * w / 2 - hs / 2, sy * h / 2 - hs / 2, hs, hs);
      }
      ctx.beginPath(); ctx.arc(0, -h / 2 - 36 / s, 8 / s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // ---- Pointer interaction ----
  function toDesign(e) { const r = cv.getBoundingClientRect(), v = ED.view; return { x: (e.clientX - r.left - v.ox) / v.s, y: (e.clientY - r.top - v.oy) / v.s }; }
  function toLocal(el, p) {
    const a = -(el.rot || 0) * Math.PI / 180, dx = p.x - el.cx, dy = p.y - el.cy;
    return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
  }
  function bindCanvas() {
  cv.addEventListener('pointerdown', e => {
    const p = toDesign(e), s = ED.view.s, tol = 14 / s;
    let el = selEl(); ED.mode = null;
    if (el) {
      const [w, h] = dims(el), l = toLocal(el, p);
      if (Math.hypot(l.x, l.y + h / 2 + 36 / s) < tol) ED.mode = 'rotate';
      else for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
        if (Math.abs(l.x - sx * w / 2) < tol && Math.abs(l.y - sy * h / 2) < tol) ED.mode = 'resize';
      if (ED.mode) ED.start = { dist: Math.max(1, Math.hypot(p.x - el.cx, p.y - el.cy)), size: el.size, w: el.w, h: el.h };
    }
    if (!ED.mode) {
      const els = curDesign().elements;
      el = null;
      for (let i = els.length - 1; i >= 0; i--) {
        const [w, h] = dims(els[i]), l = toLocal(els[i], p);
        if (Math.abs(l.x) <= w / 2 && Math.abs(l.y) <= h / 2) { el = els[i]; break; }
      }
      if (el) { ED.mode = 'move'; ED.start = { dx: p.x - el.cx, dy: p.y - el.cy }; if (ED.sel !== el.id) select(el.id); }
      else { if (ED.sel) select(null); return; }
    }
    ED.changed = false;
    cv.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  cv.addEventListener('pointermove', e => {
    const el = selEl();
    if (!ED.mode || !el) {
      // hover cursor
      if (!ED.mode) cv.style.cursor = 'default';
      return;
    }
    const p = toDesign(e), s = ED.view.s, [W, H] = SIZE[ED.layout];
    if (ED.mode === 'move') {
      let cx = p.x - ED.start.dx, cy = p.y - ED.start.dy;
      ED.guides.v = Math.abs(cx - W / 2) < 10 / s; if (ED.guides.v) cx = W / 2;
      ED.guides.h = Math.abs(cy - H / 2) < 10 / s; if (ED.guides.h) cy = H / 2;
      el.cx = Math.round(cx); el.cy = Math.round(cy);
    } else if (ED.mode === 'resize') {
      const f = Math.hypot(p.x - el.cx, p.y - el.cy) / ED.start.dist;
      if (el.type === 'text') el.size = Math.round(Math.max(8, Math.min(800, ED.start.size * f)));
      else if (el.type === 'photo' && !e.shiftKey) {
        const l = toLocal(el, p); el.w = Math.round(Math.max(60, Math.abs(l.x) * 2)); el.h = Math.round(Math.max(60, Math.abs(l.y) * 2));
      } else { el.w = Math.round(Math.max(20, ED.start.w * f)); el.h = Math.round(Math.max(20, ED.start.h * f)); }
    } else if (ED.mode === 'rotate') {
      let a = Math.atan2(p.y - el.cy, p.x - el.cx) * 180 / Math.PI + 90;
      if (a > 180) a -= 360;
      for (const t of [-180, -90, 0, 90, 180]) if (Math.abs(a - t) < 5) a = t;
      el.rot = Math.round(a === -180 ? 180 : a);
    }
    ED.changed = true;
    drawEditor();
  });
  const endDrag = () => {
    if (!ED.mode) return;
    ED.mode = null; ED.guides = { v: false, h: false };
    if (ED.changed) { pushHistory(); buildProps(); }
    drawEditor();
  };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('dblclick', () => { const el = selEl(); if (el && el.type === 'text') { const t = $('textarea'); if (t) { t.focus(); t.select(); } } });
  }

  // ---- Properties panel ----
  const TITLES = { text: 'Szöveg', emoji: 'Matrica', image: 'Kép', photo: 'Fotóhely' };
  const rng = (label, prop, min, max, step = 1) =>
    `<label class="bf">${label} <span class="val" data-val="${prop}"></span><input type="range" min="${min}" max="${max}" step="${step}" data-prop="${prop}"></label>`;
  function buildProps() {
    const box = $('.bprops'), el = selEl();
    if (!el) {
      box.innerHTML = `<div class="bh">Nincs kijelölve semmi</div>
        <p class="sub">Kattints egy elemre a vásznon a szerkesztéshez.<br>Húzással mozgatod<br>A sarkokkal méretezed<br>A felső körrel forgatod<br>Szöveget dupla kattintással szerkesztheted</p>
        <p class="sub">A számozott színes négyzetek a fotóhelyek: ide kerülnek a felvételek a sorszám szerint. Ezeket is mozgathatod és átméretezheted.</p>
        <p class="sub">Gyorsbillentyűk: Delete – törlés, nyilak – finom mozgatás (Shift-tel nagyobb), Ctrl+D – duplikálás, Ctrl+Z / Ctrl+Y – visszavonás / újra.</p>`;
      return;
    }
    let h = `<div class="bh">${TITLES[el.type]}${el.type === 'photo' ? ' #' + (el.slot + 1) : ''}</div>`;
    if (el.type === 'text') {
      h += `<label class="bf">Szöveg <textarea data-prop="text" rows="3"></textarea></label>
        <button class="ghost sm" data-pa="insDate">＋ {datum} beszúrása (mindig a mai dátum)</button>
        <label class="bf">Betűtípus <select data-prop="font">${FONTS.map(([v, n]) => `<option value="${esc(v)}">${n}</option>`).join('')}</select></label>
        ${rng('Méret', 'size', 8, 400)}
        <div class="br"><input type="color" data-prop="color"><span class="sub">Szín</span></div>
        <div class="br"><label class="ck"><input type="checkbox" data-prop="bold"> Félkövér</label><label class="ck"><input type="checkbox" data-prop="italic"> Dőlt</label></div>
        <label class="bf">Igazítás (több sornál) <select data-prop="align"><option value="left">Balra</option><option value="center">Középre</option><option value="right">Jobbra</option></select></label>
        ${rng('Körvonal vastagsága', 'strokeW', 0, 30)}
        <div class="br"><input type="color" data-prop="stroke"><span class="sub">Körvonal színe</span></div>
        <label class="ck"><input type="checkbox" data-prop="shadow"> Árnyék</label>`;
    } else if (el.type === 'emoji' || el.type === 'image') {
      h += rng('Méret', 'scale', 20, 1800);
    } else if (el.type === 'photo') {
      h += `${rng('Sarkok lekerekítése (%)', 'radius', 0, 50)}
        ${rng('Keret vastagsága', 'border', 0, 60)}
        <div class="br"><input type="color" data-prop="borderColor"><span class="sub">Keret színe</span></div>
        <button class="ghost sm" data-pa="allPhotos">Stílus alkalmazása minden fotóhelyre</button>
        <p class="sub">Shift + sarokhúzás: arányos méretezés. A fotóhely nem törölhető; a „Fotóhelyek alaphelyzetbe” gomb visszarakja az eredeti helyére.</p>`;
    }
    if (el.type !== 'photo') h += rng('Átlátszóság (%)', 'opacity', 10, 100);
    h += rng('Elforgatás (°)', 'rot', -180, 180);
    h += `<div class="bs"><div class="bt">Rétegek</div><div class="bg2">
        <button class="ghost sm" data-pa="front">⬆ Előrébb</button><button class="ghost sm" data-pa="back">⬇ Hátrébb</button>
        ${el.type !== 'photo' ? `<button class="ghost sm" data-pa="dup">⧉ Duplikálás</button><button class="danger sm" data-pa="del">🗑 Törlés</button>` : ''}
        </div></div>`;
    box.innerHTML = h;
    fillProps();
  }
  function fillProps() {
    const el = selEl(); if (!el) return;
    $('.bprops').querySelectorAll('[data-prop]').forEach(inp => {
      const k = inp.dataset.prop;
      let v = k === 'scale' ? Math.round(el.w) : k === 'opacity' ? (el.opacity == null ? 100 : el.opacity) : el[k];
      if (inp.type === 'checkbox') inp.checked = !!v; else inp.value = v == null ? '' : v;
      const lab = $('.bprops').querySelector(`[data-val="${k}"]`); if (lab) lab.textContent = inp.value;
    });
  }
  function bindProps() {
  $('.bprops').addEventListener('input', e => {
    const t = e.target, k = t.dataset.prop, el = selEl(); if (!k || !el) return;
    const v = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value;
    if (k === 'scale') { const r = el.h / el.w; el.w = v; el.h = Math.round(v * r); }
    else el[k] = v;
    const lab = $('.bprops').querySelector(`[data-val="${k}"]`); if (lab) lab.textContent = t.value;
    drawEditor(); histSoon();
  });
  $('.bprops').addEventListener('change', e => { if (e.target.dataset.prop) pushHistory(); });
  $('.bprops').addEventListener('click', e => {
    const a = e.target.closest('[data-pa]'); if (!a) return;
    const el = selEl(); if (!el) return;
    const els = curDesign().elements, i = els.indexOf(el);
    switch (a.dataset.pa) {
      case 'front': if (i < els.length - 1) { els.splice(i, 1); els.splice(i + 1, 0, el); } break;
      case 'back': if (i > 0) { els.splice(i, 1); els.splice(i - 1, 0, el); } break;
      case 'dup': { const c = { ...clone(el), id: uid(), cx: el.cx + 30, cy: el.cy + 30 }; els.splice(i + 1, 0, c); ED.sel = c.id; break; }
      case 'del': els.splice(i, 1); ED.sel = null; break;
      case 'insDate': el.text = (el.text ? el.text + ' ' : '') + '{datum}'; break;
      case 'allPhotos': els.filter(x => x.type === 'photo').forEach(x => { x.radius = el.radius; x.border = el.border; x.borderColor = el.borderColor; }); break;
    }
    pushHistory(); buildProps(); drawEditor();
  });
  }

  // ---- bal oldali eszközök ----
  function addElement(el) { curDesign().elements.push(el); pushHistory(); select(el.id); }
  /** Feltöltés előtt kicsinyítés, hogy a terv gyorsan betöltsön az automatán is. */
  async function prepare(file, max) {
    const src = URL.createObjectURL(file);
    try {
      const img = await window.NYBOOTH.loadImg(src), s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92));
      if (!blob) throw new Error('kép');
      return { blob, canvas: c };
    } catch (_) { throw new Error('Ezt a képet nem tudom megnyitni.'); } finally { URL.revokeObjectURL(src); }
  }
  async function addAsset(file, max) {
    const o = O, p = await prepare(file, max), id = await o.upload(p.blob);
    ASSETS[id] = p.canvas;
    return root && O === o ? id : null; // közben bezárták
  }
  function bindLeft() {
  $('.bleft').addEventListener('click', async e => {
    const b = e.target.closest('[data-ed],[data-emoji]'); if (!b) return;
    const [W, H] = SIZE[ED.layout], m = Math.min(W, H), d = curDesign();
    if (b.dataset.emoji) { const sz = Math.round(m * .2); addElement({ id: uid(), type: 'emoji', char: b.dataset.emoji, cx: W / 2, cy: H / 2, w: sz, h: sz, rot: 0 }); return; }
    switch (b.dataset.ed) {
      case 'addText': addElement(textEl({ text: 'Írd ide a szöveget', bold: true, size: Math.round(m * .08), cx: W / 2, cy: H / 2 })); setTimeout(() => { const t = $('textarea'); if (t) { t.focus(); t.select(); } }, 0); break;
      case 'addDate': addElement(textEl({ text: '{datum}', size: Math.round(m * .05), cx: W / 2, cy: H / 2 })); break;
      case 'resetPhotos': d.elements = [...defaultPhotos(ED.layout), ...d.elements.filter(x => x.type !== 'photo')]; ED.sel = null; pushHistory(); buildProps(); drawEditor(); break;
      case 'resetAll': if (confirm('Biztosan visszaállítod ezt az elrendezést az alapértelmezettre? (Visszavonható a ↶ gombbal.)')) { ED.designs[ED.layout] = defaultDesign(ED.layout, O.name); ED.sel = null; pushHistory(); syncLeft(); buildProps(); drawEditor(); } break;
      case 'bgRemove': d.bgAsset = null; pushHistory(); syncLeft(); drawEditor(); break;
      case 'bgAll': for (const l of Object.keys(ED.designs)) if (l !== ED.layout) { ED.designs[l].bg = d.bg; ED.designs[l].bgAsset = d.bgAsset; } pushHistory(); toast('A háttér átmásolva a többi elrendezésre.'); break;
    }
  });
  $('.blay').addEventListener('change', (e) => { ED.layout = e.target.value; ED.sel = null; pushHistory(); syncLeft(); buildProps(); drawEditor(); });
  $('.bbg').addEventListener('input', (e) => { curDesign().bg = e.target.value; drawEditor(); histSoon(); });
  const pick = (sel, fn) => $(sel).addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    const layout = ED.layout;
    toast('Kép feltöltése…');
    try { await fn(f, layout); } catch (err) { toast(err.message); }
  });
  pick('.bbgf', async (f, layout) => { const id = await addAsset(f, 3000); if (!id) return; ED.designs[layout].bgAsset = id; pushHistory(); syncLeft(); drawEditor(); toast('Háttérkép beállítva'); });
  pick('.bimgf', async (f, layout) => {
    const id = await addAsset(f, 2000); if (!id) return;
    const im = ASSETS[id], [W, H] = SIZE[layout], base = Math.min(W, H) * 0.4, r = im.height / im.width, w = r > 1 ? base / r : base;
    const el = { id: uid(), type: 'image', asset: id, cx: W / 2, cy: H / 2, w: Math.round(w), h: Math.round(w * r), rot: 0 };
    ED.designs[layout].elements.push(el); pushHistory(); if (layout === ED.layout) select(el.id); toast('Kép hozzáadva');
  });
  }

  // ---- megnyitás, mentés, bezárás ----
  const VIEW = () => `<div class="bhead"><h2>Képtervező</h2><span class="bsp"></span>
<button class="ghost sm" data-be="undo" title="Visszavonás (Ctrl+Z)">↶ Vissza</button><button class="ghost sm" data-be="redo" title="Újra (Ctrl+Y)">↷ Előre</button>
<button class="ghost sm" data-be="close">Mégse</button><button class="btn sm" data-be="save">Mentés</button></div>
<div class="bmain"><div class="bleft">
<div class="bs"><div class="bt">Képtípus</div><select class="blay" aria-label="Képtípus">${LAYOUTS.map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('')}</select><p class="sub">Minden típusnak külön terve van. Itt választod ki, melyiket szerkeszted.</p>
<button class="ghost sm" data-ed="resetPhotos">Fotóhelyek alaphelyzetbe</button><button class="danger sm" data-ed="resetAll">Teljes terv alaphelyzetbe</button></div>
<div class="bs"><div class="bt">Szöveg</div><div class="bg2"><button class="ghost sm" data-ed="addText">+ Szöveg</button><button class="ghost sm" data-ed="addDate">+ Dátum</button></div></div>
<div class="bs"><div class="bt">Saját kép, logó</div><label class="ghost sm">Kép feltöltése<input type="file" class="bimgf" accept="image/*"></label><p class="sub">Átlátszó hátterű PNG-vel a legszebb.</p></div>
<div class="bs"><div class="bt">Háttér</div><div class="br"><input type="color" class="bbg" aria-label="Háttérszín"><span class="sub">Háttérszín</span></div>
<label class="ghost sm">Háttérkép feltöltése<input type="file" class="bbgf" accept="image/*"></label><button class="ghost sm" data-ed="bgRemove">Háttérkép törlése</button><button class="ghost sm" data-ed="bgAll">Háttér másolása a többi típusra</button></div>
<div class="bs"><div class="bt">Matricák</div><div class="bemo">${EMOJIS.map((e) => `<button data-emoji="${e}">${e}</button>`).join('')}</div></div>
</div><div class="bstage"><canvas></canvas><p class="sub bhint">Húzd az elemeket · sarok: méretezés · felső kör: forgatás · Delete: törlés</p></div><div class="bprops"></div></div>`;
  async function save() {
    if (busy) return;
    busy = true; $('[data-be=save]').disabled = true;
    pushHistory();
    const at = snap();
    try { await O.save({ designs: clone(ED.designs) }); saved = at; shut(); }
    catch (e) { toast(e.message); if (root) $('[data-be=save]').disabled = false; }
    busy = false;
  }
  function close() { if (busy) return; if (dirty() && !confirm('Elveted a képterven végzett módosításokat?')) return; shut(); }
  function shut() {
    if (!root) return;
    clearTimeout(histT);
    document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', sizeEditor); window.removeEventListener('beforeunload', onLeave);
    const done = O.closed; root.remove(); root = cv = O = null; ED.designs = null; document.body.classList.remove('bopen');
    if (done) done();
  }
  const onLeave = (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } };
  async function open(opts) {
    if (root) return;
    O = opts; ASSETS = {}; busy = false;
    ED.designs = window.NYBOOTH.fullDesigns(opts.designs, opts.name); ED.layout = opts.layout; ED.sel = null; ED.mode = null; ED.hist = []; ED.hidx = -1;
    root = document.createElement('div'); root.id = 'boothed'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Képtervező');
    root.innerHTML = VIEW(); document.body.append(root); document.body.classList.add('bopen');
    cv = $('canvas');
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-be]'); if (b) ({ undo, redo, close, save })[b.dataset.be](); });
    bindCanvas(); bindProps(); bindLeft();
    document.addEventListener('keydown', onKey, true); window.addEventListener('resize', sizeEditor); window.addEventListener('beforeunload', onLeave);
    saved = snap(); pushHistory(); syncLeft(); buildProps(); sizeEditor();
    const o = O;
    const ok = await window.NYBOOTH.loadAssets(ED.designs, opts.url, ASSETS);
    if (O === o) { drawEditor(); if (!ok) toast('Egy kép nem töltődött be a tervhez.'); }
  }

  function onKey(e) {
    const k = e.key, tag = (e.target.tagName || '').toLowerCase();
    e.stopPropagation(); // az alatta lévő oldal gyorsbillentyűi ne fussanak
    const typing = (tag === 'input' && !['checkbox', 'range', 'color', 'file'].includes(e.target.type)) || tag === 'textarea' || tag === 'select';
    if (typing) return;
    const ctrl = e.ctrlKey || e.metaKey, el = selEl();
    if (ctrl && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (ctrl && k.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (k === 'Escape') { if (el) select(null); else close(); return; }
    if (!el) return;
    const els = curDesign().elements;
    if ((k === 'Delete' || k === 'Backspace') && el.type !== 'photo') { e.preventDefault(); els.splice(els.indexOf(el), 1); ED.sel = null; pushHistory(); buildProps(); drawEditor(); return; }
    if (ctrl && k.toLowerCase() === 'd' && el.type !== 'photo') {
      e.preventDefault(); const c = { ...clone(el), id: uid(), cx: el.cx + 30, cy: el.cy + 30 };
      els.splice(els.indexOf(el) + 1, 0, c); pushHistory(); select(c.id); return;
    }
    if (tag === 'input') return; // csúszka: a nyilak azt állítják
    const step = e.shiftKey ? 20 : 4;
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[k];
    if (mv) { e.preventDefault(); el.cx += mv[0]; el.cy += mv[1]; drawEditor(); histSoon(); }
  }
  return { open, isOpen: () => !!root };
})();
