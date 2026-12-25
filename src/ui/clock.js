import { SINNERS } from './sinners.js';
import { rng, REDS, PLUMS, GLASS } from './palette.js';

const NS = 'http://www.w3.org/2000/svg';
export const BOX = { x: -350, y: -480, w: 700, h: 808 };
const OUT = 314; // 테두리 바깥
const IN = 202; // 테두리 안쪽이자 유리판
const LABEL_R = 266;
const LABEL_SIZE = 22;
const LABEL_MAX = [128, 116, 100, 82, 100, 116, 128, 116, 100, 82, 100, 116]; // 시각별로 이름을 쓸 수 있는 폭

const polar = (deg, r) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [Math.cos(a) * r, Math.sin(a) * r];
};
const pts = (list) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

/* ---------- 바늘과 바로가기 (SVG) ---------- */

const el = (name, attrs = {}, parent = null) => {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent?.append(node);
  return node;
};

function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.22 ? '#14100f' : '#fff6e6';
}

function sector(a, b, r0, r1) {
  const [p, q, s, t] = [polar(a, r1), polar(b, r1), polar(b, r0), polar(a, r0)];
  return `M${p}A${r1} ${r1} 0 0 1 ${q}L${s}A${r0} ${r0} 0 0 0 ${t}Z`;
}

/* 테두리의 열두 칸. 한 칸이 수감자 한 명의 자리이자 바로가기 하나. */
export function createDial(svg, { onOpen, onEdit }) {
  svg.setAttribute('viewBox', `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`);
  svg.replaceChildren();

  for (let i = 0; i < 60; i++) {
    const major = i % 5 === 0;
    const w = major ? 1.1 : 0.45;
    const tip = IN - (major ? 34 : 22);
    el('polygon', { points: pts([polar(i * 6 - w, IN - 13), polar(i * 6 + w, IN - 13), polar(i * 6 + w * 0.5, tip), polar(i * 6 - w * 0.5, tip)]), class: major ? 'tick tick-major' : 'tick' }, svg);
  }

  const slots = SINNERS.map((s) => {
    const mid = s.hour * 30;
    const g = el('g', { class: 'slot', tabindex: 0, role: 'link' }, svg);
    g.style.setProperty('--c', s.color);
    g.style.setProperty('--on', inkOn(s.color));
    el('path', { d: sector(mid - 14.2, mid + 14.2, IN + 5, OUT - 7), class: 'slot-plate' }, g);
    const [bx, by] = polar(mid, IN + 18);
    el('circle', { cx: bx, cy: by, r: 6.5, class: 'slot-bolt' }, g);
    const [x, y] = polar(mid, LABEL_R);
    const label = el('text', { x, y, class: 'slot-label' }, g);
    el('text', { x, y: y + 14, class: 'slot-who' }, g).textContent = s.name;
    return { g, label, sinner: s };
  });

  slots.forEach(({ g }, i) => {
    g.addEventListener('click', (e) => onOpen(i, e.metaKey || e.ctrlKey));
    g.addEventListener('auxclick', (e) => { if (e.button === 1) onOpen(i, true); });
    g.addEventListener('contextmenu', (e) => { e.preventDefault(); onEdit(i); });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(i, e.metaKey || e.ctrlKey); }
    });
  });

  const { hour, minute, second } = drawHands(svg);

  function fit(label, text, max) {
    label.style.fontSize = `${LABEL_SIZE}px`;
    label.textContent = text;
    const width = label.getComputedTextLength();
    if (width <= max) return;
    label.style.fontSize = `${Math.max(15, (LABEL_SIZE * max * 0.98) / width)}px`;
    for (let n = text.length - 1; n > 1 && label.getComputedTextLength() > max + 1; n--) label.textContent = `${text.slice(0, n).trim()}…`;
  }

  return {
    setShortcuts(list) {
      slots.forEach(({ g, label, sinner }, i) => {
        const s = list[i];
        fit(label, s ? s.label : '빈 칸', LABEL_MAX[sinner.hour % 12]);
        g.classList.toggle('is-empty', !s);
        g.setAttribute('aria-label', s ? `${sinner.hour}시, ${sinner.name}: ${s.label} 열기` : `${sinner.hour}시, ${sinner.name}: 빈 자리, 바로가기 넣기`);
      });
    },
    setTime(d) {
      const s = d.getSeconds();
      const m = d.getMinutes() + s / 60;
      const h = (d.getHours() % 12) + m / 60;
      hour.setAttribute('transform', `rotate(${h * 30})`);
      minute.setAttribute('transform', `rotate(${m * 6})`);
      second.setAttribute('transform', `rotate(${s * 6})`);
    },
  };
}

/* 가운데 고리에서 뻗는 가는 노란 바늘. 시침 끝은 굵은 화살촉, 분침 끝은 가는 촉. */
export function drawHands(svg) {
  const g = el('g', { class: 'hands' }, svg);
  const second = el('g', { class: 'hand-second' }, g);
  el('polygon', { points: '-1.2,-30 -0.8,-172 0.8,-172 1.2,-30' }, second);
  const hour = el('g', { class: 'hand' }, g);
  el('polygon', { points: '-4.5,-28 -3,-92 -13,-86 0,-128 13,-86 3,-92 4.5,-28' }, hour);
  const minute = el('g', { class: 'hand' }, g);
  el('polygon', { points: '-3.6,-28 -2.2,-138 -8,-133 0,-170 8,-133 2.2,-138 3.6,-28' }, minute);
  el('polygon', { points: '-3,28 0,58 3,28' }, minute);
  el('circle', { r: 27, class: 'hub-ring' }, g);
  el('circle', { r: 9.5, class: 'hub' }, g);
  el('circle', { r: 3.4, class: 'hub-pin' }, g);
  return { hour, minute, second };
}

/* ---------- 붓으로 칠한 테두리와 유리판 (캔버스) ---------- */

export function paintBody(ctx) {
  const rand = rng(1310);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const quad = (list, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    list.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  };
  const dab = (deg, span, r0, r1, color) => {
    const j = () => (rand() - 0.5) * 3.4;
    const steps = Math.max(1, Math.round(span / 5));
    const outer = [];
    const inner = [];
    for (let i = 0; i <= steps; i++) {
      const a = deg + (span * i) / steps;
      outer.push(polar(a, r1 + j()));
      inner.unshift(polar(a + (rand() - 0.5), r0 + j()));
    }
    quad([...outer, ...inner], color);
  };
  const disc = (r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); };

  disc(OUT, REDS[1]);

  // 몸통: 글자가 얹히는 자리라 어두운 빨강만 쓴다
  for (let i = 0; i < 620; i++) {
    const deg = rand() * 360;
    const r = IN + 8 + rand() * (OUT - IN - 26);
    const low = Math.sin(((deg - 40) * Math.PI) / 180); // 오른쪽 아래는 보랏빛 반사광
    const color = low > 0.35 && rand() < 0.3 ? pick(PLUMS) : REDS[1 + Math.floor(rand() * 2.7)];
    dab(deg, 5 + rand() * 17, r, r + 5 + rand() * 13, color);
  }
  // 바깥 모서리: 위쪽은 불빛을 받아 밝다
  for (let i = 0; i < 230; i++) {
    const deg = rand() * 360;
    const lit = (Math.cos((deg * Math.PI) / 180) + 1) / 2;
    const level = Math.min(7, Math.floor(1.6 + lit * 4.4 + rand() * 1.7));
    const r = OUT - 15 + rand() * 10;
    dab(deg, 4 + rand() * 13, r, r + 4 + rand() * 7, REDS[level]);
  }
  // 안쪽 턱: 아래쪽이 밝고 위쪽은 그늘진다
  for (let i = 0; i < 150; i++) {
    const deg = rand() * 360;
    const lit = (1 - Math.cos(((deg + 25) * Math.PI) / 180)) / 2;
    dab(deg, 5 + rand() * 14, IN - 3, IN + 3 + rand() * 5, REDS[Math.min(6, Math.floor(0.4 + lit * 4.6 + rand() * 1.5))]);
  }
  // 칸을 나누는 홈
  for (let i = 0; i < 12; i++) {
    const deg = i * 30 + 15;
    quad([polar(deg - 0.75, IN + 4), polar(deg + 0.75, IN + 4), polar(deg + 0.5, OUT - 8), polar(deg - 0.5, OUT - 8)], '#16050a');
    quad([polar(deg + 0.75, IN + 8), polar(deg + 1.15, IN + 8), polar(deg + 0.85, OUT - 16), polar(deg + 0.5, OUT - 16)], REDS[4]);
  }

  // 유리판
  disc(IN - 5, '#0d0a10');
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, IN - 10, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = GLASS[1];
  ctx.fillRect(-IN, -IN, IN * 2, IN * 2);
  for (let i = 0; i < 230; i++) {
    const x = (rand() - 0.5) * IN * 2.1;
    const y = (rand() - 0.5) * IN * 2.1;
    const w = 26 + rand() * 88;
    const t = 5 + rand() * 20;
    const k = -0.5 + (rand() - 0.5) * 0.4;
    quad([[x, y], [x + w, y + w * k], [x + w + (rand() - 0.5) * 6, y + w * k + t], [x + (rand() - 0.5) * 6, y + t]], pick(GLASS));
  }
  // 비껴 드는 빛
  quad([[-196, -34], [-34, -196], [2, -196], [-196, 6]], 'rgb(58 74 102 / 0.34)');
  quad([[-196, 26], [22, -196], [34, -196], [-196, 42]], 'rgb(58 74 102 / 0.26)');
  ctx.restore();

  // 유리판 왼쪽의 작은 고리 두 개
  for (const [deg, r, size] of [[287, 142, 13], [262, 150, 10]]) {
    const [x, y] = polar(deg, r);
    ctx.strokeStyle = REDS[4];
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/* 페이지를 열지 못했을 때의 시계: 불이 꺼지고 바늘이 그 시각에 멈춘다. */
export function drawStopped(canvas, svg, d) {
  const k = 2;
  canvas.width = BOX.w * k;
  canvas.height = BOX.h * k;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(k, 0, 0, k, -BOX.x * k, -BOX.y * k);
  paintBody(ctx);
  svg.setAttribute('viewBox', `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`);
  svg.replaceChildren();
  const { hour, minute, second } = drawHands(svg);
  const m = d.getMinutes();
  hour.setAttribute('transform', `rotate(${((d.getHours() % 12) + m / 60) * 30})`);
  minute.setAttribute('transform', `rotate(${m * 6})`);
  second.setAttribute('transform', `rotate(${d.getSeconds() * 6})`);
}

/* ---------- 불 ---------- */

function hash(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function noise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v;
}

const FLAME_MAX = 116; // 이보다 길면 화면 위로 잘린다
const LAYERS = [
  { color: '#4d0f14', h: 190, freq: 4.6, speed: 0.8, seed: 3, spread: 1 },
  { color: '#a3341f', h: 158, freq: 5.6, speed: 1.0, seed: 17, spread: 0.94 },
  { color: '#e0921f', h: 132, freq: 6.4, speed: 1.2, seed: 41, spread: 0.88 },
  { color: '#f6d32f', h: 104, freq: 7.4, speed: 1.45, seed: 63, spread: 0.82 },
  { color: '#5a1216', h: 46, freq: 9.2, speed: 1.3, seed: 88, spread: 0.7 },
];
const STEPS = 150;
const ARC = 104; // 12시에서 양쪽으로 불이 번지는 각도

export function paintFire(ctx, t, heat) {
  for (const { color, h, freq, speed, seed, spread } of LAYERS) {
    const arc = ARC * spread;
    const top = [];
    for (let i = 0; i <= STEPS; i++) {
      const deg = -arc + (2 * arc * i) / STEPS;
      const [cx, cy] = polar(deg, 1);
      const edge = Math.max(0, 1 - (Math.abs(deg) / arc) ** 2.2);
      const n = noise(cx * freq + seed, cy * freq + t * speed + seed) * 0.6 + noise(cx * freq * 2.4 + seed, cy * freq * 2.4 + t * speed * 2) * 0.4;
      const raw = h * edge * Math.max(0, n - 0.2) ** 1.35 * 1.75 * heat * (i % 2 ? 1 : 0.6);
      const len = FLAME_MAX * Math.tanh(raw / FLAME_MAX);
      const sway = Math.sin(t * 1.3 + cx * 3 + seed) * len * 0.22;
      top.push([cx * 302 + cx * len * 0.28 + sway, cy * 302 + cy * len * 0.3 - len * 1.05]);
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.arc(0, 0, 280, ((arc - 90) * Math.PI) / 180, ((-arc - 90) * Math.PI) / 180, true);
    ctx.closePath();
    ctx.fill();
  }
  // 떨어져 나온 불티
  for (let i = 0; i < 34; i++) {
    const life = (t * (0.16 + hash(i, 1) * 0.16) + hash(i, 2)) % 1;
    const deg = (hash(i, 3 + Math.floor(t * 0.16 + hash(i, 2))) - 0.5) * 118;
    const [bx, by] = polar(deg, 318);
    const rise = life * (105 + hash(i, 4) * 60) * (0.75 + heat * 0.25);
    const x = bx + Math.sin(life * 5 + i) * 20 + (hash(i, 5) - 0.42) * 70 * life;
    const y = Math.max(BOX.y + 8, by - 26 - rise);
    const size = (5 + hash(i, 6) * 9) * Math.sin(Math.PI * Math.min(1, life * 1.05)) * Math.min(1.25, heat);
    if (size < 1) continue;
    const spin = i + t * (hash(i, 7) - 0.5) * 3;
    const [c, s] = [Math.cos(spin) * size, Math.sin(spin) * size];
    ctx.fillStyle = life > 0.72 ? '#a3341f' : i % 3 ? '#f6d32f' : '#e0921f';
    ctx.beginPath();
    ctx.moveTo(x + c, y + s);
    ctx.lineTo(x - s * 0.45, y + c * 0.45);
    ctx.lineTo(x - c * 0.8, y - s * 0.8);
    ctx.lineTo(x + s * 0.5, y - c * 0.5);
    ctx.closePath();
    ctx.fill();
  }
}

export function createFire(canvas) {
  const ctx = canvas.getContext('2d');
  const body = document.createElement('canvas');
  const STILL = 7.3;
  let heat = 1;
  let target = 1;
  let raf = 0;
  let last = 0;
  let still = false;

  function draw(t) {
    const size = canvas.clientWidth;
    if (!size) return;
    const px = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
    const k = px / BOX.w;
    if (canvas.width !== px) {
      canvas.width = px;
      canvas.height = Math.round(BOX.h * k);
      body.width = canvas.width;
      body.height = canvas.height;
      const b = body.getContext('2d');
      b.setTransform(k, 0, 0, k, -BOX.x * k, -BOX.y * k);
      paintBody(b);
    }
    ctx.setTransform(k, 0, 0, k, -BOX.x * k, -BOX.y * k);
    ctx.clearRect(BOX.x, BOX.y, BOX.w, BOX.h);
    paintFire(ctx, t, heat);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(body, 0, 0);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 32) return;
    last = now;
    heat += (target - heat) * 0.12;
    draw(now / 1000);
  }

  return {
    setHeat(v) { target = v; if (still) { heat = v; draw(STILL); } },
    run(on, reduced) {
      cancelAnimationFrame(raf);
      still = reduced;
      if (!on) return;
      if (reduced) { heat = target; draw(STILL); } else raf = requestAnimationFrame(frame);
    },
    redraw() { if (still) draw(STILL); },
  };
}
