# 3d-action-game（仮題）

3D の世界を歩き、モンスターを自分の手で動かして戦う、完全オリジナルのモンスター収集アクション RPG（個人制作）。
前作 [Samplegame](https://github.com/dolphin23-jp/Samplegame)（2D のコマンドバトル）の世界と仕組みを受け継ぐ。

- 遊ぶ環境: iPad・iPhone（Safari、横持ち。GitHub Pages / PWA）
- いまの段階: **P1 縦切り**（町 1・フィールド 1・ヌシ 1・試練 1 を 通しで 遊べる。物語と 文書は まだ）
- 設計書: [docs/DESIGN.md](docs/DESIGN.md)（進み具合と、実機で見てほしいことは §12）
- アートの作り方（Claude と Antigravity の分業）: [docs/ART_PIPELINE.md](docs/ART_PIPELINE.md)、共通ルール [AGENTS.md](AGENTS.md)

## 遊ぶ

`main` に入ると GitHub Pages に配信される：<https://dolphin23-jp.github.io/3d-action-game/>
（検索よけの `noindex` 付き。モデルの一覧は `gallery.html`、またはメニューの「モデルの 一覧」）

| | タッチ | キーボード | ゲームパッド |
|---|---|---|---|
| 移動 | 画面の左がわ | W A S D | 左スティック |
| カメラ | 画面の右がわをなぞる | （マウスでドラッグ） | 右スティック |
| こうげき／かいひ | 右下のボタン | J ／ K | □ ／ × |
| わざ 1〜4 | 右下のボタン | U I O P | △ ○ R1 R2 |
| 交代 | 右の名前のボタン | Q ／ E | L1 ／ L2 |
| いけ！・もどれ | 「いけ！」 | F | Share |
| カプセルを 投げる | カプセルの ボタン | R | L3 |
| はなす・会話を 送る | 人の 近くで「はなす」／会話の 窓を タップ | J ／ Enter | □ |
| 狙いの切りかえ | ▼、または相手の名前をタップ | Tab | R3 |
| メニュー | ≡ | Esc | Options |

## 開発

```
npm ci
npm run dev        # http://localhost:5173/3d-action-game/
npm test           # 計算のテスト（決まった結果になること、ジャスト交代など）と検品ツールのテスト
npm run bench      # 画面なしで AI どうしを戦わせ、勝率・時間・計算の速さを出す
npm run build
npm run shot       # ビルドした物をブラウザーで開いて操作し、画像を tmp/shots/ に残す（Playwright が入っている環境で）
npm run art:check  # アートの検品（発注書と納品された .glb）
```

| フォルダ | 中身 |
|---|---|
| `src/sim/` | 戦闘と探索の計算。描画にも DOM にも依存しない。1 秒 60 ステップの固定ステップで、同じシードと同じ入力なら同じ結果 |
| `src/world/` | フィールドの地形をコードとデータから作る |
| `src/render/` | three.js の描画（地形、仮モデル、予兆、納品されたモデルの読みこみ） |
| `src/engine/` `src/ui/` `src/audio/` `src/game/` | 入力、画面の表示とボタン・会話、効果音と曲、全体の進行（セーブ・ゾーンの切りかえ・町の機能・メニュー） |
| `art/` `public/models/` `public/textures/` | アートの発注書・台帳・参照画像と、納品されたモデル・アイコン・顔の絵 |
| `public/audio/bgm/` | 曲（前作から引き継いだもの。前奏のあと、決まった区間をくり返す） |
| `tools/` `tests/` | 計測・画面確認・検品の道具と、テスト |
