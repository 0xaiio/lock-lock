import { useState } from 'react';
import type { Analysis } from '../core/lock';
import { OrbitRing } from './OrbitRing';

const ROW_LIMIT = 24;

interface AnalysisSectionProps {
  readonly analysis: Analysis;
  readonly digits: readonly number[];
  readonly activeIndex: number;
  readonly onSelect: (index: number) => void;
}

export function AnalysisSection({ analysis, digits, activeIndex, onSelect }: AnalysisSectionProps) {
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
            <h3>第 {active.index + 1} 对</h3>
            <span className="orbit-block__meta">{active.orbitSize} 个数字</span>
          </div>
          {active.reachable ? (
            <div className="orbit-block__ring">
              <OrbitRing
                pair={active}
                n={analysis.n}
                d={analysis.d}
                current={digits[active.leftIndex]}
                width={640}
              />
            </div>
          ) : (
            <div className="orbit-block__split">
              <OrbitRing pair={active} n={analysis.n} d={analysis.d} width={420} />
              <OrbitRing
                pair={active}
                n={analysis.n}
                d={analysis.d}
                anchor={active.b}
                width={420}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
