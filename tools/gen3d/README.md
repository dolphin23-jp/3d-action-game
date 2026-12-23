# tools/gen3d — 三面図から、手元でモンスターの 3D モデルを作る（試作）

外部のサービスは使わない。公開されている生成モデルを、手元の CPU で動かす。くわしい結果と注意は `docs/ART_PIPELINE.md` §6.1。

**先に読む**：使っているモデル（Hunyuan3D-2mv）の利用条件は、EU・英国・韓国での利用と、生成した物をそこで配る・見せることを認めていない。
生成したモデルを公開のリポジトリに入れるかどうかは、ユーザーが決める。決まるまで、生成した .glb はコミットしない。

## 準備（1 回。約 5GB を取ってくる）

```
GEN3D_WORK=~/gen3d tools/gen3d/setup.sh     # Python 3.12 と uv、Blender 4.0 が要る。メモリ 15GB 以上
```

## 1 体つくる

```
GEN3D_WORK=~/gen3d tools/gen3d/make.sh hiitachi art/concept/hiitachi/hiitachi_turnaround.png 0.9 8000
```

- 三面図は、左から正面・横（左向き）・後ろの順に 3 つ並んだ 1 枚。背景は無地。3 つの図で、姿勢と形をそろえる。
- 骨を入れるには、`rigs/<id>.json` を書く（骨の名前は発注書の `parts` と同じ。座標はゲームの向き：y が上、z の正が正面、単位は m）。
  置く場所は、仕上がった形の頂点を見て決める（`out/<id>_finish.blend` を開くか、頂点を図にする）。
- できた `out/<id>_gen.glb` は、`node tools/art/check.mjs <glb> --job art/jobs/mon_<id>.yaml` で調べる。
- 生の形を 4 方向から見る：`blender --background --python tools/gen3d/render.py -- out/<id>_raw.glb out/r_<id>`。

## ファイル

| ファイル | すること |
|---|---|
| `setup.sh` | 環境と重みの準備 |
| `make.sh` | 下の 4 つを順に走らせる |
| `prep.py` | 三面図を 3 枚に切り分け、背景を透明にする |
| `clean.py` | 描かれた輪郭線を消し、絵の外まで色を広げる |
| `gen_shape.py` | 3 枚から形を生成する（CPU で 5〜6 分） |
| `finish.py` | Blender で仕上げる（面をへらす、色を写す、骨と重み、書き出し） |
| `render.py` | 生成した形を 4 方向から描画する |
| `rebake.py` | できあがった .glb の色だけを、三面図から写しなおす（下の節） |
| `rigs/` | 種族ごとの骨の置き場所 |

## 色を写しなおす（`rebake.py`）

形・UV・骨はそのままに、テクスチャだけを作りなおす。Blender も生成モデルも要らない（numpy・Pillow・scipy）。1 体 10〜20 秒。

```
pip install numpy pillow scipy
python3 tools/gen3d/rebake.py public/models/monster/hiitachi.glb     # 絵は art/concept/<id>/<id>_turnaround.png
python3 tools/gen3d/rebake.py public/models/monster/*.glb public/models/character/*.glb
python3 tools/gen3d/rebake.py --out /tmp/x --lines keep public/models/monster/naridaiko.glb
REBAKE_DEBUG=/tmp/dbg python3 tools/gen3d/rebake.py --out /tmp/x public/models/monster/watabo.glb   # 絵と形の重なりを画像で出す
```

`finish.py` の写し方とのちがい：

| こと | 前（finish.py） | いま（rebake.py） |
|---|---|---|
| かくれた面 | 手前の色が奥まで突きぬける | 図ごとに奥行きを調べ、見えている面だけに写す。見えない面は近くの色でうめる |
| 図の重ね方 | 面の向きだけで 3 枚をまぜる（目やもようが二重になる） | 正面を優先し、まざる幅をせまくする。頭は、ななめの面まで正面の絵を使う |
| ななめの面 | そのまま写す（色が引きのばされて、すじになる） | 図の正面から約 60 度より寝た面は写さず、近くの色でうめる |
| 位置合わせ | 高さと脚の中心だけ | 絵と形のりんかくの重なりが最大になる大きさ・位置を、図ごとに探す |
| 絵の細い線 | 暗い線を一律に消す | 線の少ない絵は顔だけに残す。線で形を見せる絵（よろい・羽など。線が 11.5% より多い）は、りんかく・段差の所だけ消す |
| 絵の大きさ | 1 体 330 画素ほどのまま | 3 倍に大きくしてから写す |
| うすい板 | 頂点の向きを使う（板の面に沿ってしまう） | 面の向きを使う |
| 後から付けた部位 | — | テクスチャのすみの色見本を指す三角形は、元の色のまま残す |

出力の「重なり」は、絵と形のりんかくの重なり（1 が完全）。0.7 を下回る図は、三面図と形が合っていない（しっぽの向きなど）。そこは絵の外の色になりやすい。

