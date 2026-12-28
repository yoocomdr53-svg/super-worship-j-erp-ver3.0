const STORAGE_PREFIX = 'EDU_PRO_CACHE_';
const CACHE_TTL = 1000 * 60; // 1분 캐시 (외부 수정 시 빠른 반영을 위함)

// 시트 주소와 비밀 열쇠는 서버(/api/sheet)에만 있습니다. 화면은 로그인할 때 받은 출입증으로만 시트를 씁니다.
const TOKEN_KEY = 'EDUPRO_TOKEN';
const BOARD_KEY = 'EDUPRO_TOKEN_BOARD';
try { localStorage.removeItem('EDU_PRO_WEBAPP_URL'); } catch (e) {} // 예전에 저장된 시트 주소 정리

/** 따로 띄워 두는 현황판 창은 본 화면이 로그아웃되어도 계속 보이도록 자기 창에만 출입증을 보관 */
const isBoardWindow = () => /^#\/(status-board|attendance-board|photo-capture-window)/.test(window.location.hash);

export const getToken = (): string => {
  try {
    const main = localStorage.getItem(TOKEN_KEY) || '';
    if (!isBoardWindow()) return main;
    const own = sessionStorage.getItem(BOARD_KEY) || '';
    if (!own && main) sessionStorage.setItem(BOARD_KEY, main);
    return own || main;
  } catch (e) { return ''; }
};
export const setToken = (token: string) => {
  try {
    if (isBoardWindow()) sessionStorage.setItem(BOARD_KEY, token);
    if (!isBoardWindow() || localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, token);
  } catch (e) {}
};
export const clearToken = () => {
  try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
};
const expireSession = (token: string) => {
  try {
    if (getToken() !== token) return; // 그사이 다시 로그인함
    if (isBoardWindow()) sessionStorage.removeItem(BOARD_KEY);
    if (localStorage.getItem(TOKEN_KEY) === token) localStorage.removeItem(TOKEN_KEY);
  } catch (e) {}
  window.dispatchEvent(new Event('session-expired'));
};

const post = (path: string, body: unknown, token: string, signal?: AbortSignal, keepalive = false) => fetch(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
  signal,
  keepalive,
});

let renewing: Promise<string> | null = null;
/** 출입증 갱신: 계정이 아직 활성인지 서버가 확인. 빈 문자열 = 다시 로그인 필요 */
const renew = (token: string): Promise<string> => {
  if (!renewing) {
    renewing = (async () => {
      const now = getToken();
      if (now && now !== token) return now; // 다른 창에서 이미 갱신함
      const res = await post('/api/session', { op: 'renew' }, token);
      if (res.status === 401) return '';
      if (!res.ok) throw new Error(`Server Error ${res.status}`);
      const next = (await res.json()).token as string;
      if (getToken() === token) setToken(next);
      return next;
    })().finally(() => { renewing = null; });
  }
  return renewing;
};

/** 로그인이 필요한 서버 요청. 출입증 시간이 지났으면 갱신한 뒤 한 번 더 보냄 */
export const authFetch = async (path: string, body: unknown, signal?: AbortSignal, keepalive = false): Promise<Response> => {
  const token = getToken();
  const res = await post(path, body, token, signal, keepalive);
  if (res.status !== 401 || !token) return res;
  const next = await renew(token);
  if (!next) { expireSession(token); return res; }
  return post(path, body, next, signal);
};

/** 로그인 / 직원 가입 신청 */
export const callSession = async (body: Record<string, unknown>): Promise<any> => {
  const res = await post('/api/session', body, '');
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, ...data };
};

/** 사진이 크면 서버로 보낼 수 있는 크기로 줄임 */
const MAX_UPLOAD = 3_800_000;
const shrinkImage = (dataUrl: string): Promise<string> => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const c = canvas.getContext('2d');
    if (!c) return reject(new Error('사진을 줄이지 못했습니다.'));
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    resolve(canvas.toDataURL('image/jpeg', 0.85));
  };
  img.onerror = () => reject(new Error('사진 파일을 읽지 못했습니다.'));
  img.src = dataUrl;
});

const fetchCache: Record<string, { data: any, timestamp: number }> = {};
const pendingRequests: Record<string, Promise<any>> = {};

const getFromStorage = (key: string) => {
  try {
    const item = localStorage.getItem(STORAGE_PREFIX + key);
    if (!item) return null;
    const parsed = JSON.parse(item);
    if (Date.now() - parsed.timestamp < CACHE_TTL) {
      return parsed.data;
    }
    localStorage.removeItem(STORAGE_PREFIX + key);
    return null;
  } catch (e) {
    return null;
  }
};

const saveToStorage = (key: string, data: any) => {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify({
      data,
      timestamp: Date.now()
    }));
  } catch (e) {
    try {
        Object.keys(localStorage).forEach(k => {
            if (k.startsWith(STORAGE_PREFIX)) localStorage.removeItem(k);
        });
        localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify({
            data,
            timestamp: Date.now()
        }));
    } catch(retryError) {}
  }
};

const clearCache = (tableName?: string) => {
  if (tableName) {
    delete fetchCache[tableName];
    localStorage.removeItem(STORAGE_PREFIX + tableName);
  } else {
    Object.keys(fetchCache).forEach(key => delete fetchCache[key]);
    Object.keys(localStorage).forEach(key => {
        if (key.startsWith(STORAGE_PREFIX)) localStorage.removeItem(key);
    });
  }
};

const getCachedTable = (tableName: string) => {
    if (fetchCache[tableName] && (Date.now() - fetchCache[tableName].timestamp < CACHE_TTL)) {
        return fetchCache[tableName].data;
    }
    const fromStorage = getFromStorage(tableName);
    if (fromStorage) {
        fetchCache[tableName] = { data: fromStorage, timestamp: Date.now() };
        return fromStorage;
    }
    return null;
};

async function readSheets(sheets: string[], retries = 2, backoff = 500): Promise<any> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 58000);
  try {
    const res = await authFetch('/api/sheet', { sheets }, controller.signal);
    if (res.status === 401 || res.status === 403) throw Object.assign(new Error('AuthError'), { final: true });
    if (!res.ok) throw new Error(`Server Error ${res.status}`);
    return await res.json();
  } catch (err: any) {
    if (retries <= 0 || err.final) throw err;
    await new Promise(resolve => setTimeout(resolve, backoff));
    return readSheets(sheets, retries - 1, backoff * 1.5);
  } finally {
    clearTimeout(timeoutId);
  }
}

export const sheetService = {
  clearLocalData() {
    clearCache();
  },

  async fetchMultiple(tableNames: string[], forceRefresh: boolean | string[] = false): Promise<Record<string, any[]> | null> {
    const result: Record<string, any[]> = {};
    const missingTables: string[] = [];

    tableNames.forEach(table => {
        const cached = getCachedTable(table);
        // Determine if we should force refresh this specific table
        const shouldForce = Array.isArray(forceRefresh) 
            ? forceRefresh.includes(table) 
            : forceRefresh === true;

        if (!shouldForce && cached) {
            result[table] = cached;
        } else {
            missingTables.push(table);
        }
    });

    if (missingTables.length === 0) return result;

    const cacheKey = missingTables.sort().join(',');
    
    if (pendingRequests[cacheKey]) {
        try {
            const fetchedData = await pendingRequests[cacheKey];
            return { ...result, ...fetchedData };
        } catch (e) {
            return result;
        }
    }

    const fetchPromise = (async () => {
      try {
        const data = await readSheets(cacheKey.split(','));
        const owner = getToken();
        if (data && owner) {
            Object.keys(data).forEach(key => {
              fetchCache[key] = { data: data[key], timestamp: Date.now() };
              saveToStorage(key, data[key]);
            });
        }
        return data;
      } finally {
        delete pendingRequests[cacheKey];
      }
    })();

    pendingRequests[cacheKey] = fetchPromise;
    
    try {
        const newTablesData = await fetchPromise;
        return newTablesData ? { ...result, ...newTablesData } : result;
    } catch (e) {
        throw e;
    }
  },

  async fetchTable<T>(tableName: string, forceRefresh: boolean | string[] = false): Promise<T[] | null> {
    try {
        const result = await this.fetchMultiple([tableName], forceRefresh);
        return result ? (result[tableName] as T[]) : null;
    } catch (e) {
        console.error("fetchTable error:", e);
        return null;
    }
  },

  async sendAction(tableName: string, action: 'add' | 'update' | 'delete' | 'overwrite' | 'create_sheet' | 'sendEmail', data: any): Promise<boolean> {
    try {
      clearCache(tableName);
      const response = await authFetch('/api/sheet', action === 'sendEmail' ? { action, data } : { sheet: tableName, action: action === 'add' ? 'create' : action, data });
      const result = await response.json();
      if (!response.ok || result?.result === 'error' || result?.success === false || result?.error) {
          console.error(`Server error during ${action}:`, result?.message || result?.error);
          return false;
      }
      return true;
    } catch (error) {
      console.error(`Error sending ${action}:`, error);
      return false;
    }
  },

  /** 미납 안내 메일 발송 */
  async sendEmails(recipients: any[]): Promise<any> {
    const response = await authFetch('/api/sheet', { action: 'sendEmail', data: { recipients } });
    return response.json();
  },

  async uploadImage(id: string, fileName: string, base64Data: string, type: 'student' | 'expenditure' | 'payment' = 'student'): Promise<{ success: boolean, url?: string, message?: string }> {
    try {
      if (base64Data.length > MAX_UPLOAD) {
          if (!/^data:image\//.test(base64Data)) return { success: false, message: "파일이 너무 큽니다. 2.8MB보다 작은 파일로 올려 주세요." };
          base64Data = await shrinkImage(base64Data);
          fileName = fileName.replace(/\.\w+$/, '') + '.jpg';
      }
      let safeFileName = fileName.replace(/[\\/:*?"<>|]/g, "_");
      
      let cleanBase64 = base64Data;
      if (base64Data.includes(',')) {
          cleanBase64 = base64Data.split(',')[1];
      }

      // Determine mimeType if needed (standard is image/jpeg for photos)
      let mimeType = 'image/jpeg';
      if (fileName.toLowerCase().endsWith('.png')) {
          mimeType = 'image/png';
      } else if (fileName.toLowerCase().endsWith('.pdf')) {
          mimeType = 'application/pdf';
      }

      // Retry logic for upload
      let lastError: any;
      for (let i = 0; i < 3; i++) {
        try {
            const response = await authFetch('/api/sheet', {
                action: 'uploadImage',
                data: {
                      fileName: safeFileName,
                      base64Data: cleanBase64,
                      base64: cleanBase64,
                      filename: safeFileName,
                      mimeType: mimeType,
                      id: id, 
                      type: type 
                  }
            });

            if (!response.ok) {
                throw new Error(`HTTP Error ${response.status}`);
            }
            
            const result = await response.json();
            
            // Simpler script returns { success: true, url: "..." }
            // Integrated script returns { result: 'success', url: "..." }
            if (result && (result.result === 'success' || result.success === true)) {
                // [Optimization] Only clear cache for the affected table
                if (type === 'student') clearCache('Students');
                else if (type === 'payment') clearCache('Payments'); 
                else if (type === 'expenditure') clearCache('Expenditures');
                else clearCache(); 
                return { success: true, url: result.url };
            } else {
                throw new Error(result?.message || result?.error || "Server returned error");
            }
        } catch (e) {
            console.warn(`Upload attempt ${i + 1} failed:`, e);
            lastError = e;
            await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1))); // Backoff
        }
      }
      
      return { success: false, message: lastError?.message || "Upload failed after retries" };

    } catch (error: any) {
      return { success: false, message: error.message || String(error) };
    }
  },

  /** 서버를 거쳐 시트를 읽을 수 있는지 확인 */
  async testConnection(): Promise<boolean> {
    try {
      const data = await readSheets(['Classes'], 0);
      return Array.isArray(data?.Classes);
    } catch (e) {
      return false;
    }
  },

  isConnected(): boolean {
    return !!getToken();
  }
};
