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
| `rigs/` | 種族ごとの骨の置き場所 |
