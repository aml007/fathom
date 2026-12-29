import { TAU, clamp, pick, randomBetween } from '../../shared/math.js';
import { createAudio, vibrate } from '../../shared/audio.js';
import { bindControls, releaseAll } from '../../shared/controls.js';
import { loadHighScore, saveHighScore } from '../../shared/high-score.js';
import { createRoute, pointAlong } from '../../shared/routes.js';
import { ART, CELL, INK, dot, poly, shape } from './sprites.js';

const GAME = 'headwind';
const byId = (id) => document.getElementById(id);
const canvas = byId('screen');
const ctx = canvas.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DISPLAY_FONT = "'Titan One', 'Trebuchet MS', sans-serif";

const audio = createAudio({ wave: 'triangle', volume: 0.08, noiseGain: 0.4, noiseCutoff: 900 });
const { tone, noise } = audio;

const ENEMY_TYPES = {
  kite: { name: 'Cometa', points: 40, colour: '#c9b0fb', health: 1 },
  vane: { name: 'Veleta', points: 60, colour: '#f7c548', health: 1 },
  balloon: { name: 'Globo', points: 80, colour: '#3fc1b0', health: 1 },
  cloud: { name: 'Nubarrón', points: 200, colour: '#e6edf9', health: 3 },
};

/** Each flock flies in together and settles in its own arrowhead. */
const FLOCKS = [
  { kind: 'kite', size: 5, column: 0.27, tier: 0 },
  { kind: 'vane', size: 5, column: 0.73, tier: 1 },
  { kind: 'kite', size: 5, column: 0.73, tier: 0 },
  { kind: 'balloon', size: 5, column: 0.27, tier: 1 },
];
const FLOCK_SPACING = 20;
const CLOUD_COUNT = 3;
const MAX_BOLTS = 3;
const STORM_EVERY = 5;

// Entry routes in screen fractions, mirrored for the flocks that settle on the right.
const ENTRY_ROUTES = [
  [
    [1.1, 0.12],
    [0.78, 0.2],
    [0.5, 0.42],
    [0.2, 0.6],
    [0.1, 0.42],
    [0.3, 0.3],
    [0.52, 0.44],
    [0.34, 0.58],
  ],
  [
    [0.08, -0.08],
    [0.12, 0.3],
    [0.34, 0.56],
    [0.66, 0.56],
    [0.8, 0.36],
    [0.6, 0.24],
    [0.4, 0.4],
  ],
  [
    [-0.1, 0.62],
    [0.18, 0.46],
    [0.36, 0.64],
    [0.56, 0.46],
    [0.76, 0.62],
    [0.86, 0.38],
    [0.56, 0.3],
  ],
  [
    [0.62, -0.08],
    [0.4, 0.16],
    [0.7, 0.34],
    [0.36, 0.5],
    [0.14, 0.62],
    [0.08, 0.4],
  ],
];

// World size in game units; pixelRatio is device pixels per unit.
let width = 220;
let height = 320;
let pixelRatio = 2;
let isLandscape = false;

// Progress
let mode = 'title';
let score = 0;
let level = 1;
let lives = 3;
let nextLife = 5000;
let highScore = loadHighScore(GAME);
let time = 0;

// World
let enemies = [];
let spawnQueue = [];
let flocks = [];
let storm = null;
let shots = [];
let sparks = [];
let strikes = [];
let arcs = [];
let particles = [];
let floatingTexts = [];
let wind = { value: 0, target: 0, timer: 4 };

// Player and timers
let playerX = width / 2;
let bolts = 0;
let cooldown = 0;
let invulnerableFor = 0;
let respawnTimer = 0;
let intermissionTimer = 0;
let introTimer = 0;
let attackTimer = 2;
let strikeTimer = 3;
let shakeTimer = 0;
let banner = ['', ''];
let drag = null;

const held = { left: 0, right: 0, fire: 0 };
const playerY = () => height - 24;
const difficulty = () => 1 + Math.min(level - 1, 14) * 0.045;
const isAlive = () => respawnTimer <= 0;
const isVulnerable = () => isAlive() && invulnerableFor <= 0;

/* ---------- Waves ---------- */

function formationPosition(enemy) {
  const sway = Math.sin(time * 0.7) * (isLandscape ? 16 : 7) + wind.value * 5;
  const bob = Math.sin(time * 1.6 + enemy.flock) * 2;
  if (enemy.kind === 'cloud') {
    const column = (enemy.index - (CLOUD_COUNT - 1) / 2) * (isLandscape ? 78 : 62);
    return [width / 2 + column + sway, (isLandscape ? 20 : 34) + bob];
  }
  const { size, column, tier } = FLOCKS[enemy.flock];
  const offset = enemy.index - (size - 1) / 2;
  const lead = isLandscape ? 64 + tier * 31 : 92 + tier * 44;
  return [width * column + offset * FLOCK_SPACING + sway, lead - Math.abs(offset) * 7 + bob];
}

function startWave() {
  enemies = [];
  spawnQueue = [];
  shots = [];
  sparks = [];
  strikes = [];
  storm = null;
  introTimer = 1.7;
  attackTimer = 2.4;
  strikeTimer = 3;
  flocks = FLOCKS.map(({ size }) => ({ remaining: size, formed: false }));

  if (level % STORM_EVERY === 0) {
    const health = 13 + Math.floor(level / STORM_EVERY) * 5;
    storm = { x: width / 2, y: -50, health, maxHealth: health, clock: 0, flash: 0, volley: 2.4, puffs: 6 };
    banner = ['El ojo de la tormenta', 'Dispara cuando se abra'];
    return;
  }

  banner = ['Racha ' + level, level === 1 ? 'Ojo al viento' : ''];
  let delay = 1.5;
  FLOCKS.forEach(({ kind, size, column }, flock) => {
    const route = ENTRY_ROUTES[(flock + level - 1) % ENTRY_ROUTES.length];
    for (let index = 0; index < size; index++) {
      spawnQueue.push({ delay: delay + index * 0.17, kind, flock, index, route, mirrored: column > 0.5 });
    }
    delay += 2.3;
  });
  const clouds = level === 1 ? 1 : CLOUD_COUNT;
  for (let index = 0; index < clouds; index++) {
    spawnQueue.push({ delay: delay + index * 0.3, kind: 'cloud', flock: -1, index: level === 1 ? 1 : index });
  }
}

function spawn({ kind, flock, index, route, mirrored }) {
  const enemy = { kind, flock, index, health: ENEMY_TYPES[kind].health, angle: 0, flash: 0, state: 'entering' };
  if (route) {
    enemy.route = createRoute(route.map(([x, y]) => [(mirrored ? 1 - x : x) * width, y * height]));
    enemy.travelled = 0;
    [enemy.x, enemy.y] = pointAlong(enemy.route, 0);
  } else {
    enemy.state = 'returning';
    enemy.x = index < 1 ? -20 : index > 1 ? width + 20 : width / 2;
    enemy.y = -14;
  }
  enemies.push(enemy);
}

function startGame() {
  score = 0;
  level = 1;
  lives = 3;
  nextLife = 5000;
  bolts = 0;
  playerX = width / 2;
  invulnerableFor = 1;
  respawnTimer = intermissionTimer = 0;
  wind = { value: 0, target: 0, timer: 5 };
  startWave();
  setMode('play');
  [294, 370, 440, 587].forEach((note, i) => tone(note, note, 0.2, 'triangle', 0.08, i * 0.1));
}

/* ---------- Interface ---------- */

for (const [kind, { name, points }] of Object.entries(ENEMY_TYPES)) {
  const figure = document.createElement('figure');
  figure.append(renderSprite(kind, 5), name, document.createElement('br'), `${points} pts`);
  byId('bestiary').append(figure);
}

const titleScreen = ['overlay-title', 'overlay-text', 'start-button'].map((id) => byId(id).textContent);

function updateHud() {
  byId('score').textContent = score;
  byId('high-score').textContent = highScore;
  byId('level').textContent = level;
  byId('lives').textContent = lives;
}

function overlayFor(nextMode) {
  if (nextMode === 'title') {
    return titleScreen;
  }
  if (nextMode === 'pause') {
    return ['Pausa', 'El viento espera.', 'Seguir'];
  }
  if (nextMode === 'over') {
    const isRecord = score > 0 && score >= highScore;
    const summary = isRecord
      ? `Nuevo récord: ${score} puntos.`
      : `${score} puntos. Llegaste a la racha ${level}. El récord es ${highScore}.`;
    return ['Fin del vuelo', summary, 'Otra vez'];
  }
  return null;
}

function setMode(nextMode) {
  mode = nextMode;
  updateHud();
  releaseAll(held);
  drag = null;
  const content = overlayFor(nextMode);
  byId('overlay').hidden = !content;
  byId('overlay').className = nextMode === 'title' ? '' : 'is-dimmed';
  if (content) {
    [byId('overlay-title').textContent, byId('overlay-text').textContent, byId('start-button').textContent] = content;
  }
}

function announce(text, x = playerX, y = playerY() - 18) {
  floatingTexts.push({ text, x, y, life: 1.3 });
}

function addScore(points, x, y) {
  score += points;
  if (x !== undefined) {
    announce(points, x, y);
  }
  if (score >= nextLife) {
    lives++;
    nextLife += 10000;
    announce('+1 vida');
    tone(500, 1300, 0.4);
  }
  if (score > highScore) {
    highScore = score;
    saveHighScore(GAME, highScore);
  }
  updateHud();
}

/* ---------- Combat ---------- */

function spawnParticles(x, y, colour, count, speed = 75) {
  for (let i = 0; i < count; i++) {
    const angle = randomBetween(0, TAU);
    const velocity = randomBetween(10, speed);
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity,
      life: randomBetween(0.25, 0.65),
      radius: randomBetween(0.8, 2.4),
      colour: i % 3 ? colour : '#fff',
    });
  }
}

function fireSpark(x, y) {
  if (sparks.length >= 3 + Math.min(level, 6)) {
    return;
  }
  const speed = 84 * difficulty();
  const angle = clamp(Math.atan2(playerX - x, playerY() - y), -0.55, 0.55) + randomBetween(-0.07, 0.07);
  sparks.push({ x, y, vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed });
}

/** Lightning shows its column first, so there is time to move away. */
function callLightning(x, y) {
  strikes.push({ x: clamp(x, 10, width - 10), y, warning: 0.95 / difficulty(), life: 0.28 });
  tone(1500, 1900, 0.3, 'sine', 0.03);
}

function earnBolt(reason) {
  if (bolts < MAX_BOLTS) {
    bolts++;
  }
  announce(reason);
  tone(700, 1700, 0.35);
}

function destroy(enemy) {
  const { points, colour } = ENEMY_TYPES[enemy.kind];
  const isAttacking = enemy.state === 'diving';
  enemy.isGone = true;
  addScore(isAttacking ? points * 2 : points, isAttacking || enemy.kind === 'cloud' ? enemy.x : undefined, enemy.y);
  spawnParticles(enemy.x, enemy.y, colour, 12);
  noise(0.2, 1100);
  tone(520, 130, 0.16, 'triangle', 0.05);
  vibrate(12);

  const flock = flocks[enemy.flock];
  if (flock) {
    flock.remaining--;
    if (flock.remaining === 0 && !flock.formed) {
      addScore(500);
      earnBolt('¡Bandada entera!');
    }
  }
}

function damage(enemy) {
  enemy.health--;
  enemy.flash = 0.12;
  if (enemy.health <= 0) {
    destroy(enemy);
  } else {
    tone(320, 220, 0.09);
  }
}

/** A charged shot jumps from its target to the closest neighbours. */
function chainLightning(origin) {
  bolts--;
  let from = origin;
  const struck = new Set([origin]);
  for (let jump = 0; jump < 4; jump++) {
    const next = enemies
      .filter((enemy) => !enemy.isGone && !struck.has(enemy))
      .map((enemy) => ({ enemy, distance: Math.hypot(enemy.x - from.x, enemy.y - from.y) }))
      .filter(({ distance }) => distance < 62)
      .sort((a, b) => a.distance - b.distance)[0]?.enemy;
    if (!next) {
      break;
    }
    arcs.push({ from: [from.x, from.y], to: [next.x, next.y], life: 0.25 });
    struck.add(next);
    from = next;
  }
  struck.forEach((enemy) => {
    if (!enemy.isGone) {
      enemy.health = 1;
      damage(enemy);
    }
  });
  noise(0.4, 2600);
}

function hitPlayer() {
  if (!isVulnerable()) {
    return;
  }
  lives--;
  updateHud();
  noise(0.9, 500);
  vibrate(120);
  shakeTimer = reducedMotion ? 0 : 0.4;
  spawnParticles(playerX, playerY(), '#e4577c', 36, 115);
  shots = [];
  sparks = [];
  strikes = [];
  respawnTimer = 1.5;
}

function shoot() {
  if (cooldown > 0 || shots.length >= 3) {
    return;
  }
  cooldown = 0.22;
  shots.push({ x: playerX, y: playerY() - 15 });
  tone(880, 330, 0.09, 'triangle', 0.05);
}

/* ---------- Enemy behaviour ---------- */

function startDive(enemy) {
  const side = enemy.x < width / 2 ? -1 : 1;
  const target = clamp(playerX + randomBetween(-20, 20), 14, width - 14);
  enemy.state = 'diving';
  enemy.travelled = 0;
  enemy.hasFired = false;
  if (enemy.kind === 'vane') {
    // Weathervanes stop, take aim and dart in a straight line.
    enemy.wait = 0.55;
    enemy.route = createRoute([
      [enemy.x, enemy.y],
      [(enemy.x + target) / 2, (enemy.y + playerY()) / 2],
      [target, height + 24],
    ]);
  } else if (enemy.kind === 'balloon') {
    enemy.route = createRoute([
      [enemy.x, enemy.y],
      [clamp(enemy.x + side * 24, 14, width - 14), height * 0.5],
      [clamp(target - side * 24, 14, width - 14), height * 0.72],
      [target, height + 24],
    ]);
  } else {
    enemy.route = createRoute([
      [enemy.x, enemy.y],
      [clamp(enemy.x + side * 22, 10, width - 10), enemy.y - 12],
      [clamp(enemy.x + side * 34, 10, width - 10), enemy.y + 16],
      [clamp(target - side * 52, 12, width - 12), height * 0.56],
      [clamp(target + side * 26, 12, width - 12), height * 0.74],
      [target, height + 24],
    ]);
  }
}

function followRoute(enemy, dt) {
  if (enemy.wait > 0) {
    enemy.wait -= dt;
    return;
  }
  const speeds = { kite: 112, vane: 190, balloon: 58 };
  const speed = enemy.state === 'entering' ? 138 : speeds[enemy.kind];
  enemy.travelled += speed * difficulty() * dt;
  [enemy.x, enemy.y] = pointAlong(enemy.route, enemy.travelled);

  const progress = enemy.travelled / enemy.route.length;
  if (enemy.state === 'diving' && !enemy.hasFired && progress > 0.42 && enemy.kind !== 'vane') {
    enemy.hasFired = true;
    fireSpark(enemy.x, enemy.y + 8);
  }
  if (progress >= 1) {
    if (enemy.isGuest) {
      enemy.isGone = true;
    } else if (enemy.state === 'diving') {
      [enemy.x] = formationPosition(enemy);
      enemy.y = -18;
    }
    enemy.state = 'returning';
  }
}

function returnToFormation(enemy, dt) {
  const [x, y] = formationPosition(enemy);
  const distance = Math.hypot(x - enemy.x, y - enemy.y);
  const step = 130 * difficulty() * dt;
  if (enemy.state === 'formed' || distance <= step + 1) {
    [enemy.x, enemy.y] = [x, y];
    if (enemy.state !== 'formed') {
      enemy.state = 'formed';
      if (flocks[enemy.flock]) {
        flocks[enemy.flock].formed = true;
      }
    }
  } else {
    enemy.x += ((x - enemy.x) / distance) * step;
    enemy.y += ((y - enemy.y) / distance) * step;
  }
}

function turnTowardsMotion(enemy, previousX, previousY, dt) {
  const dx = enemy.x - previousX;
  const dy = enemy.y - previousY;
  let desired = 0;
  if (enemy.kind === 'balloon' || enemy.kind === 'cloud') {
    desired = clamp(dx * 0.12, -0.35, 0.35);
  } else if (enemy.state !== 'formed' && (dx || dy)) {
    desired = Math.atan2(dy, dx) - Math.PI / 2;
  } else if (enemy.state === 'formed') {
    desired = -wind.value * 0.35;
  }
  let turn = (desired - enemy.angle) % TAU;
  if (turn > Math.PI) {
    turn -= TAU;
  } else if (turn < -Math.PI) {
    turn += TAU;
  }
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
    turnTowardsMotion(enemy, x, y, dt);
    if (!enemy.isGone && isVulnerable() && Math.hypot(enemy.x - playerX, enemy.y - playerY()) < 15) {
      enemy.health = 1;
      damage(enemy);
      hitPlayer();
    }
  }
}

function planAttacks(dt) {
  if (storm || spawnQueue.length || !isAlive()) {
    return;
  }
  attackTimer -= dt;
  strikeTimer -= dt;
  const formed = enemies.filter(({ state, kind }) => state === 'formed' && kind !== 'cloud');
  const diving = enemies.filter(({ state }) => state === 'diving').length;
  if (attackTimer <= 0 && formed.length && diving < 2 + Math.min(Math.floor(level / 2), 3)) {
    attackTimer = (randomBetween(0.9, 2) / difficulty()) * (enemies.length < 7 ? 0.6 : 1);
    startDive(pick(formed));
    tone(620, 240, 0.4, 'sine', 0.05);
  }
  const clouds = enemies.filter(({ state, kind }) => state === 'formed' && kind === 'cloud');
  if (strikeTimer <= 0 && clouds.length) {
    strikeTimer = randomBetween(2.4, 4) / difficulty();
    const cloud = clouds.reduce((a, b) => (Math.abs(a.x - playerX) < Math.abs(b.x - playerX) ? a : b));
    callLightning(cloud.x + clamp(playerX - cloud.x, -34, 34), cloud.y + 8);
  }
}

/* ---------- Boss ---------- */

const isEyeOpen = () => storm.clock % 4.6 > 2;

function stormPuffs() {
  return Array.from({ length: storm.puffs }, (_, i) => {
    const angle = storm.clock * 0.9 + (i * TAU) / storm.puffs;
    return [storm.x + Math.cos(angle) * 46, storm.y + Math.sin(angle) * 22 + 6];
  });
}

function updateStorm(dt) {
  storm.clock += dt;
  storm.flash -= dt;
  storm.x = width / 2 + Math.sin(storm.clock * 0.5) * (width / 2 - 62);
  storm.y += ((isLandscape ? 48 : 72) - storm.y) * Math.min(1, dt * 1.4);
  if (introTimer > 0 || !isAlive()) {
    return;
  }
  storm.volley -= dt;
  if (storm.volley > 0) {
    return;
  }
  storm.volley = 1.5 / difficulty();
  if (isEyeOpen()) {
    fireSpark(storm.x, storm.y + 16);
  } else {
    callLightning(playerX, storm.y + 18);
    if (enemies.length < 3) {
      const kite = { kind: 'kite', flock: -1, index: 0, health: 1, angle: 0, flash: 0, isGuest: true };
      kite.x = storm.x;
      kite.y = storm.y;
      startDive(kite);
      enemies.push(kite);
    }
  }
}

/** Returns true when the shot is spent. */
function hitStorm(shot) {
  if (stormPuffs().some(([x, y]) => Math.hypot(shot.x - x, shot.y - y) < 9)) {
    spawnParticles(shot.x, shot.y, '#a9b8dc', 3, 40);
    return true;
  }
  if (Math.hypot((shot.x - storm.x) / 1.5, shot.y - storm.y) > 20) {
    return false;
  }
  if (!isEyeOpen()) {
    tone(260, 200, 0.06, 'triangle', 0.04);
    return true;
  }
  storm.health -= bolts > 0 ? 4 : 1;
  if (bolts > 0) {
    bolts--;
    noise(0.4, 2600);
  }
  storm.flash = 0.1;
  tone(420, 260, 0.08);
  if (storm.health <= 0) {
    const { x, y } = storm;
    storm = null;
    sparks = [];
    strikes = [];
    enemies.forEach(destroy);
    addScore(3000, x, y);
    for (let i = 0; i < 6; i++) {
      spawnParticles(x + randomBetween(-34, 34), y + randomBetween(-16, 16), '#ffe14d', 16, 130);
    }
    noise(1.2, 800);
    vibrate(200);
    shakeTimer = reducedMotion ? 0 : 0.5;
  }
  return true;
}

/* ---------- Simulation ---------- */

function updateWind(dt) {
  wind.timer -= dt;
  if (wind.timer <= 0) {
    wind.timer = randomBetween(5, 9);
    const strength = Math.min(0.5 + level * 0.07, 1);
    wind.target = wind.target ? 0 : pick([-1, 1]) * strength;
    if (wind.target) {
      noise(0.9, 380);
    }
  }
  wind.value += (wind.target - wind.value) * Math.min(1, dt * 1.5);
}

function updateEffects(dt) {
  shakeTimer = Math.max(0, shakeTimer - dt);
  particles = particles.filter((particle) => {
    particle.life -= dt;
    particle.x += (particle.vx + wind.value * 30) * dt;
    particle.y += particle.vy * dt;
    return particle.life > 0;
  });
  floatingTexts = floatingTexts.filter((item) => {
    item.life -= dt;
    item.y -= 12 * dt;
    return item.life > 0;
  });
  arcs = arcs.filter((arc) => (arc.life -= dt) > 0);
}

function updatePlayer(dt) {
  if (!isAlive()) {
    respawnTimer -= dt;
    if (isAlive()) {
      if (lives <= 0) {
        tone(330, 60, 1);
        setMode('over');
        return;
      }
      playerX = width / 2;
      invulnerableFor = 2;
    }
    return;
  }
  const push = intermissionTimer > 0 ? 0 : wind.value * 16;
  playerX = clamp(playerX + ((held.right - held.left) * 130 + push) * dt, 15, width - 15);
  if ((held.fire || drag) && intermissionTimer <= 0) {
    shoot();
  }
}

function updateShots(dt) {
  shots = shots.filter((shot) => {
    // Two steps per frame, so that fast shots never skip a target.
    for (let step = 0; step < 2; step++) {
      shot.x += (wind.value * 42 * dt) / 2;
      shot.y -= 145 * dt;
      if (shot.y < -6) {
        return false;
      }
      const target = enemies.find(
        (enemy) => !enemy.isGone && Math.abs(enemy.x - shot.x) < 10 && Math.abs(enemy.y - shot.y) < 10,
      );
      if (target) {
        if (bolts > 0) {
          chainLightning(target);
        } else {
          damage(target);
        }
        return false;
      }
      if (storm && hitStorm(shot)) {
        return false;
      }
    }
    return true;
  });
}

function updateHazards(dt) {
  sparks = sparks.filter((spark) => {
    spark.x += (spark.vx + wind.value * 14) * dt;
    spark.y += spark.vy * dt;
    if (isVulnerable() && Math.hypot(spark.x - playerX, spark.y - playerY()) < 9) {
      spark.hasHit = true;
    }
    return spark.y < height + 8;
  });
  strikes = strikes.filter((strike) => {
    if (strike.warning > 0) {
      strike.warning -= dt;
      if (strike.warning <= 0) {
        noise(0.5, 3000);
      }
      return true;
    }
    if (isVulnerable() && Math.abs(strike.x - playerX) < 12) {
      strike.hasHit = true;
    }
    strike.life -= dt;
    return strike.life > 0;
  });
  if ([...sparks, ...strikes].some(({ hasHit }) => hasHit)) {
    hitPlayer();
  }
}

function finishWave() {
  const points = level % STORM_EVERY === 0 ? 1000 : 200 * level;
  intermissionTimer = 2.2;
  sparks = [];
  strikes = [];
  banner = [level % STORM_EVERY ? 'Cielo despejado' : '¡Tormenta disuelta!', `+${points} puntos`];
  addScore(points);
  [440, 587, 740].forEach((note, i) => tone(note, note, 0.2, 'triangle', 0.08, i * 0.1));
}

function update(dt) {
  time += dt;
  updateEffects(dt);
  if (mode !== 'play') {
    return;
  }
  invulnerableFor -= dt;
  cooldown -= dt;
  introTimer -= dt;
  updateWind(dt);
  updatePlayer(dt);
  if (mode !== 'play') {
    return;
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
  spawnQueue = spawnQueue.filter((entry) => {
    entry.delay -= dt;
    if (entry.delay > 0) {
      return true;
    }
    spawn(entry);
    return false;
  });
  updateEnemies(dt);
  planAttacks(dt);
  if (storm) {
    updateStorm(dt);
  }
  updateShots(dt);
  updateHazards(dt);
  enemies = enemies.filter(({ isGone }) => !isGone);
  if (!enemies.length && !spawnQueue.length && !storm && isAlive()) {
    finishWave();
  }
}

/* ---------- Rendering ---------- */

let spriteCache = {};
let sky;
let cloudBanks = [];

function renderSprite(name, scale, frame = 0, variant) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = Math.ceil(CELL * scale);
  const pen = sprite.getContext('2d');
  pen.scale(scale, scale);
  pen.translate(CELL / 2, CELL / 2);
  ART[name](pen, frame, variant);
  return sprite;
}

function renderSprites() {
  spriteCache = {};
  for (const name in ART) {
    spriteCache[name] = [0, 1].map((frame) => renderSprite(name, pixelRatio, frame));
  }
  spriteCache.hurtCloud = [0, 1].map((frame) => renderSprite('cloud', pixelRatio, frame, true));
}

function drawSprite(name, frame, x, y, angle = 0, size = 1) {
  const side = CELL * size;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.drawImage(spriteCache[name][frame], -side / 2, -side / 2, side, side);
  ctx.restore();
}

function createLayer(paint) {
  const layer = document.createElement('canvas');
  layer.width = canvas.width;
  layer.height = canvas.height;
  const pen = layer.getContext('2d');
  pen.scale(pixelRatio, pixelRatio);
  paint(pen);
  return layer;
}

function paintSky(pen) {
  const gradient = pen.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, '#142a5c');
  gradient.addColorStop(0.5, '#34599f');
  gradient.addColorStop(0.82, '#7d83bd');
  gradient.addColorStop(1, '#d58f9f');
  pen.fillStyle = gradient;
  pen.fillRect(0, 0, width, height);
  for (let i = 0; i < 26; i++) {
    dot(pen, (i * 67.3) % width, (i * i * 7.1) % (height * 0.4), 0.6, '#ffffff66');
  }
}

/** Repeats sideways: the first and last clouds match across the edge. */
function paintCloudBank(pen, baseline, colour, light, seed) {
  for (let i = 0; i < 9; i++) {
    const x = (i * width) / 8;
    const radius = 15 + 9 * Math.abs(Math.sin(((i % 8) + 1) * seed));
    for (const [offset, fill] of [
      [0, colour],
      [-3, light],
    ]) {
      dot(pen, x + offset, baseline + offset, radius + offset, fill);
    }
  }
  pen.fillStyle = colour;
  pen.fillRect(0, baseline + 4, width, height);
}

function paintBackdrop() {
  sky = createLayer(paintSky);
  cloudBanks = [
    { speed: 5, layer: createLayer((pen) => paintCloudBank(pen, height - 14, '#8f86b8', '#a79cc8', 2.3)) },
    { speed: 11, layer: createLayer((pen) => paintCloudBank(pen, height + 6, '#c99bb2', '#e6bcc4', 4.1)) },
  ];
}

let cloudDrift = 0;

function drawBackdrop(dt) {
  ctx.drawImage(sky, 0, 0);
  if (!reducedMotion && mode !== 'pause') {
    cloudDrift += (1 + wind.value * 4) * dt;
  }
  for (const { speed, layer } of cloudBanks) {
    const offset = ((((cloudDrift * speed) % width) + width) % width) * pixelRatio;
    ctx.drawImage(layer, offset, 0);
    ctx.drawImage(layer, offset - layer.width, 0);
  }
}

/** Streaks show where the wind blows and how strongly. */
function drawWind() {
  const strength = Math.abs(wind.value);
  if (strength < 0.08) {
    return;
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.9;
  for (let i = 0; i < 14; i++) {
    const span = width + 60;
    const travel = reducedMotion ? 0 : time * (90 + (i % 4) * 30) * Math.sign(wind.value);
    const x = ((((i * 83 + travel) % span) + span) % span) - 30;
    const y = ((i * 47) % (height - 60)) + 14;
    ctx.globalAlpha = 0.1 + strength * 0.22;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - Math.sign(wind.value) * (10 + strength * 20), y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawLightning(x, top, bottom, thickness) {
  const points = [];
  for (let y = top; y < bottom; y += 13) {
    points.push([x + randomBetween(-5, 5), y]);
  }
  points.push([x, bottom]);
  const trace = (pen) => points.forEach(([px, py], i) => pen[i ? 'lineTo' : 'moveTo'](px, py));
  shape(ctx, null, trace, thickness * 3, '#ffe14d66');
  shape(ctx, null, trace, thickness, '#fffbe0');
}

function drawStrikes() {
  for (const strike of strikes) {
    if (strike.warning > 0) {
      ctx.fillStyle = Math.floor(time * 12) % 2 ? '#ffe14d3d' : '#ffe14d1f';
      ctx.fillRect(strike.x - 9, strike.y, 18, height - strike.y);
      shape(ctx, '#ffe14d', poly(strike.x - 5, height - 5, strike.x + 5, height - 5, strike.x, height - 13));
    } else {
      drawLightning(strike.x, strike.y, height, 2.6);
    }
  }
  for (const { from, to } of arcs) {
    const middle = [(from[0] + to[0]) / 2 + randomBetween(-6, 6), (from[1] + to[1]) / 2 + randomBetween(-6, 6)];
    const trace = (pen) => {
      pen.moveTo(...from);
      pen.lineTo(...middle);
      pen.lineTo(...to);
    };
    shape(ctx, null, trace, 5, '#ffe14d66');
    shape(ctx, null, trace, 1.8, '#fffbe0');
  }
}

function drawStorm() {
  const { x, y, flash, health, maxHealth } = storm;
  const open = isEyeOpen();
  const cloud = flash > 0 ? '#fff' : '#4a5a8c';
  for (const [dx, dy, radius] of [
    [-26, 5, 13],
    [26, 5, 13],
    [-15, -9, 17],
    [15, -9, 17],
    [0, 4, 21],
    [0, -14, 15],
  ]) {
    dot(ctx, x + dx, y + dy, radius, cloud);
  }
  for (const [dx, dy, radius] of [
    [-28, 1, 8],
    [-18, -14, 11],
    [2, -20, 10],
    [18, -14, 9],
  ]) {
    dot(ctx, x + dx, y + dy, radius, flash > 0 ? '#fff' : '#7f90c0');
  }
  shape(ctx, '#fff', (pen) => pen.ellipse(x, y, 15, open ? 10 : 1.6, 0, 0, TAU), 2);
  if (open) {
    const look = clamp((playerX - x) / 14, -6, 6);
    dot(ctx, x + look, y + 1, 7, '#ff6a2b');
    dot(ctx, x + look, y + 1, 3.2, INK);
    dot(ctx, x + look - 2, y - 1.5, 1.5, '#fff');
  }
  for (const [px, py] of stormPuffs()) {
    drawSprite('puff', 0, px, py, 0, 1.1);
  }
  ctx.fillStyle = '#1a1d45';
  ctx.fillRect(x - 28, y + 36, 56, 4);
  ctx.fillStyle = '#ffe14d';
  ctx.fillRect(x - 28, y + 36, (56 * health) / maxHealth, 4);
}

function drawText(text, x, y, size, fill) {
  ctx.font = `400 ${size}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size / 5;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function drawPlayer() {
  const isBlinking = mode === 'play' && invulnerableFor > 0 && Math.floor(time * 9) % 2;
  if (!isAlive() || mode === 'over' || isBlinking) {
    return;
  }
  drawSprite('plane', Math.floor(time * 20) % 2, playerX, playerY(), wind.value * 0.12);
}

function drawBolts() {
  if (mode !== 'play' && mode !== 'pause') {
    return;
  }
  for (let i = 0; i < MAX_BOLTS; i++) {
    ctx.globalAlpha = i < bolts ? 1 : 0.22;
    drawSprite('bolt', 0, 11 + i * 12, 13, 0, 0.8);
  }
  ctx.globalAlpha = 1;
}

function draw(dt) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawBackdrop(dt);
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  if (shakeTimer > 0) {
    ctx.translate(randomBetween(-2, 2), randomBetween(-2, 2));
  }
  if (mode !== 'title') {
    drawWind();
    if (storm) {
      drawStorm();
    }
    const frame = Math.floor(time * 5);
    for (const enemy of enemies) {
      const isHurt = enemy.kind === 'cloud' && enemy.flash > 0;
      const shiver = enemy.wait > 0 ? Math.sin(time * 60) : 0;
      drawSprite(isHurt ? 'hurtCloud' : enemy.kind, (frame + enemy.index) % 2, enemy.x + shiver, enemy.y, enemy.angle);
    }
    shots.forEach(({ x, y }) => drawSprite('shot', 0, x, y, wind.value * 0.15));
    if (bolts > 0) {
      shots.forEach(({ x, y }) => drawSprite('bolt', 0, x, y, 0, 0.55));
    }
    drawStrikes();
    sparks.forEach(({ x, y }) => drawSprite('spark', 0, x, y));
  }
  drawPlayer();
  for (const { x, y, radius, colour, life } of particles) {
    ctx.globalAlpha = Math.min(1, life * 3);
    dot(ctx, x, y, radius, colour);
  }
  ctx.globalAlpha = 1;
  drawBolts();
  floatingTexts.forEach(({ text, x, y }) => drawText(text, clamp(x, 48, width - 48), y, 10, '#fff'));
  if (mode === 'play' && (introTimer > 0 || intermissionTimer > 0)) {
    const y = height * 0.56;
    drawText(banner[0], width / 2, y, banner[0].length > 16 ? 15 : 20, '#fff6e6');
    drawText(banner[1], width / 2, y + 17, 11, '#ffe14d');
  }
}

let lastFrame = 0;

function frame(now) {
  const dt = Math.min(0.033, (now - lastFrame) / 1000 || 0);
  lastFrame = now;
  if (mode !== 'pause') {
    update(dt);
  }
  draw(dt);
  requestAnimationFrame(frame);
}

function resize() {
  const bounds = byId('viewport').getBoundingClientRect();
  if (!bounds.width || !bounds.height) {
    return;
  }
  const ratio = bounds.width / bounds.height;
  const landscape = ratio > 1.05;
  const nextWidth = landscape ? clamp(215 * ratio, 228, 370) : 220;
  const nextHeight = landscape ? 215 : clamp(220 / ratio, 250, 370);
  const zoom = Math.min(bounds.width / nextWidth, bounds.height / nextHeight);
  const nextRatio = zoom * Math.min(devicePixelRatio || 1, 2.5);
  const isSame =
    Math.abs(nextWidth - width) < 0.5 && Math.abs(nextHeight - height) < 0.5 && Math.abs(nextRatio - pixelRatio) < 0.01;
  if (sky && isSame) {
    return;
  }
  const hasTurned = sky && landscape !== isLandscape;
  playerX = clamp((playerX * nextWidth) / width, 15, nextWidth - 15);
  width = nextWidth;
  height = nextHeight;
  pixelRatio = nextRatio;
  isLandscape = landscape;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  canvas.style.width = `${width * zoom}px`;
  canvas.style.height = `${height * zoom}px`;
  renderSprites();
  paintBackdrop();

  if (hasTurned) {
    shots = [];
    sparks = [];
    strikes = [];
    enemies = enemies.filter(({ isGuest }) => !isGuest);
    for (const enemy of enemies) {
      if (enemy.state !== 'formed') {
        enemy.state = 'returning';
        enemy.x = clamp(enemy.x, 0, width);
        enemy.y = clamp(enemy.y, -18, height * 0.5);
      }
    }
    if (mode === 'play') {
      setMode('pause');
    }
  }
}

/* ---------- Input ---------- */

canvas.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  audio.wake();
  if (mode === 'play') {
    drag = { id: event.pointerId, x: event.clientX };
    canvas.setPointerCapture(event.pointerId);
  }
});

canvas.addEventListener('pointermove', (event) => {
  if (event.pointerId !== drag?.id) {
    return;
  }
  if (isAlive()) {
    const distance = ((event.clientX - drag.x) * width) / canvas.clientWidth;
    playerX = clamp(playerX + distance * 1.25, 15, width - 15);
  }
  drag.x = event.clientX;
});

for (const type of ['pointerup', 'pointercancel']) {
  canvas.addEventListener(type, (event) => {
    if (event.pointerId === drag?.id) {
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
  held,
  audio,
  isPlaying: () => mode === 'play',
  onTogglePause: togglePause,
  onStart: () => (mode === 'pause' ? setMode('play') : startGame()),
  onAway: () => mode === 'play' && setMode('pause'),
});

resize();
playerX = width / 2;
setMode('title');
new ResizeObserver(resize).observe(byId('viewport'));
requestAnimationFrame(frame);
