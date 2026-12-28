
export enum AttendanceStatus {
  PRESENT = 'P',
  ABSENT = 'A',
  LATE = 'L',
  EXCUSED = 'E'
}

export enum AttendanceType {
  SPECIAL = 'Special',     // 스패셜출석
  FUNCTIONAL = 'Functional' // 기능출석
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName: string;
  date: string; // YYYY-MM-DD
  type: AttendanceType;
  courseId?: string; // Optional, link to specific course
  courseName?: string; // Optional, course name
  status: AttendanceStatus;
  checkInTime?: string; // ISO string or HH:mm
  reason?: string; // Absence reason
}

export interface ClassTimeConfig {
  id: string;
  courseId: string; // or 'default'
  type: AttendanceType;
  startTime: string; // HH:mm
  lateThresholdMinutes: number; // e.g., 10 minutes after start time
}

export enum LeadStatus {
  NEW = '신규',
  CONSULTING = '상담중',
  TRIAL = '체험예약',
  WON = '등록완료',
  LOST = '보류/실패'
}

export interface Student {
  id: string;
  name: string;
  gender?: '남' | '여';
  birthDate?: string;
  age?: number;
  phone: string;
  postalCode?: string; // 우편번호 추가
  homeAddress?: string; // 자택주소
  parentPhone?: string;
  school?: string;
  email?: string;
  denomination?: string; // 교단
  church?: string;
  churchAddress?: string; // 교회주소
  course?: string; // 수강과목
  status: '재원' | '휴원' | '퇴원' | '미등록' | '취소';
  joinDate: string;
  motivation?: string; // 지원동기
  photo?: string; // 사진 (Base64 string)
  category?: string; // 구분
  tuitionFee?: number; // 수강료
  feeName?: string; // 수강명칭
  consent?: boolean; // 개인정보동의
}

export interface Registration {
  id: string;
  studentId: string;
  studentName: string;
  courseId?: string;
  classId?: string;
  courseName: string;
  startDate: string;
  endDate: string;
  monthlyFee: number;
  discount: number;
  status: '등록' | '환불' | '활성' | '보류';
  feeName?: string; // 수강명칭
  category?: string; // 분류
  note?: string; // [New] 비고/설명
}

export interface Course {
  id: string;
  name: string;
  level: string;
  capacity: number;
  baseFee: number;
}

export interface ClassInfo {
  id: string;
  courseId: string;
  teacherId: string;
  days: string[];
  time: string;
  room: string;
  currentCount: number;
}

export interface Teacher {
  id: string;
  name: string;
  phone: string;
  subject: string;
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  source: string;
  notes: string;
  status: LeadStatus;
  createdAt: string;
}

export interface Admission {
  id: string;
  registrationId: string;
  studentId: string;
  bookCheck: boolean;
  documentCheck: boolean;
  orientationDone: boolean;
  assignedStudentId: string;
}

// [New] Score Management Interface
export interface ScoreRecord {
  id: string;
  studentId: string;
  studentName: string;
  attendanceScore: number; // 출석 점수
  assignmentScore: number; // 과제 점수
  specialScore: number;    // 가산점
  totalScore: number;      // 최종 점수
  grade: string;           // 등급 (A, B, C...)
  updatedAt: string;
}

// [New] Assignment Interface
export interface Assignment {
  id: string;
  studentId: string;
  studentName: string;
  title: string;           // 과제명
  status: '제출완료' | '미제출' | '지각제출';
  score: number;
  fileUrl?: string;        // 구글 드라이브 링크
  feedback?: string;       // 코멘트
  submittedAt?: string;
}

// [New] Material/Textbook Interface
export interface Material {
  id: string;
  studentId: string;
  studentName: string;
  itemName: string;        // 교재/비품명
  status: '수령' | '미수령' | '배송중';
  receivedDate?: string;
  note?: string;
}

export interface Payment {
  id: string;
  studentId: string;
  studentName: string;
  courseName?: string;
  registrationId: string;
  amount: number;
  date: string;
  type: '수납' | '환불';
  method: '카드' | '현금' | '이체' | '계좌이체';
  status: '완료' | '예정' | '미납' | '결제완료' | '일부결제' | '환불' | '결제미완료' | '취소';
  bankAccountId?: string; // 입금계좌 ID (이체 시)
  proofUrl?: string; // 수납 증빙 자료 URL
  transferBank?: string; // 이체은행 (계좌이체 시)
  cardCompany?: string;  // 카드사 (카드 결제 시)
}

export interface Invoice {
  month: string;
  studentId: string;
  registrationId: string;
  amountToPay: number;
  amountPaid: number;
  balance: number;
}

export interface BankAccount {
  id: string;
  bank: string;
  accountNumber: string;
  owner: string;
  balance: number;
}

// [New] Expenditure Request Interface
export interface Expenditure {
  id: string;
  category: string; // 계정과목
  vendor: string; // 지급처
  amount: number;
  dueDate: string;
  status: '대기' | '승인' | '반려' | '지급대기' | '지급완료' | '보류';
  paymentId?: string; // Foreign Key to BankTransaction
  description?: string;
  adminCode?: string; // [추가] 관리자 승인 코드
  reRequestReason?: string;
  attachment?: string;
}

// [New] Bank Transaction Interface
export interface BankTransaction {
  id: string;
  bankName: string;
  date: string;
  type: '입금' | '출금';
  amount: number;
  balanceAfter: number;
  description: string;
  matchStatus: '미연결' | '연결완료';
}

// [New] Auth Interfaces
export interface User {
  email: string;
  name: string;
  phone?: string; // [추가] 휴대폰 번호
  department: string;
  role: 'SuperAdmin' | 'Admin' | 'User' | 'Guest'; // 권한레벨
  status: '활성' | '비활성' | '정상' | '대기' | ''; // 승인 상태 포함
  pin?: string; // 간편 비밀번호
  '최근접속'?: string; // 최근접속
  '최근로그아웃'?: string; // 최근로그아웃
  '처음접속'?: string; // 처음접속
  '마지막로그아웃'?: string; // 마지막로그아웃
  '마지막접속아웃'?: string; // 마지막접속아웃
  '접속시간'?: string; // 접속시간
  '총접속시간'?: string; // 총접속시간
  '접속상태'?: '접속중' | '미접속'; // 접속 상태
  '접속현황'?: string; // 접속현황 (계정아이디 표시)
  '다른기기 접속수'?: number;
  '접속한 위치'?: string;
  totalSessionTime?: string; // 접속시간 (alias)
  loginTime?: number; // 세션 시작 시간
  idKey?: string; // Primary ID key in sheet
  sessionTimeKey?: string; // Session time key in sheet
  lastLoginKey?: string;
  lastLogoutKey?: string;
  statusKey?: string;
  currentStatusKey?: string;
  sessionId?: string;
}

export interface MenuPermission {
  menuId: string; // URL path or ID
  menuName: string;
  allowedUserIds: string[]; // ['admin', 'user1']
}

// [New] E-Approval Interfaces
export type ApprovalType = '지출결의서' | '휴가신청서' | '일반품의서';
export type ApprovalStatus = '대기' | '진행중' | '승인' | '반려';

export interface ApprovalLine {
  userId: string; // email
  userName: string;
  role: string;
  status: '대기' | '승인' | '반려';
  comment?: string;
  date?: string;
  step: number; // 1, 2, 3...
}

export interface ApprovalDocument {
  id: string;
  type: ApprovalType;
  title: string;
  content: string; // JSON stringified for specific fields, or just text
  drafterId: string; // email
  drafterName: string;
  department: string;
  status: ApprovalStatus;
  requestDate: string;
  approvalLine: ApprovalLine[];
  attachment?: string;
  // Specific fields based on type
  amount?: number; // for 지출결의서
  leaveStartDate?: string; // for 휴가신청서
  leaveEndDate?: string; // for 휴가신청서
}

export interface Notice {
  id: string;
  title: string;
  content: string;
  author: string;
  date: string;
  status: '공개' | '비공개' | '중요';
  category: string;
  homepage?: boolean; // 홈페이지에도 보이기
  idKey?: string; // 시트에서 번호가 적힌 칸
  mustRead: boolean;
}
