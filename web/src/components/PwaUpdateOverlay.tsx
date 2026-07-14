// orber#271 — PWA 更新検知 → overlay → 自動 reload (mypace 方式)
//
// mypace (`apps/web/src/main.tsx` の registerSW 呼び出し) と同じ UX パターンを、
// 手書き Service Worker (`web/public/sw.js`) 向けに素の Service Worker API で
// 再現する: 新 SW の `installed` 検知 → overlay 表示 → SKIP_WAITING message →
// controllerchange 待ち reload → fallback reload (2s) → sessionStorage
// cooldown (10s)。
//
// orber との最重要差分: ブラウザ内 wasm/WebCodecs で動画/画像生成中に reload
// すると生成が失敗・消失する。`generationState.ts` の共有 signal
// `isGenerating()` を見て、生成中は overlay も reload も出さずに待機し、生成が
// 完了 (isGenerating() が false に落ちる) した瞬間に続きのフローへ進む。
//
// SW 本体側の対応: `web/public/sw.js` は #271 で `install` 時の無条件
// `self.skipWaiting()` を撤去し、`{ type: 'SKIP_WAITING' }` message を待つ
// 方式に変更済み。新 SW はこの合図が届くまで `waiting` 状態のままになる。
//
// Base.astro の早期 inline register (`navigator.serviceWorker.register('/sw.js', ...)`)
// は変更していない (hydration 前に SW 登録の意思表示を済ませる既存方針を維持)。
// ここで再度 `register()` を呼ぶのは同じスコープに対する呼び出しなので冪等で、
// 既存の登録 (または新規登録) の `ServiceWorkerRegistration` を取得できる。

import { createEffect, createSignal, onCleanup, onMount, Show } from 'solid-js';
import { t } from '../lib/strings';
import { isGenerating } from '../lib/generationState';

const SW_UPDATE_KEY = 'orber-sw-update-time';
const COOLDOWN_MS = 10000; // 10s — mypace と同値。reload ループ防止。
const PRE_RELOAD_DELAY_MS = 1500; // mypace と同値 — overlay 表示を一拍おいてから進める
const FALLBACK_RELOAD_MS = 2000; // mypace と同値 — controllerchange が来ない場合の保険

function shouldSkipUpdate(): boolean {
  try {
    const last = sessionStorage.getItem(SW_UPDATE_KEY);
    if (!last) return false;
    return Date.now() - parseInt(last, 10) < COOLDOWN_MS;
  } catch {
    // private mode 等で sessionStorage が例外を投げても更新検知自体は続ける。
    return false;
  }
}

export default function PwaUpdateOverlay() {
  const [visible, setVisible] = createSignal(false);
  const [pendingWorker, setPendingWorker] = createSignal<ServiceWorker | null>(null);
  // 同じ更新に対して triggerReload を 2 度走らせないためのガード。
  let consumed = false;

  function doReload() {
    try {
      sessionStorage.setItem(SW_UPDATE_KEY, Date.now().toString());
    } catch {
      /* noop */
    }
    window.location.reload();
  }

  function triggerReload(worker: ServiceWorker) {
    if (consumed) return;
    consumed = true;
    setVisible(true);

    setTimeout(() => {
      let reloaded = false;
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          if (reloaded) return;
          reloaded = true;
          doReload();
        },
        { once: true },
      );
      worker.postMessage({ type: 'SKIP_WAITING' });
      // fallback: controllerchange が来ない場合も確実に reload する
      setTimeout(() => {
        if (!reloaded) {
          reloaded = true;
          doReload();
        }
      }, FALLBACK_RELOAD_MS);
    }, PRE_RELOAD_DELAY_MS);
  }

  // 更新ありと判定された worker が来ても、生成中は defer する。isGenerating()
  // が false に落ちるたびにこの effect が再評価されるので、生成完了と同時に
  // 続きのフローへ進む (setInterval によるポーリングは不要)。
  createEffect(() => {
    const worker = pendingWorker();
    if (!worker) return;
    if (isGenerating()) return;
    if (shouldSkipUpdate()) return;
    triggerReload(worker);
  });

  onMount(() => {
    if (!('serviceWorker' in navigator)) return;

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        // 訪問前にすでに新 SW が waiting していたケースも拾う。
        if (registration.waiting && navigator.serviceWorker.controller) {
          setPendingWorker(registration.waiting);
        }

        const onUpdateFound = () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setPendingWorker(installing);
            }
          });
        };
        registration.addEventListener('updatefound', onUpdateFound);
        onCleanup(() => {
          registration.removeEventListener('updatefound', onUpdateFound);
        });

        // mypace の onRegistered 相当 — 起動時に一度だけ更新確認する。
        registration.update().catch((error: unknown) => {
          const message = error instanceof Error ? error.message : 'offline';
          console.info('SW update check skipped:', message);
        });
      })
      .catch(() => {
        // Base.astro 側の inline register が失敗時に console.warn 済みなので、
        // ここでは静かに諦める (二重ログを出さない)。
      });
  });

  return (
    <Show when={visible()}>
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-bg/80" role="status">
        <div class="rounded-md border border-glassBorder bg-glassBg backdrop-blur-glass px-8 py-6 text-center text-sm text-fg">
          {t('pwaUpdateRestarting')}
        </div>
      </div>
    </Show>
  );
}
