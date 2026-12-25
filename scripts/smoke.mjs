// 설치된 앱을 실제로 켜서 홈 화면이 뜨는지, 로그인을 저장하고 알아보는지 본다. 사용: node scripts/smoke.mjs <실행 파일> <스크린샷 경로> [앱에 줄 옵션…]
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import http from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';

const [bin, shot, ...flags] = process.argv.slice(2);
const port = 9377;
// 다른 창에 가려지면 화면이 숨김이 되어 시험용 키 입력이 페이지로 가지 않는다
const app = spawn(bin, [`--remote-debugging-port=${port}`, '--disable-backgrounding-occluded-windows', ...flags], { stdio: 'inherit' });
app.on('error', (e) => { console.error(e); process.exit(1); });

async function connect(prefix) {
  for (let i = 0; i < 60; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
    const page = list.find((t) => t.url.startsWith(prefix));
    if (page) return talk(page.webSocketDebuggerUrl);
    await wait(1000);
  }
  throw new Error(`${prefix} 화면이 60초 안에 뜨지 않았습니다`);
}

async function talk(url) {
  const ws = new WebSocket(url);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
  const send = (method, params = {}) => new Promise((ok) => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.result.value;
  return { send, run };
}

async function until(what, fn, seconds = 15) {
  for (let i = 0; i < seconds * 4; i++) {
    if (await fn()) return;
    await wait(250);
  }
  throw new Error(`${what}: ${seconds}초 안에 되지 않았습니다`);
}

/* 이 컴퓨터 안에 로그인 페이지를 띄우고 두 번 로그인한다. 운영체제의 열쇠로 암호화하고 다시 여는 것까지 지나간다. */
async function checkLogin(ui) {
  const site = http.createServer((q, r) => {
    q.resume();
    if (q.method === 'POST') return r.writeHead(303, { location: '/home' }).end();
    r.writeHead(200, { 'content-type': 'text/html' });
    r.end(q.url === '/home' ? '<h1>home</h1>' : '<form method="post" action="/in"><input id="id" autocomplete="username"><input type="password" id="pw"><button>ok</button></form>');
  });
  await new Promise((ok) => { site.listen(0, '127.0.0.1', ok); });
  const url = `http://127.0.0.1:${site.address().port}/`;
  const shown = (id) => ui.run(`!document.getElementById('${id}').hidden`);
  const login = async () => {
    await ui.run(`fireclock.call('go', '${url}')`);
    const page = await connect(url);
    await until('로그인 칸', () => page.run(`location.pathname === '/' && Boolean(document.getElementById('pw'))`));
    for (const [id, text] of [['id', 'dante'], ['pw', 'clock-1234']]) {
      await page.run(`document.getElementById('${id}').focus()`);
      await page.send('Input.insertText', { text });
    }
    for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined });
    await until('로그인', () => page.run(`location.pathname === '/home'`));
  };
  await login();
  await until('저장할지 묻기', () => shown('offer'));
  await ui.run(`document.getElementById('offer-save').click()`);
  await wait(1500);
  await ui.run(`fireclock.call('go', '${url}')`);
  await until('비밀번호 채우기 단추', () => shown('fill-login'));
  await login();
  await wait(3000);
  if (await shown('offer')) throw new Error('이미 저장한 비밀번호를 알아보지 못했습니다');
  site.close();
  site.closeAllConnections();
}

try {
  const ui = await connect('fireclock://ui/');
  await wait(4000);
  const seen = await ui.run(`({
    version: document.querySelector('#version').textContent,
    painted: document.documentElement.classList.contains('drawn'),
    font: document.fonts.check('20px "Black Han Sans"', '무'),
    slots: document.querySelectorAll('.slot').length,
    engines: document.querySelectorAll('.engine').length,
  })`);
  console.log(seen);
  const png = await ui.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(shot, Buffer.from(png.result.data, 'base64'));
  if (!seen.version || !seen.painted || !seen.font || seen.slots !== 12 || seen.engines !== 7) throw new Error('홈 화면이 온전하지 않습니다');
  await checkLogin(ui);
  console.log('정상');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  app.kill();
  await wait(1000);
  process.exit();
}
