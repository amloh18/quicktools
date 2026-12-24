/* Deterministic benchmark of 50+ representative generation prompts.
   Runs without an LLM: prompt -> outline plan -> IR -> layout -> export checks.
   Model runs can reuse the same prompt set and metrics from the local runtime. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  runDeterministicPipeline, materializeDocumentPlan, materializeDeckPlan, detectRequestKind,
  buildDocumentPlanFromPrompt, buildDeckPlanFromPrompt,
  type DocgenPipelineResult, type DocumentPlan, type DeckPlan,
} from '../ai/orchestrator';
import { CommandBus, OP, type EngineState } from '../core/commands';
import type { DocumentIR, DeckIR } from '../core/ir';
import { paginateDocument } from '../engines/document/paginator';
import { solveDeck } from '../engines/slides/solver';
import { compileDocumentDocx } from '../exporters/docx';
import { compileDeckPptx } from '../exporters/pptx';
import { exportDocumentPdf, exportDeckPdf } from '../exporters/pdf';
import { renderDocumentPrintDocument } from '../engines/document/render';
import { renderDeckPrintDocument } from '../engines/slides/render';

export interface BenchmarkPrompt {
  id: string;
  category: string;
  prompt: string;
  expectKind?: 'document' | 'deck';
  lockProbe?: boolean;
}

function makeLongSource(targetWords: number): string {
  const subjects = ['The delivery team', 'The finance group', 'The product group', 'The operations team', 'Regional managers', 'The support team', 'The research group', 'The planning group'];
  const verbs = ['reviewed the plan', 'checked the data', 'agreed the scope', 'tested the process', 'measured the result', 'recorded the risk', 'confirmed the owner', 'shared the update'];
  const tails = ['before the next review', 'for the coming quarter', 'with clear evidence', 'across every region', 'using one shared list', 'and noted the next step'];
  const sentences: string[] = [];
  let words = 0;
  let i = 0;
  while (words < targetWords) {
    const s = `${subjects[i % subjects.length]} ${verbs[(i * 3) % verbs.length]} ${tails[(i * 5) % tails.length]}.`;
    sentences.push(s);
    words += s.split(/\s+/).length;
    i += 1;
  }
  const paras: string[] = [];
  for (let p = 0; p < sentences.length; p += 6) paras.push(`## Part ${Math.floor(p / 6) + 1}\n\n${sentences.slice(p, p + 6).join(' ')}`);
  return paras.join('\n\n');
}

const LONG_DECK_SOURCE = makeLongSource(3000);
const PASTED_DOC = [
  'Quarterly operations review',
  '',
  '# Overview',
  '',
  'The operations team reviewed delivery across all regions for the quarter. Every region met its main service target, and the number of late handoffs fell for the second quarter in a row.',
  '',
  '## Key Points',
  '',
  '- Handoff time fell by eighteen percent after the shared checklist went live.',
  '- Three regions still depend on manual approvals for urgent requests.',
  '- Customer follow-up now happens within one working day in most cases.',
  '- The new dashboard is used by every team lead each week.',
  '',
  '## Risks',
  '',
  'Two suppliers have single points of contact. If either person is absent, approvals slow down. A backup contact is needed for both suppliers.',
  '',
  '## Next Steps',
  '',
  'The team will assign backup contacts, test the urgent request path, and review progress at the next monthly meeting.',
].join('\n');

const PASTED_DECK = [
  'Create a presentation about our customer support review using this text:',
  '',
  '# Support performance',
  '',
  'Response time improved in every month of the quarter. The average first reply now arrives in under two hours. Satisfaction scores rose from 4.1 to 4.4 out of five.',
  '',
  '## What changed',
  '',
  'A single queue replaced four inboxes. Templates answer the ten most common questions. Team leads review open tickets twice a day and remove blockers early.',
  '',
  '## What remains',
  '',
  'Weekend coverage is still thin. Two product areas have no written help articles. The team will test a weekend rota and publish six new articles next month.',
].join('\n');

const SIMPLE = [
  ['simple-doc-1', 'Write a one-page document about hybrid work guidelines'],
  ['simple-doc-2', 'Create a short memo about the new leave policy'],
  ['simple-doc-3', 'Write a brief guide about onboarding new team members'],
  ['simple-doc-4', 'Draft a project brief about the website refresh'],
  ['simple-doc-5', 'Create a one-line document about the office closure date'],
  ['simple-doc-6', 'Generate a report about monthly energy use'],
  ['simple-doc-7', 'Write a proposal about a shared supplier list'],
  ['simple-doc-8', 'Create a document about data retention rules'],
  ['simple-deck-1', 'Create a presentation about our team offsite'],
  ['simple-deck-2', 'Make a 5 slide deck about time management'],
  ['simple-deck-3', 'Build a pitch deck about a local delivery service'],
  ['simple-deck-4', 'Create a one slide presentation about the launch date'],
] as const;

const LONG_COMPOUND = [
  'Create a document about interdepartmental communication and crossfunctional decisionmaking with clear accountability.',
  'Write a report about multidisciplinary collaboration and internationalizationreadiness across regional teams.',
  'Create a presentation about enterprisegrade infrastructure and longterm sustainability commitments.',
];

export const BENCHMARK_PROMPTS: BenchmarkPrompt[] = [
  ...SIMPLE.slice(0, 8).map(([id, prompt]) => ({ id, category: 'simple-one-line', prompt, expectKind: 'document' as const })),
  ...SIMPLE.slice(8).map(([id, prompt]) => ({ id, category: 'simple-one-line-slides', prompt, expectKind: 'deck' as const })),
  { id: 'pasted-doc-1', category: 'long-pasted-text', prompt: `Create a document from this review:\n\n${PASTED_DOC}`, expectKind: 'document' },
  { id: 'pasted-doc-2', category: 'long-pasted-text', prompt: `Turn the following notes into a formal report:\n\n${PASTED_DOC}`, expectKind: 'document' },
  { id: 'pasted-doc-3', category: 'long-pasted-text', prompt: `Write a structured document with sections from this text:\n\n${PASTED_DOC}`, expectKind: 'document' },
  { id: 'pasted-doc-4', category: 'long-pasted-text', prompt: `Summarize this into a report with a table of contents:\n\n${PASTED_DOC}\n\nAdd an image about teamwork.`, expectKind: 'document' },
  { id: 'pasted-deck-1', category: 'long-pasted-text-slides', prompt: PASTED_DECK, expectKind: 'deck' },
  { id: 'pasted-deck-2', category: 'long-pasted-text-slides', prompt: `Make a slide deck with sections from these notes:\n\n${PASTED_DOC}`, expectKind: 'deck' },
  { id: 'pasted-deck-3', category: 'long-pasted-text-slides', prompt: `Create a presentation with chart and metrics from this report:\n\n${PASTED_DOC}\n\nInclude a chart and key metrics.`, expectKind: 'deck' },
  { id: 'multi-doc-1', category: 'multi-section', prompt: 'Create a multi-section document about our annual quality plan with sections for context, goals, process, risks, and next steps', expectKind: 'document' },
  { id: 'multi-doc-2', category: 'multi-section', prompt: 'Write a handbook document about remote work with sections for equipment, hours, security, and expenses', expectKind: 'document' },
  { id: 'multi-doc-3', category: 'multi-section', prompt: 'Generate a policy document about travel approvals with sections for booking, limits, receipts, and exceptions', expectKind: 'document' },
  { id: 'multi-doc-4', category: 'multi-section', prompt: 'Create a manual document about warehouse safety with sections for entry, lifting, machines, and emergencies', expectKind: 'document' },
  { id: 'multi-doc-5', category: 'multi-section', prompt: 'Write a proposal document about a new customer portal with sections for problem, solution, plan, cost, and benefits', expectKind: 'document' },
  { id: 'long-deck-1', category: '3000-word-summary-to-slides', prompt: `Turn this 3000-word summary into a presentation:\n\n${LONG_DECK_SOURCE}`, expectKind: 'deck' },
  { id: 'long-deck-2', category: '3000-word-summary-to-slides', prompt: `Summarize this long report as a slide deck:\n\n${LONG_DECK_SOURCE}`, expectKind: 'deck' },
  { id: 'finance-doc-1', category: 'financial-report-wide-table', prompt: 'Create a financial report about quarterly revenue and costs with a wide financial table', expectKind: 'document' },
  { id: 'finance-doc-2', category: 'financial-report-wide-table', prompt: 'Write a budget report about department expenses with a financial table and chart', expectKind: 'document' },
  { id: 'finance-doc-3', category: 'financial-report-wide-table', prompt: 'Generate a quarterly sales report document with revenue table and trend chart', expectKind: 'document' },
  { id: 'chart-deck-1', category: 'chart-heavy-slides', prompt: 'Create a chart-heavy presentation about quarterly sales trends with charts and key metrics', expectKind: 'deck' },
  { id: 'chart-deck-2', category: 'chart-heavy-slides', prompt: 'Make a presentation about energy data using a line chart and kpi metrics', expectKind: 'deck' },
  { id: 'chart-deck-3', category: 'chart-heavy-slides', prompt: 'Build a financial presentation about revenue growth with charts and a kpi row', expectKind: 'deck' },
  { id: 'chart-deck-4', category: 'chart-heavy-slides', prompt: 'Create a report presentation about product metrics with bar chart and key metrics', expectKind: 'deck' },
  { id: 'gujarati-doc-1', category: 'gujarati', prompt: 'એક ટૂંકો દસ્તાવેજ બનાવો: અમારી ટીમ નવી ઓફિસમાં ગયા મહિને ખસી ગઈ. બધા સભ્યો પ્રશિક્ષણ પૂર્ણ કરશે અને પ્રથમ સપ્તાહે સમીક્ષા યોજાશે.', expectKind: 'document' },
  { id: 'gujarati-deck-1', category: 'gujarati', prompt: 'અમારા નવા ઉત્પાદન વિશે પ્રેઝન્ટેશન બનાવો: ગ્રાહકોને ઝડપી સેવા મળશે. ટીમ આગામી મહિને પ્રથમ પરીક્ષણ ચલાવશે. પરિણામો અમે સમીક્ષા બેઠકમાં શેર કરીશું.', expectKind: 'deck' },
  { id: 'gujarati-doc-2', category: 'gujarati', prompt: 'દસ્તાવેજ બનાવો: સુરક્ષા નિયમો દરેક કર્મચારીને લાગુ પડે છે. નવા સભ્યોએ પ્રથમ દિવસે તાલીમ લેવી જોઈએ.', expectKind: 'document' },
  { id: 'devanagari-doc-1', category: 'devanagari', prompt: 'एक संक्षिप्त दस्तावेज़ बनाएं: हमारी टीम ने इस तिमाही में नए ग्राहक जोड़े. सभी सदस्यों को प्रशिक्षण दिया गया और अगले माह समीक्षा होगी.', expectKind: 'document' },
  { id: 'devanagari-deck-1', category: 'devanagari', prompt: 'हमारे नए कार्यक्रम पर प्रस्तुति बनाएं: टीम योजना तैयार करेगी. परीक्षण अगले सप्ताह शुरू होगा. परिणाम बैठक में साझा किए जाएंगे.', expectKind: 'deck' },
  { id: 'devanagari-doc-2', category: 'devanagari', prompt: 'रिपोर्ट बनाएं: सुरक्षा नियम सभी कर्मचारियों पर लागू होते हैं. नए सदस्यों को पहले दिन प्रशिक्षण मिलेगा.', expectKind: 'document' },
  { id: 'cjk-doc-1', category: 'cjk', prompt: '请创建一份关于团队协作的简短文档。本月我们完成了新流程测试，下个月将进行培训并收集反馈。', expectKind: 'document' },
  { id: 'cjk-deck-1', category: 'cjk', prompt: '请制作一个关于新产品发布的演示文稿。团队将在下周完成测试，并在月底分享结果。', expectKind: 'deck' },
  { id: 'cjk-doc-2', category: 'cjk', prompt: '生成一份安全指南文档：所有员工必须参加培训，新成员在第一周完成检查。', expectKind: 'document' },
  ...LONG_COMPOUND.map((prompt, i) => ({ id: `compound-${i + 1}`, category: 'long-compound-words', prompt, expectKind: (i === 2 ? 'deck' : 'document') as 'document' | 'deck' })),
  { id: 'image-doc-1', category: 'missing-images', prompt: 'Create a document about our new office with an image of the reception desk', expectKind: 'document' },
  { id: 'image-doc-2', category: 'missing-images', prompt: 'Write a report about the product launch with a photo of the team', expectKind: 'document' },
  { id: 'image-deck-1', category: 'missing-images', prompt: 'Create a presentation about our office with an image of the meeting room', expectKind: 'deck' },
  { id: 'uneven-doc-1', category: 'uneven-sections', prompt: `Create a document with uneven sections from this text:\n\n# Short\n\nA brief opening.\n\n# Very long section\n\n${PASTED_DOC}\n\n# Tiny\n\nOne closing line.`, expectKind: 'document' },
  { id: 'uneven-deck-1', category: 'uneven-sections', prompt: `Create a presentation with uneven sections from this text:\n\n# Short\n\nA brief opening.\n\n# Very long section\n\n${PASTED_DECK}\n\n# Tiny\n\nOne closing line.`, expectKind: 'deck' },
  { id: 'edit-locked-doc', category: 'editing-locked-content', prompt: 'Edit this document and preserve the locked overview section: update the next steps', expectKind: 'document', lockProbe: true },
  { id: 'edit-locked-deck', category: 'editing-locked-content', prompt: 'Edit this presentation and preserve the locked title zone: update the agenda bullets', expectKind: 'deck', lockProbe: true },
];

export interface BenchmarkFailure {
  promptId: string;
  phase: 'build' | 'schema' | 'layout' | 'export' | 'locked';
  message: string;
}

export interface BenchmarkMetrics {
  modelId: string;
  promptCount: number;
  commands: number;
  rejectedCommands: number;
  firstTrySchemaSuccessRate: number;
  repairs: number;
  tokens: number;
  elapsedMs: number;
  unresolvedOverflowPrompts: number;
  unresolvedOverflowUnits: number;
  exportFailures: number;
  pdfFallbackPrompts: number;
  parityMismatches: number;
  protectedContentViolations: number;
  failures: BenchmarkFailure[];
  byCategory: Record<string, { count: number; ok: number; overflow: number; schemaRejected: number }>;
}

export interface BenchmarkOptions {
  prompts?: BenchmarkPrompt[];
  modelId?: string;
  includeExports?: boolean;
}

function runLockProbe(result: DocgenPipelineResult): boolean {
  // Returns true when protected content was modified (a violation).
  if (result.kind === 'document' && result.document) {
    const doc = result.document;
    const blockId = doc.sectionOrder.flatMap((sid) => doc.sectionsById[sid]?.blockOrder || []).find((bid) => doc.blocksById[bid]?.type === 'paragraph') || Object.keys(doc.blocksById)[0];
    if (!blockId) return false;
    const bus = new CommandBus({ kind: 'document', ir: doc });
    const docId = doc.documentId;
    let r = bus.dispatch({ commandId: `lock_${docId}`, documentId: docId, expectedRevision: bus.revision(), operation: OP.LOCK_BLOCK, targetId: blockId, payload: { locked: true }, source: 'user' });
    if (r.status === 'REJECTED') return false;
    r = bus.dispatch({ commandId: `patch_${docId}`, documentId: docId, expectedRevision: bus.revision(), operation: OP.PATCH_BLOCK, targetId: blockId, payload: { text: 'Changed by AI' }, source: 'ai' });
    const after = bus.getState() as { kind: 'document'; ir: DocumentIR };
    return r.status !== 'REJECTED' || after.ir.blocksById[blockId]?.text === 'Changed by AI';
  }
  if (result.kind === 'deck' && result.deck) {
    const deck = result.deck;
    const slide = deck.slideOrder.map((sid) => deck.slidesById[sid]).find((s) => s && Object.keys(s.zones).length);
    if (!slide) return false;
    const zoneId = Object.keys(slide.zones).find((z) => slide.zones[z]?.content !== null && slide.zones[z]?.content !== undefined) || Object.keys(slide.zones)[0]!;
    const before = JSON.stringify(slide.zones[zoneId]?.content);
    const bus = new CommandBus({ kind: 'deck', ir: deck });
    const deckId = deck.deckId;
    let r = bus.dispatch({ commandId: `lock_${deckId}`, documentId: deckId, expectedRevision: bus.revision(), operation: OP.LOCK_ZONE, targetId: slide.id, payload: { zoneId, locked: true }, source: 'user' });
    if (r.status === 'REJECTED') return false;
    r = bus.dispatch({ commandId: `patch_${deckId}`, documentId: deckId, expectedRevision: bus.revision(), operation: OP.PATCH_ZONE, targetId: slide.id, payload: { zoneId, content: 'Changed by AI' }, source: 'ai' });
    const after = bus.getState() as { kind: 'deck'; ir: DeckIR };
    return r.status !== 'REJECTED' || JSON.stringify(after.ir.slidesById[slide.id]?.zones[zoneId]?.content) !== before;
  }
  return false;
}

/** Runs the full deterministic benchmark. No network and no LLM are used. */
export function runBenchmark(opts: BenchmarkOptions = {}): BenchmarkMetrics {
  const prompts = opts.prompts || BENCHMARK_PROMPTS;
  const modelId = opts.modelId || 'deterministic-local';
  const includeExports = opts.includeExports !== false;
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const failures: BenchmarkFailure[] = [];
  const byCategory: BenchmarkMetrics['byCategory'] = {};
  let commands = 0;
  let rejectedCommands = 0;
  let repairs = 0;
  let unresolvedOverflowUnits = 0;
  let exportFailures = 0;
  let pdfFallbackPrompts = 0;
  let parityMismatches = 0;
  let protectedContentViolations = 0;

  for (const item of prompts) {
    const cat = byCategory[item.category] || (byCategory[item.category] = { count: 0, ok: 0, overflow: 0, schemaRejected: 0 });
    cat.count += 1;
    const kind = item.expectKind || detectRequestKind(item.prompt);
    const result = runDeterministicPipeline(item.prompt, { kind });
    repairs += result.rescues;
    isolated: {
      // Count schema rejections by rebuilding the same plan on a fresh bus.
      let allReceipts: Array<{ status: string }> = [];
      let docIr: DocumentIR | undefined;
      let deckIr: DeckIR | undefined;
      if (result.kind === 'document') {
        const plan = result.plan as DocumentPlan;
        const materialized = materializeDocumentPlan(plan);
        allReceipts = materialized.receipts;
        docIr = materialized.ir;
      } else {
        const plan = result.plan as DeckPlan;
        const materialized = materializeDeckPlan(plan);
        allReceipts = materialized.receipts;
        deckIr = materialized.ir;
      }
      commands += allReceipts.length;
      const rejected = allReceipts.filter((r) => r.status === 'REJECTED').length;
      rejectedCommands += rejected;
      cat.schemaRejected += rejected;
      if (rejected && result.unresolvedOverflow === 0) {
        failures.push({ promptId: item.id, phase: 'schema', message: `${rejected} command(s) rejected during outline build.` });
      }
      if (result.unresolvedOverflow > 0) {
        unresolvedOverflowUnits += result.unresolvedOverflow;
        cat.overflow += 1;
        failures.push({ promptId: item.id, phase: 'layout', message: `${result.unresolvedOverflow} unresolved overflow unit(s): ${result.diagnostics.filter((d) => d.severity === 'error').slice(0, 2).map((d) => `${d.code}${d.target ? ` ${d.target}` : ''}`).join('; ')}` });
      }
      if (item.lockProbe) {
        if (runLockProbe(result)) {
          protectedContentViolations += 1;
          failures.push({ promptId: item.id, phase: 'locked', message: 'Protected content was modified by an AI command.' });
        }
      }
      if (includeExports) {
        if (result.kind === 'document' && docIr) {
          const layout = paginateDocument(docIr);
          const docx = compileDocumentDocx(docIr);
          const pdf = exportDocumentPdf(docIr, layout);
          if (docx.ok && pdf.ok && !pdf.needsPrintFallback && pdf.pageCount !== layout.pages.length) parityMismatches += 1;
          const fallback = Boolean(pdf.needsPrintFallback);
          if (fallback) pdfFallbackPrompts += 1;
          const html = renderDocumentPrintDocument(docIr, layout);
          const pdfOk = pdf.ok || fallback;
          const htmlOk = html.includes('<!DOCTYPE html') || html.includes('<html');
          const ok = Boolean(docx.ok && docx.bytes && docx.bytes.length > 1000 && pdfOk && (fallback || (pdf.bytes && pdf.bytes.length > 100)) && htmlOk);
          if (!ok) {
            exportFailures += 1;
            failures.push({ promptId: item.id, phase: 'export', message: `DOCX/PDF export failed: ${docx.error || pdf.error || 'empty output'}` });
          }
        } else if (result.kind === 'deck' && deckIr) {
          const saved = result.deck || deckIr;
          const layout = solveDeck(saved);
          const pptx = compileDeckPptx(saved, layout);
          const pdf = exportDeckPdf(saved, layout);
          if (pptx.ok && pdf.ok && !pdf.needsPrintFallback && pdf.pageCount !== layout.slides.length) parityMismatches += 1;
          const fallback = Boolean(pdf.needsPrintFallback);
          if (fallback) pdfFallbackPrompts += 1;
          const html = renderDeckPrintDocument(saved, layout);
          const pdfOk = pdf.ok || fallback;
          const ok = Boolean(pptx.ok && pptx.bytes && pptx.bytes.length > 1000 && pdfOk && (fallback || (pdf.bytes && pdf.bytes.length > 100)) && html.includes('<html'));
          if (!ok) {
            exportFailures += 1;
            failures.push({ promptId: item.id, phase: 'export', message: `PPTX/PDF export failed: ${pptx.error || pdf.error || 'empty output'}` });
          }
        }
      }
      void docIr; void deckIr;
    }
    if (!failures.some((f) => f.promptId === item.id)) cat.ok += 1;
  }

  const elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started);
  const rate = commands > 0 ? (commands - rejectedCommands) / commands : 1;
  return {
    modelId, promptCount: prompts.length, commands, rejectedCommands,
    firstTrySchemaSuccessRate: Number((rate * 100).toFixed(2)),
    repairs, tokens: 0, elapsedMs,
    unresolvedOverflowPrompts: Object.values(byCategory).reduce((a, c) => a + c.overflow, 0),
    unresolvedOverflowUnits, exportFailures, pdfFallbackPrompts, parityMismatches, protectedContentViolations,
    failures, byCategory,
  };
}

/** Convenience helper for a caller with a local LLM: measure one prompt result against the same gates. */
export function scorePromptOutput(prompt: BenchmarkPrompt, kind: 'document' | 'deck', output: { document?: DocumentIR; deck?: DeckIR }, opts: { repairs?: number; tokens?: number; rejected?: number; commands?: number } = {}): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  if (kind === 'document') {
    if (!output.document) issues.push('No document produced.');
    else if (output.document.sectionOrder.length === 0) issues.push('Document has no sections.');
  } else {
    if (!output.deck) issues.push('No deck produced.');
    else if (output.deck.slideOrder.length === 0) issues.push('Deck has no slides.');
  }
  if ((opts.repairs || 0) > 2) issues.push('More than two repair attempts used for one unit.');
  if ((opts.rejected || 0) > Math.max(0, Math.floor((opts.commands || 0) * 0.05))) issues.push('First-try schema rejection rate is above 5%.');
  void prompt;
  return { ok: issues.length === 0, issues };
}

export { buildDocumentPlanFromPrompt, buildDeckPlanFromPrompt, runDeterministicPipeline };
