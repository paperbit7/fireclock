// 새 버전이 나왔는지 GitHub 릴리스에서 확인한다. 응답에서는 버전 번호만 쓰고, 여는 주소는 여기 적은 것만 쓴다.

export const RELEASE_API = 'https://api.github.com/repos/paperbit7/fireclock/releases/latest';
export const RELEASE_PAGE = 'https://github.com/paperbit7/fireclock/releases/latest';

const BODY_MAX = 512 * 1024;
const TIMEOUT_MS = 10_000;

const parse = (tag) => /^v(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(tag)?.slice(1).map(Number) ?? null;

/* 태그가 지금 버전보다 높으면 '1.2.3' 모양으로, 아니면 null */
export function newerVersion(tag, current) {
  const a = typeof tag === 'string' ? parse(tag) : null;
  const b = parse(`v${current}`);
  if (!a || !b) return null;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i] ? a.join('.') : null;
}

/* 최신 릴리스의 태그. 확인하지 못하면 오류를 던진다. */
export async function latestTag(fetch) {
  const res = await fetch(RELEASE_API, {
    credentials: 'omit',
    cache: 'no-store',
    headers: { accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const parts = [];
  let size = 0;
  for await (const part of res.body) {
    size += part.length;
    if (size > BODY_MAX) throw new Error('응답이 너무 큼');
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))?.tag_name;
}
