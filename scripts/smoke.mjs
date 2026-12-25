// 설치된 앱을 실제로 켜서 홈 화면이 뜨는지 본다. 사용: node scripts/smoke.mjs <실행 파일> <스크린샷 경로>
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

const [bin, shot] = process.argv.slice(2);
const port = 9377;
const app = spawn(bin, [`--remote-debugging-port=${port}`], { stdio: 'inherit' });
app.on('error', (e) => { console.error(e); process.exit(1); });

async function findPage() {
  for (let i = 0; i < 60; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
    const page = list.find((t) => t.url.startsWith('fireclock://ui/'));
    if (page) return page;
    await wait(1000);
  }
  throw new Error('앱 창이 60초 안에 뜨지 않았습니다');
}

try {
  const ws = new WebSocket((await findPage()).webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
  const send = (method, params = {}) => new Promise((ok) => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });

  await wait(4000);
  const { result } = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `({
      version: document.querySelector('#version').textContent,
      painted: document.documentElement.classList.contains('drawn'),
      font: document.fonts.check('20px "Black Han Sans"', '무'),
      slots: document.querySelectorAll('.slot').length,
      engines: document.querySelectorAll('.engine').length,
    })`,
  });
  const seen = result.result.value;
  console.log(seen);
  const png = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(shot, Buffer.from(png.result.data, 'base64'));
  if (!seen.version || !seen.painted || !seen.font || seen.slots !== 12 || seen.engines !== 7) throw new Error('홈 화면이 온전하지 않습니다');
  console.log('정상');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  app.kill();
  await wait(1000);
  process.exit();
}
