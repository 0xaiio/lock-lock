import { useState } from 'react';
import type { Analysis } from '../core/lock';
import { RATE_MAX, RATE_MIN, type DemoController } from '../hooks/useDemo';
import { OrbitRing } from './OrbitRing';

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
  auto: '按选定的每步间隔自动推进，中途可暂停。',
  manual: '每点一次只拨一下，节奏完全由你掌握。',
};

const formatRate = (ms: number) => (ms / 1000).toFixed(1);

/**
 * 演示控制台，两种驱动方式分开：
 *   - 自动演示：每步间隔是一个可上下调的秒数输入框，开始后自动推进，可暂停继续；
 *   - 手动单步：没有定时器，只有「上一步」「下一步」。
 * 两种方式共用同一个游标，旁边的环形轨道实时显示这一对在环上的位置与方向。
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
  // 输入中的原文单独存；不输入时永远以 demo.rateMs 为准，避免用 effect 回写自己。
  const [rateDraft, setRateDraft] = useState<string | null>(null);
  const rateText = rateDraft ?? formatRate(demo.rateMs);

  const applyRate = (raw: string, finalize: boolean) => {
    const value = Number.parseFloat(raw);
    if (Number.isFinite(value)) {
      const clamped = Math.min(RATE_MAX, Math.max(RATE_MIN, value));
      demo.setRateMs(Math.round(clamped * 1000));
    }
    if (finalize) setRateDraft(null);
  };

  const pair =
    demo.currentPair === null
      ? null
      : (analysis.pairs.find((item) => item.index === demo.currentPair) ??
        analysis.pairs[demo.currentPair] ??
        null);

  // 目标固定在环的 12 点：这一对没拨完之前 target 不会变，环就不会每拨一步整体转一格。
  const anchorDigit = pair?.b ?? 1;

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
  const direction =
    pair === null || pair.direction === 'none'
      ? ''
      : pair.direction === 'forward'
        ? '向前'
        : '向后';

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

          <label className="demo__rate">
            <span className="demo__rate-label">每步</span>
            <input
              className="demo__rate-input"
              type="number"
              inputMode="decimal"
              min={RATE_MIN}
              max={RATE_MAX}
              step={0.1}
              value={rateText}
              aria-label="每步间隔（秒）"
              onChange={(event) => {
                setRateDraft(event.target.value);
                applyRate(event.target.value, false);
              }}
              onBlur={() => applyRate(rateDraft ?? rateText, true)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
            />
            <span className="demo__rate-unit">秒</span>
          </label>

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

      {demo.active && pair !== null && (
        <div className="demo__orbit">
          <p className="demo__state">
            第 {pair.index + 1} 对 · 第 {pair.leftIndex + 1} 位
            {direction !== '' && (
              <span className={`demo__state-dir is-${pair.direction}`}>{direction}</span>
            )}
          </p>
          <OrbitRing
            pair={pair}
            n={analysis.n}
            d={analysis.d}
            anchor={anchorDigit}
            current={digits[pair.leftIndex]}
            width={560}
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
