import { expect, test } from '@playwright/test';
import { openFlightView, openTab, tabNames } from '../../support/flight-view.js';

/**
 * Ported from the .chart-e2e layout reviews: the page must never scroll sideways, no visible
 * element may be cut off by an overflow-hidden ancestor, and cards keep breathing room around
 * their content at every responsive width (including the 200% zoom proxy at 640px).
 */
const WIDTHS = [375, 640, 768, 1280, 1920];

for (const width of WIDTHS) {
  test(`Layout stays inside the viewport at ${width}px`, async ({ page }) => {
    test.setTimeout(180000);
    const pageErrors = await openFlightView(page);
    await page.setViewportSize({ width, height: 1000 });

    for (const tab of tabNames) {
      await openTab(page, tab);
      await page.waitForTimeout(350);

      const measured = await page.evaluate(() => {
        const doc = document.documentElement;
        const overflow = doc.scrollWidth - doc.clientWidth;

        const clipped = [];
        const sample = document.querySelectorAll('h3, button, input, select, th, label, canvas, table');
        sample.forEach((element) => {
          const rect = element.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return;
          // Renderer surfaces (ECharts, Leaflet) are sized and clipped by design.
          if (element.tagName === 'CANVAS') return;

          let node = element.parentElement;
          let cut = false;
          let scrollable = false;
          while (node && node !== document.body) {
            const overflowX = getComputedStyle(node).overflowX;
            if (overflowX === 'hidden' || overflowX === 'clip') {
              const bounds = node.getBoundingClientRect();
              if (rect.right > bounds.right + 1 || rect.left < bounds.left - 1) cut = true;
              break;
            }
            if (overflowX === 'auto' || overflowX === 'scroll') {
              scrollable = true;
              break;
            }
            node = node.parentElement;
          }
          if (!cut && !scrollable && (rect.right > window.innerWidth + 1 || rect.left < -1)) cut = true;
          if (cut) {
            clipped.push(element.tagName + (element.id ? '#' + element.id : '') + '.' + (element.className || ''));
          }
        });

        const flushText = [];
        document.querySelectorAll('.card').forEach((card) => {
          const bounds = card.getBoundingClientRect();
          if (bounds.width === 0 || bounds.height === 0) return;

          const target = card.querySelector('h3') || card.querySelector('td, th');
          if (!target) return;
          const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
          const textNode = walker.nextNode();
          if (!textNode || !textNode.textContent.trim()) return;

          const range = document.createRange();
          range.selectNodeContents(textNode);
          const text = range.getBoundingClientRect();
          if (text.width === 0) return;
          if (text.left - bounds.left < 8) {
            flushText.push((card.id || card.className) + ' inset ' + Math.round(text.left - bounds.left));
          }
        });

        return { overflow, clipped, flushText };
      });

      expect(measured.overflow, `horizontal overflow on ${tab} at ${width}px`).toBeLessThanOrEqual(0);
      expect(measured.clipped, `clipped content on ${tab} at ${width}px`).toEqual([]);
      expect(measured.flushText, `text flush with the card edge on ${tab} at ${width}px`).toEqual([]);
    }

    expect(pageErrors).toEqual([]);
  });
}
