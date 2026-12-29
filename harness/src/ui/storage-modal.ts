/* Models & Storage sidebar, Runtime Status pill and Guest badge.
   - Runtime status pill: Idle / Loading / Running / Offloaded / Recovering. Click → Models & Storage sidebar.
   - Sidebar lists every manifest grouped under its category (Chat, Voice, Vision, Image generation,
     Embeddings), with real cached bytes from Cache Storage, active runtimes with Cancel / Offload,
     and an explicit Delete from disk button (with confirmation).
   - Storage bar + real split: model files vs other site data + persist state.
   - Guest badge: "Guest mode — sign in to save chats & settings" (hidden when logged in). */
import type { ModelManifest, RuntimeSnapshot, SlotId, SlotState } from '../types';
import type { QuiktoolsResourceScheduler } from '../models/scheduler';
import {
  reconcileModelCaches,
  type ModelMetaEntry,
  type CacheInventory,
} from '../models/cache-meta';
import { probeDevice } from '../models/device';
import { MODEL_CATEGORY_INFO } from '../models/manifest';
import { assessCatalogue, checkBrowserSupport, type ModelCompatibility } from '../models/compatibility';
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
  if (target.state === 'loading') {
    const label = target.loadState === 'DOWNLOADING'
      ? `Downloading${target.percent ? ` ${Math.round(target.percent)}%` : ''}`
      : target.loadState === 'CHECKING_CACHE'
        ? 'Checking storage'
        : target.loadState === 'VERIFYING'
          ? 'Verifying'
          : target.loadState === 'INITIALIZING_GPU'
            ? 'Initializing GPU'
            : (target.loadState === 'LOADING_FROM_CACHE' || target.loadState === 'CACHE_HIT')
              ? `Loading cached${target.percent ? ` ${Math.round(target.percent)}%` : ''}`
              : `Loading${target.percent ? ` ${Math.round(target.percent)}%` : ''}`;
    return { text: label, state: 'loading', title };
  }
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

export function modelRowState(
  manifest: ModelManifest,
  cachedBytes: Record<string, number>,
  snaps: RuntimeSnapshot[],
  partialModels?: Record<string, boolean>,
): { cached: boolean; partial: boolean; cachedBytes: number; loadedSlot: SlotId | null; loaded: boolean; loading: boolean; taskLabel: string } {
  const bytes = Number(cachedBytes[manifest.id] || 0);
  const partial = Boolean(partialModels && partialModels[manifest.id] && bytes > 0);
  const hit = (snaps || []).find((s) => s.loadedModelId === manifest.id);
  const isLoading = Boolean(hit && hit.state === 'loading');
  const slotForTask: Record<string, SlotId> = { chat: 'chat', vision_bg: 'vision', vision_inpaint: 'vision', vision_upscale: 'vision', image_gen: 'imggen', voice_asr: 'voice' };
  const fallbackSlot = (snaps || []).find((s) => s.slot === slotForTask[manifest.task] && s.desiredModelId === manifest.id);
  const loadedSlot = hit && !isLoading ? hit.slot : (fallbackSlot && fallbackSlot.state === 'ready' ? fallbackSlot.slot : null);
  const TASK_LABEL: Record<string, string> = {
    chat: 'Chat', vision_bg: 'Background removal', vision_inpaint: 'Object erase', vision_upscale: 'Upscale', image_gen: 'Image generation',
    voice_asr: 'Voice', embedding: 'Embeddings',
  };
  return {
    cached: bytes > 0 && !partial,
    partial,
    cachedBytes: bytes,
    loadedSlot,
    loaded: Boolean(loadedSlot),
    loading: isLoading,
    taskLabel: TASK_LABEL[manifest.task] || manifest.task,
  };
}

export interface ModelCategoryGroup {
  key: string;
  title: string;
  subtitle: string;
  models: ModelManifest[];
}

const MODEL_CATEGORIES: Array<{ key: string; title: string; subtitle: string; match: (m: ModelManifest) => boolean }> = [
  { key: 'lite', title: MODEL_CATEGORY_INFO.lite.title, subtitle: MODEL_CATEGORY_INFO.lite.subtitle, match: (m) => m.task === 'chat' && (m.category || 'lite') === 'lite' },
  { key: 'standard', title: MODEL_CATEGORY_INFO.standard.title, subtitle: MODEL_CATEGORY_INFO.standard.subtitle, match: (m) => m.task === 'chat' && m.category === 'standard' },
  { key: 'advanced', title: MODEL_CATEGORY_INFO.advanced.title, subtitle: MODEL_CATEGORY_INFO.advanced.subtitle, match: (m) => m.task === 'chat' && m.category === 'advanced' },
  { key: 'voice', title: 'Voice models', subtitle: 'Speech recognition and translation', match: (m) => m.task === 'voice_asr' },
  { key: 'vision', title: 'Vision models', subtitle: 'Background removal, erase and upscale', match: (m) => ['vision_bg', 'vision_inpaint', 'vision_upscale'].includes(m.task) },
  { key: 'image', title: 'Image generation models', subtitle: 'Create images on your device', match: (m) => m.task === 'image_gen' },
  { key: 'embedding', title: 'Embedding models', subtitle: 'Local search and memory', match: (m) => m.task === 'embedding' },
];

/** Group model manifests under their category banner for the Models & Storage sidebar. */
export function groupModelsByCategory(manifests: ModelManifest[]): ModelCategoryGroup[] {
  const list = Array.isArray(manifests) ? manifests : [];
  const groups: ModelCategoryGroup[] = [];
  const used = new Set<string>();
  for (const cat of MODEL_CATEGORIES) {
    const models = list.filter((m) => cat.match(m));
    if (!models.length) continue;
    models.forEach((m) => used.add(m.id));
    groups.push({ key: cat.key, title: cat.title, subtitle: cat.subtitle, models });
  }
  const rest = list.filter((m) => !used.has(m.id));
  if (rest.length) groups.push({ key: 'other', title: 'Other models', subtitle: 'Additional local models', models: rest });
  return groups;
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

/* ---------------------------- Models & Storage sidebar ---------------------------- */

export interface StorageModalDeps {
  scheduler: QuiktoolsResourceScheduler;
  manifests: ModelManifest[];
  refreshStorage: () => Promise<{ quota: number; usage: number; free: number }>;
  listMeta: () => Promise<ModelMetaEntry[]>;
  /** Real Cache Storage scan grouped by manifest id. */
  scanCaches?: () => Promise<CacheInventory>;
}

const SLOT_LABELS: Record<SlotId, string> = { chat: 'Chat model', vision: 'Vision model', imggen: 'Image generation', voice: 'Voice model' };

let activeCleanup: (() => void) | null = null;
let activeHost: HTMLElement | null = null;

export function unmountStorageSidebar(): void {
  if (activeCleanup) {
    const fn = activeCleanup;
    activeCleanup = null;
    try { fn(); } catch { /* ignore */ }
  }
  if (activeHost && activeHost.querySelector('.qt-storage-panel')) {
    try { activeHost.replaceChildren(); } catch { /* ignore */ }
  }
  if (typeof document !== 'undefined') {
    document.body.classList.remove('models-sidebar-open');
  }
  activeHost = null;
}

/** Render the Models & Storage panel inside the app's right push sidebar host. */
export function mountStorageSidebar(host: HTMLElement, deps: StorageModalDeps): void {
  if (!host || typeof document === 'undefined') return;
  if (activeCleanup) {
    const fn = activeCleanup;
    activeCleanup = null;
    try { fn(); } catch { /* ignore */ }
  }
  activeHost = host;

  const panel = document.createElement('div');
  panel.className = 'rd-panel qt-storage-panel';
  panel.innerHTML = `
    <div class="rd-head">
      <div class="rd-title"><h2>Models &amp; Storage</h2></div>
      <div class="rd-head-actions">
        <button type="button" class="btn mini ghost" data-qt-storage-refresh>Refresh</button>
        <button type="button" class="icon-btn" data-qt-storage-close aria-label="Close models and storage" title="Close">✕</button>
      </div>
    </div>
    <div class="rd-list qt-storage-body" data-qt-storage-body>
      <p class="qt-storage-note">Loading storage details…</p>
    </div>`;
  host.replaceChildren(panel);

  const body = panel.querySelector('[data-qt-storage-body]') as HTMLElement | null;
  let closed = false;
  let refreshTimer = 0;
  let busy = false;
  let scan: CacheInventory | null = null;
  let scanAt = 0;
  let scanStale = true;
  let lastStates = '';
  let renderSeq = 0;

  const toast = (message: string, kind?: string): void => {
    try {
      const fn = (window as unknown as { toast?: (m: string, k?: string) => void }).toast;
      if (typeof fn === 'function') fn(message, kind);
    } catch { /* optional */ }
  };

  const closeSidebar = (): void => {
    const rs = (window as unknown as { QDRightSidebar?: { setMode?: (m: string) => void; getMode?: () => string } }).QDRightSidebar;
    if (rs && typeof rs.setMode === 'function' && (!rs.getMode || rs.getMode() === 'models')) {
      rs.setMode('none');
    } else {
      unmountStorageSidebar();
    }
  };

  async function refreshScan(force = false): Promise<CacheInventory | null> {
    if (!deps.scanCaches) return null;
    if (!force && scan && Date.now() - scanAt < 1200) return scan;
    try {
      scan = await deps.scanCaches();
      scanAt = Date.now();
      scanStale = false;
    } catch {
      scan = null;
    }
    return scan;
  }

  async function render(forceScan = false): Promise<void> {
    if (closed || !body) return;
    const seq = ++renderSeq;
    if (forceScan) scanStale = true;
    if (scanStale || !scan) await refreshScan(true);

    let usage = 0; let quota = 0; let free = 0;
    try {
      const est = await deps.refreshStorage();
      usage = est.usage; quota = est.quota; free = est.free;
    } catch { /* ignore */ }
    let metaList: ModelMetaEntry[] = [];
    let evictedList: ModelMetaEntry[] = [];
    let updatesMap = new Map<string, { installedVersion: string; latestVersion: string }>();
    try {
      const reconciled = await reconcileModelCaches(deps.manifests);
      metaList = reconciled.installed;
      evictedList = reconciled.evicted;
      for (const u of reconciled.updatesAvailable) updatesMap.set(u.modelId, u);
    } catch {
      try { metaList = await deps.listMeta(); } catch { metaList = []; }
    }
    const deviceCaps = await probeDevice(true).catch(() => null);
    const browserSupport = deviceCaps ? checkBrowserSupport(deviceCaps) : checkBrowserSupport();
    let persisted: boolean | null = null;
    try {
      if (navigator.storage && typeof navigator.storage.persisted === 'function') persisted = await navigator.storage.persisted();
    } catch { persisted = null; }
    if (closed || !body || seq !== renderSeq) return;

    const cachedBytes: Record<string, number> = {};
    const partialModels: Record<string, boolean> = {};
    if (scan && scan.scanned) {
      for (const m of deps.manifests) {
        const entry = scan.byModel[m.id];
        const bytes = Number(entry?.bytes || 0);
        if (bytes > 0) {
          cachedBytes[m.id] = bytes;
          if (entry?.partial) partialModels[m.id] = true;
        }
      }
    } else {
      for (const meta of metaList) cachedBytes[meta.modelId] = Math.max(Number(meta.bytes) || 0, 1);
    }
    const cachedIds = new Set(Object.keys(cachedBytes).filter((id) => !partialModels[id]));
    const compatMap: Map<string, ModelCompatibility> = deviceCaps
      ? assessCatalogue(deps.manifests, deviceCaps, cachedIds)
      : new Map();
    const metaById = new Map(metaList.map((m) => [m.modelId, m]));

    const metaModelBytes = metaList.reduce((sum, meta) => sum + Math.max(Number(meta.bytes) || 0, 0), 0);
    const modelBytes = scan && scan.scanned ? scan.totalBytes : metaModelBytes;
    const otherBytes = Math.max(0, usage - modelBytes);
    const snaps = deps.scheduler.snapshot();

    const pct = storageBarPercent(usage, quota);
    const persistText = persisted === true
      ? 'Persistent storage is on (the browser will not clear model files on its own).'
      : persisted === false
        ? 'Persistent storage was not granted; the browser may clear cached models if space runs low.'
        : '';
    const breakdown = quota > 0
      ? `${modelBytes > 0 ? `Models on disk: ${formatBytes(modelBytes)}.` : 'No model files on this device.'}${otherBytes > 0 ? ` Other site data: ${formatBytes(otherBytes)}.` : ''}`
      : '';
    const storageHtml = `
      <div class="qt-storage-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
      <p class="qt-storage-note">${quota > 0 ? `${formatBytes(usage)} used of ${formatBytes(quota)} available (${pct}%) · ${formatBytes(free)} free. ${escapeHtml(breakdown)}` : 'Storage estimate is not available in this browser.'} ${escapeHtml(persistText)}</p>`;

    const compatBannerHtml = !browserSupport.supported
      ? `<div class="qt-storage-alert is-bad"><b>Browser AI unavailable</b><p>${escapeHtml(browserSupport.reason)}</p></div>`
      : '';
    const evictedBannerHtml = evictedList.length
      ? `<div class="qt-storage-alert is-warn"><b>Cached model cleared by browser</b><p>${escapeHtml(evictedList.map((e) => e.modelId).join(', '))} was evicted from browser storage. Re-download any compatible model below when ready — all non-AI tools continue working.</p></div>`
      : '';

    const slotForManifest = (m: ModelManifest): SlotId => {
      if (m.task === 'vision_bg' || m.task === 'vision_inpaint' || m.task === 'vision_upscale') return 'vision';
      if (m.task === 'image_gen') return 'imggen';
      if (m.task === 'voice_asr') return 'voice';
      return 'chat';
    };

    const renderModelRow = (m: ModelManifest, slotSnap?: RuntimeSnapshot): string => {
      const st = modelRowState(m, cachedBytes, snaps, partialModels);
      const compat = compatMap.get(m.id);
      const meta = metaById.get(m.id);
      const upd = updatesMap.get(m.id);
      const targetSlot = slotForManifest(m);
      const slotBusy = slotSnap?.state === 'loading' || slotSnap?.state === 'running';
      const isSelected = slotSnap?.desiredModelId === m.id;
      const canAct = !slotBusy;
      const compatClass = compat
        ? (compat.verdict === 'blocked' ? 'is-bad' : compat.verdict === 'caution' ? 'is-warn' : compat.verdict === 'recommended' ? 'is-cached' : '')
        : '';
      const advItems = [
        `ID: ${m.id}`,
        `Runtime: ${m.runtime}${compat ? ` (${compat.effectiveBackend})` : ''}`,
        m.quantisation ? `Format: ${m.artifactFormat || m.runtime} · ${m.quantisation}` : '',
        `Est. memory: ~${m.estimatedRuntimeMemoryMB} MB`,
        m.defaultContextTokens ? `Context: ${m.defaultContextTokens} tokens` : '',
        m.license ? `License: ${m.license}` : '',
        meta?.verifiedAt ? `Verified: ${new Date(meta.verifiedAt).toLocaleDateString()}` : '',
      ].filter(Boolean).join(' · ');

      const loadingPct = st.loading ? Math.min(100, Math.max(0, Math.round(slotSnap?.percent || 0))) : 0;
      const loadingBadge = st.loading
        ? `<span class="qt-model-tag is-warn">${slotSnap?.loadState === 'DOWNLOADING' ? 'Downloading' : 'Loading'}${loadingPct ? ` ${loadingPct}%` : ''}</span>`
        : '';
      const diskBadge = st.cached
        ? '<span class="qt-model-tag is-cached">On disk</span>'
        : (st.partial ? '<span class="qt-model-tag is-warn">Partial</span>' : '');

      const isBuiltInReady = m.runtime === 'builtin' && Boolean(compat?.allowed);
      const isReadyToSwitch = st.cached || isBuiltInReady;
      const hideTileCompatReason = compat?.verdict === 'caution' && compat.badge === 'High-memory model';
      return `<div class="qt-model-row${st.loaded ? ' is-loaded' : ''}${st.loading ? ' is-downloading' : ''}${compat && !compat.allowed && !isReadyToSwitch ? ' is-blocked' : ''}" data-qt-model-id="${escapeHtml(m.id)}">
        <span class="qt-tile-fill" aria-hidden="true" style="width:${loadingPct}%"></span>
        <div class="qt-model-info">
          <b>${escapeHtml(m.displayName)}${diskBadge}${st.loaded ? '<span class="qt-model-tag is-loaded">In memory</span>' : ''}${loadingBadge}${upd ? '<span class="qt-model-tag is-exp">Update</span>' : ''}${compat ? `<span class="qt-model-tag ${compatClass}">${escapeHtml(compat.badge)}</span>` : ''}${m.experimental ? '<span class="qt-model-tag is-exp">Exp</span>' : ''}</b>
          <small>${formatBytes(m.downloadBytes)}${st.cached ? ` · cached ${formatBytes(st.cachedBytes)}` : st.partial ? ` · partial ${formatBytes(st.cachedBytes)}` : ''}${m.intendedUse ? ` · ${escapeHtml(m.intendedUse)}` : m.note ? ` · ${escapeHtml(m.note)}` : ''}</small>
          ${compat && (compat.verdict === 'blocked' || compat.verdict === 'caution') && !hideTileCompatReason ? `<small class="qt-compat-msg ${compatClass}">${escapeHtml(compat.reason)}</small>` : ''}
          <details class="qt-adv-details">
            <summary>Details</summary>
            <small>${escapeHtml(advItems)}</small>
          </details>
        </div>
        <div class="qt-model-actions">
          ${!isReadyToSwitch && !st.loading && compat?.allowed ? `<button type="button" class="btn mini primary" data-qt-install="${escapeHtml(m.id)}" data-qt-slot="${targetSlot}">${st.partial ? 'Resume / Download' : (slotBusy ? 'Switch &amp; download' : 'Download')}</button>` : ''}
          ${canAct && isReadyToSwitch && !st.loaded && !st.loading ? `<button type="button" class="btn mini${isSelected ? '' : ' primary'}" data-qt-use="${escapeHtml(m.id)}" data-qt-slot="${targetSlot}">${isSelected ? 'Load' : 'Switch'}</button>` : ''}
          ${canAct && upd ? `<button type="button" class="btn mini" data-qt-update="${escapeHtml(m.id)}" data-qt-slot="${targetSlot}">Update</button>` : ''}
          ${st.loaded && st.loadedSlot ? `<button type="button" class="btn mini" data-qt-offload="${st.loadedSlot}">Offload</button>` : ''}
          ${st.cached || st.partial ? `<button type="button" class="btn mini qt-danger" data-qt-delete="${escapeHtml(m.id)}" data-qt-name="${escapeHtml(m.displayName)}">Delete from disk</button>` : ''}
        </div>
      </div>`;
    };

    const groups = groupModelsByCategory(deps.manifests);
    const groupsForSlot = (slotId: SlotId): ModelCategoryGroup[] => {
      if (slotId === 'chat') return groups.filter((g) => g.key === 'lite' || g.key === 'standard' || g.key === 'advanced');
      if (slotId === 'vision') return groups.filter((g) => g.key === 'vision');
      if (slotId === 'imggen') return groups.filter((g) => g.key === 'image');
      if (slotId === 'voice') return groups.filter((g) => g.key === 'voice');
      return [];
    };

    const runtimeGroupsHtml = snaps.map((s) => {
      const isLoading = s.state === 'loading' || s.state === 'unloading';
      const canOffload = s.state === 'ready' || s.state === 'running' || s.state === 'recovering' || s.state === 'failed';
      const loadingText = s.state === 'loading' && s.percent ? ` · ${Math.round(s.percent)}%` : '';
      const activeLine = s.loadedModelId
        ? `${s.state === 'loading' ? 'Loading' : 'Loaded'}: ${escapeHtml(s.loadedModelId)}${s.device ? ` · ${escapeHtml(s.device)}` : ''}`
        : s.desiredModelId
          ? `Selected: ${escapeHtml(s.desiredModelId)} (not loaded)`
          : 'Nothing selected';

      const slotCats = groupsForSlot(s.slot);
      const slotModelsHtml = slotCats.map((group) => {
        const rows = group.models.map((m) => renderModelRow(m, s)).join('');
        if (s.slot === 'chat') {
          const ramText = deviceCaps && deviceCaps.ramGB !== null ? `${deviceCaps.ramGB}+ GB reported RAM` : 'device RAM unreported';
          const advWarn = group.key === 'advanced'
            ? `<small class="qt-cat-warn">7B models need 12–16+ GB RAM and a strong GPU (${escapeHtml(ramText)}). Standard (3B–4B) or Lite models load much faster.</small>`
            : '';
          return `<div class="qt-model-category" data-qt-category="${escapeHtml(group.key)}">
            <div class="qt-model-cat">
              <b>${escapeHtml(group.title)}</b>
              <small>${escapeHtml(group.subtitle)}</small>
              ${advWarn}
            </div>
            <div class="qt-storage-list">${rows}</div>
          </div>`;
        }
        return `<div class="qt-model-category" data-qt-category="${escapeHtml(group.key)}">
          <div class="qt-storage-list">${rows}</div>
        </div>`;
      }).join('');

      return `<section class="qt-runtime-group" data-qt-runtime="${s.slot}">
        <div class="qt-model-slot${s.loadedModelId && s.state !== 'loading' ? ' is-loaded' : ''}">
          <div class="qt-model-info">
            <b>${escapeHtml(SLOT_LABELS[s.slot] || s.slot)} <span class="qt-model-tag" data-qt-slot-state="${s.slot}">${escapeHtml(s.state)}</span></b>
            <small data-qt-slot-line="${s.slot}">${activeLine}${loadingText}${s.stage ? ` · ${escapeHtml(s.stage)}` : ''}</small>
          </div>
          <div class="qt-model-actions">
            ${isLoading && s.state === 'loading' ? `<button type="button" class="btn mini" data-qt-cancel="${s.slot}">Cancel</button>` : ''}
            ${canOffload ? `<button type="button" class="btn mini" data-qt-offload="${s.slot}">Offload</button>` : ''}
          </div>
        </div>
        <div class="qt-runtime-models">${slotModelsHtml || '<p class="qt-storage-note">No models registered for this runtime.</p>'}</div>
      </section>`;
    }).join('');

    const extraGroups = groups.filter((g) => !['lite', 'standard', 'advanced', 'vision', 'image', 'voice'].includes(g.key));
    const extraHtml = extraGroups.map((group) => `
      <div class="qt-model-category" data-qt-category="${escapeHtml(group.key)}">
        <div class="qt-model-cat">
          <b>${escapeHtml(group.title)}</b>
          <small>${escapeHtml(group.subtitle)}</small>
        </div>
        <div class="qt-storage-list">${group.models.map((m) => renderModelRow(m)).join('')}</div>
      </div>`).join('');

    const prevScroll = body.scrollTop;
    body.innerHTML = `
      ${compatBannerHtml}
      ${evictedBannerHtml}
      ${storageHtml}
      <div class="qt-section-title">Active runtimes &amp; models</div>
      <div class="qt-runtime-list">${runtimeGroupsHtml || '<p class="qt-storage-note">No runtime slots.</p>'}</div>
      ${extraHtml}
      <p class="qt-storage-note qt-storage-tip">Download once into browser storage and reuse across visits. Offloading frees GPU memory while keeping cached files on disk. Non-AI tools always work without downloading a model.</p>`;
    body.scrollTop = prevScroll;
  }

  const scheduleRender = (): void => {
    if (closed) return;
    if (refreshTimer) window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => { refreshTimer = 0; void render(); }, 140);
  };

  const patchProgressInPlace = (snaps: RuntimeSnapshot[]): void => {
    if (!body || closed) return;
    for (const s of snaps) {
      const lineEl = body.querySelector(`[data-qt-slot-line="${s.slot}"]`);
      if (lineEl) {
        const loadingText = s.state === 'loading' && s.percent ? ` · ${Math.round(s.percent)}%` : '';
        const activeLine = s.loadedModelId
          ? `${s.state === 'loading' ? 'Loading' : 'Loaded'}: ${s.loadedModelId}${s.device ? ` · ${s.device}` : ''}`
          : s.desiredModelId
            ? `Selected: ${s.desiredModelId} (not loaded)`
            : 'Nothing selected';
        lineEl.textContent = `${activeLine}${loadingText}${s.stage ? ` · ${s.stage}` : ''}`;
      }
      const activeId = s.loadedModelId || (s.state === 'loading' ? s.desiredModelId : null);
      if (activeId) {
        const tiles = body.querySelectorAll('.qt-model-row[data-qt-model-id]');
        tiles.forEach((tile) => {
          const el = tile as HTMLElement;
          if (el.dataset.qtModelId !== activeId) return;
          const pct = s.state === 'loading' ? Math.min(100, Math.max(0, Math.round(s.percent || 0))) : 0;
          el.classList.toggle('is-downloading', s.state === 'loading');
          const fill = el.querySelector('.qt-tile-fill') as HTMLElement | null;
          if (fill) fill.style.width = `${pct}%`;
          const badge = el.querySelector('.qt-model-tag.is-warn');
          if (badge) {
            badge.textContent = `${s.loadState === 'DOWNLOADING' ? 'Downloading' : 'Loading'}${pct ? ` ${pct}%` : ''}`;
          }
        });
      }
    }
  };

  let activeLoadToken = 0;
  const onClick = (ev: MouseEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('[data-qt-storage-close]')) { closeSidebar(); return; }
    if (target.closest('[data-qt-storage-refresh]')) { void render(true); return; }
    const cancelBtn = target.closest('[data-qt-cancel]') as HTMLElement | null;
    if (cancelBtn) {
      const slot = (cancelBtn.dataset.qtCancel || 'chat') as SlotId;
      activeLoadToken += 1;
      busy = false;
      deps.scheduler.abortLoad(slot);
      scheduleRender();
      return;
    }
    const installBtn = target.closest('[data-qt-install],[data-qt-use],[data-qt-update]') as HTMLElement | null;
    if (installBtn) {
      const modelId = installBtn.dataset.qtInstall || installBtn.dataset.qtUse || installBtn.dataset.qtUpdate || '';
      const slot = (installBtn.dataset.qtSlot || 'chat') as SlotId;
      const isUpdate = Boolean(installBtn.dataset.qtUpdate);
      if (!modelId) return;
      const curSlot = deps.scheduler.getSlotState(slot);
      if (curSlot.state === 'loading') {
        deps.scheduler.abortLoad(slot);
      }
      const token = ++activeLoadToken;
      busy = true;
      deps.scheduler.setDesiredModel(slot, modelId);
      if (slot === 'chat') {
        try { window.dispatchEvent(new CustomEvent('qd:ai-model-selected', { detail: { modelId } })); } catch { /* ignore */ }
      }
      void deps.scheduler.load(slot, { modelId, force: isUpdate }).then(
        () => {
          if (token !== activeLoadToken) return;
          scanStale = true;
          toast(`${modelId} is ready in your browser.`, 'ok');
          if (slot === 'chat') {
            try { window.dispatchEvent(new CustomEvent('qd:ai-model-selected', { detail: { modelId } })); } catch { /* ignore */ }
          }
        },
        (err) => {
          if (token !== activeLoadToken) return;
          const msg = String((err as Error)?.message || err || 'Could not load model.');
          if (!/cancelled|stopped|abort/i.test(msg)) toast(msg, 'bad');
        },
      ).finally(() => {
        if (token === activeLoadToken) busy = false;
        scanStale = true;
        scheduleRender();
      });
      scheduleRender();
      return;
    }
    const offloadBtn = target.closest('[data-qt-offload]') as HTMLElement | null;
    if (offloadBtn) {
      if (busy) return;
      busy = true;
      const slot = (offloadBtn.dataset.qtOffload || 'chat') as SlotId;
      void deps.scheduler.offload(slot, 'user').catch((err) => toast(String((err as Error)?.message || err || 'Could not offload the model.'), 'bad')).finally(() => {
        busy = false;
        scanStale = true;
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
        activeLoadToken += 1;
        busy = true;
        try {
          await deps.scheduler.deleteModel(id);
          scanStale = true;
          try { window.dispatchEvent(new CustomEvent('qd:ai-model-deleted', { detail: { modelId: id } })); } catch { /* ignore */ }
          toast(`${name} was deleted from this browser.`, 'ok');
        } catch (err) {
          toast(String((err as Error)?.message || err || 'The model could not be deleted.'), 'bad');
        } finally {
          busy = false;
          void render(true);
        }
      })();
    }
  };

  panel.addEventListener('click', onClick);

  lastStates = deps.scheduler.snapshot().map((s) => `${s.slot}:${s.state}:${s.loadedModelId || ''}:${s.desiredModelId || ''}`).join('|');
  const unsub = deps.scheduler.subscribe((snaps) => {
    const key = snaps.map((s) => `${s.slot}:${s.state}:${s.loadedModelId || ''}:${s.desiredModelId || ''}`).join('|');
    if (key !== lastStates) {
      lastStates = key;
      scanStale = true;
      scheduleRender();
    } else {
      patchProgressInPlace(snaps);
    }
  });

  activeCleanup = (): void => {
    if (closed) return;
    closed = true;
    if (refreshTimer) window.clearTimeout(refreshTimer);
    try { panel.removeEventListener('click', onClick); } catch { /* ignore */ }
    try { unsub(); } catch { /* ignore */ }
  };

  void render(true);
}

/** Open the Models & Storage sidebar (toggles closed when it is already open). */
export function openStorageSidebar(deps: StorageModalDeps): void {
  if (typeof document === 'undefined') return;
  const rs = (window as unknown as { QDRightSidebar?: { setMode?: (m: string) => void; getMode?: () => string } }).QDRightSidebar;
  if (rs && typeof rs.setMode === 'function') {
    const current = typeof rs.getMode === 'function' ? rs.getMode() : '';
    rs.setMode(current === 'models' ? 'none' : 'models');
    return;
  }
  // Fallback when the app sidebar controller is unavailable: use the existing push sidebar host.
  const host = document.getElementById('docsSidebar');
  if (!host) return;
  host.setAttribute('aria-hidden', 'false');
  document.body.classList.add('docs-sidebar-open', 'models-sidebar-open');
  mountStorageSidebar(host, deps);
}

/** Backwards-compatible alias: the old modal entry point now opens the sidebar. */
export function openStorageModal(deps: StorageModalDeps): void {
  openStorageSidebar(deps);
}

/* ------------------------------- privacy pill ------------------------------- */

export function markPrivacyPill(el: HTMLElement, mode: string): void {
  el.dataset.privacy = mode;
  el.dataset.mode = mode;
}
