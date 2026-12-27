// All boards share one toolbar, voice selector and audio source list.
document.getElementById("stage").innerHTML = `<header>
        <h1>
          <i>將</i>박보장기
          <span id="condition">(<b>漢</b> 선수 / <b>漢</b> 승리)</span>
        </h1>

      </header>
      <div id="notice" role="status" hidden></div>
      <div id="board" role="group" aria-label="장기판"></div>
      <footer>
        <strong id="turn" aria-live="polite"></strong>
        <button id="pass" type="button" disabled>한 수 쉬기</button>
        <div id="voicePicker" role="group" aria-label="음성 선택">
          <button
            type="button"
            data-voice="male"
            aria-pressed="true"
            aria-label="남자 목소리"
          >
            남자<span> 목소리</span>
          </button>
          <button
            type="button"
            data-voice="female"
            aria-pressed="false"
            aria-label="여자 목소리"
          >
            여자<span> 목소리</span>
          </button>
        </div>
        <span id="count"></span>
      </footer>
      <nav aria-label="수순 복기">
        <button id="first">
          <svg viewBox="0 0 24 24"><path d="M4 5v14M20 5l-10 7 10 7z" /></svg
          >처음으로
        </button>
        <button id="prev">
          <svg viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7" /></svg>한 수
          뒤로
        </button>
        <button id="next">
          한 수 앞<svg viewBox="0 0 24 24">
            <path d="M4 12h16m-7-7 7 7-7 7" />
          </svg>
        </button>
      </nav>
      <p id="help" aria-live="polite"></p>
      <audio id="captureSound" src="assets/capture.wav?v=20261221a" preload="auto"></audio>
      <audio id="checkSound" src="assets/check.wav?v=20261221a" preload="auto"></audio>
      <audio id="replySound" src="assets/reply.wav?v=20261221a" preload="auto"></audio>
      <audio id="placeSound" src="assets/place.wav?v=20261221a" preload="auto"></audio>
      <audio id="mateSound" src="assets/mate.wav?v=20261221a" preload="auto"></audio>
      <audio id="checkSoundMale" src="assets/check-male.wav?v=20261221a" preload="auto"></audio>
      <audio id="replySoundMale" src="assets/reply-male.wav?v=20261221a" preload="auto"></audio>
      <audio id="mateSoundMale" src="assets/mate-male.wav?v=20261221a" preload="auto"></audio>
      <button id="testSound" type="button">
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 4q8 8 0 16" /></svg
        ><span id="soundLabel">소리 확인</span>
      </button>
      <span id="soundInfo" role="status"></span>`;

// Only the public viewer gets the responsive two-row toolbar. The studio
// pages still receive the original footer/nav and audio controls.
if (document.body.hasAttribute("data-viewer")) {
  const status=document.createElement("div");
  status.id="viewerTopLinks";
  const header=document.querySelector("#stage > header");
  const bikjang=document.createElement("span");
  bikjang.id="viewerBikjang";
  header.append(bikjang);
  status.innerHTML='<a href="https://www.youtube.com/channel/UCQzNurLhUt-dXmVrkGIkNug" target="_blank" rel="noopener noreferrer" aria-label="박보장기 놀이터 유튜브 채널 클릭"><img src="/assets/viewer-channel-banner.webp" alt="박보장기 놀이터" width="1012" height="245"><span class="channel-action"><span class="channel-click"><svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" rx="4" fill="#fff"/><path d="M11 5L21 10L11 15Z" fill="#af2527"/></svg>클릭</span></span></a>';
  header.after(status);
  const toolbar = document.createElement("div");
  toolbar.id = "viewerToolbar";
  const footer = document.querySelector("#stage > footer");
  const nav = document.querySelector("#stage > nav");
  footer.id = "viewerControls";
  footer.before(toolbar);
  toolbar.append(footer);
  const voice = document.createElement("div");
  voice.id = "viewerVoice";
  const picker = document.getElementById("voicePicker");
  picker.before(voice);
  voice.append(picker);
  const mute = document.createElement("label");
  mute.id = "muteLabel";
  mute.innerHTML = '<input type="checkbox" id="muteSound">무음';
  voice.append(mute);
  footer.append(nav);
}
