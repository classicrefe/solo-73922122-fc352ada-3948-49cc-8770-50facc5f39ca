import {
  type LayerProps,
  type MasterLayer,
  type OverrideItemKey,
  itemsForLayerType,
} from '../core/model';
import {
  ColorInput,
  FieldRow,
  NumberInput,
  RangeNumber,
  Segmented,
  SelectInput,
  TextAreaInput,
  TextInput,
} from './controls';

const FONT_OPTIONS = [
  { value: `'Noto Sans SC','Source Han Sans SC','Microsoft YaHei','PingFang SC',sans-serif`, label: '黑体 / 思源黑体' },
  { value: `'Noto Serif SC','Source Han Serif SC','SimSun','Songti SC',serif`, label: '宋体 / 思源宋体' },
  { value: `'KaiTi','STKaiti','Kaiti SC',serif`, label: '楷体' },
  { value: `Arial, 'Helvetica Neue', sans-serif`, label: 'Arial / 无衬线' },
  { value: `Georgia, 'Times New Roman', serif`, label: 'Georgia / 衬线' },
];

const WEIGHT_OPTIONS = [
  { value: 400, label: '常规 400' },
  { value: 500, label: '中等 500' },
  { value: 700, label: '粗体 700' },
  { value: 800, label: '特粗 800' },
];

export interface LayerFormProps {
  /** 母版图层（提供类型与 id） */
  layer: MasterLayer;
  /** 当前要显示/编辑的生效属性（母版上下文=母版本身；单牌上下文=合并后的值） */
  values: LayerProps;
  context: 'master' | 'sign';
  /** 单牌上下文：当前被单独改过的属性项集合 */
  overridden: ReadonlySet<OverrideItemKey>;
  onPatch: (patch: Partial<LayerProps>) => void;
  onRestoreItem?: (item: OverrideItemKey) => void;
}

export function LayerForm({
  layer,
  values,
  context,
  overridden,
  onPatch,
  onRestoreItem,
}: LayerFormProps) {
  const signCtx = context === 'sign';
  const restore = (item: OverrideItemKey) => (signCtx && overridden.has(item) ? () => onRestoreItem?.(item) : undefined);
  const isOver = (item: OverrideItemKey) => signCtx && overridden.has(item);

  return (
    <div className="layer-form">
      <FieldRow label="图层名称">
        <TextInput value={values.name} onChange={(v) => onPatch({ name: v })} ariaLabel="图层名称" />
      </FieldRow>

      {itemsForLayerType(layer.type).map((item) => {
        switch (item) {
          case 'text':
            return (
              <FieldRow
                key={item}
                label="文字内容"
                className="field-row-block"
                restore={isOver(item)}
                onRestore={restore(item)}
              >
                <TextAreaInput
                  value={values.text}
                  rows={3}
                  ariaLabel="文字内容（支持换行）"
                  onChange={(v) => onPatch({ text: v })}
                />
                <span className="field-hint">回车可换行，导出为多行文本</span>
              </FieldRow>
            );
          case 'position':
            return (
              <FieldRow key={item} label="位置 X / Y" restore={isOver(item)} onRestore={restore(item)}>
                <span className="dual-input">
                  <NumberInput value={values.x} step={1} onChange={(v) => onPatch({ x: v })} ariaLabel="X 坐标" />
                  <NumberInput value={values.y} step={1} onChange={(v) => onPatch({ y: v })} ariaLabel="Y 坐标" />
                </span>
              </FieldRow>
            );
          case 'size':
            return (
              <FieldRow key={item} label={layer.type === 'rect' ? '宽 / 高 / 圆角' : '宽 / 高'} restore={isOver(item)} onRestore={restore(item)}>
                <span className="dual-input">
                  <NumberInput value={values.width} min={0} onChange={(v) => onPatch({ width: v })} ariaLabel="宽度" />
                  <NumberInput value={values.height} min={0} onChange={(v) => onPatch({ height: v })} ariaLabel="高度" />
                  {layer.type === 'rect' && (
                    <NumberInput value={values.rx} min={0} onChange={(v) => onPatch({ rx: v })} ariaLabel="圆角半径" />
                  )}
                </span>
              </FieldRow>
            );
          case 'rotation':
            return (
              <FieldRow key={item} label="旋转 °" restore={isOver(item)} onRestore={restore(item)}>
                <RangeNumber value={values.rotation} min={-180} max={180} step={1} onChange={(v) => onPatch({ rotation: v })} />
              </FieldRow>
            );
          case 'opacity':
            return (
              <FieldRow key={item} label="不透明度" restore={isOver(item)} onRestore={restore(item)}>
                <RangeNumber value={values.opacity} min={0} max={1} step={0.01} onChange={(v) => onPatch({ opacity: v })} />
              </FieldRow>
            );
          case 'fill':
            return (
              <FieldRow
                key={item}
                label={layer.type === 'text' ? '文字颜色' : '填充颜色'}
                restore={isOver(item)}
                onRestore={restore(item)}
              >
                <ColorInput
                  value={values.fill}
                  allowNone
                  ariaLabel={layer.type === 'text' ? '文字颜色' : '填充颜色'}
                  onChange={(v) => onPatch({ fill: v })}
                />
              </FieldRow>
            );
          case 'stroke':
            return (
              <FieldRow key={item} label="描边颜色" restore={isOver(item)} onRestore={restore(item)}>
                <ColorInput value={values.stroke} allowNone ariaLabel="描边颜色" onChange={(v) => onPatch({ stroke: v })} />
              </FieldRow>
            );
          case 'strokeWidth':
            return (
              <FieldRow key={item} label="描边粗细" restore={isOver(item)} onRestore={restore(item)}>
                <RangeNumber value={values.strokeWidth} min={0} max={24} step={0.5} onChange={(v) => onPatch({ strokeWidth: v })} />
              </FieldRow>
            );
          case 'font':
            return (
              <div key={item} className="form-item-stack">
                <FieldRow label="字体" restore={isOver(item)} onRestore={restore(item)}>
                  <SelectInput
                    value={values.fontFamily}
                    options={FONT_OPTIONS}
                    ariaLabel="字体"
                    onChange={(v) => onPatch({ fontFamily: v })}
                  />
                </FieldRow>
                <FieldRow label="字号 / 字重">
                  <span className="dual-input">
                    <NumberInput value={values.fontSize} min={6} max={400} onChange={(v) => onPatch({ fontSize: v })} ariaLabel="字号" />
                    <SelectInput
                      value={values.fontWeight}
                      options={WEIGHT_OPTIONS}
                      ariaLabel="字重"
                      onChange={(v) => onPatch({ fontWeight: v })}
                    />
                  </span>
                </FieldRow>
              </div>
            );
          case 'align':
            return (
              <FieldRow key={item} label="对齐方式" restore={isOver(item)} onRestore={restore(item)}>
                <Segmented
                  value={values.align}
                  ariaLabel="文字对齐"
                  options={[
                    { value: 'start', label: '左', title: '左对齐' },
                    { value: 'middle', label: '中', title: '居中' },
                    { value: 'end', label: '右', title: '右对齐' },
                  ]}
                  onChange={(v) => onPatch({ align: v })}
                />
              </FieldRow>
            );
          case 'lineHeight':
            return (
              <FieldRow key={item} label="行高倍数" restore={isOver(item)} onRestore={restore(item)}>
                <NumberInput value={values.lineHeight} min={0.8} max={4} step={0.05} onChange={(v) => onPatch({ lineHeight: v })} ariaLabel="行高" />
              </FieldRow>
            );
          case 'letterSpacing':
            return (
              <FieldRow key={item} label="字距" restore={isOver(item)} onRestore={restore(item)}>
                <NumberInput value={values.letterSpacing} min={-10} max={60} step={1} onChange={(v) => onPatch({ letterSpacing: v })} ariaLabel="字距" />
              </FieldRow>
            );
          case 'path':
            return (
              <FieldRow key={item} label="路径 d" className="field-row-block" restore={isOver(item)} onRestore={restore(item)}>
                <TextAreaInput value={values.d} rows={4} monospace ariaLabel="SVG 路径数据" onChange={(v) => onPatch({ d: v })} />
                <span className="field-hint">SVG path 的 d 属性，可替换图形形状</span>
              </FieldRow>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
