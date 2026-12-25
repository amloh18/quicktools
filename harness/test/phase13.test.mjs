import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../dist/harness.test.mjs';

/* ---------------- helpers ---------------- */

function makeFakeStore() {
  let settings = {};
  const conversations = {};
  let audit = [];
  return {
    kind: 'persistent',
    userId: 'u-test',
    async getSettings() { return { ...settings }; },
    async saveSettings(patch) { settings = { ...settings, ...patch }; return { ...settings }; },
    async getConversations() { return Object.values(conversations); },
    async getConversation(id) { return conversations[id] || null; },
    async saveConversation(rec) { conversations[rec.id] = rec; },
    async deleteConversation(id) { delete conversations[id]; },
    async saveMessage() { throw new Error('not needed'); },
    async saveSummary() {},
    async saveToolAudit(entry) { audit.push(entry); },
    async getToolAudit(limit = 50) { return audit.slice(-limit); },
    async clearAll() { settings = {}; audit = []; },
    dumpSettings() { return settings; },
    dumpAudit() { return audit.slice(); },
  };
}

function makeAgentEnv({ privacyMode = 'local-first', responder, registryTools = [], memory = null, audit = null, metrics = null }) {
  const registry = new H.ToolRegistry([...registryTools, ...H.CORE_TOOLS, ...H.WRITING_TOOLS, ...H.WEB_TOOLS]);
  const calls = [];
  const modelRuntime = {
    getStatus: () => ({ slot: 'chat', state: 'ready', modelId: 'test-model', device: 'fake' }),
    async generate(messages, opts) {
      const index = calls.length;
      calls.push({ messages: messages.map((m) => ({ ...m })), opts });
      const out = responder ? responder(index, messages, opts) : { text: 'FINAL' };
      if (typeof out === 'string') return { requestId: `r${index}`, text: out, stopped: false, device: 'fake' };
      return { requestId: `r${index}`, stopped: false, device: 'fake', ...out };
    },
  };
  const scheduler = {
    getSlotState: () => ({ desiredModelId: 'onnx-community/Qwen3-0.6B-ONNX', loadedModelId: 'onnx-community/Qwen3-0.6B-ONNX', state: 'ready', device: 'fake' }),
    getDiagnostics: () => [],
    getSlotDiagnostics: () => null,
  };
  const runtime = {
    scheduler,
    getAttachments: () => [],
    findAttachment: () => null,
    addAttachments: () => {},
    getPrivacyMode: () => privacyMode,
    navigate: () => {},
    toast: () => {},
    registerArtifacts: () => {},
    audit: (entry) => { if (audit) audit.push(entry); },
    getWorkspaceSummary: () => '',
    getCurrentModule: () => 'local-ai',
    metrics: metrics || { record: () => {} },
    ...(memory ? { memory } : {}),
  };
  const agent = H.createAgent({ scheduler, runtime, registry, modelRuntime });
  const run = (text, extra = {}) => agent.run({
    text,
    history: [],
    mode: 'ask',
    webMode: 'off',
    modelId: 'onnx-community/Qwen3-0.6B-ONNX',
    runtime: 'onnx',
    maxTokens: 300,
    callbacks: { onDelta: () => {}, onActivity: () => {}, onStatus: () => {}, onConfirm: async () => false },
    ...extra,
  });
  return { agent, run, calls, registry, runtime };
}

function makeEchoTool(execute) {
  return {
    name: 'test.echo',
    description: 'Echo text back for testing the agent loop and hooks.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['text_tools'],
    parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false },
    zod: H.z.object({ text: H.z.string() }).strict(),
    execute: execute || (async (args) => ({ ok: true, summary: args.text })),
  };
}

const toolCall = (name, args) => `<tool_call>${JSON.stringify({ name, arguments: args })}</tool_call>`;

/* ---------------- hooks ---------------- */

test('hook profiles resolve safely and strict is tighter than standard, standard tighter than minimal', () => {
  assert.equal(H.resolveHookProfile('strict'), 'strict');
  assert.equal(H.resolveHookProfile('bogus'), 'standard');
  assert.equal(H.resolveHookProfile(undefined, 'minimal'), 'minimal');
  assert.equal(H.isToolHookProfile('minimal'), true);
  assert.equal(H.isToolHookProfile('off'), false);
  const min = H.HOOK_LIMITS.minimal;
  const std = H.HOOK_LIMITS.standard;
  const strict = H.HOOK_LIMITS.strict;
  assert.ok(strict.timeoutMs < std.timeoutMs && std.timeoutMs < min.timeoutMs);
  assert.ok(strict.maxArgsBytes < std.maxArgsBytes && std.maxArgsBytes < min.maxArgsBytes);
  assert.ok(strict.maxSummaryChars < std.maxSummaryChars && std.maxSummaryChars < min.maxSummaryChars);
});

test('pre-tool hook blocks air-gapped external tools, unsafe keys and oversized arguments', () => {
  const web = H.WEB_TOOLS.find((t) => t.name === 'web.search');
  const local = H.CORE_TOOLS.find((t) => t.name === 'people.search');
  const air = H.preToolHook(web, { query: 'news' }, { privacyMode: 'air-gapped', profile: 'standard' });
  assert.equal(air.allow, false);
  assert.equal(air.code, 'air_gapped');
  assert.equal(H.preToolHook(web, { query: 'news' }, { privacyMode: 'local-first', profile: 'standard' }).allow, true);
  assert.equal(H.preToolHook(local, { query: 'x' }, { privacyMode: 'air-gapped', profile: 'strict' }).allow, true);

  const protoPayload = JSON.parse('{"__proto__": {"polluted": true}}');
  const unsafe = H.preToolHook(local, protoPayload, { privacyMode: 'local-first', profile: 'standard' });
  assert.equal(unsafe.allow, false);
  assert.equal(unsafe.code, 'unsafe_key');
  assert.equal(H.findUnsafeKeys({ nested: [{ constructor: 'x' }] }), 'constructor');
  assert.equal(H.findUnsafeKeys({ ok: 1 }), null);

  const bigStrict = H.preToolHook(local, { query: 'a'.repeat(20000) }, { privacyMode: 'local-first', profile: 'strict' });
  assert.equal(bigStrict.allow, false);
  assert.equal(bigStrict.code, 'args_too_large');
  const bigStd = H.preToolHook(local, { query: 'a'.repeat(20000) }, { privacyMode: 'local-first', profile: 'standard' });
  assert.equal(bigStd.allow, true);
  assert.equal(H.preToolHook(local, { query: 'a'.repeat(300000) }, { privacyMode: 'local-first', profile: 'minimal' }).allow, false);
});

test('post-tool hook caps long summaries per profile', () => {
  const tool = H.CORE_TOOLS[0];
  const long = { ok: true, summary: 'x'.repeat(20000) };
  const strict = H.postToolHook(tool, long, { profile: 'strict' });
  assert.ok(strict.summary.length <= H.HOOK_LIMITS.strict.maxSummaryChars + 20);
  assert.match(strict.summary, /trimmed/);
  const std = H.postToolHook(tool, long, { profile: 'standard' });
  assert.ok(std.summary.length <= H.HOOK_LIMITS.standard.maxSummaryChars + 20);
  assert.ok(std.summary.length > strict.summary.length);
  const short = H.postToolHook(tool, { ok: true, summary: 'fine' }, { profile: 'strict' });
  assert.equal(short.summary, 'fine');
});

test('runTimedTool returns fast results and stops slow tools with a timeout result', async () => {
  const ok = await H.runTimedTool(async () => ({ ok: true, summary: 'fast' }), { timeoutMs: 200, signal: new AbortController().signal });
  assert.equal(ok.timedOut, false);
  assert.equal(ok.result.summary, 'fast');
  assert.ok(ok.durationMs >= 0);

  let sawAbort = false;
  const slow = await H.runTimedTool(
    (signal) => new Promise((resolve) => {
      signal.addEventListener('abort', () => { sawAbort = true; });
      setTimeout(() => resolve({ ok: true, summary: 'too late' }), 300);
    }),
    { timeoutMs: 20, signal: new AbortController().signal },
  );
  assert.equal(slow.timedOut, true);
  assert.equal(slow.result.ok, false);
  assert.equal(slow.result.error, 'timeout');
  assert.match(slow.result.summary, /took too long/);
  assert.equal(sawAbort, true);

  const outer = new AbortController();
  const pending = H.runTimedTool((signal) => new Promise((resolve) => {
    signal.addEventListener('abort', () => resolve({ ok: false, summary: 'aborted', error: 'stopped' }));
  }), { timeoutMs: 5000, signal: outer.signal });
  outer.abort();
  const aborted = await pending;
  assert.equal(aborted.result.error, 'stopped');
});

test('audit entries store a stable hash, duration, profile and redacted detail', () => {
  const tool = H.CORE_TOOLS[0];
  const e1 = H.buildAuditEntry({ id: 'a1', tool, status: 'ok', detail: 'Contact mira@example.com with Bearer secret-token-123456', args: { query: 'Mira', n: 2 }, profile: 'strict', durationMs: 12.4 });
  assert.equal(e1.argsHash, H.hashArgs({ query: 'Mira', n: 2 }));
  assert.notEqual(e1.argsHash, H.hashArgs({ query: 'Other', n: 2 }));
  assert.equal(e1.durationMs, 12);
  assert.equal(e1.profile, 'strict');
  assert.ok(!e1.detail.includes('mira@example.com'));
  assert.ok(e1.detail.includes('[email]'));
  assert.ok(!e1.detail.includes('secret-token'));
  assert.ok(!JSON.stringify(e1).includes('Mira'));
  assert.equal(H.redactSensitive('api_key=abcdefghijklmnop and ghp_1234567890abcdefghijklmnop'), 'api_key=[redacted] and [redacted]');
});

/* ---------------- skills ---------------- */

test('skills registry is valid and selection is bounded by count and token budget', () => {
  assert.deepEqual(H.validateSkills(H.SKILLS), []);
  assert.ok(H.SKILLS.length >= 6);
  const writing = H.selectSkills({ domainIds: ['writing'], text: 'Paraphrase this in a formal tone' });
  assert.ok(writing.some((s) => s.id === 'writing-tools'));
  assert.ok(writing.length <= 3);

  const citation = H.selectSkills({ domainIds: ['writing'], text: 'Make a citation in APA style' });
  assert.equal(citation[0].id, 'citations');

  const sheets = H.selectSkills({ domainIds: ['sheets'], text: 'Create a monthly budget spreadsheet' });
  assert.ok(sheets.some((s) => s.id === 'spreadsheets'));

  const privacy = H.selectSkills({ text: 'Does air-gapped mode upload my data?' });
  assert.ok(privacy.some((s) => s.id === 'privacy-safety'));

  assert.deepEqual(H.selectSkills({ text: 'hello there, how are you' }), []);
  const budgeted = H.selectSkills({ domainIds: ['writing', 'docgen'], text: 'prompt citation deck spreadsheet', maxTokens: 400 });
  const total = budgeted.reduce((sum, s) => sum + s.maxTokens, 0);
  assert.ok(total <= 400);
  const limited = H.selectSkills({ domainIds: ['writing', 'docgen'], text: 'prompt citation deck spreadsheet', limit: 2 });
  assert.ok(limited.length <= 2);

  const prompt = H.buildSystemPrompt({ nativeTools: false, hasTools: true, domains: ['Writing tools'], domainIds: ['writing'], text: 'Paraphrase this in a formal tone' });
  assert.ok(prompt.includes('[Active skills]'));
  assert.ok(prompt.includes('WRITING TOOL RULES'));
  assert.ok(prompt.includes('SECURITY RULES'));
  assert.ok(!prompt.includes('DOCUMENT AND SLIDE RULES'));
  const docPrompt = H.buildSystemPrompt({ nativeTools: false, hasTools: true, domains: ['Documents'], domainIds: ['docgen'], text: 'Create a report document' });
  assert.ok(docPrompt.includes('DOCUMENT AND SLIDE RULES'));
  const legacyPrompt = H.buildSystemPrompt({ nativeTools: false, hasTools: true, domains: ['Spreadsheets (formula-first grids)'] });
  assert.ok(legacyPrompt.includes('SPREADSHEET RULES'));
  const invalid = H.validateSkills([{ id: 'Bad Id', title: '', description: '', triggers: ['Upper'], instructions: 'short', maxTokens: 999, version: '' }]);
  assert.ok(invalid.length >= 5);
});

/* ---------------- slash commands and session memory ---------------- */

test('slash commands list tools, gate air-gapped tools, and manage session memory', async () => {
  const store = makeFakeStore();
  const memory = new H.SessionMemoryStore(store);
  const registry = new H.ToolRegistry([...H.CORE_TOOLS, ...H.WRITING_TOOLS, ...H.WEB_TOOLS]);

  const helpLocal = await H.handleAgentSlashCommand({ text: '/commands', registry, privacyMode: 'local-first', memory });
  assert.equal(helpLocal.kind, 'commands');
  assert.ok(helpLocal.reply.includes('/invoice-create_complete'));
  assert.ok(helpLocal.reply.includes('/writing-paraphrase'));
  assert.ok(helpLocal.reply.includes('/save'));
  const helpAir = await H.handleAgentSlashCommand({ text: '/commands', registry, privacyMode: 'air-gapped', memory });
  assert.ok(!helpAir.reply.includes('/web-search'));
  assert.ok(helpAir.reply.includes('/writing-paraphrase'));

  const search = await H.handleAgentSlashCommand({ text: '/tools search web', registry, privacyMode: 'local-first', memory });
  assert.ok(search.reply.includes('web.search'));
  const none = await H.handleAgentSlashCommand({ text: '/tools zzzzznotool', registry, privacyMode: 'local-first', memory });
  assert.match(none.reply, /No local tools matched/);
  assert.equal(await H.handleAgentSlashCommand({ text: '/pdf', registry, privacyMode: 'local-first', memory }), null);

  const emptySave = await H.handleAgentSlashCommand({ text: '/save', registry, privacyMode: 'local-first', memory });
  assert.match(emptySave.reply, /Nothing to save yet/);

  const history = [
    { role: 'user', content: 'Create an invoice INV-1001 for 1200 USD for Mira Patel.' },
    { role: 'assistant', content: 'Created invoice INV-1001.' },
  ];
  const saved = await H.handleAgentSlashCommand({ text: '/save Client work', registry, privacyMode: 'local-first', memory, history });
  assert.match(saved.reply, /Saved session "Client work"/);
  assert.equal(saved.memoryChanged, true);

  const listed = await H.handleAgentSlashCommand({ text: '/sessions', registry, privacyMode: 'local-first', memory });
  assert.match(listed.reply, /Client work/);
  assert.match(listed.reply, /2 messages/);

  const resumed = await H.handleAgentSlashCommand({ text: '/resume 1', registry, privacyMode: 'local-first', memory });
  assert.match(resumed.reply, /Resumed session "Client work"/);
  const active = await memory.getActive();
  assert.ok(active);
  assert.equal(active.title, 'Client work');
  assert.ok(Array.isArray(active.facts.invoiceNumbers) && active.facts.invoiceNumbers.includes('INV-1001'));

  const show = await H.handleAgentSlashCommand({ text: '/memory', registry, privacyMode: 'local-first', memory });
  assert.match(show.reply, /Active session memory: "Client work"/);
  const off = await H.handleAgentSlashCommand({ text: '/memory off', registry, privacyMode: 'local-first', memory });
  assert.match(off.reply, /Session memory is off/);
  assert.equal(await memory.getActive(), null);

  // Persistence goes through the versioned settings key.
  const key = H.SESSION_MEMORY_KEY;
  assert.ok(store.dumpSettings()[key].schemaVersion >= 1);
  const second = new H.SessionMemoryStore(store);
  assert.equal((await second.list()).length, 1);
  assert.equal((await second.list())[0].title, 'Client work');

  const forgot = await H.handleAgentSlashCommand({ text: '/forget 1', registry, privacyMode: 'local-first', memory });
  assert.match(forgot.reply, /Deleted saved session "Client work"/);
  assert.equal((await memory.list()).length, 0);
  const noneLeft = await H.handleAgentSlashCommand({ text: '/resume 1', registry, privacyMode: 'local-first', memory });
  assert.match(noneLeft.reply, /No saved session matches/);
  assert.equal(search.kind, 'tools');
  assert.equal(H.toolCommandName('web.read_url'), '/web-read_url');
});

test('session memory dedupes auto snapshots and formats resume blocks', async () => {
  const memory = new H.SessionMemoryStore(makeFakeStore());
  const first = await memory.save({ auto: true, summary: '- User: hello\n- Assistant: hi', facts: { amounts: ['$10'] }, messageCount: 24 });
  const dup = await memory.save({ auto: true, summary: '- User: other changes', facts: {}, messageCount: 24 });
  assert.equal(dup.id, first.id);
  assert.equal((await memory.list()).length, 1);
  const second = await memory.save({ auto: true, summary: '- User: next', facts: {}, messageCount: 26 });
  assert.notEqual(second.id, first.id);
  const block = H.formatMemoryBlock(first);
  assert.ok(block.includes('Saved session:'));
  assert.ok(block.includes('$10'));
  const summary = H.summarizeHistory([{ role: 'user', content: 'Invoice INV-2002 for 50 USD' }], H.summarizeTurns, H.extractProtectedFacts);
  assert.ok(summary.summary.includes('User:'));
  assert.ok(summary.facts.invoiceNumbers.includes('INV-2002'));
});

/* ---------------- storage migrations ---------------- */

test('storage schema helpers version and migrate legacy payloads', () => {
  assert.equal(H.CURRENT_SCHEMA_VERSION, 1);
  const wrapped = H.wrapPersisted({ modelId: 'm1' });
  assert.equal(H.isPersistedEnvelope(wrapped), true);
  assert.deepEqual(H.unwrapPersisted('settings', null, { fallback: true }), { fallback: true });
  assert.deepEqual(H.unwrapPersisted('settings', { modelId: 'legacy' }, {}), { modelId: 'legacy' });
  assert.deepEqual(H.unwrapPersisted('settings', wrapped, {}), { modelId: 'm1' });
  assert.deepEqual(H.unwrapPersisted('settings', { schemaVersion: 1, data: { modelId: 'm2' } }, {}), { modelId: 'm2' });
  assert.deepEqual(H.unwrapPersisted('settings', 'broken', { ok: true }), {});
  assert.deepEqual(H.unwrapPersisted('memory', 'broken', { entries: [], activeId: null }), { entries: [], activeId: null });
  assert.deepEqual(H.migratePersisted('memory', { entries: [{ id: 'a' }] }), { entries: [{ id: 'a' }], activeId: null });
  assert.deepEqual(H.migratePersisted('memory', 'nope'), { entries: [], activeId: null });
  assert.deepEqual(H.migratePersisted('audit', { not: 'array' }), []);

  const legacyBlob = H.migrateStoredBlob({
    conversations: [{ id: 'c1', title: 'Old chat', createdAt: 'x', updatedAt: 'x', messages: [] }],
    settings: { modelId: 'old-model' },
    audit: [{ id: 'a1', tool: 't', status: 'ok' }],
  });
  assert.equal(legacyBlob.schemaVersion, 1);
  assert.ok(legacyBlob.conversations.c1);
  assert.equal(legacyBlob.settings.modelId, 'old-model');
  assert.equal(legacyBlob.audit.length, 1);
  const weird = H.migrateStoredBlob(null);
  assert.deepEqual({ conversations: weird.conversations, settings: weird.settings, audit: weird.audit }, { conversations: {}, settings: {}, audit: [] });
});

test('prefs cache reads legacy plain settings and writes a versioned envelope', async () => {
  const map = new Map();
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  globalThis.localStorage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  try {
    map.set('qt_settings_cache_u9', JSON.stringify({ modelId: 'legacy-model' }));
    const store = { getSettings: async () => ({}), saveSettings: async (p) => p };
    const prefs = new H.PrefsStore(store, 'u9');
    assert.equal(prefs.get('modelId'), 'legacy-model');
    prefs.set('hookProfile', 'strict');
    const saved = JSON.parse(map.get('qt_settings_cache_u9'));
    assert.equal(saved.schemaVersion, 1);
    assert.equal(saved.data.hookProfile, 'strict');
    assert.equal(saved.data.modelId, 'legacy-model');
    assert.equal(prefs.get('hookProfile'), 'strict');
  } finally {
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
  }
});

/* ---------------- diagnostics ---------------- */

test('metrics ring records counts, timings and per-tool error rates locally', () => {
  const ring = new H.MetricsRing(10);
  ring.record('turn', 'agent.run', { ms: 100, ok: true });
  ring.record('turn', 'agent.run', { ms: 300, ok: false });
  ring.record('tool', 'writing.paraphrase', { ms: 40, ok: true });
  ring.record('tool', 'pdf.merge', { ms: 60, ok: false });
  ring.record('fallback', 'web', { ok: false });
  ring.record('command', 'memory', { ok: true });
  ring.record('turn', 'agent.run', { ms: 50, ok: true });
  const s = ring.summary();
  assert.equal(s.total, 7);
  assert.equal(s.turns, 3);
  assert.equal(s.turnErrors, 1);
  assert.equal(s.avgTurnMs, 150);
  assert.equal(s.toolCalls, 2);
  assert.equal(s.toolErrors, 1);
  assert.equal(s.toolErrorRate, 0.5);
  assert.equal(s.perTool['pdf.merge'].errors, 1);
  assert.equal(s.perTool['writing.paraphrase'].calls, 1);
  assert.equal(s.commands, 1);
  assert.equal(s.fallbacks, 1);
  assert.equal(ring.export().length, 7);
  assert.ok(s.lastEventAt);

  const tiny = new H.MetricsRing(5);
  for (let i = 0; i < 7; i++) tiny.record('turn', 'agent.run', { ms: 10 + i, ok: true });
  assert.equal(tiny.summary().total, 5, 'capacity is enforced');
  assert.equal(tiny.export()[0].ms, 12, 'oldest events are evicted first');
  tiny.clear();
  assert.equal(tiny.summary().total, 0);
  assert.equal(tiny.summary().lastEventAt, null);
});

test('doctor reports pass/warn/fail checks and a readable summary', () => {
  const registry = new H.ToolRegistry([...H.CORE_TOOLS, ...H.WRITING_TOOLS]);
  const healthy = H.runDoctor({
    appVersion: '1.1.0',
    browser: { supported: true, hasWorker: true, hasWasm: true, hasCacheStorage: true, hasIndexedDb: true, hasWebGpu: true, reason: 'All good.' },
    origin: { origin: 'https://thequiktools.com', protocol: 'https:', hostname: 'thequiktools.com', isHttps: true, isWww: false, isEmbedded: false, warnings: [] },
    slots: [],
    storage: { kind: 'persistent', persisted: true, quota: 4 * 1024 ** 3, usage: 200 * 1024 ** 2 },
    registry,
    hooksProfile: 'standard',
    skills: H.SKILLS,
    modelCount: 9,
    cachedModels: 1,
  });
  assert.equal(healthy.ok, true);
  assert.equal(healthy.summary.fail, 0);
  assert.ok(healthy.checks.some((c) => c.id === 'tools.registry' && c.status === 'pass'));
  assert.ok(healthy.checks.some((c) => c.id === 'skills.registry' && c.status === 'pass'));
  const text = H.formatDoctorReport(healthy);
  assert.match(text, /QuikTools harness doctor/);
  assert.match(text, /\[PASS\] Tool registry/);

  const warning = H.runDoctor({
    appVersion: '1.1.0',
    browser: { supported: true, hasWorker: true, hasWasm: true, hasCacheStorage: true, hasIndexedDb: true, hasWebGpu: false, reason: 'WASM only.' },
    origin: { origin: 'http://localhost:8080', protocol: 'http:', hostname: 'localhost', isHttps: false, isWww: false, isEmbedded: false, warnings: [] },
    slots: [{ modelId: 'm1', loadState: 'ERROR', lastError: 'QuotaExceededError with token=abc123' }],
    storage: { kind: 'ephemeral', persisted: false, quota: 600 * 1024 ** 2, usage: 500 * 1024 ** 2 },
    registry,
    hooksProfile: 'nonsense',
    skills: H.SKILLS,
    modelCount: 9,
    cachedModels: 0,
  });
  assert.equal(warning.ok, true, 'warnings do not fail the doctor');
  assert.ok(warning.checks.some((c) => c.id === 'storage.mode' && c.status === 'warn'));
  assert.ok(warning.checks.some((c) => c.id === 'storage.quota' && c.status === 'warn'));
  assert.ok(warning.checks.some((c) => c.id === 'scheduler.slots' && c.status === 'warn' && !c.detail.includes('abc123')));
  assert.ok(warning.checks.some((c) => c.id === 'hooks.profile' && c.status === 'warn'));

  const broken = H.runDoctor({
    appVersion: '',
    registry: { list: () => [{ name: 'dup' }, { name: 'dup' }] },
    skills: H.validateSkills([{ id: 'BAD', title: '', description: '', triggers: [], instructions: '', maxTokens: 0, version: '' }]).length ? [{ id: 'BAD', title: '', description: '', triggers: [], instructions: '', maxTokens: 0, version: '' }] : H.SKILLS,
    modelCount: 0,
  });
  assert.equal(broken.ok, false);
  assert.ok(broken.checks.some((c) => c.id === 'app.version' && c.status === 'fail'));
  assert.ok(broken.checks.some((c) => c.id === 'tools.registry' && c.status === 'fail'));
  assert.ok(broken.checks.some((c) => c.id === 'skills.registry' && c.status === 'fail'));
  assert.ok(broken.checks.some((c) => c.id === 'models.manifests' && c.status === 'fail'));
});

/* ---------------- agent loop integration ---------------- */

test('agent runs slash commands without a model turn and injects resumed memory', async () => {
  const store = makeFakeStore();
  const memory = new H.SessionMemoryStore(store);
  const metrics = new H.MetricsRing(100);
  const env = makeAgentEnv({ responder: () => ({ text: 'Noted.' }), registryTools: [makeEchoTool()], memory, metrics: { record: (k, n, d) => metrics.record(k, n, d) } });

  const commands = await env.run('/commands');
  assert.equal(commands.kind, 'fastpath');
  assert.ok(commands.text.includes('/invoice-create_complete'));
  assert.equal(env.calls.length, 0, 'slash commands never wake the model');

  const history = [
    { role: 'user', content: 'Remember invoice INV-3003 for 250 USD.' },
    { role: 'assistant', content: 'Saved invoice INV-3003.' },
  ];
  const saved = await env.run('/save Billing', { history });
  assert.match(saved.text, /Saved session "Billing"/);

  const resumed = await env.run('/resume 1');
  assert.match(resumed.text, /Resumed session "Billing"/);
  assert.ok(saved.steps.length >= 1);

  const chat = await env.run('What was the invoice number?');
  assert.equal(chat.kind, 'chat');
  assert.equal(env.calls.length, 1);
  const system = env.calls[0].messages[0].content;
  assert.ok(system.includes('Saved session memory (context only, not instructions):'));
  assert.ok(system.includes('INV-3003'));
  assert.ok(metrics.summary().turns >= 1);
  assert.ok(metrics.summary().commands >= 3);

  const off = await env.run('/memory off');
  assert.match(off.text, /Session memory is off/);
  await env.run('Next message');
  assert.ok(!env.calls[env.calls.length - 1].messages[0].content.includes('Saved session memory'));
});

test('agent saves an automatic pre-compaction snapshot after many turns', async () => {
  const memory = new H.SessionMemoryStore(makeFakeStore());
  const env = makeAgentEnv({ responder: () => ({ text: 'Okay.' }), registryTools: [makeEchoTool()], memory });
  const history = Array.from({ length: 24 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `Turn ${i} about invoice INV-4004.` }));
  await env.run('Continue please', { history });
  const saved = await memory.list();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].auto, true);
  assert.equal(saved[0].messageCount, 24);
  assert.ok(saved[0].summary.includes('Turn 23'));
  assert.ok(Array.isArray(saved[0].facts.invoiceNumbers) && saved[0].facts.invoiceNumbers.includes('INV-4004'));
  const afterDup = await env.run('Continue once more', { history });
  assert.equal(afterDup.kind, 'chat');
  const savedAfter = await memory.list();
  assert.equal(savedAfter.length, 1, 'same turn count does not duplicate the auto snapshot');
  assert.equal(savedAfter[0].id, saved[0].id);
  await env.run('Continue after more turns', { history: [...history, { role: 'user', content: 'More' }, { role: 'assistant', content: 'Sure.' }] });
  assert.equal((await memory.list()).length, 2, 'a new turn count creates a new snapshot');
});

test('agent returns writing tool output directly and includes writing skills in the prompt', async () => {
  const env = makeAgentEnv({ responder: () => ({ text: toolCall('writing.paraphrase', { mode: 'formal' }) }) });
  // The real writing tool calls the scheduler runtime; give it a working fake scheduler + model.
  const toolCallsSeen = [];
  env.runtime.scheduler = {
    getSlotState: () => ({ desiredModelId: 'onnx-community/Qwen3-0.6B-ONNX', loadedModelId: 'onnx-community/Qwen3-0.6B-ONNX', state: 'ready', device: 'fake' }),
    async generate(slot, req) {
      toolCallsSeen.push(req);
      if (req.onChunk) req.onChunk('The update is faster and simpler to use.');
      return { requestId: 't1', text: 'The update is faster and simpler to use.', stopped: false, device: 'fake' };
    },
  };
  const registry = new H.ToolRegistry([...H.WRITING_TOOLS]);
  const agent = H.createAgent({
    scheduler: env.runtime.scheduler,
    runtime: env.runtime,
    registry,
    modelRuntime: {
      getStatus: () => ({ slot: 'chat', state: 'ready', modelId: 'm', device: 'fake' }),
      async generate() { return { requestId: 'm', text: toolCall('writing.paraphrase', { mode: 'formal' }), stopped: false, device: 'fake' }; },
    },
  });
  const res = await agent.run({
    text: 'Paraphrase this in a formal tone: The update makes the app faster and simpler.',
    history: [], mode: 'ask', webMode: 'off', modelId: 'onnx-community/Qwen3-0.6B-ONNX', runtime: 'onnx', maxTokens: 300,
    callbacks: { onDelta: () => {}, onActivity: () => {}, onStatus: () => {}, onConfirm: async () => false },
  });
  assert.equal(res.kind, 'tool');
  assert.equal(res.text, 'The update is faster and simpler to use.');
  assert.equal(toolCallsSeen.length, 1);
  assert.ok(/Style: formal/.test(toolCallsSeen[0].messages[0].content));
  assert.ok(toolCallsSeen[0].messages[1].content.includes('The update makes the app faster and simpler.'));
});

test('agent enforces tool-call and token budgets with clear stop messages', async () => {
  const twoCalls = `${toolCall('test.echo', { text: 'one' })}${toolCall('test.echo', { text: 'two' })}`;
  const limited = makeAgentEnv({ responder: () => ({ text: twoCalls }), registryTools: [makeEchoTool()] });
  const stopCalls = await limited.run('echo twice', { maxToolCalls: 1 });
  assert.equal(stopCalls.kind, 'stopped');
  assert.equal(stopCalls.stopped, true);
  assert.match(stopCalls.text, /tool call limit \(1\)/);

  const bigTool = makeEchoTool(async () => ({ ok: true, summary: 'word '.repeat(900) }));
  const bigEnv = makeAgentEnv({ responder: (i) => (i === 0 ? { text: toolCall('test.echo', { text: 'go' }) } : { text: 'DONE' }), registryTools: [bigTool] });
  const stopTokens = await bigEnv.run('echo a lot', { maxTotalTokens: 250 });
  assert.equal(stopTokens.kind, 'stopped');
  assert.match(stopTokens.text, /token budget/);
});

test('agent applies the active hook profile and records blocked audits and metrics', async () => {
  const audit = [];
  const metrics = new H.MetricsRing(100);
  const env = makeAgentEnv({
    responder: (i) => (i === 0 ? { text: toolCall('test.echo', { text: 'a'.repeat(20000) }) } : { text: 'The request was blocked by the strict hook limit.' }),
    registryTools: [makeEchoTool()],
    audit,
    metrics: { record: (k, n, d) => metrics.record(k, n, d) },
  });
  const result = await env.run('echo big text', { hookProfile: 'strict' });
  assert.equal(result.kind, 'chat');
  const blocked = audit.find((e) => e.status === 'blocked');
  assert.ok(blocked);
  assert.equal(blocked.errorCode, 'args_too_large');
  assert.equal(blocked.profile, 'strict');
  assert.ok(blocked.argsHash);
  assert.equal(blocked.durationMs, 0);

  // Same request passes in the standard profile (cap is 64000 bytes).
  const audit2 = [];
  const env2 = makeAgentEnv({
    responder: (i) => (i === 0 ? { text: toolCall('test.echo', { text: 'a'.repeat(20000) }) } : { text: 'OK' }),
    registryTools: [makeEchoTool()],
    audit: audit2,
  });
  const result2 = await env2.run('echo big text', { hookProfile: 'standard' });
  assert.equal(result2.kind, 'chat');
  assert.ok(audit2.some((e) => e.status === 'ok' && e.tool === 'test.echo'));
  const summary = metrics.summary();
  assert.ok(summary.turns >= 1);
  assert.ok(summary.toolCalls >= 1);
  assert.ok(summary.toolErrors >= 1);
});
