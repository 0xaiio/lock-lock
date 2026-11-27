import { analyze, formatAnswer } from './lock';
import { compareAnswer, parseLockInput, type CaseFiles, type CaseResult } from './testset';

/** 对单个用例执行标准解法并比对期望输出。 */
export function runCase(files: CaseFiles): CaseResult {
  const parsed = parseLockInput(files.input);
  if (parsed === null) {
    return {
      name: files.name,
      status: 'bad-input',
      input: null,
      expected: files.expected,
      actual: null,
      detail: '输入无法解析：需要 W N D 与 W 个 1..N 的数字。',
    };
  }

  const actual = formatAnswer(analyze(parsed.digits, parsed.n, parsed.d));
  const status = compareAnswer(files.expected, actual);
  return {
    name: files.name,
    status,
    input: parsed,
    expected: files.expected,
    actual,
    detail:
      status === 'pass'
        ? '与期望输出一致'
        : status === 'missing-expected'
          ? '没有 .out，只运行了程序'
          : `期望 ${files.expected?.trim() ?? ''}，实际 ${actual}`,
  };
}

export function runCases(cases: readonly CaseFiles[]): CaseResult[] {
  return cases.map(runCase);
}
