import { useEffect, useRef, useState } from 'react';
import type { Analysis } from '../core/lock';
import { SAMPLE_CASES } from '../data/samples';
import { CONFIG_LIMITS, clampInt, type LockConfig } from '../types';

interface SpecPanelProps {
  readonly config: LockConfig;
  readonly analysis: Analysis;
  readonly onChange: (patch: Partial<LockConfig>) => void;
  readonly onRandom: () => void;
  readonly onResetDigits: () => void;
  readonly onLoadSample: (index: number) => void;
}

interface Draft {
  w: string;
  n: string;
  d: string;
}

function toDraft(config: LockConfig): Draft {
  return { w: String(config.w), n: String(config.n), d: String(config.d) };
}

function readDraft(draft: Draft, config: LockConfig): LockConfig {
  const parse = (text: string, fallback: number) => {
    const value = Number.parseInt(text, 10);
    return Number.isFinite(value) ? value : fallback;
  };
  return {
    w: clampInt(parse(draft.w, config.w), CONFIG_LIMITS.w.min, CONFIG_LIMITS.w.max, config.w),
    n: clampInt(parse(draft.n, config.n), CONFIG_LIMITS.n.min, CONFIG_LIMITS.n.max, config.n),
    d: clampInt(parse(draft.d, config.d), CONFIG_LIMITS.d.min, CONFIG_LIMITS.d.max, config.d),
  };
}

export function SpecPanel({
  config,
  analysis,
  onChange,
  onRandom,
  onResetDigits,
  onLoadSample,
}: SpecPanelProps) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(config));
  const external = `${config.w}/${config.n}/${config.d}`;
  const lastExternal = useRef(external);

  useEffect(() => {
    if (lastExternal.current === external) return;
    lastExternal.current = external;
    setDraft(toDraft(config));
  }, [config, external]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = readDraft(draft, config);
      if (next.w === config.w && next.n === config.n && next.d === config.d) return;
      onChange(next);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [config, draft, onChange]);

  const fields = [
    {
      key: 'w' as const,
      label: '位数 W',
      hint: `${CONFIG_LIMITS.w.min}–${CONFIG_LIMITS.w.max} 位，超过 24 位折叠显示`,
      step: 1,
    },
    {
      key: 'n' as const,
      label: '数字范围 N',
      hint: `每位取 1–N，共 ${config.n} 个数字`,
      step: 1,
    },
    {
      key: 'd' as const,
      label: '每次拨动 D',
      hint: '一次操作把某一位向前或向后推 D 格',
      step: 1,
    },
  ];

  return (
    <aside className="spec" aria-label="锁的规格">
      <div className="spec__head">
        <h2>规格</h2>
        <p>改完立即生效；数字盘会按新规格补齐或裁剪。</p>
      </div>

      <div className="spec__fields">
        {fields.map((field) => (
          <label className="field" key={field.key}>
            <span className="field__label">{field.label}</span>
            <span className="field__input">
              <input
                type="number"
                inputMode="numeric"
                min={CONFIG_LIMITS[field.key].min}
                max={CONFIG_LIMITS[field.key].max}
                step={field.step}
                value={draft[field.key]}
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, [field.key]: event.target.value }))
                }
              />
              <span className="field__suffix">
                {field.key === 'w' ? '位' : field.key === 'n' ? '进制' : '格'}
              </span>
            </span>
            <span className="field__hint">{field.hint}</span>
          </label>
        ))}
      </div>

      <dl className="spec__derived">
        <div>
          <dt>实际步长 D mod N</dt>
          <dd>{analysis.step}</dd>
        </div>
        <div>
          <dt>轨道长度 N / gcd(N,D)</dt>
          <dd>{analysis.orbitSize}</dd>
        </div>
        <div>
          <dt>gcd(N,D)</dt>
          <dd>{analysis.g}</dd>
        </div>
      </dl>

      <div className="spec__actions">
        <button type="button" className="btn" onClick={onRandom}>
          随机一串
        </button>
        <button type="button" className="btn" onClick={onResetDigits}>
          全部拨到 1
        </button>
      </div>

      <div className="spec__samples">
        <span className="spec__samples-label">题面用例</span>
        <div className="spec__samples-row">
          {SAMPLE_CASES.map((sample, index) => (
            <button
              type="button"
              key={sample.name}
              className="chip"
              onClick={() => onLoadSample(index)}
              title={sample.input.replace(/\n/g, ' ')}
            >
              {sample.title}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
