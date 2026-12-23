# 박보장기 롱폼 도입부 편집 템플릿 1.2

기존 다운로드 경로를 유지하기 위해 파일명은 Bakbo_Longform_v1.zip을 사용합니다. 내부 버전은 1.2입니다. 1920×1080 도입부와 힌트, 카운트다운을 만듭니다.

기존 ZIP이 있으면 새 폴더에서 복원하세요. 두 분할 파일과 Join.cmd는 같은 버전으로 받으세요.

## Windows에서 복원

1. 이 폴더의 [첫 번째 파일](Bakbo_Longform_v1.zip.001), [두 번째 파일](Bakbo_Longform_v1.zip.002), [Join.cmd](Join.cmd)를 모두 같은 폴더에 다운로드합니다. 각 파일 페이지에서 Download raw file을 누르세요.
2. Join.cmd를 두 번 클릭합니다. Verified가 표시되면 같은 폴더에 있는 Bakbo_Longform_v1.zip의 압축을 풉니다. 기존 ZIP이 있으면 덮어쓰지 않고 검사만 합니다.
3. template 폴더의 README.txt를 참고하세요. Python 3.11 이상과 FFmpeg가 필요합니다.

## macOS 또는 Linux에서 복원

```sh
cat Bakbo_Longform_v1.zip.001 Bakbo_Longform_v1.zip.002 > Bakbo_Longform_v1.zip
shasum -a 256 Bakbo_Longform_v1.zip
```

합본 크기 16,212,587바이트  
SHA-256 `0edbd2a9e012d24d961b7928173040bf0ab72f56b37e0dc3c9ca0b5447ee0ba9`
