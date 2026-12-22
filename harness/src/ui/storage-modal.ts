/* Models & Storage modal, Runtime Status pill and Guest badge.
   - Runtime status pill: Idle / Loading / Running / Offloaded / Recovering. Click → Models & Storage.
   - Modal lists every manifest: download size, cached bytes, loaded state, Offload GPU (keeps files)
     and an explicit Delete from disk button (with confirmation). Storage usage bar + persist state.
   - Guest badge: "Guest mode — sign in to save chats & settings" (hidden when logged in). */
import type { ModelManifest, RuntimeSnapshot, SlotId, SlotState } from '../types';
import type { QuiktoolsResourceScheduler } from '../models/scheduler';
import type { ModelMetaEntry } from '../models/cache-meta';
import { escapeHtml } from '../util/misc';
import { formatBytes } from '../context/attachment-utils';
import { confirmDialog } from './confirm';
import { getBreadcrumbBadgeHost, observeBreadcrumbHost } from './topbar';

/* ------------------------------- pure helpers ------------------------------- */

const STATE_PRIORITY: Record<SlotState, number> = {
  running: 7,
  loading: 6,
  recovering: 5,
  failed: 4,
  ready: 3,
  unloading: 2,
  offloaded: 1,
  idle: 0,
};

/** Short label for the runtime status pill from a scheduler snapshot. */
export function slotPillText(snaps: RuntimeSnapshot[]): { text: string; state: SlotState; title: string } {
  const list = Array.isArray(snaps) ? snaps : [];
  if (!list.length) return { text: 'Idle', state: 'idle', title: 'No model is loaded.' };
  const top = list.slice().sort((a, b) => STATE_PRIORITY[b.state] - STATE_PRIORITY[a.state])[0]!;
  const active = list.find((s) => s.state === 'running' || s.state === 'loading' || s.state === 'recovering');
  const target = active || top;
  const titleParts = list.map((s) => `${s.slot}: ${s.state}${s.loadedModelId ? ` (${s.loadedModelId})` : ''}`);
  const title = `${titleParts.join(' · ')}. Click for Models & Storage.`;
  if (target.state === 'running') return { text: target.slot === 'imggen' ? 'Generating image' : target.slot === 'vision' ? 'Running vision' : 'Running', state: 'running', title };
  if (target.state === 'loading') return { text: `Loading${target.percent ? ` ${Math.round(target.percent)}%` : ''}`, state: 'loading', title };
  if (target.state === 'recovering') return { text: 'Recovering', state: 'recovering', title };
  if (target.state === 'failed') return { text: 'Error', state: 'failed', title };
  if (target.state === 'ready') return { text: 'Ready', state: 'ready', title };
  if (target.state === 'unloading') return { text: 'Offloading', state: 'unloading', title };
  if (list.some((s) => s.state === 'offloaded')) return { text: 'Offloaded', state: 'offloaded', title };
  return { text: 'Idle', state: 'idle', title };
}

export function storageBarPercent(usage: number, quota: number): number {
  if (!quota || quota <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((usage / quota) * 100)));
}

export function modelRowState(manifest: ModelManifest, cachedBytes: Record<string, number>, snaps: RuntimeSnapshot[]): { cached: boolean; cachedBytes: number; loadedSlot: SlotId | null; loaded: boolean; taskLabel: string } {
  const bytes = Number(cachedBytes[manifest.id] || 0);
  const hit = (snaps || []).find((s) => s.loadedModelId === manifest.id);
  const slotForTask: Record<string, SlotId> = { chat: 'chat', vision_bg: 'vision', vision_inpaint: 'vision', vision_upscale: 'vision', image_gen: 'imggen' };
  const fallbackSlot = (snaps || []).find((s) => s.slot === slotForTask[manifest.task] && s.desiredModelId === manifest.id);
  const loadedSlot = hit ? hit.slot : (fallbackSlot && fallbackSlot.state === 'ready' ? fallbackSlot.slot : null);
  const TASK_LABEL: Record<string, string> = {
    chat: 'Chat', vision_bg: 'Background removal', vision_inpaint: 'Object erase', vision_upscale: 'Upscale', image_gen: 'Image generation', embedding: 'Embeddings',
  };
  return {
    cached: bytes > 0,
    cachedBytes: bytes,
    loadedSlot,
    loaded: Boolean(loadedSlot),
    taskLabel: TASK_LABEL[manifest.task] || manifest.task,
  };
}

/* ------------------------------ runtime pill ------------------------------ */

export function mountRuntimePill(scheduler: QuiktoolsResourceScheduler, onOpen: () => void): void {
  if (typeof document === 'undefined') return;
  let btn: HTMLButtonElement | null = null;
  let label: HTMLElement | null = null;
  let subscribed = false;
  let timer = 0;
  let latest: RuntimeSnapshot[] = scheduler.snapshot();

  const paint = (): void => {
    timer = 0;
    if (!btn) return;
    const info = slotPillText(latest);
    btn.dataset.state = info.state;
    btn.title = info.title;
    btn.setAttribute('aria-label', `Runtime status: ${info.text}. Open Models and Storage.`);
    if (label) label.textContent = info.text;
  };

  const onSnap = (snaps: RuntimeSnapshot[]): void => {
    latest = snaps;
    if (!timer) timer = window.setTimeout(paint, 80);
  };

  const ensureMounted = (): void => {
    const host = getBreadcrumbBadgeHost();
    if (!host) return;
    const existing = document.getElementById('qtRuntimePill') as HTMLButtonElement | null;
    if (existing && existing.parentElement === host) {
      btn = existing;
      label = btn.querySelector('.qt-pill-label') as HTMLElement | null;
      return;
    }
    if (!btn) {
      btn = existing || document.createElement('button');
      btn.type = 'button';
      btn.id = 'qtRuntimePill';
      btn.className = 'qt-pill qt-runtime-pill';
      btn.dataset.qtPill = 'runtime';
      if (!btn.querySelector('.qt-pill-label')) {
        btn.innerHTML = '<span class="qt-pill-dot" aria-hidden="true"></span><span class="qt-pill-label">Idle</span>';
      }
      label = btn.querySelector('.qt-pill-label') as HTMLElement | null;
      btn.addEventListener('click', () => onOpen());
    }
    latest = scheduler.snapshot();
    paint();
    host.appendChild(btn);
    if (!subscribed) {
      subscribed = true;
      scheduler.subscribe(onSnap);
    }
  };

  observeBreadcrumbHost(ensureMounted);
}

/* ------------------------------- guest badge ------------------------------- */

let guestAuthStateFn: (() => boolean) | null = null;
let guestAuthSubscribed = false;

export function mountGuestBadge(isLoggedIn: () => boolean, onAuthChange: (fn: () => void) => void): void {
  if (typeof document === 'undefined') return;
  guestAuthStateFn = isLoggedIn;

  const paintChip = (): void => {
    const chip = document.getElementById('userChipBtn');
    const copy = chip ? chip.querySelector('.user-copy') : null;
    if (!chip || !copy) return;
    let badge = document.getElementById('qtGuestBadge');
    if (!badge || badge.parentElement !== copy) {
      badge = badge || document.createElement('span');
      badge.id = 'qtGuestBadge';
      badge.className = 'qt-guest-pill-copy';
      badge.innerHTML = '<b>Guest mode</b><small>Sign in to save chats &amp; settings</small>';
      copy.appendChild(badge);
    }
    const logged = guestAuthStateFn ? guestAuthStateFn() : false;
    chip.classList.toggle('is-guest', !logged);
    badge.hidden = logged;
    badge.style.display = logged ? 'none' : '';
    if (!logged) {
      chip.title = 'Guest mode: chats and settings are kept only in this tab. Sign in to save them. Models stay cached on this device either way.';
    } else {
      chip.removeAttribute('title');
    }
  };

  paintChip();
  if (!guestAuthSubscribed) {
    guestAuthSubscribed = true;
    onAuthChange(paintChip);
    const iv = window.setInterval(() => {
      if (document.getElementById('qtGuestBadge')) {
        paintChip();
        window.clearInterval(iv);
      } else {
        paintChip();
      }
    }, 300);
    window.setTimeout(() => window.clearInterval(iv), 15000);
  }
}

/* ---------------------------- Models & Storage modal ---------------------------- */

export interface StorageModalDeps {
  scheduler: QuiktoolsResourceScheduler;
  manifests: ModelManifest[];
  refreshStorage: () => Promise<{ quota: number; usage: number; free: number }>;
  listMeta: () => Promise<ModelMetaEntry[]>;
}

const TASK_ORDER: Record<string, number> = { chat: 0, vision_bg: 1, vision_inpaint: 2, vision_upscale: 3, image_gen: 4, embedding: 5 };

export function openStorageModal(deps: StorageModalDeps): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById('qtStorageBackdrop');
  if (existing) existing.remove();
  const backdrop = document.createElement('div');
  backdrop.className = 'qt-modal-backdrop';
  backdrop.id = 'qtStorageBackdrop';
  backdrop.innerHTML = `
    <div class="qt-modal qt-storage-modal" role="dialog" aria-modal="true" aria-labelledby="qtStorageTitle">
      <div class="qt-storage-head">
        <h3 id="qtStorageTitle">Models &amp; Storage</h3>
        <button type="button" class="qt-storage-close" data-qt-storage-close aria-label="Close">✕</button>
      </div>
      <div data-qt-storage-body>
        <p class="qt-storage-note">Loading storage details…</p>
      </div>
    </div>`;
  let closed = false;
  let unsub: (() => void) | null = null;
  let refreshTimer = 0;
  let busy = false;

  const close = (): void => {
    if (closed) return;
    closed = true;
    if (refreshTimer) window.clearTimeout(refreshTimer);
    document.removeEventListener('keydown', onKey, true);
    if (unsub) unsub();
    backdrop.remove();
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') { ev.preventDefault(); close(); }
  };

  const toast = (message: string, kind?: string): void => {
    try {
      const fn = (window as unknown as { toast?: (m: string, k?: string) => void }).toast;
      if (typeof fn === 'function') fn(message, kind);
    } catch { /* optional */ }
  };

  async function render(): Promise<void> {
    if (closed) return;
    const body = backdrop.querySelector('[data-qt-storage-body]') as HTMLElement | null;
    if (!body) return;
    let usage = 0; let quota = 0; let free = 0;
    try {
      const est = await deps.refreshStorage();
      usage = est.usage; quota = est.quota; free = est.free;
    } catch { /* ignore */ }
    let metaList: ModelMetaEntry[] = [];
    try { metaList = await deps.listMeta(); } catch { metaList = []; }
    const cachedBytes: Record<string, number> = {};
    for (const meta of metaList) cachedBytes[meta.modelId] = Math.max(Number(meta.bytes) || 0, 1);
    const snaps = deps.scheduler.snapshot();
    let persisted: boolean | null = null;
    try {
      if (navigator.storage && typeof navigator.storage.persisted === 'function') persisted = await navigator.storage.persisted();
    } catch { persisted = null; }
    if (closed) return;

    const pct = storageBarPercent(usage, quota);
    const persistText = persisted === true ? 'Persistent storage is on (the browser will not clear model files on its own).' : persisted === false ? 'Persistent storage was not granted; the browser may clear cached models if space runs low.' : '';
    const storageHtml = `
      <div class="qt-storage-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
      <p class="qt-storage-note">${quota > 0 ? `${formatBytes(usage)} used of ${formatBytes(quota)} available (${pct}%) · ${formatBytes(free)} free.` : 'Storage estimate is not available in this browser.'} ${escapeHtml(persistText)}</p>`;

    const slotLabels: Record<SlotId, string> = { chat: 'Chat model', vision: 'Vision model', imggen: 'Image generation', voice: 'Voice model' };
    const slotRows = snaps.map((s) => {
      const canOffload = s.state === 'ready' || s.state === 'running' || s.state === 'recovering' || s.state === 'failed';
      return `<div class="qt-model-row${s.loadedModelId ? ' is-loaded' : ''}">
        <div class="qt-model-info">
          <b>${escapeHtml(slotLabels[s.slot] || s.slot)} <span class="qt-model-tag">${escapeHtml(s.state)}</span></b>
          <small>${s.loadedModelId ? `Loaded: ${escapeHtml(s.loadedModelId)}${s.device ? ` · ${escapeHtml(s.device)}` : ''}` : s.desiredModelId ? `Selected: ${escapeHtml(s.desiredModelId)} (not loaded)` : 'Nothing selected'}${s.stage ? ` · ${escapeHtml(s.stage)}` : ''}</small>
        </div>
        <div class="qt-model-actions">
          ${canOffload ? `<button type="button" class="btn mini" data-qt-offload="${s.slot}">Offload GPU</button>` : ''}
        </div>
      </div>`;
    }).join('');

    const manifests = deps.manifests.slice().sort((a, b) => (TASK_ORDER[a.task] ?? 9) - (TASK_ORDER[b.task] ?? 9));
    const modelRows = manifests.map((m) => {
      const st = modelRowState(m, cachedBytes, snaps);
      return `<div class="qt-model-row${st.loaded ? ' is-loaded' : ''}">
        <div class="qt-model-info">
          <b>${escapeHtml(m.displayName)}${st.cached ? '<span class="qt-model-tag is-cached">On disk</span>' : ''}${st.loaded ? '<span class="qt-model-tag is-loaded">In memory</span>' : ''}${m.experimental ? '<span class="qt-model-tag is-exp">Experimental</span>' : ''}</b>
          <small>${escapeHtml(m.id)} · ${escapeHtml(st.taskLabel)} · download ${formatBytes(m.downloadBytes)}${st.cached ? ` · cached ${formatBytes(st.cachedBytes)}` : ''} · needs ${escapeHtml(m.minDeviceTier)} tier${m.note ? ` · ${escapeHtml(m.note)}` : ''}</small>
        </div>
        <div class="qt-model-actions">
          ${st.cached ? `<button type="button" class="btn mini qt-danger" data-qt-delete="${escapeHtml(m.id)}" data-qt-name="${escapeHtml(m.displayName)}">Delete from disk</button>` : ''}
        </div>
      </div>`;
    }).join('');

    body.innerHTML = `
      ${storageHtml}
      <div class="qt-storage-actions"><button type="button" class="btn mini ghost" data-qt-storage-refresh>Refresh</button></div>
      <div class="qt-section-title">Active runtimes</div>
      <div class="qt-storage-list">${slotRows || '<p class="qt-storage-note">No runtime slots.</p>'}</div>
      <div class="qt-section-title">Models on this device</div>
      <p class="qt-storage-note">Offloading frees GPU memory but keeps cached files on disk. Delete removes the downloaded files from this browser only. Cached models are shared by guests and signed-in users on this device.</p>
      <div class="qt-storage-list">${modelRows}</div>`;
  }

  const scheduleRender = (): void => {
    if (closed) return;
    if (refreshTimer) window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => { refreshTimer = 0; void render(); }, 140);
  };

  backdrop.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (target === backdrop || target.closest('[data-qt-storage-close]')) { close(); return; }
    if (target.closest('[data-qt-storage-refresh]')) { void render(); return; }
    const offloadBtn = target.closest('[data-qt-offload]') as HTMLElement | null;
    if (offloadBtn) {
      if (busy) return;
      busy = true;
      const slot = (offloadBtn.dataset.qtOffload || 'chat') as SlotId;
      void deps.scheduler.offload(slot, 'user').catch((err) => toast(String((err as Error)?.message || err || 'Could not offload the model.'), 'bad')).finally(() => {
        busy = false;
        scheduleRender();
      });
      return;
    }
    const delBtn = target.closest('[data-qt-delete]') as HTMLElement | null;
    if (delBtn) {
      const id = delBtn.dataset.qtDelete || '';
      const name = delBtn.dataset.qtName || id;
      if (!id) return;
      void (async () => {
        const ok = await confirmDialog({
          title: `Delete ${name} from this browser?`,
          message: 'This removes the downloaded model files from the disk cache. You will need to download them again to use this model. Chats, documents and workspace files are not touched.',
          confirmLabel: 'Delete from disk',
        });
        if (!ok) return;
        busy = true;
        try {
          await deps.scheduler.deleteModel(id);
          toast(`${name} was deleted from this browser.`, 'ok');
        } catch (err) {
          toast(String((err as Error)?.message || err || 'The model could not be deleted.'), 'bad');
        } finally {
          busy = false;
          scheduleRender();
        }
      })();
    }
  });

  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(backdrop);
  unsub = deps.scheduler.subscribe(() => scheduleRender());
  void render();
}

/* ------------------------------- privacy pill ------------------------------- */

export function markPrivacyPill(el: HTMLElement, mode: string): void {
  el.dataset.privacy = mode;
  el.dataset.mode = mode;
}
