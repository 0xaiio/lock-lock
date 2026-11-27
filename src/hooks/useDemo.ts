import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildDemoPlan, captionAt, type DemoAction } from '../core/demo';
import type { Analysis } from '../core/lock';
import type { LockAction } from '../state/lockState';

interface DemoOptions {
  readonly n: number;
  readonly d: number;
  readonly dispatch: (action: LockAction) => void;
}

export interface DemoController {
  readonly playing: boolean;
  readonly caption: string;
  readonly opsDone: number;
  readonly opsTotal: number;
  readonly progress: number;
  readonly start: (analysis: Analysis) => void;
  readonly stop: () => void;
}

const PAUSE_PAIR = 950;
const PAUSE_BLOCKED = 2000;
const PAUSE_DONE = 900;

/**
 * 把标准解法演成一帧一帧的动作：先讲这一对要怎么拨，再逐个拨动数字盘。
 * 动作序列在开始时冻结，播放途中用户的密码变化不会打乱节奏。
 * 「正在播放」和「当前旁白」都是从游标推导出来的，没有额外状态需要同步。
 */
export function useDemo({ n, d, dispatch }: DemoOptions): DemoController {
  const [plan, setPlan] = useState<DemoAction[] | null>(null);
  const [cursor, setCursor] = useState(0);

  const playing = plan !== null && cursor < plan.length;
  const opsTotal = plan?.filter((action) => action.kind === 'op').length ?? 0;
  const batch = opsTotal > 300 ? 24 : opsTotal > 90 ? 6 : 1;
  const opDelay = opsTotal > 90 ? 90 : 250;
  const caption = useMemo(() => (plan === null ? '' : captionAt(plan, cursor)), [cursor, plan]);
  const opsDone = plan?.slice(0, cursor).filter((action) => action.kind === 'op').length ?? 0;
  const progress = plan === null || plan.length === 0 ? 0 : Math.min(1, cursor / plan.length);

  const start = useCallback((analysis: Analysis) => {
    setPlan(buildDemoPlan(analysis));
    setCursor(0);
  }, []);

  const stop = useCallback(() => {
    setPlan(null);
    setCursor(0);
  }, []);

  useEffect(() => {
    if (plan === null) return;
    const action = plan[cursor];
    if (action === undefined) return;

    if (action.kind === 'op') {
      const timer = window.setTimeout(() => {
        let next = cursor;
        let applied = 0;
        while (applied < batch) {
          const step = plan[next];
          if (step === undefined || step.kind !== 'op') break;
          dispatch({
            type: 'op',
            index: step.dial,
            delta: step.direction === 'forward' ? 1 : -1,
            n,
            d,
          });
          next += 1;
          applied += 1;
        }
        setCursor(next);
      }, opDelay);
      return () => window.clearTimeout(timer);
    }

    const delay =
      action.kind === 'blocked' ? PAUSE_BLOCKED : action.kind === 'done' ? PAUSE_DONE : PAUSE_PAIR;
    const timer = window.setTimeout(() => setCursor((value) => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [batch, cursor, d, dispatch, n, opDelay, plan]);

  return { playing, caption, opsDone, opsTotal, progress, start, stop };
}
