import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../flight-view.js';

async function applyUniformWind(page, speed, from) {
  await openTab(page, 'wind');
  await page.locator('input[name="wind-mode"][value="single"]').check();
  await page.locator('#wind-single-speed').fill(String(speed));
  await page.locator('#wind-single-from').fill(String(from));
  await page.locator('#wind-single-from').press('Tab');
  await page.locator('#wind-toggle').click();
  await expect.poll(() => page.evaluate(() => window.windValues().active)).toBe(true);
}

test('Data table and Timeline show the same wind-corrected sample values', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'settings');
  await page.locator('#unit-speed').selectOption('m/s');

  await openTab(page, 'data');
  await page.waitForFunction(() => document.querySelectorAll('#data-table-wrap tbody tr').length > 0);
  await page.locator('#data-columns label').filter({ hasText: 'Horizontal speed' }).locator('input').check();
  await expect(page.locator('#data-table-wrap thead th')).toHaveCount(5);

  await applyUniformWind(page, 10, 270);

  await openTab(page, 'data');
  await page.waitForFunction(() => document.querySelectorAll('#data-table-wrap tbody tr').length > 0);
  const comparison = await page.evaluate(() => {
    const chartSeries = window.chartSeries();
    const valueAt = (name, row) => {
      const series = chartSeries.find((entry) => entry.name === name);
      const pairs = series ? series.data.filter(Array.isArray) : [];
      return pairs[row] ? pairs[row][1] : null;
    };
    const headers = [...document.querySelectorAll('#data-table-wrap thead th')].map((cell) => cell.textContent);
    const rowIndex = 200;
    const cells = [...document.querySelectorAll('#data-table-wrap tbody tr')[rowIndex].children].map((cell) => cell.textContent);
    const columnValue = (label) => {
      const column = headers.findIndex((header) => header.startsWith(label));
      return column >= 0 ? Number(cells[column]) : null;
    };
    return {
      horizontal: { table: columnValue('Horizontal speed'), chart: valueAt('Horizontal speed (m/s)', rowIndex) },
      vertical: { table: columnValue('Vertical speed'), chart: valueAt('Vertical speed (m/s)', rowIndex) },
      headers,
    };
  });

  expect(comparison.horizontal.chart).not.toBeNull();
  expect(comparison.horizontal.table).toBeCloseTo(Number(comparison.horizontal.chart.toFixed(2)), 10);
  expect(comparison.vertical.table).toBeCloseTo(Number(comparison.vertical.chart.toFixed(2)), 10);
  expect(pageErrors).toEqual([]);
});

test('Swoop Dive Speed uses the corrected wind slice for the swoop window', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'settings');
  await page.locator('#unit-speed').selectOption('m/s');

  const windowMatch = await page.evaluate(async () => {
    const compressed = window.swoopGz;
    const bytes = Uint8Array.from(atob(compressed), (character) => character.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const payload = JSON.parse(await new Response(stream).text());
    const series = window.chartSeries();
    const altitude = series
      .find((entry) => entry.name === 'Altitude (m)')
      .data.filter(Array.isArray)
      .map((pair) => pair[1]);
    const horizontal = series
      .find((entry) => entry.name === 'Horizontal speed (m/s)')
      .data.filter(Array.isArray)
      .map((pair) => pair[1]);
    const ground = window.chartValues().ground;
    let start = -1;
    for (let candidate = 0; candidate + payload.alt.length <= altitude.length; candidate += 1) {
      let match = true;
      for (let index = 0; index < payload.alt.length; index += 1) {
        if (Math.abs(altitude[candidate + index] - ground - payload.alt[index]) > 0.02) {
          match = false;
          break;
        }
      }
      if (match) {
        start = candidate;
        break;
      }
    }
    return {
      start,
      length: payload.alt.length,
      groundMatches:
        start >= 0 &&
        payload.horiz.every((value, index) => Math.abs(value - horizontal[start + index]) < 0.002),
      payloadLength: payload.horiz.length,
    };
  });
  expect(windowMatch.start).toBeGreaterThanOrEqual(0);
  expect(windowMatch.groundMatches).toBe(true);

  await applyUniformWind(page, 10, 270);
  const correctedSlice = await page.evaluate(({ start, length }) => {
    const horizontal = window
      .chartSeries()
      .find((entry) => entry.name === 'Horizontal speed (m/s)')
      .data.filter(Array.isArray)
      .map((pair) => pair[1]);
    return horizontal.slice(start, start + length);
  }, windowMatch);

  await openTab(page, 'swoop');
  await page.waitForFunction(() => document.getElementById('swoop-dive') && window.echarts.getInstanceByDom(document.getElementById('swoop-dive')));
  await page.waitForTimeout(400);
  const swoopHorizontal = await page.evaluate(() => {
    const option = window.echarts.getInstanceByDom(document.getElementById('swoop-dive')).getOption();
    const series = option.series.find((entry) => entry.name.startsWith('Horizontal'));
    return series ? series.data.map((point) => point[1]) : [];
  });

  expect(swoopHorizontal.length).toBe(correctedSlice.length);
  let maximumError = 0;
  for (let index = 0; index < correctedSlice.length; index += 1) {
    maximumError = Math.max(maximumError, Math.abs(swoopHorizontal[index] - correctedSlice[index]));
  }
  expect(maximumError, `Swoop horizontal speed differs from the corrected Timeline slice by ${maximumError}`).toBeLessThan(1e-4);
  expect(pageErrors).toEqual([]);
});
