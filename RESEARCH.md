# Tone.js ゲーム音響の先行例調査

2026-12-14 時点。選定基準は、編集できるSE、作曲、ゲーム状態との同期、Tone.js、試聴と検査を一つの制作手順で通せるか。公開説明とソースを確認した範囲での比較であり、全製品の実行比較ではない。

## v0.1.0 選定時の結論

既存のブラウザゲームに音を加えるだけなら PlayableIntelligence の game-audio が最も近い。Tone.js によるゲーム用合成は Strata が近い。今回は汎用のコーディングエージェントから使え、Tone.js で音色と譜面を編集し、場面遷移と WAV まで試せる形を優先した。複数の資料を参照し、文章、数値、音色、楽曲、実装は独自に作成。既存のスキル本文・プリセット・音声は転載していない。

## 追加候補

|参照元|代替できる範囲と今回の判断|確認した表示|
|---|---|---|
|[game-creator / game-audio](https://github.com/PlayableIntelligence/game-creator/blob/main/skills/game-audio/SKILL.md)・[add-audio](https://github.com/PlayableIntelligence/game-creator/blob/main/skills/add-audio/SKILL.md)|Web Audio のSE・BGM統合。ゲームの状態から発火点を決め、実機試験へ進む構成を参考にした。Tone.js不要なら第一候補|game-audio のヘッダーに MIT|
|[plinkfx](https://github.com/maximilianfeix/plinkfx)|短納期で多数のゲームSEが必要なときに有力。試聴と書き出しを同じ画面にまとめる参考。音色は未同梱|コード MIT、音色は作者が CC0 と説明|
|[codex-game-music-skill](https://github.com/sora16bit/codex-game-music-skill)|シーン別の多トラック MIDI 制作。DAWへ渡すなら有力。こちらは拍とMIDI音高をJSに保持|MIT|
|[awesome-gamedev-agent-skills / adaptive music](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/main/skills/disciplines/audio-design/references/adaptive-music.md)|同時進行するステムの音量で編成を変える方式を採用。異なるテンポの曲間遷移は対象外|Apache-2.0|
|[agy-game-studio / procedural-music](https://github.com/danicat/agy-game-studio/blob/main/skills/procedural-music/SKILL.md)|FM・PSG風の曲を専用 DSL と MCP で作る場合に有力。今回の実行環境には追加しない|未確認|

## 指定候補

|参照元|今回の利用判断|確認した表示|
|---|---|---|
|[UI Sound Design Skill](https://github.com/dannyjpwilliams/ui-sound-design-skill)|操作の意味を時間・ピッチ・包絡へ落とす。参照音は簡易計測の手順を用意|MIT|
|[sfx-skill](https://github.com/owoevan-dev/sfx-skill)|レイヤー編集と差分制作。録音素材を使う本格的なフォーリー制作は元スキルも有力|MIT|
|[music-skill](https://github.com/owoevan-dev/music-skill)|編集可能な音符、編曲、ステム出力。サンプル楽器やマスタリングは今回含めない|MIT|
|[Tone.js Skill](https://github.com/plyght/tonejs-skill)|汎用APIの参照。バージョン依存箇所は固定版の公式ソースを優先|README に MIT|
|[Strata Audio Synth](https://strata.game/audio-synth/index/)・[npm](https://www.npmjs.com/package/@strata-game-library/audio-synth)|Tone.js を使うゲーム音響ライブラリ。リアルタイム合成や空間音響が主目的なら再検討。今回はロード中に合成|パッケージに MIT 表示|
|[make-sfx](https://github.com/Tuntii/make-sfx)|コードから音を作り他エンジンに渡す用途。MCP が必要な案件で検討|未確認|
|[Tone.js Presets](https://github.com/Tonejs/Presets)|楽器別の出発点。既存値の転載や較正済みとの扱いは避け、独自のパラメータを試験|未確認|

ライセンス欄は参照時に確認した範囲。外部音源や配下の全ファイルに一律に適用されるとは限らない。将来コードや素材を直接取り込む場合は対象版の条件と必要な表示を別途確認する。

## 実装の一次資料

- [Tone.js 15.1.22](https://github.com/Tonejs/Tone.js/releases/tag/15.1.22) と [Offline.ts](https://github.com/Tonejs/Tone.js/blob/15.1.22/Tone/core/context/Offline.ts) を参照。Offline のコールバック中はデフォルトコンテキストが切り替わるため、合成を直列化。
- [web-audio-engine](https://github.com/mohayonao/web-audio-engine) は開発時の検査に使用。ゲームの依存には含めない。

## v0.2.0 追加調査と取り込み

### plinkfx

[パッケージ](https://github.com/maximilianfeix/plinkfx/blob/main/package.json) は調査時点で0.3.0。[原作者の権利表示](https://github.com/maximilianfeix/plinkfx/blob/main/LICENSE-SOUNDS) に従い、音色と測定値はCC0、合成コードはMITとして別々に扱った。初版の「音色は未同梱」は v0.1.0 の記録。v0.2.0 では次の3ファイルを利用した。

|元ファイル|取得時のGit blob SHA|変更|
|---|---|---|
|[src/sounds.gen.ts](https://github.com/maximilianfeix/plinkfx/blob/main/src/sounds.gen.ts)|95e8c61b1e029dbf23124826627f29c6f02bb20a|303件の定義を音色名で検索できるオブジェクトへ変換|
|[library/catalog.gen.json](https://github.com/maximilianfeix/plinkfx/blob/main/library/catalog.gen.json)|a69a06aa5408d4a79c33f8865ba528229236abe8|分類、尺、スペクトル重心、最大LUFS、トゥルーピークを抽出|
|[src/core/synth.ts](https://github.com/maximilianfeix/plinkfx/blob/main/src/core/synth.ts)|634d18323849b8249b6150bebd398d2fb3b60cf3|型注釈を除いてブラウザ用ESモジュール化。MIT表示を先頭に収録|

足音12種類の例。下記は原作者による基準音の値。周波数はスペクトル重心であり、基音とは異なる。

|素材|秒|Hz|設計で区別する点|
|---|---:|---:|---|
|step-grass|0.24|3951|pink / pink / pink / crunch / brown|
|step-stone|0.24|2094|pink / noise / noise / brown|
|step-wood|0.22|960|pink / modal / noise / noise / brown|
|step-metal|0.69|2491|pink / modal / metal / noise|
|step-snow|0.17|3808|pink / crunch / pink|
|step-gravel|0.23|2538|pink / crunch / noise / noise / noise / noise / brown|
|step-water|0.15|3428|pink / noise / sine|
|step-sand|0.15|2560|pink / pink / noise|
|step-retro|0.04|5457|crunch|
|step-heavy|0.7|1007|pink / noise / noise / sine / noise / brown|
|step-carpet|0.15|1395|pink / noise / brown|
|step-mud|0.16|1096|pink / noise / sine|

### Tone.js Presets

[一覧](https://github.com/Tonejs/Presets/blob/master/scripts/PresetList.js) の5種24ファイルで音量包絡を調査。JSON自体の転載はしていない。例として [Kalimba](https://github.com/Tonejs/Presets/blob/master/instrument/FMSynth/Kalimba.json) は音量の減衰2秒に対して変調の減衰0.2秒。[Marimba](https://github.com/Tonejs/Presets/blob/master/instrument/Synth/Marimba.json) は立上り1 ms、減衰1.2秒、サステイン0。[DelicateWindPart](https://github.com/Tonejs/Presets/blob/master/instrument/Synth/DelicateWindPart.json) は立上り2秒。初期値をそのまま混ぜると発音の前後関係が変わる。デモの鍵盤は音量と変調の減衰を0.44秒と0.137秒に分離し、和音は0.18–0.31秒かけて立ち上げた。いずれも制作上の判断で物理的な実測値ではない。

### 位置と距離

[Three.js AudioListener](https://threejs.org/docs/pages/AudioListener.html) と [Web Audio PannerNode](https://developer.mozilla.org/en-US/docs/Web/API/PannerNode/distanceModel) を参照。UIと曲は固定し、ワールド内の単発音だけを空間化した。カメラの親の回転も含めてワールド座標で向きを渡す。

## v0.3.0 接触音の設計

- [接触様式と衝突音合成の研究](https://pmc.ncbi.nlm.nih.gov/articles/PMC3155581/) を参考に、有限時間の励起と複数の減衰モードを分離した。力は面積1の半正弦波、応答は各周波数の二次漸化式で計算。モードが60 dB減衰する時間から、標本ごとの減衰率を求めた。
- [Faust physmodels](https://faustlibraries.grame.fr/libs/physmodels/) と [STK ModalBar](https://github.com/thestk/stk/blob/master/src/ModalBar.cpp) にある打点・硬さの独立制御を参考にした。両者からのコードやモード表の移植はない。
- [材質知覚に対する大きさ・減衰の影響](https://brungio.github.io/BLG_SMC_2006_JASA.pdf) を踏まえ、材質と大きさ、減衰を個別に試せるようにした。最低周波数、比率、減衰、反発係数などは独自の試作値。形状解析で算出した定数や実測値ではない。
- 反発間隔は水平面・一定重力を仮定し、次の鉛直初速を v として 2v/9.81 秒。最大7回の再接触で打ち切る。排気や荷重移動は物理モデルの後に効果音として加えた。
- [Contact-Lab.html](Contact-Lab.html) は既存のMIT表示を含む合成器と、新規モデル、旧版衝突音、比較・書き出し処理をまとめた単体試聴版。変更後は npm run build:lab で再生成する。

## v0.4.0 楽器と演奏

- [Faust Physical Models](https://faustlibraries.grame.fr/libs/physmodels/) の弦と管の励起パラメータを参考に、低音弦では弾く位置とループ内の減衰、笛では息の強さとビブラートの入りを別に設定した。弦は分数遅延を含むKarplus–Strong型の合成と基音の混合。笛と弦リードは倍音・ノイズの合成で、管や弓の完全な物理モデルではない。
- [Magenta Groove MIDI Dataset](https://magenta.tensorflow.org/datasets/groove) のように、打点の時間差とベロシティを別に扱う設計。演奏データや学習済みモデルは同梱・利用していない。拍ごとの値はこの曲用に設定した。
- 比較は同一譜面で行い、音源差と奏法差が順に聞けるようにした。基準版の再現性は3ステムで確認した。強弱を含む演奏全体のRMSを揃えても知覚音量が完全に同じとは限らない。

## v0.5.0 作曲と編曲

[Codex Game Music Skill](https://github.com/sora16bit/codex-game-music-skill) の場面別の動機・演奏設計、[music-skill](https://github.com/owoevan-dev/music-skill) の編集可能な音符・区間・ステムという考え方を再確認した。音符やコードは転載していない。Glass Harbor の旧主題から16小節を新たに構成し、編曲ごとに同じ音符を異なる音色で鳴らす。対旋律を独立させ、同じ再生位置のまま有無を切り替えられる。

曲の新旧比較では旧曲を2回反復し、テンポが同じでも丸めで生じ得る1サンプルの長さの差を吸収する。譜面の検証は音域、開始、長さ、強さ、同一声部内の重複などが対象。音楽性の自動判定ではない。

## v0.5.0 後の制作メモ　Gemini Neon / DyadInTheFog

ユーザー提供のインタビューと [DITF sound.js](https://github.com/mizumori-bit/DyadInTheFog/blob/main/public/sound.js)・[songplayer.js](https://github.com/mizumori-bit/DyadInTheFog/blob/main/public/songplayer.js) を照合した。確認時の blob は順に f4e24a1978e7cb6e70d9d4168c1434133974aca2、84b1ed67fa12971aab260d51c3294ccb7d58093f。DITFの実装コードは転載していない。

- 着地音の MetalSynth は発音の処理時間についての記録。楽曲側のコメントは保持メモリについての記録。測定対象が違うため、シンセの一律禁止には使わない。現環境では再測定していない。
- 固定版の [Reverb.ts](https://github.com/Tonejs/Tone.js/blob/15.1.22/Tone/effect/Reverb.ts) と [Offline.ts](https://github.com/Tonejs/Tone.js/blob/15.1.22/Tone/core/context/Offline.ts) を確認。既定コンテキスト切替の注意は後者に適用する。
- 現行の合成済みバッファ、差分順送り、6声制限、同期再生を維持。v0.6の比較順は、残響の返りの帯域制限、直接音と残響の分離、世界音EQ、必要時のダッキング、最後に出力の保護。各段階で同じ場面を比較し、プリセット値を全曲へ自動適用しない。

## v0.10.0 物理ベース音響研究と定数管理の基準

今後の Procedural Audio Realism 拡張（過渡音・残差合成・機械音・流体・伝播）に向けて、一次資料と定数区分を整理した。

- **定数区分の厳格化（`assets/constants.mjs`）**：すべての定数に `MEASURED`（実測値）/ `THEORETICAL`（理論値）/ `DERIVED`（導出値）/ `EMPIRICAL`（経験的調整値）/ `ARTISTIC`（演出用設定値）を付与し、ゲーム用の調整値に実測値の権威を与えない。
- **優先研究対象**：
  - Example-Guided Physically Based Modal Sound Synthesis（実録音から共振・減衰の物理整合パラメータを導く枠組み）
  - Precomputed Acceleration Noise for Improved Rigid-Body Sound（剛体衝突直後の加速度ノイズ＝過渡音の物理モデル）
  - Sinusoidal + Residual（SMS）/ Stochastic Sound Synthesis（共振で表現しきれない非周期残差成分のモデル化）
  - Aeroacoustics / Minnaert 気泡共振（`f·R ≈ 3.26 Hz·m`）・Strouhal 渦鳴り（`St ≈ 0.20`）
  - ISO 9613-1 空気吸収減衰（20℃・50% RH 基準の周波数別 dB/100m）と Sabine 残響式（`0.161·V/A`）
- **実行時アーキテクチャ方針**：3D FDTD は実行時の計算負荷が大きいためオフライン研究・定数検証に留め、実行時は **9層共通パイプライン（`assets/pipeline.mjs`）** によるモーダル＋過渡音＋残差＋FDN 空間合成を採用する。HRTF はデータ容量ゼロで使える Web Audio 標準 `PannerNode({ panningModel: 'HRTF' })` を優先する。

## v0.13.1 文献定数の照合と流体・機械音モデル改訂

- **建築・屋外表面のオクターブ帯域別吸音率（ISO 354 / ASTM C423 準拠）**：コンクリート・レンガ・木床・薄合板・板ガラス・厚手カーペット・水面・新雪の 6 帯域（125〜4000 Hz）を `constants.mjs`（`surface.absorption.*` / `surfaceAbsorptionAtHz`）へ収録。
- **Andy Farnell『Designing Sound』（MIT Press）および Sound Design Toolkit（SDT）照合**：
  - **風・突風**：低 Q（0.95）で 1〜4 kHz を常時鳴らすとドライヤー／ブロワー音になるため、①低域の空気圧うねり（35〜145 Hz）＋②高 Q（5〜11）の細い共振フィルタによる 120〜760 Hz の緩やかなスイープへ改訂。
  - **炎**：30〜115 Hz の断続的な炎の揺らめき（Lapping）＋控えめな樹液ヒス（1.6〜4.8 kHz）＋べき乗則（Power-law）の振幅差を持つ 2.8〜8.8 kHz 高 Q 木繊維クラックルへ分離。
  - **波**：5.5〜8 秒の実海周期で低域水塊うねり → 砕け波ピーク → 引き波の泡立ち＆微小 Minnaert 気泡へ構成を刷新。

## v0.13.2 全流体・摩擦・崩落岩（粒状衝撃）の文献照合と調査ワークフローの標準化

v0.13.1 の実機試聴で「文献の周波数・Q・時間構造を参照してから合成すると劇的に品質が上がる」ことが確認されたため、未照合だった全流体・摩擦・崩落石（v0.11 ガラガラ音）へ拡張し、スキル手順にも「公開音響資料の調査ステップ」を組み込んだ。

- **粒状崩落・砂利（SDT `sdt.crumbling~` / 粒状衝撃音響）**：岩・砂利の崩落は 20〜250 Hz（大岩の重量打撃）・250 Hz〜4 kHz（乾いた石同士の噛み合いクラック）・4 kHz 以上（鉱物片チップ）の 3 帯域に分離。単発の高 Q モーダル打撃（ポコポコン音）を避け、低 Q（`0.9〜2.2`）の短時間 Hertz 接触クリック（0.3〜1.8 ms）をべき乗則サイズ分布でクラスター発火させ、下地に石同士の乾いた擦れ層を重ねる構造へ刷新（`residual.mjs` に `synthesizeGranularRubble` / `rubble_cascade` を追加）。
- **ジェット・排気（Tam 1996 / Viswanathan 2004）**：円形噴流の混合騒音ピーク `St ≈ 0.20` に基づき、Large-Scale Structures（LSS：120〜480 Hz の重低音うねり）と Fine-Scale Turbulence（FSS：1.2〜6.2 kHz の広帯域せん断）の 2 成分分離へ改訂。
- **雨・水滴・小川・気泡（Marshall & Palmer 1948 / Pumphrey & Crum / Leighton / SDT `sdt.fluidflow~`）**：雨粒は指数粒径分布（Marshall-Palmer `Lambda = 4.1 R^-0.21`）＋柔らかい遠景カーテン＋近景微細気泡へ。水滴は着水クリックから **12〜24 ms のクレーター崩壊遅延** を経て Minnaert 上昇チャープを鳴らす 2 段物理モデルへ。気泡・小川は高密度の浮力クラスターと柔らかな白波ノイズへ刷新。
- **風切り・渦鳴り（Andy Farnell *Designing Sound*）**：`whoosh` は通過前の低圧変位＋ドップラー広帯域＋通過後の細い後流渦の 3 層へ。`vortex` は純粋な正弦波合成をやめ、超高 Q（11〜15）バンドパスによる狭帯域乱流励起へ変更。
- **摩擦 4 種（Akay / Popp & Rudolph / SAE / SDT `sdt.scraping~` & `sdt.rolling~`）**：`creak` は正弦波を廃して 12〜85 Hz の Stick-slip 解放インパルス列で多モード胴共振を励起、`skid` は 1.1〜4.8 kHz のモード結合タイヤ鳴き＋アスファルト擦り裂き、`roll` は不要なスキール正弦波を除去して回転凹凸＋路面テクスチャ＋低域重量転がりへ刷新。

## v0.14.0 因果タイムラインと大規模現象・巨大機械の物理音響

- **雷鳴（Few 1969 / Ribner & Roy 1982）**：稲妻の屈曲経路（16〜28 セグメント）から距離差 `Δd / c` で到達する N 波（弱衝撃波）の畳み込みとして合成。近距離セグメントが鋭いクラックを作り、屈曲した遠距離枝が時間差で到達することで自然な「ゴロゴロ」ロールと 20〜125 Hz の支配帯域を生み、距離に応じた ISO 9613-1 空気吸収減衰を適用。
- **大規模爆発（Friedlander 衝撃波＋火球燃焼＋破片対比）**：衝撃フロントを Friedlander 圧力波形 `p(t) = (1 - t/t+) exp(-b t/t+)`（正圧→負圧吸引）でモデル化し、続く亜音速の火球乱流燃焼（35〜380 Hz）・遅延反射・微細瓦礫散乱を重ねる。
- **巨大構造・巨大機械のスケール感（Andy Farnell *Designing Sound*）**：単なるピッチダウン＋重低音追加に頼らず、①力の伝達時間差（予兆→接地→荷重移動→フレーム共振→サスペンション→外装パネルビビり→サーボ補正を `timeline.mjs` の負時刻＋因果強度伝播で記述）、②3帯域の対比（20〜95 Hz 地鳴り・95〜240 Hz 胴体衝撃・2〜9.5 kHz 砂利／鉄筋／金具の微細ディテール）、③空間反射と長い減衰を組み合わせた。
