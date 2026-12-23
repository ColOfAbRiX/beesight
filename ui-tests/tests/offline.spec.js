import { expect, test } from '@playwright/test';
import { openReport, openTab } from '../report-page.js';

test('the report stays usable with every external request blocked', async ({ page }) => {
  const externalRequests = [];
  page.on('request', (request) => {
    if (/^https?:\/\//.test(request.url())) externalRequests.push(request.url());
  });
  const pageErrors = await openReport(page);

  await openTab(page, 'maps');
  await page.waitForFunction(() => window.mapValues && window.mapValues().loaded);
  const map = await page.evaluate(() => window.mapValues());
  expect(map.tiles).toBe(0);
  expect(map.pins).toBe(8);
  expect(map.lines.length).toBeGreaterThanOrEqual(2);

  await openTab(page, 'wind');
  expect(await page.evaluate(() => window.windValues().layers.length)).toBeGreaterThan(10);
  await openTab(page, 'data');
  await page.waitForFunction(() => document.querySelectorAll('#data-table-wrap tbody tr').length > 0);
  expect(externalRequests.length).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
});
