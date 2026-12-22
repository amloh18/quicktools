/* Inline chat affordances: collapsible Tool Activity pill and Artifact cards.
   Cards are rendered inside existing chat bubbles; clicks are handled by one delegated listener. */
import type { ArtifactCard, StoredArtifact, ToolActivityStep } from '../types';
import { escapeHtml, dataUrlToBlob, downloadBlob, safeFileName } from '../util/misc';

const artifactStore = new Map<string, ArtifactCard>();
const regenPrompts = new Map<string, string>();

function normalizeStored(a: ArtifactCard | StoredArtifact): StoredArtifact {
  const anyA = a as ArtifactCard & { createdAt?: string };
  return {
    id: anyA.id,
    kind: anyA.kind,
    title: anyA.title,
    subtitle: anyA.subtitle,
    openRoute: anyA.openRoute,
    downloadName: anyA.downloadName,
    mime: anyA.mime,
    text: typeof anyA.text === 'string' ? anyA.text.slice(0, 400000) : undefined,
    dataUrl: typeof anyA.dataUrl === 'string' && anyA.dataUrl.length <= 6000000 ? anyA.dataUrl : undefined,
    url: anyA.url,
    regeneratePrompt: anyA.regeneratePrompt,
    createdAt: anyA.createdAt || new Date().toISOString(),
  };
}

export function serializeArtifacts(artifacts: Array<ArtifactCard | StoredArtifact>): StoredArtifact[] {
  return (artifacts || []).map(normalizeStored);
}

export function registerArtifacts(artifacts: Array<ArtifactCard | StoredArtifact>): void {
  (artifacts || []).forEach((a) => {
    if (!a || !a.id) return;
    artifactStore.set(a.id, { ...(a as ArtifactCard) });
    if (a.regeneratePrompt) regenPrompts.set(a.id, a.regeneratePrompt);
  });
}

export function registerStoredArtifacts(messages: Array<{ artifacts?: StoredArtifact[] }>): void {
  (messages || []).forEach((m) => {
    if (m && Array.isArray(m.artifacts)) registerArtifacts(m.artifacts);
  });
}

export function getArtifact(id: string): ArtifactCard | null {
  return artifactStore.get(id) || null;
}

export function downloadArtifactById(id: string): boolean {
  const a = artifactStore.get(id);
  if (!a) return false;
  const name = a.downloadName || `${safeFileName(a.title || 'artifact')}`;
  try {
    if (a.dataUrl) {
      downloadBlob(dataUrlToBlob(a.dataUrl), name);
      return true;
    }
    if (a.text != null) {
      downloadBlob(new Blob([a.text], { type: a.mime || 'text/plain;charset=utf-8' }), name);
      return true;
    }
    if (a.url) {
      window.open(a.url, '_blank', 'noopener');
      return true;
    }
  } catch { /* fall through */ }
  return false;
}

const KIND_LABEL: Record<string, string> = {
  invoice: 'Invoice',
  document: 'Document',
  spreadsheet: 'Spreadsheet',
  image: 'Image',
  pdf: 'PDF',
  zip: 'ZIP',
  generated_image: 'Generated image',
  web: 'Web',
  extract: 'Extract',
};

export function renderActivityHtml(steps: ToolActivityStep[]): string {
  if (!Array.isArray(steps) || !steps.length) return '';
  const running = steps.some((s) => s.status === 'running');
  const summaryText = steps.map((s) => s.label.replace(/…$/, '')).filter(Boolean).join(' → ');
  const statusClass = running ? 'is-running' : steps.some((s) => s.status === 'error' || s.status === 'blocked') ? 'is-bad' : 'is-done';
  const items = steps.map((s) => {
    const mark = s.status === 'running' ? '●' : s.status === 'error' || s.status === 'blocked' ? '✕' : s.status === 'confirm' ? '?' : '✓';
    return `<li class="qt-step is-${escapeHtml(s.status)}"><span class="qt-step-mark" aria-hidden="true">${mark}</span><span>${escapeHtml(s.label)}</span>${s.detail ? `<small>${escapeHtml(String(s.detail).slice(0, 160))}</small>` : ''}</li>`;
  }).join('');
  return `<details class="qt-activity ${statusClass}"${running ? ' open' : ''}>
    <summary><span class="qt-activity-dot" aria-hidden="true"></span><span class="qt-activity-summary">${escapeHtml(summaryText || (running ? 'Working…' : 'Tool activity'))}</span></summary>
    <ul class="qt-steps">${items}</ul>
  </details>`;
}

export function renderArtifactsHtml(artifacts: Array<ArtifactCard | StoredArtifact>): string {
  if (!Array.isArray(artifacts) || !artifacts.length) return '';
  return artifacts.map((raw) => {
    const a = normalizeStored(raw);
    const kind = KIND_LABEL[a.kind] || a.kind;
    const canPreviewImage = a.dataUrl && /^data:image\//i.test(a.dataUrl) && (a.kind === 'image' || a.kind === 'generated_image');
    const hasDownload = Boolean(a.dataUrl || a.text != null);
    const canRegen = Boolean(a.regeneratePrompt);
    const safeUrl = a.url && /^https?:\/\//i.test(a.url) ? a.url : '';
    const openLink = safeUrl ? `<a class="btn mini ghost qt-artifact-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer nofollow">Open source</a>` : '';
    return `<div class="qt-artifact" data-qt-artifact-id="${escapeHtml(a.id)}">
      ${canPreviewImage ? `<div class="qt-artifact-thumb"><img src="${escapeHtml(a.dataUrl || '')}" alt="${escapeHtml(a.title)}" loading="lazy" /></div>` : ''}
      <div class="qt-artifact-body">
        <div class="qt-artifact-meta"><span class="qt-artifact-kind">${escapeHtml(kind)}</span><b>${escapeHtml(a.title)}</b>${a.subtitle ? `<small>${escapeHtml(a.subtitle)}</small>` : ''}</div>
        <div class="qt-artifact-actions">
          ${a.openRoute ? `<button type="button" class="btn mini" data-qt-artifact-open="${escapeHtml(a.id)}" data-route="${escapeHtml(a.openRoute)}">Open in Tool</button>` : ''}
          ${openLink}
          ${hasDownload ? `<button type="button" class="btn mini" data-qt-artifact-dl="${escapeHtml(a.id)}">Download</button>` : ''}
          ${canRegen ? `<button type="button" class="btn mini ghost" data-qt-artifact-regen="${escapeHtml(a.id)}">Regenerate</button>` : ''}
        </div>
      </div>
    </div>`;
  }).join('');
}

export function renderMessageExtras(activity?: ToolActivityStep[], artifacts?: Array<ArtifactCard | StoredArtifact>): string {
  const a = Array.isArray(activity) && activity.length ? renderActivityHtml(activity) : '';
  const b = Array.isArray(artifacts) && artifacts.length ? renderArtifactsHtml(artifacts) : '';
  return `${a}${b}`;
}

let handlersInstalled = false;

export function installArtifactHandlers(): void {
  if (handlersInstalled || typeof document === 'undefined') return;
  handlersInstalled = true;
  document.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target || !target.closest) return;
    const openBtn = target.closest('[data-qt-artifact-open]') as HTMLElement | null;
    if (openBtn) {
      const route = openBtn.dataset.route || '';
      if (route) {
        const anchor = document.createElement('a');
        anchor.href = route;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
      return;
    }
    const dlBtn = target.closest('[data-qt-artifact-dl]') as HTMLElement | null;
    if (dlBtn) {
      const id = dlBtn.dataset.qtArtifactDl || '';
      if (!downloadArtifactById(id)) {
        const fn = (window as unknown as { toast?: (m: string, k?: string) => void }).toast;
        if (typeof fn === 'function') fn('This artifact is no longer available. Run the action again.', 'bad');
      }
      return;
    }
    const regenBtn = target.closest('[data-qt-artifact-regen]') as HTMLElement | null;
    if (regenBtn) {
      const id = regenBtn.dataset.qtArtifactRegen || '';
      const prompt = regenPrompts.get(id) || (artifactStore.get(id) && artifactStore.get(id)!.regeneratePrompt) || '';
      if (prompt) {
        document.dispatchEvent(new CustomEvent('quiktools:regenerate', { detail: { prompt, artifactId: id } }));
      }
    }
  });
}
