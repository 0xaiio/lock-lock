import { describe, expect, it } from 'vitest';
import {
  CE_MAX_SOURCE,
  collectDiagnostics,
  compileOnline,
  cppLiteral,
  explainBuild,
  formatDiagnostics,
  readResponse,
  runOnline,
  stripAnsi,
  wrapForStdin,
  type CeResponse,
} from './remoteLab';

const ESC = String.fromCharCode(27);

describe('stripAnsi', () => {
  it('去掉 gcc 的诊断颜色控制符', () => {
    const raw = `${ESC}[01m${ESC}[Kmain.cpp:2:20:${ESC}[m${ESC}[K ${ESC}[01;31m${ESC}[Kerror:${ESC}[m${ESC}[K bad`;
    expect(stripAnsi(raw)).toBe('main.cpp:2:20: error: bad');
  });

  it('没有控制符时原样返回', () => {
    expect(stripAnsi('plain text')).toBe('plain text');
  });
});

describe('cppLiteral', () => {
  it('把双引号、反斜杠、换行都转义成 C++ 字面量', () => {
    expect(cppLiteral('a"b\\c\nd\te')).toBe('a\\"b\\\\c\\nd\\te');
  });
});

describe('wrapForStdin', () => {
  const source = '#include <cstdio>\nint main(){ return 0; }';
  const wrapped = wrapForStdin(source, '5 8 3\n1 2 8 8 4\n');

  it('把用户的 main 改名，并补一个读 stdin 的 main', () => {
    expect(wrapped).toContain('#define main coded_lock_main');
    expect(wrapped).toContain('int main() {');
    expect(wrapped).toContain('int rc = coded_lock_main();');
  });

  it('用 #line 把报错行号映射回用户文件', () => {
    expect(wrapped).toContain('#line 1 "main.cpp"');
  });

  it('输入被塞进内存字面量里，换行是转义过的', () => {
    expect(wrapped).toContain('dup2(pipe_fds[0], 0)');
    expect(wrapped).toContain('5 8 3\\n1 2 8 8 4\\n');
    expect(wrapped).not.toContain('5 8 3\n1 2 8 8 4');
  });

  it('去掉源码末尾的空行，避免行号漂移', () => {
    const padded = wrapForStdin('int main(){} \n\n\n', '');
    expect(padded).toContain('int main(){}\n#undef main');
  });
});

describe('collectDiagnostics', () => {
  it('只认带 tag 的条目，并按 severity 归类', () => {
    const entries = [
      { text: 'noise' },
      {
        text: 'colored',
        tag: {
          file: 'main.cpp',
          line: 2,
          column: 20,
          severity: 3,
          text: "error: 'x' was not declared",
        },
      },
      { text: 'warning line', tag: { line: 5, severity: 2, text: 'warning: unused variable' } },
    ];
    const list = collectDiagnostics(entries);
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual({
      line: 2,
      column: 20,
      severity: 'note',
      text: "error: 'x' was not declared",
    });
    expect(list[1].severity).toBe('warning');
  });

  it('没有诊断时返回空数组', () => {
    expect(collectDiagnostics(undefined)).toEqual([]);
  });
});

describe('formatDiagnostics', () => {
  it('拼成 main.cpp:行:列: 级别: 信息', () => {
    expect(
      formatDiagnostics([{ line: 12, column: 5, severity: 'error', text: 'expected ;' }]),
    ).toBe('main.cpp:12:5: error: expected ;');
    expect(formatDiagnostics([{ line: null, column: null, severity: 'error', text: 'boom' }])).toBe(
      'error: boom',
    );
  });
});

describe('explainBuild', () => {
  it('把「找不到入口」翻译成听得懂的话', () => {
    const text = explainBuild(
      [
        {
          line: 3,
          column: 20,
          severity: 'note',
          text: "'coded_lock_main' was not declared in this scope",
        },
      ],
      '',
    );
    expect(text).toContain('没有 int main()');
  });

  it('普通编译错误带上行号', () => {
    const text = explainBuild(
      [{ line: 2, column: 20, severity: 'error', text: "error: 'noname' was not declared" }],
      '',
    );
    expect(text).toContain('第 2 行');
    expect(text).toContain("'noname' was not declared");
  });

  it('没有诊断只有裸 stderr 时，最多给三行', () => {
    const text = explainBuild([], 'line1\nline2\nline3\nline4');
    expect(text).toContain('编译失败');
    expect(text.split('\n').length).toBeLessThanOrEqual(4);
  });

  it('什么都没有时也给一句话', () => {
    expect(explainBuild([], '')).toBe('编译失败，但没有拿到诊断信息。');
  });
});

describe('readResponse', () => {
  // CE 把 stdout 按行切开、并且不含换行符，拼回来时要自己补。
  const okRun: CeResponse = { code: 0, execTime: 23, stdout: [{ text: '3' }, { text: '0 1' }] };

  it('执行成功时把 stdout 拼起来', () => {
    const result = readResponse(okRun, true);
    expect(result.ok).toBe(true);
    expect(result.stdout).toBe('3\n0 1');
    expect(result.execMs).toBe(23);
    expect(result.failure).toBeNull();
  });

  it('编译失败时给出人话，而不是 "Build failed"', () => {
    const result = readResponse(
      {
        code: -1,
        stderr: [{ text: 'Build failed' }],
        buildResult: {
          code: 1,
          stderr: [
            {
              text: 'colored',
              tag: { line: 2, column: 20, severity: 3, text: "error: 'x' was not declared" },
            },
          ],
        },
      },
      true,
    );
    expect(result.ok).toBe(false);
    expect(result.failure).toContain("'x' was not declared");
    expect(result.failure).not.toContain('Build failed');
  });

  it('只编译通过时 ok 为真，没有 stdout 也不算失败', () => {
    const result = readResponse({ code: 0 }, false);
    expect(result.ok).toBe(true);
    expect(result.stdout).toBe('');
  });

  it('只编译遇到语法错误时失败', () => {
    const result = readResponse(
      {
        code: 1,
        stderr: [{ text: 'x', tag: { line: 4, severity: 3, text: 'error: expected ;' } }],
      },
      false,
    );
    expect(result.ok).toBe(false);
    expect(result.failure).toContain('第 4 行');
  });

  it('程序非零退出时带上退出码', () => {
    const result = readResponse({ code: 3, stdout: [] }, true);
    expect(result.ok).toBe(false);
    expect(result.failure).toContain('退出码 3');
  });

  it('服务端超时被杀时提示超时', () => {
    const result = readResponse({ code: 143, timedOut: true, stdout: [] }, true);
    expect(result.ok).toBe(false);
    expect(result.timedOut).toBe(true);
    expect(result.failure).toContain('12 秒');
  });
});

const stubFetch = (reply: { status?: number; body?: unknown; throw?: boolean }) =>
  (async () => {
    if (reply.throw === true) throw new TypeError('Failed to fetch');
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => reply.body ?? {},
    } as unknown as Response;
  }) as unknown as typeof fetch;

describe('compileOnline', () => {
  it('编译通过时 ok 为真', async () => {
    const result = await compileOnline('int main(){}', stubFetch({ body: { code: 0 } }));
    expect(result.ok).toBe(true);
  });

  it('限流时给出 429 的说明', async () => {
    const result = await compileOnline('int main(){}', stubFetch({ status: 429 }));
    expect(result.ok).toBe(false);
    expect(result.failure).toContain('429');
  });

  it('网络断掉时提示连不上', async () => {
    const result = await compileOnline('int main(){}', stubFetch({ throw: true }));
    expect(result.ok).toBe(false);
    expect(result.failure).toContain('连不上');
  });

  it('源码过大直接拒绝，不发请求', async () => {
    let called = false;
    const fetchImpl = (async () => {
      called = true;
      return { ok: true, status: 200, json: async () => ({ code: 0 }) } as unknown as Response;
    }) as unknown as typeof fetch;
    const result = await compileOnline('x'.repeat(CE_MAX_SOURCE + 1), fetchImpl);
    expect(called).toBe(false);
    expect(result.failure).toContain('KB');
  });
});

describe('runOnline', () => {
  it('把输入一起发出去，并拿回 stdout', async () => {
    let sent = '';
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      sent = String(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ code: 0, execTime: 31, stdout: [{ text: '3\n' }] }),
      } as unknown as Response;
    }) as unknown as typeof fetch;
    const result = await runOnline('int main(){}', '5 8 3\n', fetchImpl);
    expect(result.ok).toBe(true);
    expect(result.stdout).toBe('3\n');
    expect(sent).toContain('dup2');
    expect(sent).toContain('executorRequest');
  });

  it('服务返回非 2xx 时说明状态码', async () => {
    const result = await runOnline('int main(){}', '', stubFetch({ status: 503 }));
    expect(result.ok).toBe(false);
    expect(result.failure).toContain('503');
  });
});
