import { test, expect } from '@playwright/test'

// Matches the tickFormat output of the "Tick Text Wrap" example, e.g. `Sep 20 04:53 PM`
const TIME_TICK_LABEL = /^[A-Z][a-z]{2} \d{2} \d{2}:\d{2} [AP]M$/

test('keeps the space at wrap points in wrapped x-axis tick labels', async ({ page }) => {
  await page.goto('/examples/Axis/Tick%20Text%20Wrap?duration=0')
  const ticks = page.locator('.exampleViewer g.tick > text')
  await expect(ticks.first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)

  // Only the x-axis labels are date strings; y-axis labels are numbers
  const labels = await ticks.evaluateAll(elements => elements
    .filter(element => /[A-Za-z]/.test(element.textContent ?? ''))
    .map(element => ({
      text: element.textContent ?? '',
      lines: element.querySelectorAll(':scope > tspan > tspan').length,
    })))

  expect(labels.length).toBeGreaterThan(0)
  expect(labels.some(label => label.lines > 1), 'at least one label should wrap').toBe(true)
  for (const label of labels) {
    expect(label.text).toMatch(TIME_TICK_LABEL)
  }
})
