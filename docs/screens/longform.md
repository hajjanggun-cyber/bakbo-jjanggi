# 롱폼 촬영 · /longform

[촬영 화면](../../public/longform.html) · [기존 주소](../../public/studio.html) · [공통 판](../../public/game.js)

- /studio에서 /longform으로 이동할 때 쿼리와 해시를 유지한다. 번호로 직접 열면 공개 데이터만 사용한다. 매니저에서 전달한 힌트는 녹화 영역 밖에서 확인한다.
- OBS 기준 1920×1080 중앙 장기판, 왼쪽 제목·문제 번호·별점, 오른쪽 실제 궁과 선수·승리 및 빅장 설정을 유지한다. long-header.js의 1920×1080 좌표를 편집 재료와 공유한다. H로 조작부를 숨겨도 프레임 크기와 위치를 유지한다. 촬영 화면의 왼쪽 원형 배지는 해설 기본/정답 전환(J 또는 조작부 버튼)이며 숨겨진 조작부와 독립적이다.
- 10초 고정댓글 안내판은 [웹 편집 소재](media.md)에서 합성한다. 촬영 화면에 중복 추가하지 않는다.
- [Python 편집기](../../templates/longform/render.py)는 원본에서 판과 옆면을 추출하고 음성을 편집한다. 1920×1080 입력과 오디오 트랙, 설정의 추출 시각·클립 길이를 먼저 확인한다.

[제작 검사](../../tests/browser/media.py)와 [풀이 검사](../../tests/regression/play.test.mjs)를 확인한다. OBS 실녹화와 Python 렌더링은 별도 검증한다. 분할 ZIP을 바꾸면 [무결성 검사](../../tests/regression/archive.test.mjs)를 실행한다.
