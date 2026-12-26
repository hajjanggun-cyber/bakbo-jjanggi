# 서비스 구조와 변경 영향

## 요청 경로

두 서비스가 같은 정적 파일 폴더와 D1 바인딩 `DB`를 사용한다. 배포 대상은 각각 확인한다.

| 서비스 | 설정과 진입점 | 처리 범위 |
|---|---|---|
| bakbo-jjanggi | [루트 설정](../wrangler.jsonc), [공개 Worker](../public-worker.mjs), 2026-10-01 | /admin, /admin/, /admin.html을 관리 주소로 302 이동. 공개 문제 GET만 DB와 함께 위임하고 관리 API는 차단 |
| bakbo-manager | [관리 설정](../managed/wrangler.jsonc), [관리 Worker](../worker.mjs), 2026-01-01 | /api/* 우선 처리. 공개 문제 조회, 관리 인증·목록·저장, 기존 D1 사용 |

공통 D1 이름은 `janggi-bakbo-db`다. ADMIN_KEY는 8자 이상이며 관리 Worker Secret에만 둔다. compatibility_date 차이를 이유로 임의 통일하지 않는다. [정적 헤더](../public/_headers)와 Worker 응답은 따로 확인한다. 외부 WAF나 배포 성공 여부는 저장소에서 단정하지 않는다.

## 한 문제의 흐름

1. [스캐너](screens/scanner.md)가 사진을 판독한다. 사용자가 원본과 대조한 뒤 코드 또는 전체 FEN을 [매니저](screens/manager.md)에 전달한다. 분석기는 웹앱 밖에서 사용한다.
2. [편집 로직](../public/editor.js)이 현재 배치와 힌트를 관리한다. 저장은 [서버 검증](../verify.mjs)과 [저장 계약](data-contract.md)을 거친다. 미저장 편집은 브라우저의 현재 상태다.
3. 공개 주소는 번호로 조회한다. [초기 설정](../public/setup.js)과 [불러오기](../public/boot.js)는 임시 배치, 예전 링크, 자유 놓기와 번호 조회를 구분한다. [조작부](../public/controls.js)와 [게임](../public/game.js)은 여러 화면이 공유한다.
4. 촬영 링크는 필요한 현재 값을 URL의 # 뒤에 담는다. 썸네일과 편집기는 새 창의 sessionStorage에 전달된 시점의 자료를 읽는다. 썸네일·편집기를 직접 열어도 매니저 데이터가 자동으로 생기지 않는다.
5. [숏폼](screens/shortform.md)은 배치 해석 코드를 내장하고 풀이에는 내부 판을 사용한다. 공통 코드 변경 시 독립 HTML과 설정 JSON까지 비교한다. [Python 템플릿](screens/media.md)은 웹 인코더와 별개다.

## 변경 시 확인

공유 스크립트의 참조 버전, HTML 캐시, Worker에서 불러오는 모듈, 기존 열린 창을 구분한다. 인증·DB 변경은 두 서비스의 허용 경로와 응답을 함께 확인한다. [배포와 복구](../managed/README.md)는 별도 승인 범위에서 진행한다.
