/* Writing tools and prompt generator exposed as harness tools.
   Each tool runs the local chat model with a focused instruction set, so the
   Local AI chat can paraphrase, fix grammar, humanize, translate, summarize,
   cite, run AI/plagiarism checks and write prompts through tool calling. */
import type { ToolContext } from './runtime';
import type { ToolDef, ToolResult } from './types';
import { createSchedulerRuntime, type AIModelRuntime } from '../models/runtime';
import { getManifest } from '../models/manifest';
import {
  writingParaphraseSchema, writingGrammarSchema, writingDetectAiSchema, writingPlagiarismSchema,
  writingHumanizeSchema, writingTranslateSchema, writingSummarizeSchema, writingCitationSchema,
  writingPromptSchema,
  type WritingParaphraseArgs, type WritingGrammarArgs, type WritingDetectAiArgs, type WritingPlagiarismArgs,
  type WritingHumanizeArgs, type WritingTranslateArgs, type WritingSummarizeArgs, type WritingCitationArgs,
  type WritingPromptArgs,
} from './schemas';

export type WritingToolId = 'paraphraser' | 'grammar' | 'ai_detector' | 'plagiarism' | 'humanizer' | 'translate' | 'summarizer' | 'citation';

export interface WritingSpec {
  system: string;
  prompt: string;
  maxTokens: number;
  temperature: number;
  doSample: boolean;
}

const DEFAULT_CHAT_MODEL = 'onnx-community/Qwen3-0.6B-ONNX';
const ONLY = 'Return only the final text. Do not add a title, notes, explanations, or Markdown fences.';
const KEEP_FACTS = 'Keep every fact, number, name, and the original meaning.';

function countWords(text: string): number {
  const s = String(text || '').trim();
  return s ? s.split(/\s+/).length : 0;
}

function outputBudget(source: string, base: number, max = 900): number {
  const estimate = Math.round(countWords(source) * 1.7) + 90;
  return Math.max(base, Math.min(max, estimate));
}

/* Strip model wrappers such as "Here is the rewritten text:" and code fences. */
export function cleanWritingText(text: string, final = true): string {
  let out = String(text || '')
    .replace(/^\s*```[a-z]*\s*/i, '')
    .replace(/```\s*$/i, '')
    .replace(/^sure[,!.]?\s*/i, '')
    .replace(/^here\s+(?:is|are)\s+[^:\n]{0,70}:\s*/i, '')
    .replace(/^(?:the\s+)?(?:rewritten|rewrite|paraphrased|humanized|corrected|translated|improved|final)\s*(?:text|version|output)?\s*(?:of[^:]{0,40})?:\s*/i, '')
    .replace(/^(?:output|result|answer|translation|summary|prompt|final prompt)\s*:\s*/i, '');
  if (final) out = out.replace(/^["'`“”]+|["'`“”]+$/g, '');
  return out.trim();
}

export function buildWritingSpec(toolId: WritingToolId, args: Record<string, unknown>, source: string, userText = ''): WritingSpec {
  const words = countWords(source);
  const tone = typeof args.tone === 'string' && args.tone && !/^neutral$/i.test(args.tone) ? `Tone: ${args.tone}.` : '';
  const language = typeof args.language === 'string' && args.language && !/^auto$/i.test(args.language) ? `Write the output in ${args.language}.` : '';
  const synonyms = Number(args.synonyms) || Number(args.strength) || 2;

  switch (toolId) {
    case 'paraphraser': {
      const mode = typeof args.mode === 'string' ? args.mode : 'standard';
      const styleMap: Record<string, string> = {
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
      const synMap: Record<number, string> = {
        1: 'Make light changes: keep most of the original wording and only replace weak words.',
        2: 'Make balanced changes: fresh word choice and reworked sentences while keeping the same meaning.',
        3: 'Make strong changes: new vocabulary and new sentence structures throughout.',
      };
      const instruction = typeof args.instruction === 'string' && args.instruction.trim() ? `Custom instruction: ${args.instruction.trim()}.` : '';
      return {
        system: `You are an expert editor and paraphraser. Style: ${mode}. ${styleMap[mode] || styleMap.standard} ${synMap[synonyms] || synMap[2]} ${tone} ${language} ${instruction} ${KEEP_FACTS} ${ONLY}`,
        prompt: `Rewrite the text below (${mode} style):\n\n${source}`,
        maxTokens: mode === 'expand' ? outputBudget(source, 320, 1000) : mode === 'shorten' ? Math.max(120, Math.min(360, words + 80)) : outputBudget(source, 240, 900),
        temperature: synonyms === 3 ? 0.65 : synonyms === 2 ? 0.45 : 0.2,
        doSample: true,
      };
    }
    case 'grammar': {
      const focus = typeof args.focus === 'string' ? args.focus : 'all';
      const dialect = typeof args.dialect === 'string' && args.dialect ? args.dialect : 'English (US)';
      const focusMap: Record<string, string> = {
        all: 'Fix grammar, spelling, punctuation, capitalization, and subject-verb agreement. Also tighten unclear phrasing.',
        spelling: 'Fix spelling mistakes, typos, and repeated words. Leave correct grammar alone.',
        clarity: 'Improve clarity and remove wordiness while keeping the meaning.',
        active: 'Rewrite passive sentences in active voice where it sounds natural. Fix grammar errors too.',
      };
      return {
        system: `You are a careful ${dialect} copy editor. ${focusMap[focus] || focusMap.all} Keep the author's meaning, tone, and line breaks. If the text is already correct, return it unchanged. ${ONLY}`,
        prompt: `Correct the text below:\n\n${source}`,
        maxTokens: outputBudget(source, 240, 900),
        temperature: 0,
        doSample: false,
      };
    }
    case 'ai_detector': {
      const mode = typeof args.mode === 'string' ? args.mode : 'standard_scan';
      const strict = (Number(args.sensitivity) || 2) >= 3 ? ' Be strict and list even small signs.' : '';
      return {
        system: `You are a careful writing analyst (${mode}). Judge how human the text sounds.${strict} Write a short plain-English report with these three labeled bullets: "Overall:", "Sounds synthetic:" (quote specific words or phrases), and "Sounds human:". Treat your judgment as an estimate, not proof. Use 4 short lines at most.`,
        prompt: `Review how human this text sounds:\n\n${source}`,
        maxTokens: 260,
        temperature: 0.3,
        doSample: true,
      };
    }
    case 'plagiarism': {
      const mode = typeof args.mode === 'string' ? args.mode : 'full_orig';
      const style = typeof args.style === 'string' && args.style ? args.style : 'APA 7';
      return {
        system: `You are an originality and citation advisor using ${style} style (${mode}). Review the text and write short bullets: which statements need a source or a rewrite, the kind of source to cite, and one clean rewritten sentence with a citation placeholder like (Author, Year). Do not invent real sources.`,
        prompt: `Audit the citations and originality of this text:\n\n${source}`,
        maxTokens: 300,
        temperature: 0.25,
        doSample: true,
      };
    }
    case 'humanizer': {
      const style = typeof args.style === 'string' ? args.style : 'natural';
      const strength = synonyms === 3 ? 'Rewrite every sentence so it reads like a person wrote it.' : synonyms === 1 ? 'Make light edits that keep most of the original wording.' : 'Rewrite so the text reads naturally and clearly.';
      return {
        system: `You rewrite stiff text into natural human writing. Style: ${style}. ${strength} Vary sentence length, use plain everyday words, and use contractions where they sound natural. Remove stiff linking words like "moreover", "furthermore", "additionally", "utilize", "facilitate", "delve", "tapestry", and "landscape". ${KEEP_FACTS} ${tone} ${language} ${ONLY}`,
        prompt: `Example input: Moreover, utilizing this platform facilitates operational efficiency.\nExample output: This platform makes daily work faster and easier.\n\nRewrite this text so it sounds natural:\n\n${source}`,
        maxTokens: outputBudget(source, 260, 900),
        temperature: 0.55,
        doSample: true,
      };
    }
    case 'translate': {
      const register = typeof args.register === 'string' ? args.register : 'natural_tr';
      const target = typeof args.target === 'string' && args.target.trim() ? args.target.trim() : detectTargetLanguage(userText) || 'Spanish';
      return {
        system: `You are a fluent professional translator. Translate the text into ${target} with a ${register} register. Keep formatting, line breaks, numbers, and names intact. Use natural grammar in the target language, not a word-for-word translation. ${ONLY}`,
        prompt: `Translate this text into ${target}:\n\n${source}`,
        maxTokens: outputBudget(source, 260, 950),
        temperature: 0.15,
        doSample: true,
      };
    }
    case 'summarizer': {
      const format = typeof args.format === 'string' ? args.format : 'bullets';
      const length = Number(args.length) || 2;
      const len = length === 1 ? 'short' : length === 3 ? 'detailed' : 'medium';
      const styleMap: Record<string, string> = {
        bullets: len === 'short' ? 'Write 2 or 3 short bullet points.' : len === 'detailed' ? 'Write 5 to 7 bullet points with key details and numbers.' : 'Write 3 to 5 clear bullet points.',
        paragraph: len === 'short' ? 'Write one short paragraph of 2 sentences.' : len === 'detailed' ? 'Write one rich paragraph of 5 to 6 sentences.' : 'Write one clear paragraph of 3 or 4 sentences.',
        brief: 'Write a short executive brief with three labeled lines: "Context:", "Key insight:", and "Recommendation:".',
        actions: 'List the decisions and next steps. Write one action per bullet and name the owner when the text gives one.',
      };
      return {
        system: `You summarize text accurately. Format: ${format}. ${styleMap[format] || styleMap.bullets} Use only facts from the input. Do not add opinions or new facts. ${language} ${ONLY}`,
        prompt: `Summarize this text:\n\n${source}`,
        maxTokens: len === 'short' ? 200 : len === 'detailed' ? 560 : 360,
        temperature: 0.2,
        doSample: true,
      };
    }
    case 'citation': {
      const style = typeof args.style === 'string' ? args.style : 'all_styles';
      const sourceType = typeof args.sourceType === 'string' && args.sourceType ? args.sourceType : 'Website';
      const styleRules: Record<string, string> = {
        all_styles: 'Give each style on its own labeled line: APA 7, MLA 9, Chicago, IEEE, and Harvard. Optional: add one BibTeX entry at the end.',
        apa: 'Use APA 7th edition: Author, A. A. (Year). Title. Publisher or Journal. URL or DOI.',
        mla: 'Use MLA 9th edition: Author. "Title." Publisher or Journal, Year. URL or DOI.',
        chicago: 'Use Chicago 17th edition notes-bibliography style: Author. Title. Place: Publisher, Year. URL or DOI.',
        ieee: 'Use IEEE style: [1] A. Author, "Title," Journal, Year. [Online]. Available: URL',
        bibtex: 'Write one valid BibTeX entry: @misc{key, author={...}, title={...}, year={...}, url={...}}',
      };
      return {
        system: `You are a scholarly librarian. Use ${sourceType} as the source type. ${styleRules[style] || styleRules.all_styles} Use only the details given. Never invent authors, dates, or publishers; write (n.d.) or omit a missing part. ${ONLY}`,
        prompt: `Format this source as a citation:\n\n${source}`,
        maxTokens: 480,
        temperature: 0,
        doSample: false,
      };
    }
    default:
      return { system: `You are a helpful local writing assistant. ${ONLY}`, prompt: source, maxTokens: 400, temperature: 0, doSample: false };
  }
}

/* ---------------- Prompt generator ---------------- */
const PROMPT_RULES: Record<string, string> = {
  photo: 'Write a text-to-image prompt for a photo generator. Describe the main subject, setting, action, mood, camera angle, lens, lighting, colour palette, composition, background, and image quality. Use one rich paragraph of comma-separated descriptive phrases and end with a recommended aspect ratio.',
  art: 'Write a text-to-image prompt for an illustration or artwork. Describe the subject, art style, medium, line work, colour palette, lighting, composition, mood, level of detail, and rendering quality. Use one rich paragraph of comma-separated descriptive phrases.',
  writing: 'Write an instruction prompt for a writing assistant. State the role, topic, target reader, tone, point of view, structure, length, must-cover points, and what to avoid. Use short labelled lines.',
  marketing: 'Write a prompt for a marketing copywriter. State the product, audience, goal, channel, tone, key benefits, offer, call to action, format, and length. Add a short list of things to avoid.',
  code: 'Write a prompt for a coding assistant. State the language, libraries, goal, inputs, outputs, validation, error handling, edge cases, performance needs, and acceptance tests. Ask for complete runnable code with short comments.',
  video: 'Write a prompt for a video or film generator. Describe the scene or shot list, camera movement, subject action, setting, lighting, colour grade, pacing, duration, aspect ratio, sound, and music mood.',
  music: 'Write a prompt for a music generator. State genre, mood, tempo in BPM, key, instruments, vocal type or instrumental, song structure, reference era, and production style.',
  business: 'Write a prompt for a business deliverable. State the goal, audience, format, required sections, key metrics or data, timeline, tone, and success criteria. Ask for clear headings and short paragraphs.',
  education: 'Write a teaching prompt. State the learner level, topic, learning objective, explanation steps, real-life examples, common mistakes, a quick check for understanding, and desired length.',
  general: 'Write a clear, detailed prompt. State the role the assistant should take, the task, context, constraints, output format, length, and quality bar. Remove vague wording.',
};
const PROMPT_TOKENS: Record<string, number> = { writing: 640, code: 620, business: 560, marketing: 520, education: 520, video: 440, art: 400, general: 380, photo: 360, music: 340 };
const PROMPT_CATEGORY_RULES: Array<[string, RegExp]> = [
  ['photo', /\b(photo(?:graph)?|portrait|wallpaper|camera|lens|selfie|headshot|product shot|street photography|landscape photo|photoshoot)\b/i],
  ['art', /\b(illustration|drawing|sketch|painting|watercolor|anime|cartoon|concept art|logo|poster|artwork|pixel art|character design|cyberpunk|fantasy|sci-fi|surreal|comic)\b/i],
  ['video', /\b(video|reel|film|movie|shot|scene|storyboard|youtube|tiktok|short film|animation|drone shot|b-roll)\b/i],
  ['music', /\b(song|music|melody|soundtrack|audio|jingle|bgm|lo-fi|lofi|bpm|instrumental|hip-hop|beat)\b|\btrack\b(?=.*\b(?:music|song|loop|soundtrack|tempo|bpm|beat|mix|instrumental)\b)/i],
  ['marketing', /\b(marketing|campaign|ad|ads|advertis\w*|promo\w*|launch|brand|social media|seo|sales|landing page|funnel|newsletter|email blast)\b/i],
  ['business', /\b(pitch|deck|strategy|business plan|startup|proposal|roadmap|business|finance|budget|swot|market analysis|report|revenu\w*)\b/i],
  ['education', /\b(lesson|teach|learn|study|course|quiz|worksheet|tutorial|explain|student|exam|class|beginner|beginners)\b/i],
  ['code', /\b(code|coding|function|script|app|api|python|javascript|typescript|react|node|sql|html|css|java|golang|debug|bug|algorithm|program|component|database)\b/i],
  ['writing', /\b(blog|article|essay|email|newsletter|story|letter|caption|summary|copy|content|paragraph|rewrite|proofread|grammar|poem|poetry|speech|review|bio|resume)\b/i],
];
const VISUAL_SCENE = /\b(girl|woman|man|boy|child|kid|cat|dog|dragon|city|street|rain|sunset|sunrise|mountain|forest|beach|sky|night|portrait|cabin|garden|lake|river|ocean|desert|snow|road|bridge|market|cafe|kitchen|room|window|flower|bird|horse|robot)\b/i;

export function detectPromptCategory(raw: string): string {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return 'photo';
  for (const [cat, re] of PROMPT_CATEGORY_RULES) if (re.test(text)) return cat;
  if (VISUAL_SCENE.test(text)) return 'photo';
  return 'general';
}

export function buildPromptSpec(query: string, category: string): WritingSpec {
  const cat = PROMPT_RULES[category] ? category : 'general';
  const label = cat === 'general' ? 'General' : cat.charAt(0).toUpperCase() + cat.slice(1);
  const system = `You are an expert prompt engineer. Turn a rough idea into ONE polished, ready-to-paste prompt for ${label}. ${PROMPT_RULES[cat]} Keep every concrete detail from the user idea. Never answer the idea yourself. Return only the final prompt text with no title, notes, or Markdown fences.`;
  return {
    system,
    prompt: `User idea: ${query}\n\nWrite the complete detailed prompt now.`,
    maxTokens: PROMPT_TOKENS[cat] || 380,
    temperature: 0.65,
    doSample: true,
  };
}

/* ---------------- Text resolution helpers ---------------- */
function detectTargetLanguage(userText: string): string {
  const m = /\b(?:to|into)\s+(Spanish|French|German|Hindi|Portuguese|Italian|Chinese(?:\s*\(Simplified\))?|Japanese|Arabic|English(?:\s*\((?:US|UK)\))?)\b/i.exec(String(userText || ''));
  if (!m) return '';
  const raw = m[1]!.replace(/\s+/g, ' ').trim();
  if (/^chinese/i.test(raw)) return 'Chinese (Simplified)';
  if (/^english.*uk/i.test(raw)) return 'English (UK)';
  if (/^english/i.test(raw)) return 'English (US)';
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export function extractWritingText(raw: string): string {
  let s = String(raw || '').trim();
  // "Paraphrase this in a formal tone: <text>" or "Fix the grammar in this sentence: <text>"
  s = s.replace(/^(?:please\s+|can you\s+|could you\s+|kindly\s+)?(?:help\s+me\s+)?(?:paraphrase|rephrase|rewrite|reword|humani[sz]e|polish|proofread|edit|correct|fix|check|translate|summari[sz]e|shorten|expand|simplify|detect|write|citation|cite)\b[^:\n]{0,70}[:—-]\s*/i, '');
  // "the text: ..." / "this: ..."
  s = s.replace(/^(?:here(?:'s| is) (?:the|my) text|the text|this text|following text|input|text)\s*[:—-]\s*/i, '');
  // No colon: "Paraphrase this sentence about ..." → drop the leading command words.
  s = s.replace(/^(?:please\s+)?(?:paraphrase|rephrase|rewrite|reword|humani[sz]e|proofread|translate|summari[sz]e)\s+(?:this|it|the following|my text|this text|the text|this sentence|this paragraph)?\s*/i, '');
  return s.replace(/^["'`“”]+|["'`“”]+$/g, '').trim();
}

export function extractPromptQuery(raw: string): string {
  let s = String(raw || '').trim();
  s = s.replace(/^(?:please\s+|can you\s+|could you\s+)?(?:write|create|make|generate|give\s+me|build)\s+(?:me\s+)?(?:a|an|the)?\s*(?:detailed|good|great|better|professional|ready-to-use|ai)?\s*prompt\s+(?:(?:for|about|of|to)\s+)?/i, '');
  s = s.replace(/^prompt\s+(?:for|about|of)\s+/i, '');
  return s.replace(/^["'`“”]+|["'`“”]+$/g, '').trim();
}

/* ---------------- Local model call ---------------- */
async function runLocalModel(ctx: ToolContext, spec: WritingSpec): Promise<{ ok: boolean; text: string; error?: string }> {
  const scheduler = ctx.runtime.scheduler;
  const rt: AIModelRuntime = createSchedulerRuntime(scheduler, 'chat');
  const slot = scheduler.getSlotState('chat');
  const modelId = slot.desiredModelId || slot.loadedModelId || DEFAULT_CHAT_MODEL;
  const manifest = getManifest(modelId);
  let acc = '';
  try {
    const res = await rt.generate(
      [
        { role: 'system', content: spec.system },
        { role: 'user', content: spec.prompt },
      ],
      {
        modelId,
        runtime: manifest ? manifest.runtime : undefined,
        fallbackModelId: manifest ? manifest.fallbackModelId : undefined,
        maxTokens: spec.maxTokens,
        temperature: spec.temperature,
        doSample: spec.doSample,
        repetitionPenalty: 1.08,
        signal: ctx.signal,
        onChunk: (chunk) => {
          acc += chunk;
          const live = cleanWritingText(acc, false);
          if (live && ctx.onDelta) {
            try { ctx.onDelta(live); } catch { /* UI errors must not break generation */ }
          }
        },
      },
    );
    if (ctx.signal.aborted || res.stopped) {
      const partial = cleanWritingText(String(res.text || acc || ''), true);
      if (partial) return { ok: true, text: partial };
      return { ok: false, text: '', error: 'Stopped.' };
    }
    const text = cleanWritingText(String(res.text || acc || ''), true);
    if (!text) return { ok: false, text: '', error: 'The local model returned no text.' };
    return { ok: true, text };
  } catch (err) {
    if (ctx.signal.aborted) return { ok: false, text: '', error: 'Stopped.' };
    const e = err as { message?: string; name?: string };
    return { ok: false, text: '', error: String(e?.message || err || 'The local model failed.') };
  }
}

function attachmentText(ctx: ToolContext): string {
  const records = Array.isArray(ctx.attachments) ? ctx.attachments : [];
  const parts: string[] = [];
  for (const rec of records) {
    if (typeof rec.text === 'string' && rec.text.trim()) parts.push(rec.text.trim());
    else if (Array.isArray(rec.chunks)) {
      const chunks = rec.chunks.map((c) => (typeof c.text === 'string' ? c.text.trim() : '')).filter(Boolean);
      if (chunks.length) parts.push(chunks.join('\n'));
    }
  }
  return parts.join('\n\n').slice(0, 12000);
}

/* True when the message has no real text to work on (for example "translate this into French"). */
function isCommandOnly(fragment: string): boolean {
  const t = fragment.replace(/[.,!?;:]+$/g, '').trim();
  if (!t || t.split(/\s+/).length > 4) return false;
  return /^(?:it|this|that|the\s+(?:following|text|above|message|attached\s+\w+)|into|in|to|more|less|shorter|longer|formal|casual|natural|human|clearly|now)\b/i.test(t);
}

function resolveSourceText(explicit: unknown, ctx: ToolContext): string {
  const given = typeof explicit === 'string' ? explicit.trim() : '';
  if (given) return given;
  const fromMessage = extractWritingText(ctx.userText || '');
  if (fromMessage && !isCommandOnly(fromMessage)) return fromMessage.slice(0, 12000);
  // Context box text (drop auto-added document builder details).
  const rawContext = String(ctx.contextText || '').split(/\n*Active document filled Details:/)[0]!.trim();
  if (rawContext) return rawContext.slice(0, 12000);
  const fromAttachments = attachmentText(ctx);
  if (fromAttachments) return fromAttachments;
  return fromMessage;
}

const WRITING_TOOL_LABEL: Record<WritingToolId, string> = {
  paraphraser: 'paraphrase',
  grammar: 'fix the grammar',
  ai_detector: 'check AI patterns',
  plagiarism: 'check originality',
  humanizer: 'humanize the text',
  translate: 'translate the text',
  summarizer: 'summarize the text',
  citation: 'format the citation',
};

async function runWritingTool(toolId: WritingToolId, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const source = resolveSourceText(args.text, ctx);
  if (!source) {
    return { ok: false, summary: 'Add the text you want me to work on, then try again.', error: 'No text provided.' };
  }
  const spec = buildWritingSpec(toolId, args, source, ctx.userText || '');
  const res = await runLocalModel(ctx, spec);
  if (!res.ok) {
    return { ok: false, summary: `Local AI could not ${WRITING_TOOL_LABEL[toolId]}: ${res.error}`, error: res.error || 'failed' };
  }
  return {
    ok: true,
    summary: res.text,
    directResponse: true,
    data: { tool: toolId, output: res.text },
  };
}

async function runPromptTool(args: WritingPromptArgs, ctx: ToolContext): Promise<ToolResult> {
  const rawQuery = args.query && args.query.trim() ? args.query : (ctx.userText || '');
  const query = (args.query && args.query.trim() ? String(args.query) : extractPromptQuery(rawQuery)).replace(/^["'`“”]+|["'`“”]+$/g, '').trim();
  if (!query) {
    return { ok: false, summary: 'Tell me what the prompt is for, for example "girl standing in rain" or "launch email for a coffee brand".', error: 'No prompt topic.' };
  }
  const category = args.category && args.category !== 'auto' ? args.category : detectPromptCategory(query);
  const spec = buildPromptSpec(query, category);
  const res = await runLocalModel(ctx, spec);
  if (!res.ok) return { ok: false, summary: `Local AI could not write the prompt: ${res.error}`, error: res.error || 'failed' };
  return { ok: true, summary: res.text, directResponse: true, data: { category, output: res.text } };
}

/* ---------------- Argument normalization (forgiving for small models) ---------------- */
function mapEnum(value: unknown, allowed: string[], aliases: Record<string, string>): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const slug = value.toLowerCase().replace(/[\s-]+/g, '_');
  const mapped = allowed.includes(slug) ? slug : aliases[slug];
  return mapped && allowed.includes(mapped) ? mapped : undefined;
}

function normalized(tool: string, raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const o: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  // Models often call the text field "content", "input" or "source".
  if (o.text === undefined) {
    const alt = o.content ?? o.input ?? o.source ?? o.paragraph ?? o.sentence;
    if (typeof alt === 'string') o.text = alt;
  }
  delete o.content; delete o.input; delete o.source;
  if (tool === 'paraphrase') {
    const mode = mapEnum(o.mode, ['standard', 'fluency', 'humanize', 'formal', 'academic', 'simple', 'creative', 'expand', 'shorten', 'custom'], {
      normal: 'standard', default: 'standard', paraphrase: 'standard', balance: 'standard', balanced: 'standard',
      flow: 'fluency', fix: 'fluency', plain: 'simple', easy: 'simple', longer: 'expand', long: 'expand',
      shorter: 'shorten', short: 'shorten', concise: 'shorten', human: 'humanize', humanise: 'humanize', custom_instruction: 'custom',
    });
    if (mode) o.mode = mode; else delete o.mode;
  } else if (tool === 'grammar') {
    const focus = mapEnum(o.focus ?? o.mode, ['all', 'spelling', 'clarity', 'active'], {
      grammar: 'all', full: 'all', all_mechanics: 'all', mechanics: 'all', spelling_typos: 'spelling', typos: 'spelling',
      spelling_and_typos: 'spelling', clarity_conciseness: 'clarity', conciseness: 'clarity', concise: 'clarity',
      passive_voice: 'active', active_voice: 'active', passive: 'active',
    });
    if (focus) o.focus = focus; else delete o.focus;
    delete o.mode;
  } else if (tool === 'detect_ai') {
    const mode = mapEnum(o.mode, ['standard_scan', 'forensic', 'academic_scan'], {
      standard: 'standard_scan', standard_scan: 'standard_scan', deep: 'forensic', deep_forensic: 'forensic',
      forensic_scan: 'forensic', academic: 'academic_scan', academic_integrity: 'academic_scan', scan: 'standard_scan',
    });
    if (mode) o.mode = mode; else delete o.mode;
  } else if (tool === 'plagiarism') {
    const mode = mapEnum(o.mode, ['full_orig', 'workspace', 'citations'], {
      full: 'full_orig', full_originality: 'full_orig', originality: 'full_orig', original: 'full_orig',
      workspace_docs: 'workspace', workspace: 'workspace', citation: 'citations', citation_audit: 'citations', citations: 'citations',
    });
    if (mode) o.mode = mode; else delete o.mode;
  } else if (tool === 'humanize') {
    const style = mapEnum(o.style ?? o.mode, ['natural', 'conversational', 'editorial', 'academic_human', 'concise_human'], {
      casual: 'conversational', conversational: 'conversational', editorial: 'editorial', academic: 'academic_human',
      academic_natural: 'academic_human', concise: 'concise_human', formal: 'editorial', natural: 'natural',
    });
    if (style) o.style = style; else delete o.style;
    delete o.mode;
  } else if (tool === 'translate') {
    const register = mapEnum(o.register ?? o.mode, ['natural_tr', 'formal_tr', 'casual_tr'], {
      natural: 'natural_tr', formal: 'formal_tr', casual: 'casual_tr', standard: 'natural_tr', normal: 'natural_tr',
    });
    if (register) o.register = register; else delete o.register;
    delete o.mode;
    if (typeof o.language === 'string' && !o.target) { o.target = o.language; }
  } else if (tool === 'summarize') {
    const format = mapEnum(o.format ?? o.mode, ['bullets', 'paragraph', 'brief', 'actions'], {
      bullet: 'bullets', key_bullets: 'bullets', key_points: 'bullets', points: 'bullets', list: 'bullets',
      paragraph_summary: 'paragraph', short_paragraph: 'paragraph', executive_brief: 'brief', executive: 'brief', summary_brief: 'brief',
      action_items: 'actions', action: 'actions', todo: 'actions', next_steps: 'actions',
    });
    if (format) o.format = format; else delete o.format;
    delete o.mode;
  } else if (tool === 'citation') {
    const style = mapEnum(o.style ?? o.mode, ['all_styles', 'apa', 'mla', 'chicago', 'ieee', 'bibtex'], {
      all: 'all_styles', apa7: 'apa', apa_7: 'apa', apa_7th: 'apa', mla9: 'mla', mla_9: 'mla', chicago17: 'chicago',
      chicago_17: 'chicago', ieee_style: 'ieee', bib: 'bibtex', harvard: 'all_styles',
    });
    if (style) o.style = style; else delete o.style;
    if (typeof o.mode === 'string' && !o.style && !o.target) { /* ignore stray mode */ }
    delete o.mode;
    if (typeof o.type === 'string' && !o.sourceType) { o.sourceType = o.type; }
    delete o.type;
  } else if (tool === 'prompt') {
    const category = mapEnum(o.category ?? o.type, ['auto', 'photo', 'art', 'writing', 'marketing', 'code', 'video', 'music', 'business', 'education', 'general'], {
      image: 'photo', photography: 'photo', picture: 'photo', camera: 'photo',
      illustration: 'art', artwork: 'art', design: 'art',
      blog: 'writing', article: 'writing', copywriting: 'writing', content: 'writing',
      advert: 'marketing', advertising: 'marketing', ads: 'marketing', email: 'marketing', promo: 'marketing',
      coding: 'code', programming: 'code', tech: 'code', script: 'code',
      film: 'video', reel: 'video', movie: 'video', animation: 'video',
      audio: 'music', song: 'music', lyrics: 'music', beat: 'music',
      pitch: 'business', strategy: 'business', plan: 'business',
      learning: 'education', teaching: 'education', lesson: 'education',
    });
    if (category) o.category = category; else delete o.category;
    delete o.type;
    if (typeof o.topic === 'string' && !o.query) { o.query = o.topic; }
    delete o.topic;
  }
  return o;
}

const TEXT_ARG = { type: 'string', description: 'The text to work on. Leave it out to use the text in the user message or the chat context box.' };

/* ---------------- Tool definitions ---------------- */
export const WRITING_TOOLS: ToolDef[] = [
  {
    name: 'writing.prompt',
    description: 'Write a detailed, ready-to-use prompt for photo or image generation, art, writing, marketing, code, video, music, business or learning. Use when the user asks for a prompt, prompt idea or prompt engineering. Returns one finished prompt.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['writing'],
    aliases: ['prompt generator', 'write a prompt', 'image prompt', 'prompt engineer', 'generate prompt', 'prompt for image'],
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'The user idea for the prompt, for example "girl standing in rain" or "launch email for a coffee brand". Leave it out to use the chat message.' },
        category: { type: 'string', enum: ['auto', 'photo', 'art', 'writing', 'marketing', 'code', 'video', 'music', 'business', 'education', 'general'], description: 'Prompt category. Use auto to detect it from the idea.' },
      },
      additionalProperties: false,
    },
    zod: writingPromptSchema,
    normalizeArgs: (raw) => normalized('prompt', raw),
    execute: (args, ctx) => runPromptTool(args as WritingPromptArgs, ctx),
  },
  {
    name: 'writing.paraphrase',
    description: 'Paraphrase or rewrite text in a chosen style: standard, fluency, humanize, formal, academic, simple, creative, expand, shorten or custom. Use for "paraphrase this", "rephrase", "make it formal", "make it shorter", "expand this".',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['writing'],
    aliases: ['paraphrase', 'rephrase', 'rewrite', 'reword', 'make formal', 'make shorter', 'make this shorter', 'make it shorter', 'expand text'],
    parameters: {
      type: 'object',
      properties: {
        text: TEXT_ARG,
        mode: { type: 'string', enum: ['standard', 'fluency', 'humanize', 'formal', 'academic', 'simple', 'creative', 'expand', 'shorten', 'custom'], description: 'Rewrite style. Default standard.' },
        tone: { type: 'string', description: 'Optional tone, for example Neutral, Confident, Friendly, Executive, Academic, Empathetic.' },
        language: { type: 'string', description: 'Optional output language.' },
        synonyms: { type: 'integer', minimum: 1, maximum: 3, description: 'How strongly to change words: 1 light, 2 balanced, 3 strong.' },
        instruction: { type: 'string', description: 'Custom instruction when mode is custom.' },
      },
      additionalProperties: false,
    },
    zod: writingParaphraseSchema,
    normalizeArgs: (raw) => normalized('paraphrase', raw),
    execute: (args, ctx) => runWritingTool('paraphraser', args as WritingParaphraseArgs, ctx),
  },
  {
    name: 'writing.grammar',
    description: 'Check and fix grammar, spelling, punctuation and clarity of text. Returns the corrected text only. Use for "fix grammar", "proofread", "check spelling", "correct my text".',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['writing'],
    aliases: ['grammar checker', 'fix grammar', 'proofread', 'spell check', 'check spelling', 'correct text'],
    parameters: {
      type: 'object',
      properties: {
        text: TEXT_ARG,
        focus: { type: 'string', enum: ['all', 'spelling', 'clarity', 'active'], description: 'What to fix. Default all.' },
        dialect: { type: 'string', description: 'English (US) or English (UK).' },
      },
      additionalProperties: false,
    },
    zod: writingGrammarSchema,
    normalizeArgs: (raw) => normalized('grammar', raw),
    execute: (args, ctx) => runWritingTool('grammar', args as WritingGrammarArgs, ctx),
  },
  {
    name: 'writing.humanize',
    description: 'Rewrite stiff or AI-sounding text so it reads like natural human writing. Use for "humanize this", "make it sound human", "sound more natural".',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['writing'],
    aliases: ['humanize', 'ai humanizer', 'sound human', 'make natural', 'natural rewrite'],
    parameters: {
      type: 'object',
      properties: {
        text: TEXT_ARG,
        style: { type: 'string', enum: ['natural', 'conversational', 'editorial', 'academic_human', 'concise_human'], description: 'Human writing style. Default natural.' },
        strength: { type: 'integer', minimum: 1, maximum: 3, description: 'Rewrite strength: 1 light, 2 natural, 3 deep.' },
        tone: { type: 'string', description: 'Optional tone.' },
        language: { type: 'string', description: 'Optional output language.' },
      },
      additionalProperties: false,
    },
    zod: writingHumanizeSchema,
    normalizeArgs: (raw) => normalized('humanize', raw),
    execute: (args, ctx) => runWritingTool('humanizer', args as WritingHumanizeArgs, ctx),
  },
  {
    name: 'writing.summarize',
    description: 'Summarize text as bullet points, one paragraph, an executive brief or action items, in a short, medium or detailed length. Use for "summarize this", "key points", "TL;DR", "action items".',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['writing'],
    aliases: ['summarize', 'summary', 'tldr', 'key points', 'action items', 'shorten summary'],
    parameters: {
      type: 'object',
      properties: {
        text: TEXT_ARG,
        format: { type: 'string', enum: ['bullets', 'paragraph', 'brief', 'actions'], description: 'Summary format. Default bullets.' },
        length: { type: 'integer', minimum: 1, maximum: 3, description: '1 short, 2 medium, 3 detailed.' },
        language: { type: 'string', description: 'Optional output language.' },
      },
      additionalProperties: false,
    },
    zod: writingSummarizeSchema,
    normalizeArgs: (raw) => normalized('summarize', raw),
    execute: (args, ctx) => runWritingTool('summarizer', args as WritingSummarizeArgs, ctx),
  },
  {
    name: 'writing.translate',
    description: 'Translate text into another language while keeping formatting, numbers and names. Use for "translate this", "in French", "to Spanish". Default target is Spanish.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['writing'],
    aliases: ['translate', 'translation', 'in spanish', 'in french', 'to hindi', 'to german'],
    parameters: {
      type: 'object',
      properties: {
        text: TEXT_ARG,
        target: { type: 'string', description: 'Target language, for example Spanish, French, German, Hindi, Portuguese, Italian, Chinese (Simplified), Japanese, Arabic or English (US).' },
        register: { type: 'string', enum: ['natural_tr', 'formal_tr', 'casual_tr'], description: 'Translation register. Default natural_tr.' },
      },
      additionalProperties: false,
    },
    zod: writingTranslateSchema,
    normalizeArgs: (raw) => normalized('translate', raw),
    execute: (args, ctx) => runWritingTool('translate', args as WritingTranslateArgs, ctx),
  },
  {
    name: 'writing.detect_ai',
    description: 'Estimate how AI-like or human text sounds. Returns a short report that quotes synthetic and human phrases. Use for "is this AI text", "AI detector", "does this sound like AI".',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['writing'],
    aliases: ['ai detector', 'detect ai', 'is this ai', 'sound like ai', 'sounds like ai', 'ai check', 'ai detection'],
    parameters: {
      type: 'object',
      properties: {
        text: TEXT_ARG,
        mode: { type: 'string', enum: ['standard_scan', 'forensic', 'academic_scan'], description: 'Scan style. Default standard_scan.' },
        sensitivity: { type: 'integer', minimum: 1, maximum: 3, description: 'Detection strictness.' },
      },
      additionalProperties: false,
    },
    zod: writingDetectAiSchema,
    normalizeArgs: (raw) => normalized('detect_ai', raw),
    execute: (args, ctx) => runWritingTool('ai_detector', args as WritingDetectAiArgs, ctx),
  },
  {
    name: 'writing.plagiarism',
    description: 'Audit text for statements that need a citation or a rewrite. Lists which claims need sources and gives one clean cited rewrite in APA, MLA, Chicago, IEEE or Harvard style. Use for "plagiarism check", "check originality", "does this need citations".',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['writing'],
    aliases: ['plagiarism checker', 'check plagiarism', 'originality check', 'citation audit', 'check citations'],
    parameters: {
      type: 'object',
      properties: {
        text: TEXT_ARG,
        mode: { type: 'string', enum: ['full_orig', 'workspace', 'citations'], description: 'Check style. Default full_orig.' },
        style: { type: 'string', description: 'Citation style: APA 7, MLA 9, IEEE or Chicago.' },
      },
      additionalProperties: false,
    },
    zod: writingPlagiarismSchema,
    normalizeArgs: (raw) => normalized('plagiarism', raw),
    execute: (args, ctx) => runWritingTool('plagiarism', args as WritingPlagiarismArgs, ctx),
  },
  {
    name: 'writing.citation',
    description: 'Generate a formatted citation from source details (URL, DOI, author, year, title, publisher) in APA 7, MLA 9, Chicago, IEEE, Harvard or BibTeX. Use for "cite this", "make a citation", "APA reference".',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['writing'],
    aliases: ['citation generator', 'cite', 'make citation', 'apa citation', 'mla citation', 'bibtex', 'reference'],
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Source details such as URL, DOI, author, year, title and publisher. Leave it out to use the chat message.' },
        style: { type: 'string', enum: ['all_styles', 'apa', 'mla', 'chicago', 'ieee', 'bibtex'], description: 'Citation style. Default all_styles.' },
        sourceType: { type: 'string', description: 'Website, Journal Article, Book or Report. Default Website.' },
      },
      additionalProperties: false,
    },
    zod: writingCitationSchema,
    normalizeArgs: (raw) => normalized('citation', raw),
    execute: (args, ctx) => runWritingTool('citation', args as WritingCitationArgs, ctx),
  },
];
