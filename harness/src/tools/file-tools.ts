/* Browser-executable file packaging tool (ZIP creation from attached files). */
import type { ArtifactCard, AttachmentRecord } from '../types';
import type { ToolContext } from './runtime';
import type { ToolDef, ToolResult } from './types';
import { bytesToDataUrl, safeFileName, zipStore } from '../util/misc';
import { fileCreateZipSchema, type FileCreateZipArgs } from './schemas';

export async function fileCreateZip(args: FileCreateZipArgs, ctx: ToolContext): Promise<ToolResult> {
  const all = ctx.attachments.filter((a) => Boolean(a.file));
  let selected: AttachmentRecord[];
  if (args.attachmentIds && args.attachmentIds.length) {
    selected = args.attachmentIds
      .map((id) => all.find((a) => a.manifest.id === id || a.manifest.name === id))
      .filter((a): a is AttachmentRecord => Boolean(a));
  } else {
    selected = all;
  }
  if (!selected.length) {
    return { ok: false, summary: 'Attach one or more files first to create a ZIP archive.', error: 'no_files' };
  }
  const entries: Array<{ name: string; data: Uint8Array }> = [];
  const usedNames = new Set<string>();
  for (const att of selected) {
    let name = att.manifest.name || `file-${entries.length + 1}`;
    if (usedNames.has(name)) {
      const dot = name.lastIndexOf('.');
      const stem = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : '';
      name = `${stem}-${entries.length + 1}${ext}`;
    }
    usedNames.add(name);
    entries.push({ name, data: new Uint8Array(await att.file!.arrayBuffer()) });
  }
  const zip = zipStore(entries);
  const baseName = safeFileName((args.filename || 'quiktools-files').replace(/\.zip$/i, '')) || 'quiktools-files';
  const artifact: ArtifactCard = {
    id: `art_zip_${Date.now().toString(36)}`,
    kind: 'zip',
    title: `${baseName}.zip (${entries.length} file${entries.length === 1 ? '' : 's'})`,
    subtitle: `${Math.max(1, Math.round(zip.length / 1024))} KB · ZIP`,
    downloadName: `${baseName}.zip`,
    mime: 'application/zip',
    dataUrl: bytesToDataUrl(zip, 'application/zip'),
  };
  ctx.onStep?.({ label: `Packed ${entries.length} file(s) into ZIP`, status: 'done' });
  return {
    ok: true,
    summary: `Packed ${entries.length} file(s) locally into "${artifact.downloadName}" (${Math.max(1, Math.round(zip.length / 1024))} KB).`,
    data: { fileCount: entries.length, bytes: zip.length, downloadName: artifact.downloadName },
    artifacts: [artifact],
  };
}

export const FILE_TOOLS: ToolDef[] = [
  {
    name: 'file.create_zip',
    description: 'Create a downloadable ZIP archive locally in the browser from attached files.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['pdf_files', 'image_studio', 'docs'],
    composite: true,
    aliases: ['create zip', 'zip files', 'archive files'],
    pipeline: ['read attached files', 'build ZIP in browser', 'return ZIP artifact'],
    parameters: {
      type: 'object',
      properties: {
        attachmentIds: { type: 'array', items: { type: 'string' }, description: 'Optional attachment ids or filenames (defaults to all attached files)' },
        filename: { type: 'string', description: 'Output ZIP filename without path' },
      },
      additionalProperties: false,
    },
    zod: fileCreateZipSchema,
    execute: (args, ctx) => fileCreateZip(args as FileCreateZipArgs, ctx),
  },
];
