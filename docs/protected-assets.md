# 보호 자산과 영향 범위

[원본 자산](../public/assets)과 [기준 파일 목록](harness/manifest.json)을 구분한다. 목록은 최초 분석 시점의 기록이며 최신 파일을 과거 해시로 복구하는 용도가 아니다.

| 대상 | 관련 경로 | 보호할 내용 |
|---|---|---|
| 판과 기물 | public/assets/p.png, title-piece.png, han-king.png, cho-king.png, templates 양쪽의 pieces | 청자색 배경, 원본 비율·좌표·팔각형, 기존 그림자 없는 표현. 한은 붉은 漢, 초는 녹색 楚 |
| 사진 판독 | public/recognize.js, patterns.js, scanner.js | 인식 패턴·좌표와 원본 비교. 실제 개인 사진은 검사 자료로 커밋하지 않는다 |
| 음성 | public/assets의 check, reply, mate, bikjang, pass WAV와 -male 변형 | 기본 남성, 남녀 선택, 음성 gain 0.05. 장군·멍군·외통·빅장·한수쉼 구분, 2026-12-29 승인 기준 남녀 10개 목표 -18.94 LUFS(기존 남성 장군 +1.21dB) |
| 효과음 | place.wav, capture.wav | 착수·포획 gain 0.05. 시청자 무음에서 진행 중인 소리까지 중단 |
| 글꼴·배경 | cover.woff, mountains.webp, Noto 라이선스와 분할 글꼴, media.js의 Pretendard Bold | 글자 폭·간격·테두리·여백·라이선스를 유지하고 대체 글꼴 여부 확인 |
| 배포·다운로드 | public/vendor, zip-folder.js, templates/longform의 Join.cmd와 ZIP 분할본 | 기존 파일명·복원 경로·라이선스·무결성, OBS 독립 HTML과 설정 JSON |

소리 변경은 play, index, longform, shortboard의 data-call-gain과 data-effect-gain 및 game.js의 두 재생 경로를 함께 확인한다. 소스상 값과 실제 청취 결과를 구분한다. 공통 파일 교체 시 [검사표](README.md)를 따라 참조 버전과 출력물을 확인한다.
