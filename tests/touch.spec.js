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

test('a second finger leaves the course alone', async ({ page }) => {
  await createPad(page);
  const x = await page.evaluate(() => {
    const { pad } = window;
    pad.send('pointerdown', 300, 200, 0, 1);
    pad.send('pointerdown', 360, 200, 0, 2);
    pad.send('pointermove', 310, 200, 200, 1);
    pad.send('pointermove', 370, 200, 200, 2);
    return pad.x;
  });
  expect(x).toBeCloseTo(11.5);
});

test('every press fires, holding keeps a calm fire and lifting stops it', async ({ page }) => {
  await page.goto('/games/swarm/index.html');
  const seen = await page.evaluate(async () => {
    const { createTrigger } = await import('/shared/trigger.js');
    const trigger = createTrigger();
    const run = (seconds, isDown, presses = 0) => {
      let shots = 0;
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        shots += trigger.pull(1 / 60, { isDown, presses: i ? 0 : presses }).shots;
      }
      return shots;
    };
    let burst = 0;
    for (let i = 0; i < 5; i++) {
      burst += run(0.05, true) + run(0.1, false);
    }
    return { burst, unseen: run(0.05, false, 2), lifted: run(2, false), held: run(2, true) };
  });
  expect(seen.burst).toBe(5);
  expect(seen.unseen).toBe(2);
  expect(seen.lifted).toBe(0);
  expect(seen.held).toBeGreaterThan(3);
  expect(seen.held).toBeLessThan(7);
});

test('two fingers form the ray and lifting one lets it go', async ({ page }) => {
  await page.clock.install();
  await page.route('**/swarm/game.js*', async (route) => {
    const response = await route.fetch();
    const probe =
      '\nwindow.look = () => ({ charge: arcade.charge(), rays: shots.filter((s) => s.isRay).length, shots: shots.length });';
    await route.fulfill({ response, body: (await response.text()) + probe });
  });
  await page.goto('/games/swarm/index.html');
  await page.clock.runFor(300);
  await page.locator('#start-button').tap();
  await page.clock.runFor(500);
  const client = await page.context().newCDPSession(page);
  const touch = (type, ...xs) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: xs.map((x, id) => ({ x, y: 680, id })) });
  const look = () => page.evaluate(() => window.look());

  await touch('touchStart', 180);
  await page.clock.runFor(100);
  expect(await look()).toEqual({ charge: 0, rays: 0, shots: 1 });
  await touch('touchStart', 180, 240);
  await page.clock.runFor(450);
  const forming = await look();
  expect(forming.charge).toBeGreaterThan(0.3);
  expect(forming.charge).toBeLessThan(0.7);
  await page.clock.runFor(1500);
  expect(await look()).toEqual({ charge: 1, rays: 0, shots: 0 });
  // Only the second finger leaves: the first one keeps flying.
  await touch('touchEnd', 180);
  await page.clock.runFor(50);
  expect(await look()).toMatchObject({ charge: 0, rays: 1 });
  await touch('touchEnd');
});

test('the X key forms the ray too, and a pause discards it', async ({ page }) => {
  await page.clock.install();
  await page.route('**/swarm/game.js*', async (route) => {
    const response = await route.fetch();
    const probe = '\nwindow.look = () => [arcade.charge(), shots.filter((s) => s.isRay).length];';
    await route.fulfill({ response, body: (await response.text()) + probe });
  });
  await page.goto('/games/swarm/index.html');
  await page.clock.runFor(300);
  await page.locator('#start-button').tap();
  await page.clock.runFor(500);
  const look = () => page.evaluate(() => window.look());
  await page.keyboard.down('x');
  await page.clock.runFor(1200);
  expect(await look()).toEqual([1, 0]);
  await page.keyboard.up('x');
  await page.clock.runFor(50);
  expect(await look()).toEqual([0, 1]);
  await page.clock.runFor(1500);
  await page.keyboard.down('x');
  await page.clock.runFor(1200);
  await page.keyboard.press('p');
  await page.keyboard.up('x');
  await page.keyboard.press('p');
  await page.clock.runFor(3500);
  expect(await look()).toEqual([0, 0]);
});

for (const game of GAMES) {
  test(`${game}: the strong shot forms with two fingers and teaches itself once`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.clock.install();
    await page.goto(`/games/${game}/index.html`);
    await page.clock.runFor(300);
    await page.locator('#start-button').tap();
    await page.clock.runFor(4200);
    const coach = page.locator('#coach');
    await expect(coach).toHaveText('Apoya otro dedo');
    await expect(coach).toBeVisible();
    const client = await page.context().newCDPSession(page);
    const touch = (type, ...xs) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints: xs.map((x, id) => ({ x, y: 660, id })) });
    for (let i = 0; i < 2; i++) {
      await touch('touchStart', 60);
      await touch('touchStart', 60, 130);
      await page.clock.runFor(1200);
      if (i === 0) {
        await expect(coach).toHaveText('Levántalo para lanzar');
      }
      await touch('touchEnd', 60);
      await page.clock.runFor(1500);
      await expect(coach).toBeHidden();
      await touch('touchEnd');
    }
    await page.reload();
    await page.clock.runFor(300);
    await page.locator('#start-button').tap();
    await page.clock.runFor(5000);
    await expect(coach).toBeHidden();
    expect(errors).toEqual([]);
  });
}
