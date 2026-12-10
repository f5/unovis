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

/** Rasterized once to check that the font setup can draw text at all */
export const TEXT_PROBE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32">' +
  '<text x="4" y="24" font-size="20" font-family="Inter, Arial, sans-serif">Hg</text></svg>'
