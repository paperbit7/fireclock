import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const MAX_NAME = 256;
const MAX_PASSWORD = 1024;

/* 저장하고 채우는 일은 암호화된 사이트에서만 한다. 이 컴퓨터 안의 주소는 개발용이라 예외 */
export function canKeep(origin) {
  let u;
  try { u = new URL(origin); } catch { return false; }
  if (u.origin === 'null' || u.origin !== origin) return false;
  return u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname));
}

const isLogin = (e) => e && typeof e.id === 'string' && canKeep(e.origin) && typeof e.user === 'string' && typeof e.secret === 'string';

/*
 * 사이트 주소만 그대로 두고 아이디와 비밀번호는 운영체제의 열쇠로 암호화해 담는다.
 * 암호문 안에 사이트 주소를 같이 넣어, 파일에서 주소만 바꿔치기한 항목은 열리지 않게 한다.
 * crypt: { encrypt(글) → 글, decrypt(글) → 글 }
 */
export class Vault {
  #queue = Promise.resolve();

  constructor(file, crypt) {
    this.file = file;
    this.crypt = crypt;
    this.logins = [];
    this.never = [];
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(raw?.logins)) throw new Error('모양이 다른 파일');
      this.logins = raw.logins.filter(isLogin).map(({ id, origin, user, secret }) => ({ id, origin, user, secret }));
      this.never = (Array.isArray(raw.never) ? raw.never : []).filter(canKeep);
    } catch (err) {
      if (err.code !== 'ENOENT') fs.renameSync(file, `${file}.${Date.now()}.broken`);
    }
  }

  #write() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ logins: this.logins, never: this.never }, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  /* 암호화가 끝나길 기다리는 사이 다른 저장이 끼어들지 않게 줄을 세운다 */
  #inTurn(fn) {
    const run = this.#queue.then(fn);
    this.#queue = run.catch(() => {});
    return run;
  }

  #seal(origin, text) { return this.crypt.encrypt(JSON.stringify([origin, text])); }

  async #unseal(origin, sealed) {
    const [at, text] = JSON.parse(await this.crypt.decrypt(sealed));
    if (at !== origin) throw new Error('다른 사이트의 항목');
    return text;
  }

  count(origin) { return this.logins.filter((e) => e.origin === origin).length; }

  isNever(origin) { return this.never.includes(origin); }

  /* 아이디만 연다. 비밀번호는 하나를 고를 때까지 암호화된 채로 둔다 */
  async names(origin = null) {
    const found = this.logins.filter((e) => !origin || e.origin === origin);
    return Promise.all(found.map(async (e) => ({ id: e.id, origin: e.origin, username: await this.#unseal(e.origin, e.user) })));
  }

  async open(id) {
    const e = this.logins.find((x) => x.id === id);
    if (!e) return null;
    return { origin: e.origin, username: await this.#unseal(e.origin, e.user), password: await this.#unseal(e.origin, e.secret) };
  }

  /* 방금 쓴 로그인이 처음인지, 비밀번호가 바뀌었는지, 이미 있는지 */
  async compare({ origin, username, password }) {
    const saved = await Promise.all(this.logins.filter((e) => e.origin === origin).map((e) => this.open(e.id)));
    const mine = username ? saved.filter((s) => s.username === username) : saved;
    if (mine.some((s) => s.password === password)) return { kind: 'same', username };
    if (mine.length === 1) return { kind: 'changed', username: mine[0].username };
    return { kind: 'new', username };
  }

  put({ origin, username, password }) {
    return this.#inTurn(async () => {
      if (!canKeep(origin)) throw new Error('저장할 수 없는 주소');
      if (typeof username !== 'string' || username.length > MAX_NAME) throw new Error('아이디가 너무 깁니다');
      if (typeof password !== 'string' || !password || password.length > MAX_PASSWORD) throw new Error('비밀번호를 저장할 수 없습니다');
      const old = (await this.names(origin)).find((n) => n.username === username);
      const entry = { id: old?.id ?? randomUUID(), origin, user: await this.#seal(origin, username), secret: await this.#seal(origin, password) };
      this.logins = [...this.logins.filter((e) => e.id !== entry.id), entry];
      this.#write();
      return entry.id;
    });
  }

  remove(id) { return this.#inTurn(() => { this.logins = this.logins.filter((e) => e.id !== id); this.#write(); }); }

  clear() { return this.#inTurn(() => { this.logins = []; this.#write(); }); }

  setNever(origin) { return this.#inTurn(() => { if (canKeep(origin) && !this.isNever(origin)) { this.never.push(origin); this.#write(); } }); }

  clearNever() { return this.#inTurn(() => { this.never = []; this.#write(); }); }
}
