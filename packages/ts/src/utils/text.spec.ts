import { describe, expect, it } from 'vitest'

import { renderTextToSvgTextElement } from '@/utils/text'

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

function createTextElement (): SVGTextElement {
  return document.createElementNS(SVG_NAMESPACE, 'text') as SVGTextElement
}

describe('renderTextToSvgTextElement', () => {
  it('keeps the space at a wrap point so textContent matches the text', () => {
    const textElement = createTextElement()
    // Each character is 10px wide, so 'Sep 20 04:53 ' (130px) fits on the first line and 'PM' wraps
    renderTextToSvgTextElement(textElement, { text: 'Sep 20 04:53 PM', fontSize: 10, fontWidthToHeightRatio: 1 }, { width: 140, fastMode: true })

    expect(textElement.querySelectorAll('tspan > tspan')).toHaveLength(2)
    expect(textElement.textContent).toBe('Sep 20 04:53 PM')
  })

  it('does not add spaces to a single line', () => {
    const textElement = createTextElement()
    renderTextToSvgTextElement(textElement, { text: 'Sep 20 04:53 PM', fontSize: 10, fontWidthToHeightRatio: 1 }, { fastMode: true })

    expect(textElement.textContent).toBe('Sep 20 04:53 PM')
  })
})
