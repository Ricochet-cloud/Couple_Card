// ★ 이 파일 하나만 고치면 게임의 글자·그림·난이도가 바뀌어요. (코드는 안 건드려도 돼요)
//   그림은 assets 폴더에 아래 이름 그대로 넣으면 돼요. 파일이 없으면 대신 글자(fallback)가 나와요.
//   그림을 바꾼 뒤에는 휴대폰에서 이벤트를 한 번 더 열어야 새 그림이 보일 수 있어요.

export default {
  // 상대 캐릭터
  opponent: {
    name: '아카자',                   // 말풍선 위에 나오는 이름
    image: 'opponent.png',          // assets/opponent.png (세로로 긴 그림 추천, 배경 투명 PNG)
    fallback: '🎭',                 // 그림이 없을 때 대신 보여줄 글자
  },

  // 배경 그림 (assets/background.jpg). 없으면 기본 색 배경이에요
  background: 'background.jpg',

  // 커맨드 (버튼). 위에서부터 순서대로 쓰여요. 난이도의 commandCount 만큼 앞에서부터 사용해요
  //   image    : assets 폴더의 그림 (정사각형 추천). 없으면 fallback 글자가 나와요
  //   color    : 버튼 색
  //   label    : 버튼 이름 (화면 읽기용)
  commands: [
    { image: 'cmd-1.png', fallback: '⬆', label: '위',    color: '#e74c3c' },
    { image: 'cmd-2.png', fallback: '➡', label: '오른쪽', color: '#3498db' },
    { image: 'cmd-3.png', fallback: '⬇', label: '아래',   color: '#2ecc71' },
    { image: 'cmd-4.png', fallback: '⬅', label: '왼쪽',   color: '#f1c40f' },
    { image: 'cmd-5.png', fallback: '★', label: '별',     color: '#9b59b6' },
    { image: 'cmd-6.png', fallback: '♥', label: '하트',   color: '#ff7eb6' },
  ],

  // 난이도 (이름은 js/event-config.js 의 levels key 와 같아야 해요)
  //   startLength  : 첫 라운드 커맨드 개수
  //   goal         : 이 개수까지 따라 하면 클리어
  //   commandCount : 쓸 커맨드 종류 수 (위 commands 앞에서부터, 2~6)
  //   showMs       : 상대가 커맨드 하나를 보여주는 시간 (짧을수록 어려워요)
  //   lives        : 틀려도 되는 횟수
  //   lightButtons : 상대가 보여줄 때 아래 버튼도 같이 반짝일지 (false 면 말풍선만 보고 외워야 해요)
  levels: {
    EASY:   { startLength: 3, goal: 6,  commandCount: 4, showMs: 750, lives: 3, lightButtons: true },
    NORMAL: { startLength: 3, goal: 8,  commandCount: 4, showMs: 550, lives: 3, lightButtons: false },
    HARD:   { startLength: 4, goal: 10, commandCount: 6, showMs: 450, lives: 2, lightButtons: false },
  },

  // 효과음 (커맨드마다 다른 음, true/false)
  sound: true,

  // 상대 대사. 여러 개 적으면 그중 하나가 무작위로 나와요
  lines: {
    intro:   ['내가 하는 걸 잘 보고 똑같이 따라 해 봐!'],
    watch:   ['잘 봐!', '이번엔 더 길어!', '집중해!'],
    yourTurn:['자, 네 차례야!', '따라 해 봐!'],
    correct: ['좋아!', '제법인데?', '오, 다 기억했네!'],
    wrong:   ['땡! 다시 보여줄게', '아깝다! 한 번 더'],
    clear:   ['완벽해! 내가 졌어'],
    fail:    ['아쉽다~ 다시 도전해!'],
  },
};
