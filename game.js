/**
 * 钢铁前线：HZY 战场 —— 完整游戏逻辑
 * Canvas 俯视射击 / 坦克大战
 */

const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 640;
const GRID_SIZE = 32;
const MAP_COLS = 22;
const MAP_ROWS = 14;
const MAP_WIDTH = MAP_COLS * GRID_SIZE;
const MAP_HEIGHT = MAP_ROWS * GRID_SIZE;
const MAP_OFFSET_X = (CANVAS_WIDTH - MAP_WIDTH) / 2;
const MAP_OFFSET_Y = (CANVAS_HEIGHT - MAP_HEIGHT) / 2;
const PLAYER_SPAWN_X = MAP_OFFSET_X + MAP_WIDTH / 2;
const PLAYER_SPAWN_Y = MAP_OFFSET_Y + MAP_HEIGHT - 48;
const SPAWN_SAFE_RADIUS = 260; // enemies never spawn inside the player's starting area
const DROP_CHANCE = 0.15;
const SHAKE_DECAY = 2.5;

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const bgImage = new Image();
const gameScript = document.currentScript || (() => { const s = document.getElementsByTagName('script'); return s[s.length - 1]; })();
const staticBase = gameScript.src.replace(/js\/game\.js(\?.*)?$/, '');
bgImage.src = staticBase + 'images/ditu.jpg';

const keys = {};
let skillQueued = false;

// Mouse target position for player movement
let mousePos = { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
let mouseOnCanvas = false;
let moveTarget = null;

function getCanvasMousePos(evt) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = CANVAS_WIDTH / rect.width;
  const scaleY = CANVAS_HEIGHT / rect.height;
  return {
    x: (evt.clientX - rect.left) * scaleX,
    y: (evt.clientY - rect.top) * scaleY
  };
}

canvas.addEventListener('mousemove', e => {
  mousePos = getCanvasMousePos(e);
});
canvas.addEventListener('mouseenter', () => { mouseOnCanvas = true; });
canvas.addEventListener('mouseleave', () => { mouseOnCanvas = false; });

// Game globals
let player;
let enemies = [];
let bullets = [];
let walls = [];
let wallGridSet = new Set();
let items = [];
let particles = [];
let mines = [];
let boss = null;

let score = 0;
let waveIndex = 0;
let waveCountdown = 0;
let spawnQueue = [];
let spawnTimer = 0;
let gameState = 'running'; // running | paused | gameover | victory
let shake = 0;
let alertRed = 0;
let lastTime = 0;

let inventory = { mine: 0, piercing: 0, rapid: 0, shield: 0 };
let effects = { shield: 0, rapid: 0, piercingLeft: 0 };

const ENEMY_TYPES = {
  weak:    { w: 28, h: 28, hp: 10,  speed: 45,  cooldown: 2.5, damage: 6,  color: '#7cfc00', score: 50 },
  light:   { w: 32, h: 32, hp: 25,  speed: 80,  cooldown: 1.6, damage: 10, color: '#adff2f', score: 100 },
  heavy:   { w: 44, h: 44, hp: 60,  speed: 50,  cooldown: 1.8, damage: 14, color: '#ff9f1c', score: 200 },
  suicide: { w: 36, h: 36, hp: 35,  speed: 70,  cooldown: Infinity, damage: 30, color: '#ff2e63', score: 150 },
  elite:   { w: 40, h: 40, hp: 100, speed: 65,  cooldown: 1.0, damage: 12, color: '#bf00ff', score: 500 }
};

const WAVES = [
  { count: 1, types: ['weak'] },       // wave 1: 1 very easy enemy
  { count: 1, types: ['weak'] },       // wave 2: still 1 easy enemy
  { count: 2, types: ['weak'] },       // wave 3: 2 easy enemies
  { count: 1, types: ['light'] },      // wave 4: 1 normal enemy
  { count: 2, types: ['light'] },      // wave 5: 2 normal enemies
  { count: 1, types: ['heavy'] },      // wave 6: 1 tougher enemy
  { count: 3, types: ['light', 'heavy'] },
  { count: 2, types: ['elite'] },
  { type: 'boss' }
];

const ITEM_TYPES = ['health', 'piercing', 'rapid', 'shield', 'mine'];
const ITEM_COLORS = {
  health: '#39ff14',
  piercing: '#ff9f1c',
  rapid: '#00f0ff',
  shield: '#bf00ff',
  mine: '#ff2e63'
};

// HZY brick-wall grid positions (H open-top gate, Z/Y horizontal text)
const WALL_GRID = [
  // H  (cols 2-6, rows 4-8)  open top & bottom, 5 wide x 5 tall
  {x:2,y:4},                              {x:6,y:4},
  {x:2,y:5},                              {x:6,y:5},
  {x:2,y:6},{x:3,y:6},{x:4,y:6},{x:5,y:6},{x:6,y:6},
  {x:2,y:7},                              {x:6,y:7},
  {x:2,y:8},                              {x:6,y:8},
  // Z  (cols 8-12, rows 4-8)  5 wide x 5 tall
  {x:8,y:4},{x:9,y:4},{x:10,y:4},{x:11,y:4},{x:12,y:4},
                                    {x:11,y:5},
                              {x:10,y:6},
                        {x:9,y:7},
  {x:8,y:8},{x:9,y:8},{x:10,y:8},{x:11,y:8},{x:12,y:8},
  // Y  (cols 14-18, rows 4-8)  5 wide x 5 tall
  {x:14,y:4},                        {x:18,y:4},
  {x:15,y:5},                  {x:17,y:5},
  {x:14,y:6},{x:15,y:6},{x:16,y:6},{x:17,y:6},{x:18,y:6},
                        {x:16,y:7},
                        {x:16,y:8}
];

// Scattered orange barrier cover pieces (different colour from HZY)
const BARRIER_GRID = [
  // Left side
  {x:3,y:10},{x:4,y:10},
  {x:3,y:11},
  // Right side
  {x:17,y:10},{x:18,y:10},
  {x:18,y:11},
  // Mid-left / mid-right shelters
  {x:6,y:2},{x:7,y:2},
  {x:14,y:2},{x:15,y:2},
  // Bottom flanks
  {x:5,y:12},{x:6,y:12},
  {x:15,y:12},{x:16,y:12},
  // Top corners
  {x:3,y:1},{x:4,y:1},
  {x:17,y:1},{x:18,y:1}
];

/* -------------------------------------------------------------------------- */
/*  Utilities                                                                 */
/* -------------------------------------------------------------------------- */
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function nowSec() { return performance.now() / 1000; }
function pointInRect(x, y, r) {
  return x > r.x - r.width / 2 && x < r.x + r.width / 2 &&
         y > r.y - r.height / 2 && y < r.y + r.height / 2;
}
function rectIntersect(a, b) {
  return a.x - a.width / 2 < b.x + b.width / 2 &&
         a.x + a.width / 2 > b.x - b.width / 2 &&
         a.y - a.height / 2 < b.y + b.height / 2 &&
         a.y + a.height / 2 > b.y - b.height / 2;
}
function circleRectIntersect(c, r) {
  const cx = clamp(c.x, r.x - r.width / 2, r.x + r.width / 2);
  const cy = clamp(c.y, r.y - r.height / 2, r.y + r.height / 2);
  const dx = c.x - cx;
  const dy = c.y - cy;
  return dx * dx + dy * dy < c.radius * c.radius;
}

function linesIntersect(a1x, a1y, a2x, a2y, b1x, b1y, b2x, b2y) {
  const d = (a2x - a1x) * (b2y - b1y) - (a2y - a1y) * (b2x - b1x);
  if (d === 0) return false;
  const ua = ((b2x - b1x) * (a1y - b1y) - (b2y - b1y) * (a1x - b1x)) / d;
  const ub = ((a2x - a1x) * (a1y - b1y) - (a2y - a1y) * (a1x - b1x)) / d;
  return ua > 0 && ua < 1 && ub > 0 && ub < 1;
}

function segmentRectIntersect(x1, y1, x2, y2, r) {
  if (pointInRect(x1, y1, r) || pointInRect(x2, y2, r)) return true;
  const left = r.x - r.width / 2, right = r.x + r.width / 2;
  const top = r.y - r.height / 2, bottom = r.y + r.height / 2;
  return linesIntersect(x1, y1, x2, y2, left, top, right, top) ||
         linesIntersect(x1, y1, x2, y2, right, top, right, bottom) ||
         linesIntersect(x1, y1, x2, y2, right, bottom, left, bottom) ||
         linesIntersect(x1, y1, x2, y2, left, bottom, left, top);
}

function lineOfSight(a, b) {
  for (const w of walls) {
    if (!w.alive) continue;
    if (segmentRectIntersect(a.x, a.y, b.x, b.y, w)) return false;
  }
  return true;
}

/* -------------------------------------------------------------------------- */
/*  Input                                                                     */
/* -------------------------------------------------------------------------- */
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    e.preventDefault();
  }
  if (e.code === 'KeyP') togglePause();
  if (e.code === 'KeyR') restartGame();
  if (e.code === 'KeyK') skillQueued = true;
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

canvas.addEventListener('mousedown', e => {
  ensureAudio();
  if (e.button === 0 && gameState === 'running') {
    moveTarget = getCanvasMousePos(e);
  }
});

/* -------------------------------------------------------------------------- */
/*  Audio (procedural beeps)                                                  */
/* -------------------------------------------------------------------------- */
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx && AudioCtx) audioCtx = new AudioCtx();
}
function beep(freq = 440, dur = 0.1, type = 'square', vol = 0.05) {
  ensureAudio();
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + dur);
}

/* -------------------------------------------------------------------------- */
/*  Entity factories                                                          */
/* -------------------------------------------------------------------------- */
function createPlayer() {
  return {
    type: 'player',
    x: PLAYER_SPAWN_X,
    y: PLAYER_SPAWN_Y,
    width: 24, height: 24,
    renderScale: 1.7,
    angle: -Math.PI / 2,
    speed: 150,
    turnSpeed: Math.PI,
    hp: 150, maxHp: 150,
    damage: 25,
    cooldown: 0.12,
    lastShot: 0,
    alive: true,
    color: '#00f0ff',
    flash: 0
  };
}

function createEnemy(type, x, y) {
  const t = ENEMY_TYPES[type];
  return {
    type: 'enemy', subtype: type,
    x, y,
    width: t.w * 0.65, height: t.h * 0.65,
    renderScale: 1 / 0.65,
    angle: -Math.PI / 2,
    speed: t.speed,
    hp: t.hp, maxHp: t.hp,
    damage: t.damage,
    cooldown: t.cooldown,
    lastShot: 0,
    alive: true,
    color: t.color,
    score: t.score,
    flash: 0,
    wanderTimer: 0
  };
}

function createBoss() {
  return {
    type: 'boss',
    x: MAP_OFFSET_X + MAP_WIDTH / 2,
    y: MAP_OFFSET_Y - 80,
    width: 80, height: 80,
    renderScale: 1.5,
    angle: Math.PI / 2,
    speed: 40,
    hp: 2000, maxHp: 2000,
    damage: 40,
    cooldown: 1.5,
    lastShot: 0,
    alive: true,
    color: '#ff0000',
    entering: true,
    phase: 1,
    phaseTimer: 0,
    summonTimer: 0,
    flash: 0,
    targetX: MAP_OFFSET_X + MAP_WIDTH / 2
  };
}

function createBullet(owner, x, y, angle, speed, damage, opts = {}) {
  const color = owner === 'player' ? '#00f0ff' : (owner === 'boss' ? '#ff2e63' : '#ff9f1c');
  return {
    type: 'bullet', owner,
    x, y, radius: 4,
    angle, speed, damage,
    alive: true,
    piercing: opts.piercing || false,
    target: opts.target || null,
    color,
    life: 3
  };
}

function createWall(gx, gy, material) {
  // Brick walls are smaller than the grid cell to leave navigable gaps
  const size = material === 'brick' ? 24 : GRID_SIZE;
  const offset = (GRID_SIZE - size) / 2;
  return {
    type: 'wall', material,
    x: MAP_OFFSET_X + gx * GRID_SIZE + offset + size / 2,
    y: MAP_OFFSET_Y + gy * GRID_SIZE + offset + size / 2,
    width: size, height: size,
    hp: Infinity,
    maxHp: Infinity,
    alive: true,
    flash: 0
  };
}

function createItem(x, y, itemType) {
  return {
    type: 'item', itemType,
    x, y, radius: 12,
    alive: true,
    color: ITEM_COLORS[itemType],
    lifetime: 10,
    bobOffset: Math.random() * Math.PI * 2,
    label: itemType[0].toUpperCase()
  };
}

function createMine(x, y) {
  return {
    type: 'mine',
    x, y, radius: 10,
    alive: true,
    color: '#ff2e63',
    armedTimer: 0.5,
    life: 30
  };
}

function createParticle(x, y, color, speed = 120, life = 0.8, size = 3) {
  const a = Math.random() * Math.PI * 2;
  const s = Math.random() * speed;
  return {
    x, y,
    vx: Math.cos(a) * s,
    vy: Math.sin(a) * s,
    color, life, maxLife: life, size
  };
}

/* -------------------------------------------------------------------------- */
/*  Map generation                                                            */
/* -------------------------------------------------------------------------- */
function createMap() {
  walls = [];
  wallGridSet.clear();
  // Steel border
  for (let c = 0; c < MAP_COLS; c++) {
    walls.push(createWall(c, 0, 'steel'));
    walls.push(createWall(c, MAP_ROWS - 1, 'steel'));
  }
  for (let r = 1; r < MAP_ROWS - 1; r++) {
    walls.push(createWall(0, r, 'steel'));
    walls.push(createWall(MAP_COLS - 1, r, 'steel'));
  }
  // HZY brick walls
  WALL_GRID.forEach(p => walls.push(createWall(p.x, p.y, 'brick')));
  // Scattered orange barrier cover
  BARRIER_GRID.forEach(p => walls.push(createWall(p.x, p.y, 'barrier')));
  // Record wall grid cells so spawn logic can keep enemies away from obstacles
  walls.forEach(w => {
    const gx = Math.round((w.x - MAP_OFFSET_X - GRID_SIZE / 2) / GRID_SIZE);
    const gy = Math.round((w.y - MAP_OFFSET_Y - GRID_SIZE / 2) / GRID_SIZE);
    wallGridSet.add(`${gx},${gy}`);
  });
}

/* -------------------------------------------------------------------------- */
/*  Game flow                                                                 */
/* -------------------------------------------------------------------------- */
function initGame() {
  createMap();
  player = createPlayer();
  enemies = [];
  bullets = [];
  items = [];
  particles = [];
  mines = [];
  boss = null;

  score = 0;
  waveIndex = 0;
  spawnQueue = [];
  spawnTimer = 0;
  inventory = { mine: 0, piercing: 0, rapid: 0, shield: 0 };
  effects = { shield: 0, rapid: 0, piercingLeft: 0 };
  shake = 0;
  alertRed = 0;
  gameState = 'running';

  document.querySelectorAll('.overlay').forEach(o => o.classList.add('hidden'));
  startWave(0);
  updateHUD();
}

function startWave(idx) {
  waveIndex = idx;
  const wave = WAVES[idx];
  waveCountdown = 2.0;

  if (wave.type === 'boss') {
    boss = createBoss();
    spawnQueue = [];
    addBanner('WARNING: BOSS APPROACHING');
    triggerShake(1.0);
    beep(150, 0.5, 'sawtooth', 0.08);
  } else {
    spawnQueue = [];
    for (let i = 0; i < wave.count; i++) {
      const t = wave.types[Math.floor(Math.random() * wave.types.length)];
      spawnQueue.push(t);
    }
    addBanner(`WAVE ${idx + 1}`);
  }
}

function addBanner(text) {
  const el = document.getElementById('wave-banner');
  el.textContent = text;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 1500);
}

function togglePause() {
  if (gameState === 'gameover' || gameState === 'victory') return;
  if (gameState === 'running') {
    gameState = 'paused';
    document.getElementById('overlay-pause').classList.remove('hidden');
  } else {
    gameState = 'running';
    document.getElementById('overlay-pause').classList.add('hidden');
  }
}

function restartGame() {
  initGame();
}

function setGameOver() {
  gameState = 'gameover';
  document.getElementById('overlay-gameover').classList.remove('hidden');
  beep(110, 0.8, 'sawtooth', 0.12);
}

function setVictory() {
  if (gameState === 'victory') return;
  gameState = 'victory';
  document.getElementById('overlay-victory').classList.remove('hidden');
  beep(880, 0.6, 'square', 0.08);
}

function triggerShake(amount) {
  shake = Math.min(shake + amount, 1.5);
}

/* -------------------------------------------------------------------------- */
/*  Movement & collision helpers                                              */
/* -------------------------------------------------------------------------- */
function moveTank(tank, nx, ny) {
  const prevX = tank.x;
  const prevY = tank.y;
  let finalX = prevX;
  let finalY = prevY;

  // Try the intended diagonal move first
  tank.x = nx; tank.y = ny;
  if (!walls.some(w => w.alive && rectIntersect(tank, w))) {
    finalX = nx; finalY = ny;
  } else {
    // Diagonal blocked: try sliding along X only
    tank.y = prevY;
    if (!walls.some(w => w.alive && rectIntersect(tank, w))) {
      finalX = nx; finalY = prevY;
    } else {
      // X slide blocked: try sliding along Y only
      tank.x = prevX;
      tank.y = ny;
      if (!walls.some(w => w.alive && rectIntersect(tank, w))) {
        finalX = prevX; finalY = ny;
      }
    }
  }

  tank.x = clamp(finalX, tank.width / 2, CANVAS_WIDTH - tank.width / 2);
  tank.y = clamp(finalY, tank.height / 2, CANVAS_HEIGHT - tank.height / 2);
}

function randomSpawnPos() {
  const minPlayerDist = 220;
  const candidates = [];
  for (let c = 1; c < MAP_COLS - 1; c++) {
    for (let r = 1; r < MAP_ROWS - 1; r++) {
      // Keep at least one empty grid cell between the spawn cell and any wall
      let nearWall = false;
      for (let dc = -1; dc <= 1 && !nearWall; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (wallGridSet.has(`${c + dc},${r + dr}`)) {
            nearWall = true;
            break;
          }
        }
      }
      if (nearWall) continue;
      const x = MAP_OFFSET_X + c * GRID_SIZE + GRID_SIZE / 2;
      const y = MAP_OFFSET_Y + r * GRID_SIZE + GRID_SIZE / 2;
      if (player && dist({ x, y }, player) < minPlayerDist) continue;
      if (Math.hypot(x - PLAYER_SPAWN_X, y - PLAYER_SPAWN_Y) < SPAWN_SAFE_RADIUS) continue;
      candidates.push({ x, y });
    }
  }
  if (candidates.length > 0) {
    const idx = Math.floor(Math.random() * candidates.length);
    return candidates[idx];
  }
  // Ultimate fallback: a guaranteed open spot at the top
  return { x: MAP_OFFSET_X + MAP_WIDTH / 2, y: MAP_OFFSET_Y + 60 };
}

function spawnEnemyAt(type, x, y) {
  enemies.push(createEnemy(type, x, y));
}

/* -------------------------------------------------------------------------- */
/*  Combat                                                                    */
/* -------------------------------------------------------------------------- */
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function getAimAssistAngle(baseAngle) {
  let best = null;
  let bestDiff = Infinity;
  const targets = enemies.slice();
  if (boss && boss.alive) targets.push(boss);
  for (const t of targets) {
    if (!t.alive) continue;
    const a = Math.atan2(t.y - player.y, t.x - player.x);
    const d = Math.abs(angleDiff(a, baseAngle));
    if (d < 0.35 && d < bestDiff) { // ~20 degrees
      bestDiff = d;
      best = a;
    }
  }
  return best;
}

function getAimAssistTarget(baseAngle) {
  let best = null;
  let bestDiff = Infinity;
  const targets = enemies.slice();
  if (boss && boss.alive) targets.push(boss);
  for (const t of targets) {
    if (!t.alive) continue;
    const a = Math.atan2(t.y - player.y, t.x - player.x);
    const d = Math.abs(angleDiff(a, baseAngle));
    if (d < 0.35 && d < bestDiff) {
      bestDiff = d;
      best = t;
    }
  }
  return best;
}

function shoot(owner, aimAssist = false) {
  const n = nowSec();
  let cd = owner.cooldown;
  if (owner.type === 'player' && effects.rapid > 0) cd *= 0.5;
  if (n - owner.lastShot < cd) return false;
  owner.lastShot = n;

  let piercing = false;
  if (owner.type === 'player' && effects.piercingLeft > 0) {
    piercing = true;
    effects.piercingLeft--;
  }

  const speed = owner.type === 'boss' ? 250 : (owner.type === 'player' ? 500 : 280);
  let angle = owner.angle;
  let target = null;
  if (aimAssist && owner.type === 'player') {
    const assisted = getAimAssistAngle(angle);
    if (assisted !== null) angle = assisted;
    target = getAimAssistTarget(angle);
  }
  const ownerName = owner.type === 'player' ? 'player' : (owner.type === 'boss' ? 'boss' : 'enemy');
  let spawnDist = owner.width ? owner.width / 2 + 10 : 45;
  if (target) {
    const distToTarget = Math.hypot(target.x - owner.x, target.y - owner.y);
    const targetRadius = Math.max(target.width, target.height) / 2;
    // If the target is very close, spawn the bullet at its near edge instead of beyond it
    spawnDist = Math.min(spawnDist, Math.max(owner.width / 2 + 2, distToTarget - targetRadius - 4));
  }
  const bx = owner.x + Math.cos(angle) * spawnDist;
  const by = owner.y + Math.sin(angle) * spawnDist;
  bullets.push(createBullet(ownerName, bx, by, angle, speed, owner.damage, { piercing, target }));
  beep(owner.type === 'player' ? 520 : 320, 0.06, 'square', 0.03);
  return true;
}

function fanShoot(owner, count, spreadStep) {
  const n = nowSec();
  if (n - owner.lastShot < owner.cooldown) return;
  owner.lastShot = n;
  const base = owner.angle;
  const start = -((count - 1) / 2) * spreadStep;
  const ownerName = owner.type === 'boss' ? 'boss' : 'enemy';
  for (let i = 0; i < count; i++) {
    const angle = base + start + i * spreadStep;
    const r = owner.width ? owner.width / 2 + 10 : 45;
    bullets.push(createBullet(ownerName,
      owner.x + Math.cos(angle) * r,
      owner.y + Math.sin(angle) * r,
      angle, 260, owner.damage));
  }
  beep(220, 0.15, 'sawtooth', 0.06);
}

function damagePlayer(amount) {
  if (effects.shield > 0) return;
  player.hp -= amount;
  player.flash = 0.2;
  triggerShake(0.3);
  beep(180, 0.12, 'sawtooth', 0.06);
  if (player.hp <= 0) {
    player.hp = 0;
    player.alive = false;
    setGameOver();
  }
}

function tryDropItem(x, y) {
  if (Math.random() < DROP_CHANCE) {
    const type = ITEM_TYPES[Math.floor(Math.random() * ITEM_TYPES.length)];
    items.push(createItem(x, y, type));
  }
}

function useSkill() {
  if (inventory.mine > 0) {
    mines.push(createMine(player.x, player.y));
    inventory.mine--;
    beep(150, 0.12, 'square', 0.08);
  } else if (inventory.shield > 0) {
    effects.shield = 3.0;
    inventory.shield--;
    beep(300, 0.15, 'sine', 0.08);
  } else if (inventory.rapid > 0) {
    effects.rapid = 3.0;
    inventory.rapid--;
    beep(600, 0.15, 'sawtooth', 0.05);
  } else if (inventory.piercing > 0) {
    effects.piercingLeft += 5;
    inventory.piercing--;
    beep(450, 0.1, 'square', 0.05);
  }
}

function explodeAt(x, y, count, color) {
  for (let i = 0; i < count; i++) {
    particles.push(createParticle(x, y, color, 160, 0.5 + Math.random() * 0.6, 2 + Math.random() * 3));
  }
  beep(120 + Math.random() * 80, 0.2, 'sawtooth', 0.06);
}

/* -------------------------------------------------------------------------- */
/*  Update systems                                                            */
/* -------------------------------------------------------------------------- */
function updateEffects(dt) {
  if (effects.shield > 0) effects.shield -= dt;
  if (effects.rapid > 0) effects.rapid -= dt;
}

function updatePlayer(dt) {
  if (!player.alive) return;
  if (skillQueued) {
    useSkill();
    skillQueued = false;
  }

  // Mouse click moves the tank; mouse position also controls aim
  const speed = player.speed * (effects.rapid > 0 ? 1.2 : 1);
  if (mouseOnCanvas) {
    player.angle = Math.atan2(mousePos.y - player.y, mousePos.x - player.x);
  }

  if (moveTarget) {
    const dx = moveTarget.x - player.x;
    const dy = moveTarget.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d > 6) {
      const moveDist = Math.min(d, speed * dt);
      const nx = player.x + (dx / d) * moveDist;
      const ny = player.y + (dy / d) * moveDist;
      moveTank(player, nx, ny);
    } else {
      moveTarget = null;
    }
  }

  if (keys['Space']) shoot(player, true);
  if (player.flash > 0) player.flash -= dt;
}

function updateEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (!e.alive) {
      enemies.splice(i, 1);
      continue;
    }
    if (e.subtype === 'suicide') updateSuicide(e, dt);
    else updateChaser(e, dt);
    if (e.flash > 0) e.flash -= dt;
  }
}

function updateChaser(e, dt) {
  const d = dist(e, player);
  const desired = Math.atan2(player.y - e.y, player.x - e.x);
  e.angle = desired;

  const nx = e.x + Math.cos(e.angle) * e.speed * dt;
  const ny = e.y + Math.sin(e.angle) * e.speed * dt;
  moveTank(e, nx, ny);

  if (e.subtype === 'elite') {
    if (d < 360 && lineOfSight(e, player)) fanShoot(e, 3, 0.25);
  } else if (d < 300 && e.cooldown !== Infinity && lineOfSight(e, player)) {
    shoot(e);
  }

  if (rectIntersect(e, player)) {
    damagePlayer(e.damage * dt * 2);
  }
}

function updateSuicide(e, dt) {
  const d = dist(e, player);
  const desired = Math.atan2(player.y - e.y, player.x - e.x);
  e.angle = desired;

  const speed = d < 180 ? e.speed * 1.6 : e.speed;
  const nx = e.x + Math.cos(e.angle) * speed * dt;
  const ny = e.y + Math.sin(e.angle) * speed * dt;
  moveTank(e, nx, ny);

  if (d < e.width / 2 + player.width / 2 + 2) {
    explodeAt(e.x, e.y, 60, '#ff2e63');
    damagePlayer(e.damage);
    triggerShake(0.5);
    e.alive = false;
  }
}

function updateBoss(dt) {
  if (!boss || !boss.alive) return;
  const b = boss;
  b.phaseTimer += dt;

  if (b.entering) {
    b.y += b.speed * dt;
    if (b.y >= MAP_OFFSET_Y + 100) {
      b.entering = false;
      b.phaseTimer = 0;
      triggerShake(0.5);
    }
    return;
  }

  const ratio = b.hp / b.maxHp;
  b.phase = ratio > 0.7 ? 1 : (ratio > 0.35 ? 2 : 3);

  if (b.phase === 1) {
    b.targetX = MAP_OFFSET_X + MAP_WIDTH / 2 + Math.sin(b.phaseTimer * 0.7) * 240;
    const dx = b.targetX - b.x;
    b.x += Math.sign(dx) * Math.min(Math.abs(dx), b.speed * dt);
  } else {
    const desired = Math.atan2(player.y - b.y, player.x - b.x);
    b.angle = desired;
    const spd = b.phase === 2 ? 70 : 100;
    const nx = b.x + Math.cos(desired) * spd * dt;
    const ny = b.y + Math.sin(desired) * spd * dt;
    moveTank(b, nx, ny);
  }

  b.x = clamp(b.x, MAP_OFFSET_X + b.width / 2, MAP_OFFSET_X + MAP_WIDTH - b.width / 2);
  b.y = clamp(b.y, MAP_OFFSET_Y + b.height / 2, MAP_OFFSET_Y + MAP_HEIGHT - b.height / 2);

  const n = nowSec();
  if (b.phase === 1) {
    if (n - b.lastShot > 1.5) shoot(b);
  } else if (b.phase === 2) {
    if (n - b.lastShot > 1.0) fanShoot(b, 5, 0.2);
    b.summonTimer += dt;
    if (b.summonTimer > 6) {
      const p1 = randomSpawnPos();
      const p2 = randomSpawnPos();
      spawnEnemyAt('elite', p1.x, p1.y);
      spawnEnemyAt('elite', p2.x, p2.y);
      b.summonTimer = 0;
    }
  } else {
    alertRed = 0.3;
    if (n - b.lastShot > 0.15) {
      const rainX = MAP_OFFSET_X + Math.random() * MAP_WIDTH;
      bullets.push(createBullet('boss', rainX, MAP_OFFSET_Y, Math.PI / 2, 260, 15));
    }
    if (n - b.lastShot > 0.8) shoot(b);
  }

  if (rectIntersect(b, player)) damagePlayer(40 * dt);
  if (b.flash > 0) b.flash -= dt;
}

function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += Math.cos(b.angle) * b.speed * dt;
    b.y += Math.sin(b.angle) * b.speed * dt;
    b.life -= dt;

    // Slight homing for player bullets when a target is locked on
    if (b.owner === 'player' && b.target && b.target.alive) {
      const desired = Math.atan2(b.target.y - b.y, b.target.x - b.x);
      const turn = Math.max(-0.08, Math.min(0.08, angleDiff(desired, b.angle)));
      b.angle += turn;
    }

    if (b.life <= 0 || b.x < 0 || b.x > CANVAS_WIDTH || b.y < 0 || b.y > CANVAS_HEIGHT) {
      bullets.splice(i, 1);
      continue;
    }

    // Walls are indestructible cover: bullets always stop here
    let hitWall = false;
    for (const w of walls) {
      if (!w.alive) continue;
      if (circleRectIntersect(b, w)) {
        w.flash = 0.1;
        hitWall = true;
        break;
      }
    }
    if (hitWall) {
      bullets.splice(i, 1);
      continue;
    }

    if (b.owner === 'player') {
      for (const e of enemies) {
        if (!e.alive) continue;
        if (circleRectIntersect(b, e)) {
          e.hp -= b.damage;
          e.flash = 0.15;
          b.alive = false;
          if (e.hp <= 0) {
            e.alive = false;
            score += e.score;
            tryDropItem(e.x, e.y);
            explodeAt(e.x, e.y, 50, e.color);
          } else {
            beep(600, 0.04, 'square', 0.02);
          }
          break;
        }
      }
      if (b.alive && boss && boss.alive && circleRectIntersect(b, boss)) {
        boss.hp -= b.damage;
        boss.flash = 0.15;
        b.alive = false;
        if (boss.hp <= 0) {
          boss.alive = false;
          score += 5000;
          explodeAt(boss.x, boss.y, 120, '#ff0000');
          triggerShake(1.5);
          setVictory();
        }
      }
    } else {
      if (circleRectIntersect(b, player)) {
        damagePlayer(b.damage);
        b.alive = false;
      }
    }

    if (!b.alive) bullets.splice(i, 1);
  }
}

function updateItems(dt) {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    it.lifetime -= dt;
    it.bobOffset += dt * 4;
    if (it.lifetime <= 0) {
      items.splice(i, 1);
      continue;
    }
    if (dist(it, player) < it.radius + player.width / 2) {
      applyItem(it.itemType);
      items.splice(i, 1);
    }
  }
}

function applyItem(type) {
  beep(880, 0.12, 'sine', 0.05);
  switch (type) {
    case 'health': player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.3); break;
    case 'piercing': inventory.piercing++; break;
    case 'rapid': inventory.rapid++; break;
    case 'shield': inventory.shield++; break;
    case 'mine': inventory.mine++; break;
  }
}

function updateMines(dt) {
  for (let i = mines.length - 1; i >= 0; i--) {
    const m = mines[i];
    m.life -= dt;
    if (m.armedTimer > 0) m.armedTimer -= dt;
    if (m.life <= 0) {
      mines.splice(i, 1);
      continue;
    }
    if (m.armedTimer <= 0) {
      let triggered = false;
      for (const e of enemies) {
        if (!e.alive) continue;
        if (dist(m, e) < m.radius + e.width / 2 + 12) {
          triggered = true;
          break;
        }
      }
      if (!triggered && boss && boss.alive && dist(m, boss) < m.radius + boss.width / 2 + 12) {
        triggered = true;
      }

      if (triggered) {
        explodeAt(m.x, m.y, 80, '#ff2e63');
        triggerShake(0.5);
        const targets = enemies.slice();
        if (boss) targets.push(boss);
        for (const t of targets) {
          if (!t.alive) continue;
          if (dist(m, t) < 90) {
            t.hp -= 100;
            t.flash = 0.2;
            if (t.hp <= 0) {
              t.alive = false;
              if (t.type === 'boss') {
                setVictory();
              } else {
                score += t.score;
                explodeAt(t.x, t.y, 60, t.color);
              }
            }
          }
        }
        mines.splice(i, 1);
      }
    }
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function updateWave(dt) {
  if (waveCountdown > 0) {
    waveCountdown -= dt;
    return;
  }

  if (spawnQueue.length > 0) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      const type = spawnQueue.shift();
      const pos = randomSpawnPos();
      spawnEnemyAt(type, pos.x, pos.y);
      spawnTimer = 0.8;
    }
    return;
  }

  const bossAlive = boss && boss.alive;
  if (enemies.length === 0 && !bossAlive) {
    if (waveIndex < WAVES.length - 1) startWave(waveIndex + 1);
    else setVictory();
  }
}

function update(dt) {
  if (gameState !== 'running') return;
  updateEffects(dt);
  updatePlayer(dt);
  updateEnemies(dt);
  updateBoss(dt);
  updateBullets(dt);
  updateItems(dt);
  updateMines(dt);
  updateParticles(dt);
  updateWave(dt);

  if (shake > 0) shake = Math.max(0, shake - dt * SHAKE_DECAY);
  if (alertRed > 0) alertRed = Math.max(0, alertRed - dt);
  updateHUD();
}

/* -------------------------------------------------------------------------- */
/*  Rendering                                                                 */
/* -------------------------------------------------------------------------- */
function drawTank(tank) {
  const s = tank.renderScale || 1;
  ctx.save();
  ctx.translate(tank.x, tank.y);
  ctx.rotate(tank.angle);
  ctx.scale(s, s);

  ctx.shadowBlur = 12;
  ctx.shadowColor = tank.color;

  // Tracks
  ctx.fillStyle = '#111';
  ctx.fillRect(-tank.width / 2, -tank.height / 2 + 2, 6, tank.height - 4);
  ctx.fillRect(tank.width / 2 - 6, -tank.height / 2 + 2, 6, tank.height - 4);

  // Body
  ctx.fillStyle = tank.color;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(-tank.width / 2 + 6, -tank.height / 2 + 6, tank.width - 12, tank.height - 12);
  ctx.globalAlpha = 1;

  // Barrel
  ctx.fillRect(0, -3, tank.width / 2 + 12, 6);

  // Turret cap
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  if (tank.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(1, tank.flash * 5)})`;
    ctx.fillRect(tank.x - tank.width * s / 2, tank.y - tank.height * s / 2, tank.width * s, tank.height * s);
  }

  if (tank.type === 'enemy') drawHPBar(tank);
}

function drawBoss() {
  const b = boss;
  const s = b.renderScale || 1;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  ctx.scale(s, s);

  ctx.shadowBlur = 28;
  ctx.shadowColor = b.color;

  ctx.fillStyle = 'rgba(255,0,0,0.18)';
  ctx.fillRect(-b.width / 2, -b.height / 2, b.width, b.height);
  ctx.strokeStyle = b.color;
  ctx.lineWidth = 4;
  ctx.strokeRect(-b.width / 2, -b.height / 2, b.width, b.height);

  // Inner core
  ctx.fillStyle = b.color;
  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.fill();

  // Main barrel
  ctx.fillRect(0, -6, b.width / 2 + 18, 12);
  // Side turrets
  ctx.fillRect(-10, -b.height / 2 + 8, 20, 8);
  ctx.fillRect(-10, b.height / 2 - 16, 20, 8);

  ctx.restore();

  if (b.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(1, b.flash * 5)})`;
    ctx.fillRect(b.x - b.width * s / 2, b.y - b.height * s / 2, b.width * s, b.height * s);
  }
  drawHPBar(b, b.width * s, 12);
}

function drawHPBar(entity, w = entity.width, h = 4) {
  const ratio = Math.max(0, entity.hp / entity.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(entity.x - w / 2, entity.y - entity.height / 2 - 10, w, h);
  ctx.fillStyle = ratio > 0.5 ? '#00f0ff' : (ratio > 0.25 ? '#ff9f1c' : '#ff2e63');
  ctx.fillRect(entity.x - w / 2, entity.y - entity.height / 2 - 10, w * ratio, h);
}

function drawLockOn() {
  if (!player.alive || !mouseOnCanvas) return;
  const target = getAimAssistAngle(player.angle);
  if (target === null) return;
  // Find the actual target entity to draw the bracket around it
  let best = null;
  let bestDiff = Infinity;
  const targets = enemies.slice();
  if (boss && boss.alive) targets.push(boss);
  for (const t of targets) {
    if (!t.alive) continue;
    const a = Math.atan2(t.y - player.y, t.x - player.x);
    const d = Math.abs(angleDiff(a, player.angle));
    if (d < 0.35 && d < bestDiff) {
      bestDiff = d;
      best = t;
    }
  }
  if (!best) return;
  const r = Math.max(best.width, best.height) / 2 + 10;
  ctx.save();
  ctx.strokeStyle = '#ff2e63';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 10;
  ctx.shadowColor = '#ff2e63';
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.arc(best.x, best.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawWall(w) {
  if (!w.alive) return;
  ctx.save();
  ctx.translate(w.x, w.y);
  if (w.material === 'steel') {
    ctx.fillStyle = '#2a2f36';
    ctx.strokeStyle = 'rgba(0,240,255,0.25)';
    ctx.lineWidth = 1;
    ctx.fillRect(-w.width / 2, -w.height / 2, w.width, w.height);
    ctx.strokeRect(-w.width / 2, -w.height / 2, w.width, w.height);
    ctx.fillStyle = '#555';
    [[-14,-14],[14,-14],[-14,14],[14,14]].forEach(p => ctx.fillRect(p[0] - 1, p[1] - 1, 2, 2));
  } else if (w.material === 'barrier') {
    // Orange defensive barriers, visually distinct from HZY brick
    ctx.fillStyle = '#b86e00';
    ctx.strokeStyle = '#ff9f1c';
    ctx.lineWidth = 2;
    ctx.shadowBlur = 8;
    ctx.shadowColor = '#ff9f1c';
    ctx.fillRect(-w.width / 2, -w.height / 2, w.width, w.height);
    ctx.strokeRect(-w.width / 2, -w.height / 2, w.width, w.height);
    ctx.fillStyle = '#ff9f1c';
    ctx.fillRect(-w.width / 2 + 4, -w.height / 2 + 4, w.width - 8, 4);
    ctx.fillRect(-w.width / 2 + 4, w.height / 2 - 8, w.width - 8, 4);
  } else {
    ctx.fillStyle = '#8b4513';
    ctx.strokeStyle = '#5c2e0c';
    ctx.lineWidth = 1;
    ctx.fillRect(-w.width / 2, -w.height / 2, w.width, w.height);
    ctx.strokeRect(-w.width / 2, -w.height / 2, w.width, w.height);
    ctx.beginPath();
    ctx.moveTo(-w.width / 2, 0); ctx.lineTo(w.width / 2, 0);
    ctx.moveTo(0, -w.height / 2); ctx.lineTo(0, w.height / 2);
    ctx.stroke();
  }
  if (w.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${w.flash * 5})`;
    ctx.fillRect(-w.width / 2, -w.height / 2, w.width, w.height);
  }
  ctx.restore();
}

function drawBullet(b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  ctx.shadowBlur = 8;
  ctx.shadowColor = b.color;
  ctx.fillStyle = b.color;
  ctx.beginPath();
  ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.35;
  ctx.fillRect(-12, -b.radius / 2, 10, b.radius);
  ctx.restore();
}

function drawItem(it) {
  const bob = Math.sin(it.bobOffset) * 3;
  ctx.save();
  ctx.translate(it.x, it.y + bob);
  ctx.shadowBlur = 10;
  ctx.shadowColor = it.color;
  ctx.strokeStyle = it.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, it.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fill();
  ctx.fillStyle = it.color;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(it.label, 0, 0);
  ctx.restore();
}

function drawMine(m) {
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.shadowBlur = 8;
  ctx.shadowColor = m.color;
  ctx.strokeStyle = m.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
  ctx.stroke();
  if (m.armedTimer <= 0) {
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawParticle(p) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
  ctx.fillStyle = p.color;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function render() {
  ctx.save();
  if (shake > 0) {
    const s = shake * 10;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }

  // Background
  if (bgImage.complete && bgImage.naturalWidth) {
    ctx.drawImage(bgImage, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  } else {
    ctx.fillStyle = '#05080a';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  // Map frame
  ctx.strokeStyle = 'rgba(0,240,255,0.2)';
  ctx.lineWidth = 2;
  ctx.strokeRect(MAP_OFFSET_X, MAP_OFFSET_Y, MAP_WIDTH, MAP_HEIGHT);

  // Subtle grid
  ctx.strokeStyle = 'rgba(0,240,255,0.04)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = MAP_OFFSET_X; x <= MAP_OFFSET_X + MAP_WIDTH; x += GRID_SIZE) {
    ctx.moveTo(x, MAP_OFFSET_Y); ctx.lineTo(x, MAP_OFFSET_Y + MAP_HEIGHT);
  }
  for (let y = MAP_OFFSET_Y; y <= MAP_OFFSET_Y + MAP_HEIGHT; y += GRID_SIZE) {
    ctx.moveTo(MAP_OFFSET_X, y); ctx.lineTo(MAP_OFFSET_X + MAP_WIDTH, y);
  }
  ctx.stroke();

  walls.forEach(drawWall);
  items.forEach(drawItem);
  mines.forEach(drawMine);
  drawLockOn();
  enemies.forEach(drawTank);
  if (boss && boss.alive) drawBoss();
  if (player.alive) {
    drawTank(player);
    if (effects.shield > 0) {
      ctx.save();
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 2;
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#00f0ff';
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.width / 2 + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Movement target indicator (where tank is walking to)
  if (moveTarget) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.lineTo(moveTarget.x, moveTarget.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(moveTarget.x, moveTarget.y, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(moveTarget.x - 16, moveTarget.y);
    ctx.lineTo(moveTarget.x + 16, moveTarget.y);
    ctx.moveTo(moveTarget.x, moveTarget.y - 16);
    ctx.lineTo(moveTarget.x, moveTarget.y + 16);
    ctx.stroke();
    ctx.restore();
  }

  // Movement target indicator (where tank is walking to)
  if (moveTarget) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.lineTo(moveTarget.x, moveTarget.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(moveTarget.x, moveTarget.y, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(moveTarget.x - 16, moveTarget.y);
    ctx.lineTo(moveTarget.x + 16, moveTarget.y);
    ctx.moveTo(moveTarget.x, moveTarget.y - 16);
    ctx.lineTo(moveTarget.x, moveTarget.y + 16);
    ctx.stroke();
    ctx.restore();
  }

  bullets.forEach(drawBullet);
  particles.forEach(drawParticle);

  if (alertRed > 0) {
    ctx.fillStyle = `rgba(255,46,99,${0.12 * alertRed / 0.3})`;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  ctx.restore();

  // Version marker so user can confirm the latest file is loaded
  ctx.save();
  ctx.fillStyle = 'rgba(0, 240, 255, 0.6)';
  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('v20', 8, CANVAS_HEIGHT - 8);
  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*  HUD                                                                       */
/* -------------------------------------------------------------------------- */
function updateHUD() {
  document.getElementById('score').textContent = score;
  document.getElementById('wave').textContent = `${Math.min(waveIndex + 1, WAVES.length)}/${WAVES.length}`;
  const hpPct = (player.hp / player.maxHp) * 100;
  document.getElementById('hp-bar').style.width = `${hpPct}%`;
  document.getElementById('hp-text').textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;

  document.getElementById('cnt-mine').textContent = inventory.mine;
  document.getElementById('cnt-piercing').textContent = inventory.piercing;
  document.getElementById('cnt-rapid').textContent = inventory.rapid;
  document.getElementById('cnt-shield').textContent = inventory.shield;

  const bossBar = document.getElementById('boss-bar-wrapper');
  if (boss && boss.alive) {
    bossBar.classList.remove('hidden');
    document.getElementById('boss-hp-bar').style.width = `${(boss.hp / boss.maxHp) * 100}%`;
  } else {
    bossBar.classList.add('hidden');
  }
}

/* -------------------------------------------------------------------------- */
/*  Main loop                                                                 */
/* -------------------------------------------------------------------------- */
function gameLoop(timestamp) {
  if (!lastTime) lastTime = timestamp;
  const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
  lastTime = timestamp;

  update(dt);
  render();
  requestAnimationFrame(gameLoop);
}

window.addEventListener('load', () => {
  initGame();
  requestAnimationFrame(gameLoop);
});
