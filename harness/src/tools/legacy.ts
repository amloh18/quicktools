/* Typed, defensive access to the existing Quiktools globals (vanilla JS modules).
   Nothing here mutates globals; every accessor can return null if a module is absent. */
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface TeamMember {
  id: string;
  name: string;
  code?: string;
  designation?: string;
  department?: string;
  email?: string;
  phone?: string;
  [key: string]: unknown;
}

export interface BrandProfile {
  name?: string;
  legalName?: string;
  address?: string;
  city?: string;
  state?: string;
  stateCode?: string;
  postal?: string;
  country?: string;
  gstin?: string;
  pan?: string;
  cin?: string;
  email?: string;
  phone?: string;
  website?: string;
  accent?: string;
  [key: string]: unknown;
}

export interface WorkspaceView {
  mode?: string;
  brand: BrandProfile;
  team: TeamMember[];
  docs: any[];
}

function win(): Record<string, any> {
  return window as unknown as Record<string, any>;
}

export function getWorkspace(): WorkspaceView | null {
  try {
    const studio = win().QDDocStudio;
    if (studio && typeof studio.ws === 'function') {
      const ws = studio.ws();
      if (ws) return { mode: ws.mode, brand: ws.brand || {}, team: Array.isArray(ws.team) ? ws.team : [], docs: Array.isArray(ws.docs) ? ws.docs : [] };
    }
    const snap = win().QDWorkspace && win().QDWorkspace.snapshot ? win().QDWorkspace.snapshot() : null;
    if (snap) return { mode: snap.mode, brand: snap.brand || {}, team: Array.isArray(snap.team) ? snap.team : [], docs: [] };
  } catch { /* ignore */ }
  return null;
}

export function getDocStudio(): any | null {
  try { return win().QDDocStudio || null; } catch { return null; }
}

export function getInvoiceEngine(): any | null {
  try { return win().InvoiceEngine || null; } catch { return null; }
}

export function getPdfEngine(): any | null {
  try { return win().PDFStudioEngine || null; } catch { return null; }
}

export function getImageStudio(): any | null {
  try { return win().ImageStudioUI || null; } catch { return null; }
}

export function getEmailSig(): any | null {
  try { return win().EmailSigUI || null; } catch { return null; }
}

export function navigate(route: string): void {
  const target = String(route || '').startsWith('#') ? String(route) : `#${route || '/'}`;
  try {
    if (location.hash === target) return;
    location.hash = target;
  } catch { /* ignore */ }
}

export function toast(message: string, kind?: string): void {
  try {
    const fn = win().toast;
    if (typeof fn === 'function') fn(message, kind === 'error' ? 'bad' : kind);
  } catch { /* ignore */ }
}

export function findPeople(query: string): TeamMember[] {
  const ws = getWorkspace();
  if (!ws) return [];
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const scored = ws.team.map((m) => {
    const name = String(m.name || '').toLowerCase();
    const code = String(m.code || '').toLowerCase();
    const email = String(m.email || '').toLowerCase();
    let score = 0;
    if (name === q || code === q || String(m.id || '').toLowerCase() === q) score = 100;
    else if (name.startsWith(q) || code.startsWith(q)) score = 80;
    else if (name.includes(q)) score = 60;
    else if (email.includes(q) || String(m.designation || '').toLowerCase().includes(q) || String(m.department || '').toLowerCase().includes(q)) score = 40;
    else {
      const words = q.split(/\s+/).filter((w) => w.length > 1);
      if (words.length && words.every((w) => name.includes(w))) score = 50;
    }
    return { m, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  return scored.map((x) => x.m);
}

export function docTypeLabel(typeId: string): string {
  try {
    const studio = getDocStudio();
    const def = studio && typeof studio.findType === 'function' ? studio.findType(typeId) : null;
    return (def && (def.label || def.title)) || typeId;
  } catch {
    return typeId;
  }
}

export function currencySymbol(code?: string): string {
  const map: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ', CAD: 'C$', AUD: 'A$', SGD: 'S$', JPY: '¥' };
  return code ? (map[String(code).toUpperCase()] || `${code} `) : '';
}
