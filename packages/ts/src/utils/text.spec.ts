import { describe, expect, it } from 'vitest'

import { TrimMode } from '@/types/text'
import { breakSVGTextIntoLines, trimTextToWidth } from '@/utils/text'

/** Every character is 10px wide */
const measure = (str: string): number => str.length * 10

describe('trimTextToWidth', () => {
  it('returns the text unchanged when it fits', () => {
    expect(trimTextToWidth('Revenue', 70, TrimMode.End, measure)).toBe('Revenue')
  })

  it('trims the text so that it fits together with the ellipsis', () => {
    const trimmed = trimTextToWidth('North America', 60, TrimMode.End, measure)

    expect(trimmed).toBe('North…')
  })

  it('trims the middle of the text', () => {
    expect(trimTextToWidth('North America', 60, TrimMode.Middle, measure)).toBe('No…ca')
  })
})

describe('breakSVGTextIntoLines', () => {
  it('keeps the text on one line when it fits', () => {
    expect(breakSVGTextIntoLines('Total revenue', 200, ' ', measure)).toEqual(['Total revenue'])
  })

  it('breaks the text at the separators when a line would get too wide', () => {
    const lines = breakSVGTextIntoLines('Total revenue per region', 140, ' ', measure)

    expect(lines).toEqual(['Total revenue', 'per region'])
  })

  it('keeps a word that is wider than the line on its own line', () => {
    expect(breakSVGTextIntoLines('Payments processing', 50, ' ', measure)).toEqual(['Payments', 'processing'])
  })
})
