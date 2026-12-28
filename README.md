# 박보장기 놀이터

사진에서 장기 배치를 읽고 문제를 관리하며 시청자 풀이와 영상 제작을 지원합니다.

## 문제 한 편을 만드는 순서

1. [스캐너](https://bakbo-manager.hajjanggun.workers.dev/scanner)에서 사진을 불러와 원본과 대조합니다. 기물·선수·승리·빅장을 확인하고 **선택 완료** 후 배치코드 또는 설정을 포함한 FEN을 복사합니다.
2. [매니저](https://bakbo-manager.hajjanggun.workers.dev/admin)에서 새 문제를 열어 적용합니다. 분석 결과를 보고 난이도와 힌트를 입력합니다. 저장 전에 새 번호와 공개 여부를 확인합니다.
3. 촬영·썸네일·MP4/PNG 창은 매니저에서 엽니다. 기존 창은 이전 입력을 담고 있을 수 있으므로 변경 후 다시 엽니다.
4. 공개 저장을 마친 뒤 고정댓글 주소를 복사합니다. [제001문 형식 예시](https://bakbo-manager.hajjanggun.workers.dev/play?id=001)는 번호에 해당하는 공개 데이터가 있어야 열립니다. 촬영 주소와 임시 배치는 공유하지 않습니다.

[문제 관리와 복구](managed/README.md) · [개발 지침](AGENTS.md) · [최신 검증 상태](docs/project-status.md) · [화면별 명세 및 검사](docs/README.md)

## 로컬 확인

Node.js 24와 jsdom 26.1.0을 사용합니다. 새 사본에서 의존성이 없으면 저장소 루트에서 `npm ci --ignore-scripts`를 실행합니다. [자동 검사와 선택형 훅](docs/harness/automation.md)에서 브라우저와 시각 검사 환경을 확인할 수 있습니다.

```sh
npm test
node --test tests/regression/*.test.mjs
```

기본 검사는 메모리 SQLite와 모의 화면을 사용합니다. 브라우저 검사와 영상 출력 검증은 [검사 안내](docs/README.md)를 따릅니다. 운영 DB에 테스트 문제를 저장하지 않습니다.

## 운영 구조

[두 Worker](docs/architecture.md)는 같은 main과 D1을 사용합니다. 공개 Worker는 기존 주소를 유지하고 매니저 Worker가 인증과 저장을 담당합니다. Git 백업에는 D1 데이터가 포함되지 않습니다. 배포 전에 [운영 절차](managed/README.md)를 확인합니다.
