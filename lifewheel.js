// ============================================
//  🎡 인생 수레바퀴 (Wheel of Life)
// ============================================

const LIFEWHEEL_KEY = 'my-tasklog-lifewheel';

const LW_SECTION_DEFAULTS = [
  { emoji:'💼', name:'Career/Study', info:'Work and school' },
  { emoji:'💰', name:'Finance',        info:'Income and savings' },
  { emoji:'🏃', name:'Health',      info:'Body, exercise, food' },
  { emoji:'🧘', name:'Mind/Inspiration',   info:'Mental health, meditation, creativity' },
  { emoji:'👥', name:'Relationships',    info:'Friends and colleagues' },
  { emoji:'❤️', name:'Family/Partner',   info:'People closest to you' },
  { emoji:'📚', name:'Self-development',    info:'Learning new skills' },
  { emoji:'🎮', name:'Hobbies/Leisure',   info:'Fun and rest' }
];

const LW_STATUS = {
  strength: { label:'Strength',     color:'var(--success)' },
  maintain: { label:'Steady', color:'var(--warning)' },
  concern:  { label:'Needs work', color:'var(--danger)' }
};

// ────────────────────────────────────────────
//  💎 핵심가치 (Core Values)
// ────────────────────────────────────────────

const LW_CV_KEY = 'my-tasklog-corevalues';

// 카테고리 순서 (이미지 기준)
const LW_CV_CATS = ['Achievement & growth', 'Stability & calm', 'Relationships & community', 'Freedom & creativity', 'Contribution & meaning'];

// 카테고리 헤더 색상
const LW_CV_CAT_COLORS = {
  'Achievement & growth':   '#48bb78',
  'Stability & calm':   '#4299e1',
  'Relationships & community': '#ed64a6',
  'Freedom & creativity':   '#ecc94b',
  'Contribution & meaning':   '#667eea',
};

const LW_CV_PRESETS = [
  // ── 성취와 성장 ──
  { id:'growth',       label:'Growth',   en:'Growth',      desc:'Learning, changing and growing',        cat:'Achievement & growth' },
  { id:'challenge',    label:'Challenge',     en:'Challenge',   desc:'Trying new things despite fear',     cat:'Achievement & growth' },
  { id:'excellence',   label:'Excellence',   en:'Excellence',  desc:'Holding a high standard',     cat:'Achievement & growth' },
  { id:'achievement',  label:'Achievement',     en:'Achievement', desc:'Reaching goals and getting results',        cat:'Achievement & growth' },
  { id:'focus',        label:'Focus',     en:'Focus',       desc:'Going deep on one thing', cat:'Achievement & growth' },
  { id:'initiative',   label:'Initiative', en:'Initiative',  desc:'Setting your own direction',     cat:'Achievement & growth' },
  { id:'impact',       label:'Impact',   en:'Impact',      desc:'Changing things for the better',     cat:'Achievement & growth' },
  { id:'vision',       label:'Vision',     en:'Vision',      desc:'Having a long-term direction',            cat:'Achievement & growth' },
  { id:'resilience',   label:'Resilience', en:'Resilience', desc:'Getting back up after setbacks',   cat:'Achievement & growth' },
  { id:'abundance',    label:'Abundance', en:'Abundance',  desc:'Financial freedom and choice',       cat:'Achievement & growth' },
  // ── 안정과 평온 ──
  { id:'stability',    label:'Stability',     en:'Stability',   desc:'A predictable, calm life',           cat:'Stability & calm' },
  { id:'health',       label:'Health',   en:'Health',      desc:'Balance of body and mind',              cat:'Stability & calm' },
  { id:'calm',         label:'Calm',     en:'Calm',        desc:'Inner quiet',     cat:'Stability & calm' },
  { id:'order',        label:'Order',     en:'Order',       desc:'An organised, planned life',          cat:'Stability & calm' },
  { id:'simplicity',   label:'Simplicity',   en:'Simplicity',  desc:'Keeping what matters',     cat:'Stability & calm' },
  { id:'moderation',   label:'Moderation',     en:'Moderation',  desc:'Keeping balance',          cat:'Stability & calm' },
  { id:'security',     label:'Security',     en:'Security',    desc:'Feeling safe', cat:'Stability & calm' },
  { id:'consistency',  label:'Consistency',   en:'Consistency', desc:'Words and actions match',          cat:'Stability & calm' },
  { id:'reliability',  label:'Reliability',   en:'Reliability', desc:'Being someone others can rely on',      cat:'Stability & calm' },
  { id:'integrity',    label:'Integrity',   en:'Integrity',   desc:'Honest and principled',            cat:'Stability & calm' },
  // ── 관계와 공동체 ──
  { id:'trust',        label:'Trust',     en:'Trust',       desc:'Building trust through promises kept',       cat:'Relationships & community' },
  { id:'respect',      label:'Respect',     en:'Respect',     desc:'Valuing yourself and others',            cat:'Relationships & community' },
  { id:'belonging',    label:'Belonging',   en:'Belonging',   desc:'Feeling part of something',       cat:'Relationships & community' },
  { id:'collaboration',label:'Collaboration',     en:'Collaboration',desc:'Working well together',           cat:'Relationships & community' },
  { id:'empathy',      label:'Empathy',     en:'Empathy',     desc:'Feeling with others',       cat:'Relationships & community' },
  { id:'compassion',   label:'Compassion', en:'Compassion',  desc:'Caring for others',       cat:'Relationships & community' },
  { id:'gratitude',    label:'Gratitude',     en:'Gratitude',   desc:'Noticing the good things',       cat:'Relationships & community' },
  { id:'acceptance',   label:'Acceptance',     en:'Acceptance',  desc:'Open to difference', cat:'Relationships & community' },
  { id:'authenticity', label:'Authenticity',   en:'Authenticity',desc:'Being yourself with others',    cat:'Relationships & community' },
  { id:'love',         label:'Love',     en:'Love',        desc:'Deep connection and affection',              cat:'Relationships & community' },
  // ── 자유와 창의 ──
  { id:'freedom',      label:'Freedom',     en:'Freedom',     desc:'Choosing for yourself',          cat:'Freedom & creativity' },
  { id:'adventure',    label:'Adventure',     en:'Adventure',   desc:'Exploring the unknown',     cat:'Freedom & creativity' },
  { id:'creativity',   label:'Creativity',   en:'Creativity',  desc:'Original ideas',           cat:'Freedom & creativity' },
  { id:'flexibility',  label:'Flexibility',   en:'Flexibility', desc:'Adapting to change',       cat:'Freedom & creativity' },
  { id:'individuality',label:'Individuality',     en:'Individuality',desc:'Your own way',     cat:'Freedom & creativity' },
  { id:'curiosity',    label:'Curiosity',   en:'Curiosity',   desc:'Always asking',         cat:'Freedom & creativity' },
  { id:'joy',          label:'Joy',   en:'Joy',         desc:'Enjoying the moment',       cat:'Freedom & creativity' },
  { id:'humor',        label:'Humor',     en:'Humor',       desc:'Seeing the light side',    cat:'Freedom & creativity' },
  { id:'autonomy',     label:'Autonomy',   en:'Autonomy',    desc:'Living by your own standards',      cat:'Freedom & creativity' },
  { id:'openness',     label:'Openness',   en:'Openness',    desc:'Open to new ideas',            cat:'Freedom & creativity' },
  // ── 기여와 의미 ──
  { id:'contribution', label:'Contribution',     en:'Contribution',desc:'Helping others',               cat:'Contribution & meaning' },
  { id:'justice',      label:'Justice',     en:'Justice',     desc:'Doing what is right',   cat:'Contribution & meaning' },
  { id:'responsibility',label:'Responsibility',  en:'Responsibility',desc:'Seeing things through',             cat:'Contribution & meaning' },
  { id:'kindness',     label:'Kindness', en:'Kindness',    desc:'Looking after others',          cat:'Contribution & meaning' },
  { id:'service',      label:'Service',     en:'Service',     desc:'Giving your time',              cat:'Contribution & meaning' },
  { id:'spirituality', label:'Spirituality',     en:'Spirituality',desc:'Connection to something bigger',     cat:'Contribution & meaning' },
  { id:'passion',      label:'Passion',     en:'Passion',     desc:'Wholehearted energy',          cat:'Contribution & meaning' },
  { id:'dedication',   label:'Dedication',     en:'Dedication',  desc:'Committing fully', cat:'Contribution & meaning' },
  { id:'fairness',     label:'Fairness',   en:'Fairness',    desc:'Equal chances for all',cat:'Contribution & meaning' },
  { id:'purpose',      label:'Purpose',     en:'Purpose',     desc:'Knowing why it matters',    cat:'Contribution & meaning' },
];

var lwCoreValues = [];     // 선택된 핵심가치 id 배열
var lwCurrentTab = 'wheel'; // 'wheel' | 'values'


var lwYears = [];
var lwCurrentYear = null;

// ────────────────────────────────────────────
//  💾 데이터
// ────────────────────────────────────────────

function loadLifeWheel() {
  var saved = localStorage.getItem(LIFEWHEEL_KEY);
  if (saved) {
    try {
      var parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].id) {
        lwYears = [{ year: new Date().getFullYear(), sections: parsed }];
        saveLifeWheel();
      } else {
        lwYears = parsed;
      }
      // 저장된 데이터에 누락 필드(smart, ideal, info 등) 자동 보정
      lwYears.forEach(function(yr) {
        if (Array.isArray(yr.sections)) {
          yr.sections = yr.sections.map(function(sec, i) {
            return makeLwSection(sec, i);
          });
        }
      });
    } catch(e) { lwYears = []; }
  }
  if (!lwCurrentYear && lwYears.length > 0)
    lwCurrentYear = Math.max.apply(null, lwYears.map(function(y){ return y.year; }));
}

function saveLifeWheel() {
  localStorage.setItem(LIFEWHEEL_KEY, JSON.stringify(lwYears));
}

function loadCoreValues() {
  try { lwCoreValues = JSON.parse(localStorage.getItem(LW_CV_KEY) || '[]'); }
  catch(e) { lwCoreValues = []; }
}

function saveCoreValues() {
  localStorage.setItem(LW_CV_KEY, JSON.stringify(lwCoreValues));
}

function lwGetPreset(id) {
  return LW_CV_PRESETS.find(function(v){ return v.id === id; }) || null;
}

function getLwYear(year) {
  return lwYears.find(function(y){ return y.year === year; }) || null;
}

function getLwSections() {
  var yr = getLwYear(lwCurrentYear);
  if (!yr) return null;
  // name이 비어있는 섹션은 LW_SECTION_DEFAULTS에서 폴백
  return yr.sections.map(function(s, i) {
    var def = LW_SECTION_DEFAULTS[i] || {};
    if (s.name) return s;
    return Object.assign({}, s, { name: def.name || ('Section ' + (i + 1)) });
  });
}

function makeLwSection(def, idx) {
  var base = LW_SECTION_DEFAULTS[idx] || {};
  return {
    emoji:      def.emoji      || base.emoji || '⭐',
    name:       def.name       || base.name  || ('Section '+(idx+1)),
    info:       def.info       || base.info  || '',
    ideal:      def.ideal      || '',
    score:      def.score      !== undefined ? def.score : 5,
    importance: def.importance || 2,
    status:     def.status     || 'maintain',
    priority:   def.priority   || 5,
    values:     def.values     || [],
    color:      def.color      || base.color || '',
    smart: Object.assign(
      { specific:'', measurable:'', achievable:'', relevant:'', timeBound:'', finalGoal:'' },
      def.smart || {}
    )
  };
}

// 연도 데이터만 생성/보장 (렌더링 없음 — 전역 연도 연결용)
function ensureLwYearData(year) {
  year = parseInt(year);
  if (isNaN(year) || year < 2000 || year > 2100) return null;
  var existing = getLwYear(year);
  if (existing) return existing;
  var sections = LW_SECTION_DEFAULTS.map(function(def, i) {
    var sg = null;
    if (typeof getMdt === 'function') {
      var mdt = getMdt(year);
      if (mdt && mdt.subGoals[i]) sg = mdt.subGoals[i];
    }
    return makeLwSection(sg ? { emoji:sg.emoji, name:sg.text } : def, i);
  });
  var rec = { year:year, sections:sections };
  lwYears.push(rec);
  saveLifeWheel();
  return rec;
}

function createLwYear(year) {
  var rec = ensureLwYearData(year);
  if (!rec) { alert('Enter a valid year.'); return; }
  lwCurrentYear = rec.year; renderLifeWheelView();
}

function promptNewLwYear() {
  var y = prompt('Year:', new Date().getFullYear());
  if (!y) return;
  if (typeof appCreateYear === 'function') appCreateYear(parseInt(y, 10));
  else createLwYear(y);
}

// 전역 연도(appSetYear)로 라우팅 → 모든 모듈 함께 이동
function switchLwYear(year) {
  if (typeof appSetYear === 'function') { appSetYear(year); return; }
  lwCurrentYear = year; renderLifeWheelView();
}

// 연도 드롭박스 handler
function handleLwYearSelect(val) {
  if (val === '__new__') promptNewLwYear();
  else if (val === '__delete__') {
    if (typeof appDeleteCurrentYear === 'function') appDeleteCurrentYear();
    else renderLifeWheelView();
  }
  else switchLwYear(parseInt(val));
}

// ────────────────────────────────────────────
//  🔗 만다라트 연동
// ────────────────────────────────────────────

function lwSyncToMandalart(sectionIndex) {
  if (typeof getMdt !== 'function' || typeof saveMandalarts !== 'function') return;
  var mdt = getMdt(lwCurrentYear); if (!mdt) return;
  var sections = getLwSections(); if (!sections) return;

  // index 미지정 → 모든 섹션 일괄 동기화
  if (sectionIndex === undefined || sectionIndex === null) {
    sections.forEach(function(s, i) {
      var g = mdt.subGoals[i];
      if (!s || !g) return;
      g.text = s.name; g.badge = s.name; g.emoji = s.emoji;
      if (s.color) g.color = s.color;
    });
    saveMandalarts();
    return;
  }

  var sec = sections[sectionIndex];
  var sg  = mdt.subGoals[sectionIndex];
  if (!sec || !sg) return;
  sg.text = sec.name; sg.badge = sec.name; sg.emoji = sec.emoji;
  if (sec.color) sg.color = sec.color;
  saveMandalarts();
  var cardEl = document.getElementById('mdt-card-'+lwCurrentYear+'-'+sg.id);
  if (cardEl) {
    var nameEl  = cardEl.querySelector('.mdt-ic-name');
    var emojiEl = cardEl.querySelector('.mdt-ic-emoji');
    if (nameEl)  nameEl.textContent  = sec.name;
    if (emojiEl) emojiEl.textContent = sec.emoji;
  }
}

// ────────────────────────────────────────────
//  🎨 렌더링
// ────────────────────────────────────────────

function renderLifeWheelView() {
  loadLifeWheel();
  loadCoreValues();

  // 새 레이아웃: #page-content에 렌더링
  var pageContent = document.getElementById('page-content');
  if (!pageContent) return;

  // 연도 데이터 없으면 초기화 (전역 연도 기준 — 모듈 간 동기화 유지)
  if (!lwCurrentYear) {
    lwCurrentYear = (typeof appGetYear === 'function') ? appGetYear() : new Date().getFullYear();
  }
  if (!getLwYear(lwCurrentYear)) {
    createLwYear(lwCurrentYear);
    return;
  }

  var sections = getLwSections();
  if (!sections) return;

  pageContent.innerHTML = '<div class="lw-page">'
    + '<div id="lw-tab-content"></div>'
    + '</div>';

  renderLwYearSlot();
  lwRenderTabContent();
}

// ── 연도 선택 드롭다운 (타이틀 영역 슬롯, MVV와 동일) ─────────
function renderLwYearSlot() {
  var slot = document.getElementById('topbar-mdt-year-slot');
  if (!slot) return;
  var years = (typeof appAllSavedYears === 'function')
    ? appAllSavedYears()
    : lwYears.map(function(y){ return y.year; });
  if (years.indexOf(lwCurrentYear) === -1) years.push(lwCurrentYear);
  years.sort(function(a, b){ return b - a; });
  var opts = years.map(function(yr){
    return '<option value="' + yr + '"' + (yr === lwCurrentYear ? ' selected' : '') + '>' + yr + '</option>';
  }).join('');
  opts += '<option value="__new__">+ Add year</option>';
  opts += '<option value="__delete__">Delete this year</option>';
  slot.innerHTML = '<select class="year-select" onchange="handleLwYearSelect(this.value)">' + opts + '</select>';
}

function lwSetTab(tab) {
  lwCurrentTab = tab;
  lwRenderTabContent();
}

function lwRenderTabContent() {
  var el = document.getElementById('lw-tab-content');
  if (!el) return;
  el.innerHTML = buildLwWheelTab();
  // 컬럼 너비 드래그 조정 (localStorage 저장 → 유지)
  var tbl = el.querySelector('.lw-table');
  if (tbl && typeof TLColResize !== 'undefined') TLColResize.table(tbl, 'lwColW');
}

// MVV 데이터의 영역 이름 매핑 (인덱스 → 고정 이름)
var LW_MVV_SECTION_NAMES = ['건강','커리어','재정','관계','성장','여가','환경','내면'];

// MVV sectionValues에서 특정 행(index)의 핵심가치 레이블 반환
function lwGetMvvSectionValues(rowIdx) {
  return lwGetSectionValueIds(rowIdx).map(function(id) {
    var p = lwGetPreset(id);
    return p ? p.label : id;
  });
}

// 특정 영역(index)에 연결된 핵심가치 ID 목록
function lwGetSectionValueIds(rowIdx) {
  try {
    var saved = JSON.parse(localStorage.getItem('tasklog-mvv-data') || 'null');
    if (saved && saved.sectionValues) {
      return saved.sectionValues[LW_MVV_SECTION_NAMES[rowIdx]] || [];
    }
  } catch(e) {}
  return [];
}

// 영역에 핵심가치 연결/해제 (최대 3개), tasklog-mvv-data에 저장
function lwToggleSectionValue(rowIdx, id) {
  var secName = LW_MVV_SECTION_NAMES[rowIdx];
  var saved;
  try { saved = JSON.parse(localStorage.getItem('tasklog-mvv-data') || 'null'); } catch(e) { saved = null; }
  if (!saved) saved = { mission:'', vision:'', sectionValues:{} };
  if (!saved.sectionValues) saved.sectionValues = {};
  var cur = saved.sectionValues[secName] || [];
  var i = cur.indexOf(id);
  if (i > -1) {
    cur.splice(i, 1);
  } else {
    if (cur.length >= 3) return;  // 영역당 최대 3개
    cur.push(id);
  }
  saved.sectionValues[secName] = cur;
  localStorage.setItem('tasklog-mvv-data', JSON.stringify(saved));
  // 모달 내 칩 블록만 갱신
  var box = document.getElementById('lw-modal-cv-block');
  if (box) box.innerHTML = lwBuildModalCvBlock(rowIdx);
}

// 섹션 편집 모달 안의 '핵심가치 연결' 블록 HTML
function lwBuildModalCvBlock(rowIdx) {
  loadCoreValues(); // MVV에서 고른 풀(LW_CV_KEY)
  var connected = lwGetSectionValueIds(rowIdx);
  var countColor = connected.length > 0 ? 'var(--brand-primary)' : 'var(--text-3)';
  var html = '<div class="smart-field-header" style="justify-content:space-between;">'
    + '<span style="display:inline-flex;align-items:center;gap:var(--space-2);"><span class="smart-label">Value</span></span>'
    + '<span style="display:flex;align-items:center;gap:8px;">'
    + '<span style="font-size:12px;font-weight:700;color:' + countColor + ';">' + connected.length + ' / 3</span>'
    + '</span>'
    + '</div>'
    // 직접 입력창: 텍스트 입력 후 Enter/추가로 가치 등록
    + '<div class="lw-cv-input-row" style="display:flex;gap:6px;margin-top:6px;">'
    + '<input type="text" id="lw-cv-direct-input" class="field-input" aria-label="Add a value" style="flex:1;"'
    + ' onkeydown="if(event.key===\'Enter\'){event.preventDefault();lwAddCustomValue(' + rowIdx + ');}">'
    + '<button type="button" class="sub-form-save" onclick="lwAddCustomValue(' + rowIdx + ')">Add</button>'
    + '</div>';
  if (!lwCoreValues || lwCoreValues.length === 0) {
    html += '';
    return html;
  }
  html += '<div class="lw-cv-chips" style="margin-top:6px;">'
    + lwCoreValues.map(function(id) {
        var p = lwGetPreset(id);
        var label = p ? p.label : id;
        var sel = connected.indexOf(id) > -1;
        var idEnc = encodeURIComponent(id);
        return '<button class="lw-cv-chip' + (sel ? ' selected' : '') + '" data-cvid="' + idEnc + '"'
          + ' onclick="lwToggleSectionValue(' + rowIdx + ', decodeURIComponent(this.dataset.cvid))">'
          + (sel ? '✓ ' : '') + hwEsc(label)
          + '<span class="lw-cv-chip-del" title="Remove" data-cvid="' + idEnc + '"'
          + ' onclick="event.stopPropagation();lwDeleteValue(' + rowIdx + ', decodeURIComponent(this.dataset.cvid))">×</span>'
          + '</button>';
      }).join('')
    + '</div>';
  return html;
}

// 이미 추가된 가치 삭제 (풀에서 제거 + 모든 영역 연결 해제)
function lwDeleteValue(rowIdx, id) {
  loadCoreValues();
  var i = lwCoreValues.indexOf(id);
  if (i > -1) lwCoreValues.splice(i, 1);
  saveCoreValues();
  lwUnlinkValueFromAllSections(id);
  var box = document.getElementById('lw-modal-cv-block');
  if (box) box.innerHTML = lwBuildModalCvBlock(rowIdx);
}

// 가치 직접 입력 → 풀에 추가 + 해당 영역에 연결 (최대 3개)
function lwAddCustomValue(rowIdx) {
  var inp = document.getElementById('lw-cv-direct-input');
  if (!inp) return;
  var text = (inp.value || '').trim();
  if (!text) return;
  loadCoreValues();
  // 프리셋 라벨과 일치하면 해당 id 사용, 아니면 입력 텍스트 자체를 id로 사용
  var preset = LW_CV_PRESETS.find(function(v){ return v.label === text || v.id === text; });
  var id = preset ? preset.id : text;
  if (lwCoreValues.indexOf(id) === -1) {
    lwCoreValues.push(id);
    saveCoreValues();
  }
  // 영역에 연결 (최대 3개)
  var connected = lwGetSectionValueIds(rowIdx);
  if (connected.indexOf(id) === -1) {
    if (connected.length >= 3) {
      inp.value = '';
      var box0 = document.getElementById('lw-modal-cv-block');
      if (box0) box0.innerHTML = lwBuildModalCvBlock(rowIdx);
      return;
    }
    lwToggleSectionValue(rowIdx, id);
  }
  var box = document.getElementById('lw-modal-cv-block');
  if (box) box.innerHTML = lwBuildModalCvBlock(rowIdx);
  var again = document.getElementById('lw-cv-direct-input');
  if (again) again.focus();
}

// ── 핵심가치 추가 팝업 (라이프 휠 → 핵심가치 연결) ──
var _lwCvPickerRow = null;

function lwOpenCvPicker(rowIdx) {
  _lwCvPickerRow = rowIdx;
  loadCoreValues();
  var existing = document.getElementById('lw-cv-picker-overlay');
  if (existing) existing.remove();
  var ol = document.createElement('div');
  ol.className = 'lw-modal-overlay lw-cv-picker-overlay';
  ol.id = 'lw-cv-picker-overlay';
  ol.onclick = function(e) {
    if (e && e.target && e.target.id === 'lw-cv-picker-overlay') lwCloseCvPicker();
  };
  ol.innerHTML = '<div class="lw-modal lw-cv-picker-modal">'
    + '<div class="lw-modal-header">'
    + '<span>Core values</span>'
    + '<button class="lw-modal-close" onclick="lwCloseCvPicker()">✕</button>'
    + '</div>'
    + '<div class="lw-modal-body" id="lw-cv-picker-body">' + lwBuildCvPickerBody() + '</div>'
    + '<div class="lw-modal-footer">'
    + '<button class="lw-modal-save" onclick="lwCloseCvPicker()">Done</button>'
    + '</div>'
    + '</div>';
  document.body.appendChild(ol);
}

function lwCloseCvPicker() {
  var ol = document.getElementById('lw-cv-picker-overlay');
  if (ol) ol.remove();
  // 섹션 모달의 핵심가치 연결 블록 갱신
  if (_lwCvPickerRow != null) {
    var box = document.getElementById('lw-modal-cv-block');
    if (box) box.innerHTML = lwBuildModalCvBlock(_lwCvPickerRow);
  }
  _lwCvPickerRow = null;
}

// 팝업 내 가치 토글 (LW_CV_KEY 풀에 추가/제거)
function lwPickerToggleValue(id) {
  loadCoreValues();
  var idx = lwCoreValues.indexOf(id);
  if (idx > -1) {
    lwCoreValues.splice(idx, 1);
    // 풀에서 빠지면 모든 영역 연결에서도 제거
    lwUnlinkValueFromAllSections(id);
  } else {
    lwCoreValues.push(id);
  }
  saveCoreValues();
  var body = document.getElementById('lw-cv-picker-body');
  if (body) body.innerHTML = lwBuildCvPickerBody();
}

// 특정 가치를 모든 영역 연결(sectionValues)에서 제거
function lwUnlinkValueFromAllSections(id) {
  var saved;
  try { saved = JSON.parse(localStorage.getItem('tasklog-mvv-data') || 'null'); } catch(e) { saved = null; }
  if (!saved || !saved.sectionValues) return;
  Object.keys(saved.sectionValues).forEach(function(sec) {
    saved.sectionValues[sec] = (saved.sectionValues[sec] || []).filter(function(x){ return x !== id; });
  });
  localStorage.setItem('tasklog-mvv-data', JSON.stringify(saved));
}

// 팝업 본문 (카테고리별 가치 칩 + 선택 목록)
function lwBuildCvPickerBody() {
  loadCoreValues();
  var html = '<div class="lw-cv-picker-count">Selected <strong>' + lwCoreValues.length + '</strong></div>';
  LW_CV_CATS.forEach(function(cat) {
    var color = LW_CV_CAT_COLORS[cat] || '#999';
    var presets = LW_CV_PRESETS.filter(function(v){ return v.cat === cat; });
    html += '<div class="lw-cv-cat" style="border-left:3px solid ' + color + ';">'
      + '<div class="lw-cv-cat-title" style="color:' + color + ';">' + cat + '</div>'
      + '<div class="lw-cv-chips">'
      + presets.map(function(v) {
          var sel = lwCoreValues.indexOf(v.id) > -1;
          return '<button class="lw-cv-chip' + (sel ? ' selected' : '') + '" style="' + (sel ? 'border-color:' + color + ';background:' + color + '18;color:' + color + ';' : '') + '" onclick="lwPickerToggleValue(\'' + v.id + '\')" title="' + v.desc + '">'
            + (sel ? '✓ ' : '') + v.label
            + ' <span style="font-size:10px;opacity:0.55;">' + v.en + '</span>'
            + '</button>';
        }).join('')
      + '</div></div>';
  });
  return html;
}

// ── 수레바퀴 탭 ───────────────────────────
function buildLwWheelTab() {
  var sections = getLwSections();
  if (!sections) return '';

  var _order = (typeof tlGetSectionOrder === 'function') ? tlGetSectionOrder(lwCurrentYear) : sections.map(function(_, k){ return k; });
  var rows = _order.map(function(i) {
    var sec = sections[i]; if (!sec) return '';
    var statusInfo = LW_STATUS[sec.status] || LW_STATUS.maintain;
    var secColor = sec.color || '';
    var scoreBar = '';
    for (var s = 1; s <= 10; s++) {
      var active = s <= (sec.score || 5);
      var pipStyle = (active && secColor) ? ' style="background:' + secColor + ';border-color:' + secColor + ';"' : '';
      scoreBar += '<div class="lw-score-pip' + (active ? ' active' : '') + '"' + pipStyle + ' onclick="event.stopPropagation();lwSetScore(' + i + ',' + s + ')" title="' + s + '"></div>';
    }
    var finalGoal = sec.smart && sec.smart.finalGoal ? sec.smart.finalGoal : '';
    var infoText  = sec.info  || '—';
    var idealText = sec.ideal || '—';
    var goalText  = finalGoal || '—';

    // 핵심가치: MVV sectionValues에서 읽어옴
    var mvvVals = lwGetMvvSectionValues(i);
    var cvCell = mvvVals.length > 0
      ? mvvVals.map(function(label) {
          return '<span class="lw-cv-tag">' + hwEsc(label) + '</span>';
        }).join('')
      : '<span style="font-size:11px;color:var(--text-3);">—</span>';

    return '<tr class="lw-row tl-dnd-row" id="lw-card-' + i + '" data-secidx="' + i + '"'
      + ' ondragover="lwSecDragOver(event,' + i + ')" ondragleave="tlDragLeave(event)" ondrop="lwSecDrop(event,' + i + ')"'
      + ' onclick="lwOpenSectionModal(' + i + ')">'
      + '<td class="lw-section"' + (secColor ? ' style="border-left:3px solid ' + secColor + ';"' : '') + '>'
      + '<span class="tl-drag-handle" draggable="true" title="Drag to reorder" onclick="event.stopPropagation();" onmousedown="event.stopPropagation();" ondragstart="lwSecDragStart(event,' + i + ')" ondragend="tlDragEnd(event)">⠿</span>'
      + '<span style="font-size:16px;margin-right:6px;">' + (sec.emoji || '⭐') + '</span><span' + (secColor ? ' style="color:' + secColor + ';font-weight:600;"' : '') + '>' + hwEsc(sec.name || '') + '</span></td>'
      + '<td class="lw-score-cell"><div class="lw-score-wrap" onclick="event.stopPropagation();"><div class="lw-score-bar">' + scoreBar + '</div><span class="lw-score-num" style="font-size:var(--fs-base);min-width:24px;">' + (sec.score || 5) + '/10</span></div></td>'
      + '<td class="lw-info" style="font-size:var(--fs-base);color:var(--text-2);">' + hwEsc(infoText) + '</td>'
      + '<td class="lw-ideal"><div class="lw-ideal-text">' + hwEsc(idealText) + '</div></td>'
      + '<td class="lw-ideal"><div class="lw-ideal-text">' + hwEsc(goalText) + '</div></td>'
      + '<td class="lw-cv-cell">' + cvCell + '</td>'
      + '</tr>';
  }).join('');

  return '<div style="display:flex;flex-direction:column;flex:1;min-height:0;">'
    + '<div class="lw-table-wrap" style="flex:1;min-height:0;">'
    + '<table class="lw-table">'
    + '<thead><tr>'
    + '<th class="lw-th-section" data-cr-key="c0">Section</th>'
    + '<th data-cr-key="c1">Point</th>'
    // Status 칸은 2026-11-27 사용자 요청으로 뺐다 (예전 c2)
    + '<th data-cr-key="c3">Info</th>'
    + '<th data-cr-key="c4">Ideal</th>'
    + '<th data-cr-key="c5">Goal</th>'
    + '<th data-cr-key="c6">Value</th>'
    + '</tr></thead>'
    + '<tbody>' + rows + '</tbody>'
    + '</table>'
    + '</div>'
    + '</div>';
}

function buildLwRadarSVG(scores, sections) {
  var N = 8, CX = 160, CY = 160, R = 130;
  var angles = [];
  for (var i = 0; i < N; i++) angles.push((Math.PI * 2 * i / N) - Math.PI / 2);

  // Grid rings
  var rings = '';
  for (var r = 1; r <= 10; r++) {
    var pts = angles.map(function(a) {
      return (CX + (R * r / 10) * Math.cos(a)).toFixed(1) + ',' + (CY + (R * r / 10) * Math.sin(a)).toFixed(1);
    }).join(' ');
    rings += '<polygon points="' + pts + '" fill="none" stroke="var(--border)" stroke-width="0.5"/>';
  }

  // Spokes
  var spokes = angles.map(function(a) {
    return '<line x1="' + CX + '" y1="' + CY + '" x2="' + (CX + R * Math.cos(a)).toFixed(1) + '" y2="' + (CY + R * Math.sin(a)).toFixed(1) + '" stroke="var(--border)" stroke-width="0.5"/>';
  }).join('');

  // Fill polygon
  var fillPts = angles.map(function(a, i) {
    var sc = (scores[i] || 0) / 10;
    return (CX + R * sc * Math.cos(a)).toFixed(1) + ',' + (CY + R * sc * Math.sin(a)).toFixed(1);
  }).join(' ');

  // Dots
  var dots = angles.map(function(a, i) {
    var sc = (scores[i] || 0) / 10;
    var dotColor = (sections[i] && sections[i].color) || 'var(--brand-primary)';
    return '<circle cx="' + (CX + R * sc * Math.cos(a)).toFixed(1) + '" cy="' + (CY + R * sc * Math.sin(a)).toFixed(1) + '" r="4" fill="' + dotColor + '" stroke="var(--surface)" stroke-width="1.5"/>';
  }).join('');

  // Labels
  var labels = angles.map(function(a, i) {
    var lx = CX + (R + 22) * Math.cos(a);
    var ly = CY + (R + 22) * Math.sin(a);
    var anchor = lx < CX - 5 ? 'end' : lx > CX + 5 ? 'start' : 'middle';
    var sec = sections[i] || {};
    return '<text x="' + lx.toFixed(1) + '" y="' + (ly - 4).toFixed(1) + '" text-anchor="' + anchor + '" font-size="11" fill="var(--text-2)">' + (sec.emoji || '') + '</text>'
      + '<text x="' + lx.toFixed(1) + '" y="' + (ly + 9).toFixed(1) + '" text-anchor="' + anchor + '" font-size="9" fill="var(--text-3)">' + (sec.name || '') + '</text>';
  }).join('');

  return '<svg viewBox="0 0 320 320" xmlns="http://www.w3.org/2000/svg" style="width:100%;max-width:320px;">'
    + rings + spokes
    + '<polygon points="' + fillPts + '" fill="rgba(79,110,247,0.15)" stroke="var(--brand-primary)" stroke-width="1.5"/>'
    + dots + labels
    + '</svg>';
}

function buildLwSectionCard(sec, idx) {
  var statusInfo = LW_STATUS[sec.status] || LW_STATUS.maintain;
  var scoreBar = '';
  for (var s = 1; s <= 10; s++) {
    var active = s <= (sec.score || 5);
    scoreBar += '<div class="lw-score-pip' + (active ? ' active' : '') + '" onclick="event.stopPropagation();lwSetScore(' + idx + ',' + s + ')" title="' + s + '"></div>';
  }
  var idealSnippet = sec.ideal ? '<div class="lw-card-ideal">' + hwEsc(sec.ideal.length > 60 ? sec.ideal.slice(0,60) + '…' : sec.ideal) + '</div>' : '';
  var secColor = sec.color || '';
  return '<div class="lw-section-card" id="lw-card-' + idx + '" onclick="lwOpenSectionModal(' + idx + ')" style="cursor:pointer;' + (secColor ? 'border-left:4px solid ' + secColor + ';' : '') + '">'
    + '<div class="lw-card-head">'
    + '<span class="lw-card-emoji">' + (sec.emoji || '⭐') + '</span>'
    + '<span class="lw-card-name"' + (secColor ? ' style="color:' + secColor + ';"' : '') + '>' + hwEsc(sec.name || '') + '</span>'
    + '<span class="lw-score-num">' + (sec.score || 5) + '/10</span>'
    + '<span style="font-size:11px;color:var(--text-3);margin-left:4px;">✏️</span>'
    + '</div>'
    + idealSnippet
    + '<div class="lw-score-bar" onclick="event.stopPropagation();">' + scoreBar + '</div>'
    + '</div>';
}

// ── 핵심가치 탭 ───────────────────────────
function buildLwValuesTab() {
  loadCoreValues();
  var html = '<div class="lw-values-page">';
  LW_CV_CATS.forEach(function(cat) {
    var color = LW_CV_CAT_COLORS[cat] || '#999';
    var presets = LW_CV_PRESETS.filter(function(v){ return v.cat === cat; });
    html += '<div class="lw-cv-cat" style="border-left:3px solid ' + color + ';">'
      + '<div class="lw-cv-cat-title" style="color:' + color + ';">' + cat + '</div>'
      + '<div class="lw-cv-chips">'
      + presets.map(function(v) {
          var sel = lwCoreValues.indexOf(v.id) > -1;
          return '<button class="lw-cv-chip' + (sel ? ' selected' : '') + '" style="' + (sel ? 'border-color:' + color + ';background:' + color + '18;color:' + color + ';' : '') + '" onclick="lwToggleValue(\'' + v.id + '\')" title="' + v.desc + '">'
            + (sel ? '✓ ' : '') + v.label
            + '</button>';
        }).join('')
      + '</div></div>';
  });

  var selVals = lwCoreValues.map(function(id) {
    var p = lwGetPreset(id);
    return p ? '<div class="lw-cv-sel-item"><span>' + p.label + '</span><span class="lw-cv-sel-en">' + p.en + '</span></div>' : '';
  }).join('');

  if (selVals) {
    html += '<div class="lw-cv-selected-panel">'
      + '<div class="lw-cv-selected-title">Selected (' + lwCoreValues.length + ')</div>'
      + '<div class="lw-cv-selected-list">' + selVals + '</div>'
      + '</div>';
  }
  html += '</div>';
  return html;
}

// ── 액션 함수 ─────────────────────────────
function lwSetScore(sectionIdx, score) {
  var sections = getLwSections();
  if (!sections || !sections[sectionIdx]) return;
  sections[sectionIdx].score = score;
  saveLifeWheel();
  // 점수 바 업데이트
  var card = document.getElementById('lw-card-' + sectionIdx);
  if (card) {
    var numEl = card.querySelector('.lw-score-num');
    if (numEl) numEl.textContent = score + '/10';
    var pips = card.querySelectorAll('.lw-score-pip');
    pips.forEach(function(p, i) { p.classList.toggle('active', i < score); });
  }
  // 레이더 차트 업데이트
  lwUpdateRadar();
}

function lwUpdateRadar() {
  var sections = getLwSections();
  if (!sections) return;
  var wrap = document.querySelector('.lw-radar-wrap');
  if (!wrap) return;
  var scores = sections.map(function(s) { return s.score || 5; });
  wrap.innerHTML = buildLwRadarSVG(scores, sections);
}

function lwToggleValue(id) {
  loadCoreValues();
  var idx = lwCoreValues.indexOf(id);
  if (idx > -1) lwCoreValues.splice(idx, 1);
  else lwCoreValues.push(id);
  saveCoreValues();
  lwRenderTabContent();
}

// ── 섹션 편집 모달 ────────────────────────
function lwOpenSectionModal(idx) {
  var sections = getLwSections();
  if (!sections || !sections[idx]) return;
  var sec = sections[idx];

  // 누락 필드 방어 (구버전 데이터 대응)
  sec.smart = Object.assign(
    { specific:'', measurable:'', achievable:'', relevant:'', timeBound:'', finalGoal:'' },
    sec.smart || {}
  );
  sec.ideal = sec.ideal || '';
  sec.info  = sec.info  || '';

  var statusOpts = Object.keys(LW_STATUS).map(function(k) {
    var st = LW_STATUS[k];
    return '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;padding:4px 0;">'
      + '<input type="radio" name="lw-modal-status" value="' + k + '"' + (sec.status === k ? ' checked' : '') + '>'
      + '<span style="color:' + st.color + ';font-weight:600;">' + st.label + '</span></label>';
  }).join('');

  var smartFields = [
    { key:'specific',   icon:'🎯', label:'Specific',   desc:'What exactly will you achieve?' },
    { key:'measurable', icon:'📏', label:'Measurable', desc:'How will you measure it?' },
    { key:'achievable', icon:'💪', label:'Achievable', desc:'Is it achievable?' },
    { key:'relevant',   icon:'🔗', label:'Relevant',   desc:'Why does it matter to you?' },
    { key:'timeBound',  icon:'⏰', label:'Time-bound', desc:'By when?' },
  ];
  // 개별 이모지 제거 — 체크박스 + 텍스트 한 줄 표현
  var smartHtml = '<div class="smart-checks-row smart-checks-oneline">' + smartFields.map(function(f) {
    var checked = sec.smart[f.key] ? ' checked' : '';
    return '<label class="smart-check smart-check-line">'
      + '<input type="checkbox" id="lw-smart-' + f.key + '"' + checked + '>'
      + '<span class="smart-label">' + f.label + '</span>'
      + '</label>';
  }).join('') + '</div>';

  var html = '<div class="lw-modal-overlay" id="lw-modal-overlay" onclick="lwModalOverlayClick(event)">'
    + '<div class="lw-modal smart-modal">'
    + '<div class="lw-modal-header">'
    + '<span>' + hwEsc(sec.name || '') + '</span>'
    + '<button class="lw-modal-close" onclick="lwCloseSectionModal()">✕</button>'
    + '</div>'
    + '<div class="smart-fields-wrap">'
    + '<div style="display:flex;gap:10px;">'
    + '<div style="display:flex;flex-direction:column;gap:4px;">'
    + '<label style="font-size:var(--fs-sm);font-weight:700;color:var(--text-1);">Emoji</label>'
    + '<input id="lw-modal-emoji" type="text" value="' + hwEsc(sec.emoji || '') + '" maxlength="4"'
    + ' style="width:52px;text-align:center;font-size:20px;border:1.5px solid var(--border);border-radius:7px;background:transparent;color:var(--text-1);padding:4px;">'
    + '</div>'
    + '<div style="flex:1;display:flex;flex-direction:column;gap:4px;">'
    + '<label style="font-size:var(--fs-sm);font-weight:700;color:var(--text-1);">Section</label>'
    + '<input id="lw-modal-name" type="text" value="' + hwEsc(sec.name || '') + '"'
    + ' style="width:100%;border:1.5px solid var(--border);border-radius:7px;background:transparent;color:var(--text-1);padding:7px 10px;font-size:13px;font-family:inherit;box-sizing:border-box;">'
    + '</div>'
    + '<div style="display:flex;flex-direction:column;gap:4px;">'
    + '<label style="font-size:var(--fs-sm);font-weight:700;color:var(--text-1);">Color</label>'
    + '<div style="display:flex;gap:5px;align-items:center;">'
    + '<input id="lw-modal-color" type="color" value="' + (sec.color || '#4f6ef7') + '"'
    + ' oninput="var h=document.getElementById(\'lw-modal-color-hex\');if(h)h.value=this.value.toUpperCase();"'
    + ' style="width:38px;height:38px;padding:2px;border:1.5px solid var(--border);border-radius:7px;background:transparent;cursor:pointer;flex-shrink:0;">'
    + '<input id="lw-modal-color-hex" type="text" value="' + (sec.color ? sec.color.toUpperCase() : '#4F6EF7') + '" maxlength="7" placeholder="#E64A19"'
    + ' oninput="var v=this.value.trim();if(/^#([0-9a-fA-F]{6})$/.test(v)){document.getElementById(\'lw-modal-color\').value=v;}"'
    + ' style="width:84px;border:1.5px solid var(--border);border-radius:7px;background:transparent;color:var(--text-1);padding:7px 8px;font-size:13px;font-family:inherit;box-sizing:border-box;text-transform:uppercase;">'
    + '</div>'
    + '</div></div>'
    // Status 는 2026-11-27 사용자 요청으로 뺐다 — 저장할 때 라디오가 없으면 예전 값을 그대로 둔다
    + '<div class="smart-field">'
    + '<div class="smart-field-header"><span class="smart-label">Info</span></div>'
    + '<textarea class="smart-textarea" id="lw-info">' + hwEsc(sec.info || '') + '</textarea>'
    + '</div>'
    + '<div class="smart-field">'
    + '<div class="smart-field-header"><span class="smart-label">Goal</span></div>'
    + '<textarea class="smart-textarea" id="lw-smart-finalGoal">' + hwEsc(sec.smart.finalGoal || '') + '</textarea>'
    + '</div>'
    // SMART 체크는 Goal 을 점검하는 항목이라 Goal 바로 아래에 둔다
    + smartHtml
    + '<div class="smart-field">'
    + '<div class="smart-field-header"><span class="smart-label">Ideal</span></div>'
    + '<textarea class="smart-textarea" id="lw-ideal">' + hwEsc(sec.ideal || '') + '</textarea>'
    + '</div>'
    + '<div class="smart-final-field" id="lw-modal-cv-block">' + lwBuildModalCvBlock(idx) + '</div>'
    + '</div>'
    + '<div class="lw-modal-footer">'
    + '<button class="lw-modal-cancel" onclick="lwCloseSectionModal()">Cancel</button>'
    + '<button class="lw-modal-save" onclick="lwSaveSectionModal(' + idx + ')">Save</button>'
    + '</div>'
    + '</div>'
    + '</div>';

  var existing = document.getElementById('lw-modal-overlay');
  if (existing) existing.remove();
  document.body.insertAdjacentHTML('beforeend', html);

  setTimeout(function() {
    var nameInput = document.getElementById('lw-modal-name');
    if (nameInput) nameInput.focus();
  }, 50);
}

// 섹션 편집 모달 닫기
function lwCloseSectionModal() {
  var ol = document.getElementById('lw-modal-overlay');
  if (ol) ol.remove();
  // 핵심가치 연결 변경이 표에 반영되도록 갱신
  if (typeof lwRenderTabContent === 'function') lwRenderTabContent();
}

// 오버레이(배경) 클릭 시 닫기
function lwModalOverlayClick(e) {
  if (e && e.target && e.target.id === 'lw-modal-overlay') lwCloseSectionModal();
}

// 섹션 편집 내용 저장
function lwSaveSectionModal(idx) {
  var sections = getLwSections();
  if (!sections || !sections[idx]) { lwCloseSectionModal(); return; }
  var sec = sections[idx];

  var emojiEl = document.getElementById('lw-modal-emoji');
  var nameEl  = document.getElementById('lw-modal-name');
  if (emojiEl && emojiEl.value.trim()) sec.emoji = emojiEl.value.trim();
  if (nameEl  && nameEl.value.trim())  sec.name  = nameEl.value.trim();

  var statusEl = document.querySelector('input[name="lw-modal-status"]:checked');
  if (statusEl) sec.status = statusEl.value;

  var colorHexEl = document.getElementById('lw-modal-color-hex');
  var colorEl = document.getElementById('lw-modal-color');
  if (colorHexEl && /^#([0-9a-fA-F]{6})$/.test(colorHexEl.value.trim())) {
    sec.color = colorHexEl.value.trim().toUpperCase();
  } else if (colorEl) {
    sec.color = colorEl.value;
  }

  sec.smart = sec.smart || {};
  ['specific','measurable','achievable','relevant','timeBound'].forEach(function(k) {
    var el = document.getElementById('lw-smart-' + k);
    if (el) sec.smart[k] = el.checked;
  });
  var lwFinalGoalEl = document.getElementById('lw-smart-finalGoal');
  if (lwFinalGoalEl) sec.smart.finalGoal = lwFinalGoalEl.value;

  var idealEl = document.getElementById('lw-ideal');
  if (idealEl) sec.ideal = idealEl.value;

  var infoEl = document.getElementById('lw-info');
  if (infoEl) sec.info = infoEl.value;

  saveLifeWheel();
  if (typeof lwSyncToMandalart === 'function') lwSyncToMandalart(idx);
  lwCloseSectionModal();
  if (typeof lwRenderTabContent === 'function') lwRenderTabContent();
}


// ── 라이프휠 Section(테이블 행) 드래그 순서 변경 (만다라트와 순서 공유) ──
function lwSecDragStart(ev, idx) { tlGenericStart(ev, 'sec', idx); }
function lwSecDragOver(ev, idx)  { tlGenericOver(ev, 'sec', idx); }
function lwSecDrop(ev, idx) {
  ev.preventDefault();
  if (!_tlDrag || _tlDrag.type !== 'sec') { tlDragEnd(); return; }
  var from = _tlDrag.id, after = tlDropIsAfter(ev);
  tlDragEnd();
  if (from === idx) return;
  var year = lwCurrentYear;
  tlSetSectionOrder(year, tlMoveInOrder(tlGetSectionOrder(year), from, idx, after));
  if (typeof lwRenderTabContent === 'function') lwRenderTabContent();
}
