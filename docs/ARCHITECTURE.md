# 架构说明

参考 `tiny-inbox` 的三层解耦设计，所有业务数据与运行态均存在 `~/.session-hub/`，不向工作区写入任何代码或冗余文件：

- **数据层（`~/.session-hub/hub.db`）**：SQLite 存储便签行囊、会话补充元数据（项目归属、起点/当前走向摘要、人工备注）与遗留事项缓存。
- **服务层（`core/`）**：本机 HTTP API（仅监听 `127.0.0.1`，随机口令鉴权）+ 对接 Antigravity `ConversationService` + 读取 `00_专注区/` 当日交接遗留项。
- **表现层（`plugin/`）**：Sidecar + CDP 注入左侧导航入口与角标 + Shadow DOM 浮层弹窗，自动跟随宿主皮肤（Tiny Mochi / Harness OS / 明暗模式）；同时提供独立网页端与沙盒模式（`tools/sandbox.py`）。
