import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../dist/harness.test.mjs';

test('model manifests expose Lite, Standard, Advanced tiers and full metadata', () => {
  const chats = H.chatManifests();
  assert.ok(chats.length >= 6);
  const categories = new Set(chats.map((m) => m.category));
  assert.ok(categories.has('lite'));
  assert.ok(categories.has('standard'));
  assert.ok(categories.has('advanced'));

  for (const m of chats) {
    assert.ok(m.family, `${m.id} has family`);
    assert.ok(m.quantisation, `${m.id} has quantisation`);
    assert.ok(m.artifactFormat, `${m.id} has artifactFormat`);
    assert.ok(m.artifactLocation, `${m.id} has artifactLocation`);
    assert.ok(Array.isArray(m.modalities) && m.modalities.includes('text'));
    assert.ok(m.license, `${m.id} has license`);
    assert.ok(m.minRuntimeVersion, `${m.id} has minRuntimeVersion`);
    assert.ok(m.intendedUse, `${m.id} has intendedUse`);
    assert.ok(m.recommendedRequirements, `${m.id} has recommendedRequirements`);
  }

  const grouped = H.groupModelsByCategory(H.MODEL_MANIFESTS);
  const keys = grouped.map((g) => g.key);
  assert.ok(keys.includes('lite') && keys.includes('standard') && keys.includes('advanced'));
});

test('compatibility checker enforces WebGPU, RAM, storage, and browser support', () => {
  const origWorker = globalThis.Worker;
  const origCaches = globalThis.caches;
  try {
    globalThis.Worker = function FakeWorker() {};
    globalThis.caches = {};

    const highCaps = {
      hasWebGpu: true, hasF16: true, maxBufferMB: 2048, cores: 8, ramGB: 16,
      tier: 'high', vramBudgetMB: 6144,
      storageQuota: 20e9, storageUsage: 2e9, storageFree: 18e9,
      persisted: true, checkedAt: new Date().toISOString(),
    };
    const rec = H.recommendDefaultModel(H.MODEL_MANIFESTS, highCaps);
    assert.equal(rec?.id, 'Qwen2.5-3B-Instruct-q4f16_1-MLC');

    const m3b = H.getManifest('Qwen2.5-3B-Instruct-q4f16_1-MLC');
    const c3b = H.assessModelCompatibility(m3b, highCaps);
    assert.equal(c3b.verdict, 'recommended');
    assert.equal(c3b.allowed, true);

    // 2 GB RAM blocks >= 1.5B models
    const lowRamCaps = { ...highCaps, ramGB: 2, tier: 'low', vramBudgetMB: 1536 };
    const m15 = H.getManifest('onnx-community/Qwen2.5-1.5B-Instruct');
    assert.equal(H.assessModelCompatibility(m15, lowRamCaps).verdict, 'blocked');
    const m06 = H.getManifest('onnx-community/Qwen3-0.6B-ONNX');
    assert.equal(H.assessModelCompatibility(m06, lowRamCaps).allowed, true);

    // No WebGPU blocks 3B+ WebGPU-only models, allows CPU/WASM fallback and recommends fast 0.6B ONNX
    const noGpuCaps = { ...highCaps, hasWebGpu: false, hasF16: false, tier: 'low', vramBudgetMB: 1536 };
    assert.equal(H.assessModelCompatibility(m3b, noGpuCaps).verdict, 'blocked');
    assert.equal(H.assessModelCompatibility(m06, noGpuCaps).effectiveBackend, 'wasm');
    assert.equal(H.recommendDefaultModel(H.MODEL_MANIFESTS, noGpuCaps)?.id, 'onnx-community/Qwen3-0.6B-ONNX');

    // Insufficient storage blocks uncached downloads, allows cached models
    const lowDiskCaps = { ...highCaps, storageFree: 100 * 1024 * 1024 };
    assert.equal(H.assessModelCompatibility(m06, lowDiskCaps, { cached: false }).verdict, 'blocked');
    assert.equal(H.assessModelCompatibility(m06, lowDiskCaps, { cached: true }).allowed, true);

    // Missing Worker reports unsupported browser cleanly
    delete globalThis.Worker;
    const unsupported = H.checkBrowserSupport(highCaps);
    assert.equal(unsupported.supported, false);
    assert.match(unsupported.reason, /Non-AI/i);
    assert.equal(H.recommendDefaultModel(H.MODEL_MANIFESTS, highCaps), null);
  } finally {
    if (origWorker === undefined) delete globalThis.Worker;
    else globalThis.Worker = origWorker;
    if (origCaches === undefined) delete globalThis.caches;
    else globalThis.caches = origCaches;
  }
});

test('AIModelRuntime implements initialize, generate, stream, unload and getStatus', async () => {
  let state = 'idle';
  let loadedId = null;
  let desiredId = null;
  const fakeScheduler = {
    setDesiredModel: (_slot, id) => { desiredId = id; },
    load: async (_slot, opts) => { loadedId = opts.modelId; state = 'ready'; return { modelId: opts.modelId, runtime: 'webllm', device: 'webllm · webgpu', manifest: {} }; },
    generate: async (_slot, req) => {
      req.onChunk?.('Hello ');
      req.onChunk?.('world');
      return { requestId: 'r1', text: 'Hello world', stopped: false, device: 'webllm · webgpu' };
    },
    offload: async () => { loadedId = null; state = 'offloaded'; },
    getSlotState: () => ({ slot: 'chat', desiredModelId: desiredId, loadedModelId: loadedId, state, percent: 100, stage: state, device: 'webllm · webgpu', detail: '' }),
  };

  const rt = H.createSchedulerRuntime(fakeScheduler, 'chat');
  await rt.initialize('Qwen2.5-3B-Instruct-q4f16_1-MLC');
  assert.equal(rt.getStatus().state, 'ready');
  assert.equal(rt.getStatus().modelId, 'Qwen2.5-3B-Instruct-q4f16_1-MLC');

  const gen = await rt.generate([{ role: 'user', content: 'Hi' }]);
  assert.equal(gen.text, 'Hello world');

  const chunks = [];
  for await (const ch of rt.stream([{ role: 'user', content: 'Stream' }])) {
    chunks.push(ch);
  }
  assert.equal(chunks.map((c) => c.delta).join(''), 'Hello world');
  assert.equal(chunks[chunks.length - 1].done, true);

  await rt.unload();
  assert.equal(rt.getStatus().state, 'offloaded');
  assert.equal(rt.getStatus().modelId, null);
});

test('cache verification validates files, SHA-256 digests, and detects corrupt entries', async () => {
  const origCaches = globalThis.caches;
  try {
    const payload = new TextEncoder().encode('onnx-model-weights-bytes');
    const digestBuf = await crypto.subtle.digest('SHA-256', payload);
    const shaHex = Array.from(new Uint8Array(digestBuf)).map((b) => b.toString(16).padStart(2, '0')).join('');

    const store = new Map([
      ['https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX/resolve/main/onnx/model.onnx', new Response(payload, { status: 200, headers: { 'content-length': String(payload.byteLength) } })],
    ]);
    globalThis.caches = {
      keys: async () => ['transformers-cache'],
      open: async () => ({
        keys: async () => Array.from(store.keys()).map((u) => new Request(u)),
        match: async (req) => store.get(req.url)?.clone() || null,
      }),
    };

    const ok = await H.verifyModelCache('onnx-community/Qwen3-0.6B-ONNX', { 'model.onnx': shaHex });
    assert.equal(ok.ok, true);
    assert.equal(ok.files, 1);
    assert.equal(ok.verifiedBytes, payload.byteLength);

    const badHash = await H.verifyModelCache('onnx-community/Qwen3-0.6B-ONNX', { 'model.onnx': '0'.repeat(64) });
    assert.equal(badHash.ok, false);
    assert.match(badHash.reason, /Checksum mismatch/);

    store.set('https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX/resolve/main/onnx/empty.onnx', new Response(new Uint8Array(0), { status: 200 }));
    const emptyRes = await H.verifyModelCache('onnx-community/Qwen3-0.6B-ONNX');
    assert.equal(emptyRes.ok, false);
    assert.match(emptyRes.reason, /empty/);
  } finally {
    if (origCaches === undefined) delete globalThis.caches;
    else globalThis.caches = origCaches;
  }
});

test('universal tool registry exposes metadata, executes ToolRequest, and runs PDF/ZIP/Text tools', async () => {
  const reg = new H.ToolRegistry([
    ...H.CORE_TOOLS,
    ...H.PDF_EXTRA_TOOLS,
    ...H.FILE_TOOLS,
    ...H.TEXT_TOOLS,
    ...H.IMAGE_TOOLS,
    ...H.WEB_TOOLS,
  ]);

  const catalog = reg.listCatalog('local-first');
  const byName = new Map(catalog.map((c) => [c.id, c]));
  for (const name of ['pdf.split', 'pdf.extract_pages', 'pdf.rotate', 'pdf.compress', 'image_studio.batch', 'file.create_zip', 'text.transform', 'web.search']) {
    const meta = byName.get(name);
    assert.ok(meta, `catalog includes ${name}`);
    assert.ok(meta.inputSchema && meta.outputSchema);
    assert.ok(meta.validationRequirements);
    assert.equal(meta.executionLocation, name.startsWith('web.') ? 'hosted' : 'browser');
  }

  // Invalid tool & invalid schema arguments
  const fakeCtx = {
    runtime: {
      scheduler: {},
      getAttachments: () => [
        { manifest: { id: 'f1', name: 'note.txt', type: 'text/plain', size: 5, kind: 'text' }, chunks: [], file: new Blob(['hello'], { type: 'text/plain' }) },
      ],
      findAttachment: (id) => (id === 'f1' || id === 'note.txt'
        ? { manifest: { id: 'f1', name: 'note.txt', type: 'text/plain', size: 5, kind: 'text' }, chunks: [], file: new Blob(['hello'], { type: 'text/plain' }) }
        : null),
      addAttachments: () => {},
      getPrivacyMode: () => 'local-first',
      navigate: () => {},
      toast: () => {},
      registerArtifacts: () => {},
      getWorkspaceSummary: () => '',
      getCurrentModule: () => 'local-ai',
    },
    signal: new AbortController().signal,
    privacyMode: 'local-first',
    confirmed: false,
    requestId: 'req_test',
    attachments: [{ manifest: { id: 'f1', name: 'note.txt', type: 'text/plain', size: 5, kind: 'text' }, chunks: [], file: new Blob(['hello'], { type: 'text/plain' }) }],
  };

  const unknown = await reg.executeRequest({ tool: 'eval.js', arguments: {} }, fakeCtx);
  assert.equal(unknown.status, 'error');

  const badArgs = await reg.executeRequest({ tool: 'text.transform', arguments: { op: 'clean', text: 'hi', unexpected: 1 } }, fakeCtx);
  assert.equal(badArgs.status, 'error');

  // Execute text.transform
  const kw = await reg.executeRequest({ tool: 'text.transform', arguments: { op: 'extract_keywords', text: 'Browser AI runs models in WebGPU and WebAssembly cleanly.' } }, fakeCtx);
  assert.equal(kw.status, 'success');
  assert.ok(kw.data.result.keywords.includes('browser'));

  // Execute file.create_zip
  const zipRes = await reg.executeRequest({ tool: 'file.create_zip', arguments: { filename: 'bundle' } }, fakeCtx);
  assert.equal(zipRes.status, 'success');
  assert.equal(zipRes.data.artifacts[0].kind, 'zip');
  assert.equal(zipRes.data.artifacts[0].downloadName, 'bundle.zip');

  // Execute pdf.split / pdf.extract_pages / pdf.rotate / pdf.compress against mocked PDFStudioEngine
  const oldWindow = globalThis.window;
  try {
    const fakePdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const pdfAtt = { manifest: { id: 'p1', name: 'sample.pdf', type: 'application/pdf', size: 4, kind: 'pdf' }, chunks: [], file: new Blob([fakePdfBytes], { type: 'application/pdf' }) };
    const pdfCtx = { ...fakeCtx, attachments: [pdfAtt], runtime: { ...fakeCtx.runtime, findAttachment: () => pdfAtt } };
    globalThis.window = {
      PDFStudioEngine: {
        loadLibDoc: async () => ({ getPageCount: () => 4 }),
        parseGroups: () => [[0, 1], [2, 3]],
        parsePages: () => [0, 2],
        splitGroups: async () => [fakePdfBytes, fakePdfBytes],
        extract: async () => fakePdfBytes,
        rotate: async () => fakePdfBytes,
        compress: async () => new Uint8Array([0x25, 0x50]),
      },
    };
    const split = await reg.executeRequest({ tool: 'pdf.split', arguments: { attachmentId: 'p1', groups: '1-2, 3-4' } }, pdfCtx);
    assert.equal(split.status, 'success');
    assert.equal(split.data.artifacts[0].kind, 'zip');

    const ext = await reg.executeRequest({ tool: 'pdf.extract_pages', arguments: { attachmentId: 'p1', pages: '1,3' } }, pdfCtx);
    assert.equal(ext.status, 'success');
    assert.equal(ext.data.artifacts[0].kind, 'pdf');

    const rot = await reg.executeRequest({ tool: 'pdf.rotate', arguments: { attachmentId: 'p1', degrees: 90 } }, pdfCtx);
    assert.equal(rot.status, 'success');

    const cmp = await reg.executeRequest({ tool: 'pdf.compress', arguments: { attachmentId: 'p1' } }, pdfCtx);
    assert.equal(cmp.status, 'success');
  } finally {
    globalThis.window = oldWindow;
  }

  // Validate image_studio.batch schema for WebP + resize + ZIP workflow
  assert.equal(H.imageBatchSchema.safeParse({ format: 'webp', width: 1200, createZip: true }).success, true);
});

test('all chat models fit under 10GB browser limit with context headroom and Chrome Built-in AI defaults when available', () => {
  const origWorker = globalThis.Worker;
  const origCaches = globalThis.caches;
  try {
    globalThis.Worker = function FakeWorker() {};
    globalThis.caches = {};
    const chats = H.chatManifests();
    assert.ok(chats.length >= 45, `expected expanded catalogue, got ${chats.length}`);
    for (const m of chats) {
      assert.ok(m.estimatedRuntimeMemoryMB <= 8500, `${m.id} runtime memory ${m.estimatedRuntimeMemoryMB}MB exceeds 10GB headroom`);
      assert.ok(m.downloadBytes <= 6500 * 1024 * 1024, `${m.id} downloadBytes exceeds 10GB limit`);
    }

    const nano = H.getManifest('chrome-built-in-gemini-nano');
    assert.ok(nano);
    assert.equal(nano.runtime, 'builtin');
    assert.equal(nano.downloadBytes, 0);

    const highCapsNoChrome = {
      hasWebGpu: true, hasF16: true, hasBuiltInAi: false, maxBufferMB: 2048, cores: 8, ramGB: 16,
      tier: 'high', vramBudgetMB: 6144,
      storageQuota: 20e9, storageUsage: 2e9, storageFree: 18e9,
      persisted: true, checkedAt: new Date().toISOString(),
    };
    assert.equal(H.assessModelCompatibility(nano, highCapsNoChrome).verdict, 'blocked');
    assert.equal(H.recommendDefaultModel(H.MODEL_MANIFESTS, highCapsNoChrome)?.id, 'Qwen2.5-3B-Instruct-q4f16_1-MLC');

    const chromeCaps = { ...highCapsNoChrome, hasBuiltInAi: true };
    const nanoCompat = H.assessModelCompatibility(nano, chromeCaps);
    assert.equal(nanoCompat.verdict, 'recommended');
    assert.equal(nanoCompat.allowed, true);
    assert.equal(H.recommendDefaultModel(H.MODEL_MANIFESTS, chromeCaps)?.id, 'chrome-built-in-gemini-nano');
  } finally {
    if (origWorker === undefined) delete globalThis.Worker;
    else globalThis.Worker = origWorker;
    if (origCaches === undefined) delete globalThis.caches;
    else globalThis.caches = origCaches;
  }
});

test('samplingProfileForModel tunes every WebLLM model and hasRepetitionLoop catches R1-style loops', () => {
  const webllmModels = H.chatManifests().filter((m) => m.runtime === 'webllm');
  assert.ok(webllmModels.length >= 45);
  for (const m of webllmModels) {
    const p = H.samplingProfileForModel(m.id, { temperature: 0, doSample: false });
    assert.ok(p.temperature > 0, `${m.id} avoids greedy 0 temperature`);
    assert.ok(p.frequency_penalty >= 0.2, `${m.id} sets frequency_penalty`);
    assert.ok(p.repetition_penalty >= 1.05, `${m.id} sets repetition_penalty`);
  }

  const r1 = H.samplingProfileForModel('DeepSeek-R1-Distill-Qwen-7B-q4f16_1-MLC', { temperature: 0, doSample: false });
  assert.ok(r1.temperature >= 0.55);
  assert.equal(r1.disableQwenThinking, false);

  const qwen3 = H.samplingProfileForModel('Qwen3-4B-q4f16_1-MLC', { temperature: 0, doSample: false });
  assert.equal(qwen3.disableQwenThinking, true);

  const toolTurn = H.samplingProfileForModel('Qwen2.5-3B-Instruct-q4f16_1-MLC', { hasTools: true });
  assert.equal(toolTurn.temperature, 0);

  const loopText = [
    'Alright, let me parse the data from these sites.',
    'Alright, I need to parse the data from these sites, and cite them as [1], [2], [2026-12-29].',
    'Alright, I need to parse the data from these sites, and cite them as [1], [2], [1226-12-29].',
    'Alright, I need to parse the data from these sites, and cite them as [1], [2], [126-12-29].',
    'Alright, I need to parse the data from these sites, and cite them as {1}, {5}, {8}, {126-12-29}.',
  ].join('\n');
  assert.equal(H.hasRepetitionLoop(loopText), true);
  assert.equal(H.hasRepetitionLoop('Line one is unique.\nLine two is also unique.\nLine three is fine.'), false);
});
