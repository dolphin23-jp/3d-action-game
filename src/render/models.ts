/**
 * 納品された モデル（.glb）の 読みこみ（P0-3）。
 * 材質は、ゲーム側の トゥーン材質と 輪郭線に 置きかえる（ART_PIPELINE §5：ベースカラーだけを 使う）。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { toonGradient } from './actors';
import { fxTime } from './partfx';

/**
 * トゥーンの 材質に 足す 物：
 *  - ふちの 光（リムライト）。体の 丸みが 出て、背景から 浮き立つ
 *  - 部位の しるし（PART_MASK）：炎に 置きかえる 所は 描かず、うすい 羽は 網目で 透かす
 *  - 光る 色（GLOW_KEY）：テクスチャの 色が 近い 所だけ、自分で 光らせて 明るさを ゆらす
 * しるしと 光る 色は、種族の エフェクトの 表（partfx.ts）が 決める。
 */
export function applyRim(m: THREE.MeshToonMaterial): THREE.MeshToonMaterial {
  m.onBeforeCompile = function (this: THREE.Material, sh): void {
    const glow = this.userData.glow as number[] | undefined;
    if (glow) {
      sh.uniforms.uGlowKey = { value: new THREE.Vector3(glow[0], glow[1], glow[2]) };
      sh.uniforms.uGlowColor = { value: new THREE.Vector3(glow[3], glow[4], glow[5]) };
      sh.uniforms.uGlowP = { value: new THREE.Vector4(glow[6], glow[7], glow[8], glow[9]) };
      sh.uniforms.uFxTime = fxTime;
    }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n#ifdef PART_MASK\nattribute vec2 aFx;\nvarying vec2 vFx;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef PART_MASK\nvFx = aFx;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', [
        '#include <common>',
        '#ifdef PART_MASK',
        'varying vec2 vFx;',
        '#endif',
        '#ifdef GLOW_KEY',
        'uniform vec3 uGlowKey; uniform vec3 uGlowColor; uniform vec4 uGlowP; uniform float uFxTime;',
        '#endif',
      ].join('\n'))
      .replace('#include <map_fragment>', [
        '#ifdef PART_MASK',
        'if (vFx.x > 0.5) discard;',
        'if (vFx.y > 0.5 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 0.5) discard;',
        '#endif',
        '#include <map_fragment>',
      ].join('\n'))
      .replace('#include <opaque_fragment>', [
        'float rimK = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 3.0);',
        'outgoingLight += diffuseColor.rgb * rimK * 0.6 + vec3(rimK * 0.07);',
        '#ifdef PART_MASK',
        'outgoingLight = mix(outgoingLight, vec3(1.0), step(0.5, vFx.y) * 0.3);',
        '#endif',
        '#ifdef GLOW_KEY',
        'float glowM = (1.0 - smoothstep(uGlowP.x * 0.55, uGlowP.x, distance(diffuseColor.rgb, uGlowKey))) * uGlowP.y;',
        'outgoingLight = mix(outgoingLight, uGlowColor * (1.0 + uGlowP.w * sin(uFxTime * uGlowP.z)), glowM);',
        '#endif',
        '#include <opaque_fragment>',
      ].join('\n'));
  };
  m.customProgramCacheKey = () => 'toon-rim';
  return m;
}

/**
 * 遠くで 使う 軽い 形を 作る（頂点は そのまま、三角形だけを 約 3 割に 減らす）。
 * 近くでは 元の 形と 輪郭線、遠くでは この 形だけを 描く（1 体 約 16,000 → 約 2,400 三角形）。
 */
async function simplified(g: THREE.BufferGeometry): Promise<THREE.BufferGeometry | null> {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  if (!g.index || !pos || (pos as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute || !(pos.array instanceof Float32Array)) return null;
  if (g.index.count < 3000 * 3) return null;
  try {
    await MeshoptSimplifier.ready;
    const idx = Uint32Array.from(g.index.array);
    const target = Math.floor((idx.length * 0.3) / 3) * 3;
    const [out] = MeshoptSimplifier.simplify(idx, pos.array, 3, target, 0.06);
    if (out.length < 300 || out.length > idx.length * 0.7) return null;
    const lg = new THREE.BufferGeometry();
    for (const k of Object.keys(g.attributes)) lg.setAttribute(k, g.getAttribute(k));
    lg.setIndex(new THREE.BufferAttribute(out, 1));
    lg.boundingSphere = g.boundingSphere; lg.boundingBox = g.boundingBox;
    return lg;
  } catch {
    return null;
  }
}

export interface ModelEntry { kind: string; id: string; path: string; bytes: number }
export interface LoadedModel {
  root: THREE.Group;
  /** 地面から いちばん 上まで */
  height: number;
  /** 浮いている モデルの、地面から いちばん 下まで（地面に 立つ モデルは 0） */
  hover: number;
  triangles: number;
  /** 部位と 目印の 名前 */
  nodes: string[];
  animations: string[];
  clips: THREE.AnimationClip[];
  skinned: boolean;
}

const BASE = import.meta.env.BASE_URL;

export async function loadManifest(): Promise<ModelEntry[]> {
  try {
    const r = await fetch(`${BASE}models/manifest.json`, { cache: 'no-cache' });
    if (!r.ok) return [];
    return ((await r.json()) as { models: ModelEntry[] }).models ?? [];
  } catch {
    return [];
  }
}

/** ルート Z（2D の 絵を 立てる）の 絵が そろっている id */
export async function loadBillboardIds(): Promise<string[]> {
  try {
    const r = await fetch(`${BASE}models/manifest.json`, { cache: 'no-cache' });
    if (!r.ok) return [];
    return ((await r.json()) as { billboards?: string[] }).billboards ?? [];
  } catch {
    return [];
  }
}

function outlineMaterial(thickness: number): THREE.ShaderMaterial {
  // 骨つき（部位を まとめた モデル）でも 同じ 材質で 描けるように、骨の 変形を 通してから 法線の 向きに ふくらませる
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uT: { value: thickness } },
    vertexShader: [
      '#include <common>',
      '#include <skinning_pars_vertex>',
      'uniform float uT;',
      '#ifdef PART_MASK',
      'attribute vec2 aFx;',
      'varying vec2 vFx;',
      '#endif',
      'void main(){',
      '  #ifdef PART_MASK',
      '  vFx = aFx;',
      '  #endif',
      '  #include <skinbase_vertex>',
      '  vec3 objectNormal = normalize(normal);',
      '  #include <skinnormal_vertex>',
      '  vec3 transformed = position;',
      '  #include <skinning_vertex>',
      '  vec4 baseMv = modelViewMatrix * vec4(transformed, 1.0);',
      '  float distScale = clamp(length(baseMv.xyz) / 8.5, 0.42, 1.85);',
      '  transformed += normalize(objectNormal) * (uT * distScale);',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);',
      '}',
    ].join('\n'),
    // 炎に 置きかえる 所・透かす 羽には、輪郭線を 描かない
    fragmentShader: [
      '#ifdef PART_MASK',
      'varying vec2 vFx;',
      '#endif',
      'void main(){',
      '  #ifdef PART_MASK',
      '  if (vFx.x > 0.5 || vFx.y > 0.5) discard;',
      '  #endif',
      '  gl_FragColor = vec4(0.11, 0.086, 0.169, 1.0);',
      '}',
    ].join('\n'),
  });
}

/** 読みこんだ モデルを 写す（部位を まとめた モデルは 骨ごと 写す 必要が ある） */
export function cloneModel(root: THREE.Object3D): THREE.Object3D {
  return cloneSkinned(root);
}

/**
 * 部位ごとに 分かれた メッシュを、1 つの 骨つき メッシュに まとめる（部位 1 つ = 骨 1 本。頂点は その 骨に 100% 付く）。
 * 部位の ノードは 同じ 名前・同じ 親子の 骨に 置きかわるので、「名前で 部位を 探して 回す」動かし方は そのまま 使える。
 * 描画は、部位が いくつ あっても 本体 1 回 + 輪郭線 1 回に なる（DESIGN §9 の 描画の 回数の めやすを 守るため）。
 * まとめられない とき（テクスチャつき、頂点の 色が 無い、など）は false を 返し、元の ままに する。
 */
function mergeParts(root: THREE.Object3D, meshes: THREE.Mesh[], toon: THREE.MeshToonMaterial, outline: THREE.ShaderMaterial): boolean {
  if (meshes.length < 2) return false;
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const geos: THREE.BufferGeometry[] = [];
  meshes.forEach((m, i) => {
    const src = m.geometry;
    if (!src.getAttribute('normal')) src.computeVertexNormals();
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) { const a = src.getAttribute(k); if (a) g.setAttribute(k, a.clone()); }
    if (src.index) g.setIndex(src.index.clone());
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const n = g.getAttribute('position').count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) { si[v * 4] = i; sw[v * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    geos.push(g);
  });
  let merged: THREE.BufferGeometry | null = null;
  try { merged = mergeGeometries(geos, false); } catch { merged = null; }
  if (!merged) return false;

  // 部位の ノードを、同じ 名前・同じ 位置の 骨に 置きかえる（親から 先に 並んでいる）
  const boneOf = new Map<THREE.Object3D, THREE.Bone>();
  for (const m of meshes) {
    const b = new THREE.Bone();
    b.name = m.name;
    b.position.copy(m.position); b.quaternion.copy(m.quaternion); b.scale.copy(m.scale);
    boneOf.set(m, b);
  }
  for (const m of meshes) {
    const b = boneOf.get(m)!;
    const p = m.parent!;
    (boneOf.get(p) ?? p).add(b);
    for (const c of [...m.children]) if (!boneOf.has(c)) b.add(c);
  }
  for (const m of meshes) m.removeFromParent();
  root.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(meshes.map((m) => boneOf.get(m)!));
  const skin = new THREE.SkinnedMesh(merged, toon);
  skin.frustumCulled = false;
  root.add(skin);
  skin.bind(skeleton);
  const line = new THREE.SkinnedMesh(merged, outline);
  line.userData.outline = true;
  line.frustumCulled = false;
  skin.add(line);
  line.bind(skeleton);
  return true;
}

export async function loadModel(path: string): Promise<LoadedModel> {
  const gltf = await new GLTFLoader().loadAsync(`${BASE}${path}`);
  const root = gltf.scene;
  let triangles = 0, skinned = false;
  const nodes: string[] = [];
  const meshes: THREE.Mesh[] = [];
  const box = new THREE.Box3().setFromObject(root);
  const height = box.max.y - Math.min(0, box.min.y);
  const hover = box.min.y > 0.05 ? box.min.y : 0;
  // 輪郭線の 太さは 体の 大きさに 合わせる
  const outline = outlineMaterial(Math.max(0.004, height * 0.012));
  root.traverse((o) => {
    if (o.name) nodes.push(o.name);
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const m of meshes) {
    const g = m.geometry;
    triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) skinned = true;
  }
  const mat = (m: THREE.Mesh): THREE.MeshStandardMaterial => (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
  // 部位つきで、色が 頂点の 色だけの モデルは、1 つの 骨つき メッシュに まとめる
  const canMerge = !skinned && meshes.length >= 2 && meshes.every((m) => !mat(m).map && !!m.geometry.getAttribute('color'));
  if (canMerge && mergeParts(root, meshes, applyRim(new THREE.MeshToonMaterial({ gradientMap: toonGradient(), vertexColors: true })), outline)) {
    return { root, height, hover, triangles: Math.round(triangles), nodes, animations: gltf.animations.map((a) => a.name), clips: gltf.animations, skinned: false };
  }
  for (const m of meshes) {
    const g = m.geometry;
    const old = mat(m);
    const toon = applyRim(new THREE.MeshToonMaterial({ gradientMap: toonGradient(), map: old.map ?? null, color: old.map ? 0xffffff : old.color, vertexColors: !!g.getAttribute('color') }));
    if (old.map) old.map.anisotropy = 4;
    m.material = toon;
    m.castShadow = true;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) {
      // 骨つきの モデル：アニメ変形がバインド姿勢の球からはみ出て消えないよう frustumCulled を無効化
      const sm = m as THREE.SkinnedMesh;
      sm.frustumCulled = false;
      const sl = new THREE.SkinnedMesh(g, outline);
      sl.userData.outline = true;
      sl.frustumCulled = false;
      sm.add(sl);
      sl.bind(sm.skeleton, sm.bindMatrix);
      // 遠くで 使う 軽い 形（同じ 骨で 動く。輪郭線は 付けない）
      const lg = await simplified(g);
      if (lg && sm.parent) {
        const low = new THREE.SkinnedMesh(lg, toon);
        low.name = '';
        low.userData.lod = true;
        low.visible = false;
        low.castShadow = true;
        low.frustumCulled = false;
        low.position.copy(sm.position); low.quaternion.copy(sm.quaternion); low.scale.copy(sm.scale);
        sm.parent.add(low);
        low.bind(sm.skeleton, sm.bindMatrix);
      }
      continue;
    }
    const line = new THREE.Mesh(g, outline);
    line.name = '';
    line.userData.outline = true;
    m.add(line);
  }
  return { root, height, hover, triangles: Math.round(triangles), nodes, animations: gltf.animations.map((a) => a.name), clips: gltf.animations, skinned };
}

/**
 * 小物（木・岩など）の 形だけを 読む。小物は 1 点 1 メッシュで、色は 頂点の 色（COLOR_0）。
 * たくさん 並べて 描くので、材質と 輪郭線は 付けない（地形の 側で まとめて 描く）。
 */
export async function loadPropGeometry(path: string): Promise<THREE.BufferGeometry> {
  const gltf = await new GLTFLoader().loadAsync(`${BASE}${path}`);
  gltf.scene.updateMatrixWorld(true);
  let found: THREE.Mesh | null = null;
  gltf.scene.traverse((o) => { if (!found && (o as THREE.Mesh).isMesh) found = o as THREE.Mesh; });
  const mesh = found as THREE.Mesh | null;
  if (!mesh) throw new Error(`メッシュが ない: ${path}`);
  const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('color')) throw new Error(`頂点の 色が ない: ${path}`);
  g.computeBoundingSphere();
  return g;
}

/**
 * 3D エフェクト（技の 斬撃・弾・衝撃波・オーラ・カプセル等）を 読む。
 * 頂点の 色または 材質色を そのまま 鮮やかに 発光させる（輪郭線なし）。
 */
export async function loadFxModel(path: string, opaque = false): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().loadAsync(`${BASE}${path}`);
  const root = gltf.scene;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    const old = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial | undefined;
    const hasColor = !!g.getAttribute('color');
    if (opaque) {
      m.material = new THREE.MeshToonMaterial({
        gradientMap: toonGradient(),
        vertexColors: hasColor,
        color: hasColor ? 0xffffff : (old?.color ?? 0xffffff),
      });
      m.castShadow = true;
    } else {
      m.material = new THREE.MeshBasicMaterial({
        vertexColors: hasColor,
        color: hasColor ? 0xffffff : (old?.color ?? 0xffffff),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    }
  });
  return root;
}
