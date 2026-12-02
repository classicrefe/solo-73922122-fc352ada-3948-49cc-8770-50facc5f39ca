import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type DocState,
  type LayerOverride,
  type MasterLayer,
  type Sign,
  overriddenItems,
  resolveLayer,
} from '../core/model';
import { layerLocalBounds, textBounds } from '../core/svg';

export type ViewMode = 'master' | 'sign';

export interface StageProps {
  doc: DocState;
  mode: ViewMode;
  sign: Sign | null;
  selectedLayerId: string | null;
  onSelectLayer: (id: string | null) => void;
  onPatchMaster: (id: string, patch: Partial<MasterLayer>) => void;
  onPatchSign: (signId: string, layerId: string, patch: LayerOverride) => void;
  onSwitchMode: (mode: ViewMode) => void;
}

interface DragState {
  id: string;
  pointerId: number;
  startCanvasX: number;
  startCanvasY: number;
  originX: number;
  originY: number;
}

export function Stage(props: StageProps) {
  const { doc, mode, sign, selectedLayerId, onSelectLayer, onPatchMaster, onPatchSign, onSwitchMode } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setBox({ w: r.width, h: r.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = 28;
  const scale =
    box.w > 0 && box.h > 0
      ? Math.min((box.w - pad * 2) / CANVAS_WIDTH, (box.h - pad * 2) / CANVAS_HEIGHT)
      : 0;
  const dispW = Math.max(0, CANVAS_WIDTH * scale);
  const dispH = Math.max(0, CANVAS_HEIGHT * scale);

  const toCanvas = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg || scale === 0) return { x: 0, y: 0 };
    const r = svg.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * CANVAS_WIDTH,
      y: ((clientY - r.top) / r.height) * CANVAS_HEIGHT,
    };
  };

  const beginDrag = (e: React.PointerEvent<SVGGElement>, layer: MasterLayer, effective: MasterLayer) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelectLayer(layer.id);
    const pt = toCanvas(e.clientX, e.clientY);
    dragRef.current = {
      id: layer.id,
      pointerId: e.pointerId,
      startCanvasX: pt.x,
      startCanvasY: pt.y,
      originX: effective.x,
      originY: effective.y,
    };
    setDraggingId(layer.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 某些环境下 capture 可能失败，不影响拖动 */
    }
  };

  const moveDrag = (e: React.PointerEvent<SVGGElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const pt = toCanvas(e.clientX, e.clientY);
    const nx = Math.round(d.originX + (pt.x - d.startCanvasX));
    const ny = Math.round(d.originY + (pt.y - d.startCanvasY));
    if (mode === 'master') {
      onPatchMaster(d.id, { x: nx, y: ny });
    } else if (sign) {
      onPatchSign(sign.id, d.id, { x: nx, y: ny });
    }
  };

  const endDrag = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(dragRef.current.pointerId);
    } catch {
      /* ignore */
    }
    dragRef.current = null;
    setDraggingId(null);
  };

  // 键盘方向键微调选中图层（1px，Shift+方向 10px）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      const map: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
      };
      const dir = map[e.key];
      if (!dir || !selectedLayerId) return;
      const layer = doc.layers.find((l) => l.id === selectedLayerId);
      if (!layer) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = dir[0] * step;
      const dy = dir[1] * step;
      if (mode === 'master') {
        onPatchMaster(layer.id, { x: layer.x + dx, y: layer.y + dy });
      } else if (sign) {
        const eff = resolveLayer(layer, sign.overrides[layer.id]);
        onPatchSign(sign.id, layer.id, { x: eff.x + dx, y: eff.y + dy });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, mode, sign, selectedLayerId, onPatchMaster, onPatchSign]);

  const selectedMaster = doc.layers.find((l) => l.id === selectedLayerId) ?? null;
  const selectedEffective =
    selectedMaster && mode === 'sign' && sign
      ? resolveLayer(selectedMaster, sign.overrides[selectedMaster.id])
      : selectedMaster;
  const selectedBounds = selectedEffective ? layerLocalBounds(selectedEffective) : null;

  return (
    <section className="stage">
      <div className="stage-toolbar">
        <div className="mode-segmented" role="tablist" aria-label="预览模式">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'master'}
            className={mode === 'master' ? 'seg-active' : ''}
            onClick={() => onSwitchMode('master')}
          >
            母版预览
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'sign'}
            className={mode === 'sign' ? 'seg-active' : ''}
            onClick={() => onSwitchMode('sign')}
            disabled={!sign}
          >
            单牌预览{sign ? ` · ${sign.name}` : ''}
          </button>
        </div>
        <div className="stage-toolbar-hint">
          拖动图层移动 · 点击选中 · 方向键微调（Shift ×10）
        </div>
      </div>

      <div className="stage-canvas" ref={wrapRef}>
        {scale === 0 ? (
          <div className="stage-loading">正在排版画布…</div>
        ) : (
          <svg
            ref={svgRef}
            className={`stage-svg ${draggingId ? 'is-dragging' : ''}`}
            width={dispW}
            height={dispH}
            viewBox={`0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`}
            xmlns="http://www.w3.org/2000/svg"
            onPointerDown={(e) => {
              if (e.target === svgRef.current) onSelectLayer(null);
            }}
          >
            {/* 画布白底（母版底色层会覆盖它） */}
            <rect x={0} y={0} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} fill="#ffffff" />
            {doc.layers.map((master) => {
              const override = mode === 'sign' && sign ? sign.overrides[master.id] : undefined;
              const eff = mode === 'sign' && sign ? resolveLayer(master, override) : master;
              const items = overriddenItems(master, override);
              const isSelected = master.id === selectedLayerId;
              const bounds = layerLocalBounds(eff);
              return (
                <LayerNode
                  key={master.id}
                  layer={eff}
                  master={master}
                  hasOverride={items.length > 0}
                  isSelected={isSelected}
                  isDragging={draggingId === master.id}
                  bounds={bounds}
                  onPointerDown={(e) => beginDrag(e, master, eff)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onSelect={() => onSelectLayer(master.id)}
                />
              );
            })}
            {selectedEffective && selectedBounds && (
              <g
                className="selection-overlay"
                transform={`translate(${selectedEffective.x} ${selectedEffective.y}) rotate(${selectedEffective.rotation})`}
                pointerEvents="none"
              >
                <rect
                  x={selectedBounds.x - 4}
                  y={selectedBounds.y - 4}
                  width={selectedBounds.w + 8}
                  height={selectedBounds.h + 8}
                  fill="none"
                  stroke="#FFD166"
                  strokeWidth={2}
                  strokeDasharray="7 5"
                  rx={4}
                />
                <rect x={selectedBounds.x - 4} y={selectedBounds.y - 4} width={7} height={7} fill="#FFD166" />
                <rect
                  x={selectedBounds.x + selectedBounds.w + 4 - 7}
                  y={selectedBounds.y - 4}
                  width={7}
                  height={7}
                  fill="#FFD166"
                />
              </g>
            )}
          </svg>
        )}
      </div>
      <div className="stage-statusbar">
        <span>
          画布 {CANVAS_WIDTH} × {CANVAS_HEIGHT}（设计单位）
        </span>
        <span>
          {mode === 'master'
            ? '当前编辑对象：母版（改动传播到所有未单独改过的牌）'
            : sign
              ? `当前编辑对象：${sign.name}（改动仅作用于此牌）`
              : '未选择牌'}
        </span>
      </div>
    </section>
  );
}

interface LayerNodeProps {
  layer: MasterLayer;
  master: MasterLayer;
  hasOverride: boolean;
  isSelected: boolean;
  isDragging: boolean;
  bounds: { x: number; y: number; w: number; h: number };
  onPointerDown: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerMove: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerUp: (e: React.PointerEvent<SVGGElement>) => void;
  onSelect: () => void;
}

/** 画布中的单个图层：可视图形 + 透明命中区 + 覆盖标记 */
function LayerNode({
  layer,
  master,
  hasOverride,
  isSelected,
  isDragging,
  bounds,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onSelect,
}: LayerNodeProps) {
  if (!layer.visible) return null;
  const textHit = layer.type === 'text' ? textBounds(layer) : null;
  return (
    <g
      className={`stage-layer ${isSelected ? 'selected' : ''} ${isDragging ? 'dragging' : ''}`}
      transform={`translate(${layer.x} ${layer.y}) rotate(${layer.rotation})`}
      opacity={layer.opacity < 1 ? layer.opacity : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <LayerShape layer={layer} />
      {/* 透明命中区：让整块文字/包围盒都可拖动 */}
      {layer.type === 'text' && textHit ? (
        <rect
          x={bounds.x}
          y={bounds.y}
          width={textHit.w + 8}
          height={textHit.h + layer.fontSize * 0.1 + 8}
          fill="transparent"
        />
      ) : layer.type === 'path' ? (
        <path d={layer.d} fill="transparent" stroke="none" />
      ) : null}
      {/* 有单独改动的图层：琥珀色角标 */}
      {hasOverride && (
        <g pointerEvents="none">
          <rect
            x={bounds.x + bounds.w - 6}
            y={bounds.y - 16}
            width={14}
            height={14}
            rx={3}
            fill="#F59E0B"
            stroke="#FFF7E6"
            strokeWidth={1.5}
          />
          <text
            x={bounds.x + bounds.w + 1}
            y={bounds.y - 5}
            textAnchor="middle"
            fontSize={11}
            fontWeight={700}
            fill="#1F2937"
          >
            改
          </text>
        </g>
      )}
      {/* 未选中但有覆盖时的淡琥珀框，提示该层与母版不同 */}
      {hasOverride && !isSelected && (
        <rect
          x={bounds.x - 3}
          y={bounds.y - 3}
          width={bounds.w + 6}
          height={bounds.h + 6}
          fill="none"
          stroke="#F59E0B"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          opacity={0.85}
          pointerEvents="none"
          className="override-frame"
        />
      )}
      {/* 防止未使用告警：master 用于未来按母版类型区分命中 */}
      <title>{master.name}</title>
    </g>
  );
}

function LayerShape({ layer }: { layer: MasterLayer }) {
  const paint = {
    fill: layer.fill === 'none' ? 'none' : layer.fill,
    stroke: layer.stroke === 'none' || layer.strokeWidth <= 0 ? 'none' : layer.stroke,
    strokeWidth: layer.strokeWidth,
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
  };
  switch (layer.type) {
    case 'text': {
      const lines = layer.text.split('\n');
      const anchor = layer.align === 'middle' ? 'middle' : layer.align === 'end' ? 'end' : 'start';
      const step = layer.fontSize * layer.lineHeight;
      return (
        <text
          x={0}
          y={0}
          fontFamily={layer.fontFamily}
          fontSize={layer.fontSize}
          fontWeight={layer.fontWeight}
          letterSpacing={layer.letterSpacing}
          textAnchor={anchor}
          fill={layer.fill}
        >
          {lines.map((line, i) => (
            <tspan key={i} x={0} dy={i === 0 ? 0 : step}>
              {line}
            </tspan>
          ))}
        </text>
      );
    }
    case 'rect':
      return <rect x={0} y={0} width={layer.width} height={layer.height} rx={layer.rx} ry={layer.rx} {...paint} />;
    case 'ellipse':
      return <ellipse cx={layer.width / 2} cy={layer.height / 2} rx={layer.width / 2} ry={layer.height / 2} {...paint} />;
    case 'path':
      return <path d={layer.d} {...paint} />;
  }
}
