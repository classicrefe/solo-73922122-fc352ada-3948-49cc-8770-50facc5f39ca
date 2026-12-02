// 把 DocState / Sign 渲染成「可单独打开的独立 SVG」字符串。
// 界面上的 React 画布组件与本文件保持同样的坐标约定：
// 每个图层包在 <g transform="translate(x y) rotate(rotation)"> 内，
// 图形以局部坐标绘制，文字基线位于局部 (0,0)。

import {
  type DocState,
  type MasterLayer,
  type Sign,
  resolveLayer,
} from './model';

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 估算文字块的包围盒（用于画布命中区域与选中框；导出仍使用真实 SVG 文本） */
export function textBounds(layer: MasterLayer): { w: number; h: number } {
  const lines = layer.text.split('\n');
  let maxChars = 0;
  for (const line of lines) {
    let width = 0;
    for (const ch of line) {
      // 全角字符（含中文、全角标点）约 1em，其余约 0.56em
      width += /[　-〿一-鿿＀-￯]/.test(ch) ? 1 : 0.56;
    }
    maxChars = Math.max(maxChars, width);
  }
  const w = Math.max(layer.fontSize * 0.6, maxChars * layer.fontSize + layer.letterSpacing * Math.max(0, maxChars - 1));
  const h = lines.length * layer.fontSize * layer.lineHeight;
  return { w, h };
}

/** 图层在局部坐标系下的包围盒（不含 transform） */
export function layerLocalBounds(layer: MasterLayer): { x: number; y: number; w: number; h: number } {
  switch (layer.type) {
    case 'text': {
      const b = textBounds(layer);
      // 首行基线在 y=0，向上约 0.8em、向下约 0.25em
      return { x: 0, y: -layer.fontSize * 0.82, w: b.w, h: b.h + layer.fontSize * 0.1 };
    }
    case 'rect':
      return { x: 0, y: 0, w: layer.width, h: layer.height };
    case 'ellipse':
      return { x: 0, y: 0, w: layer.width, h: layer.height };
    case 'path':
      // 路径层在母版中都按给定 d 绘制；给一个基于 width/height 的保守命中盒
      return { x: 0, y: 0, w: layer.width || 200, h: layer.height || 120 };
  }
}

function paintAttrs(layer: MasterLayer): string {
  const attrs: string[] = [];
  if (layer.fill === 'none') attrs.push('fill="none"');
  else attrs.push(`fill="${escapeXml(layer.fill)}"`);
  if (layer.stroke === 'none' || layer.strokeWidth <= 0) {
    attrs.push('stroke="none"');
  } else {
    attrs.push(`stroke="${escapeXml(layer.stroke)}"`);
    attrs.push(`stroke-width="${layer.strokeWidth}"`);
    attrs.push('stroke-linejoin="round"', 'stroke-linecap="round"');
  }
  return attrs.join(' ');
}

function renderText(layer: MasterLayer): string {
  const lines = layer.text.split('\n');
  const anchor =
    layer.align === 'middle' ? 'middle' : layer.align === 'end' ? 'end' : 'start';
  const lineStep = layer.fontSize * layer.lineHeight;
  const tspans = lines
    .map((line, i) => {
      const dy = i === 0 ? 0 : lineStep;
      return `<tspan x="0" dy="${dy.toFixed(2)}">${escapeXml(line)}</tspan>`;
    })
    .join('');
  return [
    '<text',
    ` x="0" y="0"`,
    ` font-family="${escapeXml(layer.fontFamily)}"`,
    ` font-size="${layer.fontSize}"`,
    ` font-weight="${layer.fontWeight}"`,
    ` letter-spacing="${layer.letterSpacing}"`,
    ` text-anchor="${anchor}"`,
    ` fill="${escapeXml(layer.fill)}"`,
    `>${tspans}</text>`,
  ].join('');
}

function renderShape(layer: MasterLayer): string {
  const paint = paintAttrs(layer);
  switch (layer.type) {
    case 'text':
      return renderText(layer);
    case 'rect':
      return `<rect x="0" y="0" width="${layer.width}" height="${layer.height}" rx="${layer.rx}" ry="${layer.rx}" ${paint} />`;
    case 'ellipse':
      return `<ellipse cx="${layer.width / 2}" cy="${layer.height / 2}" rx="${layer.width / 2}" ry="${layer.height / 2}" ${paint} />`;
    case 'path':
      return `<path d="${escapeXml(layer.d)}" ${paint} />`;
  }
}

/** 渲染单个图层（已合并覆盖）为 SVG 片段 */
export function renderLayerSvg(layer: MasterLayer): string {
  if (!layer.visible) return '';
  const transform = `translate(${round(layer.x)} ${round(layer.y)}) rotate(${round(layer.rotation)})`;
  const opacity = layer.opacity < 1 ? ` opacity="${round3(layer.opacity)}"` : '';
  return `<g transform="${transform}"${opacity}>${renderShape(layer)}</g>`;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export interface RenderTarget {
  canvas: DocState['canvas'];
  layers: MasterLayer[];
}

/** 渲染母版本身（无任何单牌覆盖） */
export function renderMasterSvg(doc: RenderTarget): string {
  return renderDocument(doc, undefined);
}

/** 渲染某一块牌：母版 + 该牌的稀疏覆盖合并 */
export function renderSignSvg(doc: RenderTarget, sign: Sign): string {
  return renderDocument(doc, sign);
}

function renderDocument(doc: RenderTarget, sign: Sign | undefined): string {
  const { width, height } = doc.canvas;
  const body = doc.layers
    .map((master) => {
      const effective = sign ? resolveLayer(master, sign.overrides[master.id]) : master;
      return renderLayerSvg(effective);
    })
    .filter((s) => s.length > 0)
    .join('\n  ');

  const title = sign ? escapeXml(sign.name) : '楼层导览牌母版';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
  width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" version="1.1"
  role="img" aria-label="${title}">
  <title>${title}</title>
  <desc>楼层导览牌套版系统导出 · ${sign ? '单牌：' + title : '母版'}</desc>
  <rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>
  ${body}
</svg>
`;
}
