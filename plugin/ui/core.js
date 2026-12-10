/* Daily Session Hub — Shared Core UI (Host Shadow DOM + Standalone Web UI) */
(function (global) {
  'use strict';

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
    if (typeof tsOrIso === 'number') {
      ms = tsOrIso > 1e12 ? tsOrIso : tsOrIso * 1000;
    } else {
      ms = Date.parse(String(tsOrIso));
    }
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
    const d = new Date(ms);
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  }

  function createSessionHubUI(opts) {
    const {
      mount,
      rpc,
      standalone = false,
      onNavigate = null,
      onOpenChange = null,
      onCountsChange = null,
    } = opts;

    const state = {
      open: standalone,
      loading: false,
      sessions: [],
      notes: [],
      carryovers: [],
      counts: { active_notes: 0, pinned_notes: 0, today_notes: 0, open_carryovers: 0 },
      sessionFilter: 'today', // today | all | running | pinned
      sessionQuery: '',
      noteFilter: 'active', // active | pinned | archived
      noteQuery: '',
      renamingId: '',
      renameDraft: '',
      carryOpen: true,
      skin: { look: 'mochi', pal: 'lavender', theme: 'light' },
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

    function applySkin() {
      root.setAttribute('data-look', state.skin.look || 'mochi');
      root.setAttribute('data-pal', state.skin.pal || 'lavender');
      root.setAttribute('data-theme', state.skin.theme || 'light');
    }

    async function refreshAll() {
      state.loading = true;
      render();
      const [sRes, nRes, cRes] = await Promise.all([
        rpc('sessions_list', { pageSize: 60 }).catch(() => ({ ok: false })),
        rpc('notes_list', { status: 'all' }).catch(() => ({ ok: false })),
        rpc('carryovers_list', { include_done: true }).catch(() => ({ ok: false })),
      ]);
      if (sRes && sRes.ok && Array.isArray(sRes.sessions)) state.sessions = sRes.sessions;
      if (nRes && nRes.ok && Array.isArray(nRes.notes)) state.notes = nRes.notes;
      if (cRes && cRes.ok && Array.isArray(cRes.carryovers)) state.carryovers = cRes.carryovers;
      if (nRes && nRes.counts) {
        state.counts = nRes.counts;
        if (onCountsChange) onCountsChange(state.counts);
      }
      state.loading = false;
      render();
    }

    function filteredSessions() {
      const q = state.sessionQuery.trim().toLowerCase();
      return state.sessions.filter((s) => {
        if (state.sessionFilter === 'today' && !isTodayIso(s.update_time || s.create_time)) return false;
        if (state.sessionFilter === 'running' && s.run_state !== 'RUN_STATE_RUNNING') return false;
        if (state.sessionFilter === 'pinned' && !s.pinned) return false;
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
      if (noteId) {
        await rpc('note_update', { id: noteId, linked_conversation_id: res.conversation_id });
      }
      if (carryoverId) {
        await rpc('carryover_update', { id: carryoverId, linked_conversation_id: res.conversation_id });
      }
      if (typeof onNavigate === 'function') {
        onNavigate(res.conversation_id);
      } else {
        await refreshAll();
      }
    }

    function render() {
      applySkin();
      const sessions = filteredSessions();
      const notes = filteredNotes();
      const openCarries = state.carryovers.filter((c) => !c.done);
      const todayCount = state.sessions.filter((s) => isTodayIso(s.update_time || s.create_time)).length;
      const activeNotesCount = state.notes.filter((n) => n.status === 'active').length;

      root.innerHTML = `
        <div class="dsh-backdrop${state.open ? ' open' : ''}" data-action="backdrop">
          <div class="dsh-shell" role="dialog" aria-label="思维行囊">
            <header class="dsh-header">
              <div class="dsh-brand">
                <span class="dsh-brand-icon">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                </span>
                <div>
                  <h2 class="dsh-title">思维行囊</h2>
                  <div class="dsh-sub">任务管理 · 临时便签与一键新会话</div>
                </div>
              </div>
              <div class="dsh-header-actions">
                <button type="button" class="dsh-btn soft" data-action="digest-notes">日结沉淀今日便签</button>
                <button type="button" class="dsh-btn" data-action="refresh">${state.loading ? '刷新中…' : '刷新'}</button>
                ${standalone ? '' : '<button type="button" class="dsh-btn ghost" data-action="close" title="关闭 (Esc)">✕</button>'}
              </div>
            </header>

            <div class="dsh-main">
              <!-- 左主区：任务管理（Session 总管 + 今日接续） -->
              <section class="dsh-col dsh-col-left">
                <div class="dsh-col-head">
                  <div class="dsh-col-title">
                    <span>任务管理</span>
                    <span class="dsh-pill-count">今日 ${todayCount}</span>
                  </div>
                  <button type="button" class="dsh-btn xs ghost" data-action="toggle-carry">
                    ${state.carryOpen ? '收起接续' : `展开接续 (${openCarries.length})`}
                  </button>
                </div>

                <div class="dsh-toolbar">
                  <div class="dsh-tabs">
                    <button type="button" class="dsh-tab${state.sessionFilter === 'today' ? ' active' : ''}" data-session-filter="today">今日</button>
                    <button type="button" class="dsh-tab${state.sessionFilter === 'all' ? ' active' : ''}" data-session-filter="all">全部</button>
                    <button type="button" class="dsh-tab${state.sessionFilter === 'running' ? ' active' : ''}" data-session-filter="running">运行中</button>
                    <button type="button" class="dsh-tab${state.sessionFilter === 'pinned' ? ' active' : ''}" data-session-filter="pinned">已置顶</button>
                  </div>
                  <input class="dsh-search" type="search" placeholder="搜会话标题、项目或走向…" value="${esc(state.sessionQuery)}" data-input="session-search" />
                </div>

                <div class="dsh-scroll">
                  ${state.carryOpen ? `
                    <div class="dsh-carry-box">
                      <div class="dsh-carry-head">
                        <span>今日接续 · 遗留启动 (${openCarries.length})</span>
                        <button type="button" class="dsh-btn xs ghost" data-action="sync-carry">从专注区同步</button>
                      </div>
                      ${state.carryovers.length === 0 ? '<div class="dsh-carry-meta">暂无待接续遗留项，可从 00_专注区同步或直接添加。</div>' : state.carryovers.slice(0, 6).map((c) => `
                        <div class="dsh-carry-item${c.done ? ' done' : ''}">
                          <input type="checkbox" ${c.done ? 'checked' : ''} data-action="carry-toggle" data-id="${esc(c.id)}" />
                          <div class="dsh-carry-text">
                            <div>${esc(c.title)}</div>
                            ${c.context ? `<div class="dsh-carry-meta">${esc(c.context)}</div>` : ''}
                          </div>
                          ${c.linked_conversation_id ? `<button type="button" class="dsh-btn xs ghost" data-action="open-conv" data-id="${esc(c.linked_conversation_id)}">直达</button>` : ''}
                          <button type="button" class="dsh-btn xs soft" data-action="carry-start" data-id="${esc(c.id)}">开新会话</button>
                        </div>
                      `).join('')}
                      <div class="dsh-carry-add">
                        <input class="dsh-search" type="text" placeholder="补一条待接续事项，回车添加…" data-input="carry-new" />
                      </div>
                    </div>
                  ` : ''}

                  ${sessions.length === 0 ? `
                    <div class="dsh-empty">当前筛选下没有会话。<br/>可以切换到「全部」，或从右侧便签一键生成新会话。</div>
                  ` : sessions.map((s) => `
                    <article class="dsh-card">
                      <div class="dsh-session-top" data-action="open-conv" data-id="${esc(s.id)}">
                        <div class="dsh-session-title-row">
                          <span class="dsh-dot${s.run_state === 'RUN_STATE_RUNNING' ? ' running' : ''}"></span>
                          <span class="dsh-session-title">${esc(s.title)}</span>
                          ${s.project_label ? `<span class="dsh-tag">${esc(s.project_label)}</span>` : ''}
                          ${s.drifted ? '<span class="dsh-tag warn">话题已延展</span>' : ''}
                        </div>
                        <span class="dsh-time">${esc(relTime(s.update_time || s.create_time))}</span>
                      </div>
                      ${s.current_direction && s.current_direction !== s.title ? `
                        <div class="dsh-session-dir" data-action="open-conv" data-id="${esc(s.id)}">走向：${esc(s.current_direction)}</div>
                      ` : ''}
                      ${state.renamingId === s.id ? `
                        <div class="dsh-rename-bar">
                          <input class="dsh-search" type="text" value="${esc(state.renameDraft)}" data-input="rename-draft" placeholder="输入新标题…" />
                          <button type="button" class="dsh-btn xs primary" data-action="rename-save" data-id="${esc(s.id)}">确认改名</button>
                          <button type="button" class="dsh-btn xs ghost" data-action="rename-cancel">取消</button>
                        </div>
                      ` : `
                        <div class="dsh-card-actions">
                          <div class="dsh-action-group">
                            <button type="button" class="dsh-btn xs soft" data-action="open-conv" data-id="${esc(s.id)}">直达对话</button>
                            <button type="button" class="dsh-btn xs" data-action="rename-open" data-id="${esc(s.id)}">按走向改名</button>
                          </div>
                          <button type="button" class="dsh-btn xs ghost" data-action="session-pin" data-id="${esc(s.id)}">${s.pinned ? '取消置顶' : '置顶'}</button>
                        </div>
                      `}
                    </article>
                  `).join('')}
                </div>
              </section>

              <!-- 右常驻栏：便签行囊（一同查看 + 一键生成新会话） -->
              <section class="dsh-col">
                <div class="dsh-col-head">
                  <div class="dsh-col-title">
                    <span>便签行囊</span>
                    <span class="dsh-pill-count">${activeNotesCount}</span>
                  </div>
                </div>

                <div class="dsh-composer">
                  <textarea placeholder="随手记一条想法、常用话术或待处理片段…（⌘+Enter 保存）" data-input="note-content"></textarea>
                  <div class="dsh-composer-foot">
                    <input class="dsh-tag-input" type="text" placeholder="标签（可选）" data-input="note-tag" />
                    <div class="dsh-action-group">
                      <button type="button" class="dsh-btn xs" data-action="note-save-start">存并开新会话</button>
                      <button type="button" class="dsh-btn xs primary" data-action="note-save">存进囊中</button>
                    </div>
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

                <div class="dsh-scroll">
                  ${notes.length === 0 ? `
                    <div class="dsh-empty">行囊里还是空的。<br/>在上方随手写一条，随时可一键生成新会话。</div>
                  ` : notes.map((n) => `
                    <article class="dsh-card">
                      <div class="dsh-note-meta">
                        <div class="dsh-action-group">
                          ${n.pinned ? '<span class="dsh-tag">置顶</span>' : ''}
                          ${n.tag ? `<span class="dsh-tag neutral">${esc(n.tag)}</span>` : ''}
                        </div>
                        <span class="dsh-time">${esc(relTime(n.updated_at || n.created_at))}</span>
                      </div>
                      <div class="dsh-note-body">${esc(n.content)}</div>
                      <div class="dsh-card-actions">
                        <div class="dsh-action-group">
                          <button type="button" class="dsh-btn xs primary" data-action="note-start" data-id="${esc(n.id)}">一键新会话</button>
                          ${n.linked_conversation_id ? `<button type="button" class="dsh-btn xs soft" data-action="open-conv" data-id="${esc(n.linked_conversation_id)}">去会话</button>` : ''}
                        </div>
                        <div class="dsh-action-group">
                          <button type="button" class="dsh-btn xs ghost" data-action="note-copy" data-id="${esc(n.id)}">复制</button>
                          <button type="button" class="dsh-btn xs ghost" data-action="note-pin" data-id="${esc(n.id)}">${n.pinned ? '取消置顶' : '置顶'}</button>
                          <button type="button" class="dsh-btn xs ghost" data-action="note-archive" data-id="${esc(n.id)}">${n.status === 'archived' ? '恢复' : '归档'}</button>
                          <button type="button" class="dsh-btn xs ghost" data-action="note-delete" data-id="${esc(n.id)}">删</button>
                        </div>
                      </div>
                    </article>
                  `).join('')}
                </div>
              </section>
            </div>
          </div>
        </div>
      `;

      bindEvents();
    }

    function bindEvents() {
      root.onclick = async (e) => {
        const target = e.target.closest('[data-action], [data-session-filter], [data-note-filter]');
        if (!target) return;

        if (target.dataset.sessionFilter) {
          state.sessionFilter = target.dataset.sessionFilter;
          render();
          return;
        }
        if (target.dataset.noteFilter) {
          state.noteFilter = target.dataset.noteFilter;
          render();
          return;
        }

        const action = target.dataset.action;
        const id = target.dataset.id || '';

        if (action === 'backdrop' && e.target === target && !standalone) {
          close();
          return;
        }
        if (action === 'close') {
          close();
          return;
        }
        if (action === 'refresh') {
          await refreshAll();
          return;
        }
        if (action === 'toggle-carry') {
          state.carryOpen = !state.carryOpen;
          render();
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
          if (item) {
            await rpc('carryover_update', { id, done: !item.done });
            await refreshAll();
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
        if (action === 'open-conv') {
          if (id && typeof onNavigate === 'function') {
            onNavigate(id);
          }
          return;
        }
        if (action === 'rename-open') {
          const s = state.sessions.find((x) => x.id === id);
          state.renamingId = id;
          state.renameDraft = (s && (s.suggested_title || s.title)) || '';
          render();
          const inp = root.querySelector('[data-input="rename-draft"]');
          if (inp) { inp.focus(); inp.select(); }
          return;
        }
        if (action === 'rename-cancel') {
          state.renamingId = '';
          render();
          return;
        }
        if (action === 'rename-save') {
          const inp = root.querySelector('[data-input="rename-draft"]');
          const newTitle = (inp ? inp.value : state.renameDraft).trim();
          if (!newTitle) return;
          const res = await rpc('session_rename', { conversation_id: id, title: newTitle });
          if (res?.ok) {
            state.renamingId = '';
            showToast('已更新会话标题');
            await refreshAll();
          } else {
            showToast(res?.error || '改名失败');
          }
          return;
        }
        if (action === 'session-pin') {
          const s = state.sessions.find((x) => x.id === id);
          if (s) {
            const res = await rpc('session_pin', { conversation_id: id, pinned: !s.pinned });
            if (res?.ok) await refreshAll();
          }
          return;
        }
        if (action === 'note-save' || action === 'note-save-start') {
          const ta = root.querySelector('[data-input="note-content"]');
          const tagInp = root.querySelector('[data-input="note-tag"]');
          const content = (ta?.value || '').trim();
          const tag = (tagInp?.value || '').trim();
          if (!content) { showToast('先写点内容再存'); return; }
          const res = await rpc('note_add', { content, tag, pinned: false, source: 'ui' });
          if (res?.ok && res.note) {
            if (ta) ta.value = '';
            if (tagInp) tagInp.value = '';
            if (action === 'note-save-start') {
              const title = (tag ? `${tag}：` : '') + content.replace(/\s+/g, ' ').slice(0, 14);
              const prompt = `从思维行囊带入一条临时便签，请你顺着它展开处理：\n\n${content}`;
              await launchNewSession({ title, prompt, noteId: res.note.id });
            } else {
              showToast('已存进思维行囊');
              await refreshAll();
            }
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
          const n = state.notes.find((x) => x.id === id);
          if (n && navigator.clipboard) {
            navigator.clipboard.writeText(n.content).then(() => showToast('已复制便签内容')).catch(() => {});
          }
          return;
        }
        if (action === 'note-pin') {
          const n = state.notes.find((x) => x.id === id);
          if (n) {
            await rpc('note_update', { id, pinned: !n.pinned });
            await refreshAll();
          }
          return;
        }
        if (action === 'note-archive') {
          const n = state.notes.find((x) => x.id === id);
          if (n) {
            await rpc('note_update', { id, status: n.status === 'archived' ? 'active' : 'archived' });
            await refreshAll();
          }
          return;
        }
        if (action === 'note-delete') {
          await rpc('note_delete', { id });
          showToast('已删除便签');
          await refreshAll();
          return;
        }
        if (action === 'digest-notes') {
          const active = state.notes.filter((n) => n.status === 'active');
          if (!active.length) {
            showToast('当前没有待沉淀的活跃便签');
            return;
          }
          const listText = active.map((n, i) => `${i + 1}. ${n.tag ? `[${n.tag}] ` : ''}${n.content}`).join('\n');
          const prompt = `请帮我把今天「思维行囊」里暂存的 ${active.length} 条便签做一次日结沉淀，按「方法论/规则候选」「项目行动项」「可归档灵感」三类整理清楚，等我确认后再决定写入哪里：\n\n${listText}`;
          await launchNewSession({ title: '思维行囊日结沉淀', prompt });
          return;
        }
      };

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
      const renInp = root.querySelector('[data-input="rename-draft"]');
      if (renInp) {
        renInp.onkeydown = (e) => {
          if (e.key === 'Enter') {
            const btn = root.querySelector('[data-action="rename-save"]');
            if (btn) btn.click();
          } else if (e.key === 'Escape') {
            state.renamingId = '';
            render();
          }
        };
      }
    }

    function open() {
      state.open = true;
      render();
      if (onOpenChange) onOpenChange(true);
      refreshAll();
    }

    function close() {
      if (standalone) return;
      state.open = false;
      render();
      if (onOpenChange) onOpenChange(false);
    }

    function toggle() {
      if (state.open) close();
      else open();
    }

    function setSkin(skin) {
      state.skin = Object.assign({}, state.skin, skin || {});
      applySkin();
    }

    render();
    if (standalone) refreshAll();

    return {
      open,
      close,
      toggle,
      isOpen: () => state.open,
      setSkin,
      refresh: refreshAll,
    };
  }

  global.createSessionHubUI = createSessionHubUI;
})(window);
