// Pure browser single-stroke cursive vector glyph library + hybrid CJK layout engine.
// Designed for silky Apple-Hello / Gemini neon handwriting animation.

export interface Vec2 {
  x: number;
  y: number;
}

export interface SamplePoint {
  x: number;
  y: number;
  /** Cumulative arc length from the start of this stroke */
  s: number;
  /** Normalized position [0, 1] along this stroke */
  u: number;
  /** Calligraphic pressure width multiplier (~0.75 - 1.18) */
  width: number;
  /** Unit tangent direction */
  tx: number;
  ty: number;
}

export interface ResampledStroke {
  points: SamplePoint[];
  totalLength: number;
  /** True for small accent marks like i/j dots or punctuation dots */
  isDot?: boolean;
}

export interface CursiveSegment {
  kind: 'cursive';
  strokes: ResampledStroke[];
  totalLength: number;
  xStart: number;
  xEnd: number;
}

export interface GlyphRunSegment {
  kind: 'glyph-run';
  text: string;
  /** Equivalent virtual arc length so timing flows evenly with cursive runs */
  virtualLength: number;
  xStart: number;
  xEnd: number;
}

export type LayoutSegment = CursiveSegment | GlyphRunSegment;

export interface TextLayout {
  text: string;
  segments: LayoutSegment[];
  totalLength: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

type Pt = [number, number];

interface GlyphDef {
  /** Primary stroke broken into smooth sub-curves joined at directional cusps */
  curves: Pt[][];
  /** Optional detached strokes (dots for i/j, crossbars for t/f/A/F/H/T/X, etc.) */
  extras?: Pt[][];
  /** Horizontal advance width in em-units (x-height = 1.0, cap height = 1.85) */
  advance: number;
  /** Whether a preceding cursive letter can seamlessly link into this glyph */
  connectIn?: boolean;
  /** Whether this glyph smoothly links into a following connectIn glyph */
  connectOut?: boolean;
  /** Marks a punctuation dot (rendered softly with fuller radius) */
  isDotOnly?: boolean;
}

// Coordinate conventions (before italic slant):
//   baseline = 0
//   x-height = -1.0
//   ascender / cap height = -1.85
//   descender = +0.74
//   standard lowercase connector height = -0.28

const GLYPHS: Record<string, GlyphDef> = {
  // ======================== LOWERCASE a - z ========================
  a: {
    advance: 0.84,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.28, -0.76], [0.56, -0.88]],
      [[0.56, -0.88], [0.36, -0.98], [0.12, -0.58], [0.22, -0.06], [0.46, -0.02], [0.64, -0.48], [0.66, -0.86]],
      [[0.66, -0.86], [0.58, -0.34], [0.62, -0.02], [0.74, -0.08], [0.84, -0.28]],
    ],
  },
  b: {
    advance: 0.84,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.22, -0.86], [0.42, -1.56], [0.42, -1.88], [0.26, -1.84], [0.16, -1.16], [0.18, -0.24], [0.34, 0.0], [0.62, -0.14], [0.70, -0.58], [0.56, -0.82], [0.46, -0.62], [0.64, -0.44], [0.84, -0.46]],
    ],
  },
  c: {
    advance: 0.74,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.30, -0.78], [0.56, -0.86]],
      [[0.56, -0.86], [0.38, -0.98], [0.14, -0.56], [0.24, -0.04], [0.50, -0.02], [0.74, -0.28]],
    ],
  },
  d: {
    advance: 0.86,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.28, -0.76], [0.56, -0.88]],
      [[0.56, -0.88], [0.34, -0.98], [0.12, -0.56], [0.22, -0.04], [0.46, -0.04], [0.62, -0.56], [0.72, -1.46], [0.70, -1.86]],
      [[0.70, -1.86], [0.58, -1.12], [0.58, -0.14], [0.68, 0.0], [0.86, -0.28]],
    ],
  },
  e: {
    advance: 0.70,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.32, -0.54], [0.48, -0.82], [0.36, -0.98], [0.18, -0.78], [0.14, -0.28], [0.32, 0.0], [0.54, -0.08], [0.70, -0.28]],
    ],
  },
  f: {
    advance: 0.72,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.24, -0.92], [0.46, -1.62], [0.44, -1.88], [0.28, -1.84], [0.22, -1.08], [0.24, 0.14], [0.30, 0.68], [0.46, 0.70], [0.52, 0.34], [0.34, -0.06], [0.54, -0.16], [0.72, -0.28]],
    ],
  },
  g: {
    advance: 0.84,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.28, -0.76], [0.56, -0.88]],
      [[0.56, -0.88], [0.34, -0.98], [0.12, -0.56], [0.22, -0.04], [0.48, -0.04], [0.64, -0.56], [0.66, -0.88]],
      [[0.66, -0.88], [0.56, 0.02], [0.50, 0.62], [0.32, 0.74], [0.20, 0.48], [0.36, 0.14], [0.64, -0.10], [0.84, -0.28]],
    ],
  },
  h: {
    advance: 0.94,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.22, -0.86], [0.42, -1.56], [0.42, -1.88], [0.26, -1.84], [0.18, -1.08], [0.18, -0.02]],
      [[0.18, -0.02], [0.32, -0.68], [0.54, -0.96], [0.68, -0.62], [0.66, -0.06], [0.78, -0.02], [0.94, -0.28]],
    ],
  },
  i: {
    advance: 0.46,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.16, -0.64], [0.24, -0.94]],
      [[0.24, -0.94], [0.18, -0.44], [0.22, -0.02], [0.34, -0.06], [0.46, -0.28]],
    ],
    extras: [
      [[0.24, -1.26], [0.27, -1.30], [0.29, -1.27]],
    ],
  },
  j: {
    advance: 0.52,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.18, -0.66], [0.28, -0.94]],
      [[0.28, -0.94], [0.24, -0.08], [0.22, 0.60], [0.06, 0.74], [-0.04, 0.48], [0.12, 0.14], [0.36, -0.10], [0.52, -0.28]],
    ],
    extras: [
      [[0.28, -1.26], [0.31, -1.30], [0.33, -1.27]],
    ],
  },
  k: {
    advance: 0.88,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.22, -0.86], [0.42, -1.56], [0.42, -1.88], [0.26, -1.84], [0.18, -1.08], [0.18, -0.02]],
      [[0.18, -0.02], [0.30, -0.66], [0.54, -0.96], [0.64, -0.78], [0.46, -0.52], [0.32, -0.46]],
      [[0.32, -0.46], [0.54, -0.36], [0.62, -0.04], [0.74, -0.04], [0.88, -0.28]],
    ],
  },
  l: {
    advance: 0.56,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.22, -0.88], [0.42, -1.58], [0.42, -1.88], [0.26, -1.84], [0.16, -1.16], [0.16, -0.26], [0.28, 0.0], [0.44, -0.08], [0.56, -0.28]],
    ],
  },
  m: {
    advance: 1.44,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.14, -0.78], [0.28, -0.96], [0.40, -0.60], [0.36, -0.02]],
      [[0.36, -0.02], [0.48, -0.68], [0.66, -0.96], [0.78, -0.60], [0.74, -0.02]],
      [[0.74, -0.02], [0.86, -0.68], [1.04, -0.96], [1.16, -0.58], [1.14, -0.06], [1.28, -0.02], [1.44, -0.28]],
    ],
  },
  n: {
    advance: 0.98,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.14, -0.78], [0.28, -0.96], [0.40, -0.60], [0.36, -0.02]],
      [[0.36, -0.02], [0.48, -0.68], [0.68, -0.96], [0.80, -0.58], [0.76, -0.06], [0.86, -0.02], [0.98, -0.28]],
    ],
  },
  o: {
    advance: 0.80,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.28, -0.76], [0.54, -0.88]],
      [[0.54, -0.88], [0.34, -0.98], [0.12, -0.54], [0.28, 0.0], [0.62, -0.26], [0.58, -0.84], [0.54, -0.88]],
      [[0.54, -0.88], [0.62, -0.64], [0.80, -0.56]],
    ],
  },
  p: {
    advance: 0.88,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.18, -0.68], [0.28, -0.98]],
      [[0.28, -0.98], [0.22, -0.08], [0.18, 0.72]],
      [[0.18, 0.72], [0.24, -0.18], [0.36, -0.78], [0.58, -0.96], [0.74, -0.62], [0.64, -0.10], [0.40, 0.0], [0.30, -0.16]],
      [[0.30, -0.16], [0.58, -0.04], [0.88, -0.28]],
    ],
  },
  q: {
    advance: 0.86,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.28, -0.76], [0.56, -0.88]],
      [[0.56, -0.88], [0.34, -0.98], [0.12, -0.56], [0.22, -0.04], [0.48, -0.04], [0.64, -0.56], [0.66, -0.88]],
      [[0.66, -0.88], [0.56, 0.06], [0.52, 0.72], [0.68, 0.62], [0.72, 0.24], [0.66, -0.04], [0.86, -0.28]],
    ],
  },
  r: {
    advance: 0.72,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.18, -0.72], [0.30, -0.98], [0.22, -0.84], [0.46, -0.88], [0.54, -0.92]],
      [[0.54, -0.92], [0.44, -0.44], [0.46, -0.04], [0.58, -0.04], [0.72, -0.28]],
    ],
  },
  s: {
    advance: 0.74,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.24, -0.68], [0.38, -0.98]],
      [[0.38, -0.98], [0.56, -0.72], [0.60, -0.24], [0.38, 0.0], [0.16, -0.10], [0.24, -0.24]],
      [[0.24, -0.24], [0.52, -0.08], [0.74, -0.28]],
    ],
  },
  t: {
    advance: 0.62,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.20, -0.82], [0.34, -1.56]],
      [[0.34, -1.56], [0.26, -0.76], [0.28, -0.04], [0.44, -0.04], [0.62, -0.28]],
    ],
    extras: [
      [[0.08, -1.16], [0.34, -1.20], [0.60, -1.24]],
    ],
  },
  u: {
    advance: 0.90,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.16, -0.68], [0.26, -0.94]],
      [[0.26, -0.94], [0.20, -0.32], [0.32, 0.0], [0.54, -0.24], [0.68, -0.94]],
      [[0.68, -0.94], [0.62, -0.34], [0.66, -0.02], [0.78, -0.06], [0.90, -0.28]],
    ],
  },
  v: {
    advance: 0.84,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.14, -0.78], [0.26, -0.96], [0.30, -0.34], [0.42, 0.0], [0.62, -0.36], [0.70, -0.88], [0.62, -0.72], [0.84, -0.64]],
    ],
  },
  w: {
    advance: 1.24,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.14, -0.72], [0.24, -0.94]],
      [[0.24, -0.94], [0.20, -0.30], [0.32, 0.0], [0.50, -0.28], [0.64, -0.92]],
      [[0.64, -0.92], [0.60, -0.30], [0.74, 0.0], [0.96, -0.28], [1.08, -0.92], [1.02, -0.70], [1.24, -0.60]],
    ],
  },
  x: {
    advance: 0.82,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.16, -0.78], [0.30, -0.94], [0.44, -0.48], [0.58, -0.02], [0.70, -0.06], [0.82, -0.28]],
    ],
    extras: [
      [[0.66, -0.92], [0.40, -0.46], [0.12, 0.0]],
    ],
  },
  y: {
    advance: 0.88,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.14, -0.74], [0.26, -0.94]],
      [[0.26, -0.94], [0.20, -0.30], [0.34, 0.0], [0.54, -0.28], [0.68, -0.94]],
      [[0.68, -0.94], [0.58, 0.0], [0.52, 0.62], [0.34, 0.74], [0.22, 0.48], [0.38, 0.14], [0.68, -0.10], [0.88, -0.28]],
    ],
  },
  z: {
    advance: 0.82,
    connectIn: true,
    connectOut: true,
    curves: [
      [[0.0, -0.28], [0.18, -0.78], [0.38, -0.94], [0.56, -0.84], [0.46, -0.46], [0.26, -0.28]],
      [[0.26, -0.28], [0.52, -0.14], [0.56, 0.42], [0.38, 0.74], [0.22, 0.56], [0.36, 0.18], [0.64, -0.10], [0.82, -0.28]],
    ],
  },

  // ======================== UPPERCASE A - Z ========================
  A: {
    advance: 1.32,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.04, -0.04], [0.36, -0.92], [0.68, -1.86]],
      [[0.68, -1.86], [0.84, -0.96], [1.02, -0.04], [1.16, -0.08], [1.32, -0.28]],
    ],
    extras: [
      [[0.22, -0.68], [0.64, -0.72], [1.04, -0.72]],
    ],
  },
  B: {
    advance: 1.24,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.26, -1.78], [0.18, -0.90], [0.12, -0.02]],
      [[0.12, -0.02], [0.26, -1.04], [0.42, -1.84], [0.86, -1.86], [1.04, -1.52], [0.84, -1.12], [0.48, -1.02]],
      [[0.48, -1.02], [0.96, -0.94], [1.10, -0.46], [0.82, -0.02], [0.34, 0.0], [0.16, -0.16]],
    ],
  },
  C: {
    advance: 1.08,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.96, -1.56], [0.86, -1.84], [0.54, -1.88], [0.18, -1.36], [0.12, -0.52], [0.38, 0.0], [0.78, -0.04], [1.08, -0.28]],
    ],
  },
  D: {
    advance: 1.28,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.36, -1.80], [0.24, -0.88], [0.12, -0.06], [0.30, 0.02], [0.86, -0.06], [1.14, -0.68], [1.04, -1.52], [0.64, -1.86], [0.22, -1.82], [0.06, -1.60]],
    ],
  },
  E: {
    advance: 1.06,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.92, -1.68], [0.64, -1.88], [0.26, -1.64], [0.24, -1.16], [0.56, -1.02]],
      [[0.56, -1.02], [0.20, -0.88], [0.14, -0.34], [0.42, 0.0], [0.80, -0.04], [1.06, -0.28]],
    ],
  },
  F: {
    advance: 1.08,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.08, -1.62], [0.36, -1.86], [0.82, -1.84], [1.04, -1.88]],
      [[0.56, -1.82], [0.40, -0.96], [0.24, -0.08], [0.06, 0.0], [0.02, -0.20]],
    ],
    extras: [
      [[0.26, -0.96], [0.56, -0.98], [0.84, -1.00]],
    ],
  },
  G: {
    advance: 1.24,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.96, -1.58], [0.82, -1.86], [0.46, -1.86], [0.14, -1.26], [0.16, -0.38], [0.46, 0.0], [0.84, -0.14], [0.96, -0.68], [0.68, -0.74]],
      [[0.68, -0.74], [0.96, -0.68], [0.92, -0.14], [1.04, -0.04], [1.24, -0.28]],
    ],
  },
  H: {
    advance: 1.24,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.06, -1.68], [0.24, -1.86], [0.26, -1.04], [0.16, -0.02]],
    ],
    extras: [
      [[0.94, -1.84], [0.84, -0.94], [0.80, -0.04], [0.98, -0.04], [1.18, -0.24]],
      [[0.22, -0.92], [0.56, -0.96], [0.94, -0.96]],
    ],
  },
  I: {
    advance: 0.78,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.16, -1.78], [0.48, -1.86], [0.70, -1.80]],
      [[0.48, -1.84], [0.38, -0.92], [0.28, -0.06], [0.08, 0.0], [0.62, -0.02]],
    ],
  },
  J: {
    advance: 0.92,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.22, -1.76], [0.56, -1.86], [0.76, -1.82]],
      [[0.64, -1.84], [0.54, -0.68], [0.44, 0.56], [0.24, 0.72], [0.08, 0.46], [0.26, 0.10], [0.66, -0.12], [0.92, -0.28]],
    ],
  },
  K: {
    advance: 1.18,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.08, -1.70], [0.26, -1.86], [0.24, -0.96], [0.16, -0.02]],
    ],
    extras: [
      [[0.98, -1.82], [0.60, -1.24], [0.24, -0.84]],
      [[0.24, -0.84], [0.64, -0.52], [0.90, -0.04], [1.06, -0.06], [1.18, -0.24]],
    ],
  },
  L: {
    advance: 1.12,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.66, -1.70], [0.54, -1.88], [0.34, -1.68], [0.22, -0.84], [0.16, -0.08], [0.34, 0.02], [0.66, -0.04], [0.90, -0.02], [1.12, -0.28]],
    ],
  },
  M: {
    advance: 1.66,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.0, -0.16], [0.16, -0.98], [0.34, -1.86]],
      [[0.34, -1.86], [0.54, -0.98], [0.72, -0.16]],
      [[0.72, -0.16], [0.96, -1.04], [1.22, -1.86]],
      [[1.22, -1.86], [1.30, -0.96], [1.34, -0.06], [1.48, -0.04], [1.66, -0.28]],
    ],
  },
  N: {
    advance: 1.34,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.04, -0.12], [0.18, -0.98], [0.32, -1.86]],
      [[0.32, -1.86], [0.62, -0.94], [0.92, -0.04]],
      [[0.92, -0.04], [1.06, -0.96], [1.16, -1.86]],
    ],
  },
  O: {
    advance: 1.24,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.78, -1.82], [0.42, -1.86], [0.12, -1.24], [0.18, -0.34], [0.54, 0.0], [0.98, -0.36], [1.08, -1.28], [0.80, -1.84], [0.52, -1.68]],
    ],
  },
  P: {
    advance: 1.14,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.26, -1.78], [0.20, -0.90], [0.12, -0.02]],
      [[0.12, -0.02], [0.24, -1.06], [0.38, -1.84], [0.84, -1.86], [1.04, -1.44], [0.84, -0.96], [0.42, -0.90]],
    ],
  },
  Q: {
    advance: 1.24,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.78, -1.82], [0.42, -1.86], [0.12, -1.24], [0.18, -0.34], [0.54, 0.0], [0.98, -0.36], [1.08, -1.28], [0.78, -1.82]],
    ],
    extras: [
      [[0.64, -0.34], [0.88, -0.06], [1.08, 0.04], [1.22, -0.20]],
    ],
  },
  R: {
    advance: 1.24,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.26, -1.78], [0.18, -0.90], [0.12, -0.02]],
      [[0.12, -0.02], [0.24, -1.04], [0.38, -1.84], [0.84, -1.86], [1.02, -1.46], [0.80, -1.00], [0.38, -0.92]],
      [[0.38, -0.92], [0.74, -0.66], [0.92, -0.08], [1.06, -0.04], [1.24, -0.28]],
    ],
  },
  S: {
    advance: 1.12,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.90, -1.62], [0.72, -1.88], [0.34, -1.82], [0.20, -1.42], [0.56, -1.00], [0.96, -0.56], [0.82, -0.06], [0.38, 0.02], [0.10, -0.22], [0.14, -0.42]],
    ],
  },
  T: {
    advance: 1.14,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.06, -1.72], [0.46, -1.86], [0.94, -1.84], [1.14, -1.90]],
      [[0.62, -1.82], [0.48, -0.94], [0.34, -0.08], [0.18, 0.0], [0.12, -0.18]],
    ],
  },
  U: {
    advance: 1.32,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.08, -1.64], [0.22, -1.84], [0.22, -0.82], [0.32, -0.06], [0.62, 0.0], [0.92, -0.66], [1.04, -1.84]],
      [[1.04, -1.84], [0.96, -0.86], [0.98, -0.04], [1.14, -0.06], [1.32, -0.28]],
    ],
  },
  V: {
    advance: 1.24,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.06, -1.66], [0.22, -1.86], [0.34, -0.92], [0.54, 0.0], [0.78, -0.34], [1.06, -1.42], [1.20, -1.86]],
    ],
  },
  W: {
    advance: 1.88,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.02, -1.56], [0.16, -1.86], [0.30, -1.76], [0.34, -0.86], [0.46, 0.0], [0.68, -0.10], [0.92, -1.26]],
      [[0.92, -1.26], [0.98, -0.54], [1.12, 0.0], [1.36, -0.10], [1.62, -1.24], [1.76, -1.86], [1.94, -1.74]],
    ],
  },
  X: {
    advance: 1.18,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.12, -1.76], [0.48, -0.94], [0.88, -0.04], [1.02, -0.06], [1.18, -0.28]],
    ],
    extras: [
      [[0.98, -1.82], [0.52, -0.92], [0.08, -0.02]],
    ],
  },
  Y: {
    advance: 1.22,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.08, -1.66], [0.22, -1.84], [0.26, -1.04], [0.48, -0.78], [0.80, -1.06], [0.96, -1.84]],
      [[0.96, -1.84], [0.78, -0.56], [0.62, 0.58], [0.42, 0.74], [0.26, 0.48], [0.46, 0.10], [0.88, -0.12], [1.22, -0.28]],
    ],
  },
  Z: {
    advance: 1.16,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.14, -1.68], [0.48, -1.86], [0.94, -1.82], [0.56, -0.92], [0.14, -0.06], [0.52, -0.02], [0.92, -0.04], [1.16, -0.26]],
    ],
  },

  // ======================== DIGITS 0 - 9 ========================
  '0': {
    advance: 0.96,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.58, -1.62], [0.30, -1.60], [0.12, -1.02], [0.18, -0.26], [0.46, 0.0], [0.78, -0.32], [0.84, -1.10], [0.60, -1.62], [0.44, -1.56]],
    ],
  },
  '1': {
    advance: 0.68,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.16, -1.26], [0.42, -1.62]],
      [[0.42, -1.62], [0.36, -0.82], [0.32, 0.0]],
    ],
  },
  '2': {
    advance: 0.96,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.14, -1.30], [0.34, -1.62], [0.66, -1.58], [0.78, -1.22], [0.54, -0.66], [0.12, -0.04]],
      [[0.12, -0.04], [0.48, -0.02], [0.86, -0.06]],
    ],
  },
  '3': {
    advance: 0.94,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.16, -1.40], [0.44, -1.62], [0.74, -1.44], [0.68, -1.04], [0.38, -0.86]],
      [[0.38, -0.86], [0.76, -0.74], [0.80, -0.26], [0.50, 0.0], [0.16, -0.10], [0.10, -0.24]],
    ],
  },
  '4': {
    advance: 0.98,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.62, -1.62], [0.34, -1.06], [0.10, -0.54]],
      [[0.10, -0.54], [0.48, -0.56], [0.88, -0.56]],
    ],
    extras: [
      [[0.66, -1.58], [0.60, -0.76], [0.56, 0.0]],
    ],
  },
  '5': {
    advance: 0.94,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.78, -1.60], [0.46, -1.60], [0.22, -1.58]],
      [[0.22, -1.58], [0.18, -1.20], [0.16, -0.86]],
      [[0.16, -0.86], [0.52, -0.96], [0.80, -0.66], [0.74, -0.18], [0.44, 0.0], [0.14, -0.12]],
    ],
  },
  '6': {
    advance: 0.94,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.72, -1.54], [0.44, -1.62], [0.18, -1.16], [0.14, -0.36], [0.42, 0.0], [0.76, -0.18], [0.76, -0.66], [0.48, -0.86], [0.18, -0.64]],
    ],
  },
  '7': {
    advance: 0.92,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.12, -1.58], [0.46, -1.62], [0.82, -1.60]],
      [[0.82, -1.60], [0.54, -0.84], [0.30, 0.0]],
    ],
  },
  '8': {
    advance: 0.94,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.52, -1.62], [0.24, -1.48], [0.24, -1.12], [0.52, -0.84], [0.78, -0.52], [0.72, -0.10], [0.42, 0.0], [0.16, -0.22], [0.22, -0.60], [0.52, -0.86], [0.76, -1.18], [0.72, -1.52], [0.52, -1.62]],
    ],
  },
  '9': {
    advance: 0.94,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.74, -1.30], [0.56, -1.62], [0.24, -1.52], [0.16, -1.10], [0.42, -0.84], [0.72, -1.04], [0.76, -1.36]],
      [[0.76, -1.36], [0.64, -0.66], [0.48, 0.02]],
    ],
  },

  // ======================== PUNCTUATION ========================
  '!': {
    advance: 0.46,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.26, -1.80], [0.22, -1.04], [0.18, -0.34]],
    ],
    extras: [
      [[0.16, -0.02], [0.19, -0.06], [0.21, -0.02]],
    ],
  },
  '.': {
    advance: 0.36,
    connectIn: false,
    connectOut: false,
    isDotOnly: true,
    curves: [
      [[0.16, -0.02], [0.19, -0.06], [0.22, -0.02]],
    ],
  },
  ',': {
    advance: 0.42,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.22, -0.06], [0.20, 0.14], [0.08, 0.34]],
    ],
  },
  '-': {
    advance: 0.68,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.10, -0.58], [0.34, -0.60], [0.58, -0.62]],
    ],
  },
  '_': {
    advance: 0.84,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.06, 0.16], [0.42, 0.16], [0.78, 0.14]],
    ],
  },
  "'": {
    advance: 0.36,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.22, -1.78], [0.18, -1.52], [0.10, -1.34]],
    ],
  },
  '&': {
    advance: 1.24,
    connectIn: false,
    connectOut: true,
    curves: [
      [[0.98, -0.14], [0.68, -0.52], [0.34, -1.14], [0.32, -1.64], [0.56, -1.80], [0.74, -1.54], [0.52, -1.08], [0.16, -0.64], [0.16, -0.14], [0.48, 0.0], [0.84, -0.24], [1.04, -0.62]],
    ],
  },
  '?': {
    advance: 0.84,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.14, -1.48], [0.34, -1.84], [0.68, -1.78], [0.76, -1.36], [0.50, -0.94], [0.38, -0.56], [0.38, -0.36]],
    ],
    extras: [
      [[0.36, -0.02], [0.39, -0.06], [0.41, -0.02]],
    ],
  },
  ':': {
    advance: 0.40,
    connectIn: false,
    connectOut: false,
    isDotOnly: true,
    curves: [
      [[0.20, -0.84], [0.23, -0.88], [0.25, -0.84]],
    ],
    extras: [
      [[0.16, -0.02], [0.19, -0.06], [0.21, -0.02]],
    ],
  },
  '/': {
    advance: 0.72,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.62, -1.78], [0.36, -0.84], [0.10, 0.14]],
    ],
  },
  '+': {
    advance: 0.86,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.44, -1.16], [0.42, -0.68], [0.40, -0.20]],
    ],
    extras: [
      [[0.12, -0.68], [0.42, -0.68], [0.74, -0.68]],
    ],
  },
  '@': {
    advance: 1.24,
    connectIn: false,
    connectOut: false,
    curves: [
      [[0.82, -0.96], [0.56, -1.04], [0.34, -0.74], [0.42, -0.34], [0.68, -0.38], [0.84, -0.86], [0.76, -0.34], [0.94, -0.36], [1.10, -0.86], [0.92, -1.48], [0.44, -1.54], [0.12, -1.04], [0.16, -0.28], [0.56, 0.02], [1.02, -0.08]],
    ],
  },
};

const ITALIC_SHEAR = 0.175;
const SPACE_ADVANCE = 0.68;

/**
 * Centripetal Catmull-Rom spline evaluation (alpha = 0.5).
 * Eliminates loops/overshoot and guarantees smooth calligraphic curves.
 */
function evalCentripetalCatmullRom(pts: Vec2[], samplesPerSpan = 16): Vec2[] {
  if (pts.length === 0) return [];
  if (pts.length === 1) return [pts[0]];
  if (pts.length === 2) {
    const out: Vec2[] = [];
    const steps = Math.max(4, Math.ceil(dist(pts[0], pts[1]) * 24));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      out.push({
        x: pts[0].x + (pts[1].x - pts[0].x) * t,
        y: pts[0].y + (pts[1].y - pts[0].y) * t,
      });
    }
    return out;
  }

  // Deduplicate near-identical consecutive points
  const clean: Vec2[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (dist(clean[clean.length - 1], pts[i]) > 1e-4) {
      clean.push(pts[i]);
    }
  }
  if (clean.length < 2) return clean;
  if (clean.length === 2) return evalCentripetalCatmullRom(clean, samplesPerSpan);

  // Reflect phantom endpoints for natural tangents
  const first: Vec2 = {
    x: 2 * clean[0].x - clean[1].x,
    y: 2 * clean[0].y - clean[1].y,
  };
  const lastIdx = clean.length - 1;
  const last: Vec2 = {
    x: 2 * clean[lastIdx].x - clean[lastIdx - 1].x,
    y: 2 * clean[lastIdx].y - clean[lastIdx - 1].y,
  };
  const extended = [first, ...clean, last];

  const out: Vec2[] = [];
  const alpha = 0.5;

  for (let i = 0; i < extended.length - 3; i++) {
    const p0 = extended[i];
    const p1 = extended[i + 1];
    const p2 = extended[i + 2];
    const p3 = extended[i + 3];

    const t0 = 0;
    const t1 = t0 + Math.pow(Math.max(1e-4, dist(p0, p1)), alpha);
    const t2 = t1 + Math.pow(Math.max(1e-4, dist(p1, p2)), alpha);
    const t3 = t2 + Math.pow(Math.max(1e-4, dist(p2, p3)), alpha);

    const spanLen = dist(p1, p2);
    const steps = Math.max(6, Math.min(28, Math.ceil(spanLen * samplesPerSpan)));

    for (let j = 0; j < steps; j++) {
      const t = t1 + ((t2 - t1) * j) / steps;
      out.push(catmullRomPoint(p0, p1, p2, p3, t0, t1, t2, t3, t));
    }
  }

  out.push(clean[clean.length - 1]);
  return out;
}

function catmullRomPoint(
  p0: Vec2,
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  t0: number,
  t1: number,
  t2: number,
  t3: number,
  t: number
): Vec2 {
  const a1x = ((t1 - t) / (t1 - t0)) * p0.x + ((t - t0) / (t1 - t0)) * p1.x;
  const a1y = ((t1 - t) / (t1 - t0)) * p0.y + ((t - t0) / (t1 - t0)) * p1.y;

  const a2x = ((t2 - t) / (t2 - t1)) * p1.x + ((t - t1) / (t2 - t1)) * p2.x;
  const a2y = ((t2 - t) / (t2 - t1)) * p1.y + ((t - t1) / (t2 - t1)) * p2.y;

  const a3x = ((t3 - t) / (t3 - t2)) * p2.x + ((t - t2) / (t3 - t2)) * p3.x;
  const a3y = ((t3 - t) / (t3 - t2)) * p2.y + ((t - t2) / (t3 - t2)) * p3.y;

  const b1x = ((t2 - t) / (t2 - t0)) * a1x + ((t - t0) / (t2 - t0)) * a2x;
  const b1y = ((t2 - t) / (t2 - t0)) * a1y + ((t - t0) / (t2 - t0)) * a2y;

  const b2x = ((t3 - t) / (t3 - t1)) * a2x + ((t - t1) / (t3 - t1)) * a3x;
  const b2y = ((t3 - t) / (t3 - t1)) * a2y + ((t - t1) / (t3 - t1)) * a3y;

  const cx = ((t2 - t) / (t2 - t1)) * b1x + ((t - t1) / (t2 - t1)) * b2x;
  const cy = ((t2 - t) / (t2 - t1)) * b1y + ((t - t1) / (t2 - t1)) * b2y;

  return { x: cx, y: cy };
}

function dist(a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.hypot(dx, dy);
}

/**
 * Resample a dense polyline at uniform arc-length intervals and compute
 * smooth tangents and calligraphic width pressure modulation.
 */
function resampleStroke(
  rawPolyline: Vec2[],
  stepLen = 0.028,
  isDot = false
): ResampledStroke {
  if (rawPolyline.length === 0) {
    return { points: [], totalLength: 0, isDot };
  }
  if (rawPolyline.length === 1) {
    const p = rawPolyline[0];
    return {
      points: [{ x: p.x, y: p.y, s: 0, u: 0, width: 1, tx: 1, ty: 0 }],
      totalLength: 0.05,
      isDot,
    };
  }

  // Build cumulative arc lengths
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < rawPolyline.length; i++) {
    total += dist(rawPolyline[i - 1], rawPolyline[i]);
    cumLen.push(total);
  }

  if (total < 1e-4) {
    const p = rawPolyline[0];
    return {
      points: [{ x: p.x, y: p.y, s: 0, u: 0, width: 1.05, tx: 1, ty: 0 }],
      totalLength: 0.06,
      isDot: true,
    };
  }

  const count = Math.max(4, Math.ceil(total / stepLen));
  const uniform: Vec2[] = [];
  let segIdx = 0;

  for (let i = 0; i <= count; i++) {
    const targetS = (total * i) / count;
    while (segIdx < cumLen.length - 2 && cumLen[segIdx + 1] < targetS) {
      segIdx++;
    }
    const s0 = cumLen[segIdx];
    const s1 = cumLen[segIdx + 1];
    const localT = s1 > s0 ? (targetS - s0) / (s1 - s0) : 0;
    const p0 = rawPolyline[segIdx];
    const p1 = rawPolyline[segIdx + 1];
    uniform.push({
      x: p0.x + (p1.x - p0.x) * localT,
      y: p0.y + (p1.y - p0.y) * localT,
    });
  }

  // Compute tangents and subtle calligraphic width profile
  const rawWidths: number[] = new Array(uniform.length);
  const tangents: Vec2[] = new Array(uniform.length);

  for (let i = 0; i < uniform.length; i++) {
    const prev = uniform[Math.max(0, i - 1)];
    const next = uniform[Math.min(uniform.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const mag = Math.hypot(dx, dy) || 1;
    const tx = dx / mag;
    const ty = dy / mag;
    tangents[i] = { x: tx, y: ty };

    if (isDot) {
      rawWidths[i] = 1.15;
    } else {
      // Gentle pointed-pen modulation: downstrokes slightly richer, upstrokes lighter
      const downBias = ty; // +1 going straight down, -1 going straight up
      const pressure = 0.98 + 0.16 * downBias;

      // Graceful calligraphic taper at entry & exit tips
      const u = i / Math.max(1, uniform.length - 1);
      const sHere = u * total;
      const taperDist = Math.min(0.32, total * 0.18);
      let taper = 1.0;
      if (sHere < taperDist) {
        const k = sHere / taperDist;
        taper = 0.42 + 0.58 * Math.sin((k * Math.PI) / 2);
      } else if (total - sHere < taperDist) {
        const k = (total - sHere) / taperDist;
        taper = 0.36 + 0.64 * Math.sin((k * Math.PI) / 2);
      }

      rawWidths[i] = pressure * taper;
    }
  }

  // Smooth the width profile slightly with a 5-tap box average so transitions are silky
  const points: SamplePoint[] = [];
  for (let i = 0; i < uniform.length; i++) {
    let wSum = 0;
    let wCount = 0;
    for (let k = -2; k <= 2; k++) {
      const idx = Math.max(0, Math.min(uniform.length - 1, i + k));
      wSum += rawWidths[idx];
      wCount++;
    }
    const u = i / Math.max(1, uniform.length - 1);
    points.push({
      x: uniform[i].x,
      y: uniform[i].y,
      s: u * total,
      u,
      width: wSum / wCount,
      tx: tangents[i].x,
      ty: tangents[i].y,
    });
  }

  return {
    points,
    totalLength: total,
    isDot,
  };
}

function applySlant(p: Pt, offsetX: number): Vec2 {
  const x = p[0] + offsetX - ITALIC_SHEAR * p[1];
  const y = p[1];
  return { x, y };
}

function isCursiveSupportedChar(ch: string): boolean {
  return ch === ' ' || Object.prototype.hasOwnProperty.call(GLYPHS, ch);
}

/**
 * Compile a Latin/ASCII cursive run starting at `startX` into smooth connected
 * single-stroke chains + accent strokes (dots & crossbars).
 */
function compileCursiveRun(
  runText: string,
  startX: number
): { segment: CursiveSegment; endX: number } {
  let cursorX = startX;
  const strokes: ResampledStroke[] = [];

  // Active continuous polyline chain (across connected cursive letters)
  let currentChain: Vec2[] = [];
  let prevConnectOut = false;
  let pendingExtras: { curves: Pt[][]; offsetX: number; isDot?: boolean }[] = [];

  const flushChain = () => {
    if (currentChain.length > 0) {
      strokes.push(resampleStroke(currentChain));
      currentChain = [];
    }
    // Emit queued dots/crossbars right after the connected word finishes
    for (const extra of pendingExtras) {
      for (const curve of extra.curves) {
        const pts = curve.map((p) => applySlant(p, extra.offsetX));
        const sampled = evalCentripetalCatmullRom(pts, 14);
        const isSmallDot =
          extra.isDot ||
          (sampled.length >= 2 &&
            dist(sampled[0], sampled[sampled.length - 1]) < 0.14 &&
            curve.length <= 3);
        strokes.push(resampleStroke(sampled, 0.028, isSmallDot));
      }
    }
    pendingExtras = [];
    prevConnectOut = false;
  };

  const chars = Array.from(runText);

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === ' ') {
      // Add a tiny trailing flourish flick at the end of a connected lowercase word
      if (currentChain.length > 2 && prevConnectOut) {
        const tail = currentChain[currentChain.length - 1];
        const flourish = evalCentripetalCatmullRom(
          [
            tail,
            { x: tail.x + 0.16, y: tail.y - 0.04 },
            { x: tail.x + 0.28, y: tail.y + 0.02 },
          ],
          12
        );
        for (let k = 1; k < flourish.length; k++) {
          currentChain.push(flourish[k]);
        }
      }
      flushChain();
      cursorX += SPACE_ADVANCE;
      continue;
    }

    const glyph = GLYPHS[ch];
    if (!glyph) {
      flushChain();
      cursorX += 0.6;
      continue;
    }

    const canLink = prevConnectOut && Boolean(glyph.connectIn);
    if (!canLink && currentChain.length > 0) {
      flushChain();
    }

    // Evaluate all sub-curves of the glyph's primary stroke
    for (let cIdx = 0; cIdx < glyph.curves.length; cIdx++) {
      const rawCurve = glyph.curves[cIdx];
      const worldPts = rawCurve.map((p) => applySlant(p, cursorX));
      const dense = evalCentripetalCatmullRom(worldPts, 16);

      if (dense.length === 0) continue;

      if (currentChain.length === 0) {
        currentChain.push(...dense);
      } else {
        const chainTail = currentChain[currentChain.length - 1];
        const nextHead = dense[0];
        const gap = dist(chainTail, nextHead);

        if (gap > 0.02) {
          // Smooth ligature bridge (e.g. from high-exit 'o', 'v', 'w', 'b' into next letter)
          const mid: Vec2 = {
            x: (chainTail.x + nextHead.x) * 0.5,
            y: (chainTail.y + nextHead.y) * 0.5 + 0.04,
          };
          const bridge = evalCentripetalCatmullRom([chainTail, mid, nextHead], 12);
          for (let k = 1; k < bridge.length; k++) {
            currentChain.push(bridge[k]);
          }
        }
        for (let k = 1; k < dense.length; k++) {
          currentChain.push(dense[k]);
        }
      }
    }

    if (glyph.extras && glyph.extras.length > 0) {
      pendingExtras.push({ curves: glyph.extras, offsetX: cursorX });
    }

    if (glyph.isDotOnly) {
      const dotStroke = resampleStroke(currentChain, 0.025, true);
      strokes.push(dotStroke);
      currentChain = [];
      prevConnectOut = false;
    } else {
      prevConnectOut = Boolean(glyph.connectOut);
    }

    // Tight natural kerning after uppercase capitals with wide right overhang (W, V, T, F, P)
    let kerning = 0;
    const nextCh = chars[i + 1];
    if (
      nextCh &&
      nextCh >= 'a' &&
      nextCh <= 'z' &&
      (ch === 'W' || ch === 'V' || ch === 'T' || ch === 'F' || ch === 'P' || ch === 'Y')
    ) {
      kerning = -0.14;
    }

    cursorX += glyph.advance + kerning;
  }

  // Final trailing flick if the string ends on a lowercase cursive word
  if (currentChain.length > 2 && prevConnectOut) {
    const tail = currentChain[currentChain.length - 1];
    const flourish = evalCentripetalCatmullRom(
      [
        tail,
        { x: tail.x + 0.18, y: tail.y - 0.06 },
        { x: tail.x + 0.34, y: tail.y - 0.02 },
      ],
      12
    );
    for (let k = 1; k < flourish.length; k++) {
      currentChain.push(flourish[k]);
    }
  }
  flushChain();

  let totalLength = 0;
  for (const s of strokes) {
    totalLength += s.totalLength;
  }

  return {
    segment: {
      kind: 'cursive',
      strokes,
      totalLength,
      xStart: startX,
      xEnd: cursorX,
    },
    endX: cursorX,
  };
}

/**
 * Estimate em-width of a CJK / non-Latin / emoji character in our unified layout space.
 */
function estimateNonLatinCharWidth(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  // Wide CJK Unified Ideographs, Hiragana, Katakana, Hangul, Fullwidth, Emoji
  if (
    (code >= 0x2e80 && code <= 0x9fff) ||
    (code >= 0xac00 && code <= 0xd7af) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xffef) ||
    code >= 0x1f300
  ) {
    return 1.52;
  }
  return 0.95;
}

/**
 * Build a complete unified layout for any greeting string (English, digits,
 * punctuation, Chinese/Japanese/Korean, emoji, or mixed text).
 */
export function buildTextLayout(rawText: string): TextLayout {
  const text = (rawText || 'Welcome').trim() || 'Welcome';
  const chars = Array.from(text);

  // Partition into contiguous runs of cursive-supported vs non-Latin glyph-runs
  const rawRuns: Array<{ kind: 'cursive' | 'glyph-run'; text: string }> = [];
  for (const ch of chars) {
    const isCursive = isCursiveSupportedChar(ch);
    const kind: 'cursive' | 'glyph-run' = isCursive ? 'cursive' : 'glyph-run';
    const last = rawRuns[rawRuns.length - 1];
    if (last && last.kind === kind) {
      last.text += ch;
    } else if (kind === 'cursive' && ch === ' ' && last && last.kind === 'glyph-run') {
      // Keep a space inside or between CJK runs cleanly
      rawRuns.push({ kind: 'cursive', text: ch });
    } else {
      rawRuns.push({ kind, text: ch });
    }
  }

  const segments: LayoutSegment[] = [];
  let cursorX = 0;
  let totalLength = 0;

  for (let i = 0; i < rawRuns.length; i++) {
    const run = rawRuns[i];
    if (run.kind === 'cursive') {
      const { segment, endX } = compileCursiveRun(run.text, cursorX);
      if (segment.strokes.length > 0 || run.text.trim().length === 0) {
        segments.push(segment);
        totalLength += segment.totalLength;
      }
      cursorX = endX;
    } else {
      // Add comfortable breathing gap if transitioning directly from cursive without space
      if (i > 0 && rawRuns[i - 1].kind === 'cursive' && !rawRuns[i - 1].text.endsWith(' ')) {
        cursorX += 0.22;
      }
      const runChars = Array.from(run.text);
      let runW = 0;
      for (const ch of runChars) {
        runW += estimateNonLatinCharWidth(ch);
      }
      const virtualLength = Math.max(1.8, runW * 2.4);
      segments.push({
        kind: 'glyph-run',
        text: run.text,
        virtualLength,
        xStart: cursorX,
        xEnd: cursorX + runW,
      });
      totalLength += virtualLength;
      cursorX += runW;
      if (
        i + 1 < rawRuns.length &&
        rawRuns[i + 1].kind === 'cursive' &&
        !rawRuns[i + 1].text.startsWith(' ')
      ) {
        cursorX += 0.22;
      }
    }
  }

  // Compute tight visual bounding box
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = -1.85;
  let maxY = 0.35;

  for (const seg of segments) {
    if (seg.kind === 'cursive') {
      for (const stroke of seg.strokes) {
        for (const p of stroke.points) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
      }
    } else {
      if (seg.xStart < minX) minX = seg.xStart;
      if (seg.xEnd > maxX) maxX = seg.xEnd;
      minY = Math.min(minY, -1.65);
      maxY = Math.max(maxY, 0.32);
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    minX = 0;
    maxX = Math.max(1, cursorX);
  }

  return {
    text,
    segments,
    totalLength: Math.max(0.1, totalLength),
    minX,
    maxX,
    minY,
    maxY,
    width: Math.max(0.5, maxX - minX),
    height: Math.max(1.2, maxY - minY),
  };
}
