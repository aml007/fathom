import { TAU, pick } from '../../shared/math.js';
import { INK, box, dot, poly, shape } from './sprites.js';

const line = (x1, y1, x2, y2) => (c) => (c.moveTo(x1, y1), c.lineTo(x2, y2));

function hover(boss, dt, { width, height }, { speed = 0.6, margin = 66, side = 62 } = {}) {
  if (boss.y < 0) {
    [boss.x, boss.y] = [width + 60, height / 2];
  }
  boss.x += (width - side - boss.x) * Math.min(1, dt * 1.4);
  boss.y = height / 2 + Math.sin(boss.clock * speed) * Math.max(0, height / 2 - margin);
}

/** A sunflower machine: its four panels turn around the core and block shots. */
const collector = {
  name: 'El Recolector',
  hint: 'Rompe sus paneles o cuélate entre ellos',
  health: 62,
  points: 3000,
  colour: '#ffb84d',
  rest: 1.5,
  enter: (boss) => (boss.parts = [0, 1, 2, 3].map(() => ({ health: 5 + boss.tier, radius: 13 }))),
  move: (boss, dt, { view }) => hover(boss, dt, view),
  angle: (boss, index) => boss.clock * 0.7 + (index * TAU) / 4,
  place(boss, index) {
    const angle = collector.angle(boss, index);
    return [boss.x + Math.cos(angle) * 34, boss.y + Math.sin(angle) * 34];
  },
  weak: (boss) => [[boss.x, boss.y, 18]],
  attacks: [
    (boss, act) => act.fan(boss.x - 12, boss.y, 3, 0.28, 78),
    (boss, act) => act.fan(boss.x - 12, boss.y, 1, 0, 100),
    (boss, act) => act.ring(boss.x, boss.y, 18, 60, act.aim(boss.x, boss.y) + 0.3, 3),
  ],
  draw(ctx, boss) {
    const { x, y, clock, flash, parts } = boss;
    parts.forEach((part, i) => {
      if (part.health <= 0) {
        return;
      }
      ctx.save();
      ctx.translate(...collector.place(boss, i));
      ctx.rotate(collector.angle(boss, i));
      shape(ctx, '#7c8aa6', box(-26, -2, 16, 4, 1));
      shape(ctx, part.flash > 0 ? '#fff' : '#3553a8', box(-9, -16, 18, 32, 2), 1.4);
      for (let row = -1; row <= 1; row++) {
        shape(ctx, '#7fa0f0', box(-7, row * 9 - 3, 14, 5, 0.5));
      }
      ctx.restore();
    });
    const petals = Array.from({ length: 16 }, (_, i) => {
      const angle = (i * TAU) / 16 - clock * 0.4;
      const radius = i % 2 ? 15 : 20;
      return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
    });
    shape(ctx, '#5b6885', poly(...petals.flat()));
    dot(ctx, x, y, 14, flash > 0 ? '#fff' : '#dfe7f2');
    dot(ctx, x, y, 10, INK);
    dot(ctx, x - 2, y, 6.5 + Math.sin(clock * 6), '#ffb84d');
    dot(ctx, x - 3, y, 2.6, '#fff');
  },
};

/** It charges two of the three lanes. The third is the way out. */
const dynamo = {
  name: 'La Dinamo',
  hint: 'Siempre queda una franja libre',
  health: 50,
  points: 3500,
  colour: '#8fd3f2',
  rest: 1.6,
  lanes: [0.2, 0.5, 0.8],
  move: (boss, dt, { view }) => hover(boss, dt, view, { speed: 0.8, margin: 60, side: 48 }),
  weak: (boss) => [[boss.x, boss.y, 19]],
  brushes: (boss) =>
    [0, 1].map((i) => {
      const angle = boss.clock * 2.2 + i * Math.PI;
      return [boss.x + Math.cos(angle) * 28, boss.y + Math.sin(angle) * 28, 8];
    }),
  armour: (boss) => dynamo.brushes(boss),
  attacks: [
    (boss, act) => {
      const { width, height } = act.view;
      const free = pick(dynamo.lanes);
      for (const lane of dynamo.lanes.filter((value) => value !== free)) {
        const y = height * lane;
        act.beam([-10, y, width + 10, y], { width: height * 0.2, warning: 1.2, life: 0.45, colour: '#8fd3f2' });
      }
    },
    (boss, act) => act.fan(boss.x - 16, boss.y, 3, 0.22, 88),
    (boss, act) => act.fan(boss.x - 16, boss.y, 2, 0.4, 76),
  ],
  draw(ctx, boss) {
    const { x, y, clock, flash } = boss;
    shape(ctx, '#33415f', box(x - 6, -8, 12, 500, 0));
    for (let i = 0; i < 12; i++) {
      shape(ctx, i % 2 ? '#c7793a' : '#f0a868', box(x - 9, ((i * 34 + clock * 20) % 408) - 10, 18, 9, 3));
    }
    dot(ctx, x, y, 30, '#33415f');
    dot(ctx, x, y, 25, INK);
    for (let i = 0; i < 6; i++) {
      const angle = clock * 2.2 + (i * TAU) / 6;
      shape(
        ctx,
        null,
        line(x, y, x + Math.cos(angle) * 22, y + Math.sin(angle) * 22),
        5,
        i % 2 ? '#f0a868' : '#c7793a',
      );
    }
    for (const [brushX, brushY] of dynamo.brushes(boss)) {
      dot(ctx, brushX, brushY, 8, '#dfe7f2');
      dot(ctx, brushX, brushY, 3, '#8fd3f2');
    }
    dot(ctx, x, y, 12, flash > 0 ? '#fff' : '#8fd3f2');
    dot(ctx, x, y, 6 + Math.sin(clock * 12), '#fff');
  },
};

/** A living curtain of light. Its eye only shows when the wings go up. */
const manta = {
  name: 'La Manta Solar',
  hint: 'El ojo se abre al alzar las alas',
  health: 34,
  points: 4000,
  colour: '#c08af5',
  rest: 1.3,
  move: (boss, dt, { view }) => hover(boss, dt, view, { speed: 0.9, margin: 48, side: 66 }),
  lift: (boss) => Math.sin(boss.clock * 1.5),
  weak: (boss) => (manta.lift(boss) > -0.25 ? [[boss.x - 6, boss.y, 17]] : []),
  armour: (boss) => (manta.lift(boss) > -0.25 ? [] : [[boss.x - 4, boss.y, 18]]),
  attacks: [
    (boss, act) => {
      for (let i = -2; i <= 2; i++) {
        act.shoot(boss.x + Math.abs(i) * 8, boss.y + i * 17, Math.PI, 78 + Math.abs(i) * 8);
      }
    },
    (boss, act) => {
      const spark = { chase: 80, limit: 72, radius: 7, points: 40, colour: '#c08af5', kind: 'seeker' };
      [-1, 1].forEach((side) => act.throw({ x: boss.x, y: boss.y + side * 30, vx: -30, vy: side * 60, ...spark }));
    },
    (boss, act) => act.fan(boss.x - 16, boss.y, 3, 0.2, 92),
  ],
  draw(ctx, boss) {
    const { x, y, clock, flash } = boss;
    const lift = manta.lift(boss);
    for (const side of [-1, 1]) {
      const tip = y + side * (40 + lift * 12);
      for (const [offset, colour] of [
        [10, '#5a3fb0'],
        [0, side < 0 ? '#c08af5' : '#8a5fd8'],
      ]) {
        shape(ctx, colour, (c) => {
          c.moveTo(x - 24 + offset, y);
          c.quadraticCurveTo(x - 6 + offset, y + side * 24, x + 12 + lift * 10 + offset, tip);
          c.quadraticCurveTo(x + 24 + offset, y + side * 24, x + 22 + offset, y);
        });
      }
      for (let i = 1; i <= 3; i++) {
        dot(ctx, x + 4 + i * 2, y + side * i * 10, 2.2, '#7fe3bd');
      }
    }
    shape(
      ctx,
      null,
      (c) => {
        c.moveTo(x + 24, y);
        c.quadraticCurveTo(x + 44, y + Math.sin(clock * 4) * 12, x + 70, y + Math.sin(clock * 4 - 1) * 14);
      },
      3,
      '#8a5fd8',
    );
    dot(ctx, x - 5, y, 15, '#3a2482');
    if (lift > -0.25) {
      dot(ctx, x - 6, y, 11, flash > 0 ? '#ffd84a' : '#fff');
      dot(ctx, x - 9, y, 6, '#ff4d8d');
      dot(ctx, x - 10, y, 2.8, INK);
    } else {
      shape(ctx, null, line(x - 15, y, x + 5, y), 3, '#c08af5');
    }
  },
};

export const BOSSES = [collector, dynamo, manta];
