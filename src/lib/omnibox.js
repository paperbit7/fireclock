// 주소창에 넣은 글이 주소인지 검색어인지 가른다.

// 두 글자 최상위 도메인처럼 보이지만 파일 확장자로 훨씬 자주 쓰이는 것들
const NOT_TLD = new Set(['js', 'ts', 'cs', 'rb', 'go', 'kt', 'db', 'ui', 'ex', 'vb', 'md', 'py', 'rs', 'sh']);

const GENERIC_TLD = new Set([
  'com', 'net', 'org', 'edu', 'gov', 'mil', 'int', 'info', 'biz', 'name', 'pro', 'xyz', 'app', 'dev', 'page',
  'wiki', 'game', 'games', 'studio', 'online', 'site', 'website', 'web', 'blog', 'shop', 'store', 'tech', 'cloud',
  'live', 'news', 'media', 'social', 'space', 'world', 'art', 'design', 'moe', 'club', 'fun', 'one', 'link', 'top',
  'team', 'zone', 'run', 'tools', 'systems', 'network', 'digital', 'agency', 'company', 'community', 'chat', 'video',
  'music', 'gallery', 'photo', 'photos', 'events', 'email', 'support', 'academy', 'asia', 'global', 'land', 'city',
  '한국', 'xn--3e0b707e',
]);

const HOST = /^((?:[\p{L}\p{N}_](?:[\p{L}\p{N}_-]*[\p{L}\p{N}])?\.)+)([\p{L}][\p{L}\p{N}-]*)(?::\d{1,5})?(?:[/?#].*)?$/u;
const LOCAL = /^(?:localhost|\[::1\]|\d{1,3}(?:\.\d{1,3}){3})(?::\d{1,5})?(?:[/?#].*)?$/i;

function tryUrl(text) {
  try {
    const u = new URL(text);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

function looksLikeHost(text) {
  const m = HOST.exec(text);
  if (!m) return false;
  const tld = m[2].toLowerCase();
  if (GENERIC_TLD.has(tld)) return true;
  return /^[a-z]{2}$/.test(tld) && !NOT_TLD.has(tld);
}

export function resolveInput(raw, engine) {
  const text = String(raw ?? '').trim();
  if (!text) return null;

  if (/^https?:\/\//i.test(text)) {
    const url = tryUrl(text);
    if (url) return { type: 'url', url };
  }
  if (!/\s/.test(text)) {
    if (LOCAL.test(text)) {
      const url = tryUrl(`http://${text}`);
      if (url) return { type: 'url', url };
    } else if (looksLikeHost(text)) {
      const url = tryUrl(`https://${text}`);
      if (url) return { type: 'url', url };
    }
  }
  return { type: 'search', query: text, url: engine.url.replace('{q}', () => encodeURIComponent(text)) };
}

// 바로가기에 저장할 주소를 검사한다. 웹 주소가 아니면 null.
export function normalizeShortcutUrl(raw) {
  const text = String(raw ?? '').trim();
  if (!text || /\s/.test(text)) return null;
  if (/^https?:\/\//i.test(text)) return tryUrl(text);
  if (LOCAL.test(text)) return tryUrl(`http://${text}`);
  return HOST.test(text) ? tryUrl(`https://${text}`) : null;
}
