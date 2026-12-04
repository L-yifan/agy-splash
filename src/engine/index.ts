export { createSplashEngine } from './renderer';
export { THEME_PRESETS, getThemePresets, getThemePalette } from './themes';
export {
  LATIN_FONT_META,
  CJK_FONT_STACKS,
  getLatinFontMeta,
  getCjkFontStack,
  injectEmbeddedFonts,
  ensureLatinFontLoaded,
} from './fonts';
export type { LatinFontMeta } from './fonts';
export { buildTextLayout } from './cursive-font';
export { SplashAudioPlayer } from './audio';
export type {
  TextLayout,
  LayoutSegment,
  CursiveSegment,
  GlyphRunSegment,
  ResampledStroke,
  SamplePoint,
} from './cursive-font';
