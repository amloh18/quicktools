/* Deterministic slide quality linter. Returns warnings only; never edits the user's slides. */
import type { DeckLayout, SlideDiagnostic, SlideLayout } from './solver';

const TEXT_HEAVY_LAYOUTS = new Set(['bullet_spotlight', 'two_column_compare', 'kpi_row_with_narrative']);

function isTextHeavy(slide: SlideLayout): boolean {
  if (slide.wordCount > 90) return true;
  return TEXT_HEAVY_LAYOUTS.has(slide.layoutId);
}

export function lintDeck(layout: DeckLayout): SlideDiagnostic[] {
  const out: SlideDiagnostic[] = [];
  let sameLayoutRun = 1;
  let textHeavyRun = 0;
  layout.slides.forEach((slide, i) => {
    if (i > 0 && layout.slides[i - 1]!.layoutId === slide.layoutId) sameLayoutRun += 1;
    else sameLayoutRun = 1;
    if (sameLayoutRun === 3) {
      out.push({
        code: 'REPEATED_LAYOUT', slideId: slide.slideId, slideIndex: slide.index, severity: 'warning', fitStatus: 'warning',
        message: `Three slides in a row use the same "${slide.layoutId}" layout.`,
        suggestion: 'Change one slide to a different archetype for better rhythm.',
      });
    }
    if (isTextHeavy(slide)) textHeavyRun += 1;
    else textHeavyRun = 0;
    if (textHeavyRun === 4) {
      out.push({
        code: 'TEXT_HEAVY_STREAK', slideId: slide.slideId, slideIndex: slide.index, severity: 'warning', fitStatus: 'warning',
        message: 'Four text-heavy slides in a row may fatigue readers.',
        suggestion: 'Add a chart, image or section divider.',
      });
    }
    if (slide.wordCount > 220) {
      out.push({
        code: 'EXCESSIVE_WORDS', slideId: slide.slideId, slideIndex: slide.index, severity: 'warning', fitStatus: 'warning',
        message: `Slide ${slide.index + 1} has ${slide.wordCount} words.`,
        suggestion: 'Move detail into speaker notes or split the slide.',
      });
    }
    const hasTitle = Boolean(slide.zones.title && slide.zones.title.lines.join('').trim());
    if (!slide.cover && slide.layoutId !== 'section_divider' && !hasTitle) {
      out.push({
        code: 'MISSING_TITLE', slideId: slide.slideId, slideIndex: slide.index, severity: 'warning', fitStatus: 'warning',
        message: `Slide ${slide.index + 1} has no visible title.`,
        suggestion: 'Add a short title so the audience can orient themselves.',
      });
    }
    for (const zone of Object.values(slide.zones)) {
      if (zone.fitStatus === 'warning' && zone.fontSize < zone.targetFontSize * 0.75) {
        out.push({
          code: 'EXCESSIVE_FONT_REDUCTION', slideId: slide.slideId, slideIndex: slide.index, zone: zone.zoneId, severity: 'warning', fitStatus: 'warning',
          message: `Zone "${zone.zoneId}" on slide ${slide.index + 1} shrank from ${zone.targetFontSize} pt to ${zone.fontSize} pt.`,
          suggestion: 'Shorten the text instead of shrinking it further.',
        });
      }
    }
    // Poor whitespace distribution: text and boxes covering almost the whole canvas.
    const canvasArea = slide.canvas.width * slide.canvas.height;
    const usedArea = Object.values(slide.zones).reduce((sum, z) => sum + z.geometry.w * z.geometry.h, 0);
    if (usedArea / canvasArea > 0.86 && slide.zones.title && slide.zones.caption) {
      out.push({
        code: 'POOR_WHITESPACE', slideId: slide.slideId, slideIndex: slide.index, severity: 'warning', fitStatus: 'warning',
        message: `Slide ${slide.index + 1} is densely packed (${Math.round((usedArea / canvasArea) * 100)}% of the canvas).`,
        suggestion: 'Remove one zone or shorten content to restore whitespace.',
      });
    }
    // Propagate existing layout errors as linter warnings are separate; overflow stays in diagnostics.
  });
  return out;
}

/** Combined diagnostics: solver diagnostics plus linter warnings. */
export function auditDeckLayout(layout: DeckLayout): SlideDiagnostic[] {
  return [...layout.diagnostics, ...lintDeck(layout)];
}
