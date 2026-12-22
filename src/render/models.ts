/**
 * 納品された モデル（.glb）の 読みこみ（P0-3）。
 * 材質は、ゲーム側の トゥーン材質と 輪郭線に 置きかえる（ART_PIPELINE §5：ベースカラーだけを 使う）。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toonGradient } from './actors';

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
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uT: { value: thickness } },
    vertexShader: 'uniform float uT; void main(){ vec3 p = position + normalize(normal) * uT; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.09, 0.08, 0.1, 1.0); }',
  });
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
    const old = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const toon = new THREE.MeshToonMaterial({ gradientMap: toonGradient(), map: old.map ?? null, color: old.map ? 0xffffff : old.color, vertexColors: !!g.getAttribute('color') });
    m.material = toon;
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) { skinned = true; continue; } // 骨つきの 輪郭線は 縦切りで 対応する
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const line = new THREE.Mesh(g, outline);
    line.name = '';
    line.userData.outline = true;
    m.add(line);
  }
  return { root, height, hover, triangles: Math.round(triangles), nodes, animations: gltf.animations.map((a) => a.name), skinned };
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
