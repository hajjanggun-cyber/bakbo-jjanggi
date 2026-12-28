# 작업별 문서와 검사

[개발 지침](../AGENTS.md) → [현재 상태](project-status.md) → 아래 해당 행 순서로 읽는다. 승인된 요구, 실제 구현, 확인하지 못한 사항은 구분한다. 공통 규격은 한 곳에 두고 화면 문서는 예외와 전달 경로만 관리한다.

## 어디를 확인할까

먼저 [작업 규모별 로컬 검사 원칙](harness/automation.md#작업-규모별-로컬-검사-원칙)으로 등급을 정한다. 아래 표는 해당 등급에서 필요한 검사와 문서를 찾기 위한 지도이며, 모든 검사 명령을 매번 실행하라는 뜻이 아니다.

검사명은 [회귀 검사 폴더](../tests/regression)의 파일명에서 `.test.mjs`를 뺀 것이다. 예를 들어 `node --test tests/regression/play.test.mjs`로 한 파일만 실행할 수 있다.

| 변경 범위 | 문서 | 우선 검사 | 추가 확인 |
|---|---|---|---|
| Worker·관리자 인증·저장 | [구조](architecture.md), [데이터](data-contract.md) | npm test, contracts, storage, runtime, hints, production-updates | 두 Worker, 비공개·충돌·공개 필드 |
| 사진·배치·방향 | [스캐너](screens/scanner.md) | scanner, storage, contracts, fen-compat | 원본 대조·회전·양 진영 |
| 문제 관리·힌트 | [매니저](screens/manager.md) | hints, thumbnail, runtime, storage | media.py 양쪽 형식 |
| 규칙·복기·음성 | [규칙](rules.md), [풀이](screens/play.md) | play, runtime | viewer.py, 롱폼과 숏폼 풀이 |
| 촬영·독립 HTML | [롱폼](screens/longform.md), [숏폼](screens/shortform.md) | play, hints, runtime, fen-compat | media.py, OBS·설정 JSON |
| 표지·폴더 | [썸네일](screens/thumbnail.md) | thumbnail, zip-folder | media.py, 실제 출력 크기 |
| 영상·ZIP | [영상편집](screens/media.md), [소재 상세](harness/media.md) | media, zip-folder, hints | media.py, 10초 안내판 별도 확인 |
| Python 편집기 | [롱폼 패키지](../templates/longform/README.md), [숏폼 패키지](../templates/shortform/README.md) | archive | 합성 입력으로 두 렌더러 확인 |
| 시각 회귀 | [22개 화면·10초 영상](harness/visual.md) | test_visual.py, visual.py | 승인된 원본과 같은 환경에서 비교 |
| 화면 공통·정적 자산 | [디자인](design.md), [보호 자산](protected-assets.md) | board-render, fen-compat, runtime 및 소비 화면 검사 | 승인 화면과 비교 |

## 실행과 판정

[자동 검사와 로컬 훅](harness/automation.md)에서 GitHub Actions의 세 검사와 로컬 실행 방법을 확인한다.

저장소 루트에서 [기본 환경](../README.md)을 준비한다. 브라우저 검사는 Python 3.11 이상, Playwright, Chromium을 사용한다. 영상 확인에는 ffprobe, Python 편집에는 FFmpeg와 각 템플릿의 requirements.txt가 필요하다. Playwright 기본 Chromium 대신 별도 실행 파일을 쓰면 환경변수 CHROMIUM에 실제 경로를 지정한다.

```sh
npm test
node --test tests/regression/*.test.mjs
python tests/browser/viewer.py
python tests/browser/media.py
```

- [기본 검사](../managed/check.mjs)와 전체 회귀는 별도 명령이다. 특정 파일 검사는 전체 집계에 다시 더하지 않는다. 통과·실패·건너뜀과 환경 오류를 구분한다.
- [풀이 검사](../tests/browser/viewer.py)는 Chromium 화면 크기 모의 검사다. [제작 검사](../tests/browser/media.py)는 로컬 서버·모의 API·격리된 폴더를 쓴다. 실제 Windows 권한, 휴대폰, 운영 CDN은 별도 확인한다.
- 문서만 바꿀 때는 상대 링크, 파일 경로, 소스와의 일치, 변경 범위와 공백을 검토한다. 새 문서는 일반 git diff에 빠질 수 있으므로 미추적 목록도 확인한다.

## 과거 기록

[보호 기준](harness/baseline.md) · [최초 파일 목록](harness/manifest.json) · [오류 목록](harness/review.md) · [2단계](harness/stage2.md) · [3단계](harness/stage3.md) · [4단계](harness/stage4.md) · [5단계](harness/stage5.md)

단계 기록의 당시 실패 수는 보존한다. 현재 결과와 보류 사항은 [현재 상태](project-status.md)에만 갱신한다.

## 새 대화 시작 문구

```text
https://github.com/hajjanggun-cyber/bakbo-jjanggi 최신 main에서 AGENTS.md와 docs/project-status.md를 읽어.
승인 범위를 지키고 작업 규모별 검사 원칙에 따라 필요한 최소 검사만 실시해.
이번 작업은 [작업 내용과 허용 범위]야.
```

GitHub에 아직 올리지 않은 작업은 해당 로컬 사본이나 변경 내역을 함께 지정한다. 저장소 접근이 없는 대화에서는 최신 상태를 확인한 것으로 가정하지 않는다.
