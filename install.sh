#!/bin/bash
# 安装 Daily Session Hub（思维行囊）：初始化配置、安装 session-hub 命令、软链 Antigravity 插件。
# 不覆盖已有配置与数据库，可重复运行。
set -euo pipefail
REPO="$(cd "$(dirname "$0")" && pwd)"
DATA="$HOME/.session-hub"

command -v python3 >/dev/null || { echo "需要 python3（3.10 以上）"; exit 1; }
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' || { echo "python3 版本要 3.10 以上"; exit 1; }

mkdir -p "$DATA" && chmod 700 "$DATA"
python3 "$REPO/core/session_hub.py" init-config

mkdir -p "$HOME/.local/bin"
cat > "$HOME/.local/bin/session-hub" <<WRAP
#!/bin/bash
exec python3 "$REPO/core/session_hub.py" "\$@"
WRAP
chmod +x "$HOME/.local/bin/session-hub"

PLUGINS="$HOME/.gemini/config/plugins"
if [ -d "$HOME/.gemini" ]; then
  mkdir -p "$PLUGINS"
  if [ -e "$PLUGINS/daily-session-hub" ] && [ ! -L "$PLUGINS/daily-session-hub" ]; then
    echo "插件目录 $PLUGINS/daily-session-hub 已存在且不是软链，已跳过"
  else
    ln -sfn "$REPO/plugin" "$PLUGINS/daily-session-hub"
    echo "Antigravity 插件已挂到 $PLUGINS/daily-session-hub，重启 Antigravity 后左侧栏出现「思维行囊」"
  fi
fi

echo
echo "安装完成。接下来："
echo "  1. session-hub install-launchd   启动本地后台服务"
echo "  2. session-hub status            查看运行状态"
echo "  3. session-hub open-ui           打开独立网页端"
