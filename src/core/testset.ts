/**
 * 判题台的输入解析与用例配对。
 *
 * testsets 目录里是 `<name>.in` 与同名 `<name>.out`。用户导入整个文件夹后，
 * 这里把两者配成一组，跑标准解法并与期望输出比对。
 */

export interface ParsedInput {
  readonly w: number;
  readonly n: number;
  readonly d: number;
  readonly digits: number[];
}

export interface CaseFiles {
  readonly name: string;
  readonly input: string;
  readonly expected: string | null;
}

export type CaseStatus = 'pass' | 'fail' | 'missing-expected' | 'bad-input';

export interface CaseResult {
  readonly name: string;
  readonly status: CaseStatus;
  readonly input: ParsedInput | null;
  readonly expected: string | null;
  readonly actual: string | null;
  readonly detail: string;
}

export function parseLockInput(text: string): ParsedInput | null {
  const tokens = text
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map(Number);
  if (tokens.length < 3 || tokens.some((t) => !Number.isFinite(t))) return null;

  const [w, n, d] = tokens as [number, number, number];
  if (w <= 0 || n <= 0 || d <= 0) return null;
  if (tokens.length !== 3 + w) return null;

  const digits = tokens.slice(3, 3 + w);
  if (digits.some((digit) => digit < 1 || digit > n)) return null;

  return { w, n, d, digits };
}

/** 从 `<name>.in` / `<name>.out` 文件名收集用例；其余文件忽略。 */
export function pairCaseFiles(files: readonly { path: string; text: string }[]): CaseFiles[] {
  const groups = new Map<string, { input?: string; expected?: string }>();

  for (const file of files) {
    const match = /^(.*)\.(in|out)$/i.exec(file.path);
    if (!match) continue;
    const name = (match[1] ?? '').replace(/\\/g, '/');
    const entry = groups.get(name) ?? {};
    if (match[2]?.toLowerCase() === 'in') entry.input = file.text;
    else entry.expected = file.text;
    groups.set(name, entry);
  }

  return [...groups.entries()]
    .filter(([, entry]) => entry.input !== undefined)
    .map(([name, entry]) => ({
      name,
      input: entry.input ?? '',
      expected: entry.expected ?? null,
    }))
    .sort((x, y) => x.name.localeCompare(y.name, 'zh-Hans-CN', { numeric: true }));
}

export function normalizeExpected(text: string | null): string | null {
  if (text === null) return null;
  const trimmed = text.trim();
  if (trimmed === '') return null;
  return trimmed;
}

export function compareAnswer(expected: string | null, actual: string): CaseStatus {
  const exp = normalizeExpected(expected);
  if (exp === null) return 'missing-expected';
  if (exp.toLowerCase() === 'impossible') {
    return actual.toLowerCase() === 'impossible' ? 'pass' : 'fail';
  }
  return exp === actual ? 'pass' : 'fail';
}
