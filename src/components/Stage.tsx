import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { DragController, type DragSession } from '../core/dragController';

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

export function Stage(props: StageProps) {
  const { doc, mode, sign, selectedLayerId, onSelectLayer, onPatchMaster, onPatchSign, onSwitchMode } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  // 拖动状态机：保证只有起拖的指针能移动/结束，且编辑目标在起拖时固化
  const dragRef = useRef<DragController | null>(null);
  if (!dragRef.current) dragRef.current = new DragController();
  const drag = dragRef.current;
  const captureElRef = useRef<SVGGElement | null>(null);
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

  /** 释放指针捕获并收尾一次拖动（已提交的位置补丁保留，不回滚） */
  const finishDrag = useCallback((session: DragSession | null) => {
    const el = captureElRef.current;
    if (el && session) {
      try {
        if (el.hasPointerCapture(session.pointerId)) el.releasePointerCapture(session.pointerId);
      } catch {
        /* 元素已卸载或捕获本就不存在：忽略 */
      }
    }
    captureElRef.current = null;
    setDraggingId(null);
  }, []);

  const beginDrag = (e: React.PointerEvent<SVGGElement>, layer: MasterLayer, effective: MasterLayer) => {
    // 只接受主键（鼠标左键；触摸/笔接触时 button 本就为 0）
    if (e.button !== 0) return;
    // 已有拖动在进行：第二触点 / 另一次按下不能抢走当前拖动
    if (drag.active) return;
    e.stopPropagation();
    onSelectLayer(layer.id);
    const pt = toCanvas(e.clientX, e.clientY);
    const started = drag.begin({
      layerId: layer.id,
      pointerId: e.pointerId,
      // 起拖瞬间固化编辑目标：之后切牌/切母版都不改变本次落点
      mode,
      signId: mode === 'sign' && sign ? sign.id : null,
      startCanvasX: pt.x,
      startCanvasY: pt.y,
      originX: effective.x,
      originY: effective.y,
    });
    if (!started) return;
    captureElRef.current = e.currentTarget;
    setDraggingId(layer.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 某些环境下 capture 可能失败；window 兜底监听仍保证可收尾 */
    }
  };

  const moveDrag = (e: React.PointerEvent<SVGGElement>) => {
    const pt = toCanvas(e.clientX, e.clientY);
    // 非起拖指针（第二根手指等）返回 null：直接忽略，不写任何补丁
    const next = drag.move(e.pointerId, pt.x, pt.y);
    if (!next) return;
    // 目标已在起拖时固化：即使中途切了牌，这里也只改原来的牌/母版
    if (next.mode === 'master') {
      onPatchMaster(next.layerId, { x: next.x, y: next.y });
    } else if (next.signId) {
      onPatchSign(next.signId, next.layerId, { x: next.x, y: next.y });
    }
  };

  const endDrag = (e: React.PointerEvent<SVGGElement>) => {
    // 只有起拖指针松手才结束；其他指针抬起不影响进行中的拖动
    const session = drag.end(e.pointerId);
    if (!session) return;
    finishDrag(session);
  };

  /** 系统取消手势 / 丢失指针捕获：无条件结束，保留已显示位置 */
  const cancelDrag = useCallback(() => {
    const session = drag.abort();
    if (session) finishDrag(session);
  }, [finishDrag]);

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

  // 切牌 / 切换母版 / 正在拖的图层被删除：立即结束拖动。
  // 已提交的位置补丁保留（画布停在中断前显示的位置），结束后不再写任何改动；
  // 图层被删时其覆盖也已由模型层清掉，不会再冒出该牌的单牌改动。
  const dragMode = mode;
  const dragSignId = sign?.id ?? null;
  useLayoutEffect(() => {
    const session = drag.current();
    if (!session) return;
    const layerStillExists = doc.layers.some((l) => l.id === session.layerId);
    const targetChanged =
      session.mode !== dragMode ||
      (session.mode === 'sign' && session.signId !== dragSignId);
    if (!layerStillExists || targetChanged) {
      cancelDrag();
    }
  }, [doc.layers, dragMode, dragSignId, cancelDrag]);

  // window 兜底：指针捕获失败或元素被卸载时，系统级取消/抬起仍能收尾，
  // 防止拖动状态卡死。只处理起拖指针，其余指针事件忽略。
  useEffect(() => {
    const onWinPointerUp = (e: PointerEvent) => {
      const session = drag.end(e.pointerId);
      if (session) finishDrag(session);
    };
    const onWinPointerCancel = (e: PointerEvent) => {
      if (drag.current()?.pointerId === e.pointerId) cancelDrag();
    };
    window.addEventListener('pointerup', onWinPointerUp);
    window.addEventListener('pointercancel', onWinPointerCancel);
    return () => {
      window.removeEventListener('pointerup', onWinPointerUp);
      window.removeEventListener('pointercancel', onWinPointerCancel);
    };
  }, [finishDrag, cancelDrag]);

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
                  onPointerCancel={cancelDrag}
                  onLostPointerCapture={cancelDrag}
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
  onPointerCancel: (e: React.PointerEvent<SVGGElement>) => void;
  onLostPointerCapture: (e: React.PointerEvent<SVGGElement>) => void;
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
  onPointerCancel,
  onLostPointerCapture,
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
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onLostPointerCapture}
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
