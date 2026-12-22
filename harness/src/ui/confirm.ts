/* Promise-based confirmation modal for destructive, bulk, external or experimental actions. */
import { escapeHtml } from '../util/misc';

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

export function confirmDialog(req: ConfirmRequest): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !document.body) { resolve(false); return; }
    const backdrop = document.createElement('div');
    backdrop.className = 'qt-modal-backdrop';
    backdrop.setAttribute('role', 'presentation');
    backdrop.innerHTML = `
      <div class="qt-modal qt-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="qtConfirmTitle" aria-describedby="qtConfirmBody">
        <h3 id="qtConfirmTitle">${escapeHtml(req.title || 'Confirm')}</h3>
        <p id="qtConfirmBody">${escapeHtml(req.message || '')}</p>
        <div class="qt-modal-actions">
          <button type="button" class="btn mini ghost" data-qt-confirm="no">${escapeHtml(req.cancelLabel || 'Cancel')}</button>
          <button type="button" class="btn mini primary" data-qt-confirm="yes">${escapeHtml(req.confirmLabel || 'Confirm')}</button>
        </div>
      </div>`;
    let settled = false;
    const finish = (value: boolean): void => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      resolve(value);
    };
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
    };
    backdrop.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target === backdrop) { finish(false); return; }
      const btn = target && target.closest ? target.closest('[data-qt-confirm]') as HTMLElement | null : null;
      if (btn) finish(btn.dataset.qtConfirm === 'yes');
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(backdrop);
    const yes = backdrop.querySelector('[data-qt-confirm="yes"]') as HTMLElement | null;
    const no = backdrop.querySelector('[data-qt-confirm="no"]') as HTMLElement | null;
    if (no) no.focus();
    void yes;
  });
}
