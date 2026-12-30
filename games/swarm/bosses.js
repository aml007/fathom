import { TAU } from '../../shared/math.js';
import { sway } from '../../shared/boss-fight.js';
import { dot, poly, shape } from './sprites.js';

const line = (x1, y1, x2, y2) => (c) => (c.moveTo(x1, y1), c.lineTo(x2, y2));

function star(ctx, x, y, { points, inner, outer, turn, dark, light }) {
  const corners = Array.from({ length: points * 2 }, (_, i) => {
    const angle = (i * TAU) / (points * 2) + turn;
    const radius = i % 2 ? inner : outer;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });
  shape(ctx, dark, poly(...corners.flat()));
  corners.forEach((corner, i) => {
    if (i % 2 === 0) {
      shape(ctx, light, poly(x, y, ...corners.at(i - 1), ...corner));
    }
  });
}

/** Rocks circle around it and spread out whenever the heart opens. */
const mother = {
  name: 'La Geoda Madre',
  hint: 'Dispara cuando se abra',
  health: 24,
  points: 3000,
  colour: '#b794ff',
  rest: 1.4,
  isOpen: (boss) => boss.clock % 5 > 2,
  enter: (boss) => (boss.reach = 34),
  move(boss, dt, { view }) {
    sway(boss, dt, view, { margin: 62, speed: 0.5, tall: 86, low: 56 });
    boss.reach += ((mother.isOpen(boss) ? 54 : 32) - boss.reach) * Math.min(1, dt * 5);
  },
  shields: (boss) =>
    Array.from({ length: 5 }, (_, i) => {
      const angle = boss.clock * 0.9 + (i * TAU) / 5;
      return [boss.x + Math.cos(angle) * boss.reach, boss.y + Math.sin(angle) * boss.reach * 0.72, 9];
    }),
  weak: (boss) => (mother.isOpen(boss) ? [[boss.x, boss.y, 23]] : []),
  armour: (boss) => [...mother.shields(boss), ...(mother.isOpen(boss) ? [] : [[boss.x, boss.y, 25]])],
  attacks: [
    (boss, act) => act.fan(boss.x, boss.y + 14, 3, 0.3, 84),
    (boss, act) => {
      const { x } = act.player;
      act.beam(() => [boss.x, boss.y, x, act.view.height + 10], { colour: '#ffb02e' });
    },
    (boss, act) => {
      const sliver = { chase: 70, limit: 70, radius: 7, points: 40, colour: '#ff9fc4', kind: 'seeker' };
      [-1, 1].forEach((side) => act.throw({ x: boss.x + side * 20, y: boss.y, vx: side * 60, vy: -20, ...sliver }));
    },
  ],
  draw(ctx, boss) {
    const { x, y, clock, flash } = boss;
    const isOpen = mother.isOpen(boss);
    const colours = { dark: flash > 0 ? '#fff' : '#5a37b8', light: '#8a5df0' };
    star(ctx, x, y, { points: 7, inner: 17, outer: 27, turn: clock * 0.25, ...colours });
    dot(ctx, x, y, 14, '#29234f');
    dot(ctx, x, y, isOpen ? 10 + Math.sin(clock * 8) : 3.5, isOpen ? '#ffd84a' : '#b794ff');
    dot(ctx, x, y, isOpen ? 5 : 1.5, '#fff');
    for (const [shieldX, shieldY] of mother.shields(boss)) {
      star(ctx, shieldX, shieldY, { points: 5, inner: 6, outer: 9.5, turn: -clock, dark: '#4d4868', light: '#7d7796' });
    }
  },
};

/** Two crystals share one light. Only the one that holds it can be hurt. */
const twins = {
  name: 'Las Gemelas',
  hint: 'Sigue la luz: pasa de una a otra',
  health: 34,
  points: 3500,
  colour: '#8fe9ff',
  rest: 1.25,
  enter: (boss) => (boss.lit = 0),
  move(boss, dt, { view }) {
    sway(boss, dt, view, { margin: 86, speed: 0.4, tall: 88, low: 58 });
    boss.lit = Math.floor(boss.clock / 2.7) % 2;
  },
  twin(boss, index) {
    const angle = boss.clock * 0.7 + index * Math.PI;
    return [boss.x + Math.cos(angle) * 48, boss.y + Math.sin(angle) * 26];
  },
  weak: (boss) => [[...twins.twin(boss, boss.lit), 19]],
  armour: (boss) => [[...twins.twin(boss, 1 - boss.lit), 17]],
  attacks: [
    (boss, act) => act.fan(...twins.twin(boss, boss.lit), 3, 0.24, 86),
    (boss, act) => act.fan(...twins.twin(boss, 1 - boss.lit), 1, 0, 100),
    (boss, act) => {
      const { width, height } = act.view;
      const gap = act.player.x < width / 2 ? -1 : 1;
      const x = width / 2 + gap * width * 0.24;
      act.beam(() => [...twins.twin(boss, 0), x, height + 10], { colour: '#8fe9ff' });
      act.beam(() => [...twins.twin(boss, 1), x - gap * 62, height + 10], { colour: '#ff9fc4' });
    },
  ],
  draw(ctx, boss) {
    const [first, second] = [twins.twin(boss, 0), twins.twin(boss, 1)];
    shape(ctx, null, line(...first, ...second), 5, '#b794ff44');
    shape(ctx, null, line(...first, ...second), 1.4, '#f4ecff');
    const travel = (boss.clock % 2.7) / 2.7;
    const [from, to] = boss.lit ? [second, first] : [first, second];
    dot(ctx, from[0] + (to[0] - from[0]) * travel, from[1] + (to[1] - from[1]) * travel, 3.4, '#ffd84a');
    [first, second].forEach(([x, y], i) => {
      const isLit = boss.lit === i;
      const [light, dark] = i ? ['#ff9fc4', '#c93d7c'] : ['#8fe9ff', '#2389c9'];
      const tone = isLit && boss.flash > 0 ? '#fff' : dark;
      shape(ctx, light, poly(x, y - 24, x - 14, y - 6, x - 9, y + 14, x, y + 22));
      shape(ctx, tone, poly(x, y - 24, x + 14, y - 6, x + 9, y + 14, x, y + 22));
      shape(ctx, '#ffffff66', poly(x, y - 24, x - 14, y - 6, x - 3, y - 4));
      dot(ctx, x, y, 8, '#0c0a24');
      dot(ctx, x, y, isLit ? 6 + Math.sin(boss.clock * 9) : 1.8, isLit ? '#ffd84a' : light);
      if (isLit) {
        dot(ctx, x, y, 2.6, '#fff');
      }
    });
  },
};

/** It sings in rings. Every ring has a silence to slip through. */
const chorus = {
  name: 'El Cantor',
  hint: 'Cada anillo tiene un hueco',
  health: 26,
  points: 4000,
  colour: '#c4ffb8',
  rest: 1.7,
  move(boss, dt, { view }) {
    const { width, isLandscape } = view;
    const top = isLandscape ? 56 : 92;
    boss.x = width / 2 + Math.sin(boss.clock * 0.7) * (width / 2 - 46);
    boss.y += (top + Math.sin(boss.clock * 1.4) * (isLandscape ? 10 : 20) - boss.y) * Math.min(1, dt * 2);
  },
  isSinging: (boss) => boss.clock % 1.7 < 0.45,
  weak: (boss) => [[boss.x, boss.y, 17]],
  petals: (boss) =>
    [0, 1, 2].map((i) => {
      const angle = boss.clock * 1.3 + (i * TAU) / 3;
      return [boss.x + Math.cos(angle) * 27, boss.y + Math.sin(angle) * 27, 8.5];
    }),
  armour: (boss) => chorus.petals(boss),
  attacks: [
    (boss, act) => act.ring(boss.x, boss.y, 18, 62, act.aim(boss.x, boss.y) + 0.35, 4),
    (boss, act) => act.ring(boss.x, boss.y, 18, 62, act.aim(boss.x, boss.y) - 0.35, 4),
    (boss, act) => act.fan(boss.x, boss.y, 2, 0.16, 98),
  ],
  draw(ctx, boss) {
    const { x, y, clock, flash } = boss;
    for (let i = 0; i < 2; i++) {
      const reach = 30 + ((clock * 30 + i * 22) % 44);
      shape(ctx, null, (c) => c.arc(x, y, reach, 0, TAU), 1.2, '#c4ffb833');
    }
    for (const [petalX, petalY] of chorus.petals(boss)) {
      shape(ctx, null, line(x, y, petalX, petalY), 3, '#35a86b');
      star(ctx, petalX, petalY, { points: 4, inner: 5, outer: 10, turn: clock * 2, dark: '#35a86b', light: '#c4ffb8' });
    }
    star(ctx, x, y, {
      points: 9,
      inner: 14,
      outer: 20,
      turn: -clock * 0.5,
      dark: flash > 0 ? '#fff' : '#35a86b',
      light: '#7fe08f',
    });
    dot(ctx, x, y, 11, '#0c0a24');
    const mouth = chorus.isSinging(boss) ? 8 : 4;
    shape(ctx, '#ffd84a', (c) => c.ellipse(x, y, 7, mouth, 0, 0, TAU));
    dot(ctx, x, y, mouth * 0.4, '#fff');
  },
};

export const BOSSES = [mother, twins, chorus];
