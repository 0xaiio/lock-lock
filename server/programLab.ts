import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import type { CompileReply, LabHealth, RunReply } from '../src/core/program';

/**
 * 自定义程序的本地编译 / 执行服务。
 *
 * 浏览器里跑不了 C++，所以这一层挂在 Vite 的 dev / preview 中间件上：
 * 收到源码 -> 用本机编译器编译 -> 编译不过就把编译器原话回传（界面直接拒绝），
 * 编译通过才允许拿它跑用例。安全边界写清楚：只监听本机、限制大小与时长、
 * 不提供沙箱，别把 dev server 暴露到公网。
 */

const MAX_SOURCE_BYTES = 200 * 1024;
const COMPILE_TIMEOUT_MS = 20_000;
const RUN_TIMEOUT_MS = 5_000;
// 一个 1000 位的用例可能打印十几万行轨迹，256 KB 会把它腰斩。
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
const MAX_PROGRAMS = 12;

interface Program {
  readonly id: string;
  readonly dir: string;
  readonly exe: string;
  readonly language: string;
}

interface LabState {
  compiler: string | null;
  compilerCommand: string | null;
  health: LabHealth;
  programs: Map<string, Program>;
  running: number;
  cleanup: (() => Promise<void>) | null;
}

const state: LabState = {
  compiler: null,
  compilerCommand: null,
  health: {
    ok: false,
    compiler: null,
    maxSourceKb: 200,
    compileTimeoutMs: COMPILE_TIMEOUT_MS,
    runTimeoutMs: RUN_TIMEOUT_MS,
  },
  programs: new Map(),
  running: 0,
  cleanup: null,
};

function runProcess(
  command: string,
  args: readonly string[],
  options: { readonly input?: string; readonly timeoutMs: number; readonly cwd?: string },
): Promise<{
  stdout: string;
  stderr: string;
  code: number | null;
  timedOut: boolean;
  truncated: boolean;
  ms: number;
}> {
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let truncated = false;
    let settled = false;

    const child = spawn(command, [...args], { cwd: options.cwd, shell: false, windowsHide: true });

    const finish = (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr, code, timedOut, truncated, ms: Date.now() - started });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
      finish(null);
    }, options.timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length >= MAX_OUTPUT_BYTES) {
        truncated = true;
        return;
      }
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length >= MAX_OUTPUT_BYTES) return;
      stderr += chunk.toString('utf8');
    });
    child.on('error', (error: Error) => {
      stderr += `\n${error.message}`;
      finish(null);
    });
    child.on('close', (code) => {
      if (truncated) {
        // 截断只可能落在行中间，最后那半行不能当答案/轨迹解释。
        const cut = stdout.lastIndexOf('\n');
        stdout = cut >= 0 ? stdout.slice(0, cut + 1) : '';
      }
      finish(code);
    });

    if (options.input !== undefined) {
      child.stdin?.end(options.input);
    } else {
      child.stdin?.end();
    }
  });
}

async function detectCompiler(): Promise<void> {
  const candidates = [process.env.CXX, 'g++', 'clang++'].filter(
    (candidate): candidate is string => typeof candidate === 'string' && candidate !== '',
  );

  for (const candidate of candidates) {
    const result = await runProcess(candidate, ['--version'], { timeoutMs: 8_000 });
    if (result.code === 0 && result.stdout.trim() !== '') {
      const version = result.stdout.split(/\r?\n/)[0]?.trim() ?? candidate;
      state.compiler = version;
      state.compilerCommand = candidate;
      state.health = {
        ok: true,
        compiler: version,
        maxSourceKb: Math.round(MAX_SOURCE_BYTES / 1024),
        compileTimeoutMs: COMPILE_TIMEOUT_MS,
        runTimeoutMs: RUN_TIMEOUT_MS,
      };
      return;
    }
  }

  state.health = {
    ok: false,
    compiler: null,
    maxSourceKb: Math.round(MAX_SOURCE_BYTES / 1024),
    compileTimeoutMs: COMPILE_TIMEOUT_MS,
    runTimeoutMs: RUN_TIMEOUT_MS,
  };
}

function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error(`请求体超过 ${Math.round(limit / 1024)} KB`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(payload);
}

async function compile(source: string, name: string): Promise<CompileReply> {
  const started = Date.now();
  if (state.compilerCommand === null) {
    return {
      ok: false,
      programId: null,
      compiler: '',
      diagnostics: '本机没有找到 C++ 编译器：请安装 g++ / clang++，或用 CXX 环境变量指定。',
      ms: 0,
    };
  }
  if (Buffer.byteLength(source, 'utf8') > MAX_SOURCE_BYTES) {
    return {
      ok: false,
      programId: null,
      compiler: state.compiler ?? '',
      diagnostics: `源码超过 ${Math.round(MAX_SOURCE_BYTES / 1024)} KB，拒绝编译。`,
      ms: 0,
    };
  }

  // 只留最近若干个程序，避免临时目录越攒越多。
  while (state.programs.size >= MAX_PROGRAMS) {
    const oldest = state.programs.keys().next();
    if (oldest.done === true) break;
    const victim = state.programs.get(oldest.value);
    state.programs.delete(oldest.value);
    if (victim !== undefined)
      await rm(victim.dir, { recursive: true, force: true }).catch(() => {});
  }

  const id = randomUUID();
  const dir = await mkdtemp(join(tmpdir(), 'coded-lock-'));
  const sourcePath = join(dir, 'main.cpp');
  const exe = join(dir, process.platform === 'win32' ? 'main.exe' : 'main');
  await writeFile(sourcePath, source, 'utf8');

  const result = await runProcess(
    state.compilerCommand,
    ['-O2', '-std=c++17', '-o', exe, sourcePath],
    {
      timeoutMs: COMPILE_TIMEOUT_MS,
      cwd: dir,
    },
  );

  const diagnostics = [result.stdout.trim(), result.stderr.trim()]
    .filter((part) => part !== '')
    .join('\n');
  const passed = result.code === 0 && !result.timedOut;

  if (!passed) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    return {
      ok: false,
      programId: null,
      compiler: state.compiler ?? '',
      diagnostics: result.timedOut
        ? `编译超过 ${COMPILE_TIMEOUT_MS / 1000} 秒，已中止。`
        : diagnostics === ''
          ? `编译失败（退出码 ${String(result.code)}），编译器没有输出。`
          : diagnostics,
      ms: Date.now() - started,
    };
  }

  state.programs.set(id, { id, dir, exe, language: name });
  return {
    ok: true,
    programId: id,
    compiler: state.compiler ?? '',
    diagnostics: diagnostics === '' ? `编译通过：${name}` : diagnostics,
    ms: Date.now() - started,
  };
}

async function execute(programId: string, input: string): Promise<RunReply> {
  const started = Date.now();
  const program = state.programs.get(programId);
  if (program === undefined) {
    return {
      ok: false,
      stdout: '',
      stderr: '',
      ms: 0,
      exitCode: null,
      error: '这个程序不在了（服务重启或超出缓存数量），请重新编译。',
    };
  }
  if (input.length > 2 * MAX_SOURCE_BYTES) {
    return { ok: false, stdout: '', stderr: '', ms: 0, exitCode: null, error: '输入太大。' };
  }

  state.running += 1;
  try {
    const result = await runProcess(program.exe, [], {
      input,
      timeoutMs: RUN_TIMEOUT_MS,
      cwd: program.dir,
    });
    return {
      ok: !result.timedOut && result.code !== null,
      stdout: result.stdout,
      stderr: result.stderr,
      ms: Date.now() - started,
      exitCode: result.code,
      truncated: result.truncated,
      error: result.timedOut ? `运行超过 ${RUN_TIMEOUT_MS / 1000} 秒，已中止。` : null,
    };
  } finally {
    state.running -= 1;
  }
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = req.url ?? '';
  const path = url.split('?')[0] ?? '';

  if (path === '/api/lab/health' && req.method === 'GET') {
    sendJson(res, 200, state.health);
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: '只支持 POST' });
    return;
  }

  let body: unknown;
  try {
    body = JSON.parse(await readBody(req, 1_500_000));
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : '请求体不是合法 JSON' });
    return;
  }

  const payload = (body ?? {}) as {
    source?: unknown;
    name?: unknown;
    programId?: unknown;
    input?: unknown;
  };

  if (path === '/api/lab/compile') {
    if (typeof payload.source !== 'string') {
      sendJson(res, 400, { error: '缺少 source' });
      return;
    }
    const name =
      typeof payload.name === 'string' && payload.name.trim() !== ''
        ? payload.name.trim()
        : 'main.cpp';
    sendJson(res, 200, await compile(payload.source, name));
    return;
  }

  if (path === '/api/lab/run') {
    if (typeof payload.programId !== 'string' || typeof payload.input !== 'string') {
      sendJson(res, 400, { error: '缺少 programId 或 input' });
      return;
    }
    sendJson(res, 200, await execute(payload.programId, payload.input));
    return;
  }

  sendJson(res, 404, { error: '未知接口' });
}

function middleware() {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = (req.url ?? '').split('?')[0] ?? '';
    if (!path.startsWith('/api/lab/')) {
      next();
      return;
    }
    void handle(req, res).catch((error: unknown) => {
      sendJson(res, 500, { error: error instanceof Error ? error.message : '服务内部错误' });
    });
  };
}

/** 把自定义程序实验室挂到 Vite 的 dev / preview 服务器上。 */
export function programLab(): Plugin {
  return {
    name: 'coded-lock-program-lab',
    apply: 'serve',
    async configureServer(server) {
      if (process.env.LAB_DISABLE === '1') {
        server.config.logger.warn('[program-lab] LAB_DISABLE=1，自定义程序编译服务未启用');
        return;
      }
      await detectCompiler();
      state.cleanup = async () => {
        for (const program of state.programs.values()) {
          await rm(program.dir, { recursive: true, force: true }).catch(() => {});
        }
        state.programs.clear();
      };
      server.httpServer?.on('close', () => void state.cleanup?.());

      if (state.compiler === null) {
        server.config.logger.warn('[program-lab] 没找到 C++ 编译器，自定义程序会被拒绝编译');
      } else {
        server.config.logger.info(`[program-lab] 编译器：${state.compiler}`);
      }
      server.middlewares.use(middleware());
    },
    async configurePreviewServer(server) {
      if (process.env.LAB_DISABLE === '1') return;
      await detectCompiler();
      server.middlewares.use(middleware());
    },
  };
}
