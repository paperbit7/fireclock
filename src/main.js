import { app, BrowserWindow, WebContentsView, Menu, clipboard, dialog, ipcMain, protocol, session, shell, screen } from 'electron';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGINES, engineById } from './lib/engines.js';
import { resolveInput, normalizeShortcutUrl } from './lib/omnibox.js';
import { SettingsFile, addRecent, DEFAULT_SHORTCUTS } from './lib/settings.js';
import { RELEASE_PAGE, latestTag, newerVersion } from './lib/update.js';
import { setupLogins } from './logins.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR = path.join(DIR, 'ui');
const UI_URL = 'fireclock://ui/index.html';
const PARTITION = 'persist:web';
const CHROME_H = 98; // 탭 줄 44 + 주소 줄 54. style.css의 --chrome과 같은 값
const OFFER_H = 60; // 로그인 저장을 묻는 줄. style.css의 .offer 높이와 같은 값
const GESTURE_MS = 5000;
const isMac = process.platform === 'darwin';

const TAB_PREFS = {
  partition: PARTITION,
  preload: path.join(DIR, 'web-preload.cjs'),
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  spellcheck: false,
  plugins: true, // 내장 PDF 보기
  safeDialogs: true, // 알림창을 끝없이 띄우는 페이지를 멈출 수 있게
  safeDialogsMessage: '이 페이지의 알림 그만 보기',
};

protocol.registerSchemesAsPrivileged([{ scheme: 'fireclock', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (process.env.FIRECLOCK_USER_DATA && !app.isPackaged) app.setPath('userData', process.env.FIRECLOCK_USER_DATA);

let win = null;
let settings = null;
let logins = null;
let tabs = [];
let activeId = null;
let nextId = 1;
let overlayOpen = false;
let downloads = 0;
const downloadPaths = new Map();
const favicons = new Map(); // 번호 → { type, body }
let nextIcon = 1;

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
    canFill: Boolean(logins?.ready(wc)),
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
  const top = CHROME_H + (logins?.offering() ? OFFER_H : 0);
  show.setBounds(tab.fullscreen
    ? { x: 0, y: 0, width, height }
    : { x: 0, y: top, width, height: Math.max(0, height - top) });
  if (!win.contentView.children.includes(show)) win.contentView.addChildView(show);
}

function newTab({ url = null, activate = true, after = null } = {}) {
  const tab = { id: nextId++, title: '새 탭', url: '', favicon: null, loading: false, view: null, error: null, fullscreen: false, page: 0 };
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
    leaveFullscreen(activeTab());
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
  tab.fullscreen = false;
  setFavicon(tab, null);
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
  Object.assign(tab, { title: '새 탭', url: '', loading: false, error: null });
  if (tab.id === activeId) activateTab(tab.id);
  pushState();
}

function loadInTab(tab, url) {
  if (!isWeb(url)) return;
  if (!tab.view) attachView(tab);
  tab.error = null;
  tab.url = url;
  tab.loading = true;
  const { view } = tab;
  view.webContents.loadURL(url).catch(() => settle(tab, view)); // 오류 화면은 did-fail-load에서 처리
  layout();
  pushState();
}

/* 이동이 끝까지 가지 않았으면 주소를 실제로 떠 있는 페이지의 것으로 되돌린다.
   그러지 않으면 남의 주소가 적힌 채 원래 페이지가 보인다. */
function settle(tab, view) {
  if (tab.view !== view || tab.error || view.webContents.isDestroyed() || view.webContents.isLoadingMainFrame()) return;
  const url = view.webContents.getURL();
  if (!url) return goHome(tab); // 열린 적이 없는 탭 (내려받기 링크 등)
  tab.url = url;
  tab.loading = false;
  pushState();
}

/* 탭 그림은 웹 세션으로 받아 와서 UI에는 우리 주소로만 보여 준다. UI 화면은 인터넷에 직접 닿지 않는다. */
const ICON_MAX = 256 * 1024;
async function loadFavicon(tab, view, urls) {
  const url = urls.find((u) => /^(https:|data:image\/)/i.test(u));
  if (!url) return;
  const { page } = tab;
  try {
    const signal = AbortSignal.timeout(10_000);
    const res = url.startsWith('https:') ? await view.webContents.session.fetch(url, { credentials: 'omit', signal }) : await fetch(url);
    const type = res.headers.get('content-type') || 'image/x-icon';
    if (!res.ok || !/^image\//i.test(type)) return;
    const parts = [];
    let size = 0;
    for await (const part of res.body) {
      size += part.length;
      if (size > ICON_MAX) return;
      parts.push(part);
    }
    if (tab.view !== view || tab.page !== page) return;
    setFavicon(tab, { type, body: Buffer.concat(parts) });
    pushState();
  } catch { /* 그림이 없으면 제목 첫 글자를 보여 준다 */ }
}

function setFavicon(tab, icon) {
  if (tab.favicon) favicons.delete(tab.favicon);
  tab.favicon = icon ? `favicon/${nextIcon++}` : null;
  if (icon) favicons.set(tab.favicon, icon);
}

/* 페이지가 화면을 다 쓸 때. 주소창이 가려지므로 어느 사이트인지와 나가는 법을 잠깐 알려 준다. */
let notice = null;
let noticeTimer = 0;
function setFullscreen(tab, on) {
  tab.fullscreen = on;
  if (tab.id !== activeId) return;
  layout();
  if (!on) hideNotice();
  else if (win.isFullScreen()) showNotice(); // 아니면 창이 다 커진 뒤에. 커지는 도중에 얹으면 맥이 전체 화면을 취소한다
}

function hideNotice() {
  clearTimeout(noticeTimer);
  if (notice && win) win.contentView.removeChildView(notice);
}

function showNotice() {
  const tab = activeTab();
  if (!tab?.fullscreen) return;
  hideNotice();
  notice ??= new WebContentsView({ webPreferences: { sandbox: true, javascript: false } });
  const { host } = new URL(tab.url);
  const html = `<!doctype html><title>.</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#150a11;color:#f4e6cf;font:600 15px system-ui"><span>${host} 전체 화면. 끝내려면 Esc</span>`;
  notice.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  notice.setBounds({ x: Math.round((win.getContentBounds().width - 460) / 2), y: 0, width: 460, height: 48 });
  win.contentView.addChildView(notice);
  noticeTimer = setTimeout(hideNotice, 4000);
}

function leaveFullscreen(tab) {
  if (!tab?.fullscreen) return;
  setFullscreen(tab, false);
  tab.view.webContents.executeJavaScript('document.exitFullscreen()').catch(() => { /* 이미 나간 뒤 */ });
}

/* 웹페이지에도 돈키호테 포인터를 쓴다. 사이트가 정한 포인터(글자 입력, 끌기 등)는 그대로 둔다. */
let pointerCss = '';
async function loadPointerCss() {
  const set = async (name) => {
    const urls = await Promise.all([1, 2, 3].map(async (k) => `url(data:image/png;base64,${await fs.readFile(path.join(UI_DIR, `pointer/${name}-${k}.png`), 'base64')}) ${k}x`));
    return `image-set(${urls.join(', ')}) 1 1`;
  };
  pointerCss = `html { cursor: ${await set('don')}, auto; }
    :is(:is(a:any-link, button, [role=button]) :not(input, textarea, select), a:any-link, button, select, summary, label, [onclick], [aria-haspopup], [role=button], [role=link], [role=tab], [role=menuitem], input:is([type=button], [type=submit], [type=reset], [type=checkbox], [type=radio])):not(:disabled) { cursor: ${await set('go')}, pointer !important; }
    [contenteditable]:not([contenteditable=false]) { cursor: text; }`;
}

function attachView(tab) {
  const view = new WebContentsView({ webPreferences: TAB_PREFS });
  view.setBackgroundColor('#ffffff');
  tab.view = view;
  const wc = view.webContents;
  const live = (fn) => (...args) => { if (tab.view === view) { fn(...args); pushState(); } };

  wc.on('did-start-loading', live(() => { tab.loading = true; }));
  wc.on('did-stop-loading', live(() => { tab.loading = false; settle(tab, view); }));
  wc.on('page-title-updated', live((_e, title) => { tab.title = title; }));
  wc.on('page-favicon-updated', (_e, icons) => loadFavicon(tab, view, icons));
  wc.on('did-start-navigation', live((d) => {
    if (!d.isMainFrame || d.isSameDocument) return;
    tab.error = null;
    if (tab.id === activeId) layout();
  }));
  wc.on('did-navigate', live((_e, url) => {
    tab.url = url;
    tab.title = wc.getTitle() || url;
    tab.page++; // 늦게 도착한 앞 페이지의 그림을 걸러낸다
    setFavicon(tab, null);
    wc.insertCSS(pointerCss, { cssOrigin: 'user' }).catch(() => { /* 넘어가는 중인 페이지 */ });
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
  wc.on('enter-html-full-screen', live(() => (tab.id === activeId ? setFullscreen(tab, true) : wc.executeJavaScript('document.exitFullscreen()').catch(() => {}))));
  wc.on('leave-html-full-screen', live(() => setFullscreen(tab, false)));
}

/* ---------- 모든 웹 화면에 거는 안전장치 ---------- */

/* 클릭이나 키 한 번으로 페이지가 할 수 있는 일은 종류마다 하나씩이다 */
const gestures = new WeakMap();
function useGesture(wc, kind) {
  const g = gestures.get(wc);
  if (!g || Date.now() - g.at > GESTURE_MS || g[kind]) return false;
  g[kind] = true;
  return true;
}

const originOf = (url) => { try { return new URL(url).origin; } catch { return ''; } };

/* 팝업은 주소창이 없으니 제목에 진짜 주소만 적고, 크기 말고는 페이지가 정하지 못하게 한다 */
function createPopup({ width, height, webContents, webPreferences }) {
  const clamp = (n, min, max, fallback) => (Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback);
  const popup = new BrowserWindow({
    width: clamp(width, 380, 1200, 800),
    height: clamp(height, 320, 900, 640),
    minWidth: 380,
    minHeight: 320,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webContents,
    webPreferences,
  });
  const wc = popup.webContents;
  const name = () => { if (!popup.isDestroyed()) popup.setTitle(wc.mainFrame.origin === 'null' ? '주소를 알 수 없는 페이지' : wc.mainFrame.origin); };
  popup.on('page-title-updated', (e) => { e.preventDefault(); name(); });
  wc.on('did-navigate', name);
  wc.on('did-finish-load', name);
  name();
  return wc;
}

app.on('web-contents-created', (_e, wc) => {
  wc.on('will-attach-webview', (e) => e.preventDefault());
  if (wc.session === session.fromPartition(PARTITION)) logins?.watch(wc);

  wc.on('input-event', (_ev, input) => {
    if (['mouseDown', 'rawKeyDown', 'keyDown', 'touchStart', 'gestureTap'].includes(input.type)) gestures.set(wc, { at: Date.now() });
  });

  // 나가지 못하게 붙잡는 페이지. 한 번은 물어보고, 바로 또 붙잡으면 묻지 않고 나간다.
  let askedToStay = 0;
  wc.on('will-prevent-unload', (e) => {
    const again = Date.now() - askedToStay < 10_000;
    const owner = BrowserWindow.fromWebContents(wc) ?? win;
    const leave = again || !owner || dialog.showMessageBoxSync(owner, {
      type: 'question', message: '이 페이지에서 나갈까요?', detail: '입력하던 내용이 저장되지 않을 수 있습니다.', buttons: ['나가기', '머무르기'], defaultId: 0, cancelId: 1,
    }) === 0;
    askedToStay = Date.now();
    if (leave) return e.preventDefault();
    const tab = tabs.find((t) => t.view?.webContents === wc);
    if (tab) setImmediate(() => settle(tab, tab.view));
  });

  wc.setWindowOpenHandler(({ url, disposition }) => {
    if (win && wc === win.webContents) return { action: 'deny' };
    // 사용자가 누르지 않았는데 뜨는 창은 막는다
    if (!useGesture(wc, 'popup')) return { action: 'deny' };
    if (disposition === 'new-window' && (isWeb(url) || url === 'about:blank' || url === '')) {
      // 로그인 창처럼 원래 페이지와 이어져야 하는 팝업
      return {
        action: 'allow',
        createWindow: createPopup,
        overrideBrowserWindowOptions: { webPreferences: TAB_PREFS },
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
    video: '카메라를 쓰려고 합니다.',
    audio: '마이크를 쓰려고 합니다.',
    notifications: '알림을 보내려고 합니다.',
    'clipboard-read': '클립보드 내용을 읽으려고 합니다.',
  };
  ses.setPermissionCheckHandler((_wc, permission, origin, details) => quiet.has(permission)
    || answers.get(`${permission === 'media' ? details.mediaType : permission}|${originOf(origin)}`) === true);
  ses.setPermissionRequestHandler(async (wc, permission, done, details) => {
    if (quiet.has(permission)) return done(true);
    const origin = originOf(details.requestingUrl || wc.getURL());
    if (!origin) return done(false);

    if (permission === 'openExternal') {
      const target = String(details.externalURL ?? '');
      if (!/^(mailto|tel|steam):/i.test(target) || !useGesture(wc, 'external')) return done(false);
      return done(await confirmBox(`${origin}에서 다른 앱을 열려고 합니다.`, target.slice(0, 200), '열기'));
    }
    // 카메라와 마이크는 따로 묻는다. 어느 쪽도 아닌 요청(화면 녹화)은 거절한다.
    const wants = permission === 'media' ? details.mediaTypes ?? [] : [permission];
    for (const want of wants) {
      const key = `${want}|${origin}`;
      if (!ask[want]) return done(false);
      if (!answers.has(key)) answers.set(key, confirmBox(`${origin}에서 ${ask[want]}`, '앱을 끌 때까지 이 선택을 기억합니다.', '허용'));
      const yes = await answers.get(key);
      if (answers.has(key)) answers.set(key, yes);
      if (!yes) return done(false);
    }
    done(wants.length > 0);
  });

  ses.on('will-download', (e, item, wc) => {
    if (!mayDownload(wc)) return e.preventDefault();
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

const answers = new Map(); // '권한|사이트' → 대답. 앱을 끌 때까지만 기억

/* 누르지 않았는데 시작되는 내려받기는 사이트마다 하나까지 그냥 두고, 더 있으면 한 번 묻는다 */
function mayDownload(wc) {
  if (!wc || wc.isDestroyed() || useGesture(wc, 'download')) return true;
  const origin = originOf(wc.getURL());
  const key = `download|${origin}`;
  if (!answers.has(key)) { answers.set(key, 'once'); return true; }
  if (answers.get(key) === 'once') {
    answers.set(key, Boolean(win) && dialog.showMessageBoxSync(win, {
      type: 'question', message: `${origin}에서 파일을 여러 개 받으려고 합니다.`, detail: '앱을 끌 때까지 이 선택을 기억합니다.', buttons: ['허용', '거부'], defaultId: 1, cancelId: 1,
    }) === 0);
  }
  return answers.get(key);
}

/* 처리하지 않으면 Electron이 저장된 첫 인증서를 묻지도 않고 보낸다. 인증서에는 이름이 들어 있다. */
app.on('select-client-certificate', async (e, _wc, url, list, done) => {
  e.preventDefault();
  if (!win || win.isDestroyed()) return done();
  const shown = list.slice(0, 5);
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    message: `${originOf(url) || url}에서 이 컴퓨터에 저장된 인증서로 본인 확인을 하려고 합니다.`,
    detail: '인증서를 보내면 그 안의 이름 같은 정보가 사이트에 전해집니다.',
    buttons: [...shown.map((c) => c.subjectName), '보내지 않기'],
    defaultId: shown.length,
    cancelId: shown.length,
  });
  done(shown[response]);
});

async function confirmBox(message, detail, yes) {
  if (!win || win.isDestroyed()) return false;
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', message, detail, buttons: [yes, '거부'], defaultId: 1, cancelId: 1,
  });
  return response === 0;
}

/* ---------- 새 버전 확인 ---------- */

/* 알리기만 하고 내려받거나 설치하지 않는다. 쿠키가 섞이지 않게 웹 화면과 다른, 저장하지 않는 세션으로 묻는다. */
const DAY_MS = 24 * 60 * 60 * 1000;
let checkedAt = 0;
let newVersion = null;
const publicUpdate = () => (settings.data.updateCheck ? newVersion : null);

async function checkUpdate() {
  if (!settings.data.updateCheck || Date.now() - checkedAt < DAY_MS) return;
  checkedAt = Date.now();
  try {
    const ses = session.fromPartition('update');
    ses.setUserAgent('Fireclock', 'en');
    newVersion = newerVersion(await latestTag((url, init) => ses.fetch(url, init)), app.getVersion());
    toUi('update', publicUpdate());
  } catch { /* 인터넷이 없거나 GitHub가 답하지 않으면 다음 날 다시 묻는다 */ }
}

function watchUpdates() {
  setTimeout(checkUpdate, 5000);
  setInterval(checkUpdate, 60 * 60 * 1000); // 컴퓨터가 잠든 동안 타이머가 멈춰도 하루를 넘기지 않게 자주 들여다본다
}

/* ---------- 메뉴 ---------- */

async function pageContextMenu(wc, p) {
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
  if (p.formControlType === 'input-password') {
    const saved = await logins.menuItems(wc);
    if (wc.isDestroyed()) return;
    if (saved.length) items.push({ label: '저장된 비밀번호 채우기', submenu: saved });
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
    intro: firstRun(),
    hasIntro: hasIntro(),
    state: publicState(),
    settings: publicSettings(),
    engines: ENGINES.map(({ id, name, sin, color }) => ({ id, name, sin, color })),
    platform: process.platform,
    version: app.getVersion(),
    update: publicUpdate(),
  }));

  handle('window', (what) => {
    if (what === 'close') win.close();
    else if (what === 'minimize') win.minimize();
    else if (what === 'fullscreen') win.setFullScreen(!win.isFullScreen());
    else if (what === 'zoom') win.isMaximized() ? win.unmaximize() : win.maximize();
  });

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
  handle('open-release', () => void newTab({ url: RELEASE_PAGE, after: activeId }));
  handle('login-menu', (x, y) => logins.openMenu(activeTab()?.view?.webContents, { x: Math.round(Number(x)) || 0, y: Math.round(Number(y)) || CHROME_H }, () => toUi('command', 'passwords')));
  handle('show-download', (id) => { const p = downloadPaths.get(id); if (p) shell.showItemInFolder(p); });

  handle('settings-set', (patch) => {
    const allowed = {};
    for (const key of ['engine', 'shortcuts', 'saveRecent', 'reduceMotion', 'updateCheck', 'askLogin']) if (patch && key in patch) allowed[key] = patch[key];
    if (allowed.saveRecent === false) allowed.recent = [];
    settings.patch(allowed);
    if (allowed.askLogin === false) logins.closeOffer();
    if ('updateCheck' in allowed) {
      toUi('update', publicUpdate());
      checkUpdate();
    }
    return publicSettings();
  });
  handle('check-url', (url) => normalizeShortcutUrl(url));
  handle('default-shortcuts', () => DEFAULT_SHORTCUTS);
  handle('recent-remove', (query) => { settings.patch({ recent: settings.data.recent.filter((q) => q !== query) }); return publicSettings(); });
  handle('recent-clear', () => { settings.patch({ recent: [] }); return publicSettings(); });
  handle('clear-site-data', async () => {
    const ses = session.fromPartition(PARTITION);
    answers.clear();
    await Promise.all([ses.clearData(), ses.clearAuthCache()]);
  });
}

/* 시작 영상은 처음 켰을 때 한 번만 튼다. 영상 파일 없이 만든 앱에서는 건너뛴다. */
const hasIntro = () => existsSync(path.join(UI_DIR, 'intro.mp4'));
function firstRun() {
  if (settings.data.introSeen || !hasIntro()) return false;
  settings.patch({ introSeen: true });
  return true;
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

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.mp4': 'video/mp4' };

function serveUi() {
  protocol.handle('fireclock', async (req) => {
    const { host, pathname } = new URL(req.url);
    const icon = host === 'ui' && favicons.get(pathname.slice(1));
    if (icon) return new Response(icon.body, { headers: { 'content-type': icon.type, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } });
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
    titleBarOverlay: isMac ? undefined : { color: '#0f070c', symbolColor: '#f4e6cf', height: 44 },
    webPreferences: { preload: path.join(DIR, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  if (isMac) win.setWindowButtonVisibility(false); // 창 버튼은 UI가 직접 그린다
  win.on('page-title-updated', (e) => e.preventDefault());
  win.on('resize', layout);
  win.on('enter-full-screen', () => { layout(); toUi('fullscreen', true); showNotice(); });
  win.on('leave-full-screen', () => { layout(); toUi('fullscreen', false); });
  win.on('close', () => {
    if (!win.isFullScreen() && !win.isMinimized()) settings.patch({ bounds: win.getNormalBounds() });
    for (const t of tabs) dropView(t);
    tabs = [];
    activeId = null;
    overlayOpen = false;
    clearTimeout(noticeTimer);
    notice?.webContents.close();
    notice = null;
  });
  win.on('closed', () => { win = null; logins.closeOffer(); });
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
    loadPointerCss();
    setupWebSession();
    logins = setupLogins({
      file: path.join(app.getPath('userData'), 'logins.json'),
      ses: session.fromPartition(PARTITION),
      handle,
      toUi,
      changed: () => { layout(); pushState(); },
      getWindow: () => (win && !win.isDestroyed() ? win : null),
      asks: () => settings.data.askLogin,
    });
    session.defaultSession.setPermissionRequestHandler((_wc, _p, done) => done(false));
    registerIpc();
    buildMenu();
    createWindow();
    watchUpdates();
    app.on('activate', () => { if (!win) createWindow(); });
  });
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
}
