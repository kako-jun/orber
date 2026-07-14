// orber#271 — 生成中フラグの共有 signal。
//
// PWA 更新検知 (`PwaUpdateOverlay.tsx`) は、動画/画像生成 (wasm/WebCodecs) が
// 進行中のあいだは overlay も reload も出さずに待機しなければならない。生成中に
// reload すると Worker 内の生成状態が失敗・消失するため (#271 最重要条件)。
//
// `Studio.tsx` はコンポーネントローカルな `phase` signal (decoding/generating/
// animating 等) を持つが、PwaUpdateOverlay はそれとは別の Solid island なので、
// module-level のこの signal を仲介にする (Studio 内部の Phase 型を
// PwaUpdateOverlay に import させない疎結合を保つため)。Studio.tsx は
// `isRunning()` の変化をここへ `setIsGenerating` で反映するだけで、
// PwaUpdateOverlay はこの signal だけを読む。

import { createSignal } from 'solid-js';

export const [isGenerating, setIsGenerating] = createSignal(false);
