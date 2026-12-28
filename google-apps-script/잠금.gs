/**
 * 구글시트 잠금장치 — Super J Worship ERP
 *
 * Apps Script 에 '잠금' 이라는 새 파일을 만들어 전체를 붙여넣습니다. 기존 코드는 지우지 않습니다.
 *
 *  1) 열쇠만들기  : 비밀 열쇠를 만들어 실행 로그에 보여 줌 (아직 잠그지 않음)
 *  2) 잠그기      : 열쇠가 없는 요청을 막음. ERP 가 새 열쇠로 접속한 뒤에만 잠김
 *  3) 잠금풀기    : 문제가 생기면 바로 원래대로
 *  4) 잠금상태    : 지금 상태와, 열쇠 없이 들어온 요청의 종류를 보여 줌
 *
 * 잠근 뒤에도 열쇠 없이 되는 것은 하나뿐입니다: 홈페이지에서 새 수강 신청을 '추가'하는 것.
 * 명단을 읽거나, 고치거나, 지우는 것은 열쇠가 있어야 합니다.
 */
function 열쇠만들기() {
  var p = PropertiesService.getScriptProperties();
  if (typeof handleRequest !== 'function') throw new Error('기존 코드에서 handleRequest 를 찾지 못했습니다. 여기서 멈추고 알려 주세요.');
  if (String(doGet).indexOf('lockGate_') < 0 || String(doPost).indexOf('lockGate_') < 0) throw new Error('잠금 파일이 목록 맨 아래에 있어야 합니다. 파일을 맨 아래로 옮긴 뒤 다시 실행하세요.');
  var key = p.getProperty('SHEET_KEY');
  if (!key) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    p.setProperty('SHEET_KEY', key);
  }
  console.log('아래 열쇠를 복사해 Vercel 의 SHEET_KEY 값에 붙여넣으세요. 다른 사람이나 채팅에는 보내지 마세요.');
  console.log(key);
}

function 잠그기() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SHEET_KEY')) throw new Error('먼저 열쇠만들기를 실행하세요.');
  if (!p.getProperty('LOCK_KEY_USED')) throw new Error('아직 ERP 가 새 열쇠로 접속한 적이 없어 잠그지 않았습니다. Vercel 에 열쇠를 넣고 다시 배포한 뒤, ERP 에 한 번 로그인하고 다시 실행하세요.');
  p.setProperty('LOCK_ON', '1');
  console.log('잠갔습니다. 이제 열쇠가 없으면 명단을 볼 수 없습니다.');
}

function 잠금풀기() {
  PropertiesService.getScriptProperties().deleteProperty('LOCK_ON');
  console.log('잠금을 풀었습니다. 명단이 다시 열려 있으니 문제를 고친 뒤 꼭 다시 잠그세요.');
}

function 잠금상태() {
  var p = PropertiesService.getScriptProperties();
  console.log(p.getProperty('LOCK_ON') ? '잠김' : '열려 있음');
  console.log('ERP 가 열쇠로 마지막 접속한 때: ' + (p.getProperty('LOCK_KEY_USED') || '없음'));
  console.log('열쇠 없이 들어온 요청의 종류와 마지막 시각: ' + (p.getProperty('LOCK_NO_KEY') || '없음'));
}

// ---------- 아래는 자동으로 쓰이는 부분 ----------
function doGet(e) { return lockGate_(e); }
function doPost(e) { return lockGate_(e); }

function lockGate_(e) {
  var p = PropertiesService.getScriptProperties().getProperties();
  var isPost = !!(e && e.postData && e.postData.contents);
  var params = (e && e.parameter) || {};
  var body = null;
  if (isPost) {
    try { body = JSON.parse(e.postData.contents); } catch (err) { body = null; }
    if (!body || typeof body !== 'object') return lockReply_('요청 내용을 읽을 수 없습니다.');
  }

  var given = String((body && body.key) || params.key || '');
  if (p.SHEET_KEY && given && given === p.SHEET_KEY) {
    lockNote_('LOCK_KEY_USED', p.LOCK_KEY_USED, null);
    if (body) { delete body.key; e = lockEvent_(params, body); }
    return handleRequest(e);
  }

  // 열쇠가 없는 요청: 내용은 남기지 않고 종류만 기록
  var sheet = String(body ? (body.sheetName || body.sheet || 'Students') : (params.sheets || params.sheet || 'Students'));
  var action = body ? String(body.action || '') : '읽기';
  lockNote_('LOCK_NO_KEY', p.LOCK_NO_KEY, (action + ' ' + sheet).slice(0, 60));
  if (!p.LOCK_ON) return handleRequest(e);

  if (body && sheet === 'Students' && (action === 'add' || action === 'create')) {
    var row = lockNewStudent_(body.data || body.payload);
    if (!row) return lockReply_('신청 내용을 확인해 주세요.');
    return handleRequest(lockEvent_({}, { action: action, sheet: 'Students', sheetName: 'Students', data: row, payload: row }));
  }
  return lockReply_('열쇠가 필요합니다.');
}

/** 홈페이지 신청: 언제나 '미등록' 새 줄로만 저장. 이미 있는 수강생은 절대 덮어쓰지 않음 */
function lockNewStudent_(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Students');
  if (!sheet) return null;
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var idKey = headers.indexOf('수강생번호') > -1 ? '수강생번호' : '신청번호';
  var idAt = headers.indexOf(idKey);
  if (idAt < 0) return null;
  var id = String(data[idKey] || data['수강생번호'] || data['신청번호'] || '').trim();
  var taken = values.some(function (r, i) { return i > 0 && String(r[idAt]).trim() === id; });
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(id) || /^-/.test(id) || taken) id = 'WEB-' + Utilities.getUuid().slice(0, 13);

  var row = {};
  row[idKey] = id; // 맨 앞에 있어야 이 번호로 새 줄이 만들어짐
  Object.keys(data).forEach(function (k) {
    if (k === idKey || headers.indexOf(k) < 0) return;
    var v = data[k];
    if (typeof v === 'number' || typeof v === 'boolean') { row[k] = v; return; }
    v = String(v === null || v === undefined ? '' : v).slice(0, 1000);
    row[k] = /^[=+\-@]/.test(v) ? "'" + v : v;
  });
  ['상태', '신청상태', '등록상태'].forEach(function (k) { if (headers.indexOf(k) > -1) row[k] = '미등록'; });
  return String(row['성명'] || row['이름'] || '').trim() ? row : null;
}

function lockEvent_(params, body) {
  return { parameter: params, postData: { contents: JSON.stringify(body), type: 'text/plain' } };
}

/** 한 시간에 한 번만 기록 */
function lockNote_(name, old, kind) {
  try {
    var now = Date.now(), text;
    if (!kind) {
      if (old && now - Date.parse(old) < 3600000) return;
      text = new Date(now).toISOString();
    } else {
      var log = {};
      try { log = JSON.parse(old || '{}'); } catch (err) {}
      if (log[kind] && now - Date.parse(log[kind]) < 3600000) return;
      if (!log[kind] && Object.keys(log).length >= 40) return;
      log[kind] = new Date(now).toISOString();
      text = JSON.stringify(log);
    }
    PropertiesService.getScriptProperties().setProperty(name, text);
  } catch (err) {}
}

function lockReply_(message) {
  return ContentService.createTextOutput(JSON.stringify({ result: 'error', message: message, code: 'locked' })).setMimeType(ContentService.MimeType.JSON);
}
