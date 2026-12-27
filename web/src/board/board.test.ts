import { describe, expect, it } from 'vitest';
import { getReadableTextColor } from '../lib/contrast';
import { computeBounds, generateSvg } from './export';
import { BOARD_TEMPLATES } from './templates';
import { BoardObject } from '@/types';

describe('Mirro canvas helpers', () => {
  it('picks high-contrast ink automatically to guarantee zero invisible text', () => {
    expect(getReadableTextColor('#FEF08A', 'blueprint')).toBe('#0F172A'); // yellow sticky -> dark ink
    expect(getReadableTextColor('#BBF7D0', 'blueprint')).toBe('#0F172A'); // mint sticky -> dark ink
    expect(getReadableTextColor('#1E293B', 'blueprint')).toBe('#F8FAFC'); // dark rect -> crisp light ink
    expect(getReadableTextColor('#4F46E5', 'paper')).toBe('#F8FAFC'); // indigo -> crisp white ink
    expect(getReadableTextColor('transparent', 'paper')).toBe('#0F172A');
  });

  it('escapes HTML/script payloads inside SVG export to prevent XSS', () => {
    const objs: BoardObject[] = [
      { id: '1', type: 'sticky', x: 10, y: 20, w: 180, h: 120, text: '<script>alert("xss")</script>', color: '#FEF08A' },
    ];
    const svg = generateSvg(objs, 'blueprint');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
  });

  it('computes accurate bounding boxes and ships valid built-in templates', () => {
    const b = computeBounds([
      { id: 'a', type: 'rect', x: 100, y: 50, w: 200, h: 100 },
      { id: 'b', type: 'rect', x: 400, y: 250, w: 100, h: 100 },
    ], 10);
    expect(b.minX).toBe(90);
    expect(b.maxX).toBe(510);
    expect(BOARD_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    expect(BOARD_TEMPLATES.some((t) => t.id === 'retro')).toBe(true);
    expect(BOARD_TEMPLATES.some((t) => t.id === 'user-journey')).toBe(true);
  });
});

