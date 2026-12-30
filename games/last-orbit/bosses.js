import { TAU, clamp } from '../../shared/math.js';
import { sway } from '../../shared/boss-fight.js';
import { INK, box, dot, poly, shape } from './sprites.js';

const ORANGE = '#ff7a1f';
const line = (x1, y1, x2, y2) => (c) => (c.moveTo(x1, y1), c.lineTo(x2, y2));

/** A six-sided station: break both turrets and the shutter opens. */
const vortex = {
  name: 'Estación Vórtice',
  hint: 'Rompe las dos torretas',
  health: 9,
  points: 3000,
  colour: ORANGE,
  rest: 1.15,
  enter(boss) {
    boss.parts = [0, 1].map(() => ({ health: 3 + boss.tier, radius: 10 }));
  },
  move: (boss, dt, { view }) => sway(boss, dt, view, { margin: 76, tall: 66, low: 48 }),
  place(boss, index) {
    const side = index ? 1 : -1;
    return [boss.x + side * 56, boss.y + 8 + side * Math.sin(boss.clock * 1.3) * 7];
  },
  isArmoured: (boss) => boss.parts.some(({ health }) => health > 0),
  weak: (boss) => (vortex.isArmoured(boss) ? [] : [[boss.x, boss.y - 3, 33]]),
  armour: (boss) => (vortex.isArmoured(boss) ? [[boss.x, boss.y - 3, 34]] : []),
  attacks: [
    (boss, act) => {
      boss.parts.forEach(({ health }, i) => {
        if (health > 0) {
          const [x, y] = vortex.place(boss, i);
          act.shoot(x, y + 12, Math.PI / 2, 88);
        }
      });
      if (!vortex.isArmoured(boss)) {
        act.fan(boss.x, boss.y + 20, 3, 0.3, 90);
      }
    },
    (boss, act) => act.fan(boss.x, boss.y + 20, 1, 0, 100),
    (boss, act) => act.fan(boss.x, boss.y + 20, 5, 0.36, 78),
  ],
  draw(ctx, boss) {
    const { x, y, flash, clock, parts } = boss;
    parts.forEach((part, i) => {
      const side = i ? 1 : -1;
      const [partX, partY] = vortex.place(boss, i);
      const isWhole = part.health > 0;
      shape(ctx, null, line(x + side * 30, y, isWhole ? partX : x + side * 40, isWhole ? partY : y + 3), 4, '#56616c');
      if (isWhole) {
        shape(ctx, part.flash > 0 ? '#fff' : '#9aa7b2', box(partX - 8, partY - 10, 16, 18, 4));
        shape(ctx, '#6d7a86', box(partX, partY - 10, 8, 18, 4));
        shape(ctx, '#56616c', box(partX - 3, partY + 8, 6, 6, 1));
        dot(ctx, partX, partY - 1, 3.5, ORANGE);
      }
    });
    const hull = [-22, -30, 22, -30, 37, -3, 22, 24, -22, 24, -37, -3];
    const at = (points) => poly(...points.map((value, i) => value + (i % 2 ? y : x)));
    shape(ctx, '#7d8a96', at(hull));
    shape(ctx, '#5a6671', at([4, -30, 22, -30, 37, -3, 22, 24, 4, 24]));
    shape(ctx, '#aab6c0', at([-22, -30, 22, -30, 19, -26, -20, -26, -33, -3, -37, -3]));
    dot(ctx, x, y - 3, 18, INK);
    if (vortex.isArmoured(boss)) {
      for (let i = 0; i < 6; i++) {
        const angle = (i * TAU) / 6 + clock * 0.4;
        shape(ctx, i % 2 ? '#46515b' : '#56616c', (c) => {
          c.moveTo(x, y - 3);
          c.arc(x, y - 3, 16, angle, angle + TAU / 6);
        });
      }
      dot(ctx, x, y - 3, 2.2, ORANGE);
    } else {
      const pulse = Math.sin(clock * 8);
      dot(ctx, x, y - 3, 14 + pulse, flash > 0 ? '#fff' : '#e23a2e');
      dot(ctx, x, y - 3, 9 + pulse * 0.7, ORANGE);
      dot(ctx, x, y - 3, 5, '#fff0c2');
    }
  },
};

/** A train of plates that threads the screen. Its tail is the only soft spot. */
const needle = {
  name: 'La Aguja',
  hint: 'Apunta a la luz de la cola',
  health: 9,
  points: 3500,
  colour: '#6fd3f2',
  rest: 1.5,
  enter: (boss) => (boss.travel = -2),
  length: (boss) => 2 + Math.ceil((boss.health / boss.maxHealth) * 6),
  segment(boss, index) {
    const { width, height } = boss.view;
    const t = boss.travel - index * 0.19;
    const lift = Math.min(0, t + 0.6) * 70;
    return [width / 2 + Math.sin(t * 0.9) * (width / 2 - 24), height * 0.27 + Math.sin(t * 1.8) * height * 0.13 + lift];
  },
  move(boss, dt, { view }) {
    boss.view = view;
    boss.travel += dt * (0.85 + 0.45 * (1 - boss.health / boss.maxHealth));
    [boss.x, boss.y] = needle.segment(boss, 0);
  },
  tail: (boss) => needle.segment(boss, needle.length(boss)),
  weak: (boss) => (boss.view ? [[...needle.tail(boss), 16]] : []),
  armour: (boss) =>
    boss.view ? Array.from({ length: needle.length(boss) }, (_, i) => [...needle.segment(boss, i), 9]) : [],
  attacks: [
    (boss, act) => act.fan(boss.x, boss.y, 1, 0, 95),
    (boss, act) => {
      for (let i = 1; i < needle.length(boss); i += 2) {
        const [x, y] = needle.segment(boss, i);
        act.shoot(x, y, Math.PI / 2, 70);
      }
    },
  ],
  draw(ctx, boss) {
    if (!boss.view) {
      return;
    }
    const count = needle.length(boss);
    for (let i = count; i >= 0; i--) {
      const [x, y] = needle.segment(boss, i);
      const [nextX, nextY] = needle.segment(boss, i - 0.5);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(nextY - y, nextX - x));
      if (i === count) {
        dot(ctx, 0, 0, 11 + Math.sin(boss.clock * 9), '#6fd3f255');
        dot(ctx, 0, 0, 8, boss.flash > 0 ? '#fff' : '#6fd3f2');
        dot(ctx, 0, 0, 4, '#fff');
      } else if (i === 0) {
        shape(ctx, '#aab6c0', poly(17, 0, -6, -10, -9, 0, -6, 10));
        shape(ctx, '#5a6671', poly(17, 0, -6, 10, -9, 0));
        dot(ctx, 2, 0, 3.6, ORANGE);
      } else {
        shape(ctx, '#7d8a96', poly(8, 0, 2, -9, -9, -7, -6, 0));
        shape(ctx, '#56616c', poly(8, 0, 2, 9, -9, 7, -6, 0));
        dot(ctx, 0, 0, 2.2, i % 2 ? ORANGE : INK);
      }
      ctx.restore();
    }
  },
};

/** Two pans on a beam: only the low one is open, and hitting it lifts it. */
const scales = {
  name: 'La Balanza',
  hint: 'Solo el plato bajo es vulnerable',
  health: 14,
  points: 4000,
  colour: '#f5b21a',
  rest: 1.35,
  enter: (boss) => Object.assign(boss, { tilt: 0, goal: 1, hits: 0 }),
  move(boss, dt, { view }) {
    sway(boss, dt, view, { margin: 78, speed: 0.45, tall: 54, low: 36 });
    boss.tilt += (boss.goal - boss.tilt) * Math.min(1, dt * 3);
  },
  onHit(boss) {
    if (++boss.hits % 3 === 0) {
      boss.goal *= -1;
    }
  },
  pan: (boss, side) => [boss.x + side * 50, boss.y + 34 + side * boss.tilt * 17],
  weak: (boss) => (Math.abs(boss.tilt) > 0.5 ? [[...scales.pan(boss, Math.sign(boss.tilt)), 16]] : []),
  armour: (boss) => [[boss.x, boss.y, 14], ...[-1, 1].map((side) => [...scales.pan(boss, side), 15])],
  attacks: [
    (boss, act) => {
      const [x, y] = scales.pan(boss, -Math.sign(boss.tilt));
      act.fan(x, y + 12, 3, 0.26, 86);
    },
    (boss, act) => {
      const side = Math.sign(boss.tilt);
      act.beam(() => {
        const [x, y] = scales.pan(boss, side);
        return [x, y + 14, x, act.view.height];
      });
    },
    (boss, act) => act.fan(boss.x, boss.y + 12, 1, 0, 105),
  ],
  draw(ctx, boss) {
    const { x, y, tilt, flash } = boss;
    const [left, right] = [-1, 1].map((side) => scales.pan(boss, side));
    shape(ctx, null, line(left[0], y - tilt * 17, right[0], y + tilt * 17), 6, '#7d8a96');
    for (const [side, [panX, panY]] of [
      [-1, left],
      [1, right],
    ]) {
      const isOpen = Math.sign(tilt) === side && Math.abs(tilt) > 0.5;
      const top = y + side * tilt * 17;
      shape(
        ctx,
        null,
        (c) => (c.moveTo(panX - 13, panY), c.lineTo(panX, top), c.lineTo(panX + 13, panY)),
        1.6,
        '#aab6c0',
      );
      shape(ctx, isOpen && flash > 0 ? '#fff' : '#9aa7b2', (c) => c.arc(panX, panY, 16, 0, Math.PI));
      shape(ctx, '#56616c', (c) => c.arc(panX, panY, 16, 0, Math.PI / 2));
      shape(ctx, isOpen ? '#f5b21a' : '#46515b', box(panX - 16, panY - 4, 32, 6, 3));
      if (isOpen) {
        dot(ctx, panX, panY + 5, 5 + Math.sin(boss.clock * 9), '#fff0c2');
      }
    }
    shape(ctx, '#aab6c0', poly(x, y - 18, x + 14, y, x, y + 18, x - 14, y));
    shape(ctx, '#5a6671', poly(x, y - 18, x + 14, y, x, y + 18));
    dot(ctx, x, y, 5, ORANGE);
    dot(ctx, x + clamp(tilt * 2, -2, 2), y, 2, '#fff');
  },
};

export const BOSSES = [vortex, needle, scales];
