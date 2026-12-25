import { Menu, clipboard, dialog, ipcMain, safeStorage, systemPreferences } from 'electron';
import { Vault, canKeep } from './lib/vault.js';

const TRY_MS = 2 * 60 * 1000; // 로그인 뒤 이만큼 지나면 기억하던 비밀번호를 버린다
const OFFER_MS = 3 * 60 * 1000;
const TRUST_MS = 2 * 60 * 1000;
const CLIPBOARD_MS = 60 * 1000;

const crypt = {
  encrypt: async (text) => (await safeStorage.encryptStringAsync(text)).toString('base64'),
  decrypt: async (text) => (await safeStorage.decryptStringAsync(Buffer.from(text, 'base64'))).result,
};

/*
 * 로그인 저장과 채우기. 페이지가 보내는 말은 믿지 않는다.
 * 어느 사이트인지는 보낸 프레임의 실제 주소로 정하고, 비밀번호는 사용자가 앱의 메뉴에서 고른 뒤에만 그 사이트로 내보낸다.
 */
export function setupLogins({ file, ses, handle, toUi, changed, getWindow, asks }) {
  const vault = new Vault(file, crypt);
  const forms = new Map(); // 화면 번호 → 로그인 칸이 보이는 사이트
  const tries = new Map(); // 화면 번호 → 방금 쓴 로그인
  const picks = new Map(); // 화면 번호 → 채우려고 고른 항목
  let offer = null;

  /* ---------- 웹 화면에서 오는 소식 ---------- */

  function siteOf(e) {
    const frame = e.senderFrame;
    if (!frame || frame.parent || e.sender.session !== ses || frame !== e.sender.mainFrame) return null;
    return canKeep(frame.origin) ? frame.origin : null;
  }

  ipcMain.on('login-form', (e, has) => {
    const site = siteOf(e);
    const id = e.sender.id;
    if (site && (has === 'password' || has === 'name')) forms.set(id, site);
    else forms.delete(id);
    // 로그인한 뒤 같은 사이트의 로그인 칸이 또 나오면 틀린 비밀번호였다는 뜻이다. 가입은 예외
    const failed = (t) => t && t.moved && !t.fresh && t.origin === site && has === 'password';
    if (failed(tries.get(id))) tries.delete(id);
    if (offer?.from === id && failed(offer)) closeOffer();
    changed();
  });

  ipcMain.on('login-try', (e, d) => {
    const origin = siteOf(e);
    if (!origin || !asks() || vault.isNever(origin)) return;
    const { username, password } = d ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || !password || username.length > 256 || password.length > 1024) return;
    const t = { origin, username, password, fresh: d.fresh === true, moved: false, from: e.sender.id };
    tries.set(t.from, t);
    setTimeout(() => { if (tries.get(t.from) === t) tries.delete(t.from); }, TRY_MS);
  });

  ipcMain.on('login-gone', (e) => { if (siteOf(e)) settle(e.sender.id); });

  ipcMain.handle('login-take', async (e) => {
    const site = siteOf(e);
    const pick = picks.get(e.sender.id);
    picks.delete(e.sender.id);
    if (!site || !pick || pick.origin !== site || Date.now() > pick.until) return null;
    try {
      const login = await vault.open(pick.id);
      return login?.origin === site ? { username: login.username, password: login.password } : null;
    } catch {
      locked();
      return null;
    }
  });

  function watch(wc) {
    const { id } = wc;
    wc.on('did-navigate', () => {
      forms.delete(id);
      picks.delete(id);
      const t = tries.get(id);
      if (!t) return;
      t.moved = true;
      setTimeout(() => { if (tries.get(id) === t) settle(id); }, 1500);
    });
    // 로그인을 마치면 스스로 닫히는 팝업
    wc.once('destroyed', () => { forms.delete(id); picks.delete(id); settle(id); });
  }

  /* ---------- 저장할지 묻기 ---------- */

  async function settle(id) {
    const t = tries.get(id);
    if (!t) return;
    tries.delete(id);
    let found = { kind: 'new', username: t.username };
    try { found = await vault.compare(t); } catch { return locked(); }
    if (found.kind === 'same' || !getWindow()) return;
    closeOffer();
    offer = { ...t, ...found };
    offer.timer = setTimeout(closeOffer, OFFER_MS);
    toUi('login-offer', { host: new URL(offer.origin).host, username: offer.username, kind: offer.kind });
    changed();
  }

  function closeOffer() {
    if (!offer) return;
    clearTimeout(offer.timer);
    offer = null;
    toUi('login-offer', null);
    changed();
  }

  /* 맥은 앱이 새 버전으로 바뀌면 키체인을 써도 되는지 다시 묻는다. 거부하면 여기로 온다. */
  function locked(message = '저장된 비밀번호를 열지 못했습니다.') {
    const win = getWindow();
    if (!win) return;
    dialog.showMessageBox(win, {
      type: 'warning',
      message,
      detail: process.platform === 'darwin'
        ? '맥이 키체인을 써도 되는지 물으면 이 맥의 로그인 암호를 넣고 허용해 주세요. 전에 저장한 것은 그대로 있습니다.'
        : '저장할 때와 같은 윈도우 계정으로 로그인했는지 확인해 주세요. 전에 저장한 것은 그대로 있습니다.',
      buttons: ['확인'],
    });
  }

  /* ---------- 채우기 ---------- */

  const frameSite = (wc) => { const at = wc?.mainFrame?.origin; return canKeep(at) ? at : null; };

  /* 주소 줄에 채우기 단추를 보일지. 열쇠를 쓰지 않고 개수만 센다. */
  const ready = (wc) => Boolean(wc && forms.has(wc.id) && forms.get(wc.id) === frameSite(wc) && vault.count(forms.get(wc.id)));

  function fill(wc, { id, origin }) {
    if (wc.isDestroyed() || frameSite(wc) !== origin) return;
    picks.set(wc.id, { id, origin, until: Date.now() + 5000 });
    wc.focus();
    wc.mainFrame.send('login-fill');
  }

  async function menuItems(wc) {
    const site = frameSite(wc);
    if (!site || !vault.count(site)) return [];
    try {
      return (await vault.names(site)).map((n) => ({ label: (n.username || '아이디 없음').replaceAll('&', '&&'), click: () => fill(wc, n) }));
    } catch {
      locked();
      return [];
    }
  }

  /* ---------- 설정 화면 ---------- */

  let trustedUntil = 0;
  async function owner() {
    if (process.platform !== 'darwin' || Date.now() < trustedUntil) return true;
    try { await systemPreferences.promptTouchID('저장된 비밀번호를 보려고'); } catch { return false; }
    trustedUntil = Date.now() + TRUST_MS;
    return true;
  }

  async function list() {
    const never = vault.never.length;
    try {
      const logins = (await vault.names()).map(({ id, origin, username }) => ({ id, host: new URL(origin).host, username }));
      return { logins: logins.sort((a, b) => a.host.localeCompare(b.host) || a.username.localeCompare(b.username)), never };
    } catch {
      locked();
      return { logins: null, never };
    }
  }
  async function secret(id) {
    if (!(await owner())) return null;
    try { return (await vault.open(id))?.password ?? null; } catch { locked(); return null; }
  }

  handle('login-answer', async (what, username) => {
    const o = offer;
    if (!o) return;
    closeOffer();
    if (what === 'never') await vault.setNever(o.origin);
    if (what !== 'save') return;
    try { await vault.put({ origin: o.origin, username: String(username ?? '').trim().slice(0, 256), password: o.password }); } catch { locked('비밀번호를 저장하지 못했습니다.'); }
    changed();
  });
  handle('login-list', list);
  handle('login-show', secret);
  handle('login-copy', async (id) => {
    const text = await secret(id);
    if (text === null) return false;
    await clipboard.writeText(text);
    // 그사이 다른 것을 복사했으면 건드리지 않는다
    setTimeout(async () => { if (await clipboard.readText() === text) clipboard.clear(); }, CLIPBOARD_MS);
    return true;
  });
  handle('login-remove', async (id) => { await vault.remove(id); changed(); return list(); });
  handle('login-clear', async () => {
    const win = getWindow();
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning', message: '저장된 비밀번호를 모두 지울까요?', detail: '지운 비밀번호는 되돌릴 수 없습니다.', buttons: ['모두 지우기', '취소'], defaultId: 1, cancelId: 1,
    });
    if (response === 0) { await vault.clear(); changed(); }
    return list();
  });
  handle('login-never-clear', async () => { await vault.clearNever(); return list(); });

  async function openMenu(wc, at, manage) {
    const items = await menuItems(wc);
    const win = getWindow();
    if (!items.length || !win) return;
    Menu.buildFromTemplate([...items, { type: 'separator' }, { label: '저장된 비밀번호 관리', click: manage }]).popup({ window: win, ...at });
  }

  return { watch, ready, menuItems, openMenu, offering: () => Boolean(offer), closeOffer };
}
