#!/usr/bin/env node
/* Validator: scan tracked text files for secrets and personal filesystem paths.
   Prints masked matches only. Fails with exit code 1 when a real match is found. */
import { readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function listFiles() {
  try {
    return execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
      .split('\0')
      .filter(Boolean);
  } catch {
    return [];
  }
}

const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.json', '.md', '.yml', '.yaml', '.html', '.css', '.conf', '.sql', '.txt', '.sh', '.py', '.example', '.prisma', '.toml', '.xml', '.svg']);
const SKIP_PREFIXES = ['node_modules/', 'vendor/', 'harness/vendor/', 'harness/dist/', '.git/', '.freebuff/', '.cloud-attachments/'];
const PLACEHOLDER_RE = /(change[-_]?me|replace[-_]|your[_-]|example|placeholder|<[^>]+>|x{4,}|0{6,}|test[-_]?only|dummy|sample)/i;

const RULES = [
  { id: 'private-key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/ },
  { id: 'aws-key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
  { id: 'openai-key', re: /\bsk-(?:proj-|svcacct-|ant-)?[A-Za-z0-9_-]{24,}\b/ },
  { id: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
  { id: 'generic-secret', re: /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token)\s*[:=]\s*['"`]([A-Za-z0-9+/=_.-]{16,})['"`]/i, valueGroup: 1 },
  { id: 'personal-path', re: /(?:\/Users\/[A-Za-z0-9._-]+\/|[A-Za-z]:\\\\?Users\\\\?[A-Za-z0-9._-]+)/ },
];

function mask(value) {
  const s = String(value || '');
  if (s.length <= 8) return '***';
  return `${s.slice(0, 3)}…${s.slice(-2)} (${s.length} chars)`;
}

function isText(file) {
  if (file === '.env.example') return true;
  return TEXT_EXT.has(extname(file).toLowerCase());
}

function isSkipped(file) {
  if (file === '.env') return true;
  if (file.endsWith('.png') || file.endsWith('.jpg') || file.endsWith('.jpeg') || file.endsWith('.webp') || file.endsWith('.ico') || file.endsWith('.woff2')) return true;
  return SKIP_PREFIXES.some((p) => file.startsWith(p));
}

const files = listFiles().filter((f) => isText(f) && !isSkipped(f));
const findings = [];

for (const file of files) {
  const abs = join(root, file);
  let text = '';
  try {
    if (statSync(abs).size > 2 * 1024 * 1024) continue;
    text = readFileSync(abs, 'utf8');
  } catch {
    continue;
  }
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes('qt-secret-ok')) continue;
    for (const rule of RULES) {
      const m = rule.re.exec(line);
      if (!m) continue;
      const value = rule.valueGroup ? m[rule.valueGroup] : m[0];
      if (rule.id === 'generic-secret' && PLACEHOLDER_RE.test(value)) continue;
      if (rule.id === 'personal-path' && /Users\\?\/?your|Users\\?\/?YOUR/.test(m[0])) continue;
      findings.push({ file, line: i + 1, rule: rule.id, sample: mask(m[0]) });
    }
  }
}

if (findings.length) {
  for (const f of findings) console.error(`secret ${f.file}:${f.line} [${f.rule}] ${f.sample}`);
  console.error(`\nSecret scan failed: ${findings.length} finding(s) in ${files.length} scanned files.`);
  process.exit(1);
}
console.log(`Secret scan OK: ${files.length} files scanned, no secrets or personal paths found.`);
