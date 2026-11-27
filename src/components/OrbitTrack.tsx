import { useMemo, useState } from 'react';
import { orbitOf, type PairAnalysis } from '../core/lock';

interface OrbitTrackProps {
  readonly pair: PairAnalysis;
  readonly n: number;
  readonly d: number;
  /** 左端当前拨到的数字，用来在轨道上标出「现在在这里」。 */
  readonly current?: number;
  /** 折叠前显示多少格；默认 18，演示面板里可以更短。 */
  readonly limit?: number;
  readonly showFacts?: boolean;
}

/**
 * 一条轨道（或两条互不相交的轨道）：把 gcd 切出来的环铺成一排，
 * 标出起点、目标，以及左端此刻停在哪个数字上。
 */
export function OrbitTrack({ pair, n, d, current, limit = 18, showFacts = true }: OrbitTrackProps) {
  const [expanded, setExpanded] = useState(false);
  const leftOrbit = useMemo(() => orbitOf(pair.a, n, d, 200), [pair.a, n, d]);
  const rightOrbit = useMemo(() => orbitOf(pair.b, n, d, 200), [pair.b, n, d]);

  const cells = (values: readonly number[], start: number, target: number | null, cap: number) => (
    <div className="orbit__row">
      {values.slice(0, cap).map((value, index) => (
        <span key={`${value}-${index}`} className="orbit__cell-wrap">
          <span
            className={`orbit__cell${value === start ? ' is-start' : ''}${
              target !== null && value === target ? ' is-target' : ''
            }${current !== undefined && value === current ? ' is-current' : ''}`}
          >
            {value}
          </span>
          {index < Math.min(values.length, cap) - 1 && (
            <span className="orbit__arrow" aria-hidden>
              →
            </span>
          )}
        </span>
      ))}
      {values.length > cap && <span className="orbit__more">共 {values.length} 个</span>}
    </div>
  );

  if (!pair.reachable) {
    return (
      <div className="orbit orbit--split">
        <div className="orbit__side">
          <span className="orbit__side-label">{pair.a} 的轨道</span>
          {cells(leftOrbit, pair.a, null, 12)}
        </div>
        <div className="orbit__side">
          <span className="orbit__side-label">{pair.b} 的轨道</span>
          {cells(rightOrbit, pair.b, null, 12)}
        </div>
        <p className="orbit__note orbit__note--alert">
          两条轨道互不相交。从 {pair.a} 出发，拨任意多次都只会回到这条轨道上的数字，永远拨不到{' '}
          {pair.b}。
        </p>
      </div>
    );
  }

  const tips = expanded ? leftOrbit.length : limit;
  const targetVisible = pair.forward < tips;

  return (
    <div className="orbit">
      {cells(leftOrbit, pair.a, pair.b, tips)}
      {leftOrbit.length > limit && !expanded && (
        <button
          type="button"
          className="orbit__more orbit__more--button"
          onClick={() => setExpanded(true)}
        >
          还有 {leftOrbit.length - limit} 个，展开
        </button>
      )}
      {leftOrbit.length > limit && expanded && (
        <button
          type="button"
          className="orbit__more orbit__more--button"
          onClick={() => setExpanded(false)}
        >
          收起
        </button>
      )}
      {showFacts && (
        <div className="orbit__facts">
          <span>
            从 {pair.a} 向前拨 <strong>{pair.forward}</strong> 次到 {pair.b}
          </span>
          <span>
            向后拨 <strong>{pair.backward}</strong> 次
          </span>
          <span className="orbit__pick">
            取小者：<strong>{pair.cost}</strong> 次
          </span>
          {!targetVisible && <span className="orbit__hint">目标在展开后可见</span>}
        </div>
      )}
    </div>
  );
}
