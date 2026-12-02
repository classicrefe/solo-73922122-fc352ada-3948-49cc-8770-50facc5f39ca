// 楼层导览牌套版系统 —— 核心数据模型
//
// 设计要点：
// 1. 一份母版 DocState.master.layers，所有牌 Sign 共享；
// 2. 每块牌的改动是「按图层 id + 按属性键」的稀疏覆盖表：
//    overrides[layerId][propKey] = 自定义值。
//    某个属性没有覆盖键时，渲染/预览一律取母版当前值 —— 母版改动自动传播；
// 3. 逐项恢复 = 从覆盖表中删掉对应属性键（位置项同时删 x/y）；
// 4. 母版删层 = 删除母版图层层，并清除所有牌在该 layerId 下的全部覆盖；
//    重新加同名层会生成全新 layerId，旧覆盖不会复活，天然从母版值开始。

export const MAX_SIGNS = 500;
export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 1200;

export type LayerType = 'text' | 'rect' | 'ellipse' | 'path';
export type TextAlign = 'start' | 'middle' | 'end';

/** 一个图层的全部可排版属性（母版图层本身就是这份完整属性） */
export interface LayerProps {
  /** 图层名（仅用于界面与清单，不参与覆盖键） */
  name: string;
  type: LayerType;
  visible: boolean;
  /** 画布坐标：所有图层都在 translate(x,y) 的局部坐标系内绘制 */
  x: number;
  y: number;
  width: number;
  height: number;
  /** 矩形圆角半径（仅 rect 使用） */
  rx: number;
  rotation: number; // 角度
  opacity: number; // 0..1
  fill: string; // 填充色，'none' 表示无填充
  stroke: string; // 描边色，'none' 表示无描边
  strokeWidth: number;
  // —— 文字层 ——
  text: string;
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  align: TextAlign;
  lineHeight: number; // 行高倍数
  letterSpacing: number;
  // —— 路径层 ——
  d: string;
}

export interface MasterLayer extends LayerProps {
  id: string;
}

/**
 * 单牌对某图层的稀疏覆盖：只记录「被单独改过」的属性键。
 * 例如拖动图层后只含 { x, y }；改字号后只含 { fontSize }。
 */
export type LayerOverride = Partial<
  Pick<
    LayerProps,
    | 'x'
    | 'y'
    | 'width'
    | 'height'
    | 'rx'
    | 'rotation'
    | 'opacity'
    | 'fill'
    | 'stroke'
    | 'strokeWidth'
    | 'text'
    | 'fontSize'
    | 'fontFamily'
    | 'fontWeight'
    | 'align'
    | 'lineHeight'
    | 'letterSpacing'
    | 'd'
  >
>;

export interface Sign {
  id: string;
  name: string;
  /** key = 母版图层 id */
  overrides: Record<string, LayerOverride>;
}

export interface DocState {
  canvas: { width: number; height: number };
  layers: MasterLayer[];
  signs: Sign[];
}

/** 界面上「可逐项恢复」的属性项；一项可对应多个原始属性键（位置 = x+y） */
export type OverrideItemKey =
  | 'text'
  | 'position'
  | 'size'
  | 'rotation'
  | 'opacity'
  | 'fill'
  | 'stroke'
  | 'strokeWidth'
  | 'font'
  | 'align'
  | 'lineHeight'
  | 'letterSpacing'
  | 'path';

export const OVERRIDE_ITEM_KEYS: Record<OverrideItemKey, (keyof LayerProps)[]> = {
  text: ['text'],
  position: ['x', 'y'],
  size: ['width', 'height', 'rx'],
  rotation: ['rotation'],
  opacity: ['opacity'],
  fill: ['fill'],
  stroke: ['stroke'],
  strokeWidth: ['strokeWidth'],
  font: ['fontFamily', 'fontWeight', 'fontSize'],
  align: ['align'],
  lineHeight: ['lineHeight'],
  letterSpacing: ['letterSpacing'],
  path: ['d'],
};

export const OVERRIDE_ITEM_LABELS: Record<OverrideItemKey, string> = {
  text: '文字内容',
  position: '图层位置',
  size: '尺寸',
  rotation: '旋转角度',
  opacity: '不透明度',
  fill: '填充颜色',
  stroke: '描边颜色',
  strokeWidth: '描边粗细',
  font: '字体 / 字号 / 字重',
  align: '对齐方式',
  lineHeight: '行高',
  letterSpacing: '字距',
  path: '路径形状',
};

/** 不同图层类型在单牌编辑器里暴露的属性项顺序 */
export function itemsForLayerType(type: LayerType): OverrideItemKey[] {
  switch (type) {
    case 'text':
      return [
        'text',
        'font',
        'align',
        'lineHeight',
        'letterSpacing',
        'position',
        'rotation',
        'opacity',
        'fill',
      ];
    case 'rect':
      return ['position', 'size', 'rotation', 'opacity', 'fill', 'stroke', 'strokeWidth'];
    case 'ellipse':
      return ['position', 'size', 'rotation', 'opacity', 'fill', 'stroke', 'strokeWidth'];
    case 'path':
      return ['path', 'position', 'size', 'rotation', 'opacity', 'fill', 'stroke', 'strokeWidth'];
  }
}

let uidCounter = 0;
export function uid(prefix: string): string {
  uidCounter += 1;
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${uidCounter.toString(36)}${rand}`;
}

/** 把母版图层与某牌的覆盖合并成「生效图层」（纯函数） */
export function resolveLayer(master: MasterLayer, override?: LayerOverride): MasterLayer {
  return override ? { ...master, ...override } : { ...master };
}

/** 找出某覆盖桶里当前被改动的属性项（按 itemsForLayerType 的顺序） */
export function overriddenItems(
  layer: MasterLayer,
  override: LayerOverride | undefined,
): OverrideItemKey[] {
  if (!override) return [];
  return itemsForLayerType(layer.type).filter((item) =>
    OVERRIDE_ITEM_KEYS[item].some((k) => k in override),
  );
}

export function countOverriddenItems(sign: Sign, layers: MasterLayer[]): number {
  let n = 0;
  for (const layer of layers) {
    n += overriddenItems(layer, sign.overrides[layer.id]).length;
  }
  return n;
}

// ---------------------------------------------------------------------------
// 初始母版：一套完整的楼层导览牌版式（800 × 1200 竖版）
// ---------------------------------------------------------------------------

const FONT_SANS = `'Noto Sans SC','Source Han Sans SC','Microsoft YaHei','PingFang SC',sans-serif`;

function baseLayer(id: string, name: string, type: LayerType, patch: Partial<LayerProps>): MasterLayer {
  return {
    id,
    name,
    type,
    visible: true,
    x: 0,
    y: 0,
    width: 200,
    height: 120,
    rx: 0,
    rotation: 0,
    opacity: 1,
    fill: '#2C5380',
    stroke: 'none',
    strokeWidth: 0,
    text: '',
    fontSize: 28,
    fontFamily: FONT_SANS,
    fontWeight: 400,
    align: 'start',
    lineHeight: 1.5,
    letterSpacing: 0,
    d: '',
    ...patch,
  };
}

/** 箭头路径预设：局部坐标约 200 × 120，指向右方 */
export const ARROW_PATH_D = 'M0,44 H122 V16 L200,60 L122,104 V76 H0 Z';

export function createMasterLayers(): MasterLayer[] {
  return [
    baseLayer('layer-bg', '深蓝底色', 'rect', {
      x: 0, y: 0, width: CANVAS_WIDTH, height: CANVAS_HEIGHT,
      fill: '#0E2A47',
    }),
    baseLayer('layer-header-band', '顶部色带', 'rect', {
      x: 0, y: 0, width: CANVAS_WIDTH, height: 190,
      fill: '#143D6B',
    }),
    baseLayer('layer-title', '主标题', 'text', {
      x: 64, y: 122,
      text: '楼层导览',
      fontSize: 72, fontWeight: 700, fill: '#FFFFFF', lineHeight: 1.1,
      letterSpacing: 4,
    }),
    baseLayer('layer-subtitle', '英文副题', 'text', {
      x: 66, y: 172,
      text: 'FLOOR DIRECTORY',
      fontSize: 24, fontWeight: 500, fill: '#8FB4E0', letterSpacing: 6,
    }),
    baseLayer('layer-gold-bar', '金色装饰条', 'rect', {
      x: 64, y: 214, width: 132, height: 10,
      fill: '#E3B341',
    }),
    baseLayer('layer-divider', '分隔线', 'rect', {
      x: 64, y: 258, width: 672, height: 2,
      fill: '#274B73',
    }),
    baseLayer('layer-directory', '楼层名录', 'text', {
      x: 64, y: 360,
      text: '1F  大厅 · 服务台 · 便利店\n2F  办公区 · 会议室\n3F  餐饮 · 咖啡 · 休憩区\n4F  展厅 · 多功能厅',
      fontSize: 34, fill: '#DCE7F5', lineHeight: 1.95,
    }),
    baseLayer('layer-map-card', '平面图卡片', 'rect', {
      x: 64, y: 660, width: 672, height: 196, rx: 16,
      fill: '#123155', stroke: '#2C5380', strokeWidth: 2,
    }),
    baseLayer('layer-map-label', '平面图标注', 'text', {
      x: 92, y: 704,
      text: '本层平面示意',
      fontSize: 22, fontWeight: 500, fill: '#8FB4E0', letterSpacing: 2,
    }),
    baseLayer('layer-map-plan', '平面墙体线', 'path', {
      x: 92, y: 728,
      d: 'M0,44 H120 V0 H300 V120 H0 Z M120,44 V120 M212,0 V120 M0,82 H300 M212,82 H300',
      fill: 'none', stroke: '#7FA8D6', strokeWidth: 3,
    }),
    baseLayer('layer-marker', '当前位置红点', 'ellipse', {
      x: 360, y: 782, width: 22, height: 22,
      fill: '#E85D5D', stroke: '#FFFFFF', strokeWidth: 3,
    }),
    baseLayer('layer-info-box', '底部信息框', 'rect', {
      x: 64, y: 892, width: 672, height: 168, rx: 16,
      fill: '#163A63', stroke: '#3E6DA3', strokeWidth: 2,
    }),
    baseLayer('layer-info-text', '服务信息', 'text', {
      x: 96, y: 962,
      text: '开放时间  09:00–21:00\n服务热线  400-000-0000',
      fontSize: 26, fill: '#BFD4EE', lineHeight: 1.9,
    }),
    baseLayer('layer-arrow', '方向箭头', 'path', {
      x: 556, y: 1082,
      d: ARROW_PATH_D,
      fill: '#E3B341',
    }),
  ];
}

const SEED_SIGN_COUNT = 12;

export function createInitialDoc(): DocState {
  const layers = createMasterLayers();
  const signs: Sign[] = [];
  const seedNames = [
    '001 · 一层大厅',
    '002 · 二层办公',
    '003 · 三层餐饮',
    '004 · 四层展厅',
    '005 · B1 停车',
    '006 · 东门入口',
    '007 · 西门入口',
    '008 · 中庭导览',
    '009 · 会议中心',
    '010 · 贵宾接待',
    '011 · 儿童区',
    '012 · 屋顶花园',
  ];
  for (let i = 0; i < SEED_SIGN_COUNT; i += 1) {
    signs.push({
      id: `sign-${String(i + 1).padStart(3, '0')}`,
      name: seedNames[i] ?? `牌 ${i + 1}`,
      overrides: {},
    });
  }
  // 预置两块有单独改动的牌，便于直接看到继承/覆盖效果
  signs[0].overrides['layer-title'] = { text: '1F · 大厅导览' };
  signs[1].overrides['layer-arrow'] = { x: 470, y: 1088 };
  signs[2].overrides['layer-title'] = { text: '3F · 餐饮导览', fill: '#FFD98A' };
  return {
    canvas: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT },
    layers,
    signs,
  };
}

/** 同步深拷贝快照：点击导出瞬间调用，之后的编辑不影响本次出图 */
export function captureSnapshot(doc: DocState): DocState {
  return structuredClone(doc);
}

// ---------------------------------------------------------------------------
// 状态变更（全部返回新 DocState，保留未改动对象引用以便 React.memo）
// ---------------------------------------------------------------------------

function mapSigns(doc: DocState, fn: (s: Sign) => Sign): Sign[] {
  return doc.signs.map(fn);
}

export function setSignCount(doc: DocState, rawCount: number): DocState {
  const count = Math.max(0, Math.min(MAX_SIGNS, Math.floor(rawCount || 0)));
  if (count === doc.signs.length) return doc;
  if (count < doc.signs.length) {
    return { ...doc, signs: doc.signs.slice(0, count) };
  }
  const added: Sign[] = [];
  for (let i = doc.signs.length; i < count; i += 1) {
    added.push({
      id: uid('sign'),
      name: `${String(i + 1).padStart(3, '0')} · 导览牌`,
      overrides: {},
    });
  }
  return { ...doc, signs: [...doc.signs, ...added] };
}

export function addSign(doc: DocState): DocState {
  if (doc.signs.length >= MAX_SIGNS) return doc;
  return setSignCount(doc, doc.signs.length + 1);
}

export function renameSign(doc: DocState, signId: string, name: string): DocState {
  return {
    ...doc,
    signs: mapSigns(doc, (s) => (s.id === signId ? { ...s, name } : s)),
  };
}

export function updateMasterLayer(
  doc: DocState,
  layerId: string,
  patch: Partial<LayerProps>,
): DocState {
  return {
    ...doc,
    layers: doc.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
  };
}

export function addMasterLayer(doc: DocState, layer: MasterLayer): DocState {
  return { ...doc, layers: [...doc.layers, layer] };
}

const NEW_LAYER_DEFAULTS: Record<LayerType, Partial<LayerProps>> = {
  text: {
    text: '新文字层', x: 80, y: 636, fontSize: 40, fontWeight: 700,
    fill: '#FFFFFF', align: 'start', lineHeight: 1.4, letterSpacing: 0,
    width: 400, height: 60,
  },
  rect: {
    x: 80, y: 1086, width: 260, height: 96, rx: 12,
    fill: '#2C5380', stroke: 'none', strokeWidth: 0, opacity: 1, rotation: 0,
  },
  ellipse: {
    x: 150, y: 1080, width: 120, height: 120, rx: 0,
    fill: '#E3B341', stroke: 'none', strokeWidth: 0, opacity: 1, rotation: 0,
  },
  path: {
    x: 84, y: 1080, d: ARROW_PATH_D,
    fill: '#E3B341', stroke: 'none', strokeWidth: 0, opacity: 1, rotation: 0,
    width: 200, height: 120, rx: 0,
  },
};

export function createLayer(type: LayerType, existingNames: string[]): MasterLayer {
  const baseName =
    type === 'text' ? '文字层' : type === 'rect' ? '矩形层' : type === 'ellipse' ? '椭圆层' : '路径层';
  let name = baseName;
  let n = 1;
  while (existingNames.includes(name)) {
    n += 1;
    name = `${baseName} ${n}`;
  }
  return baseLayer(uid('layer'), name, type, NEW_LAYER_DEFAULTS[type]);
}

/**
 * 删除母版图层，并【一并清除所有牌在该层上的改动】。
 * 覆盖表按 layerId 键控，删除后该 id 永不再用；
 * 即便以后重新添加同名层，也是新 id，不会找回旧覆盖。
 */
export function deleteMasterLayer(doc: DocState, layerId: string): DocState {
  return {
    ...doc,
    layers: doc.layers.filter((l) => l.id !== layerId),
    signs: mapSigns(doc, (s) => {
      if (!(layerId in s.overrides)) return s;
      const overrides = { ...s.overrides };
      delete overrides[layerId];
      return { ...s, overrides };
    }),
  };
}

export function reorderMasterLayer(doc: DocState, layerId: string, dir: -1 | 1): DocState {
  const idx = doc.layers.findIndex((l) => l.id === layerId);
  const target = idx + dir;
  if (idx < 0 || target < 0 || target >= doc.layers.length) return doc;
  const layers = [...doc.layers];
  [layers[idx], layers[target]] = [layers[target], layers[idx]];
  return { ...doc, layers };
}

/** 合并某牌对某图层的覆盖补丁（稀疏键合并） */
export function setSignOverride(
  doc: DocState,
  signId: string,
  layerId: string,
  patch: LayerOverride,
): DocState {
  return {
    ...doc,
    signs: mapSigns(doc, (s) => {
      if (s.id !== signId) return s;
      const bucket = { ...(s.overrides[layerId] ?? {}) };
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) delete bucket[k as keyof LayerOverride];
        else (bucket as Record<string, unknown>)[k] = v;
      }
      const overrides = { ...s.overrides, [layerId]: bucket };
      return { ...s, overrides };
    }),
  };
}

/** 恢复某牌某图层上的一个属性项到母版当前值（删掉对应覆盖键） */
export function restoreOverrideItem(
  doc: DocState,
  signId: string,
  layerId: string,
  item: OverrideItemKey,
): DocState {
  const keys = OVERRIDE_ITEM_KEYS[item];
  return {
    ...doc,
    signs: mapSigns(doc, (s) => {
      if (s.id !== signId || !s.overrides[layerId]) return s;
      const bucket = { ...s.overrides[layerId] };
      for (const k of keys) delete bucket[k as keyof LayerOverride];
      const overrides = { ...s.overrides };
      if (Object.keys(bucket).length === 0) delete overrides[layerId];
      else overrides[layerId] = bucket;
      return { ...s, overrides };
    }),
  };
}

/** 恢复某牌某图层的全部改动 */
export function restoreLayerOverrides(doc: DocState, signId: string, layerId: string): DocState {
  return {
    ...doc,
    signs: mapSigns(doc, (s) => {
      if (s.id !== signId || !(layerId in s.overrides)) return s;
      const overrides = { ...s.overrides };
      delete overrides[layerId];
      return { ...s, overrides };
    }),
  };
}

/** 把某牌的所有改动全部恢复到母版当前值 */
export function restoreAllSignOverrides(doc: DocState, signId: string): DocState {
  return {
    ...doc,
    signs: mapSigns(doc, (s) => (s.id === signId ? { ...s, overrides: {} } : s)),
  };
}

/** 生成导出文件名（去掉文件系统非法字符，中文保留） */
export function svgFileName(index: number, sign: Sign): string {
  const safe = sign.name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'sign';
  return `sign-${String(index + 1).padStart(3, '0')}-${safe}.svg`;
}
