// ============================================
//  🗄️ Archiving 보드 (Archiving / TASK / TO DO)
//  - Archiving: 작성한 메모 보관
//  - TASK: 미완료 Task 전체(실데이터)
//  - TO DO: 미완료 To Do(step) 전체(실데이터)
//  세 칼럼 간 드래그로 자유롭게 이동, 카드 클릭 시 오른쪽 상세 패널
// ============================================

const NOTES_KEY = 'my-tasklog-notes';
var notesData = [];
var _nbDrag = null;       // 드래그 중인 카드 정보
var _nbPending = null;    // step 연결 대기(picker) 정보

function loadNotes() {
  var saved = localStorage.getItem(NOTES_KEY);
  if (saved) { try { notesData = JSON.parse(saved); } catch(e) { notesData = []; } }
}

function saveNotes() {
  localStorage.setItem(NOTES_KEY, JSON.stringify(notesData));
}

// 메모(Archiving) 생성
function createNote(text, dueDate, dueTime) {
  text = (text || '').trim();
  if (!text) return null;
  var note = { id: Date.now() + Math.random(), text: text, type: 'memo', taskId: null,
    dueDate: dueDate || null, dueTime: dueTime || null, createdAt: new Date().toISOString() };
  notesData.unshift(note);
  saveNotes();
  return note;
}

function deleteNote(id) {
  if (memoIsEditing(id)) _memoEdit = null;
  notesData = notesData.filter(function(n){ return String(n.id) !== String(id); });
  saveNotes();
  renderNoteBoard();
}

function getNotesByType(type) {
  return notesData.filter(function(n){ return n.type === type; });
}

// Archiving 칼럼에 표시할 메모만 (type === 'memo')
//  기본은 최신순(createdAt 내림차순). 드래그로 바꾼 순서가 있으면 그것을 따른다.
//  ⚠️ 배열 순서로 최신순을 삼으면 안 된다 (2026-11-02). createNote 는 앞에 넣지만,
//     다른 기기·폰 위젯에서 만든 메모는 동기화(firestore-sync.js)가 배열 '뒤'에 붙여
//     새 메모가 맨 아래로 갔다. createdAt 이 없는 옛 메모는 맨 뒤에 원래 순서대로 남는다.
function getArchivingNotes() {
  var memos = notesData.filter(function(n){ return n.type === 'memo'; })
    .sort(function(a, b){
      var x = String(a.createdAt || ''), y = String(b.createdAt || '');
      return x === y ? 0 : (x < y ? 1 : -1);
    });
  return nbApplyManualOrder(memos, nbLoadOrder('nbMemoOrder'), function(n){ return String(n.id); }, true);
}

// 마감일 오름차순 정렬 헬퍼 (마감일 없음 = 맨 뒤, Infinity-Infinity NaN 방지)
function nbDueMs(iso) { return iso ? new Date(iso).getTime() : Infinity; }
function nbCmpMs(x, y) { if (x < y) return -1; if (x > y) return 1; return 0; }

// ── Web 페이지 수동 정렬 순서 (드래그로 변경, localStorage 저장) ──
//    저장된 순서가 우선, 순서에 없는 항목은 마감일 오름차순(기본) 뒤에 유지
function nbLoadOrder(k){ try{ var r=localStorage.getItem(k); if(r){ var o=JSON.parse(r); if(Array.isArray(o)) return o; } }catch(e){} return []; }
function nbSaveOrder(k,arr){ try{ localStorage.setItem(k, JSON.stringify(arr)); }catch(e){} }
//  newFirst=true 면 순서에 없는(= 정렬 후에 새로 생긴) 항목을 맨 앞에 둔다.
//  Archiving 메모가 그렇다 — 새 메모는 항상 위에 쌓이는 것이 기존 동작이라,
//  한 번 순서를 바꿨다고 새 메모가 목록 맨 아래로 가면 안 된다.
function nbApplyManualOrder(items, order, keyFn, newFirst){
  if(!order || !order.length) return items;
  var pos={}; order.forEach(function(k,i){ pos[String(k)]=i; });
  var unknown = newFirst ? -Infinity : Infinity;
  return items.slice().sort(function(a,b){
    var pa=pos[keyFn(a)]; var pb=pos[keyFn(b)];
    if(pa===undefined) pa=unknown;
    if(pb===undefined) pb=unknown;
    if(pa!==pb) return pa-pb;   // 수동 순서 우선
    return 0;                    // 나머지는 기존(마감일) 순서 유지 (안정 정렬)
  });
}

// 미완료 Task / To Do 수집 (마감일 오름차순 정렬)
function getActiveTasks() {
  if (typeof tasks === 'undefined') return [];
  var active = tasks.filter(function(t){ return !t.completed; })
              .sort(function(a, b){ return nbCmpMs(nbDueMs(a.dueDateTime), nbDueMs(b.dueDateTime)); });
  return nbApplyManualOrder(active, nbLoadOrder('nbTaskOrder'), function(t){ return String(t.id); });
}
function getActiveSteps() {
  var out = [];
  if (typeof tasks === 'undefined') return out;
  tasks.forEach(function(t){
    (t.steps || []).forEach(function(s){
      if (!s.completed) out.push({ task: t, step: s });
    });
  });
  // To Do 마감일 우선(없으면 상위 Task 마감일)으로 오름차순 정렬
  out.sort(function(a, b){
    var da = (a.step && a.step.dueDateTime) ? a.step.dueDateTime : a.task.dueDateTime;
    var db = (b.step && b.step.dueDateTime) ? b.step.dueDateTime : b.task.dueDateTime;
    return nbCmpMs(nbDueMs(da), nbDueMs(db));
  });
  return nbApplyManualOrder(out, nbLoadOrder('nbStepOrder'), function(e){ return e.task.id + ':' + e.step.id; });
}

// ── 날짜 변환 헬퍼 ─────────────────────────
function nbIsoToDateStr(iso) { return iso && typeof toDateInputVal === 'function' ? toDateInputVal(iso) : null; }
function nbIsoToTimeStr(iso, hasTime) { return (iso && hasTime && typeof toTimeInputVal === 'function') ? toTimeInputVal(iso) : null; }
function nbDueToIso(dueDate, dueTime) {
  if (!dueDate) return null;
  return dueTime ? (dueDate + 'T' + dueTime + ':00') : (dueDate + 'T09:00:00');
}

// ============================================
//  🔍 Web 검색 · 섹션 필터 (WBS 검색/필터와 동일 방식)
// ============================================
var _notesSearch = '';
var _notesSearchOpen = false;
var _notesSecFilter = {};   // { sectionKey: true(숨김) }

function notesMatchesSearch(text) {
  if (!_notesSearch) return true;
  return String(text || '').toLowerCase().indexOf(_notesSearch.toLowerCase()) !== -1;
}
function notesTaskSectionKey(task) {
  if (typeof wbsTaskSectionKey === 'function') return wbsTaskSectionKey(task);
  var sg = (task.mdtGoal && task.mdtGoal.sgId) || (task.mdtAction && task.mdtAction.sgId) || null;
  return (sg != null) ? String(sg) : '_';
}
function notesSectionLabel(task) {
  var sg = (task.mdtGoal && task.mdtGoal.sgId) || (task.mdtAction && task.mdtAction.sgId) || null;
  var yr = (task.mdtGoal && task.mdtGoal.year) || (task.mdtAction && task.mdtAction.year) || null;
  if (sg != null && typeof wbsGoalText === 'function') return wbsGoalText(sg, task.lwSectionName || 'Section', yr);
  return task.lwSectionName || 'No section';
}
function notesTaskPassesSecFilter(task) { return !_notesSecFilter[notesTaskSectionKey(task)]; }

// ── 표시 기간 ──────────────────────────────
//  기준은 설정 > 화면의 표시 기간 하나다 (settings.js appPeriod*). 이 파일은 메모의 날짜만 정한다.
function nbDay(iso) { if (!iso) return ''; var s = nbIsoToDateStr(iso); return s || String(iso).slice(0, 10); }
// 메모: 마감일, 없으면 쓴 날
function nbMemoRange(n) { var d = n.dueDate || nbDay(n.createdAt); return d ? [d, d] : null; }
function nbDateValid(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var p = s.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
  return d.getFullYear() === +p[0] && d.getMonth() === +p[1] - 1 && d.getDate() === +p[2];
}
function nbDateMask(el) {
  var d = (el.value || '').replace(/[^0-9]/g, '').slice(0, 8);
  var out = d.slice(0, 4);
  if (d.length > 4) out += '-' + d.slice(4, 6);
  if (d.length > 6) out += '-' + d.slice(6, 8);
  el.value = out;
  el.classList.remove('is-bad');
}
function notesFilterActive() {
  return !!(_notesSearchOpen || _notesSearch || Object.keys(_notesSecFilter).length > 0);
}

// 현재 Web 화면(미완료 Task/To Do)에 존재하는 섹션 목록
function notesDistinctSections() {
  var present = {};
  var pushT = function(t){ present[notesTaskSectionKey(t)] = notesSectionLabel(t); };
  getActiveTasks().forEach(pushT);
  getActiveSteps().forEach(function(e){ pushT(e.task); });
  var keys = Object.keys(present), yr = appGetYear();
  keys.sort(function(a, b){
    if (a === '_') return 1; if (b === '_') return -1;
    return mdtSectionRank(yr, a) - mdtSectionRank(yr, b);
  });
  return keys.map(function(k){ return { key: k, label: (k === '_') ? 'No section' : present[k] }; });
}

function notesSetSearch(val) { _notesSearch = (val || '').trim(); renderNoteBoard(); }
function notesToggleSearch(ev) {
  if (ev) ev.stopPropagation();
  _notesSearchOpen = !_notesSearchOpen;
  renderNotesTools();
  if (_notesSearchOpen) setTimeout(function(){ var i = document.getElementById('notes-search-inp'); if (i) i.focus(); }, 30);
}
function notesToggleSecFilterVal(key, ev) {
  if (ev) ev.stopPropagation();
  if (_notesSecFilter[key]) delete _notesSecFilter[key];
  else _notesSecFilter[key] = true;
  renderNoteBoard();
  renderNotesTools();
}
function notesSecFilterAll(on, ev) {
  if (ev) ev.stopPropagation();
  _notesSecFilter = {};
  if (!on) notesDistinctSections().forEach(function(s){ _notesSecFilter[s.key] = true; });
  renderNoteBoard();
  renderNotesTools();
}
function notesSecFilterPanelHtml() {
  var secs = notesDistinctSections();
  if (!secs.length) return '';
  var items = secs.map(function(s){
    var checked = _notesSecFilter[s.key] ? '' : ' checked';
    return '<label class="todo-colpick-item"><input type="checkbox"' + checked
      + ' onclick="event.stopPropagation();" onchange="notesToggleSecFilterVal(\'' + s.key + '\',event)">'
      + '<span>' + escNb(s.label) + '</span></label>';
  }).join('');
  return '<div class="wbs-titlefilter">'
    + '<div class="wbs-titlefilter-head"><span>Sections</span>'
    +   '<span class="wbs-tf-actions">'
    +     '<button onclick="notesSecFilterAll(true,event)">All</button>'
    +     '<button onclick="notesSecFilterAll(false,event)">None</button>'
    +   '</span></div>'
    + '<div class="wbs-titlefilter-list">' + items + '</div>'
    + '</div>';
}
function renderNotesTools() {
  var slot = document.getElementById('topbar-mdt-year-slot');
  if (!slot) return;
  var _icon = (typeof BD_FILTER_ICON !== 'undefined') ? BD_FILTER_ICON : '🔍';
  var _active = notesFilterActive();
  var _sval = escNb(_notesSearch).replace(/"/g, '&quot;');
  slot.innerHTML = '<div class="wbs-title-tools" style="position:relative;">'
    + '<button class="bd-colpick-btn' + (_active ? ' on' : '') + '" id="notes-search-btn" title="Search and filter" aria-label="Search and filter" onclick="notesToggleSearch(event)">'
    + _icon + '</button>'
    + (_notesSearchOpen
        ? '<div class="bd-colpick-panel" onclick="event.stopPropagation();" onmousedown="event.stopPropagation();">'
          + '<div class="bd-colpick-search-wrap"><input type="text" class="bd-colpick-search" id="notes-search-inp" placeholder="Search" aria-label="Search"'
          + ' value="' + _sval + '" oninput="notesSetSearch(this.value)" onclick="event.stopPropagation();" onmousedown="event.stopPropagation();"></div>'
          + appPeriodNoteHtml()
          + notesSecFilterPanelHtml()
          + '</div>'
        : '')
    + '</div>';
}
document.addEventListener('click', function(e) {
  if (!_notesSearchOpen) return;
  var btn = document.getElementById('notes-search-btn');
  var pnl = document.querySelector('#topbar-mdt-year-slot .bd-colpick-panel');
  if ((btn && btn.contains(e.target)) || (pnl && pnl.contains(e.target))) return;
  _notesSearchOpen = false;
  renderNotesTools();
});

// ============================================
//  화면 렌더
// ============================================
function renderNotesView() {
  loadNotes();
  var content = document.getElementById('page-content');
  if (!content) return;
  content.innerHTML =
    '<div class="nb-layout">'
    + '<div class="nb-write-panel">'
    // 안내 문구(placeholder)는 2026-11-26, 입력칸 왼쪽의 '+ Memo' 이름표는 2026-11-27 사용자 요청으로 뺐다. 화면 읽기용 이름만 남긴다.
    + '<textarea class="nb-textarea" id="nb-input" rows="1" aria-label="New memo" onkeydown="nbInputKeyDown(event)" oninput="nbFitInput(this)"></textarea>'
    + '<button class="nb-add-btn" onclick="nbAddNote()">+ Memo</button>'
    + '</div>'
    + '<div class="nb-board" id="nb-board">'
    + buildNbColumn('memo', 'Archiving', '')
    + buildNbColumn('task', 'Task', '')
    + buildNbColumn('step', 'To Do', '')
    + '</div>'
    + '</div>';
  renderNotesTools();
  renderNoteBoard();
  setTimeout(function(){ var ta=document.getElementById('nb-input'); if(ta) ta.focus(); }, 50);
}

function buildNbColumn(type, title, hint) {
  return '<div class="nb-col" id="nbcol-'+type+'"'
    + ' ondragover="nbDragOver(event)" ondragleave="nbDragLeave(event)" ondrop="nbDrop(event, this)">'
    + '<div class="nb-col-header"><span class="nb-col-title">'+title+'</span>'
    + '<button type="button" class="nb-col-plus" title="' + NB_ADD_LABEL[type] + '" aria-label="' + NB_ADD_LABEL[type] + '" onclick="nbColAdd(\''+type+'\')">+</button>'
    + '<span class="nb-col-count" id="nbcount-'+type+'">0</span></div>'
    + '<div class="nb-col-add" id="nbadd-'+type+'"></div>'
    + '<div class="nb-col-hint" id="nbhint-'+type+'">'+hint+'</div>'
    + '<div class="nb-col-cards" id="nbcards-'+type+'"></div>'
    + '</div>';
}

function renderNoteBoard() {
  removeStepPickers();
  // Archiving (메모) — 표시 기간 + 검색 적용
  var memos = getArchivingNotes().filter(function(n){ return appPeriodHit(nbMemoRange(n)) && notesMatchesSearch(n.text); });
  _nbFillColumn('memo', memos.length, memos.map(function(n){ return buildMemoCard(n); }).join(''));
  // TASK — 섹션 필터 + 표시 기간 + 검색 적용. 여기는 미완료만 오므로 밀린 일은 기간과 상관없이 남는다
  var actTasks = getActiveTasks().filter(function(t){
    return notesTaskPassesSecFilter(t) && appPeriodHit(appTaskRange(t), true) && notesMatchesSearch(t.text);
  });
  _nbFillColumn('task', actTasks.length, actTasks.map(function(t){ return buildTaskCard(t); }).join(''));
  // TO DO — 상위 Task 섹션 필터 + 표시 기간 + 검색(To Do 또는 상위 Task명) 적용
  var actSteps = getActiveSteps().filter(function(e){
    return notesTaskPassesSecFilter(e.task) && appPeriodHit(appStepRange(e.task, e.step), true)
      && (notesMatchesSearch(e.step.text) || notesMatchesSearch(e.task.text));
  });
  _nbFillColumn('step', actSteps.length, actSteps.map(function(e){ return buildStepCard(e.task, e.step); }).join(''));
  memoEditMount();
}

function _nbFillColumn(type, count, html) {
  var container = document.getElementById('nbcards-'+type);
  var countEl   = document.getElementById('nbcount-'+type);
  var hintEl    = document.getElementById('nbhint-'+type);
  if (countEl) countEl.textContent = count;
  if (hintEl)  hintEl.style.display = count ? 'none' : 'block';
  if (container) container.innerHTML = html;
}

// ── 카드 빌더 ──────────────────────────────
function nbDueBadgeIso(iso, hasTime) {
  if (!iso) return '';
  var dfl = (typeof formatDueDate === 'function') ? formatDueDate(iso, hasTime) : iso;
  return '<span class="nb-card-due">📅 ' + escNb(dfl) + '</span>';
}

function buildMemoCard(note) {
  var dueStr = '';
  if (note.dueDate) {
    var dp = note.dueDate.split('-');
    dueStr = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][parseInt(dp[1],10) - 1] + ' ' + parseInt(dp[2],10);
    if (note.dueTime) dueStr += ' ' + note.dueTime;
  }
  var dueHtml = dueStr ? '<span class="nb-card-due">📅 ' + dueStr + '</span>' : '';
  var timeStr = note.createdAt ? new Date(note.createdAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}) : '';
  // 고치는 중인 카드는 끌 수 없다 — 끌기가 살아 있으면 편집창 안에서 글자를 고를 수 없다
  var editing = memoIsEditing(note.id);
  return '<div class="nb-card nb-card-memo' + (editing ? ' is-editing' : '') + '" draggable="' + (editing ? 'false' : 'true') + '" data-kind="memo" data-note-id="' + note.id + '"'
    + (editing ? '' : ' onclick="memoEditOpen(this.dataset.noteId, event)" title="Click to edit"')
    + ' ondragstart="nbDragStart(event)" ondragover="nbCardDragOver(event,this)" ondrop="nbCardDrop(event,this)">'
    + '<div class="nb-card-strip" style="background:#555;"></div>'
    + '<div class="nb-card-body">'
    + (editing ? memoEditorHtml() : '<div class="nb-card-text">'+escNb(note.text)+'</div>')
    + dueHtml
    + '<div class="nb-card-footer">'
    + '<span class="nb-card-time">'+timeStr+'</span>'
    + '<span class="nb-card-acts">'
    + (editing ? '' : '<button class="nb-card-edit" title="Edit" aria-label="Edit" onclick="memoEditOpen(this.closest(\'.nb-card\').dataset.noteId, event)">✎</button>')
    + '<button class="nb-card-del" title="Delete" aria-label="Delete" onclick="event.stopPropagation();deleteNote(this.closest(\'.nb-card\').dataset.noteId)">✕</button>'
    + '</span>'
    + '</div>'
    + '</div>'
    + '</div>';
}

function buildTaskCard(task) {
  var dueBadge = nbDueBadgeIso(task.dueDateTime, task.hasTime);
  var progBadge = '';
  if (task.steps && task.steps.length) {
    var done = task.steps.filter(function(s){ return s.completed; }).length;
    progBadge = '<span class="nb-card-progress">📝 '+done+'/'+task.steps.length+'</span>';
  }
  var proj = '';
  // Project 이모지: 연계된 상위 Section 이모지와 통일 (todo.js 공용 해석기)
  var _em = (typeof todoSectionEmoji === 'function') ? todoSectionEmoji(task) : (task.lwSectionEmoji || '');
  if (task.mdtAction && task.mdtAction.text) proj = (_em || '🔮') + ' ' + task.mdtAction.text;
  else if (task.mdtGoal && task.mdtGoal.text) proj = (_em ? _em + ' ' : '') + task.mdtGoal.text;   // Section 에만 걸린 Task
  else if (task.lwSectionName) proj = (_em ? _em + ' ' : '') + task.lwSectionName;
  var projHtml = proj ? '<div class="nb-card-taskref">'+escNb(proj)+'</div>' : '';
  return '<div class="nb-card" draggable="true" data-kind="task" data-task-id="' + task.id + '"'
    + ' style="cursor:pointer;" title="Open"'
    + ' onclick="openDetailPanel(' + task.id + ')"'
    + ' ondragstart="nbDragStart(event)" ondragover="nbCardDragOver(event,this)" ondrop="nbCardDrop(event,this)">'
    + '<div class="nb-card-strip" style="background:var(--success);"></div>'
    + '<div class="nb-card-body">'
    + '<div class="nb-card-topline">'
    + '<div class="nb-card-textwrap"><span class="nb-card-text">'+escNb(task.text)+'</span>'+progBadge+'</div>'
    + dueBadge
    + '</div>'
    + projHtml
    + '</div>'
    + '</div>';
}

function buildStepCard(task, step) {
  var dueHtml = nbDueBadgeIso(step.dueDateTime, step.hasTime);
  return '<div class="nb-card" draggable="true" data-kind="step" data-task-id="' + task.id + '" data-step-id="' + step.id + '"'
    + ' style="cursor:pointer;" title="Open"'
    + ' onclick="if(typeof tlOpenStep===\'function\')tlOpenStep(' + task.id + ',' + step.id + ');else openDetailPanel(' + task.id + ')"'
    + ' ondragstart="nbDragStart(event)" ondragover="nbCardDragOver(event,this)" ondrop="nbCardDrop(event,this)">'
    + '<div class="nb-card-strip" style="background:var(--info);"></div>'
    + '<div class="nb-card-body">'
    + '<div class="nb-card-topline">'
    + '<div class="nb-card-textwrap"><span class="nb-card-text">'+escNb(step.text)+'</span></div>'
    + dueHtml
    + '</div>'
    + '<div class="nb-card-taskref">↳ '+escNb(task.text)+'</div>'
    + '</div>'
    + '</div>';
}

function escNb(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
}

// ============================================
//  ✎ 메모 고치기 (2026-11-12, 사용자 요청)
//  Web 페이지 Archiving 카드와 Home Web 위젯의 메모를 누르면 그 자리에서 고친다.
//  · 고치는 메모와 적던 글은 _memoEdit 에 둔다. 동기화로 화면이 다시 그려져도
//    렌더러(buildMemoCard · renderHomeWebWidget)가 편집창을 다시 그리고 memoEditMount 가 커서를 되살린다.
//  · PC: Enter 저장 · Shift+Enter 줄바꿈 · Esc 취소 · 바깥을 누르면 저장
//  · 터치 화면(폰): 글자판의 Enter 는 줄바꿈이다(Shift 가 없다). 저장 버튼으로 저장한다.
//  · 글을 다 지우고 저장하면 저장하지 않는다 — 지우기는 ✕ 로 한다.
// ============================================
var _memoEdit = null;          // { id, text, s, e } — s·e 는 커서 자리
var _memoEditDownIn = false;   // 누르기가 편집창 안에서 시작됐나 (글자를 끌어 고르다 밖에서 놓아도 닫지 않게)

// Enter 로 '보내기'를 할지 (메모 추가 칸 · 메모 편집창 공용)
//  한글 조합 중의 Enter(isComposing · 229)는 글자 확정이라 보내지 않는다 — 보내면 마지막 글자가 칸에 남는다.
function tlEnterSubmits(e) {
  if (!e || e.key !== 'Enter' || e.shiftKey) return false;
  if (e.isComposing || e.keyCode === 229) return false;
  if (tlTouchKeyboard()) return false;
  return true;
}
// 글자판에 Shift 가 없는 기기(폰·태블릿)인가 — 미디어 쿼리(pointer: coarse)로 보지 않는다.
//  터치 화면 노트북도 coarse 로 나올 수 있어서, 그러면 PC 에서 Enter 저장이 안 된다(미리보기 창이 실제로 그랬다).
function tlTouchKeyboard() {
  try { return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ''); }
  catch (e) { return false; }
}
// 글 높이만큼 칸을 늘린다 (max px 까지, 넘치면 칸 안에서 스크롤)
function tlAutosize(ta, max) {
  if (!ta) return;
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight + 2, max || 240) + 'px';
}

function memoIsEditing(id) { return !!(_memoEdit && String(_memoEdit.id) === String(id)); }
function memoEscText(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function memoEditorHtml() {
  var st = _memoEdit || { text: '' };
  var hint = tlTouchKeyboard() ? '' : '';
  return '<div class="memo-edit" onclick="event.stopPropagation()">'
    + '<textarea class="memo-edit-ta" id="memo-edit-ta" rows="2" aria-label="Edit memo"' + (hint ? ' title="' + hint + '"' : '')
    + ' oninput="memoEditInput(this)" onkeydown="memoEditKey(event)" onkeyup="memoEditCaret(this)" onmouseup="memoEditCaret(this)">'
    + memoEscText(st.text) + '</textarea>'
    + '<div class="memo-edit-bar">'
    + '<span class="memo-edit-hint">' + hint + '</span>'
    + '<button type="button" class="memo-edit-btn" onclick="memoEditCancel()">Cancel</button>'
    + '<button type="button" class="memo-edit-btn is-primary" onclick="memoEditSave()">Save</button>'
    + '</div></div>';
}

function memoEditOpen(id, ev) {
  if (ev) ev.stopPropagation();
  // 글자를 끌어 고른 뒤 손을 뗀 것이면 열지 않는다 (복사하려던 것)
  try { var sel = window.getSelection(); if (sel && !sel.isCollapsed && String(sel).trim()) return; } catch (e) {}
  if (memoIsEditing(id)) return;
  if (_memoEdit) memoEditSave(true);          // 다른 메모를 고치던 중이면 그것부터 저장
  loadNotes();
  var n = notesData.find(function(x){ return String(x.id) === String(id); });
  if (!n) return;
  _memoEdit = { id: n.id, text: n.text || '', s: null, e: null, fresh: true };
  memoEditRerender();
}
function memoEditInput(ta) {
  if (!_memoEdit) return;
  _memoEdit.text = ta.value;
  memoEditCaret(ta);
  tlAutosize(ta, 240);
}
function memoEditCaret(ta) {
  if (!_memoEdit || !ta) return;
  _memoEdit.s = ta.selectionStart; _memoEdit.e = ta.selectionEnd;
}
function memoEditKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); memoEditCancel(); return; }
  if (tlEnterSubmits(e)) { e.preventDefault(); memoEditSave(); }
}
function memoEditCancel() {
  _memoEdit = null;
  memoEditRerender();
}
// quiet = 다른 메모를 열면서 저장 (그 렌더는 부르는 쪽이 한다)
function memoEditSave(quiet) {
  var st = _memoEdit;
  if (!st) return;
  _memoEdit = null;
  var ta = document.getElementById('memo-edit-ta');
  var text = String(ta ? ta.value : st.text).trim();
  if (!text) {
    showNbToast('Empty memo not saved — use ✕ to delete');
  } else {
    loadNotes();                                   // 다른 기기에서 온 값 위에 고친다
    var n = notesData.find(function(x){ return String(x.id) === String(st.id); });
    if (n && n.text !== text) { n.text = text; saveNotes(); }
  }
  if (!quiet) memoEditRerender();
}
// 편집창이 있는 화면만 다시 그린다 (Web 페이지 보드 · Home Web 위젯 · 검색 결과 페이지 — layout.js, 2026-11-27)
function memoEditRerender() {
  if (document.getElementById('nb-board')) renderNoteBoard();
  if (document.getElementById('web-body') && typeof renderHomeWebWidget === 'function') renderHomeWebWidget();
  if (document.getElementById('tls-page') && typeof renderSearchView === 'function') renderSearchView();
}
// 렌더러가 편집창을 그린 뒤 부른다 — 높이 · 포커스 · 커서 자리를 되살린다
function memoEditMount() {
  if (!_memoEdit) return;
  var ta = document.getElementById('memo-edit-ta');
  if (!ta) return;
  tlAutosize(ta, 240);
  if (document.activeElement === ta) return;
  try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); }
  var len = ta.value.length;
  var s = (_memoEdit.s != null) ? Math.min(_memoEdit.s, len) : len;
  var en = (_memoEdit.e != null) ? Math.min(_memoEdit.e, len) : s;
  try { ta.setSelectionRange(s, en); } catch (e) {}
  if (_memoEdit.fresh) {
    _memoEdit.fresh = false;
    var box = ta.closest('.memo-edit');
    if (box && box.scrollIntoView) { try { box.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }
}
// 바깥을 누르면 저장한다. 고치는 카드(.is-editing) 안을 누른 것은 바깥이 아니다.
document.addEventListener('pointerdown', function(e) {
  _memoEditDownIn = !!(_memoEdit && e.target && e.target.closest && e.target.closest('.is-editing'));
}, true);
document.addEventListener('click', function(e) {
  if (!_memoEdit) return;
  if (_memoEditDownIn) { _memoEditDownIn = false; return; }
  if (e.target && e.target.closest && e.target.closest('.is-editing')) return;
  if (!document.getElementById('memo-edit-ta')) { _memoEdit = null; return; }   // 편집창이 화면에 없다 (다른 메뉴로 갔다)
  memoEditSave();
}, true);

// ── 칼럼 이름 오른쪽 '+' (2026-12-24 사용자 요청) ──
//  Archiving · To Do = 칼럼 맨 위에 입력칸을 연다. Task = 새 Task 창(오른쪽 패널).
//  To Do 는 상위 Task 가 있어야 하므로, 적고 Enter 하면 끌어 옮길 때와 같은 'Choose a task' 창에서 고른다.
//  입력칸은 카드 목록(#nbcards-*) 밖에 둔다 — 동기화가 보드를 다시 그려도 적던 글이 남는다.
var NB_ADD_LABEL = { memo: 'New memo', task: 'New task', step: 'New to-do' };
function nbColAdd(type) {
  if (type === 'task') {
    if (typeof tlCanLeavePanel === 'function' && !tlCanLeavePanel()) return;   // 저장 안 한 Task 창이 열려 있으면 먼저 묻는다
    if (typeof openNewTaskPanel === 'function') openNewTaskPanel(null);
    return;
  }
  var slot = document.getElementById('nbadd-' + type);
  if (!slot) return;
  var ta = slot.querySelector('textarea');
  if (ta && !ta.value.trim()) { nbColAddClose(type); return; }   // 빈 칸이 열려 있으면 '+' 가 닫는다
  if (!ta) {
    slot.innerHTML = '<textarea class="nb-textarea" rows="1" aria-label="' + NB_ADD_LABEL[type] + '"'
      + ' oninput="nbFitInput(this)" onkeydown="nbColAddKey(event,\'' + type + '\')"></textarea>'
      + '<button type="button" class="nb-col-add-btn" onclick="nbColAddSubmit(\'' + type + '\')">Add</button>';
    ta = slot.querySelector('textarea');
    nbFitInput(ta);
  }
  ta.focus();
}
function nbColAddClose(type) {
  if (type === 'step' && _nbPending && _nbPending.mode === 'new') nbCancelStepLink();
  var slot = document.getElementById('nbadd-' + type);
  if (slot) slot.innerHTML = '';
}
function nbColAddKey(e, type) {
  if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); nbColAddClose(type); return; }
  if (tlEnterSubmits(e)) { e.preventDefault(); nbColAddSubmit(type); }
}
function nbColAddSubmit(type) {
  var ta = document.querySelector('#nbadd-' + type + ' textarea');
  if (!ta) return;
  var text = ta.value.trim();
  if (!text) { ta.focus(); return; }
  if (type === 'step') { nbStartStepLink({ mode: 'new', text: text.replace(/\s*\n\s*/g, ' ') }); return; }   // 추가는 nbAssignStep
  if (!createNote(text)) return;
  nbColAddClear(type);
  renderNoteBoard();
}
// 넣은 뒤 — 칸을 비우고 이어서 적을 수 있게 열어 둔다
function nbColAddClear(type) {
  var ta = document.querySelector('#nbadd-' + type + ' textarea');
  if (!ta) return;
  ta.value = '';
  nbFitInput(ta);
  ta.focus();
}

// ── 메모 추가 ──────────────────────────────
function nbAddNote() {
  var ta = document.getElementById('nb-input');
  if (!ta) return;
  var note = createNote(ta.value);
  if (!note) return;
  ta.value = '';
  nbFitInput(ta);   // 여러 줄로 자랐던 칸을 한 줄로 되돌린다
  ta.focus();
  renderNoteBoard();
}

// +Memo 칸 높이를 글에 맞춘다 — 줄이 늘면 자라고, 132px 를 넘을 때만 스크롤 (2026-11-26)
function nbFitInput(ta) {
  if (!ta) return;
  var MAX = 132;
  ta.style.height = 'auto';
  var h = ta.scrollHeight;
  ta.style.height = Math.min(h, MAX) + 'px';
  ta.style.overflowY = h > MAX ? 'auto' : 'hidden';
}

//  Enter 추가 · Shift+Enter 줄바꿈 — Home +Memo 칸·메모 고치기와 같다 (2026-11-12 사용자 요청.
//  예전엔 반대로 Enter 줄바꿈 · Shift+Enter 추가였다). 폰·태블릿은 Enter 가 줄바꿈이고 버튼으로 추가한다.
function nbInputKeyDown(e) {
  if (tlEnterSubmits(e)) { e.preventDefault(); nbAddNote(); }
}

// ============================================
//  드래그 & 드롭
// ============================================
function nbDragStart(e) {
  var card = e.currentTarget;
  _nbDrag = {
    kind:   card.dataset.kind,
    noteId: card.dataset.noteId || null,
    taskId: card.dataset.taskId ? Number(card.dataset.taskId) : null,
    stepId: card.dataset.stepId || null
  };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', card.dataset.kind);
  setTimeout(function(){ card.classList.add('nb-dragging'); }, 0);
}

function nbDragOver(e) {
  if (!_nbDrag) return;      // 위젯 머리글(배치 편집) 같은 다른 끌기는 받지 않는다
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  e.currentTarget.classList.add('nb-col-over');
}

function nbDragLeave(e) {
  e.currentTarget.classList.remove('nb-col-over');
}

function nbDrop(e, colEl) {
  var d = _nbDrag; _nbDrag = null;
  if (!d) return;
  e.preventDefault();
  nbDragClear();
  _nbDropAt = { x: e.clientX, y: e.clientY };
  nbApplyMove(d, colEl.dataset.nbType || colEl.id.replace('nbcol-', ''));   // memo | task | step (Home 위젯은 data-nb-type)
}
var _nbDropAt = null;        // 놓은 자리 — 칼럼이 없는 Home 위젯에서 'Choose a task' 창을 그 옆에 띄운다

// 끄는 동안의 표시를 모두 걷는다. 놓으면서 다시 그리면 끌던 카드가 사라져 dragend 가 문서까지 오지 않는다 → 놓을 때도 부른다
function nbDragClear() {
  document.querySelectorAll('.nb-col-over').forEach(function(el){ el.classList.remove('nb-col-over'); });
  document.querySelectorAll('.nb-dragging').forEach(function(el){ el.classList.remove('nb-dragging'); });
  document.querySelectorAll('.nb-card-drop-before, .nb-card-drop-after').forEach(function(el){ el.classList.remove('nb-card-drop-before'); el.classList.remove('nb-card-drop-after'); });
}
document.addEventListener('dragend', function() { _nbDrag = null; nbDragClear(); });

// ── 같은 칼럼 내 카드 순서 변경 (Archiving / Task / To Do) ──
// 순서를 바꿀 수 있는 카드 종류
function nbKindReorderable(kind){ return kind==='memo'||kind==='task'||kind==='step'; }
function nbCardDragOver(e, card){
  if(!_nbDrag) return;
  e.preventDefault();
  e.dataTransfer.dropEffect='move';
  var sameKind=(_nbDrag.kind===card.dataset.kind)&&nbKindReorderable(card.dataset.kind);
  document.querySelectorAll('.nb-card-drop-before, .nb-card-drop-after').forEach(function(el){ if(el!==card){ el.classList.remove('nb-card-drop-before'); el.classList.remove('nb-card-drop-after'); } });
  if(sameKind){
    var r=card.getBoundingClientRect(); var after=e.clientY>r.top+r.height/2;
    card.classList.toggle('nb-card-drop-after',after);
    card.classList.toggle('nb-card-drop-before',!after);
  }
}
function nbCardDrop(e, card){
  if(!_nbDrag) return;
  e.preventDefault(); e.stopPropagation();
  nbDragClear();
  var d=_nbDrag; _nbDrag=null;
  _nbDropAt={ x:e.clientX, y:e.clientY };
  var cardKind=card.dataset.kind;
  var sameKind=(d.kind===cardKind)&&nbKindReorderable(cardKind);
  if(!sameKind){ nbApplyMove(d, cardKind); return; }   // 다른 종류 → 칼럼 이동 로직
  var r=card.getBoundingClientRect(); var after=e.clientY>r.top+r.height/2;
  if(cardKind==='memo'){
    var fromKeyM=String(d.noteId), toKeyM=String(card.dataset.noteId);
    if(fromKeyM===toKeyM) return;
    nbReorderSave('nbMemoOrder', getArchivingNotes().map(function(n){ return String(n.id); }), fromKeyM, toKeyM, after);
  } else if(cardKind==='task'){
    var fromKey=String(d.taskId), toKey=String(card.dataset.taskId);
    if(fromKey===toKey) return;
    nbReorderSave('nbTaskOrder', getActiveTasks().map(function(t){ return String(t.id); }), fromKey, toKey, after);
  } else {
    var fromKeyS=d.taskId+':'+d.stepId, toKeyS=card.dataset.taskId+':'+card.dataset.stepId;
    if(fromKeyS===toKeyS) return;
    nbReorderSave('nbStepOrder', getActiveSteps().map(function(x){ return x.task.id+':'+x.step.id; }), fromKeyS, toKeyS, after);
  }
  // 순서만 바뀌었다 — 이 목록만 다시 그린다 (Web 페이지 또는 Home · Recap 의 Web 위젯)
  if (document.getElementById('nb-board')) renderNoteBoard();
  else if (typeof renderHomeWebWidget === 'function') renderHomeWebWidget();
}
function nbReorderSave(storeKey, keyList, fromKey, toKey, after){
  var arr=keyList.slice();
  var fi=arr.indexOf(fromKey); if(fi<0) return;
  arr.splice(fi,1);
  var ti=arr.indexOf(toKey); if(ti<0) ti=arr.length; else if(after) ti+=1;
  arr.splice(ti,0,fromKey);
  nbSaveOrder(storeKey, arr);
}

// 옮긴 뒤 다시 그리기 — Web 페이지면 보드, Home · Recap 이면 판 전체(달력 · Focus On 같은 다른 위젯도 같은 Task 를 보여 준다)
//  scroll = 옮기기 전 위젯 세 칼럼의 스크롤 자리 (home.js hwbScroll)
function nbRefresh(scroll) {
  if (document.getElementById('nb-board')) { renderNoteBoard(); return; }
  if (!document.getElementById('web-body') || typeof hwRenderBoard !== 'function') return;
  hwRenderBoard();
  if (scroll) hwbScroll(scroll);
}
function nbWidgetScroll() { return (document.getElementById('web-body') && typeof hwbScroll === 'function') ? hwbScroll() : null; }

// ── 이동 로직 (모든 방향) ───────────────────
function nbApplyMove(d, target) {
  if (d.kind === target) return; // 같은 칼럼이면 무시
  // Task 를 메모 · To Do 로 옮기면 그 Task 는 지워진다 — 딸린 To Do(수행 시간 포함)가 말없이 사라지지 않게 먼저 묻는다 (2026-12-11)
  if (d.kind === 'task') {
    var src = (typeof tasks !== 'undefined') ? tasks.find(function(t){ return t.id === d.taskId; }) : null;
    var n = src && src.steps ? src.steps.length : 0;
    if (n && !confirm('“' + String(src.text || '').replace(/^\[\d{6}\]\s*/, '') + '” has ' + n + ' to-dos. Moving it deletes them. Move?')) return;
  }
  var scroll = nbWidgetScroll();
  nbMove(d, target);
  if (target !== 'step') nbRefresh(scroll);   // To Do 로 옮길 때는 Task 를 고른 뒤(nbAssignStep) 다시 그린다
}
function nbMove(d, target) {

  // 1) Archiving(memo) 출발
  if (d.kind === 'memo') {
    var note = notesData.find(function(n){ return String(n.id) === String(d.noteId); });
    if (!note) return;
    if (target === 'task') {
      nbRemoveNote(note.id);
      if (typeof addTask === 'function') addTask(note.text, note.dueDate, note.dueTime);
      showNbToast('Moved to Task');
    } else if (target === 'step') {
      nbStartStepLink({ mode:'memo', sourceId:note.id, text:note.text, dueDate:note.dueDate, dueTime:note.dueTime });
    }
    return;
  }

  // 2) TASK 출발
  if (d.kind === 'task') {
    var task = (typeof tasks !== 'undefined') ? tasks.find(function(t){ return t.id === d.taskId; }) : null;
    if (!task) return;
    if (target === 'memo') {
      createNote(task.text, nbIsoToDateStr(task.dueDateTime), nbIsoToTimeStr(task.dueDateTime, task.hasTime));
      if (typeof deleteTask === 'function') deleteTask(task.id);
      showNbToast('Moved to Archiving');
    } else if (target === 'step') {
      nbStartStepLink({ mode:'task', sourceId:task.id, text:task.text,
        dueDate:nbIsoToDateStr(task.dueDateTime), dueTime:nbIsoToTimeStr(task.dueDateTime, task.hasTime),
        excludeTaskId:task.id });
    }
    return;
  }

  // 3) TO DO(step) 출발
  if (d.kind === 'step') {
    var pt = (typeof tasks !== 'undefined') ? tasks.find(function(t){ return t.id === d.taskId; }) : null;
    var st = (pt && pt.steps) ? pt.steps.find(function(s){ return String(s.id) === String(d.stepId); }) : null;
    if (!st) return;
    var sDate = nbIsoToDateStr(st.dueDateTime), sTime = nbIsoToTimeStr(st.dueDateTime, st.hasTime);
    if (target === 'task') {
      nbRemoveStep(pt.id, st.id);
      if (typeof addTask === 'function') addTask(st.text, sDate, sTime);
      showNbToast('Turned into a task');
    } else if (target === 'memo') {
      nbRemoveStep(pt.id, st.id);
      createNote(st.text, sDate, sTime);
      showNbToast('Moved to Archiving');
    }
    return;
  }
}

// ── 데이터 헬퍼 ───────────────────────────
function nbRemoveNote(id) {
  notesData = notesData.filter(function(n){ return String(n.id) !== String(id); });
  saveNotes();
}
function nbRemoveStep(taskId, stepId) {
  var task = (typeof tasks !== 'undefined') ? tasks.find(function(t){ return t.id === taskId; }) : null;
  if (!task || !task.steps) return;
  task.steps = task.steps.filter(function(s){ return String(s.id) !== String(stepId); });
  if (typeof saveTasks === 'function') saveTasks();
}
function nbAddStepToTask(taskId, text, dueDate, dueTime) {
  var task = (typeof tasks !== 'undefined') ? tasks.find(function(t){ return t.id === taskId; }) : null;
  if (!task) return false;
  if (!Array.isArray(task.steps)) task.steps = [];
  task.steps.push({ id: Date.now(), text: text, completed: false,
    dueDateTime: nbDueToIso(dueDate, dueTime), hasTime: !!dueTime });
  if (typeof saveTasks === 'function') saveTasks();
  return true;
}

// ============================================
//  TO DO로 옮길 때: 상위 Task 선택(picker)
// ============================================
function nbStartStepLink(opts) {
  _nbPending = opts;
  showStepPicker(opts.excludeTaskId);
}

var _nbPickerTasks = [];
// 마감일 내림차순 (마감일 없음 = 맨 뒤)
function nbTaskDueDescCmp(a, b){
  var da=a.dueDateTime, db=b.dueDateTime;
  if(!da && !db) return 0;
  if(!da) return 1;
  if(!db) return -1;
  return nbDueMs(db) - nbDueMs(da);
}
function nbFmtPickerDue(iso){ var d=new Date(iso); if(isNaN(d.getTime())) return ''; return (d.getMonth()+1)+'/'+d.getDate(); }
function nbPickerItemsHtml(q){
  q=(q||'').trim().toLowerCase();
  var list=_nbPickerTasks.filter(function(t){
    if(!q) return true;
    return String(t.text||'').toLowerCase().indexOf(q)>=0;
  });
  if(!list.length) return '';
  return list.map(function(t){
    var due=t.dueDateTime ? nbFmtPickerDue(t.dueDateTime) : '';
    var label=escNb(String(t.text||'').replace(/^\[\d{6}\] /,'')) || '(Untitled)';
    return '<div class="nb-picker-item" onclick="nbAssignStep('+t.id+')">'
      + '<span class="nb-picker-dot">•</span>'
      + '<span class="nb-picker-item-text">'+label+'</span>'
      + (due ? '<span class="nb-picker-item-due">📅 '+due+'</span>' : '')
      + '</div>';
  }).join('');
}
function nbFilterPicker(q){
  var el=document.getElementById('nb-picker-list');
  if(el) el.innerHTML=nbPickerItemsHtml(q);
}
function showStepPicker(excludeId) {
  removeStepPickers();
  var all = (typeof tasks !== 'undefined') ? tasks.slice() : [];
  all = all.filter(function(t){ return t.id !== excludeId; });
  all.sort(nbTaskDueDescCmp);   // 마감일 내림차순, 전체 TASK
  _nbPickerTasks = all;
  if (all.length === 0) {
    _nbPending = null;
    showNbToast('Add a task first.');
    return;
  }
  var picker = document.createElement('div');
  picker.className = 'nb-step-picker';
  picker.innerHTML =
    '<div class="nb-picker-header">Choose a task</div>'
    + '<input type="text" class="nb-picker-search" id="nb-picker-search" placeholder="Search" aria-label="Search"'
    + ' oninput="nbFilterPicker(this.value)" onkeydown="if(event.key===\'Escape\'){nbCancelStepLink();}">'
    + '<div class="nb-picker-list" id="nb-picker-list">' + nbPickerItemsHtml('') + '</div>'
    + '<div class="nb-picker-footer">'
    + '<button class="nb-picker-cancel" onclick="nbCancelStepLink()">Cancel</button>'
    + '</div>';
  var col = document.getElementById('nbcol-step');
  var addSlot = (_nbPending && _nbPending.mode === 'new') ? document.getElementById('nbadd-step') : null;
  if (addSlot) addSlot.insertAdjacentElement('afterend', picker);   // '+' 로 적었으면 입력칸 바로 아래
  else if (col) col.appendChild(picker);
  else {
    // Home · Recap 의 Web 위젯 — 칼럼이 좁아 놓은 자리 옆에 떠 있는 창으로 (바깥을 누르면 닫힌다)
    picker.classList.add('is-float');
    document.body.appendChild(picker);
    var at = _nbDropAt || { x: window.innerWidth / 2, y: window.innerHeight / 3 };
    var r = picker.getBoundingClientRect();
    picker.style.left = Math.max(8, Math.min(at.x - 24, window.innerWidth - r.width - 8)) + 'px';
    picker.style.top = Math.max(8, Math.min(at.y + 8, window.innerHeight - r.height - 8)) + 'px';
  }
  setTimeout(function(){ var si=document.getElementById('nb-picker-search'); if(si) si.focus(); }, 30);
}

function nbAssignStep(taskId) {
  var p = _nbPending; _nbPending = null;
  removeStepPickers();
  if (!p) return;
  var scroll = nbWidgetScroll();
  nbAddStepToTask(taskId, p.text, p.dueDate, p.dueTime);
  if (p.mode === 'memo') nbRemoveNote(p.sourceId);
  else if (p.mode === 'task' && typeof deleteTask === 'function') deleteTask(p.sourceId); // 전체 재렌더
  nbRefresh(scroll);
  if (p.mode === 'new') nbColAddClear('step');
  showNbToast('Added as a to-do');
}

function nbCancelStepLink() {
  _nbPending = null;
  removeStepPickers();
}

// 떠 있는 'Choose a task' 창(Home 위젯)은 바깥을 누르면 닫는다 — 옮기지 않는다
document.addEventListener('mousedown', function(e) {
  var p = document.querySelector('.nb-step-picker.is-float');
  if (p && !p.contains(e.target)) nbCancelStepLink();
}, true);

function removeStepPickers() {
  document.querySelectorAll('.nb-step-picker').forEach(function(el){ el.remove(); });
}

// ============================================
//  토스트
// ============================================
function showNbToast(msg) {
  var old = document.getElementById('nb-toast');
  if (old) old.remove();
  var toast = document.createElement('div');
  toast.id = 'nb-toast';
  toast.className = 'nb-toast';
  toast.textContent = msg;
  document.body.appendChild(toast);
  requestAnimationFrame(function(){ toast.classList.add('show'); });
  setTimeout(function(){ toast.classList.remove('show'); setTimeout(function(){ toast.remove(); }, 300); }, 2200);
}

// ============================================
//  홈 위젯용
// ============================================
function renderHomeNotesWidget() {
  loadNotes();
  var el = document.getElementById('hw-notes-inner');
  if (!el) return;
  var recent = getArchivingNotes().slice(0, 4);
  var html = '<div class="hw-notes-write">'
    + '<input type="text" class="hw-notes-input" id="hw-notes-inp" aria-label="Quick memo"'
    + ' onkeydown="if(event.key===\'Enter\'){ hwQuickNote();}">'
    + '<button class="hw-notes-add" onclick="hwQuickNote()">+</button>'
    + '</div>'
    + (recent.length === 0 ? '' : '')
    + recent.map(function(n){
        return '<div class="hw-note-item"><span class="hw-note-text">'+escNb(n.text)+'</span></div>';
      }).join('');
  el.innerHTML = html;
}

function hwQuickNote() {
  var inp = document.getElementById('hw-notes-inp');
  if (!inp || !inp.value.trim()) return;
  loadNotes();
  createNote(inp.value);
  inp.value = '';
  renderHomeNotesWidget();
}
