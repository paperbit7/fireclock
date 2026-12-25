import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ENGINES, engineById } from '../src/lib/engines.js';
import { resolveInput, normalizeShortcutUrl } from '../src/lib/omnibox.js';
import { SettingsFile, sanitize, addRecent, DEFAULT_SHORTCUTS, RECENT_MAX } from '../src/lib/settings.js';
import { RELEASE_API, RELEASE_PAGE, latestTag, newerVersion } from '../src/lib/update.js';
import { SINNERS } from '../src/ui/sinners.js';
import { showUrl, isPlain, plainText } from '../src/ui/address.js';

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

test('시계 자료가 온전하다', () => {
  assert.deepEqual(SINNERS.map((s) => s.hour), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(new Set(SINNERS.map((s) => s.name)).size, 12);
  for (const s of SINNERS) assert.match(s.color, /^#[0-9a-f]{6}$/, s.name);
});

test('주소 표시는 다른 사이트처럼 보이게 꾸민 것을 풀지 않는다', () => {
  assert.equal(showUrl('https://www.google.com@evil.com/a'), 'https://evil.com/a');
  assert.equal(showUrl('https://namu.wiki/w/%EB%8B%A8%ED%85%8C'), 'https://namu.wiki/w/단테');
  assert.equal(showUrl('https://a.com/%E2%80%AE%20%E3%85%A4x'), 'https://a.com/%E2%80%AE%20%E3%85%A4x');
  assert.equal(showUrl('https://a.com/100%25'), 'https://a.com/100%25');
  assert.equal(showUrl('이상한 값'), '이상한 값');
});

test('암호화되지 않은 주소를 가려낸다', () => {
  assert.equal(isPlain('http://example.com/'), true);
  for (const u of ['https://example.com/', 'http://localhost:3000/', 'http://127.0.0.1/', '']) assert.equal(isPlain(u), false, u);
  assert.equal(isPlain('http://localhost.evil.com/'), true);
  assert.equal(plainText('사진\u202Egpj.exe'), '사진gpj.exe');
});

test('시작 영상 표시는 참일 때만 남는다', () => {
  assert.equal(sanitize({}).introSeen, false);
  assert.equal(sanitize({ introSeen: true }).introSeen, true);
  assert.equal(sanitize({ introSeen: 'yes' }).introSeen, false);
});

test('더 높은 버전만 새 버전으로 본다', () => {
  assert.equal(newerVersion('v1.0.2', '1.0.1'), '1.0.2');
  assert.equal(newerVersion('v1.0.10', '1.0.9'), '1.0.10');
  assert.equal(newerVersion('v1.1.0', '1.0.9'), '1.1.0');
  assert.equal(newerVersion('v2.0.0', '1.9.9'), '2.0.0');
  for (const t of ['v1.0.1', 'v1.0.0', 'v0.9.9']) assert.equal(newerVersion(t, '1.0.1'), null, t);
  assert.equal(newerVersion('v1.9.9', '2.0.0'), null);
});

test('vX.Y.Z 모양이 아닌 버전은 받아들이지 않는다', () => {
  const bad = ['9.9.9', 'V9.9.9', 'v9.9', 'v9.9.9.9', 'v9.9.9-beta', 'v9.9.9\n', ' v9.9.9', 'v9.9.9 <b>', 'v999999.0.0', 'v-9.0.0', '', null, undefined, 9, ['v9.9.9'], { tag: 'v9.9.9' }];
  for (const t of bad) assert.equal(newerVersion(t, '1.0.1'), null, String(t));
  assert.equal(newerVersion('v9.9.9', '이상한 값'), null);
});

test('최신 릴리스를 쿠키 없이 묻고 이상한 응답은 버린다', async () => {
  let asked;
  const answer = (body, init) => async (url, opts) => { asked = { url, opts }; return new Response(body, init); };
  assert.equal(await latestTag(answer('{"tag_name":"v1.2.3","html_url":"https://evil.example/"}')), 'v1.2.3');
  assert.equal(asked.url, RELEASE_API);
  assert.equal(asked.opts.credentials, 'omit');
  assert.ok(asked.opts.signal instanceof AbortSignal);
  assert.equal(await latestTag(answer('null')), undefined);
  await assert.rejects(latestTag(answer('{"tag_name":"v9.9.9"}', { status: 403 })));
  await assert.rejects(latestTag(answer('<html>')));
  await assert.rejects(latestTag(answer(`{"tag_name":"v9.9.9","body":"${'가'.repeat(400_000)}"}`)));
  assert.equal(new URL(RELEASE_PAGE).origin, 'https://github.com');
});

test('새 버전 알림은 기본으로 켜져 있고 끌 수 있다', () => {
  assert.equal(sanitize({}).updateCheck, true);
  assert.equal(sanitize({ updateCheck: false }).updateCheck, false);
  assert.equal(sanitize({ updateCheck: 'no' }).updateCheck, true);
});
