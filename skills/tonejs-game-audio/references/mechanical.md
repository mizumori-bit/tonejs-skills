# 機械音・回転体・駆動系を設計する（v0.12.0）

電動モーター、サーボ、ギア、ベアリング、油圧・空圧、ラチェット、タービン／ファン、外装パネルの振動を、回転数や負荷の連続変化に追従させて合成する。録音ループのピッチ変調と違い、回転周波数・歯噛み周波数・負荷歪み・クリアランスのガタつきが独立して変化する。

## 1. 共通パラメーターと種類

|種類 (`mechanism`)|主な音響構造|効かせたいパラメーター|
|---|---|---|
|`motor`|極対数電磁ハム＋ブラシ摩擦＋負荷飽和|`rpm`, `load`, `torque`, `wear`|
|`servo`|高周波 PWM キャリア鳴き＋小型減速ギア|`rpm`, `acceleration`, `load`, `size`|
|`gear`|歯噛み周波数 `teeth * rpm / 60`＋側帯波＋バックラッシュ|`teeth`, `rpm`, `clearance`, `wear`|
|`bearing`|転動体通過音＋レース摩擦＋摩耗クリック|`rpm`, `wear`, `damping`|
|`hydraulic`|ポンプ脈動＋オリフィス噴流＋高負荷キャビテーション|`rpm`, `load`, `torque`|
|`pneumatic`|圧縮空気排気ジェット＋バルブ室共鳴|`load`, `damping`, `size`|
|`ratchet`|歯数同期の爪インパルス＋金属ボディ減衰|`rpm`, `teeth`, `damping`, `size`|
|`turbine`|ブレード通過音（BPF）＋ダクト乱流＋ジェット風切り|`rpm`, `teeth`, `load`|
|`structure`|フレーム共振＋クリアランス起因のパネルビビり|`rpm`, `clearance`, `wear`, `mass`|

```js
import { createMechanicalEngine, synthesizeMechanical } from './mechanical.mjs'

// 1) オフライン／事前合成（加減速カーブ付き）
const spinUp = synthesizeMechanical({
  mechanism: 'servo',
  rpm: 400, load: .4, torque: .5, size: .9, mass: 18, damping: .3, clearance: .1, wear: .12,
  durationSec: 1.4,
  curve: (_t, u) => ({ rpm: 400 + 2800 * Math.sin(Math.PI * u), acceleration: Math.cos(Math.PI * u) })
})

// 2) リアルタイム連続合成（AudioWorklet + Tone.js 接続）
const rawCtx = Tone.getContext().rawContext
await rawCtx.audioWorklet.addModule('./mechanical-worklet.mjs')
const node = new AudioWorkletNode(rawCtx, 'tonejs-mechanical', {
  outputChannelCount: [2],
  processorOptions: { mechanism: 'motor', rpm: 1800, load: .72, torque: .65, wear: .18 }
})
node.connect(Tone.Destination.input)
// 実行中に連続更新（内部で1次スムージング＆連続位相積分するため途切れない）
node.port.postMessage({ type: 'params', params: { rpm: 3200, load: .9 } })
```

## 2. 調整のポイント

- **急変時の音切れ・クリック防止**：`createMechanicalEngine` は全パラメーターをサンプル単位でスムージングし、位相を連続積分する。急停止や負荷急増でも新しいノードへ差し替えず、`setParams` で値を更新する。
- **複合機械の作り方**：1 機構だけで済ませず、例えば大型ロボットの腕なら `servo`（高域の駆動鳴き）＋ `gear`（中域の噛み合い）＋ `structure`（フレームの低い振動とパネルビビり）の 2〜3 層を同じ `rpm / load / acceleration` で同期駆動する。
- **事前合成 vs リアルタイム**：短い動作（油圧ブレーキ 0.6 秒、ラチェット 3 クリックなど）は `synthesizeMechanical` で事前 PCM キャッシュし、プレイヤー操作で回転数が常時変わるエンジン・モーター・ファンだけ `AudioWorklet` を使う。
