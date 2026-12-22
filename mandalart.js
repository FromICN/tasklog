// ============================================
//  🎯 만다라트 (Mandala Art)
//  - 외부 3×3 그리드 × 내부 3×3 그리드 = 9×9 전체
// ============================================

const MANDALART_KEY = 'my-tasklog-mandalart';
var mandalarts = [];
var currentMdtYear = null;
var mdtSelectedSgId = null;
var mdtSelectedActId = null;
var mdtCalView = {}; // 습관형 캘린더 보기 월 상태: 'year-sgId-actId' -> {y, m}
var mdtCalMode = {}; // 습관형 캘린더 보기 모드: 'year-sgId-actId' -> 'month' | 'week'
var mdtCalWeekStart = {}; // 습관형 주간 보기 기준(일요일) 타임스탬프: 'year-sgId-actId' -> number

// SMART 목표 필드 정의
var MDT_SMART_FIELDS = [
  { key:'specific',   label:'Specific',   icon:'🎯', desc:'What exactly will you achieve?' },
  { key:'measurable', label:'Measurable', icon:'📏', desc:'How will you measure it?' },
  { key:'achievable', label:'Achievable', icon:'💪', desc:'Is it achievable?' },
  { key:'relevant',   label:'Relevant',   icon:'🔗', desc:'Why does it matter to you?' },
  { key:'timeBound',  label:'Time-bound', icon:'⏰', desc:'By when?' }
];

function escMdt(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ── 색상 유틸: hex → 명도 지정(HSL) ──
function mdtHexToHsl(hex) {
  hex = String(hex || '#888888').replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(function(c){ return c + c; }).join('');
  if (hex.length < 6) hex = '888888';
  var r = parseInt(hex.substr(0,2),16)/255,
      g = parseInt(hex.substr(2,2),16)/255,
      b = parseInt(hex.substr(4,2),16)/255;
  var max = Math.max(r,g,b), min = Math.min(r,g,b), h, s, l = (max+min)/2;
  if (max === min) { h = s = 0; }
  else {
    var d = max - min;
    s = l > 0.5 ? d/(2-max-min) : d/(max+min);
    switch (max) {
      case r: h = (g-b)/d + (g<b?6:0); break;
      case g: h = (b-r)/d + 2; break;
      default: h = (r-g)/d + 4;
    }
    h /= 6;
  }
  return { h: h*360, s: s*100, l: l*100 };
}
// 명도(lightness) 퍼센트를 지정한 색상 반환 (#1: 완료 셀 배경 = 테마컬러 명도 70%)
function mdtLighten(hex, lPct) {
  var hsl = mdtHexToHsl(hex);
  return 'hsl(' + Math.round(hsl.h) + ',' + Math.round(hsl.s) + '%,' + lPct + '%)';
}

// ── 만다라트 셀 텍스트 자동 맞춤 (#8: 칸 초과 시 글자 축소, 최대 3줄) ──
function mdtAutoFitText(scope) {
  var root = scope || document;
  var els = root.querySelectorAll('.mdt-fit-text');
  els.forEach(function(el) {
    var base = parseFloat(el.getAttribute('data-fit-base')) || 13;
    var parent = el.parentNode;
    var min = 8, size = base, guard = 0;
    el.style.fontSize = size + 'px';
    function overflows() {
      // 자체(3줄 초과/가로 초과) 또는 부모 칸 높이 초과
      if (el.scrollHeight > el.clientHeight + 0.5 || el.scrollWidth > el.clientWidth + 0.5) return true;
      if (parent && parent.scrollHeight > parent.clientHeight + 0.5) return true;
      return false;
    }
    // 먼저 낱말이 안 쪼개지는 크기를 8px 까지 찾는다('Growt/h' · '감사관/리' 방지, 2026-12-17). 없으면 예전처럼 아무 데서나 줄을 바꾼다
    el.style.overflowWrap = 'normal';
    while (size > min && overflows()) { size -= 0.5; el.style.fontSize = size + 'px'; }
    if (!overflows()) return;
    el.style.overflowWrap = ''; size = base; el.style.fontSize = size + 'px';
    while (size > min && guard < 28 && overflows()) {
      size -= 0.5; el.style.fontSize = size + 'px'; guard++;
    }
  });
}
// 창 크기 · 태블릿 회전 · Task 창이 열려 칸이 바뀌면 글자를 다시 맞춘다
var _mdtFitTimer = null;
function _mdtFitLater() {
  if (_mdtFitTimer) clearTimeout(_mdtFitTimer);
  _mdtFitTimer = setTimeout(function() { _mdtFitTimer = null; if (document.querySelector('.mdt-grid')) mdtAutoFitText(); }, 120);
}
window.addEventListener('resize', _mdtFitLater);
var _mdtFitRO = (typeof ResizeObserver === 'function') ? new ResizeObserver(_mdtFitLater) : null;   // 칸 크기만 본다 — 글자 크기는 칸 크기를 안 바꾼다

// ── 액션카드 저장 상태 추적 (#4: 저장 버튼 클릭 시에만 영구 저장) ──
var mdtDirtyCards = {};
function mdtCardKey(y, s, a) { return y + '-' + s + '-' + a; }
function markMdtDirty(y, s, a) {
  mdtDirtyCards[mdtCardKey(y, s, a)] = true;
  var card = document.getElementById('mdt-act-card-' + y + '-' + s + '-' + a);
  if (card) card.classList.add('mdt-card-dirty');
}

function defaultMdtQuarters() {
  return [
    { done:false, value:0 },
    { done:false, value:0 },
    { done:false, value:0 },
    { done:false, value:0 }
  ];
}

// ── 데이터 ──

function loadMandalarts() {
  var saved = localStorage.getItem(MANDALART_KEY);
  if (saved) {
    try {
      mandalarts = JSON.parse(saved);
      // 구버전 호환: action에 trackingType/successThreshold/habitLog 없으면 추가
      mandalarts.forEach(function(m) {
        (m.subGoals || []).forEach(function(sg) {
          (sg.actions || []).forEach(function(a) {
            if (!a.trackingType)     a.trackingType = 'task';
            if (a.successThreshold === undefined) a.successThreshold = 80;
            if (!a.habitLog)         a.habitLog = {};
    if (!a.resultMonths)     a.resultMonths = {};
    if (a.habitWeeklyTarget == null) a.habitWeeklyTarget = 1;
            if (a.annualTarget === undefined) a.annualTarget = 0;
            if (a.annualUnit === undefined)   a.annualUnit = '';
            if (!Array.isArray(a.quarters))   a.quarters = defaultMdtQuarters();
            // 달성형 세분 (누적형 cum / 실적형 result). 습관형은 한 가지뿐이다.
            if (!a.achieveType) a.achieveType = 'cum';
            if (!a.resultCompare) a.resultCompare = 'gte';   // 실적형 달성기준: 이상(gte)/이하(lte)
            // 예전 일간/월간 값(habitFreq)은 쓰지 않는다 — 주간/일간은 habitUnit 이 정한다(아래 '습관형 두 갈래').
            // 날짜 체크 기록(habitLog)은 Habit Tracker 가 계속 쓰므로 건드리지 않는다.
            a.habitFreq = 'weekly';
            if (a.goalText === undefined) a.goalText = '';
            if (a.evalIndicators === undefined) a.evalIndicators = '';
            if (a.cumActual === undefined) {
              // 구버전 분기 실적 합계를 누적 실적으로 이관
              a.cumActual = (a.quarters || []).reduce(function(s, q){ return s + (+q.value || 0); }, 0);
            }
            // ▶ 유형 개편: 달성형(누적/실적) → '실적형(result)' 하나로 통합. 습관형은 유지.
            if (a.trackingType !== 'habit') { a.trackingType = 'task'; a.achieveType = 'result'; }
            // ▶ 유형 3종 개편 (2026-08-24): 실적(누적) · 실적(목표) · 습관
            //   'count' → 'cum'(누적), 'value' → 'goal'(목표) 로 이름만 바뀐다.
            //   누적은 계산이 그대로고, 목표는 '합'에서 '조건을 만족한 건수'로 바뀐다.
            if (a.resultMode === 'count' || !a.resultMode) a.resultMode = 'cum';
            if (a.resultMode === 'value') a.resultMode = 'goal';
            if (!a.resultCompare) a.resultCompare = 'gte';   // 목표 비교: 이상(gte) / 미만(lt)
            // ▶ 목표 유형 개편 (2026-08-28): '필요 횟수(targetCount)' 를 없앴다.
            //   조건을 만족한 기록이 1건이라도 있으면 달성이고, 진행률은 횟수가
            //   아니라 '목표에 가장 근접한 실적 값'으로 잰다. 남아 있던 값은 지운다.
            if (a.targetCount != null) delete a.targetCount;
            // 예전 하위 갈래 habitMode(일간/주간 — 뜻이 지금과 달랐다)는 2026-08-24 에 없앴다.
            //  ⚠️ 지금의 갈래는 habitUnit 이다. 옛 앱 · 옛 탭이 habitMode 를 지우고 habitFreq 를 'weekly' 로 되돌리므로 그 두 이름은 다시 쓰지 말 것.
            // 주별 실적(weekLog)은 지우지 않는다: 되돌릴 때 쓸 수 있고, 지우면 복구가 안 된다.
            if (a.habitMode) delete a.habitMode;
            // 실적(목표)의 일자별 값
            (a.resultEntries || []).forEach(function(e){ if (e && e.value === undefined) e.value = 0; });
            // 실적형 실적 기록(일자·내용). 예전 실적형 월배지(달성월)를 일자 기록으로 이관.
            if (!Array.isArray(a.resultEntries)) {
              a.resultEntries = [];
              var _rm = a.resultMonths || {};
              for (var _mo = 1; _mo <= 12; _mo++) {
                if (_rm[_mo] === 1) a.resultEntries.push({ date: String(m.year) + '-' + (('0'+_mo).slice(-2)) + '-01', text: '' });
              }
            }
          });
        });
      });
    }
    catch(e) { mandalarts = []; }
  }
  if (!currentMdtYear && mandalarts.length > 0)
    currentMdtYear = Math.max.apply(null, mandalarts.map(function(m){ return m.year; }));
}

function saveMandalarts() {
  localStorage.setItem(MANDALART_KEY, JSON.stringify(mandalarts));
  // 만다라트 Project(실행과제)/Section 명이 바뀌면 연계된 TASK 스냅샷도 자동 갱신
  mdtSyncTasksFromMandalart();
}

// 만다라트 기준으로 모든 TASK의 연계 텍스트(Project·Section)를 재동기화한다.
//  - task.mdtAction.text : 만다라트 실행과제(Project) 이름
//  - task.mdtGoal.text   : 만다라트 핵심목표(Section) 이름
// 변경이 있을 때만 saveTasks()로 영구 저장한다.
function mdtSyncTasksFromMandalart() {
  if (typeof tasks === 'undefined' || !Array.isArray(tasks)) return false;
  var changed = false;
  tasks.forEach(function(t) {
    // Project(실행과제) 이름 동기화
    if (t.mdtAction && t.mdtAction.actionId != null) {
      var mA = getMdt(t.mdtAction.year);
      var sgA = (mA && mA.subGoals) ? mA.subGoals.find(function(s){ return s.id === t.mdtAction.sgId; }) : null;
      var act = (sgA && sgA.actions) ? sgA.actions.find(function(a){ return a.id === t.mdtAction.actionId; }) : null;
      if (act && typeof act.text === 'string') {
        var nA = act.text.trim();
        if (nA && t.mdtAction.text !== nA) { t.mdtAction.text = nA; changed = true; }
      }
    }
    // Section(핵심목표) 이름 동기화
    if (t.mdtGoal && t.mdtGoal.sgId != null) {
      var mG = getMdt(t.mdtGoal.year);
      var sgG = (mG && mG.subGoals) ? mG.subGoals.find(function(s){ return s.id === t.mdtGoal.sgId; }) : null;
      if (sgG && typeof sgG.text === 'string') {
        var nG = sgG.text.trim();
        if (nG && t.mdtGoal.text !== nG) { t.mdtGoal.text = nG; changed = true; }
      }
    }
  });
  if (changed && typeof saveTasks === 'function') saveTasks();
  return changed;
}

function getMdt(year) {
  return mandalarts.find(function(m){ return m.year === year; }) || null;
}

// 연도 데이터만 생성/보장 (렌더링 없음 — 전역 연도 연결용)
// Life Wheel SECTION을 가져와 subGoal 구성 (LifeWheel → Mandalart 연결)
function ensureMdtData(year) {
  year = parseInt(year);
  if (isNaN(year) || year < 2000 || year > 2100) return null;
  var existing = getMdt(year);
  if (existing) return existing;
  var EMOJIS = ['🎯','💼','🏃','🧘','📚','🔧','🎓','🎸','🎮'];
  var COLORS = ['#e74c3c','#3498db','#f39c12','#2ecc71','#16a085','#e67e22','#8e44ad','#1abc9c'];
  // Life Wheel SECTION이 있으면 이름/이모지 자동 연동
  var lwSecs = null;
  if (typeof loadLifeWheel === 'function') loadLifeWheel();
  if (typeof getLwYear === 'function') {
    var lwYr = getLwYear(year);
    if (lwYr && lwYr.sections) lwSecs = lwYr.sections;
  }
  var m = {
    id: Date.now(), year: year,
    coreGoal: { text: year + ' core goal', emoji: '🎯', connections: ['','','',''] },
    subGoals: Array.from({length:8}, function(_, i) {
      var secName  = lwSecs && lwSecs[i] ? lwSecs[i].name  : ('Section'+(i+1));
      var secEmoji = lwSecs && lwSecs[i] ? lwSecs[i].emoji : EMOJIS[i+1];
      var secColor = lwSecs && lwSecs[i] && lwSecs[i].color ? lwSecs[i].color : COLORS[i];
      return {
        id: i+1, text: secName, emoji: secEmoji,
        color: secColor, badge: secName,
        smart: { specific:'', measurable:'', achievable:'', relevant:'', timeBound:'' },
        notes: '',
        actions: Array.from({length:8}, function(_, j) {
          return { id: j+1, text: '', completed: false, trackingType: 'task', achieveType: 'result', resultCompare: 'gte', resultMode: 'cum', habitFreq: 'weekly', successThreshold: 80, habitWeeklyTarget: 1, habitLog: {}, resultMonths: {}, resultEntries: [], annualTarget: 0, annualUnit: '', cumActual: 0, goalText: '', evalIndicators: '', quarters: defaultMdtQuarters() };
        })
      };
    })
  };
  mandalarts.push(m); saveMandalarts();
  return m;
}

function createMdt(year) {
  var m = ensureMdtData(year);
  if (!m) { alert('Enter a valid year.'); return; }
  currentMdtYear = m.year; renderMdtView();
}

function promptNewMdt() {
  var y = prompt('Year for the new Mandalart:', new Date().getFullYear());
  if (!y) return;
  if (typeof appCreateYear === 'function') appCreateYear(parseInt(y, 10));
  else createMdt(y);
}

// 전역 연도(appSetYear)로 라우팅 → 모든 모듈 함께 이동
function switchMdtYear(year) {
  if (typeof appSetYear === 'function') { appSetYear(year); return; }
  currentMdtYear = year; renderMdtView();
}

// ── 렌더링 ──

// 외부 3×3 그리드: MDT_MAP[i] = 화면 자리 0..7 (null = 핵심목표)
//  ⚠️ 자리는 subGoals 배열 인덱스가 아니다 — 그 자리에 올 Section 은 mdtGridOrder 가 정한다.
var MDT_MAP = [0,1,2,3,null,4,5,6,7];
// 내부 3×3 그리드: ACT_MAP[i] = actions 배열 인덱스 (null = 중앙 = 세부목표명)
var ACT_MAP = [0,1,2,3,null,4,5,6,7];

function handleMdtYearSelect(val) {
  if (val === '__new__') promptNewMdt();
  else if (val === '__delete__') {
    if (typeof appDeleteCurrentYear === 'function') appDeleteCurrentYear();
    else renderMdtView();
  }
  else switchMdtYear(parseInt(val));
}

function renderMdtView() {
  if (_mdtQuietRender) return;   // 실적 창에서 연동 계획을 완료하는 동안 — mdtPlanToggle 참조
  loadMandalarts();
  mdtDirtyCards = {};
  mdtSelectedSgId = null;
  var content = document.getElementById('page-content');
  if (!content) return;

  // Life Wheel 섹션(이름·이모지·색상) 동기화 — Life Wheel이 원천
  if (typeof lwSyncToMandalart === 'function' && currentMdtYear) {
    try {
      if (typeof loadLifeWheel === 'function') loadLifeWheel();
      if (typeof lwCurrentYear !== 'undefined') lwCurrentYear = currentMdtYear;
      lwSyncToMandalart();
    } catch (e) {}
  }

  // 연도 선택 드롭박스
  var yearSelHtml = '';
  if (mandalarts.length > 0) {
    var opts = mandalarts.map(function(m){ return m.year; })
      .sort(function(a,b){ return b-a; })
      .map(function(y){
        return '<option value="'+y+'"'+(y===currentMdtYear?' selected':'')+'>'+y+'</option>';
      }).join('');
    opts += '<option value="__new__">+ Add year</option>';
    opts += '<option value="__delete__">Delete this year</option>';
    yearSelHtml = '<select class="year-select" onchange="handleMdtYearSelect(this.value)">'+opts+'</select>';
  }
  var yearSlot = document.getElementById('topbar-mdt-year-slot');
  if (yearSlot) yearSlot.innerHTML = yearSelHtml;

  if (!currentMdtYear || !getMdt(currentMdtYear)) {
    content.innerHTML = '<div class="mdt-page">'
      + renderMdtEmpty()
      + '</div>';
    return;
  }
  content.innerHTML = '<div class="mdt-page">'
    + renderMdtGrid(getMdt(currentMdtYear))
    + '</div>';
  setTimeout(function(){ mdtAutoFitText(); }, 0);
  if (_mdtFitRO) { _mdtFitRO.disconnect(); var _pg = content.querySelector('.mdt-page'); if (_pg) _mdtFitRO.observe(_pg); }
}

function renderMdtEmpty() {
  return '<div class="mdt-empty">'
    + '<div class="mdt-empty-icon">🎯</div>'
    + ''
    + ''
    + '<button class="mdt-create-btn" onclick="promptNewMdt()">New Mandalart</button>'
    + '</div>';
}

function renderMdtLeftPanel(m) {
  if (!m.quarterlyNotes) m.quarterlyNotes = ['','','',''];
  var labels = ['Q1','Q2','Q3','Q4'];
  var qHtml = labels.map(function(q, i) {
    return '<div class="mdt-quarter-box">'
      + '<div class="mdt-quarter-label">'+q+'</div>'
      + '<textarea class="mdt-quarter-input" aria-label="Goal"'
      + ' onblur="saveQuarterNote('+m.year+','+i+',this.value)">'
      + escMdt(m.quarterlyNotes[i] || '') + '</textarea>'
      + '</div>';
  }).join('');
  return '<div class="mdt-left-panel">'
    + '<div class="mdt-year-display">'
    +   '<div class="mdt-year-number">'+m.year+'</div>'
    +   ''
    + '</div>'
    + '<div class="mdt-deco-icons">✿ ✿ ✿ ✿</div>'
    + '<div class="mdt-quarter-list">'+qHtml+'</div>'
    + '</div>';
}

function saveQuarterNote(year, idx, text) {
  var m = getMdt(year); if (!m) return;
  if (!m.quarterlyNotes) m.quarterlyNotes = ['','','',''];
  m.quarterlyNotes[idx] = text;
  saveMandalarts();
}

// 화면 자리(0..7) → subGoals 배열 인덱스. Life Wheel · '달성 현황' 에서 끌어 정한 순서를 그대로 따른다.
//  배열 자체는 옮기지 않는다 — Life Wheel 과 배열 자리로 짝을 짓기 때문이다(lwSyncToMandalart).
function mdtGridOrder(m) { return tlGetSectionOrder(m.year); }

// 화면에 늘어놓는 순서의 Section 목록 — 만다라트 밖의 화면(WBS · HT · 달력 필터 · Project 목록 · 주간업무)도 이 함수를 쓴다.
//  ⚠️ 새 배열을 돌려준다. m.subGoals 자체를 정렬하지 말 것(위와 같은 까닭).
function mdtSectionsOrdered(m) {
  if (!m || !Array.isArray(m.subGoals)) return [];
  var out = [];
  mdtGridOrder(m).forEach(function(i) { if (m.subGoals[i]) out.push(m.subGoals[i]); });
  m.subGoals.forEach(function(sg) { if (sg && out.indexOf(sg) === -1) out.push(sg); });   // 8개를 넘는 예전 데이터
  return out;
}
// Section 번호(id)들을 그 해의 화면 순서로 놓을 때 쓰는 자리값. 그 해 만다라트에 없는 번호는 번호 순으로 뒤에.
function mdtSectionRank(year, sgId) {
  var list = mdtSectionsOrdered(getMdt(parseInt(year, 10)));
  for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(sgId)) return i;
  return 100 + (parseInt(sgId, 10) || 0);
}

// 3×3 표 안쪽 (Section 카드 8 + 가운데 핵심목표)
function buildMdtGridCells(m) {
  var order = mdtGridOrder(m);
  return MDT_MAP.map(function(slot) {
    if (slot === null) return renderCoreCard(m);
    var sg = m.subGoals[order[slot]];
    return sg ? renderSubGoalCard(m, sg) : '<div class="mdt-outer-card"></div>';
  }).join('');
}

// 순서를 바꾼 뒤 3×3 표만 다시 그린다 (오른쪽 실적 패널은 그대로)
function refreshMdtGrid(year) {
  var m = getMdt(year);
  var el = document.querySelector('.mdt-main-grid-wrap > .mdt-grid');
  if (!m || !el) return;
  el.innerHTML = buildMdtGridCells(m);
  mdtAutoFitText(el);
}

function renderMdtGrid(m) {
  var grid = '<div class="mdt-main-grid-wrap"><div class="mdt-grid">' + buildMdtGridCells(m) + '</div></div>';
  var perf = '<div class="mdt-perf-panel" id="mdt-perf-panel">' + buildMdtPerfPanelHtml(m.year) + '</div>';
  return '<div class="mdt-body">' + grid + perf + '</div>';
}

// ── 세부목표 카드 (외부 1칸 = 내부 3×3) ──
function renderSubGoalCard(m, sg) {
  var done  = sg.actions.filter(function(a){ return mdtActDone(a, m.year); }).length;
  var total = sg.actions.length;
  var color = sg.color;

  // 실적관리(상세)에서 드래그로 바꾼 Project 순서를 메인 그리드에도 동일 반영
  var orderedActs = tlGetActionOrder(sg).map(function(id){
    return sg.actions.find(function(a){ return a.id === id; });
  });

  var cells = ACT_MAP.map(function(actIdx) {
    if (actIdx === null) {
      // 중앙 셀: Section 이름 + section별 최종목표 표시 (#2)
      var fg = (sg.smart && sg.smart.finalGoal) ? sg.smart.finalGoal : '';
      return '<div class="mdt-inner-center" style="cursor:pointer;" data-prog="'+m.year+'-'+sg.id+'" onclick="event.stopPropagation();openSgDetail('+m.year+','+sg.id+')" title="'+escMdt(sg.text)+'">'
        + '<div class="mdt-ic-name mdt-fit-text" data-fit-base="12" style="color:'+color+';font-weight:700;">'+escMdt(sg.text)+'</div>'
        + (fg ? '<div class="mdt-ic-final mdt-fit-text" data-fit-base="10">'+escMdt(fg)+'</div>' : '')
        + '</div>';
    }
    var act = orderedActs[actIdx];
    if (!act) return '<div class="mdt-inner-cell"></div>';
    // #1: 동그라미/다이아 아이콘 제거, 텍스트만 표시. 완료 시 테마컬러 명도70% 배경.
    var isDone = mdtActDone(act, m.year);
    var doneCls = isDone ? ' mdt-proj-done' : '';
    var doneStyle = isDone ? ('background:'+color+'33;') : '';
    return '<div class="mdt-inner-cell mdt-proj-cell'+doneCls+'" style="'+doneStyle+'" onclick="event.stopPropagation();selectMdtAction('+m.year+','+sg.id+','+act.id+')">'
      + '<span class="mdt-inner-text mdt-fit-text'+(act.text?'':' mdt-cell-empty')+(isDone?' mdt-cell-done-text':'')+'" data-fit-base="12" data-year="'+m.year+'" data-sg="'+sg.id+'" data-act="'+act.id+'">'
      +   escMdt(act.text)
      + '</span>'
      + '</div>';
  }).join('');

  return '<div class="mdt-outer-card" id="mdt-card-'+m.year+'-'+sg.id+'"'
    + ' onclick="onMdtCardClick(event,'+m.year+','+sg.id+')">'
    + '<div class="mdt-inner-grid">'+cells+'</div>'
    + '</div>';
}

// ── 핵심목표 카드 (내부 3×3 = 세부목표명 주변 + 핵심목표 중앙) ──
function renderCoreCard(m) {
  var order = mdtGridOrder(m);
  var cells = MDT_MAP.map(function(slot) {
    if (slot === null) {
      return '<div class="mdt-inner-center mdt-core-center">'
        + '<div class="mdt-ic-emoji">'+(m.coreGoal.emoji||'🎯')+'</div>'
        + '<div class="mdt-core-text mdt-fit-text" data-fit-base="13" data-year="'+m.year+'">'
        + escMdt(m.coreGoal.text)+'</div>'
        + '</div>';
    }
    var sg = m.subGoals[order[slot]];
    if (!sg) return '<div class="mdt-inner-cell"></div>';
    return '<div class="mdt-inner-cell mdt-core-sg-ref"'
      + ' onclick="event.stopPropagation();openSgDetail('+m.year+','+sg.id+')" title="'+escMdt(sg.text)+'">'
      + '<div class="mdt-ic-emoji">'+sg.emoji+'</div>'
      + '<div class="mdt-ic-name mdt-fit-text" data-fit-base="11" style="color:'+sg.color+';">'+escMdt(sg.text)+'</div>'
      + '</div>';
  }).join('');

  return '<div class="mdt-outer-card mdt-core-outer" id="mdt-card-'+m.year+'-core">'
    + '<div class="mdt-inner-grid">'+cells+'</div>'
    + '</div>';
}

// ── 실적 관리 패널 (우측) ──

function selectMdtSection(year, sgId) {
  // 개별 실적 관리 영역(우측 패널)을 만들지 않고 세부 실적관리 페이지 전체 화면으로 이동
  openSgDetail(year, sgId);
}

function selectMdtAction(year, sgId, actId) {
  openSgDetail(year, sgId);
}

function clearMdtSection(year) {
  mdtSelectedSgId = null;
  mdtSelectedActId = null;
  highlightSelectedSection(year, null);
  renderMdtPerfPanel(year);
}

function highlightSelectedSection(year, sgId) {
  document.querySelectorAll('.mdt-outer-card').forEach(function(card) {
    card.classList.remove('mdt-section-active');
  });
  if (sgId !== null && sgId !== undefined) {
    var el = document.getElementById('mdt-card-' + year + '-' + sgId);
    if (el) el.classList.add('mdt-section-active');
  }
}

function renderMdtPerfPanel(year) {
  var panel = document.getElementById('mdt-perf-panel');
  if (panel) panel.innerHTML = buildMdtPerfPanelHtml(year);
}

function buildMdtPerfPanelHtml(year) {
  var m = getMdt(year); if (!m) return '';
  if (mdtSelectedSgId !== null && mdtSelectedSgId !== undefined) {
    var sg = m.subGoals.find(function(s){ return s.id === mdtSelectedSgId; });
    if (sg) return buildMdtPerfSectionHtml(m, sg);
  }
  return buildMdtPerfDashboard(m);
}

// ── 유형별 달성 현황 계산 ─────────────────────
// ── 습관형 두 갈래 — 주간 · 일간 (2026-12-15, 사용자 요청) ─────────────
//   주간(기본) : 한 주에 N번(habitWeeklyTarget) 이상 한 주 = 성공한 주.  성공한 주 ≥ 52주 × 성공기준%  → 달성
//   일간       : 한 날을 하루씩 센다.                                     한 날 수 ≥ 365일 × 성공기준% → 달성
//  갈래는 a.habitUnit === 'day' 하나로 가른다. 칸이 없으면 주간이다(예전 습관은 모두 주간 그대로).
//  기록(habitLog · habitLinks)은 두 갈래가 같이 쓴다 — 갈래를 바꿔도 기록은 그대로고 세는 법만 달라진다.
//  ⚠️ 달성 여부 · 달성률을 보여 주는 화면은 모두 mdtHabitStat 하나를 읽을 것 (Mandalart · Habits · Recap).
//  ⚠️ 폰 위젯의 MandalartPerf.java (habitDaily · habitDays · habitWeeks)도 같은 규칙이다.
var MDT_HABIT_WEEKS = 52, MDT_HABIT_DAYS = 365;
function mdtHabitIsDaily(a) { return !!a && a.habitUnit === 'day'; }
// { done, total, rate(한 해 기준 %), req(성공에 필요한 수), pct(성공까지 %), achieved, unit, goal }
function mdtHabitStat(a, year) {
  var daily = mdtHabitIsDaily(a);
  var st  = daily ? mdtHabitYearDays(a, year) : mdtHabitYearWeeks(a, year);
  var req = mdtHabitReq(a);
  return {
    daily: daily, done: st.done, total: st.total, rate: st.rate, req: req,
    pct: st.done >= req ? 100 : Math.min(99, Math.round(st.done / req * 100)), achieved: st.done >= req,   // 291/292일이 반올림으로 100% 가 되지 않게
    unit: daily ? 'days' : 'weeks',
    goal: daily ? 'Daily' : (Math.max(1, +a.habitWeeklyTarget || 1) + '× a week')
  };
}
// 해당 연도에 한 날 수 — 일간 습관의 실적. 윤년도 365일 기준이다
function mdtHabitYearDays(a, year) {
  var log = mdtHabitLog(a);
  var cnt = 0;
  Object.keys(log).forEach(function(k) {
    if (log[k] && k.indexOf(String(year) + '-') === 0) cnt++;
  });
  return { done: cnt, total: MDT_HABIT_DAYS, rate: Math.min(100, Math.round(cnt / MDT_HABIT_DAYS * 100)) };
}

// 그 날이 속한 주의 시작(일요일) 키
function mdtWeekKeyOf(d) {
  var ws = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  ws.setDate(ws.getDate() - ws.getDay());
  return fmtHabitKey(ws);
}
// 그 해의 주 목록 — 1/1이 속한 주부터 12/31이 속한 주까지의 '일요일' Date 배열.
// 습관 두 갈래가 같은 주 눈금을 쓰도록 한 군데서만 만든다.
function mdtYearWeeks(year) {
  var d    = new Date(year, 0, 1);  d.setDate(d.getDate() - d.getDay());
  var last = new Date(year, 11, 31); last.setDate(last.getDate() - last.getDay());
  var out = [];
  while (d <= last) { out.push(new Date(d)); d.setDate(d.getDate() + 7); }
  return out;
}
// 해당 연도 습관 달성 주 수 — '주 N회'를 채운 주만 달성 주로 센다.
function mdtHabitYearWeeks(a, year) {
  var target = Math.max(1, +a.habitWeeklyTarget || 1);   // 주 N회
  var weeks  = mdtYearWeeks(year);
  var log = mdtHabitLog(a), weekCount = {};
  Object.keys(log).forEach(function(k) {
    if (!log[k] || k.indexOf(String(year) + '-') !== 0) return;
    var p = k.split('-');
    var wk = mdtWeekKeyOf(new Date(+p[0], +p[1] - 1, +p[2]));
    weekCount[wk] = (weekCount[wk] || 0) + 1;
  });
  var done = 0;
  Object.keys(weekCount).forEach(function(wk){ if (weekCount[wk] >= target) done++; });
  var totalWeeks = weeks.length;
  return { done: done, total: totalWeeks, rate: Math.round(done / totalWeeks * 100), target: target };
}


// ============================================================
//  🔗 실적 기록 ↔ Task · To Do 연동
//  ------------------------------------------------------------
//  기록 한 줄은 셋 중 하나다.
//   · 직접 입력 (기본)       : 일자·내용을 손으로 적는다
//   · Task 연동  src:'task'  : taskId 만 두고, 일자·내용은 볼 때마다 Task 에서
//                              읽는다 (살아있는 참조 — Task 를 고치면 실적도 바뀐다)
//   · To Do 연동 src:'step'  : taskId(부모 Task) + stepId. 일자·내용은 그 To Do 에서
//                              (2026-11-25). To Do 도 완료하면 [YYMMDD] · completedAt
//                              을 쓰므로 완료일은 Task 와 같은 규칙(mdtTaskDate)으로 읽는다.
//
//  ⚠️ 연동 줄의 일자는 Task·To Do 의 '완료일'이다.
//     아직 안 끝난 것은 일자가 없고, 그래서 누적 실적으로도 세지 않는다.
//     끝내는 순간 저절로 1건이 된다 — 이게 연동을 쓰는 이유다.
//  ⚠️ 이 규칙을 바꾸면 폰 위젯의 MandalartPerf.java (entryDate · linkedTasks) 도 고칠 것.
//  ⚠️ `tasks` 는 script.js 의 let 이라 TDZ 에서 typeof 도 던진다. try 로 감싼다.
// ============================================================
function mdtEntryIsTask(e) { return !!(e && e.src === 'task'); }
function mdtEntryIsStep(e) { return !!(e && e.src === 'step'); }
function mdtEntryIsLinked(e) { return mdtEntryIsTask(e) || mdtEntryIsStep(e); }

function mdtAllTasks() {
  var list;
  try { list = tasks; } catch (err) { return []; }
  return Array.isArray(list) ? list : [];
}
function mdtFindTask(id) {
  if (id === null || id === undefined) return null;
  var list = mdtAllTasks();
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}
function mdtTaskDone(t) { return !!(t && t.completed); }

// Task 완료일 → 'YYYY-MM-DD' (못 읽으면 빈 문자열)
//  ⚠️ 우선순위: 제목 앞의 [YYMMDD] → completedAt. 순서를 바꾸지 말 것.
//     상세 패널 저장(script.js `rpSaveTask`)은 `completed` 와 제목 접두어만
//     쓰고 `completedAt` 은 건드리지 않는다. `completedAt` 만 보면 그렇게
//     완료한 Task 가 전부 'Open'로 보인다 — 실제로 그렇게 보였다.
//     게다가 접두어는 사용자가 직접 고칠 수 있는 '공식 완료일'이라
//     (`applyCompletePrefix` 가 손으로 적은 값을 그대로 지킨다) 이쪽이 먼저다.
function mdtTaskDate(t) {
  if (!t) return '';
  var m = String(t.text || '').match(/^\[(\d{2})(\d{2})(\d{2})\]/);
  if (m) {
    var y = 2000 + (+m[1]), mo = +m[2], da = +m[3];
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= new Date(y, mo, 0).getDate()) {
      return y + '-' + m[2] + '-' + m[3];
    }
  }
  if (t.completedAt) {
    var d = new Date(t.completedAt);
    if (!isNaN(d.getTime())) {
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
  }
  return '';
}
// 제목 앞에 붙는 [YYMMDD] 머리표는 떼고 보여 준다
function mdtTaskText(t) { return t ? String(t.text || '').replace(/^\[\d{6}\] /, '') : ''; }

function mdtFindStep(t, id) {
  if (!t || !Array.isArray(t.steps) || id === null || id === undefined) return null;
  for (var i = 0; i < t.steps.length; i++) if (t.steps[i] && t.steps[i].id === id) return t.steps[i];
  return null;
}

// ── 📋 계획 (2026-12-14, 사용자 요청) ─────────────────────────
//  "내용과 일자를 미리 입력해두고, 실천 후에 체크하거나 Task · To Do 와 연결해서 실천 여부와 실적으로 체크"
//  계획은 실적 기록 표의 한 줄이다(사용자 결정: 한 표에 섞기). 줄에 plan:true 가 붙는다.
//  ★ 2026-12-15 사용자 요청: 계획과 실적을 '같은 줄' 로 넣는다. 추가 줄은 하나이고, 체크가 없으면 계획 · 체크하면 실적이다.
//     새 줄은 늘 plan:true 로 만든다. plan 이 없는 예전 실적 줄은 체크된 줄로 보이고, 체크를 풀면 plan:true 로 바뀐다(mdtPlanToggle).
//     '체크됐나(=집계하나)' 는 mdtEntryOn 한 곳이 정한다.
//   · planDate = 미리 적은 계획 일자 · date = 실천일 (실천 전에는 비어 있다)
//   · 직접 입력 계획: 실천 체크 = date 에 '체크한 날(오늘)' (사용자 결정). 체크를 풀면 date 를 비운다.
//     단 적을 때 이미 지난 날짜였던 줄(지난 실적을 뒤늦게 적은 것)은 적은 날짜가 그대로 실천일이다(mdtDoneDateOf).
//   · Task · To Do 연동 계획: 연동한 것이 끝나면 실천(date = 완료일). 아직 안 끝난 것도 미리 걸 수 있다.
//   · id = 계획 한 줄의 번호(달력에서 그 줄을 찾는다 — 배열 자리는 지우면 밀린다)
//  실적은 예전 그대로 '일자(date)가 있는 줄' 만 센다. 실천 전 계획은 date 가 비어 있어서
//  옛 앱 · 폰 위젯(MandalartPerf.java)도 세지 않는다. 목표 유형만 값을 일자와 상관없이 보므로
//  실천 전 계획을 따로 뺀다(mdtGoalBest · MandalartPerf 의 goal).
//  ⚠️ 실천하지 않은 계획은 WEEK · CALENDAR 에도 보인다(calpage.js calCollectPlans — 연동 계획은 그 Task · To Do 가 보이므로 뺀다).
function mdtEntryIsPlan(e) { return !!(e && e.plan); }
function mdtTodayKey() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function mdtNewPlanId(a) {
  var used = {};
  (a && Array.isArray(a.resultEntries) ? a.resultEntries : []).forEach(function(e) { if (e && e.id != null) used[e.id] = 1; });
  var id = Date.now() * 100 + Math.floor(Math.random() * 100);
  while (used[id]) id++;
  return id;
}
// 계획 줄 모양 (값은 비워 둔다 — 0 이면 목표 유형이 그 값을 실적으로 읽는다)
function mdtNewPlanEntry(a) { return { plan: true, id: mdtNewPlanId(a), planDate: '', date: '', text: '', value: '' }; }

// 체크된 줄인가 = 실적으로 세는 줄인가
//  · 일자(실천일 · 연동한 것의 완료일)가 있으면 체크
//  · 목표 유형의 예전 실적 줄은 일자 없이 값만으로도 세어 왔다 — 세는 줄은 체크된 것으로 보인다(mdtGoalBest 와 같은 규칙)
function mdtEntryOn(a, e, v) {
  if (!e) return false;
  v = v || mdtEntryView(e);
  if (v.date) return true;
  if (mdtEntryIsPlan(e) || mdtEntryIsLinked(e) || !mdtResultIsGoal(a)) return false;
  return e.value !== '' && e.value !== null && e.value !== undefined;
}
// 예전 실적 줄을 계획 줄로 (체크를 풀거나 체크 없는 줄에 일자를 적을 때)
function mdtEntryMakePlan(a, e) {
  if (mdtEntryIsPlan(e)) return;
  e.plan = true;
  if (e.id === undefined || e.id === null) e.id = mdtNewPlanId(a);
  if (e.planDate === undefined) e.planDate = '';
  if (!mdtResultIsGoal(a) && !(+e.value)) e.value = '';
}
// 체크할 때의 실천일 — 보통은 오늘. 줄을 만든 날보다 이른 날짜를 적은 줄은 지난 실적이므로 그 날짜 그대로.
//  줄을 만든 때는 id 에 들어 있다(mdtNewPlanId = Date.now() * 100 + …).
function mdtDoneDateOf(e) {
  var today = mdtTodayKey(), pd = String((e && e.planDate) || '');
  var made = new Date(Math.floor((+(e && e.id) || 0) / 100));
  if (!mdtDateValid(pd) || isNaN(made.getTime()) || made.getFullYear() < 2020) return today;
  var mk = made.getFullYear() + '-' + String(made.getMonth() + 1).padStart(2, '0') + '-' + String(made.getDate()).padStart(2, '0');
  return pd < mk ? pd : today;
}

// 기록 한 줄의 '보이는 값'. 연동 줄이면 Task·To Do 에서 읽고,
// 지워졌으면 연동할 때 떠 둔 사본을 그대로 보여 준다.
//  kind = 'task' | 'step' (연동 줄) · step 이면 task 는 그 부모 Task
//  계획 줄이면 plan · planDate · done(실천했나 = 일자가 있나) · overdue(계획일이 지났는데 미실천) · show(보일 일자)
function mdtEntryView(e) {
  var v = _mdtEntryViewBase(e);
  v.plan = mdtEntryIsPlan(e);
  v.planDate = v.plan ? String(e.planDate || '') : '';
  v.done = !!v.date;
  v.overdue = v.plan && !v.done && !!v.planDate && v.planDate < mdtTodayKey();
  v.show = v.date || v.planDate;
  return v;
}
function _mdtEntryViewBase(e) {
  var v = { date: (e && e.date) || '', text: (e && e.text) || '', linked: false, missing: false, task: null, step: null, kind: null };
  if (!mdtEntryIsLinked(e)) return v;
  v.linked = true;
  v.kind = e.src;
  var t = mdtFindTask(e.taskId);
  if (mdtEntryIsStep(e)) {
    var s = mdtFindStep(t, e.stepId);
    if (!s) { v.missing = (e.stepId !== null && e.stepId !== undefined); return v; }
    v.task = t; v.step = s;
    v.date = s.completed ? mdtTaskDate(s) : '';   // 완료를 취소하면 실적에서도 빠진다
    v.text = mdtTaskText(s);
    return v;
  }
  if (!t) { v.missing = (e.taskId !== null && e.taskId !== undefined); return v; }
  v.task = t;
  v.date = mdtTaskDone(t) ? mdtTaskDate(t) : '';   // 완료를 취소하면 실적에서도 빠진다
  v.text = mdtTaskText(t);
  return v;
}

// 표시 순서 — 일자 오름차순, 일자가 없는 줄은 뒤로.
//  계획 줄은 실천했으면 실천일, 아니면 계획 일자로 줄을 선다(v.show).
//  ⚠️ 배열 자체는 건드리지 않는다. 행 번호·삭제·수정이 원래 인덱스를 쓰므로
//     정렬 결과에 원래 인덱스(idx)를 달아 함께 넘긴다.
function mdtSortedEntries(a) {
  var e = Array.isArray(a.resultEntries) ? a.resultEntries : [];
  return e.map(function(x, i){ return { idx: i, e: x, v: mdtEntryView(x) }; })
    .sort(function(p, q) {
      var pd = p.v.show, qd = q.v.show;
      if (!pd && !qd) return p.idx - q.idx;
      if (!pd) return 1;
      if (!qd) return -1;
      if (pd === qd) return p.idx - q.idx;
      return pd < qd ? -1 : 1;
    });
}

// 줄 집계 — { open(체크 안 된 줄 = 계획), done(체크된 줄 = 실적), overdue, next(가장 가까운 계획일) }
function mdtPlanStats(a) {
  var s = { open: 0, done: 0, overdue: 0, next: '' };
  var today = mdtTodayKey();
  (Array.isArray(a && a.resultEntries) ? a.resultEntries : []).forEach(function(e) {
    if (!e || (mdtEntryIsLinked(e) && !mdtEntryKey(e))) return;   // 아직 안 고른 연동 줄
    var v = mdtEntryView(e);
    if (mdtEntryOn(a, e, v)) { s.done++; return; }
    s.open++;
    if (v.overdue) s.overdue++;
    else if (v.planDate && v.planDate >= today && (!s.next || v.planDate < s.next)) s.next = v.planDate;
  });
  return s;
}
function mdtPlanStatsText(s) {
  if (!s || !s.open) return '';
  return 'Planned ' + s.open
    + (s.overdue ? ' · overdue ' + s.overdue : '')
    + (s.next ? ' · next ' + s.next.slice(5).replace('-', '/') : '');
}

// 실적 실적치
//  · 누적(n)   cum  = 일자가 입력된 기록의 '개수'
//  · 누적(sum) sum  = 일자가 입력된 기록의 값(value) '합' (2026-12-09)
//  · 목표      goal = 기록의 value 가 목표값을 만족한(이상/미만) '건수'
// (구버전 누적값은 기록이 하나도 없을 때만 보조로 쓴다)
function mdtResultActual(a) {
  var e = Array.isArray(a.resultEntries) ? a.resultEntries : [];
  var rows = e.filter(function(x){ return x && mdtEntryView(x).date; });   // 연동 줄은 Task 완료일
  if (!rows.length && (+a.cumActual || 0) > 0) return +a.cumActual;   // 구버전 누적 보존
  if (mdtResultIsGoal(a)) {
    return rows.filter(function(x){ return mdtValueMeets(a, x.value); }).length;
  }
  if (mdtResultIsSum(a)) {
    // 일자가 없는 줄(아직 안 끝난 연동 줄 포함)은 더하지 않는다 — 누적(n) 이 세지 않는 줄과 같다
    return rows.reduce(function(s, x){ var v = +x.value; return s + (isFinite(v) ? v : 0); }, 0);
  }
  return rows.length;
}
// 실적 유형이 '몇 건'을 채워야 달성인가
//  · 누적 = 목표값(annualTarget)  · 목표 = 조건을 만족한 기록 1건
function mdtResultReq(a) {
  return mdtResultIsGoal(a) ? 1 : (+a.annualTarget || 0);
}

// 소수점 꼬리 자르기 (78.5 는 그대로, 78.500001 은 78.5 로)
function mdtNumTrim(v) { return (Math.round((+v || 0) * 100) / 100) + ''; }

// 목표 유형: 목표에 가장 근접한 실적 값
//  · 이상(gte) → 기록 중 가장 큰 값  · 미만(lt) → 가장 작은 값
//  ⚠️ 값을 적지 않은 행은 세지 않는다 — 일자만 적어 둔 행을 0 으로 읽으면
//     'under' 목표가 입력만으로 달성 처리된다.
function mdtGoalBest(a) {
  var e = Array.isArray(a.resultEntries) ? a.resultEntries : [];
  var vals = [], met = 0;
  e.forEach(function(x) {
    if (!x || x.value === '' || x.value === null || x.value === undefined) return;
    if (!mdtEntryOn(a, x)) return;   // 체크 안 된 줄(계획 · 안 끝난 연동 줄)에 미리 적어 둔 값은 실적이 아니다
    var v = +x.value;
    if (!isFinite(v)) return;
    vals.push(v);
    if (mdtValueMeets(a, v)) met++;
  });
  if (!vals.length) return { has: false, best: 0, met: 0, count: 0 };
  var best = (mdtCompareOf(a) === 'lt') ? Math.min.apply(null, vals) : Math.max.apply(null, vals);
  return { has: true, best: best, met: met, count: vals.length };
}

// 목표 유형 달성률 — 횟수가 아니라 '최근접 값'이 기준이다.
//  · 이상(gte) : 최근접값 ÷ 목표값
//  · 미만(lt)  : 목표값 ÷ 최근접값   (값이 작을수록 목표에 가깝다)
//  둘 다 0~100 으로 자른다. 값이 하나도 없거나 목표값이 0 이면 0%.
function mdtGoalPct(a, best, hasVal) {
  var t = +a.annualTarget || 0;
  if (!hasVal || t <= 0) return 0;
  var r = (mdtCompareOf(a) === 'lt') ? (best <= 0 ? 1 : t / best) : (best / t);
  return Math.max(0, Math.min(100, Math.round(r * 100)));
}
// 습관형 목표 달성에 필요한 수 = 주간 52주 · 일간 365일 × 성공기준% (이 수를 100%로 보고 바 표시)
function mdtHabitReq(a) {
  var thr = Math.max(0, Math.min(100, +a.successThreshold || 0));
  return Math.max(1, Math.ceil((mdtHabitIsDaily(a) ? MDT_HABIT_DAYS : MDT_HABIT_WEEKS) * thr / 100));
}

// action 하나의 달성 현황 { pct(0~100), label, achieved }
//  · 공통: label 은 '실적/목표(단위)' 형식으로 달성현황 칸에 그대로 노출한다.
function mdtActPerf(a, year) {
  if (mdtIsHabit(a)) {
    // 습관: 성공한 주(일간이면 한 날) 수 / 필요한 수 — 후자를 100%로 본다.
    var hs = mdtHabitStat(a, year);
    return { pct: hs.pct, label: hs.done + ' / ' + hs.req + ' ' + hs.unit, achieved: hs.achieved };
  }
  if (mdtResultIsGoal(a)) {
    // 목표: 이 유형이 보고 싶은 것은 '몇 번 달성했나'가 아니라
    //       '목표에 얼마나 가까워졌나'다. 그래서 진행률은 최근접 값으로 재고,
    //       달성 판정만 '조건을 만족한 기록 1건 이상'으로 따로 본다.
    var g    = mdtGoalBest(a);
    var tg   = +a.annualTarget || 0;
    var pctG = mdtGoalPct(a, g.best, g.has);
    var unitG = a.annualUnit ? (' ' + a.annualUnit) : '';
    var labelG = (g.has ? mdtNumTrim(g.best) : '–') + ' / ' + mdtNumTrim(tg) + unitG + ' ' + mdtCompareLabel(a)
      + (g.has && tg > 0 ? ' (' + pctG + '%)' : '')
      + ' · ' + g.met + '×';
    return { pct: pctG, label: labelG, achieved: g.met >= 1 };
  }
  // 누적(n) · 누적(sum): 실적(개수 · 값의 합) ≥ 목표값 → 달성
  var actual = mdtResultActual(a);
  var target = mdtResultReq(a);
  var unit   = a.annualUnit ? (' ' + a.annualUnit) : '';
  var pct = target > 0 ? Math.max(0, Math.min(100, Math.round(actual / target * 100))) : 0;
  var label = mdtNumTrim(actual) + ' / ' + mdtNumTrim(target) + unit + (target > 0 ? ' (' + pct + '%)' : '');
  return { pct: pct, label: label, achieved: target > 0 && actual >= target };
}

// Project 가 '끝났나' — 손으로 체크한 완료(completed) 이거나, 실적으로 달성(achieved)했거나.
//  ⚠️ completed 만 보면 안 된다. Section 관리화면(표)에는 완료 체크가 없고
//     실적이 목표에 닿아 'Met' 배지가 떠도 completed 는 그대로라,
//     만다라트 칸 배경·'달성 n/m' 이 따라오지 않았다(2026-11-03).
function mdtActDone(a, year) {
  if (!a) return false;
  // 이름이 빈 칸은 완료로 세지 않는다 (2026-12-22) — 지난해를 복사해 온 해(엑셀)는 이름을 지워도
  //  completed 가 남아, 빈 칸이 'Done n/m' 에 세어졌다(2027 Side Project 빈 칸 3개).
  if (!(a.text && a.text.trim())) return false;
  if (a.completed) return true;
  var y = year || (typeof currentMdtYear !== 'undefined' && currentMdtYear) || new Date().getFullYear();
  return !!mdtActPerf(a, y).achieved;
}


function calcSgPerf(sg, year) {
  var y = year || (typeof currentMdtYear !== 'undefined' && currentMdtYear) || new Date().getFullYear();
  var acts = sg.actions.filter(function(a){ return a.text && a.text.trim(); });
  var pctSum = 0;
  acts.forEach(function(a) { pctSum += mdtActPerf(a, y).pct; });
  var pct = acts.length ? Math.round(pctSum / acts.length) : 0;
  var done = sg.actions.filter(function(a){ return mdtActDone(a, y); }).length;
  return { pct: pct, sum: 0, target: 0, qStats: [0,0,0,0], achCount: acts.length, done: done, total: sg.actions.length };
}

// 연간 진행 현황 = 전체 Project 수 중 완료한 Project 수
//  · '전체'는 이름을 적어 둔 Project 만 센다 — 빈 칸은 아직 Project 가 아니다.
function calcMdtProjectProgress(m) {
  var total = 0, done = 0;
  (m.subGoals || []).forEach(function(sg) {
    (sg.actions || []).forEach(function(a) {
      if (!a || !a.text || !a.text.trim()) return;
      total++;
      if (mdtActDone(a, m.year)) done++;
    });
  });
  return { done: done, total: total, pct: total ? Math.round(done / total * 100) : 0 };
}

// 연간 목표 입력칸 아래 진행 현황 바
function buildMdtAnnualProgHtml(prog) {
  return '<div class="mdt-annual-prog">'
    + '<div class="mdt-annual-prog-bar"><div class="mdt-annual-prog-fill" style="width:' + prog.pct + '%;"></div></div>'
    + '<div class="mdt-annual-prog-meta">'
    +   '<span class="mdt-annual-prog-txt">Projects ' + prog.done + ' / ' + prog.total + ' done</span>'
    +   '<span class="mdt-annual-prog-pct">' + prog.pct + '%</span>'
    + '</div>'
    + '</div>';
}

function buildMdtPerfDashboard(m) {
  var _order = tlGetSectionOrder(m.year);
  var cardsHtml = _order.map(function(si) {
    var sg = m.subGoals[si]; if (!sg) return '';
    var perf = calcSgPerf(sg, m.year);
    return '<div class="mdt-perf-dash-card tl-dnd-row" data-secidx="' + si + '"'
      + ' ondragover="mdtSecDragOver(event,' + si + ')" ondragleave="tlDragLeave(event)" ondrop="mdtSecDrop(event,' + si + ')"'
      + ' style="border-left:3px solid ' + sg.color + ';" onclick="openSgDetail(' + m.year + ',' + sg.id + ')">'
      + '<span class="tl-drag-handle" draggable="true" title="\ub4dc\ub798\uadf8\ud574 \uc21c\uc11c \ubcc0\uacbd" onclick="event.stopPropagation();" onmousedown="event.stopPropagation();" ondragstart="mdtSecDragStart(event,' + si + ')" ondragend="tlDragEnd(event)">\u283F</span>'
      + '<div class="mdt-perf-dash-head">'
      +   '<span class="mdt-perf-dash-emoji">' + sg.emoji + '</span>'
      +   '<span class="mdt-perf-dash-name">' + escMdt(sg.text) + '</span>'
      +   '<span class="mdt-perf-dash-prog">' + perf.done + '/' + perf.total + '</span>'
      + '</div>'
      + '<div class="mdt-perf-dash-bar"><div class="mdt-perf-dash-fill" style="width:' + perf.pct + '%;background:' + sg.color + ';"></div></div>'
      + '<div class="mdt-perf-dash-foot">'
      +   '<span class="mdt-perf-dash-pct">' + perf.pct + '%</span>'
      + '</div>'
      + '</div>';
  }).join('');

  // #3: 전체실적 창 최상단 연간 목표 입력 (만다라트 중앙에 표시)
  var annualHtml = '<div class="mdt-perf-annual">'
    + '<label class="mdt-perf-annual-label">' + m.year + ' goal</label>'
    + '<input class="mdt-perf-annual-inp" type="text" value="' + escMdt(m.coreGoal.text || '') + '"'
    + ' aria-label="Goal for the year" onchange="saveMdtAnnualGoal(' + m.year + ',this.value)">'
    + buildMdtAnnualProgHtml(calcMdtProjectProgress(m))
    + '</div>';

  return '<div class="mdt-perf-dash">'
    + annualHtml
    + '<div class="mdt-perf-summary-box">'
    +   '<div class="mdt-perf-dash-title">Progress</div>'
    +   '<div class="mdt-perf-dash-list">' + cardsHtml + '</div>'
    + '</div>'
    + '</div>';
}

// #3: 연간 목표 저장 + 만다라트 중앙 셀 즉시 반영
function saveMdtAnnualGoal(year, val) {
  var m = getMdt(year); if (!m) return;
  if (!m.coreGoal) m.coreGoal = { text:'', emoji:'🎯', connections:['','','',''] };
  m.coreGoal.text = (val || '').trim();
  saveMandalarts();
  var textEl = document.querySelector('.mdt-core-text[data-year="' + year + '"]');
  if (textEl) {
    textEl.textContent = m.coreGoal.text;
    mdtAutoFitText();
  }
}

function buildMdtPerfSectionHtml(m, sg) {
  if (!sg.smart) sg.smart = { specific:'', measurable:'', achievable:'', relevant:'', timeBound:'', finalGoal:'' };
  var smartFilled = MDT_SMART_FIELDS.filter(function(f){ return sg.smart[f.key]; }).length;
  var hasFinal = !!sg.smart.finalGoal;
  var smartColor = (smartFilled===5&&hasFinal) ? 'var(--success)' : smartFilled>0 ? 'var(--warning)' : 'var(--text-2)';
  var smartLabel = '&#127919; SMART ' + smartFilled + '/5' + (hasFinal ? ' &#10003;' : '');
  var done  = sg.actions.filter(function(a){ return mdtActDone(a, m.year); }).length;
  var total = sg.actions.length;

  var html = '<div class="mdt-perf-section">'
    + '<div class="mdt-perf-section-head">'
    +   '<button class="mdt-perf-back" onclick="clearMdtSection(' + m.year + ')">&#8592; All</button>'
    +   '<span class="mdt-perf-section-title" style="color:' + sg.color + ';">' + sg.emoji + ' ' + escMdt(sg.text) + '</span>'
    +   '<span class="mdt-perf-section-prog">' + done + '/' + total + '</span>'
    +   '<button class="mdt-smart-open-btn" id="mdt-smart-btn-' + sg.id + '"'
    +     ' onclick="openMdtIdeal(' + m.year + ',' + sg.id + ')" style="color:var(--brand-primary);">Goal</button>'
    + '</div>';

  html += '<div class="mdt-act-cards" id="mdt-act-cards-' + sg.id + '">';

  tlGetActionOrder(sg).forEach(function(aid) {
    var a = sg.actions.find(function(x){ return x.id === aid; }); if (!a) return;
    if (!a.trackingType)     a.trackingType = 'task';
    if (!a.successThreshold) a.successThreshold = 80;
    if (!a.habitLog)         a.habitLog = {};
    if (a.resultMode === 'count' || !a.resultMode) a.resultMode = 'cum';
    if (a.resultMode === 'value') a.resultMode = 'goal';
    if (!a.resultCompare)    a.resultCompare = 'gte';
    if (!a.resultMonths)     a.resultMonths = {};
    if (a.habitWeeklyTarget == null) a.habitWeeklyTarget = 1;
    if (a.annualTarget === undefined) a.annualTarget = 0;
    if (a.annualUnit === undefined)   a.annualUnit = '';
    if (!Array.isArray(a.quarters))   a.quarters = defaultMdtQuarters();
    if (mdtSelectedActId !== null && mdtSelectedActId !== undefined && a.id !== mdtSelectedActId) return;
    html += '<div class="mdt-act-dndwrap tl-dnd-row" data-actid="' + a.id + '"'
      + ' ondragover="mdtActDragOver(event,' + a.id + ')" ondragleave="tlDragLeave(event)" ondrop="mdtActDrop(event,' + m.year + ',' + sg.id + ',' + a.id + ')">'
      + '<span class="tl-drag-handle" draggable="true" title="\ub4dc\ub798\uadf8\ud574 \uc21c\uc11c \ubcc0\uacbd" onclick="event.stopPropagation();" onmousedown="event.stopPropagation();" ondragstart="mdtActDragStart(event,' + a.id + ')" ondragend="tlDragEnd(event)">\u283F</span>'
      + buildActionCard(m, sg, a)
      + '</div>';
  });

  html += '</div></div>';
  return html;
}

// ── 상호작용 ──

function onMdtCardClick(event, year, sgId) {
  if (event.target.closest('[contenteditable="true"]')) return;
  if (event.target.closest('.mdt-inner-cb')) return;
  if (event.target.closest('button')) return;
  selectMdtSection(year, sgId);
}

function toggleMdtAction(year, sgId, actId) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var act = sg.actions.find(function(a){ return a.id === actId; }); if (!act) return;
  act.completed = !act.completed;
  // #4: 메모리만 반영 — 저장 버튼 클릭 시 영구 저장 + 그리드 배경 갱신
  markMdtDirty(year, sgId, actId);
  var card = document.getElementById('mdt-act-card-' + year + '-' + sgId + '-' + actId);
  if (card) card.outerHTML = buildActionCard(m, sg, act);
}

function saveMdtActText(el) {
  var m = getMdt(+el.dataset.year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === +el.dataset.sg; }); if (!sg) return;
  var act = sg.actions.find(function(a){ return a.id === +el.dataset.act; });
  if (act) act.text = el.textContent.trim();
  // #4: 메모리만 반영 (저장 버튼 클릭 시 영구 저장)
  markMdtDirty(+el.dataset.year, +el.dataset.sg, +el.dataset.act);
}

function saveMdtSgText(el) {
  var m = getMdt(+el.dataset.year); if (!m) return;
  if (el.dataset.core) {
    m.coreGoal.text = el.textContent.trim();
  } else {
    var sg = m.subGoals.find(function(s){ return s.id === +el.dataset.sg; });
    if (sg) sg.text = el.textContent.trim();
  }
  saveMandalarts();
}

function saveMdtConn(el) {
  var m = getMdt(+el.dataset.year); if (!m) return;
  if (!m.coreGoal.connections) m.coreGoal.connections = ['','','',''];
  m.coreGoal.connections[+el.dataset.conn] = el.textContent.trim();
  saveMandalarts();
}

// ── 셀 편집 모달 ──

function buildCellModal(headerHtml, currentText, placeholder) {
  var ol = document.createElement('div');
  ol.id = 'mdt-cell-modal-overlay';
  ol.className = 'mdt-cedit-overlay';
  ol.innerHTML =
    '<div class="mdt-cedit-modal">'
    + '<div class="mdt-cedit-header">'
    +   '<div class="mdt-cedit-ctx">'+headerHtml+'</div>'
    +   '<button class="mdt-cedit-close" onclick="document.getElementById(\'mdt-cell-modal-overlay\').remove()">&#10005;</button>'
    + '</div>'
    + '<div class="mdt-cedit-body">'
    +   '<input id="mdt-cedit-input" class="mdt-cedit-input" type="text"'
    +     ' placeholder="'+placeholder+'" autocomplete="off">'
    +   ''
    + '</div>'
    + '<div class="mdt-cedit-footer">'
    +   '<button class="mdt-cedit-cancel-btn" id="mdt-cedit-cancel">Cancel</button>'
    +   '<button class="mdt-cedit-save-btn" id="mdt-cedit-save">Save</button>'
    + '</div>'
    + '</div>';
  var existing = document.getElementById('mdt-cell-modal-overlay');
  if (existing) existing.remove();
  document.body.appendChild(ol);
  var input = document.getElementById('mdt-cedit-input');
  input.value = currentText || '';
  setTimeout(function(){ input.focus(); input.select(); }, 30);
  return { overlay: ol, input: input };
}

function openMdtCellEdit(year, sgId, actId) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var act = sg.actions.find(function(a){ return a.id === actId; }); if (!act) return;

  var badge = '<span class="mdt-cedit-sg-badge" style="background:'+sg.color+'22;color:'+sg.color+';">'
    + sg.emoji+' '+escMdt(sg.text)+'</span>';
  var modal = buildCellModal(badge, act.text, '');
  var ol = modal.overlay, input = modal.input;

  function doSave() {
    act.text = input.value.trim();
    saveMandalarts();
    var textEl = document.querySelector('.mdt-inner-text[data-year="'+year+'"][data-sg="'+sgId+'"][data-act="'+actId+'"]');
    if (textEl) {
      textEl.textContent = act.text;
      textEl.classList.toggle('mdt-cell-empty', !act.text);
    }
    // 진행률 업데이트
    var done = sg.actions.filter(function(a){ return mdtActDone(a, year); }).length;
    var progEl = document.getElementById('mdt-prog-'+year+'-'+sgId);
    if (progEl) progEl.textContent = done+'/'+sg.actions.length;
    ol.remove();
  }
  input.addEventListener('keydown', function(e) {
    if (e.key === 'Enter')  { e.preventDefault(); doSave(); }
    if (e.key === 'Escape') { ol.remove(); }
  });
  document.getElementById('mdt-cedit-save').onclick   = doSave;
  document.getElementById('mdt-cedit-cancel').onclick = function(){ ol.remove(); };
  ol.addEventListener('click', function(e){ if (e.target === ol) ol.remove(); });
}

function openMdtCoreEdit(year) {
  var m = getMdt(year); if (!m) return;

  var badge = '<span class="mdt-cedit-sg-badge" style="background:rgba(139,92,246,0.15);color:#a78bfa;">Core goal</span>';
  var modal = buildCellModal(badge, m.coreGoal.text, year+'');
  var ol = modal.overlay, input = modal.input;

  function doSave() {
    m.coreGoal.text = input.value.trim();
    saveMandalarts();
    var textEl = document.querySelector('.mdt-core-text[data-year="'+year+'"]');
    if (textEl) textEl.textContent = m.coreGoal.text;
    ol.remove();
  }
  input.addEventListener('keydown', function(e) {
    if (e.key === 'Enter')  { e.preventDefault(); doSave(); }
    if (e.key === 'Escape') { ol.remove(); }
  });
  document.getElementById('mdt-cedit-save').onclick   = doSave;
  document.getElementById('mdt-cedit-cancel').onclick = function(){ ol.remove(); };
  ol.addEventListener('click', function(e){ if (e.target === ol) ol.remove(); });
}

// ── 실적 관리 (인라인 테이블) ──

var MDT_AGENCY_COLORS = {
  '자체':  { bg:'rgba(60,90,55,0.75)',  text:'#a3d99a' },
  '감사원':{ bg:'rgba(120,65,20,0.75)', text:'#f0ac6a' },
  '기후부':{ bg:'rgba(20,90,110,0.75)', text:'#80cce8' },
  '권익위':{ bg:'rgba(25,65,110,0.75)', text:'#80aaec' },
  '국조실':{ bg:'rgba(90,50,100,0.75)', text:'#d0a0ec' },
};
var MDT_AGENCY_PAL = [
  {bg:'rgba(60,90,55,0.75)', text:'#a3d99a'},
  {bg:'rgba(120,65,20,0.75)',text:'#f0ac6a'},
  {bg:'rgba(20,90,110,0.75)',text:'#80cce8'},
  {bg:'rgba(25,65,110,0.75)',text:'#80aaec'},
  {bg:'rgba(90,50,100,0.75)',text:'#d0a0ec'},
  {bg:'rgba(30,90,70,0.75)', text:'#80d4b8'},
];

function getMdtAgencyColor(name) {
  if (MDT_AGENCY_COLORS[name]) return MDT_AGENCY_COLORS[name];
  var h=0; for (var i=0;i<name.length;i++) h+=name.charCodeAt(i);
  return MDT_AGENCY_PAL[h % MDT_AGENCY_PAL.length];
}

function openSgDetail(year, sgId) {
  var m  = getMdt(year);
  var sg = m ? m.subGoals.find(function(s){ return s.id === sgId; }) : null;
  if (!sg) return;
  sg.actions.forEach(function(a) {
    if (!a.recYear) a.recYear = m.year;
    if (a.weight === undefined) a.weight = 0;
    if (!Array.isArray(a.agencies)) a.agencies = [];
    if (!a.mainTasks) a.mainTasks = '';
    if (!a.evalIndicators) a.evalIndicators = '';
    if (!a.midtermNote) a.midtermNote = '';
  });
  var content = document.getElementById('page-content');
  if (content) {
    content.innerHTML = buildSgDetailHtml(m, sg);
    // 세부 실적 관리 표: 컬럼 너비 드래그 조정 (localStorage 'mdtGridColW'에 저장 → 유지)
    var _gt = content.querySelector('.mdt-grid-table');
    if (_gt && typeof TLColResize !== 'undefined') TLColResize.table(_gt, 'mdtGridColW');
  }
}

function closeSgDetail() { renderMdtView(); }

// 세부 실적 관리 페이지 저장 버튼
//  - 편집 중이던 셀(contenteditable/input/select)의 변경을 메모리에 반영한 뒤 영구 저장
//  - saveActF 계열이 '메모리만 반영'이라, 이 버튼에서 saveMandalarts()로 확정 저장한다
function saveSgDetail(year, sgId) {
  // 포커스가 남아있는 셀의 onblur/onchange를 먼저 실행시켜 편집값을 메모리에 반영
  if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
  if (typeof saveMandalarts === 'function') saveMandalarts();
  // 이 섹션 액션들의 dirty 상태 정리
  var m = (typeof getMdt === 'function') ? getMdt(year) : null;
  var sg = m ? m.subGoals.find(function(s){ return s.id === sgId; }) : null;
  if (sg) sg.actions.forEach(function(a){ delete mdtDirtyCards[mdtCardKey(year, sgId, a.id)]; });
  if (typeof updateCategoryCounts === 'function') updateCategoryCounts();
  if (typeof renderHomeHabitWidget === 'function') renderHomeHabitWidget();
  // 버튼 피드백 + 토스트
  var btn = document.getElementById('mdt-detail-save-btn');
  if (btn) { var t = btn.innerHTML; btn.innerHTML = '\u2713 Saved'; setTimeout(function(){ btn.innerHTML = t; }, 1200); }
  mdtToast('Saved');
}

// 간단 토스트 (기존 .nb-toast 스타일 재사용)
function mdtToast(msg) {
  var old = document.getElementById('nb-toast'); if (old) old.remove();
  var t = document.createElement('div');
  t.id = 'nb-toast'; t.className = 'nb-toast'; t.textContent = msg;
  document.body.appendChild(t);
  requestAnimationFrame(function(){ t.classList.add('show'); });
  setTimeout(function(){ t.classList.remove('show'); setTimeout(function(){ if (t.parentNode) t.remove(); }, 300); }, 1600);
}

function openMdtSmart(year, sgId) {
  var m  = getMdt(year);
  var sg = m ? m.subGoals.find(function(s){ return s.id === sgId; }) : null;
  if (!sg) return;
  if (!sg.smart) sg.smart = { specific:'', measurable:'', achievable:'', relevant:'', timeBound:'', finalGoal:'' };

  var fieldsHtml = '<div class="smart-checks-row">' + MDT_SMART_FIELDS.map(function(f) {
    var checked = sg.smart[f.key] ? ' checked' : '';
    return '<label class="smart-check">'
      + '<input type="checkbox" id="mdt-smart-'+f.key+'"'+checked+'>'
      + '<span class="smart-icon">'+f.icon+'</span>'
      + '<span class="smart-label">'+f.label+'</span>'
      + '</label>';
  }).join('') + '</div>';

  var overlay = document.createElement('div');
  overlay.id = 'mdt-smart-overlay';
  overlay.className = 'lw-modal-overlay';
  overlay.innerHTML = '<div class="lw-modal smart-modal">'
    + '<div class="lw-modal-header">'
    + '<span>'+sg.emoji+' '+escMdt(sg.text)+' — SMART goal</span>'
    + '<button class="lw-modal-close" onclick="document.getElementById(\'mdt-smart-overlay\').remove()">&#10005;</button>'
    + '</div>'
    + '<div class="smart-fields-wrap">'
    + fieldsHtml
    + '<div class="smart-divider"></div>'
    + '<div class="smart-field smart-final-field">'
    + '<div class="smart-field-header">'
    + '<span class="smart-icon">&#127942;</span>'
    + '<span class="smart-label" style="color:var(--warning);">Final goal</span>'
    + ''
    + '</div>'
    + '<textarea class="smart-textarea smart-final-ta" id="mdt-smart-finalGoal" aria-label="Final goal">'+escMdt(sg.smart.finalGoal||'')+'</textarea>'
    + '</div>'
    + '</div>'
    + '<div class="lw-modal-footer">'
    + '<button class="lw-modal-save" onclick="saveMdtSmart('+year+','+sgId+')">Save</button>'
    + '<button class="lw-modal-cancel" onclick="document.getElementById(\'mdt-smart-overlay\').remove()">Cancel</button>'
    + '</div>'
    + '</div>';
  document.body.appendChild(overlay);
}

function saveMdtSmart(year, sgId) {
  var m  = getMdt(year);
  var sg = m ? m.subGoals.find(function(s){ return s.id === sgId; }) : null;
  if (!sg) return;
  if (!sg.smart) sg.smart = {};
  MDT_SMART_FIELDS.forEach(function(f) {
    var cb = document.getElementById('mdt-smart-'+f.key);
    if (cb) sg.smart[f.key] = cb.checked;
  });
  var finalTa = document.getElementById('mdt-smart-finalGoal');
  if (finalTa) sg.smart.finalGoal = finalTa.value.trim();
  saveMandalarts();
  var ol = document.getElementById('mdt-smart-overlay');
  if (ol) ol.remove();
  // 실적 페이지 헤더 갱신
  var smartBtn = document.getElementById('mdt-smart-btn-'+sgId);
  if (smartBtn) {
    var filled = MDT_SMART_FIELDS.filter(function(f){ return sg.smart[f.key]; }).length;
    var hasFinal = !!sg.smart.finalGoal;
    smartBtn.textContent = '🎯 SMART ' + filled + '/5' + (hasFinal ? ' ✓' : '');
    smartBtn.style.color = (filled===5&&hasFinal) ? 'var(--success)' : filled>0 ? 'var(--warning)' : 'var(--text-2)';
  }
}

function openMdtIdeal(year, sgId) {
  var m  = getMdt(year);
  var sg = m ? m.subGoals.find(function(s){ return s.id === sgId; }) : null;
  if (!sg) return;
  var idx = m.subGoals.findIndex(function(s){ return s.id === sgId; });

  // Life Wheel \uc758 \uac19\uc740 \uc601\uc5ed\uc5d0\uc11c Goal(= smart.finalGoal)\uacfc Ideal \uc744 \ud568\uaed8 \uac00\uc838\uc628\ub2e4.
  //  \uc774 \ucc3d\uc758 \uc81c\ubaa9\uc774 '\ubaa9\ud45c'\uc778\ub370 \uc815\uc791 Goal \uc774 \uc548 \ubcf4\uc774\ub358 \ubb38\uc81c\ub97c \uc5ec\uae30\uc11c \ud574\uacb0\ud55c\ub2e4.
  var ideal = '', goal = '';
  var secName = sg.text || '';
  if (typeof getLwYear === 'function') {
    var lw = getLwYear(year);
    if (lw && lw.sections && lw.sections[idx]) {
      var lwSec = lw.sections[idx];
      ideal = lwSec.ideal || '';
      goal  = (lwSec.smart && lwSec.smart.finalGoal) || '';
      if (lwSec.name) secName = lwSec.name;
    }
  }
  // Life Wheel \uc5d0 \uc5c6\uc73c\uba74 \ub9cc\ub2e4\ub77c\ud2b8 Section \uc790\uccb4\uc758 SMART \ucd5c\uc885\ubaa9\ud45c\ub85c \ud3f4\ubc31
  if (!goal && sg.smart && sg.smart.finalGoal) goal = sg.smart.finalGoal;

  // 2026-11-27 사용자 요청: 칸을 상자로 나누고, 이름표는 영어만(한글 설명 · 이모지 없음). 비어 있으면 '—'.
  function _box(label, src, text) {
    return '<section class="mdt-goal-box">'
      + '<div class="mdt-goal-box-head"><span class="mdt-goal-box-label">' + label + '</span><span class="mdt-goal-box-src">' + src + '</span></div>'
      + (text ? '<div class="mdt-goal-box-text">' + escMdt(text) + '</div>' : '<div class="mdt-goal-box-text is-empty">\u2014</div>')
      + '</section>';
  }
  var body = _box('Goal', 'Life Wheel', goal) + _box('Ideal', 'Life Wheel', ideal);

  var overlay = document.createElement('div');
  overlay.id = 'mdt-ideal-overlay';
  overlay.className = 'lw-modal-overlay';
  overlay.onclick = function(e){ if (e.target === overlay) overlay.remove(); };
  overlay.innerHTML = '<div class="lw-modal smart-modal mdt-goal-modal">'
    + '<div class="lw-modal-header">'
    + '<span class="mdt-goal-title"><b>Goal</b><span class="mdt-goal-sec" style="color:' + (sg.color || 'inherit') + ';">' + escMdt(secName) + '</span></span>'
    + '<button class="lw-modal-close" aria-label="Close" onclick="document.getElementById(\'mdt-ideal-overlay\').remove()">&#10005;</button>'
    + '</div>'
    + '<div class="mdt-goal-boxes">'
    + body
    + '</div>'
    + '<div class="lw-modal-footer">'
    + '<button class="lw-modal-cancel" onclick="document.getElementById(\'mdt-ideal-overlay\').remove()">Close</button>'
    + '</div>'
    + '</div>';
  document.body.appendChild(overlay);
}

// ── Section의 Project 관리화면 (그리드 형태) ──
//  구분항목: Project | 유형(실적 횟수·목표값 / 습관 일간·주간) | 목표 | 관리지표 | 달성현황 | 메모
function buildSgDetailHtml(m, sg) {
  if (!sg.smart) sg.smart = { specific:'', measurable:'', achievable:'', relevant:'', timeBound:'', finalGoal:'' };
  var perf = calcSgPerf(sg, m.year);

  var html = '<div class="mdt-detail-wrap">'
    + '<div class="mdt-detail-top">'
    + '<button class="mdt-back-btn" onclick="closeSgDetail()">&#8592; Mandalart</button>'
    + '<div class="mdt-detail-actions">'
    + '<button class="mdt-smart-open-btn" id="mdt-smart-btn-'+sg.id+'"'
    + ' onclick="openMdtIdeal('+m.year+','+sg.id+')" style="color:var(--brand-primary);">Goal</button>'
    + '<button class="mdt-detail-save-btn" id="mdt-detail-save-btn" onclick="saveSgDetail('+m.year+','+sg.id+')">Save</button>'
    + '</div>'
    + '</div>'
    // 섹션 헤더 + 연간목표 실적 요약
    // [개선1] 가로 4등분: 왼쪽 1/4 = 이모지+SECTION명 / 나머지 3/4 = 진행현황 바 · 연간실적 % · 달성현황
    + '<div class="mdt-detail-hero mdt-detail-hero--split" style="border-left:4px solid '+sg.color+';">'
    +   '<div class="mdt-hero-title">'
    +     '<span class="mdt-hero-emoji">'+sg.emoji+'</span>'
    +     '<span class="mdt-hero-name" style="color:'+sg.color+';">'+escMdt(sg.text || ('Section '+sg.id))+'</span>'
    +   '</div>'
    +   '<div class="mdt-hero-perf">'
    +     '<div class="mdt-perf-dash-bar mdt-hero-bar"><div class="mdt-perf-dash-fill" style="width:'+perf.pct+'%;background:'+sg.color+';"></div></div>'
    +     '<span class="mdt-hero-pct">'+m.year+' results <b>'+perf.pct+'%</b></span>'
    +     '<span class="mdt-hero-count">Done '+perf.done+'/'+perf.total+'</span>'
    +   '</div>'
    + '</div>'
    + '<div class="mdt-grid-table-wrap">'
    + '<table class="mdt-grid-table">'
    + '<thead><tr>'
    + '<th class="mgt-th-drag"></th>'
    + '<th class="mgt-th-proj" data-cr-key="proj">Project</th>'
    + '<th class="mgt-th-type" data-cr-key="type">Type</th>'
    // Plan(goalText) 칸은 2026-12-20 사용자 요청으로 없앴다 — 적힌 글은 Memo 로 옮긴다(mdtMovePlanToMemo)
    + '<th class="mgt-th-perf" data-cr-key="perf">Progress</th>'
    + '<th class="mgt-th-memo" data-cr-key="memo">Memo</th>'
    + '</tr></thead><tbody>';

  // [개선2] 드래그 순서(actionOrder)대로 Project 행 렌더 — SECTION 내 순서 변경 지원
  tlGetActionOrder(sg).forEach(function(actId) {
    var a = sg.actions.find(function(x){ return x.id === actId; });
    if (!a) return;
    if (!a.trackingType)     a.trackingType = 'task';
    if (!a.achieveType)      a.achieveType = 'cum';
    if (!a.habitFreq)        a.habitFreq = 'weekly';
    if (!a.successThreshold) a.successThreshold = 80;
    if (!a.habitLog)         a.habitLog = {};
    if (a.resultMode === 'count' || !a.resultMode) a.resultMode = 'cum';
    if (a.resultMode === 'value') a.resultMode = 'goal';
    if (!a.resultCompare)    a.resultCompare = 'gte';
    if (!a.resultMonths)     a.resultMonths = {};
    if (a.habitWeeklyTarget == null) a.habitWeeklyTarget = 1;
    html += buildMdtGridRow(m, sg, a);
  });

  html += '</tbody></table></div></div>';
  return html;
}

// ============================================================
//  유형 — 실적(누적 n · 누적 sum · 목표) · 습관(주간 · 일간)
//  ------------------------------------------------------------
//  trackingType 의 'task'(실적) / 'habit'(습관) 두 갈래를 그대로 쓰고,
//  그 아래 갈래는 실적이 resultMode, 습관이 habitUnit 으로 정한다.
//  ⚠️ habit.js · home.js 가 trackingType==='habit' 으로 습관을 고르므로
//     이 축은 건드리지 않는다.
//
//   실적(누적(n))   resultMode='cum'  : 일자 기록의 '개수'      ≥ annualTarget → 달성
//   실적(누적(sum)) resultMode='sum'  : 일자 기록의 값(value) 합 ≥ annualTarget → 달성 (2026-12-09)
//                                      ⚠️ 옛 앱 · 옛 APK 는 'sum' 을 모르므로 누적(n) 으로 센다(지우지는 않는다)
//   실적(목표) resultMode='goal' : 기록마다 value 를 annualTarget 과 견줘
//                                 (resultCompare: gte 이상 / lt 미만)
//                                 조건을 만족한 기록이 1건 이상 → 달성
//                                 진행률(%)은 건수가 아니라 목표에 가장 근접한 값
//   습관(주간) habitUnit 없음·'week' : 그 주 한 날 수 ≥ habitWeeklyTarget → 그 주 달성
//                                     달성 주 수 ≥ 52 × successThreshold%  → 최종 달성
//   습관(일간) habitUnit='day'       : 한 날 수 ≥ 365 × successThreshold%   → 최종 달성 (2026-12-15)
// ============================================================
var MDT_TYPES = [
  { val:'result-cum',  group:'Result', label:'Count',   tracking:'task',  mode:'cum'  },
  { val:'result-sum',  group:'Result', label:'Sum', tracking:'task',  mode:'sum'  },
  { val:'result-goal', group:'Result', label:'Target',    tracking:'task',  mode:'goal' },
  { val:'habit-week',  group:'Habit',  label:'Weekly', opt:'Weekly habit', tracking:'habit', mode:'week' },
  { val:'habit-day',   group:'Habit',  label:'Daily',  opt:'Daily habit',  tracking:'habit', mode:'day'  }
];
function mdtTypeDef(val) {
  for (var i = 0; i < MDT_TYPES.length; i++) if (MDT_TYPES[i].val === val) return MDT_TYPES[i];
  return MDT_TYPES[0];
}
// action → 유형 값. 구버전 값(count/value)도 모두 여기로 모인다.
function mdtActTypeVal(a) {
  if (a.trackingType === 'habit') return mdtHabitIsDaily(a) ? 'habit-day' : 'habit-week';
  if (a.resultMode === 'sum') return 'result-sum';
  return (a.resultMode === 'goal' || a.resultMode === 'value') ? 'result-goal' : 'result-cum';
}
function mdtIsHabit(a)       { return a.trackingType === 'habit'; }
function mdtResultIsGoal(a)  { return a.trackingType !== 'habit' && mdtActTypeVal(a) === 'result-goal'; }
function mdtResultIsSum(a)   { return a.trackingType !== 'habit' && mdtActTypeVal(a) === 'result-sum'; }
// 실적 입력 표의 갈래 — 'cum'(일자·내용) · 'sum'(+ 값) · 'goal'(+ 값 · 판정)
function mdtResultMode(a)    { return mdtResultIsGoal(a) ? 'goal' : (mdtResultIsSum(a) ? 'sum' : 'cum'); }
// 목표 유형의 비교 방향 — 'gte'(이상) 기본, 'lt'(미만)
function mdtCompareOf(a) { return (a.resultCompare === 'lt') ? 'lt' : 'gte'; }
function mdtCompareLabel(a) { return mdtCompareOf(a) === 'lt' ? 'under' : 'or more'; }
// 값 하나가 목표를 만족하는가
function mdtValueMeets(a, v) {
  var t = +a.annualTarget || 0;
  return (mdtCompareOf(a) === 'lt') ? (+v || 0) < t : (+v || 0) >= t;
}
// 유형 이름표 ('Result · Count' / 'Result · Sum' / 'Result · Target' / 'Habit · Weekly' / 'Habit · Daily')
function mdtTypeLabel(a) {
  var t = mdtTypeDef(mdtActTypeVal(a));
  return t.group ? (t.group + ' · ' + t.label) : t.label;
}

// 유형 선택 드롭다운 (그리드 · 실적 패널 공용 — 한 곳에서만 고치면 되도록)
//  Result · Habit 두 묶음(optgroup). 닫힌 칸에는 묶음 이름이 안 보이므로 습관은 'Weekly habit' 처럼 적는다(opt).
function mdtTypeSelectHtml(year, sgId, actId, tv) {
  var opts = '';
  var grouped = MDT_TYPES.filter(function(t){ return t.group; });
  var flat    = MDT_TYPES.filter(function(t){ return !t.group; });
  var seen = {};
  grouped.forEach(function(t) {
    if (seen[t.group]) return;
    seen[t.group] = 1;
    opts += '<optgroup label="' + t.group + '">'
      + grouped.filter(function(x){ return x.group === t.group; }).map(function(x) {
          return '<option value="' + x.val + '"' + (tv === x.val ? ' selected' : '') + '>' + (x.opt || x.label) + '</option>';
        }).join('')
      + '</optgroup>';
  });
  flat.forEach(function(t) {
    opts += '<option value="' + t.val + '"' + (tv === t.val ? ' selected' : '') + '>' + t.label + '</option>';
  });
  return '<select class="mgt-type-sel" onchange="mdtSetActType(' + year + ',' + sgId + ',' + actId + ',this.value)">'
    + opts + '</select>';
}

// 유형 선택 변경 (그리드/실적 패널 공용)
function mdtSetActType(year, sgId, actId, val) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  var t = mdtTypeDef(val);
  if (t.tracking === 'habit') { a.trackingType = 'habit'; a.habitFreq = 'weekly'; a.habitUnit = t.mode; }
  else                        { a.trackingType = 'task';  a.achieveType = 'result'; a.resultMode = t.mode; }
  if (!Array.isArray(a.resultEntries)) a.resultEntries = [];
  if (!a.resultCompare) a.resultCompare = 'gte';
  saveMandalarts();
  if (document.querySelector('.mdt-grid-table')) openSgDetail(year, sgId);
  else _mdtRerenderActCard(year, sgId, actId);
  if (document.getElementById('mdt-perf-modal-overlay')) mdtRenderPerfModalBody(year, sgId, actId);   // 실적 창의 Weekly/Daily 에서 바꿨을 때
  if (typeof renderHomeHabitWidget === 'function') renderHomeHabitWidget();
}

// year·sgId·actId 로 action 하나 집기 (같은 코드가 여러 번 나와서 모았다)
function mdtFindAction(year, sgId, actId) {
  var m = getMdt(year); if (!m) return null;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return null;
  return sg.actions.find(function(x){ return x.id === actId; }) || null;
}

// 누적 실적 저장
function mdtSaveCum(year, sgId, actId, val) {
  saveActF(year, sgId, actId, 'cumActual', +val || 0);
  saveMandalarts();
  openSgDetail(year, sgId);
}

// 실적형: 12월 달성 여부 토글
function mdtToggleResultDone(year, sgId, actId) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  a.completed = !a.completed;
  if (!a.resultMonths) a.resultMonths = {};
  a.resultMonths[12] = a.completed;
  saveMandalarts();
  if (document.querySelector('.mdt-grid-table')) openSgDetail(year, sgId);
  else _mdtRerenderActCard(year, sgId, actId);
  refreshMdtGridForAction(year, sgId, actId);
}

// Section 표 Progress 칸의 'Marked done ✕' — 손으로 켠 완료만 푼다 (2026-12-22, 사용자 요청)
//  실적으로 달성한 것은 그대로 Done 이다. 예전 12월 달성 표시(resultMonths[12]=1)도 함께 내려야
//  카드 화면의 12월 칸이 '달성' 으로 남지 않는다.
function mdtClearManualDone(year, sgId, actId) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a || !a.completed) return;
  a.completed = false;
  if (a.resultMonths && a.resultMonths[12] === 1) delete a.resultMonths[12];
  saveMandalarts();
  if (document.querySelector('.mdt-grid-table')) openSgDetail(year, sgId);
  else _mdtRerenderActCard(year, sgId, actId);
  refreshMdtGridForAction(year, sgId, actId);
}

// 실적형: 월별 달성 여부 토글 (12월 = 그 해 성공 판단)
function mdtToggleResultMonth(year, sgId, actId, month) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  if (!a.resultMonths) a.resultMonths = {};
  a.resultMonths[month] = ((a.resultMonths[month] || 0) + 1) % 3;   // 0→1(달성)→2(실패)→0
  if (month === 12) a.completed = (a.resultMonths[12] === 1);       // 12월 달성 = 연 성공
  saveMandalarts();
  if (document.querySelector('.mdt-grid-table')) openSgDetail(year, sgId);
  else _mdtRerenderActCard(year, sgId, actId);
  refreshMdtGridForAction(year, sgId, actId);
}

// 실적형: 1~12월 월별 달성 배지 (클릭 시 초록으로 달성 표시, 12월은 연 성공 판단)
function mdtResultMonthsHtml(yr, sgId, a) {
  if (!a.resultMonths) a.resultMonths = {};
  if (a.resultMonths[12] == null && a.completed) a.resultMonths[12] = 1; // 기존 데이터 마이그레이션
  var cells = '';
  for (var mo = 1; mo <= 12; mo++) {
    var st = a.resultMonths[mo] || 0;                 // 0 없음 · 1 달성 · 2 실패
    var cls = (st === 1 ? ' on' : (st === 2 ? ' fail' : ''));
    var isDec = (mo === 12);
    cells += '<button type="button" class="mgt-month-badge' + (isDec ? ' is-dec' : '') + cls + '"'
      + ' title="' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][mo - 1] + (isDec ? ' · year result' : '') + '"'
      + ' onclick="mdtToggleResultMonth(' + yr + ',' + sgId + ',' + a.id + ',' + mo + ')">' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][mo - 1] + '</button>';
  }
  return '<div class="mgt-month-grid">' + cells + '</div>';
}

// ── Plan(goalText) 칸 없앰 (2026-12-20, 사용자 요청: "plan 칸 제거, 들어 있는 내역은 memo 로 옮겨서 유지") ──
//  예전 Section 표의 Plan 칸(목표 글) 은 그리지 않는다. 적혀 있던 글은 Memo 맨 위로 옮기고 goalText 는 '' 로 비운다.
//   · Memo 가 비어 있으면 Plan 글이 그대로 Memo 가 된다. Memo 에 이미 같은 글이 들어 있으면 덧붙이지 않고 비우기만 한다.
//   · goalText 칸 자체는 '' 로 남긴다 — 옛 앱 loadMandalarts 가 없으면 '' 로 다시 만들어 서버에 올리므로.
//   · 서버 값을 다 받은 뒤에만 돈다(firestore-sync.js _checkFirstSynced). 낡은 로컬 값으로 옮기면
//     다른 기기가 그사이 고친 Memo 를 덮을 수 있다(같은 칸을 양쪽이 고친 것이 되어 나중 것이 이긴다).
//   · 이미 옮겼으면 아무것도 쓰지 않는다. 옛 앱(새 APK 전의 폰 · 태블릿)에서 Plan 칸에 새로 적으면 다음 접속 때 옮겨진다.
function mdtMovePlanToMemo() {
  // 메모리 사본을 쓴다 — 원격 반영 때 동기화가 저장 전 수정까지 합쳐 다시 읽어 둔 값이다(_reloadModule). 비어 있을 때만 읽는다.
  if (!mandalarts || !mandalarts.length) loadMandalarts();
  var r = { moved: 0, kept: 0 };   // moved = Memo 에 붙임 · kept = Memo 에 이미 있었거나 빈칸뿐이라 비우기만
  (mandalarts || []).forEach(function(m) {
    (m.subGoals || []).forEach(function(sg) {
      (sg.actions || []).forEach(function(a) {
        if (!a || typeof a.goalText !== 'string' || a.goalText === '') return;
        var plan = a.goalText.trim();
        var memo = typeof a.memo === 'string' ? a.memo : '';
        if (plan && memo.indexOf(plan) < 0) { a.memo = memo.trim() ? plan + '\n' + memo : plan; r.moved++; }
        else r.kept++;
        a.goalText = '';
      });
    });
  });
  if (r.moved || r.kept) saveMandalarts();
  return r;
}

// 그리드 셀: 달성현황 — 실적/목표(단위) 요약 + 진행바. 바(칸)를 누르면 실적 입력 창이 뜬다.
function mdtPerfCellHtml(m, sg, a) {
  var yr = m.year, sgId = sg.id;
  var perf = mdtActPerf(a, yr);
  var ps = mdtIsHabit(a) ? null : mdtPlanStats(a);   // 계획은 실적형에만 있다
  return '<div class="mgt-perf-wrap" onclick="mdtOpenPerfModal(' + yr + ',' + sgId + ',' + a.id + ')" title="Results and plans">'
    + '<div class="mgt-perf-summary">' + escMdt(perf.label)
    +   (a.completed && a.text && a.text.trim()
          // 손으로 켠 완료 — 표에서 보이지 않아 칸이 왜 칠해졌는지 알 수 없었다(2026-12-22). 누르면 푼다.
          ? ' <span class="mgt-perf-badge-sq on mgt-manual-done" role="button" title="Marked done by hand (not by results) — click to clear"'
            + ' onclick="event.stopPropagation();mdtClearManualDone(' + yr + ',' + sgId + ',' + a.id + ')">Marked done ✕</span>'
          : (perf.achieved ? ' <span class="mgt-perf-badge-sq on">Done</span>' : ''))
    + '</div>'
    + '<div class="mdt-perf-dash-bar mgt-perf-clickbar"><div class="mdt-perf-dash-fill" style="width:' + perf.pct + '%;background:' + sg.color + ';"></div></div>'
    + (ps && ps.open ? '<div class="mgt-plan-sum' + (ps.overdue ? ' is-late' : '') + '">' + escMdt(mdtPlanStatsText(ps)) + '</div>' : '')
    + '</div>';
}

// ============================================================
//  📥 실적 입력 모달 (달성현황 바 클릭 → 새 창)
//   · 실적(횟수)   : 목표값·단위 + [일자·내용] 표 — 기록 '개수'가 실적
//   · 실적(목표값) : 위에 [값] 칸이 하나 더 — 목표에 가장 근접한 값이 진행률
//   · 습관(주간)   : 주 N회 · 성공기준% + 1~12월 날짜 달력 — 그 주 한 '날 수'로 주 판정
//   · 습관(일간)   : 성공기준% + 같은 달력 — 365일 중 한 날 수로 판정
// ============================================================
function mdtOpenPerfModal(year, sgId, actId) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  var old = document.getElementById('mdt-perf-modal-overlay'); if (old) old.remove();
  var isHabit = (a.trackingType === 'habit');
  var title = (a.text && a.text.trim()) ? a.text : ('Project ' + a.id);
  var html = '<div class="mdt-proj-overlay" id="mdt-perf-modal-overlay" onclick="if(event.target===this)mdtClosePerfModal()">'
    + '<div class="mdt-proj-modal mdt-perf-modal">'
    +   '<div class="mdt-proj-modal-header" style="border-bottom:3px solid ' + sg.color + ';">'
    +     '<div class="mdt-proj-modal-title"><span style="font-size:22px;">' + sg.emoji + '</span>'
    +       '<span>' + escMdt(title) + '</span>'
    +       '<span class="mdt-perf-modal-tag">' + mdtTypeLabel(a) + '</span></div>'
    +     '<button class="mdt-proj-close" onclick="mdtClosePerfModal()">✕</button>'
    +   '</div>'
    +   '<div class="mdt-proj-modal-body" id="mdt-perf-modal-body"></div>'
    +   '<div class="mdt-proj-modal-footer">'
    +     '<button class="mdt-proj-save" onclick="mdtClosePerfModal()" style="background:' + sg.color + ';">Close</button>'
    +   '</div>'
    + '</div></div>';
  document.body.insertAdjacentHTML('beforeend', html);
  _mdtPerfModalCtx = { year: year, sgId: sgId, actId: actId };
  mdtRenderPerfModalBody(year, sgId, actId);
}
var _mdtPerfModalCtx = null;

function mdtClosePerfModal() {
  var el = document.getElementById('mdt-perf-modal-overlay'); if (el) el.remove();
  if (_mdtPick) mdtPickDropEmpty();   // ✎ 를 눌러 막 연 빈 연동 줄은 남기지 않는다
  _mdtPick = null;
  _mdtTaskPickAll = false;   // 'Show all'는 창을 닫으면 원래대로
  // 그리드가 열려 있으면 달성현황 갱신
  if (_mdtPerfModalCtx && document.querySelector('.mdt-grid-table')) {
    openSgDetail(_mdtPerfModalCtx.year, _mdtPerfModalCtx.sgId);
  } else if (_mdtPerfModalCtx) {
    // 만다라트 화면에서 열었으면 그 칸의 달성 배경을 실적에 맞춘다
    refreshMdtGridForAction(_mdtPerfModalCtx.year, _mdtPerfModalCtx.sgId, _mdtPerfModalCtx.actId);
  }
  _mdtPerfModalCtx = null;
  // WEEK · CALENDAR 의 계획 표시에서 열었으면 바뀐 계획을 달력에 반영한다
  if (typeof currentMenu !== 'undefined' && (currentMenu === 'week' || currentMenu === 'calendar') && typeof calRefresh === 'function') calRefresh();
  // Habits 페이지에서 열었으면 달력 · 달성률을 맞춘다
  if (typeof currentMenu !== 'undefined' && currentMenu === 'habit' && typeof renderHabitView === 'function') renderHabitView();
}

function mdtRenderPerfModalBody(year, sgId, actId) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  var body = document.getElementById('mdt-perf-modal-body'); if (!body) return;
  // 계획 줄에는 번호가 있어야 달력에서 찾는다 — 없으면(다른 기기에서 손으로 넣은 줄 등) 여기서 붙인다
  var needId = false;
  (a.resultEntries || []).forEach(function(e) { if (mdtEntryIsPlan(e) && e.id == null) { e.id = mdtNewPlanId(a); needId = true; } });
  if (a.trackingType === 'habit' && mdtHabitLinkSync(a)) needId = true;
  if (needId) saveMandalarts();
  var tag = document.querySelector('#mdt-perf-modal-overlay .mdt-perf-modal-tag');
  if (tag) tag.textContent = mdtTypeLabel(a);
  // 실적 표는 안에서 스크롤한다(2026-12-19) — 칸을 고칠 때마다 표를 새로 그리므로 보던 자리를 지킨다.
  //  맨 아래(새 줄 '+')에 있었으면 다시 맨 아래로 — 방금 넣은 줄과 다음 '+' 줄이 보이게.
  var oldTbl = body.querySelector('.mdt-perf-tbl');
  var keepTop = oldTbl ? oldTbl.scrollTop : 0;
  var atEnd = !!oldTbl && oldTbl.scrollTop + oldTbl.clientHeight >= oldTbl.scrollHeight - 4;
  body.innerHTML = (a.trackingType === 'habit')
    ? mdtBuildHabitModalBody(m, sg, a)
    : mdtBuildResultModalBody(m, sg, a);
  var newTbl = oldTbl && body.querySelector('.mdt-perf-tbl');
  if (newTbl) newTbl.scrollTop = atEnd ? newTbl.scrollHeight : keepTop;
}

// 달성현황 요약 + 바 (모달 상단 공용)
function mdtPerfModalHead(m, sg, a) {
  var perf = mdtActPerf(a, m.year);
  return '<div class="mdt-perf-modal-head">'
    + '<div class="mdt-perf-modal-sum">' + escMdt(perf.label) + (perf.achieved ? ' <span class="mgt-perf-badge-sq on">Done</span>' : '') + '</div>'
    + '<div class="mdt-perf-dash-bar"><div class="mdt-perf-dash-fill" style="width:' + perf.pct + '%;background:' + sg.color + ';"></div></div>'
    + '</div>';
}

// ── 실적형 모달: 목표값·단위 + 일자/내용(/값) 표 ──
function mdtBuildResultModalBody(m, sg, a) {
  var yr = m.year, sgId = sg.id;
  if (!Array.isArray(a.resultEntries)) a.resultEntries = [];
  var mode = mdtResultMode(a);       // 누적(sum) 이면 값 칸, 목표면 값 칸 + 판정 칸이 붙는다
  var isGoal = (mode === 'goal');
  var save = 'saveMandalarts();mdtRenderPerfModalBody(' + yr + ',' + sgId + ',' + a.id + ');';
  var setF = function(field, cast) {
    return ' onchange="saveActF(' + yr + ',' + sgId + ',' + a.id + ',\'' + field + '\','
      + (cast === 'num' ? '+this.value' : 'this.value') + ');' + save + '"';
  };
  var head;
  if (isGoal) {
    // 목표: [목표값][단위][이상/미만] — 1회 이상 만족하면 성공.
    //       진행률은 목표에 가장 근접한 실적 값으로 재고, 필요 횟수 칸은 없다.
    var cmp = mdtCompareOf(a);
    head = '<div class="mdt-perf-goalrow">'
      + '<label>Goal</label>'
      + '<input type="text" inputmode="numeric" class="mdt-num-inp" value="' + (+a.annualTarget || 0) + '" title="Target"' + setF('annualTarget', 'num') + '>'
      + '<input type="text" class="mdt-unit-inp" value="' + escMdt(a.annualUnit || '') + '" aria-label="Unit"' + setF('annualUnit') + '>'
      + '<select class="mdt-cmp-sel" title="Rule"' + setF('resultCompare') + '>'
      +   '<option value="gte"' + (cmp === 'gte' ? ' selected' : '') + '>or more</option>'
      +   '<option value="lt"'  + (cmp === 'lt'  ? ' selected' : '') + '>under</option>'
      + '</select>'
      + ''
      + '</div>';
  } else {
    // 누적(n): [목표값][단위] — 기록 개수가 목표값에 닿으면 성공
    // 누적(sum): 같은 칸 — 회차별 값의 합이 목표값에 닿으면 성공 (2026-12-09)
    head = '<div class="mdt-perf-goalrow">'
      + '<label>Target</label>'
      + '<input type="text" inputmode="numeric" class="mdt-num-inp" value="' + (+a.annualTarget || 0) + '"' + setF('annualTarget', 'num') + '>'
      + '<input type="text" class="mdt-unit-inp" value="' + escMdt(a.annualUnit || '') + '" aria-label="Unit"' + setF('annualUnit') + '>'
      + '<span class="mdt-perf-hint">' + (mode === 'sum' ? '' : '') + '</span>'
      + '</div>';
  }
  // 표: 기존 기록(일자 오름차순) + 항상 빈 행 1개(입력 시 자동 추가)
  //  ⚠️ 화면만 정렬한다 — 넘기는 idx 는 resultEntries 의 원래 자리다.
  //     '#'은 보이는 순서(no)로 매긴다. 둘을 섞으면 엉뚱한 줄이 지워진다.
  //  검색 창(_mdtPick)이 열린 줄이면 그 줄 바로 아래에 창을 끼운다.
  if (_mdtPick && _mdtPick.idx >= a.resultEntries.length) _mdtPick = null;
  //  맨 앞 칸은 모든 줄이 눌러 체크하는 네모 — 체크 없음 = 계획, 체크 = 실적.
  //  맨 아래 빈 줄은 하나다(계획 · 실적을 같은 줄로 넣는다).
  var rows = '';
  mdtSortedEntries(a).forEach(function(r) {
    rows += mdtResultRowHtml(yr, sgId, a, r.idx, r.e, false, mode);
    if (_mdtPick && _mdtPick.idx === r.idx) rows += mdtPickPanelHtml();
  });
  rows += mdtResultRowHtml(yr, sgId, a, a.resultEntries.length, null, true, mode);   // 새 줄
  var ps = mdtPlanStats(a);
  var planBar = ps.open
    ? '<div class="mdt-plan-bar' + (ps.overdue ? ' is-late' : '') + '"><span class="mdt-plan-bar-k">Planned ' + ps.open + '</span>'
      + '<span>Done <b>' + ps.done + '</b></span>'
      + (ps.overdue ? '<span class="mdt-plan-bar-late">Overdue ' + ps.overdue + '</span>' : '')
      + (ps.next ? '<span class="mdt-plan-bar-next">Next ' + escMdt(ps.next) + '</span>' : '')
      + '</div>'
    : '';
  var table = planBar + '<div class="mdt-perf-tbl' + (isGoal ? ' has-goal' : (mode === 'sum' ? ' has-val' : '')) + '">'
    + '<div class="mdt-perf-tbl-hd"><span class="c-idx">Done</span><span class="c-src">Link</span>'
    +   '<span class="c-date">Date</span><span class="c-text">Note</span>'
    +   (isGoal ? '<span class="c-val">Value</span><span class="c-ok">Met</span>' : (mode === 'sum' ? '<span class="c-val">Value</span>' : ''))
    +   '<span class="c-del"></span></div>'
    + rows
    + '</div>'
    + '<div class="mdt-perf-tbl-hint">'
    // 안내 문구는 2026-12-14 사용자 요청으로 없앴다
    + '</div>';
  return mdtPerfModalHead(m, sg, a) + head + table;
}

// ── Task · To Do 고르기 (검색 창) ─────────────────────────────
//  연동 줄의 내용 칸을 누르면 그 줄 바로 아래에 검색 창이 열린다 (2026-11-25).
//  · 안 끝난 Task · To Do 도 올린다(2026-12-15 — 계획과 실적이 같은 줄). 안 끝난 것을 걸면 계획, 끝나면 저절로 실적.
//  · 기본은 이 Project(mdtAction)에 연결된 Task 와 그 Task 의 To Do 만.
//    체크를 켜면 나머지 완료 항목도 나온다(모달을 닫으면 초기화된다).
//    체크가 꺼져 있어도 검색어가 바깥 항목과 맞으면 '모두 보기' 를 알려 준다.
//  · 검색은 제목 · (To Do 면) 상위 Task 제목 · 완료일(YYYY-MM-DD)을 본다.
//    띄어 쓴 낱말은 모두 들어 있어야 맞는다.
//  · 같은 Project 의 다른 줄에 이미 걸린 항목은 고를 수 없다(한 일을 두 번 세지 않게).
//  ⚠️ 검색어를 칠 때는 목록(#mdt-pick-list)만 다시 그린다. 모달 전체를 다시 그리면
//     글자마다 입력칸이 새로 만들어져 커서와 한글 조합이 끊긴다.
var _mdtTaskPickAll = false;
var _mdtPick = null;   // { idx, q, kind:'all'|'task'|'step', hi, list, revert } — 열린 검색 창
var MDT_PICK_LIMIT = 80;   // 한 번에 그리는 최대 줄 수 (넘으면 검색어로 좁히라고 알린다)

function mdtPickCtxAction() {
  var c = _mdtPerfModalCtx;
  return c ? mdtFindAction(c.year, c.sgId, c.actId) : null;
}
function mdtPickRerender() {
  var c = _mdtPerfModalCtx;
  if (c) mdtRenderPerfModalBody(c.year, c.sgId, c.actId);
}

// 고를 수 있는 항목 전부 — { kind, t, s, mine, done, date, due, year, text, parent, key }
//  withOpen = 계획 줄에서 연 검색 창 — 아직 안 끝난 Task · To Do 도 올린다(끝나면 저절로 실천).
//  안 끝난 것은 date(완료일)가 없고 due(마감일)로 해를 가른다.
function mdtPickItems(year, sgId, actId, withOpen) {
  function mine(t) {
    return !!(t.mdtAction && t.mdtAction.year === year
      && t.mdtAction.sgId === sgId && t.mdtAction.actionId === actId);
  }
  function dueKey(o) { return o && o.dueDateTime ? String(o.dueDateTime).slice(0, 10) : ''; }
  var out = [];
  mdtAllTasks().forEach(function(t) {
    if (!t) return;
    var tm = mine(t), tText = mdtTaskText(t);
    var tDone = mdtTaskDone(t);
    if (tDone || withOpen) {
      var d = tDone ? mdtTaskDate(t) : '', du = dueKey(t);
      out.push({ kind: 'task', t: t, s: null, mine: tm, done: tDone, date: d, due: du, year: (d || du).slice(0, 4), text: tText, parent: '', key: 'task:' + t.id });
    }
    (Array.isArray(t.steps) ? t.steps : []).forEach(function(s) {
      if (!s || (!s.completed && !withOpen)) return;
      var sd = s.completed ? mdtTaskDate(s) : '', sdu = dueKey(s);
      out.push({ kind: 'step', t: t, s: s, mine: tm, done: !!s.completed, date: sd, due: sdu, year: (sd || sdu).slice(0, 4), text: mdtTaskText(s), parent: tText, key: 'step:' + t.id + ':' + s.id });
    });
  });
  return out;
}
function mdtEntryKey(e) {
  if (mdtEntryIsStep(e) && e.stepId !== null && e.stepId !== undefined) return 'step:' + e.taskId + ':' + e.stepId;
  if (mdtEntryIsTask(e) && e.taskId !== null && e.taskId !== undefined) return 'task:' + e.taskId;
  return '';
}
function mdtPickTerms(q) {
  return String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
}
function mdtPickHit(it, terms) {
  if (!terms.length) return true;
  var hay = (it.text + '\n' + it.parent + '\n' + it.date + '\n' + (it.due || '')).toLowerCase();
  for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) < 0) return false;
  return true;
}
// 검색어가 걸린 글자에 <mark> — 겹치는 구간은 합친다
function mdtPickMark(text, terms) {
  var s = String(text || ''), low = s.toLowerCase(), marks = [];
  terms.forEach(function(w) {
    var from = 0, i;
    while (w && (i = low.indexOf(w, from)) >= 0) { marks.push([i, i + w.length]); from = i + w.length; }
  });
  if (!marks.length) return escMdt(s);
  marks.sort(function(p, q) { return p[0] - q[0]; });
  var out = '', pos = 0;
  marks.forEach(function(m) {
    if (m[1] <= pos) return;
    var st = Math.max(m[0], pos);
    out += escMdt(s.slice(pos, st)) + '<mark>' + escMdt(s.slice(st, m[1])) + '</mark>';
    pos = m[1];
  });
  return out + escMdt(s.slice(pos));
}

// 열린 검색 창 (모달 본문을 그릴 때 그 줄 아래에 끼운다)
function mdtPickPanelHtml() {
  var p = _mdtPick; if (!p) return '';
  var kinds = [['all', 'All'], ['task', 'Task'], ['step', 'To-do']];
  var kb = kinds.map(function(k) {
    return '<button type="button" data-kind="' + k[0] + '" class="' + (p.kind === k[0] ? 'on' : '') + '"'
      + ' onclick="mdtPickKind(\'' + k[0] + '\')">' + k[1] + '</button>';
  }).join('');
  return '<div class="mdt-pk-panel" onkeydown="mdtPickKey(event)">'
    + '<div class="mdt-pk-bar">'
    +   '<input type="search" id="mdt-pick-q" class="mdt-pk-q" autocomplete="off" spellcheck="false"'
    +     ' placeholder="Search" aria-label="Search" value="' + escMdt(p.q) + '"'
    +     ' oninput="mdtPickInput(this.value)">'
    +   '<div class="mdt-pk-kinds" id="mdt-pick-kinds">' + kb + '</div>'
    +   '<button type="button" class="mdt-pk-close" title="Close" aria-label="Close" onclick="mdtPickClose()">✕</button>'
    + '</div>'
    + '<div class="mdt-pk-opts">'
    +   '<label class="mdt-perf-allchk mdt-pk-all">'
    +     '<input type="checkbox" id="mdt-pick-all"' + (_mdtTaskPickAll ? ' checked' : '') + ' onchange="mdtToggleTaskPickAll(this.checked)">'
    +     'Include other projects</label>'
    +   '<button type="button" class="mdt-pk-selall" onmousedown="event.preventDefault()" onclick="mdtPickSelAll()">Select all</button>'
    + '</div>'
    + '<div class="mdt-pk-list" id="mdt-pick-list">' + mdtPickListHtml() + '</div>'
    + '<div class="mdt-pk-foot" id="mdt-pick-foot">' + mdtPickFootHtml() + '</div>'
    + '</div>';
}

// ── 여러 개 골라 한꺼번에 추가 (2026-11-26, 사용자 요청) ──
//  줄 왼쪽 네모를 눌러 고른다. 하나라도 골랐으면 줄을 눌러도 고르기/풀기다(바로 들어가지 않는다).
//  아무것도 고르지 않았을 때 줄을 누르거나 Enter 는 예전처럼 그 하나를 바로 연동한다.
//  고른 것은 검색어 · 거르기를 바꿔도 남는다. '추가' 를 누르면 첫 항목은 이 줄에, 나머지는 새 줄로 붙는다.
function mdtPickSelCount() { return _mdtPick && _mdtPick.sel ? Object.keys(_mdtPick.sel).length : 0; }
function mdtPickFootHtml() {
  var n = mdtPickSelCount();
  if (!n) return '';
  return '<span class="mdt-pk-foot-n"><b>' + n + '</b> selected</span>'
    + '<button type="button" class="mdt-pk-foot-clear" onmousedown="event.preventDefault()" onclick="mdtPickSelClear()">Clear</button>'
    + '<button type="button" class="mdt-pk-foot-add" onmousedown="event.preventDefault()" onclick="mdtPickAddSel()">Add ' + n + '</button>';
}
function mdtPickRefreshFoot() {
  var el = document.getElementById('mdt-pick-foot');
  if (el) el.innerHTML = mdtPickFootHtml();
}
function mdtPickToggleSel(i) {
  var p = _mdtPick;
  if (!p || !p.list || !p.list[i]) return;
  var btn = document.querySelector('#mdt-pick-list .mdt-pk-item[data-i="' + i + '"]');
  if (btn && btn.disabled) return;
  var it = p.list[i];
  if (!p.sel) p.sel = {};
  if (p.sel[it.key]) delete p.sel[it.key]; else p.sel[it.key] = it;
  p.hi = i;
  mdtPickRefreshList();
}
function mdtPickSelAll() {
  var p = _mdtPick;
  if (!p || !p.list) return;
  if (!p.sel) p.sel = {};
  p.list.forEach(function(it, i) {
    var b = document.querySelector('#mdt-pick-list .mdt-pk-item[data-i="' + i + '"]');
    if (b && !b.disabled) p.sel[it.key] = it;
  });
  mdtPickRefreshList();
}
function mdtPickSelClear() {
  if (!_mdtPick) return;
  _mdtPick.sel = {};
  mdtPickRefreshList();
}
function mdtPickAddSel() {
  var p = _mdtPick, c = _mdtPerfModalCtx;
  if (!p || !c || !mdtPickSelCount()) return;
  // 고른 순서가 아니라 날짜 순으로 넣는다 — 표도 날짜 순으로 보인다
  var items = Object.keys(p.sel).map(function(k) { return p.sel[k]; })
    .sort(function(x, y) { return String(x.date || x.due || '').localeCompare(String(y.date || y.due || '')); });
  if (p.habit) { mdtHabitLinkAdd(c.year, c.sgId, c.actId, items); return; }
  mdtSetRowsLink(c.year, c.sgId, c.actId, p.idx, items);
}

// 목록 — 묶음은 [이 Project] → [Mandalart 연도] → [다른 해], 묶음 안은 최근 완료가 위.
function mdtPickListHtml() {
  var p = _mdtPick, c = _mdtPerfModalCtx, a = mdtPickCtxAction();
  if (!p || !c || !a) return '';
  var terms = mdtPickTerms(p.q);
  var used = {}, curKey = '';
  if (p.habit) mdtHabitLinkList(a).forEach(function(x) { used[x.key] = true; });
  else (a.resultEntries || []).forEach(function(e, i) {
    var k = mdtEntryKey(e); if (!k) return;
    if (i === p.idx) curKey = k; else used[k] = true;
  });
  var all = mdtPickItems(c.year, c.sgId, c.actId, true).filter(function(it) {
    return (p.kind === 'all' || it.kind === p.kind) && mdtPickHit(it, terms);
  });
  var inScope = all.filter(function(it) { return _mdtTaskPickAll || it.mine; });
  var outside = all.length - inScope.length;
  var yr = String(c.year);
  function grp(it) { return it.mine ? 0 : (it.year === yr ? 1 : 2); }
  inScope.sort(function(x, y) {
    var gx = grp(x), gy = grp(y);
    if (gx !== gy) return gx - gy;
    // 계획 줄: 안 끝난 것(마감이 이른 순, 마감 없는 것은 뒤)을 먼저, 그다음 끝낸 것
    //  습관: 끝낸 것(실적)을 먼저
    if (x.done !== y.done) return (x.done ? 1 : -1) * (p.habit ? -1 : 1);
    if (!x.done) {
      if (x.due !== y.due) return !x.due ? 1 : (!y.due ? -1 : (x.due < y.due ? -1 : 1));
      return 0;
    }
    if (x.date !== y.date) return !x.date ? 1 : (!y.date ? -1 : (x.date < y.date ? 1 : -1));
    return 0;
  });
  var shown = inScope.slice(0, MDT_PICK_LIMIT);
  p.list = shown;
  if (p.hi >= shown.length) p.hi = Math.max(0, shown.length - 1);
  while (p.hi < shown.length && used[shown[p.hi].key]) p.hi++;   // 고를 수 없는 줄은 건너뛴다

  var names = ['This project', String(yr), 'Other years'];
  var html = '', last = -1;
  shown.forEach(function(it, i) {
    var g = grp(it);
    if (g !== last) { html += '<div class="mdt-pk-grp">' + names[g] + '</div>'; last = g; }
    var isUsed = !!used[it.key], isCur = (it.key === curKey);
    var isSel = !!(p.sel && p.sel[it.key]);
    var sub = [];
    if (it.kind === 'step') sub.push('↳ ' + mdtPickMark(it.parent, terms));
    if (!it.mine && it.t.mdtAction && it.t.mdtAction.text) sub.push(escMdt(it.t.mdtAction.text));
    html += '<button type="button" class="mdt-pk-item' + (i === p.hi ? ' is-hi' : '') + (isCur ? ' is-cur' : '') + (isUsed ? ' is-used' : '') + (isSel ? ' is-sel' : '') + '"'
      + ' data-i="' + i + '"' + (isUsed ? ' disabled title="Already linked in this project"' : '')
      + ' role="option" aria-selected="' + isSel + '"'
      + ' onmousedown="event.preventDefault()" onclick="mdtPickChoose(' + i + ')">'
      + '<span class="mdt-pk-box" aria-hidden="true" onclick="event.stopPropagation();mdtPickToggleSel(' + i + ')">' + (isSel ? '✓' : '') + '</span>'
      + '<span class="mdt-pk-ico ' + it.kind + '" title="' + (it.kind === 'step' ? 'To Do' : 'Task') + '"></span>'
      + '<span class="mdt-pk-main"><span class="mdt-pk-title">' + mdtPickMark(it.text, terms) + '</span>'
      +   (sub.length ? '<span class="mdt-pk-sub">' + sub.join(' · ') + '</span>' : '') + '</span>'
      + '<span class="mdt-pk-date' + (it.done ? '' : ' is-open') + '">' + (isUsed ? 'Linked' : (isCur ? '✓ ' : '')
          + (it.done ? (it.date ? mdtPickMark(it.date, terms) : 'No date')
                     : (it.due ? 'Due ' + mdtPickMark(it.due, terms) : 'Open'))) + '</span>'
      + '</button>';
  });
  if (inScope.length > shown.length) {
    html += '<div class="mdt-pk-more">' + (inScope.length - shown.length) + ' more — narrow the search</div>';
  }
  if (!shown.length) {
    html += '<div class="mdt-pk-empty">' + (terms.length
      ? '' : '') + '</div>';
  }
  if (outside > 0) {
    html += '<button type="button" class="mdt-pk-outside" onmousedown="event.preventDefault()" onclick="mdtToggleTaskPickAll(true)">'
      + '<b>' + outside + '</b> more in other projects — show all</button>';
  }
  return html;
}

function mdtPickRefreshList() {
  var el = document.getElementById('mdt-pick-list'); if (!el) return;
  el.innerHTML = mdtPickListHtml();
  var hi = el.querySelector('.mdt-pk-item.is-hi');
  if (hi && hi.scrollIntoView) hi.scrollIntoView({ block: 'nearest' });
  mdtPickRefreshFoot();
}
function mdtPickFocus() {
  // 창이 모달 아래쪽에 열리면 목록이 화면 밖이다 — 창 전체가 보이게 모달 본문을 민다
  var panel = document.querySelector('#mdt-perf-modal-body .mdt-pk-panel');
  if (panel && panel.scrollIntoView) panel.scrollIntoView({ block: 'nearest' });
  // 폰·태블릿은 글자판이 목록을 덮으므로 저절로 띄우지 않는다
  if (typeof tlTouchKeyboard === 'function' && tlTouchKeyboard()) return;
  var q = document.getElementById('mdt-pick-q');
  if (q) { q.focus(); var n = q.value.length; try { q.setSelectionRange(n, n); } catch (err) {} }
}

function mdtPickOpen(idx, revert) {
  _mdtPick = { idx: idx, q: '', kind: 'all', hi: 0, list: [], revert: !!revert, sel: {} };
  mdtPickRerender();
  mdtPickFocus();
}
// 내용 칸을 누르면 열고, 열려 있으면 닫는다
function mdtPickToggle(idx) {
  if (_mdtPick && _mdtPick.idx === idx) { mdtPickClose(); return; }
  if (_mdtPick) mdtPickDropEmpty();
  mdtPickOpen(idx, false);
}
// 아무것도 고르지 않고 닫을 때 — ✎ 를 눌러 막 연 줄이면 원래대로 돌린다.
//  직접 입력하던 줄은 직접 입력으로, '+' 빈 줄에서 연 것이면 그 줄을 지운다.
function mdtPickDropEmpty() {
  var p = _mdtPick, a = mdtPickCtxAction();
  if (!p || !p.revert || !a || !Array.isArray(a.resultEntries)) return false;
  var e = a.resultEntries[p.idx];
  if (!e || !mdtEntryIsLinked(e) || mdtEntryKey(e)) return false;   // 그새 무언가 골랐다
  delete e.src; delete e.taskId; delete e.stepId;
  if (!mdtEntryKeep(e)) a.resultEntries.splice(p.idx, 1);
  saveMandalarts();
  return true;
}
// 빈 줄 정리 — 연동 줄은 일자·내용이 비어 있는 게 정상이라 남긴다. 계획 줄은 계획 일자만 있어도 남긴다.
function mdtEntryKeep(e) {
  if (!e) return false;
  if (mdtEntryIsLinked(e)) return true;
  var hasVal = (e.value !== '' && e.value !== null && e.value !== undefined && (+e.value || 0) !== 0);
  return !!((e.date && String(e.date).trim()) || (e.text && String(e.text).trim()) || hasVal
    || (mdtEntryIsPlan(e) && e.planDate && String(e.planDate).trim()));
}
// 줄 하나 집기 — 빈 줄(idx 가 끝)이면 새 줄(체크 없는 계획 줄)을 만들어 붙이고 그 자리를 돌려준다
function mdtEntryAt(a, idx) {
  if (!Array.isArray(a.resultEntries)) a.resultEntries = [];
  if (idx < 0 || idx >= a.resultEntries.length) { a.resultEntries.push(mdtNewPlanEntry(a)); return a.resultEntries.length - 1; }
  return idx;
}
function mdtPickClose() {
  mdtPickDropEmpty();
  _mdtPick = null;
  mdtPickRerender();
}
function mdtPickInput(v) {
  if (!_mdtPick) return;
  _mdtPick.q = v; _mdtPick.hi = 0;
  mdtPickRefreshList();
}
function mdtPickKind(k) {
  if (!_mdtPick) return;
  _mdtPick.kind = k; _mdtPick.hi = 0;
  var box = document.getElementById('mdt-pick-kinds');
  if (box) Array.prototype.forEach.call(box.querySelectorAll('button'), function(b) {
    b.classList.toggle('on', b.getAttribute('data-kind') === k);
  });
  mdtPickRefreshList();
}
function mdtToggleTaskPickAll(on) {
  _mdtTaskPickAll = !!on;
  var cb = document.getElementById('mdt-pick-all'); if (cb) cb.checked = _mdtTaskPickAll;
  if (_mdtPick) { _mdtPick.hi = 0; mdtPickRefreshList(); }
}
// ↑↓ 로 옮기고 Enter 로 고른다. Esc 는 창만 닫는다(모달은 그대로).
function mdtPickKey(ev) {
  var p = _mdtPick; if (!p) return;
  if (ev.isComposing || ev.keyCode === 229) return;   // 한글 조합 중
  var list = p.list || [];
  function step(dir) {
    var i = p.hi;
    for (var n = 0; n < list.length; n++) {
      i = (i + dir + list.length) % list.length;
      var b = document.querySelector('#mdt-pick-list .mdt-pk-item[data-i="' + i + '"]');
      if (b && !b.disabled) { p.hi = i; break; }
    }
  }
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    if (list.length) { step(ev.key === 'ArrowDown' ? 1 : -1); mdtPickRefreshList(); }
  } else if (ev.key === 'Enter') {
    ev.preventDefault();
    // 골라 둔 것이 있으면 한꺼번에 추가, 없으면 예전처럼 밝힌 줄 하나를 바로 연동
    if (mdtPickSelCount()) mdtPickAddSel();
    else if (list[p.hi]) mdtPickChoose(p.hi);
  } else if (ev.key === ' ' && ev.target && ev.target.id !== 'mdt-pick-q') {
    ev.preventDefault();
    mdtPickToggleSel(p.hi);
  } else if (ev.key === 'Escape') {
    ev.preventDefault(); ev.stopPropagation();
    mdtPickClose();
  }
}
function mdtPickChoose(i) {
  var p = _mdtPick, c = _mdtPerfModalCtx;
  if (!p || !c || !p.list || !p.list[i]) return;
  var btn = document.querySelector('#mdt-pick-list .mdt-pk-item[data-i="' + i + '"]');
  if (btn && btn.disabled) return;
  // 하나라도 골라 두었으면 줄을 눌러도 고르기/풀기 — 실수로 그 하나만 들어가 고른 것이 사라지지 않게
  if (mdtPickSelCount()) { mdtPickToggleSel(i); return; }
  if (p.habit) { mdtHabitLinkAdd(c.year, c.sgId, c.actId, [p.list[i]]); return; }
  mdtSetRowLink(c.year, c.sgId, c.actId, p.idx, p.list[i]);
}

// 구분 토글 — 직접 입력 ↔ 연동
//  연동을 풀 때는 그때 보이던 일자·내용을 직접 입력 칸에 남긴다(다시 치게 하지 않는다).
//  연동으로 바꾸면 곧바로 검색 창을 연다.
function mdtToggleRowSrc(year, sgId, actId, idx) {
  var a = mdtFindAction(year, sgId, actId); if (!a) return;
  if (!Array.isArray(a.resultEntries)) a.resultEntries = [];
  if (_mdtPick && _mdtPick.idx !== idx) { mdtPickDropEmpty(); _mdtPick = null; }
  idx = mdtEntryAt(a, idx);   // 맨 아래 빈 줄이면 여기서 줄이 생긴다
  var e = a.resultEntries[idx];
  if (mdtEntryIsLinked(e)) {
    // 계획 줄은 계획으로 남는다 — 연동한 것이 끝나 있었으면 그 완료일이 실천일로 남는다
    var v = mdtEntryView(e);
    e.date = v.date; e.text = v.text;
    delete e.src; delete e.taskId; delete e.stepId;
    if (_mdtPick && _mdtPick.idx === idx) _mdtPick = null;
    saveMandalarts();
    mdtRenderPerfModalBody(year, sgId, actId);
  } else {
    e.src = 'task';
    if (e.taskId === undefined) e.taskId = null;
    saveMandalarts();
    mdtPickOpen(idx, true);
  }
}

// 연동할 Task · To Do 고르기.
//  일자·내용 사본도 같이 떠 둔다 — 지워져도 무엇이었는지는 남아야 하고,
//  To Do 연동을 모르는 옛 앱(APK)도 이 사본을 직접 입력처럼 읽어 같은 건수를 센다.
function mdtSetRowLink(year, sgId, actId, idx, it) {
  var a = mdtFindAction(year, sgId, actId); if (!a || !it) return;
  idx = mdtEntryAt(a, idx);
  mdtFillLink(a.resultEntries[idx], it);
  _mdtPick = null;
  saveMandalarts();
  mdtRenderPerfModalBody(year, sgId, actId);
}
// 연동 칸 채우기 (사본도 같이). 계획 줄에 계획 일자가 비어 있으면 고른 것의 마감일(없으면 완료일)로 채운다.
function mdtFillLink(e, it) {
  e.src = it.kind;
  e.taskId = it.t.id;
  if (it.kind === 'step') e.stepId = it.s.id; else delete e.stepId;
  e.date = it.date;
  e.text = it.text;
  if (mdtEntryIsPlan(e) && !e.planDate) e.planDate = it.due || it.date || '';
}
// 여러 개를 한꺼번에 — 첫 항목은 검색 창을 연 그 줄에, 나머지는 새 줄로 붙인다.
//  이미 다른 줄에 걸린 항목은 건너뛴다(목록에서 막혀 있지만 그사이 바뀌었을 수 있다).
function mdtSetRowsLink(year, sgId, actId, idx, items) {
  var a = mdtFindAction(year, sgId, actId); if (!a || !items || !items.length) return;
  if (!Array.isArray(a.resultEntries)) a.resultEntries = [];
  var used = {};
  a.resultEntries.forEach(function(e, i) { var k = mdtEntryKey(e); if (k && i !== idx) used[k] = true; });
  var first = true;
  items.forEach(function(it) {
    if (!it || used[it.key]) return;
    used[it.key] = true;
    if (first) {
      first = false;
      idx = mdtEntryAt(a, idx);
      mdtFillLink(a.resultEntries[idx], it);
    } else {
      var e = mdtNewPlanEntry(a);
      mdtFillLink(e, it);
      a.resultEntries.push(e);
    }
  });
  _mdtPick = null;
  saveMandalarts();
  mdtRenderPerfModalBody(year, sgId, actId);
}

//  idx = resultEntries 의 원래 자리(수정·삭제용). 빈 줄은 끝 자리(isNew)
//  mode = 'cum'(일자·내용) · 'sum'(+ 값) · 'goal'(+ 값 · 판정) — mdtResultMode
//  맨 앞 칸은 눌러 체크하는 네모(mdtPlanToggle) — 체크 없음 = 계획, 체크 = 실적
//  일자 칸: 체크 전에는 계획 일자(planDate)를, 체크한 뒤에는 실천일(date)을 고친다.
function mdtResultRowHtml(yr, sgId, a, idx, e, isNew, mode) {
  var isGoal = (mode === 'goal'), showVal = (mode === 'goal' || mode === 'sum');
  var arg = yr + ',' + sgId + ',' + a.id + ',' + idx;
  var chg = 'mdtResultRowChange(' + arg + ',';
  var v = mdtEntryView(e);
  var on = mdtEntryOn(a, e, v);
  var value = e ? e.value : '';
  var has = (value !== '' && value !== null && value !== undefined);
  var meets = isGoal && has && on && mdtValueMeets(a, value);   // 체크 전(계획)의 값은 판정하지 않는다
  var planTip = v.plan ? ('Plan ' + (v.planDate || 'No date') + (v.done ? ' · done ' + v.date : (v.overdue ? ' · overdue' : ''))) : '';
  // 실천 칸
  var chk;
  if (isNew) chk = '<span class="c-idx mdt-new-lbl" aria-hidden="true">+</span>';
  else {
    var linkedLive = v.linked && !v.missing && mdtEntryKey(e);
    chk = '<button type="button" class="c-idx mdt-plan-chk' + (on ? ' on' : '') + (v.overdue ? ' late' : '') + '"' + (v.linked && !mdtEntryKey(e) ? ' disabled' : '')
      + ' aria-label="Done" title="' + escMdt((planTip ? planTip + ' — ' : '') + (linkedLive
          ? (v.done ? 'Mark the linked ' + (v.kind === 'step' ? 'to-do' : 'task') + ' not done' : 'Mark the linked ' + (v.kind === 'step' ? 'to-do' : 'task') + ' done')
          : (on ? 'Result — click to make it a plan' : 'Plan — click to count it as a result'))) + '"'
      + ' aria-pressed="' + on + '" onclick="mdtPlanToggle(' + arg + ')">' + (on ? '✓' : '') + '</button>';
  }
  // 계획인지는 네모가 말해 준다 — 이름표는 지난 계획에만
  var tag = v.overdue ? '<span class="mdt-plan-tag is-late" title="' + escMdt(planTip) + '">Overdue</span>' : '';
  // 구분 — ✎ 직접 입력 / 🔗 Task · To Do 연동
  var srcBtn = '<button type="button" class="c-src mdt-perf-src' + (v.linked ? ' on' : '') + '"'
    + ' title="' + (v.linked ? 'Linked — click to type instead' : 'Typed — click to link a task or to-do') + '"'
    + ' onclick="mdtToggleRowSrc(' + arg + ')">' + (v.linked ? '🔗' : '✎') + '</button>';
  var dateCell, textCell;
  // 일자는 마스크를 씌운 글자 칸이다 — 아래 mdtDateMask 주석 참조. field = 고칠 칸(date · planDate)
  function dateInput(val, field, ph) {
    return '<input type="text" inputmode="numeric" maxlength="10" class="c-date mdt-perf-date" value="' + escMdt(val) + '"'
      + ' placeholder="' + ph + '" oninput="mdtDateMask(this)"' + (planTip ? ' title="' + escMdt(planTip) + '"' : '')
      + ' onchange="mdtDateCommit(this,' + arg + ',\'' + field + '\')">';
  }
  if (v.linked) {
    // 연동 줄: 일자는 완료일이라 손대지 못한다. 내용 자리는 누르면 검색 창이 열리는 칸.
    //  계획 줄이 아직 실천 전이면 일자 칸은 계획 일자 — 이건 사용자가 정한 값이라 고칠 수 있다.
    var picked = !!mdtEntryKey(e);
    var open = !!(_mdtPick && _mdtPick.idx === idx);
    if (!on && picked && !v.missing) dateCell = dateInput(v.planDate, 'planDate', 'Plan date');
    else dateCell = '<span class="c-date mdt-perf-datero' + (v.date ? '' : ' is-open') + '"' + (planTip ? ' title="' + escMdt(planTip) + '"' : '') + '>'
      + (v.date ? escMdt(v.date) : (v.missing ? '—' : (picked ? 'Open' : ''))) + '</span>';
    var inner;
    if (!picked) {
      inner = '<span class="mdt-pk-ph">Search tasks and to-dos</span>';
    } else if (v.missing) {
      inner = '<span class="mdt-pk-ico ' + v.kind + '"></span><span class="mdt-pk-main"><span class="mdt-pk-title">'
        + 'Deleted ' + (v.kind === 'step' ? 'To Do' : 'Task') + (v.text ? ' · ' + escMdt(v.text) : '') + '</span></span>';
    } else {
      inner = '<span class="mdt-pk-ico ' + v.kind + '" title="' + (v.kind === 'step' ? 'To Do' : 'Task') + '"></span>'
        + '<span class="mdt-pk-main"><span class="mdt-pk-title">' + escMdt(v.text) + '</span>'
        + (v.kind === 'step' && v.task ? '<span class="mdt-pk-sub">↳ ' + escMdt(mdtTaskText(v.task)) + '</span>' : '')
        + '</span>';
    }
    textCell = '<button type="button" class="c-text mdt-perf-pick' + (open ? ' is-open' : '') + '"'
      + ' title="Search tasks and to-dos" onclick="mdtPickToggle(' + idx + ')">' + inner + tag + '</button>';
  } else {
    dateCell = on ? dateInput(v.date, 'date', 'YYYY-MM-DD') : dateInput(v.planDate, 'planDate', 'YYYY-MM-DD');
    var txt = '<input type="text" class="mdt-perf-txt" value="' + escMdt(v.text) + '" placeholder="Note" onchange="' + chg + '\'text\',this.value)">';
    textCell = tag ? '<span class="c-text mdt-perf-txtwrap">' + txt + tag + '</span>' : txt.replace('class="mdt-perf-txt"', 'class="c-text mdt-perf-txt"');
  }
  return '<div class="mdt-perf-tr' + (isNew ? ' is-new' : '') + (!isNew && !on ? ' is-plan' : '') + (v.overdue ? ' is-late' : '')
    + (meets ? ' is-ok' : '') + (v.missing ? ' is-gone' : '') + '">'
    + chk
    + srcBtn
    + dateCell
    + textCell
    + (showVal
        ? '<input type="text" inputmode="decimal" class="c-val mdt-perf-val" value="' + (has ? (+value || 0) : '')
          + '" placeholder="0" onchange="' + chg + '\'value\',this.value)">'
        : '')
    + (isGoal
        ? '<span class="c-ok mdt-perf-ok">' + (has && on ? (meets ? 'Met' : 'Not met') : '') + '</span>'
        : '')
    + (isNew ? '<span class="c-del"></span>'
             : '<button class="c-del mdt-perf-del" title="Delete" aria-label="Delete" onclick="mdtDelResultRow(' + arg + ')">✕</button>')
    + '</div>';
}

// ── 일자 입력 ────────────────────────────────────────────────
//  ⚠️ <input type="date"> 를 쓰지 않는 이유
//     브라우저 기본 날짜 칸은 월·일에 숫자를 하나만 넣어도(4 → 4월) 곧바로
//     다음 칸으로 넘어간다. '04'·'14' 처럼 두 자리를 다 받으려면 직접 칠하는
//     수밖에 없어서, 숫자만 받아 YYYY-MM-DD 로 채우는 마스크를 씌웠다.
//     자릿수가 다 차야 구분자('-')가 붙으므로 한 자리에서 넘어가지 않는다.
function mdtDateMask(el) {
  var d = (el.value || '').replace(/[^0-9]/g, '').slice(0, 8);
  var out = d.slice(0, 4);
  if (d.length > 4) out += '-' + d.slice(4, 6);
  if (d.length > 6) out += '-' + d.slice(6, 8);
  el.value = out;
  el.classList.remove('is-bad');
}
// YYYY-MM-DD 이면서 실제로 있는 날짜인가 (2026-02-30 같은 값을 막는다)
function mdtDateValid(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var p = s.split('-'), y = +p[0], mo = +p[1], da = +p[2];
  if (mo < 1 || mo > 12 || da < 1) return false;
  return da <= new Date(y, mo, 0).getDate();
}
// 칸을 떠날 때만 저장한다. 아직 덜 적었으면 빨갛게만 두고 지우지 않는다
// (적다 만 값을 뺏으면 처음부터 다시 쳐야 한다).
function mdtDateCommit(el, year, sgId, actId, idx, field) {
  var v = (el.value || '').trim();
  if (v === '' || mdtDateValid(v)) { mdtResultRowChange(year, sgId, actId, idx, field || 'date', v); return; }
  el.classList.add('is-bad');
}


function mdtResultRowChange(year, sgId, actId, idx, field, value) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  idx = mdtEntryAt(a, idx);   // 맨 아래 빈 행 → 실제 행
  var e = a.resultEntries[idx];
  if (field === 'planDate') mdtEntryMakePlan(a, e);   // 체크 없는 예전 줄에 일자를 적어도 계획으로 남는다
  if (field === 'value') {
    // 계획 줄의 값을 지우면 0 이 아니라 빈 값 — 목표 유형이 0 을 실적 값으로 읽지 않게
    e.value = (mdtEntryIsPlan(e) && String(value).trim() === '') ? '' : (+value || 0);
  } else {
    e[field] = value;
  }
  // 일자·내용·값이 모두 비면 그 행 제거(빈 행 정리) — 연동 줄은 남기고, 계획 줄은 계획 일자만 있어도 남긴다
  var before = a.resultEntries.length;
  a.resultEntries = a.resultEntries.filter(mdtEntryKeep);
  if (a.resultEntries.length !== before) _mdtPick = null;   // 줄 자리가 밀리면 검색 창이 엉뚱한 줄을 가리킨다
  saveMandalarts();
  mdtRenderPerfModalBody(year, sgId, actId);
}

function mdtDelResultRow(year, sgId, actId, idx) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  if (!Array.isArray(a.resultEntries)) return;
  a.resultEntries.splice(idx, 1);
  _mdtPick = null;   // 줄 자리가 밀린다
  saveMandalarts();
  mdtRenderPerfModalBody(year, sgId, actId);
}

// ── 체크 = 계획 ↔ 실적 ──
//  · plan 이 없는 예전 실적 줄도 체크를 풀 수 있다 — 그 일자를 계획 일자로 옮기고 계획 줄로 바꾼다.
//  · 직접 입력 계획: 체크 = 실천일(date)에 오늘(사용자 결정: 체크한 날, 지난 실적을 적은 줄은 적은 날짜 — mdtDoneDateOf) · 풀기 = 실천일을 비운다.
//  · 연동 계획: 연동한 Task · To Do 를 완료/완료 취소한다(묻고 나서) — 실천 여부는 그것이 정한다.
//    완료 규칙은 다시 쓰지 않고 toggleComplete · toggleStep 을 부른다(10분 수행 시간 · Status 등 다른 화면과 같다).
//  ⚠️ toggleComplete · toggleStep 은 renderTasks → renderMdtView 로 만다라트 화면을 처음부터 다시 그린다
//     (Section 상세에서 열었으면 그 화면을 잃는다). 그동안 _mdtQuietRender 로 막는다.
var _mdtQuietRender = false;
function mdtPlanToggle(year, sgId, actId, idx) {
  var a = mdtFindAction(year, sgId, actId); if (!a || !Array.isArray(a.resultEntries)) return;
  var e = a.resultEntries[idx];
  if (!e) return;
  var v = mdtEntryView(e), on = mdtEntryOn(a, e, v);
  if (v.linked && !mdtEntryKey(e)) return;   // 아직 안 고른 연동 줄
  if (v.linked && !v.missing && mdtEntryKey(e)) {
    var isStep = (v.kind === 'step'), name = mdtTaskText(isStep ? v.step : v.task);
    var what = (isStep ? 'To Do' : 'Task') + ' "' + name + '"';
    if (!confirm(v.done ? 'Linked ' + what + ': mark not done?'
                        : 'Linked ' + what + ': mark done today?')) return;
    mdtEntryMakePlan(a, e);
    if (on && !e.planDate) e.planDate = v.date;
    saveMandalarts();   // 아래 완료 처리가 만다라트를 다시 읽는다
    var pid = e.id;
    _mdtQuietRender = true;
    try {
      if (isStep) toggleStep(v.task.id, v.step.id); else toggleComplete(v.task.id);
    } finally { _mdtQuietRender = false; }
    // 사본(일자 · 내용)을 맞춰 둔다 — 그 Task 가 나중에 지워져도 실천 여부가 남는다
    a = mdtFindAction(year, sgId, actId);
    var e2 = a && (a.resultEntries || []).find(function(x) { return x && x.id === pid; });
    if (e2) { var nv = mdtEntryView(e2); e2.date = nv.date; e2.text = nv.text; }
  } else {
    mdtEntryMakePlan(a, e);
    if (on) { if (!e.planDate) e.planDate = v.date; e.date = ''; }
    else e.date = mdtDoneDateOf(e);
  }
  saveMandalarts();
  mdtRenderPerfModalBody(year, sgId, actId);
}
// 달력 등 밖에서 계획 한 줄 찾기 (id 로) — { m, sg, a, e, idx }
function mdtFindPlan(year, sgId, actId, pid) {
  var m = getMdt(year); if (!m) return null;
  var sg = (m.subGoals || []).find(function(s){ return s.id === sgId; }); if (!sg) return null;
  var a = (sg.actions || []).find(function(x){ return x.id === actId; }); if (!a) return null;
  var list = Array.isArray(a.resultEntries) ? a.resultEntries : [];
  for (var i = 0; i < list.length; i++) if (mdtEntryIsPlan(list[i]) && list[i].id === pid) return { m: m, sg: sg, a: a, e: list[i], idx: i };
  return null;
}

// ── 🌱🔗 습관형 ↔ Task · To Do 연동 (2026-12-15, 사용자 요청) ──────────
//  날짜 직접 체크(habitLog)는 그대로 두고, 연동한 Task · To Do 의 '완료일' 도 그 날 한 것으로 센다.
//   a.habitLinks = { 'task:<id>' | 'step:<taskId>:<id>' : { src, taskId, stepId?, date, text } }
//   · 배열이 아니라 객체다 — 두 기기에서 서로 다른 것을 걸어도 병합(_deepMerge3)이 합집합이 된다.
//   · 살아있는 참조 — 완료를 풀면 그 날이 빠지고, 안 끝난 것은 끝나는 순간 들어온다. 지워지면 떠 둔 사본(date · text).
//   · 같은 날에 여럿이 끝났어도 하루로 센다(습관은 날 수).
//  ⚠️ 습관의 '한 날' 을 읽을 때는 a.habitLog 가 아니라 mdtHabitLog(a) 를 쓸 것. 쓰기(직접 체크)만 habitLog 다.
//  ⚠️ 폰 위젯도 같은 규칙이다: native-bridge.js buildHabits · MandalartPerf.habitLog · WidgetCloud.buildHabits.
function mdtHabitLinkList(a) {
  var o = a && a.habitLinks;
  if (!o || typeof o !== 'object') return [];
  return Object.keys(o).filter(function(k) { return o[k] && mdtEntryKey(o[k]); }).map(function(k) {
    return { key: k, e: o[k], v: mdtEntryView(o[k]) };
  });
}
function mdtHabitLog(a) {
  var own = (a && a.habitLog) || {};
  var list = mdtHabitLinkList(a);
  if (!list.length) return own;
  var out = Object.assign({}, own);
  list.forEach(function(x) { if (mdtDateValid(x.v.date)) out[x.v.date] = true; });
  return out;
}
// 날짜 → 그 날을 채운 연동 항목 이름들
function mdtHabitLinkDays(a) {
  var out = {};
  mdtHabitLinkList(a).forEach(function(x) {
    if (mdtDateValid(x.v.date)) (out[x.v.date] = out[x.v.date] || []).push(x.v.text || 'Linked');
  });
  return out;
}
function mdtHabitLinkAdd(year, sgId, actId, items) {
  var a = mdtFindAction(year, sgId, actId); if (!a || !items || !items.length) return;
  if (!a.habitLinks || typeof a.habitLinks !== 'object') a.habitLinks = {};
  items.forEach(function(it) {
    if (!it || a.habitLinks[it.key]) return;
    var e = {}; mdtFillLink(e, it);
    a.habitLinks[it.key] = e;
  });
  _mdtPick = null;
  mdtHabitLinksChanged(year, sgId, actId);
}
function mdtHabitLinkDel(year, sgId, actId, key) {
  var a = mdtFindAction(year, sgId, actId); if (!a || !a.habitLinks) return;
  delete a.habitLinks[key];
  mdtHabitLinksChanged(year, sgId, actId);
}
function mdtHabitLinksChanged(year, sgId, actId) {
  saveMandalarts();
  mdtRenderPerfModalBody(year, sgId, actId);
  if (typeof renderHomeHabitWidget === 'function') renderHomeHabitWidget();
}
// 사본(완료일 · 이름) 맞추기 — 나중에 그 Task 가 지워져도 한 날이 남는다. 바뀐 것이 있을 때만 true
function mdtHabitLinkSync(a) {
  var ch = false;
  mdtHabitLinkList(a).forEach(function(x) {
    if (x.v.missing || (x.e.date === x.v.date && x.e.text === x.v.text)) return;
    x.e.date = x.v.date; x.e.text = x.v.text; ch = true;
  });
  return ch;
}
function mdtHabitPickOpen() {
  if (_mdtPick) { mdtPickClose(); return; }
  _mdtPick = { habit: true, idx: -1, q: '', kind: 'all', hi: 0, list: [], revert: false, sel: {} };
  mdtPickRerender();
  mdtPickFocus();
}
// 습관 창의 연동 칸 — 걸린 목록 + 고르기 창
function mdtHabitLinksHtml(yr, sgId, a) {
  var list = mdtHabitLinkList(a), days = {};
  list.forEach(function(x) { if (x.v.date && x.v.date.indexOf(yr + '-') === 0) days[x.v.date] = 1; });
  var nDay = Object.keys(days).length;
  // 안 끝난 것 먼저, 끝난 것은 최근 것이 위
  list.sort(function(p, q) {
    if (!p.v.date !== !q.v.date) return p.v.date ? 1 : -1;
    return p.v.date < q.v.date ? 1 : (p.v.date > q.v.date ? -1 : 0);
  });
  var open = !!(_mdtPick && _mdtPick.habit);
  var rows = list.map(function(x) {
    var v = x.v, other = v.date && v.date.indexOf(yr + '-') !== 0;
    return '<div class="mdt-hl-row' + (v.date ? '' : ' is-open') + (v.missing ? ' is-gone' : '') + '">'
      + '<span class="mdt-pk-ico ' + (v.kind === 'step' ? 'step' : 'task') + '" title="' + (v.kind === 'step' ? 'To Do' : 'Task') + '"></span>'
      + '<span class="mdt-hl-date"' + (other ? ' title="Not in ' + yr + ' — not counted here"' : '') + '>' + (v.date ? escMdt(v.date) : (v.missing ? '—' : 'Open')) + '</span>'
      + '<span class="mdt-pk-main"><span class="mdt-pk-title">' + (v.missing ? 'Deleted · ' : '') + escMdt(v.text) + '</span>'
      +   (v.kind === 'step' && v.task ? '<span class="mdt-pk-sub">↳ ' + escMdt(mdtTaskText(v.task)) + '</span>' : '') + '</span>'
      + '<button type="button" class="mdt-perf-del" title="Unlink" aria-label="Unlink" data-key="' + escMdt(x.key) + '"'
      +   ' onclick="mdtHabitLinkDel(' + yr + ',' + sgId + ',' + a.id + ',this.dataset.key)">✕</button>'
      + '</div>';
  }).join('');
  return '<div class="mdt-hl">'
    + '<div class="mdt-hl-head"><span class="mdt-hl-t">Linked tasks</span>'
    +   (list.length ? '<span class="mdt-hl-n">' + list.length + ' · ' + nDay + (nDay === 1 ? ' day' : ' days') + '</span>' : '')
    +   '<button type="button" class="mdt-hl-add" aria-expanded="' + open + '" onclick="mdtHabitPickOpen()">+ Link task or to-do</button></div>'
    + (open ? mdtPickPanelHtml() : '')
    + (rows ? '<div class="mdt-hl-list">' + rows + '</div>' : '')
    + '</div>';
}

// ── 습관형 모달: 주간/일간 · (주간이면) 주 N회 · 성공기준% + 1~12월 날짜 달력 ──
function mdtBuildHabitModalBody(m, sg, a) {
  var yr = m.year, sgId = sg.id;
  var save = 'saveMandalarts();mdtRenderPerfModalBody(' + yr + ',' + sgId + ',' + a.id + ');';
  var daily = mdtHabitIsDaily(a);
  var head = '<div class="mdt-perf-goalrow">'
    + '<label>Goal</label>'
    + '<select class="mgt-type-sel" aria-label="Weekly or daily" onchange="mdtSetActType(' + yr + ',' + sgId + ',' + a.id + ',this.value)">'
    +   '<option value="habit-week"' + (daily ? '' : ' selected') + '>Weekly</option>'
    +   '<option value="habit-day"' + (daily ? ' selected' : '') + '>Daily</option></select>'
    + (daily ? '' :
        '<input type="text" inputmode="numeric" class="mdt-num-inp mdt-num-sm" value="' + (a.habitWeeklyTarget || 1) + '" title="Times a week"'
      +   ' onchange="saveActF(' + yr + ',' + sgId + ',' + a.id + ',\'habitWeeklyTarget\',+this.value);' + save + '">'
      + '<span class="mdt-perf-hint">× a week, in</span>')
    + '<input type="text" inputmode="numeric" class="mdt-num-inp mdt-num-sm" value="' + (a.successThreshold || 80) + '" title="Success (%)"'
    +   ' onchange="saveActF(' + yr + ',' + sgId + ',' + a.id + ',\'successThreshold\',+this.value);' + save + '">'
    + '<span class="mdt-perf-hint">% of ' + (daily ? MDT_HABIT_DAYS + ' days' : MDT_HABIT_WEEKS + ' weeks') + '</span>'
    + '</div>';
  return mdtPerfModalHead(m, sg, a) + head + mdtHabitLinksHtml(yr, sgId, a) + mdt12MonthCalHtml(yr, sgId, a);
}


// 1~12월 미니 캘린더 (클릭 시 toggleHabitDay)
function mdt12MonthCalHtml(year, sgId, a) {
  var log = mdtHabitLog(a);
  var linkDays = mdtHabitLinkDays(a);
  var today = new Date();
  var DOW = ['S','M','T','W','T','F','S'];
  var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var months = '';
  for (var mo = 0; mo < 12; mo++) {
    var daysIn = new Date(year, mo + 1, 0).getDate();
    var firstDow = new Date(year, mo, 1).getDay();
    var cells = DOW.map(function(d){ return '<span class="mc-dow">' + d + '</span>'; }).join('');
    for (var i = 0; i < firstDow; i++) cells += '<span class="mc-cell mc-empty"></span>';
    for (var d = 1; d <= daysIn; d++) {
      var cd = new Date(year, mo, d);
      var dKey = fmtHabitKey(cd);
      var isFuture = cd > today;
      var isDone = !!log[dKey];
      var isToday = (d === today.getDate() && mo === today.getMonth() && year === today.getFullYear());
      var cls = 'mc-cell' + (isDone ? ' mc-done' : '') + (linkDays[dKey] ? ' mc-linked' : '') + (isToday ? ' mc-today' : '') + (isFuture ? ' mc-future' : '');
      cells += '<span class="' + cls + '"' + (linkDays[dKey] ? ' title="' + escMdt(linkDays[dKey].join(' · ')) + '"' : '') + (isFuture ? '' : ' onclick="toggleHabitDay(' + year + ',' + sgId + ',' + a.id + ',\'' + dKey + '\')"') + '>' + d + '</span>';
    }
    months += '<div class="mc-month"><div class="mc-title">' + MONTHS[mo] + '</div><div class="mc-grid">' + cells + '</div></div>';
  }
  return '<div class="mdt-12mo-cal">' + months + '</div>';
}

// 그리드 행 (습관형은 아래에 월간 캘린더 행 추가: 캘린더 왼쪽 · 메모 오른쪽)
function buildMdtGridRow(m, sg, a) {
  var yr = m.year, sgId = sg.id;
  var tv = mdtActTypeVal(a);
  var typeSel = mdtTypeSelectHtml(yr, sgId, a.id, tv);

  var memoCell = '<div class="mdt-memo-box mdt-memo-sm" contenteditable="true" spellcheck="false" data-ph=""'
      + ' data-year="' + yr + '" data-sg="' + sgId + '" data-act="' + a.id + '" data-field="memo"'
      + ' onblur="saveActCE(this);saveMandalarts();">' + escMdt(a.memo || '').replace(/\n/g, '<br>') + '</div>';

  var html = '<tr class="mgt-row tl-dnd-row" id="mdt-grid-row-' + yr + '-' + sgId + '-' + a.id + '"'
    + ' ondragover="mdtActDragOver(event,' + a.id + ')" ondragleave="tlDragLeave(event)" ondrop="mdtActDrop(event,' + yr + ',' + sgId + ',' + a.id + ')">'
    + '<td class="mgt-td-drag">'
    + '<span class="tl-drag-handle" draggable="true" title="Drag to reorder"'
    + ' onmousedown="event.stopPropagation();" onclick="event.stopPropagation();"'
    + ' ondragstart="mdtActDragStart(event,' + a.id + ')" ondragend="tlDragEnd(event)">\u283F</span>'
    + '</td>'
    + '<td class="mgt-td-proj">'
    + '<span contenteditable="true" spellcheck="false" class="mdt-act-title-text"'
    + ' data-year="' + yr + '" data-sg="' + sgId + '" data-act="' + a.id + '"'
    + ' onblur="saveMdtActText(this);saveMandalarts();refreshMdtGridForAction(' + yr + ',' + sgId + ',' + a.id + ');"'
    + ' onkeydown="if(event.key===\'Enter\'){event.preventDefault();this.blur();}">'
    + (a.text ? escMdt(a.text) : '<span style="opacity:0.35;">Project ' + a.id + '</span>') + '</span>'
    + '</td>'
    + '<td class="mgt-td-type">' + typeSel + '</td>'
    + '<td class="mgt-td-perf">' + mdtPerfCellHtml(m, sg, a) + '</td>'
    + '<td class="mgt-td-memo">' + memoCell + '</td>'
    + '</tr>';

  return html;
}

function buildInlineAgencyHtml(year, sgId, a) {
  var tags = (a.agencies||[]).map(function(ag) {
    var col = getMdtAgencyColor(ag);
    return '<span class="mdt-atag" style="background:'+col.bg+';color:'+col.text+';">'
      + escMdt(ag)
      + '<button class="mdt-atag-del" onclick="removeActAgency(event,'+year+','+sgId+','+a.id+',\''+escMdt(ag).replace(/'/g,'&#39;')+'\')">&#215;</button>'
      + '</span>';
  }).join('');
  return tags
    + '<input class="mdt-tag-inp" placeholder="+ Tag"'
    + ' onkeydown="if(event.key===\'Enter\'){event.preventDefault();addActAgency(event,'+year+','+sgId+','+a.id+',this);}">';
}

function buildActionRow(m, sg, a) {
  var yr=m.year, sgId=sg.id, wPct=Math.min(100,Math.max(0,a.weight||0));
  return '<tr>'
    + '<td class="mdt-td-year"><input class="mdt-cell-inp" type="number" value="'+(a.recYear||yr)+'" min="2000" max="2100"'
    + ' onchange="saveActF('+yr+','+sgId+','+a.id+',\'recYear\',+this.value)"></td>'
    + '<td class="mdt-td-weight"><div class="mdt-weight-wrap"><div class="mdt-weight-top">'
    + '<input class="mdt-cell-inp mdt-weight-inp" type="number" value="'+wPct+'" min="0" max="100"'
    + ' onchange="saveActF('+yr+','+sgId+','+a.id+',\'weight\',+this.value);refreshBar(this)">'
    + '<span class="mdt-weight-pct-label">%</span></div>'
    + '<div class="mdt-weight-track"><div class="mdt-weight-fill" style="width:'+wPct+'%;"></div></div>'
    + '</div></td>'
    + '<td class="mdt-td-agency"><div class="mdt-agency-cell" id="mac-'+a.id+'">'+buildInlineAgencyHtml(yr,sgId,a)+'</div></td>'
    + '<td class="mdt-td-task"><div class="mdt-tasktitle-ro">'+escMdt(a.text||'')+'</div></td>'
    + '<td class="mdt-td-main"><div class="mdt-ce-cell" contenteditable="true" spellcheck="false"'
    + ' data-year="'+yr+'" data-sg="'+sgId+'" data-act="'+a.id+'" data-field="mainTasks"'
    + ' onblur="saveActCE(this)">'+escMdt(a.mainTasks||'').replace(/\n/g,'<br>')+'</div></td>'
    + '<td class="mdt-td-eval"><div class="mdt-ce-cell" contenteditable="true" spellcheck="false"'
    + ' data-year="'+yr+'" data-sg="'+sgId+'" data-act="'+a.id+'" data-field="evalIndicators"'
    + ' onblur="saveActCE(this)">'+escMdt(a.evalIndicators||'').replace(/\n/g,'<br>')+'</div></td>'
    + '<td class="mdt-td-mid"><div class="mdt-ce-cell" contenteditable="true" spellcheck="false"'
    + ' data-year="'+yr+'" data-sg="'+sgId+'" data-act="'+a.id+'" data-field="midtermNote"'
    + ' onblur="saveActCE(this)">'+escMdt(a.midtermNote||'').replace(/\n/g,'<br>')+'</div></td>'
    + '</tr>';
}


// ── Project 유형별 카드 렌더링 ──


// ── Project 유형별 카드 렌더링 ──

function fmtHabitKey(d) {
  return d.getFullYear() + '-'
    + String(d.getMonth()+1).padStart(2,'0') + '-'
    + String(d.getDate()).padStart(2,'0');
}

function calcHabitStats(a, year) {
  var log = mdtHabitLog(a);
  var today = new Date();
  // 연속일수
  var streak = 0;
  for (var i = 0; i < 365; i++) {
    var d = new Date(today.getTime()); d.setDate(d.getDate() - i);
    if (log[fmtHabitKey(d)]) streak++;
    else if (i > 0) break;
  }
  // 연간 달성률: 해당 연도 1/1 ~ (오늘 또는 연말) 경과일 중 달성일 비율
  var y = year || today.getFullYear();
  var yearStart = new Date(y, 0, 1);
  var yearEnd = new Date(y, 11, 31);
  var endDate = today < yearStart ? yearStart : (today > yearEnd ? yearEnd : today);
  var elapsedDays = Math.floor((endDate - yearStart) / 86400000) + 1;
  if (elapsedDays < 1) elapsedDays = 1;
  var cnt = 0;
  for (var j = 0; j < elapsedDays; j++) {
    var dd = new Date(y, 0, 1 + j);
    if (log[fmtHabitKey(dd)]) cnt++;
  }
  // 최근 7일
  var DOW = ['S','M','T','W','T','F','S'];
  var last7 = [];
  for (var k = 6; k >= 0; k--) {
    var day = new Date(today.getTime()); day.setDate(day.getDate() - k);
    var dk = fmtHabitKey(day);
    last7.push({
      key: dk, done: !!log[dk], future: day > today,
      dow: DOW[day.getDay()], day: day.getDate(),
      label: (day.getMonth()+1) + '/' + day.getDate()
    });
  }
  return { streak: streak, rate: Math.round(cnt / elapsedDays * 100), last7: last7 };
}

function mdtCalNav(year, sgId, actId, delta) {
  var key = year + '-' + sgId + '-' + actId;
  var today = new Date();
  var cur = mdtCalView[key] || { y: today.getFullYear(), m: today.getMonth() };
  var d = new Date(cur.y, cur.m + delta, 1);
  // 미래 달로는 이동 불가
  if (d.getFullYear() > today.getFullYear()
      || (d.getFullYear() === today.getFullYear() && d.getMonth() > today.getMonth())) return;
  mdtCalView[key] = { y: d.getFullYear(), m: d.getMonth() };
  _mdtRerenderActCard(year, sgId, actId);
}

// 이번 주 일요일 0시 반환
function mdtWeekStartOf(date) {
  var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - d.getDay());
  d.setHours(0, 0, 0, 0);
  return d;
}

// 액션카드/습관 상세 다시 그리기 (공용)
//  - Section 관리 그리드의 습관 상세(div.mgt-habit-detail)면 그리드 전체 재렌더
//  - 우측 실적 패널의 액션 카드면 카드만 교체
function _mdtRerenderActCard(year, sgId, actId) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  // 세부 실적관리 그리드가 열려 있으면 그리드 전체를 다시 그린다(캘린더는 달성현황 셀에 위치)
  if (document.querySelector('.mdt-grid-table')) { openSgDetail(year, sgId); return; }
  var card = document.getElementById('mdt-act-card-' + year + '-' + sgId + '-' + actId);
  if (!card) return;
  if (card.classList && card.classList.contains('mgt-habit-detail')) {
    openSgDetail(year, sgId);
  } else {
    card.outerHTML = buildActionCard(m, sg, a);
  }
}

function buildHabitCalendar(year, sgId, a) {
  var key = year + '-' + sgId + '-' + a.id;

  // 공용 셀 스타일
  var S_GRID = 'display:grid;grid-template-columns:repeat(7,1fr);gap:3px;margin-top:4px;';
  var S_DOW  = 'font-size:9px;text-align:center;color:var(--text-3);padding:1px 0;';
  // 세로 높이를 기존(정사각형)의 50%로 축소: aspect-ratio 2/1 (너비:높이 = 2:1)
  var S_CELL_BASE = 'aspect-ratio:2/1;border-radius:4px;font-size:10px;display:flex;align-items:center;justify-content:center;cursor:pointer;user-select:none;color:var(--text-2);background:var(--surface);';
  var S_DONE   = 'background:rgba(139,92,246,0.3);color:#a78bfa;font-weight:700;';
  var S_TODAY  = 'outline:1.5px solid rgba(139,92,246,0.65);';
  var S_FUTURE = 'opacity:0.25;pointer-events:none;';
  var S_EMPTY  = 'background:transparent;pointer-events:none;';
  var S_NAV    = 'cursor:pointer;background:var(--surface);border:1px solid var(--border);border-radius:5px;color:var(--text-2);font-size:13px;line-height:1;padding:1px 8px;user-select:none;';
  var S_NAV_OFF = S_NAV + 'opacity:0.25;pointer-events:none;';
  var DOW_KO = ['S','M','T','W','T','F','S'];

  // 월간 캘린더만 표시 (주간 전환 버튼 제거)
  var inner = _buildHabitMonthGrid(year, sgId, a, key, { S_GRID:S_GRID, S_DOW:S_DOW, S_CELL_BASE:S_CELL_BASE, S_DONE:S_DONE, S_TODAY:S_TODAY, S_FUTURE:S_FUTURE, S_EMPTY:S_EMPTY, S_NAV:S_NAV, S_NAV_OFF:S_NAV_OFF, DOW_KO:DOW_KO });

  return '<div style="margin-top:4px;">' + inner + '</div>';
}

// 월간 그리드
function _buildHabitMonthGrid(year, sgId, a, key, S) {
  var log = mdtHabitLog(a);
  var today = new Date();
  var view = mdtCalView[key] || { y: today.getFullYear(), m: today.getMonth() };
  var yr = view.y, mo = view.m;
  var daysInMonth = new Date(yr, mo + 1, 0).getDate();
  var firstDow = new Date(yr, mo, 1).getDay();
  var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var isCurMonth = (yr === today.getFullYear() && mo === today.getMonth());

  var html = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">'
    +   '<span style="' + S.S_NAV + '" onclick="mdtCalNav(' + year + ',' + sgId + ',' + a.id + ',-1)" title="Previous month">&#8249;</span>'
    +   '<span style="font-size:11px;color:var(--text-2);">' + MONTHS[mo] + ' ' + yr + '</span>'
    +   '<span style="' + (isCurMonth ? S.S_NAV_OFF : S.S_NAV) + '" onclick="mdtCalNav(' + year + ',' + sgId + ',' + a.id + ',1)" title="Next month">&#8250;</span>'
    + '</div>'
    + '<div style="' + S.S_GRID + '">';

  S.DOW_KO.forEach(function(d) { html += '<div style="' + S.S_DOW + '">' + d + '</div>'; });

  for (var i = 0; i < firstDow; i++) {
    html += '<div style="' + S.S_CELL_BASE + S.S_EMPTY + '"></div>';
  }

  for (var d = 1; d <= daysInMonth; d++) {
    var cellDate = new Date(yr, mo, d);
    var dKey = fmtHabitKey(cellDate);
    var isFuture = cellDate > today;
    var isDone   = !!log[dKey];
    var isToday  = d === today.getDate() && mo === today.getMonth() && yr === today.getFullYear();

    var style = S.S_CELL_BASE;
    if (isDone)   style += S.S_DONE;
    if (isToday)  style += S.S_TODAY;
    if (isFuture) style += S.S_FUTURE;

    html += '<div style="' + style + '"'
      + (isFuture ? '' : ' onclick="toggleHabitDay(' + year + ',' + sgId + ',' + a.id + ',\'' + dKey + '\')"')
      + '>' + d + '</div>';
  }

  html += '</div>';
  return html;
}

function toggleActQuarterDone(year, sgId, actId, qIdx) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  if (!Array.isArray(a.quarters)) a.quarters = defaultMdtQuarters();
  a.quarters[qIdx].done = !a.quarters[qIdx].done;
  markMdtDirty(year, sgId, actId);
  var card = document.getElementById('mdt-act-card-' + year + '-' + sgId + '-' + actId);
  if (card) card.outerHTML = buildActionCard(m, sg, a);
}

function saveActQuarterValue(year, sgId, actId, qIdx, value) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  if (!Array.isArray(a.quarters)) a.quarters = defaultMdtQuarters();
  a.quarters[qIdx].value = +value || 0;
  markMdtDirty(year, sgId, actId);
  var card = document.getElementById('mdt-act-card-' + year + '-' + sgId + '-' + actId);
  if (card) card.outerHTML = buildActionCard(m, sg, a);
}

// 달성형 실적 블록 (누적형: 연간목표 대비 누적 실적 / 실적형: 12월 달성 여부)
function buildAnnualTargetHtml(m, sg, a) {
  var yr = m.year, sgId = sg.id;
  // 실적형: 실적/목표(단위) 요약 + 진행바(클릭 시 실적 입력 모달)
  var perf = mdtActPerf(a, yr);
  return '<div class="mdt-annual-block">'
    + '<div class="mgt-perf-wrap" onclick="mdtOpenPerfModal(' + yr + ',' + sgId + ',' + a.id + ')" title="Results">'
    +   '<div class="mgt-perf-summary">' + escMdt(perf.label) + (perf.achieved ? ' <span class="mgt-perf-badge-sq on">Done</span>' : '') + '</div>'
    +   '<div class="mdt-perf-dash-bar mgt-perf-clickbar"><div class="mdt-perf-dash-fill" style="width:' + perf.pct + '%;background:' + sg.color + ';"></div></div>'
    + '</div>'
    + '</div>';
}

function buildTaskCardBody(m, sg, a) {
  var yr = m.year, sgId = sg.id;
  var S_ROW   = 'display:flex;align-items:flex-start;gap:10px;margin-bottom:8px;';
  var S_LABEL = 'font-size:11px;color:var(--text-3);min-width:52px;padding-top:3px;flex-shrink:0;';
  return '<div style="padding:4px 0;">'
    + buildAnnualTargetHtml(m, sg, a)
    + '<div style="' + S_ROW + 'flex-direction:column;gap:5px;">'
    +   '<span style="' + S_LABEL + '">Memo</span>'
    +   '<div class="mdt-memo-box" contenteditable="true" spellcheck="false" data-ph=""'
    +     ' data-year="' + yr + '" data-sg="' + sgId + '" data-act="' + a.id + '" data-field="memo"'
    +     ' onblur="saveActCE(this)">' + escMdt(a.memo || '').replace(/\n/g, '<br>') + '</div>'
    + '</div>'
    + '</div>';
}

function buildHabitCardBody(m, sg, a) {
  var yr = m.year, sgId = sg.id;
  var threshold = a.successThreshold || 80;
  var yearStat = mdtHabitStat(a, m.year);

  return '<div style="padding:4px 0;">'
    + '<div class="mdt-hb-settings">'
    +   (yearStat.daily ? 'Daily (' :
        '<input type="text" inputmode="numeric" class="mdt-hb-thr" value="' + (a.habitWeeklyTarget || 1) + '"'
    +     ' onchange="saveActF(' + yr + ',' + sgId + ',' + a.id + ',\'habitWeeklyTarget\',+this.value)" title="Times a week">× a week (')
    +   '<input type="text" inputmode="numeric" class="mdt-hb-thr" value="' + threshold + '"'
    +     ' onchange="saveActF(' + yr + ',' + sgId + ',' + a.id + ',\'successThreshold\',+this.value)" title="Success: share of ' + yearStat.unit + '">% of ' + yearStat.unit + ')'
    +   '<span class="mdt-hb-chip">' + yearStat.done + ' / ' + yearStat.total + ' ' + yearStat.unit + ' (<b>' + yearStat.rate + '</b>%)</span>'
    + '</div>'
    // 월간 캘린더(왼쪽) + 메모(오른쪽) — 주간 실적/주간 버튼 제거
    + '<div class="mdt-hb-main">'
    +   '<div class="mdt-hb-cal-col">' + buildHabitCalendar(yr, sgId, a) + '</div>'
    +   '<div class="mdt-hb-week-col">'
    +     '<div class="mdt-hb-memo-wrap">'
    +       '<span class="mdt-hb-lbl">Memo</span>'
    +       '<div class="mdt-memo-box mdt-memo-sm" contenteditable="true" spellcheck="false" data-ph=""'
    +         ' data-year="' + yr + '" data-sg="' + sgId + '" data-act="' + a.id + '" data-field="memo"'
    +         ' onblur="saveActCE(this)">' + escMdt(a.memo || '').replace(/\n/g, '<br>') + '</div>'
    +     '</div>'
    +   '</div>'
    + '</div>'
    + '</div>';
}


function buildActionCard(m, sg, a) {
  if (!a.trackingType)           a.trackingType = 'task';
  if (!a.successThreshold)       a.successThreshold = 80;
  if (!a.habitLog)               a.habitLog = {};
  if (!a.resultMonths)           a.resultMonths = {};
  if (a.habitWeeklyTarget == null) a.habitWeeklyTarget = 1;
  if (a.annualTarget === undefined) a.annualTarget = 0;
  if (a.annualUnit === undefined)   a.annualUnit = '';
  if (!Array.isArray(a.quarters))   a.quarters = defaultMdtQuarters();
  var yr = m.year, sgId = sg.id;
  var isHabit = a.trackingType === 'habit';
  var titleDisp = a.text ? escMdt(a.text) : '<span style="opacity:0.35;">Project ' + a.id + '</span>';

  var tv = mdtActTypeVal(a);
  var typeToggle = mdtTypeSelectHtml(yr, sgId, a.id, tv);

  var body = isHabit ? buildHabitCardBody(m, sg, a) : buildTaskCardBody(m, sg, a);

  var dirtyClass = mdtDirtyCards[mdtCardKey(yr, sgId, a.id)] ? ' mdt-card-dirty' : '';
  var saveBtn = '<button class="mdt-act-save-btn" onclick="commitMdtCard(' + yr + ',' + sgId + ',' + a.id + ')">Save</button>';

  return '<div class="mdt-act-card' + dirtyClass + '" id="mdt-act-card-' + yr + '-' + sgId + '-' + a.id + '">'
    + '<div class="mdt-act-card-header">'
    +   '<div class="mdt-act-card-title">'
    +     '<span class="mdt-inner-cb" onclick="toggleMdtAction(' + yr + ',' + sgId + ',' + a.id + ')" style="font-size:15px;margin-right:6px;">'
    +       (a.completed ? '&#9745;' : '&#9744;') + '</span>'
    +     '<span contenteditable="true" spellcheck="false" class="mdt-act-title-text"'
    +       ' data-year="' + yr + '" data-sg="' + sgId + '" data-act="' + a.id + '"'
    +       ' onblur="saveMdtActText(this)"'
    +       ' onkeydown="if(event.key===\'Enter\'){event.preventDefault();this.blur();}">'
    +       titleDisp + '</span>'
    +   '</div>'
    +   typeToggle
    +   saveBtn
    + '</div>'
    + '<div class="mdt-act-card-body">' + body + '</div>'
    + '</div>';
}

// #4: 액션카드 변경 사항 영구 저장 (저장 버튼 클릭 시에만)
function commitMdtCard(year, sgId, actId) {
  saveMandalarts();
  delete mdtDirtyCards[mdtCardKey(year, sgId, actId)];
  var card = document.getElementById('mdt-act-card-' + year + '-' + sgId + '-' + actId);
  if (card) card.classList.remove('mdt-card-dirty');
  refreshMdtGridForAction(year, sgId, actId);
  if (typeof updateCategoryCounts === 'function') updateCategoryCounts();
  if (typeof renderHomeHabitWidget === 'function') renderHomeHabitWidget();
  var btn = card ? card.querySelector('.mdt-act-save-btn') : null;
  if (btn) {
    btn.textContent = '✓ Saved';
    setTimeout(function(){ btn.textContent = 'Save'; }, 1200);
  }
}

// 저장 시 만다라트 그리드 셀(텍스트/완료 배경) 갱신
function refreshMdtGridForAction(year, sgId, actId) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  var a = sg.actions.find(function(x){ return x.id === actId; }); if (!a) return;
  var textEl = document.querySelector('.mdt-inner-text[data-year="' + year + '"][data-sg="' + sgId + '"][data-act="' + actId + '"]');
  if (textEl) {
    textEl.textContent = a.text;
    textEl.classList.toggle('mdt-cell-empty', !a.text);
    var isDone = mdtActDone(a, year);
    textEl.classList.toggle('mdt-cell-done-text', isDone);
    var cell = textEl.closest('.mdt-inner-cell');
    if (cell) {
      cell.classList.toggle('mdt-proj-done', isDone);
      if (isDone) {
        cell.style.background = mdtLighten(sg.color, 70);
        cell.style.borderColor = mdtLighten(sg.color, 60);
      } else {
        cell.style.background = '';
        cell.style.borderColor = '';
      }
    }
    mdtAutoFitText();
  }
}

function toggleHabitDay(year, sgId, actId, dateKey) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s) { return s.id === sgId; }); if (!sg) return;
  var a  = sg.actions.find(function(x) { return x.id === actId; }); if (!a) return;
  // 연동한 Task · To Do 가 채운 날은 여기서 못 푼다 — 무엇이 채웠는지 알려 준다
  var by = mdtHabitLinkDays(a)[dateKey];
  if (by) { if (typeof showNbToast === 'function') showNbToast('Done by linked "' + by[0] + '"' + (by.length > 1 ? ' +' + (by.length - 1) : '')); return; }
  if (!a.habitLog) a.habitLog = {};
  if (a.habitLog[dateKey]) delete a.habitLog[dateKey];
  else a.habitLog[dateKey] = true;
  saveMandalarts();   // home Habit Tracker와 즉시 연동
  if (document.getElementById('mdt-perf-modal-overlay')) mdtRenderPerfModalBody(year, sgId, actId);
  _mdtRerenderActCard(year, sgId, actId);
  if (typeof renderHomeHabitWidget === 'function') renderHomeHabitWidget();
}

function setActTrackingType(year, sgId, actId, type) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s) { return s.id === sgId; }); if (!sg) return;
  var a  = sg.actions.find(function(x) { return x.id === actId; }); if (!a) return;
  a.trackingType = type;
  markMdtDirty(year, sgId, actId);
  var card = document.getElementById('mdt-act-card-' + year + '-' + sgId + '-' + actId);
  if (card) card.outerHTML = buildActionCard(m, sg, a);
}

function getAllHabitActions() {
  var result = [];
  if (typeof loadMandalarts === 'function') loadMandalarts();
  mandalarts.forEach(function(m) {
    (m.subGoals || []).forEach(function(sg) {
      (sg.actions || []).filter(function(a) { return a.trackingType === 'habit' && a.text; })
        .forEach(function(a) {
          result.push({ m: m, sg: sg, a: a });
        });
    });
  });
  return result;
}


function saveActF(year,sgId,actId,field,value) {
  var m=getMdt(year); if(!m) return;
  var sg=m.subGoals.find(function(s){return s.id===sgId;}); if(!sg) return;
  var a=sg.actions.find(function(x){return x.id===actId;}); if(!a) return;
  a[field]=value;
  // #4: 메모리만 반영 (저장 버튼 클릭 시 영구 저장)
  markMdtDirty(year, sgId, actId);
}
function saveActCE(el) {
  saveActF(+el.dataset.year,+el.dataset.sg,+el.dataset.act,el.dataset.field,el.innerText.trim());
}
function refreshBar(input) {
  var pct=Math.min(100,Math.max(0,+input.value||0));
  var fill=input.closest('tr')?input.closest('tr').querySelector('.mdt-weight-fill'):null;
  if(fill) fill.style.width=pct+'%';
}
function addActAgency(event,year,sgId,actId,inputEl) {
  event.stopPropagation();
  var name=(inputEl.value||'').trim(); if(!name) return;
  var m=getMdt(year); if(!m) return;
  var sg=m.subGoals.find(function(s){return s.id===sgId;}); if(!sg) return;
  var a=sg.actions.find(function(x){return x.id===actId;}); if(!a) return;
  if(!Array.isArray(a.agencies)) a.agencies=[];
  if(!a.agencies.includes(name)) a.agencies.push(name);
  inputEl.value=''; saveMandalarts();
  var cell=document.getElementById('mac-'+actId);
  if(cell) cell.innerHTML=buildInlineAgencyHtml(year,sgId,a);
}
function removeActAgency(event,year,sgId,actId,name) {
  event.stopPropagation();
  var m=getMdt(year); if(!m) return;
  var sg=m.subGoals.find(function(s){return s.id===sgId;}); if(!sg) return;
  var a=sg.actions.find(function(x){return x.id===actId;}); if(!a) return;
  a.agencies=(a.agencies||[]).filter(function(ag){return ag!==name;});
  saveMandalarts();
  var cell=document.getElementById('mac-'+actId);
  if(cell) cell.innerHTML=buildInlineAgencyHtml(year,sgId,a);
}

function getMdtSubGoalOptions(year) {
  var m = year ? getMdt(year) : (currentMdtYear ? getMdt(currentMdtYear) : null);
  if (!m) return [];
  return m.subGoals.map(function(sg) {
    return { id: sg.id, year: m.year, text: sg.text, emoji: sg.emoji, color: sg.color };
  });
}

// ============================================
//  🎯 만다라트 PROJECT 상세 모달
// ============================================

function openMdtProjectModal(year, sgId) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;

  // 기존 모달 제거
  var old = document.getElementById('mdt-proj-modal-overlay');
  if (old) old.remove();

  if (!sg.smart) sg.smart = { specific:'', measurable:'', achievable:'', relevant:'', timeBound:'' };
  if (sg.notes === undefined) sg.notes = '';

  var smartFields = [
    { key:'specific',   icon:'🎯', label:'Specific',   desc:'What exactly will you achieve?' },
    { key:'measurable', icon:'📏', label:'Measurable', desc:'How will you measure it?' },
    { key:'achievable', icon:'💪', label:'Achievable', desc:'Is it achievable?' },
    { key:'relevant',   icon:'🔗', label:'Relevant',   desc:'Why does it matter to you?' },
    { key:'timeBound',  icon:'⏰', label:'Time-bound', desc:'By when?' }
  ];

  var done  = sg.actions.filter(function(a){ return mdtActDone(a, year); }).length;
  var total = sg.actions.length;
  var pct   = total > 0 ? Math.round(done/total*100) : 0;

  var smartHtml = smartFields.map(function(sf) {
    return '<div class="mdt-proj-field">'
      + '<div class="mdt-proj-field-label"><span>' + sf.icon + '</span><strong>' + sf.label + '</strong><span class="mdt-proj-field-desc">' + sf.desc + '</span></div>'
      + '<textarea class="mdt-proj-ta" id="mdt-proj-' + sf.key + '" placeholder="' + sf.desc + '">' + escMdt(sg.smart[sf.key] || '') + '</textarea>'
      + '</div>';
  }).join('');

  var html = '<div class="mdt-proj-overlay" id="mdt-proj-modal-overlay" onclick="if(event.target===this)closeMdtProjectModal()">'
    + '<div class="mdt-proj-modal">'
    + '<div class="mdt-proj-modal-header" style="border-bottom:3px solid ' + sg.color + ';">'
    +   '<div class="mdt-proj-modal-title">'
    +     '<span style="font-size:24px;">' + sg.emoji + '</span>'
    +     '<span>' + escMdt(sg.text) + '</span>'
    +   '</div>'
    +   '<div class="mdt-proj-modal-prog">'
    +     '<span class="mdt-proj-prog-num" style="color:' + sg.color + ';">' + done + '/' + total + '</span>'
    +     '<div class="mdt-proj-prog-bar"><div class="mdt-proj-prog-fill" style="width:' + pct + '%;background:' + sg.color + ';"></div></div>'
    +   '</div>'
    +   '<button class="mdt-proj-close" onclick="closeMdtProjectModal()">✕</button>'
    + '</div>'
    + '<div class="mdt-proj-modal-body">'
    +   '<div class="mdt-proj-section-title">SMART goal</div>'
    +   smartHtml
    +   '<div class="mdt-proj-section-title" style="margin-top:16px;">Notes</div>'
    +   '<textarea class="mdt-proj-ta mdt-proj-notes" id="mdt-proj-notes" aria-label="Notes">' + escMdt(sg.notes || '') + '</textarea>'
    + '</div>'
    + '<div class="mdt-proj-modal-footer">'
    +   '<button class="mdt-proj-cancel" onclick="closeMdtProjectModal()">Cancel</button>'
    +   '<button class="mdt-proj-save" onclick="saveMdtProjectModal(' + year + ',' + sgId + ')" style="background:' + sg.color + ';">Save</button>'
    + '</div>'
    + '</div></div>';

  document.body.insertAdjacentHTML('beforeend', html);
}

function closeMdtProjectModal() {
  var el = document.getElementById('mdt-proj-modal-overlay');
  if (el) el.remove();
}

function saveMdtProjectModal(year, sgId) {
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  if (!sg.smart) sg.smart = {};
  ['specific','measurable','achievable','relevant','timeBound'].forEach(function(k) {
    var el = document.getElementById('mdt-proj-' + k);
    if (el) sg.smart[k] = el.value;
  });
  var notesEl = document.getElementById('mdt-proj-notes');
  if (notesEl) sg.notes = notesEl.value;
  saveMandalarts();
  closeMdtProjectModal();
  // 센터 셀 힌트 업데이트 (SMART가 채워지면 색상 변경)
  var hasContent = Object.values(sg.smart).some(function(v){ return v && v.trim(); });
  var center = document.querySelector('[data-prog="' + year + '-' + sgId + '"] .mdt-ic-edit-hint');
  if (center) center.textContent = hasContent ? 'Details' : 'Details';
}

// ============================================================
//  🔀 Section / Project 드래그 순서 변경 (라이프휠·만다라트 공용)
//  - 데이터 배열/ID는 건드리지 않고 "표시 순서(order)"만 저장 → Task 연결 안전
//  - Section 순서는 라이프휠·만다라트가 공유(양쪽에 함께 저장)해 항상 동기화
// ============================================================
function tlSanitizeOrder(ord, n) {
  var out = [], seen = {};
  if (Array.isArray(ord)) ord.forEach(function(v){ v = +v; if (v >= 0 && v < n && !seen[v]) { seen[v] = 1; out.push(v); } });
  for (var i = 0; i < n; i++) if (!seen[i]) out.push(i);
  return out;
}
function tlMoveInOrder(order, fromId, toId, after) {
  if (fromId === toId) return order.slice();
  var a = order.slice();
  var fi = a.indexOf(fromId); if (fi < 0) return a;
  var mv = a.splice(fi, 1)[0];
  var ti = a.indexOf(toId); if (ti < 0) ti = a.length; else if (after) ti += 1;
  a.splice(ti, 0, mv);
  return a;
}
// Section 표시순서(섹션 인덱스 0..7의 순열) — 만다라트·라이프휠 레코드에 함께 저장
function tlGetSectionOrder(year) {
  var ord = null;
  var m = (typeof getMdt === 'function') ? getMdt(year) : null;
  if (m && Array.isArray(m.sectionOrder)) ord = m.sectionOrder;
  if (!ord) { var lw = (typeof getLwYear === 'function') ? getLwYear(year) : null; if (lw && Array.isArray(lw.sectionOrder)) ord = lw.sectionOrder; }
  return tlSanitizeOrder(ord, 8);
}
function tlSetSectionOrder(year, ord) {
  ord = tlSanitizeOrder(ord, 8);
  var m = (typeof getMdt === 'function') ? getMdt(year) : null;
  if (m) { m.sectionOrder = ord; if (typeof saveMandalarts === 'function') saveMandalarts(); }
  var lw = (typeof getLwYear === 'function') ? getLwYear(year) : null;
  if (lw) { lw.sectionOrder = ord; if (typeof saveLifeWheel === 'function') saveLifeWheel(); }
}
// Project(action) 표시순서(action id 목록) — 해당 subGoal 에 저장
function tlGetActionOrder(sg) {
  var ids = (sg.actions || []).map(function(a){ return a.id; });
  var ord = Array.isArray(sg.actionOrder) ? sg.actionOrder.filter(function(id){ return ids.indexOf(id) >= 0; }) : [];
  ids.forEach(function(id){ if (ord.indexOf(id) < 0) ord.push(id); });
  return ord;
}

// ── 공용 드래그 상태/헬퍼 ──
var _tlDrag = null;
function tlClearDrops(except) {
  document.querySelectorAll('.tl-drop-before, .tl-drop-after').forEach(function(el){
    if (el !== except) { el.classList.remove('tl-drop-before'); el.classList.remove('tl-drop-after'); }
  });
}
function tlDragEnd() {
  _tlDrag = null;
  document.querySelectorAll('.tl-dragging').forEach(function(el){ el.classList.remove('tl-dragging'); });
  tlClearDrops(null);
}
function tlDragLeave(ev) {
  var r = ev.currentTarget;
  if (r) { r.classList.remove('tl-drop-before'); r.classList.remove('tl-drop-after'); }
}
function tlGenericStart(ev, type, id) {
  _tlDrag = { type: type, id: id };
  ev.dataTransfer.effectAllowed = 'move';
  try { ev.dataTransfer.setData('text/plain', String(id)); } catch (e) {}
  var row = ev.currentTarget.closest ? ev.currentTarget.closest('.tl-dnd-row') : null;
  if (row) setTimeout(function(){ row.classList.add('tl-dragging'); }, 0);
}
function tlGenericOver(ev, type, id) {
  if (!_tlDrag || _tlDrag.type !== type) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = 'move';
  var row = ev.currentTarget;
  if (id === _tlDrag.id) { tlClearDrops(null); return; }
  tlClearDrops(row);
  var rect = row.getBoundingClientRect();
  var after = ev.clientY > rect.top + rect.height / 2;
  row.classList.toggle('tl-drop-after', after);
  row.classList.toggle('tl-drop-before', !after);
}
function tlDropIsAfter(ev) {
  var row = ev.currentTarget;
  if (!row) return false;
  var r = row.getBoundingClientRect();
  return ev.clientY > r.top + r.height / 2;
}

// ── 만다라트 Section(대시보드 카드) 순서 변경 ──
function mdtSecDragStart(ev, idx) { tlGenericStart(ev, 'sec', idx); }
function mdtSecDragOver(ev, idx)  { tlGenericOver(ev, 'sec', idx); }
function mdtSecDrop(ev, idx) {
  ev.preventDefault();
  if (!_tlDrag || _tlDrag.type !== 'sec') { tlDragEnd(); return; }
  var from = _tlDrag.id, after = tlDropIsAfter(ev);
  tlDragEnd();
  if (from === idx) return;
  var year = (typeof currentMdtYear !== 'undefined' && currentMdtYear) ? currentMdtYear : (typeof appGetYear === 'function' ? appGetYear() : null);
  tlSetSectionOrder(year, tlMoveInOrder(tlGetSectionOrder(year), from, idx, after));
  if (typeof renderMdtPerfPanel === 'function') renderMdtPerfPanel(year);
  if (typeof refreshMdtGrid === 'function') refreshMdtGrid(year);   // 왼쪽 3×3 표도 같은 순서로
}

// ── 만다라트 Project(action 카드) 순서 변경 ──
function mdtActDragStart(ev, actId) { tlGenericStart(ev, 'act', actId); }
function mdtActDragOver(ev, actId)  { tlGenericOver(ev, 'act', actId); }
function mdtActDrop(ev, year, sgId, actId) {
  ev.preventDefault();
  if (!_tlDrag || _tlDrag.type !== 'act') { tlDragEnd(); return; }
  var from = _tlDrag.id, after = tlDropIsAfter(ev);
  tlDragEnd();
  if (from === actId) return;
  var m = getMdt(year); if (!m) return;
  var sg = m.subGoals.find(function(s){ return s.id === sgId; }); if (!sg) return;
  sg.actionOrder = tlMoveInOrder(tlGetActionOrder(sg), from, actId, after);
  if (typeof saveMandalarts === 'function') saveMandalarts();
  // 세부 실적관리 그리드가 열려 있으면 그리드를 다시 그림, 아니면 실적 패널 갱신
  if (document.querySelector('.mdt-grid-table')) { if (typeof openSgDetail === 'function') openSgDetail(year, sgId); }
  else if (typeof renderMdtPerfPanel === 'function') renderMdtPerfPanel(year);
}
