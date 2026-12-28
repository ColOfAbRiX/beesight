import { expect, test } from '@playwright/test';
import { openFlightView, openTab, tabNames } from '../../../support/flight-view.js';

/**
 * Ported from the tooltips coverage probe: every visible control explains itself — either with a
 * title tooltip or with its own text (or the text of the label wrapping it). Table headers always
 * carry a title because their meaning lives in the tooltip, not in the header word alone.
 */
test('Every visible control carries a tooltip', async ({ page }) => {
  test.setTimeout(120000);
  const pageErrors = await openFlightView(page);

  for (const tab of tabNames) {
    await openTab(page, tab);
    await page.waitForTimeout(400);

    const missing = await page.evaluate(() => {
      const found = [];
      const controls = document.querySelectorAll('button, [role="tab"], input, select, th');
      controls.forEach((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;

        const title = (element.getAttribute('title') || '').trim();
        if (title) return;

        if (element.tagName === 'TH') {
          found.push('th:' + element.textContent.trim().slice(0, 30));
          return;
        }

        const text = (element.textContent || '').trim();
        const labelText = element.closest('label') ? element.closest('label').textContent.trim() : '';
        if (!text && !labelText) {
          found.push(element.tagName + (element.id ? '#' + element.id : '') + '.' + (element.className || ''));
        }
      });
      return found;
    });

    expect(missing, `controls without a tooltip on the ${tab} tab`).toEqual([]);
  }

  expect(pageErrors).toEqual([]);
});
