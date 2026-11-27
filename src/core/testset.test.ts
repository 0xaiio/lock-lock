import { describe, expect, it } from 'vitest';
import { compareAnswer, normalizeExpected, pairCaseFiles, parseLockInput } from './testset';
import { runCase } from './judge';

describe('parseLockInput', () => {
  it('解析第一行三个整数与第二行密码', () => {
    expect(parseLockInput('5 8 3\n1 2 8 8 4\n')).toEqual({
      w: 5,
      n: 8,
      d: 3,
      digits: [1, 2, 8, 8, 4],
    });
  });

  it('容忍多余空白与换行', () => {
    expect(parseLockInput('  2   4 2\n1\n4  \n')?.digits).toEqual([1, 4]);
  });

  it('数字数量不对时拒绝', () => {
    expect(parseLockInput('5 8 3\n1 2 8 8')).toBeNull();
    expect(parseLockInput('5 8 3\n1 2 8 8 4 6')).toBeNull();
  });

  it('越界数字或非法参数时拒绝', () => {
    expect(parseLockInput('3 4 1\n1 9 2')).toBeNull();
    expect(parseLockInput('0 4 1\n')).toBeNull();
    expect(parseLockInput('3 0 1\n1 2 3')).toBeNull();
  });
});

describe('pairCaseFiles', () => {
  it('按文件名配对 .in 与 .out，忽略其他文件', () => {
    const cases = pairCaseFiles([
      { path: 'testsets/current/hidden/002.in', text: '1 1 1\n1' },
      { path: 'testsets/current/hidden/002.out', text: '0\n' },
      { path: 'testsets/current/hidden/001.in', text: '1 1 1\n1' },
      { path: 'testsets/current/testcases.json', text: '{}' },
      { path: 'testsets/current/hidden/notes.txt', text: 'hi' },
    ]);
    expect(cases.map((c) => c.name)).toEqual([
      'testsets/current/hidden/001',
      'testsets/current/hidden/002',
    ]);
    expect(cases[1]?.expected).toBe('0\n');
    expect(cases[0]?.expected).toBeNull();
  });

  it('排序是自然序：002 排在 010 之前', () => {
    const files = ['010', '002', '001'].map((n) => ({
      path: `${n}.in`,
      text: '1 1 1\n1',
    }));
    expect(pairCaseFiles(files).map((c) => c.name)).toEqual(['001', '002', '010']);
  });
});

describe('期望输出比较', () => {
  it('忽略首尾空白，Impossible 不区分大小写', () => {
    expect(normalizeExpected('  3 \n')).toBe('3');
    expect(compareAnswer('3\n', '3')).toBe('pass');
    expect(compareAnswer('Impossible\n', 'impossible')).toBe('pass');
    expect(compareAnswer('4', '3')).toBe('fail');
  });

  it('缺少 .out 时标记出来，而不是算错', () => {
    expect(compareAnswer(null, '3')).toBe('missing-expected');
  });
});

describe('runCase', () => {
  it('样例一通过', () => {
    const result = runCase({ name: 'public/001', input: '5 8 3\n1 2 8 8 4', expected: '3' });
    expect(result.status).toBe('pass');
    expect(result.actual).toBe('3');
  });

  it('样例二输出 Impossible', () => {
    const result = runCase({ name: 'public/002', input: '2 4 2\n1 4', expected: 'Impossible' });
    expect(result.status).toBe('pass');
  });

  it('输入坏掉时如实报告', () => {
    const result = runCase({ name: 'bad', input: '3 4 1\n1 9 2', expected: '0' });
    expect(result.status).toBe('bad-input');
  });
});
