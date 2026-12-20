export type BulkMode = 'files_to_csv' | 'records_to_docs' | 'template_sequence';

export type ConfidenceLevel = 'High' | 'Review' | 'Unmapped';

export type TransformKind =
  | 'none'
  | 'trim'
  | 'uppercase'
  | 'lowercase'
  | 'titlecase'
  | 'date_iso'
  | 'currency'
  | 'regex'
  | 'fallback';

export interface TransformRule {
  kind: TransformKind;
  pattern?: string;
  replacement?: string;
  fallbackValue?: string;
}

export interface TargetField {
  key: string;
  label: string;
  required?: boolean;
  kind?: 'person' | 'field' | 'record' | 'token';
  maxRecommendedLength?: number;
}

export interface ColumnMapping {
  targetKey: string;
  label: string;
  required: boolean;
  sourceColumn: string;
  confidence: ConfidenceLevel;
  score: number;
  reason: string;
  transform: TransformRule;
}

export type SequenceScope = 'per_row' | 'skip_blank' | 'group_by';

export interface SequenceRule {
  enabled: boolean;
  targetField: string;
  prefix: string;
  suffix: string;
  startNumber: number;
  zeroPad: number;
  step: number;
  scope: SequenceScope;
  groupByColumn?: string;
  resumeFrom?: number | null;
  existingIds?: string[];
}

export interface SequenceDryRun {
  enabled: boolean;
  targetField: string;
  totalGenerated: number;
  firstId: string;
  lastId: string;
  nextResumeNumber: number;
  collisions: Array<{ rowIndex: number; id: string; reason: string }>;
  overflowError?: string;
}

export interface ExtractedFileItem {
  id: string;
  fileName: string;
  fileSize: number;
  fileKind: 'pdf' | 'image' | 'docx' | 'txt' | 'other';
  pageCount: number;
  fingerprint: string;
  layoutGroup: string;
  status: 'pending' | 'processing' | 'done' | 'needs_password' | 'error';
  ocrUsed?: boolean;
  passwordPrompted?: boolean;
  errorCode?: string;
  errorMessage?: string;
  rawText: string;
  fields: Record<string, string>;
}

export interface ParsedDataset {
  sourceName: string;
  encoding: 'utf-8' | 'utf-8-bom' | 'utf-16le' | 'utf-16be' | 'windows-1252';
  delimiter: ',' | ';' | '\t' | '|' | 'json';
  headers: string[];
  rows: string[][];
  raggedRowIndices: number[];
}

export interface ValidationIssue {
  rowIndex: number; // -1 for dataset-level issues
  severity: 'error' | 'warning';
  code:
    | 'MISSING_REQUIRED'
    | 'DUPLICATE_KEY'
    | 'RAGGED_ROW'
    | 'SEQUENCE_COLLISION'
    | 'SEQUENCE_OVERFLOW'
    | 'TEXT_OVERFLOW'
    | 'TEMPLATE_DRIFT'
    | 'UNREADABLE_FILE';
  message: string;
  fieldKey?: string;
}

export interface TemplateDriftReport {
  unusedTokens: string[];
  unmappedColumns: string[];
  missingRequiredTokens: string[];
  hasHardErrors: boolean;
}

export interface CsvExportOptions {
  delimiter: ',' | ';' | '\t';
  includeBom: boolean;
  neutralizeFormulas: boolean;
}

export type PrintSheetLayout = '1up' | '2up' | '4up';

export interface RunManifestEntry {
  index: number;
  recordKey: string;
  outputName: string;
  sequenceId?: string;
  status: 'ok' | 'skipped' | 'error';
  message?: string;
}

export interface ErrorAuditEntry {
  index: number;
  sourceName: string;
  code: string;
  message: string;
  recoverable: boolean;
  timestamp: string;
}

export interface BatchRunState {
  status: 'idle' | 'running' | 'paused' | 'cancelled' | 'done';
  processed: number;
  total: number;
  lastSequenceNumber: number | null;
  manifest: RunManifestEntry[];
  errors: ErrorAuditEntry[];
  startedAt?: string;
  finishedAt?: string;
}
