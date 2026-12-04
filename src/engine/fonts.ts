import { EMBEDDED_FONT_WOFF2 } from '../shared/embedded-fonts';
import type { CjkFontId, LatinFontId } from '../shared/types';

export interface LatinFontMeta {
  id: LatinFontId;
  family: string;
  sizeFactor: number;
  ribbonWidthRatio: number;
  italicDeg: number;
  yBias: number;
}

export const LATIN_FONT_META: Record<LatinFontId, LatinFontMeta> = {
  sacramento: {
    id: 'sacramento',
    family: 'Sacramento',
    sizeFactor: 1.18,
    ribbonWidthRatio: 0.044,
    italicDeg: 18,
    yBias: 0.1,
  },
  'dancing-script': {
    id: 'dancing-script',
    family: 'Dancing Script',
    sizeFactor: 0.98,
    ribbonWidthRatio: 0.048,
    italicDeg: 14,
    yBias: 0.08,
  },
  allura: {
    id: 'allura',
    family: 'Allura',
    sizeFactor: 1.16,
    ribbonWidthRatio: 0.036,
    italicDeg: 22,
    yBias: 0.1,
  },
  pacifico: {
    id: 'pacifico',
    family: 'Pacifico',
    sizeFactor: 0.9,
    ribbonWidthRatio: 0.062,
    italicDeg: 14,
    yBias: 0.08,
  },
};

export const CJK_FONT_STACKS: Record<CjkFontId, string> = {
  fzshuti: "'FZShuTi','方正舒体','STXingkai','Xingkai SC',cursive",
  stxingkai: "'STXingkai','华文行楷','Xingkai SC','FZShuTi','STKaiti',cursive",
  stkaiti: "'STKaiti','华文楷体','Kaiti SC','KaiTi',cursive",
};

const EMBEDDED_STYLE_ID = 'agy-splash-embedded-fonts';

export function getLatinFontMeta(id: LatinFontId | string | undefined): LatinFontMeta {
  if (id && id in LATIN_FONT_META) {
    return LATIN_FONT_META[id as LatinFontId];
  }
  return LATIN_FONT_META.sacramento;
}

export function getCjkFontStack(id: CjkFontId | string | undefined): string {
  if (id && id in CJK_FONT_STACKS) {
    return CJK_FONT_STACKS[id as CjkFontId];
  }
  return CJK_FONT_STACKS.fzshuti;
}

/**
 * Injects `@font-face` rules for all embedded offline WOFF2 script fonts
 * into `document.head` once so Electron and MCP App CSP views render them cleanly.
 */
export function injectEmbeddedFonts(): void {
  if (typeof document === 'undefined' || !document.head) {
    return;
  }
  if (document.getElementById(EMBEDDED_STYLE_ID)) {
    return;
  }

  const rules = (Object.keys(EMBEDDED_FONT_WOFF2) as LatinFontId[]).map((id) => {
    const entry = EMBEDDED_FONT_WOFF2[id];
    return `@font-face { font-family: '${entry.family}'; font-style: normal; font-weight: 400; font-display: block; src: url(${entry.dataUri}) format('woff2'); }`;
  });

  const style = document.createElement('style');
  style.id = EMBEDDED_STYLE_ID;
  style.textContent = rules.join('\n');
  document.head.appendChild(style);
}

/**
 * Ensures the requested embedded Latin script font has decoded before ink analysis,
 * bounded by a short timeout so splash playback can never stall.
 */
export async function ensureLatinFontLoaded(latinFont: LatinFontId = 'sacramento'): Promise<void> {
  injectEmbeddedFonts();

  if (typeof document === 'undefined' || !document.fonts) {
    return;
  }

  const meta = getLatinFontMeta(latinFont);
  const fontSpec = `400 72px "${meta.family}"`;

  try {
    if (typeof document.fonts.check === 'function' && document.fonts.check(fontSpec)) {
      return;
    }

    const loadTask = (async () => {
      await document.fonts.ready;
      await document.fonts.load(fontSpec);
    })();

    const timeoutTask = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 650);
    });

    await Promise.race([loadTask, timeoutTask]);
  } catch {
    // Fall back gracefully if FontFaceSet API rejects under strict CSP
  }
}
