
const URL_KEY = 'EDU_PRO_WEBAPP_URL';
const STORAGE_PREFIX = 'EDU_PRO_CACHE_';
const CACHE_TTL = 1000 * 60; // 1분 캐시 (외부 수정 시 빠른 반영을 위함)

// [소스 코드 고정 주소]
// 아래 따옴표 안에 배포된 URL이 정확히 들어있는지 확인하세요.
// 예: "https://script.google.com/macros/s/AKfycbx.../exec"
const DEFAULT_WEBAPP_URL: string = ((import.meta as any).env?.VITE_GAS_URL || "") || "https://script.google.com/macros/s/AKfycbym7e2ne4n1cBLlf5kM4SozWqa689pU1Vq6eQBfcGQV_xkwhlpQE4v_kfOFHjdF-pWm/exec"; 

const cleanUrlString = (url: string | null): string => {
  if (!url) return "";
  let cleaned = url.trim().replace(/^["']|["']$/g, '');
  if (cleaned.endsWith('/edit')) {
      cleaned = cleaned.replace('/edit', '/exec');
  }
  return cleaned;
};

let serverFetchedUrl: string | null = null;
try {
  fetch('/api/get-gas-url')
    .then(r => r.json())
    .then(d => {
      if (d && d.url) {
        serverFetchedUrl = d.url;
        console.log('[SheetService] Synced GAS Webapp URL from server:', serverFetchedUrl);
      }
    })
    .catch(e => console.warn('[SheetService] Synced GAS url fetch failed, using defaults', e));
} catch (e) {}

const getWebAppUrl = () => {
    try {
        const localUrl = localStorage.getItem(URL_KEY);
        // 저장된 URL이 없거나, 기본 주소와 다른 예전 기본 주소라면 무시하고 새 기본주소 사용 유도
        if (localUrl && localUrl.startsWith('http') && localUrl.length > 30) {
            return cleanUrlString(localUrl);
        }
    } catch (e) {}
    
    if (serverFetchedUrl && serverFetchedUrl.startsWith('http')) {
        return cleanUrlString(serverFetchedUrl);
    }
    
    return cleanUrlString(DEFAULT_WEBAPP_URL);
};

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

async function fetchWithRetry(url: string, options: RequestInit = {}, retries = 2, backoff = 500): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000); // 20s timeout
  
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timeoutId);
    
    if (!response.ok) {
        if (response.status === 429 || response.status >= 500) {
             throw new Error(`Server Error ${response.status}`);
        }
        return response; 
    }
    return response;
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (retries <= 0) throw err;
    if (err.name === 'AbortError') {
        console.warn('Request timeout, retrying...', retries, 'left');
    }
    
    await new Promise(resolve => setTimeout(resolve, backoff));
    return fetchWithRetry(url, options, retries - 1, backoff * 1.5);
  }
}

export const sheetService = {
  getUrl(): string {
    return getWebAppUrl();
  },

  getSystemDefaultUrl(): string {
    return cleanUrlString(DEFAULT_WEBAPP_URL);
  },

  async fetchMultiple(tableNames: string[], forceRefresh: boolean | string[] = false): Promise<Record<string, any[]> | null> {
    const url = getWebAppUrl();
    if (!url) return null;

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
        const separator = url.includes('?') ? '&' : '?';
        const targetUrl = `${url}${separator}sheets=${encodeURIComponent(cacheKey)}&cache_bust=${Date.now()}`;
        
        const response = await fetchWithRetry(targetUrl, {
            method: 'GET',
            redirect: 'follow',
        });

        const contentType = response.headers.get("content-type");
        if (contentType && contentType.indexOf("application/json") === -1) {
            throw new Error("AuthError: 응답이 JSON이 아닙니다. 배포 시 '모든 사용자(Anyone)' 권한인지 확인하세요.");
        }

        if (!response.ok) {
            throw new Error(`Network response failed: ${response.status}`);
        }
        
        const data = await response.json();
        
        // 만약 단순화된 스크립트인 경우 GET 요청 시 테이블 데이터 대신 { status: "..." } 만 반환합니다.
        // 이 경우 개별 테이블 데이터를 POST (action: read)를 통해 가져와서 통합해 줍니다.
        if (data && data.status && !data.Students && !data.Registrations && !data.User_Master) {
            console.log("[SheetService] Simple script detected in fetchMultiple! Fetching each table via POST action: 'read' instead...");
            const fetchedData: Record<string, any[]> = {};
            await Promise.all(missingTables.map(async (table) => {
                try {
                    const postRes = await fetch(url, {
                        method: 'POST',
                        redirect: 'follow',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: JSON.stringify({
                            action: 'read',
                            sheetName: table
                        })
                    });
                    if (postRes.ok) {
                        const json = await postRes.json();
                        if (json && (json.success === true || json.result === 'success') && Array.isArray(json.data)) {
                            fetchedData[table] = json.data;
                            fetchCache[table] = { data: json.data, timestamp: Date.now() };
                            saveToStorage(table, json.data);
                        } else {
                            fetchedData[table] = [];
                        }
                    } else {
                        fetchedData[table] = [];
                    }
                } catch (e) {
                    console.error(`[SheetService] Failed to fetch table ${table} via POST read:`, e);
                    fetchedData[table] = [];
                }
            }));
            return fetchedData;
        }

        if (data && data.result === 'error') {
             console.error("GAS execution error:", data.message);
             return null;
        }

        if (data) {
            Object.keys(data).forEach(key => {
              const tableData = data[key];
              fetchCache[key] = { data: tableData, timestamp: Date.now() };
              saveToStorage(key, tableData);
            });
        }

        return data;
      } catch (error) {
        console.warn("GET fetch failed, trying POST read fallback...", error);
        try {
            const fetchedData: Record<string, any[]> = {};
            await Promise.all(missingTables.map(async (table) => {
                try {
                    const postRes = await fetch(url, {
                        method: 'POST',
                        redirect: 'follow',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: JSON.stringify({
                            action: 'read',
                            sheetName: table
                        })
                    });
                    if (postRes.ok) {
                        const json = await postRes.json();
                        if (json && (json.success === true || json.result === 'success') && Array.isArray(json.data)) {
                            fetchedData[table] = json.data;
                            fetchCache[table] = { data: json.data, timestamp: Date.now() };
                            saveToStorage(table, json.data);
                        }
                    }
                } catch (e) {}
            }));
            if (Object.keys(fetchedData).length > 0) {
                return fetchedData;
            }
        } catch (fallbackErr) {
            console.error("Fallback POST fetch also failed:", fallbackErr);
        }
        throw error; 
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
    const url = getWebAppUrl();
    if (!url) return false;

    try {
      // [Optimization] Only clear cache for the affected table
      clearCache(tableName); 

      // 1. Identify idColumn / idValue if possible
      let idColumn = "";
      let idValue = "";
      if (data && typeof data === 'object') {
        const foundKey = Object.keys(data).find(k => 
          /ID|번호|코드|이메일|아이디|id/i.test(k)
        );
        if (foundKey) {
          idColumn = foundKey;
          idValue = data[foundKey];
        } else if (Object.keys(data).length > 0) {
          idColumn = Object.keys(data)[0];
          idValue = data[idColumn];
        }
      }

      // 2. Map standard actions to simpler script actions
      let mappedAction: string = action;
      if (action === 'add') {
        mappedAction = 'create';
      }

      // 3. Build a dual-compatible payload containing BOTH sets of keys
      const payloadBody = {
        // Simple/Standard script keys (top-level parameters for doPost in simplified script)
        action: mappedAction,
        sheetName: tableName,
        idColumn: idColumn,
        idValue: idValue,
        payload: data,

        // Integrated master script expectations (top-level properties)
        sheet: tableName,
        data: data
      };

      console.log(`[SheetService] ${action} on ${tableName} (Dual Format Payload):`, payloadBody);
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payloadBody)
      });

      if (!response.ok) {
          throw new Error(`HTTP Error ${response.status}`);
      }

      const result = await response.json();
      
      // Since the simple script returns { success: true } or { error: ... }
      // while the integrated script returns { result: 'success' } or { result: 'error' } or others,
      // let's handle both responses flexibly!
      if (result && (result.result === 'error' || result.success === false || result.error)) {
          console.error(`Server error during ${action}:`, result.message || result.error);
          return false;
      }

      return true;
    } catch (error) {
      console.error(`Error sending ${action}:`, error);
      // Fallback
      try {
          const idColumn = data && typeof data === 'object' ? Object.keys(data).find(k => /ID|번호|코드|이메일|아이디|id/i.test(k)) || Object.keys(data)[0] : "";
          const idValue = idColumn ? data[idColumn] : "";
          const mappedAction = action === 'add' ? 'create' : action;
          
          await fetch(url, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: mappedAction,
              sheetName: tableName,
              idColumn: idColumn,
              idValue: idValue,
              payload: data,
              sheet: tableName,
              data: data
            })
          });
          return true; // Assume success in fallback
      } catch (e) {
          return false;
      }
    }
  },

  async uploadImage(id: string, fileName: string, base64Data: string, type: 'student' | 'expenditure' | 'payment' = 'student'): Promise<{ success: boolean, url?: string, message?: string }> {
    const url = getWebAppUrl();
    if (!url) return { success: false, message: "URL not configured" };

    try {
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
            const response = await fetch(url, {
                method: 'POST',
                redirect: 'follow',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                  action: 'uploadImage',
                  
                  // For the simpler script (top level):
                  base64: cleanBase64,
                  filename: safeFileName,
                  mimeType: mimeType,
                  
                  // For the integrated script (nested inside data object):
                  data: {
                      fileName: safeFileName,
                      base64Data: cleanBase64,
                      base64: cleanBase64,
                      filename: safeFileName,
                      mimeType: mimeType,
                      id: id, 
                      type: type 
                  }
                })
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

  async testConnection(targetUrl: string): Promise<boolean> {
    try {
      const cleanUrl = cleanUrlString(targetUrl);
      const separator = cleanUrl.includes('?') ? '&' : '?';
      const response = await fetch(`${cleanUrl}${separator}sheet=Students&cache_bust=${Date.now()}`);
      
      const contentType = response.headers.get("content-type");
      if (contentType && contentType.indexOf("application/json") === -1) {
          return false; 
      }

      if (!response.ok) return false;
      
      const data = await response.json();
      return Array.isArray(data) || (typeof data === 'object' && data !== null);
    } catch (e) {
      console.warn("Connection test failed:", e);
      return false;
    }
  },

  isConnected(): boolean {
    const url = getWebAppUrl();
    return !!url && url.startsWith('https://script.google.com/');
  }
};
