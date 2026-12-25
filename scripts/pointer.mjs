// 돈키호테 마우스 포인터: 칠각형 초상 뒤로 창끝이 나와 있고, 그 끝이 가리키는 점이다.
// 누를 수 있는 곳(go)에서는 창과 테두리가 금빛으로 달아오른다.
const INK = '#160709';
const path = (fill) => (d) => `<path d="${d}" fill="${fill}"/>`;
const HEPTAGON = Array.from({ length: 7 }, (_, i) => {
  const a = Math.PI / 2 + (i * 2 * Math.PI) / 7;
  return [Math.cos(a), Math.sin(a)];
});
const heptagon = (r) => `M${HEPTAGON.map(([x, y]) => `${(37 + x * r).toFixed(2)} ${(37 + y * r).toFixed(2)}`).join('L')}Z`;

export function don(go) {
  const lance = go ? ['#fff3b0', '#f2bc2e'] : ['#fff6e2', '#bfa58c'];
  const eye = (x, flip) => `<g transform="translate(${x} 33) scale(${flip} 1)">
    ${path('#fff4e6')('M-3.300 .6-2.200-1.600H2.200L3 .9 1.800 2.300H-2Z')}
    ${path('#c8781a')('M-1.700-1.800H1.800L2 1 .9 2.600H-.9L-1.900 1Z')}${path('#f6b63a')('M-1.300 .9H1.500L.8 2.300H-.7Z')}${path(INK)('M-.7-1.500H.9V.6H-.7Z')}
    ${path('#2c1410')('M-4.400 .3-2.900-2.400 0-3.100 2.800-2.500 3.300-.9 1.900-1.600H-1.900L-3.200-.3Z')}
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <defs><clipPath id="c"><path d="${heptagon(23.200)}"/></clipPath></defs>
    <path d="M1.800 1.800 25 11 11 25Z" fill="${INK}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    ${path(lance[0])('M1.800 1.800 25 11 18 18Z')}${path(lance[1])('M1.800 1.800 18 18 11 25Z')}
    <path d="${heptagon(25)}" fill="${INK}" stroke="${INK}" stroke-width="2.600" stroke-linejoin="round"/>
    <path d="${heptagon(25)}" fill="${go ? '#ffd84a' : '#5a1512'}"/>
    <g clip-path="url(#c)">
      ${path('#a81d12')('M8 8H66V66H8Z')}${path('#c93418')('M8 20 30 8 26 34 8 44Z')}${path('#8c3b16')('M44 8H66V66H48Z')}${path('#6f130f')('M8 44 22 38 24 66H8Z')}${path('#b4541d')('M56 24 66 20V40L57 42Z')}
      ${path('#c98a1c')('M37 11 24 15 18.500 27 17.500 40 19 49 26 53H49L55 49 56.500 38 54.500 25 49 15Z')}
      ${path('#1d1518')('M12 66 17 55 29 51 45 51 57 54 63 66Z')}
      ${path('#f7efe4')('M27 52 32 49H42L47 52 43 66H31Z')}${path('#cfc0b4')('M27 52 32 49 36 56 31 60ZM47 52 42 49 37.500 56 43 60Z')}
      ${path('#e9b691')('M32 46H42V51L37 55.500 32 51Z')}${path('#5a2a1f')('M34.500 54.500H40L39 58 41 66H33L35.500 58Z')}
      ${path('#ffe3cb')('M25.500 22H49L49.500 38 46 46 37 52.500 29 46.500 25.200 38Z')}${path('#f3bf9d')('M25.500 22H49L49.300 31 44 27 38 35 34 28 25.300 32Z')}
      ${eye(30.300, 1)}${eye(44, -1)}
      <path d="M33 43.300Q37.300 46 41.600 43" fill="none" stroke="#8d3a2c" stroke-width="1.300" stroke-linecap="round"/>
      ${path('#f9a98c')('M26.500 38.500H30L29.500 40.300H27ZM45.500 38.500H49L48.500 40.300H46Z')}
      ${path('#f7c62f')('M37 11 24 15 18.500 27 17.500 40 19.500 50 22.500 45 24 51 26.500 45 25.500 36 27 29 30 26 30.500 29.500 34.500 23 35.500 30 38.800 38 39.500 30 40.500 24 45 30.500 45.500 27 48 31 49.200 40 48 47 51 51 52 45 55 48 56.500 38 54.500 25 49 15Z')}
      ${path('#ffe67a')('M36 12 26 16 21 26 20 35 23.500 27 32 18ZM39 13 47 17 52 26 53 34 49 26 41 19Z')}
      ${path('#dc9d22')('M36.500 14 34.500 23 37 30 38.800 38 38.300 28 37.500 21ZM17.500 40 19.500 50 21 42 20 35ZM56.500 38 55 48 53 41 54.500 33Z')}
    </g>
  </svg>`;
}
