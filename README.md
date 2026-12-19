# 박보장기

운영 소스는 main에서 관리합니다. 기존 댓글 주소를 보존하기 위해 두 Cloudflare Worker가 같은 코드를 배포합니다. 배포 대시보드에서 두 운영 브랜치를 모두 main으로 맞춘 뒤에는 한 번만 수정하고 푸시합니다.

| 서비스 | 루트 폴더 | 용도 |
| --- | --- | --- |
| janggi-bakbo | 저장소 루트 | 기존 댓글 주소, 공개 문제 조회, 관리 화면으로 이동 |
| bakbo-manager | managed | /admin, /play?id=003 등 기존 링크, D1 저장 및 공개 문제 조회 |

## 문제 운영

- 001과 002는 public/puzzles.js에 있는 고정 예시입니다. 기본은 001입니다. #free는 자유 놓기입니다.
- 003부터는 관리자 화면에서 등록합니다. 기존 D1의 bakbo_positions를 그대로 씁니다. 새 테이블이나 번호 재설정은 필요 없습니다. 등록, 수정, 공개 상태 변경에는 관리자의 인증이 필요합니다.
- /play?id=번호와 /?id=번호가 같은 공개 문제를 읽습니다. 비공개 또는 없는 번호는 /play에서 안내하고, 루트에서는 안내와 함께 기본 문제를 표시합니다.
- 장군 상태에서 쉬기는 금지됩니다. 자유 놓기에서는 쉬기를 숨깁니다. 복기 중 다른 수를 두거나 쉬면 이후 기록을 바꿉니다. 빅장과 반복 무승부는 별도 판정하지 않습니다.

## 공통 파일

- public/game.js는 기물 이동, 장군과 외통, 복기, 장기판 그리기와 소리를 처리합니다. public/controls.js는 공통 화면과 음성 파일 목록입니다.
- public/assets의 check, reply, mate WAV 파일은 장군, 멍군, 외통에 사용합니다. 남성 음성에는 -male이 붙습니다. 같은 이름으로 한 번 교체합니다.
- public/position.js는 배치 검사와 인코딩을 담당합니다. public/editor.js는 관리자 전용입니다. public에는 비밀번호나 비공개 문제를 넣지 않습니다.
- Node 24에서 npm install 후 npm test를 실행합니다. 테스트는 메모리 SQLite를 사용합니다. 운영 D1에 테스트 데이터를 쓰지 않습니다.
- 두 배포 설정은 저장소 루트에서 npx wrangler deploy --dry-run 과 npx wrangler deploy --dry-run --config managed/wrangler.jsonc 로 검사합니다.

## 배포와 복구

두 빌드의 배포 명령은 각 루트에서 npx wrangler deploy 입니다. 기존 DB 바인딩 DB를 유지합니다. ADMIN_KEY는 bakbo-manager의 Secret에만 둡니다. 자세한 절차는 managed/README.md에 있습니다.
배포 실패 시 각 Worker의 직전 정상 배포로 되돌립니다. 통합 직전 코드 기준은 backup/main-c0cdfbb 및 backup/admin-4ae2563 입니다. Git 백업에는 D1 데이터가 포함되지 않습니다. D1 복구는 별도의 데이터 백업으로 관리합니다.

| 진영 | 궁 | 차 | 마 | 상 | 사 | 포 | 병·졸 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 한 | g | r | h | E | A | C | p |
| 초 | k | R | m | e | a | c | s |
