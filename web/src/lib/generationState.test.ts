// orber#271 — generationState.ts (isGenerating 共有 signal) の回帰テスト。
//
// PwaUpdateOverlay.tsx が「生成中は reload しない」判定に使う module-level
// signal。strings.test.ts と同じく、各テストで vi.resetModules() + 動的
// import によりモジュールインスタンスを作り直し、テスト間の signal 値の
// 汚染を避ける。

import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
});

describe('generationState (isGenerating 共有 signal)', () => {
  it('初期値は isGenerating() === false', async () => {
    const { isGenerating } = await import('./generationState');
    expect(isGenerating()).toBe(false);
  });

  it('setIsGenerating(true) 後に isGenerating() === true になる', async () => {
    const { isGenerating, setIsGenerating } = await import('./generationState');
    setIsGenerating(true);
    expect(isGenerating()).toBe(true);
  });

  it('setIsGenerating(true) → setIsGenerating(false) のトグルが正しく反映される', async () => {
    const { isGenerating, setIsGenerating } = await import('./generationState');
    setIsGenerating(true);
    expect(isGenerating()).toBe(true);
    setIsGenerating(false);
    expect(isGenerating()).toBe(false);
  });
});
