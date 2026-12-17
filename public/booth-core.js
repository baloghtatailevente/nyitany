'use strict';
/* Szelfi-automata: a képtervek közös része. Ugyanezt a rajzolót használja az automata (booth.js) és az
   adminban a képtervező (booth-editor.js), így az előnézet pontosan az, ami a kész képre kerül. */
window.NYBOOTH = (() => {
  const SIZE = { single: [1800, 1200], grid4: [1800, 1200], strip: [600, 1800] };
  const SHOTS = { single: 1, grid4: 4, strip: 3 };
  const PAGE = { single: '6in 4in', grid4: '6in 4in', strip: '4in 6in' };
  // a vendégnek kiírt rövid nevek
  const NAMES = { single: ['Egy nagy kép', '1 fotó'], grid4: ['Négyes kép', '4 fotó'], strip: ['Fotócsík', '3 fotó, két példányban'] };
  const LAYOUTS = [['single', '1 kép, 10×15 fekvő'], ['grid4', '4 kép, 10×15 fekvő'], ['strip', '3 képes csík, 2 példány egy 10×15-ös lapon']];
  const FONTS = [
    ['"Segoe UI", system-ui, sans-serif', 'Modern (Segoe UI)'],
    ['"Arial Black", "Segoe UI Black", sans-serif', 'Vastag (Arial Black)'],
    ['Impact, "Arial Black", sans-serif', 'Plakát (Impact)'],
    ['Georgia, "Times New Roman", serif', 'Elegáns (Georgia)'],
    ['"Palatino Linotype", Palatino, serif', 'Klasszikus (Palatino)'],
    ['"Segoe Script", "Brush Script MT", cursive', 'Kézírás (Segoe Script)'],
    ['"Segoe Print", "Comic Sans MS", cursive', 'Filctoll (Segoe Print)'],
    ['"Ink Free", "Segoe Print", cursive', 'Firka (Ink Free)'],
    ['Gabriola, Georgia, serif', 'Díszes (Gabriola)'],
    ['"Comic Sans MS", "Comic Sans", cursive', 'Játékos (Comic Sans)'],
    ['"Courier New", monospace', 'Írógép (Courier New)']
  ];
  const EMOJIS = ['🎉','🥳','🎊','🎈','🎂','🎁','❤️','💖','💕','💍','💐','🌹','🌸','👑','✨','⭐','🌟','🔥','🥂','🍾','😎','😂','😍','🤩','😘','💋','🕶️','🎩','🦄','🌈','☀️','🎄','❄️','🎅','📸','🎵'];
  // --- saját képtípusok: a beépítettek mellé kerülnek, és utána minden rész ugyanúgy kezeli őket
  const PAPERS = { fekvo: ['10×15 fekvő', [1800, 1200], '6in 4in'], allo: ['10×15 álló', [1200, 1800], '4in 6in'], csik: ['keskeny csík, 2 példány egy 10×15-ös lapon', [600, 1800], '4in 6in'] };
  const BUILTIN = LAYOUTS.map((l) => l[0]);
  /** keep: a korábban ismert típusok megmaradnak (az automatán, hogy egy épp futó fotózás alól ne tűnjön el). */
  function setCustom(list, keep) {
    if (!keep) for (const l of Object.keys(SIZE)) if (!BUILTIN.includes(l)) { delete SIZE[l]; delete SHOTS[l]; delete PAGE[l]; delete NAMES[l]; }
    LAYOUTS.length = BUILTIN.length;
    for (const c of list || []) {
      const p = PAPERS[c.paper]; if (!p) continue;
      SIZE[c.id] = p[1]; SHOTS[c.id] = c.shots; PAGE[c.id] = p[2];
      NAMES[c.id] = [c.name, `${c.shots} fotó${c.paper === 'csik' ? ', két példányban' : ''}`];
      LAYOUTS.push([c.id, `${c.name} (${c.shots} kép, ${p[0]})`]);
    }
  }
  const clone = (o) => JSON.parse(JSON.stringify(o, (k, v) => (k[0] === '_' ? undefined : v)));
  let uidN = 0; const uid = () => 'e' + Date.now().toString(36) + (uidN++);

  // --- alaptervek
  /** Saját típusnál: a fotóhelyek egyenletes rácsban, alul hellyel a feliratnak; a hiányos utolsó sor középre kerül. */
  function gridRects(layout) {
    const [W, H] = SIZE[layout], n = SHOTS[layout], strip = W === 600, m = strip ? 36 : 50, gap = strip ? 20 : 24;
    const w = W - 2 * m, hgt = H - m - (strip ? 296 : W > H ? 197 : 250);
    let best = null;
    for (let cols = 1; cols <= (strip ? 1 : n); cols++) {
      const rows = Math.ceil(n / cols), cw = (w - gap * (cols - 1)) / cols, ch = (hgt - gap * (rows - 1)) / rows;
      const fit = Math.min(cw / 4, ch / 3); // amelyikben a legnagyobb 4:3-as kép fér el
      if (!best || fit > best.fit) best = { fit, cols, rows, cw, ch };
    }
    const { cols, rows, cw, ch } = best;
    return Array.from({ length: n }, (_, k) => {
      const r = Math.floor(k / cols), inRow = r === rows - 1 ? n - r * cols : cols, x0 = (W - inRow * cw - (inRow - 1) * gap) / 2;
      return [x0 + (k % cols) * (cw + gap) + cw / 2, m + r * (ch + gap) + ch / 2, cw, ch].map(Math.round);
    });
  }
  function defaultPhotos(layout) {
    let rects;
    if (layout === 'single') rects = [[900, 515, 1700, 930]];
    else if (layout === 'grid4') {
      const cw = 838, ch = 453, xs = [50 + cw / 2, 50 + cw + 24 + cw / 2], ys = [50 + ch / 2, 50 + ch + 24 + ch / 2];
      rects = [[xs[0], ys[0], cw, ch], [xs[1], ys[0], cw, ch], [xs[0], ys[1], cw, ch], [xs[1], ys[1], cw, ch]];
    } else if (layout === 'strip') rects = [0, 1, 2].map(i => [300, 36 + 238 + i * 496, 528, 476]);
    else rects = gridRects(layout);
    return rects.map(([cx, cy, w, h], i) => ({ id: uid(), type: 'photo', slot: i, cx, cy, w, h, rot: 0, radius: 0, border: 0, borderColor: '#ffffff' }));
  }
  function textEl(o) {
    return { id: uid(), type: 'text', text: 'Szöveg', font: FONTS[0][0], size: 60, color: '#222222', bold: false, italic: false,
      align: 'center', stroke: '#ffffff', strokeW: 0, shadow: false, cx: 0, cy: 0, rot: 0, ...o };
  }
  function defaultDesign(layout, name) {
    const [W, H] = SIZE[layout], strip = W === 600, tall = !strip && H > W, t = String(name || 'Szelfi').slice(0, 80);
    // hosszú eseménynévnél kisebb betű, hogy kiférjen a lap szélességére
    const fit = (size) => Math.max(20, Math.min(size, Math.floor(W * 0.9 / (t.length * 0.6))));
    return {
      bg: '#ffffff', bgAsset: null,
      elements: [
        ...defaultPhotos(layout),
        textEl({ text: t, bold: true, size: fit(strip ? 58 : 80), cx: W / 2, cy: strip ? 1600 : tall ? H - 150 : 1078 }),
        textEl({ text: '{datum}', size: strip ? 34 : 40, color: '#555555', cx: W / 2, cy: strip ? 1690 : tall ? H - 64 : 1152 }),
      ],
    };
  }
  /** A mentett tervek, a hiányzók helyén az alaptervvel. */
  function fullDesigns(ds, name) {
    const o = {};
    for (const l of Object.keys(SIZE)) o[l] = ds && ds[l] && Array.isArray(ds[l].elements) ? clone(ds[l]) : defaultDesign(l, name);
    return o;
  }

  // --- képek (hátterek, logók)
  const usedAssets = (ds) => new Set(Object.values(ds).flatMap((d) => [d.bgAsset, ...d.elements.map((e) => e.asset)]).filter(Boolean));
  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('kép')); i.src = src; });
  /** A tervekhez kellő képek betöltése a store-ba ({azonosító: Image}). Igaz, ha mind megvan. */
  async function loadAssets(ds, url, store) {
    const r = await Promise.all([...usedAssets(ds)].filter((id) => !store[id]).map((id) => loadImg(url(id)).then((im) => { store[id] = im; return true; }, () => false)));
    return r.every(Boolean);
  }

  // --- rajzolás
  function drawCover(ctx, img, x, y, w, h) {
    const iw = img.width, ih = img.height, s = Math.max(w / iw, h / ih);
    const sw = w / s, sh = h / s;
    ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
  }
  function drawPhotoEl(ctx, el, img, editor) {
    const w = el.w, h = el.h, r = Math.min(w, h) * (el.radius || 0) / 100;
    const path = () => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, r); else ctx.rect(-w / 2, -h / 2, w, h); };
    ctx.save(); path(); ctx.clip();
    if (img) drawCover(ctx, img, -w / 2, -h / 2, w, h);
    else {
      const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
      g.addColorStop(0, ['#8ec5fc', '#f6d365', '#a1c4fd', '#fbc2eb'][el.slot % 4]); g.addColorStop(1, '#6b6b78');
      ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h);
      const m = Math.min(w, h);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.beginPath(); ctx.arc(0, -m * .08, m * .16, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, m * .45, m * .32, m * .28, 0, 0, Math.PI * 2); ctx.fill();
    }
    if (el.border > 0) { path(); ctx.lineWidth = el.border * 2; ctx.strokeStyle = el.borderColor; ctx.stroke(); }
    ctx.restore();
    if (editor) {
      const rad = Math.max(18, Math.min(60, Math.min(w, h) * .09));
      ctx.fillStyle = 'rgba(255,90,95,.92)';
      ctx.beginPath(); ctx.arc(-w / 2 + rad * 1.4, -h / 2 + rad * 1.4, rad, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `700 ${rad * 1.1}px "Segoe UI", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(el.slot + 1), -w / 2 + rad * 1.4, -h / 2 + rad * 1.45);
    }
  }
  function drawTextEl(ctx, el) {
    const lines = String(el.text || ' ').replace(/\{datum\}/gi, new Date().toLocaleDateString('hu-HU')).split('\n');
    ctx.font = `${el.italic ? 'italic ' : ''}${el.bold ? 700 : 400} ${el.size}px ${el.font}`;
    const lh = el.size * 1.2;
    let mw = 0; for (const l of lines) mw = Math.max(mw, ctx.measureText(l).width);
    const w = Math.max(mw, el.size * .5) + el.size * .3, h = lines.length * lh + el.size * .1;
    el._w = w; el._h = h;
    ctx.textBaseline = 'middle'; ctx.textAlign = el.align || 'center';
    const x = el.align === 'left' ? -w / 2 + el.size * .15 : el.align === 'right' ? w / 2 - el.size * .15 : 0;
    if (el.shadow) { ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = el.size * .15; ctx.shadowOffsetY = el.size * .06; }
    lines.forEach((l, i) => {
      const y = -h / 2 + el.size * .05 + lh * (i + .5);
      if (el.strokeW > 0) { ctx.lineJoin = 'round'; ctx.lineWidth = el.strokeW * 2; ctx.strokeStyle = el.stroke; ctx.strokeText(l, x, y); }
      ctx.fillStyle = el.color; ctx.fillText(l, x, y);
    });
  }
  function renderDesign(ctx, layout, d, shotFor, editor, ASSETS) {
    const [W, H] = SIZE[layout];
    ctx.fillStyle = d.bg || '#ffffff'; ctx.fillRect(0, 0, W, H);
    const bi = d.bgAsset && ASSETS[d.bgAsset];
    if (bi) drawCover(ctx, bi, 0, 0, W, H);
    for (const el of d.elements) {
      ctx.save();
      ctx.translate(el.cx, el.cy); ctx.rotate((el.rot || 0) * Math.PI / 180);
      ctx.globalAlpha = el.opacity == null ? 1 : el.opacity / 100;
      if (el.type === 'photo') drawPhotoEl(ctx, el, shotFor(el.slot), editor);
      else if (el.type === 'text') drawTextEl(ctx, el);
      else if (el.type === 'emoji') {
        ctx.font = `${el.h * .82}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(el.char, 0, el.h * .04);
      } else if (el.type === 'image') {
        const im = ASSETS[el.asset]; if (im) ctx.drawImage(im, -el.w / 2, -el.h / 2, el.w, el.h);
      }
      ctx.restore();
    }
  }
  /** A kész, nyomtatható kép; shots: a felvételek (vászon vagy kép), hiányzónál mintarajz. */
  function compose(layout, design, shots, assets) {
    const [W, H] = SIZE[layout];
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    renderDesign(c.getContext('2d'), layout, design, (i) => shots[i] || null, false, assets);
    if (W !== 600) return c; // csík: két példány egymás mellett
    const out = document.createElement('canvas'); out.width = W * 2; out.height = H;
    const ctx = out.getContext('2d');
    ctx.drawImage(c, 0, 0); ctx.drawImage(c, W, 0);
    ctx.strokeStyle = 'rgba(128,128,128,.35)'; ctx.setLineDash([12, 12]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W, H); ctx.stroke();
    return out;
  }

  // --- hangeffektek: a böngésző állítja elő, nincs hangfájl
  const VOL = { ki: 0, halk: 0.25, kozepes: 0.6, hangos: 1 };
  function tone(ctx, out, f, at, len, peak, type = 'sine') {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + len + 0.02);
  }
  /** Rövid, szűrt zajlöket: a fényképezőgép zárjának kattanása. */
  function click(ctx, out, at, len, freq, peak) {
    const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8; g.gain.value = peak;
    s.connect(f); f.connect(g); g.connect(out); s.start(at);
  }
  const SOUNDS = {
    tap: (c, o, t) => tone(c, o, 660, t, 0.09, 0.3),
    tick: (c, o, t) => tone(c, o, 880, t, 0.14, 0.5),
    last: (c, o, t) => tone(c, o, 1320, t, 0.3, 0.5), // az utolsó másodperc magasabb: most mosolyogj
    shutter: (c, o, t) => { click(c, o, t, 0.05, 3200, 0.9); click(c, o, t + 0.09, 0.08, 1800, 0.9); },
    done: (c, o, t) => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, o, f, t + i * 0.11, i === 3 ? 0.6 : 0.22, 0.35, 'triangle')),
    cancel: (c, o, t) => { tone(c, o, 440, t, 0.14, 0.3); tone(c, o, 330, t + 0.12, 0.2, 0.3); },
  };
  /** Egy hang lejátszása a megadott AudioContexten (a tesztben OfflineAudioContexten). */
  function soundOn(ctx, name, level, at = 0) {
    const g = ctx.createGain(); g.gain.value = VOL[level] || 0; g.connect(ctx.destination);
    SOUNDS[name](ctx, g, ctx.currentTime + at);
  }
  let actx = null;
  /** Hang a hangszórón. A böngésző csak koppintás vagy billentyű után enged hangot; ha nem megy, csendben kimarad. */
  function play(name, level, at) {
    if (!VOL[level]) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!actx) actx = new AC();
      if (actx.state !== 'running') actx.resume().catch(() => {});
      soundOn(actx, name, level, at);
    } catch (_) {}
  }
  return { soundOn, play, PAPERS, setCustom, SIZE, SHOTS, PAGE, NAMES, LAYOUTS, FONTS, EMOJIS, clone, uid, defaultPhotos, textEl, defaultDesign, fullDesigns, loadImg, loadAssets, renderDesign, compose };
})();
