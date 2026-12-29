import { TAU, clamp, pick, randomBetween } from '../../shared/math.js';
import { createAudio, vibrate } from '../../shared/audio.js';
import { bindControls, releaseAll } from '../../shared/controls.js';
import { loadHighScore, saveHighScore } from '../../shared/high-score.js';
import { ART, INK, shape, dot, poly, box } from './sprites.js';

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
  c.width = c.height = Math.ceil(40 * k);
  const q = c.getContext('2d');
  q.scale(k, k);
  q.translate(20, 20);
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

function drawSprite(n, f, x, y, a = 0, z = 1) {
  ctx.save();
  ctx.translate(x, y);
  if (a) {
    ctx.rotate(a);
  }
  ctx.drawImage(spriteCache[n][f], -20 * z, -20 * z, 40 * z, 40 * z);
  ctx.restore();
}

for (const [n, t] of [
  ['orbiter', 'Pareja<br>40 pts'],
  ['folder', 'Pliegue<br>60 pts'],
  ['satellite', 'Satélite<br>120 pts'],
]) {
  const e = document.createElement('figure');
  e.innerHTML = t;
  e.prepend(renderSprite(n, 5, 1));
  byId('bestiary').append(e);
}

const audio = createAudio();

const { wake: wakeAudio, tone: tone, noise: noise } = audio;

// State
let mode = 'title',
  score = 0,
  level = 1,
  lives = 3,
  highScore = 0,
  nextLife = 5000,
  time = 0;

highScore = loadHighScore('stellar-tug');

let moduleCount = 0,
  enemies = [],
  shots = [],
  enemyShots = [],
  rocks = [],
  particles = [],
  floatingTexts = [],
  freighter = null,
  docking = null,
  playerX = width / 2,
  cooldown = 0,
  invulnerableFor = 0,
  respawnTimer = 0,
  intermissionTimer = 0,
  introTimer = 0,
  attackTimer = 2,
  shakeTimer = 0,
  wasFiring = 0,
  previousDrag = null,
  banner = ['', ''];

const held = {
    left: 0,
    right: 0,
    fire: 0,
  },
  playerY = () => height - 38,
  difficulty = () => 1 + Math.min(level - 1, 14) * 0.045,
  cycle = () => ((level - 1) / 5) | 0;

const WAVE_NAMES = ['Parejas', 'Pliegues', 'Lluvia de chatarra', 'Satélites', 'El Carguero'],
  MODULE_NAMES = ['Ala izquierda', 'Ala derecha', 'Taladro'];

const halfWidth = () => (moduleCount ? 19 : 9);

// side pods make you wider
function startWave() {
  enemies = [];
  shots = [];
  enemyShots = [];
  rocks = [];
  freighter = null;
  docking = null;
  introTimer = 1.7;
  attackTimer = 2.6;
  const s = (level - 1) % 5,
    c = cycle();
  banner = ['Ruta ' + level, WAVE_NAMES[s]];
  if (s === 0) {
    for (let i = 0; i < 5; i++) {
      const p = {
        cx: [0.24, 0.76, 0.5][i % 3],
        cy: -36 - i * 66,
        a: i,
      };
      for (const d of [0, 1]) {
        enemies.push({
          k: 'orbiter',
          pair: p,
          d,
          x: -50,
          y: -50,
          hp: 1,
          p: 40,
        });
      }
    }
  }
  if (s === 1) {
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 5; i++) {
        enemies.push({
          k: 'folder',
          r,
          i,
          x: width / 2,
          y: -30,
          hp: 1,
          p: 60,
        });
      }
    }
  }
  if (s === 2) {
    rocks = {
      left: 20 + c * 6,
      t: 1.8,
      lane: -1,
      w: [],
    };
  }
  if (s === 3) {
    for (let i = 0; i < 6; i++) {
      enemies.push({
        k: 'satellite',
        i,
        x: width / 2,
        y: -30,
        hp: 2,
        p: 120,
        ph: i * 0.9,
        open: 0,
      });
    }
  }
  if (s === 4) {
    freighter = {
      t: 0,
      hp: 10 + c * 3,
      max: 10 + c * 3,
      box: [0, 1, 2].map(() => ({
        hp: 5 + c * 2,
        f: 0,
      })),
      f: 0,
      wt: 2.2,
      n: 0,
      x: width + 120,
      y: isLandscape ? 40 : 58,
    };
  }
}

function startGame() {
  score = 0;
  level = 1;
  lives = 3;
  nextLife = 5000;
  moduleCount = 0;
  playerX = width / 2;
  invulnerableFor = 1;
  respawnTimer = intermissionTimer = 0;
  startWave();
  setMode('play');
  [196, 294, 392].forEach((f, i) => tone(f, f, 0.2, 'square', 0.04, i * 0.12));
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
  drag = previousDrag = null;
  wasFiring = 0;
  const T = {
    title: [byId('overlay-title').textContent, byId('overlay-text').textContent, byId('start-button').textContent],
    pause: ['Pausa', 'Motores al ralentí.', 'Seguir'],
    over: [
      'Remolcador perdido',
      score && score >= highScore
        ? `Nuevo récord: ${score} puntos.`
        : `${score} puntos. Llegaste a la ruta ${level}. El récord es ${highScore}.`,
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
      t: 0.9,
    });
  }
  if (score >= nextLife) {
    lives++;
    nextLife += 10000;
    floatingTexts.push({
      x: playerX,
      y: playerY() - 24,
      n: '+1 vida',
      t: 1.5,
    });
    tone(500, 1300, 0.4);
  }
  if (score > highScore) {
    highScore = score;
    saveHighScore('stellar-tug', highScore);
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
      t: randomBetween(0.25, 0.6),
      r: randomBetween(0.8, 2.2),
      c: i % 3 ? c : '#fff',
    });
  }
}

function fireAt(x, y, vx, vy) {
  if (enemyShots.length < 8 + cycle() * 3) {
    enemyShots.push({
      x,
      y,
      vx,
      vy,
    });
  }
}

function fireAtPlayer(x, y, v = 82) {
  const a = clamp(Math.atan2(playerX - x, playerY() - y), -0.6, 0.6) + randomBetween(-0.07, 0.07);
  fireAt(x, y, Math.sin(a) * v * difficulty(), Math.cos(a) * v * difficulty());
}

function damageEnemy(e) {
  if (e.k === 'satellite' && !e.open) {
    tone(1500, 1400, 0.04, 'square', 0.03);
    return;
  }
  e.hp--;
  if (e.hp > 0) {
    tone(400, 300, 0.07);
    e.f = 0.1;
    return;
  }
  e.gone = 1;
  addScore(e.p * (e.dive ? 2 : 1), e.dive ? e.x : null, e.y);
  spawnParticles(
    e.x,
    e.y,
    10,
    {
      orbiter: '#6d95ff',
      folder: '#c79bff',
      satellite: '#a9b4c4',
      rock: '#94867a',
    }[e.k],
  );
  noise(0.2, 1000);
  vibrate(12);
  if (e.pair) {
    const o = enemies.find((q) => q.pair === e.pair && q !== e && !q.gone);
    if (o && !o.dive) {
      o.dive = 1;
      o.wait = 0.45;
      tone(900, 500, 0.3, 'sawtooth', 0.03);
    }
  }
}

// A hit knocks off the last module; with none left it costs a life.
function hitPlayer() {
  if (invulnerableFor > 0 || respawnTimer > 0) {
    return;
  }
  shakeTimer = reducedMotion ? 0 : 0.3;
  vibrate(100);
  if (moduleCount > 0) {
    moduleCount--;
    invulnerableFor = 1.8;
    spawnParticles(playerX + [-14, 14, 0][moduleCount], playerY(), 16, '#4fe0c0');
    noise(0.4, 900);
    floatingTexts.push({
      x: playerX,
      y: playerY() - 24,
      n: 'Módulo perdido',
      t: 1.3,
    });
    return;
  }
  lives--;
  updateHud();
  noise(0.9, 500);
  spawnParticles(playerX, playerY(), 34, '#f7c325', 120);
  enemyShots = [];
  shots = [];
  respawnTimer = 1.5;
}

function shoot() {
  if (cooldown > 0 || shots.length >= 3 + moduleCount * 3) {
    return;
  }
  cooldown = 0.25;
  const y = playerY() - 14;
  shots.push({
    x: playerX,
    y,
    big: moduleCount > 2,
    hit: [],
  });
  if (moduleCount > 0) {
    shots.push({
      x: playerX - 14,
      y: y + 2,
      hit: [],
    });
  }
  if (moduleCount > 1) {
    shots.push({
      x: playerX + 14,
      y: y + 2,
      hit: [],
    });
  }
  tone(moduleCount > 2 ? 520 : 760, 200, 0.09, 'square', 0.03);
}

function launchHook() {
  if (docking && !docking.hook && !docking.got && docking.wait <= 0) {
    docking.hook = {
      x: playerX,
      y: playerY() - 12,
      v: -1,
    };
    tone(240, 700, 0.2, 'triangle', 0.08);
  }
}

function startDock() {
  docking = {
    t: 9,
    wait: 1.3,
    m: {
      x: -30,
      y: height * 0.3,
      a: randomBetween(0, 6),
    },
    hook: null,
    got: 0,
  };
  banner = ['Módulo a la vista', moduleCount < 3 ? MODULE_NAMES[moduleCount] : 'Carga extra'];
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
  const press = held.fire && !wasFiring,
    release = previousDrag && !drag;
  wasFiring = held.fire;
  previousDrag = drag;
  invulnerableFor -= dt;
  cooldown -= dt;
  introTimer -= dt;
  if (respawnTimer > 0) {
    respawnTimer -= dt;
    if (respawnTimer <= 0) {
      if (lives <= 0) {
        tone(300, 60, 1, 'sawtooth', 0.05);
        setMode('over');
        return;
      }
      playerX = width / 2;
      invulnerableFor = 2;
    }
  } else {
    playerX = clamp(playerX + (held.right - held.left) * 125 * dt, halfWidth() + 3, width - halfWidth() - 3);
    if (!docking && intermissionTimer <= 0 && (held.fire || drag)) {
      shoot();
    }
  }
  if (intermissionTimer > 0) {
    intermissionTimer -= dt;
    if (intermissionTimer <= 0) {
      if ([0, 1, 3].includes((level - 1) % 5)) {
        startDock();
      } else {
        nextLevel();
      }
    }
    return;
  }
  if (docking) {
    updateDocking(dt, press || release);
    return;
  }
  const h = difficulty();
  attackTimer -= dt;
  for (const e of enemies) {
    e.f = (e.f || 0) - dt;
    if (e.k === 'orbiter') {
      if (e.dive) {
        e.wait -= dt;
        if (e.wait <= 0) {
          e.x += clamp(playerX - e.x, -34, 34) * dt;
          e.y += 92 * h * dt;
          if (e.y > height + 16) {
            e.y = -16;
            e.x = randomBetween(20, width - 20);
          }
        }
      } else {
        const p = e.pair;
        if (!e.d) {
          p.a += 1.9 * h * dt;
          p.cy += 27 * h * dt;
          if (p.cy > height * 0.62) {
            p.cy = -36;
          }
        }
        const a = p.a + e.d * Math.PI;
        e.x = p.cx * width + Math.cos(a) * 19;
        e.y = p.cy + Math.sin(a) * 19;
      }
    } else if (e.k === 'folder') {
      // accordion: each row opens while its neighbour closes
      const m = Math.min(46, (width - 30) / 4),
        sp = 26 + (m - 26) * (0.5 + 0.5 * Math.sin(time * 1.2 + e.r * Math.PI)),
        tx = width / 2 + (e.i - 2) * sp,
        ty = (isLandscape ? 28 : 44) + e.r * (isLandscape ? 27 : 34),
        k = 1 - Math.pow(0.02, dt);
      e.sp = sp;
      e.x += (tx - e.x) * k;
      e.y += (ty - e.y) * k;
    } else if (e.k === 'satellite') {
      e.ph += dt * h;
      const c = e.ph % 3.2,
        was = e.open;
      e.open = c > 1.5;
      if (e.open && !was && introTimer <= 0) {
        e.shot = 0.5;
      }
      if (e.shot > 0) {
        e.shot -= dt;
        if (e.shot <= 0 && respawnTimer <= 0) {
          fireAtPlayer(e.x, e.y + 8);
        }
      }
      const r = (e.i / 3) | 0,
        tx =
          width / 2 +
          ((e.i % 3) - 1) * (isLandscape ? 78 : 62) +
          Math.sin(time * 0.7 + r * Math.PI) * (isLandscape ? 30 : 18),
        ty = (isLandscape ? 34 : 52) + r * (isLandscape ? 42 : 52),
        k = 1 - Math.pow(0.04, dt);
      e.x += (tx - e.x) * k;
      e.y += (ty - e.y) * k;
    } else {
      e.y += e.v * dt;
      e.a += e.s * dt;
      if (e.y > height + 20) {
        e.gone = 1;
      }
    }
    if (
      respawnTimer <= 0 &&
      invulnerableFor <= 0 &&
      !e.gone &&
      Math.abs(e.x - playerX) < halfWidth() + 7 &&
      Math.abs(e.y - playerY()) < 16
    ) {
      e.open = 1;
      e.hp = 1;
      damageEnemy(e);
      hitPlayer();
    }
  }
  if (rocks.w) {
    // warn at the top edge before each rock and keep free lanes
    rocks.t -= dt;
    const n = isLandscape ? 8 : 6;
    if (rocks.t <= 0 && rocks.left > 0) {
      rocks.t = 0.78 / h;
      rocks.left--;
      let l;
      do {
        l = (Math.random() * n) | 0;
      } while (Math.abs(l - rocks.lane) < 2);
      rocks.lane = l;
      rocks.w.push({
        x: ((l + 0.5) * width) / n,
        t: 0.7,
      });
    }
    rocks.w = rocks.w.filter((w) => {
      w.t -= dt;
      if (w.t > 0) {
        return true;
      }
      enemies.push({
        k: 'rock',
        x: w.x,
        y: -16,
        v: randomBetween(88, 112) * h,
        a: 0,
        s: randomBetween(-2, 2),
        hp: 2,
        p: 30,
      });
      return false;
    });
  }
  if (attackTimer <= 0 && respawnTimer <= 0) {
    attackTimer = randomBetween(1, 1.9) / h;
    const v = enemies.filter(
      (e) => !e.dive && e.y > 10 && e.y < height * 0.6 && (e.k === 'orbiter' || e.k === 'folder'),
    );
    if (v.length) {
      const e = pick(v);
      fireAtPlayer(e.x, e.y + 8);
    }
  }
  if (freighter) {
    updateFreighter(dt, h);
  }
  shots = shots.filter((s) => {
    for (let k = 0; k < 2; k++) {
      s.y -= 150 * dt;
      if (s.y < -8) {
        return false;
      }
      if (freighter && hitFreighter(s)) {
        return false;
      }
      const e = enemies.find(
        (e) =>
          !e.gone &&
          !s.hit.includes(e) &&
          Math.abs(e.x - s.x) < (e.k === 'satellite' ? 14 : 11) &&
          Math.abs(e.y - s.y) < 11,
      );
      if (e) {
        damageEnemy(e);
        if (!s.big) {
          return false;
        }
        s.hit.push(e);
      } // the drill pierces
    }
    return true;
  });
  enemies = enemies.filter((e) => !e.gone);
  enemyShots = enemyShots.filter((b) => {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (
      respawnTimer <= 0 &&
      invulnerableFor <= 0 &&
      Math.abs(b.x - playerX) < halfWidth() + 2 &&
      Math.abs(b.y - playerY()) < 10
    ) {
      b.hit = 1;
      return true;
    }
    return b.y < height + 6 && b.x > -8 && b.x < width + 8;
  });
  if (enemyShots.some((b) => b.hit)) {
    enemyShots = enemyShots.filter((b) => !b.hit);
    hitPlayer();
  }
  if (!enemies.length && !freighter && !(rocks.w && (rocks.left || rocks.w.length)) && respawnTimer <= 0) {
    intermissionTimer = 2;
    enemyShots = [];
    const n = (level % 5 ? 200 : 1500) + 50 * level;
    banner = [level % 5 ? 'Ruta despejada' : '¡Carguero detenido!', '+' + n + ' puntos'];
    addScore(n);
    [392, 494, 587].forEach((f, i) => tone(f, f, 0.18, 'square', 0.04, i * 0.1));
  }
}

function nextLevel() {
  level++;
  updateHud();
  startWave();
}

function updateDocking(dt, go) {
  const d = docking,
    m = d.m;
  shots = [];
  d.wait -= dt;
  if (d.got) {
    // reel in and dock the module
    const tx = playerX + (moduleCount < 3 ? [-14, 14, 0][moduleCount] : 0),
      ty = playerY() + (moduleCount === 2 ? -18 : 0),
      l = Math.hypot(tx - m.x, ty - m.y),
      v = 150 * dt;
    if (l <= v + 1) {
      addScore(500, playerX, playerY() - 26);
      if (moduleCount < 3) {
        moduleCount++;
        playerX = clamp(playerX, halfWidth() + 3, width - halfWidth() - 3);
        floatingTexts.push({
          x: playerX,
          y: playerY() - 38,
          n: '¡Acoplado!',
          t: 1.4,
        });
      } else {
        addScore(1000);
      }
      invulnerableFor = 1;
      spawnParticles(m.x, m.y, 14, '#4fe0c0');
      tone(180, 120, 0.12, 'square', 0.07);
      tone(660, 990, 0.3, 'triangle', 0.08, 0.12);
      vibrate(40);
      nextLevel();
      return;
    }
    m.x += ((tx - m.x) / l) * v;
    m.y += ((ty - m.y) / l) * v;
    return;
  }
  m.a += dt * (0.62 + cycle() * 0.08);
  const tx = width / 2 + Math.sin(m.a) * (width / 2 - 26);
  m.x += (tx - m.x) * Math.min(1, dt * 4);
  m.y = height * 0.3 + Math.sin(m.a * 2) * 8;
  if (d.wait <= 0) {
    d.t -= dt;
  }
  if (go) {
    launchHook();
  }
  if (d.hook) {
    const k = d.hook;
    k.y += k.v * (k.v < 0 ? 430 : 520) * dt;
    if (k.v < 0 && Math.hypot(k.x - m.x, k.y - m.y) < 20) {
      d.got = 1;
      d.hook = null;
      tone(900, 1300, 0.12, 'square', 0.05);
      vibrate(20);
      return;
    }
    if (k.y < m.y - 30) {
      k.v = 1;
    }
    if (k.v > 0 && k.y >= playerY() - 12) {
      d.hook = null;
    }
  }
  if (d.t <= 0 && !d.hook) {
    floatingTexts.push({
      x: width / 2,
      y: height * 0.5,
      n: 'Se ha escapado',
      t: 1.5,
    });
    tone(300, 150, 0.3);
    nextLevel();
  }
}

// The freighter: cab on the left, three containers behind.
const freighterPartX = (s, i) => s.x + (i < 0 ? -66 : -24 + i * 41);

function updateFreighter(dt, h) {
  const s = freighter;
  s.t += dt;
  s.f -= dt;
  s.box.forEach((b) => (b.f -= dt));
  const tx = width / 2 + Math.sin(s.t * 0.45) * (isLandscape ? width / 2 - 100 : 34);
  s.x += (tx - s.x) * Math.min(1, dt * 1.1);
  s.wt -= dt;
  if (s.wt <= 0 && respawnTimer <= 0) {
    const v = [0, 1, 2].filter((i) => s.box[i].hp > 0);
    s.n++;
    s.wt = (v.length ? 1.05 : 0.9) / h;
    if (v.length) {
      const i = v[s.n % v.length];
      fireAt(freighterPartX(s, i), s.y + 18, 0, 86 * h);
      if (s.n % 3 === 0) {
        fireAtPlayer(freighterPartX(s, -1), s.y + 14);
      }
    } else if (s.n % 3) {
      fireAtPlayer(freighterPartX(s, -1), s.y + 14, 98);
    } else {
      for (const a of [-0.5, 0, 0.5]) {
        fireAt(freighterPartX(s, -1), s.y + 14, Math.sin(a) * 82 * h, Math.cos(a) * 82 * h);
      }
    }
  }
}

function hitFreighter(s) {
  const f = freighter;
  if (Math.abs(s.y - f.y) > 15) {
    return false;
  }
  for (let i = 0; i < 3; i++) {
    const b = f.box[i],
      x = freighterPartX(f, i);
    if (b.hp > 0 && Math.abs(s.x - x) < 19) {
      b.hp -= s.big ? 2 : 1;
      b.f = 0.1;
      tone(420, 300, 0.06);
      if (b.hp <= 0) {
        addScore(400, x, f.y);
        spawnParticles(x, f.y, 20, '#ff9d3c', 90);
        noise(0.4);
      }
      return true;
    }
  }
  if (Math.abs(s.x - freighterPartX(f, -1)) < 17) {
    if (f.box.some((b) => b.hp > 0)) {
      tone(1500, 1400, 0.04, 'square', 0.03);
      return true;
    } // armoured while any cargo is left
    f.hp -= s.big ? 2 : 1;
    f.f = 0.1;
    tone(380, 240, 0.07);
    if (f.hp <= 0) {
      const x = freighterPartX(f, -1);
      addScore(2500 + cycle() * 1000, x, f.y);
      for (let i = 0; i < 4; i++) {
        spawnParticles(x + randomBetween(-20, 80), f.y + randomBetween(-12, 12), 16, '#ff9d3c', 120);
      }
      noise(1.2, 800);
      vibrate(200);
      shakeTimer = reducedMotion ? 0 : 0.5;
      enemyShots = [];
      freighter = null;
    }
    return true;
  }
  return false;
}

// Rendering
let backdrop;

function paintBackdrop() {
  // quiet backdrop: anything bright matters
  backdrop = document.createElement('canvas');
  backdrop.width = canvas.width;
  backdrop.height = canvas.height;
  const c = backdrop.getContext('2d');
  c.scale(pixelRatio, pixelRatio);
  c.fillStyle = '#1a0f20';
  c.fillRect(0, 0, width, height);
  for (let i = 0; i < 55; i++) {
    const x = (i * 61.3) % width,
      y = (i * i * 13.7 + i * 29) % height;
    c.fillStyle = i % 6 ? '#43304c' : '#7a5f80';
    c.fillRect(x, y, 1, 1);
  }
  const x = width * 0.8,
    y = height * 0.66,
    r = Math.min(width, height) * 0.2;
  dot(c, x, y, r, '#2c1a33');
  c.save();
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.clip();
  dot(c, x + r * 0.35, y + r * 0.3, r, '#23142a');
  for (const [a, b, z] of [
    [-0.4, -0.3, 0.2],
    [0.1, -0.6, 0.12],
    [-0.55, 0.3, 0.13],
  ]) {
    dot(c, x + a * r, y + b * r, z * r, '#23142a');
  }
  c.restore();
}

function drawFreight(s) {
  const y = s.y,
    X = freighterPartX(s, -1);
  shape(
    ctx,
    null,
    (c) => {
      c.moveTo(X, y);
      c.lineTo(freighterPartX(s, 2), y);
    },
    4,
    '#59506a',
  );
  for (let i = 0; i < 3; i++) {
    const b = s.box[i],
      x = freighterPartX(s, i);
    if (b.hp <= 0) {
      dot(ctx, x, y, 3, '#59506a');
      continue;
    }
    const hot = b.f > 0;
    shape(ctx, hot ? '#fff' : '#d9702b', box(x - 18, y - 14, 36, 28, 3));
    if (!hot) {
      shape(ctx, '#a84e18', box(x - 18, y + 2, 36, 12, 3));
      for (let j = -2; j <= 2; j++) {
        shape(ctx, '#f0924e', (c) => c.rect(x + j * 7 - 1, y - 11, 2, 22));
      }
    }
    shape(ctx, INK, (c) => c.rect(x - 4, y + 12, 8, 5));
    dot(ctx, x, y + 16, 2, '#ff4d7d');
  }
  const open = !s.box.some((b) => b.hp > 0);
  shape(
    ctx,
    s.f > 0 ? '#fff' : '#a9b4c4',
    poly(X - 17, y + 3, X - 9, y - 14, X + 16, y - 14, X + 16, y + 14, X - 10, y + 14),
  );
  shape(ctx, '#7d899a', poly(X - 17, y + 3, X + 16, y + 3, X + 16, y + 14, X - 10, y + 14));
  shape(ctx, INK, poly(X - 12, y, X - 6, y - 10, X + 3, y - 10, X + 3, y));
  dot(ctx, X + 9, y + 4, 6, INK);
  if (open) {
    dot(ctx, X + 9, y + 4, 4.5, '#ff4d7d');
  } else {
    shape(ctx, '#e4eaf2', box(X + 4.5, y + 2.5, 9, 3, 1));
  }
  if (open) {
    ctx.fillStyle = '#43304c';
    ctx.fillRect(X - 16, y + 20, 32, 3);
    ctx.fillStyle = '#ff4d7d';
    ctx.fillRect(X - 16, y + 20, (32 * s.hp) / s.max, 3);
  }
}

const DISPLAY_FONT = "Bungee,'Arial Black',sans-serif";

function drawBanner(s, y, z, c) {
  ctx.font = `400 ${z}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#1a0f20';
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
  const f = ((time * 5) % 2) | 0,
    y = playerY();
  if (mode !== 'title') {
    for (const e of enemies) {
      if (e.pair && !e.d && !e.dive) {
        const o = enemies.find((q) => q.pair === e.pair && q.d && !q.dive);
        if (o) {
          shape(
            ctx,
            null,
            (c) => {
              c.moveTo(e.x, e.y);
              c.lineTo(o.x, o.y);
            },
            1.5,
            '#6d95ff88',
          );
        }
      }
    }
    for (const e of enemies) {
      drawSprite(e.k, e.k === 'satellite' ? +e.open : e.k === 'folder' ? +(e.sp > 34) : f, e.x, e.y, e.a || 0);
    }
    if (rocks.w) {
      for (const w of rocks.w) {
        if (reducedMotion || ((time * 8) | 0) % 2) {
          shape(ctx, '#ff4d7d', poly(w.x - 6, 6, w.x + 6, 6, w.x, 15));
        }
      }
    }
    if (freighter) {
      drawFreight(freighter);
    }
    if (docking) {
      const m = docking.m,
        k = docking.hook || (docking.got ? m : null);
      if (k) {
        shape(
          ctx,
          null,
          (c) => {
            c.moveTo(docking.got ? playerX : k.x, y - 12);
            c.lineTo(k.x, k.y);
          },
          1.5,
          '#f7c325',
        );
        if (!docking.got) {
          shape(
            ctx,
            null,
            (c) => {
              c.arc(k.x, k.y, 4, 0, Math.PI);
            },
            2,
            '#f7c325',
          );
        }
      } else if (!docking.got) {
        ctx.setLineDash([2, 5]);
        shape(
          ctx,
          null,
          (c) => {
            c.moveTo(playerX, y - 18);
            c.lineTo(playerX, m.y);
          },
          1,
          '#f7c32588',
        );
        ctx.setLineDash([]);
      }
      drawSprite('crate', f, m.x, m.y, docking.got ? 0 : Math.sin(time * 1.5) * 0.2);
      if (docking.wait <= 0 && !docking.got) {
        drawBanner('Alinea y lanza el gancho', height * 0.56, 10, '#fff');
        drawBanner('Suelta el dedo o pulsa Fuego', height * 0.56 + 14, 8.5, '#4fe0c0');
        ctx.fillStyle = '#43304c';
        ctx.fillRect(width / 2 - 40, height * 0.56 + 21, 80, 3);
        ctx.fillStyle = '#4fe0c0';
        ctx.fillRect(width / 2 - 40, height * 0.56 + 21, (80 * Math.max(0, docking.t)) / 9, 3);
      }
    }
    for (const s of shots) {
      drawSprite(s.big ? 'drillBolt' : 'bolt', 0, s.x, s.y);
    }
    for (const b of enemyShots) {
      drawSprite('orb', 0, b.x, b.y);
    }
  }
  if (
    respawnTimer <= 0 &&
    mode !== 'over' &&
    !(mode === 'play' && invulnerableFor > 0 && !docking && ((time * 9) | 0) % 2)
  ) {
    if (moduleCount > 0) {
      shape(ctx, '#59506a', (c) => c.rect(playerX - 14, y + 1, moduleCount > 1 ? 28 : 14, 3));
      drawSprite('sidePod', 0, playerX - 14, y);
    }
    if (moduleCount > 1) {
      drawSprite('sidePod', 0, playerX + 14, y);
    }
    drawSprite('tug', (time * 12) & 1, playerX, y);
    if (moduleCount > 2) {
      drawSprite('drillPod', 0, playerX, y - 15);
    }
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
  ctx.strokeStyle = '#1a0f20';
  ctx.fillStyle = '#fff';
  for (const p of floatingTexts) {
    const x = clamp(p.x, 48, width - 48);
    ctx.strokeText(p.n, x, p.y);
    ctx.fillText(p.n, x, p.y);
  }
  if (mode === 'play' && (introTimer > 0 || intermissionTimer > 0 || (docking && docking.wait > 0))) {
    drawBanner(banner[0], height * 0.6, 17, '#fff');
    drawBanner(banner[1], height * 0.6 + 15, 10, '#f7c325');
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
  playerX = clamp(playerX * fx, halfWidth() + 3, w - halfWidth() - 3);
  enemies.forEach((e) => {
    e.x *= fx;
    e.y *= fy;
  });
  if (docking) {
    docking.hook = null;
  }
  width = w;
  height = h;
  pixelRatio = k;
  isLandscape = w2;
  if (freighter) {
    freighter.y = isLandscape ? 40 : 58;
  }
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  canvas.style.width = width * s + 'px';
  canvas.style.height = height * s + 'px';
  renderSprites();
  paintBackdrop();
  if (turned) {
    enemyShots = [];
    shots = [];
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
