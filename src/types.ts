/** 当前锁的规格：W 位、数字 1..N、每次拨动走 D 格。 */
export interface LockConfig {
  readonly w: number;
  readonly n: number;
  readonly d: number;
}

export const CONFIG_LIMITS = {
  w: { min: 1, max: 1000 },
  n: { min: 1, max: 100000 },
  d: { min: 1, max: 100000 },
} as const;

export function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}
