import { useEffect, useRef, useState } from 'react';
import {
  type DocState,
  type LayerType,
  type Sign,
  type OverrideItemKey,
  type LayerOverride,
  resolveLayer,
  overriddenItems,
} from '../core/model';
import { LayerForm } from './LayerForm';
import { EyeIcon, EyeOffIcon, TrashIcon } from './Icons';

const TYPE_ICON: Record<LayerType, string> = {
  text: 'T',
  rect: '▭',
  ellipse: '◯',
  path: '✦',
};

const ADD_BUTTONS: { type: LayerType; label: string; title: string }[] = [
  { type: 'text', label: '文字层', title: '添加文字图层' },
  { type: 'rect', label: '矩形', title: '添加矩形图层' },
  { type: 'ellipse', label: '椭圆', title: '添加椭圆图层' },
  { type: 'path', label: '路径', title: '添加路径图层（箭头预设）' },
];

export interface MasterPanelProps {
  doc: DocState;
  mode: 'master' | 'sign';
  sign: Sign | null;
  selectedLayerId: string | null;
  onSelectLayer: (id: string | null) => void;
  onAddLayer: (type: LayerType) => void;
  onDeleteLayer: (id: string) => void;
  onReorderLayer: (id: string, dir: -1 | 1) => void;
  onPatchMaster: (id: string, patch: Partial<DocState['layers'][number]>) => void;
  onPatchSign: (signId: string, layerId: string, patch: LayerOverride) => void;
  onRestoreItem: (signId: string, layerId: string, item: OverrideItemKey) => void;
  onRestoreLayer: (signId: string, layerId: string) => void;
}

export function MasterPanel(props: MasterPanelProps) {
  const {
    doc, mode, sign, selectedLayerId, onSelectLayer,
    onAddLayer, onDeleteLayer, onReorderLayer, onPatchMaster, onPatchSign,
    onRestoreItem, onRestoreLayer,
  } = props;

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const confirmTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (confirmTimer.current !== null) window.clearTimeout(confirmTimer.current);
    };
  }, []);

  const selectedLayer = doc.layers.find((l) => l.id === selectedLayerId) ?? null;
  const signCtx = mode === 'sign' && sign && selectedLayer;
  const effectiveValues =
    signCtx && sign
      ? resolveLayer(selectedLayer, sign.overrides[selectedLayer.id])
      : selectedLayer;
  const overrideSet = new Set<OverrideItemKey>(
    signCtx && sign ? overriddenItems(selectedLayer, sign.overrides[selectedLayer.id]) : [],
  );
  const layerOverrideCount = overrideSet.size;

  const handleDeleteClick = (id: string) => {
    if (confirmDeleteId === id) {
      onDeleteLayer(id);
      setConfirmDeleteId(null);
      if (confirmTimer.current !== null) window.clearTimeout(confirmTimer.current);
    } else {
      setConfirmDeleteId(id);
      if (confirmTimer.current !== null) window.clearTimeout(confirmTimer.current);
      confirmTimer.current = window.setTimeout(() => setConfirmDeleteId(null), 3500);
    }
  };

  return (
    <div className="panel-inner master-panel">
      <section className="card">
        <header className="card-header">
          <h2>母版图层</h2>
          <span className="card-count">{doc.layers.length} 层</span>
        </header>
        <p className="card-desc">
          所有牌共用这份母版。删除图层会同时清掉各牌在该层的单独改动；同名重加按全新图层处理。
        </p>
        <div className="add-layer-grid">
          {ADD_BUTTONS.map((b) => (
            <button key={b.type} type="button" className="add-layer-btn" title={b.title} onClick={() => onAddLayer(b.type)}>
              <span className="add-icon">{TYPE_ICON[b.type]}</span>
              {b.label}
            </button>
          ))}
        </div>
        <ul className="layer-list" role="listbox" aria-label="母版图层列表">
          {doc.layers.map((layer, idx) => {
            const active = layer.id === selectedLayerId;
            const ovCount = sign && mode === 'sign'
              ? overriddenItems(layer, sign.overrides[layer.id]).length
              : 0;
            return (
              <li
                key={layer.id}
                className={`layer-row ${active ? 'active' : ''} ${!layer.visible ? 'hidden-layer' : ''}`}
                role="option"
                aria-selected={active}
              >
                <button
                  type="button"
                  className="layer-select"
                  onClick={() => onSelectLayer(layer.id)}
                  title={`${layer.name}（${layer.type}）`}
                >
                  <span className={`layer-type-icon type-${layer.type}`}>{TYPE_ICON[layer.type]}</span>
                  <span className="layer-name">{layer.name}</span>
                  {ovCount > 0 && <span className="override-badge" title={`此牌在该层有 ${ovCount} 项单独改动`}>{ovCount}改</span>}
                </button>
                <span className="layer-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title={layer.visible ? '隐藏图层（导出也不含）' : '显示图层'}
                    aria-label={layer.visible ? `隐藏 ${layer.name}` : `显示 ${layer.name}`}
                    aria-pressed={!layer.visible}
                    onClick={() => onPatchMaster(layer.id, { visible: !layer.visible })}
                  >
                    {layer.visible ? <EyeIcon /> : <EyeOffIcon />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="上移一层"
                    aria-label={`上移 ${layer.name}`}
                    disabled={idx === 0}
                    onClick={() => onReorderLayer(layer.id, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="下移一层"
                    aria-label={`下移 ${layer.name}`}
                    disabled={idx === doc.layers.length - 1}
                    onClick={() => onReorderLayer(layer.id, 1)}
                  >
                    ↓
                  </button>
                  {confirmDeleteId === layer.id ? (
                    <button
                      type="button"
                      className="icon-btn danger confirm-delete"
                      title="再次点击确认删除（并清除各牌该层改动）"
                      aria-label={`确认删除 ${layer.name}`}
                      onClick={() => handleDeleteClick(layer.id)}
                    >
                      确认
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="删除母版图层（清除所有牌在该层的改动）"
                      aria-label={`删除 ${layer.name}`}
                      onClick={() => handleDeleteClick(layer.id)}
                    >
                      <TrashIcon />
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card property-card">
        <header className="card-header">
          <h2>
            {signCtx ? '单牌图层属性' : '母版图层属性'}
          </h2>
          {selectedLayer && (
            <span className={`context-chip ${signCtx ? 'chip-sign' : 'chip-master'}`}>
              {signCtx ? `正在改：${sign!.name}` : '直接改母版'}
            </span>
          )}
        </header>
        {!selectedLayer ? (
          <div className="empty-hint">
            在上方图层列表或中间画布点选一个图层，即可编辑属性。
            <br />
            {mode === 'sign' && sign
              ? '单牌模式下的修改只作用于当前这一块牌；带 ↺ 的属性可逐项恢复母版当前值。'
              : '母版修改会自动传播到所有「没有单独改过该属性」的牌。'}
          </div>
        ) : (
          <>
            {signCtx && (
              <div className="sign-context-banner">
                {layerOverrideCount > 0
                  ? `此层已有 ${layerOverrideCount} 项单独改动（琥珀色 ↺ 可逐项恢复）。`
                  : '此层目前完全跟随母版；在这里改动即成为该牌的单独覆盖。'}
                {layerOverrideCount > 0 && (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => onRestoreLayer(sign!.id, selectedLayer.id)}
                  >
                    恢复此层全部
                  </button>
                )}
              </div>
            )}
            <LayerForm
              layer={selectedLayer}
              values={effectiveValues!}
              context={signCtx ? 'sign' : 'master'}
              overridden={overrideSet}
              onPatch={(patch) => {
                if (signCtx && sign) {
              onPatchSign(sign.id, selectedLayer.id, patch);
                } else {
                  onPatchMaster(selectedLayer.id, patch);
                }
              }}
              onRestoreItem={(item) => {
                if (signCtx && sign) onRestoreItem(sign.id, selectedLayer.id, item);
              }}
            />
          </>
        )}
      </section>
    </div>
  );
}
