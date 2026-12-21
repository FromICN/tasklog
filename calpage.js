// =============================================================
//  📅 WEEK · CALENDAR · Gantt 페이지 — 본문을 구글 캘린더 구성으로
//   · 2026-12-11 사용자 요청: 한 페이지의 보기 탭(주 · 월 · Gantt)이던 것을 메뉴 셋으로 나눴다.
//     그리는 코드 · 보는 날짜(_cal.date) · 표시/Section 필터는 셋이 함께 쓴다 — 페이지를 옮겨도 보던 날짜가 이어진다.
//   · 일·주·월·목록 = FullCalendar 표준판(fullcalendar.min.js, MIT)
//   · 연도 보기·검색 결과 = 이 파일이 직접 그린다.
//     한 해 1000건을 칸마다 글자로 찍으면 읽을 수 없어서, 연도 보기는 양만 칠한다.
//   · Task = Due 날짜에 한 줄 / To Do = 자기 마감일에 한 줄 / 완료도 기본으로 보인다(2026-11-10 사용자 요청, 흐리게·취소선)
//     Task 203건이 모두 Start·Due 를 갖고 있어 막대로 그리면 달력이 덮인다.
//   · Gantt 페이지의 본문을 그리는 것은 gantt.js 다.
//   · Google 캘린더 연동은 2026-11-11 사용자 결정으로 없앴다 — 구글 일정은 Task 로 옮겨 TaskLog 안에서만 쓴다.
//   · TaskLog 의 '일정'(kind:'event')과 반복은 2026-11-10 에 없앴다 — 달력에 그리는 것은 Task 와 To Do 뿐이다.
// =============================================================

// 2026-11-27 사용자 요청: 일 · 목록 보기를 없앴고, 연 보기는 Recap 의 연간 달력 위젯으로 옮겼다(recap.js).
//  주 보기는 Work Diary 의 시간표를 이어받았다 — 07:00 에 시작해 다음 날 07:00 까지, To Do 수행 시간 블록을 끌고 늘린다.
//  예전 보기 이름(day · list · year)으로 들어오면 _calViewId 가 주 · 월로 바꾼다(저장된 보기 · 폰 위젯 · 바로가기).
var CAL_VIEWS = [   // menu = 그 보기를 그리는 메뉴 id (2026-12-11 — 보기마다 페이지 하나)
  { id: 'week',  menu: 'week',     fc: 'timeGridWeek' },
  { id: 'month', menu: 'calendar', fc: 'dayGridMonth' },
  { id: 'gantt', menu: 'gantt',    fc: null           },   // gantt.js renderGanttView 가 #tlc-gantt 에 그린다
];
var CAL_OLD_VIEWS = { day: 'week', list: 'month', year: 'month' };
function _calViewId(id) { return CAL_OLD_VIEWS[id] || id; }
var CAL_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var CAL_NO_PROJECT_COLOR = 'var(--text-3)';
var CAL_LOCALE_KO = {
  // 2026-12-14 영어로 통일 — 이름은 그대로 두고 값만 영어 (FullCalendar 기본 en)
  code: 'en',
  buttonText: { today: 'Today', month: 'Month', week: 'Week', day: 'Day', list: 'List' },
  weekText: 'W', allDayText: 'All day', moreLinkText: 'more', noEventsText: '',
};
var CAL_RESULT_MAX = 200;

var _cal = {
  fc: null,            // FullCalendar 인스턴스 (화면을 떠나면 다음 렌더 때 정리한다)
  ro: null,            // 본문 크기 감시 — 사이드바를 접어도 달력이 따라오게 한다
  view: null,          // 'day' | 'week' | 'month' | 'year' | 'list' | 'gantt'
  date: new Date(),    // 지금 보고 있는 날짜 (메뉴를 옮겨도 유지, 앱을 다시 켜면 오늘)
  query: '',
  queryTimer: null,
  results: [],
  menu: null,          // 열려 있는 상단 메뉴: 'mini' | 'show'
  miniY: 0, miniM: 0,
  scrollTo: null,      // 목록 보기에서 맞춰 줄 날짜
};

// ── 작은 도구 ──
function _calPad(n) { return String(n).padStart(2, '0'); }
function _calKey(d) { return d.getFullYear() + '-' + _calPad(d.getMonth() + 1) + '-' + _calPad(d.getDate()); }
function _calEl(id) { return document.getElementById(id); }
function _calEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function _calCleanTitle(text) { return String(text || '').replace(/^\[\d{6}\]\s*/, ''); }
function _calProfile() { return (typeof appMenuProfile === 'function') ? appMenuProfile() : 'desktop'; }
function _calLoad(key, fallback) {
  try {
    var v = JSON.parse(localStorage.getItem(key));
    return (v && typeof v === 'object') ? v : fallback;
  } catch (e) { return fallback; }
}
function _calSave(key, val) {
  try { localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val)); } catch (e) {}
}
function _calFirstDay() { return (typeof appWeekStart === 'function' && appWeekStart() === 'sun') ? 0 : 1; }
function _calViewDef(id) { id = _calViewId(id); return CAL_VIEWS.find(function (v) { return v.id === id; }) || CAL_VIEWS[0]; }

// 보기(week · month · gantt)가 지금 페이지가 아니면 그 페이지로 옮긴다. 옮겼으면 true —
//  navToMenu 가 본문을 이미 그렸다(날짜 · 검색은 부르는 쪽이 먼저 맞춰 둔다).
function _calGoPage(view) {
  var menu = _calViewDef(view).menu;
  if (typeof currentMenu !== 'undefined' && currentMenu === menu) return false;
  if (typeof navToMenu !== 'function') return false;
  navToMenu(menu);
  return true;
}

// ── 무엇을 보여 줄지 (기기별) ──
//  완료 항목은 기본으로 보인다(2026-11-10 사용자 요청). 표시 메뉴에서 끌 수는 있다.
function calShow() {
  var s = _calLoad('cal-show', {});
  return { task: s.task !== false, todo: s.todo !== false, done: s.done !== false, plan: s.plan !== false, filter: calFilter() };
}
// 예전 기본값(완료 숨김)으로 저장돼 있던 기기도 한 번은 켠다. v 가 2 면 그 뒤에 사용자가 고른 값이다.
//  ⚠️ 폰 위젯(native-bridge.js buildCalMeta)도 calShow() 를 읽으므로 월간 위젯도 따라온다.
(function calShowMigrate() {
  var s = _calLoad('cal-show', {});
  if (s.v === 2) return;
  s.done = true;
  s.v = 2;
  _calSave('cal-show', s);
})();
function calSetShow(key, on) {
  var s = _calLoad('cal-show', {});
  s[key] = !!on;
  _calSave('cal-show', s);
  calRefresh();
}

// ── Section·Project 필터 (이 기기 전용) ──
//  { s:{'2026:3':true}, p:{'2026:3:12':true}, none:true } = 숨긴 것들. 기본은 다 보인다.
//  키에 연도를 넣는다 — 같은 번호의 Section 이라도 해마다 다른 만다라트다.
function calFilter() {
  var f = _calLoad('cal-filter', {});
  return { s: f.s || {}, p: f.p || {}, none: f.none === true };
}
function calFilterActive() {
  var f = calFilter();
  return f.none || Object.keys(f.s).length > 0 || Object.keys(f.p).length > 0;
}
function _calFilterSave(f) {
  _calSave('cal-filter', f);
  calRefresh();
}
function _calItemKeys(t) {
  var a = t.mdtAction || t.mdtGoal;
  if (!a || a.sgId === null || a.sgId === undefined) return { none: true };
  var s = a.year + ':' + a.sgId;
  var act = t.mdtAction;
  return { s: s, p: (act && act.actionId !== null && act.actionId !== undefined) ? (s + ':' + act.actionId) : null };
}
function _calFilterHides(keys, f) {
  if (keys.none) return f.none;
  return !!(f.s[keys.s] || (keys.p && f.p[keys.p]));
}
// Section 을 켜면 그 아래 숨겨 둔 Project 도 함께 켠다 — 안 그러면 켰는데도 일부가 안 보인다
function calFilterSection(key, on) {
  var f = calFilter();
  if (on) {
    delete f.s[key];
    Object.keys(f.p).forEach(function (k) { if (k.indexOf(key + ':') === 0) delete f.p[k]; });
  } else {
    f.s[key] = true;
  }
  _calFilterSave(f);
}
function calFilterProject(key, on) {
  var f = calFilter();
  if (on) delete f.p[key]; else f.p[key] = true;
  _calFilterSave(f);
}
function calFilterNone(on) {
  var f = calFilter();
  f.none = !on;
  _calFilterSave(f);
}
function calFilterReset() {
  _calFilterSave({ s: {}, p: {}, none: false });
}
function calFilterToggleOpen(key) {
  _cal.filterOpen = _cal.filterOpen || {};
  _cal.filterOpen[key] = !_cal.filterOpen[key];
  calRenderShowMenu();
}
// 필터 목록에 보여 줄 해: 지금 보는 범위에 걸치면서 만다라트가 있는 해
function calFilterYears() {
  var from, to;
  if (_cal.view === 'year') { from = to = calYearShown(); }
  else if (_cal.view === 'list') {
    var b = calPeriodBounds();
    from = b.start.getFullYear(); to = new Date(b.end.getTime() - 1).getFullYear();
  } else if (_cal.fc) {
    from = _cal.fc.view.activeStart.getFullYear(); to = new Date(_cal.fc.view.activeEnd.getTime() - 1).getFullYear();
  } else { from = to = _cal.date.getFullYear(); }
  var out = [];
  for (var y = to; y >= from; y--) if (typeof getMdt === 'function' && getMdt(y)) out.push(y);
  return out;
}
function calFilterHtml() {
  var f = calFilter(), years = calFilterYears(), open = _cal.filterOpen || {}, html = '';
  if (!years.length) html += '';
  years.forEach(function (y) {
    if (years.length > 1) html += '<div class="tlc-f-year">' + y + '</div>';
    mdtSectionsOrdered(getMdt(y)).forEach(function (sg) {
      var acts = (sg.actions || []).filter(function (a) { return a.text && String(a.text).trim(); });
      var key = y + ':' + sg.id;
      var hiddenP = acts.filter(function (a) { return f.p[key + ':' + a.id]; }).length;
      var color = getSectionThemeColor(sg.id - 1, y);
      html += '<div class="tlc-f-row">'
        + '<label class="tlc-check"><input type="checkbox"' + (f.s[key] ? '' : ' checked') + (!f.s[key] && hiddenP ? ' data-mixed="1"' : '')
        +   ' onchange="calFilterSection(\'' + key + '\',this.checked)">'
        +   _calMarkHtml('section', color, true) + '<span class="tlc-f-name">' + _calEsc(sg.text || ('Section ' + sg.id)) + '</span></label>'
        + (acts.length ? '<button type="button" class="tlc-f-arrow" aria-label="Show projects" onclick="calFilterToggleOpen(\'' + key + '\')">' + (open[key] ? '▾' : '▸') + '</button>' : '')
        + '</div>';
      if (open[key]) {
        acts.forEach(function (a) {
          var pk = key + ':' + a.id;
          html += '<label class="tlc-check tlc-f-proj"><input type="checkbox"' + ((f.s[key] || f.p[pk]) ? '' : ' checked') + (f.s[key] ? ' disabled' : '')
            + ' onchange="calFilterProject(\'' + pk + '\',this.checked)"><span class="tlc-f-name">' + _calEsc(a.text) + '</span></label>';
        });
      }
    });
  });
  html += '<label class="tlc-check"><input type="checkbox"' + (f.none ? '' : ' checked') + ' onchange="calFilterNone(this.checked)">'
    + _calMarkHtml('section', CAL_NO_PROJECT_COLOR, true) + '<span class="tlc-f-name">No project</span></label>';
  return html;
}

// ── 표시할 Section 고르기 — 도구 줄의 'Section ▾' (2026-11-26, 사용자 요청) ──
//  이름이 같은 Section 은 해가 달라도 한 줄이다(2011–2024 는 HEALTH · PEOPLE … 로 통일되어 있다).
//  끄면 그 이름을 가진 모든 해의 Section 을 숨긴다. 저장은 위 필터(cal-filter 의 s 키 = '연도:번호') 그대로라
//  표시 메뉴의 연도별 목록과 폰 월간 위젯(widget.calmeta)도 같은 값을 따른다.
//  ⚠️ 나중에 새로 만든 해의 같은 이름 Section 은 저절로 숨지 않는다 — 다시 한 번 끄면 된다.
function _calSecNorm(s) { return String(s || '').replace(/^S\d+\s*[.·:-]?\s*/i, '').trim().toLowerCase(); }
function _calAllMdts() { try { return Array.isArray(mandalarts) ? mandalarts : []; } catch (e) { return []; } }
// 이름 → 그 이름을 가진 모든 해의 '연도:번호' 키
function _calSecKeys(name) {
  var out = [];
  _calAllMdts().forEach(function (m) {
    (m.subGoals || []).forEach(function (sg) {
      if (sg.text && _calSecNorm(sg.text) === name) out.push(m.year + ':' + sg.id);
    });
  });
  return out;
}
// 목록: 지금 보는 범위의 해에 있는 Section 이름들. 최근 해의 이름 · 색 · 순서를 쓴다.
function calSecList() {
  var years = calFilterYears(), seen = {}, out = [];
  years.forEach(function (y) {   // calFilterYears 는 최근 해부터 준다
    mdtSectionsOrdered(getMdt(y)).forEach(function (sg) {
      var n = _calSecNorm(sg.text);
      if (!n || seen[n]) return;
      seen[n] = true;
      out.push({ name: n, label: String(sg.text).trim(), color: getSectionThemeColor(sg.id - 1, y) });
    });
  });
  return out;
}
// 'on' 다 보임 · 'off' 다 숨김 · 'mixed' 일부(어느 해만 숨겼거나 Project 를 숨김)
function calSecState(name, f) {
  var keys = _calSecKeys(name), hid = 0, part = false;
  keys.forEach(function (k) {
    if (f.s[k]) hid++;
    else if (Object.keys(f.p).some(function (p) { return p.indexOf(k + ':') === 0; })) part = true;
  });
  if (keys.length && hid === keys.length) return 'off';
  return (hid || part) ? 'mixed' : 'on';
}
function calSecToggle(name, on) {
  var f = calFilter();
  _calSecKeys(name).forEach(function (k) {
    if (on) {
      delete f.s[k];
      Object.keys(f.p).forEach(function (p) { if (p.indexOf(k + ':') === 0) delete f.p[p]; });
    } else {
      f.s[k] = true;
    }
  });
  _calFilterSave(f);
  calRenderSecMenu();
}
// 이 Section 만 보기 — 다른 이름의 Section(모든 해)과 'Project 없음' 을 숨긴다
function calSecOnly(name) {
  var f = { s: {}, p: {}, none: true };
  _calAllMdts().forEach(function (m) {
    (m.subGoals || []).forEach(function (sg) {
      if (_calSecNorm(sg.text) !== name) f.s[m.year + ':' + sg.id] = true;
    });
  });
  _calFilterSave(f);
  calRenderSecMenu();
}
function calSecShowAll() {
  calFilterReset();
  calRenderSecMenu();
}
function calRenderSecMenu() {
  var el = _calEl('tlc-menu-sect');
  if (!el || el.hidden && _cal.menu !== 'sect') return;
  var f = calFilter(), list = calSecList();
  var keep = el.scrollTop;
  var html = '<div class="tlc-menu-h tlc-f-head"><span>Sections</span>'
    + (calFilterActive() ? '<button type="button" class="tlc-f-reset" onclick="calSecShowAll()">Show all</button>' : '')
    + '</div>';
  if (!list.length) html += '';
  list.forEach(function (s) {
    var st = calSecState(s.name, f);
    var arg = _calEsc(JSON.stringify(s.name)).replace(/"/g, '&quot;');
    html += '<div class="tlc-sec-row">'
      + '<label class="tlc-check"><input type="checkbox"' + (st !== 'off' ? ' checked' : '') + (st === 'mixed' ? ' data-mixed="1"' : '')
      +   ' onchange="calSecToggle(' + arg + ',this.checked)">'
      +   _calMarkHtml('section', s.color, true) + '<span class="tlc-f-name">' + _calEsc(s.label) + '</span></label>'
      + '<button type="button" class="tlc-sec-only" onclick="calSecOnly(' + arg + ')" title="Show only this section">Only</button>'
      + '</div>';
  });
  html += '<label class="tlc-check"><input type="checkbox"' + (f.none ? '' : ' checked') + ' onchange="calFilterNone(this.checked);calRenderSecMenu()">'
    + _calMarkHtml('section', CAL_NO_PROJECT_COLOR, true) + '<span class="tlc-f-name">No project</span></label>'
    + '';
  el.innerHTML = html;
  el.querySelectorAll('input[data-mixed]').forEach(function (i) { i.indeterminate = true; });
  el.scrollTop = keep;
}

// ── Task·To Do → 달력 항목 ──
//  색 = 그 Task 가 걸린 Mandalart Section 의 색. Project 가 없으면 회색.
function calTaskColor(t) {
  var a = t.mdtAction || t.mdtGoal;
  if (!a || a.sgId === null || a.sgId === undefined) return CAL_NO_PROJECT_COLOR;
  var idx = parseInt(a.sgId, 10) - 1;
  if (isNaN(idx) || typeof getSectionThemeColor !== 'function') return CAL_NO_PROJECT_COLOR;
  return getSectionThemeColor(idx, a.year);
}
// Task 를 달력 어디에 놓을지 — Start·Due 의 시간에 따라 정한다.
//  · 같은 날 시작·마감 시간이 다 있으면 그 사이를 칸으로 그린다 (anchor 'both')
//  · 같은 날인데 시작 시간만 있으면, 또는 Due 없이 시작 시간만 있으면 시작 시각에 (anchor 'start')
//  · 나머지는 Due 날짜에 한 줄, Due 에 시간이 있으면 그 시각에 (anchor 'due')
//    날짜가 다른 시작·마감은 막대로 그리지 않는다 — Task 대부분이 며칠짜리라 달력이 덮인다.
function _calTaskPlace(t) {
  var due = t.dueDateTime ? new Date(t.dueDateTime) : null;
  var start = t.startDate ? new Date(t.startDate) : null;
  if (due && isNaN(due.getTime())) due = null;
  if (start && isNaN(start.getTime())) start = null;
  var startTimed = !!(start && t.startHasTime);
  if (!due) return startTimed ? { date: start, hasTime: true, anchor: 'start' } : null;
  if (startTimed && _calKey(start) === _calKey(due)) {
    if (!t.hasTime) return { date: start, hasTime: true, anchor: 'start' };
    if (start < due) return { date: start, end: due, hasTime: true, anchor: 'both' };
  }
  return { date: due, hasTime: !!t.hasTime, anchor: 'due' };
}
// '달력에 막대' 를 켠 Task (2026-11-10, Task 수정의 체크 `calBar`) — Start~Due 를 종일 막대로 그린다.
//  끝은 FullCalendar 규칙대로 Due 다음 날 0시(포함 안 함)다.
//  2026-12-11 사용자 요청: 하루짜리도 막대로 그린다. 같은 날이고 시간이 없으면 여기서 하루 막대로,
//   시간이 있으면(또는 Due 만 있거나 끝났으면) 원래 자리(_calTaskPlace · 완료일)에 두고 막대 모양으로만 칠한다(_calItemToFc 의 it.bar).
//  ⚠️ 폰 월간 위젯은 Schedule.java month() 가 같은 규칙으로 막대를 만든다.
function _calTaskBar(t) {
  if (!t.calBar || !t.startDate || !t.dueDateTime) return null;
  var s = new Date(t.startDate), e = new Date(t.dueDateTime);
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || _calKey(s) > _calKey(e)) return null;
  if (_calKey(s) === _calKey(e) && (t.startHasTime || t.hasTime)) return null;
  return { date: new Date(s.getFullYear(), s.getMonth(), s.getDate()), end: new Date(e.getFullYear(), e.getMonth(), e.getDate() + 1), hasTime: false, anchor: 'bar' };
}
// 완료일 — 이름 앞 [YYMMDD] 가 먼저(사용자가 고칠 수 있는 '공식 완료일'), 없으면 completedAt 의 날짜. 둘 다 없으면 null
function _calDoneDay(o) {
  var m = /^\[(\d{2})(\d{2})(\d{2})\]/.exec(String(o && o.text || ''));
  if (m) {
    var d = new Date(2000 + +m[1], +m[2] - 1, +m[3]);
    if (!isNaN(d.getTime()) && d.getMonth() === +m[2] - 1) return d;
  }
  if (o && o.completedAt) {
    var c = new Date(o.completedAt);
    if (!isNaN(c.getTime())) return new Date(c.getFullYear(), c.getMonth(), c.getDate());
  }
  return null;
}
// 완료 표시 자리 = 종료 시각 (2026-12-11 사용자 요청): 끝낸 To Do 는 '마지막 수행 시간이 끝난 시각' 에 놓는다.
//  수행 시간이 없으면 예전 기록의 완료 시각, 그것도 모르면 완료일([YYMMDD])에 종일로. (Task 는 끝나도 Start · Due 자리 — calCollectItems)
//  수행 시간이 자정(00:00)에 끝났으면 그 전날로 본다.
//  완료일([YYMMDD] · completedAt)도 마지막 수행 시간을 따른다(script.js stepSyncEnd) — 그래서 대개 같은 날이다.
//  ⚠️ 폰 월간 위젯도 같은 규칙 — native-bridge.js doneDayOf · WidgetCloud.doneDayOf (셋을 같이 고칠 것)
function _calStepEnd(s) {
  var e = stepLastEnd(s);   // script.js — 자정에 끝난 것은 전날 23:59
  if (e) return { date: e, hasTime: true };
  var L = _calLegacyAt(s);
  if (L) return { date: L.b, hasTime: true };
  var d = _calDoneDay(s);
  return d ? { date: d, hasTime: false } : null;
}
// 끝난 Task · To Do 의 달력 날짜 (주간업무 글 — recap.js rcReport 가 달력과 같은 날로 센다)
function _calDoneDate(o) {
  if (Array.isArray(o.steps)) return _calDoneDay(o);
  var e = _calStepEnd(o);
  return e ? e.date : null;
}
// 문서마다 Task 한 줄(또는 막대) + To Do 들. 범위로 거르는 것은 FullCalendar 와 부르는 쪽이 한다.
//  표시 기준 (2026-12-15 사용자 재확인 — 11/27 의 '끝난 뒤 = 완료일' 은 이제 To Do 에만 남는다)
//   ★ Task = Start · Due. 끝나도 자리가 바뀌지 않는다(흐리게).
//      · 시간이 있으면 그 시간 칸(_calTaskPlace), 없으면 막대 — 기본은 Due 날 하루 막대, '막대'(calBar)를 켠 것만 Start~Due 기간 막대
//        (기간이 평균 3주라 모두 기간으로 그리면 하루에 27개가 겹친다 — 사용자가 고름). 여러 날 막대는 시간이 있어도 종일 줄이다.
//   ★ To Do = 끝나기 전 마감(시간), 끝난 뒤 종료 시각(위 _calStepEnd). 수행 시간은 주 보기의 블록(calCollectWork).
//   ★★ Week · Month 페이지에는 '막대'(calBar)를 켠 Task 만 그린다 (2026-12-15 사용자 요청 — calFcEvents 가 거른다).
//      여기서는 거르지 않는다 — Home 의 Schedule · Calendar 위젯, Recap 연 위젯, 검색은 모든 Task 를 본다.
//   ⚠️ 폰 월간 위젯도 같은 규칙 — Schedule.java month().
//   · 끝난 To Do 는 그 날 칸에 한 줄(anchor 'done') — 끌어 옮기지 않는다(옮기면 마감일이 바뀌어 버린다).
//   · 끝낸 To Do 에 수행 시간이 있거나 완료 시각을 알면, 주 보기에서는 그 블록(calCollectWork)이 그 To Do 다 — 줄은 그리지 않는다(work 표시).
//   · 완료일을 모르는 완료(접두어 · completedAt 모두 없음)는 예전처럼 마감일에 둔다.
//   · 상위 Task 만 끝나고 To Do 는 안 끝났으면 그 To Do 는 마감일 그대로(흐리게).
function calCollectItems() {
  var out = [];
  mdtAllTasks().forEach(function (t) {
    var color = calTaskColor(t), keys = _calItemKeys(t);
    var place = _calTaskBar(t) || _calTaskPlace(t);
    if (!place && t.completed) {   // Start · Due 가 없는 끝낸 Task 만 완료일에
      var tDone = _calDoneDay(t);
      if (tDone) place = { date: tDone, hasTime: false, anchor: 'done' };
    }
    if (place) out.push({ kind: 'task', taskId: t.id, title: _calCleanTitle(t.text), color: color, keys: keys, date: place.date, end: place.end, anchor: place.anchor, hasTime: place.hasTime, done: !!t.completed, bar: !!t.calBar || !place.hasTime, calBar: !!t.calBar });
    (t.steps || []).forEach(function (s) {
      var sEnd = s.completed ? _calStepEnd(s) : null;
      var it = { kind: 'step', taskId: t.id, stepId: s.id, title: _calCleanTitle(s.text), parent: _calCleanTitle(t.text), done: !!s.completed || !!t.completed, checked: !!s.completed, color: color, keys: keys, bar: !!s.calBar };
      if (sEnd) {
        it.date = sEnd.date; it.hasTime = sEnd.hasTime; it.anchor = 'done';
        it.work = sEnd.hasTime;   // 시각을 안다 = 주 보기에 블록이 있다(calCollectWork)
      } else {
        if (!s.dueDateTime) return;
        var sd = new Date(s.dueDateTime);
        if (isNaN(sd.getTime())) return;
        it.date = sd; it.hasTime = !!s.hasTime;
      }
      out.push(it);
    });
  });
  return out;
}
// ── 📋 만다라트 계획 (2026-12-14, 사용자 요청: 실천하지 않은 계획을 WEEK · CALENDAR 에도) ──
//  만다라트 실적 표의 계획 줄(mandalart.js mdtEntryIsPlan) 중 아직 실천하지 않은 것을 계획 일자 칸에 종일로 그린다.
//  · Task · To Do 연동 계획은 그리지 않는다 — 그 Task · To Do 가 이미 달력에 있다.
//  · 습관형 Project 에는 계획이 없다. 색 = Section 색, 거르기 = 그 Section · Project(달력 Section 필터 그대로).
//  · calCollectItems 에 넣지 않는다 — 그 목록은 Today 달력 위젯 · Recap 연 위젯 · 검색도 쓴다(이번 요청은 WEEK · CALENDAR 만).
//  · 끌어 놓으면 계획 일자가 바뀐다. 누르면 요약창(실천 · 실적 창 열기).
function calCollectPlans() {
  var out = [];
  if (typeof mdtEntryIsPlan !== 'function') return out;
  var today = _calKey(new Date());
  _calAllMdts().forEach(function (m) {
    (m.subGoals || []).forEach(function (sg) {
      var color = (typeof getSectionThemeColor === 'function') ? getSectionThemeColor(parseInt(sg.id, 10) - 1, m.year) : (sg.color || CAL_NO_PROJECT_COLOR);
      (sg.actions || []).forEach(function (a) {
        if (!a || a.trackingType === 'habit' || !Array.isArray(a.resultEntries)) return;
        a.resultEntries.forEach(function (e) {
          if (!mdtEntryIsPlan(e) || mdtEntryIsLinked(e) || e.date || e.id == null) return;
          var pd = String(e.planDate || '');
          if (!/^\d{4}-\d{2}-\d{2}$/.test(pd)) return;
          var p = pd.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
          if (isNaN(d.getTime())) return;
          var proj = String(a.text || '').trim() || ('Project ' + a.id);
          out.push({
            kind: 'plan', year: m.year, sgId: sg.id, actId: a.id, pid: e.id,
            title: String(e.text || '').trim() || proj, parent: proj, section: sg.text || '',
            color: color, keys: { s: m.year + ':' + sg.id, p: m.year + ':' + sg.id + ':' + a.id },
            date: d, hasTime: false, anchor: 'plan', done: false, late: pd < today,
          });
        });
      });
    });
  });
  return out;
}
function _calPlanToFc(it) {
  return {
    id: 'p' + it.year + '_' + it.sgId + '_' + it.actId + '_' + it.pid,
    title: it.title,
    start: _calKey(it.date),
    allDay: true,
    backgroundColor: 'transparent', borderColor: 'transparent',
    classNames: ['tlc-item', 'tlc-k-plan'].concat(it.late ? ['tlc-plan-late'] : []),
    extendedProps: { kind: 'plan', year: it.year, sgId: it.sgId, actId: it.actId, pid: it.pid, parent: it.parent, section: it.section, color: it.color, late: it.late, anchor: 'plan', done: false },
  };
}
function _calPlanFind(p) { return (typeof mdtFindPlan === 'function') ? mdtFindPlan(p.year, p.sgId, p.actId, p.pid) : null; }
// 끌어 놓기 = 계획 일자 바꾸기 (시간 칸에 놓아도 날짜만 쓴다)
function calMovePlan(ev) {
  var f = _calPlanFind(ev.extendedProps);
  if (!f || !ev.start) return false;
  f.e.planDate = _calKey(ev.start);
  saveMandalarts();
  calRefresh();
  return true;
}
function calPlanPop(p, anchor, hover) {
  var f = _calPlanFind(p);
  if (!f) return;
  var e = f.e, a = f.a;
  var pd = String(e.planDate || ''), dp = pd.split('-');
  var when = _calFmtWhen(new Date(+dp[0], +dp[1] - 1, +dp[2]).toISOString(), false);
  var perf = (typeof mdtActPerf === 'function') ? mdtActPerf(a, f.m.year) : null;
  var late = pd < _calKey(new Date());
  var ids = f.m.year + ',' + f.sg.id + ',' + a.id + ',' + e.id;
  var html = '<div class="tlc-pop-title">' + _calMarkHtml('plan', p.color || f.sg.color, false)
    + '<span>' + _calEsc(String(e.text || '').trim() || a.text || '') + '</span></div>'
    + '<div class="tlc-pop-kind">Mandalart plan' + (late ? ' · <span class="tlc-pop-late">Overdue</span>' : '') + '</div>'
    + '<div class="tlc-pop-row">' + _calEsc(when) + '</div>'
    + '<div class="tlc-pop-row tlc-pop-dim">' + _calEsc((f.sg.text ? f.sg.text + ' › ' : '') + (a.text || '')) + '</div>'
    + (perf ? '<div class="tlc-pop-row tlc-pop-dim">Result ' + _calEsc(perf.label) + '</div>' : '')
    + '<div class="tlc-pop-actions">'
    +   '<button type="button" class="tlc-btn" onclick="calPlanDone(' + ids + ')" title="Mark done today">Done</button>'
    +   '<button type="button" class="tlc-btn" onclick="calPlanOpen(' + ids + ')">Results</button>'
    + '</div>';
  _calPopShow(html, hover ? hover.rect : anchor.getBoundingClientRect(), hover ? 'tlc-hover' : '');
}
function calPlanDone(year, sgId, actId, pid) {
  calPopClose(true);
  var f = mdtFindPlan(year, sgId, actId, pid);
  if (!f || f.e.date) return;
  f.e.date = (typeof mdtDoneDateOf === 'function') ? mdtDoneDateOf(f.e) : _calKey(new Date());   // 만다라트 실적 창의 체크와 같은 규칙
  saveMandalarts();
  _calToast('Plan done · ' + (String(f.e.text || '').trim() || f.a.text || ''));
  calRefresh();
}
function calPlanOpen(year, sgId, actId) {
  calPopClose(true);
  if (typeof mdtOpenPerfModal === 'function') mdtOpenPerfModal(year, sgId, actId);
}

function calItemVisible(it, show) {
  if (_calFilterHides(it.keys, show.filter)) return false;
  if (it.kind === 'plan' && !show.plan) return false;
  if (it.kind === 'task' && !show.task) return false;
  if (it.kind === 'step' && !show.todo) return false;
  if (it.done && !show.done) return false;
  return true;
}
function _calItemToFc(it) {
  if (it.anchor === 'bar') {
    return {
      id: 't' + it.taskId,
      title: it.title,
      start: _calKey(it.date),
      end: _calKey(it.end),
      allDay: true,
      backgroundColor: it.color, borderColor: it.color, textColor: _calInk(it.color),
      durationEditable: true,   // 끝을 끌면 Due 가 바뀐다
      classNames: ['tlc-bar'].concat(it.done ? ['tlc-is-done'] : []),
      extendedProps: { kind: 'task', taskId: it.taskId, done: it.done, color: it.color, anchor: 'bar' },
    };
  }
  var ev = {
    id: it.kind === 'task' ? ('t' + it.taskId) : ('s' + it.taskId + '_' + it.stepId),
    title: it.title,
    start: it.hasTime ? it.date : _calKey(it.date),
    end: it.end || undefined,
    allDay: !it.hasTime,
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    durationEditable: it.anchor === 'both',   // 시작~마감이 칸으로 그려지는 Task 만 길이를 바꾼다
    classNames: ['tlc-item', 'tlc-k-' + it.kind].concat(it.done ? ['tlc-is-done'] : []).concat(it.anchor === 'done' ? ['tlc-at-done'] : []),
    extendedProps: { kind: it.kind, taskId: it.taskId, stepId: it.stepId, parent: it.parent || '', done: it.done, checked: !!it.checked, color: it.color, anchor: it.anchor || 'due' },
  };
  // 하루짜리 막대 (2026-12-11) — 자리 · 끄는 규칙은 그대로 두고 막대로 칠한다. 시간이 있으면 주 보기에서는 그 시각의 칸이다
  if (it.bar) {
    ev.display = 'block';
    ev.backgroundColor = ev.borderColor = it.color;
    ev.textColor = _calInk(it.color);
    ev.classNames = ['tlc-bar', 'tlc-bar-1', 'tlc-k-' + it.kind].concat(it.done ? ['tlc-is-done'] : []);
    ev.extendedProps.bar = true;
  }
  // 완료일 칸의 줄은 옮기지 않는다(옮기면 마감일이 바뀐다). ⚠️ 다른 항목에 editable 을 아예 넣지 말 것 — undefined 도 false 로 읽힌다
  if (it.anchor === 'done') ev.editable = false;
  return ev;
}


function _calInk(hex) {
  var m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#fff';
  var n = parseInt(m[1], 16);
  var lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.68 ? '#1b1f1c' : '#fff';
}

// ── 표시 기간 (설정 > 화면) ──
//  목록·연도·검색에만 건다. 일·주·월 칸은 보는 날짜를 그대로 보여 준다 — 2015년으로 넘어갔는데
//  칸이 비어 있으면 고장처럼 보인다.
function _calInPeriod(s, e) {            // e 는 포함하지 않는 끝
  return appPeriodHit([_calKey(s), _calKey(new Date(e.getTime() - 1))]);
}
function _calItemEnd(it) { return it.end || new Date(it.date.getTime() + 1); }
// 목록 보기의 범위. 끝이 열려 있거나 전체면 가진 데이터의 연도까지 넓힌다.
function calPeriodBounds() {
  var rs = appPeriodRanges();
  var from = rs ? rs.reduce(function (a, r) { return r[0] < a ? r[0] : a; }, rs[0][0]) : '0000-01-01';
  var to   = rs ? rs.reduce(function (a, r) { return r[1] > a ? r[1] : a; }, rs[0][1]) : '9999-12-31';
  var y = new Date().getFullYear(), minY = y, maxY = y;
  if (from === '0000-01-01' || to === '9999-12-31') {
    calCollectItems().forEach(function (it) {
      minY = Math.min(minY, it.date.getFullYear());
      maxY = Math.max(maxY, _calItemEnd(it).getFullYear());
    });
    if (from === '0000-01-01') from = minY + '-01-01';
    if (to === '9999-12-31') to = maxY + '-12-31';
  }
  var p = from.split('-'), q = to.split('-');
  return { start: new Date(+p[0], +p[1] - 1, +p[2]), end: new Date(+q[0], +q[1] - 1, +q[2] + 1) };
}
// 연도 보기에서 갈 수 있는 해 (오름차순). 끝이 열려 있거나 전체면 null = 어디든.
function calYearAllowed() {
  var p = appPeriod();
  if (p.mode === 'year') return [new Date().getFullYear()];
  if (p.mode === 'years') return p.years;
  if (p.mode === 'range' && p.from && p.to) {
    var out = [];
    for (var y = +p.from.slice(0, 4); y <= +p.to.slice(0, 4); y++) out.push(y);
    return out;
  }
  return null;
}
function calYearShown() {
  var y = _cal.date.getFullYear(), a = calYearAllowed();
  if (!a || a.indexOf(y) >= 0) return y;
  return a.reduce(function (best, v) { return Math.abs(v - y) < Math.abs(best - y) ? v : best; }, a[0]);
}
function calYearStep(dir) {
  var y = calYearShown(), a = calYearAllowed();
  if (!a) return y + dir;
  var i = a.indexOf(y) + dir;
  return (i >= 0 && i < a.length) ? a[i] : null;
}

// ── To Do 수행 시간 블록 (2026-11-27, Work Diary 시간표를 주 보기로 옮겼다) ──
//  · 수행 시간(step.slots) 한 줄 = 블록 하나. 끌면 옮기고, 아래 끝을 끌면 길이가 바뀐다. Ctrl(⌘)을 누른 채 놓으면 복사
//    (끝낸 To Do 면 완료일이 마지막 수행 시간으로 바뀐다 — 아래 'Ctrl(⌘)+끌기' 절, 2026-11-30).
//  · 수행 시간이 없는 '완료된' To Do 는 완료 시각에 '끝나는' 점선 블록(길이 wdDurMin, 없으면 60분 — 2026-12-11 사용자 요청 '종료 시간 기준',
//    예전엔 완료 시각에 시작했다). 예전 Work Diary 에서 끌어 놓은 것(wdTimed · wdLogAt)은 그 자리에서 시작한다.
//    이 블록을 끌거나 늘리면 그 자리로 수행 시간 한 줄이 생기고 wd* 값은 지운다. 완료일([YYMMDD]) · completedAt 은 바꾸지 않는다.
//  · 주 보기(시간 칸)에만 그린다. 월 보기에는 마감일(끝난 것은 완료일) 줄만 있다.
//    끝낸 To Do 는 주 보기에서 이 블록만 그린다 — 완료일 줄은 빠진다(calFcEvents, it.work).
//  · Section 필터와 '표시 › To Do' 를 따른다. 완료 블록은 'Done items' 을 끄면 숨는다.
var CAL_WORK_MIN = 10;   // 블록 최소 길이(분) — 예전 그리드와 같다
function _calLegacyAt(s) {
  var m = /^\[(\d{2})(\d{2})(\d{2})\]/.exec(String(s.text || ''));
  if (!m) return null;
  var y = 2000 + +m[1], mo = +m[2] - 1, d = +m[3], src = null;
  var dur = Math.max(CAL_WORK_MIN, s.wdDurMin || 60) * 60000, placed = false;
  if (s.wdTimed && s.wdLogAt) { src = new Date(s.wdLogAt); placed = !isNaN(src.getTime()); }
  if (!placed && s.completedAt) src = new Date(s.completedAt);
  if (!src || isNaN(src.getTime())) return null;   // 시각이 없는 완료는 완료일 줄로만 보인다
  // 정확히 00:00:00 = 완료일만 적은 것(Task 창에서 [YYMMDD] 를 손으로 고치면 이렇게 남는다) → 시각을 모르는 완료로 본다
  if (!placed && !src.getHours() && !src.getMinutes() && !src.getSeconds()) return null;
  var at = new Date(y, mo, d, src.getHours(), src.getMinutes(), 0, 0);
  if (placed) return { a: at, b: new Date(at.getTime() + dur) };
  // 완료 시각에 끝난다. 하루는 07:00 에 시작하므로(주 보기 칸) 그 앞으로 넘어가 두 칸에 걸치지 않게 자른다
  var day0 = new Date(at.getTime() - 7 * 3600000);
  day0.setHours(7, 0, 0, 0);
  var a = new Date(Math.max(at.getTime() - dur, day0.getTime()));
  if (at - a < CAL_WORK_MIN * 60000) a = new Date(at.getTime() - CAL_WORK_MIN * 60000);
  return { a: a, b: at };
}
function calCollectWork(start, end, show) {
  var out = [];
  if (!show.todo) return out;
  mdtAllTasks().forEach(function (t) {
    var keys = _calItemKeys(t);
    if (_calFilterHides(keys, show.filter)) return;
    var color = calTaskColor(t), parent = _calCleanTitle(t.text);
    (t.steps || []).forEach(function (s) {
      var done = !!s.completed || !!t.completed;
      var slots = (typeof stepSlots === 'function') ? stepSlots(s) : [];
      function push(a, b, slotId, legacy) {
        if (!a || !b || a >= end || b <= start) return;
        out.push({
          id: 'w' + t.id + '_' + s.id + '_' + (legacy ? 'L' : slotId),
          title: _calCleanTitle(s.text), start: a, end: b, allDay: false,
          backgroundColor: 'transparent', borderColor: 'transparent',
          editable: true, durationEditable: true,
          classNames: ['tlc-work'].concat(legacy ? ['is-legacy'] : []).concat(done ? ['tlc-is-done'] : []),
          extendedProps: { kind: 'work', taskId: t.id, stepId: s.id, slotId: legacy ? null : slotId, legacy: !!legacy, done: done, checked: !!s.completed, color: color, parent: parent },
        });
      }
      if (slots.length) {
        slots.forEach(function (sl) {
          var a = slotDate(sl.start), b = slotDate(sl.end);
          if (a && (!b || b <= a)) b = new Date(a.getTime() + CAL_WORK_MIN * 60000);
          push(a, b, sl.id, false);
        });
      } else if (s.completed && show.done) {
        var L = _calLegacyAt(s);
        if (L) push(L.a, L.b, null, true);
      }
    });
  });
  return out;
}
function _calWorkStep(p) {
  var f = _calFindItem({ kind: 'step', taskId: p.taskId, stepId: p.stepId });
  return f ? f.obj : null;
}
// 끌기 · 길이 조절 · Ctrl 복사
function calMoveWork(info) {
  var ev = info.event, p = ev.extendedProps, s = _calWorkStep(p);
  if (!s || ev.allDay || !ev.start) { info.revert(); return; }
  var a = ev.start, b = ev.end || new Date(a.getTime() + 3600000);
  if (b - a < CAL_WORK_MIN * 60000) b = new Date(a.getTime() + CAL_WORK_MIN * 60000);
  var copy = !!(info.oldEvent && info.delta && _calCopyKey(info.jsEvent)), msg = '';
  if (!Array.isArray(s.slots)) s.slots = [];
  var id0 = (typeof newSlotId === 'function') ? newSlotId() : Date.now();
  if (copy) {
    // 원래 블록은 그대로 두고 놓은 자리에 한 줄 더. 완료 시각 블록이면 원래 자리도 수행 시간으로 남긴다(안 그러면 사라진다)
    if (p.slotId == null) {
      var oa = info.oldEvent.start, ob = info.oldEvent.end || new Date(oa.getTime() + 3600000);
      s.slots.push({ id: id0, start: slotLocal(oa), end: slotLocal(ob) });
    }
    s.slots.push({ id: id0 + 1, start: slotLocal(a), end: slotLocal(b) });
    msg = 'Work time copied · ' + _calSpanText(a, b);
    // 끝낸 To Do 는 완료일 = 마지막 수행 시간의 끝 (2026-11-30 사용자 요청)
    if (s.completed) msg += _calDoneToLastSlot(s);
  } else if (p.slotId != null) {
    var sl = s.slots.find(function (x) { return String(x.id) === String(p.slotId); });
    if (!sl) { info.revert(); return; }
    sl.start = slotLocal(a); sl.end = slotLocal(b);
  } else {
    s.slots.push({ id: id0, start: slotLocal(a), end: slotLocal(b) });
  }
  if (p.slotId == null) { delete s.wdTimed; delete s.wdLogAt; delete s.wdDurMin; }   // 이제 수행 시간으로 그린다
  // 옮기거나 늘려도 끝낸 To Do 의 완료일은 마지막 수행 시간의 끝이다 (2026-12-11 사용자 요청). 날짜가 바뀌었을 때만 알린다
  if (!copy && s.completed) {
    var day0 = String(s.text || '').slice(0, 8), tail = _calDoneToLastSlot(s);
    if (String(s.text || '').slice(0, 8) !== day0) msg = 'Work time moved' + tail;
  }
  if (copy) info.revert();
  _calAfterMove();
  if (msg) _calToast(msg);
}

// ── Ctrl(⌘)+끌기 — 수행 시간 복사 · 더하기 (2026-11-30, 사용자 요청) ──
//  · 수행 시간 블록: Ctrl 을 누른 채 놓으면 복사(원래 블록은 그대로). 끝낸 To Do 면 완료일이 마지막 수행 시간의 끝으로 바뀐다.
//  · To Do 줄(마감일 줄): Ctrl 을 누른 채 주 보기의 시간 칸에 놓으면 그 자리에 수행 시간 1시간을 더한다. 마감일은 그대로.
//    종일 칸 · 월 보기에 놓으면 아무것도 바꾸지 않고 알린다(마감일이 옮겨지면 안 된다).
//  · 복사인지는 '놓을 때' Ctrl 상태로 정한다 — 끄는 중에 Ctrl 을 떼면 그냥 옮기기, 끄는 중에 눌러도 복사.
//  ⚠️ FullCalendar 는 Ctrl 을 누른 채 누른 마우스를 끌기로 받지 않는다(맥의 Ctrl+클릭 = 우클릭 때문,
//     fullcalendar.min.js `0===e.button&&!e.ctrlKey`). 예전엔 그래서 Ctrl 을 먼저 누르면 끌기가 아예 시작되지 않았다.
//     To Do 줄 · 수행 시간 블록 위의 Ctrl+누르기를 가로채 Ctrl 없는 누르기로 다시 보내 끌기를 시작시킨다. Task 는 그대로 둔다.
function _calCopyKey(je) { return !!(je && (je.ctrlKey || je.metaKey)); }
function _calSpanText(a, b) { return (a.getMonth() + 1) + '/' + a.getDate() + ' ' + _calHm(a) + '–' + _calHm(b); }
function _calToast(msg) { if (typeof showNbToast === 'function') showNbToast(msg); }
// 끝낸 To Do 의 완료일([YYMMDD] · completedAt) = 마지막 수행 시간의 끝. 알림 글에 붙일 꼬리를 돌려준다
function _calDoneToLastSlot(s) {
  stepSyncEnd(s);
  var last = stepLastEnd(s);
  if (!last) return '';
  return ' · done ' + (last.getMonth() + 1) + '/' + last.getDate() + ' ' + _calHm(last);
}
// To Do 줄을 Ctrl 을 누른 채 놓았을 때 — 마감일은 그대로 두고 놓은 자리에 수행 시간 한 줄
function calAddWorkFromDrop(info) {
  var ev = info.event, f = _calFindItem(ev.extendedProps);
  info.revert();
  if (!f) return;
  if (ev.allDay || !ev.start || !info.view || info.view.type !== 'timeGridWeek') {
    _calToast('Drop it on a time slot in the week view');
    return;
  }
  var s = f.obj, a = ev.start, b = (ev.end && ev.end - a >= CAL_WORK_MIN * 60000) ? ev.end : new Date(a.getTime() + 3600000);
  if (!Array.isArray(s.slots)) s.slots = [];
  s.slots.push({ id: (typeof newSlotId === 'function') ? newSlotId() : Date.now(), start: slotLocal(a), end: slotLocal(b) });
  var msg = 'Work time added · ' + _calSpanText(a, b);
  if (s.completed) msg += _calDoneToLastSlot(s);
  _calAfterMove();
  _calToast(msg);
}
document.addEventListener('mousedown', function (e) {
  if (e.button !== 0 || !e.ctrlKey || e.altKey || e.shiftKey) return;   // 다시 보낸 누르기는 ctrlKey 가 없어 여기서 돌아간다
  var t = e.target, el = (t && t.closest) ? t.closest('#tlc-fc .fc-event') : null;
  if (!el || el.classList.contains('fc-event-mirror') || !el.classList.contains('fc-event-draggable')) return;
  if (!el.classList.contains('tlc-work') && !el.classList.contains('tlc-k-step')) return;
  if (t.closest('.fc-event-resizer')) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  _cal.copyStart = true;
  // 끌지 않고 뗐으면(Ctrl+클릭) 표시만 남지 않게 지운다 — 끌기가 시작되면 calCopyDragStart 가 먼저 읽는다
  document.addEventListener('mouseup', function clr() {
    document.removeEventListener('mouseup', clr, true);
    setTimeout(function () { _cal.copyStart = false; }, 0);
  }, true);
  t.dispatchEvent(new MouseEvent('mousedown', {
    bubbles: true, cancelable: true, view: window, detail: e.detail,
    screenX: e.screenX, screenY: e.screenY, clientX: e.clientX, clientY: e.clientY,
    button: 0, buttons: 1, ctrlKey: false, metaKey: e.metaKey, shiftKey: false, altKey: false,
  }));
}, true);
// 끄는 동안: 원래 자리를 남겨 보이고(복사) 미리보기에 '+ 복사' · '+ 수행 시간' 을 단다. Ctrl 을 누르고 떼면 바로 바뀐다
function _calCopyPaint(on) {
  document.body.classList.toggle('tlc-drag-copy', !!on);
  if (_cal.dragEv) calDragTipSet(_cal.dragEv);
}
function _calCopyKeyEv(e) { if (e.key === 'Control' || e.key === 'Meta') _calCopyPaint(e.type === 'keydown'); }
function _calCopyMoveEv(e) { _calCopyPaint(_calCopyKey(e)); }
function calCopyDragStart(info) {
  var p = info.event.extendedProps, start = !!_cal.copyStart;
  _cal.copyStart = false;
  calCopyDragEnd();
  var k = p.kind;
  if (k !== 'work' && !(k === 'step' && info.view && info.view.type === 'timeGridWeek')) return;
  var src = info.el && info.el.parentNode;
  if (src) src.classList.add('tlc-copy-src');
  _cal.copyDrag = { src: src, kind: k };
  document.body.classList.add('tlc-drag-' + k);
  _calCopyPaint(start || _calCopyKey(info.jsEvent));
  document.addEventListener('keydown', _calCopyKeyEv, true);
  document.addEventListener('keyup', _calCopyKeyEv, true);
  document.addEventListener('mousemove', _calCopyMoveEv, true);
}
function calCopyDragEnd() {
  document.removeEventListener('keydown', _calCopyKeyEv, true);
  document.removeEventListener('keyup', _calCopyKeyEv, true);
  document.removeEventListener('mousemove', _calCopyMoveEv, true);
  document.body.classList.remove('tlc-drag-copy', 'tlc-drag-work', 'tlc-drag-step');
  if (_cal.copyDrag && _cal.copyDrag.src) _cal.copyDrag.src.classList.remove('tlc-copy-src');
  _cal.copyDrag = null;
}
function _calHm(d) { return _calPad(d.getHours()) + ':' + _calPad(d.getMinutes()); }
function calWorkPop(ev, anchor, hover) {
  var p = ev.extendedProps, s = _calWorkStep(p);
  if (!s) return;
  var a = ev.start, b = ev.end || a;
  var min = Math.round((b - a) / 60000);
  var t = mdtAllTasks().find(function (x) { return x.id === p.taskId; });
  var proj = t ? _calProjectLine(t) : '';
  var ids = p.taskId + ',' + JSON.stringify(String(p.stepId)).replace(/"/g, "'");
  var html = '<div class="tlc-pop-title">' + _calMarkHtml('step', p.color, !!s.completed)
    + '<span class="' + (s.completed ? 'tlc-pop-done' : '') + '">' + _calEsc(_calCleanTitle(s.text)) + '</span></div>'
    + '<div class="tlc-pop-kind">' + (p.legacy ? 'Done at' : 'Work time') + (s.completed ? ' · done' : '') + '</div>'
    + '<div class="tlc-pop-row">' + _calEsc(_calFmtWhen(a.toISOString(), true) + ' – ' + _calHm(b) + ' · ' + fmtWorkMin(min)) + '</div>'
    + (p.legacy ? '' : '')
    + '<div class="tlc-pop-row tlc-pop-dim">' + _calEsc(p.parent || '') + '</div>'
    + (proj ? '<div class="tlc-pop-row tlc-pop-dim">' + _calEsc(proj) + '</div>' : '')
    + '<div class="tlc-pop-actions">'
    +   '<button type="button" class="tlc-btn" onclick="calWorkDone(' + ids + ')">' + (s.completed ? 'Mark not done' : 'Mark done') + '</button>'
    +   '<button type="button" class="tlc-btn" onclick="calWorkEdit(' + ids + ')">Edit</button>'
    +   (p.slotId != null ? '<button type="button" class="tlc-btn tlc-pop-del" onclick="calWorkDelete(' + ids + ',\'' + _calEsc(String(p.slotId)) + '\')">Delete this time</button>' : '')
    + '</div>';
  _calPopShow(html, hover ? hover.rect : anchor.getBoundingClientRect(), hover ? 'tlc-hover' : '');
}
function _calWorkFind(taskId, sid) {
  var t = mdtAllTasks().find(function (x) { return x.id === taskId; });
  var s = t && t.steps ? t.steps.find(function (x) { return String(x.id) === String(sid); }) : null;
  return s ? { t: t, s: s } : null;
}
function calWorkDone(taskId, sid) { var f = _calWorkFind(taskId, sid); if (f) calPopDone(f.t.id, f.s.id); }
function calWorkEdit(taskId, sid) { var f = _calWorkFind(taskId, sid); if (f) calPopEdit(f.t.id, f.s.id); }
function calWorkDelete(taskId, sid, slotId) {
  var f = _calWorkFind(taskId, sid);
  if (!f || !Array.isArray(f.s.slots)) return;
  calPopClose(true);
  if (f.s.completed && f.s.slots.length <= 1) { stepKeepOneToast(); return; }
  f.s.slots = f.s.slots.filter(function (x) { return String(x.id) !== String(slotId); });
  if (!f.s.slots.length) delete f.s.slots;
  stepSyncEnd(f.s);
  _calAfterMove();
}

// ── FullCalendar ──
function calFcEvents(start, end) {
  var show = calShow(), out = [], listing = _cal.view === 'list';
  calCollectItems().forEach(function (it) {
    if (it.kind === 'task' && !it.calBar) return;   // '막대' 를 켠 Task 만 (2026-12-15 사용자 요청)
    if (!calItemVisible(it, show)) return;
    var itEnd = _calItemEnd(it);
    if (it.date >= end || itEnd <= start) return;
    if (listing && !_calInPeriod(it.date, itEnd)) return;
    if (_cal.view === 'week' && it.work) return;   // 블록(작업 시간)이 그 To Do 다
    out.push(_calItemToFc(it));
  });
  if (_cal.view === 'week') out = out.concat(calCollectWork(start, end, show));
  // 실천하지 않은 만다라트 계획 (WEEK · CALENDAR)
  if (!listing) calCollectPlans().forEach(function (it) {
    if (!calItemVisible(it, show) || it.date >= end || it.date < start) return;
    out.push(_calPlanToFc(it));
  });
  return out;
}
//  2026-12-15 사용자 요청: Task 는 막대라서 앞에 아이콘이 없다. To Do 는 네모, 끝내면 네모 안에 체크(취소선 없이 글자만 옅게).
//   체크는 그 To Do 를 끝냈을 때만 — 상위 Task 만 끝난 것은 글자만 옅다(p.checked).
function _calMarkHtml(kind, color, done) {
  if (kind === 'task') return '';
  if (kind === 'step') {
    return '<i class="tlc-mark tlc-mark-step' + (done ? ' is-done' : '') + '" style="--tlc-c:' + _calEsc(color) + '">'
      + '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x=".75" y=".75" width="10.5" height="10.5" rx="2"/>' + (done ? '<path d="M3.2 6.2 5.2 8.2 8.8 4"/>' : '') + '</svg></i>';
  }
  return '<i class="tlc-mark tlc-mark-' + kind + (done ? ' is-done' : '') + '" style="--tlc-c:' + _calEsc(color) + '"></i>';
}
// 달력 칸 밖(표시 메뉴 · 검색 결과)에서 Task 를 가리키는 작은 막대
function _calBarMark(color) { return '<i class="tlc-mark tlc-mark-bar" style="--tlc-c:' + _calEsc(color) + '"></i>'; }
// 여러 해를 함께 볼 때는 날짜 줄에 연도까지 적는다
function _calListDayFormat() {
  var b = calPeriodBounds();
  var multi = b.start.getFullYear() !== new Date(b.end.getTime() - 1).getFullYear();
  return multi ? { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }
               : { month: 'long', day: 'numeric', weekday: 'short' };
}
function calEnsureFc() {
  if (_cal.fc) return _cal.fc;
  var el = _calEl('tlc-fc');
  if (!el || typeof FullCalendar === 'undefined') return null;
  _cal.fc = new FullCalendar.Calendar(el, {
    locale: CAL_LOCALE_KO,
    headerToolbar: false,
    initialView: _calViewDef(_cal.view).fc || 'timeGridWeek',
    initialDate: _cal.date,
    firstDay: _calFirstDay(),
    height: '100%',
    nowIndicator: true,
    // 주 보기의 하루는 07:00 에 시작해 다음 날 07:00 에 끝난다(Work Diary 시간표와 같다, 2026-11-27 사용자 요청).
    //  새벽 2시 항목은 전날 칸 아래쪽에 보인다. 놓은 자리의 실제 날짜 · 시각은 FullCalendar 가 맞게 준다.
    slotMinTime: '07:00:00',
    slotMaxTime: '31:00:00',
    // 끝 시각이 없는 항목은 1시간짜리로 본다 — 밤 11시 넘어 놓인 것이 월 보기에서 다음 날 칸까지 걸치지 않게 (2026-12-11)
    nextDayThreshold: '07:00:00',
    scrollTime: '07:00:00',
    slotDuration: '00:30:00',
    snapDuration: '00:15:00',
    slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    dayMaxEvents: true,
    // 한 칸 안의 순서: 안 끝난 것 먼저, 그 안에서는 시각 순 (2026-12-15 사용자 요청 — Home 위젯 collectDayItems 와 같은 규칙).
    //  'done' 은 extendedProps 에서 읽힌다(FullCalendar 가 비교 객체에 extendedProps 를 펼쳐 넣는다)
    eventOrder: 'done,start,-duration,allDay,title',
    fixedWeekCount: false,
    navLinks: true,
    // 날짜(Week 머리글 · Month 의 날짜 숫자)를 누르면 그 날의 새 Task 창이 오른쪽에 열린다 (2026-12-19 사용자 요청 — 빈 칸 누르기 대신).
    //  Month 의 날짜 숫자는 예전엔 그 주의 Week 로 갔다.
    navLinkDayClick: function (date) { calCreateOn(_calKey(date)); },
    navLinkHint: function (text, date) { return 'New task on ' + _calFmtWhen(date.toISOString(), false); },
    editable: true,
    eventDurationEditable: false,        // 길이는 일정·시간 칸 Task 만 항목별로 켠다
    // 위쪽 끝을 끌어 시작 시각도 바꾼다 (2026-12-21 사용자 요청). 달력 전체에 걸리는 옵션이라 수행 시간 블록이 아닌 것의 위 손잡이는 calpage.css 가 감춘다
    eventResizableFromStart: true,
    selectable: false,   // 빈 칸을 끌어 고르는 빠른 입력은 Week · Month 모두 없앴다 (2026-12-19)
    selectMirror: true,
    selectLongPressDelay: 400,
    unselectCancel: '.tlc-pop',
    select: function (info) { _cal.selectAt = Date.now(); calQuickFromRange(info.start, info.end, info.allDay, info.jsEvent); },
    // 터치에서는 탭이 select 가 되지 않는다(길게 눌러야 한다). 마우스는 select 가 먼저 와서 여기서 거른다
    //  Week · Month 는 빈 칸을 눌러도 아무것도 열지 않는다(2026-12-19 사용자 요청) — 날짜가 새 Task 창을 연다
    dateClick: function (info) {
      if (_calEditView(info.view.type)) return;
      if (Date.now() - (_cal.selectAt || 0) < 400) return;
      var end = new Date(info.date.getTime() + (info.allDay ? 86400000 : 1800000));
      calQuickFromRange(info.date, end, info.allDay, info.jsEvent);
    },
    eventResize: function (info) { if (info.event.extendedProps.kind === 'work') calMoveWork(info); else calDropItem(info); },
    moreLinkContent: function (arg) { return '+' + arg.num; },
    views: {
      // 종일 칸은 3줄까지만. 위쪽을 다 먹으면 시간 칸이 안 보인다
      //  끌어서 범위를 골라 빠른 입력을 여는 것도 Week 에서는 하지 않는다 (2026-12-19)
      timeGrid: { dayMaxEvents: false, dayMaxEventRows: 3, selectable: false },
      timeGridDay: { titleFormat: { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' } },
      // 끝 시각까지 적으면 시간 칸이 폰 폭의 1/3 을 먹는다. 끝 시각은 눌렀을 때 요약에서 본다
      // 범위는 표시 기간을 따른다. 기간을 바꾸면 인스턴스를 다시 만든다(calSyncBody)
      listPeriod: {
        type: 'list',
        visibleRange: calPeriodBounds,
        listDayFormat: _calListDayFormat(),
        listDaySideFormat: false,
        displayEventEnd: false,
      },
    },
    dayHeaderContent: function (arg) {
      // ⚠️ FullCalendar 는 true 를 돌려줘야 기본 내용을 그린다. undefined 면 빈칸이 된다.
      if (arg.view.type.indexOf('list') === 0) return true;   // 목록의 날짜 줄은 listDayFormat 이 그린다
      var label = CAL_DOW[arg.date.getDay()];
      if (arg.view.type === 'dayGridMonth') return label;
      return { html: '<span class="tlc-head-dow">' + label + '</span><span class="tlc-dnum' + (arg.isToday ? ' is-now' : '') + '">' + arg.date.getDate() + '</span>' };
    },
    dayCellContent: function (arg) {
      if (arg.view.type !== 'dayGridMonth') return '';    // 주·일은 머리글이 이미 날짜를 보여 준다
      var d = arg.date;
      var text = (d.getDate() === 1) ? (['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] + ' 1') : String(d.getDate());
      return { html: '<span class="tlc-dnum' + (arg.isToday ? ' is-now' : '') + (d.getDate() === 1 ? ' is-first' : '') + '">' + text + '</span>' };
    },
    events: function (info, ok) {
      ok(calFcEvents(info.start, info.end));
    },
    eventContent: function (arg) {
      // Week 에서 끌거나 늘리는 동안: 바뀌는 날짜 · 시각을 커서 옆 표에 적는다 (2026-12-19)
      if (arg.isMirror && _calEditView(arg.view.type)) calDragTipSet(arg.event);
      return _calEventContent(arg);
    },
    eventDidMount: function (info) {
      var p = info.event.extendedProps;
      if (p.color) info.el.style.setProperty('--tlc-c', p.color);
      // Week · Month 는 마우스를 올리면 요약창이 뜨므로 브라우저 글자 풍선은 달지 않는다
      if (_calEditView(info.view.type)) return;
      if (p.kind === 'plan') {
        info.el.title = 'Plan' + (p.late ? ' (overdue)' : '') + ' · ' + (p.section ? p.section + ' › ' : '') + (p.parent || '') + ' › ' + info.event.title + '';
        return;
      }
      info.el.title = (p.parent ? p.parent + ' › ' : '') + info.event.title;
    },
    // Week: 마우스를 올리면 요약창(세부 정보), 누르면 바로 수정 창 (2026-12-19 사용자 요청)
    eventMouseEnter: function (info) { calHoverEnter(info); },
    eventMouseLeave: function () { calHoverLeave(); },
    eventDragStart: function (info) { calDragTipStart(info); calCopyDragStart(info); },
    eventDragStop: function () { calCopyDragEnd(); calDragTipEnd(); },
    eventResizeStart: function (info) { calDragTipStart(info); },
    // Month 는 끄는 동안 미리보기(mirror)를 그리지 않아 eventContent 로는 시각을 못 받는다 — 놓을 자리를 묻는 이 콜백이 두 보기 모두에서 온다
    eventAllow: function (drop, ev) {
      if (_cal.dragTip && ev) calDragTipSet({ start: drop.start, end: drop.end, allDay: drop.allDay, extendedProps: ev.extendedProps });
      return true;
    },
    eventResizeStop: function () { calDragTipEnd(); },
    eventClick: function (info) {
      info.jsEvent.preventDefault();
      var p = info.event.extendedProps;
      if (_calEditView(info.view.type)) { calHoverClose(); _cal.hoverMute = true; calOpenEdit(p); return; }
      if (p.kind === 'work') { calWorkPop(info.event, info.el); return; }
      if (p.kind === 'plan') { calPlanPop(p, info.el); return; }
      calItemPop(p, info.el);
    },
    eventDrop: function (info) { if (info.event.extendedProps.kind === 'work') calMoveWork(info); else calDropItem(info); },
    datesSet: function () {
      // 목록은 표시 기간에 맞춰 날짜를 끌어당긴다. 받아 적으면 달력 칸으로 돌아왔을 때 엉뚱한 해로 간다
      if (_cal.view !== 'list') _cal.date = _cal.fc.getDate();
      calSyncTools();
      calHoverClose();
      calFitSlotsLater();
    },
    eventsSet: function () {
      if (_cal.scrollTo) setTimeout(calScrollList, 0);
      calFitSlotsLater();   // 종일 줄 높이가 바뀌면 시간 칸이 쓸 높이도 바뀐다
    },
  });
  _cal.fc.render();
  calFitSlotsLater();
  return _cal.fc;
}
// 항목 글 — 예전 eventContent 그대로 (끌기 표는 위에서 따로 단다)
function _calEventContent(arg) {
  {
      var p = arg.event.extendedProps, isList = arg.view.type.indexOf('list') === 0;
      if (p.anchor === 'bar' && !isList) return true;   // Task 막대는 기본 막대 그대로
      // 주 보기는 시간을 적지 않고 제목만 — 칸 위치가 곧 시각이다. To Do 는 아래 줄에 상위 Task (예전 Work Diary 처럼, 2026-11-27 사용자 요청)
      var isWeek = arg.view.type === 'timeGridWeek';
      // 하루짜리 막대: 월 보기는 기본 막대(시간 + 제목), 주 보기는 제목(To Do 는 상위 Task 도)
      if (p.bar && !isList) {
        if (p.kind !== 'step' && (!isWeek || arg.event.allDay)) return true;
        // 막대로 켠 To Do 도 네모를 단다 — 칠한 바탕 위라 네모 색은 글자색을 따른다(theme.css)
        var bMark = _calMarkHtml(p.kind, p.color, p.checked);
        if (!isWeek) return { html: '<span class="tlc-ev tlc-ev-bar">' + bMark + (arg.timeText ? '<span class="tlc-time">' + _calEsc(arg.timeText) + '</span>' : '') + '<span class="tlc-tt">' + _calEsc(arg.event.title) + '</span></span>' };
        return { html: '<span class="tlc-ev tlc-ev-wk tlc-ev-bar">' + bMark + '<span class="tlc-ev-txt"><span class="tlc-tt">' + _calEsc(arg.event.title) + '</span>'
          + (p.kind === 'step' && p.parent ? '<span class="tlc-par">' + _calEsc(p.parent) + '</span>' : '') + '</span></span>' };
      }
      if (p.kind === 'work') {
        return { html: '<span class="tlc-work-in">' + _calMarkHtml('step', p.color, p.checked) + '<span class="tlc-work-tx"><span class="tlc-work-tt">' + _calEsc(arg.event.title) + '</span>'
          + (p.parent ? '<span class="tlc-work-par">' + _calEsc(p.parent) + '</span>' : '') + '</span></span>' };
      }
      if (isWeek) {
        // 아래 줄: To Do 는 상위 Task, 계획은 그 Project
        return { html: '<span class="tlc-ev tlc-ev-wk">' + _calMarkHtml(p.kind, p.color, p.checked)
          + '<span class="tlc-ev-txt"><span class="tlc-tt">' + _calEsc(arg.event.title) + '</span>'
          + ((p.kind === 'step' || p.kind === 'plan') && p.parent ? '<span class="tlc-par">' + _calEsc(p.parent) + '</span>' : '') + '</span></span>' };
      }
      var time = (!isList && arg.timeText) ? '<span class="tlc-time">' + _calEsc(arg.timeText) + '</span>' : '';   // 목록은 시간 칸이 따로 있다
      return { html: '<span class="tlc-ev">' + _calMarkHtml(p.kind, p.color, p.checked) + time + '<span class="tlc-tt">' + _calEsc(arg.event.title) + '</span></span>' };
  }
}

// ── Week: 누르면 수정 창 · 마우스를 올리면 요약 · 끄는 동안 시각 표 · 시간 칸 높이 (2026-12-19 사용자 요청) ──
//  같은 날 Month 도 같게(빈 칸 · 날짜 · 누르기 · 올리기 · 끄기 표). 종일 줄 · 시간 칸은 Week 만.
function _calEditView(type) { return type === 'timeGridWeek' || type === 'dayGridMonth'; }

// 날짜 머리글 → 그 날의 새 Task 창(오른쪽). 막대를 켜 둔다 — Week 는 막대를 켠 Task 만 보인다
function calCreateOn(key) {
  calCloseMenus();
  calPopClose(true);
  if (typeof tlCanLeavePanel === 'function' && !tlCanLeavePanel()) return;
  if (typeof openNewTaskPanel === 'function') openNewTaskPanel(null, { date: key, due: key, calBar: true });
}
// 누르면 바로 수정: Task → Task 창, To Do · 수행 시간 → 그 Task 창 + To Do 세부, 만다라트 계획 → 실적 창
function calOpenEdit(p) {
  // '+n' 목록(FullCalendar popover)에서 눌렀으면 그 목록을 닫는다 — 열린 채면 실적 창 위에 떠 있다
  document.querySelectorAll('#tlc-fc .fc-popover .fc-popover-close').forEach(function (b) { b.click(); });
  if (p.kind === 'plan') { calPlanOpen(p.year, p.sgId, p.actId); return; }
  if (p.kind === 'work') { calWorkEdit(p.taskId, p.stepId); return; }
  calPopEdit(p.taskId, p.kind === 'step' ? p.stepId : null);
}

// 요약창(세부 정보)은 마우스를 올려 두면 뜬다 — 0.35초 뒤, 항목 옆에. 요약창 안으로 옮겨도 닫히지 않는다.
//  마우스만: 터치 탭 뒤에 오는 가짜 mouseenter 로 뜨지 않게 마지막 포인터 종류를 본다.
var _calPtr = 'mouse';
document.addEventListener('pointerdown', function (e) { _calPtr = e.pointerType || 'mouse'; }, true);
document.addEventListener('pointermove', function (e) { _calPtr = e.pointerType || 'mouse'; }, true);
// 시간 칸을 굴리면 요약창이 항목에서 떨어져 떠 있게 되므로 닫는다
document.addEventListener('scroll', function () { if (document.querySelector('.tlc-pop.tlc-hover')) calHoverClose(); }, true);
function calHoverEnter(info) {
  // 방금 눌러 수정 창을 열었으면, 커서가 그 항목을 떠날 때까지 요약창을 다시 띄우지 않는다
  if (!_calEditView(info.view.type) || _calPtr !== 'mouse' || _cal.dragTip || _cal.hoverMute) return;
  if (info.el.classList.contains('fc-event-mirror')) return;
  var open = document.querySelector('.tlc-pop');
  if (open && !open.classList.contains('tlc-hover')) return;   // 단축키 도움말 같은 다른 창이 떠 있다
  clearTimeout(_cal.hoverT); clearTimeout(_cal.hoverOffT);
  var ev = info.event, el = info.el, mx = info.jsEvent ? info.jsEvent.clientX : null;
  _cal.hoverT = setTimeout(function () {
    if (!el.isConnected || _cal.dragTip) return;
    calShowSummary(ev, el, mx);
  }, open ? 90 : 350);
}
function calHoverLeave() {
  _cal.hoverMute = false;
  clearTimeout(_cal.hoverT);
  clearTimeout(_cal.hoverOffT);
  _cal.hoverOffT = setTimeout(calHoverClose, 220);
}
function calHoverClose() {
  clearTimeout(_cal.hoverT); clearTimeout(_cal.hoverOffT);
  document.querySelectorAll('.tlc-pop.tlc-hover').forEach(function (el) { el.remove(); });
}
function calShowSummary(ev, el, mx) {
  var p = ev.extendedProps, r = el.getBoundingClientRect();
  var box = (_calEl('tlc-fc') || document.body).getBoundingClientRect();   // 달력 밖(오른쪽 Task 창)을 덮지 않게
  // 종일 줄의 긴 막대는 커서 밑에, 시간 칸 블록은 옆에
  var hover = { rect: (ev.allDay || el.closest('.fc-daygrid'))
    ? { left: mx != null ? mx - 24 : r.left, right: mx != null ? mx : r.right, top: r.top, bottom: r.bottom, place: 'below' }
    : { left: r.left, right: r.right, top: r.top, bottom: r.bottom, place: 'side', maxRight: box.right } };
  if (p.kind === 'work') calWorkPop(ev, el, hover);
  else if (p.kind === 'plan') calPlanPop(p, el, hover);
  else calItemPop(p, el, hover);
  var pop = document.querySelector('.tlc-pop.tlc-hover');
  if (pop) {
    pop.addEventListener('mouseenter', function () { clearTimeout(_cal.hoverOffT); });
    pop.addEventListener('mouseleave', calHoverLeave);
  }
}

// 끄는 동안 커서 옆에 '놓으면 바뀔 날짜 · 시각' 을 적는다. 글은 미리보기(mirror)를 그릴 때마다 eventContent 가 고친다.
//  미리보기 블록 안에 적지 않는 까닭: 10분 블록은 몇 px 이라 글이 안 보이고, 맨 위 칸에서는 위가 잘린다.
function calDragTipStart(info) {
  calHoverClose();
  if (!_calEditView(info.view.type)) return;
  var tip = document.getElementById('tlc-dtip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'tlc-dtip'; tip.className = 'tlc-dtip'; document.body.appendChild(tip); }
  tip.textContent = ''; tip.hidden = true;
  _cal.dragTip = tip; _cal.dragEv = null;
  if (info.jsEvent) _calDragTipMove(info.jsEvent);
  document.addEventListener('pointermove', _calDragTipMove, true);
  document.addEventListener('mousemove', _calDragTipMove, true);
  document.addEventListener('touchmove', _calDragTipMove, { capture: true, passive: true });
}
function _calDragTipMove(e) {
  var t = (e.touches && e.touches[0]) ? e.touches[0] : e;
  if (!_cal.dragTip || t.clientX == null) return;
  _cal.dragXY = [t.clientX, t.clientY];
  _calDragTipPlace();
}
function _calDragTipPlace() {
  var tip = _cal.dragTip, xy = _cal.dragXY;
  if (!tip || !xy || tip.hidden) return;
  var w = tip.offsetWidth, h = tip.offsetHeight, x = xy[0] + 16, y = xy[1] + 18;
  if (x + w > window.innerWidth - 6) x = xy[0] - w - 12;
  if (y + h > window.innerHeight - 6) y = xy[1] - h - 12;
  tip.style.left = Math.max(6, x) + 'px';
  tip.style.top = Math.max(6, y) + 'px';
}
function calDragTipSet(ev) {
  var tip = _cal.dragTip;
  if (!tip || !ev || !ev.start) return;
  _cal.dragEv = ev;
  tip.textContent = _calDragTipText(ev);
  tip.hidden = false;
  _calDragTipPlace();
}
function _calDragTipText(ev) {
  var p = ev.extendedProps, a = ev.start, b = ev.end;
  var day = function (d) { return CAL_DOW[d.getDay()] + ' ' + (d.getMonth() + 1) + '/' + d.getDate(); };
  var span = function (s, e) {
    var min = Math.round((e - s) / 60000);
    return day(s) + ' ' + _calHm(s) + ' – ' + _calHm(e) + ' · ' + (typeof fmtWorkMin === 'function' ? fmtWorkMin(min) : min + 'm');
  };
  if (ev.allDay) {
    var last = b ? new Date(b.getTime() - 86400000) : a;
    return (_calKey(last) !== _calKey(a) ? day(a) + ' – ' + day(last) : day(a)) + ' · All day';
  }
  // To Do 줄은 마감 시각이다. Ctrl(⌘)을 누르고 놓으면 그 자리에 수행 시간 1시간이 생긴다(calAddWorkFromDrop)
  if (p.kind === 'step') {
    return document.body.classList.contains('tlc-drag-copy')
      ? '+ ' + span(a, new Date(a.getTime() + 3600000))
      : 'Due ' + day(a) + ' ' + _calHm(a);
  }
  if (!b) return day(a) + ' ' + _calHm(a);
  return (p.kind === 'work' && document.body.classList.contains('tlc-drag-copy') ? '+ ' : '') + span(a, b);
}
function calDragTipEnd() {
  document.removeEventListener('pointermove', _calDragTipMove, true);
  document.removeEventListener('mousemove', _calDragTipMove, true);
  document.removeEventListener('touchmove', _calDragTipMove, { capture: true, passive: true });
  if (_cal.dragTip) _cal.dragTip.remove();
  _cal.dragTip = null; _cal.dragXY = null; _cal.dragEv = null;
}

// 시간 칸 높이 — 07:00 ~ 23:00(16시간)이 한 화면에 들어오게 (22시 칸까지 보이게). 그 뒤 ~ 다음 날 07:00 은 굴려서 본다.
//  창이 아주 낮으면 30분 칸이 10px 밑으로는 줄지 않는다. 칸 높이는 CSS 변수 --tlc-slot-h (calpage.css 끝).
var CAL_FIT_HOURS = 16, CAL_SLOT_MIN_PX = 10;
var _calFitT = null;
function calFitSlotsLater() { clearTimeout(_calFitT); _calFitT = setTimeout(calFitSlots, 0); }
window.addEventListener('resize', calFitSlotsLater);
function calFitSlots() {
  var el = _calEl('tlc-fc');
  if (!_cal.fc || !el || el.hidden) return;
  var tb = el.querySelector('.fc-timeGridWeek-view .fc-timegrid-body');
  var sc = tb && tb.closest('.fc-scroller');
  if (!sc || !sc.clientHeight) return;   // 월 보기 · 숨은 화면
  var h = Math.max(CAL_SLOT_MIN_PX, Math.floor(sc.clientHeight / (CAL_FIT_HOURS * 2) * 100) / 100);   // 30분 칸
  var cur = parseFloat(el.style.getPropertyValue('--tlc-slot-h')) || 0;
  if (Math.abs(cur - h) >= 0.05) {
    el.style.setProperty('--tlc-slot-h', h + 'px');
    _cal.fc.updateSize();
  }
  // 종일 줄 높이 · 창 크기가 바뀌면 다시 맞춘다
  if (typeof ResizeObserver === 'function' && _cal.fitSc !== sc) {
    if (_cal.fitRO) _cal.fitRO.disconnect();
    _cal.fitSc = sc;
    _cal.fitRO = new ResizeObserver(calFitSlotsLater);
    _cal.fitRO.observe(sc);
  }
}
function calDestroyFc() {
  if (_cal.ro) { try { _cal.ro.disconnect(); } catch (e) {} _cal.ro = null; }
  if (_cal.fitRO) { try { _cal.fitRO.disconnect(); } catch (e) {} _cal.fitRO = null; _cal.fitSc = null; }
  calHoverClose(); calDragTipEnd();
  if (_cal.fc) { try { _cal.fc.destroy(); } catch (e) {} _cal.fc = null; }
}
function _calIso(d) { return _calKey(d) + 'T' + _calPad(d.getHours()) + ':' + _calPad(d.getMinutes()) + ':00'; }
// 끌어다 놓기 — Due(To Do 는 마감일)를 옮긴다. 시작 시각에 놓인 Task 는 시작과 마감을 함께 옮긴다.
function _calFindItem(p) {
  var t = mdtAllTasks().find(function (x) { return x.id === p.taskId; });
  if (!t) return null;
  if (p.kind !== 'step') return { obj: t, task: t };   // Task 는 문서 자체다
  var s = (t.steps || []).find(function (x) { return x.id === p.stepId; });
  return s ? { obj: s, task: t } : null;
}
// 시각을 문서에 적는다. start·end·allDay 는 달력에서 놓은 값이다.
function _calApplyMove(obj, p, d, end, allDay) {
  var key = _calKey(d);
  if (p.anchor === 'bar') {
    // 막대: 시작 날은 놓은 날, 끝은 막대 끝(포함 안 함) 전날. 시간 칸에 놓았으면 길이(날수)를 지킨다.
    //  시각(T09:00 등)은 그대로 둔다 — 날짜만 옮긴다.
    var s0 = new Date(obj.startDate), e0 = new Date(obj.dueDateTime);
    var days = Math.round((new Date(e0.getFullYear(), e0.getMonth(), e0.getDate()) - new Date(s0.getFullYear(), s0.getMonth(), s0.getDate())) / 86400000);
    if (!allDay && days === 0) {   // 하루 막대를 시간 칸에 놓았다 → 그 시각부터 1시간
      obj.startDate = _calIso(d); obj.startHasTime = true;
      obj.dueDateTime = _calIso(end && end > d ? end : new Date(d.getTime() + 3600000)); obj.hasTime = true;
      return;
    }
    var ns = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var ne = (allDay && end) ? new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1) : new Date(ns.getFullYear(), ns.getMonth(), ns.getDate() + Math.max(0, days));
    if (ne < ns) ne = ns;
    obj.startDate = _calKey(ns) + String(obj.startDate).slice(10);
    obj.dueDateTime = _calKey(ne) + String(obj.dueDateTime).slice(10);
    return;
  }
  if (p.kind === 'task' && (p.anchor === 'start' || p.anchor === 'both')) {
    obj.startDate = allDay ? (key + 'T09:00:00') : _calIso(d);
    obj.startHasTime = !allDay;
    if (obj.dueDateTime) {
      var timedEnd = (!allDay && p.anchor === 'both' && end) ? end : null;
      obj.dueDateTime = timedEnd ? _calIso(timedEnd) : (key + 'T09:00:00');
      obj.hasTime = !!timedEnd;
    }
  } else {
    obj.dueDateTime = allDay ? (key + 'T09:00:00') : _calIso(d);
    obj.hasTime = !allDay;
    // Start 보다 앞으로 옮기면 기간이 뒤집혀 Gantt 막대가 사라진다 → Start 를 따라 당긴다
    if (p.kind === 'task' && obj.startDate && String(obj.startDate).slice(0, 10) > key) {
      obj.startDate = key + String(obj.startDate).slice(10);
    }
  }
}
function _calAfterMove() {
  if (typeof saveTasks === 'function') saveTasks();
  if (typeof renderSidebarCalendar === 'function') renderSidebarCalendar();
  calRefresh();
}
function calMoveItem(ev) {
  var p = ev.extendedProps;
  var found = _calFindItem(p);
  if (!found) return false;
  _calApplyMove(found.obj, p, ev.start, ev.end, ev.allDay);
  _calAfterMove();
  return true;
}
// 끌어 옮기기·길이 조절. To Do 줄을 Ctrl(⌘)을 누른 채 놓으면 옮기지 않고 수행 시간을 더한다(2026-11-30)
function calDropItem(info) {
  if (info.event.extendedProps.kind === 'plan') { if (!calMovePlan(info.event)) info.revert(); return; }
  if (info.event.extendedProps.kind === 'step' && info.delta && _calCopyKey(info.jsEvent)) { calAddWorkFromDrop(info); return; }
  if (!calMoveItem(info.event)) info.revert();
}
function calOpenEvent(taskId) {
  if (typeof openDetailPanel === 'function') openDetailPanel(taskId);
}

// ── 빠른 입력 (달력 빈칸) ───────────────────────────────────
//  제목·시간·Project 만 받는다. 나머지는 '옵션 더보기'로 오른쪽 패널에 이어서 적는다.
function _calPointRect(jsEvent) {
  var t = jsEvent && (jsEvent.changedTouches ? jsEvent.changedTouches[0] : jsEvent);
  var x = t && t.clientX != null ? t.clientX : window.innerWidth / 2;
  var y = t && t.clientY != null ? t.clientY : window.innerHeight / 3;
  return { left: x, right: x, top: y, bottom: y };
}
function calQuickFromRange(start, end, allDay, jsEvent) {
  // 메뉴를 닫으려고 바깥을 누른 것이면 새 일정 창까지 열지 않는다.
  // 터치는 이쪽이 먼저 오고(가짜 mousedown 이 뒤에 온다), 마우스는 mousedown 으로 닫힌 직후에 온다.
  if (_cal.menu || Date.now() - (_cal.menuClosedAt || 0) < 500) {
    calCloseMenus();
    if (_cal.fc) { try { _cal.fc.unselect(); } catch (e) {} }
    return;
  }
  var v;
  if (allDay) {
    v = { sd: _calKey(start), st: '', dd: _calKey(new Date(end.getTime() - 1)), dt: '' };
  } else {
    // 한 칸만 눌렀으면 구글처럼 30분 단위에 맞춰 1시간으로 잡는다. 끌어서 고른 범위는 그대로 둔다
    var e = end;
    if (end - start <= 1800000) {
      start = new Date(start);
      start.setMinutes(start.getMinutes() < 30 ? 0 : 30, 0, 0);
      e = new Date(start.getTime() + 3600000);
    }
    v = {
      sd: _calKey(start), st: _calPad(start.getHours()) + ':' + _calPad(start.getMinutes()),
      dd: _calKey(e), dt: _calPad(e.getHours()) + ':' + _calPad(e.getMinutes()),
    };
  }
  calQuickOpen(v, allDay, _calPointRect(jsEvent));
}
function calQuickOpen(v, allDay, rect) {
  // 적던 제목이 있으면 다른 칸을 눌러도 날짜만 바꾼다
  var prevName = _calEl('tlc-q-name');
  var keepName = prevName ? prevName.value : '';
  if (!prevName) _cal.qProject = null;
  _cal.qAllDay = !!allDay;
  // 종일은 제목 칸 위에 둔다 — 오른쪽 패널과 같은 순서 (2026-11-10)
  var html = '<div class="tlc-q-head">'
    +   '<label class="rp-allday"><input type="checkbox" id="tlc-q-allday" onchange="calQuickSetAllDay(this.checked)">All day</label>'
    +   '<button type="button" class="tlc-q-x" onclick="calQuickClose()" aria-label="Close">×</button>'
    + '</div>'
    + '<input class="field-input tlc-q-name" id="tlc-q-name" aria-label="Task name" autocomplete="off" value="' + _calEsc(keepName) + '"'
    +   ' oninput="this.style.outline=\'\'" onkeydown="if(event.key===\'Enter\'){event.preventDefault();calQuickSave();}">'
    + '<div class="tlc-q-row"><span class="tlc-q-lbl">Start</span>' + _calQDate('tlc-q-sd', v.sd) + _calQTime('tlc-q-st', v.st) + '</div>'
    + '<div class="tlc-q-row"><span class="tlc-q-lbl">Due</span>' + _calQDate('tlc-q-dd', v.dd) + _calQTime('tlc-q-dt', v.dt) + '</div>'
    + buildProjectDropdown('tlc-q-proj', _cal.qProject)
    + '<div class="tlc-q-foot">'
    +   '<button type="button" class="tlc-btn" onclick="calQuickMore()">More options</button>'
    +   '<button type="button" class="tlc-btn tlc-create" onclick="calQuickSave()">Save</button>'
    + '</div>';
  var el = _calPopShow(html, rect, 'tlc-quick');
  _projDDCallbacks['tlc-q-proj'] = function (sel) { _cal.qProject = sel; };
  calQuickSync();
  var nameEl = _calEl('tlc-q-name');
  if (nameEl) { try { nameEl.focus({ preventScroll: true }); } catch (e) { nameEl.focus(); } }
  return el;
}
function _calQDate(id, val) {
  return '<input class="field-input rp-dtinput" id="' + id + '" inputmode="numeric" maxlength="10" placeholder="YYYY-MM-DD" value="' + _calEsc(val) + '"'
    + ' oninput="nbDateMask(this);this.style.outline=\'\'" onfocus="try{this.select()}catch(e){}">';
}
function _calQTime(id, val) {
  return '<input class="field-input rp-dtinput rp-tminput" id="' + id + '" inputmode="numeric" aria-label="Time" value="' + _calEsc(val) + '"'
    + ' oninput="rpTmMask(this)" onblur="rpTmBlur(this)" onfocus="try{this.select()}catch(e){}">';
}
function calQuickSync() {
  var pop = document.querySelector('.tlc-pop.tlc-quick');
  if (!pop) return;
  pop.classList.toggle('is-allday', !!_cal.qAllDay);
  var check = _calEl('tlc-q-allday');
  if (check) check.checked = !!_cal.qAllDay;
}
// 시간 칸이 비어 있으면 9시~10시로 채운다. 오늘이면 다음 정시부터.
function calQuickSetAllDay(on) {
  _cal.qAllDay = !!on;
  var st = _calEl('tlc-q-st'), dt = _calEl('tlc-q-dt');
  if (!on && st && dt && !st.value && !dt.value) {
    var sd = _calEl('tlc-q-sd'), dd = _calEl('tlc-q-dd');
    var today = _calKey(new Date()), day = sd.value || today;
    var s = (day === today) ? new Date() : new Date(day + 'T09:00:00');
    if (day === today) { s.setMinutes(0, 0, 0); s.setHours(s.getHours() + 1); }
    var e = new Date(s.getTime() + 3600000);
    sd.value = _calKey(s);
    st.value = _calPad(s.getHours()) + ':' + _calPad(s.getMinutes());
    if (!dd.value || dd.value <= _calKey(e)) dd.value = _calKey(e);
    dt.value = _calPad(e.getHours()) + ':' + _calPad(e.getMinutes());
  }
  calQuickSync();
}
// 입력칸의 값을 읽어 저장할 모양으로 정리한다. 잘못됐으면 { bad:id } 를 돌려준다.
function _calQuickRead() {
  var val = function (id) { return ((_calEl(id) || {}).value || '').trim(); };
  var sd = val('tlc-q-sd'), dd = val('tlc-q-dd');
  if (sd && !nbDateValid(sd)) return { bad: 'tlc-q-sd' };
  if (dd && !nbDateValid(dd)) return { bad: 'tlc-q-dd' };
  var st = _cal.qAllDay ? null : rpTmParse(val('tlc-q-st'));
  var dt = _cal.qAllDay ? null : rpTmParse(val('tlc-q-dt'));
  return { sd: sd, st: st, dd: dd, dt: dt };
}
function _calQuickMark(id) {
  var el = _calEl(id);
  if (el) { el.style.outline = '2px solid var(--danger)'; el.focus(); }
}
function calQuickSave() {
  var nameEl = _calEl('tlc-q-name');
  var name = nameEl ? nameEl.value.trim() : '';
  if (!name) { _calQuickMark('tlc-q-name'); return; }
  var r = _calQuickRead();
  if (r.bad) { _calQuickMark(r.bad); return; }
  var doc = newTaskDoc({
    text: name,
    startDate: r.sd ? (r.sd + 'T' + (r.st || '09:00') + ':00') : null,
    startHasTime: !!(r.sd && r.st),
    dueDateTime: r.dd ? (r.dd + 'T' + (r.dt || '09:00') + ':00') : null,
    hasTime: !!(r.dd && r.dt),
    // _cal.qProject = 드롭다운의 link (Section 만, 또는 Section + Project)
    mdtAction: mdtLinkParts(_cal.qProject).mdtAction,
    mdtGoal: mdtLinkParts(_cal.qProject).mdtGoal,
    calBar: true,   // Week · Month 는 막대를 켠 Task 만 보인다 — 여기서 만든 것이 바로 사라지지 않게
  });
  tasks.push(doc);
  saveTasks();
  if (typeof updateCategoryCounts === 'function') updateCategoryCounts();
  calQuickClose(true);
  calRefresh();
}
function calQuickMore() {
  var nameEl = _calEl('tlc-q-name');
  var val = function (id) { return ((_calEl(id) || {}).value || '').trim(); };
  var opts = {
    allDay: _cal.qAllDay, name: nameEl ? nameEl.value.trim() : '', mdtLink: _cal.qProject, calBar: true,
    values: { sd: val('tlc-q-sd'), st: rpTmParse(val('tlc-q-st')) || '', dd: val('tlc-q-dd'), dt: rpTmParse(val('tlc-q-dt')) || '' },
  };
  calQuickClose(true);
  openNewTaskPanel(null, opts);
}
function calQuickClose(force) {
  calPopClose(force === true);
}
// 빠른 입력의 연도에 맞는 Project 만 고른다
function calQuickYears() {
  var val = function (id) { return ((_calEl(id) || {}).value || '').trim(); };
  return taskDateYears(val('tlc-q-sd'), val('tlc-q-dd'));
}

// ── 요약창 (Task · To Do) ──
function _calFmtWhen(iso, timed) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return CAL_DOW[d.getDay()] + ', ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] + ' ' + d.getDate()
    + (timed ? ' ' + _calPad(d.getHours()) + ':' + _calPad(d.getMinutes()) : '');
}
function _calItemWhen(p, found) {
  var o = found.obj;
  if (p.kind === 'step') return _calFmtWhen(o.dueDateTime, o.hasTime);
  var s = o.startDate ? _calFmtWhen(o.startDate, o.startHasTime) : '';
  var e = o.dueDateTime ? _calFmtWhen(o.dueDateTime, o.hasTime) : '';
  if (s && e) {
    if (s === e) return s;
    if (_calKey(new Date(o.startDate)) === _calKey(new Date(o.dueDateTime)) && o.hasTime) {
      var de = new Date(o.dueDateTime);
      return s + ' – ' + _calPad(de.getHours()) + ':' + _calPad(de.getMinutes());
    }
    return s + ' – ' + e;
  }
  return s || e;
}
function _calProjectLine(t) {
  var a = t.mdtAction;
  if (!a || !a.text) return '';
  var sec = '';
  try {
    var m = getMdt(parseInt(a.year, 10));
    var sg = m && (m.subGoals || []).find(function (x) { return x.id === a.sgId; });
    if (sg && sg.text) sec = sg.text + ' › ';
  } catch (e) {}
  return sec + a.text;
}
function calItemPop(p, anchor, hover) {
  var found = _calFindItem(p);
  if (!found) return;
  var t = found.task, o = found.obj, isStep = p.kind === 'step';
  var done = !!o.completed;
  var kindLabel = isStep ? 'To Do' : 'Task';
  var rows = '<div class="tlc-pop-row">' + _calEsc(_calItemWhen(p, found)) + '</div>';
  var de = !done ? null : isStep ? _calStepEnd(o) : { date: _calDoneDay(o), hasTime: false };
  if (de && de.date) rows = '<div class="tlc-pop-row">Done ' + _calEsc(_calFmtWhen(de.date.toISOString(), de.hasTime)) + '</div>'
    + (_calItemWhen(p, found) ? '<div class="tlc-pop-row tlc-pop-dim">Due ' + _calEsc(_calItemWhen(p, found)) + '</div>' : '');
  if (isStep && typeof stepSlotMin === 'function' && stepSlotMin(o)) rows += '<div class="tlc-pop-row tlc-pop-dim">Worked ' + _calEsc(fmtWorkMin(stepSlotMin(o))) + '</div>';
  var proj = _calProjectLine(t);
  if (proj) rows += '<div class="tlc-pop-row tlc-pop-dim">' + _calEsc(proj) + '</div>';
  if (isStep) rows += '<div class="tlc-pop-row tlc-pop-dim">' + _calEsc(_calCleanTitle(t.text)) + '</div>';
  if (!isStep && t.notes) rows += '<div class="tlc-pop-row tlc-pop-desc">' + _calEsc(String(t.notes).slice(0, 500)) + '</div>';
  if (!isStep && (o.steps || []).length) {
    var finished = o.steps.filter(function (s) { return s.completed; }).length;
    rows += '<div class="tlc-pop-row tlc-pop-dim">To Do ' + finished + '/' + o.steps.length + '</div>';
  }
  var ids = t.id + ',' + (isStep ? o.id : 'null');
  var html = '<div class="tlc-pop-title">' + _calMarkHtml(p.kind, p.color || calTaskColor(t), done)
    + '<span class="' + (done ? 'tlc-pop-done' : '') + '">' + _calEsc(_calCleanTitle(o.text)) + '</span></div>'
    + '<div class="tlc-pop-kind">' + kindLabel + (done ? ' · done' : '') + '</div>'
    + rows
    + '<div class="tlc-pop-actions">'
    +   '<button type="button" class="tlc-btn" onclick="calPopDone(' + ids + ')">' + (done ? 'Mark not done' : 'Mark done') + '</button>'
    +   '<button type="button" class="tlc-btn" onclick="calPopEdit(' + ids + ')">Edit</button>'
    +   '<button type="button" class="tlc-btn tlc-pop-del" onclick="calPopDelete(' + ids + ')">Delete</button>'
    + '</div>';
  _calPopShow(html, hover ? hover.rect : anchor.getBoundingClientRect(), hover ? 'tlc-hover' : '');
}
function calPopDone(taskId, stepId) {
  calPopClose(true);
  if (stepId !== null) { toggleStep(taskId, stepId); return; }
  toggleComplete(taskId);
}
function calPopEdit(taskId, stepId) {
  calPopClose(true);
  // To Do 는 상위 Task 창을 열고 그 To Do 의 세부를 펼친다 (layout.js tlOpenStep)
  if (stepId != null && typeof tlOpenStep === 'function') { tlOpenStep(taskId, stepId); return; }
  if (typeof tlOpenTask === 'function') { tlOpenTask(taskId); return; }
  calOpenEvent(taskId);
}
function calPopDelete(taskId, stepId) {
  if (!confirm(stepId === null ? 'Delete this item?' : 'Delete this to-do?')) return;
  calPopClose(true);
  if (stepId === null) deleteTaskLinked(taskId);
  else deleteStep(taskId, stepId);
}

// 만들기 — 보고 있는 날짜로 Start·Due 를 채운다. Due 가 없으면 달력에 안 보인다.
function calCreate() {
  calCloseMenus();
  var key = _calKey(_cal.date);
  if (typeof openNewTaskPanel === 'function') openNewTaskPanel(null, { date: key, due: key, calBar: true });
}
// 목록 보기: 이번 해 전체를 그리므로 오늘(또는 고른 날)로 맞춰 준다
function calScrollList() {
  var key = _cal.scrollTo;
  _cal.scrollTo = null;
  if (!key || !_cal.fc || _cal.fc.view.type.indexOf('list') !== 0) return;
  var root = _calEl('tlc-fc');
  var sc = root && root.querySelector('.fc-scroller');
  if (!sc) return;
  var rows = root.querySelectorAll('.fc-list-day[data-date]');
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].getAttribute('data-date') >= key) { sc.scrollTop = rows[i].offsetTop; return; }
  }
  if (rows.length) sc.scrollTop = sc.scrollHeight;
}

// ── 상단 도구 ──
function calToolsHtml() {
  return '<div class="tlc-tools">'
    + '<div class="tlc-group tlc-group-nav">'
    +   '<button type="button" class="tlc-btn tlc-create" onclick="calCreate()" aria-label="New"><span class="tlc-create-label">New</span></button>'
    +   '<button type="button" class="tlc-btn" onclick="calToday()">Today</button>'
    +   '<button type="button" class="tlc-btn tlc-icon" id="tlc-prev" onclick="calStep(-1)" aria-label="Previous">‹</button>'
    +   '<button type="button" class="tlc-btn tlc-icon" id="tlc-next" onclick="calStep(1)" aria-label="Next">›</button>'
    +   '<span class="tlc-menu-wrap">'
    +     '<button type="button" class="tlc-title" id="tlc-title" onclick="calToggleMenu(\'mini\')" aria-label="Pick a date"></button>'
    +     '<div class="tlc-menu" id="tlc-menu-mini" hidden></div>'
    +   '</span>'
    + '</div>'
    + '<div class="tlc-group tlc-group-side">'
    +   '<span class="tlc-gantt-tools" id="tlc-gantt-tools" hidden></span>'   // Gantt 탭의 검색·Section 필터 (gantt.js renderGanttTools)
    +   '<label class="tlc-search">'
    +     '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'
    +     '<input type="search" id="tlc-search" placeholder="Search" aria-label="Search" oninput="calSearchInput(this.value)">'
    +   '</label>'
    +   '<span class="tlc-menu-wrap" id="tlc-sect-wrap">'
    +     '<button type="button" class="tlc-btn" id="tlc-sect-btn" onclick="calToggleMenu(\'sect\')">Section ▾</button>'
    +     '<div class="tlc-menu tlc-menu-right" id="tlc-menu-sect" hidden></div>'
    +   '</span>'
    +   '<span class="tlc-menu-wrap" id="tlc-show-wrap">'
    +     '<button type="button" class="tlc-btn" id="tlc-show-btn" onclick="calToggleMenu(\'show\')">Filter</button>'
    +     '<div class="tlc-menu tlc-menu-right" id="tlc-menu-show" hidden></div>'
    +   '</span>'
    // WEEK 에만 — 보고 있는 주의 주간업무(금주 실적 · 차주 계획 · 회고)를 쓰는 창 (recap.js rcWeekOpen)
    +   (_cal.view === 'week' ? '<button type="button" class="tlc-btn tlc-report" id="tlc-report-btn" onclick="calWeekReport()">Weekly report</button>' : '')
    + '</div>'
    + '</div>';
}
// 주 제목 — 하루를 다음 날 07:00 까지 그려서(slotMaxTime) FullCalendar 제목은 끝 날짜가 하루 더 나온다(7일 – 14일)
function _calWeekTitle(s) {
  var e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6);
  var y = s.getFullYear() !== e.getFullYear(), m = y || s.getMonth() !== e.getMonth();
  // 폰은 자리가 좁아 올해면 연도를 뺀다
  var yr = (_calProfile() === 'mobile' && !y && s.getFullYear() === new Date().getFullYear()) ? '' : ', ' + e.getFullYear();
  var MO = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return MO[s.getMonth()] + ' ' + s.getDate() + ' – '
    + (m ? MO[e.getMonth()] + ' ' : '') + e.getDate() + (y ? ', ' + e.getFullYear() : yr);
}
function calSyncTools() {
  var title = _calEl('tlc-title');
  if (title) {
    var text;
    if (_cal.query) text = 'Search results';
    else if (_cal.view === 'year') text = String(calYearShown());
    else if (_cal.view === 'list') text = appPeriodLabel();
    else if (_cal.view === 'gantt') text = ['January','February','March','April','May','June','July','August','September','October','November','December'][_cal.date.getMonth()] + ' ' + _cal.date.getFullYear();
    else if (_cal.view === 'week' && _cal.fc) text = _calWeekTitle(_cal.fc.view.currentStart);
    else if (_cal.fc && _cal.view === 'month') {
      // 2026-12-14: 폰은 자리가 좁아 'Dec 2026' (PC 는 'December 2026')
      var md = _cal.fc.getDate();
      text = (_calProfile() === 'mobile' ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'] : ['January','February','March','April','May','June','July','August','September','October','November','December'])[md.getMonth()] + ' ' + md.getFullYear();
    }
    else text = _cal.fc ? _cal.fc.view.title : '';
    title.textContent = text + ' ▾';
  }
  // 뭔가 숨겨 두었으면 버튼에 표시한다 — 안 보이는 이유를 찾아 헤매지 않게
  var showBtn = _calEl('tlc-show-btn');
  if (showBtn) {
    var sh = calShow();
    showBtn.classList.toggle('is-filtering', calFilterActive() || !sh.task || !sh.todo || !sh.done);
  }
  var secBtn = _calEl('tlc-sect-btn');
  if (secBtn) {
    var f0 = calFilter(), hidN = Object.keys(f0.s).length;
    secBtn.classList.toggle('is-filtering', calFilterActive());
    // 숨긴 것이 있으면 보이는 개수를 적는다 — 'Section 3/8'
    var lst = calFilterActive() ? calSecList() : [];
    var onN = lst.filter(function (s) { return calSecState(s.name, f0) !== 'off'; }).length;
    secBtn.textContent = (lst.length && hidN ? 'Section ' + onN + '/' + lst.length : 'Section') + ' ▾';
  }
  // Gantt 탭은 자기 검색·Section 필터를 쓴다. 달력의 검색칸·표시 메뉴는 Gantt 에 걸리지 않으므로 감춘다.
  var inGantt = _cal.view === 'gantt';
  var gTools = _calEl('tlc-gantt-tools'), sWrap = _calEl('tlc-show-wrap'), sBox = document.querySelector('.tlc-search');
  var secWrap = _calEl('tlc-sect-wrap');
  if (gTools) gTools.hidden = !inGantt;
  if (sWrap) sWrap.hidden = inGantt;
  if (secWrap) secWrap.hidden = inGantt;
  if (sBox) sBox.hidden = inGantt;
  // 연도 보기는 표시 기간 밖으로 나가지 않는다
  var inYear = !_cal.query && _cal.view === 'year';
  var prev = _calEl('tlc-prev'), next = _calEl('tlc-next');
  if (prev) prev.disabled = inYear && calYearStep(-1) === null;
  if (next) next.disabled = inYear && calYearStep(1) === null;
  // 아직 오지 않은 주의 주간업무는 쓰지 않는다(Weekly Tracker 와 같다)
  var rep = _calEl('tlc-report-btn');
  if (rep) {
    var ahead = typeof getWeekKey === 'function' && calReportWeekKey() > getWeekKey();
    rep.disabled = ahead;
    rep.title = ahead ? 'This week has not started yet' : 'Write the weekly report';
  }
}
// WEEK 가 보여 주는 주의 주차 키. 일요일에 시작하는 달력이면 그 주의 수요일이 든 주(월 ~ 일)로 본다
function calReportWeekKey() {
  var s = (_cal.fc && _cal.fc.view && _cal.fc.view.type === 'timeGridWeek') ? _cal.fc.view.currentStart : _cal.date;
  return getWeekKey(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 3));
}
function calWeekReport() {
  calCloseMenus();
  if (typeof rcWeekOpen === 'function' && typeof getWeekKey === 'function') rcWeekOpen(calReportWeekKey());
}
function calSetView(id) {
  calCloseMenus();
  _calClearSearch();
  if (_calGoPage(id)) return;
  calRefresh();
}
function calStep(dir) {
  calCloseMenus();
  _calClearSearch();
  if (_cal.view === 'gantt') {
    // Gantt 는 한 달씩 본다
    _cal.date = new Date(_cal.date.getFullYear(), _cal.date.getMonth() + dir, 1);
    calRefresh();
    return;
  }
  if (_cal.view === 'year') {
    var nextYear = calYearStep(dir);
    if (nextYear === null) return;
    _cal.date = new Date(nextYear, _cal.date.getMonth(), 1);
    calRefresh();
    return;
  }
  if (_cal.view === 'list') {
    // 목록은 표시 기간 전체를 한 번에 그린다 → 화살표는 앞뒤 달로 스크롤한다
    var target = new Date(_cal.date.getFullYear(), _cal.date.getMonth() + dir, 1);
    var bounds = calPeriodBounds();
    if (target >= bounds.end || new Date(target.getFullYear(), target.getMonth() + 1, 1) <= bounds.start) return;
    _cal.date = target;
    _cal.scrollTo = _calKey(target);
    calScrollList();
    return;
  }
  var fc = calEnsureFc();
  if (!fc) return;
  calSyncBody();
  if (dir < 0) fc.prev(); else fc.next();
}
function calToday() {
  calCloseMenus();
  _calClearSearch();
  _cal.date = new Date();
  if (_cal.view === 'list') _cal.scrollTo = _calKey(_cal.date);
  if (_cal.fc) _cal.fc.gotoDate(_cal.date);
  calRefresh();
}
function calGoDate(key, view) {
  calCloseMenus();
  _calClearSearch();
  var p = key.split('-');
  _cal.date = new Date(+p[0], +p[1] - 1, +p[2]);
  if (view && _calGoPage(view)) return;
  if (_cal.fc) _cal.fc.gotoDate(_cal.date);
  calRefresh();
}

// ── 날짜 칸 (미니 달력 · 연도 보기 공용) ──
function calMonthGridHtml(y, m, opts) {
  var todayKey = _calKey(new Date());
  var lead = (typeof weekLeadOffset === 'function') ? weekLeadOffset(new Date(y, m, 1).getDay()) : new Date(y, m, 1).getDay();
  var days = new Date(y, m + 1, 0).getDate();
  var heads = ((typeof weekDayOrder === 'function') ? weekDayOrder() : CAL_DOW).map(function (d) {
    return '<span class="tlc-mg-dow">' + d + '</span>';
  }).join('');
  var cells = '';
  for (var i = 0; i < lead; i++) cells += '<span></span>';
  for (var d = 1; d <= days; d++) {
    var key = y + '-' + _calPad(m + 1) + '-' + _calPad(d);
    var n = opts.counts ? (opts.counts[key] || 0) : 0;
    var lvl = n >= 6 ? 3 : n >= 3 ? 2 : n >= 1 ? 1 : 0;
    cells += '<button type="button" class="tlc-mg-d' + (lvl ? ' lvl-' + lvl : '')
      + (key === todayKey ? ' is-now' : '') + (key === opts.selected ? ' is-sel' : '') + '"'
      + (n ? ' title="' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m] + ' ' + d + ' · ' + n + '"' : '')
      + ' onclick="' + opts.onclick + '(\'' + key + '\')">' + d + '</button>';
  }
  return '<div class="tlc-mg">' + heads + cells + '</div>';
}

// ── 상단 메뉴: 미니 달력 / 표시 ──
function calCloseMenus() {
  _cal.menu = null;
  ['mini', 'show', 'sect'].forEach(function (k) { var el = _calEl('tlc-menu-' + k); if (el) el.hidden = true; });
}
function calToggleMenu(name) {
  var was = _cal.menu;
  calCloseMenus();
  if (was === name) return;
  _cal.menu = name;
  var el = _calEl('tlc-menu-' + name);
  if (el) el.hidden = false;
  if (name === 'mini') { _cal.miniY = _cal.date.getFullYear(); _cal.miniM = _cal.date.getMonth(); calRenderMini(); }
  else if (name === 'sect') calRenderSecMenu();
  else calRenderShowMenu();
}
function calRenderMini() {
  var el = _calEl('tlc-menu-mini');
  if (!el) return;
  el.innerHTML = '<div class="tlc-mini-head">'
    + '<button type="button" class="tlc-btn tlc-icon" onclick="calMiniStep(-1)" aria-label="Previous month">‹</button>'
    + '<span>' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][_cal.miniM] + ' ' + _cal.miniY + '</span>'
    + '<button type="button" class="tlc-btn tlc-icon" onclick="calMiniStep(1)" aria-label="Next month">›</button>'
    + '</div>' + calMonthGridHtml(_cal.miniY, _cal.miniM, { selected: _calKey(_cal.date), onclick: 'calMiniPick' });
}
function calMiniStep(dir) {
  var d = new Date(_cal.miniY, _cal.miniM + dir, 1);
  _cal.miniY = d.getFullYear();
  _cal.miniM = d.getMonth();
  calRenderMini();
}
function calMiniPick(key) { calGoDate(key, null); }
function calRenderShowMenu() {
  var el = _calEl('tlc-menu-show');
  if (!el) return;
  var show = calShow();
  function row(checked, onchange, mark, label) {
    return '<label class="tlc-check"><input type="checkbox"' + (checked ? ' checked' : '') + ' onchange="' + onchange + '">' + mark + '<span>' + label + '</span></label>';
  }
  var keepScroll = el.scrollTop;   // 체크할 때마다 다시 그리므로 보던 자리를 지킨다
  el.innerHTML = '<div class="tlc-menu-h">TaskLog</div>'
    + row(show.task, 'calSetShow(\'task\',this.checked)', _calBarMark('var(--text-2)'), 'Task')
    + row(show.todo, 'calSetShow(\'todo\',this.checked)', _calMarkHtml('step', 'var(--text-2)', false), 'To Do')
    + row(show.done, 'calSetShow(\'done\',this.checked)', _calMarkHtml('step', 'var(--text-2)', true), 'Done items')
    + row(show.plan, 'calSetShow(\'plan\',this.checked)', _calMarkHtml('plan', 'var(--text-2)', false), 'Mandalart plans')
    + '<div class="tlc-menu-h tlc-f-head"><span>Section · Project</span>'
    +   (calFilterActive() ? '<button type="button" class="tlc-f-reset" onclick="calFilterReset()">Show all</button>' : '')
    + '</div>' + calFilterHtml();
  el.querySelectorAll('input[data-mixed]').forEach(function (i) { i.indeterminate = true; });
  el.scrollTop = keepScroll;
}

// ── 연도 보기 ──
function calYearCounts(year) {
  var show = calShow(), counts = {};
  function add(d) {
    var k = _calKey(d);
    if (appPeriodHit([k, k])) counts[k] = (counts[k] || 0) + 1;
  }
  calCollectItems().forEach(function (it) {
    if (!calItemVisible(it, show)) return;
    if (it.anchor !== 'bar') { if (it.date.getFullYear() === year) add(it.date); return; }
    // 막대는 걸친 날마다 센다 (구글 일정과 같다)
    var day = new Date(it.date);
    for (var n = 0; day < it.end && n < 366; n++) {
      if (day.getFullYear() === year) add(day);
      day.setDate(day.getDate() + 1);
    }
  });
  return counts;
}
function calRenderYear() {
  var el = _calEl('tlc-year');
  if (!el) return;
  var y = calYearShown();
  var counts = calYearCounts(y), html = '';
  for (var m = 0; m < 12; m++) {
    html += '<section class="tlc-ymonth">'
      + '<button type="button" class="tlc-ymonth-t" onclick="calGoDate(\'' + y + '-' + _calPad(m + 1) + '-01\',\'month\')">' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m] + '</button>'
      + calMonthGridHtml(y, m, { counts: counts, onclick: 'calYearPick' })
      + '</section>';
  }
  el.innerHTML = '<div class="tlc-year-grid">' + html + '</div>';
  calYearFit();
}
function calYearPick(key) { calGoDate(key, 'week'); }

// ── 연도 보기를 화면에 맞춘다 (2026-11-11, 사용자 요청: 아래 여백이 너무 많다) ──
//  예전에는 달 하나를 190px 이상 폭으로 늘어놓고 날짜 칸을 정사각형으로 두어서,
//  넓고 낮은 화면이면 아래가 텅 비고, 좁고 높은 화면이면 스크롤이 생겼다.
//  지금은 12달을 몇 열로 놓을지 1~6열을 모두 재 보고, 날짜 칸이 가장 커지는 배치를 고른 뒤
//  그 배치로 높이까지 꽉 채운다(칸은 정사각형이 아니어도 된다).
//  칸이 CAL_YEAR_MIN 보다 작아질 만큼 화면이 낮으면 예전처럼 스크롤로 둔다.
var CAL_YEAR_MIN = 15;
function calYearFit() {
  var el = _calEl('tlc-year');
  if (!el || el.hidden) return;
  var grid = el.querySelector('.tlc-year-grid');
  if (!grid) return;
  if (_calYearRO) _calYearRO.observe(el);   // 같은 칸을 여러 번 걸어도 한 번으로 친다
  grid.classList.remove('is-fit');
  grid.style.gridTemplateColumns = grid.style.gridTemplateRows = '';
  var W = el.clientWidth, H = el.clientHeight;
  if (W < 120 || H < 120) return;
  var title = grid.querySelector('.tlc-ymonth-t'), dow = grid.querySelector('.tlc-mg-dow');
  var titleH = title ? title.offsetHeight + (parseFloat(getComputedStyle(title).marginBottom) || 0) : 26;
  var dowH = dow ? dow.offsetHeight : 14;
  var GX = 22, GY = 16, CG = 2;           // 달 사이 · 날짜 칸 사이 간격 (theme.css 의 is-fit 값과 같다)
  var best = null;
  for (var cols = 1; cols <= 6; cols++) {
    var rows = Math.ceil(12 / cols);
    var mw = (W - GX * (cols - 1)) / cols, mh = (H - GY * (rows - 1)) / rows;
    var cw = (mw - CG * 6) / 7, ch = (mh - titleH - dowH - CG * 6) / 6;
    var s = Math.min(cw, ch);
    // 같은 크기면 마지막 줄이 꽉 차는 배치(12 의 약수)를 고른다
    var score = s + (12 % cols === 0 ? 0.5 : 0);
    if (!best || score > best.score) best = { cols: cols, rows: rows, s: s, score: score };
  }
  if (!best || best.s < CAL_YEAR_MIN) return;   // 너무 낮다 — 스크롤로 둔다
  grid.classList.add('is-fit');
  grid.style.gridTemplateColumns = 'repeat(' + best.cols + ', minmax(0, 1fr))';
  grid.style.gridTemplateRows = 'repeat(' + best.rows + ', minmax(0, 1fr))';
  // 날짜 글자는 칸 크기를 따라간다 (10 ~ 15px)
  grid.style.setProperty('--tlc-yfs', Math.max(10, Math.min(15, best.s * 0.42)).toFixed(1) + 'px');
}
// 창·본문 크기가 바뀌면 다시 맞춘다 (ResizeObserver 만 믿지 않고 window resize 도 듣는다)
var _calYearFitT = null;
function _calYearFitLater() { if (_calYearFitT) clearTimeout(_calYearFitT); _calYearFitT = setTimeout(calYearFit, 80); }
var _calYearRO = (typeof ResizeObserver === 'function') ? new ResizeObserver(_calYearFitLater) : null;
window.addEventListener('resize', _calYearFitLater);

// ── 검색 ──
function calSearchInput(v) {
  if (_cal.queryTimer) clearTimeout(_cal.queryTimer);
  _cal.queryTimer = setTimeout(function () {
    _cal.query = String(v || '').trim();
    if (!_cal.query) _cal.queryAll = false;
    calRefresh();
  }, 150);
}
function calSearchToggleAll() {
  _cal.queryAll = !_cal.queryAll;
  calRefresh();
}
function _calClearSearch() {
  if (_cal.queryTimer) { clearTimeout(_cal.queryTimer); _cal.queryTimer = null; }
  _cal.query = '';
  _cal.queryAll = false;
  var s = _calEl('tlc-search');
  if (s) s.value = '';
}
function calRenderResults() {
  var el = _calEl('tlc-results');
  if (!el) return;
  var q = _cal.query.toLowerCase();
  // 검색은 숨겨 둔 완료 항목까지 찾는다 — '그거 언제 했더라' 를 찾으려고 쓰는 것이다
  var rows = calCollectItems().filter(function (it) { return it.title.toLowerCase().indexOf(q) >= 0; });
  // 표시 기간 안만 보여 주고, 밖에 더 있으면 그 수를 알려 넓힐 수 있게 한다
  var inside = rows.filter(function (r) { return _calInPeriod(r.date, _calItemEnd(r)); });
  var outside = rows.length - inside.length;
  if (!_cal.queryAll) rows = inside;
  var outsideNote = outside
    ? ('<button type="button" class="tlc-res-more" onclick="calSearchToggleAll()">'
        + (_cal.queryAll ? 'Only ' + _calEsc(appPeriodLabel()) : outside + ' more outside ' + _calEsc(appPeriodLabel())) + '</button>')
    : '';
  rows.sort(function (a, b) { return a.date - b.date; });
  var total = rows.length;
  if (total > CAL_RESULT_MAX) {
    // 넘치면 오늘에서 가까운 것부터 남긴다
    var now = Date.now();
    rows = rows.slice().sort(function (a, b) { return Math.abs(a.date - now) - Math.abs(b.date - now); })
      .slice(0, CAL_RESULT_MAX).sort(function (a, b) { return a.date - b.date; });
  }
  _cal.results = rows;
  if (!rows.length) {
    el.innerHTML = '<div class="tlc-empty">' + (outsideNote || '') + '</div>';
    return;
  }
  var todayKey = _calKey(new Date()), lastKey = '', html = '';
  html += '<div class="tlc-res-sum">' + total + (total > CAL_RESULT_MAX ? ' · showing the ' + CAL_RESULT_MAX + ' nearest to today' : '') + outsideNote + '</div>';
  rows.forEach(function (r, i) {
    var key = _calKey(r.date);
    if (key !== lastKey) {
      html += '<div class="tlc-res-day" data-date="' + key + '">' + CAL_DOW[r.date.getDay()] + ', ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][r.date.getMonth()] + ' ' + r.date.getDate() + ', ' + r.date.getFullYear() + '</div>';
      lastKey = key;
    }
    var time = r.hasTime ? (_calPad(r.date.getHours()) + ':' + _calPad(r.date.getMinutes())) : 'All day';
    html += '<button type="button" class="tlc-res' + (r.done ? ' tlc-is-done' : '') + '" onclick="calResultClick(' + i + ',this)">'
      + '<span class="tlc-res-time">' + time + '</span>'
      + (r.kind === 'task' ? _calBarMark(r.color) : _calMarkHtml(r.kind, r.color, r.checked))
      + '<span class="tlc-tt">' + _calEsc(r.title) + '</span>'
      + (r.parent ? '<span class="tlc-res-parent">' + _calEsc(r.parent) + '</span>' : '')
      + '</button>';
  });
  el.innerHTML = html;
  var days = el.querySelectorAll('.tlc-res-day');
  for (var d = 0; d < days.length; d++) {
    if (days[d].getAttribute('data-date') >= todayKey) { el.scrollTop = days[d].offsetTop - el.offsetTop; break; }
  }
}
function calResultClick(i, btn) {
  var r = _cal.results[i];
  if (!r) return;
  calItemPop({ kind: r.kind, taskId: r.taskId, stepId: r.stepId, color: r.color }, btn);
}

// ── 떠 있는 창 (요약 · 빠른 입력) ──
//  force 가 아니면 빠른 입력에 적던 제목이 있을 때 닫지 않는다 — 바깥을 잘못 눌러 날아가면 안 된다.
function calPopClose(force) {
  var name = _calEl('tlc-q-name');
  if (!force && name && name.value.trim()) return;
  document.querySelectorAll('.tlc-pop').forEach(function (el) { el.remove(); });
  if (_cal.fc) { try { _cal.fc.unselect(); } catch (e) {} }
}
function _calPopShow(html, rect, cls) {
  var old = document.querySelector('.tlc-pop');
  if (old) old.remove();
  var el = document.createElement('div');
  el.className = 'tlc-pop' + (cls ? ' ' + cls : '');
  el.innerHTML = html;
  document.body.appendChild(el);
  _cal.popAt = Date.now();
  var w = el.offsetWidth, h = el.offsetHeight, x, y;
  if (rect.place === 'side') {
    // Week 의 마우스 요약창 — 블록 옆(오른쪽, 모자라면 왼쪽). 커서가 요약창으로 옮겨 갈 수 있게 붙여 둔다
    x = rect.right + 6;
    if (x + w > Math.min(window.innerWidth - 8, rect.maxRight || Infinity)) x = rect.left - w - 6;
    if (x < 8) x = Math.max(8, Math.min(window.innerWidth - w - 8, rect.left));
    y = Math.max(8, Math.min(window.innerHeight - h - 8, rect.top));
  } else if (window.innerWidth <= 768 && !rect.place) {
    // 폰: 누른 자리 옆에 띄우면 자판에 가려진다 → 화면 위쪽 가운데
    x = (window.innerWidth - w) / 2;
    y = Math.max(8, Math.min(window.innerHeight - h - 8, Math.round(window.innerHeight * 0.08)));
  } else {
    x = Math.max(8, Math.min(window.innerWidth - w - 8, rect.left));
    y = rect.bottom + 6;
    if (y + h > window.innerHeight - 8) y = Math.max(8, rect.top - h - 6);
  }
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  return el;
}

// ── Gantt 탭 — 보고 있는 날짜의 달을 gantt.js 로 그린다 ──
function calRenderGantt() {
  if (typeof renderGanttView !== 'function') return;
  ganttYear = _cal.date.getFullYear();
  ganttMonth = _cal.date.getMonth();
  renderGanttView();
}

// ── 본문 전환 ──
function calSyncBody() {
  var fcEl = _calEl('tlc-fc'), yearEl = _calEl('tlc-year'), resEl = _calEl('tlc-results'), ganttEl = _calEl('tlc-gantt');
  if (!fcEl || !yearEl || !resEl || !ganttEl) return;
  var mode = _cal.query ? 'search' : (_cal.view === 'year' ? 'year' : _cal.view === 'gantt' ? 'gantt' : 'fc');
  fcEl.hidden = mode !== 'fc';
  yearEl.hidden = mode !== 'year';
  resEl.hidden = mode !== 'search';
  ganttEl.hidden = mode !== 'gantt';
  // Gantt 를 떠나면 열어 둔 검색·필터 창을 닫는다 (다시 오면 닫힌 채로 시작)
  if (mode !== 'gantt' && typeof _ganttSearchOpen !== 'undefined') _ganttSearchOpen = false;
  // 표시 기간이 바뀌면 목록 범위가 달라지므로 인스턴스를 다시 만든다
  var sig = JSON.stringify(appPeriod());
  if (_cal.fc && _cal.periodSig !== sig) {
    try { _cal.fc.destroy(); } catch (e) {}
    _cal.fc = null;
    if (_cal.view === 'list') _cal.scrollTo = _calKey(new Date());
  }
  _cal.periodSig = sig;
  if (mode === 'fc') {
    var had = !!_cal.fc;
    var fc = calEnsureFc();
    if (fc) {
      var want = _calViewDef(_cal.view).fc;
      if (fc.getOption('firstDay') !== _calFirstDay()) fc.setOption('firstDay', _calFirstDay());
      if (had) {
        fc.updateSize();
        if (fc.view.type !== want) fc.changeView(want, _cal.date);
        // ⚠️ changeView 만으로는 다시 읽지 않는다. 연도 보기·검색 중에 저장한 항목이 안 보인다
        fc.refetchEvents();
      }
    }
  } else if (mode === 'year') {
    calRenderYear();
  } else if (mode === 'gantt') {
    calRenderGantt();
  } else {
    calRenderResults();
  }
  calSyncTools();
}
// 저장·원격 반영 뒤에 부른다. 인스턴스를 다시 만들지 않으므로 보던 날짜·스크롤이 그대로다.
function calRefresh() {
  if (!_calEl('tlc-body')) return;
  calSyncBody();
  if (_cal.menu === 'show') calRenderShowMenu();
}
// 폰: 좌우로 밀어 앞뒤 기간으로. 목록은 한 줄로 이어지므로 밀 일이 없다.
//  Gantt 는 폰에서 날짜 칸을 가로로 스크롤하므로(mobile.css 9번) 밀기를 듣지 않는다.
//  항목을 끌려면 길게 눌러야 하므로 빠르게 미는 것과 겹치지 않는다.
function calWatchSwipe() {
  var body = _calEl('tlc-body');
  if (!body) return;
  var sx = null, sy = 0, st = 0;
  body.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) { sx = null; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
  }, { passive: true });
  body.addEventListener('touchend', function (e) {
    if (sx === null) return;
    var c = e.changedTouches[0], dx = c.clientX - sx, dy = c.clientY - sy, fromEdge = sx < 24 || sx > window.innerWidth - 24, quick = Date.now() - st < 600;
    sx = null;
    if (window.innerWidth > 768 || fromEdge || !quick || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
    if (_cal.view === 'list' || _cal.view === 'gantt' || _cal.query || _cal.menu || document.querySelector('.tlc-pop, .fc-event-dragging')) return;
    calStep(dx < 0 ? 1 : -1);
  }, { passive: true });
}
function calWatchSize() {
  var body = _calEl('tlc-body');
  if (!body || typeof ResizeObserver !== 'function') return;
  var t = null, lastW = 0, lastH = 0;
  _cal.ro = new ResizeObserver(function () {
    if (body.clientWidth === lastW && body.clientHeight === lastH) return;
    lastW = body.clientWidth; lastH = body.clientHeight;
    if (t) clearTimeout(t);
    t = setTimeout(function () {
      var el = _calEl('tlc-fc');              // 그사이 다른 메뉴로 옮겼으면 없다
      if (_cal.fc && el && !el.hidden) { _cal.fc.updateSize(); calFitSlots(); }
    }, 60);
  });
  _cal.ro.observe(body);
}

// ── 메인 렌더 — 메뉴 셋(script.js MENU_RENDERERS)이 보기만 다르게 부른다 ──
function renderWeekView()     { calRenderPage('week'); }
function renderCalendarView() { calRenderPage('month'); }
function renderGanttPage()    { calRenderPage('gantt'); }
function calRenderPage(view) {
  var content = _calEl('page-content');
  if (!content) return;
  // 같은 페이지가 이미 있으면(저장 · 원격 반영 뒤) 다시 만들지 않는다 — 보던 날짜 · 스크롤이 그대로다
  if (_calEl('tlc-body') && _cal.view === view) { calRefresh(); return; }

  calDestroyFc();
  calPopClose(true);
  _cal.menu = null;
  if (_cal.view !== view) _calClearSearch();   // 다른 페이지에서 찾던 검색어를 물려받지 않는다
  _cal.view = view;
  content.innerHTML = '<div class="tlc-page">' + calToolsHtml()
    + '<div class="tlc-body" id="tlc-body">'
    +   '<div class="tlc-fc" id="tlc-fc"></div>'
    +   '<div class="tlc-year" id="tlc-year" hidden></div>'
    +   '<div class="tlc-results" id="tlc-results" hidden></div>'
    +   '<div class="tlc-gantt" id="tlc-gantt" hidden></div>'
    + '</div></div>';
  var search = _calEl('tlc-search');
  if (search) search.value = _cal.query;
  calWatchSize();
  calWatchSwipe();
  calSyncBody();
}

// 상단 메뉴·요약 창은 바깥을 누르면 닫는다
document.addEventListener('mousedown', function (e) {
  if (!e.target || !e.target.closest) return;
  // 터치는 탭이 끝나고 나서 가짜 mousedown 이 한 번 더 온다. 방금 연 창을 그것으로 닫지 않는다.
  if (!e.target.closest('.tlc-pop') && Date.now() - (_cal.popAt || 0) > 500) calPopClose();
  if (_cal.menu && !e.target.closest('.tlc-menu-wrap')) { calCloseMenus(); _cal.menuClosedAt = Date.now(); }
});
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  calPopClose(true);      // Esc 는 분명한 취소다 — 적던 제목이 있어도 닫는다
  if (_cal.menu) calCloseMenus();
});

// ── 단축키 (구글 캘린더와 같은 글자) ──
//  ⚠️ e.key 가 아니라 e.code 로 본다. 한글 입력 상태에서는 e.key 가 'ㅇ' 이나 'Process' 로 와서 아무것도 안 눌린다.
var CAL_KEYS = {
  KeyW: function () { calSetView('week'); }, KeyM: function () { calSetView('month'); }, KeyG: function () { calSetView('gantt'); },
  KeyT: function () { calToday(); }, KeyJ: function () { calStep(1); }, KeyN: function () { calStep(1); },
  KeyK: function () { calStep(-1); }, KeyP: function () { calStep(-1); }, KeyC: function () { calCreate(); },
};
var CAL_KEY_HELP = [['T', 'Today'], ['W · M · G', 'Week · Calendar · Gantt'], ['J · N', 'Next'], ['K · P', 'Previous'], ['C', 'New'], ['/', 'Search'], ['?', 'Shortcuts'], ['Esc', 'Close']];
function calKeyHelp() {
  var html = '<div class="tlc-pop-title"><span>Shortcuts</span></div>'
    + CAL_KEY_HELP.map(function (k) { return '<div class="tlc-key-row"><span class="tlc-key">' + k[0] + '</span><span>' + k[1] + '</span></div>'; }).join('');
  var x = window.innerWidth / 2 - 130;
  _calPopShow(html, { left: x, right: x, top: 90, bottom: 90 });
}
document.addEventListener('keydown', function (e) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || !_calEl('tlc-body')) return;
  var t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  // 다른 창이 떠 있으면 그 창이 먼저다
  if (document.getElementById('settings-overlay')) return;
  var panel = document.getElementById('right-panel');
  if (panel && panel.classList.contains('open')) return;
  if (e.code === 'Slash' || e.key === '/' || e.key === '?') {
    e.preventDefault();
    if (e.shiftKey || e.key === '?') { calKeyHelp(); return; }
    // Gantt 탭은 달력 검색칸을 감추고 자기 검색 창을 쓴다
    if (_cal.view === 'gantt' && typeof ganttToggleSearch === 'function') { if (!_ganttSearchOpen) ganttToggleSearch(); return; }
    var box = _calEl('tlc-search');
    if (box) box.focus();
    return;
  }
  var fn = e.shiftKey ? null : CAL_KEYS[e.code];
  if (!fn) return;
  e.preventDefault();
  calPopClose(true);
  fn();
});
