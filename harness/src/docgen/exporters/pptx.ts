/* Direct IR -> OOXML PPTX compiler. Native editable text, shapes, charts and speaker notes.
   Text boxes use safe margins and our solved line lengths; PowerPoint may still reflow by font. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { DeckIR, ChartSpec, MediaAsset } from '../core/ir';
import type { DeckLayout, SlideLayout, ZoneLayout } from '../engines/slides/solver';
import { getDocumentTheme } from '../design/theme';
import { virtualToEmu, inchesToEmu, ptToEmu } from '../engines/slides/canvas';
import { layoutDiagram } from '../visuals/diagrams';
import { zipStore, base64ToBytes, safeFileName } from '../../util/misc';
import { xmlEscape, verifyZipParts, type ExportWarning } from './export-utils';

export interface PptxExportResult {
  ok: boolean;
  bytes?: Uint8Array;
  warnings: ExportWarning[];
  name: string;
  error?: string;
}

interface Rel { id: string; type: string; target: string }

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

function hex(color: string): string {
  return String(color || '#000000').replace('#', '').toUpperCase().slice(0, 6).padStart(6, '0');
}

function txBox(shapeId: number, name: string, x: number, y: number, w: number, h: number, paragraphs: string, opts: { fill?: string; line?: string; prst?: string; anchor?: string } = {}): string {
  const geom = `<a:prstGeom prst="${opts.prst || 'rect'}"><a:avLst/></a:prstGeom>`;
  const fill = opts.fill ? `<a:solidFill><a:srgbClr val="${hex(opts.fill)}"/></a:solidFill>` : opts.prst === 'roundRect' ? `<a:solidFill><a:srgbClr val="F4F7FB"/></a:solidFill>` : '<a:noFill/>';
  const ln = opts.line ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${hex(opts.line)}"/></a:solidFill></a:ln>` : '';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${shapeId}" name="${xmlEscape(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${virtualToEmu(x)}" y="${virtualToEmu(y)}"/><a:ext cx="${virtualToEmu(w)}" cy="${virtualToEmu(h)}"/></a:xfrm>${geom}${fill}${ln}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="45720" tIns="27432" rIns="45720" bIns="27432" anchor="${opts.anchor || 't'}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`;
}

function textRunXml(text: string, opts: { sizePt: number; bold?: boolean; color: string }): string {
  return `<a:r><a:rPr lang="en-US" sz="${Math.round(opts.sizePt * 100)}"${opts.bold ? ' b="1"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${hex(opts.color)}"/></a:solidFill></a:rPr><a:t>${xmlEscape(text)}</a:t></a:r>`;
}

function paraXml(run: string, opts: { align?: string; bullet?: boolean; indentEmu?: number } = {}): string {
  const align = opts.align === 'center' ? 'ctr' : opts.align === 'right' ? 'r' : 'l';
  const pPr = opts.bullet
    ? `<a:pPr marL="228600" indent="-228600" algn="${align}"><a:buFont typeface="Arial"/><a:buChar char="•"/></a:pPr>`
    : `<a:pPr algn="${align}"><a:buNone/></a:pPr>`;
  return `<a:p>${pPr}${run}</a:p>`;
}

function safeTextZone(zone: ZoneLayout, colors: { text: string; muted: string; accent: string }, options: { centerVertical?: boolean } = {}): string {
  const g = zone.geometry;
  const pad = zone.padding;
  const innerW = Math.max(8, (g.w - pad * 2) * 0.96);
  const innerH = Math.max(8, (g.h - pad * 2) * 0.93);
  const x = g.x + pad + (g.w - pad * 2 - innerW) / 2;
  const y = g.y + pad + (g.h - pad * 2 - innerH) / 2;
  const isCaption = zone.zoneId === 'caption' || zone.zoneId === 'footer' || zone.zoneId === 'source';
  const isAccent = zone.zoneId === 'eyebrow' || zone.zoneId === 'number';
  const color = isCaption ? colors.muted : isAccent ? colors.accent : colors.text;
  const bold = zone.contentType === 'title' || isAccent;
  let paragraphs = '';
  if (zone.contentType === 'bullets' && zone.items) {
    paragraphs = zone.items.map((item) => paraXml(textRunXml(item.lines[0] || '', { sizePt: zone.fontSize, bold: false, color: colors.text }), { align: zone.alignment, bullet: Boolean(item.marker) })).join('');
  } else {
    paragraphs = zone.lines.map((line) => paraXml(textRunXml(line, { sizePt: zone.fontSize, bold, color }), { align: zone.alignment })).join('');
  }
  if (!paragraphs) paragraphs = paraXml('', { align: zone.alignment });
  return txBox(0, `${zone.zoneId}`, x, y, innerW, innerH, paragraphs, { anchor: options.centerVertical ? 'ctr' : 't' });
}

function shapeRect(id: number, name: string, x: number, y: number, w: number, h: number, fill: string, line: string, prst = 'roundRect'): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${xmlEscape(name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${virtualToEmu(x)}" y="${virtualToEmu(y)}"/><a:ext cx="${virtualToEmu(w)}" cy="${virtualToEmu(h)}"/></a:xfrm><a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${hex(fill)}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="${hex(line)}"/></a:solidFill></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody></p:sp>`;
}

function lineShape(id: number, x1: number, y1: number, x2: number, y2: number, color: string): string {
  const x = Math.min(x1, x2), y = Math.min(y1, y2);
  const w = Math.max(1, Math.abs(x2 - x1)), h = Math.max(1, Math.abs(y2 - y1));
  const flipH = x2 < x1 ? ' flipH="1"' : '';
  const flipV = y2 < y1 ? ' flipV="1"' : '';
  return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="connector ${id}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm${flipH}${flipV}><a:off x="${virtualToEmu(x)}" y="${virtualToEmu(y)}"/><a:ext cx="${virtualToEmu(w)}" cy="${virtualToEmu(h)}"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="19050"><a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill></a:ln></p:spPr></p:cxnSp>`;
}

function chartTypeXml(spec: ChartSpec): { tag: string; inner: string; axes: boolean } {
  const cats = `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$${spec.labels.length + 1}</c:f><c:strCache><c:ptCount val="${spec.labels.length}"/>${spec.labels.map((l, i) => `<c:pt idx="${i}"><c:v>${xmlEscape(l)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`;
  const series = spec.series.map((s, si) => {
    const col = String.fromCharCode(66 + si);
    const tx = `<c:tx><c:strRef><c:f>Sheet1!$${col}$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${xmlEscape(s.name)}</c:v></c:pt></c:strCache></c:strRef></c:tx>`;
    const val = `<c:val><c:numRef><c:f>Sheet1!$${col}$2:$${col}$${spec.labels.length + 1}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${s.values.length}"/>${s.values.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:val>`;
    if (spec.type === 'line') return `<c:ser><c:idx val="${si}"/><c:order val="${si}"/>${tx}${cats}${val}<c:smooth val="0"/></c:ser>`;
    return `<c:ser><c:idx val="${si}"/><c:order val="${si}"/>${tx}${cats}${val}</c:ser>`;
  }).join('');
  if (spec.type === 'bar') return { tag: 'barChart', inner: `<c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${series}<c:axId val="111111111"/><c:axId val="222222222"/>`, axes: true };
  if (spec.type === 'line' || spec.type === 'area') {
    const tag = spec.type === 'line' ? 'lineChart' : 'areaChart';
    return { tag, inner: `<c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:axId val="111111111"/><c:axId val="222222222"/>`, axes: true };
  }
  if (spec.type === 'donut') return { tag: 'doughnutChart', inner: `<c:varyColors val="1"/><c:holeSize val="55"/>${series}<c:firstSliceAng val="0"/>`, axes: false };
  return { tag: 'pieChart', inner: `<c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/>`, axes: false };
}

function chartXml(spec: ChartSpec, chartId: number, embeddedName: string): string {
  const t = chartTypeXml(spec);
  const axes = t.axes
    ? `<c:catAx><c:axId val="111111111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:crossAx val="222222222"/><c:crosses val="autoZero"/></c:catAx><c:valAx><c:axId val="222222222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:crossAx val="111111111"/><c:crosses val="autoZero"/></c:valAx>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:chart><c:plotArea><c:layout/><c:${t.tag}>${t.inner}</c:${t.tag}>${axes}</c:plotArea><c:plotVisOnly val="1"/></c:chart><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
}

function embeddedSheetXml(spec: ChartSpec): Uint8Array {
  const cols = ['A', ...spec.series.map((_, i) => String.fromCharCode(66 + i))];
  const row1 = cols.map((c, i) => `<c r="${c}1" t="inlineStr"><is><t>${xmlEscape(i === 0 ? 'Category' : spec.series[i - 1]!.name)}</t></is></c>`).join('');
  const rows = spec.labels.map((l, li) => {
    const r = li + 2;
    const cells = `<c r="A${r}" t="inlineStr"><is><t>${xmlEscape(l)}</t></is></c>${spec.series.map((s, si) => `<c r="${String.fromCharCode(66 + si)}${r}"><v>${Number(s.values[li] ?? 0)}</v></c>`).join('')}`;
    return `<row r="${r}">${cells}</row>`;
  }).join('');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1">${row1}</row>${rows}</sheetData></worksheet>`;
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
  return zipStore([
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: wb },
    { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
    { name: 'xl/worksheets/sheet1.xml', data: sheet },
  ]);
}

function dataUrlImage(dataUrl: string): { bytes: Uint8Array; ext: string; mime: string } | null {
  const m = /^data:([^;,]+);base64,(.*)$/.exec(dataUrl || '');
  if (!m) return null;
  const mime = m[1]!.toLowerCase();
  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpeg' : mime.includes('png') ? 'png' : mime.includes('gif') ? 'gif' : '';
  if (!ext) return null;
  try { return { bytes: base64ToBytes(m[2] || ''), ext, mime }; } catch { return null; }
}

const TITLE = 'Quiktools';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

function themeXml(): string {
  const accent = (c: string): string => `<a:srgbClr val="${hex(c)}"/>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Quiktools"><a:themeElements><a:clrScheme name="Quiktools"><a:dk1><a:srgbClr val="111111"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="14315C"/></a:dk2><a:lt2><a:srgbClr val="F4F7FB"/></a:lt2>${['2563EB', '0EA5E9', '14B8A6', 'F59E0B', 'EF4444', '8B5CF6'].map((c, i) => `<a:accent${i + 1}>${accent(c)}</a:accent${i + 1}>`).join('')}<a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="6B2F6B"/></a:folHlink></a:clrScheme><a:fontScheme name="Quiktools"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Quiktools"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

export function compileDeckPptx(deck: DeckIR, layout: DeckLayout): PptxExportResult {
  const warnings: ExportWarning[] = [];
  const theme = getDocumentTheme(deck.themeId);
  const reportOnce = (code: string, message: string): void => {
    if (!warnings.some((w) => w.code === code)) warnings.push({ code, message });
  };
  if (layout.diagnostics.some((d) => d.severity === 'error')) {
    reportOnce('LAYOUT_OVERFLOW', 'One or more slides still have unresolved overflow. Fix them before presenting; the PPTX text boxes use safe margins but text can clip in PowerPoint.');
  }
  const W = layout.canvas.width;
  const H = layout.canvas.height;
  const files: Array<{ name: string; data: string | Uint8Array }> = [];
  const slideOverrides: string[] = [];
  const presRels: Rel[] = [
    { id: 'rIdMaster', type: `${R_NS}/slideMaster`, target: 'slideMasters/slideMaster1.xml' },
    { id: 'rIdNotesMaster', type: `${R_NS}/notesMaster`, target: 'notesMasters/notesMaster1.xml' },
    { id: 'rIdTheme', type: `${R_NS}/theme`, target: 'theme/theme1.xml' },
  ];
  const slideIds: string[] = [];
  let mediaSeq = 0;
  let chartSeq = 0;
  let notesSeq = 0;

  layout.slides.forEach((slide, index) => {
    const slideNum = index + 1;
    const slideRels: Rel[] = [{ id: 'rIdLayout', type: `${R_NS}/slideLayout`, target: '../slideLayouts/slideLayout1.xml' }];
    const shapes: string[] = [];
    let shapeId = 2;
    const colors = slide.cover
      ? { text: theme.coverText, muted: theme.coverText, accent: theme.coverText, surface: theme.coverBackground, border: theme.coverText }
      : { text: theme.text, muted: theme.muted, accent: theme.accent, surface: theme.surface, border: theme.border };
    // Background rectangle(s) as shapes (first shape).
    if (slide.cover) {
      shapes.push(shapeRect(shapeId++, 'cover background', 0, 0, W, H, theme.coverBackground, theme.coverBackground, 'rect'));
    } else {
      shapes.push(shapeRect(shapeId++, 'top accent bar', 0, 0, W, 8, theme.accent, theme.accent, 'rect'));
    }

    for (const zone of Object.values(slide.zones)) {
      const g = zone.geometry;
      if (zone.contentType === 'image' && zone.image) {
        const asset = zone.image.assetId ? deck.assetsById[zone.image.assetId] : undefined;
        if (asset && asset.dataUrl) {
          const decoded = dataUrlImage(asset.dataUrl);
          if (decoded) {
            mediaSeq += 1;
            const relId = `rIdImg${mediaSeq}`;
            const name = `image${mediaSeq}.${decoded.ext}`;
            files.push({ name: `ppt/media/${name}`, data: decoded.bytes });
            slideRels.push({ id: relId, type: `${R_NS}/image`, target: `../media/${name}` });
            shapes.push(`<p:pic><p:nvPicPr><p:cNvPr id="${shapeId++}" name="${xmlEscape(asset.name || name)}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${virtualToEmu(g.x)}" y="${virtualToEmu(g.y)}"/><a:ext cx="${virtualToEmu(g.w)}" cy="${virtualToEmu(g.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
            continue;
          }
        }
        reportOnce('IMAGE_PLACEHOLDER', 'One or more image zones had no embedded image data; a labeled placeholder shape was written.');
        shapes.push(shapeRect(shapeId++, 'image placeholder', g.x, g.y, g.w, g.h, theme.surface, theme.border, 'rect'));
        shapes.push(txBox(shapeId++, 'image placeholder text', g.x + 16, g.y + g.h / 2 - 24, g.w - 32, 48, paraXml(textRunXml(zone.image.query ? `Image: ${zone.image.query}` : 'Image placeholder', { sizePt: 14, color: theme.muted }), { align: 'center' }), { anchor: 'ctr' }));
        continue;
      }
      if (zone.contentType === 'chart' && zone.chart) {
        chartSeq += 1;
        const chartName = `chart${chartSeq}.xml`;
        const embedName = `Microsoft_Excel_Worksheet${chartSeq}.xlsx`;
        const relId = `rIdChart${chartSeq}`;
        slideRels.push({ id: relId, type: `${R_NS}/chart`, target: `../charts/${chartName}` });
        files.push({ name: `ppt/charts/${chartName}`, data: chartXml(zone.chart, chartSeq, embedName) });
        files.push({ name: `ppt/charts/_rels/${chartName}.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${R_NS}/package" Target="../embeddings/${embedName}"/></Relationships>` });
        files.push({ name: `ppt/embeddings/${embedName}`, data: embeddedSheetXml(zone.chart) });
        const pad = zone.padding;
        shapes.push(`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${shapeId++}" name="Chart ${chartSeq}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${virtualToEmu(g.x + pad)}" y="${virtualToEmu(g.y + pad)}"/><a:ext cx="${virtualToEmu(Math.max(40, g.w - pad * 2))}" cy="${virtualToEmu(Math.max(30, g.h - pad * 2))}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${relId}"/></a:graphicData></a:graphic></p:graphicFrame>`);
        slideOverrides.push(`/ppt/charts/${chartName}`);
        continue;
      }
      if (zone.contentType === 'diagram' && zone.diagram) {
        const geo = layoutDiagram(zone.diagram, Math.max(60, g.w - zone.padding * 2), Math.max(40, g.h - zone.padding * 2));
        const ox = g.x + zone.padding, oy = g.y + zone.padding;
        geo.connectors.forEach((conn) => {
          const a = geo.boxes[conn.from], b = geo.boxes[conn.to];
          if (!a || !b) return;
          shapes.push(lineShape(shapeId++, ox + a.x + a.w / 2, oy + a.y + a.h / 2, ox + b.x + b.w / 2, oy + b.y + b.h / 2, theme.muted));
        });
        geo.boxes.forEach((box, bi) => {
          const isHub = bi === 0;
          shapes.push(shapeRect(shapeId++, `diagram node ${bi + 1}`, ox + box.x, oy + box.y, box.w, box.h, isHub ? theme.accent : theme.surface, isHub ? theme.accent : theme.border, box.shape === 'ellipse' ? 'ellipse' : 'roundRect'));
          const fontSize = Math.max(9, Math.min(13, box.w / 12));
          shapes.push(txBox(shapeId++, `diagram label ${bi + 1}`, ox + box.x + 4, oy + box.y + 4, Math.max(10, box.w - 8), Math.max(10, box.h - 8), paraXml(textRunXml(box.label, { sizePt: fontSize, bold: isHub, color: isHub ? theme.accentText : theme.text }), { align: 'center' }), { anchor: 'ctr' }));
        });
        continue;
      }
      if (zone.contentType === 'kpis' && zone.kpis) {
        const gap = 14;
        const count = zone.kpis.length;
        const cardW = (g.w - gap * (count - 1)) / count;
        zone.kpis.forEach((k, i) => {
          const cx = g.x + i * (cardW + gap);
          shapes.push(shapeRect(shapeId++, `kpi card ${i + 1}`, cx, g.y, cardW, g.h, colors.surface, colors.border, 'roundRect'));
          shapes.push(txBox(shapeId++, `kpi label ${i + 1}`, cx + 8, g.y + 8, cardW - 16, 36, paraXml(textRunXml(k.label, { sizePt: 12, bold: true, color: colors.muted }), {}), {}));
          shapes.push(txBox(shapeId++, `kpi value ${i + 1}`, cx + 8, g.y + g.h / 2 - zone.fontSize * 0.9, cardW - 16, zone.fontSize * 2.1, paraXml(textRunXml(k.value, { sizePt: zone.fontSize, bold: true, color: colors.accent }), {}), {}));
          if (k.note) shapes.push(txBox(shapeId++, `kpi note ${i + 1}`, cx + 8, g.y + g.h - 30, cardW - 16, 24, paraXml(textRunXml(k.note, { sizePt: 10.5, color: colors.muted }), {}), {}));
        });
        continue;
      }
      if (zone.contentType === 'bullets' || zone.contentType === 'text' || zone.contentType === 'title') {
        shapes.push(safeTextZone(zone, colors, { centerVertical: slide.cover && zone.contentType === 'title' }).replace('id="0"', `id="${shapeId++}"`).replace('name="', `name="${zone.zoneId}-`));
      }
    }

    const notes = slide.speakerNotes && slide.speakerNotes.trim();
    if (notes) {
      notesSeq += 1;
      const notesFile = `notesSlide${notesSeq}.xml`;
      slideRels.push({ id: `rIdNotes${notesSeq}`, type: `${R_NS}/notesSlide`, target: `../notesSlides/${notesFile}` });
      files.push({
        name: `ppt/notesSlides/${notesFile}`,
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:notes ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="5486400" cy="3657600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${notes.split(/\n+/).map((line) => paraXml(textRunXml(line, { sizePt: 14, color: '#111111' }), {})).join('')}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`,
      });
      files.push({
        name: `ppt/notesSlides/_rels/${notesFile}.rels`,
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${R_NS}/notesMaster" Target="../notesMasters/notesMaster1.xml"/><Relationship Id="rId2" Type="${R_NS}/slide" Target="../slides/slide${slideNum}.xml"/></Relationships>`,
      });
      slideOverrides.push(`/ppt/notesSlides/${notesFile}`);
    }

    const slideFile = `slide${slideNum}.xml`;
    const slideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    files.push({ name: `ppt/slides/${slideFile}`, data: slideXml });
    files.push({
      name: `ppt/slides/_rels/${slideFile}.rels`,
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}">${slideRels.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`).join('')}</Relationships>`,
    });
    slideOverrides.push(`/ppt/slides/${slideFile}`);
    const presRelId = `rIdSlide${slideNum}`;
    presRels.push({ id: presRelId, type: `${R_NS}/slide`, target: `slides/${slideFile}` });
    slideIds.push(`<p:sldId id="${255 + slideNum}" r:id="${presRelId}"/>`);
  });

  const cx = virtualToEmu(W);
  const cy = virtualToEmu(H);
  const presentation = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rIdNotesMaster"/></p:notesMasterIdLst><p:sldIdLst>${slideIds.join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}" type="${deck.slideSize === '4:3' ? 'screen4x3' : 'screen16x9'}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
  const presentationRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}">${presRels.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`).join('')}</Relationships>`;

  const spTreeBase = `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>`;
  const slideMaster = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster ${NS}><p:cSld><p:spTree>${spTreeBase}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="3200" b="1"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2000"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;
  const slideMasterRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${R_NS}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="${R_NS}/theme" Target="../theme/theme1.xml"/></Relationships>`;
  const slideLayout = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${spTreeBase}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  const slideLayoutRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${R_NS}/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`;
  const notesMaster = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:notesMaster ${NS}><p:cSld><p:spTree>${spTreeBase}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/></p:notesMaster>`;
  const notesMasterRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${R_NS}/theme" Target="../theme/theme1.xml"/></Relationships>`;

  const baseOverrides = [
    ['/ppt/presentation.xml', 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'],
    ['/ppt/slideMasters/slideMaster1.xml', 'application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml'],
    ['/ppt/slideLayouts/slideLayout1.xml', 'application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml'],
    ['/ppt/notesMasters/notesMaster1.xml', 'application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml'],
    ['/ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml'],
    ['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'],
    ['/docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml'],
  ] as Array<[string, string]>;
  const overrides = [
    ...baseOverrides,
    ...layout.slides.map((_, i) => [`/ppt/slides/slide${i + 1}.xml`, 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml'] as [string, string]),
    ...slideOverrides.map((part) => [part, part.includes('/charts/') ? 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml' : 'application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml'] as [string, string]),
  ];
  const imageDefaults = [...new Set(files.filter((f) => f.name.startsWith('ppt/media/')).map((f) => f.name.split('.').pop()!))];
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${imageDefaults.map((ext) => `<Default Extension="${ext}" ContentType="image/${ext}"/>`).join('')}<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>${overrides.map(([part, ct]) => `<Override PartName="${part}" ContentType="${ct}"/>`).join('')}</Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${R_NS}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${R_NS}/extended-properties" Target="docProps/app.xml"/></Relationships>`;
  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEscape(deck.metadata.title)}</dc:title><dc:creator>${TITLE}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${xmlEscape(deck.metadata.createdAt)}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${xmlEscape(deck.metadata.updatedAt)}</dcterms:modified></cp:coreProperties>`;
  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Quiktools</Application><Slides>${layout.slides.length}</Slides></Properties>`;

  files.unshift(
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'ppt/presentation.xml', data: presentation },
    { name: 'ppt/_rels/presentation.xml.rels', data: presentationRels },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: slideMaster },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: slideMasterRels },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: slideLayout },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: slideLayoutRels },
    { name: 'ppt/notesMasters/notesMaster1.xml', data: notesMaster },
    { name: 'ppt/notesMasters/_rels/notesMaster1.xml.rels', data: notesMasterRels },
    { name: 'ppt/theme/theme1.xml', data: themeXml() },
    { name: 'docProps/core.xml', data: coreXml },
    { name: 'docProps/app.xml', data: appXml },
  );
  void inchesToEmu; void ptToEmu;
  const bytes = zipStore(files);
  const integrity = verifyZipParts(bytes, ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/theme/theme1.xml']);
  if (!integrity.ok) {
    return { ok: false, name: `${safeFileName(deck.metadata.title, 'presentation')}.pptx`, warnings, error: `PPTX archive is missing parts: ${integrity.missing.join(', ')}` };
  }
  return { ok: true, bytes, warnings, name: `${safeFileName(deck.metadata.title, 'presentation')}.pptx` };
}
