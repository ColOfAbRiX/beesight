import { expect, test } from '@playwright/test';
import { openReport, openTab } from '../report-page.js';

test('Maps draws the offline track, pins and stage buttons', async ({ page }) => {
  const pageErrors = await openReport(page);
  await openTab(page, 'maps');
  await page.waitForFunction(() => window.mapValues && window.mapValues().loaded);

  const map = await page.evaluate(() => window.mapValues());
  expect(map.pins).toBe(8);
  expect(map.lines.length).toBeGreaterThanOrEqual(2);
  expect(map.window.stages).toBe(true);
  await expect(page.locator('#tab-maps canvas').first()).toBeVisible();
  await expect(page.locator('#map-sections button')).toHaveCount(6);
  await expect(page.locator('#map-fit-canopy')).toBeEnabled();

  const mapBefore = await page.evaluate(() => window.mapValues());
  await page.locator('#map-fit-canopy').click();
  await expect
    .poll(async () => (await page.evaluate(() => window.mapValues())).zoom)
    .not.toBe(mapBefore.zoom);
  expect(pageErrors).toEqual([]);
});
