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
import { ART, INK, shape, dot, poly, box, prop } from './sprites.js';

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
  c.width = c.height = Math.ceil(56 * k);
  const q = c.getContext('2d');
  q.scale(k, k);
  q.translate(28, 28);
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

function drawSprite(n, f, x, y, flip = 1, a = 0) {
  ctx.save();
  ctx.translate(x, y);
  if (a) {
    ctx.rotate(a);
  }
  if (flip < 0) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(spriteCache[n][f], -28, -28, 56, 56);
  ctx.restore();
}

for (const [n, t] of [
  ['patrol', 'Patrulla<br>40 pts'],
  ['freighter', 'Carguero<br>100 pts'],
  ['dart', 'Lancha<br>120 pts'],
  ['dodger', 'Esquiva<br>150 pts'],
  ['carrier', 'Nodriza<br>180 pts'],
]) {
  const e = document.createElement('figure');
  e.innerHTML = t;
  const c = renderSprite(n, 5);
  const q = document.createElement('canvas');
  q.width = 280;
  q.height = 130;
  q.getContext('2d').drawImage(c, 0, -70);
  e.prepend(q);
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
  nextLife = 4000,
  time = 0;

highScore = loadHighScore('groundswell');

let submarines = [],
  hatched = [],
  charges = [],
  mines = [],
  blasts = [],
  particles = [],
  floatingTexts = [],
  boss = null,
  supplyBuoy = null,
  playerX = width / 2,
  playerVelocity = 0,
  previousX = width / 2,
  facing = 1,
  cooldown = 0,
  invulnerableFor = 0,
  respawnTimer = 0,
  intermissionTimer = 0,
  introTimer = 0,
  shakeTimer = 0,
  doubleTimer = 0,
  sunkCount = 0,
  waveGoal = 10,
  chargesUsed = 0,
  chargesHit = 0,
  laneTimers = [],
  sonarTime = 0,
  banner = ['', ''];

const held = {
    left: 0,
    right: 0,
    fire: 0,
    charge: 0,
  },
  surfaceY = () => (isLandscape ? 46 : Math.round(height * 0.2)),
  laneCount = () => (isLandscape ? 4 : 6),
  firstLaneY = () => surfaceY() + 38,
  laneGap = () => (height - 26 - firstLaneY()) / (laneCount() - 1),
  laneY = (i) => firstLaneY() + laneGap() * i;

const difficulty = () => 1 + Math.min(level - 1, 14) * 0.05,
  cycle = () => ((level - 1) / 3) | 0,
  tier = () => Math.floor((level - 1) / 9),
  isBossWatch = () => level % 3 === 0,
  isNight = () => [3, 7].includes((level - 1) % 9) && mode !== 'title';

// Every third watch is a boss: the Leviathan and the two in bosses.js take turns.
const WATCHES = [
  ['Patrulla costera', 8, ['patrol']],
  ['Convoy', 9, ['patrol', 'freighter', 'dodger']],
  ['El Leviatán', 0, ['patrol']],
  ['Guardia nocturna', 8, ['patrol', 'patrol', 'freighter']],
  ['Lanchas rápidas', 10, ['dart', 'dodger', 'dart']],
  ['', 0, ['patrol']],
  ['Nodrizas', 9, ['carrier', 'patrol', 'dodger']],
  ['Mar cerrada', 9, ['carrier', 'freighter', 'patrol']],
  ['', 0, ['patrol']],
];
const watch = () => WATCHES[(level - 1) % WATCHES.length];

const fight = createBossFight({
  ctx,
  view: () => ({ width, height, isLandscape, surface: surfaceY() }),
  player: () => ({ x: playerX, y: surfaceY() }),
  pace: () => difficulty(),
  isAlive: () => mode === 'play' && respawnTimer <= 0 && introTimer <= 0,
  shoot: (x, y, angle, speed) => {
    const [vx, v] = [Math.cos(angle) * speed, -Math.sin(angle) * speed];
    if (mines.length < 12) {
      mines.push({ k: 'mine', x, y, vx, v, s: randomBetween(0, 6) });
    }
  },
  hurt: () => hitPlayer(),
  score: (points, x, y) => addScore(points, x, y),
  burst: (x, y, colour, count) => {
    spawnBubbles(x, y, count, colour);
    blasts.push({ x, y, r: 18, t: 0.4 });
  },
  shake: (seconds) => (shakeTimer = reducedMotion ? 0 : seconds),
  tone: (...args) => tone(...args),
  noise: (...args) => noise(...args),
  onDefeat: () => {
    mines = [];
    submarines.forEach((e) => (e.gone = 1));
    vibrate(200);
  },
});

const ENEMY_TYPES = {
  patrol: {
    p: 40,
    hp: 1,
    v: 30,
    w: 16,
    h: 7,
  },
  freighter: {
    p: 100,
    hp: 2,
    v: 19,
    w: 25,
    h: 8,
  },
  dart: {
    p: 120,
    hp: 1,
    v: 62,
    w: 15,
    h: 6,
  },
  dodger: {
    p: 150,
    hp: 1,
    v: 26,
    w: 15,
    h: 8,
  },
  carrier: {
    p: 180,
    hp: 3,
    v: 16,
    w: 24,
    h: 10,
  },
};

function startWave() {
  submarines = [];
  charges = [];
  mines = [];
  blasts = [];
  supplyBuoy = null;
  boss = null;
  fight.clear();
  introTimer = 1.8;
  sunkCount = chargesUsed = chargesHit = 0;
  const [name, goal] = watch();
  waveGoal = goal && goal + tier() * 2;
  banner = ['Guardia ' + level, name];
  laneTimers = Array.from(
    {
      length: 8,
    },
    (_, i) => 1 + ((i * 5) % 6) * 0.75,
  );
  const turn = Math.floor((level - 1) / 3) % (BOSSES.length + 1);
  if (isBossWatch() && turn > 0) {
    const definition = BOSSES[turn - 1];
    fight.start(definition, tier());
    banner = [definition.name, definition.hint];
  } else if (isBossWatch()) {
    banner = ['El Leviatán', 'Acierta en las escotillas abiertas'];
    boss = {
      x: width / 2,
      t: 0,
      f: 0,
      h: [0, 1, 2].map((i) => ({
        hp: 2 + tier(),
        t: i * 1.5,
        f: 0,
        open: 0,
        mine: 0,
      })),
    };
  }
}

function startGame(from = 1) {
  score = 0;
  level = from;
  lives = 3;
  nextLife = 4000;
  playerX = previousX = width / 2;
  invulnerableFor = 1;
  respawnTimer = intermissionTimer = doubleTimer = 0;
  startWave();
  setMode('play');
  tone(130, 125, 0.7, 'sawtooth', 0.05);
  tone(196, 190, 0.7, 'sawtooth', 0.04);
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
    pause: ['Pausa', 'El mar puede esperar.', 'Seguir'],
    over: [
      'Barco hundido',
      score && score >= highScore
        ? `Nuevo récord: ${score} puntos.`
        : `${score} puntos. Llegaste a la guardia ${level}. El récord es ${highScore}.`,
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

function addScore(n, x, y, s) {
  score += n;
  if (x != null) {
    floatingTexts.push({
      x,
      y,
      n: s || n,
      t: 1,
    });
  }
  if (score >= nextLife) {
    lives++;
    nextLife += 8000;
    floatingTexts.push({
      x: playerX,
      y: surfaceY() - 30,
      n: '+1 vida',
      t: 1.5,
    });
    tone(500, 1300, 0.4, 'triangle');
  }
  if (score > highScore) {
    highScore = score;
    saveHighScore('groundswell', highScore);
  }
  updateHud();
}

function spawnBubbles(x, y, n, c = '#d9f4ff') {
  for (let i = 0; i < n; i++) {
    particles.push({
      x: x + randomBetween(-8, 8),
      y: y + randomBetween(-5, 5),
      vx: randomBetween(-22, 22),
      vy: randomBetween(-40, -8),
      t: randomBetween(0.4, 1.1),
      r: randomBetween(0.8, 2.5),
      c,
    });
  }
}

function dropCharge() {
  const max = doubleTimer > 0 ? 6 : 4;
  if (
    mode !== 'play' ||
    cooldown > 0 ||
    respawnTimer > 0 ||
    intermissionTimer > 0 ||
    charges.filter(({ size }) => !size).length >= max
  ) {
    return;
  }
  cooldown = 0.3;
  chargesUsed++;
  (doubleTimer > 0 ? [-11, 11] : [0]).forEach((o) =>
    charges.push({
      x: playerX + o,
      y: surfaceY() + 5,
      vx: clamp(playerVelocity * 0.35, -30, 30),
    }),
  );
  tone(260, 90, 0.18, 'triangle', 0.1);
}

/** The strong shot: a heavy barrel with a much wider blast. */
function dropBarrel(charge) {
  if (cooldown > 0) {
    return;
  }
  cooldown = 0.3;
  chargesUsed++;
  charges.push({ x: playerX, y: surfaceY() + 7, vx: clamp(playerVelocity * 0.35, -30, 30), size: charge });
  tone(160, 50, 0.35, 'triangle', 0.13);
  noise(0.2, 400);
}

// A blast reaches everything nearby: mines and submarines can chain.
function blast(x, y, r, own, chain = 0, power = 1) {
  blasts.push({
    x,
    y,
    r,
    t: 0.4,
  });
  noise(0.45, own ? 700 : 500);
  vibrate(15);
  spawnBubbles(x, y, 9);
  for (const m of mines) {
    if (!m.gone && Math.hypot(m.x - x, m.y - y) < r + 6) {
      m.gone = 1;
      addScore(20 * (chain + 1));
      blast(m.x, m.y, 16, 1, chain + 1);
    }
  }
  for (const e of submarines) {
    const k = ENEMY_TYPES[e.k];
    if (e.gone || Math.abs(e.x - x) > k.w + r - 4 || Math.abs(e.y - y) > k.h + r - 5) {
      continue;
    }
    e.hp -= power;
    e.f = 0.15;
    if (own && !chain) {
      chargesHit++;
    }
    if (e.hp > 0) {
      tone(300, 200, 0.12, 'square', 0.04);
      continue;
    }
    e.gone = 1;
    sunkCount++;
    const n = Math.round((k.p * (1 + e.l * 0.25)) / 10) * 10 * (chain + 1);
    addScore(n, e.x, e.y - 12, chain ? n + ' en cadena' : n);
    spawnBubbles(e.x, e.y, 14);
    tone(240, 60, 0.5, 'triangle', 0.08);
    if (e.k === 'carrier') {
      // The last thing it does is let its launch go.
      const launch = { ...ENEMY_TYPES.dart, k: 'dart', l: e.l, d: e.x < width / 2 ? 1 : -1, x: e.x, y: e.y };
      hatched.push({ ...launch, v: ENEMY_TYPES.dart.v * difficulty(), m: 0.6, f: 0, lit: 1 });
    }
    if ((e.k === 'freighter' || e.k === 'carrier') && !supplyBuoy && doubleTimer <= 0) {
      supplyBuoy = {
        x: clamp(e.x, 16, width - 16),
        y: e.y,
        t: 9,
      };
    }
  }
  if (own && fight.blast(x, y, r, power) && !chain) {
    chargesHit++;
  }
  if (boss && own) {
    boss.h.forEach((q, i) => {
      const p = hatchPosition(i);
      if (q.hp > 0 && q.open && Math.hypot(p.x - x, p.y - y) < r + 4) {
        q.hp -= power;
        q.f = 0.15;
        if (!chain) {
          chargesHit++;
        }
        tone(200, 90, 0.3, 'square', 0.05);
        if (q.hp <= 0) {
          addScore(500, p.x, p.y - 14);
          spawnBubbles(p.x, p.y, 20);
        }
      }
    });
  }
  // the boss leaves once every hatch has been resolved
  if (boss && boss.h.every((q) => q.hp <= 0)) {
    const b = boss;
    boss = null;
    addScore(3000 + cycle() * 1000, b.x, bossDepth() - 26);
    for (let j = -2; j <= 2; j++) {
      blasts.push({
        x: b.x + j * 28,
        y: bossDepth() + randomBetween(-8, 8),
        r: 26,
        t: 0.5 + Math.abs(j) * 0.1,
      });
    }
    noise(1.4, 500);
    shakeTimer = reducedMotion ? 0 : 0.6;
    vibrate(200);
    mines = [];
  }
}

function hitPlayer() {
  if (invulnerableFor > 0 || respawnTimer > 0) {
    return;
  }
  lives--;
  updateHud();
  noise(1, 420);
  vibrate(130);
  shakeTimer = reducedMotion ? 0 : 0.4;
  doubleTimer = 0;
  fight.clearHazards();
  respawnTimer = 1.7;
  for (let i = 0; i < 26; i++) {
    particles.push({
      x: playerX + randomBetween(-18, 18),
      y: surfaceY() - 6,
      vx: randomBetween(-60, 60),
      vy: randomBetween(-90, 10),
      t: randomBetween(0.4, 1),
      r: randomBetween(1, 2.8),
      c: pick(['#e8553b', '#f3ead2', '#ffd23f']),
    });
  }
}

const bossDepth = () => height - (isLandscape ? 34 : 48),
  hatchPosition = (i) => ({
    x: boss.x + (i - 1) * 42,
    y: bossDepth() - 13,
  });

function update(dt) {
  time += dt;
  shakeTimer = Math.max(0, shakeTimer - dt);
  particles = particles.filter((b) => {
    b.t -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    return b.t > 0 && (b.y > surfaceY() || b.vy < -40 || b.c !== '#d9f4ff');
  });
  floatingTexts = floatingTexts.filter((p) => {
    p.t -= dt;
    p.y -= 10 * dt;
    return p.t > 0;
  });
  blasts = blasts.filter((b) => (b.t -= dt) > 0);
  if (mode !== 'play') {
    return;
  }
  invulnerableFor -= dt;
  cooldown -= dt;
  introTimer -= dt;
  const due = gunner.pull(dt);
  doubleTimer -= dt;
  if (respawnTimer > 0) {
    respawnTimer -= dt;
    if (respawnTimer <= 0) {
      if (lives <= 0) {
        tone(220, 50, 1.2, 'sawtooth', 0.05);
        setMode('over');
        return;
      }
      playerX = previousX = width / 2;
      invulnerableFor = 2.2;
      mines = [];
    }
  } else {
    playerX = clamp(playerX + steerX(held) * 95 * dt, 24, width - 24);
    if ((held.fire && !gunner.charge) || due.isBrief) {
      dropCharge();
    }
    if (due.released && intermissionTimer <= 0) {
      dropBarrel(due.released);
    }
  }
  const v = (playerX - previousX) / Math.max(dt, 0.001);
  previousX = playerX;
  playerVelocity += (v - playerVelocity) * Math.min(1, dt * 8);
  if (Math.abs(playerVelocity) > 8) {
    facing = playerVelocity > 0 ? 1 : -1;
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
  const h = difficulty(),
    [, , mix] = watch(),
    isBoss = boss || fight.boss;
  if (isNight()) {
    const o = sonarTime;
    sonarTime = (sonarTime + dt) % 2.6;
    if (sonarTime < o) {
      tone(1250, 1220, 0.5, 'sine', 0.045);
    }
  }
  // at most one submarine per lane, so they never overlap
  for (let i = 0; i < laneCount() && introTimer <= 0.8; i++) {
    if (isBoss && i > (isLandscape ? 0 : 1)) {
      break;
    }
    if (submarines.some((e) => e.l === i)) {
      continue;
    }
    laneTimers[i] -= dt;
    if (
      laneTimers[i] <= 0 &&
      (isBoss || submarines.length < Math.min(laneCount(), 4 + tier())) &&
      (isBoss || sunkCount + submarines.length < waveGoal)
    ) {
      const k = pick(mix),
        q = ENEMY_TYPES[k],
        d = Math.random() < 0.5 ? 1 : -1;
      laneTimers[i] = randomBetween(0.6, 2.2);
      submarines.push({
        k,
        l: i,
        d,
        x: d > 0 ? -q.w - 12 : width + q.w + 12,
        y: laneY(i),
        hp: q.hp,
        v: q.v * h * randomBetween(0.88, 1.15),
        m: randomBetween(1, 2.8),
        f: 0,
        lit: 0,
      });
    }
  }
  fight.update(dt);
  session.setTense(Boolean(boss || fight.boss));
  for (const e of submarines) {
    const q = ENEMY_TYPES[e.k];
    e.f -= dt;
    if (e.k === 'dodger') {
      // It hears the charges above and turns round, but needs time to recover.
      e.rest = (e.rest ?? 0) - dt;
      const isInDanger = charges.some((d) => Math.abs(d.x - e.x) < 34 && e.y - d.y > 0 && e.y - d.y < 62);
      if (e.rest <= 0 && isInDanger && e.x > 20 && e.x < width - 20) {
        e.rest = 3.6;
        e.d *= -1;
        e.dash = 0.9;
        tone(700, 1100, 0.15, 'triangle', 0.04);
      }
      e.dash = Math.max(0, (e.dash ?? 0) - dt);
      e.x += e.v * e.d * dt * e.dash * 2.4;
    }
    e.x += e.v * e.d * dt;
    e.y = laneY(e.l);
    if (e.d > 0 ? e.x > width + q.w + 14 : e.x < -q.w - 14) {
      e.gone = 1;
    }
    e.lit = Math.max(0.13, e.lit - dt * 0.5);
    if (isNight() && Math.abs(Math.hypot(e.x - playerX, e.y - surfaceY()) - sonarTime * 170) < 12) {
      e.lit = 1;
    }
    e.m -= dt;
    if (respawnTimer > 0 || e.x < 14 || e.x > width - 14) {
      continue;
    }
    if (e.k === 'dart') {
      // fires only when about to pass underneath
      if (e.m <= 0 && Math.abs(e.x + e.v * e.d * 0.5 - playerX) < 16 && mines.length < 5 + cycle()) {
        e.m = 2.5 / h;
        mines.push({
          k: 'torpedo',
          x: e.x,
          y: e.y - 8,
          v: 88 * h,
        });
        tone(500, 900, 0.25, 'sawtooth', 0.03);
      }
    } else if (e.m <= 0) {
      e.m = randomBetween(2.6, 4.4) / h;
      if (mines.length < 4 + cycle() * 2) {
        mines.push({
          k: 'mine',
          x: e.x,
          y: e.y - 10,
          v: 34 * h,
          s: randomBetween(0, 6),
        });
      }
    }
  }
  if (boss) {
    const b = boss;
    b.t += dt;
    b.x = width / 2 + Math.sin(b.t * 0.45) * (width / 2 - 74);
    b.h.forEach((q, i) => {
      q.f -= dt;
      q.t += dt;
      const c = q.t % 4.8,
        o = q.open;
      q.open = c > 1.3;
      if (q.open && !o) {
        q.mine = 1;
      }
      if (q.mine && c > 2.2 && q.hp > 0) {
        q.mine = 0;
        const p = hatchPosition(i);
        if (respawnTimer <= 0 && introTimer <= 0) {
          mines.push({
            k: 'mine',
            x: p.x,
            y: p.y - 8,
            v: 36 * h,
            s: 0,
          });
        }
      }
    });
  }
  for (const m of mines) {
    if (m.k === 'torpedo') {
      m.y -= m.v * dt;
      if (m.y < surfaceY() + 4) {
        m.gone = 1;
        blasts.push({
          x: m.x,
          y: surfaceY() + 3,
          r: 12,
          t: 0.3,
        });
        if (Math.abs(m.x - playerX) < 25 && respawnTimer <= 0) {
          hitPlayer();
        }
      }
    } else if (m.fuse == null) {
      m.y -= m.v * dt;
      m.x = clamp(m.x + (m.vx ?? 0) * dt, 6, width - 6);
      m.x += Math.sin(time * 2 + m.s) * 4 * dt;
      if (m.y <= surfaceY() + 5) {
        m.y = surfaceY() + 5;
        m.fuse = 1.1;
      }
    } else {
      m.fuse -= dt;
      if (m.fuse <= 0) {
        m.gone = 1;
        blasts.push({
          x: m.x,
          y: m.y,
          r: 17,
          t: 0.35,
        });
        noise(0.3, 900);
        if (Math.abs(m.x - playerX) < 34 && respawnTimer <= 0) {
          hitPlayer();
        }
      }
    }
    if (!m.gone && respawnTimer <= 0 && invulnerableFor <= 0 && m.y < surfaceY() + 11 && Math.abs(m.x - playerX) < 25) {
      m.gone = 1;
      blasts.push({
        x: m.x,
        y: m.y,
        r: 17,
        t: 0.35,
      });
      hitPlayer();
    }
  }
  charges = charges.filter((d) => {
    d.y += (d.size ? 78 : 64) * dt;
    d.vx *= 1 - 1.3 * dt;
    d.x = clamp(d.x + d.vx * dt, 4, width - 4);
    const hit =
      submarines.some(
        (e) => !e.gone && Math.abs(e.x - d.x) < ENEMY_TYPES[e.k].w + 2 && Math.abs(e.y - d.y) < ENEMY_TYPES[e.k].h + 4,
      ) || mines.some((m) => !m.gone && Math.hypot(m.x - d.x, m.y - d.y) < 11);
    const onBoss = boss && Math.abs(d.x - boss.x) < 72 && d.y > bossDepth() - 14;
    if (hit || onBoss || fight.touches(d.x, d.y, 4) || d.y > height - 10) {
      const size = d.size ?? 0;
      blast(d.x, d.y, 16 + size * 22, 1, 0, 1 + Math.round(size * 2));
      return false;
    }
    return true;
  });
  submarines = [...submarines.filter((e) => !e.gone), ...hatched];
  sunkCount -= hatched.length;
  hatched = [];
  mines = mines.filter((m) => !m.gone);
  if (supplyBuoy) {
    supplyBuoy.t -= dt;
    supplyBuoy.y = Math.max(surfaceY() + 1, supplyBuoy.y - 46 * dt);
    if (respawnTimer <= 0 && supplyBuoy.y < surfaceY() + 8 && Math.abs(supplyBuoy.x - playerX) < 30) {
      doubleTimer = 12;
      floatingTexts.push({
        x: playerX,
        y: surfaceY() - 30,
        n: 'Carga doble',
        t: 1.5,
      });
      addScore(50);
      tone(520, 1040, 0.35, 'triangle');
      supplyBuoy = null;
    } else if (supplyBuoy.t <= 0) {
      supplyBuoy = null;
    }
  }
  if (!boss && !fight.boss && respawnTimer <= 0 && (waveGoal ? sunkCount >= waveGoal && !submarines.length : 1)) {
    intermissionTimer = 2.6;
    mines = [];
    charges = [];
    const ac = chargesUsed ? Math.min(100, Math.round((chargesHit / chargesUsed) * 100)) : 0,
      n = (waveGoal ? 100 : 1000) + ac * 5;
    banner = [waveGoal ? 'Aguas despejadas' : '¡Jefe hundido!', `Puntería ${ac} % · +${n} puntos`];
    addScore(n);
    [262, 330, 392].forEach((f, i) => tone(f, f, 0.24, 'triangle', 0.09, i * 0.12));
  }
}

// Rendering
function drawBarrel(x, y, size, turn) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  const scale = 0.45 + size * 0.75;
  ctx.scale(scale, scale);
  shape(ctx, '#e8553b', box(-6.5, -9, 13, 18, 3), 1.4);
  shape(ctx, '#ffd23f', box(-6.5, -5.5, 13, 3, 0), 0.01);
  shape(ctx, '#ffd23f', box(-6.5, 2.5, 13, 3, 0), 0.01);
  dot(ctx, 0, 0, 2, '#fff6dd');
  ctx.restore();
}

let backdrop;

function paintBackdrop() {
  backdrop = document.createElement('canvas');
  backdrop.width = canvas.width;
  backdrop.height = canvas.height;
  const c = backdrop.getContext('2d'),
    s = surfaceY();
  c.scale(pixelRatio, pixelRatio);
  const q = c.createLinearGradient(0, 0, 0, s);
  q.addColorStop(0, '#f9b872');
  q.addColorStop(1, '#ffe5b8');
  c.fillStyle = q;
  c.fillRect(0, 0, width, s);
  dot(c, width * 0.78, s - 14, isLandscape ? 10 : 13, '#fff6dd');
  c.fillStyle = '#e79a5c';
  c.beginPath();
  c.moveTo(0, s);
  for (let x = 0; x <= width; x += 4) {
    c.lineTo(x, s - 3 - Math.max(0, 9 * Math.sin(x / 31 + 0.6)) - Math.max(0, 4 * Math.sin(x / 11)));
  }
  c.lineTo(width, s);
  c.fill();
  const n = laneCount(),
    C = ['#3f9fc4', '#3389b3', '#2875a1', '#1f628e', '#184f7a', '#123f66', '#0e3154'];
  c.fillStyle = C[0];
  c.fillRect(0, s, width, height);
  for (let i = 0; i < n; i++) {
    c.fillStyle = C[Math.round(((i + 1) * 6) / n)];
    c.fillRect(0, laneY(i) - laneGap() / 2, width, height);
  } // one band per lane
  c.fillStyle = '#d3b27a';
  c.beginPath();
  c.moveTo(0, height);
  for (let x = 0; x <= width; x += 4) {
    c.lineTo(x, height - 6 - 2.5 * Math.sin(x / 23) - 1.3 * Math.sin(x / 8));
  }
  c.lineTo(width, height);
  c.fill();
}

function drawBoss(b) {
  const x = b.x,
    y = bossDepth();
  prop(ctx, x - 76, (time * 8) & 1);
  ctx.save();
  shape(ctx, '#7a3f4e', poly(x - 60, y, x - 78, y - 16, x - 54, y - 9));
  shape(ctx, '#7a3f4e', poly(x - 60, y + 4, x - 78, y + 18, x - 54, y + 10));
  shape(ctx, '#c26a6f', (c) => {
    c.moveTo(x + 78, y + 2);
    c.quadraticCurveTo(x + 60, y - 13, x + 30, y - 13);
    c.lineTo(x - 50, y - 13);
    c.quadraticCurveTo(x - 72, y - 8, x - 72, y + 2);
    c.quadraticCurveTo(x - 60, y + 16, x - 30, y + 17);
    c.lineTo(x + 40, y + 17);
    c.quadraticCurveTo(x + 68, y + 14, x + 78, y + 2);
  });
  shape(ctx, '#93485a', (c) => {
    c.moveTo(x + 78, y + 2);
    c.quadraticCurveTo(x + 68, y + 14, x + 40, y + 17);
    c.lineTo(x - 30, y + 17);
    c.quadraticCurveTo(x - 60, y + 16, x - 72, y + 2);
    c.quadraticCurveTo(x, y + 8, x + 78, y + 2);
  });
  dot(ctx, x + 58, y - 2, 5, '#f3ead2');
  dot(ctx, x + 59.5, y - 1.5, 2.6, INK);
  shape(
    ctx,
    null,
    (c) => {
      c.moveTo(x + 52, y - 9);
      c.lineTo(x + 64, y - 6);
    },
    2,
  );
  shape(ctx, '#f3ead2', (c) => {
    for (let i = 0; i < 4; i++) {
      c.moveTo(x + 48 + i * 6, y + 6 - i * 0.6);
      c.lineTo(x + 54 + i * 6, y + 5.4 - i * 0.6);
      c.lineTo(x + 51 + i * 6, y + 11 - i);
    }
  });
  b.h.forEach((q, i) => {
    const p = hatchPosition(i);
    if (q.hp <= 0) {
      dot(ctx, p.x, p.y + 1, 6, INK);
      return;
    }
    shape(ctx, q.f > 0 ? '#fff' : '#7a3f4e', box(p.x - 10, p.y - 3, 20, 9, 2));
    if (q.open) {
      dot(ctx, p.x, p.y - 1, 5.5, '#ffd23f');
      dot(ctx, p.x, p.y - 1, 2.6, '#fff');
      for (const d of [-1, 1]) {
        shape(
          ctx,
          '#f3ead2',
          poly(p.x + d * 7, p.y - 2, p.x + d * 13, p.y - 9, p.x + d * 15, p.y - 7, p.x + d * 10, p.y),
        );
      }
    } else {
      shape(ctx, '#f3ead2', box(p.x - 8, p.y - 5, 16, 4, 2));
    }
    for (let j = 0; j < q.hp; j++) {
      dot(ctx, p.x - (q.hp - 1) * 2.5 + j * 5, p.y + 12, 1.5, '#ffd23f');
    }
  });
  ctx.restore();
}

const DISPLAY_FONT = "'Saira Stencil One','Arial Black',sans-serif";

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
  const s = surfaceY(),
    f = (time * 6) & 1,
    N = isNight();
  if (N) {
    ctx.fillStyle = '#04101fb8';
    ctx.fillRect(-4, -4, width + 8, height + 8);
    if (sonarTime * 170 < height * 1.2) {
      ctx.globalAlpha = 0.55 * (1 - sonarTime / 2.6);
      shape(ctx, null, (c) => c.arc(playerX, s, sonarTime * 170, 0, Math.PI), 1.5, '#a8f0d8');
      ctx.globalAlpha = 1;
    }
  }
  if (mode !== 'title') {
    if (boss) {
      drawBoss(boss);
    }
    fight.draw();
    for (const e of submarines) {
      ctx.globalAlpha = N ? e.lit : e.f > 0 ? 0.5 : 1;
      drawSprite(e.k, f, e.x, e.y, e.d);
      ctx.globalAlpha = 1;
    }
    for (const m of mines) {
      if (m.fuse != null && (time * 12) & 1) {
        dot(ctx, m.x, m.y, 12, '#e6394655');
      }
      drawSprite(m.k, m.fuse != null ? (time * 12) & 1 : (time * 3) & 1, m.x, m.y);
    }
    for (const d of charges) {
      if (d.size) {
        drawBarrel(d.x, d.y, d.size, time * 3);
      } else {
        drawSprite('charge', (time * 4) & 1, d.x, d.y);
      }
    }
    if (supplyBuoy && (supplyBuoy.t > 2 || (time * 8) & 1)) {
      drawSprite('buoy', 0, supplyBuoy.x, supplyBuoy.y);
    }
  }
  if (respawnTimer <= 0 && mode !== 'over' && !(mode === 'play' && invulnerableFor > 0 && (time * 9) & 1)) {
    const y = s + (reducedMotion ? 0 : Math.sin(time * 1.8) * 1.2);
    drawSprite('boat', 0, playerX, y, facing, clamp(playerVelocity * facing * -0.0006, -0.08, 0.08));
    if (gunner.charge > 0) {
      const beat = reducedMotion ? 0 : time;
      const swing = gunner.charge === 1 ? Math.sin(beat * 16) * 0.12 : 0;
      drawForming(ctx, playerX, s + 20, gunner.charge, beat, '#ffd23f');
      drawBarrel(playerX, s + 20, gunner.charge * 0.9, swing);
    }
  } else if (respawnTimer > 0 && respawnTimer < 1.7) {
    ctx.globalAlpha = clamp(respawnTimer / 1.2, 0, 1);
    drawSprite('boat', 0, playerX, s + (1.7 - respawnTimer) * 16, facing, 0.5 * (1.7 - respawnTimer));
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = N ? '#5fb0c955' : '#eafaff';
  ctx.beginPath();
  ctx.moveTo(0, s + 4);
  for (let x = 0; x <= width; x += 5) {
    ctx.lineTo(x, s + 2 + Math.sin(x / 9 + (reducedMotion ? 0 : time * 2)) * 1.3);
  }
  ctx.lineTo(width, s + 4);
  for (let x = width; x >= 0; x -= 5) {
    ctx.lineTo(x, s + 4 + Math.sin(x / 9 + (reducedMotion ? 0 : time * 2)) * 1.3);
  }
  ctx.fill();
  for (const b of blasts) {
    const p = 1 - b.t / 0.4,
      r = b.r * (0.6 + 0.5 * clamp(p, 0, 1));
    ctx.globalAlpha = clamp(b.t * 4, 0, 1);
    dot(ctx, b.x, b.y, r, '#ffd23f');
    dot(ctx, b.x, b.y, r * 0.65, '#fff6dd');
    shape(ctx, null, (c) => c.arc(b.x, b.y, r + 3, 0, TAU), 1.2, '#fff');
  }
  for (const b of particles) {
    ctx.globalAlpha = Math.min(1, b.t * 3);
    dot(ctx, b.x, b.y, b.r, b.c);
  }
  ctx.globalAlpha = 1;
  if (mode === 'play' || mode === 'pause') {
    // charges left and submarines to go
    const max = doubleTimer > 0 ? 6 : 4;
    for (let i = 0; i < max; i++) {
      shape(
        ctx,
        i < max - charges.filter(({ size }) => !size).length ? '#ffd23f' : '#0c223644',
        box(7 + i * 7, 7, 4.5, 8, 1.2),
        0.8,
      );
    }
    if (waveGoal) {
      ctx.font = `400 9px ${DISPLAY_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillStyle = N ? '#f3ead2' : INK;
      ctx.fillText(`Hundidos ${Math.min(sunkCount, waveGoal)} de ${waveGoal}`, width - 7, 14);
    }
    if (doubleTimer > 0) {
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(playerX - 12, s - 30, (24 * doubleTimer) / 12, 2);
    }
  }
  ctx.textAlign = 'center';
  ctx.font = `400 10px ${DISPLAY_FONT}`;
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
    drawBanner(banner[0], height * 0.52, 20, '#fff');
    drawBanner(banner[1], height * 0.52 + 16, 10.5, '#ffd23f');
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
    w = w2 ? clamp(215 * r, 228, 370) : 220,
    h = w2 ? 215 : clamp(220 / r, 250, 370),
    s = Math.min(b.width / w, b.height / h),
    k = s * Math.min(devicePixelRatio || 1, 2.5);
  if (backdrop && Math.abs(w - width) < 0.5 && Math.abs(h - height) < 0.5 && Math.abs(k - pixelRatio) < 0.01) {
    return;
  }
  const turned = backdrop && w2 !== isLandscape,
    fx = w / width;
  playerX = previousX = clamp(playerX * fx, 24, w - 24);
  submarines.forEach((e) => (e.x *= fx));
  width = w;
  height = h;
  pixelRatio = k;
  isLandscape = w2;
  submarines = submarines.filter((e) => e.l < laneCount());
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  canvas.style.width = width * s + 'px';
  canvas.style.height = height * s + 'px';
  renderSprites();
  paintBackdrop();
  if (turned) {
    mines = [];
    charges = [];
    supplyBuoy = null;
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
      playerX = clamp(playerX + dx, 24, width - 24);
    }
  },
  onTap: () => dropCharge(),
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
  fireKeys: ['ArrowDown'],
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
playerX = previousX = width / 2;
setMode('title');
new ResizeObserver(resize).observe(byId('viewport'));
requestAnimationFrame(frame);
