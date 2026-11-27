import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildDemoPlan,
  captionAt,
  describeAction,
  nextOpIndex,
  prevOpIndex,
  type DemoAction,
} from '../core/demo';
import type { Analysis } from '../core/lock';
import type { LockAction } from '../state/lockState';

interface DemoOptions {
  readonly n: number;
  readonly d: number;
  readonly dispatch: (action: LockAction) => void;
}

/** 自动演示的每步间隔（毫秒），界面上是一个可上下调的秒数输入框。 */
export const RATE_MIN = 0.5;
export const RATE_MAX = 5;
export const DEFAULT_RATE = 2000;
/** 每步间隔的步长：界面上只能以 0.5 秒为粒度上下调。 */
export const RATE_STEP = 0.5;

export interface DemoController {
  /** 已经进入演示（脚本已冻结），暂停后仍为 true。 */
  readonly active: boolean;
  /** 正在自动播放（区别于暂停 / 手动步进）。 */
  readonly playing: boolean;
  readonly caption: string;
  /** 下一步会发生什么；没有下一步时为空串。 */
  readonly pending: string;
  readonly opsDone: number;
  readonly opsTotal: number;
  readonly progress: number;
  /** 当前正在处理的对，用来在界面上标出对应轨道。 */
  readonly currentPair: number | null;
  /** 冻结下来的动作脚本（只读）；界面用它回推这一对的起点。 */
  readonly plan: DemoAction[] | null;
  /** 脚本里已经走到的位置。 */
  readonly cursor: number;
  readonly canPrev: boolean;
  readonly canNext: boolean;
  /** 自动播放的每步间隔（毫秒）；手动模式下不生效。 */
  readonly rateMs: number;
  /** 大用例时一帧合并多少次拨动，用于在界面上说明。 */
  readonly batch: number;
  readonly setRateMs: (value: number) => void;
  readonly start: (analysis: Analysis, auto?: boolean) => void;
  /** 用一份外部脚本（例如自定义程序的轨迹）开播，形状与标准脚本一致。 */
  readonly startWithPlan: (plan: DemoAction[], auto?: boolean) => void;
  readonly stop: () => void;
  readonly play: () => void;
  readonly pause: () => void;
  readonly next: (analysis: Analysis, override?: DemoAction[] | null) => void;
  readonly prev: () => void;
}

/** 旁白停顿时长跟着节奏走：讲得慢，停顿也长一点。 */
function noteDelay(kind: 'pair' | 'blocked' | 'done', rateMs: number): number {
  if (kind === 'blocked') return Math.max(1200, Math.round(rateMs * 2));
  if (kind === 'done') return Math.max(600, Math.round(rateMs * 1.2));
  return Math.max(700, Math.round(rateMs * 1.6));
}

/**
 * 把标准解法演成一帧一帧的动作：先讲这一对要怎么拨，再逐个拨动数字盘。
 * 两种驱动方式共用同一个游标：
 *   - 自动演示：setTimeout 按 rateMs 推进，可暂停 / 继续；
 *   - 手动单步：只有用户点「下一步」「上一步」才会动，不排任何定时器。
 * 动作序列在开始时冻结，播放途中用户的密码变化不会打乱节奏。
 */
export function useDemo({ n, d, dispatch }: DemoOptions): DemoController {
  const [plan, setPlan] = useState<DemoAction[] | null>(null);
  const [cursor, setCursor] = useState(0);
  const [auto, setAuto] = useState(false);
  const [rateMs, setRateMs] = useState(DEFAULT_RATE);

  const active = plan !== null;
  const playing = auto && plan !== null && cursor < plan.length;
  const opsTotal = plan?.filter((action) => action.kind === 'op').length ?? 0;
  const batch = opsTotal > 300 ? 24 : opsTotal > 90 ? 6 : 1;
  const caption = useMemo(() => (plan === null ? '' : captionAt(plan, cursor)), [cursor, plan]);
  const pending = useMemo(
    () => (plan === null ? '' : describeAction(plan[cursor])),
    [cursor, plan],
  );
  const opsDone = plan?.slice(0, cursor).filter((action) => action.kind === 'op').length ?? 0;
  const progress = plan === null || plan.length === 0 ? 0 : Math.min(1, cursor / plan.length);

  const currentPair = useMemo(() => {
    if (plan === null) return null;
    for (let index = Math.min(cursor, plan.length - 1); index >= 0; index -= 1) {
      const action = plan[index];
      if (action !== undefined && action.kind !== 'done') return action.pairIndex;
    }
    return null;
  }, [cursor, plan]);

  const startWithPlan = useCallback((nextPlan: DemoAction[], shouldPlay = true) => {
    setPlan(nextPlan);
    setCursor(0);
    setAuto(shouldPlay);
  }, []);

  const start = useCallback(
    (analysis: Analysis, shouldPlay = true) => startWithPlan(buildDemoPlan(analysis), shouldPlay),
    [startWithPlan],
  );

  const stop = useCallback(() => {
    setPlan(null);
    setCursor(0);
    setAuto(false);
  }, []);

  const play = useCallback(() => setAuto(true), []);
  const pause = useCallback(() => setAuto(false), []);

  /** 手动向前一步：跳过旁白，只拨一下。没有脚本时从零开始。 */
  const next = useCallback(
    (analysis: Analysis, override?: DemoAction[] | null) => {
      setAuto(false);
      const source = plan ?? override ?? buildDemoPlan(analysis);
      const index = nextOpIndex(source, plan === null ? 0 : cursor);
      const action = index >= 0 ? source[index] : undefined;
      if (action !== undefined && action.kind === 'op') {
        dispatch({
          type: 'op',
          index: action.dial,
          delta: action.direction === 'forward' ? 1 : -1,
          n,
          d,
        });
      }
      setPlan(source);
      setCursor(index >= 0 ? index + 1 : source.length);
    },
    [cursor, d, dispatch, n, plan],
  );

  /** 手动向后一步：撤销上一次演示拨动，游标回到那一步之前。 */
  const prev = useCallback(() => {
    if (plan === null) return;
    setAuto(false);
    const index = prevOpIndex(plan, cursor);
    if (index < 0) {
      setCursor(0);
      return;
    }
    dispatch({ type: 'undo' });
    setCursor(index);
  }, [cursor, dispatch, plan]);

  useEffect(() => {
    if (!playing || plan === null) return;
    const action = plan[cursor];
    if (action === undefined) return;

    if (action.kind === 'op') {
      const timer = window.setTimeout(() => {
        let nextIndex = cursor;
        let applied = 0;
        while (applied < batch) {
          const step = plan[nextIndex];
          if (step === undefined || step.kind !== 'op') break;
          dispatch({
            type: 'op',
            index: step.dial,
            delta: step.direction === 'forward' ? 1 : -1,
            n,
            d,
          });
          nextIndex += 1;
          applied += 1;
        }
        setCursor(nextIndex);
      }, rateMs);
      return () => window.clearTimeout(timer);
    }

    const timer = window.setTimeout(
      () => setCursor((value) => value + 1),
      noteDelay(action.kind, rateMs),
    );
    return () => window.clearTimeout(timer);
  }, [batch, cursor, d, dispatch, n, plan, playing, rateMs]);

  return {
    active,
    playing,
    caption,
    pending,
    opsDone,
    opsTotal,
    progress,
    currentPair,
    plan,
    cursor,
    canPrev: plan !== null && cursor > 0,
    canNext: plan === null || cursor < plan.length,
    rateMs,
    batch,
    setRateMs,
    start,
    startWithPlan,
    stop,
    play,
    pause,
    next,
    prev,
  };
}
