/**
 * The sticker look, shared word for word with the web portal (website/src/portal/sticker.ts).
 * Colours are chosen so white type on them passes WCAG AA; the code itself is always printed
 * dark on white, because phone cameras read that most reliably.
 */
import type { StickerColor, StickerDesign, StickerSize, StickerTemplate } from '../api/types';

export const STICKER_COLORS: { id: StickerColor; hex: string; name: string }[] = [
  { id: 'green', hex: '#0B7A4B', name: 'Green' },
  { id: 'ink', hex: '#1D1D1F', name: 'Black' },
  { id: 'blue', hex: '#0A58C2', name: 'Blue' },
  { id: 'red', hex: '#B42318', name: 'Red' },
  { id: 'amber', hex: '#A35200', name: 'Amber' },
  { id: 'purple', hex: '#6B3FA0', name: 'Purple' },
];
export const colorHex = (c: StickerColor) => STICKER_COLORS.find((x) => x.id === c)?.hex ?? '#0B7A4B';

export const TEMPLATES: { id: StickerTemplate; name: string }[] = [
  { id: 'card', name: 'Card' },
  { id: 'poster', name: 'Poster' },
  { id: 'minimal', name: 'Plain' },
];
export const SIZES: { id: StickerSize; name: string; mm: number }[] = [
  { id: 'small', name: 'Small', mm: 60 },
  { id: 'medium', name: 'Medium', mm: 100 },
  { id: 'large', name: 'Large', mm: 148 },
];

export const DEFAULT_DESIGN: StickerDesign = { template: 'card', color: 'green', headline: 'Scan to pay', showTill: true, size: 'medium' };

/** Printed on every sticker and not editable: it tells the customer what to check. */
export const SAFETY_LINE = 'Your phone shows the shop name before you pay. If it is not this shop, do not pay.';

export const HEADLINE_RE = /^[\p{L}\p{N} .,'!&?-]+$/u;
export const NAME_RE = /^[\p{L}\p{N} .,'&()#/-]+$/u;
