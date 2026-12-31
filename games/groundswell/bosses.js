import { TAU, clamp, randomBetween } from '../../shared/math.js';
import { INK, box, dot, poly, shape } from './sprites.js';

const line = (x1, y1, x2, y2) => (c) => (c.moveTo(x1, y1), c.lineTo(x2, y2));

/** A giant mine that keeps rising. Every blast pushes it back down. */
const urchin = {
  name: 'El Erizo',
  hint: 'No dejes que llegue arriba',
  health: 13,
  points: 3500,
  colour: '#e63946',
  rest: 2.2,
  enter: (boss, { view }) => (boss.y = view.height + 30),
  move(boss, dt, { view, player, shoot, noise }) {
    const { width, height, surface } = view;
    boss.top = surface + 40;
    boss.x = clamp(boss.x + clamp(player.x - boss.x, -1, 1) * 15 * dt, 34, width - 34);
    boss.sink = Math.max(0, (boss.sink ?? 0) - dt * 70);
    boss.y += (boss.sink > 0 ? 62 : -13 - boss.tier * 2) * dt;
    boss.y = Math.min(boss.y, height - 22);
    if (boss.y < boss.top) {
      noise(0.7, 600);
      for (let i = -3; i <= 3; i++) {
        shoot(boss.x + i * 12, boss.y, -Math.PI / 2 + i * 0.3, 60);
      }
      boss.sink = 130;
    }
  },
  onHit: (boss) => (boss.sink = Math.min(90, (boss.sink ?? 0) + 45)),
  weak: (boss) => [[boss.x, boss.y, 22]],
  attacks: [
    (boss, act) => act.shoot(boss.x + randomBetween(-16, 16), boss.y - 22, -Math.PI / 2, 40),
    (boss, act) => [-1, 1].forEach((side) => act.shoot(boss.x + side * 20, boss.y - 14, -Math.PI / 2 + side * 0.4, 42)),
  ],
  draw(ctx, boss) {
    const { x, y, clock, flash, health, maxHealth } = boss;
    for (let i = 0; i < 14; i++) {
      const angle = (i * TAU) / 14 + Math.sin(clock * 0.8) * 0.15;
      const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
      shape(
        ctx,
        i % 2 ? '#8f1f2a' : '#b82734',
        poly(
          x + dx * 32,
          y + dy * 32,
          x - dy * 5 + dx * 17,
          y + dx * 5 + dy * 17,
          x + dy * 5 + dx * 17,
          y - dx * 5 + dy * 17,
        ),
      );
    }
    dot(ctx, x, y, 21, flash > 0 ? '#fff' : '#8f1f2a');
    dot(ctx, x - 1.5, y - 1.5, 18, '#e63946');
    dot(ctx, x - 6, y - 7, 5, '#ff8b86');
    for (const side of [-1, 1]) {
      dot(ctx, x + side * 7, y - 1, 5, '#f3ead2');
      dot(ctx, x + side * 7, y - 2.5, 2.5, INK);
      shape(ctx, null, line(x + side * 12, y - 9, x + side * 3, y - 5.5), 2.4);
    }
    const cracks = Math.floor((1 - health / maxHealth) * 4);
    for (let i = 0; i < cracks; i++) {
      const start = -14 + i * 9;
      shape(
        ctx,
        null,
        (c) => (c.moveTo(x + start, y + 6), c.lineTo(x + start + 4, y + 11), c.lineTo(x + start + 1, y + 16)),
        1.5,
      );
    }
    shape(ctx, null, (c) => c.arc(x, y + 11, 5, Math.PI + 0.3, TAU - 0.3), 2);
  },
};

/** Its arms shoot up from the seabed. While they are out, the dome is open. */
const octopus = {
  name: 'El Pulpo de Hierro',
  hint: 'Ataca cuando saque los brazos',
  health: 12,
  points: 4000,
  colour: '#ee86bd',
  rest: 2.7,
  enter(boss, { view }) {
    boss.y = view.height - 30;
    boss.openFor = 0;
  },
  move(boss, dt, { view }) {
    boss.y = view.height - 26;
    boss.openFor -= dt;
    const speed = boss.openFor > 0 ? 0 : 1;
    boss.path = (boss.path ?? 0) + dt * speed;
    boss.x = view.width / 2 + Math.sin(boss.path * 0.6) * (view.width / 2 - 44);
  },
  weak: (boss) => (boss.openFor > 0 ? [[boss.x, boss.y, 22]] : []),
  armour: (boss) => (boss.openFor > 0 ? [] : [[boss.x, boss.y, 22]]),
  attacks: [
    (boss, act) => {
      const { width, height, surface } = act.view;
      boss.openFor = 2.6;
      const near = clamp(act.player.x, 24, width - 24);
      const far = near < width / 2 ? near + width * 0.42 : near - width * 0.42;
      for (const x of [near, far]) {
        const bend = boss.x + (x - boss.x) * 0.3;
        act.beam([bend, height, x, surface - 4], { width: 14, warning: 1.35, life: 0.8, colour: '#ee86bd' });
      }
    },
    (boss, act) => {
      boss.openFor = 1.8;
      act.shoot(boss.x, boss.y - 18, -Math.PI / 2, 46);
    },
  ],
  draw(ctx, boss) {
    const { x, y, clock, flash } = boss;
    const isOpen = boss.openFor > 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const curl = Math.sin(clock * 2.5 + i) * 4;
        shape(
          ctx,
          null,
          (c) => {
            c.moveTo(x + side * 12, y + 8);
            c.quadraticCurveTo(x + side * (28 + i * 9), y - 8 + i * 7, x + side * (38 + i * 11), y + 8 + curl);
          },
          7 - i,
          i % 2 ? '#ee86bd' : '#a8407c',
        );
      }
    }
    shape(ctx, flash > 0 ? '#fff' : '#ee86bd', (c) => {
      c.arc(x, y - 4, 21, Math.PI, 0);
      c.quadraticCurveTo(x + 20, y + 16, x, y + 16);
      c.quadraticCurveTo(x - 20, y + 16, x - 21, y - 4);
    });
    shape(ctx, '#a8407c', (c) => {
      c.arc(x, y - 4, 21, -1.2, 0);
      c.quadraticCurveTo(x + 20, y + 16, x, y + 16);
      c.quadraticCurveTo(x + 14, y, x + 7, y - 23);
    });
    if (isOpen) {
      dot(ctx, x, y - 9, 11, INK);
      dot(ctx, x, y - 9, 8 + Math.sin(clock * 10), '#ffd23f');
      dot(ctx, x, y - 9, 3.6, '#fff');
    } else {
      shape(ctx, '#f3ead2', box(x - 13, y - 16, 26, 10, 5));
      shape(ctx, null, line(x, y - 16, x, y - 6), 1.6);
    }
    for (const side of [-1, 1]) {
      dot(ctx, x + side * 8, y + 6, 4, '#f3ead2');
      dot(ctx, x + side * 8, y + 5, 2, INK);
    }
  },
};

export const BOSSES = [urchin, octopus];
