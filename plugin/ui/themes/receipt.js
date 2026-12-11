/* 任务管理 · 主题「小票」
   三块页面都以键盘为先。今日启动：一张清单小票，上下键移动、空格勾掉、回车开始。
   任务管理：密排表格，列头排序，⌘K 命令栏；详情是从右边抽出来的一张单据。
   思维行囊：右侧一面便利贴墙，便签可以拖着摆。周期洞察：一张打印出来的周期小票。
   数据和操作都来自主题运行时（_kit.js）。 */
(function (global) {
  'use strict';
  if (!global.DSHThemeKit) return;
  global.DSHThemeKit.register('receipt', { label: '小票', swatch: 'repeating-linear-gradient(90deg, #1c1c1c 0 2px, #f4f1ea 2px 4px)', brand: '任务管理', make });

  function make(DSH) {
  const { S, D, esc, icon, relTime, shortDate, clock, dayOf, todos, recents, visibleSessions, sessById, turnsOf, startersOf, notesOf, ALL, TODAY, WEEKDAYS, routines, handoffs, detailOf, tagStyle, knownTags, derive, healthDefs, healthList, periodSeg } = DSH;
  const X = S.x; X.cur = 0; X.gone = new Set(S.saved.goneDay === dayOf(Date.now()) ? S.saved.gone || [] : []); X.row = 0; X.sort = { k: 'time', dir: -1 }; X.pos = S.saved.pos || {}; X.lastSlip = null;
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const typing = (e) => e.target.matches && e.target.matches('input, textarea');

  // 没勾的排前面；已勾的默认只留最近 3 条，其余收起来
  const shownTodos = () => { const all = todos(); const open = all.filter((t) => !S.done.has(t.id)); const done = all.filter((t) => S.done.has(t.id)); return [...open, ...(X.allDone ? done : done.slice(0, 3))]; };
  const lines = () => [...shownTodos().map((t) => ({ id: t.id, kind: 'todo', t: t.t, c: t.c })), ...recents().map((r) => ({ id: r.id, sid: r.sid, kind: 'talk', t: r.origin, c: `${r.turns} 轮 · 停在：${r.latest}` }))];
  function renderBrief() {
    const all = lines(); X.cur = Math.max(0, Math.min(all.length - 1, X.cur));
    const td = todos(); const openN = td.filter((x) => !S.done.has(x.id)).length; const hidden = td.length - all.filter((x) => x.kind === 'todo').length;
    const line = (x, i) => { const off = x.kind === 'todo' ? S.done.has(x.id) : X.gone.has(x.id); return `
      <div class="fx-line${i === X.cur ? ' cur' : ''}${off ? ' off' : ''}" data-ux="cur:${i}">
        <i>${i === X.cur ? '>' : ' '}${pad(i + 1)}</i><button class="fx-chk" data-ux="hit:${i}">${x.kind === 'todo' ? (off ? '[x]' : '[ ]') : (off ? '[-]' : '(…)')}</button>
        <div><b>${esc(x.t)}</b>${i === X.cur ? `<span>${esc(x.c)}</span>` : ''}${i === X.cur && !off ? `<button class="fx-link" data-ux="start:${i}">${x.kind === 'todo' ? '开始做 ↵' : '接着聊 ↵'}</button>` : ''}</div>
      </div>`; };
    const firstTalk = all.findIndex((x) => x.kind === 'talk');
    return `
      <div class="scroll fx-brief" data-keep="brief">
        <div class="fx-left">
          <div class="f-kpi"><b>${pad(openN)}</b><span>件待办没勾 · 今天已勾 ${td.length - openN}</span></div>
          <div class="fx-keys">
            <p><kbd>↑</kbd><kbd>↓</kbd>上下移动</p><p><kbd>空格</kbd>勾掉 / 放回</p><p><kbd>↵</kbd>开始做这一行</p><p><kbd>N</kbd>加一条</p><p><kbd>C</kbd>清理早晚盘对话</p><p><kbd>⌘K</kbd>命令栏</p>
          </div>
          <div class="f-ctl"><button class="btn" data-act="collect" data-mode="open" data-tip="重新采集早盘|大约 15 秒">更新早盘</button><button class="btn" data-act="collect" data-mode="close" data-tip="重新采集晚盘|大约 15 秒">更新晚盘</button></div>
        </div>
        <div class="fx-ticket">
          <div class="f-slot"></div>
          <div class="fx-paper">
            <h2>今 日 清 单</h2><p class="fx-meta">${esc(D.brief.date || dayOf(Date.now()))} · 凌晨 6 点切日</p>
            <div class="fx-rule">待办 ${td.length}</div>
            ${all.slice(0, firstTalk < 0 ? all.length : firstTalk).map(line).join('')}
            ${td.length - openN > 3 ? `<div class="fx-sum"><span>${hidden ? `还有 ${hidden} 条已勾的没列出来` : '已勾的全部列出来了'}</span><button class="fx-link" data-ux="done-all">${hidden ? '[展开]' : '[收起]'}</button></div>` : ''}
            <div class="fx-line add"><i> ++</i><span class="fx-chk">[+]</span><div><input data-add-todo placeholder="加一条，回车打出来" /></div></div>
            ${handoffs().length ? `<div class="fx-rule">今天要接上的 Handoff ${handoffs().length}</div>${handoffs().map((h, hi) => `<div class="fx-line"><i> HO</i><button class="fx-chk" data-go="handoff:${hi}" data-tip="开新会话接续这条 Handoff">[>]</button><div><b>${esc(h.title)}</b><span>来自 ${esc(h.source)}</span></div></div>`).join('')}` : ''}
            ${firstTalk >= 0 ? `<div class="fx-rule">昨天没收尾的对话 ${all.length - firstTalk}</div>${all.slice(firstTalk).map((x, j) => line(x, firstTalk + j)).join('')}` : ''}
            <div class="fx-rule"></div>
            <div class="fx-sum"><span>合计</span><b>${all.length} 行</b></div>
            <div class="fx-sum"><span>已勾 / 已放下</span><b>${td.length - openN} / ${[...X.gone].length}</b></div>
            ${routines().length ? `<div class="fx-sum"><span>系统早晚盘对话 ${routines().length} 条</span><button class="fx-link" data-act="clean-routines">[C] 一键清理</button></div>` : ''}
            <p class="fx-meta end">${clock(Date.now())} 打印</p>
          </div>
        </div>
      </div>`;
  }

  const COLS = [['flag', '', 28], ['title', '标题', 0], ['proj', '项目', 92], ['dir', '走向', 0], ['turns', '轮次', 58], ['time', '更新', 86]];
  const flag = (s) => (s.run_state === 'RUN_STATE_RUNNING' ? '<u class="run">●</u>' : s.friction ? '<u class="bad">!</u>' : s.drifted ? '<u class="warn">*</u>' : '<u> </u>');
  function sorted() {
    const arr = visibleSessions(); const { k, dir } = X.sort;
    const val = (s) => (k === 'turns' ? (s.turn_count || 0) : k === 'title' ? s.title : k === 'proj' ? (s.project_label || '~') : k === 'dir' ? (s.current_direction || '') : k === 'flag' ? (s.drifted ? 1 : 0) + (s.friction ? 2 : 0) : String(s.update_time));
    return arr.slice().sort((a, b) => { const x = val(a); const y = val(b); return (x > y ? 1 : x < y ? -1 : 0) * dir; }).sort((a, b) => Number(S.pinned.has(b.id)) - Number(S.pinned.has(a.id)));
  }
  function slip(s) {
    const turns = turnsOf(s.id); const fresh = X.lastSlip !== s.id; X.lastSlip = s.id; const bends = turns.filter((t) => t.f.length).length; const d = detailOf(s);
    return `
      <aside class="fx-slip${fresh ? ' in' : ''}" data-id="${esc(s.id)}">
        <div class="fx-paper" data-keep="slip">
          <button class="fx-x" data-act="back" data-tip="收起|Esc">[x]</button>
          <h2>会 话 单 据</h2><p class="fx-meta">${esc(s.project_label || '未归到项目')} · ${relTime(s.update_time)}</p>
          <h3>${esc(s.title)}</h3>
          <div class="fx-rule">起点</div><p class="fx-txt">${esc(s.origin_topic || s.title)}</p>
          <div class="fx-rule">现在</div><p class="fx-txt"><b>${esc(s.current_direction || s.origin_topic || '')}</b></p>
          <div class="fx-rule">综述</div><p class="fx-txt">${esc(d.overview)}</p>
          ${d.timeline.length > 1 ? `<div class="fx-rule">时间线大纲 ${d.timeline.length}</div>${d.timeline.map((k) => `<div class="fx-turn key"><i>${pad(k.i + 1, 3)}</i><span><b>${esc(k.stage)}</b>${k.time ? ' ' + esc(k.time) : ''}　${esc(k.text)}</span></div>`).join('')}` : ''}
          <div class="fx-rule">逐轮 ${turns.length}${(s.turn_count || 0) > turns.length ? ` / ${s.turn_count}` : ''}${turns.length && !turns.some((t) => t.t) ? ' · 正在读取' : ''}</div>
          ${turns.map((t, i) => `<div class="fx-turn${t.f.length ? ' bad' : ''}"><i>${pad(i + 1, 3)}</i><span>${esc(t.t)}</span>${t.f.length ? `<em>!! ${t.f.map(esc).join(' ')}</em>` : ''}</div>`).join('')}
          <div class="fx-rule"></div>
          <div class="fx-sum"><span>轮次</span><b>${s.turn_count || 0}</b></div><div class="fx-sum"><span>纠偏</span><b>${bends} 次</b></div><div class="fx-sum"><span>话题</span><b>${s.drifted ? '变了' : '没变'}</b></div>
          <div class="fx-rule">接着聊</div>
          ${startersOf(s).map((t, i) => `<button class="fx-start" data-go="say:${esc(s.id)}" data-text="${esc(t)}" data-tip="复制这句话并跳到对话">${i + 1}. ${esc(t)}</button>`).join('')}
          <div class="fx-tear"></div>
          <div class="fx-slip-acts"><button class="fx-link" data-act="summarize" data-tip="开一个新会话总结这个任务|快捷键 T">总结</button><button class="fx-link" data-act="to-note" data-tip="把标题和最新走向存成一张便签|快捷键 S">存进行囊</button><button class="fx-link" data-act="d-title" data-tip="AI 中文命名">命名</button><button class="fx-link" data-act="d-pin" data-tip="快捷键 P">${S.pinned.has(s.id) ? '取消置顶' : '置顶'}</button><button class="fx-link" data-act="archive" data-tip="快捷键 A">归档</button><span class="grow"></span><button class="btn primary" data-act="open">直达 ↗</button></div>
        </div>
      </aside>`;
  }
  function renderSessions() {
    const arr = sorted(); X.row = Math.max(0, Math.min(arr.length - 1, X.row)); const live = (a) => a.filter((s) => !S.pinned.has(s.id)).length;
    const d = !S.selMode && S.detail && sessById(S.detail);
    const grid = `grid-template-columns:${COLS.map(([, , w]) => (w ? `${w}px` : 'minmax(0,1fr)')).join(' ')}`;
    return `
      <div class="toolbar">
        <div class="seg">${[['today', '今日', live(TODAY)], ['all', '全部', live(ALL)], ['running', '运行中', live(ALL.filter((s) => s.run_state === 'RUN_STATE_RUNNING'))]].map(([k, l, n]) => `<button data-filter="${k}" class="${S.filter === k ? 'on' : ''}">${l} <b>${n}</b></button>`).join('')}</div>
        <input class="search" data-search placeholder="/ 搜标题、项目或走向" value="${esc(S.q)}" />
        <button class="btn" data-ux="cmd">⌘K 命令栏</button>
      </div>
      <div class="fx-table${d || S.handoff ? ' has-slip' : ''}${S.selMode ? ' picking' : ''}">
        <div class="fx-thead" style="${grid}">${COLS.map(([k, l]) => `<button data-ux="sort:${k}" class="${X.sort.k === k ? 'on' : ''}">${l}${X.sort.k === k ? (X.sort.dir > 0 ? ' ▲' : ' ▼') : ''}</button>`).join('')}</div>
        <div class="fx-tbody" data-keep="tbody">
          ${arr.length ? arr.map((s, i) => `
            <div class="fx-tr${S.sel.has(s.id) ? ' picked' : ''}${i === X.row ? ' cur' : ''}${S.detail === s.id ? ' open' : ''}${S.pinned.has(s.id) ? ' pinned' : ''}" style="${grid}" data-id="${esc(s.id)}" data-press="${esc(s.id)}" data-ux="row:${i}">
              <span>${S.selMode ? `<u class="chk">${S.sel.has(s.id) ? '[x]' : '[ ]'}</u>` : flag(s)}</span><span class="t">${S.pinned.has(s.id) ? '<u class="pin">▲</u> ' : ''}${esc(s.title)}</span><span>${esc(s.project_label || '—')}</span><span class="d">${esc(s.current_direction || s.origin_topic || '')}</span>
              <span class="n">${'▮'.repeat(Math.min(5, Math.ceil((s.turn_count || 0) / 8)))}<b>${s.turn_count || 0}</b></span><span class="n">${relTime(s.update_time)}</span>
            </div>`).join('') : `<div class="empty"><b>${S.q ? `没有找到「${esc(S.q)}」` : '这里没有会话'}</b><span>按 ⌘K 换个范围</span></div>`}
        </div>
        <div class="fx-tfoot"><span>${arr.length} 行</span><span><kbd>↑↓</kbd>移动</span><span><kbd>↵</kbd>看单据</span>${S.selMode ? `<span><kbd>X</kbd>选 / 不选</span><span><kbd>H</kbd>汇总 Handoff（已选 ${S.sel.size}）</span><span><kbd>Esc</kbd>退出多选</span>` : '<span><kbd>X</kbd>多选</span><span><kbd>P</kbd>置顶</span><span><kbd>A</kbd>归档</span><span><kbd>T</kbd>总结</span><span><kbd>S</kbd>存进行囊</span><span><kbd>/</kbd>搜索</span>'}<span class="grow"></span><span>● 运行中　* 话题变了　! 有摩擦</span></div>
        ${S.handoff ? handoffSlip() : d ? slip(d) : ''}
      </div>`;
  }

  function handoffSlip() {
    const picked = ALL.filter((x) => S.sel.has(x.id)); const h = S.handoff || { focus: '', title: '' };
    return `
      <aside class="fx-slip in">
        <div class="fx-paper" data-keep="slip">
          <button class="fx-x" data-act="handoff-close" data-tip="回去接着选|Esc">[x]</button>
          <h2>汇 总 单</h2><p class="fx-meta">HANDOFF · ${picked.length} 个会话并成一个新会话</p>
          <div class="fx-rule">注意力引导（放在最前面）</div>
          <textarea class="fx-ta" data-handoff-focus placeholder="比如：重点提取这几个对话里关于 XX 的结论和没解决的问题，忽略样式讨论，列一份下一步清单。">${esc(h.focus)}</textarea>
          <div class="fx-rule">新会话标题</div>
          <input class="fx-in" data-handoff-title value="${esc(h.title)}" placeholder="留空就按引导自动起" />
          <div class="fx-rule">明细 ${picked.length}</div>
          ${picked.map((x, i) => `<div class="fx-turn" data-id="${esc(x.id)}"><i>${pad(i + 1, 3)}</i><span><b>${esc(x.title)}</b>　${x.turn_count || 0} 轮</span><button class="fx-link" data-act="sel">[删]</button></div>`).join('')}
          <div class="fx-rule"></div>
          <div class="fx-sum"><span>合计轮次</span><b>${picked.reduce((a, x) => a + (x.turn_count || 0), 0)}</b></div>
          <div class="fx-tear"></div>
          <div class="fx-slip-acts"><button class="btn" data-act="sel-clear">取消</button><button class="btn primary" data-act="handoff-submit">创建汇总新会话 ⌘↵</button></div>
        </div>
      </aside>`;
  }

  // 便利贴墙：每张便签记自己的位置，没摆过的按两列错开排
  function posOf(n, i) { if (!X.pos[n.id] || typeof X.pos[n.id].x !== 'number') X.pos[n.id] = { x: 14 + (i % 2) * 162, y: 12 + Math.floor(i / 2) * 150 + (i % 2) * 22, r: [-2.2, 1.6, -1, 2.4][i % 4] }; return X.pos[n.id]; }
  function renderNotes() {
    const arc = S.noteFilter === 'archived'; const list = notesOf(arc ? 'archived' : 'active');
    return `
      <div class="fx-pad">
        <div class="fx-pad-top"><b>便 签 本</b><span class="grow"></span><button class="on" data-nact="digest" data-tip="把墙上的便签打包交给 Harness 主人格归纳|原便签保留">今日灵感整理</button><button class="${arc ? '' : 'on'}" data-nf="active">墙上 ${notesOf('active').length}</button><button class="${arc ? 'on' : ''}" data-nf="archived">撕掉的 ${notesOf('archived').length}</button></div>
        <textarea data-note-text placeholder="写一条，⌘↵ 撕下来贴到墙上"></textarea>
        <div class="fx-pad-foot"><input data-note-tag placeholder="#标签" />${knownTags().map((t) => `<button class="fx-tagpick" data-tag-pick="${esc(t)}" style="${tagStyle(t)}">${esc(t)}</button>`).join('')}<span class="grow"></span><button class="btn primary" data-nact="save">撕下来 ⌘↵</button></div>
      </div>
      <div class="fx-wall" data-drop="wall">
        ${list.map((n, i) => { const p = posOf(n, i); return `
          <article class="fx-sticky${n.pinned ? ' pinned' : ''}" data-nid="${n.id}" data-drag="note:${n.id}" style="left:${p.x}px;top:${p.y}px;rotate:${p.r}deg;z-index:${p.z || 1}">
            ${n.pinned ? '<i class="fx-pin"></i>' : ''}${S.editNote === n.id ? `<textarea data-edit-text data-nodrag>${esc(n.content)}</textarea><input data-edit-tag value="${esc(n.tag || '')}" placeholder="#标签" /><div class="fx-sticky-acts on"><button data-nact="edit-save">保存 ⌘↵</button><button data-nact="edit-cancel">取消</button></div></article>` : `${n.tag ? `<em style="${tagStyle(n.tag)}">#${esc(n.tag)}</em>` : ''}<p>${esc(n.content)}</p>
            <div class="fx-sticky-acts">${arc ? '<button data-nact="restore">贴回去</button><button data-nact="delete">删掉</button>' : `<button data-nact="edit">改</button><button data-nact="start">开会话</button><button data-nact="pin">${n.pinned ? '拔钉' : '钉住'}</button><button data-nact="copy">复制</button><button data-nact="archive">撕掉</button><button data-nact="delete">删</button>`}</div>
          </article>`}`; }).join('')}
        ${list.length ? '' : `<p class="fx-empty">${arc ? '没有撕掉的便签' : '墙上是空的'}</p>`}
        <p class="fx-wall-tip">便签可以拖着摆</p>
      </div>`;
  }

  // 命令栏：独立挂在窗口上，哪个页面都能叫出来
  let cmdEl = null; let cmdI = 0; let closeCmd = () => {};
  function commands(live) {
    const go = (v) => () => live.go(() => { S.view = v; S.detail = null; }, true);
    const flt = (f) => () => { S.view = 'sessions'; S.filter = f; live.paint(false); };
    const period = (p) => () => { S.view = 'insights'; S.period = p; S.health = ''; live.paint(true); live.api.loadInsights(p, false).then(() => live.paint(true)); };
    const srt = (k, dir) => () => { S.view = 'sessions'; X.sort = { k, dir }; live.paint(false); };
    return [
      ['去 今日启动', go('brief')], ['去 任务管理', go('sessions')], ['去 周期洞察', go('insights')],
      ['只看 今日的会话', flt('today')], ['只看 全部会话', flt('all')], ['只看 运行中', flt('running')],
      ['排序 按轮次从多到少', srt('turns', -1)], ['排序 按更新时间', srt('time', -1)], ['排序 按项目', srt('proj', 1)],
      [S.showPinned ? '取消 只看置顶' : '只看 置顶的会话', () => { S.view = 'sessions'; S.showPinned = !S.showPinned; live.paint(false); }],
      ['便签 写一条', () => { S.notesHidden = false; S.notesOpen = true; live.paint(false); const t = live.notesEl.querySelector('[data-note-text]'); if (t) t.focus(); }],
      ['便签 收起 / 展开便利贴墙', () => { if (S.view === 'insights') S.notesOpen = !S.notesOpen; else S.notesHidden = !S.notesHidden; live.paint(false); }],
      ['洞察 看 3 天', period('3d')], ['洞察 看更长', period('all')], ['多选 开始 / 退出多选', () => { S.view = 'sessions'; S.selMode = !S.selMode; if (!S.selMode) { S.sel.clear(); S.handoff = null; } live.paint(false); }], ['便签 今日灵感整理', () => live.digestNotes()], ['洞察 看一周', period('7d')], ['洞察 看一个月', period('30d')],
    ].map(([l, f]) => ({ l, f, k: '命令' }));
  }
  function openCmd(live) {
    if (cmdEl) return; cmdI = 0;
    cmdEl = document.createElement('div'); cmdEl.className = 'fx-cmd'; closeCmd = () => { if (cmdEl) { cmdEl.remove(); cmdEl = null; live.win.focus({ preventScroll: true }); } };
    cmdEl.innerHTML = `<div class="fx-cmd-box"><div class="fx-cmd-in"><span>&gt;</span><input placeholder="输入命令，或者搜一个会话的标题" /><kbd>Esc</kbd></div><div class="fx-cmd-list"></div></div>`;
    live.win.appendChild(cmdEl); const input = cmdEl.querySelector('input'); const listEl = cmdEl.querySelector('.fx-cmd-list');
    let items = [];
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      const cmds = commands(live).filter((c) => !q || c.l.toLowerCase().includes(q));
      const sess = q ? ALL.filter((s) => [s.title, s.project_label, s.current_direction].some((x) => String(x || '').toLowerCase().includes(q))).slice(0, 8).map((s) => ({ l: s.title, k: `会话 · ${s.turn_count || 0} 轮`, f: () => { S.view = 'sessions'; S.filter = 'all'; S.q = ''; S.showPinned = S.pinned.has(s.id); S.detail = s.id; live.paint(false); } })) : [];
      items = [...cmds, ...sess]; cmdI = Math.max(0, Math.min(items.length - 1, cmdI));
      listEl.innerHTML = items.length ? items.map((c, i) => `<button class="${i === cmdI ? 'cur' : ''}" data-i="${i}"><i>${i === cmdI ? '>' : ' '}</i><span>${esc(c.l)}</span><em>${esc(c.k)}</em></button>`).join('') : '<p>没有匹配的命令或会话</p>';
      const cur = listEl.querySelector('.cur'); if (cur) cur.scrollIntoView({ block: 'nearest' });
    };
    const close = closeCmd;
    const run = (i) => { const c = items[i]; close(); if (c) c.f(); };
    input.addEventListener('input', () => { cmdI = 0; draw(); });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') close(); else if (e.key === 'ArrowDown') { e.preventDefault(); cmdI++; draw(); } else if (e.key === 'ArrowUp') { e.preventDefault(); cmdI--; draw(); }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(cmdI); } else if (e.key === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); close(); }
    });
    cmdEl.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-i]'); if (b) run(Number(b.dataset.i)); else if (e.target === cmdEl) close(); });
    draw(); input.focus();
  }

  function hit(i, live) {
    const x = lines()[i]; if (!x) return;
    if (x.kind === 'todo') { live.toggleTodo(x.id); return; }
    if (X.gone.has(x.id)) X.gone.delete(x.id); else X.gone.add(x.id);
    S.persist({ gone: [...X.gone], goneDay: dayOf(Date.now()) });
  }
  function start(i, live) { const x = lines()[i]; if (!x) return; if (x.kind === 'todo') live.startTodo(x.id); else live.openConv(x.sid); }
  function renderInsights(ins, state) {
    const x = derive(ins); const { ch, st, daily } = x;
    // 一个月时按周合并，小票才不会太长
    let lines = daily.map((d) => ({ l: `${shortDate(d.date)} 周${WEEKDAYS[d.weekday]}`, v: d.work, t: d.turns, tip: `${shortDate(d.date)} 周${WEEKDAYS[d.weekday]}|业务会话 ${d.work} 个|共 ${d.turns} 轮` }));
    if (daily.length > 10) {
      lines = []; for (let i = 0; i < daily.length; i += 7) { const w = daily.slice(i, i + 7); const v = w.reduce((s, d) => s + d.work, 0); const t = w.reduce((s, d) => s + d.turns, 0);
        lines.push({ l: `${shortDate(w[0].date)} 起`, v, t, tip: `${shortDate(w[0].date)} – ${shortDate(w[w.length - 1].date)}|业务会话 ${v} 个|共 ${t} 轮` }); }
    }
    const maxL = Math.max(1, ...lines.map((l) => l.v)); const peakL = lines.reduce((a, b) => (b.v > a.v ? b : a), lines[0]);
    const maxH = Math.max(1, ...ch.hourly); const maxP = Math.max(1, ...ch.projects.map((p) => p.count));
    const week = (() => { const d = new Date(daily[daily.length - 1].date); const j = new Date(d.getFullYear(), 0, 1); return Math.ceil(((d - j) / 864e5 + j.getDay() + 1) / 7); })();
    return `
    <div class="ins">
      <div class="f-side">
        <div class="f-ctl">${periodSeg(ins)}<button class="btn" data-act="reanalyze">重新分析</button></div>
        <div class="f-kpi"><b>${st.work_sessions}</b><span>个业务会话 / ${esc(st.period_label)}</span></div>
        <div class="f-kpi small"><b>${x.turnsTotal}</b><span>轮对话，平均每个 ${st.avg_turns} 轮</span></div>
        <div class="f-kpi small"><b>${x.pct('normal')}%</b><span>按起点收住了</span></div>
        <div class="f-kpi small"><b>${x.eveningPct}%</b><span>发生在晚上 6 点以后</span></div>
      </div>
      <div class="f-mid">
        <div class="f-slot"></div>
        <div class="f-paper">
          <div class="f-title">任务管理</div>
          <div class="f-sub">${esc(st.period_label)}小票 · ${shortDate(daily[0].date)} – ${shortDate(daily[daily.length - 1].date)} · No.W${week}</div>
          <hr class="f-hr" />
          <div class="f-sec"><span>${daily.length > 10 ? '每周' : '每日'}会话</span><small>个</small></div>
          ${lines.map((l, i) => `<div class="f-line${l === peakL ? ' peak' : ''}" style="--i:${i}" data-tip="${l.tip}"><span>${l.l}</span><div class="bar" style="--w:${Math.max(1, (l.v / maxL) * 100)}%"></div><b>${l.v}</b></div>`).join('')}
          <hr class="f-hr" />
          <div class="f-sec"><span>24 小时分布</span><small>${x.peakHour} 点最多，${ch.hourly[x.peakHour]} 个</small></div>
          <div class="f-hours">${ch.hourly.map((v, h) => `<i class="${h === x.peakHour ? 'peak' : ''}" style="height:${(v / maxH) * 100}%" data-tip="${String(h).padStart(2, '0')}:00 – ${String(h).padStart(2, '0')}:59|业务会话 ${v} 个"></i>`).join('')}</div>
          <div class="f-hx"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
          <hr class="f-hr" />
          <div class="f-sec"><span>收得怎么样</span><small>点一行看明细</small></div>
          ${healthDefs.map((d) => `<button class="f-dot ${d.k}" data-health="${d.k}" aria-pressed="${state.health === d.k}" data-tip="${d.lbl}|${d.desc}"><span>${d.lbl}</span><i></i><b>${x.h[d.k].count}</b><em>${x.pct(d.k)}%</em></button>${state.health === d.k ? healthList(ins, d.k, 3) : ''}`).join('')}
          <hr class="f-hr" />
          <div class="f-sec"><span>项目</span><small>已归类 ${ch.projects_classified} 个</small></div>
          ${ch.projects.slice(0, 5).map((p, i) => `<div class="f-line${i === 0 ? ' peak' : ''}" style="--i:${i + 8}" data-tip="${esc(p.name)}|${p.count} 个会话，占已归类的 ${Math.round(p.share * 100)}%"><span>${esc(p.name.slice(0, 9))}</span><div class="bar" style="--w:${(p.count / maxP) * 100}%"></div><b>${p.count}</b></div>`).join('')}
          <div class="f-line" style="color:var(--fg3)"><span>未归类</span><div></div><b>${ch.projects_unclassified}</b></div>
          <hr class="f-hr" />
          <div class="f-total"><span>合计</span><span><b>${st.work_sessions}</b> 个 / ${x.turnsTotal} 轮</span></div>
          <div class="f-code" data-tip="这条码是按每天的会话数画的|越粗的那条，那天开得越多">${daily.map((d) => `<i style="width:${1 + Math.round((d.work / Math.max(1, x.peakDay.work)) * 6)}px"></i><i style="width:1px"></i>`).join('')}</div>
          <div class="f-bye">${shortDate(daily[daily.length - 1].date)} 打印 · 下周见</div>
        </div>
      </div>
      <div class="f-side">
        <div class="f-cap">下次可以这样做</div>
        ${(ins.session_tips || []).map((t) => `<div class="f-stick"><b>${esc(t.title)}</b><p>${esc(t.detail)}</p></div>`).join('')}
        <div class="f-cap">系统可以改的地方</div>
        ${(ins.system_ideas || []).slice(0, 2).map((t, i) => { const code = state.pushed[`${state.period}_${i}`]; return `<div class="f-stick sys"><b>${esc(t.title)}</b><p>${esc(t.detail)}</p><button class="btn${code ? ' done' : ''}" data-act="idea" data-idea="${i}" ${code ? 'disabled' : ''}>${code ? `${icon('check')}已入看板 ${esc(code)}` : `${icon('go')}转入系统看板`}</button></div>`; }).join('')}
      </div>
    </div>`;
  }
  return {
    renderBrief, renderSessions, renderNotes, renderInsights, detailInline: true,
    onEscFirst(live) {
      if (cmdEl) { closeCmd(); return true; }
      const a = live.app.getRootNode().activeElement;
      if (a && live.main.contains(a) && a.matches('[data-search], [data-add-todo]')) { a.blur(); live.win.focus({ preventScroll: true }); return true; }
      return false;
    },
    destroy() { closeCmd(); },
    onAct(act, el, live) {
      const [k, v] = act.split(':');
      if (k === 'cur') { X.cur = Number(v); return true; }
      if (k === 'done-all') { X.allDone = !X.allDone; return true; }
      if (k === 'hit') { X.cur = Number(v); hit(Number(v), live); return true; }
      if (k === 'start') { start(Number(v), live); return false; }
      if (k === 'row') { X.row = Number(v); const s = sorted()[X.row]; if (s && S.selMode) { if (S.sel.has(s.id)) S.sel.delete(s.id); else S.sel.add(s.id); } else if (s) S.detail = S.detail === s.id ? null : s.id; return true; }
      if (k === 'sort') { X.sort = X.sort.k === v ? { k: v, dir: -X.sort.dir } : { k: v, dir: v === 'title' || v === 'proj' ? 1 : -1 }; X.row = 0; return true; }
      if (k === 'cmd') { openCmd(live); return false; }
    },
    onKey(e, live) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); e.stopPropagation(); openCmd(live); return; }
      if (cmdEl) return;
      if (typing(e)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const down = e.key === 'ArrowDown' || e.key === 'j'; const up = e.key === 'ArrowUp' || e.key === 'k';
      if (S.view === 'brief') {
        const n = lines().length;
        if (down || up) { e.preventDefault(); X.cur = Math.max(0, Math.min(n - 1, X.cur + (down ? 1 : -1))); return true; }
        if (e.key === ' ') { e.preventDefault(); hit(X.cur, live); return true; }
        if (e.key === 'Enter') { start(X.cur, live); return; }
        if (e.key === 'n' || e.key === 'N') { e.preventDefault(); const i = live.main.querySelector('[data-add-todo]'); if (i) i.focus(); }
        if ((e.key === 'c' || e.key === 'C') && routines().length) { const b = live.main.querySelector('[data-act="clean-routines"]'); if (b) b.click(); }
      } else if (S.view === 'sessions') {
        const arr = sorted(); const s = arr[X.row];
        if (down || up) { e.preventDefault(); X.row = Math.max(0, Math.min(arr.length - 1, X.row + (down ? 1 : -1))); if (S.detail && arr[X.row]) S.detail = arr[X.row].id; return true; }
        const K = e.key.toLowerCase();
        if (K === 'x' && s) { S.selMode = true; if (S.sel.has(s.id)) S.sel.delete(s.id); else S.sel.add(s.id); return true; }
        if (K === 'h' && S.selMode) { if (!S.sel.size) { live.toast('先按 X 选至少一个会话'); return; } S.handoff = S.handoff || { focus: '', title: '' }; live.paint(false); const ta = live.main.querySelector('[data-handoff-focus]'); if (ta) { e.preventDefault(); ta.focus(); } return; }
        if (S.selMode) { if (e.key === ' ' && s) { e.preventDefault(); if (S.sel.has(s.id)) S.sel.delete(s.id); else S.sel.add(s.id); return true; } if (e.key === 'Enter') return; }
        if ((K === 't' || K === 's') && s) { live.sessionAct(K === 't' ? 'summarize' : 'to-note', s); return; }
        if (e.key === 'Enter' && s) { S.detail = S.detail === s.id ? null : s.id; return true; }
        if (e.key === '/') { e.preventDefault(); const i = live.main.querySelector('[data-search]'); if (i) i.focus(); return; }
        if (K === 'p' && s) { live.sessionAct('pin', s); return; }
        if (K === 'a' && s) { live.sessionAct('archive', s); return; }
      }
    },
    afterPaint(main) { const c = main.querySelector('.fx-line.cur, .fx-tr.cur'); if (c) c.scrollIntoView({ block: 'nearest' }); },
    bind(app, live) {
      let z = 2;
      DSH.dnd(app, (val, drop, zone, at) => {
        const [a, id] = val.split(':'); if (a !== 'note' || drop !== 'wall') return;
        const r = zone.getBoundingClientRect(); const p = X.pos[id] || (X.pos[id] = { r: 0 });
        p.x = Math.max(4, Math.min(r.width - 150, at.gx - r.left)); p.y = Math.max(4, Math.min(r.height - 90, at.gy - r.top + zone.scrollTop)); p.z = ++z; p.r = Math.round((Math.random() * 5 - 2.5) * 10) / 10; S.persist({ pos: X.pos });
        live.paintNotes();
      });
    },
  };
  }
})(window);
