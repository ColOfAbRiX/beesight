import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from '@playwright/test';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const explorerDir = path.resolve(testsDir, '..');
export const flightViewPath = process.env.BEESIGHT_FLIGHT_VIEW || path.join(explorerDir, '.generated', 'flight-view.html');
export const flightViewUrl = pathToFileURL(flightViewPath).href;

export const tabNames = ['stats', 'flight', 'maps', 'swoop', 'wind', 'polar', 'data', 'settings'];

/** Opens the generated flight view offline and records page-level script errors. */
export async function openFlightView(page) {
  if (!existsSync(flightViewPath)) {
    throw new Error(`Flight view not found: ${flightViewPath}. Run npm test in beesight-explorer or set BEESIGHT_FLIGHT_VIEW.`);
  }
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.context().route(/^https?:\/\//, (route) => route.abort());
  await page.goto(flightViewUrl, { waitUntil: 'load' });
  await page.waitForFunction(
    () => typeof window.chartValues === 'function' && window.echarts && !!window.echarts.getInstanceByDom(document.getElementById('chart')),
  );
  return pageErrors;
}

export async function openTab(page, tabName) {
  await page.locator(`.tab[data-tab="${tabName}"]`).click();
  await expect(page.locator(`#tab-${tabName}`)).toHaveClass(/\bactive\b/);
}

export async function chartInformation(page) {
  return page.evaluate(() => {
    const chart = window.echarts.getInstanceByDom(document.getElementById('chart'));
    const option = chart.getOption();
    return {
      seriesCount: (option.series || []).length,
      legendNames: ((option.legend && option.legend[0] && option.legend[0].data) || []).map((entry) =>
        typeof entry === 'string' ? entry : entry.name,
      ),
      markers: ((option.series && option.series[0] && option.series[0].data) || [])
        .filter((entry) => !Array.isArray(entry) && entry && entry.name)
        .map((entry) => entry.name),
      mode: window.chartValues().mode,
      values: window.chartValues(),
    };
  });
}
