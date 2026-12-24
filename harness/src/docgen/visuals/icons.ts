/* Icon alias resolver with a neutral fallback. Invalid names never render broken boxes. */

export const ICON_ALIASES: Record<string, string[]> = {
  check: ['tick', 'done', 'ok', 'success', 'complete', 'verify'],
  alert: ['warning', 'warn', 'caution', 'danger', 'exclamation'],
  info: ['information', 'note', 'hint'],
  calendar: ['date', 'schedule', 'event'],
  clock: ['time', 'timer', 'deadline'],
  user: ['person', 'profile', 'account', 'people'],
  users: ['team', 'group', 'staff'],
  mail: ['email', 'message', 'inbox'],
  phone: ['call', 'mobile', 'telephone'],
  map: ['location', 'pin', 'place'],
  file: ['document', 'doc', 'page'],
  folder: ['directory', 'files'],
  chart: ['graph', 'analytics', 'report', 'stats'],
  target: ['goal', 'objective', 'aim'],
  star: ['favourite', 'favorite', 'highlight'],
  arrow: ['next', 'forward', 'right'],
  lock: ['secure', 'private', 'protected'],
  shield: ['security', 'safe', 'trust'],
  lightbulb: ['idea', 'insight', 'tip'],
  wrench: ['tool', 'settings', 'fix'],
  cart: ['shop', 'buy', 'store'],
  money: ['cash', 'payment', 'invoice', 'currency'],
  gear: ['settings', 'config', 'preferences'],
};

const GLYPHS: Record<string, string> = {
  check: 'M20 6L9 17l-5-5',
  alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  info: 'M12 16v-4M12 8h.01',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  clock: 'M12 6v6l4 2',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  map: 'M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',
  folder: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',
  chart: 'M3 3v18h18M7 15l4-4 3 3 5-7',
  target: 'M12 12a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 18a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.3L5.8 21 7 14.2l-5-4.9 6.9-1z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  lock: 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM7 11V7a5 5 0 0 1 10 0v4',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  lightbulb: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z',
  wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2-2z',
  cart: 'M9 22a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM20 22a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6',
  money: 'M2 6h20v12H2zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
};

export const FALLBACK_ICON = 'shield';

export interface ResolvedIcon {
  requested: string;
  icon: string;
  known: boolean;
  usedFallback: boolean;
}

/** Resolves an icon tag, alias or close match. Never returns an unknown id. */
export function resolveIcon(tag: string): ResolvedIcon {
  const requested = String(tag || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!requested) return { requested, icon: FALLBACK_ICON, known: true, usedFallback: false };
  if (GLYPHS[requested]) return { requested, icon: requested, known: true, usedFallback: false };
  for (const [canonical, aliases] of Object.entries(ICON_ALIASES)) {
    if (aliases.some((a) => requested === a || requested.includes(a) || a.includes(requested))) {
      return { requested, icon: canonical, known: true, usedFallback: false };
    }
  }
  // Fuzzy containment against canonical names.
  const near = Object.keys(GLYPHS).find((k) => requested.includes(k) || k.includes(requested));
  if (near) return { requested, icon: near, known: true, usedFallback: false };
  return { requested, icon: FALLBACK_ICON, known: false, usedFallback: true };
}

export function renderIconSvg(tag: string, opts: { size?: number; color?: string; strokeWidth?: number } = {}): string {
  const res = resolveIcon(tag);
  const size = opts.size || 24;
  const color = opts.color || 'currentColor';
  const sw = opts.strokeWidth || 2;
  const d = GLYPHS[res.icon] || GLYPHS[FALLBACK_ICON]!;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${escapeAttr(res.icon)}" data-icon="${res.icon}"><path d="${d}"/></svg>`;
}

function escapeAttr(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}
