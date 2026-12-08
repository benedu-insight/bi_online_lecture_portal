/* ════════════════════════════════════════════════════════════════
   Benedu Insight — Presentation Mode (발표 모드)  v2
   강의장용: 기존 강의 페이지를 16:9 발표 화면으로 바꿔 보여 준다.

   사용: 강의 파일 </body> 바로 앞에
     <script src="assets/present-mode.js" data-template="tabs"></script>
   data-template
     tabs     22~27번 RF 강의 (탭이 단계)
     sections 11·13·14·15·21번 (section-title 묶음이 단계)
     history  01번 물리학의 역사 (과학자 = 토픽)
     chem     12번 화학 (챕터·결합 화면 = 토픽, 긴 화면은 페이지로)

   화면 흐름   [토픽 표지] → 단계 1 → 단계 2 … → [다음 토픽 표지] …
   한 화면 맞춤: 본문을 1280px 폭으로 그린 뒤 화면 크기에 맞춰 통째로
               확대·축소한다. 80% 아래로 줄여야 할 만큼 길면 블록
               경계에서 끊어 페이지(1/2, 2/2 …)로 나눈다. 스크롤 없음.

   조작
     P            발표 모드 켜기/끄기
     → Space PgDn 다음 (페이지가 남아 있으면 다음 페이지)
     ← PgUp       이전
     Shift+→ / ←  페이지를 건너뛰고 바로 다음/이전 단계
     ] / [        다음/이전 토픽 표지
     G            전체 보기
     L            KO/EN 전환
     + / − / 0    글자 크게/작게/기본(100%)
     F            전체화면
     Esc          닫기 (전체 보기 → 발표 모드 순)
   URL 끝에 #present 를 붙이면 발표 모드로 바로 열린다.
════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var SCRIPT = document.currentScript;
  var TEMPLATE = (SCRIPT && SCRIPT.getAttribute('data-template')) || 'tabs';

  var STAGE_W = 1280;        // 본문을 그리는 기준 폭(px)
  var FIT_MIN = 0.8;         // 한 화면에 넣을 때 이보다 작게는 줄이지 않는다
  var PAGE_MIN = 0.62;       // 거의 빈 페이지를 피하려고 이 배율까지는 허용
  var PAD_TOP = 26, PAD_BOTTOM = 42, PAD_SIDE = 0.035;

  /* ── 템플릿 어댑터 ─────────────────────────────────────────────
     tabs : 22~27번 RF 강의 틀 — slides()/navigateTo()/switchTab()/
            setLang()/currentId/currentTab/currentLang, 본문 #slide-area,
            단계 = .tab-row 의 탭 버튼                                 */
  var ADAPTERS = {
    tabs: {
      stage: function () { return document.getElementById('slide-area'); },
      lang: function () { return currentLang; },               // eslint-disable-line no-undef
      setLang: function (l) { setLang(l); },                    // eslint-disable-line no-undef
      topics: function () {
        return slides().map(function (s) {                      // eslint-disable-line no-undef
          return { id: s.id, eyebrow: stripTags(s.eyebrow || ''), title: stripTags(s.title || s.id), sub: stripTags(s.subtitle || '') };
        });
      },
      topicId: function () { return currentId; },               // eslint-disable-line no-undef
      goTopic: function (id) { navigateTo(id); },               // eslint-disable-line no-undef
      steps: function () {
        var out = [];
        document.querySelectorAll('#slide-area .tab-row .tab-btn').forEach(function (b) {
          var m = (b.getAttribute('onclick') || '').match(/switchTab\('([^']+)'\)/);
          if (m) out.push({ key: m[1], label: cleanLabel(b.textContent) });
        });
        return out;
      },
      stepKey: function () { return currentTab; },              // eslint-disable-line no-undef
      goStep: function (key) { switchTab(key); },               // eslint-disable-line no-undef
      hooks: ['navigateTo', 'switchTab', 'setLang']
    }
  };

  /* sections 계열: 한 토픽이 긴 한 페이지(.detail-content)이고 .section-title
     로 나뉜다. 단계 = [도입(제목·인용·소개)] + section-title 묶음 하나씩.
     지금 단계가 아닌 묶음은 무대 밖으로 빼 둔다(폭은 유지 → 캔버스 크기 그대로). */
  function sectionsAdapter(o) {
    var cur = 0;
    function stageEl() { return document.querySelector('.detail-content'); }
    function ko() { return o.lang() === 'ko'; }
    function groups() {
      var st = stageEl(); if (!st) return [];
      var gs = [], g = null;
      for (var c = st.firstElementChild; c; c = c.nextElementSibling) {
        if (c.classList.contains('pm-sechead')) continue;
        var isHead = !o.single && c.classList.contains('section-title');
        if (isHead || !g) {
          g = { title: isHead ? cleanLabel(c.textContent) : (o.single ? (ko() ? '본문' : 'Content') : (ko() ? '도입' : 'Introduction')), els: [] };
          gs.push(g);
        }
        g.els.push(c);
      }
      // 모듈 네비게이션(연결 칩만 있는 묶음)은 발표에서 뺀다
      var kept = gs.filter(function (x) {
        return !x.els.every(function (e) { return e.classList.contains('section-title') || e.classList.contains('conn-list'); });
      });
      if (!kept.length) kept = gs;
      // 도입이 제목 상자 정도로 짧으면(표지와 겹침) 첫 섹션과 한 화면으로 합친다
      if (!o.single && kept.length > 1 && !kept[0].els[0].classList.contains('section-title')) {
        var hgt = kept[0].els.reduce(function (sum, e) { return sum + e.offsetHeight; }, 0);
        if (hgt < 320) {
          kept[1] = { title: kept[1].title, els: kept[0].els.concat(kept[1].els) };
          kept.shift();
        }
      }
      return kept;
    }
    function apply() {
      var st = stageEl(); if (!st) return;
      var gs = groups();
      if (cur >= gs.length) cur = gs.length - 1;
      if (cur < 0) cur = 0;
      for (var c = st.firstElementChild; c; c = c.nextElementSibling) c.classList.add('pm-off');
      if (gs[cur]) gs[cur].els.forEach(function (e) { e.classList.remove('pm-off'); });
      // 도입 뒤 단계에는 토픽 제목을 작게 얹는다
      var head = st.querySelector(':scope > .pm-sechead');
      if (cur > 0) {
        if (!head) { head = document.createElement('div'); head.className = 'pm-sechead'; st.insertBefore(head, st.firstChild); }
        var ts = o.list(), id = o.current(), t = null;
        for (var i = 0; i < ts.length; i++) if (ts[i].id === id) { t = ts[i]; break; }
        head.innerHTML = t ? '<span>' + esc(t.eyebrow || '') + '</span><b>' + esc(t.title) + '</b>' : '';
        head.classList.remove('pm-off');
      } else if (head) head.remove();
    }
    function cleanup() {
      var st = stageEl(); if (!st) return;
      st.querySelectorAll('.pm-off').forEach(function (e) { e.classList.remove('pm-off'); });
      var head = st.querySelector(':scope > .pm-sechead'); if (head) head.remove();
    }
    return {
      stage: stageEl,
      host: function () { var st = stageEl(); return st && st.parentElement; },
      toolbar: o.toolbar,
      lang: o.lang, setLang: o.setLang,
      topics: o.list, topicId: o.current,
      ensure: function () { if (o.current() == null) { var ts = o.list(); if (ts.length) o.select(ts[0].id); } },
      goTopic: function (id) { cur = 0; o.select(id); },
      steps: function () { return groups().map(function (g, i) { return { key: String(i), label: g.title }; }); },
      stepKey: function () { return String(cur); },
      goStep: function (k) { cur = +k; apply(); },
      apply: apply, cleanup: cleanup,
      onTopicChange: function () { cur = 0; },
      hooks: o.hooks
    };
  }
  function pickTitle(s, isKo) {
    // nameKr 이 이 강의들의 표시 제목. 영어 화면인데 한글이면 name 을 쓴다.
    var t = s.nameKr || s.name || s.id;
    if (!isKo && /[가-힣]/.test(t) && s.name) t = s.name;
    return stripTags(t);
  }
  function eyebrowOf(s) {
    var c = stripTags(String(s.chapter || ''));
    return /[\w가-힣]/.test(c) ? c : '';
  }

  if (TEMPLATE === 'sections') ADAPTERS.sections = sectionsAdapter({
    lang: function () { return lang; },                                 // eslint-disable-line no-undef
    setLang: function (l) { setLang(l); },                              // eslint-disable-line no-undef
    list: function () {
      var isKo = lang === 'ko';                                         // eslint-disable-line no-undef
      return getSLIDES().filter(function (s) { return !s.placeholder; }).map(function (s) {   // eslint-disable-line no-undef
        return { id: s.id, eyebrow: eyebrowOf(s), title: pickTitle(s, isKo), sub: stripTags(s.period || '') };
      });
    },
    current: function () { return currentId; },                         // eslint-disable-line no-undef
    select: function (id) { selectSlide(id); },                         // eslint-disable-line no-undef
    hooks: ['selectSlide', 'setLang']
  });

  if (TEMPLATE === 'history') ADAPTERS.history = sectionsAdapter({
    lang: function () { return lang; },                                 // eslint-disable-line no-undef
    setLang: function (l) { setLang(l); },                              // eslint-disable-line no-undef
    list: function () {
      var isKo = lang === 'ko';                                         // eslint-disable-line no-undef
      return getSCIENTISTS().map(function (s) {                         // eslint-disable-line no-undef
        var life = [s.born, s.died].filter(Boolean).join(' – ');
        return { id: s.id, eyebrow: stripTags(s.field || s.era || ''), title: pickTitle(s, isKo), sub: [life, stripTags(s.nation || '')].filter(Boolean).join(' · ') };
      });
    },
    current: function () { return currentId; },                         // eslint-disable-line no-undef
    select: function (id) { selectScientist(id); },                     // eslint-disable-line no-undef
    hooks: ['selectScientist', 'setLang']
  });

  if (TEMPLATE === 'chem') ADAPTERS.chem = sectionsAdapter({
    single: true,
    toolbar: '#contentToolbar',
    lang: function () { return lang; },                                 // eslint-disable-line no-undef
    setLang: function (l) { setLang(l); },                              // eslint-disable-line no-undef
    list: function () {
      var Tx = TX[lang], isKo = lang === 'ko';                          // eslint-disable-line no-undef
      var a = Tx.chapters.map(function (c, i) {
        return { id: 'c' + i, eyebrow: (isKo ? '기초 화학 · ' : 'Chemistry · ') + pad2(i + 1), title: stripTags(c.kr), sub: c.en !== c.kr ? stripTags(c.en) : '' };
      });
      a.push({ id: 'bondov', eyebrow: isKo ? '화학 결합 · 개요' : 'Chemical Bonds · Overview', title: isKo ? '물질을 붙잡는 다섯 가지 힘' : 'Five Ways Matter Holds Together', sub: 'Chemical Bonds & Intermolecular Forces' });
      Tx.bonds.forEach(function (b, i) {
        a.push({ id: 'b' + i, eyebrow: isKo ? '화학 결합' : 'Chemical Bonds', title: stripTags(b.kr), sub: b.en !== b.kr ? stripTags(b.en) : '' });
      });
      return a;
    },
    current: function () {
      /* eslint-disable no-undef */
      if (curMode === 'chap' && curChap !== null) return 'c' + curChap;
      if (curMode === 'bondov') return 'bondov';
      if (curMode === 'bond' && curBond) return 'b' + ['ionic', 'covalent', 'metallic', 'hydrogen'].indexOf(curBond);
      return null;
      /* eslint-enable no-undef */
    },
    select: function (id) {
      /* eslint-disable no-undef */
      if (id.charAt(0) === 'c') selectChapter(+id.slice(1));
      else if (id === 'bondov') selectBondOverview();
      else selectBond(['ionic', 'covalent', 'metallic', 'hydrogen'][+id.slice(1)]);
      /* eslint-enable no-undef */
    },
    hooks: ['selectChapter', 'selectBondOverview', 'selectBond', 'setLang']
  });

  var A = ADAPTERS[TEMPLATE];
  if (!A) { console.warn('[present-mode] unknown template:', TEMPLATE); return; }

  function stripTags(h) { var d = document.createElement('div'); d.innerHTML = h; return d.textContent.replace(/\s+/g, ' ').trim(); }
  function cleanLabel(t) { return t.replace(/\s+/g, ' ').trim().replace(/^[^\w가-힣(]+/, ''); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function pad2(n) { return String(n).padStart(2, '0'); }

  var MODULE_LABEL = (function () {
    var m = document.querySelector('.module-tag');
    return m ? m.textContent.trim() : document.title.split('|')[0].trim();
  })();

  /* ── 스타일 ─────────────────────────────────────────────────── */
  var SANS = '"Google Sans","Gowun Batang","Noto Sans KR",sans-serif';
  var MONO = '"JetBrains Mono",monospace';
  var CSS = [
    ':root{--pm-p:#7030A0;--pm-p2:#521A78;--pm-ps:#F3ECF8;--pm-ink:#1A1A2E;--pm-sub:#6A6A86;--pm-line:#E4DEEA}',

    /* 진입 버튼 (일반 모드) */
    '#pm-launch{position:fixed;right:18px;bottom:18px;z-index:900;display:flex;align-items:center;gap:8px;height:36px;padding:0 14px 0 12px;',
    ' border:1.5px solid var(--pm-p);border-radius:999px;background:#fff;color:var(--pm-p);cursor:pointer;font:700 .8rem ' + SANS + ';',
    ' box-shadow:0 4px 14px rgba(112,48,160,.18);transition:background .15s,color .15s}',
    '#pm-launch:hover{background:var(--pm-p);color:#fff}',
    '#pm-launch kbd{font:600 .64rem ' + MONO + ';padding:2px 5px;border-radius:4px;background:var(--pm-ps);color:var(--pm-p)}',
    'body.pm-on #pm-launch{display:none}',

    /* 발표 모드: 페이지 틀 숨기고 본문을 무대로 */
    'body.pm-on #sidebar,body.pm-on #sidebar-toggle,body.pm-on #top-logo-bar,body.pm-on .progress-bar{display:none!important}',
    'body.pm-on{background:#fff;overflow:hidden}',
    'body.pm-on #main{margin:0!important;padding:0!important;max-width:none!important;width:100vw;flex:none;position:relative;overflow:hidden}',
    'body.pm-on .pm-stage{width:' + STAGE_W + 'px!important;max-width:none!important;margin:0!important;transform-origin:0 0;position:relative}',
    'body.pm-on .tab-row{position:static}',
    'body.pm-on .tab-btn.active{color:var(--pm-p);border-bottom-color:var(--pm-p)}',
    'body.pm-on .slide-eyebrow{font-family:' + MONO + ';color:var(--pm-p)}',
    'body.pm-on.pm-idle{cursor:none}',
    /* sections 계열: 본문 영역을 화면 전체로 */
    'body.pm-on .pm-host{position:fixed!important;inset:0!important;z-index:850!important;background:#fff!important;overflow:hidden!important;',
    ' margin:0!important;padding:0!important;max-width:none!important;width:auto!important;height:auto!important;border:0!important;border-radius:0!important;box-shadow:none!important}',
    'body.pm-on .pm-stage .pm-off{position:absolute!important;left:-30000px!important;top:0!important;width:100%!important;visibility:hidden!important;pointer-events:none!important}',
    'body.pm-on .pm-stage > .section-title{font-size:1.05rem!important;color:var(--pm-p)!important;margin:4px 0 18px!important}',
    '.pm-sechead{display:none}',
    'body.pm-on .pm-sechead{display:flex;flex-direction:column;gap:4px;margin:0 0 18px;padding-bottom:14px;border-bottom:1px solid var(--pm-line)}',
    'body.pm-on .pm-sechead span{font:600 .72rem ' + MONO + ';letter-spacing:.1em;text-transform:uppercase;color:var(--pm-p)}',
    'body.pm-on .pm-sechead b{font:700 1.55rem/1.25 ' + SANS + ';color:var(--pm-ink)}',
    'body.pm-on .pm-toolbar{position:fixed!important;top:10px!important;left:50%!important;transform:translateX(-50%)!important;z-index:1040!important;',
    ' border-radius:12px!important;box-shadow:0 6px 18px rgba(40,20,60,.12)!important;margin:0!important;max-width:94vw}',

    /* 토픽 표지 */
    '#pm-cover{position:fixed;inset:0;z-index:1050;display:none;background:#fff;overflow:hidden;cursor:pointer}',
    'body.pm-on.pm-cover #pm-cover{display:block}',
    '#pm-cover::before{content:"";position:absolute;right:-12vw;top:-18vw;width:60vw;height:60vw;border-radius:50%;',
    ' background:radial-gradient(circle,rgba(112,48,160,.10),rgba(112,48,160,0) 68%)}',
    '#pm-cover .pc-big{position:absolute;right:5vw;bottom:4vh;font:700 clamp(120px,26vw,420px)/.8 ' + SANS + ';color:var(--pm-ps);letter-spacing:-.04em;user-select:none}',
    '#pm-cover .pc-in{position:absolute;left:8vw;right:30vw;top:50%;transform:translateY(-54%)}',
    '#pm-cover .pc-num{font:600 clamp(12px,1.1vw,18px) ' + MONO + ';color:var(--pm-p);letter-spacing:.14em;text-transform:uppercase;margin-bottom:2.2vh;display:flex;gap:1.2em;align-items:center}',
    '#pm-cover .pc-num i{display:block;width:3.2vw;height:2px;background:var(--pm-p)}',
    '#pm-cover h1{font:700 clamp(34px,4.6vw,84px)/1.12 ' + SANS + ';color:var(--pm-ink);letter-spacing:-.02em;margin:0 0 2.4vh;word-break:keep-all}',
    '#pm-cover p{font:400 clamp(15px,1.45vw,26px)/1.55 ' + SANS + ';color:var(--pm-sub);margin:0 0 5vh;max-width:56vw;word-break:keep-all}',
    '#pm-cover ol{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.8vw}',
    '#pm-cover li{display:flex;align-items:center;gap:.6em;padding:.55em 1.1em .55em .6em;border:1px solid var(--pm-line);border-radius:999px;',
    ' font:500 clamp(12px,1.05vw,18px) ' + SANS + ';color:var(--pm-ink);background:#fff}',
    '#pm-cover li b{display:flex;align-items:center;justify-content:center;width:1.8em;height:1.8em;border-radius:50%;background:var(--pm-ps);color:var(--pm-p);font:600 .78em ' + MONO + '}',
    '#pm-cover .pc-go{position:absolute;left:8vw;bottom:6vh;font:500 clamp(11px,.85vw,14px) ' + MONO + ';color:#A49CB4;letter-spacing:.08em}',
    '#pm-cover .pc-go kbd{font:inherit;padding:2px 7px;border:1px solid var(--pm-line);border-radius:5px;color:var(--pm-p)}',

    /* 하단 진행 막대·모서리 표시 */
    '#pm-progress{position:fixed;left:0;right:0;bottom:0;height:4px;background:#EFEAF4;z-index:1060;display:none}',
    '#pm-progress i{display:block;height:100%;width:0;background:var(--pm-p);transition:width .35s ease}',
    '.pm-corner{position:fixed;bottom:12px;z-index:1060;display:none;font:500 11px ' + MONO + ';letter-spacing:.08em;color:#9A93AA;text-transform:uppercase;pointer-events:none}',
    '#pm-foot-l{left:22px}#pm-foot-r{right:22px}',
    '.pm-corner b{color:var(--pm-p);font-weight:600}',
    'body.pm-on #pm-progress,body.pm-on .pm-corner{display:block}',

    /* 조작 막대: 마우스를 움직일 때만 */
    '#pm-dock{position:fixed;left:50%;bottom:26px;transform:translate(-50%,8px);z-index:1070;display:none;align-items:center;gap:2px;',
    ' padding:5px;border-radius:14px;background:#fff;border:1px solid var(--pm-line);box-shadow:0 12px 34px rgba(40,20,60,.16);',
    ' opacity:0;pointer-events:none;transition:opacity .25s,transform .25s;font:500 13px ' + SANS + ';color:var(--pm-ink);user-select:none}',
    'body.pm-on #pm-dock{display:flex}',
    'body.pm-on.pm-awake #pm-dock{opacity:1;pointer-events:auto;transform:translate(-50%,0)}',
    '#pm-dock button{border:none;background:transparent;color:var(--pm-ink);cursor:pointer;height:36px;min-width:36px;padding:0 9px;border-radius:9px;',
    ' font:600 12px ' + MONO + ';display:flex;align-items:center;justify-content:center}',
    '#pm-dock button:hover{background:var(--pm-ps);color:var(--pm-p)}',
    '#pm-dock button svg{width:18px;height:18px}',
    '#pm-dock .pm-sep{width:1px;height:22px;background:var(--pm-line);margin:0 4px}',
    '#pm-where{display:flex;flex-direction:column;justify-content:center;padding:0 12px;min-width:220px;max-width:40vw;line-height:1.3}',
    '#pm-where b{font:700 13px ' + SANS + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#pm-where span{font:500 10.5px ' + MONO + ';letter-spacing:.06em;color:var(--pm-p);text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',

    /* 아래에 내용이 더 있음 */
    '#pm-more{position:fixed;right:22px;bottom:30px;z-index:1060;display:none;padding:5px 11px;border-radius:999px;background:var(--pm-p);color:#fff;',
    ' font:600 11px ' + MONO + ';letter-spacing:.05em;pointer-events:none;animation:pmBob 1.6s ease-in-out infinite}',
    'body.pm-on.pm-has-more:not(.pm-cover) #pm-more{display:block}',
    '@keyframes pmBob{50%{transform:translateY(3px)}}',

    /* 전체 보기 */
    '#pm-grid{position:fixed;inset:0;z-index:1100;display:none;background:#F7F8FA;overflow:auto;padding:44px max(5vw,32px)}',
    '#pm-grid.open{display:block}',
    '#pm-grid h2{font:700 1.6rem ' + SANS + ';color:var(--pm-ink);margin:0 0 6px}',
    '#pm-grid .pm-hint{font:500 .75rem ' + MONO + ';color:var(--pm-sub);margin-bottom:26px}',
    '#pm-grid .pm-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px}',
    '#pm-grid .pm-card{background:#fff;border:1px solid var(--pm-line);border-radius:14px;padding:20px;cursor:pointer;transition:border-color .15s,transform .15s}',
    '#pm-grid .pm-card:hover{border-color:var(--pm-p);transform:translateY(-2px)}',
    '#pm-grid .pm-card.cur{border:2px solid var(--pm-p)}',
    '#pm-grid .pm-card em{display:block;font:600 .68rem ' + MONO + ';color:var(--pm-p);font-style:normal;letter-spacing:.06em;margin-bottom:8px;text-transform:uppercase}',
    '#pm-grid .pm-card b{font:700 1.1rem/1.3 ' + SANS + ';color:var(--pm-ink)}',

    /* 알림 */
    '#pm-toast{position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:1200;padding:10px 16px;border-radius:10px;background:var(--pm-ink);',
    ' color:#fff;font:500 .78rem/1.6 ' + SANS + ';opacity:0;transition:opacity .4s;pointer-events:none;text-align:center;white-space:nowrap}',
    '#pm-toast.show{opacity:1}',
    '#pm-toast kbd{font:600 .7rem ' + MONO + ';padding:1px 5px;border-radius:4px;background:rgba(255,255,255,.18);margin:0 2px}',
    '@media print{#pm-launch,#pm-dock,#pm-more,#pm-grid,#pm-toast,#pm-cover,#pm-progress,.pm-corner{display:none!important}}'
  ].join('\n');

  var style = document.createElement('style');
  style.id = 'pm-style';
  style.textContent = CSS;
  document.head.appendChild(style);

  /* ── UI 요소 ─────────────────────────────────────────────────── */
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    document.body.appendChild(e);
    return e;
  }
  function svg(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
  var IC = {
    prev: svg('<path d="M15 18l-6-6 6-6"/>'),
    next: svg('<path d="M9 18l6-6-6-6"/>'),
    grid: svg('<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>'),
    fs: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    exit: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    play: '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>'
  };

  var launch = el('button', { id: 'pm-launch', type: 'button', title: 'Presentation mode (P)' }, '');
  var cover = el('div', { id: 'pm-cover' }, '');
  var progress = el('div', { id: 'pm-progress' }, '<i></i>');
  var footL = el('div', { id: 'pm-foot-l', class: 'pm-corner' }, '');
  var footR = el('div', { id: 'pm-foot-r', class: 'pm-corner' }, '');
  var dock = el('div', { id: 'pm-dock', role: 'toolbar' },
    '<button data-a="prev" title="이전 / Previous (←)">' + IC.prev + '</button>' +
    '<div id="pm-where"><b></b><span></span></div>' +
    '<button data-a="next" title="다음 / Next (→)">' + IC.next + '</button>' +
    '<i class="pm-sep"></i>' +
    '<button data-a="grid" title="전체 보기 / Overview (G)">' + IC.grid + '</button>' +
    '<button data-a="lang" id="pm-lang" title="KO / EN (L)">KO</button>' +
    '<button data-a="smaller" title="글자 작게 (−)">A−</button>' +
    '<button data-a="bigger" title="글자 크게 (+)">A+</button>' +
    '<button data-a="fs" title="전체화면 / Fullscreen (F)">' + IC.fs + '</button>' +
    '<button data-a="exit" title="발표 모드 끝내기 (Esc)">' + IC.exit + '</button>');
  var more = el('div', { id: 'pm-more' }, '');
  var grid = el('div', { id: 'pm-grid' }, '');
  var toast = el('div', { id: 'pm-toast' }, '');

  /* ── 상태 ────────────────────────────────────────────────────── */
  var on = false, onCover = false;
  var BASE_FONT = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  var textScale = parseFloat(localStorage.getItem('pm-text')) || 1;
  var stage = null, host = null, tbar = null;

  function isKo() { return A.lang() === 'ko'; }
  function T(ko, en) { return isKo() ? ko : en; }

  function labelLaunch() {
    launch.innerHTML = IC.play + '<span>' + T('발표 모드', 'Present') + '</span><kbd>P</kbd>';
  }

  function topicIndex() {
    var ts = A.topics(), id = A.topicId();
    for (var i = 0; i < ts.length; i++) if (ts[i].id === id) return i;
    return 0;
  }
  function stepIndex() {
    var st = A.steps(), k = A.stepKey();
    for (var i = 0; i < st.length; i++) if (st[i].key === k) return i;
    return 0;
  }

  /* ── 한 화면 맞춤 / 페이지 나누기 ──────────────────────────── */
  var pages = [[0, 1]], page = 0, curScale = 1;

  function blockBreaks(limitH) {
    // 화면 한 장(limitH, 무대 좌표) 안에 들어가는 가장 큰 블록들의 윗변을 모은다
    var base = stage.getBoundingClientRect(), out = [];
    function walk(node) {
      for (var c = node.firstElementChild; c; c = c.nextElementSibling) {
        var r = c.getBoundingClientRect();
        if (c.classList.contains('pm-off') || !r.height || getComputedStyle(c).display === 'none' || getComputedStyle(c).position === 'fixed') continue;
        var top = (r.top - base.top) / curScale, h = r.height / curScale;
        if (h <= limitH || !c.firstElementChild) { out.push(top, top + h); }
        else { out.push(top); walk(c); }
      }
    }
    walk(stage);
    return out;
  }

  function bindStage() {
    var s2 = A.stage();
    if (s2 !== stage) { if (stage) { stage.style.transform = ''; stage.style.clipPath = ''; } stage = s2; }
    if (stage) stage.classList.add('pm-stage');
    var h2 = A.host ? A.host() : null;
    if (h2 !== host) { if (host) { host.classList.remove('pm-host'); host.style.height = ''; } host = h2; }
    if (host) host.classList.add('pm-host');
    var t2 = A.toolbar ? document.querySelector(A.toolbar) : null;
    if (t2 !== tbar) { if (tbar) tbar.classList.remove('pm-toolbar'); tbar = t2; }
    if (tbar) tbar.classList.add('pm-toolbar');
  }
  function fit() {
    if (!on) return;
    bindStage();
    if (!stage) return;
    var vw = window.innerWidth, vh = window.innerHeight;
    var side = Math.max(24, vw * PAD_SIDE);
    var padTop = PAD_TOP + (tbar && tbar.offsetHeight ? tbar.offsetHeight + 12 : 0);
    var availW = vw - side * 2, availH = vh - padTop - PAD_BOTTOM;
    var natH = stage.offsetHeight || 1;
    var sW = availW / STAGE_W;
    var s = Math.min(sW, availH / natH);
    var x, y;
    if (s >= Math.min(FIT_MIN, sW)) {
      pages = [[0, natH]]; page = 0;
      x = (vw - STAGE_W * s) / 2;
      y = Math.max(padTop, padTop + (availH - natH * s) / 2 - 6);
      curScale = s;
      stage.style.clipPath = '';
      stage.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) scale(' + s.toFixed(4) + ')';
    } else {
      // 블록 경계에서 페이지로 나눈다. 한 장은 FIT_MIN 배율까지 담고,
      // 반도 안 차면 PAGE_MIN 배율까지 늘려 다음 블록을 함께 담는다.
      var L1 = availH / FIT_MIN, L2 = availH / PAGE_MIN;
      curScale = 1;
      stage.style.clipPath = '';
      stage.style.transform = 'none';
      var br = blockBreaks(L1).concat([natH]).map(function (v) { return Math.round(v); })
        .filter(function (v) { return v > 0 && v <= natH; })
        .sort(function (a, b) { return a - b; });
      function lastBreak(from, lim) {
        var e = from;
        for (var i = 0; i < br.length; i++) if (br[i] > from && br[i] - from <= lim) e = br[i];
        return e;
      }
      var keepPage = page;
      pages = [];
      var st = 0, guard = 0;
      while (st < natH - 4 && guard++ < 60) {
        var en = lastBreak(st, L1);
        if (en - st < 0.5 * L1) en = Math.max(en, lastBreak(st, L2));
        if (en <= st + 20) en = Math.min(natH, st + L1);   // 한 장보다 큰 블록은 잘라서 보여 준다
        pages.push([st, en]);
        st = en;
      }
      // 마지막 장이 여백뿐이면 앞 장에 붙인다
      if (pages.length > 1 && pages[pages.length - 1][1] - pages[pages.length - 1][0] < 80) {
        pages[pages.length - 2][1] = pages.pop()[1];
      }
      if (!pages.length) pages = [[0, natH]];
      page = keepPage < 0 ? pages.length - 1 : Math.min(Math.max(0, keepPage), pages.length - 1);
      var pg = pages[page];
      s = Math.min(sW, availH / Math.max(1, pg[1] - pg[0]));
      curScale = s;
      x = (vw - STAGE_W * s) / 2;
      y = padTop;
      stage.style.clipPath = 'inset(' + pg[0] + 'px 0 ' + Math.max(0, natH - pg[1]) + 'px 0)';
      stage.style.transform = 'translate(' + x.toFixed(1) + 'px,' + (y - pg[0] * s).toFixed(1) + 'px) scale(' + s.toFixed(4) + ')';
    }
    stage.parentElement.style.height = vh + 'px';
    checkMore();
    refreshPageLabel();
  }
  function fitSoon() {
    fit();
    [120, 450, 1100].forEach(function (t) { setTimeout(fit, t); });
    if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise().then(fit).catch(function () {});
  }
  function clearFit() {
    if (A.cleanup) A.cleanup();
    if (stage) {
      stage.style.transform = '';
      stage.style.clipPath = '';
      stage.classList.remove('pm-stage');
      if (stage.parentElement) stage.parentElement.style.height = '';
    }
    if (host) { host.classList.remove('pm-host'); host.style.height = ''; }
    if (tbar) tbar.classList.remove('pm-toolbar');
    stage = host = tbar = null;
  }
  function hasMorePages() { return page < pages.length - 1; }
  function checkMore() {
    document.body.classList.toggle('pm-has-more', on && hasMorePages());
    more.textContent = T('다음 페이지 ', 'Next page ') + (page + 2) + '/' + pages.length + '  →';
  }
  function toTop() { window.scrollTo({ top: 0, behavior: 'instant' }); }
  function refreshPageLabel() {
    if (!on || onCover) return;
    var tag = footR.querySelector('.pm-pg');
    if (tag) tag.textContent = pages.length > 1 ? '  ·  p.' + (page + 1) + '/' + pages.length : '';
  }

  /* ── 표지·표시 갱신 ─────────────────────────────────────────── */
  function renderCover() {
    var ts = A.topics(), ti = topicIndex(), t = ts[ti] || {}, st = A.steps();
    cover.innerHTML =
      '<div class="pc-big">' + pad2(ti + 1) + '</div>' +
      '<div class="pc-in">' +
        '<div class="pc-num"><span>' + T('토픽', 'Topic') + ' ' + pad2(ti + 1) + ' / ' + pad2(ts.length) + '</span><i></i><span>' + esc(t.eyebrow || '') + '</span></div>' +
        '<h1>' + esc(t.title || '') + '</h1>' +
        (t.sub ? '<p>' + esc(t.sub) + '</p>' : '') +
        '<ol>' + st.map(function (s, i) { return '<li><b>' + (i + 1) + '</b>' + esc(s.label) + '</li>'; }).join('') + '</ol>' +
      '</div>' +
      '<div class="pc-go"><kbd>→</kbd> ' + T('시작', 'Start') + '</div>';
  }
  function setCover(v) {
    onCover = v;
    document.body.classList.toggle('pm-cover', v);
    if (v) renderCover();
  }

  function refresh() {
    if (!on) return;
    var ts = A.topics(), ti = topicIndex(), st = A.steps(), si = stepIndex();
    var t = ts[ti] || {};
    var stepLabel = onCover ? T('표지', 'Cover') : ((st[si] && st[si].label) || '');
    dock.querySelector('#pm-where b').textContent = t.title || '';
    dock.querySelector('#pm-where span').textContent = pad2(ti + 1) + '/' + pad2(ts.length) + ' · ' + stepLabel;
    dock.querySelector('#pm-lang').textContent = isKo() ? 'KO' : 'EN';
    footL.innerHTML = '<b>Benedu Insight</b> · ' + esc(MODULE_LABEL);
    footR.innerHTML = onCover
      ? '<b>' + pad2(ti + 1) + '</b> / ' + pad2(ts.length)
      : '<b>' + pad2(ti + 1) + '</b> / ' + pad2(ts.length) + ' · ' + esc(stepLabel) + ' ' + (si + 1) + '/' + st.length + '<span class="pm-pg"></span>';
    var frac = (ti + (onCover ? 0 : (si + 1) / Math.max(1, st.length))) / Math.max(1, ts.length);
    progress.firstChild.style.width = (frac * 100).toFixed(2) + '%';
    if (onCover) renderCover();
    checkMore();
    refreshPageLabel();
  }

  /* ── 이동 ────────────────────────────────────────────────────── */
  function afterMove(lastPage) {
    page = lastPage ? -1 : 0;
    if (A.apply) A.apply();
    toTop(); refresh(); fitSoon(); setTimeout(refresh, 450);
  }

  function goTopicIndex(i, toLast) {
    var ts = A.topics();
    if (i < 0) { flash(T('첫 화면입니다', 'This is the first slide')); return; }
    if (i >= ts.length) { flash(T('마지막 화면입니다', 'This is the last slide')); return; }
    A.goTopic(ts[i].id);
    if (toLast) {
      var st = A.steps();
      if (st.length) A.goStep(st[st.length - 1].key);
      setCover(false);
    } else {
      setCover(true);
    }
    afterMove(toLast);
  }
  function next(force) {
    if (onCover) {
      setCover(false);
      var st = A.steps();
      if (st.length && stepIndex() !== 0) A.goStep(st[0].key);
      afterMove();
      return;
    }
    if (!force && hasMorePages()) { page++; fit(); return; }
    var stp = A.steps(), si = stepIndex();
    if (si + 1 < stp.length) { A.goStep(stp[si + 1].key); afterMove(); }
    else goTopicIndex(topicIndex() + 1);
  }
  function prev(force) {
    if (onCover) { goTopicIndex(topicIndex() - 1, true); return; }
    if (!force && page > 0) { page--; fit(); return; }
    var st = A.steps(), si = stepIndex();
    if (si > 0) { A.goStep(st[si - 1].key); afterMove(true); }
    else { setCover(true); afterMove(); }
  }

  /* ── 켜기/끄기 ──────────────────────────────────────────────── */
  var ROOT = document.documentElement, origScaleInline = null, hasScaleVar = null;
  function applyText() {
    ROOT.style.fontSize = on ? (BASE_FONT * textScale) + 'px' : '';
    // 몇몇 강의는 글자 크기를 --scale 변수로 정한다
    if (hasScaleVar === null) {
      origScaleInline = ROOT.style.getPropertyValue('--scale');
      hasScaleVar = !!getComputedStyle(ROOT).getPropertyValue('--scale').trim();
    }
    if (!hasScaleVar) return;
    if (on) {
      var base = parseFloat(origScaleInline || getComputedStyle(ROOT).getPropertyValue('--scale')) || 1;
      ROOT.style.setProperty('--scale', String(base * textScale));
    } else {
      if (origScaleInline) ROOT.style.setProperty('--scale', origScaleInline); else ROOT.style.removeProperty('--scale');
      hasScaleVar = null;
    }
  }
  function enter() {
    if (on) return;
    on = true;
    if (A.ensure) A.ensure();
    document.body.classList.add('pm-on');
    bindStage();
    applyText();
    setCover(stepIndex() === 0);
    afterMove();
    // 폭이 바뀌었으니 캔버스 시뮬을 새 폭으로 다시 그리게 한다
    setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 80);
    wake();
    showHelp();
    if (location.hash !== '#present') history.replaceState(null, '', '#present');
  }
  function exit() {
    if (!on) return;
    on = false;
    setCover(false);
    document.body.classList.remove('pm-on', 'pm-has-more', 'pm-idle', 'pm-awake');
    grid.classList.remove('open');
    clearFit();
    applyText();
    setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 80);
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
    if (location.hash === '#present') history.replaceState(null, '', location.pathname + location.search);
  }
  function toggleFs() {
    if (document.fullscreenElement) { document.exitFullscreen().catch(function () {}); return; }
    if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {
      flash(T('이 창에서는 전체화면을 쓸 수 없습니다. 강의를 새 탭으로 여세요.', 'Fullscreen is blocked here — open the lecture in its own tab.'));
    });
  }
  function setText(s) {
    textScale = Math.max(0.8, Math.min(1.6, Math.round(s * 100) / 100));
    localStorage.setItem('pm-text', textScale);
    applyText();
    fitSoon();
    flash(T('글자 크기 ', 'Text size ') + Math.round(textScale * 100) + '%', 900);
  }
  function toggleLang() {
    A.setLang(isKo() ? 'en' : 'ko');
    labelLaunch();
    afterMove();
  }

  /* ── 전체 보기 ──────────────────────────────────────────────── */
  function openGrid() {
    var ts = A.topics(), ti = topicIndex();
    grid.innerHTML = '<h2>' + T('전체 보기', 'Overview') + '</h2>' +
      '<div class="pm-hint">' + esc(MODULE_LABEL) + ' · ' + T('토픽을 누르면 그 표지로 이동 · Esc 닫기', 'Click a topic to jump to its cover · Esc to close') + '</div>' +
      '<div class="pm-cards">' + ts.map(function (t, i) {
        return '<div class="pm-card' + (i === ti ? ' cur' : '') + '" data-i="' + i + '"><em>' +
          pad2(i + 1) + (t.eyebrow ? ' · ' + esc(t.eyebrow) : '') + '</em><b>' + esc(t.title) + '</b></div>';
      }).join('') + '</div>';
    grid.classList.add('open');
  }
  grid.addEventListener('click', function (e) {
    var c = e.target.closest('.pm-card');
    if (!c) return;
    grid.classList.remove('open');
    goTopicIndex(+c.getAttribute('data-i'));
  });
  cover.addEventListener('click', function () { next(); });

  /* ── 알림 ────────────────────────────────────────────────────── */
  var toastTimer;
  function flash(html, ms) {
    toast.innerHTML = html;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, ms || 1600);
  }
  function showHelp() {
    flash(T(
      '<kbd>→</kbd><kbd>Space</kbd> 다음 · <kbd>←</kbd> 이전 · <kbd>G</kbd> 전체 보기 · <kbd>L</kbd> KO/EN · <kbd>F</kbd> 전체화면 · <kbd>Esc</kbd> 끝내기',
      '<kbd>→</kbd><kbd>Space</kbd> next · <kbd>←</kbd> back · <kbd>G</kbd> overview · <kbd>L</kbd> KO/EN · <kbd>F</kbd> fullscreen · <kbd>Esc</kbd> exit'
    ), 3800);
  }

  /* ── 입력 ────────────────────────────────────────────────────── */
  function overlayOpen() {
    var ids = ['img-popup', 'lb-overlay', 'viLightboxOverlay', 'afLightbox'];
    for (var i = 0; i < ids.length; i++) {
      var e = document.getElementById(ids[i]);
      if (e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' &&
          (e.classList.contains('open') || e.style.display === 'flex' || e.style.display === 'block')) return true;
    }
    return !!document.querySelector('.af-lightbox.open, .lightbox.open, [class*="lightbox"].open, [class*="overlay"].open');
  }
  function typing(t) {
    if (!t) return false;
    var tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
  }
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (typing(e.target)) return;
    var k = e.key;
    if (!on) {
      if (k === 'p' || k === 'P') { e.preventDefault(); enter(); }
      return;
    }
    if (grid.classList.contains('open')) {
      if (k === 'Escape' || k === 'g' || k === 'G') { e.preventDefault(); grid.classList.remove('open'); }
      return;
    }
    if (overlayOpen()) return;   // 그림 확대 창이 열려 있으면 그 창이 키를 쓴다
    var handled = true;
    switch (k) {
      case 'ArrowRight': case 'PageDown': case ' ': case 'Enter': next(e.shiftKey); break;
      case 'ArrowLeft': case 'PageUp': case 'Backspace': prev(e.shiftKey); break;
      case ']': goTopicIndex(topicIndex() + 1); break;
      case '[': goTopicIndex(topicIndex() - 1); break;
      case 'Home': goTopicIndex(0); break;
      case 'End': goTopicIndex(A.topics().length - 1, true); break;
      case 'g': case 'G': openGrid(); break;
      case 'l': case 'L': toggleLang(); break;
      case 'f': case 'F': toggleFs(); break;
      case '+': case '=': setText(textScale + 0.1); break;
      case '-': case '_': setText(textScale - 0.1); break;
      case '0': setText(1); break;
      case 'p': case 'P': case 'Escape':
        if (k === 'Escape' && document.fullscreenElement) { handled = false; break; }
        exit(); break;
      case '?': case 'h': case 'H': showHelp(); break;
      default: handled = false;
    }
    if (handled) e.preventDefault();
  });

  dock.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    switch (b.getAttribute('data-a')) {
      case 'prev': prev(); break;
      case 'next': next(); break;
      case 'grid': openGrid(); break;
      case 'lang': toggleLang(); break;
      case 'smaller': setText(textScale - 0.1); break;
      case 'bigger': setText(textScale + 0.1); break;
      case 'fs': toggleFs(); break;
      case 'exit': exit(); break;
    }
    b.blur();
  });
  launch.addEventListener('click', enter);

  /* 페이지 쪽에서 탭·토픽·언어를 직접 바꿔도 화면을 맞춘다 */
  (A.hooks || []).forEach(function (fn) {
    var orig = window[fn];
    if (typeof orig !== 'function') return;
    window[fn] = function () {
      var before = A.topicId();
      var r = orig.apply(this, arguments);
      if (A.topicId() !== before && A.onTopicChange) A.onTopicChange();
      if (on) {
        if (A.apply) A.apply();
        setTimeout(function () { refresh(); fitSoon(); }, 0);
      }
      if (fn === 'setLang') labelLaunch();
      return r;
    };
  });

  /* 본문 안의 클릭(아코디언·버튼 등)으로 높이가 바뀌면 다시 맞춤 */
  document.addEventListener('click', function (e) {
    if (on && stage && stage.contains(e.target)) setTimeout(fit, 60), setTimeout(fit, 400);
  });
  document.addEventListener('load', function (e) {
    if (on && e.target.tagName === 'IMG' && stage && stage.contains(e.target)) fit();
  }, true);
  window.addEventListener('resize', function () { if (on) setTimeout(fit, 30); });

  /* 마우스를 움직이면 조작 막대 표시, 멈추면 숨김 */
  var idleTimer;
  function wake() {
    document.body.classList.remove('pm-idle');
    document.body.classList.add('pm-awake');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (dock.matches(':hover')) return wake();
      document.body.classList.remove('pm-awake');
      if (on) document.body.classList.add('pm-idle');
    }, 2200);
  }
  document.addEventListener('mousemove', function () { if (on) wake(); });

  labelLaunch();
  if (location.hash === '#present') setTimeout(enter, 200);

  window.BeneduPresent = { enter: enter, exit: exit, next: next, prev: prev, fit: fit };
})();
