// ============================================
//  settings.js  -- 4-tab settings modal
// ============================================

var settingsState = {
  tab: 'general',
  darkMode: false,
  lang: 'ko',
  weekStart: 'mon',
  notifDeadline: true,
  notifDeadlineDays: 3,
  notifJournal: true,
  fontSize: 'medium',
  menuProfile: null,   // '메뉴' 탭에서 편집 중인 프로파일 (null = 현재 기기)
};

function initTheme() {
  var saved = localStorage.getItem('app-theme') || 'light';
  settingsState.darkMode = (saved === 'dark');
  applyThemeClass(saved);
  updateDarkModeBtn();
}

function initSettings() {
  var lang      = localStorage.getItem('app-lang');
  var weekStart = localStorage.getItem('app-week-start');
  var notifD    = localStorage.getItem('app-notif-deadline');
  var notifDD   = localStorage.getItem('app-notif-deadline-days');
  var notifJ    = localStorage.getItem('app-notif-journal');
  var fontSize  = localStorage.getItem('app-font-size');
  if (lang)      settingsState.lang      = lang;
  if (weekStart) settingsState.weekStart = weekStart;
  if (notifD  !== null) settingsState.notifDeadline = notifD  !== '0';
  if (notifDD !== null) { var _dd = parseInt(notifDD,10); settingsState.notifDeadlineDays = (_dd===1||_dd===2||_dd===3)?_dd:3; }
  if (notifJ  !== null) settingsState.notifJournal  = notifJ  !== '0';
  if (fontSize) { settingsState.fontSize = fontSize; applyFontSize(fontSize); }
}

// 스타일시트 안의 px 글자 크기 원본을 한 번만 캐시해 둠 (배율 계산 기준)
var _fontSizeRules = null;

// 그룹 규칙(@media 등) 안까지 재귀하며 font-size:px 규칙을 모음
function _collectFontRules(rules, out) {
  if (!rules) return;
  for (var i = 0; i < rules.length; i++) {
    var rule = rules[i];
    if (rule.style && rule.style.fontSize && rule.style.fontSize.indexOf('px') >= 0) {
      out.push({ style: rule.style, base: parseFloat(rule.style.fontSize) });
    }
    if (rule.cssRules) _collectFontRules(rule.cssRules, out);   // @media 등 중첩
  }
}

// 글자 크기만 배율 적용 (레이아웃·여백은 그대로). CSS 가 px 단위라 스타일시트 규칙의
// font-size 값에 직접 배율을 곱한다. 인라인 style 의 font-size 몇 곳은 대상이 아님.
// 디자인 토큰 기준값 (style.css :root의 --fs-* 와 반드시 일치해야 함)
var FS_TOKEN_BASE = {
  '--fs-3xs': 9,  '--fs-2xs': 10, '--fs-xs': 11, '--fs-sm': 12,
  '--fs-base': 13, '--fs-md': 14, '--fs-lg': 15, '--fs-xl': 16,
  '--fs-2xl': 18, '--fs-3xl': 20, '--fs-4xl': 22
};

function applyFontSize(val) {
  if (document.body) document.body.style.zoom = '';   // 이전 zoom 방식 잔재 제거
  var scale = val === 'small' ? 0.9 : val === 'large' ? 1.15 : 1;
  // 1) 디자인 토큰 배율 — font-size 대부분이 var(--fs-*)를 사용하므로 여기서 일괄 조정
  Object.keys(FS_TOKEN_BASE).forEach(function (k) {
    document.documentElement.style.setProperty(k, (Math.round(FS_TOKEN_BASE[k] * scale * 10) / 10) + 'px');
  });
  // 2) 토큰 미사용 px 규칙(디스플레이 크기 등 소수) — 기존 CSSOM 방식 유지
  if (!_fontSizeRules) {
    _fontSizeRules = [];
    for (var s = 0; s < document.styleSheets.length; s++) {
      var rules;
      try { rules = document.styleSheets[s].cssRules; }   // 외부(CDN) 시트는 보안상 접근 불가 → 건너뜀
      catch (e) { continue; }
      _collectFontRules(rules, _fontSizeRules);
    }
  }
  _fontSizeRules.forEach(function (o) { o.style.fontSize = (Math.round(o.base * scale * 100) / 100) + 'px'; });
}

function applyThemeClass(mode) {
  if (mode === 'light') document.body.classList.add('light-mode');
  else document.body.classList.remove('light-mode');
}

function toggleDarkMode() {
  settingsState.darkMode = !settingsState.darkMode;
  var mode = settingsState.darkMode ? 'dark' : 'light';
  localStorage.setItem('app-theme', mode);
  applyThemeClass(mode);
  updateDarkModeBtn();
}

function updateDarkModeBtn() {
  var btn = document.getElementById('dark-toggle-btn'); // (구 탑바 버튼 — 있으면 갱신)
  if (btn) btn.textContent = settingsState.darkMode ? '☀️' : '🌙';
  var sw = document.getElementById('theme-switch');     // 사이드바 하단 스위치
  if (sw) sw.classList.toggle('on', settingsState.darkMode);
}

// ── open / close ──────────────────────────
//  2026-11-27 사용자 요청: 설정과 내 계정을 한 창으로 합쳤다. 위쪽 막대의 아바타(PC) · 사이드바 아바타(폰 '전체' 판)
//  · Setting 단추가 모두 이 창을 연다(auth.js openProfilePanel 도 이리로 온다). 창 맨 위에 계정 줄, 그 아래 설정 탭.
function openSettings(tab) {
  if (typeof tab !== 'string') tab = '';
  if (document.getElementById('settings-overlay')) { if (tab) setSettingsTab(tab); return; }
  var overlay = document.createElement('div');
  overlay.className = 'settings-overlay';
  overlay.id = 'settings-overlay';
  overlay.onclick = function(e) { if (e.target === overlay) closeSettings(); };
  overlay.innerHTML = buildSettingsModal();
  document.body.appendChild(overlay);
  requestAnimationFrame(function() { overlay.classList.add('open'); });
  setSettingsTab(tab || settingsState.tab || 'general');
}

// ── 내 계정 줄 (예전 '내 계정' 창의 내용) ──
function settingsAcctUser() {
  var u = null;
  try { if (typeof currentUser !== 'undefined' && currentUser) u = currentUser; } catch (e) {}
  if (!u) { try { u = JSON.parse(localStorage.getItem('my-tasklog-user') || 'null'); } catch (e) {} }
  return u;
}
function buildSettingsAccount() {
  var u = settingsAcctUser();
  if (!u) {
    return '<div class="set-acct is-guest">'
      + '<div class="set-acct-av">?</div>'
      + '<div class="set-acct-main"><div class="set-acct-name">로그인 전</div>'
      + '<div class="set-acct-sub">로그인하면 기기 간 동기화와 Drive 백업을 쓸 수 있어요.</div></div>'
      + '<div class="set-acct-acts"><button class="btn-primary" onclick="if(typeof handleSignIn===\'function\')handleSignIn();closeSettings()">구글로 로그인</button></div>'
      + '</div>';
  }
  var disp = (typeof getDisplayName === 'function') ? getDisplayName() : (u.name || '');
  var av = u.picture
    ? '<img src="' + sEsc(u.picture) + '" alt="" referrerpolicy="no-referrer">'
    : sEsc((disp || '?').charAt(0).toUpperCase());
  var linked = (typeof _getValidSessionToken === 'function') ? !!_getValidSessionToken() : true;
  return '<div class="set-acct">'
    + '<div class="set-acct-av">' + av + '</div>'
    + '<div class="set-acct-main">'
    +   '<div class="set-acct-name pm-display-name">' + sEsc(disp) + '</div>'
    +   '<div class="set-acct-sub">' + (u.name && u.name !== disp ? 'Google: ' + sEsc(u.name) + ' · ' : '') + sEsc(u.email || '') + '</div>'
    + '</div>'
    + (linked
        ? '<span class="set-acct-badge" title="Google 계정 연결됨">연결됨</span>'
        : '<button class="set-acct-badge is-warn" title="데이터 동기화는 정상입니다. 드라이브 백업만 재연결이 필요해요." onclick="if(typeof handleSignIn===\'function\')handleSignIn();closeSettings()">재연결</button>')
    + '<div class="set-acct-acts">'
    +   '<button class="btn-secondary" onclick="settingsAcctEditName(true)">이름 바꾸기</button>'
    +   '<button class="btn-secondary" onclick="if(typeof handleSignOut===\'function\')handleSignOut();closeSettings()">로그아웃</button>'
    + '</div>'
    + '<div class="set-acct-edit" id="set-acct-edit" hidden>'
    +   '<input type="text" id="pm-nickname-input" class="settings-input" maxlength="30" value="' + sEsc(disp) + '" aria-label="표시 이름 (닉네임)"'
    +     ' onkeydown="if(event.key===\'Enter\'&&!event.isComposing){event.preventDefault();saveNickname();}else if(event.key===\'Escape\'){event.stopPropagation();settingsAcctEditName(false);}">'
    +   '<button class="btn-primary pm-btn-save" onclick="saveNickname()">저장</button>'
    +   '<span class="set-acct-hint">Google 계정 이름 대신 앱에서 쓸 이름</span>'
    + '</div>'
    + '</div>';
}
function settingsAcctEditName(on) {
  var box = document.getElementById('set-acct-edit');
  if (!box) return;
  box.hidden = !on;
  if (on) { var inp = document.getElementById('pm-nickname-input'); if (inp) { inp.focus(); inp.select(); } }
}

function closeSettings() {
  var overlay = document.getElementById('settings-overlay');
  if (overlay) overlay.remove();
}

function buildSettingsModal() {
  return '<div class="settings-modal" onclick="event.stopPropagation()">'
    + '<div class="settings-modal-header">'
    + '<span class="settings-modal-title">내 계정 · 설정</span>'
    + '<button class="settings-close" onclick="closeSettings()">✕</button>'
    + '</div>'
    + buildSettingsAccount()
    + '<div class="settings-body">'
    + '<div class="settings-tabs" id="settings-tabs">'
    + buildSettingsTabBtn('general',  '일반')
    + buildSettingsTabBtn('display',  '화면')
    + buildSettingsTabBtn('menus',    '메뉴')
    + buildSettingsTabBtn('home',     'Today')
    + buildSettingsTabBtn('recap',    'Recap')
    + buildSettingsTabBtn('backup',   '백업 & 복원')
    + buildSettingsTabBtn('version',  '버전')
    + '</div>'
    + '<div class="settings-content" id="settings-content"></div>'
    + '</div>'
    + '<div class="settings-modal-footer">'
    + '<button class="btn-secondary" onclick="closeSettings()">닫기</button>'
    + '<button class="btn-primary" onclick="saveSettingsAndClose()">저장</button>'
    + '</div>'
    + '</div>';
}

function buildSettingsTabBtn(id, label) {
  return '<button class="settings-tab" id="stab-' + id + '" onclick="setSettingsTab(\'' + id + '\')">' + label + '</button>';
}

function setSettingsTab(tabId) {
  settingsState.tab = tabId;
  ['general','display','menus','home','recap','backup','version'].forEach(function(t) {
    var el = document.getElementById('stab-' + t);
    if (el) el.classList.toggle('active', t === tabId);
  });
  var content = document.getElementById('settings-content');
  if (!content) return;
  if (tabId === 'general')  content.innerHTML = buildTabGeneral();
  if (tabId === 'display')  content.innerHTML = buildTabDisplay();
  if (tabId === 'menus')    content.innerHTML = buildTabMenus();
  if (tabId === 'home')     content.innerHTML = buildTabHome();
  if (tabId === 'recap')    content.innerHTML = buildTabRecap();
  if (tabId === 'backup')   content.innerHTML = buildTabBackup();
  if (tabId === 'version')  content.innerHTML = buildTabVersion();
  content.scrollTop = 0;   // 탭 이동 시 상단 고정
}

// ── Version tab (2026-11-26) ──────────────
//  공식 버전은 여기 한 곳에 적는다. 새 버전을 낼 때 이 값과 CLAUDE.md 머리 표를 같이 고친다.
//  빌드 번호는 적지 않는다 — pwa.js 의 window.TASKLOG_BUILD 가 빌드마다 저절로 맞는다.
var TASKLOG_VERSION = {
  name: '1',                 // 공식 버전 1 (사용자 지정, 2026-11-26)
  date: '2026-11-26',        // 공식 배포일
  firstBuild: 'v20261126c',  // 버전 1 의 첫 빌드
  url: 'fromicn.github.io/tasklog'
};
var TASKLOG_V1_MENUS = [
  ['Home', '위젯 대시보드 — 6×5 격자에 위젯을 자유롭게 배치'],
  ['Calendar', '일 · 주 · 월 · 연 · 목록 · Gantt 보기와 검색'],
  ['MVV', 'Why · How · What · Action Plan'],
  ['LW', 'Life Wheel — 8개 영역 점수 · Goal · Ideal · 핵심가치'],
  ['M', 'Mandalart — Section 별 Project 실적 관리'],
  ['Web', 'Archiving(메모) · Task · To Do 세 칼럼'],
  ['HT', 'Habit Tracker — 습관형 Project 의 달성 달력'],
  ['WD', 'Work Diary — 주간 시간표 · 달력 · Weekly Review'],
  ['WBS', 'Section › Project › Task › To Do 트리']
];
function tasklogRunEnv() {
  try { if (window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()) return 'Android 앱'; } catch (e) {}
  if (document.documentElement.classList.contains('pwa-standalone')) return '설치한 웹앱 (PWA)';
  return '웹 브라우저';
}
function buildTabVersion() {
  var v = TASKLOG_VERSION;
  var build = window.TASKLOG_BUILD || '';
  function row(label, value, desc) {
    return '<div class="settings-row">'
      + '<div><div class="settings-row-label">' + label + '</div>'
      + (desc ? '<div class="settings-row-desc">' + desc + '</div>' : '') + '</div>'
      + '<div class="ver-value">' + value + '</div>'
      + '</div>';
  }
  var menus = TASKLOG_V1_MENUS.map(function (m) {
    return '<li><span class="ver-menu-name">' + sEsc(m[0]) + '</span><span class="ver-menu-desc">' + sEsc(m[1]) + '</span></li>';
  }).join('');
  return '<div class="ver-hero">'
    +   '<div class="ver-hero-name">TaskLog <b>v' + sEsc(v.name) + '</b></div>'
    +   '<div class="ver-hero-sub">공식 버전 ' + sEsc(v.name) + ' · ' + sEsc(v.date) + ' 배포</div>'
    + '</div>'
    + '<div class="settings-section-head">버전 정보</div>'
    + row('버전', '<span class="ver-badge">공식</span> ' + sEsc(v.name) + '.0')
    + row('공식 배포일', sEsc(v.date))
    + row('빌드', sEsc(build || '—'), '화면 파일 묶음 번호 · 업데이트하면 바뀝니다 (버전 ' + sEsc(v.name) + ' 첫 빌드 ' + sEsc(v.firstBuild) + ')')
    + row('실행 환경', sEsc(tasklogRunEnv()))
    + row('웹 주소', sEsc(v.url))
    + '<div class="settings-section-head">버전 ' + sEsc(v.name) + ' 구성</div>'
    + '<ul class="ver-menus">' + menus + '</ul>'
    + '<div class="settings-row-desc ver-foot">폰 바탕화면 위젯 7종(만다라트 · 메모 목록 · 메모 + · To Do · 습관 · 오늘 일정 · 월간 달력)은 Android 앱에 들어 있습니다.</div>';
}

// ── General tab ───────────────────────────
function buildTabGeneral() {
  // 계정(로그인 정보 · 로그아웃)은 2026-11-27 창 맨 위 계정 줄(buildSettingsAccount)로 옮겼다
  return '<div class="settings-section-head" style="margin-top:8px;">지역</div>'
    + '<div class="settings-row">'
    + '<div><div class="settings-row-label">주 시작 요일</div><div class="settings-row-desc">캘린더 첫 번째 열 기준</div></div>'
    + '<select class="settings-select" onchange="settingsSetWeekStart(this.value)">'
    + '<option value="mon"' + (settingsState.weekStart === 'mon' ? ' selected' : '') + '>월요일</option>'
    + '<option value="sun"' + (settingsState.weekStart === 'sun' ? ' selected' : '') + '>일요일</option>'
    + '</select>'
    + '</div>'
    + '<div class="settings-section-head">알림</div>'
    + '<div class="settings-row">'
    + '<div><div class="settings-row-label">마감 임박 알림</div><div class="settings-row-desc">선택한 시점부터 표시</div></div>'
    + buildToggle('settings-notif-deadline', settingsState.notifDeadline, "settingsToggleKey('notifDeadline','settings-notif-deadline')")
    + '</div>'
    + '<div class="settings-row">'
    + '<div><div class="settings-row-label">마감 알림 시점</div><div class="settings-row-desc">며칠 전부터 알릴지 선택</div></div>'
    + '<select class="settings-select" onchange="settingsSetNotifDays(this.value)">'
    + '<option value="3"' + (settingsState.notifDeadlineDays === 3 ? ' selected' : '') + '>D-3</option>'
    + '<option value="2"' + (settingsState.notifDeadlineDays === 2 ? ' selected' : '') + '>D-2</option>'
    + '<option value="1"' + (settingsState.notifDeadlineDays === 1 ? ' selected' : '') + '>D-1</option>'
    + '</select>'
    + '</div>'
    + '<div class="settings-row">'
    + '<div><div class="settings-row-label">주간일지 작성 알림</div><div class="settings-row-desc">매주 목요일부터 일요일까지</div></div>'
    + buildToggle('settings-notif-journal', settingsState.notifJournal, "settingsToggleKey('notifJournal','settings-notif-journal')")
    + '</div>'
    + '';
}

// ── Display tab ───────────────────────────
function buildTabDisplay() {
  var isDark = settingsState.darkMode;
  return '<div class="settings-section-head" style="margin-top:8px;">테마</div>'
    + '<div style="background:var(--set-sec);border-radius:10px;padding:16px;border:1px solid var(--border);margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;">'
    + '<div style="display:flex;align-items:center;gap:12px;">'
    + '<span style="font-size:22px;">' + (isDark ? '🌙' : '☀️') + '</span>'
    + '<div><div class="settings-row-label">다크 모드</div>'
    + '<div class="settings-row-desc">' + (isDark ? '현재 다크 모드가 활성화되어 있습니다' : '현재 라이트 모드가 활성화되어 있습니다') + '</div>'
    + '</div></div>'
    + buildToggle('settings-darkmode-toggle', isDark, 'settingsToggleDark()')
    + '</div>'
    + '<div class="theme-previews">'
    + buildThemePreview('라이트', '☀️', false, isDark)
    + buildThemePreview('다크', '🌙', true, isDark)
    + '</div>'
    + '<div class="settings-section-head">텍스트 크기</div>'
    + '<div class="font-size-group">'
    + buildFontSizeBtn('small', '작게')
    + buildFontSizeBtn('medium', '보통')
    + buildFontSizeBtn('large', '크게')
    + '</div>'
    + buildPeriodSection();
}

function buildThemePreview(label, icon, dark, isDark) {
  var bg  = dark ? '#161920' : '#F5F6F8';
  var sbg = dark ? '#1E2129' : '#fff';
  var brd = dark ? '#2A2D38' : '#E8EAED';
  var sel = (dark === isDark);
  return '<div class="theme-preview-card' + (sel ? ' selected' : '') + '" onclick="settingsSetTheme(' + dark + ')">'
    + '<div class="theme-preview-top" style="background:' + bg + ';">'
    + '<div style="width:10px;height:28px;border-radius:3px;background:' + sbg + ';border:1px solid ' + brd + ';"></div>'
    + '<div style="flex:1;height:20px;border-radius:3px;background:' + sbg + ';border:1px solid ' + brd + ';"></div>'
    + '</div>'
    + '<div class="theme-preview-bottom" style="background:' + sbg + ';">'
    + '<span style="font-size:12px;">' + icon + '</span>'
    + '<span style="font-size:12px;font-weight:' + (sel ? 700 : 400) + ';color:var(--text-1);">' + label + '</span>'
    + (sel ? '<span class="theme-preview-check">✓ 선택됨</span>' : '')
    + '</div>'
    + '</div>';
}

function buildFontSizeBtn(val, label) {
  var active = settingsState.fontSize === val;
  var sz = val === 'small' ? 11 : val === 'large' ? 15 : 13;
  return '<button class="font-size-btn' + (active ? ' active' : '') + '" style="font-size:' + sz + 'px;" onclick="settingsSetFontSize(\'' + val + '\')">' + label + '</button>';
}

// ── Menus tab ─────────────────────────────
//  사이드바에 어떤 메뉴를 보일지 고른다. 데스크탑과 모바일을 따로 저장하므로
//  큰 화면에서는 전부 쓰고 폰에서는 몇 개만 쓰는 구성이 가능하다.
//  (프로파일은 화면 폭으로 정해지므로, 데스크탑에 설치한 PWA도 데스크탑과 같다)
function buildTabMenus() {
  if (typeof MENUS === 'undefined' || typeof getMenuVis !== 'function') {
    return '<div class="settings-row-desc" style="padding:12px 0;">메뉴 정보를 불러오지 못했습니다.</div>';
  }
  var here = (typeof appMenuProfile === 'function') ? appMenuProfile() : 'desktop';
  var prof = (settingsState.menuProfile === 'mobile' || settingsState.menuProfile === 'desktop')
    ? settingsState.menuProfile : here;
  var vis = getMenuVis(prof);

  var segs = ['desktop','mobile'].map(function(p) {
    var label = (p === 'desktop' ? '데스크탑' : '모바일') + (p === here ? ' (현재 기기)' : '');
    return '<button class="menuvis-seg' + (p === prof ? ' active' : '') + '"'
      + ' onclick="settingsSetMenuProfile(\'' + p + '\')">' + label + '</button>';
  }).join('');

  // 순서는 getMenuOrder(프로파일)를 따른다 — 손잡이(⣿)를 끌어 바꾼다
  var menuList = (typeof orderedMenus === 'function')
    ? orderedMenus(prof)
    : MENUS.filter(function(m) { return !m.divider; });

  // PC 는 Home · Life Log · Task Log 묶음으로 보여 준다(2026-11-26). 순서는 묶음 안에서만 바뀐다.
  var lastGroup = -1;
  var rows = menuList.map(function(m) {
    var full = (typeof MENU_TITLES !== 'undefined' && MENU_TITLES[m.id]) || m.label;
    var on = vis[m.id] !== false;
    var head = '';
    if (prof === 'desktop' && typeof menuGroupOf === 'function' && typeof MENU_GROUPS !== 'undefined') {
      var gi = menuGroupOf(m.id);
      if (gi !== lastGroup) {
        lastGroup = gi;
        var g = MENU_GROUPS[gi];
        if (g && g.label) head = '<div class="menuord-group">' + sEsc(g.label) + '</div>';
      }
    }
    return head + '<div class="settings-row menuord-row tl-dnd-row" data-menuid="' + m.id + '"'
      + ' ondragover="settingsMenuDragOver(event,this)" ondragleave="settingsMenuDragLeave(event,this)"'
      + ' ondrop="settingsMenuDrop(event,this)">'
      + '<span class="tl-drag-handle menuord-handle" draggable="true" title="드래그해 메뉴 순서 변경"'
      + ' ondragstart="settingsMenuDragStart(event,\'' + m.id + '\')" ondragend="settingsMenuDragEnd(event)">⠿</span>'
      + '<div class="menuord-name"><div class="settings-row-label">' + sEsc(full) + '</div></div>'
      + buildToggle('menuvis-' + m.id, on, "settingsToggleMenu('" + m.id + "')")
      + '</div>';
  }).join('');

  return '<div class="settings-section-head" style="margin-top:8px;">메뉴 표시 · 순서</div>'
    + '<div class="settings-row-desc" style="margin-bottom:10px;">'
    + '메뉴(PC 는 왼쪽 위 ☰)에 보일 메뉴를 고릅니다. 왼쪽 손잡이를 끌면 순서를 바꿀 수 있습니다.'
    + ' 데스크탑과 모바일 구성을 따로 저장하며, 접속한 화면 크기에 맞는 구성이 적용됩니다.'
    + '</div>'
    + '<div class="menuvis-segs">' + segs + '</div>'
    + rows
    + '<div class="settings-row-desc" style="margin-top:12px;">'
    + '설정(⚙)은 항상 표시되며, 메뉴를 모두 끌 수는 없습니다.</div>'
    + '<div style="margin-top:14px;">'
    + '<button class="btn-secondary" style="width:100%;height:36px;"'
    + ' onclick="settingsResetMenus()">' + (prof === 'mobile' ? '모바일' : '데스크탑') + ' 기본값으로 되돌리기</button>'
    + '</div>'
    + '<div class="settings-row-desc" style="margin-top:18px;">'
    + 'Today · Recap 화면에 올릴 위젯은 <a href="#" onclick="setSettingsTab(\'home\');return false;">Today 탭</a> · '
    + '<a href="#" onclick="setSettingsTab(\'recap\');return false;">Recap 탭</a>에서 고릅니다.</div>';
}

// ── Home 탭: 위젯 표시 · 배치 미리보기 (2026-11-11) ─────────────
//  예전에는 '메뉴' 탭 맨 아래에 있어서 찾기 어려웠다. 탭을 따로 두고,
//  위젯이 지금 격자의 어디를 차지하는지 작은 지도로 함께 보여 준다.
//  자리와 크기는 여전히 Home 화면에서 끌어 정한다(여기서는 켜고 끄기만).
//  배치는 이 기기에만 저장된다(home-layout-v9 는 동기화 대상이 아니다).
// 색은 위젯 목록(home.js HW_WIDGET_CATALOG) 자리로 정한다 — Home 탭과 Recap 탭에서 같은 위젯은 같은 색 (2026-11-30)
var HW_MAP_COLORS = ['#0C5DED', '#E8590C', '#2B8A3E', '#7048E8', '#C2255C', '#0B7285', '#5C940D', '#862E9C', '#B08800', '#495057'];

// ── Recap 탭 (2026-11-30, 사용자 요청) ──
//  Home 탭과 같은 화면을 Recap 판(recap.js RECAP_BOARD)으로 그린다 — 지도 · 켜고 끄기 · 기본값 · 배치 바꾸기.
//  두 탭이 같은 함수(buildTabBoard)를 쓰고, 판은 hwWithBoard 로 잠깐 바꿔 끼운다(지금 화면의 판은 그대로 돌아온다).
function settingsBoard(id) {
  if (id === 'recap') return (typeof RECAP_BOARD !== 'undefined') ? RECAP_BOARD : null;
  return (typeof HW_HOME_BOARD !== 'undefined') ? HW_HOME_BOARD : null;
}
function settingsBoardName(id) { return id === 'recap' ? 'Recap' : 'Today'; }   // Home → Today (2026-12-11, id 는 'home' 그대로)
function buildTabHome() { return buildTabBoard('home'); }
function buildTabRecap() { return buildTabBoard('recap'); }
function buildTabBoard(id) {
  var b = settingsBoard(id);
  if (!b || typeof hwWithBoard !== 'function') {
    return '<div class="settings-row-desc" style="padding:12px 0;">' + settingsBoardName(id) + ' 위젯 정보를 불러오지 못했습니다.</div>';
  }
  return hwWithBoard(b, function () { return buildTabBoardInner(id); });
}
// 화면으로 가서 배치 편집을 켠다 (PC 만 — 폰은 격자를 한 줄로 접어 편집이 없다)
function settingsEditBoard(id) {
  closeSettings();
  if (typeof navToMenu === 'function' && (typeof currentMenu === 'undefined' || currentMenu !== id)) navToMenu(id);
  if (typeof hwSetEditMode === 'function') hwSetEditMode(true);
}
function buildTabBoardInner(id) {
  var NAME = settingsBoardName(id);
  if (typeof HOME_WIDGETS === 'undefined' || typeof hwVisible !== 'function') {
    return '<div class="settings-row-desc" style="padding:12px 0;">' + NAME + ' 위젯 정보를 불러오지 못했습니다.</div>';
  }
  var colorOf = {};
  var catalog = (typeof HW_WIDGET_CATALOG !== 'undefined') ? HW_WIDGET_CATALOG : HOME_WIDGETS;
  catalog.forEach(function(w, i) { colorOf[w.id] = HW_MAP_COLORS[i % HW_MAP_COLORS.length]; });
  function wName(w) { return w.name || w.title; }

  // 격자 지도 — 홈과 같은 열 너비·행 높이 비율(fr)로 그린다
  var cols = (typeof hwTrackFr === 'function') ? hwTrackFr('cols') : new Array(HW_COLS).fill(1);
  var rows = (typeof hwTrackFr === 'function') ? hwTrackFr('rows') : new Array(HW_ROWS).fill(1);
  var cells = '';
  for (var r = 1; r <= HW_ROWS; r++)
    for (var c = 1; c <= HW_COLS; c++)
      cells += '<div class="hwmap-cell" style="grid-column:' + c + ';grid-row:' + r + '"></div>';
  var blocks = hwVisibleWidgets().map(function(w) {
    var p = hwPlace(w.id);
    return '<div class="hwmap-w" style="grid-column:' + p.c + ' / span ' + p.w + ';grid-row:' + p.r + ' / span ' + p.h
      + ';--hwmap-c:' + colorOf[w.id] + '" title="' + sEsc(wName(w)) + '">'
      + '<span>' + sEsc(wName(w)) + '</span><em>' + p.w + '×' + p.h + '</em></div>';
  }).join('');
  var free = 0;
  var occ = hwOccupancy(null);
  for (var rr = 1; rr <= HW_ROWS; rr++) for (var cc = 1; cc <= HW_COLS; cc++) if (!occ[rr][cc]) free++;

  var map = '<div class="hwmap" style="grid-template-columns:' + cols.map(function(f){return f+'fr';}).join(' ')
    + ';grid-template-rows:' + rows.map(function(f){return f+'fr';}).join(' ') + '">' + cells + blocks + '</div>'
    + '<div class="settings-row-desc" style="margin-top:6px;">빈 칸 ' + free + ' / ' + (HW_COLS * HW_ROWS) + '</div>';

  var list = HOME_WIDGETS.map(function(w) {
    var on = hwVisible(w.id);
    var p = hwPlace(w.id);
    var where = on ? (p.c + '열 ' + p.r + '행 · ' + p.w + '×' + p.h + ' 칸') : '꺼짐';
    return '<div class="settings-row hwset-row">'
      + '<span class="hwset-dot" style="background:' + (on ? colorOf[w.id] : 'transparent') + ';border-color:' + colorOf[w.id] + '"></span>'
      + '<div class="hwset-name"><div class="settings-row-label">' + sEsc(wName(w)) + '</div>'
      + '<div class="settings-row-desc">' + where + '</div></div>'
      + buildToggle('hwvis-' + id + '-' + w.id, on, "settingsToggleBoardWidget('" + id + "','" + w.id + "')")
      + '</div>';
  }).join('');

  var isMobile = typeof appMenuProfile === 'function' && appMenuProfile() === 'mobile';
  var mobileNote = (isMobile && typeof isMenuVisible === 'function' && !isMenuVisible(id))
    ? '<div class="settings-row-desc hwset-note">이 기기(모바일)에서는 ' + NAME + ' 메뉴가 꺼져 있습니다. '
      + '<a href="#" onclick="setSettingsTab(\'menus\');return false;">메뉴 탭</a>에서 켜면 위젯이 한 줄에 하나씩 쌓여 보입니다.</div>'
    : '';
  // PC 만 — 폰은 격자를 한 줄로 접으므로 배치 편집이 없다
  var editBtn = isMobile ? ''
    : '<button class="btn-primary hwset-edit" onclick="settingsEditBoard(\'' + id + '\')">' + NAME + ' 화면에서 배치 바꾸기</button>';

  return '<div class="settings-section-head" style="margin-top:8px;">' + NAME + ' 위젯</div>'
    + '<div class="settings-row-desc" style="margin-bottom:10px;">'
    + NAME + ' 화면(' + HW_COLS + '×' + HW_ROWS + ' 격자)에 올릴 위젯을 고릅니다. 켜면 빈 칸을 찾아 앉고, 빈 칸이 없으면 다른 위젯을 나눠 자리를 만듭니다.'
    + ' 자리와 크기는 ' + NAME + ' 화면에서 배치 편집을 켜고(아래 단추, 또는 화면 빈 곳 우클릭 › 위젯 배치) 머리글을 끌어 옮기고,'
    + ' 오른쪽 아래 모서리를 끌어 조정합니다. 다른 위젯 위에 놓으면 크기가 달라도 서로 자리를 바꿉니다.'
    + ' Today 와 Recap 은 같은 위젯 목록을 씁니다 — 같은 위젯을 두 화면에 함께 둘 수 있고, 켜고 끄기 · 자리는 화면마다 따로입니다.'
    + ' 이 기기에만 저장됩니다.</div>'
    + mobileNote
    + map
    + '<div class="settings-section-head" style="margin-top:16px;">위젯 목록</div>'
    + list
    + '<div class="hwset-foot">'
    + editBtn
    + '<button class="btn-secondary" onclick="settingsResetBoardWidgets(\'' + id + '\')">' + NAME + ' 배치 기본값으로 되돌리기</button>'
    + '</div>';
}

function settingsToggleBoardWidget(id, wid) {
  var b = settingsBoard(id), NAME = settingsBoardName(id);
  if (!b || typeof hwWithBoard !== 'function' || typeof hwSetVisible !== 'function') return;
  var res = hwWithBoard(b, function () {
    var on = hwVisible(wid);
    // 전부 끄면 화면이 텅 빈다 — 마지막 하나는 남긴다
    if (on && hwVisibleWidgets().length <= 1) return 'last';
    return hwSetVisible(wid, !on) === false ? 'full' : 'ok';
  });
  if (res === 'last') alert('위젯을 모두 끌 수는 없습니다.');
  else if (res === 'full') alert(NAME + ' 격자에 빈 칸이 없습니다. 다른 위젯을 끄거나 ' + NAME + ' 에서 크기를 줄인 뒤 켜 주세요.');
  else if (_hwShrunk && typeof showNbToast === 'function') showNbToast(_hwShrunk + ' 위젯을 줄여 자리를 만들었습니다');
  setSettingsTab(id);
}
function settingsToggleHomeWidget(wid) { settingsToggleBoardWidget('home', wid); }

function settingsResetBoardWidgets(id) {
  var b = settingsBoard(id), NAME = settingsBoardName(id);
  if (!b) return;
  if (!confirm(NAME + ' 위젯의 표시 · 자리 · 칸 크기를 기본값으로 되돌릴까요?')) return;
  // 지우지 않고 빈 배치로 덮는다 — Home 은 키가 없으면 hwLoadLayout 이 옛 v8 배치를 다시 옮겨 온다
  try { localStorage.setItem(b.lkey, '{}'); } catch (e) {}
  if (typeof currentMenu !== 'undefined' && currentMenu === id && typeof window[b.render] === 'function') window[b.render]();
  setSettingsTab(id);
}
function settingsResetHomeWidgets() { settingsResetBoardWidgets('home'); }

function settingsSetMenuProfile(p) {
  settingsState.menuProfile = (p === 'mobile') ? 'mobile' : 'desktop';
  setSettingsTab('menus');
}

function settingsToggleMenu(id) {
  var here = (typeof appMenuProfile === 'function') ? appMenuProfile() : 'desktop';
  var prof = settingsState.menuProfile || here;
  var vis = getMenuVis(prof);
  var ok = setMenuVis(prof, id, vis[id] === false);
  if (!ok) { alert('메뉴를 모두 숨길 수는 없습니다.'); return; }
  setSettingsTab('menus');
}

function settingsResetMenus() {
  var here = (typeof appMenuProfile === 'function') ? appMenuProfile() : 'desktop';
  var prof = settingsState.menuProfile || here;
  try { localStorage.removeItem(MENU_VIS_KEY[prof]); } catch (e) {}
  // 순서도 함께 기본값으로 (표시 여부만 되돌리면 순서가 남아 '기본값'이 아니게 된다)
  try { if (typeof MENU_ORDER_KEY !== 'undefined') localStorage.removeItem(MENU_ORDER_KEY[prof]); } catch (e) {}
  if (prof === here && typeof initSidebar === 'function') {
    initSidebar();
    if (typeof isMenuVisible === 'function' && !isMenuVisible(currentMenu)) navToMenu(appDefaultMenu());
  }
  setSettingsTab('menus');
}

// ── 메뉴 순서 드래그 (라이프휠·만다라트와 같은 tl-* 공용 헬퍼 사용) ──
//  mandalart.js 가 settings.js 보다 먼저 로드되므로 tlGeneric* 를 그대로 쓸 수 있다.
function settingsMenuDragStart(ev, id) {
  if (typeof tlGenericStart === 'function') tlGenericStart(ev, 'menuord', id);
}
function settingsMenuDragOver(ev, row) {
  if (typeof tlGenericOver === 'function') tlGenericOver(ev, 'menuord', row.dataset.menuid);
}
function settingsMenuDragLeave(ev) {
  if (typeof tlDragLeave === 'function') tlDragLeave(ev);
}
function settingsMenuDragEnd() {
  if (typeof tlDragEnd === 'function') tlDragEnd();
}
function settingsMenuDrop(ev, row) {
  ev.preventDefault();
  var drag = (typeof _tlDrag !== 'undefined') ? _tlDrag : null;
  var after = (typeof tlDropIsAfter === 'function') ? tlDropIsAfter(ev) : false;
  if (typeof tlDragEnd === 'function') tlDragEnd();
  if (!drag || drag.type !== 'menuord') return;
  var here = (typeof appMenuProfile === 'function') ? appMenuProfile() : 'desktop';
  var prof = settingsState.menuProfile || here;
  if (typeof moveMenuOrder !== 'function') return;
  if (!moveMenuOrder(prof, drag.id, row.dataset.menuid, after)) return;
  setSettingsTab('menus');
}

function settingsSetNotifDays(v) {
  var n = parseInt(v, 10); if (!(n === 1 || n === 2 || n === 3)) n = 3;
  settingsState.notifDeadlineDays = n;
  localStorage.setItem('app-notif-deadline-days', String(n));
  if (typeof renderHomeNotif === 'function' && document.getElementById('notif-body')) renderHomeNotif();
}

// ── Backup tab ────────────────────────────
function buildTabBackup() {
  var signedIn   = typeof isSignedIn === 'function' && isSignedIn();
  var lastBackup = localStorage.getItem('last-backup-time');
  var lastText   = lastBackup ? '마지막 백업: ' + new Date(lastBackup).toLocaleString('ko-KR') : '백업 기록 없음';
  var autoOn     = typeof autoBackupEnabled !== 'undefined' ? autoBackupEnabled : false;

  // 실제 데이터 개수 세기 (localStorage 기준)
  function cnt(key) {
    try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return Array.isArray(v) ? v.length : (v ? 1 : 0); }
    catch (e) { return 0; }
  }
  var taskCount  = cnt('my-tasklog-data');
  var noteCount  = cnt('my-tasklog-notes');
  var jrnlCount  = cnt('my-tasklog-journal');
  var mdtCount   = cnt('my-tasklog-mandalart');

  return '<div class="backup-stats">'
    + '<div class="backup-stats-title">현재 데이터 현황</div>'
    + '<div class="backup-stats-row">'
    + '<div class="backup-stat"><div class="backup-stat-val">' + taskCount + '개</div><div class="backup-stat-lbl">Task</div></div>'
    + '<div class="backup-stat"><div class="backup-stat-val">' + noteCount + '개</div><div class="backup-stat-lbl">메모</div></div>'
    + '<div class="backup-stat"><div class="backup-stat-val">' + jrnlCount + '개</div><div class="backup-stat-lbl">저널</div></div>'
    + '<div class="backup-stat"><div class="backup-stat-val">' + mdtCount + '개</div><div class="backup-stat-lbl">만다라트</div></div>'
    + '</div>'
    + '<div style="font-size:11px;color:var(--text-3);margin-top:8px;">백업 시 모든 페이지의 입력 데이터와 환경설정이 함께 저장됩니다.</div>'
    + '</div>'
    + '<div class="settings-section-head">내보내기 / 양식</div>'
    + '<div class="settings-row">'
    + '<div><div class="settings-row-label">전체 백업 내보내기 (JSON)</div><div class="settings-row-desc">모든 페이지 데이터 + 환경설정을 .json 파일로 다운로드</div></div>'
    + '<button class="btn-secondary" style="font-size:12px;white-space:nowrap;flex-shrink:0;" onclick="exportJSON()">⬇ 내보내기</button>'
    + '</div>'
    + '<div class="settings-row">'
    + '<div><div class="settings-row-label">엑셀 양식 다운로드 (Task)</div><div class="settings-row-desc">Task · To Do 를 엑셀(.xlsx)로 받아 고친 칸만 [파일로 복원]으로 반영 (받은 그대로 올리면 바뀌는 것 없음)</div></div>'
    + '<button class="btn-secondary" style="font-size:12px;white-space:nowrap;flex-shrink:0;" onclick="downloadTaskExcel()">⬇ 엑셀</button>'
    + '</div>'
    + '<div class="settings-row">'
    + '<div><div class="settings-row-label">엑셀 양식 다운로드 (만다라트)</div><div class="settings-row-desc">연도별 Section · Project 를 엑셀로 받아 고친 뒤 [파일로 복원]에 올리면 그 연도만 바뀝니다</div></div>'
    + '<button class="btn-secondary" style="font-size:12px;white-space:nowrap;flex-shrink:0;" onclick="downloadMandalartExcel()">⬇ 엑셀</button>'
    + '</div>'
    + '<div class="settings-section-head">Google Drive 백업</div>'
    + '<div class="drive-section">'
    + (!signedIn ? '<div class="drive-note">⚠️ Google 로그인 후 Drive 백업을 이용할 수 있습니다.</div>' : '')
    + '<div class="drive-actions">'
    + '<button class="drive-btn primary-btn" ' + (signedIn ? '' : 'disabled') + ' onclick="backupToDrive&&backupToDrive();refreshSettingsBackupStatus()">☁️ 지금 백업</button>'
    + '<button class="drive-btn" ' + (signedIn ? '' : 'disabled') + ' onclick="restoreFromDrive&&restoreFromDrive()">📥 복원</button>'
    + '</div>'
    + '<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 0 0;">'
    + '<div><div class="settings-row-label" style="font-size:12px;">자동 백업</div><div class="settings-row-desc">매시 정각 + 변경 시 Drive에 저장 (시간대별 24개 순환)</div></div>'
    + buildToggle('settings-auto-backup', autoOn, 'settingsToggleAutoBackup()')
    + '</div>'
    + '<div class="drive-status" id="settings-backup-status">' + lastText + '</div>'
    + '</div>'
    + '<div class="settings-section-head">파일로 복원</div>'
    + '<div class="backup-dropzone" onclick="document.getElementById(\'restore-file-input\').click()">'
    + '<div style="font-size:28px;margin-bottom:8px;">📂</div>'
    + '<div style="font-size:13px;font-weight:600;color:var(--text-1);margin-bottom:4px;">백업/엑셀 파일 업로드</div>'
    + '<div style="font-size:11px;color:var(--text-3);">클릭하거나 파일을 드래그해 주세요 (.json 백업 · Task 엑셀 · 만다라트 엑셀 · 일정 가져오기 엑셀)</div>'
    + '<div style="font-size:11px;color:var(--text-3);margin-top:4px;">일정 가져오기 엑셀은 지우는 것 없이 Task·To Do 를 더하고, 있던 항목에는 시간·메모만 채웁니다</div>'
    + '<input type="file" id="restore-file-input" accept=".json,.xlsx" style="display:none;" onchange="handleRestoreFile(this)">'
    + '</div>'
    + '<div class="backup-warn">⚠️ 복원 시 현재 데이터가 덧어씨워집니다. 복원 전 반드시 백업을 먼저 진행하세요.</div>';
}

// ── Helpers ───────────────────────────────
function buildToggle(id, on, onchange) {
  return '<button class="toggle' + (on ? ' on' : '') + '" id="' + id + '" onclick="' + onchange + '"></button>';
}

function settingsToggleKey(key, btnId) {
  settingsState[key] = !settingsState[key];
  var el = document.getElementById(btnId);
  if (el) el.classList.toggle('on', settingsState[key]);
  // 알림 토글은 즉시 저장하고, 켤 때 브라우저 알림 권한을 요청한다
  if (key === 'notifDeadline') localStorage.setItem('app-notif-deadline', settingsState[key] ? '1' : '0');
  if (key === 'notifJournal')  localStorage.setItem('app-notif-journal',  settingsState[key] ? '1' : '0');
  if ((key === 'notifDeadline' || key === 'notifJournal') && settingsState[key]
      && typeof ensureNotifPermission === 'function') ensureNotifPermission();
}

function settingsToggleDark() {
  toggleDarkMode();
  setSettingsTab('display');
}
function settingsSetTheme(dark) {
  if (dark !== settingsState.darkMode) settingsToggleDark();
}
function settingsSetFontSize(val) {
  settingsState.fontSize = val;
  applyFontSize(val);
  localStorage.setItem('app-font-size', val);
  setSettingsTab('display');
}
function settingsSetWeekStart(v) {
  settingsState.weekStart = (v === 'sun') ? 'sun' : 'mon';
  localStorage.setItem('app-week-start', settingsState.weekStart);
  // 보이는 캘린더에 즉시 반영
  if (typeof navToMenu === 'function' && typeof currentMenu !== 'undefined') navToMenu(currentMenu);
}
function settingsToggleAutoBackup() {
  if (!(typeof isSignedIn === 'function' && isSignedIn())) {
    alert('자동 백업을 사용하려면 먼저 Google 로그인을 해주세요! 🔑');
    return;
  }
  if (typeof toggleAutoBackup === 'function') toggleAutoBackup();
  setSettingsTab('backup');
}
function saveSettingsAndClose() {
  localStorage.setItem('app-theme',            settingsState.darkMode ? 'dark' : 'light');
  localStorage.setItem('app-lang',             settingsState.lang);
  localStorage.setItem('app-week-start',       settingsState.weekStart);
  localStorage.setItem('app-notif-deadline',   settingsState.notifDeadline ? '1' : '0');
  localStorage.setItem('app-notif-journal',    settingsState.notifJournal  ? '1' : '0');
  localStorage.setItem('app-font-size',        settingsState.fontSize);
  applyFontSize(settingsState.fontSize);
  closeSettings();
}
function refreshSettingsBackupStatus() {
  setTimeout(function() {
    var el = document.getElementById('settings-backup-status');
    if (!el) return;
    var lb = localStorage.getItem('last-backup-time');
    el.textContent = lb ? '마지막 백업: ' + new Date(lb).toLocaleString('ko-KR') : '백업 없음';
  }, 200);
}

// ── Export / Restore ──────────────────────
// 전체 백업 내보내기 — 모든 페이지 데이터를 통일된 형식으로 다운로드
function exportJSON() {
  if (typeof collectBackupData !== 'function') { alert('백업 모듈을 불러오지 못했습니다.'); return; }
  var data = collectBackupData();
  downloadBackupJSON(data, 'tasklog-backup-' + fmtDateForFile(new Date()) + '.json');
}

// 복원용 빈 양식 다운로드 — 백업 파일과 완전히 동일한 형식
function downloadRestoreTemplate() {
  if (typeof buildRestoreTemplate !== 'function') { alert('백업 모듈을 불러오지 못했습니다.'); return; }
  downloadBackupJSON(buildRestoreTemplate(), 'tasklog-복원양식.json');
}

function exportCSV() {
  if (typeof tasks === 'undefined' || !tasks.length) { alert('내보낼 Task가 없습니다.'); return; }
  var header = ['ID', '이름', '완료', '시작일', '마감일'];
  var rows = tasks.map(function(t) {
    return [t.id, '"' + t.text.replace(/"/g, '""') + '"',
      t.completed ? '완료' : '미완료',
      t.startDate || '', t.dueDateTime ? t.dueDateTime.slice(0, 10) : ''].join(',');
  });
  var csv = '﻿' + header.join(',') + '\n' + rows.join('\n');
  var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'tasklog-tasks-' + fmtDateForFile(new Date()) + '.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// 파일명용 날짜 포맷 (YYYY-MM-DD-HHmm)
function fmtDateForFile(d) {
  d = d || new Date();
  function p(n){ return n < 10 ? '0' + n : '' + n; }
  return d.getFullYear() + '-' + p(d.getMonth()+1) + '-' + p(d.getDate())
    + '-' + p(d.getHours()) + p(d.getMinutes());
}

// JSON 백업/양식 파일에서 복원 (exportJSON · downloadRestoreTemplate 와 같은 형식)
function handleRestoreFile(input) {
  var file = input && input.files && input.files[0];
  if (!file) return;
  // 엑셀 파일이면 전용 변환기로 처리
  if (/\.xlsx?$/i.test(file.name)) {
    if (typeof handleRestoreXlsx === 'function') { handleRestoreXlsx(file, input); }
    else { alert('엑셀 모듈을 불러오지 못했습니다.'); input.value = ''; }
    return;
  }
  var reader = new FileReader();
  reader.onload = function(e) {
    try {
      var data = JSON.parse(e.target.result);
      if (typeof isValidBackup !== 'function' || !isValidBackup(data))
        throw new Error('올바른 백업/양식 파일이 아닙니다');
      var taskN = (typeof backupTaskCount === 'function') ? backupTaskCount(data) : 0;
      if (!confirm('백업 파일의 내용으로 현재 데이터를 덮어씁니다.\n(Task ' + taskN + '개 등 모든 페이지 데이터)\n계속할까요?')) {
        input.value = ''; return;
      }
      var n = applyBackupData(data);   // 통합 복원 엔진 (신규/구버전 형식 모두 지원)
      alert('복원 완료! (' + n + '개 항목) 페이지를 새로고침합니다. ✅');
      location.reload();
    } catch (err) {
      alert('복원 실패: ' + err.message);
    }
    input.value = '';
  };
  reader.readAsText(file);
}

// HTML 이스케이프 (설정 전용 헬퍼)
function sEsc(text) {
  var d = document.createElement('div');
  d.textContent = (text == null) ? '' : String(text);
  return d.innerHTML;
}

// ============================================
//  📅 주 시작 요일 유틸 (설정: 'mon' | 'sun')
//  월간 그리드 캘린더(사이드바·날짜피커·홈 위젯)에서 공통으로 사용
// ============================================
function appWeekStart() {
  var v = (typeof settingsState !== 'undefined' && settingsState.weekStart)
          || localStorage.getItem('app-week-start') || 'mon';
  return v === 'sun' ? 'sun' : 'mon';
}
// 표시 순서의 요일 라벨 배열 (base 기본: 일~토)
function weekDayOrder(base) {
  base = base || ['일','월','화','수','목','금','토'];
  return appWeekStart() === 'mon' ? base.slice(1).concat([base[0]]) : base.slice();
}
// firstDay.getDay()(0=일) → 그리드 앞쪽 빈칸 개수
function weekLeadOffset(dowSun) {
  return appWeekStart() === 'mon' ? (dowSun + 6) % 7 : dowSun;
}
// 표시 컬럼 인덱스(0~6) → 실제 요일(0=일). 주말 색상 판정용
function weekColDow(colIdx) {
  return appWeekStart() === 'mon' ? (colIdx + 1) % 7 : colIdx;
}

// ============================================
//  📅 표시 기간 — WBS · Web · Calendar(목록·연도·검색·Gantt 탭)가 같은 기준을 쓴다
//  이 기기에만 저장한다(FS_DOC_KEYS 에 넣지 말 것). PC 에서 잠깐 여러 해를 봐도 폰은 그대로다.
//  { mode:'year' }                 올해 (기본, 해가 바뀌면 저절로 따라간다)
//  { mode:'years', years:[2024] }  고른 연도들
//  { mode:'range', from, to }      직접 기간 ('YYYY-MM-DD', 빈 값 = 열린 끝)
//  { mode:'all' }                  전체
// ============================================
var APP_PERIOD_KEY = 'app-display-period';
var APP_PERIOD_MENUS = ['wbs', 'cloud', 'gantt'];   // Gantt 는 2026-12-11 에 다시 메뉴가 되었다
var _appPeriodCache = null;

function appPeriod() {
  if (_appPeriodCache) return _appPeriodCache;
  var p = null;
  try { p = JSON.parse(localStorage.getItem(APP_PERIOD_KEY)); } catch (e) {}
  var out = { mode: 'year' };
  if (p && p.mode === 'all') out = { mode: 'all' };
  else if (p && p.mode === 'years' && Array.isArray(p.years) && p.years.length) {
    out = { mode: 'years', years: p.years.map(Number).filter(Boolean).sort(function (a, b) { return a - b; }) };
  } else if (p && p.mode === 'range' && (p.from || p.to)) {
    out = { mode: 'range', from: p.from || '', to: p.to || '' };
  }
  _appPeriodCache = out;
  return out;
}
function appSetPeriod(p) {
  _appPeriodCache = null;
  try { localStorage.setItem(APP_PERIOD_KEY, JSON.stringify(p)); } catch (e) {}
  appPeriodSyncLabel();
  if (typeof currentMenu === 'undefined') return;
  // Web 은 보드만 다시 그린다. 페이지 전체를 그리면 작성칸 초안이 지워진다
  if (currentMenu === 'cloud' && typeof renderNoteBoard === 'function' && document.getElementById('nb-board')) { renderNoteBoard(); return; }
  if (['week', 'calendar'].indexOf(currentMenu) < 0 && APP_PERIOD_MENUS.indexOf(currentMenu) < 0) return;
  var fn = (typeof MENU_RENDERERS !== 'undefined') ? MENU_RENDERERS[currentMenu] : null;
  if (fn && typeof window[fn] === 'function') window[fn]();
}
// 기간을 'YYYY-MM-DD' 구간들로 편다. 전체면 null.
function appPeriodRanges() {
  var p = appPeriod(), y = new Date().getFullYear();
  if (p.mode === 'all') return null;
  if (p.mode === 'range') return [[p.from || '0000-01-01', p.to || '9999-12-31']];
  return (p.mode === 'years' ? p.years : [y]).map(function (v) { return [v + '-01-01', v + '-12-31']; });
}
// range = [시작, 끝] 날짜 문자열. 항목의 구간이 기간과 하루라도 겹치면 보인다. 날짜가 없으면 전체일 때만 보인다.
// open = 아직 끝내지 않은 일. 지금이 들어 있는 기간에서는 지난 일도 남긴다 — 해가 바뀌었다고 밀린 일이 사라지면 안 된다.
function appPeriodHit(range, open) {
  var rs = appPeriodRanges();
  if (!rs) return true;
  if (!range) return false;
  for (var i = 0; i < rs.length; i++) {
    if (range[0] <= rs[i][1] && range[1] >= rs[i][0]) return true;
  }
  if (!open) return false;
  var today = _appDay(new Date());
  if (range[1] >= today) return false;
  return rs.some(function (r) { return r[0] <= today && today <= r[1]; });
}
function _appDay(v) {
  if (!v) return '';
  var d = (v instanceof Date) ? v : new Date(v);
  if (isNaN(d.getTime())) return String(v).slice(0, 10);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
// Task: Start~Due. 한쪽만 있으면 그 하루, 둘 다 없으면 만든 날
function appTaskRange(t) {
  var s = _appDay(t.startDate), e = _appDay(t.dueDateTime);
  if (!s && !e) { var c = _appDay(t.createdAt); return c ? [c, c] : null; }
  s = s || e; e = e || s;
  return s <= e ? [s, e] : [e, s];
}
// To Do: 자기 마감일, 없으면 상위 Task 구간
function appStepRange(task, step) {
  var d = _appDay(step.dueDateTime);
  return d ? [d, d] : appTaskRange(task);
}
function appPeriodLabel() {
  var p = appPeriod();
  if (p.mode === 'all') return '전체';
  if (p.mode === 'years') return p.years.join('·') + '년';
  if (p.mode === 'range') return (p.from || '처음') + ' ~ ' + (p.to || '끝');
  return new Date().getFullYear() + '년';
}
function appPeriodSyncLabel() {
  var el = document.getElementById('topbar-date');
  if (!el || typeof currentMenu === 'undefined' || currentMenu === 'home') return;
  el.textContent = APP_PERIOD_MENUS.indexOf(currentMenu) >= 0 ? ('표시 기간 ' + appPeriodLabel()) : '';
}
// 검색·필터 패널에 넣는 한 줄 — 왜 안 보이는지, 어디서 바꾸는지 알려 준다
function appPeriodNoteHtml() {
  return '<div class="app-period-note"><span>표시 기간</span><b>' + sEsc(appPeriodLabel()) + '</b>'
    + '<button type="button" onclick="appOpenPeriodSettings(event)">변경</button></div>';
}
function appOpenPeriodSettings(ev) {
  if (ev) ev.stopPropagation();
  settingsState.tab = 'display';
  if (document.getElementById('settings-overlay')) setSettingsTab('display');
  else openSettings();
  var el = document.getElementById('set-period');
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
}
// 고를 수 있는 연도: 올해 + Task·메모·만다라트에 있는 연도, 최신순
function appPeriodYearOptions() {
  var ys = {};
  ys[new Date().getFullYear()] = 1;
  function add(r) { if (r) { for (var y = +r[0].slice(0, 4); y <= +r[1].slice(0, 4); y++) ys[y] = 1; } }
  try { if (typeof mdtAllTasks === 'function') mdtAllTasks().forEach(function (t) { add(appTaskRange(t)); }); } catch (e) {}
  try { if (typeof getArchivingNotes === 'function') getArchivingNotes().forEach(function (n) { add(nbMemoRange(n)); }); } catch (e) {}
  try { if (typeof mandalarts !== 'undefined' && Array.isArray(mandalarts)) mandalarts.forEach(function (m) { if (m && m.year) ys[m.year] = 1; }); } catch (e) {}
  return Object.keys(ys).map(Number).filter(function (y) { return y > 1900 && y < 3000; }).sort(function (a, b) { return b - a; });
}

// ── 설정 > 화면 > 표시 기간 ──
function buildPeriodSection() {
  return '<div class="settings-section-head">표시 기간</div>'
    + '<div class="set-period" id="set-period">' + buildPeriodInner() + '</div>';
}
function buildPeriodInner() {
  var p = appPeriod();
  function seg(mode, label) {
    return '<button type="button" class="menuvis-seg' + (p.mode === mode ? ' active' : '') + '" onclick="settingsSetPeriodMode(\'' + mode + '\')">' + label + '</button>';
  }
  var html = '<div class="menuvis-segs">' + seg('year', '올해') + seg('years', '연도 선택') + seg('range', '직접 기간') + seg('all', '전체') + '</div>';
  if (p.mode === 'years') {
    html += '<div class="nb-period-years">' + appPeriodYearOptions().map(function (y) {
      return '<button type="button" class="nb-period-chip' + (p.years.indexOf(y) >= 0 ? ' on' : '') + '" onclick="settingsTogglePeriodYear(' + y + ')">' + y + '년</button>';
    }).join('') + '</div>';
  } else if (p.mode === 'range') {
    function inp(k, ph) {
      return '<input type="text" inputmode="numeric" maxlength="10" class="field-input nb-period-inp" placeholder="' + ph + '" value="' + (p[k] || '') + '"'
        + ' oninput="nbDateMask(this)" onchange="settingsPeriodCommit(this,\'' + k + '\')"'
        + ' onkeydown="if(event.key===\'Enter\'){event.preventDefault();settingsPeriodCommit(this,\'' + k + '\');}">';
    }
    html += '<div class="nb-period-range">' + inp('from', '시작 YYYY-MM-DD') + '<span class="nb-period-sep">~</span>' + inp('to', '종료 YYYY-MM-DD') + '</div>';
  }
  html += '<div class="settings-row-desc set-period-desc">WBS · Web · Gantt와 WEEK · CALENDAR의 검색에 적용됩니다. 달력 칸은 보는 날짜를 그대로 보여 줍니다. 끝내지 않은 지난 일은 기간 밖이어도 WBS · Web · Gantt에 남습니다. 이 기기에만 저장됩니다.</div>';
  return html;
}
function _settingsPeriodRefresh() {
  // 설정 › 화면, 그리고 PC 우클릭 메뉴(layout.js tlPm*)의 같은 칸
  ['set-period', 'tl-pm-period'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = buildPeriodInner();
  });
  var v = document.getElementById('tl-pm-period-val');
  if (v) v.textContent = appPeriodLabel();
  if (typeof tlPmFit === 'function') tlPmFit();
}
function settingsSetPeriodMode(mode) {
  var y = new Date().getFullYear(), cur = appPeriod(), next = { mode: mode };
  if (mode === 'years') next.years = (cur.mode === 'years') ? cur.years : [y];
  if (mode === 'range') {
    next.from = (cur.mode === 'range') ? cur.from : (y + '-01-01');
    next.to   = (cur.mode === 'range') ? cur.to   : (y + '-12-31');
  }
  appSetPeriod(next);
  _settingsPeriodRefresh();
}
function settingsTogglePeriodYear(y) {
  var cur = appPeriod();
  var years = (cur.mode === 'years') ? cur.years.slice() : [];
  var i = years.indexOf(y);
  if (i >= 0) { if (years.length === 1) return; years.splice(i, 1); }   // 한 해는 남긴다
  else years.push(y);
  appSetPeriod({ mode: 'years', years: years });
  _settingsPeriodRefresh();
}
// 칸을 떠나거나 Enter 에서 확정. 덜 적었으면 빨갛게만 두고 지우지 않는다.
function settingsPeriodCommit(el, which) {
  var v = (el.value || '').trim();
  if (v !== '' && !nbDateValid(v)) { el.classList.add('is-bad'); return; }
  var cur = appPeriod();
  var next = { mode: 'range', from: cur.from || '', to: cur.to || '' };
  next[which] = v;
  if (next.from && next.to && next.from > next.to) { var t = next.from; next.from = next.to; next.to = t; }
  appSetPeriod(next);
  // 다음 칸으로 옮겨 간 포커스를 잃지 않게 값만 맞춘다
  var vEl = document.getElementById('tl-pm-period-val');
  if (vEl) vEl.textContent = appPeriodLabel();
  var inputs = document.querySelectorAll('#set-period .nb-period-inp');
  if (inputs.length !== 2) inputs = document.querySelectorAll('#tl-pm-period .nb-period-inp');
  if (inputs.length === 2) {
    if (document.activeElement !== inputs[0]) inputs[0].value = next.from;
    if (document.activeElement !== inputs[1]) inputs[1].value = next.to;
  }
}
