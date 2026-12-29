import { TAU, clamp, pick, randomBetween } from '../../shared/math.js';
import { createArcade } from '../../shared/arcade.js';
import { ART, CELL, INK, box, dot, poly, shape } from './sprites.js';

const SCROLL = 34;
const MAX_WEAPON = 4;
const TURRET = { points: 120, health: 5, radius: 11 };
const TURRET_OFFSETS = [-46, 2, 46];
const HULL = { width: 84, length: 176 };

const ENEMY_TYPES = {
  dart: { points: 30, colour: '#c7ced8', health: 1, radius: 10 },
  hunter: { points: 70, colour: '#8d99ab', health: 3, radius: 14 },
  mine: { points: 90, colour: '#ffd84a', health: 4, radius: 13 },
};

let player = { x: 110, y: 260 };
let weapon = 1;
let cooldown = 0;
let shots = [];
let bullets = [];
let enemies = [];
let warships = [];
let flagship = null;
let script = [];
let clock = 0;
let nextFrontIn = 0;
let scrolled = 0;
let ground;
let dust;
let hull;

const arcade = createArcade({
  name: 'firing-line',
  art: ART,
  cell: CELL,
  ink: INK,
  font: "'Black Ops One', 'Arial Black', sans-serif",
  sound: { wave: 'square', volume: 0.05, noiseGain: 0.5, noiseCutoff: 1000 },
  extraLife: 6000,
  bestiary: [
    { sprite: 'dart', name: 'Dardo', points: 30 },
    { sprite: 'hunter', name: 'Cazador', points: 70 },
    { sprite: 'mine', name: 'Mina', points: 90 },
    { sprite: 'turret', name: 'Torreta', points: 120 },
  ],
  texts: {
    pause: 'La flota mantiene la distancia.',
    over: 'Caza derribado',
    reached: (level) => `Llegaste al frente ${level}.`,
    accent: '#5fe0d0',
    fanfare: [294, 294, 392, 587],
  },
  hooks: { start, respawn, update, draw, paintBackdrop, move, resize },
});

const { audio } = arcade;
const difficulty = () => 1 + Math.min(arcade.level - 1, 12) * 0.06;

/* ---------- Front script ---------- */

/** Darts arrive in a V. Positions are fractions of the screen. */
function squadron(time, x, side) {
  return [0, 1, 1, 2, 2].map((rank, i) => ({
    time: time + rank * 0.28,
    kind: 'dart',
    x: x + (i % 2 ? -1 : 1) * rank * 0.1,
    side,
  }));
}

/** One warship at a time, always leaving a free lane on the other side. */
function writeScript(level) {
  const flip = level % 2 ? (x) => x : (x) => 1 - x;
  const side = level % 2 ? 1 : -1;
  return [
    ...squadron(1.8, flip(0.68), side),
    { time: 5, kind: 'warship', x: flip(0.28) },
    ...squadron(8, flip(0.72), -side),
    { time: 13.5, kind: 'hunter', x: flip(0.3) },
    { time: 14.3, kind: 'hunter', x: flip(0.7) },
    { time: 17, kind: 'warship', x: flip(0.72) },
    { time: 20, kind: 'mine', x: flip(0.26) },
    ...squadron(25.5, flip(0.32), side),
    { time: 29, kind: 'warship', x: flip(0.3) },
    { time: 31.5, kind: 'hunter', x: flip(0.74) },
    { time: 35, kind: 'mine', x: flip(0.74) },
    ...[0.2, 0.5, 0.8].map((x, i) => ({ time: 39.5 + i * 0.7, kind: 'hunter', x: flip(x) })),
    ...squadron(43.5, 0.5, side),
    { time: 50, kind: 'flagship' },
  ].sort((a, b) => a.time - b.time);
}

function startFront() {
  clock = 0;
  script = writeScript(arcade.level);
  arcade.showBanner(`Frente ${arcade.level}`, arcade.level === 1 ? 'Desarma los acorazados' : '');
}

function spawn({ kind, x, side }) {
  const { width } = arcade;
  if (kind === 'warship') {
    const turrets = TURRET_OFFSETS.map((offset, i) => ({
      offset,
      health: TURRET.health,
      flash: 0,
      volley: 1.4 + i * 0.5,
    }));
    warships.push({ x: clamp(width * x, 46, width - 46), y: -HULL.length / 2, turrets, isDisarmed: false });
  } else if (kind === 'flagship') {
    const health = 30 + arcade.level * 6;
    flagship = { x: width / 2, y: -60, clock: 0, health, maxHealth: health, flash: 0, volley: 2.4, count: 0 };
    flagship.turrets = [-52, 0, 52].map((offset) => ({ offset, health: 9, flash: 0 }));
    arcade.showBanner('El Bastión', 'Destruye sus tres torretas');
    audio.tone(98, 73, 1.1, 'sawtooth', 0.05);
  } else {
    const { health } = ENEMY_TYPES[kind];
    enemies.push({ kind, side, x: width * x, baseX: width * x, y: -22, age: 0, health, flash: 0, volley: 1 });
  }
}

function start() {
  weapon = 1;
  cooldown = nextFrontIn = 0;
  shots = [];
  bullets = [];
  enemies = [];
  warships = [];
  flagship = null;
  respawn();
  startFront();
}

function respawn() {
  player = { x: arcade.width / 2, y: arcade.height - 46 };
}

function move(dx, dy) {
  player.x = clamp(player.x + dx, 18, arcade.width - 18);
  player.y = clamp(player.y + dy, 40, arcade.height - 20);
}

function resize(scaleX, scaleY) {
  for (const item of [player, ...enemies, ...shots, ...bullets, ...warships]) {
    item.x *= scaleX;
    item.y *= scaleY;
  }
  enemies.forEach((enemy) => (enemy.baseX *= scaleX));
  move(0, 0);
}

/* ---------- Combat ---------- */

function shoot() {
  if (cooldown > 0) {
    return;
  }
  cooldown = 0.17;
  const patterns = [
    [[0, 0]],
    [
      [-5, 0],
      [5, 0],
    ],
    [
      [-8, -0.14],
      [0, 0],
      [8, 0.14],
    ],
    [
      [-12, -0.24],
      [-5, 0],
      [5, 0],
      [12, 0.24],
    ],
  ];
  for (const [offset, angle] of patterns[weapon - 1]) {
    shots.push({ x: player.x + offset, y: player.y - 16, angle });
  }
  audio.tone(760, 300, 0.08, 'square', 0.025);
}

function fireAt(x, y, angle, speed = 80) {
  if (bullets.length < 34) {
    bullets.push({ x, y, vx: Math.cos(angle) * speed * difficulty(), vy: Math.sin(angle) * speed * difficulty() });
  }
}

const angleToPlayer = (x, y) => Math.atan2(player.y - y, player.x - x);

function damage(enemy, amount = 1) {
  enemy.health -= amount;
  enemy.flash = 0.08;
  if (enemy.health > 0) {
    audio.tone(320, 240, 0.05, 'triangle', 0.05);
    return;
  }
  const { points, colour } = ENEMY_TYPES[enemy.kind];
  enemy.isGone = true;
  arcade.addScore(points, points > 50 ? enemy.x : undefined, enemy.y);
  arcade.burst(enemy.x, enemy.y, colour, 13);
  audio.noise(0.22, 1100);
}

function hit() {
  if (arcade.hitPlayer(player.x, player.y, '#5fe0d0')) {
    bullets = [];
    weapon = Math.max(1, weapon - 1);
  }
}

const turretPosition = (warship, { offset }) => [warship.x, warship.y + offset];

function damageTurret(warship, turret) {
  const [x, y] = turretPosition(warship, turret);
  turret.health--;
  turret.flash = 0.08;
  audio.tone(320, 240, 0.05, 'triangle', 0.05);
  if (turret.health > 0) {
    return;
  }
  arcade.addScore(TURRET.points, x, y);
  arcade.burst(x, y, '#ff8a3c', 16);
  audio.noise(0.35, 900);
  if (warship.turrets.every(({ health }) => health <= 0)) {
    disarm(warship);
  }
}

/** A fully disarmed warship gives up its energy: a better weapon, or points. */
function disarm(warship) {
  warship.isDisarmed = true;
  arcade.addScore(500);
  audio.tone(392, 784, 0.3, 'triangle', 0.08);
  if (weapon < MAX_WEAPON) {
    weapon++;
    arcade.showBanner('Arma mejorada', 'Acorazado fuera de combate', 1.5);
  } else {
    arcade.addScore(1000, warship.x, warship.y);
  }
}

/* ---------- Flagship ---------- */

const hasTurrets = () => flagship.turrets.some(({ health }) => health > 0);

function updateFlagship(dt) {
  const { width } = arcade;
  flagship.clock += dt;
  flagship.flash -= dt;
  flagship.turrets.forEach((turret) => (turret.flash -= dt));
  flagship.y += ((arcade.isLandscape ? 44 : 62) - flagship.y) * Math.min(1, dt * 1.1);
  flagship.x = width / 2 + Math.sin(flagship.clock * 0.55) * (width / 2 - 92);
  flagship.volley -= dt;
  if (flagship.volley > 0 || !arcade.isAlive()) {
    return;
  }
  flagship.count++;
  if (hasTurrets()) {
    flagship.volley = 0.85 / difficulty();
    const working = flagship.turrets.filter(({ health }) => health > 0);
    const { offset } = working[flagship.count % working.length];
    fireAt(flagship.x + offset, flagship.y + 16, angleToPlayer(flagship.x + offset, flagship.y + 16));
  } else {
    flagship.volley = 1.5 / difficulty();
    const phase = flagship.count % 2 ? 0 : 0.17;
    for (let i = 0; i < 8; i++) {
      fireAt(flagship.x, flagship.y + 14, 0.35 + phase + i * 0.34, 64);
    }
  }
}

/** Returns true when the shot is spent. */
function hitFlagship({ x, y }) {
  const turret = flagship.turrets.find(
    ({ offset, health }) => health > 0 && Math.hypot(x - flagship.x - offset, y - flagship.y - 13) < 10,
  );
  if (turret) {
    turret.health--;
    turret.flash = 0.08;
    if (turret.health === 0) {
      arcade.addScore(300, flagship.x + turret.offset, flagship.y + 24);
      arcade.burst(flagship.x + turret.offset, flagship.y + 13, '#ff8a3c', 18);
      audio.noise(0.4, 1000);
    }
    return true;
  }
  if (Math.hypot((x - flagship.x) / 4, y - flagship.y) > 20) {
    return false;
  }
  if (hasTurrets()) {
    return true;
  }
  flagship.health--;
  flagship.flash = 0.08;
  audio.tone(260, 190, 0.05, 'triangle', 0.06);
  if (flagship.health <= 0) {
    sinkFlagship();
  }
  return true;
}

function sinkFlagship() {
  const { x, y } = flagship;
  flagship = null;
  bullets = [];
  arcade.addScore(2500 + arcade.level * 500, x, y);
  for (let i = 0; i < 7; i++) {
    arcade.burst(x + randomBetween(-56, 56), y + randomBetween(-14, 14), pick(['#ffd84a', '#ff8a3c']), 15, 130);
  }
  arcade.shake(0.5);
  audio.noise(1.3, 700);
  nextFrontIn = 3;
  arcade.showBanner('Línea rota', 'Frente completado', 2.4);
}

/* ---------- Simulation ---------- */

function updatePlayer(dt) {
  if (!arcade.isAlive()) {
    return;
  }
  const [x, y] = arcade.direction();
  move(x * 135 * dt, y * 135 * dt);
  if (arcade.isFiring()) {
    shoot();
  }
}

const behaviours = {
  dart(enemy, dt, pace) {
    enemy.y += 78 * pace * dt;
    enemy.x = enemy.baseX + Math.sin(enemy.age * 1.9) * enemy.side * arcade.width * 0.13;
  },
  hunter(enemy, dt, pace) {
    enemy.y += (enemy.age < 1.6 ? 62 : 40) * pace * dt;
    enemy.x += clamp(player.x - enemy.x, -34, 34) * dt;
    if (enemy.volley <= 0 && enemy.y < player.y - 50) {
      enemy.volley = 1.7 / pace;
      fireAt(enemy.x, enemy.y + 13, Math.PI / 2, 105);
    }
  },
  mine(enemy, dt, pace) {
    enemy.y += 30 * pace * dt;
    enemy.x = enemy.baseX + Math.sin(enemy.age * 0.9) * 22;
    if (enemy.volley <= -1) {
      enemy.volley = 1.6 / pace;
      for (let i = 0; i < 6; i++) {
        fireAt(enemy.x, enemy.y + 8, (i * TAU) / 6 + enemy.age, 52);
      }
    }
  },
};

function updateEnemies(dt) {
  for (const enemy of enemies) {
    enemy.age += dt;
    enemy.flash -= dt;
    if (arcade.isAlive()) {
      enemy.volley -= dt;
    }
    behaviours[enemy.kind](enemy, dt, difficulty());
    enemy.x = clamp(enemy.x, 14, arcade.width - 14);
    const reach = ENEMY_TYPES[enemy.kind].radius + 6;
    if (arcade.isVulnerable() && Math.hypot(enemy.x - player.x, enemy.y - player.y) < reach) {
      damage(enemy, 9);
      hit();
    }
    enemy.isGone ||= enemy.y > arcade.height + 26;
  }
  enemies = enemies.filter(({ isGone }) => !isGone);
}

/** Warships sail below, so the fighter passes over their hulls. */
function updateWarships(dt) {
  for (const warship of warships) {
    warship.y += SCROLL * dt;
    for (const turret of warship.turrets) {
      const [x, y] = turretPosition(warship, turret);
      turret.flash -= dt;
      if (turret.health <= 0 || !arcade.isAlive() || y < 10 || y > player.y - 30) {
        continue;
      }
      turret.volley -= dt;
      if (turret.volley <= 0) {
        turret.volley = 2.1 / difficulty();
        fireAt(x, y, angleToPlayer(x, y), 74);
      }
    }
  }
  warships = warships.filter(({ y }) => y < arcade.height + HULL.length / 2 + 10);
}

/** Returns true when the shot is spent. */
function hitWarship(shot) {
  for (const warship of warships) {
    const turret = warship.turrets.find((candidate) => {
      const [x, y] = turretPosition(warship, candidate);
      return candidate.health > 0 && y > 0 && Math.hypot(shot.x - x, shot.y - y) < TURRET.radius + 1;
    });
    if (turret) {
      damageTurret(warship, turret);
      return true;
    }
  }
  return false;
}

function updateShots(dt) {
  shots = shots.filter((shot) => {
    // Two steps per frame, so that fast shots never skip a target.
    for (let step = 0; step < 2; step++) {
      shot.x += Math.sin(shot.angle) * 165 * dt;
      shot.y -= Math.cos(shot.angle) * 165 * dt;
      if (shot.y < -8 || shot.x < -8 || shot.x > arcade.width + 8) {
        return false;
      }
      const target = enemies.find(
        (enemy) => !enemy.isGone && Math.hypot(enemy.x - shot.x, enemy.y - shot.y) < ENEMY_TYPES[enemy.kind].radius + 1,
      );
      if (target) {
        damage(target);
        return false;
      }
      if (hitWarship(shot) || (flagship && hitFlagship(shot))) {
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
    if (arcade.isVulnerable() && Math.hypot(bullet.x - player.x, bullet.y - player.y) < 8) {
      isHit = true;
      return false;
    }
    return bullet.x > -8 && bullet.x < arcade.width + 8 && bullet.y > -8 && bullet.y < arcade.height + 8;
  });
  if (isHit) {
    hit();
  }
}

function update(dt) {
  cooldown -= dt;
  scrolled += dt * SCROLL;
  updatePlayer(dt);
  if (nextFrontIn > 0) {
    nextFrontIn -= dt;
    if (nextFrontIn <= 0) {
      arcade.setLevel(arcade.level + 1);
      startFront();
    }
  } else if (!flagship) {
    clock += dt;
    while (script.length && script[0].time <= clock) {
      spawn(script.shift());
    }
  }
  updateWarships(dt);
  updateEnemies(dt);
  if (flagship) {
    updateFlagship(dt);
  }
  updateShots(dt);
  updateBullets(dt);
}

/* ---------- Rendering ---------- */

function paintCrater(pen, x, y, radius) {
  dot(pen, x, y, radius, '#3d1a1c');
  dot(pen, x + radius * 0.1, y + radius * 0.12, radius * 0.86, '#1c0b10');
  dot(pen, x + radius * 0.2, y + radius * 0.24, radius * 0.62, '#28111a');
}

/** A warship seen from above, bow down. Its turrets are drawn on top. */
function paintHull(pen) {
  const { width, length } = HULL;
  const [x, y] = [width / 2, length / 2];
  const side = (direction, points) => poly(...points.map((value, i) => (i % 2 ? y + value : x + direction * value)));
  const plate = [0, -82, 16, -82, 20, -66, 34, -52, 34, -22, 24, -12, 24, 24, 32, 34, 32, 50, 16, 66, 0, 86];
  shape(pen, '#46526a', side(-1, plate));
  shape(pen, '#333d54', side(1, plate));
  for (const direction of [-1, 1]) {
    shape(pen, '#5d6a84', side(direction, [18, -50, 30, -46, 30, -28, 18, -22]));
    shape(pen, '#e8453c', side(direction, [27, 35, 31, 37, 31, 48, 27, 51]));
    shape(pen, '#ff8a3c', side(direction, [5, -82, 12, -82, 12, -86, 5, -86]));
    for (let i = 0; i < 5; i++) {
      dot(pen, x + direction * 20, y - 6 + i * 7, 0.9, '#ffd84a');
    }
  }
  shape(pen, '#232b3f', box(x - 13, y - 64, 26, 124, 6));
  shape(pen, '#e8453c', poly(x - 5, y + 68, x + 5, y + 68, x, y + 78));
}

function paintBackdrop() {
  const { width, height } = arcade;
  ground = arcade.createLayer((pen) => {
    pen.fillStyle = '#28111a';
    pen.fillRect(0, 0, width, height);
    for (let i = 0; i < 8; i++) {
      const y = ((i + 0.5) * height) / 8;
      shape(pen, i % 2 ? '#311519' : '#220e16', (c) => c.ellipse((i * 83) % width, y, 74, 15, 0, 0, TAU));
    }
    for (const [x, y, radius] of [
      [0.14, 0.16, 15],
      [0.82, 0.3, 22],
      [0.46, 0.44, 8],
      [0.2, 0.62, 25],
      [0.7, 0.7, 11],
      [0.93, 0.86, 15],
      [0.5, 0.88, 6],
    ]) {
      paintCrater(pen, width * x, height * y, radius);
    }
  });
  dust = arcade.createLayer((pen) => {
    for (let i = 0; i < 22; i++) {
      const [x, y] = [(i * 67.3) % width, 8 + ((i * 41.9) % (height - 24))];
      shape(pen, null, (c) => (c.moveTo(x, y), c.lineTo(x, y + 9)), 0.8, '#ffb08a40');
    }
  });
  hull = arcade.createLayer(paintHull, HULL.width, HULL.length);
}

function drawScrolling(layer, speed) {
  const offset = arcade.reducedMotion && speed > 1 ? 0 : (scrolled * speed) % layer.height;
  arcade.drawLayer(layer, 0, offset);
  arcade.drawLayer(layer, 0, offset - layer.height);
}

function drawTurret(x, y, { health, flash }) {
  if (health > 0) {
    arcade.sprite('turret', x, y, { angle: angleToPlayer(x, y) - Math.PI / 2, flash: flash > 0 });
  } else {
    arcade.sprite('wreck', x, y, { frame: arcade.time * 6 });
  }
}

function drawWarships() {
  const { ctx } = arcade;
  for (const warship of warships) {
    ctx.globalAlpha = 0.35;
    shape(ctx, INK, (pen) => pen.ellipse(warship.x + 12, warship.y + 14, 36, 84, 0, 0, TAU));
    ctx.globalAlpha = 1;
    arcade.drawLayer(hull, warship.x - HULL.width / 2, warship.y - HULL.length / 2);
    warship.turrets.forEach((turret) => drawTurret(...turretPosition(warship, turret), turret));
  }
}

function drawFlagship() {
  const { ctx } = arcade;
  const { x, y, flash, health, maxHealth, turrets, clock: age } = flagship;
  const side = (direction, points) => poly(...points.map((value, i) => (i % 2 ? y + value : x + direction * value)));
  const plate = [0, -28, 34, -26, 44, -16, 78, -20, 86, -6, 80, 14, 60, 20, 34, 16, 20, 26, 0, 28];
  shape(ctx, '#14070b66', (pen) => pen.ellipse(x + 12, y + 20, 84, 26, 0, 0, TAU));
  for (const [direction, colour] of [
    [-1, '#5d6a84'],
    [1, '#414d66'],
  ]) {
    shape(ctx, flash > 0 ? '#fff' : colour, side(direction, plate));
    shape(ctx, '#e8453c', side(direction, [70, -15, 78, -16, 82, -6, 74, -4]));
    shape(ctx, '#2b3449', side(direction, [16, -20, 32, -19, 38, -11, 16, -10]));
  }
  shape(ctx, '#232b3f', box(x - 13, y - 22, 26, 20, 4));
  dot(ctx, x, y - 12, hasTurrets() ? 4 : 8 + Math.sin(age * 8), hasTurrets() ? '#e8453c' : '#ffd84a');
  dot(ctx, x, y - 12, 2.4, '#fff');
  turrets.forEach((turret) => drawTurret(x + turret.offset, y + 13, turret));
  ctx.fillStyle = INK;
  ctx.fillRect(arcade.width / 2 - 45, 8, 90, 4);
  ctx.fillStyle = '#ffd84a';
  ctx.fillRect(arcade.width / 2 - 45, 8, (90 * health) / maxHealth, 4);
}

function drawWeapon() {
  const { ctx, height } = arcade;
  for (let i = 1; i < MAX_WEAPON; i++) {
    ctx.globalAlpha = i < weapon ? 1 : 0.3;
    arcade.sprite('cell', i * 15 - 3, height - 12, { size: 0.8 });
  }
  ctx.globalAlpha = 1;
}

function draw() {
  const { time } = arcade;
  drawScrolling(ground, 1);
  drawScrolling(dust, 2.4);
  if (arcade.mode === 'title') {
    return;
  }
  drawWarships();
  if (flagship) {
    drawFlagship();
  }
  for (const { kind, x, y, flash } of enemies) {
    arcade.shadow(kind, x + 9, y + 15, time * 5);
    arcade.sprite(kind, x, y, { frame: time * 5, flash: flash > 0 });
  }
  shots.forEach(({ x, y, angle }) => arcade.sprite('shot', x, y, { angle }));
  if (arcade.isPlayerVisible()) {
    arcade.shadow('fighter', player.x + 9, player.y + 15);
    arcade.sprite('fighter', player.x, player.y, { frame: time * 14 });
  }
  bullets.forEach(({ x, y }) => arcade.sprite('bullet', x, y));
  drawWeapon();
}

arcade.run();
