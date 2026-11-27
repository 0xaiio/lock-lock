import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AnalysisSection } from './components/AnalysisSection';
import { Explainer } from './components/Explainer';
import { JudgeLab } from './components/JudgeLab';
import { LockView } from './components/LockView';
import { SpecPanel } from './components/SpecPanel';
import { analyze, formatAnswer, randomDigits } from './core/lock';
import { parseLockInput } from './core/testset';
import { SAMPLE_CASES } from './data/samples';
import { useDemo } from './hooks/useDemo';
import { initialLockState, lockReducer } from './state/lockState';
import { CONFIG_LIMITS, clampInt, type LockConfig } from './types';

const INITIAL_CONFIG: LockConfig = { w: 5, n: 8, d: 3 };

export default function App() {
  const [config, setConfig] = useState<LockConfig>(INITIAL_CONFIG);
  const [lock, dispatch] = useReducer(lockReducer, initialLockState([1, 2, 8, 8, 4]));
  const [pairedIndex, setPairedIndex] = useState(0);

  const analysis = useMemo(
    () => analyze(lock.digits, config.n, config.d),
    [lock.digits, config.n, config.d],
  );
  const demo = useDemo({ n: config.n, d: config.d, dispatch });
  const stopDemo = demo.stop;

  // 事件回调里要读最近一次的状态，但不希望回调本身随状态重建：
  // 把最新值写进 ref（只在 effect 里写），回调通过 ref 取。
  const latest = useRef({ config, digits: lock.digits });
  useEffect(() => {
    latest.current = { config, digits: lock.digits };
  }, [config, lock.digits]);

  const activePair = analysis.pairs[pairedIndex] ?? analysis.pairs[0] ?? null;
  const aligned = analysis.pairs.filter((pair) => pair.cost === 0).length;

  const applyConfig = useCallback(
    (next: LockConfig) => {
      stopDemo();
      setConfig(next);
      setPairedIndex(0);
      dispatch({ type: 'load', digits: latest.current.digits, w: next.w, n: next.n });
    },
    [stopDemo],
  );

  const handleConfigChange = useCallback(
    (patch: Partial<LockConfig>) => {
      const base = latest.current.config;
      applyConfig({
        w: clampInt(patch.w ?? base.w, CONFIG_LIMITS.w.min, CONFIG_LIMITS.w.max, base.w),
        n: clampInt(patch.n ?? base.n, CONFIG_LIMITS.n.min, CONFIG_LIMITS.n.max, base.n),
        d: clampInt(patch.d ?? base.d, CONFIG_LIMITS.d.min, CONFIG_LIMITS.d.max, base.d),
      });
    },
    [applyConfig],
  );

  const loadConfig = useCallback(
    (next: LockConfig, digits: readonly number[]) => {
      stopDemo();
      setConfig(next);
      setPairedIndex(0);
      dispatch({ type: 'load', digits, w: next.w, n: next.n });
    },
    [stopDemo],
  );

  const operate = useCallback(
    (index: number, delta: 1 | -1) => {
      stopDemo();
      dispatch({
        type: 'op',
        index,
        delta,
        n: latest.current.config.n,
        d: latest.current.config.d,
      });
      const owner = analysis.pairs.find(
        (pair) => pair.leftIndex === index || pair.rightIndex === index,
      );
      if (owner !== undefined) setPairedIndex(owner.index);
    },
    [analysis.pairs, stopDemo],
  );

  const loadSample = useCallback(
    (index: number) => {
      const sample = SAMPLE_CASES[index];
      if (sample === undefined) return;
      const parsed = parseLockInput(sample.input);
      if (parsed === null) return;
      loadConfig({ w: parsed.w, n: parsed.n, d: parsed.d }, parsed.digits);
    },
    [loadConfig],
  );

  const randomize = useCallback(() => {
    const { w, n } = latest.current.config;
    dispatch({ type: 'load', digits: randomDigits(w, n), w, n });
  }, []);

  const resetDigits = useCallback(() => {
    const { w, n } = latest.current.config;
    dispatch({ type: 'load', digits: Array.from({ length: w }, () => 1), w, n });
  }, []);

  const answer = formatAnswer(analysis);
  const impossible = analysis.impossible;
  const previewDigits =
    lock.digits.length > 8
      ? `${lock.digits.slice(0, 8).join(' ')} … 共 ${lock.digits.length} 位`
      : lock.digits.join(' ');
  const statusClass = impossible ? 'alert' : analysis.palindrome ? 'ok' : 'busy';
  const statusText = impossible
    ? '有镜像对不在同一轨道上，这串密码无法对称'
    : analysis.palindrome
      ? '左右已经对称，锁芯可以打开'
      : `还有 ${analysis.pairs.filter((pair) => pair.cost > 0).length} 对没对齐，最少 ${analysis.total} 次`;

  return (
    <div className="page">
      <header className="masthead">
        <div className="masthead__meta">
          <span className="tag">题目 000001</span>
          <span className="tag tag--quiet">密码锁 / 对称打乱</span>
        </div>
        <h1>密码锁</h1>
        <p className="masthead__lede">
          每次操作，只把其中一位数字向前或向后推 <strong>D</strong> 格。把这串数字拨成左右对称，
          最少要拨几次？下面的锁可以真的拨，也可以交给标准解法一步步演示。
        </p>
        <p className={`status status--${statusClass}`}>
          <span className="status__dot" aria-hidden />
          {statusText}
        </p>
      </header>

      <section className="bench" aria-label="操作台">
        <div className="bench__stage">
          <LockView
            digits={lock.digits}
            n={config.n}
            open={analysis.palindrome}
            activePair={activePair}
            blockedPair={analysis.blockedPair}
            lastOp={lock.lastOp}
            onOperate={operate}
          />

          <div className="bench__controls">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => (demo.playing ? demo.stop() : demo.start(analysis))}
            >
              {demo.playing ? '停止演示' : '自动演示解法'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => dispatch({ type: 'undo' })}
              disabled={lock.log.length === 0}
            >
              撤销一步
            </button>
            <span className="bench__hint">
              拖动数字盘，或点击盘的上 / 下半边；也可以聚焦后按方向键。一次拖动 = 一次拨动。
            </span>
          </div>

          <div className="bench__demo" aria-live="polite">
            <p className={`bench__caption${demo.playing ? ' is-live' : ''}`}>
              {demo.caption || '按「自动演示解法」，标准程序会一对一对地把左边拨到右边。'}
            </p>
            <div className="demo-meter">
              <div className="demo-meter__track">
                <div
                  className="demo-meter__fill"
                  style={{ width: `${Math.round(demo.progress * 100)}%` }}
                />
              </div>
              <span className="demo-meter__label">
                {demo.opsTotal > 0 ? `${demo.opsDone} / ${demo.opsTotal} 次拨动` : '待演示'}
              </span>
            </div>
          </div>

          {lock.log.length > 0 ? (
            <ol className="log" aria-label="最近拨动">
              {lock.log.slice(-4).map((record) => (
                <li key={record.seq} className="log__item">
                  <span className="log__dial">第 {record.index + 1} 位</span>
                  <span className="log__move">
                    {record.before} {record.delta === 1 ? '向前' : '向后'} → {record.after}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="log log--empty">拨动后会在这里留下最近几步记录，随时可以撤销。</p>
          )}

          <div className="io" aria-label="标准程序的输入与输出">
            <div className="io__col">
              <span className="io__label">输入</span>
              <pre className="io__code">{`${config.w} ${config.n} ${config.d}\n${previewDigits}`}</pre>
            </div>
            <div className={`io__col io__col--out${impossible ? ' is-alert' : ''}`}>
              <span className="io__label">输出</span>
              <pre className="io__code io__code--answer">{answer}</pre>
            </div>
          </div>
        </div>

        <SpecPanel
          config={config}
          analysis={analysis}
          onChange={handleConfigChange}
          onRandom={randomize}
          onResetDigits={resetDigits}
          onLoadSample={loadSample}
        />
      </section>

      <section className="readouts" aria-label="读数">
        <div className="readout readout--answer">
          <span className="readout__label">标准答案</span>
          <span className={`readout__value${impossible ? ' is-alert' : ''}`}>{answer}</span>
          <span className="readout__foot">{impossible ? 'Impossible' : '最少拨动次数'}</span>
        </div>
        <div className="readout">
          <span className="readout__label">已对齐镜像对</span>
          <span className="readout__value">
            {aligned}
            <span className="readout__unit"> / {analysis.pairs.length}</span>
          </span>
          <span className="readout__foot">左右相同的对数</span>
        </div>
        <div className="readout">
          <span className="readout__label">本次已拨动</span>
          <span className="readout__value">
            {lock.log.length}
            <span className="readout__unit"> 次</span>
          </span>
          <span className="readout__foot">手动与演示合计</span>
        </div>
        <div className="readout">
          <span className="readout__label">当前密码</span>
          <span className="readout__digits">
            {lock.digits.slice(0, 8).join(' ')}
            {lock.digits.length > 8 ? ' …' : ''}
          </span>
          <span className="readout__foot">
            W = {lock.digits.length} N = {config.n} D = {config.d}
          </span>
        </div>
      </section>

      <AnalysisSection
        analysis={analysis}
        activeIndex={activePair?.index ?? 0}
        onSelect={setPairedIndex}
      />

      <Explainer analysis={analysis} pair={activePair} />

      <JudgeLab onLoad={(next) => loadConfig({ w: next.w, n: next.n, d: next.d }, next.digits)} />

      <footer className="footer">
        <p>
          求解与判定全部在浏览器内完成，核心逻辑与 <code>solution/coded-lock-sim.cpp</code> 等价：
          每对取 min(向前, 向后)，任一对不可达即 Impossible。
        </p>
        <p className="footer__path">
          题面：D:\Courses\cpp\cpp-exams\20261125-Exam2\20261125-Exam2-2601-Problems\problems\000001\
        </p>
      </footer>
    </div>
  );
}
