import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../flight-view.js';

test('Maps draws the offline track, pins and stage buttons', async ({ page }) => {
  const pageErrors = await openFlightView(page);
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

test('Maps toggles stage colours and fits the flight sections', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'maps');
  await page.waitForFunction(() => window.mapValues && window.mapValues().loaded);
  const initial = await page.evaluate(() => window.mapValues());
  const initialColours = initial.lines.map((line) => line.color);

  await page.locator('#map-stages').uncheck();
  await expect
    .poll(async () => (await page.evaluate(() => window.mapValues())).lines.length)
    .toBe(1);
  const plain = await page.evaluate(() => window.mapValues());
  expect(plain.pins).toBe(initial.pins);
  await page.locator('#map-stages').check();
  await expect
    .poll(async () => (await page.evaluate(() => window.mapValues())).lines.map((line) => line.color))
    .toEqual(initialColours);

  await page.locator('#map-swoop').check();
  await expect
    .poll(async () => (await page.evaluate(() => window.mapValues())).lines.length)
    .toBeGreaterThan(initial.lines.length);
  const withSwoop = await page.evaluate(() => window.mapValues());
  expect(withSwoop.pins).toBe(initial.pins);
  await page.locator('#map-swoop').uncheck();
  await expect
    .poll(async () => (await page.evaluate(() => window.mapValues())).lines.length)
    .toBe(initial.lines.length);

  await page.locator('#map-fit-all').click();
  const allZoom = await expect
    .poll(async () => (await page.evaluate(() => window.mapValues())).zoom)
    .not.toBe(initial.zoom)
    .then(() => page.evaluate(() => window.mapValues().zoom));
  await page.locator('#map-fit-jump').click();
  await expect.poll(async () => (await page.evaluate(() => window.mapValues())).zoom).toBe(initial.zoom);
  await page.locator('#map-fit-canopy').click();
  const canopyZoom = await expect
    .poll(async () => (await page.evaluate(() => window.mapValues())).zoom)
    .toBeGreaterThan(allZoom)
    .then(() => page.evaluate(() => window.mapValues().zoom));
  await page.locator('#map-fit-freefall').click();
  await expect
    .poll(async () => (await page.evaluate(() => window.mapValues())).zoom)
    .toBeGreaterThan(allZoom);
  expect(canopyZoom).toBeGreaterThan(allZoom);
  expect(pageErrors).toEqual([]);
});
