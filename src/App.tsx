import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AnalysisSection } from './components/AnalysisSection';
import { DemoPanel, type DemoMode, type DemoSource } from './components/DemoPanel';
import { CasePanel } from './components/CasePanel';
import { Explainer } from './components/Explainer';
import { ProblemBrief } from './components/ProblemBrief';
import { ProgramPanel } from './components/ProgramPanel';
import { LockView } from './components/LockView';
import { SpecPanel } from './components/SpecPanel';
import { analyze, formatAnswer, randomDigits } from './core/lock';
import { parseLockInput, type ParsedInput } from './core/testset';
import { SAMPLE_CASES } from './data/samples';
import { useDemo } from './hooks/useDemo';
import { useProgramLab } from './hooks/useProgramLab';
import { buildTracePlan, type TraceOp } from './core/program';
import { initialLockState, lockReducer } from './state/lockState';
import { CONFIG_LIMITS, clampInt, type LockConfig } from './types';

const INITIAL_CONFIG: LockConfig = { w: 5, n: 8, d: 3 };
const INITIAL_DIGITS = [1, 2, 8, 8, 4];

interface SharedState {
  readonly config: LockConfig;
  readonly digits: number[];
}

/** 从 #w=5&n=8&d=3&digits=1.2.8.8.4 恢复状态，方便把某一题直接发给别人。 */
function readSharedState(): SharedState | null {
  if (typeof window === 'undefined') return null;
  const raw = window.location.hash.replace(/^#/, '');
  if (raw.length === 0) return null;
  const params = new URLSearchParams(raw);
  const w = Number.parseInt(params.get('w') ?? '', 10);
  const n = Number.parseInt(params.get('n') ?? '', 10);
  const d = Number.parseInt(params.get('d') ?? '', 10);
  if (![w, n, d].every((value) => Number.isFinite(value) && value > 0)) return null;
  const digits = (params.get('digits') ?? '')
    .split('.')
    .filter((token) => token.length > 0)
    .map((token) => Number.parseInt(token, 10));
  if (digits.length !== w) return null;
  if (digits.some((digit) => !Number.isFinite(digit) || digit < 1 || digit > n)) return null;
  return {
    config: {
      w: clampInt(w, CONFIG_LIMITS.w.min, CONFIG_LIMITS.w.max, INITIAL_CONFIG.w),
      n: clampInt(n, CONFIG_LIMITS.n.min, CONFIG_LIMITS.n.max, INITIAL_CONFIG.n),
      d: clampInt(d, CONFIG_LIMITS.d.min, CONFIG_LIMITS.d.max, INITIAL_CONFIG.d),
    },
    digits,
  };
}

export default function App() {
  const [initial] = useState<SharedState | null>(readSharedState);

  const [config, setConfig] = useState<LockConfig>(initial?.config ?? INITIAL_CONFIG);
  const [lock, dispatch] = useReducer(
    lockReducer,
    initialLockState(initial?.digits ?? INITIAL_DIGITS),
  );
  const [pairedIndex, setPairedIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [demoOn, setDemoOn] = useState(true);
  const [demoMode, setDemoMode] = useState<DemoMode>('auto');
  const [demoSource, setDemoSource] = useState<DemoSource>('standard');
  // 自定义程序紧挨着演示面板放，选「我的程序」时自动展开。
  const [labOpen, setLabOpen] = useState(false);
  // 自增一次 = 请「自定义程序」立刻编译并跑一遍当前输入（从演示面板跳过去用）。
  const [setupTick, setSetupTick] = useState(0);
  // 自定义程序产出的轨迹。带上当时的输入，输入一变轨迹就作废，避免拿错数据演示。
  const [customTrace, setCustomTrace] = useState<{ input: string; ops: TraceOp[] } | null>(null);
  const lab = useProgramLab();

  const analysis = useMemo(
    () => analyze(lock.digits, config.n, config.d),
    [lock.digits, config.n, config.d],
  );
  const demo = useDemo({ n: config.n, d: config.d, dispatch });
  const stopDemo = demo.stop;

  // 题面格式的输入串：自定义程序原样吃这个，和官方用例一个形状。
  const inputText = useMemo(
    () => `${config.w} ${config.n} ${config.d}\n${lock.digits.join(' ')}\n`,
    [config, lock.digits],
  );
  const customOps =
    customTrace !== null && customTrace.input === inputText ? customTrace.ops : null;
  // 轨迹一旦和当前密码对不上就退回标准程序，不去改状态：来源是按轨迹算出来的。
  const effectiveSource: DemoSource = customOps === null ? 'standard' : demoSource;
  const customPlan = useMemo(
    () => (customOps === null ? null : buildTracePlan(customOps, analysis)),
    [analysis, customOps],
  );

  // 关掉演示模式就把脚本丢掉：锁回到用户手里，轨道与进度一起收起。
  const toggleDemo = useCallback(
    (next: boolean) => {
      setDemoOn(next);
      if (!next) stopDemo();
    },
    [stopDemo],
  );

  // 事件回调里要读最近一次的状态，但不希望回调本身随状态重建：
  // 把最新值写进 ref（只在 effect 里写），回调通过 ref 取。
  const latest = useRef({ config, digits: lock.digits });
  useEffect(() => {
    latest.current = { config, digits: lock.digits };
  }, [config, lock.digits]);

  // 地址栏同步：刷新或把链接发给别人时都能回到同一把锁。
  useEffect(() => {
    const params = new URLSearchParams();
    params.set('w', String(config.w));
    params.set('n', String(config.n));
    params.set('d', String(config.d));
    params.set('digits', lock.digits.join('.'));
    const next = `#${params.toString()}`;
    if (window.location.hash !== next) window.history.replaceState(null, '', next);
  }, [config, lock.digits]);

  const activePair = analysis.pairs[pairedIndex] ?? analysis.pairs[0] ?? null;
  // 演示中锁面的高亮与自动横向滚动要跟着正在拨的那一对走，而不是跟着表格里的选中项。
  const demoPair = demo.currentPair === null ? null : (analysis.pairs[demo.currentPair] ?? null);
  // 演示模式一开就要有轨道可看：还没开播时先聚焦第一个没对齐的对（用户点过的对优先）。
  const previewPair = useMemo(() => {
    const picked = analysis.pairs[pairedIndex] ?? null;
    if (picked !== null && picked.cost > 0) return picked;
    return analysis.pairs.find((pair) => pair.cost > 0) ?? picked;
  }, [analysis.pairs, pairedIndex]);
  const demoFocusPair = demoPair ?? previewPair;
  const lockPair = demoOn && demoFocusPair !== null ? demoFocusPair : activePair;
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

  const loadParsed = useCallback(
    (input: ParsedInput) => {
      loadConfig({ w: input.w, n: input.n, d: input.d }, input.digits);
    },
    [loadConfig],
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
      loadParsed(parsed);
    },
    [loadParsed],
  );

  const startDemo = useCallback(() => {
    if (effectiveSource === 'custom' && customPlan !== null) {
      demo.startWithPlan(customPlan, demoMode === 'auto');
      return;
    }
    demo.start(analysis, demoMode === 'auto');
  }, [analysis, customPlan, demo, demoMode, effectiveSource]);
  const nextDemoStep = useCallback(
    () => demo.next(analysis, customPlan),
    [analysis, customPlan, demo],
  );

  // 自定义程序跑出了轨迹：切到「我的程序」并把演示打开，但先不自己动。
  const useProgramOps = useCallback(
    (ops: readonly TraceOp[]) => {
      stopDemo();
      setCustomTrace({ input: inputText, ops: [...ops] });
      setDemoSource('custom');
      setDemoOn(true);
      setLabOpen(true);
    },
    [inputText, stopDemo],
  );

  // 我的程序还没有轨迹：展开自定义程序并请它跑一次，轨迹回来就自动接上。
  const requestCustomSetup = useCallback(() => {
    setDemoOn(true);
    setDemoSource('custom');
    setLabOpen(true);
    setSetupTick((tick) => tick + 1);
  }, []);

  // 点「我的程序」就把自定义程序区拉出来；标准程序不需要它。
  const changeSource = useCallback((next: DemoSource) => {
    setDemoSource(next);
    if (next === 'custom') setLabOpen(true);
  }, []);

  const randomize = useCallback(() => {
    const { w, n } = latest.current.config;
    stopDemo();
    dispatch({ type: 'load', digits: randomDigits(w, n), w, n });
  }, [stopDemo]);

  const resetDigits = useCallback(() => {
    const { w, n } = latest.current.config;
    stopDemo();
    dispatch({ type: 'load', digits: Array.from({ length: w }, () => 1), w, n });
  }, [stopDemo]);

  const copyLink = useCallback(() => {
    const url = window.location.href;
    const finish = () => setCopied(true);
    if (navigator.clipboard?.writeText !== undefined) {
      void navigator.clipboard.writeText(url).then(finish, finish);
    } else {
      finish();
    }
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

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
          <button type="button" className="link-btn masthead__copy" onClick={copyLink}>
            {copied ? '链接已复制' : '复制当前状态链接'}
          </button>
        </div>
        <h1>密码锁</h1>
        <p className="masthead__lede">
          每次操作，只把其中一位数字向前或向后推 <strong>D</strong> 格。把这串数字拨成左右对称，
          <br className="lede-br" />
          最少要拨几次自己拨动试试看，也可以交给标准解法或自定义程序一步步演示。
        </p>
        <ProblemBrief />
      </header>

      <section className="bench" aria-label="操作台">
        <div className="bench__stage">
          <p className={`status status--${statusClass} status--stage`}>
            <span className="status__dot" aria-hidden />
            {statusText}
          </p>
          <LockView
            digits={lock.digits}
            n={config.n}
            d={config.d}
            open={analysis.palindrome}
            activePair={lockPair}
            blockedPair={analysis.blockedPair}
            lastOp={lock.lastOp}
            onOperate={operate}
          />

          <div className="bench__controls">
            <button
              type="button"
              className="btn"
              onClick={() => dispatch({ type: 'undo' })}
              disabled={lock.log.length === 0 || demo.active}
              title={demo.active ? '演示中用「上一步」回退' : undefined}
            >
              撤销一步
            </button>
            <div className="dirkey" aria-label="拨动方向说明">
              <span className="dirkey__item dirkey__item--fwd">
                <span className="dirkey__arrow" aria-hidden>
                  ↑
                </span>
                向前 <strong>+{config.d}</strong>
              </span>
              <span className="dirkey__item dirkey__item--back">
                <span className="dirkey__arrow" aria-hidden>
                  ↓
                </span>
                向后 <strong>−{config.d}</strong>
              </span>
              <span className="dirkey__note">
                {demo.active
                  ? '演示中：拨动任意数字盘会退出演示，改成手动拨'
                  : '拖动数字盘 / 点上下半边 / 方向键，一次手势 = 一次拨动'}
              </span>
            </div>
          </div>

          <DemoPanel
            demo={demo}
            analysis={analysis}
            digits={lock.digits}
            on={demoOn}
            onToggle={toggleDemo}
            mode={demoMode}
            onModeChange={setDemoMode}
            pair={demoFocusPair}
            source={demoSource}
            onSourceChange={changeSource}
            customReady={customOps !== null}
            onSetupCustom={requestCustomSetup}
            onStart={startDemo}
            onNext={nextDemoStep}
          />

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

      <ProgramPanel
        lab={lab}
        inputText={inputText}
        expected={answer}
        digits={lock.digits}
        n={config.n}
        d={config.d}
        onUseOps={useProgramOps}
        open={labOpen}
        onOpenChange={setLabOpen}
        runRequest={setupTick}
      />

      <CasePanel onLoad={loadParsed} />

      <AnalysisSection
        analysis={analysis}
        digits={lock.digits}
        activeIndex={activePair?.index ?? 0}
        onSelect={setPairedIndex}
      />

      <Explainer analysis={analysis} pair={activePair} />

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
