/*
 * Kingdom Of Saldimor — HTML5 έκδοση.
 * Πιστή μεταφορά του αρχικού Java/Slick2D παιχνιδιού σε Canvas 2D, χωρίς βιβλιοθήκες.
 * Η λογική τρέχει σε σταθερό βήμα 60Hz, ώστε οι μετρητές ανά frame του πρωτοτύπου
 * (ζημιά, cooldowns) να συμπεριφέρονται ίδια σε κάθε οθόνη.
 */
(() => {
'use strict';

const W = 1280, H = 960, TILE = 64, STEP = 1000 / 60;
const LEFT = -1, RIGHT = 1;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// ---------------------------------------------------------------- Assets
const IMAGES = [
  'backgrounds/menubg',
  ...range(1, 6).map(i => `blood/blood (${i})`),
  ...range(1, 6).map(i => `books/Story Book (${i})`),
  ...['New_Game', 'Load_Chapter', 'Options', 'Credits'].flatMap(b => [`buttons/${b}`, `buttons/${b}(P)`]),
  ...range(1, 5).map(i => `chapters/Kingdom Map (${i})`),
  ...['Elmar', 'Jungle Knight', 'Port Knight', 'Village Knight', 'Kelfar', 'Valador', 'King'].map(c => `characters/${c}`),
  ...['developementTeam', 'ESCnotifier', 'john', 'anestis', 'faih', 'kostas', 'george', 'maria', 'aris', 'lefteris', 'iwanna']
    .map((n, i) => `credits/${i < 2 ? n : n + 'Sword'}`),
  ...range(1, 5).map(i => `levelsbg/Level ${i}`),
  ...['back_button', 'd', 'ds', 'optMusic', 'optRes', 'optSFX', 's', 'shieldBig', 'shieldSmall', 'ss'].map(o => `options/${o}`),
  ...['CursorB', 'heart', 'enemy heart', 'spear'].map(o => `other/${o}`),
  ...new Set(Object.values(LEVELS).flatMap(l => l.tilesets.map(t => `tilesets/${t.image}`))),
];
const img = {};
let loaded = 0;

function range(a, b) { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; }

function loadImages() {
  return Promise.all(IMAGES.map(name => new Promise(resolve => {
    const im = new Image();
    im.onload = im.onerror = () => { loaded++; resolve(); };
    im.src = encodeURI(`assets/images/${name}.webp`);
    img[name] = im;
  })));
}

// ---------------------------------------------------------------- Ήχος
const audio = { musicVol: 1, sfxVol: 1, cur: null, curName: null, fading: false, fadeId: 0, cache: {} };

function snd(name) {
  return audio.cache[name] || (audio.cache[name] = new Audio(encodeURI(`assets/sounds/${name}.ogg`)));
}
function sfx(name, vol = 1) {
  const a = snd(name);
  a.volume = Math.max(0, Math.min(1, vol * audio.sfxVol));
  a.currentTime = 0;
  a.play().catch(() => {});
}
function sfxPlaying(name) {
  const a = audio.cache[name];
  return !!a && !a.paused && !a.ended;
}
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
  a.volume = audio.musicVol;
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
  audio.musicVol = v;
  if (audio.cur && !audio.fading) audio.cur.volume = v;
}

// ---------------------------------------------------------------- Είσοδος
const keys = new Set(), keysPressed = new Set();
let pad = {}, padPrev = {};
const mouse = { x: 0, y: 0, down: false, pressed: false };

function keyName(e) { return e.code.startsWith('Shift') ? 'Shift' : e.code; }
addEventListener('keydown', e => {
  const k = keyName(e);
  if (k.startsWith('Arrow') || k === 'Space') e.preventDefault();
  if (!e.repeat) keysPressed.add(k);
  keys.add(k);
  if (k === 'KeyF') (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
});
addEventListener('keyup', e => keys.delete(keyName(e)));
addEventListener('blur', () => keys.clear());
function moveMouse(e) {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * W / r.width;
  mouse.y = (e.clientY - r.top) * H / r.height;
}
addEventListener('mousemove', moveMouse);
addEventListener('mousedown', e => { moveMouse(e); if (e.button === 0) mouse.down = mouse.pressed = true; });
addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });

// Χειριστήριο: αριστερός μοχλός/D-pad κίνηση, A άλμα, X επίθεση, Y σκύψιμο, B stealth, RB τρέξιμο.
function pollGamepad() {
  padPrev = pad;
  pad = {};
  const gp = (navigator.getGamepads ? [...navigator.getGamepads()] : []).find(g => g && g.connected);
  if (!gp) return;
  const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
  const ax = gp.axes[0] || 0;
  pad = {
    ArrowLeft: ax < -0.4 || b(14), ArrowRight: ax > 0.4 || b(15),
    ArrowUp: b(0), KeyZ: b(2), ArrowDown: b(3), KeyX: b(1), Shift: b(5),
    Enter: b(9), Escape: b(8),
  };
}
const down = k => keys.has(k) || !!pad[k];
const pressed = k => keysPressed.has(k) || (!!pad[k] && !padPrev[k]);

// ---------------------------------------------------------------- Κατάσταση παιχνιδιού
const game = { level: 1, chosen: 1 };   // level = μέγιστη ξεκλειδωμένη πίστα, chosen = τρέχουσα
try { game.level = Math.min(5, Math.max(1, parseInt(localStorage.getItem('saldimor.level'), 10) || 1)); } catch (e) { /* χωρίς αποθήκευση */ }
function saveGame(level) {
  game.level = level;
  try { localStorage.setItem('saldimor.level', String(level)); } catch (e) { /* χωρίς αποθήκευση */ }
}

let state = null, transition = null, clock = 0;
const states = {};

function go(name, outMs = 500, arg) {
  if (transition) return;
  transition = { phase: 'out', t: 0, dur: outMs, name, arg };
}

// ---------------------------------------------------------------- Σχεδίαση
function text(str, x, y, { size = 22, align = 'center', color = '#fff' } = {}) {
  ctx.font = `bold ${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, size / 6);
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function drawCursor() { ctx.drawImage(img['other/CursorB'], mouse.x, mouse.y); }
function over(image, x, y) {
  return mouse.x >= x && mouse.x <= x + image.width && mouse.y >= y && mouse.y <= y + image.height;
}
function sprite(sheet, [col, row], x, y, facing) {
  if (facing === RIGHT) {
    ctx.drawImage(sheet, col * 96, row * 96, 96, 96, x, y, 96, 96);
  } else {
    ctx.save();
    ctx.translate(x + 96, y);
    ctx.scale(-1, 1);
    ctx.drawImage(sheet, col * 96, row * 96, 96, 96, 0, 0, 96, 96);
    ctx.restore();
  }
}
const anim = (frames, ms) => frames[Math.floor(clock / ms) % frames.length];
const row = (col0, r, n) => range(col0, col0 + n - 1).map(c => [c, r]);

// ---------------------------------------------------------------- Χαρακτήρες
const PLAYER = {
  sheet: 'Elmar', idle: row(3, 2, 3), walk: row(0, 8, 5), run: row(2, 4, 4),
  attack: [2, 6], death: [4, 1], jump: [2, 3], fall: [0, 4], crouch: [0, 1], stealth: [2, 7],
};
const ENEMIES = {
  'Jungle Knight': { idle: row(0, 8, 3), walk: row(0, 6, 4), attack: [0, 1], death: [2, 2] },
  'Port Knight': { idle: row(3, 7, 3), walk: row(0, 6, 4), attack: [0, 1], death: [1, 2] },
  'Village Knight': { idle: row(1, 7, 3), walk: row(2, 5, 4), attack: [5, 1], death: [1, 1] },
  'Kelfar': { idle: row(0, 8, 3), walk: row(0, 6, 4), attack: [1, 4], death: [1, 1] },
  'Valador': { idle: row(2, 7, 3), walk: row(0, 6, 4), attack: [3, 4], death: [5, 1], tired: [1, 2] },
};

function makeCharacter(x, y, facing, bx, bw) {
  return {
    x, y, vx: 0, vy: 0, bx, by: 32, bw, bh: 58, onGround: true, isCharacter: true, facing,
    alive: true, moving: false, running: false, attacking: false, damaged: false,
    lives: 3, damage: 0, maxWalk: 0.15, maxRun: 0.3,
  };
}
function makePlayer() {
  return Object.assign(makeCharacter(100, 741, RIGHT, 31, 35), {
    isPlayer: true, lives: 5, spears: 5, crouching: false, stealthing: false,
  });
}
function makeEnemy(type, x, y, facing) {
  const e = Object.assign(makeCharacter(x, y, facing, 17, 48), {
    type, def: ENEMIES[type], maxWalk: 0.4, vVision: 50, trapDead: false,
  });
  if (type === 'Valador') {
    Object.assign(e, { boss: true, lives: 10, maxWalk: 0.6, tired: false, tiredTime: 0, faceChanges: 0, preFacing: 0 });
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
const LEVEL_CFG = {
  1: { walk: 'leafs', enemies: 20, goal: 12, length: 18833 },
  2: { walk: 'footsteps', enemies: 25, goal: 17, length: 18960 },
  3: { walk: 'leafs', enemies: 28, goal: 23, length: 19000 },
  4: { walk: 'leafs', enemies: 50, goal: 50, length: 18960 },
  5: { walk: 'leafs', enemies: 1, goal: 1, length: 1000 },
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
    this.killed = 0;
    this.enemyHud = 0;
    this.respawn = { x: 100, y: 734 };
    this.flags = [];
    this.nextCheckpoint = CHECKPOINT_EVERY;
    this.lastCheckpoint = this.w * TILE - 1500;
    this.toast = null;
    this.over = false;
    this.done = false;
    this.lessons = n === 1 ? [false, false, false, false, false, false] : null;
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

  xOffset() {
    const maxX = this.w * TILE - 640, px = this.player.x;
    if (px < 640) return 0;
    if (px > maxX) return maxX - 640;
    return Math.trunc(px - 640);
  }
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
    // Επιστροφή στο τελευταίο checkpoint (στο πρωτότυπο: πάντα στην αρχή της πίστας).
    c.x = level.respawn.x;
    c.y = level.respawn.y;
    c.vx = c.vy = 0;
    loseLife(level, c);
  } else {
    c.trapDead = true;
    die(level, c);
  }
}
function loseLife(level, c) {
  c.lives--;
  if (c.lives === 0) die(level, c);
}
function hurt(level, c, limit) {
  c.damage++;
  c.damaged = true;
  if (c.damage >= limit) {
    c.damage = 0;
    loseLife(level, c);
  }
}
function die(level, c) {
  c.alive = false;
  c.moving = false;
  c.damaged = false;
  if (!c.isPlayer) {
    level.player.damaged = false;
    level.killed++;
    if (level.killed % 5 === 0) level.player.spears++;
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

// ---------------------------------------------------------------- Χειρισμός παίκτη (PlayerController.java)
const ctrl = { canAttack: true, canStealth: true, aCooldown: 0, sCooldown: 0 };

function handleInput(level, dt) {
  const p = level.player;
  if (!p.alive) return;
  const left = down('ArrowLeft'), right = down('ArrowRight'), shift = down('Shift');
  const step = () => {
    const s = level.cfg.walk;
    if (!sfxPlaying(s) && p.onGround && !p.crouching) sfx(s);
  };
  if (left) { accelerate(p, LEFT, p.maxWalk, dt); step(); }
  else if (right) { accelerate(p, RIGHT, p.maxWalk, dt); step(); }
  else p.moving = false;

  if ((left || right) && shift) { accelerate(p, left ? LEFT : RIGHT, p.maxRun, dt); p.running = true; }
  else {
    p.running = false;
    if (Math.abs(p.vx) > p.maxWalk) decelerate(p, dt);   // επιστροφή σε ταχύτητα περπατήματος
  }

  if (down('KeyZ')) {
    if (ctrl.canAttack) {
      p.attacking = true;
      ctrl.aCooldown += dt;
      if (ctrl.aCooldown >= 100) { ctrl.canAttack = false; p.attacking = false; }
    }
  } else {
    p.attacking = false;
    ctrl.canAttack = true;
    ctrl.aCooldown = 0;
  }

  if (down('ArrowUp')) jump(p);

  if (down('ArrowDown')) {
    p.crouching = true;
    if (down('KeyX')) {
      if (ctrl.canStealth) {
        if (ctrl.sCooldown === 0 && p.spears > 0) { p.stealthing = true; p.spears--; }
        ctrl.sCooldown += dt;
        if (ctrl.sCooldown >= 120) { ctrl.canStealth = false; p.stealthing = false; }
      }
    } else {
      p.stealthing = false;
      ctrl.canStealth = true;
      ctrl.sCooldown = 0;
    }
  } else {
    p.crouching = false;
  }
}

// ---------------------------------------------------------------- Νοημοσύνη εχθρών (Enemy.java / Valador.java)
function spotted(e, p, dir, hVision) {
  const dx = (p.x - e.x) * dir;
  return dx >= 0 && dx <= hVision && p.y >= e.y - e.vVision && p.y <= e.y + e.vVision;
}
function touches(e, p) {
  if (p.x >= e.x - 48 && p.x <= e.x + 48 && p.y >= e.y - 60 && p.y <= e.y + 60) {
    if (p.facing === e.facing) e.facing = -p.facing;
    return true;
  }
  return false;
}

function enemyThink(level, e, dt) {
  const p = level.player;
  if (!e.alive) return;
  // Σκυμμένος παίκτης δεν φαίνεται από εχθρό που κοιτάζει αλλού.
  const vision = dir => (p.crouching && e.facing === -dir ? 0 : 300);
  let dir = 0;
  if (spotted(e, p, RIGHT, vision(RIGHT))) dir = RIGHT;
  else if (spotted(e, p, LEFT, vision(LEFT))) dir = LEFT;
  if (dir) {
    e.vVision = 500;
    accelerate(e, dir, e.maxWalk, dt);
    level.enemyHud = Math.max(level.enemyHud, e.lives);
  } else {
    e.vVision = 50;
    e.moving = false;
  }
  if (touches(e, p)) {
    e.attacking = true;
    if (p.attacking) hurt(level, e, 5);
    else if (p.stealthing) die(level, e);
    else hurt(level, p, 20);
  } else {
    e.attacking = false;
  }
}

function bossThink(level, e, dt) {
  const p = level.player;
  if (e.alive) {
    e.vVision = 1000;
    let dir = 0;
    if (spotted(e, p, RIGHT, 2500)) dir = RIGHT;
    else if (spotted(e, p, LEFT, 2500)) dir = LEFT;
    if (dir) {
      level.enemyHud = Math.max(level.enemyHud, e.lives);
      if (!e.tired) {
        if (e.preFacing === -dir) e.faceChanges++;
        accelerate(e, dir, e.maxWalk, dt);
        e.preFacing = dir;
      }
    }
    if (!p.onGround && !e.tired) jump(e);
    if (touches(e, p)) {
      if (p.attacking) hurt(level, e, 30);
      else if (!e.tired) { e.attacking = true; hurt(level, p, 30); }
    } else {
      e.attacking = false;
    }
  }
  // Μετά από 10 αλλαγές κατεύθυνσης κουράζεται για 3 δευτερόλεπτα.
  if (e.faceChanges === 10) {
    e.tiredTime += dt;
    e.tired = true;
    e.moving = false;
    e.attacking = false;
  }
  if (e.tiredTime >= 3000) {
    e.tiredTime = 0;
    e.tired = false;
    e.faceChanges = 0;
  }
}

function think(level, dt) {
  const p = level.player;
  if (p.alive && p.onGround && p.running) p.stealthing = false;
  level.enemyHud = 0;
  for (const c of level.characters) {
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
    sfx('gainSound');
  }
  if (level.toast && (level.toast.t -= dt) <= 0) level.toast = null;
}

// ---------------------------------------------------------------- Σχεδίαση πίστας
function playerFrame(p) {
  if (!p.alive) return PLAYER.death;
  if (!p.onGround) return p.vy >= 0 ? PLAYER.fall : PLAYER.jump;
  if (p.running) return anim(PLAYER.run, 120);
  const low = p.stealthing ? PLAYER.stealth : PLAYER.crouch;
  if (p.moving) {
    if (p.attacking) return PLAYER.attack;
    return p.crouching ? low : anim(PLAYER.walk, 120);
  }
  if (p.crouching) return low;
  return p.attacking ? PLAYER.attack : anim(PLAYER.idle, 300);
}
function enemyFrame(e) {
  const d = e.def;
  if (!e.alive) return d.death;
  if (e.tired) return d.tired;
  if (e.attacking) return d.attack;
  return e.moving ? anim(d.walk, 120) : anim(d.idle, 300);
}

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

function renderLevel(level) {
  const off = level.xOffset(), bg = level.background;
  const factor = -(bg.width - W) / (level.w * TILE - W);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(bg, off * factor, 0);
  ctx.drawImage(bg, off * factor + bg.width, 0);

  const c0 = Math.floor(off / TILE), shift = -(off % TILE);
  for (const layer of level.layers) {
    for (let c = 0; c <= 20; c++) {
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
  for (const f of level.flags) drawFlag(f.x - off, f.y);

  const blood = img[`blood/blood (${Math.floor(clock / 100) % 6 + 1})`];
  for (const c of level.characters) {
    if (c.trapDead) continue;
    const x = c.x - off;
    if (x < -96 || x > W) continue;
    if (c.isPlayer) sprite(img['characters/Elmar'], playerFrame(c), x, c.y, c.facing);
    else sprite(img[`characters/${c.type}`], enemyFrame(c), x, c.y, c.facing);
    if (c.damaged) ctx.drawImage(blood, x + 20, c.y + 40);
  }
  for (const h of level.hearts) if (!h.gained) ctx.drawImage(img['other/heart'], h.x - off, h.y - 15);

  const p = level.player;
  for (let i = 0; i < p.lives; i++) ctx.drawImage(img['other/heart'], i * 70, 0);
  for (let i = 0; i < p.spears; i++) ctx.drawImage(img['other/spear'], i * 70, 70);
  for (let i = 0; i < level.enemyHud; i++) ctx.drawImage(img['other/enemy heart'], 1210 - i * 70, 0);
}

const LESSONS = [
  'Press LEFT/RIGHT (LEFT ANALOG) to MOVE.',
  'Press SHIFT + LEFT/RIGHT (RB + LEFT ANALOG) to RUN.',
  'Press UP (A Button) to JUMP.',
  'Press Z (X Button) to ATTACK.',
  'Press DOWN (Y Button) to CROUCH.',
  'While crouching press X (B Button) for a STEALTH KILL.',
];
function levelMessage(level) {
  const k = level.killed, cfg = level.cfg;
  if (level.n === 5) return [];
  if (level.lessons && level.lessons.includes(false)) return [LESSONS[level.lessons.indexOf(false)]];
  if (level.n === 4) {
    return k < 50
      ? ['This is your greatest battle against King Valador!', `Kill every soldier on the battlefield! (${k}/50)`]
      : ['Victory is ours! Proceed to FINISH to kill King Valador!'];
  }
  if (k === 0) return ["You haven't killed anyone! What kind of warrior are you?"];
  if (k >= cfg.enemies) return ['You killed everyone in this level. You are a true warrior! Proceed to FINISH!'];
  if (k >= cfg.goal) return ['You are ready to complete the Level! Proceed to FINISH!'];
  return [`You killed ${k} soldiers! ${cfg.goal - k} remaining to finish this level!`];
}

// ---------------------------------------------------------------- Οθόνες
states.level = {
  enter(n) {
    game.chosen = n;
    this.level = new Level(n);
    Object.assign(ctrl, { canAttack: true, canStealth: true, aCooldown: 0, sCooldown: 0 });
    music(`Level ${n} Sound`);
  },
  update(dt) {
    const level = this.level, p = level.player;
    if (pressed('Escape')) { go('menu', 800); return; }
    if (level.over) {
      if (pressed('Enter')) go('level', 500, level.n);
      return;
    }
    if (level.done) return;
    handleInput(level, dt);
    physics(level, dt);
    think(level, dt);
    if (level.lessons) {
      const done = [p.moving, p.running, !p.onGround, p.attacking, p.crouching, p.stealthing];
      done.forEach((d, i) => { if (d) level.lessons[i] = true; });
    }
    if (!p.alive) { level.over = true; return; }
    const finished = level.n === 5
      ? level.killed >= 1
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
    levelMessage(level).forEach((line, i) => text(line, 640, 6 + i * 34));
    if (level.toast) text(level.toast.text, 640, 120, { size: 30, color: '#ffe08a' });
    if (level.over) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(0, 0, W, H);
      text('You have fallen', 640, 360, { size: 72, color: '#c8102e' });
      text('Press ENTER to try again', 640, 480, { size: 30 });
      text('Press ESC for the main menu', 640, 530, { size: 24, color: '#ccc' });
    }
  },
};

const MENU_BUTTONS = [
  ['New_Game', 460], ['Load_Chapter', 560], ['Options', 660], ['Credits', 760],
];
states.menu = {
  hoverPlayed: false,
  enter() { music('Main_Menu_Music'); },
  hovered() {
    const b = MENU_BUTTONS.find(([name, y]) => over(img[`buttons/${name}`], 549, y));
    return b ? b[0] : null;
  },
  update() {
    const hover = this.hovered();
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
    drawCursor();
  },
};

const CHAPTERS = [[424, 195], [967, 748], [340, 707], [925, 260], [655, 490]];
states.load = {
  update() {
    if (pressed('Escape')) { go('menu'); return; }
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

states.options = {
  swordX: 245, daggerX: 1050,
  update() {
    if (pressed('Escape')) { go('menu'); return; }
    if (!mouse.pressed) return;
    const hit = (name, x, y) => over(img[`options/${name}`], x, y);
    if (hit('shieldSmall', 580, 570)) canvas.classList.add('small');
    else if (hit('shieldBig', 680, 520)) canvas.classList.remove('small');
    else if (hit('s', this.swordX, 780) || hit('ss', 10, 800)) {
      if (this.swordX > 45) { this.swordX -= 100; setMusicVolume(Math.max(0, audio.musicVol - 0.5)); }
      else { this.swordX = 245; setMusicVolume(1); }
    } else if (hit('d', this.daggerX, 800) || hit('ds', 950, 800)) {
      if (this.daggerX > 950) { this.daggerX -= 50; audio.sfxVol = Math.max(0, audio.sfxVol - 0.5); }
      else { this.daggerX = 1050; audio.sfxVol = 1; }
    } else if (hit('back_button', 10, 10)) { sfx('optionsClick'); go('menu'); return; }
    else return;
    sfx('optionsClick');
  },
  render() {
    const o = name => img[`options/${name}`];
    ctx.drawImage(img['backgrounds/menubg'], 0, 0);
    ctx.drawImage(o('optRes'), 530, 470);
    ctx.drawImage(o('shieldSmall'), 580, 570);
    ctx.drawImage(o('shieldBig'), 680, 520);
    ctx.drawImage(o('optMusic'), 70, 730);
    ctx.drawImage(o('s'), this.swordX, 780);
    ctx.drawImage(o('ss'), 10, 800);
    ctx.drawImage(o('optSFX'), 900, 730);
    ctx.drawImage(o('d'), this.daggerX, 800);
    ctx.drawImage(o('ds'), 950, 800);
    ctx.drawImage(o('back_button'), 10, 10);
    drawCursor();
  },
};

const CREDIT_SWORDS = ['john', 'anestis', 'faih', 'kostas', 'george', 'maria', 'aris', 'lefteris', 'iwanna'];
states.credits = {
  enter() { this.time = 0; music('creditsMusic'); },
  update(dt) {
    this.time += dt;
    if (pressed('Enter') || pressed('Escape') || mouse.pressed || this.time >= CREDIT_SWORDS.length * 3000) {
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
    if (pressed('Escape')) { game.chosen = Math.min(5, game.chosen); go('menu', 800); return; }
    if (!mouse.pressed && !pressed('Enter') && !pressed('Space')) return;
    fadeMusic(1000);
    if (game.chosen === 6) { game.chosen = 5; go('menu', 1000); }
    else go('level', 1000, game.chosen);
  },
  render() {
    ctx.drawImage(img[`books/Story Book (${this.page})`], 0, 0);
    text('Click to continue', 1260, 925, { size: 18, align: 'right', color: '#f4e6c0' });
    drawCursor();
  },
};

states.start = {
  update() {
    if (mouse.pressed || keysPressed.size) go('menu', 300);
  },
  render() {
    ctx.drawImage(img['backgrounds/menubg'], 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, W, H);
    text('Click to begin', 640, 620, { size: 48 });
    text('F — fullscreen', 640, 690, { size: 20, color: '#ccc' });
    drawCursor();
  },
};

// ---------------------------------------------------------------- Κύριος βρόχος
function tick(dt) {
  clock += dt;
  pollGamepad();
  if (transition) {
    transition.t += dt;
    if (transition.t >= transition.dur) {
      if (transition.phase === 'out') {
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

function render() {
  if (!state) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    text(`Loading… ${Math.round(loaded / IMAGES.length * 100)}%`, 640, 450, { size: 36 });
    return;
  }
  state.render();
  if (transition) {
    const k = Math.min(1, transition.t / transition.dur);
    ctx.fillStyle = `rgba(0,0,0,${transition.phase === 'out' ? k : 1 - k})`;
    ctx.fillRect(0, 0, W, H);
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
window.saldimor = { game, states, go, tick, get state() { return state; } };
})();
