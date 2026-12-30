import { clamp } from '../../shared/math.js';
import { sway } from '../../shared/boss-fight.js';
import { INK, box, dot, poly, shape } from './sprites.js';

const line = (x1, y1, x2, y2) => (c) => (c.moveTo(x1, y1), c.lineTo(x2, y2));
const mirrored = (x, y, side, points) => poly(...points.map((value, i) => (i % 2 ? y + value : x + side * value)));

function shadow(ctx, x, y, width, height) {
  shape(ctx, '#14070b66', (c) => c.ellipse(x + 12, y + 20, width, height, 0, 0, Math.PI * 2));
}

/** A flying fortress. The bridge opens when its three turrets are gone. */
const bastion = {
  name: 'El Bastión',
  hint: 'Destruye sus tres torretas',
  health: 34,
  points: 3000,
  colour: '#ff8a3c',
  rest: 0.95,
  enter: (boss) => (boss.parts = [0, 1, 2].map(() => ({ health: 6 + boss.tier * 2, radius: 11 }))),
  move: (boss, dt, { view }) => sway(boss, dt, view, { margin: 92, tall: 62, low: 44 }),
  place: (boss, index) => [boss.x + (index - 1) * 52, boss.y + 13],
  hasTurrets: (boss) => boss.parts.some(({ health }) => health > 0),
  weak: (boss) => (bastion.hasTurrets(boss) ? [] : [-1, 0, 1].map((i) => [boss.x + i * 26, boss.y, 22])),
  armour: (boss) => (bastion.hasTurrets(boss) ? [-2, -1, 0, 1, 2].map((i) => [boss.x + i * 32, boss.y - 4, 17]) : []),
  attacks: [
    (boss, act) => {
      if (!bastion.hasTurrets(boss)) {
        act.ring(boss.x, boss.y + 10, 16, 64, act.aim(boss.x, boss.y) + 0.3, 3);
        return;
      }
      const working = [0, 1, 2].filter((i) => boss.parts[i].health > 0);
      act.fan(...bastion.place(boss, working[boss.turn % working.length]), 1, 0, 88);
    },
    (boss, act) => act.fan(boss.x, boss.y + 14, bastion.hasTurrets(boss) ? 1 : 3, 0.28, 92),
  ],
  draw(ctx, boss) {
    const { x, y, flash, clock, parts } = boss;
    const plate = [0, -28, 34, -26, 44, -16, 78, -20, 86, -6, 80, 14, 60, 20, 34, 16, 20, 26, 0, 28];
    shadow(ctx, x, y, 84, 26);
    for (const [side, colour] of [
      [-1, '#5d6a84'],
      [1, '#414d66'],
    ]) {
      shape(ctx, flash > 0 ? '#a9b6cf' : colour, mirrored(x, y, side, plate));
      shape(ctx, '#e8453c', mirrored(x, y, side, [70, -15, 78, -16, 82, -6, 74, -4]));
      shape(ctx, '#2b3449', mirrored(x, y, side, [16, -20, 32, -19, 38, -11, 16, -10]));
    }
    shape(ctx, '#232b3f', box(x - 13, y - 22, 26, 20, 4));
    const isOpen = !bastion.hasTurrets(boss);
    dot(ctx, x, y - 12, isOpen ? 8 + Math.sin(clock * 8) : 4, isOpen ? '#ffd84a' : '#e8453c');
    dot(ctx, x, y - 12, 2.4, '#fff');
    parts.forEach((part, i) => {
      const [partX, partY] = bastion.place(boss, i);
      dot(ctx, partX, partY, 10.5, INK);
      if (part.health > 0) {
        dot(ctx, partX, partY, 9, part.flash > 0 ? '#fff' : '#c7ced8');
        shape(ctx, '#5b667a', box(partX - 4.7, partY + 2, 3, 13, 1));
        shape(ctx, '#5b667a', box(partX + 1.7, partY + 2, 3, 13, 1));
        dot(ctx, partX, partY, 4.6, '#e8453c');
      } else {
        dot(ctx, partX, partY, 5, Math.sin(clock * 20) > 0 ? '#ff8a3c' : '#c9432a');
      }
    });
  },
};

/** It charges down the screen and shows its open jaw on the way back. */
const ram = {
  name: 'El Ariete',
  hint: 'Aparta y dispara cuando retroceda',
  health: 20,
  points: 3500,
  colour: '#e8453c',
  rest: 1.3,
  isRetreating: (boss) => boss.phase > 3.2,
  move(boss, dt, { view, player, noise, shake }) {
    const home = view.isLandscape ? 44 : 60;
    const before = boss.phase ?? 0;
    boss.phase = boss.clock % 5.8;
    if (boss.phase < 1.9) {
      boss.x = clamp(boss.x + clamp((player.x - boss.x) / 20, -1, 1) * 74 * dt, 34, view.width - 34);
      boss.y += (home - boss.y) * Math.min(1, dt * 2);
    } else if (boss.phase < 2.6) {
      boss.y += (home - 14 - boss.y) * Math.min(1, dt * 4);
    } else if (boss.phase < 3.2) {
      boss.y = Math.min(view.height - 40, boss.y + 520 * dt);
      if (before < 2.6) {
        noise(0.6, 600);
        shake(0.2);
      }
    } else {
      boss.y += (home - boss.y) * Math.min(1, dt * 0.9);
    }
  },
  weak: (boss) => (ram.isRetreating(boss) ? [[boss.x, boss.y + 12, 24]] : []),
  armour: (boss) => (ram.isRetreating(boss) ? [[boss.x, boss.y - 12, 20]] : [[boss.x, boss.y, 28]]),
  attacks: [
    (boss, act) => {
      [-1, 1].forEach((side) => act.shoot(boss.x + side * 24, boss.y, Math.PI / 2 - side * 0.35, 78));
    },
    (boss, act) => act.fan(boss.x, boss.y + 20, 3, 0.4, 82),
  ],
  draw(ctx, boss) {
    const { x, y, flash, clock, phase = 0 } = boss;
    const isOpen = ram.isRetreating(boss);
    const isAiming = phase > 1.9 && phase < 2.6;
    if (isAiming) {
      shape(ctx, Math.sin(clock * 40) > 0 ? '#e8453c44' : '#e8453c1c', box(x - 28, y + 20, 56, 420, 0));
    }
    shadow(ctx, x, y, 30, 36);
    const jaw = isOpen ? 9 : 0;
    for (const [side, body, face] of [
      [-1, '#5d6a84', '#f06a5c'],
      [1, '#414d66', '#a32f24'],
    ]) {
      const flame = phase > 2.6 && phase < 3.2 ? 26 : 9 + Math.sin(clock * 30) * 2;
      shape(ctx, '#ffd84a', mirrored(x, y, side, [10, -32, 22, -32, 16, -32 - flame]));
      shape(ctx, body, mirrored(x, y, side, [0, -34, 24, -32, 34, -8, 28, 12, 0, 12]));
      shape(
        ctx,
        isOpen && flash > 0 ? '#fff' : face,
        mirrored(x, y, side, [jaw, 4, 30 + jaw * 0.4, 8, 22 + jaw, 24, jaw + 2, 40]),
      );
      shape(ctx, '#2b3449', mirrored(x, y, side, [8, -24, 20, -22, 24, -8, 8, -8]));
    }
    if (isOpen) {
      dot(ctx, x, y + 14, 9 + Math.sin(clock * 10), '#ff8a3c');
      dot(ctx, x, y + 14, 5, '#fff6c2');
    }
    dot(ctx, x, y - 4, 4, isAiming ? '#ffd84a' : INK);
  },
};

/** Two claws burn whole rows. The hub is only open while they do. */
const pincers = {
  name: 'Las Tenazas',
  hint: 'Cambia de altura entre los rayos',
  health: 24,
  points: 4000,
  colour: '#ffd84a',
  rest: 1.5,
  enter(boss) {
    boss.parts = [0, 1].map(() => ({ health: 9 + boss.tier * 3, radius: 14 }));
    boss.rows = [0.5, 0.75];
    boss.openFor = 2;
  },
  move(boss, dt, { view, player }) {
    boss.view = view;
    boss.openFor -= dt;
    boss.x = view.width / 2 + Math.sin(boss.clock * 0.6) * view.width * 0.16;
    boss.y += ((view.isLandscape ? 40 : 54) - boss.y) * Math.min(1, dt * 1.6);
    if (boss.openFor < 0.4) {
      boss.rows[0] += (clamp(player.y / view.height, 0.4, 0.92) - boss.rows[0]) * Math.min(1, dt * 1.6);
      boss.rows[1] += (clamp(player.y / view.height - 0.26, 0.34, 0.92) - boss.rows[1]) * Math.min(1, dt * 1.6);
    }
  },
  place(boss, index) {
    const { width, height } = boss.view ?? { width: 220, height: 320 };
    return [index ? width - 15 : 15, height * boss.rows[index]];
  },
  isOpen: (boss) => boss.openFor > 0 || boss.parts.every(({ health }) => health <= 0),
  weak: (boss) => (pincers.isOpen(boss) ? [[boss.x, boss.y, 22]] : []),
  armour: (boss) => (pincers.isOpen(boss) ? [] : [[boss.x, boss.y, 24]]),
  attacks: [
    (boss, act) => {
      boss.openFor = 2.4;
      boss.parts.forEach(({ health }, i) => {
        if (health > 0) {
          const [, y] = pincers.place(boss, i);
          act.beam([4, y, act.view.width - 4, y], { width: 12, warning: 1.1, colour: '#ffd84a' });
        }
      });
    },
    (boss, act) => act.fan(boss.x, boss.y + 18, 3, 0.3, 86),
    (boss, act) => act.fan(boss.x, boss.y + 18, 2, 0.5, 78),
  ],
  draw(ctx, boss) {
    const { x, y, flash, clock, parts } = boss;
    parts.forEach((part, i) => {
      if (part.health <= 0) {
        return;
      }
      const [clawX, clawY] = pincers.place(boss, i);
      const side = i ? -1 : 1;
      shape(ctx, null, (c) => (c.moveTo(x, y), c.quadraticCurveTo(clawX, y, clawX - side * 6, clawY)), 6, '#414d6699');
      const at = (points) => poly(...points.map((value, k) => (k % 2 ? clawY + value : clawX + side * value)));
      shape(ctx, part.flash > 0 ? '#fff' : '#8d99ab', at([-15, -9, 4, -14, 16, -8, 8, -3, 8, 3, 16, 8, 4, 14, -15, 9]));
      shape(ctx, '#e8453c', at([-9, -5, 3, -7, 3, 7, -9, 5]));
      dot(ctx, clawX + side * 6, clawY, 3, '#ffd84a');
    });
    shadow(ctx, x, y, 34, 22);
    for (const [side, colour] of [
      [-1, '#8d99ab'],
      [1, '#5b667a'],
    ]) {
      shape(ctx, colour, mirrored(x, y, side, [0, -24, 20, -20, 36, -4, 28, 16, 12, 24, 0, 22]));
      shape(ctx, '#e8453c', mirrored(x, y, side, [24, -8, 31, -3, 26, 9, 20, 6]));
    }
    dot(ctx, x, y, 14, INK);
    if (pincers.isOpen(boss)) {
      dot(ctx, x, y, 11 + Math.sin(clock * 9), flash > 0 ? '#fff' : '#ff8a3c');
      dot(ctx, x, y, 5, '#fff6c2');
    } else {
      shape(ctx, null, line(x - 9, y, x + 9, y), 4, '#c7ced8');
      shape(ctx, null, line(x, y - 9, x, y + 9), 4, '#8d99ab');
    }
  },
};

export const BOSSES = [bastion, ram, pincers];
