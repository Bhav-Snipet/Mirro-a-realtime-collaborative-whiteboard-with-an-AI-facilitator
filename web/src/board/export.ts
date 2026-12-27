import { BoardObject, CanvasTheme } from '@/types';
import { getReadableTextColor } from '@/lib/contrast';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeColor(color: string | undefined, fallback: string): string {
  if (!color) return fallback;
  if (/^#[0-9a-fA-F]{3,8}$/.test(color)) return color;
  if (/^rgba?\([\d\s.,%]+\)$/.test(color)) return color;
  return fallback;
}

export function computeBounds(objects: BoardObject[], padding = 48) {
  if (objects.length === 0) return { minX: 0, minY: 0, maxX: 800, maxY: 600, width: 800, height: 600 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const o of objects) {
    minX = Math.min(minX, o.x);
    minY = Math.min(minY, o.y);
    maxX = Math.max(maxX, o.x + (o.w || 100));
    maxY = Math.max(maxY, o.y + (o.h || 60));
  }
  minX -= padding;
  minY -= padding;
  maxX += padding;
  maxY += padding;
  return { minX, minY, maxX, maxY, width: Math.max(100, maxX - minX), height: Math.max(100, maxY - minY) };
}

export function generateSvg(objects: BoardObject[], theme: CanvasTheme = 'blueprint'): string {
  const b = computeBounds(objects);
  const bg = theme === 'paper' ? '#FAF8F5' : theme === 'slate' ? '#1E293B' : '#0B1120';
  const map = new Map(objects.map((o) => [o.id, o]));
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.minX} ${b.minY} ${b.width} ${b.height}" width="${b.width}" height="${b.height}">`,
    `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#818CF8"/></marker></defs>`,
    `<rect x="${b.minX}" y="${b.minY}" width="${b.width}" height="${b.height}" fill="${bg}"/>`,
  ];

  const sorted = [...objects].sort((a, c) => (a.zIndex ?? 0) - (c.zIndex ?? 0));
  for (const o of sorted) {
    const fill = safeColor(o.color, o.type === 'sticky' ? '#FEF08A' : '#1E293B');
    const stroke = safeColor(o.strokeColor, 'rgba(148,163,184,0.6)');
    const textCol = getReadableTextColor(fill, theme);
    const label = escapeXml(o.text ?? '');

    if (o.type === 'frame') {
      parts.push(`<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="12" fill="${fill}" stroke="#6366F1" stroke-dasharray="6 4" stroke-width="1.5"/>`);
      parts.push(`<text x="${o.x + 14}" y="${o.y + 26}" font-family="Inter,sans-serif" font-size="14" font-weight="600" fill="${theme === 'paper' ? '#334155' : '#E2E8F0'}">${label}</text>`);
    } else if (o.type === 'connector') {
      const from = o.fromId ? map.get(o.fromId) : undefined;
      const to = o.toId ? map.get(o.toId) : undefined;
      const x1 = from ? from.x + from.w / 2 : o.x;
      const y1 = from ? from.y + from.h / 2 : o.y;
      const x2 = to ? to.x + to.w / 2 : o.x + o.w;
      const y2 = to ? to.y + to.h / 2 : o.y + o.h;
      parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${safeColor(o.color, '#818CF8')}" stroke-width="2" marker-end="url(#arr)"/>`);
      if (label) {
        parts.push(`<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle" font-family="Inter,sans-serif" font-size="11" fill="${theme === 'paper' ? '#334155' : '#CBD5E1'}">${label}</text>`);
      }
    } else if (o.type === 'ellipse') {
      parts.push(`<ellipse cx="${o.x + o.w / 2}" cy="${o.y + o.h / 2}" rx="${o.w / 2}" ry="${o.h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`);
      parts.push(`<text x="${o.x + o.w / 2}" y="${o.y + o.h / 2 + 4}" text-anchor="middle" font-family="Inter,sans-serif" font-size="13" font-weight="600" fill="${textCol}">${label}</text>`);
    } else if (o.type === 'text') {
      parts.push(`<text x="${o.x}" y="${o.y + 18}" font-family="Inter,sans-serif" font-size="${o.fontSize ?? 16}" font-weight="600" fill="${theme === 'paper' ? '#0F172A' : '#F8FAFC'}">${label}</text>`);
    } else if (o.type === 'pen' && Array.isArray(o.points) && o.points.length > 1) {
      const d = o.points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt[0]} ${pt[1]}`).join(' ');
      parts.push(`<path d="${d}" fill="none" stroke="${safeColor(o.color, '#818CF8')}" stroke-width="${o.strokeWidth ?? 3}" stroke-linecap="round" stroke-linejoin="round"/>`);
    } else {
      const rx = o.type === 'sticky' ? 8 : 10;
      parts.push(`<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="${rx}" fill="${fill}" stroke="${o.type === 'sticky' ? 'rgba(15,23,42,0.12)' : stroke}" stroke-width="1.5"/>`);
      const maxChars = Math.max(14, Math.floor((o.w - 28) / 7));
      const lines = wrapSvgLines(o.text ?? '', maxChars);
      const lineY0 = o.type === 'sticky' ? o.y + 30 : o.y + o.h / 2 - ((lines.length - 1) * 16) / 2 + 4;
      const anchor = o.type === 'sticky' ? 'start' : 'middle';
      const tx = o.type === 'sticky' ? o.x + 14 : o.x + o.w / 2;
      const tspans = lines.map((ln, idx) => `<tspan x="${tx}" y="${lineY0 + idx * 17}">${renderSvgMentionLine(ln, fill)}</tspan>`).join('');
      parts.push(`<text text-anchor="${anchor}" font-family="Inter,sans-serif" font-size="13" font-weight="500" fill="${textCol}">${tspans}</text>`);
    }
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export async function renderBoardToDataUrl(
  objects: BoardObject[],
  theme: CanvasTheme,
  scale: number,
  transparent: boolean
): Promise<{ dataUrl: string; width: number; height: number }> {
  const b = computeBounds(objects);
  // Cap canvas dimensions to prevent browser OOM on huge boards
  const maxDim = 4096;
  const effScale = Math.min(scale, maxDim / b.width, maxDim / b.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(b.width * effScale));
  canvas.height = Math.max(1, Math.round(b.height * effScale));
  const ctx = canvas.getContext('2d')!;
  if (!transparent) {
    ctx.fillStyle = theme === 'paper' ? '#FAF8F5' : theme === 'slate' ? '#1E293B' : '#0B1120';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.scale(effScale, effScale);
  ctx.translate(-b.minX, -b.minY);
  const map = new Map(objects.map((o) => [o.id, o]));
  const sorted = [...objects].sort((a, c) => (a.zIndex ?? 0) - (c.zIndex ?? 0));
  for (const o of sorted) {
    drawObjectPrimitive(ctx, o, map, theme, 1);
  }
  return { dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}

/**
 * Dependency-free single-page PDF writer wrapping a JPEG snapshot of the board.
 */
export async function exportBoardPdf(objects: BoardObject[], theme: CanvasTheme, title: string): Promise<Blob> {
  const b = computeBounds(objects);
  const maxDim = 2400;
  const effScale = Math.min(2, maxDim / b.width, maxDim / b.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(100, Math.round(b.width * effScale));
  canvas.height = Math.max(100, Math.round(b.height * effScale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = theme === 'paper' ? '#FAF8F5' : theme === 'slate' ? '#1E293B' : '#0B1120';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(effScale, effScale);
  ctx.translate(-b.minX, -b.minY);
  const map = new Map(objects.map((o) => [o.id, o]));
  [...objects].sort((a, c) => (a.zIndex ?? 0) - (c.zIndex ?? 0)).forEach((o) => drawObjectPrimitive(ctx, o, map, theme, 1));

  const jpegUrl = canvas.toDataURL('image/jpeg', 0.92);
  const binStr = atob(jpegUrl.split(',')[1]);
  const imgBytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) imgBytes[i] = binStr.charCodeAt(i);

  const w = Math.round(b.width);
  const h = Math.round(b.height);
  const safeTitle = title.replace(/[^\x20-\x7E]/g, '').slice(0, 60);

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (s: string) => { const u = enc.encode(s); chunks.push(u); len += u.length; };
  const pushBytes = (u: Uint8Array) => { chunks.push(u); len += u.length; };
  const obj = (n: number, content: string) => { offsets[n] = len; push(`${n} 0 obj\n${content}\nendobj\n`); };

  push('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  offsets[4] = len;
  push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`);
  pushBytes(imgBytes);
  push('\nendstream\nendobj\n');
  const stream = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  obj(5, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  obj(6, `<< /Title (${safeTitle}) /Producer (Mirro) >>`);

  const xrefStart = len;
  push(`xref\n0 7\n0000000000 65535 f \n`);
  for (let i = 1; i <= 6; i++) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export function drawObjectPrimitive(
  ctx: CanvasRenderingContext2D,
  o: BoardObject,
  allMap: Map<string, BoardObject>,
  theme: CanvasTheme,
  zoom: number,
  disableShadows = false
): void {
  const isLowLod = zoom < 0.22;
  const useBlur = !isLowLod && !disableShadows;
  const fill = o.color || (o.type === 'sticky' ? '#FEF08A' : '#1E293B');
  const stroke = o.strokeColor || (theme === 'paper' ? '#64748B' : '#94A3B8');

  ctx.save();
  if (o.type === 'frame') {
    ctx.fillStyle = fill;
    roundRect(ctx, o.x, o.y, o.w, o.h, 14);
    ctx.fill();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = theme === 'paper' ? 'rgba(79,70,229,0.55)' : 'rgba(129,140,248,0.6)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, o.x, o.y, o.w, o.h, 14);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!isLowLod && o.text) {
      ctx.fillStyle = theme === 'paper' ? '#312E81' : '#E2E8F0';
      ctx.font = '600 14px Outfit, Inter, sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(o.text, o.x + 14, o.y + 14);
    }
  } else if (o.type === 'connector') {
    const from = o.fromId ? allMap.get(o.fromId) : undefined;
    const to = o.toId ? allMap.get(o.toId) : undefined;
    const [x1, y1, x2, y2] = computeConnectorEndpoints(o, from, to);
    const col = o.color && o.color !== 'transparent' ? o.color : '#818CF8';
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    const midX = (x1 + x2) / 2;
    const isHorizBezier = Boolean(from && to && Math.abs(x2 - x1) > Math.abs(y2 - y1) && Math.abs(x2 - x1) > 40);
    if (isHorizBezier) {
      ctx.bezierCurveTo(midX, y1, midX, y2, x2, y2);
    } else {
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();

    // Arrowhead (accurate tangent direction for both horizontal & vertical connectors)
    const angle = isHorizBezier
      ? (x2 >= x1 ? 0 : Math.PI)
      : Math.atan2(y2 - y1, x2 - x1);
    const headLen = 10;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();

    if (!isLowLod && o.text) {
      const lx = (x1 + x2) / 2;
      const ly = (y1 + y2) / 2;
      ctx.font = '500 11px Inter, sans-serif';
      const tw = ctx.measureText(o.text).width + 12;
      ctx.fillStyle = theme === 'paper' ? '#FAF8F5' : '#0F172A';
      roundRect(ctx, lx - tw / 2, ly - 10, tw, 20, 6);
      ctx.fill();
      ctx.fillStyle = theme === 'paper' ? '#1E293B' : '#E2E8F0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(o.text, lx, ly);
    }
  } else if (o.type === 'ellipse') {
    if (useBlur) {
      ctx.shadowColor = 'rgba(0,0,0,0.22)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
    }
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, Math.max(4, o.w / 2), Math.max(4, o.h / 2), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (!isLowLod && o.text) {
      ctx.fillStyle = getReadableTextColor(fill, theme);
      ctx.font = '600 13px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawWrappedText(ctx, o.text, o.x + o.w / 2, o.y + o.h / 2, o.w - 22, 17, true);
    }
  } else if (o.type === 'text') {
    if (!isLowLod) {
      ctx.fillStyle = theme === 'paper' ? '#0F172A' : '#F8FAFC';
      ctx.font = `600 ${o.fontSize ?? 18}px Outfit, Inter, sans-serif`;
      ctx.textBaseline = 'top';
      drawWrappedText(ctx, o.text || 'Text', o.x + 4, o.y + 4, Math.max(80, o.w), (o.fontSize ?? 18) * 1.3, false);
    }
  } else if (o.type === 'pen' && Array.isArray(o.points) && o.points.length > 1) {
    ctx.strokeStyle = o.color || '#818CF8';
    ctx.lineWidth = o.strokeWidth ?? 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    o.points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt[0], pt[1]);
      else ctx.lineTo(pt[0], pt[1]);
    });
    ctx.stroke();
  } else {
    // Sticky note or Rounded Rectangle
    const isSticky = o.type === 'sticky';
    if (useBlur) {
      ctx.shadowColor = isSticky ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.22)';
      ctx.shadowBlur = isSticky ? 14 : 10;
      ctx.shadowOffsetY = isSticky ? 6 : 4;
    } else if (!isLowLod) {
      // Zero-cost crisp offset shadow when rendering 200+ dense shapes (keeps 60-144 FPS!)
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      roundRect(ctx, o.x + 2, o.y + 3, o.w, o.h, isSticky ? 8 : 11);
      ctx.fill();
    }
    ctx.fillStyle = fill;
    roundRect(ctx, o.x, o.y, o.w, o.h, isSticky ? 8 : 11);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    if (isSticky) {
      // Subtle top fold accent on sticky notes
      ctx.fillStyle = 'rgba(15,23,42,0.06)';
      ctx.fillRect(o.x, o.y, o.w, 12);
    } else {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      roundRect(ctx, o.x, o.y, o.w, o.h, 11);
      ctx.stroke();
    }

    if (!isLowLod && o.text) {
      ctx.fillStyle = getReadableTextColor(fill, theme);
      ctx.font = isSticky ? '500 13.5px Inter, sans-serif' : '600 13.5px Inter, sans-serif';
      ctx.textBaseline = isSticky ? 'top' : 'middle';
      ctx.textAlign = isSticky ? 'left' : 'center';
      if (isSticky) {
        drawWrappedText(ctx, o.text, o.x + 14, o.y + 22, o.w - 28, 19, false);
      } else {
        drawWrappedText(ctx, o.text, o.x + o.w / 2, o.y + o.h / 2, o.w - 24, 18, true);
      }
    }
  }
  ctx.restore();
}

export function computeConnectorEndpoints(
  o: BoardObject,
  from?: BoardObject,
  to?: BoardObject
): [number, number, number, number] {
  if (from && to) {
    const fcx = from.x + from.w / 2;
    const fcy = from.y + from.h / 2;
    const tcx = to.x + to.w / 2;
    const tcy = to.y + to.h / 2;
    const dx = tcx - fcx;
    const dy = tcy - fcy;
    if (Math.abs(dy) > Math.abs(dx) * 1.1) {
      // Primarily vertical layout (connect bottom <-> top centers cleanly)
      return dy >= 0
        ? [fcx, from.y + from.h, tcx, to.y]
        : [fcx, from.y, tcx, to.y + to.h];
    }
    return dx >= 0
      ? [from.x + from.w, fcy, to.x, tcy]
      : [from.x, fcy, to.x + to.w, tcy];
  }
  return [o.x, o.y, o.x + (o.w || 80), o.y + (o.h || 0)];
}

function wrapSvgLines(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(' ');
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (next.length > maxChars && cur) {
        out.push(cur);
        cur = w;
      } else {
        cur = next;
      }
    }
    if (cur) out.push(cur);
  }
  return out.slice(0, 10);
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function renderSvgMentionLine(line: string, bgFill: string): string {
  const mentionCol = getReadableTextColor(bgFill, 'blueprint') === '#0F172A' ? '#4338CA' : '#67E8F9';
  return line
    .split(/(@[\w.+\-]{2,40})/g)
    .map((part) => (part.startsWith('@') && part.length > 2
      ? `<tspan fill="${mentionCol}" font-weight="700">${escapeXml(part)}</tspan>`
      : escapeXml(part)))
    .join('');
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  centeredVertical: boolean
) {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(' ');
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    lines.push(line);
  }
  const visible = lines.slice(0, 12);
  const startY = centeredVertical ? y - ((visible.length - 1) * lineHeight) / 2 : y;
  const baseFill = String(ctx.fillStyle);
  const isLightInk = baseFill.toUpperCase().includes('F8FAFC') || baseFill.toUpperCase().includes('FFF');
  const mentionPillBg = isLightInk ? 'rgba(34,211,238,0.22)' : 'rgba(67,56,202,0.16)';
  const mentionTextCol = isLightInk ? '#67E8F9' : '#3730A3';
  const origAlign = ctx.textAlign;

  visible.forEach((lineStr, i) => {
    const ly = startY + i * lineHeight;
    if (!lineStr.includes('@')) {
      ctx.fillText(lineStr, x, ly);
      return;
    }
    // Render line with glowing pill highlight behind every @mention token
    const tokens = lineStr.split(/(@[\w.+\-]{2,40})/g).filter((t) => t.length > 0);
    const totalW = ctx.measureText(lineStr).width;
    let curX = origAlign === 'center' ? x - totalW / 2 : origAlign === 'right' ? x - totalW : x;
    const origBaseline = ctx.textBaseline;
    ctx.textAlign = 'left';
    for (const tok of tokens) {
      const tw = ctx.measureText(tok).width;
      const isMention = /^@[\w.+\-]{2,40}$/.test(tok);
      if (isMention) {
        const py = origBaseline === 'middle' ? ly - lineHeight * 0.48 : ly - 1;
        ctx.fillStyle = mentionPillBg;
        roundRect(ctx, curX - 3, py, tw + 6, lineHeight * 0.94, 5);
        ctx.fill();
        ctx.fillStyle = mentionTextCol;
      } else {
        ctx.fillStyle = baseFill;
      }
      ctx.fillText(tok, curX, ly);
      curX += tw;
    }
    ctx.fillStyle = baseFill;
    ctx.textAlign = origAlign;
  });
}

export function triggerDownload(blobOrUrl: Blob | string, filename: string) {
  const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof blobOrUrl !== 'string') {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

