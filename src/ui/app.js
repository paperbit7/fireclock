import { createDial, createFire, drawStopped } from './clock.js';
import { SINNERS, searchCodex, entriesOfDay } from './codex.js';

CSS.paintWorklet.addModule('brush.js').then(() => document.documentElement.classList.add('drawn'));

const api = window.fireclock;
const $ = (id) => document.getElementById(id);

const h = (tag, props = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node && k !== 'list') node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...kids.filter((x) => x != null));
  return node;
};
const icon = (id) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
};

let state = { tabs: [], active: null };
let settings = null;
let engines = [];

const boot = await api.call('init');
settings = boot.settings;
engines = boot.engines;
document.documentElement.classList.add(boot.platform === 'darwin' ? 'mac' : 'win');
$('version').textContent = boot.version;

/* ---------- 검색 엔진 ---------- */

const DARK_ON = new Set(['naver', 'namu', 'ddg', 'bing']);
const inkFor = (id) => (DARK_ON.has(id) ? '#14100f' : '#fff6e6');

for (const e of engines) {
  const radio = h('input', { type: 'radio', name: 'engine', value: e.id, onchange: () => setEngine(e.id) });
  const label = h('label', { class: 'engine', title: `${e.sin}의 색` }, radio, e.name);
  label.style.setProperty('--c', e.color);
  label.style.setProperty('--on', inkFor(e.id));
  $('engines').append(label);
  $('address-engine').append(h('option', { value: e.id }, e.name));
}
$('address-engine').addEventListener('change', (ev) => { setEngine(ev.target.value); $('address').focus(); });

function paintEngine() {
  const e = engines.find((x) => x.id === settings.engine);
  document.documentElement.style.setProperty('--sin', e.color);
  document.documentElement.style.setProperty('--sin-on', inkFor(e.id));
  $('address-engine').value = e.id;
  for (const r of document.querySelectorAll('input[name=engine]')) r.checked = r.value === e.id;
}
async function setEngine(id) {
  settings = await api.call('settings-set', { engine: id });
  paintEngine();
}

/* ---------- 시계 ---------- */

const systemStill = matchMedia('(prefers-reduced-motion: reduce)');
const fire = createFire($('fire'));
const dial = createDial($('dial'), {
  onOpen: (i, newTab) => {
    const s = settings.shortcuts[i];
    if (s) api.call('open', s.url, { newTab });
    else openSettings(i);
  },
  onEdit: (i) => openSettings(i),
});
dial.setTime(new Date());
setInterval(() => { if (!$('home').hidden) dial.setTime(new Date()); }, 1000);

function runFire() {
  fire.run(!$('home').hidden && !document.hidden, settings.reduceMotion || systemStill.matches);
}
document.addEventListener('visibilitychange', runFire);
systemStill.addEventListener('change', runFire);
new ResizeObserver(() => fire.redraw()).observe($('fire'));

/* ---------- 홈 검색 ---------- */

const search = $('search');

$('search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (search.value.trim()) api.call('go', search.value);
});
search.addEventListener('input', () => {
  setHeat(Math.min(search.value.length, 16) / 16);
  renderBelow();
});

/* 글자를 칠수록 불꽃이 커지고 검색창 윗모서리도 밝아진다 */
function setHeat(v) {
  fire.setHeat(1 + v * 0.75);
  $('search-form').style.setProperty('--b-heat', v);
}

function entryCard(entry) {
  const card = h('article', { class: 'entry' },
    h('div', { class: 'entry-head' }, h('span', { class: 'entry-name' }, entry.name), h('span', { class: 'entry-kind' }, entry.kind)),
    h('p', {}, entry.text),
    h('button', { class: 'entry-more', type: 'button', onclick: () => api.call('go', `림버스 컴퍼니 ${entry.name}`) }, '웹에서 더 찾기'));
  if (entry.color) card.style.setProperty('--c', entry.color);
  return card;
}
function lookUp(entry) {
  search.value = entry.name;
  search.dispatchEvent(new Event('input'));
  search.focus();
}
function entryTag(entry) {
  return h('button', { class: 'tag', type: 'button', title: entry.kind, onclick: () => lookUp(entry) }, entry.name);
}
function entryRow(entry) {
  const row = h('button', { class: 'entry entry-small', type: 'button', onclick: () => lookUp(entry) },
    h('span', { class: 'entry-name' }, entry.name), h('span', { class: 'entry-kind' }, entry.kind));
  if (entry.color) row.style.setProperty('--c', entry.color);
  return row;
}
function recentList(items) {
  return items.map((q) => h('div', { class: 'recent' },
    h('button', { type: 'button', onclick: () => api.call('go', q) }, q),
    h('button', { class: 'icon', type: 'button', title: '지우기', 'aria-label': `${q} 지우기`, onclick: async () => { settings = await api.call('recent-remove', q); renderBelow(); } }, icon('i-stop'))));
}

function renderBelow() {
  const q = search.value.trim();
  const box = $('below');
  box.scrollTop = 0;
  if (!q) {
    const recent = settings.recent.slice(0, 5);
    const [today, ...others] = entriesOfDay(5);
    box.replaceChildren(
      h('h2', {}, '오늘의 도시 사전'),
      entryCard(today),
      h('div', { class: 'tags' }, ...others.map(entryTag)),
      recent.length ? h('div', { class: 'recents' }, h('h2', {}, '최근 검색'), ...recentList(recent)) : '');
    return;
  }
  const found = searchCodex(q);
  const recent = settings.recent.filter((r) => r !== q && r.toLowerCase().includes(q.toLowerCase())).slice(0, 4);
  const engine = engines.find((e) => e.id === settings.engine);
  box.replaceChildren(
    ...(found.length
      ? [h('h2', {}, '도시 사전'), entryCard(found[0]), ...found.slice(1).map(entryRow)]
      : [h('h2', {}, `도시 사전에는 없습니다. Enter를 누르면 ${engine.name}에서 찾습니다.`), h('div', { class: 'tags' }, ...entriesOfDay(5).map(entryTag))]),
    recent.length ? h('div', { class: 'recents' }, h('h2', {}, '최근 검색'), ...recentList(recent)) : '');
}

/* ---------- 탭과 주소 줄 ---------- */

const address = $('address');
let addressDirty = false;

const showUrl = (url) => {
  try { return decodeURI(url); } catch { return url; }
};

function renderTabs() {
  $('tabs').replaceChildren(...state.tabs.map((t) => {
    const mark = h('span', { class: 'tab-mark' });
    if (t.loading) mark.append(h('span', { class: 'tab-spin' }));
    else if (t.kind === 'home') mark.append(icon('i-home'));
    else {
      const letter = () => h('span', { class: 'tab-letter' }, (t.title || '?').trim().charAt(0).toUpperCase());
      mark.append(t.favicon && !t.error ? h('img', { src: t.favicon, alt: '', onerror: (e) => e.target.replaceWith(letter()) }) : letter());
    }
    const node = h('div', { class: 'tab', role: 'tab', tabIndex: t.id === state.active ? 0 : -1, 'aria-selected': String(t.id === state.active), title: t.title },
      mark,
      h('span', { class: 'tab-title' }, t.title || t.url),
      h('button', { class: 'tab-close', type: 'button', tabIndex: -1, 'aria-label': `${t.title} 닫기`, onclick: (e) => { e.stopPropagation(); api.call('tab-close', t.id); } }, icon('i-stop')));
    node.addEventListener('mousedown', (e) => { if (e.button === 0 && !e.target.closest('.tab-close')) api.call('tab-activate', t.id); });
    node.addEventListener('auxclick', (e) => { if (e.button === 1) api.call('tab-close', t.id); });
    node.addEventListener('keydown', (e) => {
      if (e.target !== node) return;
      const i = state.tabs.findIndex((x) => x.id === t.id);
      const next = e.key === 'ArrowRight' ? state.tabs[i + 1] : e.key === 'ArrowLeft' ? state.tabs[i - 1] : null;
      if (next) api.call('tab-activate', next.id);
      else if (e.key === 'Enter' || e.key === ' ') api.call('tab-activate', t.id);
      else if (e.key === 'Delete') api.call('tab-close', t.id);
    });
    return node;
  }));
  showActiveTab();
}
function showActiveTab() {
  $('tabs').querySelector('[aria-selected=true]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}
addEventListener('resize', showActiveTab);
$('tabs').addEventListener('wheel', (e) => { if (!e.deltaX) $('tabs').scrollLeft += e.deltaY; }, { passive: true });

const FAILS = {
  '-105': ['주소를 찾을 수 없습니다', '주소에 틀린 글자가 없는지 확인해 주세요.'],
  '-106': ['인터넷에 연결되어 있지 않습니다', '와이파이나 랜선 연결을 확인한 뒤 다시 시도해 주세요.'],
  '-118': ['응답이 너무 늦습니다', '사이트가 바쁘거나 연결이 느립니다. 잠시 뒤 다시 시도해 주세요.'],
  '-102': ['사이트가 연결을 받지 않습니다', '사이트가 멈췄을 수 있습니다. 잠시 뒤 다시 시도해 주세요.'],
  0: ['페이지가 멈췄습니다', '페이지를 그리던 프로그램이 꺼졌습니다. 다시 열면 대개 돌아옵니다.'],
};
function failText(code) {
  if (FAILS[code]) return FAILS[code];
  if (code <= -200 && code > -300) return ['안전하게 연결할 수 없습니다', '사이트의 보안 인증서가 올바르지 않습니다. 누군가 연결을 엿볼 수 있어 열지 않았습니다.'];
  return ['페이지를 열지 못했습니다', '잠시 뒤 다시 시도해 주세요.'];
}

function applyState(next) {
  const before = state.tabs.find((t) => t.id === state.active);
  state = next;
  const tab = state.tabs.find((t) => t.id === state.active);
  renderTabs();
  $('nav-back').disabled = !state.canBack;
  $('nav-fwd').disabled = !state.canForward;
  $('nav-home').disabled = tab?.kind !== 'web';
  const loading = Boolean(tab?.loading);
  $('nav-reload').disabled = tab?.kind !== 'web';
  $('nav-reload').title = loading ? '멈추기' : '새로고침';
  $('nav-reload').setAttribute('aria-label', $('nav-reload').title);
  $('nav-reload').querySelector('use').setAttribute('href', loading ? '#i-stop' : '#i-reload');

  if (before?.id !== tab?.id || !(addressDirty && document.activeElement === address)) {
    address.value = tab?.kind === 'web' ? showUrl(tab.url) : '';
    addressDirty = false;
  }

  const wasHome = !$('home').hidden;
  $('failure').hidden = !tab?.error;
  $('home').hidden = tab?.kind !== 'home';
  if (tab?.error) {
    const [title, text] = failText(tab.error.code);
    if (tab.error !== before?.error && $('failure-title').textContent !== title) drawStopped($('out-body'), $('out-hands'), new Date());
    $('failure-title').textContent = title;
    $('failure-text').textContent = text;
    $('failure-code').textContent = [showUrl(tab.error.url), tab.error.desc].filter(Boolean).join('  ');
  }
  if (tab?.kind === 'home' && (!wasHome || before?.id !== tab.id)) {
    search.value = '';
    setHeat(0);
    renderBelow();
  }
  if (wasHome !== !$('home').hidden) { dial.setTime(new Date()); runFire(); }
}

address.addEventListener('input', () => { addressDirty = true; });
address.addEventListener('focus', () => setTimeout(() => address.select()));
address.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const tab = state.tabs.find((t) => t.id === state.active);
  address.value = tab?.kind === 'web' ? showUrl(tab.url) : '';
  addressDirty = false;
  address.blur();
  api.call('focus-page');
});
$('address-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!address.value.trim()) return;
  addressDirty = false;
  const text = address.value;
  address.blur();
  api.call('go', text);
});

$('tab-new').addEventListener('click', () => api.call('tab-new'));
$('nav-back').addEventListener('click', () => api.call('back'));
$('nav-fwd').addEventListener('click', () => api.call('forward'));
$('nav-home').addEventListener('click', () => api.call('home'));
$('nav-reload').addEventListener('click', () => api.call(state.tabs.find((t) => t.id === state.active)?.loading ? 'stop' : 'reload'));
$('failure-retry').addEventListener('click', () => api.call('reload'));
$('failure-home').addEventListener('click', () => api.call('home'));

/* ---------- 페이지에서 찾기 ---------- */

const find = $('find');
const findInput = $('find-input');
let findText = '';

function closeFind(refocus) {
  if (find.hidden) return;
  find.hidden = true;
  findInput.value = '';
  findText = '';
  $('find-count').textContent = '';
  if (refocus) { api.call('find', ''); api.call('focus-page'); }
}
function runFind(forward = true) {
  const text = findInput.value;
  if (!text) { api.call('find', ''); $('find-count').textContent = ''; findText = ''; return; }
  api.call('find', text, { forward, fresh: text !== findText });
  findText = text;
}
findInput.addEventListener('input', () => runFind());
findInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFind(true); });
find.addEventListener('submit', (e) => e.preventDefault());
findInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); runFind(!e.shiftKey); } });
$('find-close').addEventListener('click', () => closeFind(true));

/* ---------- 내려받기 ---------- */

let downloadTimer = 0;
function showDownload(d) {
  const chip = $('download');
  clearTimeout(downloadTimer);
  chip.hidden = false;
  chip.title = d.name;
  chip.onclick = null;
  if (d.state === 'completed') {
    chip.textContent = `저장됨: ${d.name}`;
    chip.onclick = () => { api.call('show-download', d.id); chip.hidden = true; };
    downloadTimer = setTimeout(() => { chip.hidden = true; }, 12000);
  } else if (d.state === 'cancelled') {
    chip.hidden = true;
  } else if (d.state === 'interrupted') {
    chip.textContent = `받지 못함: ${d.name}`;
    downloadTimer = setTimeout(() => { chip.hidden = true; }, 12000);
  } else {
    chip.textContent = d.total ? `${Math.floor(d.received / d.total * 100)}% ${d.name}` : `받는 중: ${d.name}`;
  }
}

/* ---------- 설정 ---------- */

const dialog = $('settings');

function slotRows(list) {
  $('slots').replaceChildren(...SINNERS.map((s, i) => {
    const row = h('div', { class: 'slot-row' },
      h('span', {}, `${s.hour}시 ${s.name}`),
      h('input', { type: 'text', value: list[i]?.label ?? '', maxLength: 12, placeholder: '이름', 'aria-label': `${s.hour}시 이름`, spellcheck: false }),
      h('input', { type: 'text', value: list[i]?.url ?? '', placeholder: '주소', 'aria-label': `${s.hour}시 주소`, spellcheck: false, oninput: (e) => e.target.removeAttribute('aria-invalid') }));
    row.style.setProperty('--c', s.color);
    return row;
  }));
}
function say(id, text, bad = false) {
  $(id).textContent = text;
  $(id).classList.toggle('bad', bad);
}

async function openSettings(slot = null) {
  if (!dialog.open) {
    await api.call('overlay', true);
    slotRows(settings.shortcuts);
    $('save-recent').checked = settings.saveRecent;
    $('reduce-motion').checked = settings.reduceMotion;
    say('slots-status', '');
    say('data-status', '');
    dialog.showModal();
  }
  if (slot !== null) $('slots').children[slot].querySelectorAll('input')[1].focus();
}
dialog.addEventListener('close', () => { api.call('overlay', false); api.call('focus-page'); });
dialog.addEventListener('mousedown', (e) => { if (e.target === dialog) dialog.close(); });
$('settings-close').addEventListener('click', () => dialog.close());
$('open-settings').addEventListener('click', () => openSettings());

$('shortcut-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const list = [];
  let wrong = null;
  for (const row of $('slots').children) {
    const [label, url] = row.querySelectorAll('input');
    if (!url.value.trim()) { list.push(null); continue; }
    const clean = await api.call('check-url', url.value);
    if (!clean) { url.setAttribute('aria-invalid', 'true'); wrong ??= url; }
    list.push({ label: label.value, url: clean });
  }
  if (wrong) { wrong.focus(); return say('slots-status', '웹 주소가 아닌 칸이 있습니다.', true); }
  settings = await api.call('settings-set', { shortcuts: list });
  dial.setShortcuts(settings.shortcuts);
  slotRows(settings.shortcuts);
  say('slots-status', '저장했습니다.');
});
$('slots-reset').addEventListener('click', async () => {
  slotRows(await api.call('default-shortcuts'));
  say('slots-status', '저장을 누르면 적용됩니다.');
});
$('save-recent').addEventListener('change', async (e) => { settings = await api.call('settings-set', { saveRecent: e.target.checked }); renderBelow(); });
$('reduce-motion').addEventListener('change', async (e) => { settings = await api.call('settings-set', { reduceMotion: e.target.checked }); runFire(); });
$('clear-recent').addEventListener('click', async () => { settings = await api.call('recent-clear'); renderBelow(); say('data-status', '최근 검색어를 지웠습니다.'); });
$('clear-data').addEventListener('click', async () => { await api.call('clear-site-data'); say('data-status', '쿠키와 캐시를 지웠습니다.'); });

/* ---------- 본체에서 오는 소식 ---------- */

api.on('tabs', applyState);
api.on('settings', (next) => { settings = next; });
api.on('download', showDownload);
api.on('fullscreen', (on) => document.documentElement.classList.toggle('fullscreen', on));
api.on('find-result', ({ active, total }) => { $('find-count').textContent = total ? `${active}/${total}` : '없음'; });
api.on('command', (name) => {
  if (name === 'settings') openSettings();
  else if (dialog.open) return;
  else if (name === 'focus-search') search.focus();
  else if (name === 'focus-address') { address.focus(); address.select(); }
  else if (name === 'find') { find.hidden = false; findInput.focus(); findInput.select(); }
  else if (name === 'find-close') closeFind(false);
});

paintEngine();
dial.setShortcuts(settings.shortcuts);
renderBelow();
applyState(boot.state);
runFire();
document.fonts.ready.then(() => { dial.setShortcuts(settings.shortcuts); search.focus(); });
