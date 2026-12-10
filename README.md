# Daily Session Hub（今日会话总管 + 便签行囊）

本机运行的 Antigravity 插件：参考 [Tiny Inbox](https://github.com/TinyNian/tiny-inbox) 的三层架构，把「今日对话 Session 管理」与「临时便签行囊（Pin 区）」整合进同一个左侧栏浮层插件。

## 核心能力（对应 H-018）

1. **今日接续栏**：对接 Day Open / Day Close 遗留事项，点击一键带上下文启动当日新会话。
2. **今日 Session 总管**：直连 Antigravity `ConversationService`，展示各窗口运行状态、所属项目、起点与当前走向，支持点击零刷新直达（`/c/<id>`）以及手动确认重命名（不后台静默改名）。
3. **便签行囊（Pin 区）**：随手暂存临时想法、常用语句、跨群复用话术或链接；支持置顶、标签、一键复制、一键带入新会话，以及 Day Close 时统一交给铁梅回溯沉淀。

## 目录结构

```text
daily-session-hub/
├── core/        # 本机 Python HTTP API + SQLite 存储 + ConversationService 桥接
├── plugin/      # Antigravity 插件（Sidecar + CDP 零侵入注入 + Shadow DOM 浮层 UI + Skill）
├── tools/       # 本地沙盒预览（sandbox.py）与调试工具
└── docs/        # 架构与开发说明
```
