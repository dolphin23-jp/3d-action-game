# 発注書の書き方

アートの素材は、**発注書 1 つ = 1 素材（または 1 セット）** で受け渡す。
発注書を書くのは Claude、作るのは Antigravity、採否を決めるのはユーザー。
**作る順番と、止まらずに続けるための決まりは `QUEUE.md`**。
決まりの元は `docs/ART_PIPELINE.md`（規格は §5）。本書は、発注書の項目と状態を説明する。

## ファイル名

| 種別（`kind`） | ファイル名 | 納める場所 |
|---|---|---|
| `monster` モンスター | `mon_<id>.yaml` | `public/models/monster/<id>.glb` |
| `prop` 小物 | `<id>.yaml`（id は `prop_` で始める） | `public/models/prop/<id>.glb` |
| `prop_set` 小物の一式 | `<id>.yaml` | `public/models/prop/<items の id>.glb`（1 点ずつ） |
| `character` 人物 | `<id>.yaml`（`chr_` で始める） | `public/models/character/<id>.glb` |
| `building` 建物 | `<id>.yaml`（`bld_` で始める） | `public/models/building/<id>.glb` |
| `style` 絵柄の基準 | `<id>.yaml`（`style_` で始める） | `art/style/`（`deliverables` に書いたファイル） |
| `texture`・`ui`・`portrait`・`effect` | `<id>.yaml` | `deliverables` に書いたファイル（ひな型は、要るときに足す） |

- `id` は半角の英小文字・数字・アンダースコア。モンスターの id は種族データの id と同じにする。
- 設定画と三面図は `art/concept/<id>/`（三面図は `<id>_turnaround.png`）、元データ（`.blend`、スクリプト）は `art/src/<id>/`。

## 状態（`status`）

| 状態 | 書きかえる人 | 意味 |
|---|---|---|
| `ordered` | Claude | 発注した。まだ何もない |
| `concept` | Antigravity | 設定画と三面図を `art/concept/<id>/` に置いた。止まらずに 3D 化へ進んでよい（`QUEUE.md`）。途中で push するときの状態として使う |
| `delivered` | Antigravity | モデルとテクスチャを納めた。`npm run art:check` に合格している |
| `checked` | Claude | CI の検品に合格し、ゲームの一覧ページに出した |
| `accepted` | Claude（ユーザーの判断を写す） | 採用 |
| `rejected` | Claude（ユーザーの判断を写す） | 不採用。理由を `notes` に書き足して `ordered` に戻す |

- 状態を書きかえるときは、**発注書の `status` と `art/ledger.json` の `status` を同じにする**（検品がくらべる）。
- `style` と `prop_set` は `concept` を省いてよい（`ordered` → `delivered`）。
- 検品は、`delivered`・`checked`・`accepted` の発注書の納品物を調べる。`ordered`・`concept` は「まだ納品なし」と数えるだけ。

## 項目（モンスター）

| 項目 | 必須 | 意味 |
|---|---|---|
| `id` | ○ | 種族の id。モデルのファイル名になる |
| `kind` | ○ | `monster` |
| `status` | ○ | 上の表 |
| `name` | ○ | 日本語の名前 |
| `types` | ○ | タイプの id（英語）を 1〜2 個。例 `[rock, psychic]` |
| `source_art` | | 元画像のパス（`art/ref/...`。前作の絵をこのリポジトリに写した物）。系統で 1 枚のことが多い |
| `source_crop` | | 元画像のどこを使うか（「左の列だけ」など） |
| `motif` | ○ | 何の生き物か、形と色の決め手 |
| `style` | ○ | `cute`（かわいい系）か `cool`（アニメ調のかっこいい系） |
| `palette` | ○ | 主な色を 3〜5 色（`#rrggbb`） |
| `size_class` | ○ | `XS`・`S`・`M`・`L`・`XL`・`XXL`。三角形とテクスチャの上限が決まる（下の表） |
| `height_m` | ○ | ゲーム内の高さ（メートル）。**モデルのいちばん下からいちばん上まで**。検品は ±10% で見る |
| `hover_m` | | 浮いている種族だけ。地面から、モデルのいちばん下までの高さ。原点は地面のまま |
| `archetype` | ○ | 体型の類型。`biped` 二足・`quadruped` 四足・`bird` 鳥・`serpent` 魚や蛇・`floater` 浮遊・`blob` 不定形 |
| `attack_style` | ○ | 通常攻撃の形。`melee` 近づいて当てる・`ranged` 弾を飛ばす |
| `parts` | ○ | 分けてほしい部位の名前（下）。この名前のノードがモデルにそろっていること |
| `sockets` | ○ | 位置の目印の名前（下）。この名前の空のノードがそろっていること |
| `route` | ○ | 作り方。`Y` 画像 → 3D 生成 → Blender で整形／`X` Blender でコードから造形／`Z` 2D の絵を立てる |
| `also_route` | | くらべるために、もう 1 つのルートでも作るとき |
| `deliverables` | | モデルのほかに納めるファイル（リポジトリの直下からのパス）。検品が、あるかどうかを調べる |
| `boss` | | `true` ならヌシ。三角形 15,000・ファイル 4MB まで |
| `tri_max`・`texture_max` | | 上限を個別に決めるとき |
| `notes` | | 補足。**Antigravity の質問と、その答えもここに書く**（日付と名前を付ける） |
| `accept` | ○ | 合格の条件 |

### サイズクラスと上限（仮。`docs/ART_PIPELINE.md` §5.2）

| サイズクラス | 高さの目安 | 三角形 | テクスチャの一辺 |
|---|---|---|---|
| XS・S | 〜0.6m | 8,000 | 1024 |
| M | 0.6〜1.5m | 8,000 | 1024 |
| L | 1.5〜2.5m | 10,000 | 1024 |
| XL・XXL | 2.5m〜 | 12,000（ヌシは 15,000） | 1024 |

小物は 1,500・512、人物は 8,000・1024、建物は 4,000・1024。ファイルは 2MB まで（ヌシは 4MB）。

### 部位の名前（`parts`）

`body`、`head`、`jaw`、`arm_L`・`arm_R`、`leg_L`・`leg_R`（二足の脚）、`leg_FL`・`leg_FR`・`leg_BL`・`leg_BR`（四足の脚。F 前・B 後ろ）、
`wing_L`・`wing_R`、`tail_01`・`tail_02`…（付け根から順に）、`tuft`・`tuft_L`・`tuft_R`・`tuft_01`…（ゆれる飾り）。

- L・R は **本人から見た** 左右（正面が +Z なので、L は +X 側）。
- 部位の原点は、回る付け根に置く。骨を入れる場合は、同じ名前の骨でもよい。
- 名前は半角の英小文字・数字・アンダースコア。左右と前後を表す `_L`・`_R`・`_FL` などの大文字だけは使ってよい。

### 目印の名前（`sockets`）

`mouth`（弾の出る所。正面 = +Z 側に置く）、`overhead`（頭上の表示）、`hit_center`（当たりの中心）、`ground`（足もとの影。原点）。
小物では、エフェクトを出す所に `fx` を使う。

## 項目（小物の一式 `prop_set`）

`id`・`kind`・`status`・`name`・`motif`・`route`・`notes`・`accept` に加えて、`items` に 1 点ずつ書く。

```yaml
items:
  - id: prop_rock_small     # モデルのファイル名になる
    name: 小さな岩
    height_m: 0.6           # 検品は ±10% で見る
    tri_max: 300            # 省くと 1,500
    sockets: [fx]           # 要るときだけ
    about: 形と色の説明
```

## 台帳（`art/ledger.json`）

発注書 1 つにつき 1 項目。`id`・`kind`・`status`・`route`（`also_route`）・`cost`・`retries`。

- `cost`：費用のかかる生成をするたびに 1 件足す。
  `{ "date": "2026-12-23", "service": "使ったサービス", "what": "三面図の生成 3 回", "amount": 0.6, "unit": "usd" }`
  定額の枠の中で済んだものも、`"unit": "回"` で回数を残す（量産の見通しに使う）。
- `retries`：作り直した回数。気に入らずに生成しなおした・検品に落ちて直した、のどちらも 1 回と数える。

## 検品

```
npm run art:check                                        # 発注書ぜんぶ
node tools/art/check.mjs <glb> --job art/jobs/<発注書>.yaml   # 1 ファイルだけ
node tools/art/check.mjs --json                          # 結果を JSON で
```

素材ごとに「合格／注意／不合格」と理由が 1 行ずつ出る。不合格が 1 つでもあれば終了コードは 1。
「注意」は合格あつかいだが、理由を読み、直せるものは直す。検品の中身は `tools/art/check.mjs`。
