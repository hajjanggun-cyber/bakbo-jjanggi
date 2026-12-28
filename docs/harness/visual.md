# 9단계 화면 비교

[화면 보호 기준](../design.md)과 [기존 검사](../README.md)를 함께 사용한다. [검사 프로그램](../../tests/browser/visual.py)은 127.0.0.1 서버와 [모의 제001문](../../tests/browser/bakbo_fixture.py)을 사용한다. 실제 문제, 관리자 비밀번호, 사진, 저장 폴더는 필요 없다. 외부 요청은 차단하며 지정된 Pretendard 요청에는 로컬 글꼴을 제공한다.

## 검사 범위

| 구분 | 수 | 비교 대상 |
|---|---:|---|
| 놓아보기 | 2 | 1440×1000 및 390×844의 판, 상단, 버튼 |
| 매니저·스캐너 | 2 | 문제를 연 매니저와 사진 선택 전 스캐너의 1440×1000 첫 화면 |
| 촬영 | 2 | 롱폼 1920×1080과 숏폼 1080×1920의 실제 판 포함 촬영 영역 |
| 썸네일 | 2 | 양쪽 원본 캔버스 |
| 롱폼 소재 | 9 | 5·10·15·20초 첫 프레임, 힌트 2장, 해설, 정답, 마무리 |
| 숏폼 소재 | 5 | 기본 5초 첫 프레임, 힌트 2장, 정답, 마무리 |

매니저의 고정댓글 주소는 실제 로컬 서버 주소와 경로가 정확한지 먼저 검사한다. 캡처하는 동안에만 임시 서버 포트 숫자를 12345로 통일한 뒤 복원한다. 입력란을 가리거나 비교에서 제외하지 않는다.

## 준비와 실행

저장소 루트에서 Python 3.11 이상, Playwright, Pillow, Chromium을 사용한다. 필요하면 CHROMIUM에 실행 파일 경로를 지정한다. 영상 검사에는 FFmpeg와 ffprobe가 필요하다. 아래는 Bash 예시다. 같은 환경에서 비교하고 출력마다 새 디렉터리를 쓴다.

```sh
work=$(mktemp -d)
npm install --prefix "$work" --ignore-scripts --no-audit --no-fund pretendard@1.3.9
font="$work/node_modules/pretendard/dist/web/static/woff2/Pretendard-Bold.woff2"
python -B tests/browser/test_visual.py
python -B tests/browser/visual.py --font "$font" --candidate --out "$work/candidate"
python -B tests/browser/visual.py --font "$font" --reference "$work/candidate" --out "$work/repeat" --movie
```

마지막 명령은 재현성 확인용이다. 변경 전후 검사는 승인된 원본 PNG 22개와 manifest.json이 있는 보관 경로를 --reference에 지정한다. 검토용 후보 생성 시 사용한 Git 커밋과 제품 소스의 미커밋 변경 여부를 확인한다. 승인 전에는 기준으로 채택하지 않는다. 승인된 원본은 별도 보존하며 검사 실패를 이유로 교체하지 않는다. 임시 디렉터리는 영구 보관 장소로 사용하지 않는다.

## 결과 읽기

- manifest.json에 Git HEAD, Chromium 버전, 한국어·기호 렌더링 표본 해시, 글꼴 해시, 문제 조건, 화면 크기와 PNG 해시를 기록한다. 환경이 다르면 같은 조건에서 다시 검사한다.
- 크기나 RGB 값이 한 픽셀이라도 달라지면 실패한다. changes.json의 box는 왼쪽·위부터 오른쪽·아래 직전까지이며 pixels는 변경 픽셀 수다. 같은 크기의 변경 화면은 흰색으로 차이를 표시한 -diff.png도 저장한다.
- --movie는 실제 10초 다운로드의 무음 H.264 1920×1080, 30fps, 300프레임을 확인한다. 0·150·299번 프레임의 안내판을 추출하고 미리보기와 비교한다. 손실 압축을 고려해 세 줄 각각의 채널별 평균 절대 오차가 12 미만이어야 한다. 이 허용치는 PNG 비교에는 적용하지 않는다.
- 로컬 글꼴 검사로 운영 CDN의 응답, 실제 Windows·모바일·OBS 출력까지 확인할 수는 없다. [편집 소재 검사](media.md)와 실제 기기 확인을 병행한다.
