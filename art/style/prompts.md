# Style Base Prompts (`style_base`)

このファイルは、`art/style/` の絵柄基準画像（`style_base_cute.png`・`style_base_cool.png`）を生成したときの英語プロンプトと、参照画像の記録です。
あとの種族・素材の生成でも、同じ共通ルール文言と基準画像を参照に渡して絵柄をそろえます。

---

## 共通の言い回し（今後の生成で使い回すベース文）

```text
Orthographic 3D character turnaround model sheet (flat unlit albedo style).
Three full-body views side by side at identical scale, aligned along the exact same horizontal foot baseline: front view (left), side profile facing left (center), and back view (right).
Solid flat light gray background (#dcdcdc), completely empty with no ground line, no drop shadow, no text, no labels, no frames.
CRITICAL COLOR RULE: 100% UNLIT FLAT BASE COLORS ONLY (albedo texture map style).
Absolutely ZERO shadows, ZERO cel-shading, ZERO gradients, ZERO specular highlights, ZERO realistic surface texture.
Clean thin uniform dark plum outline (#451436) separating shapes.
Neutral symmetric standing pose, 3D-modeling friendly solid opaque geometry.
```

---

## 1. `art/style/style_base_cute.png`（かわいい系：ワタボウシ）

- **生成ツール**: Antigravity 内蔵画像生成（16:9 出力 1344×756 を LANCZOS で 2048×1152 PNG に拡大）
- **参照画像**:
  1. `art/ref/watabo_line.webp` の左列のみ切り出し（前作ドット絵、背景をうすい灰色に置換）
  2. （最終調整 v4 時）中間案 `art/style/candidates/style_base_cute_cand2.png`（完全フラット塗り・二足横顔の調整元）
- **生成プロンプト（ベース生成 v3）**:

```text
Orthographic 3D character turnaround model sheet (flat unlit albedo style) of the tiny round cotton-puff grass creature from the reference image, redesigned from pixel art into clean smooth vector-like 3D game concept art. Three full-body views side by side at identical scale, aligned along the exact same horizontal foot baseline: front view (left), side profile facing left (center), and back view (right). Solid flat light gray background (#dcdcdc), completely empty with no ground line, no drop shadow, no text, no labels, no frames. CRITICAL COLOR RULE: 100% UNLIT FLAT BASE COLORS ONLY (albedo texture map style). Absolutely ZERO shadows, ZERO cel-shading, ZERO darker shaded belly/underside, ZERO shadow under the leaves, ZERO gradients, ZERO highlights. The entire round cotton-puff body and both tiny short legs must be filled with ONE single completely uniform solid cream color (#fbf6d9) from top to bottom with NO beige shading anywhere. Both large leaf-ears and the top curled sprout must be filled with ONE single completely uniform solid bright green color (#99c75a) with only clean thin dark green vein lines (#6c974a) and NO shadow regions. Clean thin uniform dark plum outline (#451436) separating shapes. Round soft plump silhouette with gentle 3D-friendly fluffy waves (not jagged), large dark round eyes (#451436) with simple crisp white highlight dots, tiny cute smiling mouth, flat soft pink oval cheeks (#f29da8). Symmetric neutral standing pose, clean readable game design art.
```

- **最終調整プロンプト（v4：横顔の足の本数を二足に修正）**:

```text
Keep the exact same cute flat-shaded 3D turnaround sheet, colors, proportions, line weight, and solid light gray background (#dcdcdc) as the first reference image, with ONLY ONE anatomical fix in the center side profile view: this creature is bipedal with ONLY TWO short legs standing side-by-side (left and right), NOT four legs, so in the center side profile view facing left, only ONE short stubby foot is visible centered directly underneath the round body (the far foot is hidden directly behind the near foot). Keep front view (left), side profile facing left (center), and back view (right) at identical scale and aligned along the exact same horizontal foot line. Keep 100% unlit flat solid base colors with absolutely ZERO shadows, ZERO shading bands, ZERO gradients, and ZERO highlights on the cream puff body (#fbf6d9) and green leaves (#99c75a with #6c974a veins). No text, no ground line, no shadows.
```

---

## 2. `art/style/style_base_cool.png`（アニメ調のかっこいい系：ヒイタチ）

- **生成ツール**: Antigravity 内蔵画像生成（16:9 出力 1344×756 を LANCZOS で 2048×1152 PNG に拡大）
- **参照画像**:
  1. `art/ref/hiitachi_line.webp` の中央列のみ切り出し（前作ドット絵、背景をうすい灰色に置換）
  2. `art/style/style_base_cute.png`（線の太さ・背景色・完全フラット塗りの統一参照）
  3. （最終調整 v3 時）中間案 `art/style/candidates/style_base_cool_cand1.png`
- **生成プロンプト（ベース生成 v1）**:

```text
Orthographic 3D game character turnaround reference sheet of the sleek quadrupedal fire-weasel creature from the first reference image, rendered in the EXACT SAME clean flat unlit 3D-ready art style, thin uniform dark outline weight, and solid uniform light gray background (#dcdcdc) as the second reference image so both creatures clearly belong to the same game world. Three full-body views arranged horizontally in a single row at identical scale and aligned along the exact same horizontal foot line: front view facing straight forward (left), left side profile view facing left (center), and back view facing straight away (right). Neutral symmetric standing pose with all four slender legs standing straight down (NOT running or mid-stride). Solid light gray background (#dcdcdc) with no floor line, no cast shadows, no text, no labels, no frames. CRITICAL COLOR RULE: 100% UNLIT FLAT BASE COLORS ONLY (albedo style). Absolutely ZERO shadows, ZERO cel-shading, ZERO gradients, ZERO specular highlights, ZERO realistic fur texture, ZERO glowing blur or transparency. Vibrant solid flat vermilion-orange body (#ea5429), crisp flat pure white lower jaw, chin, throat, chest, and belly (#f5f5f6), flat deep crimson-red inner ears and paw accents (#b93329), sharp cool expressive eyes with dark outline (#451436) and clean white sclera/highlights, small rounded ears, sleek agile long torso and slender legs. The long whip-like tail rises gracefully upward behind the back, shaped with bold crisp opaque stylized flame fins painted purely in flat solid orange (#f57e32) and flat bright yellow (#fac862) with NO detached floating sparks and NO translucent glow. Clean thin uniform dark outlines separating shapes, sharp cool anime-styled silhouette.
```

- **最終調整プロンプト（v3：陰影の完全除去・浮遊火花の除去・尾の整合）**:

```text
Refine the first reference image (the fire-weasel turnaround sheet) to match the 100% unlit flat albedo style of the second reference image with three clean fixes:
1. REMOVE ALL SHADOWS AND SHADING COMPLETELY: remove the light gray shadow under the chin/neck and belly on the white fur (make all white areas 100% pure uniform flat #f5f5f6), and remove the darker red-brown shading on the back/far legs and inner legs (make ALL four legs and the entire orange body 100% uniform flat vermilion-orange #ea5429, with zero shadow bands and zero gradients). Only the inner ears use flat dark red #b93329.
2. REMOVE ALL DETACHED FLOATING SPARKS around the flame tail so the flame is one clean continuous solid shape attached to the tail in flat orange (#f57e32) and flat yellow (#fac862), completely opaque and 3D-modeling friendly.
3. Keep the tail rising cleanly along the center plane behind the spine (symmetric centered S-curve rising straight up behind the back in front and back views, sweeping in an S-curve behind the body in the side view) so front, side, and back views are geometrically consistent for 3D modeling.
Keep the exact same cool sleek proportions, sharp determined eyes, crisp thin uniform dark plum outline (#451436), identical scale across front (left), side profile facing left (center), and back (right) aligned at the paws, on the exact same empty solid light gray background (#dcdcdc) with no text, no floor, and no shadows.
```
