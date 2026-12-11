/* 任务管理 · 主题「糖块」
   三块页面都是「大块、一次一件、按下去有分量」。今日启动：一次只看一张大卡，三个大按钮处理完自动换下一张。
   任务管理：两列大卡片，点一下原地翻面看详情。思维行囊：底部托盘里的一排贴纸，拖到会话卡上就是带着它开新会话。
   周期洞察：几块大色块拼成的看板。数据和操作都来自主题运行时（_kit.js）。 */
(function (global) {
  'use strict';
  if (!global.DSHThemeKit) return;
  global.DSHThemeKit.register('candy', { label: '糖块', swatch: 'conic-gradient(#ffd84d 0 25%, #7cc4ff 0 50%, #ff9ec2 0 75%, #8fe0b0 0)', brand: '任务管理', make });

  function make(DSH) {
  const { S, D, esc, icon, mark, relTime, shortDate, dayOf, todos, recents, visibleSessions, sessById, turnsOf, startersOf, notesOf, ALL, TODAY, WEEKDAYS, routines, handoffs, detailOf, menuItems, tagStyle, knownTags, derive, healthDefs, healthList, periodSeg } = DSH;
  const X = S.x; const today = S.saved.day === dayOf(Date.now()); X.q = null; X.gone = new Set(today ? S.saved.gone || [] : []); X.later = new Set(today ? S.saved.later || [] : []); X.justDone = new Set(); X.shown = null;
  const keep = () => S.persist({ day: dayOf(Date.now()), gone: [...X.gone], later: [...X.later] });
  const COLORS = ['y', 'b', 'p', 'g', 'o'];

  function deck() {
    // 这一摞里只放还没勾的待办（这次打开后勾掉的留着显示进度），加上昨天没收尾的对话
    const all = [...todos().filter((t) => !S.done.has(t.id) || X.justDone.has(t.id)).map((t) => ({ id: t.id, kind: 'todo', t: t.t, c: t.c })), ...recents().map((r) => ({ id: r.id, sid: r.sid, kind: 'talk', t: r.origin, c: `聊了 ${r.turns} 轮，停在：${r.latest}`, project: r.project }))];
    if (!X.q) X.q = all.map((x) => x.id);
    all.forEach((x) => { if (!X.q.includes(x.id)) X.q.unshift(x.id); });
    return X.q.map((id) => all.find((x) => x.id === id)).filter(Boolean);
  }
  const closed = (x) => S.done.has(x.id) || X.gone.has(x.id);
  function renderBrief() {
    const all = deck(); const rest = all.filter((x) => !closed(x)); const cur = rest[0]; const next = rest[1];
    const fresh = cur && X.shown !== cur.id; X.shown = cur ? cur.id : null;
    const sq = (x) => `<i class="${S.done.has(x.id) ? 'done' : X.gone.has(x.id) ? 'gone' : cur && x.id === cur.id ? 'cur' : X.later.has(x.id) ? 'later' : ''}" data-tip="${esc(x.t.slice(0, 24))}|${S.done.has(x.id) ? '完成了' : X.gone.has(x.id) ? '放下了' : cur && x.id === cur.id ? '正在看这张' : X.later.has(x.id) ? '说了晚点' : '还没看'}">${S.done.has(x.id) ? icon('check') : ''}</i>`;
    return `
      <div class="gx-brief">
        <div class="gx-prog"><b>${all.length - rest.length} / ${all.length}</b><div>${all.map(sq).join('')}</div><span>今天已经勾掉 ${todos().filter((t) => S.done.has(t.id)).length} 件</span></div>
        <div class="gx-stage">
          ${cur ? `
            ${rest[2] ? '<div class="gx-back b2"></div>' : ''}${next ? `<div class="gx-back b1"><span>下一张：${esc(next.t)}</span></div>` : ''}
            <article class="gx-big ${cur.kind}${fresh ? ' in' : ''}" data-cur="${cur.id}">
              <em>${cur.kind === 'todo' ? '待办' : '昨天没收尾的对话'}${X.later.has(cur.id) ? ' · 刚才说了晚点' : ''}</em>
              <h2>${esc(cur.t)}</h2>
              <p>${esc(cur.c)}</p>
              <div class="gx-btns">
                <button class="gx-btn go" data-ux="start"><b>${cur.kind === 'todo' ? '开始做' : '接着聊'}</b><kbd>↵</kbd></button>
                <button class="gx-btn later" data-ux="later"><b>晚点</b><kbd>→</kbd></button>
                <button class="gx-btn ok" data-ux="done"><b>${cur.kind === 'todo' ? '完成' : '不管了'}</b><kbd>空格</kbd></button>
              </div>
            </article>` : `
            <article class="gx-big clear in"><em>清空了</em><h2>这一摞都过完了</h2><p>完成 ${all.filter((x) => S.done.has(x.id)).length} 张，放下 ${all.filter((x) => X.gone.has(x.id)).length} 张。</p>
              ${all.some((x) => X.gone.has(x.id)) ? '<div class="gx-btns"><button class="gx-btn later" data-ux="again"><b>把放下的再过一遍</b></button></div>' : ''}</article>`}
        </div>
        ${routines().length ? `<div class="gx-clean"><span>有 ${routines().length} 条系统早晚盘对话</span><button data-act="clean-routines">一键清理</button></div>` : ''}
        <div class="gx-add">${icon('plus')}<input data-add-todo placeholder="加一张今天要做的事，回车就排到最前面" /></div>
      </div>`;
  }

  const colorOf = (s) => { const names = ['', ...new Set(ALL.map((x) => x.project_label).filter(Boolean))]; return s.project_label ? COLORS[names.indexOf(s.project_label) % COLORS.length] : 'w'; };
  function flipCard(s) {
    const run = s.run_state === 'RUN_STATE_RUNNING'; const pinned = S.pinned.has(s.id); const origin = s.origin_topic || s.title; const now = s.current_direction || origin;
    const bends = turnsOf(s.id).filter((t) => t.f.length); const n = s.turn_count || 0; const dd = detailOf(s);
    return `
      <div class="gx-flip${S.detail === s.id && !S.selMode ? ' flipped' : ''}${S.sel.has(s.id) ? ' picked' : ''}${S.menu === s.id ? ' menu-open' : ''}" data-id="${esc(s.id)}" data-press="${esc(s.id)}" data-drop="sess:${esc(s.id)}">
        ${S.selMode ? `<span class="gx-pick">${icon('check')}</span>` : `<button class="gx-more" data-act="menu" data-tip="更多操作">⋯</button>`}
        ${S.menu === s.id ? `<div class="gx-menu">${menuItems(s).map((m) => (m ? `<button data-act="${m[0]}">${m[1]}</button>` : '')).join('')}</div>` : ''}
        <div class="gx-inner">
          <article class="gx-face front c-${colorOf(s)}" ${S.selMode ? 'data-act="sel"' : `data-ux="flip:${esc(s.id)}"`}>
            <div class="gx-face-top">${mark(s.project_label)}<span>${esc(s.project_label || '没归类')}</span><span class="grow"></span>${pinned ? '<u class="pin">置顶</u>' : ''}${run ? '<u class="run">运行中</u>' : ''}${s.drifted ? '<u class="drift">话题变了</u>' : ''}${s.friction ? '<u class="drift">有摩擦</u>' : ''}</div>
            <h3>${esc(s.title)}</h3>
            <p>${esc(now)}</p>
            <div class="gx-face-foot"><span class="gx-blocks">${'<i></i>'.repeat(Math.min(12, Math.max(1, Math.ceil(n / 5))))}</span><b>${n} 轮</b><span class="grow"></span><time>${relTime(s.update_time)}</time><span class="gx-turn">点一下翻面 ↻</span></div>
          </article>
          <article class="gx-face back" data-ux="flip:${esc(s.id)}">
            <div class="gx-two"><div><em>起点</em><p>${esc(origin)}</p></div><div class="now"><em>现在</em><p>${esc(now)}</p></div></div>
            <div class="gx-meta" data-tip="${esc(dd.overview)}"><b>${n}</b> 轮 · 纠偏 <b>${bends.length}</b> 次${bends.length ? `（${[...new Set(bends.flatMap((t) => t.f))].slice(0, 3).map(esc).join('、')}）` : ''}</div>
            ${dd.timeline.length > 2 ? `<ol class="gx-tl">${dd.timeline.slice(1, -1).map((k) => `<li data-tip="第 ${k.i + 1} 轮${k.time ? ' · ' + esc(k.time) : ''}|${esc(k.text)}"><i>${k.i + 1}</i><span>${esc(k.text)}</span></li>`).join('')}</ol>` : ''}
            <button class="gx-say" data-go="say:${esc(s.id)}" data-text="${esc(startersOf(s)[0])}" data-tip="复制这句话并跳到对话">${esc(startersOf(s)[0])}</button>
            <div class="gx-back-btns"><button class="btn" data-act="title" data-tip="AI 中文命名">${icon('wand')}</button><button class="btn" data-act="pin">${icon('pin')}${pinned ? '取消' : '置顶'}</button><button class="btn" data-act="archive" data-tip="归档">${icon('archive')}</button><button class="btn" data-act="summarize">总结</button><button class="btn" data-act="to-note">存进行囊</button><span class="grow"></span><button class="btn primary" data-act="open">${icon('go')}直达</button></div>
          </article>
        </div>
      </div>`;
  }
  function handoffCard() {
    const picked = ALL.filter((x) => S.sel.has(x.id)); const h = S.handoff || { focus: '', title: '' };
    return `
      <div class="toolbar"><button class="btn ghost" data-act="handoff-close">${icon('back')}回去接着选</button><span class="grow"></span><button class="btn" data-act="sel-clear">取消</button></div>
      <div class="scroll gx-pack">
        <div class="gx-pack-pile">${picked.map((x, i) => `<div class="gx-pack-card c-${colorOf(x)}" data-id="${esc(x.id)}" style="--rot:${[-3, 2, -1.5, 3, -2][i % 5]}deg"><b>${esc(x.title)}</b><span>${x.turn_count || 0} 轮</span><button data-act="sel" data-tip="拿出去">×</button></div>`).join('')}</div>
        <div class="gx-pack-arrow">→</div>
        <article class="gx-big gx-pack-form in"><em>汇总 Handoff · ${picked.length} 个会话装进一个新会话</em>
          <textarea data-handoff-focus placeholder="告诉新会话只看什么。比如：重点提取这几个对话里关于 XX 的结论和没解决的问题，忽略样式讨论，列一份下一步清单。">${esc(h.focus)}</textarea>
          <input data-handoff-title value="${esc(h.title)}" placeholder="新会话标题（可以留空）" />
          <div class="gx-btns"><button class="gx-btn go" data-act="handoff-submit"><b>创建汇总新会话</b><kbd>⌘↵</kbd></button></div></article>
      </div>`;
  }
  function renderSessions() {
    if (S.handoff) return handoffCard();
    const arr = visibleSessions(); const live = (a) => a.filter((s) => !S.pinned.has(s.id)).length;
    return `
      <div class="toolbar">
        <div class="seg">${[['today', '今日', live(TODAY)], ['all', '全部', live(ALL)], ['running', '运行中', live(ALL.filter((s) => s.run_state === 'RUN_STATE_RUNNING'))]].map(([k, l, n]) => `<button data-filter="${k}" class="${S.filter === k ? 'on' : ''}">${l} <b>${n}</b></button>`).join('')}</div>
        <input class="search" data-search placeholder="搜标题、项目或走向…" value="${esc(S.q)}" />
        <button class="btn ghost${S.showPinned ? ' active' : ''}" data-act="only-pinned">${icon('pin')}只看置顶</button>
        <button class="btn${S.selMode ? ' primary' : ''}" data-act="sel-mode" data-tip="选几张卡，装进一个新会话|长按卡片也能进入">${S.selMode ? '退出多选' : '多选'}</button>
      </div>
      ${S.selMode ? `<div class="gx-selbar"><b>${S.sel.size ? `选了 ${S.sel.size} 张` : '点卡片来选'}</b><span class="grow"></span><button class="gx-btn go" data-act="handoff-open" ${S.sel.size ? '' : 'disabled'}><b>汇总 Handoff</b></button></div>` : ''}
      <div class="scroll gx-grid${S.selMode ? ' picking' : ''}" data-keep="grid">${arr.length ? arr.map(flipCard).join('') : `<div class="empty"><b>${S.q ? `没有找到「${esc(S.q)}」` : '这里没有会话'}</b><span>换个词，或者切到「全部」</span></div>`}</div>`;
  }

  function renderNotes() {
    const arc = S.noteFilter === 'archived'; const list = notesOf(arc ? 'archived' : 'active');
    return `
      <div class="gx-lip"><button class="gx-handle" data-notes><b>贴纸托盘</b><i>${notesOf('active').length}</i><span>${S.notesPop ? '收起 ▼' : '拉开 ▲'}</span></button>
        <span class="grow"></span><button class="btn" data-nact="digest" data-tip="把在用的贴纸打包交给 Harness 主人格归纳|原贴纸保留">今日灵感整理</button><span class="gx-liptip">把贴纸拖到会话卡上，就带着它开新会话</span>
        <div class="seg small"><button data-nf="active" class="${arc ? '' : 'on'}">在用</button><button data-nf="archived" class="${arc ? 'on' : ''}">收起来的 <b>${notesOf('archived').length}</b></button></div></div>
      <div class="gx-tray">
        <div class="gx-sticker new"><textarea data-note-text placeholder="写一张新贴纸…"></textarea><div class="gx-tagrow"><input data-note-tag placeholder="标签" />${knownTags().map((t) => `<button data-tag-pick="${esc(t)}" style="${tagStyle(t)}">${esc(t)}</button>`).join('')}</div><button class="btn primary" data-nact="save">贴上 <kbd>⌘↵</kbd></button></div>
        ${list.map((n, i) => `
          <article class="gx-sticker c${i % 4}${n.pinned ? ' pinned' : ''}" style="--rot:${[-2, 1.5, -1, 2.5][i % 4]}deg" data-nid="${n.id}" ${arc ? '' : `data-drag="note:${n.id}"`}>
            ${S.editNote === n.id ? `<textarea data-edit-text data-nodrag>${esc(n.content)}</textarea><input data-edit-tag value="${esc(n.tag || '')}" placeholder="标签" /><div class="gx-sticker-acts on"><button class="btn primary" data-nact="edit-save">保存</button><button class="btn" data-nact="edit-cancel">取消</button></div></article>` : `${n.tag ? `<em style="${tagStyle(n.tag)}">${esc(n.tag)}</em>` : ''}<p>${esc(n.content)}</p>
            <div class="gx-sticker-acts">${arc ? '<button class="btn" data-nact="restore">拿回来</button><button class="btn" data-nact="delete">删掉</button>' : `<button class="btn" data-nact="start" data-tip="带着它开新会话">${icon('go')}</button><button class="btn" data-nact="edit" data-tip="改内容">改</button><button class="btn" data-nact="pin" data-tip="${n.pinned ? '取消置顶' : '置顶，排到最前'}">${icon('pin')}</button><button class="btn" data-nact="copy" data-tip="复制">${icon('copy')}</button><button class="btn" data-nact="archive" data-tip="收起来">${icon('archive')}</button><button class="btn" data-nact="delete" data-tip="删掉">×</button>`}</div>
          </article>`}`).join('')}
      </div>`;
  }

  function step(kind, live) {
    const card = live.main.querySelector('.gx-big[data-cur]'); if (!card) return;
    const id = card.dataset.cur; const x = deck().find((d) => d.id === id); if (!x) return;
    if (kind === 'start') { if (x.kind === 'todo') live.startTodo(id); else live.openConv(x.sid); return; }
    card.classList.add(kind === 'later' ? 'out-r' : 'out-d');
    setTimeout(() => {
      if (kind === 'later') { X.later.add(id); X.q = [...X.q.filter((i) => i !== id), id]; keep(); live.paint(false); }
      else if (x.kind === 'todo') { X.justDone.add(id); live.toggleTodo(id); }
      else { X.gone.add(id); keep(); live.paint(false); live.toast('这个对话今天不管了', () => { X.gone.delete(id); X.q = [id, ...X.q.filter((i) => i !== id)]; keep(); live.paint(false); }); }
    }, 230);
  }
  function renderInsights(ins, state) {
    const x = derive(ins); const { ch, st, daily } = x;
    const maxD = Math.max(1, ...daily.map((d) => d.work)); const many = daily.length > 12; const every = many ? Math.ceil(daily.length / 7) : 1;
    const maxH = Math.max(1, ...ch.hourly);
    const hc = { normal: '#ffffff', drifted: 'var(--y)', friction: 'var(--bad)' };
    let acc = 0; const stops = healthDefs.map((d) => { const a = acc; acc += (x.h[d.k].count / Math.max(1, x.total)) * 360; return `${hc[d.k]} ${a}deg ${acc}deg`; }).join(', ');
    return `
    <div class="ins">
      <div class="g-head">
        <h2>${esc(st.period_label)}开了<mark>${st.work_sessions} 个</mark>会话，聊了<mark class="y">${x.turnsTotal} 轮</mark></h2>
        <span class="grow"></span>${periodSeg(ins)}<button class="btn" data-act="reanalyze">${icon('refresh')}重新分析</button>
      </div>
      <div class="g-grid">
        <section class="g-card g7 c-y">
          <span class="g-stamp">${shortDate(x.peakDay.date)} 最多！</span>
          <h3>哪天开得多<small>每天的业务会话数</small></h3>
          <div class="g-bars${many ? ' thin' : ''}">${daily.map((d, i) => `<div class="g-col${d === x.peakDay ? ' peak' : ''}" data-tip="${shortDate(d.date)} 周${WEEKDAYS[d.weekday]}|业务会话 ${d.work} 个|共 ${d.turns} 轮"><em>${d.work || ''}</em><div class="blk" style="height:${Math.max(4, (d.work / maxD) * 100)}%;--i:${i}"></div><span>${(!many || i % every === 0 || i === daily.length - 1) ? (many ? shortDate(d.date) : `周${WEEKDAYS[d.weekday]}`) : '&nbsp;'}</span></div>`).join('')}</div>
        </section>
        <section class="g-card g5 c-b">
          <h3>几点在聊<small>一格一小时，数字是会话数</small></h3>
          <div class="g-hours">${ch.hourly.map((v, h) => { const l = v === 0 ? 'z' : h === x.peakHour ? 'peak' : `l${Math.min(3, Math.ceil((v / maxH) * 3))}`; return `<div class="g-hr ${l}" style="--i:${h}" data-tip="${String(h).padStart(2, '0')}:00 – ${String(h).padStart(2, '0')}:59|业务会话 ${v} 个"><small>${h}</small>${v || '·'}</div>`; }).join('')}</div>
          <p class="g-note">${x.peakHour} 点最多，晚上 6 点以后占 ${x.eveningPct}%。</p>
        </section>
        <section class="g-card g6 c-p">
          <h3>收得怎么样<small>点右边的块看明细</small></h3>
          <div class="g-pie"><div class="disc" data-n="${x.total}" style="background:conic-gradient(${stops})"></div>
            <div class="g-keys">${healthDefs.map((d) => `<button class="g-key" data-health="${d.k}" aria-pressed="${state.health === d.k}" data-tip="${d.lbl}|${d.desc}"><i style="background:${hc[d.k]}"></i><span>${d.lbl}</span><b>${x.h[d.k].count}</b><em>${x.pct(d.k)}%</em></button>`).join('')}</div></div>
          ${state.health ? healthList(ins, state.health, 3) : ''}
        </section>
        <section class="g-card g6 c-g">
          <h3>花在哪些项目<small>一块一个会话</small></h3>
          ${ch.projects.slice(0, 5).map((p) => `<div class="g-bricks" data-tip="${esc(p.name)}|${p.count} 个会话，占已归类的 ${Math.round(p.share * 100)}%"><span>${esc(p.name)}</span><span class="bx">${Array.from({ length: Math.min(p.count, 14) }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</span><b>${p.count}</b></div>`).join('')}
          <div class="g-un">还有 ${ch.projects_unclassified} 个会话没归到项目</div>
        </section>
        <section class="g-card g6"><h3>${icon('spark')}下次可以这样做</h3>${(ins.session_tips || []).map((t, i) => `<div class="g-adv"><b><i>${i + 1}</i>${esc(t.title)}</b><p>${esc(t.detail)}</p></div>`).join('')}</section>
        <section class="g-card g6"><h3>${icon('wand')}系统可以改的地方</h3>${(ins.system_ideas || []).map((t, i) => { const code = state.pushed[`${state.period}_${i}`]; return `<div class="g-adv"><b><i>${i + 1}</i>${esc(t.title)}</b><p>${esc(t.detail)}</p><button class="btn${code ? ' done' : ''}" data-act="idea" data-idea="${i}" ${code ? 'disabled' : ''}>${code ? `${icon('check')}已入看板 ${esc(code)}` : `${icon('go')}转入系统看板`}</button></div>`; }).join('')}</section>
      </div>
    </div>`;
  }
  return {
    renderBrief, renderSessions, renderNotes, renderInsights, notesOverlay: true, detailInline: true,
    onAct(act, el, live) {
      const i = act.indexOf(':'); const k = i < 0 ? act : act.slice(0, i); const id = i < 0 ? '' : act.slice(i + 1);
      if (k === 'start' || k === 'later' || k === 'done') { step(k, live); return false; }
      if (k === 'again') { X.gone.clear(); X.later.clear(); keep(); return true; }
      if (k === 'flip') {
        // 直接改类名，让翻面的过渡能播完；状态同时记下来。背面的中间几步要等详情读回来
        S.detail = S.detail === id ? null : id;
        live.main.querySelectorAll('.gx-flip').forEach((c) => c.classList.toggle('flipped', c.dataset.id === S.detail));
        if (S.detail) live.ensureDetail(S.detail);
        return false;
      }
    },
    onKey(e, live) {
      if ((e.target.matches && e.target.matches('input, textarea')) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (S.view !== 'brief') return;
      if (e.key === 'Enter') step('start', live); else if (e.key === 'ArrowRight') step('later', live); else if (e.key === ' ') { e.preventDefault(); step('done', live); }
    },
    bind(app, live) {
      // 把贴纸拖到会话卡上：带着这张贴纸和那个会话目前的走向，开一个新会话
      DSH.dnd(app, (val, drop) => {
        const a = val.split(':'); const b = drop.split(':'); if (a[0] !== 'note' || b[0] !== 'sess') return;
        const s = sessById(b.slice(1).join(':')); if (!s) return;
        live.startNote(a.slice(1).join(':'), `\n\n相关会话「${s.title}」目前的走向：${s.current_direction || s.origin_topic || '—'}`);
      });
    },
  };
  }
})(window);
