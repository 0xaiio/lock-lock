import type { Analysis } from '../core/lock';
import { RATE_OPTIONS, type DemoController } from '../hooks/useDemo';
import { OrbitTrack } from './OrbitTrack';

export type DemoMode = 'auto' | 'manual';

interface DemoPanelProps {
  readonly demo: DemoController;
  readonly analysis: Analysis;
  readonly digits: readonly number[];
  readonly mode: DemoMode;
  readonly onModeChange: (mode: DemoMode) => void;
  readonly onStart: () => void;
  readonly onNext: () => void;
}

const MODE_HINT: Record<DemoMode, string> = {
  auto: '按选定节奏自动推进，中途可暂停。',
  manual: '每点一次只拨一下，节奏完全由你掌握。',
};

/**
 * 演示控制台，两种驱动方式分开：
 *   - 自动演示：选每步间隔（0.4 / 0.8 / 1.5 / 2.5 秒），开始后自动推进，可暂停继续；
 *   - 手动单步：没有定时器，只有「上一步」「下一步」。
 * 两种方式共用同一个游标，切换时不会丢进度，都会把这一对的轨道条摆在旁边。
 */
export function DemoPanel({
  demo,
  analysis,
  digits,
  mode,
  onModeChange,
  onStart,
  onNext,
}: DemoPanelProps) {
  const pair =
    demo.currentPair === null
      ? null
      : (analysis.pairs.find((item) => item.index === demo.currentPair) ??
        analysis.pairs[demo.currentPair] ??
        null);

  const autoLabel = !demo.active
    ? '开始演示'
    : demo.playing
      ? '暂停'
      : demo.canNext
        ? '继续演示'
        : '重新演示';

  const onAutoPrimary = () => {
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

  const switchMode = (next: DemoMode) => {
    if (next === mode) return;
    onModeChange(next);
    if (next === 'manual') demo.pause();
    else if (demo.active && demo.canNext) demo.play();
  };

  const count = `${demo.opsDone} / ${demo.opsTotal} 次拨动`;

  return (
    <div className="demo" aria-live="polite">
      <div className="demo__head">
        <div className="seg" role="group" aria-label="演示方式">
          <button
            type="button"
            className={`seg__btn${mode === 'auto' ? ' is-active' : ''}`}
            aria-pressed={mode === 'auto'}
            onClick={() => switchMode('auto')}
          >
            自动演示
          </button>
          <button
            type="button"
            className={`seg__btn${mode === 'manual' ? ' is-active' : ''}`}
            aria-pressed={mode === 'manual'}
            onClick={() => switchMode('manual')}
          >
            手动单步
          </button>
        </div>
        <p className="demo__mode-hint">{MODE_HINT[mode]}</p>
      </div>

      {mode === 'auto' ? (
        <div className="demo__bar">
          <button type="button" className="btn btn--primary" onClick={onAutoPrimary}>
            {autoLabel}
          </button>

          <div className="demo__rate" role="group" aria-label="每步间隔">
            <span className="demo__rate-label">每步</span>
            {RATE_OPTIONS.map((ms) => (
              <button
                key={ms}
                type="button"
                className={`chip chip--rate${demo.rateMs === ms ? ' is-active' : ''}`}
                aria-pressed={demo.rateMs === ms}
                onClick={() => demo.setRateMs(ms)}
              >
                {ms / 1000} 秒
              </button>
            ))}
          </div>

          {demo.batch > 1 && (
            <span className="demo__batch">大用例每步合并 {demo.batch} 次拨动</span>
          )}

          {demo.active && (
            <button type="button" className="link-btn demo__exit" onClick={demo.stop}>
              退出演示
            </button>
          )}

          <span className="demo__count">{demo.active ? count : '待演示'}</span>
        </div>
      ) : (
        <div className="demo__bar">
          <div className="demo__steps">
            <button
              type="button"
              className="btn"
              onClick={demo.prev}
              disabled={!demo.canPrev}
              aria-label="上一步"
            >
              ← 上一步
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={onNext}
              disabled={!demo.canNext}
            >
              下一步 →
            </button>
          </div>

          {demo.active && (
            <button type="button" className="link-btn demo__exit" onClick={demo.stop}>
              退出演示
            </button>
          )}

          <span className="demo__count">{demo.active ? count : '还没开始'}</span>
        </div>
      )}

      <p className={`demo__caption${demo.playing ? ' is-live' : ''}`}>
        {demo.caption ||
          (mode === 'auto'
            ? '按「开始演示」，标准程序会按选定节奏一对一对地把左边拨到右边。'
            : '点「下一步 →」，每点一次只拨一下；想回看就点「← 上一步」。')}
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
