/* 任务管理 · 主题运行时（Theme Kit）
   「外观」里除素白 / 蓝玻 / 暗夜三套配色之外的主题，会连页面结构和操作方式一起换。
   这个文件是它们共用的部分：把 core.js 里的真实数据整理成主题要用的形状，统一处理点击、键盘、拖放、提示条，
   并把每个操作接到真实的 rpc 上。每个主题自己只写怎么画（themes/<名字>.js）和长什么样（themes/<名字>.css）。
   没有注册任何主题时，这个文件不产生任何效果。 */
(function (global) {
  'use strict';

  const KIT = global.DSHThemeKit = global.DSHThemeKit || { themes: {} };
  KIT.register = function register(key, def) { KIT.themes[key] = Object.assign({ key }, def); };

  const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
  const DAY_SHIFT = 6 * 3600 * 1000; // 和 core.js 一致：凌晨 6 点切日
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const shortDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${+m[2]}/${+m[3]}` : ''; };
  const toMs = (v) => { if (!v) return 0; if (typeof v === 'number') return v > 1e12 ? v : v * 1000; const ms = Date.parse(String(v)); return Number.isNaN(ms) ? 0 : ms; };
  function relTime(v) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return shortDate(v);
    const ms = toMs(v); if (!ms) return '';
    const d = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (d < 60) return '刚刚'; if (d < 3600) return `${Math.floor(d / 60)} 分钟前`; if (d < 86400) return `${Math.floor(d / 3600)} 小时前`;
    const t = new Date(ms); return `${t.getMonth() + 1}/${t.getDate()}`;
  }
  const localParts = (v) => { const ms = toMs(v); if (!ms) return null; const t = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return { day: `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`, clock: `${p(t.getHours())}:${p(t.getMinutes())}` }; };
  const clock = (v) => { const p = localParts(v); return p ? p.clock : ''; };
  const dayOf = (v) => { if (/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return String(v); const p = localParts(v); return p ? p.day : ''; };
  const isToday = (v) => { const ms = toMs(v); if (!ms) return false; const a = new Date(ms - DAY_SHIFT); const b = new Date(Date.now() - DAY_SHIFT); return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); };
  function niceMax(v) { for (const s of [2, 4, 6, 8, 10, 20, 30, 40, 60, 80, 100, 150, 200, 300, 400, 600]) if (v <= s) return s; return Math.ceil(v / 500) * 500; }

  const ICONS = {
    bag: '<path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.9-3M4 13a8 8 0 0 0 14.9 3"/><path d="M5 4v4h4M19 20v-4h-4"/>',
    palette: '<circle cx="12" cy="12" r="8.5"/><circle cx="8.5" cy="10" r="1"/><circle cx="12" cy="7.8" r="1"/><circle cx="15.5" cy="10" r="1"/>',
    max: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    go: '<path d="M7 17 17 7M9 7h8v8"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    wand: '<path d="m5 19 10-10M14 4l.8 2.2L17 7l-2.2.8L14 10l-.8-2.2L11 7l2.2-.8L14 4ZM19 12l.5 1.5L21 14l-1.5.5L19 16l-.5-1.5L17 14l1.5-.5L19 12Z"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3-1-6ZM12 13v7"/>',
    archive: '<rect x="4" y="5" width="16" height="4" rx="1"/><path d="M6 9v10h12V9M10 13h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
    list: '<path d="M8 7h12M8 12h12M8 17h12"/><circle cx="4" cy="7" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="17" r="1"/>',
    pulse: '<path d="M3 12h4l2.5-7 4 14L16 12h5"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    check: '<path d="M5 12.5 10 17l9-10"/>',
  };
  const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;
  // 项目的识别标记：取名字的第一个字（英文取前两个字母）
  function mark(project) {
    const p = String(project || '').trim();
    if (!p || p === '未分类') return '<span class="pmark none" title="未归到项目">·</span>';
    const t = /^[A-Za-z]/.test(p) ? p.slice(0, 2) : p.slice(0, 1);
    return `<span class="pmark" title="${esc(p)}">${esc(t)}</span>`;
  }
  function turnsMeter(n) {
    const t = Number(n) || 0; const cells = Math.min(8, Math.max(1, Math.ceil(t / 5)));
    return `<span class="turns" data-tip="${t} 轮对话|每格 5 轮${t > 40 ? '，已超过 40 轮' : ''}">${'<i class="on"></i>'.repeat(cells)}${'<i></i>'.repeat(8 - cells)}<b>${t}</b></span>`;
  }
  function smooth(pts) {
    if (pts.length < 2) return '';
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i]; const [x1, y1] = pts[i + 1]; const mx = (x0 + x1) / 2; d += ` C${mx.toFixed(1)},${y0.toFixed(1)} ${mx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`; }
    return d;
  }
  const healthDefs = [
    { k: 'normal', lbl: '正常收敛', desc: '起点和走向一致，没有纠偏词' },
    { k: 'drifted', lbl: '话题延展', desc: '聊着聊着换了一件事' },
    { k: 'friction', lbl: '出现摩擦', desc: '出现过「不对」「重来」「报错」这类词' },
  ];
  function derive(ins) {
    const ch = ins.charts; const st = ins.stats; const daily = ch.daily;
    const peakDay = daily.reduce((a, b) => (b.work > a.work ? b : a), daily[0]);
    const peakHour = ch.hourly.indexOf(Math.max(...ch.hourly));
    const total = ch.work_total || 0; const h = ch.health; const pct = (k) => (total ? Math.round((h[k].count / total) * 100) : 0);
    const turnsTotal = daily.reduce((s, d) => s + d.turns, 0);
    const evening = ch.hourly.reduce((s, v, i) => s + ((i >= 18 || i < 2) ? v : 0), 0);
    return { ch, st, daily, peakDay, peakHour, total, h, pct, turnsTotal, eveningPct: total ? Math.round((evening / total) * 100) : 0 };
  }
  function healthList(ins, key, max = 5) {
    const b = ins.charts.health[key]; if (!b) return '';
    return `<div class="hlist">${b.sessions.slice(0, max).map((s) => `
      <div class="hrow">${mark(s.project)}<span class="todo-main"><b>${esc(s.origin)}</b><i>${shortDate(s.date)} · ${s.turns} 轮${(s.friction_hits || []).length ? ` · 提到「${s.friction_hits.slice(0, 2).join('」「')}」` : ''}</i></span><button class="btn" data-go="conv:${esc(s.id)}">${icon('go')}直达</button></div>`).join('')}
      ${b.count > max ? `<div class="hint">这一类共 ${b.count} 个，这里列最近 ${max} 个</div>` : ''}</div>`;
  }

  /* 把主题挂到一个容器上。api 由 core.js 提供：真实数据（state）、rpc、刷新、开新会话、跳转、关闭、换外观。 */
  KIT.mount = function mount({ host, themeKey, api }) {
    const def = KIT.themes[themeKey]; const st = api.state;
    const LS_KEY = `dsh-theme-${themeKey}-v1`;
    const saved = (() => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch { return {}; } })();
    const persist = (patch) => { Object.assign(saved, patch); try { localStorage.setItem(LS_KEY, JSON.stringify(saved)); } catch {} };

    const ALL = []; const TODAY = []; const D = { brief: {}, insights: {} };
    const detailCache = {}; const detailAsked = new Set();
    const S = {
      view: 'brief', period: st.insightPeriod || '7d', health: '', notesOpen: false, notesHidden: false,
      filter: 'today', q: '', detail: null, showPinned: false,
      pinned: new Set(), archived: new Set(), done: new Set(), extraTodos: [],
      notes: [], noteFilter: 'active', max: false, notesPop: false,
      sel: new Set(), selMode: false, handoff: null, menu: null, editNote: null,
      busy: '', skinMenu: false, pushed: {},
      x: {}, saved, persist,
    };

    // ── 真实数据 → 主题要用的形状 ──
    function syncData() {
      const sess = (st.sessions || []).filter((s) => !s.archived).map((s) => {
        const ft = Array.isArray(s.friction_turns) ? s.friction_turns : [];
        return Object.assign({}, s, { friction: ft.length > 0, friction_hits: [...new Set(ft.flatMap((x) => x[1] || []))] });
      }).sort((a, b) => toMs(b.update_time || b.create_time) - toMs(a.update_time || a.create_time));
      ALL.length = 0; ALL.push(...sess);
      TODAY.length = 0; TODAY.push(...sess.filter((s) => isToday(s.update_time || s.create_time)));
      S.pinned = new Set(sess.filter((s) => s.pinned).map((s) => s.id));
      S.archived = new Set();
      [...S.sel].forEach((id) => { if (!sess.some((s) => s.id === id)) S.sel.delete(id); });
      if (S.detail && !sess.some((s) => s.id === S.detail)) S.detail = null;
      D.brief = st.todayBrief || {};
      S.done = new Set(todos().filter((t) => t.done).map((t) => t.id));
      S.notes = (st.notes || []).map((n) => ({ id: String(n.id), content: n.content || '', tag: n.tag || '', pinned: !!n.pinned, status: n.status || 'active', time: relTime(n.updated_at || n.created_at), linked: n.linked_conversation_id || '' }));
      if (S.editNote && !S.notes.some((n) => n.id === S.editNote)) S.editNote = null;
      S.period = st.insightPeriod || S.period;
      D.insights = {}; if (st.insights) D.insights[st.insights.period || st.insightPeriod] = Object.assign({ period: st.insights.period || st.insightPeriod }, st.insights);
    }
    const cleanCtx = (c) => String(c || '').replace(/\{.*$/, '').replace(/[·\s]+$/, '');
    function todos() {
      const b = st.todayBrief || {};
      return [
        ...(Array.isArray(b.inbox_todos) ? b.inbox_todos : []).map((t) => ({ id: `i:${t.uid}`, kind: 'inbox', ref: t, t: t.title || '', c: cleanCtx(t.context), done: !!t.done })),
        ...(st.carryovers || []).slice(0, 8).map((c) => ({ id: `c:${c.id}`, kind: 'carry', ref: c, t: c.title || '', c: c.context || '', done: !!c.done })),
      ];
    }
    // 原界面里点过「忽略」的 Handoff 和昨日对话（存在 core.js 的 state 里），主题里同样不再列出
    const recents = () => ((st.todayBrief || {}).recent_sessions || []).filter((r) => !(st.ignoredYesterday || {})[r.id]).map((r) => Object.assign({}, r, { id: `r:${r.id}`, sid: r.id }));
    const handoffs = () => ((st.todayBrief || {}).handoffs || []).filter((h) => !(st.ignoredHandoffs || {})[`${h.source || ''}::${h.title || ''}`]);
    const routines = () => ALL.filter((x) => x.is_routine);
    const sessById = (id) => ALL.find((s) => s.id === id);
    // 逐轮内容：打开过详情的会话用后端给的逐轮摘要；没打开过的只知道第几轮出现了纠偏词
    function turnsOf(id) {
      const d = detailCache[id]; if (d && Array.isArray(d.turns)) return d.turns.map((t) => ({ t: t.text || '', f: t.friction || [], time: t.time || '' }));
      const s = sessById(id); if (!s) return [];
      const n = Math.min(Number(s.turn_count) || 0, 120); const flags = new Map((s.friction_turns || []).map((x) => [x[0], x[1] || []]));
      return Array.from({ length: n }, (_, i) => ({ t: '', f: flags.get(i) || [], time: '' }));
    }
    function detailOf(s0) {
      const d = detailCache[s0.id]; const o = s0.origin_topic || s0.title; const l = s0.current_direction || o; const n = Number(s0.turn_count) || 0;
      const fallback = n === 0 ? '这个会话没有本地对话记录，可以直达原窗口查看。' : n === 1 ? `本会话共 1 轮，起手任务为「${o}」。` : `${s0.project_label ? `归属「${s0.project_label}」，` : ''}共推进 ${n} 轮。最初从「${o}」切入，目前话题已推进到「${l}」。`;
      if (!d) return { overview: fallback, timeline: [], n, loading: detailAsked.has(s0.id) };
      return { overview: d.overview || fallback, timeline: (d.timeline || []).map((k, i) => ({ i: typeof k.index === 'number' ? k.index : i, stage: k.stage, time: k.time, text: k.text })), n, loading: false };
    }
    async function ensureDetail(id) {
      if (!id || detailCache[id] || detailAsked.has(id)) return; detailAsked.add(id);
      const res = await api.rpc('session_detail', { conversation_id: id }).catch(() => null);
      if (res && res.ok && res.detail) { detailCache[id] = res.detail; if (alive) paint(false); } else detailAsked.delete(id);
    }
    const startersOf = (s) => { const o = s.origin_topic || s.title; const n = s.current_direction || o; return [o === n ? `接着做：${n}` : `回到起点：${o}`, '先把这个会话到现在的结论列出来', s.turn_count > 25 ? '这个会话已经很长了，整理成交接文档再开新会话' : `接着刚才的走向：${n}`]; };
    const noteMatch = (n, f) => (f === 'archived' ? n.status === 'archived' : n.status === 'active' && (f !== 'pinned' || n.pinned));
    const notesOf = (f) => S.notes.filter((n) => noteMatch(n, f || S.noteFilter)).sort((a, b) => Number(b.pinned) - Number(a.pinned));
    function visibleSessions() {
      let arr = S.filter === 'today' ? TODAY : ALL;
      if (S.filter === 'running') arr = ALL.filter((s) => s.run_state === 'RUN_STATE_RUNNING');
      arr = arr.filter((s) => !S.archived.has(s.id));
      // 和原界面一致：默认不列常驻置顶的会话，点「只看置顶」才看它们
      arr = arr.filter((s) => (S.showPinned ? S.pinned.has(s.id) : !S.pinned.has(s.id)));
      const q = S.q.trim().toLowerCase();
      if (q) arr = arr.filter((s) => [s.title, s.project_label, s.origin_topic, s.current_direction].some((x) => String(x || '').toLowerCase().includes(q)));
      return arr.slice();
    }
    const menuItems = (s0) => [['open', '跳转对话'], ['sel', '多选此任务'], ['summarize', '总结此任务'], ['to-note', '存进思维行囊'], null, ['title', 'AI 中文命名'], ['pin', S.pinned.has(s0.id) ? '取消置顶' : '置顶任务'], ['archive', '归档任务']];
    const PERIODS = [['3d', '3 天'], ['7d', '一周'], ['30d', '一个月'], ['all', '更长']];
    const periodSeg = (ins) => `<div class="seg">${PERIODS.map(([k, l]) => `<button data-period="${k}" class="${(ins ? ins.period : S.period) === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;

    // ── 外壳 ──
    const app = document.createElement('div'); app.className = `dsht dsht-${themeKey}`; host.appendChild(app);
    const tabs = [['brief', '今日启动', 'sun'], ['sessions', '任务管理', 'list'], ['insights', '周期洞察', 'pulse']];
    app.innerHTML = `
      <div class="win" tabindex="-1">
        <header class="top" data-shell-drag title="按住拖动位置，双击恢复侧栏吸附">
          <h1>${esc(def.brand || '任务管理')}</h1>
          <nav class="nav">${tabs.map(([k, l, ic]) => `<button data-view="${k}">${icon(ic)}<span>${l}</span></button>`).join('')}</nav>
          <div class="top-actions">
            <button class="btn ghost" data-notes>${icon('bag')}<span>思维行囊</span><b data-notes-n></b></button>
            <button class="btn ghost" data-act="refresh" data-tip="刷新">${icon('refresh')}</button>
            <button class="btn ghost" data-act="skins" data-tip="外观">${icon('palette')}</button>
            ${api.standalone ? '' : `<button class="btn ghost" data-act="max" data-tip="铺满整个窗口">${icon('max')}</button><button class="btn ghost" data-act="close" data-tip="关闭|Esc">${icon('close')}</button>`}
          </div>
        </header>
        <div class="body"><main class="main"></main><aside class="notes"></aside></div>
        <div class="skin-menu" hidden></div>
      </div>
      <div class="toast"></div>
      <div class="tip"></div>`;
    const win = app.querySelector('.win'); const main = app.querySelector('.main'); const notesEl = app.querySelector('.notes');
    const toastEl = app.querySelector('.toast'); const tip = app.querySelector('.tip'); const skinMenu = app.querySelector('.skin-menu');
    let alive = true;

    let toastTimer = 0; let undoFn = null;
    function toast(msg, undo) {
      undoFn = undo || null;
      toastEl.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-undo>撤销</button>' : ''}`;
      toastEl.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), undo ? 4200 : 2600);
    }
    // 重画前记下正在输入的内容和光标，重画后放回去（数据刷新会触发重画）
    const FIELD_ATTRS = ['data-add-todo', 'data-search', 'data-note-text', 'data-note-tag', 'data-edit-text', 'data-edit-tag', 'data-handoff-focus', 'data-handoff-title'];
    function keepFields(box) {
      const active = app.getRootNode().activeElement; const out = [];
      FIELD_ATTRS.forEach((a) => { const el = box.querySelector(`[${a}]`); if (el) out.push({ a, v: el.value, f: el === active, s: el.selectionStart, e: el.selectionEnd }); });
      return (skip) => out.forEach((k) => { const el = box.querySelector(`[${k.a}]`); if (!el) return; if (!(skip || []).includes(k.a)) el.value = k.v; if (k.f) { el.focus(); try { el.setSelectionRange(k.s, k.e); } catch {} } });
    }
    function paintNotes(reset) {
      const restore = keepFields(notesEl);
      notesEl.innerHTML = (opts.renderNotes || (() => ''))(S);
      restore(reset);
      if (opts.afterNotes) opts.afterNotes(notesEl, S);
      app.querySelector('[data-notes-n]').textContent = S.notes.filter((n) => n.status === 'active').length || '';
    }
    function insightsHtml() {
      const ins = D.insights[S.period];
      if (!ins) return `<div class="toolbar"><span class="grow"></span>${periodSeg(null)}</div><div class="empty"><b>${st.insightsLoading ? '正在扫描本机历史会话…' : '还没有这个周期的洞察'}</b><span>${st.insightsLoading ? '第一次分析一个周期要几秒' : '点上面的周期就会开始分析'}</span></div>`;
      if (!ins.charts || !ins.charts.daily || !ins.charts.daily.length) return `<div class="toolbar"><span class="grow"></span>${periodSeg(ins)}</div><div class="empty"><b>${ins.charts ? '这个周期里没有会话记录' : '后台服务还是旧版本，没有图表数据'}</b><span>${ins.charts ? '换一个更长的周期看看' : '重启任务管理的后台服务后再打开这一页'}</span></div>`;
      return opts.renderInsights(ins, S);
    }
    function paint(animate, reset) {
      if (!alive) return;
      win.dataset.screen = S.view;
      const showNotes = opts.notesOverlay ? S.notesPop : (S.view === 'insights' ? S.notesOpen : !S.notesHidden);
      win.classList.toggle('notes-off', !showNotes); win.classList.toggle('busy', !!(st.loading || S.busy));
      app.querySelector('[data-notes]').setAttribute('aria-pressed', showNotes);
      app.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === S.view));
      const scs = animate ? [] : [...main.querySelectorAll('[data-keep], .scroll, .ins')].map((el) => [el.dataset.keep || '', el.scrollTop, el.scrollLeft]);
      const restore = keepFields(main);
      if (S.view === 'sessions') {
        const d = S.detail && sessById(S.detail); if (d) ensureDetail(d.id);
        main.innerHTML = (d && !opts.detailInline) ? opts.renderDetail(d, S) : opts.renderSessions(S);
      } else if (S.view === 'brief') main.innerHTML = opts.renderBrief(S);
      else main.innerHTML = insightsHtml();
      main.classList.toggle('fresh', !!animate);
      restore(reset);
      [...main.querySelectorAll('[data-keep], .scroll, .ins')].forEach((el, i) => { const k = scs.find((x, j) => (el.dataset.keep ? x[0] === el.dataset.keep : j === i)); if (k) { el.scrollTop = k[1]; el.scrollLeft = k[2]; } });
      paintNotes(reset);
      if (opts.afterPaint) opts.afterPaint(main, S, !!animate);
      if (S.view === 'insights' && opts.afterInsights) opts.afterInsights(main, S);
    }
    const go = (fn, animate) => { fn(); paint(animate); };
    const sessOf = (el) => { const r = el.closest('[data-id]'); return r ? sessById(r.dataset.id) : null; };

    // ── 真实操作 ──
    async function run(label, fn) {
      if (S.busy) return null; S.busy = label || '1'; win.classList.add('busy'); if (label) toast(label);
      try { return await fn(); } catch (err) { toast(String((err && err.message) || err || '操作失败')); return null; } finally { S.busy = ''; win.classList.remove('busy'); }
    }
    const ok = (res, failMsg) => { if (res && res.ok) return true; toast((res && res.error) || failMsg); return false; };
    function openConv(id) { if (!id) return; if (api.navigate) api.navigate(id); else toast('跳转对话需要在 Antigravity 里的任务管理使用'); }
    async function copyThenOpen(text, id) {
      if (text && navigator.clipboard) { try { await navigator.clipboard.writeText(text); toast('这句话已复制，到对话里粘贴就能接着聊'); } catch {} }
      openConv(id);
    }
    async function toggleTodo(id) {
      const item = todos().find((t) => t.id === id); if (!item) return;
      const done = !item.done; if (done) S.done.add(id); else S.done.delete(id); paint(false);
      const res = item.kind === 'inbox' ? await api.rpc('inbox_todo_done', { uid: item.ref.uid, done }) : await api.rpc('carryover_update', { id: item.ref.id, done });
      if (!ok(res, '同步待办状态失败')) { if (done) S.done.delete(id); else S.done.add(id); paint(false); return; }
      if (done) toast(item.kind === 'inbox' ? '已勾掉，并同步到收件箱' : '已勾掉');
      await api.refreshAll();
    }
    function startTodo(id) {
      const item = todos().find((t) => t.id === id); if (!item) return;
      if (item.kind === 'inbox') api.launchNewSession({ title: item.t.slice(0, 18), prompt: `处理来自收件箱的待办：${item.ref.title}\n来源：${item.ref.context}\n请先核对相关背景并给出推进方案。` });
      else api.launchNewSession({ title: item.t.slice(0, 18), prompt: `接续推进这项遗留任务：${item.ref.title}${item.ref.context ? `\n背景：${item.ref.context}` : ''}\n请先核对相关文件与现状，给出下一步动作。`, carryoverId: item.ref.id });
    }
    function startNote(noteId, extra) {
      const n = (st.notes || []).find((x) => String(x.id) === String(noteId)); if (!n) return;
      const title = (n.tag ? `${n.tag}：` : '') + String(n.content).replace(/\s+/g, ' ').slice(0, 14);
      api.launchNewSession({ title, prompt: `从思维行囊带入以下便签内容，请围绕它帮我展开处理：\n\n${n.content}${extra || ''}`, noteId: n.id });
    }
    async function addNote(openAfter) {
      const ta = notesEl.querySelector('[data-note-text]'); const text = ta ? ta.value.trim() : '';
      if (!text) { if (ta) ta.focus(); toast('先写点内容再保存'); return; }
      const tag = ((notesEl.querySelector('[data-note-tag]') || {}).value || '').trim().replace(/^#/, '');
      const res = await run('', () => api.rpc('note_add', { content: text, tag, pinned: false, source: `theme-${themeKey}` }));
      if (!ok(res, '保存便签失败')) return;
      ta.value = ''; const tg = notesEl.querySelector('[data-note-tag]'); if (tg) tg.value = ''; S.noteFilter = 'active';
      await api.refreshAll(); paintNotes(['data-note-text', 'data-note-tag']);
      const first = notesEl.querySelector('[data-nid]'); if (first) first.classList.add('just');
      toast('便签已存入思维行囊');
      if (openAfter && res.note) startNote(res.note.id);
    }
    async function submitHandoff() {
      const ids = [...S.sel]; if (!ids.length) { toast('先选至少一个会话'); return; }
      const h = S.handoff || { focus: '', title: '' };
      const res = await run(`正在汇总 ${ids.length} 个会话并创建新对话…`, () => api.rpc('sessions_handoff_create', { conversation_ids: ids, focus_note: String(h.focus || '').trim(), title: String(h.title || '').trim() }));
      if (!res) return;
      if (res.ok && res.conversation_id) { S.sel.clear(); S.selMode = false; S.handoff = null; paint(false); toast('已创建汇总新会话，正在跳转'); if (api.navigate) api.navigate(res.conversation_id); else api.refreshAll(); } else toast(res.error || '创建汇总会话失败');
    }
    async function sessionAct(act, s) {
      if (act === 'open') { S.menu = null; paint(false); openConv(s.id); return; }
      if (act === 'pin' || act === 'd-pin') { S.menu = null; const on = !S.pinned.has(s.id); const res = await run('', () => api.rpc('session_pin', { conversation_id: s.id, pinned: on })); if (ok(res, '置顶失败')) { toast(on ? '已置顶，可以在「只看置顶」里找到它' : '已取消置顶'); await api.refreshAll(); } return; }
      if (act === 'archive') { S.menu = null; const res = await run('', () => api.rpc('session_archive', { conversation_id: s.id, archived: true })); if (ok(res, '归档失败')) { S.sel.delete(s.id); if (S.detail === s.id) S.detail = null; toast('已归档该会话', async () => { const back = await api.rpc('session_archive', { conversation_id: s.id, archived: false }); if (ok(back, '撤销归档失败')) api.refreshAll(); }); await api.refreshAll(); } return; }
      if (act === 'title' || act === 'd-title') { S.menu = null; paint(false); const res = await run('正在用模型生成中文标题…', () => api.rpc('session_auto_rename', { conversation_id: s.id })); if (res && res.ok && res.title) { toast(`已重命名为：${res.title}`); await api.refreshAll(); } else if (res) toast(res.error || '自动命名失败'); return; }
      if (act === 'summarize') {
        S.menu = null; paint(false);
        const res = await run('正在提取任务脉络并生成总结会话…', () => api.rpc('sessions_handoff_create', { conversation_ids: [s.id], focus_note: '请帮我把这一个任务的完整过程做一次清晰总结：1）最终达成了什么结论/产出；2）踩了哪些坑；3）还留有哪些未完成的后续事项。', title: `总结：${String(s.title || '').slice(0, 14)}` }));
        if (res && res.ok && res.conversation_id) { toast('已生成总结会话，正在跳转'); if (api.navigate) api.navigate(res.conversation_id); } else if (res) toast(res.error || '生成总结失败');
        return;
      }
      if (act === 'to-note') {
        S.menu = null;
        const res = await run('', () => api.rpc('note_add', { content: `【任务备忘】${s.title}\n最新走向：${s.current_direction || s.origin_topic || s.summary || '—'}`, tag: s.project_label || '任务', pinned: false, source: 'card-menu' }));
        if (ok(res, '存进思维行囊失败')) { toast('已将任务摘要存进思维行囊'); await api.refreshAll(); }
      }
    }
    async function noteAct(act, note, box) {
      const id = note.id;
      if (act === 'start') { startNote(id); return; }
      if (act === 'open-linked') { openConv(note.linked); return; }
      if (act === 'copy') { if (navigator.clipboard) navigator.clipboard.writeText(note.content).then(() => toast('已复制便签内容')).catch(() => {}); return; }
      if (act === 'edit') { S.editNote = id; paintNotes(['data-edit-text', 'data-edit-tag']); const ta = notesEl.querySelector('[data-edit-text]'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } return; }
      let res = null;
      if (act === 'edit-save') {
        const tx = box.querySelector('[data-edit-text]').value.trim(); if (!tx) { toast('内容不能为空'); return; }
        const tg = box.querySelector('[data-edit-tag]');
        res = await run('', () => api.rpc('note_update', { id, content: tx, tag: tg ? tg.value.trim().replace(/^#/, '') : note.tag }));
        if (ok(res, '保存失败')) { S.editNote = null; toast('已保存修改'); }
      } else if (act === 'delete') { res = await run('', () => api.rpc('note_delete', { id })); if (ok(res, '删除失败')) toast('便签已删除'); }
      else if (act === 'pin') { res = await run('', () => api.rpc('note_update', { id, pinned: !note.pinned })); if (ok(res, '操作失败')) toast(note.pinned ? '已取消置顶' : '已置顶'); }
      else if (act === 'archive' || act === 'restore') { res = await run('', () => api.rpc('note_update', { id, status: act === 'archive' ? 'archived' : 'active' })); if (ok(res, '操作失败')) toast(act === 'archive' ? '便签已归档' : '已恢复到活跃'); }
      if (res && res.ok) await api.refreshAll();
    }
    function digestNotes() {
      const active = (st.notes || []).filter((n) => n.status === 'active');
      if (!active.length) { toast('当前没有待整理的灵感碎片'); return; }
      const listText = active.map((n, i) => `${i + 1}. ${n.tag ? `[${n.tag}] ` : ''}${n.content}`).join('\n');
      api.launchNewSession({ title: '今日灵感整理', prompt: `以下是今天「思维行囊」里记录的 ${active.length} 条灵感碎片，已按今日时间尺度提交给你（Harness 主人格）做归纳梳理。\n\n请按「值得沉淀的规则或方法论」「可推进的项目想法」「备忘参考」三类帮我归纳清楚，并给出后续落位建议。注意：这些灵感碎片仍保留在思维行囊中，不要擅自归档或删除。\n\n${listText}` });
    }
    async function pushIdea(btn) {
      const ins = D.insights[S.period]; const idx = Number(btn.dataset.idea); const item = ins && (ins.system_ideas || [])[idx]; if (!item) return;
      const res = await run('正在写入系统看板…', () => api.rpc('insight_to_issue', item));
      if (res && res.ok && res.issue_code) { S.pushed[`${S.period}_${idx}`] = res.issue_code; btn.disabled = true; btn.classList.add('done'); btn.innerHTML = `${icon('check')}已入看板 ${esc(res.issue_code)}`; toast(`已转入系统看板：${res.issue_code}`); } else if (res) toast(res.error || '写入系统看板失败');
    }
    function drawSkinMenu() {
      skinMenu.hidden = !S.skinMenu; if (!S.skinMenu) return;
      skinMenu.innerHTML = `<i>外观</i>${api.skins().map((k) => `<button data-act="skin" data-skin-key="${esc(k.key)}" class="${k.key === themeKey ? 'on' : ''}"><span>${esc(k.label)}</span><u style="background:${esc(k.swatch || '#ccc')}"></u></button>`).join('')}`;
    }

    // ── 事件 ──
    const live = { S, paint, paintNotes, toast, go, addNote, app, main, win, notesEl, api, openConv, startTodo, startNote, toggleTodo, sessionAct, digestNotes, submitHandoff, ensureDetail };
    const on = (el, type, fn, o) => { el.addEventListener(type, fn, o); offs.push(() => el.removeEventListener(type, fn, o)); }; const offs = [];
    on(app, 'click', (e) => {
      const t = e.target;
      if (S.skinMenu && !t.closest('.skin-menu, [data-act="skins"]')) { S.skinMenu = false; drawSkinMenu(); }
      if (S.menu && !t.closest('[data-act]')) { S.menu = null; paint(false); if (!t.closest('button, input, textarea')) return; }
      if (t.closest('[data-undo]')) { if (undoFn) undoFn(); toastEl.classList.remove('show'); return; }
      const v = t.closest('button[data-view]'); if (v) { if (v.dataset.view !== S.view || S.detail) { go(() => { S.view = v.dataset.view; S.detail = null; }, true); if (S.view === 'insights' && !D.insights[S.period]) api.loadInsights(S.period, false); } return; }
      const p = t.closest('[data-period]'); if (p) { S.period = p.dataset.period; S.health = ''; api.loadInsights(S.period, false).then(() => paint(true)); return; }
      const h = t.closest('[data-health]'); if (h) { S.health = S.health === h.dataset.health ? '' : h.dataset.health; paint(false); return; }
      const n = t.closest('[data-notes]'); if (n) { if (opts.notesOverlay) S.notesPop = !S.notesPop; else if (S.view === 'insights') S.notesOpen = !S.notesOpen; else S.notesHidden = !S.notesHidden; paint(false); return; }
      const f = t.closest('[data-filter]'); if (f) { S.filter = f.dataset.filter; paint(false); return; }
      const nf = t.closest('[data-nf]'); if (nf) { S.noteFilter = nf.dataset.nf; paintNotes(); return; }
      const g = t.closest('[data-go]');
      if (g) {
        const raw = g.dataset.go; const k = raw.slice(0, raw.indexOf(':')); const id = raw.slice(raw.indexOf(':') + 1);
        if (k === 'conv') openConv(id); else if (k === 'todo') startTodo(id); else if (k === 'say') copyThenOpen(g.dataset.text || g.textContent.trim(), id);
        else if (k === 'handoff') { const item = handoffs()[Number(id)]; if (item) api.launchNewSession({ title: String(item.title).slice(0, 18), prompt: `接续推进今天的交接事项（Handoff）：${item.title}\n来源文件：${item.source}\n请先读一下对应交接背景再开始处理。` }); }
        return;
      }
      const na = t.closest('[data-nact]');
      if (na) {
        const act = na.dataset.nact;
        if (act === 'save' || act === 'save-open') { addNote(act === 'save-open'); return; }
        if (act === 'digest') { digestNotes(); return; }
        if (act === 'edit-cancel') { S.editNote = null; paintNotes(); return; }
        const box = na.closest('[data-nid]'); const note = box && S.notes.find((x) => x.id === box.dataset.nid); if (note) noteAct(act, note, box);
        return;
      }
      const a = t.closest('[data-act]');
      if (a) {
        const act = a.dataset.act; const s = sessOf(a);
        if (act === 'close') { api.close(); return; }
        if (act === 'max') { S.max = !S.max; api.setMax(S.max); a.dataset.tip = S.max ? '还原窗口大小' : '铺满整个窗口'; return; }
        if (act === 'skins') { S.skinMenu = !S.skinMenu; drawSkinMenu(); return; }
        if (act === 'skin') { S.skinMenu = false; api.setSkin(a.dataset.skinKey); return; }
        if (act === 'refresh') { a.classList.add('spinning'); api.refreshAll().then(() => { a.classList.remove('spinning'); toast('已刷新'); }); return; }
        if (act === 'reanalyze') { api.loadInsights(S.period, true).then(() => { paint(true); toast('已按最新会话重新分析'); }); return; }
        if (act === 'collect') { const mode = a.dataset.mode === 'close' ? 'close' : 'open'; run(mode === 'close' ? '正在采集晚盘数据（约 15 秒）…' : '正在采集早盘数据（约 15 秒）…', () => api.rpc('today_collect', { mode })).then((res) => { if (!res) return; if (res.ok) { toast(`采集完成，已刷新「${mode === 'close' ? '晚盘' : '早盘'}」概览`); api.refreshAll(); } else toast((res.collect && res.collect.stderr) || res.error || '采集失败，请检查日志'); }); return; }
        if (act === 'sync-todos') { run('', () => api.rpc('carryovers_refresh', {})).then((res) => { if (ok(res, '同步失败')) { toast(`已从专注区同步 ${(res.sync && res.sync.imported) || 0} 条待接续事项`); api.refreshAll(); } }); return; }
        if (act === 'clean-routines') { const ids = routines().map((r) => r.id); if (!ids.length) return; run(`正在收束并归档 ${ids.length} 个早晚盘会话…`, () => api.rpc('consolidate_routines', { conversation_ids: ids })).then((res) => { if (ok(res, '收束归档失败')) { toast(`已收束并归档 ${res.archived_count || 0} 个早晚盘会话`); api.refreshAll(); } }); return; }
        if (act === 'idea') { pushIdea(a); return; }
        if (act === 'back') { if (opts.detailInline) { S.detail = null; paint(false); } else go(() => { S.detail = null; }, true); return; }
        if (act === 'sel') { if (!s) return; if (S.sel.has(s.id)) S.sel.delete(s.id); else S.sel.add(s.id); S.selMode = true; S.menu = null; paint(false); return; }
        if (act === 'sel-mode') { S.selMode = !S.selMode; S.menu = null; if (!S.selMode) { S.sel.clear(); S.handoff = null; } paint(false); return; }
        if (act === 'sel-clear') { S.sel.clear(); S.selMode = false; S.handoff = null; paint(false); return; }
        if (act === 'handoff-open') { if (!S.sel.size) { toast('先选至少一个会话'); return; } S.handoff = S.handoff || { focus: '', title: '' }; paint(false); const ta = main.querySelector('[data-handoff-focus]'); if (ta) ta.focus(); return; }
        if (act === 'handoff-close') { S.handoff = null; paint(false); return; }
        if (act === 'handoff-submit') { submitHandoff(); return; }
        if (act === 'menu') { if (!s) return; S.menu = S.menu === s.id ? null : s.id; paint(false); return; }
        if (act === 'only-pinned') { S.showPinned = !S.showPinned; paint(false); return; }
        if (s) sessionAct(act, s);
        return;
      }
      const tp = t.closest('[data-tag-pick]'); if (tp) { const box = tp.closest('[data-nid]') || notesEl; const i = box.querySelector(tp.closest('[data-nid]') ? '[data-edit-tag]' : '[data-note-tag]'); if (i) { i.value = tp.dataset.tagPick; i.focus(); } return; }
      const tt = t.closest('[data-tt]'); if (tt) { toggleTodo(tt.dataset.tt); return; }
      const ux = t.closest('[data-ux]'); if (ux && opts.onAct) { if (opts.onAct(ux.dataset.ux, ux, live) !== false) paint(false); return; }
      const op = t.closest('[data-open]'); if (op && !t.closest('button, input, textarea, a')) { const id = op.dataset.open; if (opts.detailInline) { S.detail = S.detail === id ? null : id; paint(false); } else go(() => { S.detail = id; }, true); }
    });
    on(app, 'input', (e) => {
      const t = e.target;
      if (t.matches('[data-search]')) { S.q = t.value; paint(false); return; }
      if (S.handoff && t.matches('[data-handoff-focus]')) S.handoff.focus = t.value;
      if (S.handoff && t.matches('[data-handoff-title]')) S.handoff.title = t.value;
    });
    // 键盘只在焦点位于面板里时生效，不抢 Antigravity 自己的按键
    on(app, 'keydown', (e) => {
      const t = e.target; const typing = t.matches && t.matches('input, textarea');
      if (typing || !(e.metaKey || e.ctrlKey || e.altKey)) e.stopPropagation();
      if (t.matches('[data-add-todo]') && e.key === 'Enter' && !e.isComposing && t.value.trim()) {
        const title = t.value.trim(); t.value = '';
        run('', () => api.rpc('carryover_add', { title })).then((res) => { if (ok(res, '添加失败')) api.refreshAll().then(() => { const i = main.querySelector('[data-add-todo]'); if (i) i.focus(); }); });
        return;
      }
      if (t.matches('[data-note-text]') && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); addNote(false); return; }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && t.matches('[data-handoff-focus], [data-handoff-title]')) { e.preventDefault(); submitHandoff(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && t.matches('[data-edit-text]')) { e.preventDefault(); const b = t.closest('[data-nid]').querySelector('[data-nact="edit-save"]'); if (b) b.click(); return; }
      // 在 Antigravity 里，Esc 由 client.js 在窗口层先接住并转给 onEscape；这里只管独立网页
      if (e.key === 'Escape' && api.standalone && onEscape()) { e.preventDefault(); return; }
      if (opts.onKey && opts.onKey(e, live) === true) paint(false);
    });
    on(app, 'pointerdown', (e) => { if (!e.target.closest('input, textarea, button, [contenteditable]')) win.focus({ preventScroll: true }); });
    // Esc：先关菜单、汇总页、多选、详情；都没有时返回 false，交给外层关掉整个面板
    function onEscape() {
      if (opts.onEscFirst && opts.onEscFirst(live)) return true;
      if (S.skinMenu) { S.skinMenu = false; drawSkinMenu(); return true; }
      if (S.editNote) { S.editNote = null; paintNotes(); return true; }
      if (S.menu) { S.menu = null; paint(false); return true; }
      if (S.handoff) { S.handoff = null; paint(false); return true; }
      if (S.selMode) { S.selMode = false; S.sel.clear(); paint(false); return true; }
      if (S.notesPop) { S.notesPop = false; paint(false); return true; }
      if (S.detail && !(opts.onEsc && opts.onEsc(null, live))) { S.detail = null; paint(!opts.detailInline); return true; }
      return false;
    }
    // 长按会话卡 420ms 进入多选（和原界面一致）
    let pressT = 0;
    on(app, 'pointerdown', (e) => {
      const c = e.target.closest('[data-press]'); if (!c || e.target.closest('button, input, textarea') || e.button !== 0) return; const x = e.clientX; const y = e.clientY; clearTimeout(pressT);
      const cancel = (ev) => { if (ev.type === 'pointermove' && Math.hypot(ev.clientX - x, ev.clientY - y) < 6) return; clearTimeout(pressT); window.removeEventListener('pointerup', cancel); window.removeEventListener('pointermove', cancel); };
      window.addEventListener('pointerup', cancel); window.addEventListener('pointermove', cancel);
      pressT = setTimeout(() => {
        window.removeEventListener('pointerup', cancel); window.removeEventListener('pointermove', cancel);
        S.selMode = true; S.sel.add(c.dataset.press); S.menu = null; paint(false); toast('已进入多选，继续点选要汇总的会话');
        const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; window.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 900);
      }, 420);
    });
    on(app, 'pointermove', (e) => {
      const t = e.target.closest && e.target.closest('[data-tip]');
      if (!t) { tip.classList.remove('show'); return; }
      const parts = t.dataset.tip.split('|');
      const html = `<b>${esc(parts[0])}</b>${parts.slice(1).filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}`;
      if (tip.dataset.h !== html) { tip.innerHTML = html; tip.dataset.h = html; }
      const box = app.getBoundingClientRect(); const r = tip.getBoundingClientRect();
      let x = e.clientX - box.left + 14; let y = e.clientY - box.top - r.height - 12;
      if (x + r.width > box.width - 8) x = e.clientX - box.left - r.width - 14; if (y < 8) y = e.clientY - box.top + 18;
      tip.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`; tip.classList.add('show');
    });
    on(app, 'pointerleave', () => tip.classList.remove('show'));

    // 拖放（指针事件版）：元素加 data-drag，目标加 data-drop；拖动时有一个跟手的影子
    function dnd(root, onDrop) {
      let d0 = null; const rootNode = app.getRootNode();
      const zoneAt = (x, y) => { const el = (rootNode.elementFromPoint ? rootNode : document).elementFromPoint(x, y); return el && el.closest ? el.closest('[data-drop]') : null; };
      on(root, 'pointerdown', (e) => {
        if (e.button !== 0) return; const d = e.target.closest('[data-drag]');
        if (!d || e.target.closest('button, input, textarea, a, label, [data-nodrag]')) return;
        d0 = { d, val: d.dataset.drag, x: e.clientX, y: e.clientY, on: false, ghost: null, zone: null };
      });
      on(window, 'pointermove', (e) => {
        if (!d0) return;
        if (!d0.on) {
          if (Math.hypot(e.clientX - d0.x, e.clientY - d0.y) < 6) return;
          const r = d0.d.getBoundingClientRect(); const g = d0.d.cloneNode(true);
          g.classList.add('drag-ghost'); g.removeAttribute('data-drag'); g.style.cssText += `;position:absolute;left:0;top:0;width:${r.width}px;height:${r.height}px;margin:0;z-index:200;pointer-events:none;`;
          app.appendChild(g); d0.ghost = g; d0.ox = d0.x - r.left; d0.oy = d0.y - r.top; d0.on = true;
          d0.d.classList.add('dragging'); root.classList.add('is-dragging');
        }
        e.preventDefault();
        const box = app.getBoundingClientRect(); d0.gx = e.clientX - d0.ox; d0.gy = e.clientY - d0.oy;
        d0.ghost.style.transform = `translate(${d0.gx - box.left}px,${d0.gy - box.top}px) rotate(${Math.max(-4, Math.min(4, (e.clientX - d0.x) / 40))}deg) scale(1.03)`;
        const z = zoneAt(e.clientX, e.clientY);
        if (z !== d0.zone) { if (d0.zone) d0.zone.classList.remove('over'); if (z) z.classList.add('over'); d0.zone = z; }
      });
      const end = (e, cancel) => {
        if (!d0) return; const cur = d0; d0 = null; if (!cur.on) return;
        cur.ghost.remove(); cur.d.classList.remove('dragging'); root.classList.remove('is-dragging');
        if (cur.zone) cur.zone.classList.remove('over');
        const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; window.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 60);
        if (!cancel && cur.zone) onDrop(cur.val, cur.zone.dataset.drop, cur.zone, { x: e.clientX, y: e.clientY, gx: cur.gx, gy: cur.gy });
      };
      on(window, 'pointerup', (e) => end(e, false)); on(window, 'pointercancel', (e) => end(e, true));
    }

    const DSH = {
      S, D, ALL, TODAY, WEEKDAYS, DONE_BEFORE: 0, get NOW() { return Date.now(); },
      esc, shortDate, relTime, clock, dayOf, niceMax, icon, mark, turnsMeter, smooth, derive, healthDefs, healthList, periodSeg,
      todos, recents, handoffs, routines, sessById, turnsOf, detailOf, startersOf, notesOf, visibleSessions, menuItems, dnd,
      tagStyle: (t) => api.tagStyle(t), knownTags: () => api.knownTags(), live,
    };
    const opts = def.make(DSH);
    if (opts.initialView) S.view = opts.initialView;
    syncData(); paint(true); drawSkinMenu();
    if (opts.bind) opts.bind(app, live);
    if (S.view === 'insights' && !D.insights[S.period]) api.loadInsights(S.period, false);

    return {
      key: themeKey,
      sync() { syncData(); paint(false); },
      onEscape,
      focus() { win.focus({ preventScroll: true }); },
      destroy() { alive = false; clearTimeout(pressT); clearTimeout(toastTimer); offs.forEach((f) => f()); if (opts.destroy) opts.destroy(live); app.remove(); },
    };
  };
})(window);
