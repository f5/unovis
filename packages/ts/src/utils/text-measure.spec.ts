import { describe, expect, it } from 'vitest'

import { getRenderedStringLengthsPx, getTextLineExtent } from '@/utils/text-measure'

// jsdom has no canvas, so these use the default font metrics
describe('getTextLineExtent (jsdom)', () => {
  it('puts the alphabetic baseline at the bottom of the ascent', () => {
    const { top, bottom } = getTextLineExtent('sans-serif', 12)

    expect([top, bottom]).toEqual([expect.closeTo(-11.04), expect.closeTo(2.88)])
  })

  it('centers the line on the `central` baseline', () => {
    const { top, bottom } = getTextLineExtent('sans-serif', 12, undefined, 'central')

    expect(top).toBeCloseTo(-bottom)
  })

  it('keeps the line height the same for every baseline', () => {
    const heights = [undefined, 'central', 'hanging'].map(baseline => {
      const { top, bottom } = getTextLineExtent('sans-serif', 12, undefined, baseline)
      return bottom - top
    })

    expect(heights).toEqual([expect.closeTo(13.92), expect.closeTo(13.92), expect.closeTo(13.92)])
  })
})

// jsdom has neither a canvas nor SVG text layout, so the widths are estimated from the font size
describe('getRenderedStringLengthsPx (jsdom)', () => {
  it('measures every string', () => {
    const [short, long] = getRenderedStringLengthsPx(['Q1', 'North America'], 'sans-serif', 12)

    expect(long).toBeGreaterThan(short)
  })

  it('returns the same width for repeated strings', () => {
    const [first, second] = getRenderedStringLengthsPx(['Revenue', 'Revenue'], 'sans-serif', 12)

    expect(second).toBe(first)
  })
})
