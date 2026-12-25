// 폰트 두 종(OFL)을 npm 패키지에서 앱 폴더로 복사한다.
import fs from 'node:fs';
import path from 'node:path';

const out = 'src/ui/fonts';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const sources = [
  { pkg: '@fontsource/black-han-sans', css: ['400.css'], license: 'OFL-Black-Han-Sans.txt' },
  { pkg: '@fontsource/ibm-plex-sans-kr', css: ['400.css', '600.css'], license: 'OFL-IBM-Plex-Sans-KR.txt' },
];

let css = '';
for (const { pkg, css: sheets, license } of sources) {
  const dir = path.join('node_modules', pkg);
  fs.copyFileSync(path.join(dir, 'LICENSE'), path.join(out, license));
  for (const sheet of sheets) {
    const text = fs.readFileSync(path.join(dir, sheet), 'utf8')
      .replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, '');
    css += text.replace(/url\(\.\/files\/([^)]+)\)/g, (_, file) => {
      fs.copyFileSync(path.join(dir, 'files', file), path.join(out, file));
      return `url(./${file})`;
    });
  }
}
fs.writeFileSync(path.join(out, 'fonts.css'), css);
console.log(fs.readdirSync(out).length, 'files');
