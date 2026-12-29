import { TAU, clamp, pick, randomBetween } from '../../shared/math.js';
import { createArcade } from '../../shared/arcade.js';
import { createRoute, pointAlong } from '../../shared/routes.js';
import { ART, CELL, INK, dot, poly, shape } from './sprites.js';

const ENEMY_TYPES = {
  sliver: { points: 40, colour: '#ff9fc4', health: 1, radius: 10, speed: 112 },
  drill: { points: 60, colour: '#8fe9ff', health: 1, radius: 10, speed: 185 },
  prism: { points: 80, colour: '#c4ffb8', health: 1, radius: 11, speed: 66 },
  geode: { points: 200, colour: '#b794ff', health: 3, radius: 13 },
};

/** Each cluster flies in as a line and then closes into its own turning ring. */
const CLUSTERS = [
  { kind: 'sliver', column: 0, row: 0 },
  { kind: 'drill', column: 1, row: 0 },
  { kind: 'prism', column: 1, row: 1 },
  { kind: 'sliver', column: 0, row: 1 },
];
const RING_SIZE = 5;
const RING_RADIUS = 21;
const MAX_CHIMES = 3;
const MAX_JUMP = 66;
const BOSS_EVERY = 4;

// Entry routes in screen fractions, mirrored for the clusters on the right.
const ENTRY_ROUTES = [
  [
    [-0.1, 0.16],
    [0.3, 0.12],
    [0.7, 0.3],
    [0.5, 0.56],
    [0.16, 0.5],
  ],
  [
    [0.5, -0.08],
    [0.86, 0.2],
    [0.62, 0.46],
    [0.3, 0.6],
    [0.12, 0.4],
  ],
  [
    [1.1, 0.5],
    [0.7, 0.6],
    [0.4, 0.42],
    [0.6, 0.2],
    [0.34, 0.14],
  ],
  [
    [0.1, -0.08],
    [0.1, 0.34],
    [0.36, 0.58],
    [0.66, 0.42],
    [0.42, 0.24],
  ],
];

let player = { x: 110, y: 280 };
let enemies = [];
let arrivals = [];
let clusters = [];
let queen = null;
let shots = [];
let sparks = [];
let beams = [];
let arcs = [];
let chimes = 0;
let cooldown = 0;
let diveIn = 2;
let beamIn = 3;
let nextSwarmIn = 0;
let space;
let nearStars;

const arcade = createArcade({
  name: 'swarm',
  art: ART,
  cell: CELL,
  ink: INK,
  font: "'Unbounded', 'Arial Black', sans-serif",
  sound: { wave: 'triangle', volume: 0.08, noiseGain: 0.35, noiseCutoff: 2400 },
  extraLife: 5000,
  bestiary: [
    { sprite: 'sliver', name: 'Astilla', points: 40 },
    { sprite: 'drill', name: 'Broca', points: 60 },
    { sprite: 'prism', name: 'Prisma', points: 80 },
    { sprite: 'geode', name: 'Geoda', points: 200 },
  ],
  texts: {
    pause: 'El cristal guarda silencio.',
    over: 'Señal perdida',
    reached: (level) => `Llegaste al enjambre ${level}.`,
    accent: '#ffd84a',
    fanfare: [523, 659, 784, 1047],
  },
  hooks: { start, respawn, update, draw, paintBackdrop, move, resize },
});

const { audio } = arcade;
const difficulty = () => 1 + Math.min(arcade.level - 1, 14) * 0.05;

/* ---------- Swarms ---------- */

function ringCentre({ column, row }) {
  const { width, height, isLandscape, time } = arcade;
  const sway = Math.sin(time * 0.6) * 5;
  if (isLandscape) {
    return [width * [0.14, 0.62, 0.38, 0.86][column + row * 2] + sway, 54];
  }
  return [width * (column ? 0.74 : 0.26) + sway, height * (row ? 0.4 : 0.19)];
}

function formationPosition({ kind, cluster, index }) {
  const { width, height, isLandscape, time } = arcade;
  if (kind === 'geode') {
    return isLandscape
      ? [width * [0.5, 0.26, 0.74][index], 30 + Math.sin(time + index) * 3]
      : [width / 2 + Math.sin(time * 0.8 + index) * 4, height * [0.13, 0.3, 0.46][index]];
  }
  const [x, y] = ringCentre(CLUSTERS[cluster]);
  const direction = cluster % 2 ? -1 : 1;
  const angle = direction * time * 0.55 + (index * TAU) / RING_SIZE;
  return [x + Math.cos(angle) * RING_RADIUS, y + Math.sin(angle) * RING_RADIUS];
}

function startSwarm() {
  const { level, width } = arcade;
  enemies = [];
  arrivals = [];
  shots = [];
  sparks = [];
  beams = [];
  queen = null;
  diveIn = 2.4;
  beamIn = 2.5;
  clusters = CLUSTERS.map(() => ({ remaining: RING_SIZE, hasFormed: false }));
  if (level % BOSS_EVERY === 0) {
    const health = 16 + Math.floor(level / BOSS_EVERY) * 6;
    queen = { x: width / 2, y: -50, clock: 0, health, maxHealth: health, flash: 0, volley: 3 };
    arcade.showBanner('La Geoda Madre', 'Dispara cuando se abra');
    return;
  }
  arcade.showBanner(`Enjambre ${level}`, level === 1 ? 'Rompe cada grupo antes de que cierre su anillo' : '', 2.2);
  let delay = 1.6;
  CLUSTERS.forEach(({ kind, column }, cluster) => {
    const route = ENTRY_ROUTES[(cluster + level - 1) % ENTRY_ROUTES.length];
    for (let index = 0; index < RING_SIZE; index++) {
      arrivals.push({ delay: delay + index * 0.19, kind, cluster, index, route, isMirrored: column === 1 });
    }
    delay += 2.4;
  });
  const geodes = Math.min(3, 1 + Math.floor(level / 2));
  for (let index = 0; index < geodes; index++) {
    arrivals.push({ delay: delay + index * 0.4, kind: 'geode', cluster: -1, index });
  }
}

function arrive({ kind, cluster, index, route, isMirrored }) {
  const { width, height } = arcade;
  const enemy = { kind, cluster, index, health: ENEMY_TYPES[kind].health, angle: 0, flash: 0, state: 'returning' };
  if (route) {
    enemy.state = 'entering';
    enemy.travelled = 0;
    enemy.route = createRoute(route.map(([x, y]) => [(isMirrored ? 1 - x : x) * width, y * height]));
    [enemy.x, enemy.y] = pointAlong(enemy.route, 0);
  } else {
    [enemy.x] = formationPosition(enemy);
    enemy.y = -18;
  }
  enemies.push(enemy);
}

function start() {
  chimes = cooldown = nextSwarmIn = 0;
  arcs = [];
  respawn();
  startSwarm();
}

function respawn() {
  player = { x: arcade.width / 2, y: arcade.height - 28 };
}

/** The ship keeps to the lower part of the screen, clear of the rings. */
function move(dx, dy) {
  player.x = clamp(player.x + dx, 16, arcade.width - 16);
  player.y = clamp(player.y + dy, arcade.height * 0.72, arcade.height - 18);
}

function resize(scaleX, scaleY) {
  for (const item of [player, ...enemies, ...shots, ...sparks]) {
    item.x *= scaleX;
    item.y *= scaleY;
  }
  enemies.forEach((enemy) => (enemy.state = 'returning'));
  beams = [];
  move(0, 0);
}

/* ---------- Combat ---------- */

function shoot() {
  if (cooldown > 0 || shots.length >= 4) {
    return;
  }
  cooldown = 0.21;
  shots.push({ x: player.x, y: player.y - 16 });
  audio.tone(1050, 520, 0.08, 'triangle', 0.05);
}

function fireSpark(x, y, spread = 0) {
  if (sparks.length >= 4 + Math.min(arcade.level, 6)) {
    return;
  }
  const speed = 86 * difficulty();
  const angle = clamp(Math.atan2(player.x - x, player.y - y), -0.6, 0.6) + spread;
  sparks.push({ x, y, vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed });
}

/** The beam draws its line first, so there is time to leave it. */
function castBeam(source) {
  beams.push({ source, x: player.x, y: arcade.height, warning: 1 / difficulty(), life: 0.3 });
  audio.tone(1500, 1900, 0.3, 'sine', 0.03);
}

function shatter(enemy) {
  const { points, colour } = ENEMY_TYPES[enemy.kind];
  const isDiving = enemy.state === 'diving';
  enemy.isGone = true;
  arcade.addScore(isDiving ? points * 2 : points, isDiving || points > 100 ? enemy.x : undefined, enemy.y);
  arcade.burst(enemy.x, enemy.y, colour, 12);
  audio.tone(randomBetween(1300, 1700), 700, 0.18, 'sine', 0.06);
  audio.noise(0.14, 3200);
  const cluster = clusters[enemy.cluster];
  if (cluster && --cluster.remaining === 0 && !cluster.hasFormed) {
    chimes = Math.min(MAX_CHIMES, chimes + 1);
    arcade.addScore(500);
    arcade.label('¡Resonancia!', enemy.x, enemy.y);
    audio.tone(784, 1568, 0.4);
  }
}

function damage(enemy) {
  enemy.health--;
  enemy.flash = 0.1;
  if (enemy.health <= 0) {
    shatter(enemy);
  } else {
    audio.tone(520, 420, 0.07);
  }
}

/** Resonance jumps from one crystal to its closest neighbours. */
function resonate(origin) {
  chimes--;
  const struck = new Set([origin]);
  let from = origin;
  for (let jump = 0; jump < 5; jump++) {
    const distanceTo = (enemy) => Math.hypot(enemy.x - from.x, enemy.y - from.y);
    const [next] = enemies
      .filter((enemy) => !enemy.isGone && !struck.has(enemy) && distanceTo(enemy) < MAX_JUMP)
      .sort((a, b) => distanceTo(a) - distanceTo(b));
    if (!next) {
      break;
    }
    arcs.push({ from: [from.x, from.y], to: [next.x, next.y], life: 0.35 });
    struck.add(next);
    from = next;
  }
  struck.forEach((enemy) => {
    enemy.health = 1;
    damage(enemy);
  });
  audio.tone(1047, 2093, 0.5, 'sine', 0.08);
}

function hit() {
  if (arcade.hitPlayer(player.x, player.y, '#ffd84a')) {
    sparks = [];
    beams = [];
  }
}

/* ---------- Enemy behaviour ---------- */

function startDive(enemy) {
  const { width, height } = arcade;
  const side = enemy.x < width / 2 ? -1 : 1;
  const target = clamp(player.x + randomBetween(-18, 18), 14, width - 14);
  const inside = (x) => clamp(x, 12, width - 12);
  const routes = {
    sliver: [
      [inside(enemy.x + side * 30), enemy.y + 10],
      [inside(target - side * 46), height * 0.58],
      [inside(target + side * 22), height * 0.78],
    ],
    drill: [[(enemy.x + target) / 2, (enemy.y + height) / 2]],
    prism: [
      [inside(enemy.x + side * 20), height * 0.52],
      [inside(target - side * 20), height * 0.74],
    ],
  };
  enemy.state = 'diving';
  enemy.travelled = 0;
  enemy.hasFired = false;
  // Drills stop, take aim and dart in a straight line.
  enemy.wait = enemy.kind === 'drill' ? 0.55 : 0;
  enemy.route = createRoute([[enemy.x, enemy.y], ...routes[enemy.kind], [target, height + 24]]);
}

function followRoute(enemy, dt) {
  if (enemy.wait > 0) {
    enemy.wait -= dt;
    return;
  }
  const speed = enemy.state === 'entering' ? 136 : ENEMY_TYPES[enemy.kind].speed;
  enemy.travelled += speed * difficulty() * dt;
  [enemy.x, enemy.y] = pointAlong(enemy.route, enemy.travelled);
  const progress = enemy.travelled / enemy.route.length;
  if (enemy.state === 'diving' && !enemy.hasFired && progress > 0.4 && enemy.kind !== 'drill') {
    enemy.hasFired = true;
    fireSpark(enemy.x, enemy.y + 8);
  }
  if (progress < 1) {
    return;
  }
  if (enemy.isGuest) {
    enemy.isGone = true;
  } else if (enemy.state === 'diving') {
    [enemy.x] = formationPosition(enemy);
    enemy.y = -18;
  }
  enemy.state = 'returning';
}

function returnToFormation(enemy, dt) {
  const [x, y] = formationPosition(enemy);
  const distance = Math.hypot(x - enemy.x, y - enemy.y);
  const step = 130 * difficulty() * dt;
  if (enemy.state === 'formed' || distance <= step + 1) {
    [enemy.x, enemy.y] = [x, y];
    if (enemy.state !== 'formed' && clusters[enemy.cluster]) {
      clusters[enemy.cluster].hasFormed = true;
    }
    enemy.state = 'formed';
  } else {
    enemy.x += ((x - enemy.x) / distance) * step;
    enemy.y += ((y - enemy.y) / distance) * step;
  }
}

function turnTowardsMotion(enemy, dx, dy, dt) {
  const isTravelling = enemy.kind !== 'geode' && enemy.state !== 'formed' && (dx || dy);
  const desired = isTravelling ? Math.atan2(dy, dx) - Math.PI / 2 : 0;
  const turn = Math.atan2(Math.sin(desired - enemy.angle), Math.cos(desired - enemy.angle));
  enemy.angle += turn * Math.min(1, dt * 10);
}

function updateEnemies(dt) {
  for (const enemy of enemies) {
    const { x, y } = enemy;
    enemy.flash -= dt;
    if (enemy.state === 'entering' || enemy.state === 'diving') {
      followRoute(enemy, dt);
    } else {
      returnToFormation(enemy, dt);
    }
    turnTowardsMotion(enemy, enemy.x - x, enemy.y - y, dt);
    const reach = ENEMY_TYPES[enemy.kind].radius + 5;
    if (!enemy.isGone && arcade.isVulnerable() && Math.hypot(enemy.x - player.x, enemy.y - player.y) < reach) {
      enemy.health = 1;
      damage(enemy);
      hit();
    }
  }
}

function planAttacks(dt) {
  if (queen || arrivals.length || !arcade.isAlive()) {
    return;
  }
  diveIn -= dt;
  beamIn -= dt;
  const formed = enemies.filter(({ state }) => state === 'formed');
  const divers = formed.filter(({ kind }) => kind !== 'geode');
  const geodes = formed.filter(({ kind }) => kind === 'geode');
  const diving = enemies.filter(({ state }) => state === 'diving').length;
  if (diveIn <= 0 && divers.length && diving < 2 + Math.min(Math.floor(arcade.level / 2), 3)) {
    diveIn = (randomBetween(0.9, 1.9) / difficulty()) * (enemies.length < 7 ? 0.6 : 1);
    startDive(pick(divers));
    audio.tone(900, 420, 0.35, 'sine', 0.05);
  }
  if (beamIn <= 0 && geodes.length) {
    beamIn = randomBetween(2.6, 4.2) / difficulty();
    castBeam(pick(geodes));
  }
}

/* ---------- Queen ---------- */

const SHIELDS = 6;
const isQueenOpen = () => queen.clock % 5 > 2.2;

function shieldPositions() {
  const reach = isQueenOpen() ? 50 : 34;
  queen.reach = (queen.reach ?? reach) + (reach - (queen.reach ?? reach)) * 0.12;
  return Array.from({ length: SHIELDS }, (_, i) => {
    const angle = queen.clock * 0.9 + (i * TAU) / SHIELDS;
    return [queen.x + Math.cos(angle) * queen.reach, queen.y + Math.sin(angle) * queen.reach * 0.72, angle];
  });
}

function updateQueen(dt) {
  const { width, isLandscape } = arcade;
  queen.clock += dt;
  queen.flash -= dt;
  queen.x = width / 2 + Math.sin(queen.clock * 0.5) * (width / 2 - 64);
  queen.y += ((isLandscape ? 54 : 84) - queen.y) * Math.min(1, dt * 1.4);
  queen.shields = shieldPositions();
  queen.volley -= dt;
  if (queen.volley > 0 || !arcade.isAlive()) {
    return;
  }
  queen.volley = 1.5 / difficulty();
  if (isQueenOpen()) {
    [-0.3, 0, 0.3].forEach((spread) => fireSpark(queen.x, queen.y + 14, spread));
    return;
  }
  castBeam(queen);
  if (enemies.length < 3) {
    const { x, y } = queen;
    const guest = { kind: 'sliver', cluster: -1, index: 0, health: 1, angle: 0, flash: 0, isGuest: true, x, y };
    startDive(guest);
    enemies.push(guest);
  }
}

function shatterQueen() {
  const { x, y } = queen;
  queen = null;
  sparks = [];
  beams = [];
  enemies.forEach(shatter);
  arcade.addScore(3000, x, y);
  for (let i = 0; i < 7; i++) {
    arcade.burst(x + randomBetween(-34, 34), y + randomBetween(-24, 24), pick(['#b794ff', '#ffd84a']), 16, 135);
  }
  arcade.shake(0.5);
  audio.noise(1.2, 1800);
}

/** Returns true when the shot is spent. */
function hitQueen({ x, y }) {
  if (queen.shields?.some(([shieldX, shieldY]) => Math.hypot(x - shieldX, y - shieldY) < 9)) {
    arcade.burst(x, y, '#b794ff', 3, 40);
    return true;
  }
  if (Math.hypot(x - queen.x, y - queen.y) > 21) {
    return false;
  }
  if (!isQueenOpen()) {
    audio.tone(300, 240, 0.06, 'triangle', 0.04);
    return true;
  }
  queen.health -= chimes > 0 ? 4 : 1;
  chimes = Math.max(0, chimes - 1);
  queen.flash = 0.1;
  audio.tone(620, 440, 0.08);
  if (queen.health <= 0) {
    shatterQueen();
  }
  return true;
}

/* ---------- Simulation ---------- */

function updatePlayer(dt) {
  if (!arcade.isAlive()) {
    return;
  }
  const [x, y] = arcade.direction();
  move(x * 140 * dt, y * 110 * dt);
  if (arcade.isFiring() && nextSwarmIn <= 0) {
    shoot();
  }
}

function updateShots(dt) {
  shots = shots.filter((shot) => {
    // Two steps per frame, so that fast shots never skip a target.
    for (let step = 0; step < 2; step++) {
      shot.y -= 150 * dt;
      if (shot.y < -8) {
        return false;
      }
      const target = enemies.find(
        ({ kind, isGone, x, y }) => !isGone && Math.hypot(x - shot.x, y - shot.y) < ENEMY_TYPES[kind].radius + 1,
      );
      if (target) {
        if (chimes > 0) {
          resonate(target);
        } else {
          damage(target);
        }
        return false;
      }
      if (queen && hitQueen(shot)) {
        return false;
      }
    }
    return true;
  });
}

/** Distance from the player to the line between a beam and its source. */
function distanceToBeam({ source, x, y }) {
  const [dx, dy] = [x - source.x, y - source.y];
  return Math.abs(dx * (player.y - source.y) - dy * (player.x - source.x)) / Math.hypot(dx, dy);
}

function updateHazards(dt) {
  let isHit = false;
  sparks = sparks.filter((spark) => {
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    isHit ||= Math.hypot(spark.x - player.x, spark.y - player.y) < 8.5;
    return spark.y < arcade.height + 8;
  });
  beams = beams.filter((beam) => {
    if (beam.source.isGone) {
      return false;
    }
    if (beam.warning > 0) {
      beam.warning -= dt;
      if (beam.warning <= 0) {
        audio.tone(1900, 300, 0.3, 'sawtooth', 0.04);
      }
      return true;
    }
    isHit ||= distanceToBeam(beam) < 9;
    beam.life -= dt;
    return beam.life > 0;
  });
  if (isHit) {
    hit();
  }
}

function finishSwarm() {
  const { level } = arcade;
  const points = level % BOSS_EVERY ? 200 * level : 1000;
  nextSwarmIn = 2.3;
  sparks = [];
  beams = [];
  arcade.addScore(points);
  arcade.showBanner(level % BOSS_EVERY ? 'Silencio' : 'Nido abierto', `+${points} puntos`, 2);
}

function update(dt) {
  cooldown -= dt;
  arcs = arcs.filter((arc) => (arc.life -= dt) > 0);
  updatePlayer(dt);
  updateShots(dt);
  if (nextSwarmIn > 0) {
    nextSwarmIn -= dt;
    if (nextSwarmIn <= 0) {
      arcade.setLevel(arcade.level + 1);
      startSwarm();
    }
    return;
  }
  arrivals = arrivals.filter((arrival) => {
    arrival.delay -= dt;
    if (arrival.delay <= 0) {
      arrive(arrival);
    }
    return arrival.delay > 0;
  });
  updateEnemies(dt);
  planAttacks(dt);
  if (queen) {
    updateQueen(dt);
  }
  updateHazards(dt);
  enemies = enemies.filter(({ isGone }) => !isGone);
  if (!enemies.length && !arrivals.length && !queen && arcade.isAlive()) {
    finishSwarm();
  }
}

/* ---------- Rendering ---------- */

function paintAsteroid(pen, x, y, radius, seed) {
  const point = (i, scale = 1) => {
    const angle = (i * TAU) / 9 + seed;
    const reach = radius * scale * (0.82 + 0.18 * Math.sin(i * 2.4 + seed * 5));
    return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
  };
  const corners = Array.from({ length: 9 }, (_, i) => point(i));
  shape(pen, '#1b1738', poly(...corners.flat()));
  for (let i = 3; i < 7; i++) {
    shape(pen, i % 2 ? '#29234f' : '#231e45', poly(...corners[i], ...corners[i + 1], ...point(i + 0.5, 0.45)));
  }
}

function paintBackdrop() {
  const { width, height } = arcade;
  space = arcade.createLayer((pen) => {
    pen.fillStyle = '#07061a';
    pen.fillRect(0, 0, width, height);
    const glow = pen.createRadialGradient(width / 2, height * 0.1, 0, width / 2, height * 0.1, height * 0.75);
    glow.addColorStop(0, '#3a2482');
    glow.addColorStop(0.5, '#1a1248');
    glow.addColorStop(1, '#07061a00');
    pen.fillStyle = glow;
    pen.fillRect(0, 0, width, height);
    for (let i = 0; i < 60; i++) {
      dot(pen, (i * 71.3) % width, (i * i * 9.7) % height, i % 8 ? 0.5 : 0.9, '#ffffff70');
    }
    paintAsteroid(pen, width * 0.02, height * 0.72, 34, 0.7);
    paintAsteroid(pen, width * 0.97, height * 0.62, 24, 2.1);
    paintAsteroid(pen, width * 0.84, height * 0.93, 13, 4);
  });
  nearStars = arcade.createLayer((pen) => {
    for (let i = 0; i < 16; i++) {
      dot(pen, (i * 53.9) % width, (i * 47.7) % height, 0.8, '#d6c2ff');
    }
  });
}

function drawBackdrop() {
  const { height, time, reducedMotion } = arcade;
  const offset = reducedMotion ? 0 : (time * 14) % height;
  arcade.drawLayer(space);
  arcade.drawLayer(nearStars, 0, offset);
  arcade.drawLayer(nearStars, 0, offset - height);
}

const line = (from, to) => (pen) => {
  pen.moveTo(...from);
  pen.lineTo(...to);
};

/** A faint trace around every ring that managed to close. */
function drawRings() {
  clusters.forEach(({ hasFormed, remaining }, i) => {
    if (hasFormed && remaining > 0) {
      const [x, y] = ringCentre(CLUSTERS[i]);
      shape(arcade.ctx, null, (pen) => pen.arc(x, y, RING_RADIUS, 0, TAU), 1, '#b794ff40');
    }
  });
}

function drawBeams() {
  const { ctx, time } = arcade;
  for (const { source, x, y, warning } of beams) {
    const trace = line([source.x, source.y + 6], [x, y]);
    if (warning > 0) {
      shape(ctx, null, trace, 1.4, Math.floor(time * 12) % 2 ? '#ffb02ecc' : '#ffb02e55');
    } else {
      shape(ctx, null, trace, 12, '#ff6a2b66');
      shape(ctx, null, trace, 4, '#fff0c2');
    }
  }
}

function drawQueen() {
  const { ctx } = arcade;
  const { x, y, flash, clock, health, maxHealth, shields = [] } = queen;
  const isOpen = isQueenOpen();
  const petals = Array.from({ length: 14 }, (_, i) => {
    const angle = (i * TAU) / 14 + clock * 0.25;
    const radius = i % 2 ? 17 : 27;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });
  shape(ctx, flash > 0 ? '#fff' : '#5a37b8', poly(...petals.flat()));
  petals.forEach((petal, i) => {
    if (i % 2 === 0) {
      shape(ctx, '#8a5df0', poly(x, y, ...petals.at(i - 1), ...petal));
    }
  });
  dot(ctx, x, y, 14, '#29234f');
  dot(ctx, x, y, isOpen ? 10 + Math.sin(clock * 8) : 3.5, isOpen ? '#ffd84a' : '#b794ff');
  dot(ctx, x, y, isOpen ? 5 : 1.5, '#fff');
  shields.forEach(([shieldX, shieldY, angle]) => arcade.sprite('shield', shieldX, shieldY, { angle }));
  ctx.fillStyle = '#29234f';
  ctx.fillRect(arcade.width / 2 - 45, 8, 90, 4);
  ctx.fillStyle = '#ffd84a';
  ctx.fillRect(arcade.width / 2 - 45, 8, (90 * health) / maxHealth, 4);
}

function draw() {
  const { ctx, time, mode, height } = arcade;
  drawBackdrop();
  if (mode === 'title') {
    return;
  }
  drawRings();
  drawBeams();
  if (queen) {
    drawQueen();
  }
  for (const { kind, index, x, y, angle, flash, wait } of enemies) {
    const shiver = wait > 0 ? Math.sin(time * 60) : 0;
    arcade.sprite(kind, x + shiver, y, { frame: time * 4 + index, angle, flash: flash > 0 });
  }
  for (const { from, to, life } of arcs) {
    ctx.globalAlpha = Math.min(1, life * 4);
    shape(ctx, null, line(from, to), 6, '#b794ff66');
    shape(ctx, null, line(from, to), 2, '#fff');
  }
  ctx.globalAlpha = 1;
  shots.forEach(({ x, y }) => arcade.sprite(chimes > 0 ? 'chime' : 'shot', x, y));
  if (arcade.isPlayerVisible()) {
    arcade.sprite('lantern', player.x, player.y, { frame: time * 14 });
  }
  sparks.forEach(({ x, y }) => arcade.sprite('spark', x, y));
  for (let i = 0; i < MAX_CHIMES; i++) {
    ctx.globalAlpha = i < chimes ? 1 : 0.25;
    arcade.sprite('chime', 12 + i * 12, height - 13, { size: 0.8 });
  }
  ctx.globalAlpha = 1;
}

arcade.run();
