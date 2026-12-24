/* Direct IR -> OOXML DOCX compiler. Native headings, paragraphs, lists, tables and images.
   Editable output: pagination is best-effort and Word may reflow content. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { DocumentIR, DocumentBlock, MediaAsset } from '../core/ir';
import { pageSizePt } from '../core/ir';
import { getDocumentTheme } from '../design/theme';
import { zipStore, base64ToBytes, safeFileName } from '../../util/misc';
import { xmlEscape, ptToDxa, verifyZipParts, type ExportWarning } from './export-utils';

export interface DocxExportResult {
  ok: boolean;
  bytes?: Uint8Array;
  warnings: ExportWarning[];
  name: string;
  error?: string;
}

interface ImagePart { name: string; bytes: Uint8Array; relId: string; contentType: string }

function runXml(text: string, opts: { bold?: boolean; italic?: boolean; sizePt?: number; color?: string; font?: string } = {}): string {
  const props: string[] = [];
  if (opts.font) props.push(`<w:rFonts w:ascii="${xmlEscape(opts.font)}" w:hAnsi="${xmlEscape(opts.font)}" w:cs="${xmlEscape(opts.font)}"/>`);
  if (opts.bold) props.push('<w:b/>');
  if (opts.italic) props.push('<w:i/>');
  if (opts.color) props.push(`<w:color w:val="${xmlEscape(opts.color.replace('#', '').toUpperCase())}"/>`);
  if (opts.sizePt) props.push(`<w:sz w:val="${Math.round(opts.sizePt * 2)}"/><w:szCs w:val="${Math.round(opts.sizePt * 2)}"/>`);
  const rPr = props.length ? `<w:rPr>${props.join('')}</w:rPr>` : '';
  const segments = String(text ?? '').split(/\r?\n/);
  const content = segments.map((seg, i) => `${i > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlEscape(seg)}</w:t>`).join('');
  return `<w:r>${rPr}${content}</w:r>`;
}

function paragraphXml(runs: string, opts: { style?: string; keepNext?: boolean; keepLines?: boolean; align?: string; spacingBefore?: number; spacingAfter?: number; numId?: number; indentLeft?: number } = {}): string {
  const pPr: string[] = [];
  if (opts.style) pPr.push(`<w:pStyle w:val="${opts.style}"/>`);
  if (opts.keepNext) pPr.push('<w:keepNext/>');
  if (opts.keepLines) pPr.push('<w:keepLines/>');
  if (opts.numId) pPr.push(`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${opts.numId}"/></w:numPr>`);
  if (opts.spacingBefore !== undefined || opts.spacingAfter !== undefined) {
    pPr.push(`<w:spacing${opts.spacingBefore !== undefined ? ` w:before="${Math.round(opts.spacingBefore)}"` : ''}${opts.spacingAfter !== undefined ? ` w:after="${Math.round(opts.spacingAfter)}"` : ''}/>`);
  }
  if (opts.indentLeft !== undefined) pPr.push(`<w:ind w:left="${Math.round(opts.indentLeft)}"/>`);
  if (opts.align) pPr.push(`<w:jc w:val="${opts.align}"/>`);
  pPr.push('<w:widowControl/>');
  return `<w:p><w:pPr>${pPr.join('')}</w:pPr>${runs}</w:p>`;
}

function tableXml(block: DocumentBlock, contentWidthDxa: number, theme: ReturnType<typeof getDocumentTheme>): string {
  const table = block.table!;
  const cols = table.headers.length;
  const colW = Math.floor(contentWidthDxa / cols);
  const grid = `<w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${colW}"/>`).join('')}</w:tblGrid>`;
  const border = '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="D4D4D4"/><w:left w:val="single" w:sz="4" w:color="D4D4D4"/><w:bottom w:val="single" w:sz="4" w:color="D4D4D4"/><w:right w:val="single" w:sz="4" w:color="D4D4D4"/><w:insideH w:val="single" w:sz="4" w:color="D4D4D4"/><w:insideV w:val="single" w:sz="4" w:color="D4D4D4"/></w:tblBorders>';
  const cell = (text: string, isHeader: boolean): string => {
    const shade = isHeader ? `<w:shd w:val="clear" w:color="auto" w:fill="${theme.surface.replace('#', '').toUpperCase()}"/>` : '';
    return `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/>${shade}</w:tcPr>${paragraphXml(runXml(text, { bold: isHeader, sizePt: 9.5, color: theme.text }), { spacingAfter: 0 })}</w:tc>`;
  };
  const headerRow = `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${table.headers.map((h) => cell(h, true)).join('')}</w:tr>`;
  const rows = table.rows.map((row) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${table.headers.map((_, ci) => cell(String(row[ci] ?? ''), false)).join('')}</w:tr>`).join('');
  const caption = table.caption ? paragraphXml(runXml(table.caption, { italic: true, sizePt: 8.5, color: theme.muted }), { spacingAfter: 60 }) : '';
  return `<w:tbl><w:tblPr><w:tblW w:w="${contentWidthDxa}" w:type="dxa"/>${border}<w:tblLayout w:type="fixed"/></w:tblPr>${grid}${headerRow}${rows}</w:tbl>${caption}`;
}

function drawingXml(relId: string, widthDxa: number, heightDxa: number, id: number, name: string): string {
  const cx = Math.round(widthDxa * 635);
  const cy = Math.round(heightDxa * 635);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${xmlEscape(name)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${xmlEscape(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function dataUrlBytes(dataUrl: string): { bytes: Uint8Array; ext: string; mime: string } | null {
  const m = /^data:([^;,]+);base64,(.*)$/.exec(dataUrl || '');
  if (!m) return null;
  const mime = m[1]!.toLowerCase();
  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpeg' : mime.includes('png') ? 'png' : mime.includes('gif') ? 'gif' : '';
  if (!ext) return null;
  try { return { bytes: base64ToBytes(m[2] || ''), ext, mime }; } catch { return null; }
}

export function compileDocumentDocx(ir: DocumentIR, opts: { assets?: Record<string, MediaAsset> } = {}): DocxExportResult {
  const warnings: ExportWarning[] = [];
  const theme = getDocumentTheme(ir.themeId);
  const assets = opts.assets || ir.assetsById || {};
  const size = pageSizePt(ir.pageSetup.preset, ir.pageSetup.orientation);
  const margin = ir.pageSetup.margins;
  const contentWidthDxa = ptToDxa(size.width - margin.left - margin.right);
  const images: ImagePart[] = [];
  let imageSeq = 0;
  let docPrId = 1;
  const bodyXml: string[] = [];

  const reportOnce = (code: string, message: string): void => {
    if (!warnings.some((w) => w.code === code)) warnings.push({ code, message });
  };

  const blocks: DocumentBlock[] = [];
  for (const sid of ir.sectionOrder) {
    const sec = ir.sectionsById[sid];
    if (!sec) continue;
    for (const bid of sec.blockOrder) {
      const b = ir.blocksById[bid];
      if (b) blocks.push(b);
    }
  }

  // Optional table of contents field (native Word TOC updates when opened).
  if (ir.tocEnabled) {
    bodyXml.push(paragraphXml(runXml('Contents', { bold: true, sizePt: 16, font: theme.fontHeading }), { keepNext: true }));
    bodyXml.push(`<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Right-click and choose Update Field to refresh the table of contents.</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`);
  }

  const headingSizes: Record<number, number> = { 1: 20, 2: 16, 3: 13 };
  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        const level = block.level || 1;
        bodyXml.push(paragraphXml(runXml(block.text || '', { bold: true, sizePt: headingSizes[level] || 16, color: theme.text, font: theme.fontHeading }), {
          style: `Heading${level}`, keepNext: true, keepLines: true, spacingBefore: 220, spacingAfter: 100,
        }));
        break;
      }
      case 'paragraph':
        bodyXml.push(paragraphXml(runXml(block.text || '', { sizePt: 10.5, color: theme.text, font: theme.fontBody }), { spacingAfter: 120, keepLines: true }));
        break;
      case 'quote':
        bodyXml.push(paragraphXml(runXml(block.text || '', { italic: true, sizePt: 10.5, color: theme.muted, font: theme.fontBody }), { indentLeft: 360, spacingAfter: 120 }));
        break;
      case 'callout':
        bodyXml.push(paragraphXml(runXml(block.text || '', { bold: false, sizePt: 10.5, color: theme.text, font: theme.fontBody }), { indentLeft: 240, spacingAfter: 140 }));
        break;
      case 'divider':
        bodyXml.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D4D4D4"/></w:pBdr></w:pPr></w:p>');
        break;
      case 'bullets':
      case 'numbers':
        (block.items || []).forEach((item) => {
          bodyXml.push(paragraphXml(runXml(item, { sizePt: 10.5, color: theme.text, font: theme.fontBody }), { numId: block.type === 'numbers' ? 2 : 1, spacingAfter: 40 }));
        });
        break;
      case 'table':
        if (block.table) bodyXml.push(tableXml(block, contentWidthDxa, theme));
        break;
      case 'image': {
        const media = block.media;
        if (!media) break;
        const asset = media.assetId ? assets[media.assetId] : undefined;
        if (asset && asset.dataUrl) {
          const decoded = dataUrlBytes(asset.dataUrl);
          if (decoded) {
            imageSeq += 1;
            const relId = `rIdImg${imageSeq}`;
            const fileName = `image${imageSeq}.${decoded.ext}`;
            images.push({ name: `word/media/${fileName}`, bytes: decoded.bytes, relId, contentType: decoded.mime });
            const widthDxa = Math.min(contentWidthDxa, Math.round(contentWidthDxa * 0.8));
            const aspect = asset.width && asset.height ? asset.width / asset.height : media.aspectRatio || 16 / 9;
            const heightDxa = Math.round(widthDxa / Math.max(0.1, aspect));
            bodyXml.push(`<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="80"/></w:pPr>${drawingXml(relId, widthDxa, heightDxa, ++docPrId, asset.name || `Image ${imageSeq}`)}${media.caption ? runXml(` ${media.caption}`, { italic: true, sizePt: 8.5, color: theme.muted }) : ''}</w:p>`);
            break;
          }
        }
        reportOnce('IMAGE_PLACEHOLDER', 'One or more image slots had no embedded image data; a labeled placeholder paragraph was written instead.');
        bodyXml.push(paragraphXml(runXml(`[Image: ${media.caption || media.query || 'placeholder'}]`, { italic: true, sizePt: 10, color: theme.muted }), { align: 'center', spacingAfter: 100 }));
        break;
      }
      case 'chart': {
        const chart = block.chart;
        if (!chart) break;
        reportOnce('CHART_EXPORTED_AS_TABLE', 'Charts are exported as native editable Word tables in DOCX. The visual chart is preserved in PDF/print export.');
        bodyXml.push(paragraphXml(runXml(chart.type.toUpperCase() + ' chart data', { bold: true, sizePt: 10, color: theme.text }), { keepNext: true }));
        const header = ['Category', ...chart.series.map((s) => s.name)];
        const rows = chart.labels.map((label, i) => [label, ...chart.series.map((s) => String(s.values[i] ?? ''))]);
        bodyXml.push(tableXml({ id: block.id, type: 'table', sectionId: block.sectionId, table: { headers: header, rows, ...(chart.source ? { caption: `Source: ${chart.source}` } : {}) } } as DocumentBlock, contentWidthDxa, theme));
        break;
      }
      case 'diagram': {
        const d = block.diagram;
        if (!d) break;
        reportOnce('DIAGRAM_EXPORTED_AS_LIST', 'Diagrams are exported as native editable Word lists in DOCX. The visual diagram is preserved in PDF/print export.');
        bodyXml.push(paragraphXml(runXml(d.title || `${d.type} diagram`, { bold: true, sizePt: 10, color: theme.text }), { keepNext: true }));
        d.nodes.forEach((n) => bodyXml.push(paragraphXml(runXml(`${n.label}${n.detail ? ` — ${n.detail}` : ''}`, { sizePt: 10, color: theme.text }), { numId: 1, spacingAfter: 30 })));
        break;
      }
    }
  }
  if (!bodyXml.length) bodyXml.push(paragraphXml(runXml(ir.metadata.title, { sizePt: 11, color: theme.text }), {}));

  const sectPr = `<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="${ptToDxa(size.width)}" w:h="${ptToDxa(size.height)}"${ir.pageSetup.orientation === 'landscape' ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${ptToDxa(margin.top)}" w:right="${ptToDxa(margin.right)}" w:bottom="${ptToDxa(margin.bottom)}" w:left="${ptToDxa(margin.left)}" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="425" w:num="${ir.pageSetup.columns}"/><w:docGrid w:linePitch="360"/></w:sectPr>`;
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${bodyXml.join('')}${sectPr}</w:body></w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${xmlEscape(theme.fontBody)}" w:hAnsi="${xmlEscape(theme.fontBody)}" w:cs="${xmlEscape(theme.fontBody)}"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${[1, 2, 3].map((lvl) => `<w:style w:type="paragraph" w:styleId="Heading${lvl}"><w:name w:val="heading ${lvl}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="${lvl - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${(headingSizes[lvl] || 16) * 2}"/></w:rPr></w:style>`).join('')}<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/></w:style></w:styles>`;

  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/></w:rPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;

  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="right"/></w:pPr>${runXml(ir.headerText || ir.metadata.title, { sizePt: 8, color: theme.muted })}</w:p></w:hdr>`;
  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${runXml((ir.footerText || 'Page {page} of {pages}').replace('{page}', ' ').replace('{pages}', ' '), { sizePt: 8, color: theme.muted })}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;

  const siteRels = ['<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>',
    '<Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>',
    '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>',
    ...images.map((img) => `<Relationship Id="${img.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${img.name.replace('word/media/', '')}"/>`)];
  const documentRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${siteRels.join('')}</Relationships>`;

  const contentTypesOverrides = ['/word/document.xml', '/word/styles.xml', '/word/numbering.xml', '/word/header1.xml', '/word/footer1.xml', '/docProps/core.xml', '/docProps/app.xml'];
  const imageDefaults = [...new Set(images.map((i) => i.name.split('.').pop()!))];
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${imageDefaults.map((ext) => `<Default Extension="${ext}" ContentType="image/${ext}"/>`).join('')}${contentTypesOverrides.map((part) => `<Override PartName="${part}" ContentType="${part.includes('document') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml' : part.includes('styles') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml' : part.includes('numbering') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml' : part.includes('header') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml' : part.includes('footer') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml' : part.includes('core') ? 'application/vnd.openxmlformats-package.core-properties+xml' : 'application/vnd.openxmlformats-officedocument.extended-properties+xml'}"/>`).join('')}</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`;
  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEscape(ir.metadata.title)}</dc:title><dc:creator>Quiktools</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${xmlEscape(ir.metadata.createdAt)}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${xmlEscape(ir.metadata.updatedAt)}</dcterms:modified></cp:coreProperties>`;
  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Quiktools</Application><Pages>${Math.max(1, Math.ceil(blocks.length / 12))}</Pages></Properties>`;

  const files: Array<{ name: string; data: string | Uint8Array }> = [
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'word/numbering.xml', data: numberingXml },
    { name: 'word/header1.xml', data: headerXml },
    { name: 'word/footer1.xml', data: footerXml },
    { name: 'word/_rels/document.xml.rels', data: documentRels },
    { name: 'docProps/core.xml', data: coreXml },
    { name: 'docProps/app.xml', data: appXml },
    ...images.map((img) => ({ name: img.name, data: img.bytes })),
  ];
  const bytes = zipStore(files);
  const integrity = verifyZipParts(bytes, ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml']);
  if (!integrity.ok) {
    return { ok: false, name: `${safeFileName(ir.metadata.title, 'document')}.docx`, warnings, error: `DOCX archive is missing parts: ${integrity.missing.join(', ')}` };
  }
  return { ok: true, bytes, warnings, name: `${safeFileName(ir.metadata.title, 'document')}.docx` };
}
