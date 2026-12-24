/* Future In-Document Design Carousel APIs:
   - listCompatibleDesigns(bp)
   - previewDesignVariant(bp, variantId, ctx)
   - applyDesignVariant(bp, variantId, opts)
   Strictly preserves all document content, manual edits, marks, financial values, stamps & signatures. */
import type { DocumentBlueprint } from '../artifacts/document-engine';
import { resolveCompositionTheme } from './flow/themes';
import { defaultDesignForFamily, renderComposedDocument, resolveDocumentFamily, type DispatchContext } from './dispatcher';
import type { CompatibleDesignOption, CompositionRenderResult, DesignSpec, DocumentFamily } from './types';

function makeOption(
  id: string,
  label: string,
  summary: string,
  family: DocumentFamily,
  design: Partial<DesignSpec>,
): CompatibleDesignOption {
  const t = resolveCompositionTheme(design.themeId || 'clean_minimal', design.density || 'comfortable');
  return {
    id,
    label,
    summary,
    family,
    design,
    previewMeta: {
      themeId: t.id,
      accent: t.theme.accent,
      background: t.theme.background,
      headerVariant: design.headerVariant,
      footerVariant: design.footerVariant,
      layoutVariant: design.layoutVariant,
      orientation: design.orientation,
    },
  };
}

const FAMILY_DESIGNS: Record<DocumentFamily, CompatibleDesignOption[]> = {
  flow_document: [
    makeOption('corporate_split_minimal', 'Corporate Slate · Split', 'Corporate Slate theme with Split Header and Minimal Footer', 'flow_document', {
      themeId: 'corporate_slate', headerVariant: 'split', footerVariant: 'minimal_page', density: 'comfortable',
    }),
    makeOption('editorial_centered_page', 'Editorial Serif · Centered', 'Editorial Serif theme with Centered Header and Page & Title Footer', 'flow_document', {
      themeId: 'editorial_serif', headerVariant: 'centered', footerVariant: 'page_title', density: 'comfortable',
    }),
    makeOption('modern_banner_ref', 'Modern Tech · Banner', 'Modern Tech theme with Accent Banner and Reference Footer', 'flow_document', {
      themeId: 'modern_tech', headerVariant: 'accent_banner', footerVariant: 'reference', density: 'comfortable',
    }),
    makeOption('clean_minimal_letter', 'Clean Minimal', 'Typography-led Minimal Header with clean body and no footer', 'flow_document', {
      themeId: 'clean_minimal', headerVariant: 'minimal', footerVariant: 'none', density: 'comfortable',
    }),
    makeOption('warm_editorial_contact', 'Warm Professional', 'Warm Professional theme with Editorial Header and Organisation Contact Footer', 'flow_document', {
      themeId: 'warm_professional', headerVariant: 'editorial', footerVariant: 'org_contact', density: 'comfortable',
    }),
    makeOption('bold_compact_report', 'Bold Contemporary · Compact', 'Bold Contemporary theme with Compact Header and Full-Width Footer Band', 'flow_document', {
      themeId: 'bold_contemporary', headerVariant: 'compact', footerVariant: 'full_band', density: 'compact',
    }),
  ],
  certificate: [
    makeOption('minimal_certificate', 'Minimal Certificate', 'Clean horizontal rule with typographic award focus', 'certificate', {
      themeId: 'clean_minimal', layoutVariant: 'minimal_certificate', orientation: 'landscape',
    }),
    makeOption('bordered_certificate', 'Traditional Bordered', 'Double-line certificate border with formal symmetry', 'certificate', {
      themeId: 'corporate_slate', layoutVariant: 'bordered_certificate', orientation: 'landscape',
    }),
    makeOption('modern_geometric', 'Modern Geometric', 'Crisp gradient surface and sharp geometric border', 'certificate', {
      themeId: 'modern_tech', layoutVariant: 'modern_geometric', orientation: 'landscape',
    }),
    makeOption('academic_ceremonial', 'Academic Ceremonial', 'Ceremonial double border with serif dignity', 'certificate', {
      themeId: 'editorial_serif', layoutVariant: 'academic_ceremonial', orientation: 'portrait',
    }),
  ],
  identity_card: [
    makeOption('minimal_id', 'Minimal Identity Card', 'Clean light header with crisp typography', 'identity_card', {
      themeId: 'clean_minimal', layoutVariant: 'minimal_id', orientation: 'portrait', cardSide: 'both',
    }),
    makeOption('corporate_id', 'Corporate Identity Card', 'Brand accent header band with front and back', 'identity_card', {
      themeId: 'corporate_slate', layoutVariant: 'corporate_id', orientation: 'portrait', cardSide: 'both',
    }),
    makeOption('modern_photo_id', 'Modern Photo-Led Card', 'Landscape photo-forward badge with QR back', 'identity_card', {
      themeId: 'modern_tech', layoutVariant: 'modern_photo_id', orientation: 'landscape', cardSide: 'both',
    }),
    makeOption('compact_badge', 'Compact ID Badge', 'Tightly packed credential layout', 'identity_card', {
      themeId: 'bold_contemporary', layoutVariant: 'compact_badge', orientation: 'landscape', cardSide: 'front',
    }),
  ],
  academic_record: [
    makeOption('classic_marksheet', 'Traditional Marksheet', 'Clean institutional marksheet table and result strip', 'academic_record', {
      themeId: 'corporate_slate', layoutVariant: 'classic_marksheet', orientation: 'portrait', density: 'comfortable',
    }),
    makeOption('bordered_transcript', 'Bordered Transcript', 'Double-bordered academic transcript record', 'academic_record', {
      themeId: 'editorial_serif', layoutVariant: 'bordered_transcript', orientation: 'portrait', density: 'comfortable',
    }),
    makeOption('modern_transcript', 'Modern Transcript', 'Modern sans transcript with accent emphasis', 'academic_record', {
      themeId: 'modern_tech', layoutVariant: 'modern_transcript', orientation: 'portrait', density: 'comfortable',
    }),
    makeOption('compact_tabular', 'Compact Tabular', 'High-density wide marksheet table layout', 'academic_record', {
      themeId: 'clean_minimal', layoutVariant: 'compact_tabular', orientation: 'landscape', density: 'compact',
    }),
  ],
  structured_financial: [
    makeOption('structured_invoice_slate', 'Corporate Slate Structured', 'Structured financial table and totals layout', 'structured_financial', {
      themeId: 'corporate_slate', layoutVariant: 'structured_invoice', headerVariant: 'split', footerVariant: 'reference',
    }),
    makeOption('structured_invoice_modern', 'Modern Structured Ledger', 'Modern clean financial grid layout', 'structured_financial', {
      themeId: 'modern_tech', layoutVariant: 'structured_ledger', headerVariant: 'minimal', footerVariant: 'minimal_page',
    }),
  ],
  custom_canvas: [
    makeOption('clean_canvas', 'Clean Canvas', 'Neutral single-page canvas framing', 'custom_canvas', {
      themeId: 'clean_minimal', layoutVariant: 'clean_canvas',
    }),
  ],
};

/** Return only design options compatible with the document's resolved family. */
export function listCompatibleDesigns(bp: DocumentBlueprint): CompatibleDesignOption[] {
  const family = resolveDocumentFamily(bp);
  return (FAMILY_DESIGNS[family] || FAMILY_DESIGNS.flow_document).map((opt) => ({
    ...opt,
    design: { ...opt.design },
    previewMeta: { ...opt.previewMeta },
  }));
}

export interface DesignPatchResult {
  ok: boolean;
  blueprint: DocumentBlueprint;
  appliedOption?: CompatibleDesignOption;
  changedKeys: string[];
  error?: string;
}

/** Losslessly update ONLY bp.design, never modifying text, marks, grades, financial data, or touched fields. */
export function applyDesignVariant(
  bp: DocumentBlueprint,
  variantId: string,
  opts: { expectedVersion?: number; force?: boolean } = {},
): DesignPatchResult {
  if (opts.expectedVersion !== undefined && bp.version !== opts.expectedVersion) {
    return { ok: false, blueprint: bp, changedKeys: [], error: `Revision mismatch: expected ${opts.expectedVersion}, got ${bp.version}.` };
  }
  const family = resolveDocumentFamily(bp);
  const compatible = FAMILY_DESIGNS[family] || [];
  const option = compatible.find((o) => o.id === variantId);
  if (!option) {
    return {
      ok: false,
      blueprint: bp,
      changedKeys: [],
      error: `Design variant "${variantId}" is not compatible with document family "${family}".`,
    };
  }

  const prevDesign = defaultDesignForFamily(family, bp);
  const locks = prevDesign.locks || {};
  const nextDesign: DesignSpec = {
    ...prevDesign,
    version: (prevDesign.version || 1) + 1,
  };
  const changedKeys: string[] = [];

  if (option.design.themeId && (!locks.theme || opts.force)) {
    nextDesign.themeId = option.design.themeId;
    changedKeys.push('themeId');
  }
  if (option.design.headerVariant && (!locks.header || opts.force)) {
    nextDesign.headerVariant = option.design.headerVariant;
    changedKeys.push('headerVariant');
  }
  if (option.design.footerVariant && (!locks.footer || opts.force)) {
    nextDesign.footerVariant = option.design.footerVariant;
    changedKeys.push('footerVariant');
  }
  if (option.design.layoutVariant && (!locks.layout || opts.force)) {
    nextDesign.layoutVariant = option.design.layoutVariant;
    changedKeys.push('layoutVariant');
  }
  if (option.design.orientation && (!locks.layout || opts.force)) {
    nextDesign.orientation = option.design.orientation;
    changedKeys.push('orientation');
  }
  if (option.design.cardSide && (!locks.layout || opts.force)) {
    nextDesign.cardSide = option.design.cardSide;
    changedKeys.push('cardSide');
  }
  if (option.design.density && (!locks.layout || opts.force)) {
    nextDesign.density = option.design.density;
    changedKeys.push('density');
  }

  if (!changedKeys.length) {
    return { ok: false, blueprint: bp, appliedOption: option, changedKeys: [], error: 'Requested design layers are locked by user.' };
  }

  // Immutable return: content fields (values, sections, blocks, academicRecord, identityCard, userTouchedFields) stay untouched.
  const nextBp: DocumentBlueprint = {
    ...bp,
    documentFamily: bp.documentFamily || family,
    design: nextDesign,
    version: (bp.version || 1) + 1,
  };

  return { ok: true, blueprint: nextBp, appliedOption: option, changedKeys };
}

export interface DesignPreviewDescriptor {
  ok: boolean;
  variantId: string;
  family: DocumentFamily;
  design: DesignSpec;
  render?: CompositionRenderResult;
  blockedByLock?: boolean;
  error?: string;
}

/** Generate a structured design preview using the document's ACTUAL content via the composition pipeline. */
export function previewDesignVariant(
  bp: DocumentBlueprint,
  variantId: string,
  ctx: DispatchContext = {},
): DesignPreviewDescriptor {
  const family = resolveDocumentFamily(bp);
  const patched = applyDesignVariant(bp, variantId, { force: true });
  if (!patched.ok) {
    return { ok: false, variantId, family, design: defaultDesignForFamily(family, bp), error: patched.error };
  }
  const appliedCheck = applyDesignVariant(bp, variantId, { force: false });
  const render = renderComposedDocument(patched.blueprint, ctx, patched.blueprint.design);
  return {
    ok: true,
    variantId,
    family,
    design: patched.blueprint.design!,
    render,
    blockedByLock: !appliedCheck.ok && /locked/i.test(appliedCheck.error || ''),
  };
}
