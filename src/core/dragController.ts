// 画布拖动状态机（与渲染框架无关，便于单元测试）。
//
// 修复要点：
// 1. 一次拖动只绑定「起拖的那个 pointerId」（鼠标按键或手指），
//    之后只有同一 pointerId 的事件能移动/结束拖动；其他手指、
//       其他鼠标按键一律忽略，第二触点不能再挪动任何图层。
// 2. 起拖时把「编辑目标（母版 / 哪一块牌）、图层 id、初始坐标」
//    全部固化在状态里。拖动过程中即使界面切牌、切换母版/单牌，
//    move 也只会写回起拖时的目标，绝不会把改动落到新打开的牌上。
// 3. 切牌、切换母版、删掉正在拖的图层、系统取消手势（pointercancel）、
//    失去指针捕获（lostpointercapture）时，统一 abort/end 结束拖动；
//    已经显示并提交过的位置保留在原处，结束后不再产生任何补丁，
//    被删除的图层也不可能再冒出单牌改动。

export type DragEditMode = 'master' | 'sign';

export interface DragSession {
  /** 被拖动的母版图层 id */
  layerId: string;
  /** 起拖指针：只有它能继续 move / up */
  pointerId: number;
  /** 起拖时的编辑模式（固化，切换母版/单牌不影响本次拖动目标） */
  mode: DragEditMode;
  /** 单牌模式下起拖的牌 id；母版模式为 null */
  signId: string | null;
  /** 起拖触点在画布坐标系中的位置 */
  startCanvasX: number;
  startCanvasY: number;
  /** 起拖前图层的生效位置（中断后保留为已显示位置） */
  originX: number;
  originY: number;
}

export interface DragTarget {
  layerId: string;
  pointerId: number;
  mode: DragEditMode;
  signId: string | null;
  startCanvasX: number;
  startCanvasY: number;
  originX: number;
  originY: number;
}

/**
 * 纯逻辑拖动状态机：不持有 DOM，只负责判定每个指针事件是否合法、
 * 以及返回应提交的位置补丁。
 */
export class DragController {
  private session: DragSession | null = null;

  /** 当前是否处于拖动中 */
  get active(): boolean {
    return this.session !== null;
  }

  /** 当前拖动会话（只读快照），无会话时为 null */
  current(): Readonly<DragSession> | null {
    return this.session;
  }

  /**
   * 起拖。已有拖动在进行时拒绝新会话 —— 第二个触点 /
   * 第二次 pointerdown 不能抢走当前拖动。
   * 返回 true 表示已建立会话，调用方随后应设置指针捕获。
   */
  begin(target: DragTarget): boolean {
    if (this.session) return false;
    this.session = { ...target };
    return true;
  }

  /**
   * 处理指针移动：仅当事件来自起拖指针时才返回新的画布坐标；
   * 其他 pointerId（第二根手指等）返回 null，调用方必须忽略。
   */
  move(
    pointerId: number,
    canvasX: number,
    canvasY: number,
  ): { layerId: string; mode: DragEditMode; signId: string | null; x: number; y: number } | null {
    const d = this.session;
    if (!d || d.pointerId !== pointerId) return null;
    return {
      layerId: d.layerId,
      mode: d.mode,
      signId: d.signId,
      x: Math.round(d.originX + (canvasX - d.startCanvasX)),
      y: Math.round(d.originY + (canvasY - d.startCanvasY)),
    };
  }

  /**
   * 正常松手：只有起拖指针能结束拖动。
   * 返回被结束的会话；非起拖指针返回 null（拖动继续）。
   */
  end(pointerId: number): DragSession | null {
    const d = this.session;
    if (!d || d.pointerId !== pointerId) return null;
    this.session = null;
    return d;
  }

  /**
   * 外部中断（切牌、切换母版、删除图层、pointercancel、
   * lostpointercapture）：无条件结束并返回会话，
   * 已提交的位置补丁保留，之后不会再有任何改动。
   */
  abort(): DragSession | null {
    const d = this.session;
    this.session = null;
    return d;
  }
}
