/** Inter font provisioning.
 *
 * Unovis defaults to the Inter font stack, and text measurement drives label
 * trimming, wrapping and axis margins — measuring with the same font the
 * viewer renders keeps geometry faithful. Fonts are resolved in order:
 *
 *  1. `UNOVIS_SSR_FONTS_DIR` (explicit directory of font files; the
 *     pre-extraction `UNOVIS_MCP_FONTS_DIR` name still works)
 *  2. the package's own `fonts/` directory (manually added / bundled)
 *  3. a user-level cache, populated once by downloading the official Inter
 *     release (pinned version + SHA-256 verified) and extracting four static
 *     TTF faces + the OFL license
 *  4. the Latin subset of the `@fontsource/inter` dependency, converted from
 *     WOFF to TTF (which resvg needs) into the cache — no network
 *
 * The download is best-effort: offline environments (or
 * `UNOVIS_SSR_NO_DOWNLOAD=1` (or `UNOVIS_MCP_NO_DOWNLOAD=1`)) use the
 * `@fontsource/inter` copy, and system fonts if that can't be resolved —
 * rendering never fails because of fonts. PNG text then needs a system font;
 * rasterize.ts warns when none is found.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'

import { FONTSOURCE_CONVERTER_VERSION, FONTSOURCE_SUBSET, FONTSOURCE_WEIGHTS } from './constants.js'
import { woffToSfnt } from './woff.js'

const INTER_VERSION = '4.1'
const INTER_URL = `https://github.com/rsms/inter/releases/download/v${INTER_VERSION}/Inter-${INTER_VERSION}.zip`
const INTER_SHA256 = '9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e'
const DOWNLOAD_TIMEOUT_MS = 60_000

/** Faces used by chart text: Regular (labels), Medium (ticks, weight 500),
 * SemiBold (titles), Bold */
const FACES = ['Inter-Regular.ttf', 'Inter-Medium.ttf', 'Inter-SemiBold.ttf', 'Inter-Bold.ttf']
const LICENSE_ENTRY = 'LICENSE.txt'

const hasFontFiles = (dir: string): boolean => {
  try {
    return readdirSync(dir).some(f => /\.(ttf|otf|woff2?)$/i.test(f))
  } catch {
    return false
  }
}

function cacheRoot (): string {
  const base = process.env.XDG_CACHE_HOME || join(homedir(), '.cache')
  return join(base, 'unovis-ssr', 'fonts')
}

/** Write files to a temp dir and move it into place so a killed process
 * can't leave a half-populated cache behind. The temp dir sits next to the
 * target: rename fails with EXDEV across filesystems (e.g. /tmp and $HOME on CI) */
function writeCacheDir (targetDir: string, files: Record<string, Uint8Array>): void {
  const staging = `${targetDir}.tmp-${process.pid}`
  rmSync(staging, { recursive: true, force: true })
  mkdirSync(staging, { recursive: true })
  for (const [name, data] of Object.entries(files)) writeFileSync(join(staging, name), data)
  rmSync(targetDir, { recursive: true, force: true })
  renameSync(staging, targetDir)
}

/** The installed `@fontsource/inter` package directory and version, or
 * undefined when it can't be resolved (e.g. bundled without node_modules) */
function fontsourcePackage (): { dir: string; version: string } | undefined {
  try {
    const manifest = createRequire(import.meta.url).resolve('@fontsource/inter/package.json')
    return { dir: dirname(manifest), version: JSON.parse(readFileSync(manifest, 'utf8')).version }
  } catch {
    return undefined
  }
}

/** Convert the Latin subset of the used weights to TTF. Only one subset: resvg
 * picks a single file per weight and fills glyphs missing from it with any
 * other loaded face, ignoring weight — so splitting a weight across subset
 * files renders text at the wrong weight. */
function convertFontsource (packageDir: string, targetDir: string): void {
  const files: Record<string, Uint8Array> = { 'LICENSE.txt': readFileSync(join(packageDir, 'LICENSE')) }
  for (const weight of FONTSOURCE_WEIGHTS) {
    const woff = readFileSync(join(packageDir, 'files', `inter-${FONTSOURCE_SUBSET}-${weight}-normal.woff`))
    // canvas registration derives the family from the file name's first segment
    files[`Inter-${FONTSOURCE_SUBSET}-${weight}.ttf`] = woffToSfnt(woff, 'Inter')
  }
  writeCacheDir(targetDir, files)
}

async function downloadInter (targetDir: string): Promise<boolean> {
  const response = await fetch(INTER_URL, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS), redirect: 'follow' })
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${INTER_URL}`)
  const zip = new Uint8Array(await response.arrayBuffer())

  const digest = createHash('sha256').update(zip).digest('hex')
  if (digest !== INTER_SHA256) throw new Error(`checksum mismatch for ${INTER_URL}: ${digest}`)

  const wanted = new Set([...FACES.map(f => `extras/ttf/${f}`), LICENSE_ENTRY])
  const entries = unzipSync(zip, { filter: file => wanted.has(file.name) })
  const missing = [...wanted].filter(name => !entries[name])
  if (missing.length) throw new Error(`entries missing from Inter archive: ${missing.join(', ')}`)

  writeCacheDir(targetDir, Object.fromEntries(Object.entries(entries).map(([name, data]) => [name.split('/').pop() as string, data])))
  return true
}

let ensurePromise: Promise<string | undefined> | undefined

/** Resolve a directory containing font files for text measurement, or
 * undefined when none is available (system-font fallback). */
export function ensureFontsDir (): Promise<string | undefined> {
  // eslint-disable-next-line @typescript-eslint/no-use-before-define
  if (!ensurePromise) ensurePromise = resolveFontsDir()
  return ensurePromise
}

async function resolveFontsDir (): Promise<string | undefined> {
  // Both prefixes: the vars shipped under the MCP name before the extraction
  const explicit = process.env.UNOVIS_SSR_FONTS_DIR ?? process.env.UNOVIS_MCP_FONTS_DIR
  if (explicit) {
    if (hasFontFiles(explicit)) return explicit
    console.error(`unovis-ssr: the configured fonts directory has no font files: ${explicit}`)
  }

  const packageFonts = fileURLToPath(new URL('../../fonts', import.meta.url))
  if (hasFontFiles(packageFonts)) return packageFonts

  const cache = join(cacheRoot(), `inter-${INTER_VERSION}`)
  if (hasFontFiles(cache)) return cache

  let skipped = 'disabled'
  if (!process.env.UNOVIS_SSR_NO_DOWNLOAD && !process.env.UNOVIS_MCP_NO_DOWNLOAD) {
    try {
      await downloadInter(cache)
      console.error(`unovis-ssr: downloaded Inter ${INTER_VERSION} (SIL OFL 1.1) to ${cache}`)
      return cache
    } catch (e) {
      skipped = e instanceof Error ? e.message : String(e)
    }
  }

  const fontsource = fontsourcePackage()
  if (fontsource) {
    const converted = join(cacheRoot(), `inter-fontsource-${fontsource.version}-c${FONTSOURCE_CONVERTER_VERSION}`)
    try {
      if (!hasFontFiles(converted)) convertFontsource(fontsource.dir, converted)
      console.error(`unovis-ssr: Inter download skipped (${skipped}) — using the Latin-only Inter from @fontsource/inter; ` +
        'other scripts use system fonts. Set UNOVIS_SSR_FONTS_DIR to use your own copy of Inter')
      return converted
    } catch (e) {
      console.error(`unovis-ssr: could not convert @fontsource/inter (${e instanceof Error ? e.message : e})`)
    }
  }

  console.error(`unovis-ssr: Inter download skipped (${skipped}) — falling back to system fonts; set UNOVIS_SSR_FONTS_DIR to use your own copy of Inter`)
  return undefined
}
