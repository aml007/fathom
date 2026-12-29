import { expect, test } from '@playwright/test';

const GAMES = ['stellar-tug', 'moon-siege', 'last-orbit', 'aurora', 'headwind', 'airmail', 'groundswell', 'abyssal'];

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => response.status() >= 400 && errors.push(`${response.status()} ${response.url()}`));
  return errors;
}

test('the home page lists every game without sideways scroll', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/index.html');
  await expect(page.locator('.play')).toHaveCount(GAMES.length);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('the altimeter follows the fall', async ({ page }) => {
  await page.goto('/index.html#moon-siege');
  await expect(page.locator('#altimeter')).toHaveText('384.400 km');
  await page.goto('/index.html#aurora');
  await expect(page.locator('#altimeter')).toHaveText('100 km');
  await page.goto('/index.html#headwind');
  await expect(page.locator('#altimeter')).toHaveText('11.000 m');
  await page.goto('/index.html#abyssal');
  await expect(page.locator('#altimeter')).toHaveText('−10.900 m');
});

for (const game of GAMES) {
  test(`${game}: starts, scores, pauses and resumes`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.clock.install();
    await page.goto(`/games/${game}/index.html`);
    await page.clock.runFor(300);
    await page.locator('#start-button').click();
    await expect(page.locator('#overlay')).toBeHidden();

    await page.keyboard.down(' ');
    for (let i = 0; i < 24; i++) {
      const key = i % 2 ? 'ArrowLeft' : 'ArrowRight';
      await page.keyboard.down(key);
      await page.clock.runFor(700);
      await page.keyboard.up(key);
      if (Number(await page.locator('#score').innerText()) > 0) {
        break;
      }
    }
    expect(Number(await page.locator('#score').innerText())).toBeGreaterThan(0);

    await page.locator('#pause-button').click();
    await expect(page.locator('#overlay-title')).toHaveText('Pausa');
    await page.locator('#start-button').click();
    await expect(page.locator('#overlay')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test(`${game}: the case study links to the game and its code`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(`/games/${game}/about.html`);
    await expect(page.locator('.play')).toHaveAttribute('href', 'index.html');
    await expect(page.locator('a[href="game.js"]')).toBeVisible();
    expect(errors).toEqual([]);
  });
}
