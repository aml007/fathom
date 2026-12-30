import { TAU, clamp, randomBetween } from './math.js';

const BAR_WIDTH = 90;

/**
 * Boss fights and telegraphed attacks, shared by every game.
 *
 * The host tells the fight where things are and what a hit means. Each boss is
 * a plain definition:
 *   name, hint, health, points, colour, rest (seconds between attacks)
 *   enter(boss)          sets its own state and, optionally, `boss.parts`
 *   move(boss, dt, act)  places the boss
 *   weak(boss)           circles [x, y, radius] that take damage right now
 *   armour(boss)         circles that stop shots without damage
 *   place(boss, index)   position of a breakable part
 *   attacks              functions (boss, act), used in turns
 *   draw(ctx, boss)      its picture
 */
export function createBossFight(host) {
  let boss = null;
  let beams = [];
  let debris = [];

  const { ctx } = host;
  const near = (x, y, [circleX, circleY, radius], margin = 0) => Math.hypot(x - circleX, y - circleY) < radius + margin;

  /** What bosses can do. Angles follow the canvas: 0 points right, PI / 2 points down. */
  const act = {
    get view() {
      return host.view();
    },
    get player() {
      return host.player();
    },
    get pace() {
      return host.pace();
    },
    tone: host.tone,
    noise: host.noise,
    burst: host.burst,
    shake: host.shake,
    push: host.push,
    aim(x, y) {
      const player = host.player();
      return Math.atan2(player.y - y, player.x - x);
    },
    shoot: (x, y, angle, speed = 80) => host.shoot(x, y, angle, speed * host.pace()),
    fan(x, y, count, spread, speed) {
      const centre = act.aim(x, y);
      for (let i = 0; i < count; i++) {
        act.shoot(x, y, centre + (i - (count - 1) / 2) * spread, speed);
      }
    },
    /** A circle of shots with a hole: `gap` shots are missing around the `gapAngle`. */
    ring(x, y, count, speed, gapAngle = 0, gap = 0) {
      for (let i = 0; i < count; i++) {
        const steps = Math.min(i, count - i);
        if (steps >= gap / 2) {
          act.shoot(x, y, gapAngle + (i * TAU) / count, speed);
        }
      }
    },
    /** Draws a thin line first and only then becomes dangerous. `trace` returns [x1, y1, x2, y2]. */
    beam(trace, { warning = 0.9, life = 0.35, width = 12, colour = '#ff8a3c' } = {}) {
      const line = typeof trace === 'function' ? trace : () => trace;
      beams.push({ line, warning: warning / host.pace(), life, width, colour });
      host.tone(1300, 1700, 0.25, 'sine', 0.03);
    },
    /** Loose objects: they can fall, chase the player and be shot down. */
    throw(item) {
      if (debris.length < 14) {
        debris.push({ vx: 0, vy: 0, gravity: 0, chase: 0, radius: 8, health: 1, points: 20, age: 0, ...item });
      }
    },
    countDebris: () => debris.length,
  };

  function start(definition, tier = 0) {
    const health = Math.round(definition.health * (1 + tier * 0.35));
    boss = { definition, tier, x: host.view().width / 2, y: -50, clock: 0, flash: 0, turn: 0 };
    Object.assign(boss, { health, maxHealth: health, attackIn: 2.4, parts: [] });
    beams = [];
    debris = [];
    definition.enter?.(boss, act);
    boss.parts.forEach((part) => (part.flash = 0));
  }

  function clear() {
    boss = null;
    beams = [];
    debris = [];
  }

  function defeat() {
    const { x, y, definition, tier } = boss;
    clear();
    host.score(definition.points + tier * 1000, x, y);
    for (let i = 0; i < 7; i++) {
      host.burst(x + randomBetween(-38, 38), y + randomBetween(-24, 24), definition.colour, 14);
    }
    host.shake(0.55);
    host.noise(1.3, 800);
    host.tone(500, 60, 1, 'triangle', 0.07);
    host.onDefeat(definition);
  }

  function hurt(amount) {
    boss.health -= amount;
    boss.flash = 0.1;
    boss.definition.onHit?.(boss, act);
    host.tone(430, 280, 0.07);
    if (boss.health <= 0) {
      defeat();
    }
  }

  function damagePart(index, amount) {
    const part = boss.parts[index];
    const [x, y] = boss.definition.place(boss, index);
    part.health -= amount;
    part.flash = 0.1;
    host.tone(520, 380, 0.06);
    if (part.health <= 0) {
      host.score(300, x, y);
      host.burst(x, y, boss.definition.colour, 18);
      host.noise(0.4, 1000);
    }
  }

  const findPart = (x, y, margin) =>
    boss.parts.findIndex(
      (part, i) => part.health > 0 && near(x, y, [...boss.definition.place(boss, i), part.radius], margin),
    );

  /** Returns true when the shot is spent. Piercing shots ignore armour while the boss has a weak point open. */
  function hit({ x, y, isPiercing }, amount = 1) {
    const target = debris.find((item) => near(x, y, [item.x, item.y, item.radius], 3));
    if (target) {
      target.health -= amount;
      if (target.health <= 0) {
        target.isGone = true;
        host.score(target.points);
        host.burst(target.x, target.y, target.colour, 8);
        host.noise(0.12, 1500);
      }
      return true;
    }
    if (!boss) {
      return false;
    }
    const part = findPart(x, y, 2);
    if (part >= 0) {
      damagePart(part, amount);
      return true;
    }
    const weak = boss.definition.weak(boss);
    if (weak.some((circle) => near(x, y, circle, 2))) {
      hurt(amount);
      return true;
    }
    if (boss.definition.armour?.(boss).some((circle) => near(x, y, circle))) {
      host.burst(x, y, '#ffffff', 2);
      host.tone(1500, 1400, 0.03, 'square', 0.02);
      return !(isPiercing && weak.length);
    }
    return false;
  }

  /** Area damage, for weapons that explode. Returns whether anything was hurt. */
  function blast(x, y, radius, amount = 1) {
    let didHurt = false;
    for (const item of debris) {
      if (near(x, y, [item.x, item.y, item.radius], radius)) {
        item.isGone = didHurt = true;
        host.score(item.points);
        host.burst(item.x, item.y, item.colour, 8);
      }
    }
    if (boss) {
      const part = findPart(x, y, radius);
      if (part >= 0) {
        damagePart(part, amount);
        didHurt = true;
      } else if (boss.definition.weak(boss).some((circle) => near(x, y, circle, radius))) {
        hurt(amount);
        didHurt = true;
      }
    }
    return didHurt;
  }

  /** Whether something solid of the boss is at this point. */
  function touches(x, y, margin = 0) {
    if (!boss) {
      return false;
    }
    const { weak, armour, body } = boss.definition;
    const circles = [...weak(boss), ...(armour?.(boss) ?? []), ...(body?.(boss) ?? [])];
    return circles.some((circle) => near(x, y, circle, margin)) || findPart(x, y, margin) >= 0;
  }

  function distanceToLine(x, y, [x1, y1, x2, y2]) {
    const [dx, dy] = [x2 - x1, y2 - y1];
    const along = clamp(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(x - x1 - dx * along, y - y1 - dy * along);
  }

  function updateBoss(dt) {
    const { definition } = boss;
    boss.clock += dt;
    boss.flash -= dt;
    boss.parts.forEach((part) => (part.flash -= dt));
    definition.move(boss, dt, act);
    boss.attackIn -= dt;
    if (boss.attackIn > 0 || !host.isAlive()) {
      return;
    }
    const isAngry = boss.health < boss.maxHealth / 2;
    boss.attackIn = (definition.rest * (isAngry ? 0.75 : 1)) / host.pace();
    definition.attacks[boss.turn++ % definition.attacks.length](boss, act);
  }

  function update(dt) {
    if (boss) {
      updateBoss(dt);
    }
    const player = host.player();
    let isHit = Boolean(boss) && touches(player.x, player.y, 5);
    beams = beams.filter((beam) => {
      if (beam.warning > 0) {
        beam.warning -= dt;
        if (beam.warning <= 0) {
          host.noise(0.25, 2600);
        }
        return true;
      }
      isHit ||= distanceToLine(player.x, player.y, beam.line()) < beam.width / 2 + 5;
      beam.life -= dt;
      return beam.life > 0;
    });
    const { width, height } = host.view();
    debris = debris.filter((item) => {
      item.age += dt;
      if (item.chase && item.age < 5) {
        const angle = Math.atan2(player.y - item.y, player.x - item.x);
        item.vx += Math.cos(angle) * item.chase * dt;
        item.vy += Math.sin(angle) * item.chase * dt;
        const speed = Math.hypot(item.vx, item.vy);
        const limit = Math.min(1, (item.limit ?? 80) / speed);
        item.vx *= limit;
        item.vy *= limit;
      }
      item.vy += item.gravity * dt;
      item.x += item.vx * dt;
      item.y += item.vy * dt;
      if (host.isAlive() && near(player.x, player.y, [item.x, item.y, item.radius], 5)) {
        item.isGone = isHit = true;
      }
      const isInside = item.x > -30 && item.x < width + 30 && item.y > -60 && item.y < height + 20;
      return isInside && !item.isGone && item.age < 12;
    });
    if (isHit) {
      host.hurt();
    }
  }

  function stroke([x1, y1, x2, y2], width, colour) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  function drawDebris({ x, y, radius, colour, age, kind }) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(age * 2.5);
    ctx.beginPath();
    const corners = kind === 'seeker' ? 10 : 7;
    for (let i = 0; i < corners; i++) {
      const angle = (i * TAU) / corners;
      const reach = kind === 'seeker' ? radius * (i % 2 ? 0.55 : 1.15) : radius * (0.85 + 0.2 * Math.sin(i * 2.7));
      ctx.lineTo(Math.cos(angle) * reach, Math.sin(angle) * reach);
    }
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.42, 0, TAU);
    ctx.fillStyle = kind === 'seeker' ? '#fff' : '#00000040';
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    const { width } = host.view();
    const isBright = Math.floor(performance.now() / 80) % 2;
    for (const beam of beams.filter(({ warning }) => warning > 0)) {
      stroke(beam.line(), 1.4, beam.colour + (isBright ? 'dd' : '66'));
    }
    if (boss) {
      boss.definition.draw(ctx, boss);
    }
    for (const beam of beams.filter(({ warning }) => warning <= 0)) {
      stroke(beam.line(), beam.width, `${beam.colour}77`);
      stroke(beam.line(), Math.min(6, beam.width * 0.4), '#fffbe8');
    }
    debris.forEach(drawDebris);
    if (boss) {
      ctx.fillStyle = '#00000088';
      ctx.fillRect((width - BAR_WIDTH) / 2 - 1, 7, BAR_WIDTH + 2, 6);
      ctx.fillStyle = boss.definition.colour;
      ctx.fillRect((width - BAR_WIDTH) / 2, 8, (BAR_WIDTH * Math.max(0, boss.health)) / boss.maxHealth, 4);
    }
  }

  return {
    act,
    start,
    clear,
    hit,
    blast,
    touches,
    update,
    draw,
    clearHazards: () => ((beams = []), (debris = [])),
    get boss() {
      return boss;
    },
  };
}

/** Swings sideways along the top of the screen. */
export function sway(boss, dt, { width, isLandscape }, { speed = 0.55, margin = 50, tall = 76, low = 50 } = {}) {
  boss.x = width / 2 + Math.sin(boss.clock * speed) * Math.max(0, width / 2 - margin);
  boss.y += ((isLandscape ? low : tall) - boss.y) * Math.min(1, dt * 1.6);
}
