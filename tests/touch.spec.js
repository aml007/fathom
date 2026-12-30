import { expect, test } from '@playwright/test';

const GAMES = ['swarm', 'firing-line', 'stellar-tug', 'moon-siege', 'last-orbit', 'aurora', 'groundswell', 'abyssal'];

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 760 } });

/** Sends touches straight to the strip, as a thumb would. */
async function createThumb(page) {
  const box = await page.locator('#strip').boundingBox();
  const client = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
  const at = (dx, dy) => [{ x: box.x + box.width / 2 + dx, y: box.y + box.height / 2 + dy }];
  return {
    press: () => send('touchStart', at(0, 0)),
    slide: (dx, dy = 0) => send('touchMove', at(dx, dy)),
    lift: () => send('touchEnd', []),
  };
}

for (const game of GAMES) {
  test(`${game}: one thumb on the strip is enough to play`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.clock.install();
    await page.goto(`/games/${game}/index.html`);
    await page.clock.runFor(300);
    await page.locator('#start-button').tap();
    await page.clock.runFor(1500);

    const thumb = await createThumb(page);
    const score = async () => Number(await page.locator('#score').innerText());
    for (let i = 0; i < 40 && (await score()) === 0; i++) {
      await thumb.press();
      await thumb.slide(i % 2 ? 40 : -40);
      await page.clock.runFor(700);
      await thumb.lift();
      // A short touch drops a charge in the game that is played with taps.
      await thumb.press();
      await thumb.lift();
      await page.clock.runFor(300);
    }
    expect(await score()).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test(`${game}: sideways, the screen takes all the height and nothing covers it`, async ({ page }) => {
    await page.setViewportSize({ width: 740, height: 340 });
    await page.goto(`/games/${game}/index.html`);
    const stage = await page.locator('#stage').boundingBox();
    const buttons = await page.locator('.hud-actions').boundingBox();
    const figures = await page.locator('#figures').boundingBox();
    const start = await page.locator('#start-button').boundingBox();
    expect(stage.width).toBeGreaterThan(540);
    expect(stage.y + stage.height).toBeLessThanOrEqual(340);
    expect(stage.height).toBeGreaterThan(320);
    expect(buttons.x + buttons.width).toBeLessThanOrEqual(stage.x);
    expect(figures.x).toBeGreaterThanOrEqual(stage.x + stage.width);
    await expect(page.locator('#strip')).toBeHidden();
    expect(start.y + start.height).toBeLessThanOrEqual(stage.y + stage.height);
    await expect(page.locator('#full-button')).toBeVisible();
  });
}

test('resuming waits for a countdown, and a game can start again', async ({ page }) => {
  await page.clock.install();
  await page.goto('/games/last-orbit/index.html');
  await page.clock.runFor(300);
  await page.locator('#start-button').tap();
  await page.clock.runFor(2500);
  await page.locator('#pause-button').tap();
  await expect(page.locator('#restart-button')).toBeVisible();
  await page.locator('#start-button').tap();
  const picture = () => page.locator('#screen').evaluate((canvas) => canvas.toDataURL());
  await page.clock.runFor(100);
  const before = await picture();
  await page.clock.runFor(300);
  expect(await picture()).toBe(before);
  await page.clock.runFor(2200);
  expect(await picture()).not.toBe(before);
  await page.locator('#pause-button').tap();
  await page.locator('#restart-button').tap();
  await expect(page.locator('#overlay')).toBeHidden();
  await expect(page.locator('#level')).toHaveText('1');
});

test('the sound choice is remembered in every game', async ({ page }) => {
  await page.goto('/games/swarm/index.html');
  await page.locator('#sound-button').tap();
  await page.goto('/games/abyssal/index.html');
  await expect(page.locator('#sound-button')).toHaveAttribute('aria-pressed', 'false');
});

/** Binds the touch controls to a page at rest and moves a finger at a given pace. */
async function createPad(page) {
  await page.setViewportSize({ width: 740, height: 340 });
  await page.goto('/games/swarm/index.html');
  await page.evaluate(async () => {
    const { bindTouch } = await import('/shared/touch.js');
    const pad = { x: 0, y: 0, taps: 0 };
    pad.touch = bindTouch({
      audio: { wake() {} },
      isPlaying: () => true,
      getWidth: () => document.querySelector('#screen').clientWidth,
      onMove: (dx, dy) => {
        pad.x += dx;
        pad.y += dy;
      },
      onTap: () => pad.taps++,
    });
    pad.send = (type, clientX, clientY, timeStamp = 0, pointerId = 7) => {
      const event = new PointerEvent(type, { pointerId, pointerType: 'touch', clientX, clientY, bubbles: true });
      Object.defineProperty(event, 'timeStamp', { value: timeStamp });
      document.querySelector('#stage').dispatchEvent(event);
    };
    pad.slide = (distance, milliseconds) => {
      pad.x = pad.y = 0;
      pad.send('pointerdown', 300, 200);
      for (let t = 8; t <= milliseconds; t += 8) {
        pad.send('pointermove', 300 + (distance * t) / milliseconds, 200, t);
      }
      pad.send('pointerup', 300 + distance, 200);
      return pad.x;
    };
    window.pad = pad;
  });
}

test('slow fingers are precise and quick ones cross the field', async ({ page }) => {
  await createPad(page);
  const { slow, quick, back, width } = await page.evaluate(() => ({
    slow: window.pad.slide(40, 800),
    quick: window.pad.slide(200, 160),
    back: window.pad.slide(-200, 160),
    width: document.querySelector('#screen').clientWidth,
  }));
  expect(slow).toBeGreaterThan(40);
  expect(slow).toBeLessThan(50);
  expect(quick).toBeGreaterThan(width);
  expect(back).toBeCloseTo(-quick);
});

test('time waits for the thumb, but not forever', async ({ page }) => {
  await createPad(page);
  const run = await page.evaluate(() => {
    const { touch, send } = window.pad;
    const second = () => Array.from({ length: 60 }, () => touch.warp(1 / 60)).reduce((sum, dt) => sum + dt, 0);
    const untouched = second();
    send('pointerdown', 300, 200);
    const playing = second();
    send('pointerup', 300, 200);
    const waiting = second();
    second();
    const spent = second();
    return { untouched, playing, waiting, spent, isActive: touch.isActive };
  });
  expect(run.untouched).toBeCloseTo(1);
  expect(run.playing).toBeCloseTo(1);
  expect(run.waiting).toBeLessThan(0.5);
  expect(run.spent).toBeCloseTo(1, 1);
  expect(run.isActive).toBe(false);
});

test('one thumb takes over from the other', async ({ page }) => {
  await createPad(page);
  const x = await page.evaluate(() => {
    const { pad } = window;
    pad.send('pointerdown', 100, 200, 0, 1);
    pad.send('pointerdown', 600, 200, 0, 2);
    pad.send('pointerup', 100, 200, 10, 1);
    pad.send('pointermove', 610, 200, 200, 2);
    return pad.x;
  });
  expect(x).toBeCloseTo(11.5);
});

test('every press fires, and a rest before it charges the shot', async ({ page }) => {
  await page.goto('/games/swarm/index.html');
  const seen = await page.evaluate(async () => {
    const { createTrigger } = await import('/shared/trigger.js');
    const trigger = createTrigger();
    const run = (seconds, isDown, presses = 0) => {
      const shots = [];
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        shots.push(...trigger.pull(1 / 60, isDown, i ? 0 : presses));
      }
      return shots;
    };
    run(2, false);
    const first = run(0.05, true);
    const burst = [];
    for (let i = 0; i < 5; i++) {
      run(0.1, false);
      burst.push(...run(0.05, true));
    }
    run(0.6, false);
    const half = run(0.05, true);
    const lifted = run(2, false);
    const full = run(0.05, true);
    run(0.1, false);
    const unseen = run(0.05, false, 2);
    const held = run(2, true).length;
    return { first, burst, half, lifted, full, unseen, held };
  });
  expect(seen.first).toEqual([0]);
  expect(seen.burst).toEqual([0, 0, 0, 0, 0]);
  expect(seen.half[0]).toBeGreaterThan(0.4);
  expect(seen.half[0]).toBeLessThan(0.7);
  expect(seen.lifted).toEqual([]);
  expect(seen.full).toEqual([1]);
  expect(seen.unseen).toEqual([0, 0]);
  expect(seen.held).toBeLessThan(7);
});
