/**
 * Super J Worship EDU 시트 연결 (yoocomdr60 계정에만 설치)
 *
 * 시트를 아무에게도 공유하지 않고, 이 프로그램이 시트 주인의 권한으로 읽고 씁니다.
 * ERP 서버만 아는 열쇠가 맞을 때만 대답합니다. 여기에는 열쇠가 아니라 열쇠의 지문(SHA-256)만 적습니다.
 */
var SHEET_ID = '여기에 시트 번호';
var KEY_HASH = '여기에 열쇠 지문';
var FOLDER = 'Super J Worship EDU 파일';
/** 탭마다 이 프로그램이 더 쓰는 칸. 없으면 오른쪽 끝에 추가하고, 있던 칸은 그대로 둠 */
var TABS = {
  '회원관리': ['가입인사', '문자수신', '이메일수신', '약관동의일시', '수신동의일시'],
  '게시글관리': ['승인상태'],
  '댓글관리': ['승인상태'],
  '자료실관리': ['공개범위', '파일이름', '파일크기'],
  '갤러리관리': ['공개'],
  '챗봇 FAQ 관리': [],
  '일정관리': []
};

function doGet() { return reply_({ result: 'error', message: '열쇠가 필요합니다.' }); }
function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents);
    if (hash_(String(b.key || '')) !== KEY_HASH) return reply_({ result: 'error', message: '열쇠가 필요합니다.' });
    if (b.action === 'read') return reply_({ result: 'success', data: read_(b.sheets) });
    if (b.action === 'image') return reply_(image_(b.id));
    if (b.action === 'file') return reply_(file_(b.id, Number(b.offset) || 0, Number(b.length) || 0));
    if (b.action === 'uploadStart') return reply_(uploadStart_(b));
    if (b.action === 'uploadChunk') return reply_(uploadChunk_(b));
    if (b.action === 'trash') return reply_(trash_(b.id));
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) return reply_({ result: 'error', message: '잠시 뒤 다시 해 주세요.' });
    try { return reply_(write_(b)); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
  } catch (err) {
    console.error(err);
    return reply_({ result: 'error', message: '처리하지 못했습니다.' });
  }
}

function reply_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function hash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join('');
}
function tab_(name) {
  if (!TABS[name]) throw new Error('모르는 탭');
  var s = SpreadsheetApp.openById(SHEET_ID).getSheetByName(name);
  if (!s) throw new Error('탭이 없음: ' + name);
  return s;
}
function heads_(s) { return s.getRange(1, 1, 1, s.getLastColumn()).getDisplayValues()[0].map(function (h) { return h.trim(); }); }

function read_(names) {
  var out = {};
  names.forEach(function (n) {
    var v = tab_(n).getDataRange().getDisplayValues(), h = v[0].map(function (x) { return x.trim(); });
    out[n] = v.slice(1).filter(function (r) { return r.join('') !== ''; }).map(function (r) {
      var o = {}; h.forEach(function (k, i) { if (k) o[k] = r[i]; }); return o;
    });
  });
  return out;
}

/** add(있으면 고침), update, delete, bump(숫자 +1). 번호는 첫 칸(회원관리만 '회원번호' 칸) */
function write_(b) {
  var s = tab_(b.sheet), h = heads_(s), data = b.data || {};
  TABS[b.sheet].forEach(function (k) { if (h.indexOf(k) < 0) { s.getRange(1, h.length + 1).setValue(k).setFontWeight('bold'); h.push(k); } });
  // '이름*' 은 그 글자로 시작하는 칸
  var col = function (k) { if (k.slice(-1) !== '*') return h.indexOf(k); for (var i = 0; i < h.length; i++) if (h[i].indexOf(k.slice(0, -1)) === 0) return i; return -1; };
  var by = b.by ? col(b.by) : b.sheet === '회원관리' ? col('회원번호') : 0, last = s.getLastRow(), rows = [];
  if (by < 0 || !String(b.id || '')) return { result: 'error', message: '번호를 확인하세요.' };
  if (last > 1) s.getRange(2, by + 1, last - 1, 1).getDisplayValues().forEach(function (r, i) { if (r[0] === String(b.id)) rows.push(i + 2); });

  if (b.action === 'delete') { rows.reverse().forEach(function (r) { s.deleteRow(r); }); return { result: rows.length ? 'deleted' : 'not_found' }; }
  if (b.action === 'bump') { if (!rows.length) return { result: 'not_found' }; var c = s.getRange(rows[0], col(b.col) + 1); c.setValue((Number(c.getValue()) || 0) + 1); return { result: 'success' }; }
  if (b.action !== 'add' && b.action !== 'update') return { result: 'error', message: '모르는 요청입니다.' };
  if (b.by) return { result: 'error', message: '번호로만 고칠 수 있습니다.' };
  if (!rows.length && b.action === 'update') return { result: 'not_found' };
  var row = rows[0] || last + 1;
  if (!rows.length) put_(s.getRange(row, by + 1), String(b.id));
  Object.keys(data).forEach(function (k) { var i = col(k); if (i >= 0 && i !== by) put_(s.getRange(row, i + 1), String(data[k])); });
  return { result: 'success' };
}
/** 적힌 글자 그대로 저장. 수식이나 날짜로 바뀌지 않음 */
function put_(cell, text) { cell.setNumberFormat('@').setRichTextValue(SpreadsheetApp.newRichTextValue().setText(text).build()); }

// ---------- 파일: 이 계정의 드라이브에 비공개로 보관 ----------
function folder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('FOLDER_ID');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var made = DriveApp.createFolder(FOLDER);
  p.setProperty('FOLDER_ID', made.getId());
  return made;
}
function drive_(url, o) {
  o = o || {}; o.muteHttpExceptions = true; o.followRedirects = false;
  o.headers = o.headers || {}; o.headers.Authorization = 'Bearer ' + ScriptApp.getOAuthToken();
  return UrlFetchApp.fetch(url, o);
}
function uploadStart_(b) {
  var r = drive_('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ name: String(b.name).slice(0, 150), mimeType: b.mime, parents: [folder_().getId()] })
  });
  var h = r.getHeaders(), at = h.Location || h.location;
  if (r.getResponseCode() !== 200 || !at) { console.error(r.getContentText()); return { result: 'error', message: '파일을 올리지 못했습니다.' }; }
  var id = Utilities.getUuid();
  CacheService.getScriptCache().put('up:' + id, at, 3600);
  return { result: 'success', upload: id };
}
function uploadChunk_(b) {
  var at = CacheService.getScriptCache().get('up:' + b.upload);
  if (!at) return { result: 'error', message: '시간이 지났습니다. 다시 올려 주세요.' };
  var bytes = Utilities.base64Decode(b.data), from = Number(b.offset);
  var r = UrlFetchApp.fetch(at, { method: 'put', payload: bytes, contentType: 'application/octet-stream', headers: { 'Content-Range': 'bytes ' + from + '-' + (from + bytes.length - 1) + '/' + b.total }, muteHttpExceptions: true, followRedirects: false });
  var code = r.getResponseCode();
  if (code === 308) return { result: 'success' };
  if (code === 200 || code === 201) return { result: 'success', id: JSON.parse(r.getContentText()).id };
  console.error(code, r.getContentText());
  return { result: 'error', message: '파일을 올리지 못했습니다.' };
}
function file_(id, offset, length) {
  var r = drive_('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media', { headers: { Range: 'bytes=' + offset + '-' + (offset + length - 1) } });
  var code = r.getResponseCode();
  if (code !== 200 && code !== 206) return { result: 'error', message: '파일을 찾지 못했습니다.' };
  return { result: 'success', data: Utilities.base64Encode(r.getBlob().getBytes()) };
}
/** 사진: 작으면 그대로, 크면 줄인 것 */
function image_(id) {
  var m = drive_('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?fields=mimeType,size,thumbnailLink');
  if (m.getResponseCode() !== 200) return { result: 'error', message: '사진을 찾지 못했습니다.' };
  var f = JSON.parse(m.getContentText()), r;
  if (/^image\/(jpeg|png|webp)$/.test(f.mimeType) && Number(f.size) < 2300000) r = drive_('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media');
  else if (f.thumbnailLink) r = drive_(f.thumbnailLink.replace(/=s\d+$/, '=s1800'));
  if (!r || r.getResponseCode() !== 200) return { result: 'error', message: '사진을 읽지 못했습니다.' };
  var blob = r.getBlob();
  return { result: 'success', type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}
/** 이 프로그램이 올린 파일만 휴지통으로 (30일 동안 되살릴 수 있음) */
function trash_(id) {
  var f = DriveApp.getFileById(id), p = f.getParents(), mine = folder_().getId();
  while (p.hasNext()) if (p.next().getId() === mine) { f.setTrashed(true); return { result: 'deleted' }; }
  return { result: 'not_found' };
}
/** 처음 한 번 실행: 권한을 허락하고 시트와 폴더를 확인 (내용은 바꾸지 않음) */
function 설치확인() {
  Object.keys(TABS).forEach(function (n) { console.log(n + ': ' + Math.max(0, tab_(n).getLastRow() - 1) + '줄, ' + heads_(tab_(n)).join(' | ')); });
  console.log('파일 폴더: ' + folder_().getName());
  console.log('드라이브 연결: ' + (drive_('https://www.googleapis.com/drive/v3/about?fields=kind').getResponseCode() === 200 ? '정상' : '서비스에서 Drive API 를 추가하세요'));
}
