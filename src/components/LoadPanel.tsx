import { useMemo, useRef, useState } from 'react';
import { OFFICIAL_CASES } from '../core/__fixtures__/officialCases';
import { analyze, formatAnswer, type Analysis } from '../core/lock';
import { parseLockInput, type ParsedInput } from '../core/testset';

interface LoadPanelProps {
  readonly onLoad: (input: ParsedInput) => void;
}

const HIDDEN_PREVIEW = 8;
const DEFAULT_TEXT = '5 8 3\n1 2 8 8 4\n';

function previewDigits(digits: readonly number[]): string {
  if (digits.length <= 10) return digits.join(' ');
  return `${digits.slice(0, 10).join(' ')} … 共 ${digits.length} 位`;
}

function answerOf(parsed: ParsedInput | null): { text: string; analysis: Analysis | null } {
  if (parsed === null) return { text: '—', analysis: null };
  const analysis = analyze(parsed.digits, parsed.n, parsed.d);
  return { text: formatAnswer(analysis), analysis };
}

function baseName(name: string): string {
  return name.replace(/^.*\//, '');
}

/**
 * 载入初始状态：题面 / 隐藏样例、单个 .in 文件、直接粘贴一段输入。
 * 三条路径最后都落到同一次 `onLoad`，避免解锁入口各写一套解析。
 */
export function LoadPanel({ onLoad }: LoadPanelProps) {
  const [tab, setTab] = useState<'builtin' | 'file' | 'text'>('builtin');
  const [showAllHidden, setShowAllHidden] = useState(false);
  const [file, setFile] = useState<{
    name: string;
    text: string;
    parsed: ParsedInput | null;
  } | null>(null);
  const [text, setText] = useState(DEFAULT_TEXT);
  const [dragging, setDragging] = useState(false);
  const [loaded, setLoaded] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const official = useMemo(
    () =>
      OFFICIAL_CASES.map((item) => ({
        ...item,
        parsed: parseLockInput(item.input),
      })),
    [],
  );
  const publicCases = official.filter((item) => item.name.includes('public/'));
  const hiddenCases = official.filter((item) => item.name.includes('hidden/'));
  const visibleHidden = showAllHidden ? hiddenCases : hiddenCases.slice(0, HIDDEN_PREVIEW);

  const textParsed = useMemo(() => parseLockInput(text), [text]);
  const textAnswer = useMemo(() => answerOf(textParsed), [textParsed]);
  const fileAnswer = useMemo(() => answerOf(file?.parsed ?? null), [file]);

  async function readFile(next: File | undefined) {
    if (next === undefined) return;
    const content = await next.text();
    setFile({ name: next.name, text: content, parsed: parseLockInput(content) });
  }

  function load(parsed: ParsedInput | null, label: string) {
    if (parsed === null) return;
    onLoad(parsed);
    setLoaded(label);
  }

  const rows = (items: typeof official, tag: string) => (
    <ul className="loadlist">
      {items.map((item) => {
        const answer = answerOf(item.parsed).text;
        return (
          <li className="loadrow" key={item.name}>
            <span className="loadrow__tag">{tag}</span>
            <span className="loadrow__name">{baseName(item.name)}</span>
            <span className="loadrow__spec">
              {item.parsed === null
                ? '输入有误'
                : `${item.parsed.w} 位 · N=${item.parsed.n} · D=${item.parsed.d}`}
            </span>
            <span className="loadrow__digits">{previewDigits(item.parsed?.digits ?? [])}</span>
            <span className={`loadrow__answer${answer === 'Impossible' ? ' is-alert' : ''}`}>
              {answer}
            </span>
            <button
              type="button"
              className="link-btn"
              disabled={item.parsed === null}
              onClick={() => load(item.parsed, baseName(item.name))}
            >
              装到锁上
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <section className="load" aria-label="载入初始状态">
      <div className="section-head">
        <h2>载入初始状态</h2>
        <p>把任意一组题面输入放进上面的锁：题面与隐藏样例、单个 .in 文件，或者直接粘贴。</p>
      </div>

      <div className="load__tabs" role="tablist" aria-label="载入方式">
        {(
          [
            ['builtin', `内置样例 ${OFFICIAL_CASES.length}`],
            ['file', '导入文件'],
            ['text', '粘贴输入'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`seg__btn${tab === key ? ' is-active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'builtin' && (
        <div className="load__body">
          <p className="load__hint">
            题目自带 <strong>{publicCases.length}</strong> 个公开用例、
            <strong>{hiddenCases.length}</strong>{' '}
            个隐藏用例；隐藏用例只在测试集里出现，载入后可以直接拿来看标准解法的每一步。
          </p>
          <div className="loadlist__head" aria-hidden>
            <span>来源</span>
            <span>名称</span>
            <span>规格</span>
            <span>数字</span>
            <span className="loadlist__num">标准答案</span>
            <span className="loadlist__num">操作</span>
          </div>
          {publicCases.length > 0 && (
            <div className="load__group">
              <h3 className="load__group-title">公开用例</h3>
              {rows(publicCases, '公开')}
            </div>
          )}
          {hiddenCases.length > 0 && (
            <div className="load__group">
              <h3 className="load__group-title">
                隐藏用例
                <span className="load__group-meta">共 {hiddenCases.length} 个</span>
              </h3>
              {rows(visibleHidden, '隐藏')}
              {hiddenCases.length > HIDDEN_PREVIEW && (
                <button
                  type="button"
                  className="table-more"
                  onClick={() => setShowAllHidden((value) => !value)}
                >
                  {showAllHidden
                    ? `只看前 ${HIDDEN_PREVIEW} 个`
                    : `展开全部 ${hiddenCases.length} 个隐藏用例`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'file' && (
        <div className="load__body">
          <div
            className={`load__drop${dragging ? ' is-dragging' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              void readFile(event.dataTransfer.files[0]);
            }}
          >
            <p className="load__drop-title">把 .in 文件拖到这里，或选择文件</p>
            <p className="load__drop-hint">
              内容是判题系统的输入格式：第一行 <code>W N D</code>，第二行 W 个数字。
            </p>
            <label className="btn load__drop-btn">
              <input
                ref={fileRef}
                type="file"
                accept=".in,.txt,text/plain"
                onChange={(event) => {
                  void readFile(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              选择文件
            </label>
          </div>

          {file !== null && (
            <div className="load__preview">
              <div className="load__preview-head">
                <span className="load__preview-name">{file.name}</span>
                <span className="load__preview-meta">
                  {file.parsed === null
                    ? '解析失败'
                    : `${file.parsed.w} 位 · N=${file.parsed.n} · D=${file.parsed.d}`}
                </span>
              </div>
              <pre className="load__preview-code">{previewDigits(file.parsed?.digits ?? [])}</pre>
              {file.parsed === null ? (
                <p className="load__error">
                  这个文件不符合输入格式：需要第一行三个整数 W N D，第二行 W 个 1–N 的数字。
                </p>
              ) : (
                <div className="load__preview-foot">
                  <span className="load__preview-answer">
                    标准答案 <strong>{fileAnswer.text}</strong>
                  </span>
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => load(file.parsed, file.name)}
                  >
                    应用到锁上
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'text' && (
        <div className="load__body">
          <p className="load__hint">
            按判题格式粘贴：第一行 <code>W N D</code>，第二行 W 个数字（每位在 1–N 之间）。
          </p>
          <textarea
            className="load__textarea"
            value={text}
            spellCheck={false}
            aria-label="粘贴输入"
            onChange={(event) => setText(event.target.value)}
          />
          <div className="load__preview load__preview--inline">
            {textParsed === null ? (
              <p className="load__error">
                还差一点：需要第一行三个整数 W N D，第二行正好 W 个 1–N 的数字。
              </p>
            ) : (
              <>
                <div className="load__preview-head">
                  <span className="load__preview-meta">
                    {textParsed.w} 位 · N={textParsed.n} · D={textParsed.d}
                  </span>
                  <span className="load__preview-answer">
                    标准答案 <strong>{textAnswer.text}</strong>
                  </span>
                </div>
                <pre className="load__preview-code">{previewDigits(textParsed.digits)}</pre>
                <div className="load__preview-foot">
                  <span className="load__preview-note">
                    载入后可以按「自动演示解法」，或自己拨。
                  </span>
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => load(textParsed, '粘贴的输入')}
                  >
                    应用到锁上
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <p className="load__status" aria-live="polite">
        {loaded === null ? '还没有载入新状态。' : `已载入：${loaded}`}
      </p>
    </section>
  );
}
