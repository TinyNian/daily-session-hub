/* Daily Session Hub — Antigravity Host Client (Left-sidebar "思维行囊" + Shadow DOM Popover) */
(function () {
  'use strict';

  const boot = window.__DAILY_SESSION_HUB_BOOT__ || {};
  const BINDING = boot.binding || '__dailySessionHubRpc';
  const CODE_HASH = boot.codeHash || 'v1';

  if (window.__dailySessionHub && window.__dailySessionHub.codeHash === CODE_HASH) {
    if (boot.initialCounts && typeof window.__dailySessionHub.onCounts === 'function') {
      window.__dailySessionHub.onCounts(boot.initialCounts);
    }
    return;
  }
  if (window.__dailySessionHub && typeof window.__dailySessionHub.stop === 'function') {
    try { window.__dailySessionHub.stop(); } catch {}
  }

  const NAV_STYLE_ID = 'daily-session-hub-nav-style';
  const NAV_TEST_ID = 'sidebar-nav-item-daily-session-hub';
  const HOST_ID = 'daily-session-hub-popover-host';
  const NAV_ICON = '<svg class="dsh-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/><path d="M13 9h4"/><path d="M13 13h4"/></svg>';

  let disposed = false;
  let reqSeq = 1;
  let counts = boot.initialCounts || {};
  let navBtn = null;
  let navBadge = null;
  let host = null;
  let ui = null;
  let scanTimer = null;
  let skinObserver = null;
  const pendingRpc = new Map();

  function rpc(action, payload = {}) {
    return new Promise((resolve) => {
      const fn = window[BINDING];
      if (typeof fn !== 'function') {
        resolve({ ok: false, offline: true, error: '插件后台未就绪，请稍后再试' });
        return;
      }
      const id = `dsh_${reqSeq++}_${Date.now().toString(36)}`;
      const timer = setTimeout(() => {
        pendingRpc.delete(id);
        resolve({ ok: false, error: '请求超时' });
      }, 30000);
      pendingRpc.set(id, { resolve, timer });
      try {
        fn(JSON.stringify({ id, action, payload }));
      } catch (err) {
        clearTimeout(timer);
        pendingRpc.delete(id);
        resolve({ ok: false, error: String(err?.message || err) });
      }
    });
  }

  function resolveRpc(id, result) {
    const entry = pendingRpc.get(id);
    if (!entry) return;
    pendingRpc.delete(id);
    clearTimeout(entry.timer);
    entry.resolve(result || { ok: false, error: '空响应' });
  }

  function isHostDark() {
    const html = document.documentElement;
    if (html.classList.contains('dark') || html.getAttribute('data-theme') === 'dark') return true;
    if (html.classList.contains('light') || html.getAttribute('data-theme') === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches || false;
  }

  function hostSkin() {
    const b = document.body;
    const h = document.documentElement;
    const mode = (attr) => {
      const v = b.getAttribute(attr);
      return v === 'dark' || v === 'light' ? v : (isHostDark() ? 'dark' : 'light');
    };
    const customAcc = (() => {
      try {
        return (
          getComputedStyle(h).getPropertyValue('--mochi-accent').trim() ||
          getComputedStyle(b).getPropertyValue('--mochi-accent').trim() ||
          ''
        );
      } catch {
        return '';
      }
    })();
    if (b.hasAttribute('data-mochi')) {
      const pal = b.getAttribute('data-mochi-variant') || 'lavender';
      return { look: 'mochi', pal, theme: mode('data-mochi-theme'), accent: customAcc };
    }
    if (b.hasAttribute('data-hos')) {
      return { look: 'harness', pal: 'cloud', theme: mode('data-hos-theme'), accent: '' };
    }
    return { look: 'mochi', pal: 'lavender', theme: isHostDark() ? 'dark' : 'light', accent: customAcc };
  }

  function syncSkin() {
    if (ui) ui.setSkin(hostSkin());
  }

  function ensureNavStyle() {
    if (document.getElementById(NAV_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = NAV_STYLE_ID;
    style.textContent = [
      '.dsh-nav-item{display:flex;align-items:center;gap:6px;width:100%;height:32px;padding:6px 8px;border:0;border-radius:7px;background:transparent;color:var(--secondary-foreground,inherit);font:inherit;font-size:14px;font-weight:400;line-height:20px;text-align:left;cursor:pointer;transition:background-color .12s ease,color .12s ease;}',
      '.dsh-nav-item:hover{background:var(--sidebar-muted,rgba(128,128,128,.12));color:var(--foreground,inherit);}',
      '.dsh-nav-item[data-active="true"]{background:var(--sidebar-muted,rgba(128,128,128,.18));color:var(--foreground,inherit);font-weight:500;}',
      '.dsh-nav-icon{width:16px;height:16px;flex:none;opacity:.85;}',
      '.dsh-nav-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-nav-badge{margin-left:auto;min-width:17px;height:17px;padding:0 5px;border-radius:99px;background:#7C5CFF;color:#fff;font-size:11px;font-weight:600;line-height:17px;text-align:center;font-variant-numeric:tabular-nums;flex:none;}',
      '.dsh-nav-badge[hidden]{display:none !important;}',
    ].join('');
    document.head.appendChild(style);
  }

  function updateNavBadge() {
    if (!navBadge) return;
    const n = Number(counts?.active_notes || 0);
    navBadge.textContent = n > 99 ? '99+' : String(n);
    navBadge.hidden = n <= 0;
  }

  function navigateConversation(convId) {
    if (!convId) return;
    if (ui) ui.close();
    try {
      window.history.pushState({}, '', `/c/${convId}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {}
  }

  function ensureUI() {
    if (ui && host && document.body.contains(host)) return;
    const old = document.getElementById(HOST_ID);
    if (old) old.remove();
    host = document.createElement('div');
    host.id = HOST_ID;
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = String(boot.coreCss || '');
    shadow.appendChild(style);
    const mount = document.createElement('div');
    shadow.appendChild(mount);
    ui = window.createSessionHubUI({
      mount,
      rpc,
      standalone: false,
      getAnchorRect: () => (navBtn ? navBtn.getBoundingClientRect() : null),
      onNavigate: navigateConversation,
      onOpenChange: (isOpen) => {
        if (navBtn) navBtn.setAttribute('data-active', isOpen ? 'true' : 'false');
      },
      onCountsChange: (c) => {
        counts = c || counts;
        updateNavBadge();
      },
    });
    syncSkin();
  }

  function mountNavEntry() {
    if (disposed) return;
    ensureNavStyle();
    const customizations = document.querySelector('a[href="/customizations"]') || document.querySelector('[href="/customizations"]');
    const navContainer = customizations?.parentElement || document.querySelector('[data-testid="sidebar-navigation-items"]');
    if (!navContainer) return;

    const existing = document.querySelector(`[data-testid="${NAV_TEST_ID}"]`);
    if (existing && navContainer.contains(existing) && existing === navBtn) {
      updateNavBadge();
      return;
    }
    if (existing) existing.remove();

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dsh-nav-item';
    btn.setAttribute('data-testid', NAV_TEST_ID);
    btn.setAttribute('aria-label', '任务总管');
    btn.innerHTML = `${NAV_ICON}<span class="dsh-nav-label">任务总管</span><span class="dsh-nav-badge" hidden></span>`;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      ensureUI();
      if (ui) {
        syncSkin();
        ui.toggle();
      }
    });

    const inboxNav = navContainer.querySelector('[data-testid="sidebar-nav-item-tiny-inbox"]');
    const pulseNav = navContainer.querySelector('[data-testid="sidebar-nav-item-antigravity-pulse"]');
    const anchor = inboxNav || pulseNav || customizations;
    if (anchor && anchor.parentElement === navContainer) anchor.insertAdjacentElement('afterend', btn);
    else navContainer.appendChild(btn);

    navBtn = btn;
    navBadge = btn.querySelector('.dsh-nav-badge');
    navBtn.setAttribute('data-active', ui && ui.isOpen() ? 'true' : 'false');
    updateNavBadge();
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' && ui && ui.isOpen()) {
      ui.close();
    }
  }
  function onOutsidePointerDown(e) {
    if (!ui || !ui.isOpen()) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    if (navBtn && path.includes(navBtn)) return;
    if (host && path.includes(host)) return;
    ui.close();
  }
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('pointerdown', onOutsidePointerDown, true);

  skinObserver = new MutationObserver(() => syncSkin());
  if (document.body) {
    skinObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-mochi', 'data-mochi-variant', 'data-mochi-theme', 'data-hos', 'data-hos-theme', 'class', 'style'],
    });
  }

  mountNavEntry();
  ensureUI();
  scanTimer = setInterval(mountNavEntry, 1500);

  window.__dailySessionHub = {
    codeHash: CODE_HASH,
    _resolve: resolveRpc,
    onCounts: (c) => {
      counts = c || counts;
      updateNavBadge();
    },
    open: () => { ensureUI(); ui && ui.open(); },
    stop: () => {
      disposed = true;
      clearInterval(scanTimer);
      if (skinObserver) skinObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onOutsidePointerDown, true);
      if (navBtn) navBtn.remove();
      if (host) host.remove();
    },
  };
})();
