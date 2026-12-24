/* Explicit document-family renderer dispatch + Flow composition renderer.
   Dispatches on DocumentFamily (not merely mode === 'dynamic'), keeping design and content strictly separate. */
import type { DocumentBlueprint } from '../artifacts/document-engine';
import { renderCustomDocHtml } from '../artifacts/document-engine';
import { escapeHtml } from '../util/misc';
import { resolveCompositionTheme } from './flow/themes';
import { renderContentBlock, renderFlowFooter, renderFlowHeader } from './flow/registries';
import { renderAcademicRecordHtml, renderCertificateHtml, renderIdentityCardHtml } from './specialised/engines';
import type {
  CompositionRenderResult,
  ContentBlock,
  DesignSpec,
  DocumentFamily,
} from './types';

export interface DispatchContext {
  brand?: Record<string, unknown>;
  missingChips?: boolean;
}

/** Determine explicit composition family for any DocumentBlueprint or legacy type. */
export function resolveDocumentFamily(bpOrDoc: Partial<DocumentBlueprint> & { docType?: string; type?: string }): DocumentFamily {
  if (bpOrDoc.documentFamily) return bpOrDoc.documentFamily;
  const dt = String(bpOrDoc.docType || bpOrDoc.type || '').toLowerCase();
  if (/(marksheet|transcript|grade.?report|report.?card)/i.test(dt) || bpOrDoc.academicRecord) {
    return 'academic_record';
  }
  if (/(certificate|degree|diploma|bonafide|experience_letter)/i.test(dt)) {
    return 'certificate';
  }
  if (/(id_card|identity_card|visitor_pass|membership_card|badge)/i.test(dt) || bpOrDoc.identityCard) {
    return 'identity_card';
  }
  if (/(invoice|payslip|salary|receipt|proforma|purchase_order|financial)/i.test(dt)) {
    return 'structured_financial';
  }
  return 'flow_document';
}

export function defaultDesignForFamily(family: DocumentFamily, bp?: Partial<DocumentBlueprint>): DesignSpec {
  if (bp?.design) return bp.design;
  const isPersonal = Boolean(bp?.hideBrandHeader);
  switch (family) {
    case 'academic_record':
      return { version: 1, themeId: 'corporate_slate', layoutVariant: 'classic_marksheet', orientation: 'portrait', density: 'comfortable' };
    case 'certificate':
      return { version: 1, themeId: 'editorial_serif', layoutVariant: 'bordered_certificate', orientation: 'landscape', density: 'comfortable' };
    case 'identity_card':
      return { version: 1, themeId: 'corporate_slate', layoutVariant: 'corporate_id', orientation: 'portrait', cardSide: 'both', density: 'compact' };
    case 'structured_financial':
      return { version: 1, themeId: 'corporate_slate', headerVariant: 'split', footerVariant: 'reference', layoutVariant: 'structured_invoice', density: 'comfortable' };
    default:
      return {
        version: 1,
        themeId: 'clean_minimal',
        headerVariant: isPersonal ? 'minimal' : 'split',
        footerVariant: isPersonal ? 'none' : 'minimal_page',
        headerFirstPageDifferent: true,
        footerFirstPageDifferent: false,
        density: 'comfortable',
      };
  }
}

function blocksFromSections(bp: DocumentBlueprint): ContentBlock[] {
  if (bp.blocks && bp.blocks.length) return bp.blocks;
  const blocks: ContentBlock[] = [];
  (bp.sections || []).forEach((s) => {
    if (s.heading && s.id !== 'body') {
      blocks.push({ id: `${s.id}_h`, type: 'subheading', source: 'ai', spacing: 'tight', data: { text: s.heading } });
    }
    blocks.push({
      id: `${s.id}_p`,
      type: s.id === 'recipient' ? 'address_block' : 'paragraph',
      source: 'ai',
      spacing: s.id === 'header' ? 'tight' : 'normal',
      data: { text: s.bodyTemplate },
    });
  });
  return blocks;
}

/** Flow Document Renderer (4 Layers: Theme + Header + Footer + Body Blocks) */
export function renderFlowDocumentHtml(
  bp: DocumentBlueprint,
  design: DesignSpec,
  ctx: DispatchContext = {},
): CompositionRenderResult {
  const tokens = resolveCompositionTheme(design.themeId, design.density || 'comfortable');
  const brand = ctx.brand || {};
  const vals = bp.values || {};
  const hideBrand = Boolean(bp.hideBrandHeader);

  const headerHtml = renderFlowHeader(
    design.headerVariant || (hideBrand ? 'minimal' : 'split'),
    {
      logoDataUrl: !hideBrand && typeof brand.logo === 'string' ? brand.logo : undefined,
      orgName: !hideBrand ? String(brand.name || vals['issuer.name'] || '') : String(vals.sender_name || ''),
      address: !hideBrand ? String(brand.address || '') : String(vals.sender_address || ''),
      contact: !hideBrand ? [brand.phone, brand.email].filter(Boolean).join(' · ') : String(vals.contact_details || ''),
      title: bp.title,
      date: String(vals.letter_date || vals.date || ''),
      refNo: String(vals.refNo || vals.consignment_number || ''),
      separator: design.showHeaderSeparator,
      pageNumber: 1,
      isFirstPage: true,
    },
    tokens,
    { firstPageDifferent: design.headerFirstPageDifferent },
  );

  const blocks = blocksFromSections(bp);
  const bodyHtml = blocks.map((b) => renderContentBlock(b, tokens)).join('\n');

  const footerHtml = renderFlowFooter(
    design.footerVariant || (hideBrand ? 'none' : 'minimal_page'),
    {
      pageNumber: 1,
      totalPages: 1,
      docTitle: bp.title,
      orgName: !hideBrand ? String(brand.name || '') : '',
      contact: !hideBrand ? [brand.phone, brand.email].filter(Boolean).join(' · ') : '',
      refNo: String(vals.refNo || ''),
      separator: design.showFooterSeparator,
      isFirstPage: true,
    },
    tokens,
    { firstPageDifferent: design.footerFirstPageDifferent },
  );

  const t = tokens.theme;
  const html = `<article class="slip doc-letter qt-comp-flow" style="--ax-accent:${escapeHtml(t.accent)};background:${t.background};color:${t.text};font-family:${escapeHtml(t.fontBody)}" data-family="flow_document" data-theme="${escapeHtml(tokens.id)}">
    ${headerHtml}
    <div class="qt-flow-body">${bodyHtml}</div>
    ${footerHtml}
  </article>`;

  return { html, family: 'flow_document', pageCount: 1, orientation: design.orientation || 'portrait', warnings: [] };
}

/** Family-based composition renderer dispatcher. Falls back safely to renderCustomDocHtml when needed. */
export function renderComposedDocument(
  bp: DocumentBlueprint,
  ctx: DispatchContext = {},
  designOverride?: DesignSpec,
): CompositionRenderResult {
  const family = resolveDocumentFamily(bp);
  const design = designOverride || defaultDesignForFamily(family, bp);
  const tokens = resolveCompositionTheme(design.themeId, design.density || 'comfortable');
  const vals = bp.values || {};
  const brand = ctx.brand || {};

  if (family === 'academic_record') {
    const rec = bp.academicRecord || {
      institution: String(vals.institution || brand.name || ''),
      examTitle: String(vals.exam_title || bp.title || 'Statement of Marks'),
      studentName: String(vals.student_name || ''),
      studentId: String(vals.student_id || vals.roll_number || ''),
      academicYear: String(vals.academic_year || ''),
      programme: String(vals.programme || vals.course || ''),
      semester: String(vals.semester || ''),
      issueDate: String(vals.issue_date || vals.letter_date || ''),
      subjects: [],
    };
    return renderAcademicRecordHtml(rec, design, tokens, { brand, title: bp.title });
  }

  if (family === 'certificate') {
    return renderCertificateHtml({
      issuingAuthority: String(vals.issuing_authority || vals.institution || brand.name || ''),
      heading: String(vals.certificate_title || bp.title || 'Certificate'),
      recipientName: String(vals.recipient_name || vals.applicant_name || vals.candidate_name || ''),
      qualificationOrReason: String(vals.qualification || vals.programme || vals.award_reason || ''),
      statement: String(vals.statement || bp.sections.find((s) => s.id === 'body')?.bodyTemplate || bp.purpose || ''),
      completionDate: vals.completion_date ? String(vals.completion_date) : undefined,
      issueDate: String(vals.issue_date || vals.letter_date || ''),
      referenceNumber: vals.reference_number ? String(vals.reference_number) : undefined,
      signatoryName: String(vals.signatory_name || brand.signatoryName || ''),
      signatoryRole: String(vals.signatory_role || brand.signatoryRole || ''),
      logoDataUrl: !bp.hideBrandHeader && typeof brand.logo === 'string' ? brand.logo : undefined,
    }, design, tokens);
  }

  if (family === 'identity_card') {
    const card = bp.identityCard || {
      organisation: String(vals.organisation || brand.name || ''),
      personName: String(vals.person_name || vals.full_name || ''),
      designation: String(vals.designation || vals.role || ''),
      idNumber: String(vals.id_number || ''),
      department: String(vals.department || ''),
      validFrom: vals.valid_from ? String(vals.valid_from) : undefined,
      validUntil: vals.valid_until ? String(vals.valid_until) : undefined,
      contact: vals.contact ? String(vals.contact) : undefined,
      address: vals.address ? String(vals.address) : undefined,
      emergencyContact: vals.emergency_contact ? String(vals.emergency_contact) : undefined,
      photoUrl: typeof vals.photo_url === 'string' ? vals.photo_url : undefined,
    };
    return renderIdentityCardHtml(card, design, tokens);
  }

  if (family === 'structured_financial' || (!bp.design && !bp.documentFamily && bp.mode !== 'dynamic')) {
    return {
      html: renderCustomDocHtml(bp, ctx),
      family,
      pageCount: 1,
      orientation: design.orientation || 'portrait',
      warnings: [],
    };
  }

  return renderFlowDocumentHtml(bp, design, ctx);
}
