import { TAU, clamp } from '../../shared/math.js';
import { INK, box, dot, poly, shape } from './sprites.js';

const line = (x1, y1, x2, y2) => (c) => (c.moveTo(x1, y1), c.lineTo(x2, y2));

/** It follows the rover, slams, and shows its two pistons on the way back up. */
const hammer = {
  name: 'El Martillo',
  hint: 'Esquiva el golpe y ataca los pistones',
  health: 6,
  points: 1500,
  colour: '#f2b632',
  rest: 1.7,
  cycle: 4.8,
  enter: (boss) => Object.assign(boss, { head: 0, didSlam: false }),
  isExposed: (boss) => boss.phase > 2.55,
  move(boss, dt, { view, player, shake, noise, burst }) {
    boss.phase = boss.clock % hammer.cycle;
    boss.y += ((view.isLandscape ? 34 : 52) - boss.y) * Math.min(1, dt * 1.6);
    const ground = view.height - (view.isLandscape ? 40 : 50) - boss.y;
    if (boss.phase < 1.8) {
      boss.x = clamp(boss.x + clamp(player.x - boss.x, -1, 1) * 78 * dt, 44, view.width - 44);
      boss.head = 24;
      boss.didSlam = false;
    } else if (boss.phase < 2.45) {
      boss.head = 24 - (boss.phase - 1.8) * 16;
    } else if (boss.phase < 3.1) {
      boss.head = Math.min(ground, boss.head + 640 * dt);
      if (boss.head >= ground && !boss.didSlam) {
        boss.didSlam = true;
        shake(0.25);
        noise(0.5, 500);
        burst(boss.x, boss.y + ground + 8, '#97a3ad', 14);
      }
    } else {
      boss.head += (24 - boss.head) * Math.min(1, dt * 1.7);
    }
  },
  pistons: (boss) => [-1, 1].map((side) => [boss.x + side * 27, boss.y + 8, 14]),
  weak: (boss) => (hammer.isExposed(boss) ? hammer.pistons(boss) : []),
  armour(boss) {
    const head = [boss.x, boss.y + boss.head, 15];
    return hammer.isExposed(boss) ? [head] : [head, ...hammer.pistons(boss)];
  },
  attacks: [
    (boss, act) => act.shoot(boss.x - 27, boss.y + 20, Math.PI / 2, 74),
    (boss, act) => act.shoot(boss.x + 27, boss.y + 20, Math.PI / 2, 74),
  ],
  draw(ctx, boss) {
    const { x, y, head, flash, phase = 0 } = boss;
    const shiver = phase > 1.8 && phase < 2.45 ? Math.sin(boss.clock * 70) * 1.5 : 0;
    const isExposed = hammer.isExposed(boss);
    shape(ctx, null, line(x, y, x, y + head), 7, '#7d8a96');
    shape(ctx, '#c98a1a', box(x - 42, y - 16, 84, 18, 5));
    shape(ctx, '#f2b632', box(x - 42, y - 16, 84, 9, 4));
    for (const side of [-1, 1]) {
      shape(ctx, flash > 0 ? '#fff' : '#59656f', box(x + side * 27 - 11, y - 2, 22, 19, 4));
      dot(ctx, x + side * 27, y + 9, 7, INK);
      dot(
        ctx,
        x + side * 27,
        y + 9,
        isExposed ? 5 + Math.sin(boss.clock * 11) : 1.6,
        isExposed ? '#6fe3f2' : '#97a3ad',
      );
    }
    const top = y + head;
    shape(ctx, '#c3ccd3', box(x - 17 + shiver, top - 10, 34, 20, 3));
    shape(ctx, '#7d8a96', box(x + shiver, top - 10, 17, 20, 3));
    shape(
      ctx,
      '#f2b632',
      poly(x - 17 + shiver, top + 4, x + 17 + shiver, top + 4, x + 13 + shiver, top + 12, x - 13 + shiver, top + 12),
    );
    dot(ctx, x, y - 7, 3, phase > 1.8 && phase < 2.45 ? '#ff7a1f' : INK);
  },
};

/** Three doors, one open: it is both the way in and the way out for its drones. */
const hive = {
  name: 'La Colmena',
  hint: 'Solo hay una puerta abierta',
  health: 5,
  points: 1800,
  colour: '#5fd6a0',
  rest: 1.5,
  enter: (boss) => (boss.door = 1),
  move(boss, dt, { view }) {
    const beat = Math.floor(boss.clock / 3.2);
    boss.door = [1, 0, 2, 1, 2, 0][beat % 6];
    boss.x = view.width / 2 + Math.sin(boss.clock * 0.4) * Math.max(0, view.width / 2 - 70);
    boss.y += ((view.isLandscape ? 42 : 62) - boss.y) * Math.min(1, dt * 1.6);
  },
  doorAt: (boss, index) => [boss.x + (index - 1) * 36, boss.y + (index === 1 ? 12 : 2), 14],
  weak: (boss) => [hive.doorAt(boss, boss.door)],
  armour: (boss) => [0, 1, 2].filter((i) => i !== boss.door).map((i) => hive.doorAt(boss, i)),
  attacks: [
    (boss, act) => {
      const [x, y] = hive.doorAt(boss, boss.door);
      const drone = { chase: 60, limit: 58, radius: 7, points: 50, colour: '#5fd6a0', kind: 'seeker' };
      act.throw({ x, y: y + 14, vy: 40, ...drone });
    },
    (boss, act) => {
      for (const i of [0, 1, 2].filter((index) => index !== boss.door)) {
        const [x, y] = hive.doorAt(boss, i);
        act.shoot(x, y + 14, Math.PI / 2, 72);
      }
    },
  ],
  draw(ctx, boss) {
    const { x, y, flash } = boss;
    const at = (points) => poly(...points.map((value, i) => value + (i % 2 ? y : x)));
    shape(ctx, '#2f9d6f', at([-54, -8, -30, -28, 30, -28, 54, -8, 44, 18, 16, 28, -16, 28, -44, 18]));
    shape(ctx, '#5fd6a0', at([-54, -8, -30, -28, 30, -28, 20, -18, -24, -18, -42, -4, -36, 14, -44, 18]));
    for (let i = 0; i < 3; i++) {
      const [doorX, doorY] = hive.doorAt(boss, i);
      const hexagon = (radius) =>
        poly(
          ...Array.from({ length: 6 }, (_, k) => (k * TAU) / 6).flatMap((a) => [
            doorX + Math.cos(a) * radius,
            doorY + Math.sin(a) * radius,
          ]),
        );
      shape(ctx, '#c9f5df', hexagon(14));
      if (i === boss.door) {
        shape(ctx, INK, hexagon(11));
        dot(ctx, doorX, doorY, 6 + Math.sin(boss.clock * 10), flash > 0 ? '#fff' : '#ff7a1f');
      } else {
        shape(ctx, '#227a56', hexagon(11));
        shape(ctx, null, line(doorX - 6, doorY, doorX + 6, doorY), 2, '#c9f5df');
      }
    }
  },
};

/** An eye with phases, like the Moon: it hides, moves and opens somewhere else. */
const eye = {
  name: 'El Ojo Menguante',
  hint: 'Espera a que se abra',
  health: 5,
  points: 2200,
  colour: '#a98bf2',
  rest: 1.35,
  open: (boss) => clamp(Math.sin((boss.clock * TAU) / 5 - 1.2) * 1.5 + 0.55, 0, 1),
  move(boss, dt, { view }) {
    const slot = [0.5, 0.24, 0.76, 0.36, 0.64][Math.floor((boss.clock + 0.3) / 5) % 5];
    const isHidden = eye.open(boss) === 0;
    boss.x += (view.width * slot - boss.x) * Math.min(1, dt * (isHidden ? 5 : 0.15));
    boss.y += ((view.isLandscape ? 44 : 70) + Math.sin(boss.clock) * 5 - boss.y) * Math.min(1, dt * 1.8);
  },
  weak: (boss) => (eye.open(boss) > 0.35 ? [[boss.x, boss.y, 20]] : []),
  armour: (boss) => (eye.open(boss) > 0.35 ? [] : [[boss.x, boss.y, 28]]),
  attacks: [
    (boss, act) => act.fan(boss.x, boss.y + 20, eye.open(boss) > 0.35 ? 3 : 1, 0.3, 76),
    (boss, act) => {
      const { width, height } = act.view;
      const x = clamp(act.player.x, 14, width - 14);
      act.beam([boss.x, boss.y + 24, x, height], { width: 9, colour: '#ff7a1f' });
    },
  ],
  draw(ctx, boss) {
    const { x, y, flash, clock } = boss;
    const open = eye.open(boss);
    for (let i = 0; i < 10; i++) {
      const angle = (i * TAU) / 10 + clock * 0.3;
      const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
      shape(
        ctx,
        null,
        line(x + dx * 27, y + dy * 27, x + dx * (34 + open * 4), y + dy * (34 + open * 4)),
        3.5,
        '#6a48b8',
      );
    }
    dot(ctx, x, y, 28, '#6a48b8');
    dot(ctx, x - 2, y - 2, 25, '#a98bf2');
    dot(ctx, x, y, 21, INK);
    if (open > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, y, 20, 20 * open, 0, 0, TAU);
      ctx.clip();
      dot(ctx, x, y, 20, flash > 0 ? '#ffd27a' : '#fff');
      dot(ctx, x, y + 4, 11, '#ff7a1f');
      dot(ctx, x, y + 5, 5.5, INK);
      dot(ctx, x - 4, y, 2.4, '#fff');
      ctx.restore();
    } else {
      shape(ctx, null, line(x - 17, y, x + 17, y), 3, '#a98bf2');
    }
  },
};

export const BOSSES = [hammer, hive, eye];
