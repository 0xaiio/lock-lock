import { useMemo, useState } from 'react';
import type { Analysis, PairAnalysis } from '../core/lock';
import { RATE_MAX, RATE_MIN, RATE_STEP, type DemoController } from '../hooks/useDemo';
import { OrbitRing } from './OrbitRing';

/** 演示模式开着时，由谁推进游标：标准程序自己走，还是你点一下它走一步。 */
export type DemoMode = 'auto' | 'manual';

/** 脚本从哪来：标准解法，还是你自己程序跑出来的轨迹。 */
export type DemoSource = 'standard' | 'custom';

interface DemoPanelProps {
  readonly demo: DemoController;
  readonly analysis: Analysis;
  readonly digits: readonly number[];
  /** 演示模式总开关：开启后由标准程序驱动，关闭后锁交回用户自己拨。 */
  readonly on: boolean;
  readonly onToggle: (on: boolean) => void;
  readonly mode: DemoMode;
  readonly onModeChange: (mode: DemoMode) => void;
  /** 驱动来源：标准程序 / 我的程序。 */
  readonly source: DemoSource;
  readonly onSourceChange: (source: DemoSource) => void;
  /** 自定义程序是否已经产出了可回放的轨迹。 */
  readonly customReady: boolean;
  /** 我的程序还没有轨迹时的动作：编译 + 跑一次，把轨迹交给演示面板。 */
  readonly onSetupCustom?: () => void;
  /** 演示模式下聚焦的那一对：还没开播时是第一对没对齐的，开播后跟着游标走。 */
  readonly pair: PairAnalysis | null;
  readonly onStart: () => void;
  readonly onNext: () => void;
}

const HINT: Record<DemoMode, string> = {
  auto: '标准程序按你设定的间隔，一格格把左边拨到右边。',
  manual: '标准程序只在你点的时候拨一下，「上一步」可以退回去。',
};

const CUSTOM_HINT: Record<DemoMode, string> = {
  auto: '按你程序给出的轨迹，一步步把左边拨到右边。',
  manual: '按你程序的轨迹走，点一下才拨一下，「上一步」可以退回去。',
};

const CUSTOM_EMPTY =
  '我的程序还没有轨迹：轨迹要由程序自己打印。到下面「自定义程序」点「一键跑通」（编译 + 跑当前输入），拿到轨迹后这里会自动接上。';

const OFF_HINT =
  '锁交回你手里：点数字盘的上/下半边、上下拖动，或聚焦后按 ↑ ↓，一次手势就是一次拨动。';

const formatRate = (ms: number) => (ms / 1000).toFixed(1);

/** 只接受 0.5 秒的整数倍，再夹到 0.5–5 秒。 */
function snapRate(seconds: number): number {
  const snapped = Math.round(seconds / RATE_STEP) * RATE_STEP;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, snapped));
}

/**
 * 演示控制台。第一层是总开关「演示模式」：
 *   - 开：锁由标准程序驱动，环形轨道立即出现，src / target 常亮，游标跟着步骤走；
 *   - 关：锁交回用户（自主拨动），面板收起成一行说明。
 * 第二层才是推进方式——自动（可调每步秒数）或单步（只在你点的时候动）。
 */
export function DemoPanel({
  demo,
  analysis,
  digits,
  on,
  onToggle,
  mode,
  onModeChange,
  source,
  onSourceChange,
  customReady,
  onSetupCustom,
  pair,
  onStart,
  onNext,
}: DemoPanelProps) {
  // 输入中的原文单独存；不输入时永远以 demo.rateMs 为准，避免用 effect 回写自己。
  const [rateDraft, setRateDraft] = useState<string | null>(null);
  const rateText = rateDraft ?? formatRate(demo.rateMs);

  const applyRate = (raw: string, finalize: boolean) => {
    const value = Number.parseFloat(raw);
    if (Number.isFinite(value)) demo.setRateMs(Math.round(snapRate(value) * 1000));
    if (finalize) setRateDraft(null);
  };

  // 目标固定在环的 12 点：这一对没拨完之前 target 不会变，环就不会每拨一步整体转一格。
  const anchorDigit = pair?.b ?? 1;

  // 起点同样固定：把这一对已经拨过的步数从当前数字倒推回去，
  // 于是蓝色 src 留在原地，只有黄色游标一格一格往前走。
  const sourceDigit = useMemo(() => {
    if (pair === null) return null;
    const list = demo.plan;
    if (list === null) return digits[pair.leftIndex];
    let moved = 0;
    for (let index = 0; index < demo.cursor && index < list.length; index += 1) {
      const action = list[index];
      if (action !== undefined && action.kind === 'op' && action.pairIndex === pair.index) {
        moved += action.direction === 'forward' ? 1 : -1;
      }
    }
    const raw = (digits[pair.leftIndex] ?? 1) - moved * analysis.d;
    return ((((raw - 1) % analysis.n) + analysis.n) % analysis.n) + 1;
  }, [analysis.d, analysis.n, demo.cursor, demo.plan, digits, pair]);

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

  const pickSource = (next: DemoSource) => {
    onSourceChange(next);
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
        <div className="demo__switch">
          <span className="demo__switch-label" id="demo-switch-label">
            演示模式
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby="demo-switch-label"
            className={`switch${on ? ' is-on' : ''}`}
            onClick={() => onToggle(!on)}
          >
            <span className="switch__knob" />
          </button>
          <span className={`demo__switch-state${on ? ' is-on' : ''}`}>
            {!on
              ? '关 · 自主拨动'
              : source === 'custom'
                ? customReady
                  ? '开 · 我的程序驱动'
                  : '开 · 我的程序（还没有轨迹）'
                : '开 · 标准程序驱动'}
          </span>
        </div>
        <p className="demo__mode-hint">
          {!on
            ? OFF_HINT
            : source === 'custom'
              ? customReady
                ? CUSTOM_HINT[mode]
                : CUSTOM_EMPTY
              : HINT[mode]}
          {on && source === 'custom' && !customReady && onSetupCustom !== undefined && (
            <>
              {' '}
              <button type="button" className="link-btn" onClick={onSetupCustom}>
                去编译并跑一次 →
              </button>
            </>
          )}
        </p>
      </div>

      {on && (
        <div className="demo__bar">
          <span className="demo__seg-label">来源</span>
          <div className="seg" role="group" aria-label="驱动来源">
            <button
              type="button"
              className={`seg__btn${source === 'standard' ? ' is-active' : ''}`}
              aria-pressed={source === 'standard'}
              onClick={() => pickSource('standard')}
            >
              标准程序
            </button>
            <button
              type="button"
              className={`seg__btn${source === 'custom' ? ' is-active' : ''}`}
              aria-pressed={source === 'custom'}
              title={
                customReady
                  ? '按你自己程序的轨迹演示'
                  : '展开下面的「自定义程序」，编译并跑一遍就有轨迹了'
              }
              onClick={() => pickSource('custom')}
            >
              我的程序
            </button>
          </div>

          <span className="demo__seg-label">推进</span>
          <div className="seg" role="group" aria-label="推进方式">
            <button
              type="button"
              className={`seg__btn${mode === 'auto' ? ' is-active' : ''}`}
              aria-pressed={mode === 'auto'}
              onClick={() => switchMode('auto')}
            >
              自动
            </button>
            <button
              type="button"
              className={`seg__btn${mode === 'manual' ? ' is-active' : ''}`}
              aria-pressed={mode === 'manual'}
              onClick={() => switchMode('manual')}
            >
              单步
            </button>
          </div>

          {mode === 'auto' ? (
            <>
              <button
                type="button"
                className="btn btn--primary"
                onClick={onAutoPrimary}
                disabled={source === 'custom' && !customReady}
              >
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
                  step={RATE_STEP}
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
            </>
          ) : (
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
          )}

          {demo.batch > 1 && mode === 'auto' && (
            <span className="demo__batch">大用例每步合并 {demo.batch} 次拨动</span>
          )}

          {demo.active && (
            <button type="button" className="link-btn demo__exit" onClick={demo.stop}>
              退出演示
            </button>
          )}

          <span className="demo__count">{demo.active ? count : '待演示'}</span>
        </div>
      )}

      {on && pair !== null && (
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
            source={sourceDigit ?? undefined}
            current={digits[pair.leftIndex]}
            width={560}
          />
          <p className="ring-legend">
            <span className="ring-legend__item">
              <span className="ring-legend__swatch ring-legend__swatch--src" />
              起点
            </span>
            <span className="ring-legend__item">
              <span className="ring-legend__swatch ring-legend__swatch--target" />
              目标
            </span>
            <span className="ring-legend__item">
              <span className="ring-legend__swatch ring-legend__swatch--cursor" />
              当前位置
            </span>
          </p>
        </div>
      )}

      {on && (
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
      )}
    </div>
  );
}
