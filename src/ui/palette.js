// 시계와 나머지 화면이 함께 쓰는 물감과, 늘 같은 그림이 나오게 하는 난수.
export const REDS = ['#21080d', '#380d14', '#511319', '#6d1a1d', '#8c2822', '#b03f29', '#d3662f', '#eb9a3c'];
export const PLUMS = ['#2c1230', '#43183f', '#5f2350'];
export const GLASS = ['#0b0d13', '#10141d', '#151b27', '#1a2231', '#1c1a28'];

export function rng(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
