/* Agent mascot choreography: lightweight state classes (CSS transform/opacity only),
   contextual micro-copy bubble and the compact sidebar waiting badge.
   Respects prefers-reduced-motion through CSS; no canvas/WebGL loops here. */

export type MascotState =
  | 'idle'
  | 'waking_model'
  | 'thinking'
  | 'waiting_for_user'
  | 'autofilled_review'
  | 'preview_ready'
  | 'searching_web'
  | 'offloaded'
  | 'recovering';

export const MASCOT_STATES: MascotState[] = [
  'idle', 'waking_model', 'thinking', 'waiting_for_user',
  'autofilled_review', 'preview_ready', 'searching_web', 'offloaded', 'recovering',
];

export const MASCOT_COPY: Record<MascotState, string> = {
  idle: '',
  waking_model: 'Waking the cached model…',
  thinking: 'Thinking locally…',
  waiting_for_user: 'Waiting while you check the sidebar →',
  autofilled_review: 'Updated fields in sidebar—give them a quick check →',
  preview_ready: 'Preview ready →',
  searching_web: 'Checking live web sources…',
  offloaded: 'GPU resting—cached on disk',
  recovering: 'Recovering local AI — trying a lighter path…',
};

const MINI_SVG = `<svg class="pet-svg pet-mini-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false"><g class="pet-body"><path class="pet-antenna" d="M32 10V4.5"/><circle class="pet-bulb" cx="32" cy="3.6" r="2.6"/><path class="pet-shell" d="M32 8c11.6 0 19.5 7.2 19.5 18v12.5c0 7.6-5.6 12.5-13 12.5H25.5c-7.4 0-13-4.9-13-12.5V26C12.5 15.2 20.4 8 32 8Z"/><path class="pet-belly" d="M22 42.5c0-4.4 4.5-7.5 10-7.5s10 3.1 10 7.5c0 4-3.4 6.5-9.6 6.5S22 47.4 22 42.5Z"/><g class="pet-eyes"><ellipse class="pet-eye pet-eye-l" cx="25.4" cy="27.5" rx="2.5" ry="3"/><ellipse class="pet-eye pet-eye-r" cx="38.6" cy="27.5" rx="2.5" ry="3"/><circle class="pet-glint pet-glint-l" cx="26.4" cy="26.4" r=".8"/><circle class="pet-glint pet-glint-r" cx="39.6" cy="26.4" r=".8"/></g><path class="pet-mouth" d="M27.5 34.5c1.6 1.8 7.4 1.8 9 0"/></g></svg>`;

/** Compact 20px mini-mascot waiting badge for the sidebar footer. Hidden until waiting_for_user. */
export function waitingFooterHtml(kind: 'doc' | 'sheet' = 'doc'): string {
  const copy = kind === 'sheet'
    ? 'Waiting on your sheet edits →'
    : 'Waiting while you check Details →';
  return `<div class="ds-wait-foot" data-ds-wait-foot="${kind}" hidden role="status" aria-live="polite">
    <span class="pet pet-mini" data-pet data-mascot-state="waiting_for_user" aria-hidden="true"><span class="pet-body">${MINI_SVG}</span></span>
    <span class="ds-wait-copy" data-ds-wait-copy>${copy}</span>
  </div>`;
}

export function waitingCopyFor(state: MascotState, kind: 'doc' | 'sheet' = 'doc'): string {
  if (state === 'waiting_for_user') {
    return kind === 'sheet' ? 'Waiting on your sheet edits →' : 'Waiting while you check Details →';
  }
  return MASCOT_COPY[state] || '';
}

/* ------------------------------ runtime state ------------------------------ */

let currentState: MascotState = 'idle';
let baseState: MascotState = 'idle';
let revertTimer: ReturnType<typeof setTimeout> | null = null;

export function getMascotState(): MascotState {
  return currentState;
}

/** Maps chat runtime status to a mascot state. */
export function mascotStateFromRuntime(status: string, ready = false, opts: { waiting?: boolean } = {}): MascotState {
  if (opts.waiting) return 'waiting_for_user';
  if (status === 'downloading' || status === 'loading') return 'waking_model';
  if (status === 'thinking' || status === 'writing' || status === 'running') return 'thinking';
  if (status === 'offloaded') return 'offloaded';
  if (status === 'searching_web' || status === 'web') return 'searching_web';
  if (status === 'recovering') return 'recovering';
  if (status === 'error') return 'recovering';
  if (status === 'ready' && ready) return 'idle';
  return status === 'ready' ? 'idle' : currentState === 'waiting_for_user' ? 'waiting_for_user' : 'idle';
}

function ensureRailCopy(rail: HTMLElement): HTMLElement {
  let el = rail.querySelector<HTMLElement>('[data-mascot-copy]');
  if (el) return el;
  el = document.createElement('p');
  el.className = 'rail-pet-status';
  el.dataset.mascotCopy = '';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  rail.appendChild(el);
  return el;
}

function applyToDom(state: MascotState, copy: string): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.mascotState = state;
  document.querySelectorAll<HTMLElement>('.pet').forEach((pet) => {
    pet.dataset.mascotState = state;
  });
  /* Status copy lives inside the sidebar mascot card, below the pet — never as a floating popup. */
  const oldPopup = document.getElementById('qtMascotCopy');
  if (oldPopup) oldPopup.remove();
  const rail = document.getElementById('railPet');
  if (rail) {
    const copyEl = ensureRailCopy(rail);
    copyEl.textContent = copy;
    copyEl.hidden = !copy;
    copyEl.dataset.state = state;
    rail.classList.toggle('has-status', Boolean(copy));
  }
  document.querySelectorAll<HTMLElement>('[data-mascot-copy]').forEach((el) => {
    if (el.closest('#railPet')) return;
    el.textContent = copy;
    el.hidden = !copy;
    el.dataset.state = state;
  });
  const isWaiting = state === 'waiting_for_user';
  const activeKind = (document.body && document.body.dataset.studioKind) || 'doc';
  document.querySelectorAll<HTMLElement>('[data-ds-wait-foot]').forEach((foot) => {
    foot.hidden = !isWaiting;
    const kind = (foot.dataset.dsWaitFoot as 'doc' | 'sheet') || 'doc';
    const copyEl = foot.querySelector<HTMLElement>('[data-ds-wait-copy]');
    if (copyEl) copyEl.textContent = waitingCopyFor('waiting_for_user', isWaiting ? (kind || activeKind as 'doc' | 'sheet') : kind);
  });
}

export interface SetMascotOptions {
  /** Custom micro-copy (for example "Waiting while you check Details →"). */
  copy?: string;
  /** Return to this state after a brief one-shot state (autofilled_review / preview_ready). */
  settleTo?: MascotState;
  holdMs?: number;
}

/** Sets the mascot state everywhere and syncs the sidebar waiting badge. */
export function setMascotState(state: MascotState, opts: SetMascotOptions = {}): MascotState {
  if (!MASCOT_STATES.includes(state)) return currentState;
  if (revertTimer) { clearTimeout(revertTimer); revertTimer = null; }
  const oneShot = state === 'autofilled_review' || state === 'preview_ready';
  if (!oneShot) baseState = state;
  currentState = state;
  const copy = opts.copy || MASCOT_COPY[state] || '';
  applyToDom(state, copy);
  if (oneShot) {
    const settle = opts.settleTo || (state === 'autofilled_review' ? 'waiting_for_user' : baseState === state ? 'idle' : baseState);
    const hold = opts.holdMs ?? (state === 'autofilled_review' ? 3200 : 1800);
    revertTimer = setTimeout(() => {
      revertTimer = null;
      setMascotState(settle);
    }, hold);
  }
  return state;
}

/** Re-applies the current state after a sidebar or chat re-render creates new mascot hosts. */
export function syncMascotHosts(): void {
  const copyOverride = currentState === 'waiting_for_user' ? undefined : MASCOT_COPY[currentState] || '';
  applyToDom(currentState, copyOverride || MASCOT_COPY[currentState] || '');
}

/** One-shot helper for temporary review/preview states. */
export function pulseMascotState(state: 'autofilled_review' | 'preview_ready', opts: SetMascotOptions = {}): void {
  setMascotState(state, opts);
}

export interface SheetStateController {
  getState: () => MascotState;
  setState: (state: MascotState, opts?: SetMascotOptions) => MascotState;
  fromRuntime: typeof mascotStateFromRuntime;
  sync: () => void;
  waitingFooterHtml: typeof waitingFooterHtml;
  copy: Record<MascotState, string>;
}
