---
name: daily-session-hub
description: 操作「思维行囊」（任务管理与便签暂存区）：往行囊里存临时想法或常用话术、读取今日或全部便签、归档已处理便签、或把今日便签做日结沉淀。
---

# 思维行囊（Daily Session Hub）

通过本机命令 `session-hub` 读写「思维行囊」中的便签与待接续事项。

## 常用命令

```bash
# 存一条便签进思维行囊
session-hub note-add "内容" --tag "灵感" --pin

# 查看今日活跃便签
session-hub note-list --today

# 查看全部活跃便签（支持 --json / --q 关键词 / --tag 标签）
session-hub note-list --status active

# 归档已沉淀的便签
session-hub note-archive <note_id>

# 从 00_专注区 同步待接续遗留项
session-hub sync-carryovers

# 查看服务状态 / 打开独立网页端
session-hub status
session-hub open-ui
```

## 边界

- 便签里的内容属于用户临时想法，日结沉淀时按「方法论/规则候选」「项目行动项」「可归档灵感」三类整理给用户确认，确认后再归档对应便签。
- 不替用户在后台静默修改 Antigravity 对话标题。
