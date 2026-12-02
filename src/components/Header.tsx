import { MAX_SIGNS } from '../core/model';

export interface ExportUiState {
  status: 'idle' | 'running' | 'done' | 'error';
  done: number;
  total: number;
  phase: 'render' | 'zip' | 'done';
  message?: string;
}

export const IDLE_EXPORT: ExportUiState = { status: 'idle', done: 0, total: 0, phase: 'done' };

export function Header({
  signCount,
  exportState,
  onExport,
}: {
  signCount: number;
  exportState: ExportUiState;
  onExport: () => void;
}) {
  const running = exportState.status === 'running';
  const pct =
    exportState.phase === 'zip'
      ? Math.min(100, exportState.done)
      : exportState.total > 0
        ? Math.round((exportState.done / exportState.total) * 100)
        : 0;

  return (
    <header className="app-header">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 32 32">
            <rect x="2" y="2" width="28" height="28" rx="6" fill="#143D6B" />
            <path d="M9 22 V10 h3 v10 h8 v3 H9 Z" fill="#E3B341" />
            <path d="M20 10 h4 l-5 7 5 7 h-4 l-5-7 z" fill="#FFFFFF" opacity="0.92" />
          </svg>
        </span>
        <div className="brand-text">
          <h1>楼层导览牌套版系统</h1>
          <p>一份母版 · 字段级继承与逐项恢复 · 最多 {MAX_SIGNS} 块 · 整套导出独立 SVG</p>
        </div>
      </div>

      <div className="header-export">
        <div className={`export-status status-${exportState.status}`} role="status" aria-live="polite">
          {running && (
            <>
              <span className="spinner" aria-hidden="true" />
              <span>
                正在{exportState.phase === 'zip' ? '压缩打包' : '出图'} {exportState.done}
                {exportState.phase === 'render' ? ` / ${exportState.total}` : '%'}
                （可继续编辑，内容以点击导出时为准）
              </span>
              <span className="progress-track">
                <span className="progress-fill" style={{ width: `${pct}%` }} />
              </span>
            </>
          )}
          {exportState.status === 'done' && (
            <span className="export-done">✓ {exportState.message ?? `已导出 ${signCount} 块牌`}</span>
          )}
          {exportState.status === 'error' && <span className="export-error">导出失败：{exportState.message}</span>}
          {exportState.status === 'idle' && <span className="export-idle">点击导出时对母版与全部单牌改动做快照，随后分块渲染打包</span>}
        </div>
        <button type="button" className="btn btn-primary export-btn" onClick={onExport} disabled={running}>
          {running ? `出图中 ${pct}%` : `导出整套 SVG（ZIP · ${signCount} 块）`}
        </button>
      </div>
    </header>
  );
}
