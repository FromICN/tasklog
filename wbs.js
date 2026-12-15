// ============================================
//  🗂 WBS 트리 뷰 (Work Breakdown Structure)
// ============================================

var _wbsOpen = {};

// 현재 연도(전역 연도 동기화 — 다른 페이지와 항상 연결)
function wbsYearVal() {
  return (typeof appGetYear === 'function') ? appGetYear() : new Date().getFullYear();
}

// ── 검색 (대상: Task 및 To Do 텍스트) ──
var _wbsSearch = '';

function wbsSetSearch(val) {
  _wbsSearch = (val || '').trim();
  wbsRefreshTree();
}

function wbsMatchesSearch(task) {
  if (!_wbsSearch) return true;
  var q = _wbsSearch.toLowerCase();
  if ((task.text || '').toLowerCase().indexOf(q) !== -1) return true;
  return (task.steps || []).some(function(s){ return (s.text || '').toLowerCase().indexOf(q) !== -1; });
}

function renderWbsView() {
  if (typeof appSyncVars === 'function') appSyncVars();
  if (typeof loadLifeWheel === 'function') loadLifeWheel();
  renderWbsTitleYear();
  var content = document.getElementById('page-content');
  if (!content) return;
  content.innerHTML = '<div class="wbs-page-wrap">'
    + '<div class="wbs-wrap" id="wbs-root">' + buildWbsTree() + '</div>'
    + '</div>';
  wbsAttachColResize();
  wbsFitCols();
  wbsCfSync();   // 글자 필터 창이 열려 있으면 건수 · 자리를 맞춘다
}

// ── Task · To Do 창이 열려도 Section(트리) 칸 폭은 그대로 두고, 오른쪽 칸들을 줄인다 (2026-11-27 사용자 요청) ──
//  창이 닫혀 있을 때 머리글 Section 칸 폭을 기억해 두고(_wbsLabBase), 창이 열려 본문이 좁아지면
//  오른쪽 칸 폭에 곱하는 비율(--wbs-cs, theme.css)을 줄여 Section 칸이 그 폭을 지키게 한다. 35% 밑으로는 줄이지 않는다.
//  폰은 창이 전체 화면이라 하지 않는다.
var _wbsLabBase = null;
function wbsPanesOpen() {
  var rp = document.getElementById('right-panel');
  return window.innerWidth > 768 && !!(rp && rp.classList.contains('open'));
}
//  칸을 많이 켜면 Section 칸이 글자 한두 개 폭까지 눌렸다 — 트리 전체에 최소 폭(칸 합 + Section 320px)을 주고,
//  화면보다 넓으면 옆으로 밀리게 한다.
var WBS_LABEL_MIN = 320;
// ── Section 칸 폭을 손으로 정하기 (2026-11-27 사용자 요청) ──
//  머리글 Section 칸 오른쪽 경계를 끌면 그 폭으로 고정한다(이 기기 전용 'wbsSecW'). 두 번 누르면 예전처럼 남는 폭을 모두 쓴다.
//  고정하면 트리 폭 = Section + 오른쪽 칸 합 — 화면보다 좁으면 오른쪽이 비고, 넓으면 옆으로 밀린다.
//  창이 열리면 Section 은 그 폭 그대로, 오른쪽 칸이 35% 까지 준다(아래 wbsFitCols). 폰은 쓰지 않는다(손가락 끌기 없음).
var WBS_SEC_KEY = 'wbsSecW', WBS_SEC_MIN = 160;
var _wbsSecDrag = null;   // 끄는 동안의 폭
function wbsSecW() {
  if (window.innerWidth <= 768) return null;
  if (_wbsSecDrag != null) return _wbsSecDrag;
  var v = parseInt(localStorage.getItem(WBS_SEC_KEY), 10);
  return v >= WBS_SEC_MIN ? v : null;
}
function wbsAttachSecResize() {
  var root = document.getElementById('wbs-root');
  var head = root ? root.querySelector('.wbs-header-row .wbs-head-label') : null;
  if (!head || head.querySelector('.cr-handle')) return;
  var h = document.createElement('div');
  h.className = 'cr-handle wbs-sec-handle';
  h.title = 'Drag to resize · double-click to reset';
  head.appendChild(h);
  h.addEventListener('click', function (e) { e.stopPropagation(); });
  h.addEventListener('dblclick', function (e) {
    e.preventDefault(); e.stopPropagation();
    try { localStorage.removeItem(WBS_SEC_KEY); } catch (er) {}
    wbsFitCols();
  });
  h.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    var x0 = e.clientX, w0 = Math.round(head.getBoundingClientRect().width);
    document.body.classList.add('cr-resizing');
    function mm(ev) { _wbsSecDrag = Math.max(WBS_SEC_MIN, Math.round(w0 + ev.clientX - x0)); wbsFitCols(); }
    function mu() {
      document.removeEventListener('mousemove', mm);
      document.removeEventListener('mouseup', mu);
      document.body.classList.remove('cr-resizing');
      if (_wbsSecDrag != null) { try { localStorage.setItem(WBS_SEC_KEY, String(_wbsSecDrag)); } catch (er) {} }
      _wbsSecDrag = null;
      wbsFitCols();
    }
    document.addEventListener('mousemove', mm);
    document.addEventListener('mouseup', mu);
  });
}
function wbsFitCols() {
  var root = document.getElementById('wbs-root');
  if (!root) return;
  var hr = root.querySelector('.wbs-header-row');
  var head = hr ? hr.querySelector('.wbs-head-label') : null;
  if (!head) return;
  // 지금 모양을 먼저 잰다 (바꾸기 전에 한 번만)
  var s0 = parseFloat(root.style.getPropertyValue('--wbs-cs')) || 1;
  var cur = 0;
  hr.querySelectorAll('.wbs-colhead').forEach(function (c) { cur += c.getBoundingClientRect().width; });
  var S = cur / s0;                                   // 비율 1 일 때 칸 합
  var L = head.getBoundingClientRect().width;          // 지금 Section 칸
  var hrW = hr.getBoundingClientRect().width;
  var chrome = hrW - L - cur;                          // 접기 칸 · 끝 칸 · 간격
  var W = wbsSecW();
  var s = 1;
  if (W != null) {
    // 고정 폭: 창이 열려 있으면 오른쪽 칸을 줄여 쓸 수 있는 폭에 맞춘다
    var pad = root.getBoundingClientRect().width - hrW;          // 트리의 안쪽 여백 · 테두리
    var avail = (root.parentElement ? root.parentElement.clientWidth : hrW + pad) - pad;
    if (wbsPanesOpen() && S) s = Math.max(0.35, Math.min(1, (avail - W - chrome) / S));
  } else if (wbsPanesOpen() && _wbsLabBase != null && S) {
    s = Math.max(0.35, Math.min(1, (L + cur - _wbsLabBase) / S));
  }
  if (Math.abs(s - s0) > 0.004) {
    if (s === 1) root.style.removeProperty('--wbs-cs'); else root.style.setProperty('--wbs-cs', s.toFixed(3));
  }
  if (W != null) {
    var bs = getComputedStyle(root).boxSizing === 'border-box' ? (root.getBoundingClientRect().width - hrW) : 0;
    root.style.minWidth = '';
    root.style.width = Math.round(W + S * s + chrome + bs) + 'px';
    root.classList.add('wbs-sec-fixed');
  } else {
    root.style.width = '';
    root.classList.remove('wbs-sec-fixed');
    root.style.minWidth = Math.round(S * s + chrome + WBS_LABEL_MIN) + 'px';
  }
  if (!wbsPanesOpen()) _wbsLabBase = head.getBoundingClientRect().width;
}
(function () {
  var t = null;
  function later() {
    if (!document.getElementById('wbs-root')) return;
    wbsFitCols();
    clearTimeout(t);
    t = setTimeout(wbsFitCols, 360);   // 창이 열리는 움직임(0.3초)이 끝난 뒤 한 번 더
  }
  window.addEventListener('resize', later);
  function hook() {
    ['right-panel'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && typeof MutationObserver === 'function') new MutationObserver(later).observe(el, { attributes: true, attributeFilter: ['class'] });
      if (el) el.addEventListener('transitionend', later);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook); else hook();
})();

// ── 타이틀 영역 연도 선택 (전역 연도 — MVV·LifeWheel·Mandalart·Task 함께 이동) ──
function handleWbsYearSelect(val) {
  if (val === '__new__') { promptNewWbsYear(); return; }
  if (val === '__delete__') {
    if (typeof appDeleteCurrentYear === 'function') appDeleteCurrentYear();
    else renderWbsView();
    return;
  }
  var y = parseInt(val, 10);
  if (typeof appSetYear === 'function') appSetYear(y);
  else renderWbsView();
}

function promptNewWbsYear() {
  var def = wbsYearVal() + 1;
  var input = prompt('Year to add', def);
  if (input == null) return;
  var y = parseInt(input, 10);
  if (isNaN(y) || y < 2000 || y > 2100) { alert('Enter a year between 2000 and 2100.'); return; }
  if (typeof appSetYear === 'function') appSetYear(y);
}

function renderWbsTitleYear() {
  var slot = document.getElementById('topbar-mdt-year-slot');
  if (!slot) return;
  var cur = wbsYearVal();
  var years = (typeof appAllSavedYears === 'function') ? appAllSavedYears().slice() : [];
  if (years.indexOf(cur) === -1) years.push(cur);
  years.sort(function(a, b){ return b - a; });
  var opts = years.map(function(y){
    return '<option value="' + y + '"' + (y === cur ? ' selected' : '') + '>' + y + '</option>';
  }).join('');
  opts += '<option value="__new__">+ Add year</option>';
  opts += '<option value="__delete__">Delete this year</option>';
  // 기간은 설정 > 화면의 표시 기간이 맡는다 (패널에 한 줄로 알려 준다)
  var _titleFilterActive = Object.keys(_wbsTitleFilter).length > 0;
  var _panelOn = _wbsSearchOpen || _wbsSearch || _titleFilterActive;
  slot.innerHTML = '<div class="wbs-title-tools" style="position:relative;">'
    + '<button class="bd-colpick-btn' + (_panelOn ? ' on' : '') + '" id="wbs-search-btn" title="Search" aria-label="Search" onclick="wbsToggleSearch(event)">'
    + (typeof BD_FILTER_ICON !== 'undefined' ? BD_FILTER_ICON : '\uD83D\uDD0D') + '</button>'
    + (_wbsSearchOpen
        ? '<div class="bd-colpick-panel" onclick="event.stopPropagation();" onmousedown="event.stopPropagation();">'
          + appPeriodNoteHtml()
          + '<div class="bd-colpick-search-wrap"><input type="text" class="bd-colpick-search" id="wbs-search-inp" placeholder="Task \u00B7 To Do \uAC80\uC0C9"'
          + ' value="' + wbsEsc(_wbsSearch) + '" oninput="wbsSetSearch(this.value)" onclick="event.stopPropagation();" onmousedown="event.stopPropagation();"></div>'
          + wbsTitleFilterPanelHtml()
          + '</div>'
        : '')
    + '</div>';
}
var _wbsSearchOpen = false;
function wbsToggleSearch(ev) {
  if (ev) ev.stopPropagation();
  _wbsSearchOpen = !_wbsSearchOpen;
  renderWbsTitleYear();
  if (_wbsSearchOpen) setTimeout(function(){ var i = document.getElementById('wbs-search-inp'); if (i) i.focus(); }, 30);
}
document.addEventListener('click', function(e) {
  if (!_wbsSearchOpen) return;
  var btn = document.getElementById('wbs-search-btn');
  var pnl = document.querySelector('#topbar-mdt-year-slot .bd-colpick-panel');
  if ((btn && btn.contains(e.target)) || (pnl && pnl.contains(e.target))) return;
  _wbsSearchOpen = false;
  renderWbsTitleYear();
});

// ── 연도 필터 (전역 연도 기준 · 연도 미지정 항목은 항상 표시) ──
function wbsTaskYear(task) {
  if (task.mdtGoal   && task.mdtGoal.year)   return task.mdtGoal.year;
  if (task.mdtAction && task.mdtAction.year) return task.mdtAction.year;
  return null;
}

function wbsTaskPassesFilter(task) {
  return appPeriodHit(appTaskRange(task), !task.completed);   // 표시 기간 (설정 > 화면)
}

// ── 라이브 연계 (WBS ↔ LifeWheel · Mandalart 실시간 동기화) ──
// 작업에 저장된 sgId/actionId 로 현재 연도의 만다라트에서 최신 텍스트를 가져온다.
function wbsLiveMdt() {
  var y = wbsYearVal();
  return (typeof getMdt === 'function') ? getMdt(y) : null;
}

// 작업이 속한 만다라트 핵심목표 id (mdtGoal 우선, 없으면 mdtAction 에서)
function wbsTaskSgId(task) {
  if (task.mdtGoal   && task.mdtGoal.sgId)   return task.mdtGoal.sgId;
  if (task.mdtAction && task.mdtAction.sgId) return task.mdtAction.sgId;
  return null;
}

// 작업의 라이프휠 섹션 인덱스 (lwSection 우선, 없으면 sgId 로 역산: subGoal.id = i+1)
function wbsTaskSection(task) {
  if (task.lwSection !== null && task.lwSection !== undefined) return task.lwSection;
  var sgId = wbsTaskSgId(task);
  return (sgId != null) ? (sgId - 1) : null;
}

// 작업이 배정된 연도 (mdtGoal/mdtAction에 저장) — 이 연도의 만다라트로 이름을 해석해야 정확
function wbsTaskYear(task) {
  if (!task) return null;
  if (task.mdtGoal   && task.mdtGoal.year   != null) return task.mdtGoal.year;
  if (task.mdtAction && task.mdtAction.year != null) return task.mdtAction.year;
  return null;
}
// 지정 연도 만다라트 우선, 없으면 WBS 선택 연도로 폴백
function wbsResolveMdt(year) {
  if (year != null && typeof getMdt === 'function') {
    var m = getMdt(year);
    if (m) return m;
  }
  return wbsLiveMdt();
}

function wbsGoalText(sgId, fallback, year) {
  var mdt = wbsResolveMdt(year);
  if (mdt && sgId) {
    var sg = (mdt.subGoals || []).find(function(s){ return s.id === sgId; });
    // 해당 연도 만다라트의 Section 이모지 + 이름
    if (sg && sg.text)  return (sg.emoji ? sg.emoji + ' ' : '') + sg.text;
    if (sg && sg.emoji) return sg.emoji + ' ' + (fallback || 'Section');
  }
  // 만다라트에서 못 찾으면 작업에 저장된 텍스트로 폴백
  if (fallback && String(fallback).trim()) return String(fallback).trim();
  return fallback || 'Section';
}

function wbsActionText(sgId, actionId, fallback, year) {
  var mdt = wbsResolveMdt(year);
  if (mdt && sgId && actionId) {
    var sg = (mdt.subGoals || []).find(function(s){ return s.id === sgId; });
    if (sg) {
      var act = (sg.actions || []).find(function(a){ return a.id === actionId; });
      if (act && act.text) return act.text;
    }
  }
  // 만다라트에서 못 찾으면 작업에 저장된 실행과제 텍스트로 폴백
  if (fallback && String(fallback).trim()) return String(fallback).trim();
  return fallback || 'Project';
}

// 섹션 라벨: 라이프휠 우선, 없으면 만다라트 핵심목표로 폴백
function wbsSectionLabel(lk, lwSecs) {
  var idx = parseInt(lk);
  var sec = lwSecs ? lwSecs[idx] : null;
  if (sec) return (sec.emoji ? sec.emoji + ' ' : '') + sec.name;
  var mdt = wbsLiveMdt();
  var sg = mdt ? (mdt.subGoals || []).find(function(s){ return s.id === idx + 1; }) : null;
  if (sg) return (sg.emoji ? sg.emoji + ' ' : '') + (sg.text || ('Area ' + (idx + 1)));
  return 'Area ' + (idx + 1);
}

// ── 우측 컬럼: START / DUE / STATUS (날짜는 TASK 행에만 표시) ──
function wbsEmptyCol(colCls) { return '<span class="wbs-col ' + (colCls || '') + '"></span>'; }

// STATUS 셀 래퍼 (컬럼 폭 조정용)
function wbsStatusCell(badgeHtml) { return '<span class="wbs-col-status-cell">' + badgeHtml + '</span>'; }

// 날짜 표시 형식: YYYY-MM-DD
function wbsFmtDate(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}

// ── Linked Task (연계 TASK: 선행 ← / 후행 →) ──
//  상세 패널의 '🔗 연계 TASK'(prevTaskIds · nextTaskIds)를 트리에서도 바로 본다.
//  이름은 Task 목록 표기와 같게 [YYMMDD] 접두어를 떼고 보여준다.
function wbsLinkedName(id) {
  if (typeof tasks === 'undefined') return '';
  var t = tasks.find(function(x){ return x.id === id; });
  if (!t) return '';
  return String(t.text || '').replace(/^\[\d{6}\]\s*/, '');
}

function wbsLinkedNames(task, dir) {
  var ids = (dir === 'prev') ? task.prevTaskIds : task.nextTaskIds;
  return (Array.isArray(ids) ? ids : []).map(wbsLinkedName).filter(Boolean);
}

// 정렬·필터·툴팁용 평문 (방향별)
function wbsLinkedText(task, dir) {
  return wbsLinkedNames(task, dir).join(', ');
}

// 선행 / 후행은 각각 자기 열을 갖는다.
//  한 칸에 몰아 넣으면 어느 쪽이 몇 개인지 눈으로 세야 해서, 열로 갈랐다.
//  2026-11-27: 칸을 누르면 그 자리에서 고친다(걸린 것마다 ✕ · 목록으로 더하기 — wbsEditCell 'link').
//  여러 개면 '이름 외 n' 으로 줄여 보이고, 전부는 마우스를 올리면 보인다.
function wbsLinkedCol(task, dir) {
  var names = wbsLinkedNames(task, dir);
  var txt = names.length > 1 ? names[0] + ' +' + (names.length - 1) : (names[0] || '');
  return wbsCell(wbsColDef(dir), txt, 't:' + task.id + ':' + dir, names.length ? names.join('\n') + '' : 'Link a task');
}

function wbsStartCol(task) {
  if (!task.startDate) return wbsEmptyCol('wbs-col-start');
  return '<span class="wbs-col wbs-col-start set">' + wbsEsc(wbsFmtDate(task.startDate)) + '</span>';
}

function wbsDueCol(task) {
  if (!task.dueDateTime) return wbsEmptyCol('wbs-col-due');
  var st  = (typeof getDueStatus === 'function') ? getDueStatus(task.dueDateTime) : '';
  return '<span class="wbs-col wbs-col-due set">' + wbsEsc(wbsFmtDate(task.dueDateTime)) + '</span>';
}

// ── 오른쪽 컬럼 구성 · 순서 ────────────────────────────────
//  Section(트리 이름) 칸은 자리가 고정이고, 그 오른쪽 네 칸만 순서를 바꾼다.
//  Board 의 컬럼 드래그와 같은 방식(localStorage 저장)이다.
// 2026-11-27 사용자 요청: Task · To Do 의 항목을 모두 칸으로 볼 수 있고, 무엇을 보일지는 머리글 오른쪽 끝 ☰ 에서 고른다.
//  기본으로 켜진 칸은 예전 다섯 칸 그대로다. 표시 여부는 wbsColVis (이 기기 전용).
//  edit: 'status' · 'date' · 'list' · 'text' = 칸을 누르면 그 자리에서 고친다(wbsEditCell). 없으면 읽기 전용.
var WBS_COLS = [
  { key: 'prev',     label: 'Before', cls: 'wbs-col-prev',        on: true,  edit: 'link'   },
  { key: 'next',     label: 'After', cls: 'wbs-col-next',        on: true,  edit: 'link'   },
  { key: 'start',    label: 'Start',     cls: 'wbs-col-start',       on: true,  edit: 'date'   },
  { key: 'due',      label: 'Due',       cls: 'wbs-col-due',         on: true,  edit: 'date'   },
  { key: 'status',   label: 'Status',    cls: 'wbs-col-status-cell', on: true,  edit: 'status' },
  { key: 'project',  label: 'Project',   cls: 'wbs-col-project',     on: false },
  { key: 'progress', label: 'To Do',     cls: 'wbs-col-progress',    on: false },
  { key: 'work',     label: 'Worked', cls: 'wbs-col-work',        on: false },
  { key: 'donedate', label: 'Done',    cls: 'wbs-col-donedate',    on: false },
  { key: 'coworker', label: 'Coworker',  cls: 'wbs-col-coworker',    on: false, edit: 'list'   },
  { key: 'upstream', label: 'UpStream',  cls: 'wbs-col-upstream',    on: false, edit: 'list'   },
  { key: 'memo',     label: 'Memo',      cls: 'wbs-col-memo',        on: false, edit: 'text'   },
];
function wbsColDef(key) { return WBS_COLS.find(function (c) { return c.key === key; }); }
function wbsLoadColVis() {
  try { var r = localStorage.getItem('wbsColVis'); if (r) { var o = JSON.parse(r); if (o && typeof o === 'object') return o; } } catch (e) {}
  return {};
}
function wbsColVisible(key) {
  var v = wbsLoadColVis(), c = wbsColDef(key);
  return (typeof v[key] === 'boolean') ? v[key] : !!(c && c.on);
}
function wbsSetColVisible(key, on) {
  var v = wbsLoadColVis();
  v[key] = !!on;
  try { localStorage.setItem('wbsColVis', JSON.stringify(v)); } catch (e) {}
}

function wbsLoadColOrder() {
  try { var r = localStorage.getItem('wbsColOrder'); if (r) { var o = JSON.parse(r); if (Array.isArray(o)) return o; } } catch (e) {}
  return [];
}
// 보이는 칸만 (행 · 머리글)
function wbsOrderedCols() { return wbsAllOrderedCols().filter(function (c) { return wbsColVisible(c.key); }); }
// 숨긴 칸까지 (순서 저장 · 표시 고르기)
function wbsAllOrderedCols() {
  var order = wbsLoadColOrder();
  if (!order.length) return WBS_COLS.slice();
  var byKey = {}; WBS_COLS.forEach(function(c){ byKey[c.key] = c; });
  var out = [];
  order.forEach(function(k){ if (byKey[k]) { out.push(byKey[k]); delete byKey[k]; } });
  WBS_COLS.forEach(function(c){ if (byKey[c.key]) out.push(c); });   // 새로 생긴 컬럼은 원래 자리로 뒤에
  return out;
}

// 행 오른쪽 칸들을 현재 순서대로 조립한다.
//  cells: { linked, start, due, status } — 없는 키는 빈 칸으로 채운다.
function wbsColsHtml(cells) {
  return wbsOrderedCols().map(function(c) {
    if (cells && cells[c.key] != null) return cells[c.key];
    return (c.key === 'status') ? '<span class="wbs-col-status-cell"></span>' : wbsEmptyCol(c.cls);
  }).join('');
}

// ── 칸 내용 (2026-11-27) ──
function wbsShortDate(iso, withTime) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return wbsFmtDate(iso) + (withTime ? ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') : '');
}
function wbsDoneDay(obj) {
  var m = /^\[(\d{2})(\d{2})(\d{2})\]/.exec(String(obj.text || ''));
  if (m) return '20' + m[1] + '-' + m[2] + '-' + m[3];
  return obj.completed && obj.completedAt ? wbsFmtDate(obj.completedAt) : '';
}
function wbsProjText(task) {
  if (task.mdtAction && task.mdtAction.text) return task.mdtAction.text;
  if (task.mdtGoal && task.mdtGoal.text) return task.mdtGoal.text + ' (Section)';
  return '';
}
function wbsTaskWorkMin(task) {
  return (task.steps || []).reduce(function (n, s) { return n + ((typeof stepSlotMin === 'function') ? stepSlotMin(s) : 0); }, 0);
}
// 칸 하나 — 고칠 수 있으면 data-wbs-ed 를 단다 (누르면 wbsEditCell)
function wbsCell(c, text, ed, title) {
  var cls = 'wbs-col ' + c.cls + (text ? ' set' : '') + (ed ? ' wbs-ed-cell' : '');
  var tip = title != null ? title : text;
  return '<span class="' + cls + '"' + (ed ? ' data-wbs-ed="' + ed + '"' : '') + (tip ? ' title="' + wbsEsc(tip) + '"' : '') + '>' + wbsEsc(text) + '</span>';
}
function wbsTaskCells(task) {
  var id = task.id, out = {};
  out.prev = wbsLinkedCol(task, 'prev');
  out.next = wbsLinkedCol(task, 'next');
  out.start = wbsCell(wbsColDef('start'), task.startDate ? wbsShortDate(task.startDate, task.startHasTime) : '', 't:' + id + ':start');
  out.due = wbsCell(wbsColDef('due'), task.dueDateTime ? wbsShortDate(task.dueDateTime, task.hasTime) : '', 't:' + id + ':due');
  out.status = '<span class="wbs-col-status-cell wbs-ed-cell" data-wbs-ed="t:' + id + ':status">' + wbsStatusBadge(wbsTaskStatusLabel(task)) + '</span>';
  out.project = wbsCell(wbsColDef('project'), wbsProjText(task), null);
  var steps = task.steps || [];
  out.progress = wbsCell(wbsColDef('progress'), steps.length ? steps.filter(function (s) { return s.completed; }).length + '/' + steps.length : '', null);
  var wm = wbsTaskWorkMin(task);
  out.work = wbsCell(wbsColDef('work'), wm ? fmtWorkMin(wm) : '', null);
  out.donedate = wbsCell(wbsColDef('donedate'), task.completed ? wbsDoneDay(task) : '', null);
  out.coworker = wbsCell(wbsColDef('coworker'), (task.assignees || []).join(', '), 't:' + id + ':coworker');
  out.upstream = wbsCell(wbsColDef('upstream'), (task.upstreamDepts || []).join(', '), 't:' + id + ':upstream');
  out.memo = wbsCell(wbsColDef('memo'), String(task.notes || '').replace(/\s+/g, ' ').trim(), 't:' + id + ':memo', task.notes || '');
  return out;
}
function wbsStepCells(task, step) {
  var k = 's:' + task.id + ':' + step.id, out = {};
  out.due = wbsCell(wbsColDef('due'), step.dueDateTime ? wbsShortDate(step.dueDateTime, step.hasTime) : '', k + ':due');
  out.status = '<span class="wbs-col-status-cell wbs-ed-cell" data-wbs-ed="' + k + ':status">' + wbsStatusBadge(step.completed ? '완료' : '대기') + '</span>';
  var wm = (typeof stepSlotMin === 'function') ? stepSlotMin(step) : 0;
  out.work = wbsCell(wbsColDef('work'), wm ? fmtWorkMin(wm) : '', null);
  out.donedate = wbsCell(wbsColDef('donedate'), step.completed ? wbsDoneDay(step) : '', null);
  return out;
}

// ── 컬럼 헤더 드래그로 순서 변경 ──
var _wbsColDrag = null;
function wbsColDragStart(key, ev) {
  _wbsColDrag = key;
  if (ev.dataTransfer) { ev.dataTransfer.effectAllowed = 'move'; try { ev.dataTransfer.setData('text/plain', key); } catch (e) {} }
  if (ev.stopPropagation) ev.stopPropagation();
}
function wbsColDragOver(ev) {
  if (!_wbsColDrag) return;
  ev.preventDefault();
  if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
}
function wbsColDrop(toKey, ev) {
  ev.preventDefault(); if (ev.stopPropagation) ev.stopPropagation();
  var from = _wbsColDrag; _wbsColDrag = null;
  if (!from || from === toKey) return;
  var order = wbsAllOrderedCols().map(function(c){ return c.key; });
  var fi = order.indexOf(from); if (fi < 0) return;
  order.splice(fi, 1);
  var ti = order.indexOf(toKey); if (ti < 0) ti = order.length;
  // 놓은 지점이 대상 칸의 오른쪽 절반이면 그 뒤로 보낸다
  var th = document.getElementById('wbs-th-' + toKey);
  if (th) { var r = th.getBoundingClientRect(); if (ev.clientX > r.left + r.width / 2) ti += 1; }
  order.splice(ti, 0, from);
  try { localStorage.setItem('wbsColOrder', JSON.stringify(order)); } catch (e) {}
  renderWbsView();
}

// ── 컬럼 정렬/필터 상태 ──
var _wbsSort = { key: 'due', dir: 'asc' };      // key: 'item' | 'start' | 'due' | 'status' — 기본: DUE 오름차순
var _wbsColFilters = {};                        // { key: { '값': true(제외) } } — 선행 · 후행 · Status 의 '보일 값' 체크 목록
var _wbsTitleFilter = {};                        // { sectionKey: true(숨김) } — 제목(Section) 표시 항목 필터

function wbsColVal(task, key) {
  if (key === 'project')  return wbsProjText(task);
  if (key === 'progress') { var ss = task.steps || []; return ss.length ? ss.filter(function (s) { return s.completed; }).length + '/' + ss.length : ''; }
  if (key === 'work')     { var wm = wbsTaskWorkMin(task); return wm ? fmtWorkMin(wm) : ''; }
  if (key === 'donedate') return task.completed ? wbsDoneDay(task) : '';
  if (key === 'coworker') return (task.assignees || []).join(', ');
  if (key === 'upstream') return (task.upstreamDepts || []).join(', ');
  if (key === 'memo')     return String(task.notes || '').replace(/\s+/g, ' ').trim();
  if (key === 'start')  return task.startDate ? wbsFmtDate(task.startDate) : '';
  if (key === 'due')    return task.dueDateTime ? wbsFmtDate(task.dueDateTime) : '';
  if (key === 'status') return wbsTaskStatusLabel(task);
  if (key === 'prev' || key === 'next') return wbsLinkedText(task, key);
  return (task.text || '');
}

function wbsColDisplayVal(task, key) {
  var v = String(wbsColVal(task, key)).trim();
  return v === '' ? '(empty)' : v;
}

function wbsColFilterVal(task, key) {
  return wbsColDisplayVal(task, key);
}

function wbsSetSort(key, dir, ev) {
  if (ev) ev.stopPropagation();
  if (_wbsSort.key === key && _wbsSort.dir === dir) _wbsSort = { key: null, dir: 'asc' };
  else _wbsSort = { key: key, dir: dir };
  wbsRefreshTree();
}

function wbsSortTasks(arr) {
  if (!_wbsSort.key) return arr;
  var k = _wbsSort.key, dir = (_wbsSort.dir === 'desc') ? -1 : 1;
  return arr.slice().sort(function(a, b) {
    var va, vb;
    if (k === 'start')      { va = a.startDate ? new Date(a.startDate).getTime() : Infinity; vb = b.startDate ? new Date(b.startDate).getTime() : Infinity; }
    else if (k === 'due')   { va = a.dueDateTime ? new Date(a.dueDateTime).getTime() : Infinity; vb = b.dueDateTime ? new Date(b.dueDateTime).getTime() : Infinity; }
    else if (k === 'status'){ var order = ['대기','진행','중단','완료','취소']; va = order.indexOf(wbsTaskStatusLabel(a)); vb = order.indexOf(wbsTaskStatusLabel(b)); }
    else if (k === 'prev' || k === 'next'){ va = wbsLinkedText(a, k).toLowerCase(); vb = wbsLinkedText(b, k).toLowerCase(); }
    else { va = (a.text || '').toLowerCase(); vb = (b.text || '').toLowerCase(); }
    if (va < vb) return -1 * dir;
    if (va > vb) return  1 * dir;
    return 0;
  });
}

function wbsDistinctVals(key) {
  var set = {};
  (typeof tasks !== 'undefined' ? tasks : []).filter(wbsTaskPassesFilter).forEach(function(t) {
    set[wbsColFilterVal(t, key)] = true;
  });
  return Object.keys(set).sort(function(a, b) {
    if (a === '(empty)') return 1;
    if (b === '(empty)') return -1;
    return a.localeCompare(b, 'ko');
  });
}

function wbsPassesColFilters(task) {
  var keys = ['prev', 'next', 'status'];   // Start·Due 는 표시 기간이 맡는다
  for (var i = 0; i < keys.length; i++) {
    var ex = _wbsColFilters[keys[i]];
    if (ex && ex[wbsColFilterVal(task, keys[i])]) return false;
  }
  return true;
}

// ── 제목(Section) 표시 항목 필터 ──
function wbsTaskSectionKey(task) {
  var sg = wbsTaskSgId(task);
  return (sg != null) ? String(sg) : '_';
}
function wbsDistinctSections() {
  var present = {};
  (typeof tasks !== 'undefined' ? tasks : []).filter(wbsTaskPassesFilter).forEach(function(t) {
    present[wbsTaskSectionKey(t)] = true;
  });
  var mdt = wbsLiveMdt();
  var ordered = [];
  if (mdt && Array.isArray(mdt.subGoals)) {
    mdtSectionsOrdered(mdt).forEach(function(sg) {
      var k = String(sg.id);
      if (present[k]) { ordered.push({ key: k, label: wbsGoalText(sg.id, 'Section') }); delete present[k]; }
    });
  }
  Object.keys(present).filter(function(k){ return k !== '_'; }).sort(function(a,b){ return +a - +b; })
    .forEach(function(k){ ordered.push({ key: k, label: wbsGoalText(parseInt(k, 10), 'Section') }); delete present[k]; });
  if (present['_']) ordered.push({ key: '_', label: 'No section' });
  return ordered;
}
function wbsPassesTitleFilter(task) {
  return !_wbsTitleFilter[wbsTaskSectionKey(task)];
}
function wbsToggleTitleFilterVal(key, ev) {
  if (ev) ev.stopPropagation();
  if (_wbsTitleFilter[key]) delete _wbsTitleFilter[key];
  else _wbsTitleFilter[key] = true;
  wbsRefreshTree();
  renderWbsTitleYear();
}
function wbsTitleFilterAll(on, ev) {
  if (ev) ev.stopPropagation();
  _wbsTitleFilter = {};
  if (!on) wbsDistinctSections().forEach(function(s){ _wbsTitleFilter[s.key] = true; });
  wbsRefreshTree();
  renderWbsTitleYear();
}
function wbsTitleFilterPanelHtml() {
  var secs = wbsDistinctSections();
  if (!secs.length) return '';
  var items = secs.map(function(s) {
    var checked = _wbsTitleFilter[s.key] ? '' : ' checked';
    return '<label class="todo-colpick-item"><input type="checkbox"' + checked
      + ' onclick="event.stopPropagation();" onchange="wbsToggleTitleFilterVal(\'' + s.key + '\',event)">'
      + '<span>' + wbsEsc(s.label) + '</span></label>';
  }).join('');
  return '<div class="wbs-titlefilter">'
    + '<div class="wbs-titlefilter-head"><span>Show</span>'
    +   '<span class="wbs-tf-actions">'
    +     '<button onclick="wbsTitleFilterAll(true,event)">All</button>'
    +     '<button onclick="wbsTitleFilterAll(false,event)">None</button>'
    +   '</span></div>'
    + '<div class="wbs-titlefilter-list">' + items + '</div>'
    + '</div>';
}

function wbsToggleFilterVal(key, encVal, ev) {
  if (ev) ev.stopPropagation();
  var val = decodeURIComponent(encVal);
  if (!_wbsColFilters[key]) _wbsColFilters[key] = {};
  if (_wbsColFilters[key][val]) delete _wbsColFilters[key][val];
  else _wbsColFilters[key][val] = true;
  wbsRefreshTree();
}

function wbsFilterAll(key, on, ev) {
  if (ev) ev.stopPropagation();
  if (on) _wbsColFilters[key] = {};
  else {
    _wbsColFilters[key] = {};
    wbsDistinctVals(key).forEach(function(v){ _wbsColFilters[key][v] = true; });
  }
  wbsRefreshTree();
}

function wbsRefreshTree() {
  var root = document.getElementById('wbs-root');
  if (root) { root.innerHTML = buildWbsTree(); wbsAttachColResize(); wbsFitCols(); }
  wbsCfSync();
}

// ============================================================
//  🔎 머리글 글자 필터 (2026-11-27, 사용자 요청)
//  머리글 이름(Section · 선행 Task · Start …)을 누르면 그 아래 작은 창에 입력칸이 뜨고, 적은 글자가 그 칸에 들어 있는 줄만 남긴다.
//   · 대소문자 무시, 띄어 쓴 낱말은 모두 들어 있어야 맞음. 여러 칸에 적으면 모두 맞아야 한다. 이 화면에서만 기억한다(새로고침하면 풀린다).
//   · 칸에 보이는 글자로 찾는다 — 날짜는 'YYYY-MM-DD HH:MM', Status 는 이름표, 선행 · 후행은 걸린 Task 이름 전부.
//   · Section 칸 = Section · Project · Task · To Do 이름 중 어디든.
//   · To Do 에도 값이 있는 칸(Section 의 To Do 이름 · Due · 수행 시간 · 완료일)은 To Do 가 맞으면 그 Task 를 남기고
//     맞는 To Do 만 펼쳐 보인다(위 검색과 같은 방식). Task 줄이 맞으면 To Do 는 그대로.
//     Status 는 Task 만 본다 — To Do 의 '대기' 까지 맞추면 '대기' 로 거를 때 거의 모든 Task 가 남는다.
//   · 선행 · 후행 · Status 는 예전 '보일 값' 체크 목록을 창 아래에 남겼다.
//  창은 body 에 붙는다(#wbs-cf) — 칠 때마다 트리를 다시 그려도 입력칸은 그대로라 커서 · 한글 조합이 끊기지 않는다.
// ============================================================
var _wbsColText = {};          // { key: '적은 글자' } — 비면 지운다
var _wbsCfKey = null;          // 창이 열린 칸
var _wbsCfTimer = null;
var _wbsCfMemo = {};           // buildWbsTree 가 구한 Task 별 결과 (renderWbsTask 가 다시 쓴다)
var _wbsShownN = 0;            // 거른 뒤 남은 Task 수
var WBS_CF_STEP_KEYS = { item: 1, due: 1, work: 1, donedate: 1 };
var WBS_CF_LIST_KEYS = { prev: 1, next: 1, status: 1 };   // 체크 목록도 있는 칸 (wbsPassesColFilters 가 보는 칸)

function wbsCfWords(key) {
  if (key !== 'item' && !wbsColVisible(key)) return null;   // 숨긴 칸은 걸지 않는다
  var q = String(_wbsColText[key] || '').trim().toLowerCase();
  return q ? q.split(/\s+/) : null;
}
function wbsCfHit(words, text) {
  var t = String(text == null ? '' : text).toLowerCase();
  return words.every(function (w) { return t.indexOf(w) !== -1; });
}
// Task 줄에 보이는 글자
function wbsCfTaskText(task, key) {
  if (key === 'item') {
    var y = wbsTaskYear(task), sg = wbsTaskSgId(task);
    var sec = sg != null ? wbsGoalText(sg, task.mdtGoal && task.mdtGoal.text, y) : 'No section';
    var act = (task.mdtAction && task.mdtAction.actionId) ? wbsActionText(sg, task.mdtAction.actionId, task.mdtAction.text, y) : 'No project';
    return sec + '\n' + act + '\n' + (task.text || '');
  }
  if (key === 'start') return task.startDate ? wbsShortDate(task.startDate, task.startHasTime) : '';
  if (key === 'due') return task.dueDateTime ? wbsShortDate(task.dueDateTime, task.hasTime) : '';
  if (key === 'prev' || key === 'next') return wbsLinkedText(task, key);
  if (key === 'status' && typeof tlStatusLabel === 'function') { var st = wbsColVal(task, key); return st + ' ' + tlStatusLabel(st); }   // 글자 필터: 영어 · 한국어 둘 다 맞는다 (2026-12-14)
  return wbsColVal(task, key);   // status · project · progress · work · donedate · coworker · upstream · memo
}
// To Do 줄에 보이는 글자 (WBS_CF_STEP_KEYS 만)
function wbsCfStepText(step, key) {
  if (key === 'item') return step.text || '';
  if (key === 'due') return step.dueDateTime ? wbsShortDate(step.dueDateTime, step.hasTime) : '';
  if (key === 'work') { var m = (typeof stepSlotMin === 'function') ? stepSlotMin(step) : 0; return m ? fmtWorkMin(m) : ''; }
  if (key === 'donedate') return step.completed ? wbsDoneDay(step) : '';
  return '';
}
// → null(안 맞음) | { steps: null(그대로) | [맞는 To Do], open: 펼칠지 }
function wbsCfTaskState(task) {
  var keys = Object.keys(_wbsColText).filter(function (k) { return wbsCfWords(k); });
  if (!keys.length) return { steps: null, open: false };
  var miss = keys.filter(function (k) { return !wbsCfHit(wbsCfWords(k), wbsCfTaskText(task, k)); });
  if (!miss.length) return { steps: null, open: false };
  if (!miss.every(function (k) { return WBS_CF_STEP_KEYS[k]; })) return null;
  var steps = (task.steps || []).filter(function (s) {
    return miss.every(function (k) { return wbsCfHit(wbsCfWords(k), wbsCfStepText(s, k)); });
  });
  return steps.length ? { steps: steps, open: true } : null;
}
function wbsCfActive(key) {
  return !!wbsCfWords(key) || !!(_wbsColFilters[key] && Object.keys(_wbsColFilters[key]).length);
}

function wbsCfLabel(key) { return key === 'item' ? 'Section' : ((wbsColDef(key) || {}).label || key); }
function wbsCfHint(key) {
  if (key === 'item') return '';
  if (key === 'start' || key === 'due' || key === 'donedate') return '2026-12, 12-03' + (key === 'start' ? '' : '');
  if (key === 'status') return 'Not started, In progress, Stopped, Done, Cancelled';
  if (key === 'work') return '1h, 30m';
  return '';
}
function wbsCfListHtml(key) {
  if (!WBS_CF_LIST_KEYS[key]) return '';
  var ex = _wbsColFilters[key] || {};
  var items = wbsDistinctVals(key).map(function (v) {
    return '<label class="todo-colpick-item"><input type="checkbox"' + (ex[v] ? '' : ' checked')
      + ' onchange="wbsToggleFilterVal(\'' + key + '\',\'' + encodeURIComponent(v) + '\',event)">'
      + '<span>' + wbsEsc(v) + '</span></label>';
  }).join('');
  return items || '';
}
// 다른 칸에 걸린 필터 수 (이 창 밖에서 줄이 빠지는 까닭을 알려 준다)
function wbsCfOtherN(key) {
  var n = 0, seen = {};
  Object.keys(_wbsColText).concat(Object.keys(_wbsColFilters)).forEach(function (k) {
    if (k !== key && !seen[k] && wbsCfActive(k)) { seen[k] = 1; n++; }
  });
  return n;
}

function wbsColFilterOpen(key, ev) {
  if (ev) ev.stopPropagation();
  if (_wbsCfKey === key) { wbsCfClose(); return; }
  wbsCfClose();
  if (_wbsColPickOpen) wbsCloseColPick();
  wbsEdClose();
  _wbsCfKey = key;
  var box = document.createElement('div');
  box.id = 'wbs-cf';
  box.className = 'wbs-ed wbs-cf';
  box.innerHTML = '<div class="wbs-cf-head"><span class="wbs-cf-title">' + wbsEsc(wbsCfLabel(key)) + '</span><span class="wbs-cf-n"></span></div>'
    + '<div class="wbs-cf-row">'
    +   '<input type="text" class="wbs-ed-inp wbs-cf-inp" aria-label="' + wbsEsc(wbsCfLabel(key)) + '" autocomplete="off" spellcheck="false">'
    +   '<button type="button" class="wbs-cf-x" title="Clear" aria-label="Clear">✕</button>'
    + '</div>'
    + '<div class="wbs-ed-hint">' + wbsCfHint(key) + '</div>'
    + (WBS_CF_LIST_KEYS[key]
        ? '<div class="wbs-cf-lhead"><span>Show</span><span class="wbs-cf-lact">'
          + '<button type="button" onclick="wbsFilterAll(\'' + key + '\',true,event)">All</button>'
          + '<button type="button" onclick="wbsFilterAll(\'' + key + '\',false,event)">None</button></span></div>'
          + '<div class="wbs-cf-list"></div>'
        : '')
    + '<div class="wbs-cf-foot" hidden><span class="wbs-cf-foot-n"></span><button type="button" class="wbs-cf-clear">Clear all</button></div>';
  box.addEventListener('mousedown', function (e) { e.stopPropagation(); });
  box.addEventListener('click', function (e) { e.stopPropagation(); });
  var inp = box.querySelector('.wbs-cf-inp');
  inp.value = _wbsColText[key] || '';
  inp.addEventListener('input', function () {
    if (inp.value.trim()) _wbsColText[key] = inp.value; else delete _wbsColText[key];
    clearTimeout(_wbsCfTimer);
    _wbsCfTimer = setTimeout(function () { _wbsCfTimer = null; wbsRefreshTree(); }, 120);
  });
  inp.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); wbsCfClose(); }
  });
  box.querySelector('.wbs-cf-x').addEventListener('click', function () {
    inp.value = '';
    delete _wbsColText[key];
    clearTimeout(_wbsCfTimer); _wbsCfTimer = null;
    wbsRefreshTree();
    inp.focus();
  });
  box.querySelector('.wbs-cf-clear').addEventListener('click', function () {
    _wbsColText = {}; _wbsColFilters = {};
    inp.value = '';
    clearTimeout(_wbsCfTimer); _wbsCfTimer = null;
    wbsRefreshTree();
    inp.focus();
  });
  document.body.appendChild(box);
  wbsCfSync();
  inp.focus();
  try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {}
}
// 닫기 — 칠 것이 남아 있으면 먼저 반영한다
function wbsCfClose() {
  var box = document.getElementById('wbs-cf');
  _wbsCfKey = null;
  if (box) box.remove();
  document.querySelectorAll('#wbs-root .wbs-head-cell.is-cf').forEach(function (c) { c.classList.remove('is-cf'); });
  if (_wbsCfTimer) { clearTimeout(_wbsCfTimer); _wbsCfTimer = null; wbsRefreshTree(); }
}
// 트리를 다시 그린 뒤: 건수 · ✕ · 체크 목록 · 머리글 표시 · 자리를 맞춘다 (입력칸은 건드리지 않는다)
function wbsCfSync() {
  var box = document.getElementById('wbs-cf');
  if (!box || !_wbsCfKey) { if (box) box.remove(); _wbsCfKey = null; return; }
  var key = _wbsCfKey;
  var cell = document.getElementById('wbs-th-' + key);
  if (!cell) { wbsCfClose(); return; }   // 칸을 숨겼거나 다른 화면으로 갔다
  cell.classList.add('is-cf');
  box.querySelector('.wbs-cf-n').textContent = _wbsShownN + ' tasks';
  box.querySelector('.wbs-cf-x').hidden = !_wbsColText[key];
  var list = box.querySelector('.wbs-cf-list');
  if (list) { var st = list.scrollTop; list.innerHTML = wbsCfListHtml(key); list.scrollTop = st; }
  var other = wbsCfOtherN(key), foot = box.querySelector('.wbs-cf-foot');
  foot.hidden = !other;
  if (other) box.querySelector('.wbs-cf-foot-n').textContent = 'Other filters: ' + other;
  wbsCfPlace();
}
function wbsCfPlace() {
  var box = document.getElementById('wbs-cf');
  var cell = _wbsCfKey ? document.getElementById('wbs-th-' + _wbsCfKey) : null;
  if (!box || !cell) return;
  var r = cell.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight;
  var x = Math.max(8, Math.min(window.innerWidth - bw - 8, r.left));
  var y = r.bottom + 4;
  if (y + bh > window.innerHeight - 8) y = Math.max(8, r.top - bh - 4);
  box.style.left = Math.round(x) + 'px';
  box.style.top = Math.round(y) + 'px';
}
// 바깥 누르기 · Esc 로 닫는다. 같은 머리글을 누르면 그 click 이 닫는다(wbsColFilterOpen).
document.addEventListener('mousedown', function (e) {
  if (!_wbsCfKey) return;
  var box = document.getElementById('wbs-cf'), cell = document.getElementById('wbs-th-' + _wbsCfKey);
  if ((box && box.contains(e.target)) || (cell && cell.contains(e.target))) return;
  wbsCfClose();
}, true);
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && _wbsCfKey) { e.stopPropagation(); wbsCfClose(); }
}, true);
document.addEventListener('scroll', function () { if (_wbsCfKey) wbsCfPlace(); }, true);
window.addEventListener('resize', function () { if (_wbsCfKey) wbsCfPlace(); });

// 헤더 셀: 셀(이름)을 누르면 글자 필터 창(wbsColFilterOpen), 오른쪽 ▲▼ = 정렬, 이름을 끌면 칸 순서
function wbsHeadCell(key, label, cls, filterable) {
  var upOn = (_wbsSort.key === key && _wbsSort.dir === 'asc');
  var dnOn = (_wbsSort.key === key && _wbsSort.dir === 'desc');
  var filterOn = wbsCfActive(key);
  var tip = (filterOn && wbsCfWords(key) ? 'Filter: ' + String(_wbsColText[key]).trim() + '\n' : '')
    + 'Click to filter' + (filterable ? ' · drag to reorder' : '');
  // 오른쪽 컬럼(filterable)만 드래그로 순서를 바꾼다 — Section 칸은 자리가 고정
  var labelHtml = '<span class="bd-th-label' + (filterOn ? ' bd-filter-on' : '') + '"'
    + (filterable ? ' draggable="true" ondragstart="wbsColDragStart(\'' + key + '\',event)"' : '')
    + '>' + label + '</span>';
  var thAttrs = ' title="' + wbsEsc(tip).replace(/"/g, '&quot;') + '" onclick="wbsColFilterOpen(\'' + key + '\',event)"'
    + (filterable ? ' ondragover="wbsColDragOver(event)" ondrop="wbsColDrop(\'' + key + '\',event)"' : '');
  return '<span class="' + cls + ' wbs-head-cell' + (_wbsCfKey === key ? ' is-cf' : '') + '" id="wbs-th-' + key + '" style="position:relative;"' + thAttrs + '>'
    + labelHtml
    + '<span class="bd-sortbtns">'
    + '<button class="bd-sortbtn' + (upOn ? ' on' : '') + '" title="Ascending" onclick="wbsSetSort(\'' + key + '\',\'asc\',event)">▲</button>'
    + '<button class="bd-sortbtn' + (dnOn ? ' on' : '') + '" title="Descending" onclick="wbsSetSort(\'' + key + '\',\'desc\',event)">▼</button>'
    + '</span>'
    + '</span>';
}

// 컬럼 머리글 행
function wbsHeaderRow() {
  return '<div class="wbs-row wbs-header-row">'
    + '<span class="wbs-tog-empty"></span>'
    // 표시할 칸 고르기(☰)는 Section 머리글 칸의 오른쪽 끝 — 칸을 많이 켜 트리가 옆으로 밀려도 보인다
    + wbsHeadCell('item', 'Section', 'wbs-sec-label wbs-head-label', false).replace(/<\/span>$/,
        '<button type="button" class="wbs-colpick-btn' + (_wbsColPickOpen ? ' on' : '') + '" title="Properties" aria-label="Properties" onclick="wbsToggleColPick(event)">'
        + '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button></span>')
    + wbsOrderedCols().map(function(c) {
        return wbsHeadCell(c.key, c.label, 'wbs-colhead ' + c.cls, true);
      }).join('')
    + '<span class="wbs-count-spacer"></span>'
    + '</div>';
}

// 표시할 칸 고르기 (2026-11-27)
var _wbsColPickOpen = false;
function wbsColPickHtml() {
  return '<div class="wbs-colpick-h">Properties</div>'
    + wbsAllOrderedCols().map(function (c) {
        return '<label class="todo-colpick-item"><input type="checkbox"' + (wbsColVisible(c.key) ? ' checked' : '')
          + ' onchange="wbsColPickToggle(\'' + c.key + '\', this.checked)"><span>' + wbsEsc(c.label) + '</span>'
          + (c.edit ? '<em class="wbs-colpick-ed">Editable</em>' : '') + '</label>';
      }).join('')
    + '';
}
function wbsOpenColPick() {
  var btn = document.querySelector('#wbs-root .wbs-colpick-btn');
  if (!btn) { wbsCloseColPick(); return; }
  var p = document.getElementById('wbs-colpick');
  if (!p) {
    p = document.createElement('div');
    p.id = 'wbs-colpick';
    p.className = 'wbs-colpick-panel';
    p.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    p.addEventListener('click', function (e) { e.stopPropagation(); });
    document.body.appendChild(p);
  }
  p.innerHTML = wbsColPickHtml();
  var r = btn.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
  p.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
  p.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, r.bottom + 4)) + 'px';
  btn.classList.add('on');
}
function wbsCloseColPick() {
  _wbsColPickOpen = false;
  var p = document.getElementById('wbs-colpick');
  if (p) p.remove();
  var btn = document.querySelector('#wbs-root .wbs-colpick-btn');
  if (btn) btn.classList.remove('on');
}
function wbsToggleColPick(ev) {
  if (ev) ev.stopPropagation();
  if (_wbsColPickOpen) { wbsCloseColPick(); return; }
  _wbsColPickOpen = true;
  wbsOpenColPick();
}
function wbsColPickToggle(key, on) {
  wbsSetColVisible(key, on);
  // 숨기는 칸의 필터는 푼다 — 머리글이 없으면 무엇으로 걸러졌는지 보이지도, 지울 수도 없다
  if (!on) { delete _wbsColText[key]; delete _wbsColFilters[key]; }
  wbsRefreshTree();
  if (_wbsColPickOpen) wbsOpenColPick();
}
document.addEventListener('click', function (e) {
  if (!_wbsColPickOpen) return;
  if (e.target && e.target.closest && e.target.closest('#wbs-colpick, .wbs-colpick-btn')) return;
  wbsCloseColPick();
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && _wbsColPickOpen) wbsCloseColPick(); });

// 컬럼 너비 드래그 조정 (Linked Task / Start / Due / Status — localStorage 저장)
function wbsAttachColResize() {
  var root = document.getElementById('wbs-root');
  if (!root || typeof TLColResize === 'undefined') return;
  wbsAttachSecResize();
  TLColResize.flex(root, root, 'wbsColW', [
    { key: 'prev',   headSel: '#wbs-th-prev',   varName: '--wbs-w-prev',   min: 80 },
    { key: 'next',   headSel: '#wbs-th-next',   varName: '--wbs-w-next',   min: 80 },
    { key: 'start',  headSel: '#wbs-th-start',  varName: '--wbs-w-start',  min: 64 },
    { key: 'due',    headSel: '#wbs-th-due',    varName: '--wbs-w-due',    min: 64 },
    { key: 'status', headSel: '#wbs-th-status', varName: '--wbs-w-status', min: 64 },
    { key: 'project',  headSel: '#wbs-th-project',  varName: '--wbs-w-project',  min: 70 },
    { key: 'progress', headSel: '#wbs-th-progress', varName: '--wbs-w-progress', min: 48 },
    { key: 'work',     headSel: '#wbs-th-work',     varName: '--wbs-w-work',     min: 56 },
    { key: 'donedate', headSel: '#wbs-th-donedate', varName: '--wbs-w-donedate', min: 64 },
    { key: 'coworker', headSel: '#wbs-th-coworker', varName: '--wbs-w-coworker', min: 70 },
    { key: 'upstream', headSel: '#wbs-th-upstream', varName: '--wbs-w-upstream', min: 70 },
    { key: 'memo',     headSel: '#wbs-th-memo',     varName: '--wbs-w-memo',     min: 80 },
  ]);
}

function getTaskStatus(task) {
  if (task.completed) return 'done';                                              // 완료
  if (Array.isArray(task.steps) && task.steps.some(function(s){ return s.completed; })) return 'inprogress';  // TO-DO 일부 완료 = 진행중
  return 'todo';                                                                  // 미시작
}

function wbsBadge(status) {
  var labels = { done: 'DONE', inprogress: 'IN PROGRESS', todo: 'TO DO' };
  return '<span class="wbs-badge ' + status + '">' + (labels[status] || status) + '</span>';
}

// ── Status 뱃지 (앱 공통 상태값: 대기/진행/중단/완료/취소) ──
//  색으로 상태를 구분한다 — 대기 회색 · 진행 초록 · 완료 파랑 · 중단 빨강.
//  값은 theme.css 의 --st-* 토큰(라이트/다크 각각 정의)을 쓴다.
var WBS_STATUS_COLORS = {
  '대기': 'var(--st-wait)',
  '진행': 'var(--st-run)',
  '중단': 'var(--st-stop)',
  '완료': 'var(--st-done)',
  '취소': 'var(--st-cancel)',
};

function wbsStatusBadge(label) {
  var c = WBS_STATUS_COLORS[label] || 'var(--st-wait)';
  return '<span class="wbs-status-text" style="color:' + c + ';font-weight:600;">' + (typeof tlStatusLabel === 'function' ? tlStatusLabel(label) : label) + '</span>';
}

// TASK 자체 상태값 기준 (완료 체크 우선, 없으면 task.status, 기본 대기)
function wbsTaskStatusLabel(task) {
  return task.completed ? '완료' : (task.status || '대기');
}

// 그룹(SECTION/Section/Project) 롤업: 전부 완료=완료, 일부 진행=진행, 그 외 대기
function wbsRollupStatus(taskArr) {
  var total = taskArr.length;
  if (!total) return '대기';
  var done = 0, active = 0;
  taskArr.forEach(function(t){
    var s = wbsTaskStatusLabel(t);
    if (s === '완료') done++;
    else if (s === '진행' || s === '중단') active++;
  });
  if (done === total) return '완료';
  if (done > 0 || active > 0) return '진행';
  return '대기';
}

// 완료 개수 (롤업 카운트용)
function wbsDoneCount(taskArr) {
  return taskArr.filter(function(t){ return wbsTaskStatusLabel(t) === '완료'; }).length;
}

function wbsEsc(s) {
  return s ? String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') : '';
}

// ── 이벤트 위임 ──
// TASK / TO-DO 클릭 → 공통 TASK 상세 패널(openDetailPanel)로 연결

document.addEventListener('click', function(e) {
  // WBS 페이지가 아니면 무시
  if (typeof currentMenu !== 'undefined' && currentMenu !== 'wbs') return;
  // 고칠 수 있는 칸 (2026-11-27)
  var edCell = e.target.closest && e.target.closest('[data-wbs-ed]');
  if (edCell && edCell.closest('#wbs-root')) { e.stopPropagation(); wbsEditCell(edCell); return; }

  // 접기/펼치기
  var togRow = e.target.closest('[data-wbs-toggle]');
  if (togRow && !e.target.closest('[data-wbs-task]') && !e.target.closest('[data-wbs-open]') && !e.target.closest('[data-wbs-step-cb]') && !e.target.closest('[data-wbs-step-edit]')) {
    wbsToggle(togRow.dataset.wbsToggle);
    return;
  }
  // 할 일 체크박스
  var cb = e.target.closest('[data-wbs-task]');
  if (cb) {
    e.stopPropagation();
    var taskId = parseInt(cb.dataset.wbsTask);
    if (typeof toggleComplete === 'function') toggleComplete(taskId);
    renderWbsView();   // STATUS·체크박스·롤업 즉시 갱신
    return;
  }
  // 할 일 텍스트 → 공통 TASK 상세 패널 열기
  var openBtn = e.target.closest('[data-wbs-open]');
  if (openBtn) {
    e.stopPropagation();
    if (typeof openDetailPanel === 'function') openDetailPanel(parseInt(openBtn.dataset.wbsOpen));
    return;
  }
  // 단계 체크박스
  var stepCb = e.target.closest('[data-wbs-step-cb]');
  if (stepCb) {
    e.stopPropagation();
    var parts = stepCb.dataset.wbsStepCb.split(':');
    wbsToggleStep(parseInt(parts[0]), parseInt(parts[1]));
    return;
  }
  // 단계(TO-DO) 텍스트 → 상위 TASK 상세 패널 열기
  var stepEdit = e.target.closest('[data-wbs-step-edit]');
  if (stepEdit) {
    e.stopPropagation();
    var sParts = stepEdit.dataset.wbsStepEdit.split(':');
    // 상위 Task 창 + 그 오른쪽 To Do 창 (2026-11-26 3분할, layout.js)
    if (typeof tlOpenStep === 'function') tlOpenStep(parseInt(sParts[0]), parseInt(sParts[1]));
    else if (typeof openDetailPanel === 'function') openDetailPanel(parseInt(sParts[0]));
    return;
  }
});

// ============================================================
//  ✎ 칸에서 바로 고치기 (2026-11-27, 사용자 요청)
//  Status → 목록에서 고르기 · Start/Due → 날짜(YYYY-MM-DD) · Coworker/UpStream → 쉼표로 여러 개 · Memo → 글.
//  Enter 저장 · Esc 취소 · 바깥 누르기 = 저장(Status 는 고르면 바로).
//  Status 를 '완료' 로 고르면 완료 체크(목록 체크와 같은 규칙 toggleComplete · toggleStep)를 하고,
//  완료된 것을 다른 상태로 고르면 완료를 푼 뒤 그 상태로 둔다 — WBS 의 Status 칸은 완료 체크를 그대로 보여 주기 때문이다.
//  시간 · 막대 등 날짜 밖의 값은 그대로 둔다(날짜만 바꾼다).
// ============================================================
var WBS_ED_STATUS = ['대기', '진행', '중단', '완료', '취소'];
function wbsEdFind(ref) {
  var p = String(ref).split(':');   // t:taskId:key | s:taskId:stepId:key
  var task = (typeof tasks !== 'undefined') ? tasks.find(function (x) { return String(x.id) === p[1]; }) : null;
  if (!task) return null;
  if (p[0] === 't') return { kind: 'task', task: task, obj: task, key: p[2] };
  var step = (task.steps || []).find(function (s) { return String(s.id) === p[2]; });
  return step ? { kind: 'step', task: task, obj: step, key: p[3] } : null;
}
function wbsEdClose() {
  var el = document.getElementById('wbs-ed');
  if (el) el.remove();
  document.querySelectorAll('.wbs-ed-cell.is-editing').forEach(function (c) { c.classList.remove('is-editing'); });
}
function wbsEdPlace(box, cell, minW) {
  var r = cell.getBoundingClientRect();
  document.body.appendChild(box);
  var w = Math.max(minW || 0, r.width);
  box.style.minWidth = w + 'px';
  var bw = box.offsetWidth, bh = box.offsetHeight;
  var x = Math.max(8, Math.min(window.innerWidth - bw - 8, r.left));
  var y = r.bottom + 4;
  if (y + bh > window.innerHeight - 8) y = Math.max(8, r.top - bh - 4);
  box.style.left = x + 'px';
  box.style.top = y + 'px';
}
function wbsEditCell(cell) {
  wbsEdClose();
  var f = wbsEdFind(cell.dataset.wbsEd);
  if (!f) return;
  cell.classList.add('is-editing');
  var box = document.createElement('div');
  box.id = 'wbs-ed';
  box.className = 'wbs-ed';
  box.dataset.ref = cell.dataset.wbsEd;
  if (f.key === 'status') {
    var cur = f.kind === 'task' ? wbsTaskStatusLabel(f.task) : (f.obj.completed ? '완료' : '대기');
    var opts = f.kind === 'task' ? WBS_ED_STATUS : ['대기', '완료'];
    box.innerHTML = opts.map(function (s) {
      return '<button type="button" class="wbs-ed-opt' + (s === cur ? ' is-on' : '') + '" data-v="' + s + '">' + wbsStatusBadge(s) + '</button>';
    }).join('');
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-v]');
      if (!b) return;
      e.stopPropagation();
      wbsEdClose();
      wbsApplyStatus(f, b.dataset.v);
    });
    wbsEdPlace(box, cell, 110);
    var on = box.querySelector('.is-on') || box.querySelector('button');
    if (on) on.focus();
    return;
  }
  if (f.key === 'prev' || f.key === 'next') { wbsEditLinks(f, cell, box); return; }
  var isDate = f.key === 'start' || f.key === 'due';
  var isMemo = f.key === 'memo';
  var val = '';
  if (isDate) { var iso = f.key === 'start' ? f.obj.startDate : f.obj.dueDateTime; val = iso ? wbsFmtDate(iso) : ''; }
  else if (f.key === 'coworker') val = (f.obj.assignees || []).join(', ');
  else if (f.key === 'upstream') val = (f.obj.upstreamDepts || []).join(', ');
  else if (isMemo) val = f.obj.notes || '';
  box.innerHTML = (isMemo
      ? '<textarea class="wbs-ed-inp wbs-ed-ta" rows="4" aria-label="Memo"></textarea>'
      : '<input type="text" class="wbs-ed-inp" ' + (isDate ? 'inputmode="numeric" maxlength="10" aria-label="Date YYYY-MM-DD"' : 'aria-label="Comma-separated"') + '>')
    + '<div class="wbs-ed-hint">' + (isDate ? '' : isMemo ? '' : '') + '</div>';
  var inp = box.querySelector('.wbs-ed-inp');
  inp.value = val;
  if (isDate && typeof mdtDateMask === 'function') inp.addEventListener('input', function () { mdtDateMask(inp); });
  var done = false;
  function commit() {
    if (done) return; done = true;
    var v = inp.value;
    wbsEdClose();
    wbsApplyText(f, v, val);
  }
  function cancel() { if (done) return; done = true; wbsEdClose(); }
  inp.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); return; }
    if (e.key === 'Enter' && (!isMemo || (typeof tlEnterSubmits === 'function' ? tlEnterSubmits(e) : !e.shiftKey))) { e.preventDefault(); commit(); }
  });
  box._commit = commit;
  wbsEdPlace(box, cell, isMemo ? 280 : (isDate ? 150 : 200));
  inp.focus();
  try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {}
}
// 바깥을 누르면 글 칸은 저장하고 닫는다
document.addEventListener('mousedown', function (e) {
  var box = document.getElementById('wbs-ed');
  if (!box || box.contains(e.target)) return;
  if (box._commit) box._commit(); else wbsEdClose();
}, true);
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && document.getElementById('wbs-ed')) { e.stopPropagation(); wbsEdClose(); }
}, true);

// 선행 · 후행 고치기 (2026-11-27 사용자 요청 — 둘 이상 걸린 Task 를 패널에서 고칠 수 없었다)
//  걸린 것마다 이름표 + ✕(바로 끊기), 아래 목록에서 고르면 바로 건다. 양쪽 Task 를 함께 맞추고 저장한다(script.js taskLinkSet).
//  목록 = 같은 Project → 안 끝난 Task → 끝난 Task 묶음. 고칠 때마다 창을 다시 그려 열어 둔다(Esc · 바깥 누르기로 닫기).
function wbsLinkOptionsHtml(task, dir) {
  var have = (dir === 'prev' ? task.prevTaskIds : task.nextTaskIds) || [];
  var a = task.mdtAction, same = [], open = [], done = [];
  tasks.forEach(function (o) {
    if (o.id === task.id || have.indexOf(o.id) !== -1) return;
    var sameProj = a && o.mdtAction && a.actionId != null && o.mdtAction.year === a.year && o.mdtAction.sgId === a.sgId && o.mdtAction.actionId === a.actionId;
    (sameProj ? same : (o.completed ? done : open)).push(o);
  });
  function opt(o) { return '<option value="' + o.id + '">' + wbsEsc(wbsLinkedName(o.id).slice(0, 40)) + '</option>'; }
  function grp(label, arr) { return arr.length ? '<optgroup label="' + label + '">' + arr.map(opt).join('') + '</optgroup>' : ''; }
  return '<option value="">+ ' + (dir === 'prev' ? 'Before' : 'After') + '</option>'
    + grp('Same project', same) + grp('Open', open) + grp('Done', done);
}
function wbsEditLinks(f, cell, box) {
  var dir = f.key, task = f.task;
  var ids = (dir === 'prev' ? task.prevTaskIds : task.nextTaskIds) || [];
  box.classList.add('wbs-ed-links');
  box.innerHTML = '<div class="wbs-ed-lhead">' + (dir === 'prev' ? 'Before' : 'After') + '</div>'
    + (ids.length ? ids.map(function (id) {
        var o = tasks.find(function (x) { return x.id === id; });
        var name = o ? wbsLinkedName(id) : '(Deleted task)';
        return '<div class="wbs-ed-link' + (o && o.completed ? ' is-done' : '') + '"><span class="wbs-ed-link-tx" title="' + wbsEsc(name) + '">' + wbsEsc(name) + '</span>'
          + '<button type="button" class="wbs-ed-link-x" data-x="' + id + '" title="Unlink" aria-label="Unlink">✕</button></div>';
      }).join('') : '')
    + '<select class="wbs-ed-inp wbs-ed-sel" aria-label="Link a task">' + wbsLinkOptionsHtml(task, dir) + '</select>'
    + '<div class="wbs-ed-hint" hidden>' + (dir === 'prev' ? '후행' : '선행') + '</div>';
  var ref = cell.dataset.wbsEd;
  function after() {
    renderWbsView();
    var c = document.querySelector('[data-wbs-ed="' + ref + '"]');
    if (c) wbsEditCell(c);
  }
  box.addEventListener('click', function (e) {
    var x = e.target.closest('[data-x]');
    if (!x) return;
    e.stopPropagation();
    if (typeof taskLinkSet === 'function' && taskLinkSet(task.id, dir, Number(x.dataset.x), false)) after();
  });
  var sel = box.querySelector('.wbs-ed-sel');
  sel.addEventListener('change', function () {
    var v = Number(sel.value);
    if (v && typeof taskLinkSet === 'function' && taskLinkSet(task.id, dir, v, true)) after();
  });
  wbsEdPlace(box, cell, 240);
  sel.focus();
}

function wbsApplyStatus(f, s) {
  if (f.kind === 'step') {
    var want = s === '완료';
    if (!!f.obj.completed !== want) { wbsToggleStep(f.task.id, f.obj.id); return; }
    return;
  }
  var t = f.task;
  if (s === '완료') {
    if (!t.completed && typeof toggleComplete === 'function') toggleComplete(t.id);   // 체크 → status '완료'
  } else {
    if (t.completed && typeof toggleComplete === 'function') toggleComplete(t.id);    // 완료 풀기
    t.status = s;
    if (typeof saveTasks === 'function') saveTasks();
  }
  renderWbsView();
}
function wbsApplyText(f, v, before) {
  var o = f.obj, key = f.key;
  v = String(v == null ? '' : v);
  if (key === 'start' || key === 'due') {
    v = v.trim();
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { if (typeof showNbToast === 'function') showNbToast('Use YYYY-MM-DD'); return; }
    if (v === before) return;
    var field = key === 'start' ? 'startDate' : 'dueDateTime';
    if (!v) {
      delete o[field];
      if (key === 'start') delete o.startHasTime; else o.hasTime = false;
    } else {
      var old = o[field] ? String(o[field]) : '';
      o[field] = v + (old.length > 10 ? old.slice(10) : 'T09:00:00');   // 시각은 그대로 둔다
    }
  } else if (key === 'coworker' || key === 'upstream') {
    var arr = v.split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (arr.join(', ') === before) return;
    if (key === 'coworker') o.assignees = arr; else o.upstreamDepts = arr;
  } else if (key === 'memo') {
    if (v === before) return;
    o.notes = v;
  } else return;
  if (typeof saveTasks === 'function') saveTasks();
  renderWbsView();
}

function wbsToggle(nodeId) {
  _wbsOpen[nodeId] = !_wbsOpen[nodeId];
  var children = document.getElementById(nodeId);
  var tog = document.getElementById('tog-' + nodeId);
  if (!children) return;
  children.style.display = _wbsOpen[nodeId] ? 'block' : 'none';
  if (tog) tog.textContent = _wbsOpen[nodeId] ? '▼' : '▶';
}

// 완료 규칙([YYMMDD]·completedAt)은 toggleStep 에 있다. 여기서 따로 쓰면 WBS 에서 끝낸 To Do 만
//  완료 날짜가 없어 Work Diary 등에서 빠진다 (2026-11-04). 할 일 체크가 toggleComplete 를 쓰는 것과 같다.
function wbsToggleStep(taskId, stepId) {
  if (typeof toggleStep === 'function') toggleStep(taskId, stepId);
  renderWbsView();   // 체크박스·STATUS·롤업 즉시 갱신
}

// ── 트리 빌드 (만다라트 연도별 Section → Project → TASK → TO-DO) ──
//  ▸ 상위 = 만다라트 subGoal(Section), 하위 = action(Project)
//  ▸ 해당 연도 만다라트 순서대로, "항목(Task)이 있는 가지"만 표시
function buildWbsTree() {
  _wbsCfMemo = {}; _wbsShownN = 0;
  if (typeof tasks === 'undefined' || !tasks.length)
    return '';

  var filtered = tasks.filter(function(t) {
    if (!(wbsTaskPassesFilter(t) && wbsMatchesSearch(t) && wbsPassesColFilters(t) && wbsPassesTitleFilter(t))) return false;
    var cf = wbsCfTaskState(t);   // 머리글 글자 필터
    if (!cf) return false;
    _wbsCfMemo[t.id] = cf;
    return true;
  });
  _wbsShownN = filtered.length;
  if (!filtered.length)
    return wbsHeaderRow() + '';

  // groups[sgKey][actionKey] = [task, ...]  (sgKey = 만다라트 subGoal id, actionKey = action id)
  var groups = {};
  filtered.forEach(function(task) {
    var sgId = wbsTaskSgId(task);
    var sk = (sgId != null) ? String(sgId) : '_';
    var ak = (task.mdtAction && task.mdtAction.actionId) ? String(task.mdtAction.actionId) : '_';
    if (!groups[sk])     groups[sk]     = {};
    if (!groups[sk][ak]) groups[sk][ak] = [];
    groups[sk][ak].push(task);
  });

  // 표시 순서: 해당 연도 만다라트에서 끌어 정한 Section 순서(mdtSectionsOrdered) → (없는 sgId는 뒤에 숫자순) → 미분류
  var mdt = wbsLiveMdt();
  var order = [];
  if (mdt && Array.isArray(mdt.subGoals)) {
    mdtSectionsOrdered(mdt).forEach(function(sg) { if (groups[String(sg.id)]) order.push(String(sg.id)); });
  }
  Object.keys(groups).filter(function(k){ return k !== '_' && order.indexOf(k) === -1; })
    .sort(function(a,b){ return +a - +b; })
    .forEach(function(k){ order.push(k); });

  var html = wbsHeaderRow();
  order.forEach(function(sk) {
    var sgId = parseInt(sk, 10);
    var lk = sgId - 1;   // subGoal.id = 라이프휠/섹션 인덱스 + 1 (드롭 대상 유지)
    var first = Object.values(groups[sk])[0];
    var firstTask = first ? first[0] : null;
    var stored = (firstTask && firstTask.mdtGoal) ? firstTask.mdtGoal.text : '';
    html += renderWbsCoreGroup('sg-' + sk, wbsGoalText(sgId, stored, wbsTaskYear(firstTask)), groups[sk], lk, sgId);
  });
  if (groups['_']) html += renderWbsCoreGroup('sg-none', 'No section', groups['_'], '_', null);
  return html || '';
}

// 1단계: SECTION
function renderWbsSection(nodeId, label, sgGroups, lk) {
  if (_wbsOpen[nodeId] === undefined) _wbsOpen[nodeId] = true;
  var open = _wbsOpen[nodeId];
  var inner = '';
  // 미분류(Section 없음) 그룹
  if (sgGroups['_']) inner += renderWbsCoreGroup(nodeId + '-none', 'No section', sgGroups['_'], lk);
  Object.keys(sgGroups).filter(function(k){ return k !== '_'; }).forEach(function(sk) {
    var actionGroups = sgGroups[sk];
    var first = Object.values(actionGroups)[0];
    var firstTask = first ? first[0] : null;
    var stored = (firstTask && firstTask.mdtGoal) ? firstTask.mdtGoal.text : '';
    var coreLabel = wbsGoalText(parseInt(sk), stored, wbsTaskYear(firstTask));   // 작업 연도 기준 목표명
    inner += renderWbsCoreGroup(nodeId + '-' + sk, coreLabel, actionGroups, lk, parseInt(sk));
  });
  var secTasks = [];
  Object.keys(sgGroups).forEach(function(sk){
    Object.keys(sgGroups[sk]).forEach(function(ak){ secTasks = secTasks.concat(sgGroups[sk][ak]); });
  });
  var secDone = wbsDoneCount(secTasks);
  var secTotal = secTasks.length;
  return '<div class="wbs-section-node">'
    + '<div class="wbs-row wbs-section-row" data-wbs-toggle="' + nodeId + '" data-wbs-drop-lk="' + lk + '">'
    + '<span class="wbs-tog" id="tog-' + nodeId + '">' + (open?'▼':'▶') + '</span>'
    + '<span class="wbs-sec-label">' + wbsEsc(label) + '</span>'
    + wbsColsHtml({ status: wbsStatusCell(wbsStatusBadge(wbsRollupStatus(secTasks))) })
    + '<span class="wbs-count">' + secDone + '/' + secTotal + '</span>'
    + '</div>'
    + '<div class="wbs-children" id="' + nodeId + '" style="display:' + (open?'block':'none') + ';">'
    + inner + '</div></div>';
}

// 2단계: Section (mandalart subGoal)
function renderWbsCoreGroup(nodeId, label, actionGroups, lk, sgId) {
  if (_wbsOpen[nodeId] === undefined) _wbsOpen[nodeId] = true;
  var open = _wbsOpen[nodeId];
  var allTasksEarly = [].concat.apply([], Object.values(actionGroups));
  var firstT = allTasksEarly[0] || null;
  var dropYear = wbsTaskYear(firstT);
  var sgText = (firstT && firstT.mdtGoal && firstT.mdtGoal.text) ? firstT.mdtGoal.text : '';
  var dropAttrs = ' data-wbs-drop-sgid="' + (sgId != null ? sgId : '') + '"'
    + ' data-wbs-drop-year="' + (dropYear != null ? dropYear : '') + '"'
    + ' data-wbs-drop-sgtext="' + encodeURIComponent(sgText || '') + '"';
  var inner = '';
  if (actionGroups['_']) inner += renderWbsActionGroup(nodeId + '-none', 'No project', actionGroups['_'], lk, '_', '', sgId, dropYear, sgText);
  Object.keys(actionGroups).filter(function(k){ return k !== '_'; }).forEach(function(ak) {
    var taskArr = actionGroups[ak];
    var first = taskArr[0];
    var stored = (first && first.mdtAction) ? first.mdtAction.text : '';
    var akText = wbsActionText(sgId, parseInt(ak), stored, wbsTaskYear(first));   // 작업 연도 기준 실행과제명
    inner += renderWbsActionGroup(nodeId + '-' + ak, akText, taskArr, lk, ak, akText, sgId, dropYear, sgText);
  });
  var allTasks = allTasksEarly;
  var done  = wbsDoneCount(allTasks);
  var total = allTasks.length;
  return '<div class="wbs-core-node">'
    + '<div class="wbs-row wbs-core-row" data-wbs-toggle="' + nodeId + '" data-wbs-drop-lk="' + lk + '"' + dropAttrs + '>'
    + '<span class="wbs-tog" id="tog-' + nodeId + '">' + (open ? '▼' : '▶') + '</span>'
    + '<span class="wbs-sg-label">' + wbsEsc(label) + '</span>'
    + wbsColsHtml({ status: wbsStatusCell(wbsStatusBadge(wbsRollupStatus(allTasks))) })
    + '<span class="wbs-count">' + done + '/' + total + '</span>'
    + '</div>'
    + '<div class="wbs-children" id="' + nodeId + '" style="display:' + (open ? 'block' : 'none') + ';">'
    + inner + '</div></div>';
}

// 3단계: Project (mandalart action)
function renderWbsActionGroup(nodeId, label, taskArr, lk, ak, akText, sgId, dropYear, sgText) {
  if (_wbsOpen[nodeId] === undefined) _wbsOpen[nodeId] = true;
  var open = _wbsOpen[nodeId];
  var done  = wbsDoneCount(taskArr);
  var total = taskArr.length;
  var inner = wbsSortTasks(taskArr).map(renderWbsTask).join('');
  var dropAttrs = ' data-wbs-drop-sgid="' + (sgId != null ? sgId : '') + '"'
    + ' data-wbs-drop-year="' + (dropYear != null ? dropYear : '') + '"'
    + ' data-wbs-drop-sgtext="' + encodeURIComponent(sgText || '') + '"';
  return '<div class="wbs-action-node">'
    + '<div class="wbs-row wbs-action-row" data-wbs-toggle="' + nodeId + '" data-wbs-drop-lk="' + lk + '" data-wbs-drop-ak="' + ak + '" data-wbs-drop-ak-text="' + encodeURIComponent(akText || '') + '"' + dropAttrs + '>'
    + '<span class="wbs-tog" id="tog-' + nodeId + '">' + (open ? '▼' : '▶') + '</span>'
    + '<span class="wbs-sg-label">' + wbsEsc(label) + '</span>'
    + wbsColsHtml({ status: wbsStatusCell(wbsStatusBadge(wbsRollupStatus(taskArr))) })
    + '<span class="wbs-count">' + done + '/' + total + '</span>'
    + '</div>'
    + '<div class="wbs-children" id="' + nodeId + '" style="display:' + (open ? 'block' : 'none') + ';">'
    + inner + '</div></div>';
}

// Task 이름 — Project 가 Task 의 연도(Start·Due)와 다른 연도면 빨갛게 경고
function wbsTaskTextHtml(task) {
  var bad = (typeof taskProjYearMismatch === 'function') && taskProjYearMismatch(task);
  var tip = bad
    ? 'Project year (' + task.mdtAction.year + ') differs from task dates (' + taskDateYears(task.startDate, task.dueDateTime).join('·') + ')'
    : 'Click to edit';
  return '<span class="wbs-task-text' + (task.completed ? ' done' : '') + (bad ? ' wbs-yr-bad' : '') + '" data-wbs-open="' + task.id + '" title="' + wbsEsc(tip) + '">'
    + (bad ? '⚠️ ' : '') + wbsEsc(task.text) + '</span>';
}

// 4단계: TASK / 5단계: TO-DO (steps)
function renderWbsTask(task) {
  var nodeId   = 'wbs-t-' + task.id;
  // 검색 중이면: Task 자체가 일치하지 않을 때 일치하는 To Do만 표시 + 자동 펼침
  var visSteps = stepsByDue(task.steps);   // 마감일 · 시간 순 (script.js)
  if (_wbsSearch) {
    var q = _wbsSearch.toLowerCase();
    var taskHit = (task.text || '').toLowerCase().indexOf(q) !== -1;
    if (!taskHit) visSteps = visSteps.filter(function(s){ return (s.text || '').toLowerCase().indexOf(q) !== -1; });
  }
  // 머리글 글자 필터가 To Do 로 맞았으면 맞는 To Do 만, 펼쳐서
  var cf = _wbsCfMemo[task.id] || wbsCfTaskState(task) || { steps: null, open: false };
  if (cf.steps) visSteps = visSteps.filter(function (s) { return cf.steps.indexOf(s) !== -1; });
  var hasSteps = visSteps.length > 0;
  if (_wbsOpen[nodeId] === undefined) _wbsOpen[nodeId] = false;
  var open = (_wbsSearch || cf.open) ? true : _wbsOpen[nodeId];
  var stepsHtml = '';
  if (hasSteps) {
    stepsHtml = '<div class="wbs-children wbs-steps" id="' + nodeId + '" style="display:' + (open ? 'block' : 'none') + ';">'
      + visSteps.map(function(step) {
          var cbKey = task.id + ':' + step.id;
          return '<div class="wbs-row wbs-step-row" draggable="true" data-wbs-drag-step="' + cbKey + '">'
            + '<span class="wbs-step-cb" data-wbs-step-cb="' + cbKey + '">' + (step.completed ? '☑' : '☐') + '</span>'
            + '<span class="wbs-step-text' + (step.completed ? ' done' : '') + '" data-wbs-step-edit="' + cbKey + '" title="Click to edit">' + wbsEsc(step.text) + '</span>'
            + wbsColsHtml(wbsStepCells(task, step))
            + '<span class="wbs-count-spacer"></span>'
            + '</div>';
        }).join('')
      + '</div>';
  }
  return '<div class="wbs-task-node">'
    + '<div class="wbs-row wbs-task-row" draggable="true" data-wbs-drag-task="' + task.id + '" data-wbs-drop-task="' + task.id + '">'
    + (hasSteps ? '<span class="wbs-tog" id="tog-' + nodeId + '" data-wbs-toggle="' + nodeId + '">' + (open ? '▼' : '▶') + '</span>' : '<span class="wbs-tog-empty"></span>')
    + '<span class="wbs-cb" data-wbs-task="' + task.id + '">' + (task.completed ? '☑' : '☐') + '</span>'
    + wbsTaskTextHtml(task)
    + wbsColsHtml(wbsTaskCells(task))
    + '<span class="wbs-count-spacer"></span>'
    + '</div>'
    + stepsHtml
    + '</div>';
}

// ── 드래그 앤 드롭 (TASK / TO-DO 이동·복사) ──
// 일반 드래그 = 이동, Ctrl(⌘)+드래그 = 복사
//  · Task → Section · Project 줄 : 그 Section · Project 로 배정
//  · Task → 다른 Task 줄         : 그 Task 의 To Do 가 된다 (2026-12-09, 아래 '🔽 Task → 다른 Task 의 To Do' 절)
//  · To Do → Task 줄             : 그 Task 의 To Do 로

var _wbsDrag = null; // { type:'task', taskId, hasSteps, denyRow } | { type:'step', taskId, stepId }

function wbsAssignTaskSection(task, sgId, dropYear, sgText, lk) {
  if (typeof loadLifeWheel === 'function') loadLifeWheel();
  var hasLk = (lk !== null && lk !== undefined && lk !== '_' && lk !== '');
  if (sgId == null && !hasLk) {
    // 미분류(Section 없음)로 이동
    delete task.lwSection; delete task.lwSectionName; delete task.lwSectionEmoji;
    delete task.mdtGoal;   delete task.mdtAction;
    return;
  }
  // 라이프휠 섹션 인덱스: lk 우선, 없으면 sgId-1
  var idx = hasLk ? parseInt(lk) : (sgId != null ? sgId - 1 : null);
  var secs = (typeof getLwSections === 'function') ? getLwSections() : [];
  var sec = (secs && idx != null) ? secs[idx] : null;
  if (idx != null) {
    task.lwSection = idx;
    task.lwSectionName  = sec ? sec.name  : '';
    task.lwSectionEmoji = sec ? sec.emoji : '';
  }
  // 만다라트 목표(Section): 드롭 대상의 실제 sgId + 연도로 정확히 배정 (인덱스 추정 금지)
  var year = (dropYear != null) ? dropYear
           : ((typeof lwCurrentYear !== 'undefined' && lwCurrentYear) ? lwCurrentYear : new Date().getFullYear());
  var effSgId = (sgId != null) ? sgId : (idx != null ? idx + 1 : null);
  var mdt = (typeof getMdt === 'function') ? getMdt(year) : null;
  var sg  = (mdt && effSgId != null) ? (mdt.subGoals || []).find(function(s){ return s.id === effSgId; }) : null;
  if (effSgId != null) {
    task.mdtGoal = { year: year, sgId: effSgId, text: (sg && sg.text) ? sg.text : (sgText || '') };
  } else {
    delete task.mdtGoal;
  }
  delete task.mdtAction;
}

function wbsAssignTaskAction(task, sgId, dropYear, sgText, lk, actionId, actionText) {
  wbsAssignTaskSection(task, sgId, dropYear, sgText, lk);
  if (actionId === null) { delete task.mdtAction; return; }
  var year = (dropYear != null) ? dropYear
           : ((typeof lwCurrentYear !== 'undefined' && lwCurrentYear) ? lwCurrentYear : new Date().getFullYear());
  var useSgId = (task.mdtGoal && task.mdtGoal.sgId != null) ? task.mdtGoal.sgId : sgId;
  task.mdtAction = { year: year, sgId: useSgId, actionId: actionId, text: actionText || '' };
}

function wbsHandleTaskDrop(taskId, dropEl, isCopy) {
  if (typeof tasks === 'undefined') return;
  var task = tasks.find(function(t){ return t.id === taskId; });
  if (!task) return;
  var lkRaw = dropEl.dataset.wbsDropLk;
  var lk = (lkRaw === '_' || lkRaw === '' || lkRaw === undefined) ? null : parseInt(lkRaw);
  var sgIdRaw = dropEl.dataset.wbsDropSgid;
  var sgId = (sgIdRaw && sgIdRaw !== '' && sgIdRaw !== 'null' && sgIdRaw !== '_') ? parseInt(sgIdRaw) : null;
  var dropYear = dropEl.dataset.wbsDropYear ? parseInt(dropEl.dataset.wbsDropYear) : null;
  var sgText = dropEl.dataset.wbsDropSgtext ? decodeURIComponent(dropEl.dataset.wbsDropSgtext) : '';

  var target = task;
  if (isCopy) {
    target = JSON.parse(JSON.stringify(task));
    target.id = Date.now() + Math.floor(Math.random() * 1000);
    if (Array.isArray(target.steps)) {
      target.steps = target.steps.map(function(s) {
        return Object.assign({}, s, { id: Date.now() + Math.floor(Math.random() * 100000) });
      });
    }
  }

  if (dropEl.dataset.wbsDropAk !== undefined) {
    var akRaw = dropEl.dataset.wbsDropAk;
    var ak = (akRaw === '_' || akRaw === '') ? null : parseInt(akRaw);
    var akText = dropEl.dataset.wbsDropAkText ? decodeURIComponent(dropEl.dataset.wbsDropAkText) : '';
    wbsAssignTaskAction(target, sgId, dropYear, sgText, lk, ak, akText);
  } else {
    wbsAssignTaskSection(target, sgId, dropYear, sgText, lk);
  }

  if (isCopy) tasks.push(target);
  if (typeof saveTasks === 'function') saveTasks();
  renderWbsView();
}

function wbsHandleStepDrop(taskId, stepId, destTaskId, isCopy) {
  if (typeof tasks === 'undefined' || taskId === destTaskId) return;
  var srcTask  = tasks.find(function(t){ return t.id === taskId; });
  var destTask = tasks.find(function(t){ return t.id === destTaskId; });
  if (!srcTask || !destTask || !Array.isArray(srcTask.steps)) return;
  var step = srcTask.steps.find(function(s){ return s.id === stepId; });
  if (!step) return;
  if (!Array.isArray(destTask.steps)) destTask.steps = [];

  if (isCopy) {
    destTask.steps.push(Object.assign({}, step, { id: Date.now() + Math.floor(Math.random() * 100000) }));
  } else {
    srcTask.steps = srcTask.steps.filter(function(s){ return s.id !== stepId; });
    destTask.steps.push(step);
  }
  if (typeof saveTasks === 'function') saveTasks();
  renderWbsView();
}

// ============================================
//  🔽 Task → 다른 Task 의 To Do (2026-12-09 사용자 요청)
// --------------------------------------------
//  WBS 에서 Task 를 다른 Task 줄에 끌어 놓으면 그 Task 의 To Do 가 된다.
//  **옮기는 Task 에 To Do 가 하나도 없을 때만** 된다(완료한 To Do 도 하나로 센다) — To Do 아래에 To Do 를 둘 수 없다.
//  Ctrl(⌘) 놓기 = 복사(원래 Task 는 그대로 두고 To Do 사본만 더한다). 끝난 뒤 알림의 '되돌리기'로 되돌린다.
//
//  Task → To Do 로 옮기는 칸 (wbsStepFromTask)
//   · 이름 · 완료 · 완료일([YYMMDD] · completedAt) · Work Diary 위치(wd*) · 구글 일정 ID(gcalId · gcalIds)
//   · 날짜는 달력에 놓이던 자리 그대로(calpage.js _calTaskPlace 와 같은 규칙):
//       같은 날 시작~마감 시간 → 그 시간이 수행 시간 한 줄 + 마감 = 끝 시각 (일정 가져오기의 새 To Do 와 같다)
//       같은 날 시작 시간만 · Due 없이 Start 만 → 마감 = Start
//       그 밖 → 마감 = Due
//  To Do 에 없는 칸(Memo · Status · Coworker · UpStream · 선행·후행 · Due 와 다른 날의 Start)은 남지 않는다 —
//  하나라도 있으면 옮기기 전에 묻는다. Section · Project 는 To Do 가 새 Task 를 따르므로 묻지 않는다.
//  선행·후행은 상대 Task 에서도 지운다(deleteTaskLinked 와 같다).
//  만다라트 실적에 이 Task 를 연동한 줄은 새 To Do 연동(src:'step')으로 바꿔 실적이 이어진다.
// ============================================
var _wbsUndo = null;      // 마지막 옮기기를 되돌릴 정보 (알림이 떠 있는 동안만)
var _wbsUndoTimer = null;

function _wbsDay(dt) { return dt ? String(dt).slice(0, 10) : ''; }
function _wbsMD(dt) { var d = _wbsDay(dt); return d ? (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)) : ''; }
function _wbsShort(s, n) { s = String(s || '').replace(/^\[\d{6}\] /, ''); n = n || 22; return s.length > n ? s.slice(0, n - 1) + '…' : s; }

// Task 한 개 → To Do 한 줄. { step, lost:[잃는 것 설명] }
function wbsStepFromTask(t) {
  var step = {
    id: Date.now() + Math.floor(Math.random() * 1000),
    text: t.text || '',
    completed: !!t.completed,
    dueDateTime: null, hasTime: false
  };
  if (t.completed && t.completedAt) step.completedAt = t.completedAt;
  ['wdTimed', 'wdLogAt', 'wdDurMin', 'gcalId'].forEach(function (k) { if (t[k] !== undefined && t[k] !== null) step[k] = t[k]; });
  if (Array.isArray(t.gcalIds) && t.gcalIds.length) step.gcalIds = t.gcalIds.slice();
  if (t.calBar) step.calBar = true;   // 달력에 막대

  var lost = [];
  var due = t.dueDateTime || null, start = t.startDate || null;
  var sameDay = !!(due && start && _wbsDay(due) === _wbsDay(start));
  if (sameDay && t.startHasTime && t.hasTime && start < due) {
    step.slots = [{ id: newSlotId(), start: String(start).slice(0, 16) + ':00', end: String(due).slice(0, 16) + ':00' }];
    step.dueDateTime = due; step.hasTime = true;
  } else if ((sameDay && t.startHasTime && !t.hasTime) || (!due && start)) {
    step.dueDateTime = start; step.hasTime = !!t.startHasTime;
  } else if (due) {
    step.dueDateTime = due; step.hasTime = !!t.hasTime;
  }
  if (step.completed) { stepFillSlot(step); stepSyncEnd(step, true); }   // 끝낸 To Do 에는 수행 시간이 하나는 있어야 한다 (2026-12-11)
  if (due && start && !sameDay) lost.push('Start ' + _wbsMD(start) + ' (only due ' + _wbsMD(due) + ' is kept)');

  if (String(t.notes || '').trim()) lost.push('Memo');
  if (!t.completed && t.status && t.status !== '대기' && t.status !== '완료') lost.push('Status ' + t.status);
  var cw = (t.assignees || []).filter(Boolean);
  if (cw.length) lost.push('Coworker ' + cw.join(', '));
  var up = (t.upstreamDepts || []).filter(Boolean);
  if (up.length) lost.push('UpStream ' + up.join(', '));
  var nLink = (t.prevTaskIds || []).length + (t.nextTaskIds || []).length;
  if (nLink) lost.push('Linked tasks: ' + nLink);
  return { step: step, lost: lost };
}

// 만다라트 실적의 Task 연동 줄(src:'task', taskId) → To Do 연동(src:'step'). 바꾼 줄 수
//  (되돌리기는 새 stepId 로 줄을 다시 찾는다 — 그 id 는 이번에 새로 만든 것이라 겹치지 않는다)
function wbsMdtRelinkTask(oldTaskId, newTaskId, stepId) {
  var n = 0;
  var list = (typeof mandalarts !== 'undefined' && Array.isArray(mandalarts)) ? mandalarts : [];
  list.forEach(function (m) {
    (m.subGoals || []).forEach(function (sg) {
      (sg.actions || []).forEach(function (a) {
        (a.resultEntries || []).forEach(function (e) {
          if (!e || e.src !== 'task' || e.taskId !== oldTaskId) return;
          e.src = 'step'; e.taskId = newTaskId; e.stepId = stepId; n++;
        });
        // 습관형 연동(habitLinks — 열쇠가 곧 가리키는 것)도 같이 옮긴다
        var hl = a.habitLinks, ok = 'task:' + oldTaskId;
        if (hl && hl[ok]) {
          hl['step:' + newTaskId + ':' + stepId] = Object.assign({}, hl[ok], { src: 'step', taskId: newTaskId, stepId: stepId });
          delete hl[ok]; n++;
        }
      });
    });
  });
  if (n && typeof saveMandalarts === 'function') saveMandalarts();
  return n;
}

// Task 창이 그 Task 에 열려 있는가
function _wbsPanelOn(id) {
  var p = document.getElementById('right-panel');
  return !!(p && p.classList.contains('open') && typeof rpState !== 'undefined' && rpState.taskId === id);
}

function wbsTaskToStep(srcId, destId, isCopy) {
  if (typeof tasks === 'undefined' || srcId === destId) return;
  var src = tasks.find(function (t) { return t.id === srcId; });
  var dest = tasks.find(function (t) { return t.id === destId; });
  if (!src || !dest) return;
  if (Array.isArray(src.steps) && src.steps.length) {
    showNbToast('A task with to-dos cannot go under another task');
    return;
  }
  var conv = wbsStepFromTask(src), step = conv.step;
  var sName = _wbsShort(src.text), dName = _wbsShort(dest.text);

  // 옮기는 Task 가 Task 창에 열려 있으면 닫는다 — 그 Task 가 없어지므로 저장할 곳이 없다.
  //  저장 안 한 변경이 있으면 잃는 칸 목록에 같이 적어 한 번만 묻는다.
  var srcPanel = !isCopy && _wbsPanelOn(src.id);
  var lost = conv.lost.slice();
  if (srcPanel && rpState.dirty) lost.push('Unsaved changes in the open task panel');
  if (!isCopy && lost.length) {
    var msg = '「' + sName + '” into “' + dName + '” as a to-do.\n\n'
      + 'These will not be kept (to-dos do not have them):\n'
      + lost.map(function (x) { return '· ' + x; }).join('\n')
      + '\n\nMove it? (You can undo right after.)';
    if (!confirm(msg)) return;
  }
  if (srcPanel) { rpState.dirty = false; closeRightPanel(); }

  var undo = { copy: !!isCopy, destId: dest.id, stepId: step.id, src: null, srcIdx: -1, links: [], mdt: 0 };
  if (!Array.isArray(dest.steps)) dest.steps = [];
  dest.steps.push(step);

  if (!isCopy) {
    undo.src = JSON.parse(JSON.stringify(src));
    undo.srcIdx = tasks.indexOf(src);
    // 선행·후행: 상대 Task 쪽에서도 지운다
    tasks.forEach(function (o) {
      ['prevTaskIds', 'nextTaskIds'].forEach(function (k) {
        if (Array.isArray(o[k]) && o[k].indexOf(src.id) !== -1) {
          undo.links.push({ id: o.id, k: k });
          o[k] = o[k].filter(function (x) { return x !== src.id; });
        }
      });
    });
    undo.mdt = wbsMdtRelinkTask(src.id, dest.id, step.id);
    deleteTask(src.id);   // 저장까지 한다
  } else {
    saveTasks();
  }

  // 새 Task 쪽 Task 창이 열려 있으면 그 목록에도 붙인다(저장할 때는 id 로 합쳐진다)
  if (_wbsPanelOn(dest.id) && Array.isArray(rpState.steps)) {
    rpState.steps.push(JSON.parse(JSON.stringify(step)));
    if (typeof rpRefreshSteps === 'function') rpRefreshSteps();
  }

  _wbsOpen['wbs-t-' + dest.id] = true;
  renderWbsView();
  wbsFlashStep(dest.id, step.id);

  _wbsUndo = undo;
  var tail = undo.mdt ? ' · Mandalart results: ' + undo.mdt + ' moved too' : '';
  wbsUndoToast((isCopy ? 'Copied · ' : '') + '「' + sName + '」 → 「' + dName + '”' + tail);
}

function wbsFlashStep(taskId, stepId) {
  var row = document.querySelector('[data-wbs-drag-step="' + taskId + ':' + stepId + '"]');
  if (!row) return;
  try { row.scrollIntoView({ block: 'nearest' }); } catch (e) {}
  row.classList.add('wbs-row-new');
  setTimeout(function () { row.classList.remove('wbs-row-new'); }, 1600);
}

// 되돌리기 단추가 달린 알림 (모양은 notes.js 의 .nb-toast)
function wbsUndoToast(msg) {
  var old = document.getElementById('nb-toast');
  if (old) old.remove();
  clearTimeout(_wbsUndoTimer);
  var t = document.createElement('div');
  t.id = 'nb-toast';
  t.className = 'nb-toast wbs-undo-toast';
  t.innerHTML = '<span class="wbs-undo-msg"></span><button type="button" class="wbs-undo-btn">Undo</button>';
  t.querySelector('.wbs-undo-msg').textContent = msg;
  t.querySelector('.wbs-undo-btn').onclick = function () { wbsUndoTaskToStep(); };
  document.body.appendChild(t);
  setTimeout(function () { t.classList.add('show'); }, 20);
  _wbsUndoTimer = setTimeout(function () {
    _wbsUndo = null;
    t.classList.remove('show');
    setTimeout(function () { t.remove(); }, 300);
  }, 10000);
}

function wbsUndoTaskToStep() {
  var u = _wbsUndo;
  _wbsUndo = null;
  clearTimeout(_wbsUndoTimer);
  var toast = document.getElementById('nb-toast');
  if (toast) toast.remove();
  if (!u || typeof tasks === 'undefined') return;

  var dest = tasks.find(function (t) { return t.id === u.destId; });
  if (dest && Array.isArray(dest.steps)) dest.steps = dest.steps.filter(function (s) { return s.id !== u.stepId; });
  if (_wbsPanelOn(u.destId) && Array.isArray(rpState.steps)) {
    rpState.steps = rpState.steps.filter(function (s) { return s.id !== u.stepId; });
    if (typeof rpRefreshSteps === 'function') rpRefreshSteps();
  }
  if (!u.copy && u.src) {
    if (!tasks.some(function (t) { return t.id === u.src.id; })) {
      tasks.splice(Math.max(0, Math.min(u.srcIdx, tasks.length)), 0, u.src);
    }
    u.links.forEach(function (l) {
      var o = tasks.find(function (t) { return t.id === l.id; });
      if (!o) return;
      if (!Array.isArray(o[l.k])) o[l.k] = [];
      if (o[l.k].indexOf(u.src.id) === -1) o[l.k].push(u.src.id);
    });
    // 만다라트는 그사이 다시 읽혔을 수 있다 — 잡아 둔 객체 대신 새 To Do 를 가리키는 줄을 지금 배열에서 찾는다
    if (u.mdt) {
      var back = 0;
      ((typeof mandalarts !== 'undefined' && Array.isArray(mandalarts)) ? mandalarts : []).forEach(function (m) {
        (m.subGoals || []).forEach(function (sg) {
          (sg.actions || []).forEach(function (a) {
            (a.resultEntries || []).forEach(function (e) {
              if (!e || e.src !== 'step' || e.taskId !== u.destId || e.stepId !== u.stepId) return;
              e.src = 'task'; e.taskId = u.src.id; delete e.stepId; back++;
            });
            var hl = a.habitLinks, sk = 'step:' + u.destId + ':' + u.stepId;
            if (hl && hl[sk]) {
              var he = Object.assign({}, hl[sk], { src: 'task', taskId: u.src.id }); delete he.stepId;
              hl['task:' + u.src.id] = he; delete hl[sk]; back++;
            }
          });
        });
      });
      if (back && typeof saveMandalarts === 'function') saveMandalarts();
    }
  }
  saveTasks();
  if (typeof updateCategoryCounts === 'function') updateCategoryCounts();
  if (currentMenu === 'wbs') renderWbsView();
  showNbToast('Undone');
}

document.addEventListener('dragstart', function(e) {
  var stepHandle = e.target.closest('[data-wbs-drag-step]');
  var taskHandle = e.target.closest('[data-wbs-drag-task]');
  if (stepHandle) {
    var parts = stepHandle.dataset.wbsDragStep.split(':');
    _wbsDrag = { type: 'step', taskId: parseInt(parts[0]), stepId: parseInt(parts[1]) };
    if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('text/plain', 'wbs-step'); }
    stepHandle.classList.add('wbs-dragging');
    return;
  }
  if (taskHandle) {
    var _dtId = parseInt(taskHandle.dataset.wbsDragTask);
    var _dt = (typeof tasks !== 'undefined') ? tasks.find(function (t) { return t.id === _dtId; }) : null;
    _wbsDrag = { type: 'task', taskId: _dtId, hasSteps: !!(_dt && Array.isArray(_dt.steps) && _dt.steps.length), denyRow: null };
    if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('text/plain', 'wbs-task'); }
    taskHandle.classList.add('wbs-dragging');
    return;
  }
});

document.addEventListener('dragover', function(e) {
  if (!_wbsDrag) return;
  var copy = !!(e.ctrlKey || e.metaKey);
  if (_wbsDrag.type === 'task') {
    // 다른 Task 줄 위 = 그 Task 의 To Do 로 (To Do 가 있는 Task 는 못 놓는다 — 줄을 빨갛게, 놓으면 dragend 가 알린다)
    var taskRow = e.target.closest('[data-wbs-drop-task]');
    if (taskRow && e.target.closest('.wbs-task-row') === taskRow) {
      var did = parseInt(taskRow.dataset.wbsDropTask);
      if (did === _wbsDrag.taskId) { _wbsDrag.denyRow = null; return; }
      if (_wbsDrag.hasSteps) {
        taskRow.classList.add('wbs-drop-deny');
        _wbsDrag.denyRow = taskRow;
        return;
      }
      _wbsDrag.denyRow = null;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = copy ? 'copy' : 'move';
      taskRow.classList.add('wbs-drop-target', 'wbs-drop-sub');
      taskRow.setAttribute('data-wbs-sub-label', copy ? '↳ Copy as to-do' : '↳ Move as to-do');
      return;
    }
    _wbsDrag.denyRow = null;
  }
  var dropEl = (_wbsDrag.type === 'task')
    ? e.target.closest('[data-wbs-drop-lk]')
    : e.target.closest('[data-wbs-drop-task]');
  if (dropEl) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = copy ? 'copy' : 'move';
    dropEl.classList.add('wbs-drop-target');
  }
});

document.addEventListener('dragleave', function(e) {
  var el = e.target.closest('[data-wbs-drop-lk], [data-wbs-drop-task]');
  if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) {
    el.classList.remove('wbs-drop-target', 'wbs-drop-sub', 'wbs-drop-deny');
  }
});

document.addEventListener('drop', function(e) {
  if (!_wbsDrag) return;
  var isCopy = !!(e.ctrlKey || e.metaKey);
  if (_wbsDrag.type === 'task') {
    var subRow = e.target.closest('[data-wbs-drop-task]');
    if (subRow && e.target.closest('.wbs-task-row') === subRow) {
      e.preventDefault();
      subRow.classList.remove('wbs-drop-target', 'wbs-drop-sub', 'wbs-drop-deny');
      var drag = _wbsDrag;
      _wbsDrag = null;   // 확인 창이 떠 있는 동안 dragend 가 먼저 와도 겹치지 않게
      wbsTaskToStep(drag.taskId, parseInt(subRow.dataset.wbsDropTask), isCopy);
      return;
    }
    var dropEl = e.target.closest('[data-wbs-drop-lk]');
    if (dropEl) {
      e.preventDefault();
      dropEl.classList.remove('wbs-drop-target');
      wbsHandleTaskDrop(_wbsDrag.taskId, dropEl, isCopy);
    }
  } else if (_wbsDrag.type === 'step') {
    var dropEl2 = e.target.closest('[data-wbs-drop-task]');
    if (dropEl2) {
      e.preventDefault();
      dropEl2.classList.remove('wbs-drop-target');
      wbsHandleStepDrop(_wbsDrag.taskId, _wbsDrag.stepId, parseInt(dropEl2.dataset.wbsDropTask), isCopy);
    }
  }
  _wbsDrag = null;
});

document.addEventListener('dragend', function() {
  // To Do 가 있는 Task 를 다른 Task 줄에 놓으려 했으면 왜 안 되는지 알린다
  //  (지나가기만 한 줄은 다음 dragover 가 denyRow 를 비우므로 알리지 않는다)
  if (_wbsDrag && _wbsDrag.type === 'task' && _wbsDrag.denyRow && typeof showNbToast === 'function') {
    showNbToast('A task with to-dos cannot go under another task');
  }
  document.querySelectorAll('.wbs-drop-target, .wbs-drop-sub, .wbs-drop-deny').forEach(function(el){ el.classList.remove('wbs-drop-target', 'wbs-drop-sub', 'wbs-drop-deny'); });
  document.querySelectorAll('.wbs-dragging').forEach(function(el){ el.classList.remove('wbs-dragging'); });
  _wbsDrag = null;
});

// ============================================
//  🖱 우클릭 → 하위 항목 추가
// --------------------------------------------
//  SECTION 위에서  → Project 추가
//  PROJECT 위에서  → TASK 추가
//  TASK 위에서     → To Do 추가
//
//  배정 필드(mdtGoal · mdtAction · lwSection…)는 드래그 앤 드롭이 쓰는
//  wbsAssignTaskAction/Section 을 그대로 재사용한다. 여기서 따로 조립하면
//  드롭으로 옮긴 항목과 미세하게 다른 데이터가 만들어진다.
// ============================================
var _wbsCtxEl = null;

function wbsCloseCtx() {
  if (_wbsCtxEl) { _wbsCtxEl.remove(); _wbsCtxEl = null; }
}

function wbsOpenCtx(x, y, items) {
  wbsCloseCtx();
  var el = document.createElement('div');
  el.className = 'wbs-ctx';
  el.innerHTML = items.map(function(it, i) {
    return '<button type="button" class="wbs-ctx-item" data-i="' + i + '">' + wbsEsc(it.label) + '</button>';
  }).join('');
  document.body.appendChild(el);
  // 화면 밖으로 나가지 않게 붙인다
  var r = el.getBoundingClientRect();
  el.style.left = Math.max(6, Math.min(x, window.innerWidth  - r.width  - 6)) + 'px';
  el.style.top  = Math.max(6, Math.min(y, window.innerHeight - r.height - 6)) + 'px';
  el.addEventListener('mousedown', function(ev) { ev.stopPropagation(); });
  el.addEventListener('click', function(ev) {
    var b = ev.target.closest('.wbs-ctx-item');
    if (!b) return;
    var it = items[+b.dataset.i];
    wbsCloseCtx();
    if (it && it.run) it.run();
  });
  _wbsCtxEl = el;
}

// 행에서 배정 정보를 읽는다 (드롭 핸들러와 같은 규칙)
function wbsCtxTargetInfo(row) {
  var lkRaw = row.dataset.wbsDropLk;
  var sgIdRaw = row.dataset.wbsDropSgid;
  return {
    lk: (lkRaw === '_' || lkRaw === '' || lkRaw === undefined) ? null : parseInt(lkRaw),
    sgId: (sgIdRaw && sgIdRaw !== '' && sgIdRaw !== 'null' && sgIdRaw !== '_') ? parseInt(sgIdRaw) : null,
    year: row.dataset.wbsDropYear ? parseInt(row.dataset.wbsDropYear) : null,
    sgText: row.dataset.wbsDropSgtext ? decodeURIComponent(row.dataset.wbsDropSgtext) : ''
  };
}

// SECTION 밑에 Project(만다라트 실행항목) 추가
function wbsCtxAddProject(row) {
  var info = wbsCtxTargetInfo(row);
  if (info.sgId == null) { alert('Projects can only be added to a section linked to Mandalart.'); return; }
  var name = prompt('Project name');
  if (name == null) return;
  name = name.trim();
  if (!name) return;

  if (typeof loadMandalarts === 'function') loadMandalarts();
  var year = info.year || ((typeof lwCurrentYear !== 'undefined' && lwCurrentYear) || new Date().getFullYear());
  var m = (typeof getMdt === 'function') ? getMdt(year) : null;
  var sg = m ? (m.subGoals || []).find(function(s){ return s.id === info.sgId; }) : null;
  if (!sg) { alert(year + ' Mandalart has no such section.'); return; }

  var slot = (sg.actions || []).find(function(a){ return !a.text || !a.text.trim(); });
  if (!slot) {
    alert('All 8 project cells in this section are used.');
    return;
  }
  slot.text = name;
  if (typeof saveMandalarts === 'function') saveMandalarts();

  // WBS 트리는 'TASK 가 달린 가지'만 보여 준다. 첫 TASK 를 같이 만들지 않으면
  // 방금 만든 Project 가 화면에 나타나지 않아 실패한 것처럼 보인다.
  var first = prompt('"' + name + '" — first task name (optional)');
  if (first != null && first.trim()) {
    wbsCtxCreateTask(first.trim(), info, slot.id, name);
  } else {
    renderWbsView();
  }
}

// PROJECT 밑에 TASK 추가
function wbsCtxAddTask(row) {
  var info = wbsCtxTargetInfo(row);
  var akRaw = row.dataset.wbsDropAk;
  var ak = (akRaw === '_' || akRaw === '' || akRaw === undefined) ? null : parseInt(akRaw);
  var akText = row.dataset.wbsDropAkText ? decodeURIComponent(row.dataset.wbsDropAkText) : '';
  var name = prompt('Task name');
  if (name == null) return;
  name = name.trim();
  if (!name) return;
  wbsCtxCreateTask(name, info, ak, akText);
}

function wbsCtxCreateTask(text, info, actionId, actionText) {
  if (typeof tasks === 'undefined') return;
  var task = {
    id: Date.now(), text: text, completed: false, starred: false,
    createdAt: new Date().toISOString(), dueDateTime: null, hasTime: false,
    steps: [], reminder: null, assignee: '', assignees: [], repeat: null,
    startDate: null, prevTaskIds: [], nextTaskIds: []
  };
  if (actionId === null || actionId === undefined) {
    wbsAssignTaskSection(task, info.sgId, info.year, info.sgText, info.lk);
  } else {
    wbsAssignTaskAction(task, info.sgId, info.year, info.sgText, info.lk, actionId, actionText);
  }
  tasks.push(task);
  if (typeof saveTasks === 'function') saveTasks();
  renderWbsView();
}

// TASK 밑에 To Do 추가
function wbsCtxAddStep(taskId) {
  if (typeof tasks === 'undefined') return;
  var task = tasks.find(function(t){ return t.id === taskId; });
  if (!task) return;
  var text = prompt('To-do name');
  if (text == null) return;
  text = text.trim();
  if (!text) return;
  if (!Array.isArray(task.steps)) task.steps = [];
  task.steps.push({ id: Date.now(), text: text, completed: false, dueDateTime: null, hasTime: false });
  _wbsOpen['wbs-t-' + task.id] = true;   // 방금 넣은 항목이 바로 보이도록 펼친다
  if (typeof saveTasks === 'function') saveTasks();
  renderWbsView();
}

document.addEventListener('contextmenu', function(e) {
  var root = document.getElementById('wbs-root');
  if (!root || !root.contains(e.target)) return;
  // 제목 글자 위에서만 연다 — 행 아무 데서나 열리면 실수로 뜬다
  var label = e.target.closest('.wbs-sg-label, .wbs-task-text');
  if (!label) return;
  var row = label.closest('.wbs-row');
  if (!row) return;

  var items = null;
  if (row.classList.contains('wbs-core-row')) {
    items = [{ label: '+ Project', run: function(){ wbsCtxAddProject(row); } }];
  } else if (row.classList.contains('wbs-action-row')) {
    items = [{ label: '+ Task', run: function(){ wbsCtxAddTask(row); } }];
  } else if (row.classList.contains('wbs-task-row')) {
    var tid = parseInt(row.dataset.wbsDropTask, 10);
    if (!isNaN(tid)) items = [{ label: '+ To-do', run: function(){ wbsCtxAddStep(tid); } }];
  }
  if (!items) return;

  e.preventDefault();
  wbsOpenCtx(e.clientX, e.clientY, items);
});

document.addEventListener('mousedown', function(e) {
  if (_wbsCtxEl && !_wbsCtxEl.contains(e.target)) wbsCloseCtx();
});
document.addEventListener('scroll', wbsCloseCtx, true);
document.addEventListener('keydown', function(e) { if (e.key === 'Escape') wbsCloseCtx(); });
