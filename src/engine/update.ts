/**
 * 安全なバージョン更新通知（DESIGN §7.1）。
 * プレイ中は勝手にリロードせず、新しいビルドを見つけたら控えめなバナーで更新を提案する。
 */
const BASE = import.meta.env?.BASE_URL ?? '/';

let bannerEl: HTMLDivElement | null = null;
let lastCheck = 0;

export async function checkForAppUpdate(currentBuild: string): Promise<string | null> {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') return null;
  const now = Date.now();
  if (now - lastCheck < 15_000) return null;
  lastCheck = now;
  try {
    const res = await fetch(`${BASE}version.json?t=${now}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { build?: string };
    if (data.build && data.build !== currentBuild) {
      return data.build;
    }
    return null;
  } catch {
    return null;
  }
}

export function showUpdateBanner(newBuild: string, onReload?: () => void): void {
  if (typeof document === 'undefined') return;
  if (bannerEl) {
    bannerEl.remove();
    bannerEl = null;
  }
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:95;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:rgba(12,26,44,0.94);border:1.5px solid #7de6ff;color:#eef8ff;font-size:12px;font-weight:700;box-shadow:0 8px 28px rgba(0,0,0,0.6)';
  const txt = document.createElement('span');
  txt.textContent = `新しい版（${newBuild}）が公開されました`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = '更新する';
  btn.style.cssText = 'background:#3a90e8;color:#fff;border:none;border-radius:999px;padding:5px 12px;font-weight:800;font-size:12px;cursor:pointer';
  btn.onclick = () => {
    onReload?.();
    if (typeof location !== 'undefined') location.reload();
  };
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'あとで';
  close.style.cssText = 'background:transparent;color:#bcd8ee;border:1px solid rgba(255,255,255,0.28);border-radius:999px;padding:4px 10px;font-size:11px;cursor:pointer';
  close.onclick = () => {
    el.remove();
    bannerEl = null;
  };
  el.append(txt, btn, close);
  document.body.appendChild(el);
  bannerEl = el;
}
