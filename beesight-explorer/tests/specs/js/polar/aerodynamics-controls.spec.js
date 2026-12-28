import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../../../support/flight-view.js';

test('Aerodynamics controls change stage, steady filter and calibration', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'polar');
  await page.waitForFunction(() => !!window.echarts.getInstanceByDom(document.getElementById('polar-chart')));
  const initial = await page.evaluate(() => window.polarDebug());
  expect(initial.reason).toBeNull();

  await page.locator('#polar-stage-freefall').click();
  await page.waitForTimeout(350);
  await expect(page.locator('#polar-stage-freefall')).toHaveAttribute('aria-pressed', 'true');
  const freefall = await page.evaluate(() => window.polarDebug());
  expect(freefall.count).toBeGreaterThanOrEqual(0);

  await page.locator('#polar-steady').uncheck();
  await page.waitForTimeout(300);
  const unsteady = await page.evaluate(() => window.polarDebug());
  expect(unsteady.count).toBeGreaterThanOrEqual(freefall.count);
  await page.locator('#polar-steady').check();

  await page.locator('#polar-source-manual').click();
  await expect(page.locator('#polar-cd0')).toBeEnabled();
  const input = page.locator('#polar-cd0');
  const autoCd0 = Number(await input.inputValue());
  await input.fill(String(Number(Math.min(1.8, Math.max(0.05, autoCd0 * 1.15)).toPrecision(4))));
  await input.press('Tab');
  await expect.poll(() => page.evaluate(() => window.polarDebug().source)).toBe('manual');
  const manual = await page.evaluate(() => window.polarDebug());
  expect(manual.active.cd0).toBeCloseTo(Number(Math.min(1.8, Math.max(0.05, autoCd0 * 1.15)).toPrecision(4)), 2);
  expect(manual.active.cd0).not.toBeCloseTo(initial.calibration.cd0, 4);

  await page.locator('#polar-reset').click();
  await page.waitForTimeout(300);
  const reset = await page.evaluate(() => window.polarDebug());
  expect(reset.source).toBe('auto');
  expect(reset.active).toEqual(reset.calibration);

  await page.locator('#polar-seed').click();
  await page.waitForTimeout(300);
  const seeded = await page.evaluate(() => window.polarDebug());
  expect(seeded.source).toBe('manual');
  expect(seeded.active).toEqual(seeded.calibration);
  expect(pageErrors).toEqual([]);
});
