/* ============================================================
   QuickDoc — Writing Tools Suite (QuillBot-style UI)
   100% local in-browser AI via LocalAI + ai-worker.js.
   Strict state machine: idle, downloading_model, writing, streaming,
   paused, comparing, analyzing, history, error, oom_recovery.
   ============================================================ */
'use strict';

const WritingUI = (function () {
  const PREFS_KEY = 'quickdoc-writing-prefs-v1';
  const HIST_KEY = 'quickdoc-writing-history-v1';
  const IDB_NAME = 'quickdoc_writing_db';
  const IDB_STORE = 'history';

  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const ic = (name) => (typeof icon === 'function' ? icon(name) : '');
  const say = (msg, kind) => { if (typeof toast === 'function') toast(msg, kind); };

  const LANGUAGES = [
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

  const TOOLS = [
    {
      id: 'paraphraser', label: 'Paraphraser', short: 'Paraphraser', icon: 'swap', cta: 'Rephrase',
      outputHeading: 'Paraphrased text',
      inputPlaceholder: 'Write or paste text to paraphrase…',
      outputPlaceholder: 'Your paraphrased version will stream here next to your input.',
      tip: 'Rewrite text across 10 modes with adjustable synonym intensity',
      sample: 'As a teacher, I have been writing blogs and articles for over four years now, and I always needed something to aid or simplify my writing process. It not only saves me time but also enhances my creativity.',
      tabs: [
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
      ],
      slider: { label: 'Synonyms', stops: ['Minimal', 'Balanced', 'High'] },
      select: { label: 'Language', options: LANGUAGES },
    },
    {
      id: 'grammar', label: 'Grammar Checker', short: 'Grammar Checker', icon: 'check', cta: 'Fix Grammar',
      outputHeading: 'Grammar check & corrections',
      inputPlaceholder: 'Paste text to check spelling, grammar, punctuation, and passive voice…',
      outputPlaceholder: 'Detected issues and corrected text will appear in this column.',
      tip: 'Spot grammar, spelling, passive voice, and punctuation issues locally',
      sample: 'Their are many reasons why we has recieved late submissions. The report was written by the team and it needs to be check before friday.',
      tabs: [
        { id: 'all', label: 'All Mechanics', tip: 'Check spelling, grammar, punctuation, and clarity' },
        { id: 'spelling', label: 'Spelling & Typos', tip: 'Focus on misspellings and repeated words' },
        { id: 'clarity', label: 'Clarity & Conciseness', tip: 'Remove wordiness and tighten phrasing' },
        { id: 'active', label: 'Active Voice', tip: 'Convert passive constructions into active verbs' },
      ],
      slider: null,
      select: { label: 'Dialect', options: [{ id: 'English (US)', label: 'English (US)' }, { id: 'English (UK)', label: 'English (UK)' }] },
    },
    {
      id: 'ai_detector', label: 'AI Detector', short: 'AI Detector', icon: 'search', cta: 'Scan AI Risk',
      outputHeading: 'AI detection report',
      inputPlaceholder: 'Paste text (2+ sentences recommended) to scan for AI-generated patterns…',
      outputPlaceholder: 'AI-likelihood score, per-sentence risk highlights, and analysis appear here.',
      tip: 'Analyze sentence burstiness, phrasing clichés, and AI-likelihood spans',
      sample: "Furthermore, in today's rapidly evolving digital landscape, it is important to note that artificial intelligence serves as a testament to modern innovation. Moreover, organizations must delve into comprehensive strategies to leverage these transformative capabilities.",
      tabs: [
        { id: 'standard_scan', label: 'Standard Scan', tip: 'Balanced burstiness and phrase marker detection' },
        { id: 'forensic', label: 'Deep Forensic', tip: 'Flags subtle structural uniformity and transitions' },
        { id: 'academic_scan', label: 'Academic Integrity', tip: 'Evaluates formal prose against synthetic patterns' },
      ],
      slider: { label: 'Sensitivity', stops: ['Lenient', 'Balanced', 'Strict'] },
      select: null,
    },
    {
      id: 'plagiarism', label: 'Plagiarism Checker', short: 'Plagiarism Checker', icon: 'shield', cta: 'Check Originality',
      outputHeading: 'Originality & citation report',
      inputPlaceholder: 'Paste text to check originality against your saved workspace docs and citation rules…',
      outputPlaceholder: 'Originality percentage, workspace overlap, and citation suggestions appear here.',
      tip: 'Cross-check n-grams against your workspace library and flag unattributed claims',
      sample: 'According to internal studies, productivity increased by 42% after adopting asynchronous documentation. All team members must adhere strictly to the standard operating procedures outlined in section four.',
      tabs: [
        { id: 'full_orig', label: 'Full Originality', tip: 'Cross-check workspace docs, boilerplate, and unattributed claims' },
        { id: 'workspace', label: 'Workspace Docs', tip: 'Compare n-grams strictly against your saved QuikTools files' },
        { id: 'citations', label: 'Citation Audit', tip: 'Highlight statistics, quotes, and claims needing sources' },
      ],
      slider: null,
      select: { label: 'Cite Style', options: [{ id: 'APA 7', label: 'APA 7' }, { id: 'MLA 9', label: 'MLA 9' }, { id: 'IEEE', label: 'IEEE' }] },
    },
    {
      id: 'humanizer', label: 'AI Humanizer', short: 'AI Humanizer', icon: 'person', cta: 'Humanize',
      outputHeading: 'Humanized rewrite',
      inputPlaceholder: 'Paste stiff or AI-generated text to make it sound natural and human…',
      outputPlaceholder: 'Your humanized text and AI-risk reduction score will appear here.',
      tip: 'Turn stiff, robotic AI drafts into natural human cadence and varied rhythm',
      sample: 'In conclusion, utilizing this innovative platform facilitates enhanced operational efficiency. Additionally, it empowers stakeholders to optimize deliverables seamlessly across today\'s rapidly evolving digital landscape.',
      tabs: [
        { id: 'natural', label: 'Natural', tip: 'Balanced everyday rhythm and natural phrasing' },
        { id: 'conversational', label: 'Conversational', tip: 'Warm, approachable cadence with natural contractions' },
        { id: 'editorial', label: 'Editorial', tip: 'Polished human journalism style without clichés' },
        { id: 'academic_human', label: 'Academic Natural', tip: 'Scholarly clarity without robotic AI markers' },
        { id: 'concise_human', label: 'Concise', tip: 'Direct, punchy human sentences with zero fluff' },
      ],
      slider: { label: 'Strength', stops: ['Light', 'Natural', 'Deep'] },
      select: { label: 'Language', options: LANGUAGES },
    },
    {
      id: 'translate', label: 'Translate', short: 'Translate', icon: 'globe', cta: 'Translate',
      outputHeading: 'Translation',
      inputPlaceholder: 'Enter or paste text in any language to translate locally…',
      outputPlaceholder: 'Your translated text will stream in this column.',
      tip: 'Translate text locally into 11 languages while preserving facts and tone',
      sample: 'Please confirm your arrival date and bring a printed copy of your appointment confirmation to the reception desk.',
      tabs: [
        { id: 'natural_tr', label: 'Natural', tip: 'Fluent idiomatic translation' },
        { id: 'formal_tr', label: 'Formal', tip: 'Polite business and official register' },
        { id: 'casual_tr', label: 'Casual', tip: 'Relaxed everyday phrasing' },
      ],
      slider: null,
      select: { label: 'Target', options: LANGUAGES.filter((l) => l.id !== 'auto') },
    },
    {
      id: 'summarizer', label: 'Summarizer', short: 'Summarizer', icon: 'list', cta: 'Summarize',
      outputHeading: 'Summary',
      inputPlaceholder: 'Paste an article, memo, or long notes to distill the key points…',
      outputPlaceholder: 'Your concise summary will appear in this column.',
      tip: 'Distill long documents into concise bullet points or an executive summary',
      sample: 'QuikTools runs entirely in the user browser without uploading sensitive files to external servers. Teams can draft letters, issue region-aware invoices, scan receipts with OCR, and export complete document sets as PDFs or ZIP archives. Local AI weights download once to Cache Storage and run offline via WebGPU or WASM.',
      tabs: [
        { id: 'bullets', label: 'Key Bullets', tip: 'Scannable bullet takeaways' },
        { id: 'paragraph', label: 'Paragraph', tip: 'Cohesive narrative summary' },
        { id: 'brief', label: 'Executive Brief', tip: 'Context, key insight, and recommendation' },
        { id: 'actions', label: 'Action Items', tip: 'Decisions and next steps extracted' },
      ],
      slider: { label: 'Length', stops: ['Short', 'Medium', 'Detailed'] },
      select: { label: 'Language', options: LANGUAGES },
    },
    {
      id: 'citation', label: 'Citation Generator', short: 'Citation Generator', icon: 'comment', cta: 'Generate Citation',
      outputHeading: 'Formatted citations',
      inputPlaceholder: 'Paste a URL, DOI, ISBN, or author, year, title, and publisher details…',
      outputPlaceholder: 'Formatted citations (APA, MLA, Chicago, IEEE, Harvard, BibTeX) appear here.',
      tip: 'Format APA 7, MLA 9, Chicago, IEEE, Harvard, and BibTeX citations',
      sample: 'https://www.w3.org/TR/WCAG22/ — W3C Web Content Accessibility Guidelines (WCAG) 2.2, Kirkpatrick, Connor, Campbell, Cooper, 2023',
      tabs: [
        { id: 'all_styles', label: 'All Styles', tip: 'Generate APA 7, MLA 9, Chicago, IEEE, Harvard & BibTeX' },
        { id: 'apa', label: 'APA 7', tip: 'American Psychological Association 7th edition' },
        { id: 'mla', label: 'MLA 9', tip: 'Modern Language Association 9th edition' },
        { id: 'chicago', label: 'Chicago', tip: 'Chicago Manual of Style 17th edition' },
        { id: 'ieee', label: 'IEEE', tip: 'Institute of Electrical and Electronics Engineers' },
        { id: 'bibtex', label: 'BibTeX', tip: 'LaTeX bibliography entry' },
      ],
      slider: null,
      select: { label: 'Source', options: [{ id: 'Website', label: 'Website' }, { id: 'Journal Article', label: 'Journal Article' }, { id: 'Book', label: 'Book' }, { id: 'Report', label: 'Report' }] },
    },
  ];

  const TONES = ['Neutral', 'Confident', 'Friendly', 'Executive', 'Academic', 'Empathetic'];

  const STARTERS = [
    { tool: 'paraphraser', title: 'Paraphrase & polish', prompt: 'Rewrite this launch announcement so it sounds clear, confident, and ready for our newsletter.', icon: 'swap' },
    { tool: 'humanizer', title: 'Humanize AI drafts', prompt: 'Furthermore, utilizing this comprehensive solution facilitates optimal results across today\'s rapidly evolving digital landscape.', icon: 'person' },
    { tool: 'summarizer', title: 'Summarize long notes', prompt: 'Summarize these meeting notes into three crisp action items and a two-sentence executive brief.', icon: 'list' },
  ];

  const TABS_COMPARE = TOOLS[0].tabs.filter((t) => t.id !== 'custom');

  function toolById(id) {
    return TOOLS.find((t) => t.id === id) || TOOLS[0];
  }

  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (p && typeof p === 'object') return p;
    } catch (err) { /* ignore */ }
    return {};
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({
        tool: S.tool,
        mode: S.mode,
        synonyms: S.synonyms,
        selectVal: S.selectVal,
        tone: S.tone,
        customInstruction: S.customInstruction,
        preferDevice: S.preferDevice,
        autoStream: S.autoStream,
        compareLeftMode: S.compareLeftMode,
        compareRightMode: S.compareRightMode,
      }));
    } catch (err) { /* ignore */ }
  }

  function loadHistorySync() {
    try {
      const list = JSON.parse(localStorage.getItem(HIST_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (err) { return []; }
  }

  function saveHistoryItem(item) {
    S.history = [item, ...S.history.filter((x) => x.id !== item.id)].slice(0, 40);
    try { localStorage.setItem(HIST_KEY, JSON.stringify(S.history)); } catch (err) { /* ignore */ }
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(item);
      };
    } catch (err) { /* optional */ }
  }

  function hydrateHistoryFromIdb() {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(IDB_STORE, 'readonly');
        const getAll = tx.objectStore(IDB_STORE).getAll();
        getAll.onsuccess = () => {
          const rows = Array.isArray(getAll.result) ? getAll.result : [];
          if (rows.length > S.history.length) {
            S.history = rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 40);
            if (S.drawer === 'history') renderDrawer();
          }
        };
      };
    } catch (err) { /* ignore */ }
  }

  const saved = loadPrefs();
  const initialTool = toolById(saved.tool || 'paraphraser');
  const initialTab = (initialTool.tabs.find((t) => t.id === saved.mode) || initialTool.tabs[0]).id;
  function defaultSelectFor(tool) {
    if (!tool.select) return 'auto';
    if (tool.id === 'translate') return 'Spanish';
    return tool.select.options[0].id;
  }

  const initialSelect = initialTool.select
    ? ((initialTool.select.options.find((o) => o.id === saved.selectVal) || { id: defaultSelectFor(initialTool) }).id)
    : 'auto';

  const S = {
    machine: 'idle',
    tool: initialTool.id,
    mode: initialTab,
    synonyms: Number(saved.synonyms) || 2,
    selectVal: initialSelect,
    tone: saved.tone || 'Neutral',
    customInstruction: saved.customInstruction || '',
    preferDevice: saved.preferDevice || 'auto',
    autoStream: saved.autoStream !== false,
    drawer: '',
    legendOpen: false,
    moreToolsOpen: false,
    sourceText: '',
    outputText: '',
    bufferedText: '',
    activeSentence: 0,
    importedFileName: '',
    analysis: null,
    humanizeScores: null,
    compareLeftMode: saved.compareLeftMode || 'standard',
    compareRightMode: saved.compareRightMode || 'humanize',
    compareLeftOut: '',
    compareRightOut: '',
    compareBusy: '',
    history: loadHistorySync(),
    historyQuery: '',
    errorMsg: '',
    errorCode: '',
    ai: { status: 'idle', progress: 0, loadedMB: 0, totalMB: 0, stage: '', ready: false, offlineReady: false, device: '' },
  };

  let unsubAi = null;
  let tooltipEl = null;

  /* ---------------- Text & Linguistic Utilities ---------------- */
  function splitSentences(text) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    const parts = raw.match(/[^.!?]+(?:[.!?]+["')\]]*|$)/g) || [raw];
    return parts.map((s) => s.trim()).filter(Boolean);
  }

  function countWords(text) {
    const trimmed = String(text || '').trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }

  function countSyllables(word) {
    const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return 0;
    if (w.length <= 3) return 1;
    const cleaned = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
    const m = cleaned.match(/[aeiouy]{1,2}/g);
    return Math.max(1, m ? m.length : 1);
  }

  function computeStats(text) {
    const clean = String(text || '').trim();
    const words = clean ? clean.split(/\s+/) : [];
    const wordCount = words.length;
    const chars = clean.length;
    const charsNoSpace = clean.replace(/\s+/g, '').length;
    const sentences = splitSentences(clean);
    const sentenceCount = Math.max(1, sentences.length);
    const syllables = words.reduce((acc, w) => acc + countSyllables(w), 0);
    const uniqueWords = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean)).size;
    const fleschEase = wordCount
      ? Math.max(0, Math.min(100, Math.round(206.835 - 1.015 * (wordCount / sentenceCount) - 84.6 * (syllables / wordCount))))
      : 0;
    const fkGrade = wordCount
      ? Math.max(1, +(0.39 * (wordCount / sentenceCount) + 11.8 * (syllables / wordCount) - 15.59).toFixed(1))
      : 0;
    return {
      wordCount,
      chars,
      charsNoSpace,
      sentenceCount: sentences.length,
      syllables,
      uniqueWords,
      lexicalDiversity: wordCount ? Math.round((uniqueWords / wordCount) * 100) : 0,
      avgWordsPerSentence: wordCount ? +(wordCount / sentenceCount).toFixed(1) : 0,
      fleschEase,
      fkGrade,
      readMinutes: Math.max(1, Math.ceil(wordCount / 225)),
      speakMinutes: Math.max(1, Math.ceil(wordCount / 140)),
    };
  }

  /* ---------------- Client-side Analyzers & Deterministic Engines ---------------- */
  const AI_CLICHES = [
    'moreover', 'furthermore', 'additionally', 'in conclusion', 'it is important to note',
    'delve into', 'testament to', 'tapestry', 'rapidly evolving', 'digital landscape',
    'leverage', 'transformative', 'seamless', 'seamlessly', 'facilitate', 'facilitates',
    'utilize', 'utilizing', 'empower', 'empowers', 'stakeholders', 'paradigm',
    'holistic', 'in today\'s', 'not only', 'comprehensive strategies', 'optimize deliverables',
  ];

  function analyzeAiRisk(text, sensitivity) {
    const sens = Number(sensitivity) || 2;
    const sentences = splitSentences(text);
    const stats = computeStats(text);
    if (!sentences.length) return { kind: 'ai_detector', score: 0, label: 'No text', stats, sentences: [], issues: [] };

    const lengths = sentences.map((s) => countWords(s));
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    const variance = lengths.reduce((a, l) => a + Math.pow(l - mean, 2), 0) / lengths.length;
    const stdDev = Math.sqrt(variance);
    const burstinessPenalty = stdDev < 3.5 && lengths.length >= 2 ? 22 : stdDev < 6 ? 12 : 0;
    const sensBoost = sens === 3 ? 10 : sens === 1 ? -8 : 0;

    let totalRisk = 0;
    const sentResults = [];
    const issues = [];

    sentences.forEach((sent, idx) => {
      const low = sent.toLowerCase();
      const hits = AI_CLICHES.filter((phrase) => low.includes(phrase));
      const wordLen = countWords(sent);
      const hasContraction = /\b[a-z]+'[a-z]+\b/i.test(sent);
      let risk = 18 + burstinessPenalty + sensBoost + hits.length * 22;
      if (!hasContraction && wordLen > 12) risk += 10;
      if (wordLen >= 14 && wordLen <= 28) risk += 8;
      risk = Math.max(5, Math.min(98, Math.round(risk)));
      totalRisk += risk;
      const tier = risk >= 65 ? 'high' : risk >= 42 ? 'med' : 'low';
      sentResults.push({ index: idx, text: sent, risk, tier, hits });
      if (tier !== 'low') {
        issues.push({
          sentenceIndex: idx,
          severity: tier === 'high' ? 'high' : 'warn',
          label: `S${idx + 1}: ${risk}% AI pattern${hits.length ? ` (${hits.slice(0, 2).join(', ')})` : ' (uniform cadence)'}`,
        });
      }
    });

    const overall = Math.max(4, Math.min(98, Math.round(totalRisk / sentences.length)));
    return {
      kind: 'ai_detector',
      score: overall,
      label: overall >= 65 ? 'High AI likelihood' : overall >= 40 ? 'Mixed / AI-assisted' : 'Likely human-written',
      stats,
      sentences: sentResults,
      issues,
    };
  }

  const GRAMMAR_TYPOS = [
    [/\bteh\b/gi, 'the'],
    [/\brecieved\b/gi, 'received'],
    [/\brecieve\b/gi, 'receive'],
    [/\bseperate\b/gi, 'separate'],
    [/\bdefinately\b/gi, 'definitely'],
    [/\boccured\b/gi, 'occurred'],
    [/\bthier\b/gi, 'their'],
    [/\buntill\b/gi, 'until'],
    [/\btheir\s+(are|is|were|was)\b/gi, 'there $1'],
    [/\b(we|they|you)\s+has\b/gi, '$1 have'],
    [/\bneeds to be check\b/gi, 'needs to be checked'],
    [/\bfriday\b/g, 'Friday'],
    [/\bmonday\b/g, 'Monday'],
    [/\btuesday\b/g, 'Tuesday'],
    [/\bwednesday\b/g, 'Wednesday'],
    [/\bthursday\b/g, 'Thursday'],
    [/\bsaturday\b/g, 'Saturday'],
    [/\bsunday\b/g, 'Sunday'],
  ];

  function deterministicGrammarFix(text) {
    let out = String(text || '');
    GRAMMAR_TYPOS.forEach(([re, rep]) => { out = out.replace(re, rep); });
    out = out.replace(/\b(\w+)\s+\1\b/gi, '$1');
    out = out.replace(/ {2,}/g, ' ');
    out = out.replace(/(^|[.!?]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase());
    return out.trim();
  }

  function analyzeGrammar(text, focusMode) {
    const sentences = splitSentences(text);
    const issues = [];
    sentences.forEach((sent, idx) => {
      if (/\b(\w+)\s+\1\b/i.test(sent)) {
        issues.push({ sentenceIndex: idx, severity: 'high', label: `S${idx + 1}: Repeated word` });
      }
      if (/\btheir\s+(are|is|were|was)\b/i.test(sent)) {
        issues.push({ sentenceIndex: idx, severity: 'high', label: `S${idx + 1}: "their" -> "there"` });
      }
      if (/\b(we|they|you)\s+has\b|\bhas\s+recieved\b|\bneeds to be check\b/i.test(sent)) {
        issues.push({ sentenceIndex: idx, severity: 'high', label: `S${idx + 1}: Verb / grammar form` });
      }
      if ((focusMode === 'all' || focusMode === 'active') && /\b(was|were|is|are|be|been)\s+[a-z]+ed\b/i.test(sent)) {
        issues.push({ sentenceIndex: idx, severity: 'warn', label: `S${idx + 1}: Passive voice` });
      }
      if (/ {2,}/.test(sent)) {
        issues.push({ sentenceIndex: idx, severity: 'warn', label: `S${idx + 1}: Extra spacing` });
      }
      if (/^[a-z]/.test(sent) || /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.test(sent)) {
        issues.push({ sentenceIndex: idx, severity: 'warn', label: `S${idx + 1}: Capitalization` });
      }
      if (/\b(teh|recieved|recieve|seperate|definately|occured|thier|untill)\b/i.test(sent)) {
        issues.push({ sentenceIndex: idx, severity: 'high', label: `S${idx + 1}: Spelling fix` });
      }
    });
    const score = Math.max(25, Math.min(100, 100 - issues.length * 10));
    return {
      kind: 'grammar',
      score,
      label: issues.length ? `${issues.length} issue${issues.length === 1 ? '' : 's'} detected` : 'Clean grammar & mechanics',
      stats: computeStats(text),
      issues,
      suggestedFix: deterministicGrammarFix(text),
    };
  }

  function shingleN(text, n) {
    const words = String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
    const set = new Set();
    for (let i = 0; i <= words.length - n; i++) set.add(words.slice(i, i + n).join(' '));
    return set;
  }

  function analyzePlagiarism(text, scopeMode) {
    const sentences = splitSentences(text);
    const docs = typeof window.allDocs === 'function' ? window.allDocs() : [];
    const inputShingles = shingleN(text, 3);
    let maxMatch = 0;
    let matchedTitle = '';
    const matchedSentences = new Set();

    docs.forEach((doc) => {
      const body = String(doc.body || '') + ' ' + String(doc.subject || '');
      if (!body.trim() || !inputShingles.size) return;
      const docShingles = shingleN(body, 3);
      let overlap = 0;
      inputShingles.forEach((sh) => { if (docShingles.has(sh)) overlap++; });
      const pct = Math.round((overlap / Math.max(1, inputShingles.size)) * 100);
      if (pct > maxMatch) { maxMatch = pct; matchedTitle = doc.subject || doc.type || 'Workspace doc'; }
      if (pct > 5) {
        sentences.forEach((sent, idx) => {
          const sSh = shingleN(sent, 3);
          let hit = 0;
          sSh.forEach((sh) => { if (docShingles.has(sh)) hit++; });
          if (hit > 0) matchedSentences.add(idx);
        });
      }
    });

    const issues = [];
    const flaggedSentences = new Set(matchedSentences);
    sentences.forEach((sent, idx) => {
      const low = sent.toLowerCase();
      if (matchedSentences.has(idx)) {
        issues.push({ sentenceIndex: idx, severity: 'high', label: `S${idx + 1}: Matches "${matchedTitle}"` });
      }
      if (scopeMode !== 'workspace' && /\d+%|\baccording to\b|\bstudies show\b|\bresearch indicates\b|\binternal studies\b/.test(low) && !/\(\d{4}\)|\[[0-9]+\]/.test(sent)) {
        flaggedSentences.add(idx);
        issues.push({ sentenceIndex: idx, severity: 'warn', label: `S${idx + 1}: Statistic / claim needs citation` });
      }
      if (scopeMode !== 'citations' && /standard operating procedures|adhere strictly|terms and conditions|all rights reserved|without prior written consent/.test(low)) {
        flaggedSentences.add(idx);
        issues.push({ sentenceIndex: idx, severity: 'warn', label: `S${idx + 1}: Common boilerplate phrase` });
      }
    });

    const similarity = Math.min(95, maxMatch + issues.length * 11);
    const originality = Math.max(5, 100 - similarity);
    return {
      kind: 'plagiarism',
      score: originality,
      similarity,
      matchedTitle,
      flaggedSentences: Array.from(flaggedSentences),
      label: `${originality}% Original (${similarity}% similarity / citation review)`,
      stats: computeStats(text),
      issues,
    };
  }

  /* Deterministic humanizer cleanup (used alongside & as fallback for local LLM) */
  const HUMAN_REPLACEMENTS = [
    [/\bIn conclusion,?\s*/gi, 'To wrap up, '],
    [/\bFurthermore,?\s*/gi, 'Plus, '],
    [/\bMoreover,?\s*/gi, 'On top of that, '],
    [/\bAdditionally,?\s*/gi, 'Also, '],
    [/\bIt is important to note that\s*/gi, 'Keep in mind that '],
    [/\butilizing\b/gi, 'using'],
    [/\butilize\b/gi, 'use'],
    [/\bfacilitates\b/gi, 'helps with'],
    [/\bfacilitate\b/gi, 'help'],
    [/\bempowers\b/gi, 'lets'],
    [/\bempower\b/gi, 'let'],
    [/\boptimize deliverables\b/gi, 'improve work output'],
    [/\boperational efficiency\b/gi, 'day-to-day speed'],
    [/\bstakeholders\b/gi, 'teams'],
    [/\bseamlessly\b/gi, 'smoothly'],
    [/\bdelve into\b/gi, 'dig into'],
    [/\btapestry\b/gi, 'mix'],
    [/\btestament to\b/gi, 'sign of'],
    [/\brapidly evolving digital landscape\b/gi, 'fast-changing tech world'],
    [/\bcomprehensive strategies\b/gi, 'clear plans'],
    [/\bleverage\b/gi, 'use'],
    [/\bdo not\b/gi, "don't"],
    [/\bcannot\b/gi, "can't"],
    [/\bwill not\b/gi, "won't"],
    [/\bit is\b/gi, "it's"],
  ];

  function deterministicHumanize(text) {
    let out = String(text || '');
    HUMAN_REPLACEMENTS.forEach(([re, rep]) => { out = out.replace(re, rep); });
    out = out.replace(/(^|[.!?]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase());
    return out.trim();
  }

  function cleanLlmRewrite(text) {
    return String(text || '')
      .replace(/^\s*```[a-z]*\s*/i, '').replace(/```\s*$/i, '')
      .replace(/^sure[,!.]?\s*/i, '')
      .replace(/^here\s+(?:is|are)\s+[^:\n]{0,70}:\s*/i, '')
      .replace(/^(?:the\s+)?(?:rewritten|rewrite|paraphrased|humanized|corrected|translated|improved|final)\s*(?:text|version|output)?\s*(?:of[^:]{0,40})?:\s*/i, '')
      .replace(/^(?:output|result|answer|translation|summary|prompt|final prompt)\s*:\s*/i, '')
      .replace(/^["'`\u201c\u201d]+|["'`\u201c\u201d]+$/g, '')
      .trim();
  }

  function deterministicCitations(raw, styleTab) {
    const text = String(raw || '').trim();
    const urlMatch = text.match(/https?:\/\/[^\s—–,)]+/i);
    const url = urlMatch ? urlMatch[0] : '';
    const yearMatch = text.match(/\b(19|20)\d{2}\b/);
    const year = yearMatch ? yearMatch[0] : String(new Date().getFullYear());
    const cleaned = text.replace(url, '').replace(/\b(19|20)\d{2}\b/, '').replace(/[—–]+/g, ' ').replace(/\s+/g, ' ').trim();
    const parts = cleaned.split(',').map((s) => s.trim()).filter(Boolean);
    const title = parts[0] || 'Referenced Source';
    const author = parts.slice(1).join(', ') || 'Author';
    const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const rows = {
      apa: `APA 7: ${author} (${year}). ${title}.${url ? ` ${url}` : ''}`,
      mla: `MLA 9: ${author}. "${title}." ${year}.${url ? ` ${url}.` : ''} Accessed ${today}.`,
      chicago: `Chicago: ${author}. "${title}." Accessed ${today}.${url ? ` ${url}.` : ''}`,
      ieee: `IEEE: [1] ${author}, "${title}," ${year}.${url ? ` [Online]. Available: ${url}` : ''}`,
      harvard: `Harvard: ${author} (${year}) ${title}.${url ? ` Available at: ${url} (Accessed: ${today}).` : ''}`,
      bibtex: `BibTeX: @misc{ref${year}, author={${author}}, title={${title}}, year={${year}}${url ? `, url={${url}}` : ''}}`,
    };
    if (styleTab && styleTab !== 'all_styles' && rows[styleTab]) return rows[styleTab];
    return Object.values(rows).join('\n\n');
  }

  /* ---------------- Diff & Highlight Renderer ---------------- */
  function buildDiffHtml(source, output, activeSentIdx) {
    const outSents = splitSentences(output);
    const srcWords = new Set(String(source || '').toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, '')).filter(Boolean));
    if (!outSents.length) return esc(output);

    return outSents.map((sent, idx) => {
      const tokens = sent.split(/(\s+)/);
      const inner = tokens.map((tok) => {
        if (/^\s+$/.test(tok)) return tok;
        const norm = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!norm || srcWords.has(norm)) return esc(tok);
        if (norm.length >= 6) {
          return `<span class="wt-span-synonym" title="New synonym / phrasing">${esc(tok)}</span>`;
        }
        return `<span class="wt-span-changed" title="Changed wording">${esc(tok)}</span>`;
      }).join('');
      const cls = idx === activeSentIdx ? 'wt-sent-active' : '';
      return `<span class="${cls}" data-wt-sent="${idx}">${inner}</span>`;
    }).join(' ');
  }

  function buildAnalyzedSpansHtml(text, analysis, activeSentIdx) {
    const sents = splitSentences(text);
    if (!sents.length) return '';
    return sents.map((sent, idx) => {
      let cls = idx === activeSentIdx ? 'wt-sent-active' : '';
      let badge = '';
      if (analysis && analysis.kind === 'ai_detector' && analysis.sentences && analysis.sentences[idx]) {
        const sObj = analysis.sentences[idx];
        if (sObj.tier === 'high') { cls += ' wt-span-risk-high'; badge = ` [${sObj.risk}% AI]`; }
        else if (sObj.tier === 'med') { cls += ' wt-span-risk-med'; badge = ` [${sObj.risk}% AI]`; }
      } else if (analysis && analysis.kind === 'plagiarism' && analysis.flaggedSentences && analysis.flaggedSentences.includes(idx)) {
        cls += ' wt-span-risk-med';
        badge = ' [Review]';
      } else if (analysis && analysis.issues && analysis.issues.some((i) => i.sentenceIndex === idx)) {
        cls += ' wt-span-grammar';
      }
      return `<span class="${cls.trim()}" data-wt-src-sent="${idx}" title="${esc(badge.trim())}">${esc(sent)}</span>`;
    }).join(' ');
  }

  /* ---------------- Local AI Prompt Harness for All 8 Sub-Tools ---------------- */
  function outputBudget(source, base, max) {
    const words = countWords(source);
    const estimate = Math.round(words * 1.7) + 90;
    return Math.max(base, Math.min(max || 900, estimate));
  }

  function buildToolPrompt(toolId, modeId, source) {
    const tool = toolById(toolId);
    const tabObj = tool.tabs.find((t) => t.id === modeId) || tool.tabs[0];
    const synMap = {
      1: 'Make light changes: keep most of the original wording and only replace weak words.',
      2: 'Make balanced changes: fresh word choice and reworked sentences while keeping the same meaning.',
      3: 'Make strong changes: new vocabulary and new sentence structures throughout.',
    };
    const langHint = (tool.select && tool.select.label === 'Language' && S.selectVal && S.selectVal !== 'auto')
      ? `Write the output in ${S.selectVal}.`
      : '';
    const toneHint = S.tone && S.tone !== 'Neutral' ? `Tone: ${S.tone}.` : '';
    const customHint = modeId === 'custom' && S.customInstruction.trim() ? `Custom instruction: ${S.customInstruction.trim()}.` : '';
    const only = 'Return only the final text. Do not add a title, notes, explanations, or Markdown fences.';
    const keepFacts = 'Keep every fact, number, name, and the original meaning.';

    switch (toolId) {
      case 'paraphraser': {
        const styleMap = {
          standard: 'Rewrite with fresh wording and natural sentence flow. Change both vocabulary and sentence order so the result does not copy the input.',
          fluency: 'Rewrite so the text reads smoothly and clearly. Fix awkward order and choppy rhythm while keeping the meaning.',
          humanize: 'Rewrite so the text sounds natural, like a person speaking. Vary sentence length and use everyday words.',
          formal: 'Rewrite in a polished, formal register for business or official use. Avoid slang and contractions.',
          academic: 'Rewrite in a clear scholarly register with precise wording. Avoid casual phrasing.',
          simple: 'Rewrite in plain, simple English. Use short sentences and common words.',
          creative: 'Rewrite with vivid, original phrasing and fresh imagery while keeping the meaning clear.',
          expand: 'Expand the text with useful detail, examples, and smoother transitions. Make it about 40% longer.',
          shorten: 'Make the text tighter and shorter. Remove filler and repetition. Keep every key point. Make it about half the length.',
          custom: 'Follow the custom instruction closely while keeping the original meaning.',
        };
        return {
          system: `You are an expert editor and paraphraser. Style: ${tabObj.label}. ${styleMap[modeId] || styleMap.standard} ${synMap[S.synonyms] || synMap[2]} ${toneHint} ${langHint} ${customHint} ${keepFacts} ${only}`,
          prompt: `Rewrite the text below (${tabObj.label} style):\n\n${source}`,
          maxTokens: modeId === 'expand' ? outputBudget(source, 320, 1000) : modeId === 'shorten' ? Math.max(120, Math.min(360, countWords(source) + 80)) : outputBudget(source, 240, 900),
          temperature: S.synonyms === 3 ? 0.65 : S.synonyms === 2 ? 0.45 : 0.2,
          doSample: true,
        };
      }
      case 'grammar': {
        const focusMap = {
          all: 'Fix grammar, spelling, punctuation, capitalization, and subject-verb agreement. Also tighten unclear phrasing.',
          spelling: 'Fix spelling mistakes, typos, and repeated words. Leave correct grammar alone.',
          clarity: 'Improve clarity and remove wordiness while keeping the meaning.',
          active: 'Rewrite passive sentences in active voice where it sounds natural. Fix grammar errors too.',
        };
        return {
          system: `You are a careful ${S.selectVal || 'English (US)'} copy editor. ${focusMap[modeId] || focusMap.all} Keep the author's meaning, tone, and line breaks. If the text is already correct, return it unchanged. ${only}`,
          prompt: `Correct the text below:\n\n${source}`,
          maxTokens: outputBudget(source, 240, 900),
          temperature: 0,
          doSample: false,
        };
      }
      case 'ai_detector':
        return {
          system: 'You are a careful writing analyst. Judge how human the text sounds. Write a short plain-English report with these three labeled bullets: "Overall:", "Sounds synthetic:" (quote specific words or phrases), and "Sounds human:". Treat your judgment as an estimate, not proof. Use 4 short lines at most.',
          prompt: `Review how human this text sounds (${tabObj.label}):\n\n${source}`,
          maxTokens: 260,
          temperature: 0.3,
          doSample: true,
        };
      case 'plagiarism':
        return {
          system: `You are an originality and citation advisor using ${S.selectVal || 'APA 7'} style. Review the text and write short bullets: which statements need a source or a rewrite, the kind of source to cite, and one clean rewritten sentence with a citation placeholder like (Author, Year). Do not invent real sources.`,
          prompt: `Audit the citations and originality of this text (${tabObj.label}):\n\n${source}`,
          maxTokens: 300,
          temperature: 0.25,
          doSample: true,
        };
      case 'humanizer': {
        const strength = S.synonyms === 3 ? 'Rewrite every sentence so it reads like a person wrote it.' : S.synonyms === 1 ? 'Make light edits that keep most of the original wording.' : 'Rewrite so the text reads naturally and clearly.';
        return {
          system: `You rewrite stiff text into natural human writing. Style: ${tabObj.label}. ${strength} Vary sentence length, use plain everyday words, and use contractions where they sound natural. Remove stiff linking words like "moreover", "furthermore", "additionally", "utilize", "facilitate", "delve", "tapestry", and "landscape". ${keepFacts} ${toneHint} ${langHint} ${only}`,
          prompt: `Example input: Moreover, utilizing this platform facilitates operational efficiency.\nExample output: This platform makes daily work faster and easier.\n\nRewrite this text so it sounds natural:\n\n${source}`,
          maxTokens: outputBudget(source, 260, 900),
          temperature: 0.55,
          doSample: true,
        };
      }
      case 'translate': {
        const target = S.selectVal || 'Spanish';
        return {
          system: `You are a fluent professional translator. Translate the text into ${target} with a ${tabObj.label} register. Keep formatting, line breaks, numbers, and names intact. Use natural grammar in the target language, not a word-for-word translation. ${only}`,
          prompt: `Translate this text into ${target}:\n\n${source}`,
          maxTokens: outputBudget(source, 260, 950),
          temperature: 0.15,
          doSample: true,
        };
      }
      case 'summarizer': {
        const len = S.synonyms === 1 ? 'short' : S.synonyms === 3 ? 'detailed' : 'medium';
        const styleMap = {
          bullets: len === 'short' ? 'Write 2 or 3 short bullet points.' : len === 'detailed' ? 'Write 5 to 7 bullet points with key details and numbers.' : 'Write 3 to 5 clear bullet points.',
          paragraph: len === 'short' ? 'Write one short paragraph of 2 sentences.' : len === 'detailed' ? 'Write one rich paragraph of 5 to 6 sentences.' : 'Write one clear paragraph of 3 or 4 sentences.',
          brief: 'Write a short executive brief with three labeled lines: "Context:", "Key insight:", and "Recommendation:".',
          actions: 'List the decisions and next steps. Write one action per bullet and name the owner when the text gives one.',
        };
        return {
          system: `You summarize text accurately. Format: ${tabObj.label}. ${styleMap[modeId] || styleMap.bullets} Use only facts from the input. Do not add opinions or new facts. ${langHint} ${only}`,
          prompt: `Summarize this text:\n\n${source}`,
          maxTokens: len === 'short' ? 200 : len === 'detailed' ? 560 : 360,
          temperature: 0.2,
          doSample: true,
        };
      }
      case 'citation': {
        const styleRules = {
          all_styles: 'Give each style on its own labeled line: APA 7, MLA 9, Chicago, IEEE, and Harvard. Optional: add one BibTeX entry at the end.',
          apa: 'Use APA 7th edition: Author, A. A. (Year). Title. Publisher or Journal. URL or DOI.',
          mla: 'Use MLA 9th edition: Author. "Title." Publisher or Journal, Year. URL or DOI.',
          chicago: 'Use Chicago 17th edition notes-bibliography style: Author. Title. Place: Publisher, Year. URL or DOI.',
          ieee: 'Use IEEE style: [1] A. Author, "Title," Journal, Year. [Online]. Available: URL',
          bibtex: 'Write one valid BibTeX entry: @misc{key, author={...}, title={...}, year={...}, url={...}}',
        };
        return {
          system: `You are a scholarly librarian. Use ${S.selectVal || 'Website'} as the source type. ${styleRules[modeId] || styleRules.all_styles} Use only the details given. Never invent authors, dates, or publishers; write (n.d.) or omit a missing part. ${only}`,
          prompt: `Format this source as a citation:\n\n${source}`,
          maxTokens: 480,
          temperature: 0,
          doSample: false,
        };
      }
      default:
        return {
          system: `You are a helpful local writing assistant. ${only}`,
          prompt: source,
          maxTokens: 400,
          temperature: 0,
          doSample: false,
        };
    }
  }

  /* ---------------- File Import (.txt, .md, .docx, .pdf, image) ---------------- */
  async function extractDocxText(file) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Invalid DOCX archive');
    const cdOffset = view.getUint32(eocd + 16, true);
    const cdEntries = view.getUint16(eocd + 10, true);
    const dec = new TextDecoder();
    let ptr = cdOffset;
    for (let i = 0; i < cdEntries && ptr + 46 < bytes.length; i++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const compMethod = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localOffset = view.getUint32(ptr + 42, true);
      const name = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;
      if (name === 'word/document.xml') {
        const lNameLen = view.getUint16(localOffset + 26, true);
        const lExtraLen = view.getUint16(localOffset + 28, true);
        const dataStart = localOffset + 30 + lNameLen + lExtraLen;
        const payload = bytes.subarray(dataStart, dataStart + compSize);
        let xmlText = '';
        if (compMethod === 0) {
          xmlText = dec.decode(payload);
        } else if (compMethod === 8 && typeof DecompressionStream !== 'undefined') {
          const ds = new DecompressionStream('deflate-raw');
          const stream = new Blob([payload]).stream().pipeThrough(ds);
          xmlText = await new Response(stream).text();
        } else {
          throw new Error('Browser does not support deflate-raw for DOCX');
        }
        const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
        const paras = Array.from(doc.getElementsByTagName('w:p'));
        const lines = paras.map((p) => Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent || '').join('')).filter(Boolean);
        return lines.join('\n\n');
      }
    }
    throw new Error('word/document.xml not found in DOCX');
  }

  async function extractPdfText(file) {
    const buf = await file.arrayBuffer();
    const raw = new TextDecoder('latin1').decode(new Uint8Array(buf));
    const chunks = [];
    const matches = raw.match(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g) || [];
    matches.forEach((m) => {
      const inner = m.replace(/^\(/, '').replace(/\)\s*Tj$/, '').replace(/\\([()\\])/g, '$1');
      if (/[A-Za-z0-9]/.test(inner)) chunks.push(inner);
    });
    if (chunks.length) return chunks.join(' ').replace(/\s+/g, ' ').trim();
    throw new Error('Scanned PDF detected — use Scan & OCR for image-based PDFs.');
  }

  async function handleFileImport(file) {
    if (!file) return;
    const name = file.name || 'document';
    const ext = name.split('.').pop().toLowerCase();
    try {
      if (['txt', 'md', 'csv', 'json', 'log'].includes(ext) || file.type.startsWith('text/')) {
        S.sourceText = await file.text();
      } else if (ext === 'docx') {
        S.sourceText = await extractDocxText(file);
      } else if (ext === 'pdf') {
        try {
          S.sourceText = await extractPdfText(file);
        } catch (err) {
          say(err.message + ' Opening Scan & OCR…');
          location.hash = '#/scan';
          return;
        }
      } else if (file.type.startsWith('image/')) {
        say('Image attached — opening Scan & OCR to extract text first.');
        location.hash = '#/scan';
        return;
      } else {
        S.sourceText = await file.text();
      }
      S.importedFileName = name;
      if (S.machine === 'idle') S.machine = 'writing';
      say(`Loaded ${name} (${countWords(S.sourceText)} words).`);
      paint();
    } catch (err) {
      say(`Could not read ${name}: ${err.message}`, 'bad');
    }
  }

  /* ---------------- Plain Text / Markdown Export ---------------- */
  function downloadText(ext) {
    const content = S.outputText || S.sourceText;
    if (!content.trim()) return;
    const mime = ext === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const name = `writing-${S.tool}-${new Date().toISOString().slice(0, 10)}.${ext}`;
    if (typeof window.downloadBlob === 'function') window.downloadBlob(blob, name);
    else {
      const a = document.createElement('a');
      const url = URL.createObjectURL(blob);
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
  }

  /* ---------------- Execution Engine ---------------- */
  function runPrimary() {
    const text = S.sourceText.trim();
    if (!text) { say('Enter or paste some text first.', 'bad'); return; }
    S.errorMsg = ''; S.errorCode = ''; S.humanizeScores = null;

    if (S.tool === 'ai_detector') S.analysis = analyzeAiRisk(text, S.synonyms);
    else if (S.tool === 'grammar') S.analysis = analyzeGrammar(text, S.mode);
    else if (S.tool === 'plagiarism') S.analysis = analyzePlagiarism(text, S.mode);
    else S.analysis = null;

    const beforeAi = S.tool === 'humanizer' ? analyzeAiRisk(text, 2).score : null;

    /* Instant deterministic seed for citation/grammar so right column responds at once */
    if (S.tool === 'citation') S.outputText = deterministicCitations(text, S.mode);
    else if (S.tool === 'grammar' && S.analysis && S.analysis.suggestedFix) S.outputText = S.analysis.suggestedFix;
    else S.outputText = '';

    S.bufferedText = '';
    S.activeSentence = 0;

    if (!window.LocalAI || typeof LocalAI.run !== 'function') {
      if (S.tool === 'humanizer') {
        const fallback = deterministicHumanize(text);
        S.outputText = fallback;
        S.humanizeScores = { before: beforeAi, after: analyzeAiRisk(fallback, 2).score };
        S.machine = 'writing';
      } else if (S.analysis || S.outputText) {
        S.machine = S.analysis ? 'analyzing' : 'writing';
      } else {
        S.machine = 'error';
        S.errorMsg = 'LocalAI engine is not available.';
      }
      paint();
      return;
    }

    const spec = buildToolPrompt(S.tool, S.mode, text.slice(0, 4200));
    S.machine = 'streaming';
    paint();

    LocalAI.run({
      system: spec.system,
      prompt: spec.prompt,
      maxTokens: spec.maxTokens,
      temperature: spec.temperature,
      doSample: spec.doSample,
      repetitionPenalty: 1.08,
      preferDevice: S.preferDevice,
    }, {
      onChunk(shown) {
        if (S.machine === 'paused') {
          S.bufferedText = shown;
          return;
        }
        if (S.machine === 'writing' || S.machine === 'analyzing') S.machine = 'streaming';
        S.outputText = cleanLlmRewrite(shown);
        updateLiveOutputDom();
      },
      onDone(finalText) {
        let out = cleanLlmRewrite(String(finalText || S.bufferedText || S.outputText || ''));
        if (S.tool === 'grammar' && !out && S.analysis) out = S.analysis.suggestedFix;
        if (S.tool === 'citation' && !out) out = deterministicCitations(text, S.mode);
        if ((S.tool === 'paraphraser' || S.tool === 'humanizer') && out && out.toLowerCase() === text.toLowerCase()) {
          S.outputText = '';
          S.bufferedText = '';
          S.errorMsg = 'The local model repeated your text. Press Regenerate, or pick a different mode.';
          S.errorCode = 'repeat';
          S.machine = 'error';
          paint();
          return;
        }
        if (S.tool === 'humanizer' && out) {
          const afterAi = analyzeAiRisk(out, 2).score;
          S.humanizeScores = { before: beforeAi, after: afterAi };
        }

        S.outputText = out;
        S.bufferedText = '';
        S.machine = ['ai_detector', 'grammar', 'plagiarism'].includes(S.tool) ? 'analyzing' : 'writing';
        if (S.outputText.trim()) {
          saveHistoryItem({
            id: 'hist_' + Date.now(),
            tool: S.tool,
            mode: S.mode,
            tone: S.tone,
            source: S.sourceText,
            output: S.outputText,
            createdAt: new Date().toISOString(),
          });
        }
        paint();
      },
      onError(err) {
        S.errorMsg = (err && err.message) || 'The local AI could not finish this task.';
        S.errorCode = (err && err.code) || 'error';
        S.machine = S.errorCode === 'oom' ? 'oom_recovery' : 'error';
        paint();
      },
      onCancel() {
        S.machine = S.sourceText.trim() ? 'writing' : 'idle';
        paint();
      },
    });
  }

  function runCompareModes() {
    const text = S.sourceText.trim();
    if (!text) { say('Add source text first to compare modes.', 'bad'); return; }
    if (!window.LocalAI || typeof LocalAI.run !== 'function') return;
    S.machine = 'comparing';
    S.compareLeftOut = '';
    S.compareRightOut = '';
    S.compareBusy = 'left';
    paint();

        const specA = buildToolPrompt('paraphraser', S.compareLeftMode, text.slice(0, 2200));
    LocalAI.run({
      system: specA.system,
      prompt: specA.prompt,
      maxTokens: 420,
      temperature: specA.temperature,
      doSample: specA.doSample,
      repetitionPenalty: 1.08,
      preferDevice: S.preferDevice,
    }, {
      onChunk(shown) { S.compareLeftOut = cleanLlmRewrite(shown); updateCompareDom(); },
      onDone(finalA) {
        S.compareLeftOut = cleanLlmRewrite(finalA);
        S.compareBusy = 'right';
        updateCompareDom();
        const specB = buildToolPrompt('paraphraser', S.compareRightMode, text.slice(0, 2200));
        LocalAI.run({
          system: specB.system,
          prompt: specB.prompt,
          maxTokens: 420,
          temperature: specB.temperature,
          doSample: specB.doSample,
          repetitionPenalty: 1.08,
          preferDevice: S.preferDevice,
        }, {
          onChunk(shownB) { S.compareRightOut = cleanLlmRewrite(shownB); updateCompareDom(); },
          onDone(finalB) { S.compareRightOut = cleanLlmRewrite(finalB); S.compareBusy = ''; paint(); },
          onError(err) { S.compareBusy = ''; S.errorMsg = err.message; S.machine = err.code === 'oom' ? 'oom_recovery' : 'error'; paint(); },
        });
      },
      onError(err) { S.compareBusy = ''; S.errorMsg = err.message; S.machine = err.code === 'oom' ? 'oom_recovery' : 'error'; paint(); },
    });
  }

  /* ---------------- Mascot State Helper ---------------- */
  function mascotState() {
    if (S.machine === 'error' || S.machine === 'oom_recovery' || S.ai.status === 'error') return 'error';
    if (S.machine === 'downloading_model' || S.ai.status === 'downloading') return 'downloading';
    if (S.ai.status === 'thinking') return 'thinking';
    if (S.machine === 'streaming' || S.ai.status === 'writing') return 'writing';
    return 'idle';
  }

  function mascotHtml(extraCls) {
    const st = mascotState();
    const prog = st === 'downloading' ? ` style="--ai-progress:${S.ai.progress || 0}%"` : '';
    const pip = typeof window.mascotSvg === 'function'
      ? window.mascotSvg('wt-pip-mascot', '')
      : '<span class="pet wt-pip-mascot" data-pet></span>';
    return `<span class="wt-mascot ${extraCls || ''}" data-state="${st}"${prog} title="Local AI status: ${esc(st)}">${pip}</span>`;
  }

  /* ---------------- Rendering ---------------- */
  function renderLeftRail() {
    return `
      <aside class="wt-left-rail" aria-label="Writing tools">
        ${TOOLS.map((t) => `
          <button type="button"
            class="wt-rail-btn ${S.tool === t.id ? 'is-active' : ''}"
            data-wt-tool="${esc(t.id)}"
            data-wt-tip="${esc(t.tip)}"
            aria-current="${S.tool === t.id ? 'page' : 'false'}">
            <span class="wt-rail-ico">${ic(t.icon)}</span>
            <span class="wt-rail-lbl">${esc(t.short)}</span>
          </button>`).join('')}
        <div class="wt-rail-spacer"></div>
        <button type="button"
          class="wt-rail-offline ${S.ai.offlineReady || S.ai.ready ? 'is-cached' : ''}"
          data-wt-act="open-offline-settings"
          data-wt-tip="${S.ai.ready ? 'Model loaded in memory (' + esc(S.ai.device || 'local') + ')' : S.ai.offlineReady ? 'Offline AI weights cached in browser' : 'Local AI downloads once on first use'}">
          <span class="wt-dot" aria-hidden="true"></span>
          <span>${S.ai.ready ? 'AI Ready' : S.ai.offlineReady ? 'Cached' : 'Offline AI'}</span>
        </button>
      </aside>`;
  }

  function renderTopBar() {
    if (S.machine === 'idle') return '';

    const activeTool = toolById(S.tool);
    const tabs = activeTool.tabs || [];
    const slider = activeTool.slider;
    const selectCfg = activeTool.select;
    const synIdx = Math.max(0, Math.min(2, (Number(S.synonyms) || 2) - 1));
    const synLabel = slider ? slider.stops[synIdx] : '';

    return `
      <div class="wt-topbar">
        <div class="wt-mode-row">
          <div class="wt-mode-tabs" role="tablist" aria-label="${esc(activeTool.label)} options">
            ${tabs.map((m) => `
              <button type="button"
                role="tab"
                class="wt-mode-tab"
                aria-selected="${S.mode === m.id ? 'true' : 'false'}"
                data-wt-mode="${esc(m.id)}"
                data-wt-tip="${esc(m.tip)}">${esc(m.label)}</button>`).join('')}
          </div>
          <div class="wt-mode-controls">
            ${slider ? `
              <label class="wt-synonym-wrap">
                <span>${esc(slider.label)}:</span>
                <input type="range" class="wt-range" id="wtSynSlider" min="1" max="3" step="1" value="${S.synonyms}"
                  aria-label="${esc(slider.label)}" aria-valuetext="${esc(synLabel)}"
                  style="--attr-min:1;--attr-max:3;--control-value:${S.synonyms}" />
                <span class="wt-syn-badge" id="wtSynLabel">${esc(synLabel)}</span>
              </label>` : ''}
            ${selectCfg ? `
              <select class="wt-lang-select" id="wtLangSelect" aria-label="${esc(selectCfg.label)}">
                ${selectCfg.options.map((l) => `<option value="${esc(l.id)}" ${S.selectVal === l.id ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}
              </select>` : ''}
            <button type="button" class="wt-legend-btn" data-wt-act="toggle-legend" aria-expanded="${S.legendOpen ? 'true' : 'false'}">
              <span>Legend</span>
              <span aria-hidden="true">ⓘ</span>
            </button>
          </div>
        </div>
      </div>
      ${S.tool === 'paraphraser' && S.mode === 'custom' ? `
        <div class="wt-custom-bar">
          <label for="wtCustomInput">Custom instruction</label>
          <input type="text" id="wtCustomInput" value="${esc(S.customInstruction)}" placeholder="e.g. Rewrite as a crisp executive memo under 80 words…" />
        </div>` : ''}`;
  }

  function renderIdleLauncher() {
    const activeTool = toolById(S.tool);
    const cacheText = S.ai.ready
      ? `Model active (${S.ai.device || 'local'})`
      : S.ai.offlineReady
        ? 'Local AI model cached'
        : 'Local AI downloads once on first use';
    return `
      <div class="wt-idle">
        <div class="wt-idle-head">
          <h1>Create something great today</h1>
          <p>Write, paraphrase, detect AI, and polish with 100% local in-browser AI for every task.</p>
        </div>

        <div class="wt-composer-card">
          <div class="wt-composer-box">
            <textarea id="wtIdleInput" placeholder="Write, paste, upload, or start with an action below…">${esc(S.sourceText)}</textarea>
            <div class="wt-composer-foot">
              <div class="wt-composer-attach">
                <label class="wt-plus-btn" for="wtFileImport" title="Import .txt, .md, .docx, PDF text, or image" aria-label="Import document">+</label>
                <input type="file" id="wtFileImport" accept=".txt,.md,.csv,.docx,.pdf,image/*" hidden />
                ${S.importedFileName ? `<span class="wt-file-pill">Attached: ${esc(S.importedFileName)}</span>` : '<span class="wt-file-pill">Supports .txt, .md, .docx, PDF &amp; OCR</span>'}
              </div>
              <button type="button" class="wt-submit-circle" data-wt-act="launch-compose" aria-label="Start in ${esc(activeTool.label)}">
                ${ic('arrowRight')}
              </button>
            </div>
          </div>

          <div class="wt-quick-pills">
            <button type="button" class="wt-pill ${S.tool === 'paraphraser' ? 'is-active' : ''}" data-wt-quick="paraphraser">${ic('swap')} Paraphraser</button>
            <button type="button" class="wt-pill ${S.tool === 'grammar' ? 'is-active' : ''}" data-wt-quick="grammar">${ic('check')} Grammar</button>
            <button type="button" class="wt-pill ${S.tool === 'humanizer' ? 'is-active' : ''}" data-wt-quick="humanizer">${ic('person')} AI Humanizer</button>
            <button type="button" class="wt-pill ${S.tool === 'ai_detector' ? 'is-active' : ''}" data-wt-quick="ai_detector">${ic('search')} AI Detector</button>
            <button type="button" class="wt-pill" data-wt-act="toggle-more">${S.moreToolsOpen ? '− Less' : '+ More'}</button>
          </div>

          ${S.moreToolsOpen ? `
            <div class="wt-more-grid">
              ${TOOLS.filter((t) => !['paraphraser', 'grammar', 'humanizer', 'ai_detector'].includes(t.id)).map((t) => `
                <button type="button" class="wt-pill ${S.tool === t.id ? 'is-active' : ''}" data-wt-quick="${esc(t.id)}">${ic(t.icon)} ${esc(t.short)}</button>`).join('')}
            </div>` : ''}
        </div>

        <div class="wt-starters-wrap">
          <span class="wt-starters-label">Need an idea? Try one of these…</span>
          <div class="wt-starters">
            ${STARTERS.map((st, idx) => `
              <button type="button" class="wt-starter-card" data-wt-starter="${idx}">
                <span class="wt-starter-top">${ic(st.icon)} <span>${esc(st.title)}</span></span>
                <small>${esc(st.prompt)}</small>
              </button>`).join('')}
          </div>
        </div>

        <p class="wt-disclaimer">Everything runs locally in your browser via WebGPU/WASM. Review important outputs before publishing.</p>

        <div class="wt-ad-safe" aria-label="Advertisement">
          <div class="ad-slot" data-ad-slot="page"></div>
        </div>

        <div class="wt-value-foot">
          <h2>The only local AI writing studio you need</h2>
          <p>Bring your ideas to life with private on-device AI that writes with you, not for you.</p>
        </div>

        <p class="wt-inline-meta">
          <span>🔒 100% local · No uploads · Free ad-supported</span>
          <span aria-hidden="true">·</span>
          <span>★ 4.7 · On-device WebGPU / WASM</span>
          <span aria-hidden="true">·</span>
          <span>${esc(cacheText)}</span>
        </p>
      </div>`;
  }

  function renderAnalysisCardInRightPane() {
    if (S.tool === 'humanizer' && S.humanizeScores) {
      const { before, after } = S.humanizeScores;
      return `
        <div class="wt-analysis-banner">
          <div class="wt-score-ring" style="--pct:${after};--ring-color:var(--wt-ok)"><span>${after}%</span></div>
          <div style="min-width:0;flex:1">
            <strong style="display:block;font-size:13px">AI risk score: ${before}% → ${after}%</strong>
            <small style="color:var(--wt-muted)">Measured locally before and after the rewrite.</small>
          </div>
        </div>`;
    }
    if (!S.analysis) return '';
    const a = S.analysis;
    const color = a.kind === 'ai_detector'
      ? (a.score >= 65 ? 'var(--wt-bad)' : a.score >= 40 ? 'var(--wt-warn)' : 'var(--wt-ok)')
      : (a.score >= 75 ? 'var(--wt-ok)' : a.score >= 50 ? 'var(--wt-warn)' : 'var(--wt-bad)');
    return `
      <div class="wt-analysis-banner">
        <div class="wt-score-ring" style="--pct:${a.score};--ring-color:${color}"><span>${a.score}%</span></div>
        <div style="min-width:0;flex:1">
          <strong style="display:block;font-size:13px">${esc(a.label)}</strong>
          <small style="color:var(--wt-muted)">${a.stats.wordCount} words · ${a.stats.sentenceCount} sentences · Grade ${a.stats.fkGrade}</small>
          ${a.issues && a.issues.length ? `
            <div class="wt-issue-chips">
              ${a.issues.map((iss) => `
                <button type="button" class="wt-issue-chip ${iss.severity === 'high' ? 'is-high' : 'is-warn'}" data-wt-jump="${iss.sentenceIndex}">
                  ${esc(iss.label)}
                </button>`).join('')}
            </div>` : ''}
          ${a.kind === 'ai_detector' && a.score >= 40 ? `<div style="margin-top:8px"><button type="button" class="btn mini primary" data-wt-act="send-to-humanizer">Humanize flagged text →</button></div>` : ''}
          ${a.kind === 'grammar' && S.outputText ? `<div style="margin-top:8px"><button type="button" class="btn mini primary" data-wt-act="apply-to-source">Apply fixes to input</button></div>` : ''}
        </div>
      </div>
      ${(a.kind === 'ai_detector' || a.kind === 'plagiarism') && S.sourceText.trim() ? `
        <div class="wt-analyzed-spans">
          <small class="wt-analyzed-lbl">Sentence breakdown</small>
          <div class="wt-output-view">${buildAnalyzedSpansHtml(S.sourceText, a, S.activeSentence)}</div>
        </div>` : ''}`;
  }

  function renderRightOutputContent(activeTool) {
    if (!S.outputText && !S.analysis) {
      return `<span class="wt-output-placeholder">${esc(activeTool.outputPlaceholder)}</span>`;
    }
    if (S.tool === 'paraphraser' || S.tool === 'humanizer' || S.tool === 'grammar') {
      return buildDiffHtml(S.sourceText, S.outputText, S.activeSentence);
    }
    return esc(S.outputText);
  }

  function renderSplitEditor() {
    const activeTool = toolById(S.tool);
    const srcStats = computeStats(S.sourceText);
    const outStats = computeStats(S.outputText);
    const outSents = splitSentences(S.outputText);
    const srcSents = splitSentences(S.sourceText);
    const navList = outSents.length ? outSents : srcSents;
    const totalSents = navList.length;
    const curSent = totalSents ? Math.min(S.activeSentence + 1, totalSents) : 0;
    const isBusy = S.machine === 'streaming' || S.machine === 'downloading_model';
    const isPaused = S.machine === 'paused';

    if (S.machine === 'comparing') {
      return `
        <div class="wt-split-wrap">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
            <strong>Compare Modes Side-by-Side</strong>
            <div style="display:flex;gap:8px;align-items:center">
              <button type="button" class="btn mini" data-wt-act="run-compare">Re-run comparison</button>
              <button type="button" class="btn mini ghost" data-wt-act="exit-compare">Back to Split Editor</button>
            </div>
          </div>
          <div class="wt-compare-grid">
            <div class="wt-compare-col">
              <div class="wt-pane-head">
                <select class="wt-lang-select" id="wtCompareLeftSel">
                  ${TABS_COMPARE.map((m) => `<option value="${esc(m.id)}" ${S.compareLeftMode === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
                </select>
                <button type="button" class="btn mini ghost" data-wt-act="use-compare-left" ${S.compareLeftOut ? '' : 'disabled'}>Use this</button>
              </div>
              <div class="wt-pane-body"><div class="wt-output-view ${S.compareBusy === 'left' ? 'is-streaming' : ''}" id="wtCompareLeftBody">${buildDiffHtml(S.sourceText, S.compareLeftOut, -1)}</div></div>
            </div>
            <div class="wt-compare-col">
              <div class="wt-pane-head">
                <select class="wt-lang-select" id="wtCompareRightSel">
                  ${TABS_COMPARE.map((m) => `<option value="${esc(m.id)}" ${S.compareRightMode === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
                </select>
                <button type="button" class="btn mini ghost" data-wt-act="use-compare-right" ${S.compareRightOut ? '' : 'disabled'}>Use this</button>
              </div>
              <div class="wt-pane-body"><div class="wt-output-view ${S.compareBusy === 'right' ? 'is-streaming' : ''}" id="wtCompareRightBody">${buildDiffHtml(S.sourceText, S.compareRightOut, -1)}</div></div>
            </div>
          </div>
        </div>`;
    }

    return `
      <div class="wt-split-wrap">
        ${(S.machine === 'error' || S.machine === 'oom_recovery') ? `
          <div class="wt-error-banner" role="alert">
            <span>${esc(S.errorMsg || 'Local AI ran into an error.')}</span>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn mini primary" data-wt-act="run-primary">Try again</button>
              <button type="button" class="btn mini" data-wt-act="unload-model">Unload model weights</button>
              <button type="button" class="btn mini" data-wt-act="retry-wasm">Retry with WASM</button>
            </div>
          </div>` : ''}

        <div class="wt-split-card">
          <!-- Left Input Column -->
          <section class="wt-pane wt-pane-left" aria-label="Source text">
            <div class="wt-pane-head">
              <div class="wt-pane-title">
                <span>${esc(activeTool.label)} · Input</span>
              </div>
              <div class="wt-pane-tools">
                <label class="wt-pane-ico-btn" for="wtSplitImport" data-wt-tip="Import .txt, .md, .docx, PDF" aria-label="Import file">${ic('upload')}</label>
                <input type="file" id="wtSplitImport" accept=".txt,.md,.csv,.docx,.pdf,image/*" hidden />
                <button type="button" class="wt-pane-ico-btn" data-wt-act="load-sample" data-wt-tip="Load sample text" aria-label="Load sample text">${ic('sparkle')}</button>
                <button type="button" class="wt-pane-ico-btn" data-wt-act="paste-source" data-wt-tip="Paste from clipboard" aria-label="Paste">${ic('clipboard')}</button>
                <button type="button" class="wt-pane-ico-btn" data-wt-act="clear-source" data-wt-tip="Clear text" aria-label="Clear text">${ic('trash')}</button>
                <button type="button" class="wt-pane-ico-btn" data-wt-act="go-idle" data-wt-tip="Back to launcher" aria-label="Back to launcher">${ic('home')}</button>
              </div>
            </div>

            <div class="wt-pane-body wt-pane-body-input">
              <textarea class="wt-source-ta" id="wtSourceTa" placeholder="${esc(activeTool.inputPlaceholder)}">${esc(S.sourceText)}</textarea>
            </div>

            <div class="wt-pane-foot">
              <span class="wt-word-count" id="wtSourceCount">${srcStats.wordCount} words · ${srcStats.chars} chars</span>
              <button type="button" class="wt-cta-primary" data-wt-act="run-primary" ${isBusy ? 'disabled' : ''}>
                ${esc(activeTool.cta)}
              </button>
            </div>
          </section>

          <!-- Right Output Column -->
          <section class="wt-pane" aria-label="AI output">
            <div class="wt-pane-head">
              <div class="wt-pane-title">
                ${mascotHtml('')}
                <span id="wtOutTitleText">${isBusy ? (S.ai.status === 'downloading' ? `Preparing local AI ${Math.round(S.ai.progress || 0)}%` : 'Writing locally…') : isPaused ? 'Paused' : esc(activeTool.outputHeading)}</span>
              </div>
              <div class="wt-pane-tools">
                ${isBusy ? `<button type="button" class="wt-pane-ico-btn" data-wt-act="pause-stream" data-wt-tip="Pause stream" aria-label="Pause"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5v14M15 5v14"/></svg></button>` : ''}
                ${isPaused ? `<button type="button" class="wt-pane-ico-btn is-primary" data-wt-act="resume-stream" data-wt-tip="Resume stream" aria-label="Resume"><svg class="ico" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5l12 7-12 7z"/></svg></button>` : ''}
                ${(isBusy || isPaused) ? `<button type="button" class="wt-pane-ico-btn" data-wt-act="stop-stream" data-wt-tip="Stop" aria-label="Stop"><svg class="ico" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg></button>` : ''}
                <button type="button" class="wt-pane-ico-btn" data-wt-act="run-primary" data-wt-tip="Regenerate" aria-label="Regenerate" ${isBusy || !S.sourceText.trim() ? 'disabled' : ''}>${ic('rotate')}</button>
                <button type="button" class="wt-pane-ico-btn" data-wt-act="copy-output" data-wt-tip="Copy output" aria-label="Copy output" ${S.outputText ? '' : 'disabled'}>${ic('copy')}</button>
                <button type="button" class="wt-pane-txt-btn" data-wt-act="export-txt" data-wt-tip="Download .txt" aria-label="Download TXT" ${S.outputText ? '' : 'disabled'}>${ic('download')}<span>.txt</span></button>
                <button type="button" class="wt-pane-txt-btn" data-wt-act="export-md" data-wt-tip="Download .md" aria-label="Download Markdown" ${S.outputText ? '' : 'disabled'}>${ic('download')}<span>.md</span></button>
              </div>
            </div>

            <div class="wt-pane-body wt-pane-body-output">
              ${renderAnalysisCardInRightPane()}
              <div class="wt-output-view ${isBusy ? 'is-streaming' : ''}" id="wtOutputView" aria-live="polite">${renderRightOutputContent(activeTool)}</div>
              ${(!S.outputText && !S.analysis && !isBusy && !isPaused) ? `
                <aside class="wt-output-ad" id="wtOutputAd" aria-label="Advertisement">
                  <div class="wt-output-ad-head">
                    <span>Sponsored · Advertisement</span>
                    <small>Clears automatically when output generates</small>
                  </div>
                  <div class="ad-slot" data-ad-slot="page"></div>
                </aside>` : ''}
            </div>

            <div class="wt-pane-foot">
              <span class="wt-word-count" id="wtOutCount">${outStats.wordCount} words</span>
              <div class="wt-sent-nav">
                <button type="button" class="wt-icon-btn" data-wt-act="sent-prev" aria-label="Previous sentence" ${curSent <= 1 ? 'disabled' : ''}>▲</button>
                <span>${curSent} / ${totalSents} sentences</span>
                <button type="button" class="wt-icon-btn" data-wt-act="sent-next" aria-label="Next sentence" ${curSent >= totalSents ? 'disabled' : ''}>▼</button>
              </div>
            </div>
          </section>
        </div>
      </div>`;
  }

  function renderRightDrawer() {
    const items = [
      { id: 'history', label: 'History', icon: 'sessions' },
      { id: 'compare', label: 'Compare Modes', icon: 'swap' },
      { id: 'stats', label: 'Statistics', icon: 'sliders' },
      { id: 'tone', label: 'Tone', icon: 'sparkle' },
      { id: 'settings', label: 'Settings', icon: 'settings' },
      { id: 'feedback', label: 'Feedback', icon: 'comment' },
    ];

    let body = '';
    if (S.drawer === 'history') {
      const q = S.historyQuery.trim().toLowerCase();
      const filtered = S.history.filter((h) => !q || (h.source + ' ' + h.output + ' ' + h.tool).toLowerCase().includes(q));
      body = `
        <input type="search" id="wtHistSearch" class="wt-lang-select" style="width:100%" value="${esc(S.historyQuery)}" placeholder="Search recent runs…" />
        ${filtered.length ? filtered.map((h) => `
          <div class="wt-hist-item">
            <small>${esc(h.tool)} · ${esc(h.mode)} · ${esc(new Date(h.createdAt).toLocaleString())}</small>
            <p>${esc(h.output || h.source)}</p>
            <div style="display:flex;gap:6px">
              <button type="button" class="btn mini" data-wt-restore="${esc(h.id)}">Restore</button>
              <button type="button" class="btn mini ghost" data-wt-delhist="${esc(h.id)}">Delete</button>
            </div>
          </div>`).join('') : '<p style="font-size:12px;color:var(--wt-muted)">No runs saved yet. Rewrites and analyses autosave locally.</p>'}`;
    } else if (S.drawer === 'stats') {
      const st = computeStats(S.outputText || S.sourceText);
      const analysis = S.analysis || analyzeAiRisk(S.sourceText, S.synonyms);
      body = `
        <div class="wt-stat-grid">
          <div class="wt-stat-box"><small>Words</small><b>${st.wordCount}</b></div>
          <div class="wt-stat-box"><small>Sentences</small><b>${st.sentenceCount}</b></div>
          <div class="wt-stat-box"><small>Readability Grade</small><b>${st.fkGrade}</b></div>
          <div class="wt-stat-box"><small>Flesch Ease</small><b>${st.fleschEase}/100</b></div>
          <div class="wt-stat-box"><small>Read Time</small><b>${st.readMinutes} min</b></div>
          <div class="wt-stat-box"><small>Unique Words</small><b>${st.lexicalDiversity}%</b></div>
        </div>
        ${analysis && analysis.issues && analysis.issues.length ? `
          <div style="margin-top:6px">
            <strong style="font-size:12px;display:block;margin-bottom:6px">Clickable spans</strong>
            <div class="wt-issue-chips">
              ${analysis.issues.map((iss) => `<button type="button" class="wt-issue-chip ${iss.severity === 'high' ? 'is-high' : 'is-warn'}" data-wt-jump="${iss.sentenceIndex}">${esc(iss.label)}</button>`).join('')}
            </div>
          </div>` : ''}`;
    } else if (S.drawer === 'tone') {
      body = `
        <p style="font-size:12px;color:var(--wt-muted);margin:0">Active tone injects into the local prompt harness across tools.</p>
        <div style="display:flex;flex-wrap:wrap;gap:6px">
          ${TONES.map((t) => `<button type="button" class="wt-pill ${S.tone === t ? 'is-active' : ''}" data-wt-tone="${esc(t)}">${esc(t)}</button>`).join('')}
        </div>`;
    } else if (S.drawer === 'settings') {
      body = `
        <div class="wt-stat-box">
          <small>Model status</small>
          <b>${S.ai.ready ? 'Loaded (' + esc(S.ai.device || 'local') + ')' : S.ai.offlineReady ? 'Cached on device' : 'Not downloaded yet'}</b>
        </div>
        <label class="field"><span>Compute backend</span>
          <select id="wtDevicePref" class="wt-lang-select" style="width:100%">
            <option value="auto" ${S.preferDevice === 'auto' ? 'selected' : ''}>Auto (WebGPU q4f16 -> WASM q8)</option>
            <option value="wasm" ${S.preferDevice === 'wasm' ? 'selected' : ''}>WASM q8 (Low-RAM fallback)</option>
          </select>
        </label>
        <label class="check"><input type="checkbox" id="wtAutoStream" ${S.autoStream ? 'checked' : ''} /> <span>Live typewriter stream</span></label>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px">
          <button type="button" class="btn mini primary" data-wt-act="preload-model">${S.ai.ready ? 'Model ready' : 'Download model to cache'}</button>
          <button type="button" class="btn mini" data-wt-act="unload-model">Unload model weights</button>
          <button type="button" class="btn mini ghost" data-wt-act="clear-history">Clear local history</button>
        </div>`;
    } else if (S.drawer === 'feedback') {
      body = `
        <p style="font-size:12px;color:var(--wt-muted);margin:0">Notes stay in your browser (localStorage). Export diagnostics if filing a bug.</p>
        <textarea id="wtFeedbackTa" class="wt-source-ta" style="min-height:110px;border:1px solid var(--wt-line);border-radius:10px;padding:8px;font-size:12.5px" placeholder="Share what worked or what could be improved…"></textarea>
        <button type="button" class="btn mini primary" data-wt-act="save-feedback">Save feedback locally</button>`;
    }

    const drawerTitle = items.find((i) => i.id === S.drawer)?.label || '';
    return `
      <div class="wt-right-wrap">
        <aside class="wt-drawer" ${S.drawer ? '' : 'hidden'} aria-label="${esc(drawerTitle || 'Utility drawer')}">
          <div class="wt-drawer-head">
            <b>${esc(drawerTitle)}</b>
            <button type="button" class="wt-icon-btn" data-wt-act="close-drawer" aria-label="Close panel">✕</button>
          </div>
          <div class="wt-drawer-body">${body}</div>
        </aside>
        <div class="wt-right-rail" aria-label="Writing utilities">
          ${items.map((it) => `
            <button type="button"
              class="wt-right-btn ${S.drawer === it.id ? 'is-active' : ''}"
              data-wt-drawer="${esc(it.id)}"
              data-wt-tip="${esc(it.label)}">
              ${ic(it.icon)}
              <span>${esc(it.label.split(' ')[0])}</span>
            </button>`).join('')}
        </div>
      </div>`;
  }

  function renderLegendPopover() {
    return `
      <div class="wt-legend-popover" id="wtLegendPopover" ${S.legendOpen ? '' : 'hidden'} role="dialog" aria-label="Highlight legend">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <strong style="font-size:13px">Highlight Legend</strong>
          <button type="button" class="wt-icon-btn" data-wt-act="close-legend" aria-label="Close legend">✕</button>
        </div>
        <div class="wt-legend-row">
          <span class="wt-legend-swatch" style="background:var(--wt-accent-soft);border:1px solid var(--wt-accent-line)"></span>
          <div><b>Changed words</b><div style="color:var(--wt-muted)">Phrasing adjusted from your source text</div></div>
        </div>
        <div class="wt-legend-row">
          <span class="wt-legend-swatch" style="border-bottom:2px wavy var(--wt-warn)"></span>
          <div><b>Synonyms</b><div style="color:var(--wt-muted)">Substituted vocabulary based on slider level</div></div>
        </div>
        <div class="wt-legend-row">
          <span class="wt-legend-swatch" style="background:var(--wt-ok-soft);border-bottom:2px solid var(--wt-ok)"></span>
          <div><b>Grammar &amp; mechanics</b><div style="color:var(--wt-muted)">Detected spelling, agreement, or passive spans</div></div>
        </div>
        <div class="wt-legend-row">
          <span class="wt-legend-swatch" style="background:var(--wt-bad-soft);border-bottom:2px solid var(--wt-bad)"></span>
          <div><b>AI-risk / Similarity spans</b><div style="color:var(--wt-muted)">Sentences flagged by detector or n-gram check</div></div>
        </div>
      </div>`;
  }

  function renderDrawer() {
    const wrap = $('.wt-right-wrap');
    if (!wrap) return;
    const temp = document.createElement('div');
    temp.innerHTML = renderRightDrawer();
    wrap.replaceWith(temp.firstElementChild);
  }

  function updateLiveOutputDom() {
    const adEl = $('#wtOutputAd');
    if (adEl) adEl.remove();
    const el = $('#wtOutputView');
    if (!el) return;
    el.innerHTML = renderRightOutputContent(toolById(S.tool));
    const outCount = $('#wtOutCount');
    if (outCount) outCount.textContent = `${countWords(S.outputText)} words`;
  }

  function updateCompareDom() {
    const left = $('#wtCompareLeftBody');
    const right = $('#wtCompareRightBody');
    if (left) left.innerHTML = buildDiffHtml(S.sourceText, S.compareLeftOut, -1);
    if (right) right.innerHTML = buildDiffHtml(S.sourceText, S.compareRightOut, -1);
  }

  function paint() {
    const page = $('.writing-page');
    if (!page) return;
    const activeEl = document.activeElement;
    const activeId = activeEl && activeEl.id;
    const selStart = activeEl && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;
    const selEnd = activeEl && typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null;

    page.innerHTML = `
      <div class="wt-shell">
        ${renderTopBar()}
        <div class="wt-body-row">
          ${renderLeftRail()}
          <div class="wt-center">
            ${S.machine === 'idle' ? renderIdleLauncher() : renderSplitEditor()}
          </div>
          ${renderRightDrawer()}
        </div>
      </div>
      ${renderLegendPopover()}`;

    if (activeId && ['wtSourceTa', 'wtIdleInput', 'wtCustomInput', 'wtHistSearch'].includes(activeId)) {
      const restored = document.getElementById(activeId);
      if (restored) {
        restored.focus();
        if (selStart != null && selEnd != null) {
          try { restored.setSelectionRange(selStart, selEnd); } catch (err) { /* ignore */ }
        }
      }
    }
    if (window.QDAds && typeof window.QDAds.refresh === 'function') window.QDAds.refresh();
  }

  function switchTool(nextToolId, enterWorkspace) {
    const nextTool = toolById(nextToolId);
    S.tool = nextTool.id;
    S.mode = nextTool.tabs[0].id;
    S.selectVal = defaultSelectFor(nextTool);
    S.analysis = null;
    S.humanizeScores = null;
    S.outputText = '';
    if (enterWorkspace && S.machine === 'idle') S.machine = 'writing';
    savePrefs();
  }

  /* ---------------- Tooltip Controller ---------------- */
  function showTooltip(target) {
    const text = target && target.dataset && target.dataset.wtTip;
    if (!text) return;
    if (!tooltipEl) {
      tooltipEl = document.createElement('div');
      tooltipEl.className = 'wt-tooltip';
      tooltipEl.setAttribute('role', 'tooltip');
      document.body.appendChild(tooltipEl);
    }
    tooltipEl.textContent = text;
    const rect = target.getBoundingClientRect();
    tooltipEl.style.left = Math.min(window.innerWidth - 250, Math.max(8, rect.right + 8)) + 'px';
    tooltipEl.style.top = Math.min(window.innerHeight - 60, Math.max(8, rect.top + rect.height / 2 - 16)) + 'px';
    if (rect.top < 110 && rect.width > 50) {
      tooltipEl.style.left = Math.min(window.innerWidth - 250, Math.max(8, rect.left)) + 'px';
      tooltipEl.style.top = (rect.bottom + 8) + 'px';
    }
    tooltipEl.classList.add('is-visible');
  }

  function hideTooltip() {
    if (tooltipEl) tooltipEl.classList.remove('is-visible');
  }

  /* ---------------- Event Binding ---------------- */
  function bindEvents(page) {
    page.addEventListener('pointerover', (e) => {
      const tipHost = e.target.closest('[data-wt-tip]');
      if (tipHost) showTooltip(tipHost);
    });
    page.addEventListener('pointerout', (e) => {
      if (e.target.closest('[data-wt-tip]')) hideTooltip();
    });
    page.addEventListener('focusin', (e) => {
      const tipHost = e.target.closest('[data-wt-tip]');
      if (tipHost) showTooltip(tipHost);
    });
    page.addEventListener('focusout', () => hideTooltip());

    page.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'wtIdleInput' || t.id === 'wtSourceTa') {
        S.sourceText = t.value;
        const cnt = $('#wtSourceCount');
        if (cnt) {
          const st = computeStats(S.sourceText);
          cnt.textContent = `${st.wordCount} words · ${st.chars} chars`;
        }
      } else if (t.id === 'wtSynSlider') {
        S.synonyms = Number(t.value) || 2;
        t.style.setProperty('--control-value', String(S.synonyms));
        const tool = toolById(S.tool);
        const lbl = $('#wtSynLabel');
        if (lbl && tool.slider) lbl.textContent = tool.slider.stops[Math.max(0, Math.min(2, S.synonyms - 1))];
        savePrefs();
      } else if (t.id === 'wtCustomInput') {
        S.customInstruction = t.value;
        savePrefs();
      } else if (t.id === 'wtHistSearch') {
        S.historyQuery = t.value;
        renderDrawer();
      }
    });

    page.addEventListener('change', (e) => {
      const t = e.target;
      if (t.id === 'wtLangSelect') { S.selectVal = t.value; savePrefs(); }
      else if (t.id === 'wtFileImport' || t.id === 'wtSplitImport') {
        const f = t.files && t.files[0];
        if (f) handleFileImport(f);
        t.value = '';
      } else if (t.id === 'wtCompareLeftSel') { S.compareLeftMode = t.value; savePrefs(); }
      else if (t.id === 'wtCompareRightSel') { S.compareRightMode = t.value; savePrefs(); }
      else if (t.id === 'wtDevicePref') { S.preferDevice = t.value; savePrefs(); }
      else if (t.id === 'wtAutoStream') { S.autoStream = t.checked; savePrefs(); }
    });

    page.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && (e.target.id === 'wtIdleInput' || e.target.id === 'wtSourceTa')) {
        e.preventDefault();
        if (S.machine === 'idle') S.machine = 'writing';
        runPrimary();
      }
    });

    page.addEventListener('click', async (e) => {
      const toolBtn = e.target.closest('[data-wt-tool]');
      if (toolBtn) {
        switchTool(toolBtn.dataset.wtTool, true);
        paint();
        return;
      }

      const modeBtn = e.target.closest('[data-wt-mode]');
      if (modeBtn) {
        S.mode = modeBtn.dataset.wtMode;
        savePrefs();
        paint();
        return;
      }

      const quickBtn = e.target.closest('[data-wt-quick]');
      if (quickBtn) {
        switchTool(quickBtn.dataset.wtQuick, true);
        if (S.sourceText.trim()) runPrimary();
        else paint();
        return;
      }

      const starterBtn = e.target.closest('[data-wt-starter]');
      if (starterBtn) {
        const st = STARTERS[Number(starterBtn.dataset.wtStarter)];
        if (st) {
          switchTool(st.tool, true);
          S.sourceText = st.prompt;
          runPrimary();
        }
        return;
      }

      const drawerBtn = e.target.closest('[data-wt-drawer]');
      if (drawerBtn) {
        const next = drawerBtn.dataset.wtDrawer;
        S.drawer = S.drawer === next ? '' : next;
        if (next === 'compare' && S.drawer === 'compare') {
          if (S.sourceText.trim()) runCompareModes();
          else { S.machine = 'comparing'; paint(); }
          return;
        }
        paint();
        return;
      }

      const jumpBtn = e.target.closest('[data-wt-jump]');
      if (jumpBtn) {
        S.activeSentence = Number(jumpBtn.dataset.wtJump) || 0;
        paint();
        return;
      }

      const restoreBtn = e.target.closest('[data-wt-restore]');
      if (restoreBtn) {
        const item = S.history.find((h) => h.id === restoreBtn.dataset.wtRestore);
        if (item) {
          switchTool(item.tool, true);
          S.mode = item.mode || S.mode;
          S.tone = item.tone || 'Neutral';
          S.sourceText = item.source;
          S.outputText = item.output;
          paint();
        }
        return;
      }

      const delBtn = e.target.closest('[data-wt-delhist]');
      if (delBtn) {
        S.history = S.history.filter((h) => h.id !== delBtn.dataset.wtDelhist);
        try { localStorage.setItem(HIST_KEY, JSON.stringify(S.history)); } catch (err) { /* ignore */ }
        renderDrawer();
        return;
      }

      const toneBtn = e.target.closest('[data-wt-tone]');
      if (toneBtn) {
        S.tone = toneBtn.dataset.wtTone;
        savePrefs();
        renderDrawer();
        say(`Tone set to ${S.tone}.`);
        return;
      }

      const actEl = e.target.closest('[data-wt-act]');
      if (!actEl) return;
      const act = actEl.dataset.wtAct;

      if (act === 'launch-compose') {
        S.machine = 'writing';
        if (S.sourceText.trim()) runPrimary();
        else paint();
      } else if (act === 'toggle-more') {
        S.moreToolsOpen = !S.moreToolsOpen;
        paint();
      } else if (act === 'run-primary') {
        runPrimary();
      } else if (act === 'send-to-humanizer') {
        switchTool('humanizer', true);
        runPrimary();
      } else if (act === 'apply-to-source') {
        if (S.outputText.trim()) {
          S.sourceText = S.outputText;
          S.analysis = analyzeGrammar(S.sourceText, S.mode);
          say('Applied corrected text to input.');
          paint();
        }
      } else if (act === 'load-sample') {
        const t = toolById(S.tool);
        S.sourceText = t.sample;
        S.analysis = null;
        S.humanizeScores = null;
        S.outputText = '';
        paint();
      } else if (act === 'paste-source') {
        try {
          const clip = await navigator.clipboard.readText();
          if (clip) { S.sourceText = clip; paint(); }
        } catch (err) { say('Clipboard permission denied — paste with Ctrl/Cmd+V.', 'bad'); }
      } else if (act === 'clear-source') {
        S.sourceText = ''; S.outputText = ''; S.analysis = null; S.humanizeScores = null; S.importedFileName = '';
        paint();
      } else if (act === 'go-idle') {
        S.machine = 'idle';
        paint();
      } else if (act === 'pause-stream') {
        S.machine = 'paused';
        paint();
      } else if (act === 'resume-stream') {
        S.machine = 'streaming';
        if (S.bufferedText) S.outputText = S.bufferedText;
        paint();
      } else if (act === 'stop-stream') {
        if (window.LocalAI) LocalAI.stop();
        S.machine = 'writing';
        paint();
      } else if (act === 'copy-output') {
        if (S.outputText && navigator.clipboard) {
          navigator.clipboard.writeText(S.outputText).then(() => say('Copied output.')).catch(() => {});
        }
      } else if (act === 'export-txt') {
        downloadText('txt');
      } else if (act === 'export-md') {
        downloadText('md');
      } else if (act === 'sent-prev') {
        S.activeSentence = Math.max(0, S.activeSentence - 1);
        paint();
      } else if (act === 'sent-next') {
        const total = Math.max(splitSentences(S.outputText).length, splitSentences(S.sourceText).length);
        S.activeSentence = Math.min(Math.max(0, total - 1), S.activeSentence + 1);
        paint();
      } else if (act === 'toggle-legend') {
        S.legendOpen = !S.legendOpen;
        paint();
      } else if (act === 'close-legend') {
        S.legendOpen = false;
        paint();
      } else if (act === 'close-drawer') {
        S.drawer = '';
        paint();
      } else if (act === 'open-offline-settings') {
        S.drawer = 'settings';
        paint();
      } else if (act === 'preload-model') {
        if (window.LocalAI) {
          LocalAI.ensureLoaded({ preferDevice: S.preferDevice });
          paint();
        }
      } else if (act === 'unload-model') {
        if (window.LocalAI) LocalAI.unload();
        S.machine = S.sourceText.trim() ? 'writing' : 'idle';
        S.errorMsg = ''; S.errorCode = '';
        say('Model weights unloaded from memory.');
        paint();
      } else if (act === 'retry-wasm') {
        S.preferDevice = 'wasm';
        savePrefs();
        if (window.LocalAI) LocalAI.unload();
        runPrimary();
      } else if (act === 'clear-history') {
        S.history = [];
        try { localStorage.removeItem(HIST_KEY); } catch (err) { /* ignore */ }
        say('Local writing history cleared.');
        renderDrawer();
      } else if (act === 'run-compare') {
        runCompareModes();
      } else if (act === 'exit-compare') {
        S.machine = 'writing';
        paint();
      } else if (act === 'use-compare-left') {
        S.mode = S.compareLeftMode;
        S.outputText = S.compareLeftOut;
        S.machine = 'writing';
        paint();
      } else if (act === 'use-compare-right') {
        S.mode = S.compareRightMode;
        S.outputText = S.compareRightOut;
        S.machine = 'writing';
        paint();
      } else if (act === 'save-feedback') {
        const ta = $('#wtFeedbackTa');
        const note = ta ? ta.value.trim() : '';
        if (!note) { say('Enter feedback first.', 'bad'); return; }
        try {
          const prev = JSON.parse(localStorage.getItem('quickdoc-writing-feedback-v1') || '[]');
          prev.push({ note, tool: S.tool, device: S.ai.device, at: new Date().toISOString() });
          localStorage.setItem('quickdoc-writing-feedback-v1', JSON.stringify(prev));
          if (ta) ta.value = '';
          say('Feedback saved locally on this device.');
        } catch (err) { /* ignore */ }
      }
    });
  }

  function handles(view) {
    return view === 'writing';
  }

  function mount(route, app) {
    if (route && route.sub && TOOLS.some((t) => t.id === route.sub)) {
      switchTool(route.sub, true);
    }
    hydrateHistoryFromIdb();
    if (window.LocalAI && typeof LocalAI.getState === 'function') {
      S.ai = LocalAI.getState();
      if (unsubAi) unsubAi();
      unsubAi = LocalAI.subscribe((nextAi) => {
        const prevReady = S.ai.ready;
        const prevOffline = S.ai.offlineReady;
        const prevStatus = S.ai.status;
        S.ai = nextAi;
        const mascotEl = $('.wt-mascot');
        if (mascotEl) {
          mascotEl.dataset.state = mascotState();
          if (nextAi.status === 'downloading') mascotEl.style.setProperty('--ai-progress', (nextAi.progress || 0) + '%');
        }
        const titleEl = $('#wtOutTitleText');
        if (titleEl && (S.machine === 'streaming' || nextAi.status === 'downloading')) {
          titleEl.textContent = nextAi.status === 'downloading'
            ? `Preparing local AI ${Math.round(nextAi.progress || 0)}%`
            : 'Writing locally…';
        }
        if (prevReady !== nextAi.ready || prevOffline !== nextAi.offlineReady || prevStatus !== nextAi.status) {
          if (document.body.dataset.view === 'writing') paint();
        }
      });
    }

    app.innerHTML = '<div class="page writing-page" data-no-shell="1"></div>';
    const page = app.querySelector('.writing-page');
    bindEvents(page);
    paint();
    window.scrollTo(0, 0);
  }

  window.WritingUI = { handles, mount };
})();
