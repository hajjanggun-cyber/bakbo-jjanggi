# 썸네일 · /thumbnail

[화면](../../public/thumbnail.html) · [생성](../../public/thumbnail.js) · [스타일](../../public/thumbnail.css) · [저장](../../public/zip-folder.js)

매니저의 썸네일 생성 버튼에서 새 창을 연다. 현재 문제 번호·선수·최초 배치·수동 난이도를 사용한다. 미저장 적용 배치는 임의 번호를 만들지 않는다. 난이도가 없으면 매니저에서 선택하도록 안내한다. 문구 편집과 JPG·PNG 생성은 D1 문제를 수정하지 않는다. 두 형식의 탭에는 황금색 이미지 프레임 B안(`favicon-thumbnail.svg`)과 고정 제목 썸네일을 사용하며 페이지 내부 형식·문제 정보는 유지한다.

- [디자인 기준](../design.md)에 맞춰 롱폼 B안과 숏폼 D안을 확인한다. 숏폼은 [공통 좌표](shortform.md)를 따르며 하단 문구만 `[박보장기 놀이터]`로 표기한다.
- 문제별 폴더는 [편집기와 공유](media.md)한다. 롱폼과 숏폼 모두 썸네일.jpg 또는 썸네일.png로 저장한다. 숏폼은 문제 폴더의 short 하위 폴더에 저장하며 기존 이름의 파일은 삭제하지 않는다.
- [전달 검사](../../tests/regression/thumbnail.test.mjs), [폴더 검사](../../tests/regression/zip-folder.test.mjs), [브라우저 검사](../../tests/browser/media.py)를 함께 본다. 버전 변경 시 매니저 새 창 주소와 HTML의 스크립트·스타일 참조를 확인하고 열린 팝업을 다시 연다.
