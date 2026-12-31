import { TAU, clamp, randomBetween } from '../../shared/math.js';
import { createAudio, vibrate } from '../../shared/audio.js';
import { bindActionButton, bindControls, releaseAll } from '../../shared/controls.js';
import { bindTouch, steerX } from '../../shared/touch.js';
import { createGunner, drawForming } from '../../shared/gunner.js';
import { createSession } from '../../shared/session.js';
import { loadHighScore, saveHighScore } from '../../shared/high-score.js';
import { createBossFight } from '../../shared/boss-fight.js';
import { ART, SIZE, shape, dot } from './sprites.js';
import { BOSSES } from './bosses.js';
import { SONG } from './song.js';

const byId = (i) => document.getElementById(i),
  canvas = byId('screen'),
  ctx = canvas.getContext('2d');

let width = 220,
  height = 320,
  pixelRatio = 2,
  isLandscape = false;

// World size in game units; pixelRatio is device pixels per unit.
const reducedMotion = matchMedia('(prefers-reduced-motion:reduce)').matches;

const renderSprite = (n, k, f = 0, x) => {
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(40 * k);
  const q = c.getContext('2d');
  q.scale(k, k);
  q.translate(20, 20);
  ART[n](q, f, x);
  return c;
};

let spriteCache = {};

function renderSprites() {
  spriteCache = {};
  for (const n in ART) {
    spriteCache[n] = [renderSprite(n, pixelRatio, 0), renderSprite(n, pixelRatio, 1)];
  }
  for (const z of [1, 2, 3]) {
    spriteCache['crystal' + z] = [renderSprite('crystal', pixelRatio, 0, z), renderSprite('crystal', pixelRatio, 1, z)];
  }
}

function drawSprite(n, f, x, y, a = 0, flip = 1) {
  ctx.save();
  ctx.translate(x, y);
  if (a) {
    ctx.rotate(a);
  }
  if (flip < 0) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(spriteCache[n][f], -20, -20, 40, 40);
  ctx.restore();
}

for (const [n, t] of [
  ['fighter', 'Caza<br>30 pts'],
  ['probe', 'Sonda<br>50 pts'],
  ['crystal', 'Cristal<br>40 a 100'],
  ['lancer', 'Lancero<br>90 pts'],
  ['ram', 'Embestidor<br>80 pts'],
]) {
  const e = document.createElement('figure');
  e.innerHTML = t;
  e.prepend(renderSprite(n, 5));
  byId('bestiary').append(e);
}

const audio = createAudio({
  wave: 'triangle',
  volume: 0.08,
  noiseGain: 0.35,
  noiseCutoff: 1400,
});

const { tone: tone, noise: noise } = audio;

// State
const SHIELD_SECONDS = 1.8,
  SHIELD_RECHARGE_SECONDS = 5;

let mode = 'title',
  score = 0,
  level = 1,
  lives = 3,
  highScore = 0,
  nextLife = 4000,
  time = 0;

highScore = loadHighScore('last-orbit');

const SATELLITE_POWER = 2;

let enemies = [],
  shots = [],
  satellites = [],
  orbitSide = 1,
  enemyShots = [],
  powerCells = [],
  particles = [],
  floatingTexts = [],
  playerX = width / 2,
  cooldown = 0,
  invulnerableFor = 0,
  respawnTimer = 0,
  intermissionTimer = 0,
  introTimer = 0,
  attackTimer = 2,
  shieldTimer = 0,
  shieldCooldown = 0,
  rapidFireTimer = 0,
  shakeTimer = 0,
  trainPosition = 0,
  banner = ['', ''];

const held = {
    left: 0,
    right: 0,
    fire: 0,
    charge: 0,
  },
  playerY = () => height - 36,
  cycle = () => ((level - 1) / 3) | 0,
  difficulty = () => 1 + Math.min(level - 1, 14) * 0.05;

// Every third sector is a boss, and the three bosses take turns.
const SECTORS = ['Cazas', 'Sondas', '', 'Cristales', 'Lanceros', '', 'Escolta', 'Asalto', ''],
  sector = () => (level - 1) % SECTORS.length,
  isBossSector = () => level % 3 === 0;

const fight = createBossFight({
  ctx,
  view: () => ({ width, height, isLandscape }),
  player: () => ({ x: playerX, y: playerY() }),
  pace: () => difficulty(),
  isAlive: () => mode === 'play' && respawnTimer <= 0 && introTimer <= 0,
  shoot: (x, y, angle, speed) => fireAt(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed),
  hurt: () => hitPlayer(),
  score: (points, x, y) => addScore(points, x, y),
  burst: (x, y, colour, count) => spawnParticles(x, y, count, 95, colour),
  shake: (seconds) => (shakeTimer = reducedMotion ? 0 : seconds),
  tone: (...args) => tone(...args),
  noise: (...args) => noise(...args),
  onDefeat: () => {
    enemies = [];
    enemyShots = [];
    vibrate(200);
  },
});

const COLS = 4,
  createFighter = (i) => ({
    k: 'fighter',
    i,
    s: 'hold',
    x: width / 2 + ((i % COLS) - 1.5) * 40,
    y: -20 - ((i / COLS) | 0) * 30,
    p: 30,
    hp: 1,
  });

const createCrystal = (z, x, y, vx) => ({
  k: 'crystal',
  z,
  x,
  y,
  vx,
  ph: randomBetween(0, TAU),
  by: y,
  hp: 1,
  p: [0, 100, 60, 40][z],
});

const createProbe = (i) => ({
  k: 'probe',
  i,
  x: -20,
  y: -20,
  p: 50,
  hp: 1,
  dir: 1,
  a: 0,
});

/** Lancers glide in a loose row and burn a whole column after a warning. */
const createLancer = (i, n) => ({
  k: 'lancer',
  i,
  n,
  x: (width * (i + 0.5)) / n,
  y: -24,
  hp: 2,
  p: 90,
  wait: 2.4 + i * 1.3,
});

/** Rams line up with the player, stop for an instant and then drop. */
const createRam = (i) => ({
  k: 'ram',
  i,
  x: width * (0.2 + 0.3 * (i % 3)),
  y: -30 - i * 34,
  hp: 2,
  p: 80,
  wait: 2 + i * 1.5,
});

const crystalCeiling = () => (sector() === 6 ? (isLandscape ? 88 : 112) : 42);

// crystal ceiling: below the fighters when there are any
function startWave() {
  enemies = [];
  shots = [];
  satellites = [];
  enemyShots = [];
  powerCells = [];
  fight.clear();
  introTimer = 1.7;
  attackTimer = 2.6;
  trainPosition = -20;
  const s = sector(),
    c = Math.floor((level - 1) / 9);
  if (isBossSector()) {
    const definition = BOSSES[(level / 3 - 1) % BOSSES.length];
    fight.start(definition, c);
    banner = [definition.name, definition.hint];
    return;
  }
  banner = ['Sector ' + level, SECTORS[s]];
  const add = (n, f) => {
    for (let i = 0; i < n; i++) {
      enemies.push(f(i, n));
    }
  };
  if (s === 0) {
    add(12, createFighter);
  }
  if (s === 1) {
    add(8 + Math.min(c, 2), createProbe);
  }
  if (s === 3) {
    add(2 + Math.min(c, 1), (i, n) => createCrystal(3, (width * (i + 0.5)) / n, -24, (i % 2 ? 1 : -1) * 22));
  }
  if (s === 4) {
    add(4 + Math.min(c, 1), createLancer);
  }
  if (s === 6) {
    add(8, createFighter);
    add(1 + Math.min(c, 1), (i) => createCrystal(3, width * (0.3 + 0.4 * i), -24, 22));
  }
  if (s === 7) {
    add(8, createFighter);
    add(3 + Math.min(c, 2), createRam);
  }
}

function startGame(from = 1) {
  score = 0;
  level = from;
  lives = 3;
  nextLife = 4000;
  playerX = width / 2;
  invulnerableFor = 1;
  respawnTimer = intermissionTimer = rapidFireTimer = shieldTimer = shieldCooldown = 0;
  startWave();
  setMode('play');
  for (let i = 0; i < 9; i++) {
    tone(900 + i * 40, 700 + i * 40, 0.03, 'square', 0.04, i * 0.05);
  }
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
    pause: ['Pausa', 'El enemigo mantiene la posición.', 'Seguir'],
    over: [
      'Nave destruida',
      score && score >= highScore
        ? `Nuevo récord: ${score} puntos.`
        : `${score} puntos. Llegaste al sector ${level}. El récord es ${highScore}.`,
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
      t: 0.8,
    });
  }
  if (score >= nextLife) {
    lives++;
    nextLife += 8000;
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
    saveHighScore('last-orbit', highScore);
  }
  updateHud();
}

const SPARK_COLOURS = ['#ff7a1f', '#ffd27a', '#fff0c2'];

function spawnParticles(x, y, n, v = 85, colour = null) {
  for (let i = 0; i < n; i++) {
    const a = randomBetween(0, TAU),
      s = randomBetween(15, v);
    particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - 20,
      t: randomBetween(0.3, 0.8),
      a: randomBetween(0, 6),
      c: (i % 3 && colour) || SPARK_COLOURS[i % SPARK_COLOURS.length],
    });
  }
}

function fireAt(x, y, vx, vy) {
  if (enemyShots.length < 9 + cycle() * 3) {
    enemyShots.push({
      x,
      y,
      vx,
      vy,
    });
  }
}

function fireAtPlayer(x, y, v = 84) {
  const a = clamp(Math.atan2(playerX - x, playerY() - y), -0.6, 0.6) + randomBetween(-0.08, 0.08);
  fireAt(x, y, Math.sin(a) * v * difficulty(), Math.cos(a) * v * difficulty());
}

function destroyEnemy(e, force = false) {
  if (!force && e.hp > 1) {
    e.hp--;
    e.flash = 0.1;
    tone(500, 380, 0.07);
    return;
  }
  e.gone = 1;
  addScore(e.p * (e.s === 'dive' ? 2 : 1), e.s === 'dive' ? e.x : null, e.y);
  spawnParticles(e.x, e.y, 9, 60);
  noise(0.16);
  tone(900, 300, 0.14);
  vibrate(12);
  if (e.k === 'crystal' && e.z > 1) {
    for (const d of [-1, 1]) {
      const q = createCrystal(e.z - 1, e.x + d * 9, e.y, d * (26 + 6 * (3 - e.z)));
      q.by = clamp(e.by, crystalCeiling(), height * 0.42);
      enemies.push(q);
    }
  } else if (Math.random() < 0.09 && !powerCells.length && rapidFireTimer <= 0) {
    powerCells.push({
      x: e.x,
      y: e.y,
    });
  }
}

function hitPlayer() {
  if (invulnerableFor > 0 || respawnTimer > 0 || shieldTimer > 0) {
    return;
  }
  lives--;
  updateHud();
  noise(0.8, 600);
  vibrate(120);
  shakeTimer = reducedMotion ? 0 : 0.4;
  spawnParticles(playerX, playerY(), 40, 130);
  enemyShots = [];
  shots = [];
  satellites = [];
  fight.clearHazards();
  rapidFireTimer = 0;
  respawnTimer = 1.5;
}

function shoot() {
  if (cooldown > 0 || shots.length >= (rapidFireTimer > 0 ? 7 : 3) || shieldTimer > 0) {
    return;
  }
  cooldown = rapidFireTimer > 0 ? 0.12 : 0.25;
  shots.push({
    x: playerX,
    y: playerY() - 16,
  });
  tone(300, 900, 0.06, 'square', 0.035);
}

/** The strong shot: a satellite that goes up, turns and comes back, striking on both ways. */
function launchSatellite(charge) {
  const bottom = playerY() - 14;
  // With a boss on screen it turns right on top of it.
  const top = fight.boss ? fight.boss.y : 26 + (1 - charge) * height * 0.3;
  satellites.push({
    x: playerX,
    y: bottom,
    centreX: playerX,
    centreY: (bottom + top) / 2,
    reachX: 20 + charge * 34,
    reachY: (bottom - top) / 2,
    side: orbitSide,
    angle: 0,
    charge,
    struck: new Set(),
    hasStruckBoss: false,
  });
  orbitSide = -orbitSide;
  tone(260, 1040, 0.4, 'triangle', 0.08);
  noise(0.15, 1400);
}

const orbitPoint = ({ centreX, centreY, reachX, reachY, side }, angle) => [
  clamp(centreX + Math.sin(angle) * reachX * side, 8, width - 8),
  centreY + Math.cos(angle) * reachY,
];

function updateSatellites(dt) {
  satellites = satellites.filter((satellite) => {
    const { angle } = satellite;
    // Two steps per frame, so that it never skips a target.
    for (let k = 0; k < 2; k++) {
      satellite.angle += (TAU / 1.9 / 2) * dt;
      [satellite.x, satellite.y] = orbitPoint(satellite, satellite.angle);
      const reach = 5 + satellite.charge * 6;
      for (const e of [...enemies]) {
        const radius = e.k === 'crystal' ? 4 + 14 * SIZE[e.z] : 11;
        if (!e.gone && !satellite.struck.has(e) && Math.hypot(e.x - satellite.x, e.y - satellite.y) < radius + reach) {
          satellite.struck.add(e);
          destroyEnemy(e, satellite.charge > 0.6);
        }
      }
      if (!satellite.hasStruckBoss) {
        satellite.hasStruckBoss = fight.blast(
          satellite.x,
          satellite.y,
          reach,
          Math.ceil(satellite.charge * SATELLITE_POWER),
        );
      }
    }
    if (angle < Math.PI && satellite.angle >= Math.PI) {
      satellite.struck.clear();
      satellite.hasStruckBoss = false;
    }
    return satellite.angle < TAU;
  });
}

function shield() {
  if (mode !== 'play' || respawnTimer > 0 || shieldTimer > 0 || shieldCooldown > 0) {
    return;
  }
  shieldTimer = SHIELD_SECONDS;
  tone(1200, 1180, 0.7, 'sine', 0.09);
  tone(1800, 1770, 0.5, 'sine', 0.05);
}

// Position along the probe train, which zigzags down the screen.
function trainPoint(s) {
  // spaced rows; it leaves by one side and re-enters at the top
  const L = width - 36,
    gap = isLandscape ? 30 : 34,
    n = isLandscape ? 3 : 4,
    all = n * L + 120;
  if (s > 0) {
    s %= all;
  }
  if (s < 0) {
    return [18 + s, 40, 1];
  }
  const leg = Math.min(n - 1, Math.floor(s / L)),
    f = s / L - leg,
    u = leg < n - 1 ? clamp((f - 0.84) / 0.16, 0, 1) : 0,
    d = leg % 2 ? -1 : 1;
  return [d < 0 ? 18 + L * (1 - f) : 18 + L * f, 40 + gap * (leg + u * u * (3 - 2 * u)), d];
}

function update(dt) {
  time += dt;
  shakeTimer = Math.max(0, shakeTimer - dt);
  particles = particles.filter((b) => {
    b.t -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += 190 * dt;
    b.a += 8 * dt;
    return b.t > 0;
  });
  floatingTexts = floatingTexts.filter((p) => {
    p.t -= dt;
    p.y -= 14 * dt;
    return p.t > 0;
  });
  if (mode !== 'play') {
    return;
  }
  invulnerableFor -= dt;
  cooldown -= dt;
  introTimer -= dt;
  const due = gunner.pull(dt);
  rapidFireTimer -= dt;
  if (shieldTimer > 0) {
    shieldTimer -= dt;
    if (shieldTimer <= 0) {
      shieldCooldown = SHIELD_RECHARGE_SECONDS;
    }
  } else if (shieldCooldown > 0) {
    shieldCooldown -= dt;
    if (shieldCooldown <= 0) {
      tone(1400, 1400, 0.15, 'sine', 0.05);
    }
  }
  if (respawnTimer > 0) {
    respawnTimer -= dt;
    if (respawnTimer <= 0) {
      if (lives <= 0) {
        for (let i = 0; i < 6; i++) {
          tone(500 - i * 60, 470 - i * 60, 0.1, 'triangle', 0.08, i * 0.12 * (1 + i * 0.15));
        }
        setMode('over');
        return;
      }
      playerX = width / 2;
      invulnerableFor = 2;
      shieldTimer = shieldCooldown = 0;
    }
  } else {
    playerX = clamp(playerX + steerX(held) * (shieldTimer > 0 ? 70 : 125) * dt, 12, width - 12);
    if ((held.fire || touch.isActive) && !gunner.charge && intermissionTimer <= 0) {
      shoot();
    }
    if (due.released && intermissionTimer <= 0) {
      launchSatellite(due.released);
    }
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
  const h = difficulty();
  trainPosition += 74 * h * dt;
  attackTimer -= dt;
  for (const e of enemies) {
    e.flash = (e.flash ?? 0) - dt;
    if (e.k === 'fighter') {
      if (e.s === 'hold') {
        // rigid grid that sways as a whole, so nothing overlaps
        const tx =
            width / 2 + ((e.i % COLS) - 1.5) * (isLandscape ? 48 : 40) + Math.sin(time * 0.8) * (isLandscape ? 44 : 24),
          ty = (isLandscape ? 30 : 42) + ((e.i / COLS) | 0) * (isLandscape ? 26 : 30),
          k = 1 - Math.pow(0.03, dt);
        e.x += (tx - e.x) * k;
        e.y += (ty - e.y) * k;
      } else {
        // spiral dive
        e.t += dt;
        e.cx += clamp(playerX - e.cx, -38, 38) * dt;
        e.cy += 58 * h * dt;
        e.x = clamp(e.cx + Math.sin(e.t * 3.2) * 26, 8, width - 8);
        e.y = e.cy;
        if (!e.shot && e.cy > height * 0.4) {
          e.shot = 1;
          fireAtPlayer(e.x, e.y);
        }
        if (e.cy > height + 26) {
          if (e.guest) {
            e.gone = 1;
          } else {
            e.s = 'hold';
            e.x = width / 2 + ((e.i % COLS) - 1.5) * 40;
            e.y = -24;
          }
        }
      }
    } else if (e.k === 'probe') {
      [e.x, e.y, e.dir] = trainPoint(trainPosition - e.i * 36);
    } else if (e.k === 'lancer') {
      const target = (width * (e.i + 0.5)) / e.n + Math.sin(time * 0.7 + e.i) * (width / e.n) * 0.3;
      e.x += (target - e.x) * Math.min(1, dt * 1.5);
      e.y += (height * (e.i % 2 ? 0.26 : 0.14) - e.y) * Math.min(1, dt * 1.6);
      e.wait -= dt;
      if (e.wait <= 0 && respawnTimer <= 0) {
        e.wait = randomBetween(3.4, 5) / h;
        const x = e.x;
        fight.act.beam([x, e.y + 14, x, height], { width: 11, warning: 1 });
      }
    } else if (e.k === 'ram') {
      e.wait -= dt;
      if (e.wait > 0.6) {
        e.x += clamp(playerX - e.x, -46, 46) * dt;
        e.y += (height * 0.36 - (e.i % 3) * 6 - e.y) * Math.min(1, dt * 1.8);
      } else if (e.wait <= 0) {
        e.y += 260 * h * dt;
        if (e.y > height + 24) {
          e.y = -30;
          e.wait = randomBetween(2.4, 3.6);
        }
      }
    } else {
      if (e.by < crystalCeiling()) {
        e.by += 34 * dt;
      }
      e.ph += dt * (1 + 0.25 * (3 - e.z));
      e.x += e.vx * h * dt;
      const m = 14 * SIZE[e.z];
      if (e.x < m) {
        e.x = m;
        e.vx = Math.abs(e.vx);
      }
      if (e.x > width - m) {
        e.x = width - m;
        e.vx = -Math.abs(e.vx);
      }
      e.y = e.by + (1 - Math.cos(e.ph)) * height * 0.07;
    }
    const r = e.k === 'crystal' ? 14 * SIZE[e.z] : 11,
      d = Math.hypot(e.x - playerX, e.y - playerY());
    if (respawnTimer <= 0) {
      if (shieldTimer > 0 && d < r + 17) {
        destroyEnemy(e, true);
      } else if (invulnerableFor <= 0 && shieldTimer <= 0 && d < r + 6) {
        destroyEnemy(e, true);
        hitPlayer();
      }
    }
  }
  // crystals push each other apart
  const cr = enemies.filter((e) => e.k === 'crystal' && !e.gone);
  for (let i = 0; i < cr.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = cr[i],
        b = cr[j],
        dx = a.x - b.x || 0.1,
        dy = a.y - b.y,
        d = Math.hypot(dx, dy) || 0.1,
        m = 14 * (SIZE[a.z] + SIZE[b.z]) + 9;
      if (d < m) {
        const p = (Math.min(1, dt * 7) * (m - d)) / d / 2;
        a.x += dx * p;
        b.x -= dx * p;
        a.by = clamp(a.by + dy * p, 20, height * 0.48);
        b.by = clamp(b.by - dy * p, 20, height * 0.48);
      }
    }
  }
  // attacks
  if (attackTimer <= 0 && enemies.length && respawnTimer <= 0) {
    attackTimer = (randomBetween(1.1, 2.1) / h) * (enemies.length < 4 ? 0.75 : 1);
    const t =
        enemies.filter((e) => e.s === 'dive').length > cycle()
          ? []
          : enemies.filter((e) => e.k === 'fighter' && e.s === 'hold'),
      v = enemies.filter((e) => e.y > 10 && e.y < height * 0.65 && (e.k === 'probe' || e.k === 'crystal'));
    if (t.length && (!v.length || Math.random() < 0.55)) {
      const e = t[(Math.random() * t.length) | 0];
      Object.assign(e, {
        s: 'dive',
        t: 0,
        cx: e.x,
        cy: e.y - 16,
        shot: 0,
      });
      tone(500, 900, 0.35, 'sine', 0.05);
    } else if (v.length) {
      const e = v[(Math.random() * v.length) | 0];
      fireAtPlayer(e.x, e.y + 8);
    }
  }
  fight.update(dt);
  session.setTense(Boolean(fight.boss));
  shots = shots.filter((s) => {
    for (let k = 0; k < 2; k++) {
      s.y -= 145 * dt;
      if (s.y < -6) {
        return false;
      }
      if (fight.hit(s)) {
        return false;
      }
      const e = enemies.find(
        (e) => !e.gone && Math.hypot(e.x - s.x, e.y - s.y) < (e.k === 'crystal' ? 4 + 14 * SIZE[e.z] : 12.5),
      );
      if (e) {
        destroyEnemy(e);
        return false;
      }
    }
    return true;
  });
  updateSatellites(dt);
  enemies = enemies.filter((e) => !e.gone);
  enemyShots = enemyShots.filter((b) => {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const d = respawnTimer <= 0 ? Math.hypot(b.x - playerX, b.y - playerY()) : 99;
    if (shieldTimer > 0 && d < 19) {
      addScore(5);
      tone(2000, 1700, 0.06, 'sine', 0.05);
      particles.push({
        x: b.x,
        y: b.y,
        vx: randomBetween(-50, 50),
        vy: -60,
        t: 0.4,
        a: 0,
        c: '#6fd3f2',
      });
      return false;
    }
    if (d < 10 && invulnerableFor <= 0 && shieldTimer <= 0) {
      b.hit = 1;
    }
    return b.y < height + 6 && b.x > -8 && b.x < width + 8;
  });
  if (enemyShots.some((b) => b.hit)) {
    hitPlayer();
  }
  powerCells = powerCells.filter((k) => {
    k.y += 48 * dt;
    if (respawnTimer <= 0 && Math.hypot(k.x - playerX, k.y - playerY()) < 19) {
      rapidFireTimer = 8;
      addScore(50);
      floatingTexts.push({
        x: playerX,
        y: playerY() - 22,
        n: 'Fuego rápido',
        t: 1.4,
      });
      for (let i = 0; i < 8; i++) {
        tone(700 + i * 90, 600 + i * 90, 0.04, 'square', 0.04, i * 0.04);
      }
      return false;
    }
    return k.y < height + 8;
  });
  if (!enemies.length && !fight.boss && respawnTimer <= 0) {
    intermissionTimer = 2.2;
    enemyShots = [];
    const n = (isBossSector() ? 1000 : 200) + 50 * level;
    banner = [isBossSector() ? '¡Jefe destruido!' : 'Sector despejado', '+' + n + ' puntos'];
    addScore(n);
    [523, 659, 784].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.08, i * 0.1));
  }
}

// Rendering
function drawSatellite(x, y, charge, turn) {
  const radius = 2 + charge * 5;
  dot(ctx, x, y, radius * 1.8, '#ffb43c44');
  shape(ctx, null, (c) => c.ellipse(x, y, radius * 2, radius * 0.7, turn * 3, 0, TAU), 1.4, '#ffe6b8');
  dot(ctx, x, y, radius, '#ffb43c');
  dot(ctx, x - radius * 0.25, y - radius * 0.25, radius * 0.45, '#fff');
}

function drawOrbit(satellite) {
  for (let i = 1; i < 14; i++) {
    const angle = satellite.angle - i * 0.07;
    if (angle > 0) {
      ctx.globalAlpha = 0.6 * (1 - i / 14);
      dot(ctx, ...orbitPoint(satellite, angle), (2 + satellite.charge * 4) * (1 - i / 16), '#ffb43c');
    }
  }
  ctx.globalAlpha = 1;
  drawSatellite(satellite.x, satellite.y, satellite.charge, satellite.angle);
}

let backdrop;

function paintBackdrop() {
  // few, dim stars: anything bright matters
  backdrop = document.createElement('canvas');
  backdrop.width = canvas.width;
  backdrop.height = canvas.height;
  const c = backdrop.getContext('2d');
  c.scale(pixelRatio, pixelRatio);
  c.fillStyle = '#0b0d12';
  c.fillRect(0, 0, width, height);
  for (let i = 0; i < 60; i++) {
    const x = (i * 73.7) % width,
      y = (i * i * 17.3 + i * 41) % (height * 0.92);
    c.fillStyle = i % 7 ? '#323a45' : '#5a6675';
    c.fillRect(x, y, i % 7 ? 1 : 1.3, i % 7 ? 1 : 1.3);
  }
  // icy planet at the bottom, lit from the left
  const r = width * 1.6,
    y = height + r - 15;
  let q = c.createRadialGradient(width / 2, y, r - 2, width / 2, y, r + 16);
  q.addColorStop(0, '#2b6f8f');
  q.addColorStop(0.25, '#1c4a6188');
  q.addColorStop(1, '#1c4a6100');
  dot(c, width / 2, y, r + 16, q);
  q = c.createLinearGradient(0, 0, width, 0);
  q.addColorStop(0, '#5fa3bd');
  q.addColorStop(0.6, '#2f6a84');
  q.addColorStop(1, '#173c4e');
  dot(c, width / 2, y, r, q);
  c.save();
  c.beginPath();
  c.arc(width / 2, y, r, 0, TAU);
  c.clip();
  for (const [x, w, d] of [
    [0.2, 0.3, 6],
    [0.62, 0.4, 9],
    [0.4, 0.2, 12],
  ]) {
    shape(c, '#ffffff1c', (c) => c.ellipse(width * x, height - 15 + d + 2, (width * w) / 2, 1.3, 0, 0, TAU));
  }
  c.restore();
}

const DISPLAY_FONT = "'Russo One','Trebuchet MS',sans-serif";

function drawBanner(s, y, z, c) {
  ctx.font = `400 ${z}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0b0d12';
  ctx.strokeText(s, width / 2, y);
  ctx.fillStyle = c;
  ctx.fillText(s, width / 2, y);
}

let shownCharge = -1;

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(backdrop, 0, 0);
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  if (shakeTimer > 0) {
    ctx.translate(randomBetween(-2, 2), randomBetween(-2, 2));
  }
  if (mode !== 'title') {
    fight.draw();
    const f = ((time * 8) % 2) | 0;
    for (const e of enemies) {
      e.k === 'probe'
        ? drawSprite('probe', (f + e.i) % 2, e.x, e.y)
        : e.k === 'crystal'
          ? drawSprite('crystal' + e.z, (time * 4 + e.ph) & 1, e.x, e.y)
          : drawSprite(e.k, e.flash > 0 ? 1 : f, e.x, e.y, e.s === 'dive' ? -Math.cos(e.t * 3.2) * 0.5 : 0);
    }
    for (const k of powerCells) {
      drawSprite('cell', 0, k.x, k.y);
    }
    for (const s of shots) {
      drawSprite('laser', 0, s.x, s.y);
    }
    satellites.forEach(drawOrbit);
    for (const b of enemyShots) {
      drawSprite('orb', 0, b.x, b.y);
    }
  }
  if (respawnTimer <= 0 && mode !== 'over' && !(mode === 'play' && invulnerableFor > 0 && ((time * 9) | 0) % 2)) {
    drawSprite('ship', (time * 12) & 1, playerX, playerY());
    if (gunner.charge > 0) {
      const beat = reducedMotion ? 0 : time;
      drawForming(ctx, playerX, playerY() - 22, gunner.charge, beat, '#ffb43c');
      drawSatellite(playerX, playerY() - 22, gunner.charge * 0.85, beat);
    }
    if (shieldTimer > 0) {
      ctx.globalAlpha = shieldTimer < 0.5 && ((time * 14) | 0) % 2 ? 0.35 : 1;
      shape(ctx, '#6fd3f233', (c) => c.arc(playerX, playerY(), 19, 0, TAU), 2, '#6fd3f2');
      shape(ctx, null, (c) => c.arc(playerX, playerY(), 15.5, 3.5, 4.4), 1.5, '#fff');
      ctx.globalAlpha = 1;
    }
    if (rapidFireTimer > 0 && mode === 'play') {
      ctx.fillStyle = '#6fd3f2';
      ctx.fillRect(playerX - 10, playerY() + 18, (20 * rapidFireTimer) / 8, 2);
    }
  }
  for (const b of particles) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.a);
    ctx.globalAlpha = Math.min(1, b.t * 4);
    ctx.fillStyle = b.c;
    ctx.fillRect(-2, -1.2, 4, 2.4);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.font = `400 10px ${DISPLAY_FONT}`;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0b0d12';
  ctx.fillStyle = '#fff';
  for (const p of floatingTexts) {
    const x = clamp(p.x, 42, width - 42);
    ctx.strokeText(p.n, x, p.y);
    ctx.fillText(p.n, x, p.y);
  }
  if (mode === 'play' && (introTimer > 0 || intermissionTimer > 0)) {
    drawBanner(banner[0], height * 0.6, 23, '#fff');
    drawBanner(banner[1], height * 0.6 + 17, 12, '#6fd3f2');
  }
  const c =
    shieldTimer > 0
      ? Math.round((shieldTimer / SHIELD_SECONDS) * 100)
      : shieldCooldown > 0
        ? Math.round((1 - shieldCooldown / SHIELD_RECHARGE_SECONDS) * 100)
        : 100;
  if (c !== shownCharge) {
    shownCharge = c;
    byId('shield-button').style.setProperty('--c', c + '%');
  }
}

let lastFrame = 0;

function frame(t) {
  const dt = Math.min(0.033, (t - lastFrame) / 1000 || 0);
  lastFrame = t;
  if (mode !== 'pause' && !session.isHolding(dt)) {
    update(dt);
  }
  draw();
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  session.draw(ctx, width, height);
  requestAnimationFrame(frame);
}

function resize() {
  const b = byId('viewport').getBoundingClientRect();
  if (!b.width || !b.height) {
    return;
  }
  const r = b.width / b.height,
    w2 = r > 1.05,
    w = w2 ? clamp(215 * r, 228, 370) : 220,
    h = w2 ? 215 : clamp(220 / r, 250, 370),
    s = Math.min(b.width / w, b.height / h),
    k = s * Math.min(devicePixelRatio || 1, 2.5);
  if (backdrop && Math.abs(w - width) < 0.5 && Math.abs(h - height) < 0.5 && Math.abs(k - pixelRatio) < 0.01) {
    return;
  }
  const turned = backdrop && w2 !== isLandscape,
    fx = w / width,
    fy = h / height;
  playerX = clamp(playerX * fx, 12, w - 12);
  enemies.forEach((e) => {
    e.x *= fx;
    e.y *= fy;
    if (e.by > 34) {
      e.by *= fy;
    }
    if (e.cx != null) {
      e.cx *= fx;
      e.cy *= fy;
    }
  });
  width = w;
  height = h;
  pixelRatio = k;
  isLandscape = w2;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  canvas.style.width = width * s + 'px';
  canvas.style.height = height * s + 'px';
  renderSprites();
  paintBackdrop();
  if (turned) {
    enemyShots = [];
    shots = [];
    satellites = [];
    powerCells = [];
    if (mode === 'play') {
      setMode('pause');
    }
  }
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
  onTap: () => shield(),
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

bindActionButton('shield-button', audio, shield);

bindControls({
  held: held,
  audio,
  actions: {
    ArrowDown: shield,
    s: shield,
  },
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
