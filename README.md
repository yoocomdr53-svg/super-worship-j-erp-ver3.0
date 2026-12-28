# Super j Worship ERP Ver3.0

학원 운영 통합 ERP (React + Vite). **DB는 구글 스프레드시트(Apps Script 웹 앱)** 를 그대로 사용하고,
GitHub에 올려 **Vercel 또는 Netlify** 로 배포하도록 설정되어 있습니다.

```
브라우저(React) ──► 구글 Apps Script 웹 앱 ──► 구글 스프레드시트 (DB)
      │
      └─► /api/*  (서버리스 함수: 텔레그램 알림, GAS 주소 조회)
```

## 1. 구글 스프레드시트(DB) 준비
이미 배포된 웹 앱 주소가 `sheetService.ts` 의 `DEFAULT_WEBAPP_URL` 에 고정되어 있어 **그대로 쓰면 추가 설정이 없습니다.**
새 스프레드시트로 바꾸려면:
1. 스프레드시트 → 확장 프로그램 → Apps Script → `new_code.txt` 내용 전체 붙여넣기
2. `setup` 함수 실행(권한 승인) → 배포 → 새 배포 → 웹 앱 / 실행: 나 / 액세스: **모든 사용자**
3. 발급된 `.../exec` URL을 환경변수 `VITE_GAS_URL` 에 입력
4. `google-apps-script/잠금.gs` 를 Apps Script 에 새 파일로 추가하고, 파일 맨 위 설명대로 열쇠를 만들어 `SHEET_KEY` 에 입력

## 2. GitHub 업로드
```bash
git init && git add . && git commit -m "Super j Worship ERP 3.0"
git branch -M main
git remote add origin https://github.com/<계정>/<저장소>.git
git push -u origin main
```
> ⚠️ 저장소는 **Private** 을 권장합니다. GAS 웹 앱 URL을 아는 사람은 시트 데이터에 접근할 수 있습니다.

## 3-A. Vercel 배포
1. vercel.com → Add New → Project → GitHub 저장소 선택 (`vercel.json` 이 빌드 설정을 담고 있음)
2. Environment Variables 입력 (아래 표) → Deploy

## 3-B. Netlify 배포
1. app.netlify.com → Add new site → Import from Git → 저장소 선택 (`netlify.toml` 이 빌드 설정을 담고 있음)
2. Site configuration → Environment variables 입력 (아래 표) → Deploy

## 환경변수
| 이름 | 필수 | 설명 |
|---|---|---|
| `SHEET_KEY` | 필수 | 구글시트 비밀 열쇠. 서버에서만 사용 |
| `VITE_GAS_URL` | 선택 | GAS 웹 앱 URL. 비우면 소스의 기본 URL 사용 |
| `TELEGRAM_BOT_TOKEN` | 선택 | 텔레그램 봇 토큰 (서버 함수에서만 사용) |
| `TELEGRAM_CHAT_ID` | 선택 | 알림 받을 채팅 ID. 비우면 ERP [설정 → 시스템 설정]에서 고른 대화방 |
| `VITE_SOCKET_URL` | 선택 | 별도 실시간 서버 주소 (아래 참고) |

`VITE_GAS_URL`, `VITE_SOCKET_URL` 을 바꾸면 **재배포(빌드)** 해야 반영됩니다.

## Vercel / Netlify 에서 동작이 달라지는 부분
원본은 Express + socket.io 서버(`server.ts`)가 필요했는데, Vercel·Netlify 는 상시 실행 서버를 지원하지 않습니다.

| 기능 | Vercel/Netlify | 비고 |
|---|---|---|
| 모든 화면, 구글 시트 읽기/쓰기, 사진 업로드 | ✅ | 브라우저 ↔ GAS 직접 통신 |
| 로그인/가입/로그아웃 텔레그램 알림 | ✅ | `api/` , `netlify/functions/` |
| 신규 수강생·상담·수강등록 텔레그램 알림 | ✅ | ERP 에서 저장한 직후 바로 전송 (`telegramNotify.ts`) |
| 수강신청 접수 | 홈페이지 | Super j Worship EDU 의 `/application` 신청서만 사용 (ERP 의 `#/apply` 는 그쪽으로 이동) |
| 홈페이지 수강신청 텔레그램 알림 | ✅ | 5분마다 시트 확인 (`.github/workflows/notify-new-students.yml` → `/api/notify-new-students`), 보낸 사람은 `알림기록` 시트에 저장 |
| 미등록 현황 텔레그램 알림 | ✅ | 기기별 첫 사용 5분 뒤 1회, 이후 로그인할 때마다 (`unregisteredReport.ts`) + 매일 오전 9시대(Vercel Cron, Netlify 제외) |
| 입학 행정관리 출석·과제·성적 자동 집계 | ✅ | 100점 만점 계산은 `scoring.ts`, 저장은 `Assignments`·`Scores`·`Score_Settings` 시트(자동 생성) |
| 실시간 채팅, QR 출석 즉시 동기화, 알림 팝업 | ⚠️ 꺼짐 | 새로고침/자동갱신으로 시트 반영 |
| 지출·결재 텔레그램 알림(30초 폴링), 공지 텔레그램 | ⚠️ 꺼짐 | 상시 서버 필요 |

실시간/폴링 기능이 꼭 필요하면 `server.ts` 를 그대로 Node 서버로 띄우세요 (`render.yaml` 포함):
- **전부 한 곳에서**: Render 등에 배포 → 화면·API·소켓·알림이 원본과 동일하게 동작
- **화면은 Vercel/Netlify + 소켓만 Render**: Render 주소를 `VITE_SOCKET_URL` 에 넣고 재배포

### 소켓 서버(Render 무료)가 재시작되어도 데이터가 유지되는 방식
- **채팅**: 보낸 메시지가 구글 시트 `ChatMessages` 시트에 자동 저장되고(시트가 없으면 자동 생성), 채팅 화면을 열 때 방별 최근 200개를 불러옵니다.
- **알림 팝업 목록**: 각 브라우저(localStorage)에 사용자별로 저장됩니다.
- **QR 출석 설정**: 서버가 재시작돼도 접속한 화면이 다시 보내 줘서 자동 복구됩니다.
- Render 무료는 15분 무접속 시 잠들므로 UptimeRobot 등으로 5분마다 `https://<서버주소>/api/health` 를 호출해 두세요.

## 로컬 실행
```bash
npm install
cp .env.example .env.local   # 필요 시 값 입력
npm run dev                  # http://localhost:3000 (Express + socket.io 포함)
npm run lint && npm run build
```

## 참고
- Gemini 대시보드 인사이트(`geminiService.ts`)는 브라우저에 API 키를 넣는 구조라 배포 환경에서는 비활성 상태입니다. (키를 번들에 넣지 않기 위해 의도적으로 연결하지 않았습니다.)
