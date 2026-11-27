import type { Analysis } from '../core/lock';
import type { DemoController } from '../hooks/useDemo';
import { OrbitTrack } from './OrbitTrack';

interface DemoPanelProps {
  readonly demo: DemoController;
  readonly analysis: Analysis;
  readonly digits: readonly number[];
  readonly onStart: () => void;
  readonly onNext: () => void;
}

/**
 * 演示控制台：自动播放、暂停、单步向前 / 向后，并同步显示这一对所在的轨道。
 * 手动步进时把「下一步怎么拨」写清楚，方便讲课的人自己控制节奏。
 */
export function DemoPanel({ demo, analysis, digits, onStart, onNext }: DemoPanelProps) {
  const pair =
    demo.currentPair === null
      ? null
      : (analysis.pairs.find((item) => item.index === demo.currentPair) ??
        analysis.pairs[demo.currentPair] ??
        null);

  const primaryLabel = !demo.active
    ? '自动演示解法'
    : demo.playing
      ? '暂停'
      : demo.canNext
        ? '继续演示'
        : '重新演示';

  const onPrimary = () => {
    if (!demo.active) {
      onStart();
      return;
    }
    if (demo.playing) {
      demo.pause();
      return;
    }
    if (demo.canNext) {
      demo.play();
      return;
    }
    onStart();
  };

  return (
    <div className="demo" aria-live="polite">
      <div className="demo__bar">
        <button type="button" className="btn btn--primary" onClick={onPrimary}>
          {primaryLabel}
        </button>

        {demo.active && (
          <div className="demo__steps">
            <button type="button" className="btn" onClick={demo.prev} disabled={!demo.canPrev}>
              ← 上一步
            </button>
            <button type="button" className="btn" onClick={onNext} disabled={!demo.canNext}>
              下一步 →
            </button>
          </div>
        )}

        {demo.active && (
          <button type="button" className="link-btn demo__exit" onClick={demo.stop}>
            退出演示
          </button>
        )}

        <span className="demo__count">
          {demo.active ? `${demo.opsDone} / ${demo.opsTotal} 次拨动` : '待演示'}
        </span>
      </div>

      <p className={`demo__caption${demo.playing ? ' is-live' : ''}`}>
        {demo.caption || '按「自动演示解法」，标准程序会一对一对地把左边拨到右边。'}
      </p>

      {demo.active && (
        <p className={`demo__pending${demo.playing ? ' is-live' : ''}`}>
          {demo.pending || '已经到最后一步，可以退出演示继续手动拨。'}
        </p>
      )}

      {demo.active && pair !== null && (
        <div className="demo__orbit">
          <div className="demo__orbit-head">
            <span className="demo__orbit-title">
              第 {pair.index + 1} 对 · {pair.a} 与 {pair.b} 的轨道
            </span>
            <span className="demo__orbit-meta">轨道长度 {pair.orbitSize}</span>
          </div>
          <OrbitTrack
            pair={pair}
            n={analysis.n}
            d={analysis.d}
            current={digits[pair.leftIndex]}
            limit={12}
            showFacts={false}
          />
        </div>
      )}

      <div className="demo-meter">
        <div className="demo-meter__track">
          <div
            className="demo-meter__fill"
            style={{ width: `${Math.round(demo.progress * 100)}%` }}
          />
        </div>
        <span className="demo-meter__label">
          {demo.active ? `${Math.round(demo.progress * 100)}%` : '标准解法'}
        </span>
      </div>
    </div>
  );
}
