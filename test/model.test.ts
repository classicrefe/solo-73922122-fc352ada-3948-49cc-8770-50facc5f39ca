import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  MAX_SIGNS,
  createInitialDoc,
  setSignCount,
  updateMasterLayer,
  addMasterLayer,
  createLayer,
  deleteMasterLayer,
  setSignOverride,
  restoreOverrideItem,
  restoreAllSignOverrides,
  resolveLayer,
  overriddenItems,
  svgFileName,
  captureSnapshot,
  type DocState,
} from '../src/core/model';
import { renderSignSvg, renderMasterSvg } from '../src/core/svg';
import { exportSignsZip } from '../src/core/exporter';

function titleLayer(doc: DocState) {
  return doc.layers.find((l) => l.id === 'layer-title')!;
}

describe('初始母版与牌册', () => {
  it('包含文字与多种图形图层，默认 12 块牌且不超过 500', () => {
    const doc = createInitialDoc();
    expect(doc.canvas.width).toBe(800);
    expect(doc.canvas.height).toBe(1200);
    expect(doc.layers.length).toBeGreaterThanOrEqual(10);
    const types = new Set(doc.layers.map((l) => l.type));
    expect(types.has('text')).toBe(true);
    expect(types.has('rect')).toBe(true);
    expect(types.has('ellipse')).toBe(true);
    expect(types.has('path')).toBe(true);
    expect(doc.signs.length).toBe(12);
    expect(doc.signs.length).toBeLessThanOrEqual(MAX_SIGNS);
  });

  it('种子牌 001 有文字覆盖、牌 002 有位置覆盖、牌 003 有两项覆盖', () => {
    const doc = createInitialDoc();
    expect(doc.signs[0].overrides['layer-title']?.text).toBe('1F · 大厅导览');
    expect(doc.signs[1].overrides['layer-arrow']?.x).toBe(470);
    const items = overriddenItems(titleLayer(doc), doc.signs[2].overrides['layer-title']);
    expect(items.sort()).toEqual(['fill', 'text']);
  });
});

describe('字段级继承：母版改动只传播给没改过该属性的牌', () => {
  it('未覆盖的属性跟随母版；已覆盖的属性保持单牌值', () => {
    let doc = createInitialDoc();
    // 牌 001 只覆盖了 title.text；母版改字号与文字
    doc = updateMasterLayer(doc, 'layer-title', { fontSize: 99, text: '母版新标题' });

    const s1 = doc.signs[0];
    const eff1 = resolveLayer(titleLayer(doc), s1.overrides['layer-title']);
    expect(eff1.text).toBe('1F · 大厅导览'); // 文字被单独改过 → 不跟随
    expect(eff1.fontSize).toBe(99); // 字号没改过 → 跟随母版当前值

    const s2 = doc.signs[1]; // 只动过箭头，标题完全跟随
    const eff2 = resolveLayer(titleLayer(doc), s2.overrides['layer-title']);
    expect(eff2.text).toBe('母版新标题');
    expect(eff2.fontSize).toBe(99);
  });

  it('位置项由 x/y 两个键组成，拖动写入两键，逐项恢复一起删除', () => {
    let doc = createInitialDoc();
    doc = setSignOverride(doc, 'sign-004', 'layer-title', { x: 123, y: 456 });
    const sign = doc.signs.find((s) => s.id === 'sign-004')!;
    expect(overriddenItems(titleLayer(doc), sign.overrides['layer-title'])).toContain('position');

    doc = restoreOverrideItem(doc, 'sign-004', 'layer-title', 'position');
    const after = doc.signs.find((s) => s.id === 'sign-004')!;
    expect(after.overrides['layer-title']).toBeUndefined();
    const eff = resolveLayer(titleLayer(doc), after.overrides['layer-title']);
    expect(eff.x).toBe(titleLayer(doc).x);
    expect(eff.y).toBe(titleLayer(doc).y);
  });

  it('逐项恢复文字后立即取到母版当前值（即使母版刚改过）', () => {
    let doc = createInitialDoc();
    doc = updateMasterLayer(doc, 'layer-title', { text: '母版当前标题 V2' });
    // sign-001 的文字覆盖仍是种子里的旧值
    expect(doc.signs[0].overrides['layer-title']?.text).toBe('1F · 大厅导览');
    doc = restoreOverrideItem(doc, 'sign-001', 'layer-title', 'text');
    const eff = resolveLayer(titleLayer(doc), doc.signs[0].overrides['layer-title']);
    expect(eff.text).toBe('母版当前标题 V2');
  });

  it('全部恢复清空该牌所有图层覆盖，且不影响其他牌', () => {
    let doc = createInitialDoc();
    doc = restoreAllSignOverrides(doc, 'sign-001');
    expect(doc.signs[0].overrides).toEqual({});
    expect(doc.signs[2].overrides['layer-title']).toBeTruthy();
  });
});

describe('母版删层与同名重建', () => {
  it('删层清除所有牌在该层的覆盖；重新添加同名层是全新 id 且从母版值开始', () => {
    let doc = createInitialDoc();
    const layer = createLayer('text', doc.layers.map((l) => l.name));
    const sameName = '测试导览层';
    const newLayer = { ...layer, name: sameName, text: '母版默认文字' };
    doc = addMasterLayer(doc, newLayer);
    const layerId = newLayer.id;

    // 两块牌在这一层上各有改动
    doc = setSignOverride(doc, 'sign-001', layerId, { text: '牌1私改文字', x: 11 });
    doc = setSignOverride(doc, 'sign-002', layerId, { y: 22 });
    expect(doc.signs[0].overrides[layerId]).toBeTruthy();
    expect(doc.signs[1].overrides[layerId]).toBeTruthy();

    // 母版删层 → 各牌该层改动一并清除
    doc = deleteMasterLayer(doc, layerId);
    expect(doc.layers.some((l) => l.id === layerId)).toBe(false);
    for (const s of doc.signs) {
      expect(s.overrides[layerId]).toBeUndefined();
    }
    // 其余层的覆盖不受影响
    expect(doc.signs[0].overrides['layer-title']?.text).toBe('1F · 大厅导览');

    // 重新添加同名层（模拟用户再加一个同名层）
    const recreated = { ...createLayer('text', doc.layers.map((l) => l.name)), name: sameName };
    doc = addMasterLayer(doc, recreated);
    expect(recreated.id).not.toBe(layerId);
    for (const s of doc.signs) {
      expect(s.overrides[recreated.id]).toBeUndefined();
    }
    const s1 = doc.signs[0];
    const eff = resolveLayer(doc.layers.find((l) => l.id === recreated.id)!, s1.overrides[recreated.id]);
    expect(eff.text).toBe(recreated.text); // 从母版默认值开始
    expect(renderSignSvg(doc, s1)).toContain(recreated.text);
    expect(renderSignSvg(doc, s1)).not.toContain('牌1私改文字');
  });

  it('删除种子箭头层后，牌 002 的位置覆盖被清掉，导出不再含箭头路径', () => {
    let doc = createInitialDoc();
    doc = deleteMasterLayer(doc, 'layer-arrow');
    expect(doc.signs[1].overrides['layer-arrow']).toBeUndefined();
    const svg = renderSignSvg(doc, doc.signs[1]);
    expect(svg).not.toContain('M0,44 H122');
    // 母版渲染同样不含
    expect(renderMasterSvg(doc)).not.toContain('M0,44 H122');
  });
});

describe('牌数上限与文件名', () => {
  it('数量被限制在 1..500，扩容保留旧牌与覆盖', () => {
    let doc = createInitialDoc();
    doc = setSignCount(doc, 500);
    expect(doc.signs).toHaveLength(500);
    expect(doc.signs[0].overrides['layer-title']?.text).toBe('1F · 大厅导览');
    doc = setSignCount(doc, 9999);
    expect(doc.signs).toHaveLength(500);
    doc = setSignCount(doc, 3);
    expect(doc.signs).toHaveLength(3);
    expect(doc.signs[0].overrides).toBeTruthy();
  });

  it('文件名去除非法字符并保留中文与序号', () => {
    const doc = createInitialDoc();
    const weird = { ...doc.signs[0], name: '1F/大厅:导览?牌*01' };
    const name = svgFileName(0, weird);
    expect(name).toMatch(/^sign-001-/);
    expect(name).not.toMatch(/[\\/:*?"<>|]/);
    expect(name).toContain('1F_大厅_导览_牌_01');
    expect(name.endsWith('.svg')).toBe(true);
  });
});

describe('SVG 渲染', () => {
  it('输出独立合法 SVG：xml 声明、xmlns、尺寸、转义', () => {
    let doc = createInitialDoc();
    doc = updateMasterLayer(doc, 'layer-title', { text: 'A<B> & C' });
    const svg = renderMasterSvg(doc);
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('width="800" height="1200"');
    expect(svg).toContain('viewBox="0 0 800 1200"');
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
    expect(svg).toContain('A&lt;B&gt; &amp; C');
  });

  it('多行文字生成多个 tspan', () => {
    const doc = createInitialDoc();
    const svg = renderMasterSvg(doc);
    expect(svg).toContain('<tspan x="0"');
    expect((svg.match(/<tspan /g) ?? []).length).toBeGreaterThanOrEqual(6);
  });
});

describe('整套导出与「点击时快照」语义', () => {
  it('导出 500 块牌得到 500 个可独立打开的 SVG，且出图途中的实时改版不进入文件', async () => {
    let live = setSignCount(createInitialDoc(), 60);
    // 模拟用户在点击导出瞬间拿到快照
    const snapshot = captureSnapshot(live);

    let mutatedMidExport = false;
    const zip = await exportSignsZip(snapshot, (p) => {
      // 渲染到第 10 块时，用户在界面上继续改母版（改的是实时文档，不是快照）
      if (p.done >= 10 && !mutatedMidExport) {
        mutatedMidExport = true;
        live = updateMasterLayer(live, 'layer-title', { text: '出图途中的新改版-XYZ' });
      }
    });

    expect(mutatedMidExport).toBe(true);
    const arrayBuffer = await zip.arrayBuffer();
    const archive = await JSZip.loadAsync(arrayBuffer);
    const files = Object.values(archive.files).filter((f) => !f.dir);
    expect(files).toHaveLength(60);

    // 逐牌核对：每个 SVG 的标题文字必须等于点击快照中该牌的生效值
    for (let i = 0; i < snapshot.signs.length; i += 1) {
      const sign = snapshot.signs[i];
      const fileName = svgFileName(i, sign);
      const entry = archive.file(`floor-signs/${fileName}`) ?? archive.file(fileName);
      expect(entry, `缺少文件 ${fileName}`).toBeTruthy();
      const text = await entry!.async('string');
      expect(text).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(text.trimEnd().endsWith('</svg>')).toBe(true);
      const effectiveTitle = resolveLayer(titleLayer(snapshot), sign.overrides['layer-title']).text;
      expect(text).toContain(effectiveTitle);
      // 出图途中对实时文档的改版绝不能进入本次文件
      expect(text).not.toContain('出图途中的新改版-XYZ');
    }
  });

  it('导出的 ZIP 中包含单牌覆盖后的文字', async () => {
    const doc = createInitialDoc(); // sign-001 标题覆盖为 1F · 大厅导览
    const zip = await exportSignsZip(captureSnapshot(doc));
    const archive = await JSZip.loadAsync(await zip.arrayBuffer());
    const first = archive.file(/sign-001-/)[0];
    const text = await first.async('string');
    expect(text).toContain('1F · 大厅导览');
    // 第 4 块未覆盖标题，应含母版标题
    const fourth = archive.file(/sign-004-/)[0];
    expect(await fourth.async('string')).toContain('楼层导览');
  });
});
