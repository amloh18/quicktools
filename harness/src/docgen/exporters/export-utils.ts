/* Shared export helpers: zip inspection and XML escaping. */

export interface ExportWarning { code: string; message: string }

export function xmlEscape(value: unknown): string {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c] as string));
}

/** Lists file names in a ZIP produced by zipStore (store-only, no compression). */
export function listZipEntries(bytes: Uint8Array): string[] {
  const names: string[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 0;
  const dec = new TextDecoder('utf-8');
  while (pos + 30 <= bytes.length) {
    const sig = view.getUint32(pos, true);
    if (sig !== 0x04034b50) break;
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const compSize = view.getUint32(pos + 18, true);
    const name = dec.decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
    names.push(name);
    pos += 30 + nameLen + extraLen + compSize;
  }
  return names;
}

export function readZipEntry(bytes: Uint8Array, name: string): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder('utf-8');
  let pos = 0;
  while (pos + 30 <= bytes.length) {
    const sig = view.getUint32(pos, true);
    if (sig !== 0x04034b50) break;
    const compSize = view.getUint32(pos + 18, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const entryName = dec.decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
    const dataStart = pos + 30 + nameLen + extraLen;
    if (entryName === name) return dec.decode(bytes.subarray(dataStart, dataStart + compSize));
    pos = dataStart + compSize;
  }
  return null;
}

/** Basic integrity check: every expected part exists in the archive. */
export function verifyZipParts(bytes: Uint8Array, expected: string[]): { ok: boolean; missing: string[] } {
  const entries = new Set(listZipEntries(bytes));
  const missing = expected.filter((e) => !entries.has(e));
  return { ok: missing.length === 0, missing };
}

export const DXW_TWIPS_PER_PT = 20;
export function ptToDxa(pt: number): number {
  return Math.round(pt * DXW_TWIPS_PER_PT);
}
