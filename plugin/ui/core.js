/* 任务管理（Daily Session Hub）— Shared Core UI
   支持：左侧边栏吸附定位、顶栏拖动、边缘/右下角缩放、点外关闭、便签行囊 Pin 置顶迷你浮窗 */
(function (global) {
  'use strict';

  const GEOM_KEY = 'dsh-window-geom-v1';
  const PIN_KEY = 'dsh-pin-widget-v1';
  const SKIN_PREF_KEY = 'dsh-skin-pref-v1';
  const TAG_COLORS_KEY = 'dsh-tag-colors-v1';
  const IGNORED_HANDOFFS_KEY = 'dsh-ignored-handoffs-v1';
  const IGNORED_YESTERDAY_KEY = 'dsh-ignored-yesterday-v1';

  const TAG_PALETTE = [
    { bg: '#e8f1fe', fg: '#1d61d1', dbg: 'rgba(37, 99, 235, .24)', dfg: '#7cb5ff' },
    { bg: '#e4f2ea', fg: '#1f7a53', dbg: 'rgba(31, 122, 83, .26)', dfg: '#5ee3a0' },
    { bg: '#fef3c7', fg: '#b45309', dbg: 'rgba(180, 83, 9, .26)', dfg: '#fbbf24' },
    { bg: '#f0ecff', fg: '#6b4ce6', dbg: 'rgba(124, 92, 255, .24)', dfg: '#b8a3ff' },
    { bg: '#ffede9', fg: '#c84b36', dbg: 'rgba(226, 102, 84, .24)', dfg: '#ff9d8d' },
    { bg: '#e4f5f5', fg: '#0f766e', dbg: 'rgba(15, 118, 110, .26)', dfg: '#5eead4' },
    { bg: '#fce7f3', fg: '#be185d', dbg: 'rgba(190, 24, 93, .24)', dfg: '#f9a8d4' },
    { bg: '#e8eef5', fg: '#334155', dbg: 'rgba(100, 116, 139, .26)', dfg: '#cbd5e1' },
  ];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function relTime(tsOrIso) {
    if (!tsOrIso) return '';
    let ms = 0;
    if (typeof tsOrIso === 'number') ms = tsOrIso > 1e12 ? tsOrIso : tsOrIso * 1000;
    else ms = Date.parse(String(tsOrIso));
    if (!ms || Number.isNaN(ms)) return '';
    const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diff < 60) return '刚刚';
    if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
    const d = new Date(ms);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function isTodayIso(iso) {
    if (!iso) return false;
    const ms = Date.parse(String(iso));
    if (!ms || Number.isNaN(ms)) return false;
    const SHIFT = 6 * 3600 * 1000; // 凌晨 06:00 作为自然日分界线
    const d = new Date(ms - SHIFT);
    const now = new Date(Date.now() - SHIFT);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? Object.assign({}, fallback, JSON.parse(raw)) : Object.assign({}, fallback);
    } catch {
      return Object.assign({}, fallback);
    }
  }

  function saveJson(key, obj) {
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch {}
  }

  function createSessionHubUI(opts) {
    const {
      mount,
      rpc,
      standalone = false,
      getAnchorRect = null,
      onNavigate = null,
      onOpenChange = null,
      onCountsChange = null,
    } = opts;

    const savedGeom = loadJson(GEOM_KEY, { x: null, y: null, w: 940, h: 620, rightW: 360, rightCollapsed: false });
    const savedPin = loadJson(PIN_KEY, { pinned: false, collapsed: false, x: null, y: 64 });
    const savedTagColors = loadJson(TAG_COLORS_KEY, {});
    const savedIgnoredHandoffs = loadJson(IGNORED_HANDOFFS_KEY, {});
    const savedIgnoredYesterday = loadJson(IGNORED_YESTERDAY_KEY, {});
    const handoffKey = (h) => `${h?.source || ''}::${h?.title || ''}`;
    // 素白 / 蓝玻 / 暗夜是三套配色；themes/ 目录里注册的主题会连页面结构一起换（见 themes/_kit.js）
    const themeKit = global.DSHThemeKit || null;
    const themeDefs = (themeKit && themeKit.themes) || {};
    const isThemeSkin = (k) => Object.prototype.hasOwnProperty.call(themeDefs, k);
    let themeInst = null;
    const VALID_SKINS = new Set(['her', 'sky', 'night', ...Object.keys(themeDefs)]);
    const savedSkinPref = loadJson(SKIN_PREF_KEY, { preset: 'her' });
    if (!VALID_SKINS.has(savedSkinPref.preset)) savedSkinPref.preset = 'her';

    const state = {
      open: standalone,
      loading: false,
      sessions: [],
      notes: [],
      carryovers: [],
      counts: { active_notes: 0, pinned_notes: 0, today_notes: 0, open_carryovers: 0 },
      leftView: 'sessions', // sessions | brief | insights
      sessionFilter: 'today',
      hidePinned: true,
      sessionQuery: '',
      selectedSessionId: '',
      selectedDetail: null,
      detailLoading: false,
      renamingInDetail: false,
      renameDraft: '',
      autoRenamingId: '',
      openCardMenuId: '',
      selectMode: false,
      selectedIds: [],
      suppressClickUntil: 0,
      handoffModalOpen: false,
      handoffFocus: '',
      handoffTitle: '',
      handoffSubmitting: false,
      todayBrief: null,
      briefLoading: false,
      ignoredHandoffs: savedIgnoredHandoffs,
      ignoredYesterday: savedIgnoredYesterday,
      showDoneTodos: false,
      showYesterdaySessions: false,
      insightPeriod: '7d', // 3d | 7d | 30d | all
      insights: null,
      insightsLoading: false,
      pushedIdeas: {},
      noteFilter: 'active',
      noteQuery: '',
      noteDraftTag: '',
      tagDropOpen: false,
      tagColors: savedTagColors,
      editingNoteId: '',
      editNoteDraft: '',
      editNoteTag: '',
      settingsOpen: false,
      carryOpen: false,
      geom: savedGeom,
      pinWidget: savedPin,
      skinPref: savedSkinPref,
      skin: { look: 'mochi', pal: 'lavender', theme: 'light', accent: '' },
    };

    const root = document.createElement('div');
    root.className = `dsh-root${standalone ? ' standalone' : ''}`;
    mount.appendChild(root);

    let toastTimer = null;
    function showToast(msg) {
      let el = root.querySelector('.dsh-toast');
      if (!el) {
        el = document.createElement('div');
        el.className = 'dsh-toast';
        root.appendChild(el);
      }
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
    }

    function getTagStyle(tag) {
      const t = String(tag || '').trim();
      if (!t) return '';
      let idx = state.tagColors[t];
      if (typeof idx !== 'number' || idx < 0 || idx >= TAG_PALETTE.length) {
        idx = Math.floor(Math.random() * TAG_PALETTE.length);
        state.tagColors[t] = idx;
        saveJson(TAG_COLORS_KEY, state.tagColors);
      }
      const c = TAG_PALETTE[idx];
      const dark = state.skinPref?.preset === 'night';
      return `background:${dark ? c.dbg : c.bg};color:${dark ? c.dfg : c.fg};`;
    }

    function knownTags() {
      const set = new Set(Object.keys(state.tagColors || {}));
      for (const n of state.notes) {
        if (n.tag && String(n.tag).trim()) set.add(String(n.tag).trim());
      }
      return Array.from(set).filter(Boolean).slice(0, 24);
    }

    function applySkin() {
      const preset = VALID_SKINS.has(state.skinPref?.preset) ? state.skinPref.preset : 'her';
      root.setAttribute('data-skin', isThemeSkin(preset) ? 'her' : preset);
      root.setAttribute('data-theme', preset === 'night' ? 'dark' : 'light');
      root.style.removeProperty('--acc');
    }

    function computeDefaultDockGeom() {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const w = clamp(Number(state.geom.w) || 900, 680, vw - 24);
      const h = clamp(Number(state.geom.h) || 610, 460, vh - 24);
      let x = 248;
      let y = 56;
      if (typeof getAnchorRect === 'function') {
        const rect = getAnchorRect();
        if (rect && rect.right > 0) {
          x = Math.round(rect.right + 12);
          y = Math.round(Math.max(16, rect.top - 48));
        }
      }
      x = clamp(x, 12, Math.max(12, vw - w - 12));
      y = clamp(y, 12, Math.max(12, vh - h - 12));
      return { x, y, w, h };
    }

    function resolveShellGeom() {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const def = computeDefaultDockGeom();
      const w = clamp(Number(state.geom.w) || def.w, 680, vw - 24);
      const h = clamp(Number(state.geom.h) || def.h, 460, vh - 24);
      const x = state.geom.x == null ? def.x : clamp(Number(state.geom.x), 12, Math.max(12, vw - w - 12));
      const y = state.geom.y == null ? def.y : clamp(Number(state.geom.y), 12, Math.max(12, vh - h - 12));
      return { x, y, w, h };
    }

    function resolvePinPos() {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const w = 320;
      const x = state.pinWidget.x == null ? Math.max(16, vw - w - 20) : clamp(Number(state.pinWidget.x), 12, Math.max(12, vw - w - 12));
      const y = clamp(Number(state.pinWidget.y ?? 64), 12, Math.max(12, vh - 80));
      return { x, y };
    }

    async function refreshAll() {
      state.loading = true;
      render();
      const [sRes, nRes, cRes, bRes] = await Promise.all([
        rpc('sessions_list', { pageSize: 80 }).catch(() => ({ ok: false })),
        rpc('notes_list', { status: 'all' }).catch(() => ({ ok: false })),
        rpc('carryovers_list', { include_done: true }).catch(() => ({ ok: false })),
        rpc('today_brief', {}).catch(() => ({ ok: false })),
      ]);
      if (sRes && sRes.ok && Array.isArray(sRes.sessions)) state.sessions = sRes.sessions;
      if (nRes && nRes.ok && Array.isArray(nRes.notes)) state.notes = nRes.notes;
      if (cRes && cRes.ok && Array.isArray(cRes.carryovers)) state.carryovers = cRes.carryovers;
      if (bRes && bRes.ok) {
        state.todayBrief = bRes;
        if (Array.isArray(bRes.carryovers)) state.carryovers = bRes.carryovers;
      }
      if (nRes && nRes.counts) {
        state.counts = nRes.counts;
        if (onCountsChange) onCountsChange(state.counts);
      }
      state.loading = false;
      render();
    }

    async function loadInsights(period = state.insightPeriod, force = false) {
      state.insightPeriod = period;
      state.insightsLoading = true;
      render();
      const res = await rpc('insights_get', { period, force }).catch(() => ({ ok: false }));
      if (res && res.ok) state.insights = res;
      state.insightsLoading = false;
      render();
    }

    async function openSessionDetail(convId) {
      state.selectedSessionId = convId;
      state.selectedDetail = state.sessions.find((s) => s.id === convId) || null;
      state.detailLoading = true;
      state.renamingInDetail = false;
      render();
      const res = await rpc('session_detail', { conversation_id: convId }).catch(() => ({ ok: false }));
      if (state.selectedSessionId !== convId) return;
      if (res && res.ok && res.detail) state.selectedDetail = res.detail;
      state.detailLoading = false;
      render();
    }

    function filteredSessions() {
      const q = state.sessionQuery.trim().toLowerCase();
      return state.sessions.filter((s) => {
        if (state.hidePinned && s.pinned) return false;
        if (state.sessionFilter === 'today' && !isTodayIso(s.update_time || s.create_time)) return false;
        if (state.sessionFilter === 'running' && s.run_state !== 'RUN_STATE_RUNNING') return false;
        if (q) {
          const hay = `${s.title} ${s.project_label} ${s.current_direction} ${s.origin_topic}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function filteredNotes() {
      const q = state.noteQuery.trim().toLowerCase();
      return state.notes.filter((n) => {
        if (state.noteFilter === 'active' && n.status !== 'active') return false;
        if (state.noteFilter === 'pinned' && (n.status !== 'active' || !n.pinned)) return false;
        if (state.noteFilter === 'archived' && n.status !== 'archived') return false;
        if (q) {
          const hay = `${n.content} ${n.tag}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    async function launchNewSession({ title, prompt, noteId = '', carryoverId = '' }) {
      showToast('正在创建新会话…');
      const res = await rpc('start_conversation', { title, prompt, note_id: noteId, carryover_id: carryoverId });
      if (!res || !res.ok || !res.conversation_id) {
        showToast(res?.error || '创建新会话失败');
        return;
      }
      showToast('已创建新会话，正在跳转');
      if (noteId) await rpc('note_update', { id: noteId, linked_conversation_id: res.conversation_id });
      if (carryoverId) await rpc('carryover_update', { id: carryoverId, linked_conversation_id: res.conversation_id });
      if (typeof onNavigate === 'function') onNavigate(res.conversation_id);
      else await refreshAll();
    }

    function renderDetailColumn() {
      const d = state.selectedDetail;
      if (!d) return '';
      const timeline = Array.isArray(d.timeline) ? d.timeline : [];
      return `
        <div class="dsh-detail-head">
          <button type="button" class="dsh-btn xs ghost" data-action="detail-back">← 返回列表</button>
          <div class="dsh-action-group">
            <button type="button" class="dsh-btn xs" data-action="detail-rename-open">按走向改名</button>
            <button type="button" class="dsh-btn xs primary" data-action="open-conv" data-id="${esc(d.id)}">直达对话</button>
          </div>
        </div>
        <div class="dsh-detail-body">
          <div>
            <h3 class="dsh-exact-title">${esc(d.exact_title || d.title)}</h3>
            <div class="dsh-detail-meta" style="margin-top:6px;">
              ${d.run_state === 'RUN_STATE_RUNNING' ? '<span class="dsh-tag">运行中</span>' : ''}
              ${d.pinned ? '<span class="dsh-tag neutral">已置顶</span>' : ''}
              ${d.project_label ? `<span class="dsh-tag">${esc(d.project_label)}</span>` : ''}
              ${d.turn_count ? `<span>共 ${d.turn_count} 轮</span>` : ''}
              <span>更新于 ${esc(relTime(d.update_time || d.create_time))}</span>
            </div>
          </div>
          ${state.renamingInDetail ? `
            <div class="dsh-rename-bar">
              <input class="dsh-search" type="text" value="${esc(state.renameDraft)}" data-input="rename-draft" placeholder="输入新标题…" />
              <button type="button" class="dsh-btn xs primary" data-action="rename-save" data-id="${esc(d.id)}">确认改名</button>
              <button type="button" class="dsh-btn xs ghost" data-action="rename-cancel">取消</button>
            </div>
          ` : ''}
          <div class="dsh-overview-card">
            <b>会话综述</b>
            ${state.detailLoading ? '正在整理会话脉络…' : esc(d.overview || d.summary || '暂无综述')}
          </div>
          <div class="dsh-timeline">
            <div class="dsh-timeline-title">时间线大纲</div>
            ${state.detailLoading ? '<div class="dsh-carry-meta">正在读取本地对话记录…</div>' : (
              timeline.length === 0
                ? '<div class="dsh-carry-meta">暂无本地对话轮次记录，点击右上角「直达对话」查看原窗口。</div>'
                : `<div class="dsh-tl-list">
                    ${timeline.map((item, idx) => {
                      const cls = idx === timeline.length - 1 ? ' now' : (idx === 0 ? ' start' : '');
                      return `
                        <div class="dsh-tl-item${cls}">
                          <span class="dsh-tl-dot"></span>
                          <div class="dsh-tl-meta">
                            <span class="dsh-tl-stage">${esc(item.stage)}</span>
                            ${item.time ? `<span>${esc(item.time)}</span>` : ''}
                          </div>
                          <div class="dsh-tl-text">${esc(item.text)}</div>
                        </div>
                      `;
                    }).join('')}
                  </div>`
            )}
          </div>
        </div>
      `;
    }

    function renderLeftNavBar() {
      const routineCount = state.sessions.filter((s) => s.is_routine && !s.archived).length;
      return `
        <div class="dsh-nav-bar">
          <div class="dsh-tabs">
            <button type="button" class="dsh-tab${state.leftView === 'brief' ? ' active' : ''}" data-left-view="brief">今日启动${routineCount ? ` (${routineCount})` : ''}</button>
            <button type="button" class="dsh-tab${state.leftView === 'sessions' ? ' active' : ''}" data-left-view="sessions">任务管理</button>
            <button type="button" class="dsh-tab${state.leftView === 'insights' ? ' active' : ''}" data-left-view="insights">周期洞察</button>
          </div>
          ${state.leftView === 'sessions' ? `
            <div class="dsh-action-group">
              <button type="button" class="dsh-btn xs ghost" data-action="toggle-select-mode">${state.selectMode ? '退出多选' : '多选'}</button>
              <button type="button" class="dsh-btn xs" aria-pressed="${state.hidePinned ? 'true' : 'false'}" data-action="toggle-hide-pinned">
                ${state.hidePinned ? `已屏蔽置顶 (${state.sessions.filter((s) => s.pinned).length})` : '显示置顶中'}
              </button>
            </div>
          ` : ''}
        </div>
      `;
    }

    function renderBriefColumn() {
      const b = state.todayBrief || {};
      const routines = state.sessions.filter((s) => s.is_routine && !s.archived);
      const inboxTodos = Array.isArray(b.inbox_todos) ? b.inbox_todos : [];
      const allHandoffs = Array.isArray(b.handoffs) ? b.handoffs : [];
      const activeHandoffs = allHandoffs
        .map((h, origIdx) => ({ h, origIdx }))
        .filter(({ h }) => !state.ignoredHandoffs[handoffKey(h)]);

      // 构建会话映射，用于把昨天对话显示为真实标题并排除已归档项
      const sessionMap = new Map(state.sessions.map((s) => [s.id, s]));
      const rawYesterday = Array.isArray(b.recent_sessions) ? b.recent_sessions : [];
      const recentSessions = rawYesterday
        .filter((s) => !state.ignoredYesterday[s.id])
        .filter((s) => {
          const live = sessionMap.get(s.id);
          return !live || !live.archived;
        })
        .map((s) => {
          const live = sessionMap.get(s.id);
          return {
            ...s,
            displayTitle: (live && (live.title || live.exact_title)) || s.title || s.origin,
            displayProject: (live && live.project_label) || s.project,
          };
        });

      const openInbox = inboxTodos.filter((t) => !t.done);
      const doneInbox = inboxTodos.filter((t) => t.done);
      const openCarries = state.carryovers.filter((c) => !c.done);
      const doneCarries = state.carryovers.filter((c) => c.done);
      const totalOpen = openCarries.length + openInbox.length;
      const totalDone = doneCarries.length + doneInbox.length;

      // 第一层：今日焦点（过滤已忽略的 handoff）
      const rawFocus = Array.isArray(b.focus_items) ? b.focus_items : [];
      const focusItems = rawFocus.filter((f) => {
        if (f.type === 'handoff') return !state.ignoredHandoffs[f.key];
        return true;
      });
      const focusHandoffKeys = new Set(focusItems.filter((f) => f.type === 'handoff').map((f) => f.key));
      // 第二层项目/交接：排除已经置顶在「今日焦点」里的那条，避免重复刷屏
      const remainingHandoffs = activeHandoffs.filter(({ h }) => !focusHandoffKeys.has(handoffKey(h)));

      return `
        ${renderLeftNavBar()}
        <div class="dsh-toolbar">
          <span class="dsh-time">${esc(b.date || '今日')} · ${focusItems.length ? `${focusItems.length} 项焦点` : '暂无紧急焦点'} · ${totalOpen} 项待办</span>
          <div class="dsh-action-group" style="margin-left:auto;">
            <button type="button" class="dsh-btn xs" data-action="collect-brief" data-mode="open" ${state.briefLoading ? 'disabled' : ''}>${state.briefLoading ? '更新中…' : '更新早盘'}</button>
            <button type="button" class="dsh-btn xs" data-action="collect-brief" data-mode="close" ${state.briefLoading ? 'disabled' : ''}>更新晚盘</button>
          </div>
        </div>
        <div class="dsh-scroll" data-scroll-key="brief">
          <section class="dsh-focus-hero">
            <div class="dsh-focus-head">
              <span class="dsh-focus-kicker">今日焦点</span>
              <span class="dsh-time">${focusItems.length ? `${focusItems.length} 项优先关注` : '轻装起步'}</span>
            </div>
            ${focusItems.length ? focusItems.map((f) => `
              <div class="dsh-focus-item">
                <div class="dsh-focus-main">
                  <div class="dsh-focus-title-row">
                    <span class="dsh-focus-badge">${esc(f.badge)}</span>
                    <span class="dsh-focus-title">${esc(f.title)}</span>
                  </div>
                  ${f.detail ? `<div class="dsh-focus-sub">${esc(f.detail)}</div>` : ''}
                </div>
                <div class="dsh-action-group" style="flex:none;">
                  ${f.type === 'handoff' ? `
                    <button type="button" class="dsh-btn xs primary" data-action="handoff-start" data-idx="${f.idx}">继续</button>
                    <button type="button" class="dsh-btn xs ghost" data-action="handoff-ignore" data-idx="${f.idx}">忽略</button>
                  ` : f.type === 'inbox' ? `
                    <button type="button" class="dsh-btn xs primary" data-action="inbox-todo-start" data-id="${esc(f.id)}">开始</button>
                  ` : `
                    <button type="button" class="dsh-btn xs primary" data-action="carry-start" data-id="${esc(f.id)}">开始</button>
                  `}
                </div>
              </div>
            `).join('') : `
              <div class="dsh-focus-sub">今天没有硬性时间节点或积压急件，可以从下方推进项目或记一条待办开始。</div>
            `}
          </section>

          <article class="dsh-card">
            <div class="dsh-session-top">
              <div class="dsh-session-title-row">
                <span class="dsh-session-title">今日待办</span>
                ${totalOpen > 0 ? `<span class="dsh-pill-count">${totalOpen}</span>` : ''}
              </div>
              <div class="dsh-action-group">
                ${openCarries.length > 0 ? `<button type="button" class="dsh-btn xs ghost" data-action="carry-toggle-all">全部完成</button>` : ''}
                <button type="button" class="dsh-btn xs ghost" data-action="sync-carry">刷新同步</button>
              </div>
            </div>
            ${openInbox.map((t) => `
              <div class="dsh-todo-row">
                <input type="checkbox" data-action="inbox-todo-toggle" data-id="${esc(t.uid)}" />
                <div class="dsh-carry-text">
                  <div><span class="dsh-tag" style="margin-right:5px;">收件箱</span>${esc(t.title)}</div>
                  <div class="dsh-carry-meta">${esc(t.context)}</div>
                </div>
                <button type="button" class="dsh-btn xs soft" data-action="inbox-todo-start" data-id="${esc(t.uid)}">开始</button>
              </div>
            `).join('')}
            ${openCarries.slice(0, 8).map((c) => `
              <div class="dsh-todo-row">
                <input type="checkbox" data-action="carry-toggle" data-id="${esc(c.id)}" />
                <div class="dsh-carry-text">
                  <div>${esc(c.title)}</div>
                  ${c.context ? `<div class="dsh-carry-meta">${esc(c.context)}</div>` : ''}
                </div>
                <button type="button" class="dsh-btn xs soft" data-action="carry-start" data-id="${esc(c.id)}">开始</button>
              </div>
            `).join('')}
            ${totalOpen === 0 ? '<div class="dsh-carry-meta">当前没有未完成待办。</div>' : ''}
            <div class="dsh-todo-add">
              <span class="dsh-todo-add-plus" aria-hidden="true">+</span>
              <input class="dsh-todo-add-input" type="text" placeholder="添加今日待办，回车存入…" data-input="carry-new" />
            </div>
            ${totalDone > 0 ? `
              <button type="button" class="dsh-fold-toggle" data-action="toggle-done-todos">
                <span>已完成 (${totalDone})</span>
                <span>${state.showDoneTodos ? '收起 ▴' : '展开 ▾'}</span>
              </button>
              ${state.showDoneTodos ? `
                ${doneInbox.map((t) => `
                  <div class="dsh-todo-row done">
                    <input type="checkbox" checked data-action="inbox-todo-toggle" data-id="${esc(t.uid)}" />
                    <div class="dsh-carry-text">
                      <div><span class="dsh-tag neutral" style="margin-right:5px;">收件箱</span>${esc(t.title)}</div>
                      <div class="dsh-carry-meta">${esc(t.context)}</div>
                    </div>
                  </div>
                `).join('')}
                ${doneCarries.slice(0, 6).map((c) => `
                  <div class="dsh-todo-row done">
                    <input type="checkbox" checked data-action="carry-toggle" data-id="${esc(c.id)}" />
                    <div class="dsh-carry-text">
                      <div>${esc(c.title)}</div>
                    </div>
                  </div>
                `).join('')}
              ` : ''}
            ` : ''}
          </article>

          ${remainingHandoffs.length ? `
            <article class="dsh-card">
              <div class="dsh-session-top">
                <span class="dsh-session-title">推进中项目与交接</span>
                <span class="dsh-time">${remainingHandoffs.length} 条</span>
              </div>
              ${remainingHandoffs.map(({ h, origIdx }) => `
                <div class="dsh-proj-row">
                  <div class="dsh-carry-text">
                    <div class="dsh-proj-title-row">
                      <span class="dsh-proj-name">${esc(h.name || h.title)}</span>
                      ${h.active_date ? `<span class="dsh-proj-date">活跃于 ${esc(h.active_date.slice(5))}</span>` : ''}
                    </div>
                    ${h.next_action ? `<div class="dsh-proj-next">${esc(h.next_action)}</div>` : ''}
                  </div>
                  <div class="dsh-action-group" style="flex:none;">
                    <button type="button" class="dsh-btn xs soft" data-action="handoff-start" data-idx="${origIdx}">继续</button>
                    <button type="button" class="dsh-btn xs ghost" data-action="handoff-ignore" data-idx="${origIdx}">忽略</button>
                  </div>
                </div>
              `).join('')}
            </article>
          ` : ''}

          ${routines.length > 0 ? `
            <div class="dsh-strip">
              <span>左侧栏有 ${routines.length} 条系统早晚盘对话可归档清理</span>
              <button type="button" class="dsh-btn xs ghost" data-action="consolidate-routines">一键清理</button>
            </div>
          ` : ''}

          ${recentSessions.length ? `
            <article class="dsh-card muted-card">
              <button type="button" class="dsh-fold-toggle" style="padding:0;" data-action="toggle-yesterday-sessions">
                <span class="dsh-session-title">昨天未收尾的对话（${recentSessions.length}）</span>
                <span>${state.showYesterdaySessions ? '收起 ▴' : '展开 ▾'}</span>
              </button>
              ${state.showYesterdaySessions ? recentSessions.map((s) => `
                <div class="dsh-todo-row">
                  <div class="dsh-carry-text">
                    <div>${esc(s.displayTitle)}</div>
                    <div class="dsh-carry-meta">${esc(s.displayProject)} · ${s.turns} 轮 · 最新：${esc(s.latest)}</div>
                  </div>
                  <div class="dsh-action-group" style="flex:none;">
                    <button type="button" class="dsh-btn xs soft" data-action="open-conv" data-id="${esc(s.id)}">接着聊</button>
                    <button type="button" class="dsh-btn xs ghost" data-action="yesterday-ignore" data-id="${esc(s.id)}">忽略</button>
                  </div>
                </div>
              `).join('') : ''}
            </article>
          ` : ''}
        </div>
      `;
    }

    function renderInsightsColumn() {
      const ins = state.insights;
      const st = ins?.stats || {};
      const tips = ins?.session_tips || [];
      const ideas = ins?.system_ideas || [];
      const periods = [
        { k: '3d', lbl: '3天' },
        { k: '7d', lbl: '一周' },
        { k: '30d', lbl: '一个月' },
        { k: 'all', lbl: '更长' },
      ];
      return `
        ${renderLeftNavBar()}
        <div class="dsh-toolbar">
          <div class="dsh-tabs">
            ${periods.map((p) => `<button type="button" class="dsh-tab${state.insightPeriod === p.k ? ' active' : ''}" data-insight-period="${p.k}">${p.lbl}</button>`).join('')}
          </div>
          <button type="button" class="dsh-btn xs soft" data-action="insights-refresh" ${state.insightsLoading ? 'disabled' : ''}>${state.insightsLoading ? '分析中…' : '重新分析'}</button>
        </div>
        <div class="dsh-scroll">
          ${state.insightsLoading && !ins ? '<div class="dsh-empty">正在扫描本机历史会话并提炼洞察…</div>' : (!ins ? '<div class="dsh-empty">点击上方周期标签即可生成会话洞察与系统迭代建议。</div>' : `
            <div class="dsh-kpi-grid">
              <div class="dsh-kpi"><span class="dsh-kpi-val acc">${st.work_sessions ?? 0}</span><span class="dsh-kpi-lbl">业务会话</span></div>
              <div class="dsh-kpi"><span class="dsh-kpi-val">${st.avg_turns ?? 0}</span><span class="dsh-kpi-lbl">平均轮次</span></div>
              <div class="dsh-kpi"><span class="dsh-kpi-val">${st.drifted_count ?? 0}</span><span class="dsh-kpi-lbl">话题延展</span></div>
              <div class="dsh-kpi"><span class="dsh-kpi-val">${esc(st.peak_hour || '—')}</span><span class="dsh-kpi-lbl">活跃高峰</span></div>
            </div>

            ${(st.top_projects || []).length ? `
              <div class="dsh-action-group">
                ${st.top_projects.map((p) => `<span class="dsh-tag neutral">${esc(p.name)} · ${p.count}</span>`).join('')}
              </div>
            ` : ''}

            <div class="dsh-sec-title">
              <span>给你的 Session 协作建议</span>
              <span class="dsh-time">${esc(ins.generated_at || '')}</span>
            </div>
            ${tips.map((t) => `
              <article class="dsh-card">
                <div class="dsh-idea-title">${esc(t.title)}</div>
                <div class="dsh-idea-body">${esc(t.detail)}</div>
              </article>
            `).join('')}

            <div class="dsh-sec-title">
              <span>给 Harness 系统的迭代方向</span>
              <span class="dsh-time">点一下直入系统看板</span>
            </div>
            ${ideas.length === 0 ? '<div class="dsh-carry-meta">该周期内未发现明显系统摩擦或返工信号。</div>' : ideas.map((it, idx) => {
              const key = `${state.insightPeriod}_${idx}`;
              const pushedCode = state.pushedIdeas[key];
              return `
                <article class="dsh-card">
                  <div class="dsh-idea-title">${esc(it.title)}</div>
                  <div class="dsh-idea-body">${esc(it.detail)}</div>
                  ${it.evidence ? `<div class="dsh-idea-ev">依据：${esc(it.evidence)}</div>` : ''}
                  <div class="dsh-card-actions">
                    <span class="dsh-tag neutral">${esc(it.category || '系统迭代')}</span>
                    ${pushedCode
                      ? `<span class="dsh-tag">已入看板 ${esc(pushedCode)}</span>`
                      : `<button type="button" class="dsh-btn xs primary" data-action="push-idea" data-idx="${idx}">转成系统看板 Issue</button>`}
                  </div>
                </article>
              `;
            }).join('')}
          `)}
        </div>
      `;
    }

    function renderHandoffComposerColumn() {
      const picked = state.sessions.filter((s) => state.selectedIds.includes(s.id));
      return `
        <div class="dsh-detail-head">
          <button type="button" class="dsh-btn xs ghost" data-action="handoff-close">← 返回列表</button>
          <span class="dsh-session-title">汇总 Handoff（已选 ${picked.length} 个会话）</span>
          <button type="button" class="dsh-btn xs primary" data-action="handoff-submit" ${state.handoffSubmitting ? 'disabled' : ''}>${state.handoffSubmitting ? '生成中…' : '创建汇总新会话'}</button>
        </div>
        <div class="dsh-detail-body">
          <article class="dsh-card">
            <div class="dsh-session-top">
              <span class="dsh-session-title">注意力引导（置顶给新会话）</span>
              <span class="dsh-time">防止上下文稀释</span>
            </div>
            <textarea class="dsh-handoff-ta" data-input="handoff-focus" placeholder="写一段引导话给新会话，比如：\n「重点提取下面 3 个对话里关于 XX 的结论和未解决 Bug，忽略样式讨论，直接帮我列一份下一步执行清单。」（⌘+Enter 直接创建）">${esc(state.handoffFocus)}</textarea>
            <input class="dsh-search" type="text" value="${esc(state.handoffTitle)}" data-input="handoff-title" placeholder="新会话标题（可选，留空自动按引导生成）" />
          </article>

          <article class="dsh-card">
            <div class="dsh-session-top">
              <span class="dsh-session-title">即将汇总的会话</span>
              <span class="dsh-time">${picked.length} 个</span>
            </div>
            ${picked.map((s) => `
              <div class="dsh-todo-row">
                <div class="dsh-carry-text">
                  <div>${esc(s.title)}</div>
                  <div class="dsh-carry-meta">走向：${esc(s.current_direction || s.origin_topic || s.summary || '—')}</div>
                </div>
                <button type="button" class="dsh-btn xs ghost" data-action="session-toggle-select" data-id="${esc(s.id)}">移除</button>
              </div>
            `).join('')}
          </article>
        </div>
      `;
    }

    function renderLeftListColumn() {
      const sessions = filteredSessions();
      const selCount = state.selectedIds.length;
      return `
        ${renderLeftNavBar()}

        <div class="dsh-toolbar">
          <div class="dsh-tabs">
            <button type="button" class="dsh-tab${state.sessionFilter === 'today' ? ' active' : ''}" data-session-filter="today">今日</button>
            <button type="button" class="dsh-tab${state.sessionFilter === 'all' ? ' active' : ''}" data-session-filter="all">全部</button>
            <button type="button" class="dsh-tab${state.sessionFilter === 'running' ? ' active' : ''}" data-session-filter="running">运行中</button>
          </div>
          <input class="dsh-search" type="search" placeholder="搜标题、项目或走向…" value="${esc(state.sessionQuery)}" data-input="session-search" />
        </div>

        ${state.selectMode ? `
          <div class="dsh-select-bar" data-select-bar>
            <span class="dsh-time" data-select-count style="color:var(--fg);font-weight:600;">${selCount > 0 ? `已选 ${selCount} 个任务` : '点选要汇总的任务'}</span>
            <div class="dsh-action-group">
              <button type="button" class="dsh-btn xs ghost" data-action="session-clear-select">取消</button>
              <button type="button" class="dsh-btn xs primary" data-action="handoff-open" data-handoff-btn ${selCount === 0 ? 'disabled' : ''}>汇总 Handoff</button>
            </div>
          </div>
        ` : ''}

        <div class="dsh-scroll" data-scroll-key="left">
          ${sessions.length === 0 ? `
            <div class="dsh-empty">当前筛选下没有未置顶任务。<br/>可切到「全部」或从右侧思维行囊一键生成新任务。</div>
          ` : sessions.map((s) => {
            const origin = s.origin_topic || s.summary || '暂无初始记录';
            const nowDir = s.current_direction || s.summary || origin;
            const checked = state.selectedIds.includes(s.id);
            const menuOpen = state.openCardMenuId === s.id;
            return `
              <article class="dsh-card clickable${checked ? ' selected' : ''}${menuOpen ? ' menu-open' : ''}" data-session-card="${esc(s.id)}" data-action="${state.selectMode ? 'session-toggle-select' : 'open-detail'}" data-id="${esc(s.id)}">
                <div class="dsh-session-top">
                  <div class="dsh-session-title-row">
                    ${state.selectMode ? `<span class="dsh-circle-chk${checked ? ' on' : ''}" aria-hidden="true"><svg viewBox="0 0 12 12"><polyline points="2.2 6.2 4.8 8.8 9.8 3.2"/></svg></span>` : ''}
                    <span class="dsh-dot${s.run_state === 'RUN_STATE_RUNNING' ? ' running' : ''}"></span>
                    <span class="dsh-session-title">${esc(s.title)}</span>
                    ${s.is_routine ? '<span class="dsh-tag neutral">早晚盘</span>' : ''}
                    ${s.project_label ? `<span class="dsh-tag">${esc(s.project_label)}</span>` : ''}
                  </div>
                  <div class="dsh-action-group">
                    <span class="dsh-time">${esc(relTime(s.update_time || s.create_time))}</span>
                    ${state.selectMode ? '' : `
                      <div class="dsh-menu-wrap">
                        <button type="button" class="dsh-btn xs ghost" data-action="card-menu-toggle" data-id="${esc(s.id)}" title="更多任务操作">⋯</button>
                        ${menuOpen ? `
                          <div class="dsh-card-menu">
                            <button type="button" class="dsh-menu-opt" data-action="open-conv" data-id="${esc(s.id)}"><span>跳转对话</span></button>
                            <button type="button" class="dsh-menu-opt" data-action="card-start-select" data-id="${esc(s.id)}"><span>多选此任务</span></button>
                            <button type="button" class="dsh-menu-opt" data-action="card-summarize" data-id="${esc(s.id)}"><span>总结此任务</span></button>
                            <button type="button" class="dsh-menu-opt" data-action="card-to-note" data-id="${esc(s.id)}"><span>存进思维行囊</span></button>
                            <div class="dsh-card-menu-sep"></div>
                            <button type="button" class="dsh-menu-opt" data-action="session-auto-rename" data-id="${esc(s.id)}"><span>${state.autoRenamingId === s.id ? '自动命名中…' : 'AI 中文命名'}</span></button>
                            <button type="button" class="dsh-menu-opt" data-action="session-pin" data-id="${esc(s.id)}"><span>${s.pinned ? '取消置顶' : '置顶任务'}</span></button>
                            <button type="button" class="dsh-menu-opt" data-action="session-archive" data-id="${esc(s.id)}"><span>归档任务</span></button>
                          </div>
                        ` : ''}
                      </div>
                    `}
                  </div>
                </div>
                <div class="dsh-two-lines">
                  <div class="dsh-line-row"><span class="dsh-line-k">起点</span><span class="dsh-line-v">${esc(origin)}</span></div>
                  <div class="dsh-line-row"><span class="dsh-line-k now">走向</span><span class="dsh-line-v">${esc(nowDir)}</span></div>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      `;
    }

    function renderPinWidget() {
      if (standalone || !state.pinWidget.pinned) return '';
      const pos = resolvePinPos();
      const activeNotes = state.notes.filter((n) => n.status === 'active');
      return `
        <aside class="dsh-pin-widget${state.pinWidget.collapsed ? ' collapsed' : ''}" data-pin-widget style="left:${pos.x}px;top:${pos.y}px;">
          <div class="dsh-pin-head" data-pin-drag>
            <div class="dsh-pin-title">
              <span class="dsh-brand-dot"></span>
              <span>思维行囊</span>
              <span class="dsh-pill-count">${activeNotes.length}</span>
            </div>
            <div class="dsh-action-group">
              <button type="button" class="dsh-btn xs ghost" data-action="pin-collapse" title="${state.pinWidget.collapsed ? '展开' : '折叠'}">${state.pinWidget.collapsed ? '展开' : '收起'}</button>
              <button type="button" class="dsh-btn xs ghost" data-action="pin-open-main" title="打开任务管理">任务</button>
              <button type="button" class="dsh-btn xs ghost" data-action="toggle-pin-widget" title="取消钉在最前">✕</button>
            </div>
          </div>
          ${state.pinWidget.collapsed ? '' : `
            <div class="dsh-pin-body">
              <div class="dsh-pin-input">
                <textarea placeholder="随手记一条灵感…（⌘+Enter 存）" data-input="pin-note-content"></textarea>
                <div class="dsh-composer-foot">
                  <button type="button" class="dsh-btn xs primary" data-action="pin-note-save">存入</button>
                </div>
              </div>
              <div class="dsh-pin-list">
                ${activeNotes.length === 0 ? '<div class="dsh-carry-meta" style="text-align:center;padding:10px 0;">暂无活跃便签</div>' : activeNotes.slice(0, 8).map((n) => `
                  <div class="dsh-pin-card">
                    <div class="dsh-pin-card-text">${esc(n.content)}</div>
                    <div class="dsh-card-actions">
                      <button type="button" class="dsh-btn xs soft" data-action="note-start" data-id="${esc(n.id)}">一键新会话</button>
                      <div class="dsh-action-group">
                        <button type="button" class="dsh-btn xs ghost" data-action="note-copy" data-id="${esc(n.id)}">复制</button>
                        <button type="button" class="dsh-btn xs ghost" data-action="note-archive" data-id="${esc(n.id)}">归档</button>
                      </div>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          `}
        </aside>
      `;
    }

    const SKIN_OPTIONS = [
      { key: 'her', label: '素白', swatch: '#fafafb' },
      { key: 'sky', label: '蓝玻', swatch: '#1d61d1' },
      { key: 'night', label: '暗夜', swatch: '#17191d' },
    ];
    const skinOptions = () => SKIN_OPTIONS.concat(Object.keys(themeDefs).map((k) => ({ key: k, label: themeDefs[k].label || k, swatch: themeDefs[k].swatch || '#ccc' })));

    function dropTheme() {
      if (!themeInst) return;
      themeInst.destroy();
      themeInst = null;
      root.innerHTML = '';
    }

    // 选中 themes/ 里的主题时，外壳只负责位置、大小和开合，里面整块交给主题自己画
    function renderThemed(preset) {
      const g = resolveShellGeom();
      let shell = root.querySelector('[data-shell].dsh-themed');
      if (!themeInst || themeInst.key !== preset || !shell) {
        if (themeInst) themeInst.destroy();
        root.onclick = null;
        root.innerHTML = `
          <div class="dsh-shell dsh-themed" data-shell role="dialog" aria-label="任务管理">
            <div data-theme-host></div>
            <div class="dsh-rz dsh-rz-e" data-resize="e"></div>
            <div class="dsh-rz dsh-rz-s" data-resize="s"></div>
            <div class="dsh-rz dsh-rz-se" data-resize="se"></div>
          </div>`;
        shell = root.querySelector('[data-shell]');
        themeInst = themeKit.mount({
          host: shell.querySelector('[data-theme-host]'),
          themeKey: preset,
          api: {
            state, rpc, standalone, refreshAll, loadInsights, launchNewSession, close,
            navigate: typeof onNavigate === 'function' ? onNavigate : null,
            tagStyle: getTagStyle, knownTags, skins: skinOptions,
            setSkin: (key) => { state.skinPref.preset = key; saveJson(SKIN_PREF_KEY, state.skinPref); render(); },
            setMax: (on) => { const el = root.querySelector('[data-shell]'); if (el) el.classList.toggle('dsh-max', !!on); },
          },
        });
        bindDragAndResize();
      } else {
        themeInst.sync();
      }
      shell.hidden = !state.open;
      if (!shell.classList.contains('dragging') && !shell.classList.contains('resizing')) {
        shell.style.left = `${g.x}px`; shell.style.top = `${g.y}px`; shell.style.width = `${g.w}px`; shell.style.height = `${g.h}px`;
      }
    }

    function render() {
      if (isThemeSkin(state.skinPref.preset)) { applySkin(); renderThemed(state.skinPref.preset); return; }
      dropTheme();
      // 重绘前记住左右栏滚动条位置，彻底消除长按/点按钮后跳回顶部
      const savedScrolls = {};
      root.querySelectorAll('[data-scroll-key]').forEach((el) => {
        savedScrolls[el.dataset.scrollKey] = el.scrollTop;
      });
      applySkin();
      const notes = filteredNotes();
      const activeNotesCount = state.notes.filter((n) => n.status === 'active').length;
      const g = resolveShellGeom();

      root.innerHTML = `
        <div class="dsh-shell" data-shell ${state.open ? '' : 'hidden'} style="left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;" role="dialog" aria-label="任务管理">
          <header class="dsh-header" data-drag title="按住拖动位置，双击恢复侧栏吸附">
            <div class="dsh-brand">
              <span class="dsh-brand-dot"></span>
              <h2 class="dsh-title">任务管理</h2>
              <span class="dsh-sub">会话脉络 · 便签行囊</span>
            </div>
            <div class="dsh-header-actions">
              ${state.geom.rightCollapsed ? '<button type="button" class="dsh-btn soft" data-action="toggle-right-col">展开思维行囊</button>' : ''}
              <button type="button" class="dsh-btn" data-action="refresh">${state.loading ? '刷新中…' : '刷新'}</button>
              <div class="dsh-menu-wrap">
                <button type="button" class="dsh-btn" aria-pressed="${state.settingsOpen ? 'true' : 'false'}" data-action="toggle-settings">外观</button>
                ${state.settingsOpen ? `
                  <div class="dsh-pop-menu">
                    <div class="dsh-menu-label">外观</div>
                    ${skinOptions().map((o) => `<button type="button" class="dsh-menu-opt${state.skinPref.preset === o.key ? ' on' : ''}" data-skin-preset="${esc(o.key)}"><span>${esc(o.label)}</span><span class="dsh-swatch" style="background:${esc(o.swatch)}"></span></button>`).join('')}
                  </div>
                ` : ''}
              </div>
              ${standalone ? '' : '<button type="button" class="dsh-btn ghost" data-action="close" title="关闭 (Esc)">✕</button>'}
            </div>
          </header>

          <div class="dsh-main">
            <section class="dsh-col dsh-col-left">
              ${state.handoffModalOpen
                ? renderHandoffComposerColumn()
                : (state.selectedSessionId
                  ? renderDetailColumn()
                  : (state.leftView === 'brief'
                    ? renderBriefColumn()
                    : (state.leftView === 'insights' ? renderInsightsColumn() : renderLeftListColumn())))}
            </section>

            <div class="dsh-splitter" data-splitter ${state.geom.rightCollapsed ? 'hidden' : ''} title="拖动调整左右分栏宽度"></div>

            <button type="button" class="dsh-right-rail" data-action="toggle-right-col" ${state.geom.rightCollapsed ? '' : 'hidden'} title="展开思维行囊">
              <span class="dsh-rail-arrow">‹</span>
              <span class="dsh-rail-text">思维行囊</span>
              ${activeNotesCount ? `<span class="dsh-pill-count">${activeNotesCount}</span>` : ''}
            </button>

            <section class="dsh-col dsh-col-right" data-right-col ${state.geom.rightCollapsed ? 'hidden' : ''} style="width:${clamp(Number(state.geom.rightW) || 360, 340, 560)}px;">
              <div class="dsh-col-head">
                <div class="dsh-col-title">
                  <span>思维行囊</span>
                  <span class="dsh-pill-count">${activeNotesCount}</span>
                </div>
                <div class="dsh-action-group">
                  <button type="button" class="dsh-btn xs soft" data-action="digest-notes">今日灵感整理</button>
                  ${standalone ? '' : `
                    <button type="button" class="dsh-btn xs" aria-pressed="${state.pinWidget.pinned ? 'true' : 'false'}" data-action="toggle-pin-widget" title="钉为最前端浮动小卡片">
                      ${state.pinWidget.pinned ? '已钉住' : 'Pin'}
                    </button>
                  `}
                  <button type="button" class="dsh-btn xs ghost" data-action="toggle-right-col" title="收起右侧思维行囊">收起</button>
                </div>
              </div>

              <div class="dsh-composer">
                <textarea placeholder="随手记一条灵感、常用话术或临时片段…（⌘+Enter 存入）" data-input="note-content"></textarea>
                <div class="dsh-composer-foot">
                  <div class="dsh-tag-picker">
                    <input class="dsh-tag-input" type="text" value="${esc(state.noteDraftTag)}" placeholder="标签" data-input="note-tag" />
                    ${state.tagDropOpen ? `
                      <div class="dsh-tag-drop">
                        ${knownTags().length === 0 ? '<span class="dsh-carry-meta" style="padding:2px 4px;">输入新标签并存入</span>' : knownTags().map((tg) => `
                          <button type="button" class="dsh-tag-pick-btn" style="${getTagStyle(tg)}" data-action="tag-pick" data-tag="${esc(tg)}">${esc(tg)}</button>
                        `).join('')}
                        ${state.noteDraftTag ? '<button type="button" class="dsh-tag-pick-btn" style="background:var(--bg2);color:var(--fg2);" data-action="tag-pick" data-tag="">清空</button>' : ''}
                      </div>
                    ` : ''}
                  </div>
                  <button type="button" class="dsh-btn xs primary" data-action="note-save">存入</button>
                </div>
              </div>

              <div class="dsh-toolbar">
                <div class="dsh-tabs">
                  <button type="button" class="dsh-tab${state.noteFilter === 'active' ? ' active' : ''}" data-note-filter="active">活跃</button>
                  <button type="button" class="dsh-tab${state.noteFilter === 'pinned' ? ' active' : ''}" data-note-filter="pinned">置顶</button>
                  <button type="button" class="dsh-tab${state.noteFilter === 'archived' ? ' active' : ''}" data-note-filter="archived">已归档</button>
                </div>
                <input class="dsh-search" type="search" placeholder="搜便签…" value="${esc(state.noteQuery)}" data-input="note-search" />
              </div>

              <div class="dsh-scroll" data-scroll-key="right">
                ${notes.length === 0 ? `
                  <div class="dsh-empty">行囊里还是空的。<br/>随手记一条，随时一键生成新会话。</div>
                ` : notes.map((n, idx) => {
                  const noteMenuOpen = state.openCardMenuId === `note:${n.id}`;
                  const menuUp = notes.length > 1 && idx === notes.length - 1;
                  return `
                  <article class="dsh-card${noteMenuOpen ? ' menu-open' : ''}">
                    <div class="dsh-note-meta">
                      <div class="dsh-action-group">
                        ${n.pinned ? '<span class="dsh-tag">置顶</span>' : ''}
                        ${n.tag ? `<span class="dsh-tag" style="${getTagStyle(n.tag)}">${esc(n.tag)}</span>` : ''}
                      </div>
                      <span class="dsh-time">${esc(relTime(n.updated_at || n.created_at))}</span>
                    </div>
                    ${state.editingNoteId === n.id ? `
                      <div class="dsh-note-edit">
                        <textarea data-input="edit-note-content">${esc(state.editNoteDraft)}</textarea>
                        <div class="dsh-composer-foot">
                          <input class="dsh-tag-input" type="text" value="${esc(state.editNoteTag)}" placeholder="标签" data-input="edit-note-tag" />
                          <div class="dsh-action-group">
                            <button type="button" class="dsh-btn xs ghost" data-action="note-edit-cancel">取消</button>
                            <button type="button" class="dsh-btn xs primary" data-action="note-edit-save" data-id="${esc(n.id)}">保存</button>
                          </div>
                        </div>
                      </div>
                    ` : `
                      <div class="dsh-note-body">${esc(n.content)}</div>
                      <div class="dsh-card-actions">
                        <div class="dsh-action-group">
                          <button type="button" class="dsh-btn xs primary" data-action="note-start" data-id="${esc(n.id)}">一键新会话</button>
                          ${n.linked_conversation_id ? `<button type="button" class="dsh-btn xs soft" data-action="open-conv" data-id="${esc(n.linked_conversation_id)}">去会话</button>` : ''}
                        </div>
                        <div class="dsh-action-group">
                          <button type="button" class="dsh-btn xs ghost" data-action="note-edit-open" data-id="${esc(n.id)}">编辑</button>
                          <div class="dsh-menu-wrap">
                            <button type="button" class="dsh-btn xs ghost" data-action="note-menu-toggle" data-id="${esc(n.id)}" title="更多便签操作">⋯</button>
                            ${noteMenuOpen ? `
                              <div class="dsh-card-menu compact${menuUp ? ' up' : ''}">
                                <button type="button" class="dsh-menu-opt" data-action="note-copy" data-id="${esc(n.id)}"><span>复制</span></button>
                                <button type="button" class="dsh-menu-opt" data-action="note-pin" data-id="${esc(n.id)}"><span>${n.pinned ? '取消置顶' : '置顶'}</span></button>
                                <button type="button" class="dsh-menu-opt" data-action="note-archive" data-id="${esc(n.id)}"><span>${n.status === 'archived' ? '恢复' : '归档'}</span></button>
                                <div class="dsh-card-menu-sep"></div>
                                <button type="button" class="dsh-menu-opt danger" data-action="note-delete" data-id="${esc(n.id)}"><span>删除</span></button>
                              </div>
                            ` : ''}
                          </div>
                        </div>
                      </div>
                    `}
                  </article>
                `;
                }).join('')}
              </div>
            </section>
          </div>

          <div class="dsh-rz dsh-rz-e" data-resize="e"></div>
          <div class="dsh-rz dsh-rz-s" data-resize="s"></div>
          <div class="dsh-rz dsh-rz-se" data-resize="se"></div>
        </div>

        ${renderPinWidget()}
      `;

      bindEvents();
      // 恢复滚动位置，锚定当前卡片
      root.querySelectorAll('[data-scroll-key]').forEach((el) => {
        const prev = savedScrolls[el.dataset.scrollKey];
        if (typeof prev === 'number' && prev > 0) el.scrollTop = prev;
      });
    }

    function bindDragAndResize() {
      if (standalone) return;
      const shell = root.querySelector('[data-shell]');
      const dragBar = root.querySelector('[data-shell-drag]') || root.querySelector('[data-drag]');
      if (shell && dragBar) {
        dragBar.ondblclick = (e) => {
          if (e.target.closest('button')) return;
          state.geom.x = null;
          state.geom.y = null;
          saveJson(GEOM_KEY, state.geom);
          render();
          showToast('已复位吸附到左侧栏');
        };
        dragBar.onpointerdown = (e) => {
          if (e.button !== 0 || e.target.closest('button')) return;
          const rect = shell.getBoundingClientRect();
          const startX = e.clientX;
          const startY = e.clientY;
          const origL = rect.left;
          const origT = rect.top;
          shell.classList.add('dragging');
          const onMove = (ev) => {
            const nx = clamp(origL + (ev.clientX - startX), 8, Math.max(8, window.innerWidth - rect.width - 8));
            const ny = clamp(origT + (ev.clientY - startY), 8, Math.max(8, window.innerHeight - 60));
            shell.style.left = `${nx}px`;
            shell.style.top = `${ny}px`;
            state.geom.x = Math.round(nx);
            state.geom.y = Math.round(ny);
          };
          const onUp = () => {
            shell.classList.remove('dragging');
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            saveJson(GEOM_KEY, state.geom);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        };
      }

      root.querySelectorAll('[data-resize]').forEach((handle) => {
        handle.onpointerdown = (e) => {
          if (e.button !== 0 || !shell) return;
          e.preventDefault();
          e.stopPropagation();
          const dir = handle.dataset.resize;
          const rect = shell.getBoundingClientRect();
          const startX = e.clientX;
          const startY = e.clientY;
          shell.classList.add('resizing');
          const onMove = (ev) => {
            let nw = rect.width;
            let nh = rect.height;
            if (dir.includes('e')) nw = clamp(rect.width + (ev.clientX - startX), 680, window.innerWidth - rect.left - 12);
            if (dir.includes('s')) nh = clamp(rect.height + (ev.clientY - startY), 460, window.innerHeight - rect.top - 12);
            shell.style.width = `${Math.round(nw)}px`;
            shell.style.height = `${Math.round(nh)}px`;
            state.geom.w = Math.round(nw);
            state.geom.h = Math.round(nh);
            state.geom.x = Math.round(rect.left);
            state.geom.y = Math.round(rect.top);
          };
          const onUp = () => {
            shell.classList.remove('resizing');
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            saveJson(GEOM_KEY, state.geom);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        };
      });

      const splitter = root.querySelector('[data-splitter]');
      const rightCol = root.querySelector('[data-right-col]');
      if (splitter && rightCol && shell) {
        splitter.onpointerdown = (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          const startX = e.clientX;
          const startW = rightCol.getBoundingClientRect().width;
          const maxW = Math.max(340, Math.min(560, shell.getBoundingClientRect().width - 340));
          shell.classList.add('splitting');
          const onMove = (ev) => {
            const nw = clamp(Math.round(startW - (ev.clientX - startX)), 340, maxW);
            rightCol.style.width = `${nw}px`;
            state.geom.rightW = nw;
          };
          const onUp = () => {
            shell.classList.remove('splitting');
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            saveJson(GEOM_KEY, state.geom);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        };
      }

      const pinEl = root.querySelector('[data-pin-widget]');
      const pinDrag = root.querySelector('[data-pin-drag]');
      if (pinEl && pinDrag) {
        pinDrag.onpointerdown = (e) => {
          if (e.button !== 0 || e.target.closest('button')) return;
          const rect = pinEl.getBoundingClientRect();
          const startX = e.clientX;
          const startY = e.clientY;
          const origL = rect.left;
          const origT = rect.top;
          const onMove = (ev) => {
            const nx = clamp(origL + (ev.clientX - startX), 8, Math.max(8, window.innerWidth - rect.width - 8));
            const ny = clamp(origT + (ev.clientY - startY), 8, Math.max(8, window.innerHeight - 52));
            pinEl.style.left = `${nx}px`;
            pinEl.style.top = `${ny}px`;
            state.pinWidget.x = Math.round(nx);
            state.pinWidget.y = Math.round(ny);
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            saveJson(PIN_KEY, state.pinWidget);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        };
      }
    }

    function bindEvents() {
      bindDragAndResize();

      root.onclick = async (e) => {
        if (Date.now() < state.suppressClickUntil) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        const target = e.target.closest('[data-action], [data-skin-preset], [data-skin-mode], [data-left-view], [data-insight-period], [data-session-filter], [data-note-filter]');
        if (!target) {
          if ((state.settingsOpen || state.openCardMenuId || state.tagDropOpen) && !e.target.closest('.dsh-menu-wrap, .dsh-tag-picker')) {
            state.settingsOpen = false;
            state.openCardMenuId = '';
            state.tagDropOpen = false;
            render();
          }
          return;
        }

        if (target.dataset.skinPreset) {
          state.skinPref.preset = target.dataset.skinPreset;
          saveJson(SKIN_PREF_KEY, state.skinPref);
          state.settingsOpen = false;
          render();
          return;
        }
        if (target.dataset.skinMode) {
          state.skinPref.mode = target.dataset.skinMode;
          saveJson(SKIN_PREF_KEY, state.skinPref);
          state.settingsOpen = false;
          render();
          return;
        }

        if (target.dataset.leftView) {
          state.leftView = target.dataset.leftView;
          state.selectedSessionId = '';
          render();
          if (state.leftView === 'insights' && (!state.insights || state.insights.period !== state.insightPeriod)) {
            await loadInsights(state.insightPeriod, false);
          }
          return;
        }
        if (target.dataset.insightPeriod) {
          await loadInsights(target.dataset.insightPeriod, false);
          return;
        }
        if (target.dataset.sessionFilter) { state.sessionFilter = target.dataset.sessionFilter; render(); return; }
        if (target.dataset.noteFilter) { state.noteFilter = target.dataset.noteFilter; render(); return; }

        const action = target.dataset.action;
        const id = target.dataset.id || '';

        if (action === 'insights-refresh') { await loadInsights(state.insightPeriod, true); return; }
        if (action === 'collect-brief') {
          state.briefLoading = true;
          render();
          const mode = target.dataset.mode || 'open';
          showToast(mode === 'close' ? '正在采集晚盘数据（约 15 秒）…' : '正在采集早盘数据（约 15 秒）…');
          const res = await rpc('today_collect', { mode });
          state.briefLoading = false;
          if (res?.ok) {
            state.todayBrief = res;
            if (Array.isArray(res.carryovers)) state.carryovers = res.carryovers;
            showToast(`采集完成，已刷新「${mode === 'close' ? '晚盘' : '早盘'}」概览`);
          } else {
            showToast(res?.collect?.stderr || res?.error || '采集失败，请检查日志');
          }
          render();
          return;
        }
        if (action === 'carry-toggle-all') {
          const hasOpen = state.carryovers.some((c) => !c.done);
          await Promise.all(
            state.carryovers
              .filter((c) => (hasOpen ? !c.done : c.done))
              .map((c) => rpc('carryover_update', { id: c.id, done: hasOpen }))
          );
          showToast(hasOpen ? '已全部勾选完成' : '已全部取消勾选');
          await refreshAll();
          return;
        }
        if (action === 'consolidate-routines') {
          const routines = state.sessions.filter((s) => s.is_routine && !s.archived);
          if (!routines.length) return;
          showToast(`正在收束并归档 ${routines.length} 个早晚盘会话…`);
          const res = await rpc('consolidate_routines', { conversation_ids: routines.map((s) => s.id) });
          if (res?.ok) {
            showToast(`已收束并归档 ${res.archived_count || 0} 个早晚盘会话`);
            await refreshAll();
          } else showToast(res?.error || '收束归档失败');
          return;
        }
        if (action === 'push-idea') {
          const idx = Number(target.dataset.idx);
          const item = (state.insights?.system_ideas || [])[idx];
          if (!item) return;
          showToast('正在写入系统看板…');
          const res = await rpc('insight_to_issue', item);
          if (res?.ok && res.issue_code) {
            state.pushedIdeas[`${state.insightPeriod}_${idx}`] = res.issue_code;
            showToast(`已转入系统看板：${res.issue_code}`);
            render();
          } else showToast(res?.error || '写入系统看板失败');
          return;
        }

        if (action === 'toggle-right-col') {
          state.geom.rightCollapsed = !state.geom.rightCollapsed;
          saveJson(GEOM_KEY, state.geom);
          render();
          return;
        }
        if (action === 'toggle-settings') { state.settingsOpen = !state.settingsOpen; render(); return; }
        if (action === 'note-edit-open') {
          state.openCardMenuId = '';
          const n = state.notes.find((x) => x.id === id);
          if (!n) return;
          state.editingNoteId = id;
          state.editNoteDraft = n.content || '';
          state.editNoteTag = n.tag || '';
          render();
          const ta = root.querySelector('[data-input="edit-note-content"]');
          if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
          return;
        }
        if (action === 'note-edit-cancel') { state.editingNoteId = ''; render(); return; }
        if (action === 'note-edit-save') {
          const ta = root.querySelector('[data-input="edit-note-content"]');
          const tagInp = root.querySelector('[data-input="edit-note-tag"]');
          const content = (ta?.value || '').trim();
          const tag = (tagInp?.value || '').trim();
          if (!content) { showToast('便签内容不能为空'); return; }
          const res = await rpc('note_update', { id, content, tag });
          if (res?.ok) {
            state.editingNoteId = '';
            showToast('已更新便签');
            await refreshAll();
          } else showToast(res?.error || '保存失败');
          return;
        }
        if (action === 'close') { close(); return; }
        if (action === 'refresh') { await refreshAll(); return; }
        if (action === 'toggle-hide-pinned') { state.hidePinned = !state.hidePinned; render(); return; }
        if (action === 'toggle-carry') { state.carryOpen = !state.carryOpen; render(); return; }
        if (action === 'toggle-pin-widget') {
          state.pinWidget.pinned = !state.pinWidget.pinned;
          state.pinWidget.collapsed = false;
          saveJson(PIN_KEY, state.pinWidget);
          render();
          showToast(state.pinWidget.pinned ? '已钉为最前端浮动便签卡' : '已取消浮动钉住');
          return;
        }
        if (action === 'pin-collapse') {
          state.pinWidget.collapsed = !state.pinWidget.collapsed;
          saveJson(PIN_KEY, state.pinWidget);
          render();
          return;
        }
        if (action === 'pin-open-main') { open(); return; }
        if (action === 'open-detail') { if (id) await openSessionDetail(id); return; }
        if (action === 'detail-back') { state.selectedSessionId = ''; state.selectedDetail = null; state.renamingInDetail = false; render(); return; }
        if (action === 'detail-rename-open') {
          const d = state.selectedDetail;
          state.renamingInDetail = true;
          state.renameDraft = (d && (d.suggested_title || d.exact_title || d.title)) || '';
          render();
          const inp = root.querySelector('[data-input="rename-draft"]');
          if (inp) { inp.focus(); inp.select(); }
          return;
        }
        if (action === 'rename-cancel') { state.renamingInDetail = false; render(); return; }
        if (action === 'rename-save') {
          const inp = root.querySelector('[data-input="rename-draft"]');
          const newTitle = (inp ? inp.value : state.renameDraft).trim();
          if (!newTitle) return;
          const res = await rpc('session_rename', { conversation_id: id, title: newTitle });
          if (res?.ok) {
            state.renamingInDetail = false;
            showToast('已更新会话标题');
            await refreshAll();
            if (state.selectedSessionId === id) await openSessionDetail(id);
          } else showToast(res?.error || '改名失败');
          return;
        }
        if (action === 'card-menu-toggle') {
          e.stopPropagation();
          state.openCardMenuId = state.openCardMenuId === id ? '' : id;
          render();
          return;
        }
        if (action === 'note-menu-toggle') {
          e.stopPropagation();
          const key = `note:${id}`;
          state.openCardMenuId = state.openCardMenuId === key ? '' : key;
          render();
          return;
        }
        if (action === 'card-start-select') {
          e.stopPropagation();
          state.openCardMenuId = '';
          state.selectMode = true;
          if (id && !state.selectedIds.includes(id)) state.selectedIds = state.selectedIds.concat([id]);
          render();
          return;
        }
        if (action === 'card-to-note') {
          e.stopPropagation();
          state.openCardMenuId = '';
          const s = state.sessions.find((x) => x.id === id);
          if (!s) return;
          const content = `【任务备忘】${s.title}\n最新走向：${s.current_direction || s.origin_topic || s.summary || '—'}`;
          const res = await rpc('note_add', { content, tag: s.project_label || '任务', pinned: false, source: 'card-menu' });
          if (res?.ok) {
            showToast('已将任务摘要存进思维行囊');
            await refreshAll();
          }
          return;
        }
        if (action === 'card-summarize') {
          e.stopPropagation();
          state.openCardMenuId = '';
          const s = state.sessions.find((x) => x.id === id);
          if (!s) return;
          showToast('正在提取任务脉络并生成总结会话…');
          const res = await rpc('sessions_handoff_create', {
            conversation_ids: [id],
            focus_note: '请帮我把这一个任务的完整过程做一次清晰总结：1）最终达成了什么结论/产出；2）踩了哪些坑；3）还留有哪些未完成的后续事项。',
            title: `总结：${String(s.title || '').slice(0, 14)}`,
          });
          if (res?.ok && res.conversation_id) {
            showToast('已生成总结会话，正在跳转');
            if (typeof onNavigate === 'function') onNavigate(res.conversation_id);
          } else showToast(res?.error || '生成总结失败');
          return;
        }
        if (action === 'toggle-select-mode') {
          state.selectMode = !state.selectMode;
          if (!state.selectMode) {
            state.selectedIds = [];
            state.handoffModalOpen = false;
          }
          render();
          return;
        }
        if (action === 'session-toggle-select') {
          e.stopPropagation();
          if (!id) return;
          const idx = state.selectedIds.indexOf(id);
          const nowSelected = idx === -1;
          if (nowSelected) {
            state.selectedIds = state.selectedIds.concat([id]);
          } else {
            state.selectedIds = state.selectedIds.filter((x) => x !== id);
          }
          // 若当前在汇总确认页里移除，走完整重绘；在任务列表页走零重绘原地切换，0ms 瞬时响应
          if (state.handoffModalOpen) {
            if (!state.selectedIds.length) state.handoffModalOpen = false;
            render();
            return;
          }
          const cardEl = root.querySelector(`[data-session-card="${CSS.escape(id)}"]`);
          if (cardEl) {
            cardEl.classList.toggle('selected', nowSelected);
            const chkEl = cardEl.querySelector('.dsh-circle-chk');
            if (chkEl) chkEl.classList.toggle('on', nowSelected);
          }
          const cntEl = root.querySelector('[data-select-count]');
          if (cntEl) {
            cntEl.textContent = state.selectedIds.length > 0 ? `已选 ${state.selectedIds.length} 个任务` : '点选要汇总的任务';
          }
          const btnEl = root.querySelector('[data-handoff-btn]');
          if (btnEl) btnEl.disabled = state.selectedIds.length === 0;
          return;
        }
        if (action === 'session-clear-select') {
          state.selectMode = false;
          state.selectedIds = [];
          state.handoffModalOpen = false;
          render();
          return;
        }
        if (action === 'handoff-open') {
          if (!state.selectedIds.length) return;
          state.handoffModalOpen = true;
          render();
          const ta = root.querySelector('[data-input="handoff-focus"]');
          if (ta) ta.focus();
          return;
        }
        if (action === 'handoff-close') {
          state.handoffModalOpen = false;
          render();
          return;
        }
        if (action === 'handoff-submit') {
          if (!state.selectedIds.length || state.handoffSubmitting) return;
          const ta = root.querySelector('[data-input="handoff-focus"]');
          const ti = root.querySelector('[data-input="handoff-title"]');
          const focusNote = (ta ? ta.value : state.handoffFocus).trim();
          const customTitle = (ti ? ti.value : state.handoffTitle).trim();
          state.handoffFocus = focusNote;
          state.handoffTitle = customTitle;
          state.handoffSubmitting = true;
          render();
          showToast(`正在汇总 ${state.selectedIds.length} 个会话并创建新对话…`);
          const res = await rpc('sessions_handoff_create', {
            conversation_ids: state.selectedIds,
            focus_note: focusNote,
            title: customTitle,
          });
          state.handoffSubmitting = false;
          if (res?.ok && res.conversation_id) {
            state.selectMode = false;
            state.selectedIds = [];
            state.handoffModalOpen = false;
            state.handoffFocus = '';
            state.handoffTitle = '';
            showToast('汇总 Handoff 新会话已创建，正在跳转');
            if (typeof onNavigate === 'function') onNavigate(res.conversation_id);
            else await refreshAll();
          } else {
            showToast(res?.error || '创建汇总会话失败');
            render();
          }
          return;
        }
        if (action === 'open-conv') {
          e.stopPropagation();
          if (id && typeof onNavigate === 'function') onNavigate(id);
          return;
        }
        if (action === 'session-pin') {
          e.stopPropagation();
          state.openCardMenuId = '';
          const s = state.sessions.find((x) => x.id === id);
          if (!s) return;
          const res = await rpc('session_pin', { conversation_id: id, pinned: !s.pinned });
          if (res?.ok) {
            showToast(s.pinned ? '已取消置顶' : '已置顶该会话');
            await refreshAll();
          } else showToast(res?.error || '置顶操作失败');
          return;
        }
        if (action === 'session-archive') {
          e.stopPropagation();
          state.openCardMenuId = '';
          const res = await rpc('session_archive', { conversation_id: id, archived: true });
          if (res?.ok) {
            if (state.selectedSessionId === id) {
              state.selectedSessionId = '';
              state.selectedDetail = null;
            }
            showToast('已归档该会话');
            await refreshAll();
          } else showToast(res?.error || '归档失败');
          return;
        }
        if (action === 'session-auto-rename') {
          e.stopPropagation();
          state.openCardMenuId = '';
          if (!id || state.autoRenamingId) return;
          state.autoRenamingId = id;
          render();
          showToast('正在用模型生成中文标题…');
          const res = await rpc('session_auto_rename', { conversation_id: id });
          state.autoRenamingId = '';
          if (res?.ok && res.title) {
            showToast(`已重命名为：${res.title}`);
            await refreshAll();
          } else {
            showToast(res?.error || '自动命名失败');
            render();
          }
          return;
        }
        if (action === 'sync-carry') {
          const res = await rpc('carryovers_refresh', {});
          if (res?.ok) {
            state.carryovers = res.carryovers || [];
            showToast(`已从专注区同步 ${res.sync?.imported || 0} 条待接续事项`);
            render();
          }
          return;
        }
        if (action === 'carry-toggle') {
          const item = state.carryovers.find((c) => c.id === id);
          if (item) { await rpc('carryover_update', { id, done: !item.done }); await refreshAll(); }
          return;
        }
        if (action === 'inbox-todo-toggle') {
          const item = (state.todayBrief?.inbox_todos || []).find((t) => t.uid === id);
          if (item) {
            const res = await rpc('inbox_todo_done', { uid: id, done: !item.done });
            if (res?.ok) {
              showToast(item.done ? '已恢复收件箱待办' : '已同步标记收件箱待办完成');
              await refreshAll();
            } else showToast(res?.error || '同步收件箱失败');
          }
          return;
        }
        if (action === 'inbox-todo-start') {
          const item = (state.todayBrief?.inbox_todos || []).find((t) => t.uid === id);
          if (item) {
            const prompt = `处理来自收件箱的待办：${item.title}\n来源：${item.context}\n请先核对相关背景并给出推进方案。`;
            await launchNewSession({ title: item.title.slice(0, 18), prompt });
          }
          return;
        }
        if (action === 'handoff-start') {
          const idx = Number(target.dataset.idx);
          const item = (state.todayBrief?.handoffs || [])[idx];
          if (item) {
            const prompt = `接续推进今天的交接事项（Handoff）：${item.title}\n来源文件：${item.source}\n请先读一下对应交接背景再开始处理。`;
            await launchNewSession({ title: item.title.slice(0, 18), prompt });
          }
          return;
        }
        if (action === 'handoff-ignore') {
          const idx = Number(target.dataset.idx);
          const item = (state.todayBrief?.handoffs || [])[idx];
          if (item) {
            state.ignoredHandoffs[handoffKey(item)] = true;
            saveJson(IGNORED_HANDOFFS_KEY, state.ignoredHandoffs);
            showToast('已忽略该条交接');
            render();
          }
          return;
        }
        if (action === 'toggle-done-todos') {
          state.showDoneTodos = !state.showDoneTodos;
          render();
          return;
        }
        if (action === 'toggle-yesterday-sessions') {
          state.showYesterdaySessions = !state.showYesterdaySessions;
          render();
          return;
        }
        if (action === 'yesterday-ignore') {
          if (id) {
            state.ignoredYesterday[id] = true;
            saveJson(IGNORED_YESTERDAY_KEY, state.ignoredYesterday);
            showToast('已忽略该条历史对话');
            render();
          }
          return;
        }
        if (action === 'carry-start') {
          const item = state.carryovers.find((c) => c.id === id);
          if (item) {
            const prompt = `接续推进这项遗留任务：${item.title}${item.context ? `\n背景：${item.context}` : ''}\n请先核对相关文件与现状，给出下一步动作。`;
            await launchNewSession({ title: item.title.slice(0, 18), prompt, carryoverId: item.id });
          }
          return;
        }
        if (action === 'tag-drop-toggle') {
          e.stopPropagation();
          state.tagDropOpen = !state.tagDropOpen;
          render();
          return;
        }
        if (action === 'tag-pick') {
          e.stopPropagation();
          state.noteDraftTag = target.dataset.tag || '';
          state.tagDropOpen = false;
          render();
          return;
        }
        if (action === 'note-save' || action === 'pin-note-save') {
          const isPin = action.startsWith('pin-');
          const ta = root.querySelector(isPin ? '[data-input="pin-note-content"]' : '[data-input="note-content"]');
          const tagInp = isPin ? null : root.querySelector('[data-input="note-tag"]');
          const content = (ta?.value || '').trim();
          const tag = (tagInp ? tagInp.value : state.noteDraftTag || '').trim();
          if (!content) { showToast('先写点内容再存入'); return; }
          if (tag && typeof state.tagColors[tag] !== 'number') {
            state.tagColors[tag] = Math.floor(Math.random() * TAG_PALETTE.length);
            saveJson(TAG_COLORS_KEY, state.tagColors);
          }
          const res = await rpc('note_add', { content, tag, pinned: false, source: isPin ? 'pin-widget' : 'ui' });
          if (res?.ok && res.note) {
            if (ta) ta.value = '';
            state.noteDraftTag = '';
            state.tagDropOpen = false;
            showToast('已存入思维行囊');
            await refreshAll();
          }
          return;
        }
        if (action === 'note-start') {
          const n = state.notes.find((x) => x.id === id);
          if (!n) return;
          const title = (n.tag ? `${n.tag}：` : '') + n.content.replace(/\s+/g, ' ').slice(0, 14);
          const prompt = `从思维行囊带入以下便签内容，请围绕它帮我展开处理：\n\n${n.content}`;
          await launchNewSession({ title, prompt, noteId: n.id });
          return;
        }
        if (action === 'note-copy') {
          state.openCardMenuId = '';
          const n = state.notes.find((x) => x.id === id);
          if (n && navigator.clipboard) navigator.clipboard.writeText(n.content).then(() => showToast('已复制便签内容')).catch(() => {});
          render();
          return;
        }
        if (action === 'note-pin') {
          state.openCardMenuId = '';
          const n = state.notes.find((x) => x.id === id);
          if (n) { await rpc('note_update', { id, pinned: !n.pinned }); await refreshAll(); }
          return;
        }
        if (action === 'note-archive') {
          state.openCardMenuId = '';
          const n = state.notes.find((x) => x.id === id);
          if (n) { await rpc('note_update', { id, status: n.status === 'archived' ? 'active' : 'archived' }); await refreshAll(); }
          return;
        }
        if (action === 'note-delete') {
          state.openCardMenuId = '';
          await rpc('note_delete', { id });
          showToast('已删除便签');
          await refreshAll();
          return;
        }
        if (action === 'digest-notes') {
          const active = state.notes.filter((n) => n.status === 'active');
          if (!active.length) { showToast('当前没有待整理的灵感碎片'); return; }
          const listText = active.map((n, i) => `${i + 1}. ${n.tag ? `[${n.tag}] ` : ''}${n.content}`).join('\n');
          const prompt = `以下是今天「思维行囊」里记录的 ${active.length} 条灵感碎片，已按今日时间尺度提交给你（Harness 主人格）做归纳梳理。\n\n请按「值得沉淀的规则或方法论」「可推进的项目想法」「备忘参考」三类帮我归纳清楚，并给出后续落位建议。注意：这些灵感碎片仍保留在思维行囊中，不要擅自归档或删除。\n\n${listText}`;
          showToast('正在整理今日灵感并提交给你的 Harness 主人格…');
          const res = await rpc('start_conversation', { title: '今日灵感整理', prompt });
          if (!res || !res.ok || !res.conversation_id) {
            showToast(res?.error || '提交失败，请稍后再试');
            return;
          }
          showToast('今日灵感已整理并提交给你的 Harness 主人格，原灵感仍保留在行囊中');
          if (typeof onNavigate === 'function') {
            setTimeout(() => onNavigate(res.conversation_id), 900);
          }
          return;
        }
      };

      // 长按任意会话卡片（420ms）自动激活多选模式
      root.querySelectorAll('[data-session-card]').forEach((card) => {
        if (state.selectMode) return;
        let timer = null;
        let sx = 0;
        let sy = 0;
        const cancel = () => {
          if (timer) { clearTimeout(timer); timer = null; }
          card.classList.remove('pressing');
        };
        card.onpointerdown = (e) => {
          if (e.button !== 0 || e.target.closest('button')) return;
          sx = e.clientX;
          sy = e.clientY;
          card.classList.add('pressing');
          timer = setTimeout(() => {
            timer = null;
            card.classList.remove('pressing');
            state.suppressClickUntil = Date.now() + 320;
            const cid = card.dataset.sessionCard;
            state.selectMode = true;
            if (cid && !state.selectedIds.includes(cid)) {
              state.selectedIds = state.selectedIds.concat([cid]);
            }
            render();
            showToast('已进入多选模式，继续点选或点「汇总 Handoff」');
          }, 420);
        };
        card.onpointermove = (e) => {
          if (timer && (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8)) cancel();
        };
        card.onpointerup = cancel;
        card.onpointerleave = cancel;
        card.onpointercancel = cancel;
      });

      const sSearch = root.querySelector('[data-input="session-search"]');
      if (sSearch) {
        sSearch.oninput = (e) => {
          state.sessionQuery = e.target.value;
          render();
          const el = root.querySelector('[data-input="session-search"]');
          if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
        };
      }
      const nSearch = root.querySelector('[data-input="note-search"]');
      if (nSearch) {
        nSearch.oninput = (e) => {
          state.noteQuery = e.target.value;
          render();
          const el = root.querySelector('[data-input="note-search"]');
          if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
        };
      }
      const carryNew = root.querySelector('[data-input="carry-new"]');
      if (carryNew) {
        carryNew.onkeydown = async (e) => {
          if (e.key === 'Enter' && e.target.value.trim()) {
            const title = e.target.value.trim();
            e.target.value = '';
            await rpc('carryover_add', { title });
            await refreshAll();
          }
        };
      }
      const noteTagInp = root.querySelector('[data-input="note-tag"]');
      if (noteTagInp) {
        noteTagInp.onfocus = () => {
          if (!state.tagDropOpen) {
            state.tagDropOpen = true;
            render();
            const el = root.querySelector('[data-input="note-tag"]');
            if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
          }
        };
        noteTagInp.onclick = (e) => {
          e.stopPropagation();
          if (!state.tagDropOpen) {
            state.tagDropOpen = true;
            render();
            const el = root.querySelector('[data-input="note-tag"]');
            if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
          }
        };
        noteTagInp.oninput = (e) => { state.noteDraftTag = e.target.value; };
      }
      const noteTa = root.querySelector('[data-input="note-content"]');
      if (noteTa) {
        noteTa.onkeydown = (e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            const btn = root.querySelector('[data-action="note-save"]');
            if (btn) btn.click();
          }
        };
      }
      const pinTa = root.querySelector('[data-input="pin-note-content"]');
      if (pinTa) {
        pinTa.onkeydown = (e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            const btn = root.querySelector('[data-action="pin-note-save"]');
            if (btn) btn.click();
          }
        };
      }
      const editTa = root.querySelector('[data-input="edit-note-content"]');
      if (editTa) {
        editTa.onkeydown = (e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            const btn = root.querySelector('[data-action="note-edit-save"]');
            if (btn) btn.click();
          } else if (e.key === 'Escape') {
            state.editingNoteId = '';
            render();
          }
        };
      }
      const hfTa = root.querySelector('[data-input="handoff-focus"]');
      if (hfTa) {
        hfTa.oninput = (e) => { state.handoffFocus = e.target.value; };
        hfTa.onkeydown = (e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            const btn = root.querySelector('[data-action="handoff-submit"]');
            if (btn) btn.click();
          }
        };
      }
      const hfTi = root.querySelector('[data-input="handoff-title"]');
      if (hfTi) hfTi.oninput = (e) => { state.handoffTitle = e.target.value; };
      const renInp = root.querySelector('[data-input="rename-draft"]');
      if (renInp) {
        renInp.onkeydown = (e) => {
          if (e.key === 'Enter') {
            const btn = root.querySelector('[data-action="rename-save"]');
            if (btn) btn.click();
          } else if (e.key === 'Escape') {
            state.renamingInDetail = false;
            render();
          }
        };
      }
    }

    function open() {
      state.open = true;
      render();
      if (themeInst) themeInst.focus(); // 主题里有键盘操作，打开后把焦点放进面板
      if (onOpenChange) onOpenChange(true);
      refreshAll();
    }

    function close() {
      if (standalone) return;
      state.open = false;
      render();
      if (onOpenChange) onOpenChange(false);
    }

    function toggle() { if (state.open) close(); else open(); }
    function setSkin(skin) { state.skin = Object.assign({}, state.skin, skin || {}); applySkin(); }
    function containsTarget(target) {
      const shell = root.querySelector('[data-shell]');
      return Boolean(shell && shell.contains(target));
    }

    render();
    if (standalone || state.pinWidget.pinned) refreshAll();

    // Esc 先交给主题收起菜单、多选、详情；主题没有东西可收时返回 false，由外层关掉整个面板
    const handleEscape = () => Boolean(themeInst && state.open && themeInst.onEscape());
    return { open, close, toggle, isOpen: () => state.open, setSkin, refresh: refreshAll, containsTarget, handleEscape };
  }

  global.createSessionHubUI = createSessionHubUI;
})(window);
