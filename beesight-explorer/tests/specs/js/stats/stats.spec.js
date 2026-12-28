import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../../../support/flight-view.js';

test('Stats shows vital figures and follows the Settings height unit', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'stats');

  await expect(page.locator('#stats-vital')).toBeVisible();
  await expect(page.locator('#stats-stages')).toBeVisible();
  await expect(page.locator('#stats-swoop')).toBeVisible();
  await expect(page.locator('#stats-vital')).toContainText('Exit altitude');
  await expect(page.locator('#stats-vital')).toContainText('Deployment height (AGL)');
  await expect(page.locator('#stats-vital')).toContainText('Time in freefall');
  await expect(page.locator('#stats-vital')).not.toContainText('[object Object]');

  const before = await page.locator('#stats-vital [data-m]').first().textContent();
  await openTab(page, 'settings');
  await page.locator('#unit-height').selectOption('m');
  await openTab(page, 'stats');
  const after = await page.locator('#stats-vital [data-m]').first().textContent();
  expect(after).not.toBe(before);
  await expect(page.locator('#stats-vital .unit-height-label').first()).toHaveText('m');
  expect(pageErrors).toEqual([]);
});

test('Data event pills select their highlighted row', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'data');
  await page.waitForFunction(() => document.querySelectorAll('#data-pills .data-pill').length > 0);
  const pill = page.locator('#data-pills .data-pill').first();
  const rowIndex = Number(await pill.getAttribute('data-row'));
  await pill.click();
  await page.waitForTimeout(120);
  const focused = await page.locator(`#data-table-wrap tr[data-row="${rowIndex}"]`).evaluate((row) => ({
    exists: !!row,
    focused: row.classList.contains('row-focus'),
  }));
  expect(focused).toEqual({ exists: true, focused: true });
  expect(pageErrors).toEqual([]);
});
