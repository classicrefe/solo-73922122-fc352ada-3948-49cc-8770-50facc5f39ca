import { useCallback, useEffect, useMemo, useState } from 'react';
import { Header, IDLE_EXPORT, type ExportUiState } from './components/Header';
import { MasterPanel } from './components/MasterPanel';
import { Stage, type ViewMode } from './components/Stage';
import { SignsPanel } from './components/SignsPanel';
import {
  addMasterLayer,
  addSign,
  createLayer,
  deleteMasterLayer,
  restoreAllSignOverrides,
  restoreOverrideItem,
  restoreLayerOverrides,
  renameSign,
  reorderMasterLayer,
  setSignCount,
  setSignOverride,
  updateMasterLayer,
  type LayerOverride,
  type LayerType,
  type MasterLayer,
  type OverrideItemKey,
  svgFileName,
} from './core/model';
import { docStore, useDoc } from './core/store';
import * as coreModel from './core/model';
import {
  downloadTextFile,
  downloadBlob,
  exportSignsZip,
  exportSingleSignSvg,
  timestampSlug,
} from './core/exporter';

export default function App() {
  const doc = useDoc();
  const [mode, setMode] = useState<ViewMode>('sign');
  const [openedSignId, setOpenedSignId] = useState<string | null>(doc.signs[0]?.id ?? null);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>('layer-title');
  const [exportState, setExportState] = useState<ExportUiState>(IDLE_EXPORT);

  // 若当前打开的牌被数量裁剪移除，回退到第一块
  useEffect(() => {
    if (openedSignId && !doc.signs.some((s) => s.id === openedSignId)) {
      setOpenedSignId(doc.signs[0]?.id ?? null);
    }
  }, [doc.signs, openedSignId]);

  const openedSign = useMemo(
    () => doc.signs.find((s) => s.id === openedSignId) ?? doc.signs[0] ?? null,
    [doc.signs, openedSignId],
  );

  // —— 稳定的动作集合：一律基于 store 最新文档提交 ——
  const actions = useMemo(
    () => ({
      patchMaster: (id: string, patch: Partial<MasterLayer>) =>
        docStore.commit(updateMasterLayer(docStore.getSnapshot(), id, patch)),
      addLayer: (type: LayerType) => {
        const current = docStore.getSnapshot();
        const layer = createLayer(type, current.layers.map((l) => l.name));
        docStore.commit(addMasterLayer(current, layer));
        setSelectedLayerId(layer.id);
        setMode('master');
      },
      deleteLayer: (id: string) => docStore.commit(deleteMasterLayer(docStore.getSnapshot(), id)),
      reorderLayer: (id: string, dir: -1 | 1) =>
        docStore.commit(reorderMasterLayer(docStore.getSnapshot(), id, dir)),
      patchSign: (signId: string, layerId: string, patch: LayerOverride) =>
        docStore.commit(setSignOverride(docStore.getSnapshot(), signId, layerId, patch)),
      restoreItem: (signId: string, layerId: string, item: OverrideItemKey) =>
        docStore.commit(restoreOverrideItem(docStore.getSnapshot(), signId, layerId, item)),
      restoreLayer: (signId: string, layerId: string) =>
        docStore.commit(restoreLayerOverrides(docStore.getSnapshot(), signId, layerId)),
      restoreAll: (signId: string) =>
        docStore.commit(restoreAllSignOverrides(docStore.getSnapshot(), signId)),
      renameSign: (signId: string, name: string) =>
        docStore.commit(renameSign(docStore.getSnapshot(), signId, name)),
      setCount: (n: number) => docStore.commit(setSignCount(docStore.getSnapshot(), n)),
      addSign: () => docStore.commit(addSign(docStore.getSnapshot())),
      downloadSign: (signId: string) => {
        const current = docStore.getSnapshot();
        const svg = exportSingleSignSvg(current, signId);
        const sign = current.signs.find((s) => s.id === signId);
        if (svg && sign) downloadTextFile(svg, svgFileName(current.signs.findIndex((s) => s.id === signId), sign));
      },
    }),
    [],
  );

  const openSign = useCallback((id: string) => {
    setOpenedSignId(id);
    setMode('sign');
  }, []);

  // —— 整套导出：点击瞬间同步快照，之后管线只认快照 ——
  const handleExport = useCallback(async () => {
    if (exportState.status === 'running') return;
    const snapshot = docStore.snapshot(); // ← 以点击导出时的母版+单牌改动为准
    setExportState({ status: 'running', done: 0, total: snapshot.signs.length, phase: 'render' });
    try {
      const blob = await exportSignsZip(snapshot, (p) => {
        setExportState((prev) =>
          prev.status === 'running' ? { ...prev, done: p.done, total: p.total, phase: p.phase } : prev,
        );
      });
      downloadBlob(blob, `楼层导览牌整套SVG-${timestampSlug()}.zip`);
      setExportState({
        status: 'done',
        done: snapshot.signs.length,
        total: snapshot.signs.length,
        phase: 'done',
        message: `已打包 ${snapshot.signs.length} 块牌的独立 SVG（ZIP 内 floor-signs/ 目录）`,
      });
    } catch (err) {
      setExportState({
        status: 'error',
        done: 0,
        total: 0,
        phase: 'done',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }, [exportState.status]);

  // 便于自动化实测 / 控制台排查的桥接
  useEffect(() => {
    (window as unknown as { __FG?: unknown }).__FG = {
      docStore,
      exportSignsZip,
      downloadBlob,
      model: coreModel,
    };
  }, []);

  return (
    <div className="app">
      <Header signCount={doc.signs.length} exportState={exportState} onExport={handleExport} />
      <main className="workspace">
        <aside className="column column-left" aria-label="母版编辑区">
          <MasterPanel
            doc={doc}
            mode={mode}
            sign={openedSign}
            selectedLayerId={selectedLayerId}
            onSelectLayer={setSelectedLayerId}
            onAddLayer={actions.addLayer}
            onDeleteLayer={actions.deleteLayer}
            onReorderLayer={actions.reorderLayer}
            onPatchMaster={actions.patchMaster}
            onPatchSign={actions.patchSign}
            onRestoreItem={actions.restoreItem}
            onRestoreLayer={actions.restoreLayer}
          />
        </aside>
        <div className="column column-center">
          <Stage
            doc={doc}
            mode={mode}
            sign={openedSign}
            selectedLayerId={selectedLayerId}
            onSelectLayer={setSelectedLayerId}
            onPatchMaster={actions.patchMaster}
            onPatchSign={actions.patchSign}
            onSwitchMode={setMode}
          />
        </div>
        <aside className="column column-right" aria-label="牌册与恢复">
          <SignsPanel
            doc={doc}
            openedSignId={openedSign?.id ?? null}
            onOpenSign={openSign}
            onSetCount={actions.setCount}
            onRenameSign={actions.renameSign}
            onRestoreItem={actions.restoreItem}
            onRestoreAll={actions.restoreAll}
            onDownloadSign={(s) => actions.downloadSign(s.id)}
          />
        </aside>
      </main>
      <footer className="app-footer">
        楼层导览牌套版系统 · Vite + TypeScript + React · 覆盖按「图层 id + 属性键」记录 · 母版删层即清各牌该层改动
      </footer>
    </div>
  );
}
