/* Composition Engine 2: Specialised Visual Document Systems.
   Supports Academic Records (Marksheets/Transcripts with explicit-only deterministic calculations),
   Certificates (Portrait/Landscape A4 visual canvas), Identity Cards (fixed CR80 front/back),
   and Structured Financial layouts — reusing QuikTools styling classes without duplicating logic. */
import { escapeHtml } from '../../util/misc';
import type { CompositionThemeTokens } from '../flow/themes';
import type {
  AcademicRecordData,
  AcademicSubjectRow,
  CompositionRenderResult,
  DesignSpec,
  GradingRules,
  IdentityCardData,
} from '../types';

export interface ComputedSubjectRow extends AcademicSubjectRow {
  computedTotal?: number;
  computedGrade?: string;
}

export interface ComputedAcademicSummary {
  totalMax: number;
  totalObtained: number;
  percentage?: number;
  grade?: string;
  result?: string;
  usedRules: boolean;
}

/** Deterministic calculation for academic records ONLY when applicable grading rules or numeric inputs exist.
 *  Never invents marks, grades, qualifications, or applies a guessed universal grade formula. */
export function computeAcademicSummary(
  rows: AcademicSubjectRow[],
  rules?: GradingRules,
  userEnteredGrade?: string,
  userEnteredResult?: string,
): { rows: ComputedSubjectRow[]; summary: ComputedAcademicSummary } {
  let totalMax = 0;
  let totalObtained = 0;
  let hasMax = false;
  let hasObtained = false;

  const computedRows: ComputedSubjectRow[] = rows.map((row) => {
    const out: ComputedSubjectRow = { ...row };
    // Preserve user-entered obtainedMarks; only add internal + external if both exist and obtainedMarks is unset
    const effectiveObtained = row.obtainedMarks !== undefined
      ? row.obtainedMarks
      : (row.internalMarks !== undefined || row.externalMarks !== undefined
          ? (row.internalMarks || 0) + (row.externalMarks || 0)
          : undefined);
    if (effectiveObtained !== undefined) {
      out.computedTotal = effectiveObtained;
      totalObtained += effectiveObtained;
      hasObtained = true;
    }
    if (row.maxMarks !== undefined) {
      totalMax += row.maxMarks;
      hasMax = true;
    }
    // Preserve user-entered grade; only derive row grade when explicit gradingRules are configured
    if (!row.grade && rules && effectiveObtained !== undefined && row.maxMarks && row.maxMarks > 0) {
      const pct = (effectiveObtained / row.maxMarks) * 100;
      const sorted = [...rules.thresholds].sort((a, b) => b.minPct - a.minPct);
      const hit = sorted.find((th) => pct >= th.minPct);
      if (hit) out.computedGrade = hit.grade;
    }
    return out;
  });

  const percentage = hasMax && hasObtained && totalMax > 0 ? Math.round((totalObtained / totalMax) * 10000) / 100 : undefined;
  let grade = userEnteredGrade;
  let result = userEnteredResult;

  if (rules && percentage !== undefined) {
    if (!grade) {
      const sorted = [...rules.thresholds].sort((a, b) => b.minPct - a.minPct);
      const hit = sorted.find((th) => percentage >= th.minPct);
      if (hit) grade = hit.grade;
    }
    if (!result) {
      result = percentage >= rules.passMinPct ? 'PASS' : 'FAIL';
    }
  }

  return {
    rows: computedRows,
    summary: {
      totalMax: hasMax ? totalMax : 0,
      totalObtained: hasObtained ? totalObtained : 0,
      percentage,
      grade,
      result,
      usedRules: Boolean(rules),
    },
  };
}

/** 2A. Academic Marksheets & Transcripts */
export function renderAcademicRecordHtml(
  record: AcademicRecordData,
  design: DesignSpec,
  tokens: CompositionThemeTokens,
  opts: { brand?: Record<string, unknown>; title?: string } = {},
): CompositionRenderResult {
  const esc = escapeHtml;
  const t = tokens.theme;
  const variant = design.layoutVariant || 'classic_marksheet';
  const orientation = design.orientation || 'portrait';
  const isBordered = variant === 'bordered_transcript';
  const isCompact = variant === 'compact_tabular';
  const { rows, summary } = computeAcademicSummary(
    record.subjects || [],
    record.gradingRules,
    record.userEnteredGrade,
    record.userEnteredResult,
  );
  const brand = opts.brand || {};
  const showInternalExternal = rows.some((r) => r.internalMarks !== undefined || r.externalMarks !== undefined);
  const showCredits = rows.some((r) => r.credits !== undefined);

  const instName = record.institution || String(brand.name || '[Institution Name]');
  const examTitle = record.examTitle || opts.title || 'Statement of Marks';

  const frameStyle = isBordered
    ? `border:2px double ${t.accent};padding:18px;border-radius:${tokens.borderRadius};`
    : `padding:4px 0;`;

  const html = `<article class="slip doc-marksheet qt-comp-academic qt-var-${esc(variant)}" style="--ax-accent:${esc(t.accent)};font-family:${esc(t.fontBody)};color:${t.text}" data-family="academic_record" data-orientation="${orientation}">
    <div style="${frameStyle}">
      <header class="ms-head" style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1.5px solid ${t.accent};padding-bottom:10px;margin-bottom:12px">
        <div>
          <h1 style="margin:0;font-family:${esc(t.fontHeading)};font-size:15pt;color:${t.accent}">${esc(instName)}</h1>
          ${brand.address ? `<p style="margin:2px 0 0;font-size:8.5pt;color:${t.muted}">${esc(String(brand.address))}</p>` : ''}
        </div>
        <div style="text-align:right;font-size:9pt">
          <b>${esc(examTitle)}</b>
          ${record.academicYear ? `<div style="color:${t.muted}">Session ${esc(record.academicYear)}</div>` : ''}
        </div>
      </header>

      <table class="ms-info" style="width:100%;margin-bottom:12px;font-size:9.5pt">
        <tbody>
          <tr>
            <td class="k">Student Name</td><td class="v"><b>${esc(record.studentName || '[Student Name]')}</b></td>
            <td class="k">Roll / ID No.</td><td class="v">${esc(record.studentId || '[Student ID]')}</td>
          </tr>
          <tr>
            <td class="k">Programme</td><td class="v">${esc(record.programme || '[Programme]')}</td>
            <td class="k">Semester / Year</td><td class="v">${esc(record.semester || record.academicYear || '—')}</td>
          </tr>
        </tbody>
      </table>

      <table class="ms-table" style="width:100%;border-collapse:collapse;font-size:${isCompact ? '8.5pt' : '9.5pt'}">
        <thead>
          <tr style="background:${t.surface}">
            <th style="text-align:left;padding:6px">Code</th>
            <th style="text-align:left;padding:6px">Subject</th>
            ${showInternalExternal ? '<th class="num" style="padding:6px">Internal</th><th class="num" style="padding:6px">External</th>' : ''}
            <th class="num" style="padding:6px">Max Marks</th>
            <th class="num" style="padding:6px">Obtained</th>
            ${showCredits ? '<th class="num" style="padding:6px">Credits</th>' : ''}
            <th class="num" style="padding:6px">Grade</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length ? rows.map((r) => `<tr>
            <td style="padding:5px 6px;border-bottom:1px solid ${t.border}">${esc(r.code || '—')}</td>
            <td style="padding:5px 6px;border-bottom:1px solid ${t.border}">${esc(r.subject)}</td>
            ${showInternalExternal ? `<td class="num" style="padding:5px 6px;border-bottom:1px solid ${t.border}">${r.internalMarks ?? '—'}</td><td class="num" style="padding:5px 6px;border-bottom:1px solid ${t.border}">${r.externalMarks ?? '—'}</td>` : ''}
            <td class="num" style="padding:5px 6px;border-bottom:1px solid ${t.border}">${r.maxMarks ?? '—'}</td>
            <td class="num" style="padding:5px 6px;border-bottom:1px solid ${t.border}">${r.computedTotal ?? r.obtainedMarks ?? '—'}</td>
            ${showCredits ? `<td class="num" style="padding:5px 6px;border-bottom:1px solid ${t.border}">${r.credits ?? '—'}</td>` : ''}
            <td class="num" style="padding:5px 6px;border-bottom:1px solid ${t.border}">${esc(r.grade || r.computedGrade || '—')}</td>
          </tr>`).join('') : `<tr><td colspan="${showInternalExternal ? 8 : 6}" style="padding:10px;text-align:center;color:${t.muted}">Add subjects and marks in Details</td></tr>`}
        </tbody>
        ${summary.totalMax || summary.totalObtained ? `<tfoot>
          <tr class="total" style="font-weight:700;background:${t.surface}">
            <td colspan="${showInternalExternal ? 4 : 2}" style="padding:6px">Aggregate Total</td>
            <td class="num" style="padding:6px">${summary.totalMax || '—'}</td>
            <td class="num" style="padding:6px">${summary.totalObtained || '—'}</td>
            ${showCredits ? '<td></td>' : ''}
            <td class="num" style="padding:6px">${esc(summary.grade || '—')}</td>
          </tr>
        </tfoot>` : ''}
      </table>

      <div class="ms-summary" style="margin-top:12px;display:flex;gap:18px;flex-wrap:wrap;padding:8px 10px;background:${t.surface};border:1px solid ${t.border};border-radius:${tokens.borderRadius}">
        ${summary.percentage !== undefined ? `<div><span>Percentage: </span><b>${summary.percentage.toFixed(2)}%</b></div>` : ''}
        ${summary.result ? `<div><span>Result: </span><b>${esc(summary.result)}</b></div>` : ''}
        ${summary.grade ? `<div><span>Overall Grade: </span><b>${esc(summary.grade)}</b></div>` : ''}
        <div><span>Subjects: </span><b>${rows.length}</b></div>
      </div>

      <footer style="margin-top:18px;display:flex;justify-content:space-between;align-items:flex-end;font-size:8.5pt;color:${t.muted}">
        <div>Date of Issue: ${esc(record.issueDate || '[Issue Date]')}${record.verificationCode ? ` · Ref: ${esc(record.verificationCode)}` : ''}</div>
        <div style="text-align:right"><b>Controller of Examinations</b></div>
      </footer>
    </div>
  </article>`;

  return {
    html,
    family: 'academic_record',
    pageCount: Math.max(1, Math.ceil(Math.max(1, rows.length) / 24)),
    orientation,
    warnings: [],
  };
}

export interface CertificateRenderInput {
  issuingAuthority: string;
  heading: string;
  recipientName: string;
  qualificationOrReason: string;
  statement: string;
  completionDate?: string;
  issueDate?: string;
  referenceNumber?: string;
  signatoryName?: string;
  signatoryRole?: string;
  verificationCode?: string;
  logoDataUrl?: string;
}

/** 2B & 2D. Visual Canvas Certificate (Degree, Graduation, Experience, Bonafide, Award) */
export function renderCertificateHtml(
  cert: CertificateRenderInput,
  design: DesignSpec,
  tokens: CompositionThemeTokens,
): CompositionRenderResult {
  const esc = escapeHtml;
  const t = tokens.theme;
  const variant = design.layoutVariant || 'bordered_certificate';
  const orientation = design.orientation || 'landscape';
  const borderCss = variant === 'minimal_certificate'
    ? `border-top:4px solid ${t.accent};border-bottom:4px solid ${t.accent};`
    : variant === 'modern_geometric'
      ? `border:2px solid ${t.accent};background:linear-gradient(135deg, ${t.surface} 0%, ${t.background} 55%, ${t.surface} 100%);`
      : variant === 'academic_ceremonial'
        ? `border:6px double ${t.accent};outline:2px solid ${t.border};outline-offset:-10px;`
        : `border:3px double ${t.accent};`;

  const logo = cert.logoDataUrl && /^data:image\//.test(cert.logoDataUrl)
    ? `<img src="${esc(cert.logoDataUrl)}" alt="" style="max-height:48px;margin-bottom:8px" />`
    : '';

  const html = `<article class="slip doc-cert qt-comp-cert qt-var-${esc(variant)}" style="--ax-accent:${esc(t.accent)};font-family:${esc(t.fontBody)};color:${t.text}" data-family="certificate" data-orientation="${orientation}">
    <div style="${borderCss}padding:28px 34px;border-radius:${tokens.borderRadius};text-align:center">
      ${logo}
      <div style="font-size:9.5pt;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:${t.accent}">${esc(cert.issuingAuthority || '[Issuing Organisation]')}</div>
      <h1 style="margin:10px 0 6px;font-family:${esc(t.fontHeading)};font-size:22pt;color:${t.text}">${esc(cert.heading || 'Certificate')}</h1>
      <div style="width:68px;height:2px;background:${t.accent};margin:8px auto 18px"></div>

      <p style="margin:0 0 8px;font-size:10.5pt;color:${t.muted}">This is proudly presented to</p>
      <div style="font-family:${esc(t.fontHeading)};font-size:20pt;font-weight:700;color:${t.accent};margin-bottom:10px">${esc(cert.recipientName || '[Recipient Name]')}</div>
      ${cert.qualificationOrReason ? `<div style="font-size:11.5pt;font-weight:600;color:${t.text};margin-bottom:10px">${esc(cert.qualificationOrReason)}</div>` : ''}
      <p style="margin:0 auto 22px;max-width:520px;font-size:10.5pt;line-height:1.6;color:${t.text}">${esc(cert.statement || '[Certificate statement]')}</p>

      <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:20px;margin-top:24px;padding-top:14px;border-top:1px solid ${t.border};font-size:9pt;text-align:left">
        <div>
          ${cert.completionDate ? `<div><b>Date of Completion:</b> ${esc(cert.completionDate)}</div>` : ''}
          <div><b>Issue Date:</b> ${esc(cert.issueDate || '[Issue Date]')}</div>
          ${cert.referenceNumber ? `<div><b>Ref. No.:</b> ${esc(cert.referenceNumber)}</div>` : ''}
        </div>
        <div style="text-align:center">
          <div style="display:inline-flex;align-items:center;justify-content:center;width:54px;height:54px;border:1.5px dashed ${t.accent};border-radius:50%;font-size:7pt;font-weight:700;color:${t.accent};text-transform:uppercase">Seal</div>
        </div>
        <div style="text-align:right;min-width:150px">
          <div style="border-top:1px solid ${t.text};padding-top:4px;font-weight:700">${esc(cert.signatoryName || '[Authorised Signatory]')}</div>
          ${cert.signatoryRole ? `<div style="font-size:8pt;color:${t.muted}">${esc(cert.signatoryRole)}</div>` : ''}
        </div>
      </div>
    </div>
  </article>`;

  return { html, family: 'certificate', pageCount: 1, orientation, warnings: [] };
}

/** 2C. Identity Card Fixed-Size Composition Engine (Portrait & Landscape, Front & Back) */
export function renderIdentityCardHtml(
  card: IdentityCardData,
  design: DesignSpec,
  tokens: CompositionThemeTokens,
): CompositionRenderResult {
  const esc = escapeHtml;
  const t = tokens.theme;
  const variant = design.layoutVariant || 'corporate_id';
  const orientation = design.orientation || 'portrait';
  const side = design.cardSide || 'both';
  const wMm = card.dimensionsMm?.width ?? (orientation === 'landscape' ? 85.6 : 53.98);
  const hMm = card.dimensionsMm?.height ?? (orientation === 'landscape' ? 53.98 : 85.6);

  const photoHtml = card.photoUrl && /^data:image\//.test(card.photoUrl)
    ? `<img src="${esc(card.photoUrl)}" alt="Photo" style="width:100%;height:100%;object-fit:cover" />`
    : `<span style="font-size:8pt;color:${t.muted}">PHOTO</span>`;

  const headerBand = variant === 'minimal_id'
    ? `border-bottom:2px solid ${t.accent};background:${t.background};color:${t.text};`
    : `background:${t.accent};color:${t.accentText};`;

  const frontHtml = `<div class="qt-id-card qt-id-front qt-var-${esc(variant)}" style="width:${Math.round(wMm * 3.8)}px;min-height:${Math.round(hMm * 3.8)}px;border:1px solid ${t.border};border-radius:10px;overflow:hidden;background:${t.background};display:flex;flex-direction:column;justify-content:space-between">
    <div style="${headerBand}padding:10px 12px;text-align:center">
      <div style="font-size:9.5pt;font-weight:700;letter-spacing:.06em;text-transform:uppercase">${esc(card.organisation || '[Organisation]')}</div>
    </div>
    <div style="padding:12px;display:flex;flex-direction:${orientation === 'landscape' ? 'row' : 'column'};align-items:center;gap:10px;text-align:${orientation === 'landscape' ? 'left' : 'center'}">
      <div style="width:74px;height:86px;border-radius:6px;border:1px solid ${t.border};background:${t.surface};overflow:hidden;display:grid;place-items:center;flex:0 0 auto">${photoHtml}</div>
      <div style="min-width:0">
        <div style="font-family:${esc(t.fontHeading)};font-size:11.5pt;font-weight:700;color:${t.text}">${esc(card.personName || '[Full Name]')}</div>
        <div style="font-size:9pt;color:${t.accent};font-weight:600;margin-top:2px">${esc(card.designation || '[Role / Designation]')}</div>
        ${card.department ? `<div style="font-size:8.2pt;color:${t.muted};margin-top:2px">${esc(card.department)}</div>` : ''}
        <div style="font-size:8.5pt;color:${t.text};margin-top:5px"><b>ID:</b> ${esc(card.idNumber || '[ID Number]')}</div>
      </div>
    </div>
    <div style="padding:7px 12px;background:${t.surface};border-top:1px solid ${t.border};display:flex;justify-content:space-between;font-size:7.8pt;color:${t.muted}">
      <span>${card.validUntil ? `Valid thru ${esc(card.validUntil)}` : 'Official Credential'}</span>
      <span>${esc(card.contact || '')}</span>
    </div>
  </div>`;

  const backHtml = `<div class="qt-id-card qt-id-back qt-var-${esc(variant)}" style="width:${Math.round(wMm * 3.8)}px;min-height:${Math.round(hMm * 3.8)}px;border:1px solid ${t.border};border-radius:10px;overflow:hidden;background:${t.background};padding:12px;display:flex;flex-direction:column;justify-content:space-between;font-size:8.5pt;color:${t.text}">
    <div>
      <div style="font-weight:700;color:${t.accent};margin-bottom:6px;text-transform:uppercase;font-size:8pt;letter-spacing:.08em">Verification &amp; Contact</div>
      ${card.address ? `<div style="margin-bottom:5px;color:${t.muted}"><b>Address:</b> ${esc(card.address)}</div>` : ''}
      ${card.emergencyContact ? `<div style="margin-bottom:5px;color:${t.text}"><b>Emergency:</b> ${esc(card.emergencyContact)}</div>` : ''}
      ${card.validFrom ? `<div style="margin-bottom:5px;color:${t.muted}"><b>Issued:</b> ${esc(card.validFrom)}</div>` : ''}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid ${t.border};padding-top:8px">
      <div style="display:inline-grid;place-items:center;width:44px;height:44px;border:1px dashed ${t.accent};font-size:7pt;font-weight:700;color:${t.accent}">QR</div>
      <div style="font-size:7.5pt;color:${t.muted};text-align:right">${esc(card.verificationCode || card.idNumber || 'Verified ID')}</div>
    </div>
  </div>`;

  const cardsHtml = side === 'front' ? frontHtml : side === 'back' ? backHtml : `${frontHtml}${backHtml}`;
  const html = `<article class="slip qt-comp-idcard" style="font-family:${esc(t.fontBody)}" data-family="identity_card" data-orientation="${orientation}">
    <div style="display:flex;flex-wrap:wrap;gap:18px;justify-content:center;align-items:flex-start">${cardsHtml}</div>
  </article>`;

  return { html, family: 'identity_card', pageCount: 1, orientation, warnings: [] };
}
