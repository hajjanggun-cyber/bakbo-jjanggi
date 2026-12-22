# 3단계 · 저장 및 공유 링크 수정 기록

2026-12-22 · 기준 main 0434e2f3adf22cb0dc261aa3acbd9b8379d38bfd · 로컬 검증

## 변경 사항

- D01 · worker.mjs에서 공개 상태를 생략한 수정 요청은 같은 UPDATE 안에서 기존 archived를 유지한다. 명시한 true는 비공개, false는 공개다. 신규 저장은 생략 시 기존처럼 공개하며 true도 존중한다. 숫자·문자열·null은 400으로 거부한다.
- D02 · verify.mjs가 공통 디코더를 통해 98자 구형과 최대 99자 확장 코드를 구분한다. 위치 번호가 0이나 1로 시작하는 구형 코드도 그대로 유지한다.
- D03 · 저장할 때만 확장 비트를 분리한다. 별도 bikjang과 비트가 일치하거나 하나만 제공되면 해당 값을 사용한다. 둘 다 없으면 신규는 적용, 수정은 기존 값 유지다. 서로 다르면 400으로 거부하고 저장하지 않는다. D1 스키마와 기존 저장 데이터는 변환하지 않는다.
- D04 · public/boot.js에서 ref의 유무에 따른 차단을 제거했다. 공개 판정은 이전처럼 서버에서 수행한다. public의 admin.html, index.html, play.html, longform.html은 boot.js 캐시 키만 변경했다.

## 검사

기존 npm test 통과. 2단계의 수정 대상 7개와 추가 검사 4개는 수정 전에 실패했고 수정 후 모두 통과했다. 추가 검사는 신규 비공개 저장, 공개 상태 오류 시 revision 보존, 빅장 충돌 시 기존 값 보존, 초 선수 99자 수정이다.

저장소 루트에서 실행한다. 환경은 [2단계 기록](stage2.md)을 참고한다.

```sh
npm test
node --test --test-name-pattern="^(D0|대조)" tests/regression/*.test.mjs
node --test tests/regression/*.test.mjs
```

대상 및 대조 검사 24개 통과. 전체 28개 중 U01 한 건, G01 두 건, T01 한 건이 실패해 전체 종료 코드는 1이다. 4단계에 0 크기 좌표, 5단계에 빅장 강제 해소, 6단계에 롱폼 패키지를 처리한다.

로컬 Chromium과 모의 DB에서 index·play·longform의 ref=share 공개 005와 비공개 047을 확인했다. 매니저에서 별 2개 설정 후 임시 배치와 저장본의 롱폼·숏폼·댓글용 화면, 미설정 안내, 숏폼 JSON 및 OBS HTML도 확인했다. 운영 DB 쓰기·푸시·배포는 하지 않았다.

## 전달 파일

압축본에는 1~3단계 문서, 누적 검사와 기준 커밋 대비 서비스 수정분 stage3.patch가 들어 있다. 원본 전체는 포함하지 않는다. 동일 기준의 깨끗한 사본에서 git apply --check stage3.patch로 확인한 후 git apply stage3.patch로 적용할 수 있다. 이미 수정된 작업본에 중복 적용하지 않는다. 패치 파일은 전달용으로만 사용한다.
