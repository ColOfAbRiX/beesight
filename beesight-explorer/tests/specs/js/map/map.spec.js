import { expect, test } from '@playwright/test';
import { openFlightView, openTab, expectedMarkerLabels } from '../../../support/flight-view.js';

/** Reads the map zoom until two consecutive reads agree, so fit animations are never raced. */
async function settledZoom(page) {
  let previous = null;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    await page.waitForTimeout(250);
    const zoom = await page.evaluate(() => window.mapValues().zoom);
    if (previous !== null && zoom === previous) return zoom;
    previous = zoom;
  }
  return previous;
}

test('Maps draws the offline track, pins and stage buttons', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'maps');
  await page.waitForFunction(() => window.mapValues && window.mapValues().loaded);

  const map = await page.evaluate(() => window.mapValues());
  const expected = await expectedMarkerLabels(page);
  expect(map.pins).toBe(expected.all.length);
  expect(map.lines.length).toBeGreaterThanOrEqual(2);
  expect(map.window.stages).toBe(true);
  await expect(page.locator('#tab-maps canvas').first()).toBeVisible();
  await expect(page.locator('#map-sections button')).toHaveCount(6);
  await expect(page.locator('#map-fit-canopy')).toBeEnabled();

  const mapBefore = await page.evaluate(() => {
    const values = window.mapValues();
    const center = window.trackMap.getCenter();
    return { zoom: values.zoom, lat: center.lat, lng: center.lng, window: values.window };
  });
  const beforeFit = JSON.stringify([mapBefore.zoom, mapBefore.lat, mapBefore.lng, mapBefore.window.from, mapBefore.window.to]);
  await page.locator('#map-fit-canopy').click();
  await expect
    .poll(async () => {
      const current = await page.evaluate(() => {
        const values = window.mapValues();
        const center = window.trackMap.getCenter();
        return [values.zoom, center.lat, center.lng, values.window.from, values.window.to];
      });
      return JSON.stringify(current);
    })
    .not.toBe(beforeFit);
  expect(pageErrors).toEqual([]);
});

test('Maps toggles stage colours and fits the flight sections', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'maps');
  await page.waitForFunction(() => window.mapValues && window.mapValues().loaded);
  await settledZoom(page);
  const initial = await page.evaluate(() => window.mapValues());
  const initialColours = initial.lines.map((line) => line.color);

  await page.locator('#map-stages').uncheck();
  await expect.poll(async () => (await page.evaluate(() => window.mapValues())).lines.length).toBe(1);
  const plain = await page.evaluate(() => window.mapValues());
  expect(plain.pins).toBe(initial.pins);
  await page.locator('#map-stages').check();
  await expect.poll(async () => (await page.evaluate(() => window.mapValues())).lines.map((line) => line.color)).toEqual(initialColours);

  await page.locator('#map-swoop').check();
  await expect.poll(async () => (await page.evaluate(() => window.mapValues())).lines.length).toBeGreaterThan(initial.lines.length);
  const withSwoop = await page.evaluate(() => window.mapValues());
  expect(withSwoop.pins).toBe(initial.pins);
  await page.locator('#map-swoop').uncheck();
  await expect.poll(async () => (await page.evaluate(() => window.mapValues())).lines.length).toBe(initial.lines.length);

  await page.locator('#map-fit-all').click();
  const allZoom = await settledZoom(page);
  expect(allZoom).not.toBe(initial.zoom);

  await page.locator('#map-fit-jump').click();
  expect(await settledZoom(page)).toBe(initial.zoom);

  await page.locator('#map-fit-canopy').click();
  const canopyZoom = await settledZoom(page);
  expect(canopyZoom).toBeGreaterThan(allZoom);

  await page.locator('#map-fit-freefall').click();
  const freefallZoom = await settledZoom(page);
  expect(freefallZoom).toBeGreaterThan(allZoom);
  expect(canopyZoom).toBeGreaterThan(allZoom);
  expect(pageErrors).toEqual([]);
});
