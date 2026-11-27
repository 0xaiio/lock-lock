import { useEffect, useMemo, useRef, useState } from 'react';
import { OFFICIAL_CASES } from '../core/__fixtures__/officialCases';
import { runCases } from '../core/judge';
import { analyze, formatAnswer } from '../core/lock';
import {
  pairCaseFiles,
  parseLockInput,
  type CaseFiles,
  type CaseResult,
  type CaseStatus,
} from '../core/testset';

interface JudgeLabProps {
  readonly onLoad: (config: { w: number; n: number; d: number; digits: number[] }) => void;
}

const STATUS_LABEL: Record<CaseStatus, string> = {
  pass: '通过',
  fail: '不符',
  'missing-expected': '缺期望',
  'bad-input': '输入有误',
};

const ROW_LIMIT = 12;

function caseTag(name: string): string {
  if (name.includes('/public/')) return '公开';
  if (name.includes('/hidden/')) return '隐藏';
  return '';
}

function baseName(name: string): string {
  return name.replace(/^.*\//, '');
}

export function JudgeLab({ onLoad }: JudgeLabProps) {
  const [source, setSource] = useState<'official' | 'imported'>('official');
  const [imported, setImported] = useState<{ path: string; text: string }[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [manual, setManual] = useState('5 8 3\n1 2 8 8 4\n');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const input = fileRef.current;
    if (input === null) return;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
  }, []);

  const cases: CaseFiles[] = useMemo(() => {
    if (source === 'imported') return pairCaseFiles(imported);
    return OFFICIAL_CASES.map((item) => ({
      name: item.name,
      input: item.input,
      expected: item.output,
    }));
  }, [imported, source]);

  const results = useMemo(() => runCases(cases), [cases]);
  const passed = results.filter((item) => item.status === 'pass').length;
  const failed = results.filter(
    (item) => item.status === 'fail' || item.status === 'bad-input',
  ).length;
  const visible = showAll ? results : results.slice(0, ROW_LIMIT);

  async function handleFiles(fileList: FileList | null) {
    if (fileList === null) return;
    const files = Array.from(fileList).filter((file) => /\.(in|out)$/i.test(file.name));
    const read = await Promise.all(
      files.map(async (file) => {
        const path = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
        return { path: path && path.length > 0 ? path : file.name, text: await file.text() };
      }),
    );
    setImported(read);
    setSource('imported');
    setShowAll(false);
  }

  function loadCase(result: CaseResult) {
    if (result.input === null) return;
    onLoad({
      w: result.input.w,
      n: result.input.n,
      d: result.input.d,
      digits: [...result.input.digits],
    });
  }

  const manualParsed = parseLockInput(manual);
  const manualAnswer =
    manualParsed === null
      ? null
      : formatAnswer(analyze(manualParsed.digits, manualParsed.n, manualParsed.d));

  return (
    <section className="judge" aria-label="判题台">
      <div className="section-head">
        <h2>判题台</h2>
        <p>和标准程序用同一套输入输出：跑官方 22 个用例，或者把整个 testsets 文件夹拖进来验证。</p>
      </div>

      <div className="judge__grid">
        <div className="judge__cases">
          <div className="judge__toolbar">
            <div className="seg" role="group" aria-label="用例来源">
              <button
                type="button"
                className={`seg__btn${source === 'official' ? ' is-active' : ''}`}
                onClick={() => {
                  setSource('official');
                  setShowAll(false);
                }}
              >
                官方用例 {OFFICIAL_CASES.length}
              </button>
              {imported.length > 0 && (
                <button
                  type="button"
                  className={`seg__btn${source === 'imported' ? ' is-active' : ''}`}
                  onClick={() => {
                    setSource('imported');
                    setShowAll(false);
                  }}
                >
                  导入的用例 · {cases.length}
                </button>
              )}
            </div>

            <label className="judge__import">
              <input
                ref={fileRef}
                type="file"
                multiple
                onChange={(event) => {
                  void handleFiles(event.target.files);
                  event.target.value = '';
                }}
              />
              <span className="btn">选择 testsets 文件夹</span>
            </label>
          </div>

          <div className="judge__summary">
            <span className="judge__count judge__count--pass">
              <strong>{passed}</strong> 通过
            </span>
            <span className={`judge__count${failed > 0 ? ' judge__count--fail' : ''}`}>
              <strong>{failed}</strong> 未通过
            </span>
            <span className="judge__count judge__count--total">共 {results.length} 个</span>
            {source === 'official' && (
              <span className="judge__note">题目自带 public + hidden 用例</span>
            )}
            {source === 'imported' && imported.length > 0 && (
              <span className="judge__note">已读取 {imported.length} 个 .in / .out 文件</span>
            )}
          </div>

          {results.length === 0 ? (
            <p className="judge__empty">
              还没有用例。选择 testsets 文件夹后，这里会按文件名把 .in 与 .out 配成一组逐个判定。
            </p>
          ) : (
            <div className="table-wrap">
              <table className="cases">
                <thead>
                  <tr>
                    <th scope="col">用例</th>
                    <th scope="col">期望</th>
                    <th scope="col">实际</th>
                    <th scope="col">结果</th>
                    <th scope="col">
                      <span className="sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((result) => (
                    <tr key={result.name} className={result.status === 'pass' ? '' : 'is-flagged'}>
                      <td className="cases__name">
                        {caseTag(result.name) !== '' && (
                          <span className="cases__tag">{caseTag(result.name)}</span>
                        )}
                        {baseName(result.name)}
                      </td>
                      <td>{result.expected?.trim() ?? '—'}</td>
                      <td>{result.actual ?? '—'}</td>
                      <td>
                        <span className={`badge badge--${result.status}`}>
                          {STATUS_LABEL[result.status]}
                        </span>
                      </td>
                      <td>
                        {result.input !== null && (
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => loadCase(result)}
                          >
                            装到锁上
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {results.length > ROW_LIMIT && (
            <button
              type="button"
              className="table-more"
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? `只看前 ${ROW_LIMIT} 个` : `展开全部 ${results.length} 个`}
            </button>
          )}
        </div>

        <div className="judge__manual">
          <h3>手动求解</h3>
          <p className="judge__manual-hint">粘贴任意一组输入，看看标准解法给什么答案。</p>
          <textarea
            className="judge__textarea"
            value={manual}
            spellCheck={false}
            onChange={(event) => setManual(event.target.value)}
            aria-label="手动输入"
          />
          <div className="judge__manual-result">
            {manualParsed === null ? (
              <span className="judge__manual-error">
                需要第一行三个整数 W N D，第二行 W 个 1..N 的数字。
              </span>
            ) : (
              <>
                <span className="judge__manual-label">答案</span>
                <strong className={manualAnswer === 'Impossible' ? 'is-alert' : ''}>
                  {manualAnswer}
                </strong>
                <button type="button" className="link-btn" onClick={() => onLoad(manualParsed)}>
                  装到锁上
                </button>
              </>
            )}
          </div>
          <p className="judge__manual-meta">
            解析：
            {manualParsed === null
              ? '失败'
              : `W=${manualParsed.w} N=${manualParsed.n} D=${manualParsed.d}`}
          </p>
        </div>
      </div>
    </section>
  );
}
