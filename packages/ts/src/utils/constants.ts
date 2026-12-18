/** Font ascent and descent relative to the font size, used when the canvas can't report the font metrics */
export const UNOVIS_FONT_ASCENT_RATIO_DEFAULT = 0.92
export const UNOVIS_FONT_DESCENT_RATIO_DEFAULT = 0.24

/** Where browsers put the `hanging` baseline relative to the font ascent */
export const UNOVIS_FONT_HANGING_BASELINE_RATIO = 0.8

/** Sample strings for checking whether canvas measures a font the way SVG text renders it. Kerning pairs, digits, punctuation,
 * narrow and wide glyphs: Safari, for example, doesn't kern SVG text and renders the system font narrower than canvas measures it */
export const UNOVIS_CANVAS_TEXT_WIDTH_SAMPLES = ['AVATAR Typography', 'Revenue North America', '$1,234,567.89', 'iiiiiiiiii', 'WWWWWWWWWW', 'Very long category name here 12']
/** Canvas and SVG text widths still considered a match: the larger of a relative and an absolute difference */
export const UNOVIS_CANVAS_TEXT_WIDTH_TOLERANCE = 0.01
export const UNOVIS_CANVAS_TEXT_WIDTH_TOLERANCE_PX = 0.5

/** Keeps the SVG element used for measuring text out of the page flow. Text still lays out with `visibility: hidden` */
export const UNOVIS_SVG_TEXT_PROBE_STYLE = 'position: absolute; top: 0; left: 0; width: 0; height: 0; overflow: hidden; visibility: hidden; pointer-events: none'
