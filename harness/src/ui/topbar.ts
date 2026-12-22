/* Shared helper: one badge container in the existing top bar, placed before the Log in button. */
export function getTopbarBadgeHost(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const existing = document.getElementById('qtTopbarBadges');
  if (existing) return existing;
  const tools = document.querySelector('header.topbar .tools');
  if (!tools) return null;
  const host = document.createElement('span');
  host.id = 'qtTopbarBadges';
  host.className = 'qt-topbar-badges';
  const login = tools.querySelector('#homeLoginBtn');
  if (login && login.parentNode === tools) tools.insertBefore(host, login);
  else tools.insertBefore(host, tools.firstChild);
  return host;
}
