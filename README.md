# tonejs-skills　v0.14.0

Tone.js でゲーム用SEと場面に追従するBGMを制作するエージェント用スキル。動作や擬音から材質音を設計し、立体ステレオ空間と適正ラウドネスで16小節のBGMとSEを仕上げられます。APIキーと録音素材は不要です。

[スキル本体](skills/tonejs-game-audio/SKILL.md) ・ [先行例と出典](RESEARCH.md) ・ [音色選定](skills/tonejs-game-audio/references/palette.md) ・ [実装例](skills/tonejs-game-audio/references/integration.md)

## v0.14.0　因果イベントタイムラインと大規模現象・巨大機械の合成

複雑な物理現象を「時間差・複数構造の振動・長い減衰・小さな二次音との対比」で再現するため、因果タイムライン基盤と10種の大型音響モデルを追加しました。

- **因果イベントタイムライン**（[timeline.mjs](skills/tonejs-game-audio/assets/timeline.mjs)）：負時刻の予兆（例：`at: -0.26` モーター減速 → `at: -0.09` サーボ制動 → `at: 0.00` 接地衝撃）の自動オフセット正規化（`anchorOffsetSec` 返却）と、`from` / `transfer` / `propagate` による上流イベントから下流イベントへの強度・状態伝播に対応。`inspect: true` で各イベントの発火時刻・伝播強度・ピークをトレースできます。
- **大規模現象・巨大機械合成**（[scale.mjs](skills/tonejs-game-audio/assets/scale.mjs)）：全10種（`mech_landing` / `mech_footstep` / `heavy_drop` / `building_collapse` / `rockslide` / `thunder` / `earth_rumble` / `large_explosion` / `giant_flyby` / `large_engine_cycle`）。
  - **雷鳴**：Few (1969) / Ribner & Roy (1982) の屈曲稲妻経路（20〜27 セグメント）による N 波畳み込み＋ISO 9613-1 距離空気吸収。
  - **大規模爆発**：Friedlander 衝撃波（正圧→負圧吸引）＋火球燃焼＋地形スラップバック反射＋飛散瓦礫の対比。
  - **巨大機械着地・建造物崩壊**：`timeline.mjs` 上で予兆・地鳴り・フレーム共振・油圧サスペンション・外装パネルビビり・砂利散乱を因果連携。

## v0.13.2　全流体・摩擦・崩落岩の文献照合刷新＆公開音響資料の調査手順をスキル標準化

`v0.13.1` の試聴で文献ベースの定数参照が劇的な品質向上をもたらしたため、未照合だった全流体・摩擦・崩落岩（v0.11 ガラガラ音）へ全面展開し、スキル本文にも調査ワークフローを組み込みました。

- **粒状崩落・乾いた岩ガラガラ合成**（[residual.mjs](skills/tonejs-game-audio/assets/residual.mjs) `synthesizeGranularRubble`）：SDT `sdt.crumbling~`・粒状衝撃音響に基づき、高 Q の音程打撃（ポコポコン音）を廃止。20〜250 Hz（大岩打撃）・250 Hz〜4 kHz（低 Q 0.9〜2.2 の乾いた石噛み合いクラック＆連続擦れ層）・4 kHz 以上（砂利チップ）をべき乗則サイズ分布＋重力バウンドクラスターで合成します。
- **残り全7種の流体音を文献準拠へ刷新**（[fluid.mjs](skills/tonejs-game-audio/assets/fluid.mjs)）：`jet`（Tam/Viswanathan LSS `St≈0.20` + FSS 2成分）、`whoosh`（通過前低圧変位＋ドップラー広帯域＋後流渦）、`vortex`（純サイン廃止・超高 Q 乱流励起）、`droplet`（Pumphrey & Crum / Leighton の 16 ms クレーター崩壊遅延→Minnaert 気泡）、`bubbles`（浮力クラスター）、`water_flow`（柔らかなピンク滝床＋高密度微細気泡）、`rain`（Marshall-Palmer 指数粒径分布）。
- **摩擦4種の文献準拠刷新**（[friction.mjs](skills/tonejs-game-audio/assets/friction.mjs)）：`creak` は正弦波を廃し Stick-slip 解放インパルス列で 2 モード胴共振を励起、`skid` はモード結合スキール（1.1〜4.8 kHz）＋アスファルト擦り裂き、`roll` は不要なスキール漏れを完全除去して回転凹凸＋低域転がりへ。
- **公開音響資料の調査ワークフロー標準化**（[SKILL.md](skills/tonejs-game-audio/SKILL.md) / [sfx.md](skills/tonejs-game-audio/references/sfx.md) / [reference.md](skills/tonejs-game-audio/references/reference.md) / [constants.mjs](skills/tonejs-game-audio/assets/constants.mjs)）：`constants.mjs` に未収録の音現象を作る際、参照音解析だけでなく「ネット上の公開音響資料・規格・論文から周波数帯・Q値・遅延・統計分布を調べて定数化してから合成する」ルートを明文化しました。

## v0.13.1　公開音響定数の拡充・機械音のノイズ解消・風/炎/波の再設計

実機試聴フィードバックと公開音響資料（ISO 354 / ASTM C423 吸音率、Andy Farnell *Designing Sound*、Sound Design Toolkit）を反映しました。

- **公開音響定数の拡充**（[constants.mjs](skills/tonejs-game-audio/assets/constants.mjs) / [RESEARCH.md](RESEARCH.md)）：8 材質（平滑コンクリート・煉瓦・木床・合板・ガラス・厚手カーペット・水面・新雪）の 125〜4000 Hz オクターブ帯域吸音率と補間関数 `surfaceAbsorptionAtHz()`、および風共振帯域・Q 値・炎ラッピング／クラックル帯域・波周期・べき乗則破砕指数を追加。
- **風・突風・炎・波の再設計**（[fluid.mjs](skills/tonejs-game-audio/assets/fluid.mjs)）：`wind` / `gust` はブロワー／ドライヤー感の原因だった常時 1〜4 kHz ノイズを廃し、35〜145 Hz の気圧バフェッティング＋120〜760 Hz の高 Q（5.8/8.8）デュアル共振うなり＋突風ピーク時のみの微かな葉擦れへ刷新。`fire` は 30〜115 Hz の間欠炎ラッピング＋べき乗則振幅分布の高 Q 木材パチパチ音へ、`waves` は 5.5〜7.5 秒の実スケール周期（うねり→砕波→引き波の泡＋微細 Minnaert 気泡）へ刷新。
- **機械音のザザ音・スパイク対策**（[mechanical.mjs](skills/tonejs-game-audio/assets/mechanical.mjs)）：油圧キャビテーションおよびラチェット／構造ガタつきインパルスを帯域制限し、ソフト飽和ドライブを抑えてクリップ感を解消。

## v0.13.0　2材質ペア摩擦（Stick-slip）と流体・自然環境音

- **高度摩擦・2材質接触**（[friction.mjs](skills/tonejs-game-audio/assets/friction.mjs)）：8 材質から物体×接触面のペアを指定し、4 動作（`slide` / `creak` / `roll` / `skid`）を合成。Stick-slip リラクゼーション発振、表面粗さ、接触圧力、転がりの微小跳ね返りを再現します。
- **流体・自然環境音**（[fluid.mjs](skills/tonejs-game-audio/assets/fluid.mjs)）：11 種（`wind` / `gust` / `whoosh` / `jet` / `vortex` / `fire` / `water_flow` / `droplet` / `bubbles` / `waves` / `rain`）。多時間スケール渦変調、Strouhal 渦鳴り、Minnaert 気泡共振＋上昇ピッチチャープ、確率的な火の粉パチパチ音・雨粒を備えます。

## v0.12.0　機械音・回転体・駆動系の連続合成

回転数・負荷・トルク・加減速・クリアランス・摩耗を途切れなく連続追従する機械音モジュールを追加しました。

- **連続機械音エンジン**（[mechanical.mjs](skills/tonejs-game-audio/assets/mechanical.mjs)）：9 機構（`motor` / `servo` / `gear` / `bearing` / `hydraulic` / `pneumatic` / `ratchet` / `turbine` / `structure`）。サンプル単位のパラメータースムージングと連続位相積分により、`rpm` や `load` の急変時にもクリックや音切れが発生しません。事前合成（`synthesizeMechanical` ＋時間カーブ）とリアルタイム合成の両方に対応。
- **AudioWorklet ラッパー＆設計ガイド**（[mechanical-worklet.mjs](skills/tonejs-game-audio/assets/mechanical-worklet.mjs) / [mechanical.md](skills/tonejs-game-audio/references/mechanical.md)）：Tone.js コンテキスト上の `AudioWorkletNode` へ接続して低遅延・低負荷の連続駆動が可能。

## v0.11.1　聴感フィードバック反映（残差のガラス響き除去・過渡音の硬さ依存調整）

実機試聴で確認された 2 つの違和感を修正しました。
- [residual.mjs](skills/tonejs-game-audio/assets/residual.mjs)：疎なマイクロイベントの正弦波成分（3〜8 kHz のガラス／クリスタル割れに聴こえる響き）を廃止し、非周期の帯域制限ノイズ粒へ刷新。4帯域の Q 値と基準レベルも共振を邪魔しない自然な表面質感へ調整。
- [transient.mjs](skills/tonejs-game-audio/assets/transient.mjs)：高域クラック量を `hardness^3` で厳密制御し、木材や重い扉などで銃声のような広帯域スナップが混ざる現象を解消。

## v0.11.0　過渡音・非周期残差・2体結合モーダル合成

「整っているが合成音っぽい」壁を超えるため、立ち上がり・非周期成分・物理共振の3大コアを新規実装しました。いずれも `pipeline.mjs` の9層アーキテクチャへ直接接続でき、層単位でのバイパス比較が可能です。

- **過渡音合成**（[transient.mjs](skills/tonejs-game-audio/assets/transient.mjs)）：接触速度・硬さ・粗さから非対称接触パルス、局所加速度バースト、高域の急速減衰、サブミリ秒の多段マイクロインパクトを生成。
- **プロシージャル残差合成**（[residual.mjs](skills/tonejs-game-audio/assets/residual.mjs)）：4帯域の時間変化スペクトル包絡、ポアソン分布の疎なマイクロイベントと密な 1/f フラクタルノイズの連続混合、3時間スケール変調、微小ピッチドリフト（5プリセット：`stone_grit` / `metallic_shimmer` / `wood_creak` / `air_turbulence` / `debris_settle`）。
- **高度モーダル合成**（[modal.mjs](skills/tonejs-game-audio/assets/modal.mjs)）：`constants.mjs` の物性定数と形状・寸法・境界条件（自由端/固定端/単純支持）から固有振動・モード別減衰・放射効率を導出。**振動残留中の再接触**と**打撃側×被接触側の2体結合共振（`coupledCollision`）**に対応。

## v0.10.0　調整済み音響定数ライブラリ・9層共通アーキテクチャ・容量ベンチマーク

Procedural Audio Realism に向けた共通基盤を追加しました。

- **構造化音響定数ライブラリ**（[constants.mjs](skills/tonejs-game-audio/assets/constants.mjs)）：空気吸収（ISO 9613-1）・音速・材質内部損失・Euler-Bernoulli 梁モード比・摩擦係数・Minnaert 気泡定数・Strouhal 数・Sabine 残響・空間 RT60・心理音響帯域を `MEASURED / THEORETICAL / DERIVED / EMPIRICAL / ARTISTIC` の5区分付きで収録。`barModeFreqs` / `airAbsorptionDbPer100m` / `sabineRt60` / `minnaertFreqHz` を提供します。
- **9層共通パイプライン**（[pipeline.mjs](skills/tonejs-game-audio/assets/pipeline.mjs)）：`Excitation → Resonator → Transient → Residual → Structure → Radiation → Propagation → Perception → Mixing` を疎結合に組み合わせ、必要な層だけ実行・バイパス・単層抽出・層ごとの計測（`inspect: true`）ができます。
- **配布容量＆生成負荷ベンチマーク**（[bench.mjs](bench.mjs) / `npm run bench`）：コアモジュールの raw / gzip 容量、レシピ単体バイト数、初回生成時間、PCM 展開メモリ、WAV / 96 kbps OGG 比較を自動計測します。

## v0.9.1　`finalizeStereoSe` 短音不具合修正と動的処理モード

- [stereo.mjs](skills/tonejs-game-audio/assets/stereo.mjs) の `finalizeStereoSe()` で 45 ms 未満の入力長を超過していた不具合を修正し、非破壊処理・異常値（NaN/Infinity/空/左右長不一致）検査・端点の確実なゼロ収束を実装しました。
- 入力強弱を保持する正規化無効モード（`normalize: false` / `mode: 'raw'`）と、入力音量に応じてソフト飽和する動的処理モード（`mode: 'dynamic'`）を追加しました。
- [test.mjs](test.mjs) に 1〜45 ms 短音回帰試験・1〜4 サンプル境界試験・異常値試験・動的モード試験を追加し、`npm test` 全通過を確認済みです。

## v0.9.0　Stereo Depth, Loudness & Role Separation

既存の v0.1〜v0.8 互換を維持しつつ、別ジャンル（RPGフィールド・アクション等）の検証から得た「立体感・音圧・音色分離・リズム安定化」の共通プリミティブと実戦指針を追加しました。

- **汎用ステレオ DSP＆楽器プリミティブ**（[stereo.mjs](skills/tonejs-game-audio/assets/stereo.mjs)）：プリディレイ＋2段 Allpass 拡散＋4×4 Hadamard 変調 FDN リバーブ、定電力パン・L→R空間掃引（`mixPanSweep`）、高域 Air シェルフ＆低域モノ化（`shapeStereoTone`）、適正音圧仕上げ（`finalizeStereoSe`）、役割分離した 6 種の動的フィルタ楽器（`synthVoiceStereo`：`heroic` / `brass` / `strings` / `woodwind` / `celesta` / ベルベット `pad`）、群遅延補正＆発振防止済み `pluckHarp`。
- **リファレンス強化**：3層空間配置と適正ラウドネス（[mixing.md](skills/tonejs-game-audio/references/mixing.md)）、3フェーズ構成と物理音/音楽的SEの使い分け（[sfx.md](skills/tonejs-game-audio/references/sfx.md)）、パッドと対旋律の音色分離・アタック目安・Karplus-Strong の発振回避（[performance.md](skills/tonejs-game-audio/references/performance.md)）、テンポつっかえ防止とスラッシュコードのベース規則（[composition.md](skills/tonejs-game-audio/references/composition.md) / [music.md](skills/tonejs-game-audio/references/music.md)）、パート別 ON/OFF＋ソロ切替での切り分け手順（[production.md](skills/tonejs-game-audio/references/production.md)）。

## v0.8.0　Material Lab

参照音なしで10種類の材質を叩く、落とす、擦る。大きさ・強さ・制振・打点を調整し、4連打と音量を合わせた比較で確かめます。合成には演出用に調整した値を使います。

|試聴ファイル|収録順|
|---|---|
|[打音 12.5秒](examples/Materials-tap-v08.wav)|薄い鋼板 → 厚い鋳鉄 → アルミ → 真鍮 → ガラス → 陶器 → 木箱 → 石 → 硬質樹脂 → ゴム|
|[落下 7秒](examples/Materials-drop-v08.wav)|ガラス → 木箱 → 硬質樹脂 → ゴム|
|[摩擦 5.5秒](examples/Materials-slide-v08.wav)|薄い鋼板 → 木箱 → 石 → ガラス → ゴム|

- **手軽に試す**　[Material-Lab.html](skills/tonejs-game-audio/assets/Material-Lab.html) をダウンロードして開きます。通信やインストールは不要です。WAVと設定JSONを保存できます。
- **BGMと合わせる**　初回は `npm install`、起動は `npm start`。[メイン画面](http://127.0.0.1:4173/) で「音源を準備」→「戦闘」→「効果音と距離」の「材質音」で試します。従来の衝突・着地音も残しています。
- **ゲームに組み込む**　[材質別の設計と組み込み例](skills/tonejs-game-audio/references/materials.md) を参照。SE単体なら [materials.mjs](skills/tonejs-game-audio/assets/materials.mjs) を使えます。
- **再生成**　`npm run build:materials` で materials.template.html と合成コードから単体HTMLと3本のWAVを生成します。テストは `npm test`。

## v0.7.0　Small Metals

**参照音は任意です。** 「鍵の束が軽く鳴る」「ケースの金具が短く閉まる」といった説明だけで制作を始められます。既存の曲とゲーム再生の既定値は維持しました。

[短い2音の新旧比較 WAV](examples/Break-AB-v07.wav)　0秒から旧版、1.2秒から新版、2.5秒から新版と従来の衝撃音。短音2つを含む1秒の区間でRMSを合わせています。比較対象は前回の合成版です。プロジェクト直下で `node build-break.mjs` を実行すると再生成できます。

1. 初回は `npm install`。更新時はサーバーを止めて `npm start` を実行し、[Small Metals](http://127.0.0.1:4173/detail) を開きます。
2. 金具・鍵の束・ケースを単音と4連打で聴き、接触間隔、響きの長さ、音高、擦れを調整します。WAVと設定JSONを保存できます。
3. 比較素材がある場合だけ、下の解析欄を開きます。音声や対応MP4から区間を選び、原音と試作を比較できます。旧 Reference.json は元の時間刻みで解析し、初期値の推定に使えます。旧JSONには原音がないため比較再生は音声入力時のみです。

[言葉から音を作る](skills/tonejs-game-audio/references/sfx.md) ・ [任意の参照解析](skills/tonejs-game-audio/references/reference.md) ・ [接触音の合成コード](skills/tonejs-game-audio/assets/metal.mjs)

## v0.6.0　Glass Harbor / 空間とミックス

[戦闘＋SEを聴き比べる](examples/Scene-AB-v06.wav)　約17秒。ダッシュ、着地、決定、衝突、駆動、獲得を同じタイミングで鳴らします。約8.9秒から格納庫に切り替わります。

[戦闘曲だけを聴き比べる](examples/Battle-AB-v06.wav)　約9秒。約4.6秒から主旋律と伴奏の左右の位置、音が消えるまでの広がりに注目してください。

試聴用は22.05 kHzステレオ。前半はv0.5、後半はv0.6。元の比較区間で左右共通のゲインを使いRMSを合わせ、端をフェードしています。

1. 既存のサーバーを停止し、更新後に `npm start`。初回は先に `npm install` を実行します。
2. [試聴画面](http://127.0.0.1:4173/) で「音源を準備」→「同期比較を開始」。AとBを切り替えます。
3. 格納庫・屋外・機内を選び、もう一度比較します。通常再生では「戦闘」を押してから「大型機の着地」を鳴らし、BGMの下がり方を確認できます。

**既定の変更**　prepare の composed は格納庫のステレオBGMとモノラルSEを返します。第7引数に dry を渡すとv0.5の原音に戻ります。書き出しは44.1 kHz PCM16。曲はステレオ、個別素材は元のチャンネル数です。[実装と調整方法](skills/tonejs-game-audio/references/mixing.md)

**オフライン検証**　3編曲×3空間で両チャンネルのピーク、端点差、長さを検査。港・格納庫の2周＋1秒で6音を同時再生し、7音目を抑制。サンプルピーク0.2724、最終1秒のRMS 0.0324。Web Audioのオフライン実装による結果です。実機での長時間再生は未検証です。

## SE の制作と比較試聴

[制作シートと長時間動作のチェック](skills/tonejs-game-audio/references/production.md) ・ [Listening Lab 単体HTML](skills/tonejs-game-audio/assets/Listening-Lab.html)

HTMLをダウンロードして開き、SEと任意のBGMを選択します。単音・6回連打・曲との同時再生を試し、原音と飽和＋ローパスの加工音を比較できます。音源は端末内で処理します。試聴専用で、既存の曲やゲームの再生設定は変更しません。

## v0.5.0　Glass Harbor / Second Tide

|試聴用WAV|聴きどころ|
|---|---|
|[港の夜景 全16小節](examples/Second-Tide-v05.wav)　34秒|0秒で主題、8.6秒で変奏、17.1秒で展開、25.7秒で回帰。戦闘編成で1周|
|[5～8小節の新旧比較](examples/Variation-AB-v05.wav)　17秒|v0.4 → v0.5。音量の目安を揃え、同じ楽器・同じテンポで比較|
|[笛と弦の展開部](examples/Bridge-v05.wav)　18秒|石造りの回廊 → 夜間高速線。9～12小節を2通りの編成で演奏|

試聴用は22.05 kHzモノラル、デモの書き出しは44.1 kHz。依存追加はありません。起動中のサーバーは一度停止し、更新後に `npm start` で起動します。

[試聴ページ](http://127.0.0.1:4173) の「音源を準備」から「探索」か「戦闘」を選びます。「展開」ボタンで9小節目へ移動。「対旋律」のチェックを外すと、主旋律に返事をしていた音が消えます。通常再生中に現在の小節と和音名が表示されます。「新旧の戦闘曲を比較」では、旧版の8小節を2周、新版の16小節を1周として同期再生します。書き出しの answer は対旋律単独、no-answer は対旋律なしです。

[作曲ガイドと独自譜面の例](skills/tonejs-game-audio/references/composition.md) ・ [編集可能な16小節の譜面](skills/tonejs-game-audio/assets/composition.mjs)

**互換性**　prepare の既定は composed に変わりました。旧版を使うときは第5引数に played を指定してください。既定の4トラックは bed、signal、answer、drive。独自譜面は第6引数で渡し、曲の小節数は bank.bars から取得します。

**検証**　3編曲とも新譜の4ステムは同じ長さで、旧譜の各3ステムはv0.4とサンプル単位で一致。港の戦闘曲を約69.57秒間（2周＋1秒）再生し、開始時に6音を同時に鳴らして7音目を抑制しました。サンプルピークは0.2664、最後の1秒のRMSは0.0302。Tone.js 15.1.22 と web-audio-engine での測定です。テストコードと画面操作は模擬環境で確認し、実機ブラウザでの動作と出力遅延は未検証です。

## v0.4.0　同じ曲で音色と奏法を聴き分ける

- [港の夜景 A / B / C 比較](examples/Harbor-ABC-v04.wav)　約14秒。最初の2小節を同じ112 BPMで3回演奏します。A はv0.3のFM鍵盤、B はエレピと弾弦ベース、C はBに音の強弱・長短・リズムの変化を加えた版です。比較区間のRMSを揃えています。
- [3編曲と大型機の着地](examples/Landing-v04.wav)　約14秒。エレピ → 笛 → 弦リードの順。各編曲の冒頭2小節を取り出し、2小節目に同じ着地音を重ねています。比較用の2ファイルは22.05 kHzモノラル。デモの書き出しは44.1 kHzです。

[試聴ページ](http://127.0.0.1:4173) の「音源を準備」→「3版を同期再生」を押し、A・B・Cを選ぶと、同じ再生位置で切り替わります。旋律やリズムだけでの比較、2・6小節目への着地音の追加もできます。この3版の比較は旧譜専用です。通常再生と保存には新譜を使います。3版を合成する初回は時間がかかります。ゲーム中に比較用の3版を常駐させる必要はありません。

[演奏表現の作り方](skills/tonejs-game-audio/references/performance.md) ・ [楽器と演奏パラメータ](skills/tonejs-game-audio/assets/performance.mjs)

## v0.3.0　材質と着地

**[Contact-Lab.html](Contact-Lab.html)** を GitHub の Download raw file で保存し、ブラウザで開くと単体で動きます。npm もサーバーも不要です。通常デモからは [Contact Lab](http://127.0.0.1:4173/Contact-Lab.html) へ移動できます。

[約10秒の比較用WAV](examples/Contact-v03.wav) には、v0.2の衝突 → v0.3の鋼板 → 木箱 → 石床 → ガラス → ゴム → ゴムの跳ね返り → 大型機の着地を収録。先頭2音だけRMSを合わせています。

- 同じ打点と速度で材質を選び、余韻と打音の差を確認してください。「大型機の着地」では床と機体の音が別に鳴ります。動作切替時は推奨設定に戻ります。
- サイズ、接触速度、硬さ、打点、制振を変更可能。A/B の A は常に v0.2 の衝突、B は現在の設定。4差分の試聴、WAV保存、設定表示に対応します。
- [組み込み方とモデルの限界](skills/tonejs-game-audio/references/contact.md) ・ [合成コード](skills/tonejs-game-audio/assets/contact.mjs)。実際の物性値は使用していません。
- 開発時のソフトウェア試験で5材質 × 3動作 × 4差分と、速度・硬さ・サイズの両端を組み合わせた30例を確認。戦闘曲に着地・駆動を含む6音を重ねた36秒のピークは0.2664。単体ページは初期化と操作を模擬環境で確認。実機の聴感・表示は未確認です。

## 旧版の比較用WAV

[効果音 A/B](examples/Effects-AB.wav) は決定、足音、ダッシュ、衝突をそれぞれ前版 → 新版の順に収録。[戦闘曲 A/B](examples/Glass-Harbor-AB.wav) は最初の4小節を前版 → 新版の順に収録。どちらも試聴用の22.05 kHzモノラル。原寸はデモで44.1 kHzで書き出せます。

## 聴き比べる

Node.js 22 を想定。初回はリポジトリ直下で `npm install`。旧版のサーバーを使っていたら Ctrl+C で終了し、更新後に起動します。v0.1.0からの依存追加はありません。

```sh
npm test
npm start
```

[試聴ページ](http://127.0.0.1:4173) で「音源を準備」を押します。初回比較時には前版の合成も行います。以下の「初版と聴き比べる」はv0.1用で、上記の3版比較とは別の機能です。

1. **衝突・ダッシュ** を「比較再生」。通常デモの A は v0.1、B はv0.4相当。接触から金属音が残る時間、空気音の奥で駆動音が上がる瞬間を比べてください。
2. **戦闘BGM** で「比較再生」を押し、A / B を切り替えます。両方とも Glass Harbor の同じ8小節を112 BPMで同期再生。RMSを合わせるのは比較時のみです。知覚音量の完全一致を保証する処理ではありません。
3. **編曲** では「港の夜景」「石造りの回廊」「夜間高速線」を切り替えて探索か戦闘を押します。編曲を変えると再準備します。探索と戦闘の切替は小節に合わせて1拍で遷移します。
4. **足元** で石、金属、砂など12種類を選び、左右や距離も変えてみてください。UI音は中央のままです。
5. **音色カタログ** では22分類303音を各4パターンで試聴できます。試聴中は音量を下げています。保存するWAVは原音のレベルです。音色定義も画面で参照できます。

## 別のゲームで使う

[skills/tonejs-game-audio](skills/tonejs-game-audio) フォルダを対象プロジェクトの `.agents/skills/tonejs-game-audio` に配置するか、エージェントに SKILL.md のパスを指定します。試聴ページはリポジトリ側の開発用です。

> $tonejs-game-audio を使って、港の倉庫で石と鉄板を踏み分ける足音を作ってください。大型の脚が接地して少し遅れて荷重がかかる感じに。探索から戦闘に移っても主題を維持し、操作音が埋もれないか比較してください。

|編集対象|ファイル|
|---|---|
|現行の主題・和声・対旋律・各小節の強さ|[composition.mjs](skills/tonejs-game-audio/assets/composition.mjs)|
|10種類・計25音のゲーム用SE|[foley.mjs](skills/tonejs-game-audio/assets/foley.mjs)|
|楽器の配置、低音、和音、打楽器、空間の響き|[arrange.mjs](skills/tonejs-game-audio/assets/arrange.mjs)|
|共通譜面と前版の合成|[score.mjs](skills/tonejs-game-audio/assets/score.mjs)|
|再生、同時発音、場面遷移|[game.mjs](skills/tonejs-game-audio/assets/game.mjs)|
|単発音の3D定位、Three.jsカメラとの連携|[space.mjs](skills/tonejs-game-audio/assets/space.mjs)|

## v0.4.0 検証記録

- 旧版の港の3ステムはソフトウェアレンダリングでv0.3とサンプル単位で一致。新音源の3編曲×2モードで非数、無音、端点差、ステム長、ピークを検査。70・112・170 BPMの発音計画でも26音の音程・譜面上の位置を保持。
- 36秒試験は戦闘BGMに6音を重ねて7音目を抑制。サンプルピーク0.2664、最後の1秒のRMS 0.02078。Tone.js 15.1.22 と web-audio-engine による開発時の値です。
- テスト本体と画面切替をJavaScriptの模擬環境で確認しました。実ブラウザの操作、出力遅延、負荷、自動スキル選択は未確認です。

## v0.2.0 時点の検証記録

- `npm test` は再生管理、差分、再現性、音量合わせ、WAV、座標の受け渡しを検査。`npm run audit:audio` は全1,212通りを合成し、無音、非数、ピーク、基準音の尺を検査します。
- 開発時は JavaScript 実行環境でテスト本体と同等の検査を実施。1,212音の最大サンプルピークは0.87155。基準音の尺と原作者の丸め済み秒数の最大差は4.99 ms。原作者のLUFSやdBTPは再測定していません。
- Tone.js 15.1.22 と web-audio-engine で3編曲の各8小節の旋律を確認。標準曲の36秒試験は戦闘開始時に6音を重ねて7音目を抑制。ピーク0.2210、最後の1秒のRMS 0.02348。試聴画面でも負荷試験を実行できます。
- 開発用レンダリングで旧版と新版の音を比較しました。実機ブラウザでの操作、実際のカメラ追従、出力遅延、自動スキル選択は未検証。別環境では波形やレベルに差が出る可能性があります。

[plinkfx](https://github.com/maximilianfeix/plinkfx) の音色・カタログは CC0、合成器は MIT。合成器の著作権表示と許諾文は [synth.mjs](skills/tonejs-game-audio/assets/synth.mjs) 内に保存しています。
