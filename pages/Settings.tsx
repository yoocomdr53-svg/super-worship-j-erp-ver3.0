
import React, { useState, useEffect } from 'react';
import { 
  Database, 
  Save, 
  CheckCircle2, 
  Link as LinkIcon, 
  Code, 
  Copy, 
  RefreshCw, 
  Coins,
  Plus, 
  Trash2, 
  Edit3, 
  AlertCircle, 
  Hash, 
  Loader2, 
  Tag, 
  Calendar, 
  Settings as SettingsIcon, 
  ShieldCheck, 
  X, 
  Globe, 
  Activity, 
  Folder, 
  Play, 
  Building2,
  FileJson,
  Lock,
  FileText,
  AlertTriangle,
  HelpCircle,
  Wrench
} from 'lucide-react';
import { sheetService } from '../sheetService';

const PURE_GAS_CODE = `/**
 * Super j Worship ERP v16.4 - User Schema Update & Explicit Sheet Creation
 * [최종 통합본] 폼 사진 업로드 자동 이동 및 이름 변경 기능 추가
 */

function setup() {
  try {
    var testFile = DriveApp.createFile("SuperWorship_Permission_Test.txt", "Permission OK");
    var fileId = testFile.getId();
    testFile.setTrashed(true);
    return "권한 확인 성공! (Drive & Spreadsheet)";
  } catch (e) {
    return "권한 오류 발생: " + e.toString();
  }
}

function setupFormTrigger() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ScriptApp.newTrigger('onFormSubmit')
    .forSpreadsheet(ss)
    .onFormSubmit()
    .create();
  return "폼 제출 트리거가 설정되었습니다.";
}

function onFormSubmit(e) {
  try {
    var targetSheetName = "Students";
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var targetSheet = ss.getSheetByName(targetSheetName);
    
      if (!targetSheet) {
        targetSheet = ss.insertSheet(targetSheetName);
        targetSheet.appendRow([
          "수강생번호", "성명", "성별", "생년월일", "나이", "전화번호", "이메일", 
          "학교", "우편번호", "자택주소", "교단", "교회", "교회주소", 
          "수강과목", "지원동기", "상태", "등록일", "사진", "구분", "수강료", "비고", "수강명칭"
        ]);
      }

    var responses = e.namedValues;
    if (!responses) return;

    var id = "STU-" + new Date().getTime().toString().slice(-6);
    var today = new Date().toISOString().slice(0,10);
    var birthDateStr = findValueByKey(responses, ["생년월일", "생일", "Birth"]);
    var studentName = findValueByKey(responses, ["성명", "이름", "Name", "학생명", "성함"]);

    var headers = targetSheet.getRange(1, 1, 1, targetSheet.getLastColumn()).getValues()[0];
    
    var rowData = headers.map(function(header) {
      var h = String(header).replace(/\s+/g, '');

      if (h.indexOf("수강생번호") > -1 || h === "id") return id;
      if (h.indexOf("등록일") > -1) return today;
      if (h.indexOf("상태") > -1) return "미등록";

      if (h.indexOf("성명") > -1 || h.indexOf("이름") > -1) return studentName;
      if (h.indexOf("성별") > -1) return findValueByKey(responses, ["성별", "Gender"]);
      if (h.indexOf("생년") > -1 || h.indexOf("생일") > -1) return birthDateStr;
          
      if (h.indexOf("나이") > -1) {
          var explicitAge = findValueByKey(responses, ["나이", "Age"]);
          if (explicitAge) return explicitAge;
          return calculateAge(birthDateStr);
      }

      if (h.indexOf("전화") > -1 || h.indexOf("연락") > -1 || h.indexOf("핸드폰") > -1) return findValueByKey(responses, ["연락처", "전화번호", "Phone", "휴대폰", "모바일", "핸드폰"]);
      if (h.indexOf("이메일") > -1) return findValueByKey(responses, ["이메일", "Email", "메일"]);
      if (h.indexOf("학교") > -1 || h.indexOf("소속") > -1) return findValueByKey(responses, ["학교", "소속", "직업"]);
      if (h.indexOf("우편") > -1) return findValueByKey(responses, ["우편번호", "Zip"]);
      if (h.indexOf("자택") > -1 || h === "주소" || h === "집주소") return findValueByKey(responses, ["주소", "자택", "거주지", "Address"]);
      if (h.indexOf("교단") > -1) return findValueByKey(responses, ["교단"]);
      
      if (h === "교회" || h.indexOf("출석교회") > -1 || h.indexOf("교회명") > -1) return findValueByKey(responses, ["교회명", "출석교회", "교회"]);
      if (h.indexOf("교회주소") > -1 || h.indexOf("교회위치") > -1) return findValueByKey(responses, ["교회주소", "교회위치"]);
      
      if (h.indexOf("과목") > -1 || h.indexOf("강좌") > -1) return findValueByKey(responses, ["과목", "수강", "Course", "강좌", "지원분야"]);
      if (h.indexOf("동기") > -1 || h.indexOf("비고") > -1 || h.indexOf("사유") > -1) return findValueByKey(responses, ["동기", "사유", "비고", "Memo"]);
      if (h.indexOf("구분") > -1 || h.indexOf("category") > -1 || h.indexOf("분류") > -1) return findValueByKey(responses, ["구분", "category", "분류", "수강구분", "등록구분", "수강형태"]);
      if (h.indexOf("수강료") > -1 || h.indexOf("금액") > -1 || h.indexOf("tuitionFee") > -1) {
          var feeStr = findValueByKey(responses, ["수강료", "tuitionFee", "금액", "결제금액", "입금액", "수강금액"]);
          return feeStr ? Number(String(feeStr).replace(/[^0-9.-]+/g, "")) : 0;
      }
      if (h.indexOf("수강명칭") > -1 || h.indexOf("강좌명칭") > -1 || h.indexOf("FeeName") > -1) {
          return findValueByKey(responses, ["수강명칭", "강좌명칭", "FeeName", "수강료명"]);
      }

      // [추가됨] 폼에서 업로드된 사진을 IMAGE 폴더로 복사 및 이름 변경
      if (h === "사진" || h.indexOf("이미지") > -1) {
          var photoUrlStr = findValueByKey(responses, ["사진", "이미지", "Photo", "파일", "업로드"]);
          if (photoUrlStr) {
              try {
                  var firstUrl = photoUrlStr.split(',')[0].trim();
                  var fileIdMatch = firstUrl.match(/id=([a-zA-Z0-9_-]+)/);
                  if (fileIdMatch && fileIdMatch[1]) {
                      var originalFile = DriveApp.getFileById(fileIdMatch[1]);
                      var ext = originalFile.getName().split('.').pop() || 'jpg';
                      var newFileName = studentName + "_" + id + "." + ext;
                      
                      var folderName = "IMAGE";
                      var folders = DriveApp.getFoldersByName(folderName);
                      var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
                      
                      var copiedFile = originalFile.makeCopy(newFileName, folder);
                      originalFile.setTrashed(true); // 원본 파일 삭제
                      return "https://drive.google.com/thumbnail?sz=w1000&id=" + copiedFile.getId();
                  }
              } catch(e) {
                  console.error("Photo copy error: " + e);
              }
          }
          return "";
      }

      return "";
    });

    targetSheet.appendRow(rowData);

    var sourceSheet = e.range.getSheet();
    if (sourceSheet.getName() !== targetSheetName) {
        try { 
            var sName = sourceSheet.getName();
            if (sName.indexOf("설문지") > -1 || sName.indexOf("Form") > -1) {
                sourceSheet.hideSheet(); 
            }
        } catch(e) {}
    }

  } catch (err) {
    console.error("Form Submit Error: " + err.toString());
  }
}

function calculateAge(birthDateStr) {
  if (!birthDateStr) return "";
  try {
    var birthDate = new Date(birthDateStr);
    if (isNaN(birthDate.getTime())) return "";
    
    var today = new Date();
    var age = today.getFullYear() - birthDate.getFullYear();
    var m = today.getMonth() - birthDate.getMonth();
    
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--;
    }
    return age;
  } catch(e) {
    return "";
  }
}

function findValueByKey(obj, keywords) {
  for (var i = 0; i < keywords.length; i++) {
    var target = keywords[i].replace(/\s+/g, '');
    for (var key in obj) {
      var cleanKey = key.replace(/\s+/g, '');
      if (cleanKey === target) {
        return obj[key][0];
      }
    }
  }
  
  for (var i = 0; i < keywords.length; i++) {
    var target = keywords[i].replace(/\s+/g, '');
    for (var key in obj) {
      var cleanKey = key.replace(/\s+/g, '');
      
      if (target === "교회" && (cleanKey.indexOf("주소") > -1 || cleanKey.indexOf("위치") > -1)) {
        continue; 
      }
      
      if ((cleanKey.indexOf("동의") > -1 || cleanKey.indexOf("개인정보") > -1) && target.indexOf("동의") === -1 && target.indexOf("개인정보") === -1) {
        continue;
      }
      
      if (cleanKey.indexOf(target) > -1) {
        return obj[key][0];
      }
    }
  }
  return "";
}

function doGet(e) { return handleRequest(e); }
function doPost(e) { return handleRequest(e); }

function handleRequest(e) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return ContentService.createTextOutput(JSON.stringify({result: "error", message: "Busy"}));
  
  try {
    var output;
    if (e.postData) {
      var c = JSON.parse(e.postData.contents);
      if(c.action === 'uploadImage') output = handleImageUpload(c.data);
      else if(c.action === 'sendEmail') output = handleEmailSending(c.data);
      else output = processSheetAction(c.sheet, c.action, c.data);
    } else {
      var sheetNames = e.parameter.sheets ? e.parameter.sheets.split(',') : [e.parameter.sheet || 'Students'];
      var imageMap = {};

      var result = {};
      sheetNames.forEach(function(n) { result[n.trim()] = getSheetData(n.trim(), imageMap); });
      output = result;
    }
    return ContentService.createTextOutput(JSON.stringify(output)).setMimeType(ContentService.MimeType.JSON);
  } catch (err) { return ContentService.createTextOutput(JSON.stringify({result:"error", message:err.toString()})); }
  finally { lock.releaseLock(); }
}

function handleImageUpload(data) {
  try {
    var folderName = "IMAGE";
    var folders = DriveApp.getFoldersByName(folderName);
    var folder;
    
    if (folders.hasNext()) {
      folder = folders.next();
    } else {
      folder = DriveApp.createFolder(folderName);
    }
    
    var blob = Utilities.newBlob(Utilities.base64Decode(data.base64Data), 'image/jpeg', data.fileName);
    var file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    
    return {
      result: "success",
      url: "https://drive.google.com/thumbnail?sz=w1000&id=" + file.getId()
    };
  } catch (e) {
    return {
      result: "error",
      message: e.toString()
    };
  }
}

function handleEmailSending(data) {
  var recipients = data.recipients;
  if (!recipients || !Array.isArray(recipients)) return { result: "error", message: "No recipients" };
  
  var successCount = 0;
  var errorCount = 0;
  
  recipients.forEach(function(r) {
    try {
      var subject = data.subject ? data.subject.replace(/{{name}}/g, r.name) : "[미납 안내] " + r.name + "님, 수강료 미납 내역 안내드립니다.";
      var bodyText = data.body ? data.body.replace(/{{name}}/g, r.name).replace(/{{id}}/g, r.id || '') : 
                 "안녕하세요 " + r.name + "님 수퍼워십스쿨입니다. " +
                 r.course + " 강좌의 미납 잔액이 발생하여 안내드립니다. " +
                 "금액:" + Number(r.balance).toLocaleString() + "원 확인 후 납부 부탁드립니다. " +
                 "오늘도 활기찬 하루 되시길 바랍니다. 감사합니다.\\n\\n" +
                 "                                                          Super Worship School 올림";
      
      var options = {};
      if (data.isQRCode && r.id) {
        var qrUrl = "https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=" + encodeURIComponent(r.id);
        var htmlBody = bodyText.replace(/\\n/g, '<br>').replace(/\\\\n/g, '<br>') + 
                       "<br><br><b>[출결용 QR코드]</b><br>" +
                       "<img src='" + qrUrl + "' alt='QR Code' />";
        options.htmlBody = htmlBody;
      }
      
      MailApp.sendEmail(r.email, subject, bodyText, options);
      successCount++;
    } catch (e) {
      console.error("Email error for " + r.email + ": " + e.toString());
      errorCount++;
    }
  });
  
  return { result: "success", success: successCount, failed: errorCount };
}

function getDriveImageMap() {
  var map = {};
  try {
    var folders = DriveApp.getFoldersByName("IMAGE");
    if (folders.hasNext()) {
      var folder = folders.next();
      var files = folder.getFiles();
      while (files.hasNext()) {
        var file = files.next();
        if (file.getMimeType().indexOf('image/') === 0) {
          var fileName = file.getName().split('.')[0].replace(/\s+/g, '');
          var nameOnly = fileName.split('_')[0];
          var thumbUrl = "https://drive.google.com/thumbnail?sz=w1000&id=" + file.getId();
          map[fileName] = thumbUrl;
          map[nameOnly] = thumbUrl;
        }
      }
    }
  } catch (e) {}
  return map;
}

function getSheetData(name, imageMap) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) return [];
  var data = sheet.getDataRange().getValues();
  var headers = data.shift();
  
  var nameIndices = [];
  headers.forEach(function(h, i) {
    if (['성명', '이름', '학생명', 'name'].indexOf(String(h).toLowerCase().replace(/\s/g, '')) > -1) nameIndices.push(i);
  });

  return data.map(function(row) {
    var obj = {};
    headers.forEach(function(h, i) { obj[h] = row[i]; });
    if (name === 'Students' && nameIndices.length > 0) {
        var sName = String(row[nameIndices[0]]).trim().replace(/\s+/g, '');
        if (sName && imageMap && imageMap[sName]) obj['사진'] = imageMap[sName];
    }
    return obj;
  });
}

function processSheetAction(name, action, data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  
  if (action === 'create_sheet') {
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      if (data.headers && Array.isArray(data.headers)) {
        sheet.appendRow(data.headers);
      }
      return {result: "created"};
    }
    return {result: "exists"};
  }

  var sheet = ss.getSheetByName(name);
  
  if (action === 'overwrite') {
    if (sheet) { sheet.clear(); } 
    else { sheet = ss.insertSheet(name); }
    
    var headers = ["이름", "부서", "아이디", "PIN", "권한레벨", "상태", "이메일", "처음접속", "마지막접속아웃"];
    if (data.headers && Array.isArray(data.headers)) headers = data.headers;
    
    sheet.appendRow(headers);
    
    var rows = data.rows;
    if (rows && Array.isArray(rows) && rows.length > 0) {
        var values = rows.map(function(r) {
            return headers.map(function(h) { return r[h] || ""; });
        });
        sheet.getRange(2, 1, values.length, headers.length).setValues(values);
    }
    return {result: "success"};
  }

  if (!sheet) { sheet = ss.insertSheet(name); sheet.appendRow(Object.keys(data)); }
  
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function(h) { return String(h).trim(); });
  var idKey = Object.keys(data).find(function(k) { 
    return /ID|번호|코드|이메일|아이디/.test(k) && headers.indexOf(k) > -1; 
  }) || Object.keys(data)[0];
  
  var idVal = data[idKey];
  
  var rowIndex = -1;
  if (idVal) {
    var vals = sheet.getDataRange().getValues();
    var idIdx = headers.indexOf(idKey);
    if(idIdx > -1) {
      for(var i=1; i<vals.length; i++) { 
        if(String(vals[i][idIdx]) == String(idVal)) { rowIndex = i+1; break; } 
      }
    }
  }

  if (action === 'delete') {
    if(rowIndex > -1) {
      sheet.deleteRow(rowIndex);
      return {result: "deleted"};
    } else {
      return {result: "not_found"};
    }
  }

  var newHeaders = headers.slice();
  // User_Master 시트의 경우 예기치 않은 컬럼 추가 방지
  if (name !== 'User_Master') {
    Object.keys(data).forEach(function(k) { if(newHeaders.indexOf(k) < 0) newHeaders.push(k); });
  }
  
  if(newHeaders.length > headers.length) {
      sheet.getRange(1,1,1,newHeaders.length).setValues([newHeaders]);
      headers = newHeaders; 
  }
  
  if (rowIndex > -1) {
    var range = sheet.getRange(rowIndex, 1, 1, headers.length);
    var currentValues = range.getValues()[0];
    
    var mergedValues = headers.map(function(h, i) {
        return data.hasOwnProperty(h) ? data[h] : (currentValues[i] || "");
    });
    range.setValues([mergedValues]);
  } else {
    var rowData = headers.map(function(h) { return data[h] || ""; });
    sheet.appendRow(rowData);
  }
  
  return {result: "success"};
}
`;

const MANIFEST_OBJ = {
  "timeZone": "Asia/Seoul",
  "dependencies": {
    "enabledAdvancedServices": [],
    "libraries": []
  },
  "exceptionLogging": "STACKDRIVER",
  "oauthScopes": [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive",
    "https://www.googleapis.com/auth/script.external_request",
    "https://www.googleapis.com/auth/script.send_mail",
    "https://www.googleapis.com/auth/script.scriptapp"
  ],
  "runtimeVersion": "V8",
  "webapp": {
    "executeAs": "USER_DEPLOYING",
    "access": "ANYONE_ANONYMOUS"
  }
};

const MANIFEST_CODE = JSON.stringify(MANIFEST_OBJ, null, 2);

const Settings: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'fees' | 'system' | 'auth' | 'security' | 'approvals'>('fees');
  const [url, setUrl] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isManifestCopied, setIsManifestCopied] = useState(false);
  const [urlError, setUrlError] = useState('');
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [loading, setLoading] = useState(false);
  
  // Auto Logout State
  const [autoLogoutTime, setAutoLogoutTime] = useState('30'); // Default 30 mins

  // Fees State
  const [fees, setFees] = useState<any[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingFee, setEditingFee] = useState<any | null>(null);
  const [feeFormData, setFeeFormData] = useState({
    name: '', host: '', amount: '', category: '개인', startDate: new Date().toISOString().split('T')[0], endDate: '2025-12-31'
  });

  // Admin Codes State
  const [adminCodes, setAdminCodes] = useState<any[]>([]);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<any | null>(null);
  const [adminFormData, setAdminFormData] = useState({
    code: '', label: '', color: 'bg-indigo-600', sub: '', pin: ''
  });

  useEffect(() => {
    const currentUrl = sheetService.getUrl();
    if (currentUrl) setUrl(currentUrl);
    
    const storedLogoutTime = localStorage.getItem('EDU_PRO_AUTO_LOGOUT');
    if (storedLogoutTime) setAutoLogoutTime(storedLogoutTime);

    if (activeTab === 'fees') fetchFees();
    if (activeTab === 'approvals') fetchAdminCodes();
  }, [activeTab]);

  const handleAutoLogoutSave = (time: string) => {
    setAutoLogoutTime(time);
    localStorage.setItem('EDU_PRO_AUTO_LOGOUT', time);
    window.dispatchEvent(new Event('auto-logout-update'));
  };

  const handleUrlSave = () => {
    let cleanUrl = url.trim().replace(/^["']|["']$/g, '');
    if (cleanUrl.endsWith('/edit')) { cleanUrl = cleanUrl.replace('/edit', '/exec'); }
    if (!cleanUrl.startsWith('https://script.google.com/')) { setUrlError('올바른 Google Apps Script 웹 앱 URL 형식이 아닙니다.'); return; }
    
    localStorage.setItem('EDU_PRO_WEBAPP_URL', cleanUrl);
    setUrl(cleanUrl); 
    setUrlError(''); 
    setIsSaved(true);
    
    // Sync to backend persistently
    fetch('/api/set-gas-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: cleanUrl })
    }).catch(err => console.error('Failed to sync GAS URL to backend server:', err));

    // [중요] 페이지 새로고침(reload)을 제거하고, 이벤트를 통해 전역 상태 업데이트
    window.dispatchEvent(new Event('db-connection-update'));
    
    setTimeout(() => setIsSaved(false), 3000);
  };

  const handleTestConnection = async () => {
    if (!url) return;
    setTestStatus('testing');
    
    const cleanUrl = url.trim().replace(/^["']|["']$/g, '');
    if (cleanUrl.endsWith('/edit')) setUrl(cleanUrl.replace('/edit', '/exec'));
    
    const result = await sheetService.testConnection(cleanUrl);
    setTestStatus(result ? 'success' : 'error');
    
    if (result) { 
        // [중요] 테스트 성공 시 자동 저장 및 상태 업데이트
        localStorage.setItem('EDU_PRO_WEBAPP_URL', cleanUrl); 
        setUrl(cleanUrl);

        // Sync to backend persistently
        fetch('/api/set-gas-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: cleanUrl })
        }).catch(err => console.error('Failed to sync tested GAS URL to backend server:', err));

        window.dispatchEvent(new Event('db-connection-update'));
        setIsSaved(true);
        setTimeout(() => setIsSaved(false), 3000);
    }
  };

  const handleCopyCode = () => { navigator.clipboard.writeText(PURE_GAS_CODE); setIsCopied(true); setTimeout(() => setIsCopied(false), 2000); };
  const handleCopyManifest = () => { navigator.clipboard.writeText(MANIFEST_CODE); setIsManifestCopied(true); setTimeout(() => setIsManifestCopied(false), 2000); };

  const fetchFees = async (force = false) => {
    if (sheetService.isConnected()) {
      const data = await sheetService.fetchTable<any>('Fees', force);
      if (data) setFees(data);
    }
  };

  const fetchAdminCodes = async (force = false) => {
    if (sheetService.isConnected()) {
      const data = await sheetService.fetchTable<any>('AdminCodes', force);
      if (data) setAdminCodes(data);
    }
  };

  const handleAdminCodeSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetService.isConnected()) { alert("구글 시트와 연결해주세요."); return; }
    
    setLoading(true);
    try {
      const payload = {
        "코드": adminFormData.code || `ADM-${Date.now().toString().slice(-6)}`,
        "직책명": adminFormData.label,
        "색상": adminFormData.color,
        "설명": adminFormData.sub,
        "PIN": adminFormData.pin
      };
      
      if (editingAdmin) {
        await sheetService.sendAction('AdminCodes', 'update', payload);
      } else {
        await sheetService.sendAction('AdminCodes', 'add', payload);
      }
      await fetchAdminCodes(true);
      setIsAdminModalOpen(false);
    } catch (err) {
      console.error(err);
      alert("저장 실패");
    } finally {
      setLoading(false);
    }
  };

  const handleAdminCodeDelete = async (code: string) => {
    if (!confirm("정말 삭제하시겠습니까?")) return;
    setLoading(true);
    try {
      await sheetService.sendAction('AdminCodes', 'delete', { "코드": code });
      await fetchAdminCodes(true);
    } catch (err) {
      console.error(err);
      alert("삭제 실패");
    } finally {
      setLoading(false);
    }
  };

  const initAuthSheets = async () => {
    if (!sheetService.isConnected()) { alert("먼저 구글 시트와 연결해주세요."); return; }
    setLoading(true);
    try {
        const userMasterData = {
            "이름": "Master Admin",
            "부서": "본부",
            "아이디": "admin",
            "PIN": "1234",
            "권한레벨": "Admin",
            "상태": "활성",
            "이메일": ""
        };
        await sheetService.sendAction('User_Master', 'add', userMasterData);
        await sheetService.sendAction('Menu_Permissions', 'add', { "메뉴ID": "payments", "메뉴명": "수납관리", "접근가능아이디": "admin", "비고": "관리자 전용" });
        alert("인증 시트가 초기화되었습니다.");
    } catch (e) { console.error(e); alert("초기화 실패"); } finally { setLoading(false); }
  };

  const normalizeUserSheet = async () => {
    if (!confirm("주의: User_Master 시트를 새로운 구조[이름, 부서, 아이디, PIN, 권한레벨, 상태, 이메일, 처음접속, 마지막접속아웃]로 재정렬합니다.\n기존 데이터는 보존되나 컬럼이 변경됩니다.\n\n계속하시겠습니까?")) return;
    setLoading(true);
    try {
        const rawUsers = await sheetService.fetchTable<any>('User_Master', true);
        if (!rawUsers || rawUsers.length === 0) { alert("데이터를 가져올 수 없습니다."); setLoading(false); return; }

        const normalizedRows = rawUsers.map((u: any) => ({
            "이름": String(u['이름'] || u['성명'] || u.name || ""),
            "부서": String(u['부서'] || u.department || "본부"),
            "아이디": String(u['아이디'] || u['ID'] || u.id || "").trim(),
            "PIN": String(u['PIN'] || u['접속PIN'] || u['비밀번호'] || u.pin || "").trim(),
            "권한레벨": String(u['권한레벨'] || u.role || "User"),
            "상태": String(u['상태'] || u['계정상태'] || u.status || "활성"),
            "이메일": String(u['이메일'] || u.email || ""),
            "처음접속": String(u['처음접속'] || ""),
            "마지막접속아웃": String(u['마지막접속아웃'] || u['마지막접속'] || "")
        })).filter((u: any) => u["아이디"]);

        if (normalizedRows.length === 0) { alert("유효한 사용자 데이터가 없습니다."); setLoading(false); return; }
        await sheetService.sendAction('User_Master', 'overwrite', { 
            headers: ["이름", "부서", "아이디", "PIN", "권한레벨", "상태", "이메일", "처음접속", "마지막접속아웃"],
            rows: normalizedRows 
        });
        alert("사용자 DB 구조가 최적화되었습니다 (로그인 기록 컬럼 포함).");
    } catch (e) { console.error(e); alert("최적화 실패"); } finally { setLoading(false); }
  };

  const handleFeeSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const isEdit = !!editingFee;
    const feeId = isEdit ? editingFee!.id : `FEE-${Date.now().toString().slice(-4)}`;
    
    const newFee = {
        id: feeId,
        name: feeFormData.name,
        host: feeFormData.host,
        amount: Number(feeFormData.amount),
        category: feeFormData.category,
        startDate: feeFormData.startDate,
        endDate: feeFormData.endDate
    };

    if (isEdit) {
        setFees(prev => prev.map(f => f.id === feeId ? newFee : f));
    } else {
        setFees(prev => [...prev, newFee]);
    }

    if (sheetService.isConnected()) {
        const sheetData = {
            "항목ID": feeId, "수강명칭": feeFormData.name, "주최": feeFormData.host,
            "기본수강료": Number(feeFormData.amount), "카테고리": feeFormData.category,
            "시작날짜": feeFormData.startDate, "종료날짜": feeFormData.endDate
        };
        sheetService.sendAction('Fees', isEdit ? 'update' : 'add', sheetData).catch(e => console.error(e));
    }
    setIsModalOpen(false);
  };

  const handleInitializeSheets = async () => {
    if (!window.confirm('필요한 모든 구글 시트(출석, 과제, 성적, 교재 등)를 초기화하시겠습니까?')) return;
    
    setLoading(true);
    try {
      const sheets = ['Students', 'Registrations', 'Classes', 'Fees', 'Payments', 'Materials'];
      for (const sheet of sheets) {
        await sheetService.sendAction(sheet, 'create_sheet', {});
      }
      alert('모든 시트 초기화가 완료되었습니다.');
    } catch (error) {
      alert('시트 초기화 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 pb-20">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3">
            <SettingsIcon className="text-blue-600 w-10 h-10" />
            시스템 설정
          </h1>
          <p className="text-slate-500 font-medium">데이터베이스 연동 및 시스템 환경을 관리합니다.</p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={handleInitializeSheets}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 text-slate-600 rounded-2xl text-sm font-bold hover:bg-slate-200 transition-all active:scale-95"
          >
            <Wrench size={18} />
            전체 시트 초기화
          </button>
          <button 
            onClick={() => window.location.reload()}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 text-slate-600 rounded-2xl text-sm font-bold hover:bg-slate-50 transition-all active:scale-95"
          >
            <RefreshCw size={18} />
            새로고침
          </button>
        </div>
      </div>

      <div className="flex justify-center">
        <div className="bg-white p-1.5 rounded-[1.5rem] border border-slate-200 shadow-sm flex items-center gap-1 flex-wrap justify-center">
          <button onClick={() => setActiveTab('fees')} className={`flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold transition-all ${activeTab === 'fees' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-500 hover:bg-slate-50'}`}><Coins size={18} />수강료 정책</button>
          <button onClick={() => setActiveTab('approvals')} className={`flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold transition-all ${activeTab === 'approvals' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-500 hover:bg-slate-50'}`}><CheckCircle2 size={18} />지출 승인 권한자</button>
          <button onClick={() => setActiveTab('auth')} className={`flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold transition-all ${activeTab === 'auth' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-500 hover:bg-slate-50'}`}><ShieldCheck size={18} />권한 관리</button>
          <button onClick={() => setActiveTab('security')} className={`flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold transition-all ${activeTab === 'security' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-500 hover:bg-slate-50'}`}><Lock size={18} />보안 설정</button>
          <button onClick={() => setActiveTab('system')} className={`flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold transition-all ${activeTab === 'system' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-500 hover:bg-slate-50'}`}><SettingsIcon size={18} />시스템 설정</button>
        </div>
      </div>

      {/* ... (Fees Tab Content - Unchanged) ... */}
      {activeTab === 'fees' && (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <h1 className="text-2xl font-bold text-slate-800">수강료 정책 목록</h1>
                <button onClick={() => { setEditingFee(null); setFeeFormData({name: '', host: '', amount: '', category: '개인', startDate: new Date().toISOString().split('T')[0], endDate: '2025-12-31'}); setIsModalOpen(true); }} className="w-full sm:w-auto flex items-center justify-center gap-2 bg-slate-900 text-white px-6 py-2.5 rounded-xl text-sm font-bold shadow-lg shrink-0"><Plus size={18} /> 추가</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {fees.map((fee:any, index: number) => (
                    <div key={fee['항목ID'] || fee.id || `fee-${index}`} className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm relative group">
                        <button onClick={() => { setEditingFee(fee); setFeeFormData({ name: fee['수강명칭'] || fee.name, host: fee['주최'] || fee.host || '', amount: fee['기본수강료'] || fee.amount, category: fee['카테고리'] || fee.category || '개인', startDate: fee['시작날짜'] || fee.startDate || new Date().toISOString().split('T')[0], endDate: fee['종료날짜'] || fee.endDate || '2025-12-31' }); setIsModalOpen(true); }} className="absolute top-4 right-4 p-2 bg-blue-50 text-blue-600 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"><Edit3 size={16} /></button>
                        <h3 className="font-bold text-lg mb-1">{fee['수강명칭'] || fee.name}</h3>
                        <div className="flex gap-1 mb-2">
                            <span className="text-xs bg-slate-100 px-2 py-1 rounded font-bold text-slate-500">{fee['카테고리'] || fee.category}</span>
                            <span className="text-xs bg-slate-50 px-2 py-1 rounded font-bold text-slate-400">{fee['주최'] || fee.host || '-'}</span>
                        </div>
                        <p className="mt-4 text-2xl font-black text-slate-800">{(fee['기본수강료'] || fee.amount || 0).toLocaleString()}원</p>
                        <p className="text-[10px] text-slate-400 mt-2 font-mono">{fee['시작날짜'] || fee.startDate} ~ {fee['종료날짜'] || fee.endDate}</p>
                    </div>
                ))}
            </div>
        </div>
      )}

      {/* Admin Codes Tab Content */}
      {activeTab === 'approvals' && (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <h1 className="text-2xl font-bold text-slate-800">지출 승인 권한자 목록</h1>
                <button onClick={() => { setEditingAdmin(null); setAdminFormData({code: '', label: '', color: 'bg-indigo-600', sub: '', pin: ''}); setIsAdminModalOpen(true); }} className="w-full sm:w-auto flex items-center justify-center gap-2 bg-slate-900 text-white px-6 py-2.5 rounded-xl text-sm font-bold shadow-lg shrink-0"><Plus size={18} /> 추가</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {adminCodes.map((admin:any, index: number) => (
                    <div key={admin['코드'] || admin.code || `admin-${index}`} className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm relative group">
                        <div className="absolute top-4 right-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => { setEditingAdmin(admin); setAdminFormData({ code: admin['코드'] || admin.code, label: admin['직책명'] || admin.label, color: admin['색상'] || admin.color || 'bg-indigo-600', sub: admin['설명'] || admin.sub || '', pin: admin['PIN'] || admin.pin || '' }); setIsAdminModalOpen(true); }} className="p-2 bg-blue-50 text-blue-600 rounded-lg"><Edit3 size={16} /></button>
                            <button onClick={() => handleAdminCodeDelete(admin['코드'] || admin.code)} className="p-2 bg-rose-50 text-rose-600 rounded-lg"><Trash2 size={16} /></button>
                        </div>
                        <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-white mb-4 ${admin['색상'] || admin.color || 'bg-slate-600'}`}>
                            <ShieldCheck size={24} />
                        </div>
                        <h3 className="font-bold text-lg mb-1">{admin['직책명'] || admin.label}</h3>
                        <p className="text-sm text-slate-500 mb-4">{admin['설명'] || admin.sub}</p>
                        <div className="bg-slate-50 p-3 rounded-xl">
                            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mb-1">승인 PIN 번호</p>
                            <p className="font-mono font-bold text-slate-700 tracking-widest">{admin['PIN'] || admin.pin}</p>
                        </div>
                    </div>
                ))}
            </div>
        </div>
      )}

      {/* ... (Auth Tab Content - Unchanged) ... */}
      {activeTab === 'auth' && (
        <div className="space-y-6">
            <div className="bg-indigo-50 border border-indigo-100 rounded-[2rem] p-8 shadow-sm">
                <div className="flex items-start gap-4">
                    <div className="bg-white p-3 rounded-2xl shadow-sm text-indigo-600"><Lock size={32} /></div>
                    <div>
                        <h2 className="text-xl font-bold text-indigo-900">권한 관리 초기화</h2>
                        <p className="text-indigo-700 text-sm mt-2 leading-relaxed">
                            Google Sheet에 <strong>User_Master</strong>(사용자)와 <strong>Menu_Permissions</strong>(메뉴권한) 시트를 자동으로 생성합니다.<br/>
                            초기 관리자 계정: <strong>admin / 1234</strong>
                        </p>
                        <button onClick={initAuthSheets} disabled={loading} className="mt-6 bg-indigo-600 text-white px-6 py-3 rounded-xl font-bold shadow-lg hover:bg-indigo-700 transition-all flex items-center gap-2 active:scale-95 disabled:opacity-50">
                            {loading ? <Loader2 className="animate-spin" size={18}/> : <Database size={18}/>}
                            인증 시트 생성 및 초기화
                        </button>
                    </div>
                </div>
            </div>

            <div className="bg-amber-50 border border-amber-100 rounded-[2rem] p-8 shadow-sm">
                <div className="flex items-start gap-4">
                    <div className="bg-white p-3 rounded-2xl shadow-sm text-amber-600"><Wrench size={32} /></div>
                    <div>
                        <h2 className="text-xl font-bold text-amber-900">데이터베이스 구조 최적화</h2>
                        <p className="text-amber-800 text-sm mt-2 leading-relaxed">
                            사용자 데이터 구조를 <strong>[이름, 부서, 아이디, PIN, 권한레벨, 상태, 이메일]</strong>로 재정렬하고 갱신합니다.<br/>
                            로그인에 문제가 있거나, '이메일' 컬럼이 보이지 않을 때 실행하세요.
                        </p>
                        <button onClick={normalizeUserSheet} disabled={loading} className="mt-6 bg-amber-500 text-white px-6 py-3 rounded-xl font-bold shadow-lg hover:bg-amber-600 transition-all flex items-center gap-2 active:scale-95 disabled:opacity-50">
                            {loading ? <Loader2 className="animate-spin" size={18}/> : <RefreshCw size={18}/>}
                            사용자 DB 구조 최적화 (이메일 추가)
                        </button>
                    </div>
                </div>
            </div>
        </div>
      )}

      {activeTab === 'security' && (
        <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl">
                <div className="flex items-center gap-4 mb-8">
                    <div className="bg-rose-100 p-4 rounded-[1.5rem] text-rose-600">
                        <Lock size={32} />
                    </div>
                    <div>
                        <h2 className="text-2xl font-black text-slate-800">자동 로그아웃 설정</h2>
                        <p className="text-sm text-slate-500 font-medium">보안을 위해 장시간 활동이 없을 경우 자동으로 세션을 종료합니다.</p>
                    </div>
                </div>
                
                <div className="space-y-6">
                    <div>
                        <label className="block text-sm font-bold text-slate-700 mb-4 ml-1">로그아웃 대기 시간 선택</label>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                            {[
                                { label: '10분', value: '10' },
                                { label: '30분', value: '30' },
                                { label: '1시간', value: '60' },
                                { label: '1.5시간', value: '90' },
                                { label: '2시간', value: '120' }
                            ].map((item) => (
                                <button
                                    key={item.value}
                                    onClick={() => handleAutoLogoutSave(item.value)}
                                    className={`py-4 rounded-2xl text-sm font-black transition-all border-2 ${
                                        autoLogoutTime === item.value 
                                            ? 'bg-blue-600 border-blue-600 text-white shadow-lg shadow-blue-200 scale-105' 
                                            : 'bg-slate-50 border-slate-100 text-slate-500 hover:border-slate-200 hover:bg-white'
                                    }`}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="bg-slate-50 p-6 rounded-[1.5rem] border border-slate-100">
                        <div className="flex items-start gap-3">
                            <AlertCircle className="text-blue-500 shrink-0 mt-0.5" size={18} />
                            <p className="text-xs text-slate-600 leading-relaxed font-medium">
                                설정된 시간 동안 마우스 이동, 키보드 입력 등 활동이 감지되지 않으면 시스템에서 자동으로 로그아웃 처리됩니다. 
                                <br/><br/>
                                <span className="text-blue-600 font-bold">※ 현재 설정: {
                                    [
                                        { label: '10분', value: '10' },
                                        { label: '30분', value: '30' },
                                        { label: '1시간', value: '60' },
                                        { label: '1.5시간', value: '90' },
                                        { label: '2시간', value: '120' }
                                    ].find(i => i.value === autoLogoutTime)?.label || '30분'
                                }</span>
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
      )}

      {activeTab === 'system' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
            <div className="space-y-6">
                <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm">
                    <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2"><LinkIcon size={20} className="text-blue-500" /> Web App URL 연결</h2>
                    
                    <div className="mb-4 bg-indigo-50 p-3 rounded-xl border border-indigo-100 text-[11px] text-indigo-700 leading-relaxed font-bold">
                        <AlertCircle size={14} className="inline mr-1 mb-0.5" />
                        공유 후에도 연결을 유지하려면 소스 코드(sheetService.ts) 내 <strong>DEFAULT_WEBAPP_URL</strong> 변수에 URL을 직접 입력하세요.
                    </div>

                    <div className="relative">
                        <input type="text" placeholder="https://script.google.com/..." className="w-full pl-4 pr-12 py-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-blue-500" value={url} onChange={(e) => setUrl(e.target.value)} />
                    </div>
                    {urlError && <div className="flex items-center gap-2 text-rose-500 text-xs font-bold px-2 mt-2"><AlertCircle size={14} />{urlError}</div>}
                    <div className="flex gap-3 mt-4">
                        <button onClick={handleTestConnection} className={`flex-1 py-4 rounded-xl font-bold flex items-center justify-center gap-2 transition-all ${testStatus === 'success' ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-600'}`}>{testStatus === 'testing' ? <Loader2 className="animate-spin" size={18}/> : <Activity size={18}/>} 연결 테스트</button>
                        <button onClick={handleUrlSave} className="flex-1 py-4 bg-blue-600 text-white rounded-xl font-bold shadow-lg hover:bg-blue-700 transition-all">{isSaved ? '저장 완료' : '설정 저장'}</button>
                    </div>
                </div>
                
                <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-4"><Code size={18} className="text-indigo-500"/> GAS Code & Manifest</h3>
                    <div className="bg-rose-50 p-4 rounded-xl border border-rose-100 mb-4 animate-pulse">
                        <div className="flex items-start gap-2">
                            <AlertTriangle className="text-rose-500 shrink-0 mt-0.5" size={18} />
                            <div>
                                <h4 className="text-xs font-black text-rose-700 uppercase tracking-wide mb-1">필수 설정 안내</h4>
                                <p className="text-[11px] text-rose-600 font-bold leading-relaxed">
                                    사용자 DB 구조(이메일 추가) 반영을 위해 아래 코드를 <strong>반드시 업데이트</strong>하세요.
                                </p>
                            </div>
                        </div>
                    </div>
                    <div className="space-y-4">
                        <div className="flex justify-between items-center p-4 bg-slate-50 rounded-xl">
                            <div>
                                <span className="block text-xs font-bold text-slate-500 uppercase tracking-widest">Server Script (Code.gs)</span>
                                <span className="text-[10px] text-slate-400">구글 폼 연동, 시트 자동 생성 및 최적화 (v16.3)</span>
                            </div>
                            <button onClick={handleCopyCode} className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-600 hover:bg-slate-100">{isCopied ? '복사됨' : '복사'}</button>
                        </div>
                        <div className="flex flex-col gap-2 p-4 bg-slate-50 rounded-xl border border-slate-200">
                            <div className="flex justify-between items-center"><div><span className="block text-xs font-bold text-slate-800 uppercase tracking-widest">Manifest (appsscript.json)</span><span className="text-[10px] text-rose-500 font-bold">※ 필수: 트리거 권한 오류 시 반드시 업데이트하세요.</span></div><button onClick={handleCopyManifest} className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-600 hover:bg-slate-100">{isManifestCopied ? '복사됨' : '복사'}</button></div>
                        </div>
                    </div>
                </div>
            </div>
            <div className="bg-slate-900 rounded-[2rem] shadow-2xl p-6 overflow-hidden flex flex-col h-[500px]">
                <div className="flex justify-between items-center mb-4"><span className="text-white font-bold flex items-center gap-2"><Code size={18}/> Code Preview</span></div>
                <pre className="flex-1 overflow-auto custom-scrollbar text-[10px] font-mono text-blue-300 leading-relaxed whitespace-pre-wrap">{PURE_GAS_CODE}</pre>
            </div>
        </div>
      )}

      {/* Fee Modal (Same as before) */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl p-8">
            <h2 className="text-xl font-bold mb-6 text-slate-800">{editingFee ? '수강료 정책 수정' : '수강료 정책 등록'}</h2>
            <form onSubmit={handleFeeSave} className="space-y-4">
                {/* ... fields ... */}
                <div><label className="block text-xs font-bold text-slate-500 mb-1 ml-1">수강명칭 (강좌명)</label><input required className="w-full p-3 bg-slate-50 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all" value={feeFormData.name} onChange={e => setFeeFormData({...feeFormData, name: e.target.value})} /></div>
                <div className="grid grid-cols-2 gap-4"><div><label className="block text-xs font-bold text-slate-500 mb-1 ml-1">주최</label><input type="text" className="w-full p-3 bg-slate-50 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all" value={feeFormData.host} onChange={e => setFeeFormData({...feeFormData, host: e.target.value})} /></div><div><label className="block text-xs font-bold text-slate-500 mb-1 ml-1">구분</label><select className="w-full p-3 bg-slate-50 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all cursor-pointer" value={feeFormData.category} onChange={e => setFeeFormData({...feeFormData, category: e.target.value})}><option value="개인">👤 개인</option><option value="단체">👥 단체</option></select></div></div>
                <div><label className="block text-xs font-bold text-slate-500 mb-1 ml-1">기본수강료</label><div className="relative"><input required className="w-full p-3 bg-slate-50 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all" type="number" value={feeFormData.amount} onChange={e => setFeeFormData({...feeFormData, amount: e.target.value})} /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">원</span></div></div>
                <div className="grid grid-cols-2 gap-4"><div><label className="block text-xs font-bold text-slate-500 mb-1 ml-1">시작일</label><input type="date" className="w-full p-3 bg-slate-50 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all" value={feeFormData.startDate} onChange={e => setFeeFormData({...feeFormData, startDate: e.target.value})} /></div><div><label className="block text-xs font-bold text-slate-500 mb-1 ml-1">종료일</label><input type="date" className="w-full p-3 bg-slate-50 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all" value={feeFormData.endDate} onChange={e => setFeeFormData({...feeFormData, endDate: e.target.value})} /></div></div>
                <div className="flex gap-3 pt-4"><button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold transition-colors">취소</button><button type="submit" className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-lg transition-all active:scale-95">저장하기</button></div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Code Modal */}
      {isAdminModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl p-8">
            <h2 className="text-xl font-bold mb-6 text-slate-800">{editingAdmin ? '지출 승인 권한자 수정' : '지출 승인 권한자 등록'}</h2>
            <form onSubmit={handleAdminCodeSave} className="space-y-4">
                <div><label className="block text-xs font-bold text-slate-500 mb-1 ml-1">직책명</label><input required className="w-full p-3 bg-slate-50 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all" value={adminFormData.label} onChange={e => setAdminFormData({...adminFormData, label: e.target.value})} placeholder="예: 총괄 원장" /></div>
                <div><label className="block text-xs font-bold text-slate-500 mb-1 ml-1">설명</label><input className="w-full p-3 bg-slate-50 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all" value={adminFormData.sub} onChange={e => setAdminFormData({...adminFormData, sub: e.target.value})} placeholder="예: 최종 승인권자" /></div>
                <div><label className="block text-xs font-bold text-slate-500 mb-1 ml-1">PIN 번호 (숫자 4~8자리)</label><input required type="password" pattern="[0-9]{4,8}" className="w-full p-3 bg-slate-50 rounded-xl font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all tracking-widest font-mono" value={adminFormData.pin} onChange={e => setAdminFormData({...adminFormData, pin: e.target.value})} placeholder="****" /></div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-2 ml-1">아이콘 색상</label>
                  <div className="flex gap-2">
                    {['bg-indigo-600', 'bg-blue-600', 'bg-emerald-600', 'bg-amber-600', 'bg-rose-600', 'bg-violet-600', 'bg-slate-600'].map(color => (
                      <button type="button" key={color} onClick={() => setAdminFormData({...adminFormData, color})} className={`w-8 h-8 rounded-full ${color} ${adminFormData.color === color ? 'ring-4 ring-offset-2 ring-blue-500' : ''}`} />
                    ))}
                  </div>
                </div>
                <div className="flex gap-3 pt-4"><button type="button" onClick={() => setIsAdminModalOpen(false)} className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold transition-colors">취소</button><button type="submit" className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-lg transition-all active:scale-95">저장하기</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
