/* Browser-executable PDF manipulation tools wired to PDFStudioEngine.
   All operations run 100% locally in the user's browser; original attachments stay untouched. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ArtifactCard, AttachmentRecord } from '../types';
import type { ToolContext } from './runtime';
import type { ToolDef, ToolResult } from './types';
import { getPdfEngine } from './legacy';
import { bytesToDataUrl, safeFileName, zipStore } from '../util/misc';
import {
  pdfSplitSchema, pdfExtractPagesSchema, pdfRotateSchema, pdfCompressSchema,
  type PdfSplitArgs, type PdfExtractPagesArgs, type PdfRotateArgs, type PdfCompressArgs,
} from './schemas';

async function readPdfAttachment(attachmentId: string, ctx: ToolContext): Promise<{ ok: true; att: AttachmentRecord; bytes: Uint8Array; engine: any } | { ok: false; res: ToolResult }> {
  const engine = getPdfEngine();
  if (!engine) return { ok: false, res: { ok: false, summary: 'The PDF engine is not loaded.', error: 'pdf_unavailable' } };
  const att = ctx.runtime.findAttachment(attachmentId);
  if (!att) return { ok: false, res: { ok: false, summary: `Attachment ${attachmentId} was not found. Attach the PDF again.`, error: 'attachment_not_found' } };
  if (att.manifest.kind !== 'pdf') return { ok: false, res: { ok: false, summary: `${att.manifest.name} is not a PDF.`, error: 'not_pdf' } };
  if (!att.file) return { ok: false, res: { ok: false, summary: `The bytes for ${att.manifest.name} are not available. Attach the file again.`, error: 'missing_bytes' } };
  const bytes = new Uint8Array(await att.file.arrayBuffer());
  return { ok: true, att, bytes, engine };
}

export async function pdfSplit(args: PdfSplitArgs, ctx: ToolContext): Promise<ToolResult> {
  const loaded = await readPdfAttachment(args.attachmentId, ctx);
  if (!loaded.ok) return loaded.res;
  const { att, bytes, engine } = loaded;
  if (typeof engine.splitGroups !== 'function') return { ok: false, summary: 'PDF splitting is unavailable.', error: 'pdf_split_unavailable' };
  const doc = await engine.loadLibDoc(bytes);
  const count = doc.getPageCount();
  let groups: number[][];
  if (args.groups && typeof engine.parseGroups === 'function') {
    groups = engine.parseGroups(args.groups, count);
  } else {
    const step = Math.max(1, args.everyNPages || 1);
    groups = [];
    for (let i = 0; i < count; i += step) {
      groups.push(Array.from({ length: Math.min(step, count - i) }, (_, k) => i + k));
    }
  }
  const parts: Uint8Array[] = await engine.splitGroups(bytes, groups);
  const base = safeFileName(att.manifest.name.replace(/\.pdf$/i, '') || 'document');
  if (parts.length === 1) {
    const outBytes = parts[0] instanceof Uint8Array ? parts[0]! : new Uint8Array(parts[0]!);
    const artifact: ArtifactCard = {
      id: `art_pdf_split_${Date.now().toString(36)}`,
      kind: 'pdf',
      title: `Split PDF: ${att.manifest.name}`,
      subtitle: `${groups[0]?.length || count} page(s)`,
      openRoute: '#/pdftools',
      downloadName: `${base}-part-1.pdf`,
      mime: 'application/pdf',
      dataUrl: bytesToDataUrl(outBytes, 'application/pdf'),
    };
    return { ok: true, summary: `Split ${att.manifest.name} into 1 PDF part.`, data: { parts: 1, totalPages: count }, artifacts: [artifact] };
  }
  const zipEntries = parts.map((p, idx) => ({
    name: `${base}-part-${String(idx + 1).padStart(2, '0')}.pdf`,
    data: p instanceof Uint8Array ? p : new Uint8Array(p),
  }));
  const zip = zipStore(zipEntries);
  const artifact: ArtifactCard = {
    id: `art_pdf_split_zip_${Date.now().toString(36)}`,
    kind: 'zip',
    title: `Split PDF (${parts.length} parts)`,
    subtitle: `${att.manifest.name} · ZIP`,
    openRoute: '#/pdftools',
    downloadName: `${base}-split-${parts.length}-parts.zip`,
    mime: 'application/zip',
    dataUrl: bytesToDataUrl(zip, 'application/zip'),
  };
  ctx.onStep?.({ label: `Split ${att.manifest.name} into ${parts.length} PDFs`, status: 'done' });
  return {
    ok: true,
    summary: `Split ${att.manifest.name} (${count} pages) into ${parts.length} PDF files and packed them into a ZIP.`,
    data: { parts: parts.length, totalPages: count },
    artifacts: [artifact],
  };
}

export async function pdfExtractPages(args: PdfExtractPagesArgs, ctx: ToolContext): Promise<ToolResult> {
  const loaded = await readPdfAttachment(args.attachmentId, ctx);
  if (!loaded.ok) return loaded.res;
  const { att, bytes, engine } = loaded;
  if (typeof engine.extract !== 'function' || typeof engine.parsePages !== 'function') {
    return { ok: false, summary: 'PDF page extraction is unavailable.', error: 'pdf_extract_unavailable' };
  }
  const doc = await engine.loadLibDoc(bytes);
  const count = doc.getPageCount();
  const pages: number[] = engine.parsePages(args.pages, count);
  const out = await engine.extract(bytes, pages);
  const outBytes = out instanceof Uint8Array ? out : new Uint8Array(out);
  const base = safeFileName(att.manifest.name.replace(/\.pdf$/i, '') || 'document');
  const artifact: ArtifactCard = {
    id: `art_pdf_extract_${Date.now().toString(36)}`,
    kind: 'pdf',
    title: `Extracted pages: ${att.manifest.name}`,
    subtitle: `${pages.length} of ${count} page(s)`,
    openRoute: '#/pdftools',
    downloadName: `${base}-extracted.pdf`,
    mime: 'application/pdf',
    dataUrl: bytesToDataUrl(outBytes, 'application/pdf'),
  };
  ctx.onStep?.({ label: `Extracted ${pages.length} page(s)`, status: 'done' });
  return {
    ok: true,
    summary: `Extracted ${pages.length} page(s) (${args.pages}) from ${att.manifest.name} into "${artifact.downloadName}".`,
    data: { extractedPages: pages.map((p) => p + 1), bytes: outBytes.length },
    artifacts: [artifact],
  };
}

export async function pdfRotate(args: PdfRotateArgs, ctx: ToolContext): Promise<ToolResult> {
  const loaded = await readPdfAttachment(args.attachmentId, ctx);
  if (!loaded.ok) return loaded.res;
  const { att, bytes, engine } = loaded;
  if (typeof engine.rotate !== 'function') return { ok: false, summary: 'PDF rotation is unavailable.', error: 'pdf_rotate_unavailable' };
  const doc = await engine.loadLibDoc(bytes);
  const count = doc.getPageCount();
  const pages = args.pages && typeof engine.parsePages === 'function' ? engine.parsePages(args.pages, count) : null;
  const out = await engine.rotate(bytes, pages, args.degrees);
  const outBytes = out instanceof Uint8Array ? out : new Uint8Array(out);
  const base = safeFileName(att.manifest.name.replace(/\.pdf$/i, '') || 'document');
  const artifact: ArtifactCard = {
    id: `art_pdf_rot_${Date.now().toString(36)}`,
    kind: 'pdf',
    title: `Rotated PDF (${args.degrees}°): ${att.manifest.name}`,
    subtitle: `${pages ? `${pages.length} page(s)` : `All ${count} page(s)`}`,
    openRoute: '#/pdftools',
    downloadName: `${base}-rotated.pdf`,
    mime: 'application/pdf',
    dataUrl: bytesToDataUrl(outBytes, 'application/pdf'),
  };
  ctx.onStep?.({ label: `Rotated ${att.manifest.name} by ${args.degrees}°`, status: 'done' });
  return {
    ok: true,
    summary: `Rotated ${pages ? `${pages.length} page(s)` : 'all pages'} of ${att.manifest.name} by ${args.degrees}° locally.`,
    data: { degrees: args.degrees, bytes: outBytes.length },
    artifacts: [artifact],
  };
}

export async function pdfCompress(args: PdfCompressArgs, ctx: ToolContext): Promise<ToolResult> {
  const loaded = await readPdfAttachment(args.attachmentId, ctx);
  if (!loaded.ok) return loaded.res;
  const { att, bytes, engine } = loaded;
  if (typeof engine.compress !== 'function') return { ok: false, summary: 'PDF compression is unavailable.', error: 'pdf_compress_unavailable' };
  const out = await engine.compress(bytes, {
    mode: args.mode === 'raster' ? 'raster' : 'lossless',
    quality: args.quality ?? 0.72,
    dpi: args.dpi ?? 150,
  });
  const outBytes = out instanceof Uint8Array ? out : new Uint8Array(out);
  const base = safeFileName(att.manifest.name.replace(/\.pdf$/i, '') || 'document');
  const beforeKB = Math.max(1, Math.round(bytes.length / 1024));
  const afterKB = Math.max(1, Math.round(outBytes.length / 1024));
  const artifact: ArtifactCard = {
    id: `art_pdf_cmp_${Date.now().toString(36)}`,
    kind: 'pdf',
    title: `Compressed PDF: ${att.manifest.name}`,
    subtitle: `${beforeKB} KB → ${afterKB} KB`,
    openRoute: '#/pdftools',
    downloadName: `${base}-compressed.pdf`,
    mime: 'application/pdf',
    dataUrl: bytesToDataUrl(outBytes, 'application/pdf'),
  };
  ctx.onStep?.({ label: `Compressed ${att.manifest.name} (${beforeKB} KB → ${afterKB} KB)`, status: 'done' });
  return {
    ok: true,
    summary: `Compressed ${att.manifest.name} from ${beforeKB} KB to ${afterKB} KB locally.`,
    data: { beforeBytes: bytes.length, afterBytes: outBytes.length },
    artifacts: [artifact],
  };
}

export const PDF_EXTRA_TOOLS: ToolDef[] = [
  {
    name: 'pdf.split',
    description: 'Split an attached PDF locally into multiple PDFs by page groups (for example "1-3, 4-6") or every N pages, returning a PDF or ZIP artifact.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['pdf_files'],
    composite: true,
    aliases: ['split pdf', 'divide pdf'],
    pipeline: ['read PDF', 'split page groups', 'pack ZIP artifact'],
    parameters: {
      type: 'object',
      properties: {
        attachmentId: { type: 'string', description: 'Id or filename of the attached PDF' },
        groups: { type: 'string', description: 'Comma-separated page ranges, e.g. "1-3, 4-6"' },
        everyNPages: { type: 'integer', minimum: 1, maximum: 500, description: 'Split every N pages (default 1 page per file)' },
      },
      required: ['attachmentId'],
      additionalProperties: false,
    },
    zod: pdfSplitSchema,
    execute: (args, ctx) => pdfSplit(args as PdfSplitArgs, ctx),
  },
  {
    name: 'pdf.extract_pages',
    description: 'Extract specific pages (for example "1, 3-5") from an attached PDF into a new PDF artifact locally.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['pdf_files'],
    composite: true,
    aliases: ['extract pdf pages'],
    pipeline: ['read PDF', 'copy selected pages', 'create PDF artifact'],
    parameters: {
      type: 'object',
      properties: {
        attachmentId: { type: 'string', description: 'Id or filename of the attached PDF' },
        pages: { type: 'string', description: 'Pages to extract, e.g. "1, 3-5"' },
      },
      required: ['attachmentId', 'pages'],
      additionalProperties: false,
    },
    zod: pdfExtractPagesSchema,
    execute: (args, ctx) => pdfExtractPages(args as PdfExtractPagesArgs, ctx),
  },
  {
    name: 'pdf.rotate',
    description: 'Rotate pages of an attached PDF locally by 90, 180, 270, or -90 degrees.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['pdf_files'],
    composite: true,
    aliases: ['rotate pdf'],
    pipeline: ['read PDF', 'rotate pages', 'create PDF artifact'],
    parameters: {
      type: 'object',
      properties: {
        attachmentId: { type: 'string', description: 'Id or filename of the attached PDF' },
        degrees: { type: 'integer', enum: [90, 180, 270, -90], description: 'Rotation angle in degrees' },
        pages: { type: 'string', description: 'Optional pages to rotate, e.g. "1-2"' },
      },
      required: ['attachmentId', 'degrees'],
      additionalProperties: false,
    },
    zod: pdfRotateSchema,
    execute: (args, ctx) => pdfRotate(args as PdfRotateArgs, ctx),
  },
  {
    name: 'pdf.compress',
    description: 'Compress an attached PDF locally in the browser (lossless structure pack or rasterized compression).',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['pdf_files'],
    composite: true,
    aliases: ['compress pdf', 'shrink pdf'],
    pipeline: ['read PDF', 'compress locally', 'create PDF artifact'],
    parameters: {
      type: 'object',
      properties: {
        attachmentId: { type: 'string', description: 'Id or filename of the attached PDF' },
        mode: { type: 'string', enum: ['lossless', 'raster'], description: 'lossless (default) or raster for heavy image compression' },
        quality: { type: 'number', minimum: 0.2, maximum: 1 },
        dpi: { type: 'integer', minimum: 72, maximum: 300 },
      },
      required: ['attachmentId'],
      additionalProperties: false,
    },
    zod: pdfCompressSchema,
    execute: (args, ctx) => pdfCompress(args as PdfCompressArgs, ctx),
  },
];
