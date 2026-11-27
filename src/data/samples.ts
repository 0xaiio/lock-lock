/**
 * 自带样例：题面的两个样例 + 补充样例。
 * 真正的判题台支持导入 `testsets/current` 整个文件夹（public + hidden）。
 */
import type { CaseFiles } from '../core/testset';

export interface SampleCase extends CaseFiles {
  readonly title: string;
}

export const SAMPLE_CASES: readonly SampleCase[] = [
  {
    title: '样例一',
    name: 'public/001',
    input: '5 8 3\n1 2 8 8 4\n',
    expected: '3\n',
  },
  {
    title: '样例二 · 不可达',
    name: 'public/002',
    input: '2 4 2\n1 4\n',
    expected: 'Impossible\n',
  },
  {
    title: '补充样例',
    name: 'sample/003',
    input: '5 5 4\n1 4 5 5 4\n',
    expected: '3\n',
  },
];
