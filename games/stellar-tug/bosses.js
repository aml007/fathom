import { TAU, pick, randomBetween } from '../../shared/math.js';
import { sway } from '../../shared/boss-fight.js';
import { INK, box, dot, poly, shape } from './sprites.js';

const PINK = '#ff4d7d';
const line = (x1, y1, x2, y2) => (c) => (c.moveTo(x1, y1), c.lineTo(x2, y2));

/** The cab is armoured while any container is left. */
const freighter = {
  name: 'El Carguero',
  hint: 'Vacía sus tres contenedores',
  health: 14,
  points: 2500,
  colour: '#ff9d3c',
  rest: 1.05,
  enter: (boss) => (boss.parts = [0, 1, 2].map(() => ({ health: 3 + boss.tier, radius: 18 }))),
  move: (boss, dt, { view }) =>
    sway(boss, dt, view, { margin: view.isLandscape ? 100 : 82, speed: 0.45, tall: 60, low: 42 }),
  cab: (boss) => boss.x - 62,
  place: (boss, index) => [boss.x - 20 + index * 41, boss.y],
  isLoaded: (boss) => boss.parts.some(({ health }) => health > 0),
  weak: (boss) => (freighter.isLoaded(boss) ? [] : [[freighter.cab(boss), boss.y, 19]]),
  armour: (boss) => (freighter.isLoaded(boss) ? [[freighter.cab(boss), boss.y, 17]] : []),
  attacks: [
    (boss, act) => {
      const loaded = [0, 1, 2].filter((i) => boss.parts[i].health > 0);
      const x = loaded.length ? freighter.place(boss, pick(loaded))[0] : freighter.cab(boss);
      act.shoot(x, boss.y + 18, Math.PI / 2, 88);
    },
    (boss, act) => act.fan(freighter.cab(boss), boss.y + 14, 1, 0, 95),
    (boss, act) => {
      if (freighter.isLoaded(boss)) {
        act.throw({
          x: boss.x + 20,
          y: boss.y + 16,
          vx: randomBetween(-30, 30),
          vy: 40,
          gravity: 24,
          colour: '#d9702b',
        });
      } else {
        act.fan(freighter.cab(boss), boss.y + 14, 3, 0.45, 84);
      }
    },
  ],
  draw(ctx, boss) {
    const { y, flash, parts } = boss;
    const cab = freighter.cab(boss);
    shape(ctx, null, line(cab, y, boss.x + 62, y), 4, '#59506a');
    parts.forEach((part, i) => {
      const [x] = freighter.place(boss, i);
      if (part.health <= 0) {
        dot(ctx, x, y, 3, '#59506a');
        return;
      }
      shape(ctx, part.flash > 0 ? '#fff' : '#d9702b', box(x - 18, y - 14, 36, 28, 3));
      if (part.flash <= 0) {
        shape(ctx, '#a84e18', box(x - 18, y + 2, 36, 12, 3));
        for (let j = -2; j <= 2; j++) {
          shape(ctx, '#f0924e', box(x + j * 7 - 1, y - 11, 2, 22, 0.5));
        }
      }
      dot(ctx, x, y + 15, 2.4, PINK);
    });
    const isOpen = !freighter.isLoaded(boss);
    const at = (points) => poly(...points.map((value, i) => value + (i % 2 ? y : cab)));
    shape(ctx, flash > 0 ? '#fff' : '#a9b4c4', at([-17, 3, -9, -14, 16, -14, 16, 14, -10, 14]));
    shape(ctx, '#7d899a', at([-17, 3, 16, 3, 16, 14, -10, 14]));
    shape(ctx, INK, at([-12, 0, -6, -10, 3, -10, 3, 0]));
    dot(ctx, cab + 9, y + 4, 6, INK);
    if (isOpen) {
      dot(ctx, cab + 9, y + 4, 4.5 + Math.sin(boss.clock * 9), PINK);
    } else {
      shape(ctx, '#e4eaf2', box(cab + 4.5, y + 2.5, 9, 3, 1));
    }
  },
};

/** A crane that drags the tug sideways. Its coils only open while it pulls. */
const magnet = {
  name: 'La Grúa Imán',
  hint: 'Dispárale cuando tire de ti',
  health: 20,
  points: 3000,
  colour: '#c79bff',
  rest: 1.1,
  isPulling: (boss) => boss.clock % 5.4 > 1.9,
  move(boss, dt, act) {
    sway(boss, dt, act.view, { margin: 40, speed: 0.6, tall: 84, low: 60 });
    if (magnet.isPulling(boss) && boss.clock > 2) {
      const gap = boss.x - act.player.x;
      act.push(Math.sign(gap) * Math.min(Math.abs(gap), 30) * dt);
    }
  },
  weak: (boss) => (magnet.isPulling(boss) ? [-1, 1].map((side) => [boss.x + side * 17, boss.y + 12, 13]) : []),
  armour: (boss) => (magnet.isPulling(boss) ? [] : [[boss.x, boss.y, 28]]),
  attacks: [
    (boss, act) => {
      const vx = randomBetween(-46, 46);
      act.throw({ x: boss.x, y: boss.y + 18, vx, vy: 10, gravity: 62, radius: 8.5, colour: '#94867a' });
    },
    (boss, act) => act.fan(boss.x, boss.y + 20, 2, 0.5, 84),
    (boss, act) => {
      const x = randomBetween(20, act.view.width - 20);
      act.throw({ x, y: -20, vy: 30, gravity: 50, radius: 10, health: 2, colour: '#6e6259' });
    },
  ],
  draw(ctx, boss) {
    const { x, y, flash, clock } = boss;
    const isPulling = magnet.isPulling(boss);
    shape(ctx, '#43304c', box(-4, 14, 420, 5, 0));
    shape(ctx, '#7d899a', box(x - 13, 10, 26, 13, 3));
    shape(ctx, null, line(x, 22, x, y - 22), 3, '#a9b4c4');
    if (isPulling) {
      for (let i = 0; i < 3; i++) {
        const reach = 26 + ((clock * 40 + i * 24) % 72);
        shape(ctx, null, (c) => c.arc(x, y + 6, reach, 0.7, Math.PI - 0.7), 1.6, '#c79bff55');
      }
    }
    shape(
      ctx,
      null,
      (c) => {
        c.moveTo(x - 17, y + 14);
        c.lineTo(x - 17, y - 2);
        c.arc(x, y - 2, 17, Math.PI, 0);
        c.lineTo(x + 17, y + 14);
      },
      19,
      INK,
    );
    shape(
      ctx,
      null,
      (c) => {
        c.moveTo(x - 17, y + 14);
        c.lineTo(x - 17, y - 2);
        c.arc(x, y - 2, 17, Math.PI, 0);
        c.lineTo(x + 17, y + 14);
      },
      14,
      flash > 0 ? '#fff' : '#8f5ad1',
    );
    for (const side of [-1, 1]) {
      shape(ctx, isPulling ? '#ffe0ff' : '#6b3da8', box(x + side * 17 - 8, y + 9, 16, 11, 3));
      if (isPulling) {
        dot(ctx, x + side * 17, y + 14, 4 + Math.sin(clock * 12), PINK);
      }
    }
    dot(ctx, x, y - 17, 5, INK);
    dot(ctx, x, y - 17, 2.6, isPulling ? PINK : '#a9b4c4');
  },
};

/** Its lamp sweeps half of the screen, so there is always a dark side. */
const beacon = {
  name: 'El Faro Errante',
  hint: 'Busca el lado oscuro',
  health: 26,
  points: 3500,
  colour: '#ffe08a',
  rest: 1.4,
  isShut: (boss) => boss.clock % 4.2 < 1.1,
  move: (boss, dt, { view }) => sway(boss, dt, view, { margin: 72, speed: 0.4, tall: 74, low: 50 }),
  weak: (boss) => (beacon.isShut(boss) ? [] : [[boss.x, boss.y, 18]]),
  armour: (boss) => (beacon.isShut(boss) ? [[boss.x, boss.y, 20]] : []),
  attacks: [
    (boss, act) => {
      const side = act.player.x < boss.x ? -1 : 1;
      const from = boss.clock;
      act.beam(
        () => {
          const angle = Math.PI / 2 - side * Math.max(0.12, 1.15 - (boss.clock - from) * 0.45);
          return [boss.x, boss.y, boss.x + Math.cos(angle) * 460, boss.y + Math.sin(angle) * 460];
        },
        { warning: 1, life: 1.2, width: 10, colour: '#ffe08a' },
      );
    },
    (boss, act) => act.fan(boss.x, boss.y + 18, 3, 0.32, 82),
    (boss, act) => act.ring(boss.x, boss.y, 12, 66, act.aim(boss.x, boss.y), 3),
  ],
  draw(ctx, boss) {
    const { x, y, flash, clock } = boss;
    for (const side of [-1, 1]) {
      shape(
        ctx,
        side < 0 ? '#a9b4c4' : '#7d899a',
        poly(x + side * 10, y - 20, x + side * 34, y - 9, x + side * 34, y + 6, x + side * 14, y + 14),
      );
      shape(ctx, PINK, box(x + side * 28 - 2.5, y - 5, 5, 9, 1.5));
    }
    shape(ctx, '#59506a', box(x - 9, y - 34, 18, 16, 3));
    dot(ctx, x, y, 21, '#59506a');
    dot(ctx, x, y, 17, INK);
    if (beacon.isShut(boss)) {
      for (let i = -2; i <= 2; i++) {
        shape(
          ctx,
          '#a9b4c4',
          box(x - Math.sqrt(225 - i * i * 30), y + i * 6 - 2, 2 * Math.sqrt(225 - i * i * 30), 4, 1),
        );
      }
    } else {
      dot(ctx, x, y, 15, flash > 0 ? '#fff' : '#ffb74a');
      dot(ctx, x, y, 10 + Math.sin(clock * 7), '#ffe08a');
      dot(ctx, x, y, 5, '#fff');
    }
    for (let i = 0; i < 8; i++) {
      const angle = (i * TAU) / 8 + clock;
      dot(ctx, x + Math.cos(angle) * 19, y + Math.sin(angle) * 19, 1.5, '#e4eaf2');
    }
  },
};

export const BOSSES = [freighter, magnet, beacon];
