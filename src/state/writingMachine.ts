export type WritingMachineState =
  | 'idle'
  | 'downloading_model'
  | 'writing'
  | 'streaming'
  | 'paused'
  | 'comparing'
  | 'analyzing'
  | 'history'
  | 'error'
  | 'oom_recovery';

export type WritingToolId =
  | 'paraphraser'
  | 'grammar'
  | 'ai_detector'
  | 'plagiarism'
  | 'humanizer'
  | 'translate'
  | 'summarizer'
  | 'citation';

export type WritingModeId =
  | 'standard'
  | 'fluency'
  | 'humanize'
  | 'formal'
  | 'academic'
  | 'simple'
  | 'creative'
  | 'expand'
  | 'shorten'
  | 'custom';

export type RightDrawerTab = '' | 'history' | 'compare' | 'stats' | 'tone' | 'settings' | 'feedback';

export interface WritingToolMeta {
  id: WritingToolId;
  label: string;
  short: string;
  cta: string;
  tip: string;
  sample: string;
}

export interface WritingModeMeta {
  id: WritingModeId;
  label: string;
  tip: string;
}

export interface TextStats {
  wordCount: number;
  chars: number;
  charsNoSpace: number;
  sentenceCount: number;
  syllables: number;
  uniqueWords: number;
  lexicalDiversity: number;
  avgWordsPerSentence: number;
  fleschEase: number;
  fkGrade: number;
  readMinutes: number;
  speakMinutes: number;
}

export interface AnalysisIssue {
  sentenceIndex: number;
  severity: 'high' | 'warn';
  label: string;
}

export interface AnalysisResult {
  kind: 'ai_detector' | 'grammar' | 'plagiarism';
  score: number;
  label: string;
  stats: TextStats;
  issues: AnalysisIssue[];
  sentences?: Array<{ index: number; text: string; risk: number; tier: 'high' | 'med' | 'low'; hits: string[] }>;
}

export interface HistoryEntry {
  id: string;
  tool: WritingToolId;
  mode: WritingModeId;
  tone: string;
  source: string;
  output: string;
  createdAt: string;
}

export interface WritingContextState {
  machine: WritingMachineState;
  tool: WritingToolId;
  mode: WritingModeId;
  synonyms: 1 | 2 | 3;
  language: string;
  tone: string;
  customInstruction: string;
  preferDevice: 'auto' | 'wasm';
  drawer: RightDrawerTab;
  legendOpen: boolean;
  sourceText: string;
  outputText: string;
  bufferedText: string;
  activeSentence: number;
  importedFileName: string;
  analysis: AnalysisResult | null;
  compareLeftMode: WritingModeId;
  compareRightMode: WritingModeId;
  compareLeftOut: string;
  compareRightOut: string;
  history: HistoryEntry[];
  errorMsg: string;
  errorCode: string;
  downloadProgress: { percent: number; loadedMB: number; totalMB: number; stage: string };
  modelReady: boolean;
  offlineCached: boolean;
  deviceLabel: string;
}

export const WRITING_TOOLS: WritingToolMeta[] = [
  { id: 'paraphraser', label: 'Paraphraser', short: 'Paraphraser', cta: 'Rephrase', tip: 'Rewrite text across 10 modes with adjustable synonym intensity', sample: 'As a teacher, I have been writing blogs and articles for over four years now, and I always needed something to aid or simplify my writing process.' },
  { id: 'grammar', label: 'Grammar Checker', short: 'Grammar Checker', cta: 'Fix Grammar', tip: 'Spot grammar, spelling, passive voice, and punctuation issues locally', sample: 'Their are many reasons why we has recieved late submissions. The report was written by the team and it needs to be check before friday.' },
  { id: 'ai_detector', label: 'AI Detector', short: 'AI Detector', cta: 'Scan AI Risk', tip: 'Analyze sentence burstiness, phrasing clichés, and AI-likelihood spans', sample: "Furthermore, in today's rapidly evolving digital landscape, it is important to note that artificial intelligence serves as a testament to modern innovation." },
  { id: 'plagiarism', label: 'Plagiarism Checker', short: 'Plagiarism Checker', cta: 'Check Originality', tip: 'Check n-grams locally and flag unattributed claims or citations needed', sample: 'According to internal studies, productivity increased by 42% after adopting asynchronous documentation.' },
  { id: 'humanizer', label: 'AI Humanizer', short: 'AI Humanizer', cta: 'Humanize', tip: 'Turn stiff, robotic AI drafts into natural human cadence and varied rhythm', sample: 'In conclusion, utilizing this innovative platform facilitates enhanced operational efficiency.' },
  { id: 'translate', label: 'Translate', short: 'Translate', cta: 'Translate', tip: 'Translate text locally into 11 languages while preserving facts and tone', sample: 'Please confirm your arrival date and bring a printed copy of your appointment confirmation.' },
  { id: 'summarizer', label: 'Summarizer', short: 'Summarizer', cta: 'Summarize', tip: 'Distill long documents into concise bullet points or an executive summary', sample: 'QuikTools runs entirely in the user browser without uploading files. Local AI weights download once to Cache Storage and run offline via WebGPU or WASM.' },
  { id: 'citation', label: 'Citation Generator', short: 'Citation Generator', cta: 'Generate Citation', tip: 'Format APA 7, MLA 9, Chicago, IEEE, Harvard, and BibTeX citations', sample: 'https://www.w3.org/TR/WCAG22/ — W3C Web Content Accessibility Guidelines (WCAG) 2.2, 2023' },
];

export const WRITING_MODES: WritingModeMeta[] = [
  { id: 'standard', label: 'Standard', tip: 'Rewrites text with balanced vocabulary and word order' },
  { id: 'fluency', label: 'Fluency', tip: 'Fixes flow and readability while keeping original meaning' },
  { id: 'humanize', label: 'Humanize', tip: 'Adds natural sentence rhythm and removes robotic phrasing' },
  { id: 'formal', label: 'Formal', tip: 'Elevates tone for business, legal, and official writing' },
  { id: 'academic', label: 'Academic', tip: 'Uses scholarly register and precise terminology' },
  { id: 'simple', label: 'Simple', tip: 'Simplifies complex sentences into plain, clear English' },
  { id: 'creative', label: 'Creative', tip: 'Introduces vivid phrasing and fresh sentence structure' },
  { id: 'expand', label: 'Expand', tip: 'Elaborates with helpful detail and smoother transitions' },
  { id: 'shorten', label: 'Shorten', tip: 'Trims filler to make your writing tight and concise' },
  { id: 'custom', label: 'Custom', tip: 'Provide your own custom rewriting instruction' },
];

export const WRITING_LANGUAGES = [
  { id: 'auto', label: 'Auto-Detect' },
  { id: 'English (US)', label: 'English (US)' },
  { id: 'English (UK)', label: 'English (UK)' },
  { id: 'Spanish', label: 'Spanish' },
  { id: 'French', label: 'French' },
  { id: 'German', label: 'German' },
  { id: 'Hindi', label: 'Hindi' },
  { id: 'Portuguese', label: 'Portuguese' },
  { id: 'Italian', label: 'Italian' },
  { id: 'Chinese (Simplified)', label: 'Chinese' },
  { id: 'Japanese', label: 'Japanese' },
  { id: 'Arabic', label: 'Arabic' },
];

export const WRITING_TONES = ['Neutral', 'Confident', 'Friendly', 'Executive', 'Academic', 'Empathetic'];

export type WritingAction =
  | { type: 'SELECT_TOOL'; tool: WritingToolId }
  | { type: 'SET_MODE'; mode: WritingModeId }
  | { type: 'SET_SYNONYMS'; synonyms: 1 | 2 | 3 }
  | { type: 'SET_LANGUAGE'; language: string }
  | { type: 'SET_TONE'; tone: string }
  | { type: 'SET_CUSTOM_INSTRUCTION'; instruction: string }
  | { type: 'SET_SOURCE'; text: string; fileName?: string }
  | { type: 'ENTER_WORKSPACE' }
  | { type: 'GO_IDLE' }
  | { type: 'START_DOWNLOAD' }
  | { type: 'DOWNLOAD_PROGRESS'; percent: number; loadedMB: number; totalMB: number; stage: string }
  | { type: 'MODEL_READY'; device: string }
  | { type: 'CANCEL_DOWNLOAD' }
  | { type: 'START_STREAM'; analysis?: AnalysisResult | null }
  | { type: 'STREAM_CHUNK'; text: string }
  | { type: 'PAUSE_STREAM' }
  | { type: 'RESUME_STREAM' }
  | { type: 'FINISH_STREAM'; finalText: string; entry?: HistoryEntry }
  | { type: 'START_COMPARE' }
  | { type: 'SET_COMPARE_MODES'; left: WritingModeId; right: WritingModeId }
  | { type: 'COMPARE_UPDATE'; side: 'left' | 'right'; text: string }
  | { type: 'SET_DRAWER'; drawer: RightDrawerTab }
  | { type: 'TOGGLE_LEGEND'; open?: boolean }
  | { type: 'SET_SENTENCE'; index: number }
  | { type: 'RESTORE_HISTORY'; entry: HistoryEntry }
  | { type: 'DELETE_HISTORY'; id: string }
  | { type: 'CLEAR_HISTORY' }
  | { type: 'SET_ERROR'; code: string; message: string }
  | { type: 'UNLOAD_MODEL' }
  | { type: 'SET_PREFER_DEVICE'; device: 'auto' | 'wasm' }
  | { type: 'SET_OFFLINE_CACHED'; cached: boolean };

export function createInitialWritingState(history: HistoryEntry[] = []): WritingContextState {
  return {
    machine: 'idle',
    tool: 'paraphraser',
    mode: 'standard',
    synonyms: 2,
    language: 'auto',
    tone: 'Neutral',
    customInstruction: '',
    preferDevice: 'auto',
    drawer: '',
    legendOpen: false,
    sourceText: '',
    outputText: '',
    bufferedText: '',
    activeSentence: 0,
    importedFileName: '',
    analysis: null,
    compareLeftMode: 'standard',
    compareRightMode: 'humanize',
    compareLeftOut: '',
    compareRightOut: '',
    history,
    errorMsg: '',
    errorCode: '',
    downloadProgress: { percent: 0, loadedMB: 0, totalMB: 0, stage: '' },
    modelReady: false,
    offlineCached: false,
    deviceLabel: '',
  };
}

export function writingReducer(state: WritingContextState, action: WritingAction): WritingContextState {
  switch (action.type) {
    case 'SELECT_TOOL':
      return {
        ...state,
        tool: action.tool,
        machine: state.machine === 'idle' ? 'writing' : state.machine,
        analysis: null,
      };
    case 'SET_MODE':
      return { ...state, mode: action.mode };
    case 'SET_SYNONYMS':
      return { ...state, synonyms: action.synonyms };
    case 'SET_LANGUAGE':
      return { ...state, language: action.language };
    case 'SET_TONE':
      return { ...state, tone: action.tone };
    case 'SET_CUSTOM_INSTRUCTION':
      return { ...state, customInstruction: action.instruction };
    case 'SET_SOURCE':
      return {
        ...state,
        sourceText: action.text,
        importedFileName: action.fileName ?? state.importedFileName,
      };
    case 'ENTER_WORKSPACE':
      return { ...state, machine: 'writing' };
    case 'GO_IDLE':
      return { ...state, machine: 'idle', legendOpen: false };
    case 'START_DOWNLOAD':
      return { ...state, machine: 'downloading_model', errorMsg: '', errorCode: '' };
    case 'DOWNLOAD_PROGRESS':
      return {
        ...state,
        machine: state.machine === 'idle' ? 'idle' : 'downloading_model',
        downloadProgress: {
          percent: action.percent,
          loadedMB: action.loadedMB,
          totalMB: action.totalMB,
          stage: action.stage,
        },
      };
    case 'MODEL_READY':
      return {
        ...state,
        modelReady: true,
        offlineCached: true,
        deviceLabel: action.device,
        machine: state.machine === 'downloading_model' ? 'writing' : state.machine,
      };
    case 'CANCEL_DOWNLOAD':
      return { ...state, machine: state.sourceText.trim() ? 'writing' : 'idle' };
    case 'START_STREAM':
      return {
        ...state,
        machine: state.modelReady ? 'streaming' : 'downloading_model',
        outputText: '',
        bufferedText: '',
        activeSentence: 0,
        analysis: action.analysis ?? null,
        errorMsg: '',
        errorCode: '',
      };
    case 'STREAM_CHUNK':
      if (state.machine === 'paused') return { ...state, bufferedText: action.text };
      return { ...state, machine: 'streaming', outputText: action.text };
    case 'PAUSE_STREAM':
      return state.machine === 'streaming' ? { ...state, machine: 'paused' } : state;
    case 'RESUME_STREAM':
      return state.machine === 'paused'
        ? { ...state, machine: 'streaming', outputText: state.bufferedText || state.outputText }
        : state;
    case 'FINISH_STREAM': {
      const nextHist = action.entry
        ? [action.entry, ...state.history.filter((h) => h.id !== action.entry!.id)].slice(0, 40)
        : state.history;
      const nextMachine: WritingMachineState = ['ai_detector', 'grammar', 'plagiarism'].includes(state.tool)
        ? 'analyzing'
        : 'writing';
      return {
        ...state,
        machine: nextMachine,
        outputText: action.finalText || state.bufferedText || state.outputText,
        bufferedText: '',
        history: nextHist,
      };
    }
    case 'START_COMPARE':
      return { ...state, machine: 'comparing', compareLeftOut: '', compareRightOut: '' };
    case 'SET_COMPARE_MODES':
      return { ...state, compareLeftMode: action.left, compareRightMode: action.right };
    case 'COMPARE_UPDATE':
      return action.side === 'left'
        ? { ...state, compareLeftOut: action.text }
        : { ...state, compareRightOut: action.text };
    case 'SET_DRAWER':
      return { ...state, drawer: state.drawer === action.drawer ? '' : action.drawer };
    case 'TOGGLE_LEGEND':
      return { ...state, legendOpen: action.open ?? !state.legendOpen };
    case 'SET_SENTENCE':
      return { ...state, activeSentence: Math.max(0, action.index) };
    case 'RESTORE_HISTORY':
      return {
        ...state,
        tool: action.entry.tool,
        mode: action.entry.mode,
        tone: action.entry.tone || 'Neutral',
        sourceText: action.entry.source,
        outputText: action.entry.output,
        machine: 'writing',
      };
    case 'DELETE_HISTORY':
      return { ...state, history: state.history.filter((h) => h.id !== action.id) };
    case 'CLEAR_HISTORY':
      return { ...state, history: [] };
    case 'SET_ERROR':
      return {
        ...state,
        machine: action.code === 'oom' ? 'oom_recovery' : 'error',
        errorCode: action.code,
        errorMsg: action.message,
      };
    case 'UNLOAD_MODEL':
      return {
        ...state,
        modelReady: false,
        deviceLabel: '',
        errorMsg: '',
        errorCode: '',
        machine: state.sourceText.trim() ? 'writing' : 'idle',
      };
    case 'SET_PREFER_DEVICE':
      return { ...state, preferDevice: action.device };
    case 'SET_OFFLINE_CACHED':
      return { ...state, offlineCached: action.cached };
    default:
      return state;
  }
}

export function splitSentences(text: string): string[] {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const parts = raw.match(/[^.!?]+(?:[.!?]+["')\]]*|$)/g) || [raw];
  return parts.map((s) => s.trim()).filter(Boolean);
}

export function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const cleaned = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const m = cleaned.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

export function computeTextStats(text: string): TextStats {
  const clean = text.trim();
  const words = clean ? clean.split(/\s+/) : [];
  const wordCount = words.length;
  const chars = clean.length;
  const charsNoSpace = clean.replace(/\s+/g, '').length;
  const sentences = splitSentences(clean);
  const sentenceCount = Math.max(1, sentences.length);
  const syllables = words.reduce((acc, w) => acc + countSyllables(w), 0);
  const uniqueWords = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean)).size;
  return {
    wordCount,
    chars,
    charsNoSpace,
    sentenceCount: sentences.length,
    syllables,
    uniqueWords,
    lexicalDiversity: wordCount ? Math.round((uniqueWords / wordCount) * 100) : 0,
    avgWordsPerSentence: wordCount ? +(wordCount / sentenceCount).toFixed(1) : 0,
    fleschEase: wordCount ? Math.max(0, Math.min(100, Math.round(206.835 - 1.015 * (wordCount / sentenceCount) - 84.6 * (syllables / wordCount)))) : 0,
    fkGrade: wordCount ? Math.max(1, +(0.39 * (wordCount / sentenceCount) + 11.8 * (syllables / wordCount) - 15.59).toFixed(1)) : 0,
    readMinutes: Math.max(1, Math.ceil(wordCount / 225)),
    speakMinutes: Math.max(1, Math.ceil(wordCount / 140)),
  };
}

const AI_CLICHES = [
  'moreover', 'furthermore', 'in conclusion', 'it is important to note', 'delve into',
  'testament to', 'tapestry', 'rapidly evolving', 'digital landscape', 'leverage',
  'transformative', 'seamless', 'seamlessly', 'facilitate', 'utilize', 'utilizing',
  'empower', 'stakeholders', 'paradigm', 'holistic',
];

export function analyzeAiRisk(text: string): AnalysisResult {
  const sentences = splitSentences(text);
  const stats = computeTextStats(text);
  if (!sentences.length) return { kind: 'ai_detector', score: 0, label: 'No text', stats, issues: [], sentences: [] };
  const lengths = sentences.map((s) => s.split(/\s+/).length);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const stdDev = Math.sqrt(lengths.reduce((a, l) => a + (l - mean) ** 2, 0) / lengths.length);
  const burstPenalty = stdDev < 3.5 && lengths.length >= 2 ? 22 : stdDev < 6 ? 12 : 0;

  let total = 0;
  const issues: AnalysisIssue[] = [];
  const sentResults = sentences.map((sent, idx) => {
    const low = sent.toLowerCase();
    const hits = AI_CLICHES.filter((p) => low.includes(p));
    const wc = sent.split(/\s+/).length;
    let risk = 18 + burstPenalty + hits.length * 20;
    if (!/\b[a-z]+'[a-z]+\b/i.test(sent) && wc > 14) risk += 10;
    risk = Math.max(5, Math.min(98, Math.round(risk)));
    total += risk;
    const tier: 'high' | 'med' | 'low' = risk >= 65 ? 'high' : risk >= 42 ? 'med' : 'low';
    if (tier !== 'low') {
      issues.push({
        sentenceIndex: idx,
        severity: tier === 'high' ? 'high' : 'warn',
        label: `S${idx + 1}: ${risk}% AI pattern${hits.length ? ` (${hits.slice(0, 2).join(', ')})` : ''}`,
      });
    }
    return { index: idx, text: sent, risk, tier, hits };
  });
  const score = Math.max(4, Math.min(98, Math.round(total / sentences.length)));
  return {
    kind: 'ai_detector',
    score,
    label: score >= 65 ? 'High AI likelihood' : score >= 40 ? 'Mixed / AI-assisted' : 'Likely human-written',
    stats,
    issues,
    sentences: sentResults,
  };
}

export function analyzeGrammar(text: string): AnalysisResult {
  const sentences = splitSentences(text);
  const issues: AnalysisIssue[] = [];
  sentences.forEach((sent, idx) => {
    if (/\b(\w+)\s+\1\b/i.test(sent)) issues.push({ sentenceIndex: idx, severity: 'high', label: `S${idx + 1}: Repeated word` });
    if (/\b(was|were|is|are|be|been)\s+[a-z]+ed\b/i.test(sent)) issues.push({ sentenceIndex: idx, severity: 'warn', label: `S${idx + 1}: Passive voice` });
    if (/\b(recieved|seperate|definately|teh|thier)\b/i.test(sent)) issues.push({ sentenceIndex: idx, severity: 'high', label: `S${idx + 1}: Spelling check` });
  });
  const score = Math.max(25, Math.min(100, 100 - issues.length * 12));
  return {
    kind: 'grammar',
    score,
    label: issues.length ? `${issues.length} issue${issues.length === 1 ? '' : 's'} detected` : 'Clean grammar & mechanics',
    stats: computeTextStats(text),
    issues,
  };
}

export function analyzePlagiarism(text: string): AnalysisResult {
  const sentences = splitSentences(text);
  const issues: AnalysisIssue[] = [];
  sentences.forEach((sent, idx) => {
    const low = sent.toLowerCase();
    if (/\d+%|\baccording to\b|\bstudies show\b/.test(low) && !/\(\d{4}\)|\[[0-9]+\]/.test(sent)) {
      issues.push({ sentenceIndex: idx, severity: 'warn', label: `S${idx + 1}: Claim needs citation` });
    }
  });
  const similarity = Math.min(90, issues.length * 11);
  const score = Math.max(10, 100 - similarity);
  return {
    kind: 'plagiarism',
    score,
    label: `${score}% Original (${similarity}% citation review)`,
    stats: computeTextStats(text),
    issues,
  };
}

export function buildToolPrompt(
  tool: WritingToolId,
  mode: WritingModeId,
  source: string,
  opts: { synonyms: 1 | 2 | 3; language: string; tone: string; customInstruction: string },
): { system: string; prompt: string; maxTokens: number; temperature: number; doSample: boolean } {
  const modeLabel = WRITING_MODES.find((m) => m.id === mode)?.label || 'Standard';
  const synHint = opts.synonyms === 1 ? 'Minimal vocabulary changes.' : opts.synonyms === 3 ? 'High synonym variation.' : 'Balanced vocabulary variation.';
  const langHint = opts.language !== 'auto' ? `Output language: ${opts.language}.` : '';
  const toneHint = opts.tone !== 'Neutral' ? `Tone: ${opts.tone}.` : '';
  const customHint = mode === 'custom' && opts.customInstruction.trim() ? `Instruction: ${opts.customInstruction.trim()}.` : '';

  switch (tool) {
    case 'paraphraser':
      return {
        system: `You are an expert paraphraser in ${modeLabel} mode. ${synHint} ${toneHint} ${langHint} ${customHint} Preserve facts and names. Return only the rewritten text.`,
        prompt: `Paraphrase in ${modeLabel} style:\n\n${source}`,
        maxTokens: mode === 'expand' ? 420 : mode === 'shorten' ? 180 : 320,
        temperature: opts.synonyms === 3 ? 0.55 : opts.synonyms === 2 ? 0.25 : 0,
        doSample: opts.synonyms > 1,
      };
    case 'grammar':
      return {
        system: `You are a meticulous copy editor. Fix grammar, spelling, and punctuation. ${langHint} Return only the corrected text.`,
        prompt: `Fix grammar and mechanics:\n\n${source}`,
        maxTokens: 320,
        temperature: 0,
        doSample: false,
      };
    case 'ai_detector':
      return {
        system: 'Briefly explain in 3 short bullets why this text reads as AI or human (cadence, clichés, specificity).',
        prompt: `Analyze AI-generation markers:\n\n${source}`,
        maxTokens: 200,
        temperature: 0,
        doSample: false,
      };
    case 'plagiarism':
      return {
        system: 'Identify claims or statistics that need attribution and suggest clean citation phrasing.',
        prompt: `Review originality and citation needs:\n\n${source}`,
        maxTokens: 220,
        temperature: 0,
        doSample: false,
      };
    case 'humanizer':
      return {
        system: `Rewrite AI-like text into natural human prose with varied sentence rhythm and contractions where natural. ${toneHint} ${langHint} Return only the rewritten text.`,
        prompt: `Humanize this text:\n\n${source}`,
        maxTokens: 340,
        temperature: 0.45,
        doSample: true,
      };
    case 'translate': {
      const target = opts.language !== 'auto' ? opts.language : 'Spanish';
      return {
        system: `Translate accurately into ${target}, preserving formatting and facts. Return only the translation.`,
        prompt: `Translate to ${target}:\n\n${source}`,
        maxTokens: 360,
        temperature: 0,
        doSample: false,
      };
    }
    case 'summarizer':
      return {
        system: `Summarize accurately in concise bullet points plus a one-sentence takeaway. ${langHint}`,
        prompt: `Summarize:\n\n${source}`,
        maxTokens: 260,
        temperature: 0,
        doSample: false,
      };
    case 'citation':
      return {
        system: 'Format the source into APA 7, MLA 9, Chicago, IEEE, and BibTeX. Label each style.',
        prompt: `Generate citations:\n\n${source}`,
        maxTokens: 320,
        temperature: 0,
        doSample: false,
      };
  }
}
