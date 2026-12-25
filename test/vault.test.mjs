import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Vault, canKeep } from '../src/lib/vault.js';

/* 운영체제 열쇠 대신 쓰는 시험용 암호. 글자를 뒤집어 base64로 */
const crypt = {
  encrypt: async (t) => Buffer.from(t).reverse().toString('base64'),
  decrypt: async (t) => Buffer.from(t, 'base64').reverse().toString(),
};
const fresh = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fireclock-')), 'logins.json');
const site = 'https://a.com';

test('암호화된 사이트와 이 컴퓨터 안의 주소만 저장할 수 있다', () => {
  for (const ok of ['https://a.com', 'https://a.com:8443', 'http://localhost:3000', 'http://127.0.0.1:80'.replace(':80', '')]) assert.equal(canKeep(ok), true, ok);
  for (const no of ['http://a.com', 'http://localhost.evil.com', 'null', '', 'file://', 'https://a.com/', 'https://a.com/x', 'fireclock://ui', undefined]) assert.equal(canKeep(no), false, String(no));
});

test('저장한 로그인은 다시 켜도 남고, 파일에는 아이디와 비밀번호가 보이지 않는다', async () => {
  const file = fresh();
  const id = await new Vault(file, crypt).put({ origin: site, username: 'dante', password: '시계-1234' });
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(!text.includes('dante') && !text.includes('시계-1234'));
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const again = new Vault(file, crypt);
  assert.deepEqual(await again.open(id), { origin: site, username: 'dante', password: '시계-1234' });
  assert.deepEqual(await again.names(site), [{ id, origin: site, username: 'dante' }]);
  assert.equal(again.count('https://b.com'), 0);
});

test('같은 아이디는 바꾸고 다른 아이디는 따로 둔다', async () => {
  const v = new Vault(fresh(), crypt);
  await Promise.all([v.put({ origin: site, username: 'a', password: '1' }), v.put({ origin: site, username: 'a', password: '2' }), v.put({ origin: site, username: 'b', password: '3' })]);
  assert.equal(v.count(site), 2);
  assert.equal((await v.open(v.logins[0].id)).password, '2');
});

test('처음, 바뀜, 이미 있음을 가린다', async () => {
  const v = new Vault(fresh(), crypt);
  const at = (username, password) => v.compare({ origin: site, username, password });
  assert.equal((await at('a', '1')).kind, 'new');
  await v.put({ origin: site, username: 'a', password: '1' });
  assert.equal((await at('a', '1')).kind, 'same');
  assert.equal((await at('a', '2')).kind, 'changed');
  assert.equal((await at('b', '1')).kind, 'new');
  assert.equal((await at('', '1')).kind, 'same');
  assert.deepEqual(await at('', '2'), { kind: 'changed', username: 'a' });
});

test('파일에서 사이트 주소만 바꿔치기한 항목은 열리지 않는다', async () => {
  const file = fresh();
  const id = await new Vault(file, crypt).put({ origin: site, username: 'a', password: '1' });
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(site, 'https://evil.com'));
  await assert.rejects(new Vault(file, crypt).open(id));
});

test('열쇠를 못 쓰면 저장된 것을 그대로 둔다', async () => {
  const file = fresh();
  await new Vault(file, crypt).put({ origin: site, username: 'a', password: '1' });
  const before = fs.readFileSync(file, 'utf8');
  const locked = new Vault(file, { encrypt: crypt.encrypt, decrypt: async () => { throw new Error('거부'); } });
  await assert.rejects(locked.put({ origin: site, username: 'a', password: '2' }));
  await assert.rejects(locked.names());
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('깨진 파일은 옆에 남기고 새로 시작한다', () => {
  const file = fresh();
  fs.writeFileSync(file, '{깨짐');
  assert.deepEqual(new Vault(file, crypt).logins, []);
  assert.ok(fs.readdirSync(path.dirname(file)).some((f) => f.endsWith('.broken')));
});

test('묻지 않을 사이트와 지우기', async () => {
  const v = new Vault(fresh(), crypt);
  await v.setNever(site);
  assert.equal(new Vault(v.file, crypt).isNever(site), true);
  await v.clearNever();
  const id = await v.put({ origin: site, username: 'a', password: '1' });
  await v.remove(id);
  assert.equal(v.count(site), 0);
  await assert.rejects(v.put({ origin: 'http://a.com', username: 'a', password: '1' }));
  await assert.rejects(v.put({ origin: site, username: 'a', password: '' }));
});
