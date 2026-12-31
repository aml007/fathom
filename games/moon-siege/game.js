import { TAU, clamp, pick, randomBetween } from '../../shared/math.js';
import { createAudio, vibrate } from '../../shared/audio.js';
import { bindControls, releaseAll } from '../../shared/controls.js';
import { bindTouch, steerX } from '../../shared/touch.js';
import { createGunner, drawForming } from '../../shared/gunner.js';
import { createSession } from '../../shared/session.js';
import { loadHighScore, saveHighScore } from '../../shared/high-score.js';
import { createBossFight } from '../../shared/boss-fight.js';
import { BOSSES } from './bosses.js';
import { SONG } from './song.js';
import { ART, INK, shape, dot } from './sprites.js';

const byId = (i) => document.getElementById(i),
  canvas = byId('screen'),
  ctx = canvas.getContext('2d');

let width = 220,
  height = 320,
  pixelRatio = 2,
  isLandscape = false;

// World size in game units; pixelRatio is device pixels per unit.
const reducedMotion = matchMedia('(prefers-reduced-motion:reduce)').matches;

const renderSprite = (n, k, f = 0) => {
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(32 * k);
  const q = c.getContext('2d');
  q.scale(k, k);
  q.translate(16, 16);
  ART[n](q, f);
  return c;
};

let spriteCache = {};

function renderSprites() {
  spriteCache = {};
  for (const n in ART) {
    spriteCache[n] = [renderSprite(n, pixelRatio, 0), renderSprite(n, pixelRatio, 1)];
  }
}

function drawSprite(n, f, x, y, flip = 1) {
  ctx.save();
  ctx.translate(x, y);
  if (flip < 0) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(spriteCache[n][f], -16, -16, 32, 32);
  ctx.restore();
}

const ENEMY_TYPES = [
  {
    k: 'sentinel',
    n: 'Vigía',
    p: 50,
    c: '#a98bf2',
  },
  {
    k: 'capsule',
    n: 'Cápsula',
    p: 25,
    c: '#5fd6a0',
  },
  {
    k: 'driller',
    n: 'Perforadora',
    p: 15,
    c: '#f2b632',
  },
  {
    k: 'guard',
    n: 'Blindada',
    p: 60,
    c: '#7fb0d8',
  },
  {
    k: 'hopper',
    n: 'Saltarina',
    p: 70,
    c: '#ff8f70',
  },
];

// Every fourth wave is a boss. Guards and hoppers join the ranks little by little.
const GUARD = 3,
  HOPPER = 4,
  BOSS_EVERY = 4,
  isBossWave = () => level % BOSS_EVERY === 0,
  difficulty = () => 1 + Math.min(level - 1, 12) * 0.03;

for (const t of ENEMY_TYPES) {
  const e = document.createElement('figure');
  e.append(renderSprite(t.k, 6), t.n, document.createElement('br'), t.p + ' pts');
  byId('bestiary').append(e);
}

const audio = createAudio();

const { tone: tone, noise: noise } = audio;

// State
let mode = 'title',
  score = 0,
  level = 1,
  lives = 3,
  highScore = 0,
  nextLife = 2000,
  time = 0;

highScore = loadHighScore('moon-siege');

const SHELL_POWER = 2;

let enemies = [],
  shots = [],
  shells = [],
  blooms = [],
  bombs = [],
  particles = [],
  floatingTexts = [],
  rocks = [],
  courier = null,
  courierTimer = 14,
  powerCell = null,
  powerTimer = 0,
  playerX = width / 2,
  cooldown = 0,
  invulnerableFor = 0,
  respawnTimer = 0,
  intermissionTimer = 0,
  introTimer = 0,
  shakeTimer = 0,
  marchDirection = 1,
  marchRow = 0,
  stepTimer = 0,
  marchBeat = 0,
  bombTimer = 1,
  banner = ['', ''];

const held = {
    left: 0,
    right: 0,
    fire: 0,
    charge: 0,
  },
  playerY = () => height - (isLandscape ? 25 : 31),
  rockY = () => height - (isLandscape ? 66 : 82);

// Formations. u: column from -1 to 1; v: row from 0 (top) to 1 (bottom).
const SHAPES = [
  {
    n: 'El bloque',
    f: () => true,
  },
  {
    n: 'La cuña',
    f: (u, v) => Math.abs(u) <= 1.16 - v * 0.95,
  },
  {
    n: 'Las dos torres',
    f: (u) => Math.abs(u) > 0.4,
  },
  {
    n: 'El anillo',
    f: (u, v) => Math.hypot(u, (v - 0.5) * 2) > 0.62,
  },
  {
    n: 'Las almenas',
    f: (u, v) => v > 0.3 || Math.round((u + 1) * 3.5) % 2 === 0,
  },
];

const formationTop = () => (isLandscape ? 22 : 38) + Math.min(level - 1, 4) * (isLandscape ? 3 : 6);

function formationSlots() {
  // 8x5 in portrait, 10x4 in landscape
  const C = isLandscape ? 10 : 8,
    N = isLandscape ? 4 : 5,
    sx = isLandscape ? 25 : 22,
    s = isLandscape ? 19 : 21,
    a = [];
  for (let i = 0; i < 40; i++) {
    const c = i % C,
      r = (i / C) | 0;
    a.push({
      r,
      u: (c - (C - 1) / 2) / ((C - 1) / 2),
      v: r / (N - 1),
      x: width / 2 + (c - (C - 1) / 2) * sx,
      y: formationTop() + r * s,
      t: r < 1 ? 0 : r < 3 - (isLandscape ? 1 : 0) ? 1 : 2,
      p: (c + r) & 1,
    });
  }
  return a;
}

// Asteroid shields: a fine grid that gets bitten away.
const ROCK_WIDTH = 36,
  ROCK_HEIGHT = 20;

function createRock(i) {
  const m = [],
    s = i * 2.1;
  for (let y = 0; y < ROCK_HEIGHT; y++) {
    for (let x = 0; x < ROCK_WIDTH; x++) {
      const a = (x - ROCK_WIDTH / 2 + 0.5) / (ROCK_WIDTH / 2),
        b = (y - ROCK_HEIGHT / 2 + 0.5) / (ROCK_HEIGHT / 2),
        an = Math.atan2(b, a),
        d = Math.hypot(a, b) / (0.86 + 0.09 * Math.sin(an * 3 + s) + 0.05 * Math.sin(an * 7 + s * 2));
      if (d > 1) {
        continue;
      }
      const cr = [
        [-0.4, -0.1, 0.2],
        [0.3, 0.25, 0.24],
        [0.05, -0.5, 0.13],
      ].some(([p, q, r]) => Math.hypot(a - p, (b - q) * 0.6) < r);
      m[y * ROCK_WIDTH + x] = cr ? '#59656f' : a + b * 1.3 > 0.75 ? '#6d7a85' : a + b < -0.6 ? '#c3ccd3' : '#97a3ad';
    }
  }
  const o = {
    m,
    c: document.createElement('canvas'),
  };
  o.c.width = ROCK_WIDTH * 4;
  o.c.height = ROCK_HEIGHT * 4;
  redrawRock(o);
  return o;
}

function redrawRock(o) {
  const c = o.c.getContext('2d');
  c.clearRect(0, 0, ROCK_WIDTH * 4, ROCK_HEIGHT * 4);
  o.m.forEach((v, i) => {
    if (v) {
      c.fillStyle = v;
      c.fillRect((i % ROCK_WIDTH) * 4, ((i / ROCK_WIDTH) | 0) * 4, 4, 4);
    }
  });
}

const rockX = (i) => Math.round(width * (0.18 + 0.32 * i) - ROCK_WIDTH / 2);

function chipRock(x, y, r) {
  // true when the point touches an asteroid; bites a chunk off
  for (let i = 0; i < 3; i++) {
    const o = rocks[i],
      a = Math.round(x - rockX(i)),
      b = Math.round(y - rockY());
    if (!o || a < 0 || b < 0 || a >= ROCK_WIDTH || b >= ROCK_HEIGHT || !o.m[b * ROCK_WIDTH + a]) {
      continue;
    }
    for (let q = -r; q <= r; q++) {
      for (let p = -r; p <= r; p++) {
        const X = a + p,
          Y = b + q;
        if (X < 0 || Y < 0 || X >= ROCK_WIDTH || Y >= ROCK_HEIGHT || p * p + q * q > r * r + randomBetween(-2, 2)) {
          continue;
        }
        o.m[Y * ROCK_WIDTH + X] = 0;
      }
    }
    redrawRock(o);
    spawnParticles(x, y, 4, '#97a3ad', 35);
    return true;
  }
}

const fight = createBossFight({
  ctx,
  view: () => ({ width, height, isLandscape }),
  player: () => ({ x: playerX, y: playerY() }),
  pace: () => difficulty(),
  isAlive: () => mode === 'play' && respawnTimer <= 0 && introTimer <= 0,
  shoot: (x, y, angle, speed) => fireBolt(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed),
  hurt: () => hitPlayer(),
  score: (points, x, y) => addScore(points, x, y),
  burst: (x, y, colour, count) => spawnParticles(x, y, count, colour),
  shake: (seconds) => (shakeTimer = reducedMotion ? 0 : seconds),
  tone: (...args) => tone(...args),
  noise: (...args) => noise(...args),
  onDefeat: () => {
    enemies = [];
    bombs = [];
    vibrate(200);
  },
});

function fireBolt(x, y, vx, vy) {
  if (bombs.length < 26) {
    bombs.push({ x, y, vx, v: vy });
  }
}

/** Turns some of the ranks into guards and hoppers, more of them with every wave. */
function promote(formation) {
  const special = Math.min(8, level - 1);
  formation
    .filter((f, i) => (i * 7) % formation.length < special)
    .forEach((f, i) => {
      f.t = i % 2 ? HOPPER : GUARD;
      f.hp = f.t === GUARD ? 2 : 1;
      f.wait = randomBetween(4, 12);
    });
  return formation;
}

function startWave() {
  const s = SHAPES[(level - 1 - Math.floor(level / BOSS_EVERY)) % SHAPES.length];
  fight.clear();
  enemies = isBossWave() ? [] : promote(formationSlots().filter((f) => s.f(f.u, f.v)));
  shots = [];
  shells = [];
  bombs = [];
  courier = null;
  powerCell = null;
  marchDirection = level % 2 ? 1 : -1;
  marchRow = 0;
  stepTimer = 0;
  introTimer = 1.7;
  bombTimer = 1;
  rocks = [0, 1, 2].map(createRock);
  banner = ['Oleada ' + level, s.n];
  if (isBossWave()) {
    const definition = BOSSES[(level / BOSS_EVERY - 1) % BOSSES.length];
    fight.start(definition, Math.floor((level - 1) / (BOSS_EVERY * BOSSES.length)));
    banner = [definition.name, definition.hint];
  }
}

function startGame(from = 1) {
  score = 0;
  level = from;
  lives = 3;
  nextLife = 2000;
  powerTimer = 0;
  playerX = width / 2;
  invulnerableFor = 1;
  respawnTimer = intermissionTimer = 0;
  startWave();
  setMode('play');
  [147, 196, 220, 294].forEach((f, i) => tone(f, f, 0.14, 'square', 0.05, i * 0.13));
}

function updateHud() {
  byId('score').textContent = score;
  byId('high-score').textContent = highScore;
  byId('level').textContent = level;
  byId('lives').textContent = lives;
}

function setMode(m) {
  mode = m;
  updateHud();
  releaseAll(held);
  touch.reset();
  gunner.reset();
  session.setMode(m, level);
  const T = {
    pause: ['Pausa', 'La base sigue en pie.', 'Seguir'],
    over: [
      'Base perdida',
      score && score >= highScore
        ? `Nuevo récord: ${score} puntos.`
        : `${score} puntos. Llegaste a la oleada ${level}. El récord es ${highScore}.`,
      'Otra vez',
    ],
  }[m];
  byId('overlay').hidden = m === 'play';
  byId('overlay').className = m === 'title' ? '' : 'is-dimmed';
  if (T) {
    byId('overlay-title').textContent = T[0];
    byId('overlay-text').textContent = T[1];
    byId('start-button').textContent = T[2];
  }
}

function addScore(n, x, y) {
  score += n;
  if (x != null) {
    floatingTexts.push({
      x,
      y,
      n,
      t: 0.9,
    });
  }
  if (score >= nextLife) {
    lives++;
    nextLife += 4000;
    floatingTexts.push({
      x: playerX,
      y: playerY() - 20,
      n: '+1 vida',
      t: 1.5,
    });
    tone(500, 1300, 0.4);
  }
  if (score > highScore) {
    highScore = score;
    saveHighScore('moon-siege', highScore);
  }
  updateHud();
}

function spawnParticles(x, y, n, c, v = 70) {
  for (let i = 0; i < n; i++) {
    const a = randomBetween(0, TAU),
      s = randomBetween(12, v);
    particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      t: randomBetween(0.2, 0.55),
      r: randomBetween(0.7, 2),
      c: i % 3 ? c : '#fff',
    });
  }
}

function hitPlayer() {
  if (invulnerableFor > 0 || respawnTimer > 0) {
    return;
  }
  lives--;
  updateHud();
  noise(1, 500);
  vibrate(120);
  shakeTimer = reducedMotion ? 0 : 0.4;
  spawnParticles(playerX, playerY(), 34, '#cfd8de', 110);
  bombs = [];
  shots = [];
  shells = [];
  fight.clearHazards();
  enemies = enemies.filter((f) => !f.hop);
  powerTimer = 0;
  respawnTimer = 1.6;
}

function shoot() {
  // a single shot in the air
  if (cooldown > 0 || shots.length >= (powerTimer > 0 ? 6 : 1)) {
    return;
  }
  cooldown = 0.2;
  (powerTimer > 0 ? [-34, 0, 34] : [0]).forEach((v) =>
    shots.push({
      x: playerX,
      y: playerY() - 14,
      v,
    }),
  );
  tone(980, 240, 0.13, 'square', 0.035);
}

/** The strong shot: a shell that flies over the asteroids and bursts among the invaders. */
function fireShell(charge) {
  shells.push({ x: playerX, y: playerY() - 16, charge });
  tone(180, 60, 0.3, 'triangle', 0.1);
  noise(0.2, 900);
  spawnParticles(playerX, playerY() - 14, 8, '#6fe3f2');
}

function destroyInvader(f, power = 1) {
  f.hp = (f.hp ?? 1) - power;
  const { p: points, c: colour } = ENEMY_TYPES[f.t];
  if (f.hp > 0) {
    spawnParticles(f.x, f.y, 5, '#dfe9ff', 45);
    tone(900, 700, 0.06, 'square', 0.03);
    return;
  }
  enemies.splice(enemies.indexOf(f), 1);
  addScore(points);
  spawnParticles(f.x, f.y, 11, colour);
  noise(0.18, 1200);
  vibrate(12);
}

function burstShell({ x, y, charge }) {
  const radius = 14 + charge * 24;
  blooms.push({ x, y, radius, t: 0.35 });
  enemies.filter((f) => Math.hypot(f.x - x, f.y - y) < radius + 6).forEach((f) => destroyInvader(f, 2));
  bombs = bombs.filter((b) => Math.hypot(b.x - x, b.y - y) > radius);
  shakeTimer = reducedMotion ? 0 : 0.15 * charge;
  noise(0.4, 700);
}

function updateShells(dt) {
  blooms = blooms.filter((bloom) => (bloom.t -= dt) > 0);
  shells = shells.filter((shell) => {
    for (let k = 0; k < 2; k++) {
      shell.y -= 135 * dt;
      const isContact = enemies.some((f) => Math.abs(f.x - shell.x) < 11 && Math.abs(f.y - shell.y) < 10);
      const isPiercing = shell.charge === 1;
      if (isContact || fight.hit({ ...shell, isPiercing }, Math.ceil(shell.charge * SHELL_POWER))) {
        burstShell(shell);
        return false;
      }
    }
    return shell.y > -8;
  });
}

/** Hoppers leave the ranks and come down in three jumps, always towards the rover. */
function updateHoppers(dt) {
  for (const f of enemies) {
    if (f.t !== HOPPER) {
      continue;
    }
    if (!f.hop) {
      f.wait -= dt;
      if (f.wait <= 0 && introTimer <= 0 && enemies.filter((e) => e.hop).length < 2) {
        f.hop = { x: f.x, y: f.y, to: clamp(playerX, 14, width - 14), time: 0 };
        tone(300, 700, 0.2, 'triangle', 0.05);
      }
      continue;
    }
    const { hop } = f;
    hop.time += dt * 1.15;
    f.p = hop.time > 0.5 ? 1 : 0;
    f.x = hop.x + clamp(hop.to - hop.x, -58, 58) * hop.time;
    f.y = hop.y + 74 * hop.time - Math.sin(hop.time * Math.PI) * 26;
    if (hop.time >= 1) {
      f.hop = { x: f.x, y: f.y, to: clamp(playerX, 14, width - 14), time: 0 };
      tone(180, 320, 0.12, 'triangle', 0.05);
    }
    if (chipRock(f.x, f.y + 6, 5) || f.y > height) {
      f.gone = true;
      spawnParticles(f.x, f.y, 10, '#ff8f70');
    } else if (invulnerableFor <= 0 && Math.abs(f.x - playerX) < 16 && Math.abs(f.y - playerY()) < 13) {
      f.gone = true;
      hitPlayer();
      break;
    }
  }
  enemies = enemies.filter((f) => !f.gone);
}

function update(dt) {
  time += dt;
  shakeTimer = Math.max(0, shakeTimer - dt);
  particles = particles.filter((b) => {
    b.t -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    return b.t > 0;
  });
  floatingTexts = floatingTexts.filter((p) => {
    p.t -= dt;
    p.y -= 12 * dt;
    return p.t > 0;
  });
  if (mode !== 'play') {
    return;
  }
  if (respawnTimer > 0) {
    respawnTimer -= dt;
    if (respawnTimer <= 0) {
      if (lives <= 0) {
        tone(300, 50, 1.1, 'sawtooth', 0.05);
        setMode('over');
      } else {
        playerX = width / 2;
        invulnerableFor = 2;
      }
    }
    return;
  }
  if (intermissionTimer > 0) {
    intermissionTimer -= dt;
    if (intermissionTimer <= 0) {
      level++;
      updateHud();
      startWave();
    }
    return;
  }
  invulnerableFor -= dt;
  cooldown -= dt;
  introTimer -= dt;
  powerTimer -= dt;
  playerX = clamp(playerX + steerX(held) * 105 * dt, 12, width - 12);
  const due = gunner.pull(dt);
  if ((held.fire || touch.isActive) && !gunner.charge) {
    shoot();
  }
  if (due.released) {
    fireShell(due.released);
  }
  // march: one row at a time, bottom to top; the fewer left, the faster
  if (introTimer <= 0) {
    stepTimer -= dt;
    bombTimer -= dt;
  }
  const ranks = enemies.filter((f) => !f.hop);
  updateHoppers(dt);
  if (respawnTimer > 0) {
    return;
  }
  fight.update(dt);
  session.setTense(Boolean(fight.boss));
  if (respawnTimer > 0) {
    return;
  }
  if (stepTimer <= 0 && ranks.length) {
    const rows = [...new Set(ranks.map((f) => f.r))].sort((a, b) => b - a);
    if (marchRow >= rows.length) {
      marchRow = 0;
      if (ranks.some((f) => (marchDirection > 0 ? f.x > width - 14 : f.x < 14))) {
        marchDirection = -marchDirection;
        ranks.forEach((f) => (f.y += 7));
      }
    }
    if (marchRow === 0) {
      marchBeat = (marchBeat + 1) % 3;
      tone([73, 55, 65][marchBeat], 40, 0.15, 'square', 0.08);
    }
    const r = rows[marchRow++];
    stepTimer += ((0.035 + (0.75 * enemies.length) / 40) * Math.pow(0.91, Math.min(level - 1, 8))) / rows.length;
    if (stepTimer < 0) {
      stepTimer = 0;
    }
    for (const f of ranks) {
      if (f.r === r) {
        f.x += marchDirection * 3;
        f.p ^= 1;
      }
    }
    for (const f of ranks) {
      if (f.y + 7 > rockY()) {
        for (let a = -6; a <= 6; a += 3) {
          chipRock(f.x + a, f.y + 6, 3);
        }
      }
      if (f.y + 7 >= playerY() - 6) {
        lives = 1;
        invulnerableFor = 0;
        hitPlayer();
        return;
      }
    }
  }
  if (bombTimer <= 0 && enemies.length) {
    bombTimer = randomBetween(0.6, 1.4) * Math.pow(0.92, Math.min(level - 1, 8));
    if (bombs.length < 2 + Math.min(level, 5)) {
      const near = enemies.filter((f) => Math.abs(f.x - playerX) < 14),
        q = pick(Math.random() < 0.4 && near.length ? near : enemies),
        low = enemies.filter((f) => Math.abs(f.x - q.x) < 8).sort((a, b) => b.y - a.y)[0];
      bombs.push({
        x: low.x,
        y: low.y + 9,
        v: 74 + Math.min(level, 8) * 5,
      });
    }
  }
  bombs = bombs.filter((b) => {
    b.y += b.v * dt;
    b.x += (b.vx ?? 0) * dt;
    if (b.y > height - (isLandscape ? 14 : 19)) {
      spawnParticles(b.x, b.y, 4, '#ff7a1f', 30);
      return false;
    }
    if (chipRock(b.x, b.y + 3, 4)) {
      return false;
    }
    if (invulnerableFor <= 0 && Math.abs(b.x - playerX) < 11 && Math.abs(b.y - playerY()) < 8) {
      b.hit = 1;
    }
    return true;
  });
  if (bombs.some((b) => b.hit)) {
    hitPlayer();
    return;
  }
  shots = shots.filter((s) => {
    for (let k = 0; k < 3; k++) {
      s.y -= 90 * dt;
      s.x += (s.v * dt) / 3;
      if (s.y < -4 || s.x < 0 || s.x > width) {
        return false;
      }
      if (chipRock(s.x, s.y, 2)) {
        return false;
      }
      const i = enemies.findIndex((f) => Math.abs(f.x - s.x) < 9.5 && Math.abs(f.y - s.y) < 8.5);
      if (i >= 0) {
        destroyInvader(enemies[i]);
        return false;
      }
      if (fight.hit(s)) {
        return false;
      }
      const j = bombs.findIndex((b) => Math.abs(b.x - s.x) < 4.5 && Math.abs(b.y - s.y) < 7);
      if (j >= 0) {
        bombs.splice(j, 1);
        spawnParticles(s.x, s.y, 6, '#ff7a1f', 40);
        return false;
      }
      if (courier && s.y < 20 && Math.abs(s.x - courier.x) < 13) {
        addScore(pick([100, 200, 300]), courier.x, 16);
        spawnParticles(courier.x, 12, 20, '#f0638b', 90);
        noise(0.4, 900);
        powerCell = {
          x: clamp(courier.x, 12, width - 12),
          y: 14,
        };
        courier = null;
        return false;
      }
    }
    return true;
  });
  updateShells(dt);
  if (!courier) {
    courierTimer -= dt;
    if (courierTimer <= 0 && enemies.length > 3) {
      courierTimer = randomBetween(16, 26);
      const d = pick([-1, 1]);
      courier = {
        x: d > 0 ? -16 : width + 16,
        d,
      };
    }
  } else {
    courier.x += courier.d * (36 + level * 2) * dt;
    if (((time * 5) | 0) !== (((time - dt) * 5) | 0)) {
      tone(420, 520, 0.12, 'triangle', 0.04);
    }
    if (courier.x < -18 || courier.x > width + 18) {
      courier = null;
    }
  }
  if (powerCell) {
    powerCell.y += 46 * dt;
    if (Math.abs(powerCell.x - playerX) < 17 && Math.abs(powerCell.y - playerY()) < 13) {
      powerTimer = 8;
      powerCell = null;
      tone(400, 1500, 0.35);
      floatingTexts.push({
        x: playerX,
        y: playerY() - 20,
        n: 'Disparo triple',
        t: 1.3,
      });
    } else if (powerCell.y > height) {
      powerCell = null;
    }
  }
  if (!enemies.length && !fight.boss) {
    intermissionTimer = 2.1;
    bombs = [];
    shots = [];
    shells = [];
    const n = 100 + 50 * level;
    banner = [isBossWave() ? '¡Jefe derribado!' : 'Oleada rechazada', '+' + n + ' puntos'];
    addScore(n);
    [294, 370, 440].forEach((f, i) => tone(f, f, 0.18, 'square', 0.045, i * 0.11));
  }
}

// Rendering
function drawShell(x, y, radius) {
  dot(ctx, x, y, radius * 1.7, '#6fe3f255');
  dot(ctx, x, y, radius, '#6fe3f2');
  dot(ctx, x, y - radius * 0.2, radius * 0.55, '#fff');
}

let backdrop;

function paintBackdrop() {
  backdrop = document.createElement('canvas');
  backdrop.width = canvas.width;
  backdrop.height = canvas.height;
  const c = backdrop.getContext('2d');
  c.scale(pixelRatio, pixelRatio);
  c.fillStyle = '#0a0f14';
  c.fillRect(0, 0, width, height);
  for (let i = 0; i < 60; i++) {
    const x = (i * 67.1) % width,
      y = (i * i * 11.3 + i * 37) % (height * 0.85);
    c.fillStyle = i % 6 ? '#2d3a44' : '#5c6d79';
    c.fillRect(x, y, 1, 1);
  }
  // distant ringed planet, very dim
  const x = width * 0.2,
    y = height * 0.6,
    r = 17;
  shape(c, null, (c) => c.ellipse(x, y, r * 1.8, r * 0.42, -0.35, Math.PI, TAU), 2, '#1e2c36');
  dot(c, x, y, r, '#1a262f');
  shape(c, null, (c) => c.ellipse(x, y, r * 1.8, r * 0.42, -0.35, 0, Math.PI), 2, '#2a3a45');
  // lunar ground
  const G = height - (isLandscape ? 17 : 23);
  shape(c, '#26333d', (c) => {
    c.moveTo(0, height);
    for (let x = 0; x <= width; x += 4) {
      c.lineTo(x, G - 3 - 3 * Math.sin(x / 24 + 1) - 1.5 * Math.sin(x / 9));
    }
    c.lineTo(width, height);
  });
  shape(c, '#56646f', (c) => {
    c.moveTo(0, height);
    for (let x = 0; x <= width; x += 4) {
      c.lineTo(x, G + 1.5 + 0.8 * Math.sin(x / 17));
    }
    c.lineTo(width, height);
  });
  for (const [a, b, z] of [
    [0.1, 8, 11],
    [0.36, 12, 7],
    [0.63, 7, 13],
    [0.88, 12, 8],
  ]) {
    shape(c, '#3e4a54', (c) => c.ellipse(width * a, G + b, z, 2.4, 0, 0, TAU));
    shape(c, null, (c) => c.ellipse(width * a, G + b + 0.6, z, 2.4, 0, 0.2, Math.PI - 0.2), 0.8, '#7d8b96');
  }
}

const DISPLAY_FONT = "Audiowide,'Arial Black',sans-serif";

function drawBanner(s, y, z, c) {
  ctx.font = `400 ${z}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.strokeText(s, width / 2, y);
  ctx.fillStyle = c;
  ctx.fillText(s, width / 2, y);
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(backdrop, 0, 0);
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  if (shakeTimer > 0) {
    ctx.translate(randomBetween(-2, 2), randomBetween(-2, 2));
  }
  if (mode !== 'title') {
    rocks.forEach((o, i) => ctx.drawImage(o.c, rockX(i), rockY(), ROCK_WIDTH, ROCK_HEIGHT));
    for (const f of enemies) {
      drawSprite(ENEMY_TYPES[f.t].k, f.t === GUARD ? Number(f.hp < 2) : f.p, f.x, f.y);
    }
    fight.draw();
    if (courier) {
      drawSprite('courier', (time * 9) & 1, courier.x, 12, courier.d);
    }
    if (powerCell) {
      drawSprite('battery', 0, powerCell.x, powerCell.y);
    }
    for (const s of shots) {
      drawSprite('bolt', 0, s.x, s.y);
    }
    shells.forEach(({ x, y, charge }) => drawShell(x, y, 4 + charge * 4));
    for (const { x, y, radius, t } of blooms) {
      const open = 1 - t / 0.35;
      ctx.globalAlpha = Math.min(1, t * 6);
      dot(ctx, x, y, radius * (0.4 + 0.6 * open), '#6fe3f266', 2.5, '#fff');
      dot(ctx, x, y, radius * 0.5 * (1 - open), '#fff');
      ctx.globalAlpha = 1;
    }
    for (const b of bombs) {
      drawSprite('bomb', 0, b.x, b.y);
    }
  }
  if (respawnTimer <= 0 && mode !== 'over' && !(mode === 'play' && invulnerableFor > 0 && (time * 9) & 1)) {
    drawSprite('rover', 0, playerX, playerY());
    if (gunner.charge > 0) {
      const beat = reducedMotion ? 0 : time;
      drawForming(ctx, playerX, playerY() - 18, gunner.charge, beat, '#6fe3f2');
      drawShell(playerX, playerY() - 18, 2 + gunner.charge * 5 + (gunner.charge === 1 ? Math.sin(beat * 20) * 0.8 : 0));
    }
  }
  if (powerTimer > 0 && mode === 'play') {
    ctx.fillStyle = '#6fe3f2';
    ctx.fillRect(playerX - 10, playerY() + 11, (20 * powerTimer) / 8, 2);
  }
  for (const b of particles) {
    ctx.globalAlpha = Math.min(1, b.t * 4);
    dot(ctx, b.x, b.y, b.r, b.c);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.font = `400 9px ${DISPLAY_FONT}`;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.fillStyle = '#fff';
  for (const p of floatingTexts) {
    const x = clamp(p.x, 44, width - 44);
    ctx.strokeText(p.n, x, p.y);
    ctx.fillText(p.n, x, p.y);
  }
  if (mode === 'play' && (introTimer > 0 || intermissionTimer > 0)) {
    const y = isLandscape ? height * 0.58 : height * 0.62;
    drawBanner(banner[0], y, 17, '#fff');
    drawBanner(banner[1], y + 14, 10, '#6fe3f2');
  }
}

let lastFrame = 0;

function frame(t) {
  const dt = Math.min(0.033, (t - lastFrame) / 1000 || 0);
  lastFrame = t;
  requestAnimationFrame(frame);
  if (mode !== 'pause' && !session.isHolding(dt)) {
    update(dt);
  }
  draw();
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  session.draw(ctx, width, height);
}

function resize() {
  const b = byId('viewport').getBoundingClientRect();
  if (!b.width || !b.height) {
    return;
  }
  const r = b.width / b.height,
    w2 = r > 1.05,
    w = w2 ? clamp(215 * r, 270, 370) : 220,
    h = w2 ? 215 : clamp(220 / r, 250, 370),
    s = Math.min(b.width / w, b.height / h),
    k = s * Math.min(devicePixelRatio || 1, 2.5);
  if (backdrop && Math.abs(w - width) < 0.5 && Math.abs(h - height) < 0.5 && Math.abs(k - pixelRatio) < 0.01) {
    return;
  }
  const turned = backdrop && w2 !== isLandscape,
    ow = width,
    oh = height,
    down = enemies.length ? Math.max(0, Math.min(...enemies.map((f) => f.y)) - formationTop()) : 0;
  playerX = clamp((playerX * w) / width, 12, w - 12);
  width = w;
  height = h;
  pixelRatio = k;
  isLandscape = w2;
  if (turned) {
    // reposition the survivors and pause
    const s = formationSlots();
    enemies
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .forEach((f, i) => {
        f.x = s[i].x;
        f.y = s[i].y + (down * h) / oh;
        f.r = s[i].r;
      });
    marchRow = 0;
    bombs = [];
    shots = [];
    shells = [];
    powerCell = courier = null;
    if (mode === 'play') {
      setMode('pause');
    }
  } else {
    enemies.forEach((f) => (f.x += (w - ow) / 2));
  }
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  canvas.style.width = width * s + 'px';
  canvas.style.height = height * s + 'px';
  renderSprites();
  paintBackdrop();
}

// Input
const session = createSession({ audio, song: SONG, font: DISPLAY_FONT });

const touch = bindTouch({
  audio,
  isPlaying: () => mode === 'play',
  getWidth: () => width,
  onMove: (dx) => {
    if (respawnTimer <= 0) {
      playerX = clamp(playerX + dx, 12, width - 12);
    }
  },
  onSecond: () => true,
});

const gunner = createGunner({ held, audio, getTouch: () => touch });

function togglePause() {
  if (mode === 'play') {
    setMode('pause');
  } else if (mode === 'pause') {
    setMode('play');
  }
}

bindControls({
  held: held,
  audio,
  isPlaying: () => mode === 'play',
  onTogglePause: togglePause,
  onStart: () => {
    if (mode === 'pause') {
      setMode('play');
    } else {
      startGame();
    }
  },
  onRestart: () => startGame(mode === 'over' ? level : 1),
  onAway: () => {
    if (mode === 'play') {
      setMode('pause');
    }
  },
});

resize();
playerX = width / 2;
setMode('title');
new ResizeObserver(resize).observe(byId('viewport'));
requestAnimationFrame(frame);
