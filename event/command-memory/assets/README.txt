이 폴더에 그림을 넣으면 게임에 바로 나와요. (코드 수정 필요 없음)

  opponent.png   상대 캐릭터 (세로로 긴 그림, 배경 투명 PNG 추천, 폭 600px 정도)
  background.jpg 배경 (세로 화면, 1080x1920 정도)
  cmd-1.png      커맨드 1 (빨강 버튼, 기본은 ⬆)   정사각형, 256x256 정도, 배경 투명 추천
  cmd-2.png      커맨드 2 (파랑, ➡)
  cmd-3.png      커맨드 3 (초록, ⬇)
  cmd-4.png      커맨드 4 (노랑, ⬅)
  cmd-5.png      커맨드 5 (보라, ★)  ← HARD 에서만 써요
  cmd-6.png      커맨드 6 (분홍, ♥)  ← HARD 에서만 써요

- 파일이 없으면 기본 글자(⬆ ➡ ...)와 기본 배경이 나와요. 필요한 것만 넣어도 돼요.
- 다른 이름이나 .webp 를 쓰고 싶으면 ../settings.js 에서 파일 이름만 바꿔요.
- 버튼 색, 상대 이름, 대사, 난이도도 ../settings.js 에서 바꿔요.
- 용량은 그림 한 장에 300KB 이하로 해 주세요. (휴대폰에서 빨리 떠요)

pip install pillow
cd $env:USERPROFILE\Downloads
python cut_icons.py "시트파일이름.png"
copy .\out\cmd-*.png C:\My_Project_Pri\Couple_card_calude\Couple_Card\event\command-memory\assets\
