import { TAU, clamp, pick } from '../../shared/math.js';
import { sway } from '../../shared/boss-fight.js';
import { INK, dot, poly, shape } from './sprites.js';

const line = (x1, y1, x2, y2) => (c) => (c.moveTo(x1, y1), c.lineTo(x2, y2));

function eye(ctx, x, y, radius, look = 0) {
  dot(ctx, x, y, radius, '#fff');
  dot(ctx, x + look, y + radius * 0.25, radius * 0.55, INK);
}

/** Its stinging curtain falls everywhere except in one lane. */
const medusa = {
  name: 'La Gran Medusa',
  hint: 'Busca el hueco entre los tentáculos',
  health: 20,
  points: 3000,
  colour: '#ff7d9d',
  rest: 1.7,
  pulse: (boss) => Math.sin(boss.clock * 1.7),
  move: (boss, dt, { view }) => sway(boss, dt, view, { margin: 60, speed: 0.5, tall: 72, low: 48 }),
  weak: (boss) => (medusa.pulse(boss) > -0.3 ? [[boss.x, boss.y, 26]] : []),
  armour: (boss) => (medusa.pulse(boss) > -0.3 ? [] : [[boss.x, boss.y, 26]]),
  attacks: [
    (boss, act) => {
      const { width, height } = act.view;
      const lanes = 5;
      const home = Math.floor((act.player.x / width) * lanes);
      const free = pick([home - 1, home + 1].filter((lane) => lane >= 0 && lane < lanes));
      for (let lane = 0; lane < lanes; lane++) {
        if (lane !== free) {
          const x = ((lane + 0.5) * width) / lanes;
          act.beam([x, boss.y + 30, x, height + 6], { width: 15, warning: 1.35, life: 0.4, colour: '#ff9fb8' });
        }
      }
    },
    (boss, act) => act.fan(boss.x, boss.y + 20, 3, 0.3, 78),
    (boss, act) => act.ring(boss.x, boss.y, 16, 60, act.aim(boss.x, boss.y) - 0.3, 3),
  ],
  draw(ctx, boss) {
    const { x, y, clock, flash } = boss;
    const pulse = medusa.pulse(boss);
    const isGlowing = pulse > -0.3;
    const [wide, tall] = [40 - pulse * 4, 34 + pulse * 4];
    for (let i = -4; i <= 4; i++) {
      const curl = Math.sin(clock * 2 + i) * 8;
      shape(
        ctx,
        null,
        (c) => {
          c.moveTo(x + i * 8, y + 6);
          c.quadraticCurveTo(x + i * 9 + curl, y + 28, x + i * 10 - curl * 0.6, y + 48 - Math.abs(i) * 3);
        },
        2.6,
        i % 2 ? '#ff9fb8' : '#d9527a',
      );
    }
    const bell = (scale) => (c) => {
      c.moveTo(x - wide * scale, y + 8);
      c.bezierCurveTo(
        x - wide * scale,
        y - tall * 1.3 * scale,
        x + wide * scale,
        y - tall * 1.3 * scale,
        x + wide * scale,
        y + 8,
      );
      for (let i = 0; i < 5; i++) {
        const start = x + wide * scale * (1 - i * 0.4);
        c.quadraticCurveTo(start - wide * scale * 0.2, y + 17, start - wide * scale * 0.4, y + 8);
      }
    };
    shape(ctx, flash > 0 ? '#fff' : '#ff7d9d', bell(1));
    shape(ctx, '#ffb3c6', bell(0.72));
    dot(ctx, x, y - 6, isGlowing ? 11 + pulse * 2 : 5, isGlowing ? '#fff3a8' : '#d9527a');
    dot(ctx, x, y - 6, isGlowing ? 5 : 2, '#fff');
    eye(ctx, x - 17, y + 2, 4.5, clamp(Math.sin(clock) * 1.5, -1.5, 1.5));
    eye(ctx, x + 17, y + 2, 4.5, clamp(Math.sin(clock) * 1.5, -1.5, 1.5));
  },
};

/** It strikes from the walls, one side and then the other. Aim at the head. */
const moray = {
  name: 'La Morena',
  hint: 'Sale de las paredes: apunta a la cabeza',
  health: 14,
  points: 3500,
  colour: '#f0b429',
  rest: 1.35,
  enter: (boss) => Object.assign(boss, { side: -1, lunge: 0, row: 0 }),
  move(boss, dt, { view, noise }) {
    const { width, height } = view;
    const beat = 4.4;
    const phase = boss.clock % beat;
    if (phase < dt * 1.5) {
      boss.side *= -1;
      boss.row = (boss.row + 1) % 3;
      noise(0.3, 500);
    }
    boss.lunge = phase < 0.6 ? 0 : Math.sin(((phase - 0.6) / (beat - 0.6)) * Math.PI);
    boss.y = height * [0.2, 0.34, 0.27][boss.row] + Math.sin(boss.clock * 2.4) * 8;
    boss.wall = boss.side > 0 ? -10 : width + 10;
    boss.x = boss.wall + boss.side * (boss.lunge * (width * 0.8) - 14);
  },
  weak: (boss) => (boss.lunge > 0.12 ? [[boss.x, boss.y, 17]] : []),
  attacks: [
    (boss, act) => boss.lunge > 0.2 && act.fan(boss.x, boss.y + 8, 3, 0.28, 82),
    (boss, act) => boss.lunge > 0.2 && act.shoot(boss.x, boss.y + 8, Math.PI / 2, 96),
    (boss, act) => {
      const { width, height } = act.view;
      const x = clamp(act.player.x, 16, width - 16);
      const fry = { chase: 36, limit: 60, radius: 7, points: 40, colour: '#f0b429', kind: 'seeker' };
      act.throw({ x: width - x, y: height * 0.1, vy: 30, ...fry });
    },
  ],
  draw(ctx, boss) {
    const { x, y, side, wall = -10, clock, flash } = boss;
    const steps = 16;
    const spine = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      return [wall + (x - wall) * t, y + Math.sin(clock * 4 + i * 0.7) * 7 * (1 - t)];
    });
    const trace = (c) => spine.forEach((point, i) => c[i ? 'lineTo' : 'moveTo'](...point));
    shape(ctx, null, trace, 25, INK);
    shape(ctx, null, trace, 21, '#c98512');
    ctx.save();
    ctx.translate(0, -4);
    shape(ctx, null, trace, 10, '#f0b429');
    ctx.restore();
    spine.forEach(([pointX, pointY], i) => i % 2 && dot(ctx, pointX, pointY + 4, 2.4, '#8a5208'));
    const at = (points) => poly(...points.map((value, i) => (i % 2 ? y + value : x + side * value)));
    const gape = 5 + Math.sin(clock * 5) * 4;
    shape(ctx, flash > 0 ? '#fff' : '#f0b429', at([-10, -13, 6, -13, 22, -3, 20, 1, -6, 2]));
    shape(ctx, '#c98512', at([-10, 13, 8, 12, 20, gape, 4, 3, -8, 2]));
    shape(ctx, '#fff', at([8, 0, 11, 5, 14, -1]));
    shape(ctx, '#fff', at([15, -1, 17.5, 4, 20, -1]));
    eye(ctx, x + side * 2, y - 6, 4.2, side);
  },
};

/** The light goes out: only its lure and what glows can be seen. */
const elder = {
  name: 'El Abuelo',
  hint: 'Dispara a la boca abierta',
  health: 28,
  points: 4000,
  colour: '#ffe676',
  rest: 1.4,
  isOpen: (boss) => boss.clock % 4.4 > 1.5,
  move: (boss, dt, { view }) => {
    boss.view = view;
    sway(boss, dt, view, { margin: 66, speed: 0.45, tall: 78, low: 52 });
  },
  weak: (boss) => (elder.isOpen(boss) ? [[boss.x, boss.y + 10, 22]] : []),
  armour: (boss) => (elder.isOpen(boss) ? [] : [[boss.x, boss.y, 32]]),
  lure: (boss) => [boss.x + Math.sin(boss.clock * 1.3) * 46, boss.y + 34 + Math.cos(boss.clock * 2) * 6],
  attacks: [
    (boss, act) => {
      const fry = { chase: 60, limit: 62, radius: 7, points: 40, colour: '#c9b2f2', kind: 'seeker' };
      [-1, 1].forEach((side) => act.throw({ x: boss.x + side * 14, y: boss.y + 14, vx: side * 50, vy: 20, ...fry }));
    },
    (boss, act) => act.fan(...elder.lure(boss), 3, 0.26, 82),
    (boss, act) => act.fan(...elder.lure(boss), 1, 0, 104),
  ],
  draw(ctx, boss) {
    const { x, y, clock, flash, view } = boss;
    const [lureX, lureY] = elder.lure(boss);
    if (view) {
      const reach = Math.max(view.width, view.height);
      const dark = ctx.createRadialGradient(lureX, lureY, 10, lureX, lureY, reach * 0.62);
      dark.addColorStop(0, '#02101700');
      dark.addColorStop(1, '#021017e0');
      ctx.fillStyle = dark;
      ctx.fillRect(-4, -4, view.width + 8, view.height + 8);
    }
    const isOpen = elder.isOpen(boss);
    for (const side of [-1, 1]) {
      const flap = Math.sin(clock * 3) * 5;
      shape(
        ctx,
        '#5a3f8f',
        poly(x + side * 30, y - 6, x + side * 52, y - 16 + flap, x + side * 48, y + 12 + flap, x + side * 28, y + 12),
      );
    }
    dot(ctx, x, y, 35, flash > 0 ? '#fff' : '#5a3f8f');
    dot(ctx, x - 2, y - 2, 32, '#7d5cc0');
    const jaw = isOpen ? 17 : 4;
    shape(ctx, '#26123f', (c) => c.ellipse(x, y + 11, 25, jaw, 0, 0, TAU));
    if (isOpen) {
      dot(ctx, x, y + 12, 9 + Math.sin(clock * 9), '#ff6b5e');
      dot(ctx, x, y + 12, 4, '#ffe3d6');
    }
    for (let i = -3; i <= 3; i++) {
      const edge = jaw * Math.sqrt(1 - (i / 4) ** 2);
      shape(ctx, '#f4fbef', poly(x + i * 6 - 3, y + 11 - edge, x + i * 6 + 3, y + 11 - edge, x + i * 6, y + 17 - edge));
      shape(ctx, '#d8e8dc', poly(x + i * 6 - 3, y + 11 + edge, x + i * 6 + 3, y + 11 + edge, x + i * 6, y + 6 + edge));
    }
    eye(ctx, x - 14, y - 14, 7);
    eye(ctx, x + 14, y - 14, 7);
    shape(ctx, null, line(x - 23, y - 23, x - 7, y - 19), 3, '#3a2563');
    shape(ctx, null, line(x + 23, y - 23, x + 7, y - 19), 3, '#3a2563');
    shape(
      ctx,
      null,
      (c) => (c.moveTo(x, y - 32), c.bezierCurveTo(x, y - 60, lureX, y - 44, lureX, lureY)),
      2,
      '#c9b2f2',
    );
    const glow = ctx.createRadialGradient(lureX, lureY, 0, lureX, lureY, 16);
    glow.addColorStop(0, '#fffbd0');
    glow.addColorStop(0.35, '#ffe676');
    glow.addColorStop(1, '#ffe67600');
    dot(ctx, lureX, lureY, 16, glow);
  },
};

export const BOSSES = [medusa, moray, elder];
