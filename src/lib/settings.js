import fs from 'node:fs';
import path from 'node:path';
import { ENGINES, DEFAULT_ENGINE } from './engines.js';
import { normalizeShortcutUrl } from './omnibox.js';

export const RECENT_MAX = 30;

export const DEFAULT_SHORTCUTS = [
  { label: '공식 사이트', url: 'https://limbuscompany.kr/' },
  { label: '나무위키', url: 'https://namu.wiki/' },
  { label: '유튜브', url: 'https://www.youtube.com/' },
  { label: '네이버', url: 'https://www.naver.com/' },
  { label: '구글', url: 'https://www.google.com/' },
  { label: 'X', url: 'https://x.com/LimbusCompany_B' },
  { label: '디시 갤러리', url: 'https://gall.dcinside.com/mgallery/board/lists?id=limbuscompany' },
  { label: '아카라이브', url: 'https://arca.live/' },
  { label: '스팀', url: 'https://store.steampowered.com/app/1973530/Limbus_Company/' },
  { label: '림버스 위키', url: 'https://limbuscompany.wiki.gg/' },
  { label: '픽시브', url: 'https://www.pixiv.net/' },
  { label: '깃허브', url: 'https://github.com/' },
];

export function defaults() {
  return {
    engine: DEFAULT_ENGINE,
    shortcuts: DEFAULT_SHORTCUTS.map((s) => ({ ...s })),
    recent: [],
    saveRecent: true,
    reduceMotion: false,
    updateCheck: true,
    askLogin: true,
    introSeen: false,
    bounds: null,
  };
}

function cleanShortcuts(list) {
  if (!Array.isArray(list)) return DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
  return DEFAULT_SHORTCUTS.map((fallback, i) => {
    const s = list[i];
    // 빈 자리(null)는 사용자가 일부러 비운 것
    if (s === null) return null;
    const url = normalizeShortcutUrl(s?.url);
    const label = String(s?.label ?? '').trim().slice(0, 12);
    if (!url) return { ...fallback };
    return { url, label: label || new URL(url).hostname.replace(/^www\./, '').slice(0, 12) };
  });
}

export function sanitize(input) {
  const d = defaults();
  const s = input && typeof input === 'object' ? input : {};
  const b = s.bounds;
  return {
    engine: ENGINES.some((e) => e.id === s.engine) ? s.engine : d.engine,
    shortcuts: cleanShortcuts(s.shortcuts),
    recent: Array.isArray(s.recent)
      ? s.recent.filter((r) => typeof r === 'string' && r.trim()).map((r) => r.slice(0, 200)).slice(0, RECENT_MAX)
      : d.recent,
    saveRecent: typeof s.saveRecent === 'boolean' ? s.saveRecent : d.saveRecent,
    reduceMotion: typeof s.reduceMotion === 'boolean' ? s.reduceMotion : d.reduceMotion,
    updateCheck: typeof s.updateCheck === 'boolean' ? s.updateCheck : d.updateCheck,
    askLogin: typeof s.askLogin === 'boolean' ? s.askLogin : d.askLogin,
    introSeen: s.introSeen === true,
    bounds: b && [b.x, b.y, b.width, b.height].every(Number.isFinite) ? { x: b.x, y: b.y, width: b.width, height: b.height } : null,
  };
}

export function addRecent(list, query) {
  return [query, ...list.filter((q) => q !== query)].slice(0, RECENT_MAX);
}

export class SettingsFile {
  constructor(file) {
    this.file = file;
    let raw = null;
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      // 처음 실행이면 파일이 없다. 깨진 파일은 옆에 남겨 두고 기본값으로 시작한다.
      if (err.code !== 'ENOENT') {
        try { fs.renameSync(file, `${file}.broken`); } catch { /* 옮기지 못해도 기본값으로 계속 */ }
      }
    }
    this.data = sanitize(raw);
  }

  patch(patch) {
    this.data = sanitize({ ...this.data, ...patch });
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    return this.data;
  }
}
