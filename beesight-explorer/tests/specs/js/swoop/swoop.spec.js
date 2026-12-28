import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../../../support/flight-view.js';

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

test('Swoop plots keep their geometry: aspect, axis names, margins and dot colours', async ({ page }) => {
  test.setTimeout(90000);
  const pageErrors = await openFlightView(page);
  await openTab(page, 'swoop');
  await page.waitForFunction(() => window.swoopValues && window.swoopValues().charts.length === 8);
  const ids = await page.evaluate(() => window.swoopValues().charts);

  // Every plot keeps its 4:3 canvas.
  const shapes = await page.evaluate(
    (plotIds) =>
      plotIds.map((id) => {
        const chart = window.echarts.getInstanceByDom(document.getElementById(id));
        return { id, ratio: Number((chart.getWidth() / chart.getHeight()).toFixed(3)) };
      }),
    ids,
  );
  shapes.forEach((shape) => {
    expect(Math.abs(shape.ratio - 4 / 3), `${shape.id} aspect ${shape.ratio}`).toBeLessThan(0.02);
  });

  // Every axis announces what it measures.
  const names = await page.evaluate(
    (plotIds) =>
      plotIds.map((id) => {
        const option = window.echarts.getInstanceByDom(document.getElementById(id)).getOption();
        return { id, x: ((option.xAxis || [])[0] || {}).name || '', y: ((option.yAxis || [])[0] || {}).name || '' };
      }),
    ids,
  );
  names.forEach((entry) => {
    expect(entry.x.length, `${entry.id} x-axis name`).toBeGreaterThan(0);
    expect(entry.y.length, `${entry.id} y-axis name`).toBeGreaterThan(0);
  });

  // Every axis leaves roughly a 10% margin around the data it draws.
  const geometry = await page.evaluate(
    (plotIds) =>
      plotIds.map((id) => {
        const chart = window.echarts.getInstanceByDom(document.getElementById(id));
        let dMin = Infinity;
        let dMax = -Infinity;
        let dYMin = Infinity;
        let dYMax = -Infinity;
        chart.getOption().series.forEach((series) => {
          (series.data || []).forEach((point) => {
            if (!Array.isArray(point)) return;
            if (point[0] < dMin) dMin = point[0];
            if (point[0] > dMax) dMax = point[0];
            if (point[1] < dYMin) dYMin = point[1];
            if (point[1] > dYMax) dYMax = point[1];
          });
        });
        const xe = chart.getModel().getComponent('xAxis', 0).axis.scale.getExtent();
        const ye = chart.getModel().getComponent('yAxis', 0).axis.scale.getExtent();
        return { id, xe, ye, dMin, dMax, dYMin, dYMax };
      }),
    ids,
  );
  const marginOf = (side, span) => side / (span || 1);
  const marginProblems = geometry.filter((entry) => {
    const xSpan = entry.dMax - entry.dMin || 1;
    const ySpan = entry.dYMax - entry.dYMin || 1;
    const floored = Math.abs(entry.xe[0]) < 1e-6;
    return (
      (marginOf(entry.dMin - entry.xe[0], xSpan) < 0.095 && !floored) ||
      marginOf(entry.xe[1] - entry.dMax, xSpan) < 0.095 ||
      marginOf(entry.dYMin - entry.ye[0], ySpan) < 0.095 ||
      marginOf(entry.ye[1] - entry.dYMax, ySpan) < 0.095
    );
  });
  expect(
    marginProblems.map((entry) => entry.id),
    'every axis leaves a 10% margin around the data',
  ).toEqual([]);

  // Swoop dots use the shared marker palette, never an ad-hoc colour.
  const palette = new Set([
    'rgb(44, 160, 44)',
    'rgb(214, 39, 40)',
    'rgb(148, 103, 189)',
    'rgb(140, 86, 75)',
    'rgb(255, 127, 14)',
    'rgb(227, 119, 194)',
    'rgb(23, 190, 207)',
    'rgb(188, 189, 34)',
  ]);
  const dotColours = await page.evaluate((plotIds) => {
    const found = new Set();
    plotIds.forEach((id) => {
      const chart = window.echarts.getInstanceByDom(document.getElementById(id));
      chart.getOption().series.forEach((series) => {
        const dots = (series.markPoint && series.markPoint.data) || [];
        dots.forEach((dot) => {
          if (dot.itemStyle && dot.itemStyle.color) found.add(dot.itemStyle.color);
        });
      });
    });
    return [...found];
  }, ids);
  dotColours.forEach((colour) => {
    expect(palette.has(colour), `unexpected swoop dot colour ${colour}`).toBe(true);
  });

  expect(pageErrors).toEqual([]);
});
