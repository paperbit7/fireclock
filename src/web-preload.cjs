/*
 * 웹페이지의 로그인 칸을 살피는 부분. 페이지의 스크립트와 분리된 곳에서 돌고, 페이지에는 아무 기능도 내주지 않는다.
 * 어느 사이트인지는 여기서 말하지 않고 본체가 직접 확인한다. 끼워 넣은 프레임에서는 돌지 않는다.
 */
const { ipcRenderer } = require('electron');

const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
if (location.protocol === 'https:' || (location.protocol === 'http:' && local)) watch();

function watch() {
  const hints = (el) => (el.getAttribute('autocomplete') ?? '').toLowerCase();
  const seen = (el) => {
    const r = el.getBoundingClientRect();
    return el.isConnected && r.width > 8 && r.height > 8 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  // 카드 번호, 인증 번호, 주민등록번호 뒷자리처럼 짧거나 다른 용도인 가려진 칸은 비밀번호로 치지 않는다
  const isPassword = (el) => !(el.maxLength > 0 && el.maxLength < 8) && !/\b(cc-|one-time-code)/.test(hints(el));
  const passwords = () => [...document.querySelectorAll('input[type=password]')].filter((el) => isPassword(el) && !el.disabled && !el.readOnly && seen(el));

  function nameField(pw) {
    const scope = pw?.form ?? document;
    const all = [...scope.querySelectorAll('input')].filter((el) => ['text', 'email', 'tel'].includes(el.type));
    const shown = all.filter(seen);
    const before = pw ? shown.filter((el) => el.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING) : [];
    return shown.find((el) => /\b(username|email)\b/.test(hints(el))) ?? before.at(-1)
      ?? all.find((el) => el.value && (/\busername\b/.test(hints(el)) || el.type === 'email')) ?? null;
  }

  /* ---------- 로그인 칸이 있는지 알리기 ---------- */

  const oldPasswords = () => passwords().filter((el) => !/new-password/.test(hints(el)));
  // 아이디를 먼저 받고 비밀번호는 다음 단계에 묻는 사이트
  const nameStep = () => [...document.querySelectorAll('input[autocomplete*=username]')].find((el) => el.type !== 'password' && !el.disabled && !el.readOnly && seen(el)) ?? null;

  let told = null;
  function tell() {
    const has = oldPasswords().length ? 'password' : nameStep() ? 'name' : 'none';
    if (has === told) return;
    told = has;
    ipcRenderer.send('login-form', has);
  }
  let waiting = 0;
  const look = () => { waiting ||= setTimeout(() => { waiting = 0; tell(); }, 300); };
  function start() {
    tell();
    new MutationObserver(look).observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
  addEventListener('load', look);
  addEventListener('focusin', look, true);
  addEventListener('transitionend', look, true);

  /* ---------- 로그인하는 순간 ---------- */

  const typed = new Set(); // 사람이 직접 쓴 비밀번호 칸. '비밀번호 보기'로 종류가 바뀌어도 따라간다
  addEventListener('input', (e) => {
    const el = e.composedPath()[0];
    if (e.isTrusted && el instanceof HTMLInputElement && el.type === 'password' && isPassword(el)) typed.add(el);
  }, true);

  let leaving = 0;
  function attempt() {
    const used = [...typed].filter((el) => el.isConnected && el.value);
    if (!used.length) return;
    const fresh = used.filter((el) => /new-password/.test(hints(el)));
    const twice = used.find((el, i) => used.some((other, j) => j < i && other.value === el.value));
    const pw = fresh[0] ?? twice ?? used[0];
    ipcRenderer.send('login-try', { username: nameField(pw)?.value.trim() ?? '', password: pw.value, fresh: Boolean(fresh.length || twice) });
    // 페이지를 옮기지 않고 로그인하는 사이트: 비밀번호 칸이 사라지면 끝난 것으로 본다
    clearInterval(leaving);
    const until = Date.now() + 60_000;
    leaving = setInterval(() => {
      if (seen(pw) && Date.now() < until) return;
      clearInterval(leaving);
      if (seen(pw)) return;
      typed.clear();
      ipcRenderer.send('login-gone');
    }, 400);
  }
  addEventListener('submit', attempt, true);
  addEventListener('keydown', (e) => { if (e.isTrusted && e.key === 'Enter' && !e.isComposing && e.composedPath()[0] instanceof HTMLInputElement) attempt(); }, true);
  addEventListener('click', (e) => { if (e.isTrusted && e.target instanceof Element && e.target.closest('button, a, input[type=submit], input[type=button], input[type=image], [role=button]')) attempt(); }, true);

  /* ---------- 고른 로그인 채우기 ---------- */

  function put(el, value) {
    el.focus();
    el.value = value;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  ipcRenderer.on('login-fill', async () => {
    const login = await ipcRenderer.invoke('login-take');
    if (!login) return;
    const all = oldPasswords();
    const pw = all.find((el) => el === document.activeElement) ?? all[0];
    const name = pw ? nameField(pw) : nameStep();
    if (name && login.username && !name.readOnly && !name.disabled && seen(name)) put(name, login.username);
    if (!pw) return;
    put(pw, login.password);
    typed.add(pw);
  });
}
