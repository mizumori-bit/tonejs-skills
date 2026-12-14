# tonejs-skills　v0.3.0

Tone.js でゲーム用SEと場面に追従するBGMを制作するエージェント用スキル。前版と同じ主題・操作を使い、音色や編曲の変更を試聴できます。APIキーと録音素材は不要です。

[スキル本体](skills/tonejs-game-audio/SKILL.md) ・ [先行例と出典](RESEARCH.md) ・ [音色選定](skills/tonejs-game-audio/references/palette.md) ・ [実装例](skills/tonejs-game-audio/references/integration.md)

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

[試聴ページ](http://127.0.0.1:4173) で「音源を準備」を押します。初回比較時には前版の合成も行います。

1. **衝突・ダッシュ** を「比較再生」。通常デモの A は v0.1、B は現行版。接触から金属音が残る時間、空気音の奥で駆動音が上がる瞬間を比べてください。
2. **戦闘BGM** で「比較再生」を押し、A / B を切り替えます。両方とも Glass Harbor の同じ8小節を112 BPMで同期再生。RMSを合わせるのは比較時のみです。知覚音量の完全一致を保証する処理ではありません。
3. **編曲** では「港の夜景」「石造りの回廊」「夜間高速線」を切り替えて探索か戦闘を押します。編曲を変えると再準備します。探索と戦闘の切替は小節に合わせて1拍で遷移します。
4. **足元** で石、金属、砂など12種類を選び、左右や距離も変えてみてください。UI音は中央のままです。
5. **音色カタログ** では22分類303音を各4パターンで試聴できます。試聴中は音量を下げています。保存するWAVは原音のレベルです。音色定義も画面で参照できます。

## 別のゲームで使う

[skills/tonejs-game-audio](skills/tonejs-game-audio) フォルダを対象プロジェクトの `.agents/skills/tonejs-game-audio` に配置するか、エージェントに SKILL.md のパスを指定します。試聴ページはリポジトリ側の開発用です。

> $tonejs-game-audio を使って、港の倉庫で石と鉄板を踏み分ける足音を作ってください。大型の脚が接地して少し遅れて荷重がかかる感じに。探索から戦闘に移っても主題を維持し、操作音が埋もれないか比較してください。

|編集対象|ファイル|
|---|---|
|10種類・計25音のゲーム用SE|[foley.mjs](skills/tonejs-game-audio/assets/foley.mjs)|
|FM鍵盤、低音、和音、打楽器、空間の響き|[arrange.mjs](skills/tonejs-game-audio/assets/arrange.mjs)|
|共通譜面と前版の合成|[score.mjs](skills/tonejs-game-audio/assets/score.mjs)|
|再生、同時発音、場面遷移|[game.mjs](skills/tonejs-game-audio/assets/game.mjs)|
|単発音の3D定位、Three.jsカメラとの連携|[space.mjs](skills/tonejs-game-audio/assets/space.mjs)|

## v0.2.0 時点の検証記録

- `npm test` は再生管理、差分、再現性、音量合わせ、WAV、座標の受け渡しを検査。`npm run audit:audio` は全1,212通りを合成し、無音、非数、ピーク、基準音の尺を検査します。
- 開発時は JavaScript 実行環境でテスト本体と同等の検査を実施。1,212音の最大サンプルピークは0.87155。基準音の尺と原作者の丸め済み秒数の最大差は4.99 ms。原作者のLUFSやdBTPは再測定していません。
- Tone.js 15.1.22 と web-audio-engine で3編曲の各8小節の旋律を確認。標準曲の36秒試験は戦闘開始時に6音を重ねて7音目を抑制。ピーク0.2210、最後の1秒のRMS 0.02348。試聴画面でも負荷試験を実行できます。
- 開発用レンダリングで旧版と新版の音を比較しました。実機ブラウザでの操作、実際のカメラ追従、出力遅延、自動スキル選択は未検証。別環境では波形やレベルに差が出る可能性があります。

[plinkfx](https://github.com/maximilianfeix/plinkfx) の音色・カタログは CC0、合成器は MIT。合成器の著作権表示と許諾文は [synth.mjs](skills/tonejs-game-audio/assets/synth.mjs) 内に保存しています。
