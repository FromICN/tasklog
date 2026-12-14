// ============================================
//  💾 백업 코어 — 모든 페이지 데이터의 단일 백업/복원 엔진
// --------------------------------------------
//  ▸ 백업 파일과 복원 파일은 "완전히 같은 형식"을 사용합니다.
//  ▸ 새 페이지/데이터를 추가하면 아래 BACKUP_REGISTRY 에 한 줄만 더하면
//    로컬 다운로드 · 구글 드라이브 백업 · 복원 · 양식이 자동으로 따라옵니다.
// ============================================

// 백업 대상 = 사용자가 각 페이지에서 직접 입력한 모든 데이터 + 환경설정
//  key   : 실제 localStorage 키
//  label : 사람이 읽는 이름
//  type  : 'json'(배열/객체) | 'string'(단순 문자열)
const BACKUP_REGISTRY = [
  // ── 사용자 입력 데이터 ──────────────────
  { key: 'my-tasklog-data',       label: 'Tasks',          type: 'json'   },
  { key: 'my-tasklog-notes',      label: 'Memos',                 type: 'json'   },
  { key: 'my-tasklog-journal',    label: 'Journal',                 type: 'json'   },
  { key: 'my-tasklog-lifewheel',  label: 'Life Wheel',         type: 'json'   },
  { key: 'my-tasklog-corevalues', label: 'Core values',             type: 'json'   },
  { key: 'my-tasklog-mandalart',  label: 'Mandalart',             type: 'json'   },
  { key: 'tasklog-mvv-data',      label: 'MVV',  type: 'json'   },
  { key: 'todoCols',              label: 'Board columns',      type: 'json'   },
  { key: 'todoProjHidden',        label: 'Board hidden projects',  type: 'json'   },
  { key: 'mdtFavActions',         label: 'Mandalart favorites',    type: 'json'   },
  { key: 'my-tasklog-nickname',   label: 'Display name',               type: 'string' },
  // ── 사용자가 직접 정한 순서·표시 (2026-11-25 추가 — 예전엔 백업에서 빠져 있었다) ──
  { key: 'nbMemoOrder',               label: 'Web memo order',      type: 'json'   },
  { key: 'nbTaskOrder',               label: 'Web task order',      type: 'json'   },
  { key: 'nbStepOrder',               label: 'Web to-do order',     type: 'json'   },
  { key: 'app-menu-visible-desktop',  label: 'Menus shown (PC)',     type: 'json'   },
  { key: 'app-menu-visible-mobile',   label: 'Menus shown (phone)',     type: 'json'   },
  { key: 'app-menu-order-v3-desktop', label: 'Menu order (PC)',     type: 'json'   },   // 2026-11-26 v2 → v3 (Life Log · Task Log 묶음)
  { key: 'app-menu-order-v2-mobile',  label: 'Menu order (phone)',     type: 'json'   },
  // ── 환경설정(사용자 선택값) ─────────────
  { key: 'app-theme',             label: 'Theme',                 type: 'string' },
  { key: 'app-lang',              label: 'Language',                 type: 'string' },
  { key: 'app-week-start',        label: 'Week start',          type: 'string' },
  { key: 'app-font-size',         label: 'Text size',            type: 'string' },
  { key: 'app-notif-deadline',    label: 'Due reminders',            type: 'string' },
  { key: 'app-notif-journal',     label: 'Review reminders',            type: 'string' },
  { key: 'app-notif-deadline-days', label: 'Days before due',  type: 'string' },
  // ⚠️ 이 기기에서만 쓰는 값은 일부러 넣지 않는다 — 다른 기기의 백업으로 복원할 때 이 기기 화면이 바뀌면 안 된다:
  //  home-layout-v9(Home 배치) · app-display-period(표시 기간) · cal-*(달력 보기·표시·필터) · 칸 너비·순서 · 자동 백업 켜기
];

const BACKUP_FORMAT  = 'tasklog-backup';
const BACKUP_VERSION = 2;

// 레지스트리에서 키 정보 찾기
function backupKeyInfo(key) {
  for (var i = 0; i < BACKUP_REGISTRY.length; i++) {
    if (BACKUP_REGISTRY[i].key === key) return BACKUP_REGISTRY[i];
  }
  return null;
}

// ─────────────────────────────────────────────
//  현재 앱의 모든 데이터를 통일된 형식으로 모읍니다.
// ─────────────────────────────────────────────
function collectBackupData() {
  var data = {};
  BACKUP_REGISTRY.forEach(function (item) {
    var raw = localStorage.getItem(item.key);
    if (raw === null) { data[item.key] = null; return; }
    if (item.type === 'json') {
      try { data[item.key] = JSON.parse(raw); }
      catch (e) { data[item.key] = raw; }   // 깨진 값은 원문 그대로 보존
    } else {
      data[item.key] = raw;
    }
  });
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    backupDate: new Date().toISOString(),
    data: data,
  };
}

// localStorage 에 값 한 개 안전하게 쓰기
function writeBackupValue(key, value) {
  if (value === null || value === undefined) return;   // 빈 값은 덮어쓰지 않음
  var info = backupKeyInfo(key);
  var type = info ? info.type : 'json';
  if (type === 'string') {
    localStorage.setItem(key, typeof value === 'string' ? value : String(value));
  } else {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  }
}

// ─────────────────────────────────────────────
//  통일된 형식의 객체를 받아 localStorage 로 복원합니다.
//  ▸ 신규 형식  { format, version, data:{ "키": 값 } }
//  ▸ 구버전 형식 { tasks, mvv, lifewheel, mandalarts } (옛 백업 파일 호환)
//  반환: 복원된 키 개수
// ─────────────────────────────────────────────
function applyBackupData(backup) {
  if (!backup || typeof backup !== 'object') throw new Error('Invalid format');
  var restored = 0;
  window.__applyingRestore = true;   // 복원 중 쓰기는 '사용자 변경'으로 세지 않음
  try {

  // 1) 신규 통일 형식
  if (backup.data && typeof backup.data === 'object') {
    Object.keys(backup.data).forEach(function (key) {
      if (!backupKeyInfo(key)) return;                 // 등록된 키만 복원(안전)
      var v = backup.data[key];
      if (v === null || v === undefined) return;
      writeBackupValue(key, v);
      restored++;
    });
    return restored;
  }

  // 2) 구버전 평면 형식 (이전 백업 파일과 호환)
  var legacyMap = {
    tasks:      'my-tasklog-data',
    mvv:        'tasklog-mvv-data',
    lifewheel:  'my-tasklog-lifewheel',
    mandalarts: 'my-tasklog-mandalart',
    mandalart:  'my-tasklog-mandalart',
    notes:      'my-tasklog-notes',
    journal:    'my-tasklog-journal',
    corevalues: 'my-tasklog-corevalues',
    nickname:   'my-tasklog-nickname',
  };
  Object.keys(legacyMap).forEach(function (oldKey) {
    if (backup[oldKey] != null) { writeBackupValue(legacyMap[oldKey], backup[oldKey]); restored++; }
  });
  return restored;
  } finally { window.__applyingRestore = false; }
}

// 백업 객체에서 Task 개수 세기 (확인창 표시용 — 신규/구버전 모두 지원)
function backupTaskCount(backup) {
  if (backup && backup.data && Array.isArray(backup.data['my-tasklog-data']))
    return backup.data['my-tasklog-data'].length;
  if (backup && Array.isArray(backup.tasks)) return backup.tasks.length;
  return 0;
}

// 백업 객체가 우리 형식인지 간단 검증
function isValidBackup(backup) {
  if (!backup || typeof backup !== 'object') return false;
  if (backup.data && typeof backup.data === 'object') return true;     // 신규
  if (Array.isArray(backup.tasks)) return true;                        // 구버전
  return false;
}

// ─────────────────────────────────────────────
//  복원용 빈 양식 — 백업 파일과 "완전히 같은 구조", 값만 비어 있음
// ─────────────────────────────────────────────
function buildRestoreTemplate() {
  var data = {};
  var fields = {};
  BACKUP_REGISTRY.forEach(function (item) {
    data[item.key]   = (item.type === 'json') ? [] : '';
    fields[item.key] = item.label;
  });
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    backupDate: '',
    _guide: 'Empty restore template in the backup format. '
          + 'Fill in data and restore it in Settings › Backup. '
          + 'Empty items are skipped.',
    _fields: fields,   // 각 키가 무슨 데이터인지 안내
    data: data,
  };
}

// ─────────────────────────────────────────────
//  공통 다운로드 헬퍼
// ─────────────────────────────────────────────
function downloadBackupJSON(obj, filename) {
  var blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}


// ============================================
//  🔁 저장 자동 감지 → 변경 시각 기록 + 자동 백업 예약
// --------------------------------------------
//  모든 페이지의 저장이 localStorage.setItem 을 거치므로,
//  여기 한 곳에서 백업을 예약하면 페이지마다 빠뜨릴 일이 없다.
//  (MVV·만다라트·라이프휠 등 저장 후 새로고침 시 유실되던 문제 해결)
// ============================================
(function () {
  if (window.__backupSetItemHooked) return;
  window.__backupSetItemHooked = true;
  var _origSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    _origSetItem.apply(this, arguments);
    try {
      // localStorage 의 '백업 대상' 키가 바뀐 경우에만 반응
      if (window.__backupReady && !window.__applyingRestore && this === window.localStorage && typeof backupKeyInfo === 'function' && backupKeyInfo(key)) {
        // 원본 호출로 직접 기록(훅 재진입/무한루프 방지)
        _origSetItem.call(window.localStorage, 'tasklog-last-change', String(Date.now()));
        if (typeof scheduleAutoBackup === 'function') scheduleAutoBackup();
      }
    } catch (e) {}
  };
  // 초기 동기 로딩(연도 레코드 자동생성 등)이 끝난 직후부터 사용자 저장 감지 시작
  // (로그인/드라이브 동기화가 끝나기 전에 입력해도 유실되지 않도록)
  window.addEventListener('load', function () { setTimeout(function () { window.__backupReady = true; }, 0); });
})();
