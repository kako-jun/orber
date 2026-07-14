// orber#271 — public/sw.js の skipWaiting 制御を node/jsdom 環境で検証する。
//
// sw.js は Service Worker のグローバルスコープ (`self`) に依存する素の
// script (ES module ではない) なので、import では読み込めない。ソースを
// テキストとして読み、`self` / `caches` をモックした状態で
// `new Function('self', 'caches', source)` に渡して評価する。
// Function コンストラクタが作る関数は外側のレキシカルスコープを持たず
// globalThis を outer scope とするため、`self` / `caches` はパラメータ名で
// 確実にシャドウされ、jsdom の実グローバルへ漏れない。
//
// 対象は #271 で撤去した「install 時の無条件 skipWaiting()」の回帰と、
// 新設した message ハンドラの分岐のみ。activate/fetch ハンドラ (caches
// 操作が本格的) は過剰なモックが要るため対象外。

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const swSource = readFileSync(join(__dirname, '../../public/sw.js'), 'utf-8');

type SwEvent = { data?: unknown; waitUntil?: (p: Promise<unknown>) => void };

function loadSw() {
  const listeners: Record<string, Array<(event: SwEvent) => unknown>> = {};
  const self = {
    addEventListener: vi.fn((type: string, handler: (event: SwEvent) => unknown) => {
      (listeners[type] ??= []).push(handler);
    }),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(async () => undefined) },
  };
  // install ハンドラが `caches.open(CACHE_NAME).then((cache) => cache.addAll(...))`
  // を呼ぶための最小限のモック。
  const caches = {
    open: vi.fn(async () => ({ addAll: vi.fn(async () => undefined) })),
  };

  const run = new Function('self', 'caches', swSource);
  run(self, caches);

  return { self, listeners };
}

describe('public/sw.js', () => {
  it('install 時に self.skipWaiting() が呼ばれない（回帰テスト: #271 で無条件 skipWaiting を撤去）', async () => {
    const { self, listeners } = loadSw();
    const installHandler = listeners.install?.[0];
    expect(installHandler).toBeTypeOf('function');

    let waited: Promise<unknown> | undefined;
    installHandler!({ waitUntil: (p) => { waited = p; } });
    await waited;

    expect(self.skipWaiting).not.toHaveBeenCalled();
  });

  it("{ type: 'SKIP_WAITING' } message 受信で self.skipWaiting() が呼ばれる", () => {
    const { self, listeners } = loadSw();
    const messageHandler = listeners.message?.[0];
    expect(messageHandler).toBeTypeOf('function');

    messageHandler!({ data: { type: 'SKIP_WAITING' } });

    expect(self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('event.data が null/undefined/{}/{type:"OTHER"} のいずれでも skipWaiting() は呼ばれない', () => {
    const { self, listeners } = loadSw();
    const messageHandler = listeners.message?.[0];
    expect(messageHandler).toBeTypeOf('function');

    for (const data of [null, undefined, {}, { type: 'OTHER' }]) {
      messageHandler!({ data });
    }

    expect(self.skipWaiting).not.toHaveBeenCalled();
  });
});
