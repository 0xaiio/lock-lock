import { describe, expect, it } from 'vitest';
import { analyze } from './lock';
import { buildDemoPlan, captionAt } from './demo';

describe('buildDemoPlan', () => {
  it('把样例一拆成 3 次向前拨动', () => {
    const plan = buildDemoPlan(analyze([1, 2, 8, 8, 4], 8, 3));
    const ops = plan.filter((action) => action.kind === 'op');
    expect(ops).toHaveLength(3);
    expect(ops.every((op) => op.kind === 'op' && op.direction === 'forward')).toBe(true);
    expect(ops.map((op) => (op.kind === 'op' ? op.dial : -1))).toEqual([0, 1, 1]);
    const last = plan.at(-1);
    expect(last).toMatchObject({ kind: 'done', total: 3 });
  });

  it('已经对称时只宣布 0 次', () => {
    const plan = buildDemoPlan(analyze([3, 4, 3], 8, 3));
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ kind: 'done', total: 0 });
  });

  it('不可达时停在第一对失败的位置', () => {
    const plan = buildDemoPlan(analyze([1, 4], 4, 2));
    expect(plan.at(-1)?.kind).toBe('blocked');
    expect(plan.some((action) => action.kind === 'op')).toBe(false);
  });

  it('向后更省时选择向后', () => {
    // N=8, D=1，1 与 8：向前 7 次，向后 1 次
    const plan = buildDemoPlan(analyze([1, 8], 8, 1));
    const ops = plan.filter((action) => action.kind === 'op');
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ direction: 'backward', dial: 0 });
  });

  it('动作里的累计次数与总次数一致', () => {
    const plan = buildDemoPlan(analyze([6, 2, 5, 5, 4, 6, 4], 8, 39));
    const ops = plan.filter((action) => action.kind === 'op');
    expect(ops.map((op) => (op.kind === 'op' ? op.runningCost : -1))).toEqual(
      ops.map((_, index) => index + 1),
    );
  });
});

describe('captionAt', () => {
  it('刚开局讲第一对', () => {
    const plan = buildDemoPlan(analyze([1, 2, 8, 8, 4], 8, 3));
    expect(captionAt(plan, 0)).toContain('第 1 对 1 ↔ 4');
  });

  it('第一次拨动时仍然留着这一对的说明', () => {
    const plan = buildDemoPlan(analyze([1, 2, 8, 8, 4], 8, 3));
    expect(captionAt(plan, 1)).toBe(captionAt(plan, 0));
  });

  it('拨动之后报出刚拨的那一下', () => {
    const plan = buildDemoPlan(analyze([1, 2, 8, 8, 4], 8, 3));
    expect(captionAt(plan, 4)).toBe('第 2 对：第 2 位 向前拨 1 次，累计 2 次');
  });

  it('播完后停在收尾说明', () => {
    const plan = buildDemoPlan(analyze([1, 2, 8, 8, 4], 8, 3));
    expect(captionAt(plan, plan.length)).toContain('完成：一共 3 次拨动');
  });

  it('已经对称时直接讲结果', () => {
    const plan = buildDemoPlan(analyze([3, 4, 3], 8, 3));
    expect(captionAt(plan, 0)).toContain('0 次拨动');
  });
});
