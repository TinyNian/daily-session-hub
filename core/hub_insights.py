#!/usr/bin/env python3
"""Day Open/Close briefing consolidation, multi-period session insights, and Harness board issue pusher."""

from __future__ import annotations

import csv
import json
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import hub_store

BEIJING_TZ = timezone(timedelta(hours=8))

DAY_ROUTINE_KEYWORDS = (
    "day open",
    "day close",
    "早盘",
    "晚盘",
    "每日交接",
    "今日工作意图",
    "今日意图",
    "每日自动接续",
    "daily brief",
)


def is_day_routine_session(conv: dict[str, Any]) -> bool:
    """Detect whether a conversation is an automated Day Open / Day Close routine session."""
    title = str(conv.get("title") or "").lower()
    summary = str(conv.get("summary") or "").lower()
    origin = str(conv.get("origin_topic") or "").lower()
    tags = [str(t).lower() for t in (conv.get("tags") or [])]
    hay = f"{title} {summary} {origin} {' '.join(tags)}"
    return any(kw in hay for kw in DAY_ROUTINE_KEYWORDS)


def _workspace_paths() -> tuple[Path, Path, Path]:
    cfg = hub_store.load_config()
    ws = Path(cfg["profile"].get("workspace_root", "")).expanduser()
    focus_dir = ws / cfg["profile"].get("focus_dir", "00_专注区")
    handover_dir = focus_dir / "每日交接"
    return ws, focus_dir, handover_dir


def _extract_bullets(text: str, limit: int = 8) -> list[str]:
    out: list[str] = []
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        m = re.match(r"^[-*]\s*(?:\[\s\]\s*)?(.+)$", s)
        if not m:
            continue
        item = re.sub(r"\*\*([^*]+)\*\*", r"\1", m.group(1)).strip()
        item = re.sub(r"`([^`]+)`", r"\1", item)
        if len(item) >= 4 and not item.startswith("---"):
            out.append(item[:110])
            if len(out) >= limit:
                break
    return out


def logical_date_str(dt: datetime | None = None) -> str:
    """Logical work day boundary at 06:00 Beijing time."""
    cur = dt or datetime.now(BEIJING_TZ)
    return (cur - timedelta(hours=6)).strftime("%Y-%m-%d")


def _no_proxy_opener():
    return urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _read_tiny_inbox_api() -> dict[str, Any] | None:
    p = Path.home() / ".agent-inbox/api.json"
    if not p.exists():
        return None
    try:
        info = json.loads(p.read_text(encoding="utf-8"))
        if info.get("port") and info.get("token"):
            return info
    except Exception:
        pass
    return None


def fetch_tiny_inbox_todos() -> list[dict[str, Any]]:
    """Read live todos from local Tiny Inbox API (non-blocking, empty list if offline)."""
    info = _read_tiny_inbox_api()
    if not info:
        return []
    try:
        req = urllib.request.Request(
            f"http://127.0.0.1:{info['port']}/api/today?period=week",
            headers={"X-Inbox-Token": str(info["token"])},
        )
        data = json.loads(_no_proxy_opener().open(req, timeout=4).read())
        out: list[dict[str, Any]] = []
        for t in data.get("todos") or []:
            uid = str(t.get("uid") or "")
            title = str(t.get("title") or t.get("task") or t.get("text") or "").strip()
            if not uid or not title:
                continue
            sender = str(t.get("sender") or "")
            thread = str(t.get("thread_title") or "")
            ctx_parts = [x for x in (thread, sender) if x]
            out.append(
                {
                    "uid": uid,
                    "title": title[:120],
                    "context": "收件箱 · " + " · ".join(ctx_parts) if ctx_parts else "来源：收件箱",
                    "done": bool(t.get("done")),
                    "source": "tiny-inbox",
                }
            )
        return out
    except Exception:
        return []


def toggle_tiny_inbox_todo(uid: str, done: bool) -> dict[str, Any]:
    """Sync todo done state back to local Tiny Inbox API."""
    info = _read_tiny_inbox_api()
    if not info:
        return {"ok": False, "error": "未检测到运行中的 Tiny Inbox"}
    try:
        req = urllib.request.Request(
            f"http://127.0.0.1:{info['port']}/api/todos/done",
            data=json.dumps({"uids": [uid], "done": bool(done)}).encode("utf-8"),
            headers={"X-Inbox-Token": str(info["token"]), "Content-Type": "application/json"},
            method="POST",
        )
        res = json.loads(_no_proxy_opener().open(req, timeout=5).read())
        return {"ok": bool(res.get("ok", True)), "result": res}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def _scan_handoffs() -> list[dict[str, str]]:
    """Scan recent handoff / 交接 files in 00_专注区 for items meant for today."""
    _, focus_dir, handover_dir = _workspace_paths()
    items: list[dict[str, str]] = []
    seen: set[str] = set()
    cutoff = time.time() - 5 * 86400

    candidates: list[Path] = []
    if focus_dir.exists():
        for p in focus_dir.glob("*.md"):
            if p.stat().st_mtime >= cutoff and any(
                k in p.name.lower() for k in ("handoff", "交接", "待讨论", "待办", "备忘")
            ):
                candidates.append(p)
    if handover_dir.exists():
        candidates.extend(
            sorted(handover_dir.glob("*.md"), key=lambda x: x.stat().st_mtime, reverse=True)[:2]
        )

    for fp in candidates:
        try:
            text = fp.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        for line in text.splitlines():
            s = line.strip()
            if not s or not re.match(r"^[-*]\s+", s):
                continue
            cleaned = re.sub(r"^[-*]\s*(?:\[\s\]\s*)?", "", s)
            cleaned = re.sub(r"\*\*([^*]+)\*\*", r"\1", cleaned)
            cleaned = re.sub(r"`([^`]+)`", r"\1", cleaned).strip()
            if len(cleaned) < 5 or cleaned in seen:
                continue
            if any(kw in cleaned.lower() for kw in ("handoff", "今天", "今日", "明天", "待", "确认", "交接", "推进", "跟进")):
                seen.add(cleaned)
                items.append({"title": cleaned[:100], "source": fp.name})
                if len(items) >= 6:
                    return items
    return items


def _scan_yesterday_sessions() -> list[dict[str, Any]]:
    """Find non-routine sessions from yesterday (or last 36h) that likely still need follow-up."""
    today_d = logical_date_str()
    yest_d = logical_date_str(datetime.now(BEIJING_TZ) - timedelta(days=1))
    scanned = _scan_local_transcripts(days=3)
    out: list[dict[str, Any]] = []
    for s in scanned:
        if s["is_routine"]:
            continue
        if s["date"] in (yest_d, today_d) and s["turns"] >= 2:
            out.append(
                {
                    "id": s["id"],
                    "date": s["date"],
                    "project": s["project"],
                    "origin": s["origin"],
                    "latest": s["latest"],
                    "turns": s["turns"],
                }
            )
            if len(out) >= 5:
                break
    return out


def build_today_brief() -> dict[str, Any]:
    """Build a human-friendly morning/daily launch brief with Tiny Inbox todos, handoffs, and carryover sessions."""
    ws, focus_dir, handover_dir = _workspace_paths()
    latest_open: dict[str, Any] | None = None
    latest_close: dict[str, Any] | None = None

    if handover_dir.exists():
        files = sorted(handover_dir.glob("*.md"), key=lambda p: p.stat().st_mtime, reverse=True)
        for fp in files:
            name = fp.name
            content = fp.read_text(encoding="utf-8", errors="ignore")
            mtime = datetime.fromtimestamp(fp.stat().st_mtime, BEIJING_TZ).strftime("%m-%d %H:%M")
            entry = {
                "file": name,
                "path": str(fp),
                "updated_at": mtime,
                "highlights": _extract_bullets(content, 5),
                "preview": hub_store._clean_snippet(content, 200),
            }
            if ("open" in name.lower() or "早盘" in name) and latest_open is None:
                latest_open = entry
            elif ("close" in name.lower() or "晚盘" in name) and latest_close is None:
                latest_close = entry
            if latest_open and latest_close:
                break

    sync_res = sync_carryovers_deep()
    carryovers = hub_store.list_carryovers(include_done=True)
    inbox_todos = fetch_tiny_inbox_todos()
    handoffs = _scan_handoffs()
    recent_sessions = _scan_yesterday_sessions()

    open_local = [c for c in carryovers if not c.get("done")]
    open_inbox = [t for t in inbox_todos if not t.get("done")]

    # Build plain-spoken human summary lines
    summary_lines: list[str] = []
    if recent_sessions:
        tops = "、".join(f"「{s['origin'][:14]}」" for s in recent_sessions[:2])
        summary_lines.append(f"最近还有 {len(recent_sessions)} 个在推进中的对话，主要围绕 {tops}。")
    else:
        summary_lines.append("昨天没有积压未收尾的对话，今天可以轻装起步。")

    if handoffs:
        summary_lines.append(f"有 {len(handoffs)} 条交接（Handoff）提醒今天跟进，重点是「{handoffs[0]['title'][:24]}」。")

    if open_inbox or open_local:
        parts = []
        if open_inbox:
            parts.append(f"收件箱待办 {len(open_inbox)} 条")
        if open_local:
            parts.append(f"工作间待办 {len(open_local)} 条")
        summary_lines.append(f"当前待办共 {len(open_inbox) + len(open_local)} 条（{' + '.join(parts)}），勾选收件箱待办会双向同步。")
    else:
        summary_lines.append("收件箱和工作间目前都没有未完成待办。")

    return {
        "date": logical_date_str(),
        "summary_lines": summary_lines,
        "inbox_todos": inbox_todos,
        "handoffs": handoffs,
        "recent_sessions": recent_sessions,
        "latest_open": latest_open,
        "latest_close": latest_close,
        "carryovers": carryovers,
        "sync": sync_res,
        "counts": hub_store.get_counts(),
    }


def sync_carryovers_deep() -> dict[str, Any]:
    """Sync unchecked tasks from 00_专注区/每日交接/, _本周.md, and inbox-todos.md."""
    hub_store.init_db()
    _, focus_dir, handover_dir = _workspace_paths()
    candidates: list[Path] = []

    if handover_dir.exists():
        latest_handovers = sorted(
            handover_dir.glob("*.md"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )[:2]
        candidates.extend(latest_handovers)

    # inbox-todos.md 由 Tiny Inbox API 实时直连，不再重复导入本地待办表
    week_file = focus_dir / "_本周.md"
    if week_file.exists():
        candidates.append(week_file)

    existing_titles: set[str] = set()
    with hub_store.connect() as conn:
        for r in conn.execute("SELECT title FROM carryovers").fetchall():
            existing_titles.add(r["title"].strip())

    imported = 0
    scanned: list[str] = []
    checkbox_re = re.compile(r"^\s*[-*]\s*\[\s\]\s+(.+?)\s*$")
    for fp in candidates:
        scanned.append(fp.name)
        try:
            lines = fp.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            continue
        section = ""
        for line in lines:
            if line.startswith("#"):
                section = line.lstrip("#").strip()
                continue
            m = checkbox_re.match(line)
            if not m:
                continue
            item = re.sub(r"\*\*([^*]+)\*\*", r"\1", m.group(1)).strip()
            item = re.sub(r"`([^`]+)`", r"\1", item)
            title = item[:120].strip()
            if len(title) < 3 or title in existing_titles:
                continue
            hub_store.add_carryover(
                title=title,
                context=f"来源：{fp.name}" + (f" · {section}" if section else ""),
                source_file=fp.name,
            )
            existing_titles.add(title)
            imported += 1
            if imported >= 12:
                break
        if imported >= 12:
            break
    return {"imported": imported, "scanned": scanned}


def trigger_collector(mode: str = "open") -> dict[str, Any]:
    """Run workspace daily_brief_collector.py to refresh Day Open / Day Close files."""
    ws, _, _ = _workspace_paths()
    script = ws / "06_Agents/Harness产品经理/scripts/daily_brief_collector.py"
    if not script.exists():
        return {"ok": False, "error": f"未找到采集脚本：{script}"}
    m = "close" if mode == "close" else "open"
    try:
        proc = subprocess.run(
            [sys.executable, str(script), "--mode", m],
            cwd=str(ws),
            capture_output=True,
            text=True,
            timeout=50,
        )
        return {
            "ok": proc.returncode == 0,
            "mode": m,
            "stdout": (proc.stdout or "")[-400:],
            "stderr": (proc.stderr or "")[-300:],
        }
    except Exception as e:
        return {"ok": False, "error": str(e)}


# ───────── Multi-period Session Insights (3d / 7d / 30d / all) ─────────


def _period_days(period: str) -> int | None:
    return {"3d": 3, "7d": 7, "30d": 30, "all": None}.get(period, 7)


def _period_label(period: str) -> str:
    return {"3d": "近 3 天", "7d": "近一周", "30d": "近一个月", "all": "全部历史"}.get(period, "近一周")


def _scan_local_transcripts(days: int | None) -> list[dict[str, Any]]:
    """Scan local Antigravity brain transcripts within the given lookback window."""
    brain_root = Path.home() / ".gemini/antigravity/brain"
    if not brain_root.exists():
        return []
    cutoff = (time.time() - days * 86400) if days else 0.0
    sessions: list[dict[str, Any]] = []
    for tpath in brain_root.glob("*/.system_generated/logs/transcript.jsonl"):
        try:
            st = tpath.stat()
        except OSError:
            continue
        if cutoff and st.st_mtime < cutoff:
            continue
        cid = tpath.parent.parent.parent.name
        turns = hub_store._extract_user_turns(cid)
        if not turns:
            continue
        origin = hub_store._clean_snippet(turns[0]["text"], 48)
        latest = hub_store._clean_snippet(turns[-1]["text"], 48)
        proj = hub_store._guess_project(f"{origin} {latest}") or "未分类"
        dt = datetime.fromtimestamp(st.st_mtime, BEIJING_TZ)
        # Detect friction / correction keywords
        full_user_text = " ".join(t["text"] for t in turns)
        friction_hits = [
            kw
            for kw in ("报错", "bug", "太像AI", "说人话", "别放顶层", "不对", "失败", "没生效", "不见了", "看不到", "太长", "重来")
            if kw.lower() in full_user_text.lower()
        ]
        sessions.append(
            {
                "id": cid,
                "date": logical_date_str(dt),
                "hour": dt.hour,
                "turns": len(turns),
                "project": proj,
                "origin": origin,
                "latest": latest,
                "drifted": len(turns) >= 4 and origin[:10] != latest[:10],
                "is_routine": any(kw in origin.lower() for kw in DAY_ROUTINE_KEYWORDS),
                "friction_hits": friction_hits,
            }
        )
    sessions.sort(key=lambda x: (x["date"], x["hour"]), reverse=True)
    return sessions


def _cache_file() -> Path:
    return hub_store.data_dir() / "insights_cache.json"


def _load_insights_cache() -> dict[str, Any]:
    p = _cache_file()
    if not p.exists():
        return {}
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _save_insights_cache(cache: dict[str, Any]) -> None:
    p = _cache_file()
    p.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def generate_insights(period: str = "7d", force: bool = False) -> dict[str, Any]:
    """Compute stats + LLM-distilled personal session advice and Harness system iteration candidates."""
    period = period if period in ("3d", "7d", "30d", "all") else "7d"
    cache = _load_insights_cache()
    cached = cache.get(period)
    if cached and not force and (time.time() - float(cached.get("generated_ts", 0))) < 3600:
        return cached

    days = _period_days(period)
    scanned = _scan_local_transcripts(days)
    total = len(scanned)
    routine_count = sum(1 for s in scanned if s["is_routine"])
    work_sessions = [s for s in scanned if not s["is_routine"]]
    active_days = len({s["date"] for s in scanned})
    avg_turns = round(sum(s["turns"] for s in work_sessions) / len(work_sessions), 1) if work_sessions else 0.0
    drifted_sessions = [s for s in work_sessions if s["drifted"]]
    friction_sessions = [s for s in work_sessions if s["friction_hits"]]
    proj_counter = Counter(s["project"] for s in work_sessions)
    hour_counter = Counter(s["hour"] for s in work_sessions)
    peak_hour = f"{hour_counter.most_common(1)[0][0]:02d}:00" if hour_counter else "—"

    stats = {
        "period": period,
        "period_label": _period_label(period),
        "total_sessions": total,
        "work_sessions": len(work_sessions),
        "routine_sessions": routine_count,
        "active_days": active_days,
        "avg_turns": avg_turns,
        "drifted_count": len(drifted_sessions),
        "friction_count": len(friction_sessions),
        "peak_hour": peak_hour,
        "top_projects": [{"name": k, "count": v} for k, v in proj_counter.most_common(5)],
    }

    # Prepare structured fallback insights
    session_tips: list[dict[str, str]] = []
    system_ideas: list[dict[str, str]] = []

    if routine_count >= 2:
        session_tips.append(
            {
                "title": "把早晚盘交接统一收束进「今日启动」",
                "detail": f"{_period_label(period)}共产生了 {routine_count} 个零散的 Day Open / Day Close 对话，建议在「今日启动」页一键收束并归档，保持左侧对话区只留主线任务。",
            }
        )
    if len(drifted_sessions) >= 2:
        sample = "、".join(f"「{s['origin'][:14]}」" for s in drifted_sessions[:2])
        session_tips.append(
            {
                "title": "长对话出现跨话题延展，适时拆窗更省上下文",
                "detail": f"检测到 {len(drifted_sessions)} 个多轮会话（如 {sample}）话题发生明显延展，遇到新分支时可直接先存一条进右侧思维行囊，再一键开新会话。",
            }
        )
    if not session_tips:
        session_tips.append(
            {
                "title": "会话节奏整体集中",
                "detail": f"{_period_label(period)}共有 {len(work_sessions)} 个业务会话、平均 {avg_turns} 轮，活跃高峰在 {peak_hour} 附近。",
            }
        )

    if friction_sessions:
        kw_counter = Counter(kw for s in friction_sessions for kw in s["friction_hits"])
        top_kws = " / ".join(k for k, _ in kw_counter.most_common(3))
        ev = "；".join(f"{s['date']} {s['origin'][:18]}" for s in friction_sessions[:3])
        system_ideas.append(
            {
                "title": f"排查高频摩擦点（{top_kws}）",
                "detail": f"{_period_label(period)}有 {len(friction_sessions)} 个会话出现纠偏或报错信号，建议针对反复踩坑的环节补齐自动化检查或默认规则。",
                "evidence": ev,
                "category": "定时与自动化断联" if "报错" in top_kws or "bug" in top_kws else "入口与规则膨胀",
            }
        )

    # Try lightweight LLM to enrich advice & system iteration ideas when there is enough data
    used_llm = False
    if work_sessions:
        agy_bin = shutil.which("agy") or str(Path.home() / ".local/bin/agy")
        if Path(agy_bin).exists():
            sample_lines = []
            for s in work_sessions[:18]:
                f_note = f" [摩擦:{','.join(s['friction_hits'])}]" if s["friction_hits"] else ""
                sample_lines.append(
                    f"- {s['date']} ({s['project']}, {s['turns']}轮){f_note}: 起点={s['origin']} -> 走向={s['latest']}"
                )
            notes = hub_store.list_notes(status="active")[:8]
            note_lines = [f"- {n['content'][:50]}" for n in notes]
            prompt = (
                f"你是个人 AI 工作系统的 Harness 产品经理。请根据用户在「{_period_label(period)}」的真实会话记录与便签，"
                "输出严格的 JSON（不要 Markdown 代码块，不要任何前后说明），格式如下：\n"
                '{"session_tips":[{"title":"12字内标题","detail":"2句话内的具体协作建议"}],'
                '"system_ideas":[{"title":"14字内标题","detail":"2句话内的系统迭代方向","evidence":"涉及的日期或话题","category":"外部新玩法引入"}]}\n'
                "要求：说人话、直接给具体事实和可执行建议，session_tips 给 2-3 条，system_ideas 给 1-3 条。\n\n"
                f"统计：业务会话 {len(work_sessions)} 个，早晚盘 {routine_count} 个，平均 {avg_turns} 轮，漂移 {len(drifted_sessions)} 个。\n"
                "近期会话：\n" + "\n".join(sample_lines) + "\n"
                + ("近期便签：\n" + "\n".join(note_lines) if note_lines else "")
            )
            try:
                proc = subprocess.run(
                    [
                        agy_bin,
                        "--model",
                        "gemini-4-hydrogen-low",
                        "--disable-slash-commands",
                        "--print-timeout",
                        "28s",
                        "--output-format",
                        "text",
                        "-p",
                        prompt,
                    ],
                    capture_output=True,
                    text=True,
                    timeout=32,
                )
                if proc.returncode == 0 and proc.stdout:
                    raw = proc.stdout.strip()
                    i1, i2 = raw.find("{"), raw.rfind("}")
                    if i1 >= 0 and i2 > i1:
                        parsed = json.loads(raw[i1 : i2 + 1])
                        if isinstance(parsed.get("session_tips"), list) and parsed["session_tips"]:
                            session_tips = parsed["session_tips"][:3]
                            used_llm = True
                        if isinstance(parsed.get("system_ideas"), list) and parsed["system_ideas"]:
                            system_ideas = parsed["system_ideas"][:3]
                            used_llm = True
            except Exception:
                pass

    result = {
        "ok": True,
        "period": period,
        "generated_ts": int(time.time()),
        "generated_at": datetime.now(BEIJING_TZ).strftime("%m-%d %H:%M"),
        "used_llm": used_llm,
        "stats": stats,
        "session_tips": session_tips,
        "system_ideas": system_ideas,
    }
    cache[period] = result
    _save_insights_cache(cache)
    return result


# ───────── Push System Iteration Idea -> 02_Harness改进看板 ─────────


def push_idea_to_harness_board(title: str, detail: str, evidence: str = "", category: str = "外部新玩法引入") -> dict[str, Any]:
    """Create a new issue directly in Feishu 02_Harness改进看板 and append to local CSV mirror."""
    t = (title or "").strip()
    if not t:
        return {"ok": False, "error": "标题不能为空"}

    ws, _, _ = _workspace_paths()
    csv_path = ws / "06_Agents/_机制/双轨看板/02_Harness改进看板.csv"

    # Compute next H-xxx ID from local CSV
    max_num = 23
    if csv_path.exists():
        try:
            with csv_path.open("r", encoding="utf-8", errors="ignore") as f:
                for row in csv.DictReader(f):
                    m = re.match(r"H-(\d+)", str(row.get("Issue编号") or ""))
                    if m:
                        max_num = max(max_num, int(m.group(1)))
        except Exception:
            pass
    issue_code = f"H-{max_num + 1:03d}"

    # Write to Feishu Bitable via tenant_access_token
    feishu_cfg_p = Path.home() / ".agents/skills/feishu-assistant/scripts/config.json"
    record_id = ""
    feishu_err = ""
    if feishu_cfg_p.exists():
        try:
            fcfg = json.loads(feishu_cfg_p.read_text(encoding="utf-8"))
            req = urllib.request.Request(
                "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal",
                data=json.dumps({"app_id": fcfg["app_id"], "app_secret": fcfg["app_secret"]}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
            )
            token = json.loads(urllib.request.urlopen(req, timeout=10).read())["tenant_access_token"]
            fields = {
                "Issue编号": issue_code,
                "标题": t[:40],
                "状态": "待处理",
                "严重度": "P2 体验优化",
                "问题类型": category or "外部新玩法引入",
                "问题来源": "系统体检发现",
                "关联项目": "2026工作间全局 / 任务总管洞察",
                "复现语句与现象": f"{detail}" + (f"\n依据会话：{evidence}" if evidence else ""),
                "预计改动位置": "待 Harness 产品经理评估",
                "新开窗口实测结果": "由任务总管周期洞察一键转入，待排期。",
            }
            req2 = urllib.request.Request(
                "https://open.feishu.cn/open-apis/bitable/v1/apps/NtZabOmiTaoePBs4xjVc2g22n2c/tables/tblPjG9GArGZKQZx/records",
                data=json.dumps({"fields": fields}, ensure_ascii=False).encode("utf-8"),
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                method="POST",
            )
            resp2 = json.loads(urllib.request.urlopen(req2, timeout=10).read())
            record_id = str(resp2.get("data", {}).get("record", {}).get("record_id") or "")
        except Exception as e:
            feishu_err = str(e)

    # Also append to local CSV mirror so local views stay immediately consistent
    if csv_path.exists():
        try:
            with csv_path.open("a", encoding="utf-8", newline="") as f:
                writer = csv.writer(f)
                writer.writerow(
                    [
                        record_id or f"local_{int(time.time())}",
                        issue_code,
                        t[:40],
                        "待处理",
                        "P2 体验优化",
                        category or "外部新玩法引入",
                        "系统体检发现",
                        "2026工作间全局 / 任务总管洞察",
                        f"{detail}" + (f"（依据：{evidence}）" if evidence else ""),
                        "待 Harness 产品经理评估",
                        "由任务总管周期洞察一键转入，待排期。",
                    ]
                )
        except Exception:
            pass

    return {
        "ok": True,
        "issue_code": issue_code,
        "record_id": record_id,
        "feishu_synced": bool(record_id),
        "feishu_err": feishu_err,
    }
