/**
 * 地形・水・草木の 描画（three.js）。形は src/world/zone.ts の データから つくる。
 * 描画の 呼び出しを 減らすため、地面は 64m の かたまり、草木は 同じ 物を まとめて 描く（DESIGN §8.2）。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash2 } from '../sim/math';
import type { Zone } from '../world/zone';

const CHUNK = 64;
const PROP_CHUNK = 128;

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
  /** カメラの 位置に 合わせて、近くの 草だけを 出す */
  update(cx: number, cz: number, grassDist: number): void;
}

export function buildTerrain(zone: Zone): TerrainView {
  const group = new THREE.Group();
  const size = zone.size, cell = zone.cell;
  const landMat = new THREE.MeshLambertMaterial({ vertexColors: true });

  // ── 地面 ──
  const grassA = new THREE.Color(0x6fb04a), grassB = new THREE.Color(0x8cc45a), grassDark = new THREE.Color(0x4f8f3e);
  const dirt = new THREE.Color(0xc9a66b), rock = new THREE.Color(0x8d8a84), sand = new THREE.Color(0xdccb92), snow = new THREE.Color(0xe8ecee);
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
      const mesh = new THREE.Mesh(g, landMat);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  }

  // ── 水 ──
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x4aa3d8, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  water.position.set(size / 2, zone.sea - 0.15, size / 2);
  water.renderOrder = 1;
  group.add(water);

  // ── 草木と 岩（同じ 物を まとめて 描く） ──
  const treeGeo = mergeColored([
    [new THREE.CylinderGeometry(0.22, 0.3, 1.8, 6).translate(0, 0.9, 0), 0x7a5a3a],
    [new THREE.IcosahedronGeometry(1.5, 0).translate(0, 2.9, 0), 0x3f8f3a],
    [new THREE.IcosahedronGeometry(1.05, 0).translate(0.5, 4.0, 0.2), 0x55a548],
  ]);
  const pineGeo = mergeColored([
    [new THREE.CylinderGeometry(0.18, 0.26, 1.4, 6).translate(0, 0.7, 0), 0x6a4a30],
    [new THREE.ConeGeometry(1.35, 2.4, 7).translate(0, 2.4, 0), 0x2f7a46],
    [new THREE.ConeGeometry(0.95, 2.0, 7).translate(0, 3.9, 0), 0x3b8a52],
  ]);
  const rockGeo = mergeColored([
    [new THREE.DodecahedronGeometry(0.9, 0).scale(1, 0.7, 0.9).translate(0, 0.35, 0), 0x8f8c86],
  ]);
  const geos = { tree: treeGeo, pine: pineGeo, rock: rockGeo };
  const pn = size / PROP_CHUNK;
  const m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  for (const kind of ['tree', 'pine', 'rock'] as const) {
    const lists: number[][] = Array.from({ length: pn * pn }, () => []);
    zone.props.forEach((p, i) => { if (p.kind === kind) lists[Math.floor(p.z / PROP_CHUNK) * pn + Math.floor(p.x / PROP_CHUNK)].push(i); });
    for (const list of lists) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(geos[kind], landMat, list.length);
      list.forEach((pi, k) => {
        const p = zone.props[pi];
        quat.setFromAxisAngle(up, p.rot * Math.PI * 2);
        p3.set(p.x, zone.heightAt(p.x, p.z) - 0.1, p.z);
        s3.set(p.s, p.s * (kind === 'rock' ? 1 : 0.9 + p.rot * 0.3), p.s);
        im.setMatrixAt(k, m4.compose(p3, quat, s3));
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.matrixAutoUpdate = false;
      group.add(im);
    }
  }

  // ── 草（近くだけ。かたまりごとに、近づいた ときに つくる） ──
  // 草の 1 かぶ：根もとが 暗く、先が 明るい 葉を 5 まい。光の 計算は しない（軽い）
  const tuft = ((): THREE.BufferGeometry => {
    const pos: number[] = [], col: number[] = [];
    const base = new THREE.Color(0x5f9f42), tip = new THREE.Color(0xa6d86a);
    for (let k = 0; k < 5; k++) {
      const ang = k * 1.2566 + 0.3, c = Math.cos(ang), s = Math.sin(ang);
      const w = 0.07, h = 0.3 + (k % 3) * 0.09, out = 0.1 + (k % 2) * 0.1;
      const ox = c * 0.07, oz = s * 0.07;
      pos.push(ox - s * w, 0, oz + c * w, ox + s * w, 0, oz - c * w, ox + c * out, h, oz + s * out);
      col.push(base.r, base.g, base.b, base.r, base.g, base.b, tip.r, tip.g, tip.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    g.computeBoundingSphere();
    return g;
  })();
  const grassMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const gn = size / CHUNK;
  const grass: (THREE.InstancedMesh | null | undefined)[] = new Array(gn * gn);
  const makeGrass = (ci: number, cj: number): THREE.InstancedMesh | null => {
    const mats: THREE.Matrix4[] = [];
    const step = 1.25;
    for (let j = 0; j < CHUNK / step; j++) {
      for (let i = 0; i < CHUNK / step; i++) {
        const gx = Math.floor((ci * CHUNK) / step) + i, gz = Math.floor((cj * CHUNK) / step) + j;
        const r0 = hash2(gx, gz, 31) / 4294967295;
        if (r0 > 0.62) continue;
        const x = (gx + hash2(gx, gz, 32) / 4294967295) * step, z = (gz + hash2(gx, gz, 33) / 4294967295) * step;
        if (!zone.ground.walkable(x, z) || zone.pathDist(x, z) < 3.2) continue;
        const h = zone.heightAt(x, z);
        if (h < 1.8 || h > 22 || zone.slopeAt(x, z) > 0.45) continue;
        quat.setFromAxisAngle(up, r0 * 12.5);
        const sc = 0.8 + r0 * 1.1;
        mats.push(new THREE.Matrix4().compose(p3.set(x, h - 0.03, z), quat, s3.set(sc, sc, sc)));
      }
    }
    if (!mats.length) return null;
    const im = new THREE.InstancedMesh(tuft, grassMat, mats.length);
    mats.forEach((m, k) => im.setMatrixAt(k, m));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
    group.add(im);
    return im;
  };

  return {
    group,
    update(cx: number, cz: number, grassDist: number): void {
      for (let cj = 0; cj < gn; cj++) {
        for (let ci = 0; ci < gn; ci++) {
          const mx = (ci + 0.5) * CHUNK, mz = (cj + 0.5) * CHUNK;
          const near = Math.abs(mx - cx) < grassDist + CHUNK / 2 && Math.abs(mz - cz) < grassDist + CHUNK / 2;
          const k = cj * gn + ci;
          if (near && grass[k] === undefined) grass[k] = makeGrass(ci, cj);
          const g = grass[k];
          if (g) g.visible = near;
        }
      }
    },
  };
}
