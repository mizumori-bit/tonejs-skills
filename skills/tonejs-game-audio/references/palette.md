# 音色選定とA/B

assets/palette.mjs は plinkfx 由来の303定義を格納する。全件をコンテキストに展開せず、候補だけ抽出する。各値は [分類, 原音秒数, スペクトル重心Hz, 最大LUFS, dBTP, 定義]。測定値は原作者のカタログ値。編集後やゲームバス通過後の保証値ではない。

```js
import {palette} from './palette.mjs'
import {render} from './synth.mjs'
import {toBuffer} from './foley.mjs'
const candidates=Object.entries(palette)
  .filter(([,v])=>v[0]==='footstep' && v[1]<.3)
  .sort((a,b)=>a[1][2]-b[1][2])
const heavy=structuredClone(palette['step-metal'][5])
heavy.layers[1].freq=275
heavy.layers[1].d=.41
const samples=render(heavy,{seed:2})
const buffer=toBuffer(ctx,samples)
```

|意図|候補|最初に調整する要素|
|---|---|---|
|石畳の硬い接地|step-stone / step-gravel|4 ms 遅れる摩擦音と520 Hzの狭い共鳴。繰り返すときは低い胴鳴りを短縮|
|中空の床板|step-wood / step-metal|金属は420 Hzのモードと1,800 Hz以上の擦れを別にする。重量は共鳴を下げてから加減|
|大型の脚|step-heavy / land-heavy|接地と遅れて重さが乗る音を分ける。毎回着地音を鳴らさない|
|アクチュエータ|gear-shift / engine-rev / door-slide|負荷が抜ける瞬間と接触の時刻をアニメーションに合わせる|
|端末操作|click-soft / toggle-on / access-granted|肯定音にだけ和音や長い尾を許す。移動音は短く抑える|

## 調整単位

- at は開始秒、a / h / d は立上り・保持・減衰の秒数。shape が負なら指数減衰。freq から to へ sweep 秒で動く。lp / bp / hp はHz。modes は基音に対する比率。
- vary は半音幅、varyF はフィルタの変動幅、varyG は層ごとのdB幅。seed 0 が基準。1–3 を順送りし、重要な音程情報は固定する。
- 調整後は assets/check.mjs の measure で非数・ピーク・無音・尺を確認する。音量だけを上げて差を作らない。比較は matched(a,b) で短い側の末尾を無音で埋め、両方のRMSを合わせる。長い余韻や帯域差で知覚音量は変わるため、聴感も確認する。
- 原データは [plinkfx CC0](https://github.com/maximilianfeix/plinkfx/blob/main/LICENSE-SOUNDS)。合成器を配布するときは synth.mjs 冒頭のMIT表示を保持する。
