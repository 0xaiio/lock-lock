import type { Analysis } from './lock';

/**
 * 自动演示的动作序列：先把标准解法展开成「宣布一对 -> 逐次拨动 -> 结束」的脚本，
 * 界面只负责按时播放，求解逻辑仍全部来自 core/lock.ts。
 */
export type DemoAction =
  | { readonly kind: 'pair'; readonly pairIndex: number; readonly note: string }
  | {
      readonly kind: 'op';
      readonly pairIndex: number;
      readonly dial: number;
      readonly direction: 'forward' | 'backward';
      readonly runningCost: number;
    }
  | { readonly kind: 'blocked'; readonly pairIndex: number; readonly note: string }
  | { readonly kind: 'done'; readonly total: number; readonly note: string };

export function buildDemoPlan(analysis: Analysis): DemoAction[] {
  if (analysis.palindrome) {
    return [
      {
        kind: 'done',
        total: 0,
        note: '这串密码已经左右对称，需要 0 次拨动。',
      },
    ];
  }

  const actions: DemoAction[] = [];
  let running = 0;

  for (const pair of analysis.pairs) {
    const pairNo = pair.index + 1;
    if (!pair.reachable) {
      actions.push({
        kind: 'blocked',
        pairIndex: pair.index,
        note: `第 ${pairNo} 对 ${pair.a} ↔ ${pair.b} 不在同一条轨道上：从 ${pair.a} 出发无论怎么拨，都会绕回 ${pair.a}，永远碰不到 ${pair.b}。所以这串密码无法对称打乱。`,
      });
      return actions;
    }

    const label = `第 ${pairNo} 对 ${pair.a} ↔ ${pair.b}`;
    if (pair.cost === 0) {
      actions.push({
        kind: 'pair',
        pairIndex: pair.index,
        note: `${label} 已经一致，跳过。`,
      });
      continue;
    }

    const dir = pair.direction === 'forward' ? '向前' : '向后';
    const other = pair.direction === 'forward' ? '向后' : '向前';
    const mine = pair.direction === 'forward' ? pair.forward : pair.backward;
    const theirs = pair.direction === 'forward' ? pair.backward : pair.forward;
    actions.push({
      kind: 'pair',
      pairIndex: pair.index,
      note: `${label}：${dir} ${mine} 次，${other} ${theirs} 次，取${dir}。`,
    });

    for (let step = 0; step < pair.cost; step += 1) {
      running += 1;
      actions.push({
        kind: 'op',
        pairIndex: pair.index,
        dial: pair.leftIndex,
        direction: pair.direction === 'backward' ? 'backward' : 'forward',
        runningCost: running,
      });
    }
  }

  actions.push({
    kind: 'done',
    total: running,
    note: `完成：一共 ${running} 次拨动，密码左右对称。`,
  });
  return actions;
}

/** 播放到 cursor 时该显示的旁白：讲这一对，或者刚拨完的那一下。 */
export function captionAt(plan: readonly DemoAction[], cursor: number): string {
  const upcoming = plan[cursor];
  if (upcoming === undefined) {
    const last = plan.at(-1);
    return last !== undefined && last.kind !== 'op' ? last.note : '';
  }
  if (upcoming.kind !== 'op') return upcoming.note;

  const last = plan[cursor - 1];
  if (last === undefined) return '';
  if (last.kind !== 'op') return last.note;
  const dir = last.direction === 'forward' ? '向前' : '向后';
  return `第 ${last.pairIndex + 1} 对：第 ${last.dial + 1} 位 ${dir}拨 1 次，累计 ${last.runningCost} 次`;
}

/** 从 from 起（含）第一个「拨动」动作的下标；没有则返回 -1。 */
export function nextOpIndex(plan: readonly DemoAction[], from: number): number {
  for (let index = Math.max(0, from); index < plan.length; index += 1) {
    if (plan[index]?.kind === 'op') return index;
  }
  return -1;
}

/** before 之前（不含）最后一个「拨动」动作的下标；没有则返回 -1。 */
export function prevOpIndex(plan: readonly DemoAction[], before: number): number {
  for (let index = Math.min(before, plan.length) - 1; index >= 0; index -= 1) {
    if (plan[index]?.kind === 'op') return index;
  }
  return -1;
}

/** 手动步进时提示「下一步会发生什么」，把方向与位数一次说清。 */
export function describeAction(action: DemoAction | undefined): string {
  if (action === undefined) return '';
  switch (action.kind) {
    case 'op':
      return `下一步：第 ${action.dial + 1} 位 ${action.direction === 'forward' ? '向前' : '向后'}拨 1 次（第 ${action.pairIndex + 1} 对，累计 ${action.runningCost} 次）`;
    case 'pair':
      return `下一步：开始第 ${action.pairIndex + 1} 对`;
    case 'blocked':
      return `第 ${action.pairIndex + 1} 对不可达，演示到此为止`;
    case 'done':
      return '演示已到最后一步';
  }
}
