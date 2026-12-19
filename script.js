// ============================================
//  My TaskLog - 메인 스크립트 (MS To-Do 스타일)
// ============================================

let tasks = [];
const pickerState = {};
let currentCategory = 'home';
let detailTaskId = null;
let completedSectionOpen = false;
let dpTitleSaveTimer = null;
const STORAGE_KEY = 'my-tasklog-data';
let searchQuery = '';
let datePlanDate = null;

const REPEAT_LABELS = {
  daily:   'Daily',
  weekday: 'Weekdays',
  weekly:  'Weekly',
  monthly: 'Monthly',
  yearly:  'Yearly'
};

// ============================================
//  🔍 검색
// ============================================

function handleSearch(query) {
  searchQuery = query.trim();
  const clearBtn = document.getElementById('search-clear-btn');
  if (clearBtn) clearBtn.style.display = searchQuery ? 'inline-flex' : 'none';
  const titleEl = document.getElementById('category-title');
  if (titleEl) {
    if (searchQuery) {
      titleEl.textContent = '"' + searchQuery + '" — search results';
    } else {
      const activeNav = document.querySelector('#category-list li.active .nav-label');
      if (activeNav) titleEl.textContent = activeNav.textContent;
    }
  }
  renderTasks();
}

function clearSearch() {
  const input = document.getElementById('search-input');
  if (input) input.value = '';
  handleSearch('');
}

function highlightText(text, query) {
  const escaped = escapeHtml(text);
  if (!query) return escaped;
  const safeQ = escapeHtml(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return escaped.replace(new RegExp('(' + safeQ + ')', 'gi'),
    '<mark class="search-hl">$1</mark>');
}

// 완료 항목의 시각(HH:MM)을 completedAt(우선) → wdLogAt 순으로 구함
function doneHM(obj) {
  var le = (obj && Array.isArray(obj.slots)) ? stepLastEnd(obj) : null;   // To Do 는 마지막 수행 시간의 끝이 종료 시각이다
  if (le) return pad2(le.getHours()) + ':' + pad2(le.getMinutes());
  if (obj && obj.completedAt) { var c = new Date(obj.completedAt); if (!isNaN(c.getTime())) return String(c.getHours()).padStart(2,'0') + ':' + String(c.getMinutes()).padStart(2,'0'); }
  if (obj && obj.wdTimed && obj.wdLogAt) { var w = new Date(obj.wdLogAt); if (!isNaN(w.getTime())) return String(w.getHours()).padStart(2,'0') + ':' + String(w.getMinutes()).padStart(2,'0'); }
  return null;   // 시간 정보가 없으면 null (과거 '00:00' 오표기 방지)
}
// 완료 접두사([YYMMDD]) → 전체 완료일시 'YYYY-MM-DD HH:MM' (시간 미상 시 날짜만). 접두사 없으면 ''.
function doneFullTip(obj) {
  var m = /^\[(\d{2})(\d{2})(\d{2})\]\s?/.exec((obj && obj.text) || '');
  if (!m) return '';
  var hm = doneHM(obj);
  return '20' + m[1] + '-' + m[2] + '-' + m[3] + (hm ? (' ' + hm) : '');
}
// 완료 접두사([YYMMDD]) → 축약 배지 [MMDD] + 전체 완료일시(YYYY-MM-DD HH:MM) 툴팁 HTML.
//  접두사가 없으면 null 반환.
function doneDateBadge(obj) {
  var m = /^\[(\d{2})(\d{2})(\d{2})\]\s?/.exec((obj && obj.text) || '');
  if (!m) return null;
  var mm = m[2], dd = m[3];
  var tip = doneFullTip(obj);
  return '<span class="done-date" title="' + tip + '">[' + mm + dd + ']</span>';
}
// 완료 접두사([YYMMDD])를 [MMDD]로 축약 표시하고, 마우스를 올리면 전체 완료일시(YYYY-MM-DD HH:MM) 툴팁
function renderDoneTitle(obj, query) {
  var text = (obj && obj.text) || '';
  var m = /^\[(\d{2})(\d{2})(\d{2})\]\s?/.exec(text);
  if (!m) return highlightText(text, query || '');
  var rest = text.slice(m[0].length);
  return doneDateBadge(obj) + ' ' + highlightText(rest, query || '');
}

// ============================================
//  💾 로컬스토리지
// ============================================

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  if (typeof scheduleAutoBackup === 'function') scheduleAutoBackup();
}

function loadTasks() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    tasks = JSON.parse(saved).map(t => {
      const normalized = { steps: [], reminder: null, assignee: '', assignees: [], repeat: null, startDate: null, hasTime: false, startHasTime: false, prevTaskIds: [], nextTaskIds: [], ...t };
      if (!Array.isArray(normalized.prevTaskIds)) normalized.prevTaskIds = [];
      if (!Array.isArray(normalized.nextTaskIds)) normalized.nextTaskIds = [];
      // 구 버전 호환: assignee 문자열 → assignees 배열
      if (!Array.isArray(normalized.assignees)) normalized.assignees = [];
      if (normalized.assignee && normalized.assignees.length === 0) {
        normalized.assignees = [normalized.assignee];
      }
      normalized.assignee = '';
      // ⚠️ hasTime·startHasTime 을 여기서 지우지 말 것 — Start·Due 시간이 새로고침마다 사라진다
      normalized.steps = normalized.steps.map(s => ({ dueDateTime: null, hasTime: false, ...s }));
      // 구 버전 호환: 상태값 보류/지연 → 연기로 통합
      if (normalized.status === '보류' || normalized.status === '지연') normalized.status = '연기';
      // 일정·반복은 없앴다 (2026-11-10). 일정은 그대로 Task 가 되고, 반복 규칙은 지금 회차 하나만 남긴다.
      //  지우는 것도 '내가 고친 칸'으로 서버에 올라가므로, 옛 APK·옛 탭이 이 문서를 다시 일정·반복으로 다루지 않는다.
      delete normalized.kind; delete normalized.autoDone;
      delete normalized.rrule; delete normalized.exdates;
      delete normalized.alertMin;    // Task 알림도 같은 날 없앴다 — 옛 APK 가 폰 알람을 다시 걸지 않게
      return normalized;
    });
  }
}

// ============================================
//  ✏️ TASK CRUD
// ============================================

// ── TASK 카테고리 상태 ──
var _taskCat = { lwIdx: null, lwName: '', lwEmoji: '', sgId: null, sgText: '', actionId: null, actionText: '', year: null };

function addTask(text, dueDate, dueTime) {
  if (!text.trim()) return;
  let dueDateTime = null;
  if (dueDate) dueDateTime = dueTime ? dueDate+'T'+dueTime+':00' : dueDate+'T09:00:00';
  const task = {
    id: Date.now(), text: text.trim(), completed: false, starred: false,
    createdAt: new Date().toISOString(), dueDateTime, hasTime: !!dueTime,
    steps: [], reminder: null, assignee: '', assignees: [], repeat: null, startDate: null, prevTaskIds: [], nextTaskIds: []
  };
  // 카테고리 저장
  if (_taskCat.lwIdx !== null) {
    task.lwSection = _taskCat.lwIdx;
    task.lwSectionName = _taskCat.lwName;
    task.lwSectionEmoji = _taskCat.lwEmoji;
  }
  if (_taskCat.sgId !== null) {
    task.mdtGoal = { year: _taskCat.year, sgId: _taskCat.sgId, text: _taskCat.sgText };
  }
  if (_taskCat.actionId !== null) {
    task.mdtAction = { year: _taskCat.year, sgId: _taskCat.sgId, actionId: _taskCat.actionId, text: _taskCat.actionText };
  }
  tasks.push(task);
  saveTasks(); renderTasks(); updateCategoryCounts();
  clearTaskCat();
}

// 완료 시 [YYMMDD] 접두사 부여 / 해제 시 제거 (Task·To Do 공통)
function applyDonePrefix(text, done) {
  if (done) {
    if (/^\[\d{6}\]/.test(text)) return text;
    var now = new Date();
    var yy = String(now.getFullYear()).slice(2);
    var mm = String(now.getMonth()+1).padStart(2,'0');
    var dd = String(now.getDate()).padStart(2,'0');
    return '[' + yy + mm + dd + '] ' + text;
  }
  return text.replace(/^\[\d{6}\] /, '');
}

function toggleComplete(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  task.completed = !task.completed;

  if (task.completed) {
    // 완료 처리: [YYMMDD] 접두사 추가 (중복 방지) + 완료 시각 기록
    if (!/^\[\d{6}\]/.test(task.text)) {
      const now = new Date();
      const yy = String(now.getFullYear()).slice(2);
      const mm = String(now.getMonth()+1).padStart(2,'0');
      const dd = String(now.getDate()).padStart(2,'0');
      task.text = '[' + yy + mm + dd + '] ' + task.text;
    }
    task.completedAt = new Date().toISOString();
    delete task.wdTimed; delete task.wdLogAt;
    task.status = '완료';                              // 완료 체크 = Status '완료' (2026-11-26)
  } else {
    // 완료 취소: [YYMMDD] 접두사 제거
    task.text = task.text.replace(/^\[\d{6}\] /, '');
    delete task.completedAt;
    delete task.wdTimed; delete task.wdLogAt;
    if (task.status === '완료') task.status = '대기';   // 체크 전 상태는 남겨 두지 않으므로 기본값으로
  }
  // ⚠️ 같은 규칙: native-bridge.js setDone · WidgetCloud.java applyDone (폰 위젯 체크)

  saveTasks(); renderTasks(); updateCategoryCounts();
  if (detailTaskId === id) {
    document.querySelector('.dp-check')?.classList.toggle('is-done', task.completed);
    // 디테일 패널 타이틀도 업데이트
    const ta = document.getElementById('dp-title-area');
    if (ta) { ta.value = task.text; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }
  }
}

function toggleStar(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  task.starred = !task.starred;
  saveTasks(); renderTasks(); updateCategoryCounts();
  if (detailTaskId === id) {
    const btn = document.querySelector('.dp-star');
    if (btn) { btn.textContent = task.starred ? '★' : '☆'; btn.classList.toggle('starred', task.starred); }
  }
}

function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  saveTasks(); renderTasks(); updateCategoryCounts();
}

// ============================================
//  📅 날짜 유틸리티
// ============================================

function formatDueDate(isoString, hasTime) {
  const date = new Date(isoString);
  const today = new Date(); today.setHours(0,0,0,0);
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate()+1);
  const taskDate = new Date(date); taskDate.setHours(0,0,0,0);
  const timeStr = hasTime
    ? ' '+String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0')
    : '';
  if (taskDate.getTime() === today.getTime()) return 'Today'+timeStr;
  if (taskDate.getTime() === tomorrow.getTime()) return 'Tomorrow'+timeStr;
  return (date.getMonth()+1)+'/'+date.getDate()+timeStr;
}

function getDueStatus(isoString) {
  if (!isoString) return null;
  const now = new Date(), due = new Date(isoString);
  const today = new Date(); today.setHours(0,0,0,0);
  const dueDate = new Date(due); dueDate.setHours(0,0,0,0);
  if (due < now && dueDate.getTime() !== today.getTime()) return 'overdue';
  if (dueDate.getTime() === today.getTime()) return 'today';
  return 'upcoming';
}

function toDateInputVal(iso) {
  const d = new Date(iso);
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}

function toTimeInputVal(iso) {
  const d = new Date(iso);
  return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
}

function escapeHtml(text) {
  const d = document.createElement('div'); d.textContent = text; return d.innerHTML;
}

// ============================================
//  🎨 TASK 렌더링
// ============================================

function getFilteredTasks() {
  // 검색 모드: 카테고리 무관하게 전체 검색
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    return tasks.filter(t => {
      if (t.text.toLowerCase().includes(q)) return true;
      if (t.steps && t.steps.some(s => s.text.toLowerCase().includes(q))) return true;
      return false;
    });
  }
  if (currentCategory === 'important') return tasks.filter(t => t.starred);
  if (currentCategory === 'today') {
    const today = new Date().toDateString();
    return tasks.filter(t => {
      // 할 일 자체의 기한이 오늘
      if (t.dueDateTime && new Date(t.dueDateTime).toDateString() === today) return true;
      // 단계 중 하나라도 기한이 오늘
      if (t.steps && t.steps.some(s => s.dueDateTime && new Date(s.dueDateTime).toDateString() === today)) return true;
      return false;
    });
  }
  if (currentCategory === 'planned') {
    return tasks.filter(t => t.dueDateTime)
      .sort((a,b) => new Date(a.dueDateTime) - new Date(b.dueDateTime));
  }
  return tasks;
}

function renderTaskItem(task) {
  const ds = getDueStatus(task.dueDateTime);
  let badges = '';
  if (task.dueDateTime) badges += '<span class="due-badge '+ds+'">📅 '+formatDueDate(task.dueDateTime, false)+'</span>';
  if (task.steps && task.steps.length > 0) {
    const done = task.steps.filter(s=>s.completed).length;
    badges += '<span class="due-badge">📝 '+done+'/'+task.steps.length+'</span>';
  }
  if (task.repeat) badges += '<span class="due-badge">🔄 '+REPEAT_LABELS[task.repeat]+'</span>';
  if (task.assignees && task.assignees.length > 0) {
    const shown = task.assignees.slice(0,2).map(escapeHtml).join(', ');
    const more  = task.assignees.length > 2 ? ' +' + (task.assignees.length-2) : '';
    badges += '<span class="due-badge">👥 ' + shown + more + '</span>';
  }

  // 검색 모드: 일치하는 단계 텍스트 배지 표시
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    (task.steps || []).filter(s => s.text.toLowerCase().includes(q)).forEach(s => {
      badges += '<span class="due-badge search-step-badge">📝 ' + highlightText(s.text, searchQuery) + '</span>';
    });
  }

  const isDone = task.completed ? 'is-done' : '';
  const isSel = detailTaskId === task.id ? 'is-selected' : '';
  return '<div class="task-item '+isDone+' '+isSel+'" id="task-item-'+task.id+'">'
    + '<div class="task-check '+isDone+'" onclick="event.stopPropagation();toggleComplete('+task.id+')"></div>'
    + '<div class="task-body" onclick="openDetailPanel('+task.id+')">'
    + '<span class="task-title">'+renderDoneTitle(task, searchQuery)+'</span>'
    + (badges ? '<div class="task-meta">'+badges+'</div>' : '')
    + '</div>'
    + '<button class="task-star '+(task.starred?'starred':'')+'" onclick="event.stopPropagation();toggleStar('+task.id+')">'
    + (task.starred?'★':'☆')+'</button></div>';
}

// ============================================
//  📆 날짜 일정 — 메인 화면 렌더링
// ============================================

function renderDayPlanInMain() {
  const {year, month, day} = datePlanDate;
  const dateObj  = new Date(year, month, day);
  const DAY_KO   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const titleEl  = document.getElementById('category-title');
  const dateEl   = document.getElementById('cat-date');
  if (titleEl) titleEl.textContent = DAY_KO[dateObj.getDay()] + ', ' + ['January','February','March','April','May','June','July','August','September','October','November','December'][month] + ' ' + day;
  if (dateEl)  dateEl.textContent  = String(year);

  const dayTasks = tasks.filter(t => {
    if (!t.dueDateTime) return false;
    const d = new Date(t.dueDateTime);
    return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day;
  });
  const calEvts = (typeof calendarEvents !== 'undefined') ? calendarEvents : [];
  const dayCalEvts = calEvts.filter(e => {
    const d = new Date(e.dueDateTime);
    return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day;
  });

  const listEl  = document.getElementById('task-list');
  const emptyEl = document.getElementById('empty-message');
  emptyEl.style.display = 'none';

  let html = '<div class="day-plan-back">'
    + '<button class="day-plan-back-btn" onclick="closeDatePlan()">&#8592; Back</button>'
    + '</div>';

  if (dayTasks.length === 0 && dayCalEvts.length === 0) {
    html += '';
  } else {
    if (dayTasks.length > 0) {
      html += '<div class="day-plan-section-lbl">TASK</div>';
      html += dayTasks.map(renderTaskItem).join('');
    }
    if (dayCalEvts.length > 0) {
      html += '<div class="day-plan-section-lbl">Calendar</div>';
      html += dayCalEvts.map(renderTaskItem).join('');
    }
  }

  listEl.innerHTML = html;
  document.querySelector('.add-task-area').style.display = 'none';
  updateCategoryCounts();
}

function renderTasks() {
  // datePlanDate는 home 모드보다 먼저 체크 (홈 달력 클릭 시 정상 동작)
  if (datePlanDate) {
    // 홈 모드였다면 해제하고 사이드바 복원
    if (document.querySelector('.app.home-mode')) {
      if (typeof exitHomeMode === 'function') exitHomeMode();
      if (typeof clearNavActive === 'function') clearNavActive();
      const titleEl = document.getElementById('category-title');
      if (titleEl) titleEl.textContent = '';
      const main = document.getElementById('main-content');
      if (main) main.className = 'main-content cat-planned';
      const addArea = document.querySelector('.add-task-area');
      if (addArea) addArea.style.display = 'none';
    }
    renderDayPlanInMain();
    return;
  }
  // 🧭 새 레이아웃: currentMenu(사이드바에서 실제로 선택된 페이지) 기준으로 분기.
  // (예전엔 currentCategory로 분기했는데 currentCategory가 항상 'home'에 고정돼 있어서
  //  TASK/TO-DO 등 다른 페이지에서 상세 패널을 열면 메인화면이 홈으로 바뀌는 버그가 있었음)
  if (typeof currentMenu !== 'undefined' && typeof MENU_RENDERERS !== 'undefined') {
    var _fn = MENU_RENDERERS[currentMenu];
    if (_fn && typeof window[_fn] === 'function') { window[_fn](); return; }
  }
  const listEl = document.getElementById('task-list');
  const emptyEl = document.getElementById('empty-message');
  if (!listEl) return; // 새 레이아웃 — task-list 없음, 홈 위젯에서 렌더링
  const filtered = getFilteredTasks();
  const active = filtered.filter(t => !t.completed);
  const completed = filtered.filter(t => t.completed && !t.isFromCalendar);

  if (active.length === 0 && completed.length === 0) {
    listEl.innerHTML = '';
    emptyEl.textContent = searchQuery ? '"' + searchQuery + '"' : '';
    emptyEl.style.display = 'block';
    renderSidebarCalendar();
    return;
  }
  emptyEl.style.display = 'none';

  let html = active.map(renderTaskItem).join('');
  if (completed.length > 0) {
    const arrowClass = completedSectionOpen ? 'open' : '';
    const listDisplay = completedSectionOpen ? 'flex' : 'none';
    html += '<div class="completed-section">'
      + '<button class="completed-toggle" onclick="toggleCompletedSection()">'
      + '<span class="toggle-arrow '+arrowClass+'">›</span>'
      + 'Done <span class="completed-count">'+completed.length+'</span></button>'
      + '<div style="display:'+listDisplay+';flex-direction:column;gap:2px;">'
      + completed.map(renderTaskItem).join('')+'</div></div>';
  }
  listEl.innerHTML = html;
  updateCategoryCounts();
  renderSidebarCalendar();
}

function toggleCompletedSection() { completedSectionOpen = !completedSectionOpen; renderTasks(); }

// ============================================
//  🔢 사이드바 카운트 배지
// ============================================

function updateCategoryCounts() {
  const active = tasks.filter(t => !t.completed);
  const today = new Date().toDateString();
  const todayCount = active.filter(t => {
    if (t.dueDateTime && new Date(t.dueDateTime).toDateString() === today) return true;
    if (t.steps && t.steps.some(s => s.dueDateTime && new Date(s.dueDateTime).toDateString() === today)) return true;
    return false;
  }).length;
  const set = (id, n) => { const el = document.getElementById(id); if(el) el.textContent = n>0?n:''; };
  // count-today는 홈 메뉴 뱃지로 재사용 (오늘 마감 건수)
  set('count-today', todayCount);
  set('count-important', active.filter(t=>t.starred).length);
  set('count-planned', active.filter(t=>t.dueDateTime).length);
  set('count-all', active.length);
}

// ============================================
//  📆 사이드바 미니 달력 위젯
// ============================================

let sidebarCalYear = new Date().getFullYear();
let sidebarCalMonth = new Date().getMonth();

function sidebarCalPrevMonth() {
  sidebarCalMonth--;
  if (sidebarCalMonth < 0) { sidebarCalMonth = 11; sidebarCalYear--; }
  renderSidebarCalendar();
}

function sidebarCalNextMonth() {
  sidebarCalMonth++;
  if (sidebarCalMonth > 11) { sidebarCalMonth = 0; sidebarCalYear++; }
  renderSidebarCalendar();
}

function sidebarCalToday() {
  sidebarCalYear = new Date().getFullYear();
  sidebarCalMonth = new Date().getMonth();
  renderSidebarCalendar();
}

function renderSidebarCalendar() {
  const container = document.getElementById('sidebar-cal-widget');
  if (!container) return; // 새 레이아웃에서는 사이드바 캘린더 위젯 없음

  const year = sidebarCalYear;
  const month = sidebarCalMonth;
  const today = new Date();
  const todayKey = today.getFullYear() + '-'
    + String(today.getMonth()+1).padStart(2,'0') + '-'
    + String(today.getDate()).padStart(2,'0');

  const firstDay  = new Date(year, month, 1);
  const lastDay   = new Date(year, month+1, 0);
  const startDow  = firstDay.getDay(); // 0=일
  const totalDays = lastDay.getDate();
  const prevMonthLastDay = new Date(year, month, 0).getDate();

  // 날짜별 이벤트 수집
  const evtMap = {};
  const addEvt = (d, text, type) => {
    if (d.getFullYear() !== year || d.getMonth() !== month) return;
    const k = year + '-' + String(month+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
    if (!evtMap[k]) evtMap[k] = [];
    evtMap[k].push({ text, type });
  };

  // 할 일 (미완료, 마감일 있는 것)
  tasks.forEach(t => {
    if (!t.dueDateTime || t.completed) return;
    addEvt(new Date(t.dueDateTime), t.text, 'task');
  });

  // 구글 캘린더 이벤트
  const calEvts = (typeof calendarEvents !== 'undefined') ? calendarEvents : [];
  calEvts.forEach(e => {
    addEvt(new Date(e.dueDateTime), e.text, 'calendar');
  });

  const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const DAY_NAMES   = (typeof weekDayOrder === 'function') ? weekDayOrder() : ['S','M','T','W','T','F','S'];
  const lead        = (typeof weekLeadOffset === 'function') ? weekLeadOffset(startDow) : startDow;

  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();

  // 헤더: ‹ YYYY년 MM월 [오늘] ›
  let html = '<div class="scal-header">'
    + '<button class="scal-nav" onclick="sidebarCalPrevMonth()">&#8249;</button>'
    + '<span class="scal-month-label">' + MONTH_NAMES[month] + ' ' + year + '</span>'
    + (!isCurrentMonth
        ? '<button class="scal-today-btn" onclick="sidebarCalToday()">Today</button>'
        : '<span class="scal-today-spacer"></span>')
    + '<button class="scal-nav" onclick="sidebarCalNextMonth()">&#8250;</button>'
    + '</div>';

  // 요일 헤더
  html += '<div class="scal-grid">';
  DAY_NAMES.forEach((d, i) => {
    const _dw = (typeof weekColDow === 'function') ? weekColDow(i) : i;
    const cls = _dw === 0 ? ' s-sun' : _dw === 6 ? ' s-sat' : '';
    html += '<div class="scal-dh' + cls + '">' + d + '</div>';
  });

  // 이전 달 패딩
  for (let i = 0; i < lead; i++) {
    const d = prevMonthLastDay - lead + 1 + i;
    html += '<div class="scal-cell s-dim"><span class="scal-num">' + d + '</span></div>';
  }

  // 현재 달 날짜
  for (let d = 1; d <= totalDays; d++) {
    const _col = (lead + d - 1) % 7;
    const dow = (typeof weekColDow === 'function') ? weekColDow(_col) : _col;
    const dateKey = year + '-' + String(month+1).padStart(2,'0') + '-' + String(d).padStart(2,'0');
    const isToday = dateKey === todayKey;
    const evts = evtMap[dateKey] || [];

    let numCls = 'scal-num';
    if (dow === 0) numCls += ' s-sun';
    if (dow === 6) numCls += ' s-sat';

    // 이벤트 제목 인라인 표시 (최대 2개 + 넘침 표시)
    const MAX_SHOW = 2;
    let evtHtml = '';
    evts.slice(0, MAX_SHOW).forEach(ev => {
      const ecls = ev.type === 'task' ? 'scal-ev scal-ev-task' : 'scal-ev scal-ev-calendar';
      evtHtml += '<div class="' + ecls + '">' + escapeHtml(ev.text) + '</div>';
    });
    if (evts.length > MAX_SHOW) {
      evtHtml += '<div class="scal-ev-more">+' + (evts.length - MAX_SHOW) + ' more</div>';
    }

    html += '<div class="scal-cell' + (isToday ? ' s-today-cell' : '') + '" onclick="openDatePlan(' + year + ',' + month + ',' + d + ')">'
      + '<span class="' + numCls + (isToday ? ' s-today-num' : '') + '">' + d + '</span>'
      + evtHtml
      + '</div>';
  }

  // 다음 달 패딩
  const filled = startDow + totalDays;
  const remain = (7 - (filled % 7)) % 7;
  for (let i = 1; i <= remain; i++) {
    html += '<div class="scal-cell s-dim"><span class="scal-num">' + i + '</span></div>';
  }

  html += '</div>'; // scal-grid
  container.innerHTML = html;
}


// ============================================
//  🗓️ 스마트 날짜 피커
// ============================================

function parseNumericDate(raw) {
  var s = (raw || '').replace(/\D/g, '');
  if (!s) return null;
  var now = new Date();
  var Y = now.getFullYear();
  var year, month, day, hour = null, min = null;

  if (s.length === 12) {
    year = +s.slice(0,4); month = +s.slice(4,6)-1; day = +s.slice(6,8);
    hour = +s.slice(8,10); min = +s.slice(10,12);
  } else if (s.length === 10) {
    year = +s.slice(0,4); month = +s.slice(4,6)-1; day = +s.slice(6,8);
    hour = +s.slice(8,10); min = 0;
  } else if (s.length === 8) {
    year = +s.slice(0,4); month = +s.slice(4,6)-1; day = +s.slice(6,8);
  } else if (s.length === 6) {
    year = Y; month = +s.slice(0,2)-1; day = +s.slice(2,4);
    hour = +s.slice(4,6); min = 0;
  } else if (s.length === 4) {
    year = Y; month = +s.slice(0,2)-1; day = +s.slice(2,4);
  } else {
    return null;
  }

  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  if (hour !== null && (hour < 0 || hour > 23 || min < 0 || min > 59)) return null;
  var dt = new Date(year, month, day);
  if (dt.getMonth() !== month) return null;

  var pad = function(n){ return String(n).padStart(2,'0'); };
  return {
    dateStr: year + '-' + pad(month+1) + '-' + pad(day),
    timeStr: hour !== null ? pad(hour) + ':' + pad(min) : null,
    year: year, month: month, day: day, hour: hour, min: min
  };
}

function formatPickerPreview(parsed) {
  if (!parsed) return '';
  var DAY = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  var d = new Date(parsed.year, parsed.month, parsed.day);
  var label = DAY[d.getDay()] + ', ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][parsed.month] + ' ' + parsed.day + ', ' + parsed.year;
  if (parsed.timeStr) {
    var h = parsed.hour;
    var ampm = h < 12 ? 'AM' : 'PM';
    var dh = h === 0 ? 12 : h > 12 ? h - 12 : h;
    label += '  ' + ampm + ' ' + dh + ':' + String(parsed.min).padStart(2,'0');
  }
  return label;
}

function initPicker(id, dateStr, timeStr) {
  var now = new Date();
  pickerState[id] = {
    dateStr: dateStr || null,
    timeStr: timeStr || null,
    calYear: dateStr ? +dateStr.slice(0,4) : now.getFullYear(),
    calMonth: dateStr ? +dateStr.slice(5,7)-1 : now.getMonth()
  };
}

function getPickerValue(id) {
  return pickerState[id] || { dateStr: null, timeStr: null };
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return '';
  var p = dateStr.split('-');
  if (p.length !== 3) return dateStr;
  return p[0] + '-' + p[1] + '-' + p[2];   // YYYY-MM-DD
}

// ── YYYY-MM-DD 세그먼트 날짜 필드 (연/월/일 더블클릭 → 즉시 수정) ──
//   onCommit: 값 변경 시 호출할 전역 함수명 (fieldId, 'YYYY-MM-DD')
//   calOnclick: 달력 버튼 클릭 시 실행할 코드(선택)
function _sdpEsc(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function sdpFieldInner(fieldId, dateStr, calOnclick) {
  var y = 'YYYY', m = 'MM', d = 'DD', has = false;
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) { y = dateStr.slice(0,4); m = dateStr.slice(5,7); d = dateStr.slice(8,10); has = true; }
  var emp = has ? '' : ' sdp-seg-empty';
  var seg = function(part, val){
    return '<span class="sdp-seg sdp-seg-' + part + emp + '" ondblclick="sdpEditSeg(event,\'' + fieldId + '\',\'' + part + '\')" title="Double-click to edit">' + val + '</span>';
  };
  return seg('y', y) + '<span class="sdp-seg-sep">-</span>'
    + seg('m', m) + '<span class="sdp-seg-sep">-</span>'
    + seg('d', d)
    + (calOnclick ? '<button type="button" class="sdp-df-cal" onclick="' + _sdpEsc(calOnclick) + '" title="Pick a date">📅</button>' : '');
}
function sdpSegField(fieldId, dateStr, onCommit, calOnclick) {
  return '<div class="sdp-datefield" id="sdp-df-' + fieldId + '" data-date="' + _sdpEsc(dateStr || '') + '"'
    + ' data-commit="' + _sdpEsc(onCommit || '') + '" data-cal="' + _sdpEsc(calOnclick || '') + '">'
    + sdpFieldInner(fieldId, dateStr, calOnclick) + '</div>';
}
function sdpEditSeg(e, fieldId, part) {
  if (e) e.stopPropagation();
  var field = document.getElementById('sdp-df-' + fieldId); if (!field) return;
  if (field.querySelector('input')) return;                 // 이미 편집 중
  var span = field.querySelector('.sdp-seg-' + part); if (!span) return;
  var cur = field.getAttribute('data-date');
  var t = new Date();
  var base = (cur && /^\d{4}-\d{2}-\d{2}$/.test(cur))
    ? { y: cur.slice(0,4), m: cur.slice(5,7), d: cur.slice(8,10) }
    : { y: String(t.getFullYear()), m: String(t.getMonth()+1).padStart(2,'0'), d: String(t.getDate()).padStart(2,'0') };
  var maxlen = (part === 'y') ? 4 : 2;
  var startVal = /^\d+$/.test(span.textContent) ? span.textContent : base[part];
  var inp = document.createElement('input');
  inp.type = 'text'; inp.inputMode = 'numeric'; inp.maxLength = maxlen;
  inp.className = 'sdp-seg-input sdp-seg-input-' + part; inp.value = startVal;
  span.replaceWith(inp); inp.focus(); inp.select();
  var done = false;
  function finish(ok) {
    if (done) return; done = true;
    var res = { y: base.y, m: base.m, d: base.d };
    var v = inp.value.replace(/\D/g, '');
    if (ok && v) {
      if (part === 'y') { var yy = parseInt(v,10); if (v.length <= 2) yy = 2000 + yy; res.y = String(Math.min(2100, Math.max(1900, yy))).padStart(4,'0'); }
      if (part === 'm') { res.m = String(Math.min(12, Math.max(1, parseInt(v,10) || 1))).padStart(2,'0'); }
      if (part === 'd') { res.d = String(Math.min(31, Math.max(1, parseInt(v,10) || 1))).padStart(2,'0'); }
    }
    var dim = new Date(+res.y, +res.m, 0).getDate();        // 말일 보정
    if (+res.d > dim) res.d = String(dim).padStart(2,'0');
    var newDate = res.y + '-' + res.m + '-' + res.d;
    field.setAttribute('data-date', newDate);
    field.innerHTML = sdpFieldInner(fieldId, newDate, field.getAttribute('data-cal'));
    var fn = field.getAttribute('data-commit');
    if (fn && typeof window[fn] === 'function') window[fn](fieldId, newDate);
  }
  inp.addEventListener('blur', function(){ finish(true); });
  inp.addEventListener('keydown', function(ev){
    if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
    else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
  });
}
// START/DUE 커스텀 피커용 커밋: 상태 반영 + 달력/시계 갱신 + 저장
function sdpCommitPicker(id, dateStr) {
  var s = pickerState[id]; if (!s) return;
  s.dateStr = dateStr; s.calYear = +dateStr.slice(0,4); s.calMonth = +dateStr.slice(5,7) - 1;
  var w = document.getElementById('sdp-cal-' + id);
  if (w && w.style.display !== 'none') w.innerHTML = buildPickerCalHtml(id);
  var cw = document.getElementById('sdp-clockwrap-' + id);
  if (cw) cw.style.display = 'block';
  onPickerChanged(id);
}

function buildPickerHtml(id, dateStr, timeStr, hideClear) {
  initPicker(id, dateStr, timeStr);
  var s = pickerState[id];

  // 날짜 전용: 시간(시계) UI 없음 — 세그먼트 날짜 + 달력 (+ 지우기)
  return '<div class="sdp-wrap" id="sdp-' + id + '">'
    + sdpSegField(id, s.dateStr, 'sdpCommitPicker', "togglePickerCal('" + id + "')")
    + '<div class="sdp-cal-wrap" id="sdp-cal-' + id + '" style="display:none;">'
    + buildPickerCalHtml(id)
    + '</div>'
    + (hideClear ? '' :
        '<div class="sdp-time-row" id="sdp-timerow-' + id + '" style="display:' + (s.dateStr ? 'flex' : 'none') + ';">'
        + '<button class="sdp-clr-btn" onclick="clearPicker(\'' + id + '\')" title="Clear date">✕ Clear</button>'
        + '</div>')
    + '</div>';
}

// ── 24시간 클릭식 시계 (날짜 선택 후 시·분을 클릭으로 지정) ──
function pad2(n){ return String(n).padStart(2, '0'); }

function buildClockHtml(id) {
  var s = pickerState[id] || {};
  var hh = s.timeStr ? +s.timeStr.slice(0,2) : 9;
  var mm = s.timeStr ? +s.timeStr.slice(3,5) : 0;
  var mode = s.clockMode || 'hour';
  return '<div class="sdp-clock" id="sdp-clock-' + id + '">'
    + '<div class="sdp-clock-head">'
    +   '<button class="sdp-clock-none' + (s.timeStr?'':' on') + '" onclick="clockClearTime(\'' + id + '\')" title="No time">No time</button>'
    +   '<button class="sdp-clr-btn" onclick="clearPicker(\'' + id + '\')" title="Clear date and time">✕</button>'
    + '</div>'
    + '<div class="sdp-clock-face" id="sdp-clock-face-' + id + '">' + buildClockFace(id, mode, hh, mm) + '</div>'
    + '</div>';
}

function buildClockFace(id, mode, hh, mm) {
  var SIZE = 210, C = SIZE/2, RO = C-18, RI = C-52;
  var parts = '', selR, selAng;
  if (mode === 'hour') {
    for (var h = 0; h < 24; h++) {
      var ring = (h < 12) ? RO : RI;
      var ang = (h % 12) * 30;
      var rad = (ang - 90) * Math.PI / 180;
      var x = C + ring * Math.cos(rad), y = C + ring * Math.sin(rad);
      parts += '<button class="sdp-ck-num' + (h>=12?' inner':'') + (h===hh?' on':'') + '"'
        + ' style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px;"'
        + ' onclick="clockPickHour(\'' + id + '\',' + h + ')">' + pad2(h) + '</button>';
    }
    selR = (hh < 12) ? RO : RI; selAng = (hh % 12) * 30;
  } else {
    for (var m = 0; m < 60; m += 5) {
      var ang2 = (m / 5) * 30;
      var rad2 = (ang2 - 90) * Math.PI / 180;
      var x2 = C + RO * Math.cos(rad2), y2 = C + RO * Math.sin(rad2);
      parts += '<button class="sdp-ck-num' + (m===mm?' on':'') + '"'
        + ' style="left:' + x2.toFixed(1) + 'px;top:' + y2.toFixed(1) + 'px;"'
        + ' onclick="clockPickMinute(\'' + id + '\',' + m + ')">' + pad2(m) + '</button>';
    }
    selR = RO; selAng = (mm / 5) * 30;
  }
  var hrad = (selAng - 90) * Math.PI / 180;
  var hx = C + selR * Math.cos(hrad), hy = C + selR * Math.sin(hrad);
  return '<svg class="sdp-ck-hand" width="' + SIZE + '" height="' + SIZE + '" viewBox="0 0 ' + SIZE + ' ' + SIZE + '">'
    + '<line x1="' + C + '" y1="' + C + '" x2="' + hx.toFixed(1) + '" y2="' + hy.toFixed(1) + '"/>'
    + '<circle class="sdp-ck-seldot" cx="' + hx.toFixed(1) + '" cy="' + hy.toFixed(1) + '" r="17"/>'
    + '<circle class="sdp-ck-center" cx="' + C + '" cy="' + C + '" r="3.5"/>'
    + '</svg>' + parts;
}

function refreshClock(id) {
  var s = pickerState[id]; if (!s) return;
  var hh = s.timeStr ? +s.timeStr.slice(0,2) : 9;
  var mm = s.timeStr ? +s.timeStr.slice(3,5) : 0;
  var mode = s.clockMode || 'hour';
  var face = document.getElementById('sdp-clock-face-' + id);
  if (face) face.innerHTML = buildClockFace(id, mode, hh, mm);
  var hb = document.getElementById('sdp-clock-hh-' + id);
  var mb = document.getElementById('sdp-clock-mm-' + id);
  if (hb) { hb.textContent = pad2(hh); hb.classList.toggle('on', mode==='hour'); }
  if (mb) { mb.textContent = pad2(mm); mb.classList.toggle('on', mode==='minute'); }
  var clk = document.getElementById('sdp-clock-' + id);
  if (clk) {
    var none = clk.querySelector('.sdp-clock-none');
    if (none) none.classList.toggle('on', !s.timeStr);
  }
}

function clockSetMode(id, mode) {
  if (!pickerState[id]) return;
  pickerState[id].clockMode = mode;
  refreshClock(id);
}
function clockPickHour(id, h) {
  var s = pickerState[id]; if (!s) return;
  var mm = s.timeStr ? +s.timeStr.slice(3,5) : 0;
  s.timeStr = pad2(h) + ':' + pad2(mm);
  s.clockMode = 'minute';
  refreshClock(id);
  onPickerChanged(id);
}
function clockPickMinute(id, m) {
  var s = pickerState[id]; if (!s) return;
  var hh = s.timeStr ? +s.timeStr.slice(0,2) : 9;
  s.timeStr = pad2(hh) + ':' + pad2(m);
  refreshClock(id);
  onPickerChanged(id);
  // 분(mm)까지 선택하면 입력창(팝오버)을 닫음 — To Do 마감일 등 단계 폼 대상
  var wrap = document.getElementById('sdp-' + id);
  var form = wrap ? (wrap.closest('.step-date-form') || wrap.closest('.dp-sub-form')) : null;
  if (form) setTimeout(function(){ form.style.display = 'none'; if (id.indexOf('rp-step-') === 0) rpStepsResort(+id.slice(8)); }, 120);
}
function clockClearTime(id) {
  var s = pickerState[id]; if (!s) return;
  s.timeStr = null;
  s.clockMode = 'hour';
  onPickerChanged(id);
  // '시간없음' 확정 → 날짜만 지정하고 입력 팝오버를 닫음(분 선택과 동일 UX)
  var wrap = document.getElementById('sdp-' + id);
  var form = wrap ? (wrap.closest('.step-date-form') || wrap.closest('.dp-sub-form')) : null;
  if (form) form.style.display = 'none';
  else refreshClock(id);
}

function buildPickerCalHtml(id) {
  var s = pickerState[id];
  if (!s) return '';
  var year = s.calYear, month = s.calMonth;
  var today = new Date();
  var todayKey = today.getFullYear() + '-' + String(today.getMonth()+1).padStart(2,'0') + '-' + String(today.getDate()).padStart(2,'0');
  var firstDay = new Date(year, month, 1);
  var lastDay  = new Date(year, month+1, 0);
  var startDow = firstDay.getDay();
  var total    = lastDay.getDate();
  var prevLast = new Date(year, month, 0).getDate();
  var DN = (typeof weekDayOrder === 'function') ? weekDayOrder() : ['S','M','T','W','T','F','S'];
  var lead = (typeof weekLeadOffset === 'function') ? weekLeadOffset(startDow) : startDow;
  var pad = function(n){ return String(n).padStart(2,'0'); };

  // 연도 선택 옵션
  var yearOpts = '';
  for (var y = year-5; y <= year+10; y++) {
    yearOpts += '<option value="' + y + '"' + (y===year?' selected':'') + '>' + y + '</option>';
  }
  // 월 선택 옵션
  var MN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var monthOpts = '';
  for (var m = 0; m < 12; m++) {
    monthOpts += '<option value="' + m + '"' + (m===month?' selected':'') + '>' + MN[m] + '</option>';
  }

  var html = '<div class="sdp-cal-hdr2">'
    + '<button class="sdp-cal-nav" onclick="pickerPrev(\'' + id + '\')">&#8249;</button>'
    + '<div class="sdp-cal-selects">'
    + '<select class="sdp-year-sel" onchange="pickerSetYear(\'' + id + '\',+this.value)">' + yearOpts + '</select>'
    + '<select class="sdp-month-sel" onchange="pickerSetMonth(\'' + id + '\',+this.value)">' + monthOpts + '</select>'
    + '</div>'
    + '<button class="sdp-cal-nav" onclick="pickerNext(\'' + id + '\')">&#8250;</button>'
    + '</div>'
    + '<div class="sdp-cal-grid2">';

  for (var di = 0; di < 7; di++) {
    var _dw = (typeof weekColDow === 'function') ? weekColDow(di) : di;
    html += '<div class="sdp-dh' + (_dw===0?' sdp-sun':_dw===6?' sdp-sat':'') + '">' + DN[di] + '</div>';
  }
  for (var i = 0; i < lead; i++) {
    html += '<div class="sdp-dc sdp-dim">' + (prevLast - lead + 1 + i) + '</div>';
  }
  for (var d = 1; d <= total; d++) {
    var _col = (lead + d - 1) % 7;
    var dow = (typeof weekColDow === 'function') ? weekColDow(_col) : _col;
    var dk  = year + '-' + pad(month+1) + '-' + pad(d);
    var cls = 'sdp-dc';
    if (dow === 0) cls += ' sdp-sun';
    if (dow === 6) cls += ' sdp-sat';
    if (dk === todayKey) cls += ' sdp-today';
    if (dk === s.dateStr) cls += ' sdp-sel';
    var tip = (s.toggleClear && dk === s.dateStr) ? ' title="Click again to clear the due date"' : '';
    html += '<div class="' + cls + '"' + tip + ' onclick="pickerPickDate(\'' + id + '\',' + year + ',' + (month+1) + ',' + d + ')">' + d + '</div>';
  }
  var filled = lead + total;
  var remain = (7 - (filled % 7)) % 7;
  for (var r = 1; r <= remain; r++) {
    html += '<div class="sdp-dc sdp-dim">' + r + '</div>';
  }
  html += '</div>';  // sdp-cal-grid2
  // 오늘로 이동 버튼
  //  Task 창 To Do 마감 달력은 닫기 = 창 전체를 닫는다 (달력만 감추면 [종일][시간] 줄만 남는다, 2026-12-04)
  var closeJs = (id.indexOf('rp-step-') === 0) ? 'rpStepDateClose(' + id.slice(8) + ')' : 'closePickerCal(\'' + id + '\')';
  html += '<div class="sdp-cal-footer">'
    + '<button class="sdp-today-btn" onclick="pickerGoToday(\'' + id + '\')">Today</button>'
    + '<button class="sdp-cal-close-btn" onclick="' + closeJs + '">Close</button>'
    + '</div>';
  return html;
}

function openPickerCal(id) {
  var w = document.getElementById('sdp-cal-' + id);
  if (!w) return;
  w.style.display = 'block';
  w.innerHTML = buildPickerCalHtml(id);
  // 캘린더를 다시 열 때는 시계를 감춰 '캘린더 → 시계' 순서를 유지
  var cw = document.getElementById('sdp-clockwrap-' + id);
  if (cw) cw.style.display = 'none';
}

function closePickerCal(id) {
  var w = document.getElementById('sdp-cal-' + id);
  if (w) w.style.display = 'none';
}

function togglePickerCal(id) {
  var w = document.getElementById('sdp-cal-' + id);
  if (!w) return;
  if (w.style.display === 'none') openPickerCal(id);
  else closePickerCal(id);
}

function pickerSetYear(id, year) {
  pickerState[id].calYear = year;
  var w = document.getElementById('sdp-cal-' + id);
  if (w) w.innerHTML = buildPickerCalHtml(id);
}

function pickerSetMonth(id, month) {
  pickerState[id].calMonth = month;
  var w = document.getElementById('sdp-cal-' + id);
  if (w) w.innerHTML = buildPickerCalHtml(id);
}

function pickerGoToday(id) {
  var now = new Date();
  pickerState[id].calYear  = now.getFullYear();
  pickerState[id].calMonth = now.getMonth();
  var w = document.getElementById('sdp-cal-' + id);
  if (w) w.innerHTML = buildPickerCalHtml(id);
}

function pickerPrev(id) {
  var s = pickerState[id];
  s.calMonth--;
  if (s.calMonth < 0) { s.calMonth = 11; s.calYear--; }
  var w = document.getElementById('sdp-cal-' + id);
  if (w) w.innerHTML = buildPickerCalHtml(id);
}

function pickerNext(id) {
  var s = pickerState[id];
  s.calMonth++;
  if (s.calMonth > 11) { s.calMonth = 0; s.calYear++; }
  var w = document.getElementById('sdp-cal-' + id);
  if (w) w.innerHTML = buildPickerCalHtml(id);
}

function pickerPickDate(id, year, month, day) {
  var s = pickerState[id];
  var pad = function(n){ return String(n).padStart(2,'0'); };
  var picked = year + '-' + pad(month) + '-' + pad(day);
  // 이미 고른 날짜를 다시 누르면 해제한다.
  //  To Do 마감일 달력에는 '지우기' 버튼이 없다(세로를 줄이려고 뺐다).
  //  대신 고른 날짜를 한 번 더 눌러 지운다 — 자리를 차지하지 않는 방법이다.
  //  ⚠️ toggleClear 를 켠 피커에서만 동작한다. clearPicker 는 시각(timeStr)까지
  //     함께 지우므로, 시계가 붙은 피커에서 켜면 시간까지 날아간다.
  if (s.toggleClear && s.dateStr === picked) { clearPicker(id); return; }
  s.dateStr = picked;
  s.calYear = year; s.calMonth = month - 1;
  var textEl = document.getElementById('sdp-text-' + id);
  if (textEl) textEl.value = formatDateDisplay(s.dateStr);
  var df = document.getElementById('sdp-df-' + id);
  if (df) { df.setAttribute('data-date', s.dateStr); df.innerHTML = sdpFieldInner(id, s.dateStr, df.getAttribute('data-cal')); }
  updatePickerPreview(id);
  // 일자 선택이 끝나면 캘린더는 감추고 시계를 노출
  closePickerCal(id);
  var cw = document.getElementById('sdp-clockwrap-' + id);
  if (cw) { cw.style.display = 'block'; pickerState[id].clockMode = 'hour'; refreshClock(id); }
  var tr = document.getElementById('sdp-timerow-' + id);
  if (tr) tr.style.display = 'flex';
  onPickerChanged(id);
}

// 시간 입력 자동 포맷 (1800 → 18:00)
function pickerTimeInput(e, id) {
  var el = e.target;
  var v = el.value.replace(/\D/g,'').slice(0,4);
  el.value = (v.length === 4) ? v.slice(0,2) + ':' + v.slice(2)
           : (v.length === 3) ? v.slice(0,1) + ':' + v.slice(1) : v;
  pickerSetTime(id);
}
function pickerSetTime(id) {
  var s = pickerState[id]; if (!s) return;
  var timeEl = document.getElementById('sdp-time-' + id);
  var v = timeEl ? timeEl.value.trim() : '';
  var m = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (m) { var hh = Math.min(23, +m[1]), mm = Math.min(59, +m[2]); s.timeStr = String(hh).padStart(2,'0') + ':' + String(mm).padStart(2,'0'); }
  else s.timeStr = null;
  updatePickerPreview(id);
  onPickerChanged(id);
}

function onPickerText(id) {
  var s = pickerState[id];
  var textEl = document.getElementById('sdp-text-' + id);
  var raw = textEl ? textEl.value.replace(/\D/g,'') : '';
  var parsed = parseNumericDate(raw);
  if (parsed) {
    s.dateStr = parsed.dateStr;
    if (parsed.timeStr) { s.timeStr = parsed.timeStr; var te = document.getElementById('sdp-time-' + id); if(te) te.value = parsed.timeStr; }
    s.calYear = parsed.year; s.calMonth = parsed.month;
    var w = document.getElementById('sdp-cal-' + id);
    if (w && w.style.display !== 'none') w.innerHTML = buildPickerCalHtml(id);
    onPickerChanged(id);
  } else { s.dateStr = null; s.timeStr = null; }
  updatePickerPreview(id);
}

function onPickerKey(event, id) {
  if (event.key === 'Escape') closePickerCal(id);
  if (event.key === 'Enter')  onPickerChanged(id);
}

function updatePickerPreview(id) {
  // preview 요소가 없을 수도 있음 (새 UI에서는 사용 안 함)
  var el = document.getElementById('sdp-prev-' + id);
  if (!el) return;
  var s = pickerState[id];
  if (!s || !s.dateStr) { el.textContent = ''; return; }
  var raw = s.dateStr.replace(/-/g,'') + (s.timeStr ? s.timeStr.replace(':','') : '');
  var parsed = parseNumericDate(raw);
  el.textContent = parsed ? formatPickerPreview(parsed) : '';
}

function clearPicker(id) {
  var s = pickerState[id];
  if (!s) return;
  s.dateStr = null; s.timeStr = null;
  var textEl = document.getElementById('sdp-text-' + id);
  if (textEl) textEl.value = '';
  var df = document.getElementById('sdp-df-' + id);
  if (df) { df.setAttribute('data-date', ''); df.innerHTML = sdpFieldInner(id, '', df.getAttribute('data-cal')); }
  var timeEl = document.getElementById('sdp-time-' + id);
  if (timeEl) timeEl.value = '';
  updatePickerPreview(id);
  closePickerCal(id);
  onPickerChanged(id);
}

function onPickerChanged(id) {
  if (id === 'dp-due')      saveDpDateTimeFromPicker();
  if (id === 'dp-start')    saveDpStartFromPicker();
  if (id === 'dp-reminder') saveReminderFromPicker();
  if (id.indexOf('rp-step-') === 0) rpSaveStepFromPicker(id);
  if (id.indexOf('stepf-') === 0) {
    var sid = id.slice(6);
    var hid = document.getElementById('step-date-' + sid);
    if (hid) hid.value = getPickerValue(id).dateStr || '';
  }
}

function saveReminderFromPicker() {
  if (!detailTaskId) return;
  var task = tasks.find(function(t){ return t.id === detailTaskId; });
  if (!task) return;
  var pv = getPickerValue('dp-reminder');
  task.reminder = pv.dateStr ? pv.dateStr + 'T09:00:00' : null;
  if (task.reminder) scheduleReminder(task);
  saveTasks(); renderTasks();
}

function saveDpDateTimeFromPicker() {
  if (!detailTaskId) return;
  var task = tasks.find(function(t){ return t.id === detailTaskId; });
  if (!task) return;
  var pv = getPickerValue('dp-due');
  if (!pv.dateStr) {
    task.dueDateTime = null; task.hasTime = false;
  } else {
    task.dueDateTime = pv.dateStr + 'T00:00:00';   // 날짜 전용(시간 제거)
    task.hasTime = false;
  }
  saveTasks(); renderTasks();
  // 행 레이블 업데이트
  var rowItem = document.getElementById('dp-date-inputs');
  if (rowItem) {
    var prev = rowItem.previousElementSibling;
    if (prev) {
      var lbl = prev.querySelector('.dp-row-label');
      if (lbl) {
        lbl.textContent = task.dueDateTime ? formatDueDate(task.dueDateTime, false) : 'Add due date';
        lbl.classList.toggle('is-set', !!task.dueDateTime);
      }
      var rmBtn = prev.querySelector('.dp-row-remove');
      if (task.dueDateTime && !rmBtn) {
        prev.insertAdjacentHTML('beforeend', '<button class="dp-row-remove" onclick="clearDpDue(event)">✕</button>');
      } else if (!task.dueDateTime && rmBtn) {
        rmBtn.remove();
      }
    }
  }
}

// ============================================
//  📋 디테일 패널
// ============================================

function buildDetailPanelHTML(task) {
  task.steps = task.steps || [];
  task.reminder = task.reminder || null;
  task.assignees = Array.isArray(task.assignees) ? task.assignees : (task.assignee ? [task.assignee] : []);
  task.repeat = task.repeat || null;

  const startLabel    = task.startDate   ? formatDueDate(task.startDate, false)          : 'Set start date';
  const dueLabel      = task.dueDateTime ? formatDueDate(task.dueDateTime, false) : 'Set due date';
  const reminderLabel = task.reminder    ? formatDueDate(task.reminder, true)             : 'Set reminder';
  const repeatLabel   = task.repeat      ? REPEAT_LABELS[task.repeat]                     : 'Set repeat';
  if (!Array.isArray(task.assignees)) task.assignees = task.assignee ? [task.assignee] : [];
  const hasAssignees    = task.assignees.length > 0;
  const assigneeLabel   = hasAssignees ? task.assignees.join(', ') : 'Add coworker';
  const createdDt     = new Date(task.createdAt);
  const createdStr    = 'Created ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][createdDt.getMonth()] + ' ' + createdDt.getDate();

  const stepsHtml = buildStepsHtml(task);

  const repeatOptions = Object.entries(REPEAT_LABELS).map(([val, label]) =>
    '<button class="repeat-option '+(task.repeat===val?'active':'')+'" onclick="setRepeat(\''+val+'\')">'+label+'</button>'
  ).join('');

  let html = '';

  // 헤더
  html += '<div class="dp-header">'
    + '<div class="dp-check-row">'
    + '<div class="task-check dp-check '+(task.completed?'is-done':'')+'" onclick="toggleCompleteFromPanel()"></div>'
    + '<textarea class="dp-title-area" id="dp-title-area" oninput="scheduleDpTitleSave()" rows="1">'+escapeHtml(task.text)+'</textarea>'
    + '</div>'
    + '<button class="dp-star task-star '+(task.starred?'starred':'')+'" onclick="toggleStarFromPanel()">'
    + (task.starred?'★':'☆')+'</button></div>';

  // 단계 섹션
  html += '<div class="dp-steps-section"><div class="dp-section-label">📋 TO DO</div>'
    + '<div id="dp-steps-list">'+stepsHtml+'</div>'
    + '<div class="dp-add-step">'
    + '<div class="task-check step-check" style="opacity:0.25;cursor:default;"></div>'
    + '<input type="text" id="dp-step-input" class="dp-step-input" aria-label="Add to-do" onkeydown="handleStepInput(event,'+task.id+')">'
    + '<button class="step-add-btn" onclick="addStep('+task.id+')">+</button>'
    + '</div></div>';

  html += '<div class="dp-divider"></div>';

  // 속성 섹션 (박스형 필드로 통일)
  html += '<div class="dp-properties">';

  // 🔮 프로젝트
  html += buildTaskCatHTML(task);

  // 🗓️ 시작일 (캘린더 드롭다운, 날짜만)
  const startDateStr = task.startDate ? toDateInputVal(task.startDate) : null;
  html += '<div class="field-group"><label class="field-label">Start</label>'
    + buildPickerHtml('dp-start', startDateStr, null) + '</div>';

  // 📅 기한 (캘린더 드롭다운, 날짜만)
  const dpDateStr = task.dueDateTime ? toDateInputVal(task.dueDateTime) : null;
  html += '<div class="field-group"><label class="field-label">Due</label>'
    + buildPickerHtml('dp-due', dpDateStr, null) + '</div>';

  // 👥 협업자 (여러 명)
  const assigneeTags = task.assignees.map(a =>
    '<span class="assignee-tag">' + escapeHtml(a)
    + '<button class="assignee-tag-del" onclick="removeAssignee(event,\'' + escapeHtml(a).replace(/'/g,'&#39;') + '\')">✕</button></span>'
  ).join('');
  html += '<div class="field-group"><label class="field-label">Coworkers</label>'
    + '<div class="assignee-tags" id="dp-assignee-tags">' + assigneeTags + '</div>'
    + '<div style="display:flex;gap:6px;margin-top:6px;">'
    + '<input type="text" id="dp-assignee-input" class="field-input" aria-label="Name or email" style="flex:1;" onkeydown="if(event.key===\'Enter\')addAssignee()">'
    + '<button class="sub-form-save" onclick="addAssignee()">Add</button>'
    + '</div></div>';

  // 🔗 연계 TASK (이전/다음)
  const prevTaskIds = Array.isArray(task.prevTaskIds) ? task.prevTaskIds : [];
  const nextTaskIds = Array.isArray(task.nextTaskIds) ? task.nextTaskIds : [];
  const prevTags = prevTaskIds.map(pid => {
    const pt = tasks.find(t => t.id === pid);
    if (!pt) return '';
    return '<span class="dep-tag">'
      + escapeHtml(pt.text.replace(/^\[\d{6}\] /, '').substring(0,20))
      + '<button class="dep-tag-del" onclick="removeDepTask(event,'+task.id+','+pid+',\'prev\')">✕</button></span>';
  }).join('');
  const nextTags = nextTaskIds.map(nid => {
    const nt = tasks.find(t => t.id === nid);
    if (!nt) return '';
    return '<span class="dep-tag">'
      + escapeHtml(nt.text.replace(/^\[\d{6}\] /, '').substring(0,20))
      + '<button class="dep-tag-del" onclick="removeDepTask(event,'+task.id+','+nid+',\'next\')">✕</button></span>';
  }).join('');

  html += '<div class="field-group"><label class="field-label">Linked tasks</label>'
    + '<div class="dp-dep-wrap" style="display:flex;flex-direction:column;gap:8px;">'
    + '<div class="dep-section">'
    + '<div class="dep-label">Before</div>'
    + '<div class="dep-tags" id="dp-prev-tags">' + prevTags + '</div>'
    + '<div style="display:flex;gap:6px;">'
    + '<select class="dep-pick-sel" id="dp-prev-sel">'
    + '<option value="">Choose a task</option>'
    + tasks.filter(t => t.id !== task.id && !prevTaskIds.includes(t.id))
        .map(t => '<option value="'+t.id+'">'+escapeHtml(t.text.replace(/^\[\d{6}\] /,'').substring(0,30))+'</option>').join('')
    + '</select>'
    + '<button class="sub-form-save" onclick="addDepTask('+task.id+',\'prev\')">Add</button>'
    + '</div></div>'
    + '<div class="dep-section">'
    + '<div class="dep-label">After</div>'
    + '<div class="dep-tags" id="dp-next-tags">' + nextTags + '</div>'
    + '<div style="display:flex;gap:6px;">'
    + '<select class="dep-pick-sel" id="dp-next-sel">'
    + '<option value="">Choose a task</option>'
    + tasks.filter(t => t.id !== task.id && !nextTaskIds.includes(t.id))
        .map(t => '<option value="'+t.id+'">'+escapeHtml(t.text.replace(/^\[\d{6}\] /,'').substring(0,30))+'</option>').join('')
    + '</select>'
    + '<button class="sub-form-save" onclick="addDepTask('+task.id+',\'next\')">Add</button>'
    + '</div></div>'
    + '</div></div>';

  html += '</div>'; // end dp-properties

  // 푸터
  html += '<div class="dp-footer">'
    + '<button class="dp-save-btn" onclick="saveAndClosePanel()">Save</button>'
    + '<button class="dp-close-btn" onclick="closeDetailPanel()">Close</button>'
    + '<span class="dp-created">'+createdStr+'</span>'
    + '<button class="dp-delete-btn" onclick="deleteFromPanel()" title="Delete task" aria-label="Delete task">🗑️</button></div>';

  return html;
}

function buildStepsHtml(task) {
  return (task.steps||[]).map(s => {
    const hasDate = !!s.dueDateTime;
    const ds = hasDate ? getDueStatus(s.dueDateTime) : '';
    const dateBadge = hasDate
      ? '<span class="due-badge step-date-badge ' + ds + '" onclick="event.stopPropagation();toggleStepDateForm(' + s.id + ')">📅 '
        + formatDueDate(s.dueDateTime, false) + '</span>'
      : '';
    const dateForm = '<div class="dp-sub-form step-date-form" id="dp-step-date-form-' + s.id + '" style="display:none;">'
      + '<input type="hidden" id="step-date-' + s.id + '" value="' + (hasDate ? toDateInputVal(s.dueDateTime) : '') + '">'
      + buildPickerHtml('stepf-' + s.id, hasDate ? toDateInputVal(s.dueDateTime) : '', null, true)
      + '<button class="sub-form-save" onclick="saveStepDate(' + task.id + ',' + s.id + ')">Set</button>'
      + '<button class="dp-date-clear" onclick="clearStepDate(' + task.id + ',' + s.id + ')">✕ Clear</button>'
      + '</div>';
    return '<div class="dp-step" id="dp-step-' + s.id + '">'
      + '<div class="task-check step-check ' + (s.completed ? 'is-done' : '') + '" onclick="toggleStep(' + task.id + ',' + s.id + ')"></div>'
      + '<div class="step-content">'
      + '<span class="step-text ' + (s.completed ? 'is-done' : '') + '" contenteditable="true" spellcheck="false"'
      +   ' title="Click to edit" onmousedown="event.stopPropagation();" onclick="event.stopPropagation();"'
      +   ' onkeydown="if(event.key===\'Enter\'){event.preventDefault();this.blur();}"'
      +   ' onblur="saveStepTextEdit(' + task.id + ',' + s.id + ',this)">' + escapeHtml(s.text) + '</span>'
      + (dateBadge ? '<div class="step-meta">' + dateBadge + '</div>' : '')
      + '</div>'
      + '<button class="step-cal-btn' + (hasDate ? ' has-date' : '') + '" onclick="event.stopPropagation();toggleStepDateForm(' + s.id + ')" title="Set due date">'
      + (hasDate ? '📅 ' + formatDueDate(s.dueDateTime, false) : 'Due')
      + '</button>'
      + '<button class="step-delete" onclick="deleteStep(' + task.id + ',' + s.id + ')">✕</button></div>'
      + dateForm;
  }).join('');
}

// 상세창 = 생성창과 동일한 통합 템플릿(수정 모드)으로 통일
function openDetailPanel(id) {
  var task = tasks.find(function(t){ return t.id === id; });
  if (!task) return;
  openNewTaskPanel(id, null);
  renderTasks();
}

// ============================================
//  🏷 공통 카테고리 선택 (영역/목표)
// ============================================

// ── SECTION 선택 시 핵심목표(만다라트 subGoal) 자동 연결 ──
// SECTION[i] === 핵심목표[i] (1:1 동일 개념, 별도 선택 불필요)

// ============================================
//  🔮 프로젝트(만다라트 실행과제) 커스텀 드롭다운 + 즐겨찾기
// ============================================
var MDT_FAV_KEY = 'mdtFavActions';
var _projDDCallbacks = {};

function getMdtFavs() {
  try { return JSON.parse(localStorage.getItem(MDT_FAV_KEY)) || []; } catch (e) { return []; }
}
function saveMdtFavs(arr) { localStorage.setItem(MDT_FAV_KEY, JSON.stringify(arr)); }
function isMdtFav(key) { return getMdtFavs().indexOf(key) !== -1; }
function toggleMdtFavKey(key) {
  var f = getMdtFavs(); var i = f.indexOf(key);
  if (i === -1) f.push(key); else f.splice(i, 1);
  saveMdtFavs(f);
}

// ── Task 의 연도 (Project 연도와 맞춰 보는 기준) ──
// Start 연도와 Due 연도. 날짜가 하나도 없으면 빈 배열 — 연도를 따질 수 없다.
function taskDateYear(v) {
  if (!v) return null;
  var m = /^(\d{4})/.exec(String(v));
  if (m) return parseInt(m[1], 10);
  var d = new Date(v);
  return isNaN(d.getTime()) ? null : d.getFullYear();
}
function taskDateYears(startVal, dueVal) {
  var out = [];
  [taskDateYear(startVal), taskDateYear(dueVal)].forEach(function(y) {
    if (y && out.indexOf(y) === -1) out.push(y);
  });
  return out.sort();
}
// Project(또는 Section) 가 Task 의 연도(Start·Due 중 하나)와 다른 연도의 만다라트에 걸려 있으면 true
function taskProjYearMismatch(task) {
  var a = task && (task.mdtAction || task.mdtGoal);
  if (!a || a.year == null) return false;
  var ys = taskDateYears(task.startDate, task.dueDateTime);
  if (!ys.length) return false;
  return ys.indexOf(parseInt(a.year, 10)) === -1;
}

// ── Task ↔ 만다라트 연결 (2026-11-10) ──
// Task 는 Section 에만 걸 수도 있고(Project 없이), Section + Project 에 걸 수도 있다.
//  link = { year, sgId, sgText, sgEmoji, actionId, text } — actionId 가 null 이면 Section 에만 걸린 것
//  저장 모양은 예전 그대로: task.mdtGoal (Section) · task.mdtAction (Project)
function mdtSgOf(year, sgId) {
  var m = (typeof getMdt === 'function') ? getMdt(parseInt(year, 10)) : null;
  if (!m || !m.subGoals) return null;
  return m.subGoals.find(function(s){ return s.id === parseInt(sgId, 10); }) || null;
}
function mdtLinkOf(task) {
  if (!task) return null;
  var a = task.mdtAction, g = task.mdtGoal, sg;
  if (a && (a.sgId != null || a.text)) {
    sg = (a.sgId != null) ? mdtSgOf(a.year, a.sgId) : null;
    return { year: a.year, sgId: a.sgId != null ? a.sgId : null, sgText: sg ? sg.text : ((g && g.text) || ''),
             sgEmoji: sg ? (sg.emoji || '') : '', actionId: a.actionId != null ? a.actionId : null, text: a.text || '' };
  }
  if (g && g.sgId != null) {
    sg = mdtSgOf(g.year, g.sgId);
    return { year: g.year, sgId: g.sgId, sgText: sg ? sg.text : (g.text || ''), sgEmoji: sg ? (sg.emoji || '') : '', actionId: null, text: '' };
  }
  return null;
}
// 링크 → 저장할 두 칸. Project 를 고르면 Section 칸도 같은 Section 으로 맞춘다.
function mdtLinkParts(link) {
  if (!link || link.sgId == null && link.actionId == null) return { mdtGoal: null, mdtAction: null };
  var goal = (link.sgId != null) ? { year: link.year, sgId: link.sgId, text: link.sgText || '' } : null;
  var act  = (link.actionId != null) ? { year: link.year, sgId: link.sgId, actionId: link.actionId, text: link.text || '' } : null;
  return { mdtGoal: goal, mdtAction: act };
}
// 드롭다운에서 고른 연결을 Task 에 쓴다.
//  예전 라이프휠 칸(lwSection*)은 지운다 — Gantt·WBS 가 그 칸을 먼저 읽어서, 남아 있으면 화면마다 다른 Section 이 보인다.
function mdtLinkApply(task, link) {
  var p = mdtLinkParts(link);
  if (p.mdtGoal) task.mdtGoal = p.mdtGoal; else delete task.mdtGoal;
  if (p.mdtAction) task.mdtAction = p.mdtAction; else delete task.mdtAction;
  delete task.lwSection; delete task.lwSectionName; delete task.lwSectionEmoji;
}
function mdtLinkLabel(link) {
  if (!link) return 'None';
  if (link.actionId != null) return link.text || '(Untitled project)';
  return (link.sgEmoji ? link.sgEmoji + ' ' : '') + (link.sgText || ('Section ' + link.sgId)) + ' · Whole section';
}
// 드롭다운에 보일 Section 묶음 — Project 가 없는 Section 도 고를 수 있게 모두 싣는다
function getMdtSectionGroups(years) {
  if (typeof loadMandalarts === 'function') loadMandalarts();
  var mdts = [];
  if (years && years.length) {
    years.forEach(function(y){ var m = (typeof getMdt === 'function') ? getMdt(y) : null; if (m) mdts.push(m); });
  } else if (typeof mandalarts !== 'undefined' && mandalarts.length) {
    var yr = (typeof currentMdtYear !== 'undefined' && currentMdtYear) ? currentMdtYear
           : (typeof lwCurrentYear !== 'undefined' && lwCurrentYear) ? lwCurrentYear : null;
    var m0 = (yr && typeof getMdt === 'function') ? getMdt(yr) : null;
    mdts.push(m0 || mandalarts.slice().sort(function(a, b){ return b.year - a.year; })[0]);
  }
  var out = [];
  mdts.forEach(function(m) {
    mdtSectionsOrdered(m).forEach(function(sg) {   // Life Wheel · 만다라트에서 끌어 정한 순서
      if (!sg.text || !String(sg.text).trim()) return;
      var key = m.year + ':' + sg.id;
      out.push({ year: m.year, sgId: sg.id, sgText: sg.text, sgEmoji: sg.emoji || '', key: key,
                 projects: (sg.actions || []).filter(function(a){ return a.text; }).map(function(a) {
                   var k = key + ':' + a.id;
                   return { year: m.year, sgId: sg.id, sgText: sg.text, sgEmoji: sg.emoji || '', actionId: a.id, text: a.text, key: k, fav: isMdtFav(k) };
                 }) });
    });
  });
  return out;
}
function mdtLinkFromKey(key) {
  if (!key) return null;
  var parts = String(key).split(':');
  var year = parseInt(parts[0], 10), sgId = parseInt(parts[1], 10);
  var sg = mdtSgOf(year, sgId);
  if (!sg) return null;
  var link = { year: year, sgId: sgId, sgText: sg.text, sgEmoji: sg.emoji || '', actionId: null, text: '' };
  if (parts.length > 2) {
    var act = (sg.actions || []).find(function(a){ return a.id === parseInt(parts[2], 10); });
    if (!act) return null;
    link.actionId = act.id; link.text = act.text;
  }
  return link;
}

// 만다라트의 비어있지 않은 실행과제 목록 — 즐겨찾기 우선 정렬
//  years 를 주면 그 연도(들)의 만다라트만, 안 주면 현재(또는 가장 최근) 만다라트
function getMdtProjects(years) {
  if (typeof loadMandalarts === 'function') loadMandalarts();
  if (years && years.length) {
    var ylist = [];
    years.forEach(function(y) {
      var m = (typeof getMdt === 'function') ? getMdt(y) : null;
      if (m) mdtProjectsOf(m, ylist);
    });
    return mdtSortFavs(ylist);
  }
  var mdt = null;
  if (typeof mandalarts !== 'undefined' && mandalarts.length) {
    var yr = (typeof currentMdtYear !== 'undefined' && currentMdtYear) ? currentMdtYear
           : (typeof lwCurrentYear !== 'undefined' && lwCurrentYear) ? lwCurrentYear : null;
    mdt = (yr && typeof getMdt === 'function') ? getMdt(yr) : null;
    if (!mdt) mdt = mandalarts.slice().sort(function(a, b){ return b.year - a.year; })[0];
  }
  var list = [];
  if (mdt) mdtProjectsOf(mdt, list);
  return mdtSortFavs(list);
}

function mdtProjectsOf(mdt, list) {
  var year = mdt.year;
  (mdt.subGoals || []).forEach(function(sg) {
    (sg.actions || []).forEach(function(act) {
      if (!act.text) return;
      var key = year + ':' + sg.id + ':' + act.id;
      list.push({ year: year, sgId: sg.id, sgText: sg.text, sgEmoji: sg.emoji,
                  actionId: act.id, text: act.text, key: key, fav: isMdtFav(key) });
    });
  });
  return list;
}

function mdtSortFavs(list) {
  var favs = getMdtFavs();
  list.sort(function(a, b) {
    if (a.fav && !b.fav) return -1;
    if (!a.fav && b.fav) return 1;
    if (a.fav && b.fav) return favs.indexOf(a.key) - favs.indexOf(b.key);
    return 0;
  });
  return list;
}

// selected = link (mdtLinkOf) — Section 에만 걸린 것도 이름표에 보인다
function buildProjectDropdown(domId, selected) {
  var label = escapeHtml(mdtLinkLabel(selected));
  return '<div class="proj-dd" id="' + domId + '">'
    + '<button type="button" class="proj-dd-trigger' + (selected ? ' is-set' : '') + '" onclick="toggleProjDD(\'' + domId + '\')">'
    + '<span class="proj-dd-cur">' + label + '</span><span class="proj-dd-arrow">▾</span></button>'
    + '<div class="proj-dd-panel" style="display:none;"></div>'
    + '</div>';
}

function toggleProjDD(domId) {
  var dd = document.getElementById(domId); if (!dd) return;
  var panel = dd.querySelector('.proj-dd-panel'); if (!panel) return;
  var open = panel.style.display !== 'none';
  document.querySelectorAll('.proj-dd-panel').forEach(function(p){ p.style.display = 'none'; });
  if (open) { panel.style.display = 'none'; return; }
  panel.innerHTML = buildProjDDList(domId);
  panel.style.display = 'block';
}

// 드롭다운이 붙은 Task 의 연도 — 편집 중인 폼(rp)은 아직 저장 전인 입력칸 값을 본다
function projDDYears(domId) {
  if (domId === 'rp-proj') {
    return taskDateYears(parseRpDateTime('rp-start-dt').dateStr, parseRpDateTime('rp-due-dt').dateStr);
  }
  if (domId === 'tlc-q-proj' && typeof calQuickYears === 'function') return calQuickYears();
  if (domId === 'dp-proj' && typeof detailTaskId !== 'undefined' && detailTaskId) {
    var t = tasks.find(function(x){ return x.id === detailTaskId; });
    if (t) return taskDateYears(t.startDate, t.dueDateTime);
  }
  return [];
}

// 목록: 즐겨찾기 Project → Section 마다 [Section 줄 + 그 아래 Project]
//  Section 줄을 누르면 Project 없이 Section 에만 건다 (옛 연도처럼 Project 를 세우지 않은 해에 쓴다)
function _projDDProjHtml(domId, p, showSg, multi) {
  return '<div class="proj-dd-opt' + (showSg ? '' : ' proj-dd-sub') + '">'
    + '<button type="button" class="proj-dd-star' + (p.fav ? ' on' : '') + '" onclick="event.stopPropagation();projDDToggleFav(\'' + domId + '\',\'' + p.key + '\')">' + (p.fav ? '★' : '☆') + '</button>'
    + '<span class="proj-dd-opt-label" onclick="projDDSelect(\'' + domId + '\',\'' + p.key + '\')">'
    + (showSg ? '<span class="proj-dd-opt-sg">' + escapeHtml((multi ? p.year + ' · ' : '') + (p.sgEmoji || '') + ' ' + p.sgText) + '</span>' : '')
    + '<span class="proj-dd-opt-txt">' + escapeHtml(p.text) + '</span>'
    + '</span></div>';
}
function buildProjDDList(domId) {
  var years = projDDYears(domId);
  var groups = getMdtSectionGroups(years);
  var html = '<div class="proj-dd-opt proj-dd-none" onclick="projDDSelect(\'' + domId + '\',\'\')">None</div>';
  if (!groups.length) {
    return html + '<div class="proj-dd-empty">'
      + (years.length ? years.join('·') + '' : '')
      + '</div>';
  }
  var multi = years.length > 1;
  var favs = [];
  groups.forEach(function(g){ g.projects.forEach(function(p){ if (p.fav) favs.push(p); }); });
  if (favs.length) {
    html += '<div class="proj-dd-group">★ Favorites</div>';
    mdtSortFavs(favs).forEach(function(p){ html += _projDDProjHtml(domId, p, true, multi); });
  }
  var lastYear = null;
  groups.forEach(function(g) {
    if (multi && g.year !== lastYear) { html += '<div class="proj-dd-group">' + g.year + '</div>'; lastYear = g.year; }
    html += '<div class="proj-dd-opt proj-dd-sec" onclick="projDDSelect(\'' + domId + '\',\'' + g.key + '\')">'
      + '<span class="proj-dd-sec-name">' + escapeHtml((g.sgEmoji ? g.sgEmoji + ' ' : '') + g.sgText) + '</span>'
      + '<span class="proj-dd-sec-hint">Whole section</span></div>';
    g.projects.forEach(function(p){ html += _projDDProjHtml(domId, p, false, multi); });
  });
  return html;
}

function projDDToggleFav(domId, key) {
  toggleMdtFavKey(key);
  var dd = document.getElementById(domId); if (!dd) return;
  var panel = dd.querySelector('.proj-dd-panel');
  if (panel) panel.innerHTML = buildProjDDList(domId);
}

// key = 'year:sgId' (Section 에만) | 'year:sgId:actionId' (Project) | '' (없음). 콜백에는 link 를 넘긴다.
function projDDSelect(domId, key) {
  var sel = mdtLinkFromKey(key);
  var dd = document.getElementById(domId);
  if (dd) {
    var cur = dd.querySelector('.proj-dd-cur');
    if (cur) cur.textContent = mdtLinkLabel(sel);
    var trig = dd.querySelector('.proj-dd-trigger');
    if (trig) trig.classList.toggle('is-set', !!sel);
    var panel = dd.querySelector('.proj-dd-panel'); if (panel) panel.style.display = 'none';
  }
  var cb = _projDDCallbacks[domId];
  if (typeof cb === 'function') cb(sel);
}

// 패널 바깥 클릭 시 닫기
document.addEventListener('click', function(e) {
  if (!e.target.closest || !e.target.closest('.proj-dd')) {
    document.querySelectorAll('.proj-dd-panel').forEach(function(p){ p.style.display = 'none'; });
  }
});

// 디테일 패널 프로젝트 행
function buildTaskCatHTML(task) {
  return '<div class="field-group">'
    + '<label class="field-label">Project</label>'
    + buildProjectDropdown('dp-proj', mdtLinkOf(task))
    + '</div>';
}

function dpProjectSelect(sel) {
  if (!detailTaskId) return;
  var task = tasks.find(function(t){ return t.id === detailTaskId; });
  if (!task) return;
  mdtLinkApply(task, sel);
  saveTasks(); renderTasks();
}

function buildActionOptsForTask(task, mdt) {
  let opts = '<option value="">No project</option>';
  if (!mdt) return opts;
  // SECTION[i] → subGoals[i] 직접 매핑
  const idx = (task.lwSection !== null && task.lwSection !== undefined) ? task.lwSection : null;
  if (idx === null) return opts;
  const sg = mdt.subGoals[idx];
  if (!sg || !sg.actions) return opts;
  sg.actions.forEach(function(act) {
    if (!act.text) return;
    const sel = (task.mdtAction && task.mdtAction.actionId === act.id) ? ' selected' : '';
    opts += `<option value="${act.id}" data-text="${String(act.text).replace(/"/g,'&quot;')}"${sel}>${act.text}</option>`;
  });
  return opts;
}

function taskSetLwSection(taskId, sel) {
  const task = tasks.find(t => t.id === taskId);
  if (!task) return;
  const val = sel.value;
  if (!val) {
    delete task.lwSection; delete task.lwSectionName; delete task.lwSectionEmoji;
    delete task.mdtGoal;   delete task.mdtAction;
  } else {
    const idx = parseInt(val);
    if (typeof loadLifeWheel === 'function') loadLifeWheel();
    const secs = (typeof getLwSections === 'function') ? getLwSections() : [];
    const sec = secs[idx];
    task.lwSection = idx;
    task.lwSectionName  = sec ? sec.name  : '';
    task.lwSectionEmoji = sec ? sec.emoji : '';
    // SECTION = 만다라트 핵심목표 자동 연결 (subGoals[i])
    const year = (typeof lwCurrentYear !== 'undefined' && lwCurrentYear) ? lwCurrentYear : new Date().getFullYear();
    const mdt  = (typeof getMdt === 'function') ? getMdt(year) : null;
    if (mdt && mdt.subGoals[idx]) {
      const sg = mdt.subGoals[idx];
      task.mdtGoal = { year, sgId: sg.id, text: sg.text };
    } else {
      delete task.mdtGoal;
    }
    delete task.mdtAction;
  }
  saveTasks();
}

function taskSetAction(taskId, sel) {
  const task = tasks.find(t => t.id === taskId);
  if (!task) return;
  if (!sel.value) {
    delete task.mdtAction;
  } else {
    const actionId = parseInt(sel.value);
    const opt = sel.selectedOptions[0];
    const year = (typeof lwCurrentYear !== 'undefined' && lwCurrentYear) ? lwCurrentYear : new Date().getFullYear();
    const sgId = task.mdtGoal ? task.mdtGoal.sgId : null;
    task.mdtAction = { year, sgId, actionId, text: opt.dataset.text || sel.options[sel.selectedIndex].text };
  }
  saveTasks();
}

function saveAndClosePanel() {
  saveDpTitle();
  // 날짜 피커가 열려있으면 저장
  if (typeof saveDpDateTimeFromPicker === 'function') saveDpDateTimeFromPicker();
  closeDetailPanel();
}

function closeDetailPanel() {
  saveDpTitle();
  detailTaskId = null;
  // 새 레이아웃
  var rp = document.getElementById('right-panel');
  if (rp) rp.classList.remove('open');
  // 구 레이아웃 폴백
  var dp = document.getElementById('detail-panel');
  if (dp) dp.style.display = 'none';
  renderTasks();
  var _fnName = MENU_RENDERERS[currentMenu];
  if (_fnName && typeof window[_fnName] === 'function') window[_fnName]();
}

function toggleDpSubForm(targetId) {
  const ids = ['dp-start-inputs','dp-reminder-form','dp-date-inputs','dp-repeat-options','dp-assignee-form','dp-dep-form'];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (id === targetId) {
      const wasOpen = el.style.display !== 'none';
      el.style.display = wasOpen ? 'none' : 'flex';
      if (!wasOpen && id === 'dp-assignee-form')
        setTimeout(() => document.getElementById('dp-assignee-input')?.focus(), 50);
    } else {
      el.style.display = 'none';
    }
  });
}

function scheduleDpTitleSave() {
  clearTimeout(dpTitleSaveTimer);
  dpTitleSaveTimer = setTimeout(saveDpTitle, 500);
  const ta = document.getElementById('dp-title-area');
  if (ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }
}

function saveDpTitle() {
  if (!detailTaskId) return;
  const ta = document.getElementById('dp-title-area');
  if (!ta) return;
  const newText = ta.value.trim();
  if (!newText) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (task && task.text !== newText) {
    task.text = newText; saveTasks();
    const el = document.querySelector('#task-item-'+detailTaskId+' .task-title');
    if (el) el.textContent = newText;
  }
}

function toggleCompleteFromPanel() { if (detailTaskId) toggleComplete(detailTaskId); }
function toggleStarFromPanel()     { if (detailTaskId) toggleStar(detailTaskId); }

function deleteFromPanel() {
  if (!detailTaskId) return;
  const id = detailTaskId; closeDetailPanel(); deleteTask(id);
}

// ============================================
//  📝 TO DO (Steps)
// ============================================

function addStep(taskId) {
  const input = document.getElementById('dp-step-input');
  const text = input?.value.trim();
  if (!text) { input?.focus(); return; }
  const task = tasks.find(t => t.id === taskId);
  if (!task) return;
  if (!task.steps) task.steps = [];
  task.steps.push({ id: Date.now(), text, completed: false, dueDateTime: null, hasTime: false });
  input.value = '';
  saveTasks(); refreshDpSteps(task); renderTasks();
  setTimeout(() => document.getElementById('dp-step-input')?.focus(), 50);
}

//  opts.noSlot: 완료해도 수행 시간 10분 줄을 붙이지 않는다 — Focus On 위젯에서 끝낼 때(잰 시간이 이미 남는다, 2026-12-04)
function toggleStep(taskId, stepId, opts) {
  const task = tasks.find(t => t.id === taskId);
  const step = task?.steps?.find(s => s.id === stepId);
  if (!step) return;
  step.completed = !step.completed;
  step.text = applyDonePrefix(step.text, step.completed);
  var now = new Date();
  if (step.completed) { step.completedAt = now.toISOString(); delete step.wdTimed; delete step.wdLogAt; if (!(opts && opts.noSlot) || !stepSlots(step).length) stepDoneSlotAdd(step, now); stepSyncEnd(step); }
  else { delete step.completedAt; delete step.wdTimed; delete step.wdLogAt; stepDoneSlotDrop(step); }
  saveTasks(); refreshDpSteps(task); renderTasks();
}

function saveStepTextEdit(taskId, stepId, el) {
  var task = tasks.find(function(t){ return t.id === taskId; });
  var step = (task && task.steps) ? task.steps.find(function(s){ return s.id === stepId; }) : null;
  if (!step) return;
  var v = (el.textContent || '').trim();
  if (v === '') { el.textContent = step.text; return; }   // 빈 값이면 원복
  if (v === step.text) return;
  step.text = v;
  if (typeof saveTasks === 'function') saveTasks();
}

function deleteStep(taskId, stepId) {
  const task = tasks.find(t => t.id === taskId);
  if (!task?.steps) return;
  task.steps = task.steps.filter(s => s.id !== stepId);
  saveTasks(); refreshDpSteps(task); renderTasks();
}

function handleStepInput(event, taskId) { if (event.key === 'Enter') addStep(taskId); }

function refreshDpSteps(task) {
  const c = document.getElementById('dp-steps-list');
  if (c) c.innerHTML = buildStepsHtml(task);
}

// ============================================
//  📅 TO DO 기한
// ============================================

// To Do(단계) 세그먼트 필드 커밋 → 히든 입력에 반영(설정 버튼이 이 값을 저장)
function sdpCommitStepField(fieldId, dateStr) {
  var sid = fieldId.replace(/^stepf-/, '');
  var hid = document.getElementById('step-date-' + sid);
  if (hid) hid.value = dateStr;
}

function toggleStepDateForm(stepId) {
  // 다른 단계의 날짜 폼은 모두 닫기
  document.querySelectorAll('.step-date-form').forEach(f => {
    if (f.id !== 'dp-step-date-form-' + stepId) f.style.display = 'none';
  });
  const form = document.getElementById('dp-step-date-form-' + stepId);
  if (!form) return;
  const isOpen = form.style.display !== 'none';
  form.style.display = isOpen ? 'none' : 'flex';
  if (!isOpen) {
    // 폼을 열면 달력을 바로 드롭다운
    if (typeof openPickerCal === 'function') openPickerCal('stepf-' + stepId);
    revealStepCal(form);
  } else {
    if (typeof closePickerCal === 'function') closePickerCal('stepf-' + stepId);
  }
}

function saveStepDate(taskId, stepId) {
  const task = tasks.find(t => t.id === taskId);
  const step = task?.steps?.find(s => s.id === stepId);
  if (!step) return;
  const dateVal = document.getElementById('step-date-' + stepId)?.value;
  if (!dateVal) { step.dueDateTime = null; step.hasTime = false; }
  else { step.dueDateTime = dateVal + 'T00:00:00'; step.hasTime = false; }
  saveTasks(); refreshDpSteps(task); renderTasks();
}

function clearStepDate(taskId, stepId) {
  const task = tasks.find(t => t.id === taskId);
  const step = task?.steps?.find(s => s.id === stepId);
  if (!step) return;
  step.dueDateTime = null; step.hasTime = false;
  saveTasks(); refreshDpSteps(task); renderTasks();
}

// ============================================
//  📆 날짜 일정 패널
// ============================================

function openDatePlan(year, month, day) {
  if (detailTaskId) { saveDpTitle(); detailTaskId = null; document.getElementById('detail-panel').style.display = 'none'; }
  const p = document.getElementById('date-plan-panel');
  if (p) p.style.display = 'none';
  datePlanDate = {year, month, day};
  renderTasks();
}

function refreshDatePlan(year, month, day) {
  openDatePlan(year, month, day);
}

function closeDatePlan() {
  datePlanDate = null;
  const p = document.getElementById('date-plan-panel');
  if (p) p.style.display = 'none';
  // 타이틀 복원
  const activeNav = document.querySelector('#category-list li.active .nav-label');
  const titleEl = document.getElementById('category-title');
  if (titleEl && activeNav) titleEl.textContent = activeNav.textContent;
  updateDateText();
  if (currentCategory !== 'mandalart') {
    document.querySelector('.add-task-area').style.display = 'block';
  }
  renderTasks();
}

// ============================================
//  🔔 알림 설정
// ============================================

function saveReminder() {
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task) return;
  const d = document.getElementById('dp-reminder-date')?.value;
  const t = document.getElementById('dp-reminder-time')?.value;
  if (!d || !t) { alert('Choose both a date and a time.'); return; }
  task.reminder = d+'T'+t+':00';
  saveTasks(); scheduleReminder(task); openDetailPanel(detailTaskId); renderTasks();
}

function clearReminder(event) {
  event?.stopPropagation();
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task) return;
  task.reminder = null;
  saveTasks(); openDetailPanel(detailTaskId); renderTasks();
}

function scheduleReminder(task) {
  if (!task.reminder) return;
  const delay = new Date(task.reminder).getTime() - Date.now();
  if (delay <= 0 || delay > 2147483647) return;
  const fire = () => {
    if (Notification.permission === 'granted')
      new Notification('📝 My TaskLog', { body: task.text });
  };
  if (Notification.permission === 'granted') {
    setTimeout(fire, delay);
  } else if (Notification.permission !== 'denied') {
    Notification.requestPermission().then(p => { if (p === 'granted') setTimeout(fire, delay); });
  }
}

// ============================================
//  🔔 알림 (마감 D-3 · 주간일지) — 설정 토글로 on/off
// ============================================
function notifEnabled(kind) {
  var k = (kind === 'deadline') ? 'app-notif-deadline' : 'app-notif-journal';
  var v = localStorage.getItem(k);
  return v === null ? true : v !== '0';   // 기본 켜짐
}

function ensureNotifPermission() {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission === 'default') {
    try { Notification.requestPermission().then(function(){ runAppNotifications(); }); } catch (e) {}
  }
}

// Task 마감 D-3 ~ 당일: 하루 1번(항목별 1번)만 브라우저 알림
function runDeadlineNotifications() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  if (!notifEnabled('deadline') || typeof tasks === 'undefined') return;
  var today = new Date(); today.setHours(0,0,0,0);
  var todayKey = today.getFullYear() + '-' + (today.getMonth()+1) + '-' + today.getDate();
  var shown = {};
  try { shown = JSON.parse(localStorage.getItem('notif-deadline-shown') || '{}'); } catch (e) {}
  if (shown._day !== todayKey) shown = { _day: todayKey };   // 날짜 바뀌면 초기화
  tasks.forEach(function(t) {
    if (t.completed || !t.dueDateTime) return;
    var due = new Date(t.dueDateTime); due.setHours(0,0,0,0);
    var days = Math.round((due - today) / 86400000);
    if (days < 0 || days > 3) return;
    if (shown[t.id]) return;
    var label = days === 0 ? 'Due today' : ('D-' + days);
    try { new Notification('Due soon — ' + label, { body: (t.text||'').replace(/^\[\d{6}\] /,'') }); } catch (e) {}
    shown[t.id] = 1;
  });
  localStorage.setItem('notif-deadline-shown', JSON.stringify(shown));
}

// 주간일지 작성 알림: 목~일요일, 하루 1번
function runJournalNotification() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  if (!notifEnabled('journal')) return;
  var now = new Date();
  var dow = now.getDay();                       // 0=일 ... 4=목 ... 6=토
  if ([0,4,5,6].indexOf(dow) === -1) return;    // 목·금·토·일만
  var todayKey = now.getFullYear() + '-' + (now.getMonth()+1) + '-' + now.getDate();
  if (localStorage.getItem('notif-journal-shown') === todayKey) return;
  localStorage.setItem('notif-journal-shown', todayKey);
  try { new Notification('Weekly review', { body: 'Write this week\'s review.' }); } catch (e) {}
}

function runAppNotifications() {
  runDeadlineNotifications();
  runJournalNotification();
}

// 앱 시작 시: 권한 확인 후 즉시 1회 + 이후 1시간마다 재확인
function initAppNotifications() {
  ensureNotifPermission();
  runAppNotifications();
  if (!window.__notifTimer) {
    window.__notifTimer = setInterval(runAppNotifications, 60 * 60 * 1000);
  }
}

function scheduleAllReminders() { tasks.forEach(t => { if (t.reminder) scheduleReminder(t); }); }

// ============================================
//  🔄 반복 설정
// ============================================

function setRepeat(value) {
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task) return;
  task.repeat = value;
  saveTasks(); openDetailPanel(detailTaskId); renderTasks();
}

function clearRepeat(event) {
  event?.stopPropagation();
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task) return;
  task.repeat = null;
  saveTasks(); openDetailPanel(detailTaskId); renderTasks();
}

// ============================================
//  👥 협업자
// ============================================

function addAssignee() {
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task) return;
  const input = document.getElementById('dp-assignee-input');
  const name = input?.value.trim();
  if (!name) { input?.focus(); return; }
  if (!Array.isArray(task.assignees)) task.assignees = [];
  if (!task.assignees.includes(name)) task.assignees.push(name);
  input.value = '';
  saveTasks(); _refreshAssigneeUI(task); renderTasks();
  setTimeout(() => document.getElementById('dp-assignee-input')?.focus(), 50);
}

function removeAssignee(event, name) {
  event?.stopPropagation();
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task?.assignees) return;
  task.assignees = task.assignees.filter(a => a !== name);
  saveTasks(); _refreshAssigneeUI(task); renderTasks();
}

function clearAllAssignees(event) {
  event?.stopPropagation();
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task) return;
  task.assignees = [];
  saveTasks(); openDetailPanel(detailTaskId); renderTasks();
}

function _refreshAssigneeUI(task) {
  const tagsEl = document.getElementById('dp-assignee-tags');
  if (tagsEl) {
    tagsEl.innerHTML = task.assignees.map(a =>
      '<span class="assignee-tag">' + escapeHtml(a)
      + '<button class="assignee-tag-del" onclick="removeAssignee(event,\'' + escapeHtml(a).replace(/'/g,'&#39;') + '\')">✕</button></span>'
    ).join('');
  }
  const rowItem = document.getElementById('dp-assignee-form')?.previousElementSibling;
  if (rowItem) {
    const lbl = rowItem.querySelector('.dp-row-label');
    if (lbl) { lbl.textContent = task.assignees.length > 0 ? task.assignees.join(', ') : 'Add coworker'; lbl.classList.toggle('is-set', task.assignees.length > 0); }
    const rmBtn = rowItem.querySelector('.dp-row-remove');
    if (task.assignees.length > 0 && !rmBtn) rowItem.insertAdjacentHTML('beforeend', '<button class="dp-row-remove" onclick="clearAllAssignees(event)">✕</button>');
    else if (task.assignees.length === 0 && rmBtn) rmBtn.remove();
  }
}

// 하위 호환 유지
function saveAssignee() { addAssignee(); }
function clearAssignee(event) { clearAllAssignees(event); }

// ============================================
//  📅 마감일 (패널 내)
// ============================================

function saveDpDateTime() {
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task) return;
  const dateVal = document.getElementById('dp-date-input')?.value;
  const timeVal = document.getElementById('dp-time-input')?.value;
  if (!dateVal) return;
  task.dueDateTime = timeVal ? dateVal+'T'+timeVal+':00' : dateVal+'T09:00:00';
  task.hasTime = !!timeVal;
  saveTasks(); renderTasks();
}

function clearDpDue(event) {
  event?.stopPropagation();
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task) return;
  task.dueDateTime = null; task.hasTime = false;
  delete pickerState['dp-due'];
  saveTasks(); openDetailPanel(detailTaskId); renderTasks();
}
// ============================================
//  🗓️ 시작일
// ============================================

function saveDpStartFromPicker() {
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task) return;
  const pv = getPickerValue('dp-start');
  task.startDate = pv.dateStr ? pv.dateStr + 'T09:00:00' : null;
  saveTasks(); renderTasks();
  // 레이블 업데이트
  const rowItem = document.getElementById('dp-start-inputs');
  if (rowItem) {
    const prev = rowItem.previousElementSibling;
    if (prev) {
      const lbl = prev.querySelector('.dp-row-label');
      if (lbl) { lbl.textContent = task.startDate ? formatDueDate(task.startDate, false) : 'Set start date'; lbl.classList.toggle('is-set', !!task.startDate); }
      const rmBtn = prev.querySelector('.dp-row-remove');
      if (task.startDate && !rmBtn) prev.insertAdjacentHTML('beforeend','<button class="dp-row-remove" onclick="clearDpStart(event)">✕</button>');
      else if (!task.startDate && rmBtn) rmBtn.remove();
    }
  }
}

function clearDpStart(event) {
  event?.stopPropagation();
  if (!detailTaskId) return;
  const task = tasks.find(t => t.id === detailTaskId);
  if (!task) return;
  task.startDate = null;
  delete pickerState['dp-start'];
  saveTasks(); openDetailPanel(detailTaskId); renderTasks();
}

// ============================================
//  🔗 연계고리 (이전/다음 TASK)
// ============================================

function addDepTask(taskId, dir) {
  const task = tasks.find(t => t.id === taskId); if (!task) return;
  const selId = dir === 'prev' ? 'dp-prev-sel' : 'dp-next-sel';
  const sel = document.getElementById(selId); if (!sel || !sel.value) return;
  const depId = parseInt(sel.value);
  if (dir === 'prev') {
    if (!task.prevTaskIds.includes(depId)) { task.prevTaskIds.push(depId); }
    // 상대방 nextTaskIds에도 추가
    const dep = tasks.find(t => t.id === depId);
    if (dep && !dep.nextTaskIds.includes(taskId)) dep.nextTaskIds.push(taskId);
  } else {
    if (!task.nextTaskIds.includes(depId)) { task.nextTaskIds.push(depId); }
    const dep = tasks.find(t => t.id === depId);
    if (dep && !dep.prevTaskIds.includes(taskId)) dep.prevTaskIds.push(taskId);
  }
  saveTasks(); openDetailPanel(taskId);
}

function removeDepTask(event, taskId, depId, dir) {
  event?.stopPropagation();
  const task = tasks.find(t => t.id === taskId); if (!task) return;
  if (dir === 'prev') {
    task.prevTaskIds = task.prevTaskIds.filter(id => id !== depId);
    const dep = tasks.find(t => t.id === depId);
    if (dep) dep.nextTaskIds = dep.nextTaskIds.filter(id => id !== taskId);
  } else {
    task.nextTaskIds = task.nextTaskIds.filter(id => id !== depId);
    const dep = tasks.find(t => t.id === depId);
    if (dep) dep.prevTaskIds = dep.prevTaskIds.filter(id => id !== taskId);
  }
  saveTasks(); openDetailPanel(taskId);
}





// ============================================
//  ➕ 하단 할 일 추가 입력창
// ============================================

function expandTaskInput() {
  document.getElementById('add-task-trigger').style.display = 'none';
  const form = document.getElementById('add-task-form');
  form.style.display = 'flex';
  document.getElementById('task-input-field').focus();
  renderTaskCatBar();
}

// ── 빠른 추가 카테고리 바: SECTION 선택 (1단계) ──
function renderTaskCatBar() {
  const bar = document.getElementById('task-cat-bar');
  if (!bar) return;
  let html = '';
  if (_taskCat.lwIdx !== null) {
    html += '<span class="tcat-chip tcat-lw" onclick="showLwCatPicker()">'
      + _taskCat.lwEmoji + ' ' + _taskCat.lwName + '</span>';
    html += '<button class="tcat-clear" onclick="clearTaskCat()">✕</button>';
  } else {
    html = '<button class="tcat-pick-lw" onclick="showLwCatPicker()">Choose section</button>';
  }
  bar.innerHTML = html;
}

function showLwCatPicker() {
  closeCatPickers();
  if (typeof loadLifeWheel === 'function') loadLifeWheel();
  const secs = (typeof getLwSections === 'function') ? getLwSections() : null;
  if (!secs) return;
  const picker = document.createElement('div');
  picker.id = 'lw-cat-picker';
  picker.className = 'cat-picker';
  picker.innerHTML = '<div class="cat-picker-title">Choose section</div>'
    + secs.map(function(s, i) {
        return '<div class="cat-picker-item" onclick="selectLwCat('+i+')">'
          + s.emoji + ' ' + s.name + '</div>';
      }).join('');
  const bar = document.getElementById('task-cat-bar');
  if (bar) bar.appendChild(picker);
}

// SECTION 선택 → 만다라트 핵심목표 자동 연결 (1단계 완료)
function selectLwCat(idx) {
  closeCatPickers();
  if (typeof loadLifeWheel === 'function') loadLifeWheel();
  const secs = (typeof getLwSections === 'function') ? getLwSections() : null;
  if (!secs || !secs[idx]) return;
  _taskCat.lwIdx = idx;
  _taskCat.lwName  = secs[idx].name;
  _taskCat.lwEmoji = secs[idx].emoji;
  // SECTION = 만다라트 핵심목표 자동 연결 (subGoals[i])
  const year = (typeof lwCurrentYear !== 'undefined' && lwCurrentYear) ? lwCurrentYear : new Date().getFullYear();
  if (typeof loadMandalarts === 'function') loadMandalarts();
  const mdt = (typeof getMdt === 'function') ? getMdt(year) : null;
  if (mdt && mdt.subGoals[idx]) {
    const sg = mdt.subGoals[idx];
    _taskCat.sgId = sg.id; _taskCat.sgText = sg.text; _taskCat.year = year;
  } else {
    _taskCat.sgId = null; _taskCat.sgText = '';
  }
  _taskCat.actionId = null; _taskCat.actionText = '';
  renderTaskCatBar();
}

function showActionCatPicker() {
  closeCatPickers();
  if (_taskCat.lwIdx === null) { showLwCatPicker(); return; }
  if (typeof loadMandalarts === 'function') loadMandalarts();
  const year = _taskCat.year || (typeof lwCurrentYear !== 'undefined' && lwCurrentYear) || new Date().getFullYear();
  const mdt = (typeof getMdt === 'function') ? getMdt(year) : null;
  if (!mdt) { alert('Mandalart ' + year + ''); return; }
  // SECTION index로 subGoal 직접 찾기
  const sg = mdt.subGoals[_taskCat.lwIdx];
  if (!sg) return;
  const actions = (sg.actions || []).filter(function(a){ return a.text; });
  if (actions.length === 0) { alert(''); return; }
  const picker = document.createElement('div');
  picker.id = 'action-cat-picker';
  picker.className = 'cat-picker';
  picker.innerHTML = '<div class="cat-picker-title">Choose project</div>'
    + actions.map(function(act) {
        return '<div class="cat-picker-item" onclick="selectActionCat(' + year + ',' + sg.id + ',' + act.id + ',\'' + act.text.replace(/'/g,'') + '\')">'
          + act.text + '</div>';
      }).join('');
  const bar = document.getElementById('task-cat-bar');
  if (bar) bar.appendChild(picker);
}

function selectActionCat(year, sgId, actionId, actionText) {
  closeCatPickers();
  _taskCat.actionId = actionId;
  _taskCat.actionText = actionText;
  _taskCat.year = year;
  renderTaskCatBar();
}

function clearTaskCat() {
  _taskCat = { lwIdx:null, lwName:'', lwEmoji:'', sgId:null, sgText:'', actionId:null, actionText:'', year:null };
  closeCatPickers();
  renderTaskCatBar();
}

function closeCatPickers() {
  ['lw-cat-picker','sg-cat-picker','action-cat-picker'].forEach(function(id){
    const el = document.getElementById(id); if (el) el.remove();
  });
}

function collapseTaskInput() {
  clearTaskCat();
  document.getElementById('add-task-trigger').style.display = 'flex';
  document.getElementById('add-task-form').style.display = 'none';
  document.getElementById('task-input-field').value = '';
}

function handleAddTask() {
  const textInput = document.getElementById('task-input-field');
  if (!textInput.value.trim()) return;
  addTask(textInput.value, null, null);
  collapseTaskInput();
}

// ============================================
//  🗂 카테고리 날짜 텍스트
// ============================================

function updateDateText() {
  const el = document.getElementById('cat-date');
  if (!el) return;
  if (currentCategory === 'today') {
    el.textContent = new Date().toLocaleDateString('en-US', { month:'long', day:'numeric', weekday:'long' });
  }
}


// ============================================
//  📌 오른쪽 패널 (Task 생성/편집)
// ============================================

var rpState = {
  taskId: null,   // null = 새 Task, id = 수정
  dirty: false,
  status: '대기',
  statusBeforeDone: null,   // 완료 체크로 '완료' 가 되기 전 상태 — 체크를 풀면 되돌린다
  steps: [],
  assignees: [],
  upstreamDepts: [],
  mdtAction: null,     // 지금 고른 Project (연계 Task 목록을 거르는 데 쓴다)
  mdtLink: null,       // 지금 고른 연결 — Section 만 또는 Section + Project (mdtLinkOf 모양)
  linkTouched: false,  // 드롭다운을 건드렸을 때만 저장한다 (안 건드린 Task 는 예전 칸 그대로)
  reminder: null,
  repeat: null,
  prevTaskIds: [],
  nextTaskIds: [],
  completed: false,
  starred: false,
  createdAt: null,
};

// Priority(eisenhower: ASAP·NEXT·SCHEDULE·SOMEDAY) 칸은 2026-11-26 사용자 요청으로 없앴다.
//  이미 저장된 task.eisenhower 값은 지우지 않는다 — 읽는 화면이 없을 뿐이고, 패널 저장도 그 칸을 건드리지 않는다.
var RP_STATUS_OPTS = ['대기','진행','중단','완료','취소'];
// 화면에 보이는 이름 (2026-12-14 영어 통일) — 저장값은 위의 한국어 그대로다(데이터 · 엑셀 · 폰 위젯이 쓴다)
var TL_STATUS_LABEL = { '대기':'Not started', '진행':'In progress', '중단':'Stopped', '완료':'Done', '취소':'Cancelled', '연기':'Postponed', '보류':'On hold', '지연':'Delayed' };
function tlStatusLabel(s) { return TL_STATUS_LABEL[s] || s || ''; }
var RP_STATUS_COLORS = { '대기':'var(--text-2)', '진행':'var(--success)', '중단':'var(--danger)', '완료':'var(--info)', '취소':'var(--text-3)' };

// 새로 만들 때만 쓰는 opts:
//  date  'YYYY-MM-DD' — Start 기본값 (없으면 오늘)
//  due   'YYYY-MM-DD' — Due 기본값. 달력에서 만들 때 준다 (달력은 Task 를 Due 에 놓으므로 없으면 안 보인다)
//  calBar true — '막대' 를 켠 채로 연다 (달력에서 만들 때, 2026-12-15)
//  values · allDay · name · mdtLink — 달력 빠른 입력의 '옵션 더보기' (mdtLink = Section/Project 연결)
function openNewTaskPanel(taskId, opts) {
  rpState.taskId = taskId || null;
  rpState.dirty  = false;
  var task = taskId ? tasks.find(function(t){ return t.id === taskId; }) : null;
  rpState.allDay   = task ? (!task.hasTime && !task.startHasTime) : true;
  rpState.workOpen = true;
  rpState.newDate  = (!task && opts && opts.date) || null;
  rpState.newDue   = (!task && opts && opts.due) || null;
  rpState.status     = task ? (task.status     || '대기') : '대기';
  rpState.statusBeforeDone = null;
  // 깊은 사본 — 수행 시간(slots)은 배열이라 얕게 복사하면 저장 전에 원본이 바뀐다
  rpState.steps       = task ? JSON.parse(JSON.stringify(task.steps || [])) : [];
  rpState.calBar      = task ? !!task.calBar : !!(opts && opts.calBar);   // 달력에서 만들면 켜 둔다(Week · Month 는 막대를 켠 Task 만 보인다)
  _rpTimeOpen         = null;
  rpState.assignees  = task ? (task.assignees || []).slice() : [];
  rpState.upstreamDepts = task ? (Array.isArray(task.upstreamDepts) ? task.upstreamDepts.slice() : (task.upstreamDept ? [task.upstreamDept] : [])) : [];
  // 새로 만들 때 opts.mdtLink(달력 빠른 입력) 를 잇는다. 그 경우 저장할 값이므로 '건드림'으로 둔다.
  rpState.mdtLink     = task ? mdtLinkOf(task) : ((opts && opts.mdtLink) || null);
  rpState.linkTouched = !task && !!rpState.mdtLink;
  rpState.mdtAction   = mdtLinkParts(rpState.mdtLink).mdtAction;
  rpState.reminder    = task ? (task.reminder || null) : null;
  rpState.repeat     = task ? (task.repeat || null) : null;
  rpState.prevTaskIds = task ? (Array.isArray(task.prevTaskIds) ? task.prevTaskIds.slice() : []) : [];
  rpState.nextTaskIds = task ? (Array.isArray(task.nextTaskIds) ? task.nextTaskIds.slice() : []) : [];
  rpState.completed   = task ? !!task.completed : false;
  rpState.starred     = task ? !!task.starred : false;
  rpState.createdAt   = task ? (task.createdAt || null) : null;
  rpState.orig        = task ? JSON.parse(JSON.stringify(task)) : null;   // 저장 때 손댄 칸을 가려내는 기준
  detailTaskId        = taskId || null;

  var titleEl = document.getElementById('rp-title');
  if (titleEl) titleEl.textContent = task ? 'Edit task' : 'New task';

  var body = document.getElementById('rp-body');
  if (body) { body.classList.remove('rp-body--detail'); body.innerHTML = buildRpForm(task); }
  rpSyncForm();
  if (!task && opts && opts.values) {
    // 달력 빠른 입력의 '옵션 더보기' — 거기 적은 값을 그대로 잇는다
    rpState.allDay = !!opts.allDay;
    _rpDtApply(opts.values);
    var _rpName = document.getElementById('rp-task-name');
    if (_rpName && opts.name) _rpName.value = opts.name;
    rpState.dirty = true;
    rpSyncForm();
  }
  _projDDCallbacks['rp-proj'] = function(sel){
    rpState.mdtLink = sel; rpState.linkTouched = true;
    rpState.mdtAction = mdtLinkParts(sel).mdtAction; rpState.dirty = true;
    // 프로젝트가 바뀌면 연계(이전/다음) Task 목록을 해당 프로젝트 기준으로 다시 채움
    rpDepRefresh();
  };

  // 생성/수정 모드: rp-footer(저장/취소) 복원
  var rpFoot = document.querySelector('.rp-footer');
  if (rpFoot) rpFoot.style.display = '';

  var panel = document.getElementById('right-panel');
  if (panel) panel.classList.add('open');

  setTimeout(function(){
    var inp = document.getElementById('rp-task-name');
    if (inp) inp.focus();
    rpScrollStepsToLastUndone();
  }, 100);
}

// ============================================
//  📅 세그먼트형 날짜 입력 (YYYY / MM / DD)
//  - 연도 4자리 입력 시 자동으로 월(MM) 칸으로 커서 이동, 월 입력 후 일(DD)로 이동
//  - 숨김 input(hiddenId)에 'YYYY-MM-DD'를 담아 기존 저장 로직과 호환
// ============================================
function buildDateSegInput(hiddenId, dateStr) {
  var y = '', m = '', d = '';
  if (dateStr) { var p = String(dateStr).split('-'); y = p[0] || ''; m = p[1] || ''; d = p[2] || ''; }
  function inp(part, val, ph, cls, ml) {
    return '<input type="text" class="seg-part ' + cls + '" id="' + hiddenId + '-' + part + '"'
      + ' inputmode="numeric" maxlength="' + ml + '" placeholder="' + ph + '" value="' + val + '"'
      + ' oninput="dsegInput(event,\'' + hiddenId + '\',\'' + part + '\')"'
      + ' onkeydown="dsegKey(event,\'' + hiddenId + '\',\'' + part + '\')"'
      + ' onfocus="this.select()">';
  }
  return '<div class="seg-date field-input" id="' + hiddenId + '-wrap">'
    + inp('y', y, 'YYYY', 'seg-y', 4)
    + '<span class="seg-sep">-</span>'
    + inp('m', m, 'MM', 'seg-m', 2)
    + '<span class="seg-sep">-</span>'
    + inp('d', d, 'DD', 'seg-d', 2)
    + '<input type="hidden" id="' + hiddenId + '" value="' + (dateStr || '') + '">'
    + '</div>';
}
// ── Start/Due 입력: 날짜 칸 + 시간 칸. 시간을 비우면 날짜만 쓰는 Task 다 ──
//  한 칸에 이어 치면 이미 적힌 날짜에 시간만 더하거나 지우기가 번거로워서 칸을 나눴다.
function buildDateTimeInput(id, dateStr, timeStr) {
  return '<div class="rp-dt-pair">'
    + '<input type="text" class="field-input rp-dtinput" id="' + id + '"'
    + ' inputmode="numeric" placeholder="YYYY-MM-DD" value="' + (dateStr || '') + '"'
    + ' oninput="rpDtInput(this)" onfocus="try{this.select()}catch(e){}">'
    + '<input type="text" class="field-input rp-dtinput rp-tminput" id="' + id + '-tm"'
    + ' inputmode="numeric" aria-label="Time (leave empty for date only)" value="' + (timeStr || '') + '"'
    + ' oninput="rpTmInput(this)" onblur="rpTmBlur(this)" onfocus="try{this.select()}catch(e){}">'
    + '</div>';
}
function rpDtInput(el) {
  el.style.outline = '';
  // 최대 8자리(YYYYMMDD)만 받아 'YYYY-MM-DD'로 포맷
  var d = el.value.replace(/\D/g, '').slice(0, 8);
  var out = d.slice(0, 4);
  if (d.length > 4)  out += '-' + d.slice(4, 6);
  if (d.length > 6)  out += '-' + d.slice(6, 8);
  el.value = out;
  if (typeof rpState !== 'undefined') rpState.dirty = true;
}
// 시간 칸: 숫자만 쳐도 되게 한다 (폰 숫자 자판에는 ':' 이 없다). 930 → 09:30, 1430 → 14:30
function rpTmMask(el) {
  var d = el.value.replace(/\D/g, '');
  if (d && +d.charAt(0) > 2) d = '0' + d;      // 시의 첫 자리는 0~2 뿐이다
  d = d.slice(0, 4);
  el.value = d.length > 2 ? d.slice(0, 2) + ':' + d.slice(2) : d;
}
function rpTmInput(el) {
  rpTmMask(el);
  if (typeof rpState !== 'undefined') rpState.dirty = true;
}
function rpTmParse(digits) {
  var d = String(digits || '').replace(/\D/g, '');
  if (!d) return null;
  if (d.length === 1) d = '0' + d;
  var hh = Math.min(23, parseInt(d.slice(0, 2), 10) || 0);
  var mm = d.length > 2 ? Math.min(59, parseInt((d.slice(2) + '0').slice(0, 2), 10) || 0) : 0;
  return pad2(hh) + ':' + pad2(mm);
}
function rpTmBlur(el) { el.value = rpTmParse(el.value) || ''; }
function parseRpDateTime(id) {
  var el = document.getElementById(id);
  var raw = el ? el.value.replace(/\D/g, '') : '';
  if (raw.length < 8) return { dateStr: null, timeStr: null };
  var y  = raw.slice(0, 4);
  var mo = Math.min(12, Math.max(1, parseInt(raw.slice(4, 6), 10) || 1));
  var da = Math.min(31, Math.max(1, parseInt(raw.slice(6, 8), 10) || 1));
  var dateStr = y + '-' + pad2(mo) + '-' + pad2(da);
  var tmEl = document.getElementById(id + '-tm');
  return { dateStr: dateStr, timeStr: tmEl ? rpTmParse(tmEl.value) : null };
}

function dsegFocus(hiddenId, part, toEnd) {
  var el = document.getElementById(hiddenId + '-' + part);
  if (!el) return;
  el.focus();
  try { if (toEnd) { var L = el.value.length; el.setSelectionRange(L, L); } else { el.select(); } } catch (err) {}
}
function dsegInput(e, hiddenId, part) {
  var el = e.target;
  var v = el.value.replace(/\D/g, '');
  if (v !== el.value) el.value = v;
  if (typeof rpState !== 'undefined') rpState.dirty = true;
  // 자동 커서 이동: 연도 4자리 → 월, 월 완료 → 일
  if (part === 'y' && v.length >= 4) dsegFocus(hiddenId, 'm');
  else if (part === 'm' && (v.length >= 2 || (v.length === 1 && +v > 1))) dsegFocus(hiddenId, 'd');
  dsegSync(hiddenId);
}
function dsegKey(e, hiddenId, part) {
  // 빈 칸에서 Backspace → 이전 칸으로 이동
  if (e.key === 'Backspace' && e.target.value === '') {
    var prev = (part === 'm') ? 'y' : (part === 'd') ? 'm' : null;
    if (prev) { e.preventDefault(); dsegFocus(hiddenId, prev, true); }
  }
}
function dsegSync(hiddenId) {
  var g = function(part){ var el = document.getElementById(hiddenId + '-' + part); return el ? el.value : ''; };
  var y = g('y'), m = g('m'), d = g('d');
  var hid = document.getElementById(hiddenId); if (!hid) return;
  if (y.length === 4 && m.length >= 1 && d.length >= 1) {
    var mm = Math.min(12, Math.max(1, parseInt(m, 10) || 1));
    var dd = Math.min(31, Math.max(1, parseInt(d, 10) || 1));
    hid.value = y + '-' + String(mm).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
  } else {
    hid.value = '';
  }
}

// ── Start·Due 칸 채우기 (달력 빠른 입력의 '옵션 더보기') ──
function _rpDtApply(o) {
  var set = function (id, val) { var el = document.getElementById(id); if (el) el.value = val; };
  set('rp-start-dt', o.sd); set('rp-start-dt-tm', o.st); set('rp-due-dt', o.dd); set('rp-due-dt-tm', o.dt);
}
function rpSetAllDay(on) {
  rpState.allDay = !!on;
  rpState.dirty = true;
  rpSyncForm();
}
function rpToggleWork() {
  rpState.workOpen = !rpState.workOpen;
  rpSyncForm();
}
// 접어 두어도 안에 뭐가 있는지는 보이게 한다
function rpWorkSummary() {
  var parts = [];
  if (rpState.steps.length) parts.push('To Do ' + rpState.steps.length);
  if (rpState.status && rpState.status !== '대기') parts.push(rpState.status);
  if (rpState.assignees.length) parts.push('Coworker ' + rpState.assignees.length);
  if (rpState.upstreamDepts.length) parts.push('UpStream ' + rpState.upstreamDepts.length);
  // Section · Project 도 작업 관리 안에 있다(2026-12-04) — 접어 두어도 어디에 걸렸는지 보이게
  var lk = rpState.mdtLink;
  if (lk && (lk.text || lk.sgText)) parts.push(lk.text || lk.sgText);
  return parts.join(' · ');
}
// Task 줄 오른쪽 아이콘 단추 — 켜짐을 색과 aria-pressed 로 보여 준다
function rpSyncIcoBtn(id, on) {
  var el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle('is-on', !!on);
  el.setAttribute('aria-pressed', on ? 'true' : 'false');
}
function rpSyncForm() {
  function text(id, val) { var el = document.getElementById(id); if (el) el.textContent = val; }
  text('rp-title', rpState.taskId ? 'Edit task' : 'New task');
  rpSyncIcoBtn('rp-allday', rpState.allDay);
  var cols = document.querySelector('.rp-dt-cols');
  if (cols) cols.classList.toggle('is-allday', !!rpState.allDay);
  var work = document.getElementById('rp-work');
  if (work) work.classList.toggle('is-open', !!rpState.workOpen);
  text('rp-work-arrow', rpState.workOpen ? '▾' : '▸');
  text('rp-work-sum', rpState.workOpen ? '' : rpWorkSummary());
  rpSyncIcoBtn('rp-calbar', rpState.calBar);
}
// 달력에 Start~Due 를 막대로 그릴지 (2026-11-10). 기본은 Due 날 한 줄이다.
function rpSetCalBar(on) {
  rpState.calBar = !!on;
  rpState.dirty = true;
  rpSyncForm();
}
// 아이콘 (16px, 선 굵기 2, currentColor)
//  종일 = 24시간 순환 시계 — 한 바퀴 도는 화살표 원 안에 시곗바늘 (2026-11-10 사용자 요청: 해는 직관적이지 않다)
//  막대 = 달력 위의 가로 막대
var RP_ICO_ALLDAY = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<path d="M18.01 5.99A8.5 8.5 0 1 1 12 3.5"/><path d="M9.6 1.3 12.2 3.5 9.6 5.7"/><path d="M12 7.5V12l3 2"/></svg>';
var RP_ICO_CALBAR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/><rect x="6" y="13" width="12" height="4" rx="1" fill="currentColor" stroke="none"/></svg>';

function buildRpForm(task) {
  var name       = task ? (task.completed ? task.text : task.text.replace(/^\[\d{6}\] /, '')) : '';
  var startStr   = task ? (task.startDate ? toDateInputVal(task.startDate) : '') : (rpState.newDate || toDateInputVal(new Date()));
  var dueStr     = task ? (task.dueDateTime ? toDateInputVal(task.dueDateTime) : '') : (rpState.newDue || '');
  var dueTimeStr = (task && task.dueDateTime && task.hasTime) ? toTimeInputVal(task.dueDateTime) : '';
  var startTimeStr = (task && task.startDate && task.startHasTime) ? toTimeInputVal(task.startDate) : '';
  var notesVal   = task ? (task.notes || '') : '';

  // Status (한 줄 5등분)
  var statusHtml = '<div class="rp-sect rp-tight"><div class="rp-section-head">Status</div><div class="rp-status-row">';
  RP_STATUS_OPTS.forEach(function(s) {
    var sel = rpState.status === s;
    var col = RP_STATUS_COLORS[s] || 'var(--text-2)';
    var st = sel ? 'border-color:'+col+';background:color-mix(in srgb, '+col+' 15%, transparent);color:'+col+';' : '';
    statusHtml += '<button class="rp-status-btn'+(sel?' active':'')+'" id="rp-sbtn-'+s+'" style="'+st+'" onclick="rpSetStatus(\''+s+'\')">'+tlStatusLabel(s)+'</button>';
  });
  statusHtml += '</div></div>';

  // To Do (단계) 섹션
  var todoHtml = '<div class="rp-sect rp-tight"><div class="rp-section-head">To Do</div>'
    + '<div class="dp-steps-section"><div id="rp-steps-list">' + rpBuildStepsHtml() + '</div>'
    + '<div class="dp-add-step">'
    + '<div class="task-check step-check" style="opacity:0.25;cursor:default;"></div>'
    + '<input type="text" id="rp-step-input" class="dp-step-input" aria-label="Add to-do" onkeydown="rpHandleStepInput(event)">'
    + '<button class="step-add-btn" onclick="rpAddStep()">+</button>'
    + '</div></div></div>';

  // Coworker 섹션 (명칭 오른쪽에 오른쪽 정렬로 추가)
  var coworkerHtml = '<div class="rp-sect rp-tight">'
    + '<div class="rp-inline-head"><span class="rp-section-head">Coworker</span>'
    + '<div class="assignee-tags rp-inline-tags" id="rp-coworker-tags">' + rpBuildCoworkerHtml() + '</div></div>'
    + '<div class="rp-inline-input">'
    + '<input type="text" id="rp-coworker-input" class="field-input" aria-label="Coworker name" onkeydown="rpHandleCoworkerInput(event)">'
    + '<button class="sub-form-save" onclick="rpAddCoworker()">Add</button>'
    + '</div></div>';

  // UpStream Dept. 섹션 (Coworker 처럼 여러 개 입력)
  var upstreamHtml = '<div class="rp-sect rp-tight">'
    + '<div class="rp-inline-head"><span class="rp-section-head">UpStream Dept.</span>'
    + '<div class="assignee-tags rp-inline-tags" id="rp-upstream-tags">' + rpBuildUpstreamHtml() + '</div></div>'
    + '<div class="rp-inline-input">'
    + '<input type="text" id="rp-upstream-input" class="field-input" aria-label="Department" onkeydown="rpHandleUpstreamInput(event)">'
    + '<button class="sub-form-save" onclick="rpAddUpstream()">Add</button>'
    + '</div></div>';

  // Section · Project — UpStream 바로 밑 (2026-12-04 사용자 요청, 예전엔 작업 관리 아래 · Memo 위)
  var projHtml = '<div class="rp-sect rp-tight"><div class="rp-section-head">Section · Project</div>'
    + buildProjectDropdown('rp-proj', rpState.mdtLink || null) + '</div>';

  var isEdit = !!task;

  // Linked Tasks — 선행 · 후행 두 칸. 걸린 Task 마다 이름표(✕ 로 끊기) + 아래 목록으로 더하기 (2026-11-27, 여러 개 지원)
  var depHtml = '<div class="rp-sect rp-tight"><div class="rp-section-head">Linked Tasks</div>'
    + '<div class="rp-dep-box" id="rp-dep-box">' + rpDepBoxHtml() + '</div></div>';

  // 생성일 / 삭제 (수정 모드)
  var editFooter = '';
  if (isEdit) {
    var cs = rpState.createdAt ? new Date(rpState.createdAt) : null;
    var createdStr = cs ? 'Created ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][cs.getMonth()] + ' ' + cs.getDate() + ', ' + cs.getFullYear() : '';
    editFooter = '<div class="rp-edit-footer"><span class="rp-created">'+createdStr+'</span>'
      + '<button class="rp-delete-btn" onclick="rpDeleteTask()">Delete</button></div>';
  }

  // 순서 (2026-11-10 사용자 요청): Task 이름 → Start·Due → 작업 관리 → Project · Location · Memo
  //  (2026-12-04: Section · Project 는 작업 관리 안 UpStream 바로 밑으로 — To Do · Status · Coworker · UpStream · Section · Project · Linked Tasks)
  //  종일 · 달력 막대는 'Task' 이름표 줄 오른쪽 끝의 아이콘 단추다 (같은 날 사용자 요청 — 체크박스가 한 줄씩 먹었다).
  //  Alert 칸은 같은 날 사용자 요청으로 없앴다 (Task 알림을 쓰지 않는다).
  return '<div class="rp-form">'
    + '<div class="field-group"><div class="rp-name-head"><label class="field-label" id="rp-name-label">Task</label>'
    +   '<div class="rp-ico-toggles">'
    +     '<button type="button" class="rp-ico-btn" id="rp-allday" aria-pressed="false" aria-label="All day" title="All day — date only" onclick="rpSetAllDay(!rpState.allDay)">' + RP_ICO_ALLDAY + '</button>'
    +     '<button type="button" class="rp-ico-btn" id="rp-calbar" aria-pressed="false" aria-label="Show on Week and Month" title="Show on Week and Month as a bar (Start to Due)" onclick="rpSetCalBar(!rpState.calBar)">' + RP_ICO_CALBAR + '</button>'
    +   '</div></div>'
    + '<div class="rp-task-row">'
    + '<div class="task-check rp-task-check'+(rpState.completed?' is-done':'')+'" onclick="rpToggleComplete()" title="Done"></div>'
    + '<input class="field-input" id="rp-task-name" aria-label="Task name" value="'+rpEsc(name)+'" oninput="rpState.dirty=true">'
    + '</div></div>'
    + '<div class="rp-dt-cols">'
    + '<div class="field-group rp-dt-col"><label class="field-label">Start</label>'
    + buildDateTimeInput('rp-start-dt', startStr, startTimeStr) + '</div>'
    + '<div class="field-group rp-dt-col"><label class="field-label" id="rp-due-label">Due</label>'
    + buildDateTimeInput('rp-due-dt', dueStr, dueTimeStr) + '</div>'
    + '</div>'
    + '<div class="rp-work" id="rp-work">'
    + '<button type="button" class="rp-work-head" onclick="rpToggleWork()"><span id="rp-work-arrow">▾</span>Details<span class="rp-work-sum" id="rp-work-sum"></span></button>'
    + '<div class="rp-work-body">'
    + todoHtml
    + statusHtml
    + coworkerHtml
    + upstreamHtml
    + projHtml
    + depHtml
    + '</div></div>'
    // Location 칸은 2026-11-26 사용자 요청으로 뺐다. 저장된 task.location 은 지우지 않는다(읽는 곳이 없을 뿐).
    + '<div class="field-group"><label class="field-label">Memo</label>'
    + '<textarea class="field-textarea" id="rp-notes" placeholder="\uba54\ubaa8\ub97c \uc785\ub825\ud558\uc138\uc694" rows="3" oninput="rpState.dirty=true">'+rpEsc(notesVal)+'</textarea></div>'
    + editFooter
    + '</div>';
}

// ── Task 안 To Do 의 순서 = 마감일 · 시간 순 (2026-12-15 사용자 요청) ──
//  Task 창 · WBS · Timeline(페이지 · Home 위젯)이 함께 쓴다. **보이는 순서만** 정한다 — task.steps 배열은 그대로 둔다.
//   · 이른 마감이 위. 같은 날이면 종일이 먼저, 그다음 시각 순(달력과 같다)
//   · 마감 없이 끝낸 것은 끝낸 날 자리에, 마감 없는 안 끝난 것은 맨 아래
//   · 같은 마감끼리는 배열 순서(Task 창에서 끌어 바꾼다)
function stepDueKey(s) {
  var d = s && s.dueDateTime ? new Date(s.dueDateTime) : null;
  if (d && !isNaN(d.getTime())) return s.hasTime ? d.getTime() : new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  var done = s && s.completed ? mdtTaskDate(s) : '';
  return done ? new Date(done + 'T00:00:00').getTime() : Infinity;
}
function stepsByDue(list) {
  return (list || []).map(function(s, i) { return { s: s, i: i, k: stepDueKey(s) }; })
    .sort(function(a, b) { return a.k < b.k ? -1 : (a.k > b.k ? 1 : a.i - b.i); })
    .map(function(x) { return x.s; });
}
// 마감을 고친 뒤 줄 자리가 달라졌으면 다시 그리고, 옮겨 간 줄을 보여 준다
function rpStepsResort(stepId) {
  var list = document.getElementById('rp-steps-list');
  if (!list) return;
  var now = Array.prototype.map.call(list.querySelectorAll('.dp-step[data-step-id]'), function(el) { return el.getAttribute('data-step-id'); }).join();
  if (now === stepsByDue(rpState.steps).map(function(s) { return String(s.id); }).join()) return;
  rpRefreshSteps();
  if (stepId != null) rpRevealStep(stepId, true);
}

// ── TO DO (rp-form draft) ──
function rpBuildStepsHtml() {
  return stepsByDue(rpState.steps).map(function(s) {
    var linkedTask = s.linkedTaskId ? tasks.find(function(t){ return t.id === s.linkedTaskId; }) : null;
    var linkBadge = linkedTask
      ? '<span class="due-badge" style="cursor:default;">🔗 ' + escapeHtml(linkedTask.text.replace(/^\[\d{6}\] /,'').substring(0,16)) + '</span>'
      : '';
    var hasDate = !!s.dueDateTime;
    // 마감일: 캘린더 드롭다운(달력에서 클릭 선택, 타이핑 없음). 폼을 열 때 달력을 채운다.
    //  2026-12-04: 위에 [종일][시간] 단추(기본 종일). 시간이면 날짜를 고른 뒤 시계로 이어진다 — 'To Do 마감 달력' 절
    var dateForm = '<div class="dp-sub-form step-date-form rp-step-date-form rp-stepcal-form" id="rp-step-date-form-'+s.id+'" style="display:none;"'
      + ' onmousedown="event.stopPropagation();" onclick="event.stopPropagation();">'
      + '<div class="sdp-wrap rp-sdue" id="sdp-rp-step-'+s.id+'">'
      +   '<div class="rp-sdue-mode" id="rp-sdue-mode-'+s.id+'"></div>'
      +   '<div class="sdp-cal-wrap rp-stepcal" id="sdp-cal-rp-step-'+s.id+'"></div>'
      +   '<div class="sdp-clock-wrap rp-stepclock" id="sdp-clockwrap-rp-step-'+s.id+'" style="display:none;"></div>'
      + '</div></div>';
    // 완료된 To Do: 완료일([YYMMDD])을 편집영역에 그대로 노출 → Task 완료일처럼 타이핑으로 직접 수정.
    //  호버 시 전체 완료일시(YYYY-MM-DD HH:MM) 툴팁 표시. 미완료는 순수 텍스트 + 편집 안내.
    var editText = s.completed ? (s.text || '') : (s.text || '').replace(/^\[\d{6}\]\s?/, '');
    var stepTip  = s.completed ? (doneFullTip(s) || 'Edit name and done date') : 'Click to edit';
    return '<div class="dp-step rp-dnd-step" id="rp-step-'+s.id+'" data-step-id="'+s.id+'"'
      +   ' ondragover="rpStepDragOver(event,'+s.id+')" ondragleave="rpStepDragLeave(event)" ondrop="rpStepDrop(event,'+s.id+')">'
      + '<span class="step-drag-handle" draggable="true" title="Sorted by due date — drag to reorder to-dos with the same due"'
      +   ' onmousedown="event.stopPropagation();" onclick="event.stopPropagation();"'
      +   ' ondragstart="rpStepDragStart(event,'+s.id+')" ondragend="rpStepDragEnd(event)">\u283F</span>'
      + '<div class="task-check step-check '+(s.completed?'is-done':'')+'" onclick="rpToggleStep('+s.id+')"></div>'
      // 줄의 빈 곳을 누르면 그 아래에 세부(수행 시간)가 펼쳐진다 — 예전 To Do 창 자리 (2026-11-27 사용자 요청으로 창을 없앴다)
      //  마감 시간 · 종일은 2026-12-04 부터 📅 마감 달력에서 정한다
      + '<div class="step-content" onclick="rpToggleStepTimeForm(' + s.id + ')" title="Work time">'
      + '<span class="step-line">'
      + '<span class="step-text '+(s.completed?'is-done':'')+'" contenteditable="true" spellcheck="false"'
      +   ' title="'+escapeHtml(stepTip)+'" onmousedown="event.stopPropagation();" onclick="event.stopPropagation();"'
      +   ' onkeydown="if(event.key===\'Enter\'){event.preventDefault();this.blur();}"'
      +   ' onblur="rpSaveStepText('+s.id+',this)">'+escapeHtml(editText)+'</span>'
      + '</span>'
      + (linkBadge ? '<div class="step-meta">'+linkBadge+'</div>' : '')
      + '</div>'
      // ⏱ = 세부 펼치기(수행 시간 합계를 보여 준다). 2026-11-26 To Do 창으로 옮겼다가 11-27 창을 없애며 되돌렸다
      + '<button class="step-cal-btn step-time-btn' + (_rpTimeOpen === s.id ? ' is-open' : '') + (stepSlotMin(s) ? ' has-date' : '') + '"'
      +   ' onclick="event.stopPropagation();rpToggleStepTimeForm('+s.id+')" title="Work time">' + rpStepTimeLabel(s) + '</button>'
      + '<button class="step-cal-btn'+(hasDate?' has-date':'')+'" onclick="event.stopPropagation();rpToggleStepDateForm('+s.id+')" title="Due date and time">'
      + rpStepDueLabel(s)
      + '</button>'
      + '<button class="step-delete" onclick="rpDeleteStep('+s.id+')">✕</button></div>'
      + dateForm
      + rpStepTimeFormHtml(s);
  }).join('');
}

// 완료/미완료 무관 TO DO 인라인 수정. 완료 스텝은 [YYMMDD] 완료일을 타이핑으로 수정 가능(Task 완료일과 동일 방식).
function rpSaveStepText(stepId, el) {
  var s = rpState.steps.find(function(x){ return x.id === stepId; });
  if (!s) return;
  var oldPm = (s.text || '').match(/^\[(\d{6})\]\s?/);     // 기존 완료일 접두사
  var oldPrefix6 = oldPm ? oldPm[1] : '';
  var v = (el.textContent || '').trim();

  // 미완료: 접두사 없이 순수 텍스트만
  if (!s.completed) {
    var pureU = v.replace(/^\[\d{6}\]\s?/, '');
    s.text = pureU;
    rpState.dirty = true;
    rpRefreshSteps();
    return;
  }

  // 완료: 앞의 [YYMMDD] 를 완료일로 파싱 (사용자가 타이핑으로 수정)
  var em = v.match(/^\[(\d{6})\]\s?([\s\S]*)$/);
  var newPrefix6 = oldPrefix6, pure = v;
  if (em) {
    var cand = em[1];
    if (isValidYYMMDD(cand)) { newPrefix6 = cand; pure = em[2].trim(); }
    else { pure = em[2].trim(); }        // 날짜가 유효하지 않으면 기존 완료일 유지
  } else {
    pure = v.replace(/^\[\d{0,6}\]?\s?/, '').trim();   // 접두사 흔적 제거, 기존 완료일 유지
  }
  if (pure === '' && oldPm) pure = (s.text || '').slice(oldPm[0].length);  // 이름 통째 삭제 방지

  s.text = '[' + newPrefix6 + '] ' + pure;

  // 완료일(날짜)을 completedAt 에도 반영 — 기존 시각(시:분:초)은 보존해 호버 시간 유지
  var yy = +newPrefix6.slice(0,2), mo = +newPrefix6.slice(2,4), da = +newPrefix6.slice(4,6);
  var base = new Date(2000 + yy, mo - 1, da);
  var prev = s.completedAt ? new Date(s.completedAt) : null;
  if (prev && !isNaN(prev.getTime())) base.setHours(prev.getHours(), prev.getMinutes(), prev.getSeconds(), 0);
  s.completedAt = base.toISOString();

  // Work Diary 그리드 배치(wdLogAt)도 같은 날짜로 이동 — 그리드 시각(시:분)은 유지 → 어느 화면에서 수정하든 상호 동기화
  if (s.wdLogAt) {
    var wl = new Date(s.wdLogAt);
    if (!isNaN(wl.getTime())) {
      s.wdLogAt = new Date(2000 + yy, mo - 1, da, wl.getHours(), wl.getMinutes(), wl.getSeconds(), 0).toISOString();
    }
  }

  // 종료일자 = 마지막 수행 시간의 끝이므로, 날짜를 고쳤으면 그 수행 시간도 그 날로 옮긴다
  if (newPrefix6 !== oldPrefix6) stepShiftEnd(s, new Date(2000 + yy, mo - 1, da));
  stepSyncEnd(s);

  rpState.dirty = true;
  rpRefreshSteps();   // 툴팁(전체 일시)·표시 갱신
}

// ============================================
//  ⏱ To Do 수행 시간 (2026-11-10)
//  To Do 하나를 여러 날 나눠 한 시간을 적는다. step.slots = [{ id, start, end, fs?, dn? }]
//   · dn = 완료하는 순간 저절로 붙은 10분 줄 (stepDoneSlotAdd)
//   · start·end 는 이 기기 시각의 'YYYY-MM-DDTHH:MM:00' (Task 의 dueDateTime 과 같은 모양)
//   · fs = Focus On 세션 표시(그 세션의 종료 시각). 세션 기록을 지우면 그 줄들도 같이 지운다
//  완료는 Task 수정에서 손으로 체크한다. 완료하는 순간 10분 한 줄이 저절로 붙는다(stepDoneSlotAdd, 2026-12-04).
//  Work Diary 그리드는 이 줄마다 블록 하나를 그린다. 수행 시간이 없는 완료 To Do 는 예전처럼 완료 시각에 그린다.
// ============================================
function slotLocal(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
    + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':00';
}
function slotDate(str) {
  var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(str || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0, 0) : null;
}
function stepSlots(s) { return (s && Array.isArray(s.slots)) ? s.slots : []; }
function slotMin(sl) {
  var a = slotDate(sl && sl.start), b = slotDate(sl && sl.end);
  return (a && b && b > a) ? Math.round((b - a) / 60000) : 0;
}
function stepSlotMin(s) { return stepSlots(s).reduce(function (n, sl) { return n + slotMin(sl); }, 0); }
function fmtWorkMin(min) {
  min = Math.max(0, Math.round(min || 0));
  var h = Math.floor(min / 60), m = min % 60;
  return h ? (h + 'h' + (m ? ' ' + m + 'm' : '')) : (m + 'm');
}
function newSlotId() { return Date.now() + Math.floor(Math.random() * 1000); }

// ── To Do 를 완료하면 그 순간까지 10분을 수행 시간 한 줄로 남긴다 (2026-12-04 사용자 요청) ──
//  이미 수행 시간이 있어도(시간이 겹쳐도) 하나 더 붙인다. 줄 = [완료 시각 − 10분, 완료 시각] (분 단위로 내림), 표시 dn:true.
//  Focus On 위젯의 '완료할까요?' 로 끝낼 때만 붙이지 않는다(toggleStep 의 opts.noSlot) — Task 창 · 목록 · WBS · 달력에서 끝내면 붙는다.
//  완료를 풀면 그 완료가 남긴 줄(dn)을 지운다 — 잘못 누른 체크가 10분씩 쌓이지 않게.
//  길이를 바꿔 둔 줄은 사용자가 손본 기록이라 남긴다.
//  ⚠️ 같은 규칙: native-bridge.js setDone · WidgetCloud.java applyDone (폰 위젯 체크)
var STEP_DONE_SLOT_MIN = 10;
function stepDoneSlotAdd(s, at) {
  var end = new Date(at || Date.now());
  if (isNaN(end.getTime())) end = new Date();
  end.setSeconds(0, 0);
  var start = new Date(end.getTime() - STEP_DONE_SLOT_MIN * 60000);
  if (!Array.isArray(s.slots)) s.slots = [];
  s.slots.push({ id: newSlotId(), start: slotLocal(start), end: slotLocal(end), dn: true });
}
function stepDoneSlotDrop(s) {
  if (!s || !Array.isArray(s.slots)) return;
  s.slots = s.slots.filter(function (sl) { return !(sl && sl.dn && slotMin(sl) === STEP_DONE_SLOT_MIN); });
  if (!s.slots.length) delete s.slots;
}

// ── To Do 의 종료일자(시간) = 마지막 수행 시간의 끝 (2026-12-11 사용자 요청) ──
//  · 끝낸 To Do 에는 수행 시간이 하나는 있어야 한다. 없으면 종료일자 18:00 에 끝나는 10분 한 줄을 넣는다(stepFillSlot) — 사용자가 나중에 고친다.
//    예전 Work Diary 에서 손으로 놓은 시각(wdTimed) · 잰 길이(wdDurMin)가 있으면 그것을 그대로 수행 시간으로 옮긴다.
//  · 수행 시간을 더하고 · 옮기고 · 지우면 종료일자([YYMMDD] · completedAt)가 따라간다(stepSyncEnd).
//    거꾸로 [YYMMDD] 를 손으로 고치면 마지막 수행 시간이 그 날로 옮겨 간다(stepShiftEnd).
//  · 안 끝난 To Do 는 종료일자가 없으므로 건드리지 않는다. 자정(00:00)에 끝난 수행 시간은 그 전날 23:59 로 본다.
//  · 넣은 줄의 id 는 To Do 의 id 다 — 두 기기가 같은 To Do 를 동시에 채워도 같은 줄이 되어 겹치지 않는다(동기화는 id 로 합친다). 표시 bf:true
var STEP_FILL_HOUR = 18;
function _stepLastSlot(s) {
  var best = null, at = null;
  stepSlots(s).forEach(function (sl) {
    var a = slotDate(sl && sl.start), b = slotDate(sl && sl.end), t = (b && (!a || b > a)) ? b : a;
    if (t && (!at || t > at)) { at = t; best = sl; }
  });
  return best ? { slot: best, at: at } : null;
}
function stepLastEnd(s) {
  var x = _stepLastSlot(s);
  if (!x) return null;
  return (!x.at.getHours() && !x.at.getMinutes()) ? new Date(x.at.getTime() - 60000) : x.at;
}
// 종료일자를 마지막 수행 시간에 맞춘다. 바뀐 것이 있으면 true. dayOnly = 날짜가 다를 때만(시각만 다른 것은 둔다)
function stepSyncEnd(s, dayOnly) {
  var e = (s && s.completed) ? stepLastEnd(s) : null;
  if (!e) return false;
  var p6 = String(e.getFullYear()).slice(2) + pad2(e.getMonth() + 1) + pad2(e.getDate());
  var t = String(s.text || ''), m = /^\[(\d{6})\]/.exec(t), moved = !m || m[1] !== p6;
  if (moved) s.text = '[' + p6 + '] ' + t.replace(/^\[\d{6}\]\s?/, '');
  if (dayOnly && !moved) return false;
  var c = s.completedAt ? new Date(s.completedAt) : null;
  if (!c || isNaN(c.getTime()) || Math.floor(c / 60000) !== Math.floor(e / 60000)) { s.completedAt = e.toISOString(); return true; }
  return moved;
}
function stepFillSlot(s) {
  if (!s || !s.completed || stepSlots(s).length) return false;
  var L = ((s.wdTimed && s.wdLogAt) || s.wdDurMin) && typeof _calLegacyAt === 'function' ? _calLegacyAt(s) : null;
  var a, b;
  if (L) { a = L.a; b = L.b; }
  else {
    var m = /^\[(\d{2})(\d{2})(\d{2})\]/.exec(String(s.text || ''));
    var d = m ? new Date(2000 + +m[1], +m[2] - 1, +m[3]) : s.completedAt ? new Date(s.completedAt) : s.dueDateTime ? new Date(s.dueDateTime) : null;
    if (!d || isNaN(d.getTime())) return false;
    b = new Date(d.getFullYear(), d.getMonth(), d.getDate(), STEP_FILL_HOUR, 0, 0, 0);
    a = new Date(b.getTime() - STEP_DONE_SLOT_MIN * 60000);
  }
  var sl = { id: typeof s.id === 'number' ? s.id : newSlotId(), start: slotLocal(a), end: slotLocal(b), bf: true };
  if (!L) sl.dn = true;   // 완료를 풀면 이 10분 줄은 함께 지워진다(stepDoneSlotDrop)
  s.slots = [sl];
  return true;
}
// [YYMMDD] 를 손으로 고쳤을 때 — 마지막 수행 시간을 그 날로 옮긴다(시각은 그대로)
function stepShiftEnd(s, day) {
  var x = _stepLastSlot(s), e = stepLastEnd(s);
  if (!x || !e || !day || isNaN(day.getTime())) return;
  var diff = Math.round((new Date(day.getFullYear(), day.getMonth(), day.getDate()) - new Date(e.getFullYear(), e.getMonth(), e.getDate())) / 86400000);
  if (!diff) return;
  ['start', 'end'].forEach(function (k) {
    var d = slotDate(x.slot[k]);
    if (d) { d.setDate(d.getDate() + diff); x.slot[k] = slotLocal(d); }
  });
}
function stepKeepOneToast() {
  if (typeof showNbToast === 'function') showNbToast('A done to-do needs at least one work time — edit the time instead');
}
// 모든 끝낸 To Do 를 규칙에 맞춘다 — 서버 값을 다 받은 뒤 한 번 돈다(firestore-sync.js _checkFirstSynced).
//  이미 맞으면 아무것도 쓰지 않는다. 옛 앱 · 엑셀처럼 이 규칙을 모르는 길로 끝낸 To Do 도 여기서 채워진다.
function stepsEnsureWork() {
  var r = { filled: 0, moved: 0, docs: 0 };
  tasks.forEach(function (t) {
    var hit = false;
    (t.steps || []).forEach(function (s) {
      if (!s || !s.completed) return;
      if (stepFillSlot(s)) { r.filled++; hit = true; }
      if (stepSyncEnd(s, true)) { r.moved++; hit = true; }
    });
    if (hit) r.docs++;
  });
  if (r.docs) saveTasks();
  return r;
}

// ── 패널의 수행 시간 칸 (rpState.steps 사본을 고친다 — 저장 버튼을 눌러야 반영) ──
var _rpTimeOpen = null;   // 펼쳐 둔 To Do id. 목록을 다시 그려도 열린 채로 둔다
function rpStepTimeLabel(s) {
  var min = stepSlotMin(s);
  return min ? '⏱ ' + fmtWorkMin(min) : '⏱';
}
//  펼친 칸 = 수행 시간 줄들. 2026-11-27 To Do 창(layout.js)을 없애며 그 창의 칸을 여기로 옮겼다.
//  (마감 날짜 · 시간 / 종일 줄은 2026-12-04 사용자 요청으로 📅 마감 달력으로 옮겼다 — 'To Do 마감 달력' 절)
//  칸을 고칠 때는 목록을 다시 그리지 않는다(다음 칸으로 옮긴 포커스가 사라지므로) — 줄의 단추 글자만 고친다(rpPatchStepRow).
//  줄을 더하거나 지울 때처럼 모양이 바뀔 때만 다시 그린다.
function rpStepTimeFormHtml(s) {
  var rows = stepSlots(s).slice().sort(function (x, y) { return String(x.start).localeCompare(String(y.start)); }).map(function (sl) {
    var a = slotDate(sl.start), b = slotDate(sl.end);
    var d = a ? toDateInputVal(a) : '', ts = a ? toTimeInputVal(a) : '', te = b ? toTimeInputVal(b) : '';
    var next = (a && b && toDateInputVal(b) !== d) ? '<span class="rp-slot-next" title="Ends the next day">+1</span>' : '';
    var p = 'rp-sl-' + sl.id;
    return '<div class="rp-slot" data-slot="' + sl.id + '">'
      + '<input class="field-input rp-dtinput rp-slot-d" id="' + p + '-d" inputmode="numeric" maxlength="10" placeholder="YYYY-MM-DD" value="' + d + '"'
      +   ' oninput="rpDtInput(this)" onchange="rpSlotEdit(' + s.id + ',' + sl.id + ')" onfocus="try{this.select()}catch(e){}">'
      + '<input class="field-input rp-dtinput rp-tminput rp-slot-s" id="' + p + '-s" inputmode="numeric" aria-label="Start" value="' + ts + '"'
      +   ' oninput="rpTmMask(this)" onblur="rpTmBlur(this)" onchange="rpSlotEdit(' + s.id + ',' + sl.id + ')" onfocus="try{this.select()}catch(e){}">'
      + '<span class="rp-slot-sep">~</span>'
      + '<input class="field-input rp-dtinput rp-tminput rp-slot-e" id="' + p + '-e" inputmode="numeric" aria-label="End" value="' + te + '"'
      +   ' oninput="rpTmMask(this)" onblur="rpTmBlur(this)" onchange="rpSlotEdit(' + s.id + ',' + sl.id + ')" onfocus="try{this.select()}catch(e){}">'
      + next
      + '<button type="button" class="rp-slot-del" onclick="rpSlotDelete(' + s.id + ',' + sl.id + ')" title="Delete this work time" aria-label="Delete work time">✕</button>'
      + '</div>';
  }).join('');
  var min = stepSlotMin(s);
  var q = 'rp-sd-' + s.id;
  //  '+ 수행 시간' 은 '수행 시간' 이름표 줄 오른쪽 끝.
  return '<div class="rp-slot-form rp-step-detail" id="rp-step-time-form-' + s.id + '"' + (_rpTimeOpen === s.id ? '' : ' style="display:none;"')
    + ' onmousedown="event.stopPropagation();" onclick="event.stopPropagation();">'
    + '<div class="rp-sd-head"><span class="rp-sd-label">Work time</span><span class="rp-slot-sum" id="' + q + '-sum">' + (min ? 'Total ' + fmtWorkMin(min) : '') + '</span>'
    +   '<button type="button" class="rp-slot-add" onclick="rpSlotAdd(' + s.id + ')">+ Work time</button>'
    + '</div>'
    + rows
    + '</div>';
}
function rpToggleStepTimeForm(stepId) {
  _rpTimeOpen = (_rpTimeOpen === stepId) ? null : stepId;
  rpRefreshSteps();
  if (_rpTimeOpen !== null) revealStepCal(document.getElementById('rp-step-time-form-' + stepId));
}
// 그 To Do 의 세부를 펼쳐 보여 준다 (다른 화면에서 To Do 를 눌렀을 때 — layout.js tlOpenStep)
function rpOpenStepDetail(stepId) {
  if (typeof rpState === 'undefined' || !Array.isArray(rpState.steps)) return;
  if (!rpState.steps.some(function (x) { return x.id === stepId; })) return;
  _rpTimeOpen = stepId;
  rpRefreshSteps();
  var list = document.getElementById('rp-steps-list');
  var el = document.getElementById('rp-step-' + stepId);
  var form = document.getElementById('rp-step-time-form-' + stepId);
  if (list && el) {
    // 목록(자체 스크롤 칸) 안에서 그 줄을 맨 위 쪽으로, 패널 본문은 목록이 보이게
    list.scrollTop += el.getBoundingClientRect().top - list.getBoundingClientRect().top - 4;
    try { list.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    el.classList.add('rp-step-new');
    setTimeout(function () { el.classList.remove('rp-step-new'); }, 1600);
  }
  if (form) revealStepCal(form);
}
// 칸만 고쳤을 때: 줄의 ⏱ · 📅 단추 글자와 합계만 맞춘다
function rpPatchStepRow(s) {
  var row = document.getElementById('rp-step-' + s.id);
  if (row) {
    var tb = row.querySelector('.step-time-btn');
    if (tb) { tb.textContent = rpStepTimeLabel(s); tb.classList.toggle('has-date', !!stepSlotMin(s)); }
    var cb = row.querySelector('.step-cal-btn:not(.step-time-btn)');
    if (cb) { cb.classList.toggle('has-date', !!s.dueDateTime); cb.innerHTML = rpStepDueLabel(s); }
    // 수행 시간을 고치면 끝낸 To Do 의 [YYMMDD] 도 바뀐다
    var nm = row.querySelector('.step-text');
    if (nm && s.completed && document.activeElement !== nm && nm.textContent !== s.text) { nm.textContent = s.text; nm.title = doneFullTip(s); }
  }
  var sum = document.getElementById('rp-sd-' + s.id + '-sum');
  if (sum) { var m = stepSlotMin(s); sum.textContent = m ? 'Total ' + fmtWorkMin(m) : ''; }
}
// 새 줄: 오늘, 지금을 30분 단위로 내린 시각부터 1시간
function rpSlotAdd(stepId) {
  var s = rpState.steps.find(function (x) { return x.id === stepId; });
  if (!s) return;
  var a = new Date(); a.setMinutes(a.getMinutes() < 30 ? 0 : 30, 0, 0);
  var b = new Date(a.getTime() + 3600000);
  if (!Array.isArray(s.slots)) s.slots = [];
  s.slots.push({ id: newSlotId(), start: slotLocal(a), end: slotLocal(b) });
  stepSyncEnd(s);
  _rpTimeOpen = stepId;
  rpState.dirty = true;
  rpRefreshSteps();
}
function rpSlotDelete(stepId, slotId) {
  var s = rpState.steps.find(function (x) { return x.id === stepId; });
  if (!s || !Array.isArray(s.slots)) return;
  if (s.completed && s.slots.length <= 1) { stepKeepOneToast(); return; }
  s.slots = s.slots.filter(function (sl) { return sl.id !== slotId; });
  if (!s.slots.length) delete s.slots;
  stepSyncEnd(s);
  rpState.dirty = true;
  rpRefreshSteps();
}
// 칸을 고치면 바로 그 줄에 쓴다. 잘못 적었으면 빨갛게만 두고 예전 값을 지킨다.
//  끝이 시작보다 이르면 다음 날 끝난 것으로 본다 (밤 11시 ~ 새벽 1시).
function rpSlotEdit(stepId, slotId) {
  var s = rpState.steps.find(function (x) { return x.id === stepId; });
  var sl = s && stepSlots(s).find(function (x) { return x.id === slotId; });
  var row = document.querySelector('#rp-step-time-form-' + stepId + ' .rp-slot[data-slot="' + slotId + '"]');
  if (!sl || !row) return;
  var dEl = row.querySelector('.rp-slot-d'), sEl = row.querySelector('.rp-slot-s'), eEl = row.querySelector('.rp-slot-e');
  var dv = dEl.value.trim(), sv = rpTmParse(sEl.value), ev = rpTmParse(eEl.value);
  var okD = /^\d{4}-\d{2}-\d{2}$/.test(dv) && !isNaN(new Date(dv + 'T00:00:00').getTime());
  dEl.style.outline = okD ? '' : '2px solid var(--danger)';
  sEl.style.outline = sv ? '' : '2px solid var(--danger)';
  eEl.style.outline = (ev && ev !== sv) ? '' : '2px solid var(--danger)';
  if (!okD || !sv || !ev || ev === sv) return;
  var a = slotDate(dv + 'T' + sv), b = slotDate(dv + 'T' + ev);
  if (b <= a) b = new Date(b.getTime() + 86400000);
  sl.start = slotLocal(a);
  sl.end = slotLocal(b);
  stepSyncEnd(s);   // 끝낸 To Do 면 종료일자([YYMMDD])가 따라간다
  rpState.dirty = true;
  // 다시 그리지 않는다 — 다음 칸으로 옮긴 포커스를 지킨다. '+1'(다음 날 끝남) 표시만 맞춘다.
  var nx = row.querySelector('.rp-slot-next'), over = toDateInputVal(b) !== dv;
  if (over && !nx) eEl.insertAdjacentHTML('afterend', '<span class="rp-slot-next" title="Ends the next day">+1</span>');
  else if (!over && nx) nx.remove();
  rpPatchStepRow(s);
}

// [YYMMDD] 6자리가 유효한 날짜인지 검사
function isValidYYMMDD(s6) {
  if (!/^\d{6}$/.test(s6)) return false;
  var mo = +s6.slice(2,4), da = +s6.slice(4,6);
  return mo >= 1 && mo <= 12 && da >= 1 && da <= 31;
}

// ── TO DO 마감일 (rp-form draft) ──
function rpToggleStepDateForm(stepId) {
  document.querySelectorAll('.step-date-form').forEach(function(f){
    if (f.id !== 'rp-step-date-form-'+stepId) f.style.display = 'none';
  });
  var form = document.getElementById('rp-step-date-form-'+stepId);
  if (!form) return;
  var isOpen = form.style.display !== 'none';
  if (isOpen) { rpStepDateClose(stepId); return; }
  rpStepsResort();   // 다른 줄의 마감을 고치다 이 줄을 눌렀으면 먼저 자리를 맞춘다
  form = document.getElementById('rp-step-date-form-'+stepId);
  if (!form) return;
  // 타이핑이 아닌 캘린더 드롭다운: 달력을 채워서 연다(날짜를 클릭해 선택)
  var s = rpState.steps.find(function(x){ return x.id === stepId; });
  var pid = 'rp-step-' + stepId;
  var dateStr = (s && s.dueDateTime) ? toDateInputVal(s.dueDateTime) : '';
  var timed = !!(s && s.dueDateTime && s.hasTime);
  initPicker(pid, dateStr, timed ? String(s.dueDateTime).slice(11, 16) : null);
  // 기본은 종일 (2026-12-04 사용자 요청). 이미 시간이 있는 To Do 는 '시간' 으로 연다.
  pickerState[pid].timeMode = timed ? 'time' : 'allday';
  pickerState[pid].toggleClear = !timed;   // 종일: 고른 날짜를 다시 눌러 해제(지우기 버튼 대체). 시간: 같은 날을 눌러도 시계로
  rpSdueShow(stepId, 'cal');
  form.style.display = 'block';
  revealStepCal(form);
}

// ── To Do 마감 달력: [종일][시간] + 달력 → (시간이면) 시계 (2026-12-04 사용자 요청) ──
//  예전엔 마감 시간 · 종일을 ⏱ 세부의 '마감' 줄에서 정했다. 지금은 📅 달력 하나에서 정한다.
//   · 종일(기본): 날짜를 누르면 날짜만 쓰고 닫는다. 고른 날짜를 다시 누르면 마감일을 지운다.
//   · 시간: 날짜를 누르면 달력이 시계(24시간, buildClockFace)로 바뀐다. 시 → 분을 누르면 닫는다.
//          날짜를 누르는 순간 그 날 09:00(또는 원래 시간)으로 쓰고, 시 · 분을 누를 때마다 고친다.
//  저장은 예전처럼 Task 의 저장 버튼 — rpState.steps 사본만 고친다.
//  2026-12-11: [막대] 단추 — 켜면 이 To Do 를 달력에 막대로 그린다(step.calBar). Task 이름표 줄의 막대 단추와 같은 뜻이다.
function rpSdueModeHtml(stepId) {
  var st = pickerState['rp-step-' + stepId] || {};
  var timed = st.timeMode === 'time';
  var s = rpState.steps.find(function (x) { return x.id === stepId; }), bar = !!(s && s.calBar);
  return '<button type="button" class="rp-sdue-btn' + (timed ? '' : ' is-on') + '" aria-pressed="' + !timed + '" onclick="rpStepDueMode(' + stepId + ',\'allday\')">All day</button>'
    + '<button type="button" class="rp-sdue-btn' + (timed ? ' is-on' : '') + '" aria-pressed="' + timed + '" onclick="rpStepDueMode(' + stepId + ',\'time\')">Time</button>'
    + (timed ? '' : '')
    + '<button type="button" class="rp-sdue-btn rp-sdue-bar' + (bar ? ' is-on' : '') + '" aria-pressed="' + bar + '" onclick="rpStepCalBar(' + stepId + ')" title="Show as a bar">' + RP_ICO_CALBAR + 'Bar</button>';
}
function rpStepCalBar(stepId) {
  var s = rpState.steps.find(function (x) { return x.id === stepId; });
  if (!s) return;
  if (s.calBar) delete s.calBar; else s.calBar = true;
  rpState.dirty = true;
  rpPatchStepRow(s);
  var mode = document.getElementById('rp-sdue-mode-' + stepId);
  if (mode) mode.innerHTML = rpSdueModeHtml(stepId);
}
// 줄의 📅 단추 글자 — 막대로 표시하는 To Do 는 작은 막대를 붙인다
function rpStepDueLabel(s) {
  return (s.dueDateTime ? '📅 ' + escapeHtml(formatDueDate(s.dueDateTime, !!s.hasTime)) : '📅')
    + (s.calBar ? '<i class="step-bar-mark" title="Shown as a bar"></i>' : '');
}
//  which: 'cal' = 달력, 'clock' = 시계
function rpSdueShow(stepId, which) {
  var pid = 'rp-step-' + stepId;
  var st = pickerState[pid];
  if (!st) return;
  var mode = document.getElementById('rp-sdue-mode-' + stepId);
  var cal = document.getElementById('sdp-cal-' + pid);
  var clk = document.getElementById('sdp-clockwrap-' + pid);
  if (mode) { mode.innerHTML = rpSdueModeHtml(stepId); mode.style.display = which === 'clock' ? 'none' : ''; }
  if (which === 'clock') {
    if (cal) cal.style.display = 'none';
    st.clockMode = st.clockMode || 'hour';
    if (clk) { clk.innerHTML = rpSdueClockHtml(stepId); clk.style.display = 'block'; }
  } else {
    if (st.dateStr) { st.calYear = +st.dateStr.slice(0, 4); st.calMonth = +st.dateStr.slice(5, 7) - 1; }
    if (cal) { cal.innerHTML = buildPickerCalHtml(pid); cal.style.display = 'block'; }
    if (clk) { clk.innerHTML = ''; clk.style.display = 'none'; }
  }
  revealStepCal(document.getElementById('rp-step-date-form-' + stepId));
}
function rpSdueClockHtml(stepId) {
  var pid = 'rp-step-' + stepId;
  var st = pickerState[pid] || {};
  var hh = st.timeStr ? +st.timeStr.slice(0, 2) : 9, mm = st.timeStr ? +st.timeStr.slice(3, 5) : 0;
  var mode = st.clockMode || 'hour';
  var dl = '';
  if (st.dateStr) {
    var d = new Date(st.dateStr + 'T00:00:00');
    dl = (d.getMonth() + 1) + '/' + d.getDate() + ' (' + 'SMTWTFS'.charAt(d.getDay()) + ')';
  }
  return '<div class="sdp-clock rp-sdue-clock" id="sdp-clock-' + pid + '">'
    + '<div class="sdp-clock-head">'
    +   '<button type="button" class="rp-sdue-back" onclick="rpSdueShow(' + stepId + ',\'cal\')" title="Change date">‹ ' + dl + '</button>'
    +   '<span class="rp-sdue-hm">'
    +     '<button type="button" class="sdp-clock-seg' + (mode === 'hour' ? ' on' : '') + '" id="sdp-clock-hh-' + pid + '" onclick="clockSetMode(\'' + pid + '\',\'hour\')" title="Hour">' + pad2(hh) + '</button>'
    +     '<span class="sdp-clock-colon">:</span>'
    +     '<button type="button" class="sdp-clock-seg' + (mode === 'minute' ? ' on' : '') + '" id="sdp-clock-mm-' + pid + '" onclick="clockSetMode(\'' + pid + '\',\'minute\')" title="Minute">' + pad2(mm) + '</button>'
    +   '</span>'
    +   '<button type="button" class="rp-sdue-ok" onclick="rpStepDateClose(' + stepId + ')">Done</button>'
    + '</div>'
    + '<div class="sdp-clock-face" id="sdp-clock-face-' + pid + '">' + buildClockFace(pid, mode, hh, mm) + '</div>'
    + '</div>';
}
// 종일 ↔ 시간. 종일로 바꾸면 이미 있는 마감 시간을 바로 뗀다(날짜는 그대로). 시간으로 바꾸면 날짜를 고를 때 시계가 열린다.
function rpStepDueMode(stepId, mode) {
  var pid = 'rp-step-' + stepId, st = pickerState[pid];
  var s = rpState.steps.find(function (x) { return x.id === stepId; });
  if (!st || !s || st.timeMode === mode) return;
  st.timeMode = mode;
  st.toggleClear = (mode === 'allday');
  if (mode === 'allday') {
    st.timeStr = null;
    if (s.dueDateTime && s.hasTime) {
      s.dueDateTime = String(s.dueDateTime).slice(0, 10) + 'T09:00:00';
      s.hasTime = false;
      rpState.dirty = true;
      rpPatchStepRow(s);
    }
  }
  st.clockMode = 'hour';
  rpSdueShow(stepId, 'cal');
}
function rpStepDateClose(stepId) {
  var form = document.getElementById('rp-step-date-form-' + stepId);
  if (form) form.style.display = 'none';
  rpStepsResort(stepId);
}

// To Do 달력이 행 아래로 펼쳐질 때 화면(패널·To Do 목록) 밖으로 잘리지 않게 스크롤해 보여 준다.
//  'nearest' 라 이미 다 보이면 움직이지 않는다. 목록(#rp-steps-list)과 패널 본문(.rp-body)이
//  둘 다 스크롤 칸이라 scrollIntoView 가 바깥쪽까지 차례로 맞춘다. rAF 대신 바로 부른다 —
//  display 를 바꾼 직후라도 scrollIntoView 가 레이아웃을 강제로 계산한다.
function revealStepCal(form) {
  if (!form || form.style.display === 'none') return;
  try { form.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  catch (e) { form.scrollIntoView(false); }
}

// To Do 마감일 입력: Task Due와 동일한 'YYYY-MM-DD  HH:MM' 타이핑 방식 (HH:MM 선택)
function buildStepDateInput(stepId, dateStr, timeStr) {
  var val = '';
  if (dateStr) { val = dateStr; if (timeStr) val += '  ' + timeStr; }
  return '<div class="rp-stepdt-row">'
    + '<input type="text" class="field-input rp-dtinput rp-stepdt-inp" id="rp-stepdt-' + stepId + '"'
    + ' inputmode="numeric" placeholder="YYYY-MM-DD  HH:MM" value="' + val + '"'
    + ' onmousedown="event.stopPropagation();" onclick="event.stopPropagation();"'
    + ' oninput="rpDtInput(this)" onchange="rpSaveStepDate(' + stepId + ')"'
    + ' onkeydown="if(event.key===\'Enter\'){event.preventDefault();rpSaveStepDate(' + stepId + ');rpToggleStepDateForm(' + stepId + ');}">'
    + '<button class="rp-stepdt-clear" onclick="event.stopPropagation();rpClearStepDate(' + stepId + ')" title="Clear" aria-label="Clear">✕</button>'
    + '</div>';
}

function rpSaveStepDate(stepId) {
  var s = rpState.steps.find(function(x){ return x.id === stepId; });
  if (!s) return;
  var pv = parseRpDateTime('rp-stepdt-' + stepId);   // {dateStr, timeStr} — Task Due와 동일 파서
  if (pv.dateStr) {
    if (pv.timeStr) { s.dueDateTime = pv.dateStr + 'T' + pv.timeStr + ':00'; s.hasTime = true; }
    else { s.dueDateTime = pv.dateStr + 'T09:00:00'; s.hasTime = false; }  // HH:MM 미입력 허용
  } else { s.dueDateTime = null; s.hasTime = false; }
  rpState.dirty = true;
  var btn = document.querySelector('#rp-step-' + stepId + ' .step-cal-btn');
  if (btn) {
    btn.classList.toggle('has-date', !!s.dueDateTime);
    btn.innerHTML = s.dueDateTime ? '📅 ' + formatDueDate(s.dueDateTime, false) : '📅';
  }
}

function rpClearStepDate(stepId) {
  var s = rpState.steps.find(function(x){ return x.id === stepId; });
  if (s) { s.dueDateTime = null; s.hasTime = false; }
  rpState.dirty = true;
  var form = document.getElementById('rp-step-date-form-' + stepId);
  if (form) form.style.display = 'none';
  rpRefreshSteps();
}

// 마감 달력에서 날짜 · 시 · 분을 누르면 호출됨(onPickerChanged → 여기). 'To Do 마감 달력' 절의 규칙.
function rpSaveStepFromPicker(id) {
  var stepId = +id.replace('rp-step-', '');
  var s = rpState.steps.find(function(x){ return x.id === stepId; });
  if (!s) return;
  var st = pickerState[id] || {};
  var form = document.getElementById('rp-step-date-form-' + stepId);
  rpState.dirty = true;
  // 날짜를 지웠거나(종일에서 같은 날 다시 누르기) 종일: 날짜만 쓰고 닫는다
  if (!st.dateStr || st.timeMode !== 'time') {
    if (st.dateStr) { s.dueDateTime = st.dateStr + 'T09:00:00'; s.hasTime = false; }
    else { s.dueDateTime = null; s.hasTime = false; }
    if (form) form.style.display = 'none';
    rpPatchStepRow(s);   // 버튼 라벨 반영
    rpStepsResort(stepId);
    return;
  }
  // 시간: 날짜를 누른 순간 그 날 09:00(또는 원래 시간)으로 쓰고 시계를 연다. 시 · 분을 누르면 그 값으로 고친다.
  if (!st.timeStr) st.timeStr = (s.hasTime && s.dueDateTime) ? String(s.dueDateTime).slice(11, 16) : '09:00';
  s.dueDateTime = st.dateStr + 'T' + st.timeStr + ':00';
  s.hasTime = true;
  rpPatchStepRow(s);
  var clk = document.getElementById('sdp-clockwrap-' + id);
  if (clk && !clk.querySelector('.sdp-clock')) rpSdueShow(stepId, 'clock');   // 방금 날짜를 골랐다 → 시계로
  // 시 · 분을 누른 경우는 clockPickHour · clockPickMinute 가 시계를 고친다(분을 누르면 창을 닫는다)
}

// 연계 TASK 드롭다운: 완료된 TASK는 목록에서 제외
function rpStepLinkOptions() {
  var opts = '<option value="">No linked task</option>';
  opts += tasks.filter(function(t){ return !t.completed && t.id !== rpState.taskId; })
    .map(function(t){ return '<option value="'+t.id+'">'+escapeHtml(t.text.replace(/^\[\d{6}\] /,'').substring(0,20))+'</option>'; })
    .join('');
  return opts;
}

function rpAddStep() {
  var input = document.getElementById('rp-step-input');
  var text = input ? input.value.trim() : '';
  if (!text) { if (input) input.focus(); return; }
  var linkSel = document.getElementById('rp-step-link-sel');
  var linkedTaskId = (linkSel && linkSel.value) ? parseInt(linkSel.value) : null;
  var newId = Date.now() + Math.floor(Math.random()*1000);
  rpState.steps.push({ id: newId, text: text, completed: false, linkedTaskId: linkedTaskId });
  rpState.dirty = true;
  input.value = '';
  if (linkSel) linkSel.value = '';
  rpRefreshSteps();
  rpRevealStep(newId, true);   // 목록 맨 아래에 붙으므로, 목록이 길면 안 보였다 (2026-11-26 사용자 요청)
  setTimeout(function(){ var i = document.getElementById('rp-step-input'); if (i) i.focus(); }, 50);
}

// To Do 목록(#rp-steps-list — 높이가 정해진 자체 스크롤 칸) 안에서 그 줄이 보이게 목록만 굴린다.
//  패널 본문은 건드리지 않는다 — 방금 친 입력칸이 제자리에 있어야 이어서 칠 수 있다.
//  flash: 잠깐 칠해 어느 줄인지 알려 준다 (.rp-step-new, theme.css)
function rpRevealStep(stepId, flash) {
  var list = document.getElementById('rp-steps-list');
  var el = document.getElementById('rp-step-' + stepId);
  if (!list || !el) return;
  var lr = list.getBoundingClientRect(), er = el.getBoundingClientRect();
  if (er.bottom > lr.bottom) list.scrollTop += Math.ceil(er.bottom - lr.bottom);
  else if (er.top < lr.top) list.scrollTop -= Math.ceil(lr.top - er.top);
  if (flash) {
    el.classList.add('rp-step-new');
    setTimeout(function(){ el.classList.remove('rp-step-new'); }, 1600);
  }
}

function rpToggleStep(stepId) {
  var s = rpState.steps.find(function(x){ return x.id === stepId; });
  if (!s) return;
  s.completed = !s.completed;
  s.text = applyDonePrefix(s.text, s.completed);
  // 완료한 '그 순간'의 시각까지 저장 — 취소 시 제거. 수행 시간 10분 한 줄도 같이 (stepDoneSlotAdd, 2026-12-04)
  var now = new Date();
  if (s.completed) { s.completedAt = now.toISOString(); delete s.wdTimed; delete s.wdLogAt; stepDoneSlotAdd(s, now); stepSyncEnd(s); }
  else { delete s.completedAt; delete s.wdTimed; delete s.wdLogAt; stepDoneSlotDrop(s); }
  rpState.dirty = true;
  rpRefreshSteps();
}

function rpDeleteStep(stepId) {
  rpState.steps = rpState.steps.filter(function(x){ return x.id !== stepId; });
  rpState.dirty = true;
  rpRefreshSteps();
}

function rpHandleStepInput(event) { if (event.key === 'Enter') rpAddStep(); }

function rpRefreshSteps() {
  var list = document.getElementById('rp-steps-list');
  if (list) list.innerHTML = rpBuildStepsHtml();
  if (typeof tlspPaintOpen === 'function') tlspPaintOpen();   // 검색 결과 페이지의 '열린 줄' 표시 (layout.js)
}

// Start/Due 시간 입력 자동 포맷 (1800 → 18:00, 24시간)
function rpTimeInput(el) {
  var v = el.value.replace(/\D/g,'').slice(0,4);
  el.value = (v.length === 4) ? v.slice(0,2) + ':' + v.slice(2)
           : (v.length === 3) ? v.slice(0,1) + ':' + v.slice(1) : v;
  if (typeof rpState !== 'undefined') rpState.dirty = true;
}

// To Do 목록: 완료되지 않은 가장 아래 항목이 보이도록 스크롤
function rpScrollStepsToLastUndone() {
  var list = document.getElementById('rp-steps-list');
  if (!list) return;
  var undone = stepsByDue(rpState.steps).filter(function(s){ return !s.completed; });
  if (!undone.length) return;
  var last = undone[undone.length - 1];
  var el = document.getElementById('rp-step-' + last.id);
  if (!el) return;
  list.scrollTop = Math.max(0, el.offsetTop + el.offsetHeight - list.clientHeight);
}

// ── TO DO 순서 변경 (드래그 & 드롭) ──
var _rpDragStepId = null;

function rpStepDragStart(ev, stepId) {
  _rpDragStepId = stepId;
  ev.dataTransfer.effectAllowed = 'move';
  try { ev.dataTransfer.setData('text/plain', String(stepId)); } catch (e) {}
  var row = document.getElementById('rp-step-' + stepId);
  if (row) setTimeout(function(){ row.classList.add('rp-step-dragging'); }, 0);
}

function rpStepDragEnd() {
  _rpDragStepId = null;
  document.querySelectorAll('.rp-step-dragging').forEach(function(el){ el.classList.remove('rp-step-dragging'); });
  document.querySelectorAll('.rp-step-over, .rp-step-over-after').forEach(function(el){
    el.classList.remove('rp-step-over'); el.classList.remove('rp-step-over-after');
  });
}

function rpStepDragOver(ev, stepId) {
  if (_rpDragStepId == null) return;            // 우리 핸들에서 시작한 드래그만 처리
  // 마감 순이라, 마감이 같은 줄끼리만 자리를 바꾼다(다른 줄 위에는 놓을 수 없다)
  var from = rpState.steps.find(function(s){ return s.id === _rpDragStepId; }), to = rpState.steps.find(function(s){ return s.id === stepId; });
  if (!from || !to || stepDueKey(from) !== stepDueKey(to)) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = 'move';
  var row = document.getElementById('rp-step-' + stepId);
  if (!row || stepId === _rpDragStepId) return;
  document.querySelectorAll('.rp-step-over, .rp-step-over-after').forEach(function(el){
    if (el !== row) { el.classList.remove('rp-step-over'); el.classList.remove('rp-step-over-after'); }
  });
  var r = row.getBoundingClientRect();
  var after = ev.clientY > r.top + r.height / 2;   // 행 중앙 기준 위/아래 삽입 방향
  row.classList.toggle('rp-step-over-after', after);
  row.classList.toggle('rp-step-over', !after);
}

function rpStepDragLeave(ev) {
  var row = ev.currentTarget;
  if (row) { row.classList.remove('rp-step-over'); row.classList.remove('rp-step-over-after'); }
}

function rpStepDrop(ev, targetStepId) {
  ev.preventDefault();
  var fromId = _rpDragStepId;
  if (fromId == null || fromId === targetStepId) { rpStepDragEnd(); return; }
  var arr = rpState.steps;
  var fromIdx = arr.findIndex(function(s){ return s.id === fromId; });
  if (fromIdx < 0) { rpStepDragEnd(); return; }
  var row = document.getElementById('rp-step-' + targetStepId);
  var after = false;
  if (row) { var r = row.getBoundingClientRect(); after = ev.clientY > r.top + r.height / 2; }
  var moved = arr.splice(fromIdx, 1)[0];         // 먼저 제거
  var toIdx = arr.findIndex(function(s){ return s.id === targetStepId; });
  if (toIdx < 0) toIdx = arr.length;
  else if (after) toIdx += 1;
  arr.splice(toIdx, 0, moved);                   // 대상 앞/뒤에 삽입
  rpState.dirty = true;                          // 저장 시 순서 확정
  rpStepDragEnd();
  rpRefreshSteps();
}

// ── COWORKER (rp-form draft) ──
function rpBuildCoworkerHtml() {
  return rpState.assignees.map(function(a) {
    return '<span class="assignee-tag">' + escapeHtml(a)
      + '<button class="assignee-tag-del" onclick="rpRemoveCoworker(\''+escapeHtml(a).replace(/'/g,'&#39;')+'\')">✕</button></span>';
  }).join('');
}

function rpAddCoworker() {
  var input = document.getElementById('rp-coworker-input');
  var name = input ? input.value.trim() : '';
  if (!name) { if (input) input.focus(); return; }
  if (rpState.assignees.indexOf(name) === -1) rpState.assignees.push(name);
  rpState.dirty = true;
  input.value = '';
  rpRefreshCoworkers();
  setTimeout(function(){ var i = document.getElementById('rp-coworker-input'); if (i) i.focus(); }, 50);
}

function rpRemoveCoworker(name) {
  rpState.assignees = rpState.assignees.filter(function(a){ return a !== name; });
  rpState.dirty = true;
  rpRefreshCoworkers();
}

function rpHandleCoworkerInput(event) { if (event.key === 'Enter') rpAddCoworker(); }

function rpRefreshCoworkers() {
  var tagsEl = document.getElementById('rp-coworker-tags');
  if (tagsEl) tagsEl.innerHTML = rpBuildCoworkerHtml();
}

// ── UpStream Dept. (rp-form draft) ──
function rpBuildUpstreamHtml() {
  return rpState.upstreamDepts.map(function(d) {
    return '<span class="assignee-tag">' + escapeHtml(d)
      + '<button class="assignee-tag-del" onclick="rpRemoveUpstream(\''+escapeHtml(d).replace(/'/g,'&#39;')+'\')">✕</button></span>';
  }).join('');
}

function rpAddUpstream() {
  var input = document.getElementById('rp-upstream-input');
  var name = input ? input.value.trim() : '';
  if (!name) { if (input) input.focus(); return; }
  if (rpState.upstreamDepts.indexOf(name) === -1) rpState.upstreamDepts.push(name);
  rpState.dirty = true;
  input.value = '';
  rpRefreshUpstream();
  setTimeout(function(){ var i = document.getElementById('rp-upstream-input'); if (i) i.focus(); }, 50);
}

function rpRemoveUpstream(name) {
  rpState.upstreamDepts = rpState.upstreamDepts.filter(function(d){ return d !== name; });
  rpState.dirty = true;
  rpRefreshUpstream();
}

function rpHandleUpstreamInput(event) { if (event.key === 'Enter') rpAddUpstream(); }

function rpRefreshUpstream() {
  var tagsEl = document.getElementById('rp-upstream-tags');
  if (tagsEl) tagsEl.innerHTML = rpBuildUpstreamHtml();
}

// ── 완료 체크 (Task 이름 왼쪽) ──
function rpToggleComplete() {
  rpState.completed = !rpState.completed;
  rpState.dirty = true;
  var c = document.querySelector('.rp-task-check');
  if (c) c.classList.toggle('is-done', rpState.completed);
  // To Do처럼 완료일([YYMMDD])을 Task 이름 왼쪽에 즉시 표시/제거 → 그 자리에서 바로 수정 가능
  var inp = document.getElementById('rp-task-name');
  if (inp) {
    inp.value = applyDonePrefix(inp.value, rpState.completed);
    if (rpState.completed && /^\[\d{6}\] /.test(inp.value)) {
      // 완료일 숫자 6자리를 선택해 두어 바로 수정할 수 있게
      try { inp.focus(); inp.setSelectionRange(1, 7); } catch (e) {}
    }
  }
  // 완료를 체크하면 Status 도 '완료' (2026-11-26 사용자 요청). 풀면 체크 전 상태로 되돌린다 —
  //  처음부터 '완료' 였던 Task 를 풀면 기본값 '대기'. Status 를 손으로 다른 값으로 바꿔 둔 뒤 풀면 그대로 둔다.
  if (rpState.completed) {
    if (rpState.status !== '완료') rpState.statusBeforeDone = rpState.status;
    rpSetStatus('완료');
  } else if (rpState.status === '완료') {
    var back = rpState.statusBeforeDone;
    rpSetStatus(back && back !== '완료' ? back : '대기');
  }
  rpState.statusBeforeDone = rpState.completed ? rpState.statusBeforeDone : null;
  rpSyncForm();   // 작업 관리를 접어 둔 경우 요약줄의 상태도 바꾼다
}

// ── Linked Tasks (선행 · 후행) ──
//  2026-11-27 사용자 요청: 예전엔 방향마다 목록 하나(첫 번째 Task 만 보임)라, 둘 이상 걸린 Task 는 나머지를 보지도 끊지도 못했다.
//  연계는 저장할 때 양쪽에 맞춰지므로(A 의 후행 = B 이면 B 의 선행에 A) 다른 Task 가 걸어 둔 것이 쌓여 여러 개가 된다.
//  이제 걸린 것마다 이름표 + ✕, 아래 목록은 '하나 더 걸기'. 저장은 예전처럼 Task 의 저장(양쪽 맞추기는 saveRightPanel).
function rpDepIds(dir) { return dir === 'prev' ? rpState.prevTaskIds : rpState.nextTaskIds; }
function rpDepName(t) { return String(t.text || '').replace(/^\[\d{6}\]\s*/, ''); }

// 더하기 목록 — 선택된 Project 의 Task 만(없으면 전체). 이미 걸린 것과 자기 자신은 뺀다.
function rpDepAddOptions(dir) {
  var have = rpDepIds(dir);
  var placeholder = (dir === 'prev') ? (have.length ? '+ Add task before' : 'Before') : (have.length ? '+ Add task after' : 'After');
  var opts = '<option value="">' + placeholder + '</option>';
  var proj = rpState.mdtAction;
  opts += tasks.filter(function(t){
      if (t.id === rpState.taskId || have.indexOf(t.id) !== -1) return false;
      if (proj && proj.actionId != null) {
        return t.mdtAction
          && t.mdtAction.year     === proj.year
          && t.mdtAction.sgId     === proj.sgId
          && t.mdtAction.actionId === proj.actionId;
      }
      return true;
    })
    .map(function(t){
      return '<option value="'+t.id+'">'+escapeHtml(rpDepName(t).substring(0,30))+'</option>';
    }).join('');
  return opts;
}
function rpDepColHtml(dir) {
  var chips = rpDepIds(dir).map(function (id) {
    var t = tasks.find(function (x) { return x.id === id; });
    var name = t ? rpDepName(t) : '(Deleted task)';
    return '<span class="rp-dep-chip' + (t && t.completed ? ' is-done' : '') + (t ? '' : ' is-gone') + '" title="' + escapeHtml(name) + '">'
      + '<span class="rp-dep-chip-tx">' + escapeHtml(name) + '</span>'
      + '<button type="button" class="rp-dep-x" onclick="rpDepRemove(\'' + dir + '\',' + id + ')" title="Unlink" aria-label="Unlink">✕</button></span>';
  }).join('');
  return '<div class="field-group rp-dep-col">'
    + '<div class="rp-dep-lbl">' + (dir === 'prev' ? 'Before' : 'After') + '</div>'
    + (chips ? '<div class="rp-dep-chips">' + chips + '</div>' : '')
    + '<select class="field-input" id="rp-' + dir + '-sel" onchange="rpDepAdd(\'' + dir + '\',this.value)">' + rpDepAddOptions(dir) + '</select></div>';
}
function rpDepBoxHtml() { return rpDepColHtml('prev') + rpDepColHtml('next'); }
function rpDepRefresh() {
  var box = document.getElementById('rp-dep-box');
  if (box) box.innerHTML = rpDepBoxHtml();
}
function rpDepAdd(dir, val) {
  var id = val ? parseInt(val, 10) : null;
  if (!id) return;
  var ids = rpDepIds(dir);
  if (ids.indexOf(id) === -1) ids.push(id);
  rpState.dirty = true;
  rpDepRefresh();
}
function rpDepRemove(dir, id) {
  if (dir === 'prev') rpState.prevTaskIds = rpState.prevTaskIds.filter(function (x) { return x !== id; });
  else rpState.nextTaskIds = rpState.nextTaskIds.filter(function (x) { return x !== id; });
  rpState.dirty = true;
  rpDepRefresh();
}

// 패널 밖(WBS 칸 등)에서 연계를 바로 고친다 — 양쪽을 함께 맞추고 저장한다.
//  dir = 'prev'(taskId 의 선행에 otherId) | 'next'. on = true 걸기 · false 끊기
function taskLinkSet(taskId, dir, otherId, on) {
  var a = tasks.find(function (x) { return x.id === taskId; });
  var b = tasks.find(function (x) { return x.id === otherId; });
  if (!a || taskId === otherId) return false;
  var mine = dir === 'prev' ? 'prevTaskIds' : 'nextTaskIds', theirs = dir === 'prev' ? 'nextTaskIds' : 'prevTaskIds';
  if (!Array.isArray(a[mine])) a[mine] = [];
  if (on) { if (a[mine].indexOf(otherId) === -1) a[mine].push(otherId); }
  else a[mine] = a[mine].filter(function (x) { return x !== otherId; });
  if (b) {
    if (!Array.isArray(b[theirs])) b[theirs] = [];
    if (on) { if (b[theirs].indexOf(taskId) === -1) b[theirs].push(taskId); }
    else b[theirs] = b[theirs].filter(function (x) { return x !== taskId; });
  }
  saveTasks();
  return true;
}

// 삭제 + 양방향 연계 정리 (rp-form · 달력 요약창)
function deleteTaskLinked(id) {
  tasks.forEach(function(o){
    if (o.prevTaskIds) o.prevTaskIds = o.prevTaskIds.filter(function(x){ return x !== id; });
    if (o.nextTaskIds) o.nextTaskIds = o.nextTaskIds.filter(function(x){ return x !== id; });
  });
  deleteTask(id);
}
// ── 삭제 (rp-form) ──
function rpDeleteTask() {
  if (!rpState.taskId) return;
  if (!confirm('Delete this task?')) return;
  var id = rpState.taskId;
  rpState.dirty = false;
  rpState.taskId = null; detailTaskId = null;
  var panel = document.getElementById('right-panel');
  if (panel) panel.classList.remove('open');
  deleteTaskLinked(id);
  var _fnName = MENU_RENDERERS[currentMenu];
  if (_fnName && typeof window[_fnName] === 'function') window[_fnName]();
  updateCategoryCounts();
}

function rpSetStatus(s) {
  rpState.status = s;
  rpState.dirty  = true;
  RP_STATUS_OPTS.forEach(function(opt) {
    var btn = document.getElementById('rp-sbtn-'+opt);
    if (!btn) return;
    var sel = opt === s;
    var col = RP_STATUS_COLORS[opt] || 'var(--text-2)';
    btn.classList.toggle('active', sel);
    btn.style.borderColor = sel ? col : '';
    btn.style.background  = sel ? 'color-mix(in srgb, '+col+' 15%, transparent)' : '';
    btn.style.color       = sel ? col : '';
    btn.textContent = opt;
  });
}

function closeRightPanel() {
  if (rpState.dirty) {
    if (!confirm('You have unsaved changes. Close anyway?')) return;
  }
  var panel = document.getElementById('right-panel');
  if (panel) panel.classList.remove('open');
  detailTaskId = null;
  rpState.dirty = false; rpState.taskId = null;
}

// 새 Task 문서의 모양은 여기 한 곳에서 정한다 (오른쪽 패널 · 달력 빠른 입력)
function newTaskDoc(o) {
  var doc = {
    id: Date.now(), text: o.text,
    completed: !!o.completed, starred: !!o.starred,
    createdAt: new Date().toISOString(),
    dueDateTime: o.dueDateTime || null, hasTime: !!o.hasTime,
    startDate: o.startDate || null, startHasTime: !!o.startHasTime,
    status: o.status || '대기', notes: o.notes || '',
    steps: o.steps || [], reminder: o.reminder || null, assignee: '', assignees: o.assignees || [],
    repeat: o.repeat || null,
    upstreamDepts: o.upstreamDepts || [], upstreamDept: o.upstreamDept || '',
    mdtAction: o.mdtAction || null,
    prevTaskIds: o.prevTaskIds || [], nextTaskIds: o.nextTaskIds || [],
  };
  if (o.mdtGoal) doc.mdtGoal = o.mdtGoal;   // Section (Project 를 골랐으면 그 Project 의 Section)
  if (o.location) doc.location = o.location;
  if (o.calBar) doc.calBar = true;
  return doc;
}

function saveRightPanel() {
  var nameEl = document.getElementById('rp-task-name');
  var name   = nameEl ? nameEl.value.trim() : '';
  if (!name) {
    if (nameEl) { nameEl.style.outline = '2px solid var(--danger)'; nameEl.focus(); }
    return;
  }

  var _dueDt    = parseRpDateTime('rp-due-dt');
  var _startDt  = parseRpDateTime('rp-start-dt');

  var _allDay = !!rpState.allDay;
  function _markDate(id) {
    var _dateEl = document.getElementById(id);
    if (_dateEl) { _dateEl.style.outline = '2px solid var(--danger)'; _dateEl.focus(); }
  }
  // 날짜 없이 시간만 적었으면 그대로 저장하면 시간이 말없이 사라진다 → 날짜 칸을 알려 준다
  var _noDate = _allDay ? null
              : !_startDt.dateStr && (document.getElementById('rp-start-dt-tm') || {}).value ? 'rp-start-dt'
              : !_dueDt.dateStr && (document.getElementById('rp-due-dt-tm') || {}).value ? 'rp-due-dt' : null;
  if (_noDate) { _markDate(_noDate); return; }

  var dueDate   = _dueDt.dateStr   || '';
  var startDate = _startDt.dateStr || '';
  var notesVal  = (document.getElementById('rp-notes')      || {}).value  || '';
  var dueTime   = _allDay ? null : _dueDt.timeStr;
  var startTime = _allDay ? null : _startDt.timeStr;
  var upstreamDepts = rpState.upstreamDepts.slice();
  var upstreamDeptVal = upstreamDepts.join(', ');

  var dueDateTime = null, hasTime = false;
  if (dueDate) { dueDateTime = dueTime ? dueDate+'T'+dueTime+':00' : dueDate+'T09:00:00'; hasTime = !!dueTime; }

  var reminderDate = (document.getElementById('rp-reminder-date') || {}).value || '';
  var reminderVal = reminderDate ? reminderDate+'T09:00:00' : null;

  function applyCompletePrefix(baseName, completed, existingText) {
    // 이름칸에 이미 들어있는 [YYMMDD] 완료일(사용자가 직접 수정 가능)을 최우선 처리
    var bm = baseName.match(/^(\[\d{6}\] )/);
    var pure = bm ? baseName.slice(bm[1].length) : baseName;
    if (!completed) return pure;                 // 미완료: 접두사 제거
    if (bm) return bm[1] + pure;                 // 사용자가 입력/수정한 완료일 유지
    var m = existingText && existingText.match(/^(\[\d{6}\] )/);
    if (m) return m[1] + pure;                   // 기존 완료일 유지
    var now = new Date();
    var yy = String(now.getFullYear()).slice(2);
    var mm = String(now.getMonth()+1).padStart(2,'0');
    var dd = String(now.getDate()).padStart(2,'0');
    return '[' + yy + mm + dd + '] ' + pure;
  }

  var savedTask = null;
  if (rpState.taskId) {
    var task = tasks.find(function(t){ return t.id === rpState.taskId; });
    if (task) {
      var _rpNow = JSON.parse(JSON.stringify(task));   // 패널을 연 사이 다른 기기 변경이 반영된 지금 값
      task.text        = applyCompletePrefix(name, rpState.completed, task.text);
      task.completed   = rpState.completed;
      task.starred     = rpState.starred;
      task.status      = rpState.status;
      task.startDate    = startDate ? (startTime ? startDate+'T'+startTime+':00' : startDate+'T09:00:00') : null;
      task.startHasTime = !!(startDate && startTime);
      task.dueDateTime = dueDateTime;
      task.hasTime     = hasTime;
      task.notes       = notesVal;
      task.steps       = rpState.steps;
      task.assignees   = rpState.assignees.slice();
      task.upstreamDepts = upstreamDepts;
      task.upstreamDept = upstreamDeptVal;
      task.reminder    = reminderVal;
      task.repeat      = rpState.repeat || null;
      task.prevTaskIds = rpState.prevTaskIds.slice();
      task.nextTaskIds = rpState.nextTaskIds.slice();
      // 드롭다운을 건드렸을 때만 연결을 쓴다 — Project 를 고르면 Section 칸도 같이 맞춘다
      if (rpState.linkTouched) mdtLinkApply(task, rpState.mdtLink);
      // 장소 칸이 없어졌으므로 task.location 은 건드리지 않는다 (지우면 예전 값이 말없이 사라진다)
      if (rpState.calBar) task.calBar = true; else delete task.calBar;
      // 폼 전체를 그대로 쓰면 패널을 연 사이 다른 기기가 고친 칸이 되돌아간다 — 내가 손댄 칸만 반영한다
      if (rpState.orig && typeof fsMerge3 === 'function') {
        var _rpMerged = fsMerge3(rpState.orig, JSON.parse(JSON.stringify(task)), _rpNow);
        Object.keys(task).forEach(function(k){ delete task[k]; });
        Object.assign(task, _rpMerged);
      }
      savedTask = task;
    }
  } else {
    var newTask = newTaskDoc({
      text: applyCompletePrefix(name, rpState.completed, ''),
      completed: rpState.completed, starred: rpState.starred,
      dueDateTime: dueDateTime, hasTime: hasTime,
      startDate: startDate ? (startTime ? startDate+'T'+startTime+':00' : startDate+'T09:00:00') : null,
      startHasTime: !!(startDate && startTime),
      status: rpState.status, notes: notesVal,
      steps: rpState.steps, reminder: reminderVal, assignees: rpState.assignees.slice(),
      repeat: rpState.repeat || null,
      upstreamDepts: upstreamDepts,
      upstreamDept: upstreamDeptVal,
      mdtAction: mdtLinkParts(rpState.mdtLink).mdtAction,
      mdtGoal: mdtLinkParts(rpState.mdtLink).mdtGoal,
      prevTaskIds: rpState.prevTaskIds.slice(), nextTaskIds: rpState.nextTaskIds.slice(),
      calBar: rpState.calBar,
    });
    tasks.push(newTask);
    savedTask = newTask;
  }

  // 연계 TASK 양방향 정합성 동기화
  if (savedTask) {
    var myId = savedTask.id;
    tasks.forEach(function(o){
      if (o.id === myId) return;
      o.prevTaskIds = Array.isArray(o.prevTaskIds) ? o.prevTaskIds : [];
      o.nextTaskIds = Array.isArray(o.nextTaskIds) ? o.nextTaskIds : [];
      if (savedTask.prevTaskIds.indexOf(o.id) !== -1) { if (o.nextTaskIds.indexOf(myId) === -1) o.nextTaskIds.push(myId); }
      else { o.nextTaskIds = o.nextTaskIds.filter(function(x){ return x !== myId; }); }
      if (savedTask.nextTaskIds.indexOf(o.id) !== -1) { if (o.prevTaskIds.indexOf(myId) === -1) o.prevTaskIds.push(myId); }
      else { o.prevTaskIds = o.prevTaskIds.filter(function(x){ return x !== myId; }); }
    });
    if (savedTask.reminder) scheduleReminder(savedTask);
    saveTasks();
  }

  rpState.dirty = false; rpState.taskId = null; detailTaskId = null;
  var panel = document.getElementById('right-panel');
  if (panel) panel.classList.remove('open');

  var _fnName = MENU_RENDERERS[currentMenu];
  if (_fnName && typeof window[_fnName] === 'function') window[_fnName]();
  updateCategoryCounts();
}

function rpEsc(text) { var d = document.createElement('div'); d.textContent = text||''; return d.innerHTML; }

// ============================================
//  🧭 사이드바 내비게이션
// ============================================

var currentMenu = 'home';

var _SVG = {
  // Board = 원형 순환 아이콘, Habit Tracker = 체크 아이콘 (두 메뉴의 아이콘을 서로 맞바꿈)
  todo:      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" fill="currentColor"><path d="M480-160q-134 0-227-93t-93-227q0-134 93-227t227-93q69 0 132 28.5T720-690v-110h80v280H520v-80h168q-32-56-87.5-88T480-720q-100 0-170 70t-70 170q0 100 70 170t170 70q77 0 139-44t87-116h84q-28 106-114 173t-196 67Z"/></svg>',
  // Home = 집 (2026-12-15 사용자 요청 — 해는 Day 로 갔다)
  home:      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11.2 12 3.6l9 7.6"/><path d="M5.4 9.4V20.2h13.2V9.4"/><path d="M9.7 20.2v-6h4.6v6"/></svg>',
  // Day = 해 (2026-12-15 사용자 요청 — 12/11 에 Home(그때 Today)에 쓰던 그 그림): 속을 채운 원 + 햇살 여덟 줄
  // 2026-12-19 사용자 요청: Web(id cloud) 은 다시 거미줄, 새 Day 페이지가 해
  cloud:     '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1.5V22.5M1.5 12H22.5M4.58 4.58 19.42 19.42M19.42 4.58 4.58 19.42"/><path d="M12 5 16.95 7.05 19 12 16.95 16.95 12 19 7.05 16.95 5 12 7.05 7.05Z"/><path d="M12 8.2 14.69 9.31 15.8 12 14.69 14.69 12 15.8 9.31 14.69 8.2 12 9.31 9.31Z"/></svg>',
  day:       '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4.6" fill="currentColor" stroke="none"/><path d="M12 1.8v2.7M12 19.5v2.7M1.8 12h2.7M19.5 12h2.7M4.79 4.79 6.7 6.7M17.3 17.3l1.91 1.91M4.79 19.21 6.7 17.3M17.3 6.7l1.91-1.91"/></svg>',
  mvv:       '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5.8"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><path d="M14 10 L21.5 2.5"/><path d="M21.5 2.5 L17.6 3 M21.5 2.5 L21 6.4"/><path d="M12 12 L15.1 11 L13 8.9 Z" fill="currentColor" stroke="none"/></svg>',
  wheel:     '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" fill="currentColor"><path d="m233-80 54-122q-14-11-27-21.5T235-246q-8 3-15.5 4.5T203-240q-33 0-56.5-23.5T123-320q0-20 8.5-36.5T155-384q-8-23-11-46.5t-3-49.5q0-26 3-49.5t11-46.5q-15-11-23.5-27.5T123-640q0-33 23.5-56.5T203-720q9 0 16.5 1.5T235-714q33-36 75.5-60t90.5-36q5-30 27.5-50t52.5-20q30 0 52.5 20.5T561-810q48 12 90.5 35.5T727-716q8-3 15-4.5t15-1.5q33 0 56.5 23.5T837-642q0 20-8 35.5T807-580q8 24 11 49t3 51q0 26-3 50.5T807-382q14 11 22 26.5t8 35.5q0 33-23.5 56.5T757-240q-8 0-15-1.5t-15-4.5q-12 12-24.5 23.5T675-200l52 120h-74l-38-88q-14 6-27 10.5t-27 7.5q-5 29-27.5 49.5T481-80q-30 0-52.5-20T401-150q-15-3-28.5-7.5T345-168l-38 88h-74Zm76-174 62-140q-14-18-22-40t-8-46q0-57 41.5-98.5T481-620q57 0 98.5 41.5T621-480q0 24-8.5 47T589-392l62 138q9-8 17.5-14.5T685-284q-5-8-6.5-17.5T677-320q0-32 22-55t54-25q6-20 9-39.5t3-40.5q0-21-3-41.5t-9-40.5q-32-2-54-25t-22-55q0-9 2.5-17.5T685-676q-29-29-64-49t-74-31q-11 17-28 26.5t-38 9.5q-21 0-38-9.5T415-756q-41 11-76 31.5T275-674q3 8 5.5 16.5T283-640q0 32-21 54.5T209-560q-6 20-9 39.5t-3 40.5q0 21 3 40.5t9 39.5q32 2 53 25t21 55q0 9-1.5 17.5T275-286q8 9 16.5 16.5T309-254Zm60 34q11 5 22.5 9t23.5 7q11-17 28-26.5t38-9.5q21 0 38 9.5t28 26.5q12-3 22.5-7t21.5-9l-58-130q-12 5-25 7.5t-27 2.5q-15 0-28.5-3t-25.5-9l-58 132Zm112-200q24 0 42-17t18-43q0-24-18-42t-42-18q-26 0-43 18t-17 42q0 26 17 43t43 17Zm0-60Z"/></svg>',
  mandalart: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" fill="currentColor"><path d="M183.5-183.5Q160-207 160-240t23.5-56.5Q207-320 240-320t56.5 23.5Q320-273 320-240t-23.5 56.5Q273-160 240-160t-56.5-23.5Zm240 0Q400-207 400-240t23.5-56.5Q447-320 480-320t56.5 23.5Q560-273 560-240t-23.5 56.5Q513-160 480-160t-56.5-23.5Zm240 0Q640-207 640-240t23.5-56.5Q687-320 720-320t56.5 23.5Q800-273 800-240t-23.5 56.5Q753-160 720-160t-56.5-23.5Zm-480-240Q160-447 160-480t23.5-56.5Q207-560 240-560t56.5 23.5Q320-513 320-480t-23.5 56.5Q273-400 240-400t-56.5-23.5Zm240 0Q400-447 400-480t23.5-56.5Q447-560 480-560t56.5 23.5Q560-513 560-480t-23.5 56.5Q513-400 480-400t-56.5-23.5Zm240 0Q640-447 640-480t23.5-56.5Q687-560 720-560t56.5 23.5Q800-513 800-480t-23.5 56.5Q753-400 720-400t-56.5-23.5Zm-480-240Q160-687 160-720t23.5-56.5Q207-800 240-800t56.5 23.5Q320-753 320-720t-23.5 56.5Q273-640 240-640t-56.5-23.5Zm240 0Q400-687 400-720t23.5-56.5Q447-800 480-800t56.5 23.5Q560-753 560-720t-23.5 56.5Q513-640 480-640t-56.5-23.5Zm240 0Q640-687 640-720t23.5-56.5Q687-800 720-800t56.5 23.5Q800-753 800-720t-23.5 56.5Q753-640 720-640t-56.5-23.5Z"/></svg>',
  project:   '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" fill="currentColor"><path d="M240-280h240v-80H240v80Zm120-160h240v-80H360v80Zm120-160h240v-80H480v80ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm0-560v560-560Z"/></svg>',
  wbs:       '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor"><path d="M176,152h32a16,16,0,0,0,16-16V104a16,16,0,0,0-16-16H176a16,16,0,0,0-16,16v8H88V80h8a16,16,0,0,0,16-16V32A16,16,0,0,0,96,16H64A16,16,0,0,0,48,32V64A16,16,0,0,0,64,80h8V192a24,24,0,0,0,24,24h64v8a16,16,0,0,0,16,16h32a16,16,0,0,0,16-16V192a16,16,0,0,0-16-16H176a16,16,0,0,0-16,16v8H96a8,8,0,0,1-8-8V128h72v8A16,16,0,0,0,176,152ZM64,32H96V64H64ZM176,192h32v32H176Zm0-88h32v32H176Z"/></svg>',
  journal:   '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" fill="currentColor"><path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm80-80h240v-80H280v80Zm0-160h400v-80H280v80Zm0-160h400v-80H280v80Z"/></svg>',
  calendar:  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" fill="currentColor"><path d="M200-80q-33 0-56.5-23.5T120-160v-560q0-33 23.5-56.5T200-800h40v-80h80v80h320v-80h80v80h40q33 0 56.5 23.5T840-720v560q0 33-23.5 56.5T760-80H200Zm0-80h560v-400H200v400Zm0-480h560v-80H200v80Zm0 0v-80 80Zm280 240q-17 0-28.5-11.5T440-440q0-17 11.5-28.5T480-480q17 0 28.5 11.5T520-440q0 17-11.5 28.5T480-400Zm-160 0q-17 0-28.5-11.5T280-440q0-17 11.5-28.5T320-480q17 0 28.5 11.5T360-440q0 17-11.5 28.5T320-400Zm320 0q-17 0-28.5-11.5T600-440q0-17 11.5-28.5T640-480q17 0 28.5 11.5T680-440q0 17-11.5 28.5T640-400ZM480-240q-17 0-28.5-11.5T440-280q0-17 11.5-28.5T480-320q17 0 28.5 11.5T520-280q0 17-11.5 28.5T480-240Zm-160 0q-17 0-28.5-11.5T280-280q0-17 11.5-28.5T320-320q17 0 28.5 11.5T360-280q0 17-11.5 28.5T320-240Zm320 0q-17 0-28.5-11.5T600-280q0-17 11.5-28.5T640-320q17 0 28.5 11.5T680-280q0 17-11.5 28.5T640-240Z"/></svg>',
  habit:     '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9.5 18 20 6"/></svg>',
  // Recap = 히트맵 (2026-11-30 사용자 요청) — 3×3 칸, 진하기가 다른 네모. 글자색(currentColor)의 투명도로만 칠해 테마 · 켜진 칸을 그대로 따른다
  // WEEK = 세로로 나뉜 판(일곱 칸 시간표). Gantt 는 예전 Gantt 메뉴 아이콘(project)을 쓴다
  week:      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M9 4.5v15M15 4.5v15"/></svg>',
  recap:     '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><rect x="2.5" y="2.5" width="5.4" height="5.4" rx="1.3" fill-opacity=".3"/><rect x="9.3" y="2.5" width="5.4" height="5.4" rx="1.3" fill-opacity=".65"/><rect x="16.1" y="2.5" width="5.4" height="5.4" rx="1.3"/><rect x="2.5" y="9.3" width="5.4" height="5.4" rx="1.3" fill-opacity=".65"/><rect x="9.3" y="9.3" width="5.4" height="5.4" rx="1.3"/><rect x="16.1" y="9.3" width="5.4" height="5.4" rx="1.3" fill-opacity=".3"/><rect x="2.5" y="16.1" width="5.4" height="5.4" rx="1.3"/><rect x="9.3" y="16.1" width="5.4" height="5.4" rx="1.3" fill-opacity=".3"/><rect x="16.1" y="16.1" width="5.4" height="5.4" rx="1.3" fill-opacity=".65"/></svg>',
};

// 2026-11-10 사용자 요청: Home · Calendar · MVV · LW · M · Web · HT 순서.
//  Board 는 메뉴에서 뺐고(todo.js 는 다른 화면이 쓰는 공용 함수 때문에 그대로 로드한다),
//  Gantt 는 Calendar 안의 보기 탭이 되었다(calpage.js CAL_VIEWS 'gantt').
//  사용자가 순서를 말하지 않은 WD · WBS 는 맨 뒤에 둔다.
// 2026-11-11 사용자 요청: Calendar 를 구분선 바로 밑으로 — 구분선이 Home 과 Calendar 사이로 왔다.
//  순서 자체(Home · Calendar · MVV …)는 그대로라 저장된 순서와 폰 하단 탭은 바뀌지 않는다.
// 2026-11-27 사용자 요청: Recap 을 새로 만들고(recap.js) Work Diary 를 없앴다 — 시간표는 Calendar 주 보기로,
//  Weekly Tracker 는 Recap 위젯으로 갔다. 옛 id 'journal' 은 navToMenu 가 Recap 으로 바꿔 연다.
// 2026-12-11 사용자 요청: Calendar 의 주 · 월 · Gantt 를 페이지 셋으로 나눴다 — WEEK · CALENDAR · Gantt (그리는 것은 모두 calpage.js).
//  Home 은 이름만 'Today' 가 되었다(id 는 'home' 그대로 — 저장 키 · 바로가기가 쓴다).
//  여기 순서는 폰 기본 순서이기도 하다. WEEK · Gantt 를 맨 뒤에 두어 폰 하단 탭 네 개가 그대로다(폰에서는 '전체' 에서 연다).
var MENUS = [
  { id:'home',      icon:_SVG.home,      label:'Home',         short:'Home' },
  { id:'recap',     icon:_SVG.recap,     label:'Recap',        short:'Recap' },
  { divider:true },
  // 2026-12-14 사용자 요청: 이름을 영어 한 가지로 (CALENDAR · WEEK 대문자, LW · M · HT 약자 → 이름)
  { id:'calendar',  icon:_SVG.calendar,  label:'Month',        short:'Month' },
  { id:'mvv',       icon:_SVG.mvv,       label:'MVV',          short:'MVV'  },
  { id:'wheel',     icon:_SVG.wheel,     label:'Life Wheel',   short:'Wheel' },
  { id:'mandalart', icon:_SVG.mandalart, label:'Mandalart',    short:'Mandalart' },
  { id:'cloud',     icon:_SVG.cloud,     label:'Web',          short:'Web'  },
  { id:'habit',     icon:_SVG.habit,     label:'Habits',       short:'Habits' },
  { id:'wbs',       icon:_SVG.wbs,       label:'WBS',          short:'WBS'  },
  { id:'week',      icon:_SVG.week,      label:'Week',         short:'Week' },
  { id:'gantt',     icon:_SVG.project,   label:'Timeline',     short:'Timeline'},
  // 2026-12-19 사용자 요청: 새 Day 페이지(daypage.js — 그 날 목록 + 네 칸). 폰은 맨 뒤라 More 에서 연다
  { id:'day',       icon:_SVG.day,       label:'Day',          short:'Day'  },
];

// 사이드바 구분선 위치 — 구분선 위 묶음(MENUS 의 divider 앞: Home · Calendar) 중
// 표시 중인 개수만큼 위에서 센 자리 다음에 넣는다. 폰은 Home 을 숨기므로 Calendar 다음이 된다.
var MENU_DIVIDER_AT = MENUS.findIndex(function(m) { return m.divider; });
var MENU_HEAD_IDS = MENUS.slice(0, MENU_DIVIDER_AT).map(function(m) { return m.id; });

// PC 주메뉴 묶음 (2026-11-26 사용자 요청 — Gmail 형 레이아웃).
//  Home 은 맨 위에 따로, 그 아래 Life Log · Task Log 두 묶음. 묶음 안의 순서도 사용자가 정한 대로다.
//  폰은 묶지 않는다 — 하단 탭 4개가 MENUS 순서를 따르므로, 여기를 폰에 걸면 탭이 바뀐다.
// 2026-11-27 사용자 요청: 묶음(Life Log · Task Log)을 없앴다 — 이름 없는 한 묶음이라 설정 › 메뉴에서 어디로든 옮길 수 있다.
//  PC 기본 순서는 예전 묶음 순서 그대로(+ Recap 은 Home 다음).
var MENU_GROUPS = [
  // 2026-12-14 사용자 요청: Day(Web) · Week · Month(Calendar) · Timeline(Gantt) · WBS
  // 2026-12-19 사용자 요청: Day(새) · Week · Month · Timeline · Web · WBS
  { id: 'all', label: '', ids: ['home', 'recap', 'mvv', 'wheel', 'mandalart', 'habit', 'day', 'week', 'calendar', 'gantt', 'cloud', 'wbs'] },
];
function menuGroupOf(id) {
  for (var i = 0; i < MENU_GROUPS.length; i++) if (MENU_GROUPS[i].ids.indexOf(id) >= 0) return i;
  return MENU_GROUPS.length;   // 묶음에 없는(새로 생긴) 메뉴는 맨 뒤
}

var MENU_TITLES = {
  // 2026-12-14 사용자 요청: Today → Home, Web → Day, Calendar → Month, Gantt → Timeline (id 는 그대로)
  // 2026-12-19: Web 이름을 되돌리고 새 Day 페이지
  home:'Home', cloud:'Web', day:'Day', mvv:'Mission Vision Value',
  wheel:'Life Wheel', mandalart:'Mandalart', week:'Week', calendar:'Month', gantt:'Timeline',
  wbs:'Work Breakdown Structure', journal:'Work Diary',
  habit:'Habits', recap:'Recap', search:'Search results',
};

var MENU_EMOJI = {
  home:'☀️', cloud:'☁️', day:'📋', mvv:'🎯', week:'🗓', calendar:'📅', gantt:'📊',
  wheel:'🎡', mandalart:'🔮',
  wbs:'🌳', journal:'📓', habit:'🌱', recap:'🟩',
};

// ============================================
//  👁 메뉴 표시 여부 — 데스크탑 / 모바일 프로파일 분리
//  --------------------------------------------
//  같은 계정이라도 큰 화면과 폰에서 쓰는 메뉴가 다르다. 그래서 표시 여부를
//  두 벌(desktop · mobile)로 나눠 저장하고, 접속한 화면 폭으로 어느 쪽을
//  쓸지 고른다. 화면 폭만 보므로 데스크탑에 설치한 PWA도 데스크탑과 같다.
// ============================================
var MENU_VIS_KEY = { desktop: 'app-menu-visible-desktop', mobile: 'app-menu-visible-mobile' };

// 기본값 — 저장된 값이 없을 때 쓰인다.
//  · 데스크탑: 전부 표시
//  · 모바일  : Web · Calendar · Habit Tracker · Mandalart · WBS 만 표시
var MENU_VIS_DEFAULTS = {
  desktop: { home:true,  recap:true,  cloud:true, day:true, week:true, calendar:true, gantt:true, mvv:true,  wheel:true,  mandalart:true, habit:true, wbs:true },
  mobile:  { home:false, recap:false, cloud:true, day:true, week:true, calendar:true, gantt:true, mvv:false, wheel:false, mandalart:true, habit:true, wbs:true },
};

// mobile-ui.js 와 같은 기준(768px)을 쓴다 — 두 곳이 어긋나면 폰에서
// 메뉴는 데스크탑용인데 화면 보정만 모바일용으로 도는 상태가 된다.
function appIsMobileLayout() {
  try { if (window.matchMedia) return window.matchMedia('(max-width: 768px)').matches; } catch (e) {}
  return window.innerWidth <= 768;
}
function appMenuProfile() { return appIsMobileLayout() ? 'mobile' : 'desktop'; }

function getMenuVis(profile) {
  profile = (profile === 'mobile') ? 'mobile' : 'desktop';
  var def = MENU_VIS_DEFAULTS[profile], out = {};
  Object.keys(def).forEach(function(k) { out[k] = def[k]; });
  try {
    var raw = localStorage.getItem(MENU_VIS_KEY[profile]);
    if (raw) {
      var saved = JSON.parse(raw);
      Object.keys(out).forEach(function(k) { if (typeof saved[k] === 'boolean') out[k] = saved[k]; });
    }
  } catch (e) {}
  return out;
}

function setMenuVis(profile, id, on) {
  profile = (profile === 'mobile') ? 'mobile' : 'desktop';
  var vis = getMenuVis(profile);
  vis[id] = !!on;
  // 전부 끄면 갈 곳이 없어진다 — 마지막 하나는 남긴다
  if (!Object.keys(vis).some(function(k) { return vis[k]; })) return false;
  try { localStorage.setItem(MENU_VIS_KEY[profile], JSON.stringify(vis)); } catch (e) {}
  if (profile === appMenuProfile()) {
    initSidebar();
    if (!isMenuVisible(currentMenu)) navToMenu(appDefaultMenu());
  }
  return true;
}

// 기본값에 없는(새로 추가된) 메뉴는 표시로 본다
function isMenuVisible(id) { return getMenuVis(appMenuProfile())[id] !== false; }

// ============================================
//  ↕ 메뉴 순서 — 표시 여부와 같은 프로파일(desktop/mobile) 단위로 저장
//  --------------------------------------------
//  설정 > 메뉴에서 드래그로 바꾼 순서를 담는다. 저장된 값이 없으면 MENUS
//  선언 순서를 그대로 쓴다. 나중에 메뉴가 추가돼도(저장된 순서에 없는 id)
//  빠지지 않도록, 저장된 순서 뒤에 기본 순서 기준으로 이어 붙인다.
// ============================================
// v2 (2026-11-10): 사용자가 정한 새 기본 순서를 모든 기기에 한 번 적용하려고 키를 올렸다.
//  옛 키(app-menu-order-desktop · -mobile)는 bootApp 이 지운다.
// v3 (2026-11-26, PC 만): Life Log · Task Log 묶음과 그 안의 순서를 모든 PC 에 한 번 적용하려고 올렸다.
//  폰은 v2 그대로 — 하단 탭이 바뀌지 않게. 옛 PC 키(v2-desktop)는 bootApp 이 지운다.
var MENU_ORDER_KEY = { desktop: 'app-menu-order-v3-desktop', mobile: 'app-menu-order-v2-mobile' };

// 기본 순서 (구분선 제외). PC 는 묶음 순서, 폰은 MENUS 선언 순서.
function defaultMenuIds(profile) {
  var ids = MENUS.filter(function(m) { return !m.divider; }).map(function(m) { return m.id; });
  if (profile !== 'desktop') return ids;
  var out = [];
  MENU_GROUPS.forEach(function(g) { g.ids.forEach(function(id) { if (ids.indexOf(id) >= 0) out.push(id); }); });
  ids.forEach(function(id) { if (out.indexOf(id) < 0) out.push(id); });
  return out;
}

function getMenuOrder(profile) {
  profile = (profile === 'mobile') ? 'mobile' : 'desktop';
  var out = getMenuOrderRaw(profile);
  // PC 는 묶음이 섞이지 않게 묶음 순서로 다시 줄 세운다(묶음 안의 순서는 저장된 대로)
  if (profile === 'desktop') {
    out = out.map(function(id, i) { return { id: id, g: menuGroupOf(id), i: i }; })
      .sort(function(a, b) { return (a.g - b.g) || (a.i - b.i); })
      .map(function(x) { return x.id; });
  }
  return out;
}

function getMenuOrderRaw(profile) {
  var base = defaultMenuIds(profile), out = [];
  try {
    var raw = localStorage.getItem(MENU_ORDER_KEY[profile]);
    if (raw) {
      var saved = JSON.parse(raw);
      if (Array.isArray(saved)) {
        saved.forEach(function(id) {
          if (base.indexOf(id) >= 0 && out.indexOf(id) < 0) out.push(id);
        });
      }
    }
  } catch (e) {}
  // 저장된 순서에 없던 메뉴는 기본 순서에서 바로 앞에 있는 메뉴 뒤에 끼운다(2026-11-27 Recap — 예전엔 맨 뒤에 붙였다)
  base.forEach(function(id, bi) {
    if (out.indexOf(id) >= 0) return;
    // PC 의 WEEK 는 CALENDAR 바로 앞 — 사용자가 CALENDAR 를 옮겨 두었어도 셋이 나란히 있게 (2026-12-11)
    if (id === 'week' && profile === 'desktop' && out.indexOf('calendar') >= 0) { out.splice(out.indexOf('calendar'), 0, id); return; }
    var at = 0;
    for (var k = bi - 1; k >= 0; k--) { var p = out.indexOf(base[k]); if (p >= 0) { at = p + 1; break; } }
    out.splice(at, 0, id);
  });
  // 2026-12-14 사용자 요청 — PC 의 Day · Week · Month · Timeline · WBS 순서를 저장된 순서에도 한 번 맞춘다(그 다섯이 있던 자리에 이 순서로)
  if (profile === 'desktop') {
    try {
      if (!localStorage.getItem('app-menu-order-1214')) {
        var want = ['cloud', 'week', 'calendar', 'gantt', 'wbs'];
        var slots = [], have = want.filter(function(id) { return out.indexOf(id) >= 0; });
        out.forEach(function(id, i) { if (want.indexOf(id) >= 0) slots.push(i); });
        slots.forEach(function(s, k) { out[s] = have[k]; });
        localStorage.setItem('app-menu-order-1214', '1');
        if (localStorage.getItem(MENU_ORDER_KEY.desktop)) localStorage.setItem(MENU_ORDER_KEY.desktop, JSON.stringify(out));
      }
    } catch (e) {}
  }
  // 2026-12-19 사용자 요청 — 새 Day 를 Week 앞에, Web 을 WBS 바로 위로. 위 1214 와 같은 방식으로 한 번만
  if (profile === 'desktop') {
    try {
      if (!localStorage.getItem('app-menu-order-1219')) {
        var want2 = ['day', 'week', 'calendar', 'gantt', 'cloud', 'wbs'];
        var slots2 = [], have2 = want2.filter(function(id) { return out.indexOf(id) >= 0; });
        out.forEach(function(id, i) { if (want2.indexOf(id) >= 0) slots2.push(i); });
        slots2.forEach(function(s, k) { out[s] = have2[k]; });
        localStorage.setItem('app-menu-order-1219', '1');
        if (localStorage.getItem(MENU_ORDER_KEY.desktop)) localStorage.setItem(MENU_ORDER_KEY.desktop, JSON.stringify(out));
      }
    } catch (e) {}
  }
  return out;
}

function setMenuOrder(profile, ids) {
  profile = (profile === 'mobile') ? 'mobile' : 'desktop';
  try { localStorage.setItem(MENU_ORDER_KEY[profile], JSON.stringify(ids)); } catch (e) {}
  if (profile === appMenuProfile()) initSidebar();
}

// 순서를 적용한 메뉴 객체 목록 (구분선 제외)
function orderedMenus(profile) {
  return getMenuOrder(profile).map(function(id) {
    return MENUS.find(function(m) { return !m.divider && m.id === id; });
  }).filter(Boolean);
}

// 한 칸 옮기기 — fromId 를 toId 자리의 앞/뒤로 이동
function moveMenuOrder(profile, fromId, toId, after) {
  var arr = getMenuOrder(profile);
  var fi = arr.indexOf(fromId);
  if (fi < 0 || fromId === toId) return false;
  // PC 는 묶음 안에서만 옮긴다 (Life Log 메뉴를 Task Log 로 옮길 수 없다)
  if (profile === 'desktop' && menuGroupOf(fromId) !== menuGroupOf(toId)) return false;
  arr.splice(fi, 1);
  var ti = arr.indexOf(toId);
  if (ti < 0) ti = arr.length; else if (after) ti += 1;
  arr.splice(ti, 0, fromId);
  setMenuOrder(profile, arr);
  return true;
}

// 표시 중인 메뉴 id 목록 (사이드바 순서)
function visibleMenuIds() {
  var vis = getMenuVis(appMenuProfile());
  return orderedMenus(appMenuProfile())
    .filter(function(m) { return vis[m.id] !== false; })
    .map(function(m) { return m.id; });
}

// 시작 화면 — Home 이 꺼져 있으면 표시 중인 첫 메뉴로
function appDefaultMenu() {
  var ids = visibleMenuIds();
  if (!ids.length) return 'home';
  return ids.indexOf('home') >= 0 ? 'home' : ids[0];
}

// 📐 사이드바 고정(접힘) — 열고 닫는 기능 제거
function initSidebarCollapse() {
  var sb = document.getElementById('sidebar');
  if (!sb) return;
  sb.classList.add('collapsed');
  if (typeof updateDarkModeBtn === 'function') updateDarkModeBtn(); // 테마 스위치 초기 동기화
}

// PC 위쪽 메뉴에 쓰는 짧은 이름 (사용자가 적은 이름 그대로). 전체 이름은 title 로 남긴다.
//  (2026-11-27 왼쪽 레일을 없애고 메뉴를 위쪽 막대로 옮겼다 — layout.js tlMenuRender. 아래 레일 그리기는 숨은 사이드바용으로 남아 있다)
var RAIL_LABEL = {
  home:'Home', mvv:'MVV', wheel:'Life Wheel', mandalart:'Mandalart', habit:'Habits',
  week:'Week', calendar:'Month', gantt:'Timeline', cloud:'Web', day:'Day', journal:'Work Diary', wbs:'WBS', recap:'Recap', search:'Search results',
};
function railMenuBtn(m) {
  var full = MENU_TITLES[m.id] || m.label;
  return '<button class="nav-item" id="nav-' + m.id + '" aria-label="' + full + '" onclick="navToMenu(\'' + m.id + '\')">'
    + '<span class="nav-item-icon">' + m.icon + '</span>'
    + '<span class="nav-item-label">' + (RAIL_LABEL[m.id] || full) + '</span>'
    + '</button>';
}

function initSidebar() {
  var nav = document.getElementById('sidebar-nav');
  if (!nav) return;
  // 설정 아이콘은 사이드바 맨 아래, 테마 스위치 위에 둔다 (2026-11-11 사용자 요청 — 예전엔 HOME 위 최상단)
  var settingsBtn = '<button class="nav-item" id="settings-nav-btn" title="Setting" onclick="openSettings()">'
    + '<span class="nav-item-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></span>'
    + '<span class="nav-item-label">Setting</span>'
    + '</button>';
  var settingsSlot = document.getElementById('sidebar-settings-slot');
  if (settingsSlot) settingsSlot.innerHTML = settingsBtn;
  // 순서(설정 > 메뉴에서 드래그로 변경) → 표시 여부 순으로 걸러 목록을 만든다
  var prof = appMenuProfile();
  var vis = getMenuVis(prof);
  var items = orderedMenus(prof).filter(function(m) { return vis[m.id] !== false; });

  // PC: Home · Life Log · Task Log 묶음 (2026-11-26). 레일은 평소 아이콘만, 마우스를 올리면
  //  펼쳐져 이름과 묶음 이름이 보인다(theme.css 'PC 레이아웃 — Gmail 형'). 이름은 짧게 쓴다.
  if (prof === 'desktop') {
    nav.innerHTML = MENU_GROUPS.map(function(g, gi) {
      var mine = items.filter(function(m) { return menuGroupOf(m.id) === gi; });
      if (!mine.length) return '';
      return '<div class="nav-group" data-group="' + g.id + '">'
        + (g.label ? '<div class="nav-group-head"><span>' + g.label + '</span></div>' : '')
        + mine.map(railMenuBtn).join('')
        + '</div>';
    }).join('')
      + (function() {   // 묶음에 없는(새로 생긴) 메뉴
        var rest = items.filter(function(m) { return menuGroupOf(m.id) >= MENU_GROUPS.length; });
        return rest.length ? '<div class="nav-group">' + rest.map(railMenuBtn).join('') + '</div>' : '';
      })();
  } else {
  // 구분선은 위에서 센 자리에 둔다(MENU_HEAD_IDS 참조).
  // 순서를 바꿔도 사이드바의 덩어리 나눔이 그대로 유지된다.
  var divAt = items.filter(function(m) { return MENU_HEAD_IDS.indexOf(m.id) >= 0; }).length;
  if (divAt > 0 && items.length > divAt) items.splice(divAt, 0, { divider:true });

  nav.innerHTML = (settingsSlot ? '' : settingsBtn + '<div class="nav-divider"></div>') + items.map(function(m) {
    if (m.divider) return '<div class="nav-divider"></div>';
    var full = MENU_TITLES[m.id] || m.label;
    return '<button class="nav-item" id="nav-'+m.id+'" title="'+full+'" onclick="navToMenu(\''+m.id+'\')">'
      + '<span class="nav-item-icon">'+m.icon+'</span>'
      + '<span class="nav-item-label">'+full+'</span>'
      + '</button>';
  }).join('');
  }
  var act = document.getElementById('nav-'+currentMenu);
  if (act) act.classList.add('active');
  renderTabbar();
  if (typeof tlMenuRender === 'function') tlMenuRender();   // PC 위쪽 메뉴 (같은 순서 · 표시)
}

// ============================================
//  📱 하단 탭 (폰 전용, 2026-11-11)
//  --------------------------------------------
//  표시 중인 메뉴의 앞 네 개 + '전체'. 순서·표시 여부는 설정 > 메뉴(모바일)를 그대로 따른다.
//  '전체'는 예전 서랍(.sidebar)을 연다 — 나머지 메뉴 · Setting · 테마 전환이 거기 있다.
//  PC 에서는 CSS 가 감춘다(theme.css). 지금 메뉴가 탭에 없으면 '전체'가 켜진다.
// ============================================
var TABBAR_MAX = 4;
var TABBAR_LABEL = {
  home:'Home', week:'Week', calendar:'Month', gantt:'Timeline', mvv:'MVV', wheel:'Life Wheel',
  mandalart:'Mandalart', cloud:'Web', day:'Day', habit:'Habits', journal:'Diary', wbs:'WBS', recap:'Recap',
};
var TABBAR_ALL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';

function renderTabbar() {
  var bar = document.getElementById('tl-tabbar');
  if (!bar) return;
  var tabs = visibleMenuIds().slice(0, TABBAR_MAX);
  var inTabs = tabs.indexOf(currentMenu) >= 0;
  bar.innerHTML = tabs.map(function(id) {
    var m = MENUS.find(function(x) { return x.id === id; });
    if (!m) return '';
    var on = id === currentMenu;
    return '<button type="button" class="tl-tab' + (on ? ' is-on' : '') + '"' + (on ? ' aria-current="page"' : '')
      + ' onclick="navToMenu(\'' + id + '\')">'
      + '<span class="tl-tab-ico">' + m.icon + '</span>'
      + '<span class="tl-tab-lbl">' + (TABBAR_LABEL[id] || m.label) + '</span></button>';
  }).join('')
    + '<button type="button" class="tl-tab' + (inTabs ? '' : ' is-on') + '" id="tl-tab-all" onclick="toggleSidebar()">'
    + '<span class="tl-tab-ico">' + TABBAR_ALL_ICON + '</span><span class="tl-tab-lbl">More</span></button>';
}

// 글자판이 올라와 있는 동안에는 하단 탭을 감춘다(body.tl-typing).
//  포커스만으로 판단하지 않는다 — 화면이 입력칸에 포커스를 미리 줘 두는 곳이 있어서,
//  글자판이 실제로 화면을 줄였을 때만 감춘다.
(function watchTyping() {
  var maxH = 0;
  function typingEl(el) {
    if (!el || !el.tagName) return false;
    if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
    if (el.tagName !== 'INPUT') return false;
    return ['checkbox','radio','button','range','submit','file','color'].indexOf((el.type || '').toLowerCase()) < 0;
  }
  function sync() {
    var vv = window.visualViewport;
    var h = vv ? vv.height : window.innerHeight;
    if (h > maxH) maxH = h;
    var on = typingEl(document.activeElement) && h < maxH - 140;
    if (document.body) document.body.classList.toggle('tl-typing', on);
  }
  document.addEventListener('focusin', sync);
  document.addEventListener('focusout', function() { setTimeout(sync, 80); });
  window.addEventListener('resize', sync);
  window.addEventListener('orientationchange', function() { maxH = 0; setTimeout(sync, 300); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', sync);
})();

// 화면 폭이 데스크탑 ↔ 모바일 경계를 넘으면 쓰는 프로파일이 바뀐다.
// 사이드바를 다시 그리고, 보고 있던 메뉴가 숨겨졌으면 갈 수 있는 곳으로 옮긴다.
//
// matchMedia 의 change 만으로는 놓치는 경우가 있어(개발자도구 기기 모드 등)
// resize 도 함께 듣는다. 프로파일이 실제로 바뀐 때만 다시 그리므로 중복은 없다.
(function watchMenuProfile() {
  var last = null;
  function sync() {
    if (!document.getElementById('sidebar-nav')) return;
    var now = appMenuProfile();
    if (now === last) return;
    last = now;
    initSidebar();
    if (!isMenuVisible(currentMenu)) navToMenu(appDefaultMenu());
  }
  if (window.matchMedia) {
    var mq = window.matchMedia('(max-width: 768px)');
    try { mq.addEventListener('change', sync); }
    catch (e) { if (mq.addListener) mq.addListener(sync); }
  }
  var t = null;
  window.addEventListener('resize', function() {
    if (t) clearTimeout(t);
    t = setTimeout(sync, 150);
  });
  // 부팅 직후의 프로파일을 기준값으로 잡아 둔다 (첫 resize 에서 헛돌지 않도록)
  window.addEventListener('load', function() { last = appMenuProfile(); });
})();

// 메뉴 id → 각 화면 렌더 함수 이름
var MENU_RENDERERS = {
  home:      'renderHomeView',
  week:      'renderWeekView',
  calendar:  'renderCalendarView',
  gantt:     'renderGanttPage',
  cloud:     'renderNotesView',
  day:       'renderDayView',      // daypage.js (2026-12-19)
  mvv:       'renderMVVPage',
  wheel:     'renderLifeWheelView',
  mandalart: 'renderMdtView',
  // 'project' = 예전 Gantt 메뉴. navToMenu 가 Gantt 페이지로 바꿔 연다.
  //  ?page=project 바로가기가 아직 이 id 로 올 수 있다(pwa.js 는 여기 있는지로 판단한다).
  project:   'renderGanttPage',
  wbs:       'renderWbsView',
  // 'journal' = 예전 Work Diary(2026-11-27 없앰). navToMenu 가 Recap 으로 바꿔 연다.
  journal:   'renderRecapView',
  recap:     'renderRecapView',
  habit:     'renderHabitView',
};

// 📱 모바일 사이드바 드로어 토글
function openSidebar() {
  document.querySelector('.app')?.classList.add('sidebar-open');
}
function closeSidebar() {
  document.querySelector('.app')?.classList.remove('sidebar-open');
}
function toggleSidebar() {
  document.querySelector('.app')?.classList.toggle('sidebar-open');
}
// ESC로 드로어 닫기
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') closeSidebar();
});

// 🧭 화면 전환 엔진
function navToMenu(id) {
  if (!id) return;
  // 예전 Gantt 메뉴의 id → Gantt 페이지 (2026-11-10 ~ 12-11 에는 Calendar 의 탭이었다)
  if (id === 'project') id = 'gantt';
  // 예전 Work Diary → Recap (2026-11-27 — 회고는 Recap 의 Weekly Tracker 에서 쓴다, 시간표는 WEEK)
  if (id === 'journal') id = 'recap';
  currentMenu = id;

  // PC 위쪽 메뉴의 켜진 칸 (layout.js, 2026-11-27 — 예전 열린 메뉴 탭 자리)
  if (typeof tlMenuOnNav === 'function') tlMenuOnNav(id);
  // WBS 머리글 글자 필터 창 (wbs.js, 2026-11-27 — body 에 붙어 있어 화면이 바뀌어도 남는다)
  if (typeof wbsCfClose === 'function') wbsCfClose();

  // 📱 모바일: 메뉴 선택 시 드로어 자동 닫기
  closeSidebar();

  // 1) 사이드바 활성 표시
  var navButtons = document.querySelectorAll('#sidebar-nav .nav-item');
  for (var i = 0; i < navButtons.length; i++) navButtons[i].classList.remove('active');
  var activeBtn = document.getElementById('nav-' + id);
  if (activeBtn) activeBtn.classList.add('active');
  renderTabbar();

  // 2) 탑바 제목 / 날짜
  var titleEl = document.getElementById('topbar-title');
  if (titleEl) {
    var _icon = _SVG[id] || '';
    var _title = MENU_TITLES[id] || '';
    // 폰은 폭이 좁아 긴 이름(Mission Vision Values …)이 잘린다 — 하단 탭과 같은 짧은 이름 (2026-12-15)
    if (window.innerWidth <= 768 && typeof TABBAR_LABEL !== 'undefined' && TABBAR_LABEL[id]) _title = TABBAR_LABEL[id];
    titleEl.innerHTML = _title;   // 아이콘 제거, 텍스트만
  }
  var dateEl = document.getElementById('topbar-date');
  if (dateEl) {
    if (id === 'home') {
      var now = new Date();
      var days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
      dateEl.textContent = days[now.getDay()] + ', ' + ['January','February','March','April','May','June','July','August','September','October','November','December'][now.getMonth()] + ' ' + now.getDate() + ', ' + now.getFullYear();
    } else {
      dateEl.textContent = '';
      if (typeof appPeriodSyncLabel === 'function') appPeriodSyncLabel();
    }
  }

  // 3) '+Task' 버튼 제거 (Board 우측 상단 버튼 미표시)
  var newBtn = document.getElementById('new-task-btn');
  if (newBtn) newBtn.style.display = 'none';

  // 4) 우측 패널 닫기
  if (typeof closeRightPanel === 'function') closeRightPanel();

  // 4.5) 만다라트 연도 슬롯 초기화 (다른 메뉴로 이동 시 비움)
  var mdtYearSlot = document.getElementById('topbar-mdt-year-slot');
  if (mdtYearSlot) mdtYearSlot.innerHTML = '';
  var habitYearSlot = document.getElementById('topbar-habit-year-slot');
  if (habitYearSlot) habitYearSlot.innerHTML = '';
  var boardSlot0 = document.getElementById('topbar-board-slot');
  if (boardSlot0) boardSlot0.innerHTML = '';
  var jnlSlot0 = document.getElementById('topbar-journal-slot');
  if (jnlSlot0) jnlSlot0.innerHTML = '';
  // Home 위젯 배치 편집 — 다른 메뉴로 가면 끈다 (돌아오면 보기 모드로 시작)
  var homeSlot0 = document.getElementById('topbar-home-slot');
  if (homeSlot0) homeSlot0.innerHTML = '';
  if (typeof _hwEditOn !== 'undefined') _hwEditOn = false;

  // 5) 본문 렌더
  var fnName = MENU_RENDERERS[id];
  var content = document.getElementById('page-content');
  if (fnName && typeof window[fnName] === 'function') {
    window[fnName]();
  } else if (content) {
    content.innerHTML = '';
  }
}

// ============================================
//  🚀 앱 시작
// ============================================
function bootApp() {
  if (typeof initTheme === 'function') initTheme();
  if (typeof initSettings === 'function') initSettings();
  loadTasks();
  // Task 알림(alert.js)은 2026-11-10 사용자 요청으로 없앴다. 이 기기에 남은 울린 기록도 치운다.
  try { localStorage.removeItem('alert-fired'); } catch (e) {}
  // 메뉴 순서 키를 v2 로 올렸다(2026-11-10). 옛 순서는 다시 읽지 않으므로 치운다.
  try { localStorage.removeItem('app-menu-order-desktop'); localStorage.removeItem('app-menu-order-mobile'); } catch (e) {}
  // PC 메뉴 순서 키를 v3 로 올렸다(2026-11-26, Life Log · Task Log 묶음). 옛 PC 순서는 치운다.
  try { localStorage.removeItem('app-menu-order-v2-desktop'); } catch (e) {}
  // 달력의 마지막 보기(주 · 월 · Gantt)는 페이지가 나뉘며 쓰지 않는다 (2026-12-11)
  try { localStorage.removeItem('cal-view-desktop'); localStorage.removeItem('cal-view-mobile'); } catch (e) {}
  // (열린 메뉴 탭 app-open-tabs 는 2026-11-27 여섯 번째 손질에서 되살렸다 — 지우지 않는다)
  // 구글 캘린더 연동은 2026-11-11 사용자 결정으로 없앴다. 이 기기에 남은 캐시·설정을 치운다
  //  (구글 일정 캐시는 한 해에 약 56KB 라 저장소를 많이 먹었다).
  try {
    ['cal-gcal-cache-v1', 'cal-google-on', 'app-cal-sync', 'app-cal-provider', 'app-cal-direction', 'app-cal-items',
     'app-cal-per-direction', 'app-cal-task-target', 'app-cal-todo-target'].forEach(function (k) { localStorage.removeItem(k); });
  } catch (e) {}
  if (typeof appBootYearSync === 'function') appBootYearSync();
  initSidebar();
  initSidebarCollapse();
  navToMenu(appDefaultMenu());
  if (typeof renderSidebarCalendar === 'function') renderSidebarCalendar();
  if (typeof updateCategoryCounts === 'function') updateCategoryCounts();
  if (typeof scheduleAllReminders === 'function') scheduleAllReminders();
  if (typeof initAppNotifications === 'function') initAppNotifications();
  if (typeof updateBackupStatus === 'function') updateBackupStatus();
  if (typeof initAutoBackup === 'function') initAutoBackup();
}

document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') {
    if (typeof closeRightPanel === 'function') closeRightPanel();
  }
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}
