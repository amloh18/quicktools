/* Flow-Based Composition Engine (Layers 2, 3 & 4):
   Independent Header Registry, Footer Registry, and Typed Content Block Renderers. */
import { escapeHtml } from '../../util/misc';
import { pickFontFamily, detectScript } from '../../docgen/design/theme';
import { renderChartSvg, validateChartSpec } from '../../docgen/visuals/charts';
import type { CompositionThemeTokens } from './themes';
import type { ContentBlock, FooterVariantId, HeaderVariantId } from '../types';

export interface FlowHeaderInput {
  logoDataUrl?: string;
  orgName?: string;
  address?: string;
  contact?: string;
  title?: string;
  subtitle?: string;
  date?: string;
  refNo?: string;
  separator?: boolean;
  pageNumber?: number;
  isFirstPage?: boolean;
}

export interface FlowFooterInput {
  pageNumber: number;
  totalPages: number;
  docTitle?: string;
  orgName?: string;
  contact?: string;
  refNo?: string;
  logoDataUrl?: string;
  confidentialityNote?: string;
  separator?: boolean;
  isFirstPage?: boolean;
}

export interface HeaderVariantMeta {
  id: HeaderVariantId;
  label: string;
  description: string;
}

export interface FooterVariantMeta {
  id: FooterVariantId;
  label: string;
  description: string;
}

export const HEADER_REGISTRY: HeaderVariantMeta[] = [
  { id: 'split', label: 'Split header', description: 'Logo and organisation details on opposite sides' },
  { id: 'centered', label: 'Centered header', description: 'Centered logo, organisation title, and metadata' },
  { id: 'minimal', label: 'Minimal header', description: 'Typography-led title without large branding' },
  { id: 'accent_banner', label: 'Accent banner', description: 'Coloured horizontal band across the top' },
  { id: 'editorial', label: 'Editorial header', description: 'Prominent serif title with restrained organisation line' },
  { id: 'compact', label: 'Compact header', description: 'Single-line low-height header for continuation pages' },
  { id: 'none', label: 'No header', description: 'Omit header for plain correspondence' },
];

export const FOOTER_REGISTRY: FooterVariantMeta[] = [
  { id: 'minimal_page', label: 'Minimal page number', description: 'Page number aligned unobtrusively' },
  { id: 'page_title', label: 'Page number & title', description: 'Document title paired with page count' },
  { id: 'org_contact', label: 'Organisation contact', description: 'Organisation details and contact line' },
  { id: 'full_band', label: 'Full-width footer band', description: 'Tinted full-width footer summary strip' },
  { id: 'confidentiality', label: 'Confidentiality footer', description: 'Confidentiality notice with page count' },
  { id: 'reference', label: 'Reference information', description: 'Document reference, date, and page count' },
  { id: 'none', label: 'No footer', description: 'Omit footer completely' },
];

function safeLogoHtml(url: string | undefined, maxPx = 42): string {
  if (!url || !/^data:image\//.test(url)) return '';
  return `<img class="qt-flow-logo" src="${escapeHtml(url)}" alt="" style="max-height:${maxPx}px;width:auto;object-fit:contain" />`;
}

/** Layer 2: Render Flow Header according to variant + tokens, supporting first/continuation pages. */
export function renderFlowHeader(
  variant: HeaderVariantId,
  data: FlowHeaderInput,
  tokens: CompositionThemeTokens,
  opts: { firstPageDifferent?: boolean } = {},
): string {
  const effectiveVariant: HeaderVariantId =
    data.isFirstPage === false && opts.firstPageDifferent && variant !== 'none'
      ? 'compact'
      : variant;

  if (effectiveVariant === 'none') return '';

  const t = tokens.theme;
  const esc = escapeHtml;
  const sep = data.separator !== false ? `border-bottom:${tokens.borderWidth} ${tokens.dividerStyle} ${t.border};` : '';
  const logo = safeLogoHtml(data.logoDataUrl, effectiveVariant === 'compact' ? 24 : 40);
  const metaParts = [
    data.refNo ? `<span><b>Ref.</b> ${esc(data.refNo)}</span>` : '',
    data.date ? `<span><b>Date</b> ${esc(data.date)}</span>` : '',
  ].filter(Boolean).join(' · ');

  if (effectiveVariant === 'compact') {
    return `<header class="qt-hdr qt-hdr-compact" style="display:flex;justify-content:space-between;align-items:center;padding-bottom:${tokens.spacingScale.sm};margin-bottom:${tokens.spacingScale.md};font-size:9.5pt;color:${t.muted};${sep}">
      <div style="display:flex;align-items:center;gap:8px">${logo}<b style="color:${t.text}">${esc(data.title || data.orgName || '')}</b></div>
      <div>${metaParts}</div>
    </header>`;
  }

  if (effectiveVariant === 'centered') {
    return `<header class="qt-hdr qt-hdr-centered" style="text-align:center;padding-bottom:${tokens.spacingScale.md};margin-bottom:${tokens.spacingScale.lg};${sep}">
      ${logo ? `<div style="margin-bottom:6px">${logo}</div>` : ''}
      ${data.orgName ? `<div style="font-weight:700;font-size:13pt;color:${t.text}">${esc(data.orgName)}</div>` : ''}
      ${data.address ? `<div style="font-size:9pt;color:${t.muted};margin-top:2px">${esc(data.address)}</div>` : ''}
      ${data.contact ? `<div style="font-size:8.5pt;color:${t.muted};margin-top:2px">${esc(data.contact)}</div>` : ''}
      ${data.title ? `<h1 style="margin:10px 0 2px;font-family:${esc(t.fontHeading)};font-size:${tokens.typography.h1}pt;color:${t.accent}">${esc(data.title)}</h1>` : ''}
      ${data.subtitle ? `<div style="font-size:10pt;color:${t.muted}">${esc(data.subtitle)}</div>` : ''}
      ${metaParts ? `<div style="margin-top:6px;font-size:8.8pt;color:${t.muted}">${metaParts}</div>` : ''}
    </header>`;
  }

  if (effectiveVariant === 'accent_banner') {
    return `<header class="qt-hdr qt-hdr-banner" style="background:${t.accent};color:${t.accentText};padding:${tokens.spacingScale.md} ${tokens.spacingScale.lg};border-radius:${tokens.borderRadius};margin-bottom:${tokens.spacingScale.lg};display:flex;justify-content:space-between;align-items:center;gap:14px">
      <div style="display:flex;align-items:center;gap:12px">
        ${logo}
        <div>
          ${data.orgName ? `<div style="font-size:9pt;letter-spacing:.08em;text-transform:uppercase;opacity:.88">${esc(data.orgName)}</div>` : ''}
          <h1 style="margin:2px 0 0;font-family:${esc(t.fontHeading)};font-size:${tokens.typography.h1}pt;color:${t.accentText}">${esc(data.title || data.orgName || '')}</h1>
          ${data.subtitle ? `<div style="font-size:9.5pt;opacity:.86;margin-top:2px">${esc(data.subtitle)}</div>` : ''}
        </div>
      </div>
      <div style="text-align:right;font-size:8.8pt;opacity:.92">${metaParts}${data.contact ? `<div style="margin-top:2px">${esc(data.contact)}</div>` : ''}</div>
    </header>`;
  }

  if (effectiveVariant === 'editorial') {
    return `<header class="qt-hdr qt-hdr-editorial" style="padding-bottom:${tokens.spacingScale.md};margin-bottom:${tokens.spacingScale.lg};${sep}">
      ${data.orgName ? `<div style="font-size:8.5pt;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${t.accent}">${esc(data.orgName)}</div>` : ''}
      ${data.title ? `<h1 style="margin:6px 0 4px;font-family:${esc(t.fontHeading)};font-size:${tokens.typography.title}pt;line-height:1.12;color:${t.text}">${esc(data.title)}</h1>` : ''}
      ${data.subtitle ? `<p style="margin:0;font-size:10.5pt;color:${t.muted}">${esc(data.subtitle)}</p>` : ''}
      ${metaParts ? `<div style="margin-top:8px;font-size:9pt;color:${t.muted}">${metaParts}</div>` : ''}
    </header>`;
  }

  if (effectiveVariant === 'minimal') {
    return `<header class="qt-hdr qt-hdr-minimal" style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;padding-bottom:${tokens.spacingScale.sm};margin-bottom:${tokens.spacingScale.md};${sep}">
      <div>
        ${data.title ? `<h1 style="margin:0;font-family:${esc(t.fontHeading)};font-size:${tokens.typography.h1}pt;color:${t.text}">${esc(data.title)}</h1>` : ''}
        ${data.subtitle ? `<div style="font-size:9.5pt;color:${t.muted};margin-top:2px">${esc(data.subtitle)}</div>` : ''}
      </div>
      <div style="text-align:right;font-size:9pt;color:${t.muted};white-space:nowrap">${metaParts}</div>
    </header>`;
  }

  // Default: 'split'
  return `<header class="qt-hdr qt-hdr-split" style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:${tokens.spacingScale.md};margin-bottom:${tokens.spacingScale.lg};${sep}">
    <div style="display:flex;align-items:center;gap:10px">
      ${logo}
      <div>
        ${data.orgName ? `<div style="font-weight:700;font-size:12pt;color:${t.text}">${esc(data.orgName)}</div>` : ''}
        ${data.address ? `<div style="font-size:8.8pt;color:${t.muted}">${esc(data.address)}</div>` : ''}
        ${data.contact ? `<div style="font-size:8.5pt;color:${t.muted}">${esc(data.contact)}</div>` : ''}
      </div>
    </div>
    <div style="text-align:right">
      ${data.title ? `<div style="font-family:${esc(t.fontHeading)};font-weight:700;font-size:12.5pt;color:${t.accent}">${esc(data.title)}</div>` : ''}
      ${metaParts ? `<div style="font-size:8.8pt;color:${t.muted};margin-top:3px">${metaParts}</div>` : ''}
    </div>
  </header>`;
}

/** Layer 3: Render Flow Footer with optional first-page / continuation-page behavior. */
export function renderFlowFooter(
  variant: FooterVariantId,
  data: FlowFooterInput,
  tokens: CompositionThemeTokens,
  opts: { firstPageDifferent?: boolean } = {},
): string {
  const effective: FooterVariantId =
    data.isFirstPage && opts.firstPageDifferent && variant !== 'none'
      ? 'minimal_page'
      : variant;

  if (effective === 'none') return '';
  const t = tokens.theme;
  const esc = escapeHtml;
  const sep = data.separator !== false ? `border-top:${tokens.borderWidth} ${tokens.dividerStyle} ${t.border};` : '';
  const pgText = `Page ${data.pageNumber} of ${data.totalPages}`;

  if (effective === 'minimal_page') {
    return `<footer class="qt-ftr qt-ftr-min" style="margin-top:${tokens.spacingScale.xl};padding-top:${tokens.spacingScale.sm};${sep}text-align:right;font-size:8.5pt;color:${t.muted}">${pgText}</footer>`;
  }
  if (effective === 'page_title') {
    return `<footer class="qt-ftr qt-ftr-title" style="margin-top:${tokens.spacingScale.xl};padding-top:${tokens.spacingScale.sm};${sep}display:flex;justify-content:space-between;font-size:8.5pt;color:${t.muted}"><span>${esc(data.docTitle || '')}</span><span>${pgText}</span></footer>`;
  }
  if (effective === 'org_contact') {
    const info = [data.orgName, data.contact].filter(Boolean).map(esc).join(' · ');
    return `<footer class="qt-ftr qt-ftr-org" style="margin-top:${tokens.spacingScale.xl};padding-top:${tokens.spacingScale.sm};${sep}display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:8.5pt;color:${t.muted}"><span>${safeLogoHtml(data.logoDataUrl, 18)} ${info}</span><span>${pgText}</span></footer>`;
  }
  if (effective === 'full_band') {
    const info = [data.orgName, data.contact, data.refNo ? `Ref. ${data.refNo}` : ''].filter(Boolean).map(esc).join(' · ');
    return `<footer class="qt-ftr qt-ftr-band" style="margin-top:${tokens.spacingScale.xl};padding:${tokens.spacingScale.sm} ${tokens.spacingScale.md};background:${t.surface};border-radius:${tokens.borderRadius};display:flex;justify-content:space-between;font-size:8.5pt;color:${t.muted}"><span>${info || esc(data.docTitle || '')}</span><span>${pgText}</span></footer>`;
  }
  if (effective === 'confidentiality') {
    const note = data.confidentialityNote || 'Confidential — Intended solely for the named recipient.';
    return `<footer class="qt-ftr qt-ftr-conf" style="margin-top:${tokens.spacingScale.xl};padding-top:${tokens.spacingScale.sm};${sep}display:flex;justify-content:space-between;font-size:8pt;color:${t.muted}"><span>${esc(note)}</span><span>${pgText}</span></footer>`;
  }
  // 'reference'
  return `<footer class="qt-ftr qt-ftr-ref" style="margin-top:${tokens.spacingScale.xl};padding-top:${tokens.spacingScale.sm};${sep}display:flex;justify-content:space-between;font-size:8.5pt;color:${t.muted}"><span>${data.refNo ? `Ref. ${esc(data.refNo)}` : esc(data.docTitle || '')}</span><span>${pgText}</span></footer>`;
}

function spacingMargin(sp: ContentBlock['spacing'], tokens: CompositionThemeTokens): string {
  if (sp === 'none') return '0';
  if (sp === 'tight') return tokens.spacingScale.xs;
  if (sp === 'relaxed') return tokens.spacingScale.lg;
  return tokens.spacingScale.md;
}

/** Layer 4: Render any semantic ContentBlock using design tokens (never arbitrary AI coordinates). */
export function renderContentBlock(block: ContentBlock, tokens: CompositionThemeTokens): string {
  const esc = escapeHtml;
  const t = tokens.theme;
  const d = block.data || {};
  const mb = spacingMargin(block.spacing, tokens);
  const align = block.styleOverrides?.align ? `text-align:${block.styleOverrides.align};` : '';
  const bodyText = String(d.text ?? d.body ?? '');
  const bodyFont = pickFontFamily(detectScript(bodyText + String(d.title ?? '')), 'body', t);
  const headFont = pickFontFamily(detectScript(String(d.text ?? d.title ?? '')), 'heading', t);
  const wrapAttr = `data-block-id="${esc(block.id)}" data-block-type="${esc(block.type)}"`;

  switch (block.type) {
    case 'heading':
      return `<h2 ${wrapAttr} style="margin:0 0 ${mb};font-family:${esc(headFont)};font-size:${tokens.typography.h2}pt;color:${t.text};${align}">${esc(String(d.text || d.title || ''))}</h2>`;

    case 'subheading':
      return `<h3 ${wrapAttr} style="margin:0 0 ${mb};font-family:${esc(headFont)};font-size:${tokens.typography.h3}pt;color:${t.accent};${align}">${esc(String(d.text || d.title || ''))}</h3>`;

    case 'paragraph': {
      const paras = bodyText.split(/\n{2,}/).map((p) => `<p style="margin:0 0 ${tokens.spacingScale.sm};white-space:pre-line">${esc(p)}</p>`).join('');
      return `<div ${wrapAttr} style="margin:0 0 ${mb};font-family:${esc(bodyFont)};font-size:${tokens.typography.body}pt;line-height:${tokens.typography.lineHeight};color:${t.text};${align}">${paras}</div>`;
    }

    case 'bullet_list':
    case 'numbered_list': {
      const tag = block.type === 'numbered_list' ? 'ol' : 'ul';
      const items = Array.isArray(d.items) ? d.items : [];
      return `<${tag} ${wrapAttr} style="margin:0 0 ${mb};padding-left:18px;font-family:${esc(bodyFont)};font-size:${tokens.typography.body}pt;line-height:${tokens.typography.lineHeight};color:${t.text}">${items.map((it) => `<li style="margin-bottom:3px">${esc(String(it))}</li>`).join('')}</${tag}>`;
    }

    case 'quote':
      return `<blockquote ${wrapAttr} style="margin:0 0 ${mb};padding:${tokens.spacingScale.xs} ${tokens.spacingScale.md};border-left:3px solid ${t.accent};color:${t.muted};font-style:italic">${esc(bodyText)}</blockquote>`;

    case 'label_value':
      return `<div ${wrapAttr} style="margin:0 0 ${mb};display:flex;gap:8px;font-size:${tokens.typography.body}pt"><b style="color:${t.muted};min-width:120px">${esc(String(d.label || ''))}:</b><span style="color:${t.text}">${esc(String(d.value ?? ''))}</span></div>`;

    case 'caption':
      return `<figcaption ${wrapAttr} style="margin:0 0 ${mb};font-size:${tokens.typography.small}pt;color:${t.muted};${align}">${esc(bodyText)}</figcaption>`;

    case 'info_card':
    case 'callout':
    case 'warning_notice': {
      const isWarn = block.type === 'warning_notice' || block.styleOverrides?.tone === 'warning';
      const bg = isWarn ? '#fef3c7' : t.surface;
      const borderCol = isWarn ? '#d97706' : t.accent;
      return `<div ${wrapAttr} style="margin:0 0 ${mb};padding:${tokens.spacingScale.sm} ${tokens.spacingScale.md};background:${bg};border-left:3px solid ${borderCol};border-radius:${tokens.borderRadius};color:${t.text}">
        ${d.title ? `<div style="font-weight:700;font-size:10pt;margin-bottom:3px">${esc(String(d.title))}</div>` : ''}
        <div style="font-size:${tokens.typography.body}pt;line-height:1.45">${esc(bodyText)}</div>
      </div>`;
    }

    case 'two_column_details':
    case 'metadata_row': {
      const pairs = Array.isArray(d.items) ? d.items as Array<{ label: string; value: unknown }> : [];
      return `<div ${wrapAttr} style="margin:0 0 ${mb};display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:${tokens.spacingScale.xs} ${tokens.spacingScale.md};padding:${tokens.spacingScale.sm};background:${t.surface};border:1px solid ${t.border};border-radius:${tokens.borderRadius};font-size:9.5pt">
        ${pairs.map((p) => `<div><span style="color:${t.muted}">${esc(p.label)}: </span><b style="color:${t.text}">${esc(String(p.value ?? '—'))}</b></div>`).join('')}
      </div>`;
    }

    case 'address_block':
    case 'contact_block':
      return `<div ${wrapAttr} style="margin:0 0 ${mb};font-size:${tokens.typography.body}pt;line-height:1.45;color:${t.text};white-space:pre-line">
        ${d.heading ? `<div style="font-size:8.5pt;text-transform:uppercase;letter-spacing:.08em;color:${t.muted};margin-bottom:2px">${esc(String(d.heading))}</div>` : ''}
        ${esc(String(d.name ? `${d.name}\n` : '') + String(d.address || d.contact || bodyText))}
      </div>`;

    case 'table':
    case 'data_comparison': {
      const headers = Array.isArray(d.headers) ? d.headers : [];
      const rows = Array.isArray(d.rows) ? (d.rows as unknown[][]) : [];
      return `<table ${wrapAttr} style="width:100%;border-collapse:collapse;margin:0 0 ${mb};font-size:9.5pt">
        ${headers.length ? `<thead><tr>${headers.map((h) => `<th style="text-align:left;padding:6px 8px;border-bottom:1.5px solid ${t.accent};background:${t.surface};color:${t.text}">${esc(String(h))}</th>`).join('')}</tr></thead>` : ''}
        <tbody>${rows.map((r, ri) => `<tr style="${tokens.tableStyle === 'striped' && ri % 2 === 1 ? `background:${t.surface};` : ''}">${(Array.isArray(r) ? r : []).map((c) => `<td style="padding:6px 8px;border-bottom:1px solid ${t.border};color:${t.text}">${esc(String(c ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>`;
    }

    case 'kpi_grid':
    case 'stats_row': {
      const items = Array.isArray(d.items) ? (d.items as Array<{ label: string; value: unknown }>) : [];
      return `<div ${wrapAttr} style="margin:0 0 ${mb};display:grid;grid-template-columns:repeat(${Math.max(1, Math.min(4, items.length))},minmax(0,1fr));gap:${tokens.spacingScale.sm}">
        ${items.map((it) => `<div style="padding:${tokens.spacingScale.sm};background:${t.surface};border:1px solid ${t.border};border-radius:${tokens.borderRadius}"><div style="font-size:8.5pt;color:${t.muted}">${esc(it.label)}</div><div style="font-size:13pt;font-weight:700;color:${t.accent};margin-top:2px">${esc(String(it.value ?? ''))}</div></div>`).join('')}
      </div>`;
    }

    case 'financial_summary': {
      const rows = Array.isArray(d.rows) ? (d.rows as Array<{ label: string; amount: string; emphasis?: boolean }>) : [];
      return `<div ${wrapAttr} style="margin:0 0 ${mb};max-width:300px;margin-left:auto;border-top:1px solid ${t.border};padding-top:${tokens.spacingScale.xs}">
        ${rows.map((r) => `<div style="display:flex;justify-content:space-between;padding:3px 0;font-size:${r.emphasis ? '11pt' : '9.5pt'};font-weight:${r.emphasis ? '700' : '400'};color:${r.emphasis ? t.accent : t.text}"><span>${esc(r.label)}</span><span>${esc(r.amount)}</span></div>`).join('')}
      </div>`;
    }

    case 'chart': {
      const candidate = (d.spec && typeof d.spec === 'object' ? d.spec : d) as Parameters<typeof validateChartSpec>[0];
      const parsed = validateChartSpec(candidate);
      if (!parsed.ok || !parsed.normalized) return '';
      return `<div ${wrapAttr} style="margin:0 0 ${mb}">${renderChartSvg(parsed.normalized, { theme: t, width: 460, height: 180 })}</div>`;
    }

    case 'signature':
      return `<div ${wrapAttr} style="margin:${tokens.spacingScale.lg} 0 ${mb};display:inline-block;min-width:170px">
        ${typeof d.signatureUrl === 'string' && /^data:image\//.test(d.signatureUrl) ? `<img src="${esc(d.signatureUrl)}" alt="Signature" style="max-height:42px;display:block;margin-bottom:4px" />` : '<div style="height:28px"></div>'}
        <div style="border-top:1px solid ${t.border};padding-top:4px;font-size:9.5pt"><b>${esc(String(d.name || ''))}</b>${d.role ? `<div style="font-size:8.5pt;color:${t.muted}">${esc(String(d.role))}</div>` : ''}</div>
      </div>`;

    case 'stamp':
      return `<div ${wrapAttr} style="margin:0 0 ${mb};display:inline-flex;align-items:center;gap:8px;padding:6px 10px;border:1.5px solid ${t.accent};border-radius:999px;font-size:8.5pt;font-weight:700;color:${t.accent};letter-spacing:.08em;text-transform:uppercase">${esc(String(d.label || 'OFFICIAL SEAL'))}</div>`;

    case 'qr_code':
    case 'reference_panel':
      return `<div ${wrapAttr} style="margin:0 0 ${mb};display:inline-flex;align-items:center;gap:10px;padding:${tokens.spacingScale.xs} ${tokens.spacingScale.sm};border:1px solid ${t.border};border-radius:${tokens.borderRadius};font-size:8.5pt;color:${t.muted}">
        <span style="display:inline-grid;place-items:center;width:28px;height:28px;border:1px dashed ${t.accent};font-size:7pt;font-weight:700;color:${t.accent}">QR</span>
        <span>${esc(String(d.code || d.text || 'Verification reference'))}</span>
      </div>`;

    case 'image':
    case 'logo': {
      const src = String(d.src || '');
      if (!/^data:image\//.test(src)) return '';
      return `<div ${wrapAttr} style="margin:0 0 ${mb};${align}"><img src="${esc(src)}" alt="${esc(String(d.alt || ''))}" style="max-width:100%;max-height:${block.type === 'logo' ? '48px' : '220px'};object-fit:contain" /></div>`;
    }

    case 'divider':
      return `<hr ${wrapAttr} style="border:0;border-top:${tokens.borderWidth} ${tokens.dividerStyle} ${t.border};margin:${mb} 0" />`;

    case 'spacer':
      return `<div ${wrapAttr} style="height:${tokens.spacingScale.lg}"></div>`;
  }
}
