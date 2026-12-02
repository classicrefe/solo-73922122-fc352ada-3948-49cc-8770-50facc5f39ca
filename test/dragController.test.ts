import { describe, expect, it } from 'vitest';
import { DragController, type DragTarget } from '../src/core/dragController';

function baseTarget(overrides: Partial<DragTarget> = {}): DragTarget {
  return {
    layerId: 'layer-title',
    pointerId: 1,
    mode: 'sign',
    signId: 'sign-001',
    startCanvasX: 100,
    startCanvasY: 200,
    originX: 64,
    originY: 122,
    ...overrides,
  };
}

describe('DragController 拖动状态机', () => {
  it('起拖后只有同一 pointerId 的移动能产生坐标补丁', () => {
    const dc = new DragController();
    expect(dc.begin(baseTarget())).toBe(true);
    expect(dc.active).toBe(true);

    // 起拖指针移动 +30/+40
    const p1 = dc.move(1, 130, 240);
    expect(p1).toEqual({
      layerId: 'layer-title',
      mode: 'sign',
      signId: 'sign-001',
      x: 94,
      y: 162,
    });

    // 第二触点（pointerId=2）移动：必须被忽略
    expect(dc.move(2, 500, 500)).toBeNull();

    // 第二触点松手也不能结束拖动
    expect(dc.end(2)).toBeNull();
    expect(dc.active).toBe(true);

    // 起拖指针仍可继续移动
    const p2 = dc.move(1, 140, 250);
    expect(p2?.x).toBe(104);
    expect(p2?.y).toBe(172);

    // 起拖指针松手 → 结束
    expect(dc.end(1)?.layerId).toBe('layer-title');
    expect(dc.active).toBe(false);
    // 结束后的移动不再产生补丁
    expect(dc.move(1, 999, 999)).toBeNull();
  });

  it('拖动进行中第二个 pointerdown 不能建立新会话（双触点互斥）', () => {
    const dc = new DragController();
    dc.begin(baseTarget());
    const started = dc.begin(baseTarget({ pointerId: 7, signId: 'sign-002' }));
    expect(started).toBe(false);
    // 原会话仍是第一根手指、目标仍是 001
    const session = dc.current();
    expect(session?.pointerId).toBe(1);
    expect(session?.signId).toBe('sign-001');
  });

  it('编辑目标在起拖时固化：会话始终指向起拖的牌/母版', () => {
    const dc = new DragController();
    dc.begin(baseTarget({ mode: 'sign', signId: 'sign-001' }));
    // 即使外部已经切到 002（控制器不感知 UI 状态），move 返回的目标仍是 001
    const patch = dc.move(1, 110, 210);
    expect(patch?.signId).toBe('sign-001');
    expect(patch?.mode).toBe('sign');
  });

  it('母版拖动会话 signId 为 null，补丁走母版通道', () => {
    const dc = new DragController();
    dc.begin(baseTarget({ mode: 'master', signId: null }));
    const patch = dc.move(1, 110, 210);
    expect(patch).toMatchObject({ mode: 'master', signId: null, x: 74, y: 132 });
  });

  it('abort 无条件结束拖动并返回会话；之后任何指针事件都无效', () => {
    const dc = new DragController();
    dc.begin(baseTarget());
    dc.move(1, 130, 240);
    const aborted = dc.abort();
    expect(aborted?.layerId).toBe('layer-title');
    expect(dc.active).toBe(false);
    expect(dc.current()).toBeNull();
    // 中断后起拖指针的移动/松手/取消都不再产生任何结果
    expect(dc.move(1, 999, 999)).toBeNull();
    expect(dc.end(1)).toBeNull();
    expect(dc.abort()).toBeNull();
  });

  it('无会话时 move/end/abort 均为空操作', () => {
    const dc = new DragController();
    expect(dc.move(1, 10, 10)).toBeNull();
    expect(dc.end(1)).toBeNull();
    expect(dc.abort()).toBeNull();
  });

  it('坐标按四舍五入取整，基于起拖原点而非上一次位置', () => {
    const dc = new DragController();
    dc.begin(baseTarget({ startCanvasX: 100, startCanvasY: 200, originX: 64, originY: 122 }));
    // 每次移动都相对起拖原点计算，不累积误差
    expect(dc.move(1, 100.4, 200.6)).toMatchObject({ x: 64, y: 123 });
    expect(dc.move(1, 130.4, 240.6)).toMatchObject({ x: 94, y: 163 });
    expect(dc.move(1, 70.4, 160.6)).toMatchObject({ x: 34, y: 83 });
  });
});
