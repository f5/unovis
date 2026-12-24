// Styles
import { UNOVIS_TEXT_DEFAULT_FONT_SIZE, getFontWidthToHeightRatio } from '@/styles'

// Types
import { UnovisFontInfo } from '@/types/text'

// Utils
import { addToCache } from '@/utils/cache'
import { toPx } from '@/utils/to-px'

const UNOVIS_TEXT_KEY_SEP = '\x1f'
const textLengthCache = new Map<string, number>()
const fontInfoCache = new WeakMap<Element, UnovisFontInfo>()
const classChainFontCache = new Map<string, UnovisFontInfo>()
const measureCtx = globalThis?.document?.createElement('canvas').getContext('2d') ?? null

const getTextCacheKey = (str: string, font: string): string => `${font}${UNOVIS_TEXT_KEY_SEP}${str}`

// Call after a web font loads or styles change — cached widths become stale
export function clearTextMeasurementCache (): void {
  textLengthCache.clear()
  classChainFontCache.clear()
}

// Web fonts often finish loading after the first measurement, which changes
// glyph widths. Clear the cache whenever fonts finish loading so stale
// fallback-font widths don't persist.
globalThis?.document?.fonts?.addEventListener?.('loadingdone', clearTextMeasurementCache)

export function estimateStringPixelLength (str: string, fontSize: number, fontWidthToHeightRatio = getFontWidthToHeightRatio()): number {
  return str.length * fontSize * fontWidthToHeightRatio || 0
}

export function measureTextWidth (str: string, font: string): number {
  if (measureCtx) {
    if (measureCtx.font !== font) measureCtx.font = font
    return measureCtx.measureText(str).width
  }

  // No canvas (e.g. SSR): estimate from the font size parsed out of `font`.
  // The unit is required so we don't accidentally match the numeric font-weight.
  const fontSizeToken = /(\d*\.?\d+)(px|pt|pc|rem|em|ex|ch|cm|mm|in|vmin|vmax|vw|vh|%)/.exec(font)?.[0]
  const fontSize = toPx(fontSizeToken) ?? UNOVIS_TEXT_DEFAULT_FONT_SIZE
  return estimateStringPixelLength(str, fontSize, getFontWidthToHeightRatio())
}

// class + inline style up to the nearest <svg>. Attribute reads don't force
// layout, unlike `getComputedStyle`, so this walk is cheap.
function getClassChainKey (element: Element): string {
  let key = ''
  let el: Element | null = element
  while (el) {
    key += `${UNOVIS_TEXT_KEY_SEP}${el.getAttribute('class') || ''};${el.getAttribute('style') || ''}`

    if (el.localName === 'svg') break
    el = el.parentElement
  }
  return key
}

function getFontInfo (el: Element): UnovisFontInfo {
  let info = fontInfoCache.get(el)
  if (info) return info

  // Keyed by the element's class + inline-style chain up to the nearest <svg>.
  // `getComputedStyle` forces a style recalc, so we resolve the font once per
  // distinct chain and share it.
  const chainKey = getClassChainKey(el)
  info = classChainFontCache.get(chainKey)
  if (info) {
    fontInfoCache.set(el, info)
    return info
  }

  const style = window.getComputedStyle(el)
  const fontSize = style.fontSize || `${UNOVIS_TEXT_DEFAULT_FONT_SIZE}px`
  const fontFamily = style.fontFamily || 'sans-serif'
  info = {
    font: `${style.fontStyle || 'normal'} ${style.fontWeight || 'normal'} ${fontSize} ${fontFamily}`,
    fontFamily,
    fontSizePx: toPx(fontSize),
  }

  addToCache(classChainFontCache, chainKey, info)
  fontInfoCache.set(el, info)
  return info
}

export function getCachedFontSizePx (el: Element): number {
  return getFontInfo(el).fontSizePx
}

export function getCachedFontFamily (el: Element): string {
  return getFontInfo(el).fontFamily
}

const normalizeFontFamily = (family: string): string => family.trim().replace(/^["']|["']$/g, '').toLowerCase()
const fontWeightToNumber = (weight: string): number => weight === 'bold' ? 700 : weight === 'normal' ? 400 : +weight
const getFontStyleKeyword = (style: string): string => style.split(/\s+/)[0]

/** How well a face matches the desired weight following the CSS font matching algorithm, lower is better:
 * https://www.w3.org/TR/css-fonts-4/#font-style-matching */
function getFontWeightMatchRank (face: FontFace, weight: number): [number, number] {
  const [minWeight, maxWeight = minWeight] = face.weight.split(/\s+/).map(fontWeightToNumber)
  const faceWeight = Math.min(Math.max(weight, minWeight), maxWeight)
  if (faceWeight === weight) return [0, 0]

  const isHeavier = faceWeight > weight
  const distance = Math.abs(faceWeight - weight)
  if (weight >= 400 && weight <= 500) {
    if (isHeavier && faceWeight <= 500) return [1, distance]
    return isHeavier ? [3, distance] : [2, distance]
  }
  return (weight < 400 ? !isHeavier : isHeavier) ? [1, distance] : [2, distance]
}

const compareRanks = (a: [number, number], b: [number, number]): number => a[0] - b[0] || a[1] - b[1]

/** Whether the text inside the element may be rendered with any of the font faces: a face is used when the browser
 * would pick it out of all the faces of its family for the text's weight. When there's no face with the text's
 * style, the browser falls back to another style, so we assume the face may be used */
export function isFontFaceUsedBy (element: Element, fontFaces: readonly FontFace[]): boolean {
  const documentFaces: FontFace[] = []
  globalThis.document?.fonts?.forEach(face => documentFaces.push(face))

  const textFonts = new Set<string>()
  element.querySelectorAll('text').forEach(text => {
    const { fontFamily, fontStyle, fontWeight } = getComputedStyle(text)
    textFonts.add(`${fontStyle}|${fontWeight}|${fontFamily}`)
  })

  for (const textFont of textFonts) {
    const [style, weightString, familyList] = textFont.split('|')
    const families = familyList.split(',').map(normalizeFontFamily)
    const weight = fontWeightToNumber(weightString)

    for (const face of fontFaces) {
      const family = normalizeFontFamily(face.family)
      if (!families.includes(family)) continue

      const sameStyleFaces = documentFaces.filter(f => normalizeFontFamily(f.family) === family && getFontStyleKeyword(f.style) === getFontStyleKeyword(style))
      if (getFontStyleKeyword(face.style) !== getFontStyleKeyword(style)) {
        if (!sameStyleFaces.length) return true
        continue
      }

      // Ties count as used: e.g. fonts split into `unicode-range` subsets have several faces with the same weight
      const rank = getFontWeightMatchRank(face, weight)
      if (sameStyleFaces.every(f => compareRanks(rank, getFontWeightMatchRank(f, weight)) <= 0)) return true
    }
  }

  return false
}

export function getCachedComputedTextLength (el: SVGTextElement | SVGTSpanElement): number {
  const text = el.textContent || ''
  const { font } = getFontInfo(el)
  const key = getTextCacheKey(text, font)

  const cached = textLengthCache.get(key)
  if (cached !== undefined) return cached

  const length = measureCtx
    ? measureTextWidth(text, font)
    : el.getComputedTextLength()

  addToCache(textLengthCache, key, length)
  return length
}

export function getPreciseStringLengthPx (str: string, fontFamily: string, fontSize: string | number, fontWeight?: string | number): number {
  const fontSizeStr = typeof fontSize === 'number' ? `${fontSize}px` : fontSize
  const font = `${fontWeight ?? ''} ${fontSizeStr} ${fontFamily}`.trimStart()
  const key = getTextCacheKey(str, font)

  const cached = textLengthCache.get(key)
  if (cached !== undefined) return cached

  let length: number

  // If the canvas is not available, but the document is, we use the DOM to measure the text.
  if (!measureCtx && globalThis.document) {
    const svgNS = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(svgNS, 'svg')
    const text = document.createElementNS(svgNS, 'text')
    text.textContent = str
    text.setAttribute('font-size', fontSizeStr)
    text.setAttribute('font-family', fontFamily)
    if (fontWeight !== undefined) text.setAttribute('font-weight', `${fontWeight}`)
    svg.appendChild(text)
    document.body.appendChild(svg)
    length = text.getComputedTextLength()
    document.body.removeChild(svg)
  } else { // Otherwise, we use the canvas with the fallback estimate.
    length = measureTextWidth(str, font)
  }

  addToCache(textLengthCache, key, length)
  return length
}
