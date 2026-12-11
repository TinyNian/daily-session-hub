/* Standalone Web UI adapter for Daily Session Hub */
(function () {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';

  async function api(method, path, body) {
    const res = await fetch(path, {
      method,
      headers: {
        'X-Hub-Token': token,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  }

  async function rpc(action, payload = {}) {
    switch (action) {
      case 'health':
        return api('GET', '/api/health');
      case 'notes_list':
        return api('GET', `/api/notes?status=${encodeURIComponent(payload.status || 'all')}`);
      case 'note_add':
        return api('POST', '/api/notes', payload);
      case 'note_update':
        return api('PATCH', `/api/notes/${encodeURIComponent(payload.id)}`, payload);
      case 'note_delete':
        return api('DELETE', `/api/notes/${encodeURIComponent(payload.id)}`);
      case 'carryovers_list':
        return api('GET', '/api/carryovers?include_done=1');
      case 'carryover_add':
        return api('POST', '/api/carryovers', payload);
      case 'carryover_update':
        return api('PATCH', `/api/carryovers/${encodeURIComponent(payload.id)}`, payload);
      case 'carryovers_refresh':
        return api('POST', '/api/carryovers/refresh', {});
      case 'today_brief':
        return api('GET', '/api/today-brief');
      case 'today_collect':
        return api('POST', '/api/today-brief/collect', payload);
      case 'insights_get':
        return api('GET', `/api/insights?period=${encodeURIComponent(payload.period || '7d')}&force=${payload.force ? '1' : '0'}`);
      case 'insight_to_issue':
        return api('POST', '/api/insights/to-issue', payload);
      case 'sessions_list':
        return api('POST', '/api/sessions/enrich', { conversations: window.__SANDBOX_SESSIONS__ || [] });
      case 'session_detail': {
        const list = window.__SANDBOX_SESSIONS__ || [];
        const conv = list.find((c) => c.id === payload.conversation_id) || { id: payload.conversation_id };
        return api('POST', '/api/sessions/detail', { conversation: conv });
      }
      case 'session_rename':
      case 'session_pin':
      case 'start_conversation':
        return { ok: false, error: '该操作需要在 Antigravity 客户端左侧栏「任务管理」中使用' };
      default:
        return { ok: false, error: `未知操作：${action}` };
    }
  }

  const app = window.createSessionHubUI({
    mount: document.getElementById('app'),
    rpc,
    standalone: true,
  });

  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    app.setSkin({ look: 'mochi', pal: 'lavender', theme: 'dark' });
  }
})();
