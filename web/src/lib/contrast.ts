/**
 * Luminance-aware text color picker — prevents invisible text (e.g. white on yellow stickies
 * or dark ink on navy rectangles) across every canvas object and UI badge.
 */
export function getReadableTextColor(bgColor: string | undefined, canvasTheme: 'blueprint' | 'paper' | 'slate' = 'blueprint'): string {
  if (!bgColor || bgColor === 'transparent' || bgColor.startsWith('rgba(')) {
    return canvasTheme === 'paper' ? '#0F172A' : '#F8FAFC';
  }
  const hex = bgColor.replace('#', '').trim();
  if (hex.length !== 3 && hex.length !== 6) {
    return canvasTheme === 'paper' ? '#0F172A' : '#F8FAFC';
  }
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;

  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.42 ? '#0F172A' : '#F8FAFC';
}

export const STICKY_PALETTE = [
  { name: 'Amber Note', hex: '#FEF08A' },
  { name: 'Mint Note', hex: '#BBF7D0' },
  { name: 'Sky Note', hex: '#BFDBFE' },
  { name: 'Peach Note', hex: '#FED7AA' },
  { name: 'Rose Note', hex: '#FECDD3' },
  { name: 'Lavender Note', hex: '#E9D5FF' },
];

export const SHAPE_PALETTE = [
  { name: 'Slate', hex: '#1E293B' },
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Cyan', hex: '#0E7490' },
  { name: 'Emerald', hex: '#047857' },
  { name: 'Amber', hex: '#B45309' },
];

