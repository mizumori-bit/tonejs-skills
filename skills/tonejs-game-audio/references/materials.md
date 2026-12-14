# 動作と言葉から材質音を作る

素材の提供は不要。まず聞き手が区別するものを決める。箱の大小を聞き分けるなら材質を固定し、床の違いを伝えるなら動作・大きさ・強さを固定する。

## 合成器を選ぶ

- 単一の物体を叩く・落とす・短く擦るときは assets/materials.mjs を使う。44.1 kHz モノラル。音声ファイル、Tone の初期化、ブラウザは合成に不要。
- 二段で閉まる金具や複数の鍵には assets/metal.mjs を使う。複数の動きと着地を同期させる場合は [物理音響](contact.md) を参照する。旧版の音を維持したい場合も contact.mjs をそのまま使う。
- 動作は tap、drop、slide の3つ。drop は反発のたびに間隔と強さが減る一連の音。ゲーム側ですでに接触ごとの通知があるときは tap を接触ごとに鳴らし、二重に跳ねさせない。slide は短い一擦り。移動中に毎フレーム鳴らさない。

## 初稿に使う組み合わせ

|言葉の手がかり|material|調整箇所|
|---|---|---|
|薄い板がビンと鳴る|steel|point を動かし、響きの偏りを探す|
|重い蓋がゴンと閉じる|iron|size を1.4前後へ、damping を上げて短くする|
|軽い缶を弾く|aluminum|size を0.8前後にして薄い鋼板と比べる|
|小さな硬貨が跳ねる|brass|drop、size 0.55、force 0.45から調整する|
|グラスを軽く合わせる|glass|tap、force 0.28。対になった高い響きを残す|
|カップを置く|ceramic|tap、damping 0.32。ガラスより早く収める|
|空洞のある木箱|wood|size 1.3。胴鳴りが必要なら damping を下げる|
|重い石を引きずる|stone|slide、size 1.6。擦れの粒を聞く|
|硬いボタン、軽いケース|plastic|tap、size 0.7。短い二次接触を残す|
|弾むボール、滑り止め|rubber|drop で反発、slide で摩擦を試す|

数値は演出用。材質名には形状の仮定も含む。実測の弾性係数、摩擦係数、距離や速度を表さない。

## 設定を決めて保存する

assets/Material-Lab.html を開き、材質を選んで「現在の音を A に記録」。変更する軸を1つ選び、A と B の音を比較する。比較時だけ同じ長さに無音を足した場合のRMSを揃える。強弱を比べる場合は補正を外す。原寸WAVは補正なし。seed を固定して比較し、最後に4連打で差分を確認する。

|設定|範囲|効き方|
|---|---|---|
|size|0.5〜2.5|基準周波数を大きさで割り、減衰時間を平方根に比例させる|
|force|0〜1|入力の強さ。0は無音。drop の初期の跳ね幅にも効く|
|damping|0〜1|共鳴を抑える。擦過ノイズの長さは変わらない|
|point|0.01〜0.99|固有振動の混合比。打点と左右の位置は別に扱う|
|seed|0〜65535の整数|接触位置、音高、粒の差分。同一設定は同じPCMになる|

```js
import {materialSound} from './materials.mjs'
import {wav} from './check.mjs'
const recipe = {material:'brass', motion:'drop', size:.55, force:.45, seed:3}
const pcm = materialSound(recipe)
const bytes = wav(pcm)
```

## ゲームで使う

試聴画面が保存するJSONはそのまま recipe に渡せる。ゲームのロード中に4音を生成する。Tone の既存コンテキストを使い、[組み込み例](integration.md) の bank と game に接続する。

```js
import {materialBuffers} from './material-bank.mjs'
const ctx = Tone.getContext().rawContext
bank.sounds.coin = materialBuffers(ctx, recipe, bank.space)
// イベント発生時
game.se('coin', {x:1,y:0,z:-2}, .8)
```

force が0なら発音自体を省く。末尾の .8 は再生時の強さ。発音ごとの再合成は行わない。空間を変更して bank を再作成した場合は登録もやり直す。直接音54%と空間処理済み46%を合わせ、高い響きを残す。既存の最大6声と連打制限を共有する。独自IDの標準間隔は190 ms。低音の多い曲や高い通知のある場面で聞こえ方を確認する。

## 2材質ペア摩擦・Stick-slip・流体音（v0.13.0）

- **物体 × 接触面の摩擦（`assets/friction.mjs`）**：単一材質の `slide` では表現しきれない「鉄×コンクリート」「ゴム×アスファルト」「木×木」のペア差は `synthesizeFriction({ object, surface, motion, speed, pressure, area })` を使う。`motion` は `slide`（引きずり）、`creak`（低速きしみ）、`roll`（転がり）、`skid`（減速スキール）の 4 種。`constants.mjs` の動摩擦係数とリラクゼーション発振による Stick-slip を備える。
- **流体・自然環境音（`assets/fluid.mjs`）**：`wind / gust / whoosh / jet / vortex / fire / water_flow / droplet / bubbles / waves / rain` の 11 種。単調なフィルタノイズを避けるため、気流は多時間スケール渦変調＋Strouhal 渦鳴り、水・気泡・雨は `constants.mjs` の Minnaert 気泡共振＋上昇ピッチチャープ、炎は低域うねり＋確率的な火の粉パチパチ音を組み合わせている。