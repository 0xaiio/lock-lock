import type { Analysis, PairAnalysis } from '../core/lock';

interface ExplainerProps {
  readonly analysis: Analysis;
  readonly pair: PairAnalysis | null;
}

function Step({
  index,
  title,
  children,
}: {
  index: number;
  title: string;
  children: React.ReactNode;
}) {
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
        <p>与标准程序 coded-lock-sim.cpp 同一套推理：把每一对镜像位独立求解，再求和。</p>
      </div>

      <ol className="steps">
        <Step index={1} title="数字盘是一个环">
          <p>
            第 i 位可以取 1 到 {analysis.n}，超过 {analysis.n} 会绕回 1。一次操作把某一位沿环推进
            <strong> {analysis.step} </strong>格，方向可前可后。用 0 基位置表示就是
            <code> x ← (x ± D) mod N </code>，本题 D = {analysis.d}，N = {analysis.n}。
          </p>
        </Step>

        <Step index={2} title="能互相到达的数字组成轨道">
          <p>
            g = gcd(N, D) = <strong>{analysis.g}</strong>，整个环被切成 {analysis.g}{' '}
            条互不相交的轨道，每条长 m = N / g = <strong>{analysis.orbitSize}</strong>。从 a
            一直向前拨，只会走遍 a 所在的这条轨道， 再回到 a；所以{' '}
            <strong>a 能拨到 b，当且仅当 (b − a) 能被 g 整除</strong>。
          </p>
        </Step>

        <Step index={3} title="一对镜像位的最小代价">
          <p>
            若两者可互达，沿轨道向前需要 k 次，那么向后就是 m − k
            次；两种拨法都能把左边的数字变成右边， 取较小者即可。k 用同余式解出：
          </p>
          <p className="explainer__formula">
            k ≡ ((b − a) / g) · (D / g)<sup>−1</sup> (mod m)
          </p>
          {example !== null && example.reachable && (
            <p className="explainer__calc">
              当前第 {example.index + 1} 对：a = {example.a}，b = {example.b}，m ={' '}
              {example.orbitSize}， 向前 {example.forward} 次、向后 {example.backward} 次，取{' '}
              <strong>{example.cost}</strong> 次。
            </p>
          )}
          {example !== null && !example.reachable && (
            <p className="explainer__calc explainer__calc--alert">
              当前第 {example.index + 1} 对：a = {example.a}，b = {example.b}，(b − a) 不能被 g ={' '}
              {analysis.g} 整除，没有 k 满足同余式，这一对永远拨不到一起。
            </p>
          )}
        </Step>

        <Step index={4} title="全部相加，或者判为 Impossible">
          <p>
            每一对都取最小代价后相加，就是最少拨动次数；只要有一对不可达，整串密码无论如何都对称不了，
            输出 <code>Impossible</code>。整个算法只做一次 gcd 和每对一次扩展欧几里得，复杂度 O(W
            log N)， W = 1000 的极限数据也是瞬间出结果。
          </p>
        </Step>
      </ol>

      <details className="brief">
        <summary>题目原文与约束</summary>
        <div className="brief__body">
          <p>
            有 W 位数字盘，每位数字在 1..N 之间，拨动一次可以把某一位向前或向后移动 D 格。
            求把这串数字变成左右对称（回文）所需的最少拨动次数；做不到就输出 Impossible。
          </p>
          <ul>
            <li>输入：第一行 W N D，第二行 W 个整数。</li>
            <li>输出：最少操作次数，或 Impossible。</li>
            <li>约束：1 ≤ W ≤ 1000，1 ≤ N, D ≤ 100000，1 ≤ 数字 ≤ N。</li>
          </ul>
          <p className="brief__source">
            题目：problems/000001 「密码锁 / 对称打乱」 标准程序：solution/coded-lock-sim.cpp
          </p>
        </div>
      </details>
    </section>
  );
}
