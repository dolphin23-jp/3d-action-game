/**
 * 3D フォトモード＆アルバム（IndexedDB 永続化・図鑑カスタム表紙登録）。
 * Node テスト環境でも安全にインポート可能。
 */
import { SPECIES } from '../sim/defs';
import type { SaveData } from './save';

export type PhotoFilter = 'none' | 'vivid' | 'sepia' | 'monochrome' | 'dreamy';
export type PhotoPose = 'idle' | 'happy' | 'roar' | 'victory';

export const PHOTO_FILTERS: { id: PhotoFilter; label: string; css: string }[] = [
  { id: 'none', label: '標準', css: 'none' },
  { id: 'vivid', label: '鮮やか', css: 'saturate(1.45) contrast(1.08)' },
  { id: 'sepia', label: 'セピア', css: 'sepia(0.75) contrast(1.05)' },
  { id: 'monochrome', label: '白黒', css: 'grayscale(1) contrast(1.15)' },
  { id: 'dreamy', label: '幻想', css: 'brightness(1.1) saturate(1.2) blur(0.4px)' },
];

export const PHOTO_POSES: { id: PhotoPose; label: string }[] = [
  { id: 'idle', label: '通常' },
  { id: 'happy', label: 'よろこぶ' },
  { id: 'roar', label: 'ほえる' },
  { id: 'victory', label: 'きめポーズ' },
];

export interface StoredPhoto {
  id: string;
  speciesId: string;
  dataUrl: string;
  createdAt: number;
}

const PHOTO_DB_NAME = '3dag_photos_db';
const PHOTO_STORE = 'photos';
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openPhotoDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(PHOTO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PHOTO_STORE)) db.createObjectStore(PHOTO_STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbPromise;
}

export async function savePhotoBlob(photo: StoredPhoto): Promise<boolean> {
  const db = await openPhotoDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(PHOTO_STORE, 'readwrite');
    tx.objectStore(PHOTO_STORE).put(photo);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

export async function loadPhotoBlob(id: string): Promise<StoredPhoto | null> {
  const db = await openPhotoDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(PHOTO_STORE, 'readonly');
    const req = tx.objectStore(PHOTO_STORE).get(id);
    req.onsuccess = () => resolve((req.result as StoredPhoto) ?? null);
    req.onerror = () => resolve(null);
  });
}

export async function listPhotoBlobs(): Promise<StoredPhoto[]> {
  const db = await openPhotoDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(PHOTO_STORE, 'readonly');
    const req = tx.objectStore(PHOTO_STORE).getAll();
    req.onsuccess = () => resolve(((req.result as StoredPhoto[]) ?? []).sort((a, b) => b.createdAt - a.createdAt));
    req.onerror = () => resolve([]);
  });
}

export async function deletePhotoBlob(id: string): Promise<void> {
  const db = await openPhotoDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(PHOTO_STORE, 'readwrite');
    tx.objectStore(PHOTO_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export function setDexCover(save: SaveData, speciesId: string, photoId: string): void {
  if (!save.photos) save.photos = {};
  save.photos[speciesId] = photoId;
}

export function openPhotoMode(ctx: {
  canvas: HTMLCanvasElement;
  speciesId: string;
  initialYaw: number;
  initialPitch: number;
  onCamera: (cam: { yaw: number; pitch: number; dist: number; offsetY: number; filter?: string } | null) => void;
  onPose: (pose: PhotoPose) => void;
  onShutter: () => void;
  captureFrame?: (filterCss: string) => string;
  onSaved: (photoId: string) => void;
  onClose: () => void;
}): void {
  if (typeof document === 'undefined') return;
  document.getElementById('photo-hud')?.remove();
  let yaw = ctx.initialYaw;
  let pitch = ctx.initialPitch;
  let dist = 5.4;
  let filterIdx = 0;
  let poseIdx = 0;
  const applyCam = (): void => {
    const f = PHOTO_FILTERS[filterIdx];
    ctx.canvas.style.filter = f.css;
    ctx.onCamera({ yaw, pitch, dist, offsetY: 1.15, filter: f.id });
  };
  applyCam();

  const hud = document.createElement('div');
  hud.id = 'photo-hud';
  hud.className = 'photo-hud';
  hud.innerHTML = `
    <div class="photo-bar">
      <button class="gm-btn small" data-act="pose">ポーズ: 通常</button>
      <button class="gm-btn small" data-act="filter">フィルタ: 標準</button>
      <button class="gm-btn small" data-act="zin">寄る</button>
      <button class="gm-btn small" data-act="zout">引く</button>
      <button class="gm-btn primary" data-act="shutter">シャッター</button>
      <button class="gm-btn small" data-act="close">終了</button>
    </div>`;
  document.body.appendChild(hud);

  let dragging = false, lx = 0, ly = 0, closed = false;
  const onDown = (e: PointerEvent): void => { dragging = true; lx = e.clientX; ly = e.clientY; };
  const onMove = (e: PointerEvent): void => {
    if (!dragging) return;
    yaw -= (e.clientX - lx) * 0.007;
    pitch = Math.max(0.08, Math.min(1.1, pitch + (e.clientY - ly) * 0.005));
    lx = e.clientX; ly = e.clientY;
    applyCam();
  };
  const onUp = (): void => { dragging = false; };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); cleanup(); }
  };
  ctx.canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('keydown', onKey);

  const cleanup = (): void => {
    if (closed) return;
    closed = true;
    ctx.canvas.style.filter = 'none';
    ctx.onCamera(null);
    ctx.canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('keydown', onKey);
    hud.remove();
    ctx.onClose();
  };

  hud.addEventListener('click', async (e) => {
    const el = (e.target as HTMLElement).closest('button');
    if (!el) return;
    const act = el.getAttribute('data-act');
    if (act === 'close') { cleanup(); return; }
    if (act === 'pose') {
      poseIdx = (poseIdx + 1) % PHOTO_POSES.length;
      const p = PHOTO_POSES[poseIdx];
      el.textContent = `ポーズ: ${p.label}`;
      ctx.onPose(p.id);
    } else if (act === 'filter') {
      filterIdx = (filterIdx + 1) % PHOTO_FILTERS.length;
      el.textContent = `フィルタ: ${PHOTO_FILTERS[filterIdx].label}`;
      applyCam();
    } else if (act === 'zin') { dist = Math.max(2.6, dist - 0.8); applyCam(); }
    else if (act === 'zout') { dist = Math.min(14, dist + 0.8); applyCam(); }
    else if (act === 'shutter') {
      ctx.onShutter();
      const id = `ph_${Date.now()}_${ctx.speciesId}`;
      const fCss = PHOTO_FILTERS[filterIdx].css;
      let dataUrl = '';
      try {
        if (ctx.captureFrame) {
          dataUrl = ctx.captureFrame(fCss);
        } else if (fCss && fCss !== 'none') {
          const off = document.createElement('canvas');
          off.width = ctx.canvas.width;
          off.height = ctx.canvas.height;
          const g2 = off.getContext('2d');
          if (g2) {
            g2.filter = fCss;
            g2.drawImage(ctx.canvas, 0, 0);
            dataUrl = off.toDataURL('image/jpeg', 0.82);
          } else {
            dataUrl = ctx.canvas.toDataURL('image/jpeg', 0.82);
          }
        } else {
          dataUrl = ctx.canvas.toDataURL('image/jpeg', 0.82);
        }
      } catch { dataUrl = ''; }
      if (dataUrl) {
        await savePhotoBlob({ id, speciesId: ctx.speciesId, dataUrl, createdAt: Date.now() });
        ctx.onSaved(id);
      }
    }
  });
}

export async function openPhotoAlbum(ctx: {
  save: SaveData;
  onChange: () => void;
  onClose?: () => void;
}): Promise<void> {
  if (typeof document === 'undefined') return;
  document.getElementById('album-modal')?.remove();
  const photos = await listPhotoBlobs();
  const wrap = document.createElement('div');
  wrap.id = 'album-modal';
  wrap.className = 'gm-modal-backdrop';
  const grid = photos.length
    ? photos.map((p) => `
      <div class="gm-photo-card">
        <img src="${p.dataUrl}" alt="${SPECIES[p.speciesId]?.name ?? p.speciesId}" />
        <div><b>${SPECIES[p.speciesId]?.name ?? p.speciesId}</b></div>
        <div class="gm-btn-grp">
          <button class="gm-btn small primary" data-cover="${p.id}" data-sp="${p.speciesId}">図鑑表紙</button>
          <button class="gm-btn small" data-del="${p.id}">削除</button>
        </div>
      </div>`).join('')
    : '<p class="gm-muted">まだ写真がありません。フォトモードで撮影しましょう！</p>';
  wrap.innerHTML = `<div class="gm-modal"><h3>フォトアルバム（${photos.length} 枚）</h3><div class="gm-photo-grid">${grid}</div><div class="gm-actions"><button class="gm-btn" data-act="close">閉じる</button></div></div>`;
  document.body.appendChild(wrap);
  let closed = false;
  const close = (notify = true): void => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKey);
    wrap.remove();
    if (notify) ctx.onClose?.();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); close(true); }
  };
  window.addEventListener('keydown', onKey);
  wrap.addEventListener('click', async (e) => {
    const el = (e.target as HTMLElement).closest('button');
    if (!el) return;
    if (el.getAttribute('data-act') === 'close') { close(true); return; }
    const cov = el.getAttribute('data-cover');
    const sp = el.getAttribute('data-sp');
    if (cov && sp) {
      setDexCover(ctx.save, sp, cov);
      ctx.onChange();
      el.textContent = '設定済';
      return;
    }
    const del = el.getAttribute('data-del');
    if (del) {
      await deletePhotoBlob(del);
      close(false);
      void openPhotoAlbum(ctx);
    }
  });
}
