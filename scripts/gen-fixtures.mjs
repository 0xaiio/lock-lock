// 一次性脚本：把题目目录里的 22 个用例转成 TypeScript fixture。
// 用法：node scripts/gen-fixtures.mjs <problem-testsets-dir> <out-file>
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

const root = process.argv[2];
const outFile = process.argv[3];
const cases = [];

for (const visibility of ['public', 'hidden']) {
  const dir = join(root, visibility);
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.in'))
    .sort()) {
    const stem = file.slice(0, -3);
    cases.push({
      name: `${visibility}/${stem}`,
      input: readFileSync(join(dir, file), 'utf8'),
      output: readFileSync(join(dir, `${stem}.out`), 'utf8').trim(),
    });
  }
}

const header = `/**
 * 题目 000001 的官方用例（public + hidden，共 ${cases.length} 个）。
 * 由 scripts/gen-fixtures.mjs 从题目目录复制而来，仅用于回归测试：
 * 网页里的求解器必须与官方 .out 完全一致。
 */
export interface OfficialCase {
  readonly name: string;
  readonly input: string;
  readonly output: string;
}

export const OFFICIAL_CASES: readonly OfficialCase[] = [
`;
const body = cases
  .map(
    (c) =>
      `  {\n    name: ${JSON.stringify(c.name)},\n    input: ${JSON.stringify(c.input)},\n    output: ${JSON.stringify(c.output)},\n  },`,
  )
  .join('\n');
const footer = '\n];\n';

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, header + body + footer, 'utf8');
console.log(`wrote ${cases.length} cases -> ${outFile}`);
