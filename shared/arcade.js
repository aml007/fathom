import { TAU, clamp, randomBetween } from './math.js';
import { createAudio, vibrate } from './audio.js';
import { createBossFight } from './boss-fight.js';
import { bindControls, releaseAll } from './controls.js';
import { createTrigger } from './trigger.js';
import { bindTouch, steerX, steerY } from './touch.js';
import { createSession } from './session.js';
import { loadHighScore, saveHighScore } from './high-score.js';

const byId = (id) => document.getElementById(id);
const PORTRAIT_WIDTH = 220;
const LANDSCAPE_HEIGHT = 215;

/**
 * Everything a scrolling shooter needs around its rules: screen, sprites, HUD,
 * overlay, lives, effects, input and main loop. Each game supplies its hooks:
 * start, update, draw, paintBackdrop, move and, optionally, turn. With
 * `hasCharge`, a second finger or the X key forms a strong shot.
 */
export function createArcade({
  name,
  art,
  cell,
  ink,
  font,
  sound,
  bestiary,
  texts,
  extraLife,
  song,
  hooks,
  hasCharge = false,
}) {
  const canvas = byId('screen');
  const ctx = canvas.getContext('2d');
  const audio = createAudio(sound);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const session = createSession({ audio, song, font });

  const arcade = {
    ctx,
    audio,
    reducedMotion,
    width: PORTRAIT_WIDTH,
    height: 320,
    isLandscape: false,
    time: 0,
    mode: 'title',
    score: 0,
    level: 1,
    lives: 3,
    respawnIn: 0,
    invulnerableFor: 0,
    held: { left: 0, right: 0, up: 0, down: 0, x: 0, y: 0, fire: 0 },
  };

  let highScore = loadHighScore(name);
  let nextLife = extraLife;
  let pixelRatio = 2;
  let sprites = {};
  let silhouettes = {};
  let particles = [];
  let labels = [];
  let banner = null;
  let shakeFor = 0;
  let isReady = false;
  const trigger = createTrigger();

  arcade.isAlive = () => arcade.respawnIn <= 0;
  arcade.isVulnerable = () => arcade.isAlive() && arcade.invulnerableFor <= 0;
  arcade.isFiring = () => Boolean(arcade.held.fire || touch.isActive);
  /** For games where every press fires. See `createTrigger`. */
  arcade.pullTrigger = (dt) =>
    trigger.pull(dt, {
      isDown: arcade.isFiring(),
      isCharging: hasCharge && Boolean(arcade.held.charge || touch.isDouble),
      presses: touch.takePresses(),
    });
  arcade.charge = () => trigger.charge;
  arcade.direction = () => {
    const [x, y] = [steerX(arcade.held), steerY(arcade.held)];
    // Two keys at once are not faster than one.
    const length = Math.max(1, Math.hypot(x, y));
    return [x / length, y / length];
  };

  /* Interface */

  function updateHud() {
    byId('score').textContent = arcade.score;
    byId('high-score').textContent = highScore;
    byId('level').textContent = arcade.level;
    byId('lives').textContent = arcade.lives;
  }

  function overlayFor(mode) {
    if (mode === 'pause') {
      return ['Pausa', texts.pause, 'Seguir'];
    }
    if (mode === 'over') {
      const isRecord = arcade.score > 0 && arcade.score >= highScore;
      const summary = isRecord
        ? `Nuevo récord: ${arcade.score} puntos.`
        : `${arcade.score} puntos. ${texts.reached(arcade.level)} El récord es ${highScore}.`;
      return [texts.over, summary, 'Otra vez'];
    }
    return null;
  }

  function setMode(mode) {
    arcade.mode = mode;
    updateHud();
    releaseAll(arcade.held);
    touch.reset();
    trigger.reset();
    session.setMode(mode, arcade.level);
    const content = overlayFor(mode);
    byId('overlay').hidden = mode === 'play';
    byId('overlay').className = mode === 'title' ? '' : 'is-dimmed';
    if (content) {
      [byId('overlay-title').textContent, byId('overlay-text').textContent, byId('start-button').textContent] = content;
    }
  }

  arcade.setLevel = (level) => {
    arcade.level = level;
    updateHud();
  };

  arcade.showBanner = (title, subtitle = '', seconds = 1.9) => {
    banner = { title, subtitle, life: seconds };
  };

  arcade.label = (text, x, y) => labels.push({ text, x, y, life: 1.2 });

  arcade.addScore = (points, x, y) => {
    arcade.score += points;
    if (x !== undefined) {
      arcade.label(points, x, y);
    }
    if (arcade.score >= nextLife) {
      arcade.lives++;
      nextLife += extraLife * 2;
      arcade.showBanner('+1 vida', '', 1.2);
      audio.tone(500, 1300, 0.4);
    }
    if (arcade.score > highScore) {
      highScore = arcade.score;
      saveHighScore(name, highScore);
    }
    updateHud();
  };

  /* Effects */

  arcade.burst = (x, y, colour, count, speed = 80) => {
    for (let i = 0; i < count; i++) {
      const angle = randomBetween(0, TAU);
      const velocity = randomBetween(speed * 0.15, speed);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: randomBetween(0.25, 0.65),
        radius: randomBetween(0.8, 2.4),
        colour: i % 3 ? colour : '#fff',
      });
    }
  };

  arcade.shake = (seconds) => {
    shakeFor = reducedMotion ? 0 : seconds;
  };

  /** Takes a life when the player can be hit. Returns whether it did. */
  arcade.hitPlayer = (x, y, colour) => {
    if (!arcade.isVulnerable()) {
      return false;
    }
    arcade.lives--;
    arcade.respawnIn = 1.5;
    updateHud();
    arcade.burst(x, y, colour, 36, 115);
    arcade.shake(0.4);
    audio.noise(0.9, 500);
    vibrate(120);
    return true;
  };

  /* Drawing */

  function renderSprite(sprite, scale, frame = 0) {
    const image = document.createElement('canvas');
    image.width = image.height = Math.ceil(cell * scale);
    const pen = image.getContext('2d');
    pen.scale(scale, scale);
    pen.translate(cell / 2, cell / 2);
    art[sprite](pen, frame);
    return image;
  }

  arcade.sprite = (sprite, x, y, { frame = 0, angle = 0, size = 1, flash = false } = {}) => {
    const side = cell * size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.drawImage(sprites[sprite][Math.abs(Math.floor(frame)) % 2], -side / 2, -side / 2, side, side);
    if (flash) {
      ctx.globalAlpha = 0.6;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(sprites[sprite][0], -side / 2, -side / 2, side, side);
    }
    ctx.restore();
  };

  /** Draws the outline of a sprite as a soft shadow on the ground. */
  arcade.shadow = (sprite, x, y, frame = 0, size = 0.8) => {
    const side = cell * size;
    ctx.globalAlpha = 0.22;
    ctx.drawImage(silhouettes[sprite][Math.abs(Math.floor(frame)) % 2], x - side / 2, y - side / 2, side, side);
    ctx.globalAlpha = 1;
  };

  function toSilhouette(image) {
    const silhouette = document.createElement('canvas');
    silhouette.width = image.width;
    silhouette.height = image.height;
    const pen = silhouette.getContext('2d');
    pen.drawImage(image, 0, 0);
    pen.globalCompositeOperation = 'source-in';
    pen.fillStyle = ink;
    pen.fillRect(0, 0, image.width, image.height);
    return silhouette;
  }

  /** Paints once at screen resolution; returns the image for later use. */
  arcade.createLayer = (paint, width = arcade.width, height = arcade.height) => {
    const layer = document.createElement('canvas');
    layer.width = Math.ceil(width * pixelRatio);
    layer.height = Math.ceil(height * pixelRatio);
    const pen = layer.getContext('2d');
    pen.scale(pixelRatio, pixelRatio);
    paint(pen);
    return { image: layer, width, height };
  };

  arcade.drawLayer = ({ image, width, height }, x = 0, y = 0) => ctx.drawImage(image, x, y, width, height);

  arcade.text = (text, x, y, size, fill = '#fff') => {
    ctx.font = `400 ${size}px ${font}`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size / 4;
    ctx.strokeStyle = ink;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  };

  function drawEffects() {
    for (const { x, y, radius, colour, life } of particles) {
      ctx.globalAlpha = Math.min(1, life * 3);
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const { text, x, y } of labels) {
      arcade.text(text, clamp(x, 46, arcade.width - 46), clamp(y, 14, arcade.height - 6), 8.5);
    }
    if (banner && arcade.mode === 'play') {
      const size = Math.min(18, (arcade.width * 1.15) / banner.title.length);
      arcade.text(banner.title, arcade.width / 2, arcade.height * 0.46, size);
      const small = Math.min(8.5, (arcade.width * 1.42) / banner.subtitle.length);
      arcade.text(banner.subtitle, arcade.width / 2, arcade.height * 0.46 + 17, small, texts.accent);
    }
  }

  /** Whether to draw the player now: it blinks while it cannot be hit. */
  arcade.isPlayerVisible = () => {
    const isBlinking = arcade.mode === 'play' && arcade.invulnerableFor > 0 && Math.floor(arcade.time * 9) % 2;
    return arcade.isAlive() && arcade.mode !== 'over' && !isBlinking;
  };

  /* Main loop */

  function age(items, dt, rise = 0) {
    return items.filter((item) => {
      item.life -= dt;
      item.x += (item.vx ?? 0) * dt;
      item.y += ((item.vy ?? 0) - rise) * dt;
      return item.life > 0;
    });
  }

  function update(dt) {
    arcade.time += dt;
    shakeFor = Math.max(0, shakeFor - dt);
    particles = age(particles, dt);
    labels = age(labels, dt, 12);
    if (arcade.mode !== 'play') {
      return;
    }
    if (banner && (banner.life -= dt) <= 0) {
      banner = null;
    }
    arcade.invulnerableFor -= dt;
    if (!arcade.isAlive()) {
      arcade.respawnIn -= dt;
      if (arcade.isAlive()) {
        if (arcade.lives <= 0) {
          audio.tone(330, 60, 1);
          setMode('over');
          return;
        }
        arcade.invulnerableFor = 2.2;
        hooks.respawn();
      }
    }
    hooks.update(dt);
  }

  function frame(now) {
    const dt = Math.min(0.033, (now - (frame.last ?? now)) / 1000);
    frame.last = now;
    if (arcade.mode !== 'pause' && !session.isHolding(dt)) {
      update(dt);
    }
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (shakeFor > 0) {
      ctx.translate(randomBetween(-2, 2), randomBetween(-2, 2));
    }
    hooks.draw();
    drawEffects();
    session.draw(ctx, arcade.width, arcade.height);
    requestAnimationFrame(frame);
  }

  function resize() {
    const bounds = byId('viewport').getBoundingClientRect();
    if (!bounds.width || !bounds.height) {
      return;
    }
    const ratio = bounds.width / bounds.height;
    const isLandscape = ratio > 1.05;
    const width = isLandscape ? clamp(LANDSCAPE_HEIGHT * ratio, 228, 370) : PORTRAIT_WIDTH;
    const height = isLandscape ? LANDSCAPE_HEIGHT : clamp(PORTRAIT_WIDTH / ratio, 240, 370);
    const zoom = Math.min(bounds.width / width, bounds.height / height);
    const nextRatio = zoom * Math.min(devicePixelRatio || 1, 2.5);
    const changes = [width - arcade.width, height - arcade.height, (nextRatio - pixelRatio) * 50];
    if (isReady && changes.every((change) => Math.abs(change) < 0.5)) {
      return;
    }
    const hasTurned = isReady && isLandscape !== arcade.isLandscape;
    const scale = [width / arcade.width, height / arcade.height];
    Object.assign(arcade, { width, height, isLandscape });
    pixelRatio = nextRatio;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    canvas.style.width = `${width * zoom}px`;
    canvas.style.height = `${height * zoom}px`;
    sprites = Object.fromEntries(
      Object.keys(art).map((key) => [key, [0, 1].map((index) => renderSprite(key, pixelRatio, index))]),
    );
    silhouettes = Object.fromEntries(Object.entries(sprites).map(([key, frames]) => [key, frames.map(toSilhouette)]));
    hooks.paintBackdrop();
    hooks.resize(...scale);
    if (hasTurned && arcade.mode === 'play') {
      setMode('pause');
    }
    isReady = true;
  }

  /* Input */

  const touch = bindTouch({
    audio,
    isPlaying: () => arcade.mode === 'play',
    getWidth: () => arcade.width,
    onMove: (dx, dy) => arcade.isAlive() && hooks.move(dx, dy),
    onSecond: () => hasCharge,
  });

  function startGame(level = 1) {
    Object.assign(arcade, { score: 0, level, lives: 3, respawnIn: 0, invulnerableFor: 1.2 });
    nextLife = extraLife;
    particles = [];
    labels = [];
    hooks.start();
    setMode('play');
    texts.fanfare.forEach((note, i) => audio.tone(note, note, 0.2, undefined, 0.08, i * 0.1));
  }

  /** Connects a boss fight to this game. */
  arcade.setTense = session.setTense;

  arcade.createFight = ({ player, pace, shoot, hurt, onDefeat }) =>
    createBossFight({
      ctx,
      player,
      pace,
      shoot,
      hurt,
      onDefeat,
      view: () => arcade,
      isAlive: arcade.isAlive,
      score: arcade.addScore,
      burst: arcade.burst,
      shake: arcade.shake,
      push: (dx) => hooks.move(dx, 0),
      tone: audio.tone,
      noise: audio.noise,
    });

  arcade.run = () => {
    for (const { sprite, name: label, points } of bestiary) {
      const figure = document.createElement('figure');
      figure.append(renderSprite(sprite, 5), label, document.createElement('br'), `${points} pts`);
      byId('bestiary').append(figure);
    }
    bindControls({
      held: arcade.held,
      audio,
      hasVertical: true,
      fireKeys: [],
      hasCharge,
      isPlaying: () => arcade.mode === 'play',
      onStart: () => (arcade.mode === 'pause' ? setMode('play') : startGame()),
      onRestart: () => startGame(arcade.mode === 'over' ? arcade.level : 1),
      onTogglePause: () => {
        if (arcade.mode === 'play') {
          setMode('pause');
        } else if (arcade.mode === 'pause') {
          setMode('play');
        }
      },
      onAway: () => arcade.mode === 'play' && setMode('pause'),
    });
    resize();
    setMode('title');
    new ResizeObserver(resize).observe(byId('viewport'));
    requestAnimationFrame(frame);
  };

  return arcade;
}
