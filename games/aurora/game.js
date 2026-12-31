import { TAU, clamp, randomBetween } from '../../shared/math.js';
import { createArcade } from '../../shared/arcade.js';
import { drawForming } from '../../shared/gunner.js';
import { BOSSES } from './bosses.js';
import { SONG } from './song.js';
import { ART, CELL, INK, box, dot, shape } from './sprites.js';

const GRAZE_DISTANCE = 24;
const FLARE_CHARGE = 8;
const SCROLL = 44;
const MAX_SHOTS = 32;

const ENEMY_TYPES = {
  shard: { points: 30, colour: '#8fd3f2', health: 1, radius: 9 },
  spool: { points: 60, colour: '#f0a868', health: 2, radius: 11 },
  comet: { points: 80, colour: '#c08af5', health: 2, radius: 10 },
  pylon: { points: 90, colour: '#7fe3f2', health: 3, radius: 10 },
  dish: { points: 120, colour: '#dfe7f2', health: 5, radius: 14 },
};

let player = { x: 40, y: 160 };
let weapon = 1;
let charge = 0;
let flare = 0;
let shots = [];
let waves = [];
let bullets = [];
let enemies = [];
let trusses = [];
let lenses = [];
let script = [];
let clock = 0;
let nextSectorIn = 0;
let scrolled = 0;
let backdrop;
let curtains;

const arcade = createArcade({
  name: 'aurora',
  art: ART,
  cell: CELL,
  ink: INK,
  font: "'Michroma', 'Arial Black', sans-serif",
  sound: { wave: 'sine', volume: 0.09, noiseGain: 0.4, noiseCutoff: 1200 },
  heldPace: 0.27,
  extraLife: 5000,
  song: SONG,
  bestiary: [
    { sprite: 'shard', name: 'Esquirla', points: 30 },
    { sprite: 'spool', name: 'Bobina', points: 60 },
    { sprite: 'comet', name: 'Cometa', points: 80 },
    { sprite: 'pylon', name: 'Polo', points: 90 },
    { sprite: 'dish', name: 'Antena', points: 120 },
  ],
  texts: {
    pause: 'La luz se queda quieta.',
    over: 'Luz apagada',
    reached: (level) => `Llegaste al sector ${level}.`,
    accent: '#7fe3bd',
    fanfare: [392, 494, 587, 784],
  },
  hooks: { start, respawn, update, draw, paintBackdrop, move, resize },
});

const { audio } = arcade;
const difficulty = () => 1 + Math.min(arcade.level - 1, 12) * 0.06;

const fight = arcade.createFight({
  player: () => player,
  pace: difficulty,
  shoot: (x, y, angle, speed) => {
    if (bullets.length < 40) {
      bullets.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
    }
  },
  hurt: () => hit(),
  onDefeat: () => {
    bullets = [];
    nextSectorIn = 3;
    arcade.showBanner('Cielo encendido', 'Sector completado', 2.4);
  },
});

/* ---------- Sector script ---------- */

function row(time, y, count = 5) {
  return Array.from({ length: count }, (_, i) => ({ time: time + i * 0.32, kind: 'shard', y }));
}

/** Heights are fractions of the screen. Every sector ends with the collector. */
function writeScript(level) {
  const flip = level % 2 ? (y) => y : (y) => 1 - y;
  /** Two poles joined by a spark: break one of them or slip past the ends. */
  const pair = (time, centre) => [
    { time, kind: 'pylon', y: centre - 0.17, link: time },
    { time, kind: 'pylon', y: centre + 0.17, link: time },
  ];
  const veterans = [
    ...pair(10.6, flip(0.3)),
    { time: 14, kind: 'comet', y: flip(0.75) },
    { time: 28.6, kind: 'comet', y: flip(0.2) },
    { time: 29.4, kind: 'comet', y: flip(0.8) },
    ...pair(35, flip(0.66)),
    ...pair(43.4, 0.5),
    { time: 44.6, kind: 'comet', y: 0.5 },
  ].slice(0, 3 + level * 2);
  const events = [
    ...veterans,
    ...row(2, flip(0.28)),
    ...row(5, flip(0.7)),
    { time: 8.5, kind: 'dish', y: 0.5 },
    ...[0.25, 0.5, 0.75].map((y, i) => ({ time: 12 + i * 0.7, kind: 'spool', y: flip(y) })),
    ...[0.36, 0.64, 0.42, 0.6].map((gap, i) => ({ time: 16 + i * 3.4, kind: 'truss', gap: flip(gap) })),
    ...row(18, flip(0.62), 3),
    ...row(24.8, flip(0.4), 3),
    { time: 31.5, kind: 'dish', y: 0.27 },
    { time: 32.3, kind: 'dish', y: 0.73 },
    ...row(37, flip(0.5), 6),
    ...[0.2, 0.8, 0.35, 0.65].map((y, i) => ({ time: 40.5 + i * 0.8, kind: 'spool', y })),
    { time: 47, kind: 'boss' },
  ];
  return events.sort((a, b) => a.time - b.time);
}

function startSector() {
  clock = 0;
  script = writeScript(arcade.level);
  arcade.showBanner(`Sector ${arcade.level}`, arcade.level === 1 ? 'Roza las balas para brillar' : '');
}

function spawn({ kind, y, gap, link }) {
  const { width, height } = arcade;
  if (kind === 'truss') {
    trusses.push({ x: width + 20, gap: height * gap, opening: Math.max(84, height * 0.36) });
  } else if (kind === 'boss') {
    const boss = BOSSES[(arcade.level - 1) % BOSSES.length];
    fight.start(boss, Math.floor((arcade.level - 1) / BOSSES.length));
    arcade.showBanner(boss.name, boss.hint, 2.4);
    audio.tone(110, 82, 1, 'sawtooth', 0.05);
  } else {
    const { health } = ENEMY_TYPES[kind];
    enemies.push({
      kind,
      link,
      x: width + 20,
      y: height * y,
      baseY: height * y,
      age: 0,
      health,
      flash: 0,
      volley: 1.2,
    });
  }
}

function start() {
  player = { x: arcade.width * 0.2, y: arcade.height / 2 };
  weapon = 1;
  charge = flare = nextSectorIn = 0;
  shots = [];
  waves = [];
  bullets = [];
  enemies = [];
  trusses = [];
  lenses = [];
  fight.clear();
  startSector();
}

function respawn() {
  player = { x: arcade.width * 0.15, y: safeHeight() };
}

/** Looks for the closest gap, so that nobody comes back inside a truss. */
function safeHeight() {
  const next = trusses.find(({ x }) => x > 0 && x < arcade.width * 0.6);
  return next ? next.gap : arcade.height / 2;
}

function move(dx, dy) {
  player.x = clamp(player.x + dx, 16, arcade.width - 22);
  player.y = clamp(player.y + dy, 14, arcade.height - 14);
}

function resize(scaleX, scaleY) {
  for (const item of [player, ...enemies, ...shots, ...waves, ...bullets, ...lenses, ...trusses]) {
    item.x *= scaleX;
    item.y *= scaleY;
  }
  enemies.forEach((enemy) => (enemy.baseY *= scaleY));
  trusses.forEach((truss) => {
    truss.gap *= scaleY;
    truss.opening = Math.max(84, arcade.height * 0.36);
  });
}

/* ---------- Combat ---------- */

function shoot() {
  if (shots.length >= MAX_SHOTS) {
    return;
  }
  const angles = [
    [0, 0],
    [-0.13, 0, 0.13],
    [-0.2, -0.1, 0, 0.1, 0.2],
  ][weapon - 1];
  angles.forEach((angle, i) => {
    const y = player.y + (weapon === 1 ? i * 8 - 4 : 0);
    shots.push({ x: player.x + 16, y, angle });
  });
  audio.tone(1200, 620, 0.07, 'sine', 0.045);
}

/** The strong shot: a crest of light that opens as it goes and puts out every bullet it meets. */
function sendWave(strength) {
  waves.push({ x: player.x + 18, y: player.y, half: 8, strength, struck: new Set(), hasStruckBoss: false });
  arcade.burst(player.x + 16, player.y, '#7fe3bd', 8, 70);
  audio.tone(220, 1300, 0.45, 'sine', 0.08);
  audio.noise(0.25, 900);
}

function updateWaves(dt) {
  for (const wave of waves) {
    wave.x += 210 * dt;
    wave.half += (16 + wave.strength * 34 - wave.half) * Math.min(1, dt * 5);
    const isInside = ({ x, y }, margin) =>
      Math.abs(x - wave.x) < 9 + margin && Math.abs(y - wave.y) < wave.half + margin;
    bullets = bullets.filter((bullet) => {
      if (!isInside(bullet, 3)) {
        return true;
      }
      arcade.addScore(5);
      arcade.burst(bullet.x, bullet.y, '#7fe3bd', 3, 40);
      return false;
    });
    for (const enemy of enemies) {
      if (!enemy.isGone && !wave.struck.has(enemy) && isInside(enemy, ENEMY_TYPES[enemy.kind].radius)) {
        wave.struck.add(enemy);
        damage(enemy, Math.ceil(wave.strength * 4));
      }
    }
    // Light goes round the armour, but only once per wave.
    wave.hasStruckBoss ||= fight.blast(wave.x, wave.y, wave.half * 0.7, Math.ceil(wave.strength * (4 + weapon * 2)));
  }
  waves = waves.filter(({ x }) => x < arcade.width + 20);
}

function fireAt(x, y, angle, speed = 78) {
  if (bullets.length < 34) {
    bullets.push({ x, y, vx: Math.cos(angle) * speed * difficulty(), vy: Math.sin(angle) * speed * difficulty() });
  }
}

const angleToPlayer = (x, y) => Math.atan2(player.y - y, player.x - x);

function damage(enemy, amount) {
  enemy.health -= amount;
  enemy.flash = 0.08;
  if (enemy.health > 0) {
    audio.tone(380, 300, 0.05, 'triangle', 0.05);
    return;
  }
  const { points, colour } = ENEMY_TYPES[enemy.kind];
  enemy.isGone = true;
  arcade.addScore(points, points > 50 ? enemy.x : undefined, enemy.y);
  arcade.burst(enemy.x, enemy.y, colour, 12);
  audio.noise(0.2, 1500);
  if (enemy.kind === 'dish' && weapon < 3) {
    lenses.push({ x: enemy.x, y: enemy.y });
  }
}

function releaseFlare() {
  charge = 0;
  flare = 0.5;
  arcade.addScore(bullets.length * 10);
  bullets.forEach(({ x, y }) => arcade.burst(x, y, '#7fe3bd', 3, 40));
  bullets = [];
  enemies.forEach((enemy) => damage(enemy, 4));
  if (fight.boss) {
    fight.blast(fight.boss.x, fight.boss.y, 60, 5);
  }
  arcade.label('¡Destello!', player.x, player.y - 22);
  audio.tone(300, 1800, 0.6);
}

function hit() {
  if (arcade.hitPlayer(player.x, player.y, '#7fe3bd')) {
    bullets = [];
    fight.clearHazards();
    charge = 0;
    weapon = Math.max(1, weapon - 1);
  }
}

/* ---------- Simulation ---------- */

function updatePlayer(dt) {
  const due = arcade.pullTrigger(dt);
  if (!arcade.isAlive()) {
    return;
  }
  const [x, y] = arcade.direction();
  move(x * 125 * dt, y * 125 * dt);
  for (let i = 0; i < due.shots; i++) {
    shoot();
  }
  if (due.released) {
    sendWave(due.released);
  }
}

/** The spark between two poles rests for a moment every other beat. */
const isSparkOn = ({ age }) => age % 2.4 < 1.5;

const isOnSpark = (upper, lower) =>
  isSparkOn(upper) &&
  arcade.isVulnerable() &&
  Math.abs(player.x - upper.x) < 7 &&
  player.y > upper.y &&
  player.y < lower.y;

function updateEnemies(dt) {
  const { width, height } = arcade;
  const pace = difficulty();
  for (const enemy of enemies) {
    enemy.age += dt;
    enemy.flash -= dt;
    if (enemy.kind === 'shard') {
      enemy.x -= 82 * pace * dt;
      enemy.y = enemy.baseY + Math.sin(enemy.age * 2.6) * height * 0.09;
    } else if (enemy.kind === 'spool') {
      enemy.x -= 64 * pace * dt;
      enemy.y += clamp(player.y - enemy.y, -30, 30) * dt * pace;
    } else if (enemy.kind === 'pylon') {
      enemy.x -= 40 * pace * dt;
      const partner = enemies.find((other) => other !== enemy && other.link === enemy.link && !other.isGone);
      if (partner && enemy.y < partner.y && isOnSpark(enemy, partner)) {
        hit();
      }
    } else if (enemy.kind === 'comet') {
      // Waits on the right edge, measures the player and crosses the screen.
      if (enemy.age < 1.6) {
        enemy.x += (width - 26 - enemy.x) * Math.min(1, dt * 4);
        enemy.y += clamp(player.y - enemy.y, -52, 52) * dt * 1.6;
      } else if (enemy.age > 2.1) {
        enemy.x -= 230 * pace * dt;
      }
    } else {
      const isLeaving = enemy.age > 7;
      const target = isLeaving ? -40 : width * 0.76;
      enemy.x += clamp(target - enemy.x, -70, 70) * dt * 1.3;
      enemy.y = enemy.baseY + Math.sin(enemy.age) * 14;
      enemy.volley -= dt;
      if (enemy.volley <= 0 && !isLeaving && arcade.isAlive() && enemy.x > player.x + 30) {
        enemy.volley = 1.5 / pace;
        fireAt(enemy.x - 14, enemy.y, angleToPlayer(enemy.x, enemy.y));
      }
    }
    const { radius } = ENEMY_TYPES[enemy.kind];
    if (arcade.isVulnerable() && Math.hypot(enemy.x - player.x, enemy.y - player.y) < radius + 5) {
      damage(enemy, 9);
      hit();
    }
    enemy.isGone ||= enemy.x < -30;
  }
  enemies = enemies.filter(({ isGone }) => !isGone);
}

const isInTruss = ({ x, y }, margin) =>
  trusses.some((truss) => Math.abs(x - truss.x) < 9 + margin && Math.abs(y - truss.gap) > truss.opening / 2 - margin);

function updateTrusses(dt) {
  trusses.forEach((truss) => (truss.x -= SCROLL * difficulty() * dt));
  trusses = trusses.filter(({ x }) => x > -20);
  if (arcade.isVulnerable() && isInTruss(player, 4)) {
    hit();
  }
}

function updateShots(dt) {
  shots = shots.filter((shot) => {
    // Two steps per frame, so that fast shots never skip a target.
    for (let step = 0; step < 2; step++) {
      shot.x += Math.cos(shot.angle) * 165 * dt;
      shot.y += Math.sin(shot.angle) * 165 * dt;
      if (shot.x > arcade.width + 10 || isInTruss(shot, 0)) {
        return false;
      }
      const target = enemies.find(
        (enemy) => !enemy.isGone && Math.hypot(enemy.x - shot.x, enemy.y - shot.y) < ENEMY_TYPES[enemy.kind].radius + 2,
      );
      if (target) {
        damage(target, 1);
        return false;
      }
      if (fight.hit(shot)) {
        return false;
      }
    }
    return true;
  });
}

function updateBullets(dt) {
  let isHit = false;
  bullets = bullets.filter((bullet) => {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    const distance = Math.hypot(bullet.x - player.x, bullet.y - player.y);
    if (arcade.isVulnerable() && distance < 7) {
      isHit = true;
      return false;
    }
    if (arcade.isVulnerable() && distance < GRAZE_DISTANCE && !bullet.isGrazed) {
      bullet.isGrazed = true;
      charge++;
      arcade.addScore(10);
      arcade.burst(bullet.x, bullet.y, '#7fe3bd', 4, 40);
      audio.tone(700 + charge * 80, 900 + charge * 90, 0.09);
    }
    return bullet.x > -8 && bullet.x < arcade.width + 8 && bullet.y > -8 && bullet.y < arcade.height + 8;
  });
  if (isHit) {
    hit();
  } else if (charge >= FLARE_CHARGE) {
    releaseFlare();
  }
}

function updateLenses(dt) {
  lenses = lenses.filter((lens) => {
    lens.x -= 34 * dt;
    if (arcade.isAlive() && Math.hypot(lens.x - player.x, lens.y - player.y) < 20) {
      weapon = Math.min(3, weapon + 1);
      arcade.addScore(50);
      arcade.label(weapon === 3 ? 'Haz máximo' : 'Haz triple', player.x, player.y - 20);
      audio.tone(520, 1400, 0.3);
      return false;
    }
    return lens.x > -10;
  });
}

function update(dt) {
  flare -= dt;
  scrolled += dt * SCROLL;
  updatePlayer(dt);
  if (nextSectorIn > 0) {
    nextSectorIn -= dt;
    if (nextSectorIn <= 0) {
      arcade.setLevel(arcade.level + 1);
      startSector();
    }
  } else if (!fight.boss) {
    clock += dt;
    while (script.length && script[0].time <= clock) {
      spawn(script.shift());
    }
  }
  updateEnemies(dt);
  updateTrusses(dt);
  fight.update(dt);
  arcade.setTense(Boolean(fight.boss));
  updateShots(dt);
  updateWaves(dt);
  updateBullets(dt);
  updateLenses(dt);
}

/* ---------- Rendering ---------- */

function paintBackdrop() {
  const { width, height } = arcade;
  backdrop = arcade.createLayer((pen) => {
    const sky = pen.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#081530');
    sky.addColorStop(0.65, '#10295a');
    sky.addColorStop(1, '#2c5f94');
    pen.fillStyle = sky;
    pen.fillRect(0, 0, width, height);
    for (let i = 0; i < 46; i++) {
      dot(pen, (i * 71.3) % width, (i * i * 9.7) % (height * 0.8), i % 7 ? 0.5 : 0.9, '#ffffff66');
    }
    const horizon = pen.createLinearGradient(0, height - 26, 0, height);
    horizon.addColorStop(0, '#7fd0f000');
    horizon.addColorStop(1, '#a9e6ff99');
    pen.fillStyle = horizon;
    pen.fillRect(0, height - 26, width, 26);
  });
  // The curtains repeat every screen width, so they can scroll forever.
  curtains = ['#3fe0a8', '#8a6bf0'].map((colour, layer) =>
    arcade.createLayer((pen) => {
      for (let x = 0; x < width; x += 2) {
        const turn = (x / width) * TAU;
        const top = height * (0.12 + layer * 0.12) + Math.sin(turn * 2 + layer * 2) * 20 + Math.sin(turn * 3) * 9;
        const length = height * (0.42 + 0.1 * Math.sin(turn * 5 + layer));
        const light = pen.createLinearGradient(0, top, 0, top + length);
        const strength = 0.19 + 0.1 * Math.sin(turn * 9 + layer * 3);
        const alpha = Math.round(strength * 255)
          .toString(16)
          .padStart(2, '0');
        light.addColorStop(0, `${colour}00`);
        light.addColorStop(0.75, colour + alpha);
        light.addColorStop(1, `${colour}00`);
        pen.fillStyle = light;
        pen.fillRect(x, top, 2, length);
      }
    }),
  );
}

function drawBackdrop() {
  arcade.drawLayer(backdrop);
  curtains.forEach((layer, i) => {
    const offset = arcade.reducedMotion ? 0 : (scrolled * (0.25 + i * 0.2)) % arcade.width;
    arcade.drawLayer(layer, -offset);
    arcade.drawLayer(layer, arcade.width - offset);
  });
}

function drawTruss({ x, gap, opening }) {
  const { ctx, height } = arcade;
  for (const [from, to] of [
    [-8, gap - opening / 2],
    [gap + opening / 2, height + 8],
  ]) {
    shape(ctx, '#33415f', box(x - 9, from, 18, to - from, 2));
    for (let y = from + 2; y < to - 4; y += 14) {
      const end = Math.min(y + 14, to - 2);
      shape(
        ctx,
        null,
        (pen) => {
          pen.moveTo(x - 6, y);
          pen.lineTo(x + 6, end);
          pen.moveTo(x + 6, y);
          pen.lineTo(x - 6, end);
        },
        1.4,
        '#7c8aa6',
      );
    }
    const tip = from < 0 ? to : from;
    shape(ctx, '#ffb84d', box(x - 11, tip - 3, 22, 6, 2));
  }
}

function drawPlayer() {
  if (arcade.isPlayerVisible()) {
    arcade.sprite('glider', player.x, player.y, { frame: arcade.time * 14 });
  }
}

/** One light per grazed bullet; a full row releases the flare. */
function drawCharge() {
  const { ctx, height } = arcade;
  for (let i = 0; i < FLARE_CHARGE; i++) {
    shape(ctx, i < charge ? '#7fe3bd' : '#ffffff2e', box(10 + i * 11, height - 14, 8, 5, 2), 1);
  }
}

function drawSparks() {
  const { ctx } = arcade;
  for (const upper of enemies.filter(({ kind }) => kind === 'pylon')) {
    const lower = enemies.find((other) => other.link === upper.link && other.y > upper.y);
    if (!lower) {
      continue;
    }
    if (!isSparkOn(upper)) {
      shape(ctx, null, (pen) => (pen.moveTo(upper.x, upper.y), pen.lineTo(lower.x, lower.y)), 1, '#7fe3f255');
      continue;
    }
    const trace = (pen) => {
      pen.moveTo(upper.x, upper.y);
      for (let y = upper.y + 9; y < lower.y; y += 9) {
        pen.lineTo(upper.x + randomBetween(-4, 4), y);
      }
      pen.lineTo(lower.x, lower.y);
    };
    shape(ctx, null, trace, 6, '#ff4d8d66');
    shape(ctx, null, trace, 1.8, '#ffe3ee');
  }
}

/** A crest with its hollow side behind. */
function drawCrest(x, y, half, depth) {
  const { ctx } = arcade;
  const crest = (scale) => (pen) => {
    pen.moveTo(x - depth, y - half * scale);
    pen.quadraticCurveTo(x + depth * 1.6, y, x - depth, y + half * scale);
    pen.quadraticCurveTo(x + depth * 0.3, y, x - depth, y - half * scale);
  };
  shape(ctx, null, crest(1), 7, '#7fe3bd55');
  shape(ctx, '#7fe3bd', crest(1), 0.01, '#7fe3bd');
  shape(ctx, '#fff', crest(0.72), 0.01, '#fff');
}

function drawWaveForming() {
  const strength = arcade.charge();
  if (strength > 0) {
    const beat = arcade.reducedMotion ? 0 : arcade.time;
    const pulse = strength === 1 ? Math.sin(beat * 20) * 1.2 : 0;
    drawForming(arcade.ctx, player.x + 24, player.y, strength, beat, '#7fe3bd');
    drawCrest(player.x + 24, player.y, 4 + strength * 14 + pulse, 3 + strength * 5);
  }
}

function draw() {
  const { ctx, time } = arcade;
  drawBackdrop();
  if (arcade.mode === 'title') {
    return;
  }
  trusses.forEach(drawTruss);
  lenses.forEach(({ x, y }) => arcade.sprite('lens', x, y, { size: 1 + Math.sin(time * 6) * 0.08 }));
  drawSparks();
  fight.draw();
  for (const { kind, x, y, age, flash } of enemies) {
    const angle = kind === 'shard' ? Math.sin(age * 2.6) * 0.5 : kind === 'spool' ? -age * 5 : 0;
    arcade.sprite(kind, x, y, { frame: time * 4, angle, flash: flash > 0 });
  }
  shots.forEach(({ x, y, angle }) => arcade.sprite('beam', x, y, { angle }));
  waves.forEach(({ x, y, half }) => drawCrest(x, y, half, 7 + half * 0.16));
  drawPlayer();
  if (arcade.isPlayerVisible()) {
    drawWaveForming();
  }
  bullets.forEach(({ x, y }) => arcade.sprite('bullet', x, y));
  drawCharge();
  if (flare > 0) {
    ctx.globalAlpha = flare;
    dot(ctx, player.x, player.y, (0.5 - flare) * 700, '#7fe3bd55', 3, '#eafff6');
    ctx.globalAlpha = 1;
  }
}

arcade.run();
