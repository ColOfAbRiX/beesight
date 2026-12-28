import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../../../support/flight-view.js';

test('Wind correction applies and removes stored layered and uniform winds', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'wind');

  await expect(page.locator('input[name="wind-mode"]')).toHaveCount(3);
  await expect(page.locator('#wind-toggle')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.windValues().layers.length)).toBeGreaterThan(10);

  await page.locator('input[name="wind-mode"][value="layered"]').check();
  await expect(page.locator('#wind-toggle')).toBeVisible();
  await expect(page.locator('#wind-toggle')).toHaveText(/Apply wind correction/);
  await page.locator('#wind-toggle').click();
  expect(await page.evaluate(() => window.windValues().active)).toBe(true);
  await expect(page.locator('#wind-toggle')).toHaveText(/Remove wind correction/);

  await page.locator('#wind-toggle').click();
  expect(await page.evaluate(() => window.windValues().active)).toBe(false);
  await expect(page.locator('#wind-toggle')).toHaveText(/Apply wind correction/);

  await page.locator('input[name="wind-mode"][value="single"]').check();
  await page.locator('#wind-single-speed').fill('12');
  await page.locator('#wind-single-from').fill('270');
  await page.locator('#wind-single-from').press('Tab');
  await page.locator('#wind-toggle').click();
  const uniform = await page.evaluate(() => window.windValues());
  expect(uniform.active).toBe(true);
  expect(uniform.mode).toBe('single');

  await page.locator('input[name="wind-mode"][value="none"]').check();
  expect(await page.evaluate(() => window.windValues().active)).toBe(false);
  await expect(page.locator('#wind-toggle')).toBeHidden();
  expect(pageErrors).toEqual([]);
});
