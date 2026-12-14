# 実装と検査

Tone.js 15.1.22 を使った例。assets の全 .mjs ファイルを同じ階層へコピーする。既存アプリでは Tone の二重読み込みを避け、既存のオーディオコンテキストと音量バスを使う。

```js
import * as Tone from 'tone'
import {prepare,createGame} from './game.mjs'
import {printMix} from './mixing.mjs'
import {check,wav} from './check.mjs'

// ユーザー操作のハンドラ内で一度だけ実行。準備中はボタンを無効化する。
await Tone.start()
const bank = await prepare(Tone,112)
console.table(check(bank))
const stereoWav = wav(printMix(bank))
const game = createGame(Tone.getContext().rawContext,bank)
game.start()            // BGM。SE 単独なら省略できる
game.se('accept')
game.battle(true)       // 次の小節でリズムを追加
// 戦闘終了時 game.battle(false)
// シーン終了時 game.dispose()。次のシーンでは bank を再利用して createGame を呼ぶ
const bytes = wav(bank.sounds.accept[0].getChannelData(0))
```

衝突・着地の単発音は contact.mjs の contact を使う。その他の新版の単発音は foley.mjs の designs と synth.mjs の render を使う。前版の単発音だけなら score.mjs の effect(Tone,'accept') を await し、戻り値の get() から AudioBuffer を得る。これはバス用のピーク調整前。書き出し前に measure で確認する。第5引数は composed（既定、16小節）、played（v0.4）、tone、v03。第6引数に独自の4拍子の譜面を指定できる。第7引数は [空間設定](mixing.md)。composed の既定は hall。v0.5 のモノラル素材は dry を指定する。classic は初版の再生専用。全体の prepare は 70–170 BPM に対応。Tone.Offline の呼び出しは直列にし、コールバック内で非同期の読み込みをしない。既存ゲームが既に音を鳴らす場合は別ページで事前に WAV を出力する選択肢もある。

## 再生と負荷

- 既定の曲は Tone.Frequency で音高を求め、専用の楽器合成処理でPCMを生成し、Tone のコンテキストに読み込む。v03 の鍵盤は Tone.Offline を使う。再生は Tone のコンテキスト上の AudioBufferSourceNode を発音ごとに作る。対旋律を含めて最大4本のループを同じ時刻で開始し、ゲーム側からは状態変更時だけ呼ぶ。
- 同じ小節への変更は最後の指定を優先する。次の境界まで15 ms未満ならその次へ送る。最初から戦闘のときは開始直後に battle(true) を呼ぶ。
- SE は最大6声。発音が拒否されたら se は false。優先順位制御は未実装。Three.js に組み込む場合は UI を固定し、世界音のみ距離や左右位置を反映する。カメラ・リスナーの重複生成を避ける。
- v0.6 の空間処理時は音楽の片側の絶対値合計を0.77に制限し、全体の目安は0.86。dry の音量上限の目安は 0.78 × (6 × 0.53 × 0.23 + 0.48 × (3 × 0.24 + 0.12)) ≈ 0.89。単一インスタンス、等倍再生の線形和で、他音源やリサンプリングのピークは含まない。共有マスターの余裕も測る。

## Three.js の位置と向きを反映する

```js
import {cameraListener} from './space.mjs'
const sync = cameraListener(Tone.getContext().rawContext,camera)
// レンダリングループでカメラ移動後に sync()
const contact = actor.position.clone()
actor.getWorldPosition(contact)
game.se('impact', contact) // 発音時のワールド座標を記録
game.se('accept')          // UI は空間化しない
```

既存の THREE.AudioListener が同一コンテキストを管理している場合、sync は追加しない。1単位を1 m と仮定。左右は equalpower、距離は inverse、基準2 m、減衰係数1.2。正面・左右・遠方で比較し、カメラを反転させて位置を確かめる。音源は発音位置に留まる。移動する連続音には別途追従処理が必要。遮蔽やHRTFは含めない。

## 合格条件

1. check(bank) で非数、無音、形式、ピーク、ステム長、端点差を検査する。seam は最初と最後の差だけ。クリックや不自然な休止は境界の前後を聴いて確認する。
2. 探索 → 戦闘 → 探索と同じ小節内の切替連打を試し、音の重複・拍ずれを確認。2周以上の再生、停止、再開、バックグラウンド復帰も試す。
3. 最密場面で最大同時発音を鳴らす。マスターのサンプルピークを 0.9 未満にすることを初期目標とし、通知の聞き取りやすさは別に判断する。RMS を LUFS と呼ばない。
4. wav は 44.1 kHz PCM16。Float32Array ならモノラル、同じ長さの [左,右] ならステレオ。別のサンプルレートでは第2引数を合わせる。出力尺とサンプル数を再確認する。
