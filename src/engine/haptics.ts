/**
 * 触覚フィードバック（Haptics）。navigator.vibrate と Gamepad vibrationActuator の両方に対応し、
 * Node テスト環境や非対応ブラウザでも安全に無動作となる。
 */
export type HapticPattern = 'light' | 'medium' | 'heavy' | 'success';

const VIBRATE_MS: Record<HapticPattern, number | number[]> = {
  light: 12,
  medium: 26,
  heavy: [35, 25, 55],
  success: [18, 35, 24],
};

const PAD_PARAMS: Record<HapticPattern, { duration: number; strong: number; weak: number }> = {
  light: { duration: 40, strong: 0.12, weak: 0.25 },
  medium: { duration: 85, strong: 0.35, weak: 0.45 },
  heavy: { duration: 160, strong: 0.85, weak: 0.65 },
  success: { duration: 110, strong: 0.4, weak: 0.7 },
};

export function hapticPulse(pattern: HapticPattern, enabled = true): void {
  if (!enabled || typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(VIBRATE_MS[pattern]);
    }
  } catch { /* noop */ }
  try {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    const p = PAD_PARAMS[pattern];
    for (const pad of pads) {
      const act = (pad as unknown as { vibrationActuator?: { playEffect?: (t: string, o: Record<string, number>) => Promise<unknown> } } | null)?.vibrationActuator;
      if (pad?.connected && act?.playEffect) {
        void act.playEffect('dual-rumble', {
          startDelay: 0,
          duration: p.duration,
          weakMagnitude: p.weak,
          strongMagnitude: p.strong,
        });
        break;
      }
    }
  } catch { /* noop */ }
}
