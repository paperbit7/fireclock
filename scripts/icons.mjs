// 앱 안의 시계 그림을 그대로 써서 아이콘을 굽는다: npm run icons
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(root, 'scripts/icon.html'));
  for (const kind of ['mac', 'win']) {
    const url = await win.webContents.executeJavaScript(`window.render('${kind}')`);
    fs.writeFileSync(path.join(root, `build/icon-${kind}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
  app.quit();
});
