import { expect, test } from '@playwright/test';
import { openReport, openTab } from '../report-page.js';

test('Swoop renders the eight plots and expands one plot to close it with Escape', async ({ page }) => {
  const pageErrors = await openReport(page);
  await openTab(page, 'swoop');
  await page.waitForFunction(() => window.swoopValues && window.swoopValues().charts.length === 8);

  expect(await page.locator('#tab-swoop canvas').count()).toBe(8);
  const plots = await page.evaluate(() => window.swoopValues().charts);
  expect(plots).toEqual(
    expect.arrayContaining(['swoop-overhead', 'swoop-dive', 'swoop-swoop', 'swoop-heading']),
  );

  await page.locator('.swoop-expand').first().click();
  await expect(page.locator('.swoop-panel.expanded')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.swoop-panel.expanded')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});
