import { expect, test } from '@playwright/test';
import { openFlightView, openTab, chartInformation, tabNames } from '../flight-view.js';

test('the flight view opens Timeline with its chart, legend and jump markers', async ({ page }) => {
  const pageErrors = await openFlightView(page);

  await expect(page).toHaveTitle(/^Beesight · .+\.csv$/);
  await expect(page.locator('#chart canvas').first()).toBeVisible();
  const chart = await chartInformation(page);

  expect(chart.seriesCount).toBe(15);
  expect(chart.legendNames).toContain('Altitude (m)');
  expect(chart.markers).toEqual(
    expect.arrayContaining(['Takeoff', 'Exit', 'Canopy', 'Turn initiation', 'Landing']),
  );
  expect(chart.markers.length).toBeGreaterThanOrEqual(8);
  expect(chart.mode).toBe('z');

  await page.locator('#pill-measure').click();
  expect((await chartInformation(page)).mode).toBe('m');
  await page.locator('#pill-zoom').click();
  expect((await chartInformation(page)).mode).toBe('z');
  expect(pageErrors).toEqual([]);
});

test('every tab is present and opens its panel', async ({ page }) => {
  const pageErrors = await openFlightView(page);

  for (const tabName of tabNames) {
    await openTab(page, tabName);
    await expect(page.locator(`#tab-${tabName}`)).toBeVisible();
    await expect(page.locator(`.tab[data-tab="${tabName}"]`)).toHaveAttribute('aria-selected', 'true');
  }
  expect(pageErrors).toEqual([]);
});
