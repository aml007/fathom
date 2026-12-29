import { TAU, clamp, pick, randomBetween } from '../../shared/math.js';
import { createArcade } from '../../shared/arcade.js';
import { ART, CELL, INK, box, dot, poly, shape } from './sprites.js';

const ECHO_DELAY = 0.85;
const FLARE_CHARGE = 8;
const SCROLL = 44;

const ENEMY_TYPES = {
  shard: { points: 30, colour: '#8fd3f2', health: 1, radius: 9 },
  spool: { points: 60, colour: '#f0a868', health: 2, radius: 11 },
  dish: { points: 120, colour: '#dfe7f2', health: 5, radius: 14 },
};

let player = { x: 40, y: 160 };
let trail = [];
let weapon = 1;
let charge = 0;
let flare = 0;
let cooldown = 0;
let shots = [];
let bullets = [];
let enemies = [];
let trusses = [];
let lenses = [];
let boss = null;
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
  extraLife: 5000,
  bestiary: [
    { sprite: 'shard', name: 'Esquirla', points: 30 },
    { sprite: 'spool', name: 'Bobina', points: 60 },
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

/* ---------- Sector script ---------- */

function row(time, y, count = 5) {
  return Array.from({ length: count }, (_, i) => ({ time: time + i * 0.32, kind: 'shard', y }));
}

/** Heights are fractions of the screen. Every sector ends with the collector. */
function writeScript(level) {
  const flip = level % 2 ? (y) => y : (y) => 1 - y;
  const events = [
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
  arcade.showBanner(`Sector ${arcade.level}`, arcade.level === 1 ? 'Tu eco también dispara' : '');
}

function spawn({ kind, y, gap }) {
  const { width, height } = arcade;
  if (kind === 'truss') {
    trusses.push({ x: width + 20, gap: height * gap, opening: Math.max(84, height * 0.36) });
  } else if (kind === 'boss') {
    const health = 40 + arcade.level * 8;
    boss = { x: width + 60, y: height / 2, clock: 0, health, maxHealth: health, volley: 2.5, flash: 0 };
    boss.panels = Array.from({ length: 4 }, () => ({ health: 7, flash: 0 }));
    arcade.showBanner('El Recolector', 'Rompe sus paneles o cuélate entre ellos');
    audio.tone(110, 82, 1, 'sawtooth', 0.05);
  } else {
    const { health } = ENEMY_TYPES[kind];
    enemies.push({ kind, x: width + 20, y: height * y, baseY: height * y, age: 0, health, flash: 0, volley: 1.2 });
  }
}

function start() {
  player = { x: arcade.width * 0.2, y: arcade.height / 2 };
  trail = [];
  weapon = 1;
  charge = flare = cooldown = nextSectorIn = 0;
  shots = [];
  bullets = [];
  enemies = [];
  trusses = [];
  lenses = [];
  boss = null;
  startSector();
}

function respawn() {
  player = { x: arcade.width * 0.15, y: safeHeight() };
  trail = [];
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
  for (const item of [player, ...enemies, ...shots, ...bullets, ...lenses, ...trusses, ...trail]) {
    item.x *= scaleX;
    item.y *= scaleY;
  }
  enemies.forEach((enemy) => (enemy.baseY *= scaleY));
  trusses.forEach((truss) => {
    truss.gap *= scaleY;
    truss.opening = Math.max(84, arcade.height * 0.36);
  });
  if (boss) {
    boss.y = arcade.height / 2;
  }
}

/* ---------- Combat ---------- */

/** The echo is where the player was a moment ago. */
function echoPosition() {
  const past = trail.find(({ time }) => time >= arcade.time - ECHO_DELAY);
  return trail.length && arcade.time - trail[0].time >= ECHO_DELAY * 0.9 ? past : null;
}

function shoot() {
  if (cooldown > 0) {
    return;
  }
  cooldown = 0.18;
  const angles = [[0], [0, 0], [-0.13, 0, 0.13]][weapon - 1];
  angles.forEach((angle, i) => {
    const y = player.y + (weapon === 2 ? i * 8 - 4 : 0);
    shots.push({ x: player.x + 16, y, angle });
  });
  const echo = echoPosition();
  if (echo) {
    shots.push({ x: echo.x + 16, y: echo.y, angle: 0 });
  }
  audio.tone(1200, 620, 0.07, 'sine', 0.045);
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
  if (boss) {
    damageBoss(5);
  }
  arcade.label('¡Destello!', player.x, player.y - 22);
  audio.tone(300, 1800, 0.6);
}

function hit() {
  if (arcade.hitPlayer(player.x, player.y, '#7fe3bd')) {
    bullets = [];
    charge = 0;
    weapon = Math.max(1, weapon - 1);
  }
}

/* ---------- Boss ---------- */

const panelAngle = (index) => boss.clock * 0.7 + (index * TAU) / 4;
const panelPosition = (index) => [boss.x + Math.cos(panelAngle(index)) * 34, boss.y + Math.sin(panelAngle(index)) * 34];

function damageBoss(amount) {
  boss.health -= amount;
  boss.flash = 0.08;
  audio.tone(300, 220, 0.06, 'triangle', 0.06);
  if (boss.health > 0) {
    return;
  }
  const { x, y } = boss;
  boss = null;
  bullets = [];
  arcade.addScore(2500 + arcade.level * 500, x, y);
  for (let i = 0; i < 6; i++) {
    arcade.burst(x + randomBetween(-34, 34), y + randomBetween(-34, 34), pick(['#ffb84d', '#7fe3bd']), 16, 140);
  }
  arcade.shake(0.5);
  audio.noise(1.3, 900);
  nextSectorIn = 3;
  arcade.showBanner('Cielo encendido', 'Sector completado', 2.4);
}

function updateBoss(dt) {
  const { width, height } = arcade;
  boss.clock += dt;
  boss.flash -= dt;
  boss.panels.forEach((panel) => (panel.flash -= dt));
  boss.x += (width - 62 - boss.x) * Math.min(1, dt * 1.2);
  boss.y = height / 2 + Math.sin(boss.clock * 0.6) * (height / 2 - 66);
  boss.volley -= dt;
  if (boss.volley > 0 || !arcade.isAlive()) {
    return;
  }
  boss.shotCount = (boss.shotCount ?? 0) + 1;
  boss.volley = 1.7 / difficulty();
  if (boss.shotCount % 3) {
    const aim = angleToPlayer(boss.x, boss.y);
    [-0.28, 0, 0.28].forEach((spread) => fireAt(boss.x - 12, boss.y, aim + spread));
  } else {
    for (let i = 0; i < 9; i++) {
      fireAt(boss.x, boss.y, Math.PI - 1.1 + i * 0.275, 60);
    }
  }
}

/** Returns true when the shot is spent. */
function hitBoss({ x, y }) {
  const index = boss.panels.findIndex((panel, i) => {
    const [panelX, panelY] = panelPosition(i);
    return panel.health > 0 && Math.hypot(x - panelX, y - panelY) < 13;
  });
  if (index >= 0) {
    const panel = boss.panels[index];
    panel.health--;
    panel.flash = 0.08;
    if (panel.health === 0) {
      const [panelX, panelY] = panelPosition(index);
      arcade.addScore(250, panelX, panelY);
      arcade.burst(panelX, panelY, '#5f7fd0', 16);
      audio.noise(0.4, 1200);
    }
    return true;
  }
  if (Math.hypot(x - boss.x, y - boss.y) < 18) {
    damageBoss(1);
    return true;
  }
  return false;
}

/* ---------- Simulation ---------- */

function updatePlayer(dt) {
  if (!arcade.isAlive()) {
    return;
  }
  const [x, y] = arcade.direction();
  move(x * 125 * dt, y * 125 * dt);
  trail.push({ x: player.x, y: player.y, time: arcade.time });
  trail = trail.filter(({ time }) => time > arcade.time - ECHO_DELAY - 0.1);
  if (arcade.isFiring()) {
    shoot();
  }
}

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
      if (boss && hitBoss(shot)) {
        return false;
      }
    }
    return true;
  });
}

function updateBullets(dt) {
  const echo = arcade.isAlive() ? echoPosition() : null;
  let isHit = false;
  bullets = bullets.filter((bullet) => {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    if (echo && Math.hypot(bullet.x - echo.x, bullet.y - echo.y) < 13) {
      charge++;
      arcade.burst(bullet.x, bullet.y, '#7fe3bd', 4, 40);
      audio.tone(700 + charge * 80, 900 + charge * 90, 0.09);
      return false;
    }
    if (arcade.isVulnerable() && Math.hypot(bullet.x - player.x, bullet.y - player.y) < 7) {
      isHit = true;
      return false;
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
      arcade.label(weapon === 3 ? 'Haz triple' : 'Haz doble', player.x, player.y - 20);
      audio.tone(520, 1400, 0.3);
      return false;
    }
    return lens.x > -10;
  });
}

function update(dt) {
  cooldown -= dt;
  flare -= dt;
  scrolled += dt * SCROLL;
  updatePlayer(dt);
  if (nextSectorIn > 0) {
    nextSectorIn -= dt;
    if (nextSectorIn <= 0) {
      arcade.setLevel(arcade.level + 1);
      startSector();
    }
  } else if (!boss) {
    clock += dt;
    while (script.length && script[0].time <= clock) {
      spawn(script.shift());
    }
  }
  updateEnemies(dt);
  updateTrusses(dt);
  if (boss) {
    updateBoss(dt);
  }
  updateShots(dt);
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

function drawBoss() {
  const { ctx } = arcade;
  const { x, y, flash, health, maxHealth, panels } = boss;
  panels.forEach((panel, i) => {
    if (panel.health <= 0) {
      return;
    }
    const [panelX, panelY] = panelPosition(i);
    ctx.save();
    ctx.translate(panelX, panelY);
    ctx.rotate(panelAngle(i));
    shape(ctx, '#7c8aa6', box(-26, -2, 16, 4, 1));
    shape(ctx, panel.flash > 0 ? '#fff' : '#3553a8', box(-9, -16, 18, 32, 2), 1.4);
    for (let line = -1; line <= 1; line++) {
      shape(ctx, '#7fa0f0', box(-7, line * 9 - 3, 14, 5, 0.5));
    }
    ctx.restore();
  });
  const petals = Array.from({ length: 16 }, (_, i) => {
    const angle = (i * TAU) / 16 - boss.clock * 0.4;
    const radius = i % 2 ? 15 : 20;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });
  shape(ctx, '#5b6885', poly(...petals.flat()));
  dot(ctx, x, y, 14, flash > 0 ? '#fff' : '#dfe7f2');
  dot(ctx, x, y, 10, INK);
  dot(ctx, x - 2, y, 6.5 + Math.sin(boss.clock * 6), '#ffb84d');
  dot(ctx, x - 3, y, 2.6, '#fff');
  ctx.fillStyle = '#33415f';
  ctx.fillRect(arcade.width / 2 - 45, 8, 90, 4);
  ctx.fillStyle = '#ffb84d';
  ctx.fillRect(arcade.width / 2 - 45, 8, (90 * health) / maxHealth, 4);
}

function drawPlayer() {
  const { ctx, time } = arcade;
  if (!arcade.isPlayerVisible()) {
    return;
  }
  const echo = arcade.mode === 'play' || arcade.mode === 'pause' ? echoPosition() : null;
  if (echo) {
    shape(
      ctx,
      null,
      (pen) => trail.forEach(({ x, y }, i) => pen[i ? 'lineTo' : 'moveTo'](x - 10, y)),
      1.2,
      '#7fe3bd55',
    );
    arcade.sprite('echo', echo.x, echo.y);
    shape(
      ctx,
      null,
      (pen) => pen.arc(echo.x, echo.y, 16, -Math.PI / 2, -Math.PI / 2 + (TAU * charge) / FLARE_CHARGE),
      2,
      '#eafff6',
    );
  }
  arcade.sprite('glider', player.x, player.y, { frame: time * 14 });
}

function draw() {
  const { ctx, time } = arcade;
  drawBackdrop();
  if (arcade.mode === 'title') {
    return;
  }
  trusses.forEach(drawTruss);
  lenses.forEach(({ x, y }) => arcade.sprite('lens', x, y, { size: 1 + Math.sin(time * 6) * 0.08 }));
  if (boss) {
    drawBoss();
  }
  for (const { kind, x, y, age, flash } of enemies) {
    const angle = kind === 'shard' ? Math.sin(age * 2.6) * 0.5 : kind === 'spool' ? -age * 5 : 0;
    arcade.sprite(kind, x, y, { frame: time * 4, angle, flash: flash > 0 });
  }
  shots.forEach(({ x, y, angle }) => arcade.sprite('beam', x, y, { angle }));
  drawPlayer();
  bullets.forEach(({ x, y }) => arcade.sprite('bullet', x, y));
  if (flare > 0) {
    ctx.globalAlpha = flare;
    dot(ctx, player.x, player.y, (0.5 - flare) * 700, '#7fe3bd55', 3, '#eafff6');
    ctx.globalAlpha = 1;
  }
}

arcade.run();
