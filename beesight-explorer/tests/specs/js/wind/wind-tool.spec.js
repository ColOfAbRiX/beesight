import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../../../support/flight-view.js';

async function enterLocalWindTool(page) {
  await openTab(page, 'wind');
  await page.locator('input[name="wind-mode"][value="layered"]').check();
  if ((await page.locator('#wind-fetch').textContent()).includes('Use wind holograph')) {
    await page.locator('#wind-fetch').click();
    await page.waitForTimeout(250);
  }
}

test('Wind tool fits a selected section and keeps the selection across modes', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await enterLocalWindTool(page);

  await expect(page.locator('#wind-fit-stats')).toHaveText('No range selected.');
  await page.locator('#wind-select-canopy').click();
  await page.waitForTimeout(500);
  const selected = await page.evaluate(() => {
    const band = window.windToolBand();
    const wheel = window.echarts.getInstanceByDom(document.getElementById('wind-wheel')).getOption().series;
    const cloud = wheel.find((series) => series.type === 'scatter');
    return {
      band,
      rows: window.windValues().layers.length,
      active: window.windValues().active,
      stats: document.getElementById('wind-fit-stats').textContent,
      cloudPoints: cloud ? cloud.data.length : 0,
    };
  });
  expect(selected.band).not.toBeNull();
  expect(selected.band.to).toBeGreaterThan(selected.band.from);
  expect(selected.cloudPoints).toBe(selected.band.to - selected.band.from + 1);
  expect(selected.rows).toBeGreaterThan(10);
  expect(selected.active).toBe(false);
  expect(selected.stats).toMatch(/samples/);

  await page.locator('input[name="wind-mode"][value="single"]').check();
  await page.waitForTimeout(300);
  const uniform = await page.evaluate(() => ({ band: window.windToolBand(), mode: window.windValues().mode, active: window.windValues().active }));
  expect(uniform.mode).toBe('single');
  expect(uniform.band).toEqual(selected.band);
  expect(uniform.active).toBe(false);

  await page.locator('input[name="wind-mode"][value="layered"]').check();
  await page.waitForTimeout(300);
  const layered = await page.evaluate(() => ({
    band: window.windToolBand(),
    mode: window.windValues().mode,
    rows: window.windValues().layers.length,
  }));
  expect(layered.mode).toBe('layered');
  expect(layered.band).toEqual(selected.band);
  expect(layered.rows).toBeGreaterThan(10);
  expect(pageErrors).toEqual([]);
});

test('Fetch online wind reports missing wind data when offline and no profile is stored', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await enterLocalWindTool(page);

  await page.evaluate(() => {
    airData.wind = null;
    window.windSite = { latitude: 46.1, longitude: 7.2, time: '2026-08-12T12:00:00Z' };
  });
  await page.locator('#wind-fetch').click();
  await page.waitForTimeout(700);
  const notice = await page.evaluate(() => {
    const node = document.getElementById('wind-notice');
    return node.hidden ? '' : node.textContent;
  });
  expect(notice).toMatch(/No wind data/i);
  expect(pageErrors).toEqual([]);
});
