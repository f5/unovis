import { afterEach, describe, expect, it } from 'vitest'

// Utils
import { isFontFaceUsedBy } from '@/utils/text-measure'

const createFace = (family: string, weight = '400', style = 'normal'): FontFace => ({ family, weight, style }) as FontFace

/** An SVG with one text element using the given font, and the faces the document declares */
function setup (font: string, documentFaces: FontFace[] = []): SVGSVGElement {
  Object.defineProperty(document, 'fonts', { value: { forEach: (cb: (f: FontFace) => void) => documentFaces.forEach(cb) }, configurable: true })
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const text = document.createElementNS('http://www.w3.org/2000/svg', 'text')
  text.setAttribute('style', font)
  svg.appendChild(text)
  document.body.appendChild(svg)
  return svg
}

describe('isFontFaceUsedBy (jsdom)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    delete (document as { fonts?: unknown }).fonts
  })

  it('reports a face matching the family, weight and style of the text', () => {
    const svg = setup('font-family: "Inter", sans-serif; font-weight: 400; font-style: normal')

    expect(isFontFaceUsedBy(svg, [createFace('"Inter"', '400')])).toBe(true)
  })

  it('reports a variable font face whose weight range covers the text', () => {
    const svg = setup('font-family: Inter; font-weight: 500')

    expect(isFontFaceUsedBy(svg, [createFace('Inter', '100 900')])).toBe(true)
  })

  it('ignores a face of another family', () => {
    const svg = setup('font-family: Inter; font-weight: 400')

    expect(isFontFaceUsedBy(svg, [createFace('Roboto', '400')])).toBe(false)
  })

  it('ignores a face of another weight when the text has its own exact face', () => {
    const svg = setup('font-family: Inter; font-weight: 400', [createFace('Inter', '400'), createFace('Inter', '600')])

    expect(isFontFaceUsedBy(svg, [createFace('Inter', '600')])).toBe(false)
  })

  it('reports the face the browser falls back to when there is no exact weight', () => {
    const svg = setup('font-family: Inter; font-weight: 500', [createFace('Inter', '400'), createFace('Inter', '700')])

    expect(isFontFaceUsedBy(svg, [createFace('Inter', '400')])).toBe(true)
  })

  it('ignores a face the browser doesn\'t fall back to when there is no exact weight', () => {
    const svg = setup('font-family: Inter; font-weight: 500', [createFace('Inter', '400'), createFace('Inter', '700')])

    expect(isFontFaceUsedBy(svg, [createFace('Inter', '700')])).toBe(false)
  })

  it('reports a heavier face for bold text without a heavier-or-equal alternative', () => {
    const svg = setup('font-family: Inter; font-weight: 700', [createFace('Inter', '400'), createFace('Inter', '900')])

    expect(isFontFaceUsedBy(svg, [createFace('Inter', '900')])).toBe(true)
  })

  it('reports faces of the same weight split into unicode-range subsets', () => {
    const svg = setup('font-family: Inter; font-weight: 400', [createFace('Inter', '400'), createFace('Inter', '400')])

    expect(isFontFaceUsedBy(svg, [createFace('Inter', '400')])).toBe(true)
  })

  it('reports a normal face for italic text without an italic face', () => {
    const svg = setup('font-family: Inter; font-weight: 400; font-style: italic', [createFace('Inter', '400')])

    expect(isFontFaceUsedBy(svg, [createFace('Inter', '400')])).toBe(true)
  })

  it('ignores faces when the element has no text', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')

    expect(isFontFaceUsedBy(svg, [createFace('Inter')])).toBe(false)
  })
})
