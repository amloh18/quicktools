/* Canonical slide coordinate system and unit conversions (single source of truth). */

export interface SlideCanvas {
  size: '16:9' | '4:3';
  width: number;
  height: number;
  inchesWidth: number;
  inchesHeight: number;
  aspect: number;
}

export const PT_PER_INCH = 72;
export const CSS_PX_PER_INCH = 96;
export const VIRTUAL_PER_INCH = 96;
export const EMU_PER_INCH = 914400;
/** 1 pt in canonical virtual units (96 DPI). */
export const PT_TO_VIRTUAL = CSS_PX_PER_INCH / PT_PER_INCH;
export const EMU_PER_VIRTUAL = EMU_PER_INCH / VIRTUAL_PER_INCH;

export function canvasFor(size: '16:9' | '4:3' = '16:9'): SlideCanvas {
  if (size === '4:3') {
    return { size, width: 1024, height: 768, inchesWidth: 10, inchesHeight: 7.5, aspect: 4 / 3 };
  }
  return { size: '16:9', width: 1280, height: 720, inchesWidth: 13.333333, inchesHeight: 7.5, aspect: 16 / 9 };
}

export function virtualToInches(v: number): number {
  return v / VIRTUAL_PER_INCH;
}

export function inchesToVirtual(inches: number): number {
  return inches * VIRTUAL_PER_INCH;
}

export function virtualToEmu(v: number): number {
  return Math.round(v * EMU_PER_VIRTUAL);
}

export function inchesToEmu(inches: number): number {
  return Math.round(inches * EMU_PER_INCH);
}

export function ptToEmu(pt: number): number {
  return Math.round((pt / PT_PER_INCH) * EMU_PER_INCH);
}

export function ptToVirtual(pt: number): number {
  return pt * PT_TO_VIRTUAL;
}

export function virtualToPt(v: number): number {
  return v / PT_TO_VIRTUAL;
}

/** Validates that a zone rectangle stays inside the canonical canvas. */
export function clampGeometry(geom: { x: number; y: number; w: number; h: number }, canvas: SlideCanvas): { x: number; y: number; w: number; h: number } {
  const x = Math.max(0, Math.min(canvas.width - 1, geom.x));
  const y = Math.max(0, Math.min(canvas.height - 1, geom.y));
  const w = Math.max(1, Math.min(canvas.width - x, geom.w));
  const h = Math.max(1, Math.min(canvas.height - y, geom.h));
  return { x, y, w, h };
}
