/* Model-family-aware sampling profiles and streaming repetition-loop guard for WebLLM. */

export interface SamplingProfile {
  temperature: number;
  top_p: number;
  frequency_penalty: number;
  presence_penalty: number;
  repetition_penalty: number;
  disableQwenThinking: boolean;
}

export function samplingProfileForModel(
  modelId: string,
  opts: { temperature?: number; doSample?: boolean; hasTools?: boolean } = {},
): SamplingProfile {
  const id = String(modelId || '');
  const reqTemp = Number(opts.temperature);
  const doSample = Boolean(opts.doSample) && Number.isFinite(reqTemp) && reqTemp > 0.05;
  const hasTools = Boolean(opts.hasTools);

  if (hasTools) {
    return {
      temperature: 0,
      top_p: 1,
      frequency_penalty: 0.05,
      presence_penalty: 0,
      repetition_penalty: 1.02,
      disableQwenThinking: /qwen3/i.test(id),
    };
  }

  // DeepSeek-R1 distilled models loop under greedy decoding (temperature: 0) and break if enable_thinking: false is forced.
  if (/deepseek-r1/i.test(id)) {
    const t = doSample ? Math.min(0.85, Math.max(0.55, reqTemp)) : 0.6;
    return {
      temperature: t,
      top_p: 0.95,
      frequency_penalty: 0.35,
      presence_penalty: 0.25,
      repetition_penalty: 1.08,
      disableQwenThinking: false,
    };
  }

  if (/qwen3/i.test(id)) {
    return {
      temperature: doSample ? Math.min(1.0, Math.max(0.1, reqTemp)) : 0.15,
      top_p: doSample ? 0.9 : 0.95,
      frequency_penalty: 0.2,
      presence_penalty: 0.1,
      repetition_penalty: 1.05,
      disableQwenThinking: true,
    };
  }

  // Tiny / Lite models (<= 1.7B) benefit from slightly stronger repetition control.
  if (/(?:135m|360m|0\.5b|0\.6b|1\.1b|1\.5b|1\.6b|1\.7b|1b|phi-1_5)/i.test(id)) {
    return {
      temperature: doSample ? Math.min(0.95, Math.max(0.15, reqTemp)) : 0.15,
      top_p: 0.9,
      frequency_penalty: 0.28,
      presence_penalty: 0.15,
      repetition_penalty: 1.08,
      disableQwenThinking: false,
    };
  }

  // Standard & Advanced general models (3B–9B)
  return {
    temperature: doSample ? Math.min(1.1, Math.max(0.1, reqTemp)) : 0.1,
    top_p: doSample ? 0.92 : 0.95,
    frequency_penalty: 0.22,
    presence_penalty: 0.12,
    repetition_penalty: 1.05,
    disableQwenThinking: false,
  };
}

/** Detect degenerate consecutive or near-consecutive line repetition in streamed output. */
export function hasRepetitionLoop(text: string): boolean {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.trim().replace(/\s+/g, ' '))
    .filter((l) => l.length >= 20);
  if (lines.length < 3) return false;

  const last = lines[lines.length - 1]!;
  // 3 identical lines in a row
  if (lines[lines.length - 2] === last && lines[lines.length - 3] === last) return true;

  // Or same normalized line (ignoring trailing numbers/dates/citations) 4 times in last 6 lines
  const norm = (s: string): string => s.replace(/[\s\d[\]{}(),.:/-]+$/g, '').trim();
  const tail = lines.slice(-6).map(norm);
  const target = tail[tail.length - 1]!;
  if (target.length >= 20) {
    let hits = 0;
    for (const item of tail) if (item === target) hits += 1;
    if (hits >= 4) return true;
  }

  // Or excessive meta-reasoning / tag-echo loop without real answer progress
  const recent = lines.slice(-10);
  if (recent.length >= 6) {
    const metaStart = /^(?:alright[,.\s]|wait[,.\s]|okay[,.\s]|hmm[,.\s]|now focus on\b|i think (?:i can|so)\b|but wait\b|<\/?(?:think|final_answer|answer|untrusted_web_results))/i;
    let metaCount = 0;
    for (const l of recent) if (metaStart.test(l)) metaCount += 1;
    if (metaCount >= 6) return true;
  }
  return false;
}
