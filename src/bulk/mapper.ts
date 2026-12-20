import type {
  ColumnMapping,
  ConfidenceLevel,
  ParsedDataset,
  SequenceDryRun,
  SequenceRule,
  TargetField,
  TemplateDriftReport,
  TransformRule,
  ValidationIssue,
} from './types';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Synonym lookup for deterministic schema auto-mapping. */
export const TARGET_SYNONYMS: Record<string, string[]> = {
  name: ['name', 'full name', 'fullname', 'candidate', 'candidate name', 'student', 'student name', 'employee', 'employee name', 'recipient', 'recipient name', 'person', 'staff name', 'participant'],
  code: ['code', 'id', 'emp id', 'employee id', 'cert no', 'certificate no', 'certificate number', 'serial', 'serial no', 'roll no', 'roll number', 'reg no', 'registration no', 'badge id', 'member id'],
  email: ['email', 'e mail', 'email address', 'mail', 'work email', 'personal email'],
  phone: ['phone', 'mobile', 'tel', 'telephone', 'contact', 'contact number', 'phone number'],
  department: ['department', 'dept', 'team', 'division', 'unit', 'course', 'program', 'branch', 'stream'],
  designation: ['designation', 'role', 'title', 'job title', 'position', 'grade', 'rank', 'award', 'achievement'],
  amount: ['amount', 'amt', 'total', 'salary', 'ctc', 'stipend', 'fee', 'fees', 'gross', 'pay', 'invoice total', 'grand total'],
  date: ['date', 'issue date', 'issued on', 'completion date', 'completed on', 'certificate date', 'doc date'],
  doj: ['doj', 'joining date', 'join date', 'start date', 'date of joining', 'hired on', 'effective date'],
  refNo: ['ref', 'ref no', 'reference', 'reference no', 'document no', 'slip no'],
  place: ['place', 'city', 'location', 'branch', 'campus', 'office'],
  subject: ['subject', 'title', 'heading', 'memo title'],
};

/** Normalize header/token strings by stripping punctuation and collapsing whitespace. */
export function normalizeHeader(raw: string): string {
  return String(raw || '')
    .replace(/^\{\{|\}\}$/g, '')
    .replace(/^\{|\}$/g, '')
    .replace(/^[pfr]:/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function scoreHeaderMatch(header: string, target: TargetField): { score: number; reason: string } {
  const normHeader = normalizeHeader(header);
  const normKey = normalizeHeader(target.key);
  const normLabel = normalizeHeader(target.label);
  if (!normHeader) return { score: 0, reason: '' };

  if (normHeader === normKey || normHeader === normLabel) {
    return { score: 1, reason: 'Exact match' };
  }

  const keyTokens = new Set(normKey.split(' ').filter(Boolean));
  const labelTokens = new Set(normLabel.split(' ').filter(Boolean));
  const headerTokens = normHeader.split(' ').filter(Boolean);

  // Check synonym group matching
  for (const [canonical, list] of Object.entries(TARGET_SYNONYMS)) {
    const targetMatchesGroup =
      normKey === normalizeHeader(canonical) ||
      normLabel === normalizeHeader(canonical) ||
      list.some((syn) => syn === normKey || syn === normLabel);
    if (!targetMatchesGroup) continue;
    if (list.includes(normHeader)) {
      return { score: 0.92, reason: `Synonym match (${canonical})` };
    }
    const synOverlap = list.some((syn) => normHeader.includes(syn) || syn.includes(normHeader));
    if (synOverlap && normHeader.length >= 2) {
      return { score: 0.72, reason: `Partial synonym (${canonical})` };
    }
  }

  // Token overlap heuristic
  let overlap = 0;
  for (const tok of headerTokens) {
    if (keyTokens.has(tok) || labelTokens.has(tok)) overlap++;
  }
  if (overlap > 0) {
    const ratio = overlap / Math.max(headerTokens.length, keyTokens.size || 1);
    return { score: Math.min(0.82, 0.5 + ratio * 0.35), reason: 'Partial token match' };
  }

  return { score: 0, reason: '' };
}

export function confidenceFromScore(score: number): ConfidenceLevel {
  if (score >= 0.85) return 'High';
  if (score >= 0.45) return 'Review';
  return 'Unmapped';
}

/** Deterministically map source dataset columns onto template/schema target fields. */
export function autoMapColumns(
  headers: string[],
  targets: TargetField[],
  existingOverrides: Record<string, string> = {},
): ColumnMapping[] {
  const usedHeaders = new Set<string>(
    Object.values(existingOverrides).filter((h) => h && headers.includes(h)),
  );

  return targets.map((target) => {
    const override = existingOverrides[target.key];
    if (override && headers.includes(override)) {
      return {
        targetKey: target.key,
        label: target.label,
        required: !!target.required,
        sourceColumn: override,
        confidence: 'High',
        score: 1,
        reason: 'Manual assignment',
        transform: { kind: defaultTransformForTarget(target.key) },
      };
    }

    let bestHeader = '';
    let bestScore = 0;
    let bestReason = 'No header match';

    for (const h of headers) {
      if (usedHeaders.has(h)) continue;
      const { score, reason } = scoreHeaderMatch(h, target);
      if (score > bestScore) {
        bestScore = score;
        bestHeader = h;
        bestReason = reason;
      }
    }

    if (bestScore >= 0.45 && bestHeader) {
      usedHeaders.add(bestHeader);
      return {
        targetKey: target.key,
        label: target.label,
        required: !!target.required,
        sourceColumn: bestHeader,
        confidence: confidenceFromScore(bestScore),
        score: bestScore,
        reason: bestReason,
        transform: { kind: defaultTransformForTarget(target.key) },
      };
    }

    return {
      targetKey: target.key,
      label: target.label,
      required: !!target.required,
      sourceColumn: '',
      confidence: 'Unmapped',
      score: 0,
      reason: 'Unmapped',
      transform: { kind: defaultTransformForTarget(target.key) },
    };
  });
}

function defaultTransformForTarget(key: string): TransformRule['kind'] {
  const n = normalizeHeader(key);
  if (n.includes('date') || n === 'doj' || n === 'dol') return 'date_iso';
  if (n.includes('amount') || n === 'amt' || n === 'total' || n === 'salary' || n === 'ctc') return 'currency';
  return 'trim';
}

export function normalizeDateIso(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/);
  if (m) {
    const dt = new Date(+m[1], +m[2] - 1, +m[3]);
    return Number.isNaN(dt.getTime()) ? s : toIso(dt);
  }
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (m) {
    let year = +m[3];
    if (year < 100) year += year > 50 ? 1900 : 2000;
    const first = +m[1];
    const second = +m[2];
    const day = second > 12 ? second : first;
    const month = second > 12 ? first : second;
    const dt = new Date(year, month - 1, day);
    return Number.isNaN(dt.getTime()) ? s : toIso(dt);
  }
  m = s.match(/^(\d{1,2})[-\s]([a-zA-Z]{3,9})[-\s,](\d{2,4})$/);
  if (m) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mi >= 0) {
      let year = +m[3];
      if (year < 100) year += year > 50 ? 1900 : 2000;
      const dt = new Date(year, mi, +m[1]);
      return Number.isNaN(dt.getTime()) ? s : toIso(dt);
    }
  }
  const dt = new Date(s);
  return Number.isNaN(dt.getTime()) ? s : toIso(dt);
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function applyTransform(rawValue: string, rule?: TransformRule): string {
  let val = String(rawValue == null ? '' : rawValue);
  if (!rule || rule.kind === 'none') return val;
  if (!val.trim() && rule.fallbackValue) return rule.fallbackValue;

  switch (rule.kind) {
    case 'trim':
      val = val.replace(/\s+/g, ' ').trim();
      break;
    case 'uppercase':
      val = val.trim().toUpperCase();
      break;
    case 'lowercase':
      val = val.trim().toLowerCase();
      break;
    case 'titlecase':
      val = val
        .trim()
        .replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
      break;
    case 'date_iso':
      val = normalizeDateIso(val);
      break;
    case 'currency': {
      const cleaned = val.replace(/[^0-9.-]/g, '');
      const num = Number(cleaned);
      val = Number.isFinite(num) && cleaned !== '' ? num.toFixed(2) : val.trim();
      break;
    }
    case 'regex':
      if (rule.pattern) {
        try {
          const re = new RegExp(rule.pattern);
          const match = val.match(re);
          if (match) val = match[1] != null ? match[1] : match[0];
        } catch {
          // Invalid regex leaves text untouched so batches don't crash mid-edit
        }
      }
      break;
    case 'fallback':
      if (!val.trim() && rule.fallbackValue) val = rule.fallbackValue;
      break;
  }

  if (!val.trim() && rule.fallbackValue) return rule.fallbackValue;
  return val;
}

/** Generate sequence IDs with padding, grouping, resume, collision, and overflow guards. */
export function generateSequences(
  rows: string[][],
  headers: string[],
  rule: SequenceRule,
): { ids: string[]; dryRun: SequenceDryRun } {
  if (!rule.enabled) {
    return {
      ids: rows.map(() => ''),
      dryRun: {
        enabled: false,
        targetField: rule.targetField,
        totalGenerated: 0,
        firstId: '',
        lastId: '',
        nextResumeNumber: rule.startNumber,
        collisions: [],
      },
    };
  }

  const startBase =
    rule.resumeFrom != null && Number.isFinite(rule.resumeFrom)
      ? Math.max(0, Math.floor(rule.resumeFrom))
      : Math.max(0, Math.floor(rule.startNumber || 1));
  const step = Math.max(1, Math.floor(rule.step || 1));
  const pad = Math.max(0, Math.min(12, Math.floor(rule.zeroPad || 0)));
  const groupIdx = rule.groupByColumn ? headers.indexOf(rule.groupByColumn) : -1;

  const existingSet = new Set(
    (rule.existingIds || []).map((id) => String(id || '').trim()).filter(Boolean),
  );
  const seenGenerated = new Set<string>();
  const collisions: SequenceDryRun['collisions'] = [];
  const groupCounters = new Map<string, number>();
  let globalCounter = startBase;
  let overflowError: string | undefined;

  const ids: string[] = rows.map((row, rowIndex) => {
    const rowHasContent = row.some((cell) => String(cell || '').trim() !== '');
    if (rule.scope === 'skip_blank' && !rowHasContent) {
      return '';
    }

    let currentNum: number;
    if (rule.scope === 'group_by' && groupIdx >= 0) {
      const groupKey = String(row[groupIdx] || 'DEFAULT').trim() || 'DEFAULT';
      currentNum = groupCounters.has(groupKey) ? groupCounters.get(groupKey)! : startBase;
      if (currentNum + step > Number.MAX_SAFE_INTEGER) {
        overflowError = `Counter overflow at row ${rowIndex + 1}`;
        return '';
      }
      groupCounters.set(groupKey, currentNum + step);
    } else {
      currentNum = globalCounter;
      if (currentNum + step > Number.MAX_SAFE_INTEGER) {
        overflowError = `Counter overflow at row ${rowIndex + 1}`;
        return '';
      }
      globalCounter += step;
    }

    const numericPart = pad > 0 ? String(currentNum).padStart(pad, '0') : String(currentNum);
    const id = `${rule.prefix || ''}${numericPart}${rule.suffix || ''}`;

    if (existingSet.has(id)) {
      collisions.push({ rowIndex, id, reason: 'Matches existing ID in records' });
    } else if (seenGenerated.has(id)) {
      collisions.push({ rowIndex, id, reason: 'Duplicate sequence ID in batch' });
    }
    seenGenerated.add(id);
    return id;
  });

  const nonEmpty = ids.filter(Boolean);
  return {
    ids,
    dryRun: {
      enabled: true,
      targetField: rule.targetField,
      totalGenerated: nonEmpty.length,
      firstId: nonEmpty[0] || '',
      lastId: nonEmpty[nonEmpty.length - 1] || '',
      nextResumeNumber: globalCounter,
      collisions,
      overflowError,
    },
  };
}

export function checkTemplateDrift(
  templateTokens: string[],
  mappings: ColumnMapping[],
  headers: string[],
  sequenceRule?: SequenceRule,
): TemplateDriftReport {
  const mappedTargets = new Set(
    mappings.filter((m) => m.sourceColumn).map((m) => m.targetKey),
  );
  if (sequenceRule?.enabled && sequenceRule.targetField) {
    mappedTargets.add(sequenceRule.targetField);
  }

  const unusedTokens = templateTokens.filter((tok) => !mappedTargets.has(tok));
  const usedHeaders = new Set(mappings.map((m) => m.sourceColumn).filter(Boolean));
  const unmappedColumns = headers.filter((h) => !usedHeaders.has(h));
  const missingRequiredTokens = mappings
    .filter((m) => m.required && !mappedTargets.has(m.targetKey))
    .map((m) => m.targetKey);

  return {
    unusedTokens,
    unmappedColumns,
    missingRequiredTokens,
    hasHardErrors: missingRequiredTokens.length > 0,
  };
}

/** Validate rows for missing required values, duplicate keys, ragged CSV columns, sequences, and text overflow. */
export function validateDataset(
  dataset: ParsedDataset,
  mappings: ColumnMapping[],
  templateTokens: string[],
  sequenceRule?: SequenceRule,
): { issues: ValidationIssue[]; drift: TemplateDriftReport; dryRun: SequenceDryRun } {
  const issues: ValidationIssue[] = [];
  const drift = checkTemplateDrift(templateTokens, mappings, dataset.headers, sequenceRule);

  for (const raggedIdx of dataset.raggedRowIndices) {
    issues.push({
      rowIndex: raggedIdx,
      severity: 'warning',
      code: 'RAGGED_ROW',
      message: `Row ${raggedIdx + 1} has a different column count (${dataset.rows[raggedIdx]?.length ?? 0} vs ${dataset.headers.length} headers).`,
    });
  }

  if (drift.unusedTokens.length || drift.unmappedColumns.length) {
    issues.push({
      rowIndex: -1,
      severity: 'warning',
      code: 'TEMPLATE_DRIFT',
      message: `Template drift: ${drift.unusedTokens.length} unused tokens, ${drift.unmappedColumns.length} unmapped columns.`,
    });
  }

  const seqResult = sequenceRule
    ? generateSequences(dataset.rows, dataset.headers, sequenceRule)
    : {
        ids: dataset.rows.map(() => ''),
        dryRun: {
          enabled: false,
          targetField: '',
          totalGenerated: 0,
          firstId: '',
          lastId: '',
          nextResumeNumber: 1,
          collisions: [],
        },
      };

  if (seqResult.dryRun.overflowError) {
    issues.push({
      rowIndex: -1,
      severity: 'error',
      code: 'SEQUENCE_OVERFLOW',
      message: seqResult.dryRun.overflowError,
    });
  }
  for (const col of seqResult.dryRun.collisions) {
    issues.push({
      rowIndex: col.rowIndex,
      severity: 'error',
      code: 'SEQUENCE_COLLISION',
      message: `Sequence ID "${col.id}" collides (${col.reason}).`,
      fieldKey: sequenceRule?.targetField,
    });
  }

  const seenKeys = new Map<string, number>();
  const keyFields = ['email', 'code', 'p:email', 'p:code'];

  dataset.rows.forEach((row, rowIndex) => {
    const resolved: Record<string, string> = {};
    for (const m of mappings) {
      if (!m.sourceColumn) continue;
      const idx = dataset.headers.indexOf(m.sourceColumn);
      const raw = idx >= 0 ? row[idx] || '' : '';
      resolved[m.targetKey] = applyTransform(raw, m.transform);
      if (m.required && !resolved[m.targetKey].trim()) {
        issues.push({
          rowIndex,
          severity: 'error',
          code: 'MISSING_REQUIRED',
          message: `Row ${rowIndex + 1}: missing required "${m.label}".`,
          fieldKey: m.targetKey,
        });
      }
      const maxLen = m.targetKey.includes('name') ? 48 : 110;
      if (resolved[m.targetKey].length > maxLen) {
        issues.push({
          rowIndex,
          severity: 'warning',
          code: 'TEXT_OVERFLOW',
          message: `Row ${rowIndex + 1}: "${m.label}" (${resolved[m.targetKey].length} chars) may wrap/clip in compact templates.`,
          fieldKey: m.targetKey,
        });
      }
    }

    for (const kf of keyFields) {
      const val = (resolved[kf] || '').trim().toLowerCase();
      if (!val) continue;
      const composite = `${kf}:${val}`;
      if (seenKeys.has(composite)) {
        issues.push({
          rowIndex,
          severity: 'warning',
          code: 'DUPLICATE_KEY',
          message: `Row ${rowIndex + 1}: duplicate ${kf} "${resolved[kf]}" (first seen row ${seenKeys.get(composite)! + 1}).`,
          fieldKey: kf,
        });
      } else {
        seenKeys.set(composite, rowIndex);
      }
    }
  });

  return { issues, drift, dryRun: seqResult.dryRun };
}

/** Extract deterministic key/value pairs and template fingerprint from raw document text. */
export function extractStructuredFieldsFromText(
  rawText: string,
  fileName: string,
): { fingerprint: string; fields: Record<string, string> } {
  const text = String(rawText || '').replace(/\r\n?/g, '\n');
  const fields: Record<string, string> = { file_name: fileName };

  // Key: Value / Key - Value extraction across lines
  for (const line of text.split('\n')) {
    const kv = line.match(/^\s*([A-Za-z][A-Za-z0-9\s/._-]{1,36}?)\s*[:\-–]\s+(.+?)\s*$/);
    if (!kv) continue;
    const normK = normalizeHeader(kv[1]).replace(/\s+/g, '_');
    const v = kv[2].trim();
    if (normK && v && !fields[normK]) {
      fields[normK] = v;
    }
  }

  // Fallback pattern extractors for emails, dates, currency amounts, and IDs
  if (!fields.email) {
    const em = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (em) fields.email = em[0];
  }
  if (!fields.phone) {
    const ph = text.match(/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/);
    if (ph && ph[0].replace(/\D/g, '').length >= 9) fields.phone = ph[0].trim();
  }
  if (!fields.date) {
    const dt = text.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/);
    if (dt) fields.date = normalizeDateIso(dt[1]);
  }
  if (!fields.amount) {
    const amt = text.match(/(?:total|amount|salary|net\s*pay|grand\s*total|₹|\$|€|£)\s*[:\-]?\s*([₹$€£]?\s*[\d,]+(?:\.\d{1,2})?)/i);
    if (amt) fields.amount = amt[1].trim();
  }
  if (!fields.id && !fields.certificate_no) {
    const cid = text.match(/(?:cert(?:ificate)?\s*(?:no|number|#)|id|roll\s*no|ref(?:erence)?)\s*[:#\-]?\s*([A-Z0-9][A-Z0-9\/\-_]{2,24})/i);
    if (cid) fields.id = cid[1].trim();
  }

  const fingerprint = computeLayoutFingerprint(text);
  return { fingerprint, fields };
}

/** Discover shared recurring field pattern across multiple extracted files and backfill gaps. */
export function discoverBatchSchema(
  files: Array<{ rawText: string; fields: Record<string, string> }>,
): { columns: string[]; patternColumns: string[] } {
  const freq = new Map<string, number>();
  for (const f of files) {
    for (const [k, v] of Object.entries(f.fields || {})) {
      if (k === 'file_name' || k === 'layout_group') continue;
      if (String(v || '').trim()) freq.set(k, (freq.get(k) || 0) + 1);
    }
  }
  const patternColumns = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
    .slice(0, 14);

  for (const col of patternColumns) {
    const labelExpr = col.replace(/_/g, '\\s+');
    const re = new RegExp(`^\\s*${labelExpr}\\s*(?:[:\\-–#]|\\s{2,})\\s*(.+?)\\s*$`, 'im');
    for (const f of files) {
      if (f.fields[col]) continue;
      const m = String(f.rawText || '').match(re);
      if (m?.[1]) f.fields[col] = m[1].trim();
    }
  }
  return {
    columns: ['file_name', 'layout_group', ...patternColumns],
    patternColumns,
  };
}

/** Structural fingerprint grouping files that share headings/labels rather than values. */
export function computeLayoutFingerprint(rawText: string): string {
  const skeleton = String(rawText || '')
    .split(/\r?\n/)
    .slice(0, 18)
    .map((line) => line.replace(/[0-9]+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 32))
    .filter(Boolean)
    .join('|');
  let hash = 2166136261;
  for (let i = 0; i < skeleton.length; i++) {
    hash ^= skeleton.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `TPL-${(hash >>> 0).toString(16).toUpperCase().padStart(6, '0')}`;
}
