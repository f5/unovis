import { homedir } from 'node:os'
import { join } from 'node:path'

/** Standard Linux font locations. resvg's `loadSystemFonts` finds nothing in
 * slim containers (no fontconfig), so these are passed to it explicitly */
export const SYSTEM_FONT_DIRS = [
  '/usr/share/fonts',
  '/usr/local/share/fonts',
  join(homedir(), '.local', 'share', 'fonts'),
  join(homedir(), '.fonts'),
]

/** Weights used by chart text: labels (400), ticks (500), titles (600), bold (700) */
export const FONTSOURCE_WEIGHTS = [400, 500, 600, 700]

/** The only `@fontsource/inter` subset provisioned — see fonts.ts#convertFontsource */
export const FONTSOURCE_SUBSET = 'latin'

/** Part of the converted-font cache directory name: bump it whenever the
 * conversion output changes (woff.ts, the subset or weights) so stale caches
 * are rebuilt */
export const FONTSOURCE_CONVERTER_VERSION = 1

/** WOFF 1.0 layout (https://www.w3.org/TR/WOFF/) */
export const WOFF_SIGNATURE = 0x774f4646 // 'wOFF'
export const WOFF_HEADER_SIZE = 44
export const WOFF_TABLE_ENTRY_SIZE = 20
export const SFNT_HEADER_SIZE = 12
export const SFNT_TABLE_ENTRY_SIZE = 16

/** OpenType `name` table layout */
export const NAME_TAG = 0x6e616d65 // 'name'
export const NAME_HEADER_SIZE = 6
export const NAME_RECORD_SIZE = 12
export const NAME_ID_FAMILY = 1
export const PLATFORM_MAC = 1

/** Rasterized once to check that the font setup can draw text at all */
export const TEXT_PROBE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32">' +
  '<text x="4" y="24" font-size="20" font-family="Inter, Arial, sans-serif">Hg</text></svg>'
