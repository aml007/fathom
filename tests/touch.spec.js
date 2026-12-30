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

test('the floating stick needs a short tilt, turns at once and lets go', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 340 });
  await page.goto('/games/swarm/index.html');
  const seen = await page.evaluate(async () => {
    const { bindTouch, steerX, steerY } = await import('/shared/touch.js');
    const held = { left: 0, right: 0, up: 0, down: 0, fire: 0 };
    const audio = { wake() {} };
    const touch = bindTouch({
      held,
      audio,
      hasVertical: true,
      isPlaying: () => true,
      getWidth: () => 370,
      onMove() {},
    });
    const send = (type, clientX, clientY) =>
      document
        .querySelector('#stage')
        .dispatchEvent(
          new PointerEvent(type, {
            pointerId: 7,
            pointerType: 'touch',
            clientX,
            clientY,
            bubbles: true,
            cancelable: true,
          }),
        );
    const read = () => [steerX(held), steerY(held)];
    send('pointerdown', 600, 200);
    send('pointermove', 602, 200);
    const resting = read();
    send('pointermove', 616, 200);
    const gentle = read();
    send('pointermove', 700, 200);
    const full = read();
    send('pointermove', 640, 200);
    const back = read();
    send('pointermove', 660, 120);
    const up = read();
    send('pointerup', 660, 120);
    return { resting, gentle, full, back, up, after: read(), isActive: touch.isActive };
  });
  expect(seen.resting[0]).toBeCloseTo(0);
  expect(seen.gentle[0]).toBeGreaterThan(0.1);
  expect(seen.gentle[0]).toBeLessThan(0.7);
  expect(seen.full[0]).toBeCloseTo(1.5);
  expect(seen.back[0]).toBeLessThan(0);
  expect(seen.up[1]).toBeLessThan(-1);
  expect(seen.after).toEqual([0, 0]);
  expect(seen.isActive).toBe(false);
});
