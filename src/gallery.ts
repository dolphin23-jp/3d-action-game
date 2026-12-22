/**
 * モデルの 一覧ページ（P0-3）。納品された .glb と、いまの 仮モデルを、ゲームと 同じ 材質・同じ 光で 回して 見る。
 * iPad・iPhone で 見て 採否を 決めるための ページ（ART_PIPELINE §7）。
 */
import * as THREE from 'three';
import ledger from '../art/ledger.json';
import { ModelView, creatureGeometry } from './render/actors';
import { loadManifest, loadModel, type ModelEntry } from './render/models';
import { SIZE_HEIGHT, SPECIES } from './sim/defs';
import { TYPE_NAMES } from './sim/types';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const list = document.getElementById('list') as HTMLElement;
const info = document.getElementById('info') as HTMLElement;
const bar = document.getElementById('bar') as HTMLElement;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9d4f2);
scene.add(new THREE.HemisphereLight(0xdff0ff, 0x8a9a6a, 1.55));
const sun = new THREE.DirectionalLight(0xfff2d8, 2.0);
sun.position.set(0.5, 1, 0.35);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(6, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x7fb858 }));
scene.add(ground);
// 大きさの めやす：1m ごとの 目もりと、主人公の 背の 高さ（1.8m）の 棒
const grid = new THREE.GridHelper(12, 12, 0x4f8f3e, 0x69a84c);
grid.position.y = 0.005;
scene.add(grid);
const pole = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.8, 0.05).translate(0, 0.9, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
pole.position.set(-1.6, 0, 0);
scene.add(pole);
// 正面（+Z）の しるし
const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.4, 4).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe060 }));
arrow.position.set(0, 0.03, 2.2);
scene.add(arrow);

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
const holder = new THREE.Group();
scene.add(holder);
let yaw = 0.6, pitch = 0.3, dist = 5, spin = true, height = 1;

function resize(): void {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

let drag = false, lx = 0, ly = 0;
canvas.addEventListener('pointerdown', (e) => { drag = true; lx = e.clientX; ly = e.clientY; spin = false; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (!drag) return; yaw -= (e.clientX - lx) * 0.01; pitch = Math.min(1.4, Math.max(-0.1, pitch + (e.clientY - ly) * 0.008)); lx = e.clientX; ly = e.clientY; });
canvas.addEventListener('pointerup', () => { drag = false; });
canvas.addEventListener('wheel', (e) => { dist = Math.min(20, Math.max(1, dist * (1 + e.deltaY * 0.001))); });

function show(obj: THREE.Object3D, h: number, text: string): void {
  holder.clear();
  holder.add(obj);
  height = h;
  dist = Math.max(2.2, h * 3.4);
  info.textContent = text;
}

const buttons: HTMLButtonElement[] = [];
function entry(title: string, sub: string, onPick: () => void): void {
  const b = document.createElement('button');
  b.innerHTML = `${title}<small>${sub}</small>`;
  b.onclick = () => { buttons.forEach((o) => o.classList.remove('on')); b.classList.add('on'); onPick(); };
  list.appendChild(b);
  buttons.push(b);
}
function heading(text: string): void { const h = document.createElement('h2'); h.textContent = text; list.appendChild(h); }

function showPlaceholder(id: string): void {
  const sp = SPECIES[id];
  const v = ModelView.forSpecies(sp);
  v.body.position.y = v.hover;
  const g = creatureGeometry(sp);
  show(v.group, SIZE_HEIGHT[sp.size], `${sp.name}（仮モデル）\nタイプ ${sp.types.map((t) => TYPE_NAMES[t]).join('・')} ／ 体型 ${sp.shape} ／ 大きさ ${sp.size}（${SIZE_HEIGHT[sp.size]}m）\n三角形 ${g.geo.getAttribute('position').count / 3}`);
}

async function showModel(m: ModelEntry): Promise<void> {
  info.textContent = 'よみこみちゅう……';
  try {
    const mdl = await loadModel(m.path);
    show(mdl.root, mdl.height, [
      `${m.id}（納品された モデル）  ${m.path}`,
      `高さ ${mdl.height.toFixed(2)}m ／ 三角形 ${mdl.triangles} ／ ${(m.bytes / 1024).toFixed(0)} KB${mdl.skinned ? ' ／ 骨あり' : ''}`,
      `部位・目印：${mdl.nodes.join(', ') || 'なし'}`,
      mdl.animations.length ? `動き：${mdl.animations.join(', ')}` : '動き：なし（コードで 付ける）',
    ].join('\n'));
  } catch (e) {
    info.textContent = `読みこめませんでした：${e instanceof Error ? e.message : String(e)}`;
  }
}

const STATUS: Record<string, string> = { ordered: '発注ずみ', concept: '設定画まで', delivered: '納品ずみ', checked: '検品ずみ', accepted: '採用', rejected: '不採用' };

async function main(): Promise<void> {
  resize();
  const models = await loadManifest();
  heading(`発注と 納品（${models.length} 個の モデル）`);
  for (const it of (ledger as { items: { id: string; kind: string; status: string; route: string | null }[] }).items) {
    const found = models.filter((m) => m.id === it.id || m.id.startsWith(`${it.id}_`));
    const sub = `${STATUS[it.status] ?? it.status}${it.route ? ` ／ ルート ${it.route}` : ''}${found.length ? '' : ' ／ モデルは まだ'}`;
    if (found.length === 0) entry(it.id, sub, () => { holder.clear(); info.textContent = `${it.id}\n${sub}\n\nモデルが 納品されると、ここで 回して 見られます。`; });
    for (const m of found) entry(m.id, sub, () => void showModel(m));
  }
  const rest = models.filter((m) => !(ledger as { items: { id: string }[] }).items.some((it) => m.id === it.id || m.id.startsWith(`${it.id}_`)));
  if (rest.length) { heading('台帳に ない モデル'); for (const m of rest) entry(m.id, m.path, () => void showModel(m)); }
  heading('仮モデル（P0 の 試作で 使っている 物）');
  for (const sp of Object.values(SPECIES)) entry(sp.name, `${sp.id} ／ ${sp.shape} ／ ${sp.size}`, () => showPlaceholder(sp.id));

  const mk = (label: string, fn: () => void): void => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; bar.appendChild(b); };
  mk('正面', () => { spin = false; yaw = 0; pitch = 0.1; });
  mk('横', () => { spin = false; yaw = Math.PI / 2; pitch = 0.1; });
  mk('後ろ', () => { spin = false; yaw = Math.PI; pitch = 0.1; });
  mk('上', () => { spin = false; pitch = 1.3; });
  mk('回す', () => { spin = !spin; });
  mk('近く', () => { dist *= 0.8; });
  mk('遠く', () => { dist *= 1.25; });

  buttons[buttons.length - Object.keys(SPECIES).length]?.click();

  let last = 0;
  const loop = (t: number): void => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (spin) yaw += dt * 0.6;
    // カメラは 正面（+Z）の 側から 見る：yaw 0 で 正面
    const cp = Math.cos(pitch);
    camera.position.set(Math.sin(yaw) * cp * dist, height * 0.55 + Math.sin(pitch) * dist, Math.cos(yaw) * cp * dist);
    camera.lookAt(0, height * 0.5, 0);
    renderer.render(scene, camera);
  };
  requestAnimationFrame(loop);
}
void main();
