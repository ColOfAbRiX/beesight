import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../flight-view.js';

async function lockState(page) {
  return page.evaluate(() => {
    const chart = window.echarts.getInstanceByDom(document.getElementById('chart'));
    const zoom = (chart.getOption().dataZoom || [])[0] || {};
    const times = window
      .chartSeries()
      .find((entry) => entry.name === 'Altitude (m)')
      .data.filter(Array.isArray)
      .map((pair) => pair[0]);
    const band = window.windToolBand ? window.windToolBand() : null;
    const polar = window.polarDebug ? window.polarDebug().range : null;
    const map = window.mapValues ? window.mapValues().window : null;
    return {
      chart: [zoom.startValue, zoom.endValue],
      shared: window.timelineLock.currentRange(),
      band,
      bandTimes: band ? [times[band.from], times[band.to]] : null,
      polar,
      map,
    };
  });
}

test('Lock timelines shares a range and stops syncing when unlocked', async ({ page }) => {
  const pageErrors = await openFlightView(page);

  await openTab(page, 'wind');
  await page.locator('input[name="wind-mode"][value="layered"]').check();
  await page.waitForFunction(() => window.windToolBand && typeof window.windToolBand === 'function');
  if ((await page.locator('#wind-fetch').textContent()).includes('Use wind holograph')) {
    await page.locator('#wind-fetch').click();
    await page.waitForTimeout(300);
  }
  await openTab(page, 'polar');
  await page.waitForFunction(() => !!window.echarts.getInstanceByDom(document.getElementById('polar-chart')));
  await openTab(page, 'maps');
  await page.waitForFunction(() => window.mapValues && window.mapValues().loaded);
  await openTab(page, 'flight');

  await page.evaluate(() => {
    window.echarts
      .getInstanceByDom(document.getElementById('chart'))
      .dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, startValue: 200, endValue: 400 });
  });
  await page.waitForTimeout(800);
  const locked = await lockState(page);
  expect(locked.chart[0]).toBeCloseTo(200, 1);
  expect(locked.chart[1]).toBeCloseTo(400, 1);
  expect(locked.shared.from).toBeCloseTo(200, 1);
  expect(locked.shared.to).toBeCloseTo(400, 1);
  expect(locked.band).not.toBeNull();
  expect(locked.bandTimes[0]).toBeGreaterThanOrEqual(199.9);
  expect(locked.bandTimes[1]).toBeLessThanOrEqual(400.1);
  expect(locked.polar.from).toBeCloseTo(200, 1);
  expect(locked.polar.to).toBeCloseTo(400, 1);
  expect(locked.map.from).toBeGreaterThanOrEqual(0);
  expect(locked.map.to).toBeGreaterThan(locked.map.from);

  await openTab(page, 'settings');
  await page.locator('#lock-timelines').uncheck();
  await openTab(page, 'flight');
  const beforeUnlockedZoom = await lockState(page);
  await page.evaluate(() => {
    window.echarts
      .getInstanceByDom(document.getElementById('chart'))
      .dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, startValue: 500, endValue: 650 });
  });
  await page.waitForTimeout(800);
  const unlocked = await lockState(page);

  expect(unlocked.chart[0]).toBeCloseTo(500, 1);
  expect(unlocked.chart[1]).toBeCloseTo(650, 1);
  expect(unlocked.band).toEqual(beforeUnlockedZoom.band);
  expect(unlocked.polar).toEqual(beforeUnlockedZoom.polar);
  expect(unlocked.map).toEqual({ stages: beforeUnlockedZoom.map.stages, swoop: beforeUnlockedZoom.map.swoop, from: -1, to: -1 });
  expect(pageErrors).toEqual([]);
});

test('Timeline section buttons, Measure stats and Set Ground respond and reset', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'flight');

  await expect(page.locator('#timeline-sections button')).toHaveCount(6);
  const full = await page.evaluate(() => window.chartWindow());
  await page.locator('#timeline-section-canopy').click();
  await page.waitForTimeout(400);
  const canopy = await page.evaluate(() => window.chartWindow());
  await expect(page.locator('#timeline-section-canopy')).toHaveAttribute('aria-pressed', 'true');
  expect(canopy[0]).toBeGreaterThan(full[0]);
  expect(canopy[1]).toBeLessThanOrEqual(full[1] + 0.5);

  await page.locator('#pill-measure').click();
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.chartValues().mode)).toBe('m');
  const chartBox = await page.locator('#chart').boundingBox();
  const y = chartBox.y + chartBox.height * 0.5;
  await page.mouse.move(chartBox.x + chartBox.width * 0.4, y);
  await page.mouse.down();
  await page.mouse.move(chartBox.x + chartBox.width * 0.62, y, { steps: 15 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  await page.mouse.move(chartBox.x + chartBox.width * 0.5, y);
  await page.waitForTimeout(450);
  const tooltipText = await page.evaluate(() => {
    const root = document.getElementById('chart');
    return [...root.querySelectorAll('div')]
      .filter((node) => {
        const style = getComputedStyle(node);
        return node.textContent.trim().length > 0 && style.position === 'absolute' && style.display !== 'none' && Number(style.opacity) > 0.05;
      })
      .map((node) => node.textContent)
      .join('\n');
  });
  expect(tooltipText).toMatch(/Time \(local\)/);
  expect(tooltipText).toMatch(/Altitude/);

  await page.locator('#pill-zoom').click();
  await page.keyboard.press('r');
  await page.waitForTimeout(250);
  const startGround = await page.evaluate(() => window.chartValues());
  await page.locator('#pill-ground').click();
  await page.mouse.click(chartBox.x + chartBox.width * 0.5, chartBox.y + chartBox.height * 0.35);
  await page.waitForTimeout(300);
  const movedGround = await page.evaluate(() => window.chartValues());
  expect(Math.abs(movedGround.ground - startGround.ground)).toBeGreaterThan(1);
  const movedLine = await page.evaluate(() => {
    const series = window.echarts.getInstanceByDom(document.getElementById('chart')).getOption().series[0];
    return ((series.markLine || {}).data || [])
      .filter((item) => item.yAxis !== undefined)
      .map((item) => item.yAxis);
  });
  expect(movedLine.some((value) => Math.abs(value - movedGround.ground) < 1e-6)).toBe(true);

  await page.keyboard.press('r');
  await page.waitForTimeout(250);
  const resetGround = await page.evaluate(() => window.chartValues());
  expect(resetGround.ground).toBeCloseTo(startGround.defaults.ground, 6);
  expect(pageErrors).toEqual([]);
});
