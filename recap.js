// =============================================================
//  📈 Recap (2026-11-27, 사용자 요청 — 새 메뉴)
//  Home 과 같은 6×5 위젯 격자. 격자 엔진(home.js hw*)을 그대로 쓰고, 판만 바꿔 끼운다(hwUseBoard).
//    · 위젯 배치 · 크기 · 칸 크기는 Home 과 같은 방법으로 바꾼다(우클릭 › 위젯 배치, 또는 설정 › Recap › 배치 바꾸기).
//      저장은 recap-layout-v2 (이 기기 전용, 2026-12-11 v1 → v2 — recapMigrateV1). 켜고 끄기는 설정 › Recap 탭(settings.js buildTabBoard, 2026-11-30).
//      기본 배치는 30칸이 꽉 차 있다 — 옮기기는 다른 위젯 위에 놓아 자리를 맞바꾸는 것으로 한다(home.js hwDropPlan).
//  위젯은 Home 과 같은 목록에서 고른다(2026-11-30 — 아래 RECAP_WIDGETS). 기본으로 켜진 네 개:
//    · Mandalart     — Home 의 Mandalart 위젯 그대로 (renderHomeMandalartWidget)
//    · Calendar (연) — 예전 Calendar '연' 보기를 위젯으로 옮겼다. 날짜를 누르면 Calendar 주 보기, 달 이름을 누르면 월 보기
//    · Weekly Tracker — 1~53주 번호 단추. 주를 누르면 그 주의 주간업무(금주 실적 · 차주 계획 · 별점 · Retrospective)를 쓰는 창이 뜬다
//      (사용자 결정 2026-11-27). 저장하는 곳은 예전 그대로 my-tasklog-journal 의 그 주 문서다(손댄 칸만 쓴다).
//    · Habit Tracker (연) — 습관마다 올해 1~12월을 주 단위 색 칸(히트맵)과 달성률로 (2026-12-11, 사용자 결정)
//  ⚠️ 위젯을 늘리면 home.js HW_WIDGET_CATALOG 에 더하고(home · recap 기본값 둘 다), 격자를 바꾸면 lkey 를 올릴 것.
// =============================================================

// 위젯은 Home 과 함께 쓴다 (2026-11-30, 사용자 요청) — 목록 · 기본값은 home.js HW_WIDGET_CATALOG 의 recap 칸.
//  기본으로 켜진 것은 Mandalart · Calendar 연 · Weekly Tracker · Habit Tracker 연, Home 위젯은 꺼진 채로 고를 수 있다.
//  연간 달력 · Weekly Tracker 도 Home 에서 켤 수 있다 — 그리는 함수가 판을 가리지 않는다(요소 id 로만 찾는다).
var RECAP_WIDGETS = hwBoardWidgets('recap');
var RECAP_BOARD = { id: 'recap', lkey: 'recap-layout-v2', widgets: RECAP_WIDGETS, cols: 6, rows: 5, render: 'renderRecapView', migrate: recapMigrateV1 };

// v1 → v2 (2026-12-11): Habit Tracker(연) 위젯을 더했다. 예전 기본 배치는 30칸이 꽉 차 있어 빈자리가 없다.
//  · 배치를 손대지 않았으면 새 기본 배치를 쓴다(칸 크기는 지킨다)
//  · 손댔으면 그 배치를 지키고, 새 위젯은 빈자리에 — 없으면 가장 큰 위젯의 아래(또는 오른쪽)를 나눠 앉힌다
//  v1 은 지우지 않는다. 설정의 '기본값으로 되돌리기' 는 v2 를 '{}' 로 덮으므로 다시 옮겨지지 않는다.
function recapMigrateV1() {
  var old = null;
  try { old = JSON.parse(localStorage.getItem('recap-layout-v1')); } catch (e) {}
  if (!old || typeof old !== 'object') return null;
  var NEW = 'rc-habit-widget';
  var OLD = { 'mandalart-widget': { c: 1, r: 1, w: 2, h: 5 }, 'rc-year-widget': { c: 3, r: 1, w: 4, h: 3 }, 'rc-track-widget': { c: 3, r: 4, w: 4, h: 2 } };
  var vis = old.visible || {}, place = old.place || {}, cur = {}, out = {};
  if (Array.isArray(old.cols)) out.cols = old.cols;
  if (Array.isArray(old.rows)) out.rows = old.rows;
  RECAP_WIDGETS.forEach(function (w) {
    if (w.id === NEW) return;
    var on = (typeof vis[w.id] === 'boolean') ? vis[w.id] : !!OLD[w.id];
    var p = place[w.id] || OLD[w.id] || w.def;
    if (on) cur[w.id] = { c: p.c, r: p.r, w: p.w, h: p.h };
  });
  var ids = Object.keys(cur);
  var untouched = ids.length === 3 && ids.every(function (id) { return OLD[id] && JSON.stringify(OLD[id]) === JSON.stringify(cur[id]); });
  if (untouched) return out;

  function free(p) {
    if (p.c + p.w > 7 || p.r + p.h > 6) return false;
    return !ids.some(function (id) {
      var q = cur[id];
      return p.c < q.c + q.w && q.c < p.c + p.w && p.r < q.r + q.h && q.r < p.r + p.h;
    });
  }
  var spot = null;
  [[4, 2], [3, 3], [3, 2], [2, 3], [2, 2], [3, 1], [2, 1]].some(function (s) {
    for (var r = 1; r <= 5; r++) for (var c = 1; c <= 6; c++) {
      var p = { c: c, r: r, w: s[0], h: s[1] };
      if (free(p)) { spot = p; return true; }
    }
    return false;
  });
  if (!spot) {
    // 네 줄 넘는 위젯을 먼저 나눈다 — 세 줄짜리를 나누면 새 위젯이 한 줄뿐이라 습관이 몇 개 안 보인다
    var big = ids.slice().sort(function (a, b) {
      var p = cur[a], r = cur[b];
      return ((r.h >= 4) - (p.h >= 4)) || (r.w * r.h - p.w * p.h);
    })[0], q = cur[big];
    if (q && q.h >= 3) { var dh = q.h >= 4 ? 2 : 1; q.h -= dh; spot = { c: q.c, r: q.r + q.h, w: q.w, h: dh }; }
    else if (q && q.w >= 2) { var dw = Math.floor(q.w / 2); q.w -= dw; spot = { c: q.c + q.w, r: q.r, w: dw, h: q.h }; }
    else if (q && q.h === 2) { q.h = 1; spot = { c: q.c, r: q.r + 1, w: q.w, h: 1 }; }
  }
  out.place = Object.assign({}, place, cur);
  out.visible = Object.assign({}, vis);
  ids.forEach(function (id) { out.visible[id] = true; });
  Object.keys(OLD).forEach(function (id) { if (ids.indexOf(id) < 0) out.visible[id] = false; });
  out.visible[NEW] = !!spot;
  if (spot) out.place[NEW] = spot;
  return out;
}

function rcEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function renderRecapView() {
  var content = document.getElementById('page-content');
  if (!content || typeof hwUseBoard !== 'function') return;
  hwUseBoard(RECAP_BOARD);
  if (typeof renderHomeEditBtn === 'function') renderHomeEditBtn();
  content.innerHTML = buildHomeLayout().replace('<div class="home-page">', '<div class="home-page recap-page">');
  hwVisibleWidgets().forEach(function (w) {
    var fn = window[w.render];
    if (typeof fn === 'function') { try { fn(); } catch (e) { console.warn('[recap]', w.id, e); } }
  });
  hwInitLayout();
}

// 격자 엔진이 크기를 바꿀 때마다 부른다 (home.js hwSyncResponsive). 연간 달력은 Home 에도 놓일 수 있다 — 판을 가리지 않는다
function recapSyncResponsive() {
  if (document.getElementById('rcyear-body')) rcYearFit();
  if (document.getElementById('rctrk-body')) rcTrackFit();
}

// ── Calendar (연) 위젯 ─────────────────────────────────
var _rcYear = new Date().getFullYear();
function rcYearCounts(year) {
  var counts = {};
  if (typeof calCollectItems !== 'function') return counts;
  var show = (typeof calShow === 'function') ? calShow() : null;
  function add(d) { var k = _calKey(d); counts[k] = (counts[k] || 0) + 1; }
  calCollectItems().forEach(function (it) {
    if (show && typeof calItemVisible === 'function' && !calItemVisible(it, show)) return;
    if (it.anchor !== 'bar') { if (it.date.getFullYear() === year) add(it.date); return; }
    var day = new Date(it.date);
    for (var n = 0; day < it.end && n < 366; n++) {
      if (day.getFullYear() === year) add(day);
      day.setDate(day.getDate() + 1);
    }
  });
  return counts;
}
function renderRecapYearWidget() {
  var el = document.getElementById('rcyear-body');
  if (!el) return;
  if (typeof calMonthGridHtml !== 'function') { el.innerHTML = emptyWidget('', ''); return; }
  var y = _rcYear, counts = rcYearCounts(y);
  var total = Object.keys(counts).reduce(function (n, k) { return n + counts[k]; }, 0);
  var months = '';
  for (var m = 0; m < 12; m++) {
    months += '<section class="tlc-ymonth">'
      + '<button type="button" class="tlc-ymonth-t" onclick="rcYearMonth(' + y + ',' + m + ')" title="Open in Calendar">' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m] + '</button>'
      + calMonthGridHtml(y, m, { counts: counts, onclick: 'rcYearPick' })
      + '</section>';
  }
  el.innerHTML = '<div class="rcw-head">'
    + '<button type="button" class="rcw-nav" onclick="rcYearStep(-1)" aria-label="Previous year">‹</button>'
    + '<span class="rcw-title">' + y + '</span>'
    + '<button type="button" class="rcw-nav" onclick="rcYearStep(1)" aria-label="Next year">›</button>'
    + (y !== new Date().getFullYear() ? '<button type="button" class="rcw-today" onclick="rcYearStep(0)">This year</button>' : '')
    + '<span class="rcw-sum">' + total + ' items</span>'
    + '</div>'
    + '<div class="rcy-wrap"><div class="tlc-year-grid rcy-grid">' + months + '</div></div>';
  rcYearFit();
}
function rcYearStep(d) { _rcYear = d ? _rcYear + d : new Date().getFullYear(); renderRecapYearWidget(); }
// 날짜 → WEEK, 달 이름 → CALENDAR (calGoDate 가 그 페이지로 옮긴다, 2026-12-11)
function rcYearPick(key) { if (typeof calGoDate === 'function') calGoDate(key, 'week'); }
function rcYearMonth(y, m) { if (typeof calGoDate === 'function') calGoDate(y + '-' + String(m + 1).padStart(2, '0') + '-01', 'month'); }
// 12달을 위젯 칸에 꽉 맞춘다 — Calendar 연 보기(calYearFit)와 같은 계산, 간격만 작다
var RCY_GX = 12, RCY_GY = 8, RCY_CG = 2, RCY_MIN = 9;
function rcYearFit() {
  var wrap = document.querySelector('#rcyear-body .rcy-wrap');
  var grid = wrap ? wrap.querySelector('.rcy-grid') : null;
  if (!grid) return;
  grid.classList.remove('rcy-fit');
  grid.style.gridTemplateColumns = grid.style.gridTemplateRows = '';
  var W = wrap.clientWidth, H = wrap.clientHeight;
  if (W < 80 || H < 60) return;
  var title = grid.querySelector('.tlc-ymonth-t'), dow = grid.querySelector('.tlc-mg-dow');
  var titleH = title ? title.offsetHeight + (parseFloat(getComputedStyle(title).marginBottom) || 0) : 18;
  var dowH = dow ? dow.offsetHeight : 12;
  var best = null;
  for (var cols = 1; cols <= 6; cols++) {
    var rows = Math.ceil(12 / cols);
    var mw = (W - RCY_GX * (cols - 1)) / cols, mh = (H - RCY_GY * (rows - 1)) / rows;
    var s = Math.min((mw - RCY_CG * 6) / 7, (mh - titleH - dowH - RCY_CG * 6) / 6);
    var score = s + (12 % cols === 0 ? 0.5 : 0);
    if (!best || score > best.score) best = { cols: cols, rows: rows, s: s, score: score };
  }
  if (!best || best.s < RCY_MIN) return;   // 너무 작다 — 스크롤로 둔다
  grid.classList.add('rcy-fit');
  grid.style.gridTemplateColumns = 'repeat(' + best.cols + ', minmax(0, 1fr))';
  grid.style.gridTemplateRows = 'repeat(' + best.rows + ', minmax(0, 1fr))';
  grid.style.setProperty('--tlc-yfs', Math.max(8, Math.min(13, best.s * 0.45)).toFixed(1) + 'px');
}

// ── Weekly Tracker 위젯 ────────────────────────────────
var _rcTrackYear = new Date().getFullYear();
function rcJournal() {
  if (typeof loadJournal === 'function') loadJournal();
  return (typeof journalData !== 'undefined' && journalData) ? journalData : {};
}
function renderRecapTrackerWidget() {
  var el = document.getElementById('rctrk-body');
  if (!el) return;
  if (typeof jnlYearWeeks !== 'function') { el.innerHTML = emptyWidget('', ''); return; }
  // 달 구분 없이 1~53주(그 해의 ISO 주 수만큼) 번호 단추만 늘어놓는다 (2026-12-11 사용자 요청). 쓴 주 = 칠함, 이번 주 = 테두리, 앞으로 올 주 = 흐리게
  var data = rcJournal(), y = _rcTrackYear, thisWeek = getWeekKey();
  var weeks = jnlYearWeeks(y), written = 0;
  var html = weeks.map(function (w) {
    var done = jnlEntryWritten(data[w.key]), no = parseInt(w.key.split('-W')[1], 10);
    if (done) written++;
    var future = w.key > thisWeek, now = w.key === thisWeek;
    var tip = 'Week ' + no + ' (' + w.range + ')' + (done ? ' · written' : future ? '' : ' · click to write');
    return '<button type="button" class="rct-wk' + (done ? ' done' : '') + (now ? ' is-now' : '') + (future ? ' future' : '') + '"'
      + (future ? ' disabled' : ' onclick="rcWeekOpen(\'' + w.key + '\')"') + ' title="' + rcEsc(tip) + '" aria-label="' + rcEsc(tip) + '">' + no + '</button>';
  }).join('');
  el.innerHTML = '<div class="rcw-head">'
    + '<button type="button" class="rcw-nav" onclick="rcTrackStep(-1)" aria-label="Previous year">‹</button>'
    + '<span class="rcw-title">' + y + '</span>'
    + '<button type="button" class="rcw-nav" onclick="rcTrackStep(1)" aria-label="Next year">›</button>'
    + (y !== new Date().getFullYear() ? '<button type="button" class="rcw-today" onclick="rcTrackStep(0)">This year</button>' : '')
    + '<span class="rcw-sum">' + written + ' / ' + weeks.length + '</span>'
    + '</div>'
    + '<div class="rct-grid">' + html + '</div>';
  rcTrackFit();
  rcTrackWatch();
}
// 주 단추를 위젯 칸에 꽉 맞춘다 — 단추가 가장 커지는 열 수를 고르고, 위젯이 작아지면 단추 · 글자 · 간격도 함께 줄인다.
//  스크롤바는 생기지 않는다 (2026-12-11 사용자 요청). 번호를 읽기 어려울 만큼 작으면 연도 줄도 접는다(.rct-nohead).
//  폰은 카드가 내용만큼 자라므로 맞추지 않는다 — 손가락으로 누르기 좋은 높이(CSS 34px)로 둔다.
var _rctRO = null;   // Task 창이 열려 본문이 좁아질 때처럼 격자 엔진이 모르는 크기 변화도 따라간다
function rcTrackWatch() {
  var body = document.getElementById('rctrk-body');
  if (!body || typeof ResizeObserver !== 'function') return;
  if (_rctRO) _rctRO.disconnect(); else _rctRO = new ResizeObserver(function () { rcTrackFit(); });
  _rctRO.observe(body);
}
function rcTrackFit(noHead) {
  var body = document.getElementById('rctrk-body'), grid = body ? body.querySelector('.rct-grid') : null;
  if (!grid) return;
  var st = grid.style, n = grid.children.length;
  if (typeof appIsMobileLayout === 'function' && appIsMobileLayout()) { body.classList.remove('rct-nohead'); st.cssText = ''; grid.classList.remove('rct-fit'); return; }
  grid.classList.add('rct-fit');
  body.classList.toggle('rct-nohead', !!noHead);
  var W = grid.clientWidth, H = grid.clientHeight;
  if (!noHead && H < 36) { rcTrackFit(true); return; }
  if (!n || W < 20 || H < 10) return;
  var best = null;
  // 간격을 5px 부터 줄여 본다 — 단추(짧은 쪽)가 간격의 4배는 되어야 그 간격을 쓴다
  [5, 3, 2, 1].some(function (gap) {
    var pad = gap > 1 ? 2 : 1, w = W - pad * 2, h = H - pad * 2;
    best = null;
    for (var cols = 1; cols <= n; cols++) {
      var rows = Math.ceil(n / cols), cw = (w - gap * (cols - 1)) / cols, ch = (h - gap * (rows - 1)) / rows;
      var s = Math.min(cw, ch * 1.3);
      if (!best || s > best.s) best = { cols: cols, rows: rows, cw: cw, ch: ch, s: s, gap: gap, pad: pad };
    }
    return Math.min(best.cw, best.ch) >= gap * 4;
  });
  // 글자는 11px 까지 (2026-12-14 사용자 요청 — 다른 위젯 글자와 맞춘다. 예전 14px · 굵기 600 은 혼자 컸다)
  var fs = Math.max(5, Math.min(11, best.cw * 0.42, best.ch * 0.5));
  if (!noHead && fs < 8) { rcTrackFit(true); return; }   // 번호를 읽기 어려울 만큼 작다 → 연도 줄까지 단추에 준다
  st.gridTemplateColumns = 'repeat(' + best.cols + ', minmax(0, 1fr))';
  st.gridTemplateRows = 'repeat(' + best.rows + ', minmax(0, 1fr))';
  st.gap = best.gap + 'px';
  st.padding = best.pad + 'px';
  st.setProperty('--rct-fs', fs.toFixed(1) + 'px');
  st.setProperty('--rct-r', Math.max(2, Math.min(7, best.ch * 0.25)).toFixed(1) + 'px');
}
function rcTrackStep(d) { _rcTrackYear = d ? _rcTrackYear + d : new Date().getFullYear(); renderRecapTrackerWidget(); }

// ── Habit Tracker (연) 위젯 (2026-12-11) ───────────────
//  습관 한 줄 = 이름 │ 그 해 1~12월의 주 칸(52~53개) │ 달성률. 칸의 진하기는 그 주에 한 날 수 ÷ 목표(주간 = 주 N회 · 일간 = 그 주의 모든 날):
//  없음 · 절반 미만 · 절반 이상 · 달성. 색은 그 습관의 Section 색이다.
//  주 눈금(mdtYearWeeks) · 달성률(mdtHabitStat)은 만다라트 것을 그대로 쓴다 — Habit Tracker 페이지와 숫자가 같아야 한다.
//  줄을 누르면 Habit Tracker 페이지에서 그 습관을 연다. 여기서 체크하지는 않는다(칸이 작아 잘못 누르기 쉽다).
var _rcHabitYear = new Date().getFullYear();
function renderRecapHabitWidget() {
  var el = document.getElementById('rchabit-body');
  if (!el) return;
  if (typeof htHabits !== 'function' || typeof mdtYearWeeks !== 'function') { el.innerHTML = emptyWidget('', ''); return; }
  var y = _rcHabitYear, habits = htHabits(y), thisYear = new Date().getFullYear();
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var weeks = mdtYearWeeks(y), n = weeks.length, sum = 0;
  function md(d) { return (d.getMonth() + 1) + '/' + d.getDate(); }
  function endOf(d) { var e = new Date(d); e.setDate(e.getDate() + 6); return e; }
  // 그 주에서 이 해에 든 날 수 — 첫 주 · 마지막 주는 7일이 안 된다(일간 습관의 '다 한 주')
  function daysInYear(w) {
    var k = 0;
    for (var i = 0; i < 7; i++) if (new Date(w.getFullYear(), w.getMonth(), w.getDate() + i).getFullYear() === y) k++;
    return k;
  }

  var months = '';
  for (var m = 0; m < 12; m++) {
    var first = new Date(y, m, 1), next = new Date(y, m + 1, 1);
    var i0 = weeks.findIndex(function (w) { return endOf(w) >= first; });
    var i1 = (m === 11) ? n : weeks.findIndex(function (w) { return endOf(w) >= next; });
    months += '<span style="grid-column:' + (i0 + 1) + ' / ' + (Math.max(i0 + 1, i1) + 1) + '">' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m] + '</span>';
  }
  var rows = habits.map(function (h) {
    var a = h.a, log = mdtHabitLog(a), perWeek = Math.max(1, +a.habitWeeklyTarget || 1);
    var stat = mdtHabitStat(a, y);
    sum += stat.rate;
    var count = {};
    Object.keys(log).forEach(function (k) {
      if (!log[k] || k.indexOf(y + '-') !== 0) return;
      var p = k.split('-'), wk = mdtWeekKeyOf(new Date(+p[0], +p[1] - 1, +p[2]));
      count[wk] = (count[wk] || 0) + 1;
    });
    var cells = weeks.map(function (w) {
      var c = count[mdtWeekKeyOf(w)] || 0, e = endOf(w);
      var target = stat.daily ? daysInYear(w) : perWeek;
      var lv = c >= target ? 3 : c >= target / 2 ? 2 : c > 0 ? 1 : 0;
      var cls = 'rch-c' + (lv ? ' l' + lv : '') + (w > today ? ' is-future' : '') + (w <= today && today <= e ? ' is-now' : '');
      return '<i class="' + cls + '" title="' + md(w) + ' ~ ' + md(e) + ' · ' + c + ' / ' + target + '"></i>';
    }).join('');
    var tip = String(a.text).trim() + ' — ' + (h.sg.text || '') + ' · ' + stat.goal + ' · ' + stat.done + ' / ' + stat.total + ' ' + stat.unit;
    return '<button type="button" class="rch-row" style="--c:' + rcEsc(h.sg.color || 'var(--brand-primary)') + '" data-key="' + rcEsc(htKeyOf(h)) + '"'
      + ' onclick="rcHabitOpen(' + y + ',this.dataset.key)" aria-label="' + rcEsc(tip) + '">'
      + '<span class="rch-name" title="' + rcEsc(tip) + '">' + rcEsc(String(a.text).trim()) + '</span>'
      + '<span class="rch-strip" style="--n:' + n + '">' + cells + '</span>'
      + '<span class="rch-rate' + (stat.achieved ? ' ok' : '') + '">' + stat.rate + '%</span>'
      + '</button>';
  }).join('');
  el.innerHTML = '<div class="rcw-head">'
    + '<button type="button" class="rcw-nav" onclick="rcHabitStep(-1)" aria-label="Previous year">‹</button>'
    + '<span class="rcw-title">' + y + '</span>'
    + '<button type="button" class="rcw-nav" onclick="rcHabitStep(1)" aria-label="Next year">›</button>'
    + (y !== thisYear ? '<button type="button" class="rcw-today" onclick="rcHabitStep(0)">This year</button>' : '')
    + (habits.length ? '<span class="rcw-sum">' + habits.length + ' habits · avg ' + Math.round(sum / habits.length) + '%</span>' : '')
    + '</div>'
    + (habits.length
        ? '<div class="rch-wrap"><div class="rch-row rch-months"><span></span><span class="rch-strip" style="--n:' + n + '">' + months + '</span><span></span></div>' + rows + '</div>'
        : emptyWidget('', y + ''));
}
function rcHabitStep(d) { _rcHabitYear = d ? _rcHabitYear + d : new Date().getFullYear(); renderRecapHabitWidget(); }
// 줄을 누르면 — Habit Tracker 페이지는 앱 전체의 연도를 따르므로 다른 해를 보던 중이면 그 해로 맞춘다
function rcHabitOpen(year, key) {
  if (typeof _htSelected !== 'undefined') _htSelected[year] = key;
  navToMenu('habit');
  if (typeof htYear === 'function' && htYear() !== year && typeof appSetYear === 'function') appSetYear(year);
}

// ── 주간업무 글 (2026-12-11, 사용자 요청) ──────────────
//  '금주 실적' · '차주 계획' 을 Task · To Do 에서 저절로 만든다. 날짜 기준은 달력과 같다(calpage.js _calDoneDate — To Do 는 마지막 수행 시간이 끝난 날).
//   · 금주 실적: 그 주에 끝낸 Task · To Do, 그 주에 수행 시간을 적었지만 아직 안 끝난 To Do('진행')
//   · 차주 계획: 다음 주 마감인 Task · To Do, 다음 주에 시작하는 Task, 이번 주 마감인데 못 끝낸 것('이월')
//     지난 주를 나중에 쓸 때는 '그 주가 끝난 때' 를 기준으로 본다 — 그 뒤에 끝낸 것도 계획에 남는다(openThen).
//  Section 을 빼면(창 위쪽 칩) 그 Section 의 일은 글에 넣지 않는다 — 회사 보고에 개인 일이 섞이지 않게. 이 기기에만 저장한다.
var RC_SEC_KEY = 'wk-report-sec-off';
var RC_SEC_NONE = '기타';
function rcSecNorm(s) { return (typeof _calSecNorm === 'function') ? _calSecNorm(s) : String(s || '').trim().toLowerCase(); }
function rcSecOff() {
  try { var o = JSON.parse(localStorage.getItem(RC_SEC_KEY)); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
}
function rcSecOf(task) {
  var l = (typeof mdtLinkOf === 'function') ? mdtLinkOf(task) : null;
  return (l && l.sgText && String(l.sgText).trim()) || RC_SEC_NONE;
}
function rcMD(d) { return (d.getMonth() + 1) + '/' + d.getDate(); }
function rcReport(key) {
  var now = getWeekRange(key), nxt = getWeekRange(getNextWeekKey(key));
  function hit(d, w) { return !!d && d >= w.start && d <= w.end; }
  function dt(v) { if (!v) return null; var d = new Date(v); return isNaN(d.getTime()) ? null : d; }
  function doneAt(o) { return o.completed ? _calDoneDate(o) : null; }
  function openThen(o) { var d = doneAt(o); return !o.completed || !!(d && d > now.end); }
  function title(o) { return jnlCleanText(o.text) || '(이름 없음)'; }
  var done = [], plan = [];
  mdtAllTasks().forEach(function (t) {
    var sec = rcSecOf(t), due = dt(t.dueDateTime), st = dt(t.startDate), td = doneAt(t);
    var a = { sec: sec, text: title(t), tail: '', items: [], at: null }, b = { sec: sec, text: title(t), tail: '', items: [], at: null };
    (t.steps || []).forEach(function (s) {
      if (!s) return;
      var sd = doneAt(s), sdue = dt(s.dueDateTime);
      if (hit(sd, now)) a.items.push({ text: title(s), tail: rcMD(sd), at: sd });
      else if (openThen(s)) {
        var w = stepSlots(s).map(function (x) { return slotDate(x.start); }).filter(function (d) { return hit(d, now); }).sort(function (x, z) { return x - z; });
        if (w.length) a.items.push({ text: title(s), tail: '진행', at: w[w.length - 1] });
      }
      if (openThen(s) && openThen(t)) {
        if (hit(sdue, nxt)) b.items.push({ text: title(s), tail: rcMD(sdue), at: sdue });
        else if (hit(sdue, now)) b.items.push({ text: title(s), tail: '이월', at: sdue });
      }
    });
    if (hit(td, now)) { a.tail = '완료 ' + rcMD(td); a.at = td; }
    if (openThen(t)) {
      if (hit(due, nxt)) { b.tail = '~' + rcMD(due); b.at = due; }
      else if (hit(due, now)) { b.tail = '이월'; b.at = due; }
      else if (hit(st, nxt)) { b.tail = rcMD(st) + ' 시작'; b.at = st; }
    }
    [[a, done], [b, plan]].forEach(function (p) {
      var x = p[0];
      if (!x.tail && !x.items.length) return;
      x.items.sort(function (i, j) { return i.at - j.at; });
      if (x.items.length && (!x.at || x.items[0].at < x.at)) x.at = x.items[0].at;
      p[1].push(x);
    });
  });
  // Section 은 그 해 만다라트 순서, '기타'(Section 없음)는 맨 뒤
  var order = {}, secs = {}, m = (typeof getMdt === 'function') ? getMdt(now.start.getFullYear()) : null;
  mdtSectionsOrdered(m).forEach(function (sg, i) { order[rcSecNorm(sg.text)] = i; });
  function rank(s) { var k = rcSecNorm(s); return s === RC_SEC_NONE ? 999 : (order[k] === undefined ? 500 : order[k]); }
  done.concat(plan).forEach(function (x) {
    var k = rcSecNorm(x.sec);
    if (!secs[k]) secs[k] = { key: k, name: x.sec, n: 0, rank: rank(x.sec) };
    secs[k].n++;
  });
  return {
    secs: Object.keys(secs).map(function (k) { return secs[k]; }).sort(function (x, z) { return x.rank - z.rank || x.name.localeCompare(z.name, 'ko'); }),
    done: done, plan: plan,
  };
}
// 목록 → 글. Section 이 둘 이상이면 [Section] 줄을 넣는다
function rcReportText(list, rep) {
  var off = rcSecOff(), groups = [];
  rep.secs.forEach(function (s) {
    if (off[s.key]) return;
    var mine = list.filter(function (x) { return rcSecNorm(x.sec) === s.key; }).sort(function (x, z) { return x.at - z.at; });
    if (mine.length) groups.push({ name: s.name, list: mine });
  });
  return groups.map(function (g) {
    var lines = g.list.map(function (x) {
      return ['- ' + x.text + (x.tail ? ' (' + x.tail + ')' : '')].concat(x.items.map(function (i) {
        return '  · ' + i.text + (i.tail ? ' (' + i.tail + ')' : '');
      })).join('\n');
    });
    return (groups.length > 1 ? ['[' + g.name + ']'] : []).concat(lines).join('\n');
  }).join('\n\n');
}
function rcReportMake(key) {
  var rep = rcReport(key);
  return { secs: rep.secs, ach: rcReportText(rep.done, rep), plan: rcReportText(rep.plan, rep) };
}
// 예전 Work Diary 가 남긴 글은 HTML 이다(줄마다 div) → 글로 바꿔 보여 준다. 고치지 않고 저장하면 저장된 것은 그대로다.
function rcPlain(v) {
  v = v || '';
  if (!/<(div|span|br|p)\b/i.test(v)) return v;
  var doc = new DOMParser().parseFromString(v.replace(/<br\s*\/?>/gi, '\n'), 'text/html');
  var out = [];
  Array.prototype.forEach.call(doc.body.childNodes, function (nd) { var s = nd.textContent.replace(/\s+$/, ''); if (s || nd.nodeType === 1) out.push(s); });
  return out.join('\n').trim();
}

// ── 주간업무 쓰기 창 ──
//  금주 실적(sections.achievement) · 차주 계획(sections.plan) + Weekly Review 별점 하나(evaluation.overall — journal.js JNL_EVAL_ITEMS) · Retrospective(sections.issue).
//  별점은 예전 네 항목이었다 — 2026-12-11 사용자 요청으로 그 주 전체를 매기는 하나로. 예전에 매긴 네 값은 평균으로 보여 주고 지우지 않는다(jnlNormEval).
//  여는 곳은 둘: WEEK 의 '주간업무 작성'(calpage.js calWeekReport) · Recap 의 Weekly Tracker. 같은 창이다(2026-12-11 사용자 결정 '둘 다 한 창에').
//  실적 · 계획이 아직 저장되지 않은 주는 Task 에서 만든 글을 채워 보여 준다 — 저장을 눌러야 남는다. 저장된 주는 저장된 글.
//  저장은 바뀐 칸만 쓴다(동기화 규칙 v3 — 다른 기기가 그사이 고친 칸을 되돌리지 않게).
//   text0 = 닫을 때 '저장 안 함' 을 물을 기준, saved = 저장돼 있는 글(실적 · 계획), auto = 마지막으로 불러온 글
var _rcW = null;   // { key, eval:{}, eval0:{}, text0:{ach,plan,issue}, saved:{ach,plan}, auto:{ach,plan}, secs:[] }
var RC_FIELDS = ['ach', 'plan', 'issue'];
function rcWeekOpen(key) {
  if (_rcW && !rcWeekLeaveOk()) return;
  var data = rcJournal(), e = data[key] || null;
  var ev = (typeof jnlNormEval === 'function') ? jnlNormEval(e && e.evaluation) : {};
  var sec = (e && e.sections) || {}, mk = rcReportMake(key);
  var saved = { ach: rcPlain(sec.achievement), plan: rcPlain(sec.plan) };
  _rcW = {
    key: key, eval: Object.assign({}, ev), eval0: Object.assign({}, ev), secs: mk.secs, saved: saved, auto: { ach: mk.ach, plan: mk.plan },
    text0: { ach: saved.ach || mk.ach, plan: saved.plan || mk.plan, issue: sec.issue || '' },
  };
  var ov = document.getElementById('rcw-overlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'rcw-overlay';
    ov.className = 'rcwk-overlay';
    ov.addEventListener('mousedown', function (ev2) { if (ev2.target === ov) rcWeekClose(); });
    document.body.appendChild(ov);
  }
  var mon = jnlWeekMonday(key), sun = new Date(mon.getTime() + 6 * 86400000), mi = jnlWeekMonthInfo(mon);
  var stars = JNL_EVAL_ITEMS.map(function (it) {
    var s = '';
    for (var i = 1; i <= 5; i++) s += '<button type="button" class="rcwk-star" data-k="' + it.k + '" data-v="' + i + '" onclick="rcWeekStar(\'' + it.k + '\',' + i + ')" aria-label="' + rcEsc(it.q) + ' ' + i + '">★</button>';
    return '<span class="rcwk-stars">' + s + '</span>';
  }).join('');
  var prevKey = getPrevWeekKey(key), nextKey = getNextWeekKey(key), canNext = nextKey <= getWeekKey();
  var nMon = new Date(mon.getTime() + 7 * 86400000), nSun = new Date(mon.getTime() + 13 * 86400000);
  function rng(a, b) { return (a.getMonth() + 1) + '.' + a.getDate() + ' ~ ' + (b.getMonth() + 1) + '.' + b.getDate(); }
  ov.innerHTML = '<div class="rcwk" role="dialog" aria-modal="true" aria-labelledby="rcwk-title">'
    + '<div class="rcwk-head">'
    +   '<button type="button" class="rcw-nav" onclick="rcWeekOpen(\'' + prevKey + '\')" aria-label="Previous week">‹</button>'
    +   '<div class="rcwk-title" id="rcwk-title">Week ' + parseInt(key.split('-W')[1], 10) + ', ' + mon.getFullYear()
    +     '<small>' + rng(mon, sun) + '</small></div>'
    +   '<button type="button" class="rcw-nav" ' + (canNext ? 'onclick="rcWeekOpen(\'' + nextKey + '\')"' : 'disabled') + ' aria-label="Next week">›</button>'
    +   '<button type="button" class="rcwk-x" onclick="rcWeekClose()" aria-label="Close">✕</button>'
    + '</div>'
    + '<div class="rcwk-bar"><span class="rcwk-chips" id="rcwk-chips"></span>'
    +   '<button type="button" class="rcwk-reload" onclick="rcReportReload()">↻ Refresh from tasks</button></div>'
    + '<div class="rcwk-two">'
    +   '<section class="rcwk-sec"><div class="rcwk-h">This week<small>' + rng(mon, sun) + '</small></div>'
    +     '<textarea class="rcwk-ta rcwk-ta-l" id="rcwk-ach" aria-label="This week" oninput="rcWeekPaint()"></textarea></section>'
    +   '<section class="rcwk-sec"><div class="rcwk-h">Next week<small>' + rng(nMon, nSun) + '</small></div>'
    +     '<textarea class="rcwk-ta rcwk-ta-l" id="rcwk-plan" aria-label="Next week" oninput="rcWeekPaint()"></textarea></section>'
    +   '<section class="rcwk-sec rcwk-wide rcwk-rate"><div class="rcwk-h">Rating</div>' + stars + '</section>'
    +   '<section class="rcwk-sec rcwk-wide"><div class="rcwk-h">Retrospective</div>'
    +     '<textarea class="rcwk-ta" id="rcwk-issue" aria-label="Retrospective" oninput="rcWeekPaint()"></textarea></section>'
    + '</div>'
    + '<div class="rcwk-foot"><span class="rcwk-saved" id="rcwk-saved">' + rcEsc(rcWeekSavedText(e)) + '</span>'
    +   '<button type="button" class="btn-secondary" onclick="rcReportCopy()">Copy</button>'
    +   '<button type="button" class="btn-secondary" onclick="rcWeekClose()">Close</button>'
    +   '<button type="button" class="btn-primary" id="rcwk-save" onclick="rcWeekSave()">Save</button></div>'
    + '</div>';
  RC_FIELDS.forEach(function (k) { rcFieldSet(k, _rcW.text0[k]); });
  rcReportChips();
  rcWeekPaint();
  // PC 는 금주 실적 맨 위에서 시작한다. 폰은 글자판이 저절로 올라오지 않게 둔다
  var ta = document.getElementById('rcwk-ach');
  if (ta && !(typeof tlTouchKeyboard === 'function' && tlTouchKeyboard())) { ta.focus({ preventScroll: true }); try { ta.setSelectionRange(0, 0); } catch (err) {} ta.scrollTop = 0; }
}
function rcField(k) { var el = document.getElementById('rcwk-' + k); return el ? el.value : (_rcW ? _rcW.text0[k] : ''); }
function rcFieldSet(k, v) { var el = document.getElementById('rcwk-' + k); if (el) el.value = v || ''; }
function rcReportChips() {
  var box = document.getElementById('rcwk-chips');
  if (!box || !_rcW) return;
  var off = rcSecOff();
  box.innerHTML = _rcW.secs.map(function (s) {
    var on = !off[s.key];
    return '<button type="button" class="rcwk-chip' + (on ? ' is-on' : '') + '" aria-pressed="' + on + '" data-sec="' + rcEsc(s.key) + '"'
      + ' onclick="rcReportSec(this.dataset.sec)" title="' + rcEsc(s.name) + (on ? ' — click to leave out' : ' — click to include') + '">' + rcEsc(s.name) + '</button>';
  }).join('');
}
// 글을 Task 에서 다시 만든다. 손으로 고친 글이 있으면 먼저 묻는다(불러온 그대로면 묻지 않는다). 안 하면 false
function rcReportRefill() {
  if (!_rcW) return false;
  var touched = ['ach', 'plan'].some(function (k) { var v = rcField(k); return v && v !== _rcW.auto[k]; });
  if (touched && !confirm('Replace what you wrote with a fresh list from your tasks?')) return false;
  return true;
}
function rcReportFill() {
  var mk = rcReportMake(_rcW.key);
  _rcW.secs = mk.secs;
  ['ach', 'plan'].forEach(function (k) {
    _rcW.auto[k] = mk[k];
    if (!_rcW.saved[k]) _rcW.text0[k] = mk[k];   // 저장된 글이 없으면 불러온 글이 새 기준 — 닫을 때 묻지 않는다
    rcFieldSet(k, mk[k]);
  });
  rcReportChips();
  rcWeekPaint();
}
function rcReportReload() { if (rcReportRefill()) rcReportFill(); }
function rcReportSec(key) {
  if (!rcReportRefill()) return;
  var off = rcSecOff();
  if (off[key]) delete off[key]; else off[key] = true;
  try { localStorage.setItem(RC_SEC_KEY, JSON.stringify(off)); } catch (e) {}
  rcReportFill();
}
function rcReportCopy() {
  if (!_rcW) return;
  var text = '주간업무 · ' + getWeekLabel(_rcW.key) + '\n\n■ 금주 실적\n' + (rcField('ach').trim() || '-') + '\n\n■ 차주 계획\n' + (rcField('plan').trim() || '-') + '\n';
  function ok() { if (typeof showNbToast === 'function') showNbToast('Copied'); }
  function old() {
    var t = document.createElement('textarea');
    t.value = text; t.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(t); t.select();
    var done = false;
    try { done = document.execCommand('copy'); } catch (e) {}
    t.remove();
    if (done) ok(); else alert('Could not copy. Select the text and copy it yourself.');
  }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, old);
  else old();
}
function rcWeekSavedText(e) {
  if (!e || !e.savedAt) return '';
  var d = new Date(e.savedAt);
  return isNaN(d.getTime()) ? '' : 'Saved ' + d.toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function rcWeekStar(k, v) {
  if (!_rcW) return;
  _rcW.eval[k] = (_rcW.eval[k] === v) ? 0 : v;   // 같은 별을 다시 누르면 지운다(예전 Work Diary 와 같다)
  rcWeekPaint();
}
function rcWeekDirty() {
  if (!_rcW) return false;
  if (RC_FIELDS.some(function (k) { return rcField(k) !== _rcW.text0[k]; })) return true;
  return JNL_EVAL_ITEMS.some(function (it) { return (_rcW.eval[it.k] || 0) !== (_rcW.eval0[it.k] || 0); });
}
function rcWeekPaint() {
  if (!_rcW) return;
  document.querySelectorAll('#rcw-overlay .rcwk-star').forEach(function (b) {
    b.classList.toggle('on', +b.dataset.v <= (_rcW.eval[b.dataset.k] || 0));
  });
  var btn = document.getElementById('rcwk-save');
  if (btn) btn.classList.toggle('is-dirty', rcWeekDirty());
}
function rcWeekSave() {
  if (!_rcW) return;
  var data = rcJournal(), key = _rcW.key;
  var txt = { ach: rcField('ach'), plan: rcField('plan'), issue: rcField('issue') };
  var entry = (typeof getJournalEntry === 'function') ? getJournalEntry(key) : data[key];
  if (!entry.sections) entry.sections = {};
  // 실적 · 계획은 저장돼 있던 글과 다를 때만 (저절로 채운 글도 저장을 누르면 남는다)
  if (txt.ach !== _rcW.saved.ach) entry.sections.achievement = txt.ach;
  if (txt.plan !== _rcW.saved.plan) entry.sections.plan = txt.plan;
  if (txt.issue !== _rcW.text0.issue) entry.sections.issue = txt.issue;
  var changed = {};
  JNL_EVAL_ITEMS.forEach(function (it) { if ((_rcW.eval[it.k] || 0) !== (_rcW.eval0[it.k] || 0)) changed[it.k] = _rcW.eval[it.k] || 0; });
  if (Object.keys(changed).length) entry.evaluation = Object.assign({}, entry.evaluation, changed);   // 예전 네 항목의 값은 남겨 둔다
  entry.savedAt = new Date().toISOString();
  entry.weekLabel = getWeekLabel(key);
  saveJournal();
  _rcW.text0 = txt;
  _rcW.saved = { ach: txt.ach, plan: txt.plan };
  _rcW.eval0 = jnlNormEval(entry.evaluation);
  _rcW.eval = Object.assign({}, _rcW.eval0);
  rcWeekPaint();
  var sv = document.getElementById('rcwk-saved');
  if (sv) sv.textContent = rcWeekSavedText(entry);
  if (document.getElementById('rctrk-body')) renderRecapTrackerWidget();
  if (typeof showNbToast === 'function') showNbToast('Saved');
}
function rcWeekLeaveOk() { return !rcWeekDirty() || confirm('You have unsaved changes. Close without saving?'); }
function rcWeekClose() {
  if (!rcWeekLeaveOk()) return;
  _rcW = null;
  var ov = document.getElementById('rcw-overlay');
  if (ov) ov.remove();
}
document.addEventListener('keydown', function (e) {
  if (!_rcW || !document.getElementById('rcw-overlay') || e.isComposing) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); rcWeekClose(); return; }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyS' || String(e.key).toLowerCase() === 's')) { e.preventDefault(); rcWeekSave(); }
}, true);
