import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../../../support/flight-view.js';

test('Aerodynamics draws a fitted polar and switches between views', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'polar');
  await page.waitForFunction(() => {
    const instance = window.echarts.getInstanceByDom(document.getElementById('polar-chart'));
    return !!instance;
  });

  await expect(page.locator('#polar-chart canvas').first()).toBeVisible();
  const fit = await page.evaluate(() => {
    const result = window.polarDebug();
    return { reason: result.reason, ld: result.ld, count: result.count, source: result.source };
  });
  expect(fit.reason).toBeNull();
  expect(fit.source).toBe('auto');
  expect(fit.count).toBeGreaterThan(0);
  expect(fit.ld).toBeGreaterThan(0);

  await page.locator('#polar-view-speed').click();
  await expect(page.locator('#polar-view-speed')).toHaveClass(/active/);
  await expect(page.locator('#polar-chart canvas').first()).toBeVisible();
  await page.locator('#polar-view-drag').click();
  await expect(page.locator('#polar-view-drag')).toHaveClass(/active/);
  expect(pageErrors).toEqual([]);
});
