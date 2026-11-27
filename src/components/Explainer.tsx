import type { Analysis, PairAnalysis } from '../core/lock';

interface ExplainerProps {
  readonly analysis: Analysis;
  readonly pair: PairAnalysis | null;
}

interface StepProps {
  readonly index: number;
  readonly title: string;
  readonly children: React.ReactNode;
}

function Step({ index, title, children }: StepProps) {
  return (
    <li className="step">
      <span className="step__no">{String(index).padStart(2, '0')}</span>
      <div className="step__body">
        <h3>{title}</h3>
        {children}
      </div>
    </li>
  );
}

export function Explainer({ analysis, pair }: ExplainerProps) {
  const example = pair;

  return (
    <section className="explainer" aria-label="解法解析">
      <div className="section-head">
        <h2>标准解法</h2>
        <p>
          就是 <code>solution/coded-lock-sim.cpp</code> 的做法：一对一对地处理，每一对沿着环一步一步
          试着拨，谁先到就用谁。下面每一步都能在上面的锁上看到对应的动作。
        </p>
      </div>

      <ol className="steps">
        <Step index={1} title="只看左半边，一次处理一对">
          <p>
            第 i 位和第 W + 1 − i 位最后必须相等；W 为奇数时正中间那一位本来就在对称轴上，不用动。
            所以左右各取一半，成对处理就行，本题是 {analysis.pairs.length} 对。
          </p>
        </Step>

        <Step index={2} title="沿环一步一步试出两个方向各要几步">
          <p>
            把数字换成 0 基（1 变 0、N 变 N − 1）。从左边那个数出发，每次
            <code> (cur + D) mod N </code>，数出「向前」要几步才能碰到右边那个数；再每次
            <code> (cur − D) mod N </code>，数出「向后」要几步。参考程序里就是两个
            <code> while </code>循环。本题实际步长 <strong>D mod N = {analysis.step}</strong>，
            一圈共 <strong>{analysis.n}</strong> 个数字。
          </p>
        </Step>

        <Step index={3} title="走回原处还没碰上，这一对就不可达">
          <p>
            同一条轨道上的数字互相能到达，轨道长度 m = N / gcd(N, D) ={' '}
            <strong>{analysis.orbitSize}</strong>。如果向前走满一圈又回到出发点还没见到目标，向后
            也一样到不了；参考程序用一个「回到起点」的判断收尾，此时给这一对返回 −1，整题就只能是{' '}
            <code>Impossible</code>。
          </p>
          {example !== null && !example.reachable && (
            <p className="explainer__calc explainer__calc--alert">
              当前第 {example.index + 1} 对：a = {example.a}，b = {example.b}
              ，两个数不在同一条轨道上 （相差不是 gcd = {analysis.g} 的倍数），怎么拨都碰不到一起。
            </p>
          )}
        </Step>

        <Step index={4} title="每一对取较小者，全部相加">
          <p>
            <code>cost(一对) = min(向前, 向后)</code>
            ，把所有对加起来就是最少拨动次数；只要有一对返回 −1，答案就是 <code>Impossible</code>
            。这正是参考程序里 <code>pair_cost</code> 的返回值与 <code>total_cost</code> 的累加。
          </p>
          {example !== null && example.reachable && (
            <p className="explainer__calc">
              当前第 {example.index + 1} 对：a = {example.a}，b = {example.b}，向前{' '}
              {example.forward} 次、向后 {example.backward} 次，取 <strong>{example.cost}</strong>{' '}
              次。
            </p>
          )}
          <p>
            代价：每对最多走一圈的步数，总体 O(W · N / gcd(N, D))。本题 W ≤ 1000、N ≤ 100000，
            最坏在千万级，够用。
          </p>
        </Step>
      </ol>

      <details className="brief brief--advanced">
        <summary>高阶解法：把「走着试」换成同余式</summary>
        <div className="brief__body">
          <p>
            上面是参考程序的做法，一步一步试很清楚，但每一对都要走一圈。其实「能互相到达」和「要走几步」
            都能直接算出来，每对只做一次除法、一次扩展欧几里得：
          </p>
          <ol className="brief__steps">
            <li>
              <strong>数字盘是一个环。</strong>一位数字取 1..N，超过 N 绕回 1；一次操作把它推进{' '}
              <code>D</code> 格，方向可前可后。写成 0 基就是 <code>x ← (x ± D) mod N</code>。
            </li>
            <li>
              <strong>能互相到达的数字组成轨道。</strong>g = gcd(N, D) = {analysis.g}，整个环被切成{' '}
              {analysis.g} 条互不相交的轨道，每条长 m = N / g = {analysis.orbitSize}；所以 a 能拨到
              b 当且仅当 (b − a) 能被 g 整除。
            </li>
            <li>
              <strong>一对的最小代价。</strong>若两者可互达，沿轨道向前需要 k 次，向后就是 m − k
              次， 取较小者即可，k 由同余式解出：
              <span className="explainer__formula">
                k ≡ ((b − a) / g) · (D / g)<sup>−1</sup> (mod m)
              </span>
            </li>
            <li>
              <strong>全部相加，或者 Impossible。</strong>每对取最小代价后相加；只要有一对不可达，
              整串密码无论如何都对称不了。复杂度 O(W log N)，W = 1000 的极限数据也是瞬间出结果。
            </li>
          </ol>
        </div>
      </details>
    </section>
  );
}
