# Tone.js ゲーム音響の先行例調査

2026-12-14 時点。選定基準は、編集できるSE、作曲、ゲーム状態との同期、Tone.js、試聴と検査を一つの制作手順で通せるか。公開説明とソースを確認した範囲での比較であり、全製品の実行比較ではない。

## 結論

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
