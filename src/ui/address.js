// 주소를 보여 주는 모양을 정한다. 읽기 좋게 풀되, 다른 사이트처럼 보이게 만드는 것은 풀지 않는다.

// 빈칸, 보이지 않는 글자, 글자 방향을 뒤집는 문자
const TRICKY = /[\s\p{C}\p{Z}\u115f\u1160\u2800\u3164\uffa0]/gu;

export function showUrl(url) {
  try {
    const u = new URL(url);
    u.username = ''; // https://google.com@evil.com 같은 눈속임
    u.password = '';
    return decodeURI(u.href.replace(/%25/g, '%2525')).replace(TRICKY, (c) => encodeURIComponent(c));
  } catch {
    return url;
  }
}

// 오가는 내용을 남이 볼 수 있는 연결인지. 내 컴퓨터 안의 주소는 뺀다.
export function isPlain(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'http:' && !/^(localhost|127(\.\d+){3}|\[::1\]|.+\.localhost)$/.test(hostname);
  } catch {
    return false;
  }
}

export const plainText = (name) => name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '');
