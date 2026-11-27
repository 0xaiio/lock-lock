import { useCallback, useEffect, useRef, useState } from 'react';
import {
  comparePaths,
  parseProgramOutput,
  replayTrace,
  type CompileReply,
  type LabHealth,
  type PathComparison,
  type RunReply,
  type TraceOp,
} from '../core/program';
import {
  CE_LABEL,
  CE_MAX_SOURCE,
  CE_RUN_TIMEOUT_MS,
  compileOnline,
  formatDiagnostics,
  runOnline,
} from '../core/remoteLab';

/**
 * 自定义程序的客户端状态：探活、编译、拿程序跑输入。
 *
 * 两种后端：
 * - `local`：`npm run dev` 起的 vite 插件 `/api/lab/*`，用本机 g++，源码不出门；
 * - `remote`：静态托管（GitHub Pages）时的兜底，编译与执行都发到
 *   Compiler Explorer（godbolt.org），源码会离开浏览器。
 * 先试本地，本地没有就自动用在线服务。
 */

export type ProgramBackend = 'local' | 'remote' | 'none';

export type ProgramPhase = 'idle' | 'compiling' | 'ready' | 'rejected';

export interface ProgramRun {
  readonly name: string;
  readonly input: string;
  readonly expected: string;
  readonly actual: string;
  readonly answer: string;
  readonly ops: readonly TraceOp[];
  readonly notes: readonly string[];
  readonly error: string | null;
  readonly ms: number;
}

export interface ProgramLab {
  readonly backend: ProgramBackend;
  readonly available: boolean;
  readonly checking: boolean;
  readonly health: LabHealth | null;
  readonly phase: ProgramPhase;
  readonly busy: boolean;
  readonly compiler: string;
  readonly diagnostics: string;
  readonly runs: readonly ProgramRun[];
  readonly running: string | null;
  readonly compile: (source: string, name: string) => Promise<boolean>;
  readonly runInput: (input: string, name: string, expected: string) => Promise<ProgramRun | null>;
  readonly runBatch: (items: readonly RunItem[]) => Promise<void>;
  readonly reset: () => void;
}

export interface RunItem {
  readonly name: string;
  readonly input: string;
  readonly expected: string;
}

/** `remote` / `off`：静态托管构建不探本地服务（一定 404），直接用在线编译服务。 */
const SKIP_LOCAL = import.meta.env.VITE_LAB === 'remote' || import.meta.env.VITE_LAB === 'off';
const LOCAL_ONLY = import.meta.env.VITE_LAB === 'local';

/**
 * `?lab=remote` / `?lab=local` 可以当场切换后端：本机调试时想验证在线那条路、
 * 或者演示「源码外发」与「本机编译」的差别，都不用重新构建。
 */
function backendOverride(): 'remote' | 'local' | null {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('lab');
  return value === 'remote' || value === 'local' ? value : null;
}

const EMPTY_HEALTH: LabHealth = {
  ok: false,
  compiler: null,
  maxSourceKb: 200,
  compileTimeoutMs: 20000,
  runTimeoutMs: 5000,
};

const REMOTE_HEALTH: LabHealth = {
  ok: true,
  compiler: CE_LABEL,
  maxSourceKb: Math.round(CE_MAX_SOURCE / 1024),
  compileTimeoutMs: CE_RUN_TIMEOUT_MS,
  runTimeoutMs: CE_RUN_TIMEOUT_MS,
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`服务返回 ${response.status}`);
  return (await response.json()) as T;
}

export function useProgramLab(): ProgramLab {
  const [backend, setBackend] = useState<ProgramBackend>('none');
  const [health, setHealth] = useState<LabHealth | null>(null);
  const [checking, setChecking] = useState(true);
  const [phase, setPhase] = useState<ProgramPhase>('idle');
  const [compiler, setCompiler] = useState('');
  const [diagnostics, setDiagnostics] = useState('');
  const [runs, setRuns] = useState<ProgramRun[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const programId = useRef<string | null>(null);
  const sourceRef = useRef<string>('');

  useEffect(() => {
    let alive = true;
    const forced = backendOverride();
    const probe = async () => {
      if (forced === 'remote') {
        setHealth(REMOTE_HEALTH);
        setBackend('remote');
        setChecking(false);
        return;
      }
      if (forced === 'local' || !SKIP_LOCAL) {
        try {
          const response = await fetch('/api/lab/health', {
            headers: { accept: 'application/json' },
          });
          const data = (await response.json()) as LabHealth;
          if (alive && data.ok === true) {
            setHealth(data);
            setBackend('local');
            setChecking(false);
            return;
          }
        } catch {
          /* 本地没有服务：往下走，用在线编译服务 */
        }
      }
      if (alive) {
        const offline = LOCAL_ONLY || forced === 'local';
        setHealth(offline ? EMPTY_HEALTH : REMOTE_HEALTH);
        setBackend(offline ? 'none' : 'remote');
        setChecking(false);
      }
    };
    void probe();
    return () => {
      alive = false;
    };
  }, []);

  const compile = useCallback(
    async (source: string, name: string) => {
      setPhase('compiling');
      setDiagnostics('');
      if (backend === 'local') {
        try {
          const reply = await post<CompileReply>('/api/lab/compile', { source, name });
          setCompiler(reply.compiler);
          setDiagnostics(reply.diagnostics);
          if (reply.ok && reply.programId !== null) {
            programId.current = reply.programId;
            setPhase('ready');
            setRuns([]);
            return true;
          }
          programId.current = null;
          setPhase('rejected');
          return false;
        } catch (error) {
          programId.current = null;
          setPhase('rejected');
          setDiagnostics(
            error instanceof Error
              ? `连不上本地编译服务：${error.message}`
              : '连不上本地编译服务。',
          );
          return false;
        }
      }

      if (backend !== 'remote') {
        setPhase('rejected');
        setDiagnostics('没有可用的编译后端：本地服务没起，在线服务也被关掉了。');
        return false;
      }

      const result = await compileOnline(source);
      setCompiler(CE_LABEL);
      if (result.ok) {
        sourceRef.current = source;
        setDiagnostics('编译通过（Compiler Explorer · gcc 13.2）');
        setPhase('ready');
        setRuns([]);
        return true;
      }
      setDiagnostics(
        result.diagnostics.length > 0
          ? formatDiagnostics(result.diagnostics)
          : (result.failure ?? '编译失败'),
      );
      setPhase('rejected');
      return false;
    },
    [backend],
  );

  const runInput = useCallback(
    async (input: string, name: string, expected: string): Promise<ProgramRun | null> => {
      const local = backend === 'local' && programId.current !== null;
      const remote = backend === 'remote' && sourceRef.current !== '';
      if (!local && !remote) return null;
      setRunning(name);
      try {
        if (local) {
          const reply = await post<RunReply>('/api/lab/run', {
            programId: programId.current,
            input,
          });
          const parsed = parseProgramOutput(reply.stdout);
          return {
            name,
            input,
            expected,
            actual: parsed.answer,
            answer: parsed.answer,
            ops: parsed.ops,
            notes: [
              ...parsed.notes,
              ...(reply.truncated === true ? ['输出超过 4 MB，后面的轨迹没有读完。'] : []),
              ...(reply.error === null ? [] : [reply.error]),
            ],
            error: reply.ok ? null : (reply.error ?? `程序退出码 ${String(reply.exitCode)}`),
            ms: reply.ms,
          };
        }
        const result = await runOnline(sourceRef.current, input);
        const parsed = parseProgramOutput(result.stdout);
        return {
          name,
          input,
          expected,
          actual: parsed.answer,
          answer: parsed.answer,
          ops: parsed.ops,
          notes: [...parsed.notes, ...(result.failure === null ? [] : [result.failure])],
          error: result.ok ? null : (result.failure ?? '在线运行失败'),
          ms: result.execMs,
        };
      } catch (error) {
        return {
          name,
          input,
          expected,
          actual: '',
          answer: '',
          ops: [],
          notes: [],
          error: error instanceof Error ? error.message : '运行失败',
          ms: 0,
        };
      } finally {
        setRunning(null);
      }
    },
    [backend],
  );

  /**
   * 一串用例挨个跑。在线服务对突发请求会限流（而且限流响应没有 CORS 头，
   * 浏览器只会看到 `TypeError: Failed to fetch`），所以这里两件事：
   * 每次之间歇一下，失败时再补一次。
   */
  const runBatch = useCallback(
    async (items: readonly RunItem[]) => {
      for (const [index, item] of items.entries()) {
        if (index > 0) await sleep(backend === 'remote' ? 260 : 0);
        let run = await runInput(item.input, item.name, item.expected);
        if (run !== null && run.error !== null && backend === 'remote') {
          await sleep(700);
          run = await runInput(item.input, item.name, item.expected);
        }
        if (run !== null) {
          setRuns((previous) => [...previous.filter((entry) => entry.name !== run.name), run]);
        }
      }
    },
    [backend, runInput],
  );

  const reset = useCallback(() => {
    programId.current = null;
    sourceRef.current = '';
    setPhase('idle');
    setDiagnostics('');
    setRuns([]);
    setCompiler('');
  }, []);

  return {
    backend,
    available: backend !== 'none',
    checking,
    health,
    phase,
    busy: phase === 'compiling' || running !== null,
    compiler,
    diagnostics,
    runs,
    running,
    compile,
    runInput,
    runBatch,
    reset,
  };
}

/** 把「跑过的结果」和当前输入合起来，算出过程对比。 */
export function compareRun(
  analysis: Parameters<typeof comparePaths>[0],
  digits: readonly number[],
  run: ProgramRun | null,
  n: number,
  d: number,
): PathComparison | null {
  if (run === null) return null;
  const replay = run.ops.length === 0 ? null : replayTrace(digits, run.ops, n, d);
  return comparePaths(analysis, run.answer, run.ops, replay);
}
