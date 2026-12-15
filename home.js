// ============================================
//  🏠 홈 페이지 — 7위젯 대시보드
// ============================================

var homeCalYear  = new Date().getFullYear();
var homeCalMonth = new Date().getMonth();
var homeCalView  = 'monthly'; // 'monthly' | 'weekly'
var homeCalWeekStart = (function() {
  var d = new Date(); d.setHours(0,0,0,0);
  d.setDate(d.getDate() - d.getDay()); // 이번 주 일요일
  return d;
})();

// 지침 기준 Section/색상
var HOME_SECTIONS = ['건강','커리어','재정','관계','성장','여가','환경','내면'];
var HOME_SEC_COLORS = ['#22C08B','#4F6EF7','#F5A623','#E05C7A','#A78BFA','#34D399','#38BDF8','#FB923C'];

// 캘린더 위젯에서 현재 선택된 날짜 (기본: 오늘)
var homeCalSelectedKey = fmtKey(new Date());

// 카드 껍데기 — 배치(place)가 오면 격자 위치를 인라인으로 박아 준다
//  2026-12-14 Notion 컨셉(사용자 요청): 상자 없이 제목이 내용 위에 나와 있고, 제목 줄 오른쪽에 도구 단추(#<id>-tools).
//  도구는 위젯을 그리는 함수가 hwTools(id, html) 로 채운다 — 쓸 일이 있는 도구만 둔다.
function buildCardShell(id, title, navTarget, bodyId, place) {
  var header = '';
  if (title) {
    var titleHtml = navTarget
      ? '<span class="card-title card-title-link" onclick="navToMenu(\x27' + navTarget + '\x27)">' + title + '</span>'
      : '<span class="card-title">' + title + '</span>';
    header = '<div class="card-header">' + titleHtml + '<div class="nt-tools" id="' + id + '-tools"></div></div>';
  }
  var st = place
    ? ' style="grid-column:' + place.c + ' / span ' + place.w + ';grid-row:' + place.r + ' / span ' + place.h + ';"'
    : '';
  return '<div class="card" id="' + id + '"' + st + '>'
    + header
    + '<div id="' + bodyId + '"></div>'
    + '</div>';
}

// ── 1. 알림 위젯 ──────────────────────────
// 마감 알림 시점(D-3/2/1) · 토글 상태
function notifThreshold() {
  var v = parseInt(localStorage.getItem('app-notif-deadline-days'), 10);
  return (v === 1 || v === 2 || v === 3) ? v : 3;
}
function notifDeadlineOn() { return localStorage.getItem('app-notif-deadline') !== '0'; }
function notifJournalOn()  { return localStorage.getItem('app-notif-journal')  !== '0'; }

function renderHomeNotif() {
  var el = document.getElementById('notif-body');
  if (!el) return;
  var items = [];
  var today = new Date(); today.setHours(0,0,0,0);
  var thr = notifThreshold();

  // 이름 정리 + 마감일 M/D 표기
  function _cleanName(name) { return String(name || '').replace(/^\[\d{6}\]\s*/, ''); }
  function _dueMD(d) { return (d.getMonth() + 1) + '/' + d.getDate(); }

  // 마감일 하루 전(D-1)부터 알림: 모든 Task + 모든 To Do(하위 단계)
  if (typeof tasks !== 'undefined' && notifDeadlineOn()) {
    tasks.forEach(function(t) {
      // 1) Task 본체
      if (!t.completed && t.dueDateTime) {
        var dueT = new Date(t.dueDateTime); dueT.setHours(0,0,0,0);
        var diffT = Math.round((dueT - today) / 86400000);
        if (diffT <= thr) {
          items.push({ type:'danger', text: _cleanName(t.text), due: _dueMD(dueT), overdue: diffT < 0, taskId: t.id, _d: diffT });
        }
      }
      // 2) 하위 To Do (steps)
      (t.steps || []).forEach(function(s) {
        if (s.completed || !s.dueDateTime) return;
        var dueS = new Date(s.dueDateTime); dueS.setHours(0,0,0,0);
        var diffS = Math.round((dueS - today) / 86400000);
        if (diffS <= thr) {
          items.push({ type:'danger', text: '☑ ' + _cleanName(s.text), due: _dueMD(dueS), overdue: diffS < 0, taskId: t.id, _d: diffS });
        }
      });
    });
    // 급한 순(지난 것 → 오늘 → 내일) 정렬
    items.sort(function(a, b){ return (a._d||0) - (b._d||0); });
  }
  var dow = today.getDay();
  if (notifJournalOn() && (dow === 0 || dow >= 4)) {
    items.push({ type:'warning', text: 'Write this week\'s review', action: "navToMenu('journal')" });
  }
  if (items.length === 0) {
    el.innerHTML = emptyWidget('✓', '');
    return;
  }
  el.innerHTML = items.map(function(item) {
    var cls = item.type === 'danger' ? 'notif-danger' : 'notif-warning';
    var onclick = item.taskId
      ? 'onclick="openDetailPanel(' + item.taskId + ')"'
      : (item.action ? 'onclick="' + item.action + '"' : '');
    // 마감일: 오른쪽 정렬 · M/D 표기 · 기한 지남=빨강, 남음=초록
    var dueHtml = item.due
      ? '<span class="notif-due" style="color:' + (item.overdue ? 'var(--danger)' : 'var(--success)') + ';">' + hwEsc(item.due) + '</span>'
      : '';
    return '<div class="notif-card ' + cls + '" ' + onclick + '>'
      + '<span class="notif-text">' + hwEsc(item.text) + '</span>' + dueHtml + '</div>';
  }).join('');
}

// ── 2. 캘린더 위젯 ────────────────────────
//  2026-11-11 사용자 요청: 구글 캘린더 연동을 없애고, TaskLog 의 월 달력 + 고른 날의 세부 내역으로 바꿨다.
//  · 점 = Calendar 의 월 탭과 같은 항목(Task · To Do) — calpage.js 의 calCollectItems · calItemVisible 을 그대로 쓴다.
//    그래서 Calendar 표시 메뉴의 Task · To Do · 완료 · Section 필터가 여기에도 똑같이 걸린다.
//  · 날짜를 누르면 아래에 그 날의 Task · To Do 가 나오고, 누르면 Task 수정 창이 열린다.
//  · 달 이름을 누르면 Calendar 월 탭으로 간다.
function renderHomeCalendar() {
  var el = document.getElementById('cal-body');
  if (!el) return;
  // Schedule 위젯이 떠 있으면 고른 날의 목록은 그쪽이 보여 준다(2026-12-14) — 없을 때만 달력 아래에 목록
  var withList = !document.getElementById('sched-body');
  el.innerHTML = ((homeCalView === 'weekly') ? buildWeeklyCalGrid() : buildMonthlyCalGrid())
    + (withList ? '<div class="cal-detail" id="cal-detail"></div>' : '');
  renderCalDetail();
  calAttachAutoScale();
}

// 달력 아래 목록 — 고른 날짜의 Task · To Do (끝낸 것은 아래로, 흐리게)
function renderCalDetail() {
  var el = document.getElementById('cal-detail');
  if (!el) return;
  var p = homeCalSelectedKey.split('-');
  var dt = new Date(+p[0], +p[1] - 1, +p[2]);
  var dayStr = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][dt.getDay()] + ', ' + NT_MONTHS[dt.getMonth()] + ' ' + dt.getDate();

  var items = collectDayItems(homeCalSelectedKey);
  var html = '<div class="cal-detail-header">' + dayStr
    + '<span class="cal-detail-count">' + items.length + '</span></div>';
  if (!items.length) {
    html += '';
  } else {
    html += '<div class="cal-detail-list">' + items.map(function (it) {
      var time = (it.anchor === 'bar' && it.end - it.date > 86400000) ? 'Span'
        : it.hasTime ? String(it.date.getHours()).padStart(2, '0') + ':' + String(it.date.getMinutes()).padStart(2, '0')
        : 'All day';
      // 2026-12-14 사용자 요청: 끝낸 것은 취소선 대신 맨 앞 네모에 체크. 모양은 참고 페이지의 Schedule(시각 │ 옅은 색 막대)
      //  네모를 누르면 완료 / 취소(목록 체크와 같은 toggleComplete · toggleStep), 줄을 누르면 예전처럼 Task 창
      var sid = it.kind === 'step' ? ',\'' + hwEsc(String(it.stepId)) + '\'' : '';
      return '<div class="cal-detail-item hcal-item' + (it.done ? ' is-done' : '') + '" style="--hc:' + hwEsc(it.color) + ';"'
        + ' role="button" tabindex="0" onclick="openDetailPanel(' + it.taskId + ')"'
        + ' onkeydown="if(event.key===\'Enter\')openDetailPanel(' + it.taskId + ')">'
        + '<button type="button" class="hcal-chk' + (it.done ? ' is-on' : '') + '" role="checkbox" aria-checked="' + (it.done ? 'true' : 'false') + '"'
        +   ' title="' + (it.done ? 'Mark not done' : 'Mark done') + '" onclick="homeCalToggle(event,' + it.taskId + sid + ')">'
        +   '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 6.3l2.2 2.2 4.6-4.8"/></svg></button>'
        + '<span class="cal-detail-time">' + time + '</span>'
        + '<span class="hcal-pill"><span class="cal-detail-text">' + hwEsc(it.title)
        + (it.parent ? '<span class="hcal-parent">' + hwEsc(it.parent) + '</span>' : '')
        + '</span></span></div>';
    }).join('') + '</div>';
  }
  el.innerHTML = html;
}

// 목록의 네모 — Task 는 toggleComplete, To Do 는 toggleStep (id 는 저장된 값의 형을 그대로 넘긴다: toggleStep 은 === 로 찾는다)
function homeCalToggle(ev, taskId, stepId) {
  if (ev) { ev.stopPropagation(); ev.preventDefault(); }
  var t = (typeof tasks !== 'undefined') ? tasks.find(function (x) { return x.id === taskId; }) : null;
  if (!t) return;
  if (stepId == null) { if (typeof toggleComplete === 'function') toggleComplete(t.id); }
  else {
    var st = (t.steps || []).find(function (x) { return String(x.id) === String(stepId); });
    if (st && typeof toggleStep === 'function') toggleStep(t.id, st.id);
  }
  if (document.getElementById('cal-detail')) renderCalDetail();
}
// ── Schedule (2026-12-14, Notion 시안) — 달력에서 고른 날(기본 오늘)의 Task · To Do 를 표로 ──
//  칸: 체크 │ 시각 │ 이름 │ 상위 Task │ Section │ 수행 시간. 도구: Filter(끝낸 것 숨기기) · Sort(시각 ↔ 이름) · 검색 · New(그 날 Task)
var _sch = { hideDone: false, sort: 'time', q: '', searching: false };
function _schSet(k) {
  if (k === 'hideDone') _sch.hideDone = !_sch.hideDone;
  else if (k === 'sort') _sch.sort = _sch.sort === 'time' ? 'name' : 'time';
  else if (k === 'search') { _sch.searching = !_sch.searching; if (!_sch.searching) _sch.q = ''; }
  renderHomeScheduleWidget();
  if (k === 'search' && _sch.searching) { var i = document.getElementById('sched-q'); if (i) i.focus(); }
}
function _schQuery(v) { _sch.q = v; _schRows(); }
function _schNew() { if (typeof openNewTaskPanel === 'function') openNewTaskPanel(null, { date: homeCalSelectedKey, due: homeCalSelectedKey }); }
function _schOpen(taskId, stepId) {
  if (stepId != null && typeof tlOpenStep === 'function') tlOpenStep(taskId, stepId);
  else if (typeof openDetailPanel === 'function') openDetailPanel(taskId);
}
function renderHomeScheduleWidget() {
  var el = document.getElementById('sched-body');
  if (!el) return;
  var p = homeCalSelectedKey.split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]);
  var isToday = homeCalSelectedKey === fmtKey(new Date());
  var label = (isToday ? 'Today · ' : '') + ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][dt.getDay()] + ', ' + NT_MONTHS[dt.getMonth()] + ' ' + dt.getDate();
  // 2026-12-14 사용자 요청: 날짜 글(Today · 요일 · 날짜)을 뺐다 — 고른 날은 Calendar 위젯에 칠해진다
  hwTools('sched-widget', ntBtn('Filter', "_schSet('hideDone')", { ico: NT_ICO.filter, on: _sch.hideDone, title: _sch.hideDone ? 'Showing open items only' : 'Hide done items' })
    + ntBtn(_sch.sort === 'time' ? 'Time' : 'Name', "_schSet('sort')", { ico: NT_ICO.sort, title: 'Sort by time or name' })
    + ntBtn('', "_schSet('search')", { ico: NT_ICO.search, aria: 'Search', on: _sch.searching })
    + '<button type="button" class="nt-new" onclick="_schNew()">New</button>');
  el.innerHTML = (_sch.searching ? '<input type="search" class="nt-search" id="sched-q" aria-label="Search" value="' + hwEsc(_sch.q) + '" oninput="_schQuery(this.value)" onkeydown="if(event.key===\'Escape\'){_schSet(\'search\')}">' : '')
    + '<div class="nt-table" role="table" aria-label="Schedule">'
    +   '<div class="nt-tr nt-th" role="row"><span role="columnheader"></span><span role="columnheader">Time</span><span role="columnheader">Name</span><span role="columnheader">Task</span><span role="columnheader">Section</span><span role="columnheader" class="nt-r">Worked</span></div>'
    +   '<div id="sched-rows"></div>'
    + '</div>'
    + '<button type="button" class="nt-add" onclick="_schNew()">' + NT_ICO.plus + '<span>New</span></button>';
  _schRows();
}
function _schRows() {
  var box = document.getElementById('sched-rows');
  if (!box) return;
  var items = collectDayItems(homeCalSelectedKey);
  if (_sch.hideDone) items = items.filter(function (it) { return !it.done; });
  var q = String(_sch.q || '').trim().toLowerCase();
  if (q) items = items.filter(function (it) { return (String(it.title) + ' ' + String(it.parent || '')).toLowerCase().indexOf(q) >= 0; });
  if (_sch.sort === 'name') items = items.slice().sort(function (a, b) { return String(a.title).localeCompare(String(b.title), 'ko'); });
  box.innerHTML = items.map(function (it) {
    var task = (typeof tasks !== 'undefined') ? tasks.find(function (t) { return t.id === it.taskId; }) : null;
    var step = (task && it.kind === 'step') ? (task.steps || []).find(function (s) { return String(s.id) === String(it.stepId); }) : null;
    var link = (task && typeof mdtLinkOf === 'function') ? mdtLinkOf(task) : null;
    var sec = link && link.sgText ? link.sgText : '';
    var time = (it.anchor === 'bar' && it.end - it.date > 86400000) ? 'Span'
      : it.hasTime ? String(it.date.getHours()).padStart(2, '0') + ':' + String(it.date.getMinutes()).padStart(2, '0') : 'All day';
    var worked = (step && typeof stepSlotMin === 'function' && stepSlotMin(step) > 0) ? fmtWorkMin(stepSlotMin(step)) : '';
    var sid = it.kind === 'step' ? ',\'' + hwEsc(String(it.stepId)) + '\'' : '';
    var open = '_schOpen(' + it.taskId + (it.kind === 'step' ? ',\'' + hwEsc(String(it.stepId)) + '\'' : '') + ')';
    return '<div class="nt-tr' + (it.done ? ' is-done' : '') + '" role="row" style="--hc:' + hwEsc(it.color) + '" onclick="' + open + '">'
      + '<span role="cell"><button type="button" class="hcal-chk nt-chk' + (it.done ? ' is-on' : '') + '" role="checkbox" aria-checked="' + (it.done ? 'true' : 'false') + '"'
      +   ' aria-label="' + (it.done ? 'Mark not done' : 'Mark done') + '" onclick="homeCalToggle(event,' + it.taskId + sid + ');renderHomeScheduleWidget()">'
      +   '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 6.3l2.2 2.2 4.6-4.8"/></svg></button></span>'
      + '<span role="cell" class="nt-muted nt-num">' + time + '</span>'
      + '<span role="cell" class="nt-name">' + hwEsc(it.title) + '</span>'
      + '<span role="cell" class="nt-muted nt-ell">' + hwEsc(it.kind === 'step' ? (it.parent || '') : '') + '</span>'
      + '<span role="cell">' + (sec ? '<span class="nt-tag">' + hwEsc(sec) + '</span>' : '') + '</span>'
      + '<span role="cell" class="nt-muted nt-num nt-r">' + worked + '</span>'
      + '</div>';
  }).join('');
}

// Calendar 페이지와 같은 항목·같은 표시 규칙 (calpage.js 는 home.js 뒤에 로드되지만 부를 때는 이미 있다)
function homeCalItems() {
  if (typeof calCollectItems !== 'function') return [];
  var show = (typeof calShow === 'function') ? calShow() : null;
  return calCollectItems().filter(function (it) {
    return !show || typeof calItemVisible !== 'function' || calItemVisible(it, show);
  });
}
function _homeCalEnd(it) { return it.end || new Date(it.date.getTime() + 1); }

// 달 이름 · 위젯 제목 → Calendar 월 탭 (보던 달로)
function homeCalOpen() {
  var key = homeCalYear + '-' + String(homeCalMonth + 1).padStart(2, '0') + '-01';
  if (homeCalSelectedKey.slice(0, 7) === key.slice(0, 7)) key = homeCalSelectedKey;
  navToMenu('calendar');
  if (typeof calGoDate === 'function') calGoDate(key, 'month');
}

// ── 위젯 크기에 맞춰 달력이 늘고 준다 ──────────────────
//  칸 크기·간격·글자 크기를 고정값으로 두면, 위젯을 넓히면 여백만 커지고
//  좁히면 숫자가 서로 붙는다. 남은 자리를 재서 한 칸의 크기를 먼저 정하고,
//  글자와 간격을 그 칸에 비례해 맞춘다.
var _calRO = null;

// 위젯이 격자에서 '한 칸(1행)'만 차지했을 때 달력 격자가 가졌을 높이.
//  그 값을 상한으로 삼아, 위젯을 더 늘려도 달력은 그대로 두고
//  늘어난 세로는 아래 일정 목록이 가져가게 한다.
// 바디의 안쪽 높이 — clientHeight 는 위아래 여백을 포함하므로 빼 준다.
// (이걸 빼먹으면 달력에 여백만큼 더 주게 돼 카드 밖으로 밀려난다)
function calInnerH(body) {
  var cs = getComputedStyle(body);
  return body.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
}

function calBaseGridH(body, headH) {
  var card = body.closest ? body.closest('.card') : null;
  var homeGrid = document.getElementById('home-grid');
  if (!card || !homeGrid) return null;
  var rows = getComputedStyle(homeGrid).gridTemplateRows.split(' ')
    .map(parseFloat).filter(function (n) { return !isNaN(n); });
  if (!rows.length) return null;
  var p = (typeof hwPlace === 'function') ? hwPlace(card.id) : null;
  var rowH = (p && rows[p.r - 1]) ? rows[p.r - 1] : rows[0];
  // 카드가 달력 말고 쓰는 높이(카드 머리글 + 바디 안쪽 여백)
  var chrome = card.getBoundingClientRect().height - calInnerH(body);
  return Math.max(80, rowH - chrome - headH);
}

function calSyncScale() {
  var body = document.getElementById('cal-body');
  if (!body) return;
  var grid = body.querySelector('.cal-grid');
  if (!grid) return;

  // 달력 격자는 '한 칸(1×1)'에 들어갈 만큼만 쓴다.
  //  위젯을 세로로 늘려도 달력은 그대로 두고, 늘어난 만큼은 아래 일정 목록이 가져간다.
  var head = body.querySelector('.cal-header');
  var detail = body.querySelector('.cal-detail');
  // 머리글은 아래쪽 바깥여백까지 자리를 차지한다 (offsetHeight 에는 안 잡힌다)
  var headH = head ? (head.offsetHeight + (parseFloat(getComputedStyle(head).marginBottom) || 0)) : 0;
  var availW = body.clientWidth;
  var roomH = calInnerH(body) - headH;            // 격자 + 목록이 나눠 쓸 높이
  if (availW <= 0 || roomH <= 0) return;

  // 폰은 격자를 한 줄로 접어 카드가 내용만큼 늘어난다 — 행 높이가 없으므로 달력은 폭에 맞춘
  //  높이로 두고, 그 아래에 고른 날의 내역을 늘 보여 준다 (2026-11-11 사용자 요청).
  var stacked = window.innerWidth <= 768;
  // 아래 목록이 없으면(Schedule 위젯이 떠 있을 때) 달력이 칸 전체를 쓴다 (2026-12-14)
  var base = (stacked || !detail) ? null : calBaseGridH(body, headH);
  var availH = stacked ? Math.round(availW / 7 * 5.2) : (base ? Math.min(base, roomH) : roomH);
  // 1칸 높이면 달력이 다 쓰고 남는 게 없다 → 목록은 아예 접는다.
  // (억지로 끼워 넣으면 날짜 한 줄이 카드 밖으로 밀려난다)
  var CAL_DETAIL_MIN = 44;
  var showDetail = stacked || (roomH - availH) >= CAL_DETAIL_MIN;
  if (detail) detail.style.display = showDetail ? '' : 'none';
  if (!showDetail) availH = roomH;
  if (availH <= 0) return;

  // 격자는 요일 한 줄 + 주 N줄. 셀 개수로 몇 주인지 되짚는다.
  var cells = grid.querySelectorAll('.cal-cell').length;
  var weeks = Math.max(1, Math.round(cells / 7));

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // 주 행은 남는 높이를 나눠 갖는다(CSS 가 1fr 로 처리). 여기서는 그 한 줄이
  // 몇 px 이 되는지를 먼저 알아야 글자 크기를 거기에 맞출 수 있다.
  // 간격이 높이에 영향을 주고 높이가 다시 간격을 정하므로, 두 번 돌려 수렴시킨다.
  var dowEl = grid.querySelector('.cal-dh');
  var dowH = dowEl ? dowEl.getBoundingClientRect().height : 14;
  var gap = 2, unit = 0, cw = 0, ch = 0;
  for (var pass = 0; pass < 2; pass++) {
    cw = (availW - gap * 6) / 7;
    ch = (availH - dowH - gap * weeks) / weeks;
    unit = Math.max(6, Math.min(cw, ch));
    gap = clamp(unit * 0.05, 1, 5);
  }

  var fsNum = clamp(unit * 0.42, 7, 20);
  var fsDow = clamp(unit * 0.34, 6, 15);
  // 오늘 표시 원이 한 칸보다 크면 삐져나온다 → 칸 크기로도 한 번 더 막는다
  var today = clamp(Math.min(fsNum * 1.55, unit * 0.86), 12, 32);
  var dot   = clamp(unit * 0.09, 2.5, 8);
  var fsHead = clamp(unit * 0.36, 9, 15);

  // 값이 그대로면 손대지 않는다 (ResizeObserver 가 헛돌지 않도록)
  var sig = [gap, fsNum, fsDow, today, dot, fsHead, availH].map(function (n) { return n.toFixed(2); }).join('|');
  if (body.dataset.calSig === sig) return;
  body.dataset.calSig = sig;

  // 격자 높이를 못 박는다 → 남는 세로는 아래 일정 목록 몫이 된다
  // 소수점이 올림되면 1px 이 카드 밖으로 나간다 → 내림한다
  grid.style.height = Math.floor(availH) + 'px';

  body.style.setProperty('--cal-gap',     gap.toFixed(2) + 'px');
  body.style.setProperty('--cal-fs',      fsNum.toFixed(2) + 'px');
  body.style.setProperty('--cal-fs-dow',  fsDow.toFixed(2) + 'px');
  body.style.setProperty('--cal-today',   today.toFixed(2) + 'px');
  body.style.setProperty('--cal-dot',     dot.toFixed(2) + 'px');
  body.style.setProperty('--cal-fs-head', fsHead.toFixed(2) + 'px');
}

function calAttachAutoScale() {
  var body = document.getElementById('cal-body');
  if (!body) return;
  if (_calRO) { try { _calRO.disconnect(); } catch (e) {} _calRO = null; }
  delete body.dataset.calSig;
  calSyncScale();
  // 창 크기 변경·사이드바 변화 등 어디서 흔들려도 따라오게 한다.
  if (typeof ResizeObserver === 'function') {
    _calRO = new ResizeObserver(function () { calSyncScale(); });
    _calRO.observe(body);
  }
}

// ResizeObserver 는 프레임을 그릴 때 도는데, 창 크기 변경은 그것만 믿기엔
// 늦게 반영되는 환경이 있다(구형 WebView 등) → resize 도 함께 듣는다.
(function watchCalResize() {
  var t = null;
  window.addEventListener('resize', function () {
    if (!document.getElementById('cal-body')) return;
    if (t) clearTimeout(t);
    t = setTimeout(calSyncScale, 100);
  });
})();

// 날짜별 점 — Task · To Do (Calendar 월 탭과 같은 항목). 막대 Task 는 걸친 날마다 찍는다.
//  끝낸 것은 흐린 점으로, 안 끝낸 것을 앞에 둔다.
function collectDueDotsMap(rangeStart, rangeEnd) {
  var dotMap = {};
  homeCalItems().forEach(function (it) {
    var end = _homeCalEnd(it);
    if (it.date > rangeEnd || end <= rangeStart) return;
    var d = new Date(Math.max(it.date.getTime(), rangeStart.getTime()));
    d.setHours(0, 0, 0, 0);
    for (var n = 0; d < end && d <= rangeEnd && n < 62; n++) {
      var k = fmtKey(d);
      (dotMap[k] = dotMap[k] || []).push({ c: it.color, done: it.done });
      d.setDate(d.getDate() + 1);
    }
  });
  Object.keys(dotMap).forEach(function (k) {
    dotMap[k].sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0); });
  });
  return dotMap;
}

function buildCalHeader(label) {
  // Notion 식: 달 이름 · ‹ Today › 를 제목 줄 도구 칸에 (2026-12-14). 도구 칸이 없는 곳만 예전 머리
  if (document.getElementById('cal-widget-tools')) {
    hwTools('cal-widget', ntBtn(label, 'homeCalOpen()', { cls: 'is-label', title: 'Open in Calendar' })
      + ntBtn('', 'homeCalPrev()', { ico: NT_ICO.prev, aria: 'Previous' }) + ntBtn('Today', 'homeCalToday()')
      + ntBtn('', 'homeCalNext()', { ico: NT_ICO.next, aria: 'Next' }));
    return '';
  }
  return '<div class="cal-header">'
    + '<div style="display:flex;align-items:center;gap:6px;">'
    + '<button class="cal-arrow" onclick="homeCalPrev()" aria-label="Previous">‹</button>'
    + '<button type="button" class="cal-month-label hcal-open" onclick="homeCalOpen()" title="Open in Calendar">' + label + '</button>'
    + '<button class="cal-arrow" onclick="homeCalNext()" aria-label="Next">›</button>'
    + '</div>'
    + '</div>';
}

function buildCalDayCell(dt, todayStr, dotMap, year, month, day) {
  var dow = dt.getDay();
  var key = fmtKey(dt);
  var isToday = key === todayStr;
  var isSelected = key === homeCalSelectedKey;
  var dots = dotMap[key] || [];
  var cls = 'cal-cell' + (isToday?' today':'') + (isSelected?' selected':'') + (dow===0?' sun':dow===6?' sat':'');
  var dotsHtml = '';
  if (dots.length > 0) {
    dotsHtml = '<div class="cal-dots">';
    dots.slice(0,3).forEach(function(d){
      dotsHtml += '<div class="cal-dot' + (d.done ? ' is-done' : '') + '" style="background:' + d.c + ';"></div>';
    });
    if (dots.length>3) dotsHtml += '<span style="font-size:8px;color:var(--text-3);line-height:5px;">+'+(dots.length-3)+'</span>';
    dotsHtml += '</div>';
  }
  return '<div class="' + cls + '" onclick="selectCalDate(' + year + ',' + month + ',' + day + ')">'
    + '<span class="cal-num">' + day + '</span>' + dotsHtml + '</div>';
}

function buildMonthlyCalGrid() {
  var year = homeCalYear, month = homeCalMonth;
  var today = new Date();
  var DAY_KO = ((typeof weekDayOrder === 'function') ? weekDayOrder() : ['일','월','화','수','목','금','토']).map(function (d) { return NT_DOW_KO_EN[d] || d; });

  var rangeStart = new Date(year, month, 1);
  var rangeEnd   = new Date(year, month+1, 0, 23, 59, 59);
  var dotMap = collectDueDotsMap(rangeStart, rangeEnd);

  var firstDay = new Date(year, month, 1).getDay();
  var lead = (typeof weekLeadOffset === 'function') ? weekLeadOffset(firstDay) : firstDay;
  var daysInMonth = new Date(year, month+1, 0).getDate();
  var prevLast = new Date(year, month, 0).getDate();

  var html = buildCalHeader(NT_MONTHS[month] + ' ' + year);
  html += '<div class="cal-grid">';

  DAY_KO.forEach(function(d) { html += '<div class="cal-dh">' + d + '</div>'; });

  for (var i = 0; i < lead; i++) {
    html += '<div class="cal-cell dim"><span class="cal-num">' + (prevLast - lead + 1 + i) + '</span></div>';
  }

  var todayStr = fmtKey(today);
  for (var d = 1; d <= daysInMonth; d++) {
    var dt = new Date(year, month, d);
    html += buildCalDayCell(dt, todayStr, dotMap, year, month, d);
  }

  var filled = lead + daysInMonth;
  var remain = (7 - (filled % 7)) % 7;
  for (var j = 1; j <= remain; j++) {
    html += '<div class="cal-cell dim"><span class="cal-num">' + j + '</span></div>';
  }
  html += '</div>';
  return html;
}

function buildWeeklyCalGrid() {
  var DAY_KO = ['S','M','T','W','T','F','S'];
  var start = new Date(homeCalWeekStart);
  var end = new Date(start); end.setDate(end.getDate()+6); end.setHours(23,59,59,999);
  var today = new Date();
  var todayStr = fmtKey(today);

  var dotMap = collectDueDotsMap(start, end);

  var label;
  if (start.getMonth() === end.getMonth()) {
    label = NT_MONTHS[start.getMonth()] + ' ' + start.getDate() + '–' + end.getDate();
  } else {
    label = (start.getMonth()+1) + '/' + start.getDate() + ' – ' + (end.getMonth()+1) + '/' + end.getDate();
  }

  var html = buildCalHeader(label);
  html += '<div class="cal-grid cal-grid-weekly">';
  DAY_KO.forEach(function(d) { html += '<div class="cal-dh">' + d + '</div>'; });

  for (var i = 0; i < 7; i++) {
    var dt = new Date(start); dt.setDate(start.getDate()+i);
    html += buildCalDayCell(dt, todayStr, dotMap, dt.getFullYear(), dt.getMonth(), dt.getDate());
  }
  html += '</div>';
  return html;
}

function homeCalPrev() {
  if (homeCalView === 'weekly') { homeCalWeekStart.setDate(homeCalWeekStart.getDate()-7); }
  else { homeCalMonth--; if(homeCalMonth<0){homeCalMonth=11;homeCalYear--;} }
  renderHomeCalendar();
}
function homeCalNext() {
  if (homeCalView === 'weekly') { homeCalWeekStart.setDate(homeCalWeekStart.getDate()+7); }
  else { homeCalMonth++; if(homeCalMonth>11){homeCalMonth=0;homeCalYear++;} }
  renderHomeCalendar();
}
function homeCalSetView(v) { homeCalView=v; renderHomeCalendar(); }
function homeCalToday() {
  var d = new Date(); homeCalYear = d.getFullYear(); homeCalMonth = d.getMonth(); homeCalSelectedKey = fmtKey(d);
  homeCalWeekStart = new Date(d); homeCalWeekStart.setHours(0,0,0,0); homeCalWeekStart.setDate(d.getDate() - d.getDay());
  renderHomeCalendar(); if (typeof renderHomeScheduleWidget === 'function') renderHomeScheduleWidget();
}

// 날짜 클릭 → 선택 표시 + 하단 상세 패널 갱신
function selectCalDate(year, month, day) {
  homeCalSelectedKey = fmtKey(new Date(year, month, day));
  renderHomeCalendar();
  if (typeof renderHomeScheduleWidget === 'function') renderHomeScheduleWidget();
}

// 그 날에 걸치는 Task · To Do — 안 끝낸 것 먼저, 그 안에서는 기간(막대) · 종일 · 시각 순
function collectDayItems(key) {
  var p = key.split('-');
  var day = new Date(+p[0], +p[1] - 1, +p[2]);
  var next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  var items = homeCalItems().filter(function (it) { return it.date < next && _homeCalEnd(it) > day; });
  function rank(it) { return it.anchor === 'bar' ? -2 : it.hasTime ? it.date.getHours() * 60 + it.date.getMinutes() : -1; }
  items.sort(function (a, b) {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return rank(a) - rank(b);
  });
  return items;
}

// ── 3. 만다라트 SECTION별 달성 현황 ──────────
function renderHomeMandalartWidget() {
  var el = document.getElementById('mandalart-body');
  if (!el) return;
  if (typeof loadMandalarts === 'function') loadMandalarts();
  if (typeof mandalarts === 'undefined' || !mandalarts.length) {
    el.innerHTML = emptyWidget('', '');
    return;
  }
  // 현재 연도(없으면 최신 연도)의 만다라트 사용
  var year = (typeof currentMdtYear !== 'undefined' && currentMdtYear)
    ? currentMdtYear
    : Math.max.apply(null, mandalarts.map(function(m){ return m.year; }));
  var m = (typeof getMdt === 'function') ? getMdt(year) : null;
  if (!m) m = mandalarts[mandalarts.length - 1];
  if (!m || !m.subGoals || !m.subGoals.length) {
    el.innerHTML = emptyWidget('', '');
    return;
  }
  // ⚠️ Mandalart 페이지의 'SECTION별 달성 현황'(buildMdtPerfDashboard)과 같은 것을 보여 준다.
  //    한쪽만 고치면 같은 화면 두 개가 다른 숫자를 말하게 되므로,
  //    순서(tlGetSectionOrder)와 달성률(calcSgPerf) 모두 페이지의 함수를 그대로 쓴다.
  //    · 순서 = 사용자가 드래그로 정해 둔 Section 순서 (배열 순서가 아니다)
  //    · % = 각 Project 실적 달성률의 평균 (완료 개수 비율이 아니다)
  //    · done/total = 완료 Project / 전체 Project 칸
  var order = (typeof tlGetSectionOrder === 'function')
    ? tlGetSectionOrder(m.year)
    : m.subGoals.map(function(_, i){ return i; });

  var html = order.map(function(si) {
    var sg = m.subGoals[si];
    if (!sg) return '';
    var perf = (typeof calcSgPerf === 'function')
      ? calcSgPerf(sg, m.year)
      : (function() {                       // mandalart.js 가 없을 때만 쓰는 대비책
          var acts = (sg.actions || []).filter(function(a){ return a.text && a.text.trim(); });
          var d = acts.filter(function(a){ return a.completed; }).length;
          return { pct: acts.length ? Math.round(d / acts.length * 100) : 0,
                   done: d, total: (sg.actions || []).length };
        })();
    var color = sg.color || HOME_SEC_COLORS[si] || '#4F6EF7';
    var name  = (sg.text && sg.text.trim()) ? sg.text : ('Section' + (si + 1));
    // 위젯에는 Section 이모지(sg.emoji)를 붙이지 않는다 — 이름만 (2026-11-02).
    //  이모지는 만다라트 페이지에서만 쓴다.
    return '<div class="mda-row" onclick="navToMenu(\'mandalart\')"'
      + ' title="' + hwEsc(name) + ' · done ' + perf.done + '/' + perf.total + ' · year ' + perf.pct + '%">'
      + '<span class="mda-name">' + hwEsc(name) + '</span>'
      + '<span class="mda-cnt">' + perf.done + '/' + perf.total + '</span>'
      + '<div class="mda-track"><div class="mda-fill" style="width:' + perf.pct + '%;background:' + color + ';"></div></div>'
      + '<span class="mda-pct">' + perf.pct + '%</span>'
      + '</div>';
  }).join('');
  // 높이가 차면 오른쪽에 다음 열 — Habit Tracker 와 같은 규칙(hwSyncFlowColumns)
  el.innerHTML = '<div class="mda-cols hw-flow">' + html + '</div>';
  mdaSyncColumns();
}

// ── 4. HABIT TRACKER ──────────────────────
//  **올해 만다라트의 습관만** 보여 준다 (2026-12-11). 예전에는 모든 해의 습관을 늘어놓아서,
//  이듬해 만다라트를 미리 만들면 같은 습관이 해마다 한 줄씩 반복됐다.
//  ⚠️ 폰 위젯의 거울(native-bridge.js buildHabits · WidgetCloud.buildHabits)도 같은 규칙이다.
//
//  최근 7일이 지난해에 걸치는 1월 초에는, 지난해 날짜를 지난해 만다라트의 같은 습관에서 읽고 쓴다.
//  실적(mdtHabitYearWeeks)이 그 해 만다라트에서 그 해 날짜만 세기 때문이다.
function homeHabitOfYear(all, h, year) {
  if (+h.m.year === year) return h;
  var name = String(h.a.text).trim();
  var same = all.filter(function(x) { return +x.m.year === year && String(x.a.text).trim() === name; });
  // 같은 이름이 둘이면 같은 칸(Section · Project 번호)의 것을 먼저
  return same.find(function(x) { return x.sg.id === h.sg.id && x.a.id === h.a.id; }) || same[0] || null;
}

function renderHomeHabitWidget() {
  var el = document.getElementById('habit-body');
  if (!el) return;
  if (typeof getAllHabitActions !== 'function') {
    el.innerHTML = emptyWidget('🌱', '');
    return;
  }
  var today = new Date();
  var all = getAllHabitActions() || [];
  var habits = all.filter(function(h) { return +h.m.year === today.getFullYear(); });
  if (!habits.length) {
    el.innerHTML = emptyWidget('🌱', '');
    return;
  }
  // 요일은 영문 한 글자(2026-11-27 사용자 요청 — 예전 일·월·화…). 마우스를 올리면 한글 요일 · 날짜가 보인다
  var DOW = ['S','M','T','W','T','F','S'];
  var DOW_KO = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  // 정렬: 가나다순 · 단, 오늘 달성한 습관은 하단으로
  habits = habits.slice().sort(function(x, y) {
    var tk = fmtKey(today);
    var xd = !!(x.a && mdtHabitLog(x.a)[tk]);
    var yd = !!(y.a && mdtHabitLog(y.a)[tk]);
    if (xd !== yd) return xd ? 1 : -1;
    return (x.a.text || '').localeCompare(y.a.text || '', 'ko');
  });
  var html = habits.map(function(h) {
    var a = h.a;
    // 오늘 포함 최근 7일(과거→오늘) 표시 — 그 해 만다라트에 없는 날만 빼고 모두 누를 수 있다
    var base = new Date(today.getTime()); base.setHours(0,0,0,0);
    var dots = '';
    for (var j=6; j>=0; j--) {
      var day=new Date(base.getTime()); day.setDate(base.getDate()-j);
      var src=homeHabitOfYear(all, h, day.getFullYear());
      var dk=fmtKey(day), done=!!(src && mdtHabitLog(src.a)[dk]), isToday=(j===0);
      var cls='habit-dot'+(done?' done':'')+(isToday?' today':'')+(src?'':' future');
      var oc=src ? ' onclick="hpToggleHabitDay(\''+src.m.year+'\','+src.sg.id+','+src.a.id+',\''+dk+'\')"' : '';
      // 2026-12-14: 참고 페이지처럼 요일 글자는 맨 위 한 줄(.habit-head)로 빼고, 칸은 동그라미 — 한 날 = 채운 원 + 흰 체크
      dots += '<div class="'+cls+'"'+oc+' title="'+(day.getMonth()+1)+'/'+day.getDate()+' ('+DOW_KO[day.getDay()]+')">'+HABIT_CHECK_SVG+'</div>';
    }
    return '<div class="habit-row">'
      + '<div class="habit-info"><div class="habit-name">'+hwEsc(a.text)+'</div></div>'
      + '<div class="habit-week">'+dots+'</div>'
      + '</div>';
  }).join('');
  // 요일 머리줄 — 열 수는 habitSyncColumns 가 정한 뒤 같은 수로 채운다
  var base0 = new Date(today.getTime()); base0.setHours(0,0,0,0);
  var heads = '';
  for (var k=6; k>=0; k--) { var d0=new Date(base0.getTime()); d0.setDate(base0.getDate()-k); heads += '<span class="habit-head-dow'+(k===0?' today':'')+'" title="'+(d0.getMonth()+1)+'/'+d0.getDate()+' ('+DOW_KO[d0.getDay()]+')">'+DOW[d0.getDay()]+'</span>'; }
  _habitHeadCell = '<div class="habit-head-col"><span class="habit-head-name"></span><div class="habit-week">'+heads+'</div></div>';
  el.innerHTML = '<div class="habit-head"></div><div class="habit-2col hw-flow">' + html + '</div>';
  habitSyncColumns();
}

// 세로로 내려가다 높이가 다 차면 오른쪽에 다음 열을 만든다 (Habit Tracker · Mandalart 공용).
//  폭이 모자라 더 이상 열을 못 늘리면 그때부터는 아래로 이어지고 스크롤이 생긴다.
//    · 필요한 열 수(need) = 높이에 담기는 개수로 나눈 값
//    · 들어가는 열 수(fit) = 폭 ÷ 한 열 최소 폭
//    · 둘 중 작은 쪽이 열 수. need > fit 이면 한 열이 높이를 넘어 카드 바디가 스크롤한다.
//  격자(.hw-flow)는 grid-auto-flow: column 이라 위→아래, 왼→오 순서가 그대로 유지된다.
//
//  ⚠️ 높이·폭은 wrap 이 아니라 카드 바디(스크롤 칸)의 안쪽에서 잰다.
//     wrap 은 내용만큼 늘어나므로, wrap 을 재면 '지금 배치의 높이'가 나와 되물린다.
var HABIT_MIN_COL = 190;   // 이름 + 요일 칸 7개가 눌리지 않는 최소 폭
var MDA_MIN_COL   = 220;   // Section 이름 + 완료수 + 막대 + % 가 눌리지 않는 최소 폭
var HABIT_CHECK_SVG = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 6.2l2 2 4-4.3"/></svg>';
var _habitHeadCell = '';
// Home · Recap 의 Habits 위젯을 몇 열로 나눌지 (설정 › Display › Habits layout, 이 기기 전용 — 2026-12-15)
function homeHabitCols() {
  var v = localStorage.getItem('hw-habit-cols');
  return (v === '2' || v === '3' || v === 'auto') ? v : '1';
}
function habitSyncColumns() {
  hwSyncFlowColumns('habit-body', HABIT_MIN_COL);
  // 머리줄을 아래 격자와 같은 열 수 · 같은 열 폭으로 — 각 열 위에 요일 글자가 선다
  var host = document.getElementById('habit-body');
  var head = host ? host.querySelector('.habit-head') : null;
  var wrap = host ? host.querySelector('.hw-flow') : null;
  if (!head || !wrap) return;
  var n = (wrap.style.gridTemplateColumns.match(/repeat\((\d+)/) || [0, 1])[1];
  head.style.gridTemplateColumns = wrap.style.gridTemplateColumns || '';
  head.style.columnGap = wrap.style.columnGap || '';
  head.innerHTML = new Array(+n + 1).join(_habitHeadCell);
}
function mdaSyncColumns()   { hwSyncFlowColumns('mandalart-body', MDA_MIN_COL); }

function hwSyncFlowColumns(hostId, minCol) {
  var host = document.getElementById(hostId);
  var wrap = host ? host.querySelector('.hw-flow') : null;
  if (!wrap) return;
  wrap.style.columnGap = '';   // 아래 2칸 간격 — 잴 때는 기본 간격으로
  // Notion 흐름(PC)에서는 기본이 한 칸 표 (2026-12-14).
  //  Habits 만 설정 › Display › Habits layout 으로 가로로 나눌 수 있다 (2026-12-15 사용자 요청) — '2' · '3' · 'auto'(줄 높이에 다 들어가게)
  if (host.closest && host.closest('#nt-flow')) {
    var hv = hostId === 'habit-body' ? homeHabitCols() : '1';
    var items = wrap.children;
    if (hv === '1' || !items.length) {
      wrap.style.gridTemplateColumns = 'minmax(0, 1fr)';
      wrap.style.gridTemplateRows = '';
      wrap.style.gridAutoFlow = 'row';
      wrap.classList.remove('is-scroll');
      return;
    }
    var fcs = getComputedStyle(host);
    var fW = host.clientWidth - (parseFloat(fcs.paddingLeft) || 0) - (parseFloat(fcs.paddingRight) || 0);
    var fGap = parseFloat(getComputedStyle(wrap).columnGap) || 0;
    var fFit = Math.max(1, Math.floor((fW + fGap) / (minCol + fGap)));
    var want;
    if (hv === 'auto') {
      var fH = host.clientHeight - (parseFloat(fcs.paddingTop) || 0) - (parseFloat(fcs.paddingBottom) || 0);
      Array.prototype.forEach.call(host.children, function (c) { if (c !== wrap) fH -= c.getBoundingClientRect().height; });
      var fRow = items[0].getBoundingClientRect().height || 1;
      want = Math.ceil(items.length / Math.max(1, Math.floor(fH / fRow)));
    } else want = +hv || 1;
    var fCols = Math.max(1, Math.min(want, fFit, items.length));
    wrap.style.gridTemplateColumns = 'repeat(' + fCols + ', minmax(0, 1fr))';
    wrap.style.gridTemplateRows = 'repeat(' + Math.ceil(items.length / fCols) + ', auto)';
    wrap.style.gridAutoFlow = 'column';
    if (fCols === 2) wrap.style.columnGap = (fGap * 2) + 'px';   // 2칸이면 가운데 여백 두 배 (2026-12-15 사용자 요청)
    wrap.classList.remove('is-scroll');
    return;
  }
  var rows = wrap.children;
  if (!rows.length) return;

  var hcs = getComputedStyle(host);
  var availH = host.clientHeight - (parseFloat(hcs.paddingTop) || 0) - (parseFloat(hcs.paddingBottom) || 0);
  // 격자 위에 붙은 줄(Habit 의 요일 머리줄)만큼 높이를 뺀다
  Array.prototype.forEach.call(host.children, function (c) { if (c !== wrap) availH -= c.getBoundingClientRect().height; });
  var availW = host.clientWidth  - (parseFloat(hcs.paddingLeft) || 0) - (parseFloat(hcs.paddingRight) || 0);
  if (availH <= 0 || availW <= 0) return;
  var rowH = rows[0].getBoundingClientRect().height || 1;
  var gap = parseFloat(getComputedStyle(wrap).columnGap) || 0;

  var perCol = Math.max(1, Math.floor(availH / rowH));      // 한 열에 담기는 개수
  var need = Math.ceil(rows.length / perCol);               // 그래서 몇 열이 필요한가
  var fit = Math.max(1, Math.floor((availW + gap) / (minCol + gap)));  // 가로로 몇 열이 들어가는가
  var cols = Math.max(1, Math.min(need, fit));
  // 한 열에 놓는 개수 — 높이가 허락하면 첫 열을 끝까지 채우고 다음 열로 넘긴다.
  // 열이 모자라 스크롤해야 하면 가진 열에 고르게 나눈다.
  var scroll = need > fit;
  var inCol = scroll ? Math.ceil(rows.length / cols) : Math.min(perCol, rows.length);

  wrap.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
  wrap.style.gridTemplateRows = 'repeat(' + inCol + ', auto)';
  wrap.style.gridAutoFlow = 'column';
  wrap.classList.toggle('is-scroll', scroll);
}

function hpToggleHabitDay(year, sgId, actId, dateKey) {
  if (typeof toggleHabitDay === 'function') {
    toggleHabitDay(+year, sgId, actId, dateKey);
    if (typeof saveMandalarts === 'function') saveMandalarts();
    renderHomeHabitWidget();
  }
}


// ── Gantt 미니 — 오늘 앞뒤 5일(11일) 짜리 '이번 주 할 일' 띠 ──
//  ⚠️ Gantt 페이지(gm-* / renderGanttView)와 **일부러 다른 화면**이다. 합치지 말 것.
//    · 페이지: 한 달 전체 · 마감 안 된 Task 전부 · 접었다 펴는 하위 To Do · 좌측 폭 드래그
//    · 위젯 : 오늘 ±5일 · '오늘 손댈 일이 남은' Task 와 그 Task 의 안 끝난 To Do 만
//      한 화면에 다 들어와야 하는 자리라, 고를 것도 접을 것도 두지 않았다.
//  설정에서 켠 사람만 쓰는 위젯이라 기본은 꺼져 있다.
var HGW_BACK   = 3;    // 오늘 기준 뒤로 며칠 (2026-12-14 Timeline: 3일 전 ~ 열흘 뒤 = 2주)
var HGW_FWD    = 10;   // 오늘 기준 앞으로 며칠
var HGW_ROWS   = 5;    // 보여 줄 Task 수
var HGW_TODOS  = 4;    // Task 하나에 보여 줄 To Do 수

function hgwDayStart(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function hgwAddDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }

// 오늘 기준으로 '지금 손댈 일이 남은' Task 인가.
//  · 끝난 Task 는 뺀다
//  · 아직 시작 전(시작일이 내일 이후)인 Task 도 뺀다 — 오늘 할 일이 아니다
//  · To Do 를 달아 뒀는데 전부 끝냈으면 뺀다 (Task 자체를 닫는 일만 남은 상태)
function hgwTaskIsLive(t, today) {
  if (!t || t.completed) return false;
  var s = t.startDate ? hgwDayStart(new Date(t.startDate)) : null;
  if (s && !isNaN(s.getTime()) && s > today) return false;
  var steps = t.steps || [];
  if (steps.length && !steps.some(function (x) { return !x.completed; })) return false;
  return true;
}

// 창 안에서의 위치(0~100%). 창을 벗어난 값은 잘라서 끝에 붙인다.
function hgwPct(date, winS, days) {
  var off = (hgwDayStart(date) - winS) / 86400000;
  return Math.max(0, Math.min(days, off)) / days * 100;
}

function renderHomeGanttMini() {
  var el = document.getElementById('gantt-body');
  if (!el) return;

  if (typeof tasks === 'undefined' || typeof getTaskProgress !== 'function') {
    el.innerHTML = emptyWidget('📊', '');
    return;
  }

  var DOW = ['S','M','T','W','T','F','S'];
  var today = hgwDayStart(new Date());
  var days  = HGW_BACK + HGW_FWD + 1;
  var winS  = hgwAddDays(today, -HGW_BACK);        // 창 첫날 00:00
  var winL  = hgwAddDays(today, HGW_FWD);          // 창 마지막날 00:00

  var vis = tasks.filter(function (t) { return hgwTaskIsLive(t, today); });

  // 급한 순: 안 끝난 To Do 중 가장 이른 마감 → 없으면 Task 마감 → 그것도 없으면 맨 뒤
  function _due(t) {
    var min = Infinity;
    (t.steps || []).forEach(function (s) {
      if (s.completed || !s.dueDateTime) return;
      var ms = new Date(s.dueDateTime).getTime();
      if (!isNaN(ms) && ms < min) min = ms;
    });
    if (min === Infinity) min = t.dueDateTime ? new Date(t.dueDateTime).getTime() : Infinity;
    return min;
  }
  vis = vis.slice().sort(function (a, b) { return _due(a) - _due(b); });

  // 기간·오늘 날짜를 따로 적지 않는다 — 바로 아래 날짜 눈금이 그대로 보여 주고,
  // 좁은 카드에서는 그 한 줄이 목록에서 행 하나를 빼앗는다.
  if (!vis.length) {
    el.innerHTML = emptyWidget('📊', '');
    return;
  }

  // 날짜 눈금 + 모든 행이 함께 쓰는 배경 칸
  var scaleCells = '', bgCells = '';
  for (var i = 0; i < days; i++) {
    var d = hgwAddDays(winS, i);
    var dw = d.getDay();
    var cls = (i === HGW_BACK ? ' is-today' : '') + (dw === 0 ? ' is-sun' : dw === 6 ? ' is-sat' : '');
    scaleCells += '<div class="hgw-day' + cls + '"><em>' + DOW[dw] + '</em><b>' + d.getDate() + '</b></div>';
    bgCells    += '<div class="hgw-cell' + cls + '"></div>';
  }

  function lane(inner) {
    return '<div class="hgw-lane"><div class="hgw-grid">' + bgCells + '</div>' + inner + '</div>';
  }

  var rows = vis.slice(0, HGW_ROWS).map(function (task) {
    var pct   = getTaskProgress(task);
    var color = getGanttColor(task);
    var label = String(task.text || '').replace(/^\[\d{6}\] /, '');

    var sD = task.startDate   ? new Date(task.startDate)   : null;
    var eD = task.dueDateTime ? new Date(task.dueDateTime) : null;
    if (sD && isNaN(sD.getTime())) sD = null;
    if (eD && isNaN(eD.getTime())) eD = null;

    // 막대는 창 밖으로 나가는 쪽을 잘라 붙이고, 잘렸다는 표시를 그 끝에 남긴다
    var barHtml = '';
    if (sD || eD) {
      var cs = hgwDayStart(sD || eD), ce = hgwDayStart(eD || sD);
      if (cs <= winL && ce >= winS) {
        var l = hgwPct(cs, winS, days);
        var r = Math.min(100, hgwPct(ce, winS, days) + (100 / days));   // 마감일 칸까지 채운다
        var w = Math.max(100 / days, r - l);
        barHtml = '<div class="hgw-bar" style="left:' + l.toFixed(2) + '%;width:' + w.toFixed(2) + '%;'
          + 'border-color:' + color + ';background:' + color + '22;">'
          + '<i style="width:' + pct + '%;background:' + color + ';"></i></div>'
          + (cs < winS ? '<span class="hgw-edge is-l">‹</span>' : '')
          + (ce > winL ? '<span class="hgw-edge is-r">›</span>' : '');
      } else {
        // 창 밖 — 마감이 한참 지났거나 한참 남았다. 어느 쪽인지만 알린다.
        barHtml = ce < winS
          ? '<span class="hgw-edge is-l is-off is-late">‹ Past</span>'
          : '<span class="hgw-edge is-r is-off">Later ›</span>';
      }
    }

    var emoji = (typeof todoSectionEmoji === 'function') ? (todoSectionEmoji(task) || '') : (task.lwSectionEmoji || '');
    var taskRow = '<div class="hgw-row is-task" title="' + hwEsc(label) + '"'
      + ' onclick="if(typeof openDetailPanel===\'function\')openDetailPanel(' + task.id + ')">'
      + '<div class="hgw-lbl">'
      +   '<span class="hgw-chip" style="background:' + color + ';"></span>'
      +   (emoji ? '<span class="hgw-emoji">' + emoji + '</span>' : '')
      +   '<span class="hgw-name">' + hwEsc(label) + '</span>'
      +   '<span class="hgw-pct">' + pct + '%</span>'
      + '</div>'
      + lane(barHtml)
      + '</div>';

    // 안 끝난 To Do 만. 마감일이 있으면 그날 칸 한가운데에 점을 찍는다.
    var open = stepsByDue(task.steps).filter(function (s) { return !s.completed; });
    var todoRows = open.slice(0, HGW_TODOS).map(function (step) {
      var nm = String(step.text || '').replace(/^\[\d{6}\]\s*/, '');
      var sd = step.dueDateTime ? new Date(step.dueDateTime) : null;
      if (sd && isNaN(sd.getTime())) sd = null;
      var mark = '';
      if (sd) {
        var dd = hgwDayStart(sd);
        var late = dd < today;
        if (dd < winS)      mark = '<span class="hgw-edge is-l is-off is-late">‹ Past</span>';
        else if (dd > winL) mark = '<span class="hgw-edge is-r is-off">Later ›</span>';
        else mark = '<span class="hgw-dot' + (late ? ' is-late' : '') + '" style="left:'
          + (hgwPct(dd, winS, days) + (50 / days)).toFixed(2) + '%;'
          + (late ? '' : 'background:' + color + ';') + '" title="' + hwEsc(nm) + '"></span>';
      }
      return '<div class="hgw-row is-todo" title="' + hwEsc(nm) + '"'
        + ' onclick="if(typeof openDetailPanel===\'function\')openDetailPanel(' + task.id + ')">'
        + '<div class="hgw-lbl"><span class="hgw-tick"></span>'
        +   '<span class="hgw-name">' + hwEsc(nm) + '</span></div>'
        + lane(mark)
        + '</div>';
    }).join('');

    var more = open.length > HGW_TODOS
      ? '<div class="hgw-row is-todo is-more"><div class="hgw-lbl">'
        + '<span class="hgw-tick"></span><span class="hgw-name">+' + (open.length - HGW_TODOS) + ' more</span>'
        + '</div>' + lane('') + '</div>'
      : '';

    return taskRow + todoRows + more;
  }).join('');

  el.innerHTML = '<div class="hgw-wrap">'
    +   '<div class="hgw-scale"><div class="hgw-lbl hgw-lbl-spacer"></div>'
    +     '<div class="hgw-lane"><div class="hgw-grid">' + scaleCells + '</div></div></div>'
    +   '<div class="hgw-list">' + rows + '</div>'
    + '</div>'
    + (vis.length > HGW_ROWS
        ? '<div class="hgw-more">+' + (vis.length - HGW_ROWS) + ' more tasks</div>' : '');

  hgwSyncWidth();
}

// 칸이 좁으면 11일치 눈금이 한 자도 못 들어간다 — 요일 글자와 진행률(%)을 접는다.
//  (다른 반응형 위젯과 같이 hwSyncResponsive 가 불러 준다)
var HGW_TIGHT = 150;    // 날짜 칸 전체 폭이 이보다 좁으면 접는 모드
function hgwSyncWidth() {
  var wrap = document.querySelector('#gantt-body .hgw-wrap');
  if (!wrap) return;
  var lane = wrap.querySelector('.hgw-lane');
  if (!lane) return;
  wrap.classList.toggle('is-tight', lane.getBoundingClientRect().width < HGW_TIGHT);
}


// ── 5. Web 미니 (Archiving / Task / To Do 내역) ──
//  Web 페이지(notes.js)와 같은 데이터를 그대로 세 칼럼으로 보여준다.
//  카드를 누르면 Web 페이지나 해당 Task 상세로 넘어간다.
//  끌기 (2026-12-11 사용자 요청): Web 페이지와 똑같이 칼럼 사이 · 칼럼 안에서 옮긴다. 규칙 · 함수는 notes.js nbDrag* · nbDrop · nbCardDrop 그대로다
//   (줄의 data-kind · data-note-id · data-task-id · data-step-id, 칼럼의 data-nb-type 를 그 함수들이 읽는다).
// 세 칼럼의 스크롤 자리 — 인자가 없으면 읽고, 주면 되돌린다(다시 그린 뒤 맨 위로 튀지 않게)
function hwbScroll(v) {
  var cols = document.querySelectorAll('#web-body .hwb-col-body');
  if (!v) return Array.prototype.map.call(cols, function (c) { return c.scrollTop; });
  Array.prototype.forEach.call(cols, function (c, i) { if (v[i]) c.scrollTop = v[i]; });
}
function renderHomeWebWidget() {
  var el = document.getElementById('web-body');
  if (!el) return;
  if (typeof loadNotes === 'function') loadNotes();

  var memos = (typeof getArchivingNotes === 'function') ? getArchivingNotes() : [];
  var actTasks = (typeof getActiveTasks === 'function') ? getActiveTasks() : [];
  var actSteps = (typeof getActiveSteps === 'function') ? getActiveSteps() : [];

  var DND = ' ondragstart="nbDragStart(event)" ondragover="nbCardDragOver(event,this)" ondrop="nbCardDrop(event,this)"';
  function col(type, title, count, itemsHtml, emptyMsg) {
    return '<div class="hwb-col" data-nb-type="' + type + '" ondragover="nbDragOver(event)" ondragleave="nbDragLeave(event)" ondrop="nbDrop(event,this)">'
      + '<div class="hwb-col-head"><span class="hwb-col-title">' + title + '</span>'
      +   '<span class="hwb-col-count">' + count + '</span></div>'
      + '<div class="hwb-col-body">'
      + (count ? itemsHtml : '<div class="hwb-empty">' + hwEsc(emptyMsg) + '</div>')
      + '</div></div>';
  }
  // 마감일 배지 (Task/To Do 공용) — 지난 것은 빨강, 남은 것은 초록
  function dueBadge(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var day = new Date(d); day.setHours(0,0,0,0);
    var today = new Date(); today.setHours(0,0,0,0);
    var over = day < today;
    return '<span class="hwb-due" style="color:' + (over ? 'var(--danger)' : 'var(--success)') + ';">'
      + (d.getMonth()+1) + '/' + d.getDate() + '</span>';
  }
  function cleanName(t) { return String(t || '').replace(/^\[\d{6}\]\s*/, ''); }

  // Archiving 은 메모 전문을 그대로 보여 준다.
  //  Task/To Do 와 달리 '무슨 내용인지'가 곧 그 항목이라, 한 줄로 자르면 쓸모가 없다.
  //  hwEsc 는 줄바꿈을 그대로 두므로 CSS 의 pre-wrap 이 살려 준다.
  //  메모를 누르면 그 자리에서 고친다(2026-11-12, notes.js memoEditOpen). Web 페이지는 위젯 제목으로 간다.
  var memoHtml = memos.map(function(n) {
    if (typeof memoIsEditing === 'function' && memoIsEditing(n.id)) {
      return '<div class="hwb-item hwb-item-memo is-editing">'
        + '<span class="hwb-strip" style="background:var(--text-3);"></span>'
        + memoEditorHtml()
        + '</div>';
    }
    return '<div class="hwb-item hwb-item-memo" draggable="true" data-kind="memo" data-note-id="' + n.id + '"' + DND
      + ' onclick="memoEditOpen(\'' + n.id + '\', event)" title="Click to edit · drag to move">'
      + '<span class="hwb-strip" style="background:var(--text-3);"></span>'
      + '<span class="hwb-text hwb-text-full">' + hwEsc(n.text) + '</span>'
      + '</div>';
  }).join('');

  var taskHtml = actTasks.map(function(t) {
    return '<div class="hwb-item" draggable="true" data-kind="task" data-task-id="' + t.id + '"' + DND
      + ' onclick="openDetailPanel(' + t.id + ')" title="Click to open · drag to move">'
      + '<span class="hwb-strip" style="background:var(--success);"></span>'
      + '<span class="hwb-text">' + hwEsc(cleanName(t.text)) + '</span>'
      + dueBadge(t.dueDateTime)
      + '</div>';
  }).join('');

  // To Do 아래에 상위 Task 이름을 한 줄 더 적는다 (2026-11-12 사용자 요청 — Web 페이지 카드의 '↳ Task' 와 같다)
  var stepHtml = actSteps.map(function(e) {
    var parent = cleanName(e.task.text);
    return '<div class="hwb-item hwb-item-step" draggable="true" data-kind="step" data-task-id="' + e.task.id + '" data-step-id="' + e.step.id + '"' + DND
      + ' onclick="if(typeof tlOpenStep===\'function\')tlOpenStep(' + e.task.id + ',' + e.step.id + ');else openDetailPanel(' + e.task.id + ')" title="Click to open · drag to move">'
      + '<span class="hwb-strip" style="background:var(--info);"></span>'
      + '<span class="hwb-stack">'
      +   '<span class="hwb-text">' + hwEsc(cleanName(e.step.text)) + '</span>'
      +   (parent ? '<span class="hwb-parent">↳ ' + hwEsc(parent) + '</span>' : '')
      + '</span>'
      + dueBadge(e.step.dueDateTime || e.task.dueDateTime)
      + '</div>';
  }).join('');

  // 위쪽 +Memo — Web 페이지까지 가지 않고 여기서 바로 Archiving 에 넣는다.
  //  Enter 저장 · Shift+Enter 줄바꿈 (2026-11-12 사용자 요청 — 그래서 input 이 아니라 textarea 다)
  //  다시 그려도 적던 글과 커서를 잃지 않게 옮겨 담는다 (동기화 · Focus On 이 이 위젯을 다시 그린다)
  var prevInp = document.getElementById('hwb-memo-inp');
  var draft = prevInp ? prevInp.value : '';
  var hadFocus = !!(prevInp && document.activeElement === prevInp);
  var caret = hadFocus ? [prevInp.selectionStart, prevInp.selectionEnd] : null;
  var writeHtml = '<div class="hwb-write">'
    + '<textarea class="hwb-write-inp" id="hwb-memo-inp" rows="1" aria-label="New memo (Enter to add, Shift+Enter for a new line)"'
    + ' autocomplete="off" oninput="tlAutosize(this, 120)"'
    + ' onkeydown="if(tlEnterSubmits(event)){event.preventDefault();hwbAddMemo();}"></textarea>'
    + '<button class="hwb-write-btn" onclick="hwbAddMemo()">+ Memo</button>'
    + '</div>';

  var scroll = hwbScroll();
  el.innerHTML = writeHtml
    + '<div class="hwb-board">'
    + col('memo', 'Archiving', memos.length, memoHtml, '')
    + col('task', 'Task', actTasks.length, taskHtml, '')
    + col('step', 'To-do', actSteps.length, stepHtml, '')
    + '</div>';
  var inp = document.getElementById('hwb-memo-inp');
  if (inp && draft) { inp.value = draft; tlAutosize(inp, 120); }
  if (inp && hadFocus) {
    inp.focus();
    try { inp.setSelectionRange(caret[0], caret[1]); } catch (e) {}
  }
  webSyncBoard();
  hwbScroll(scroll);
  if (typeof memoEditMount === 'function') memoEditMount();
}

// 칸이 좁으면 세 칼럼을 나란히 둘 수 없다 — 한 줄에 하나씩 세로로 쌓는다.
//  (Archiving 이 메모 전문을 보여 주므로, 좁은 칼럼에서는 글자가 한 자씩 끊긴다)
var HWB_NARROW = 260;
function webSyncBoard() {
  var board = document.querySelector('#web-body .hwb-board');
  if (!board) return;
  board.classList.toggle('is-narrow', board.clientWidth < HWB_NARROW);
}

// Web 위젯 상단 +Memo → Archiving 에 저장
function hwbAddMemo() {
  var inp = document.getElementById('hwb-memo-inp');
  if (!inp || !inp.value.trim()) return;
  if (typeof loadNotes === 'function') loadNotes();     // 기존 메모 덮어쓰기 방지
  if (typeof createNote === 'function') createNote(inp.value.trim());
  inp.value = '';
  inp.style.height = '';
  renderHomeWebWidget();
  // 방금 넣은 메모가 보이도록 입력칸에 다시 포커스
  var again = document.getElementById('hwb-memo-inp');
  if (again) again.focus();
}

// ============================================
//  ✎ Memo 위젯 (2026-12-15 사용자 요청: 메모 추가 창만 있는 위젯)
//  --------------------------------------------
//  같은 날 다시 요청: "기존 Web 위젯의 +Memo 입력창만 남긴 형태로" — Web 위젯 위쪽 줄과 같은 칸 · 단추(.hwb-write …)를 그대로 쓴다.
//  Enter 추가 · Shift+Enter 줄바꿈(폰은 Enter 줄바꿈 + 단추 — tlEnterSubmits), 120px 까지 늘어난다.
//  넣은 메모는 Day(Web) 의 Archiving 맨 위 — Web 위젯의 hwbAddMemo 와 같은 createNote.
//  다시 그려도(동기화 · 다른 위젯 저장) 적던 글과 커서를 잃지 않게 옮겨 담는다.
// ============================================
function renderHomeMemoWidget() {
  var el = document.getElementById('memo-body');
  if (!el) return;
  var prev = document.getElementById('hmw-inp');
  var draft = prev ? prev.value : '';
  var hadFocus = !!(prev && document.activeElement === prev);
  var caret = hadFocus ? [prev.selectionStart, prev.selectionEnd] : null;
  el.innerHTML = '<div class="hwb-write hmw-write">'
    + '<textarea class="hwb-write-inp" id="hmw-inp" rows="1" aria-label="New memo (Enter to add, Shift+Enter for a new line)"'
    + ' autocomplete="off" oninput="tlAutosize(this, 120)"'
    + ' onkeydown="if(tlEnterSubmits(event)){event.preventDefault();hmwAdd();}"></textarea>'
    + '<button class="hwb-write-btn" onclick="hmwAdd()">+ Memo</button>'
    + '</div>';
  var inp = document.getElementById('hmw-inp');
  if (draft) { inp.value = draft; tlAutosize(inp, 120); }
  if (hadFocus) { inp.focus(); try { inp.setSelectionRange(caret[0], caret[1]); } catch (e) {} }
}
function hmwAdd() {
  var inp = document.getElementById('hmw-inp');
  if (!inp || !inp.value.trim()) return;
  if (typeof loadNotes === 'function') loadNotes();     // 다른 기기에서 온 메모를 덮어쓰지 않게
  if (typeof createNote === 'function') createNote(inp.value.trim());
  inp.value = '';
  inp.style.height = '';
  if (typeof renderHomeWebWidget === 'function') renderHomeWebWidget();   // 같은 판의 Web 위젯 Archiving 에도 바로
  var again = document.getElementById('hmw-inp');
  if (again) again.focus();
}

// ============================================
//  ⏱ Focus On — To Do 하나를 골라 시간을 잰다
//  --------------------------------------------
//  · 세션은 아직 끝나지 않은 To Do 전체에서 고른다
//  · 시작 / 정지 / 종료 — 누른 시각을 하나도 빠짐없이 기록한다
//  · 종료하면 실제로 잰 구간(시작~정지)이 그 To Do 의 수행 시간(step.slots)으로 남는다.
//    Work Diary 주간 그리드가 그 줄마다 블록을 그린다.
//  · 완료는 하지 않는다 (2026-11-10 사용자 결정) — 완료는 Task 수정에서 손으로 체크한다.
//    예전에는 종료 = 완료였고 completedAt · wdDurMin 을 썼다. 그때 남은 값은 그대로 둔다.
//  · 오늘 기록한 세션은 아래 목록에 쌓인다. 지우면 그 세션의 수행 시간만 지워진다.
//
//  진행 중인 세션은 localStorage 에 둔다 — 다른 메뉴에 갔다 와도,
//  새로고침을 해도 재던 시간이 이어진다.
//
//  화면은 넬나 '포커스 온' 다이얼을 본떴다: 분 눈금이 둘린 원판 위에
//  남은/지난 시간을 부채꼴로 칠하고, 가운데에 시간을 적는다.
// ============================================
var FOCUS_KEY = 'tasklog-focus-session';
var _focusTick = null;

function focusLoad() {
  try {
    var raw = localStorage.getItem(FOCUS_KEY);
    if (!raw) return null;
    var s = JSON.parse(raw);
    return (s && s.taskId != null) ? s : null;
  } catch (e) { return null; }
}
function focusSave(s) {
  try {
    if (s) localStorage.setItem(FOCUS_KEY, JSON.stringify(s));
    else localStorage.removeItem(FOCUS_KEY);
  } catch (e) {}
}

// 아직 끝나지 않은 To Do 전체 (마감일 빠른 순 → 없는 것은 뒤)
function focusOpenTodos() {
  if (typeof tasks === 'undefined' || !Array.isArray(tasks)) return [];
  var out = [];
  tasks.forEach(function(t) {
    (t.steps || []).forEach(function(s) {
      if (s.completed) return;
      out.push({
        taskId: t.id, stepId: s.id, text: s.text, taskText: t.text,
        due: s.dueDateTime || t.dueDateTime || null
      });
    });
  });
  out.sort(function(a, b) {
    var da = a.due ? new Date(a.due).getTime() : Infinity;
    var db = b.due ? new Date(b.due).getTime() : Infinity;
    if (da !== db) return da - db;
    return 0;
  });
  return out;
}

// 누적 집중 시간(초) — 실행 구간의 합. 진행 중이면 지금까지를 더한다.
function focusElapsedSec(s) {
  if (!s || !Array.isArray(s.segments)) return 0;
  var ms = 0, now = Date.now();
  s.segments.forEach(function(seg) {
    var st = new Date(seg.start).getTime();
    var en = seg.end ? new Date(seg.end).getTime() : (s.running ? now : st);
    if (!isNaN(st) && !isNaN(en) && en > st) ms += (en - st);
  });
  return Math.floor(ms / 1000);
}

function focusFmtDur(sec) {
  var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
  return (h > 0 ? String(h).padStart(2, '0') + ':' : '')
    + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0');
}
function focusFmtClock(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function focusCleanText(t) { return String(t || '').replace(/^\[\d{6}\]\s*/, ''); }

// 버튼을 누른 시각을 기록에 남긴다 — 이 목록이 '다 기록된다'의 실체다
function focusLog(s, action) {
  if (!s.log) s.log = [];
  s.log.push({ at: new Date().toISOString(), action: action });
}

var FOCUS_ACTION_LABEL = { start: 'Start', pause: 'Pause', resume: 'Resume', end: 'End' };

// ── 조작 ──────────────────────────────────
function focusPickSession(val) {
  var s = focusLoad();
  if (s && s.running) return;              // 재는 중에는 세션을 바꾸지 않는다
  if (!val) { focusSave(null); renderFocusWidget(); return; }
  var p = String(val).split(':');
  var taskId = Number(p[0]), stepId = p[1];
  var found = focusOpenTodos().find(function(e) {
    return e.taskId === taskId && String(e.stepId) === String(stepId);
  });
  if (!found) return;
  focusSave({
    taskId: found.taskId, stepId: found.stepId, text: found.text, taskText: found.taskText,
    running: false, segments: [], log: []
  });
  renderFocusWidget();
}

function focusStart() {
  var s = focusLoad();
  if (!s || s.running) return;
  var now = new Date().toISOString();
  focusLog(s, s.segments.length ? 'resume' : 'start');
  s.segments.push({ start: now, end: null });
  s.running = true;
  focusSave(s);
  renderFocusWidget();
}

function focusPause() {
  var s = focusLoad();
  if (!s || !s.running) return;
  var now = new Date().toISOString();
  focusLog(s, 'pause');
  var last = s.segments[s.segments.length - 1];
  if (last && !last.end) last.end = now;
  s.running = false;
  focusSave(s);
  renderFocusWidget();
}

// 종료 = 이번 세션을 마친다. 잰 구간마다 수행 시간 한 줄씩 남긴다.
//  그다음 'To Do 를 완료할까요?' 를 묻는다(2026-11-27 사용자 요청) — 예를 누르면 목록 체크와 같은 규칙(toggleStep)으로 완료한다.
//  1분이 안 되는 구간은 버린다(정지를 잘못 누른 것). 분 단위로 잘라 적는다.
function focusEnd() {
  var s = focusLoad();
  if (!s) return;
  var nowIso = new Date().toISOString();
  focusLog(s, 'end');
  var last = s.segments[s.segments.length - 1];
  if (last && !last.end) last.end = nowIso;
  s.running = false;
  var sec = focusElapsedSec(s);

  var task = (typeof tasks !== 'undefined') ? tasks.find(function(t){ return t.id === s.taskId; }) : null;
  var step = task && task.steps ? task.steps.find(function(x){ return String(x.id) === String(s.stepId); }) : null;
  var madeMin = 0, madeN = 0;
  if (step && typeof slotLocal === 'function') {
    if (!Array.isArray(step.slots)) step.slots = [];
    s.segments.forEach(function(seg, i) {
      var a = new Date(seg.start), b = new Date(seg.end || nowIso);
      if (isNaN(a.getTime()) || isNaN(b.getTime()) || b - a < 60000) return;   // 실제로 잰 길이로 판단한다
      a.setSeconds(0, 0); b.setSeconds(0, 0);
      if (b - a < 60000) b = new Date(a.getTime() + 60000);
      step.slots.push({ id: newSlotId() + i, start: slotLocal(a), end: slotLocal(b), fs: nowIso });
      madeN++; madeMin += Math.round((b - a) / 60000);
    });
    if (!step.slots.length) delete step.slots;
    if (step.completed) stepSyncEnd(step);   // 이미 끝낸 To Do 를 더 쟀으면 종료일자도 따라간다
    // 버튼 기록은 예전처럼 To Do 에 붙여 둔다 — 아래 목록과 지우기가 이걸 본다 (fs 로 수행 시간과 이어진다)
    if (!Array.isArray(step.focusSessions)) step.focusSessions = [];
    step.focusSessions.push({ endedAt: nowIso, durSec: sec, log: s.log });
    if (typeof saveTasks === 'function') saveTasks();
  }

  // 같은 To Do 를 이어서 잴 수 있게 골라 둔 채로 비운다 (끝내지 않았으므로 목록에 그대로 있다)
  focusSave(step ? { taskId: s.taskId, stepId: s.stepId, text: step.text, taskText: s.taskText, running: false, segments: [], log: [] } : null);
  focusRefreshSiblings();
  // 무엇이 남았는지 알려 준다 (2026-11-12) — 1분이 안 된 세션은 블록이 안 생겨서 고장처럼 보였다.
  //  수행 시간은 Calendar 주 보기에 블록으로 나온다(2026-11-27 Work Diary 시간표를 그리로 옮겼다)
  var note = '';
  if (!step) note = 'To-do not found — time was not saved';
  else if (madeN) {
    var hh = Math.floor(madeMin / 60), mm = madeMin % 60;
    note = 'Logged ' + (hh ? hh + 'h' + (mm ? ' ' : '') : '') + (mm || !hh ? mm + 'm' : '') + (madeN > 1 ? ' (' + madeN + ' blocks)' : '');
  }
  else if (sec > 0) note = 'Under a minute — not logged';
  if (step && !step.completed) focusAskComplete(task, step, note);
  else if (note && typeof showNbToast === 'function') showNbToast(note);
}

// ── 종료 뒤 '완료할까요?' 창 ──
//  예 → toggleStep(목록 체크와 같은 규칙: [YYMMDD] · completedAt). 아니요 · Esc · 바깥 → 그대로(다음에 이어서 잰다).
function focusAskComplete(task, step, note) {
  var old = document.getElementById('tl-ask');
  if (old) old.remove();
  var ov = document.createElement('div');
  ov.id = 'tl-ask';
  ov.className = 'tl-ask-overlay';
  ov.innerHTML = '<div class="tl-ask" role="dialog" aria-modal="true" aria-labelledby="tl-ask-title">'
    + '<div class="tl-ask-title" id="tl-ask-title">Mark this to-do done?</div>'
    + '<div class="tl-ask-name">' + hwEsc(focusCleanText(step.text)) + '</div>'
    + '<div class="tl-ask-sub">' + hwEsc(focusCleanText(task.text)) + (note ? ' · ' + hwEsc(note) : '') + '</div>'
    + '<div class="tl-ask-acts">'
    +   '<button type="button" class="btn-secondary" data-ans="no">Not yet</button>'
    +   '<button type="button" class="btn-primary" data-ans="yes">Mark done</button>'
    + '</div></div>';
  function done(yes) {
    document.removeEventListener('keydown', onKey, true);
    ov.remove();
    if (!yes) return;
    var t2 = (typeof tasks !== 'undefined') ? tasks.find(function(x){ return x.id === task.id; }) : null;
    var s2 = t2 && t2.steps ? t2.steps.find(function(x){ return String(x.id) === String(step.id); }) : null;
    if (!s2 || s2.completed) return;
    // Focus On 에서 끝내면 10분 줄은 붙이지 않는다 — 방금 잰 수행 시간이 이미 남았다 (2026-12-04 사용자 요청)
    if (typeof toggleStep === 'function') toggleStep(t2.id, s2.id, { noSlot: true });
    var cur = focusLoad();
    if (cur && cur.taskId === t2.id && String(cur.stepId) === String(s2.id) && !cur.running) focusSave(null);   // 끝낸 To Do 는 고른 것에서 뺀다
    focusRefreshSiblings();
    if (typeof showNbToast === 'function') showNbToast('Marked done');
  }
  function onKey(e) {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
  }
  ov.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-ans]') : null;
    if (b) done(b.dataset.ans === 'yes');
    else if (e.target === ov) done(false);
  });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(ov);
  var yes = ov.querySelector('[data-ans="yes"]');
  if (yes) yes.focus();
}

// 오늘 끝낸 세션 모으기 — To Do 에 붙여 둔 focusSessions 에서 읽는다
function focusTodaySessions() {
  if (typeof tasks === 'undefined' || !Array.isArray(tasks)) return [];
  var todayKey = fmtKey(new Date());
  var out = [];
  tasks.forEach(function(t) {
    (t.steps || []).forEach(function(s) {
      (s.focusSessions || []).forEach(function(f, i) {
        if (!f.endedAt || fmtKey(new Date(f.endedAt)) !== todayKey) return;
        out.push({ taskId: t.id, stepId: s.id, idx: i, text: s.text, endedAt: f.endedAt, durSec: f.durSec || 0 });
      });
    });
  });
  out.sort(function(a, b){ return new Date(b.endedAt) - new Date(a.endedAt); });
  return out;
}

// 세션 삭제 = 그 세션이 남긴 수행 시간을 지운다. 완료 여부는 건드리지 않는다 (완료는 Task 수정에서 한다).
//  2026-11-10 전의 세션은 수행 시간 없이 완료로 남았으므로, 지워도 기록 한 줄만 없어진다.
function focusDeleteSession(taskId, stepId, idx) {
  var task = (typeof tasks !== 'undefined') ? tasks.find(function(t){ return t.id === taskId; }) : null;
  var step = task && task.steps ? task.steps.find(function(x){ return String(x.id) === String(stepId); }) : null;
  if (!step || !Array.isArray(step.focusSessions)) return;
  var gone = step.focusSessions.splice(idx, 1)[0];
  if (!step.focusSessions.length) delete step.focusSessions;
  if (gone && Array.isArray(step.slots)) {
    step.slots = step.slots.filter(function(sl) { return sl.fs !== gone.endedAt; });
    if (!step.slots.length) delete step.slots;
    if (step.completed) { stepFillSlot(step); stepSyncEnd(step); }   // 끝낸 To Do 에는 수행 시간이 하나는 있어야 한다
  }
  if (typeof saveTasks === 'function') saveTasks();
  focusRefreshSiblings();
}

// 완료 여부가 바뀌면 같이 움직여야 하는 화면들
function focusRefreshSiblings() {
  renderFocusWidget();
  if (typeof renderHomeWebWidget === 'function') renderHomeWebWidget();
  if (typeof renderHomeNotif === 'function') renderHomeNotif();
}

// ── 다이얼 (2026-12-14 사용자 요청 — 참고 이미지의 링 타이머) ──
//  아래가 트인 링(300°) + 가운데 지난 시간 · 'FOCUS' + 트인 자리에 재생/일시정지 단추(renderFocusWidget 이 HTML 로 얹는다).
//  한 바퀴 = 60분. 링은 왼쪽 아래 끝에서 시계 방향으로 차오른다.
//  60분을 넘기면 다 찬(진한) 링 위로 옅은 색이 다시 차오르고, 120분부터는 다시 진한 색 — 바퀴마다 번갈아 칠한다.
var FOCUS_DIAL_MIN = 60;
var FOCUS_ARC_GAP = 64;              // 아래쪽 트인 각도(°) — 단추 자리
var FOCUS_ARC_FROM = 180 + FOCUS_ARC_GAP / 2;   // 시작 각도(위 = 0°, 시계 방향)
var FOCUS_ARC_SPAN = 360 - FOCUS_ARC_GAP;

function focusArcPath(r, fromDeg, sweep) {
  var CX = 50, CY = 50;
  function pt(d) { var a = (d - 90) * Math.PI / 180; return (CX + r * Math.cos(a)).toFixed(2) + ' ' + (CY + r * Math.sin(a)).toFixed(2); }
  return 'M' + pt(fromDeg) + ' A' + r + ' ' + r + ' 0 ' + (sweep > 180 ? 1 : 0) + ' 1 ' + pt(fromDeg + sweep);
}

function focusDialSvg(sec, running) {
  var R = 40;
  var mins = sec / 60;
  var lap = Math.floor(mins / FOCUS_DIAL_MIN);
  var frac = (mins % FOCUS_DIAL_MIN) / FOCUS_DIAL_MIN;
  // 바퀴 짝수(0 · 2 …): 옅은 바탕 위에 진한 색 / 홀수(1 · 3 …): 진한 바탕 위에 옅은 색
  var odd = lap % 2 === 1;
  var svg = '<svg class="fw-dial" viewBox="0 0 100 100" aria-hidden="true">';
  svg += '<path class="fw-arc ' + (odd ? 'is-dark' : 'is-track') + '" d="' + focusArcPath(R, FOCUS_ARC_FROM, FOCUS_ARC_SPAN) + '"/>';
  var sweep = frac * FOCUS_ARC_SPAN;
  if (sweep > 0.3) {
    svg += '<path class="fw-arc ' + (odd ? 'is-light' : 'is-dark') + '" d="' + focusArcPath(R, FOCUS_ARC_FROM, sweep) + '"/>';
  }
  svg += '<text x="50" y="46" class="fw-dial-time' + (running ? ' is-running' : '') + '">' + focusFmtDur(sec) + '</text>';
  svg += '<text x="50" y="59" class="fw-dial-label">' + (running || !sec ? 'of ' + FOCUS_DIAL_MIN + ' min' : 'Paused') + '</text>';
  svg += '</svg>';
  return svg;
}

// 재생 단추: 멈춰 있으면 ▶(시작 · 이어서), 재는 중이면 ❚❚(누르면 멈추고 '다시 시작 / 종료' 를 묻는다)
var FOCUS_ICO_PLAY  = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4a.8.8 0 0 0 1.2.7l9.6-6.2a.8.8 0 0 0 0-1.4L9.7 5.1a.8.8 0 0 0-1.2.7z"/></svg>';
var FOCUS_ICO_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5.5" width="3.8" height="13" rx="1"/><rect x="13.7" y="5.5" width="3.8" height="13" rx="1"/></svg>';
function focusPlayBtnHtml(s, running) {
  var dis = !s && !running;
  return '<button type="button" class="fw-play' + (running ? ' is-running' : '') + '"'
    + (dis ? ' disabled title="Choose a to-do first"' : ' title="' + (running ? 'Pause' : (s && s.segments && s.segments.length ? 'Resume' : 'Start')) + '"')
    + ' aria-label="' + (running ? 'Pause' : 'Start') + '" onclick="focusPlayToggle()">'
    + (running ? FOCUS_ICO_PAUSE : FOCUS_ICO_PLAY) + '</button>';
}
function focusPlayToggle() {
  var s = focusLoad();
  if (!s) return;
  if (!s.running) { focusStart(); return; }
  focusPause();
  focusAskPaused();
}

// 일시정지 뒤 '다시 시작할까요, 종료할까요?' — Esc · 바깥 = 멈춘 채로 둔다(▶ 로 이어서 잰다)
function focusAskPaused() {
  var s = focusLoad();
  if (!s) return;
  var old = document.getElementById('tl-ask');
  if (old) old.remove();
  var ov = document.createElement('div');
  ov.id = 'tl-ask';
  ov.className = 'tl-ask-overlay';
  ov.innerHTML = '<div class="tl-ask" role="dialog" aria-modal="true" aria-labelledby="tl-ask-title">'
    + '<div class="tl-ask-title" id="tl-ask-title">Paused</div>'
    + '<div class="tl-ask-name">' + hwEsc(focusCleanText(s.text)) + '</div>'
    + '<div class="tl-ask-sub">' + focusFmtDur(focusElapsedSec(s)) + ' so far</div>'
    + '<div class="tl-ask-acts">'
    +   '<button type="button" class="btn-secondary" data-ans="end">End session</button>'
    +   '<button type="button" class="btn-primary" data-ans="resume">Resume</button>'
    + '</div></div>';
  function done(ans) {
    document.removeEventListener('keydown', onKey, true);
    ov.remove();
    if (ans === 'resume') focusStart();
    else if (ans === 'end') focusEnd();
  }
  function onKey(e) {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(''); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done('resume'); }
  }
  ov.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-ans]') : null;
    if (b) done(b.dataset.ans);
    else if (e.target === ov) done('');
  });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(ov);
  var r = ov.querySelector('[data-ans="resume"]');
  if (r) r.focus();
}

// 시계 크기 = 남는 자리의 80% (2026-12-14 사용자 요청 — 예전엔 자리를 꽉 채워 너무 컸다)
var FOCUS_DIAL_SCALE = 0.92;   // 2026-12-15 사용자 요청: 0.8 → 0.88(10% 크게) → 0.92(아래 여백을 없애며 남는 자리를 조금 채움)
// 시계를 남는 자리에 꽉 채운다.
//  버튼·선택칸·머리글이 쓰고 남은 높이와 가로폭 중 작은 쪽이 지름이 된다.
//  (원이라 한쪽은 반드시 남는다 — 그 방향으로는 가운데 정렬한다)
//
//  ⚠️ 늘어나는 칸(.fw-sess-list)의 지금 높이는 재지 않는다.
//     그 칸은 '시계가 쓰고 남은 자리'를 받아 가므로, 높이를 그대로 더하면
//       시계 크기 → 목록 높이 → 다시 시계 크기
//     로 되물린다. 그래서 다시 그릴 때(시작·정지·종료)마다 값이 다른 데로
//     수렴해 시계가 커졌다 작아졌다 했다.
//     → 늘지 않는 자식(flex-grow: 0)만 더한다. 그러면 시계 지름은 카드 크기와
//       고정 높이 요소들만으로 정해져, 세션 상태가 바뀌어도 그대로다.
//
//  가로가 세로보다 길면(.is-wide) 오른쪽 칸(.fw-side)에 최소 폭 FOCUS_SIDE_MIN 을
//  남기고, 시계는 '높이 − 버튼' 과 '폭 − 오른쪽 칸' 중 작은 쪽이 된다.
//  카드 크기만 보고 배치를 고르므로 배치를 바꿔도 다시 뒤집히지 않는다.
var FOCUS_SIDE_MIN = 150;   // 오른쪽 칸: To Do 이름이 읽히는 최소 폭
function focusSyncDial() {
  var wrap = document.querySelector('#focus-body .fw-wrap');
  var dial = wrap ? wrap.querySelector('.fw-dial-wrap') : null;
  var main = wrap ? wrap.querySelector('.fw-main') : null;
  var side = wrap ? wrap.querySelector('.fw-side') : null;
  if (!wrap || !dial || !main || !side) return;

  // ⚠️ 남는 자리는 wrap 이 아니라 카드 바디에서 잰다.
  //    시계가 wrap 의 최소 폭을 밀어 올려서, wrap 을 재면 '지금 시계 크기'가
  //    그대로 나온다 → 폭을 줄여도 줄어들지 않고 오른쪽이 잘린다.
  var host = document.getElementById('focus-body');
  var hcs = getComputedStyle(host);
  var availW = host.clientWidth  - (parseFloat(hcs.paddingLeft) || 0) - (parseFloat(hcs.paddingRight)  || 0);
  var availH = host.clientHeight - (parseFloat(hcs.paddingTop)  || 0) - (parseFloat(hcs.paddingBottom) || 0);
  if (availW <= 0 || availH <= 0) return;

  var gap = parseFloat(getComputedStyle(wrap).rowGap) || 0;
  var colGap = parseFloat(getComputedStyle(wrap).columnGap) || 0;
  // 오른쪽 칸을 떼 주고도 시계가 80px 은 남아야 옆으로 편다
  var wide = availW > availH && (availW - colGap - FOCUS_SIDE_MIN) >= 80;
  wrap.classList.toggle('is-wide', wide);
  // 늘지 않는 칸(flex-grow: 0)만 더한다 — .fw-sess-list 는 남는 자리를 받는 칸이라 재지 않는다
  var fixedH = function (box) {
    var h = 0, n = 0;
    Array.prototype.forEach.call(box.children, function (el) {
      if (el === dial) return;
      n++;                                      // 사이 여백은 늘어나는 칸도 차지한다
      if (parseFloat(getComputedStyle(el).flexGrow) > 0) return;
      h += el.getBoundingClientRect().height;
    });
    return { h: h, n: n };
  };
  var m = fixedH(main), sd = fixedH(side);

  var size;
  if (wide) {
    size = Math.min(availH - m.h - gap * m.n, availW - colGap - FOCUS_SIDE_MIN);
  } else {
    // 세로 배치: 시계 · 버튼 · (main↔side 사이) · 선택칸 · 머리글 · 목록
    size = Math.min(availW, availH - m.h - sd.h - gap * (m.n + 1 + sd.n - 1));
  }
  size = Math.max(24, size);

  // 가로 배치에선 왼쪽 칸 폭 = 시계 자리 (시계는 그 FOCUS_DIAL_SCALE 배로 가운데에 앉는다)
  main.style.width = wide ? size.toFixed(1) + 'px' : '';
  size = Math.max(24, size * FOCUS_DIAL_SCALE);

  var cur = parseFloat(dial.style.width) || 0;
  if (Math.abs(cur - size) < 0.5) return;    // 값이 그대로면 손대지 않는다
  dial.style.width = size.toFixed(1) + 'px';
  dial.style.height = size.toFixed(1) + 'px';
}

// ── 렌더 ──────────────────────────────────
function renderFocusWidget() {
  var el = document.getElementById('focus-body');
  if (_focusTick) { clearInterval(_focusTick); _focusTick = null; }
  if (!el) return;

  var s = focusLoad();
  var todos = focusOpenTodos();
  var curKey = s ? (s.taskId + ':' + s.stepId) : '';

  var opts = '<option value="">Choose a to-do</option>'
    + todos.map(function(e) {
        var k = e.taskId + ':' + e.stepId;
        return '<option value="' + k + '"' + (k === curKey ? ' selected' : '') + '>'
          + hwEsc(focusCleanText(e.text)) + '</option>';
      }).join('');
  // 진행 중인 세션의 To Do 가 목록에 없을 수 있다(다른 곳에서 완료 처리 등) → 직접 넣어 준다
  if (s && todos.every(function(e){ return (e.taskId + ':' + e.stepId) !== curKey; })) {
    opts += '<option value="' + curKey + '" selected>' + hwEsc(focusCleanText(s.text)) + '</option>';
  }

  var running = !!(s && s.running);
  var sec = focusElapsedSec(s);
  var sessions = focusTodaySessions();

  if (!todos.length && !s && !sessions.length) {
    el.innerHTML = '<div class="fw-wrap">' + emptyWidget('⏱', '') + '</div>';
    return;
  }

  var sessionHtml = sessions.length
    ? sessions.map(function(f) {
        return '<div class="fw-sess">'
          + '<span class="fw-sess-time">' + focusFmtClock(f.endedAt) + '</span>'
          + '<span class="fw-sess-txt" title="' + hwEsc(focusCleanText(f.text)) + '">' + hwEsc(focusCleanText(f.text)) + '</span>'
          + '<span class="fw-sess-dur">' + focusFmtDur(f.durSec) + '</span>'
          + '<button class="fw-sess-del" title="Delete session and its logged time" aria-label="Delete session"'
          + ' onclick="focusDeleteSession(' + f.taskId + ',\'' + f.stepId + '\',' + f.idx + ')">✕</button>'
          + '</div>';
      }).join('')
    : '';

  // 시계가 남는 자리를 다 쓰고, 버튼은 그 아래에 나란히 선다 (.fw-main).
  // To Do 선택·오늘 완료 목록(.fw-side)은 세로로 긴 카드에선 그 아래, 가로로 긴 카드에선
  // 시계 오른쪽에 놓인다 — focusSyncDial 이 .is-wide 를 붙였다 뗀다.
  el.innerHTML = '<div class="fw-wrap">'
    + '<div class="fw-main">'
    +   '<div class="fw-dial-wrap">'
    +     '<div class="fw-dial-svg" id="fw-dial-wrap">' + focusDialSvg(sec, running) + '</div>'
    +     focusPlayBtnHtml(s, running)
    +   '</div>'
    + '</div>'
    + '<div class="fw-side">'
    +   '<select class="fw-select" ' + (running ? 'disabled title="Pause to change"' : '')
    +     ' onchange="focusPickSession(this.value)">' + opts + '</select>'
    +   (sessions.length ? '<div class="fw-sess-head">Today</div>' : '')
    +   '<div class="fw-sess-list">' + sessionHtml + '</div>'
    + '</div>'
    + '</div>';

  focusSyncDial();

  if (running) {
    _focusTick = setInterval(function() {
      var wrap = document.getElementById('fw-dial-wrap');
      // 홈을 벗어나면 그릴 곳이 없다 → 타이머만 멈추고 세션은 그대로 둔다
      if (!wrap) { clearInterval(_focusTick); _focusTick = null; return; }
      wrap.innerHTML = focusDialSvg(focusElapsedSec(focusLoad()), true);
    }, 1000);
  }
}

// ── 6. 인생의 수레바퀴 ────────────────────
function renderHomeLifeWheel() {
  var el = document.getElementById('wheel-body');
  if (!el) return;
  var scores = [0,0,0,0,0,0,0,0];
  var labels = HOME_SECTIONS.slice();
  var colors = HOME_SEC_COLORS.slice();
  if (typeof loadLifeWheel === 'function') {
    loadLifeWheel();
    // 현재 연도 라이프휠 우선, 없으면 최신(lwCurrentYear) 연도로 폴백
    var curY = new Date().getFullYear();
    var yr = (typeof getLwYear === 'function')
      ? (getLwYear(curY) || (typeof lwCurrentYear !== 'undefined' ? getLwYear(lwCurrentYear) : null))
      : null;
    if (yr && Array.isArray(yr.sections)) {
      yr.sections.forEach(function(s, i) {
        if (i >= 8) return;
        scores[i] = s.score || 0;
        var def = (typeof LW_SECTION_DEFAULTS !== 'undefined' && LW_SECTION_DEFAULTS[i]) || {};
        var nm = s.name || def.name;
        if (nm) labels[i] = nm;
        if (s.color) colors[i] = s.color;
      });
      // 바퀴도 Life Wheel 페이지에서 끌어 정한 순서로 돌려 놓는다 (데이터 자리는 그대로)
      if (typeof tlGetSectionOrder === 'function') {
        var ord = tlGetSectionOrder(yr.year);
        scores = ord.map(function(i) { return scores[i]; });
        labels = ord.map(function(i) { return labels[i]; });
        colors = ord.map(function(i) { return colors[i]; });
      }
    }
  }
  el.innerHTML = '<div class="wheel-wrap">' + buildWheelSVG(scores, labels, colors) + '</div>';
  wheelSyncLabelSize(el);
}

// SVG 글자는 viewBox 배율만큼 커져 보인다 — 카드 폭이 달라지면 크기도 달라진다.
// 다른 위젯 본문(12px)과 같아 보이도록, 그린 뒤 실제 배율을 재서 되돌려 준다.
var WHEEL_LABEL_PX = 12;
function wheelSyncLabelSize(root) {
  var svg = root.querySelector('.wheel-wrap svg');
  if (!svg || !svg.viewBox || !svg.viewBox.baseVal) return;
  var w = svg.getBoundingClientRect().width;
  var vb = svg.viewBox.baseVal.width;
  if (!w || !vb) return;
  var units = WHEEL_LABEL_PX / (w / vb);
  svg.querySelectorAll('.wheel-label').forEach(function(t) {
    t.style.fontSize = units.toFixed(2) + 'px';
  });
}

function buildWheelSVG(scores, labels, colors) {
  if (!labels) labels = HOME_SECTIONS;
  if (!colors) colors = HOME_SEC_COLORS;
  // viewBox 안에 라벨 여백을 포함시켜 컨테이너에 꽉 차게 확대(여백 최소화, 텍스트 안 짤림)
  var CX=100,CY=100,R=82,N=8,LR=R+7;
  var pts=scores.map(function(s,i){ var a=((360/N)*i-90)*Math.PI/180,r=(s/10)*R; return (CX+r*Math.cos(a)).toFixed(1)+','+(CY+r*Math.sin(a)).toFixed(1); });
  var path='M'+pts.join('L')+'Z';
  var spokes=scores.map(function(_,i){ var a=((360/N)*i-90)*Math.PI/180; return {x:CX+R*Math.cos(a),y:CY+R*Math.sin(a)}; });
  var lbls=labels.map(function(s,i){
    var a=((360/N)*i-90)*Math.PI/180, dx=Math.cos(a), dy=Math.sin(a);
    var anchor=(Math.abs(dx)<0.3)?'middle':(dx>0?'end':'start');
    return {x:(CX+LR*dx).toFixed(1),y:(CY+LR*dy).toFixed(1),anchor:anchor,label:s,color:colors[i]};
  });
  var svg='<svg viewBox="9 9 182 182" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style="display:block;">';
  [2,4,6,8,10].forEach(function(n){ svg+='<circle cx="'+CX+'" cy="'+CY+'" r="'+((n/10)*R).toFixed(1)+'" fill="none" stroke="var(--border)" stroke-width="1.1"'+(n===10?'':' stroke-dasharray="3.5,2.5"')+'/>'; });
  spokes.forEach(function(s){ svg+='<line x1="'+CX+'" y1="'+CY+'" x2="'+s.x.toFixed(1)+'" y2="'+s.y.toFixed(1)+'" stroke="var(--border)" stroke-width="1.1"/>'; });
  svg+='<path d="'+path+'" fill="rgba(79,110,247,0.12)" stroke="#4F6EF7" stroke-width="2.2" stroke-linejoin="round"/>';
  pts.forEach(function(p,i){ var c=p.split(','); svg+='<circle cx="'+c[0]+'" cy="'+c[1]+'" r="3" fill="'+colors[i]+'" stroke="var(--surface)" stroke-width="1"/>'; });
  // 라벨 글자 크기는 다른 위젯 본문(--fs-base 13px)에 맞춘다.
  // SVG 는 viewBox 기준으로 늘어나므로, 13px 로 보이도록 뷰박스 배율을 계산해 준다.
  lbls.forEach(function(l){ svg+='<text x="'+l.x+'" y="'+l.y+'" text-anchor="'+l.anchor+'" dominant-baseline="middle" class="wheel-label" fill="'+l.color+'" font-weight="600">'+l.label+'</text>'; });
  svg+='</svg>';
  return svg;
}

// ── 7. 빠른 메모 ──────────────────────────
function buildMemoWidget() {
  var el = document.getElementById('memo-body');
  if (!el) return;
  el.innerHTML = '<div class="qm-bar">'
    + '<span class="qm-circle" title="Save memo" onclick="saveQuickMemo()"></span>'
    + '<input type="text" class="qm-input" id="quick-memo-ta" aria-label="New memo" autocomplete="off"'
    + ' onkeydown="if(event.key===\'Enter\'){ saveQuickMemo(); }">'
    + '<div class="qm-icons">'
    + '<button type="button" class="qm-icon" id="qm-date-btn" title="Set date" aria-label="Set date" onclick="qmPickDate()">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9h18M8 2.5v4M16 2.5v4"/></svg>'
    + '<span class="qm-icon-val" id="qm-date-val"></span>'
    + '</button>'
    + '<input type="date" id="qm-date" class="qm-native" onchange="qmSyncLabels()" aria-label="Date">'
    + '</div>'
    + '</div>';
}

// 빠른 메모 바: 날짜/시간 네이티브 피커 열기 + 라벨 갱신
function qmPickDate() {
  var i = document.getElementById('qm-date');
  if (!i) return;
  if (typeof i.showPicker === 'function') { try { i.showPicker(); return; } catch (e) {} }
  i.focus();
}
function qmPickTime() {
  var i = document.getElementById('qm-time');
  if (!i) return;
  if (typeof i.showPicker === 'function') { try { i.showPicker(); return; } catch (e) {} }
  i.focus();
}
function qmSyncLabels() {
  var d = document.getElementById('qm-date'), t = document.getElementById('qm-time');
  var dBtn = document.getElementById('qm-date-btn'), tBtn = document.getElementById('qm-time-btn');
  var dVal = document.getElementById('qm-date-val'), tVal = document.getElementById('qm-time-val');
  if (d && dVal && dBtn) {
    if (d.value) { var p = d.value.split('-'); dVal.textContent = parseInt(p[1], 10) + '/' + parseInt(p[2], 10); dBtn.classList.add('is-set'); }
    else { dVal.textContent = ''; dBtn.classList.remove('is-set'); }
  }
  if (t && tVal && tBtn) {
    if (t.value) { tVal.textContent = t.value; tBtn.classList.add('is-set'); }
    else { tVal.textContent = ''; tBtn.classList.remove('is-set'); }
  }
}

function saveQuickMemo() {
  var ta = document.getElementById('quick-memo-ta');
  if (!ta || !ta.value.trim()) return;
  // 날짜/시간 아이콘 값 수집
  var dEl = document.getElementById('qm-date'), tEl = document.getElementById('qm-time');
  var dueDate = (dEl && dEl.value) ? dEl.value : null;
  var dueTime = (tEl && tEl.value) ? tEl.value : null;
  // notes.js의 createNote()로 저장 → 클라우드 페이지에서 바로 보임
  if (typeof createNote === 'function') {
    if (typeof loadNotes === 'function') loadNotes(); // 기존 메모 덮어쓰기 방지
    createNote(ta.value.trim(), dueDate, dueTime);
  } else {
    var memos = JSON.parse(localStorage.getItem('my-tasklog-notes')||'[]');
    memos.unshift({ id: Date.now()+Math.random(), text: ta.value.trim(), type:'memo', taskId:null, dueDate: dueDate, dueTime: dueTime, createdAt: new Date().toISOString() });
    localStorage.setItem('my-tasklog-notes', JSON.stringify(memos));
  }
  ta.value = '';
  // 저장 확인 토스트 (alert 제거)
  var old = document.getElementById('nb-toast');
  if (old) old.remove();
  var t = document.createElement('div');
  t.id = 'nb-toast'; t.className = 'nb-toast'; t.textContent = 'Memo saved';
  document.body.appendChild(t);
  requestAnimationFrame(function(){ t.classList.add('show'); });
  setTimeout(function(){ t.classList.remove('show'); setTimeout(function(){ t.remove(); }, 300); }, 2200);

  // 홈 메모 위젯 새로고침
  if (typeof buildMemoWidget === 'function') buildMemoWidget();
  if (typeof renderHomeNotesWidget === 'function') renderHomeNotesWidget();
}

// HTML 이스케이프 (홈/위젯 공용 헬퍼)
function hwEsc(text) {
  var d = document.createElement('div');
  d.textContent = (text == null) ? '' : String(text);
  return d.innerHTML;
}

// 오늘 날짜 짧은 표기 (홈 위젯 카드 액션용)
function fmtTodayShort() {
  var d = new Date();
  var days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  return days[d.getDay()] + ', ' + NT_MONTHS[d.getMonth()] + ' ' + d.getDate();
}

// 홈 위젯 빈 상태 플레이스홀더 (아이콘 + 메시지). 아이콘을 비우면 메시지만.
//  2026-12-14 사용자 요청('앱 내부 안내 메세지 일괄 제거'): 아이콘 · 문구 없이 빈칸만 둔다. 인자는 부르는 곳이 많아 그대로 받는다.
function emptyWidget(icon, message) {
  return '<div class="hw-empty" aria-hidden="true"></div>';
}

// 위젯 제목 줄 오른쪽 도구 칸을 채운다 (buildCardShell 의 #<id>-tools)
function hwTools(id, html) {
  var el = document.getElementById(id + '-tools');
  if (el) el.innerHTML = html || '';
}
// Notion 식 도구 단추 아이콘 (stroke, currentColor)
var NT_ICO = {
  filter: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M2 3.5h10M4 7h6M6 10.5h2"/></svg>',
  sort:   '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M4 2v10M1.8 9.8 4 12l2.2-2.2M10 12V2M7.8 4.2 10 2l2.2 2.2"/></svg>',
  search: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>',
  prev:   '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5"/></svg>',
  next:   '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4.5 2.5 8 6 4.5 9.5"/></svg>',
  plus:   '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M7 2v10M2 7h10"/></svg>',
  open:   '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M5.5 2.5h6v6M11.5 2.5 4 10M2.5 6v5.5H8"/></svg>'
};
function ntBtn(label, onclick, opts) {
  opts = opts || {};
  return '<button type="button" class="nt-btn' + (opts.on ? ' is-on' : '') + (opts.cls ? ' ' + opts.cls : '') + '"'
    + (opts.title ? ' title="' + hwEsc(opts.title) + '"' : '') + (opts.aria ? ' aria-label="' + hwEsc(opts.aria) + '"' : '')
    + (opts.on != null ? ' aria-pressed="' + (opts.on ? 'true' : 'false') + '"' : '')
    + ' onclick="' + onclick + '">' + (opts.ico || '') + (label ? '<span>' + label + '</span>' : '') + '</button>';
}
var NT_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var NT_DOW_KO_EN = { '일':'S','월':'M','화':'T','수':'W','목':'T','금':'F','토':'S' };

// 날짜 → 'YYYY-MM-DD' 로컬 키 (캘린더/습관 로그 공용)
function fmtKey(d) {
  d = (d instanceof Date) ? d : new Date(d);
  return d.getFullYear() + '-'
    + String(d.getMonth()+1).padStart(2,'0') + '-'
    + String(d.getDate()).padStart(2,'0');
}


// ============================================
//  🏠 홈 위젯 배치 — 6열 × 4행 격자
//  --------------------------------------------
//  위젯마다 { c, r, w, h } (왼쪽 열 · 윗 행 · 가로 칸수 · 세로 칸수)를 갖는다.
//  · 머리글을 끌어 다른 칸으로 옮긴다. 빈자리면 그냥 가고,
//    다른 위젯 위에 놓으면 크기가 달라도 서로 자리(칸 · 크기)를 맞바꾼다(2026-11-30). 겹치는 배치는 만들지 않는다.
//  · 오른쪽 아래 손잡이를 끌어 칸 단위로 크기를 바꾼다.
//    작게 줄여 빈칸(여백)을 남겨 두는 것도 배치의 하나로 본다.
//  · 어떤 위젯을 띄울지는 설정 > 메뉴에서 고른다.
// ============================================
var HW_COLS = 6, HW_ROWS = 5;

// v9 — 격자가 6×4 에서 6×5 로 한 줄 늘었다 (2026-09-29).
//  v8 배치는 버리지 않고 hwMigrateV8 이 옮겨 온다 — 열 수가 같아 자리는 그대로 쓸 수 있다.
// v10 (2026-12-14) — Notion 시안의 새 기본 배치. v9 · v8 은 지우지 않고 남겨 두고, 옮겨 오지 않는다(새 기본으로 시작).
var HW_LKEY = 'home-layout-v10';
var HW_LKEY_V8 = 'home-layout-v8';

// ── 위젯 목록 — Home 과 Recap 이 함께 쓴다 (2026-11-30, 사용자 요청) ──
//  위젯은 이 목록 하나에만 있고, 두 판(Home · Recap) 모두 여기서 고른다. 판마다 다른 것은 기본 자리(def) · 기본 표시(on)뿐 —
//  home: {...} / recap: {...}. 배치 · 켜고 끄기는 판마다 따로 저장된다(home-layout-v9 · recap-layout-v2).
//  카드 id · 본문 id 가 판과 상관없이 같다 — 한 화면에는 판 하나만 그리므로 겹치지 않는다. 그리는 함수는 요소 id 로만 찾는다.
//  Recap 위젯(연간 달력 · Weekly Tracker)을 그리는 함수는 recap.js 에 있다(이름으로 부르므로 로드 순서와 상관없다).
//  name = 설정 목록 · 자리 바꾸기 안내에 쓰는 이름(Calendar 가 둘이라 월 · 연으로 가른다). 카드 머리글은 title 그대로.
//  ⚠️ 기본으로 켜는 위젯의 기본 자리가 판 안에서 겹치지 않게. 꺼 둔 위젯의 def 는 켤 때 찾을 크기다(hwFindFreeSpot).
var HW_WIDGET_CATALOG = [
  // 2026-12-14 Notion 시안: Schedule(고른 날 목록) 새로, Gantt → Timeline, 기본 배치를 시안대로
  { id:'sched-widget',     title:'Schedule',       nav:'week',      body:'sched-body',     render:'renderHomeScheduleWidget',
    home:{ def:{c:1,r:1,w:4,h:2}, on:true },  recap:{ def:{c:1,r:1,w:3,h:2}, on:false } },
  { id:'cal-widget',       title:'Calendar',       name:'Calendar · Month', nav:'calendar', body:'cal-body',  render:'renderHomeCalendar',
    home:{ def:{c:5,r:4,w:2,h:2}, on:true },  recap:{ def:{c:1,r:1,w:2,h:2}, on:false } },
  { id:'gantt-widget',     title:'Timeline',       nav:'gantt',     body:'gantt-body',     render:'renderHomeGanttMini',
    home:{ def:{c:1,r:3,w:6,h:1}, on:true },  recap:{ def:{c:1,r:1,w:2,h:2}, on:false } },
  { id:'focus-widget',     title:'Focus',          nav:null,        body:'focus-body',     render:'renderFocusWidget',
    home:{ def:{c:5,r:1,w:2,h:2}, on:true },  recap:{ def:{c:1,r:1,w:2,h:2}, on:false } },
  { id:'habit-widget',     title:'Habits',         name:'Habits · 7 days', nav:'habit',  body:'habit-body',     render:'renderHomeHabitWidget',
    home:{ def:{c:1,r:4,w:2,h:2}, on:true },  recap:{ def:{c:1,r:1,w:3,h:3}, on:false } },
  { id:'web-widget',       title:'Web',            nav:'cloud',     body:'web-body',       render:'renderHomeWebWidget',
    home:{ def:{c:3,r:4,w:2,h:2}, on:true },  recap:{ def:{c:1,r:1,w:2,h:2}, on:false } },
  // 2026-12-15 사용자 요청: 메모 추가 창만 있는 위젯 — 적고 Enter 면 Web(Day) 의 Archiving 에 들어간다. 기본은 꺼 둔다(Widgets 에서 켠다)
  { id:'memo-widget',      title:'Memo',           nav:'cloud',     body:'memo-body',      render:'renderHomeMemoWidget',
    home:{ def:{c:1,r:1,w:2,h:1}, on:false }, recap:{ def:{c:1,r:1,w:2,h:1}, on:false } },
  { id:'mandalart-widget', title:'Mandalart',      nav:'mandalart', body:'mandalart-body', render:'renderHomeMandalartWidget',
    home:{ def:{c:4,r:3,w:2,h:3}, on:false }, recap:{ def:{c:1,r:1,w:2,h:3}, on:true } },
  { id:'wheel-widget',     title:'Life Wheel',     nav:'wheel',     body:'wheel-body',     render:'renderHomeLifeWheel',
    home:{ def:{c:6,r:3,w:1,h:2}, on:false }, recap:{ def:{c:1,r:1,w:1,h:2}, on:false } },
  // 아래 둘은 2026-11-27 Recap 과 함께 생겼다 (recap.js)
  { id:'rc-year-widget',   title:'Calendar',       name:'Calendar · Year',  nav:'calendar',  body:'rcyear-body',    render:'renderRecapYearWidget',
    home:{ def:{c:1,r:1,w:3,h:3}, on:false }, recap:{ def:{c:3,r:1,w:4,h:3}, on:true } },
  { id:'rc-track-widget',  title:'Weekly reviews', nav:null,        body:'rctrk-body',     render:'renderRecapTrackerWidget',
    home:{ def:{c:1,r:1,w:3,h:2}, on:true }, recap:{ def:{c:4,r:4,w:3,h:2}, on:true } },
  // 2026-12-11 사용자 요청: 습관마다 올해 1~12월 달성을 색 칸(히트맵)으로 — 7일짜리 Habit Tracker 와는 다른 위젯이다
  { id:'rc-habit-widget',  title:'Habits',         name:'Habits · Year', nav:'habit', body:'rchabit-body', render:'renderRecapHabitWidget',
    home:{ def:{c:1,r:1,w:3,h:2}, on:false }, recap:{ def:{c:1,r:4,w:3,h:2}, on:true } },
];
// 판마다 설정 목록에 늘어놓을 순서 — 그 판에서 원래 쓰던 위젯이 먼저
var HW_BOARD_ORDER = {
  // 흐름 모드(PC)에서는 이 순서대로 두 칸에 차례로 앉는다 — 시안: Schedule | Calendar / Timeline / Habits | Focus / Web | Weekly reviews
  home:  ['sched-widget', 'cal-widget', 'gantt-widget', 'habit-widget', 'focus-widget', 'web-widget', 'memo-widget', 'rc-track-widget', 'mandalart-widget', 'wheel-widget', 'rc-year-widget', 'rc-habit-widget'],
  recap: ['rc-year-widget', 'mandalart-widget', 'rc-habit-widget', 'rc-track-widget', 'sched-widget', 'cal-widget', 'web-widget', 'memo-widget', 'focus-widget', 'habit-widget', 'wheel-widget', 'gantt-widget'],
};
// 판 하나의 위젯 목록 — 격자 엔진이 읽는 모양 { id, title, name, nav, body, render, def, on }
function hwBoardWidgets(boardId) {
  var order = HW_BOARD_ORDER[boardId] || HW_WIDGET_CATALOG.map(function (w) { return w.id; });
  return order.map(function (id) {
    var w = HW_WIDGET_CATALOG.find(function (x) { return x.id === id; });
    if (!w) return null;
    var b = w[boardId] || {};
    return { id: w.id, title: w.title, name: w.name || w.title, nav: w.nav, body: w.body, render: w.render,
             def: b.def || { c: 1, r: 1, w: 2, h: 2 }, on: !!b.on };
  }).filter(Boolean);
}
// 지금 판(Home)의 위젯 목록. 다른 판을 그릴 때는 hwUseBoard 가 이 전역을 바꿔 끼운다
var HOME_WIDGETS = hwBoardWidgets('home');
// v8(6×4) 시절 기본 자리 — v8 에 자리가 저장되지 않은 위젯은 그때 이 자리에 있었다
var HW_DEF_V8 = {
  'habit-widget': {c:1,r:3,w:3,h:2}, 'mandalart-widget': {c:4,r:3,w:2,h:2},
  'wheel-widget': {c:6,r:3,w:1,h:1}, 'gantt-widget': {c:6,r:4,w:1,h:1}
};

// ── 격자 판 (2026-11-27 Recap) ──
//  격자 엔진(hw*)은 전역 HW_LKEY · HOME_WIDGETS · HW_COLS · HW_ROWS 를 읽는다. Recap 은 같은 엔진을
//  자기 위젯 목록 · 자기 저장 키로 쓴다 — 화면을 그릴 때 hwUseBoard 로 판을 바꿔 끼운다.
//  설정 › Home 탭처럼 다른 화면에서 Home 판을 만질 때는 hwWithBoard(HW_HOME_BOARD, fn) 로 잠깐 바꿨다 돌려놓는다.
var HW_HOME_BOARD = { id: 'home', lkey: HW_LKEY, widgets: HOME_WIDGETS, cols: HW_COLS, rows: HW_ROWS, render: 'renderHomeView' };
var _hwBoard = HW_HOME_BOARD;
function hwUseBoard(b) {
  if (!b) return;
  _hwBoard = b;
  HW_LKEY = b.lkey; HOME_WIDGETS = b.widgets; HW_COLS = b.cols; HW_ROWS = b.rows;
}
function hwWithBoard(b, fn) {
  var prev = _hwBoard;
  hwUseBoard(b);
  try { return fn(); } finally { hwUseBoard(prev); }
}
// 지금 판의 화면을 다시 그린다 (옮기기 · 켜기 뒤)
function hwRenderBoard() {
  var fn = window[_hwBoard.render];
  if (typeof fn === 'function') fn();
}

function hwDef(id) { return HOME_WIDGETS.find(function (w) { return w.id === id; }); }

// v8 → v9: 지금 보이는 배치를 그대로 살리고, 맨 아래(4행)에 닿은 위젯만 새 5행까지 한 칸 늘린다.
//  5행은 비어 있었으므로 겹칠 일이 없고, 빈 줄이 남지 않는다. 행 높이 몫(rows)은 4행 값을 한 번 더 붙인다.
//  한 번 옮기면 v9 가 생기므로 다시 돌지 않는다. v8 은 되돌릴 때를 위해 지우지 않는다.
function hwMigrateV8() {
  var old;
  try { old = JSON.parse(localStorage.getItem(HW_LKEY_V8)); } catch (e) { old = null; }
  if (!old || typeof old !== 'object') return null;
  var L = { place: {}, visible: old.visible || {} };
  HOME_WIDGETS.forEach(function (w) {
    var p = (old.place && old.place[w.id]) || HW_DEF_V8[w.id] || w.def;
    p = { c: p.c, r: p.r, w: p.w, h: p.h };
    if (p.r + p.h - 1 === 4) p.h += 1;
    L.place[w.id] = p;
  });
  if (Array.isArray(old.cols) && old.cols.length === HW_COLS) L.cols = old.cols.slice();
  if (Array.isArray(old.rows) && old.rows.length === 4) L.rows = old.rows.concat([old.rows[3]]);
  return L;
}

function hwLoadLayout() {
  var raw = null;
  try { raw = localStorage.getItem(HW_LKEY); } catch (e) {}
  if (raw == null) {
    // 옛 배치가 있으면 옮겨 온다 — Home 은 v8, Recap 은 v1 (recap.js recapMigrateV1)
    var mig = (_hwBoard.id === 'home') ? null : (typeof _hwBoard.migrate === 'function' ? _hwBoard.migrate() : null);
    if (mig) { hwSaveLayout(mig); return mig; }
    return {};
  }
  try { return JSON.parse(raw) || {}; } catch (e) { return {}; }
}
function hwSaveLayout(o) { try { localStorage.setItem(HW_LKEY, JSON.stringify(o)); } catch (e) {} }

// ── 표시 여부 ──
function hwVisible(id) {
  var L = hwLoadLayout();
  if (L.visible && typeof L.visible[id] === 'boolean') return L.visible[id];
  var d = hwDef(id);
  return d ? d.on : false;
}
function hwVisibleWidgets() { return HOME_WIDGETS.filter(function (w) { return hwVisible(w.id); }); }

// 켜면 true. 빈 칸에 앉히고, 빈 칸이 하나도 없으면 다른 위젯을 나눠 자리를 만든다(hwMakeRoom, 2026-12-11 사용자 요청
//  '모든 위젯을 페이지 구분 없이') — 예전엔 빈 칸이 없으면 켜지지 않아, 30칸이 꽉 찬 Recap · Today 에는 다른 위젯을 올릴 수 없었다.
//  모든 위젯이 1칸짜리로 격자가 꽉 찼을 때만 false. 나눈 위젯의 이름은 _hwShrunk 에 남는다(알림용).
var _hwShrunk = '';
function hwSetVisible(id, on) {
  _hwShrunk = '';
  var L = hwLoadLayout();
  if (!L.visible) L.visible = {};
  if (on) {
    // 새로 켠 위젯이 남의 자리에 겹치지 않도록, 빈 곳을 찾아 앉힌다
    if (!L.place) L.place = {};
    var d = hwDef(id);
    var spot = hwFindFreeSpot(L, id, d ? d.def.w : 1, d ? d.def.h : 1);
    if (!spot) {
      var room = hwMakeRoom(id, d ? d.def.w : 1, d ? d.def.h : 1);
      if (!room) return false;
      L.place[room.from] = room.keep;
      spot = room.spot;
      var fd = hwDef(room.from);
      _hwShrunk = fd ? (fd.name || fd.title) : '';
    }
    L.place[id] = spot;
  }
  L.visible[id] = !!on;
  hwSaveLayout(L);
  if (typeof currentMenu !== 'undefined' && currentMenu === _hwBoard.id) hwRenderBoard();
  return true;
}

// ── 배치 ──
function hwPlace(id) {
  var L = hwLoadLayout();
  var p = (L.place && L.place[id]) || (hwDef(id) || {}).def || { c:1, r:1, w:1, h:1 };
  return { c: p.c, r: p.r, w: p.w, h: p.h };
}
function hwSetPlace(id, p) {
  var L = hwLoadLayout();
  if (!L.place) L.place = {};
  L.place[id] = { c: p.c, r: p.r, w: p.w, h: p.h };
  hwSaveLayout(L);
}

// 격자 점유표 — exceptId 는 비워 둔 것으로 친다
function hwOccupancy(exceptId) {
  var grid = [];
  for (var r = 0; r <= HW_ROWS; r++) grid.push(new Array(HW_COLS + 1).fill(null));
  hwVisibleWidgets().forEach(function (w) {
    if (w.id === exceptId) return;
    var p = hwPlace(w.id);
    for (var rr = p.r; rr < p.r + p.h; rr++)
      for (var cc = p.c; cc < p.c + p.w; cc++)
        if (rr <= HW_ROWS && cc <= HW_COLS) grid[rr][cc] = w.id;
  });
  return grid;
}

function hwFits(p) {
  return p.c >= 1 && p.r >= 1 && p.w >= 1 && p.h >= 1
    && p.c + p.w - 1 <= HW_COLS && p.r + p.h - 1 <= HW_ROWS;
}
// 그 자리에 놓을 수 있는가 (격자 밖으로 나가지 않고, 남과 겹치지 않는가)
function hwAreaFree(p, exceptId) {
  if (!hwFits(p)) return false;
  var g = hwOccupancy(exceptId);
  for (var r = p.r; r < p.r + p.h; r++)
    for (var c = p.c; c < p.c + p.w; c++)
      if (g[r][c]) return false;
  return true;
}
// 그 칸을 차지하고 있는 위젯 id
function hwAt(c, r, exceptId) { return hwOccupancy(exceptId)[r] ? hwOccupancy(exceptId)[r][c] : null; }

// 켤 때 앉힐 빈자리 찾기 — 원하는 크기부터 시작해 안 되면 점점 줄인다.
//  2026-11-30: 들어가는 가장 큰 크기(넓이 순, 같으면 원래 모양에 가까운 것)를 고른다 — 예전엔 원래 크기 → 한 줄 → 1칸만 봐서
//  2×2 빈자리가 있어도 3×3 위젯이 1×1 로 앉았다. Home · Recap 이 위젯을 함께 쓰면서 남의 판 위젯을 빈칸에 켜는 일이 잦아졌다.
function hwFindFreeSpot(L, id, w, h) {
  var tries = [];
  for (var tw = w; tw >= 1; tw--) for (var th = h; th >= 1; th--) tries.push([tw, th]);
  var ratio = w / h;
  tries.sort(function (a, b) { return (b[0] * b[1]) - (a[0] * a[1]) || (Math.abs(a[0] / a[1] - ratio) - Math.abs(b[0] / b[1] - ratio)); });
  for (var t = 0; t < tries.length; t++) {
    for (var r = 1; r <= HW_ROWS; r++) {
      for (var c = 1; c <= HW_COLS; c++) {
        var p = { c:c, r:r, w:tries[t][0], h:tries[t][1] };
        if (hwAreaFree(p, id)) return p;
      }
    }
  }
  return null;   // 자리가 없으면 저장된(또는 기본) 자리를 그대로 쓴다
}

// 빈 칸이 없을 때 — 켜져 있는 위젯 하나를 잘라 새 위젯 자리를 만든다. 오른쪽 열들이나 아래 줄들을 떼어 준다(떼고 남는 쪽이 늘 더 크거나 같다).
//  고르는 순서: 새 위젯의 원래 크기에 가장 가깝게 들어가는 것 → 더 큰 위젯을 나누는 것. 돌려주는 값 { from, keep, spot }
function hwMakeRoom(id, w, h) {
  var best = null;
  hwVisibleWidgets().forEach(function (x) {
    if (x.id === id) return;
    var q = hwPlace(x.id), k;
    function cand(keep, spot) {
      var fit = Math.min(spot.w, w) * Math.min(spot.h, h), area = q.w * q.h;
      // 넓은 위젯을 먼저 — 두 칸짜리를 반으로 쪼개면 둘 다 못 쓰게 작아진다
      var score = fit * 2 + area;
      if (!best || score > best.score) best = { from: x.id, keep: keep, spot: spot, score: score };
    }
    for (k = 1; k <= Math.floor(q.h / 2); k++)
      cand({ c: q.c, r: q.r, w: q.w, h: q.h - k }, { c: q.c, r: q.r + q.h - k, w: q.w, h: k });
    for (k = 1; k <= Math.floor(q.w / 2); k++)
      cand({ c: q.c, r: q.r, w: q.w - k, h: q.h }, { c: q.c + q.w - k, r: q.r, w: k, h: q.h });
  });
  return best;
}

// ── 편집 중 위젯 고르기 줄 (2026-12-11, 사용자 요청) ──
//  배치 편집을 켜면 격자 위에 모든 위젯이 이름표로 늘어선다 — 누르면 이 화면(Today · Recap)에 올리거나 내린다.
//  설정 › Today · Recap 탭의 켜고 끄기와 같은 값이다.
function hwPaletteSync() {
  var page = document.querySelector('.home-page'), old = document.getElementById('hw-palette');
  if (!page || !_hwEditOn) { if (old) old.remove(); return; }
  var html = '<span class="hw-pal-h">Widgets</span>' + HOME_WIDGETS.map(function (w) {
    var on = hwVisible(w.id), nm = hwEsc(w.name || w.title);
    return '<button type="button" class="hw-pal-chip' + (on ? ' is-on' : '') + '" aria-pressed="' + on + '" onclick="hwPaletteToggle(\'' + w.id + '\')"'
      + ' title="' + (on ? 'Remove from this page' : 'Add to this page') + '">' + nm + '</button>';
  }).join('');
  if (!old) {
    old = document.createElement('div');
    old.id = 'hw-palette';
    old.className = 'hw-palette';
    page.insertBefore(old, page.firstChild);
  }
  old.innerHTML = html;
}
function hwPaletteToggle(id) {
  var on = hwVisible(id);
  if (on && hwVisibleWidgets().length <= 1) { hwToast('Keep at least one widget'); return; }
  if (hwSetVisible(id, !on) === false) hwToast('The grid is full — remove a widget first');
  else if (_hwShrunk) hwToast(_hwShrunk + ' was made smaller to make room');
}
function hwToast(msg) { if (typeof showNbToast === 'function') showNbToast(msg); else alert(msg); }

// ── 그리기 ──────────────────────────────────
// ── Notion 페이지 흐름 (2026-12-14 3단계, 사용자 '시안과 너무 다르다') ──
//  PC 에서는 화면 높이에 맞춰 30칸에 끼워 넣는 격자 대신, 시안처럼 두 칸짜리 문서 흐름으로 늘어놓는다 —
//  위젯은 내용만큼 높이를 갖고 페이지가 스크롤한다. 순서는 판의 위젯 목록 순서(HW_BOARD_ORDER), 넓은 위젯은 두 칸.
//  켜고 끄기는 예전 그대로(설정 · Edit layout 의 이름표). 끌어 옮기기 · 크기 바꾸기는 이 모드에 없다. 폰은 예전처럼 한 줄.
var HW_FLOW_WIDE = { 'gantt-widget': 1, 'rc-year-widget': 1 };
function hwFlowMode() { return window.innerWidth > 768; }
// ── 줄 배치 (2026-12-14 사용자 요청: 위젯은 언제나 조정, 같은 줄의 위젯은 같은 높이, 위치 · 가로 · 세로 조정) ──
//  배치 = 줄 목록. 줄 = { h: 높이 px, items: [{ id, w: 폭 몫 }] } — 판의 배치 키(home-layout-v10 · recap-layout-v2)의 flow 에 둔다.
//  · 옮기기: 위젯 제목 줄을 끌어 다른 위젯 옆(그 줄에 들어감, 한 줄 3개까지)이나 줄 사이(새 줄)에 놓는다
//  · 가로: 같은 줄 두 위젯 사이 빈칸을 끈다(두 위젯이 폭을 주고받는다)
//  · 세로: 줄 아래 빈칸을 끈다(그 줄 위젯 모두 같은 높이)
//  저장된 줄이 없으면 판의 위젯 순서대로 두 개씩(넓은 위젯은 혼자) 줄을 만든다. 폰은 예전처럼 한 줄 격자.
var HW_FLOW_H = { 'sched-widget': 340, 'cal-widget': 340, 'gantt-widget': 220, 'habit-widget': 280, 'focus-widget': 280,
  'web-widget': 360, 'memo-widget': 90, 'rc-track-widget': 360, 'mandalart-widget': 320, 'wheel-widget': 320, 'rc-year-widget': 480, 'rc-habit-widget': 320 };
var HW_FLOW_MAX = 3, HW_FLOW_MINW = 180, HW_FLOW_MINH = 120, HW_FLOW_MAXH = 1400;
function hwFlowDefH(id) { return HW_FLOW_H[id] || 300; }
function hwFlowRows() {
  var vis = hwVisibleWidgets().map(function (w) { return w.id; });
  var L = hwLoadLayout(), rows = [], used = {}, saved = Array.isArray(L.flow);
  (L.flow || []).forEach(function (r) {
    var items = (r && r.items || []).filter(function (it) { return it && vis.indexOf(it.id) >= 0 && !used[it.id]; })
      .map(function (it) { used[it.id] = 1; return { id: it.id, w: (it.w > 0 ? +it.w : 1) }; });
    if (items.length) rows.push({ h: Math.max(HW_FLOW_MINH, +r.h || hwFlowDefH(items[0].id)), items: items });
  });
  var pend = null;
  vis.filter(function (id) { return !used[id]; }).forEach(function (id) {
    if (!saved && !HW_FLOW_WIDE[id] && pend) {
      pend.items.push({ id: id, w: 1 }); pend.h = Math.max(pend.h, hwFlowDefH(id)); pend = null; return;
    }
    var r = { h: hwFlowDefH(id), items: [{ id: id, w: HW_FLOW_WIDE[id] ? 1 : 1.65 }] };
    rows.push(r);
    pend = (!saved && !HW_FLOW_WIDE[id]) ? r : null;
  });
  return rows;
}
function hwFlowSave(rows) {
  var L = hwLoadLayout();
  L.flow = rows.filter(function (r) { return r.items.length; }).map(function (r) {
    return { h: Math.round(r.h), items: r.items.map(function (it) { return { id: it.id, w: Math.round(it.w * 1000) / 1000 }; }) };
  });
  hwSaveLayout(L);
}
function hwFlowHtml() {
  return hwFlowRows().map(function (r, ri) {
    return '<div class="nt-row" data-row="' + ri + '" style="height:' + r.h + 'px">'
      + r.items.map(function (it, i) {
        var w = hwDef(it.id);
        if (!w) return '';
        var c = buildCardShell(w.id, w.title, w.nav, w.body, null)
          .replace('<div class="card" id=', '<div class="card" style="flex-grow:' + it.w + '" data-flow-row="' + ri + '" data-flow-i="' + i + '" id=');
        return (i ? '<div class="nt-vgrip" data-row="' + ri + '" data-i="' + i + '" title="Drag to change widths"></div>' : '') + c;
      }).join('')
      + '</div><div class="nt-hgrip" data-row="' + ri + '" title="Drag to change the height of this row"></div>';
  }).join('');
}
function buildHomeLayout() {
  if (hwFlowMode()) {
    return '<div class="home-page"><div class="nt-flow-rows" id="nt-flow">' + hwFlowHtml() + '</div></div>';
  }
  var cards = hwVisibleWidgets().map(function (w) {
    var p = hwPlace(w.id);
    return buildCardShell(w.id, w.title, w.nav, w.body, p);
  }).join('');
  return '<div class="home-page">' + ntPageHead(_hwBoard.id === 'home' ? 'Today' : 'Recap') + '<div class="home-grid" id="home-grid">' + cards + '</div></div>';
}

// Notion 식 페이지 제목 (2026-12-14) — Today · Recap 이 함께 쓴다
function ntPageHead(title) {
  // 2026-12-14 2단계: 모든 페이지가 위쪽 제목 줄(#topbar)을 쓰므로 PC · 폰 모두 따로 그리지 않는다
  return '';
  var d = new Date();
  var sub = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getDay()] + ', '
    + ['January','February','March','April','May','June','July','August','September','October','November','December'][d.getMonth()]
    + ' ' + d.getDate() + ', ' + d.getFullYear();
  var wk = (typeof getWeekKey === 'function') ? String(getWeekKey()).split('-W')[1] : '';
  return '<header class="nt-page-head"><h1 class="nt-page-title">' + title + '</h1>'
    + '<div class="nt-page-sub"><span>' + sub + '</span>' + (wk ? '<span>Week ' + parseInt(wk, 10) + '</span>' : '') + '</div></header>';
}

function renderHomeView() {
  var content = document.getElementById('page-content');
  if (!content) return;
  hwUseBoard(HW_HOME_BOARD);
  renderHomeEditBtn();
  content.innerHTML = buildHomeLayout();
  hwVisibleWidgets().forEach(function (w) {
    var fn = window[w.render];
    if (typeof fn === 'function') { try { fn(); } catch (e) {} }
  });
  hwInitLayout();
}

// 위젯 하나만 다시 그린다 (배치가 바뀌면 내부 크기도 다시 맞춰야 한다)
function hwRerender(id) {
  var w = hwDef(id);
  if (!w) return;
  var fn = window[w.render];
  if (typeof fn === 'function') { try { fn(); } catch (e) {} }
}

// ── 배치 적용 · 손잡이 부착 ──────────────────
function hwApplyPlace(el, p) {
  el.style.gridColumn = p.c + ' / span ' + p.w;
  el.style.gridRow    = p.r + ' / span ' + p.h;
}

function hwInitLayout() {
  hwGuideHide();   // 다시 그리면 안내선 칸도 같이 지워진다 — 표시 상태를 맞춰 둔다
  var grid = document.getElementById('home-grid');
  if (!grid) {
    // Notion 흐름(PC) — 격자 손잡이 없이 크기 반응만 (calSyncScale · focusSyncDial …)
    if (document.getElementById('nt-flow')) { hwPaletteSync(); hwFlowInit(); hwSyncResponsive(); }
    return;
  }
  hwPaletteSync();   // 격자 높이가 달라지므로 경계선 손잡이를 놓기 전에
  hwApplyTracks(grid);
  hwVisibleWidgets().forEach(function (w) {
    var el = document.getElementById(w.id);
    if (!el) return;
    hwApplyPlace(el, hwPlace(w.id));
    hwAddMoveHandle(el, w.id);
    hwAddResizeGrip(el, w.id);
  });
  hwAddGridDrop(grid);
  hwAddTrackHandles(grid);
  hwApplyEditMode();
  hwSyncResponsive();
}

// ── 배치 편집 모드 (2026-11-11, 사용자 요청) ──────────────────
//  평소에는 손잡이·경계선·안내선이 없다. 홈 머리글의 '위젯 배치' 버튼으로 켜면
//  그때만 끌어 옮기기 · 크기 손잡이 · 경계선 조정 · 6×5 안내선이 나온다.
//  예전에는 늘 켜져 있어서 홈 위에서 마우스를 움직이기만 해도 격자가 떴다.
//  다른 메뉴로 가면 navToMenu 가 끈다. 폰은 격자를 한 줄로 접으므로 버튼을 감춘다(theme.css).
var _hwEditOn = false;

function renderHomeEditBtn() {
  var slot = document.getElementById('topbar-home-slot');
  if (!slot) return;
  slot.innerHTML = _hwEditOn
    ? '<button type="button" class="btn-primary hw-edit-btn is-on" onclick="hwSetEditMode(false)" aria-pressed="true">Done</button>'
    : '<button type="button" class="btn-secondary hw-edit-btn" onclick="hwSetEditMode(true)" aria-pressed="false"'
      + ' title="Add or remove widgets — drag a title to move, drag the gaps to resize">'
      + '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
      + '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/>'
      + '<rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><path d="M17 14v6M14 17h6"/></svg>'
      + '<span>Widgets</span></button>';
}

function hwSetEditMode(on) {
  _hwEditOn = !!on;
  renderHomeEditBtn();
  hwPaletteSync();
  hwSyncResponsive();
  // 경계선 손잡이는 px 로 놓여 있다. 부팅 직후(사이드바가 접히는 중)나 창 크기가 바뀐 뒤에 재 둔 값이면
  // 엉뚱한 자리에 선이 그어지므로, 켤 때 지금 격자로 다시 잰다.
  var grid = document.getElementById('home-grid');
  if (grid && _hwEditOn) hwAddTrackHandles(grid);
  hwApplyEditMode();
}

// 지금 상태를 화면에 맞춘다 — 격자를 다시 그린 뒤에도 불린다(hwInitLayout)
function hwApplyEditMode() {
  var grid = document.getElementById('home-grid');
  if (!grid) return;
  grid.classList.toggle('is-edit', _hwEditOn);
  Array.prototype.forEach.call(grid.querySelectorAll('.hw-drag-head'), function (h) {
    h.setAttribute('draggable', _hwEditOn ? 'true' : 'false');
  });
  hwGuideRest();
}

// 끌기가 끝나거나 손잡이에서 손을 떼면 돌아갈 상태 — 편집 중이면 옅은 안내선, 아니면 없음
function hwGuideRest() {
  if (_hwEditOn) hwGuideShow(null, true);
  else hwGuideHide();
}

// Esc 로 편집을 마친다 (끄는 중이 아닐 때만)
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && _hwEditOn && !_hwEditing && document.getElementById('home-grid')) hwSetEditMode(false);
});

// ── 칸 경계선 끌어 열 너비 · 행 높이 조정 ──────────────────
//  경계마다 얇은 손잡이를 얹는다. 격자 위에 절대 위치로 올리므로
//  칸 배치에는 끼어들지 않는다. 트랙 크기가 바뀌면 다시 놓는다.
var HW_TRACK_MIN = 60;   // 한 칸이 이보다 좁아지면 안쪽 내용이 못 버틴다

function hwAddTrackHandles(grid) {
  Array.prototype.forEach.call(grid.querySelectorAll('.hw-track'), function (el) { el.remove(); });
  var t = hwTracks(grid);
  var pos;

  pos = 0;
  for (var i = 0; i < t.cols.length - 1; i++) {
    pos += t.cols[i];
    grid.appendChild(hwMakeTrackHandle('col', i, pos + t.gapC / 2));
    pos += t.gapC;
  }
  pos = 0;
  for (var j = 0; j < t.rows.length - 1; j++) {
    pos += t.rows[j];
    grid.appendChild(hwMakeTrackHandle('row', j, pos + t.gapR / 2));
    pos += t.gapR;
  }
}

function hwMakeTrackHandle(kind, idx, offset) {
  var h = document.createElement('div');
  h.className = 'hw-track hw-track-' + kind;
  h.title = (kind === 'col') ? 'Drag to resize the column' : 'Drag to resize the row';
  h.style[kind === 'col' ? 'left' : 'top'] = offset + 'px';
  h.addEventListener('mousedown', function (e) { hwTrackDrag(e, kind, idx, h, offset); });
  // 경계선에 올리기만 해도 칸 구역을 보여 준다 — 끌기 전에 어디가 몇 번째 칸인지 알 수 있게
  h.addEventListener('mouseenter', function () { if (!_hwEditing) hwGuideShow(null, true); });
  h.addEventListener('mouseleave', function () { if (!_hwEditing) hwGuideRest(); });
  return h;
}

function hwTrackDrag(e, kind, idx, handle, offset) {
  e.preventDefault(); e.stopPropagation();
  var grid = document.getElementById('home-grid');
  if (!grid) return;
  _hwEditing = true;
  hwGuideShow(null);
  if (handle) handle.classList.add('is-active');
  var isCol = (kind === 'col');
  var t = hwTracks(grid);
  var sizes = (isCol ? t.cols : t.rows).slice();
  var start = isCol ? e.clientX : e.clientY;
  var a0 = sizes[idx], b0 = sizes[idx + 1];
  var totalPx = sizes.reduce(function (s, v) { return s + v; }, 0);
  var frs = hwTrackFr(isCol ? 'cols' : 'rows');
  var totalFr = frs.reduce(function (s, v) { return s + v; }, 0);
  var moved = sizes.slice();

  function mm(ev) {
    var d = (isCol ? ev.clientX : ev.clientY) - start;
    d = Math.max(HW_TRACK_MIN - a0, Math.min(b0 - HW_TRACK_MIN, d));
    moved = sizes.slice();
    moved[idx] = a0 + d;
    moved[idx + 1] = b0 - d;
    // 끄는 동안은 px 로 바로 반영 (fr 로 환산하면 반올림이 눈에 띈다)
    grid.style[isCol ? 'gridTemplateColumns' : 'gridTemplateRows'] =
      moved.map(function (v) { return v + 'px'; }).join(' ');
    // 잡은 경계선이 손을 따라오게 (예전엔 놓을 때까지 제자리에 있어서 지금 경계가 어디인지 안 보였다)
    if (handle) handle.style[isCol ? 'left' : 'top'] = (offset + moved[idx] - a0) + 'px';
    hwTrackBadge(grid, isCol, idx, moved);
    hwSyncResponsive();
  }
  function mu() {
    document.removeEventListener('mousemove', mm);
    document.removeEventListener('mouseup', mu);
    document.body.classList.remove('hw-resizing');
    _hwEditing = false;
    // px → fr 로 되돌려 저장한다. 창 크기가 달라져도 비율이 유지된다.
    hwSetTrackFr(isCol ? 'cols' : 'rows', moved.map(function (v) { return v / totalPx * totalFr; }));
    hwApplyTracks(grid);
    hwAddTrackHandles(grid);
    hwGuideRest();
    hwSyncResponsive();
  }
  document.body.classList.add('hw-resizing');
  document.addEventListener('mousemove', mm);
  document.addEventListener('mouseup', mu);
}

// ── 격자 칸 크기 (열 너비 · 행 높이) ──────────────────────
//  칸을 모두 똑같이 두지 않는다. 열마다 · 행마다 몫(fr)을 따로 갖고,
//  경계선을 끌어 그 몫을 옮긴다. 화면 폭이 달라져도 비율이 유지되도록
//  px 이 아니라 fr 로 저장한다.
function hwTrackFr(kind) {
  var L = hwLoadLayout();
  var n = (kind === 'cols') ? HW_COLS : HW_ROWS;
  var a = L[kind];
  if (Array.isArray(a) && a.length === n && a.every(function (v) { return typeof v === 'number' && v > 0; })) return a.slice();
  return new Array(n).fill(1);
}
function hwSetTrackFr(kind, arr) {
  var L = hwLoadLayout();
  L[kind] = arr.map(function (v) { return Math.round(v * 1000) / 1000; });
  hwSaveLayout(L);
}
function hwApplyTracks(grid) {
  grid.style.gridTemplateColumns = hwTrackFr('cols').map(function (f) { return f + 'fr'; }).join(' ');
  grid.style.gridTemplateRows    = hwTrackFr('rows').map(function (f) { return f + 'fr'; }).join(' ');
}

// 지금 그려진 트랙의 실제 픽셀 크기
function hwTracks(grid) {
  var cs = getComputedStyle(grid);
  return {
    cols: cs.gridTemplateColumns.split(' ').map(parseFloat),
    rows: cs.gridTemplateRows.split(' ').map(parseFloat),
    gapC: parseFloat(cs.columnGap) || 0,
    gapR: parseFloat(cs.rowGap) || 0,
    rect: grid.getBoundingClientRect()
  };
}

// 화면 좌표가 몇 번째 칸인지 (칸 크기가 제각각이므로 트랙을 훑어 찾는다)
function hwCellAt(grid, x, y) {
  var t = hwTracks(grid);
  function pick(pos, sizes, gap) {
    var acc = 0;
    for (var i = 0; i < sizes.length; i++) {
      acc += sizes[i];
      if (pos <= acc) return i + 1;
      acc += gap;
    }
    return sizes.length;
  }
  return {
    c: Math.max(1, Math.min(HW_COLS, pick(x - t.rect.left, t.cols, t.gapC))),
    r: Math.max(1, Math.min(HW_ROWS, pick(y - t.rect.top,  t.rows, t.gapR)))
  };
}

// ── 옮기기 (머리글 드래그) ──
var _hwDrag = null;
function hwAddMoveHandle(card, id) {
  var head = card.querySelector('.card-header');
  if (!head) return;
  head.setAttribute('draggable', _hwEditOn ? 'true' : 'false');
  head.classList.add('hw-drag-head');
  head.addEventListener('dragstart', function (e) {
    if (!_hwEditOn) { e.preventDefault(); return; }   // 배치 편집을 켰을 때만 옮긴다
    _hwDrag = { id: id };
    if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', id); } catch (_) {} }
    // 끌기가 시작된 뒤에 그린다 — dragstart 안에서 DOM 을 바꾸면 크롬이 끌기를 취소할 수 있다
    setTimeout(function () { card.classList.add('hw-dragging'); _hwEditing = true; hwGuideShow(id); }, 0);
  });
  head.addEventListener('dragend', function () {
    card.classList.remove('hw-dragging');
    _hwDrag = null;
    _hwEditing = false;
    hwClearGhost();
    hwGuideRest();
  });
}

function hwGhost(grid) {
  var g = grid.querySelector('.hw-ghost');
  if (!g) { g = document.createElement('div'); g.className = 'hw-ghost'; grid.appendChild(g); }
  return g;
}
function hwClearGhost() {
  var g = document.querySelector('.hw-ghost');
  if (g) g.remove();
}
// 자리 미리보기에 크기를 적는다 — '2 × 3 칸'
function hwGhostLabel(g, p, ok) {
  g.textContent = ok ? (p.w + ' × ' + p.h) : 'Overlaps another widget';
}

// ── 편집 안내선 (2026-11-11) ──────────────────
//  옮기기 · 크기 조정 · 경계선 조정 중에 6×5 칸 전체를 점선으로 그린다.
//  카드가 칸을 덮고 있어서 예전에는 세로 경계가 어디인지 보이지 않았다.
//  칸은 격자의 자식으로 같은 자리에 놓으므로(display:contents 묶음),
//  경계선을 끄는 동안 트랙 크기가 바뀌면 안내선도 저절로 따라간다.
//  비어 있는 칸은 옅게 칠해 '여기는 남는 자리'임을 보여 준다.
var _hwEditing = false;
function hwGuideShow(activeId, peek) {
  var grid = document.getElementById('home-grid');
  if (!grid) return;
  hwGuideHide();
  var occ = hwOccupancy(activeId);
  var box = document.createElement('div');
  box.className = 'hw-guide';
  var html = '';
  for (var r = 1; r <= HW_ROWS; r++) {
    for (var c = 1; c <= HW_COLS; c++) {
      var free = !occ[r][c];
      // 맨 윗줄에는 열 번호, 맨 왼쪽 줄에는 행 번호를 적는다
      var lbl = (r === 1 ? '<span class="hw-gnum hw-gnum-c">C' + c + '</span>' : '')
              + (c === 1 ? '<span class="hw-gnum hw-gnum-r">R' + r + '</span>' : '');
      html += '<div class="hw-gcell' + (free ? ' is-free' : '') + '" style="grid-column:' + c + ';grid-row:' + r + '">' + lbl + '</div>';
    }
  }
  box.innerHTML = html;
  grid.appendChild(box);
  document.body.classList.add(peek ? 'hw-peek' : 'hw-editing');
  if (activeId) {
    var card = document.getElementById(activeId);
    if (card) card.classList.add('hw-active');
  }
}
function hwGuideHide() {
  Array.prototype.forEach.call(document.querySelectorAll('.hw-guide, .hw-track-badge'), function (el) { el.remove(); });
  Array.prototype.forEach.call(document.querySelectorAll('.home-grid > .card.hw-active'), function (el) { el.classList.remove('hw-active'); });
  document.body.classList.remove('hw-editing');
  document.body.classList.remove('hw-peek');
}
// 경계선을 끄는 동안 양쪽 칸의 폭(높이)을 적는다
function hwTrackBadge(grid, isCol, idx, sizes) {
  var b = grid.querySelector('.hw-track-badge');
  if (!b) { b = document.createElement('div'); b.className = 'hw-track-badge'; grid.appendChild(b); }
  var name = isCol ? 'Col ' : 'Row ';
  b.textContent = (idx + 1) + name + ' ' + Math.round(sizes[idx]) + 'px  |  ' + (idx + 2) + name + ' ' + Math.round(sizes[idx + 1]) + 'px';
}

// 옮길 목적지 계산: 커서가 가리키는 칸을 새 왼쪽·위 모서리로 삼되,
// 격자 밖으로 나가면 안쪽으로 당긴다.
function hwTargetPlace(grid, id, x, y) {
  var cur = hwPlace(id);
  var cell = hwCellAt(grid, x, y);
  var p = { c: cell.c, r: cell.r, w: cur.w, h: cur.h };
  p.c = Math.min(p.c, HW_COLS - p.w + 1);
  p.r = Math.min(p.r, HW_ROWS - p.h + 1);
  return p;
}

// 놓을 곳 정하기 (2026-11-30, 사용자 요청 'Recap 도 Home 처럼 배치 수정'):
//  · 손이 다른 위젯 위에 있으면 → 두 위젯이 자리(칸 · 크기)를 통째로 맞바꾼다. 크기가 달라도 된다.
//    예전엔 크기가 같을 때만 바꿨다 — Recap 은 30칸이 꽉 차 있고 세 위젯 크기가 모두 달라 아무것도 옮길 수 없었다.
//  · 빈 칸 위면 → 크기 그대로 그 칸으로 옮긴다(남과 겹치면 못 놓는다 — 빨간 미리보기).
function hwDropPlan(grid, id, x, y) {
  var cell = hwCellAt(grid, x, y);
  var other = hwAt(cell.c, cell.r, id);
  if (other) return { swap: other, p: hwPlace(other), ok: true };
  var p = hwTargetPlace(grid, id, x, y);
  return { swap: null, p: p, ok: hwAreaFree(p, id) };
}

function hwAddGridDrop(grid) {
  grid.addEventListener('dragover', function (e) {
    if (!_hwDrag) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    var plan = hwDropPlan(grid, _hwDrag.id, e.clientX, e.clientY);
    var g = hwGhost(grid);
    hwApplyPlace(g, plan.p);
    g.classList.toggle('is-bad', !plan.ok);
    g.classList.toggle('is-swap', !!plan.swap);
    if (plan.swap) {
      var od = hwDef(plan.swap);
      g.textContent = (od ? (od.name || od.title) : '') + ' — swap · ' + plan.p.w + ' × ' + plan.p.h;
    } else hwGhostLabel(g, plan.p, plan.ok);
  });
  grid.addEventListener('drop', function (e) {
    if (!_hwDrag) return;
    e.preventDefault();
    var id = _hwDrag.id; _hwDrag = null;
    _hwEditing = false;
    hwClearGhost();
    hwGuideRest();
    var plan = hwDropPlan(grid, id, e.clientX, e.clientY);
    if (plan.swap) hwSwapWith(id, plan.swap);
    else if (plan.ok) hwMoveTo(id, plan.p);
  });
}

// 두 위젯의 자리를 통째로 맞바꾼다 — 두 직사각형을 서로 바꾸는 것이라 다른 위젯과 겹칠 일이 없다
function hwSwapWith(id, other) {
  if (!other || other === id) return;
  var a = hwPlace(id), b = hwPlace(other);
  hwSetPlace(id, b);
  hwSetPlace(other, a);
  hwRenderBoard();
}

function hwMoveTo(id, p) {
  var cur = hwPlace(id);
  if (cur.c === p.c && cur.r === p.r) return;
  if (!hwAreaFree(p, id)) return;   // 겹치는 배치는 만들지 않는다
  hwSetPlace(id, p);
  hwRenderBoard();
}

// ── 크기 조정 (오른쪽 아래 손잡이) ──
function hwAddResizeGrip(card, id) {
  if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
  var grip = document.createElement('div');
  grip.className = 'hw-grip';
  grip.title = 'Drag to resize';
  card.appendChild(grip);
  // 손잡이에 올리기만 해도 칸 구역을 보여 준다
  grip.addEventListener('mouseenter', function () { if (!_hwEditing) hwGuideShow(id, true); });
  grip.addEventListener('mouseleave', function () { if (!_hwEditing) hwGuideRest(); });

  grip.addEventListener('mousedown', function (e) {
    e.preventDefault(); e.stopPropagation();
    if (!_hwEditOn) return;
    var grid = document.getElementById('home-grid');
    if (!grid) return;
    var start = hwPlace(id);
    var last = { c:start.c, r:start.r, w:start.w, h:start.h };
    _hwEditing = true;
    hwGuideShow(id);
    // 지금 크기를 미리보기 상자로 먼저 보여 준다
    var g0 = hwGhost(grid);
    hwApplyPlace(g0, start);
    hwGhostLabel(g0, start, true);

    function mm(ev) {
      var cell = hwCellAt(grid, ev.clientX, ev.clientY);
      var p = { c:start.c, r:start.r, w: cell.c - start.c + 1, h: cell.r - start.r + 1 };
      p.w = Math.max(1, Math.min(HW_COLS - start.c + 1, p.w));
      p.h = Math.max(1, Math.min(HW_ROWS - start.r + 1, p.h));
      // 미리보기 상자는 손이 가리키는 크기를 그대로 보여 준다 — 남과 겹치면 빨갛게
      var ok = hwAreaFree(p, id);
      var g = hwGhost(grid);
      hwApplyPlace(g, p);
      g.classList.toggle('is-bad', !ok);
      hwGhostLabel(g, p, ok);
      if (p.w === last.w && p.h === last.h) return;
      if (!ok) return;      // 남의 자리를 먹지 않는다
      last = p;
      hwApplyPlace(card, p);
    }
    function mu() {
      document.removeEventListener('mousemove', mm);
      document.removeEventListener('mouseup', mu);
      document.body.classList.remove('hw-resizing');
      _hwEditing = false;
      hwClearGhost();
      hwGuideRest();
      if (last.w !== start.w || last.h !== start.h) {
        hwSetPlace(id, last);
        hwRerender(id);       // 안쪽 내용(달력 눈금 등)을 새 크기에 맞춘다
      }
      hwSyncResponsive();
    }
    document.body.classList.add('hw-resizing');
    document.addEventListener('mousemove', mm);
    document.addEventListener('mouseup', mu);
  });
}

// ── 크기에 반응하는 위젯들 한꺼번에 갱신 ──
// ── 줄 배치 조작 ──
function hwFlowTip(text, x, y) {
  var t = document.getElementById('nt-size-tip');
  if (!text) { if (t) t.remove(); return; }
  if (!t) { t = document.createElement('div'); t.id = 'nt-size-tip'; t.className = 'nt-size-tip'; document.body.appendChild(t); }
  t.textContent = text; t.style.left = (x + 14) + 'px'; t.style.top = (y + 14) + 'px';
}
function hwFlowInit() {
  var flow = document.getElementById('nt-flow');
  if (!flow || flow._ntInit) return;
  flow._ntInit = true;
  flow.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return;
    var g = e.target.closest('.nt-vgrip, .nt-hgrip');
    if (g) { e.preventDefault(); return g.classList.contains('nt-vgrip') ? hwFlowColDrag(e, g) : hwFlowRowDrag(e, g); }
    var head = e.target.closest('.card-header');
    if (!head || e.target.closest('button, a, input, select, textarea, label, .nt-tools')) return;
    hwFlowMoveStart(e, head.closest('.card'));
  });
}
function hwFlowEnd(move, up) {
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', function fin(ev) {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', fin);
    up(ev);
  });
}
// 가로: 두 위젯 사이 빈칸
function hwFlowColDrag(e, g) {
  var ri = +g.dataset.row, i = +g.dataset.i, rows = hwFlowRows(), r = rows[ri];
  var a = g.previousElementSibling, b = g.nextElementSibling;
  if (!r || !a || !b) return;
  var wa = a.getBoundingClientRect().width, wb = b.getBoundingClientRect().width, sum = r.items[i - 1].w + r.items[i].w;
  var rowW = g.parentElement.getBoundingClientRect().width, x0 = e.clientX, moved = false;
  g.classList.add('is-drag'); document.body.classList.add('nt-resizing', 'is-col');
  hwFlowEnd(function (ev) {
    var na = Math.max(HW_FLOW_MINW, Math.min(wa + wb - HW_FLOW_MINW, wa + ev.clientX - x0));
    r.items[i - 1].w = sum * na / (wa + wb); r.items[i].w = sum - r.items[i - 1].w;
    a.style.flexGrow = r.items[i - 1].w; b.style.flexGrow = r.items[i].w; moved = true;
    hwFlowTip(Math.round(na / rowW * 100) + '% | ' + Math.round((wa + wb - na) / rowW * 100) + '%', ev.clientX, ev.clientY);
    hwSyncResponsive();
  }, function () {
    g.classList.remove('is-drag'); document.body.classList.remove('nt-resizing', 'is-col'); hwFlowTip('');
    if (moved) { hwFlowSave(rows); hwSyncResponsive(); }
  });
}
// 세로: 줄 아래 빈칸 — 그 줄 위젯 모두 같은 높이
function hwFlowRowDrag(e, g) {
  var ri = +g.dataset.row, rows = hwFlowRows(), r = rows[ri], row = g.previousElementSibling;
  if (!r || !row) return;
  var h0 = row.getBoundingClientRect().height, y0 = e.clientY, moved = false;
  g.classList.add('is-drag'); document.body.classList.add('nt-resizing', 'is-row');
  hwFlowEnd(function (ev) {
    r.h = Math.round(Math.max(HW_FLOW_MINH, Math.min(HW_FLOW_MAXH, h0 + ev.clientY - y0)));
    row.style.height = r.h + 'px'; moved = true;
    hwFlowTip(r.h + ' px', ev.clientX, ev.clientY);
    hwSyncResponsive();
  }, function () {
    g.classList.remove('is-drag'); document.body.classList.remove('nt-resizing', 'is-row'); hwFlowTip('');
    if (moved) { hwFlowSave(rows); hwSyncResponsive(); }
  });
}
// 옮기기: 제목 줄을 끌어 다른 위젯 옆이나 줄 사이에
function hwFlowDropAt(x, y, id) {
  var flow = document.getElementById('nt-flow');
  if (!flow) return null;
  var fr = flow.getBoundingClientRect(), rowEls = Array.prototype.slice.call(flow.querySelectorAll('.nt-row'));
  for (var k = 0; k < rowEls.length; k++) {
    var rr = rowEls[k].getBoundingClientRect();
    if (y < rr.top || y > rr.bottom) continue;
    var cards = Array.prototype.slice.call(rowEls[k].querySelectorAll(':scope > .card')).filter(function (c) { return c.id !== id; });
    if (cards.length && cards.length < HW_FLOW_MAX) {
      var idx = cards.filter(function (c) { var b = c.getBoundingClientRect(); return b.left + b.width / 2 < x; }).length;
      var mx = idx === 0 ? cards[0].getBoundingClientRect().left - 20 : cards[idx - 1].getBoundingClientRect().right + 20;
      return { kind: 'join', row: k, at: idx, mark: { left: mx - 1, top: rr.top, width: 3, height: rr.height } };
    }
    if (cards.length) {   // 이미 3개 — 위아래 가까운 쪽 새 줄로
      var below = y > rr.top + rr.height / 2;
      return { kind: 'new', row: below ? k + 1 : k, mark: { left: fr.left, top: (below ? rr.bottom + 17 : rr.top - 19), width: fr.width, height: 3 } };
    }
  }
  var at = rowEls.filter(function (el) { var b = el.getBoundingClientRect(); return b.top + b.height / 2 < y; }).length;
  var ty = at === 0 ? (rowEls[0] ? rowEls[0].getBoundingClientRect().top - 19 : fr.top)
    : rowEls[at - 1].getBoundingClientRect().bottom + 17;
  return { kind: 'new', row: at, mark: { left: fr.left, top: ty, width: fr.width, height: 3 } };
}
function hwFlowMoveStart(e, card) {
  if (!card) return;
  var id = card.id, x0 = e.clientX, y0 = e.clientY, on = false, drop = null, ghost = null, mark = null;
  var title = (card.querySelector('.card-title') || {}).textContent || '';
  hwFlowEnd(function (ev) {
    if (!on) {
      if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 6) return;
      on = true; document.body.classList.add('nt-moving'); card.classList.add('is-moving');
      ghost = document.createElement('div'); ghost.className = 'nt-move-ghost'; ghost.textContent = title; document.body.appendChild(ghost);
      mark = document.createElement('div'); mark.className = 'nt-drop-mark'; document.body.appendChild(mark);
    }
    ev.preventDefault();
    ghost.style.left = (ev.clientX + 12) + 'px'; ghost.style.top = (ev.clientY + 10) + 'px';
    drop = hwFlowDropAt(ev.clientX, ev.clientY, id);
    if (drop) { var m = drop.mark; mark.style.cssText = 'left:' + m.left + 'px;top:' + m.top + 'px;width:' + m.width + 'px;height:' + m.height + 'px'; }
    // 화면 끝에 가까우면 페이지를 굴린다
    var sc = document.getElementById('page-content');
    if (sc) { var sb = sc.getBoundingClientRect(); if (ev.clientY > sb.bottom - 40) sc.scrollTop += 18; else if (ev.clientY < sb.top + 40) sc.scrollTop -= 18; }
  }, function () {
    if (!on) return;
    document.body.classList.remove('nt-moving'); card.classList.remove('is-moving');
    if (ghost) ghost.remove(); if (mark) mark.remove();
    // 끌기 뒤에 따라오는 click(제목 = 그 페이지로 가기)을 한 번 막는다
    var stop = function (ce) { ce.stopPropagation(); ce.preventDefault(); };
    window.addEventListener('click', stop, true);
    setTimeout(function () { window.removeEventListener('click', stop, true); }, 0);
    if (!drop) return;
    hwFlowApplyMove(id, drop);
  });
}
function hwFlowApplyMove(id, drop) {
  var rows = hwFlowRows(), src = null, item = null;
  rows.forEach(function (r) { r.items.forEach(function (it, i) { if (it.id === id) { src = r; item = it; } }); });
  if (!src) return;
  var target = drop.kind === 'join' ? rows[drop.row] : null;
  var before = drop.kind === 'new' ? rows[drop.row] : null;   // 이 줄 앞에 새 줄 (없으면 맨 끝)
  var at = drop.at;
  if (target === src) {   // 같은 줄 안에서 자리만
    src.items.splice(src.items.indexOf(item), 1);
    src.items.splice(Math.min(at, src.items.length), 0, item);
  } else {
    src.items.splice(src.items.indexOf(item), 1);
    if (target) {
      var avg = target.items.reduce(function (s, it) { return s + it.w; }, 0) / target.items.length;
      item.w = avg || 1;
      target.items.splice(Math.min(at, target.items.length), 0, item);
    } else {
      if (!src.items.length && before === src) return;   // 혼자 있던 줄을 제자리에 — 바뀐 것 없음
      var nr = { h: src.h, items: [{ id: id, w: 1 }] };
      var bi = before ? rows.indexOf(before) : rows.length;
      rows.splice(bi < 0 ? rows.length : bi, 0, nr);
    }
  }
  hwFlowSave(rows.filter(function (r) { return r.items.length; }));
  hwRenderBoard();
}

function hwSyncResponsive() {
  if (typeof recapSyncResponsive === 'function') recapSyncResponsive();   // Recap 위젯 (recap.js)
  if (typeof calSyncScale === 'function') calSyncScale();
  if (typeof habitSyncColumns === 'function') habitSyncColumns();
  if (typeof mdaSyncColumns === 'function') mdaSyncColumns();
  if (typeof focusSyncDial === 'function') focusSyncDial();
  if (typeof webSyncBoard === 'function') webSyncBoard();
  if (typeof hgwSyncWidth === 'function') hgwSyncWidth();
}

// 창 크기가 바뀌어도 안쪽이 따라오게 한다
(function watchHomeResize() {
  var t = null;
  window.addEventListener('resize', function () {
    if (document.getElementById('nt-flow')) { clearTimeout(t); t = setTimeout(hwSyncResponsive, 80); return; }
    if (!document.getElementById('home-grid')) return;
    if (t) clearTimeout(t);
    t = setTimeout(function () {
      hwSyncResponsive();
      // 경계선 손잡이(px 자리)도 새 크기로 다시 놓는다 — 편집 중에는 선이 보이므로 어긋나면 바로 티가 난다
      var grid = document.getElementById('home-grid');
      if (grid && !_hwEditing) { hwAddTrackHandles(grid); if (_hwEditOn) hwGuideRest(); }
    }, 100);
  });
})();