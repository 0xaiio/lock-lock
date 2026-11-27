import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { PairAnalysis } from '../core/lock';
import type { LastOp } from '../state/lockState';

interface DrumProps {
  readonly index: number;
  readonly value: number;
  readonly n: number;
  readonly width: number;
  readonly height: number;
  readonly turn: { readonly delta: 1 | -1; readonly seq: number } | null;
  readonly role: 'left' | 'right' | 'mid' | null;
  readonly blocked: boolean;
  readonly step: number;
  readonly onOperate: (index: number, delta: 1 | -1) => void;
}

const TICK = 26;

function Drum({ index, value, n, width, height, turn, role, blocked, step, onOperate }: DrumProps) {
  const [pressed, setPressed] = useState(false);
  const drag = useRef<{ startY: number; applied: number } | null>(null);
  const text = String(value);
  const fontSize = Math.min(width * 0.54, (width - 10) / Math.max(text.length * 0.62, 0.62));

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startY: event.clientY, applied: 0 };
    setPressed(true);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (state === null) return;
    const travel = state.startY - event.clientY; // 向上推为正
    for (;;) {
      const delta = travel - state.applied;
      if (delta >= TICK) {
        state.applied += TICK;
        onOperate(index, 1);
      } else if (delta <= -TICK) {
        state.applied -= TICK;
        onOperate(index, -1);
      } else {
        break;
      }
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    drag.current = null;
    setPressed(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (state === null || state.applied !== 0) return;
    // 没有拖动，就按点击位置决定方向：上半边向前，下半边向后。
    const rect = event.currentTarget.getBoundingClientRect();
    onOperate(index, event.clientY < rect.top + rect.height / 2 ? 1 : -1);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
      event.preventDefault();
      onOperate(index, 1);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
      event.preventDefault();
      onOperate(index, -1);
    }
  }

  return (
    <div
      className={`drum${pressed ? ' is-pressed' : ''}${role ? ` is-${role}` : ''}${
        blocked ? ' is-blocked' : ''
      }`}
      data-index={index}
      style={{ width, height, '--drum-font': `${fontSize}px` } as CSSProperties}
      role="spinbutton"
      tabIndex={0}
      aria-label={`第 ${index + 1} 位，当前 ${value}`}
      aria-valuemin={1}
      aria-valuemax={n}
      aria-valuenow={value}
      aria-valuetext={`${value}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        drag.current = null;
        setPressed(false);
      }}
      onKeyDown={onKeyDown}
    >
      <span className="drum__slot" aria-hidden>
        <span
          key={turn?.seq ?? 0}
          className="drum__value"
          data-dir={turn ? String(turn.delta) : '0'}
        >
          {text}
        </span>
      </span>
      {width >= 60 && (
        <>
          <span className="drum__cue drum__cue--up" aria-hidden>
            ▲ +{step}
          </span>
          <span className="drum__cue drum__cue--down" aria-hidden>
            ▼ −{step}
          </span>
        </>
      )}
      {turn !== null && (
        <span
          key={`flash-${turn.seq}`}
          className={`drum__flash drum__flash--${turn.delta === 1 ? 'up' : 'down'}`}
          aria-hidden
        >
          {turn.delta === 1 ? `+${step}` : `−${step}`}
        </span>
      )}
    </div>
  );
}

interface LockViewProps {
  readonly digits: readonly number[];
  readonly n: number;
  readonly d: number;
  readonly open: boolean;
  readonly activePair: PairAnalysis | null;
  readonly blockedPair: PairAnalysis | null;
  readonly lastOp: LastOp | null;
  readonly onOperate: (index: number, delta: 1 | -1) => void;
}

export function LockView({
  digits,
  n,
  d,
  activePair,
  open,
  blockedPair,
  lastOp,
  onOperate,
}: LockViewProps) {
  const count = digits.length;

  const bodyRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [bodyWidth, setBodyWidth] = useState(0);
  const [span, setSpan] = useState({ from: 1, to: Math.max(1, count) });

  useLayoutEffect(() => {
    const element = bodyRef.current;
    if (element === null) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry !== undefined) setBodyWidth(entry.target.getBoundingClientRect().width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const measured = bodyWidth > 0 ? bodyWidth : 780;
  // 82 是两侧螺丝与缝隙，滚动窗口的内边距已经算在它自己的 clientWidth 里。
  const usable = Math.max(180, measured - 82);
  // 位数多的时候数字盘缩到 40px 就不再缩，改成横向滚动，避免每格小到看不清。
  const fitted = Math.floor((usable - (count - 1) * 2) / Math.max(count, 1));
  const width = Math.max(40, Math.min(112, fitted));
  const height = Math.round(width * 1.34);
  const cell = width + 2;
  const stripWidth = count * cell;
  const scrollable = stripWidth > usable + 2;
  // 位数很少时把锁体收窄，免得几个数字盘漂在一大片黑窗中间。
  const bodyMax = Math.min(780, 210 + Math.min(count, 8) * 118);

  // 演示（或选中某一对）时，把正在拨的那一位滑进可视区。
  const focus = activePair?.leftIndex ?? 0;
  useEffect(() => {
    const element = scrollerRef.current;
    if (element === null || !scrollable) return;
    const target = element.querySelector<HTMLElement>(`[data-index="${focus}"]`);
    if (target === null) return;
    if (typeof element.scrollTo !== 'function') return;
    const left = target.offsetLeft - (element.clientWidth - target.offsetWidth) / 2;
    const max = element.scrollWidth - element.clientWidth;
    element.scrollTo({ left: Math.max(0, Math.min(max, left)), behavior: 'smooth' });
  }, [focus, scrollable, cell]);

  // 滚动时更新「第 a–b 位」的提示。
  useEffect(() => {
    const element = scrollerRef.current;
    if (element === null) return;
    const measure = () => {
      // 用 ceil：两端露出半格时也算进可视范围，提示里不会漏掉能看见的那一位。
      const visible = Math.max(1, Math.ceil(element.clientWidth / cell));
      const from = Math.min(count, Math.floor(element.scrollLeft / cell) + 1);
      setSpan({ from, to: Math.min(count, from + visible - 1) });
    };
    const frame = window.requestAnimationFrame(measure);
    element.addEventListener('scroll', measure, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      element.removeEventListener('scroll', measure);
    };
  }, [cell, count]);

  return (
    <div
      className={`lock${open ? ' is-open' : ''}`}
      style={{ '--lock-max': `${bodyMax}px` } as CSSProperties}
    >
      <div className="lock__shackle" aria-hidden>
        <svg viewBox="0 -14 400 114">
          <path
            className="lock__shackle-steel"
            d="M40 100 V54 A160 60 0 0 1 360 54 V100"
            fill="none"
            strokeWidth="13"
            strokeLinecap="round"
          />
          <path
            className="lock__shackle-glint"
            d="M40 100 V54 A160 60 0 0 1 360 54 V100"
            fill="none"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <div className="lock__body" ref={bodyRef}>
        <span className="lock__screw lock__screw--left" aria-hidden />
        <div
          className={`lock__scroller${scrollable ? ' is-scrollable' : ''}`}
          ref={scrollerRef}
          tabIndex={scrollable ? 0 : -1}
          role={scrollable ? 'region' : undefined}
          aria-label={scrollable ? `数字盘，共 ${count} 位，可横向滚动` : undefined}
        >
          <div
            className="lock__dials"
            role="group"
            aria-label="数字盘"
            style={{ width: stripWidth }}
          >
            {digits.map((digit, index) => {
              const role: 'left' | 'right' | 'mid' | null =
                activePair === null
                  ? null
                  : index === activePair.leftIndex
                    ? 'left'
                    : index === activePair.rightIndex
                      ? 'right'
                      : null;
              return (
                <Drum
                  key={index}
                  index={index}
                  value={digit}
                  n={n}
                  width={width}
                  height={height}
                  turn={
                    lastOp !== null && lastOp.index === index
                      ? { delta: lastOp.delta, seq: lastOp.seq }
                      : null
                  }
                  role={role}
                  blocked={blockedPair !== null && index === blockedPair.leftIndex}
                  step={d}
                  onOperate={onOperate}
                />
              );
            })}
          </div>
        </div>
        <span className="lock__screw lock__screw--right" aria-hidden />
      </div>

      {scrollable && (
        <p className="lock__span">
          <span aria-hidden>←</span>第 {span.from}–{span.to} 位 / 共 {count} 位
          <span aria-hidden>→</span>
        </p>
      )}

      <div className={`lock__verdict${open ? ' is-open' : ''}`}>
        <span className="lock__verdict-dot" aria-hidden />
        {open ? '左右对称 · 锁芯已开' : '尚未对称 · 锁芯闭合'}
      </div>
    </div>
  );
}
