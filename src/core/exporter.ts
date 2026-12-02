// 整套导出：把快照中的每块牌渲染成独立 SVG，再打成一个 ZIP。
// 关键语义：调用方必须在「点击导出的同一时刻」传入 captureSnapshot(doc)
// 的深拷贝；本管线只读写这份快照，出图期间用户对实时文档的任何编辑
// 都不会进入本次导出。

import JSZip from 'jszip';
import { type DocState, svgFileName } from './model';
import { renderSignSvg } from './svg';

export interface ExportProgress {
  done: number;
  total: number;
  phase: 'render' | 'zip' | 'done';
}

export type ProgressListener = (p: ExportProgress) => void;

const YIELD_EVERY = 20;

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * 生成整套 SVG 的 ZIP Blob。
 * 每渲染 YIELD_EVERY 块就让出一次事件循环，保证出图期间界面可照常编辑。
 */
export async function exportSignsZip(
  snapshot: DocState,
  onProgress?: ProgressListener,
): Promise<Blob> {
  const total = snapshot.signs.length;
  const zip = new JSZip();
  const folder = zip.folder('floor-signs') ?? zip;

  for (let i = 0; i < total; i += 1) {
    const sign = snapshot.signs[i];
    const svg = renderSignSvg(snapshot, sign);
    folder.file(svgFileName(i, sign), svg, { compression: 'STORE' });
    if ((i + 1) % YIELD_EVERY === 0 || i + 1 === total) {
      onProgress?.({ done: i + 1, total, phase: 'render' });
      // 让出主线程：React 可以响应期间的编辑与进度刷新
      await yieldToEventLoop();
    }
  }

  onProgress?.({ done: total, total, phase: 'zip' });
  // 统一生成 Uint8Array 再包成 Blob：浏览器与 Node 测试环境行为一致
  const bytes = await zip.generateAsync(
    {
      type: 'uint8array',
      compression: 'STORE',
    },
    (meta) => {
      onProgress?.({ done: Math.round(meta.percent), total: 100, phase: 'zip' });
    },
  );
  onProgress?.({ done: total, total, phase: 'done' });
  // 复制出独立 ArrayBuffer，兼容新版 TS 的 Uint8Array 泛型类型与 BlobPart
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  return new Blob([buffer], { type: 'application/zip' });
}

/** 单块牌的独立 SVG 字符串（供「下载此牌」使用，取调用时刻的实时状态） */
export function exportSingleSignSvg(doc: DocState, signId: string): string | null {
  const sign = doc.signs.find((s) => s.id === signId);
  return sign ? renderSignSvg(doc, sign) : null;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 延迟回收，确保浏览器已开始读取
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadTextFile(text: string, filename: string, mime = 'image/svg+xml'): void {
  downloadBlob(new Blob([text], { type: `${mime};charset=utf-8` }), filename);
}

export function timestampSlug(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
