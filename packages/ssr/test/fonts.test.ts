import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Resvg } from '@resvg/resvg-js'

import { woffToSfnt } from '../src/env/woff.js'
import { canRenderText } from '../src/rasterize.js'

const fontsourceDir = dirname(createRequire(import.meta.url).resolve('@fontsource/inter/package.json'))
const latinWoff = (): Buffer => readFileSync(join(fontsourceDir, 'files', 'inter-latin-400-normal.woff'))

describe('woffToSfnt', () => {
  it('unpacks a fontsource WOFF into a TrueType font', () => {
    const woff = latinWoff()
    const sfnt = woffToSfnt(woff)
    // TrueType flavor, same table count as the WOFF directory
    expect(sfnt.readUInt32BE(0)).toBe(0x00010000)
    expect(sfnt.readUInt16BE(4)).toBe(woff.readUInt16BE(12))
    // WOFF header records the uncompressed sfnt size
    expect(sfnt.length).toBe(woff.readUInt32BE(16))
  })

  it('rejects files that are not WOFF 1.0', () => {
    expect(() => woffToSfnt(Buffer.alloc(64))).toThrow('not a WOFF 1.0 file')
  })
})

describe('ensureFontsDir', () => {
  let cache: string | undefined

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
    if (cache) rmSync(cache, { recursive: true, force: true })
  })

  const isolateCache = (): void => {
    cache = mkdtempSync(join(tmpdir(), 'unovis-ssr-fonts-'))
    vi.stubEnv('XDG_CACHE_HOME', cache)
    vi.stubEnv('UNOVIS_SSR_FONTS_DIR', '')
    vi.stubEnv('UNOVIS_MCP_FONTS_DIR', '')
  }

  it('falls back to @fontsource/inter when the download fails', async () => {
    isolateCache()
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('fetch failed'))

    const { ensureFontsDir } = await import('../src/env/fonts.js')
    const dir = await ensureFontsDir()

    expect(fetchSpy).toHaveBeenCalled()
    expect(dir).toMatch(/inter-fontsource-/)
    fetchSpy.mockRestore()
  })

  it('provisions Latin Inter from @fontsource/inter with correct weights', async () => {
    isolateCache()
    vi.stubEnv('UNOVIS_SSR_NO_DOWNLOAD', '1')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const { ensureFontsDir } = await import('../src/env/fonts.js')
    const dir = await ensureFontsDir() as string

    expect(dir).toMatch(/inter-fontsource-/)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(readdirSync(dir).sort()).toEqual(['Inter-latin-400.ttf', 'Inter-latin-500.ttf', 'Inter-latin-600.ttf', 'Inter-latin-700.ttf', 'LICENSE.txt'])
    // Inter alone, no system fonts: resvg must draw with the converted files
    expect(await canRenderText({ fontDirs: [dir], defaultFontFamily: 'Inter', loadSystemFonts: false })).toBe(true)

    // Loading the directory (as svgToPng does) must render each weight with its
    // own face: resvg falls back to the wrong weight when faces share glyphs
    // across files, or when Medium/SemiBold sit outside the Inter family
    const render = (weight: number, font: { fontDirs?: string[]; fontFiles?: string[] }): Buffer => {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="40">' +
        `<text x="4" y="28" font-size="20" font-weight="${weight}" font-family="Inter">Revenue</text></svg>`
      return Buffer.from(new Resvg(svg, { font: { ...font, defaultFontFamily: 'Inter', loadSystemFonts: false } }).render().pixels)
    }
    for (const weight of [400, 500, 600, 700]) {
      const reference = render(weight, { fontFiles: [join(dir, `Inter-latin-${weight}.ttf`)] })
      expect(render(weight, { fontDirs: [dir] }).equals(reference), `weight ${weight}`).toBe(true)
    }
  })
})
