import { TAU, clamp, randomBetween } from '../../shared/math.js';
import { createAudio, vibrate } from '../../shared/audio.js';
import { bindActionButton, bindControls, releaseAll } from '../../shared/controls.js';
import { loadHighScore, saveHighScore } from '../../shared/high-score.js';
import { ART, INK, SIZE, shape, dot, poly } from './sprites.js';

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
  ['crystal', 'Cristal<br>40, 60 y 100'],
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

const { wake: wakeAudio, tone: tone, noise: noise } = audio;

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

let enemies = [],
  shots = [],
  enemyShots = [],
  powerCells = [],
  particles = [],
  floatingTexts = [],
  boss = null,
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
  },
  playerY = () => height - 36,
  cycle = () => ((level - 1) / 5) | 0,
  difficulty = () => 1 + Math.min(level - 1, 14) * 0.05;

const WAVE_NAMES = ['Cazas', 'Sondas', 'Cristales', 'Escolta', 'Estación Vórtice'];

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

const crystalCeiling = () => ((level - 1) % 5 === 3 ? (isLandscape ? 88 : 112) : 42);

// crystal ceiling: below the fighters when there are any
function startWave() {
  enemies = [];
  shots = [];
  enemyShots = [];
  powerCells = [];
  boss = null;
  introTimer = 1.7;
  attackTimer = 2.6;
  trainPosition = -20;
  const s = (level - 1) % 5,
    c = cycle();
  banner = ['Sector ' + level, WAVE_NAMES[s]];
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
  if (s === 2) {
    add(2 + Math.min(c, 1), (i, n) => createCrystal(3, (width * (i + 0.5)) / n, -24, (i % 2 ? 1 : -1) * 22));
  }
  if (s === 3) {
    add(8, createFighter);
    add(1 + Math.min(c, 1), (i) => createCrystal(3, width * (0.3 + 0.4 * i), -24, 22));
  }
  if (s === 4) {
    boss = {
      y: -80,
      t: 0,
      hour: 2.5,
      n: 0,
      open: 0,
      hp: 12 + c * 4,
      max: 12 + c * 4,
      w: [
        {
          hp: 5 + c * 2,
          f: 0,
        },
        {
          hp: 5 + c * 2,
          f: 0,
        },
      ],
      pen: {
        hp: 6 + c * 2,
        f: 0,
      },
      f: 0,
      wt: 1.5,
      side: 0,
    };
  }
}

function startGame() {
  score = 0;
  level = 1;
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
  drag = null;
  const T = {
    title: [byId('overlay-title').textContent, byId('overlay-text').textContent, byId('start-button').textContent],
    pause: ['Pausa', 'El enemigo mantiene la posición.', 'Seguir'],
    over: [
      'Nave destruida',
      score && score >= highScore
        ? `Nuevo récord: ${score} puntos.`
        : `${score} puntos. Llegaste al sector ${level}. El récord es ${highScore}.`,
      'Otra vez',
    ],
  }[m];
  byId('overlay').hidden = !T;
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

function spawnParticles(x, y, n, v = 85) {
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
      c: SPARK_COLOURS[i % 5],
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

function destroyEnemy(e) {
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

function bossGeometry(b) {
  const x = width / 2 + Math.sin(b.t * 0.5) * (width / 2 - 74),
    a = Math.sin(b.t * 1.5) * 0.6;
  return {
    x,
    y: b.y,
    a,
    wx: [x - 56, x + 56],
    wy: [b.y + 8 + Math.sin(b.t * 1.3) * 7, b.y + 8 - Math.sin(b.t * 1.3) * 7],
    bx: x + Math.sin(a) * 44,
    by: b.y + 22 + Math.cos(a) * 44,
  };
}

const isArmoured = (b) => b.w[0].hp > 0 || b.w[1].hp > 0 || b.pen.hp > 0;

function hitBoss(s) {
  const b = boss,
    q = bossGeometry(b),
    near = (x, y, r) => Math.hypot(s.x - x, s.y - y) < r;
  const part = (p, x, y, r, pts) => {
    if (p.hp <= 0 || !near(x, y, r)) {
      return false;
    }
    p.hp--;
    p.f = 0.1;
    tone(500, 350, 0.07);
    if (p.hp <= 0) {
      addScore(pts, x, y);
      spawnParticles(x, y, 20);
      noise(0.4);
    }
    return true;
  };
  if (
    part(b.w[0], q.wx[0], q.wy[0], 10, 300) ||
    part(b.w[1], q.wx[1], q.wy[1], 10, 300) ||
    part(b.pen, q.bx, q.by, 12, 500)
  ) {
    return true;
  }
  if (Math.abs(s.x - q.x) < 36 && s.y < q.y + 24 && s.y > q.y - 30) {
    if (isArmoured(b)) {
      particles.push({
        x: s.x,
        y: s.y,
        vx: randomBetween(-40, 40),
        vy: 30,
        t: 0.3,
        a: 0,
        c: '#6fd3f2',
      });
      tone(1600, 1500, 0.04, 'square', 0.03);
      return true;
    }
    if (near(q.x, q.y - 2, 24)) {
      b.hp--;
      b.f = 0.1;
      tone(400, 250, 0.08);
      if (b.hp <= 0) {
        addScore(3000 + cycle() * 1000, q.x, q.y);
        for (let i = 0; i < 5; i++) {
          spawnParticles(q.x + randomBetween(-35, 35), q.y + randomBetween(-30, 30), 22, 150);
        }
        noise(1.2, 900);
        vibrate(200);
        shakeTimer = reducedMotion ? 0 : 0.6;
        enemies.forEach((e) => spawnParticles(e.x, e.y, 8));
        enemies = [];
        enemyShots = [];
        boss = null;
      }
    }
    return true;
  }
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
    playerX = clamp(playerX + (held.right - held.left) * (shieldTimer > 0 ? 70 : 125) * dt, 12, width - 12);
    if ((held.fire || drag) && intermissionTimer <= 0) {
      shoot();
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
        destroyEnemy(e);
      } else if (invulnerableFor <= 0 && shieldTimer <= 0 && d < r + 6) {
        destroyEnemy(e);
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
  if (attackTimer <= 0 && enemies.length && !boss && respawnTimer <= 0) {
    attackTimer = (randomBetween(1.1, 2.1) / h) * (enemies.length < 4 ? 0.75 : 1);
    const t =
        enemies.filter((e) => e.s === 'dive').length > cycle()
          ? []
          : enemies.filter((e) => e.k === 'fighter' && e.s === 'hold'),
      v = enemies.filter((e) => e.y > 10 && e.y < height * 0.65 && e.k !== 'fighter');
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
  if (boss) {
    const b = boss;
    b.t += dt;
    b.f -= dt;
    b.pen.f -= dt;
    b.w.forEach((w) => (w.f -= dt));
    b.open -= dt;
    b.y += ((isLandscape ? 42 : 54) - b.y) * Math.min(1, dt * 1.2);
    const q = bossGeometry(b);
    if (introTimer <= 0 && respawnTimer <= 0) {
      b.wt -= dt;
      if (b.wt <= 0) {
        b.wt = 1.3 / h;
        b.side ^= 1;
        if (b.w[b.side].hp > 0) {
          fireAt(q.wx[b.side], q.wy[b.side] + 12, 0, 85 * h);
        }
        if (!isArmoured(b)) {
          fireAtPlayer(q.x, q.y + 20, 100);
        }
      }
      b.hour -= dt;
      if (b.hour <= 0) {
        b.hour = 3.4 / h;
        b.n++;
        [0, 0.18].forEach((w) => tone(w ? 660 : 880, w ? 660 : 880, 0.25, 'sine', 0.1, w));
        if (b.n % 2) {
          for (let i = -2; i <= 2; i++) {
            const a = i * 0.36;
            fireAt(q.x, q.y + 18, Math.sin(a) * 80 * h, Math.cos(a) * 80 * h);
          }
        } else {
          b.open = 1;
          enemies.push({
            ...createFighter(0),
            s: 'dive',
            guest: 1,
            t: 0,
            x: q.x,
            y: q.y,
            cx: q.x,
            cy: q.y + 10,
          });
        }
      }
    }
    if (
      respawnTimer <= 0 &&
      invulnerableFor <= 0 &&
      shieldTimer <= 0 &&
      b.pen.hp > 0 &&
      Math.hypot(q.bx - playerX, q.by - playerY()) < 16
    ) {
      hitPlayer();
    }
  }
  shots = shots.filter((s) => {
    for (let k = 0; k < 2; k++) {
      s.y -= 145 * dt;
      if (s.y < -6) {
        return false;
      }
      if (boss && hitBoss(s)) {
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
  if (!enemies.length && !boss && respawnTimer <= 0) {
    intermissionTimer = 2.2;
    enemyShots = [];
    const n = (level % 5 ? 200 : 1000) + 50 * level;
    banner = [level % 5 ? 'Sector despejado' : '¡Estación destruida!', '+' + n + ' puntos'];
    addScore(n);
    [523, 659, 784].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.08, i * 0.1));
  }
}

// Rendering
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

function drawBoss(b) {
  const q = bossGeometry(b),
    { x, y } = q,
    C = '#ff7a1f';
  ctx.save();
  for (const i of [0, 1]) {
    // side turrets
    const d = i ? 1 : -1,
      X = q.wx[i],
      Y = q.wy[i];
    shape(
      ctx,
      null,
      (c) => {
        c.moveTo(x + d * 30, y);
        c.lineTo(b.w[i].hp > 0 ? X : x + d * 40, b.w[i].hp > 0 ? Y : y + 3);
      },
      4,
      '#56616c',
    );
    if (b.w[i].hp > 0) {
      shape(ctx, b.w[i].f > 0 ? '#fff' : '#9aa7b2', (c) => c.roundRect(X - 8, Y - 10, 16, 18, 4));
      shape(ctx, '#6d7a86', (c) => c.roundRect(X, Y - 10, 8, 18, 4));
      shape(ctx, '#56616c', (c) => c.rect(X - 3, Y + 8, 6, 6));
      dot(ctx, X, Y - 1, 3.5, C);
    }
  }
  if (b.pen.hp > 0) {
    shape(
      ctx,
      null,
      (c) => {
        c.moveTo(x, y + 20);
        c.lineTo(q.bx, q.by);
      },
      4,
      '#56616c',
    );
    dot(ctx, q.bx, q.by, 10.5, b.pen.f > 0 ? '#fff' : '#9aa7b2');
    dot(ctx, q.bx, q.by, 6.5, INK);
    dot(ctx, q.bx, q.by, 4, C);
  }
  shape(
    ctx,
    '#7d8a96',
    poly(x - 22, y - 30, x + 22, y - 30, x + 37, y - 3, x + 22, y + 24, x - 22, y + 24, x - 37, y - 3),
  );
  shape(ctx, '#5a6671', poly(x + 4, y - 30, x + 22, y - 30, x + 37, y - 3, x + 22, y + 24, x + 4, y + 24));
  shape(
    ctx,
    '#aab6c0',
    poly(x - 22, y - 30, x + 22, y - 30, x + 19, y - 26, x - 20, y - 26, x - 33, y - 3, x - 37, y - 3),
  );
  for (const [a, e] of [
    [-15, -22],
    [15, -22],
    [-27, -3],
    [27, -3],
    [-15, 17],
    [15, 17],
  ]) {
    dot(ctx, x + a, y + e, 1.7, b.open > 0 ? '#fff' : C);
  }
  dot(ctx, x, y - 3, 18, INK);
  if (isArmoured(b)) {
    // shutter closed
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6 + (reducedMotion ? 0 : time * 0.4);
      shape(
        ctx,
        i % 2 ? '#46515b' : '#56616c',
        (c) => {
          c.moveTo(x, y - 3);
          c.arc(x, y - 3, 16, a, a + TAU / 6);
          c.closePath();
        },
        1,
      );
    }
    dot(ctx, x, y - 3, 4.5, INK);
    dot(ctx, x, y - 3, 2.2, C);
  } else {
    // core exposed
    const k = reducedMotion ? 0 : Math.sin(time * 8);
    dot(ctx, x, y - 3, 14 + k, b.f > 0 ? '#fff' : '#e23a2e');
    dot(ctx, x, y - 3, 9 + k * 0.7, C);
    dot(ctx, x, y - 3, 5, '#fff0c2');
    ctx.fillStyle = '#323a45';
    ctx.fillRect(x - 31, y + 30, 62, 4);
    ctx.fillStyle = C;
    ctx.fillRect(x - 31, y + 30, (62 * b.hp) / b.max, 4);
  }
  ctx.restore();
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
    if (boss) {
      drawBoss(boss);
    }
    const f = ((time * 8) % 2) | 0;
    for (const e of enemies) {
      e.k === 'probe'
        ? drawSprite('probe', (f + e.i) % 2, e.x, e.y)
        : e.k === 'crystal'
          ? drawSprite('crystal' + e.z, (time * 4 + e.ph) & 1, e.x, e.y)
          : drawSprite('fighter', f, e.x, e.y, e.s === 'dive' ? -Math.cos(e.t * 3.2) * 0.5 : 0);
    }
    for (const k of powerCells) {
      drawSprite('cell', 0, k.x, k.y);
    }
    for (const s of shots) {
      drawSprite('laser', 0, s.x, s.y);
    }
    for (const b of enemyShots) {
      drawSprite('orb', 0, b.x, b.y);
    }
  }
  if (respawnTimer <= 0 && mode !== 'over' && !(mode === 'play' && invulnerableFor > 0 && ((time * 9) | 0) % 2)) {
    drawSprite('ship', (time * 12) & 1, playerX, playerY());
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
  if (mode !== 'pause') {
    update(dt);
  }
  draw();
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
    powerCells = [];
    if (mode === 'play') {
      setMode('pause');
    }
  }
}

// Input
let drag = null;

canvas.addEventListener('pointerdown', (v) => {
  v.preventDefault();
  wakeAudio();
  if (mode !== 'play') {
    return;
  }
  if (drag) {
    shield();
    return;
  }
  drag = {
    id: v.pointerId,
    x: v.clientX,
  };
  canvas.setPointerCapture(v.pointerId);
});

canvas.addEventListener('pointermove', (v) => {
  if (!drag || v.pointerId !== drag.id) {
    return;
  }
  if (respawnTimer <= 0) {
    playerX = clamp(playerX + (((v.clientX - drag.x) * width) / canvas.clientWidth) * 1.25, 12, width - 12);
  }
  drag.x = v.clientX;
});

for (const n of ['pointerup', 'pointercancel']) {
  canvas.addEventListener(n, (v) => {
    if (drag && v.pointerId === drag.id) {
      drag = null;
    }
  });
}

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
