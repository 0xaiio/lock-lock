import { useEffect, useMemo, useRef, useState } from 'react';
import { effectiveStep, type PairAnalysis } from '../core/lock';

/** 画布比例：椭圆轨道留出四周标签的位置。 */
const VIEW_W = 420;
const VIEW_H = 268;
const CX = VIEW_W / 2;
const CY = VIEW_H / 2 + 4;
const RX = 148;
const RY = 84;

/** 一条轨道上画多少个节点圆片（超出就退化成小圆点 + 刻度）。 */
const LABEL_LIMIT = 24;
/** 大轨道最多画多少个点，避免 1000 个元素拖慢页面。 */
const DOT_LIMIT = 96;
/** 虚线弧两端各让出多少格，免得压在 src / target 的圆片上。 */
const ARC_TRIM = 0.34;

interface OrbitRingProps {
  readonly pair: PairAnalysis;
  readonly n: number;
  readonly d: number;
  /** 环从哪一个数字开始铺；默认取这一对的左端。不可达时用它分别画两条轨道。 */
  readonly anchor?: number;
  /** 左端此刻的数字；有值时会在轨道上放出游标，并在拨动时沿环移动。 */
  readonly current?: number;
  /** 这一对的起点数字；缺省取 pair.a。演示中传固定值，起点就不会随拨动移动。 */
  readonly source?: number;
  readonly width?: number;
  /** 关掉动画（测试或静态展示时用）。 */
  readonly animate?: boolean;
  readonly className?: string;
}

function pointAt(index: number, size: number): { x: number; y: number; angle: number } {
  const angle = -90 + (360 * index) / size;
  const rad = (angle * Math.PI) / 180;
  return { x: CX + RX * Math.cos(rad), y: CY + RY * Math.sin(rad), angle };
}

function arcPath(from: number, to: number, size: number): string {
  const start = pointAt(from, size);
  const end = pointAt(to, size);
  const steps = Math.abs(to - from);
  const large = steps > size / 2 ? 1 : 0;
  const sweep = to > from ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${RX} ${RY} 0 ${large} ${sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/** 轨道上的箭头：沿着选定的那条弧，朝 src → target 的方向。 */
function arrowAt(
  index: number,
  direction: 1 | -1,
  size: number,
): { x: number; y: number; deg: number } {
  const point = pointAt(index, size);
  const rad = (point.angle * Math.PI) / 180;
  const dx = -RX * Math.sin(rad) * direction;
  const dy = RY * Math.cos(rad) * direction;
  return { x: point.x, y: point.y, deg: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/**
 * 把一条轨道画成地铁那样的闭合环：
 *   - 环上按 gcd 切出的顺序摆数字，src 与 target 高亮；
 *   - 从 src 到 target 的那一段（向前顺时针 / 向后逆时针）画成虚线并加箭头；
 *   - 拨动时游标沿环滑一格，用来看清「向前」「向后」到底是哪个方向。
 */
export function OrbitRing({
  pair,
  n,
  d,
  anchor,
  current,
  source,
  width = 420,
  animate = true,
  className,
}: OrbitRingProps) {
  const size = Math.max(1, pair.orbitSize);
  const step = effectiveStep(n, d);
  const sourceDigit = source ?? pair.a;
  const start = anchor ?? sourceDigit;

  const digits = useMemo(() => {
    const list: number[] = [];
    for (let index = 0; index < size; index += 1) {
      list.push(((((start - 1 + index * step) % n) + n) % n) + 1);
    }
    return list;
  }, [n, size, start, step]);

  const currentIndex = useMemo(() => {
    if (current === undefined) return null;
    const index = digits.indexOf(current);
    return index >= 0 ? index : null;
  }, [current, digits]);

  // 游标位置只在 requestAnimationFrame 回调里推进，effect 本身不写 state。
  const [pos, setPos] = useState<number | null>(currentIndex);
  const posRef = useRef<number | null>(currentIndex);
  const pairKeyRef = useRef(`${pair.index}:${start}`);

  useEffect(() => {
    const target = currentIndex;
    const key = `${pair.index}:${start}`;
    const switched = pairKeyRef.current !== key;
    pairKeyRef.current = key;
    if (target === null) return;

    const snap = () => {
      const frame = window.requestAnimationFrame(() => {
        posRef.current = target;
        setPos(target);
      });
      return () => window.cancelAnimationFrame(frame);
    };

    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const from = posRef.current;
    if (from === null || from === target || switched || !animate || reduced) return snap();

    const duration = 460;
    const started = performance.now();
    let frame = 0;
    const loop = (now: number) => {
      const ratio = Math.min(1, (now - started) / duration);
      const eased = 1 - (1 - ratio) ** 3;
      const value = from + (target - from) * eased;
      posRef.current = value;
      setPos(value);
      if (ratio < 1) frame = window.requestAnimationFrame(loop);
    };
    frame = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(frame);
  }, [animate, currentIndex, pair.index, start]);

  const cursor = currentIndex === null ? null : pos;
  const travelling = cursor !== null && Math.abs(cursor - (currentIndex ?? 0)) > 0.001;
  // 弧线跟着游标走，拨动过程中剩余的那一段会一点点缩短。
  const from = cursor ?? 0;

  // 目标数字在环上的位置；不可达时它根本不在环上，就只画起点。
  const targetIndex = pair.reachable ? digits.indexOf(pair.b) : -1;
  const forwardToTarget = targetIndex < 0 ? 0 : (targetIndex - from + size) % size;
  const backwardToTarget = targetIndex < 0 ? 0 : size - forwardToTarget;
  const direction: 1 | -1 =
    pair.direction === 'backward'
      ? -1
      : pair.direction === 'forward'
        ? 1
        : forwardToTarget <= backwardToTarget
          ? 1
          : -1;
  const pathSteps = targetIndex < 0 ? 0 : direction === 1 ? forwardToTarget : backwardToTarget;

  const arrows = useMemo(() => {
    if (targetIndex < 0 || pathSteps <= 0) return [];
    // 箭头一律落在相邻两个数字的中间，避开圆片；弧长时抽稀，最多 6 个。
    const count = Math.min(6, pathSteps);
    const stride = Math.ceil(pathSteps / count);
    const list = [] as { x: number; y: number; deg: number }[];
    for (let k = 1; k <= pathSteps; k += stride) {
      list.push(arrowAt(from + direction * (k - 0.5), direction, size));
    }
    return list;
  }, [direction, from, pathSteps, size, targetIndex]);

  const labelled = size <= LABEL_LIMIT;
  const stride = labelled ? 1 : Math.max(1, Math.ceil(size / DOT_LIMIT));
  const dots: number[] = [];
  for (let index = 0; index < size; index += stride) dots.push(index);

  const targetDigit = targetIndex >= 0 ? digits[targetIndex] : null;
  const cursorPoint = cursor !== null ? pointAt(((cursor % size) + size) % size, size) : null;
  const trim = Math.min(ARC_TRIM, pathSteps / 3);

  return (
    <svg
      className={`ring${className ? ` ${className}` : ''}`}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      style={{ width: '100%', maxWidth: width, height: 'auto' }}
      role="img"
      aria-label={`${start} 所在轨道，共 ${size} 个数字`}
      data-orbit-size={size}
    >
      <ellipse className="ring__rail" cx={CX} cy={CY} rx={RX} ry={RY} />
      <ellipse className="ring__rail ring__rail--inner" cx={CX} cy={CY} rx={RX - 7} ry={RY - 7} />

      {pair.reachable && pathSteps > 0 && (
        <path
          className="ring__path"
          d={arcPath(from + direction * trim, from + direction * (pathSteps - trim), size)}
        />
      )}

      {arrows.map((arrow, index) => (
        <path
          key={`arrow-${index}`}
          className="ring__arrow"
          d="M -5 -4 L 5 0 L -5 4 z"
          transform={`translate(${arrow.x.toFixed(2)} ${arrow.y.toFixed(2)}) rotate(${arrow.deg.toFixed(1)})`}
        />
      ))}

      {dots.map((index) => {
        const point = pointAt(index, size);
        const value = digits[index] ?? 1;
        const isSource = value === sourceDigit;
        const isTarget = targetDigit !== null && value === targetDigit;
        const isCursor = cursor !== null && Math.round(cursor) % size === index;
        if (!labelled && !isSource && !isTarget) {
          return (
            <circle
              key={`dot-${index}`}
              className="ring__tick"
              cx={point.x}
              cy={point.y}
              r={isCursor ? 3.4 : 2}
            />
          );
        }
        const classes = [
          'ring__node',
          isSource ? 'is-source' : '',
          isTarget ? 'is-target' : '',
          isCursor ? 'is-cursor' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <g key={`node-${index}`} className={classes}>
            <circle className="ring__node-disc" cx={point.x} cy={point.y} r={13} />
            <text className="ring__node-text" x={point.x} y={point.y}>
              {value}
            </text>
          </g>
        );
      })}

      {cursorPoint !== null && travelling && (
        <circle className="ring__traveller" cx={cursorPoint.x} cy={cursorPoint.y} r={6.5} />
      )}
    </svg>
  );
}
