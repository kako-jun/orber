// orber#271 — PwaUpdateOverlay.tsx の `shouldSkipUpdate()` (sessionStorage
// cooldown 判定) の単体テスト。
//
// vitest.config.ts の include は `src/**/*.test.ts` のみで `.tsx` は対象外
// (@solidjs/testing-library 系の依存も無い) だが、この `.test.ts` ファイル
// から `.tsx` の named export を import するだけなら、component 関数の
// JSX 本体は呼び出さない限り評価されない (import 時は関数定義の解析のみ)
// ため問題なく動く。shouldSkipUpdate はテスト容易性のため QA 指摘対応時に
// export 化した純粋関数 (引数なしで module-level 定数 + sessionStorage /
// Date.now という 2 つのグローバルだけを読む)。
//
// PwaUpdateOverlay コンポーネント本体の統合的な reload/生成中 defer 挙動
// (createEffect / onMount 周り) は Solid の JSX 実行が必要で、このリポには
// @solidjs/testing-library も vitest 側の solid plugin 設定も無いため
// unit 化しない。実機 / build preview での確認に委ねる。

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shouldSkipUpdate } from './PwaUpdateOverlay';

// PwaUpdateOverlay.tsx 内の private 定数 SW_UPDATE_KEY と同じキー文字列。
// shouldSkipUpdate() はこのキーで sessionStorage を読むため、テスト側でも
// 同じキーで書き込む必要がある (定数名を変更したらここも追従させること)。
const SW_UPDATE_KEY = 'orber-sw-update-time';

describe('shouldSkipUpdate (PwaUpdateOverlay.tsx の cooldown 判定)', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('境界-1: 経過 9999ms は cooldown 中 (true)', () => {
    const last = 1_000_000;
    sessionStorage.setItem(SW_UPDATE_KEY, String(last));
    vi.spyOn(Date, 'now').mockReturnValue(last + 9999);

    expect(shouldSkipUpdate()).toBe(true);
  });

  it('境界: 経過ちょうど 10000ms は cooldown 終了 (false、境界値は含まない)', () => {
    const last = 1_000_000;
    sessionStorage.setItem(SW_UPDATE_KEY, String(last));
    vi.spyOn(Date, 'now').mockReturnValue(last + 10000);

    expect(shouldSkipUpdate()).toBe(false);
  });

  it('境界+1: 経過 10001ms は false', () => {
    const last = 1_000_000;
    sessionStorage.setItem(SW_UPDATE_KEY, String(last));
    vi.spyOn(Date, 'now').mockReturnValue(last + 10001);

    expect(shouldSkipUpdate()).toBe(false);
  });

  it('sessionStorage 未設定なら false (初回訪問は必ず素通りする)', () => {
    expect(sessionStorage.getItem(SW_UPDATE_KEY)).toBeNull();

    expect(shouldSkipUpdate()).toBe(false);
  });

  it('sessionStorage の値が非数値ゴミ文字列なら false (fail-open: parseInt→NaN の比較は常に false)', () => {
    sessionStorage.setItem(SW_UPDATE_KEY, 'not-a-number');

    expect(shouldSkipUpdate()).toBe(false);
  });
});
