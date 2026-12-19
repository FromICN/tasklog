// ============================================================
//  📋 Day 페이지 (2026-12-19 사용자 요청)
//   왼쪽: 그 날의 Task · To Do — 예전 Calendar '목록' 보기 모양(날짜 띠 + 시각 │ 체크 │ 이름).
//         항목은 Home 의 Schedule 위젯과 같다(home.js collectDayItems — Week · Month 의 표시 · Section 필터를 따른다).
//   오른쪽: 네 칸 — Important · Less important · Later · Postpone.
//    · 왼쪽 줄을 칸에 끌어 넣는다. 칸 사이로 옮기고, 왼쪽 목록에 놓으면 칸에서 뺀다.
//    · 칸은 Task · To Do 의 dayBox 칸에 저장된다 — 바꿀 때까지 그 항목이 나오는 모든 날에 남는다(사용자 결정).
//      값: 'imp' · 'less' · 'later' · 'off'. 칸에서 빼면 칸을 지운다(delete).
//    · 칸의 To Do 를 누르면 Focus 가 시작된다(Home Focus 위젯과 같은 세션 — 끝내면 수행 시간이 남는다). Task 는 Task 창.
//   날짜는 Week · Month 와 같이 쓴다(calpage.js _cal.date).
//  쓰는 것: calpage.js(_cal · _calKey · _calEsc · _calMarkHtml · _calBarMark · calCreateOn) · home.js(collectDayItems ·
//          homeCalToggle · focus*) · layout.js(tlOpenStep · tlOpenTask) — 모두 이 파일보다 먼저 로드된다.
// ============================================================
var DAY_BOXES = [
  { id: 'imp',   name: 'Important' },
  { id: 'less',  name: 'Less important' },
  { id: 'later', name: 'Later' },
  { id: 'off',   name: 'Postpone' },
];
var DAY_DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var DAY_MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var _day = { tick: null, sig: '', drag: null };

function _dayEsc(s) { return (typeof _calEsc === 'function') ? _calEsc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function _dayBoxName(id) { var b = DAY_BOXES.find(function (x) { return x.id === id; }); return b ? b.name : ''; }
function _dayItemKey(it) { return it.kind === 'step' ? ('step:' + it.taskId + ':' + it.stepId) : ('task:' + it.taskId); }
// key → { t, s, obj } (obj = 칸을 적는 곳: To Do 면 그 To Do, Task 면 Task)
function _dayFind(key) {
  var p = String(key || '').split(':');
  var list = (typeof tasks !== 'undefined' && Array.isArray(tasks)) ? tasks : [];
  var t = list.find(function (x) { return String(x.id) === p[1]; });
  if (!t) return null;
  if (p[0] !== 'step') return { t: t, s: null, obj: t };
  var s = (t.steps || []).find(function (x) { return String(x.id) === p[2]; });
  return s ? { t: t, s: s, obj: s } : null;
}
function _dayTime(it) {
  if (it.anchor === 'bar' || !it.hasTime || !it.date) return 'All day';
  var hm = function (d) { return _calPad(d.getHours()) + ':' + _calPad(d.getMinutes()); };
  var t = hm(it.date);
  if (it.end && it.end > it.date && _calKey(it.end) === _calKey(it.date)) t += ' – ' + hm(it.end);
  return t;
}
function _dayMark(it) {
  return it.kind === 'step' ? _calMarkHtml('step', it.color, !!it.checked) : _calBarMark(it.color);
}

// ── 날짜 ──
function dayStep(n) { _cal.date = new Date(_cal.date.getFullYear(), _cal.date.getMonth(), _cal.date.getDate() + n); renderDayView(); }
function dayToday() { _cal.date = new Date(); renderDayView(); }
function dayNew() { if (typeof calCreateOn === 'function') calCreateOn(_calKey(_cal.date)); }

// ── 그리기 ──
function renderDayView() {
  var content = document.getElementById('page-content');
  if (!content || typeof _cal === 'undefined') return;
  // 다시 그려도(저장 · 동기화 · 체크) 보던 스크롤 자리를 지킨다
  var keep = null;
  if (content.querySelector('.dp-page')) {
    keep = { l: (content.querySelector('.dp-list-body') || {}).scrollTop || 0, b: {} };
    content.querySelectorAll('.dp-box').forEach(function (b) { var l = b.querySelector('.dp-box-list'); if (l) keep.b[b.dataset.box] = l.scrollTop; });
  }
  var d = _cal.date, key = _calKey(d), isToday = key === _calKey(new Date());
  var items = (typeof collectDayItems === 'function') ? collectDayItems(key) : [];
  var boxed = {};
  DAY_BOXES.forEach(function (b) { boxed[b.id] = []; });
  var rows = items.map(function (it) {
    var f = _dayFind(_dayItemKey(it));
    var box = f && f.obj.dayBox && boxed[f.obj.dayBox] ? f.obj.dayBox : '';
    if (box) boxed[box].push(it);
    return _dayRowHtml(it, box);
  }).join('');
  var title = DAY_DOW[d.getDay()] + ', ' + DAY_MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  content.innerHTML = '<div class="tlc-page dp-page" id="dp-page">'
    + '<div class="tlc-tools"><div class="tlc-group tlc-group-nav">'
    +   '<button type="button" class="tlc-btn tlc-create" onclick="dayNew()" aria-label="New task on this day"><span class="tlc-create-label">New</span></button>'
    +   '<button type="button" class="tlc-btn" onclick="dayToday()"' + (isToday ? ' disabled' : '') + '>Today</button>'
    +   '<button type="button" class="tlc-btn tlc-icon" onclick="dayStep(-1)" aria-label="Previous day">‹</button>'
    +   '<button type="button" class="tlc-btn tlc-icon" onclick="dayStep(1)" aria-label="Next day">›</button>'
    +   '<span class="tlc-title dp-title"><span class="dp-title-long">' + _dayEsc(title) + '</span>'
    +     '<span class="dp-title-short">' + DAY_DOW[d.getDay()].slice(0, 3) + ', ' + DAY_MON[d.getMonth()].slice(0, 3) + ' ' + d.getDate() + '</span></span>'
    + '</div></div>'
    + '<div class="dp-body">'
    +   '<section class="dp-list" data-box="" ondragover="dayDragOver(event)" ondragleave="dayDragLeave(event)" ondrop="dayDrop(event)" aria-label="Tasks and to-dos of the day">'
    +     '<div class="dp-list-head"><span>' + DAY_DOW[d.getDay()] + (isToday ? ' · Today' : '') + '</span><span>' + DAY_MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() + '</span></div>'
    +     '<div class="dp-list-body">' + rows + '</div>'
    +   '</section>'
    +   '<div class="dp-right">'
    +     '<div id="dp-focus-slot">' + _dayFocusHtml() + '</div>'
    +     '<div class="dp-grid">' + DAY_BOXES.map(function (b) { return _dayBoxHtml(b, boxed[b.id]); }).join('') + '</div>'
    +   '</div>'
    + '</div>'
    + '</div>';
  if (keep) {
    var lb = content.querySelector('.dp-list-body'); if (lb) lb.scrollTop = keep.l;
    content.querySelectorAll('.dp-box').forEach(function (b) { var l = b.querySelector('.dp-box-list'); if (l && keep.b[b.dataset.box]) l.scrollTop = keep.b[b.dataset.box]; });
  }
  _dayPaintFocus();
  _dayTickStart();
}
function _dayRowHtml(it, box) {
  var k = _dayItemKey(it);
  var sid = it.kind === 'step' ? ",'" + _dayEsc(String(it.stepId)) + "'" : '';
  return '<div class="dp-row' + (it.done ? ' is-done' : '') + '" draggable="true" data-key="' + _dayEsc(k) + '" style="--tlc-c:' + _dayEsc(it.color) + '"'
    + ' ondragstart="dayDragStart(event)" ondragend="dayDragEnd(event)" onclick="dayOpen(\'' + _dayEsc(k) + '\')">'
    + '<span class="dp-time">' + _dayTime(it) + '</span>'
    + '<button type="button" class="hcal-chk nt-chk dp-chk' + (it.checked || (it.kind === 'task' && it.done) ? ' is-on' : '') + '" role="checkbox"'
    +   ' aria-checked="' + (it.done ? 'true' : 'false') + '" aria-label="' + (it.done ? 'Mark not done' : 'Mark done') + '"'
    +   ' onclick="homeCalToggle(event,' + it.taskId + sid + ')"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 6.3l2.2 2.2 4.6-4.8"/></svg></button>'
    + '<span class="dp-name">' + (it.kind === 'task' ? _calBarMark(it.color) : '') + '<span class="dp-tt">' + _dayEsc(it.title) + '</span>'
    +   (it.kind === 'step' && it.parent ? '<span class="dp-par">' + _dayEsc(it.parent) + '</span>' : '') + '</span>'
    + (box ? '<span class="dp-chip dp-c-' + box + '">' + _dayBoxName(box) + '</span>' : '<span></span>')
    + '</div>';
}
function _dayBoxHtml(b, list) {
  return '<section class="dp-box dp-c-' + b.id + '" data-box="' + b.id + '" ondragover="dayDragOver(event)" ondragleave="dayDragLeave(event)" ondrop="dayDrop(event)" aria-label="' + b.name + '">'
    + '<div class="dp-box-h"><i aria-hidden="true"></i>' + b.name + '<span class="dp-n">' + (list.length || '') + '</span></div>'
    + '<div class="dp-box-list">' + list.map(_dayCardHtml).join('') + '</div>'
    + '</section>';
}
function _dayCardHtml(it) {
  var k = _dayItemKey(it), open = it.kind === 'step' && !it.done;
  var sub = [];
  if (it.kind === 'step' && it.parent) sub.push(it.parent);
  var tm = _dayTime(it); if (tm !== 'All day') sub.push(tm);
  return '<div class="dp-card' + (it.done ? ' is-done' : '') + '" draggable="true" data-key="' + _dayEsc(k) + '" style="--tlc-c:' + _dayEsc(it.color) + '"'
    + ' ondragstart="dayDragStart(event)" ondragend="dayDragEnd(event)" onclick="dayCardClick(\'' + _dayEsc(k) + '\')"'
    + ' title="' + (open ? 'Start focus' : 'Open') + '">'
    + '<span class="dp-card-mark">' + _dayMark(it) + '</span>'
    + '<span class="dp-card-tx"><span class="dp-card-tt">' + _dayEsc(it.title) + '</span>'
    +   (sub.length ? '<span class="dp-card-sub">' + _dayEsc(sub.join(' · ')) + '</span>' : '') + '</span>'
    + (open ? '<span class="dp-card-go" aria-hidden="true">' + (typeof FOCUS_ICO_PLAY !== 'undefined' ? FOCUS_ICO_PLAY : '▶') + '</span>' : '')
    + '</div>';
}

// ── 누르기 ──
// 왼쪽 줄 = 수정 창 (Week · Month 와 같다). 칸의 To Do = Focus 시작, 칸의 Task · 끝낸 To Do = 수정 창
function dayOpen(key) {
  var f = _dayFind(key);
  if (!f) return;
  if (f.s) { if (typeof tlOpenStep === 'function') tlOpenStep(f.t.id, f.s.id); return; }
  if (typeof tlOpenTask === 'function') tlOpenTask(f.t.id);
}
function dayCardClick(key) {
  var f = _dayFind(key);
  if (!f) return;
  if (!f.s || f.s.completed || f.t.completed) { dayOpen(key); return; }
  dayFocusStart(f.t, f.s);
}

// ── 끌어 넣기 ──
function dayDragStart(e) {
  var el = e.currentTarget;
  _day.drag = el.dataset.key;
  try { e.dataTransfer.setData('text/plain', _day.drag); e.dataTransfer.effectAllowed = 'move'; } catch (err) {}
  el.classList.add('is-dragging');
  document.body.classList.add('dp-dragging');
}
function dayDragEnd(e) {
  if (e && e.currentTarget) e.currentTarget.classList.remove('is-dragging');
  _day.drag = null;
  document.body.classList.remove('dp-dragging');
  document.querySelectorAll('.dp-page .is-over').forEach(function (x) { x.classList.remove('is-over'); });
}
function dayDragOver(e) {
  if (!_day.drag) return;
  e.preventDefault();
  try { e.dataTransfer.dropEffect = 'move'; } catch (err) {}
  e.currentTarget.classList.add('is-over');
}
function dayDragLeave(e) {
  if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.classList.remove('is-over');
}
function dayDrop(e) {
  e.preventDefault();
  var key = _day.drag;
  try { key = key || e.dataTransfer.getData('text/plain'); } catch (err) {}
  var box = e.currentTarget.dataset.box || '';
  dayDragEnd();
  if (key) daySetBox(key, box);
}
function daySetBox(key, box) {
  var f = _dayFind(key);
  if (!f) return;
  if (box && !DAY_BOXES.some(function (b) { return b.id === box; })) return;
  if ((f.obj.dayBox || '') === (box || '')) return;
  if (box) f.obj.dayBox = box; else delete f.obj.dayBox;
  // 그 Task 가 오른쪽 Task 창에 열려 있으면 창의 사본도 맞춘다 — 창을 저장할 때 칸이 되돌아가지 않게
  if (typeof rpState !== 'undefined' && rpState && rpState.taskId === f.t.id) {
    if (f.s && Array.isArray(rpState.steps)) {
      var cp = rpState.steps.find(function (x) { return String(x.id) === String(f.s.id); });
      if (cp) { if (box) cp.dayBox = box; else delete cp.dayBox; }
    }
    if (rpState.orig) {
      var o = f.s ? (rpState.orig.steps || []).find(function (x) { return String(x.id) === String(f.s.id); }) : rpState.orig;
      if (o) { if (box) o.dayBox = box; else delete o.dayBox; }
    }
  }
  if (typeof saveTasks === 'function') saveTasks();
  renderDayView();
}

// ── Focus ──
//  칸의 To Do 를 누르면 Home 의 Focus 위젯과 같은 세션을 시작한다(tasklog-focus-session).
//  다른 To Do 를 재는 중이면 먼저 묻고, 그 세션을 끝내(수행 시간이 남고 '완료할까요?' 를 묻는다) 새로 시작한다.
function dayFocusStart(t, s) {
  if (typeof focusLoad !== 'function') return;
  var cur = focusLoad();
  if (cur && String(cur.taskId) === String(t.id) && String(cur.stepId) === String(s.id)) {
    if (!cur.running) focusStart();
    renderDayView();
    return;
  }
  if (cur && (cur.running || (cur.segments && cur.segments.length))) {
    if (!confirm('End focus on "' + focusCleanText(cur.text) + '" and start "' + focusCleanText(s.text) + '"?')) return;
    focusEnd();
  }
  focusSave({ taskId: t.id, stepId: s.id, text: s.text, taskText: t.text, running: false, segments: [], log: [] });
  focusStart();
  if (typeof showNbToast === 'function') showNbToast('Focus started · ' + focusCleanText(s.text));
  renderDayView();
}
function dayFocusToggle() {
  var s = focusLoad();
  if (!s) return;
  if (s.running) focusPause(); else focusStart();
  _dayPaintFocus();
}
function dayFocusEnd() { focusEnd(); _dayPaintFocus(); }
function _dayFocusHtml() {
  var s = (typeof focusLoad === 'function') ? focusLoad() : null;
  if (!s) return '';
  var running = !!s.running, started = !!(s.segments && s.segments.length);
  var stopIco = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/></svg>';
  return '<div class="dp-focus' + (running ? ' is-running' : '') + '" id="dp-focus">'
    + '<span class="dp-focus-dot" aria-hidden="true"></span>'
    + '<span class="dp-focus-tx"><span class="dp-focus-k">' + (running ? 'Focus' : started ? 'Paused' : 'Ready') + '</span>'
    +   '<span class="dp-focus-name">' + _dayEsc(focusCleanText(s.text)) + '</span>'
    +   '<span class="dp-focus-par">' + _dayEsc(focusCleanText(s.taskText)) + '</span></span>'
    + '<span class="dp-focus-time" id="dp-focus-time">' + focusFmtDur(focusElapsedSec(s)) + '</span>'
    + '<button type="button" class="dp-focus-btn" onclick="dayFocusToggle()" aria-label="' + (running ? 'Pause' : 'Start') + '" title="' + (running ? 'Pause' : started ? 'Resume' : 'Start') + '">'
    +   (running ? FOCUS_ICO_PAUSE : FOCUS_ICO_PLAY) + '</button>'
    + (started ? '<button type="button" class="dp-focus-btn" onclick="dayFocusEnd()" aria-label="End" title="End and log the time">' + stopIco + '</button>' : '')
    + '</div>';
}
function _dayFocusSig() {
  var s = (typeof focusLoad === 'function') ? focusLoad() : null;
  return s ? (s.taskId + ':' + s.stepId + ':' + (s.running ? 1 : 0) + ':' + ((s.segments || []).length)) : '';
}
// 지금 재는 To Do 를 칸에서 칠하고 위의 막대를 맞춘다
function _dayPaintFocus() {
  var slot = document.getElementById('dp-focus-slot');
  if (!slot) return;
  slot.innerHTML = _dayFocusHtml();
  _day.sig = _dayFocusSig();
  var s = focusLoad(), cur = s ? ('step:' + s.taskId + ':' + s.stepId) : '';
  document.querySelectorAll('.dp-card').forEach(function (c) {
    c.classList.toggle('is-focus', !!cur && c.dataset.key === cur);
    c.classList.toggle('is-running', !!cur && c.dataset.key === cur && !!s.running);
  });
}
// 1초마다 시간 글. 다른 곳(Home 위젯 · 일시정지 창)에서 세션이 바뀌면 다시 칠한다. 페이지를 떠나면 멈춘다
function _dayTickStart() {
  if (_day.tick) clearInterval(_day.tick);
  _day.tick = setInterval(function () {
    if (!document.getElementById('dp-page')) { clearInterval(_day.tick); _day.tick = null; return; }
    if (_dayFocusSig() !== _day.sig) { _dayPaintFocus(); return; }
    var el = document.getElementById('dp-focus-time'), s = focusLoad();
    if (el && s) el.textContent = focusFmtDur(focusElapsedSec(s));
  }, 1000);
}
