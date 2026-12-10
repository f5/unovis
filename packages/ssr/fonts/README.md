# Fonts

Text measurement drives label trimming, wrapping and axis margins, so the
server measures with the same font the output declares (Unovis defaults to
the Inter stack). Fonts are resolved in this order (see `src/env/fonts.ts`):

1. `UNOVIS_SSR_FONTS_DIR` (or the pre-extraction `UNOVIS_MCP_FONTS_DIR`) — an explicit directory of font files
2. **this directory** — any `.ttf` / `.otf` / `.woff` files placed here are
   registered at startup; the family name is derived from the file name
   (`Inter-Regular.ttf` → `Inter`)
3. a user-level cache (`~/.cache/unovis-ssr/fonts/`), populated automatically
   on first start by downloading the official
   [Inter release](https://github.com/rsms/inter) — pinned version, SHA-256
   verified, licensed under the SIL Open Font License 1.1 (the license file
   is stored alongside the fonts)
4. if the download fails or is disabled (`UNOVIS_SSR_NO_DOWNLOAD=1`), the
   Latin subset of the `@fontsource/inter` dependency, converted to TTF into
   the same cache. In PNG output, labels with characters outside it render
   in a system font.

If none of these is available, text uses system fonts (metrics are close, but
label trimming can differ by a few pixels from browser output).
