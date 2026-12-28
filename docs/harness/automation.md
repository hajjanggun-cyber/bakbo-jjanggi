# 10단계 자동 검사

[워크플로](../../.github/workflows/harness.yml)는 main 대상 PR, main 푸시, 수동 실행에 [공통 실행 파일](../../tests/harness.sh)을 사용한다. 세 작업은 서로 독립적이다. 같은 이벤트와 브랜치에 새 실행이 시작되면 이전 실행을 취소한다. 저장소 내용 읽기 권한만 사용하며 배포나 운영 D1 접근은 수행하지 않는다.

| 작업 | 검사 | 성공 범위 |
|---|---|---|
| core | npm test, 전체 Node 회귀 | 기본 검사와 모든 회귀 명령의 종료 상태 |
| browser | 비교기 자체 검사, viewer.py, media.py | 모의 API, 화면 배치, 저장·취소, 제작 파일 |
| visual | 22개 화면, 10초 MP4 | 승인 기준과 변경본의 일치 및 영상 검증 |

## 로컬 재현

새 사본에서 Node 24, Python 3.12, Git Bash 또는 POSIX 셸을 사용한다. core도 ZIP 검사를 위해 Python이 필요하다. browser와 visual에는 FFmpeg·ffprobe, 한글 및 이모지 글꼴이 필요하다. 별도 Chromium 실행 파일이 있으면 CHROMIUM을 지정한다.

```sh
npm ci --ignore-scripts
sh tests/harness.sh core
python -m pip install -r tests/browser/requirements.txt
python -m playwright install chromium
sh tests/harness.sh browser
sh tests/harness.sh visual
```

기본 visual 실행은 [9단계 승인 기준](visual.md)을 사용한다. 결과를 남기려면 BAKBO_OUTPUT만 지정한다. 별도 로컬 비교용으로 다른 원본을 지정하려면 아래처럼 실행한다. 이 경우 기준 파일이 없거나 손상되면 실패한다. 출력 폴더는 미리 만들지 않는다.

```sh
BAKBO_REFERENCE=/path/to/approved BAKBO_OUTPUT=/path/to/new-run sh tests/harness.sh visual
```

GitHub Actions는 BAKBO_REFERENCE를 지정하지 않고 저장소에 고정된 승인 기준을 사용한다. 실제 사용자 PC와 OBS, 운영 서비스도 별도 확인한다.

## 선택형 로컬 훅

[pre-push](../../.githooks/pre-push)는 원격 main으로 보낼 커밋을 git archive로 임시 폴더에 풀어 기본·회귀 검사를 실행한다. 실패하면 해당 푸시가 중단된다. 작업 폴더의 미커밋 파일을 섞지 않으며 로컬 node_modules를 사용한다. 의존성 변경 시 해당 버전으로 먼저 설치한다. tar와 mktemp가 필요하다. 다른 대상 브랜치와 삭제 요청에는 검사하지 않는다.

설치 과정에서 Git 설정을 바꾸지 않는다. 기존 core.hooksPath와 .git/hooks/pre-push를 확인하고 사용 중인 훅이 없을 때만 선택적으로 활성화한다.

```sh
git config --show-origin --get core.hooksPath
git config --local core.hooksPath .githooks
```

기존 로컬 설정이 없었다면 `git config --local --unset core.hooksPath`로 원복한다. 훅과 Actions는 독립적이다. GitHub에 워크플로가 반영된 뒤 Actions 실행 결과를 확인한다. 브랜치 보호 규칙과 Cloudflare 배포 조건은 별도 설정이다. main 푸시 후 시작하는 검사는 이미 시작된 배포를 차단하지 않는다.
