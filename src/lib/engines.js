// 검색 엔진 7개. 색은 게임의 일곱 죄악 속성에서 따온 색 계열이다.
export const ENGINES = [
  { id: 'google', name: '구글', sin: '오만', color: '#3b5fb4', url: 'https://www.google.com/search?q={q}' },
  { id: 'naver', name: '네이버', sin: '탐식', color: '#7f9f2f', url: 'https://search.naver.com/search.naver?query={q}' },
  { id: 'youtube', name: '유튜브', sin: '분노', color: '#b9301f', url: 'https://www.youtube.com/results?search_query={q}' },
  { id: 'namu', name: '나무위키', sin: '나태', color: '#d9a521', url: 'https://namu.wiki/Search?q={q}' },
  { id: 'ddg', name: '덕덕고', sin: '색욕', color: '#d2661f', url: 'https://duckduckgo.com/?q={q}' },
  { id: 'bing', name: 'Bing', sin: '우울', color: '#3a93a8', url: 'https://www.bing.com/search?q={q}' },
  { id: 'limbuswiki', name: '림버스 위키', sin: '질투', color: '#7f4aa6', url: 'https://limbuscompany.wiki.gg/index.php?search={q}' },
];

export const DEFAULT_ENGINE = 'google';

export function engineById(id) {
  return ENGINES.find((e) => e.id === id) ?? ENGINES.find((e) => e.id === DEFAULT_ENGINE);
}
