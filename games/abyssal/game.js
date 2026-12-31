import { TAU, clamp, randomBetween } from '../../shared/math.js';
import { createAudio, vibrate } from '../../shared/audio.js';
import { bindControls, releaseAll } from '../../shared/controls.js';
import { bindTouch, steerX } from '../../shared/touch.js';
import { createGunner, drawForming } from '../../shared/gunner.js';
import { createSession } from '../../shared/session.js';
import { loadHighScore, saveHighScore } from '../../shared/high-score.js';
import { createRoute, pointAlong } from '../../shared/routes.js';
import { createBossFight } from '../../shared/boss-fight.js';
import { BOSSES } from './bosses.js';
import { SONG } from './song.js';
import { ART, dot, poly, shape } from './sprites.js';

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
  c.width = c.height = Math.ceil(32 * k);
  const q = c.getContext('2d');
  q.scale(k, k);
  q.translate(16, 16);
  ART[n](q, f, x);
  return c;
};

let spriteCache = {};

function renderSprites() {
  spriteCache = {};
  for (const n in ART) {
    spriteCache[n] = [renderSprite(n, pixelRatio, 0), renderSprite(n, pixelRatio, 1)];
  }
  spriteCache.wounded = [renderSprite('squid', pixelRatio, 0, 1), renderSprite('squid', pixelRatio, 1, 1)];
}

function drawSprite(n, f, x, y, a = 0, z = 1) {
  ctx.save();
  ctx.translate(x, y);
  if (a) {
    ctx.rotate(a);
  }
  const s = 32 * z;
  ctx.drawImage(spriteCache[n][f], -s / 2, -s / 2, s, s);
  ctx.restore();
}

const ENEMY_TYPES = {
  jellyfish: {
    p: 40,
    c: '#ff7d9d',
  },
  ray: {
    p: 60,
    c: '#4cc7b8',
  },
  anglerfish: {
    p: 90,
    c: '#9b7fd6',
  },
  puffer: {
    p: 80,
    c: '#ffd76a',
    hp: 2,
  },
  eel: {
    p: 120,
    c: '#7fe8c8',
    hp: 2,
  },
  squid: {
    p: 150,
    c: '#ff8a3c',
    hp: 2,
  },
};

for (const n in ENEMY_TYPES) {
  const e = document.createElement('figure');
  e.append(
    renderSprite(n, 5),
    {
      jellyfish: 'Medusa',
      ray: 'Manta',
      anglerfish: 'Rape',
      puffer: 'Globo',
      eel: 'Anguila',
      squid: 'Calamar',
    }[n],
    document.createElement('br'),
    ENEMY_TYPES[n].p + ' pts',
  );
  byId('bestiary').append(e);
}

const audio = createAudio();

const { tone: tone, noise: noise } = audio;

const ENTRY_ROUTES = {
  whirl: [
    [0.32, -0.08],
    [0.3, 0.2],
    [0.14, 0.46],
    [0.28, 0.64],
    [0.5, 0.55],
    [0.46, 0.36],
    [0.26, 0.36],
    [0.2, 0.52],
  ],
  tide: [
    [-0.1, 0.7],
    [0.2, 0.66],
    [0.5, 0.5],
    [0.78, 0.56],
    [0.82, 0.4],
    [0.6, 0.34],
    [0.42, 0.46],
  ],
  cascade: [
    [0.6, -0.08],
    [0.78, 0.14],
    [0.24, 0.3],
    [0.74, 0.46],
    [0.34, 0.6],
    [0.2, 0.44],
  ],
  anchor: [
    [0.5, -0.08],
    [0.5, 0.3],
    [0.5, 0.58],
    [0.24, 0.62],
    [0.1, 0.42],
    [0.24, 0.28],
  ],
};

const BONUS_ROUTES = {
  a: [
    [-0.1, 0.15],
    [0.3, 0.2],
    [0.7, 0.45],
    [0.8, 0.65],
    [0.5, 0.7],
    [0.25, 0.5],
    [0.5, 0.25],
    [1.1, 0.2],
  ],
  b: [
    [0.3, -0.1],
    [0.2, 0.3],
    [0.5, 0.6],
    [0.8, 0.3],
    [0.5, 0.15],
    [0.2, 0.4],
    [0.3, 0.7],
    [-0.1, 0.6],
  ],
  c: [
    [-0.1, 0.6],
    [0.2, 0.3],
    [0.4, 0.6],
    [0.6, 0.3],
    [0.8, 0.6],
    [1.1, 0.3],
  ],
};

const routeToWorld = (p, m) => createRoute(p.map(([x, y]) => [(m ? 1 - x : x) * width, y * height]));

// State
let mode = 'title',
  score = 0,
  level = 1,
  lives = 3,
  highScore = 0,
  nextLife = 5000,
  time = 0;

highScore = loadHighScore('abyssal');

const HUNTER_POWER = 4;

let enemies = [],
  spawnQueue = [],
  shots = [],
  hunters = [],
  inkShots = [],
  pearls = [],
  particles = [],
  floatingTexts = [],
  playerX = width / 2,
  invulnerableFor = 0,
  respawnTimer = 0,
  intermissionTimer = 0,
  introTimer = 0,
  diveTimer = 2,
  eelTimer = 6,
  pearlCount = 0,
  doubleTimer = false,
  isBonusWave = false,
  bonusHits = 0,
  waveTotal = 0,
  shakeTimer = 0,
  banner = ['', ''];

const held = {
  left: 0,
  right: 0,
  fire: 0,
  charge: 0,
};

const playerY = () => height - 22;
const ROW_SIZES = [5, 6, 8, 9];

// Who swims in each row, from the top. Four waves: two shoals, a boss and a passing shoal.
const SHOALS = [
  ['squid', 'anglerfish', 'ray', 'jellyfish'],
  ['squid', 'puffer', 'ray', 'jellyfish'],
  ['anglerfish', 'squid', 'puffer', 'ray'],
  ['squid', 'anglerfish', 'puffer', 'puffer'],
];
const formation = () => {
  const index = Math.floor((level - 1) / 4) * 2 + ((level - 1) % 4);
  return SHOALS[index % SHOALS.length].map((kind, row) => [kind, ROW_SIZES[row]]);
};
const isBossWave = () => level % 4 === 3;
const difficulty = () => 1 + Math.min(level - 1, 12) * 0.04;

const fight = createBossFight({
  ctx,
  view: () => ({ width, height, isLandscape }),
  player: () => ({ x: playerX, y: playerY() }),
  pace: () => difficulty(),
  isAlive: () => mode === 'play' && respawnTimer <= 0 && introTimer <= 0,
  shoot: (x, y, angle, speed) =>
    inkShots.length < 34 && inkShots.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed }),
  hurt: () => hitPlayer(),
  score: (points, x, y) => addScore(points, x, y),
  burst: (x, y, colour, count) => spawnParticles(x, y, colour, count),
  shake: (seconds) => (shakeTimer = reducedMotion ? 0 : seconds),
  tone: (...args) => tone(...args),
  noise: (...args) => noise(...args),
  onDefeat: () => {
    enemies = [];
    inkShots = [];
    vibrate(200);
  },
});

function homePosition(e) {
  const s = isLandscape ? 24 : 21.5,
    k = 1 + 0.05 * Math.sin(time * 1.3),
    m = e.c - (ROW_SIZES[e.r] - 1) / 2;
  return [
    width / 2 + m * s * k + Math.sin(time * 0.8) * (isLandscape ? 26 : 10),
    (isLandscape ? 24 : 36) + e.r * (isLandscape ? 18 : 21) + Math.abs(m) * -1.1 + 4 * k,
  ];
}

function startWave() {
  enemies = [];
  spawnQueue = [];
  shots = [];
  hunters = [];
  inkShots = [];
  pearls = [];
  introTimer = 1.7;
  diveTimer = 2.5;
  bonusHits = 0;
  eelTimer = 6;
  fight.clear();
  isBonusWave = level % 4 === 0;
  if (isBossWave()) {
    const index = Math.floor(level / 4);
    const definition = BOSSES[index % BOSSES.length];
    fight.start(definition, Math.floor(index / BOSSES.length));
    banner = [definition.name, definition.hint];
  } else if (isBonusWave) {
    banner = ['Banco de paso', 'No atacan. ¡Derríbalos a todos!'];
    const ks = Object.keys(ENEMY_TYPES);
    let t = 1.7;
    ['a', 'b', 'c', 'a', 'b'].forEach((p, i) => {
      for (let j = 0; j < 7; j++) {
        spawnQueue.push({
          t: t + j * 0.15,
          k: ks[(i + level) % ks.length],
          p: BONUS_ROUTES[p],
          m: i % 2,
          pass: 1,
        });
      }
      t += 2.7;
    });
  } else {
    banner = ['Banco ' + level, level === 1 ? 'Toca rápido para disparar más' : ''];
    const slots = formation()
        .flatMap(([k, n], r) =>
          Array.from(
            {
              length: n,
            },
            (_, c) => ({
              k,
              r,
              c,
            }),
          ),
        )
        .reverse(),
      names = Object.keys(ENTRY_ROUTES);
    let t = 1.5;
    const per = 7;
    for (let i = 0; i < 4; i++) {
      // four flocks of seven
      const p = ENTRY_ROUTES[names[(i + level - 1) % 4]];
      slots.splice(0, per).forEach((s, j) =>
        spawnQueue.push({
          t: t + (j >> 1) * 0.26 + (j % 2) * 0.04,
          ...s,
          p,
          m: (j % 2) ^ (i & 1),
        }),
      );
      t += 2.1;
    }
  }
  waveTotal = spawnQueue.length;
}

function startGame(from = 1) {
  score = 0;
  level = from;
  lives = 3;
  nextLife = 5000;
  pearlCount = 0;
  doubleTimer = false;
  playerX = width / 2;
  invulnerableFor = 1;
  respawnTimer = intermissionTimer = 0;
  startWave();
  setMode('play');
  [262, 330, 392, 523].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.08, i * 0.11));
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
    pause: ['Pausa', 'El batiscafo aguanta la presión.', 'Seguir'],
    over: [
      'Fin de la inmersión',
      score && score >= highScore
        ? `Nuevo récord: ${score} puntos.`
        : `${score} puntos. Llegaste al banco ${level}. El récord es ${highScore}.`,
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
    nextLife += 10000;
    floatingTexts.push({
      x: playerX,
      y: playerY() - 14,
      n: '+1 vida',
      t: 1.5,
    });
    tone(500, 1300, 0.4, 'triangle');
  }
  if (score > highScore) {
    highScore = score;
    saveHighScore('abyssal', highScore);
  }
  updateHud();
}

function spawnParticles(x, y, c, n) {
  for (let i = 0; i < n; i++) {
    const a = randomBetween(0, TAU),
      v = randomBetween(10, 75);
    particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      t: randomBetween(0.25, 0.7),
      r: randomBetween(0.8, 2.6),
      c: i % 3 ? c : '#e8fff8',
    });
  }
}

function startDive(e) {
  const s = e.x < width / 2 ? -1 : 1,
    to = clamp(playerX + randomBetween(-24, 24), 12, width - 12);
  e.s = 'dive';
  e.d = 0;
  e.fire = randomBetween(0.35, 0.5);
  e.rt = createRoute([
    [e.x, e.y],
    [clamp(e.x + s * 14, 8, width - 8), e.y - 13],
    [clamp(e.x + s * 30, 8, width - 8), e.y + 8],
    [clamp((e.x + to) / 2 - s * 46, 14, width - 14), height * 0.58],
    [to, height * 0.8],
    [clamp(to + s * 34, 0, width), height + 24],
  ]);
}

function fireInk(e) {
  if (inkShots.length >= 3 + Math.min(level, 6)) {
    return;
  }
  const v = 88 + Math.min(level, 10) * 6,
    a = clamp(Math.atan2(playerX - e.x, playerY() - e.y), -0.5, 0.5) + randomBetween(-0.06, 0.06);
  inkShots.push({
    x: e.x,
    y: e.y + 7,
    vx: Math.sin(a) * v,
    vy: Math.cos(a) * v,
  });
}

function damageEnemy(e, power = 1) {
  e.hp -= power;
  if (e.hp > 0) {
    e.swollen = true;
    e.flash = 0.1;
    tone(300, 200, 0.1, 'triangle');
    return false;
  }
  const k = ENEMY_TYPES[e.k],
    d = e.s === 'dive',
    n = k.p * (d ? 2 : 1);
  addScore(n, d || e.k === 'squid' ? e.x : null, e.y);
  spawnParticles(e.x, e.y, k.c, 14);
  if (e.k === 'puffer' && !isBonusWave) {
    // A swollen puffer throws its spines when it bursts.
    for (let i = 0; i < 5; i++) {
      const angle = 0.5 + i * 0.535;
      inkShots.push({ x: e.x, y: e.y, vx: Math.cos(angle) * 66, vy: Math.sin(angle) * 66 });
    }
  }
  noise(0.22, 900);
  tone(420, 90, 0.18, 'triangle', 0.06);
  vibrate(12);
  if (isBonusWave) {
    bonusHits++;
  } else if (d && !doubleTimer && pearls.length < 4) {
    pearls.push({
      x: e.x,
      y: e.y,
    });
  }
  return true;
}

function hitPlayer() {
  if (invulnerableFor > 0 || respawnTimer > 0) {
    return;
  }
  lives--;
  updateHud();
  noise(0.9, 420);
  vibrate(120);
  shakeTimer = reducedMotion ? 0 : 0.4;
  spawnParticles(playerX, playerY(), '#f07a35', 40);
  inkShots = [];
  shots = [];
  hunters = [];
  fight.clearHazards();
  doubleTimer = false;
  pearlCount = 0;
  respawnTimer = 1.5;
}

function shoot() {
  if (shots.length >= (doubleTimer ? 10 : 6)) {
    return;
  }
  (doubleTimer ? [-5, 5] : [0]).forEach((o) =>
    shots.push({
      x: playerX + o,
      y: playerY() - 12,
    }),
  );
  tone(700, 240, 0.12, 'triangle', 0.06);
}

/** From the second wave on, eels cross the water under the shoal and spark downwards. */
/** The strong shot: a torpedo that looks for its prey, and for another one after that. */
function releaseHunter(charge) {
  const bites = Math.ceil(charge * 3);
  hunters.push({
    x: playerX,
    y: playerY() - 14,
    angle: -Math.PI / 2,
    charge,
    bites,
    life: 3.2,
    wake: [],
    bitten: new Set(),
  });
  tone(160, 520, 0.4, 'triangle', 0.09);
  noise(0.2, 600);
}

/** Where the hunter wants to go: the closest prey, or the open weak point of a boss. */
function findPrey({ x, y, bitten }) {
  const { boss } = fight;
  if (boss) {
    const [weak] = boss.definition.weak(boss);
    return weak ? { x: weak[0], y: weak[1] } : boss;
  }
  const distanceTo = (e) => Math.hypot(e.x - x, e.y - y);
  const [prey] = enemies.filter((e) => !e.gone && !bitten.has(e)).sort((a, b) => distanceTo(a) - distanceTo(b));
  return prey;
}

function updateHunters(dt) {
  hunters = hunters.filter((hunter) => {
    const prey = findPrey(hunter);
    if (prey) {
      const wanted = Math.atan2(prey.y - hunter.y, prey.x - hunter.x);
      const turn = Math.atan2(Math.sin(wanted - hunter.angle), Math.cos(wanted - hunter.angle));
      hunter.angle += clamp(turn, -7 * dt, 7 * dt);
    }
    hunter.life -= dt;
    hunter.wake.unshift([hunter.x, hunter.y]);
    hunter.wake.length = Math.min(hunter.wake.length, 12);
    for (let k = 0; k < 2; k++) {
      hunter.x += Math.cos(hunter.angle) * 100 * dt;
      hunter.y += Math.sin(hunter.angle) * 100 * dt;
      const e = enemies.find(
        (candidate) =>
          !candidate.gone &&
          !hunter.bitten.has(candidate) &&
          Math.hypot(candidate.x - hunter.x, candidate.y - hunter.y) < 13,
      );
      if (e) {
        hunter.bitten.add(e);
        hunter.bites--;
        if (damageEnemy(e, 2)) {
          e.gone = 1;
        }
      }
      const isPiercing = hunter.charge === 1;
      if (
        hunter.bites <= 0 ||
        fight.hit({ x: hunter.x, y: hunter.y, isPiercing }, Math.ceil(hunter.charge * HUNTER_POWER))
      ) {
        spawnParticles(hunter.x, hunter.y, '#ffe08a', 12);
        return false;
      }
    }
    return hunter.life > 0 && hunter.y > -30;
  });
}

function updateEels(dt) {
  if (level < 2 || isBonusWave || isBossWave() || spawnQueue.length || respawnTimer > 0) {
    return;
  }
  eelTimer -= dt;
  if (eelTimer > 0 || enemies.length < 4) {
    return;
  }
  eelTimer = randomBetween(8, 12);
  const y = randomBetween(0.46, 0.58);
  const route = Array.from({ length: 8 }, (_, i) => [-0.12 + i * 0.178, y + (i % 2 ? 0.05 : -0.05)]);
  const rt = routeToWorld(route, Math.random() < 0.5);
  const [{ x, y: top }] = rt.samples;
  enemies.push({ k: 'eel', c: 0, pass: 1, hp: 2, s: 'in', d: 0, rt, x, y: top, a: 0, fire: 0.3 });
  tone(240, 900, 0.4, 'sawtooth', 0.03);
}

function update(dt) {
  time += dt;
  shakeTimer = Math.max(0, shakeTimer - dt);
  particles = particles.filter((b) => {
    b.t -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vx *= 0.96;
    b.vy = b.vy * 0.96 - 24 * dt;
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
  introTimer -= dt;
  const due = gunner.pull(dt);
  if (respawnTimer > 0) {
    respawnTimer -= dt;
    if (respawnTimer <= 0) {
      if (lives <= 0) {
        tone(300, 60, 1, 'triangle');
        setMode('over');
        return;
      }
      playerX = width / 2;
      invulnerableFor = 2;
    }
  } else {
    playerX = clamp(playerX + steerX(held) * 125 * dt, 12, width - 12);
    if (intermissionTimer <= 0) {
      for (let i = 0; i < due.shots; i++) {
        shoot();
      }
      if (due.released) {
        releaseHunter(due.released);
      }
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

  // flocks fly in
  spawnQueue = spawnQueue.filter((q) => {
    q.t -= dt;
    if (q.t > 0) {
      return true;
    }
    const rt = routeToWorld(q.p, q.m);
    enemies.push({
      k: q.k,
      r: q.r,
      c: q.c,
      pass: q.pass,
      hp: isBonusWave ? 1 : ENEMY_TYPES[q.k].hp || 1,
      s: 'in',
      d: 0,
      rt,
      x: rt.samples[0].x,
      y: rt.samples[0].y,
      a: 0,
      fire: level > 1 && !isBonusWave && Math.random() < 0.2 ? 0.6 : 9,
    });
    return false;
  });
  updateEels(dt);
  fight.update(dt);
  session.setTense(Boolean(fight.boss));
  const speed = 120 + Math.min(level, 10) * 5;
  for (const e of enemies) {
    const ox = e.x,
      oy = e.y;
    e.flash = (e.flash || 0) - dt;
    if (e.s === 'in' || e.s === 'dive') {
      e.d += speed * (e.s === 'dive' ? 0.88 : 1.08) * dt;
      [e.x, e.y] = pointAlong(e.rt, e.d);
      if (e.d / e.rt.length > e.fire) {
        fireInk(e);
        e.fire = e.k === 'eel' ? e.fire + 0.22 : e.s === 'dive' && level > 2 && e.fire < 0.55 ? 0.66 : 9;
      }
      if (e.d >= e.rt.length) {
        if (e.pass) {
          e.gone = 1;
          continue;
        }
        if (e.s === 'dive') {
          e.x = homePosition(e)[0];
          e.y = -18;
        }
        e.s = 'home';
      }
    } else {
      const [hx, hy] = homePosition(e);
      if (e.s === 'home') {
        const dx = hx - e.x,
          dy = hy - e.y,
          l = Math.hypot(dx, dy),
          v = speed * dt;
        if (l <= v + 1) {
          e.s = 'hold';
        } else {
          e.x += (dx / l) * v;
          e.y += (dy / l) * v;
        }
      }
      if (e.s === 'hold') {
        e.x = hx;
        e.y = hy;
      }
    }
    let want = 0;
    if (e.s !== 'hold' && (e.x !== ox || e.y !== oy)) {
      want = Math.atan2(e.y - oy, e.x - ox) - Math.PI / 2;
    }
    if (e.k === 'jellyfish') {
      want = e.s === 'hold' ? 0 : clamp((e.x - ox) * 0.25, -0.5, 0.5);
    }
    let da = (want - e.a) % TAU;
    if (da > Math.PI) {
      da -= TAU;
    }
    if (da < -Math.PI) {
      da += TAU;
    }
    e.a += da * Math.min(1, dt * 10);
    if (
      respawnTimer <= 0 &&
      invulnerableFor <= 0 &&
      (!e.pass || e.k === 'eel') &&
      Math.hypot(e.x - playerX, e.y - playerY()) < 14
    ) {
      e.hp = 1;
      if (damageEnemy(e)) {
        e.gone = 1;
      }
      hitPlayer();
    }
  }
  // dives
  if (!isBonusWave && !fight.boss && !spawnQueue.length && respawnTimer <= 0) {
    diveTimer -= dt;
    const hold = enemies.filter((e) => e.s === 'hold'),
      out = enemies.filter((e) => e.s === 'dive').length;
    if (diveTimer <= 0 && hold.length && out < 2 + Math.min((level / 2) | 0, 4)) {
      diveTimer = randomBetween(0.8, 2) * Math.pow(0.92, Math.min(level - 1, 10)) * (enemies.length < 7 ? 0.55 : 1);
      const e = hold[(Math.random() * hold.length) | 0];
      startDive(e);
      tone(520, 170, 0.5, 'sine', 0.05);
      if (e.k === 'squid') {
        hold
          .filter((q) => q.k === 'anglerfish' && Math.abs(q.x - e.x) < 26)
          .slice(0, 2)
          .forEach(startDive);
      } // escort
    }
  }
  // torpedoes
  shots = shots.filter((s) => {
    for (let k = 0; k < 2; k++) {
      s.y -= 150 * dt;
      if (s.y < -6) {
        return false;
      }
      const e = enemies.find((e) => !e.gone && Math.abs(e.x - s.x) < 9.5 && Math.abs(e.y - s.y) < 10);
      if (e) {
        if (damageEnemy(e)) {
          e.gone = 1;
        }
        return false;
      }
      if (fight.hit(s)) {
        return false;
      }
    }
    return true;
  });
  updateHunters(dt);
  enemies = enemies.filter((e) => !e.gone);
  inkShots = inkShots.filter((b) => {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (respawnTimer <= 0 && invulnerableFor <= 0 && Math.hypot(b.x - playerX, b.y - playerY()) < 8.5) {
      b.hit = 1;
    }
    return b.y < height + 8 && b.y > -8 && b.x > -8 && b.x < width + 8;
  });
  if (inkShots.some((b) => b.hit)) {
    hitPlayer();
  }
  pearls = pearls.filter((p) => {
    p.y += 52 * dt;
    if (respawnTimer <= 0 && Math.hypot(p.x - playerX, p.y - playerY()) < 16) {
      pearlCount++;
      addScore(25);
      tone(700 + pearlCount * 110, 900 + pearlCount * 140, 0.16, 'triangle');
      if (pearlCount >= 5) {
        pearlCount = 0;
        doubleTimer = true;
        pearls.forEach((q) => (q.y = height + 99));
        floatingTexts.push({
          x: playerX,
          y: playerY() - 14,
          n: 'Torpedo doble',
          t: 1.6,
        });
        tone(520, 1560, 0.45, 'triangle');
      }
      return false;
    }
    return p.y < height + 6;
  });
  if (!enemies.length && !spawnQueue.length && !fight.boss && respawnTimer <= 0) {
    intermissionTimer = 2.2;
    inkShots = [];
    if (isBonusWave) {
      const all = bonusHits === waveTotal,
        n = all ? 3000 : bonusHits * 50;
      banner = [all ? '¡Pleno!' : `${bonusHits} de ${waveTotal}`, '+' + n + ' puntos'];
      addScore(n);
    } else {
      banner = [isBossWave() ? '¡Lo has conseguido!' : 'Banco superado', '+' + 200 * level + ' puntos'];
      addScore(200 * level);
    }
    [392, 523, 659].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.08, i * 0.1));
  }
}

// Rendering
function drawHunter({ x, y, angle, charge, wake }) {
  wake.forEach(([wakeX, wakeY], i) => dot(ctx, wakeX, wakeY, 2.6 * (1 - i / 12), '#ffe08a66'));
  const size = 0.45 + charge * 0.75;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  const wag = Math.sin(time * 26) * 3;
  shape(ctx, '#f07a35', poly(-8, 0, -15, -6 + wag, -13, wag * 0.6, -15, 6 + wag));
  shape(ctx, '#ffe08a', (c) => c.ellipse(0, 0, 11, 5.4, 0, 0, TAU));
  shape(ctx, '#f07a35', poly(-3, -5, 2, -9, 4, -4));
  dot(ctx, 6, -1.2, 1.9, '#0b2a33');
  dot(ctx, 6.6, -1.7, 0.7, '#fff');
  ctx.restore();
}

let backdrop;

function paintBackdrop() {
  backdrop = document.createElement('canvas');
  backdrop.width = canvas.width;
  backdrop.height = canvas.height;
  const c = backdrop.getContext('2d');
  c.scale(pixelRatio, pixelRatio);
  let q = c.createLinearGradient(0, 0, 0, height);
  q.addColorStop(0, '#157f86');
  q.addColorStop(0.45, '#0b4f5e');
  q.addColorStop(1, '#062a38');
  c.fillStyle = q;
  c.fillRect(0, 0, width, height);
  for (const [x, w, a] of [
    [0.12, 0.1, 0.1],
    [0.34, 0.18, 0.08],
    [0.68, 0.12, 0.1],
  ]) {
    // light shafts
    q = c.createLinearGradient(0, 0, 0, height * 0.75);
    q.addColorStop(0, `rgba(190,255,235,${a * 1.6})`);
    q.addColorStop(1, 'rgba(190,255,235,0)');
    shape(c, q, (c) => {
      c.moveTo(x * width, 0);
      c.lineTo((x + w) * width, 0);
      c.lineTo((x + w * 1.7 + 0.14) * width, height * 0.75);
      c.lineTo((x + 0.1) * width, height * 0.75);
    });
  }
  const wall = (col, d, s) => {
    for (const m of [0, 1]) {
      shape(c, col, (c) => {
        const X = (v) => (m ? width - v : v);
        c.moveTo(X(0), height * 0.3);
        for (let y = height * 0.3; y <= height; y += height * 0.07) {
          c.quadraticCurveTo(
            X(d * (y / height - 0.25) * (1.2 + Math.sin(y * s + m * 2) * 0.5)),
            y,
            X(d * (y / height - 0.25) * (0.8 + Math.sin(y * s * 1.7 + m) * 0.3)),
            y + height * 0.035,
          );
        }
        c.lineTo(X(0), height + 20);
      });
    }
  };
  wall('#0a4452', width * 0.24, 0.05);
  wall('#073340', width * 0.15, 0.08);
  shape(c, '#041d28', (c) => {
    c.moveTo(0, height);
    for (let x = 0; x <= width; x += 4) {
      c.lineTo(x, height - 8 - 4 * Math.sin(x / 19) - 2 * Math.sin(x / 7));
    }
    c.lineTo(width, height);
  });
  c.lineCap = 'round';
  const coral = (x, y, a, l, w, col) => {
    if (l < 2.5) {
      return;
    }
    const X = x + Math.cos(a) * l,
      Y = y + Math.sin(a) * l;
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(X, Y);
    c.stroke();
    coral(X, Y, a - 0.45, l * 0.72, w * 0.75, col);
    coral(X, Y, a + 0.4, l * 0.68, w * 0.75, col);
  };
  coral(width * 0.07, height - 6, -1.45, 13, 3, '#a8405a');
  coral(width * 0.93, height - 6, -1.7, 15, 3, '#8a4a2e');
  coral(width * 0.19, height - 8, -1.6, 7, 2, '#2b6f6b');
  coral(width * 0.82, height - 9, -1.5, 8, 2, '#7a3050');
}

const bubbles = Array.from(
  {
    length: 26,
  },
  () => [Math.random(), Math.random(), randomBetween(0.5, 2), randomBetween(0.02, 0.07)],
);

function drawBanner(s, y, z, c = '#f4fbef') {
  ctx.font = `400 ${z}px 'Lilita One','Trebuchet MS',sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#04222b';
  ctx.lineJoin = 'round';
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
  ctx.strokeStyle = '#c9fff055';
  ctx.lineWidth = 0.6;
  for (const [x, y, r, v] of bubbles) {
    const yy = reducedMotion ? y : (((y - time * v) % 1) + 1) % 1;
    ctx.beginPath();
    ctx.arc(x * width + Math.sin(time + x * 40) * 3, yy * height, r, 0, TAU);
    ctx.stroke();
  }
  if (mode !== 'title') {
    for (const p of pearls) {
      drawSprite('pearl', 0, p.x, p.y);
    }
    fight.draw();
    for (const e of enemies) {
      if (e.k === 'puffer' || e.k === 'eel') {
        const frame = e.k === 'puffer' ? Number(Boolean(e.swollen)) : (time * 6) & 1;
        drawSprite(e.k, frame, e.x, e.y, e.a);
        continue;
      }
      drawSprite(
        e.k === 'squid' && ((e.hp < 2 && !e.pass) || e.flash > 0) ? 'wounded' : e.k,
        ((time * 4 + (e.c || 0)) % 2) | 0,
        e.x,
        e.y,
        e.a,
      );
    }
    for (const s of shots) {
      drawSprite('torpedo', 0, s.x, s.y);
    }
    hunters.forEach(drawHunter);
    for (const b of inkShots) {
      drawSprite('ink', 0, b.x, b.y);
    }
  }
  if (respawnTimer <= 0 && mode !== 'over' && !(mode === 'play' && invulnerableFor > 0 && ((time * 9) | 0) % 2)) {
    const y = playerY() + (reducedMotion ? 0 : Math.sin(time * 2) * 0.8);
    drawSprite('sub', 0, playerX, y);
    if (gunner.charge > 0) {
      const beat = reducedMotion ? 0 : time;
      const pulse = gunner.charge === 1 ? Math.sin(beat * 20) * 0.05 : 0;
      drawForming(ctx, playerX, y - 20, gunner.charge, beat, '#ffe08a');
      drawHunter({ x: playerX, y: y - 20, angle: -Math.PI / 2, charge: gunner.charge * 0.8 + pulse, wake: [] });
    }
    if (doubleTimer) {
      ctx.fillStyle = '#ffe08a';
      for (const o of [-5, 5]) {
        ctx.beginPath();
        ctx.roundRect(playerX + o - 1.2, y - 10, 2.4, 7, 1);
        ctx.fill();
      }
    }
  }
  for (const b of particles) {
    ctx.globalAlpha = Math.min(1, b.t * 3);
    ctx.fillStyle = b.c;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (mode === 'play' || mode === 'pause') {
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(9 + i * 7, height - 6, 2.3, 0, TAU);
      ctx.fillStyle = doubleTimer || i < pearlCount ? '#ffe3d6' : '#0a4452';
      ctx.fill();
    }
  }
  ctx.textAlign = 'center';
  ctx.font = "400 10px 'Lilita One','Trebuchet MS',sans-serif";
  ctx.fillStyle = '#f4fbef';
  for (const p of floatingTexts) {
    ctx.fillText(p.n, clamp(p.x, 32, width - 32), p.y);
  }
  if (mode === 'play' && (introTimer > 0 || intermissionTimer > 0)) {
    drawBanner(banner[0], height * 0.48, 22, '#ffe3d6');
    if (banner[1]) {
      drawBanner(banner[1], height * 0.48 + 16, 11);
    }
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
  const turned = backdrop && w2 !== isLandscape;
  playerX = clamp((playerX * w) / width, 12, w - 12);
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
    inkShots = [];
    shots = [];
    hunters = [];
    enemies.forEach((e) => {
      if (e.pass) {
        e.gone = 1;
      } else if (e.s !== 'hold') {
        e.s = 'home';
        e.x = clamp(e.x, 0, width);
        e.y = clamp(e.y, -18, height * 0.5);
      }
    });
    if (mode === 'play') {
      setMode('pause');
    }
  }
}

// Input
const session = createSession({ audio, song: SONG, font: "'Lilita One', 'Arial Black', sans-serif" });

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

const gunner = createGunner({ held, audio, getTouch: () => touch, heldPace: 0.32 });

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
