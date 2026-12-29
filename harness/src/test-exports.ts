/* Pure-logic exports bundled for Node tests (harness/dist/harness.test.mjs). */
export { z } from 'zod';
export { estimateTokens, truncateToTokens, truncateTailToTokens, contextBudget } from './context/tokens';
export { Bm25Index, rankChunks, tokenize } from './context/bm25';
export { buildContext, buildAttachmentManifest, wrapUntrusted, extractProtectedFacts, mergeFacts, summarizeTurns } from './context/builder';
export { MODEL_MANIFESTS, MODEL_CATEGORY_INFO, getManifest, chatManifests, manifestsByCategory } from './models/manifest';
export { samplingProfileForModel, hasRepetitionLoop } from './models/sampling';
export { computeTier, checkQuotaFor, ensurePersisted, resetDeviceProbeCache } from './models/device';
export { checkBrowserSupport, checkOriginContext, assessModelCompatibility, assessCatalogue, recommendDefaultModel } from './models/compatibility';
export { SchedulerAIModelRuntime, createSchedulerRuntime } from './models/runtime';
export { createLegacyChatWorker } from './models/legacy-bridge';
export { EphemeralMemoryStore, PersistentUserStore, createUserDataStore } from './storage/user-data-store';
export { GPU_LOCK_NAME, QuiktoolsResourceScheduler } from './models/scheduler';
export { PrefsStore } from './storage/prefs';
export { errorCodeFromMessage } from './models/protocol';
export { manifestFromLegacy, tierAllows, DEVICE_VRAM_BUDGET_MB } from './models/manifest';

export { parseLooseJson, repairJson, firstBalanced, extractTextToolCalls, parseNativeToolCalls, normalizeInvocations, adaptToolCalls, validateToolArgs, normalizeToolName, schemasToPromptText } from './tools/adapter';
export { checkPermission, isExternalToolHidden } from './tools/permissions';
export { matchFastPath } from './tools/fastpath';
export { routeDomains, toolsForDomains, DOMAIN_TOOLS, DOMAIN_LABELS } from './tools/domains';
export { ToolRegistry } from './tools/registry';
export { CORE_TOOLS } from './tools/core-tools';
export { PDF_EXTRA_TOOLS, pdfSplit, pdfExtractPages, pdfRotate, pdfCompress } from './tools/pdf-tools';
export { FILE_TOOLS, fileCreateZip } from './tools/file-tools';
export { TEXT_TOOLS, textTransform, analyzeTextStats, extractKeywords } from './tools/text-tools';
export { WRITING_TOOLS, buildWritingSpec, buildPromptSpec, detectPromptCategory, extractWritingText, extractPromptQuery, cleanWritingText } from './tools/writing-tools';
export { peopleSearchSchema, invoiceCreateCompleteSchema, docsGenerateForPersonSchema, docsBulkGenerateSchema, pdfMergeSchema, pdfSplitSchema, pdfExtractPagesSchema, pdfRotateSchema, pdfCompressSchema, imageStudioProcessSchema, imageBatchSchema, fileCreateZipSchema, textTransformSchema, imageGenCreateSchema, webSearchSchema, toolsDiscoverSchema, writingParaphraseSchema, writingGrammarSchema, writingDetectAiSchema, writingPlagiarismSchema, writingHumanizeSchema, writingTranslateSchema, writingSummarizeSchema, writingCitationSchema, writingPromptSchema } from './tools/schemas';
export { zipStore, dataUrlToBlob, escapeHtml, bytesToBase64, base64ToBytes } from './util/misc';
export { parseCsvRows } from './context/csv';
export { isPrivacyMode, PRIVACY_MODES, privacyLabel } from './web/privacy';
export { renderActivityHtml, renderArtifactsHtml, serializeArtifacts } from './ui/activity';

export { kindFromFile, chunkText, parseAspect, aspectCropRect, fitDimensions, rowsToChunks, formatBytes } from './context/attachment-utils';
export { IMAGE_TOOLS, eraseRegionFill, runClassicalOp, imageStudioBatch } from './tools/image-workflows';

export { WEB_TOOLS, webSearch, webReadUrl } from './tools/web-tools';
export { webReadUrlSchema, webSearchSchema as webSearchSchemaExport } from './tools/schemas';
export { mountPrivacyPill } from './ui/privacy-pill';

export { IMAGEGEN_TOOLS, IMAGEGEN_MODEL_ID, imageGenCreate } from './tools/imggen-tools';
export { slotPillText, storageBarPercent, modelRowState, groupModelsByCategory, openStorageModal, openStorageSidebar, mountStorageSidebar, unmountStorageSidebar, mountRuntimePill, mountGuestBadge } from './ui/storage-modal';
export { modelCacheSlug, isModelWeightUrl, isCacheSizeComplete, weightDtypeFromUrl, scanModelCaches, verifyModelCache, reconcileModelCaches, listMeta, getMeta, putMeta, deleteMeta } from './models/cache-meta';
export {
  detectIsChrome, getOnboardingState, setOnboardingState, resetOnboardingForTest,
  toModelState, checkStorageHealth, requestPersistenceOnDownload,
  markChatNoticeShown, hasChatNoticeBeenShown,
} from './models/storage-health';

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
  detectUnresolvedTemplateTokens,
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
export { SHEET_RULES, WRITING_RULES, buildSystemPrompt } from './agent/system-prompt';
export { createAgent } from './agent/loop';
export { SKILLS, SKILL_INSTRUCTIONS, selectSkills, buildSkillsPrompt, validateSkills } from './agent/skills';
export { buildToolCommands, formatCommandsHelp, handleAgentSlashCommand, toolCommandName, AGENT_COMMAND_HELP } from './agent/commands';
export {
  preToolHook, postToolHook, runTimedTool, buildAuditEntry, resolveHookProfile, isToolHookProfile, hashArgs,
  redactSensitive, auditDetail, findUnsafeKeys, HOOK_LIMITS, TOOL_HOOK_PROFILES,
} from './tools/hooks';
export { toolRelevance } from './tools/domains';
export { MetricsRing } from './diagnostics/metrics';
export { runDoctor, formatDoctorReport } from './diagnostics/doctor';
export { SessionMemoryStore, formatMemoryBlock, summarizeHistory, SESSION_MEMORY_KEY } from './storage/memory';
export { wrapPersisted, unwrapPersisted, migratePersisted, isPersistedEnvelope, CURRENT_SCHEMA_VERSION } from './storage/schema';
export { migrateStoredBlob } from './storage/user-data-store';
export { renderSheetSidebarHtml, sheetPillText } from './ui/sheet-sidebar';

/* ---------------------- Phase 8: document & presentation engine ---------------------- */
export {
  IR_SCHEMA_VERSION, DEFAULT_PAGE_MARGINS, pageSizePt, createDocumentIR, createDeckIR,
  validateDocumentIR, validateDeckIR, documentIRSchema, deckIRSchema, chartSpecSchema, diagramSpecSchema, mediaSlotSchema,
} from './docgen/core/ir';
export { createIdAllocator } from './docgen/core/ids';
export { EngineHistory } from './docgen/core/history';
export {
  OP, CommandBus, reduceCommand,
} from './docgen/core/commands';
export { docgenSession, migrateDocumentIR, migrateDeckIR } from './docgen/core/session';
export {
  DOCUMENT_THEMES, THEME_IDS, getDocumentTheme, relativeLuminance, contrastRatio, parseHexColor,
  validateThemeContrast, typographyScale, slideTypography, MULTILINGUAL_FONTS, pickFontFamily, detectScript,
} from './docgen/design/theme';
export {
  ESTIMATE_MEASURER, createCanvasMeasurer, wrapText, measurerForBrowser, waitForFonts, imageDimensions,
} from './docgen/engines/document/measure';
export {
  paginateDocument, inspectDocumentLayout,
} from './docgen/engines/document/paginator';
export {
  renderPageHtml, renderDocumentHtml, renderDocumentPrintDocument, documentPrintCss,
} from './docgen/engines/document/render';
export {
  canvasFor, virtualToEmu, EMU_PER_INCH, PT_TO_VIRTUAL,
} from './docgen/engines/slides/canvas';
export {
  SLIDE_ARCHETYPES, ARCHETYPE_IDS, getArchetype, validateZoneContent, archetypeSchemaForPrompt, zoneContentSchemas,
} from './docgen/engines/slides/archetypes';
export { solveSlide, solveDeck, inspectDeckLayout } from './docgen/engines/slides/solver';
export { lintDeck, auditDeckLayout } from './docgen/engines/slides/linter';
export { renderSlideSvg, renderSlideHtml, renderDeckHtml, renderDeckPrintDocument } from './docgen/engines/slides/render';
export { validateChartSpec, layoutChart, renderChartSvg } from './docgen/visuals/charts';
export { layoutDiagram, validateDiagramSpec, renderDiagramSvg } from './docgen/visuals/diagrams';
export { resolveIcon, renderIconSvg, ICON_ALIASES, FALLBACK_ICON } from './docgen/visuals/icons';
export {
  fitMediaBox, coverCrop, createMediaSlot, slotHeightForWidth, scrimTextColor, overlayScrim, renderMediaSlotHtml,
} from './docgen/visuals/media';
export {
  xmlEscape, listZipEntries, readZipEntry, verifyZipParts, ptToDxa,
} from './docgen/exporters/export-utils';
export type { ExportWarning } from './docgen/exporters/export-utils';
export { exportDocumentPdf, exportDeckPdf, isPdfTextSafe } from './docgen/exporters/pdf';
export { compileDocumentDocx } from './docgen/exporters/docx';
export { compileDeckPptx } from './docgen/exporters/pptx';
export {
  normalizeToolArgs, normalizeBlockInput, normalizeZoneEntry, normalizeThemeId, normalizeChartType,
  normalizeDiagramType, normalizeTable, normalizeMediaSlot, receiptFromCommand, rejectedReceipt, receiptSummary,
} from './docgen/ai/middleware';
export {
  DOCGEN_TOOLS, DOCGEN_TOOL_NAMES, docgenModeForText, buildDocgenExportArtifact, docgenProgressSummary,
  setThemeSchema, getOutlineSummarySchema, inspectLayoutSchema, requestMediaSlotSchema, docCreateOutlineSchema,
  docAppendBlocksSchema, docAddTableSchema, docAddVisualSchema, docPatchBlockSchema,
  slideCreateOutlineSchema, slideCreateSchema, slidePatchZoneSchema, slideSplitSchema, slideAddVisualSchema,
} from './tools/docgen-tools';
export {
  deriveTopic, detectRequestKind, extractPastedSource, buildDocumentPlanFromPrompt, buildDeckPlanFromPrompt,
  materializeDocumentPlan, materializeDeckPlan, rescueDeckOverflow, runDeterministicPipeline,
} from './docgen/ai/orchestrator';
export {
  BENCHMARK_PROMPTS, runBenchmark, scorePromptOutput,
} from './docgen/evaluation/benchmark';
export { renderDocgenSidebarHtml, docgenPillText } from './ui/docgen-sidebar';
export { DOCGEN_RULES } from './agent/system-prompt';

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

/* ---------------------- Phase 10: intent & dynamic form engine ---------------------- */
export {
  INTENT_KINDS, EXISTING_DOC_ACTIONS, DYNAMIC_FIELD_TYPES,
  requestIntentSchema, documentFieldSchema, documentDefinitionSchema,
  extractKnownInformation, analyzeRequestIntent, generateDocumentDefinition,
  buildDynamicBlueprint, syncDynamicBlueprintContent, editDynamicBlueprint,
  validateDynamicDocument, buildDynamicDocumentFromRequest, interpretWithModel, suggestDocumentCandidate,
} from './artifacts/intent-engine';
export { INTENT_TOOLS } from './tools/intent-tools';

/* ---------------------- Phase 11: modular composition & carousel APIs ---------------------- */
export * from './composition/index';
