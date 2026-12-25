// 붓질로 칠하는 CSS 페인트 워클릿. style.css의 paint(...)가 부른다.
// 같은 크기와 같은 값이면 늘 같은 그림이 나온다.
import { rng, REDS, PLUMS } from './palette.js';

const num = (props, name) => parseFloat(String(props.get(name))) || 0;
const colors = (props) => props.getAll('--b-tones').map(String);

function quad(ctx, list, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  list.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* 한 덩어리로 문지른 붓자국. 버튼, 카드, 탭, 제목 글자의 물감. */
class Brush {
  static get inputProperties() { return ['--b-tones', '--b-seed', '--b-rough', '--b-wear', '--b-lit']; }
  paint(ctx, size, props) {
    // 세로로 긴 자리는 붓도 세로로 긋는다
    const upright = size.height > size.width * 1.6;
    const [w, h] = upright ? [size.height, size.width] : [size.width, size.height];
    if (upright) ctx.transform(0, 1, 1, 0, 0, 0);
    const [base, ...tones] = colors(props);
    const rand = rng(7919 * (num(props, '--b-seed') + 1));
    const rough = num(props, '--b-rough');
    const wear = num(props, '--b-wear');
    const lit = num(props, '--b-lit');
    const cap = rough * 0.5;

    const rows = Math.max(3, Math.round(h / 8));
    for (let i = 0; i < rows; i++) {
      const top = i === 0 ? rand() * cap : (h * i) / rows - 1;
      const bottom = i === rows - 1 ? h - rand() * cap : (h * (i + 1)) / rows + 1;
      const l = rand() * rough;
      const r = w - rand() * rough;
      quad(ctx, [[l, top], [r, top + (i ? 0 : rand() * cap)], [r - rand() * cap, bottom], [l + rand() * cap, bottom - (i === rows - 1 ? rand() * cap : 0)]], base);
    }
    if (tones.length) {
      const n = Math.min(900, Math.round((w * h) / 260));
      for (let i = 0; i < n; i++) {
        const len = 14 + rand() * Math.min(130, w * 0.45);
        const thick = 1.5 + rand() * Math.min(9, h * 0.2);
        const cx = rand() * w;
        const y = clamp(rand() * h, cap, h - cap - thick);
        const x0 = Math.max(rough, cx - len / 2);
        const x1 = Math.min(w - rough, cx + len / 2);
        if (x1 - x0 < 5) continue;
        const slope = (rand() - 0.5) * 2;
        quad(ctx, [[x0, y], [x1, y + slope], [x1 - rand() * 6, y + thick], [x0 + rand() * 6, y + thick - slope]], tones[Math.floor(rand() * tones.length)]);
      }
    }
    // 긁혀서 벗겨진 자국: 몇 군데에 몰리고, 대개 가는 가로 흠집이다
    for (let i = 0; i < (w * h * wear) / 1500; i++) {
      const cx = rand() * w;
      const cy = h * (0.15 + rand() * 0.85);
      for (let k = 3 + rand() * 9; k > 0; k--) {
        const x = cx + (rand() - 0.5) * 34;
        const y = cy + (rand() - 0.5) * 9;
        const len = 1.5 + rand() ** 3 * 20;
        const t = 0.5 + rand() * 1.3;
        quad(ctx, [[x, y], [x + len * 0.6, y - t * 0.5], [x + len, y + (rand() - 0.5)], [x + len * 0.4, y + t]], `rgb(84 40 14 / ${(0.35 + rand() * 0.4).toFixed(2)})`);
      }
    }
    // 불빛을 받은 윗모서리
    for (let i = 0; lit && i < w / 5; i++) {
      const x = rand() * w;
      const len = 8 + rand() * 34;
      const y = rand() * lit * 0.5;
      quad(ctx, [[Math.max(0, x), y], [Math.min(w, x + len), y + rand()], [Math.min(w, x + len - 3), y + lit * 0.6], [Math.max(0, x + 2), y + lit * 0.6]], REDS[4 + Math.floor(rand() * 3.6)]);
    }
  }
}

/* 시계 테두리를 곧게 편 액자. 위쪽은 불빛을 받고 아래쪽은 어둡다. */
class Rim {
  static get inputProperties() { return ['--b-tones', '--b-seed', '--b-rim', '--b-heat']; }
  paint(ctx, { width: w, height: h }, props) {
    const tones = colors(props);
    const rand = rng(6151 * (num(props, '--b-seed') + 1));
    const rim = num(props, '--b-rim');
    const heat = num(props, '--b-heat');
    const m = 2;

    // 안쪽 유리판
    ctx.save();
    ctx.beginPath();
    ctx.rect(rim - 1, rim - 1, w - rim * 2 + 2, h - rim * 2 + 2);
    ctx.clip();
    quad(ctx, [[0, 0], [w, 0], [w, h], [0, h]], tones[0]);
    for (let i = 0; i < Math.min(700, (w * h) / 420); i++) {
      const x = rand() * w * 1.1 - w * 0.05;
      const y = rand() * h * 1.2 - h * 0.1;
      const len = 24 + rand() * 90;
      const t = 4 + rand() * 16;
      quad(ctx, [[x, y], [x + len, y - len * 0.34], [x + len + 4, y - len * 0.34 + t], [x - 3, y + t]], tones[Math.floor(rand() * tones.length)]);
    }
    ctx.restore();

    // 테두리: [길이, 좌표 바꾸기, 밝기]
    const sides = [
      [h, (a, d) => [d, a], (a) => 3.4 - (a / h) * 1.9],
      [h, (a, d) => [w - d, a], (a) => 3.2 - (a / h) * 2],
      [w, (a, d) => [a, h - d], () => 1.2],
      [w, (a, d) => [a, d], () => 4.7 + heat * 2.2],
    ];
    for (const [len, at, level] of sides) {
      quad(ctx, [at(m, m), at(len - m, m), at(len - rim, rim), at(rim, rim)], REDS[1]);
      for (let i = 0; i < len / 3.2; i++) {
        const a0 = clamp(rand() * (len + 30) - 15, m * rand(), len - m);
        const a1 = clamp(a0 + 10 + rand() * 40, 0, len - m * rand());
        const d0 = rand() * rim * 0.75;
        const d1 = Math.min(rim + 0.8, d0 + 2 + rand() * rim * 0.5);
        const shade = level(a0) + (rand() - 0.45) * 2.6 - (d0 / rim) * 1.2;
        const plum = shade < 2.4 && rand() < 0.22;
        quad(ctx, [at(a0, d0), at(a1, d0 + (rand() - 0.5)), at(a1 - rand() * 4, d1), at(a0 + rand() * 4, d1)], plum ? PLUMS[Math.floor(rand() * 3)] : REDS[Math.round(clamp(shade, 0, 7))]);
      }
    }
  }
}

/* 시계 뒤의 방: 어두운 나무 벽널과 아래쪽 의자 등받이. 불이 닿는 곳만 붉다. */
class Room {
  static get inputProperties() { return ['--room-x', '--room-y', '--room-glow']; }
  paint(ctx, { width: w, height: h }, props) {
    const rand = rng(4242);
    const lx = num(props, '--room-x') * w;
    const ly = num(props, '--room-y') * h;
    const glow = num(props, '--room-glow');
    const WALL = ['#150a11', '#190c14', '#1d0e17', '#170b16', '#211019', '#130910'];
    const pick = (list) => list[Math.floor(rand() * list.length)];
    quad(ctx, [[0, 0], [w, 0], [w, h], [0, h]], '#150a11');

    const floor = h * 0.83;
    const box = (x0, y0, x1, y1, color) => quad(ctx, [[x0 + (rand() - 0.5) * 2, y0], [x1 + (rand() - 0.5) * 2, y0 + (rand() - 0.5) * 3], [x1, y1], [x0, y1 + (rand() - 0.5) * 3]], color);

    for (let x = -20; x < w;) {
      const pw = 84 + rand() * 92;
      box(x, 0, x + pw, floor, pick(WALL));
      for (let i = 0; i < 26; i++) {
        const px = x + 6 + rand() * (pw - 16);
        const y = rand() * floor;
        box(px, y, px + 3 + rand() * 13, Math.min(floor, y + 40 + rand() * 240), pick(WALL));
      }
      // 벽널 안쪽의 홈
      const [y0, y1] = [h * (0.07 + rand() * 0.04), h * (0.6 + rand() * 0.05)];
      for (const px of [x + pw * 0.2, x + pw * 0.8]) {
        for (let y = y0; y < y1;) { const seg = 40 + rand() * 120; box(px, y, px + 2.4, Math.min(y1, y + seg), rand() < 0.75 ? '#0d060b' : '#2b151d'); y += seg; }
      }
      box(x + pw * 0.2, y0, x + pw * 0.8, y0 + 3, '#0d060b');
      box(x + pw * 0.2, y1, x + pw * 0.8, y1 + 3, '#2b151d');
      box(x, 0, x + 4, floor, '#0b050a');
      box(x + 4, h * 0.03, x + 5.6, floor * (0.5 + rand() * 0.5), '#331820');
      x += pw;
    }
    // 의자 등받이
    box(0, floor - 5, w, floor + 3, '#0b050a');
    box(0, floor + 3, w, h, '#1a0b12');
    for (let i = 0; i < w / 6; i++) {
      const x = rand() * w;
      const y = floor + 3 + rand() * (h - floor);
      box(x, y, x + 40 + rand() * 170, y + 3 + rand() * 12, pick(['#1f0d14', '#25101a', '#160910', '#1d0d1d', '#2a1119']));
    }
    for (let i = 0; i < w / 26; i++) { const x = rand() * w; box(x, floor + 1, x + 30 + rand() * 90, floor + 3.4, pick(['#3b1a20', '#2d141c'])); }

    // 불빛: 가까울수록 붓자국이 촘촘하다
    const reach = Math.min(w, h * 1.5) * 0.56;
    for (let i = 0; i < 520 * glow; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() ** 0.8 * reach;
      const near = 1 - d / reach;
      const x = lx + Math.cos(a) * d;
      const y = ly + Math.sin(a) * d * 0.9;
      const len = 24 + rand() * 110;
      box(x, y - len / 2, x + 3 + rand() * 11, y + len / 2, `rgb(${Math.round(92 + near * 70)} ${Math.round(24 + near * 30)} 22 / ${(0.012 + near * 0.17).toFixed(3)})`);
    }
  }
}

registerPaint('fc-brush', Brush);
registerPaint('fc-rim', Rim);
registerPaint('fc-room', Room);
