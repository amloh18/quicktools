import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IMAGEGEN_TOOLS, IMAGEGEN_MODEL_ID, imageGenCreateSchema, ToolRegistry, CORE_TOOLS, IMAGE_TOOLS, WEB_TOOLS,
  slotPillText, storageBarPercent, modelRowState,
} from '../dist/harness.test.mjs';

const manifest = (task, id) => ({ id, displayName: id, task, runtime: 'transformers', downloadBytes: 100, estimatedRuntimeMemoryMB: 512 });
const snap = (slot, state, extra = {}) => ({ slot, desiredModelId: null, loadedModelId: null, state, percent: 0, stage: '', device: '', detail: '', ...extra });

test('image_gen.create is registered as experimental, local, and strict', () => {
  const tool = IMAGEGEN_TOOLS.find((t) => t.name === 'image_gen.create');
  assert.ok(tool);
  assert.equal(tool.experimental, true);
  assert.equal(tool.permission, 'write_local');
  assert.equal(IMAGEGEN_MODEL_ID, 'Xenova/sd-turbo');
  const registry = new ToolRegistry([...CORE_TOOLS, ...IMAGE_TOOLS, ...WEB_TOOLS, ...IMAGEGEN_TOOLS]);
  assert.ok(registry.knownNames().has('image_gen.create'));
  const found = registry.discover('generate an image of a mountain', 'local-first').map((t) => t.name);
  assert.ok(found.includes('image_gen.create'));
  assert.equal(imageGenCreateSchema.safeParse({ prompt: 'a red fox in snow' }).success, true);
  assert.equal(imageGenCreateSchema.safeParse({ prompt: 'ab' }).success, false);
  assert.equal(imageGenCreateSchema.safeParse({ prompt: 'valid prompt', width: 500 }).success, false); // not a multiple of 8
  assert.equal(imageGenCreateSchema.safeParse({ prompt: 'valid prompt', extra: true }).success, false);
  assert.equal(registry.specsFor(['image_gen.create'], 'air-gapped').schemas.length, 1); // local tool, stays visible
});

test('image_gen.create blocks uncached model in Air-gapped without network', async () => {
  const tool = IMAGEGEN_TOOLS.find((t) => t.name === 'image_gen.create');
  const ctx = {
    privacyMode: 'air-gapped',
    confirmed: true,
    signal: new AbortController().signal,
    attachments: [],
    runtime: { scheduler: { isCached: async () => false } },
  };
  const res = await tool.execute({ prompt: 'a red fox in snow' }, ctx);
  assert.equal(res.ok, false);
  assert.match(res.summary, /Air-gapped/);
});

test('image_gen.create asks for experimental confirmation before any GPU work', async () => {
  const tool = IMAGEGEN_TOOLS.find((t) => t.name === 'image_gen.create');
  let prepared = false;
  const ctx = {
    privacyMode: 'local-first',
    confirmed: false,
    signal: new AbortController().signal,
    attachments: [],
    runtime: { scheduler: { isCached: async () => true, prepareExclusiveSlot: async () => { prepared = true; } } },
  };
  const res = await tool.execute({ prompt: 'a red fox in snow' }, ctx);
  assert.equal(res.ok, false);
  assert.ok(res.needsConfirmation);
  assert.match(res.needsConfirmation.title, /Experimental/);
  assert.match(res.needsConfirmation.message, /GPU/);
  assert.equal(prepared, false);
});

test('runtime pill text picks the most active slot', () => {
  assert.equal(slotPillText([snap('chat', 'idle'), snap('vision', 'idle'), snap('imggen', 'idle')]).text, 'Idle');
  assert.equal(slotPillText([snap('chat', 'offloaded')]).text, 'Offloaded');
  assert.equal(slotPillText([snap('chat', 'ready', { loadedModelId: 'm' })]).text, 'Ready');
  assert.equal(slotPillText([snap('chat', 'ready'), snap('chat', 'running')]).text, 'Running');
  assert.equal(slotPillText([snap('imggen', 'running')]).text, 'Generating image');
  assert.equal(slotPillText([snap('vision', 'running')]).text, 'Running vision');
  const loading = slotPillText([snap('chat', 'loading', { percent: 42 })]);
  assert.equal(loading.text, 'Loading 42%');
  assert.equal(loading.state, 'loading');
  assert.equal(slotPillText([snap('chat', 'recovering')]).text, 'Recovering');
  assert.equal(slotPillText([snap('chat', 'failed')]).text, 'Error');
  assert.equal(slotPillText([snap('chat', 'ready'), snap('imggen', 'loading', { percent: 10 })]).state, 'loading');
});

test('storage bar percent is clamped and safe', () => {
  assert.equal(storageBarPercent(50, 100), 50);
  assert.equal(storageBarPercent(0, 0), 0);
  assert.equal(storageBarPercent(500, 100), 100);
  assert.equal(storageBarPercent(-5, 100), 0);
});

test('modelRowState reports cached bytes and loaded slot', () => {
  const m = manifest('image_gen', 'Xenova/sd-turbo');
  const idle = modelRowState(m, {}, [snap('imggen', 'idle')]);
  assert.equal(idle.cached, false);
  assert.equal(idle.loaded, false);
  const cached = modelRowState(m, { 'Xenova/sd-turbo': 2200 * 1048576 }, [snap('imggen', 'ready', { loadedModelId: 'Xenova/sd-turbo', desiredModelId: 'Xenova/sd-turbo' })]);
  assert.equal(cached.cached, true);
  assert.equal(cached.loaded, true);
  assert.equal(cached.loadedSlot, 'imggen');
  assert.equal(cached.taskLabel, 'Image generation');
  const chat = manifest('chat', 'Qwen3-1.7B-q4f16_1-MLC');
  assert.equal(modelRowState(chat, {}, [snap('chat', 'idle', { desiredModelId: chat.id })]).loaded, false);
  assert.equal(modelRowState(chat, {}, [snap('chat', 'ready', { loadedModelId: chat.id })]).loaded, true);
});
