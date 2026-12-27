import express from "express";
import { Server } from "socket.io";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import { handleApi } from "./api/_lib/core.js";

// Persistent state for GAS URL
const CONFIG_PATH = path.join(process.cwd(), "gas_config.json");
let activeGasUrl = process.env.VITE_GAS_URL || "";

if (fs.existsSync(CONFIG_PATH)) {
  try {
    const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    if (config && config.url) {
      activeGasUrl = config.url;
      console.log("[Server] Loaded GAS URL from persistent config:", activeGasUrl);
    }
  } catch (e) {
    console.error("[Server] Failed to load gas_config.json", e);
  }
}

// Mock sheetService for server-side use
const DEFAULT_WEBAPP_URL = activeGasUrl || "https://script.google.com/macros/s/AKfycbym7e2ne4n1cBLlf5kM4SozWqa689pU1Vq6eQBfcGQV_xkwhlpQE4v_kfOFHjdF-pWm/exec";
const cleanUrlString = (url: string | null): string => {
  if (!url) return "";
  let cleaned = url.trim().replace(/^["']|["']$/g, '');
  if (cleaned.endsWith('/edit')) {
      cleaned = cleaned.replace('/edit', '/exec');
  }
  return cleaned;
};

async function fetchMultiple(tableNames: string[]): Promise<Record<string, any[]> | null> {
  const rawUrl = activeGasUrl || process.env.VITE_GAS_URL || DEFAULT_WEBAPP_URL;
  const url = cleanUrlString(rawUrl);
  if (!url) return null;

  try {
    const separator = url.includes('?') ? '&' : '?';
    const cacheKey = tableNames.sort().join(',');
    const targetUrl = `${url}${separator}sheets=${encodeURIComponent(cacheKey)}&cache_bust=${Date.now()}`;
    
    const response = await fetch(targetUrl, { method: 'GET', redirect: 'follow' });
    if (response.ok) {
      const data = await response.json();
      // If simple script detected (it returns status/success, but none of the actual sheets we want)
      if (data && data.status && !data.Students && !data.Registrations && !data.User_Master && !data.Leads && !data.Notices) {
        console.log("[Server Poller] Simple GAS script detected. Falling back to individual POST action: 'read'...");
        const result: Record<string, any[]> = {};
        await Promise.all(tableNames.map(async (table) => {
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
                result[table] = json.data;
              } else {
                result[table] = [];
              }
            } else {
              result[table] = [];
            }
          } catch (err) {
            console.error(`[Server Poller] Failed to POST read table ${table}:`, err);
            result[table] = [];
          }
        }));
        return result;
      }
      return data;
    }
    throw new Error(`GET response status: ${response.status}`);
  } catch (e) {
    console.warn("[Server Poller] GET fetch failed/not supported. Retrying with individual POST read action fallback...", e);
    try {
      const result: Record<string, any[]> = {};
      await Promise.all(tableNames.map(async (table) => {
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
              result[table] = json.data;
            } else {
              result[table] = [];
            }
          } else {
            result[table] = [];
          }
        } catch (err) {
          result[table] = [];
        }
      }));
      if (Object.keys(result).length > 0) {
        return result;
      }
    } catch (fallbackErr) {
      console.error("[Server Poller] Fallback POST read completely failed:", fallbackErr);
    }
    return null;
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AppNotification {
  id: string;
  type: string;
  message: string;
  link: string;
  timestamp: number;
  data?: any;
}
const recentNotifications: AppNotification[] = [];

const recentSentMessages = new Set<string>();
function isDuplicateMessage(message: string) {
  if (recentSentMessages.has(message)) return true;
  recentSentMessages.add(message);
  setTimeout(() => recentSentMessages.delete(message), 120000); // 2 minutes to cover polling interval
  return false;
}

function addNotification(type: string, message: string, link: string, data: any) {
  const notif: AppNotification = {
    id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    type,
    message,
    link,
    timestamp: Date.now(),
    data
  };
  recentNotifications.push(notif);
  if (recentNotifications.length > 50) {
    recentNotifications.shift();
  }
  return notif;
}

// HTML escaping helper for Telegram
function escapeHtml(text: string | null | undefined): string {
  if (!text) return "";
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// 텔레그램 메시지 전송 함수
const sentTelegramHashes = new Set<string>();
async function sendTelegramMessage(message: string) {
  const token = process.env.VITE_TELEGRAM_BOT_TOKEN;
  const chatId = process.env.VITE_TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.warn("[Telegram] Token or Chat ID is missing! Cannot send message.");
    return;
  }

  // Global deduplication to prevent double sends within 1 minute
  const hash = message.trim();
  if (sentTelegramHashes.has(hash)) {
    console.log("[Telegram] Skipping duplicate message:", hash);
    return;
  }
  sentTelegramHashes.add(hash);
  setTimeout(() => sentTelegramHashes.delete(hash), 60000);

  try {
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: "HTML",
      }),
    });
    
    if (!response.ok) {
      const errText = await response.text();
      console.error(`[Telegram] Failed to send message. Status: ${response.status}. Response: ${errText}`);
      // Remove from hash set on failure so it can be retried
      sentTelegramHashes.delete(hash);
    } else {
      console.log("[Telegram] Message sent successfully");
    }
  } catch (error) {
    console.error("Failed to send Telegram message:", error);
    // Remove from hash set on failure so it can be retried
    sentTelegramHashes.delete(hash);
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  const PORT = Number(process.env.PORT) || 3000;

  let currentAttendanceConfig: any = null;

  // Socket.io logic
  io.on("connection", (socket) => {
    console.log("A user connected:", socket.id);

    // Send current config to newly connected client
    if (currentAttendanceConfig) {
      socket.emit("attendance-config-update", currentAttendanceConfig);
    } else {
      socket.emit("request-attendance-config");
    }

    // Listen for QR scan events from any device
    socket.on("qr-scan", (data) => {
      console.log("QR Scan received:", data);
      // Broadcast to all other connected clients
      socket.broadcast.emit("qr-scan-received", data);
    });

    // Sync attendance config
    socket.on("attendance-config-update", (data) => {
      currentAttendanceConfig = data;
      socket.broadcast.emit("attendance-config-update", data);
    });

    // Sync attendance records
    socket.on("attendance-update", () => {
      socket.broadcast.emit("attendance-update");
    });

    // Request recent notifications on login
    socket.on("request-recent-notifications", () => {
      socket.emit("recent-notifications", recentNotifications);
    });

    // --- Chat Logic ---
    socket.on("join-chat-room", (room) => {
      socket.join(room);
      console.log(`User ${socket.id} joined room: ${room}`);
    });

    socket.on("leave-chat-room", (room) => {
      socket.leave(room);
      console.log(`User ${socket.id} left room: ${room}`);
    });

    socket.on("send-chat-message", (data) => {
      // data: { room, sender, message, timestamp, avatar }
      const chatMsg = {
        ...data,
        id: data.id || `chat-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        timestamp: data.timestamp || Date.now()
      };
      
      // Broadcast to specific room
      io.to(data.room).emit("new-chat-message", chatMsg);
      
      // Also broadcast a global "unread" alert if needed, 
      // but for now, we just rely on room-specific emissions.
    });
    // ------------------

    // CRM Notifications
    socket.on("crm-notification", (data) => {
      if (isDuplicateMessage(data.message)) return;
      const notif = addNotification('lead', data.message, '/leads', data);
      io.emit("crm-notification-received", notif);
      // Removed redundant sendTelegramMessage here as background polling handles it
    });

    // Expenditure Notifications
    socket.on("expenditure-notification", (data) => {
      if (isDuplicateMessage(data.message)) return;
      const notif = addNotification('expenditure', data.message, '/expenditures', data);
      io.emit("expenditure-notification-received", notif);
      // Removed redundant sendTelegramMessage here as background polling handles it
    });

    // Approval Notifications
    socket.on("approval-notification", (data) => {
      if (isDuplicateMessage(data.message)) return;
      const notif = addNotification('approval', data.message, '/approvals', data);
      io.emit("approval-notification-received", notif);
      // Removed redundant sendTelegramMessage here as background polling handles it
    });

    // Student Notifications
    socket.on("student-notification", (data) => {
      if (isDuplicateMessage(data.message)) return;
      const notif = addNotification('student', data.message, '/students', data);
      io.emit("student-notification-received", notif);
      // Removed redundant sendTelegramMessage here as background polling handles it
    });

    // Frontend triggered Notice Telegram (to avoid polling duplicates)
    socket.on("trigger-notice-telegram", (data) => {
      const message = `[새로운 공지사항]\n제목: ${data.title}`;
      const notif = addNotification('notice', message, '/notices', data);
      io.emit("notice-notification-received", notif);
      
      const d = data.date ? new Date(data.date) : new Date();
      // Ensure date components are in KST
      const dateParts = new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      }).format(d);
      const dateStr = !isNaN(d.getTime()) ? dateParts : String(data.date);
      
      const escTitle = escapeHtml(data.title);
      const escContent = escapeHtml(data.content);
      const escDate = escapeHtml(dateStr);
      sendTelegramMessage(`<b>[새 공지사항 알림]</b>\n📌 제목: ${escTitle}\n📝 내용: ${escContent}\n📅 일자: ${escDate}`);
    });

    socket.on("disconnect", () => {
      console.log("User disconnected:", socket.id);
    });
  });

  // API routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/get-gas-url", (req, res) => {
    res.json({ url: activeGasUrl || process.env.VITE_GAS_URL || "https://script.google.com/macros/s/AKfycbym7e2ne4n1cBLlf5kM4SozWqa689pU1Vq6eQBfcGQV_xkwhlpQE4v_kfOFHjdF-pWm/exec" });
  });

  app.post("/api/set-gas-url", express.json(), (req, res) => {
    const { url } = req.body;
    if (url && url.startsWith("http")) {
      activeGasUrl = url;
      try {
        fs.writeFileSync(CONFIG_PATH, JSON.stringify({ url: activeGasUrl }), "utf8");
        console.log("[Server] Saved GAS URL persistently:", activeGasUrl);
      } catch (e) {
        console.error("[Server] Failed to write Config path", e);
      }
      res.json({ success: true, url: activeGasUrl });
    } else {
      res.status(400).json({ error: "Invalid URL" });
    }
  });

  app.post("/api/notify-login", express.json(), (req, res) => {
    const { name, department, role } = req.body;
    const escName = escapeHtml(name);
    const escDept = escapeHtml(department);
    const escRole = escapeHtml(role);
    const message = `<b>[사용자 로그인 알림]</b>\n👤 이름: ${escName}\n🏢 부서: ${escDept}\n🔒 권한: ${escRole}\n⏰ 시간: ${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`;
    sendTelegramMessage(message);
    res.json({ success: true });
  });

  app.post("/api/notify-signup", express.json(), (req, res) => {
    const { name, id, department, phone } = req.body;
    const escName = escapeHtml(name);
    const escId = escapeHtml(id);
    const escDept = escapeHtml(department);
    const escPhone = escapeHtml(phone || '-');
    const message = `<b>[신규 회원가입 승인요청]</b>\n👤 이름: ${escName}\n🆔 아이디: ${escId}\n🏢 부서: ${escDept}\n📱 휴대폰: ${escPhone}\n⏰ 시간: ${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`;
    sendTelegramMessage(message);
    res.json({ success: true });
  });

  app.post("/api/notify-logout", express.json(), (req, res) => {
    const { name, department, role, reason } = req.body;
    const escName = escapeHtml(name);
    const escDept = escapeHtml(department);
    const escRole = escapeHtml(role);
    const escReason = reason ? escapeHtml(reason) : '';
    const reasonText = escReason ? `\n❓ 사유: ${escReason}` : '';
    const message = `<b>[사용자 로그아웃 알림]</b>\n👤 이름: ${escName}\n🏢 부서: ${escDept}\n🔒 권한: ${escRole}${reasonText}\n⏰ 시간: ${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`;
    sendTelegramMessage(message);
    res.json({ success: true });
  });

  // 신규등록·미등록 텔레그램 알림 (Vercel 과 같은 공용 로직 사용)
  for (const route of ["notify-student", "notify-lead", "notify-registration", "notify-unregistered"]) {
    app.all(`/api/${route}`, express.json(), async (req, res) => {
      // 아래 30초 폴링이 같은 사람을 한 번 더 알리지 않도록 표시
      const key = `${String(req.body?.name || "").trim()}-${String(req.body?.phone || "").trim()}`;
      if (route === "notify-student") knownStudentKeys.add(key);
      if (route === "notify-lead") knownLeadKeys.add(key);
      const out = await handleApi(route, req.method, req.body, { headers: req.headers, gasUrl: activeGasUrl });
      res.status(out.status).json(out.body);
    });
  }

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    
    // Start background polling for Telegram notifications
    startBackgroundPolling(io);
  });
}

const notifiedKeys = new Set<string>();
const knownStudentKeys = new Set<string>();
const knownLeadKeys = new Set<string>();
const knownNoticeKeys = new Set<string>();

async function startBackgroundPolling(io: Server) {
  let prevCounts = { expenditures: 0, approvals: 0 };
  let isFirstLoad = true;

  const poll = async () => {
    try {
      const result = await fetchMultiple(['Leads', 'Expenditures', 'Approvals', 'Students', '설문지 응답 1', 'Form Responses 1', 'Notices']);
      if (!result) {
        setTimeout(poll, 30000);
        return;
      }

      const formResponses = result['설문지 응답 1'] || result['Form Responses 1'] || [];
      
      const getStudentInfo = (item: any) => {
        const name = String(item["성명"] || item["이름"] || item["학생명"] || item["Name"] || "").trim();
        const phone = String(item["전화번호"] || item["연락처"] || item["휴대폰"] || item["핸드폰"] || item["Phone"] || item["연락처(본인)"] || item["연락처(보호자)"] || "").trim();
        return { name, phone };
      };

      // Deduplicate students to prevent double counting when they move from form to main sheet
      const deduplicate = (list: any[]) => {
        const seen = new Set();
        return list.filter(item => {
          const { name, phone } = getStudentInfo(item);
          const key = `${name}-${phone}`;
          if (!name || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      };

      const allStudentsRaw = [...(result.Students || []), ...formResponses];
      const allStudents = deduplicate(allStudentsRaw);

      const expendituresCount = result.Expenditures ? result.Expenditures.length : 0;
      const approvalsCount = result.Approvals ? result.Approvals.length : 0;

      if (isFirstLoad) {
        prevCounts = { expenditures: expendituresCount, approvals: approvalsCount };
        
        // Initialize known keys
        allStudents.forEach(s => {
          const { name, phone } = getStudentInfo(s);
          if (name) knownStudentKeys.add(`${name}-${phone}`);
        });
        if (result.Leads) {
          result.Leads.forEach((l: any) => {
            const name = String(l["이름"] || l["성명"] || "").trim();
            const phone = String(l["전화번호"] || l["연락처"] || "").trim();
            if (name) knownLeadKeys.add(`${name}-${phone}`);
          });
        }
        if (result.Notices) {
          result.Notices.forEach((n: any) => {
            const id = String(n.ID || n.id || n['아이디'] || n['번호'] || '').trim();
            const title = String(n['제목'] || n.Title || n.title || '').trim();
            const date = String(n['작성일'] || n.Date || n.date || '').trim();
            if (title) {
              const key = `notice_${id}_${title}_${date}`;
              knownNoticeKeys.add(key);
            }
          });
        }
        
        isFirstLoad = false;
        setTimeout(poll, 30000);
        return;
      }

      // CRM (Leads)
      if (result.Leads) {
        const newLeads = result.Leads.filter((item: any) => {
          const name = String(item["이름"] || item["성명"] || "").trim();
          const phone = String(item["전화번호"] || item["연락처"] || "").trim();
          const key = `${name}-${phone}`;
          
          if (!name || knownLeadKeys.has(key)) return false;
          
          const status = String(item["상태"] || item["Status"] || item.status || "").trim();
          const isNew = status === "신규" || status === "New";
          
          if (isNew) {
            knownLeadKeys.add(key);
            return true;
          }
          return false;
        });

        if (newLeads.length > 0) {
          const names = newLeads.map((item: any) => item["성명"] || item["이름"] || "이름없음").join(", ");
          const message = `새로운 신규 상담 등록이 ${newLeads.length}건 있습니다. (${names})`;
          const notif = addNotification('lead', message, '/leads', null);
          io.emit("crm-notification-received", notif);
          const escMsg = escapeHtml(message);
          sendTelegramMessage(`<b>[CRM 신규등록 알림]</b>\n${escMsg}`);
        }
      }

      // Students
      const newStudents = allStudents.filter((item: any) => {
        const { name, phone } = getStudentInfo(item);
        const key = `${name}-${phone}`;
        
        if (!name || knownStudentKeys.has(key)) return false;
        
        const status = String(item["상태"] || item["Status"] || item.status || "").trim();
        const isUnregistered = status === "미등록" || status === "Unregistered" || status === "";
        
        if (isUnregistered) {
          knownStudentKeys.add(key);
          return true;
        }
        return false;
      });

      if (newStudents.length > 0) {
        const names = newStudents.map((item: any) => item["성명"] || item["이름"] || "이름없음").join(", ");
        const message = `새로운 미등록 수강생 등록이 ${newStudents.length}건 있습니다. (${names})`;
        const notif = addNotification('student', message, '/students', null);
        io.emit("student-notification-received", notif);
        const escMsg = escapeHtml(message);
        sendTelegramMessage(`<b>[미등록 수강생 알림]</b>\n${escMsg}`);
      }

      // Expenditures
      if (expendituresCount > prevCounts.expenditures) {
        const newCount = expendituresCount - prevCounts.expenditures;
        const message = `새로운 지출 요청이 ${newCount}건 있습니다.`;
        const manualMessage = `새로운 지출 요청이 등록되었습니다:`;

        if (!isDuplicateMessage(message)) {
          const isManualRecent = Array.from(recentSentMessages).some(m => m.startsWith(manualMessage));
          if (!isManualRecent) {
            const notif = addNotification('expenditure', message, '/expenditures', null);
            io.emit("expenditure-notification-received", notif);
            const escMsg = escapeHtml(message);
            sendTelegramMessage(`<b>[지출결의 알림]</b>\n${escMsg}`);
          }
        }
      }

      // Approvals
      if (approvalsCount > prevCounts.approvals) {
        const newCount = approvalsCount - prevCounts.approvals;
        const message = `새로운 전자결재 요청이 ${newCount}건 있습니다.`;
        const manualMessage = `새로운 전자결재가 등록되었습니다:`;

        if (!isDuplicateMessage(message)) {
          const isManualRecent = Array.from(recentSentMessages).some(m => m.startsWith(manualMessage));
          if (!isManualRecent) {
            const notif = addNotification('approval', message, '/approvals', null);
            io.emit("approval-notification-received", notif);
            const escMsg = escapeHtml(message);
            sendTelegramMessage(`<b>[전자결재 알림]</b>\n${escMsg}`);
          }
        }
      }

      // Notices
      if (result.Notices) {
        const newNotices = result.Notices.filter((n: any) => {
          const id = String(n.ID || n.id || n['아이디'] || n['번호'] || '').trim();
          const title = String(n['제목'] || n.Title || n.title || '').trim();
          const date = String(n['작성일'] || n.Date || n.date || '').trim();
          const status = String(n['상태'] || n.Status || n.status || '').trim();
          if (!title) return false;
          // You might only want to notify for Active/공개 notices. 
          // Defaulting to notify unless explicitly hidden/deleted.
          const key = `notice_${id}_${title}_${date}`;
          if (!knownNoticeKeys.has(key)) {
            knownNoticeKeys.add(key);
            return true;
          }
          return false;
        });

        newNotices.forEach((n: any) => {
          const title = String(n['제목'] || n.Title || n.title || '').trim();
          const content = String(n['내용'] || n.Content || n.content || '').trim();
          const rawDate = String(n['작성일'] || n.Date || n.date || '').trim();
          
          let formattedDate = rawDate;
          if (rawDate && rawDate.includes('T')) {
            try {
              const d = new Date(rawDate);
              if (!isNaN(d.getTime())) {
                const kstDate = new Date(d.getTime() + 9 * 60 * 60 * 1000);
                formattedDate = kstDate.toISOString().split('T')[0];
              }
            } catch (e) {}
          }
          
          const message = `[새로운 공지사항]\n제목: ${title}`;
          const notif = addNotification('notice', message, '/notices', n);
          io.emit("notice-notification-received", notif);
        });
      }

      prevCounts = { expenditures: expendituresCount, approvals: approvalsCount };
    } catch (e) {
      console.error("Background polling error:", e);
    } finally {
      setTimeout(poll, 30000);
    }
  };

  poll(); // Initial poll
}

startServer();
