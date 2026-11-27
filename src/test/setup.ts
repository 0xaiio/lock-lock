/**
 * jsdom 里没有 ResizeObserver，锁体的尺寸测量需要一个空实现。
 * 这里只保证接口存在：测试中尺寸退回默认值，不影响断言。
 */
class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

globalThis.ResizeObserver = ResizeObserverStub;
