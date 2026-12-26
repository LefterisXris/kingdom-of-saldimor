/*
 * Kingdom Of Saldimor — HTML5 έκδοση 1.1
 * Canvas 2D, χωρίς βιβλιοθήκες. Η λογική τρέχει σε σταθερό βήμα 60Hz.
 * Η φυσική είναι μεταφορά του αρχικού Java/Slick2D παιχνιδιού· η μάχη, η νοημοσύνη
 * των εχθρών και ο αρχηγός έχουν ξανασχεδιαστεί στην 1.1.
 */
(() => {
'use strict';

const VERSION = '1.5';
const W = 1280, H = 960, TILE = 64, STEP = 1000 / 60;
const LEFT = -1, RIGHT = 1;
// Σε κινητό πλαγιαστά ο καμβάς φαρδαίνει (VW > W) ώστε η πίστα να γεμίζει όλη την οθόνη.
// Τα μενού και τα κείμενα μένουν σε πλαίσιο 1280 στο κέντρο, μετατοπισμένο κατά ox.
const MAX_VW = 2240;
let VW = W, ox = 0;
const safe = { left: 0, right: 0 };   // περιθώρια για εγκοπή/στρογγυλεμένες γωνίες, σε pixels καμβά
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function range(a, b) { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; }
const sign = v => (v > 0 ? 1 : v < 0 ? -1 : 0);

// ---------------------------------------------------------------- Αποθήκευση
function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; } catch (e) { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* χωρίς αποθήκευση */ }
}

const DEFAULT_KEYS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], jump: ['ArrowUp', 'KeyW', 'Space'],
  crouch: ['ArrowDown', 'KeyS'], run: ['Shift'], attack: ['KeyZ', 'KeyJ'], spear: ['KeyX', 'KeyK'], bro: ['KeyB'],
};
const defaultKeys = () => JSON.parse(JSON.stringify(DEFAULT_KEYS));
const settings = Object.assign({ music: 1, sfx: 1, small: false, hero: 'elmar', keys: defaultKeys() }, load('saldimor.settings', {}));
for (const a of Object.keys(DEFAULT_KEYS)) if (!Array.isArray(settings.keys[a])) settings.keys[a] = DEFAULT_KEYS[a].slice();
const saveSettings = () => store('saldimor.settings', settings);
canvas.classList.toggle('small', settings.small);

const game = { level: 1, chosen: 1 };   // level = μέγιστη ξεκλειδωμένη πίστα, chosen = τρέχουσα
game.level = Math.min(5, Math.max(1, parseInt(load('saldimor.level', 1), 10) || 1));
function saveGame(level) { game.level = level; store('saldimor.level', level); }

// ---------------------------------------------------------------- Assets
const IMAGES = [
  'backgrounds/menubg',
  ...range(1, 6).map(i => `blood/blood (${i})`),
  ...range(1, 6).map(i => `books/Story Book (${i})`),
  ...['New_Game', 'Load_Chapter', 'Options', 'Credits'].flatMap(b => [`buttons/${b}`, `buttons/${b}(P)`]),
  ...range(1, 5).map(i => `chapters/Kingdom Map (${i})`),
  ...['Elmar', 'Misa', 'Dimitris', 'Dimitris_bro', 'Jungle Knight', 'Port Knight', 'Village Knight', 'Kelfar', 'Valador', 'King'].map(c => `characters/${c}`),
  ...['developementTeam', 'ESCnotifier', 'john', 'anestis', 'faih', 'kostas', 'george', 'maria', 'aris', 'lefteris', 'iwanna']
    .map((n, i) => `credits/${i < 2 ? n : n + 'Sword'}`),
  ...range(1, 5).map(i => `levelsbg/Level ${i}`),
  ...['back_button', 'd', 'ds', 'optMusic', 'optRes', 'optSFX', 's', 'shieldBig', 'shieldSmall', 'ss'].map(o => `options/${o}`),
  ...['CursorB', 'heart', 'enemy heart', 'spear'].map(o => `other/${o}`),
  ...new Set(Object.values(LEVELS).flatMap(l => l.tilesets.map(t => `tilesets/${t.image}`))),
];
const img = {};
let loaded = 0;

function loadImages() {
  return Promise.all(IMAGES.map(name => new Promise(resolve => {
    const im = new Image();
    im.onload = im.onerror = () => { loaded++; resolve(); };
    im.src = encodeURI(`assets/images/${name}.webp`);
    img[name] = im;
  })));
}

// ---------------------------------------------------------------- Ήχος
const audio = { cur: null, curName: null, fading: false, fadeId: 0, cache: {}, ctx: null };

// Το Safari σε iPhone/iPad δεν παίζει πάντα Ogg Vorbis: εκεί φορτώνουμε τα ίδια αρχεία σε MP3.
const AUDIO_EXT = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
const SOUNDS = [
  ...range(1, 5).map(i => `Level ${i} Sound`), 'Main_Menu_Music', 'creditsMusic', 'readingMusic', 'readingMusic2', 'readingMusic3',
  'error', 'flameDeath', 'footsteps', 'gainSound', 'leafs', 'optionsClick', 'spikeSlash', 'swordClick', 'swordOver', 'waterSplash',
];
function snd(name) {
  return audio.cache[name] || (audio.cache[name] = new Audio(encodeURI(`assets/sounds/${name}.${AUDIO_EXT}`)));
}
// Στα κινητά κάθε ήχος πρέπει να ξεκινήσει μία φορά μέσα σε άγγιγμα του χρήστη για να επιτρέπεται αργότερα.
let audioUnlocked = false;
function unlockAudio() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  for (const name of SOUNDS) {
    const a = snd(name);
    if (a === audio.cur) continue;
    a.muted = true;
    const started = a.play();
    const done = () => { if (a !== audio.cur) { a.pause(); a.currentTime = 0; } a.muted = false; };
    if (started) started.then(done, () => { a.muted = false; }); else done();
  }
  try {
    audio.ctx = audio.ctx || new (window.AudioContext || window.webkitAudioContext)();
    audio.ctx.resume();
  } catch (e) { /* χωρίς Web Audio */ }
}
function sfx(name, vol = 1) {
  const a = snd(name);
  a.volume = Math.max(0, Math.min(1, vol * settings.sfx));
  a.currentTime = 0;
  a.play().catch(() => {});
}
function sfxPlaying(name) {
  const a = audio.cache[name];
  return !!a && !a.paused && !a.ended;
}
// Μικρά συνθετικά εφέ (χτύπημα, πόνος, προειδοποίηση) χωρίς επιπλέον αρχεία.
function tone({ f = 440, to = f, dur = 0.12, type = 'square', vol = 0.15, noise = false }) {
  if (settings.sfx <= 0) return;
  try {
    const ac = audio.ctx || (audio.ctx = new (window.AudioContext || window.webkitAudioContext)());
    const t = ac.currentTime, gain = ac.createGain();
    gain.gain.setValueAtTime(vol * settings.sfx, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    gain.connect(ac.destination);
    let src;
    if (noise) {
      const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      src = ac.createBufferSource();
      src.buffer = buf;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(f, t);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
      src.connect(filter);
      filter.connect(gain);
    } else {
      src = ac.createOscillator();
      src.type = type;
      src.frequency.setValueAtTime(f, t);
      src.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
      src.connect(gain);
    }
    src.start(t);
    src.stop(t + dur);
  } catch (e) { /* χωρίς Web Audio */ }
}
const FX = {
  swing: () => tone({ noise: true, f: 5000, to: 900, dur: 0.09, vol: 0.12 }),
  hit: () => { sfx('swordClick', 0.5); tone({ f: 180, to: 70, dur: 0.1, type: 'triangle', vol: 0.3 }); },
  kill: () => sfx('spikeSlash', 0.45),
  hurt: () => { tone({ f: 260, to: 70, dur: 0.28, type: 'sawtooth', vol: 0.2 }); tone({ noise: true, f: 900, to: 150, dur: 0.18, vol: 0.25 }); },
  alert: () => tone({ f: 880, to: 1320, dur: 0.09, vol: 0.07 }),
  warn: () => tone({ f: 140, to: 320, dur: 0.35, type: 'sawtooth', vol: 0.14 }),
  roar: () => { tone({ f: 150, to: 55, dur: 0.75, type: 'sawtooth', vol: 0.32 }); tone({ noise: true, f: 1400, to: 200, dur: 0.7, vol: 0.3 }); },
  thud: () => { tone({ noise: true, f: 500, to: 60, dur: 0.4, vol: 0.5 }); tone({ f: 90, to: 35, dur: 0.4, type: 'sine', vol: 0.4 }); },
};

function stopMusic() {
  clearInterval(audio.fadeId);
  audio.fading = false;
  if (audio.cur) audio.cur.pause();
  audio.cur = audio.curName = null;
}
function music(name) {
  if (audio.curName === name && !audio.fading && !audio.cur.paused) return;
  stopMusic();
  const a = snd(name);
  a.loop = true;
  a.volume = settings.music;
  a.currentTime = 0;
  a.play().catch(() => {});
  audio.cur = a;
  audio.curName = name;
}
function fadeMusic(ms) {
  if (!audio.cur || audio.fading) return;
  audio.fading = true;
  const a = audio.cur, v0 = a.volume, t0 = performance.now();
  audio.fadeId = setInterval(() => {
    const k = (performance.now() - t0) / ms;
    if (k >= 1) stopMusic(); else a.volume = v0 * (1 - k);
  }, 50);
}
function setMusicVolume(v) {
  settings.music = v;
  if (audio.cur && !audio.fading) audio.cur.volume = v;
}

// ---------------------------------------------------------------- Είσοδος
const keys = new Set(), keysPressed = new Set();
const mouse = { x: 0, y: 0, pressed: false };
const virt = { cur: {}, prev: {} };          // εικονικά πλήκτρα από χειριστήριο και αφή
const touch = { active: false, held: {}, runLock: false };
let keyCapture = null;                       // callback όταν περιμένουμε πλήκτρο για αλλαγή αντιστοίχισης

function keyName(e) { return e.code.startsWith('Shift') ? 'Shift' : e.code; }
const isBound = k => Object.values(settings.keys).some(list => list.includes(k));
addEventListener('keydown', e => {
  const k = keyName(e);
  if (k.startsWith('Arrow') || k === 'Space' || k === 'Tab') e.preventDefault();
  if (keyCapture) { if (!e.repeat) keyCapture(k); return; }
  if (!e.repeat) keysPressed.add(k);
  keys.add(k);
  if (k === 'KeyF' && !isBound('KeyF')) toggleFullscreen();
});
function toggleFullscreen() {
  try {
    if (document.fullscreenElement) { document.exitFullscreen(); return; }
    document.documentElement.requestFullscreen()
      .then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'))
      .catch(() => {});
  } catch (e) { /* δεν υποστηρίζεται */ }
}
addEventListener('keyup', e => keys.delete(keyName(e)));
addEventListener('blur', () => keys.clear());

function toCanvas(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  return { x: (clientX - r.left) * VW / r.width - ox, y: (clientY - r.top) * H / r.height };
}
addEventListener('mousemove', e => {
  if (performance.now() - lastTouch > 1000) setTouchMode(false);
  Object.assign(mouse, toCanvas(e.clientX, e.clientY));
});
addEventListener('mousedown', e => {
  Object.assign(mouse, toCanvas(e.clientX, e.clientY));
  if (e.button === 0) mouse.pressed = true;
});

// Αφή: τα κουμπιά είναι στοιχεία HTML έξω από τον καμβά (βλ. index.html), ώστε να μην κρύβουν το παιχνίδι.
const padEl = document.getElementById('pad'), fsButton = document.getElementById('fs');
let lastTouch = -1e9;
// Πλαγιαστά ζητάμε μόνοι μας πλήρη οθόνη· αν ο παίκτης βγει από αυτήν, δεν επιμένουμε.
let autoFullscreen = true;
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) autoFullscreen = false; });
if (!document.fullscreenEnabled) fsButton.style.display = 'none';
function setTouchMode(on) {
  if (touch.active === on) return;
  touch.active = on;
  document.body.classList.toggle('touch', on);
}
function touchTarget(t) {
  const el = document.elementFromPoint(t.clientX, t.clientY);
  return { el, action: el && el.dataset ? el.dataset.a : undefined };
}
function onTouch(e) {
  e.preventDefault();
  lastTouch = performance.now();
  setTouchMode(true);
  touch.held = {};
  for (const t of e.touches) {
    const { action } = touchTarget(t);
    if (action) touch.held[action] = true;
  }
  const first = e.changedTouches[0], { el, action } = touchTarget(first);
  if (e.type === 'touchstart') {
    if (action === 'run') touch.runLock = !touch.runLock;
    if (!action && el !== fsButton) {
      Object.assign(mouse, toCanvas(first.clientX, first.clientY));
      mouse.pressed = true;
    }
  } else if (e.type === 'touchend') {
    unlockAudio();
    if (el === fsButton) { autoFullscreen = false; toggleFullscreen(); }
    else if (autoFullscreen && document.fullscreenEnabled && !document.fullscreenElement && window.innerWidth > window.innerHeight) {
      toggleFullscreen();
    }
  }
  for (const b of padEl.children) {
    const a = b.dataset.a;
    b.classList.toggle('on', !!touch.held[a] || (a === 'run' && touch.runLock));
  }
}
for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) document.addEventListener(type, onTouch, { passive: false });
if (window.matchMedia && matchMedia('(pointer: coarse)').matches) setTouchMode(true);

// Χειριστήριο: μοχλός/D-pad κίνηση, A άλμα, X επίθεση, Y σκύψιμο, B δόρυ, RB τρέξιμο, Start παύση.
function pollVirtual() {
  virt.prev = virt.cur;
  const v = {};
  const gp = (navigator.getGamepads ? [...navigator.getGamepads()] : []).find(g => g && g.connected);
  if (gp) {
    const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const ax = gp.axes[0] || 0;
    Object.assign(v, {
      left: ax < -0.4 || b(14), right: ax > 0.4 || b(15), jump: b(0), attack: b(2),
      crouch: b(3) || b(1), spear: b(1), run: b(5), bro: b(4), pause: b(9), back: b(8),
    });
  }
  if (touch.active) {
    const h = touch.held;
    for (const a of ['left', 'right', 'jump', 'attack', 'pause', 'bro']) v[a] = v[a] || !!h[a];
    v.spear = v.spear || !!h.spear;
    v.crouch = v.crouch || !!h.crouch || !!h.spear;
    v.run = v.run || touch.runLock;
  }
  virt.cur = v;
}
const act = a => (settings.keys[a] || []).some(k => keys.has(k)) || !!virt.cur[a];
const actPressed = a => (settings.keys[a] || []).some(k => keysPressed.has(k)) || (!!virt.cur[a] && !virt.prev[a]);
const keyHit = k => keysPressed.has(k);

function keyLabel(k) {
  const arrows = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
  if (arrows[k]) return arrows[k];
  if (k.startsWith('Key')) return k.slice(3);
  if (k.startsWith('Digit')) return k.slice(5);
  return k.replace('Numpad', 'Num ').toUpperCase();
}
const TOUCH_LABELS = { left: '◀', right: '▶', jump: '▲', crouch: '▼', run: 'RUN', attack: '⚔', spear: '➹', bro: 'BRO' };
const bindLabel = a => (touch.active ? TOUCH_LABELS[a] : settings.keys[a].length ? keyLabel(settings.keys[a][0]) : '?');

// ---------------------------------------------------------------- Οθόνες / μεταβάσεις
let state = null, transition = null, clock = 0;
let ui = 1;   // συντελεστής μεγέθυνσης κειμένων όταν ο καμβάς εμφανίζεται μικρός (κινητά)
const states = {};

function go(name, outMs = 500, arg) {
  if (transition) return;
  transition = { phase: 'out', t: 0, dur: outMs, name, arg };
}

// ---------------------------------------------------------------- Σχεδίαση
const FONT = "Georgia, 'Times New Roman', serif";
function text(str, x, y, { size = 22, align = 'center', color = '#fff' } = {}) {
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, size / 6);
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
// Κουμπί κειμένου στο κέντρο cx. Η hot() ελέγχει αν ο δείκτης είναι πάνω του.
function hot(label, cx, y, size = 30) {
  ctx.font = `bold ${size}px ${FONT}`;
  const pad = touch.active ? 14 : 0, w = ctx.measureText(label).width / 2 + 16 + pad;
  return mouse.x >= cx - w && mouse.x <= cx + w && mouse.y >= y - 8 - pad && mouse.y <= y + size + 10 + pad;
}
// Σπάει μεγάλο κείμενο σε γραμμές που χωρούν σε πλάτος maxW.
function wrap(str, maxW, size) {
  ctx.font = `bold ${size}px ${FONT}`;
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (line && ctx.measureText(next).width > maxW) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
function button(label, cx, y, size = 30) {
  text(label, cx, y, { size, color: !touch.active && hot(label, cx, y, size) ? '#ffd76a' : '#fff' });
}
// Το γάντι σχεδιάζεται αναποδογυρισμένο ώστε να δείχνει πάνω-αριστερά, με την άκρη του δαχτύλου στο σημείο του κλικ.
const CURSOR_TIP = { x: 2, y: 8 };
let cursorImage = null;
function drawCursor() {
  if (touch.active) return;
  if (!cursorImage) {
    const src = img['other/CursorB'];
    cursorImage = document.createElement('canvas');
    cursorImage.width = src.width;
    cursorImage.height = src.height;
    const c = cursorImage.getContext('2d');
    c.translate(0, src.height);
    c.scale(1, -1);
    c.drawImage(src, 0, 0);
  }
  ctx.drawImage(cursorImage, Math.round(mouse.x - CURSOR_TIP.x), Math.round(mouse.y - CURSOR_TIP.y));
}
function over(image, x, y) {
  const pad = touch.active ? 14 : 0;   // μεγαλύτερος στόχος για το δάχτυλο
  return mouse.x >= x - pad && mouse.x <= x + image.width + pad && mouse.y >= y - pad && mouse.y <= y + image.height + pad;
}
function shade(alpha) {
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.fillRect(-ox, 0, VW, H);
}

const fxCanvas = document.createElement('canvas');
fxCanvas.width = fxCanvas.height = 96;
const fxCtx = fxCanvas.getContext('2d');
function sprite(sheet, [col, row], x, y, facing, tint) {
  let src = sheet, sx = col * 96, sy = row * 96;
  if (tint) {
    fxCtx.globalCompositeOperation = 'source-over';
    fxCtx.clearRect(0, 0, 96, 96);
    fxCtx.drawImage(sheet, sx, sy, 96, 96, 0, 0, 96, 96);
    fxCtx.globalCompositeOperation = 'source-atop';
    fxCtx.fillStyle = tint;
    fxCtx.fillRect(0, 0, 96, 96);
    src = fxCanvas;
    sx = sy = 0;
  }
  x = Math.round(x);
  y = Math.round(y);
  if (facing === RIGHT) {
    ctx.drawImage(src, sx, sy, 96, 96, x, y, 96, 96);
  } else {
    ctx.save();
    ctx.translate(x + 96, y);
    ctx.scale(-1, 1);
    ctx.drawImage(src, sx, sy, 96, 96, 0, 0, 96, 96);
    ctx.restore();
  }
}
const anim = (frames, ms) => frames[Math.floor(clock / ms) % frames.length];
const row = (col0, r, n) => range(col0, col0 + n - 1).map(c => [c, r]);

// ---------------------------------------------------------------- Χαρακτήρες
// Οι διαθέσιμοι ήρωες: φύλλο sprites (κελιά 96px) και ποιο κελί [στήλη, γραμμή] αντιστοιχεί σε κάθε πόζα.
// Νέο φύλλο σε διάταξη 6x3 φτιάχνεται με το tools/make_hero_sheet.py.
const SHEET_6X3 = {
  idle: row(1, 0, 2), crouch: [3, 0], jump: [4, 0], fall: [5, 0],
  walk: row(0, 1, 5), attack: [5, 1], run: row(0, 2, 4), stealth: [4, 2], death: [5, 2],
};
const HEROES = {
  elmar: {
    name: 'Elmar', sheet: 'Elmar', idle: row(3, 2, 3), walk: row(0, 8, 5), run: row(2, 4, 4),
    attack: [2, 6], death: [4, 1], jump: [2, 3], fall: [0, 4], crouch: [0, 1], stealth: [2, 7],
  },
  misa: { name: 'Misa', sheet: 'Misa', companion: 'dimitris', ...SHEET_6X3 },
};
// Συνοδοί: ακολουθούν τον ήρωα, βοηθούν στη μάχη και τον σώζουν μία φορά ανά checkpoint.
const COMPANIONS = {
  dimitris: { name: 'Dimitris', sheet: 'Dimitris', bro: { sheet: 'Dimitris_bro', cell: 128 }, ...SHEET_6X3 },
};
if (!HEROES[settings.hero]) settings.hero = 'elmar';
const hero = () => HEROES[settings.hero];
// speed: ταχύτητα καταδίωξης, windup: χρόνος προειδοποίησης πριν το χτύπημα, cooldown: παύση ανάμεσα σε χτυπήματα.
const ENEMIES = {
  'Jungle Knight': { idle: row(0, 8, 3), walk: row(0, 6, 4), attack: [0, 1], death: [2, 2], lives: 2, speed: 0.20, windup: 420, cooldown: 700 },
  'Port Knight': { idle: row(3, 7, 3), walk: row(0, 6, 4), attack: [0, 1], death: [1, 2], lives: 2, speed: 0.30, windup: 300, cooldown: 600 },
  'Village Knight': { idle: row(1, 7, 3), walk: row(2, 5, 4), attack: [5, 1], death: [1, 1], lives: 3, speed: 0.22, windup: 400, cooldown: 700 },
  'Kelfar': { idle: row(0, 8, 3), walk: row(0, 6, 4), attack: [1, 4], death: [1, 1], lives: 3, speed: 0.17, windup: 480, cooldown: 800 },
  'Valador': { idle: row(2, 7, 3), walk: row(0, 6, 4), attack: [3, 4], death: [5, 1], tired: [1, 2], lives: 14 },
};
const PATROL_SPEED = 0.06, PATROL_RANGE = 160;

function makeCharacter(x, y, facing, bx, bw) {
  return {
    x, y, vx: 0, vy: 0, bx, by: 32, bw, bh: 58, onGround: true, isCharacter: true, facing,
    alive: true, moving: false, running: false, attacking: false,
    lives: 3, flash: 0, bloodT: 0, maxWalk: 0.15, maxRun: 0.3,
  };
}
function makePlayer() {
  return Object.assign(makeCharacter(100, 741, RIGHT, 31, 35), {
    isPlayer: true, lives: 5, spears: 5, crouching: false, stealthing: false,
    swing: 0, swingCd: 0, thrust: 0, invuln: 0, hitSet: new Set(),
  });
}
function makeEnemy(type, x, y, facing) {
  const def = ENEMIES[type];
  const e = Object.assign(makeCharacter(x, y, facing, 17, 48), {
    type, def, lives: def.lives, maxLives: def.lives, trapDead: false,
    home: x, patrolDir: facing, pauseT: Math.random() * 1500, stuckT: 0,
    alert: false, lostT: 0, stun: 0, windup: 0, cool: 0, strikeT: 0,
  });
  if (type === 'Valador') {
    Object.assign(e, { boss: true, alert: true, mode: 'intro', timer: 1500, hitCd: 0, chargeCd: 2500, leapCd: 2000, quakeCd: 1500, chargeDir: LEFT, chargeT: 0, leapVx: 0 });
  }
  return e;
}

function accelerate(c, dir, max, dt) {
  if (c.vx * dir < max) {
    c.vx += 0.001 * dt * dir;
    if (c.vx * dir > max) c.vx = max * dir;
  }
  c.moving = true;
  c.facing = dir;
}
function decelerate(c, dt) {
  if (c.vx > 0) c.vx = Math.max(0, c.vx - 0.001 * dt);
  else if (c.vx < 0) c.vx = Math.min(0, c.vx + 0.001 * dt);
}
function jump(c) { if (c.onGround) c.vy = -0.8; }

// ---------------------------------------------------------------- Πίστα
// enemies: πλήθος εχθρών, goal: πόσοι πρέπει να νικηθούν, length: σημείο τερματισμού σε pixels.
const LEVEL_CFG = {
  1: { walk: 'leafs', enemies: 20, goal: 8, length: 18833 },
  2: { walk: 'footsteps', enemies: 25, goal: 12, length: 18960 },
  3: { walk: 'leafs', enemies: 28, goal: 15, length: 19000 },
  4: { walk: 'leafs', enemies: 50, goal: 30, length: 18960 },
  5: { walk: 'leafs', enemies: 1, goal: 1, length: 0 },
};
const CHECKPOINT_EVERY = 3200;   // pixels ανάμεσα στα checkpoints

class Level {
  constructor(n) {
    const data = LEVELS[n];
    this.n = n;
    this.cfg = LEVEL_CFG[n];
    this.w = data.width;
    this.h = data.height;
    this.layers = data.layers;
    this.tilesets = data.tilesets.map(t => ({ ...t, img: img[`tilesets/${t.image}`] }));
    this.gidCache = new Map();
    // Όπως στο πρωτότυπο: ό,τι δεν είναι δηλωμένο "air" θεωρείται στέρεο (και το κενό tile).
    this.grid = data.layers[0].map(gid => {
      const type = gid === 0 ? 'solid' : this.tile(gid).type;
      return type === 'air' ? null : type;
    });
    this.background = img[`levelsbg/Level ${n}`];
    this.player = makePlayer();
    this.characters = [this.player];
    this.hearts = [];
    for (const o of data.objects) {
      if (o.name === 'Heart') {
        this.hearts.push({ x: o.x, y: o.y, vx: 0, vy: 0, bx: 0, by: 0, bw: 64, bh: 64, onGround: true, gained: false });
      } else {
        const facing = o.name.startsWith('Right ') ? RIGHT : LEFT;
        const type = o.name.replace(/^(Left|Right) /, '');
        if (ENEMIES[type]) this.characters.push(makeEnemy(type, o.x, o.y, facing));
      }
    }
    this.boss = this.characters.find(c => c.boss) || null;
    this.companion = hero().companion ? makeCompanion(COMPANIONS[hero().companion], this.player) : null;
    this.planes = [];
    // BRO: μία χρήση από την αρχή της πίστας, και μία κάθε φορά που ο ήρωας πέφτει στη μία ζωή.
    this.bro = this.companion ? { start: true, low: false, lastLives: this.player.lives, phase: null, t: 0, target: null, dir: RIGHT, fromX: 0, fromY: 0, bubble: 0 } : null;
    this.killed = 0;
    this.respawn = { x: 100, y: 734 };
    this.flags = [];
    this.nextCheckpoint = CHECKPOINT_EVERY;
    this.lastCheckpoint = this.w * TILE - 1500;
    this.gate = n === 5 ? null : { x: this.cfg.length + 48, y: this.groundY(this.cfg.length + 48) };
    this.toast = null;
    this.floaters = [];
    this.shake = 0;
    this.over = false;
    this.done = false;
    this.paused = false;
    this.lessons = n === 1 ? LESSONS.map(() => false) : null;
  }

  tile(gid) {
    let t = this.gidCache.get(gid);
    if (!t) {
      let ts = this.tilesets[0];
      for (const s of this.tilesets) if (s.firstgid <= gid) ts = s;
      const id = gid - ts.firstgid;
      const cols = Math.max(1, Math.floor(ts.img.width / TILE));
      t = { img: ts.img, sx: (id % cols) * TILE, sy: Math.floor(id / cols) * TILE, type: ts.types[id] || 'solid' };
      this.gidCache.set(gid, t);
    }
    return t;
  }

  // Εκτός χάρτη: τοίχος στα πλάγια και κάτω, αέρας πάνω.
  type(c, r) {
    if (r < 0) return null;
    if (c < 0 || c >= this.w || r >= this.h) return 'solid';
    return this.grid[r * this.w + c];
  }

  // Ύψος (y) της επιφάνειας του εδάφους στη στήλη που περιέχει το x.
  groundY(x) {
    const c = Math.floor(x / TILE);
    let r = this.h - 1;
    while (r > 0 && this.type(c, r - 1)) r--;
    return r * TILE;
  }

  xOffset() {
    const mapW = this.w * TILE, half = VW / 2, px = this.player.x;
    if (mapW <= VW) return Math.trunc((mapW - VW) / 2);   // πίστα στενότερη από την οθόνη: στο κέντρο
    if (px < half) return 0;
    if (px > mapW - half) return mapW - VW;
    return Math.trunc(px - half);
  }

  float(c, str, color = '#fff') { this.floaters.push({ x: c.x + 48, y: c.y + 10, text: str, color, t: 900 }); }
}

// ---------------------------------------------------------------- Φυσική (μεταφορά της Physics.java)
const GRAVITY = 0.0015, MAX_FALL = 1;

function hits(level, c, r, rx, ry, rw, rh) {
  if (!level.type(c, r)) return false;
  const tx = c * TILE, ty = r * TILE;
  return !(rx > tx + TILE || rx + rw < tx || ry > ty + TILE || ry + rh < ty);
}
function collides(level, o) {
  const rx = o.x + o.bx, ry = o.y + o.by, xEnd = rx + o.bw + (64 - o.bw % 64), yEnd = ry + o.bh + (64 - o.bh % 64);
  for (let i = Math.trunc(rx); i <= xEnd; i += 64) {
    for (let j = Math.trunc(ry); j <= yEnd; j += 64) {
      if (hits(level, Math.trunc(i / 64), Math.trunc(j / 64), rx, ry, o.bw, o.bh)) return true;
    }
  }
  return false;
}
// Επιστρέφει τον τύπο του tile που πατάμε ('solid', 'water', 'spike', 'fire') ή null στον αέρα.
function groundType(level, o) {
  const rx = o.x + o.bx, ry = o.y + o.by, xEnd = rx + o.bw + (64 - o.bw % 64);
  const r = Math.trunc(Math.trunc(ry + o.bh + 1) / 64);
  for (let i = Math.trunc(rx); i <= xEnd; i += 64) {
    const c = Math.trunc(i / 64);
    if (hits(level, c, r, rx, ry + 1, o.bw, o.bh)) return level.type(c, r);
  }
  return null;
}

function trapped(level, c, type) {
  sfx({ water: 'waterSplash', spike: 'spikeSlash', fire: 'flameDeath' }[type]);
  if (c.isPlayer) {
    c.x = level.respawn.x;
    c.y = level.respawn.y;
    c.vx = c.vy = 0;
    c.lives--;
    c.invuln = 1500;
    c.flash = 200;
    if (c.lives <= 0 && !tryRescue(level)) die(level, c);
  } else {
    c.trapDead = true;
    die(level, c);
  }
}
function die(level, c) {
  c.alive = false;
  c.moving = false;
  c.attacking = false;
  if (!c.isPlayer) {
    level.killed++;
    if (level.killed % 5 === 0 && !c.boss) {
      level.player.spears++;
      level.float(level.player, '+1 spear', '#ffe08a');
    }
  }
}

function moveObject(level, o, dt) {
  const ground = groundType(level, o);
  o.onGround = ground !== null;
  o.safeGround = ground === 'solid';
  if (ground && ground !== 'solid' && o.isCharacter && o.alive) trapped(level, o, ground);

  if (!o.onGround || o.vy < 0) o.vy = Math.min(MAX_FALL, o.vy + GRAVITY * dt);
  else o.vy = 0;

  let xMove = o.vx * dt, yMove = o.vy * dt, stepX = 0, stepY = 0;
  if (xMove !== 0) {
    stepY = Math.abs(yMove) / Math.abs(xMove);
    if (yMove < 0) stepY = -stepY;
    stepX = xMove > 0 ? 1 : -1;
    if (stepY > 1 || stepY < -1) {
      stepX = Math.abs(stepX) / Math.abs(stepY);
      if (xMove < 0) stepX = -stepX;
      stepY = yMove < 0 ? -1 : 1;
    }
  } else if (yMove !== 0) {
    stepY = yMove > 0 ? 1 : -1;
  }
  while (xMove !== 0 || yMove !== 0) {
    if (xMove !== 0) {
      if ((xMove > 0 && xMove < stepX) || (xMove > stepX && xMove < 0)) { stepX = xMove; xMove = 0; }
      else xMove -= stepX;
      o.x += stepX;
      if (collides(level, o)) { o.x -= stepX; o.vx = 0; xMove = 0; }
    }
    if (yMove !== 0) {
      if ((yMove > 0 && yMove < stepY) || (yMove > stepY && yMove < 0)) { stepY = yMove; yMove = 0; }
      else yMove -= stepY;
      o.y += stepY;
      if (collides(level, o)) { o.y -= stepY; o.vy = 0; yMove = 0; break; }
    }
  }
}

function physics(level, dt) {
  for (const c of level.characters) {
    if (!c.moving) decelerate(c, dt);
    moveObject(level, c, dt);
  }
  for (const h of level.hearts) if (!h.gained) moveObject(level, h, dt);
}

// ---------------------------------------------------------------- Χειρισμός παίκτη
const SWING_MS = 180, SWING_CYCLE = 300, THRUST_MS = 220;

function handleInput(level, dt) {
  const p = level.player;
  if (!p.alive) return;
  for (const t of ['swing', 'swingCd', 'thrust', 'invuln']) p[t] = Math.max(0, p[t] - dt);

  const left = act('left'), right = act('right'), run = act('run');
  const step = () => {
    const s = level.cfg.walk;
    if (!sfxPlaying(s) && p.onGround && !p.crouching) sfx(s);
  };
  if (left) { accelerate(p, LEFT, p.maxWalk, dt); step(); }
  else if (right) { accelerate(p, RIGHT, p.maxWalk, dt); step(); }
  else p.moving = false;

  if ((left || right) && run) { accelerate(p, left ? LEFT : RIGHT, p.maxRun, dt); p.running = true; }
  else {
    p.running = false;
    if (Math.abs(p.vx) > p.maxWalk) decelerate(p, dt);   // επιστροφή σε ταχύτητα περπατήματος
  }

  if (act('jump')) jump(p);
  if (actPressed('bro')) callBro(level);
  p.crouching = act('crouch');

  if (p.crouching && actPressed('spear') && p.thrust <= 0 && p.spears > 0) {
    p.spears--;
    p.thrust = THRUST_MS;
    p.hitSet = new Set();
    FX.swing();
  } else if (actPressed('attack') && p.swingCd <= 0 && p.thrust <= 0) {
    p.swing = SWING_MS;
    p.swingCd = SWING_CYCLE;
    p.hitSet = new Set();
    FX.swing();
  }
  p.attacking = p.swing > 0;
  p.stealthing = p.thrust > 0;
}

// ---------------------------------------------------------------- Μάχη
function hurtPlayer(level, dir) {
  const p = level.player;
  if (!p.alive || p.invuln > 0) return;
  p.lives--;
  p.invuln = 1000;
  p.flash = 200;
  p.bloodT = 600;
  p.vx = dir * 0.35;
  if (p.onGround) p.vy = -0.3;
  level.shake = 180;
  FX.hurt();
  if (p.lives <= 0 && !tryRescue(level)) die(level, p);
}

function hitEnemy(level, e, dir, spear) {
  if (e.boss) {
    if (e.hitCd > 0) return;
    e.hitCd = 400;
    e.lives -= spear ? 3 : 1;
  } else {
    const unaware = !e.alert;
    if (spear || unaware) {
      e.lives = 0;
      level.float(e, spear ? 'Spear kill!' : 'Backstab!', '#ffe08a');
    } else {
      e.lives--;
    }
    e.stun = 320;
    e.vx = dir * 0.3;
    if (e.onGround) e.vy = -0.25;
    e.alert = true;
    e.lostT = 0;
    e.windup = 0;
    e.attacking = false;
    e.facing = -dir;
  }
  e.flash = 140;
  e.bloodT = 600;
  FX.hit();
  if (e.lives <= 0) {
    FX.kill();
    die(level, e);
    if (e.boss) level.shake = 500;
  }
}

function resolvePlayerAttack(level) {
  const p = level.player;
  if (!p.alive || (p.swing <= 0 && p.thrust <= 0)) return;
  const spear = p.thrust > 0, reach = spear ? 115 : 90;
  for (const e of level.characters) {
    if (e.isPlayer || !e.alive || p.hitSet.has(e)) continue;
    const dx = (e.x - p.x) * p.facing;
    if (dx >= -25 && dx <= reach && Math.abs(e.y - p.y) <= 60) {
      p.hitSet.add(e);
      hitEnemy(level, e, p.facing, spear);
    }
  }
}

// ---------------------------------------------------------------- Συνοδός
const FOLLOW_GAP = 58;          // πόσα pixels πίσω από τον ήρωα περπατά
const HELP_COOLDOWN = 2500;     // ms ανάμεσα σε δύο βοήθειες στη μάχη
const HELP_RANGE = 150, SWING_RANGE = 70;

function makeCompanion(def, p) {
  const c = {
    def, x: p.x - FOLLOW_GAP, y: p.y, facing: RIGHT, vy: 0,
    onGround: true, moving: false, running: false, crouching: false,
    trail: [], i: 0, dist: 0, cd: 1200, swing: 0, throwT: 0, dizzy: 0, rescue: true, poof: 0,
  };
  resetTrail(c, p, true);
  return c;
}
// Το «ίχνος» είναι οι θέσεις από όπου πέρασε ο ήρωας· ο συνοδός τις ακολουθεί FOLLOW_GAP pixels πίσω,
// άρα κάνει ακριβώς τα ίδια άλματα και δεν κολλάει ποτέ σε εμπόδια ή παγίδες.
function resetTrail(c, p, behind) {
  const sample = (x, d) => ({ x, y: p.y, d, g: true, vy: 0, cr: false, run: false });
  c.trail = behind ? [sample(p.x - FOLLOW_GAP, 0), sample(p.x, FOLLOW_GAP)] : [sample(p.x, 0)];
  c.dist = behind ? FOLLOW_GAP : 0;
  c.i = 0;
  c.x = c.trail[0].x;
  c.y = p.y;
}
function followPlayer(level, c, p) {
  const last = c.trail[c.trail.length - 1], step = Math.hypot(p.x - last.x, p.y - last.y);
  if (step > 200) {                       // ο ήρωας μεταφέρθηκε (παγίδα → checkpoint): εμφανίζεται δίπλα του
    resetTrail(c, p, false);
    c.poof = 400;
  } else if (step > 0.5) {
    // Η απόσταση μετριέται μόνο οριζόντια: άλμα επί τόπου δεν τον φέρνει πάνω στον ήρωα.
    c.dist += Math.abs(p.x - last.x);
    c.trail.push({ x: p.x, y: p.y, d: c.dist, g: p.onGround, vy: p.vy, cr: p.crouching, run: p.running });
  } else {
    Object.assign(last, { x: p.x, y: p.y, g: p.onGround, vy: p.vy, cr: p.crouching });
  }
  const fromX = c.x, fromI = c.i, n = c.trail.length;
  if (c.dizzy <= 0) {
    let steps = 0;
    while (c.i < n - 1 && c.dist - c.trail[c.i + 1].d >= FOLLOW_GAP && steps++ < 4) c.i++;
    if (c.i === fromI && !c.trail[c.i].g && c.i < n - 1) c.i++;      // δεν σταματά ποτέ στον αέρα
  }
  const at = c.trail[c.i];
  c.x = at.x;
  c.y = at.y;
  c.vy = at.vy;
  c.onGround = at.g;
  c.moving = Math.abs(c.x - fromX) > 0.05;
  c.running = c.moving && at.run;
  c.crouching = c.moving ? at.cr : p.crouching;
  if (c.swing <= 0 && c.throwT <= 0) c.facing = c.moving ? sign(c.x - fromX) || c.facing : p.facing;
  if (c.i > 600) { c.trail.splice(0, c.i - 10); c.i = 10; }
}
// Βοηθά με όποιον εχθρό έχει ήδη καταλάβει τον ήρωα: σακίδιο από κοντά, χάρτινο αεροπλανάκι από μακριά.
// Τον αρχηγό τον χτυπά μόνο όταν είναι εκτεθειμένος, ώστε η μονομαχία να μένει του παίκτη.
function companionFight(level, c, dt) {
  for (const t of ['cd', 'swing', 'throwT', 'dizzy', 'poof']) c[t] = Math.max(0, c[t] - dt);
  if (c.dizzy > 0 || c.cd > 0 || !level.player.alive) return;
  let target = null, best = HELP_RANGE;
  for (const e of level.characters) {
    if (e.isPlayer || !e.alive || !e.alert) continue;
    if (e.boss && e.mode !== 'tired' && e.mode !== 'recover') continue;
    const dx = Math.abs(e.x - c.x);
    if (dx <= best && Math.abs(e.y - c.y) <= 70) { best = dx; target = e; }
  }
  if (!target) return;
  const dir = sign(target.x - c.x) || c.facing;
  c.cd = HELP_COOLDOWN;
  c.facing = dir;
  if (best <= SWING_RANGE) {
    c.swing = 240;
    hitEnemy(level, target, dir, false);
  } else {
    c.throwT = 280;
    FX.swing();
    level.planes.push({ x: c.x + 48 + dir * 24, y: c.y + 52, target, t: 1500 });
  }
}
function updatePlanes(level, dt) {
  for (const pl of level.planes) {
    const tx = pl.target.x + 48, ty = pl.target.y + 55, dx = tx - pl.x, dy = ty - pl.y, d = Math.hypot(dx, dy);
    pl.t -= dt;
    pl.dir = sign(dx) || pl.dir || 1;
    if (d <= 0.7 * dt + 14) {
      if (pl.target.alive) hitEnemy(level, pl.target, pl.dir, false);
      pl.t = 0;
    } else {
      pl.x += dx / d * 0.7 * dt;
      pl.y += dy / d * 0.7 * dt;
    }
  }
  level.planes = level.planes.filter(pl => pl.t > 0);
}
// Όταν ο ήρωας θα έχανε την τελευταία του ζωή, ο συνοδός τον σώζει (μία φορά ανά checkpoint).
function tryRescue(level) {
  const c = level.companion, p = level.player;
  if (!c || !c.rescue) return false;
  c.rescue = false;
  c.dizzy = 3500;
  p.lives = 1;
  p.invuln = 2500;
  level.toast = { text: `${c.def.name} saved you!`, t: 3000 };
  sfx('gainSound');
  return true;
}
// ---------------------------------------------------------------- BRO
// Ο συνοδός μπαίνει μπροστά από τον ήρωα, βρυχάται, ορμά στον πιο κοντινό εχθρό και τον ρίχνει με μία γροθιά.
const BRO_RANGE = 480, BRO_ROAR = 750, BRO_STRIKE = 240, BRO_FLEX = 750, BRO_BOSS_DAMAGE = 4;
const BRO_LINE = 'LEAVE MY SISTER ALONE!';

function broAvailable(level) {
  const b = level.bro, c = level.companion, p = level.player;
  return !!b && !b.phase && p.alive && c.dizzy <= 0 && (b.start || (b.low && p.lives === 1));
}
function broTarget(level) {
  const p = level.player;
  let best = null, bestScore = Infinity;
  for (const e of level.characters) {
    if (e.isPlayer || !e.alive) continue;
    const dx = Math.abs(e.x - p.x);
    if (dx > BRO_RANGE || Math.abs(e.y - p.y) > 220) continue;
    const score = dx + (e.alert ? 0 : 200);      // προτιμά όποιον έχει ήδη καταλάβει τον ήρωα
    if (score < bestScore) { bestScore = score; best = e; }
  }
  return best;
}
function callBro(level) {
  if (!broAvailable(level)) return;
  const b = level.bro, c = level.companion, p = level.player, target = broTarget(level);
  if (!target) { level.toast = { text: 'No enemy close enough', t: 1200 }; return; }
  if (b.low && p.lives === 1) b.low = false; else b.start = false;
  Object.assign(b, { phase: 'roar', t: BRO_ROAR, target, dir: sign(target.x - p.x) || p.facing, bubble: 1900 });
  p.invuln = Math.max(p.invuln, BRO_ROAR + BRO_STRIKE + BRO_FLEX + 600);
  level.shake = 450;
  FX.roar();
  // Όσοι εχθροί είναι κοντά παγώνουν από τον φόβο όσο κρατά η σκηνή.
  for (const e of level.characters) {
    if (e.isPlayer || e.boss || !e.alive || Math.abs(e.x - p.x) > BRO_RANGE + 80) continue;
    e.stun = Math.max(e.stun, BRO_ROAR + BRO_STRIKE + 500);
    e.windup = 0;
    e.attacking = false;
    e.alert = true;
    e.lostT = 0;
  }
}
function broStrike(level, e, dir) {
  if (!e.alive) return;
  if (e.boss) {
    e.lives -= BRO_BOSS_DAMAGE;
    if (e.lives > 0) { e.mode = 'tired'; e.timer = 2500; e.moving = false; e.attacking = false; e.vx = 0; }
  } else {
    e.lives = 0;
    e.vx = dir * 0.55;
    e.vy = -0.5;
  }
  e.flash = 220;
  e.bloodT = 600;
  level.float(e, 'POW!', '#ffd76a');
  level.shake = 420;
  FX.hit();
  FX.thud();
  if (e.lives <= 0) { FX.kill(); die(level, e); }
}
function broUpdate(level, dt) {
  const b = level.bro, c = level.companion, p = level.player, e = b.target;
  b.t -= dt;
  c.moving = c.running = c.crouching = false;
  c.onGround = true;
  c.facing = b.dir;
  if (b.phase === 'roar') {
    c.x = p.x + b.dir * 46;
    c.y = p.y;
    if (b.t <= 0) Object.assign(b, { phase: 'strike', t: BRO_STRIKE, fromX: c.x, fromY: c.y });
  } else if (b.phase === 'strike') {
    const k = 1 - Math.max(0, b.t) / BRO_STRIKE;
    c.x = b.fromX + (e.x - b.dir * 44 - b.fromX) * k;
    c.y = b.fromY + (e.y - b.fromY) * k;
    if (b.t <= 0) { broStrike(level, e, b.dir); Object.assign(b, { phase: 'flex', t: BRO_FLEX }); }
  } else if (b.t <= 0) {
    b.phase = null;
    b.target = null;
    resetTrail(c, p, true);          // επιστρέφει πίσω από τον ήρωα
    c.poof = 350;
    c.cd = HELP_COOLDOWN;
  }
}
// Η «φόρτιση» λόγω μίας ζωής δίνεται τη στιγμή που ο ήρωας πέφτει από περισσότερες ζωές στη μία.
function updateBroCharge(level) {
  const b = level.bro, p = level.player;
  if (p.lives === 1 && b.lastLives > 1) b.low = true;
  b.lastLives = p.lives;
  b.bubble = Math.max(0, b.bubble - STEP);
}

function companionFrame(c) {
  const d = c.def;
  if (c.dizzy > 0) return d.death;
  if (c.swing > 0) return d.attack;
  if (c.throwT > 0) return d.stealth;
  if (!c.onGround) return c.vy >= 0 ? d.fall : d.jump;
  if (c.crouching) return d.crouch;
  if (c.running) return anim(d.run, 120);
  return c.moving ? anim(d.walk, 120) : anim(d.idle, 300);
}

// ---------------------------------------------------------------- Νοημοσύνη εχθρών
function probe(e, dir, ahead) {
  const px = dir > 0 ? e.x + e.bx + e.bw + ahead : e.x + e.bx - ahead;
  return { c: Math.floor(px / TILE), feetRow: Math.floor((e.y + e.by + e.bh + 2) / TILE) };
}
function wallAhead(level, e, dir) {
  const { c } = probe(e, dir, 6);
  const r0 = Math.floor((e.y + e.by) / TILE), r1 = Math.floor((e.y + e.by + e.bh - 2) / TILE);
  for (let r = r0; r <= r1; r++) if (level.type(c, r)) return true;
  return false;
}
// Περιπολία: χρειάζεται στέρεο έδαφος ακριβώς μπροστά (δεν πηδάνε από άκρες).
function floorAhead(level, e, dir) {
  const { c, feetRow } = probe(e, dir, 10);
  return level.type(c, feetRow) === 'solid';
}
// Καταδίωξη: επιτρέπεται πτώση, αρκεί να μην καταλήγει σε παγίδα.
function dropSafe(level, e, dir) {
  const { c, feetRow } = probe(e, dir, 12);
  for (let r = feetRow; r < level.h; r++) {
    const t = level.type(c, r);
    if (t) return t === 'solid';
  }
  return true;
}

function canSee(e, p) {
  if (!p.alive) return false;
  const dx = p.x - e.x, dy = Math.abs(p.y - e.y);
  if (e.alert) return Math.abs(dx) <= 520 && dy <= 400;
  if (dy > 70) return false;
  const inFront = dx * e.facing >= 0;
  // Σκυμμένος παίκτης: φαίνεται μόνο από κοντά και μόνο από μπροστά.
  const reach = inFront ? (p.crouching ? 130 : 330) : (p.crouching ? 0 : 80);
  return Math.abs(dx) <= reach;
}

function patrol(level, e, dt) {
  e.attacking = false;
  if (!e.onGround) return;
  if (e.pauseT > 0) { e.pauseT -= dt; e.moving = false; return; }
  const dir = e.patrolDir;
  const tooFar = (e.x - e.home) * dir > PATROL_RANGE;
  e.stuckT = Math.abs(e.vx) < 0.01 && e.moving ? e.stuckT + dt : 0;
  if (tooFar || e.stuckT > 250 || wallAhead(level, e, dir) || !floorAhead(level, e, dir)) {
    e.patrolDir = -dir;
    e.pauseT = 600 + Math.random() * 900;
    e.stuckT = 0;
    e.vx = 0;
    e.moving = false;
    return;
  }
  accelerate(e, dir, PATROL_SPEED, dt);
}

function enemyThink(level, e, dt) {
  const p = level.player;
  if (!e.alive) return;
  e.cool = Math.max(0, e.cool - dt);
  e.strikeT = Math.max(0, e.strikeT - dt);
  if (e.stun > 0) {
    e.stun -= dt;
    e.moving = false;
    return;
  }
  if (canSee(e, p)) {
    if (!e.alert) { e.alert = true; level.float(e, '!', '#ffd400'); FX.alert(); }
    e.lostT = 0;
  } else if (e.alert) {
    e.lostT += dt;
    if (e.lostT > 2000 || !p.alive) { e.alert = false; e.home = e.x; e.pauseT = 800; }
  }
  if (!e.alert) { patrol(level, e, dt); return; }

  const dx = p.x - e.x, adx = Math.abs(dx), dy = Math.abs(p.y - e.y), dir = sign(dx) || e.facing;
  if (e.windup > 0) {
    // Προειδοποίηση πριν το χτύπημα: ο παίκτης προλαβαίνει να απομακρυνθεί ή να χτυπήσει πρώτος.
    e.moving = false;
    e.attacking = true;
    e.facing = dir;
    e.windup -= dt;
    if (e.windup <= 0) {
      e.windup = 0;
      e.cool = e.def.cooldown;
      e.strikeT = 160;
      FX.swing();
      if (adx <= 72 && dy <= 60) hurtPlayer(level, dir);
    }
  } else if (adx <= 56 && dy <= 60) {
    e.moving = false;
    e.facing = dir;
    if (e.cool <= 0) e.windup = e.def.windup;
    e.attacking = e.strikeT > 0;
  } else {
    e.attacking = e.strikeT > 0;
    if (!e.onGround || adx <= 20) { e.moving = false; return; }
    if (wallAhead(level, e, dir) || !dropSafe(level, e, dir)) {
      e.vx = 0;
      e.moving = false;
      e.facing = dir;
    } else {
      accelerate(e, dir, e.def.speed, dt);
    }
  }
}

// Ο Valador: φάση 2 κάτω από τη μισή ζωή (πιο γρήγορος, πιο σύντομες προειδοποιήσεις).
function bossThink(level, e, dt) {
  const p = level.player;
  if (!e.alive) return;
  e.hitCd = Math.max(0, e.hitCd - dt);
  e.chargeCd = Math.max(0, e.chargeCd - dt);
  e.leapCd = Math.max(0, e.leapCd - dt);
  e.quakeCd = Math.max(0, e.quakeCd - dt);
  e.timer -= dt;
  const fury = e.lives <= e.maxLives / 2;
  const dx = p.x - e.x, adx = Math.abs(dx), dy = p.y - e.y, dir = sign(dx) || e.facing;
  const enter = (mode, timer) => { e.mode = mode; e.timer = timer; };
  const inContact = adx <= 54 && Math.abs(dy) <= 60;

  switch (e.mode) {
    case 'intro':
      e.moving = false;
      if (e.timer <= 0) enter('stalk', 0);
      break;
    case 'stalk':
      e.attacking = false;
      if (!p.alive) { e.moving = false; break; }
      if (adx <= 95 && Math.abs(dy) <= 80) {
        e.facing = dir;
        e.moving = false;
        FX.warn();
        enter('slashWind', fury ? 380 : 520);
      } else if (e.chargeCd <= 0 && adx > 300 && Math.abs(dy) <= 80 && e.onGround) {
        e.chargeDir = dir;
        e.facing = dir;
        e.moving = false;
        FX.warn();
        enter('chargeWind', fury ? 550 : 800);
      } else if (e.quakeCd <= 0 && e.onGround && dy < -100) {
        // Ο παίκτης κρύβεται ψηλά: χτύπημα στο έδαφος που τραντάζει όλη την αρένα.
        e.moving = false;
        FX.warn();
        enter('quakeWind', fury ? 600 : 850);
      } else if (fury && e.leapCd <= 0 && e.onGround && adx > 160 && adx < 520 && Math.abs(dy) <= 80) {
        e.vy = -0.8;
        e.leapVx = Math.max(-0.5, Math.min(0.5, dx / 1000));
        e.leapCd = fury ? 2600 : 3600;
        FX.warn();
        enter('leap', 150);
      } else if (adx > 30) {
        accelerate(e, dir, fury ? 0.24 : 0.18, dt);
      } else {
        e.moving = false;
      }
      break;
    case 'slashWind':
      e.moving = false;
      if (e.timer <= 0) {
        const fx = (p.x - e.x) * e.facing;
        FX.swing();
        if (fx >= -30 && fx <= 120 && Math.abs(dy) <= 70) hurtPlayer(level, e.facing);
        enter('slash', 200);
      }
      break;
    case 'slash':
      e.attacking = true;
      if (e.timer <= 0) enter('recover', fury ? 550 : 800);
      break;
    case 'recover':
      e.attacking = false;
      e.moving = false;
      if (e.timer <= 0) enter('stalk', 0);
      break;
    case 'chargeWind':
      e.moving = false;
      if (e.timer <= 0) { e.chargeT = 0; enter('charge', 3500); }
      break;
    case 'charge':
      // Ορμάει ευθεία μέχρι να βρει τοίχο· τότε ζαλίζεται και μένει ανοιχτός σε χτυπήματα.
      e.chargeT += dt;
      if (e.chargeT > 100 && e.vx === 0) {
        level.shake = 350;
        FX.thud();
        e.moving = false;
        e.attacking = false;
        e.chargeCd = 3500;
        enter('tired', 2200);
        break;
      }
      e.vx = e.chargeDir * 0.65;
      e.moving = true;
      e.attacking = true;
      e.facing = e.chargeDir;
      if (inContact) hurtPlayer(level, e.chargeDir);
      if (e.timer <= 0) { e.chargeCd = 3000; enter('recover', 600); }
      break;
    case 'leap':
      e.vx = e.leapVx;
      e.moving = true;
      if (e.leapVx) e.facing = sign(e.leapVx);
      if (e.timer <= 0 && e.onGround) {
        level.shake = 200;
        FX.thud();
        if (adx <= 90 && Math.abs(dy) <= 60) hurtPlayer(level, dir);
        e.vx = 0;
        enter('recover', fury ? 450 : 650);
      }
      break;
    case 'quakeWind':
      // Αποφεύγεται μόνο αν ο παίκτης είναι στον αέρα τη στιγμή του χτυπήματος.
      e.moving = false;
      if (e.timer <= 0) {
        level.shake = 450;
        FX.thud();
        if (p.onGround) hurtPlayer(level, dir);
        e.quakeCd = fury ? 2200 : 3000;
        enter('recover', 900);
      }
      break;
    case 'tired':
      e.moving = false;
      if (e.timer <= 0) enter('stalk', 0);
      break;
  }
}

function think(level, dt) {
  const p = level.player, mate = level.companion;
  resolvePlayerAttack(level);
  if (mate) {
    updateBroCharge(level);
    if (level.bro.phase) broUpdate(level, dt);
    else { followPlayer(level, mate, p); companionFight(level, mate, dt); }
    updatePlanes(level, dt);
  }
  for (const c of level.characters) {
    c.flash = Math.max(0, c.flash - dt);
    c.bloodT = Math.max(0, c.bloodT - dt);
    if (c.isPlayer || c.trapDead) continue;
    if (c.boss) bossThink(level, c, dt); else enemyThink(level, c, dt);
  }
  for (const h of level.hearts) {
    if (!h.gained && p.x >= h.x - 60 && p.x <= h.x + 60 && p.y >= h.y - 60 && p.y <= h.y + 60) {
      h.gained = true;
      p.lives++;
      sfx('gainSound');
    }
  }
  // Checkpoint: κάθε CHECKPOINT_EVERY pixels, μόλις ο παίκτης πατήσει σε ασφαλές έδαφος.
  if (p.alive && p.safeGround && p.x >= level.nextCheckpoint && level.nextCheckpoint <= level.lastCheckpoint) {
    level.respawn = { x: p.x, y: p.y };
    level.flags.push({ x: p.x, y: p.y });
    level.nextCheckpoint = (Math.floor(p.x / CHECKPOINT_EVERY) + 1) * CHECKPOINT_EVERY;
    level.toast = { text: 'Checkpoint reached!', t: 2500 };
    if (mate && !mate.rescue) { mate.rescue = true; level.float(p, `${mate.def.name} is ready again`, '#9fd3ff'); }
    sfx('gainSound');
  }
  if (level.toast && (level.toast.t -= dt) <= 0) level.toast = null;
  level.shake = Math.max(0, level.shake - dt);
  for (const f of level.floaters) f.t -= dt;
  level.floaters = level.floaters.filter(f => f.t > 0);
}

// ---------------------------------------------------------------- Σχεδίαση πίστας
function playerFrame(p) {
  const PLAYER = hero();
  if (!p.alive) return PLAYER.death;
  if (p.thrust > 0) return PLAYER.stealth;
  if (p.swing > 0) return PLAYER.attack;
  if (!p.onGround) return p.vy >= 0 ? PLAYER.fall : PLAYER.jump;
  if (p.crouching) return PLAYER.crouch;
  if (p.running) return anim(PLAYER.run, 120);
  return p.moving ? anim(PLAYER.walk, 120) : anim(PLAYER.idle, 300);
}
function enemyFrame(e) {
  const d = e.def;
  if (!e.alive) return d.death;
  if (e.mode === 'tired' || e.mode === 'chargeWind') return d.tired;
  if (e.attacking || e.mode === 'slashWind' || e.mode === 'quakeWind') return d.attack;
  return e.moving ? anim(d.walk, 120) : anim(d.idle, 300);
}
const telegraphing = e => e.alive && (e.windup > 0 || ['slashWind', 'chargeWind', 'quakeWind'].includes(e.mode));

function drawFlag(x, y) {
  const px = x + 78, base = y + 91;
  ctx.fillStyle = '#3b2a1a';
  ctx.fillRect(px, base - 120, 5, 120);
  ctx.fillStyle = '#c8102e';
  ctx.strokeStyle = '#5a0713';
  ctx.lineWidth = 2;
  const wave = Math.sin(clock / 250) * 4;
  ctx.beginPath();
  ctx.moveTo(px + 5, base - 118);
  ctx.lineTo(px + 55, base - 100 + wave);
  ctx.lineTo(px + 5, base - 82);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawGate(level, off) {
  const g = level.gate;
  if (!g) return;
  const x = g.x - off, top = g.y - 250;
  if (x < -150 || x > VW + 150) return;
  const open = level.killed >= level.cfg.goal;
  ctx.fillStyle = '#3b2a1a';
  ctx.fillRect(x - 84, top, 8, 250);
  ctx.fillRect(x + 76, top, 8, 250);
  ctx.fillStyle = open ? '#c8102e' : '#5b5b5b';
  ctx.strokeStyle = open ? '#ffd76a' : '#2c2c2c';
  ctx.lineWidth = 3;
  ctx.fillRect(x - 76, top + 8, 152, 44);
  ctx.strokeRect(x - 76, top + 8, 152, 44);
  text('FINISH', x, top + 16, { size: 26, color: open ? '#ffd76a' : '#bbb' });
  if (!open) text(`Defeat ${level.cfg.goal - level.killed} more`, x, top + 62, { size: 18, color: '#ddd' });
}

// Πόζες της σκηνής BRO. Αν ο συνοδός έχει δικό του φύλλο (def.bro: guard, roar, punch, flex) χρησιμοποιείται αυτό·
// αλλιώς δανείζεται τις κοντινότερες πόζες από το βασικό φύλλο.
function drawBro(level, off) {
  const b = level.bro, c = level.companion, d = c.def;
  const pose = b.phase === 'strike' ? 'punch' : b.phase === 'flex' ? 'flex' : (b.t > BRO_ROAR - 140 ? 'guard' : 'roar');
  const angry = b.phase !== 'flex' ? `rgba(255,40,20,${0.18 + 0.14 * Math.sin(clock / 35)})` : null;
  const jitter = pose === 'roar' ? Math.sin(clock / 14) * 3 : 0;
  ctx.save();
  ctx.translate(Math.round(c.x - off + 48 + jitter), Math.round(c.y + 91));
  const grow = d.bro ? 1.15 : 1.3;          // «φουσκώνει» όσο κρατά η σκηνή
  ctx.scale(grow, grow);
  if (d.bro) {
    const cell = d.bro.cell, i = ['guard', 'roar', 'punch', 'flex'].indexOf(pose), sheet = img[`characters/${d.bro.sheet}`];
    if (b.dir === LEFT) ctx.scale(-1, 1);
    ctx.drawImage(sheet, i * cell, 0, cell, cell, -cell / 2, -(cell - 5), cell, cell);
  } else {
    const frame = { guard: d.idle[0], roar: d.jump, punch: d.attack, flex: d.jump }[pose];
    sprite(img[`characters/${d.sheet}`], frame, -48, -91, b.dir, angry);
  }
  ctx.restore();
}
function drawBubble(cx, bottom, str) {
  const size = 24 * Math.min(ui, 1.5);
  ctx.font = `bold ${size}px ${FONT}`;
  const w = ctx.measureText(str).width + size * 1.4, h = size * 2;
  const x = Math.max(8, Math.min(VW - w - 8, cx - w / 2)), y = Math.max(8, bottom - h - 18), r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.lineTo(cx + 12, y + h);
  ctx.lineTo(cx, y + h + 16);
  ctx.lineTo(cx - 12, y + h);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1c1c1c';
  ctx.stroke();
  ctx.fillStyle = '#b3001b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x + w / 2, y + h / 2 + 1);
}

function renderLevel(level) {
  const off = level.xOffset(), bg = level.background, p = level.player;
  const span = level.w * TILE - VW;
  const factor = span > 0 ? Math.min(0, -(bg.width - VW) / span) : 0;
  const bgX = Math.max(0, off) * factor;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, VW, H);
  ctx.save();
  if (level.shake > 0 && !level.paused) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
  if (bg.width < VW) {
    ctx.drawImage(bg, 0, 0, VW, bg.height);      // φόντο στενότερο από την οθόνη: απλώνεται αντί να επαναληφθεί
  } else {
    ctx.drawImage(bg, bgX, 0);
    ctx.drawImage(bg, bgX + bg.width, 0);
  }

  const c0 = Math.floor(off / TILE), shift = c0 * TILE - off, cols = Math.ceil(VW / TILE);
  for (const layer of level.layers) {
    for (let c = 0; c <= cols; c++) {
      if (c0 + c < 0) continue;
      if (c0 + c >= level.w) break;
      for (let r = 0; r < level.h; r++) {
        const gid = layer[r * level.w + c0 + c];
        if (!gid) continue;
        const t = level.tile(gid);
        ctx.drawImage(t.img, t.sx, t.sy, TILE, TILE, shift + c * TILE, r * TILE, TILE, TILE);
      }
    }
  }
  if (level.n === 4) ctx.drawImage(img['characters/King'], 19000 - off, 752);
  drawGate(level, off);
  for (const f of level.flags) drawFlag(f.x - off, f.y);

  const mate = level.companion;
  if (mate) {
    const mx = mate.x - off;
    if (!level.bro.phase) sprite(img[`characters/${mate.def.sheet}`], companionFrame(mate), mx, mate.y, mate.facing, mate.poof > 0 ? 'rgba(255,255,255,0.8)' : null);
    for (const pl of level.planes) {
      const x = pl.x - off, d = pl.dir || 1;
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#8a8a8a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 16 * d, pl.y);
      ctx.lineTo(x - 12 * d, pl.y - 8);
      ctx.lineTo(x - 5 * d, pl.y);
      ctx.lineTo(x - 12 * d, pl.y + 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  // Πρώτα οι εχθροί, μετά ο παίκτης από πάνω.
  for (const c of [...level.characters.slice(1), p]) {
    if (c.trapDead) continue;
    let x = c.x - off;
    if (x < -96 || x > VW) continue;
    let tint = c.flash > 0 ? 'rgba(255,255,255,0.8)' : null;
    if (c.isPlayer) {
      if (c.alive && c.invuln > 0 && Math.floor(clock / 80) % 2) continue;   // αναβοσβήνει όσο είναι άτρωτος
      sprite(img[`characters/${hero().sheet}`], playerFrame(c), x, c.y, c.facing, tint);
    } else {
      if (telegraphing(c)) {
        if (!tint) tint = `rgba(255,40,40,${0.25 + 0.25 * Math.sin(clock / 40)})`;
        if (c.mode === 'chargeWind') x += Math.sin(clock / 18) * 3;
      }
      sprite(img[`characters/${c.type}`], enemyFrame(c), x, c.y, c.facing, tint);
      if (telegraphing(c)) text('!', x + 48, c.y - 22, { size: 38, color: '#ff3b3b' });
      if (c.mode === 'tired') text('z z z', x + 48, c.y - 8, { size: 20, color: '#9fd3ff' });
      if (c.alive && !c.boss && (c.alert || c.lives < c.maxLives)) {
        const x0 = x + 48 - c.lives * 10;
        for (let i = 0; i < c.lives; i++) ctx.drawImage(img['other/enemy heart'], x0 + i * 20, c.y + 6, 18, 18);
      }
    }
    if (c.bloodT > 0) {
      const frame = Math.min(6, Math.floor((600 - c.bloodT) / 100) + 1);
      ctx.drawImage(img[`blood/blood (${frame})`], x + 20, c.y + 40);
    }
  }
  if (mate && level.bro.phase) drawBro(level, off);
  if (mate && level.bro.bubble > 0) drawBubble(mate.x - off + 48, mate.y - (level.bro.phase ? 30 : 6), BRO_LINE);
  for (const h of level.hearts) if (!h.gained) ctx.drawImage(img['other/heart'], h.x - off, h.y - 15);
  for (const f of level.floaters) {
    ctx.globalAlpha = Math.min(1, f.t / 300);
    text(f.text, f.x - off, f.y - (900 - f.t) * 0.05, { size: f.text === '!' ? 40 : 22, color: f.color });
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // HUD: αριστερά οι ζωές (μέσα από την εγκοπή του κινητού), ο αρχηγός δεξιά ή στο κέντρο σε φαρδιά οθόνη
  const bossX = VW > W ? VW / 2 - 300 : 660;
  ctx.save();
  ctx.translate(safe.left, 0);
  for (let i = 0; i < p.lives; i++) ctx.drawImage(img['other/heart'], i * 70, 0);
  for (let i = 0; i < p.spears; i++) ctx.drawImage(img['other/spear'], i * 70, 70);
  if (level.boss) {
    const b = level.boss, k = Math.max(0, b.lives) / b.maxLives;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    const x = bossX - safe.left;
    ctx.fillRect(x, 22, 600, 26);
    ctx.fillStyle = k <= 0.5 ? '#e0531f' : '#c8102e';
    ctx.fillRect(x + 4, 26, 592 * k, 18);
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, 22, 600, 26);
    text('King Valador', x + 300, 54, { size: 20, color: '#ffd76a' });
  } else {
    const met = level.killed >= level.cfg.goal;
    text(`Defeated  ${level.killed} / ${level.cfg.goal}`, 14, 132, { size: 24 * Math.min(ui, 1.5), align: 'left', color: met ? '#ffd76a' : '#fff' });
  }
  if (mate) {
    // Ένδειξη διάσωσης: το πρόσωπο του συνοδού, σβησμένο όταν έχει ήδη χρησιμοποιηθεί.
    const s = Math.min(ui, 1.5), size = 60 * s, y = (level.boss ? 124 : 132 + 30 * s);
    const [col, r] = mate.def.idle[0];
    ctx.globalAlpha = mate.rescue ? 1 : 0.3;
    ctx.drawImage(img[`characters/${mate.def.sheet}`], col * 96 + 18, r * 96 + 12, 60, 50, 10, y, size, size * 50 / 60);
    ctx.globalAlpha = 1;
    text(mate.rescue ? 'ready' : 'resting', 14 + size, y + size * 0.3, { size: 16 * s, align: 'left', color: mate.rescue ? '#9fd3ff' : '#888' });
    if (broAvailable(level) && !touch.active) {
      const by = y + size * 50 / 60 + 14, pulse = 0.5 + 0.5 * Math.sin(clock / 160);
      ctx.fillStyle = `rgba(200,16,46,${0.75 + 0.25 * pulse})`;
      ctx.strokeStyle = '#ffd76a';
      ctx.lineWidth = 3;
      ctx.fillRect(12, by, 190, 46);
      ctx.strokeRect(12, by, 190, 46);
      text(`BRO!   [ ${bindLabel('bro')} ]`, 107, by + 9, { size: 24, color: '#ffd76a' });
    }
  }
  ctx.restore();
}

// Το tutorial της 1ης πίστας· κάθε μάθημα ολοκληρώνεται μόλις ο παίκτης κάνει την κίνηση.
const LESSONS = [
  [() => `Press ${bindLabel('left')} / ${bindLabel('right')} to MOVE.`, p => p.moving],
  [() => (touch.active ? 'Tap RUN, then move, to RUN.' : `Hold ${bindLabel('run')} while moving to RUN.`), p => p.running],
  [() => `Press ${bindLabel('jump')} to JUMP.`, p => !p.onGround],
  [() => `Press ${bindLabel('attack')} to ATTACK.`, p => p.swing > 0],
  [() => `Hold ${bindLabel('crouch')} to CROUCH. Enemies looking away cannot see you.`, p => p.crouching],
  [() => `While crouching press ${bindLabel('spear')} to throw a SPEAR: it kills instantly.`, p => p.thrust > 0],
  [() => 'Strike an unaware enemy from behind for an instant kill.', (p, level) => level.killed > 0],
];
function levelMessage(level) {
  const k = level.killed, cfg = level.cfg;
  if (level.n === 5) return [];
  if (level.lessons && level.lessons.includes(false)) return [LESSONS[level.lessons.indexOf(false)][0]()];
  if (level.n === 4) {
    return k < cfg.goal
      ? ['This is your greatest battle against King Valador!', 'Break through his army!']
      : ['Victory is ours! Proceed to FINISH to face King Valador!'];
  }
  if (k === 0) return ["You haven't killed anyone! What kind of warrior are you?"];
  if (k >= cfg.enemies) return ['You killed everyone in this level. You are a true warrior! Proceed to FINISH!'];
  if (k >= cfg.goal) return ['You are ready to complete the Level! Proceed to FINISH!'];
  return [];
}

// ---------------------------------------------------------------- Οθόνη πίστας
const PAUSE_MENU = { title: 'Paused', titleSize: 64, color: '#fff', items: ['Resume', 'Restart level', 'Main menu'], hint: 'ESC — resume     R — restart     Q — main menu' };
const OVER_MENU = { title: 'You have fallen', titleSize: 72, color: '#c8102e', items: ['Try again', 'Main menu'], hint: 'ENTER — try again     ESC — main menu' };
// Θέσεις των επιλογών ενός μενού πάνω από την πίστα, προσαρμοσμένες στο μέγεθος της οθόνης.
function overlayLayout(menu) {
  const s = Math.min(ui, 1.5), size = 30 * s, y0 = 280 + menu.titleSize * s + 50;
  return { s, size, items: menu.items.map((label, i) => ({ label, y: y0 + i * 62 * s })), hintY: y0 + menu.items.length * 62 * s + 30 };
}
function drawOverlay(menu, alpha) {
  const lay = overlayLayout(menu);
  shade(alpha);
  text(menu.title, 640, 280, { size: menu.titleSize * lay.s, color: menu.color });
  for (const it of lay.items) button(it.label, 640, it.y, lay.size);
  if (!touch.active) text(menu.hint, 640, lay.hintY, { size: 18, color: '#aaa' });
  drawCursor();
}

states.level = {
  enter(n) {
    game.chosen = n;
    this.level = new Level(n);
    music(`Level ${n} Sound`);
  },
  choose(option) {
    const level = this.level;
    if (option === 'Resume') level.paused = false;
    else if (option === 'Restart level' || option === 'Try again') go('level', 500, level.n);
    else if (option === 'Main menu') go('menu', 800);
  },
  update(dt) {
    const level = this.level, p = level.player;
    const pauseKey = keyHit('Escape') || actPressed('pause');
    if (level.over || level.paused) {
      const lay = overlayLayout(level.over ? OVER_MENU : PAUSE_MENU);
      const clicked = mouse.pressed && lay.items.find(it => hot(it.label, 640, it.y, lay.size));
      if (clicked) this.choose(clicked.label);
      else if (level.over) {
        if (keyHit('Enter') || actPressed('pause')) this.choose('Try again');
        else if (keyHit('Escape')) this.choose('Main menu');
      } else if (pauseKey) this.choose('Resume');
      else if (keyHit('KeyR')) this.choose('Restart level');
      else if (keyHit('KeyQ') || actPressed('back')) this.choose('Main menu');
      return;
    }
    if (level.done) return;
    if (pauseKey) { level.paused = true; return; }
    handleInput(level, dt);
    physics(level, dt);
    think(level, dt);
    if (level.lessons) LESSONS.forEach(([, done], i) => { if (done(p, level)) level.lessons[i] = true; });
    if (!p.alive) { level.over = true; return; }
    const finished = level.n === 5
      ? !level.boss.alive
      : p.x >= level.cfg.length && level.killed >= level.cfg.goal;
    if (finished) {
      level.done = true;
      p.moving = false;
      game.chosen = level.n + 1;
      if (game.chosen > game.level && game.chosen <= 5) saveGame(game.chosen);
      go('book', level.n === 5 ? 5000 : 3000);
    }
  },
  render() {
    const level = this.level;
    renderLevel(level);
    ctx.save();
    ctx.translate(ox, 0);
    // Σε μικρή οθόνη τα μηνύματα μεγαλώνουν, αναδιπλώνονται και κατεβαίνουν κάτω από το HUD.
    const big = ui > 1, size = 22 * ui;
    let y = big ? 132 + 40 * Math.min(ui, 1.5) : 6;
    for (const message of levelMessage(level)) {
      for (const line of wrap(message, big ? 1000 : 1e9, size)) { text(line, 640, y, { size }); y += size * 1.3 + (big ? 0 : 5); }
    }
    if (level.toast) text(level.toast.text, 640, big ? Math.max(y + 20, 330) : 120, { size: 30 * Math.min(ui, 1.5), color: '#ffe08a' });
    if (level.over) drawOverlay(OVER_MENU, 0.65);
    else if (level.paused) drawOverlay(PAUSE_MENU, 0.6);
    ctx.restore();
  },
};

// ---------------------------------------------------------------- Μενού
const MENU_BUTTONS = [
  ['New_Game', 460], ['Load_Chapter', 560], ['Options', 660], ['Credits', 760],
];
const HERO_BOX = { x: 40, y: 700, w: 230, h: 215 };
states.menu = {
  hoverPlayed: false,
  enter() { music('Main_Menu_Music'); },
  hovered() {
    const b = MENU_BUTTONS.find(([name, y]) => over(img[`buttons/${name}`], 549, y));
    return b ? b[0] : null;
  },
  overHero() { return mouse.x >= HERO_BOX.x && mouse.x <= HERO_BOX.x + HERO_BOX.w && mouse.y >= HERO_BOX.y && mouse.y <= HERO_BOX.y + HERO_BOX.h; },
  update() {
    const hover = this.hovered();
    if (mouse.pressed && this.overHero()) {
      const ids = Object.keys(HEROES);
      settings.hero = ids[(ids.indexOf(settings.hero) + 1) % ids.length];
      saveSettings();
      sfx('optionsClick');
    }
    if (mouse.pressed && hover) {
      sfx('swordClick', 0.5);
      if (hover === 'New_Game') {
        game.chosen = 1;
        fadeMusic(3000);
        go('book', 3000);
      } else if (hover === 'Load_Chapter') go('load');
      else if (hover === 'Options') go('options');
      else if (hover === 'Credits') { fadeMusic(2000); go('credits', 2000); }
    }
    if (hover) {
      if (!this.hoverPlayed) { sfx('swordOver'); this.hoverPlayed = true; }
    } else this.hoverPlayed = false;
  },
  render() {
    ctx.drawImage(img['backgrounds/menubg'], 0, 0);
    const hover = this.hovered();
    for (const [name, y] of MENU_BUTTONS) ctx.drawImage(img[`buttons/${name}${name === hover ? '(P)' : ''}`], 549, y);
    // Επιλογή ήρωα: κλικ στο πλαίσιο για αλλαγή.
    const b = HERO_BOX, h = hero(), lit = this.overHero();
    ctx.fillStyle = lit ? 'rgba(0,0,0,0.7)' : 'rgba(0,0,0,0.5)';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = lit ? '#ffd76a' : 'rgba(255,215,106,0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    text('HERO', b.x + b.w / 2, b.y + 10, { size: 16, color: '#ccc' });
    const [col, r] = anim(h.idle, 300), mate = COMPANIONS[h.companion];
    if (mate) {
      const [mc, mr] = anim(mate.idle, 300);
      ctx.drawImage(img[`characters/${mate.sheet}`], mc * 96, mr * 96, 96, 96, b.x + 4, b.y + 30, 136, 136);
    }
    ctx.drawImage(img[`characters/${h.sheet}`], col * 96, r * 96, 96, 96, b.x + b.w / 2 - (mate ? 40 : 72), b.y + 22, 144, 144);
    text(`◀  ${h.name}${mate ? ' & ' + mate.name : ''}  ▶`, b.x + b.w / 2, b.y + 172, { size: mate ? 19 : 24, color: lit ? '#ffd76a' : '#fff' });
    text(`v${VERSION}`, 1266, 928, { size: 16, align: 'right', color: '#ddd' });
    drawCursor();
  },
};

const CHAPTERS = [[424, 195], [967, 748], [340, 707], [925, 260], [655, 490]];
states.load = {
  update() {
    if (keyHit('Escape')) { go('menu'); return; }
    if (!mouse.pressed) return;
    if (over(img['options/back_button'], 10, 10)) { sfx('optionsClick'); go('menu'); return; }
    CHAPTERS.forEach(([cx, cy], i) => {
      if (Math.hypot(mouse.x - cx, mouse.y - cy) > 86) return;
      if (game.level < i + 1) { sfx('error'); return; }
      sfx('optionsClick');
      fadeMusic(3000);
      game.chosen = i + 1;
      go('book', 3000);
    });
  },
  render() {
    ctx.drawImage(img[`chapters/Kingdom Map (${game.level})`], 0, 0);
    ctx.drawImage(img['options/back_button'], 10, 10);
    drawCursor();
  },
};

// Το σπαθί και το στιλέτο «μπαίνουν στη θήκη» όσο χαμηλώνει η ένταση: 1 → 0.5 → 0 → 1.
const swordX = () => 45 + settings.music * 200;
const daggerX = () => 950 + settings.sfx * 100;
const nextVolume = v => (v > 0 ? Math.max(0, v - 0.5) : 1);
states.options = {
  update() {
    if (keyHit('Escape')) { go('menu'); return; }
    if (!mouse.pressed) return;
    const hit = (name, x, y) => over(img[`options/${name}`], x, y);
    if (hit('shieldSmall', 580, 570)) settings.small = true;
    else if (hit('shieldBig', 680, 520)) settings.small = false;
    else if (hit('s', swordX(), 780) || hit('ss', 10, 800)) setMusicVolume(nextVolume(settings.music));
    else if (hit('d', daggerX(), 800) || hit('ds', 950, 800)) settings.sfx = nextVolume(settings.sfx);
    else if (hot('Controls', 640, 880, 34)) { sfx('optionsClick'); go('controls'); return; }
    else if (hit('back_button', 10, 10)) { sfx('optionsClick'); go('menu'); return; }
    else return;
    canvas.classList.toggle('small', settings.small);
    saveSettings();
    sfx('optionsClick');
  },
  render() {
    const o = name => img[`options/${name}`];
    ctx.drawImage(img['backgrounds/menubg'], 0, 0);
    ctx.drawImage(o('optRes'), 530, 470);
    ctx.drawImage(o('shieldSmall'), 580, 570);
    ctx.drawImage(o('shieldBig'), 680, 520);
    ctx.drawImage(o('optMusic'), 70, 730);
    ctx.drawImage(o('s'), swordX(), 780);
    ctx.drawImage(o('ss'), 10, 800);
    ctx.drawImage(o('optSFX'), 900, 730);
    ctx.drawImage(o('d'), daggerX(), 800);
    ctx.drawImage(o('ds'), 950, 800);
    ctx.drawImage(o('back_button'), 10, 10);
    button('Controls', 640, 880, 34);
    drawCursor();
  },
};

const ACTIONS = [
  ['left', 'Move left'], ['right', 'Move right'], ['jump', 'Jump'], ['crouch', 'Crouch'],
  ['run', 'Run'], ['attack', 'Attack'], ['spear', 'Spear (while crouching)'], ['bro', 'Bro (call your brother)'],
];
const rowY = i => 222 + i * 64;
states.controls = {
  waiting: null,
  rowAt() {
    if (mouse.x < 280 || mouse.x > 1000) return -1;
    return ACTIONS.findIndex((a, i) => mouse.y >= rowY(i) - 10 && mouse.y < rowY(i) + 50);
  },
  bind(action, key) {
    // Κάθε πλήκτρο ανήκει σε μία μόνο ενέργεια.
    for (const a of Object.keys(settings.keys)) settings.keys[a] = settings.keys[a].filter(k => k !== key);
    settings.keys[action] = [key];
    saveSettings();
  },
  update() {
    if (keyHit('Escape')) { go('options'); return; }
    if (!mouse.pressed) return;
    const i = this.rowAt();
    if (i >= 0) {
      const action = ACTIONS[i][0];
      this.waiting = action;
      keyCapture = key => {
        keyCapture = null;
        this.waiting = null;
        if (key !== 'Escape') this.bind(action, key);
      };
      sfx('optionsClick');
    } else if (hot('Reset to defaults', 640, 770)) {
      settings.keys = defaultKeys();
      saveSettings();
      sfx('optionsClick');
    } else if (over(img['options/back_button'], 10, 10)) { sfx('optionsClick'); go('options'); }
  },
  leave() { keyCapture = null; this.waiting = null; },
  render() {
    ctx.drawImage(img['backgrounds/menubg'], 0, 0);
    shade(0.72);
    text('Controls', 640, 110, { size: 56, color: '#ffd76a' });
    text('Click an action, then press the new key.', 640, 180, { size: 20, color: '#ccc' });
    const hover = this.rowAt();
    ACTIONS.forEach(([action, label], i) => {
      const y = rowY(i), waiting = this.waiting === action;
      if (i === hover || waiting) {
        ctx.fillStyle = 'rgba(255,215,106,0.15)';
        ctx.fillRect(280, y - 10, 720, 60);
      }
      text(label, 310, y, { size: 28, align: 'left' });
      const list = settings.keys[action].map(keyLabel).join('  or  ') || '— not set —';
      text(waiting ? 'Press a key…' : list, 970, y, { size: 28, align: 'right', color: waiting ? '#ffd76a' : '#9fd3ff' });
    });
    button('Reset to defaults', 640, 770);
    text('Gamepad: stick move · A jump · X attack · Y crouch · B spear · RB run · Start pause', 640, 850, { size: 18, color: '#aaa' });
    ctx.drawImage(img['options/back_button'], 10, 10);
    drawCursor();
  },
};

const CREDIT_SWORDS = ['john', 'anestis', 'faih', 'kostas', 'george', 'maria', 'aris', 'lefteris', 'iwanna'];
states.credits = {
  enter() { this.time = 0; music('creditsMusic'); },
  update(dt) {
    this.time += dt;
    if (keyHit('Enter') || keyHit('Escape') || mouse.pressed || this.time >= CREDIT_SWORDS.length * 3000) {
      fadeMusic(1000);
      go('menu', 1000);
    }
  },
  render() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    const i = Math.min(CREDIT_SWORDS.length - 1, Math.floor(this.time / 3000));
    ctx.drawImage(img[`credits/${CREDIT_SWORDS[i]}Sword`], 300, 400);
    ctx.drawImage(img['credits/developementTeam'], 200, 0);
    ctx.drawImage(img['credits/ESCnotifier'], 10, 910);
  },
};

states.book = {
  enter() {
    this.page = game.chosen;
    music(this.page === 1 ? 'readingMusic' : this.page === 6 ? 'readingMusic3' : 'readingMusic2');
  },
  update() {
    if (keyHit('Escape')) { game.chosen = Math.min(5, game.chosen); go('menu', 800); return; }
    if (!mouse.pressed && !keyHit('Enter') && !keyHit('Space') && !actPressed('jump') && !actPressed('pause')) return;
    fadeMusic(1000);
    if (game.chosen === 6) { game.chosen = 5; go('menu', 1000); }
    else go('level', 1000, game.chosen);
  },
  render() {
    ctx.drawImage(img[`books/Story Book (${this.page})`], 0, 0);
    text(touch.active ? 'Tap to continue' : 'Click to continue', 1260, 925, { size: 18, align: 'right', color: '#f4e6c0' });
    drawCursor();
  },
};

states.start = {
  update() {
    if (mouse.pressed || keysPressed.size) go('menu', 300);
  },
  render() {
    ctx.drawImage(img['backgrounds/menubg'], 0, 0);
    shade(0.55);
    text(touch.active ? 'Tap to begin' : 'Click to begin', 640, 620, { size: 48 * Math.min(ui, 1.5) });
    if (!touch.active) text('F — fullscreen', 640, 690, { size: 20, color: '#ccc' });
    drawCursor();
  },
};

// ---------------------------------------------------------------- Κύριος βρόχος
function tick(dt) {
  clock += dt;
  pollVirtual();
  if (transition) {
    transition.t += dt;
    if (transition.t >= transition.dur) {
      if (transition.phase === 'out') {
        if (state && state.leave) state.leave();
        state = states[transition.name];
        if (state.enter) state.enter(transition.arg);
        transition = { phase: 'in', t: 0, dur: 500 };
      } else {
        transition = null;
      }
    }
  } else if (state) {
    state.update(dt);
  }
  keysPressed.clear();
  mouse.pressed = false;
}

// Προσαρμόζει τον καμβά στην οθόνη. Μόνο σε συσκευή αφής που κρατιέται πλαγιαστά φαρδαίνει η εικόνα.
const safeProbe = document.getElementById('probe');
let layoutTick = 0;
function layout() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const wide = touch.active && vw > vh * 1.34;
  const target = wide ? Math.max(W, Math.min(MAX_VW, Math.round(H * vw / vh / 2) * 2)) : W;
  if (target !== VW) { VW = target; canvas.width = VW; }
  ox = (VW - W) / 2;
  document.body.classList.toggle('wide', wide);
  ui = Math.max(1, Math.min(1.9, 570 / (canvas.clientHeight || H)));
  if (layoutTick++ % 30 === 0) {
    const cs = wide && safeProbe ? getComputedStyle(safeProbe) : null, k = VW / (canvas.clientWidth || VW);
    safe.left = cs ? (parseFloat(cs.paddingLeft) || 0) * k : 0;
    safe.right = cs ? (parseFloat(cs.paddingRight) || 0) * k : 0;
  }
}

function render() {
  layout();
  const level = state === states.level && !transition ? state.level : null;
  document.body.classList.toggle('playing', !!level && !level.paused && !level.over);
  document.body.classList.toggle('bro', !!level && broAvailable(level));
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, VW, H);
  if (state === states.level) {
    state.render();
  } else {
    if (ox > 0) {
      // Στα μενού, οι πλαϊνές λωρίδες γεμίζουν με το φόντο του μενού σκουρυμένο αντί για μαύρο.
      ctx.drawImage(img['backgrounds/menubg'], 0, (H - VW * 0.75) / 2, VW, VW * 0.75);
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(0, 0, VW, H);
    }
    ctx.save();
    ctx.translate(ox, 0);
    if (state) state.render();
    else text(`Loading… ${Math.round(loaded / IMAGES.length * 100)}%`, 640, 450, { size: 36 });
    ctx.restore();
  }
  if (transition) {
    const k = Math.min(1, transition.t / transition.dur);
    ctx.save();
    ctx.translate(ox, 0);
    shade(transition.phase === 'out' ? k : 1 - k);
    ctx.restore();
  }
}

let last = performance.now(), acc = 0;
function frame(now) {
  acc += Math.min(100, now - last);
  last = now;
  while (acc >= STEP) { tick(STEP); acc -= STEP; }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
loadImages().then(() => { state = states.start; });

// Για δοκιμές/αποσφαλμάτωση από την κονσόλα.
window.saldimor = { game, settings, states, go, tick, get state() { return state; }, get view() { return { VW, ox, safe }; } };
})();
