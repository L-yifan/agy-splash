import type {
  AuraStyle,
  CjkFontId,
  LatinFontId,
  ResolvedSplashConfig,
  RevealStyle,
  SparkleStyle,
  SplashEngineController,
  SplashEngineOptions,
  SplashPhase,
  ThemePalette,
  TransitionStyle,
} from '../shared/types';
import { SplashAudioPlayer } from './audio';
import {
  ensureLatinFontLoaded,
  getCjkFontStack,
  getLatinFontMeta,
  injectEmbeddedFonts,
} from './fonts';
import { getThemePalette } from './themes';

// ---- Easing & Math Utilities ----

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clampDuration(ms: number | undefined): number {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return 4800;
  return Math.max(2000, Math.min(10000, ms));
}

function easeOutCubic(t: number): number {
  const k = 1 - clamp01(t);
  return 1 - k * k * k;
}

function easeInCubic(t: number): number {
  const x = clamp01(t);
  return x * x * x;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutQuart(t: number): number {
  const k = 1 - clamp01(t);
  return 1 - k * k * k * k;
}

function easeInOutQuart(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
}

function easeOutBack(t: number, s = 1.55): number {
  const x = clamp01(t) - 1;
  return 1 + (s + 1) * x * x * x + s * x * x;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface Point2D {
  x: number;
  y: number;
}

interface TipColors {
  bottom: RGB;
  right: RGB;
  top: RGB;
  left: RGB;
}

function parseHexColor(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0,
    };
  }
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0,
  };
}

function rgba(c: RGB, a: number): string {
  return `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${clamp01(a).toFixed(4)})`;
}

function sampleStops(stops: RGB[], t: number): RGB {
  if (stops.length === 0) return { r: 255, g: 255, b: 255 };
  if (stops.length === 1) return stops[0];
  const x = clamp01(t) * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(x));
  const frac = x - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  return {
    r: lerp(a.r, b.r, frac),
    g: lerp(a.g, b.g, frac),
    b: lerp(a.b, b.b, frac),
  };
}

function extractTipColors(p: ThemePalette): TipColors {
  // sparkleColors order: [0]=Bottom (Blue), [1]=Right (Red), [2]=Top (Yellow), [3]=Left (Green)
  return {
    bottom: parseHexColor(p.sparkleColors[0]),
    right: parseHexColor(p.sparkleColors[1]),
    top: parseHexColor(p.sparkleColors[2]),
    left: parseHexColor(p.sparkleColors[3]),
  };
}

// ---- Sparkle Geometry & Deterministic Stardust ----

const SPARKLE_CONCAVITY = 0.115;

const SPARK_DUST = Array.from({ length: 18 }, (_, i) => ({
  angle: (i / 18) * Math.PI * 2 + (i % 3) * 0.22,
  dist: 0.72 + (((i * 37) % 100) / 100) * 1.15,
  size: 1.1 + (i % 4) * 0.55,
  speed: 0.35 + (i % 5) * 0.14,
  phase: i * 0.73,
}));

function quadBezierPoint(p0: Point2D, p1: Point2D, p2: Point2D, t: number): Point2D {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

function traceSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  rot = 0
): void {
  const k = r * SPARKLE_CONCAVITY;
  ctx.save();
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(k, -k, r, 0);
  ctx.quadraticCurveTo(k, k, 0, r);
  ctx.quadraticCurveTo(-k, k, -r, 0);
  ctx.quadraticCurveTo(-k, -k, 0, -r);
  ctx.closePath();
  ctx.restore();
}

function drawSparkleArc(
  ctx: CanvasRenderingContext2D,
  p0: Point2D,
  ctrl: Point2D,
  p2: Point2D,
  t0: number,
  t1: number,
  c0: RGB,
  c1: RGB,
  lw: number,
  alpha: number,
  blur: number
): void {
  const a = clamp01(alpha);
  if (a <= 0.003 || t1 <= t0 + 1e-4) return;
  const steps = 22;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const pt = quadBezierPoint(p0, ctrl, p2, lerp(t0, t1, i / steps));
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  const g = ctx.createLinearGradient(p0.x, p0.y, p2.x, p2.y);
  g.addColorStop(0, rgba(c0, a));
  g.addColorStop(1, rgba(c1, a));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = g;
  ctx.lineWidth = lw;
  if (blur > 0) {
    ctx.shadowColor = rgba(
      {
        r: (c0.r + c1.r) * 0.5,
        g: (c0.g + c1.g) * 0.5,
        b: (c0.b + c1.b) * 0.5,
      },
      a * 0.72
    );
    ctx.shadowBlur = blur;
  }
  ctx.stroke();
  ctx.restore();
}

function drawSingleChromaticPortalRim(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  tipCols: TipColors,
  lw: number,
  alpha: number,
  blur: number,
  isLight: boolean,
  rot = 0
): void {
  if (alpha <= 0.003 || r <= 1) return;
  ctx.save();
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  const k = r * SPARKLE_CONCAVITY;
  const top: Point2D = { x: 0, y: -r };
  const right: Point2D = { x: r, y: 0 };
  const bottom: Point2D = { x: 0, y: r };
  const left: Point2D = { x: -r, y: 0 };

  drawSparkleArc(ctx, top, { x: k, y: -k }, right, 0, 1, tipCols.top, tipCols.right, lw, alpha, blur);
  drawSparkleArc(ctx, right, { x: k, y: k }, bottom, 0, 1, tipCols.right, tipCols.bottom, lw, alpha, blur);
  drawSparkleArc(ctx, bottom, { x: -k, y: k }, left, 0, 1, tipCols.bottom, tipCols.left, lw, alpha, blur);
  drawSparkleArc(ctx, left, { x: -k, y: -k }, top, 0, 1, tipCols.left, tipCols.top, lw, alpha, blur);

  if (!isLight) {
    traceSparkle(ctx, 0, 0, r, 0);
    ctx.strokeStyle = `rgba(255,255,255,${(alpha * 0.45).toFixed(4)})`;
    ctx.lineWidth = Math.max(0.7, lw * 0.28);
    ctx.stroke();
  }
  ctx.restore();
}

function drawOpticalSparkleAura(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  alpha: number,
  tipCols: TipColors,
  isLight: boolean,
  elapsedSec: number,
  auraStyle: AuraStyle
): void {
  if (alpha <= 0.003 || r <= 1 || isLight) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const breath = 0.94 + Math.sin(elapsedSec * 3.2) * 0.06;

  if (auraStyle === 'minimal-rim') {
    const poles = [
      { x: cx, y: cy - r * 0.82, col: tipCols.top, rad: r * 0.72, a: 0.16 },
      { x: cx + r * 0.82, y: cy, col: tipCols.right, rad: r * 0.72, a: 0.15 },
      { x: cx, y: cy + r * 0.82, col: tipCols.bottom, rad: r * 0.76, a: 0.17 },
      { x: cx - r * 0.82, y: cy, col: tipCols.left, rad: r * 0.72, a: 0.15 },
    ];
    for (const p of poles) {
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.rad * breath);
      g.addColorStop(0, rgba(p.col, alpha * p.a));
      g.addColorStop(0.5, rgba(p.col, alpha * p.a * 0.35));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.rad * breath, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // 4-pole directional chromatic scattering — each tip casts its own hue outward
    const poles = [
      { x: cx, y: cy - r * 0.76, rx: r * 0.65, ry: r * 1.12, col: tipCols.top, a: 0.24 },
      { x: cx + r * 0.76, y: cy, rx: r * 1.12, ry: r * 0.65, col: tipCols.right, a: 0.22 },
      { x: cx, y: cy + r * 0.76, rx: r * 0.68, ry: r * 1.15, col: tipCols.bottom, a: 0.25 },
      { x: cx - r * 0.76, y: cy, rx: r * 1.12, ry: r * 0.65, col: tipCols.left, a: 0.22 },
    ];
    for (const p of poles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.rx * breath, p.ry * breath);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, rgba(p.col, alpha * p.a));
      g.addColorStop(0.38, rgba(p.col, alpha * p.a * 0.42));
      g.addColorStop(0.75, rgba(p.col, alpha * p.a * 0.08));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const coreG = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.72);
    coreG.addColorStop(0, `rgba(255,255,255,${(alpha * 0.16).toFixed(4)})`);
    coreG.addColorStop(0.55, `rgba(235,245,255,${(alpha * 0.04).toFixed(4)})`);
    coreG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = coreG;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.fill();

    if (auraStyle === 'quad-flare') {
      const rayLen = r * (2.05 + Math.sin(elapsedSec * 2.6) * 0.08);
      const drawRay = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        colA: RGB,
        colB: RGB,
        thickness: number,
        rayAlpha: number
      ) => {
        const g = ctx.createLinearGradient(x1, y1, x2, y2);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.28, rgba(colA, rayAlpha * 0.35));
        g.addColorStop(0.5, `rgba(255,255,255,${(rayAlpha * 0.85).toFixed(4)})`);
        g.addColorStop(0.72, rgba(colB, rayAlpha * 0.35));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = thickness;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      };

      drawRay(cx - rayLen, cy, cx + rayLen, cy, tipCols.left, tipCols.right, 1.35, alpha * 0.62);
      drawRay(cx - rayLen * 0.65, cy, cx + rayLen * 0.65, cy, tipCols.left, tipCols.right, 3.6, alpha * 0.16);
      drawRay(cx, cy - rayLen, cx, cy + rayLen, tipCols.top, tipCols.bottom, 1.35, alpha * 0.62);
      drawRay(cx, cy - rayLen * 0.65, cx, cy + rayLen * 0.65, tipCols.top, tipCols.bottom, 3.6, alpha * 0.16);
    }
  }

  ctx.restore();
}

function drawSparkleBody(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fillAlpha: number,
  style: SparkleStyle,
  tipCols: TipColors,
  isLight: boolean,
  elapsedSec: number,
  rot = 0,
  coreHoleR = 0
): void {
  if (fillAlpha <= 0.003 || r <= 1) return;

  ctx.save();
  traceSparkle(ctx, cx, cy, r, rot);
  ctx.clip();

  if (style === 'prism') {
    const bg = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    bg.addColorStop(0, rgba(tipCols.top, fillAlpha * 0.96));
    bg.addColorStop(0.35, rgba(tipCols.right, fillAlpha * 0.94));
    bg.addColorStop(0.68, rgba(tipCols.bottom, fillAlpha * 0.96));
    bg.addColorStop(1, rgba(tipCols.left, fillAlpha * 0.96));
    ctx.fillStyle = bg;
    ctx.fillRect(cx - r - 4, cy - r - 4, r * 2 + 8, r * 2 + 8);

    const facet = ctx.createLinearGradient(cx - r * 0.7, cy + r * 0.7, cx + r * 0.7, cy - r * 0.7);
    facet.addColorStop(0, rgba(tipCols.left, fillAlpha * 0.6));
    facet.addColorStop(0.46, `rgba(255,255,255,${(fillAlpha * 0.58).toFixed(4)})`);
    facet.addColorStop(0.54, `rgba(255,255,255,${(fillAlpha * 0.12).toFixed(4)})`);
    facet.addColorStop(1, rgba(tipCols.top, fillAlpha * 0.45));
    ctx.fillStyle = facet;
    ctx.fillRect(cx - r - 4, cy - r - 4, r * 2 + 8, r * 2 + 8);

    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.55);
    core.addColorStop(0, `rgba(255,255,255,${(fillAlpha * 0.62).toFixed(4)})`);
    core.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = core;
    ctx.fillRect(cx - r - 4, cy - r - 4, r * 2 + 8, r * 2 + 8);
  } else if (style === 'classic') {
    const baseG = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.05);
    baseG.addColorStop(
      0,
      isLight
        ? rgba(tipCols.bottom, fillAlpha * 0.9)
        : `rgba(195,228,255,${(fillAlpha * 0.92).toFixed(4)})`
    );
    baseG.addColorStop(1, rgba(tipCols.bottom, fillAlpha * 0.3));
    ctx.fillStyle = baseG;
    ctx.fillRect(cx - r - 4, cy - r - 4, r * 2 + 8, r * 2 + 8);

    const tips = [
      { x: cx, y: cy - r * 0.76, c: tipCols.top },
      { x: cx + r * 0.76, y: cy, c: tipCols.right },
      { x: cx, y: cy + r * 0.76, c: tipCols.bottom },
      { x: cx - r * 0.76, y: cy, c: tipCols.left },
    ];
    for (const t of tips) {
      const g = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, r * 1.2);
      g.addColorStop(0, rgba(t.c, fillAlpha));
      g.addColorStop(0.52, rgba(t.c, fillAlpha * 0.72));
      g.addColorStop(1, rgba(t.c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(cx - r - 4, cy - r - 4, r * 2 + 8, r * 2 + 8);
    }
  } else {
    // 'aurora': Living 4-color liquid-glass sparkle with pearlescent core
    const baseG = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.05);
    baseG.addColorStop(
      0,
      isLight
        ? `rgba(255,255,255,${(fillAlpha * 0.96).toFixed(4)})`
        : `rgba(248,252,255,${(fillAlpha * 0.96).toFixed(4)})`
    );
    baseG.addColorStop(0.45, rgba(tipCols.bottom, fillAlpha * 0.72));
    baseG.addColorStop(1, rgba(tipCols.bottom, fillAlpha * 0.3));
    ctx.fillStyle = baseG;
    ctx.fillRect(cx - r - 4, cy - r - 4, r * 2 + 8, r * 2 + 8);

    const drift = elapsedSec * 1.1;
    const poles = [
      { a: -Math.PI / 2 + Math.sin(drift) * 0.18, col: tipCols.top, rad: 1.18 },
      { a: 0 + Math.cos(drift * 0.9) * 0.18, col: tipCols.right, rad: 1.16 },
      { a: Math.PI / 2 + Math.sin(drift * 1.05 + 1.2) * 0.18, col: tipCols.bottom, rad: 1.2 },
      { a: Math.PI + Math.cos(drift * 0.85 + 2.1) * 0.18, col: tipCols.left, rad: 1.16 },
    ];
    for (const p of poles) {
      const px = cx + Math.cos(p.a + rot) * r * 0.72;
      const py = cy + Math.sin(p.a + rot) * r * 0.72;
      const g = ctx.createRadialGradient(px, py, 0, px, py, r * p.rad);
      g.addColorStop(0, rgba(p.col, fillAlpha));
      g.addColorStop(0.5, rgba(p.col, fillAlpha * 0.72));
      g.addColorStop(1, rgba(p.col, 0));
      ctx.fillStyle = g;
      ctx.fillRect(cx - r - 4, cy - r - 4, r * 2 + 8, r * 2 + 8);
    }

    const pear = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.44);
    pear.addColorStop(0, `rgba(255,255,255,${(fillAlpha * (isLight ? 0.55 : 0.48)).toFixed(4)})`);
    pear.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = pear;
    ctx.fillRect(cx - r - 4, cy - r - 4, r * 2 + 8, r * 2 + 8);
  }

  if (coreHoleR > 0.5) {
    ctx.globalCompositeOperation = 'destination-out';
    traceSparkle(ctx, cx, cy, coreHoleR, rot);
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.fill();
  }

  ctx.restore();

  if (style !== 'classic' && coreHoleR < r * 0.85) {
    ctx.save();
    traceSparkle(ctx, cx, cy, r, rot);
    ctx.strokeStyle = `rgba(255,255,255,${(
      fillAlpha * (style === 'prism' ? 0.55 : isLight ? 0.4 : 0.28)
    ).toFixed(4)})`;
    ctx.lineWidth = style === 'prism' ? 1.5 : 1.0;
    ctx.stroke();
    ctx.restore();
  }
}

// ---- Ink Analysis Cache Types ----

interface InkToken {
  kind: 'latin' | 'cjk' | 'space';
  text: string;
}

interface RenderedUnit {
  kind: 'latin' | 'cjk';
  text: string;
  x: number;
  width: number;
  exitPt: Point2D;
  entryPt: Point2D;
  precededBySpace: boolean;
}

interface InkCache {
  width: number;
  height: number;
  leftX: number;
  rightX: number;
  fontSize: number;
  baselineY: number;
  ribbonW: number;
  smoothY: Float32Array;
  endPt: Point2D;
  italicRad: number;
}

const isCjkChar = (ch: string): boolean => /[\u2E80-\u9FFF\uF900-\uFAFF]/.test(ch);

function tokenizeGreeting(rawText: string): InkToken[] {
  const text = (rawText || 'Welcome').trim() || 'Welcome';
  const tokens: InkToken[] = [];
  let buf = '';

  const flushLatin = () => {
    if (buf) {
      tokens.push({ kind: 'latin', text: buf });
      buf = '';
    }
  };

  for (const ch of Array.from(text)) {
    if (/\s/.test(ch)) {
      flushLatin();
      if (tokens.length > 0 && tokens[tokens.length - 1].kind !== 'space') {
        tokens.push({ kind: 'space', text: ' ' });
      }
    } else if (isCjkChar(ch)) {
      flushLatin();
      tokens.push({ kind: 'cjk', text: ch });
    } else {
      buf += ch;
    }
  }
  flushLatin();
  return tokens;
}

// ---- Preview Mode Mock Workspace Backdrop ----

function createPreviewBackdropElement(isLight: boolean, greetingName: string): HTMLDivElement {
  const el = document.createElement('div');
  el.setAttribute('data-agy-preview-backdrop', 'true');
  el.style.cssText = [
    'position:absolute',
    'inset:0',
    'pointer-events:none',
    'overflow:hidden',
    'display:flex',
    'flex-direction:column',
    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
    'user-select:none',
    'transform-origin:center center',
    'z-index:0',
  ].join(';');

  updatePreviewBackdropContent(el, isLight, greetingName);
  return el;
}

function updatePreviewBackdropContent(
  el: HTMLDivElement,
  isLight: boolean,
  resolvedText: string
): void {
  const bg = isLight ? '#F5F6FA' : '#0B0E14';
  const sidebarBg = isLight ? '#EBEEF5' : '#080B10';
  const cardBg = isLight ? 'rgba(255,255,255,0.9)' : 'rgba(22,27,37,0.88)';
  const border = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)';
  const textMain = isLight ? '#18181B' : '#F3F4F6';
  const textMuted = isLight ? '#64748B' : '#8B95A7';
  const accentGlow = isLight
    ? 'radial-gradient(circle at 20% 85%, rgba(66,133,244,0.14), transparent 55%)'
    : 'radial-gradient(circle at 22% 88%, rgba(56,189,248,0.16), transparent 52%), radial-gradient(circle at 80% 18%, rgba(129,140,248,0.14), transparent 50%)';

  const namePart = (resolvedText.split(/\s+/).slice(1).join(' ') || resolvedText || 'Antigravity')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  el.style.background = `${accentGlow}, ${bg}`;
  el.style.color = textMain;

  let cells = '';
  const cellCols = isLight
    ? ['#E2E8F0', '#BFDBFE', '#60A5FA', '#3B82F6', '#1D4ED8']
    : ['#161B26', '#173459', '#1D4E89', '#2E78D2', '#60A5FA'];
  for (let i = 0; i < 65; i++) {
    const lvl = (i * 17 + 7) % 5;
    cells += `<span style="width:7px;height:7px;border-radius:2px;background:${cellCols[lvl]};display:inline-block;"></span>`;
  }

  el.innerHTML = `
    <div style="height:28px;display:flex;align-items:center;justify-content:space-between;padding:0 12px;border-bottom:1px solid ${border};font-size:11px;color:${textMuted};">
      <div style="display:flex;gap:6px;align-items:center;">
        <span style="width:9px;height:9px;border-radius:50%;background:#FF5F56;display:inline-block;"></span>
        <span style="width:9px;height:9px;border-radius:50%;background:#FFBD2E;display:inline-block;"></span>
        <span style="width:9px;height:9px;border-radius:50%;background:#27C93F;display:inline-block;"></span>
        <span style="margin-left:8px;font-weight:500;color:${textMain};opacity:0.85;">Antigravity 2.0</span>
      </div>
      <span>Ready · Gemini 4</span>
    </div>
    <div style="flex:1;display:flex;min-height:0;">
      <div style="width:166px;background:${sidebarBg};border-right:1px solid ${border};padding:14px 12px;display:flex;flex-direction:column;gap:8px;font-size:11px;color:${textMuted};">
        <div style="padding:6px 8px;border-radius:7px;background:${cardBg};color:${textMain};font-weight:500;">+ 新建对话</div>
        <div style="padding:4px 8px;">项目 · agy-init</div>
        <div style="padding:4px 8px;">插件 · AGY Splash</div>
        <div style="padding:4px 8px;">定时任务</div>
      </div>
      <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:22px;gap:14px;">
        <div style="font-size:19px;font-weight:600;letter-spacing:-0.01em;">接下来做什么，${namePart}？</div>
        <div style="width:min(440px,88%);background:${cardBg};border:1px solid ${border};border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:10px;">
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:11px;">
            <div><div style="color:${textMuted};font-size:10px;">Conversations</div><div style="font-weight:600;font-size:14px;">298</div></div>
            <div><div style="color:${textMuted};font-size:10px;">Active Days</div><div style="font-weight:600;font-size:14px;">42</div></div>
            <div><div style="color:${textMuted};font-size:10px;">Lines Shipped</div><div style="font-weight:600;font-size:14px;">82.4k</div></div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(13,1fr);gap:3px;">${cells}</div>
        </div>
        <div style="width:min(440px,88%);height:36px;border-radius:10px;border:1px solid ${border};background:${cardBg};display:flex;align-items:center;padding:0 12px;font-size:11px;color:${textMuted};">
          向 Antigravity 提问，或输入 / 调用工作流...
        </div>
      </div>
    </div>
  `;
}

// ---- Core Splash Engine Implementation ----

export function createSplashEngine(options: SplashEngineOptions): SplashEngineController {
  const { container, previewMode = false, onPhaseChange, onComplete } = options;

  injectEmbeddedFonts();

  let config: ResolvedSplashConfig = { ...options.config };
  let palette: ThemePalette = getThemePalette(config.theme);
  let gradientRGBs: RGB[] = palette.gradientStops.map(parseHexColor);
  let tipColors: TipColors = extractTipColors(palette);
  let bgRGB: RGB = parseHexColor(palette.bg);
  let durationMs = clampDuration(config.durationMs);

  let latinFontId: LatinFontId = config.latinFont ?? 'sacramento';
  let cjkFontId: CjkFontId = config.cjkFont ?? 'fzshuti';
  let wordConnect = config.wordConnect ?? true;
  let cjkConnect = config.cjkConnect ?? true;
  let transitionStyle: TransitionStyle = config.transitionStyle ?? 'ribbon';
  let sparkleStyle: SparkleStyle = config.sparkleStyle ?? 'aurora';
  let auraStyle: AuraStyle = config.auraStyle ?? 'quad-pure';
  let revealStyle: RevealStyle = config.revealStyle ?? 'crystal-single';

  const audio = new SplashAudioPlayer();

  const prevPosition = container.style.position;
  if (!prevPosition || prevPosition === 'static') {
    container.style.position = 'relative';
  }

  let previewBackdrop: HTMLDivElement | null = null;
  if (previewMode) {
    previewBackdrop = createPreviewBackdropElement(palette.isLight, config.resolvedText);
    container.appendChild(previewBackdrop);
  }

  const canvas = document.createElement('canvas');
  canvas.style.cssText = [
    'position:absolute',
    'inset:0',
    'width:100%',
    'height:100%',
    'display:block',
    'z-index:1',
    'background:transparent',
  ].join(';');
  container.appendChild(canvas);

  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context for splash engine.');
  }

  // Offscreen canvases for Stage 1 real-font ink analysis & Stage 3 portal masking
  const maskCanvas = document.createElement('canvas');
  const maskCtx = maskCanvas.getContext('2d');
  const fontAlphaCanvas = document.createElement('canvas');
  const fontAlphaCtx = fontAlphaCanvas.getContext('2d', { willReadFrequently: true });
  const unitScanCanvas = document.createElement('canvas');
  const unitScanCtx = unitScanCanvas.getContext('2d', { willReadFrequently: true });
  const textRevealCanvas = document.createElement('canvas');
  const textRevealCtx = textRevealCanvas.getContext('2d');
  const brushMatteCanvas = document.createElement('canvas');
  const brushMatteCtx = brushMatteCanvas.getContext('2d');

  if (!maskCtx || !fontAlphaCtx || !unitScanCtx || !textRevealCtx || !brushMatteCtx) {
    throw new Error('Unable to acquire offscreen 2D canvas contexts for splash engine.');
  }

  let width = 0;
  let height = 0;
  let dpr = 1;
  let inkCache: InkCache | null = null;

  let rafId: number | null = null;
  let startTime = 0;
  let running = false;
  let readyToAnimate = false;
  let destroyed = false;
  let playbackToken = 0;
  let currentPhase: SplashPhase | null = null;

  // Skip fade-out state
  let skipping = false;
  let skipStartTime = 0;
  const skipFadeDurationMs = 220;
  let skipFreezeProgress = 0;

  function applyConfig(nextConfig: ResolvedSplashConfig): void {
    const needsInkRebuild =
      nextConfig.resolvedText !== config.resolvedText ||
      (nextConfig.latinFont ?? 'sacramento') !== latinFontId ||
      (nextConfig.cjkFont ?? 'fzshuti') !== cjkFontId ||
      (nextConfig.wordConnect ?? true) !== wordConnect ||
      (nextConfig.cjkConnect ?? true) !== cjkConnect;

    config = { ...nextConfig };
    palette = getThemePalette(config.theme);
    gradientRGBs = palette.gradientStops.map(parseHexColor);
    tipColors = extractTipColors(palette);
    bgRGB = parseHexColor(palette.bg);
    durationMs = clampDuration(config.durationMs);

    latinFontId = config.latinFont ?? 'sacramento';
    cjkFontId = config.cjkFont ?? 'fzshuti';
    wordConnect = config.wordConnect ?? true;
    cjkConnect = config.cjkConnect ?? true;
    transitionStyle = config.transitionStyle ?? 'ribbon';
    sparkleStyle = config.sparkleStyle ?? 'aurora';
    auraStyle = config.auraStyle ?? 'quad-pure';
    revealStyle = config.revealStyle ?? 'crystal-single';

    if (previewBackdrop) {
      updatePreviewBackdropContent(previewBackdrop, palette.isLight, config.resolvedText);
    }

    if (needsInkRebuild) {
      inkCache = null;
    }
  }

  function rebuildInkCache(): void {
    const cw = Math.max(1, Math.round(width));
    const ch = Math.max(1, Math.round(height));
    const meta = getLatinFontMeta(latinFontId);
    const cnFontStack = getCjkFontStack(cjkFontId);
    const tokens = tokenizeGreeting(config.resolvedText);

    fontAlphaCanvas.width = cw;
    fontAlphaCanvas.height = ch;
    unitScanCanvas.width = cw;
    unitScanCanvas.height = ch;
    textRevealCanvas.width = Math.max(1, Math.round(cw * dpr));
    textRevealCanvas.height = Math.max(1, Math.round(ch * dpr));
    brushMatteCanvas.width = Math.max(1, Math.round(cw * dpr));
    brushMatteCanvas.height = Math.max(1, Math.round(ch * dpr));

    fontAlphaCtx!.clearRect(0, 0, cw, ch);

    const hasCJK = tokens.some((t) => t.kind === 'cjk');
    let fontSize =
      Math.min(ch * 0.27, 136) *
      (hasCJK ? Math.min(meta.sizeFactor, 1.06) : meta.sizeFactor);
    const cjkScale = 0.8;
    const cjkSkew = -0.14;
    const cjkKerningRatio = -0.02;

    const makeLatinFont = (sz: number) => `400 ${sz.toFixed(1)}px "${meta.family}", cursive`;
    const makeCjkFont = (sz: number) => `400 ${(sz * cjkScale).toFixed(1)}px ${cnFontStack}`;
    const gapRatio = wordConnect ? 0.3 : 0.28;

    const measureTokens = (sz: number): number => {
      let total = 0;
      for (let i = 0; i < tokens.length; i++) {
        const tk = tokens[i];
        if (tk.kind === 'space') {
          total += sz * gapRatio;
        } else if (tk.kind === 'latin') {
          fontAlphaCtx!.font = makeLatinFont(sz);
          total += fontAlphaCtx!.measureText(tk.text).width;
        } else {
          fontAlphaCtx!.font = makeCjkFont(sz);
          const w = fontAlphaCtx!.measureText(tk.text).width;
          const nextIsCjk = i + 1 < tokens.length && tokens[i + 1].kind === 'cjk';
          total += w + (nextIsCjk ? sz * cjkKerningRatio : 0);
        }
      }
      return total;
    };

    let totalW = measureTokens(fontSize);
    const maxW = cw * 0.8;
    if (totalW > maxW && totalW > 0) {
      fontSize = fontSize * (maxW / totalW);
      totalW = measureTokens(fontSize);
    }

    const baselineY = ch * 0.5 + fontSize * meta.yBias;
    const startX = (cw - totalW) * 0.5;
    const spacePx = fontSize * gapRatio;

    // Render each unit in isolation so pixel exit/entry anchors are never contaminated by neighbors
    const drawAndScanUnit = (tk: { kind: 'latin' | 'cjk'; text: string }, xPos: number, wWidth: number) => {
      const uctx = unitScanCtx!;
      uctx.clearRect(0, 0, cw, ch);
      uctx.fillStyle = '#ffffff';
      uctx.textBaseline = 'alphabetic';
      uctx.textAlign = 'left';

      if (tk.kind === 'latin') {
        uctx.font = makeLatinFont(fontSize);
        uctx.fillText(tk.text, xPos, baselineY);
      } else {
        const cjkBaseY = baselineY - fontSize * 0.04;
        uctx.save();
        uctx.font = makeCjkFont(fontSize);
        uctx.translate(xPos, cjkBaseY);
        uctx.transform(1, 0, cjkSkew, 1, 0, 0);
        uctx.fillText(tk.text, 0, 0);
        uctx.restore();
      }

      fontAlphaCtx!.drawImage(unitScanCanvas, 0, 0);

      const pad = Math.ceil(fontSize * 0.45);
      const bx = Math.max(0, Math.floor(xPos - pad));
      const bw = Math.min(cw - bx, Math.ceil(wWidth + pad * 2));
      const by = Math.max(0, Math.floor(baselineY - fontSize * 1.15));
      const bh = Math.min(ch - by, Math.ceil(fontSize * 1.75));

      let exitPt: Point2D = { x: xPos + wWidth * 0.92, y: baselineY - fontSize * 0.12 };
      let entryPt: Point2D = { x: xPos + wWidth * 0.08, y: baselineY - fontSize * 0.24 };

      if (bw > 4 && bh > 4) {
        const img = uctx.getImageData(bx, by, bw, bh).data;
        const yExitMin = Math.max(
          0,
          Math.floor(baselineY - fontSize * (tk.kind === 'cjk' ? 0.62 : 0.44) - by)
        );
        const yExitMax = Math.min(bh - 1, Math.floor(baselineY + fontSize * 0.14 - by));
        const yEntryMin = Math.max(0, Math.floor(baselineY - fontSize * 0.72 - by));
        const yEntryMax = Math.min(bh - 1, Math.floor(baselineY + fontSize * 0.1 - by));

        let rx = -1;
        let rySum = 0;
        let rCnt = 0;
        for (let lx = bw - 1; lx >= 0; lx--) {
          let hit = false;
          for (let ly = yExitMin; ly <= yExitMax; ly++) {
            if (img[(ly * bw + lx) * 4 + 3] > 110) {
              rx = bx + lx;
              rySum += by + ly;
              rCnt++;
              hit = true;
            }
          }
          if (hit) break;
        }
        if (rx >= 0 && rCnt > 0) {
          exitPt = { x: rx - 1, y: rySum / rCnt };
        }

        let lxFound = -1;
        let lySum = 0;
        let lCnt = 0;
        for (let lx = 0; lx < bw; lx++) {
          let hit = false;
          for (let ly = yEntryMin; ly <= yEntryMax; ly++) {
            if (img[(ly * bw + lx) * 4 + 3] > 110) {
              lxFound = bx + lx;
              lySum += by + ly;
              lCnt++;
              hit = true;
            }
          }
          if (hit) break;
        }
        if (lxFound >= 0 && lCnt > 0) {
          entryPt = { x: lxFound + 1, y: lySum / lCnt };
        }
      }

      return { kind: tk.kind, text: tk.text, x: xPos, width: wWidth, exitPt, entryPt };
    };

    const renderedUnits: RenderedUnit[] = [];
    let xCur = startX;
    let hadSpaceBeforeNext = false;

    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      if (tk.kind === 'space') {
        xCur += spacePx;
        hadSpaceBeforeNext = true;
        continue;
      }
      fontAlphaCtx!.font = tk.kind === 'latin' ? makeLatinFont(fontSize) : makeCjkFont(fontSize);
      const wWidth = fontAlphaCtx!.measureText(tk.text).width;
      const info = drawAndScanUnit({ kind: tk.kind, text: tk.text }, xCur, wWidth);
      renderedUnits.push({ ...info, precededBySpace: hadSpaceBeforeNext });
      hadSpaceBeforeNext = false;

      const nextIsCjk = tk.kind === 'cjk' && i + 1 < tokens.length && tokens[i + 1].kind === 'cjk';
      xCur += wWidth + (nextIsCjk ? fontSize * cjkKerningRatio : 0);
    }

    const drawSilkConnector = (
      p0: Point2D,
      p3: Point2D,
      baseRibbonW: number,
      isCjkThread: boolean
    ) => {
      const span = Math.max(8, p3.x - p0.x);
      fontAlphaCtx!.save();
      fontAlphaCtx!.strokeStyle = '#ffffff';
      fontAlphaCtx!.lineCap = 'round';
      fontAlphaCtx!.lineJoin = 'round';

      let p1: Point2D;
      let p2: Point2D;
      if (isCjkThread) {
        const midY = (p0.y + p3.y) * 0.5;
        const arcLift = Math.min(fontSize * 0.11, span * 0.35);
        p1 = { x: p0.x + span * 0.36, y: p0.y + arcLift * 0.55 };
        p2 = { x: p3.x - span * 0.32, y: lerp(midY, p3.y, 0.55) - arcLift * 0.35 };
      } else {
        const dip = fontSize * 0.14;
        p1 = { x: p0.x + span * 0.34, y: Math.max(p0.y, baselineY) + dip * 0.85 };
        p2 = { x: p3.x - span * 0.28, y: lerp(baselineY + dip * 0.35, p3.y, 0.58) };
      }

      const steps = 28;
      const evalC = (t: number): Point2D => {
        const u = 1 - t;
        return {
          x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
          y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
        };
      };

      for (let s = 0; s < steps; s++) {
        const tA = s / steps;
        const tB = (s + 1) / steps;
        const a = evalC(tA);
        const b = evalC(tB);
        const midT = (tA + tB) * 0.5;
        const edgeFactor = Math.pow(Math.abs(midT - 0.5) * 2, 1.35);
        const w = isCjkThread
          ? baseRibbonW * (0.44 + 0.44 * edgeFactor)
          : baseRibbonW * (0.72 + 0.3 * edgeFactor);
        fontAlphaCtx!.beginPath();
        fontAlphaCtx!.moveTo(a.x, a.y);
        fontAlphaCtx!.lineTo(b.x, b.y);
        fontAlphaCtx!.lineWidth = Math.max(1.5, w);
        fontAlphaCtx!.stroke();
      }
      fontAlphaCtx!.restore();
    };

    const ribbonW = Math.max(2.2, fontSize * meta.ribbonWidthRatio);
    for (let i = 0; i < renderedUnits.length - 1; i++) {
      const prev = renderedUnits[i];
      const next = renderedUnits[i + 1];
      const isCjkPair = prev.kind === 'cjk' && next.kind === 'cjk' && !next.precededBySpace;

      if (isCjkPair && cjkConnect) {
        drawSilkConnector(prev.exitPt, next.entryPt, ribbonW, true);
      } else if (next.precededBySpace && wordConnect) {
        drawSilkConnector(prev.exitPt, next.entryPt, ribbonW, false);
      } else if (!next.precededBySpace && prev.kind !== next.kind && wordConnect) {
        drawSilkConnector(prev.exitPt, next.entryPt, ribbonW, true);
      }
    }

    // Column-by-column ink centerline extraction for organic pen-tip spark tracking
    const fullImg = fontAlphaCtx!.getImageData(0, 0, cw, ch).data;
    let leftX = cw;
    let rightX = 0;
    const rawY = new Float32Array(cw);
    const hasInk = new Uint8Array(cw);

    for (let x = 0; x < cw; x++) {
      let ySum = 0;
      let wSum = 0;
      for (let y = 0; y < ch; y++) {
        const a = fullImg[(y * cw + x) * 4 + 3];
        if (a > 45) {
          ySum += y * a;
          wSum += a;
        }
      }
      if (wSum > 0) {
        if (x < leftX) leftX = x;
        if (x > rightX) rightX = x;
        rawY[x] = ySum / wSum;
        hasInk[x] = 1;
      }
    }

    if (leftX >= rightX) {
      leftX = Math.floor(cw * 0.25);
      rightX = Math.floor(cw * 0.75);
    }

    const filledY = new Float32Array(cw);
    let lastValid = baselineY - fontSize * 0.22;
    for (let x = 0; x < cw; x++) {
      if (hasInk[x]) lastValid = rawY[x];
      filledY[x] = lastValid;
    }

    const smoothY = new Float32Array(cw);
    const radius = Math.max(4, Math.round(fontSize * 0.08));
    for (let x = 0; x < cw; x++) {
      let sum = 0;
      let cnt = 0;
      for (let k = -radius; k <= radius; k++) {
        const ix = Math.max(leftX, Math.min(rightX, x + k));
        sum += filledY[ix];
        cnt++;
      }
      smoothY[x] = sum / cnt;
    }

    const lastUnit = renderedUnits[renderedUnits.length - 1];
    const endPt = lastUnit ? lastUnit.exitPt : { x: rightX, y: baselineY - fontSize * 0.1 };

    inkCache = {
      width: cw,
      height: ch,
      leftX,
      rightX,
      fontSize,
      baselineY,
      ribbonW,
      smoothY,
      endPt,
      italicRad: (meta.italicDeg * Math.PI) / 180,
    };
  }

  function resize(): void {
    if (destroyed) return;
    const rect = container.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || window.innerWidth || 800));
    const cssH = Math.max(1, Math.round(rect.height || window.innerHeight || 500));
    const nextDpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    if (
      cssW !== width ||
      cssH !== height ||
      nextDpr !== dpr ||
      canvas.width !== Math.round(cssW * nextDpr)
    ) {
      width = cssW;
      height = cssH;
      dpr = nextDpr;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      maskCanvas.width = canvas.width;
      maskCanvas.height = canvas.height;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      inkCache = null;
    }
  }

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(container);
  }
  const onWindowResize = () => resize();
  window.addEventListener('resize', onWindowResize);
  resize();

  function setPhase(next: SplashPhase): void {
    if (currentPhase !== next) {
      currentPhase = next;
      onPhaseChange?.(next);
    }
  }

  // ---- Stage 1 + Stage 1 -> 2 Rendering ----

  function renderStage1RealFont(p: number): void {
    const drawEndP = 0.4;
    const holdEndP = 0.44;
    const transEndP = 0.56;
    if (p >= transEndP) return;

    if (!inkCache || inkCache.width !== width || inkCache.height !== height) {
      rebuildInkCache();
    }
    if (!inkCache) return;

    const { leftX, rightX, fontSize, ribbonW, smoothY, endPt, italicRad } = inkCache;
    const textSpan = Math.max(20, rightX - leftX);
    const cx = width * 0.5;
    const cy = height * 0.5;
    const baseR = Math.max(46, Math.min(width, height) * 0.175);

    const drawT = clamp01((p - 0.02) / (drawEndP - 0.02));
    const writeProg =
      drawT < 0.08
        ? easeInOutCubic(drawT / 0.08) * 0.065
        : drawT > 0.92
          ? 0.935 + easeOutCubic((drawT - 0.92) / 0.08) * 0.065
          : 0.065 + ((drawT - 0.08) / 0.84) * 0.87;

    const transT = clamp01((p - holdEndP) / (transEndP - holdEndP));

    let headTrim = 0;
    let textAlpha = 1;
    let morphAmount = 0;

    if (transT > 0) {
      if (transitionStyle === 'morph') {
        morphAmount = easeInOutCubic(clamp01(transT / 0.86));
        textAlpha = 1 - easeInCubic(clamp01((transT - 0.74) / 0.26));
      } else if (transitionStyle === 'wings') {
        headTrim = easeInCubic(clamp01(transT / 0.65)) * 0.75;
        textAlpha = 1 - easeInOutCubic(clamp01((transT - 0.22) / 0.52));
      } else {
        headTrim = easeInOutCubic(clamp01(transT / 0.8));
        textAlpha = 1 - easeInCubic(clamp01((transT - 0.72) / 0.28));
      }
    }

    const startPx = leftX - fontSize * 0.15 + headTrim * (textSpan + fontSize * 0.32);
    const endPx = leftX - fontSize * 0.15 + writeProg * (textSpan + fontSize * 0.32);

    if (endPx > startPx + 1 && textAlpha > 0.005) {
      // 1) Angled calligraphic feather matte
      const mctx = brushMatteCtx!;
      mctx.save();
      mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      mctx.clearRect(0, 0, width, height);

      const feather = Math.max(12, fontSize * 0.18);
      const tiltDx = Math.tan(italicRad) * fontSize * 0.85;
      const yTop = inkCache.baselineY - fontSize * 1.25;
      const yBot = inkCache.baselineY + fontSize * 0.75;

      mctx.beginPath();
      mctx.moveTo(startPx + tiltDx, yTop);
      mctx.lineTo(endPx + tiltDx, yTop);
      mctx.lineTo(endPx - tiltDx, yBot);
      mctx.lineTo(startPx - tiltDx, yBot);
      mctx.closePath();

      const maskGrad = mctx.createLinearGradient(startPx - feather, 0, endPx + feather * 0.5, 0);
      const totalBand = Math.max(1, endPx + feather * 0.5 - (startPx - feather));
      const leftSoft = clamp01(feather / totalBand);
      const rightSoft = clamp01(1 - (feather * 0.75) / totalBand);
      if (headTrim > 0.001) {
        maskGrad.addColorStop(0, 'rgba(255,255,255,0)');
        maskGrad.addColorStop(Math.min(0.45, leftSoft), 'rgba(255,255,255,1)');
      } else {
        maskGrad.addColorStop(0, 'rgba(255,255,255,1)');
      }
      if (writeProg < 0.995) {
        maskGrad.addColorStop(Math.max(0.55, rightSoft), 'rgba(255,255,255,1)');
        maskGrad.addColorStop(1, 'rgba(255,255,255,0)');
      } else {
        maskGrad.addColorStop(1, 'rgba(255,255,255,1)');
      }
      mctx.fillStyle = maskGrad;
      mctx.fill();
      mctx.restore();

      // 2) Composite real font alpha + flowing gradient + matte
      const rctx = textRevealCtx!;
      rctx.save();
      rctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rctx.clearRect(0, 0, width, height);
      rctx.drawImage(fontAlphaCanvas, 0, 0, width, height);
      rctx.globalCompositeOperation = 'destination-in';
      rctx.drawImage(brushMatteCanvas, 0, 0, width, height);
      rctx.globalCompositeOperation = 'source-in';

      const grad = rctx.createLinearGradient(leftX, 0, rightX, 0);
      for (let i = 0; i < gradientRGBs.length; i++) {
        const pos = i / Math.max(1, gradientRGBs.length - 1);
        grad.addColorStop(pos, rgba(sampleStops(gradientRGBs, pos), textAlpha));
      }
      rctx.fillStyle = grad;
      rctx.fillRect(0, 0, width, height);
      rctx.restore();

      // 3) Stamp onto main canvas with color-matched optical bloom
      ctx!.save();
      if (morphAmount > 0) {
        const ang = morphAmount * morphAmount * 0.55;
        const shrink = Math.max(0.02, 1 - morphAmount * 0.94);
        ctx!.translate(cx, cy);
        ctx!.rotate(ang);
        ctx!.scale(shrink, shrink);
        ctx!.translate(-cx, -cy);
      }

      if (!palette.isLight) {
        ctx!.filter = `blur(${Math.max(6, ribbonW * 2.1).toFixed(1)}px)`;
        ctx!.globalAlpha = 0.58 * textAlpha;
        ctx!.drawImage(textRevealCanvas, 0, 0, width, height);
        ctx!.filter = 'none';
        ctx!.globalAlpha = 1;
      }
      ctx!.drawImage(textRevealCanvas, 0, 0, width, height);
      ctx!.restore();

      // 4) Luminous active pen-tip spark riding along smoothed centerline y(x)
      if (drawT > 0.01 && drawT < 0.992 && morphAmount === 0) {
        const tipX = Math.max(leftX, Math.min(rightX, Math.round(endPx - feather * 0.15)));
        const tipY = smoothY[tipX] || inkCache.baselineY - fontSize * 0.2;
        const tipNorm = clamp01((tipX - leftX) / textSpan);
        const tipCol = sampleStops(gradientRGBs, tipNorm);
        const sr = Math.max(10, ribbonW * (palette.isLight ? 2.4 : 4.2));
        const sg = ctx!.createRadialGradient(tipX, tipY, 0, tipX, tipY, sr);
        if (palette.isLight) {
          sg.addColorStop(0, rgba(tipCol, 0.55));
          sg.addColorStop(1, rgba(tipCol, 0));
        } else {
          sg.addColorStop(0, 'rgba(255,255,255,0.95)');
          sg.addColorStop(0.26, rgba(tipCol, 0.78));
          sg.addColorStop(1, rgba(tipCol, 0));
        }
        ctx!.save();
        ctx!.globalCompositeOperation = palette.isLight ? 'source-over' : 'lighter';
        ctx!.fillStyle = sg;
        ctx!.beginPath();
        ctx!.arc(tipX, tipY, sr, 0, Math.PI * 2);
        ctx!.fill();
        ctx!.restore();
      }
    }

    // 5) Stage 1 -> 2 Bridging Element
    if (transT > 0 && transitionStyle === 'ribbon') {
      const p0: Point2D = { x: endPt.x, y: endPt.y };
      const p1: Point2D = { x: endPt.x + width * 0.06, y: endPt.y - height * 0.07 };
      const p2: Point2D = { x: cx + baseR * 0.78, y: cy + baseR * 1.28 };
      const p3: Point2D = { x: cx, y: cy + baseR };

      const lead = easeInOutCubic(clamp01(transT / 0.86));
      const trail = easeInCubic(clamp01((transT - 0.18) / 0.82));
      const tailAlpha = 1 - easeInCubic(clamp01((transT - 0.8) / 0.2));

      if (lead > trail + 0.01 && tailAlpha > 0.005) {
        const steps = 40;
        const evalC = (t: number): Point2D => {
          const u = 1 - t;
          return {
            x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
            y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
          };
        };
        const pts: Point2D[] = [];
        for (let i = 0; i <= steps; i++) {
          pts.push(evalC(lerp(trail, lead, i / steps)));
        }

        ctx!.save();
        ctx!.lineCap = 'round';
        ctx!.lineJoin = 'round';
        const g = ctx!.createLinearGradient(p0.x, p0.y, p3.x, p3.y);
        g.addColorStop(0, rgba(gradientRGBs[gradientRGBs.length - 1], tailAlpha));
        g.addColorStop(0.55, rgba(gradientRGBs[Math.floor(gradientRGBs.length / 2)], tailAlpha));
        g.addColorStop(1, rgba(gradientRGBs[0], tailAlpha));

        ctx!.beginPath();
        ctx!.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx!.lineTo(pts[i].x, pts[i].y);

        if (!palette.isLight) {
          ctx!.shadowColor = rgba(gradientRGBs[0], tailAlpha * 0.65);
          ctx!.shadowBlur = Math.max(12, ribbonW * 3.0);
        }
        ctx!.strokeStyle = g;
        ctx!.lineWidth = Math.max(2.4, ribbonW * 0.92 * (1 - trail * 0.3));
        ctx!.stroke();

        const tip = pts[pts.length - 1];
        const sr = Math.max(9, ribbonW * 3.5);
        const sg = ctx!.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, sr);
        sg.addColorStop(0, `rgba(255,255,255,${(tailAlpha * 0.95).toFixed(4)})`);
        sg.addColorStop(0.32, rgba(gradientRGBs[0], tailAlpha * 0.72));
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx!.shadowBlur = 0;
        ctx!.fillStyle = sg;
        ctx!.beginPath();
        ctx!.arc(tip.x, tip.y, sr, 0, Math.PI * 2);
        ctx!.fill();
        ctx!.restore();
      }
    } else if (transT > 0.45 && transitionStyle === 'morph') {
      const seedT = clamp01((transT - 0.45) / 0.55);
      const seedR =
        Math.max(3, ribbonW) *
        (1.2 + easeOutQuart(seedT) * 3.8) *
        (1 - clamp01((seedT - 0.8) / 0.2) * 0.5);
      const sg = ctx!.createRadialGradient(cx, cy, 0, cx, cy, seedR * 3.5);
      sg.addColorStop(0, `rgba(255,255,255,${(seedT * 0.95).toFixed(4)})`);
      sg.addColorStop(0.32, rgba(tipColors.bottom, seedT * 0.75));
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx!.fillStyle = sg;
      ctx!.beginPath();
      ctx!.arc(cx, cy, seedR * 3.5, 0, Math.PI * 2);
      ctx!.fill();
    }
  }

  // ---- Main Frame Render Loop ----

  function renderFrame(progress: number, elapsedSec: number, globalOpacity = 1): void {
    ctx!.save();
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx!.clearRect(0, 0, width, height);

    if (globalOpacity <= 0.002) {
      ctx!.restore();
      return;
    }

    ctx!.globalAlpha = clamp01(globalOpacity);

    const cx = width * 0.5;
    const cy = height * 0.5;
    const baseR = Math.max(46, Math.min(width, height) * 0.175);
    const maxDiagR = Math.hypot(width, height) * 1.48;

    const revealU = clamp01((progress - 0.74) / 0.26);

    if (previewBackdrop) {
      const emergeScale = revealU > 0 ? lerp(1.032, 1.0, easeOutQuart(revealU)) : 1.032;
      previewBackdrop.style.transform = `scale(${emergeScale.toFixed(4)})`;
    }

    // LAYER 1: Backdrop Curtain + Offscreen maskCanvas Reveal Cutout
    let portalR = 0;
    if (revealU <= 0.001) {
      ctx!.fillStyle = palette.bg;
      ctx!.fillRect(0, 0, width, height);
    } else {
      const portalT = clamp01((revealU - 0.02) / 0.9);
      portalR = baseR * 0.06 + maxDiagR * Math.pow(easeInOutQuart(portalT), 1.85);

      maskCtx!.save();
      maskCtx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      maskCtx!.clearRect(0, 0, width, height);

      const globalFade = 1 - easeInOutCubic(clamp01((revealU - 0.62) / 0.38));
      if (globalFade > 0.002) {
        maskCtx!.fillStyle = rgba(bgRGB, globalFade);
        maskCtx!.fillRect(0, 0, width, height);

        maskCtx!.globalCompositeOperation = 'destination-out';
        if (revealStyle === 'bloom') {
          const bloomT = easeOutQuart(clamp01(revealU / 0.92));
          const innerR = Math.max(1, maxDiagR * 0.88 * Math.pow(bloomT, 1.65));
          const outerR = innerR + Math.max(110, Math.min(width, height) * 0.42);
          const g = maskCtx!.createRadialGradient(cx, cy, Math.max(0, innerR * 0.6), cx, cy, outerR);
          g.addColorStop(0, 'rgba(0,0,0,1)');
          g.addColorStop(0.55, `rgba(0,0,0,${clamp01(bloomT * 1.35).toFixed(4)})`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          maskCtx!.fillStyle = g;
          maskCtx!.fillRect(0, 0, width, height);
        } else if (revealStyle === 'soft-iris') {
          maskCtx!.save();
          maskCtx!.filter = `blur(${(26 + portalT * 28).toFixed(1)}px)`;
          traceSparkle(maskCtx!, cx, cy, portalR * 1.06, 0);
          maskCtx!.fillStyle = 'rgba(0,0,0,0.92)';
          maskCtx!.fill();
          maskCtx!.filter = 'none';
          traceSparkle(maskCtx!, cx, cy, portalR * 0.92, 0);
          maskCtx!.fillStyle = 'rgba(0,0,0,1)';
          maskCtx!.fill();
          maskCtx!.restore();
        } else {
          // 'crystal-single' | 'whisper-echo' | 'tunnel'
          maskCtx!.save();
          maskCtx!.filter = 'blur(8px)';
          traceSparkle(maskCtx!, cx, cy, portalR * 1.015, 0);
          maskCtx!.fillStyle = 'rgba(0,0,0,0.88)';
          maskCtx!.fill();
          maskCtx!.filter = 'none';
          traceSparkle(maskCtx!, cx, cy, portalR * 0.99, 0);
          maskCtx!.fillStyle = 'rgba(0,0,0,1)';
          maskCtx!.fill();
          maskCtx!.restore();
        }
      }
      maskCtx!.restore();
      ctx!.drawImage(maskCanvas, 0, 0, width, height);
    }

    // LAYER 2: Stage 1 Real Script Font + Seamless Bridging Transition
    renderStage1RealFont(progress);

    // LAYER 3: Stage 2 Gemini Sparkle Bloom
    const sparkleStart = transitionStyle === 'wings' ? 0.48 : 0.52;
    if (progress >= sparkleStart && progress <= 0.85) {
      const sU = clamp01((progress - sparkleStart) / (0.74 - sparkleStart));
      const handoffU = clamp01((progress - 0.74) / 0.11);

      let bodyScale = 1;
      let rot = 0;
      let fillAlpha = 0;
      let outlineAlpha = 0;
      let traceProg = 1;

      if (sparkleStyle === 'prism') {
        bodyScale = Math.max(0.02, easeOutBack(clamp01(sU / 0.62), 1.55));
        rot = lerp(-0.38, 0, easeOutQuart(clamp01(sU / 0.72))) + handoffU * 0.12;
        fillAlpha = easeOutCubic(clamp01(sU / 0.45)) * (1 - easeInOutCubic(handoffU));
        outlineAlpha = (1 - easeOutCubic(clamp01(sU / 0.5))) * 0.7 * (1 - handoffU);
      } else if (sparkleStyle === 'classic') {
        traceProg = easeOutCubic(clamp01(sU / 0.42));
        const fillT = easeInOutCubic(clamp01((sU - 0.28) / 0.38));
        bodyScale = 1 + Math.sin(fillT * Math.PI) * 0.05;
        fillAlpha = fillT * (1 - easeInCubic(handoffU));
        outlineAlpha = Math.max(0.06, 1 - fillT * 0.88) * (1 - handoffU);
      } else {
        // 'aurora'
        traceProg = easeOutCubic(clamp01(sU / 0.38));
        const fillT = easeInOutCubic(clamp01((sU - 0.18) / 0.44));
        bodyScale =
          sU < 0.25
            ? lerp(0.88, 1.0, easeOutCubic(sU / 0.25))
            : 1 + Math.sin(clamp01((sU - 0.25) / 0.55) * Math.PI) * 0.055;
        fillAlpha = fillT * (1 - easeInCubic(handoffU));
        outlineAlpha = Math.max(0, 1 - fillT * 0.9) * (1 - handoffU);
      }

      const auraR = baseR * bodyScale;
      const r =
        handoffU > 0 && revealStyle !== 'bloom'
          ? Math.max(auraR, portalR * 1.02)
          : auraR * (1 + handoffU * 0.24);

      drawOpticalSparkleAura(
        ctx!,
        cx,
        cy,
        auraR,
        fillAlpha,
        tipColors,
        palette.isLight,
        elapsedSec,
        auraStyle
      );

      if (!palette.isLight && sparkleStyle === 'prism' && fillAlpha > 0.05) {
        const dustAlpha = fillAlpha * (1 - handoffU) * 0.72;
        for (const d of SPARK_DUST) {
          const a = d.angle + elapsedSec * d.speed * 0.35;
          const dist =
            baseR * (d.dist + Math.sin(elapsedSec * 2 + d.phase) * 0.06) * (1 + handoffU * 0.8);
          const px = cx + Math.cos(a) * dist;
          const py = cy + Math.sin(a) * dist;
          const twinkle = 0.45 + 0.55 * Math.sin(elapsedSec * 4.5 + d.phase);
          const col = sampleStops(gradientRGBs, (d.phase % 3.14) / 3.14);
          ctx!.fillStyle = rgba(col, dustAlpha * twinkle);
          ctx!.beginPath();
          ctx!.arc(px, py, d.size, 0, Math.PI * 2);
          ctx!.fill();
        }
      }

      const coreHoleR =
        handoffU > 0 && revealStyle !== 'bloom'
          ? portalR
          : sparkleStyle === 'classic'
            ? r * easeInOutCubic(clamp01((progress - 0.7) / 0.12)) * 0.82
            : 0;

      drawSparkleBody(
        ctx!,
        cx,
        cy,
        r,
        fillAlpha,
        sparkleStyle,
        tipColors,
        palette.isLight,
        elapsedSec,
        rot,
        coreHoleR
      );

      if (outlineAlpha > 0.01) {
        const k = r * SPARKLE_CONCAVITY;
        const lw = Math.max(2.2, baseR * 0.036);
        const blur = palette.isLight ? 0 : 12;
        const top: Point2D = { x: cx, y: cy - r };
        const right: Point2D = { x: cx + r, y: cy };
        const bottom: Point2D = { x: cx, y: cy + r };
        const left: Point2D = { x: cx - r, y: cy };
        const lowerP = clamp01(traceProg * 1.25);
        const upperP = clamp01((traceProg - 0.2) / 0.8);
        drawSparkleArc(
          ctx!,
          bottom,
          { x: cx - k, y: cy + k },
          left,
          0,
          lowerP,
          tipColors.bottom,
          tipColors.left,
          lw,
          outlineAlpha,
          blur
        );
        drawSparkleArc(
          ctx!,
          bottom,
          { x: cx + k, y: cy + k },
          right,
          0,
          lowerP,
          tipColors.bottom,
          tipColors.right,
          lw,
          outlineAlpha,
          blur
        );
        if (upperP > 0) {
          drawSparkleArc(
            ctx!,
            left,
            { x: cx - k, y: cy - k },
            top,
            0,
            upperP,
            tipColors.left,
            tipColors.top,
            lw,
            outlineAlpha,
            blur
          );
          drawSparkleArc(
            ctx!,
            right,
            { x: cx + k, y: cy - k },
            top,
            0,
            upperP,
            tipColors.right,
            tipColors.top,
            lw,
            outlineAlpha,
            blur
          );
        }
      }
    }

    // LAYER 4: Stage 3 Portal Rim / Bloom / Tunnel Reveal Choreography
    if (revealU > 0.01) {
      const rimIn = easeOutCubic(clamp01(revealU / 0.14));
      const rimOut = 1 - easeInCubic(clamp01((revealU - 0.36) / 0.62));
      const rimAlpha = rimIn * rimOut;

      if (revealStyle === 'bloom') {
        const u = easeOutQuart(revealU);
        const ringR = baseR * 0.5 + maxDiagR * 0.92 * Math.pow(u, 1.55);
        const bandW = Math.max(90, Math.min(width, height) * (0.28 + u * 0.25));
        const alpha = Math.sin(clamp01(revealU) * Math.PI) * (palette.isLight ? 0.25 : 0.42);
        if (alpha > 0.004) {
          const g = ctx!.createRadialGradient(
            cx,
            cy,
            Math.max(0, ringR - bandW),
            cx,
            cy,
            ringR + bandW * 0.6
          );
          g.addColorStop(0, 'rgba(0,0,0,0)');
          g.addColorStop(0.45, rgba(tipColors.bottom, alpha * 0.72));
          g.addColorStop(0.65, rgba(tipColors.right, alpha * 0.55));
          g.addColorStop(0.82, rgba(tipColors.top, alpha * 0.32));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx!.fillStyle = g;
          ctx!.fillRect(0, 0, width, height);
        }
      } else if (revealStyle === 'tunnel') {
        const ringCount = 6;
        for (let i = 0; i < ringCount; i++) {
          const stagger = i * 0.065;
          const u = (revealU - stagger * 0.72) / (1 - stagger * 0.52);
          if (u <= 0 || u >= 1.08) continue;
          const cu = clamp01(u);
          const startR = baseR * (0.86 - i * 0.11);
          const r = startR + (maxDiagR - startR) * Math.pow(cu, 2.25);

          const fadeIn = easeOutCubic(clamp01(cu / 0.14));
          const fadeOut = 1 - easeInCubic(clamp01((cu - 0.44) / 0.56));
          const dofAtten = 1 - i * 0.11;
          const alpha = fadeIn * fadeOut * 0.78 * dofAtten * palette.rippleAlpha;
          const lw = Math.max(1.2, baseR * 0.032 * (0.65 + cu * 1.4) * (1 - i * 0.08));
          const blur = palette.isLight ? 2 : 10 + cu * 24;
          drawSingleChromaticPortalRim(
            ctx!,
            cx,
            cy,
            r,
            tipColors,
            lw,
            alpha,
            blur,
            palette.isLight,
            0
          );
        }
      } else if (revealStyle === 'soft-iris') {
        if (!palette.isLight && rimAlpha > 0.005 && portalR > 2) {
          ctx!.save();
          ctx!.globalCompositeOperation = 'lighter';
          const irisBlur = 28 + revealU * 20;
          drawSingleChromaticPortalRim(
            ctx!,
            cx,
            cy,
            portalR * 1.02,
            tipColors,
            10,
            rimAlpha * 0.32,
            irisBlur,
            false,
            0
          );
          ctx!.restore();
        }
      } else if (revealStyle === 'whisper-echo') {
        if (portalR > 2) {
          const lw = Math.max(1.3, 3.2 * (1 - revealU * 0.5));
          drawSingleChromaticPortalRim(
            ctx!,
            cx,
            cy,
            portalR,
            tipColors,
            lw,
            rimAlpha * 0.88,
            palette.isLight ? 3 : 14,
            palette.isLight,
            0
          );
          if (!palette.isLight && revealU > 0.08) {
            const echoR = portalR * 0.84;
            const echoA = rimAlpha * 0.24;
            if (echoA > 0.004) {
              ctx!.save();
              ctx!.globalCompositeOperation = 'lighter';
              drawSingleChromaticPortalRim(
                ctx!,
                cx,
                cy,
                echoR,
                tipColors,
                6.5,
                echoA,
                30,
                false,
                0
              );
              ctx!.restore();
            }
          }
        }
      } else if (portalR > 2) {
        // 'crystal-single' (default)
        const lw = Math.max(1.4, 3.6 * (1 - revealU * 0.52));
        const blur = palette.isLight ? 3 : 16;
        drawSingleChromaticPortalRim(
          ctx!,
          cx,
          cy,
          portalR,
          tipColors,
          lw,
          rimAlpha * 0.92,
          blur,
          palette.isLight,
          0
        );
      }
    }

    ctx!.restore();
  }

  function tick(now: number): void {
    if (destroyed || !running || !readyToAnimate) return;

    if (skipping) {
      const skipElapsed = now - skipStartTime;
      const skipRatio = clamp01(skipElapsed / skipFadeDurationMs);
      const fadeAlpha = 1 - easeOutCubic(skipRatio);
      renderFrame(skipFreezeProgress, (skipStartTime - startTime) / 1000, fadeAlpha);

      if (skipRatio >= 1) {
        running = false;
        skipping = false;
        ctx!.clearRect(0, 0, width, height);
        setPhase('done');
        onComplete?.(true);
        return;
      }

      rafId = window.requestAnimationFrame(tick);
      return;
    }

    const elapsedMs = Math.max(0, now - startTime);
    const progress = clamp01(elapsedMs / durationMs);

    if (progress < 0.52) {
      setPhase('handwriting');
    } else if (progress < 0.74) {
      setPhase('sparkle');
    } else if (progress < 1) {
      setPhase('ripple');
    }

    renderFrame(progress, elapsedMs / 1000, 1);

    if (progress >= 1) {
      running = false;
      ctx!.clearRect(0, 0, width, height);
      setPhase('done');
      onComplete?.(false);
      return;
    }

    rafId = window.requestAnimationFrame(tick);
  }

  // ---- Skip Input Handlers (Click / Escape) ----

  const onCanvasClick = () => {
    if (config.allowSkip && running && !skipping) {
      controller.skip();
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && config.allowSkip && running && !skipping) {
      e.preventDefault();
      controller.skip();
    }
  };

  canvas.addEventListener('click', onCanvasClick);
  window.addEventListener('keydown', onKeyDown);

  // ---- Public Controller ----

  const controller: SplashEngineController = {
    start(): void {
      if (destroyed) return;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }

      resize();
      skipping = false;
      running = true;
      readyToAnimate = false;
      currentPhase = null;
      const token = ++playbackToken;

      // Paint opaque backdrop immediately so there is zero transparent flicker while decoding font
      ctx!.save();
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.fillStyle = palette.bg;
      ctx!.fillRect(0, 0, width, height);
      ctx!.restore();
      setPhase('handwriting');

      void ensureLatinFontLoaded(latinFontId).then(() => {
        if (destroyed || !running || token !== playbackToken) return;
        resize();
        rebuildInkCache();
        readyToAnimate = true;

        if (skipping) {
          skipStartTime = performance.now();
          skipFreezeProgress = 0;
        } else {
          startTime = performance.now();
          audio.start(config, durationMs);
          renderFrame(0, 0, 1);
        }

        rafId = window.requestAnimationFrame(tick);
      });
    },

    restart(newConfig?: ResolvedSplashConfig): void {
      if (destroyed) return;
      if (newConfig) {
        applyConfig(newConfig);
      }
      this.start();
    },

    skip(): void {
      if (destroyed || !running || skipping) return;
      const now = performance.now();
      skipping = true;
      skipStartTime = now;
      skipFreezeProgress = readyToAnimate ? clamp01((now - startTime) / durationMs) : 0;
      audio.fadeOut(skipFadeDurationMs);
      if (!readyToAnimate) {
        readyToAnimate = true;
        rafId = window.requestAnimationFrame(tick);
      }
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      running = false;
      readyToAnimate = false;
      skipping = false;
      playbackToken++;

      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }

      audio.stop();
      resizeObserver?.disconnect();
      resizeObserver = null;
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('click', onCanvasClick);

      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
      if (previewBackdrop && previewBackdrop.parentElement === container) {
        container.removeChild(previewBackdrop);
      }
    },
  };

  return controller;
}
