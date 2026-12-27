/**
 * 地形・水・草木の 描画（three.js）。形は src/world/zone.ts の データから つくる。
 * 描画の 呼び出しを 減らすため、地面は 64m の かたまり、草木は 同じ 物を まとめて 描く（DESIGN §8.2）。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash2 } from '../sim/math';
import type { Prop, Zone } from '../world/zone';
import { noiseTexture, type Environment } from './env';

const CHUNK = 64;
const PROP_CHUNK = 64;

function paint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  ng.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = ng.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return ng;
}

export function mergeColored(parts: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map(([geo, col]) => paint(geo, col)), false)!;
  g.computeBoundingSphere();
  return g;
}

export interface TerrainView {
  group: THREE.Group;
  /** 見ている 場所に 合わせて、木の 遠近・草・水を 動かす。px・pz は 草を かき分ける 主人公の 位置 */
  update(cx: number, cz: number, time: number, env: Environment, px: number, pz: number): void;
  /** 草の 量（0 = なし、1 = ふつう、2 = 多い） */
  setGrass(level: number): void;
  /** 建物と 手置きの 小物を 置く（形が 読めた 物だけ） */
  setPlaced(geos: PropGeos): void;
  dispose(): void;
  /** 納品された 小物（id → 形）で、仮の 木・岩・草を 置きかえる。無い id は 仮の ままに する */
  setProps(geos: PropGeos): void;
  /** 衝撃波で 草を なびかせる（x, z, 輪の 半径, 強さ 0〜1） */
  setGrassWave?(x: number, z: number, radius: number, strength: number): void;
}

/** 納品された 小物の 形。鍵は 発注書の id（prop_tree_round など） */
export type PropGeos = Record<string, THREE.BufferGeometry | undefined>;

/** 同じ 形を まとめて 描く 1 組。pick が 0 を 返した 物は 置かない */
interface PropVariant {
  geo: THREE.BufferGeometry;
  /** 置くなら 横の 倍率、置かないなら 0 */
  pick(p: Prop): number;
  /** 縦の 倍率（横に 対する 比） */
  tall(p: Prop): number;
  /** 遠くで 使う 軽い 形と、その 倍率（無ければ、遠くでも 同じ 形） */
  far?: { geo: THREE.BufferGeometry; scale(p: Prop): number };
}

export function buildTerrain(zone: Zone): TerrainView {
  const group = new THREE.Group();
  const size = zone.size, cell = zone.cell;
  /** 草木・岩・建物・小物（頂点の 色） */
  const landMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // カメラの すぐ 前に 来た 木や 建物は、網目で 透かす（主人公が かくれて 見えなく ならない ように）
  landMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', [
      '#include <clipping_planes_fragment>',
      'float nearD = length(vViewPosition);',
      'if (nearD < 5.5) {',
      '  float nearT = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));',
      '  if (smoothstep(2.2, 5.5, nearD) < nearT) discard;',
      '}',
    ].join('\n'));
  };
  const biome = zone.def.biome ?? 'meadow';
  const texName = zone.def.kind === 'town' ? 'ground_cobble'
    : biome === 'snow' ? 'ground_snow'
    : biome === 'harbor' || biome === 'canyon' ? 'ground_sand'
    : biome === 'volcano' ? 'ground_volcano'
    : biome === 'sanctum' || biome === 'ruins' || biome === 'sea_cave' || biome === 'sky_spire' ? 'ground_crystal'
    : 'ground_grass';
  const groundTex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/terrain/${texName}.png`);
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.anisotropy = 4;

  /** 地面：頂点の 色に、細かい 模様（土や 草の むら）＋ シームレス地形テクスチャを 重ねる */
  const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  groundMat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTexture() };
    sh.uniforms.uDetail = { value: groundTex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nuniform sampler2D uNoise;\nuniform sampler2D uDetail;')
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float gn1 = texture2D(uNoise, vWp.xz * 0.043).g;',
        'float gn2 = texture2D(uNoise, vWp.xz * 0.29).g;',
        'float gn3 = texture2D(uNoise, vWp.xz * 0.0093).r;',
        'vec3 gdet = texture2D(uDetail, vWp.xz * 0.14).rgb;',
        'diffuseColor.rgb *= mix(vec3(1.0), 0.62 + gdet * 0.78, 0.48);',
        'diffuseColor.rgb *= 1.0 + 0.28 * (gn1 - 0.5) + 0.2 * (gn2 - 0.5) + 0.24 * (gn3 - 0.5);',
      ].join('\n'));
  };

  // ── 地面（バイオーム別パレット） ──
  const pal = biome === 'snow'
    ? { a: 0xe6f0f8, b: 0xd2e2f0, dark: 0xa0bccc, dirt: 0xc2d0de, rock: 0x6c7c8e, sand: 0xbcd4e4, snow: 0xf4f8fc }
    : biome === 'harbor'
    ? { a: 0xdcc788, b: 0xcfb26e, dark: 0x6ea64c, dirt: 0xb6a892, rock: 0x9c8870, sand: 0xe6d69e, snow: 0xeadec0 }
    : biome === 'volcano'
    ? { a: 0x5c504e, b: 0x4c4244, dark: 0x7a4432, dirt: 0x946a54, rock: 0x3a3438, sand: 0x6e544a, snow: 0xb05834 }
    : biome === 'sanctum'
    ? { a: 0x5ea88a, b: 0x7cc4a6, dark: 0x4a7e78, dirt: 0xd2cde4, rock: 0x74709c, sand: 0xa2d6d8, snow: 0xe8ecff }
    : biome === 'canyon'
    ? { a: 0xc87a4e, b: 0xb46842, dark: 0x86563a, dirt: 0xdca06a, rock: 0x7d4c38, sand: 0xe4b878, snow: 0xeed0a0 }
    : biome === 'mist'
    ? { a: 0x4c6e6a, b: 0x5a7e78, dark: 0x365056, dirt: 0x828c92, rock: 0x4a5264, sand: 0x74888e, snow: 0xb4c8d4 }
    : biome === 'ruins'
    ? { a: 0x48567c, b: 0x5c6e98, dark: 0x343c5e, dirt: 0x98a8cc, rock: 0x3e4466, sand: 0x688ab8, snow: 0xcce8ff }
    : biome === 'sea_cave'
    ? { a: 0x26546a, b: 0x2e6c82, dark: 0x1a3a4e, dirt: 0x529cb4, rock: 0x1e3244, sand: 0x56c8d8, snow: 0x9ef4ff }
    : biome === 'sky_spire'
    ? { a: 0x9cc8e8, b: 0xb8daf4, dark: 0x6a94c2, dirt: 0xf4e8c4, rock: 0x7a8cb0, sand: 0xffe4a0, snow: 0xffffff }
    : { a: 0x6fb04a, b: 0x8cc45a, dark: 0x4f8f3e, dirt: 0xc9a66b, rock: 0x8d8a84, sand: 0xdccb92, snow: 0xe8ecee };
  const grassA = new THREE.Color(pal.a), grassB = new THREE.Color(pal.b), grassDark = new THREE.Color(pal.dark);
  const dirt = new THREE.Color(pal.dirt), rock = new THREE.Color(pal.rock), sand = new THREE.Color(pal.sand), snow = new THREE.Color(pal.snow);
  const tmp = new THREE.Color();
  const colorAt = (x: number, z: number, h: number, slope: number): THREE.Color => {
    const n = hash2(Math.floor(x / 6), Math.floor(z / 6), 7) / 4294967295;
    tmp.copy(grassA).lerp(grassB, n);
    const f = zone.forest(x, z);
    if (f > 0.55) tmp.lerp(grassDark, Math.min(1, (f - 0.55) * 2.2));
    if (h < 1.6) tmp.lerp(sand, Math.min(1, (1.6 - h) / 1.2));
    if (slope > 0.5) tmp.lerp(rock, Math.min(1, (slope - 0.5) * 3));
    if (h > 24) tmp.lerp(rock, Math.min(1, (h - 24) / 6));
    if (h > 38) tmp.lerp(snow, Math.min(1, (h - 38) / 8));
    const pd = zone.pathDist(x, z);
    if (pd < 3.4) tmp.lerp(dirt, Math.min(1, (3.4 - pd) / 1.6));
    return tmp;
  };

  const per = CHUNK / cell;
  for (let cj = 0; cj < size / CHUNK; cj++) {
    for (let ci = 0; ci < size / CHUNK; ci++) {
      const nv = per + 1;
      const pos = new Float32Array(nv * nv * 3), col = new Float32Array(nv * nv * 3), nor = new Float32Array(nv * nv * 3);
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nv; i++) {
          const x = ci * CHUNK + i * cell, z = cj * CHUNK + j * cell;
          const h = zone.heightAt(x, z);
          const k = (j * nv + i) * 3;
          pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
          const hx = zone.heightAt(x + cell, z) - zone.heightAt(x - cell, z), hz = zone.heightAt(x, z + cell) - zone.heightAt(x, z - cell);
          const nx = -hx, ny = 2 * cell, nz = -hz, l = Math.hypot(nx, ny, nz);
          nor[k] = nx / l; nor[k + 1] = ny / l; nor[k + 2] = nz / l;
          const c = colorAt(x, z, h, Math.hypot(hx, hz) / (2 * cell));
          col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
        }
      }
      const idx = new Uint16Array(per * per * 6);
      let q = 0;
      for (let j = 0; j < per; j++) {
        for (let i = 0; i < per; i++) {
          const a = j * nv + i, b = a + 1, c = a + nv, d = c + 1;
          idx[q++] = a; idx[q++] = c; idx[q++] = b;
          idx[q++] = b; idx[q++] = c; idx[q++] = d;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, groundMat);
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  // ── 水（岸の 白い 波・深さで 変わる 色・空の 映りこみ・きらめき） ──
  const seaY = zone.sea - 0.15;
  const wCol = biome === 'volcano' ? [0x6ad6c8, 0x267e88]
    : biome === 'snow' ? [0x82daf2, 0x24568a]
    : biome === 'sanctum' ? [0x84ecfc, 0x3b52bc]
    : biome === 'sea_cave' ? [0x3be8e0, 0x0e5e7a]
    : biome === 'mist' ? [0x62b0b8, 0x264e62]
    : biome === 'ruins' ? [0x689ce4, 0x254082]
    : biome === 'canyon' ? [0x48c6a6, 0x1a7268]
    : biome === 'sky_spire' ? [0x8ce2ff, 0x3884d6]
    : [0x58c8d8, 0x1f6fb4];
  const waterMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uTime: { value: 0 }, uNoise: { value: noiseTexture() },
      uShallow: { value: new THREE.Color(wCol[0]) }, uDeep: { value: new THREE.Color(wCol[1]) },
      uSky: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uLight: { value: new THREE.Color(1, 1, 1) }, uFog: { value: new THREE.Color() }, uFogNear: { value: 80 }, uFogFar: { value: 250 },
    },
    vertexShader: `
      attribute float aDepth; uniform float uTime;
      varying float vDepth; varying vec3 vWp; varying float vFog;
      void main(){
        vDepth = aDepth;
        vec3 p = position;
        p.y += (sin(uTime * 1.3 + p.x * 0.33) + sin(uTime * 0.9 + p.z * 0.27)) * 0.03;
        vWp = p;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vFog = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime; uniform sampler2D uNoise;
      uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uSky; uniform vec3 uSun; uniform vec3 uSunDir; uniform vec3 uLight; uniform vec3 uFog;
      uniform float uFogNear; uniform float uFogFar;
      varying float vDepth; varying vec3 vWp; varying float vFog;
      void main(){
        if (vDepth < -0.03) discard;
        vec2 uv = vWp.xz * 0.055;
        float n1 = texture2D(uNoise, uv + uTime * vec2(0.011, 0.006)).g;
        float n2 = texture2D(uNoise, uv * 2.3 - uTime * vec2(0.009, 0.013)).g;
        float w = (n1 + n2) * 0.5;
        float d = clamp(vDepth / 3.2, 0.0, 1.0);
        vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 1.0, d)) * uLight;
        vec3 V = normalize(cameraPosition - vWp);
        vec3 N = normalize(vec3((n1 - 0.5) * 0.55, 1.0, (n2 - 0.5) * 0.55));
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        col = mix(col, uSky, fres * 0.7);
        float spec = pow(max(dot(N, normalize(V + uSunDir)), 0.0), 140.0);
        col += uSun * (spec * 0.9 + smoothstep(0.76, 0.8, w) * 0.07);
        float foam = smoothstep(0.34, 0.0, vDepth + (w - 0.5) * 0.3 + sin(uTime * 1.5 + w * 11.0) * 0.07);
        col = mix(col, uLight * 1.05, foam * 0.85);
        float alpha = max(mix(0.5, 0.93, d), foam);
        col = mix(col, uFog, smoothstep(uFogNear, uFogFar, vFog));
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  });
  {
    const W = 4, wn = size / W;
    const wet = (x: number, z: number): boolean => zone.heightAt(x, z) < seaY + 0.35;
    const vid = new Map<number, number>();
    const wp: number[] = [], wd: number[] = [], wi: number[] = [];
    const vert = (i: number, j: number): number => {
      const key = j * (wn + 1) + i;
      let v = vid.get(key);
      if (v === undefined) {
        v = wp.length / 3;
        wp.push(i * W, seaY, j * W);
        wd.push(seaY - zone.heightAt(i * W, j * W));
        vid.set(key, v);
      }
      return v;
    };
    for (let j = 0; j < wn; j++) {
      for (let i = 0; i < wn; i++) {
        const x = i * W, z = j * W;
        if (!wet(x, z) && !wet(x + W, z) && !wet(x, z + W) && !wet(x + W, z + W) && !wet(x + W / 2, z + W / 2)) continue;
        const a = vert(i, j), b2 = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
        wi.push(a, c, b2, b2, c, d);
      }
    }
    if (wi.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(wp), 3));
      g.setAttribute('aDepth', new THREE.BufferAttribute(new Float32Array(wd), 1));
      g.setIndex(wi);
      g.computeBoundingSphere();
      const water = new THREE.Mesh(g, waterMat);
      water.renderOrder = 1;
      water.matrixAutoUpdate = false;
      group.add(water);
    }
  }

  // ── 草木と 岩（同じ 物を まとめて 描く。遠景 LOD 仮形状もバイオーム配色に合わせる） ──
  const farPal = biome === 'canyon'
    ? { trunk: 0x8e5e3c, leaf1: 0xb08a48, leaf2: 0xd4b26a, pineT: 0x7c5a38, pine1: 0x9b8848, pine2: 0xc2a858, rock: 0xa46d4c }
    : biome === 'mist'
    ? { trunk: 0x5e4038, leaf1: 0xd98fa6, leaf2: 0xf4c2d0, pineT: 0x3e6238, pine1: 0x3f8452, pine2: 0x64ad74, rock: 0x7a8584 }
    : biome === 'sanctum'
    ? { trunk: 0x6b483c, leaf1: 0xe6a0ba, leaf2: 0xffd2e4, pineT: 0x3c7560, pine1: 0x42987e, pine2: 0x6cc2a8, rock: 0x8a82aa }
    : biome === 'ruins'
    ? { trunk: 0x6e728e, leaf1: 0x7e82a8, leaf2: 0x9aa0ca, pineT: 0x5b3f82, pine1: 0x784cb8, pine2: 0xa876e8, rock: 0x5c6082 }
    : biome === 'sea_cave'
    ? { trunk: 0x3a6476, leaf1: 0xd86878, leaf2: 0xff9a92, pineT: 0x2e586e, pine1: 0x2ca2b8, pine2: 0x64e0e8, rock: 0x466872 }
    : biome === 'sky_spire'
    ? { trunk: 0xc8c0a6, leaf1: 0xd8d0b6, leaf2: 0x68c6da, pineT: 0x7a6298, pine1: 0x9c6ad4, pine2: 0xc89cf4, rock: 0xa4b0b8 }
    : biome === 'snow'
    ? { trunk: 0x5d4c42, leaf1: 0x6c8ca0, leaf2: 0xe6f4ff, pineT: 0x4f433b, pine1: 0x4a768e, pine2: 0xdaf0ff, rock: 0x9ab8cc }
    : biome === 'volcano'
    ? { trunk: 0x3a3230, leaf1: 0x4f423c, leaf2: 0x6a5044, pineT: 0x2c2426, pine1: 0x5c2e22, pine2: 0xc85426, rock: 0x4a4242 }
    : biome === 'harbor'
    ? { trunk: 0x8a643e, leaf1: 0x4f9446, leaf2: 0x78bd5c, pineT: 0x3f7a44, pine1: 0x3c8a4c, pine2: 0x62ab58, rock: 0x9a8874 }
    : { trunk: 0x8c5c38, leaf1: 0x4d8a3f, leaf2: 0x7ec252, pineT: 0x7a4f30, pine1: 0x2f755e, pine2: 0x49a384, rock: 0x7b8087 };
  const treeGeo = mergeColored([
    [new THREE.CylinderGeometry(0.22, 0.3, 1.8, 6).translate(0, 0.9, 0), farPal.trunk],
    [new THREE.IcosahedronGeometry(1.5, 0).translate(0, 2.9, 0), farPal.leaf1],
    [new THREE.IcosahedronGeometry(1.05, 0).translate(0.5, 4.0, 0.2), farPal.leaf2],
  ]);
  const pineGeo = mergeColored([
    [new THREE.CylinderGeometry(0.18, 0.26, 1.4, 6).translate(0, 0.7, 0), farPal.pineT],
    [new THREE.ConeGeometry(1.35, 2.4, 7).translate(0, 2.4, 0), farPal.pine1],
    [new THREE.ConeGeometry(0.95, 2.0, 7).translate(0, 3.9, 0), farPal.pine2],
  ]);
  const rockGeo = mergeColored([
    [new THREE.DodecahedronGeometry(0.9, 0).scale(1, 0.7, 0.9).translate(0, 0.35, 0), farPal.rock],
  ]);
  // 岩は、当たりの 半径（0.75 × s）に 見た目の 幅を 合わせる。大きい 岩は 身を 隠せる 高さに なる
  const ROCK_LARGE_FROM = 1.25;
  const treeTall = (p: Prop): number => 0.9 + p.rot * 0.3;
  // 仮の 形（木 64・とがった木 52・岩 36 三角形）は、納品の 形（316・118・80〜240）の「遠くの 軽い 形」として 残す。
  // 仮の 木は 高さ 5.05m、納品は 4.0m（とがった木は 4.9m と 5.5m）なので、高さが そろう 倍率で 置く
  const variants = (g: PropGeos): PropVariant[] => {
    const round = biome === 'snow' ? (g.prop_tree_snow_pine ?? g.prop_tree_pine)
      : biome === 'harbor' ? (g.prop_oasis_palm ?? g.prop_tree_round)
      : biome === 'volcano' ? (g.prop_dead_tree ?? g.prop_tree_pine)
      : biome === 'sanctum' ? (g.prop_cherry_tree ?? g.prop_tree_round)
      : biome === 'canyon' ? (g.prop_oasis_palm ?? g.prop_cactus ?? g.prop_dead_tree)
      : biome === 'mist' ? (g.prop_cherry_tree ?? g.prop_bamboo_grove ?? g.prop_tree_round)
      : biome === 'ruins' ? (g.prop_ruin_pillar ?? g.prop_amethyst_spire ?? g.prop_tree_pine)
      : biome === 'sea_cave' ? (g.prop_coral_cluster ?? g.prop_crystal_cluster)
      : biome === 'sky_spire' ? (g.prop_sky_pillar ?? g.prop_amethyst_spire)
      : g.prop_tree_round;
    const pine = biome === 'snow' ? (g.prop_tree_snow_pine ?? g.prop_tree_pine)
      : biome === 'harbor' ? (g.prop_cactus ?? g.prop_tree_pine)
      : biome === 'volcano' ? (g.prop_magma_pillar ?? g.prop_dead_tree ?? g.prop_tree_pine)
      : biome === 'sanctum' ? (g.prop_bamboo_grove ?? g.prop_tree_pine)
      : biome === 'canyon' ? (g.prop_cactus ?? g.prop_dead_tree)
      : biome === 'mist' ? (g.prop_bamboo_grove ?? g.prop_tree_pine)
      : biome === 'ruins' ? (g.prop_amethyst_spire ?? g.prop_ruin_pillar)
      : biome === 'sea_cave' ? (g.prop_stalagmite ?? g.prop_coral_cluster)
      : biome === 'sky_spire' ? (g.prop_amethyst_spire ?? g.prop_sky_pillar)
      : g.prop_tree_pine;
    const small = biome === 'snow' ? (g.prop_ice_crystal ?? g.prop_rock_small)
      : biome === 'harbor' ? (g.prop_coral_cluster ?? g.prop_desert_rock ?? g.prop_rock_small)
      : biome === 'volcano' ? (g.prop_volcano_rock ?? g.prop_rock_small)
      : biome === 'sanctum' ? (g.prop_crystal_cluster ?? g.prop_rock_small)
      : biome === 'canyon' ? (g.prop_desert_rock ?? g.prop_rock_small)
      : biome === 'mist' ? (g.prop_lantern_stone ?? g.prop_rock_small)
      : biome === 'ruins' ? (g.prop_crystal_cluster ?? g.prop_rock_small)
      : biome === 'sea_cave' ? (g.prop_coral_cluster ?? g.prop_stalagmite ?? g.prop_rock_small)
      : biome === 'sky_spire' ? (g.prop_crystal_cluster ?? g.prop_rock_small)
      : g.prop_rock_small;
    const large = biome === 'snow' ? (g.prop_ice_crystal ?? g.prop_rock_large)
      : biome === 'harbor' ? (g.prop_desert_rock ?? g.prop_rock_large)
      : biome === 'volcano' ? (g.prop_volcano_rock ?? g.prop_rock_large)
      : biome === 'sanctum' ? (g.prop_amethyst_spire ?? g.prop_rock_large)
      : biome === 'canyon' ? (g.prop_desert_rock ?? g.prop_rock_large)
      : biome === 'mist' ? (g.prop_rock_large ?? g.prop_lantern_stone)
      : biome === 'ruins' ? (g.prop_floating_rock ?? g.prop_ruin_pillar ?? g.prop_rock_large)
      : biome === 'sea_cave' ? (g.prop_stalagmite ?? g.prop_crystal_cluster ?? g.prop_rock_large)
      : biome === 'sky_spire' ? (g.prop_floating_rock ?? g.prop_sky_pillar ?? g.prop_rock_large)
      : g.prop_rock_large;
    const isTree = (p: Prop): boolean => p.kind === 'tree', isPine = (p: Prop): boolean => p.kind === 'pine';
    const roundFar = biome === 'meadow' ? g.prop_tree_round_lod : undefined;
    const pineFar = biome === 'meadow' ? g.prop_tree_pine_lod : undefined;
    const largeFar = (biome === 'meadow' || biome === 'canyon' || biome === 'volcano' || biome === 'ruins') ? g.prop_rock_large_lod : undefined;
    const roundAt = (p: Prop): number => (isTree(p) ? p.s * 1.1 : 0), pineAt = (p: Prop): number => (isPine(p) ? p.s : 0);
    const out: PropVariant[] = [
      round
        ? { geo: round, pick: roundAt, tall: treeTall, far: roundFar ? { geo: roundFar, scale: roundAt } : { geo: treeGeo, scale: (p) => p.s * 0.87 } }
        : { geo: treeGeo, pick: (p) => (isTree(p) ? p.s : 0), tall: treeTall },
      pine
        ? { geo: pine, pick: pineAt, tall: treeTall, far: pineFar ? { geo: pineFar, scale: pineAt } : { geo: pineGeo, scale: (p) => p.s * 1.12 } }
        : { geo: pineGeo, pick: pineAt, tall: treeTall },
    ];
    const farRock = { geo: rockGeo, scale: (p: Prop): number => p.s };
    if (small && large) {
      const largeAt = (p: Prop): number => (p.kind === 'rock' && p.s >= ROCK_LARGE_FROM ? p.s * 0.71 : 0);
      out.push({ geo: small, pick: (p) => (p.kind === 'rock' && p.s < ROCK_LARGE_FROM ? p.s * 1.45 : 0), tall: () => 1, far: farRock });
      out.push({ geo: large, pick: largeAt, tall: () => 1, far: largeFar ? { geo: largeFar, scale: largeAt } : farRock });
    } else {
      out.push({ geo: rockGeo, pick: (p) => (p.kind === 'rock' ? p.s : 0), tall: () => 1 });
    }
    return out;
  };
  const pn = size / PROP_CHUNK;
  const m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const propGroup = new THREE.Group();
  group.add(propGroup);
  /** 近くの 形と 遠くの 形の 組（かたまりごと）。update で、カメラからの 距離（ヒステリシス付き）で 切りかえる */
  let lods: { ci: number; cj: number; near: THREE.InstancedMesh[]; far: THREE.Mesh; wasNear: boolean }[] = [];
  const PROP_NEAR = 69;
  const PROP_FAR = 76;
  const nrmMat = new THREE.Matrix3(), v3 = new THREE.Vector3();
  const buildProps = (g: PropGeos): void => {
    for (const c of [...propGroup.children]) {
      propGroup.remove(c);
      if ((c as THREE.InstancedMesh).isInstancedMesh) (c as THREE.InstancedMesh).dispose(); else (c as THREE.Mesh).geometry.dispose();
    }
    lods = [];
    const place = (p: Prop, sc: number, tall: number): THREE.Matrix4 => {
      quat.setFromAxisAngle(up, p.rot * Math.PI * 2);
      // 斜面で 根もとが 浮かないよう、少し 埋める
      p3.set(p.x, zone.heightAt(p.x, p.z) - 0.1 * sc, p.z);
      s3.set(sc, sc * tall, sc);
      return m4.compose(p3, quat, s3);
    };
    const make = (geo: THREE.BufferGeometry, list: number[], scale: (p: Prop) => number, tall: (p: Prop) => number): THREE.InstancedMesh => {
      const im = new THREE.InstancedMesh(geo, landMat, list.length);
      im.userData.shared = true;
      list.forEach((pi, k) => { const p = zone.props[pi]; im.setMatrixAt(k, place(p, scale(p), tall(p))); });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.matrixAutoUpdate = false;
      im.castShadow = true; im.receiveShadow = true;
      propGroup.add(im);
      return im;
    };
    // 遠くの 形は、かたまりごとに 1 つの メッシュへ 焼きこむ（種類ごとに 分けて 描くと、描画の 回数が 増える）
    const cells = Array.from({ length: pn * pn }, () => ({ near: [] as THREE.InstancedMesh[], pos: [] as number[], nrm: [] as number[], col: [] as number[], idx: [] as number[] }));
    const bake = (cell: (typeof cells)[number], geo: THREE.BufferGeometry, m: THREE.Matrix4): void => {
      const pa = geo.getAttribute('position'), na = geo.getAttribute('normal'), ca = geo.getAttribute('color');
      const v0 = cell.pos.length / 3;
      nrmMat.getNormalMatrix(m);
      for (let i = 0; i < pa.count; i++) {
        v3.fromBufferAttribute(pa, i).applyMatrix4(m);
        cell.pos.push(v3.x, v3.y, v3.z);
        if (na) v3.fromBufferAttribute(na, i).applyMatrix3(nrmMat).normalize(); else v3.set(0, 1, 0);
        cell.nrm.push(v3.x, v3.y, v3.z);
        if (ca) cell.col.push(ca.getX(i), ca.getY(i), ca.getZ(i)); else cell.col.push(1, 1, 1);
      }
      if (geo.index) for (let i = 0; i < geo.index.count; i++) cell.idx.push(v0 + geo.index.getX(i));
      else for (let i = 0; i < pa.count; i++) cell.idx.push(v0 + i);
    };
    for (const v of variants(g)) {
      const lists: number[][] = Array.from({ length: pn * pn }, () => []);
      zone.props.forEach((p, i) => { if (v.pick(p) > 0) lists[Math.floor(p.z / PROP_CHUNK) * pn + Math.floor(p.x / PROP_CHUNK)].push(i); });
      lists.forEach((list, k) => {
        if (!list.length) return;
        const near = make(v.geo, list, v.pick, v.tall);
        const far = v.far;
        if (!far) return;
        near.visible = false;
        cells[k].near.push(near);
        for (const pi of list) { const p = zone.props[pi]; bake(cells[k], far.geo, place(p, far.scale(p), v.tall(p))); }
      });
    }
    cells.forEach((c, k) => {
      if (c.near.length === 0) return;
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c.pos), 3));
      fg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(c.nrm), 3));
      fg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c.col), 3));
      fg.setIndex(c.pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(c.idx), 1) : new THREE.BufferAttribute(new Uint16Array(c.idx), 1));
      fg.computeBoundingSphere();
      // 影を 落とすのは、近くの 形だけ（遠くの 木の 影は、霧の むこうで 見えない）
      const far = new THREE.Mesh(fg, landMat);
      far.matrixAutoUpdate = false;
      far.receiveShadow = true;
      propGroup.add(far);
      lods.push({ ci: k % pn, cj: Math.floor(k / pn), near: c.near, far, wasNear: false });
    });
  };
  buildProps({});

  // ── 建物と 手置きの 小物（同じ 形を まとめて 描く） ──
  const placedGroup = new THREE.Group();
  group.add(placedGroup);
  const buildPlaced = (g: PropGeos): void => {
    for (const c of [...placedGroup.children]) { placedGroup.remove(c); (c as THREE.InstancedMesh).dispose(); }
    const by = new Map<string, number[]>();
    zone.placed.forEach((q, i) => { if (g[q.model]) { const l = by.get(q.model) ?? []; l.push(i); by.set(q.model, l); } });
    for (const [model, list] of by) {
      const im = new THREE.InstancedMesh(g[model]!, landMat, list.length);
      im.userData.shared = true;
      list.forEach((qi, k) => {
        const q = zone.placed[qi];
        quat.setFromAxisAngle(up, (q.rot * Math.PI) / 180);
        im.setMatrixAt(k, m4.compose(p3.set(q.x, q.y, q.z), quat, s3.set(q.s, q.s, q.s)));
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.matrixAutoUpdate = false;
      // 低い 物（柵・花壇・箱）は、影を 落とさない（数が 多く、影は ほとんど 見えない）
      im.castShadow = !/fence|flower|crate|lilypad|mushroom|reed|log|stump|grass|bush|mailbox|rock_small/.test(model);
      im.receiveShadow = true;
      placedGroup.add(im);
    }
  };

  // ── 草（見ている 場所の まわりだけ。1 回の 描画で、風に ゆれる） ──
  // 株の 位置は、まわりの 四角の 中で くり返す。高さと「生える 場所」は テクスチャから 読む。
  // 光と 影は 地面と 同じ 計算（Lambert）に 乗せるので、木かげでは 草も 暗く なる。
  const hn = zone.n;
  const hdata = new Float32Array(hn * hn);
  hdata.set(zone.heights);
  const heightTex = new THREE.DataTexture(hdata, hn, hn, THREE.RedFormat, THREE.FloatType);
  heightTex.minFilter = heightTex.magFilter = THREE.NearestFilter;
  heightTex.needsUpdate = true;
  const mask = new Uint8Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i + 0.5, z = j + 0.5;
      const h = zone.heightAt(x, z);
      if (!zone.ground.walkable(x, z) || h < 1.5 || h > 23 || zone.slopeAt(x, z) > 0.5) continue;
      const pd = zone.pathDist(x, z);
      if (pd < 2.6) continue;
      const q = { x, z };
      zone.ground.pushOut(q, 0.3);
      if (Math.abs(q.x - x) + Math.abs(q.z - z) > 0.01 && zone.def.kind === 'town') continue;
      const n = hash2(Math.floor(x / 9), Math.floor(z / 9), 51) / 4294967295;
      const patch = 0.55 + 0.45 * n;
      mask[j * size + i] = Math.round(255 * Math.min(1, (pd - 2.6) / 1.6) * patch * Math.min(1, (h - 1.5) / 0.8));
    }
  }
  const maskTex = new THREE.DataTexture(mask, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  maskTex.minFilter = maskTex.magFilter = THREE.LinearFilter;
  maskTex.needsUpdate = true;

  const GRASS_S = 60;
  const grassU = {
    uCam: { value: new THREE.Vector2() }, uPush: { value: new THREE.Vector2() }, uWave: { value: new THREE.Vector4(0, 0, 0, 0) }, uTime: { value: 0 },
    uHeight: { value: heightTex }, uMask: { value: maskTex }, uNoise: { value: noiseTexture() },
    uZone: { value: new THREE.Vector3(size, cell, hn) },
  };
  const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  grassMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, grassU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', [
        '#include <common>',
        'attribute vec2 aBase; attribute vec4 aRand;',
        'uniform vec2 uCam; uniform vec2 uPush; uniform vec4 uWave; uniform float uTime; uniform vec3 uZone;',
        'uniform sampler2D uHeight; uniform sampler2D uMask; uniform sampler2D uNoise;',
        'float gHeight(vec2 w){',
        '  vec2 g = clamp(w / uZone.y, vec2(0.0), vec2(uZone.z - 1.001));',
        '  vec2 i = floor(g), f = g - i;',
        '  float a = texture2D(uHeight, (i + vec2(0.5, 0.5)) / uZone.z).r, b = texture2D(uHeight, (i + vec2(1.5, 0.5)) / uZone.z).r;',
        '  float c = texture2D(uHeight, (i + vec2(0.5, 1.5)) / uZone.z).r, d = texture2D(uHeight, (i + vec2(1.5, 1.5)) / uZone.z).r;',
        '  return f.x + f.y <= 1.0 ? a + (b - a) * f.x + (c - a) * f.y : d + (c - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y);',
        '}',
      ].join('\n'))
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', [
        `vec2 gw = aBase + floor((uCam - aBase) / ${GRASS_S.toFixed(1)} + 0.5) * ${GRASS_S.toFixed(1)};`,
        'float gm = texture2D(uMask, gw / uZone.x).r;',
        `float gd = distance(gw, uCam);`,
        `float gs = gm * (1.0 - smoothstep(${(GRASS_S * 0.33).toFixed(1)}, ${(GRASS_S * 0.47).toFixed(1)}, gd)) * (0.75 + 0.6 * aRand.x);`,
        'gs *= step(aRand.z * 0.75, gm);',
        'float ga = aRand.y * 6.2832; float gc = cos(ga), gsn = sin(ga);',
        'vec3 gl = vec3(position.x * gc - position.z * gsn, position.y, position.x * gsn + position.z * gc) * gs;',
        'float gy = position.y;',
        'float gust = texture2D(uNoise, gw * 0.012 + uTime * vec2(0.035, 0.02)).r;',
        'float sway = (sin(uTime * 1.9 + gw.x * 0.31 + gw.y * 0.23 + aRand.x * 3.0) * 0.5 + (gust - 0.5) * 2.4) * 0.17 * gy * gy;',
        'vec2 pd = gw - uPush; float pl = length(pd);',
        'vec2 bend = pl > 0.001 ? (pd / pl) * max(0.0, 1.0 - pl / 1.4) * 0.34 * gy : vec2(0.0);',
        'vec2 wd = gw - uWave.xy; float wl = length(wd);',
        'float wband = max(0.0, 1.0 - abs(wl - uWave.z) / 2.2) * uWave.w;',
        'if (wl > 0.001 && wband > 0.001) bend += (wd / wl) * wband * 0.52 * gy;',
        'vec3 transformed = vec3(gw.x + gl.x + sway + bend.x, gHeight(gw) - 0.02 + gl.y * (1.0 - 0.35 * length(bend)), gw.y + gl.z + sway * 0.6 + bend.y);',
        'if (gs < 0.03) transformed = vec3(0.0, -999.0, 0.0);',
      ].join('\n'))
      .replace('#include <color_vertex>', [
        '#include <color_vertex>',
        'vColor.rgb *= 0.9 + 0.22 * aRand.z;',
        // ところどころ、先に 花の 色を つける
        'if (aRand.w > 0.955 && position.y > 0.3) vColor.rgb = aRand.x < 0.34 ? vec3(1.0, 0.97, 0.9) : aRand.x < 0.67 ? vec3(1.0, 0.85, 0.3) : vec3(1.0, 0.62, 0.78);',
      ].join('\n'));
  };
  // 葉の 裏も、表と 同じ 明るさに する（上向きの 面として 光を 受ける）
  const grassCompile = grassMat.onBeforeCompile;
  grassMat.onBeforeCompile = (sh, r) => {
    grassCompile.call(grassMat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  /** 1 株：葉 3 まい（1 まいは 2 段で、先が 細い） */
  const bladeGeo = (): { pos: number[]; col: number[]; idx: number[] } => {
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const base = new THREE.Color(
      biome === 'sanctum' ? 0x4ca68a
      : biome === 'harbor' ? 0x8ea848
      : biome === 'canyon' ? 0xa68442
      : biome === 'mist' ? 0x3b7d7c
      : biome === 'ruins' ? 0x5c5b8e
      : biome === 'sky_spire' ? 0x6ba89e
      : 0x5aa646,
    );
    const mid = new THREE.Color(
      biome === 'sanctum' ? 0x70c8b0
      : biome === 'harbor' ? 0xb4c25e
      : biome === 'canyon' ? 0xc8a45a
      : biome === 'mist' ? 0x5fa6a0
      : biome === 'ruins' ? 0x8284c4
      : biome === 'sky_spire' ? 0x92d4cc
      : 0x7cc254,
    );
    const tip = new THREE.Color(
      biome === 'sanctum' ? 0xb2f0e4
      : biome === 'harbor' ? 0xdcd888
      : biome === 'canyon' ? 0xe8ce8a
      : biome === 'mist' ? 0xa4dbd6
      : biome === 'ruins' ? 0xc6c8f4
      : biome === 'sky_spire' ? 0xd2f4f0
      : 0xb8e678,
    );
    for (let k = 0; k < 3; k++) {
      const ang = k * 2.094 + 0.4, c = Math.cos(ang), s = Math.sin(ang);
      const w = 0.055, h = 0.34 + k * 0.07, lean = 0.1 + k * 0.03;
      const ox = c * 0.06, oz = s * 0.06, v0 = pos.length / 3;
      pos.push(ox - s * w, 0, oz + c * w, ox + s * w, 0, oz - c * w);
      pos.push(ox - s * w * 0.7 + c * lean * 0.45, h * 0.55, oz + c * w * 0.7 + s * lean * 0.45, ox + s * w * 0.7 + c * lean * 0.45, h * 0.55, oz - c * w * 0.7 + s * lean * 0.45);
      pos.push(ox + c * lean, h, oz + s * lean);
      for (const cc of [base, base, mid, mid, tip]) col.push(cc.r, cc.g, cc.b);
      idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2, v0 + 2, v0 + 3, v0 + 4);
    }
    return { pos, col, idx };
  };
  let grassMesh: THREE.Mesh | null = null;
  const buildGrass = (level: number): void => {
    if (grassMesh) { group.remove(grassMesh); grassMesh.geometry.dispose(); grassMesh = null; }
    if (level <= 0 || biome === 'snow' || biome === 'volcano' || biome === 'sea_cave') return;
    const baseN = level >= 2 ? 104 : 78;
    const N = biome === 'canyon' ? Math.round(baseN * 0.62) : baseN;
    const b = bladeGeo();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.pos), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.col), 3));
    // 法線が ないと、面ごとの 向きで 光を 計算して しまう（葉が まだらに 暗く なる）。ぜんぶ 上向きに する
    const nrm = new Float32Array(b.pos.length);
    for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(b.idx);
    const base = new Float32Array(N * N * 2), rand = new Float32Array(N * N * 4);
    const r = (i: number, k: number): number => hash2(i, k, 77) / 4294967295;
    for (let i = 0; i < N * N; i++) {
      base[i * 2] = ((i % N) + r(i, 0)) * (GRASS_S / N);
      base[i * 2 + 1] = (Math.floor(i / N) + r(i, 1)) * (GRASS_S / N);
      rand[i * 4] = r(i, 2); rand[i * 4 + 1] = r(i, 3); rand[i * 4 + 2] = r(i, 4); rand[i * 4 + 3] = r(i, 5);
    }
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 2));
    g.setAttribute('aRand', new THREE.InstancedBufferAttribute(rand, 4));
    g.instanceCount = N * N;
    grassMesh = new THREE.Mesh(g, grassMat);
    grassMesh.frustumCulled = false;
    grassMesh.receiveShadow = true;
    grassMesh.matrixAutoUpdate = false;
    group.add(grassMesh);
  };
  buildGrass(1);

  // ── 海底洞窟（ドーム天井・鍾乳石・発光サンゴ柱）＆ 天空塔（眼下の雲海） ──
  const extraMats: THREE.Material[] = [];
  if (biome === 'sea_cave') {
    const domeGeo = new THREE.SphereGeometry(size * 0.62, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const domeMat = new THREE.MeshLambertMaterial({ color: 0x10283a, side: THREE.BackSide });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.set(size * 0.5, zone.sea + 2, size * 0.5);
    dome.matrixAutoUpdate = false;
    dome.updateMatrix();
    group.add(dome);
    extraMats.push(domeMat);

    const stalGeo = new THREE.ConeGeometry(2.2, 14, 6);
    const stalMat = new THREE.MeshLambertMaterial({ color: 0x1d4056 });
    const stalInst = new THREE.InstancedMesh(stalGeo, stalMat, 42);
    const coralGeo = new THREE.CylinderGeometry(0.45, 0.78, 5.2, 7);
    const coralMat = new THREE.MeshBasicMaterial({ color: 0x46f0e4 });
    const coralInst = new THREE.InstancedMesh(coralGeo, coralMat, 18);
    const dummy = new THREE.Object3D();
    const seed = zone.def.seed;
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * Math.PI * 2 + (hash2(i, seed, 201) % 100) * 0.01;
      const r = 24 + (hash2(i, seed, 202) % Math.max(10, Math.floor(size * 0.34)));
      const sx = size * 0.5 + Math.cos(ang) * r;
      const sz = size * 0.5 + Math.sin(ang) * r;
      dummy.position.set(sx, 36 + (hash2(i, seed, 203) % 12), sz);
      dummy.rotation.set(Math.PI, (i * 1.1) % 6.28, 0);
      const sc = 0.7 + (hash2(i, seed, 204) % 90) * 0.01;
      dummy.scale.set(sc, sc * 1.2, sc);
      dummy.updateMatrix();
      stalInst.setMatrixAt(i, dummy.matrix);
    }
    stalInst.instanceMatrix.needsUpdate = true;
    group.add(stalInst);
    extraMats.push(stalMat);

    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + 0.25;
      const r = 22 + (hash2(i, seed, 211) % Math.max(12, Math.floor(size * 0.32)));
      const cx = size * 0.5 + Math.cos(ang) * r;
      const cz = size * 0.5 + Math.sin(ang) * r;
      dummy.position.set(cx, zone.heightAt(cx, cz) + 2.2, cz);
      dummy.rotation.set(0, ang, 0);
      const sc = 0.8 + (hash2(i, seed, 212) % 60) * 0.01;
      dummy.scale.set(sc, sc * 1.15, sc);
      dummy.updateMatrix();
      coralInst.setMatrixAt(i, dummy.matrix);
    }
    coralInst.instanceMatrix.needsUpdate = true;
    group.add(coralInst);
    extraMats.push(coralMat);
  } else if (biome === 'sky_spire') {
    const cloudGeo = new THREE.PlaneGeometry(size * 2.8, size * 2.8, 12, 12);
    cloudGeo.rotateX(-Math.PI / 2);
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xeef6ff, transparent: true, opacity: 0.78, depthWrite: false });
    const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    cloudMesh.position.set(size * 0.5, zone.sea - 5.5, size * 0.5);
    cloudMesh.matrixAutoUpdate = false;
    cloudMesh.updateMatrix();
    group.add(cloudMesh);
    extraMats.push(cloudMat);
  }

  return {
    group,
    update(cx: number, cz: number, time: number, env: Environment, px: number, pz: number): void {
      for (const l of lods) {
        // かたまりの 四角までの 距離
        const dx = Math.max(l.ci * PROP_CHUNK - cx, 0, cx - (l.ci + 1) * PROP_CHUNK);
        const dz = Math.max(l.cj * PROP_CHUNK - cz, 0, cz - (l.cj + 1) * PROP_CHUNK);
        const dSq = dx * dx + dz * dz;
        const th = l.wasNear ? PROP_FAR : PROP_NEAR;
        const near = dSq < th * th;
        if (near !== l.wasNear) {
          l.wasNear = near;
          for (const m of l.near) m.visible = near;
          l.far.visible = !near;
        }
      }
      grassU.uCam.value.set(cx, cz);
      grassU.uPush.value.set(px, pz);
      grassU.uTime.value = time;
      const wu = waterMat.uniforms;
      wu.uTime.value = time;
      (wu.uSky.value as THREE.Color).copy(env.fogColor);
      (wu.uSun.value as THREE.Color).copy(env.sunColor);
      (wu.uSunDir.value as THREE.Vector3).copy(env.sunDir);
      (wu.uLight.value as THREE.Color).copy(env.ambient).multiplyScalar(1.25);
      (wu.uFog.value as THREE.Color).copy(env.fogColor);
    },
    setGrass(level: number): void { buildGrass(level); },
    setPlaced(geos: PropGeos): void { buildPlaced(geos); },
    setProps(geos: PropGeos): void { buildProps(geos); },
    setGrassWave(x: number, z: number, radius: number, strength: number): void {
      grassU.uWave.value.set(x, z, radius, strength);
    },
    dispose(): void {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry && !m.userData.shared) m.geometry.dispose();
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
      heightTex.dispose(); maskTex.dispose(); groundTex.dispose();
      landMat.dispose(); groundMat.dispose(); grassMat.dispose(); waterMat.dispose();
      for (const em of extraMats) em.dispose();
      group.removeFromParent();
    },
  };
}
