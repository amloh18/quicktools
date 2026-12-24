/* Document and presentation studio inside the shared right sidebar chrome.
   Uses the existing .rd-panel .ds-panel .ss-panel markup and design tokens.
   Interactions are delegated in local-ai.js through data-dg-* hooks. */
import type { DocgenSnapshot } from '../docgen/core/session';
import { paginateDocument, inspectDocumentLayout } from '../docgen/engines/document/paginator';
import { solveDeck, inspectDeckLayout } from '../docgen/engines/slides/solver';
import { lintDeck } from '../docgen/engines/slides/linter';
import { renderDocumentPrintDocument } from '../docgen/engines/document/render';
import { renderDeckPrintDocument } from '../docgen/engines/slides/render';
import { DOCUMENT_THEMES, THEME_IDS } from '../docgen/design/theme';
import { escapeHtml } from '../util/misc';

export type DocgenPanel = 'preview' | 'outline' | 'theme' | 'export';

export interface DocgenSidebarUi {
  panel?: DocgenPanel;
  message?: string;
  messageKind?: 'ok' | 'bad';
  exportWarnings?: Array<{ code: string; message: string }>;
}

const ICON = {
  close: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  undo: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  redo: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/></svg>',
  download: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M4 21h16"/></svg>',
};

function headHtml(snap: DocgenSnapshot, panel: DocgenPanel): string {
  const tabs: Array<[DocgenPanel, string]> = [['preview', 'Preview'], ['outline', 'Outline'], ['theme', 'Theme'], ['export', 'Export']];
  const isDoc = snap.kind === 'document';
  const title = isDoc ? snap.document?.metadata.title || 'Untitled document' : snap.deck?.metadata.title || 'Untitled presentation';
  const count = isDoc ? `${snap.document?.sectionOrder.length || 0} section${(snap.document?.sectionOrder.length || 0) === 1 ? '' : 's'}` : `${snap.deck?.slideOrder.length || 0} slide${(snap.deck?.slideOrder.length || 0) === 1 ? '' : 's'}`;
  return `
    <div class="rd-head ds-head ss-head dg-head">
      <div class="rd-title">
        <h2>${escapeHtml(title)}</h2>
        <small class="ss-sub">${isDoc ? 'Document' : 'Presentation'} · ${count} · revision ${snap.revision}</small>
      </div>
      <button type="button" class="btn mini ghost ss-undo dg-undo" data-dg-act="undo" ${snap.canUndo ? '' : 'disabled'} title="Undo the last change">${ICON.undo} Undo</button>
      <button type="button" class="btn mini ghost dg-redo" data-dg-act="redo" ${snap.canRedo ? '' : 'disabled'} title="Redo the last undone change">${ICON.redo} Redo</button>
      <button type="button" class="btn mini ghost" data-ds-act="back-to-chat" title="Back to Quik chat">Chat</button>
      <button type="button" class="icon-btn" data-dg-act="close" aria-label="Close panel">${ICON.close}</button>
    </div>
    <div class="ds-tabs" role="tablist" aria-label="Document studio sections">
      ${tabs.map(([id, lbl]) => `<button type="button" role="tab" aria-selected="${id === panel}" class="ds-tab ${id === panel ? 'is-on' : ''}" data-dg-tab="${id}">${escapeHtml(lbl)}</button>`).join('')}
    </div>`;
}

function previewHtml(snap: DocgenSnapshot): string {
  if (snap.kind === 'document' && snap.document) {
    const layout = paginateDocument(snap.document);
    const html = renderDocumentPrintDocument(snap.document, layout);
    return `
      <div class="ds-sec">
        <p class="ds-hint">Canonical page tree · ${layout.pages.length} page${layout.pages.length === 1 ? '' : 's'} · ${snap.document.pageSetup.preset} ${snap.document.pageSetup.orientation}</p>
        <iframe class="dg-frame" title="Document preview" sandbox="" style="width:100%;height:460px;border:1px solid var(--border, #e2e8f0);border-radius:8px;background:#fff" srcdoc="${escapeHtml(html)}"></iframe>
      </div>`;
  }
  if (snap.kind === 'deck' && snap.deck) {
    const layout = solveDeck(snap.deck);
    const html = renderDeckPrintDocument(snap.deck, layout);
    return `
      <div class="ds-sec">
        <p class="ds-hint">16:9 fixed canvas · ${layout.slides.length} slide${layout.slides.length === 1 ? '' : 's'} · theme ${escapeHtml(snap.deck.themeId)}</p>
        <iframe class="dg-frame" title="Presentation preview" sandbox="" style="width:100%;height:460px;border:1px solid var(--border, #e2e8f0);border-radius:8px;background:#fff" srcdoc="${escapeHtml(html)}"></iframe>
      </div>`;
  }
  return '<p class="ds-hint">Nothing is open. Ask Quik to create a document or presentation.</p>';
}

function outlineHtml(snap: DocgenSnapshot): string {
  if (snap.kind === 'document' && snap.document) {
    const doc = snap.document;
    const secs = doc.sectionOrder.map((sid) => {
      const sec = doc.sectionsById[sid];
      if (!sec) return '';
      const blocks = sec.blockOrder.map((bid) => {
        const b = doc.blocksById[bid];
        if (!b) return '';
        const label = b.type === 'heading' ? `H${b.level || 1} · ${b.text || ''}` : b.type === 'paragraph' || b.type === 'quote' || b.type === 'callout' ? `${b.type} · ${String(b.text || '').slice(0, 70)}` : b.type === 'bullets' || b.type === 'numbers' ? `${b.type} · ${(b.items || []).length} item(s)` : b.type === 'table' ? `table · ${b.table?.rows.length || 0}×${b.table?.headers.length || 0}` : b.type === 'chart' ? `chart · ${b.chart?.type || ''}` : b.type === 'diagram' ? `diagram · ${b.diagram?.type || ''}` : `image · ${b.media?.aspectRatio?.toFixed(2) || ''}`;
        const locked = b.locked || (b.lockedFields && b.lockedFields.length);
        return `<div class="dg-out-row">
          <span>${escapeHtml(label)}</span>
          ${b.manualOverride ? '<small class="ss-ai-legend"><i class="ss-ai-dot"></i> user edit</small>' : ''}
          <button type="button" class="btn mini ghost" data-dg-lock-block="${escapeHtml(bid)}" title="${locked ? 'Unlock this block' : 'Lock this block so AI cannot change it'}">${locked ? 'Locked' : 'Lock'}</button>
          ${b.manualOverride ? `<button type="button" class="btn mini ghost" data-dg-reset-block="${escapeHtml(bid)}" title="Remove the manual override">Reset</button>` : ''}
        </div>`;
      }).join('');
      return `<div class="ds-sec dg-out-sec">
        <h4>${escapeHtml(sec.heading)} <small class="ss-sub">${escapeHtml(sid)}</small></h4>
        ${blocks || '<p class="ds-hint">No blocks yet. Ask Quik to add content.</p>'}
      </div>`;
    }).join('');
    return `<div class="dg-outline">${secs}</div>`;
  }
  if (snap.kind === 'deck' && snap.deck) {
    const deck = snap.deck;
    const slides = deck.slideOrder.map((sid, idx) => {
      const s = deck.slidesById[sid];
      if (!s) return '';
      const zones = Object.entries(s.zones).map(([zid, z]) => {
        const preview = typeof z.content === 'string' ? z.content.slice(0, 60) : Array.isArray(z.content) ? `${z.content.length} item(s)` : z.content ? z.contentType : 'empty';
        return `<div class="dg-out-row">
          <span>${escapeHtml(zid)} · ${escapeHtml(String(preview))}</span>
          <button type="button" class="btn mini ghost" data-dg-lock-zone="${escapeHtml(sid)}" data-dg-zone="${escapeHtml(zid)}" title="${z.locked ? 'Unlock this zone' : 'Lock this zone so AI cannot change it'}">${z.locked ? 'Locked' : 'Lock'}</button>
        </div>`;
      }).join('');
      return `<div class="ds-sec dg-out-sec">
        <h4>Slide ${idx + 1} · ${escapeHtml(s.layoutId)} <small class="ss-sub">${escapeHtml(sid)}</small></h4>
        ${zones}
        ${s.speakerNotes ? `<p class="ds-hint">Notes: ${escapeHtml(s.speakerNotes.slice(0, 160))}</p>` : ''}
      </div>`;
    }).join('');
    return `<div class="dg-outline">${slides}</div>`;
  }
  return '';
}

function themeHtml(snap: DocgenSnapshot): string {
  const currentTheme = snap.kind === 'document' ? snap.document?.themeId : snap.deck?.themeId;
  const currentDensity = snap.kind === 'document' ? snap.document?.density : snap.deck?.density;
  return `
    <div class="ds-sec">
      <h4>Theme</h4>
      <p class="ds-hint">Themes are deterministic presets. Contrast is checked against WCAG AA. Locked content is never restyled by AI.</p>
      <div class="dg-theme-grid">
        ${THEME_IDS.map((id) => {
          const t = DOCUMENT_THEMES[id];
          return `<button type="button" class="ss-tpl-card ${id === currentTheme ? 'is-on' : ''}" data-dg-theme-pick="${escapeHtml(id)}">
            <b>${escapeHtml(t.label)}</b>
            <small><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${t.accent};margin-right:4px"></i><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${t.text};margin-right:4px"></i><i style="display:inline-block;width:10px;height:10px;border-radius:50%;border:1px solid #ccc;background:${t.background}"></i></small>
          </button>`;
        }).join('')}
      </div>
    </div>
    <div class="ds-sec">
      <h4>Density</h4>
      <div class="ds-row">
        ${(['compact', 'comfortable', 'spacious'] as const).map((d) => `<button type="button" class="btn mini ${d === currentDensity ? 'primary' : ''}" data-dg-density="${d}">${d}</button>`).join('')}
      </div>
      <p class="ds-hint">Density changes spacing and type scale only. It never rewrites or removes text.</p>
    </div>`;
}

function exportHtml(snap: DocgenSnapshot, ui: DocgenSidebarUi): string {
  const isDoc = snap.kind === 'document';
  const warnings = (ui.exportWarnings || []).map((w) => `<li><b>${escapeHtml(w.code)}</b>: ${escapeHtml(w.message)}</li>`).join('');
  return `
    <div class="ds-sec">
      <h4>Export this ${isDoc ? 'document' : 'presentation'}</h4>
      <p class="ds-hint">Files are generated on this device. PDF uses fixed pages or slides; editable office formats may reflow in other apps.</p>
      <div class="ss-export-grid">
        ${isDoc ? `
        <button type="button" class="ss-export-card" data-dg-export="docx">
          <b>.docx · Editable Word document</b>
          <small>Native headings, paragraphs, lists and tables. Best-effort pagination.</small>
        </button>
        <button type="button" class="ss-export-card" data-dg-export="pdf">
          <b>Print / PDF</b>
          <small>Canonical page tree. Use Print → Save as PDF for exact layout and fonts.</small>
        </button>` : `
        <button type="button" class="ss-export-card" data-dg-export="pptx">
          <b>.pptx · Editable PowerPoint deck</b>
          <small>Native text, shapes, charts and speaker notes on a fixed 16:9 canvas.</small>
        </button>
        <button type="button" class="ss-export-card" data-dg-export="pdf">
          <b>Print / PDF</b>
          <small>Fixed-aspect slides. Use Print → Save as PDF for exact layout and fonts.</small>
        </button>`}
      </div>
      ${warnings ? `<ul class="ss-audit-list">${warnings}</ul>` : ''}
    </div>
    <div class="ds-sec">
      <h4>Storage</h4>
      <div class="ss-note ${snap.persistence === 'account' ? 'ss-note-ok' : 'ss-note-warn'}">${escapeHtml(snap.persistence === 'account' ? 'Saved to your account. Documents and decks reopen when you sign in on this device.' : 'Guest session only — documents and decks stay in this tab and clear when it closes. Sign in to keep them.')}</div>
    </div>`;
}

/** Full inner HTML for the shared right sidebar when a document or deck is active. */
export function renderDocgenSidebarHtml(snap: DocgenSnapshot, ui: DocgenSidebarUi = {}): string {
  if (!snap.kind) return '';
  const panel = ui.panel || 'preview';
  let body = '';
  if (panel === 'outline') body = outlineHtml(snap);
  else if (panel === 'theme') body = themeHtml(snap);
  else if (panel === 'export') body = exportHtml(snap, ui);
  else body = previewHtml(snap);
  let diagnostics = '';
  if (panel === 'preview' && snap.kind === 'document' && snap.document) {
    const d = inspectDocumentLayout(paginateDocument(snap.document));
    if (d.warnings.length) diagnostics = `<div class="ss-note ss-note-warn">${d.overflows ? `${d.overflows} critical overflow(s). ` : ''}${d.warnings.length} layout warning(s) — open the outline and inspect before export.</div>`;
  } else if (panel === 'preview' && snap.kind === 'deck' && snap.deck) {
    const layout = solveDeck(snap.deck);
    const d = inspectDeckLayout(layout);
    const lint = lintDeck(layout);
    if (d.diagnostics.length || lint.length) diagnostics = `<div class="ss-note ss-note-warn">${d.overflowCount ? `${d.overflowCount} overflowing slide(s). ` : ''}${lint.length} quality warning(s). Repair the failing zone or split the slide.</div>`;
  }
  const message = ui.message ? `<div class="ss-note ${ui.messageKind === 'bad' ? 'ss-note-bad' : 'ss-note-ok'}">${escapeHtml(ui.message)}</div>` : '';
  return `
    <div class="rd-panel ds-panel ss-panel dg-panel" data-ds-panel="docgen-${escapeHtml(panel)}" data-dg-panel="${escapeHtml(panel)}">
      ${headHtml(snap, panel)}
      <div class="ds-body ss-body dg-body">
        ${message}${diagnostics}
        ${body}
      </div>
    </div>`;
}

export function docgenPillText(snap: DocgenSnapshot): string {
  if (snap.kind === 'document' && snap.document) return `Document ready in sidebar: ${snap.document.metadata.title} · ${snap.document.sectionOrder.length} section(s).`;
  if (snap.kind === 'deck' && snap.deck) return `Presentation ready in sidebar: ${snap.deck.metadata.title} · ${snap.deck.slideOrder.length} slide(s).`;
  return 'No document or presentation open.';
}
