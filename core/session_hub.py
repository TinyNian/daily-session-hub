#!/usr/bin/env python3
"""CLI entrypoint for Daily Session Hub (daemon, launchd, notes, digest, UI)."""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path

CORE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(CORE_DIR))

import hub_api
import hub_store

PLIST_LABEL = "com.dailysessionhub.daemon"


def cmd_init_config(_args: argparse.Namespace) -> None:
    p = hub_store.init_config()
    hub_store.init_db()
    print(f"配置已就绪：{p}")


def cmd_daemon(args: argparse.Namespace) -> None:
    cfg = hub_store.load_config()
    port = int(args.port or cfg.get("server", {}).get("port") or 18766)
    hub_api.serve(port=port, fixed_token=args.token or "", sandbox=False)


def cmd_install_launchd(_args: argparse.Namespace) -> None:
    hub_store.init_config()
    hub_store.init_db()
    plist_dir = Path.home() / "Library/LaunchAgents"
    plist_dir.mkdir(parents=True, exist_ok=True)
    plist_path = plist_dir / f"{PLIST_LABEL}.plist"
    log_out = hub_store.data_dir() / "daemon.log"
    log_err = hub_store.data_dir() / "daemon.err.log"
    py = sys.executable
    script = str(CORE_DIR / "session_hub.py")
    plist_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{PLIST_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>{py}</string>
    <string>{script}</string>
    <string>daemon</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>{log_out}</string>
  <key>StandardErrorPath</key>
  <string>{log_err}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:{Path.home()}/.local/bin</string>
  </dict>
</dict>
</plist>
"""
    plist_path.write_text(plist_xml, encoding="utf-8")
    uid = os.getuid()
    subprocess.run(["launchctl", "bootout", f"gui/{uid}/{PLIST_LABEL}"], stderr=subprocess.DEVNULL)
    subprocess.run(["launchctl", "bootstrap", f"gui/{uid}", str(plist_path)], check=True)
    print(f"已安装并启动后台服务：{PLIST_LABEL}")
    print(f"plist：{plist_path}")
    print(f"日志：{log_out}")


def cmd_status(_args: argparse.Namespace) -> None:
    cfg_p = hub_store.config_path()
    api_p = hub_store.api_info_path()
    print(f"配置文件：{cfg_p} ({'已存在' if cfg_p.exists() else '未初始化'})")
    print(f"数据库：{hub_store.db_path()}")
    counts = hub_store.get_counts()
    print(
        f"思维行囊：活跃便签 {counts['active_notes']} 条（置顶 {counts['pinned_notes']} / 今日 {counts['today_notes']}），待接续遗留 {counts['open_carryovers']} 条"
    )
    if api_p.exists():
        info = json.loads(api_p.read_text(encoding="utf-8"))
        url = f"http://127.0.0.1:{info['port']}/api/health"
        try:
            req = urllib.request.Request(url, headers={"X-Hub-Token": info["token"]})
            with urllib.request.urlopen(req, timeout=3) as r:
                data = json.loads(r.read().decode("utf-8"))
            print(f"本地 API：正常 (http://127.0.0.1:{info['port']}, pid={info.get('pid')})")
        except Exception as e:
            print(f"本地 API：未响应 ({e})")
    else:
        print("本地 API：未启动")


def cmd_open_ui(_args: argparse.Namespace) -> None:
    api_p = hub_store.api_info_path()
    if not api_p.exists():
        print("后台未启动，请先运行 session-hub install-launchd")
        sys.exit(1)
    info = json.loads(api_p.read_text(encoding="utf-8"))
    url = f"http://127.0.0.1:{info['port']}/?token={info['token']}"
    subprocess.run(["open", url], check=False)
    print(url)


def cmd_note_add(args: argparse.Namespace) -> None:
    note = hub_store.add_note(
        content=args.content,
        tag=args.tag or "",
        pinned=bool(args.pin),
        source=args.source or "cli",
    )
    print(json.dumps(note, ensure_ascii=False, indent=2))


def cmd_note_list(args: argparse.Namespace) -> None:
    notes = hub_store.list_notes(
        status=args.status,
        q=args.q or "",
        tag=args.tag or "",
        today_only=bool(args.today),
    )
    if args.json:
        print(json.dumps(notes, ensure_ascii=False, indent=2))
        return
    if not notes:
        print("暂无便签。")
        return
    for n in notes:
        pin = "📌 " if n["pinned"] else ""
        tag = f"[{n['tag']}] " if n["tag"] else ""
        print(f"- {pin}{tag}{n['content']}  (id={n['id']})")


def cmd_note_archive(args: argparse.Namespace) -> None:
    res = hub_store.update_note(args.id, {"status": "archived"})
    print("已归档" if res else "未找到该便签")


def cmd_sync_carryovers(_args: argparse.Namespace) -> None:
    res = hub_store.sync_carryovers_from_workspace()
    print(json.dumps(res, ensure_ascii=False, indent=2))


def main() -> None:
    p = argparse.ArgumentParser(prog="session-hub", description="Daily Session Hub CLI")
    sub = p.add_subparsers(dest="cmd", required=True)

    sub.add_parser("init-config").set_defaults(func=cmd_init_config)

    d = sub.add_parser("daemon")
    d.add_argument("--port", type=int, default=0)
    d.add_argument("--token", default="")
    d.set_defaults(func=cmd_daemon)

    sub.add_parser("install-launchd").set_defaults(func=cmd_install_launchd)
    sub.add_parser("status").set_defaults(func=cmd_status)
    sub.add_parser("open-ui").set_defaults(func=cmd_open_ui)
    sub.add_parser("sync-carryovers").set_defaults(func=cmd_sync_carryovers)

    na = sub.add_parser("note-add")
    na.add_argument("content")
    na.add_argument("--tag", default="")
    na.add_argument("--pin", action="store_true")
    na.add_argument("--source", default="cli")
    na.set_defaults(func=cmd_note_add)

    nl = sub.add_parser("note-list")
    nl.add_argument("--status", default="active", choices=["active", "archived", "all"])
    nl.add_argument("--tag", default="")
    nl.add_argument("--q", default="")
    nl.add_argument("--today", action="store_true")
    nl.add_argument("--json", action="store_true")
    nl.set_defaults(func=cmd_note_list)

    nar = sub.add_parser("note-archive")
    nar.add_argument("id")
    nar.set_defaults(func=cmd_note_archive)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
