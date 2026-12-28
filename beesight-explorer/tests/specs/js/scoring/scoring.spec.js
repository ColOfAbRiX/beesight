import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../../../support/flight-view.js';

test('Scoring shows the competition window and reacts to an altitude change', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'polar');
  await expect(page.locator('#scoring-card')).toBeVisible();

  await expect(page.locator('#scoring-time')).toHaveText(/^\d+(\.\d+)? s$/);
  await expect(page.locator('#scoring-distance')).toHaveText(/^\d+(\.\d+)? (mi|km)$/);
  await expect(page.locator('#scoring-speed')).toHaveText(/^\d+(\.\d+)? (mph|km\/h|m\/s)$/);
  const initial = await page.evaluate(() => window.scoringDebug());
  expect(initial.positions).toBe(true);
  expect(initial.window).not.toBeNull();

  const topInput = page.locator('#scoring-top');
  const nextTop = Number(await topInput.inputValue()) - 100;
  await topInput.fill(String(nextTop));
  await topInput.press('Tab');
  await expect.poll(() => page.evaluate((oldTop) => window.scoringDebug().top !== oldTop, initial.top)).toBe(true);

  await page.locator('#scoring-show-timeline').check();
  expect(await page.evaluate(() => window.scoringDebug().showWindow)).toBe(true);
  expect(pageErrors).toEqual([]);
});
