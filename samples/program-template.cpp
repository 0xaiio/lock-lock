// 密码锁 · 自定义程序模板
//
// 输入（stdin）
//   第一行：W N D
//   第二行：W 个数字，每个在 1..N
//
// 输出（stdout）
//   第一行：最少拨动次数，无法对称时输出 Impossible
//   之后每行：`盘位下标 方向`，下标从 0 开始，方向 1 = 向前（+D），-1 = 向后（-D）
//   这一部分是可选的：不打印轨迹就只能和标准程序对比答案；打印了就能对比过程、并用你的
//   路径在这把锁上演示。
//
// 编译：g++ -O2 -std=c++17 -o main main.cpp

#include <iostream>
#include <utility>
#include <vector>

int main() {
    int w = 0, n = 0, d = 0;
    if (!(std::cin >> w >> n >> d)) return 0;

    std::vector<int> digits(static_cast<size_t>(w));
    for (int i = 0; i < w; ++i) std::cin >> digits[static_cast<size_t>(i)];

    const int step = d % n;
    long long total = 0;
    std::vector<std::pair<int, int>> ops;

    for (int left = 0, right = w - 1; left < right; ++left, --right) {
        const int from = digits[static_cast<size_t>(left)];
        const int to = digits[static_cast<size_t>(right)];

        int best = -1;
        int bestDirection = 1;
        for (int direction : {1, -1}) {
            int current = from;
            int count = 0;
            while (true) {
                if (current == to) break;
                current = ((current - 1 + direction * step) % n + n) % n + 1;
                ++count;
                if (current == from) {
                    count = -1;
                    break;
                }
            }
            if (count >= 0 && (best < 0 || count < best)) {
                best = count;
                bestDirection = direction;
            }
        }

        if (best < 0) {
            std::cout << "Impossible\n";
            return 0;
        }

        total += best;
        for (int k = 0; k < best; ++k) ops.emplace_back(left, bestDirection);
    }

    std::cout << total << "\n";

    // 轨迹是这个程序额外送的礼物：拨动次数太多时就不打了（几十万行会把
    // 在线编译服务的输出限制撑爆），这时只对比答案，不对比过程。
    const std::size_t kTraceLimit = 20000;
    if (ops.size() > kTraceLimit) return 0;

    for (const auto &op : ops) std::cout << op.first << " " << op.second << "\n";
    return 0;
}
