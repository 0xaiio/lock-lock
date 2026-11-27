import { useMemo, useState } from 'react';
import { orbitOf, type Analysis, type PairAnalysis } from '../core/lock';

const ROW_LIMIT = 24;

function OrbitRows({
  pair,
  n,
  d,
}: {
  readonly pair: PairAnalysis;
  readonly n: number;
  readonly d: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const leftOrbit = useMemo(() => orbitOf(pair.a, n, d, 200), [pair.a, n, d]);
  const rightOrbit = useMemo(() => orbitOf(pair.b, n, d, 200), [pair.b, n, d]);

  if (!pair.reachable) {
    return (
      <div className="orbit orbit--split">
        <div className="orbit__side">
          <span className="orbit__side-label">{pair.a} 的轨道</span>
          <div className="orbit__row">
            {leftOrbit.slice(0, 12).map((value, index) => (
              <span key={`${value}-${index}`} className="orbit__cell">
                {value}
              </span>
            ))}
            {leftOrbit.length > 12 && <span className="orbit__more">共 {leftOrbit.length} 个</span>}
          </div>
        </div>
        <div className="orbit__side">
          <span className="orbit__side-label">{pair.b} 的轨道</span>
          <div className="orbit__row">
            {rightOrbit.slice(0, 12).map((value, index) => (
              <span key={`${value}-${index}`} className="orbit__cell">
                {value}
              </span>
            ))}
            {rightOrbit.length > 12 && (
              <span className="orbit__more">共 {rightOrbit.length} 个</span>
            )}
          </div>
        </div>
        <p className="orbit__note orbit__note--alert">
          两条轨道互不相交。从 {pair.a} 出发，拨任意多次都只会回到这条轨道上的数字，永远拨不到{' '}
          {pair.b}。
        </p>
      </div>
    );
  }

  const orbit = leftOrbit;
  const steps = pair.forward;
  const limit = expanded ? orbit.length : 18;
  const visible = orbit.slice(0, limit);
  const targetVisible = steps < limit;

  return (
    <div className="orbit">
      <div className="orbit__row">
        {visible.map((value, index) => (
          <span key={`${value}-${index}`} className="orbit__cell-wrap">
            <span
              className={`orbit__cell${index === 0 ? ' is-start' : ''}${
                index === steps ? ' is-target' : ''
              }`}
            >
              {value}
            </span>
            {index < visible.length - 1 && (
              <span className="orbit__arrow" aria-hidden>
                →
              </span>
            )}
          </span>
        ))}
        {orbit.length > limit && (
          <button
            type="button"
            className="orbit__more orbit__more--button"
            onClick={() => setExpanded(true)}
          >
            还有 {orbit.length - limit} 个，展开
          </button>
        )}
      </div>
      <div className="orbit__facts">
        <span>
          从 {pair.a} 向前拨 <strong>{steps}</strong> 次到 {pair.b}
        </span>
        <span>
          向后拨 <strong>{pair.orbitSize - steps}</strong> 次
        </span>
        <span className="orbit__pick">
          取小者：<strong>{pair.cost}</strong> 次
        </span>
        {!targetVisible && <span className="orbit__hint">目标在展开后可见</span>}
      </div>
      {orbit.length > 18 && expanded && (
        <button
          type="button"
          className="orbit__more orbit__more--button"
          onClick={() => setExpanded(false)}
        >
          收起
        </button>
      )}
    </div>
  );
}

interface AnalysisSectionProps {
  readonly analysis: Analysis;
  readonly activeIndex: number;
  readonly onSelect: (index: number) => void;
}

export function AnalysisSection({ analysis, activeIndex, onSelect }: AnalysisSectionProps) {
  const [showAll, setShowAll] = useState(false);
  const pairs = analysis.pairs;
  const active = pairs[activeIndex] ?? pairs[0] ?? null;
  const visible = showAll ? pairs : pairs.slice(0, ROW_LIMIT);

  // 累计代价在渲染前一次算好，避免在 JSX 里改外部变量。
  const cumulative = pairs.reduce<number[]>((list, pair) => {
    const previous = list[list.length - 1] ?? 0;
    list.push(pair.reachable ? previous + pair.cost : previous);
    return list;
  }, []);

  if (pairs.length === 0) {
    return (
      <section className="analysis" aria-label="逐对拆解">
        <div className="section-head">
          <h2>逐对拆解</h2>
          <p>W = 1 时只有一位数字，没有镜像对，答案是 0。</p>
        </div>
        <p className="analysis__empty">把位数 W 调到 2 以上，这里会列出每一对镜像位的计算过程。</p>
      </section>
    );
  }

  return (
    <section className="analysis" aria-label="逐对拆解">
      <div className="section-head">
        <h2>逐对拆解</h2>
        <p>最左与最右配成第 1 对，向中间收拢。每一对独立计算，代价相加就是答案。</p>
      </div>

      <div className="table-wrap">
        <table className="pairs">
          <thead>
            <tr>
              <th scope="col">对数</th>
              <th scope="col">左端</th>
              <th scope="col">右端</th>
              <th scope="col">向前</th>
              <th scope="col">向后</th>
              <th scope="col">采用</th>
              <th scope="col">累计</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((pair) => {
              const isActive = active !== null && pair.index === active.index;
              return (
                <tr
                  key={pair.index}
                  className={`${isActive ? 'is-active' : ''}${pair.reachable ? '' : ' is-blocked'}`}
                  onClick={() => onSelect(pair.index)}
                >
                  <td className="pairs__index">{pair.index + 1}</td>
                  <td>
                    第 {pair.leftIndex + 1} 位 <strong>{pair.a}</strong>
                  </td>
                  <td>
                    第 {pair.rightIndex + 1} 位 <strong>{pair.b}</strong>
                  </td>
                  <td>{pair.reachable ? `${pair.forward} 次` : '—'}</td>
                  <td>{pair.reachable ? `${pair.backward} 次` : '—'}</td>
                  <td>
                    {pair.reachable ? (
                      <>
                        <span className={`dir dir--${pair.direction}`}>
                          {pair.direction === 'none'
                            ? '不动'
                            : pair.direction === 'forward'
                              ? '向前'
                              : '向后'}
                        </span>
                        <strong> {pair.cost}</strong>
                      </>
                    ) : (
                      <span className="badge badge--alert">不可达</span>
                    )}
                  </td>
                  <td className="pairs__sum">
                    {pair.reachable ? (cumulative[pair.index] ?? '—') : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pairs.length > ROW_LIMIT && (
        <button type="button" className="table-more" onClick={() => setShowAll((value) => !value)}>
          {showAll ? `只看前 ${ROW_LIMIT} 对` : `展开全部 ${pairs.length} 对`}
        </button>
      )}

      {active !== null && (
        <div className="orbit-block">
          <div className="orbit-block__head">
            <h3>
              第 {active.index + 1} 对：{active.a} 与 {active.b} 在同一条轨道上吗？
            </h3>
            <span className="orbit-block__meta">轨道长度 {active.orbitSize}</span>
          </div>
          <OrbitRows pair={active} n={analysis.n} d={analysis.d} />
        </div>
      )}
    </section>
  );
}
