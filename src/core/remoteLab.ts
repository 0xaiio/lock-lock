/**
 * 在线编译服务：Compiler Explorer（godbolt.org）。
 *
 * 为什么是它：免费、免注册、CORS 全开（`access-control-allow-origin: *`），
 * 从 2012 年跑到现在，公开 API 稳定，单次编译+执行通常 20–60 ms。
 * 唯一的问题是它的 API 没有「标准输入」这个字段，而本题的程序都要读 stdin，
 * 所以这里用一个源码外壳把输入喂进去：把用户的 main 改名，再补一个真正读
 * `fmemopen` 的 main。glibc 允许直接给 `stdin` 赋值，CE 的 gcc 正好是 glibc。
 *
 * 隐私提醒：走这条路时，用户贴进来的源码会发给 godbolt.org。
 */

export const CE_COMPILER = 'g132';
export const CE_LABEL = 'Compiler Explorer · gcc 13.2';
export const CE_MAX_SOURCE = 60 * 1024;
export const CE_RUN_TIMEOUT_MS = 12_000;

const CE_URL = `https://godbolt.org/api/compiler/${CE_COMPILER}/compile`;

/** CE 的执行结果里 stdout/stderr 是「一行一个对象」，诊断信息还带 ANSI 颜色。 */
export interface CeText {
  readonly text: string;
}

export interface CeTag {
  readonly line?: number;
  readonly column?: number;
  readonly text?: string;
  readonly severity?: number;
}

export interface CeEntry extends CeText {
  readonly tag?: CeTag;
}

export interface CeResponse {
  readonly code?: number;
  readonly stdout?: readonly CeText[];
  readonly stderr?: readonly CeEntry[];
  readonly execTime?: number;
  readonly timedOut?: boolean;
  readonly truncated?: boolean;
  readonly buildResult?: {
    readonly code?: number;
    readonly stdout?: readonly CeText[];
    readonly stderr?: readonly CeEntry[];
  };
}

export interface RemoteDiagnostic {
  readonly line: number | null;
  readonly column: number | null;
  readonly severity: 'error' | 'warning' | 'note';
  readonly text: string;
}

export interface RemoteResult {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr: string;
  readonly execMs: number;
  readonly timedOut: boolean;
  readonly diagnostics: readonly RemoteDiagnostic[];
  /** 非编译错误（限流、网络、被拒）用一句话说明；成功时为 null。 */
  readonly failure: string | null;
}

// 用构造式写法避开 `no-control-regex`：ESC 是控制字符，写进字面量会被 lint 拦住。
const ANSI = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*[A-Za-z]', 'g');

/** CE 的诊断串带颜色控制符，直接渲染会变成乱码方块。 */
export function stripAnsi(text: string): string {
  return text.replace(ANSI, '');
}

/** 把字符串编成 C++ 字面量：引号、反斜杠、换行都要转义。 */
export function cppLiteral(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
}

/**
 * 把用户源码包一层：`int main()` 变成 `coded_lock_main()`，再补一个真正的 main。
 *
 * 两件事：
 * 1. stdin —— 先把输入写进一根管道，再 `dup2` 到 fd 0。为什么不用
 *    `fmemopen` + `stdin = feed`：那样只有 C 的 `scanf` 能读到，libstdc++
 *    的 `std::cin` 启动时就把原始 `FILE*` 缓存住了，换 `stdin` 它依然读旧流，
 *    程序会以为输入是空的。
 * 2. stdout 限长 —— 有的解法会按步数打印轨迹，几十万行会把在线服务的输出
 *    限制撑爆。这里把 stdout 临时接到一个临时文件上，跑完再倒出前 256 KB。
 *
 * `#line 1 "main.cpp"` 把行号映射回用户文件，报错仍然指向他写的那一行。
 */
export function wrapForStdin(source: string, stdin: string): string {
  return [
    '// [coded-lock] stdin shim + stdout guard around the submitted program',
    '#define main coded_lock_main',
    '#line 1 "main.cpp"',
    source.replace(/\r\n/g, '\n').replace(/\s+$/, ''),
    '#undef main',
    '#line 1 "coded-lock-shim.h"',
    '#include <cstdio>',
    '#include <cstring>',
    '#include <unistd.h>',
    'namespace coded_lock {',
    `  char stdin_text[] = "${cppLiteral(stdin)}";`,
    '  const size_t kOutputLimit = 256 * 1024;',
    '}',
    'int main() {',
    '  int pipe_fds[2];',
    '  if (pipe(pipe_fds) == 0) {',
    '    ssize_t ignored = write(pipe_fds[1], coded_lock::stdin_text, strlen(coded_lock::stdin_text));',
    '    (void)ignored;',
    '    close(pipe_fds[1]);',
    '    dup2(pipe_fds[0], 0);',
    '    close(pipe_fds[0]);',
    '  }',
    '  int saved_stdout = dup(1);',
    '  FILE* sink = tmpfile();',
    '  if (sink != nullptr) { dup2(fileno(sink), 1); }',
    '  int rc = coded_lock_main();',
    '  fflush(stdout);',
    '  if (sink != nullptr && saved_stdout >= 0) {',
    '    dup2(saved_stdout, 1);',
    '    fseek(sink, 0, SEEK_SET);',
    '    char buffer[65536];',
    '    size_t total = 0;',
    '    while (total < coded_lock::kOutputLimit) {',
    '      size_t got = fread(buffer, 1, sizeof(buffer), sink);',
    '      if (got == 0) break;',
    '      size_t room = coded_lock::kOutputLimit - total;',
    '      size_t take = got < room ? got : room;',
    '      fwrite(buffer, 1, take, stdout);',
    '      total += take;',
    '    }',
    '    fclose(sink);',
    '    if (total >= coded_lock::kOutputLimit) {',
    '      fprintf(stderr, "[coded-lock] 输出超过 256 KB，后面的部分被截断了。\\n");',
    '    }',
    '  }',
    '  return rc;',
    '}',
    '',
  ].join('\n');
}

function severityOf(value: number | undefined): 'error' | 'warning' | 'note' {
  if (value === 2) return 'warning';
  if (value === 3) return 'note';
  return 'error';
}

/** 从 CE 的 stderr 里挑出结构化诊断（带 tag 的那些），顺便去掉 ANSI。 */
export function collectDiagnostics(entries: readonly CeEntry[] | undefined): RemoteDiagnostic[] {
  const list: RemoteDiagnostic[] = [];
  for (const entry of entries ?? []) {
    const tag = entry.tag;
    if (tag === undefined) continue;
    const text = stripAnsi(tag.text ?? entry.text).trim();
    if (text === '') continue;
    list.push({
      line: typeof tag.line === 'number' ? tag.line : null,
      column: typeof tag.column === 'number' ? tag.column : null,
      severity: severityOf(tag.severity),
      text,
    });
  }
  return list;
}

/** 拼成给人看的诊断文本：`main.cpp:12:5: error: ...`。 */
export function formatDiagnostics(diagnostics: readonly RemoteDiagnostic[]): string {
  return diagnostics
    .map((item) => {
      const where =
        item.line === null
          ? ''
          : `main.cpp:${item.line}${item.column === null ? '' : `:${item.column}`}: `;
      return `${where}${item.severity}: ${item.text}`;
    })
    .join('\n');
}

/**
 * 把 CE 的返回摊平成我们自己的形状。
 * `execute` 决定是「只编译」还是「编译并运行」——只编译时没有 stdout/execTime。
 */
export function readResponse(json: CeResponse, execute: boolean): RemoteResult {
  const build = json.buildResult;
  const buildFailed = build !== undefined && (build.code ?? 0) !== 0;
  const diagnostics = collectDiagnostics(build?.stderr ?? json.stderr);
  const timedOut = json.timedOut === true;
  const code = json.code ?? 0;
  const exitedBadly = execute && code !== 0 && !buildFailed;

  // CE 把 stdout 按行拆成数组、并且丢掉了换行符，拼回来必须补回换行，
  // 否则多行输出会粘成一行（30 11 11 1 就是这么来的）。
  const stdout = (json.stdout ?? []).map((line) => line.text).join('\n');
  const stderrText = stripAnsi(
    (build?.stderr ?? json.stderr ?? []).map((line) => line.text).join('\n'),
  ).trim();

  let failure: string | null = null;
  if (timedOut) failure = '运行超过 12 秒，已放弃等待（在线服务自身会在 20 秒左右杀掉进程）。';
  else if (buildFailed || (!execute && code !== 0)) failure = explainBuild(diagnostics, stderrText);
  else if (exitedBadly) failure = `程序以退出码 ${String(code)} 结束。`;

  return {
    ok: failure === null,
    stdout,
    stderr: stderrText,
    execMs: json.execTime ?? 0,
    timedOut,
    diagnostics,
    failure,
  };
}

/** 编译失败时给一句人话：最常见的其实是「没写 main」。 */
export function explainBuild(diagnostics: readonly RemoteDiagnostic[], stderrText: string): string {
  const joined = `${diagnostics.map((item) => item.text).join('\n')}\n${stderrText}`;
  if (
    /coded_lock_main|user_main_entry/.test(joined) &&
    /was not declared|undefined reference/.test(joined)
  ) {
    return '代码里没有 int main()：自定义程序必须从标准输入读题、向标准输出写答案，入口要写成 int main()。';
  }
  const first = diagnostics.find((item) => item.severity === 'error') ?? diagnostics[0];
  if (first !== undefined) {
    const where = first.line === null ? '' : `第 ${first.line} 行：`;
    return `编译失败。${where}${first.text}`;
  }
  const raw = stderrText
    .split('\n')
    .filter((line) => line.trim() !== '')
    .slice(0, 3)
    .join('\n');
  return raw === '' ? '编译失败，但没有拿到诊断信息。' : `编译失败：\n${raw}`;
}

const COMMON_OPTIONS = { userArguments: '-O2' } as const;

/** 只编译，不运行：用来当门禁，报错行号就是用户自己写的那些行。 */
export async function compileOnline(
  source: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RemoteResult> {
  if (source.length > CE_MAX_SOURCE) {
    return {
      ok: false,
      stdout: '',
      stderr: '',
      execMs: 0,
      timedOut: false,
      diagnostics: [],
      failure: `源码超过 ${Math.round(CE_MAX_SOURCE / 1024)} KB，在线服务只收这么多。`,
    };
  }
  return call(
    { source, options: { ...COMMON_OPTIONS, filters: { execute: false } } },
    false,
    fetchImpl,
  );
}

/** 编译并运行：源码包上 stdin 外壳，一次请求拿到 stdout。 */
export async function runOnline(
  source: string,
  stdin: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RemoteResult> {
  if (source.length > CE_MAX_SOURCE) {
    return {
      ok: false,
      stdout: '',
      stderr: '',
      execMs: 0,
      timedOut: false,
      diagnostics: [],
      failure: `源码超过 ${Math.round(CE_MAX_SOURCE / 1024)} KB，在线服务只收这么多。`,
    };
  }
  return call(
    {
      source: wrapForStdin(source, stdin),
      options: {
        ...COMMON_OPTIONS,
        compilerOptions: { executorRequest: true },
        filters: { execute: true },
      },
    },
    true,
    fetchImpl,
  );
}

function timeoutResult(): RemoteResult {
  return {
    ok: false,
    stdout: '',
    stderr: '',
    execMs: CE_RUN_TIMEOUT_MS,
    timedOut: true,
    diagnostics: [],
    failure: '在线服务 12 秒没有回应，可能排隊或网络不稳，稍后再试。',
  };
}

async function call(
  body: unknown,
  execute: boolean,
  fetchImpl: typeof fetch,
): Promise<RemoteResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CE_RUN_TIMEOUT_MS);
  try {
    const response = await fetchImpl(CE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (response.status === 429) {
      return {
        ...timeoutResult(),
        timedOut: false,
        failure: '在线编译服务限流了（HTTP 429）：短时间内请求太多，等几秒再试。',
      };
    }
    if (!response.ok) {
      return {
        ...timeoutResult(),
        timedOut: false,
        failure: `在线编译服务返回 HTTP ${String(response.status)}。`,
      };
    }
    const json = (await response.json()) as CeResponse;
    return readResponse(json, execute);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return timeoutResult();
    return {
      ...timeoutResult(),
      timedOut: false,
      failure: `连不上在线编译服务：${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
