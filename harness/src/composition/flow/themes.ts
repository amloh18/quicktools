/* Global Design System Layer 1: reuses DOCUMENT_THEMES and typographyScale from
   harness/src/docgen/design/theme.ts (zero conflicting theme registries). */
import {
  getDocumentTheme,
  typographyScale,
  validateThemeContrast,
  type DocumentTheme,
  type DocumentThemeId,
  type TypographyScale,
} from '../../docgen/design/theme';

export interface CompositionThemeTokens {
  id: string;
  label: string;
  baseThemeId: DocumentThemeId;
  theme: DocumentTheme;
  typography: TypographyScale;
  borderRadius: string;
  borderWidth: string;
  dividerStyle: 'solid' | 'dashed' | 'none';
  calloutStyle: 'left-accent' | 'tinted-card' | 'bordered';
  tableStyle: 'lined' | 'striped' | 'grid';
  spacingScale: { xs: string; sm: string; md: string; lg: string; xl: string };
}

interface ThemeExtensionMeta {
  id: string;
  label: string;
  baseThemeId: DocumentThemeId;
  accentOverride?: string;
  borderRadius: string;
  borderWidth: string;
  dividerStyle: 'solid' | 'dashed' | 'none';
  calloutStyle: 'left-accent' | 'tinted-card' | 'bordered';
  tableStyle: 'lined' | 'striped' | 'grid';
}

const THEME_PRESETS: Record<string, ThemeExtensionMeta> = {
  corporate_slate: {
    id: 'corporate_slate',
    label: 'Corporate Slate',
    baseThemeId: 'classic',
    borderRadius: '4px',
    borderWidth: '1px',
    dividerStyle: 'solid',
    calloutStyle: 'left-accent',
    tableStyle: 'lined',
  },
  editorial_serif: {
    id: 'editorial_serif',
    label: 'Editorial Serif',
    baseThemeId: 'ink',
    borderRadius: '0px',
    borderWidth: '1px',
    dividerStyle: 'solid',
    calloutStyle: 'bordered',
    tableStyle: 'lined',
  },
  modern_tech: {
    id: 'modern_tech',
    label: 'Modern Tech',
    baseThemeId: 'modern',
    borderRadius: '8px',
    borderWidth: '1px',
    dividerStyle: 'solid',
    calloutStyle: 'tinted-card',
    tableStyle: 'striped',
  },
  clean_minimal: {
    id: 'clean_minimal',
    label: 'Clean Minimal',
    baseThemeId: 'ink',
    borderRadius: '3px',
    borderWidth: '1px',
    dividerStyle: 'solid',
    calloutStyle: 'left-accent',
    tableStyle: 'lined',
  },
  warm_professional: {
    id: 'warm_professional',
    label: 'Warm Professional',
    baseThemeId: 'forest',
    borderRadius: '6px',
    borderWidth: '1px',
    dividerStyle: 'solid',
    calloutStyle: 'tinted-card',
    tableStyle: 'lined',
  },
  bold_contemporary: {
    id: 'bold_contemporary',
    label: 'Bold Contemporary',
    baseThemeId: 'teal',
    borderRadius: '10px',
    borderWidth: '1.5px',
    dividerStyle: 'solid',
    calloutStyle: 'tinted-card',
    tableStyle: 'grid',
  },
};

const BASE_TO_PRESET: Record<DocumentThemeId, string> = {
  classic: 'corporate_slate',
  modern: 'modern_tech',
  ink: 'editorial_serif',
  forest: 'warm_professional',
  plum: 'bold_contemporary',
  teal: 'bold_contemporary',
};

export function resolveCompositionTheme(
  themeId: string = 'clean_minimal',
  density: 'compact' | 'comfortable' | 'spacious' = 'comfortable',
): CompositionThemeTokens {
  const key = String(themeId || 'clean_minimal').trim().toLowerCase();
  const preset = THEME_PRESETS[key]
    || THEME_PRESETS[BASE_TO_PRESET[key as DocumentThemeId]]
    || THEME_PRESETS.clean_minimal!;
  const baseId = (key in BASE_TO_PRESET ? (key as DocumentThemeId) : preset.baseThemeId);
  const theme = getDocumentTheme(baseId);
  const typography = typographyScale(density);
  const mult = density === 'compact' ? 0.8 : density === 'spacious' ? 1.25 : 1;
  return {
    id: preset.id,
    label: preset.label,
    baseThemeId: baseId,
    theme,
    typography,
    borderRadius: preset.borderRadius,
    borderWidth: preset.borderWidth,
    dividerStyle: preset.dividerStyle,
    calloutStyle: preset.calloutStyle,
    tableStyle: preset.tableStyle,
    spacingScale: {
      xs: `${Math.round(4 * mult)}px`,
      sm: `${Math.round(8 * mult)}px`,
      md: `${Math.round(14 * mult)}px`,
      lg: `${Math.round(22 * mult)}px`,
      xl: `${Math.round(32 * mult)}px`,
    },
  };
}

export function listThemeTokens(): CompositionThemeTokens[] {
  return Object.keys(THEME_PRESETS).map((id) => resolveCompositionTheme(id));
}

export function auditCompositionThemes(): Array<{ id: string; ok: boolean }> {
  return listThemeTokens().map((t) => ({ id: t.id, ok: validateThemeContrast(t.theme).ok }));
}
