import { memo, useMemo, useState } from 'react';
import {
  MAX_SIGNS,
  type DocState,
  type OverrideItemKey,
  type Sign,
  OVERRIDE_ITEM_LABELS,
  countOverriddenItems,
  overriddenItems,
} from '../core/model';

export interface SignsPanelProps {
  doc: DocState;
  openedSignId: string | null;
  onOpenSign: (id: string) => void;
  onSetCount: (n: number) => void;
  onRenameSign: (id: string, name: string) => void;
  onRestoreItem: (signId: string, layerId: string, item: OverrideItemKey) => void;
  onRestoreAll: (signId: string) => void;
  onDownloadSign: (sign: Sign) => void;
}

export function SignsPanel(props: SignsPanelProps) {
  const { doc, openedSignId, onOpenSign, onSetCount, onRenameSign, onRestoreItem, onRestoreAll, onDownloadSign } = props;
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return doc.signs;
    return doc.signs.filter(
      (s, i) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q) || String(i + 1).includes(q),
    );
  }, [doc.signs, query]);

  const openedSign = doc.signs.find((s) => s.id === openedSignId) ?? null;
  const totalChanges = openedSign ? countOverriddenItems(openedSign, doc.layers) : 0;

  return (
    <div className="panel-inner signs-panel">
      <section className="card sign-list-card">
        <header className="card-header">
          <h2>牌册</h2>
          <span className="card-count">{doc.signs.length} / {MAX_SIGNS}</span>
        </header>

        <div className="count-stepper" aria-label="牌数量">
          <button type="button" className="step-btn" onClick={() => onSetCount(doc.signs.length - 1)} disabled={doc.signs.length <= 1} aria-label="减少一块牌">−</button>
          <input
            className="count-input"
            type="number"
            min={1}
            max={MAX_SIGNS}
            value={doc.signs.length}
            aria-label="牌的数量（最多 500）"
            onChange={(e) => {
              const n = e.target.valueAsNumber;
              if (Number.isFinite(n)) onSetCount(n);
            }}
          />
          <button type="button" className="step-btn" onClick={() => onSetCount(doc.signs.length + 1)} disabled={doc.signs.length >= MAX_SIGNS} aria-label="增加一块牌">+</button>
          <button
            type="button"
            className="quick-max-btn"
            onClick={() => onSetCount(MAX_SIGNS)}
            disabled={doc.signs.length >= MAX_SIGNS}
            title="一次排满 500 块牌"
          >
            排满 500
          </button>
        </div>

        <input
          className="search-input"
          type="search"
          placeholder="搜索牌名 / 序号…"
          value={query}
          aria-label="搜索牌"
          onChange={(e) => setQuery(e.target.value)}
        />

        <ul className="sign-list" role="listbox" aria-label="导览牌列表">
          {filtered.map((sign) => {
            const index = doc.signs.findIndex((s) => s.id === sign.id);
            return (
              <SignRow
                key={sign.id}
                sign={sign}
                index={index}
                changeCount={countOverriddenItems(sign, doc.layers)}
                active={sign.id === openedSignId}
                onOpen={onOpenSign}
              />
            );
          })}
          {filtered.length === 0 && <li className="list-empty">没有匹配的牌</li>}
        </ul>
      </section>

      <section className="card inspector-card">
        <header className="card-header">
          <h2>本牌改动与恢复</h2>
          {openedSign && totalChanges > 0 && <span className="change-pill">{totalChanges} 项已改</span>}
        </header>
        {!openedSign ? (
          <div className="empty-hint">从上方牌册打开任意一块牌，即可预览、单独改字或移动图层。</div>
        ) : (
          <>
            <label className="sign-name-field">
              <span className="field-label">牌名（用于导出文件名与清单）</span>
              <input
                className="text-input"
                value={openedSign.name}
                aria-label="牌名称"
                onChange={(e) => onRenameSign(openedSign.id, e.target.value)}
              />
            </label>

            <ChangeList
              doc={doc}
              sign={openedSign}
              onRestoreItem={onRestoreItem}
            />

            <div className="inspector-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={totalChanges === 0}
                onClick={() => onRestoreAll(openedSign.id)}
              >
                全部恢复母版
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => onDownloadSign(openedSign)}>
                下载此牌 SVG
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

const SignRow = memo(function SignRow({
  sign,
  index,
  changeCount,
  active,
  onOpen,
}: {
  sign: Sign;
  index: number;
  changeCount: number;
  active: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <li className={`sign-row ${active ? 'active' : ''}`} role="option" aria-selected={active}>
      <button type="button" className="sign-row-btn" onClick={() => onOpen(sign.id)}>
        <span className="sign-index">{String(index + 1).padStart(3, '0')}</span>
        <span className="sign-name-text">{sign.name}</span>
        {changeCount > 0 && <span className="override-badge" title={`${changeCount} 个属性项单独改过`}>{changeCount}改</span>}
      </button>
    </li>
  );
});

function ChangeList({
  doc,
  sign,
  onRestoreItem,
}: {
  doc: DocState;
  sign: Sign;
  onRestoreItem: (signId: string, layerId: string, item: OverrideItemKey) => void;
}) {
  const groups = doc.layers
    .map((layer) => ({ layer, items: overriddenItems(layer, sign.overrides[layer.id]) }))
    .filter((g) => g.items.length > 0);

  if (groups.length === 0) {
    return (
      <div className="empty-hint compact">
        此牌没有任何单独改动，所有属性均取母版当前值。
        <br />
        在画布中拖动图层，或在左侧属性面板改字 / 改色，改动会逐项记录在这里。
      </div>
    );
  }

  return (
    <ul className="change-list">
      {groups.map(({ layer, items }) => (
        <li key={layer.id} className="change-group">
          <div className="change-group-title">
            <span className={`layer-type-icon type-${layer.type}`}>{layer.type === 'text' ? 'T' : layer.type === 'rect' ? '▭' : layer.type === 'ellipse' ? '◯' : '✦'}</span>
            {layer.name}
          </div>
          <ul className="change-items">
            {items.map((item) => (
              <li key={item} className="change-item">
                <span className="change-item-label">{OVERRIDE_ITEM_LABELS[item]}</span>
                <button
                  type="button"
                  className="restore-item-btn"
                  onClick={() => onRestoreItem(sign.id, layer.id, item)}
                  title={`把「${layer.name} · ${OVERRIDE_ITEM_LABELS[item]}」恢复为母版当前值`}
                >
                  ↺ 恢复
                </button>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
