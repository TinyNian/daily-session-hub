# Daily Session Hub（任务总管）开发接续文档

> 最后更新：2026-12-11 01:05 | 对应系统看板：`H-018`（联动 `H-020`）
> 本地开发仓：`/Users/se77en/projects/daily-session-hub`
> GitHub 公开仓：`https://github.com/yiliqi78/daily-session-hub`
> 运行数据目录：`~/.session-hub/`（SQLite `hub.db`、配置 `config.json`、口令 `api.json`）
> Antigravity 插件软链：`~/.gemini/config/plugins/daily-session-hub -> ~/projects/daily-session-hub/plugin`
> LaunchAgent：`~/Library/LaunchAgents/com.dailysessionhub.daemon.plist`（端口 `18766`）

## 一、核心架构与运行链路

- **后端内核（`core/`）**：纯 Python stdlib（`hub_store.py` + `hub_insights.py` + `hub_api.py` + `session_hub.py`），零外部依赖。
- **插件层（`plugin/`）**：Antigravity Sidecar（`sidecars/daemon/main.mjs`）+ 零依赖 CDP 注入（`src/cdp.cjs` + `src/client.js`）+ Shadow DOM 浮层 UI（`ui/core.css` + `ui/core.js`）。
- **热重载**：Sidecar 每 2.5s 校验 `codeHash`，修改 `plugin/ui/` 或 `plugin/src/client.js` 几秒内自动热重载到 Antigravity 窗口；修改 `main.mjs` 需重启 Sidecar 进程；修改 `core/*.py` 需 `launchctl kickstart -k gui/$(id -u)/com.dailysessionhub.daemon`。
- **外部联动**：
  - 直连 Antigravity `ConversationService`（`ListConversations` / `GetConversation` / `UpdateConversation` / `CreateConversation`）；
  - 双向打通 Tiny Inbox 待办（`~/.agent-inbox/api.json` 的 `/api/today?period=week` 与 `/api/todos/done`）；
  - 与 `2026工作间/06_Agents/Harness产品经理/scripts/daily_brief_collector.py` 双向联动（晚盘自动读 `~/.session-hub/hub.db` 活跃便签与待办，插件自动读 `00_专注区/每日交接/` 最新早晚盘）。

## 二、已定产品与交互规范（迭代时勿破坏）

1. **主动驱动、零消息打扰**：左侧栏「任务总管」按钮不显示数字角标或未读红点。
2. **自然日分界线为凌晨 06:00**：`00:00–05:59` 归属前一日，覆盖「今日」会话筛选、今日启动日期、周期洞察与早晚盘文件日期。
3. **「今日」统计口径**：按「今日有过活跃（`update_time` / `st_mtime`）」计算，不按创建时间；老会话今天重新激活也会纳入「今日」。
4. **左栏三标签**：
   - `今日启动`：人话导语 + 今日待办（工作间与收件箱双向同步）+ 今日 Handoff + 昨天遗留对话 + 检测到多余系统早晚盘对话时显示「一键清理」。
   - `任务管理`：默认屏蔽常驻置顶会话；缩略卡两行（起点 + 走向），点卡片进详情时间线，右上角 `⋯` 菜单含「跳转对话 / 多选此任务 / 总结此任务 / 存进思维行囊 / AI 中文命名 / 置顶 / 归档」；长按 420ms 或菜单进多选模式，支持多选汇总 Handoff（最后一步手动贴入注意力引导）。
   - `周期洞察`：`3天 / 一周 / 一个月 / 更长` 四个标签卡，产出个人协作建议与系统迭代方向，支持一键转入飞书 `02_Harness改进看板`。
5. **右栏「思维行囊」**：
   - 中间分隔线可拖动（右栏最小宽度锁定 `340px`），支持一键收起（右侧保留 `36px` 竖向展开条）与 Pin 为最前端迷你浮动卡片；
   - 便签支持点击输入框直接弹出彩色 Tag 下拉、输入新词自动随机配色新增、行内编辑、一键新会话；
   - 「今日灵感整理」为**非破坏性归纳提交逻辑**：打包提交给 Harness 主人格梳理，原灵感碎片仍保留在行囊中不归档。
6. **外观皮肤**：严格只保留 1205 看板原版 3 套（**素白**默认 / **蓝玻** / **暗夜**），素白下边框保持中性灰细线，选中任务卡片用 `2px var(--acc)` 强调色描边。

## 三、已踩过的硬坑（严禁回归）

1. **`UpdateConversation` 传参格式**：`title`、`pinned`、`archived` 必须包在 `annotations` 对象内，否则报 `invalid_argument: annotations is required`（Issue #1）。
2. **SQLite 文件句柄泄漏**：Python `with sqlite3.connect()` 不自动 `close()`，必须通过 `@contextmanager` 在 `finally` 中 `conn.close()`，否则长驻进程会耗尽 FD 报 `unable to open database file`。
3. **AI 自动命名模型名**：本机 `agy` 轻量模型 ID 为 `gemini-4-hydrogen-low`（不存在 `flash_lite`）。
4. **重绘跳顶与多选延迟**：`render()` 前后必须保存/恢复 `[data-scroll-key]` 的 `scrollTop`；多选勾选必须走原地 DOM 切换（不重建整棵 `innerHTML`）。
5. **本地 HTTP 与子脚本环境**：LaunchAgent 调子脚本必须用 `sys.executable`；Python 访问 `127.0.0.1` 必须用 `ProxyHandler({})` 绕过系统代理。
6. **待办去重**：同步 Markdown 待办必须先截断到 120 字再判重，且不再重复扫描 `inbox-todos.md`（收件箱待办已由 Tiny Inbox API 实时直连）。

## 四、后续待推进方向

- 按钮与胶囊视觉细节精修（交 Tiny 统一打磨）；
- `H-020`：跨窗口/跨群同类动作自动识别，与思维行囊复用联动；
- 深化「从日常 Session 提取 Harness 机制改进方向与方法论沉淀」的周期闭环。
