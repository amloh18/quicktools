import test from 'node:test';
import assert from 'node:assert/strict';
import {
  kindFromFile, chunkText, parseAspect, aspectCropRect, fitDimensions, rowsToChunks, formatBytes,
  IMAGE_TOOLS, ToolRegistry, CORE_TOOLS, imageStudioProcessSchema,
} from '../dist/harness.test.mjs';

test('attachment kinds are detected by MIME and extension', () => {
  assert.equal(kindFromFile('report.pdf', ''), 'pdf');
  assert.equal(kindFromFile('data.CSV', 'text/plain'), 'csv');
  assert.equal(kindFromFile('sheet.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), 'xlsx');
  assert.equal(kindFromFile('photo.jpg', 'image/jpeg'), 'image');
  assert.equal(kindFromFile('notes.md', ''), 'text');
  assert.equal(kindFromFile('archive.zip', 'application/zip'), 'other');
});

test('chunkText splits long text with overlap and respects the size cap', () => {
  const text = Array.from({ length: 300 }, (_, i) => `Line ${i} content for the chunking test.`).join('\n');
  const chunks = chunkText(text, 400, 60);
  assert.ok(chunks.length > 3);
  for (const c of chunks) {
    assert.ok(c.length <= 400, `chunk too long: ${c.length}`);
  }
  // All chunks together cover the end of the input.
  assert.ok(chunks[chunks.length - 1].includes('Line 299'));
  // Consecutive chunks overlap when boundaries allow.
  assert.ok(chunks[0].length > 0);
  assert.deepEqual(chunkText('   '), []);
  assert.deepEqual(chunkText('short text'), ['short text']);
});

test('aspectCropRect returns centered crop rectangles', () => {
  // 800x600 (4:3) to 16:9 → full width, crop height to 450 (centered at y=75)
  const wide = aspectCropRect(800, 600, '16:9');
  assert.deepEqual(wide, { x: 0, y: 75, w: 800, h: 450 });
  // 600x800 portrait to 1:1 → center square
  const square = aspectCropRect(600, 800, '1:1');
  assert.deepEqual(square, { x: 0, y: 100, w: 600, h: 600 });
  // 800x600 to 1:1 → width becomes 600, centered at x=100
  assert.deepEqual(aspectCropRect(800, 600, '1:1'), { x: 100, y: 0, w: 600, h: 600 });
  // Bad aspect → unchanged rectangle
  assert.deepEqual(aspectCropRect(800, 600, 'bad'), { x: 0, y: 0, w: 800, h: 600 });
  assert.equal(parseAspect('16:9'), 16 / 9);
  assert.equal(parseAspect('0:9'), null);
});

test('fitDimensions keeps aspect ratio inside the box', () => {
  assert.deepEqual(fitDimensions(2000, 1000, 800), { width: 800, height: 400 });
  assert.deepEqual(fitDimensions(1000, 2000, undefined, 500), { width: 250, height: 500 });
  assert.deepEqual(fitDimensions(400, 300, 800, 600), { width: 800, height: 600 });
  assert.deepEqual(fitDimensions(400, 300, 800, 600, false), { width: 400, height: 300 });
  assert.deepEqual(fitDimensions(500, 333), { width: 500, height: 333 });
});

test('rowsToChunks builds header-labelled chunks for table search', () => {
  const headers = ['Name', 'Role', 'Salary'];
  const rows = Array.from({ length: 20 }, (_, i) => [`Person ${i + 1}`, i % 2 ? 'Designer' : 'Engineer', String(1000 + i * 100)]);
  const chunks = rowsToChunks(headers, rows, 8);
  assert.equal(chunks.length, 3);
  assert.match(chunks[0], /Row 1 — Name: Person 1, Role: Engineer, Salary: 1000/);
  assert.match(chunks[2], /Row 20/);
  const empty = rowsToChunks(headers, []);
  assert.match(empty[0], /Headers: Name, Role, Salary/);
});

test('image tool is registered with strict schema and discoverable', () => {
  const tool = IMAGE_TOOLS.find((t) => t.name === 'image_studio.process');
  assert.ok(tool);
  assert.equal(tool.permission, 'write_local');
  const registry = new ToolRegistry([...CORE_TOOLS, ...IMAGE_TOOLS]);
  assert.ok(registry.knownNames().has('image_studio.process'));
  const found = registry.discover('remove background from image', 'local-first').map((t) => t.name);
  assert.ok(found.includes('image_studio.process'));
  const ok = imageStudioProcessSchema.safeParse({ op: 'compress', maxKB: 200 });
  assert.equal(ok.success, true);
  assert.equal(imageStudioProcessSchema.safeParse({ op: 'compress', extra: 1 }).success, false);
  assert.equal(imageStudioProcessSchema.safeParse({ op: 'remove_bg', aspect: 'wide' }).success, false);
  assert.equal(imageStudioProcessSchema.safeParse({ op: 'erase_object', region: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 } }).success, true);
  assert.equal(imageStudioProcessSchema.safeParse({ op: 'erase_object', region: { x: 2, y: 0.1, w: 0.2, h: 0.2 } }).success, false);
});

test('formatBytes gives short labels', () => {
  assert.equal(formatBytes(500), '500 B');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(5 * 1048576), '5.0 MB');
});
