// Zero-dependency Chrome DevTools Protocol (CDP) connector for Daily Session Hub (Node >= 22)
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const BINDING_NAME = '__dailySessionHubRpc';
const CLIENT_SCRIPT_PATH = path.join(__dirname, 'client.js');
const CORE_SCRIPT_PATH = path.join(__dirname, '..', 'ui', 'core.js');
const CORE_STYLE_PATH = path.join(__dirname, '..', 'ui', 'core.css');
const THEMES_DIR = path.join(__dirname, '..', 'ui', 'themes');

// themes/ 目录下的可选主题：_kit.* 是共用运行时，排最前；其余每个主题一个 .js 加一个 .css
function readThemeBundle(ext) {
  let names = [];
  try { names = fs.readdirSync(THEMES_DIR).filter((n) => n.endsWith(ext)).sort(); } catch { return ''; }
  if (!names.includes(`_kit${ext}`)) return '';
  names = [`_kit${ext}`, ...names.filter((n) => n !== `_kit${ext}`)];
  return names.map((n) => fs.readFileSync(path.join(THEMES_DIR, n), 'utf8')).join(ext === '.js' ? '\n;\n' : '\n');
}

function resolveAppDataDir(platform = process.platform, homeDir = os.homedir(), env = process.env) {
  if (platform === 'darwin') return path.join(homeDir, 'Library', 'Application Support');
  if (platform === 'win32') return env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
  return env.XDG_CONFIG_HOME || path.join(homeDir, '.config');
}

function resolvePortFile(env = process.env, platform = process.platform, homeDir = os.homedir()) {
  const explicit = String(env.SESSION_HUB_PORT_FILE || '').trim();
  if (explicit) return path.resolve(explicit);
  return path.join(resolveAppDataDir(platform, homeDir, env), 'Antigravity', 'DevToolsActivePort');
}

function readActivePort(opts = {}) {
  const env = opts.env || process.env;
  if (env.AGY_CDP_PORT) {
    const p = Number.parseInt(String(env.AGY_CDP_PORT).trim(), 10);
    if (Number.isInteger(p) && p > 0 && p <= 65535) return p;
  }
  const portFile = opts.portFile || resolvePortFile(env, opts.platform, opts.homeDir);
  try {
    const lines = fs.readFileSync(portFile, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const port = Number.parseInt(lines[0], 10);
    return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
  } catch {
    return null;
  }
}

function isWorkbenchTarget(target) {
  if (!target || target.type !== 'page' || !target.webSocketDebuggerUrl) return false;
  const url = String(target.url || '').trim();
  const title = String(target.title || '').trim();
  if (!url) return false;
  const low = url.toLowerCase();
  if (
    low.startsWith('devtools://') ||
    low.startsWith('data:') ||
    low.startsWith('blob:') ||
    low.startsWith('about:') ||
    low.startsWith('chrome:') ||
    low.startsWith('chrome-extension:') ||
    low.startsWith('plugin:')
  ) return false;
  if (/^(?:untitled|launchpad)$/i.test(title) || /\/launchpad(?:\.html)?(?:[?#]|$)/i.test(low)) return false;
  if (low.startsWith('app://') || low.startsWith('vscode-file://')) return true;
  if (low.startsWith('file://')) return /antigravity|workbench/i.test(low) || /\bantigravity\b/i.test(title);
  const m = /^(https?):\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/[^?#]*)?(?:[?#]|$)/i.exec(url);
  if (!m) return false;
  if (/\bantigravity\b/i.test(title)) return true;
  if (m[1].toLowerCase() === 'https' && (!title || /^127\.0\.0\.1(?::\d+)?/.test(title))) return true;
  return false;
}

function listWorkbenchTargets(port, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      { hostname: '127.0.0.1', port: Number(port), path: '/json/list', agent: false, timeout: timeoutMs },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(`CDP HTTP ${res.statusCode}`));
            return;
          }
          try {
            const list = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            resolve(Array.isArray(list) ? list.filter(isWorkbenchTarget) : []);
          } catch (err) {
            reject(err);
          }
        });
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('CDP /json/list timeout')));
    req.on('error', reject);
  });
}

class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
    this.onClose = null;

    ws.addEventListener('message', (evt) => {
      let msg;
      try { msg = JSON.parse(String(evt.data)); } catch { return; }
      if (msg.method) {
        const handlers = this.listeners.get(msg.method);
        if (handlers) for (const fn of handlers) fn(msg.params || {});
        return;
      }
      const entry = msg.id && this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) entry.reject(new Error(msg.error.message || 'CDP RPC error'));
      else entry.resolve(msg.result);
    });

    const markClosed = () => {
      if (this.closed) return;
      this.closed = true;
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error('CDP session closed'));
      }
      this.pending.clear();
      if (typeof this.onClose === 'function') this.onClose();
    };
    ws.addEventListener('close', markClosed);
    ws.addEventListener('error', markClosed);
  }

  static connect(wsUrl, timeoutMs = 3000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        reject(new Error('CDP WebSocket connect timeout'));
      }, timeoutMs);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new CdpSession(ws));
      }, { once: true });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('CDP WebSocket connect failed'));
      }, { once: true });
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
  }

  send(method, params = {}, timeoutMs = 8000) {
    if (this.closed) return Promise.reject(new Error('CDP session closed'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  evaluate(expression) {
    return this.send('Runtime.evaluate', { expression, awaitPromise: false, returnByValue: true });
  }

  close() {
    if (this.closed) return;
    try { this.ws.close(); } catch {}
  }
}

function buildInjectionSource(initialCounts = {}) {
  const themesJs = readThemeBundle('.js');
  const coreCss = fs.readFileSync(CORE_STYLE_PATH, 'utf8') + '\n' + readThemeBundle('.css');
  const coreJs = fs.readFileSync(CORE_SCRIPT_PATH, 'utf8');
  const clientJs = fs.readFileSync(CLIENT_SCRIPT_PATH, 'utf8');
  const codeHash = crypto
    .createHash('sha1')
    .update(coreCss)
    .update(themesJs)
    .update(coreJs)
    .update(clientJs)
    .digest('hex')
    .slice(0, 12);

  const boot = {
    binding: BINDING_NAME,
    codeHash,
    coreCss,
    initialCounts: initialCounts || {},
  };
  const script = [
    `window.__DAILY_SESSION_HUB_BOOT__ = ${JSON.stringify(boot)};`,
    themesJs,
    coreJs,
    clientJs,
  ].join('\n;\n');

  return { script, codeHash };
}

module.exports = {
  BINDING_NAME,
  readActivePort,
  listWorkbenchTargets,
  CdpSession,
  buildInjectionSource,
};
