/* Quiktools harness build script.
   Bundles TypeScript sources into plain IIFE scripts served from /harness/dist/.
   No build step is needed at runtime; this dist folder is committed. */
import { build } from 'esbuild';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, 'src');
const out = join(root, 'dist');
mkdirSync(out, { recursive: true });

const mainEntry = join(src, 'index.ts');
const workerEntries = ['llm.worker.ts', 'onnx.worker.ts', 'vision.worker.ts', 'imggen.worker.ts', 'voice.worker.ts']
  .map((name) => ({ name, path: join(src, 'workers', name) }))
  .filter((entry) => existsSync(entry.path));

const common = {
  bundle: true,
  target: ['es2022'],
  logLevel: 'warning',
  legalComments: 'none',
  sourcemap: false,
  minify: false,
  define: { 'process.env.NODE_ENV': '"production"' },
};

// Main harness (IIFE, exposes window.QuikHarness).
await build({
  ...common,
  entryPoints: [mainEntry],
  outfile: join(out, 'harness.js'),
  format: 'iife',
});

// Dedicated workers (IIFE inside worker global scope).
for (const entry of workerEntries) {
  await build({
    ...common,
    entryPoints: [entry.path],
    outfile: join(out, entry.name.replace(/\.ts$/, '.js')),
    format: 'iife',
  });
}

// Pure-logic bundle for Node tests (ESM).
const testEntry = join(src, 'test-exports.ts');
if (existsSync(testEntry)) {
  await build({
    ...common,
    entryPoints: [testEntry],
    outfile: join(out, 'harness.test.mjs'),
    format: 'esm',
    platform: 'neutral',
  });
}

console.log(`Harness built: harness.js + ${workerEntries.length} worker(s)`);
