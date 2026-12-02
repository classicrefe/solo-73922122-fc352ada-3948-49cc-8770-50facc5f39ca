import { useSyncExternalStore } from 'react';
import { createInitialDoc, type DocState } from './model';

/**
 * 极简外部 store：状态是不可变更新的 DocState，
 * 组件通过 useSyncExternalStore 订阅。
 */
export class DocStore {
  private doc: DocState;
  private listeners = new Set<() => void>();

  constructor(initial?: DocState) {
    this.doc = initial ?? createInitialDoc();
  }

  getSnapshot = (): DocState => this.doc;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** 提交一个新文档并通知所有订阅者 */
  commit(next: DocState): void {
    this.doc = next;
    this.listeners.forEach((l) => l());
  }

  /** 点击导出时调用：返回当前文档的深拷贝快照 */
  snapshot(): DocState {
    return structuredClone(this.doc);
  }
}

export const docStore = new DocStore();

export function useDoc(): DocState {
  return useSyncExternalStore(docStore.subscribe, docStore.getSnapshot);
}
