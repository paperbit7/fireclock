// 도시 사전. 전부 직접 쓴 요약이며 게임 안의 문장은 옮기지 않았다.
// q는 '웹에서 더 찾기'를 눌렀을 때 쓰는 검색어.

export const SINNERS = [
  { hour: 1, no: 1, name: '이상', color: '#d4dfe8' },
  { hour: 2, no: 2, name: '파우스트', color: '#ffbfb4' },
  { hour: 3, no: 3, name: '돈키호테', color: '#ffef23' },
  { hour: 4, no: 4, name: '료슈', color: '#cf0000' },
  { hour: 5, no: 5, name: '뫼르소', color: '#293b95' },
  { hour: 6, no: 6, name: '홍루', color: '#5bffde' },
  { hour: 7, no: 7, name: '히스클리프', color: '#4e3076' },
  { hour: 8, no: 8, name: '이스마엘', color: '#ff9500' },
  { hour: 9, no: 9, name: '로쟈', color: '#820000' },
  { hour: 10, no: 11, name: '싱클레어', color: '#8b9c15' },
  { hour: 11, no: 12, name: '오티스', color: '#325339' },
  { hour: 12, no: 13, name: '그레고르', color: '#69350b' },
];

const sinner = (name, no, from, text, alias) => ({
  name, kind: `수감자 ${no}번`, text: `${text} 원전은 ${from}.`, alias, color: SINNERS.find((s) => s.name === name)?.color,
});

export const CODEX = [
  sinner('이상', 1, '이상의 단편 ‘날개’', '말수가 적고 예스러운 말투를 쓰는 수감자. 한때 날개의 연구원이었다.', ['yi sang', 'yisang']),
  sinner('파우스트', 2, '괴테의 ‘파우스트’', '스스로를 천재라 말하는 수감자. 림버스 컴퍼니의 버스 메피스토펠레스를 만들었다.', ['faust']),
  sinner('돈키호테', 3, '세르반테스의 ‘돈키호테’', '해결사를 동경하고 정의를 외치는 수감자. 언제나 목소리가 크다.', ['don quixote', '돈 키호테']),
  sinner('료슈', 4, '아쿠타가와 류노스케의 ‘지옥변’', '말을 줄여서 내뱉는 버릇이 있는 수감자. 칼과 담배, 그리고 예술을 고집한다.', ['ryoshu']),
  sinner('뫼르소', 5, '알베르 카뮈의 ‘이방인’', '지시받은 일을 표정 없이 해내는 수감자. 관리자의 명령을 글자 그대로 따른다.', ['meursault']),
  sinner('홍루', 6, '조설근의 ‘홍루몽’', '부유한 집안에서 자란 수감자. 웃는 얼굴로 세상 물정 모르는 말을 한다.', ['hong lu', 'honglu']),
  sinner('히스클리프', 7, '에밀리 브론테의 ‘폭풍의 언덕’', '성질이 급하고 주먹이 먼저 나가는 수감자. 방망이를 든다.', ['heathcliff', '히스']),
  sinner('이스마엘', 8, '허먼 멜빌의 ‘모비 딕’', '이치를 따지는 수감자. 해결사로 배를 탄 적이 있다.', ['ishmael']),
  sinner('로쟈', 9, '도스토옙스키의 ‘죄와 벌’', '넉살 좋고 먹는 것과 돈을 좋아하는 수감자. 본래 이름은 로지온이다.', ['rodion', 'rodya', '로지온']),
  sinner('싱클레어', 11, '헤르만 헤세의 ‘데미안’', '겁이 많고 쉽게 흔들리는 어린 수감자. 자기 몸보다 큰 도끼창을 쓴다.', ['sinclair']),
  sinner('오티스', 12, '호메로스의 ‘오디세이아’', '연기전쟁을 겪은 군인 출신 수감자. 관리자에게 유난히 깍듯하다.', ['outis']),
  sinner('그레고르', 13, '프란츠 카프카의 ‘변신’', '벌레의 팔을 단 수감자. 연기전쟁 때 옛 G사의 병사였다.', ['gregor']),

  { name: '단테', kind: '관리자 10번', color: '#b01c37', alias: ['dante', '관리자'], text: '머리 대신 불타는 시계를 단 림버스 컴퍼니의 관리자. 말은 째깍거리는 소리로 나오고 수감자들만 알아듣는다. 원전은 단테 알리기에리의 ‘신곡’. 이 앱의 시계도 여기서 가져온 생각이다.' },
  { name: '베르길리우스', kind: '길잡이', alias: ['vergilius', '붉은 시선', '버질'], text: '‘붉은 시선’이라는 이름을 받은 특색 해결사. 림버스 컴퍼니 버스 팀의 길잡이로 동행한다.' },
  { name: '카론', kind: '운전사', alias: ['charon', '부릉부릉'], text: '메피스토펠레스를 모는 운전사. 엉뚱한 말을 툭툭 던진다.' },
  { name: '메피스토펠레스', kind: '버스', alias: ['mephistopheles', '메피', '버스'], text: '수감자들이 타고 다니는 버스이자 이동 기지. 파우스트가 만들고 카론이 몬다.' },

  { name: '림버스 컴퍼니', kind: '회사 · 게임', alias: ['limbus company', 'limbus', '림버스', 'lcb'], text: '황금가지를 모으기 위해 수감자 열두 명과 관리자를 태우고 버스를 굴리는 회사. ProjectMoon이 2023년 2월에 낸 게임의 제목이기도 하다.' },
  { name: '로보토미 코퍼레이션', kind: '날개 · 게임', alias: ['lobotomy corporation', 'l사', '로보토미'], text: '환상체에서 에너지를 뽑아 공급하던 L사. 지금은 무너진 날개이며, 땅속에 남은 지부에서 황금가지가 발견된다. ProjectMoon의 첫 게임 제목이기도 하다.' },
  { name: '라이브러리 오브 루이나', kind: '게임', alias: ['library of ruina', '라오루', '도서관', '루이나'], text: '로보토미 코퍼레이션이 무너진 자리에 생긴 도서관이 무대인 두 번째 게임. 손님을 초대해 이기면 책이 남는다.' },
  { name: 'ProjectMoon', kind: '개발사', alias: ['project moon', '프로젝트문', '프로젝트 문', '프문', 'pm'], text: '로보토미 코퍼레이션, 라이브러리 오브 루이나, 림버스 컴퍼니를 만든 한국 게임 회사. 세 작품이 ‘도시’라는 하나의 세계를 나눠 쓴다.' },

  { name: '황금가지', kind: '목표', color: '#eab04a', alias: ['golden bough', '가지'], text: '금빛을 내는 가지 모양의 물건. 옛 로보토미 코퍼레이션 지부의 땅속에 흩어져 있고, 가까이 간 수감자의 기억과 공명한다.' },
  { name: '도시', kind: '장소', alias: ['the city', 'city'], text: '모든 이야기의 무대. 스물여섯 개 구역으로 나뉘고 구역마다 하나의 날개가 맡는다. 구역마다 문화도 금기도 다르다.' },
  { name: '날개', kind: '세력', alias: ['wing', 'wings', '세계의 날개'], text: '도시를 떠받치는 스물여섯 개의 거대 기업. 저마다 물리 법칙을 비웃는 기술인 특이점을 쥐고 있다.' },
  { name: '둥지', kind: '장소', alias: ['nest'], text: '날개가 직접 돌보는 구역 안쪽. 바깥보다 안전하지만 그 날개의 규칙을 따라야 한다.' },
  { name: '뒷골목', kind: '장소', alias: ['backstreets'], text: '둥지 바깥의 거리. 날개가 거의 돌보지 않아 조직과 해결사가 질서를 대신한다.' },
  { name: '외곽', kind: '장소', alias: ['outskirts'], text: '도시 경계 바깥의 땅. 도시 안으로 들어오려는 사람들이 산다.' },
  { name: '머리', kind: '세력 · A사', alias: ['the head', 'a사', 'a corp'], text: '날개들 위에 선 도시의 지배자. A사를 맡고, 특이점 특허를 관리하며 조율자를 보낸다.' },
  { name: '눈', kind: '세력 · B사', alias: ['the eye', 'b사', 'b corp'], text: '도시를 감시하는 지배자의 한 축. B사를 맡아 날개들의 특이점과 세금을 살핀다.' },
  { name: '발톱', kind: '세력 · C사', alias: ['the claw', 'claw', 'c사', 'c corp'], text: '머리의 뜻을 힘으로 집행하는 축. C사를 맡고, 같은 이름의 집행자를 보내 위협을 지운다.' },
  { name: '조율자', kind: '직책', alias: ['arbiter'], text: '머리를 대신해 움직이는 A사의 요원. 도시의 금기를 어긴 자 앞에 나타난다.' },
  { name: '특이점', kind: '기술', alias: ['singularity'], text: '날개마다 하나 이상 가진, 물리 법칙을 벗어난 기술. 특허로 등록되며 날개가 무너지면 다른 곳에서 사 갈 수 있다.' },

  { name: '해결사', kind: '직업', alias: ['fixer', 'fixers', '픽서'], text: '의뢰를 받고 일하는 도시의 청부업자. 호위부터 암살, 정보 거래까지 맡는다. 9급에서 시작해 1급까지 오른다.' },
  { name: '특색', kind: '칭호', alias: ['color fixer', '특색 해결사', '색채'], text: '1급을 넘어선 해결사에게 주어지는 색의 칭호. ‘붉은 시선’ 베르길리우스가 그중 하나다.' },
  { name: '협회', kind: '세력', alias: ['association', '하나 협회', 'hana'], text: '해결사 사무소를 묶는 상위 조직. 하나 협회가 해결사의 등급을 매긴다.' },
  { name: '손가락', kind: '세력', alias: ['fingers', '엄지', '검지', '중지', '약지', '소지', '다섯 손가락'], text: '뒷골목을 나눠 쥔 가장 큰 조직들. 엄지, 검지, 중지, 약지, 소지로 불린다.' },
  { name: '청소부', kind: '존재', alias: ['sweeper', 'sweepers'], text: '밤의 뒷골목을 훑고 지나가며 남아 있는 것을 모조리 치우는 무리.' },

  { name: '환상체', kind: '존재', alias: ['abnormality', 'abnormalities'], text: '사람의 마음에서 비롯된 존재. 죽지 않으며, 제압하면 알 모양의 핵으로 돌아갔다가 다시 깨어난다.' },
  { name: '위험 등급', kind: '분류', alias: ['zayin', 'teth', 'he', 'waw', 'aleph', '자인', '테트', '헤', '바브', '알레프'], text: '환상체를 다루기 어려운 정도로 나눈 등급. ZAYIN, TETH, HE, WAW, ALEPH 순으로 높아진다.' },
  { name: 'E.G.O', kind: '장비', alias: ['ego', '에고'], text: '마음에서 끌어낸 무기와 갑옷. 환상체에서 추출해 빌려 쓰는 것과 스스로 발현하는 것이 있다. 수감자는 앞의 것을 쓴다.' },
  { name: '인격', kind: '시스템', alias: ['identity', '거울 세계'], text: '다른 가능성의 세계에 있는 자신을 거울로 비춰 덧입는 것. 수감자마다 여러 인격을 바꿔 쓸 수 있다.' },
  { name: '뒤틀림', kind: '현상', alias: ['distortion', '뒤틀림 현상'], text: '감정에 삼켜진 사람이 괴물 같은 모습으로 변하는 현상. 백야와 흑주 뒤로 도시 곳곳에서 늘었다.' },
  { name: '백야와 흑주', kind: '사건', alias: ['white nights and dark days', '백야', '흑주', '백야흑주'], text: '로보토미 코퍼레이션이 무너지며 도시에 빛이 쏟아지고, 이어서 어둠이 내린 사건. 뒤틀림이 번지는 계기가 됐다.' },
  { name: '연기전쟁', kind: '사건', alias: ['smoke war', '연기 전쟁'], text: '옛 L사를 무너뜨린 날개들의 전쟁. 그 자리를 로보토미 코퍼레이션이 이어받았다. 그레고르와 오티스가 이 전쟁을 겪었다.' },
  { name: '거울 던전', kind: '콘텐츠', alias: ['mirror dungeon', '거던', '거울던전'], text: '들어갈 때마다 길이 바뀌는 반복 던전. 층을 오르며 E.G.O 기프트를 모으고 끝에서 보상을 받는다.' },
  { name: '엔케팔린', kind: '자원', alias: ['enkephalin', '엔케', '모듈'], text: '환상체에서 뽑아낸 에너지. 게임에서는 던전에 들어가거나 보상을 받을 때 쓴다.' },
  { name: '죄악 속성', kind: '시스템', alias: ['sin affinity', '분노', '색욕', '나태', '탐식', '우울', '오만', '질투', '죄악'], text: '스킬에 붙는 일곱 속성. 분노, 색욕, 나태, 탐식, 우울, 오만, 질투로 나뉜다. 이 앱의 검색 엔진 색이 여기서 왔다.' },

  { name: 'K사', kind: '날개', alias: ['k corp', '케이사'], text: '11구를 맡은 날개. 상처를 빠르게 되돌리는 초록빛 물질을 특이점으로 가졌다.' },
  { name: 'N사', kind: '날개', alias: ['n corp', '엔사', '쥐는 자', '못과 망치'], text: '금기를 정하고 금기 사냥꾼을 보내는 날개. 의체를 이단으로 여기는 심문관 조직이 여기에 속한다.' },
  { name: 'R사', kind: '날개', alias: ['r corp', '알사', '토끼팀'], text: '도시에서 손꼽히는 전투원을 빌려주는 군사 기업. 특이점의 정체는 복제 기술이다.' },
  { name: 'T사', kind: '날개', alias: ['t corp', '티사', 'timetrack'], text: '시간을 빠르게도 느리게도 하는 날개. 모은 시간을 사고판다.' },
  { name: 'W사', kind: '날개', alias: ['w corp', '더블유사', '워프열차', 'warp'], text: '순식간에 목적지에 닿는 워프열차로 알려진 날개. 겉으로 내세운 순간이동 말고도 숨긴 기술이 있다.' },
  { name: 'J사', kind: '날개', alias: ['j corp', '제이사'], text: '도박의 둥지로 불리는 곳을 맡은 날개. 소망과 자물쇠를 다루는 특이점을 가졌다.' },
  { name: 'U사', kind: '날개', alias: ['u corp', '유사', '대호수'], text: '대호수에 자리한 날개. 공명하는 소리굽쇠 기술로 거대한 배를 띄운다.' },
  { name: 'S사', kind: '날개', alias: ['s corp', '에스사', '살피뼈'], text: '농업과 산업을 맡은 날개. 살, 피, 뼈를 이어 붙인 이름을 쓴다.' },
];

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

export const squash = (s) => s.toLowerCase().normalize('NFC').replace(/[\s.\-_'’‘·]/g, '');

export function initials(s) {
  return [...s].map((ch) => {
    const code = ch.charCodeAt(0) - 0xac00;
    return code >= 0 && code <= 11171 ? CHO[Math.floor(code / 588)] : ch;
  }).join('');
}

const INDEX = CODEX.map((entry) => {
  const names = [entry.name, ...(entry.alias ?? [])].map(squash);
  return { entry, names, cho: initials(names[0]) };
});

export function searchCodex(raw, limit = 4) {
  const q = squash(raw);
  if (!q) return [];
  const choOnly = [...q].every((ch) => CHO.includes(ch));
  if (choOnly && q.length < 2) return [];
  const scored = [];
  for (const { entry, names, cho } of INDEX) {
    let score = 0;
    if (choOnly) {
      score = cho === q ? 60 : cho.startsWith(q) ? 40 : 0;
    } else {
      names.forEach((name, i) => {
        const own = i === 0 ? 10 : 0;
        if (name === q) score = Math.max(score, 90 + own);
        else if (name.startsWith(q)) score = Math.max(score, 60 + own);
        else if (q.length >= 2 && name.length >= 2 && (name.includes(q) || (name.length >= 3 && q.includes(name)))) score = Math.max(score, 30 + own);
      });
    }
    if (score) scored.push({ entry, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.entry);
}

/* 날마다 바뀌는 항목. 17은 항목 수와 서로소라 이어지는 날과 순번에 같은 것이 겹치지 않는다. */
export function entriesOfDay(count, date = new Date()) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return Array.from({ length: count }, (_, i) => CODEX[((day + i) * 17) % CODEX.length]);
}
