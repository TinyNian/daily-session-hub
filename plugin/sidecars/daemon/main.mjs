// Daily Session Hub Sidecar daemon:
// 1. Mounts left-sidebar "思维行囊" entry + Shadow DOM popover via CDP
// 2. Bridges notes/carryovers to local ~/.session-hub HTTP API
// 3. Connects directly to Antigravity ConversationService for List/Create/Update conversations
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cdp = require('../../src/cdp.cjs');

const API_INFO_PATH = path.join(os.homedir(), '.session-hub', 'api.json');
const POLL_MS = 2500;
const sessions = new Map();
let shuttingDown = false;
let lastCounts = null;
let sseAbort = null;

function readApiInfo() {
  try {
    const raw = JSON.parse(fs.readFileSync(API_INFO_PATH, 'utf8'));
    if (raw && raw.port && raw.token) return raw;
  } catch {}
  return null;
}

function workspaceRoot() {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.session-hub', 'config.json'), 'utf8'));
    const root = String(cfg?.profile?.workspace_root || '').replace(/^~(?=\/|$)/, os.homedir());
    if (root) return root;
  } catch {}
  return os.homedir();
}

async function callCore(method, reqPath, query = null, body = null) {
  const info = readApiInfo();
  if (!info) {
    return { ok: false, offline: true, error: '后台服务未启动，请先运行 session-hub install-launchd' };
  }
  const qs = new URLSearchParams();
  if (query && typeof query === 'object') {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const url = `http://127.0.0.1:${info.port}${reqPath}${suffix}`;
  try {
    const res = await fetch(url, {
      method,
      headers: {
        'X-Hub-Token': String(info.token),
        ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
      },
      body: method !== 'GET' && body !== null ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60000),
    });
    return await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  } catch (err) {
    return { ok: false, offline: true, error: `无法连接本地内核：${err?.message || err}` };
  }
}

async function callConversationService(methodName, payload = {}) {
  const lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!lsAddr || !csrf) {
    return { ok: false, error: '未检测到 Antigravity 语言服务环境变量' };
  }
  try {
    const res = await fetch(`http://${lsAddr}/product.v1.ConversationService/${methodName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': csrf,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: data?.message || `HTTP ${res.status}` };
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

async function listEnrichedSessions(payload = {}) {
  const res = await callConversationService('ListConversations', {
    pageSize: Number(payload.pageSize || 60),
    includeArchived: false,
  });
  if (!res.ok) return { ok: false, sessions: [], error: res.error };
  const rawList = Array.isArray(res.data?.conversations) ? res.data.conversations : [];
  const enriched = await callCore('POST', '/api/sessions/enrich', null, { conversations: rawList });
  if (enriched?.ok) return enriched;
  return { ok: true, sessions: rawList };
}

async function getSessionDetail({ conversation_id }) {
  if (!conversation_id) return { ok: false, error: '缺少会话 ID' };
  const res = await callConversationService('GetConversation', { conversationId: String(conversation_id) });
  if (!res.ok) return res;
  const conv = res.data?.conversation || res.data || { id: String(conversation_id) };
  return callCore('POST', '/api/sessions/detail', null, { conversation: conv });
}

async function renameConversation({ conversation_id, title }) {
  if (!conversation_id || !title) return { ok: false, error: '缺少会话 ID 或标题' };
  const cleanTitle = String(title).trim();
  const res = await callConversationService('UpdateConversation', {
    conversationId: String(conversation_id),
    annotations: { title: cleanTitle },
  });
  if (!res.ok) return res;
  await callCore('POST', '/api/session-meta', null, {
    conversation_id: String(conversation_id),
    suggested_title: cleanTitle,
  });
  return { ok: true };
}

async function pinConversation({ conversation_id, pinned }) {
  if (!conversation_id) return { ok: false, error: '缺少会话 ID' };
  const res = await callConversationService('UpdateConversation', {
    conversationId: String(conversation_id),
    annotations: { pinned: Boolean(pinned) },
  });
  return res.ok ? { ok: true } : res;
}

async function archiveConversation({ conversation_id, archived = true }) {
  if (!conversation_id) return { ok: false, error: '缺少会话 ID' };
  const res = await callConversationService('UpdateConversation', {
    conversationId: String(conversation_id),
    annotations: { archived: Boolean(archived) },
  });
  return res.ok ? { ok: true } : res;
}

async function createMultiHandoffSession({ conversation_ids = [], focus_note = '', title = '' }) {
  const ids = Array.isArray(conversation_ids) ? conversation_ids.filter(Boolean) : [];
  if (!ids.length) return { ok: false, error: '请至少选择一个会话' };
  const convs = [];
  for (const cid of ids) {
    const r = await callConversationService('GetConversation', { conversationId: String(cid) });
    if (r.ok && r.data) {
      convs.push(r.data.conversation || r.data);
    } else {
      convs.push({ id: String(cid) });
    }
  }
  const packed = await callCore('POST', '/api/sessions/handoff-pack', null, {
    conversations: convs,
    focus_note: String(focus_note || ''),
  });
  if (!packed?.ok || !packed.prompt) {
    return { ok: false, error: packed?.error || '生成汇总 Handoff 失败' };
  }
  const finalTitle = String(title || packed.suggested_title || '多会话汇总 Handoff').trim();
  return createAntigravityConversation({ title: finalTitle, prompt: packed.prompt });
}

async function consolidateRoutineSessions({ conversation_ids = [] }) {
  const ids = Array.isArray(conversation_ids) ? conversation_ids.filter(Boolean) : [];
  let archivedCount = 0;
  for (const cid of ids) {
    const res = await archiveConversation({ conversation_id: cid, archived: true });
    if (res?.ok) archivedCount += 1;
  }
  const brief = await callCore('GET', '/api/today-brief');
  return { ok: true, archived_count: archivedCount, brief };
}

async function autoRenameConversation({ conversation_id }) {
  if (!conversation_id) return { ok: false, error: '缺少会话 ID' };
  const getRes = await callConversationService('GetConversation', { conversationId: String(conversation_id) });
  if (!getRes.ok) return getRes;
  const conv = getRes.data?.conversation || getRes.data || { id: String(conversation_id) };
  const gen = await callCore('POST', '/api/sessions/auto-title', null, { conversation: conv });
  if (!gen?.ok || !gen.title) return { ok: false, error: gen?.error || '生成中文标题失败' };
  const upd = await renameConversation({ conversation_id, title: gen.title });
  if (!upd.ok) return upd;
  return { ok: true, title: gen.title, used_llm: Boolean(gen.used_llm) };
}

async function createAntigravityConversation({ title, prompt }) {
  const projectId = process.env.ANTIGRAVITY_PROJECT_ID || '';
  const reqBody = {
    title: String(title || '来自思维行囊的新会话').slice(0, 40),
    model: 'flash',
    tags: ['daily-session-hub'],
    prompt: [{ text: String(prompt || '') }],
  };
  if (projectId) reqBody.projectId = projectId;

  const res = await callConversationService('CreateConversation', reqBody);
  let convId = '';
  if (res.ok && res.data) {
    convId = String(res.data?.conversation?.id || res.data?.conversationId || res.data?.id || '');
  }

  // Fallback to agy CLI if LS env is missing
  if (!convId) {
    const agyBin = [path.join(os.homedir(), '.local/bin/agy'), '/usr/local/bin/agy', '/opt/homebrew/bin/agy'].find((p) => fs.existsSync(p));
    if (agyBin) {
      convId = await new Promise((resolve) => {
        execFile(
          agyBin,
          ['--project', workspaceRoot(), '--output-format', 'json', '--print-timeout', '45s', '-p', String(prompt || '')],
          { timeout: 50000, maxBuffer: 4 * 1024 * 1024 },
          (_err, stdout) => {
            const s = String(stdout || '');
            const idx = s.indexOf('{');
            if (idx >= 0) {
              try {
                const obj = JSON.parse(s.slice(idx));
                resolve(String(obj.conversation_id || ''));
                return;
              } catch {}
            }
            resolve('');
          },
        );
      });
    }
  }

  if (!convId) {
    return { ok: false, error: res.error || '无法创建新会话，请确认 Antigravity 语言服务在线' };
  }
  return { ok: true, conversation_id: convId };
}

async function handleRpc(action, payload = {}) {
  switch (action) {
    case 'health': {
      const res = await callCore('GET', '/api/health');
      if (res?.ok && res.counts) lastCounts = res.counts;
      return res;
    }
    case 'sessions_list':
      return listEnrichedSessions(payload);
    case 'session_detail':
      return getSessionDetail(payload);
    case 'session_rename':
      return renameConversation(payload);
    case 'session_pin':
      return pinConversation(payload);
    case 'session_archive':
      return archiveConversation(payload);
    case 'session_auto_rename':
      return autoRenameConversation(payload);
    case 'today_brief':
      return callCore('GET', '/api/today-brief');
    case 'today_collect':
      return callCore('POST', '/api/today-brief/collect', null, { mode: payload.mode || 'open' });
    case 'consolidate_routines':
      return consolidateRoutineSessions(payload);
    case 'insights_get':
      return callCore('GET', '/api/insights', { period: payload.period || '7d', force: payload.force ? '1' : '0' });
    case 'insight_to_issue':
      return callCore('POST', '/api/insights/to-issue', null, payload);
    case 'inbox_todo_done':
      return callCore('POST', '/api/inbox-todos/done', null, payload);
    case 'sessions_handoff_create':
      return createMultiHandoffSession(payload);
    case 'notes_list': {
      const res = await callCore('GET', '/api/notes', { status: payload.status || 'all', q: payload.q || '' });
      if (res?.ok && res.counts) lastCounts = res.counts;
      return res;
    }
    case 'note_add':
      return callCore('POST', '/api/notes', null, payload);
    case 'note_update':
      return callCore('PATCH', `/api/notes/${encodeURIComponent(String(payload.id || ''))}`, null, payload);
    case 'note_delete':
      return callCore('DELETE', `/api/notes/${encodeURIComponent(String(payload.id || ''))}`);
    case 'carryovers_list':
      return callCore('GET', '/api/carryovers', { include_done: payload.include_done ? '1' : '0' });
    case 'carryover_add':
      return callCore('POST', '/api/carryovers', null, payload);
    case 'carryover_update':
      return callCore('PATCH', `/api/carryovers/${encodeURIComponent(String(payload.id || ''))}`, null, payload);
    case 'carryovers_refresh':
      return callCore('POST', '/api/carryovers/refresh', null, {});
    case 'start_conversation':
      return createAntigravityConversation(payload);
    default:
      return { ok: false, error: `未知操作：${action}` };
  }
}

async function broadcastCounts(counts) {
  if (!counts) return;
  lastCounts = counts;
  const expr = `if (window.__dailySessionHub && typeof window.__dailySessionHub.onCounts === 'function') window.__dailySessionHub.onCounts(${JSON.stringify(counts)});`;
  for (const entry of sessions.values()) {
    try { await entry.session.evaluate(expr); } catch {}
  }
}

async function attachWindow(target) {
  const id = target.id || target.webSocketDebuggerUrl;
  if (sessions.has(id)) return;
  let session;
  try {
    session = await cdp.CdpSession.connect(target.webSocketDebuggerUrl);
  } catch {
    return;
  }
  const mainContexts = new Set();
  const entry = { session, mainContexts };
  sessions.set(id, entry);
  session.onClose = () => sessions.delete(id);

  session.on('Runtime.executionContextCreated', (p) => {
    if (p?.context?.auxData?.isDefault === true) mainContexts.add(p.context.id);
  });
  session.on('Runtime.executionContextDestroyed', (p) => {
    if (p?.executionContextId) mainContexts.delete(p.executionContextId);
  });
  session.on('Runtime.executionContextsCleared', () => mainContexts.clear());

  session.on('Runtime.bindingCalled', async (params) => {
    if (!params || params.name !== cdp.BINDING_NAME) return;
    if (mainContexts.size > 0 && !mainContexts.has(params.executionContextId)) return;
    let req;
    try { req = JSON.parse(String(params.payload || '{}')); } catch { return; }
    const result = await handleRpc(req.action, req.payload || {}).catch((err) => ({
      ok: false,
      error: String(err?.message || err),
    }));
    const cbExpr = `if (window.__dailySessionHub && typeof window.__dailySessionHub._resolve === 'function') window.__dailySessionHub._resolve(${JSON.stringify(req.id)}, ${JSON.stringify(result)});`;
    try { await session.evaluate(cbExpr); } catch {}
  });

  try {
    await session.send('Page.enable');
    await session.send('Runtime.enable');
    await session.send('Runtime.addBinding', { name: cdp.BINDING_NAME });
    if (!lastCounts) {
      const h = await callCore('GET', '/api/health');
      if (h?.ok && h.counts) lastCounts = h.counts;
    }
    const { script } = cdp.buildInjectionSource(lastCounts);
    await session.send('Page.addScriptToEvaluateOnNewDocument', { source: script });
    await session.evaluate(script);
  } catch {
    sessions.delete(id);
    session.close();
  }
}

async function ensureInjected(entry) {
  const { script, codeHash } = cdp.buildInjectionSource(lastCounts || {});
  try {
    const check = await entry.session.evaluate('window.__dailySessionHub && window.__dailySessionHub.codeHash || ""');
    const curHash = String(check?.result?.value || '');
    if (curHash === codeHash) return;
    await entry.session.send('Runtime.addBinding', { name: cdp.BINDING_NAME });
    await entry.session.evaluate(script);
  } catch {}
}

async function pollWindows() {
  if (shuttingDown) return;
  const port = cdp.readActivePort();
  if (!port) return;
  let targets = [];
  try { targets = await cdp.listWorkbenchTargets(port); } catch { return; }
  for (const t of targets) {
    const id = t.id || t.webSocketDebuggerUrl;
    if (!sessions.has(id)) {
      await attachWindow(t);
    } else {
      await ensureInjected(sessions.get(id));
    }
  }
}

async function sseLoop() {
  while (!shuttingDown) {
    const info = readApiInfo();
    if (!info) {
      await new Promise((r) => setTimeout(r, 3000));
      continue;
    }
    try {
      sseAbort = new AbortController();
      const res = await fetch(`http://127.0.0.1:${info.port}/api/events`, {
        headers: { 'X-Hub-Token': String(info.token) },
        signal: sseAbort.signal,
      });
      if (!res.ok || !res.body) throw new Error(`SSE HTTP ${res.status}`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (!shuttingDown) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) !== -1) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          for (const line of block.split('\n')) {
            if (line.startsWith('data:')) {
              try {
                const payload = JSON.parse(line.slice(5).trim());
                if (payload?.counts) await broadcastCounts(payload.counts);
              } catch {}
            }
          }
        }
      }
    } catch {
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

const pollTimer = setInterval(pollWindows, POLL_MS);
pollWindows();
sseLoop();

function shutdown() {
  shuttingDown = true;
  clearInterval(pollTimer);
  try { sseAbort?.abort(); } catch {}
  for (const entry of sessions.values()) entry.session.close();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
