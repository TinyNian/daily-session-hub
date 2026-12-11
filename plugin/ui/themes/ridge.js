/* 任务管理 · 主题「山脊线」
   三块页面都沿着「一条线」来排。今日启动：左边一条竖线串起今天的待办，右边是昨天没收尾的对话。
   任务管理：按天分组的竖向时间轴，每个会话一条从起点到走向的线。详情：整页的走向图，一轮一个点，纠偏的那几轮隆起来。
   思维行囊：顶部拉下来的一条窄带。周期洞察：一周七天的山脊图。数据和操作都来自主题运行时（_kit.js）。 */
(function (global) {
  'use strict';
  if (!global.DSHThemeKit) return;
  const RIDGE = ['#f7c27a', '#f4a55f', '#ee8550', '#e2553d', '#c9456a', '#a8488a', '#7d4a94'];

  global.DSHThemeKit.register('ridge', { label: '山脊线', swatch: 'linear-gradient(135deg, #f7c27a, #e2553d 55%, #7d4a94)', brand: '任务管理', make });

  function make(DSH) {
  const { S, D, esc, icon, mark, relTime, shortDate, clock, dayOf, todos, recents, visibleSessions, turnsOf, startersOf, notesOf, smooth, WEEKDAYS, TODAY, ALL, routines, handoffs, detailOf, menuItems, tagStyle, knownTags, derive, healthDefs, healthList, periodSeg } = DSH;
  const X = S.x; X.order = Array.isArray(S.saved.order) ? S.saved.order : null; X.gone = new Set(S.saved.goneDay === dayOf(Date.now()) ? S.saved.gone || [] : []); X.doneSeq = []; X.turn = null;
  
  function ordered() {
    const all = todos(); if (!X.order) X.order = all.map((t) => t.id);
    all.forEach((t) => { if (!X.order.includes(t.id)) X.order.unshift(t.id); });
    return X.order.map((id) => all.find((t) => t.id === id)).filter(Boolean);
  }
  // 今日启动：左边一条竖线串起今天的待办（做完的沉到「现在」上面），右边是昨天没收尾的对话
  function renderBrief() {
    const b = D.brief; const all = ordered(); const open = all.filter((t) => !S.done.has(t.id));
    X.doneSeq = X.doneSeq.filter((id) => S.done.has(id)); all.forEach((t) => { if (S.done.has(t.id) && !X.doneSeq.includes(t.id)) X.doneSeq.push(t.id); });
    const done = X.doneSeq.map((id) => all.find((t) => t.id === id)).filter(Boolean);
    const rec = recents().filter((r) => !X.gone.has(r.id)); const rt = routines(); const hs = handoffs();
    return `
      <div class="toolbar"><span class="date">${esc(b.date || dayOf(Date.now()))}<i>凌晨 6 点切日</i></span><span class="grow"></span>
        <button class="btn" data-act="collect" data-mode="open" data-tip="重新采集早盘|大约 15 秒">${icon('sun')}更新早盘</button><button class="btn" data-act="collect" data-mode="close" data-tip="重新采集晚盘|大约 15 秒">更新晚盘</button></div>
      <div class="scroll ex-home" data-keep="home">
        <div class="ex-lead"><h2>接下来 <em>${open.length} 件</em>事，身后还有 <em>${rec.length} 个</em>昨天没收尾的对话。</h2>
          <p>${(b.summary_lines || []).map(esc).join(' ')}</p></div>
        ${rt.length ? `<div class="ex-clean"><span>左侧对话列表里有 ${rt.length} 条系统自动生成的早晚盘对话，要点已经汇总在这一页。</span><button data-act="clean-routines">一键清理</button></div>` : ''}
        <div class="ex-cols">
          <section class="ex-col">
            <h3>今日待办<b>${open.length}</b><span class="grow"></span><small>今天已经做完 ${done.length} 件</small><button class="btn ghost" data-act="sync-todos" data-tip="从专注区重新同步待接续事项">${icon('refresh')}同步</button></h3>
            <div class="ex-list">
              ${done.length > 3 ? `<button class="ex-more" data-ux="done-all">${X.allDone ? '只看最近做完的 3 件' : `前面还有 ${done.length - 3} 件已经做完，点开看`}</button>` : ''}
              ${(X.allDone ? done : done.slice(-3)).map((t) => `<div class="ex-li done"><button class="ex-dot" data-tt="${t.id}" data-tip="点一下放回去">${icon('check')}</button><div class="ex-li-main"><b>${esc(t.t)}</b></div></div>`).join('')}
              <div class="ex-nowline"><i></i><b>现在</b><span>${clock(Date.now())}</span></div>
              ${open.map((t, i) => `
                <div class="ex-li${i === 0 ? ' next' : ''}" style="--k:${RIDGE[Math.min(i + 1, 6)]}">
                  <button class="ex-dot" data-tt="${t.id}" data-tip="做完了就点这个圆点"></button>
                  <div class="ex-li-main">${i === 0 ? '<em>下一件</em>' : ''}<b>${esc(t.t)}</b><span>${esc(t.c)}</span></div>
                  <div class="ex-li-acts">${i > 0 ? `<button class="btn ghost" data-ux="mv:${t.id}:-1" data-tip="往前排">↑</button>` : ''}${i < open.length - 1 ? `<button class="btn ghost" data-ux="mv:${t.id}:1" data-tip="往后排">↓</button>` : ''}${i > 0 ? `<button class="btn ghost" data-ux="first:${t.id}">先做这件</button>` : ''}</div>
                  <button class="btn${i === 0 ? ' primary' : ''}" data-go="todo:${t.id}" data-tip="开一个新会话|把这条待办带进去">${i === 0 ? icon('go') : ''}开始做</button>
                </div>`).join('')}
              <div class="ex-li add"><i class="ex-dot">+</i><input data-add-todo placeholder="加一条今天要做的事，回车添加…" /></div>
            </div>
          </section>
          <section class="ex-col">
            ${hs.length ? `<h3>今天要接上的 Handoff<b>${hs.length}</b></h3><div class="ex-list">${hs.map((h, hi) => `<div class="ex-li" style="--k:${RIDGE[5]}"><i class="ex-dot"></i><div class="ex-li-main"><b>${esc(h.title)}</b><span>来自 ${esc(h.source)}</span></div><button class="btn" data-go="handoff:${hi}">接续做</button></div>`).join('')}</div>` : ''}
            <h3>昨天没收尾的对话<b>${rec.length}</b></h3>
            <div class="ex-list past">
              ${rec.map((r, i) => `
                <div class="ex-li" style="--k:${RIDGE[6 - (i % 4)]}">
                  <i class="ex-dot"></i>
                  <div class="ex-li-main"><b>${esc(r.origin)}</b><span>${esc(r.project || '未归类')} · ${r.turns} 轮 · 停在：${esc(r.latest)}</span></div>
                  <div class="ex-li-acts"><button class="btn ghost" data-ux="gone:${r.id}" data-tip="今天不管它">✕</button></div>
                  <button class="btn" data-go="conv:${esc(r.sid)}">接着聊</button>
                </div>`).join('') || '<p class="ex-hint">身后是空的。</p>'}
            </div>
          </section>
        </div>
      </div>`;
  }

  // 一个会话的那条线：长度跟轮次走，话题变了就拐一下，纠偏的那几轮在线上点红点
  function wire(s) {
    const turns = turnsOf(s.id); const n = Math.max(1, s.turn_count || turns.length || 1); const w = Math.min(340, 46 + Math.round(Math.sqrt(n) * 30));
    const ticks = turns.map((t, i) => (t.f.length ? `<u style="left:${((i + .5) / Math.max(turns.length, 1) * 100).toFixed(1)}%" data-tip="第 ${i + 1} 轮提到「${t.f.join('」「')}」|${esc(t.t)}"></u>` : '')).join('');
    return `<div class="ex-wire${s.drifted ? ' drift' : ''}" style="width:${w}px">${s.drifted ? '<i></i><svg viewBox="0 0 26 12" width="26" height="12"><path d="M0,1 C13,1 13,11 26,11" fill="none" stroke-width="2"/></svg><i class="b"></i>' : '<i></i>'}${ticks}<b></b></div>`;
  }
  function sessRow(s) {
    const origin = s.origin_topic || s.title; const now = s.current_direction || origin; const same = origin === now; const run = s.run_state === 'RUN_STATE_RUNNING'; const pinned = S.pinned.has(s.id);
    return `
      <article class="ex-row${run ? ' running' : ''}${pinned ? ' pinned' : ''}${S.sel.has(s.id) ? ' picked' : ''}${S.menu === s.id ? ' menu-open' : ''}" data-id="${esc(s.id)}" data-press="${esc(s.id)}" ${S.selMode ? 'data-act="sel"' : `data-open="${esc(s.id)}"`}>
        <time>${clock(s.update_time) || '&nbsp;'}</time><i class="ex-knot">${S.selMode ? icon('check') : ''}</i>
        <div class="ex-row-main">
          <div class="ex-row-head">${mark(s.project_label)}<b>${esc(s.title)}</b>${pinned ? '<em class="pin">置顶</em>' : ''}${run ? '<em class="run">运行中</em>' : ''}${s.drifted ? '<em>话题变了</em>' : ''}${s.friction ? `<em data-tip="出现过纠偏的话|${esc(s.friction_hits.join('、'))}">有摩擦</em>` : ''}<span>${s.turn_count || 0} 轮</span></div>
          <div class="ex-path">${same ? '' : `<span class="o">${esc(origin)}</span>`}${wire(s)}<span class="l">${esc(now)}</span></div>
        </div>
        ${S.selMode ? '' : `<div class="ex-row-acts"><button class="btn" data-act="open">${icon('go')}直达</button><button class="btn ghost" data-act="menu" data-tip="更多操作">⋯</button></div>${S.menu === s.id ? `<div class="ex-menu">${menuItems(s).filter((m) => !m || m[0] !== 'open').map((m) => (m ? `<button data-act="${m[0]}">${m[1]}</button>` : '<hr />')).join('')}</div>` : ''}`}
      </article>`;
  }
  // 汇总 Handoff：选中的几条线在右边并成一条
  function handoffView() {
    const picked = ALL.filter((x) => S.sel.has(x.id)); const h = S.handoff || { focus: '', title: '' }; const n = picked.length; const rowH = 58; const H = Math.max(rowH * n, 120);
    return `
      <div class="toolbar"><button class="btn ghost" data-act="handoff-close">${icon('back')}回去接着选</button><span class="grow"></span><button class="btn" data-act="sel-clear">取消</button><button class="btn primary" data-act="handoff-submit">创建汇总新会话<kbd>⌘↵</kbd></button></div>
      <div class="scroll ex-merge">
        <div class="ex-lead"><h2>把 <em>${n} 条线</em>并成一条新的。</h2><p>每个会话的起手、中间几步和最新答复会打包进新会话；右边那段话放在最前面，告诉它只看什么。</p></div>
        <div class="ex-merge-body">
          <div class="ex-merge-list" style="height:${H}px">${picked.map((x, i) => `<div class="ex-merge-row" data-id="${esc(x.id)}" style="--k:${RIDGE[i % 7]}"><div><b>${esc(x.title)}</b><span>${x.turn_count || 0} 轮 · ${esc(x.current_direction || x.origin_topic || '')}</span></div><button data-act="sel" data-tip="不带这条">×</button></div>`).join('')}</div>
          <svg class="ex-merge-svg" viewBox="0 0 120 ${H}" width="120" height="${H}" preserveAspectRatio="none">${picked.map((x, i) => `<path d="M0,${rowH * i + rowH / 2} C70,${rowH * i + rowH / 2} 50,${H / 2} 120,${H / 2}" fill="none" stroke="${RIDGE[i % 7]}" stroke-width="2.5" stroke-linecap="round"/>`).join('')}</svg>
          <div class="ex-merge-form"><span>注意力引导</span>
            <textarea data-handoff-focus placeholder="比如：重点提取这几个对话里关于 XX 的结论和没解决的问题，忽略样式讨论，列一份下一步清单。">${esc(h.focus)}</textarea>
            <input data-handoff-title value="${esc(h.title)}" placeholder="新会话标题（可以留空）" /></div>
        </div>
      </div>`;
  }
  function renderSessions() {
    if (S.handoff) return handoffView();
    const arr = visibleSessions().slice().sort((a, b) => String(b.update_time).localeCompare(String(a.update_time))).sort((a, b) => Number(S.pinned.has(b.id)) - Number(S.pinned.has(a.id)));
    const live = (a) => a.filter((s) => !S.pinned.has(s.id)).length;
    const days = []; arr.forEach((s) => { const d = S.pinned.has(s.id) ? '置顶' : dayOf(s.update_time); let g = days.find((x) => x.d === d); if (!g) { g = { d, list: [] }; days.push(g); } g.list.push(s); });
    const wd = (d) => { const t = new Date(d + 'T12:00:00'); return '周' + WEEKDAYS[(t.getDay() + 6) % 7]; };
    return `
      <div class="toolbar">
        <div class="seg">${[['today', '今日', live(TODAY)], ['all', '全部', live(ALL)], ['running', '运行中', live(ALL.filter((s) => s.run_state === 'RUN_STATE_RUNNING'))]].map(([k, l, n]) => `<button data-filter="${k}" class="${S.filter === k ? 'on' : ''}">${l} <b>${n}</b></button>`).join('')}</div>
        <input class="search" data-search placeholder="搜标题、项目或走向…" value="${esc(S.q)}" />
        <button class="btn ghost${S.showPinned ? ' active' : ''}" data-act="only-pinned">${icon('pin')}只看置顶</button>
        <button class="btn ghost${S.selMode ? ' active' : ''}" data-act="sel-mode" data-tip="选几个会话，并成一个新会话|长按某一行也能进入">${S.selMode ? '退出多选' : '多选'}</button>
      </div>
      ${S.selMode ? `<div class="ex-selbar"><b>${S.sel.size ? `已选 ${S.sel.size} 条线` : '点选要并到一起的会话'}</b><span class="grow"></span><button class="btn ghost" data-act="sel-clear">取消</button><button class="btn primary" data-act="handoff-open" ${S.sel.size ? '' : 'disabled'}>并成一条 →</button></div>` : ''}
      <div class="scroll ex-axis${S.selMode ? ' picking' : ''}" data-keep="axis">
        ${days.length ? days.map((g, i) => `
          <section class="ex-day" style="--k:${RIDGE[i % 7]}">
            <h3><b>${g.d === '置顶' ? '置顶' : shortDate(g.d)}</b>${g.d === '置顶' ? '' : `<span>${wd(g.d)}</span>`}<i>${g.list.length} 个会话 · ${g.list.reduce((a, s) => a + (s.turn_count || 0), 0)} 轮</i></h3>
            ${g.list.map(sessRow).join('')}
          </section>`).join('') : `<div class="empty"><b>${S.q ? `没有找到「${esc(S.q)}」` : '这里没有会话'}</b><span>${S.showPinned ? '在某个会话的「⋯」里点「置顶任务」，它会出现在这里' : '换个词，或者切到「全部」'}</span></div>`}
      </div>`;
  }

  function renderDetail(s) {
    const turns = turnsOf(s.id); const n = turns.length; const hasText = turns.some((t) => t.t); const origin = s.origin_topic || s.title; const now = s.current_direction || origin;
    const W = 1000; const H = 170; const base = 128; const xs = (i) => (n <= 1 ? W / 2 : 24 + (i / (n - 1)) * (W - 48));
    const bends = turns.filter((t) => t.f.length).length;
    // 山脊：纠偏的那一轮隆起，前后各带一点坡
    const h = turns.map((t) => (t.f.length ? 62 + (t.f.length - 1) * 22 : 0));
    const y = turns.map((_, i) => base - Math.max(h[i], (h[i - 1] || 0) * .28, (h[i + 1] || 0) * .28) - 6);
    const pts = turns.map((_, i) => [xs(i), y[i]]);
    const line = n > 1 ? smooth(pts) : '';
    const sel = X.turn != null && turns[X.turn] ? X.turn : null; const d = detailOf(s); const keyAt = (i) => d.timeline.find((k) => k.i === i);
    return `
      <div class="toolbar">
        <button class="btn ghost" data-act="back">${icon('back')}回到时间轴</button><span class="grow"></span>
        <span data-id="${esc(s.id)}" style="display:contents"><button class="btn ghost" data-act="summarize" data-tip="开一个新会话，总结这个任务的结论、坑和没做完的事">总结此任务</button><button class="btn ghost" data-act="to-note">存进思维行囊</button><button class="btn" data-act="d-title">${icon('wand')}AI 中文命名</button><button class="btn" data-act="d-pin">${icon('pin')}${S.pinned.has(s.id) ? '取消置顶' : '置顶'}</button><button class="btn primary" data-act="open">${icon('go')}直达会话</button></span>
      </div>
      <div class="scroll ex-detail" data-id="${esc(s.id)}">
        <div class="ex-dhero">
          <div class="ex-dtitle">${mark(s.project_label)}<div><h2>${esc(s.title)}</h2><p>${s.project_label ? esc(s.project_label) : '还没归到项目'} · ${s.turn_count || 0} 轮 · 最后更新 ${relTime(s.update_time)} · ${bends ? `纠偏过 <em>${bends} 次</em>` : '一路没有纠偏'}${s.drifted ? ' · 起点和现在已经不是同一件事' : ''}</p></div></div>
          ${n > 1 ? `
          <svg class="ex-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
            <defs><linearGradient id="exg" x1="0" x2="1"><stop offset="0" stop-color="${RIDGE[0]}"/><stop offset=".55" stop-color="${RIDGE[3]}"/><stop offset="1" stop-color="${RIDGE[6]}"/></linearGradient></defs>
            <path d="${line} L${xs(n - 1)},${H} L${xs(0)},${H} Z" fill="url(#exg)" opacity=".2"/>
            <path class="ex-line" d="${line}" fill="none" stroke="url(#exg)" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linecap="round"/>
          </svg>
          <div class="ex-dots">${turns.map((t, i) => `<button class="${t.f.length ? 'bad ' : ''}${keyAt(i) ? 'key ' : ''}${i === sel ? 'on' : ''}" style="left:${(xs(i) / W * 100).toFixed(2)}%;top:${(y[i] / H * 100).toFixed(1)}%" data-ux="turn:${i}" data-tip="第 ${i + 1} 轮|${esc(t.t)}${t.f.length ? `|提到「${t.f.join('」「')}」` : ''}"></button>`).join('')}</div>` : '<p class="ex-flat">这个会话只有一轮，没有走向可画。</p>'}
          <p class="ex-over">${esc(d.overview)}</p>
          <div class="ex-ends"><div><span>起点</span><p>${esc(origin)}</p></div><div class="now"><span>现在</span><p>${esc(now)}</p></div></div>
        </div>
        <div class="ex-dcols">
          ${d.timeline.length > 1 ? `<section class="ex-outline"><h3>时间线大纲<small>从全部轮次里取的几个节点，图上放大的圆点就是它们</small></h3>
            <div class="ex-ol">${d.timeline.map((k, i) => `<button class="${k.i === sel ? 'on' : ''}" data-ux="turn:${k.i}" style="--k:${RIDGE[Math.round(i / Math.max(1, d.timeline.length - 1) * 6)]}"><i></i><span>${esc(k.stage)}<time>第 ${k.i + 1} 轮${k.time ? ' · ' + esc(k.time) : ''}</time></span><p>${esc(k.text)}</p></button>`).join('')}</div></section>` : ''}
          <section><h3>一轮一轮看<small>${(s.turn_count || 0) > n ? `共 ${s.turn_count} 轮，这里有你说的 ${n} 轮` : `${n} 轮`}，${hasText ? '每轮是你那句话的开头' : '正在读取每一轮的内容…'}</small></h3>
            <div class="ex-turns">${turns.map((t, i) => `<button class="${i === sel ? 'on' : ''}${t.f.length ? ' bad' : ''}" data-ux="turn:${i}"><i>${i + 1}</i><span>${esc(t.t)}</span>${t.f.map((f) => `<em>${esc(f)}</em>`).join('')}</button>`).join('')}</div></section>
          <section><h3>接着聊可以这样开头</h3>
            ${sel != null ? `<button class="ex-start hot" data-go="say:${esc(s.id)}" data-text="接着第 ${sel + 1} 轮说的「${esc(turns[sel].t)}」继续：" data-tip="复制这句话并跳到对话"><small>从第 ${sel + 1} 轮接着聊</small>${esc(turns[sel].t || `第 ${sel + 1} 轮`)}</button>` : ''}
            ${startersOf(s).map((t) => `<button class="ex-start" data-go="say:${esc(s.id)}" data-text="${esc(t)}" data-tip="复制这句话并跳到对话">${esc(t)}</button>`).join('')}
            <p class="ex-hint">点左边某一轮或者图上的圆点，可以从那一轮接着聊。点一句开头会把它复制好，再跳到那个对话。</p></section>
        </div>
      </div>`;
  }

  function renderNotes() {
    const list = notesOf(); const count = (f) => notesOf(f).length;
    const picks = knownTags().map((t) => `<button data-tag-pick="${esc(t)}" style="${tagStyle(t)}">${esc(t)}</button>`).join('');
    return `
      <div class="ex-band">
        <div class="ex-write"><textarea data-note-text placeholder="记一条，⌘↵ 存入…"></textarea><div><input data-note-tag placeholder="标签" /><span class="ex-tags">${picks}</span><span class="grow"></span><button class="btn primary" data-nact="save">存入<kbd>⌘↵</kbd></button></div></div>
        <div class="ex-strip" data-keep="strip">
          ${list.length ? list.map((n, i) => (S.editNote === n.id ? `
            <article class="ex-note editing" style="--k:${RIDGE[(i * 2) % 7]}" data-nid="${n.id}">
              <textarea data-edit-text>${esc(n.content)}</textarea>
              <div class="ex-note-acts"><input data-edit-tag value="${esc(n.tag || '')}" placeholder="标签" /><span class="grow"></span><button class="btn ghost" data-nact="edit-cancel">取消</button><button class="btn primary" data-nact="edit-save">保存</button></div>
            </article>` : `
            <article class="ex-note${n.pinned ? ' pinned' : ''}" style="--k:${RIDGE[(i * 2) % 7]}" data-nid="${n.id}">
              <div class="ex-note-meta">${n.pinned ? '<em>置顶</em>' : ''}${n.tag ? `<span class="ex-tag" style="${tagStyle(n.tag)}">${esc(n.tag)}</span>` : ''}<span class="grow"></span><time>${n.time}</time></div>
              <p data-nact="edit" data-tip="点一下直接改">${esc(n.content)}</p>
              <div class="ex-note-acts">${n.status === 'archived' ? '<button class="btn" data-nact="restore">恢复</button><span class="grow"></span><button class="btn ghost" data-nact="delete">删除</button>' : `<button class="btn" data-nact="start">一键新会话</button>${n.linked ? '<button class="btn ghost" data-nact="open-linked" data-tip="打开它带出来的那个会话">↗</button>' : ''}<span class="grow"></span><button class="btn ghost" data-nact="pin" data-tip="${n.pinned ? '取消置顶' : '置顶'}">${icon('pin')}</button><button class="btn ghost" data-nact="copy" data-tip="复制">${icon('copy')}</button><button class="btn ghost" data-nact="archive" data-tip="归档">${icon('archive')}</button><button class="btn ghost" data-nact="delete" data-tip="删除">×</button>`}</div>
            </article>`)).join('') : '<p class="ex-hint">这一类还没有便签。</p>'}
        </div>
        <div class="ex-band-side">
          ${[['active', '活跃'], ['pinned', '置顶'], ['archived', '已归档']].map(([k, l]) => `<button data-nf="${k}" class="${S.noteFilter === k ? 'on' : ''}">${l}<b>${count(k)}</b></button>`).join('')}
          <button data-nact="digest" data-tip="把活跃便签打包交给 Harness 主人格归纳|原便签保留，不归档">今日灵感整理</button>
          <button data-notes class="up">推回去 ↑</button>
        </div>
      </div>`;
  }

  function ridge(grid) {
    const W = 1000, H = 250, step = 26, amp = 92; const max = Math.max(1, ...grid.flat());
    const X = (h) => (h / 23) * W;
    const rows = grid.map((row, r) => {
      const base = H - (6 - r) * step - 4; // 周一在最上面
      const pts = row.map((v, h) => [X(h), base - (v / max) * amp]);
      const total = row.reduce((a, b) => a + b, 0); const ph = row.indexOf(Math.max(...row));
      return { r, base, total, ph, d: `${smooth(pts)} L${W},${base} L0,${base} Z` };
    });
    const peakRow = rows.reduce((a, b) => (b.total > a.total ? b : a), rows[0]);
    return {
      rows, peakRow,
      svg: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="一周七天每小时的会话起伏">
        ${rows.map((o) => `<g class="r" style="--i:${o.r}"><path class="fill" d="${o.d}" fill="${RIDGE[o.r]}" fill-opacity=".9"></path>
          <rect class="rowhit" x="0" y="${o.base - 26}" width="${W}" height="26" data-tip="周${WEEKDAYS[o.r]}|${o.total} 个会话${o.total ? `|${o.ph} 点最多` : ''}"></rect></g>`).join('')}
      </svg>`,
    };
  }
  function area(daily) {
    const W = 300, H = 84; const max = Math.max(1, ...daily.map((d) => d.work)); const n = daily.length;
    const pts = daily.map((d, i) => [n === 1 ? 0 : (i / (n - 1)) * W, H - 6 - (d.work / max) * (H - 16)]);
    const d = smooth(pts); const slot = W / n;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><linearGradient id="e-g" x1="0" x2="1"><stop offset="0" stop-color="#f6b26b"/><stop offset=".6" stop-color="#e2553d"/><stop offset="1" stop-color="#8a4a8f"/></linearGradient>
      <linearGradient id="e-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2553d" stop-opacity=".22"/><stop offset="1" stop-color="#e2553d" stop-opacity="0"/></linearGradient></defs>
      <path d="${d} L${W},${H} L0,${H} Z" fill="url(#e-a)"></path><path class="ln" pathLength="1" d="${d}"></path>
      ${daily.map((x, i) => `<rect class="hit" x="${i * slot}" y="0" width="${slot}" height="${H}" data-tip="${shortDate(x.date)} 周${WEEKDAYS[x.weekday]}|业务会话 ${x.work} 个|共 ${x.turns} 轮"></rect>`).join('')}</svg>`;
  }

  function renderInsights(ins, state) {
    const x = derive(ins); const { ch, st, daily } = x; const rg = ridge(ch.weekday_hour || Array.from({ length: 7 }, () => new Array(24).fill(0)));
    const maxP = Math.max(1, ...ch.projects.map((p) => p.count));
    const colors = { normal: '#cdbfb2', drifted: 'var(--warn)', friction: 'var(--bad)' };
    return `
    <div class="ins">
      <section class="e-hero">
        <div class="e-head">
          <div><h2>${esc(st.period_label)}最高的一道山脊是<em>周${WEEKDAYS[rg.peakRow.r]}</em>，${rg.peakRow.ph} 点前后到顶</h2>
            <p>${shortDate(daily[0].date)} – ${shortDate(daily[daily.length - 1].date)} · ${st.work_sessions} 个会话 · ${x.turnsTotal} 轮 · 晚上 6 点以后占 ${x.eveningPct}%</p></div>
          <span class="grow"></span>${periodSeg(ins)}<button class="btn" data-act="reanalyze">${icon('refresh')}重新分析</button>
        </div>
        <div class="e-ridge">
          <div class="e-wd">${WEEKDAYS.map((w) => `<span>周${w}</span>`).join('')}</div>
          ${rg.svg}
          <div class="e-sum">${rg.rows.map((o) => `<span class="${o === rg.peakRow ? 'peak' : ''}">${o.total} 个</span>`).join('')}</div>
          <div class="e-axis">${[0, 3, 6, 9, 12, 15, 18, 21, 23].map((h) => `<span>${h} 时</span>`).join('')}</div>
        </div>
      </section>
      <div class="e-grid">
        <section class="e-card e-area">
          <h3>每天开了多少个<small>只算业务会话</small></h3>
          <div class="e-big">${x.peakDay.work}<small>个，${shortDate(x.peakDay.date)} 周${WEEKDAYS[x.peakDay.weekday]}最多</small></div>
          ${area(daily)}
          <div class="e-days"><span>${shortDate(daily[0].date)}</span><span>${shortDate(daily[Math.floor(daily.length / 2)].date)}</span><span>${shortDate(daily[daily.length - 1].date)}</span></div>
        </section>
        <section class="e-card">
          <h3>会话收得怎么样<small>点一类看明细</small></h3>
          <div class="e-pill${state.health ? ' focused' : ''}">${healthDefs.map((d) => `<button class="${d.k}" style="flex:${x.h[d.k].count}" data-health="${d.k}" aria-pressed="${state.health === d.k}" data-tip="${d.lbl}|${x.h[d.k].count} 个，占 ${x.pct(d.k)}%|${d.desc}"></button>`).join('')}</div>
          <div style="margin-top:8px">${healthDefs.map((d) => `<button class="e-hk" data-health="${d.k}" aria-pressed="${state.health === d.k}"><i style="background:${colors[d.k]}"></i><span>${d.lbl}</span><b>${x.h[d.k].count}</b><em>${x.pct(d.k)}%</em></button>`).join('')}</div>
          ${state.health ? healthList(ins, state.health, 3) : ''}
        </section>
        <section class="e-card">
          <h3>时间花在哪些项目<small>已归类 ${ch.projects_classified} 个</small></h3>
          ${ch.projects.slice(0, 5).map((p) => `<div class="e-lol" data-tip="${esc(p.name)}|${p.count} 个会话，占已归类的 ${Math.round(p.share * 100)}%"><span>${esc(p.name)}</span><i style="--w:${(p.count / maxP) * 100}%"></i><b>${p.count}</b></div>`).join('')}
          <p class="e-foot">另有 ${ch.projects_unclassified} 个会话还没归到项目，不计入。</p>
        </section>
        <div class="e-two">
          <section class="e-card"><h3>${icon('spark')}下次可以这样做</h3>${(ins.session_tips || []).map((t) => `<div class="e-adv"><b>${esc(t.title)}</b><p>${esc(t.detail)}</p></div>`).join('')}</section>
          <section class="e-card"><h3>${icon('wand')}系统可以改的地方</h3>${(ins.system_ideas || []).map((t, i) => { const code = state.pushed[`${state.period}_${i}`]; return `<div class="e-adv"><b>${esc(t.title)}</b><p>${esc(t.detail)}</p><button class="btn${code ? ' done' : ''}" data-act="idea" data-idea="${i}" ${code ? 'disabled' : ''}>${code ? `${icon('check')}已入看板 ${esc(code)}` : `${icon('go')}转入系统看板`}</button></div>`; }).join('')}</section>
        </div>
      </div>
    </div>`;
  }
  return {
    renderBrief, renderSessions, renderDetail, renderNotes, renderInsights, notesOverlay: true,
    onAct(act, el, live) {
      const parts = act.split(':'); const k = parts[0];
      if (k === 'gone') { const id = parts.slice(1).join(':'); X.gone.add(id); S.persist({ gone: [...X.gone], goneDay: dayOf(Date.now()) }); live.toast('今天先不管它', () => { X.gone.delete(id); S.persist({ gone: [...X.gone] }); live.paint(false); }); return true; }
      if (k === 'mv' || k === 'first') {
        const v = k === 'mv' ? parts.pop() : 0; const id = parts.slice(1).join(':');
        const open = ordered().filter((t) => !S.done.has(t.id)).map((t) => t.id); const i = open.indexOf(id); if (i < 0) return false;
        const j = k === 'first' ? 0 : Math.max(0, Math.min(open.length - 1, i + Number(v))); open.splice(i, 1); open.splice(j, 0, id);
        X.order = [...open, ...X.order.filter((x) => !open.includes(x))]; S.persist({ order: X.order }); return true;
      }
      if (k === 'done-all') { X.allDone = !X.allDone; return true; }
      if (k === 'turn') { X.turn = X.turn === Number(parts[1]) ? null : Number(parts[1]); return true; }
    },
    afterPaint() { if (S.view !== 'sessions' || !S.detail) X.turn = null; },
  };
  }
})(window);
