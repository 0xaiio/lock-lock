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

/**
 * 自定义程序的客户端状态：探活、编译、拿程序跑输入。
 * 真正的编译与执行在本地服务里（vite 插件的 /api/lab/*）。
 */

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

/** 静态托管（GitHub Pages）构建时置为 'off'，连探针都不发：那里的 /api/lab 一定 404。 */
const LAB_OFF = import.meta.env.VITE_LAB === 'off';

const EMPTY_HEALTH: LabHealth = {
  ok: false,
  compiler: null,
  maxSourceKb: 200,
  compileTimeoutMs: 20000,
  runTimeoutMs: 5000,
};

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
  const [health, setHealth] = useState<LabHealth | null>(null);
  const [checking, setChecking] = useState(true);
  const [phase, setPhase] = useState<ProgramPhase>('idle');
  const [compiler, setCompiler] = useState('');
  const [diagnostics, setDiagnostics] = useState('');
  const [runs, setRuns] = useState<ProgramRun[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const programId = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    const probe = async () => {
      if (LAB_OFF) {
        setHealth(EMPTY_HEALTH);
        setChecking(false);
        return;
      }
      try {
        const response = await fetch('/api/lab/health', {
          headers: { accept: 'application/json' },
        });
        const data = (await response.json()) as LabHealth;
        if (alive) setHealth(data);
      } catch {
        if (alive) setHealth(EMPTY_HEALTH);
      } finally {
        if (alive) setChecking(false);
      }
    };
    void probe();
    return () => {
      alive = false;
    };
  }, []);

  const compile = useCallback(async (source: string, name: string) => {
    setPhase('compiling');
    setDiagnostics('');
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
      setPhase('rejected');
      setDiagnostics(
        error instanceof Error ? `连不上本地编译服务：${error.message}` : '连不上本地编译服务。',
      );
      return false;
    }
  }, []);

  const runInput = useCallback(
    async (input: string, name: string, expected: string): Promise<ProgramRun | null> => {
      const id = programId.current;
      if (id === null) return null;
      setRunning(name);
      try {
        const reply = await post<RunReply>('/api/lab/run', { programId: id, input });
        const parsed = parseProgramOutput(reply.stdout);
        const run: ProgramRun = {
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
        return run;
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
    [],
  );

  const runBatch = useCallback(
    async (items: readonly RunItem[]) => {
      for (const item of items) {
        const run = await runInput(item.input, item.name, item.expected);
        if (run !== null) {
          setRuns((previous) => [...previous.filter((entry) => entry.name !== run.name), run]);
        }
      }
    },
    [runInput],
  );

  const reset = useCallback(() => {
    programId.current = null;
    setPhase('idle');
    setDiagnostics('');
    setRuns([]);
    setCompiler('');
  }, []);

  return {
    available: health?.ok === true,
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
