// 시계 그림으로 아이콘을, pointer.mjs로 마우스 포인터를 굽는다: npm run icons
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { don } from './pointer.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.on('unhandledRejection', (e) => { console.error(e); app.exit(1); });
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(root, 'scripts/icon.html'));
  for (const kind of ['mac', 'win']) {
    const url = await win.webContents.executeJavaScript(`window.render('${kind}')`);
    fs.writeFileSync(path.join(root, `build/icon-${kind}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
  const bake = (svg, size) => win.webContents.executeJavaScript(`(async (svg, size) => {
    const img = new Image();
    img.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
    c.getContext('2d').drawImage(img, 0, 0, size, size);
    return c.toDataURL('image/png');
  })(${JSON.stringify(svg)}, ${size})`);
  fs.mkdirSync(path.join(root, 'src/ui/pointer'), { recursive: true });
  for (const [name, svg] of [['don', don(false)], ['go', don(true)]]) {
    for (const k of [1, 2, 3]) {
      const url = await bake(svg, 32 * k);
      fs.writeFileSync(path.join(root, `src/ui/pointer/${name}-${k}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
  }
  app.quit();
});
