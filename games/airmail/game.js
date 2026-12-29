import { TAU, clamp, pick, randomBetween } from '../../shared/math.js';
import { createArcade } from '../../shared/arcade.js';
import { ART, CELL, INK, box, dot, shape } from './sprites.js';

const SCROLL = 36;
const DELIVERIES_PER_UPGRADE = 3;
const MAX_WEAPON = 4;

const ENEMY_TYPES = {
  gull: { points: 30, colour: '#e8eef2', health: 1, radius: 10 },
  raider: { points: 70, colour: '#6b3f7a', health: 3, radius: 13 },
  barrel: { points: 90, colour: '#b5443a', health: 4, radius: 13 },
  raft: { points: 120, colour: '#a86f3d', health: 5, radius: 14 },
};

let player = { x: 110, y: 260 };
let weapon = 1;
let deliveries = 0;
let cooldown = 0;
let shots = [];
let bullets = [];
let enemies = [];
let islands = [];
let letters = [];
let airship = null;
let script = [];
let clock = 0;
let nextRouteIn = 0;
let scrolled = 0;
let sea;
let clouds;
let islandImages = [];

const arcade = createArcade({
  name: 'airmail',
  art: ART,
  cell: CELL,
  ink: INK,
  font: "'Bowlby One', 'Arial Black', sans-serif",
  sound: { wave: 'triangle', volume: 0.08, noiseGain: 0.45, noiseCutoff: 900 },
  extraLife: 6000,
  bestiary: [
    { sprite: 'gull', name: 'Gaviota', points: 30 },
    { sprite: 'raider', name: 'Pirata', points: 70 },
    { sprite: 'barrel', name: 'Barrilete', points: 90 },
    { sprite: 'raft', name: 'Balsa', points: 120 },
  ],
  texts: {
    pause: 'Las cartas pueden esperar un minuto.',
    over: 'Correo perdido',
    reached: (level) => `Llegaste a la ruta ${level}.`,
    accent: '#ffd23f',
    fanfare: [330, 415, 494, 659],
  },
  hooks: { start, respawn, update, draw, paintBackdrop, move, resize },
});

const { audio } = arcade;
const difficulty = () => 1 + Math.min(arcade.level - 1, 12) * 0.06;

/* ---------- Route script ---------- */

/** Gulls arrive in a V. Positions are fractions of the screen. */
function flock(time, x, side) {
  return [0, 1, 1, 2, 2].map((rank, i) => ({
    time: time + rank * 0.28,
    kind: 'gull',
    x: x + (i % 2 ? -1 : 1) * rank * 0.1,
    side,
  }));
}

function writeScript(level) {
  const flip = level % 2 ? (x) => x : (x) => 1 - x;
  const side = level % 2 ? 1 : -1;
  const lighthouses = [3, 11, 19, 27, 35, 42].map((time, i) => ({
    time,
    kind: 'island',
    x: flip([0.24, 0.76, 0.4, 0.72, 0.26, 0.6][i]),
  }));
  return [
    ...lighthouses,
    ...flock(1.8, flip(0.68), side),
    ...flock(6, flip(0.32), -side),
    { time: 9.5, kind: 'raider', x: flip(0.3) },
    { time: 10.3, kind: 'raider', x: flip(0.7) },
    { time: 14, kind: 'barrel', x: 0.5 },
    ...flock(16.5, flip(0.6), side),
    { time: 20.5, kind: 'raft', x: flip(0.75) },
    { time: 22, kind: 'raider', x: flip(0.5) },
    ...flock(25, flip(0.3), -side),
    { time: 29, kind: 'barrel', x: flip(0.28) },
    { time: 30.5, kind: 'barrel', x: flip(0.72) },
    { time: 33.5, kind: 'raft', x: flip(0.62) },
    ...[0.2, 0.5, 0.8].map((x, i) => ({ time: 37 + i * 0.7, kind: 'raider', x: flip(x) })),
    ...flock(41, 0.5, side),
    { time: 48, kind: 'airship' },
  ].sort((a, b) => a.time - b.time);
}

function startRoute() {
  clock = 0;
  script = writeScript(arcade.level);
  arcade.showBanner(`Ruta ${arcade.level}`, arcade.level === 1 ? 'Sobrevuela los faros' : '');
}

function spawn({ kind, x, side }) {
  const { width } = arcade;
  if (kind === 'island') {
    const image = pick(islandImages);
    islands.push({ x: clamp(width * x, 42, width - 42), y: -60, image, isDelivered: false });
  } else if (kind === 'airship') {
    const health = 30 + arcade.level * 6;
    airship = { x: width / 2, y: -60, clock: 0, health, maxHealth: health, flash: 0, volley: 2.4, count: 0 };
    airship.turrets = [-38, 0, 38].map((offset) => ({ offset, health: 9, flash: 0 }));
    arcade.showBanner('El Embargo', 'Desmonta sus tres torretas');
    audio.tone(98, 73, 1.1, 'sawtooth', 0.05);
  } else {
    const { health } = ENEMY_TYPES[kind];
    enemies.push({ kind, side, x: width * x, baseX: width * x, y: -22, age: 0, health, flash: 0, volley: 1 });
  }
}

function start() {
  weapon = 1;
  deliveries = cooldown = nextRouteIn = 0;
  shots = [];
  bullets = [];
  enemies = [];
  islands = [];
  letters = [];
  airship = null;
  respawn();
  startRoute();
}

function respawn() {
  player = { x: arcade.width / 2, y: arcade.height - 46 };
}

function move(dx, dy) {
  player.x = clamp(player.x + dx, 18, arcade.width - 18);
  player.y = clamp(player.y + dy, 40, arcade.height - 20);
}

function resize(scaleX, scaleY) {
  for (const item of [player, ...enemies, ...shots, ...bullets, ...islands, ...letters]) {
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
  if (arcade.hitPlayer(player.x, player.y, '#f2802e')) {
    bullets = [];
    weapon = Math.max(1, weapon - 1);
  }
}

function deliver(island) {
  island.isDelivered = true;
  deliveries++;
  letters.push({ x: player.x, y: player.y, island, life: 0.5 });
  arcade.addScore(200, island.x, island.y - 30);
  audio.tone(660, 880, 0.12);
  audio.tone(880, 1320, 0.2, 'triangle', 0.08, 0.12);
  if (deliveries % DELIVERIES_PER_UPGRADE === 0) {
    if (weapon < MAX_WEAPON) {
      weapon++;
      arcade.showBanner('Arma mejorada', 'Tres entregas', 1.4);
    } else {
      arcade.addScore(1000, player.x, player.y - 20);
    }
  }
}

/* ---------- Airship ---------- */

const hasTurrets = () => airship.turrets.some(({ health }) => health > 0);

function updateAirship(dt) {
  const { width } = arcade;
  airship.clock += dt;
  airship.flash -= dt;
  airship.turrets.forEach((turret) => (turret.flash -= dt));
  airship.y += ((arcade.isLandscape ? 44 : 62) - airship.y) * Math.min(1, dt * 1.1);
  airship.x = width / 2 + Math.sin(airship.clock * 0.55) * (width / 2 - 72);
  airship.volley -= dt;
  if (airship.volley > 0 || !arcade.isAlive()) {
    return;
  }
  airship.count++;
  if (hasTurrets()) {
    airship.volley = 0.85 / difficulty();
    const working = airship.turrets.filter(({ health }) => health > 0);
    const { offset } = working[airship.count % working.length];
    fireAt(airship.x + offset, airship.y + 16, angleToPlayer(airship.x + offset, airship.y + 16));
  } else {
    airship.volley = 1.5 / difficulty();
    const phase = airship.count % 2 ? 0 : 0.17;
    for (let i = 0; i < 8; i++) {
      fireAt(airship.x, airship.y + 14, 0.35 + phase + i * 0.34, 64);
    }
  }
}

/** Returns true when the shot is spent. */
function hitAirship({ x, y }) {
  const turret = airship.turrets.find(
    ({ offset, health }) => health > 0 && Math.hypot(x - airship.x - offset, y - airship.y - 13) < 10,
  );
  if (turret) {
    turret.health--;
    turret.flash = 0.08;
    if (turret.health === 0) {
      arcade.addScore(300, airship.x + turret.offset, airship.y + 24);
      arcade.burst(airship.x + turret.offset, airship.y + 13, '#ffd23f', 18);
      audio.noise(0.4, 1000);
    }
    return true;
  }
  if (Math.hypot((x - airship.x) / 3.1, y - airship.y) > 20) {
    return false;
  }
  if (hasTurrets()) {
    return true;
  }
  airship.health--;
  airship.flash = 0.08;
  audio.tone(260, 190, 0.05, 'triangle', 0.06);
  if (airship.health <= 0) {
    sinkAirship();
  }
  return true;
}

function sinkAirship() {
  const { x, y } = airship;
  airship = null;
  bullets = [];
  arcade.addScore(2500 + arcade.level * 500, x, y);
  for (let i = 0; i < 7; i++) {
    arcade.burst(x + randomBetween(-56, 56), y + randomBetween(-14, 14), pick(['#ffd23f', '#f2802e']), 15, 130);
  }
  arcade.shake(0.5);
  audio.noise(1.3, 700);
  nextRouteIn = 3;
  arcade.showBanner('Correo entregado', 'Ruta completada', 2.4);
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
  gull(enemy, dt, pace) {
    enemy.y += 78 * pace * dt;
    enemy.x = enemy.baseX + Math.sin(enemy.age * 1.9) * enemy.side * arcade.width * 0.13;
  },
  raider(enemy, dt, pace) {
    enemy.y += (enemy.age < 1.6 ? 62 : 40) * pace * dt;
    enemy.x += clamp(player.x - enemy.x, -34, 34) * dt;
    if (enemy.volley <= 0 && enemy.y < player.y - 50) {
      enemy.volley = 1.7 / pace;
      fireAt(enemy.x, enemy.y + 13, Math.PI / 2, 105);
    }
  },
  barrel(enemy, dt, pace) {
    enemy.y += 30 * pace * dt;
    enemy.x = enemy.baseX + Math.sin(enemy.age * 0.9) * 22;
    if (enemy.volley <= -1) {
      enemy.volley = 1.6 / pace;
      for (let i = 0; i < 6; i++) {
        fireAt(enemy.x, enemy.y + 8, (i * TAU) / 6 + enemy.age, 52);
      }
    }
  },
  raft(enemy, dt, pace) {
    enemy.y += SCROLL * dt;
    if (enemy.volley <= 0 && enemy.y < player.y) {
      enemy.volley = 1.4 / pace;
      fireAt(enemy.x, enemy.y, angleToPlayer(enemy.x, enemy.y), 72);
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
    // Rafts float below, so the seaplane flies over them.
    const canCrash = enemy.kind !== 'raft' && arcade.isVulnerable();
    const reach = ENEMY_TYPES[enemy.kind].radius + 6;
    if (canCrash && Math.hypot(enemy.x - player.x, enemy.y - player.y) < reach) {
      damage(enemy, 9);
      hit();
    }
    enemy.isGone ||= enemy.y > arcade.height + 26;
  }
  enemies = enemies.filter(({ isGone }) => !isGone);
}

function updateIslands(dt) {
  for (const island of islands) {
    island.y += SCROLL * dt;
    const isOver = Math.hypot(island.x - player.x, island.y - player.y) < 26;
    if (!island.isDelivered && arcade.isAlive() && isOver) {
      deliver(island);
    }
  }
  islands = islands.filter(({ y }) => y < arcade.height + 60);
  letters = letters.filter((letter) => {
    letter.life -= dt;
    letter.x += (letter.island.x - letter.x) * Math.min(1, dt * 7);
    letter.y += (letter.island.y - letter.y) * Math.min(1, dt * 7);
    return letter.life > 0;
  });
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
      if (airship && hitAirship(shot)) {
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
  if (nextRouteIn > 0) {
    nextRouteIn -= dt;
    if (nextRouteIn <= 0) {
      arcade.setLevel(arcade.level + 1);
      startRoute();
    }
  } else if (!airship) {
    clock += dt;
    while (script.length && script[0].time <= clock) {
      spawn(script.shift());
    }
  }
  updateIslands(dt);
  updateEnemies(dt);
  if (airship) {
    updateAirship(dt);
  }
  updateShots(dt);
  updateBullets(dt);
}

/* ---------- Rendering ---------- */

/** Every island is a wobbly outline drawn at several depths, with its lighthouse. */
function paintIsland(pen, seed) {
  const outline = (radius) => (path) => {
    for (let i = 0; i <= 40; i++) {
      const angle = (i * TAU) / 40;
      const wobble = 1 + 0.13 * Math.sin(angle * 3 + seed) + 0.07 * Math.sin(angle * 5 + seed * 2);
      path[i ? 'lineTo' : 'moveTo'](50 + Math.cos(angle) * radius * wobble, 50 + Math.sin(angle) * radius * wobble);
    }
  };
  shape(pen, '#5fd0c855', outline(44));
  shape(pen, '#8fe3d066', outline(38));
  shape(pen, '#f3dfac', outline(31));
  shape(pen, '#58a866', outline(25));
  for (let i = 0; i < 7; i++) {
    const angle = seed + i * 0.8;
    const [x, y] = [50 + Math.cos(angle) * 16, 50 + Math.sin(angle) * 16];
    dot(pen, x + 1.5, y + 2, 5, '#2f6e47');
    dot(pen, x, y, 4.6, '#3f8f58');
    dot(pen, x - 1.2, y - 1.4, 2, '#7cc47c');
  }
  shape(pen, '#0d274055', box(52, 49, 16, 5, 2));
  dot(pen, 50, 50, 7, '#fff9ec');
  dot(pen, 50, 50, 5, '#d8402f');
  dot(pen, 50, 50, 2.6, '#ffd23f');
}

function paintBackdrop() {
  const { width, height } = arcade;
  const tile = height;
  sea = arcade.createLayer(
    (pen) => {
      pen.fillStyle = '#1c7f9c';
      pen.fillRect(0, 0, width, tile);
      for (let i = 0; i < 9; i++) {
        const y = ((i + 0.5) * tile) / 9;
        shape(pen, i % 2 ? '#1a7592' : '#2389a5', (c) => c.ellipse((i * 83) % width, y, 52, 11, 0, 0, TAU));
      }
      for (let i = 0; i < 34; i++) {
        const [x, y] = [(i * 67.3) % width, 5 + ((i * 41.9) % (tile - 10))];
        shape(
          pen,
          null,
          (c) => {
            c.moveTo(x - 4, y);
            c.quadraticCurveTo(x, y - 2.4, x + 4, y);
          },
          1,
          '#9fe0e455',
        );
      }
    },
    width,
    tile,
  );
  clouds = arcade.createLayer(
    (pen) => {
      for (const [x, y, size] of [
        [0.14, 0.2, 13],
        [0.88, 0.46, 16],
        [0.2, 0.76, 11],
      ]) {
        for (const [dx, dy, r] of [
          [-1, 0.2, 0.8],
          [0, -0.2, 1],
          [1, 0.2, 0.8],
        ]) {
          dot(pen, width * x + dx * size, tile * y + dy * size, size * r, '#ffffff');
        }
      }
    },
    width,
    tile,
  );
  islandImages = [0.7, 2.1, 3.9].map((seed) => arcade.createLayer((pen) => paintIsland(pen, seed), 100, 100));
  islands.forEach((island) => (island.image = pick(islandImages)));
}

function drawScrolling(layer, speed) {
  const offset = arcade.reducedMotion && speed > 1 ? 0 : (scrolled * speed) % layer.height;
  arcade.drawLayer(layer, 0, offset);
  arcade.drawLayer(layer, 0, offset - layer.height);
}

function drawIslands() {
  const { ctx, time } = arcade;
  for (const { x, y, image, isDelivered } of islands) {
    arcade.drawLayer(image, x - 50, y - 50);
    if (!isDelivered) {
      const pulse = 24 + Math.sin(time * 5) * 3;
      shape(ctx, null, (pen) => pen.arc(x, y, pulse, 0, TAU), 2, '#ffd23f');
      arcade.sprite('letter', x, y - 34 + Math.sin(time * 4) * 2, { size: 0.8 });
    }
  }
}

function drawAirship() {
  const { ctx } = arcade;
  const { x, y, flash, health, maxHealth, turrets } = airship;
  shape(ctx, '#0d274033', (pen) => pen.ellipse(x + 14, y + 34, 60, 17, 0, 0, TAU));
  shape(ctx, '#4b2b5c', (pen) => {
    pen.moveTo(x - 56, y);
    pen.lineTo(x - 72, y - 18);
    pen.lineTo(x - 72, y + 18);
  });
  shape(ctx, flash > 0 ? '#fff' : '#6b3f7a', (pen) => pen.ellipse(x, y, 62, 20, 0, 0, TAU));
  shape(ctx, '#4b2b5c', (pen) => {
    pen.ellipse(x, y, 62, 20, 0, 0, Math.PI);
    pen.quadraticCurveTo(x, y + 12, x + 62, y);
  });
  for (const offset of [-26, 26]) {
    shape(ctx, '#f2e6d0', (pen) => pen.ellipse(x + offset, y, 4, 19, 0, 0, TAU));
  }
  shape(ctx, '#f2e6d0', box(x - 9, y - 7, 18, 11, 2));
  shape(ctx, '#d8402f', box(x - 9, y - 3, 18, 3, 0));
  shape(ctx, '#2f1a3b', box(x - 20, y + 13, 40, 11, 4));
  for (const { offset, health: turretHealth, flash: turretFlash } of turrets) {
    if (turretHealth > 0) {
      dot(ctx, x + offset, y + 13, 8.5, turretFlash > 0 ? '#fff' : '#2f1a3b', 1.4, '#f2e6d0');
      const angle = angleToPlayer(x + offset, y + 13);
      const [endX, endY] = [x + offset + Math.cos(angle) * 11, y + 13 + Math.sin(angle) * 11];
      shape(ctx, null, (pen) => (pen.moveTo(x + offset, y + 13), pen.lineTo(endX, endY)), 4, '#8a6aa0');
      dot(ctx, x + offset, y + 13, 3, '#ff4d8d');
    }
  }
  if (!hasTurrets()) {
    dot(ctx, x, y + 18, 5 + Math.sin(airship.clock * 8), '#ffd23f');
  }
  ctx.fillStyle = INK;
  ctx.fillRect(arcade.width / 2 - 45, 8, 90, 4);
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(arcade.width / 2 - 45, 8, (90 * health) / maxHealth, 4);
}

function drawDeliveries() {
  const { ctx, height } = arcade;
  const done = weapon === MAX_WEAPON ? DELIVERIES_PER_UPGRADE : deliveries % DELIVERIES_PER_UPGRADE;
  for (let i = 0; i < DELIVERIES_PER_UPGRADE; i++) {
    ctx.globalAlpha = i < done ? 1 : 0.35;
    arcade.sprite('letter', 13 + i * 15, height - 11, { size: 0.75 });
  }
  ctx.globalAlpha = 1;
}

function draw() {
  const { ctx, time } = arcade;
  drawScrolling(sea, 1);
  if (arcade.mode === 'title') {
    return;
  }
  drawIslands();
  for (const { kind, x, y, flash } of enemies.filter(({ kind }) => kind === 'raft')) {
    arcade.sprite(kind, x, y, { frame: time * 3, flash: flash > 0 });
  }
  ctx.globalAlpha = 0.16;
  drawScrolling(clouds, 1.7);
  ctx.globalAlpha = 1;
  letters.forEach(({ x, y }) => arcade.sprite('letter', x, y));
  if (airship) {
    drawAirship();
  }
  for (const { kind, x, y, flash } of enemies.filter(({ kind }) => kind !== 'raft')) {
    arcade.shadow(kind, x + 9, y + 15, time * 5);
    arcade.sprite(kind, x, y, { frame: time * 5, flash: flash > 0 });
  }
  shots.forEach(({ x, y, angle }) => arcade.sprite('shot', x, y, { angle }));
  if (arcade.isPlayerVisible()) {
    arcade.shadow('seaplane', player.x + 9, player.y + 15);
    arcade.sprite('seaplane', player.x, player.y, { frame: time * 20 });
  }
  bullets.forEach(({ x, y }) => arcade.sprite('bullet', x, y));
  drawDeliveries();
}

arcade.run();
