# 接触を音に変える

1. 何が何に当たるかを決める。例えば大型機が石床に降りたら床を stone、機体を land として扱う。物体を大きく聞かせたい時は size、硬さは hardness、支持部で余韻が吸収されるなら damping を変える。重さを表す直接の質量入力はない。
2. 衝突時の相対速度を面の法線へ射影する。符号は物理エンジンの向きに合わせ、接近する成分だけを使う。すでに静止している接触や、離れていくイベントを発音させない。
3. 接触開始に hit を割り当てる。物理エンジンから各反発が届く場合は毎回 hit。初回の接触しか取得できない演出には bounce を一回だけ使う。land は機械の荷重・排気・復帰まで含む。
4. 試聴を先に行い、必要な速度帯と材質だけをロード時に合成する。オーディオコールバック、毎フレームの処理、衝突ハンドラ内での再合成を避ける。

## 仕込みと発音

```js
import {prepare,createGame} from './game.mjs'
import {contactBuffers} from './foley.mjs'
import {landingDefaults} from './contact.mjs'

// ユーザー操作で await Tone.start() した後に一度
const ctx=Tone.getContext().rawContext
const bank=await prepare(Tone)
bank.sounds.deck=contactBuffers(ctx,{material:'steel',size:1.7,damping:.5,speed:4})
bank.sounds.land=contactBuffers(ctx,{...landingDefaults,material:'steel'})
const game=createGame(ctx,bank)
function onDeckHit(worldPoint,closingSpeed){
  if(closingSpeed<.25) return
  game.se('deck',worldPoint,Math.min(1,closingSpeed/4))
}
// 接地したフレームで game.se('land',worldPoint)
// シーン破棄時に game.dispose()
```

game.se の第3引数は再生ゲイン。1を上限とし、0以下は無音。打撃速度で変わるスペクトルまで再現するには弱・強の2バンクを用意して使い分ける。独自IDは同一IDあたり190 msのクールダウンを持つ。IDは音源ごとに共通なので、複数の機体で接触が重なる場面は重要度やIDを設計する。全体のSE上限は6声。

## パラメータ

|指定|範囲|聞き分ける点|
|---|---|---|
|material|steel / stone / glass / wood / rubber|鋼板の非整数倍の響き、ガラスの近接した共鳴、ゴムの短い低音|
|size|0.5–3|倍率。2倍なら最低モードは半分、減衰時間は約1.41倍|
|speed|0–8 m/s|力感と接触時間。0では contact は無音、contactBuffers は生成を拒否|
|hardness|0–1|高いほど短い力のパルスになり、高次モードが励起されやすい|
|point|0.01–0.99|打点。中央では偶数次の重みが抑えられる近似|
|damping|0–1|高いほど共鳴を早く収束させる。機械の排気や摩擦は独立|
|seed|整数0–65535|contact の単発差分。contactBuffers は常に0–3を生成|

## 調整の手順

- 金属が楽器に聞こえたら damping を上げ、次に point を動かす。大きさと接触速度を固定し、鋼と木で素材の差だけを聞く。
- 機械の動きに合わせる場合、assets/contact.mjs の mechanisms で二次接触、低音の沈み込み、サスペンション、排気、復帰の順に時刻を合わせる。音を全部同時に置かない。
- 速度の比較には未補正音を使用する。RMSを揃える比較は音色の確認に限る。ゲーム内の距離減衰と強さの両方が働く場面でも短い接触を聞き取れるか確認する。
- 形状・剛性を実測して固有値を求めるモデルではない。材質名はゲーム制作用の音色例。bounce の反発係数も演出用。実在の材料の同定や物理計測に使わない。

## 高度モーダル・過渡音・残差の統合（v0.11.0）

単一材質の接触以上に「実録音らしい立ち上がり・2物体の衝突・非周期の擦れや微細粒子」が要る場合は、`assets/modal.mjs`・`assets/transient.mjs`・`assets/residual.mjs` を `assets/pipeline.mjs` 上で組み合わせる。

- **形状・境界条件からの共振導出（`modal.mjs`）**：`deriveModes({ material, shape, boundary, lengthM, thicknessM, damping })` で `constants.mjs` の音速・内部損失・Euler-Bernoulli／Bessel 比から固有振動数・モード別減衰・音響放射効率を算出する。
- **2体結合衝突と振動残留中の再接触**：`coupledCollision({ striker, target, strikes, coupling })` は打撃側と被接触側の双方を同時に共振させ、結合エネルギー伝達を模擬する。`createModalBody().renderStrikes(strikes)` は前打の位相と余韻を保ったまま次の接触で再励起できる。
- **過渡音（`transient.mjs`）**：0〜35 ms の接触圧力パルス・速度依存の広帯域バースト・非対称包絡・微細マルチインパクトを共振と独立に調整する。
- **非周期残差（`residual.mjs`）**：4帯域の時間変化スペクトル包絡、ポアソン分布の疎なマイクロイベントと密なフラクタル（1/f）ノイズの連続混合、多時間スケール変調で「単調なホワイトノイズ」に頼らない有機的質感を与える。`pipeline.mjs` の `bypass` で各層の効き目を単独比較できる。
