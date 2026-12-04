import type { SplashThemeId, ThemePalette } from '../shared/types';

export const THEME_PRESETS: Record<SplashThemeId, ThemePalette> = {
  'gemini-rainbow': {
    id: 'gemini-rainbow',
    name: 'Gemini Rainbow',
    description:
      'Pure deep obsidian backdrop with flowing Gemini rainbow neon ink and crisp 4-pole chromatic sparkle.',
    bg: '#030407',
    gradientStops: ['#4285F4', '#6E7BFF', '#C061F5', '#F4559A', '#FF8A4C', '#FACC15', '#34D399'],
    sparkleColors: ['#3B8BFF', '#FF5470', '#FFD447', '#2EE59D'],
    glowColor: 'rgba(59, 139, 255, 0.55)',
    rippleAlpha: 0.92,
    isLight: false,
  },
  'cyber-neon': {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    description:
      'Midnight ultraviolet backdrop with high-voltage cyan, electric blue, and magenta neon glow.',
    bg: '#030208',
    gradientStops: ['#00F5FF', '#3B82F6', '#A855F7', '#FF2E93', '#FFD60A'],
    sparkleColors: ['#00F5FF', '#FF2E93', '#FFD60A', '#A855F7'],
    glowColor: 'rgba(0, 245, 255, 0.52)',
    rippleAlpha: 0.94,
    isLight: false,
  },
  'aurora-violet': {
    id: 'aurora-violet',
    name: 'Aurora Violet',
    description:
      'Deep celestial indigo lit by northern-lights teal, sky blue, violet, and rose shimmer.',
    bg: '#040610',
    gradientStops: ['#2DD4BF', '#38BDF8', '#818CF8', '#C084FC', '#F472B6'],
    sparkleColors: ['#38BDF8', '#C084FC', '#2DD4BF', '#60A5FA'],
    glowColor: 'rgba(129, 140, 248, 0.5)',
    rippleAlpha: 0.88,
    isLight: false,
  },
  'apple-minimal': {
    id: 'apple-minimal',
    name: '纯白极简',
    description:
      'Crisp studio porcelain white backdrop with silky obsidian-graphite ink and titanium-silver monochrome sparkle.',
    bg: '#F8F9FC',
    gradientStops: ['#141519', '#2E323B', '#525866', '#2B2E36', '#141519'],
    sparkleColors: ['#18191E', '#3A3F4B', '#717888', '#2A2D36'],
    glowColor: 'rgba(24, 25, 30, 0.16)',
    rippleAlpha: 0.72,
    isLight: true,
  },
};

const THEME_ORDER: SplashThemeId[] = [
  'gemini-rainbow',
  'cyber-neon',
  'aurora-violet',
  'apple-minimal',
];

export function getThemePresets(): ThemePalette[] {
  return THEME_ORDER.map((id) => THEME_PRESETS[id]);
}

export function getThemePalette(id: SplashThemeId | string | undefined): ThemePalette {
  if (id && id in THEME_PRESETS) {
    return THEME_PRESETS[id as SplashThemeId];
  }
  return THEME_PRESETS['gemini-rainbow'];
}
