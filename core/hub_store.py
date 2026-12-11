#!/usr/bin/env python3
"""SQLite storage, transcript analyzer, and workspace carryover reader for Daily Session Hub."""

from __future__ import annotations

import json
import os
import re
import sqlite3
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

BEIJING_TZ = timezone(timedelta(hours=8))

DEFAULT_CONFIG: dict[str, Any] = {
    "profile": {
        "owner_name": "小七",
        "assistant_name": "铁梅",
        "workspace_root": str(
            Path.home() / "Library/Mobile Documents/com~apple~CloudDocs/2026工作间"
        ),
        "focus_dir": "00_专注区",
        "plugin_label": "任务管理",
        "session_tab_label": "任务管理",
    },
    "server": {
        "port": 18766,
    },
}


def data_dir() -> Path:
    env = os.environ.get("SESSION_HUB_DATA_DIR", "").strip()
    p = Path(env).expanduser() if env else (Path.home() / ".session-hub")
    p.mkdir(parents=True, exist_ok=True)
    try:
        p.chmod(0o700)
    except OSError:
        pass
    return p


def config_path() -> Path:
    return data_dir() / "config.json"


def db_path() -> Path:
    return data_dir() / "hub.db"


def api_info_path() -> Path:
    return data_dir() / "api.json"


def load_config() -> dict[str, Any]:
    p = config_path()
    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    if p.exists():
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                for k, v in raw.items():
                    if isinstance(v, dict) and isinstance(cfg.get(k), dict):
                        cfg[k].update(v)
                    else:
                        cfg[k] = v
        except Exception:
            pass
    return cfg


def init_config() -> Path:
    p = config_path()
    if not p.exists():
        p.write_text(
            json.dumps(DEFAULT_CONFIG, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        try:
            p.chmod(0o600)
        except OSError:
            pass
    return p


def now_ts() -> int:
    return int(time.time())


def today_start_ts() -> int:
    """Logical day boundary at 06:00 Beijing time (00:00-05:59 still counts as previous day)."""
    now = datetime.now(BEIJING_TZ)
    logical = now - timedelta(hours=6)
    start = logical.replace(hour=6, minute=0, second=0, microsecond=0)
    return int(start.timestamp())


_DB_READY_PATH: str = ""


@contextmanager
def connect():
    conn = sqlite3.connect(str(db_path()), timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    global _DB_READY_PATH
    cur = str(db_path())
    if _DB_READY_PATH == cur and Path(cur).exists():
        return
    with connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                content TEXT NOT NULL,
                tag TEXT NOT NULL DEFAULT '',
                pinned INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'active',
                linked_conversation_id TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL DEFAULT 'ui',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS session_meta (
                conversation_id TEXT PRIMARY KEY,
                project_label TEXT NOT NULL DEFAULT '',
                origin_topic TEXT NOT NULL DEFAULT '',
                current_direction TEXT NOT NULL DEFAULT '',
                suggested_title TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS carryovers (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                context TEXT NOT NULL DEFAULT '',
                source_file TEXT NOT NULL DEFAULT '',
                done INTEGER NOT NULL DEFAULT 0,
                linked_conversation_id TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            """
        )
    _DB_READY_PATH = cur


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {k: row[k] for k in row.keys()}


# ───────── Notes (思维行囊便签) ─────────


def list_notes(
    status: str = "active",
    q: str = "",
    tag: str = "",
    today_only: bool = False,
) -> list[dict[str, Any]]:
    init_db()
    clauses: list[str] = []
    params: list[Any] = []
    if status and status != "all":
        clauses.append("status = ?")
        params.append(status)
    if tag:
        clauses.append("tag = ?")
        params.append(tag)
    if q:
        clauses.append("(content LIKE ? OR tag LIKE ?)")
        like = f"%{q}%"
        params.extend([like, like])
    if today_only:
        clauses.append("created_at >= ?")
        params.append(today_start_ts())
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    sql = f"SELECT * FROM notes {where} ORDER BY pinned DESC, updated_at DESC, created_at DESC"
    with connect() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [_row_to_dict(r) for r in rows]


def add_note(
    content: str,
    tag: str = "",
    pinned: bool = False,
    source: str = "ui",
) -> dict[str, Any]:
    init_db()
    text = (content or "").strip()
    if not text:
        raise ValueError("便签内容不能为空")
    nid = f"n_{uuid.uuid4().hex[:10]}"
    ts = now_ts()
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO notes (id, content, tag, pinned, status, linked_conversation_id, source, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'active', '', ?, ?, ?)
            """,
            (nid, text, (tag or "").strip()[:24], 1 if pinned else 0, source, ts, ts),
        )
        row = conn.execute("SELECT * FROM notes WHERE id = ?", (nid,)).fetchone()
    return _row_to_dict(row)


def update_note(nid: str, patch: dict[str, Any]) -> dict[str, Any] | None:
    init_db()
    allowed = {"content", "tag", "pinned", "status", "linked_conversation_id"}
    sets: list[str] = []
    params: list[Any] = []
    for k, v in patch.items():
        if k not in allowed:
            continue
        if k == "pinned":
            sets.append("pinned = ?")
            params.append(1 if v else 0)
        elif k == "status":
            if v in ("active", "archived"):
                sets.append("status = ?")
                params.append(v)
        elif k == "content":
            val = str(v).strip()
            if val:
                sets.append("content = ?")
                params.append(val)
        elif k == "tag":
            sets.append("tag = ?")
            params.append(str(v).strip()[:24])
        elif k == "linked_conversation_id":
            sets.append("linked_conversation_id = ?")
            params.append(str(v).strip())
    if not sets:
        with connect() as conn:
            row = conn.execute("SELECT * FROM notes WHERE id = ?", (nid,)).fetchone()
            return _row_to_dict(row) if row else None
    sets.append("updated_at = ?")
    params.append(now_ts())
    params.append(nid)
    with connect() as conn:
        conn.execute(f"UPDATE notes SET {', '.join(sets)} WHERE id = ?", params)
        row = conn.execute("SELECT * FROM notes WHERE id = ?", (nid,)).fetchone()
    return _row_to_dict(row) if row else None


def delete_note(nid: str) -> bool:
    init_db()
    with connect() as conn:
        cur = conn.execute("DELETE FROM notes WHERE id = ?", (nid,))
        return cur.rowcount > 0


# ───────── Carryovers (今日接续 / Day Open 遗留项) ─────────


def list_carryovers(include_done: bool = True) -> list[dict[str, Any]]:
    init_db()
    where = "" if include_done else "WHERE done = 0"
    with connect() as conn:
        rows = conn.execute(
            f"SELECT * FROM carryovers {where} ORDER BY done ASC, updated_at DESC"
        ).fetchall()
    return [_row_to_dict(r) for r in rows]


def add_carryover(
    title: str,
    context: str = "",
    source_file: str = "",
) -> dict[str, Any]:
    init_db()
    t = (title or "").strip()
    if not t:
        raise ValueError("遗留事项标题不能为空")
    cid = f"c_{uuid.uuid4().hex[:10]}"
    ts = now_ts()
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO carryovers (id, title, context, source_file, done, linked_conversation_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, 0, '', ?, ?)
            """,
            (cid, t, (context or "").strip(), (source_file or "").strip(), ts, ts),
        )
        row = conn.execute("SELECT * FROM carryovers WHERE id = ?", (cid,)).fetchone()
    return _row_to_dict(row)


def update_carryover(cid: str, patch: dict[str, Any]) -> dict[str, Any] | None:
    init_db()
    sets: list[str] = []
    params: list[Any] = []
    if "done" in patch:
        sets.append("done = ?")
        params.append(1 if patch["done"] else 0)
    if "title" in patch and str(patch["title"]).strip():
        sets.append("title = ?")
        params.append(str(patch["title"]).strip())
    if "context" in patch:
        sets.append("context = ?")
        params.append(str(patch["context"]).strip())
    if "linked_conversation_id" in patch:
        sets.append("linked_conversation_id = ?")
        params.append(str(patch["linked_conversation_id"]).strip())
    if not sets:
        with connect() as conn:
            row = conn.execute("SELECT * FROM carryovers WHERE id = ?", (cid,)).fetchone()
            return _row_to_dict(row) if row else None
    sets.append("updated_at = ?")
    params.append(now_ts())
    params.append(cid)
    with connect() as conn:
        conn.execute(f"UPDATE carryovers SET {', '.join(sets)} WHERE id = ?", params)
        row = conn.execute("SELECT * FROM carryovers WHERE id = ?", (cid,)).fetchone()
    return _row_to_dict(row) if row else None


def delete_carryover(cid: str) -> bool:
    init_db()
    with connect() as conn:
        cur = conn.execute("DELETE FROM carryovers WHERE id = ?", (cid,))
        return cur.rowcount > 0


def sync_carryovers_from_workspace() -> dict[str, Any]:
    """Read unchecked checklist items from recent Day Open/Close or _本周.md (read-only)."""
    init_db()
    cfg = load_config()
    ws = Path(cfg["profile"].get("workspace_root", "")).expanduser()
    focus_dir = ws / cfg["profile"].get("focus_dir", "00_专注区")
    if not focus_dir.exists():
        return {"imported": 0, "scanned": []}

    candidates: list[Path] = []
    week_file = focus_dir / "_本周.md"
    if week_file.exists():
        candidates.append(week_file)

    # Pick latest 2 handover markdown files (早盘 / 晚盘 / 交接 / inbox-todos)
    md_files = sorted(
        [
            p
            for p in focus_dir.glob("*.md")
            if p.name != "_本周.md"
            and any(k in p.name for k in ("早盘", "晚盘", "交接", "inbox-todos", "遗留"))
        ],
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )[:2]
    candidates.extend(md_files)

    existing_titles: set[str] = set()
    with connect() as conn:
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
            if len(item) < 3 or item in existing_titles:
                continue
            add_carryover(
                title=item[:120],
                context=f"来源：{fp.name}" + (f" · {section}" if section else ""),
                source_file=fp.name,
            )
            existing_titles.add(item)
            imported += 1
            if imported >= 12:
                break
        if imported >= 12:
            break
    return {"imported": imported, "scanned": scanned}


# ───────── Session Meta & Transcript Drift Inspection ─────────


def _clean_snippet(text: str, max_len: int = 44) -> str:
    s = str(text or "")
    s = re.sub(r"<ADDITIONAL_METADATA>[\s\S]*?</ADDITIONAL_METADATA>", "", s)
    s = re.sub(r"<USER_SETTINGS_CHANGE>[\s\S]*?</USER_SETTINGS_CHANGE>", "", s)
    s = re.sub(r"<SYSTEM_MESSAGE>[\s\S]*?</SYSTEM_MESSAGE>", "", s)
    s = re.sub(r"The current local time is:[^\n]*", "", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) > max_len:
        return s[: max_len - 1].rstrip() + "…"
    return s


def _guess_project(text: str) -> str:
    rules = [
        ("瑞幸", "瑞幸项目"),
        ("执素", "执素"),
        ("College", "College教学"),
        ("课件", "教学课件"),
        ("Tiny Inbox", "Tiny Inbox"),
        ("tiny-inbox", "Tiny Inbox"),
        ("思维行囊", "思维行囊"),
        ("session-hub", "思维行囊"),
        ("Harness", "Harness系统"),
        ("系统看板", "Harness系统"),
        ("飞书", "飞书协作"),
        ("铁梅", "铁梅系统"),
        ("Her", "Her产品"),
    ]
    low = text.lower()
    for kw, label in rules:
        if kw.lower() in low:
            return label
    return ""


FRICTION_KEYWORDS = ("报错", "bug", "太像AI", "说人话", "别放顶层", "不对", "失败", "没生效", "不见了", "看不到", "太长", "重来")


def _friction_hits(text: str) -> list[str]:
    """Correction / friction keywords found in one user turn (same list as hub_insights)."""
    low = text.lower()
    return [kw for kw in FRICTION_KEYWORDS if kw.lower() in low]


def _extract_user_turns(conversation_id: str) -> list[dict[str, str]]:
    """Read user turns (text + HH:MM time) from local Antigravity transcript.jsonl."""
    brain_root = Path.home() / ".gemini/antigravity/brain"
    tpath = brain_root / conversation_id / ".system_generated/logs/transcript.jsonl"
    if not tpath.exists():
        return []
    turns: list[dict[str, str]] = []
    try:
        with tpath.open("r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    obj = json.loads(line)
                except Exception:
                    continue
                role = str(obj.get("role") or obj.get("type") or "").lower()
                if role not in ("user", "human", "user_input"):
                    continue
                content = obj.get("content") or obj.get("text") or obj.get("message") or ""
                if isinstance(content, list):
                    parts = []
                    for item in content:
                        if isinstance(item, dict) and item.get("text"):
                            parts.append(str(item["text"]))
                        elif isinstance(item, str):
                            parts.append(item)
                    content = " ".join(parts)
                elif isinstance(content, dict):
                    content = str(content.get("text") or "")
                text = str(content).strip()
                if not text or text.startswith("[AGENT_INBOX_UNREAD]"):
                    continue
                # Parse optional timestamp
                raw_ts = obj.get("timestamp") or obj.get("ts") or obj.get("created_at") or ""
                hhmm = ""
                if isinstance(raw_ts, (int, float)) and raw_ts > 0:
                    sec = raw_ts / 1000 if raw_ts > 1e12 else raw_ts
                    hhmm = datetime.fromtimestamp(sec, BEIJING_TZ).strftime("%H:%M")
                elif isinstance(raw_ts, str) and raw_ts:
                    try:
                        dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00")).astimezone(BEIJING_TZ)
                        hhmm = dt.strftime("%H:%M")
                    except Exception:
                        hhmm = ""
                turns.append({"text": text, "time": hhmm})
    except OSError:
        return []
    return turns


def inspect_transcript(conversation_id: str) -> dict[str, Any]:
    """Extract origin user prompt and latest user turn from local Antigravity transcript."""
    turns = _extract_user_turns(conversation_id)
    if not turns:
        return {}
    origin = _clean_snippet(turns[0]["text"], 46)
    latest = _clean_snippet(turns[-1]["text"], 46)
    combined = f"{turns[0]['text']} {turns[-1]['text']}"
    proj = _guess_project(combined)
    suggested = _clean_snippet(turns[-1]["text"], 16).rstrip("…")
    if proj and proj not in suggested and len(suggested) <= 12:
        suggested = f"{proj}：{suggested}"
    return {
        "origin_topic": origin,
        "current_direction": latest,
        "project_label": proj,
        "suggested_title": suggested[:18],
        "turn_count": str(len(turns)),
        # [[turn_index, [keywords]], ...] so list views can mark friction turns without loading every transcript again
        "friction_turns": [[i, hits] for i, t in enumerate(turns) for hits in [_friction_hits(t["text"])] if hits],
    }


def build_session_detail(conv: dict[str, Any]) -> dict[str, Any]:
    """Build exact-title detail payload with concise overview and timeline outline."""
    enriched_list = enrich_sessions([conv])
    base = enriched_list[0] if enriched_list else {
        "id": str(conv.get("id") or ""),
        "title": "未命名会话",
        "summary": "",
        "run_state": "RUN_STATE_IDLE",
        "create_time": "",
        "update_time": "",
        "pinned": False,
        "project_label": "",
        "origin_topic": "",
        "current_direction": "",
        "suggested_title": "",
        "drifted": False,
        "turn_count": 0,
    }
    cid = base["id"]
    turns = _extract_user_turns(cid)
    n = len(turns)

    # Build concise timeline (up to 6 key nodes: 起手 -> 推进 -> 当前走向)
    timeline: list[dict[str, str]] = []
    if n == 1:
        timeline.append({"stage": "起手", "index": 0, "time": turns[0]["time"], "text": _clean_snippet(turns[0]["text"], 72)})
    elif n == 2:
        timeline.append({"stage": "起手", "index": 0, "time": turns[0]["time"], "text": _clean_snippet(turns[0]["text"], 72)})
        timeline.append({"stage": "当前走向", "index": 1, "time": turns[1]["time"], "text": _clean_snippet(turns[1]["text"], 72)})
    elif 3 <= n <= 6:
        for idx, t in enumerate(turns):
            stage = "起手" if idx == 0 else ("当前走向" if idx == n - 1 else "推进")
            timeline.append({"stage": stage, "index": idx, "time": t["time"], "text": _clean_snippet(t["text"], 72)})
    elif n > 6:
        # Pick 0, 3 evenly spaced middle turns, n-2, n-1
        indices = sorted({0, n // 4, n // 2, (3 * n) // 4, n - 2, n - 1})
        for idx in indices:
            t = turns[idx]
            stage = "起手" if idx == 0 else ("当前走向" if idx == n - 1 else "推进")
            timeline.append({"stage": stage, "index": idx, "time": t["time"], "text": _clean_snippet(t["text"], 72)})

    # Concise overview paragraph
    origin_s = base.get("origin_topic") or base.get("summary") or "暂无初始记录"
    latest_s = base.get("current_direction") or origin_s
    if n == 0:
        overview = base.get("summary") or "该会话暂无本地对话日志，可直接点击右上角进入窗口查看。"
    elif n == 1:
        overview = f"本会话共 1 轮，起手任务为「{origin_s}」。"
    else:
        proj_prefix = f"归属「{base['project_label']}」，" if base.get("project_label") else ""
        overview = f"{proj_prefix}共推进 {n} 轮。最初从「{origin_s}」切入，目前话题已推进到「{latest_s}」。"

    base["exact_title"] = base["title"]
    base["overview"] = overview
    base["timeline"] = timeline
    # Per-turn outline for themed detail views: first 38 chars of each user turn + friction keywords (capped at 120 turns)
    base["turns"] = [
        {"text": _clean_snippet(t["text"], 38), "time": t["time"], "friction": _friction_hits(t["text"])}
        for t in turns[:120]
    ]
    return base


def generate_chinese_title(conv: dict[str, Any]) -> dict[str, Any]:
    """Use local lightweight LLM (agy flash_lite) to generate a concise Chinese session title."""
    import shutil
    import subprocess

    detail = build_session_detail(conv)
    cid = detail["id"]
    cur_title = detail.get("exact_title") or detail.get("title") or ""
    timeline = detail.get("timeline") or []
    proj = detail.get("project_label") or ""

    # Build compact context for the LLM
    lines = []
    if proj:
        lines.append(f"可能关联项目：{proj}")
    if cur_title:
        lines.append(f"当前原标题：{cur_title}")
    if detail.get("summary"):
        lines.append(f"系统摘要：{detail['summary']}")
    if timeline:
        lines.append("对话脉络：")
        for node in timeline:
            lines.append(f"- [{node['stage']}] {node['text']}")
    context = "\n".join(lines).strip() or "未提供对话内容"

    prompt = (
        "请根据下面这段对话的任务起手和最新走向，起一个简短、直白的中文会话标题。\n"
        "严格要求：\n"
        "1. 6到14个汉字，不要英文标题，不要引号、书名号、序号或句号；\n"
        "2. 像人话一样直接说明在做什么事，如果话题有延展优先反映核心主线和最新走向；\n"
        "3. 只输出标题本身，不要任何解释或前缀。\n\n"
        f"{context}"
    )

    title = ""
    used_llm = False
    agy_bin = shutil.which("agy") or str(Path.home() / ".local/bin/agy")
    if Path(agy_bin).exists():
        try:
            proc = subprocess.run(
                [
                    agy_bin,
                    "--model",
                    "gemini-4-hydrogen-low",
                    "--disable-slash-commands",
                    "--print-timeout",
                    "25s",
                    "--output-format",
                    "text",
                    "-p",
                    prompt,
                ],
                capture_output=True,
                text=True,
                timeout=26,
            )
            if proc.returncode == 0 and proc.stdout:
                raw = proc.stdout.strip().splitlines()
                cand = ""
                for line in raw:
                    s = line.strip().strip("「」『』\"'《》【】*#-• ").rstrip("。.,!！?？")
                    if s and len(s) >= 2:
                        cand = s
                        break
                if cand:
                    title = cand[:18]
                    used_llm = True
        except Exception:
            pass

    if not title:
        # Clean local fallback if LLM timed out
        fallback = detail.get("suggested_title") or detail.get("current_direction") or detail.get("origin_topic") or cur_title or "日常任务对话"
        title = _clean_snippet(fallback, 16).rstrip("…")

    upsert_session_meta(cid, {"suggested_title": title})
    return {"title": title, "used_llm": used_llm}


def _extract_last_assistant_reply(conversation_id: str, max_len: int = 240) -> str:
    """Read the last assistant text message from local transcript.jsonl for handoff context."""
    brain_root = Path.home() / ".gemini/antigravity/brain"
    tpath = brain_root / conversation_id / ".system_generated/logs/transcript.jsonl"
    if not tpath.exists():
        return ""
    last_reply = ""
    try:
        with tpath.open("r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    obj = json.loads(line)
                except Exception:
                    continue
                role = str(obj.get("role") or obj.get("type") or "").lower()
                if role not in ("assistant", "model"):
                    continue
                content = obj.get("content") or obj.get("text") or obj.get("message") or ""
                if isinstance(content, list):
                    parts = []
                    for item in content:
                        if isinstance(item, dict) and item.get("text"):
                            parts.append(str(item["text"]))
                        elif isinstance(item, str):
                            parts.append(item)
                    content = " ".join(parts)
                elif isinstance(content, dict):
                    content = str(content.get("text") or "")
                text = _clean_snippet(str(content), max_len)
                if text:
                    last_reply = text
    except OSError:
        return ""
    return last_reply


def build_multi_handoff_prompt(conversations: list[dict[str, Any]], focus_note: str = "") -> dict[str, Any]:
    """Pack multiple conversations into one focused Handoff prompt with user attention steering on top."""
    sections: list[str] = []
    titles: list[str] = []

    for idx, conv in enumerate(conversations, 1):
        d = build_session_detail(conv)
        cid = d["id"]
        title = d.get("exact_title") or d.get("title") or f"会话 {idx}"
        titles.append(title)
        timeline = d.get("timeline") or []
        last_ai = _extract_last_assistant_reply(cid, 220)

        block = [f"### {idx}. {title}（ID: `{cid}`｜共 {d.get('turn_count', 0)} 轮）"]
        if d.get("project_label"):
            block.append(f"- 关联方向：{d['project_label']}")
        if timeline:
            block.append("- 关键脉络：")
            for node in timeline:
                t_str = f" ({node['time']})" if node.get("time") else ""
                block.append(f"  - [{node['stage']}]{t_str} {node['text']}")
        elif d.get("summary"):
            block.append(f"- 摘要：{d['summary']}")
        if last_ai:
            block.append(f"- 最新进展/答复：{last_ai}")
        sections.append("\n".join(block))

    focus = (focus_note or "").strip()
    header_lines = [
        "# 多会话汇总 Handoff",
        "",
    ]
    if focus:
        header_lines.extend(
            [
                "## 本次注意力聚焦要求（最高优先级，请严格围绕以下要求筛选和整合下方材料）",
                focus,
                "",
            ]
        )
    header_lines.extend(
        [
            f"以下汇总了 {len(conversations)} 个历史对话的核心脉络，请按上方聚焦方向提取真正相关的事实、结论和待办，忽略无关枝节，给出清晰的整合结果或下一步推进方案：",
            "",
            "\n\n".join(sections),
        ]
    )
    if focus:
        header_lines.extend(["", f"请再次紧扣本次目标开始处理：{focus}"])

    default_title = (
        _clean_snippet(focus, 16).rstrip("…")
        if focus
        else f"汇总：{titles[0][:10]}等{len(titles)}个会话"
    )
    return {
        "prompt": "\n".join(header_lines),
        "suggested_title": default_title,
        "count": len(conversations),
    }


def upsert_session_meta(conversation_id: str, patch: dict[str, Any]) -> dict[str, Any]:
    init_db()
    ts = now_ts()
    with connect() as conn:
        cur = conn.execute(
            "SELECT * FROM session_meta WHERE conversation_id = ?", (conversation_id,)
        ).fetchone()
        base = _row_to_dict(cur) if cur else {
            "conversation_id": conversation_id,
            "project_label": "",
            "origin_topic": "",
            "current_direction": "",
            "suggested_title": "",
            "note": "",
        }
        for k in ("project_label", "origin_topic", "current_direction", "suggested_title", "note"):
            if k in patch and patch[k] is not None:
                base[k] = str(patch[k]).strip()
        conn.execute(
            """
            INSERT INTO session_meta (conversation_id, project_label, origin_topic, current_direction, suggested_title, note, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(conversation_id) DO UPDATE SET
                project_label = excluded.project_label,
                origin_topic = excluded.origin_topic,
                current_direction = excluded.current_direction,
                suggested_title = excluded.suggested_title,
                note = excluded.note,
                updated_at = excluded.updated_at
            """,
            (
                conversation_id,
                base["project_label"],
                base["origin_topic"],
                base["current_direction"],
                base["suggested_title"],
                base["note"],
                ts,
            ),
        )
        row = conn.execute(
            "SELECT * FROM session_meta WHERE conversation_id = ?", (conversation_id,)
        ).fetchone()
    return _row_to_dict(row)


def enrich_sessions(conversations: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Attach project label, origin topic, latest direction, and drift flag to ConversationService records."""
    init_db()
    with connect() as conn:
        meta_rows = {
            r["conversation_id"]: _row_to_dict(r)
            for r in conn.execute("SELECT * FROM session_meta").fetchall()
        }

    out: list[dict[str, Any]] = []
    for conv in conversations:
        cid = str(conv.get("id") or "")
        if not cid:
            continue
        ann = conv.get("annotations") or {}
        st = conv.get("state") or {}
        md = conv.get("metadata") or {}
        title = str(ann.get("title") or st.get("summary") or "未命名会话").strip()
        meta = meta_rows.get(cid, {})
        inspected = inspect_transcript(cid)

        origin = meta.get("origin_topic") or inspected.get("origin_topic") or ""
        direction = meta.get("current_direction") or inspected.get("current_direction") or str(st.get("summary") or "")
        project = meta.get("project_label") or inspected.get("project_label") or _guess_project(f"{title} {direction}")
        suggested = meta.get("suggested_title") or inspected.get("suggested_title") or ""

        # Rough drift detection: multi-turn conversation where latest direction diverges from current title
        turn_count = int(inspected.get("turn_count") or 0)
        drifted = bool(
            turn_count >= 2
            and suggested
            and suggested not in title
            and title not in direction
        )

        out.append(
            {
                "id": cid,
                "title": title,
                "summary": str(st.get("summary") or ""),
                "run_state": str(st.get("runState") or "RUN_STATE_IDLE"),
                "create_time": str(md.get("createTime") or ""),
                "update_time": str(st.get("updateTime") or md.get("createTime") or ""),
                "pinned": bool(ann.get("pinned")),
                "starred": bool(ann.get("starred")),
                "archived": bool(ann.get("archived")),
                "tags": list(ann.get("tags") or md.get("tags") or []),
                "project_label": project,
                "origin_topic": origin,
                "current_direction": direction,
                "suggested_title": suggested,
                "drifted": drifted,
                "is_routine": any(
                    kw in f"{title} {origin} {str(st.get('summary') or '')}".lower()
                    for kw in ("day open", "day close", "早盘", "晚盘", "每日交接", "今日工作意图", "今日意图", "daily brief")
                ),
                "turn_count": turn_count,
                "friction_turns": inspected.get("friction_turns") or [],
                "note": meta.get("note", ""),
            }
        )
    return out


def get_counts() -> dict[str, int]:
    init_db()
    with connect() as conn:
        active_notes = conn.execute(
            "SELECT COUNT(*) FROM notes WHERE status = 'active'"
        ).fetchone()[0]
        pinned_notes = conn.execute(
            "SELECT COUNT(*) FROM notes WHERE status = 'active' AND pinned = 1"
        ).fetchone()[0]
        today_notes = conn.execute(
            "SELECT COUNT(*) FROM notes WHERE status = 'active' AND created_at >= ?",
            (today_start_ts(),),
        ).fetchone()[0]
        open_carryovers = conn.execute(
            "SELECT COUNT(*) FROM carryovers WHERE done = 0"
        ).fetchone()[0]
    return {
        "active_notes": int(active_notes),
        "pinned_notes": int(pinned_notes),
        "today_notes": int(today_notes),
        "open_carryovers": int(open_carryovers),
    }
