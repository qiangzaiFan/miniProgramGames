# 开局倒计时调整与验收

日期：2026-12-20（Asia/Shanghai）。工程：Cocos Creator 3.8.8，分支 changefly。

关卡首次起飞、重试和进入下一关的准备时间为 1.8 秒：3、2、1 各显示 0.5 秒，最后显示 0.3 秒“起飞”。准备期间角色、障碍与收集物冻结，点击不会提前改变飞行状态；准备结束后的首个物理步进会执行起飞。准备期间切后台后返回，也重新使用 1.8 秒准备流程。

正常飞行暂停后的恢复仍为 3 秒。复活前 2 秒倒计时、复活后 2 秒无敌保护保持原有行为。

| 验证 | 结果 |
| --- | --- |
| Node 逻辑测试 | 17 / 17 通过，含分段显示、冻结、忽略点击、起飞、暂停与复活回归 |
| TypeScript 严格检查 | tsc --noEmit -p tsconfig.json 通过 |
| Creator 构建 | 微信小游戏与 Web Mobile 均输出 Finished |
| 界面及流程回归 | 50 / 50 通过，无浏览器运行异常 |
| 实际画布文字 | Cocos Label 按 3 → 2 → 1 → 起飞 显示；“起飞”完整容纳在面板内 |
| 微信开发者工具 | 已刷新本地小游戏包；运行时导出准备时长为 1.8，阶段文字为 3、2、1、起飞 |
| 微信控制台 | 本次读取 grep -i error 无匹配行；不等于证明所有未来路径无错误 |
| 包体 | 主包 3,632,347 B，storybook 分包 3,851,704 B，分别低于 4 MiB |
| 差异检查 | git diff --check 通过 |

本轮时长验证使用固定步进（216 个 1/120 秒步进）和实际构建后的标签显示；没有将这些数据折算为真机低帧率下的墙钟测量。微信原生截图接口此前返回 waitForAutomatorReady timeout，因此视觉证据来自同一套源码生成的 Cocos Web 画布，未据此宣称微信原生手势或真机视觉已完成验收。50 项回归中的广告成功/取消路径使用既有 Mock SDK；真实广告位仍未配置。

当前更新已进入本地构建并刷新开发者工具，尚未上传为新的微信体验版。

证据：

- [界面与流程检查明细](browser/checks.json)
- [数字准备阶段截图](browser/level-1-preparation.png)
- [“起飞”阶段截图](browser/level-1-takeoff.png)
- [微信运行时检查](wechat-runtime.json)
- [微信包检查](../verification/wechat-build-report.json)

Creator 构建日志保留在本地 `output/countdown-update/creator-*.log`，按仓库规则不提交日志文件。
