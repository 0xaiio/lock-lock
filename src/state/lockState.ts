/**
 * 锁的状态机：每一次手动或自动的拨动都经过 reducer，
 * 这样「拨动记录」和「撤销」不依赖界面，测试里也能直接验证。
 */
import { applyOperation, normalizeDigits } from '../core/lock';

export interface OpRecord {
  readonly index: number;
  /** +1 向前，-1 向后，每次恰好走 D 格。 */
  readonly delta: 1 | -1;
  readonly before: number;
  readonly after: number;
  readonly seq: number;
}

export interface LastOp {
  readonly index: number;
  readonly delta: 1 | -1;
  readonly seq: number;
}

export interface LockState {
  readonly digits: number[];
  readonly log: readonly OpRecord[];
  readonly lastOp: LastOp | null;
  readonly seq: number;
}

export type LockAction =
  | { type: 'op'; index: number; delta: 1 | -1; n: number; d: number }
  | { type: 'undo' }
  | { type: 'load'; digits: readonly number[]; w: number; n: number }
  | { type: 'clear-log' };

const MAX_LOG = 60;

export function initialLockState(digits: readonly number[]): LockState {
  return { digits: [...digits], log: [], lastOp: null, seq: 0 };
}

export function lockReducer(state: LockState, action: LockAction): LockState {
  switch (action.type) {
    case 'op': {
      const before = state.digits[action.index];
      if (before === undefined) return state;
      const digits = applyOperation(state.digits, action.index, action.delta, action.n, action.d);
      const after = digits[action.index] ?? before;
      const seq = state.seq + 1;
      const record: OpRecord = {
        index: action.index,
        delta: action.delta,
        before,
        after,
        seq,
      };
      return {
        digits,
        log: [...state.log, record].slice(-MAX_LOG),
        lastOp: { index: action.index, delta: action.delta, seq },
        seq,
      };
    }

    case 'undo': {
      const record = state.log.at(-1);
      if (!record) return state;
      const digits = [...state.digits];
      digits[record.index] = record.before;
      const seq = state.seq + 1;
      return {
        digits,
        log: state.log.slice(0, -1),
        lastOp: { index: record.index, delta: record.delta === 1 ? -1 : 1, seq },
        seq,
      };
    }

    case 'load': {
      const digits = normalizeDigits(action.digits, action.w, action.n);
      return { digits, log: [], lastOp: null, seq: state.seq + 1 };
    }

    case 'clear-log':
      return { ...state, log: [] };

    default:
      return state;
  }
}
