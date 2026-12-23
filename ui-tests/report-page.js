import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from '@playwright/test';

const suiteDir = path.dirname(fileURLToPath(import.meta.url));
export const reportPath = process.env.BEESIGHT_REPORT || path.join(suiteDir, '.generated', 'report.html');
export const reportUrl = pathToFileURL(reportPath).href;

export const tabNames = ['stats', 'flight', 'maps', 'swoop', 'wind', 'polar', 'data', 'settings'];

/** Opens the generated report offline and records page-level errors thrown by its scripts. */
export async function openReport(page) {
  if (!existsSync(reportPath)) {
    throw new Error(`Report page not found: ${reportPath}. Run npm test in ui-tests or set BEESIGHT_REPORT.`);
  }
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.context().route(/^https?:\/\//, (route) => route.abort());
  await page.goto(reportUrl, { waitUntil: 'load' });
  await page.waitForFunction(
    () =>
      typeof window.chartValues === 'function' &&
      window.echarts &&
      !!window.echarts.getInstanceByDom(document.getElementById('chart')),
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
