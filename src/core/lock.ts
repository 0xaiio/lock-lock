/**
 * 题目 000001「密码锁 / 对称打乱」的核心模型。
 *
 * 轮盘上的数字是 1..N 的环，一次「拨动操作」把某一位向前或向后移动 D 格。
 * 把第 i 位记为 x_i，则操作等价于在模 N 的环上加减 D（位置用 0 基）。
 *
 * 关键量：g = gcd(N, D)，轨道长度 m = N / g。
 * 从 a 出发能到达的位数恰好是 a 所在的模 g 同余类，共 m 个；
 * 因此 a、b 可互达 <=> (b - a) % g === 0，此时需要的操作数
 * 向前 k 次、向后 m - k 次，取小者即为该对的最小代价。
 *
 * 本文件只做纯计算，不依赖 DOM，便于单元测试与判题台复用。
 */

export type Direction = 'forward' | 'backward' | 'none';

export interface PairAnalysis {
  /** 第几对（从 0 开始，按从左到右的镜像顺序）。 */
  readonly index: number;
  readonly leftIndex: number;
  readonly rightIndex: number;
  readonly a: number;
  readonly b: number;
  readonly reachable: boolean;
  /** 该对所在轨道的长度 N / g。 */
  readonly orbitSize: number;
  /** 只拨左边那位：向前需要的操作数。 */
  readonly forward: number;
  /** 只拨左边那位：向后需要的操作数。 */
  readonly backward: number;
  readonly direction: Direction;
  /** 该对的代价，不可达时为 -1。 */
  readonly cost: number;
}

export interface Analysis {
  readonly n: number;
  /** 用户输入的 D。 */
  readonly d: number;
  /** 实际生效的步长 D % N。 */
  readonly step: number;
  readonly g: number;
  readonly orbitSize: number;
  readonly pairs: readonly PairAnalysis[];
  /** 总操作数，不可达时为 -1。 */
  readonly total: number;
  readonly impossible: boolean;
  readonly palindrome: boolean;
  /** 第一对不可达的镜像对，便于界面定位失败原因。 */
  readonly blockedPair: PairAnalysis | null;
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/** D 在环上的等价步长。N 为 1 时环只有一格，步长恒为 0。 */
export function effectiveStep(n: number, d: number): number {
  if (n <= 1) return 0;
  return ((d % n) + n) % n;
}

function modInverse(a: number, m: number): number {
  // 扩展欧几里得；调用前保证 gcd(a, m) === 1。
  let oldR = ((a % m) + m) % m;
  let r = m;
  let oldS = 1;
  let s = 0;
  while (r !== 0) {
    const q = Math.floor(oldR / r);
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
  }
  return ((oldS % m) + m) % m;
}

/** 0 基位置：向前走 k 步的结果。 */
export function forwardDigit(digit: number, k: number, n: number, d: number): number {
  const step = effectiveStep(n, d);
  const pos = (((digit - 1 + k * step) % n) + n) % n;
  return pos + 1;
}

export interface PairCost {
  readonly reachable: boolean;
  readonly forward: number;
  readonly backward: number;
  readonly cost: number;
  readonly orbitSize: number;
}

/**
 * 一对数字 (a, b) 的最小代价。左侧 A 向前 k 次与向后 m - k 次等价，
 * 因为向前 k 次到达 B 时，B 向后 k 次也回到 A。
 */
export function pairCost(a: number, b: number, n: number, d: number): PairCost {
  const step = effectiveStep(n, d);
  const g = gcd(n, step) || n; // gcd(n, 0) === n
  const orbitSize = n / g;

  if (a === b) {
    return { reachable: true, forward: 0, backward: 0, cost: 0, orbitSize };
  }
  if ((((b - a) % g) + g) % g !== 0) {
    return { reachable: false, forward: -1, backward: -1, cost: -1, orbitSize };
  }

  const m = orbitSize;
  const diff = ((b - a) / g) % m;
  const forward = m === 1 ? 0 : (((diff * modInverse(step / g, m)) % m) + m) % m;
  return {
    reachable: true,
    forward,
    backward: m - forward,
    cost: Math.min(forward, m - forward),
    orbitSize: m,
  };
}

/** 沿着环从 start 向前枚举轨道上的数字（1 基），最多 cap 个。 */
export function orbitOf(start: number, n: number, d: number, cap = 64): number[] {
  const step = effectiveStep(n, d);
  const size = n / (gcd(n, step) || n);
  const limit = Math.min(size, cap);
  const out: number[] = [];
  let pos = start - 1;
  for (let i = 0; i < limit; i += 1) {
    out.push(pos + 1);
    pos = (pos + step) % n;
  }
  return out;
}

/** 题目标准解法：逐对求最小代价并累加。 */
export function analyze(digits: readonly number[], n: number, d: number): Analysis {
  const step = effectiveStep(n, d);
  const g = gcd(n, step) || n;
  const orbitSize = n / g;
  const pairs: PairAnalysis[] = [];
  let total = 0;
  let blockedPair: PairAnalysis | null = null;

  for (let i = 0; i < Math.floor(digits.length / 2); i += 1) {
    const leftIndex = i;
    const rightIndex = digits.length - 1 - i;
    const a = digits[leftIndex] ?? 1;
    const b = digits[rightIndex] ?? 1;
    const cost = pairCost(a, b, n, d);
    const direction: Direction =
      cost.cost === 0 ? 'none' : cost.forward <= cost.backward ? 'forward' : 'backward';

    const pair: PairAnalysis = {
      index: i,
      leftIndex,
      rightIndex,
      a,
      b,
      reachable: cost.reachable,
      orbitSize: cost.orbitSize,
      forward: cost.forward,
      backward: cost.backward,
      direction,
      cost: cost.cost,
    };
    pairs.push(pair);
    if (!cost.reachable) {
      blockedPair ??= pair;
    } else {
      total += cost.cost;
    }
  }

  const palindrome = digits.every((digit, i) => digit === digits[digits.length - 1 - i]);

  return {
    n,
    d,
    step,
    g,
    orbitSize,
    pairs,
    total: blockedPair ? -1 : total,
    impossible: blockedPair !== null,
    palindrome,
    blockedPair,
  };
}

/** 输出格式与题目一致：整数或 Impossible。 */
export function formatAnswer(analysis: Analysis): string {
  return analysis.impossible ? 'Impossible' : String(analysis.total);
}

/**
 * 参考实现的逐格行走版本，只用于交叉验证：
 * 向前直到命中目标或绕回起点。
 */
export function pairCostByWalk(a: number, b: number, n: number, d: number): number | null {
  if (a === b) return 0;
  const step = effectiveStep(n, d);
  const start = a - 1;
  let cur = start;
  for (let t = 1; t <= n; t += 1) {
    cur = (cur + step) % n;
    if (cur === b - 1) return t;
    if (cur === start) return null;
    if (step === 0) return null;
  }
  return null;
}

/** 与 pairCost 对拍用：返回 min(向前, 向后)，不可达返回 null。 */
export function minCostByWalk(a: number, b: number, n: number, d: number): number | null {
  if (a === b) return 0;
  const f = pairCostByWalk(a, b, n, d);
  if (f === null) return null;
  const orbitSize = n / (gcd(n, effectiveStep(n, d)) || n);
  return Math.min(f, orbitSize - f);
}

/** 拨动一次：把第 index 位向前（delta=+1）或向后（delta=-1）拨 D 格。 */
export function applyOperation(
  digits: readonly number[],
  index: number,
  delta: 1 | -1,
  n: number,
  d: number,
): number[] {
  const next = [...digits];
  const current = next[index] ?? 1;
  next[index] = forwardDigit(current, delta, n, d);
  return next;
}

/** 把密码串修正到当前规格下合法：长度 W，数字落在 1..N。 */
export function normalizeDigits(digits: readonly number[], w: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < w; i += 1) {
    const raw = digits[i] ?? 1;
    out.push(Math.min(n, Math.max(1, Math.round(raw))));
  }
  return out;
}

/** 一组均匀随机的密码（用于「随机」按钮）。 */
export function randomDigits(w: number, n: number, random: () => number = Math.random): number[] {
  return Array.from({ length: w }, () => Math.floor(random() * n) + 1);
}
