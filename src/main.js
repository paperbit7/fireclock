import { app, BrowserWindow, WebContentsView, Menu, clipboard, dialog, ipcMain, protocol, session, shell, screen } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGINES, engineById } from './lib/engines.js';
import { resolveInput, normalizeShortcutUrl } from './lib/omnibox.js';
import { SettingsFile, addRecent, DEFAULT_SHORTCUTS } from './lib/settings.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR = path.join(DIR, 'ui');
const UI_URL = 'fireclock://ui/index.html';
const PARTITION = 'persist:web';
const CHROME_H = 88; // 탭 줄 40 + 주소 줄 48. style.css의 --chrome과 같은 값
const GESTURE_MS = 5000;
const isMac = process.platform === 'darwin';

const TAB_PREFS = {
  partition: PARTITION,
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  spellcheck: false,
  plugins: true, // 내장 PDF 보기
};

protocol.registerSchemesAsPrivileged([{ scheme: 'fireclock', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (process.env.FIRECLOCK_USER_DATA && !app.isPackaged) app.setPath('userData', process.env.FIRECLOCK_USER_DATA);

let win = null;
let settings = null;
let tabs = [];
let activeId = null;
let nextId = 1;
let overlayOpen = false;
let htmlFullscreen = false;
let downloads = 0;
const lastGesture = new WeakMap();
const downloadPaths = new Map();

/* ---------- 탭 ---------- */

const activeTab = () => tabs.find((t) => t.id === activeId) ?? null;
const isWeb = (url) => /^https?:\/\//i.test(url);

function publicState() {
  const tab = activeTab();
  const wc = tab?.view?.webContents;
  return {
    tabs: tabs.map(({ id, title, url, favicon, loading, view, error }) => ({
      id, title, url, favicon, loading, kind: view ? 'web' : 'home', error,
    })),
    active: activeId,
    canBack: Boolean(wc),
    canForward: Boolean(wc?.navigationHistory.canGoForward()),
    zoom: wc ? Math.round(wc.getZoomFactor() * 100) : 100,
  };
}

function toUi(channel, payload) {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, payload);
}

let queued = false;
function pushState() {
  if (queued) return;
  queued = true;
  setImmediate(() => {
    queued = false;
    toUi('tabs', publicState());
  });
}

function layout() {
  if (!win || win.isDestroyed()) return;
  const tab = activeTab();
  const show = tab?.view && !tab.error && !overlayOpen ? tab.view : null;
  for (const t of tabs) {
    if (t.view && t.view !== show) win.contentView.removeChildView(t.view);
  }
  if (!show) return;
  const { width, height } = win.getContentBounds();
  show.setBounds(htmlFullscreen
    ? { x: 0, y: 0, width, height }
    : { x: 0, y: CHROME_H, width, height: Math.max(0, height - CHROME_H) });
  if (!win.contentView.children.includes(show)) win.contentView.addChildView(show);
}

function newTab({ url = null, activate = true, after = null } = {}) {
  const tab = { id: nextId++, title: '새 탭', url: '', favicon: null, loading: false, view: null, error: null };
  const at = after ? tabs.findIndex((t) => t.id === after) + 1 : 0;
  if (at > 0) tabs.splice(at, 0, tab);
  else tabs.push(tab);
  if (url) loadInTab(tab, url);
  if (activate || activeId === null) activateTab(tab.id);
  pushState();
  return tab;
}

function activateTab(id) {
  const tab = tabs.find((t) => t.id === id);
  if (!tab) return;
  if (activeId !== id) {
    activeTab()?.view?.webContents.stopFindInPage('clearSelection');
    toUi('command', 'find-close');
  }
  activeId = id;
  layout();
  if (tab.view && !tab.error) tab.view.webContents.focus();
  else {
    win.webContents.focus();
    if (!tab.view) toUi('command', 'focus-search');
  }
  pushState();
}

function dropView(tab) {
  const { view } = tab;
  if (!view) return;
  tab.view = null;
  if (win && !win.isDestroyed()) win.contentView.removeChildView(view);
  if (!view.webContents.isDestroyed()) view.webContents.close();
}

function closeTab(id) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const [tab] = tabs.splice(i, 1);
  const wasHome = !tab.view;
  dropView(tab);
  if (tabs.length === 0) {
    if (wasHome) return void win.close();
    return void newTab();
  }
  if (activeId === id) activateTab(tabs[Math.min(i, tabs.length - 1)].id);
  pushState();
}

function goHome(tab) {
  dropView(tab);
  Object.assign(tab, { title: '새 탭', url: '', favicon: null, loading: false, error: null });
  if (tab.id === activeId) activateTab(tab.id);
  pushState();
}

function loadInTab(tab, url) {
  if (!isWeb(url)) return;
  if (!tab.view) attachView(tab);
  tab.error = null;
  tab.url = url;
  tab.loading = true;
  tab.view.webContents.loadURL(url).catch(() => { /* did-fail-load에서 처리 */ });
  layout();
  pushState();
}

function attachView(tab) {
  const view = new WebContentsView({ webPreferences: TAB_PREFS });
  view.setBackgroundColor('#ffffff');
  tab.view = view;
  const wc = view.webContents;
  const live = (fn) => (...args) => { if (tab.view === view) { fn(...args); pushState(); } };

  wc.on('did-start-loading', live(() => { tab.loading = true; }));
  wc.on('did-stop-loading', live(() => { tab.loading = false; }));
  wc.on('page-title-updated', live((_e, title) => { tab.title = title; }));
  wc.on('page-favicon-updated', live((_e, icons) => { tab.favicon = icons.find((u) => /^(https:|data:image\/)/i.test(u)) ?? null; }));
  wc.on('did-start-navigation', live((d) => {
    if (!d.isMainFrame || d.isSameDocument) return;
    tab.error = null;
    if (tab.id === activeId) layout();
  }));
  wc.on('did-navigate', live((_e, url) => {
    tab.url = url;
    tab.title = wc.getTitle() || url;
    tab.favicon = null;
  }));
  wc.on('did-navigate-in-page', live((_e, url, isMain) => { if (isMain) tab.url = url; }));
  wc.on('did-fail-load', live((_e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return; // -3: 사용자가 멈췄거나 다른 곳으로 이동
    tab.error = { code, desc, url };
    tab.url = url || tab.url;
    tab.title = '열지 못한 페이지';
    tab.loading = false;
    if (tab.id === activeId) layout();
  }));
  wc.on('render-process-gone', live((_e, { reason }) => {
    if (reason === 'clean-exit') return;
    tab.error = { code: 0, desc: reason, url: tab.url };
    tab.loading = false;
    if (tab.id === activeId) layout();
  }));
  wc.on('found-in-page', (_e, r) => { if (tab.id === activeId) toUi('find-result', { active: r.activeMatchOrdinal, total: r.matches }); });
  wc.on('enter-html-full-screen', () => { htmlFullscreen = true; layout(); });
  wc.on('leave-html-full-screen', () => { htmlFullscreen = false; layout(); });
}

/* ---------- 모든 웹 화면에 거는 안전장치 ---------- */

app.on('web-contents-created', (_e, wc) => {
  wc.on('will-attach-webview', (e) => e.preventDefault());

  wc.on('input-event', (_ev, input) => {
    if (['mouseDown', 'rawKeyDown', 'keyDown', 'touchStart', 'gestureTap'].includes(input.type)) lastGesture.set(wc, Date.now());
  });

  wc.setWindowOpenHandler(({ url, disposition }) => {
    if (win && wc === win.webContents) return { action: 'deny' };
    // 사용자가 누르지 않았는데 뜨는 창은 막는다
    if (Date.now() - (lastGesture.get(wc) ?? 0) > GESTURE_MS) return { action: 'deny' };
    if (disposition === 'new-window' && (isWeb(url) || url === 'about:blank' || url === '')) {
      // 로그인 창처럼 원래 페이지와 이어져야 하는 팝업
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: TAB_PREFS },
      };
    }
    if (isWeb(url)) {
      const from = tabs.find((t) => t.view?.webContents === wc);
      newTab({ url, activate: disposition !== 'background-tab', after: from?.id });
    }
    return { action: 'deny' };
  });

  wc.on('context-menu', (_ev, p) => {
    if (win && wc === win.webContents) uiContextMenu(p);
    else pageContextMenu(wc, p);
  });

  wc.on('will-navigate', (e) => {
    if (win && wc === win.webContents) e.preventDefault();
  });
});

function setupWebSession() {
  const ses = session.fromPartition(PARTITION);
  const name = app.getName().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ua = ses.getUserAgent()
    .replace(/\sElectron\/\S+/, '')
    .replace(new RegExp(`\\s${name}/\\S+`, 'i'), '');
  ses.setUserAgent(ua, 'ko-KR,ko,en-US,en');

  const quiet = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
  const ask = {
    media: '카메라나 마이크를 쓰려고 합니다.',
    notifications: '알림을 보내려고 합니다.',
    'clipboard-read': '클립보드 내용을 읽으려고 합니다.',
  };
  const answers = new Map(); // 앱을 끌 때까지만 기억

  ses.setPermissionCheckHandler((_wc, permission, origin) => quiet.has(permission) || answers.get(`${permission}|${origin.replace(/\/$/, '')}`) === true);
  ses.setPermissionRequestHandler(async (wc, permission, done, details) => {
    if (quiet.has(permission)) return done(true);
    let origin = '';
    try { origin = new URL(details.requestingUrl || wc.getURL()).origin; } catch { return done(false); }

    if (permission === 'openExternal') {
      const target = String(details.externalURL ?? '');
      if (!/^(mailto|tel|steam):/i.test(target)) return done(false);
      return done(await confirmBox(`${origin}에서 다른 앱을 열려고 합니다.`, target.slice(0, 200), '열기'));
    }
    if (!ask[permission]) return done(false);
    const key = `${permission}|${origin}`;
    if (!answers.has(key)) answers.set(key, await confirmBox(`${origin}에서 ${ask[permission]}`, '앱을 끌 때까지 이 선택을 기억합니다.', '허용'));
    done(answers.get(key));
  });

  ses.on('will-download', (_e, item) => {
    const id = ++downloads;
    const report = (state) => toUi('download', {
      id, state, name: item.getFilename(), received: item.getReceivedBytes(), total: item.getTotalBytes(),
    });
    item.on('updated', (_ev, state) => report(state));
    item.once('done', (_ev, state) => {
      if (state === 'completed') downloadPaths.set(id, item.getSavePath());
      report(state);
    });
  });
}

async function confirmBox(message, detail, yes) {
  if (!win || win.isDestroyed()) return false;
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', message, detail, buttons: [yes, '거부'], defaultId: 1, cancelId: 1,
  });
  return response === 0;
}

/* ---------- 메뉴 ---------- */

function pageContextMenu(wc, p) {
  const nav = wc.navigationHistory;
  const items = [];
  const sep = () => { if (items.length && items.at(-1).type !== 'separator') items.push({ type: 'separator' }); };

  if (isWeb(p.linkURL)) {
    items.push(
      { label: '새 탭에서 열기', click: () => newTab({ url: p.linkURL, activate: false, after: activeId }) },
      { label: '링크 주소 복사', click: () => clipboard.writeText(p.linkURL) },
    );
    sep();
  }
  if (p.mediaType === 'image' && isWeb(p.srcURL)) {
    items.push(
      { label: '이미지 새 탭에서 열기', click: () => newTab({ url: p.srcURL, after: activeId }) },
      { label: '이미지 저장…', click: () => wc.downloadURL(p.srcURL) },
      { label: '이미지 복사', click: () => wc.copyImageAt(p.x, p.y) },
    );
    sep();
  }
  const picked = p.selectionText.trim();
  if (picked) {
    const engine = engineById(settings.data.engine);
    const short = picked.length > 18 ? `${picked.slice(0, 18)}…` : picked;
    items.push(
      { label: '복사', role: 'copy' },
      {
        label: `${engine.name}에서 '${short.replace(/&/g, '&&')}' 검색`,
        click: () => newTab({ url: searchUrl(picked.slice(0, 500)), after: activeId }),
      },
    );
    sep();
  }
  if (p.isEditable) {
    items.push({ label: '잘라내기', role: 'cut' }, { label: '붙여넣기', role: 'paste' }, { label: '전체 선택', role: 'selectAll' });
    sep();
  }
  if (!p.linkURL && !picked && !p.isEditable) {
    items.push(
      { label: '뒤로', enabled: nav.canGoBack(), click: () => nav.goBack() },
      { label: '앞으로', enabled: nav.canGoForward(), click: () => nav.goForward() },
      { label: '새로고침', click: () => wc.reload() },
    );
    sep();
  }
  items.push({ label: '요소 검사', click: () => wc.inspectElement(p.x, p.y) });
  Menu.buildFromTemplate(items).popup();
}

function uiContextMenu(p) {
  if (!p.isEditable) return;
  Menu.buildFromTemplate([
    { label: '잘라내기', role: 'cut', enabled: p.editFlags.canCut },
    { label: '복사', role: 'copy', enabled: p.editFlags.canCopy },
    { label: '붙여넣기', role: 'paste', enabled: p.editFlags.canPaste },
    { label: '전체 선택', role: 'selectAll' },
  ]).popup();
}

const searchUrl = (query) => engineById(settings.data.engine).url.replace('{q}', () => encodeURIComponent(query));

function buildMenu() {
  const withPage = (fn) => () => { const t = activeTab(); if (t?.view) fn(t.view.webContents, t); };
  const zoom = (step) => withPage((wc) => {
    wc.setZoomFactor(step === 0 ? 1 : Math.min(3, Math.max(0.3, Math.round((wc.getZoomFactor() + step) * 10) / 10)));
    pushState();
  });
  const cycle = (dir) => () => {
    const i = tabs.findIndex((t) => t.id === activeId);
    if (tabs.length) activateTab(tabs[(i + dir + tabs.length) % tabs.length].id);
  };
  const jump = Array.from({ length: 9 }, (_, i) => ({
    label: `${i + 1}번째 탭`,
    accelerator: `CmdOrCtrl+${i + 1}`,
    visible: false,
    click: () => { const t = i === 8 ? tabs.at(-1) : tabs[i]; if (t) activateTab(t.id); },
  }));
  const settingsItem = { label: '설정…', accelerator: 'CmdOrCtrl+,', click: () => toUi('command', 'settings') };

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{
      label: '불시계',
      submenu: [
        { label: '불시계에 관하여', click: () => toUi('command', 'settings') },
        settingsItem,
        { type: 'separator' },
        { label: '불시계 가리기', role: 'hide' },
        { label: '기타 가리기', role: 'hideOthers' },
        { label: '모두 보기', role: 'unhide' },
        { type: 'separator' },
        { label: '불시계 종료', role: 'quit' },
      ],
    }] : []),
    {
      label: '파일',
      submenu: [
        { label: '새 탭', accelerator: 'CmdOrCtrl+T', click: () => (win ? newTab() : createWindow()) },
        { label: '탭 닫기', accelerator: 'CmdOrCtrl+W', click: () => { const f = BrowserWindow.getFocusedWindow(); if (f && f !== win) f.close(); else if (activeId !== null) closeTab(activeId); } },
        ...(isMac ? [] : [settingsItem, { type: 'separator' }, { label: '종료', role: 'quit' }]),
      ],
    },
    {
      label: '편집',
      submenu: [
        { label: '실행 취소', role: 'undo' },
        { label: '다시 실행', role: 'redo' },
        { type: 'separator' },
        { label: '잘라내기', role: 'cut' },
        { label: '복사', role: 'copy' },
        { label: '붙여넣기', role: 'paste' },
        { label: '전체 선택', role: 'selectAll' },
        { type: 'separator' },
        { label: '페이지에서 찾기', accelerator: 'CmdOrCtrl+F', click: withPage(() => { win.webContents.focus(); toUi('command', 'find'); }) },
      ],
    },
    {
      label: '보기',
      submenu: [
        { label: '주소창으로', accelerator: 'CmdOrCtrl+L', click: () => { win?.webContents.focus(); toUi('command', 'focus-address'); } },
        { label: '새로고침', accelerator: 'CmdOrCtrl+R', click: () => reload(activeTab()) },
        { label: '새로고침', accelerator: 'F5', visible: false, click: () => reload(activeTab()) },
        { type: 'separator' },
        { label: '확대', accelerator: 'CmdOrCtrl+Plus', click: zoom(0.1) },
        { label: '확대', accelerator: 'CmdOrCtrl+=', visible: false, click: zoom(0.1) },
        { label: '축소', accelerator: 'CmdOrCtrl+-', click: zoom(-0.1) },
        { label: '원래 크기', accelerator: 'CmdOrCtrl+0', click: zoom(0) },
        { type: 'separator' },
        { label: '전체 화면', role: 'togglefullscreen' },
        { label: '페이지 개발자 도구', accelerator: isMac ? 'Alt+Cmd+I' : 'Ctrl+Shift+I', click: withPage((wc) => wc.toggleDevTools()) },
      ],
    },
    {
      label: '이동',
      submenu: [
        { label: '뒤로', accelerator: isMac ? 'Cmd+[' : 'Alt+Left', click: () => goBack(activeTab()) },
        { label: '앞으로', accelerator: isMac ? 'Cmd+]' : 'Alt+Right', click: withPage((wc) => wc.navigationHistory.goForward()) },
        { label: '홈', accelerator: 'CmdOrCtrl+Shift+H', click: () => { const t = activeTab(); if (t?.view) goHome(t); } },
        { type: 'separator' },
        { label: '다음 탭', accelerator: 'Ctrl+Tab', click: cycle(1) },
        { label: '이전 탭', accelerator: 'Ctrl+Shift+Tab', click: cycle(-1) },
        ...jump,
      ],
    },
    ...(isMac ? [{ label: '윈도우', submenu: [{ label: '최소화', role: 'minimize' }, { label: '확대/축소', role: 'zoom' }, { label: '앞으로 가져오기', role: 'front' }] }] : []),
  ]));
}

/* ---------- 이동 ---------- */

function goBack(tab) {
  if (!tab?.view) return;
  const nav = tab.view.webContents.navigationHistory;
  if (nav.canGoBack()) nav.goBack();
  else goHome(tab); // 처음 페이지에서 한 번 더 뒤로 가면 시계로 돌아온다
}

function reload(tab) {
  if (!tab?.view) return;
  if (tab.error) loadInTab(tab, tab.error.url || tab.url);
  else tab.view.webContents.reload();
}

/* ---------- UI와 주고받는 일 ---------- */

function handle(channel, fn) {
  ipcMain.handle(channel, (e, ...args) => {
    if (!win || e.senderFrame !== win.webContents.mainFrame || !e.senderFrame.url.startsWith('fireclock://ui/')) {
      throw new Error('허용되지 않은 호출');
    }
    return fn(...args);
  });
}

function registerIpc() {
  handle('init', () => ({
    state: publicState(),
    settings: publicSettings(),
    engines: ENGINES.map(({ id, name, sin, color }) => ({ id, name, sin, color })),
    platform: process.platform,
    version: app.getVersion(),
  }));

  handle('go', (text, opts = {}) => {
    const engine = engineById(opts.engine ?? settings.data.engine);
    const target = resolveInput(text, engine);
    if (!target) return;
    if (target.type === 'search' && settings.data.saveRecent) {
      settings.patch({ recent: addRecent(settings.data.recent, target.query.slice(0, 200)) });
      toUi('settings', publicSettings());
    }
    openTarget(target.url, opts.newTab);
  });
  handle('open', (url, opts = {}) => {
    const clean = normalizeShortcutUrl(url);
    if (clean) openTarget(clean, opts.newTab);
  });

  handle('tab-new', () => void newTab());
  handle('tab-close', (id) => closeTab(id));
  handle('tab-activate', (id) => activateTab(id));
  handle('back', () => goBack(activeTab()));
  handle('forward', () => { activeTab()?.view?.webContents.navigationHistory.goForward(); });
  handle('reload', () => reload(activeTab()));
  handle('stop', () => { activeTab()?.view?.webContents.stop(); });
  handle('home', () => { const t = activeTab(); if (t?.view) goHome(t); });
  handle('overlay', (open) => { overlayOpen = Boolean(open); layout(); });
  handle('focus-page', () => { const t = activeTab(); if (t?.view && !t.error && !overlayOpen) t.view.webContents.focus(); });

  handle('find', (text, opts = {}) => {
    const wc = activeTab()?.view?.webContents;
    if (!wc) return;
    if (text) wc.findInPage(String(text), { forward: opts.forward !== false, findNext: Boolean(opts.fresh) });
    else wc.stopFindInPage('clearSelection');
  });
  handle('show-download', (id) => { const p = downloadPaths.get(id); if (p) shell.showItemInFolder(p); });

  handle('settings-set', (patch) => {
    const allowed = {};
    for (const key of ['engine', 'shortcuts', 'saveRecent', 'reduceMotion']) if (patch && key in patch) allowed[key] = patch[key];
    if (allowed.saveRecent === false) allowed.recent = [];
    settings.patch(allowed);
    return publicSettings();
  });
  handle('check-url', (url) => normalizeShortcutUrl(url));
  handle('default-shortcuts', () => DEFAULT_SHORTCUTS);
  handle('recent-remove', (query) => { settings.patch({ recent: settings.data.recent.filter((q) => q !== query) }); return publicSettings(); });
  handle('recent-clear', () => { settings.patch({ recent: [] }); return publicSettings(); });
  handle('clear-site-data', async () => {
    const ses = session.fromPartition(PARTITION);
    await Promise.all([ses.clearStorageData(), ses.clearCache(), ses.clearAuthCache()]);
  });
}

function publicSettings() {
  const { bounds: _bounds, ...rest } = settings.data;
  return rest;
}

function openTarget(url, inNewTab) {
  const tab = activeTab();
  if (inNewTab || !tab) return void newTab({ url });
  loadInTab(tab, url);
  activateTab(tab.id);
}

/* ---------- 창 ---------- */

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain' };

function serveUi() {
  protocol.handle('fireclock', async (req) => {
    const { host, pathname } = new URL(req.url);
    const file = path.normalize(path.join(UI_DIR, decodeURIComponent(pathname)));
    const type = MIME[path.extname(file)];
    if (host !== 'ui' || !file.startsWith(UI_DIR + path.sep) || !type) return new Response('없음', { status: 404 });
    try {
      return new Response(await fs.readFile(file), { headers: { 'content-type': `${type}; charset=utf-8` } });
    } catch {
      return new Response('없음', { status: 404 });
    }
  });
}

function visibleBounds(b) {
  if (!b) return null;
  const area = screen.getDisplayMatching(b).workArea;
  const overlapX = Math.min(b.x + b.width, area.x + area.width) - Math.max(b.x, area.x);
  const overlapY = Math.min(b.y + b.height, area.y + area.height) - Math.max(b.y, area.y);
  return overlapX > 120 && overlapY > 120 ? b : null;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    ...visibleBounds(settings.data.bounds),
    minWidth: 860,
    minHeight: 600,
    title: '불시계',
    backgroundColor: '#150a11',
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    trafficLightPosition: { x: 14, y: 13 },
    titleBarOverlay: isMac ? undefined : { color: '#0f070c', symbolColor: '#f4e6cf', height: 40 },
    webPreferences: { preload: path.join(DIR, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  win.on('page-title-updated', (e) => e.preventDefault());
  win.on('resize', layout);
  win.on('enter-full-screen', () => { layout(); toUi('fullscreen', true); });
  win.on('leave-full-screen', () => { layout(); toUi('fullscreen', false); });
  win.on('close', () => {
    if (!win.isFullScreen() && !win.isMinimized()) settings.patch({ bounds: win.getNormalBounds() });
    for (const t of tabs) dropView(t);
    tabs = [];
    activeId = null;
    overlayOpen = false;
    htmlFullscreen = false;
  });
  win.on('closed', () => { win = null; });
  win.webContents.once('did-finish-load', () => newTab());
  win.loadURL(UI_URL);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    settings = new SettingsFile(path.join(app.getPath('userData'), 'settings.json'));
    serveUi();
    setupWebSession();
    session.defaultSession.setPermissionRequestHandler((_wc, _p, done) => done(false));
    registerIpc();
    buildMenu();
    createWindow();
    app.on('activate', () => { if (!win) createWindow(); });
  });
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
}
