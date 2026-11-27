import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

/** 页面会把锁的状态写进 location.hash，jsdom 里这个 location 是整个文件共享的，
 * 不清掉会让上一个用例的 W/N/D 漏到下一个用例。 */
function resetHash(): void {
  window.history.replaceState(null, '', window.location.pathname);
}

/** 用地址栏里那套参数给首屏喂一个固定状态。 */
function loadHash(w: string, n: string, d: string): void {
  const digits = Array.from({ length: Number(w) }, (_, index) => (index % Number(n)) + 1).join('.');
  window.history.replaceState(null, '', `#w=${w}&n=${n}&d=${d}&digits=${digits}`);
}

beforeEach(() => {
  resetHash();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetHash();
});

/** jsdom 里没有编译服务，需要哪条路由就自己造一条。 */
function stubLab(replies: { health?: unknown; compile?: unknown; run?: unknown }): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes('/compile')
        ? replies.compile
        : url.includes('/run')
          ? replies.run
          : replies.health;
      if (body === undefined) return { ok: false, json: async () => ({}) };
      return { ok: true, json: async () => body };
    }),
  );
}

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
    fireEvent.change(screen.getByRole('spinbutton', { name: '每步间隔（秒）' }), {
      target: { value: '0.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: '开始演示' }));
    await advance(25);
    expect(drumValues(container)).toEqual(['4', '8', '8', '8', '4']);
    expect(screen.getByText('左右对称 · 锁芯已开')).toBeTruthy();
    // 演示结束后仍停在演示态，方便回看，但主按钮变成「重新演示」
    expect(screen.getByRole('button', { name: '重新演示' })).toBeTruthy();
  });

  it('演示中可以随时停下', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '开始演示' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    fireEvent.click(screen.getByRole('button', { name: '暂停' }));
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

  it('位数超过一屏时横向滚动，并给出「第 a–b 位」提示', () => {
    loadHash('30', '12', '5');
    const { container } = render(<App />);
    expect(container.querySelectorAll('.drum')).toHaveLength(30);
    expect(container.querySelector('.lock__scroller.is-scrollable')).not.toBeNull();
    expect(container.querySelector('.lock__span')?.textContent).toContain('共 30 位');
  });

  it('位数很少时不出现滚动条', () => {
    const { container } = render(<App />);
    expect(container.querySelector('.lock__scroller.is-scrollable')).toBeNull();
    expect(container.querySelector('.lock__span')).toBeNull();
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

describe('演示节奏与模式', () => {
  it('自动演示按输入的每步间隔推进：0.5 秒比 2.5 秒快', async () => {
    vi.useFakeTimers();
    const fast = render(<App />);
    fireEvent.change(screen.getByRole('spinbutton', { name: '每步间隔（秒）' }), {
      target: { value: '0.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: '开始演示' }));
    await advance(5); // 1.5 秒：0.5 秒节奏已经拨出第一步
    expect(drumValues(fast.container)[0]).toBe('4');
    cleanup();
    resetHash();

    const slow = render(<App />);
    fireEvent.change(screen.getByRole('spinbutton', { name: '每步间隔（秒）' }), {
      target: { value: '2.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: '开始演示' }));
    await advance(5); // 同样的 1.5 秒，2.5 秒节奏还停在旁白
    expect(drumValues(slow.container)).toEqual(['1', '2', '8', '8', '4']);
  });

  it('每步间隔默认 2.0 秒，粒度 0.5 秒，超范围在失焦时夹到 0.5 ~ 5 秒', () => {
    render(<App />);
    const rate = screen.getByRole('spinbutton', { name: '每步间隔（秒）' }) as HTMLInputElement;
    expect(rate.value).toBe('2.0');
    expect(rate.getAttribute('step')).toBe('0.5');
    fireEvent.change(rate, { target: { value: '99' } });
    fireEvent.blur(rate);
    expect(rate.value).toBe('5.0');
    fireEvent.change(rate, { target: { value: '0' } });
    fireEvent.blur(rate);
    expect(rate.value).toBe('0.5');
    // 不是 0.5 的整数倍就吸附到最近的半秒
    fireEvent.change(rate, { target: { value: '1.2' } });
    fireEvent.blur(rate);
    expect(rate.value).toBe('1.0');
  });

  it('输入过程中不会被改写，失焦后才落成半秒', () => {
    render(<App />);
    const rate = screen.getByRole('spinbutton', { name: '每步间隔（秒）' }) as HTMLInputElement;
    fireEvent.change(rate, { target: { value: '1' } });
    expect(rate.value).toBe('1');
    fireEvent.change(rate, { target: { value: '1.5' } });
    expect(rate.value).toBe('1.5');
    fireEvent.blur(rate);
    expect(rate.value).toBe('1.5');
  });

  it('自动播放中切到手动单步会立刻停下', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    fireEvent.change(screen.getByRole('spinbutton', { name: '每步间隔（秒）' }), {
      target: { value: '0.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: '开始演示' }));
    await advance(9); // 约 2.7 秒，已经拨出第一步
    const snapshot = drumValues(container);
    expect(snapshot[0]).toBe('4');

    fireEvent.click(screen.getByRole('button', { name: '单步' }));
    expect(screen.getByRole('button', { name: '下一步 →' })).toBeTruthy();
    await advance(20);
    expect(drumValues(container)).toEqual(snapshot);
  });

  it('手动模式回到自动模式会从当前进度继续', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '单步' }));
    fireEvent.click(screen.getByRole('button', { name: '下一步 →' }));
    fireEvent.click(screen.getByRole('button', { name: '自动' }));
    expect(screen.getByRole('button', { name: '暂停' })).toBeTruthy();
    expect(drumValues(container)[0]).toBe('4');
  });
});

describe('演示模式总开关', () => {
  it('一打开就给出轨道，起点与终点常亮、游标停在起点', () => {
    const { container } = render(<App />);
    const sw = screen.getByRole('switch', { name: '演示模式' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    const orbit = container.querySelector('.demo__orbit');
    expect(orbit).not.toBeNull();
    // 样例一的第 1 对是 1 ↔ 4
    expect(orbit?.querySelector('.ring__node.is-source')?.textContent).toBe('1');
    expect(orbit?.querySelector('.ring__node.is-target')?.textContent).toBe('4');
    expect(orbit?.querySelector('.ring__path')).not.toBeNull();
    // 还没点下一步：游标就在起点，没有多余的动画元素挡着
    expect(orbit?.querySelector('.ring__traveller')).toBeNull();
  });

  it('起点与目标钉住不动，只有黄色游标跟着拨动走', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    const orbit = container.querySelector('.demo__orbit');
    const nodeText = (cls: string) =>
      orbit?.querySelector(`.ring__node.${cls}`)?.textContent?.trim() ?? null;

    // 第 1 对 1 ↔ 4 只需一步，走完就换下一对（2 ↔ 8）
    fireEvent.click(screen.getByRole('button', { name: '单步' }));
    fireEvent.click(screen.getByRole('button', { name: '下一步 →' }));
    // 换到新的一对时游标要跳一帧到位，把时间推过去再断言
    await advance(4);
    expect(nodeText('is-source')).toBe('2');
    expect(nodeText('is-target')).toBe('8');
    expect(nodeText('is-cursor')).toBe('2');

    // 第 2 对要两步：拨一下之后起点仍是 2、目标仍是 8，游标已经到 5
    fireEvent.click(screen.getByRole('button', { name: '下一步 →' }));
    await advance(4);
    expect(nodeText('is-source')).toBe('2');
    expect(nodeText('is-target')).toBe('8');
    expect(nodeText('is-cursor')).toBe('5');
  });

  it('轨道下面给出起点 / 目标 / 当前位置的图例', () => {
    render(<App />);
    const legend = document.querySelector('.ring-legend');
    expect(legend?.textContent?.replace(/\s+/g, '')).toContain('起点目标当前位置');
  });

  it('关掉之后收起轨道，锁交回用户自己拨', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('switch', { name: '演示模式' }));
    expect(screen.getByRole('switch', { name: '演示模式' }).getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(container.querySelector('.demo__orbit')).toBeNull();
    expect(container.querySelector('.demo-meter')).toBeNull();
    expect(screen.getByText(/自主拨动/)).toBeTruthy();
    // 关掉后方向键照样能拨
    fireEvent.keyDown(container.querySelectorAll('.drum')[0]!, { key: 'ArrowUp' });
    expect(drumValues(container)[0]).toBe('4');
  });

  it('关掉时正在跑的演示会停下来', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '开始演示' }));
    await advance(2);
    fireEvent.click(screen.getByRole('switch', { name: '演示模式' }));
    const snapshot = drumValues(container);
    await advance(20);
    expect(drumValues(container)).toEqual(snapshot);
  });
});

describe('手动单步', () => {
  it('切到单步后不自动推进，下一步只拨一次', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '单步' }));
    // 一进单步，轨道就该在位：起点、终点都高亮，游标停在起点，不点不动
    const before = container.querySelector('.demo__orbit');
    expect(before).not.toBeNull();
    expect(before?.textContent).toContain('第 1 对');
    expect(before?.querySelector('.ring__node.is-source')?.textContent).toBe('1');
    expect(before?.querySelector('.ring__node.is-target')?.textContent).toBe('4');
    await advance(20);
    // 手动模式不排定时器：等多久都不动
    expect(drumValues(container)).toEqual(['1', '2', '8', '8', '4']);

    fireEvent.click(screen.getByRole('button', { name: '下一步 →' }));
    // 第 1 对是 1 ↔ 4，向前 1 次
    expect(drumValues(container)).toEqual(['4', '2', '8', '8', '4']);

    const orbit = container.querySelector('.demo__orbit');
    expect(orbit).not.toBeNull();
    // 第 1 对拨完，轨道跟着走到第 2 对（2 与 8）
    expect(orbit?.textContent).toContain('第 2 对');
    const ring = orbit?.querySelector('.ring');
    expect(ring?.getAttribute('data-orbit-size')).toBe('8');
    expect(ring?.querySelector('.ring__node.is-source')).not.toBeNull();
    expect(ring?.querySelector('.ring__node.is-target')).not.toBeNull();
    expect(ring?.querySelector('.ring__path')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '上一步' }));
    expect(drumValues(container)).toEqual(['1', '2', '8', '8', '4']);
  });

  it('第一步之前「上一步」不可点', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '单步' }));
    const prev = screen.getByRole('button', { name: '上一步' }) as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
  });

  it('演示中拨动数字盘会接管，回到手动模式', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '开始演示' }));
    fireEvent.keyDown(container.querySelectorAll('.drum')[0]!, { key: 'ArrowUp' });
    expect(screen.getByRole('button', { name: '开始演示' })).toBeTruthy();
    expect(drumValues(container)[0]).toBe('4');
  });

  it('退出演示后回到未演示状态，数字保留', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '单步' }));
    fireEvent.click(screen.getByRole('button', { name: '下一步 →' }));
    fireEvent.click(screen.getByRole('button', { name: '退出演示' }));
    // 手动模式下没有「开始演示」，退出后回到「还没开始」，数字留在原地
    expect(screen.getByText('待演示')).toBeTruthy();
    expect((screen.getByRole('button', { name: '上一步' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(drumValues(container)).toEqual(['4', '2', '8', '8', '4']);
  });
});

describe('用例台', () => {
  function loadPanel(): HTMLElement {
    return screen.getByRole('region', { name: '用例台' });
  }

  it('内置隐藏样例可以装到锁上', () => {
    const { container } = render(<App />);
    const rows = within(loadPanel()).getAllByRole('button', { name: '装到锁上' });
    // 前两条是公开用例，第三条开始是隐藏用例 001（Impossible）
    fireEvent.click(rows[2]!);
    expect(container.querySelector('.io__code--answer')?.textContent).toBe('Impossible');
    expect(within(loadPanel()).getByText(/已载入：/)).toBeTruthy();
  });

  it('粘贴输入后应用，锁的位数跟着变', () => {
    const { container } = render(<App />);
    fireEvent.click(within(loadPanel()).getByRole('tab', { name: '粘贴输入' }));
    const box = within(loadPanel()).getByLabelText('粘贴输入');
    fireEvent.change(box, { target: { value: '2 4 2\n1 4\n' } });
    fireEvent.click(within(loadPanel()).getByRole('button', { name: '应用到锁上' }));
    expect(container.querySelectorAll('.drum')).toHaveLength(2);
    expect(container.querySelector('.io__code--answer')?.textContent).toBe('Impossible');
  });

  it('输入不完整时给出提示而不是崩掉', () => {
    render(<App />);
    fireEvent.click(within(loadPanel()).getByRole('tab', { name: '粘贴输入' }));
    const box = within(loadPanel()).getByLabelText('粘贴输入');
    fireEvent.change(box, { target: { value: '5 8 3\n1 2' } });
    expect(within(loadPanel()).getByText(/还差一点/)).toBeTruthy();
    expect(within(loadPanel()).queryByRole('button', { name: '应用到锁上' })).toBeNull();
  });
});

it('「我的程序」没轨迹时给出一键入口，点它就直接编译并跑出轨迹', async () => {
  // 本机没服务时走在线后端；Compiler Explorer 的编译与运行是同一个 URL，所以桩要一次给全。
  stubLab({
    health: { ok: false },
    compile: {
      code: 0,
      didExecute: true,
      execTime: 12,
      stdout: [{ text: '3' }, { text: '0 1' }, { text: '1 1' }, { text: '1 1' }],
      stderr: [],
    },
  });

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '我的程序' }));
  expect(screen.getByText(/我的程序还没有轨迹/)).toBeTruthy();
  // 先等后端探测完（本机没服务 → 在线编译服务），再点一键入口。
  await waitFor(() => expect(screen.getByText(/用在线编译服务/)).toBeTruthy());

  fireEvent.click(screen.getByRole('button', { name: /去编译并跑一次/ }));
  await waitFor(() => {
    expect(screen.getByText('开 · 我的程序驱动')).toBeTruthy();
  });
  expect(screen.getByRole('button', { name: '开始演示' })).toBeTruthy();
});

it('自定义程序区有三步指引与「一键跑通」', () => {
  stubLab({ health: { ok: false } });
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /自定义程序/ }));
  expect(screen.getByText('一键跑通')).toBeTruthy();
  expect(screen.getByText('跑一次当前输入')).toBeTruthy();
  expect(screen.getByText(/轨迹怎么打印/)).toBeTruthy();
});

describe('自定义程序', () => {
  function openLab() {
    fireEvent.click(screen.getByRole('button', { name: /自定义程序/ }));
  }

  it('点「我的程序」就把自定义程序区展开', () => {
    render(<App />);
    const toggle = screen.getByRole('button', { name: /自定义程序/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: '我的程序' }));
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('textbox', { name: '程序源码' })).toBeTruthy();
  });

  it('本机服务连不上时自动切到在线编译服务，并说明源码会外发', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    render(<App />);
    openLab();
    expect(await screen.findByText(/用在线编译服务/)).toBeTruthy();
    expect(screen.getAllByText(/godbolt\.org/).length).toBeGreaterThan(0);
    expect((screen.getByRole('button', { name: '编译' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('在线后端：编译与运行都走 Compiler Explorer 的形状', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (String(url).startsWith('/api/lab/health')) {
          return Promise.reject(new Error('no local service'));
        }
        bodies.push(JSON.parse(String(init?.body)));
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              code: 0,
              execTime: 12,
              stdout: [{ text: '3' }, { text: '0 1' }, { text: '1 1' }, { text: '1 1' }],
              stderr: [],
            }),
        });
      }),
    );

    render(<App />);
    openLab();
    expect(await screen.findByText(/用在线编译服务/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '载入模板' }));
    fireEvent.click(screen.getByRole('button', { name: '编译' }));
    expect(await screen.findByText(/编译通过（Compiler Explorer/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '用当前串跑' }));
    expect(await screen.findByText('过程一致')).toBeTruthy();

    // 运行那次请求把输入包进了 stdin 外壳
    const runBody = bodies[bodies.length - 1] as { source: string };
    expect(runBody.source).toContain('dup2(pipe_fds[0], 0)');
  });

  it('编译通过后能跑当前串，并切到「我的程序」演示', async () => {
    stubLab({
      health: {
        ok: true,
        compiler: 'g++ 16.2.0',
        maxSourceKb: 200,
        compileTimeoutMs: 20_000,
        runTimeoutMs: 5_000,
      },
      compile: {
        ok: true,
        programId: 'p1',
        compiler: 'g++ 16.2.0',
        diagnostics: '编译通过：my.cpp',
        ms: 400,
      },
      run: {
        ok: true,
        stdout: '3\n0 1\n1 1\n1 1\n',
        stderr: '',
        ms: 30,
        exitCode: 0,
        error: null,
      },
    });

    render(<App />);
    openLab();
    expect(await screen.findByText(/本机编译服务已就绪/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '载入模板' }));
    const code = screen.getByRole('textbox', { name: '程序源码' }) as HTMLTextAreaElement;
    expect(code.value).toContain('int main');

    fireEvent.click(screen.getByRole('button', { name: '编译' }));
    expect(await screen.findByText('编译通过：my.cpp')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '用当前串跑' }));
    expect(await screen.findByText('过程一致')).toBeTruthy();
    expect(screen.getByText(/和标准解法逐步一致/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '用我的路径演示' }));
    await waitFor(() => {
      expect(screen.getByText('开 · 我的程序驱动')).toBeTruthy();
    });
    const custom = screen.getByRole('button', { name: '我的程序' });
    expect(custom.getAttribute('aria-pressed')).toBe('true');
  });

  it('编译失败时不放出运行按钮，并把编译器的话原样显示', async () => {
    stubLab({
      health: {
        ok: true,
        compiler: 'g++ 16.2.0',
        maxSourceKb: 200,
        compileTimeoutMs: 20_000,
        runTimeoutMs: 5_000,
      },
      compile: {
        ok: false,
        programId: null,
        compiler: 'g++ 16.2.0',
        diagnostics: "error: 'x' was not declared in this scope",
        ms: 120,
      },
    });

    render(<App />);
    openLab();
    await screen.findByText(/本机编译服务已就绪/);
    fireEvent.click(screen.getByRole('button', { name: '编译' }));
    expect(await screen.findByText(/was not declared in this scope/)).toBeTruthy();
    expect((screen.getByRole('button', { name: '用当前串跑' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});
