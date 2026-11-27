export function ProblemBrief() {
  return (
    <details className="brief brief--top">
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
  );
}
