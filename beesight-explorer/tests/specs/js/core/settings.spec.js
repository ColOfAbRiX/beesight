import { expect, test } from '@playwright/test';
import { openFlightView, openTab, chartInformation, expectedMarkerLabels } from '../../../support/flight-view.js';

test('Settings controls units, point visibility and the timeline lock', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'settings');
  const expected = await expectedMarkerLabels(page);

  await expect(page.locator('#unit-height')).toHaveValue('ft');
  await expect(page.locator('#unit-speed')).toHaveValue('mph');
  await expect(page.locator('#lock-timelines')).toBeChecked();

  await page.locator('#points-toggle').uncheck();
  await page.locator('#swoop-points-toggle').uncheck();
  await expect.poll(async () => (await chartInformation(page)).markers.length).toBe(0);
  await page.locator('#points-toggle').check();
  await expect.poll(async () => (await chartInformation(page)).markers.length).toBe(expected.jump.length);
  await page.locator('#swoop-points-toggle').check();
  await expect.poll(async () => (await chartInformation(page)).markers.length).toBe(expected.all.length);

  await page.locator('#unit-height').selectOption('m');
  await page.locator('#unit-speed').selectOption('km/h');
  const units = await page.evaluate(() => window.chartValues());
  expect(units.heightUnit).toBe('m');
  expect(units.speedUnit).toBe('km/h');

  await page.locator('#lock-timelines').uncheck();
  expect(await page.evaluate(() => window.timelineLock.isLocked())).toBe(false);
  await page.locator('#lock-timelines').check();
  expect(await page.evaluate(() => window.timelineLock.isLocked())).toBe(true);
  expect(pageErrors).toEqual([]);
});
