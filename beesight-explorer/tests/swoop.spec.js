import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../flight-view.js';

test('Swoop renders the eight plots and expands one plot to close it with Escape', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'swoop');
  await page.waitForFunction(() => window.swoopValues && window.swoopValues().charts.length === 8);

  expect(await page.locator('#tab-swoop canvas').count()).toBe(8);
  const plots = await page.evaluate(() => window.swoopValues().charts);
  expect(plots).toEqual(expect.arrayContaining(['swoop-overhead', 'swoop-dive', 'swoop-swoop', 'swoop-heading']));

  await page.locator('.swoop-expand').first().click();
  await expect(page.locator('.swoop-panel.expanded')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.swoop-panel.expanded')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('Swoop shares the hover cursor, zoom window and mode pills across plots', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'swoop');
  await page.waitForFunction(() => window.swoopValues && window.swoopValues().charts.length === 8);
  const ids = await page.evaluate(() => window.swoopValues().charts);

  await page.locator('#swoop-modes [data-mode="m"]').click();
  await expect(page.locator('#swoop-modes [data-mode="m"]')).toHaveClass(/active/);
  expect(await page.evaluate(() => window.chartValues().mode)).toBe('m');
  await page.locator('#swoop-modes [data-mode="z"]').click();
  await expect(page.locator('#swoop-modes [data-mode="z"]')).toHaveClass(/active/);

  const dive = await page.locator('#swoop-dive').boundingBox();
  await page.mouse.move(dive.x + dive.width * 0.45, dive.y + dive.height * 0.5);
  await page.waitForTimeout(500);
  const tips = await page.evaluate(
    (plots) =>
      plots.map((id) => {
        const root = document.getElementById(id);
        const text = [...root.querySelectorAll('div')]
          .filter((node) => {
            const style = getComputedStyle(node);
            return (
              node.textContent.trim().length > 0 &&
              style.position === 'absolute' &&
              style.display !== 'none' &&
              style.visibility !== 'hidden' &&
              Number(style.opacity) > 0.05
            );
          })
          .map((node) => node.textContent)
          .join(' ');
        return { id, text };
      }),
    ids,
  );
  expect(tips.filter((tip) => /\d/.test(tip.text)).length).toBe(ids.length);

  const readZoom = () =>
    page.evaluate(
      (plots) =>
        plots
          .filter((id) => id !== 'swoop-overhead' && id !== 'swoop-front' && id !== 'swoop-side')
          .map((id) => {
            const dz = (window.echarts.getInstanceByDom(document.getElementById(id)).getOption().dataZoom || [])[0] || {};
            return { id, start: dz.start, end: dz.end };
          }),
      ids,
    );
  await page.evaluate(() => {
    window.echarts.getInstanceByDom(document.getElementById('swoop-dive')).dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, start: 20, end: 60 });
  });
  await page.waitForTimeout(700);
  const zoomed = await readZoom();
  expect(zoomed.filter((plot) => plot.start > 5 || plot.end < 95).length).toBeGreaterThanOrEqual(4);

  await page.locator('#swoop-angle').dblclick({ position: { x: 120, y: 80 } });
  await page.waitForTimeout(500);
  const reset = await readZoom();
  expect(reset.every((plot) => plot.start === 0 && plot.end === 100)).toBe(true);
  expect(pageErrors).toEqual([]);
});
