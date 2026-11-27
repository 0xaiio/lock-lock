import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import App from './App';

function drumValues(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.drum')).map(
    (drum) => drum.getAttribute('aria-valuenow') ?? '',
  );
}

function specPanel(): HTMLElement {
  return screen.getByRole('complementary', { name: '锁的规格' });
}

/**
 * 假时钟需要小步推进：React 的 effect 会在每个 act 边界重新排下一个定时器，
 * 一次跳到底只会触发最早的那一个。
 */
async function advance(steps: number): Promise<void> {
  for (let step = 0; step < steps; step += 1) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
  }
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('App 首屏', () => {
  it('渲染题面样例：五位盘、标准答案 3', () => {
    const { container } = render(<App />);
    expect(screen.getByRole('heading', { name: '密码锁' })).toBeTruthy();
    expect(drumValues(container)).toEqual(['1', '2', '8', '8', '4']);
    expect(container.querySelector('.io__code--answer')?.textContent).toBe('3');
    expect(screen.getByText('最少拨动次数')).toBeTruthy();
  });

  it('读数里显示已对齐 0 / 2 与已拨动 0 次', () => {
    const { container } = render(<App />);
    const values = Array.from(container.querySelectorAll('.readout__value')).map((node) =>
      node.textContent?.replace(/\s+/g, ''),
    );
    expect(values).toEqual(['3', '0/2', '0次']);
  });
});

describe('手动拨动', () => {
  it('方向键向上拨一次等于向前 D 格', () => {
    const { container } = render(<App />);
    fireEvent.keyDown(container.querySelectorAll('.drum')[0]!, { key: 'ArrowUp' });
    expect(drumValues(container)).toEqual(['4', '2', '8', '8', '4']);
  });

  it('方向键向下绕回环尾', () => {
    const { container } = render(<App />);
    fireEvent.keyDown(container.querySelectorAll('.drum')[0]!, { key: 'ArrowDown' });
    expect(drumValues(container)).toEqual(['6', '2', '8', '8', '4']);
  });

  it('拨动后可以撤销', () => {
    const { container } = render(<App />);
    fireEvent.keyDown(container.querySelectorAll('.drum')[0]!, { key: 'ArrowUp' });
    fireEvent.click(screen.getByRole('button', { name: '撤销一步' }));
    expect(drumValues(container)).toEqual(['1', '2', '8', '8', '4']);
  });

  it('输入框改 D 之后，拨动按新的步长走', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    const input = within(specPanel()).getByRole('spinbutton', { name: /每次拨动 D/ });
    fireEvent.change(input, { target: { value: '5' } });
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.keyDown(container.querySelectorAll('.drum')[0]!, { key: 'ArrowUp' });
    // 1 + 5 = 6，环是 1..8
    expect(drumValues(container)[0]).toBe('6');
  });
});

describe('自动演示', () => {
  it('点一下就把样例一拨成对称，并停在完成说明', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '自动演示解法' }));
    await advance(20);
    expect(drumValues(container)).toEqual(['4', '8', '8', '8', '4']);
    expect(screen.getByText('左右对称 · 锁芯已开')).toBeTruthy();
    expect(screen.getByRole('button', { name: '自动演示解法' })).toBeTruthy();
  });

  it('演示中可以随时停下', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '自动演示解法' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    fireEvent.click(screen.getByRole('button', { name: '停止演示' }));
    const snapshot = drumValues(container);
    await advance(20);
    expect(drumValues(container)).toEqual(snapshot);
  });
});

describe('不可达与题面用例', () => {
  it('载入样例二后显示 Impossible', () => {
    const { container } = render(<App />);
    fireEvent.click(within(specPanel()).getByRole('button', { name: '样例二 · 不可达' }));
    expect(container.querySelector('.io__code--answer')?.textContent).toBe('Impossible');
    expect(screen.getAllByText('Impossible').length).toBeGreaterThan(0);
  });

  it('全部拨到 1 后不需要任何操作', () => {
    const { container } = render(<App />);
    fireEvent.click(within(specPanel()).getByRole('button', { name: '全部拨到 1' }));
    expect(drumValues(container)).toEqual(['1', '1', '1', '1', '1']);
    expect(container.querySelector('.io__code--answer')?.textContent).toBe('0');
  });

  it('改 W 会把数字盘补齐', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    const input = within(specPanel()).getByRole('spinbutton', { name: /位数 W/ });
    fireEvent.change(input, { target: { value: '8' } });
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(container.querySelectorAll('.drum')).toHaveLength(8);
  });
});
