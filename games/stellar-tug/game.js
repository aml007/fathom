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
import { ART, shape, dot, poly } from './sprites.js';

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
  ['spinner', 'Trompo<br>80 pts'],
  ['remora', 'Rémora<br>90 pts'],
]) {
  const e = document.createElement('figure');
  e.innerHTML = t;
  e.prepend(renderSprite(n, 5, 1));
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
  nextLife = 5000,
  time = 0;

highScore = loadHighScore('stellar-tug');

let moduleCount = 0,
  enemies = [],
  shots = [],
  cables = [],
  enemyShots = [],
  rocks = [],
  particles = [],
  floatingTexts = [],
  docking = null,
  playerX = width / 2,
  invulnerableFor = 0,
  respawnTimer = 0,
  intermissionTimer = 0,
  introTimer = 0,
  attackTimer = 2,
  shakeTimer = 0,
  wasFiring = 0,
  wasDragging = false,
  banner = ['', ''];

const held = {
    left: 0,
    right: 0,
    fire: 0,
    charge: 0,
  },
  playerY = () => height - 38,
  difficulty = () => 1 + Math.min(level - 1, 14) * 0.045,
  cycle = () => ((level - 1) / 3) | 0;

// Every third route ends in a boss, and the three bosses take turns.
const WAVES = [
    ['orbiter', 'Parejas'],
    ['folder', 'Pliegues'],
    ['boss'],
    ['rock', 'Lluvia de chatarra'],
    ['satellite', 'Satélites'],
    ['boss'],
    ['spinner', 'Trompos'],
    ['remora', 'Rémoras'],
    ['boss'],
  ],
  wave = () => WAVES[(level - 1) % WAVES.length][0],
  MODULE_NAMES = ['Ala izquierda', 'Ala derecha', 'Taladro'];

const fight = createBossFight({
  ctx,
  view: () => ({ width, height, isLandscape }),
  player: () => ({ x: playerX, y: playerY() }),
  pace: () => difficulty(),
  isAlive: () => mode === 'play' && respawnTimer <= 0 && introTimer <= 0,
  shoot: (x, y, angle, speed) => fireAt(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed),
  hurt: () => hitPlayer(),
  score: (points, x, y) => addScore(points, x, y),
  burst: (x, y, colour, count) => spawnParticles(x, y, count, colour),
  shake: (seconds) => (shakeTimer = reducedMotion ? 0 : seconds),
  push: (dx) => (playerX = clamp(playerX + dx, halfWidth() + 3, width - halfWidth() - 3)),
  tone: (...args) => tone(...args),
  noise: (...args) => noise(...args),
  onDefeat: () => {
    enemies = [];
    enemyShots = [];
    vibrate(200);
  },
});

const halfWidth = () => (moduleCount ? 19 : 9);

// side pods make you wider
function startWave() {
  enemies = [];
  shots = [];
  cables = [];
  enemyShots = [];
  rocks = [];
  fight.clear();
  docking = null;
  introTimer = 1.7;
  attackTimer = 2.6;
  const s = wave(),
    c = Math.floor((level - 1) / 9);
  if (s === 'boss') {
    const definition = BOSSES[(level / 3 - 1) % BOSSES.length];
    fight.start(definition, c);
    banner = [definition.name, definition.hint];
    return;
  }
  banner = ['Ruta ' + level, WAVES[(level - 1) % WAVES.length][1]];
  if (s === 'orbiter') {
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
  if (s === 'folder') {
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
  if (s === 'rock') {
    rocks = {
      left: 20 + c * 6,
      t: 1.8,
      lane: -1,
      w: [],
    };
  }
  if (s === 'satellite') {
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
  if (s === 'spinner') {
    for (let i = 0; i < 9 + c * 2; i++) {
      const side = i % 2 ? 1 : -1;
      const start = { x: width / 2 - side * width * 0.4, y: -20 - i * 40, vx: side * 74 };
      enemies.push({ k: 'spinner', ...start, a: 0, hp: 1, p: 80 });
    }
  }
  if (s === 'remora') {
    for (let i = 0; i < 8 + c * 2; i++) {
      enemies.push({
        k: 'remora',
        i,
        x: width * (0.14 + 0.24 * (i % 4)),
        y: -20 - i * 16,
        hp: 1,
        p: 90,
        wait: 2.6 + i * 1.1,
      });
    }
  }
}

function startGame(from = 1) {
  score = 0;
  level = from;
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
  touch.reset();
  gunner.reset();
  wasDragging = false;
  session.setMode(m, level);
  wasFiring = 0;
  const T = {
    pause: ['Pausa', 'Motores al ralentí.', 'Seguir'],
    over: [
      'Remolcador perdido',
      score && score >= highScore
        ? `Nuevo récord: ${score} puntos.`
        : `${score} puntos. Llegaste a la ruta ${level}. El récord es ${highScore}.`,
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

function damageEnemy(e, power = 1) {
  if (e.k === 'satellite' && !e.open && power === 1) {
    tone(1500, 1400, 0.04, 'square', 0.03);
    return;
  }
  e.hp -= power;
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
      spinner: '#ffb74a',
      remora: '#ff8fb0',
      rock: '#94867a',
    }[e.k],
  );
  noise(0.2, 1000);
  vibrate(12);
  if (e.k === 'spinner') {
    // It lets go of everything it was holding, sideways and down.
    for (const angle of [0.35, 1.2, 1.94, 2.79]) {
      fireAt(e.x, e.y, Math.cos(angle) * 62, Math.sin(angle) * 62);
    }
  }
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
  cables = [];
  fight.clearHazards();
  respawnTimer = 1.5;
}

function shoot() {
  if (shots.length >= 6 + moduleCount * 5) {
    return;
  }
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

/** The strong shot: two weights fly apart and the taut cable between them sweeps the lane. */
function throwCable(charge) {
  cables.push({ x: playerX, y: playerY() - 18, half: 4, charge, struck: new Set(), hasStruckBoss: false });
  tone(120, 480, 0.35, 'sawtooth', 0.05);
  noise(0.2, 1200);
}

function updateCables(dt) {
  for (const cable of cables) {
    cable.y -= 210 * dt;
    cable.half += (14 + cable.charge * 40 - cable.half) * Math.min(1, dt * 6);
    const power = 1 + Math.ceil(cable.charge * 3);
    for (const e of enemies) {
      const isCaught = Math.abs(e.x - cable.x) < cable.half + 10 && Math.abs(e.y - cable.y) < 12;
      if (!e.gone && !cable.struck.has(e) && isCaught) {
        cable.struck.add(e);
        damageEnemy(e, power);
      }
    }
    for (let x = -cable.half; x <= cable.half && !cable.hasStruckBoss; x += 6) {
      cable.hasStruckBoss = fight.blast(cable.x + x, cable.y, 3, power);
    }
  }
  cables = cables.filter(({ y }) => y > -12);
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
    release = wasDragging && !touch.isActive;
  wasFiring = held.fire;
  wasDragging = touch.isActive;
  invulnerableFor -= dt;
  introTimer -= dt;
  const due = gunner.pull(dt);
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
    playerX = clamp(playerX + steerX(held) * 125 * dt, halfWidth() + 3, width - halfWidth() - 3);
    if (!docking && intermissionTimer <= 0) {
      for (let i = 0; i < due.shots; i++) {
        shoot();
      }
      if (due.released) {
        throwCable(due.released);
      }
    }
  }
  if (intermissionTimer > 0) {
    intermissionTimer -= dt;
    if (intermissionTimer <= 0) {
      if (!['boss', 'rock'].includes(wave())) {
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
    } else if (e.k === 'spinner') {
      // Bounces from wall to wall while it comes down.
      e.a += dt * 7;
      e.x += e.vx * h * dt;
      e.y += 25 * h * dt;
      if (e.x < 14 || e.x > width - 14) {
        e.x = clamp(e.x, 14, width - 14);
        e.vx *= -1;
      }
      if (e.y > height + 16) {
        e.y = -16;
      }
    } else if (e.k === 'remora') {
      // Hangs from the top and then swims after the tug.
      e.wait -= dt;
      if (e.wait > 0) {
        e.x += Math.cos(time * 1.4 + e.i) * 12 * dt;
        e.y += ((isLandscape ? 30 : 46) + (e.i % 2) * 26 - e.y) * Math.min(1, dt * 1.6);
      } else {
        e.dive = 1;
        e.x += clamp(playerX - e.x, -58, 58) * h * dt + Math.sin(time * 5 + e.i) * 26 * dt;
        e.y += 70 * h * dt;
        if (e.y > height + 16) {
          Object.assign(e, { y: -18, dive: 0, wait: randomBetween(1.4, 2.6) });
        }
      }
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
      (e) => !e.dive && e.y > 10 && e.y < height * 0.6 && ['orbiter', 'folder', 'remora'].includes(e.k),
    );
    if (v.length) {
      const e = pick(v);
      fireAtPlayer(e.x, e.y + 8);
    }
  }
  fight.update(dt);
  session.setTense(Boolean(fight.boss));
  shots = shots.filter((s) => {
    for (let k = 0; k < 2; k++) {
      s.y -= 150 * dt;
      if (s.y < -8) {
        return false;
      }
      if (fight.hit(s, s.big ? 2 : 1)) {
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
  updateCables(dt);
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
  if (!enemies.length && !fight.boss && !(rocks.w && (rocks.left || rocks.w.length)) && respawnTimer <= 0) {
    intermissionTimer = 2;
    enemyShots = [];
    const n = (wave() === 'boss' ? 1500 : 200) + 50 * level;
    banner = [wave() === 'boss' ? '¡Jefe detenido!' : 'Ruta despejada', '+' + n + ' puntos'];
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
  cables = [];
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

// Rendering
function drawCable(x, y, half, weight) {
  const hum = reducedMotion ? 0 : Math.sin(time * 50) * 1.2;
  const span = (c) => {
    c.moveTo(x - half, y);
    c.quadraticCurveTo(x, y + 5 + hum, x + half, y);
  };
  shape(ctx, null, span, 6, '#4fe0c055');
  shape(ctx, null, span, 2, '#dffff6');
  for (const side of [-1, 1]) {
    dot(ctx, x + side * half, y, weight, '#f7c325', 1.4, '#1a0f20');
    dot(ctx, x + side * half - weight * 0.25, y - weight * 0.25, weight * 0.3, '#fff');
  }
}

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
    fight.draw();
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
    cables.forEach(({ x, y: cableY, half }) => drawCable(x, cableY, half, 5));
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
    if (gunner.charge > 0) {
      const beat = reducedMotion ? 0 : time;
      const lift = y - (moduleCount > 2 ? 34 : 24);
      drawForming(ctx, playerX, lift, gunner.charge, beat, '#4fe0c0');
      drawCable(playerX, lift, 3 + gunner.charge * 11, 2 + gunner.charge * 2.5);
    }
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
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  canvas.style.width = width * s + 'px';
  canvas.style.height = height * s + 'px';
  renderSprites();
  paintBackdrop();
  if (turned) {
    enemyShots = [];
    shots = [];
    cables = [];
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
      playerX = clamp(playerX + dx, halfWidth() + 3, width - halfWidth() - 3);
    }
  },
  onSecond: () => true,
});

const gunner = createGunner({ held, audio, getTouch: () => touch, heldPace: 0.34, canCharge: () => !docking });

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
