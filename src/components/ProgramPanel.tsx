import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import templateSource from '../../samples/program-template.cpp?raw';
import { OFFICIAL_CASES } from '../core/__fixtures__/officialCases';
import { analyze, formatAnswer, randomDigits } from '../core/lock';
import type { PathComparison, TraceOp } from '../core/program';
import { CE_LABEL, CE_RUN_TIMEOUT_MS } from '../core/remoteLab';
import { compareRun, type ProgramLab, type ProgramRun, type RunItem } from '../hooks/useProgramLab';

interface ProgramPanelProps {
  readonly lab: ProgramLab;
  /** 当前锁面对应的题目输入（第一行 W N D，第二行数字）。 */
  readonly inputText: string;
  readonly expected: string;
  readonly digits: readonly number[];
  readonly n: number;
  readonly d: number;
  readonly onUseOps: (ops: readonly TraceOp[]) => void;
  /** 展开 / 收起：点演示面板的「我的程序」会自动展开这一块。 */
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** 预览一下「我的程序」在哪一步卡住：从演示面板点「去编译并跑一次」时自增。 */
  readonly runRequest?: number;
}

const VERDICT_LABEL: Record<PathComparison['verdict'], string> = {
  match: '过程一致',
  'same-cost': '同样代价、路径不同',
  longer: '结果对，但绕远了',
  broken: '轨迹不成立',
  'answer-only': '只对比了答案',
  'wrong-answer': '答案不同',
};

function randomCases(count: number): RunItem[] {
  const items: RunItem[] = [];
  for (let index = 0; index < count; index += 1) {
    const w = 2 + Math.floor(Math.random() * 11);
    const n = 2 + Math.floor(Math.random() * 13);
    const d = 1 + Math.floor(Math.random() * (n * 2));
    const digits = randomDigits(w, n);
    const analysis = analyze(digits, n, d);
    const expected = formatAnswer(analysis);
    const lines = [`${w} ${n} ${d}`, digits.join(' ')];
    items.push({ name: `随机 ${index + 1}`, input: `${lines.join('\n')}\n`, expected });
  }
  return items;
}

export function ProgramPanel({
  lab,
  inputText,
  expected,
  digits,
  n,
  d,
  onUseOps,
  open,
  onOpenChange,
  runRequest = 0,
}: ProgramPanelProps) {
  const [source, setSource] = useState('');
  const [name, setName] = useState('my-lock.cpp');
  const [current, setCurrent] = useState<ProgramRun | null>(null);
  const [filter, setFilter] = useState<'all' | 'fail'>('all');
  const fileRef = useRef<HTMLInputElement>(null);

  const ready = lab.phase === 'ready';

  const loadFile = useCallback(async (file: File) => {
    const text = await file.text();
    setSource(text);
    setName(file.name);
  }, []);

  const compileNow = useCallback(async () => {
    setCurrent(null);
    await lab.compile(source === '' ? templateSource : source, name);
  }, [lab, name, source]);

  const runCurrent = useCallback(async () => {
    const run = await lab.runInput(inputText, '当前输入', expected);
    setCurrent(run);
  }, [expected, inputText, lab]);

  const runOfficial = useCallback(async () => {
    setCurrent(null);
    const items: RunItem[] = OFFICIAL_CASES.map((testCase) => ({
      name: testCase.name,
      input: testCase.input,
      expected: testCase.output,
    }));
    await lab.runBatch(items);
  }, [lab]);

  const runRandom = useCallback(async () => {
    setCurrent(null);
    await lab.runBatch(randomCases(20));
  }, [lab]);

  /**
   * 一键跑通：没源码就先用模板，没编译过就先编译，然后跑当前输入，
   * 拿到轨迹后直接交给演示面板 —— 这样「我的程序还没有轨迹」不再是个死胡同。
   */
  const quickStart = useCallback(async () => {
    const text = source === '' ? templateSource : source;
    if (source === '') {
      setSource(text);
      setName('program-template.cpp');
    }
    const compiled =
      lab.phase === 'ready' ||
      (await lab.compile(text, source === '' ? 'program-template.cpp' : name));
    if (!compiled) return;
    const run = await lab.runInput(inputText, '当前输入', expected);
    setCurrent(run);
    if (run !== null && run.ops.length > 0) onUseOps(run.ops);
  }, [expected, inputText, lab, name, onUseOps, source]);

  const requestedRef = useRef(runRequest);
  useEffect(() => {
    if (runRequest === requestedRef.current) return;
    requestedRef.current = runRequest;
    void quickStart();
  }, [quickStart, runRequest]);

  const comparison = useMemo(
    () => compareRun(analyze(digits, n, d), digits, current, n, d),
    [current, d, digits, n],
  );

  const passed = lab.runs.filter(
    (run) => run.actual.trim().toUpperCase() === run.expected.trim().toUpperCase(),
  ).length;
  const failedRuns = lab.runs.filter(
    (run) => run.actual.trim().toUpperCase() !== run.expected.trim().toUpperCase(),
  );
  const shown = filter === 'fail' ? failedRuns : lab.runs;

  return (
    <section className={`section lab${open ? ' is-open' : ''}`} aria-labelledby="lab-title">
      <div className="section-head lab__head">
        <h2 id="lab-title">
          <button
            type="button"
            className="lab__toggle"
            aria-expanded={open}
            aria-controls="lab-body"
            onClick={() => onOpenChange(!open)}
          >
            <span className="lab__toggle-mark" aria-hidden>
              {open ? '−' : '+'}
            </span>
            自定义程序
            <span className="lab__toggle-state">
              {ready ? '已编译 · 可以演示' : '贴 C++ 代码进来，先编译再跑'}
            </span>
          </button>
        </h2>
        <p className="section-note">
          和「我的程序」挨在一起：选它就会展开，编译通过后即可用你的轨迹演示、并与标准程序逐步对比。
        </p>
      </div>

      <div id="lab-body" hidden={!open}>
        {lab.checking ? (
          <p className="lab__status">正在找可用的编译服务…</p>
        ) : lab.backend === 'local' ? (
          <p className="lab__status lab__status--ok">
            本机编译服务已就绪：<span className="mono">{lab.health?.compiler}</span>
            ，源码不出这台机器； 单次编译上限 {(lab.health?.compileTimeoutMs ?? 0) / 1000}{' '}
            秒、运行上限 {(lab.health?.runTimeoutMs ?? 0) / 1000} 秒。
          </p>
        ) : lab.backend === 'remote' ? (
          <p className="lab__status lab__status--ok">
            用在线编译服务：<span className="mono">{CE_LABEL}</span>（godbolt.org，免费、免注册）。
            编译与运行都在那边的服务器上完成，单次约 20–60 ms、上限{' '}
            {Math.round(CE_RUN_TIMEOUT_MS / 1000)} 秒。
            <span className="lab__status-warn">
              注意：你贴进来的源码会发送到 godbolt.org；不想外发就在本机跑 <code>npm run dev</code>
              ，会自动优先用本机 g++。
            </span>
          </p>
        ) : (
          <p className="lab__status lab__status--warn">
            没有可用的编译后端：本地服务没起（本机请跑 <code>npm run dev</code>
            ），在线服务也被关掉了。
          </p>
        )}

        <div className="lab__guide">
          <ol className="lab__guide-steps">
            <li className={`lab__guide-step${source !== '' ? ' is-done' : ''}`}>
              <span className="lab__guide-num">1</span>
              {source !== '' ? '源码就位' : '贴代码或载入模板'}
            </li>
            <li className="lab__guide-arrow" aria-hidden>
              →
            </li>
            <li className={`lab__guide-step${lab.phase === 'ready' ? ' is-done' : ''}`}>
              <span className="lab__guide-num">2</span>
              编译通过
            </li>
            <li className="lab__guide-arrow" aria-hidden>
              →
            </li>
            <li className={`lab__guide-step${current !== null ? ' is-done' : ''}`}>
              <span className="lab__guide-num">3</span>
              跑一次当前输入
            </li>
          </ol>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void quickStart()}
            disabled={!lab.available || lab.busy}
          >
            {lab.busy ? '正在跑…' : '一键跑通'}
          </button>
          <p className="lab__guide-note">
            「一键跑通」= 用当前源码编译 + 拿锁上的密码跑一遍，成功就把轨迹交给上面的演示面板。
          </p>
        </div>
        <div className="lab__grid">
          <div className="lab__editor">
            <div className="lab__bar">
              <span className="lab__file mono">{name}</span>
              <button type="button" className="link-btn" onClick={() => fileRef.current?.click()}>
                选文件
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setSource(templateSource);
                  setName('program-template.cpp');
                }}
              >
                载入模板
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".cpp,.cc,.cxx,.txt,text/plain"
                className="sr-only"
                aria-label="选择源文件"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file !== undefined) void loadFile(file);
                  event.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void compileNow()}
                disabled={!lab.available || lab.phase === 'compiling'}
              >
                {lab.phase === 'compiling' ? '编译中…' : '编译'}
              </button>
            </div>

            <textarea
              className="lab__code mono"
              aria-label="程序源码"
              spellCheck={false}
              placeholder="把 C++ 源码贴在这里，或点「选文件」"
              value={source}
              onChange={(event) => setSource(event.target.value)}
            />

            {lab.diagnostics !== '' && (
              <pre
                className={`lab__diag${lab.phase === 'rejected' ? ' lab__diag--bad' : ''}`}
                aria-live="polite"
              >
                {lab.diagnostics}
              </pre>
            )}

            <details className="lab__howto">
              <summary>轨迹怎么打印？没有轨迹会怎样？</summary>
              <div className="lab__howto-body">
                <p>
                  轨迹只能由你的程序自己打印 —— 答案（一个数字）里读不出它内部把哪一位往哪边拨了。
                  协议很简单：第一行答案，之后每行 <code>盘位下标 方向</code>，下标从 0 开始，方向{' '}
                  <code>1</code> 是向前（+D）、<code>-1</code> 是向后（−D）。
                </p>
                <pre className="lab__howto-code">{`cout << total << '\\n';
for (const auto& op : ops) {
  cout << op.dial << ' ' << (op.dir > 0 ? 1 : -1) << '\\n';
}`}</pre>
                <p>
                  不打印轨迹也能用：答案是数字或 <code>Impossible</code> 就能跑官方 22 例、随机 20
                  组，
                  只是对比结论会显示「只对比了答案」，也不能按你的路径演示。点上面的「载入模板」可以看到完整写法。
                </p>
              </div>
            </details>
          </div>

          <aside className="lab__side">
            <h3 className="lab__title">跑一遍</h3>
            <p className="lab__hint">
              输入按题面格式走标准输入；答案占一行，之后每行 <code>盘位 方向</code>（下标从 0
              开始，±1）就是轨迹。不打印轨迹也能比答案，只是没法比过程。
            </p>
            <div className="lab__actions">
              <button
                type="button"
                className="btn"
                disabled={!ready || lab.busy}
                onClick={() => void runCurrent()}
              >
                用当前串跑
              </button>
              <button
                type="button"
                className="btn"
                disabled={!ready || lab.busy}
                onClick={() => void runOfficial()}
              >
                跑官方 22 例
              </button>
              <button
                type="button"
                className="btn"
                disabled={!ready || lab.busy}
                onClick={() => void runRandom()}
              >
                随机 20 组
              </button>
            </div>
            {lab.running !== null && <p className="lab__hint">正在跑 {lab.running}…</p>}
            {!ready && (
              <p className="lab__hint lab__hint--muted">
                {lab.phase === 'rejected' ? '编译没过，先修到能编译再跑。' : '编译通过后才能运行。'}
              </p>
            )}
          </aside>
        </div>

        {comparison !== null && current !== null && (
          <div className="lab__compare">
            <h3 className="lab__title">
              过程对比
              <span className={`lab__badge lab__badge--${comparison.verdict}`}>
                {VERDICT_LABEL[comparison.verdict]}
              </span>
            </h3>
            <p className="lab__summary">{comparison.summary}</p>
            <dl className="lab__stats">
              <div>
                <dt>你的步数</dt>
                <dd>{comparison.traceCost}</dd>
              </div>
              <div>
                <dt>标准步数</dt>
                <dd>{comparison.expectedCost}</dd>
              </div>
              <div>
                <dt>用时</dt>
                <dd>{current.ms} ms</dd>
              </div>
              <div>
                <dt>首个不同步</dt>
                <dd>{comparison.firstDivergence < 0 ? '无' : comparison.firstDivergence + 1}</dd>
              </div>
            </dl>
            {comparison.steps.length > 0 && (
              <div className="table-wrap">
                <table className="cases lab__steps">
                  <thead>
                    <tr>
                      <th scope="col">步</th>
                      <th scope="col">你的</th>
                      <th scope="col">标准</th>
                      <th scope="col">一致</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.steps.map((step) => (
                      <tr key={step.index}>
                        <td className="mono">{step.index + 1}</td>
                        <td className="mono">
                          {step.mine === null
                            ? '—'
                            : `第 ${step.mine.dial + 1} 位 ${step.mine.direction === 'forward' ? '向前' : '向后'}`}
                        </td>
                        <td className="mono">
                          {step.standard === null
                            ? '—'
                            : `第 ${step.standard.dial + 1} 位 ${step.standard.direction === 'forward' ? '向前' : '向后'}`}
                        </td>
                        <td>
                          <span className={`badge ${step.same ? 'badge--pass' : 'badge--fail'}`}>
                            {step.same ? '一致' : '不同'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {current.notes.length > 0 && (
              <ul className="lab__notes">
                {current.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
            <div className="lab__compare-actions">
              <button
                type="button"
                className="btn btn--primary"
                disabled={current.ops.length === 0}
                onClick={() => onUseOps(current.ops)}
              >
                用我的路径演示
              </button>
              <p className="lab__hint">
                {current.ops.length === 0
                  ? '程序没有打印轨迹，没法在锁上按你的路径演示。'
                  : `切到演示面板的「我的程序」后，这把锁就会按你程序的 ${current.ops.length} 步拨。`}
              </p>
            </div>
          </div>
        )}

        {lab.runs.length > 0 && (
          <div className="lab__results">
            <div className="lab__results-head">
              <h3 className="lab__title">用例结果</h3>
              <p className="lab__hint">
                {passed} 通过 · {failedRuns.length} 未通过 · 共 {lab.runs.length} 个
              </p>
              {failedRuns.length > 0 && (
                <div className="seg" role="group" aria-label="结果筛选">
                  <button
                    type="button"
                    className={`seg__btn${filter === 'all' ? ' is-active' : ''}`}
                    aria-pressed={filter === 'all'}
                    onClick={() => setFilter('all')}
                  >
                    全部
                  </button>
                  <button
                    type="button"
                    className={`seg__btn${filter === 'fail' ? ' is-active' : ''}`}
                    aria-pressed={filter === 'fail'}
                    onClick={() => setFilter('fail')}
                  >
                    只看未通过
                  </button>
                </div>
              )}
            </div>
            <div className="table-wrap">
              <table className="cases">
                <thead>
                  <tr>
                    <th scope="col">用例</th>
                    <th scope="col" className="cases__answer">
                      期望
                    </th>
                    <th scope="col" className="cases__answer">
                      你的
                    </th>
                    <th scope="col">结论</th>
                    <th scope="col" className="cases__answer">
                      用时
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((run) => {
                    const ok =
                      run.actual.trim().toUpperCase() === run.expected.trim().toUpperCase();
                    return (
                      <tr key={run.name}>
                        <td className="cases__name">{run.name}</td>
                        <td className="cases__answer">{run.expected}</td>
                        <td className="cases__answer">
                          {run.error !== null
                            ? '运行失败'
                            : run.actual === ''
                              ? '（无输出）'
                              : run.actual}
                        </td>
                        <td>
                          <span className={`badge ${ok ? 'badge--pass' : 'badge--fail'}`}>
                            {ok ? '通过' : '未通过'}
                          </span>
                        </td>
                        <td className="cases__answer">{run.ms} ms</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {ready && current === null && lab.runs.length === 0 && (
          <p className="lab__hint lab__hint--muted">
            编译通过了。点「用当前串跑」看看这一步的过程，或直接跑 22 个官方用例。
          </p>
        )}
      </div>
    </section>
  );
}
