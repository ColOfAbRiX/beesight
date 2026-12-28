import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../../../support/flight-view.js';

test('Data lists every sample and toggles an extra column', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'data');
  await page.waitForFunction(() => document.querySelectorAll('#data-table-wrap tbody tr').length > 0);

  const expectedRows = await page.evaluate(() => window.chartTimes.length);
  await expect(page.locator('#data-table-wrap tbody tr')).toHaveCount(expectedRows);
  await expect(page.locator('#data-columns input[data-column]')).toHaveCount(15);
  await expect(page.locator('#data-table-wrap thead th')).toHaveCount(4);
  await expect(page.locator('#data-table-wrap thead th').nth(2)).toHaveText(/^Altitude \((ft|m)\)$/);
  await expect(page.locator('#data-table-wrap thead th').nth(3)).toHaveText(/^Vertical speed \((mph|km\/h|m\/s)\)$/);
  expect(await page.locator('#data-pills .data-pill').count()).toBeGreaterThanOrEqual(4);

  await page.locator('#data-columns label').filter({ hasText: 'Course (deg)' }).locator('input').check();
  await expect(page.locator('#data-table-wrap thead th')).toHaveCount(5);
  await expect(page.locator('#data-table-wrap thead th').nth(4)).toHaveText('Course (deg)');
  expect(pageErrors).toEqual([]);
});

test('Data follows a height unit change made in Settings', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'data');
  await page.waitForFunction(() => document.querySelectorAll('#data-table-wrap tbody tr').length > 0);

  const altitudeBefore = await page.locator('#data-table-wrap tbody tr').first().locator('td').nth(2).textContent();
  await expect(page.locator('#data-table-wrap thead th').nth(2)).toHaveText('Altitude (ft)');

  await openTab(page, 'settings');
  await page.locator('#unit-height').selectOption('m');
  await openTab(page, 'data');

  await expect(page.locator('#data-table-wrap thead th').nth(2)).toHaveText('Altitude (m)');
  const altitudeAfter = await page.locator('#data-table-wrap tbody tr').first().locator('td').nth(2).textContent();
  expect(altitudeAfter).not.toBe(altitudeBefore);
  expect(pageErrors).toEqual([]);
});
