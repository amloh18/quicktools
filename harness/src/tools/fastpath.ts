/* Tier 1: Deterministic command fast-path (0 LLM tokens).
   Intercepts unambiguous direct intents before waking or prompting the LLM. */
import type { AttachmentManifestEntry, PrivacyMode } from '../types';

export interface FastPathMatch {
  kind: 'route' | 'tool' | 'reply';
  label: string;
  reply: string;
  route?: string;
  tool?: string;
  args?: Record<string, unknown>;
}

interface RouteChip {
  re: RegExp;
  exact?: string[];
  route: string;
  label: string;
  reply: string;
}

const ROUTE_CHIPS: RouteChip[] = [
  { re: /\b(open\s+)?pdf\s*studio\b/i, exact: ['pdf studio', '/pdf', '/pdftools'], route: '#/pdftools', label: 'PDF Studio', reply: 'Opened PDF Studio.' },
  { re: /\b(email\s+signature|signature\s+(builder|generator))\b/i, exact: ['email signature', '/signature', '/emailsig', 'create an email signature'], route: '#/emailsig', label: 'Email signature', reply: 'Opened the Email Signature builder.' },
  { re: /\b(remove\s+(the\s+)?background|background\s+remover|bg\s*removal)\b/i, exact: ['remove background', '/bg', '/removebg'], route: '#/imagestudio/bg', label: 'Background remover', reply: 'Opened the background remover in Image Studio.' },
  { re: /\b(scan\s*&\s*ocr|scan\s+and\s+ocr|ocr\s+scanner|open\s+(scan|ocr))\b/i, exact: ['scan & ocr', 'ocr', '/ocr', '/scan'], route: '#/scan', label: 'Scan & OCR', reply: 'Opened Scan & OCR.' },
  { re: /\bopen\s+image\s*studio\b/i, exact: ['image studio', '/image', '/imagestudio'], route: '#/imagestudio', label: 'Image Studio', reply: 'Opened Image Studio.' },
  { re: /\bopen\s+file\s*tools\b/i, exact: ['file tools', '/filetools'], route: '#/filetools', label: 'File tools', reply: 'Opened File tools.' },
  { re: /\bopen\s+(bulk|create\s+in\s+bulk)\b/i, exact: ['create in bulk', 'bulk', '/bulk'], route: '#/bulk', label: 'Create in bulk', reply: 'Opened Create in bulk.' },
  { re: /\bopen\s+writing\s*tools?\b/i, exact: ['writing tools', '/writing'], route: '#/writing', label: 'Writing tools', reply: 'Opened Writing tools.' },
  { re: /\bopen\s+invoic(?:ing|es)\b/i, exact: ['invoicing', 'invoices', '/invoices', '/invoice', '/invoicing'], route: '#/invoices', label: 'Invoicing', reply: 'Opened Invoicing.' },
  { re: /\b(open\s+)?guided\s*setup\b/i, exact: ['guided setup', '/guide', '/guided-setup', 'open guided setup'], route: '#/guide', label: 'Guided Setup', reply: 'Opened Guided Setup.' },
  { re: /\b(open\s+)?prompt\s*(generator|builder)\b/i, exact: ['prompt generator', '/prompt', '/promptgen', 'open prompt generator'], route: '#/promptgen', label: 'Prompt Generator', reply: 'Opened the Prompt Generator.' },
  { re: /\bopen\s+local\s*ai\b/i, exact: ['local ai', '/ai', '/local-ai'], route: '#/local-ai', label: 'Local AI', reply: 'Local AI is ready.' },
  { re: /\bopen\s+(docs?\s+generator|document\s+catalogue|document\s+tools)\b/i, exact: ['docs generator', '/services'], route: '#/services', label: 'Docs Generator', reply: 'Opened the Docs Generator catalogue.' },
  { re: /\bopen\s+branding\b/i, exact: ['branding', '/brand'], route: '#/brand', label: 'Branding', reply: 'Opened Branding & letterhead.' },
];

const HELP_REPLY = [
  'Quick commands:',
  '• /invoice — open Invoicing',
  '• /pdf — open PDF Studio · /merge (with 2+ PDFs attached) — merge PDFs',
  '• /signature — email signature · /bg — background remover',
  '• /ocr or /scan — Scan & OCR · /image — Image Studio',
  '• /guide — Guided Setup · /prompt — Prompt Generator · /ai — Local AI',
  '• /commands — list every local tool command · /tools <word> — search tools',
  '• /save [title] — save this chat to local memory · /sessions — list · /resume <n> — bring one back',
  '• Attach files and say "merge" (PDFs), "crop 16:9" (image), or "remove background" (image).',
  '• Ask in plain words for anything else — I will use the local tools I need.',
].join('\n');

export function matchFastPath(input: {
  text: string;
  attachments?: AttachmentManifestEntry[];
  privacyMode?: PrivacyMode;
}): FastPathMatch | null {
  const raw = String(input.text || '').trim();
  if (!raw) return null;
  const attachments = input.attachments || [];
  const lower = raw.toLowerCase();
  const slash = /^\/([a-z][a-z0-9_-]*)\b\s*(.*)$/i.exec(raw);

  // Slash commands
  if (slash) {
    const cmd = `/${slash[1]!.toLowerCase()}`;
    if (cmd === '/help') return { kind: 'reply', label: 'Commands', reply: HELP_REPLY };
    if (cmd === '/merge') {
      const pdfs = attachments.filter((a) => a.kind === 'pdf');
      if (pdfs.length >= 2) {
        return {
          kind: 'tool',
          label: 'Merge PDFs',
          tool: 'pdf.merge',
          args: { attachmentIds: pdfs.map((a) => a.id) },
          reply: `Merging ${pdfs.length} PDFs locally…`,
        };
      }
      return { kind: 'reply', label: 'Merge PDFs', reply: 'Attach 2 or more PDF files, then send /merge (or say "merge these PDFs").' };
    }
    for (const chip of ROUTE_CHIPS) {
      if (chip.exact && chip.exact.some((e) => e.toLowerCase() === cmd)) {
        return { kind: 'route', label: chip.label, route: chip.route, reply: chip.reply };
      }
    }
    return null;
  }

  // Attachment + clear direct verb fast paths
  const pdfs = attachments.filter((a) => a.kind === 'pdf');
  const images = attachments.filter((a) => a.kind === 'image');

  if (pdfs.length >= 2 && /\b(merge|combine|join|stitch|concatenate|put .* together)\b/i.test(lower)) {
    return {
      kind: 'tool',
      label: 'Merge PDFs',
      tool: 'pdf.merge',
      args: { attachmentIds: pdfs.map((a) => a.id) },
      reply: `Merging ${pdfs.length} PDFs locally…`,
    };
  }

  if (pdfs.length >= 1 && /\b(extract|summar|scan|ocr|read|pull out|get) (the )?(text|fields|data|details|summary)?\s*(from|of)?\s*(this |the |attached )?pdf\b/i.test(lower)) {
    return {
      kind: 'tool',
      label: 'Read attached PDF',
      tool: 'pdf.scan_and_extract',
      args: { attachmentId: pdfs[0]!.id },
      reply: 'Reading the attached PDF locally…',
    };
  }

  if (images.length >= 1) {
    const crop = /\bcrop\b(?:\s+(?:it\s+)?(?:to\s+|in\s+)?(\d{1,2}:\d{1,2}))?/i.exec(raw);
    if (crop) {
      const args: Record<string, unknown> = { op: 'crop', attachmentId: images[0]!.id };
      if (crop[1]) args.aspect = crop[1];
      return { kind: 'tool', label: 'Crop image ' + (crop[1] || ''), tool: 'image_studio.process', args, reply: 'Cropping the image locally…' };
    }
    const resize = /\bresize\b(?:\s+(?:it\s+)?to\s+(\d{2,5})\s*[x×]\s*(\d{2,5}))?/i.exec(raw);
    if (resize) {
      const args: Record<string, unknown> = { op: 'resize', attachmentId: images[0]!.id };
      if (resize[1] && resize[2]) { args.width = Number(resize[1]); args.height = Number(resize[2]); }
      return { kind: 'tool', label: 'Resize image', tool: 'image_studio.process', args, reply: 'Resizing the image locally…' };
    }
    const compress = /\bcompress\b(?:\s+(?:to\s+|under\s+|below\s+)?(\d{2,6})\s*(kb|mb))?/i.exec(raw);
    if (compress) {
      const args: Record<string, unknown> = { op: 'compress', attachmentId: images[0]!.id };
      if (compress[1] && compress[2]) args.maxKB = compress[2]!.toLowerCase() === 'mb' ? Number(compress[1]) * 1024 : Number(compress[1]);
      return { kind: 'tool', label: 'Compress image', tool: 'image_studio.process', args, reply: 'Compressing the image locally…' };
    }
    if (/\b(remove|delete|erase|strip)\s+(the\s+)?background\b/i.test(lower)) {
      return {
        kind: 'tool',
        label: 'Remove background',
        tool: 'image_studio.process',
        args: { op: 'remove_bg', attachmentId: images[0]!.id },
        reply: 'Removing the background locally…',
      };
    }
    if (/\b(strip|remove)\s+(exif|metadata)\b/i.test(lower)) {
      return {
        kind: 'tool',
        label: 'Strip metadata',
        tool: 'image_studio.process',
        args: { op: 'strip_metadata', attachmentId: images[0]!.id },
        reply: 'Stripping image metadata locally…',
      };
    }
    if (/\bupscale\b|\b2x\b/i.test(lower)) {
      return {
        kind: 'tool',
        label: 'Upscale image',
        tool: 'image_studio.process',
        args: { op: 'upscale', attachmentId: images[0]!.id },
        reply: 'Upscaling the image locally…',
      };
    }
  }

  // Exact quick-action chips (short, unambiguous phrases only)
  const normalized = lower.replace(/[.!?]+$/g, '').replace(/\s+/g, ' ').trim();
  for (const chip of ROUTE_CHIPS) {
    if (chip.exact && chip.exact.some((e) => e.toLowerCase() === normalized && !['invoice', 'signature', 'pdf'].includes(e.toLowerCase()))) {
      return { kind: 'route', label: chip.label, route: chip.route, reply: chip.reply };
    }
    if (normalized.length <= 48 && chip.re.test(raw)) {
      // Only intercept short direct commands, never a full sentence that asks for real work.
      if (!/\b(create|make|generate|write|draft|explain|how|why|what|summar|translat|extract)\b/i.test(normalized) || /^open\s/.test(normalized)) {
        return { kind: 'route', label: chip.label, route: chip.route, reply: chip.reply };
      }
    }
  }

  // Unambiguous "Create an invoice" chip → open Invoicing directly (when the studio flow did not handle it).
  if (/^(please\s+)?create (me )?an? invoice$/i.test(normalized)) {
    return { kind: 'route', label: 'Invoicing', route: '#/invoices', reply: 'Opened Invoicing so you can create the invoice.' };
  }

  return null;
}
