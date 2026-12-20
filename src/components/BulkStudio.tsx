import React, { useMemo, useRef, useState } from 'react';
import {
  applyTransform,
  autoMapColumns,
  discoverBatchSchema,
  extractStructuredFieldsFromText,
  generateSequences,
  validateDataset,
} from '../bulk/mapper';
import {
  buildCsv,
  buildErrorsJson,
  buildManifestCsv,
  buildStoreZip,
  decodeBytesAuto,
  extractDocxText,
  extractTemplateTokens,
  parseDelimitedText,
  parseJsonRecords,
  renderPrintDocumentHtml,
} from '../bulk/exporters';
import type {
  BatchRunState,
  BulkMode,
  ColumnMapping,
  CsvExportOptions,
  ErrorAuditEntry,
  ExtractedFileItem,
  ParsedDataset,
  PrintSheetLayout,
  RunManifestEntry,
  SequenceRule,
  TargetField,
  TransformKind,
} from '../bulk/types';

export interface BulkStudioProps {
  onAiAssist?: (prompt: string) => Promise<string>;
}

const DEFAULT_TARGETS: TargetField[] = [
  { key: 'name', label: 'Full Name', required: true },
  { key: 'code', label: 'Certificate / ID No.', required: false },
  { key: 'designation', label: 'Designation / Role', required: false },
  { key: 'department', label: 'Department / Track', required: false },
  { key: 'email', label: 'Email', required: false },
  { key: 'date', label: 'Issue Date', required: false },
  { key: 'amount', label: 'Amount / Total', required: false },
];

const DEFAULT_TEMPLATE_HTML = `<div style="border:2px solid #0f172a;padding:20px;border-radius:10px;">
  <div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#2563eb;">Certificate of Completion</div>
  <h2 style="margin:10px 0 6px;font-size:22px;">{{name}}</h2>
  <p style="margin:0 0 12px;color:#475569;">{{designation}} · {{department}}</p>
  <div style="display:flex;justify-content:space-between;font-size:12px;color:#334155;">
    <span>No: <strong>{{code}}</strong></span>
    <span>Date: <strong>{{date}}</strong></span>
  </div>
</div>`;

/** 100% client-side Bulk Studio: initial hub + Files->CSV + Records->Docs + Template+Sequence. */
export const BulkStudio: React.FC<BulkStudioProps> = ({ onAiAssist }) => {
  const [mode, setMode] = useState<BulkMode | null>(null);
  const [aiStatus, setAiStatus] = useState<'idle' | 'thinking' | 'writing'>('idle');

  // Shared pause / resume / cancel ref for chunked batch execution
  const controlRef = useRef<{ paused: boolean; cancelled: boolean }>({ paused: false, cancelled: false });

  // Mode 1: Files -> CSV
  const [files, setFiles] = useState<ExtractedFileItem[]>([]);
  const [csvOpts, setCsvOpts] = useState<CsvExportOptions>({
    delimiter: ',',
    includeBom: true,
    neutralizeFormulas: true,
  });
  const [passwordModalFile, setPasswordModalFile] = useState<ExtractedFileItem | null>(null);
  const [pdfPasswordInput, setPdfPasswordInput] = useState('');

  // Mode 2 & 3: Records -> Documents / Template + Sequence
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [templateHtml, setTemplateHtml] = useState(DEFAULT_TEMPLATE_HTML);
  const [mappings, setMappings] = useState<ColumnMapping[]>([]);
  const [sequenceRule, setSequenceRule] = useState<SequenceRule>({
    enabled: true,
    targetField: 'code',
    prefix: 'CERT-2026-',
    suffix: '',
    startNumber: 1,
    zeroPad: 4,
    step: 1,
    scope: 'per_row',
    resumeFrom: null,
    existingIds: [],
  });
  const [previewIdx, setPreviewIdx] = useState(0);
  const [mappingModalOpen, setMappingModalOpen] = useState(false);
  const [sheetLayout, setSheetLayout] = useState<PrintSheetLayout>('1up');
  const [batchState, setBatchState] = useState<BatchRunState>({
    status: 'idle',
    processed: 0,
    total: 0,
    lastSequenceNumber: null,
    manifest: [],
    errors: [],
  });

  const templateTokens = useMemo(() => extractTemplateTokens(templateHtml), [templateHtml]);

  const effectiveTargets = useMemo<TargetField[]>(() => {
    const byKey = new Map<string, TargetField>(DEFAULT_TARGETS.map((t) => [t.key, t]));
    for (const tok of templateTokens) {
      if (!byKey.has(tok)) {
        byKey.set(tok, { key: tok, label: tok.replace(/[_-]+/g, ' '), required: tok === 'name' });
      }
    }
    return Array.from(byKey.values());
  }, [templateTokens]);

  const validation = useMemo(() => {
    if (!dataset) return null;
    return validateDataset(dataset, mappings, templateTokens, sequenceRule);
  }, [dataset, mappings, templateTokens, sequenceRule]);

  const seqPreview = useMemo(() => {
    if (!dataset) return { ids: [], dryRun: null };
    return generateSequences(dataset.rows, dataset.headers, sequenceRule);
  }, [dataset, sequenceRule]);

  const resolvedRecords = useMemo(() => {
    if (!dataset) return [];
    return dataset.rows.map((row, rIdx) => {
      const out: Record<string, string> = {};
      for (const m of mappings) {
        if (!m.sourceColumn) continue;
        const cIdx = dataset.headers.indexOf(m.sourceColumn);
        out[m.targetKey] = applyTransform(cIdx >= 0 ? row[cIdx] : '', m.transform);
      }
      if (sequenceRule.enabled && sequenceRule.targetField && seqPreview.ids[rIdx]) {
        out[sequenceRule.targetField] = seqPreview.ids[rIdx];
      }
      return out;
    });
  }, [dataset, mappings, sequenceRule, seqPreview.ids]);

  function loadDataset(parsed: ParsedDataset) {
    setDataset(parsed);
    const nextMaps = autoMapColumns(parsed.headers, effectiveTargets);
    setMappings(nextMaps);
    setPreviewIdx(0);
    if (nextMaps.some((m) => m.confidence !== 'High')) setMappingModalOpen(true);
  }

  function handlePasteImport() {
    const trimmed = pasteText.trim();
    if (!trimmed) return;
    const parsed = trimmed.startsWith('[') || trimmed.startsWith('{')
      ? parseJsonRecords(trimmed, 'pasted.json')
      : parseDelimitedText(trimmed, 'pasted.csv');
    loadDataset(parsed);
  }

  async function handleDatasetFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { text, encoding } = decodeBytesAuto(bytes);
    const parsed = file.name.toLowerCase().endsWith('.json')
      ? parseJsonRecords(text, file.name)
      : parseDelimitedText(text, file.name, encoding);
    loadDataset(parsed);
  }

  async function handleMultiFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const list = Array.from(e.target.files || []);
    if (!list.length) return;
    const extracted: ExtractedFileItem[] = [];

    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      const ext = f.name.split('.').pop()?.toLowerCase() || '';
      const id = `${Date.now()}-${i}-${f.name}`;
      try {
        let rawText = '';
        let fileKind: ExtractedFileItem['fileKind'] = 'txt';
        if (ext === 'docx') {
          fileKind = 'docx';
          rawText = await extractDocxText(await f.arrayBuffer());
        } else if (ext === 'pdf') {
          fileKind = 'pdf';
          rawText = `[PDF queued: ${f.name}]`;
        } else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
          fileKind = 'image';
          rawText = `[Scan queued for OCR: ${f.name}]`;
        } else {
          const decoded = decodeBytesAuto(new Uint8Array(await f.arrayBuffer()));
          rawText = decoded.text;
        }
        const { fingerprint, fields } = extractStructuredFieldsFromText(rawText, f.name);
        extracted.push({
          id,
          fileName: f.name,
          fileSize: f.size,
          fileKind,
          pageCount: 1,
          fingerprint,
          layoutGroup: fingerprint,
          status: 'done',
          rawText,
          fields,
        });
      } catch (err) {
        extracted.push({
          id,
          fileName: f.name,
          fileSize: f.size,
          fileKind: 'other',
          pageCount: 0,
          fingerprint: 'ERROR',
          layoutGroup: 'ERROR',
          status: 'error',
          errorCode: 'EXTRACT_FAILED',
          errorMessage: err instanceof Error ? err.message : 'Unreadable file',
          rawText: '',
          fields: { file_name: f.name },
        });
      }
    }
    setFiles((prev) => {
      const next = [...prev, ...extracted];
      discoverBatchSchema(next);
      return next;
    });
  }

  async function handleAiPatternFillFiles() {
    if (!onAiAssist || !files.length) return;
    const done = files.filter((f) => f.status === 'done' && f.rawText);
    if (!done.length) return;
    setAiStatus('thinking');
    try {
      const digest = done.slice(0, 6).map((f, i) => `File ${i + 1} (${f.fileName}):\n${f.rawText.slice(0, 420)}`).join('\n---\n');
      const schemaRaw = await onAiAssist(`Find common CSV column names across these documents. Reply JSON array only:\n${digest}`);
      const colsMatch = schemaRaw.match(/\[[\s\S]*?\]/);
      const cols: string[] = colsMatch ? JSON.parse(colsMatch[0]) : ['name', 'id', 'date', 'amount'];
      setAiStatus('writing');
      const updated = [...files];
      for (const item of updated) {
        if (item.status !== 'done' || !item.rawText) continue;
        const rowRaw = await onAiAssist(`Extract JSON object for columns ${JSON.stringify(cols)} from:\n${item.rawText.slice(0, 1000)}`);
        const objMatch = rowRaw.match(/\{[\s\S]*\}/);
        if (objMatch) {
          const parsed = JSON.parse(objMatch[0]);
          for (const col of cols) {
            if (parsed[col] != null && String(parsed[col]).trim()) {
              item.fields[col] = String(parsed[col]).trim();
            }
          }
        }
      }
      setFiles(updated);
    } catch {
      // Retain deterministic extracted values
    } finally {
      setAiStatus('idle');
    }
  }

  async function handleAiCleanClick() {
    if (!onAiAssist || !dataset) return;
    const unmapped = mappings.filter((m) => m.confidence === 'Unmapped');
    if (!unmapped.length) return;
    setAiStatus('thinking');
    try {
      const prompt = `Suggest matching source headers from ${JSON.stringify(dataset.headers)} for target fields ${JSON.stringify(unmapped.map((u) => u.targetKey))}. Return JSON object {targetKey: sourceHeader}.`;
      setAiStatus('writing');
      const reply = await onAiAssist(prompt);
      const parsed = JSON.parse(reply.match(/\{[\s\S]*\}/)?.[0] || '{}');
      setMappings((prev) =>
        prev.map((m) =>
          parsed[m.targetKey] && dataset.headers.includes(parsed[m.targetKey])
            ? { ...m, sourceColumn: parsed[m.targetKey], confidence: 'Review', score: 0.78, reason: 'Local AI suggestion' }
            : m,
        ),
      );
    } catch {
      // Deterministic mappings stay intact if AI reply isn't JSON
    } finally {
      setAiStatus('idle');
    }
  }

  function updateMapping(targetKey: string, patch: Partial<ColumnMapping>) {
    setMappings((prev) =>
      prev.map((m) =>
        m.targetKey === targetKey
          ? { ...m, ...patch, confidence: patch.sourceColumn === '' ? 'Unmapped' : 'High', reason: 'Manual review' }
          : m,
      ),
    );
  }

  function updateTransform(targetKey: string, kind: TransformKind) {
    setMappings((prev) =>
      prev.map((m) => (m.targetKey === targetKey ? { ...m, transform: { ...m.transform, kind } } : m)),
    );
  }

  async function runChunkedExportZip() {
    if (!dataset || !resolvedRecords.length) return;
    controlRef.current = { paused: false, cancelled: false };
    const manifest: RunManifestEntry[] = [];
    const errors: ErrorAuditEntry[] = [];
    const zipEntries: Array<{ name: string; bytes: Uint8Array }> = [];
    const enc = new TextEncoder();
    const total = resolvedRecords.length;
    let lastSeq = sequenceRule.resumeFrom ?? sequenceRule.startNumber;

    setBatchState({
      status: 'running',
      processed: 0,
      total,
      lastSequenceNumber: lastSeq,
      manifest: [],
      errors: [],
      startedAt: new Date().toISOString(),
    });

    const CHUNK = 5;
    for (let i = 0; i < total; i += CHUNK) {
      while (controlRef.current.paused && !controlRef.current.cancelled) {
        await new Promise((r) => setTimeout(r, 120));
      }
      if (controlRef.current.cancelled) {
        setBatchState((s) => ({
          ...s,
          status: 'cancelled',
          lastSequenceNumber: lastSeq,
          manifest,
          errors,
          finishedAt: new Date().toISOString(),
        }));
        setSequenceRule((r) => ({ ...r, resumeFrom: lastSeq }));
        return;
      }

      const sliceEnd = Math.min(total, i + CHUNK);
      for (let j = i; j < sliceEnd; j++) {
        const rec = resolvedRecords[j];
        const label = (rec.name || rec.code || `record-${j + 1}`).replace(/[^\w-]+/g, '-');
        const outName = `${label}-${j + 1}.html`;
        const html = renderPrintDocumentHtml(templateHtml, [rec], sheetLayout);
        zipEntries.push({ name: outName, bytes: enc.encode(html) });
        manifest.push({
          index: j,
          recordKey: rec.code || rec.email || `row-${j + 1}`,
          outputName: outName,
          sequenceId: rec[sequenceRule.targetField] || undefined,
          status: 'ok',
        });
        lastSeq = (sequenceRule.resumeFrom ?? sequenceRule.startNumber) + (j + 1) * sequenceRule.step;
      }

      setBatchState((s) => ({
        ...s,
        processed: sliceEnd,
        lastSequenceNumber: lastSeq,
        manifest: [...manifest],
        errors: [...errors],
      }));
      await new Promise((r) => setTimeout(r, 0));
    }

    zipEntries.push({ name: 'run_manifest.csv', bytes: enc.encode(buildManifestCsv(manifest)) });
    zipEntries.push({ name: 'errors.json', bytes: enc.encode(buildErrorsJson(errors)) });
    const blob = buildStoreZip(zipEntries);
    triggerDownload(blob, 'bulk-documents.zip');

    setBatchState((s) => ({
      ...s,
      status: 'done',
      processed: total,
      lastSequenceNumber: lastSeq,
      manifest,
      errors,
      finishedAt: new Date().toISOString(),
    }));
  }

  function exportFilesToCsv() {
    const done = files.filter((f) => f.status === 'done');
    const colSet = new Set<string>(['file_name', 'layout_group']);
    done.forEach((f) => Object.keys(f.fields).forEach((k) => colSet.add(k)));
    const headers = Array.from(colSet);
    const rows = done.map((f) => headers.map((h) => (h === 'layout_group' ? f.layoutGroup : f.fields[h] || '')));
    const csv = buildCsv(headers, rows, csvOpts);
    triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'extracted-files.csv');
  }

  return (
    <section className="min-w-0 max-w-full overflow-x-hidden rounded-2xl border border-[var(--ax-line)] bg-[var(--ax-surface)] p-5 text-[var(--ax-ink)]">
      {/* Initial Hub Screen with Pip Mascot & Option Tiles */}
      {!mode && (
        <div className="space-y-5 rounded-2xl border border-[var(--ax-line)] bg-[var(--ax-surface-2)] p-6">
          <div className="mx-auto flex max-w-xl flex-col items-center text-center gap-2">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--ax-accent-soft)] text-[var(--ax-accent)]" aria-label="Pip mascot">
              <svg viewBox="0 0 64 64" className="h-12 w-12" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="14" y="16" width="36" height="34" rx="12" fill="var(--ax-surface)" />
                <circle cx="26" cy="31" r="2.5" fill="currentColor" />
                <circle cx="38" cy="31" r="2.5" fill="currentColor" />
                <path d="M27 39c2.5 2.5 7.5 2.5 10 0" strokeLinecap="round" />
                <path d="M32 10v6" strokeLinecap="round" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold">What would you like to batch today?</h1>
            <p className="text-sm text-[var(--ax-muted)]">Drop files to extract spreadsheets or generate certificates, slips, and letters locally.</p>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <button type="button" onClick={() => setMode('files_to_csv')} className="rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface)] p-4 text-left hover:border-[var(--ax-accent)]">
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--ax-accent)]">Extractor</div>
              <div className="mt-1 font-semibold">Files → CSV</div>
              <p className="mt-1 text-xs text-[var(--ax-muted)]">Import PDFs, scans, DOCX, or TXT and extract structured pattern rows into CSV cells.</p>
            </button>
            <button type="button" onClick={() => setMode('records_to_docs')} className="rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface)] p-4 text-left hover:border-[var(--ax-accent)]">
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--ax-accent)]">Generator + Sequence</div>
              <div className="mt-1 font-semibold">Records &amp; People → Documents</div>
              <p className="mt-1 text-xs text-[var(--ax-muted)]">Upload CSV/TSV/JSON or use team records, auto-map columns, add auto-incrementing serials, and export PDF/ZIP.</p>
            </button>
          </div>

          <div className="grid gap-2 sm:grid-cols-4">
            <button type="button" onClick={() => { setMode('template_sequence'); setSequenceRule((r) => ({ ...r, enabled: true, prefix: 'CERT-2026-' })); }} className="rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface)] p-3 text-left text-xs hover:border-[var(--ax-accent)]">
              <div className="font-semibold">Batch Certificates</div>
              <div className="text-[var(--ax-muted)]">Auto serial CERT-2026-0001</div>
            </button>
            <button type="button" onClick={() => { setMode('records_to_docs'); setSheetLayout('1up'); }} className="rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface)] p-3 text-left text-xs hover:border-[var(--ax-accent)]">
              <div className="font-semibold">Offer / Letters Pack</div>
              <div className="text-[var(--ax-muted)]">CSV or JSON → PDFs</div>
            </button>
            <button type="button" onClick={() => setMode('files_to_csv')} className="rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface)] p-3 text-left text-xs hover:border-[var(--ax-accent)]">
              <div className="font-semibold">Scans &amp; PDFs → CSV</div>
              <div className="text-[var(--ax-muted)]">Extract tables locally</div>
            </button>
            <button type="button" onClick={() => { setMode('records_to_docs'); setSheetLayout('4up'); }} className="rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface)] p-3 text-left text-xs hover:border-[var(--ax-accent)]">
              <div className="font-semibold">4-up Badges &amp; Cards</div>
              <div className="text-[var(--ax-muted)]">2×2 print-ready sheet</div>
            </button>
          </div>

          <div className="text-center text-xs text-[var(--ax-muted)]">100% local · Zero uploads · Works offline</div>

          <div className="ad-slot flex h-[90px] items-center justify-center rounded-xl border border-dashed border-[var(--ax-line)] text-xs text-[var(--ax-muted)]" data-ad-slot="page">
            Ad space (fixed height 90px)
          </div>
        </div>
      )}

      {/* Adaptive Workspace: Files -> CSV (Top 1-Row Carousel + Bottom Full-Width Preview) */}
      {mode === 'files_to_csv' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Files → CSV Extractor</h2>
            <button type="button" onClick={() => setMode(null)} className="rounded-lg border border-[var(--ax-line)] px-3 py-1.5 text-xs">
              Change mode
            </button>
          </div>

          <section className="min-w-0 max-w-full space-y-3 rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface-2)] p-4">
            {files.length === 0 ? (
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--ax-line)] bg-[var(--ax-surface)] p-5 text-center hover:border-[var(--ax-accent)]">
                <span className="font-medium">Drop or choose PDFs, DOCX, images, or TXT files</span>
                <input type="file" multiple accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" onChange={handleMultiFileImport} className="sr-only" />
              </label>
            ) : (
              <div className="flex w-full min-w-0 flex-nowrap gap-2.5 overflow-x-auto pb-1" role="list" aria-label="Imported files carousel">
                <label className="flex w-44 shrink-0 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--ax-line)] bg-[var(--ax-surface)] p-3 text-center text-xs hover:border-[var(--ax-accent)]" role="listitem">
                  <span className="font-semibold">+ Drop PDF / Files</span>
                  <span className="mt-0.5 text-[10px] text-[var(--ax-muted)]">Add more files</span>
                  <input type="file" multiple accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" onChange={handleMultiFileImport} className="sr-only" />
                </label>
                {files.map((f) => (
                  <article key={f.id} role="listitem" className="w-56 shrink-0 rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface)] p-3 text-xs">
                    <div className="flex items-center justify-between gap-1">
                      <span className="rounded-full border border-[var(--ax-line)] px-2 py-0.5 text-[10px]">{f.status}</span>
                      <span className="text-[10px] text-[var(--ax-muted)]">{f.fingerprint}</span>
                    </div>
                    <div className="mt-1.5 truncate font-semibold" title={f.fileName}>{f.fileName}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--ax-muted)]">{Object.keys(f.fields).length} extracted field(s)</div>
                  </article>
                ))}
              </div>
            )}
            {mappingModalOpen && dataset && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <dialog open className="m-0 flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--ax-line)] bg-[var(--ax-surface)] text-[var(--ax-ink)]">
            <div className="flex items-center justify-between border-b border-[var(--ax-line)] bg-[var(--ax-surface-2)] px-4 py-3">
              <div>
                <h3 className="text-sm font-bold">Map Spreadsheet Columns</h3>
                <p className="text-xs text-[var(--ax-muted)]">{dataset.name} · {dataset.rows.length} rows × {dataset.headers.length} columns</p>
              </div>
              <button type="button" onClick={() => setMappingModalOpen(false)} className="rounded border border-[var(--ax-line)] px-2 py-1 text-xs">×</button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--ax-surface-2)] text-[var(--ax-muted)]">
                  <tr><th className="p-2">Target</th><th className="p-2">Confidence</th><th className="p-2">Column</th><th className="p-2">Transform</th></tr>
                </thead>
                <tbody>
                  {mappings.map((m) => (
                    <tr key={m.targetKey} className="border-t border-[var(--ax-line)]">
                      <td className="p-2 font-medium">{m.label}</td>
                      <td className="p-2">{m.confidence}</td>
                      <td className="p-2">
                        <select value={m.sourceColumn} onChange={(e) => updateMapping(m.targetKey, { sourceColumn: e.target.value })} className="rounded border border-[var(--ax-line)] bg-[var(--ax-surface)] px-2 py-1">
                          <option value="">— Unmapped —</option>
                          {dataset.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                        </select>
                      </td>
                      <td className="p-2">
                        <select value={m.transform.kind} onChange={(e) => updateTransform(m.targetKey, e.target.value as TransformKind)} className="rounded border border-[var(--ax-line)] bg-[var(--ax-surface)] px-2 py-1">
                          <option value="trim">Trim</option>
                          <option value="uppercase">UPPERCASE</option>
                          <option value="titlecase">Title Case</option>
                          <option value="date_iso">ISO Date</option>
                          <option value="currency">Currency</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end border-t border-[var(--ax-line)] bg-[var(--ax-surface-2)] px-4 py-3">
              <button type="button" onClick={() => setMappingModalOpen(false)} className="rounded-lg bg-[var(--ax-accent)] px-4 py-1.5 text-xs font-semibold text-[var(--color-secondary,#F5F4ED)]">Apply Mapping &amp; Preview</button>
            </div>
          </dialog>
        </div>
      )}
    </section>

          {files.some((f) => f.status === 'done') && (() => {
            const done = files.filter((f) => f.status === 'done');
            const headers = discoverBatchSchema(done).columns;
            return (
              <section className="space-y-3 rounded-xl border border-[var(--ax-line)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold">CSV Cells Preview ({done.length} rows × {headers.length} cols)</span>
                  {onAiAssist && (
                    <button type="button" onClick={handleAiPatternFillFiles} className="rounded-lg border border-[var(--ax-line)] px-3 py-1 text-xs">
                      {aiStatus === 'idle' ? 'AI Find Pattern & Fill CSV' : `Pip ${aiStatus}…`}
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto rounded-xl border border-[var(--ax-line)]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-[var(--ax-surface-2)] text-[var(--ax-muted)]">
                      <tr>
                        <th className="border-b border-r border-[var(--ax-line)] px-2 py-1.5 text-center">#</th>
                        {headers.map((h) => (
                          <th key={h} className="border-b border-r border-[var(--ax-line)] px-2.5 py-1.5 font-semibold text-[var(--ax-ink)]">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {done.map((f, rIdx) => (
                        <tr key={f.id}>
                          <td className="border-b border-r border-[var(--ax-line)] bg-[var(--ax-surface-2)] px-2 py-1 text-center text-[11px] text-[var(--ax-muted)]">
                            {rIdx + 1}
                          </td>
                          {headers.map((h) => (
                            <td key={h} className="border-b border-r border-[var(--ax-line)] p-0">
                              <input
                                value={h === 'layout_group' ? f.fingerprint : f.fields[h] || ''}
                                readOnly={h === 'layout_group'}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFiles((prev) =>
                                    prev.map((x) => (x.id === f.id ? { ...x, fields: { ...x.fields, [h]: val } } : x)),
                                  );
                                }}
                                className="w-full min-w-[120px] bg-transparent px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-inset focus:ring-[var(--ax-accent)]"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={csvOpts.includeBom} onChange={(e) => setCsvOpts((o) => ({ ...o, includeBom: e.target.checked }))} />
                    Excel UTF-8 BOM
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={csvOpts.neutralizeFormulas} onChange={(e) => setCsvOpts((o) => ({ ...o, neutralizeFormulas: e.target.checked }))} />
                    Neutralize =/+/-/@ formulas
                  </label>
                  <button type="button" onClick={exportFilesToCsv} className="ml-auto rounded-lg bg-[var(--ax-accent)] px-4 py-1.5 font-semibold text-[var(--color-secondary,#F5F4ED)]">
                    Export CSV ({done.length})
                  </button>
                </div>
                {mappingModalOpen && dataset && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <dialog open className="m-0 flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--ax-line)] bg-[var(--ax-surface)] text-[var(--ax-ink)]">
            <div className="flex items-center justify-between border-b border-[var(--ax-line)] bg-[var(--ax-surface-2)] px-4 py-3">
              <div>
                <h3 className="text-sm font-bold">Map Spreadsheet Columns</h3>
                <p className="text-xs text-[var(--ax-muted)]">{dataset.name} · {dataset.rows.length} rows × {dataset.headers.length} columns</p>
              </div>
              <button type="button" onClick={() => setMappingModalOpen(false)} className="rounded border border-[var(--ax-line)] px-2 py-1 text-xs">×</button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--ax-surface-2)] text-[var(--ax-muted)]">
                  <tr><th className="p-2">Target</th><th className="p-2">Confidence</th><th className="p-2">Column</th><th className="p-2">Transform</th></tr>
                </thead>
                <tbody>
                  {mappings.map((m) => (
                    <tr key={m.targetKey} className="border-t border-[var(--ax-line)]">
                      <td className="p-2 font-medium">{m.label}</td>
                      <td className="p-2">{m.confidence}</td>
                      <td className="p-2">
                        <select value={m.sourceColumn} onChange={(e) => updateMapping(m.targetKey, { sourceColumn: e.target.value })} className="rounded border border-[var(--ax-line)] bg-[var(--ax-surface)] px-2 py-1">
                          <option value="">— Unmapped —</option>
                          {dataset.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                        </select>
                      </td>
                      <td className="p-2">
                        <select value={m.transform.kind} onChange={(e) => updateTransform(m.targetKey, e.target.value as TransformKind)} className="rounded border border-[var(--ax-line)] bg-[var(--ax-surface)] px-2 py-1">
                          <option value="trim">Trim</option>
                          <option value="uppercase">UPPERCASE</option>
                          <option value="titlecase">Title Case</option>
                          <option value="date_iso">ISO Date</option>
                          <option value="currency">Currency</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end border-t border-[var(--ax-line)] bg-[var(--ax-surface-2)] px-4 py-3">
              <button type="button" onClick={() => setMappingModalOpen(false)} className="rounded-lg bg-[var(--ax-accent)] px-4 py-1.5 text-xs font-semibold text-[var(--color-secondary,#F5F4ED)]">Apply Mapping &amp; Preview</button>
            </div>
          </dialog>
        </div>
      )}
    </section>
            );
          })()}

          {passwordModalFile && (
            <dialog open className="rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface)] p-4 text-[var(--ax-ink)]">
              <p className="text-sm font-semibold">Enter password once for {passwordModalFile.fileName}</p>
              <input type="password" value={pdfPasswordInput} onChange={(e) => setPdfPasswordInput(e.target.value)} className="mt-2 w-full rounded border border-[var(--ax-line)] px-2 py-1 text-sm" />
              <div className="mt-3 flex justify-end gap-2">
                <button type="button" onClick={() => { setPasswordModalFile(null); setPdfPasswordInput(''); }} className="rounded border border-[var(--ax-line)] px-3 py-1 text-xs">
                  Skip file
                </button>
              </div>
            </dialog>
          )}
        </div>
      )}

      {/* Adaptive Workspace: Records -> Documents OR Template + Sequence (Inline Breadcrumb + Left Vertical Steps + Right Full-Height Preview) */}
      {(mode === 'records_to_docs' || mode === 'template_sequence') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ax-line)] pb-2.5 text-xs">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[var(--ax-muted)]">
              <button type="button" onClick={() => setMode(null)} className="hover:text-[var(--ax-ink)]">Home</button>
              <span>›</span>
              <button type="button" onClick={() => setMode(null)} className="hover:text-[var(--ax-ink)]">Create in bulk</button>
              <span>›</span>
              <span className="font-semibold text-[var(--ax-ink)]">{mode === 'template_sequence' ? 'Template + Sequence' : 'Records → Docs'}</span>
            </nav>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => setMode('files_to_csv')} className="rounded-lg border border-[var(--ax-line)] px-2.5 py-1 text-xs">Files → CSV</button>
              <button type="button" onClick={() => setMode('records_to_docs')} className="rounded-lg border border-[var(--ax-accent)] bg-[var(--ax-accent)] px-2.5 py-1 text-xs text-[var(--color-secondary,#F5F4ED)]">Generate Docs</button>
              {dataset && (
                <button type="button" onClick={() => setMappingModalOpen(true)} className="rounded-lg border border-[var(--ax-line)] px-2.5 py-1 text-xs">
                  Popup Mapper
                </button>
              )}
              {onAiAssist && (
                <button type="button" onClick={handleAiCleanClick} className="rounded-lg border border-[var(--ax-line)] px-2.5 py-1 text-xs">
                  {aiStatus === 'idle' ? 'AI Auto-Map' : `Pip ${aiStatus}…`}
                </button>
              )}
              <button type="button" onClick={() => setMode(null)} className="rounded-lg border border-[var(--ax-line)] px-2.5 py-1 text-xs">
                Hub
              </button>
            </div>
          </div>

          <div className="grid gap-4 lg:h-[calc(100vh-118px)] lg:min-h-[540px] lg:grid-cols-[minmax(420px,1.05fr)_minmax(360px,0.95fr)]">
            {/* Left Vertical Steps Column */}
            <div className="min-w-0 space-y-3 lg:overflow-y-auto lg:pr-1">
              <div className="space-y-2 rounded-xl border border-[var(--ax-line)] p-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-[var(--ax-muted)]">1. Data Source (CSV / TSV / JSON)</div>
                <input type="file" accept=".csv,.tsv,.json,.txt" onChange={handleDatasetFileChange} className="block w-full text-xs" />
                <textarea rows={3} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Or paste CSV/TSV/JSON rows here..." className="w-full rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface-2)] p-2 text-xs" />
                <button type="button" onClick={handlePasteImport} className="rounded-lg border border-[var(--ax-line)] px-3 py-1 text-xs">
                  Load pasted records
                </button>
              </div>

              <div className="space-y-2 rounded-xl border border-[var(--ax-line)] p-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-[var(--ax-muted)]">2. Sequence Counter</div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <input aria-label="Prefix" value={sequenceRule.prefix} onChange={(e) => setSequenceRule((r) => ({ ...r, prefix: e.target.value }))} placeholder="Prefix" className="rounded border border-[var(--ax-line)] px-2 py-1" />
                  <input aria-label="Start" type="number" value={sequenceRule.startNumber} onChange={(e) => setSequenceRule((r) => ({ ...r, startNumber: Number(e.target.value) || 1 }))} className="rounded border border-[var(--ax-line)] px-2 py-1" />
                  <input aria-label="Padding" type="number" value={sequenceRule.zeroPad} onChange={(e) => setSequenceRule((r) => ({ ...r, zeroPad: Number(e.target.value) || 0 }))} className="rounded border border-[var(--ax-line)] px-2 py-1" />
                </div>
                {seqPreview.dryRun?.enabled && (
                  <div className="text-xs text-[var(--ax-muted)]">
                    Dry run: <strong>{seqPreview.dryRun.firstId || '—'}</strong> → <strong>{seqPreview.dryRun.lastId || '—'}</strong> ({seqPreview.dryRun.collisions.length} collisions)
                  </div>
                )}
              </div>

              {dataset && (
                <>
                  <div className="overflow-x-auto rounded-xl border border-[var(--ax-line)]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--ax-surface-2)] text-[var(--ax-muted)]">
                        <tr>
                          <th className="p-2">Target Field</th>
                          <th className="p-2">Confidence</th>
                          <th className="p-2">Source Column</th>
                          <th className="p-2">Transform</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mappings.map((m) => (
                          <tr key={m.targetKey} className="border-t border-[var(--ax-line)]">
                            <td className="p-2 font-medium">{m.label}</td>
                            <td className="p-2">
                              <span className="rounded-full border border-[var(--ax-line)] px-2 py-0.5 text-[11px]">{m.confidence}</span>
                            </td>
                            <td className="p-2">
                              <select value={m.sourceColumn} onChange={(e) => updateMapping(m.targetKey, { sourceColumn: e.target.value })} className="rounded border border-[var(--ax-line)] bg-[var(--ax-surface)] px-2 py-1">
                                <option value="">— Unmapped —</option>
                                {dataset.headers.map((h) => (
                                  <option key={h} value={h}>{h}</option>
                                ))}
                              </select>
                            </td>
                            <td className="p-2">
                              <select value={m.transform.kind} onChange={(e) => updateTransform(m.targetKey, e.target.value as TransformKind)} className="rounded border border-[var(--ax-line)] bg-[var(--ax-surface)] px-2 py-1">
                                <option value="trim">Trim</option>
                                <option value="uppercase">UPPERCASE</option>
                                <option value="titlecase">Title Case</option>
                                <option value="date_iso">ISO Date</option>
                                <option value="currency">Currency</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {validation && validation.issues.length > 0 && (
                    <div className="rounded-xl border border-[var(--ax-warn)] bg-[var(--ax-surface-2)] p-3 text-xs">
                      <strong>{validation.issues.length} validation notice(s):</strong> {validation.issues.slice(0, 3).map((i) => i.message).join(' · ')}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Right Column: 5. Output Sheet Layout & Export directly above Full-Height Internal-Scroll Preview */}
            <div className="flex min-h-0 flex-col gap-3 overflow-hidden lg:h-full">
              <div className="shrink-0 space-y-2 rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface-2)] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">5. Output Sheet Layout &amp; Export</span>
                  <span className="text-[var(--ax-muted)]">{resolvedRecords.length} ready record(s)</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select value={sheetLayout} onChange={(e) => setSheetLayout(e.target.value as PrintSheetLayout)} className="rounded border border-[var(--ax-line)] bg-[var(--ax-surface)] px-2 py-1">
                    <option value="1up">1-up sheet</option>
                    <option value="2up">2-up print sheet</option>
                    <option value="4up">4-up print sheet</option>
                  </select>
                  <div className="flex items-center gap-2">
                    {batchState.status === 'running' && (
                      <>
                        <button type="button" onClick={() => { controlRef.current.paused = !controlRef.current.paused; }} className="rounded border border-[var(--ax-line)] px-3 py-1">
                          Pause/Resume
                        </button>
                        <button type="button" onClick={() => { controlRef.current.cancelled = true; }} className="rounded border border-[var(--ax-bad)] px-3 py-1 text-[var(--ax-bad)]">
                          Cancel
                        </button>
                      </>
                    )}
                    <button type="button" onClick={runChunkedExportZip} disabled={!resolvedRecords.length || !!validation?.drift.hasHardErrors} className="rounded-lg bg-[var(--ax-accent)] px-4 py-1.5 font-semibold text-[var(--color-secondary,#F5F4ED)] disabled:opacity-40">
                      Export ZIP + Manifest ({resolvedRecords.length})
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface-2)] p-3">
                <div className="flex shrink-0 items-center justify-between text-xs">
                  <span className="font-semibold">Live Preview</span>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))} className="rounded border border-[var(--ax-line)] px-2 py-0.5">‹</button>
                    <span>{resolvedRecords.length ? `${previewIdx + 1} / ${resolvedRecords.length}` : '0 / 0'}</span>
                    <button type="button" onClick={() => setPreviewIdx((i) => Math.min(resolvedRecords.length - 1, i + 1))} className="rounded border border-[var(--ax-line)] px-2 py-0.5">›</button>
                  </div>
                </div>
                {resolvedRecords.length > 0 && (
                  <div className="flex shrink-0 flex-nowrap gap-2 overflow-x-auto pb-1">
                    {resolvedRecords.slice(0, 40).map((rec, idx) => (
                      <button key={idx} type="button" onClick={() => setPreviewIdx(idx)} className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs ${idx === previewIdx ? 'border-[var(--ax-accent)] bg-[var(--ax-surface)] font-semibold' : 'border-[var(--ax-line)] bg-[var(--ax-surface)]'}`}>
                        {rec.name || `Record ${idx + 1}`}
                      </button>
                    ))}
                  </div>
                )}
                <div
                  className="min-h-0 flex-1 overflow-auto rounded-xl border border-[var(--ax-line)] bg-white p-5 text-slate-900"
                  dangerouslySetInnerHTML={{
                    __html: renderPrintDocumentHtml(templateHtml, [resolvedRecords[previewIdx] || { name: 'Preview sample', code: 'CERT-2026-0001' }], sheetLayout),
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
      {mappingModalOpen && dataset && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <dialog open className="m-0 flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--ax-line)] bg-[var(--ax-surface)] text-[var(--ax-ink)]">
            <div className="flex items-center justify-between border-b border-[var(--ax-line)] bg-[var(--ax-surface-2)] px-4 py-3">
              <div>
                <h3 className="text-sm font-bold">Map Spreadsheet Columns</h3>
                <p className="text-xs text-[var(--ax-muted)]">{dataset.name} · {dataset.rows.length} rows × {dataset.headers.length} columns</p>
              </div>
              <button type="button" onClick={() => setMappingModalOpen(false)} className="rounded border border-[var(--ax-line)] px-2 py-1 text-xs">×</button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--ax-surface-2)] text-[var(--ax-muted)]">
                  <tr><th className="p-2">Target</th><th className="p-2">Confidence</th><th className="p-2">Column</th><th className="p-2">Transform</th></tr>
                </thead>
                <tbody>
                  {mappings.map((m) => (
                    <tr key={m.targetKey} className="border-t border-[var(--ax-line)]">
                      <td className="p-2 font-medium">{m.label}</td>
                      <td className="p-2">{m.confidence}</td>
                      <td className="p-2">
                        <select value={m.sourceColumn} onChange={(e) => updateMapping(m.targetKey, { sourceColumn: e.target.value })} className="rounded border border-[var(--ax-line)] bg-[var(--ax-surface)] px-2 py-1">
                          <option value="">— Unmapped —</option>
                          {dataset.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                        </select>
                      </td>
                      <td className="p-2">
                        <select value={m.transform.kind} onChange={(e) => updateTransform(m.targetKey, e.target.value as TransformKind)} className="rounded border border-[var(--ax-line)] bg-[var(--ax-surface)] px-2 py-1">
                          <option value="trim">Trim</option>
                          <option value="uppercase">UPPERCASE</option>
                          <option value="titlecase">Title Case</option>
                          <option value="date_iso">ISO Date</option>
                          <option value="currency">Currency</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end border-t border-[var(--ax-line)] bg-[var(--ax-surface-2)] px-4 py-3">
              <button type="button" onClick={() => setMappingModalOpen(false)} className="rounded-lg bg-[var(--ax-accent)] px-4 py-1.5 text-xs font-semibold text-[var(--color-secondary,#F5F4ED)]">Apply Mapping &amp; Preview</button>
            </div>
          </dialog>
        </div>
      )}
    </section>
  );
};

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
