import { useEffect, useMemo, useRef, useState } from 'react';
import { OFFICIAL_CASES } from '../core/__fixtures__/officialCases';
import { runCases } from '../core/judge';
import { analyze, formatAnswer } from '../core/lock';
import {
  pairCaseFiles,
  parseLockInput,
  type CaseResult,
  type CaseStatus,
  type ParsedInput,
} from '../core/testset';

interface CasePanelProps {
  readonly onLoad: (input: ParsedInput) => void;
}

type Tab = 'official' | 'imported' | 'text';

const STATUS_LABEL: Record<CaseStatus, string> = {
  pass: '通过',
  fail: '不符',
  'missing-expected': '缺期望',
  'bad-input': '输入有误',
};

const ROW_LIMIT = 12;
const HIDDEN_PREVIEW = 8;
const DEFAULT_TEXT = '5 8 3\n1 2 8 8 4\n';

function caseTag(name: string): string {
  if (name.startsWith('public/')) return '公开';
  if (name.startsWith('hidden/')) return '隐藏';
  return '';
}

function baseName(name: string): string {
  return name.replace(/^.*\//, '');
}

function previewDigits(digits: readonly number[]): string {
  if (digits.length <= 10) return digits.join(' ');
  return `${digits.slice(0, 10).join(' ')} … 共 ${digits.length} 位`;
}

/** 官方用例只读，构造成判题器的输入形状。 */
const OFFICIAL_FILES = OFFICIAL_CASES.map((item) => ({
  name: item.name,
  input: item.input,
  expected: item.output,
}));

/**
 * 用例台：把「换一组输入」和「验一遍标准程序」合成一张表。
 * 官方 22 个用例、自己导入的 testsets、粘贴的一段输入，最后都落到同一次 onLoad。
 */
export function CasePanel({ onLoad }: CasePanelProps) {
  const [tab, setTab] = useState<Tab>('official');
  const [imported, setImported] = useState<{ path: string; text: string }[]>([]);
  const [showAllHidden, setShowAllHidden] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  const [text, setText] = useState(DEFAULT_TEXT);
  const [loaded, setLoaded] = useState<string | null>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // 文件夹选择要 webkitdirectory，React 没有对应的 prop，只能挂到 DOM 上。
  useEffect(() => {
    const input = folderRef.current;
    if (input === null) return;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
  }, []);

  const results = useMemo<CaseResult[]>(() => {
    if (tab === 'imported') return runCases(pairCaseFiles(imported));
    return runCases(OFFICIAL_FILES);
  }, [imported, tab]);

  const passed = results.filter((item) => item.status === 'pass').length;
  const failed = results.filter(
    (item) => item.status === 'fail' || item.status === 'bad-input',
  ).length;

  const rows = useMemo(() => {
    if (tab !== 'official') return results;
    const publicRows = results.filter((item) => item.name.startsWith('public/'));
    const hiddenRows = results.filter((item) => item.name.startsWith('hidden/'));
    return [...publicRows, ...(showAllHidden ? hiddenRows : hiddenRows.slice(0, HIDDEN_PREVIEW))];
  }, [results, showAllHidden, tab]);

  const shown = showAllRows ? rows : rows.slice(0, ROW_LIMIT);

  const textParsed = useMemo(() => parseLockInput(text), [text]);
  const textAnswer = useMemo(
    () =>
      textParsed === null
        ? '—'
        : formatAnswer(analyze(textParsed.digits, textParsed.n, textParsed.d)),
    [textParsed],
  );

  function load(result: CaseResult) {
    if (result.input === null) return;
    onLoad({ ...result.input, digits: [...result.input.digits] });
    setLoaded(baseName(result.name));
  }

  async function readFiles(files: FileList | null) {
    if (files === null) return;
    const picked = Array.from(files).filter((file) => /\.(in|out|txt)$/i.test(file.name));
    const read = await Promise.all(
      picked.map(async (file) => {
        const path = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
        return { path: path && path.length > 0 ? path : file.name, text: await file.text() };
      }),
    );
    setImported(read);
    setShowAllRows(false);
    if (read.length > 0) setTab('imported');
  }

  const hiddenCount = results.filter((item) => item.name.startsWith('hidden/')).length;
  const importedEmpty = tab === 'imported' && results.length === 0;

  return (
    <section className="section cases-area" aria-label="用例台">
      <div className="section-head">
        <h2>用例台</h2>
        <p className="section-note">
          官方 22 个用例、你导入的 testsets、或者粘贴一段输入 —— 同一张表里看 W / N /
          D、标准答案与判定结果， 点「装到锁上」直接换掉上面的锁。
        </p>
      </div>

      <div className="cases-area__bar">
        <div className="seg" role="tablist" aria-label="用例来源">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'official'}
            className={`seg__btn${tab === 'official' ? ' is-active' : ''}`}
            onClick={() => {
              setTab('official');
              setShowAllRows(false);
            }}
          >
            官方用例 {OFFICIAL_CASES.length}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'imported'}
            className={`seg__btn${tab === 'imported' ? ' is-active' : ''}`}
            onClick={() => {
              setTab('imported');
              setShowAllRows(false);
            }}
          >
            导入的用例{imported.length > 0 ? ` · ${results.length}` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'text'}
            className={`seg__btn${tab === 'text' ? ' is-active' : ''}`}
            onClick={() => setTab('text')}
          >
            粘贴输入
          </button>
        </div>

        <div className="cases-area__import">
          <label className="link-btn">
            <input
              ref={folderRef}
              type="file"
              multiple
              onChange={(event) => {
                void readFiles(event.target.files);
                event.target.value = '';
              }}
            />
            选择 testsets 文件夹
          </label>
          <span className="cases-area__sep" aria-hidden>
            /
          </span>
          <label className="link-btn">
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".in,.txt,text/plain"
              onChange={(event) => {
                void readFiles(event.target.files);
                event.target.value = '';
              }}
            />
            选单个 .in 文件
          </label>
        </div>
      </div>

      {tab === 'official' && (
        <p className="cases-area__summary">
          <span className="cases-area__count cases-area__count--pass">
            <strong>{passed}</strong> 通过
          </span>
          <span className={`cases-area__count${failed > 0 ? ' cases-area__count--fail' : ''}`}>
            <strong>{failed}</strong> 未通过
          </span>
          <span className="cases-area__count">共 {results.length} 个</span>
          <span className="cases-area__note">题目自带 public 2 个 + hidden {hiddenCount} 个</span>
        </p>
      )}

      {tab === 'imported' && results.length > 0 && (
        <p className="cases-area__summary">
          <span className="cases-area__count cases-area__count--pass">
            <strong>{passed}</strong> 通过
          </span>
          <span className={`cases-area__count${failed > 0 ? ' cases-area__count--fail' : ''}`}>
            <strong>{failed}</strong> 未通过
          </span>
          <span className="cases-area__count">共 {results.length} 个</span>
          <span className="cases-area__note">
            已读取 {imported.length} 个文件，按文件名配 .in / .out
          </span>
        </p>
      )}

      {importedEmpty && (
        <p className="cases-area__empty">
          还没有导入用例：选整个 <code>testsets</code> 文件夹（.in 与 .out 按文件名配对），
          或者只挑几个 <code>.in</code> —— 单文件看不到期望答案，但可以直接装到锁上。
        </p>
      )}

      {tab === 'text' && (
        <div className="cases-area__paste">
          <p className="cases-area__hint">
            第一行 <code>W N D</code>，第二行 W 个数字（每位 1–N 之间）。
          </p>
          <textarea
            className="cases-area__textarea"
            value={text}
            spellCheck={false}
            aria-label="粘贴输入"
            onChange={(event) => setText(event.target.value)}
          />
          {textParsed === null ? (
            <p className="cases-area__error">
              还差一点：需要第一行三个整数 W N D，第二行正好 W 个 1–N 的数字。
            </p>
          ) : (
            <div className="cases-area__preview">
              <span className="cases-area__preview-meta">
                {textParsed.w} 位 · N={textParsed.n} · D={textParsed.d}
              </span>
              <pre className="cases-area__preview-code">{previewDigits(textParsed.digits)}</pre>
              <span className="cases-area__preview-answer">
                标准答案 <strong>{textAnswer}</strong>
              </span>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  onLoad(textParsed);
                  setLoaded('粘贴的输入');
                }}
              >
                应用到锁上
              </button>
            </div>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <div className="table-wrap">
          <table className="cases">
            <thead>
              <tr>
                <th scope="col">用例</th>
                <th scope="col" className="cases__num">
                  W
                </th>
                <th scope="col" className="cases__num">
                  N
                </th>
                <th scope="col" className="cases__num">
                  D
                </th>
                <th scope="col" className="cases__answer">
                  期望
                </th>
                <th scope="col" className="cases__answer">
                  实际
                </th>
                <th scope="col">结果</th>
                <th scope="col">
                  <span className="sr-only">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((result) => (
                <tr key={result.name} className={result.status === 'pass' ? '' : 'is-flagged'}>
                  <td className="cases__name">
                    {caseTag(result.name) !== '' && (
                      <span className="cases__tag">{caseTag(result.name)}</span>
                    )}
                    {baseName(result.name)}
                  </td>
                  <td className="cases__num">{result.input?.w ?? '—'}</td>
                  <td className="cases__num">{result.input?.n ?? '—'}</td>
                  <td className="cases__num">{result.input?.d ?? '—'}</td>
                  <td className="cases__answer">{result.expected?.trim() ?? '—'}</td>
                  <td className="cases__answer">{result.actual ?? '—'}</td>
                  <td>
                    <span className={`badge badge--${result.status}`}>
                      {STATUS_LABEL[result.status]}
                    </span>
                  </td>
                  <td>
                    {result.input !== null && (
                      <button type="button" className="link-btn" onClick={() => load(result)}>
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

      {tab === 'official' && (
        <div className="cases-area__foot">
          {hiddenCount > HIDDEN_PREVIEW && (
            <button
              type="button"
              className="table-more"
              onClick={() => setShowAllHidden((value) => !value)}
            >
              {showAllHidden
                ? `只看前 ${HIDDEN_PREVIEW} 个隐藏用例`
                : `展开全部 ${hiddenCount} 个隐藏用例`}
            </button>
          )}
          {rows.length > ROW_LIMIT && (
            <button
              type="button"
              className="table-more"
              onClick={() => setShowAllRows((value) => !value)}
            >
              {showAllRows ? `只看前 ${ROW_LIMIT} 个` : `展开全部 ${rows.length} 个`}
            </button>
          )}
        </div>
      )}

      <p className="cases-area__status" aria-live="polite">
        {loaded === null ? '还没有载入新状态。' : `已载入：${loaded}`}
      </p>
    </section>
  );
}
