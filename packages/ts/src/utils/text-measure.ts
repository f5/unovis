// Styles
import { UNOVIS_TEXT_DEFAULT_FONT_SIZE, getFontWidthToHeightRatio } from '@/styles'

// Types
import { UnovisFontInfo } from '@/types/text'

// Utils
import { addToCache } from '@/utils/cache'
import { toPx } from '@/utils/to-px'
import { isFunction } from '@/utils/data'

// Constants
import {
  UNOVIS_CANVAS_TEXT_WIDTH_SAMPLES,
  UNOVIS_CANVAS_TEXT_WIDTH_TOLERANCE,
  UNOVIS_CANVAS_TEXT_WIDTH_TOLERANCE_PX,
  UNOVIS_FONT_ASCENT_RATIO_DEFAULT,
  UNOVIS_FONT_DESCENT_RATIO_DEFAULT,
  UNOVIS_FONT_HANGING_BASELINE_RATIO,
  UNOVIS_SVG_TEXT_PROBE_STYLE,
} from '@/utils/constants'

const UNOVIS_TEXT_KEY_SEP = '\x1f'
const textLengthCache = new Map<string, number>()
const fontInfoCache = new WeakMap<Element, UnovisFontInfo>()
const classChainFontCache = new Map<string, UnovisFontInfo>()
const fontBoundingBoxCache = new Map<string, { ascent: number; descent: number }>()
const renderedTextLengthCache = new Map<string, number>()
const svgFontMetricsCache = new Map<string, SvgFontMetrics | null>()

type SvgFontMetrics = {
  /** Whether canvas measures the font's text as wide as SVG renders it */
  isCanvasWidthReliable: boolean;
  ascent: number;
  descent: number;
}
const measureCtx = globalThis?.document?.createElement('canvas').getContext('2d') ?? null
// Measures the text the way SVG text renders it: browsers apply kerning to SVG text, but not always on canvas by default.
// A separate context, so that the wrapping and trimming decisions keep their measurements
const renderedMeasureCtx = globalThis?.document?.createElement('canvas').getContext('2d') ?? null
if (renderedMeasureCtx && 'fontKerning' in renderedMeasureCtx) renderedMeasureCtx.fontKerning = 'normal'

const getTextCacheKey = (str: string, font: string): string => `${font}${UNOVIS_TEXT_KEY_SEP}${str}`

// Call after a web font loads or styles change — cached widths become stale
export function clearTextMeasurementCache (): void {
  textLengthCache.clear()
  classChainFontCache.clear()
  fontBoundingBoxCache.clear()
  renderedTextLengthCache.clear()
  svgFontMetricsCache.clear()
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

function measureRenderedTextWidth (str: string, font: string): number {
  if (renderedMeasureCtx.font !== font) renderedMeasureCtx.font = font
  return renderedMeasureCtx.measureText(str).width
}

const getFontString = (fontFamily: string, fontSize: number, fontWeight?: number): string => `${fontWeight ?? ''} ${fontSize}px ${fontFamily}`.trimStart()

/** Renders the strings as SVG text at `y = 0` and measures them all after a single forced layout.
 * Returns `undefined` where SVG text has no layout (e.g. jsdom) */
function measureSvgTexts<T> (strings: string[], fontFamily: string, fontSize: number | string, fontWeight: number | string | undefined, measure: (text: SVGTextElement) => T): T[] | undefined {
  const document = globalThis.document
  if (!document?.body) return undefined

  const svgNS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(svgNS, 'svg')
  // Out of the page flow, so that adding it doesn't resize anything (e.g. by showing a scrollbar)
  svg.setAttribute('style', UNOVIS_SVG_TEXT_PROBE_STYLE)
  const texts = strings.map(str => {
    const text = document.createElementNS(svgNS, 'text')
    text.textContent = str
    text.setAttribute('font-size', `${fontSize}`)
    text.setAttribute('font-family', fontFamily)
    if (fontWeight !== undefined) text.setAttribute('font-weight', `${fontWeight}`)
    svg.appendChild(text)
    return text
  })
  if (!texts.every(text => isFunction(text.getComputedTextLength) && isFunction(text.getBBox))) return undefined

  document.body.appendChild(svg)
  const results = texts.map(measure)
  document.body.removeChild(svg)
  return results
}

/** How SVG text renders the font compared to canvas, measured once per font with a forced layout. Browsers don't always
 * agree with their own canvas: Safari renders the system font narrower in SVG by an amount that differs from string to
 * string, and uses unrounded font metrics for SVG text */
function getSvgFontMetrics (fontFamily: string, fontSize: number, fontWeight?: number): SvgFontMetrics | undefined {
  const font = getFontString(fontFamily, fontSize, fontWeight)
  const cached = svgFontMetricsCache.get(font)
  if (cached !== undefined) return cached ?? undefined

  const samples = measureSvgTexts(UNOVIS_CANVAS_TEXT_WIDTH_SAMPLES, fontFamily, fontSize, fontWeight, text => ({ box: text.getBBox(), width: text.getComputedTextLength() }))
  const { box } = samples?.[0] ?? {}
  const metrics = box?.height ? {
    isCanvasWidthReliable: !!renderedMeasureCtx && samples.every(({ width }, i) => {
      const diff = Math.abs(width - measureRenderedTextWidth(UNOVIS_CANVAS_TEXT_WIDTH_SAMPLES[i], font))
      return diff <= Math.max(UNOVIS_CANVAS_TEXT_WIDTH_TOLERANCE_PX, width * UNOVIS_CANVAS_TEXT_WIDTH_TOLERANCE)
    }),
    ascent: -box.y,
    descent: box.y + box.height,
  } : undefined
  addToCache(svgFontMetricsCache, font, metrics ?? null)
  return metrics
}

/** Font ascent and descent above and below the alphabetic baseline: the height browsers give a line of SVG text in `getBBox` */
export function getFontBoundingBox (fontFamily: string, fontSize: number, fontWeight?: number): { ascent: number; descent: number } {
  const svgMetrics = getSvgFontMetrics(fontFamily, fontSize, fontWeight)
  if (svgMetrics) return svgMetrics

  const font = getFontString(fontFamily, fontSize, fontWeight)
  const cached = fontBoundingBoxCache.get(font)
  if (cached) return cached

  let metrics: TextMetrics | undefined
  if (measureCtx) {
    if (measureCtx.font !== font) measureCtx.font = font
    if (measureCtx.textBaseline !== 'alphabetic') measureCtx.textBaseline = 'alphabetic'
    metrics = measureCtx.measureText('')
  }

  const box = Number.isFinite(metrics?.fontBoundingBoxAscent)
    ? { ascent: metrics.fontBoundingBoxAscent, descent: metrics.fontBoundingBoxDescent }
    : { ascent: fontSize * UNOVIS_FONT_ASCENT_RATIO_DEFAULT, descent: fontSize * UNOVIS_FONT_DESCENT_RATIO_DEFAULT }

  addToCache(fontBoundingBoxCache, font, box)
  return box
}

/** Vertical extent of a line of SVG text relative to its `y` position, for the given `dominant-baseline` */
export function getTextLineExtent (fontFamily: string, fontSize: number, fontWeight?: number, dominantBaseline?: string): { top: number; bottom: number } {
  const { ascent, descent } = getFontBoundingBox(fontFamily, fontSize, fontWeight)
  switch (dominantBaseline) {
    // The center of the em box, which browsers place halfway between the ascent and the descent
    case 'central': return { top: -(ascent + descent) / 2, bottom: (ascent + descent) / 2 }
    case 'hanging': return { top: -ascent * (1 - UNOVIS_FONT_HANGING_BASELINE_RATIO), bottom: ascent * UNOVIS_FONT_HANGING_BASELINE_RATIO + descent }
    default: return { top: -ascent, bottom: descent }
  }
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

  // If the canvas is not available, but the document is, we use the DOM to measure the text.
  // Otherwise, or when the DOM has no layout (e.g. jsdom), we use the canvas with the fallback estimate.
  const [domLength] = (measureCtx ? undefined : measureSvgTexts([str], fontFamily, fontSizeStr, fontWeight, text => text.getComputedTextLength())) ?? []
  const length = domLength ?? measureTextWidth(str, font)

  addToCache(textLengthCache, key, length)
  return length
}

/** The widths of the strings rendered as SVG text. Use them for the geometry of the rendered text, and `getPreciseStringLengthPx`
 * for wrapping and trimming decisions, which the renderer makes with those measurements. Measured on canvas, or, for the fonts
 * canvas doesn't measure the way SVG renders them (e.g. Safari doesn't kern SVG text), in the DOM with a single forced layout */
export function getRenderedStringLengthsPx (strings: string[], fontFamily: string, fontSize: number, fontWeight?: number): number[] {
  const font = getFontString(fontFamily, fontSize, fontWeight)
  const uncached = [...new Set(strings.filter(str => !renderedTextLengthCache.has(getTextCacheKey(str, font))))]

  if (uncached.length) {
    const svgMetrics = renderedMeasureCtx ? getSvgFontMetrics(fontFamily, fontSize, fontWeight) : undefined
    const lengths = !renderedMeasureCtx
      ? uncached.map(str => getPreciseStringLengthPx(str, fontFamily, fontSize, fontWeight))
      : !svgMetrics || svgMetrics.isCanvasWidthReliable
        ? uncached.map(str => measureRenderedTextWidth(str, font))
        : measureSvgTexts(uncached, fontFamily, fontSize, fontWeight, text => text.getComputedTextLength()) ?? uncached.map(str => measureRenderedTextWidth(str, font))
    uncached.forEach((str, i) => addToCache(renderedTextLengthCache, getTextCacheKey(str, font), lengths[i]))
    const measured = new Map(uncached.map((str, i) => [str, lengths[i]]))
    return strings.map(str => measured.get(str) ?? renderedTextLengthCache.get(getTextCacheKey(str, font)))
  }

  return strings.map(str => renderedTextLengthCache.get(getTextCacheKey(str, font)))
}
