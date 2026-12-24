/* Deterministic document/deck theme presets. Separate from the Quiktools app theme.
   WCAG contrast uses sRGB linearisation before relative luminance. */

export type DocumentThemeId = 'classic' | 'modern' | 'ink' | 'forest' | 'plum' | 'teal';

export interface DocumentTheme {
  id: DocumentThemeId;
  label: string;
  background: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  chart: string[];
  fontHeading: string;
  fontBody: string;
  coverBackground: string;
  coverText: string;
}

const FONT_SANS = '"Inter", "Segoe UI", "Noto Sans", "Noto Sans Devanagari", "Noto Sans Gujarati", "Noto Sans CJK SC", Arial, sans-serif';
const FONT_SERIF = 'Georgia, "Noto Serif", "Noto Serif Devanagari", "Noto Serif Gujarati", "Noto Serif CJK SC", "Times New Roman", serif';

export const DOCUMENT_THEMES: Record<DocumentThemeId, DocumentTheme> = {
  classic: {
    id: 'classic', label: 'Classic',
    background: '#ffffff', surface: '#f7f6f2', border: '#d9d5ca', text: '#1c1b18', muted: '#5c584f',
    accent: '#14315c', accentText: '#ffffff',
    chart: ['#14315c', '#2f6fb0', '#6ea8dc', '#c98a2c', '#7a8c99', '#3f7d5c'],
    fontHeading: FONT_SERIF, fontBody: FONT_SANS,
    coverBackground: '#14315c', coverText: '#ffffff',
  },
  modern: {
    id: 'modern', label: 'Modern',
    background: '#ffffff', surface: '#f4f7fb', border: '#d7e0ec', text: '#141a22', muted: '#5a6675',
    accent: '#2563eb', accentText: '#ffffff',
    chart: ['#2563eb', '#0ea5e9', '#14b8a6', '#f59e0b', '#ef4444', '#8b5cf6'],
    fontHeading: FONT_SANS, fontBody: FONT_SANS,
    coverBackground: '#0f172a', coverText: '#ffffff',
  },
  ink: {
    id: 'ink', label: 'Ink',
    background: '#ffffff', surface: '#f5f5f5', border: '#d4d4d4', text: '#111111', muted: '#555555',
    accent: '#111111', accentText: '#ffffff',
    chart: ['#111111', '#444444', '#777777', '#999999', '#bbbbbb', '#dddddd'],
    fontHeading: FONT_SERIF, fontBody: FONT_SERIF,
    coverBackground: '#111111', coverText: '#ffffff',
  },
  forest: {
    id: 'forest', label: 'Forest',
    background: '#ffffff', surface: '#f2f7f2', border: '#cfdfcf', text: '#152016', muted: '#50624f',
    accent: '#1f6b3a', accentText: '#ffffff',
    chart: ['#1f6b3a', '#3f8f5a', '#7ab88c', '#c9a227', '#5a7d8a', '#8a5a3a'],
    fontHeading: FONT_SANS, fontBody: FONT_SANS,
    coverBackground: '#123d22', coverText: '#ffffff',
  },
  plum: {
    id: 'plum', label: 'Plum',
    background: '#ffffff', surface: '#f8f4f8', border: '#e2d4e2', text: '#1e1520', muted: '#5f5062',
    accent: '#6b2f6b', accentText: '#ffffff',
    chart: ['#6b2f6b', '#9a5a9a', '#c48fc4', '#c98a2c', '#4a6b8a', '#3f7d5c'],
    fontHeading: FONT_SERIF, fontBody: FONT_SANS,
    coverBackground: '#3c173c', coverText: '#ffffff',
  },
  teal: {
    id: 'teal', label: 'Teal',
    background: '#ffffff', surface: '#f1f8f8', border: '#cde1e1', text: '#112022', muted: '#4d6264',
    accent: '#0d6e6e', accentText: '#ffffff',
    chart: ['#0d6e6e', '#2b9292', '#6bb8b8', '#c98a2c', '#4a5a8a', '#7a5a3a'],
    fontHeading: FONT_SANS, fontBody: FONT_SANS,
    coverBackground: '#083d3d', coverText: '#ffffff',
  },
};

export const THEME_IDS = Object.keys(DOCUMENT_THEMES) as DocumentThemeId[];

export function getDocumentTheme(id: string): DocumentTheme {
  return DOCUMENT_THEMES[id as DocumentThemeId] || DOCUMENT_THEMES.classic;
}

/** Full WCAG relative luminance with sRGB linearisation. */
export function relativeLuminance(hex: string): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return 0;
  const lin = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

export function parseHexColor(hex: string): [number, number, number] | null {
  let s = String(hex || '').trim();
  if (!s.startsWith('#')) return null;
  s = s.slice(1);
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

export interface ThemeContrastIssue {
  pair: string;
  ratio: number;
  required: number;
  foreground: string;
  background: string;
}

/** Validates theme contrast against WCAG AA (4.5 normal text, 3 large/graphics). */
export function validateThemeContrast(theme: DocumentTheme): { ok: boolean; issues: ThemeContrastIssue[] } {
  const checks: Array<{ pair: string; fg: string; bg: string; required: number }> = [
    { pair: 'text/background', fg: theme.text, bg: theme.background, required: 4.5 },
    { pair: 'muted/background', fg: theme.muted, bg: theme.background, required: 4.5 },
    { pair: 'text/surface', fg: theme.text, bg: theme.surface, required: 4.5 },
    { pair: 'accentText/accent', fg: theme.accentText, bg: theme.accent, required: 4.5 },
    { pair: 'coverText/coverBackground', fg: theme.coverText, bg: theme.coverBackground, required: 4.5 },
    { pair: 'accent/background', fg: theme.accent, bg: theme.background, required: 3 },
  ];
  const issues: ThemeContrastIssue[] = [];
  checks.forEach((c) => {
    const ratio = contrastRatio(c.fg, c.bg);
    if (ratio + 1e-9 < c.required) issues.push({ pair: c.pair, ratio: Math.round(ratio * 100) / 100, required: c.required, foreground: c.fg, background: c.bg });
  });
  return { ok: issues.length === 0, issues };
}

export interface TypographyScale {
  title: number;
  h1: number;
  h2: number;
  h3: number;
  body: number;
  small: number;
  lineHeight: number;
  /** Spacing unit in points for the selected density. */
  space: number;
}

export function typographyScale(density: 'compact' | 'comfortable' | 'spacious' = 'comfortable'): TypographyScale {
  const base = density === 'compact' ? 0.92 : density === 'spacious' ? 1.08 : 1;
  const space = density === 'compact' ? 8 : density === 'spacious' ? 14 : 10;
  return {
    title: 26 * base,
    h1: 20 * base,
    h2: 16 * base,
    h3: 13 * base,
    body: 10.5 * base,
    small: 8.5,
    lineHeight: 1.42,
    space,
  };
}

/** Slide typography targets and readability floors (in CSS points). */
export interface SlideTypography {
  titleTarget: number;
  titleMin: number;
  bodyTarget: number;
  bodyMin: number;
  captionTarget: number;
  captionMin: number;
  lineHeight: number;
}

export function slideTypography(density: 'compact' | 'comfortable' | 'spacious' = 'comfortable'): SlideTypography {
  const delta = density === 'compact' ? -2 : density === 'spacious' ? 2 : 0;
  return {
    titleTarget: 34 + delta, titleMin: 24,
    bodyTarget: 22 + delta, bodyMin: 18,
    captionTarget: 13, captionMin: 12,
    lineHeight: 1.28,
  };
}

/** Font stacks with explicit fallbacks for Gujarati, Devanagari and CJK. */
export const MULTILINGUAL_FONTS = {
  sans: FONT_SANS,
  serif: FONT_SERIF,
  gujarati: '"Noto Sans Gujarati", "Shruti", "Gujarati Sangam MN", "Noto Sans", sans-serif',
  devanagari: '"Noto Sans Devanagari", "Mangal", "Devanagari Sangam MN", "Noto Sans", sans-serif',
  cjk: '"Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", "Hiragino Sans", "Noto Sans", sans-serif',
};

export function pickFontFamily(locale: 'latin' | 'gujarati' | 'devanagari' | 'cjk', kind: 'heading' | 'body', theme: DocumentTheme): string {
  if (locale === 'gujarati') return `${MULTILINGUAL_FONTS.gujarati}, ${kind === 'heading' ? theme.fontHeading : theme.fontBody}`;
  if (locale === 'devanagari') return `${MULTILINGUAL_FONTS.devanagari}, ${kind === 'heading' ? theme.fontHeading : theme.fontBody}`;
  if (locale === 'cjk') return `${MULTILINGUAL_FONTS.cjk}, ${kind === 'heading' ? theme.fontHeading : theme.fontBody}`;
  return kind === 'heading' ? theme.fontHeading : theme.fontBody;
}

/** Suggests a locale from text script so exports and previews use the right fallbacks. */
export function detectScript(text: string): 'latin' | 'gujarati' | 'devanagari' | 'cjk' {
  const s = String(text || '');
  if (/[\u0A80-\u0AFF]/.test(s)) return 'gujarati';
  if (/[\u0900-\u097F]/.test(s)) return 'devanagari';
  if (/[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/.test(s)) return 'cjk';
  return 'latin';
}
