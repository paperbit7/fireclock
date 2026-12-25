import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ENGINES, engineById } from '../src/lib/engines.js';
import { resolveInput, normalizeShortcutUrl } from '../src/lib/omnibox.js';
import { SettingsFile, sanitize, addRecent, DEFAULT_SHORTCUTS, RECENT_MAX } from '../src/lib/settings.js';
import { CODEX, SINNERS, searchCodex, entriesOfDay } from '../src/ui/codex.js';

const google = engineById('google');
const kind = (t) => resolveInput(t, google)?.type;

test('주소와 검색어를 가른다', () => {
  assert.equal(resolveInput('limbuscompany.kr', google).url, 'https://limbuscompany.kr/');
  assert.equal(resolveInput('https://namu.wiki/w/단테', google).url, 'https://namu.wiki/w/%EB%8B%A8%ED%85%8C');
  assert.equal(resolveInput('localhost:3000/a', google).url, 'http://localhost:3000/a');
  assert.equal(resolveInput('127.0.0.1', google).url, 'http://127.0.0.1/');
  assert.equal(resolveInput('limbuscompany.wiki.gg/wiki/Dante', google).url, 'https://limbuscompany.wiki.gg/wiki/Dante');
  for (const t of ['E.G.O', 'node.js', '이상', '단테 시계', 'a.b', '3.5', '안녕하세요.반갑습니다', 'www', 'site:namu.wiki 단테']) assert.equal(kind(t), 'search', t);
  assert.equal(resolveInput('   ', google), null);
});

test('위험한 주소는 검색어로만 다룬다', () => {
  for (const t of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,<b>', 'fireclock://ui/index.html']) assert.equal(kind(t), 'search', t);
});

test('검색어를 주소에 안전하게 넣는다', () => {
  assert.equal(resolveInput('$& 단테&b=1#x', google).url, `https://www.google.com/search?q=${encodeURIComponent('$& 단테&b=1#x')}`);
  for (const e of ENGINES) assert.ok(new URL(resolveInput('단테 시계', e).url).href.includes(encodeURIComponent('단테 시계')), e.id);
});

test('바로가기 주소 검사', () => {
  assert.equal(normalizeShortcutUrl('namu.wiki'), 'https://namu.wiki/');
  assert.equal(normalizeShortcutUrl('localhost:8080'), 'http://localhost:8080/');
  for (const t of ['', 'javascript:alert(1)', 'file:///a', 'steam://run/1', 'a b.com']) assert.equal(normalizeShortcutUrl(t), null, t);
});

test('설정값을 정리한다', () => {
  const s = sanitize({ engine: '없음', shortcuts: [null, { label: '', url: 'https://www.a.com/x' }, { label: 'x', url: 'javascript:1' }], recent: ['a', 3, ''], saveRecent: 'y' });
  assert.equal(s.engine, 'google');
  assert.equal(s.shortcuts.length, 12);
  assert.equal(s.shortcuts[0], null);
  assert.deepEqual(s.shortcuts[1], { url: 'https://www.a.com/x', label: 'a.com' });
  assert.deepEqual(s.shortcuts[2], DEFAULT_SHORTCUTS[2]);
  assert.deepEqual(s.recent, ['a']);
  assert.equal(s.saveRecent, true);
  assert.equal(addRecent(Array.from({ length: 50 }, (_, i) => `${i}`), '3').length, RECENT_MAX);
  assert.deepEqual(addRecent(['a', 'b'], 'b'), ['b', 'a']);
});

test('설정 파일을 저장하고 깨진 파일에서 되살아난다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fireclock-'));
  const file = path.join(dir, 'settings.json');
  new SettingsFile(file).patch({ engine: 'naver' });
  assert.equal(new SettingsFile(file).data.engine, 'naver');
  fs.writeFileSync(file, '{깨짐');
  assert.equal(new SettingsFile(file).data.engine, 'google');
  assert.ok(fs.existsSync(`${file}.broken`));
  fs.rmSync(dir, { recursive: true });
});

test('도시 사전 찾기', () => {
  const first = (q) => searchCodex(q)[0]?.name;
  for (const e of CODEX) assert.equal(first(e.name), e.name, e.name);
  assert.equal(first('dante'), '단테');
  assert.equal(first('ego'), 'E.G.O');
  assert.equal(first('프문'), 'ProjectMoon');
  assert.equal(first('거던'), '거울 던전');
  assert.equal(first('ㅎㄱㄱㅈ'), '황금가지');
  assert.equal(first('ㄷㅌ'), '단테');
  assert.equal(first('로쟈'), '로쟈');
  assert.equal(searchCodex('ㅇ').length, 0);
  assert.equal(searchCodex('오늘 날씨').length, 0);
  const today = entriesOfDay(5, new Date(2026, 11, 25));
  assert.equal(new Set(today.map((e) => e.name)).size, 5);
  assert.ok(today.every((e) => e.text));
});

test('사전과 시계 자료가 온전하다', () => {
  assert.equal(new Set(CODEX.map((e) => e.name)).size, CODEX.length);
  assert.deepEqual(SINNERS.map((s) => s.hour), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  for (const s of SINNERS) assert.ok(CODEX.some((e) => e.name === s.name && e.color === s.color), s.name);
});
