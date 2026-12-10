/** SVG → PNG rasterization via @resvg/resvg-js.
 *
 * The post-processed SVG is fully self-contained (styles inlined as
 * attributes, no classes, no var(), no external refs) — exactly what resvg
 * handles well. Text is shaped with the same provisioned Inter fonts used
 * for measurement, so PNG output matches the measured layout.
 *
 * resvg ignores the CSS `background-color` style on the root (it's not an
 * SVG rendering attribute), so the theme background is passed explicitly.
 */
import { existsSync } from 'node:fs'
import type { ResvgRenderOptions } from '@resvg/resvg-js'

import { ensureFontsDir } from './env/fonts.js'
import { SYSTEM_FONT_DIRS, TEXT_PROBE_SVG } from './env/constants.js'

export interface RasterizeOptions {
  /** CSS pixel width of the SVG (defaults to the width attribute) */
  width?: number;
  /** Pixel density multiplier (2 = retina). Default 2 */
  scale?: number;
  /** Background color; PNG has no page to inherit one from */
  background?: string;
}

type FontOptions = NonNullable<ResvgRenderOptions['font']>

const fontOptions = (fontsDir: string | undefined): FontOptions => ({
  // resvg's own system-font lookup can come up empty (slim containers ship no
  // fontconfig), so the usual locations are passed directly. They follow Inter
  // so they only supply glyphs it lacks (e.g. non-Latin with the fontsource subset)
  fontDirs: [...(fontsDir ? [fontsDir] : []), ...SYSTEM_FONT_DIRS.filter(dir => existsSync(dir))],
  defaultFontFamily: 'Inter',
  loadSystemFonts: true,
})

/** Whether resvg draws any glyphs with these font options. Without a usable
 * font it silently skips text, so the outcome is checked rather than assumed. */
export async function canRenderText (font: FontOptions): Promise<boolean> {
  const resvgModule = await import('@resvg/resvg-js')
  const pixels = new resvgModule.Resvg(TEXT_PROBE_SVG, { font }).render().pixels
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] > 0) return true
  }
  return false
}

let textCheck: Promise<void> | undefined

const warnIfTextMissing = (font: FontOptions): Promise<void> => {
  if (!textCheck) {
    textCheck = canRenderText(font).then((ok) => {
      if (!ok) {
        console.error('unovis-ssr: no usable font found — PNG output will have no text. Install a font package ' +
          '(e.g. fonts-dejavu-core) or set UNOVIS_SSR_FONTS_DIR to a directory with Inter. Behind a TLS-intercepting ' +
          'proxy, set NODE_EXTRA_CA_CERTS so the Inter download can succeed.')
      }
    })
  }
  return textCheck
}

export async function svgToPng (svg: string, options: RasterizeOptions = {}): Promise<Buffer> {
  const resvgModule = await import('@resvg/resvg-js')

  const scale = options.scale ?? 2
  const width = options.width ?? parseFloat(/width="([\d.]+)"/.exec(svg)?.[1] ?? '') ?? undefined
  const font = fontOptions(await ensureFontsDir())
  await warnIfTextMissing(font)

  const resvg = new resvgModule.Resvg(svg, {
    fitTo: width ? { mode: 'width', value: Math.round(width * scale) } : { mode: 'original' },
    background: options.background,
    font,
  })
  return Buffer.from(resvg.render().asPng())
}

export const themeBackground = (theme: 'light' | 'dark'): string =>
  theme === 'dark' ? '#292b34' : '#ffffff'
