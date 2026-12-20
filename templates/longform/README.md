# 박보장기 롱폼 도입부 편집 템플릿 v1

기존 박보장기_편집템플릿_v1.zip의 이름만 Bakbo_Longform_v1.zip으로 바꾼 원본입니다. 1920×1080 도입부와 힌트, 카운트다운을 만듭니다.

## Windows에서 복원

1. 이 폴더의 [첫 번째 파일](Bakbo_Longform_v1.zip.001), [두 번째 파일](Bakbo_Longform_v1.zip.002), [Join.cmd](Join.cmd)를 모두 같은 폴더에 다운로드합니다. 각 파일 페이지에서 Download raw file을 누르세요.
2. Join.cmd를 두 번 클릭합니다. Verified가 표시되면 같은 폴더에 있는 Bakbo_Longform_v1.zip의 압축을 풉니다. 기존 ZIP이 있으면 덮어쓰지 않고 검사만 합니다.
3. template 폴더의 README.txt를 참고하세요. Python 3.11 이상과 FFmpeg가 필요합니다.

## macOS 또는 Linux에서 복원

```sh
cat Bakbo_Longform_v1.zip.001 Bakbo_Longform_v1.zip.002 > Bakbo_Longform_v1.zip
shasum -a 256 Bakbo_Longform_v1.zip
```

원본 크기 16,171,770바이트  
SHA-256 `bc9d5b8394e88c5a7706c0e1bb2b3231a4439facbad40f16a6fe049c8beb1836`
