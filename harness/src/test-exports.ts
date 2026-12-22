/* Pure-logic exports bundled for Node tests (harness/dist/harness.test.mjs). */
export { estimateTokens, truncateToTokens, truncateTailToTokens, contextBudget } from './context/tokens';
export { Bm25Index, rankChunks, tokenize } from './context/bm25';
export { buildContext, buildAttachmentManifest, wrapUntrusted, extractProtectedFacts, mergeFacts, summarizeTurns } from './context/builder';
export { MODEL_MANIFESTS, getManifest, chatManifests } from './models/manifest';
export { computeTier, checkQuotaFor } from './models/device';
export { EphemeralMemoryStore, PersistentUserStore, createUserDataStore } from './storage/user-data-store';
export { GPU_LOCK_NAME } from './models/scheduler';
export { PrefsStore } from './storage/prefs';
export { errorCodeFromMessage } from './models/protocol';
export { manifestFromLegacy, tierAllows, DEVICE_VRAM_BUDGET_MB } from './models/manifest';

export { parseLooseJson, repairJson, firstBalanced, extractTextToolCalls, parseNativeToolCalls, normalizeInvocations, adaptToolCalls, validateToolArgs, normalizeToolName, schemasToPromptText } from './tools/adapter';
export { checkPermission, isExternalToolHidden } from './tools/permissions';
export { matchFastPath } from './tools/fastpath';
export { routeDomains, toolsForDomains, DOMAIN_TOOLS, DOMAIN_LABELS } from './tools/domains';
export { ToolRegistry } from './tools/registry';
export { CORE_TOOLS } from './tools/core-tools';
export { peopleSearchSchema, invoiceCreateCompleteSchema, docsGenerateForPersonSchema, docsBulkGenerateSchema, pdfMergeSchema, imageStudioProcessSchema, imageGenCreateSchema, webSearchSchema, toolsDiscoverSchema } from './tools/schemas';
export { zipStore, dataUrlToBlob, escapeHtml, bytesToBase64, base64ToBytes } from './util/misc';
export { parseCsvRows } from './context/csv';
export { isPrivacyMode, PRIVACY_MODES, privacyLabel } from './web/privacy';
export { renderActivityHtml, renderArtifactsHtml, serializeArtifacts } from './ui/activity';

export { kindFromFile, chunkText, parseAspect, aspectCropRect, fitDimensions, rowsToChunks, formatBytes } from './context/attachment-utils';
export { IMAGE_TOOLS, eraseRegionFill, runClassicalOp } from './tools/image-workflows';

export { WEB_TOOLS, webSearch, webReadUrl } from './tools/web-tools';
export { webReadUrlSchema, webSearchSchema as webSearchSchemaExport } from './tools/schemas';
export { mountPrivacyPill } from './ui/privacy-pill';

export { IMAGEGEN_TOOLS, IMAGEGEN_MODEL_ID, imageGenCreate } from './tools/imggen-tools';
export { slotPillText, storageBarPercent, modelRowState, openStorageModal, mountRuntimePill, mountGuestBadge } from './ui/storage-modal';

/* ---------------------- Phase 6: documents, sheets, mascot ---------------------- */
export { UndoStack, UNDO_LIMIT } from './artifacts/undo';
export {
  validateDocumentBlueprint, validateDocumentPatch, buildDocumentBlueprint, applyCanonicalBindings,
  applyDocumentPatch, resolvePatchConflict, markUserTouched, switchTemplateLossless,
  missingRequiredFields, findPlaceholders, missingPlaceholders, validateForExport,
  parseDateInput, extractDocumentPatchFromText, blueprintFromLegacyDoc, splitBlueprintUpdates,
  blueprintFromInvoice, buildCustomBlueprintFromPrompt, customDocTitleFromPrompt,
  renderCustomDocHtml, missingChipsHtml, previewPillMessage, postFinishChips, coverEmailDraft,
  duplicateBlueprintWithNewDetails, documentSummaryLine, canonicalBindingValue,
  CANONICAL_BRAND_FIELDS, CANONICAL_PERSON_FIELDS, documentBlueprintSchema, documentPatchSchema, blueprintFieldSchema,
} from './artifacts/document-engine';
export {
  MASCOT_STATES, MASCOT_COPY, waitingFooterHtml, waitingCopyFor, getMascotState,
  mascotStateFromRuntime, setMascotState, syncMascotHosts, pulseMascotState,
} from './ui/mascot';
export {
  validateSpreadsheetBlueprint, cloneSpreadsheet, cloneSheetTab, columnLetter, columnIndexFromLetter, cellAddress,
  spreadsheetBlueprintSchema, sheetTabSchema, sheetColumnSchema, conditionalRuleSchema,
} from './artifacts/spreadsheet-model';
export {
  evaluateFormula, evaluateSheet, evaluateWorkbook, isFormulaError, errorCode, formatCellDisplay,
  currencySymbol, sortCompare, usedRangeText,
} from './artifacts/formula';
export { SHEET_TEMPLATES, findSheetTemplate, templateBlueprint, templateSummaries } from './artifacts/sheet-templates';
export { loadPapa, loadHyperFormula, loadExcelJS, ensureSpreadsheetLibs, loadedSpreadsheetLibs, SPREADSHEET_VENDOR_URLS } from './artifacts/lib-loader';
export {
  sheetOpSchema, sheetPatchSchema, validateSheetPatch, applySheetPatch, resolveSheet, resolveColumn, columnIndexOf,
  userCellKey, slugKey, uniqueKey, createBlankSpreadsheet, inferColumnType, blueprintFromRows,
  reorderSheetColumns, removeConditionalRule, removeUserTouchedCells, sheetManifest, manifestSummary,
  sheetQuerySchema, querySheet, auditSheet, sheetToCsv, rowsFromCsvText, sheetPrintHtml, blueprintSummary,
  sheetTouchedCount, touchCellInBlueprint,
} from './artifacts/spreadsheet-engine';
export { parseCsvText, blueprintFromCsvText } from './artifacts/spreadsheet-io';
export { sheetSession, loadSavedSheets, activeSheetTable, currentSheetAuth } from './artifacts/sheet-session';
export {
  SHEET_TOOLS, sheetCreateSchema, sheetApplyPatchToolSchema, sheetAuditFormulasSchema, sheetExportSchema,
} from './tools/spreadsheet-tools';
export { SHEET_RULES } from './agent/system-prompt';
export { renderSheetSidebarHtml, sheetPillText } from './ui/sheet-sidebar';

/* ---------------------- Phase 7: client-side live web lookup ---------------------- */
export {
  runWebLookup, webLookupAllowed, buildLookupQuery, shouldUseWebLookup, sanitizeQuery, stitchFollowUp,
  extractUrl, isFollowUpPrompt, extractSubject, findCoin, findFxPair, findWeatherCity, detectCategory,
  looksLikeLocalTask, runProviderJobs, readUrlProvider, cryptoProvider, fxProvider, weatherProvider,
  gdeltNewsProvider, hnProvider, openAlexProvider, wikipediaProvider, clearWebCache, resetWebLookupState,
  cacheSize, buildWebGrounding, webTokenBudget, isSmallModel, modelParamsB, todayIso,
  WEB_FALLBACK_NOTE, SMALL_MODEL_TOKEN_CAP, LARGE_MODEL_TOKEN_CAP, UNTRUSTED_WEB_TAG, sanitizeUntrusted,
  WEB_TIMEOUT_MS, WEB_CACHE_TTL_MS, GDELT_THROTTLE_MS, COINS, CURRENCY_CODES,
} from './ai/webLookup/index';
