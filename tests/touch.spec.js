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

  test(`${game}: sideways, everything fits and nothing covers the screen`, async ({ page }) => {
    await page.setViewportSize({ width: 740, height: 340 });
    await page.goto(`/games/${game}/index.html`);
    const stage = await page.locator('#stage').boundingBox();
    const strip = await page.locator('#strip').boundingBox();
    const figures = await page.locator('#figures').boundingBox();
    const start = await page.locator('#start-button').boundingBox();
    expect(stage.width).toBeGreaterThan(420);
    expect(stage.y + stage.height).toBeLessThanOrEqual(340);
    expect(strip.x).toBeGreaterThanOrEqual(stage.x + stage.width);
    expect(figures.x + figures.width).toBeLessThanOrEqual(stage.x);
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
