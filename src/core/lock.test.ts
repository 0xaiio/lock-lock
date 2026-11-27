import { describe, expect, it } from 'vitest';
import {
  analyze,
  applyOperation,
  effectiveStep,
  formatAnswer,
  forwardDigit,
  gcd,
  minCostByWalk,
  normalizeDigits,
  orbitOf,
  pairCost,
  pairCostByWalk,
  randomDigits,
} from './lock';
import { parseLockInput } from './testset';
import { OFFICIAL_CASES } from './__fixtures__/officialCases';

/** 固定种子的伪随机数，保证对拍可复现。 */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('基础数学', () => {
  it('gcd 处理 0 与普通情形', () => {
    expect(gcd(8, 3)).toBe(1);
    expect(gcd(8, 4)).toBe(4);
    expect(gcd(10, 0)).toBe(10);
    expect(gcd(0, 7)).toBe(7);
  });

  it('步长按环长取模，N = 1 时恒为 0', () => {
    expect(effectiveStep(8, 3)).toBe(3);
    expect(effectiveStep(8, 11)).toBe(3);
    expect(effectiveStep(8, 8)).toBe(0);
    expect(effectiveStep(1, 5)).toBe(0);
  });
});

describe('样例里的数字', () => {
  it('同色数字不需要拨动，向前向后都是 0 次', () => {
    expect(pairCost(5, 5, 8, 3)).toEqual({
      reachable: true,
      forward: 0,
      backward: 0,
      cost: 0,
      orbitSize: 8,
    });
  });

  it('样例一第 1 对：1 向前 1 次到 4，向后 7 次', () => {
    expect(pairCost(1, 4, 8, 3)).toEqual({
      reachable: true,
      forward: 1,
      backward: 7,
      cost: 1,
      orbitSize: 8,
    });
  });

  it('样例一第 2 对：2 向前 2 次到 8', () => {
    expect(pairCost(2, 8, 8, 3).cost).toBe(2);
  });

  it('样例二：1 与 4 在 N=4、D=2 时不同轨道', () => {
    expect(pairCost(1, 4, 4, 2).reachable).toBe(false);
    expect(orbitOf(1, 4, 2)).toEqual([1, 3]);
  });

  it('样例一整体结果为 3', () => {
    expect(formatAnswer(analyze([1, 2, 8, 8, 4], 8, 3))).toBe('3');
  });

  it('补充样例结果为 3', () => {
    expect(formatAnswer(analyze([1, 4, 5, 5, 4], 5, 4))).toBe('3');
  });
});

describe('边界条件', () => {
  it('W = 1 时没有镜像对，答案恒为 0', () => {
    expect(formatAnswer(analyze([1], 10, 10))).toBe('0');
  });

  it('N = 1 时所有数字都是 1，答案 0', () => {
    expect(formatAnswer(analyze([1, 1, 1, 1, 1], 1, 3))).toBe('0');
  });

  it('D 是 N 的倍数时步长为 0，不同数字不可达', () => {
    expect(formatAnswer(analyze([1, 1, 2], 5, 10))).toBe('Impossible');
  });

  it('本来就对称的密码需要 0 次操作', () => {
    const analysis = analyze([3, 4, 3], 8, 3);
    expect(analysis.palindrome).toBe(true);
    expect(analysis.total).toBe(0);
  });

  it('奇数位时中间一位不参与配对', () => {
    const analysis = analyze([1, 2, 3, 2, 1], 8, 3);
    expect(analysis.pairs).toHaveLength(2);
    expect(analysis.total).toBe(0);
  });
});

describe('与逐格行走的参考实现对拍', () => {
  it('官方用例里每一对两种算法一致', () => {
    for (const testCase of OFFICIAL_CASES) {
      const parsed = parseLockInput(testCase.input);
      expect(parsed, testCase.name).not.toBeNull();
      if (!parsed) continue;
      for (let i = 0; i < Math.floor(parsed.w / 2); i += 1) {
        const a = parsed.digits[i] ?? 1;
        const b = parsed.digits[parsed.w - 1 - i] ?? 1;
        const fast = pairCost(a, b, parsed.n, parsed.d);
        const walk = minCostByWalk(a, b, parsed.n, parsed.d);
        const expected = fast.reachable ? fast.cost : null;
        expect(walk, `${testCase.name} 第 ${i + 1} 对`).toBe(expected);
        expect(pairCostByWalk(b, a, parsed.n, parsed.d)).toBe(
          fast.reachable ? (fast.forward === 0 ? 0 : fast.backward) : null,
        );
      }
    }
  });

  it('随机参数下两种算法一致', () => {
    const random = seeded(20261125);
    for (let round = 0; round < 2000; round += 1) {
      const n = 1 + Math.floor(random() * 60);
      const d = 1 + Math.floor(random() * 120);
      const a = 1 + Math.floor(random() * n);
      const b = 1 + Math.floor(random() * n);
      const fast = pairCost(a, b, n, d);
      const walk = minCostByWalk(a, b, n, d);
      expect(walk, `n=${n} d=${d} a=${a} b=${b}`).toBe(fast.reachable ? fast.cost : null);
      if (fast.reachable) {
        expect(fast.cost).toBeLessThanOrEqual(Math.floor(fast.orbitSize / 2));
        // 向前 forward 次确实到达 b
        expect(forwardDigit(a, fast.forward, n, d)).toBe(b);
        // 向后 backward 次同样到达 b
        expect(forwardDigit(a, -fast.backward, n, d)).toBe(b);
      }
    }
  });
});

describe('拨动与轨道', () => {
  it('拨动一次等于向前走 D 格并绕环', () => {
    expect(applyOperation([1, 2, 8, 8, 4], 0, 1, 8, 3)).toEqual([4, 2, 8, 8, 4]);
    expect(applyOperation([8], 0, 1, 8, 3)).toEqual([3]);
    expect(applyOperation([1], 0, -1, 8, 3)).toEqual([6]);
  });

  it('连续 k 次拨动与一次走 k 步一致', () => {
    let digits = [1];
    for (let i = 0; i < 5; i += 1) digits = applyOperation(digits, 0, 1, 8, 3);
    expect(digits).toEqual([forwardDigit(1, 5, 8, 3)]);
  });

  it('轨道长度等于 N / gcd(N, D)', () => {
    expect(orbitOf(1, 8, 3)).toHaveLength(8);
    expect(orbitOf(6, 8, 4)).toEqual([6, 2]);
    expect(orbitOf(1, 1, 3)).toEqual([1]);
  });
});

describe('输入整理', () => {
  it('长度与范围都被修正', () => {
    expect(normalizeDigits([1, 99, 0], 4, 8)).toEqual([1, 8, 1, 1]);
    expect(normalizeDigits([], 2, 5)).toEqual([1, 1]);
  });

  it('随机密码落在 1..N', () => {
    const digits = randomDigits(500, 7, seeded(7));
    expect(digits.every((digit) => digit >= 1 && digit <= 7)).toBe(true);
  });
});

describe('官方用例回归', () => {
  it('22 个 public + hidden 用例全部与 .out 一致', () => {
    expect(OFFICIAL_CASES).toHaveLength(22);
    for (const testCase of OFFICIAL_CASES) {
      const parsed = parseLockInput(testCase.input);
      expect(parsed, testCase.name).not.toBeNull();
      if (!parsed) continue;
      const actual = formatAnswer(analyze(parsed.digits, parsed.n, parsed.d));
      expect(actual, testCase.name).toBe(testCase.output);
    }
  });
});
