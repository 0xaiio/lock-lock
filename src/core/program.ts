import type { Analysis, PairCost } from './lock';
import { effectiveStep, pairCost } from './lock';
import type { DemoAction } from './demo';

/**
 * 自定义程序这一层只做三件事：把学生程序的输出解析成「答案 + 操作轨迹」，
 * 把轨迹在数字环上重放一遍验证真伪，再和标准解法的路径并排比较。
 * 编译与执行在本地服务里（server/programLab.ts），这里全是纯函数，方便测试。
 */

/** 一条轨迹：把某个数字盘向前（+1）或向后（-1）拨一次。 */
export interface TraceOp {
  readonly dial: number;
  readonly direction: 'forward' | 'backward';
}

export interface ParsedProgramOutput {
  /** 程序算出来的答案：非负整数或 `Impossible`；认不出来时为空串。 */
  readonly answer: string;
  readonly ops: readonly TraceOp[];
  /** 解析时发现的可疑之处，界面上照原样展示，不做静默修补。 */
  readonly notes: readonly string[];
}

export const IMPOSSIBLE = 'Impossible';

/** 程序输出协议：答案占一行，之后每行 `下标 方向`（下标从 0 开始，方向 ±1 或 forward/backward）。 */
const OP_LINE = /^(\d+)\s+(?:([+-]?1)|(forward|backward|f|b))$/i;
const ANSWER_LINE = /^(?:\d+|impossible)$/i;

export function parseProgramOutput(stdout: string): ParsedProgramOutput {
  const notes: string[] = [];
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');

  const ops: TraceOp[] = [];
  let answer = '';
  let sawAnswerAfterOps = false;

  for (const line of lines) {
    const opMatch = OP_LINE.exec(line);
    if (opMatch !== null) {
      const dial = Number(opMatch[1]);
      const token = (opMatch[2] ?? opMatch[3] ?? '').toLowerCase();
      const direction =
        token === '1' || token === '+1' || token === 'forward' || token === 'f'
          ? 'forward'
          : 'backward';
      ops.push({ dial, direction });
      continue;
    }

    if (ANSWER_LINE.test(line)) {
      if (ops.length > 0) sawAnswerAfterOps = true;
      if (answer !== '') {
        notes.push(`输出里有不止一行答案（「${answer}」与「${line}」），按后出现的算。`);
      }
      answer = line.toUpperCase() === IMPOSSIBLE.toUpperCase() ? IMPOSSIBLE : line;
      continue;
    }

    notes.push(`无法识别的一行输出：「${line}」，已忽略。`);
  }

  if (sawAnswerAfterOps) {
    notes.push('操作轨迹出现在答案之前：协议要求先打印答案，再打印轨迹。');
  }
  if (answer === '' && lines.length > 0) {
    notes.push('没有在输出里找到答案行（应为整数或 Impossible）。');
  }

  return { answer, ops, notes };
}

export interface ReplayResult {
  /** 按轨迹拨完之后的数字串。 */
  readonly digits: readonly number[];
  /** 轨迹是否真的把这一串拨成了左右对称。 */
  readonly symmetric: boolean;
  readonly steps: number;
  /** 轨迹本身是否合法（下标在范围内、动作只走一步）。 */
  readonly valid: boolean;
  readonly error: string | null;
}

/** 在环上重放轨迹：不依赖任何求解逻辑，只按学生写的操作一步步拨。 */
export function replayTrace(
  digits: readonly number[],
  ops: readonly TraceOp[],
  n: number,
  d: number,
): ReplayResult {
  const next = [...digits];
  const step = effectiveStep(n, d);

  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index];
    if (op === undefined) continue;
    if (!Number.isInteger(op.dial) || op.dial < 0 || op.dial >= next.length) {
      return {
        digits: next,
        symmetric: isSymmetric(next),
        steps: index,
        valid: false,
        error: `第 ${index + 1} 步要拨第 ${op.dial + 1} 位，超出了这串密码的范围（共 ${next.length} 位）。`,
      };
    }
    const current = next[op.dial] ?? 1;
    const delta = op.direction === 'forward' ? step : -step;
    next[op.dial] = ((((current - 1 + delta) % n) + n) % n) + 1;
  }

  return {
    digits: next,
    symmetric: isSymmetric(next),
    steps: ops.length,
    valid: true,
    error: null,
  };
}

export function isSymmetric(digits: readonly number[]): boolean {
  for (let left = 0, right = digits.length - 1; left < right; left += 1, right -= 1) {
    if (digits[left] !== digits[right]) return false;
  }
  return true;
}

export type CompareVerdict =
  /** 同样是最少步数，路径一致（逐步相同）。 */
  | 'match'
  /** 结果正确但路径与标准解法不同（同样步数）。 */
  | 'same-cost'
  /** 结果正确但多拨了。 */
  | 'longer'
  /** 拨完不是回文：轨迹本身错了。 */
  | 'broken'
  /** 没给出轨迹，只能比答案。 */
  | 'answer-only'
  /** 答案与标准答案不同。 */
  | 'wrong-answer';

export interface PathComparison {
  readonly verdict: CompareVerdict;
  readonly expectedCost: number;
  readonly traceCost: number;
  /** 第一条与标准路径不同的步（0 基），完全一致时为 -1。 */
  readonly firstDivergence: number;
  /** 前几步的对齐情况，供界面并排列出。 */
  readonly steps: readonly {
    readonly index: number;
    readonly mine: TraceOp | null;
    readonly standard: TraceOp | null;
    readonly same: boolean;
  }[];
  readonly summary: string;
}

/** 把标准解法的脚本展开成与轨迹同构的操作列表（只取「拨动」动作）。 */
export function standardOps(analysis: Analysis): TraceOp[] {
  const ops: TraceOp[] = [];
  for (const pair of analysis.pairs) {
    if (!pair.reachable) break;
    for (let step = 0; step < pair.cost; step += 1) {
      ops.push({
        dial: pair.leftIndex,
        direction: pair.direction === 'backward' ? 'backward' : 'forward',
      });
    }
  }
  return ops;
}

export function comparePaths(
  analysis: Analysis,
  answer: string,
  ops: readonly TraceOp[],
  replay: ReplayResult | null,
  maxSteps = 12,
): PathComparison {
  const expected = analysis.palindrome ? 0 : analysis.total;
  const expectedAnswer = analysis.impossible ? IMPOSSIBLE : String(expected);
  const standard = standardOps(analysis);
  const traceCost = ops.length;

  const steps: { index: number; mine: TraceOp | null; standard: TraceOp | null; same: boolean }[] =
    [];
  let firstDivergence = -1;
  const limit = Math.min(maxSteps, Math.max(standard.length, ops.length));
  for (let index = 0; index < limit; index += 1) {
    const mine = ops[index] ?? null;
    const theirs = standard[index] ?? null;
    const same =
      mine !== null &&
      theirs !== null &&
      mine.dial === theirs.dial &&
      mine.direction === theirs.direction;
    if (!same && firstDivergence < 0) firstDivergence = index;
    steps.push({ index, mine, standard: theirs, same });
  }

  const answerMatches = answer.toUpperCase() === expectedAnswer.toUpperCase();

  if (!answerMatches) {
    return {
      verdict: 'wrong-answer',
      expectedCost: expected,
      traceCost,
      firstDivergence,
      steps,
      summary: `你的程序答 ${answer === '' ? '（没有输出）' : answer}，标准答案是 ${expectedAnswer}。`,
    };
  }

  if (ops.length === 0) {
    return {
      verdict: 'answer-only',
      expectedCost: expected,
      traceCost,
      firstDivergence: -1,
      steps: [],
      summary:
        expected === 0
          ? '答案正确（这一串本来就对称，0 次拨动），但程序没有输出操作轨迹，只能比答案。'
          : '答案正确，但程序没有输出操作轨迹，只能比答案；想要过程对比，请按协议在答案后打印每一步。',
    };
  }

  if (replay === null || !replay.valid) {
    return {
      verdict: 'broken',
      expectedCost: expected,
      traceCost,
      firstDivergence,
      steps,
      summary: replay?.error ?? '轨迹不合法。',
    };
  }

  if (!replay.symmetric) {
    return {
      verdict: 'broken',
      expectedCost: expected,
      traceCost,
      firstDivergence,
      steps,
      summary: `按你的轨迹拨完是 ${replay.digits.join(' ')}，还不是左右对称，所以这条轨迹对不上你算出的答案。`,
    };
  }

  if (traceCost < expected) {
    return {
      verdict: 'broken',
      expectedCost: expected,
      traceCost,
      firstDivergence,
      steps,
      summary: `你的轨迹只用 ${traceCost} 次就拨成了对称，比标准解法的 ${expected} 次还少 —— 这说明它和答案对不上，多半是轨迹没按协议打印完整。`,
    };
  }

  if (traceCost > expected) {
    return {
      verdict: 'longer',
      expectedCost: expected,
      traceCost,
      firstDivergence,
      steps,
      summary: `结果是对的，但拨了 ${traceCost} 次，比标准解法多 ${traceCost - expected} 次（绕远路了）。`,
    };
  }

  return {
    verdict: firstDivergence < 0 ? 'match' : 'same-cost',
    expectedCost: expected,
    traceCost,
    firstDivergence,
    steps,
    summary:
      firstDivergence < 0
        ? `和标准解法逐步一致：同样 ${expected} 次，每一步都拨的同一位、同一方向。`
        : `同样 ${expected} 次，但第 ${firstDivergence + 1} 步开始走了不同的路：你拨第 ${(ops[firstDivergence]?.dial ?? 0) + 1} 位，标准拨第 ${(standard[firstDivergence]?.dial ?? 0) + 1} 位。`,
  };
}

/** 哪位数字属于哪一对；中间位（W 为奇数时）没有镜像对，返回 -1。 */
export function pairIndexOfDial(analysis: Analysis, dial: number): number {
  for (const pair of analysis.pairs) {
    if (pair.leftIndex === dial || pair.rightIndex === dial) return pair.index;
  }
  return -1;
}

/**
 * 把学生的操作轨迹包装成演示脚本：形状与标准解法一致，
 * 因此自动/单步播放器、轨道、进度条都能直接复用。
 */
export function buildTracePlan(ops: readonly TraceOp[], analysis: Analysis): DemoAction[] {
  if (ops.length === 0) {
    return [
      {
        kind: 'done',
        total: 0,
        note: '你的程序没有输出操作轨迹，这一串密码已经不需要再拨。',
      },
    ];
  }

  const actions: DemoAction[] = [];
  let running = 0;
  let lastPair = -1;

  for (const op of ops) {
    const pairIndex = pairIndexOfDial(analysis, op.dial);
    if (pairIndex !== lastPair) {
      const pair = pairIndex < 0 ? undefined : analysis.pairs[pairIndex];
      const label =
        pair === undefined
          ? `第 ${op.dial + 1} 位（中间位，没有镜像位）`
          : `第 ${pairIndex + 1} 对 ${pair.a} ↔ ${pair.b}`;
      actions.push({
        kind: 'pair',
        pairIndex: Math.max(pairIndex, 0),
        note: `${label}：按你程序的轨迹继续拨。`,
      });
      lastPair = pairIndex;
    }
    running += 1;
    actions.push({
      kind: 'op',
      pairIndex: Math.max(pairIndex, 0),
      dial: op.dial,
      direction: op.direction,
      runningCost: running,
    });
  }

  actions.push({
    kind: 'done',
    total: running,
    note: `你的程序一共拨了 ${running} 次，密码左右对称。`,
  });
  return actions;
}

/** 界面要展示的「这一段轨道」：给定某一位，找出它与镜像位的代价信息。 */
export function pairForDial(analysis: Analysis, dial: number): PairCost | null {
  const index = pairIndexOfDial(analysis, dial);
  const pair = index < 0 ? undefined : analysis.pairs[index];
  if (pair === undefined) return null;
  return pairCost(pair.a, pair.b, analysis.n, analysis.d);
}

/* ---------- 与本地编译服务之间的数据契约 ---------- */

export interface LabHealth {
  readonly ok: boolean;
  /** 探测到的编译器命令行，例如 `g++ (GCC) 16.2.0`；没装就是 null。 */
  readonly compiler: string | null;
  readonly maxSourceKb: number;
  readonly compileTimeoutMs: number;
  readonly runTimeoutMs: number;
}

export interface CompileReply {
  readonly ok: boolean;
  readonly programId: string | null;
  readonly compiler: string;
  /** 编译器的原话（stderr + stdout），编译失败时就是拒绝理由。 */
  readonly diagnostics: string;
  readonly ms: number;
}

export interface RunReply {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr: string;
  readonly ms: number;
  readonly exitCode: number | null;
  /** 输出超过服务端上限（4 MB）被截断，末尾半行已丢弃。 */
  readonly truncated?: boolean;
  readonly error: string | null;
}

/** 一次「拿程序跑某个输入」的完整结果，界面直接用它渲染一行对比。 */
export interface CaseRun {
  readonly name: string;
  readonly input: string;
  readonly expected: string;
  readonly actual: string;
  readonly parsed: ParsedProgramOutput;
  readonly error: string | null;
  readonly ms: number;
}
