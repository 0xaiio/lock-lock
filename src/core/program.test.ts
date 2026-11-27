import { describe, expect, it } from 'vitest';
import { analyze } from './lock';
import {
  buildTracePlan,
  comparePaths,
  parseProgramOutput,
  pairForDial,
  pairIndexOfDial,
  replayTrace,
  standardOps,
  type TraceOp,
} from './program';

const sample = analyze([1, 2, 8, 8, 4], 8, 3);

describe('parseProgramOutput', () => {
  it('只打印答案时，拿得到答案、没有轨迹', () => {
    const parsed = parseProgramOutput('3\n');
    expect(parsed.answer).toBe('3');
    expect(parsed.ops).toEqual([]);
    expect(parsed.notes).toEqual([]);
  });

  it('答案之后逐行打印轨迹', () => {
    const parsed = parseProgramOutput('3\n0 1\n1 1\n1 1\n');
    expect(parsed.answer).toBe('3');
    expect(parsed.ops).toEqual<TraceOp[]>([
      { dial: 0, direction: 'forward' },
      { dial: 1, direction: 'forward' },
      { dial: 1, direction: 'forward' },
    ]);
    expect(parsed.notes).toEqual([]);
  });

  it('兼容 -1 / forward / backward 这几种方向写法', () => {
    const parsed = parseProgramOutput('4\n1 -1\n2 forward\n3 backward\n0 +1\n');
    expect(parsed.ops).toEqual<TraceOp[]>([
      { dial: 1, direction: 'backward' },
      { dial: 2, direction: 'forward' },
      { dial: 3, direction: 'backward' },
      { dial: 0, direction: 'forward' },
    ]);
  });

  it('Impossible 也是合法答案', () => {
    const parsed = parseProgramOutput('Impossible\n');
    expect(parsed.answer).toBe('Impossible');
  });

  it('认不出的行记成提醒，不静默丢弃', () => {
    const parsed = parseProgramOutput('3\n第 1 位拨一下\n0 1\n');
    expect(parsed.answer).toBe('3');
    expect(parsed.ops).toHaveLength(1);
    expect(parsed.notes.join()).toContain('无法识别的一行输出');
  });

  it('轨迹写在答案之前会被指出来', () => {
    const parsed = parseProgramOutput('0 1\n3\n');
    expect(parsed.notes.join()).toContain('操作轨迹出现在答案之前');
  });
});

describe('replayTrace', () => {
  it('按轨迹拨完得到对称的一串', () => {
    const ops: TraceOp[] = [
      { dial: 0, direction: 'forward' },
      { dial: 1, direction: 'forward' },
      { dial: 1, direction: 'forward' },
    ];
    const replay = replayTrace([1, 2, 8, 8, 4], ops, 8, 3);
    expect(replay.valid).toBe(true);
    expect(replay.symmetric).toBe(true);
    expect(replay.digits).toEqual([4, 8, 8, 8, 4]);
    expect(replay.steps).toBe(3);
  });

  it('下标越界的轨迹直接判为非法', () => {
    const replay = replayTrace([1, 2, 8, 8, 4], [{ dial: 9, direction: 'forward' }], 8, 3);
    expect(replay.valid).toBe(false);
    expect(replay.error).toContain('超出了这串密码的范围');
  });

  it('拨完不对称时如实报告', () => {
    const replay = replayTrace([1, 2, 8, 8, 4], [{ dial: 0, direction: 'forward' }], 8, 3);
    expect(replay.valid).toBe(true);
    expect(replay.symmetric).toBe(false);
  });
});

describe('comparePaths', () => {
  it('和标准解法逐步一致', () => {
    const ops = standardOps(sample);
    const replay = replayTrace([1, 2, 8, 8, 4], ops, 8, 3);
    const result = comparePaths(sample, '3', ops, replay);
    expect(result.verdict).toBe('match');
    expect(result.firstDivergence).toBe(-1);
    expect(result.expectedCost).toBe(3);
    expect(result.summary).toContain('逐步一致');
  });

  it('答案对、步数一样但路径不同', () => {
    // 第 1 对向前 1 次换成向后 7 次，再补两个向前——步数变成 9，会被判成 longer，
    // 这里构造一条「同代价不同首步」的路径：先拨第 2 对，再拨第 1 对。
    const ops: TraceOp[] = [
      { dial: 1, direction: 'forward' },
      { dial: 1, direction: 'forward' },
      { dial: 0, direction: 'forward' },
    ];
    const replay = replayTrace([1, 2, 8, 8, 4], ops, 8, 3);
    expect(replay.digits).toEqual([4, 8, 8, 8, 4]);
    const result = comparePaths(sample, '3', ops, replay);
    expect(result.verdict).toBe('same-cost');
    expect(result.firstDivergence).toBe(0);
    expect(result.summary).toContain('第 1 步开始走了不同的路');
  });

  it('答案对但多拨了', () => {
    const ops: TraceOp[] = [
      ...standardOps(sample),
      { dial: 0, direction: 'forward' },
      { dial: 0, direction: 'backward' },
    ];
    const replay = replayTrace([1, 2, 8, 8, 4], ops, 8, 3);
    const result = comparePaths(sample, '3', ops, replay);
    expect(result.verdict).toBe('longer');
    expect(result.traceCost).toBe(5);
    expect(result.summary).toContain('多 2 次');
  });

  it('轨迹拨完不对称就是错的', () => {
    const ops: TraceOp[] = [{ dial: 0, direction: 'forward' }];
    const replay = replayTrace([1, 2, 8, 8, 4], ops, 8, 3);
    const result = comparePaths(sample, '3', ops, replay);
    expect(result.verdict).toBe('broken');
    expect(result.summary).toContain('还不是左右对称');
  });

  it('没给轨迹时只能比答案', () => {
    const result = comparePaths(sample, '3', [], null);
    expect(result.verdict).toBe('answer-only');
    expect(result.summary).toContain('只能比答案');
  });

  it('答案不一样直接指出', () => {
    const result = comparePaths(sample, '4', [], null);
    expect(result.verdict).toBe('wrong-answer');
    expect(result.summary).toContain('标准答案是 3');
  });

  it('本来对称的串，0 次也算答案对比通过', () => {
    const symmetric = analyze([4, 8, 8, 8, 4], 8, 3);
    const result = comparePaths(symmetric, '0', [], replayTrace([4, 8, 8, 8, 4], [], 8, 3));
    expect(result.verdict).toBe('answer-only');
    expect(result.summary).toContain('本来就对称');
  });
});

describe('buildTracePlan', () => {
  it('把轨迹包成一串可以直接播放的动作', () => {
    const ops: TraceOp[] = [
      { dial: 0, direction: 'forward' },
      { dial: 1, direction: 'forward' },
      { dial: 1, direction: 'forward' },
    ];
    const plan = buildTracePlan(ops, sample);
    const opActions = plan.filter((action) => action.kind === 'op');
    expect(opActions).toHaveLength(3);
    expect(plan.at(-1)?.kind).toBe('done');
    expect(plan.some((action) => action.kind === 'pair' && action.pairIndex === 0)).toBe(true);
    expect(plan.some((action) => action.kind === 'pair' && action.pairIndex === 1)).toBe(true);
  });

  it('轨迹和标准解法对不上时也不崩，照样能播', () => {
    const plan = buildTracePlan([{ dial: 3, direction: 'backward' }], sample);
    expect(plan.filter((action) => action.kind === 'op')).toHaveLength(1);
  });
});

describe('轨道归属', () => {
  it('每个盘位都能找到自己那一对', () => {
    expect(pairIndexOfDial(sample, 0)).toBe(0);
    expect(pairIndexOfDial(sample, 4)).toBe(0);
    expect(pairIndexOfDial(sample, 1)).toBe(1);
    expect(pairIndexOfDial(sample, 2)).toBe(-1);
  });

  it('中间位没有对应的对', () => {
    expect(pairForDial(sample, 2)).toBeNull();
  });

  it('给出这一对的代价信息', () => {
    const pair = pairForDial(sample, 0);
    expect(pair?.cost).toBe(1);
    expect(pair?.orbitSize).toBe(8);
  });
});
