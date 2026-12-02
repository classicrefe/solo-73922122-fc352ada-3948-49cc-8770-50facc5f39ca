import { test, expect, type Page } from '@playwright/test';
import JSZip from 'jszip';
import fs from 'node:fs';

const OUT_DIR = '/tmp/e2e-drag';

declare global {
  interface Window {
    __FG?: {
      docStore: { getSnapshot: () => any; commit: (d: any) => void; snapshot: () => any };
      exportSignsZip: (doc: any, onProgress?: (p: any) => void) => Promise<Blob>;
      model: Record<string, any>;
    };
  }
}

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

/** 主标题图层的透明命中区包围盒（视口坐标） */
async function titleHitBox(page: Page) {
  const hitRect = page
    .locator('.stage-svg .stage-layer', {
      has: page.locator('title', { hasText: '主标题' }),
    })
    .locator('rect[fill="transparent"]');
  await hitRect.waitFor({ state: 'visible' });
  const box = await hitRect.boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

/** 读取某牌（按序号）在某图层上的 x/y 覆盖（无覆盖键时为 undefined） */
async function overrideXY(page: Page, signIndex: number, layerId = 'layer-title') {
  return page.evaluate(
    ({ signIndex, layerId }) => {
      const d = (window as any).__FG.docStore.getSnapshot();
      const ov = d.signs[signIndex].overrides[layerId] ?? {};
      return { x: ov.x as number | undefined, y: ov.y as number | undefined };
    },
    { signIndex, layerId },
  );
}

/**
 * 拖动期间真实鼠标事件被 setPointerCapture 重定向到图层元素，
 * 面板按钮收不到 click —— 这正是实际场景里用户「用键盘/快捷键切牌」
 * 的原因。这里用 DOM click()（不经过命中测试）模拟键盘/脚本触发。
 */
async function domClick(page: Page, selector: string) {
  await page.waitForSelector(selector, { state: 'visible' });
  await page.evaluate((sel) => {
    document.querySelector<HTMLElement>(sel)!.click();
  }, selector);
}

test.describe('画布拖动指针归属（本次缺陷修复）', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sign-row')).toHaveCount(12);
  });

  test('拖动 001 主标题时用键盘打开 002：002 不产生改动，001 保留中断前位置', async ({ page }) => {
    // 001 主标题初始只有文字覆盖，没有位置覆盖
    expect(await overrideXY(page, 0)).toEqual({ x: undefined, y: undefined });

    const box = await titleHitBox(page);
    const sx = box.x + box.width / 2;
    const sy = box.y + box.height / 2;

    // 起拖 001 主标题并移动一段（不松手）
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 80, sy + 60, { steps: 6 });

    // 拖动中（指针仍按住）用键盘打开 002 号牌 —— 复现缺陷报告路径
    await page.locator('.sign-row', { hasText: '002 · 二层办公' }).locator('button').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.mode-segmented button.seg-active')).toContainText('002');

    // 关键断言 1：切牌瞬间 002 主标题没有任何位置覆盖
    expect(await overrideXY(page, 1)).toEqual({ x: undefined, y: undefined });

    // 再移动鼠标：缺陷版本里 002 的标题会被挪走
    await page.mouse.move(sx + 160, sy + 120, { steps: 6 });
    await page.mouse.move(sx + 200, sy + 140, { steps: 4 });

    // 关键断言 2：继续移动后 002 依然干净
    expect(await overrideXY(page, 1)).toEqual({ x: undefined, y: undefined });

    // 松手（拖动已因切牌被中止，up 仅触发兜底收尾，不再写补丁）
    await page.mouse.up();
    await page.waitForTimeout(120);

    // 002 始终没有冒出单牌改动；恢复面板里没有主标题的位置项
    expect(await overrideXY(page, 1)).toEqual({ x: undefined, y: undefined });
    const titleGroup = page.locator('.change-group', { hasText: '主标题' });
    await expect(titleGroup).toHaveCount(0);

    // 001 保留中断前已显示的位置覆盖（切牌发生在移动 +80/+60 视口像素之后）
    const scale = await page.evaluate(() => {
      const svg = document.querySelector('.stage-svg') as SVGSVGElement;
      return svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    });
    const s1 = await overrideXY(page, 0);
    expect(s1.x).not.toBeUndefined();
    expect(s1.y).not.toBeUndefined();
    expect(s1.x! - 64).toBeGreaterThanOrEqual(Math.round(80 / scale) - 4);
    expect(s1.y! - 122).toBeGreaterThanOrEqual(Math.round(60 / scale) - 4);
    await page.screenshot({ path: `${OUT_DIR}/01-switch-mid-drag.png` });
  });

  test('拖动中切换到母版预览：母版不被污染，单牌保留中断前位置', async ({ page }) => {
    const masterBefore = await page.evaluate(() => {
      const l = (window as any).__FG.docStore.getSnapshot().layers.find((x: any) => x.id === 'layer-title');
      return { x: l.x, y: l.y };
    });

    const box = await titleHitBox(page);
    const sx = box.x + box.width / 2;
    const sy = box.y + box.height / 2;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 50, sy + 40, { steps: 5 });

    // 拖动中切到母版预览（键盘触发，避开指针捕获）
    await page.locator('.mode-segmented button', { hasText: '母版预览' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.mode-segmented button.seg-active')).toContainText('母版预览');

    await page.mouse.move(sx + 150, sy + 120, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(100);

    const masterAfter = await page.evaluate(() => {
      const l = (window as any).__FG.docStore.getSnapshot().layers.find((x: any) => x.id === 'layer-title');
      return { x: l.x, y: l.y };
    });
    // 母版坐标完全没被这次单牌拖动改动
    expect(masterAfter).toEqual(masterBefore);
    // 001 留下中断前的位置覆盖
    const s1 = await overrideXY(page, 0);
    expect(s1.x).not.toBeUndefined();
    expect(s1.y).not.toBeUndefined();
  });

  test('双触点：第二根手指按下与移动都不能挪动任何图层，第一根手指仍可继续拖', async ({ page }) => {
    const box = await titleHitBox(page);
    const sx = box.x + box.width / 2;
    const sy = box.y + box.height / 2;

    // 第一根手指（Playwright mouse 即 pointerId=1 的主指针）起拖
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 40, sy + 30, { steps: 4 });
    const afterFirst = await overrideXY(page, 0);
    expect(afterFirst.x).not.toBeUndefined();

    // 取另一个图层在视口中的位置（elementFromPoint 不经过指针捕获，仍能命中底层元素）
    const target = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('.stage-svg .stage-layer'));
      const el = nodes[1] as SVGGraphicsElement;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });

    // 第二根手指（独立 pointerId、触摸类型、非主指针）在另一图层上按下→移动→抬起
    await page.evaluate((p) => {
      const el = document.elementFromPoint(p.x, p.y) as Element;
      const base = {
        bubbles: true,
        cancelable: true,
        pointerId: 55667,
        pointerType: 'touch',
        isPrimary: false,
        button: 0,
        buttons: 1,
        clientX: p.x,
        clientY: p.y,
      };
      el.dispatchEvent(new PointerEvent('pointerdown', base));
      el.dispatchEvent(
        new PointerEvent('pointermove', { ...base, clientX: p.x + 120, clientY: p.y + 90 }),
      );
      el.dispatchEvent(new PointerEvent('pointerup', { ...base, buttons: 0 }));
    }, target);

    // 第二触点期间第一根手指继续移动仍然有效
    await page.mouse.move(sx + 90, sy + 70, { steps: 4 });
    const afterSecond = await overrideXY(page, 0);
    expect(afterSecond.x).toBeGreaterThan(afterFirst.x!);

    await page.mouse.up();
    await page.waitForTimeout(100);

    // 各牌覆盖桶没有因第二触点新增：仍只有种子 001/002/003 的改动 + 001 的主标题位置
    const summary = await page.evaluate(() => {
      const d = (window as any).__FG.docStore.getSnapshot();
      return d.signs.map((s: any, i: number) => ({ i, keys: Object.keys(s.overrides).sort() }));
    });
    const nonEmpty = summary.filter((g: { keys: string[] }) => g.keys.length > 0);
    expect(nonEmpty.map((g: { i: number }) => g.i)).toEqual([0, 1, 2]);
    expect(nonEmpty[0].keys).toEqual(['layer-title']); // 001 只有主标题（文字+位置同桶）
    expect(nonEmpty[1].keys).toEqual(['layer-arrow']); // 002 维持种子箭头覆盖
    await page.screenshot({ path: `${OUT_DIR}/02-dual-touch.png` });
  });

  test('系统取消手势（pointercancel）：拖动结束并保留已显示位置，后续移动无效', async ({ page }) => {
    const box = await titleHitBox(page);
    const sx = box.x + box.width / 2;
    const sy = box.y + box.height / 2;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 70, sy + 50, { steps: 5 });
    const atCancel = await overrideXY(page, 0);
    expect(atCancel.x).not.toBeUndefined();

    // 浏览器因系统手势（来电、手势导航等）向起拖元素派发 pointercancel
    await page.evaluate(() => {
      const el = document.querySelector('.stage-svg .stage-layer.dragging') as Element;
      el.dispatchEvent(
        new PointerEvent('pointercancel', {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          button: 0,
          buttons: 0,
        }),
      );
    });

    // 取消后画布退出 dragging 态
    await expect(page.locator('.stage-svg.is-dragging')).toHaveCount(0);

    // 取消后的残余移动不能再改坐标（Playwright 鼠标逻辑键仍按住，模拟抖动）
    await page.mouse.move(sx + 260, sy + 240, { steps: 6 });
    expect(await overrideXY(page, 0)).toEqual(atCancel);

    await page.mouse.up();
    await page.waitForTimeout(100);
    expect(await overrideXY(page, 0)).toEqual(atCancel);
    await page.screenshot({ path: `${OUT_DIR}/03-pointer-cancel.png` });
  });

  test('拖动中删除正在拖的图层：拖动结束且该层不会再产生任何单牌改动', async ({ page }) => {
    const box = await titleHitBox(page);
    const sx = box.x + box.width / 2;
    const sy = box.y + box.height / 2;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 45, sy + 35, { steps: 5 });

    // 拖动未结束时在母版图层面板删除主标题层（两步确认，DOM click 模拟键盘/脚本触发）
    const titleRow = page.locator('.layer-row', { hasText: '主标题' }).first();
    await titleRow.locator('button[aria-label="删除 主标题"]').evaluate((b) => b.click());
    await titleRow.locator('button.confirm-delete').evaluate((b) => b.click());
    await expect(page.locator('.layer-row', { hasText: '主标题' })).toHaveCount(0);

    // 删除后残余鼠标移动与松手都不能让该 id 复活
    await page.mouse.move(sx + 200, sy + 180, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(100);

    const ghost = await page.evaluate(() => {
      const d = (window as any).__FG.docStore.getSnapshot();
      return {
        layerExists: d.layers.some((l: any) => l.id === 'layer-title'),
        overridePresent: d.signs.some((s: any) => Boolean(s.overrides['layer-title'])),
      };
    });
    expect(ghost.layerExists).toBe(false);
    expect(ghost.overridePresent).toBe(false);
    await page.screenshot({ path: `${OUT_DIR}/04-delete-mid-drag.png` });
  });
});

test.describe('500 块牌：拖动中属性栏位置实时可见，导出取点击时已显示位置', () => {
  test('排满 500 后拖动主标题，属性栏 X/Y 跟随；导出 ZIP 内坐标等于点击导出瞬间的位置', async ({ page }) => {
    await page.goto('/');
    await page.locator('button', { hasText: '排满 500' }).click();
    await expect(page.locator('.sign-row')).toHaveCount(500);

    const box = await titleHitBox(page);
    const sx = box.x + box.width / 2;
    const sy = box.y + box.height / 2;

    // 画布按缩放比显示：视口像素位移要除以 scale 才是设计单位位移
    const scale = await page.evaluate(() => {
      const svg = document.querySelector('.stage-svg') as SVGSVGElement;
      return svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    });
    const dxView = 100;
    const dyView = 80;

    const xInput = page.locator('input[aria-label="X 坐标"]');
    const yInput = page.locator('input[aria-label="Y 坐标"]');
    await expect(xInput).toHaveValue('64');
    await expect(yInput).toHaveValue('122');

    // 按住拖动到稳定位置但先不松手
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + dxView, sy + dyView, { steps: 8 });
    await page.waitForTimeout(150);

    // 属性栏在拖动中即显示画布上的实时位置（500 块牌时也不卡）
    const liveX = Number(await xInput.inputValue());
    const liveY = Number(await yInput.inputValue());
    const expectX = Math.round(64 + dxView / scale);
    const expectY = Math.round(122 + dyView / scale);
    expect(liveX).toBeGreaterThan(64);
    expect(liveY).toBeGreaterThan(122);
    expect(Math.abs(liveX - expectX)).toBeLessThanOrEqual(2);
    expect(Math.abs(liveY - expectY)).toBeLessThanOrEqual(2);

    // 点击导出瞬间画布已显示的位置（鼠标仍按住）
    const posAtClick = await overrideXY(page, 0);
    expect(posAtClick.x).toBe(liveX);
    expect(posAtClick.y).toBe(liveY);

    const downloadPromise = page.waitForEvent('download', { timeout: 90_000 });
    // DOM click 触发导出（真实场景可由 Enter 键触发；此时拖动仍在进行）
    await domClick(page, 'button.export-btn');

    // 导出启动后继续拖动并松手 —— 新位置绝不能进入本次导出
    await page.mouse.move(sx + 220, sy + 190, { steps: 8 });
    const posAfterClick = await overrideXY(page, 0);
    expect(posAfterClick.x).not.toBe(posAtClick.x);
    await page.mouse.up();

    const download = await downloadPromise;
    const zipPath = `${OUT_DIR}/500-drag-export.zip`;
    await download.saveAs(zipPath);
    await expect(page.locator('.export-status')).toContainText('已打包 500 块牌');

    const archive = await JSZip.loadAsync(fs.readFileSync(zipPath));
    const first = archive.file(/sign-001-/)[0];
    const svg = await first.async('string');
    // 导出的 001 主标题 transform 必须等于点击导出瞬间已显示的位置
    expect(svg).toContain(`translate(${posAtClick.x} ${posAtClick.y})`);
    expect(svg).not.toContain(`translate(${posAfterClick.x} ${posAfterClick.y})`);
    expect(Object.values(archive.files).filter((f) => f.name.endsWith('.svg'))).toHaveLength(500);
    await page.screenshot({ path: `${OUT_DIR}/05-export-during-drag.png` });
  });
});
