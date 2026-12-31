import { TAU, clamp } from '../../shared/math.js';
import { createArcade } from '../../shared/arcade.js';
import { drawForming } from '../../shared/gunner.js';
import { BOSSES } from './bosses.js';
import { SONG } from './song.js';
import { ART, CELL, INK, box, dot, poly, shape } from './sprites.js';

const SCROLL = 34;
const MAX_WEAPON = 4;
const MAX_SHOTS = 28;
const TURRET = { points: 120, health: 5, radius: 11 };
const TURRET_OFFSETS = [-46, 2, 46];
const HULL = { width: 84, length: 176 };

const ENEMY_TYPES = {
  dart: { points: 30, colour: '#c7ced8', health: 1, radius: 10 },
  hunter: { points: 70, colour: '#8d99ab', health: 3, radius: 14 },
  harpoon: { points: 110, colour: '#7fb0d8', health: 4, radius: 13 },
  shield: { points: 130, colour: '#e8453c', health: 5, radius: 15 },
  mine: { points: 90, colour: '#ffd84a', health: 4, radius: 13 },
};

let player = { x: 110, y: 260 };
let weapon = 1;
let shots = [];
let lances = [];
let bullets = [];
let enemies = [];
let warships = [];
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
  heldPace: 0.27,
  extraLife: 6000,
  song: SONG,
  bestiary: [
    { sprite: 'dart', name: 'Dardo', points: 30 },
    { sprite: 'hunter', name: 'Cazador', points: 70 },
    { sprite: 'mine', name: 'Mina', points: 90 },
    { sprite: 'harpoon', name: 'Arponero', points: 110 },
    { sprite: 'shield', name: 'Escudero', points: 130 },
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
    nextFrontIn = 3;
    arcade.showBanner('Línea rota', 'Frente completado', 2.4);
  },
});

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
  const veterans = [
    { time: 10.5, kind: 'harpoon', x: flip(0.66) },
    { time: 22.5, kind: 'shield', x: flip(0.4) },
    { time: 33, kind: 'harpoon', x: flip(0.6) },
    { time: 37, kind: 'shield', x: flip(0.3) },
  ].slice(0, Math.min(4, level + 1));
  return [
    ...veterans,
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
    { time: 49, kind: 'boss' },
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
  } else if (kind === 'boss') {
    const boss = BOSSES[(arcade.level - 1) % BOSSES.length];
    fight.start(boss, Math.floor((arcade.level - 1) / BOSSES.length));
    arcade.showBanner(boss.name, boss.hint, 2.4);
    audio.tone(98, 73, 1.1, 'sawtooth', 0.05);
  } else {
    const { health } = ENEMY_TYPES[kind];
    enemies.push({ kind, side, x: width * x, baseX: width * x, y: -22, age: 0, health, flash: 0, volley: 1 });
  }
}

function start() {
  weapon = 1;
  nextFrontIn = 0;
  shots = [];
  lances = [];
  bullets = [];
  enemies = [];
  warships = [];
  fight.clear();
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
  for (const item of [player, ...enemies, ...shots, ...lances, ...bullets, ...warships]) {
    item.x *= scaleX;
    item.y *= scaleY;
  }
  enemies.forEach((enemy) => (enemy.baseX *= scaleX));
  move(0, 0);
}

/* ---------- Combat ---------- */

function shoot() {
  if (shots.length >= MAX_SHOTS) {
    return;
  }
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

/** The strong shot: a lance that goes through everything in its way, plates included. */
function throwLance(charge) {
  const power = Math.ceil(charge * (4 + weapon * 2));
  lances.push({ x: player.x, y: player.y - 22, charge, power, struck: new Set() });
  arcade.burst(player.x, player.y - 18, '#5fe0d0', 8, 70);
  arcade.shake(charge === 1 ? 0.12 : 0);
  audio.tone(900, 120, 0.35, 'sawtooth', 0.05);
  audio.noise(0.2, 1800);
}

function updateLances(dt) {
  lances = lances.filter((lance) => {
    const reach = 4 + lance.charge * 6;
    const strike = (target, x, y, radius, hurt) => {
      if (!lance.struck.has(target) && Math.hypot(x - lance.x, y - lance.y) < radius + reach) {
        lance.struck.add(target);
        hurt();
      }
    };
    for (let step = 0; step < 2; step++) {
      lance.y -= 190 * dt;
      for (const enemy of enemies.filter(({ isGone }) => !isGone)) {
        strike(enemy, enemy.x, enemy.y, ENEMY_TYPES[enemy.kind].radius, () => damage(enemy, lance.power));
      }
      for (const warship of warships) {
        for (const turret of warship.turrets.filter(({ health }) => health > 0)) {
          const [x, y] = turretPosition(warship, turret);
          strike(turret, x, y, TURRET.radius, () => damageTurret(warship, turret, lance.power));
        }
      }
      if (fight.hit({ x: lance.x, y: lance.y, isPiercing: lance.charge === 1 }, lance.power)) {
        return false;
      }
    }
    return lance.y > -40;
  });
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
    fight.clearHazards();
    weapon = Math.max(1, weapon - 1);
  }
}

const turretPosition = (warship, { offset }) => [warship.x, warship.y + offset];

function damageTurret(warship, turret, amount = 1) {
  const [x, y] = turretPosition(warship, turret);
  turret.health -= amount;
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

/* ---------- Simulation ---------- */

function updatePlayer(dt) {
  const due = arcade.pullTrigger(dt);
  if (!arcade.isAlive()) {
    return;
  }
  const [x, y] = arcade.direction();
  move(x * 135 * dt, y * 135 * dt);
  for (let i = 0; i < due.shots; i++) {
    shoot();
  }
  if (due.released) {
    throwLance(due.released);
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
  /** Keeps its distance and burns a whole column after a warning. */
  harpoon(enemy, dt, pace) {
    const isLeaving = enemy.age > 11;
    enemy.y += isLeaving ? 60 * dt : (arcade.height * 0.2 - enemy.y) * Math.min(1, dt * 1.5);
    if (!enemy.isCharging) {
      enemy.x += clamp(player.x - enemy.x, -26, 26) * dt * 1.4;
    }
    if (enemy.volley <= 0 && !isLeaving) {
      enemy.volley = 3.4 / pace;
      enemy.isCharging = 1.5 / pace;
      const { x, y } = enemy;
      fight.act.beam([x, y + 14, x, arcade.height + 10], { width: 11, colour: '#7fb0d8' });
    }
    enemy.isCharging = Math.max(0, (enemy.isCharging ?? 0) - dt);
  },
  /** Hides behind its plate and only opens it to shoot. */
  shield(enemy, dt, pace) {
    enemy.y += 24 * pace * dt;
    enemy.x = enemy.baseX + Math.sin(enemy.age * 0.7) * arcade.width * 0.16;
    enemy.isOpen = enemy.age % 2.8 > 1.4;
    if (enemy.isOpen && enemy.volley <= 0 && enemy.y < player.y - 40) {
      enemy.volley = 2.2 / pace;
      const aim = angleToPlayer(enemy.x, enemy.y);
      [-0.25, 0, 0.25].forEach((spread) => fireAt(enemy.x, enemy.y + 12, aim + spread, 76));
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
      if (target?.kind === 'shield' && !target.isOpen) {
        arcade.burst(shot.x, shot.y, '#ffffff', 2, 40);
        audio.tone(1500, 1400, 0.03, 'square', 0.02);
        return false;
      }
      if (target) {
        damage(target);
        return false;
      }
      if (hitWarship(shot) || fight.hit(shot)) {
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
  scrolled += dt * SCROLL;
  updatePlayer(dt);
  if (nextFrontIn > 0) {
    nextFrontIn -= dt;
    if (nextFrontIn <= 0) {
      arcade.setLevel(arcade.level + 1);
      startFront();
    }
  } else if (!fight.boss) {
    clock += dt;
    while (script.length && script[0].time <= clock) {
      spawn(script.shift());
    }
  }
  updateWarships(dt);
  updateEnemies(dt);
  fight.update(dt);
  arcade.setTense(Boolean(fight.boss));
  updateShots(dt);
  updateLances(dt);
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

function drawWeapon() {
  const { ctx, height } = arcade;
  for (let i = 1; i < MAX_WEAPON; i++) {
    ctx.globalAlpha = i < weapon ? 1 : 0.3;
    arcade.sprite('cell', i * 15 - 3, height - 12, { size: 0.8 });
  }
  ctx.globalAlpha = 1;
}

function drawLance(x, y, charge) {
  const { ctx } = arcade;
  const [length, half] = [16 + charge * 22, 2 + charge * 3];
  shape(ctx, '#5fe0d066', poly(x, y - 8, x - half * 1.8, y + 8, x, y + length * 1.7, x + half * 1.8, y + 8));
  shape(
    ctx,
    '#5fe0d0',
    poly(x, y - 12, x - half * 1.5, y, x - half * 0.5, y + length, x + half * 0.5, y + length, x + half * 1.5, y),
  );
  shape(ctx, '#fff', poly(x, y - 9, x - half * 0.6, y, x, y + length * 0.7, x + half * 0.6, y));
}

/** The lance grows out of the nose, point first. */
function drawCharge() {
  const charge = arcade.charge();
  if (charge > 0) {
    const { x, y } = player;
    const shiver = charge === 1 && !arcade.reducedMotion ? Math.sin(arcade.time * 50) * 0.7 : 0;
    drawForming(arcade.ctx, x, y - 22, charge, arcade.reducedMotion ? 0 : arcade.time, '#5fe0d0');
    drawLance(x + shiver, y - 18 - charge * 12, charge * 0.7);
  }
}

function draw() {
  const { time } = arcade;
  drawScrolling(ground, 1);
  drawScrolling(dust, 2.4);
  if (arcade.mode === 'title') {
    return;
  }
  drawWarships();
  fight.draw();
  for (const { kind, x, y, flash, isOpen } of enemies) {
    const frame = kind === 'shield' ? Number(isOpen) : time * 5;
    arcade.shadow(kind, x + 9, y + 15, frame);
    arcade.sprite(kind, x, y, { frame, flash: flash > 0 });
  }
  shots.forEach(({ x, y, angle }) => arcade.sprite('shot', x, y, { angle }));
  lances.forEach(({ x, y, charge }) => drawLance(x, y, charge));
  if (arcade.isPlayerVisible()) {
    arcade.shadow('fighter', player.x + 9, player.y + 15);
    drawCharge();
    arcade.sprite('fighter', player.x, player.y, { frame: time * 14 });
  }
  bullets.forEach(({ x, y }) => arcade.sprite('bullet', x, y));
  drawWeapon();
}

arcade.run();
