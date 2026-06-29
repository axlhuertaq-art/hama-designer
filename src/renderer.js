'use strict';

/* ============================================================
   Estado
   ============================================================ */
const state = {
  cols: 29,
  rows: 29,
  cell: 16,             // px lógicos por celda en pantalla
  board: '#232329',     // color del tablero (mat)
  grid: new Array(29 * 29).fill(null),
  tool: 'pencil',
  hsv: { h: 4, s: 73, v: 91 },   // color actual
  recents: [],
  history: [],
  future: [],
  painting: false,
  lastIdx: -1,
  view: 'beads',
  ref: { src: null, opacity: 0.4, visible: true, fit: 'contain' }
};
const MAX_RECENTS = 16;
const MIN_CELL = 8, MAX_CELL = 40;

/* ============================================================
   Utilidades de color
   ============================================================ */
function hsvToRgb(h, s, v) {
  s /= 100; v /= 100;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60)       [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else              [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s: s * 100, v: max * 100 };
}
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
}
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const int = parseInt(m[1], 16);
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
}
function currentHex() {
  const [r, g, b] = hsvToRgb(state.hsv.h, state.hsv.s, state.hsv.v);
  return rgbToHex(r, g, b);
}
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
function mix(hex, target, amt) {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(
    Math.round(r + (target[0] - r) * amt),
    Math.round(g + (target[1] - g) * amt),
    Math.round(b + (target[2] - b) * amt)
  );
}
// color de los huecos del pegboard, derivado del color del tablero
function pegLineColor() {
  return luminance(state.board) < 0.5
    ? mix(state.board, [255, 255, 255], 0.20)
    : mix(state.board, [0, 0, 0], 0.16);
}

/* ============================================================
   Catálogo de cuentas + matcher de cuenta más cercana
   ============================================================ */
const BEADS = (window.BEAD_CATALOG || []).map(b => ({ ...b, rgb: hexToRgb(b.hex) }));
const beadByHex = new Map(BEADS.map(b => [b.hex.toUpperCase(), b]));
const nearestCache = new Map();
function nearestBead(hex) {
  if (!BEADS.length) return null;
  const key = hex.toUpperCase();
  if (nearestCache.has(key)) return nearestCache.get(key);
  const exact = beadByHex.get(key);
  let res;
  if (exact) {
    res = { bead: exact, exact: true, dist: 0 };
  } else {
    const [r, g, b] = hexToRgb(hex);
    let best = null, bd = Infinity;
    for (const p of BEADS) {
      const dr = r - p.rgb[0], dg = g - p.rgb[1], db = b - p.rgb[2];
      const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11; // distancia ponderada por luma
      if (d < bd) { bd = d; best = p; }
    }
    res = { bead: best, exact: false, dist: Math.sqrt(bd) };
  }
  nearestCache.set(key, res);
  return res;
}

/* ============================================================
   Referencias DOM
   ============================================================ */
const board = document.getElementById('board');
const bctx = board.getContext('2d');
const overlay = document.getElementById('overlay');
const octx = overlay.getContext('2d');
const refimg = document.getElementById('refimg');
const wheel = document.getElementById('wheel');
const wctx = wheel.getContext('2d');
const wheelCursor = document.getElementById('wheel-cursor');
const wcctx = wheelCursor.getContext('2d');

const $ = (id) => document.getElementById(id);

/* ============================================================
   i18n — idioma de la interfaz
   ============================================================ */
const I18N = window.I18N || {};
const LANGS = window.I18N_LANGS || [{ code: 'es', label: 'Español' }];
let curLang = 'es';
function t(key) {
  const d = I18N[curLang] || {};
  if (key in d) return d[key];
  const en = I18N.en || {};
  if (key in en) return en[key];
  const es = I18N.es || {};
  return (key in es) ? es[key] : key;
}
function detectLang() {
  try { const s = localStorage.getItem('hama-lang'); if (s && I18N[s]) return s; } catch (e) {}
  const n = (navigator.language || 'en').slice(0, 2).toLowerCase();
  return I18N[n] ? n : 'en';
}
function applyLang(code) {
  curLang = I18N[code] ? code : 'en';
  try { localStorage.setItem('hama-lang', curLang); } catch (e) {}
  document.documentElement.lang = curLang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  const sel = $('lang-select'); if (sel) sel.value = curLang;
  // refrescar textos generados por JS
  applyRefStyle();
  if ($('bead-search')) renderBeadList($('bead-search').value);
  updateTally();
}
function initLangSelect() {
  const sel = $('lang-select');
  if (!sel) return;
  sel.innerHTML = '';
  for (const l of LANGS) {
    const o = document.createElement('option');
    o.value = l.code; o.textContent = l.label;
    sel.appendChild(o);
  }
  sel.addEventListener('change', (e) => applyLang(e.target.value));
}

/* ============================================================
   Estado de selección / capa flotante
   ============================================================ */
const sel = {
  rect: null,        // selección fija: { x, y, w, h }
  floating: null,    // capa flotante: { cells, w, h, x, y, origin, fromBoard, replace }
  clipboard: null,   // { cells, w, h }
  marqueeing: false,
  marqueeStart: null,
  dragging: false,
  dragOffset: { x: 0, y: 0 },
  hover: { x: 0, y: 0 },
  shift: false,
  dashOffset: 0,
  antTimer: null
};

/* ============================================================
   Cuadrícula / tablero
   ============================================================ */
function resizeBoard() {
  const dpr = window.devicePixelRatio || 1;
  const w = state.cols * state.cell;
  const h = state.rows * state.cell;
  for (const cv of [board, overlay]) {
    cv.width = w * dpr;
    cv.height = h * dpr;
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
  }
  bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBoard();
  drawOverlay();
}

function drawBoard() {
  if (state.view === 'chart') return drawBoardChart();
  const c = state.cell;
  const matLine = pegLineColor();
  bctx.clearRect(0, 0, board.width, board.height);

  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      const cx = x * c + c / 2;
      const cy = y * c + c / 2;
      const color = state.grid[y * state.cols + x];

      if (color) {
        drawBead(bctx, cx, cy, c, color);
      } else {
        // hueco de pegboard vacío
        bctx.beginPath();
        bctx.arc(cx, cy, Math.max(1.2, c * 0.12), 0, Math.PI * 2);
        bctx.fillStyle = matLine;
        bctx.fill();
      }
    }
  }
}

function drawBoardChart() {
  const c = state.cell;
  bctx.clearRect(0, 0, board.width, board.height);
  const showText = c >= 13;
  bctx.font = `${Math.max(6, Math.floor(c * 0.34))}px ui-monospace, "SF Mono", Consolas, monospace`;
  bctx.textAlign = 'center';
  bctx.textBaseline = 'middle';
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      const px = x * c, py = y * c;
      const col = state.grid[y * state.cols + x];
      if (col) {
        bctx.fillStyle = col;
        bctx.fillRect(px, py, c, c);
        if (showText) {
          const m = nearestBead(col);
          if (m) {
            bctx.fillStyle = luminance(col) < 0.5 ? '#fff' : '#1a1a1a';
            bctx.fillText(m.bead.code.replace(/^[A-Z]/, ''), px + c / 2, py + c / 2 + 1);
          }
        }
      }
      bctx.strokeStyle = 'rgba(0,0,0,.18)';
      bctx.lineWidth = 1;
      bctx.strokeRect(px + .5, py + .5, c, c);
    }
  }
}

function drawBead(ctx, cx, cy, c, color) {
  const outer = c * 0.46;
  const hole = c * 0.17;
  // cuerpo
  ctx.beginPath();
  ctx.arc(cx, cy, outer, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  // contorno sutil para definir la cuenta
  ctx.lineWidth = Math.max(0.5, c * 0.04);
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.stroke();
  // brillo plástico
  ctx.beginPath();
  ctx.arc(cx - outer * 0.28, cy - outer * 0.28, outer * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fill();
  // agujero central
  ctx.beginPath();
  ctx.arc(cx, cy, hole, 0, Math.PI * 2);
  ctx.fillStyle = state.board;
  ctx.fill();
}

function cellFromEvent(evt) {
  const rect = board.getBoundingClientRect();
  const x = Math.floor((evt.clientX - rect.left) / state.cell);
  const y = Math.floor((evt.clientY - rect.top) / state.cell);
  if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) return null;
  return { x, y, idx: y * state.cols + x };
}
// celda recortada al tablero (para arrastrar aunque el puntero se salga)
function cellClamped(evt) {
  const rect = board.getBoundingClientRect();
  let x = Math.floor((evt.clientX - rect.left) / state.cell);
  let y = Math.floor((evt.clientY - rect.top) / state.cell);
  x = Math.max(0, Math.min(state.cols - 1, x));
  y = Math.max(0, Math.min(state.rows - 1, y));
  return { x, y };
}

/* ============================================================
   Selección: overlay, marquee animado y operaciones
   ============================================================ */
function inRect(cx, cy, r) {
  return r && cx >= r.x && cx < r.x + r.w && cy >= r.y && cy < r.y + r.h;
}
function clampFloatPos(x, y, w, h) {
  return {
    x: Math.max(0, Math.min(state.cols - w, x)),
    y: Math.max(0, Math.min(state.rows - h, y))
  };
}
function extractRegion(x, y, w, h) {
  const cells = new Array(w * h).fill(null);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const gx = x + i, gy = y + j;
      if (gx >= 0 && gy >= 0 && gx < state.cols && gy < state.rows)
        cells[j * w + i] = state.grid[gy * state.cols + gx];
    }
  return { cells, w, h };
}

function drawOverlay() {
  octx.clearRect(0, 0, overlay.width, overlay.height);
  const c = state.cell;

  // capa flotante
  const f = sel.floating;
  if (f) {
    for (let j = 0; j < f.h; j++)
      for (let i = 0; i < f.w; i++) {
        const col = f.cells[j * f.w + i];
        if (!col) continue;
        const cx = (f.x + i) * c + c / 2;
        const cy = (f.y + j) * c + c / 2;
        drawBead(octx, cx, cy, c, col);
      }
    drawDashedRect(f.x, f.y, f.w, f.h, '#fff', '#1c6e8c', false);
  }

  // selección fija (solo si no hay flotante)
  if (sel.rect && !f) {
    drawDashedRect(sel.rect.x, sel.rect.y, sel.rect.w, sel.rect.h, '#fff', '#222', true);
  }
}

function drawDashedRect(x, y, w, h, c1, c2, animate) {
  const c = state.cell;
  const px = x * c, py = y * c, pw = w * c, ph = h * c;
  octx.lineWidth = 1.5;
  // capa base oscura continua
  octx.setLineDash([]);
  octx.strokeStyle = 'rgba(0,0,0,.35)';
  octx.strokeRect(px + .5, py + .5, pw - 1, ph - 1);
  // hormigas marchantes
  octx.setLineDash([5, 4]);
  octx.lineDashOffset = animate ? -sel.dashOffset : 0;
  octx.strokeStyle = c1;
  octx.strokeRect(px + .5, py + .5, pw - 1, ph - 1);
  octx.setLineDash([]);
}

function ensureOverlayLoop() {
  const active = sel.rect || sel.floating;
  if (active && !sel.antTimer) {
    sel.antTimer = setInterval(() => {
      sel.dashOffset = (sel.dashOffset + 1) % 9;
      drawOverlay();
    }, 90);
  } else if (!active && sel.antTimer) {
    clearInterval(sel.antTimer);
    sel.antTimer = null;
  }
  drawOverlay();
}

// --- operaciones ---
function liftSelection() {
  const r = sel.rect;
  if (!r) return;
  snapshot();
  const reg = extractRegion(r.x, r.y, r.w, r.h);
  for (let j = 0; j < r.h; j++)
    for (let i = 0; i < r.w; i++) {
      const gx = r.x + i, gy = r.y + j;
      if (gx < state.cols && gy < state.rows) state.grid[gy * state.cols + gx] = null;
    }
  sel.floating = { cells: reg.cells, w: r.w, h: r.h, x: r.x, y: r.y,
                   origin: { x: r.x, y: r.y }, fromBoard: true };
  sel.rect = null;
  drawBoard(); updateTally();
}

function stampFloating() {
  const f = sel.floating;
  if (!f) return;
  if (!f.fromBoard) snapshot(); // los movimientos ya hicieron snapshot al levantar
  const replace = f.replace || sel.shift;
  for (let j = 0; j < f.h; j++)
    for (let i = 0; i < f.w; i++) {
      const gx = f.x + i, gy = f.y + j;
      if (gx < 0 || gy < 0 || gx >= state.cols || gy >= state.rows) continue; // recorte
      const col = f.cells[j * f.w + i];
      if (replace) state.grid[gy * state.cols + gx] = col;
      else if (col !== null) state.grid[gy * state.cols + gx] = col;
    }
  sel.rect = { x: f.x, y: f.y, w: f.w, h: f.h };
  sel.floating = null;
  drawBoard(); updateTally(); ensureOverlayLoop();
}

function cancelFloating() {
  const f = sel.floating;
  if (!f) return;
  if (f.fromBoard) {
    // devolver al origen (sin nuevo snapshot: ya estamos en el estado previo al levantar)
    for (let j = 0; j < f.h; j++)
      for (let i = 0; i < f.w; i++) {
        const col = f.cells[j * f.w + i];
        if (col === null) continue;
        const gx = f.origin.x + i, gy = f.origin.y + j;
        if (gx < state.cols && gy < state.rows) state.grid[gy * state.cols + gx] = col;
      }
  }
  sel.floating = null;
  drawBoard(); updateTally(); ensureOverlayLoop();
}

function copySelection() {
  if (!sel.rect) return;
  const r = sel.rect;
  sel.clipboard = extractRegion(r.x, r.y, r.w, r.h);
}
function cutSelection() {
  if (!sel.rect) return;
  const r = sel.rect;
  snapshot();
  sel.clipboard = extractRegion(r.x, r.y, r.w, r.h);
  for (let j = 0; j < r.h; j++)
    for (let i = 0; i < r.w; i++) {
      const gx = r.x + i, gy = r.y + j;
      if (gx < state.cols && gy < state.rows) state.grid[gy * state.cols + gx] = null;
    }
  sel.rect = null;
  drawBoard(); updateTally(); ensureOverlayLoop();
}
function pasteClipboard() {
  if (!sel.clipboard) return;
  if (sel.floating) stampFloating();
  if (state.tool !== 'select') setTool('select');
  const cb = sel.clipboard;
  const pos = clampFloatPos(sel.hover.x, sel.hover.y, cb.w, cb.h);
  sel.floating = { cells: cb.cells.slice(), w: cb.w, h: cb.h, x: pos.x, y: pos.y,
                   origin: null, fromBoard: false };
  ensureOverlayLoop();
}
function deleteSelection() {
  if (!sel.rect || sel.floating) return;
  const r = sel.rect;
  snapshot();
  for (let j = 0; j < r.h; j++)
    for (let i = 0; i < r.w; i++) {
      const gx = r.x + i, gy = r.y + j;
      if (gx < state.cols && gy < state.rows) state.grid[gy * state.cols + gx] = null;
    }
  drawBoard(); updateTally();
}

/* ============================================================
   Historial (deshacer / rehacer)
   ============================================================ */
function snapshot() {
  state.history.push(state.grid.slice());
  if (state.history.length > 120) state.history.shift();
  state.future.length = 0;
}
function undo() {
  if (!state.history.length) return;
  state.future.push(state.grid.slice());
  state.grid = state.history.pop();
  sel.floating = null; sel.rect = null;
  drawBoard(); updateTally(); ensureOverlayLoop();
}
function redo() {
  if (!state.future.length) return;
  state.history.push(state.grid.slice());
  state.grid = state.future.pop();
  sel.floating = null; sel.rect = null;
  drawBoard(); updateTally(); ensureOverlayLoop();
}

/* ============================================================
   Herramientas
   ============================================================ */
function applyToolAt(cell, isStrokeStart) {
  if (!cell) return;
  const { idx } = cell;

  switch (state.tool) {
    case 'pencil': {
      if (state.grid[idx] === currentHex()) return;
      state.grid[idx] = currentHex();
      pushRecent(currentHex());
      drawBoard(); updateTally();
      break;
    }
    case 'eraser': {
      if (state.grid[idx] === null) return;
      state.grid[idx] = null;
      drawBoard(); updateTally();
      break;
    }
    case 'fill': {
      if (!isStrokeStart) return; // el relleno es de un solo clic
      floodFill(cell.x, cell.y, currentHex());
      pushRecent(currentHex());
      drawBoard(); updateTally();
      break;
    }
    case 'picker': {
      const col = state.grid[idx];
      if (col) {
        const rgb = hexToRgb(col);
        setHsv(rgbToHsv(rgb[0], rgb[1], rgb[2]), true);
        setTool('pencil'); // tras pipetear, vuelve a pintar
      }
      break;
    }
  }
}

function floodFill(sx, sy, newColor) {
  const target = state.grid[sy * state.cols + sx];
  if (target === newColor) return;
  const stack = [[sx, sy]];
  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) continue;
    const i = y * state.cols + x;
    if (state.grid[i] !== target) continue;
    state.grid[i] = newColor;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
}

/* ============================================================
   Rueda cromática (HSV)
   ============================================================ */
const WHEEL = 240, WR = WHEEL / 2;
function drawWheel() {
  const img = wctx.createImageData(WHEEL, WHEEL);
  const data = img.data;
  const v = state.hsv.v;
  for (let y = 0; y < WHEEL; y++) {
    for (let x = 0; x < WHEEL; x++) {
      const dx = x - WR, dy = y - WR;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const i = (y * WHEEL + x) * 4;
      if (dist > WR) { data[i + 3] = 0; continue; }
      let h = Math.atan2(dy, dx) * 180 / Math.PI;
      if (h < 0) h += 360;
      const s = Math.min(100, (dist / WR) * 100);
      const [r, g, b] = hsvToRgb(h, s, v);
      data[i] = r; data[i + 1] = g; data[i + 2] = b;
      // antialias del borde
      data[i + 3] = dist > WR - 1 ? Math.round((WR - dist) * 255) : 255;
    }
  }
  wctx.putImageData(img, 0, 0);
  drawWheelCursor();
}

function drawWheelCursor() {
  wcctx.clearRect(0, 0, WHEEL, WHEEL);
  const ang = state.hsv.h * Math.PI / 180;
  const rad = (state.hsv.s / 100) * WR;
  const cx = WR + Math.cos(ang) * rad;
  const cy = WR + Math.sin(ang) * rad;
  wcctx.beginPath();
  wcctx.arc(cx, cy, 7, 0, Math.PI * 2);
  wcctx.lineWidth = 2;
  wcctx.strokeStyle = '#fff';
  wcctx.stroke();
  wcctx.lineWidth = 1;
  wcctx.strokeStyle = 'rgba(0,0,0,.5)';
  wcctx.stroke();
}

function wheelPick(evt) {
  const rect = wheel.getBoundingClientRect();
  const x = (evt.clientX - rect.left) * (WHEEL / rect.width) - WR;
  const y = (evt.clientY - rect.top) * (WHEEL / rect.height) - WR;
  let h = Math.atan2(y, x) * 180 / Math.PI;
  if (h < 0) h += 360;
  const s = Math.min(100, (Math.sqrt(x * x + y * y) / WR) * 100);
  setHsv({ h, s, v: state.hsv.v }, false);
}

/* ============================================================
   Sincronización del color en la UI
   ============================================================ */
function setHsv(hsv, redrawWheel) {
  state.hsv = { h: hsv.h, s: hsv.s, v: hsv.v };
  const [r, g, b] = hsvToRgb(hsv.h, hsv.s, hsv.v);
  const hex = rgbToHex(r, g, b);

  $('current-swatch').style.background = hex;
  $('hex-input').value = hex;
  $('rgb-readout').textContent = `rgb(${r}, ${g}, ${b})`;
  $('value-range').value = Math.round(hsv.v);

  // gradiente del slider de brillo con el matiz puro actual
  const [pr, pg, pb] = hsvToRgb(hsv.h, hsv.s, 100);
  document.documentElement.style.setProperty('--swatch-pure', rgbToHex(pr, pg, pb));

  updateBeadLabel(hex);
  highlightPaletteActive(hex);

  if (redrawWheel) drawWheel();
  else drawWheelCursor();
}

function updateBeadLabel(hex) {
  const label = $('bead-label');
  if (!label) return;
  const m = nearestBead(hex);
  if (!m) { label.textContent = '—'; return; }
  const prefix = m.exact ? '' : '<span class="bl-approx">≈ </span>';
  label.innerHTML = `${prefix}<span class="bl-code">${m.bead.code}</span> · ${m.bead.name}`;
}
function highlightPaletteActive(hex) {
  const cur = hex.toUpperCase();
  document.querySelectorAll('.bead-row').forEach(r =>
    r.classList.toggle('is-active', r.dataset.hex === cur));
}

/* ============================================================
   Recientes
   ============================================================ */
function pushRecent(hex) {
  const i = state.recents.indexOf(hex);
  if (i !== -1) state.recents.splice(i, 1);
  state.recents.unshift(hex);
  if (state.recents.length > MAX_RECENTS) state.recents.pop();
  renderRecents();
}
function renderRecents() {
  const wrap = $('recents');
  wrap.innerHTML = '';
  state.recents.forEach(hex => {
    const chip = document.createElement('div');
    chip.className = 'chip';
    chip.style.background = hex;
    chip.title = hex;
    chip.addEventListener('click', () => {
      const rgb = hexToRgb(hex);
      setHsv(rgbToHsv(rgb[0], rgb[1], rgb[2]), true);
    });
    wrap.appendChild(chip);
  });
}

/* ============================================================
   Conteo de cuentas
   ============================================================ */
function updateTally() {
  const counts = new Map();
  for (const c of state.grid) if (c) counts.set(c, (counts.get(c) || 0) + 1);

  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  $('tally-total').textContent = total;

  const list = $('tally-list');
  if (counts.size === 0) {
    list.innerHTML = `<div class="tally-empty">${t('tally_empty')}</div>`;
    return;
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  list.innerHTML = '';
  for (const [hex, n] of sorted) {
    const m = nearestBead(hex);
    const code = m ? (m.exact ? m.bead.code : '≈' + m.bead.code) : hex;
    const name = m ? m.bead.name : '';
    const row = document.createElement('div');
    row.className = 'tally-row';
    row.title = t('tally_row_t');
    row.innerHTML =
      `<span class="dot" style="background:${hex}"></span>` +
      `<span class="name"><span class="mono">${code}</span> ${name}</span>` +
      `<button class="replace-btn" title="${t('replace_t')}">⇄</button>` +
      `<span class="count">${n}</span>`;
    row.addEventListener('click', () => {
      const rgb = hexToRgb(hex);
      setHsv(rgbToHsv(rgb[0], rgb[1], rgb[2]), true);
    });
    row.querySelector('.replace-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      replaceColor(hex, currentHex());
    });
    list.appendChild(row);
  }
}

/* ============================================================
   Paleta de cuentas (búsqueda) / flip / reemplazar color
   ============================================================ */
function renderBeadList(filter) {
  const wrap = $('bead-list');
  if (!wrap) return;
  const f = (filter || '').trim().toLowerCase();
  const items = BEADS.filter(b =>
    !f || b.code.toLowerCase().includes(f) || b.name.toLowerCase().includes(f));
  if (!items.length) { wrap.innerHTML = `<div class="bead-empty">${t('bead_empty')}</div>`; return; }
  const cur = currentHex().toUpperCase();
  wrap.innerHTML = '';
  for (const b of items) {
    const row = document.createElement('div');
    row.className = 'bead-row' + (b.hex.toUpperCase() === cur ? ' is-active' : '');
    row.dataset.hex = b.hex.toUpperCase();
    row.innerHTML =
      `<span class="dot" style="background:${b.hex}"></span>` +
      `<span class="bead-code">${b.code}</span>` +
      `<span class="bead-name">${b.name}</span>`;
    row.addEventListener('click', () => {
      const rgb = hexToRgb(b.hex);
      setHsv(rgbToHsv(rgb[0], rgb[1], rgb[2]), true);
    });
    wrap.appendChild(row);
  }
}
function setPane(pane) {
  document.querySelectorAll('.pane-tab').forEach(t =>
    t.classList.toggle('is-active', t.dataset.pane === pane));
  $('pane-wheel').hidden = pane !== 'wheel';
  $('pane-palette').hidden = pane !== 'palette';
  if (pane === 'palette') renderBeadList($('bead-search').value);
}
function setView(v) {
  state.view = v;
  document.querySelectorAll('.vt-tab').forEach(t =>
    t.classList.toggle('is-active', t.dataset.view === v));
  drawBoard();
}
function replaceColor(from, to) {
  if (from === to) return;
  snapshot();
  for (let i = 0; i < state.grid.length; i++) if (state.grid[i] === from) state.grid[i] = to;
  pushRecent(to);
  drawBoard(); updateTally();
}
function flipH() {
  snapshot();
  const { cols, rows } = state, g = state.grid, o = new Array(cols * rows).fill(null);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) o[y * cols + (cols - 1 - x)] = g[y * cols + x];
  state.grid = o; sel.rect = null; sel.floating = null;
  drawBoard(); updateTally(); ensureOverlayLoop();
}
function flipV() {
  snapshot();
  const { cols, rows } = state, g = state.grid, o = new Array(cols * rows).fill(null);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) o[(rows - 1 - y) * cols + x] = g[y * cols + x];
  state.grid = o; sel.rect = null; sel.floating = null;
  drawBoard(); updateTally(); ensureOverlayLoop();
}

/* ============================================================
   Selección de herramienta / tamaño / zoom
   ============================================================ */
function setTool(tool) {
  // al abandonar la herramienta de selección, confirmar lo que esté flotando
  if (state.tool === 'select' && tool !== 'select') {
    if (sel.floating) stampFloating();
    sel.rect = null;
    ensureOverlayLoop();
  }
  state.tool = tool;
  document.querySelectorAll('.tool[data-tool]').forEach(b =>
    b.classList.toggle('is-active', b.dataset.tool === tool));
  board.style.cursor =
    tool === 'picker' ? 'copy' : tool === 'select' ? 'default' : 'crosshair';
}

function setSize(cols, rows, keep) {
  cols = Math.max(2, Math.min(200, cols | 0));
  rows = Math.max(2, Math.min(200, rows | 0));
  const old = state.grid, oc = state.cols, orr = state.rows;
  const next = new Array(cols * rows).fill(null);
  if (keep) {
    for (let y = 0; y < Math.min(rows, orr); y++)
      for (let x = 0; x < Math.min(cols, oc); x++)
        next[y * cols + x] = old[y * oc + x];
  }
  state.cols = cols; state.rows = rows; state.grid = next;
  state.history.length = 0; state.future.length = 0;
  resizeBoard(); updateTally();
}

function setZoom(cell) {
  state.cell = Math.max(MIN_CELL, Math.min(MAX_CELL, cell));
  $('zoom-label').textContent = state.cell + 'px';
  resizeBoard();
}

function setBoardColor(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return;
  state.board = rgbToHex(rgb[0], rgb[1], rgb[2]);
  document.documentElement.style.setProperty('--mat', state.board);
  $('board-color').value = state.board.toLowerCase();
  document.querySelectorAll('.board-chip').forEach(ch =>
    ch.classList.toggle('is-active', ch.dataset.board.toUpperCase() === state.board));
  drawBoard();
}

/* ============================================================
   Imagen de referencia (trazado)
   ============================================================ */
function applyRefStyle() {
  const r = state.ref;
  const has = !!r.src;
  $('ref-active').hidden = !has;
  refimg.hidden = !has;
  if (has) {
    if (refimg.getAttribute('src') !== r.src) refimg.src = r.src;
    refimg.style.opacity = r.visible ? String(r.opacity) : '0';
    refimg.classList.toggle('fit-stretch', r.fit === 'stretch');
  }
  $('ref-opacity').value = Math.round(r.opacity * 100);
  $('ref-fit').textContent = r.fit === 'stretch' ? t('ref_stretch') : t('ref_contain');
  $('ref-toggle').classList.toggle('is-off', !r.visible);
}
function setRefSrc(dataURL) {
  state.ref.src = dataURL;
  state.ref.visible = true;
  applyRefStyle();
}
function clearRef() {
  state.ref.src = null;
  refimg.removeAttribute('src');
  applyRefStyle();
}
function loadRefFromFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = () => setRefSrc(reader.result);
  reader.readAsDataURL(file);
}

/* ============================================================
   Guardar / abrir / exportar
   ============================================================ */
function projectPayload() {
  return {
    format: 'hama-designer',
    version: 1,
    cols: state.cols,
    rows: state.rows,
    board: state.board,
    grid: state.grid,
    recents: state.recents,
    ref: state.ref.src ? state.ref : null
  };
}

async function saveProject() {
  if (!window.api) return;
  if (sel.floating) stampFloating(); // no perder lo que esté flotando
  await window.api.saveProject(projectPayload());
}
async function openProject() {
  if (!window.api) return;
  const res = await window.api.openProject();
  if (res && res.ok && res.data && res.data.grid) {
    const d = res.data;
    state.cols = d.cols; state.rows = d.rows;
    state.grid = d.grid.slice();
    state.recents = Array.isArray(d.recents) ? d.recents : [];
    if (d.board) setBoardColor(d.board);
    state.ref = (d.ref && d.ref.src)
      ? { src: d.ref.src, opacity: d.ref.opacity ?? 0.4, visible: d.ref.visible !== false, fit: d.ref.fit || 'contain' }
      : { src: null, opacity: 0.4, visible: true, fit: 'contain' };
    applyRefStyle();
    sel.rect = null; sel.floating = null;
    state.history.length = 0; state.future.length = 0;
    renderRecents(); resizeBoard(); updateTally(); ensureOverlayLoop();
  }
}

/* ============================================================
   Exportar PNG (cuadrícula / hama beads / pixel art)
   ============================================================ */
const exportOpts = { mode: 'grid', transparent: false, cell: 24 };
const CELL_DEFAULT = { grid: 24, hama: 32, pixel: 16, chart: 28 };
const TRANSP_DEFAULT = { grid: false, hama: true, pixel: true, chart: false };

function drawBeadExport(o, cx, cy, c, color, transparent) {
  const outer = c * 0.46, hole = c * 0.17;
  o.beginPath(); o.arc(cx, cy, outer, 0, Math.PI * 2);
  o.fillStyle = color; o.fill();
  o.lineWidth = Math.max(0.5, c * 0.04);
  o.strokeStyle = 'rgba(0,0,0,0.22)'; o.stroke();
  o.beginPath();
  o.arc(cx - outer * 0.28, cy - outer * 0.28, outer * 0.34, 0, Math.PI * 2);
  o.fillStyle = 'rgba(255,255,255,0.22)'; o.fill();
  // agujero central
  if (transparent) {
    o.save();
    o.globalCompositeOperation = 'destination-out';
    o.fillStyle = '#000'; // opaco: borra el 100% del alpha en el agujero
    o.beginPath(); o.arc(cx, cy, hole, 0, Math.PI * 2); o.fill();
    o.restore();
  } else {
    o.beginPath(); o.arc(cx, cy, hole, 0, Math.PI * 2);
    o.fillStyle = state.board; o.fill();
  }
}

function renderExport({ mode, transparent, cell }) {
  const cols = state.cols, rows = state.rows;
  const gridded = mode === 'grid' || mode === 'chart';
  const pad = gridded ? cell : 0;
  const off = document.createElement('canvas');
  off.width = cols * cell + pad * 2;
  off.height = rows * cell + pad * 2;
  const o = off.getContext('2d');

  if (!transparent) {
    o.fillStyle = (mode === 'hama') ? state.board : '#ffffff';
    o.fillRect(0, 0, off.width, off.height);
  }

  if (mode === 'hama') {
    const matLine = pegLineColor();
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const col = state.grid[y * cols + x];
        const cx = x * cell + cell / 2, cy = y * cell + cell / 2;
        if (col) {
          drawBeadExport(o, cx, cy, cell, col, transparent);
        } else if (!transparent) {
          o.beginPath(); o.arc(cx, cy, Math.max(1.2, cell * 0.12), 0, Math.PI * 2);
          o.fillStyle = matLine; o.fill();
        }
      }
  } else {
    // grid / pixel / chart: cuadritos sólidos
    const isChart = mode === 'chart';
    if (isChart) {
      o.textAlign = 'center'; o.textBaseline = 'middle';
      o.font = `${Math.max(7, Math.floor(cell * 0.36))}px ui-monospace, "SF Mono", Consolas, monospace`;
    }
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const col = state.grid[y * cols + x];
        if (!col) continue;
        o.fillStyle = col;
        o.fillRect(pad + x * cell, pad + y * cell, cell, cell);
        if (isChart) {
          const m = nearestBead(col);
          if (m) {
            o.fillStyle = luminance(col) < 0.5 ? '#fff' : '#111';
            o.fillText(m.bead.code.replace(/^[A-Z]/, ''),
              pad + x * cell + cell / 2, pad + y * cell + cell / 2 + 1);
          }
        }
      }
    if (gridded) {
      o.strokeStyle = transparent ? 'rgba(0,0,0,.35)' : 'rgba(0,0,0,.18)';
      o.lineWidth = 1;
      for (let x = 0; x <= cols; x++) {
        o.beginPath();
        o.moveTo(pad + x * cell + .5, pad);
        o.lineTo(pad + x * cell + .5, pad + rows * cell);
        o.stroke();
      }
      for (let y = 0; y <= rows; y++) {
        o.beginPath();
        o.moveTo(pad, pad + y * cell + .5);
        o.lineTo(pad + cols * cell, pad + y * cell + .5);
        o.stroke();
      }
    }
  }
  return off;
}

// --- diálogo de exportación ---
function openExportModal() {
  applyExportMode(exportOpts.mode);
  $('export-modal').hidden = false;
}
function closeExportModal() { $('export-modal').hidden = true; }

function applyExportMode(mode) {
  exportOpts.mode = mode;
  exportOpts.cell = CELL_DEFAULT[mode];
  exportOpts.transparent = TRANSP_DEFAULT[mode];
  document.querySelectorAll('.export-mode').forEach(b =>
    b.classList.toggle('is-active', b.dataset.mode === mode));
  $('export-transparent').checked = exportOpts.transparent;
  $('export-cell').value = String(exportOpts.cell);
  updateExportDims();
}
function updateExportDims() {
  const pad = (exportOpts.mode === 'grid' || exportOpts.mode === 'chart') ? exportOpts.cell : 0;
  const w = state.cols * exportOpts.cell + pad * 2;
  const h = state.rows * exportOpts.cell + pad * 2;
  $('export-dims').textContent = `${w} × ${h} px`;
}
function doExport() {
  const canvas = renderExport(exportOpts);
  closeExportModal();
  if (window.api) window.api.exportPNG(canvas.toDataURL('image/png'));
}

/* ============================================================
   Eventos
   ============================================================ */
// --- tablero ---
function selectMouseDown(e) {
  const cc = cellClamped(e);
  const onBoard = cellFromEvent(e);

  if (sel.floating) {
    if (inRect(cc.x, cc.y, sel.floating)) {
      sel.dragging = true;
      sel.dragOffset = { x: cc.x - sel.floating.x, y: cc.y - sel.floating.y };
    } else {
      stampFloating(); // clic fuera => confirmar
    }
    return;
  }
  if (sel.rect && onBoard && inRect(onBoard.x, onBoard.y, sel.rect)) {
    liftSelection(); // presionar dentro de la selección => levantar y mover
    sel.dragging = true;
    sel.dragOffset = { x: onBoard.x - sel.floating.x, y: onBoard.y - sel.floating.y };
    return;
  }
  // iniciar marquee
  sel.marqueeing = true;
  sel.marqueeStart = cc;
  sel.rect = { x: cc.x, y: cc.y, w: 1, h: 1 };
  ensureOverlayLoop();
}

board.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (state.tool === 'select') { selectMouseDown(e); return; }

  const cell = cellFromEvent(e);
  if (!cell) return;
  if (state.tool !== 'picker') snapshot();
  state.painting = true;
  state.lastIdx = cell.idx;
  applyToolAt(cell, true);
});

board.addEventListener('mousemove', (e) => {
  const cell = cellFromEvent(e);
  $('hud-coords').textContent = cell ? `${cell.x + 1}, ${cell.y + 1}` : '—';

  if (state.tool === 'select') {
    const cc = cellClamped(e);
    sel.hover = cc;
    if (sel.marqueeing) {
      const sx = sel.marqueeStart.x, sy = sel.marqueeStart.y;
      sel.rect = {
        x: Math.min(sx, cc.x), y: Math.min(sy, cc.y),
        w: Math.abs(cc.x - sx) + 1, h: Math.abs(cc.y - sy) + 1
      };
      drawOverlay();
    } else if (sel.dragging && sel.floating) {
      const p = clampFloatPos(cc.x - sel.dragOffset.x, cc.y - sel.dragOffset.y,
                              sel.floating.w, sel.floating.h);
      sel.floating.x = p.x; sel.floating.y = p.y;
      drawOverlay();
    } else {
      const overFloat = sel.floating && inRect(cc.x, cc.y, sel.floating);
      const overSel = sel.rect && cell && inRect(cell.x, cell.y, sel.rect);
      board.style.cursor = (overFloat || overSel) ? 'move' : 'default';
    }
    return;
  }

  if (!state.painting || !cell || cell.idx === state.lastIdx) return;
  state.lastIdx = cell.idx;
  applyToolAt(cell, false);
});

window.addEventListener('mouseup', () => {
  state.painting = false; state.lastIdx = -1;
  if (sel.marqueeing) { sel.marqueeing = false; ensureOverlayLoop(); }
  sel.dragging = false;
});
board.addEventListener('mouseleave', () => { $('hud-coords').textContent = '—'; });

// zoom con rueda del ratón sobre el lienzo
$('stage').addEventListener('wheel', (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  setZoom(state.cell + (e.deltaY < 0 ? 2 : -2));
}, { passive: false });

// --- rueda cromática ---
let wheelDrag = false;
wheel.addEventListener('mousedown', (e) => { wheelDrag = true; wheelPick(e); });
window.addEventListener('mousemove', (e) => { if (wheelDrag) wheelPick(e); });
window.addEventListener('mouseup', () => { wheelDrag = false; });

$('value-range').addEventListener('input', (e) => {
  setHsv({ h: state.hsv.h, s: state.hsv.s, v: +e.target.value }, true);
});

$('hex-input').addEventListener('change', (e) => {
  const rgb = hexToRgb(e.target.value);
  if (rgb) setHsv(rgbToHsv(rgb[0], rgb[1], rgb[2]), true);
  else e.target.value = currentHex();
});

// --- herramientas ---
document.querySelectorAll('.tool[data-tool]').forEach(b =>
  b.addEventListener('click', () => setTool(b.dataset.tool)));

$('btn-clear').addEventListener('click', () => {
  snapshot();
  state.grid.fill(null);
  drawBoard(); updateTally();
});

// --- paleta / flip / vista ---
document.querySelectorAll('.pane-tab').forEach(t =>
  t.addEventListener('click', () => setPane(t.dataset.pane)));
$('bead-search').addEventListener('input', (e) => renderBeadList(e.target.value));
document.querySelectorAll('.vt-tab').forEach(t =>
  t.addEventListener('click', () => setView(t.dataset.view)));
$('btn-flip-h').addEventListener('click', flipH);
$('btn-flip-v').addEventListener('click', flipV);

// --- barra superior ---
$('btn-new').addEventListener('click', () => {
  snapshot();
  state.grid.fill(null);
  drawBoard(); updateTally();
});
$('btn-open').addEventListener('click', openProject);
$('btn-save').addEventListener('click', saveProject);
$('btn-export').addEventListener('click', openExportModal);

// --- diálogo de exportación ---
document.querySelectorAll('.export-mode').forEach(b =>
  b.addEventListener('click', () => applyExportMode(b.dataset.mode)));
$('export-transparent').addEventListener('change', (e) => {
  exportOpts.transparent = e.target.checked;
});
$('export-cell').addEventListener('change', (e) => {
  exportOpts.cell = +e.target.value;
  updateExportDims();
});
$('export-go').addEventListener('click', doExport);
$('export-cancel').addEventListener('click', closeExportModal);
$('export-modal').addEventListener('click', (e) => {
  if (e.target.id === 'export-modal') closeExportModal();
});
$('btn-undo').addEventListener('click', undo);
$('btn-redo').addEventListener('click', redo);

// --- tamaño de tablero ---
$('preset').addEventListener('change', (e) => {
  const v = e.target.value;
  const custom = $('custom-size');
  if (v === 'custom') { custom.hidden = false; return; }
  custom.hidden = true;
  const [c, r] = v.split('x').map(Number);
  $('in-cols').value = c; $('in-rows').value = r;
  setSize(c, r, false);
});
$('btn-apply-size').addEventListener('click', () => {
  setSize(+$('in-cols').value, +$('in-rows').value, true);
});

$('zoom-in').addEventListener('click', () => setZoom(state.cell + 2));
$('zoom-out').addEventListener('click', () => setZoom(state.cell - 2));

// --- color del tablero ---
$('board-color').addEventListener('input', (e) => setBoardColor(e.target.value));
document.querySelectorAll('.board-chip').forEach(ch =>
  ch.addEventListener('click', () => setBoardColor(ch.dataset.board)));

// --- imagen de referencia ---
$('ref-load').addEventListener('click', () => $('ref-file').click());
$('ref-file').addEventListener('change', (e) => {
  if (e.target.files && e.target.files[0]) loadRefFromFile(e.target.files[0]);
  e.target.value = ''; // permitir recargar el mismo archivo
});
$('ref-opacity').addEventListener('input', (e) => {
  state.ref.opacity = +e.target.value / 100;
  if (+e.target.value > 0) state.ref.visible = true;
  applyRefStyle();
});
$('ref-toggle').addEventListener('click', () => {
  state.ref.visible = !state.ref.visible;
  applyRefStyle();
});
$('ref-fit').addEventListener('click', () => {
  state.ref.fit = state.ref.fit === 'stretch' ? 'contain' : 'stretch';
  applyRefStyle();
});
$('ref-clear').addEventListener('click', clearRef);

// arrastrar y soltar una imagen sobre el lienzo
$('stage').addEventListener('dragover', (e) => { e.preventDefault(); });
$('stage').addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) loadRefFromFile(f);
});

// --- atajos de teclado ---
window.addEventListener('keydown', (e) => {
  if (e.key === 'Shift') sel.shift = true;
  if (!$('export-modal').hidden) {
    if (e.key === 'Escape') closeExportModal();
    return;
  }
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (ctrl && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (ctrl && k === 'y') { e.preventDefault(); redo(); return; }
  if (ctrl && k === 's') { e.preventDefault(); saveProject(); return; }
  if (ctrl && k === 'o') { e.preventDefault(); openProject(); return; }
  if (ctrl && k === 'c') { e.preventDefault(); copySelection(); return; }
  if (ctrl && k === 'x') { e.preventDefault(); cutSelection(); return; }
  if (ctrl && k === 'v') { e.preventDefault(); pasteClipboard(); return; }
  if (ctrl) return;

  if (e.key === 'Escape') {
    if (sel.floating) cancelFloating();
    else if (sel.rect) { sel.rect = null; ensureOverlayLoop(); }
    return;
  }
  if (e.key === 'Enter') { if (sel.floating) stampFloating(); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { deleteSelection(); return; }

  const map = { b: 'pencil', g: 'fill', e: 'eraser', i: 'picker', s: 'select' };
  if (map[k]) setTool(map[k]);
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') sel.shift = false;
});

/* ============================================================
   Arranque
   ============================================================ */
function init() {
  setTool('pencil');
  setBoardColor(state.board);
  applyRefStyle();
  setPane('wheel');
  renderBeadList('');
  setHsv(state.hsv, true);
  setZoom(state.cell);
  resizeBoard();
  renderRecents();
  updateTally();
  initLangSelect();
  applyLang(detectLang());
}
init();
