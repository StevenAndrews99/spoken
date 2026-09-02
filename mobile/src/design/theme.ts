/**
 * Design tokens.
 *
 * Colours are defined as light/dark pairs in one place, because a colour with
 * only one definition is how dark mode breaks. Screens read `useTheme()` and
 * never hard-code a hex value.
 */
export type ColorScheme = 'light' | 'dark';

export type PaletteToken =
  | 'blue' | 'lavender' | 'sage' | 'peach' | 'yellow'
  | 'rose' | 'clay' | 'mint' | 'slate' | 'sand' | 'red';

export const PALETTE_TOKENS: readonly PaletteToken[] = [
  'blue', 'lavender', 'sage', 'peach', 'yellow', 'rose', 'clay', 'mint', 'slate', 'sand', 'red',
];

/**
 * Tokens offered when the app picks a colour for a role, area or project.
 *
 * `red` is excluded on purpose: it means "destructive" everywhere else in the
 * app, and a role that happens to be red would undercut that.
 */
export const ASSIGNABLE_TOKENS: readonly PaletteToken[] = PALETTE_TOKENS.filter(
  (token) => token !== 'red',
);

interface Pair {
  light: string;
  dark: string;
}

/** The saturated form, for icons, strokes and fills. */
const PALETTE: Record<PaletteToken, Pair> = {
  blue: { light: '#6E9BE8', dark: '#8FB2EE' },
  lavender: { light: '#A08CD8', dark: '#B6A4E4' },
  sage: { light: '#7FA98A', dark: '#96BFA1' },
  peach: { light: '#E09877', dark: '#EDB093' },
  yellow: { light: '#D9B45C', dark: '#E8CA85' },
  rose: { light: '#DE8CA0', dark: '#E8A6B6' },
  clay: { light: '#C08A6E', dark: '#D0A288' },
  mint: { light: '#6FBFA8', dark: '#8CD0BC' },
  slate: { light: '#7E8896', dark: '#98A2AF' },
  sand: { light: '#BFA47C', dark: '#D6C2A4' },
  // Muted rather than alarming, but unmistakably a warning colour.
  red: { light: '#CC6A5B', dark: '#E08D7D' },
};

/** A quiet tint for chip and card backgrounds. */
const PALETTE_SOFT: Record<PaletteToken, Pair> = {
  blue: { light: '#EAF1FC', dark: '#232B38' },
  lavender: { light: '#F0EBFA', dark: '#2B2639' },
  sage: { light: '#EAF2EC', dark: '#222E26' },
  peach: { light: '#FBEDE6', dark: '#36271F' },
  yellow: { light: '#FAF1DC', dark: '#342C1C' },
  rose: { light: '#FAEAEE', dark: '#352429' },
  clay: { light: '#F6EAE3', dark: '#322620' },
  mint: { light: '#E6F4F0', dark: '#1F302B' },
  slate: { light: '#EDEFF2', dark: '#272A2F' },
  sand: { light: '#F6F0E5', dark: '#302A20' },
  red: { light: '#FAE9E5', dark: '#3A2520' },
};

const SURFACES = {
  /** Warm off-white in light, warm near-black in dark. */
  background: { light: '#FAF8F5', dark: '#141312' },
  surface: { light: '#FFFFFF', dark: '#1E1D1B' },
  surfaceMuted: { light: '#F2EFEA', dark: '#262523' },
  separator: { light: '#E6E1D9', dark: '#33322F' },
  textPrimary: { light: '#2A2724', dark: '#F2EFEA' },
  textSecondary: { light: '#6B655E', dark: '#A8A29A' },
  textTertiary: { light: '#9A938A', dark: '#7A756D' },
} satisfies Record<string, Pair>;

export interface Theme {
  scheme: ColorScheme;
  color: Record<keyof typeof SURFACES, string> & {
    accent: string;
    positive: string;
    attention: string;
  };
  palette: Record<PaletteToken, string>;
  paletteSoft: Record<PaletteToken, string>;
  spacing: typeof spacing;
  radius: typeof radius;
  font: typeof fontSize;
}

/** A 4pt base scale. Named so layouts stay consistent and easy to retune. */
export const spacing = {
  xxs: 2, xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, xxxl: 48,
} as const;

export const radius = {
  small: 8, medium: 12, card: 16, large: 20, pill: 999,
} as const;

export const fontSize = {
  caption: 12, footnote: 13, body: 15, callout: 16, headline: 17,
  title: 22, largeTitle: 30, metric: 34,
} as const;

/** Minimum touch target. Every interactive element honours it. */
export const HIT_SIZE = 44;

function resolve(pairs: Record<string, Pair>, scheme: ColorScheme): Record<string, string> {
  return Object.fromEntries(
    Object.entries(pairs).map(([key, pair]) => [key, pair[scheme]]),
  );
}

export function buildTheme(scheme: ColorScheme): Theme {
  const palette = resolve(PALETTE, scheme) as Record<PaletteToken, string>;
  return {
    scheme,
    color: {
      ...(resolve(SURFACES, scheme) as Record<keyof typeof SURFACES, string>),
      accent: palette.blue,
      positive: palette.sage,
      attention: palette.peach,
    },
    palette,
    paletteSoft: resolve(PALETTE_SOFT, scheme) as Record<PaletteToken, string>,
    spacing,
    radius,
    font: fontSize,
  };
}

export function isPaletteToken(value: string): value is PaletteToken {
  return (PALETTE_TOKENS as readonly string[]).includes(value);
}

export function asToken(value: string | null | undefined, fallback: PaletteToken = 'slate'): PaletteToken {
  return value != null && isPaletteToken(value) ? value : fallback;
}
