
import { Student, Teacher, Course, ClassInfo, Lead, LeadStatus, Payment, Registration, Admission, AttendanceRecord, AttendanceStatus, AttendanceType, Assignment, ScoreRecord, Material } from './types';
import { 
      FileBarChart, LayoutDashboard, Users, UserPlus, ScanBarcode, IdCard, 
  BookOpen, CalendarCheck, MessageSquare, ClipboardCheck, CreditCard, 
  Landmark, Shield, SettingsIcon, Camera, Scan, FileSignature, ArrowUpRight, Keyboard, CalendarDays
} from 'lucide-react';

/** 수강신청은 홈페이지(Super j Worship EDU)의 신청서로만 받음 → ERP 구글시트 Students 로 저장 */
/** 새 홈페이지 (homepage 폴더를 Vercel 에 따로 배포) */
export const HOMEPAGE_URL = 'https://super-j-worship.vercel.app';
export const EDU_APPLICATION_URL = `${HOMEPAGE_URL}/#apply`;

export const MENU_ITEMS = [
  { id: 'status_board', path: '/status-board', label: '현황판', icon: FileBarChart, category: '현황판관리', defaultRoles: ['SuperAdmin', 'Admin'] },
  { id: 'attendance_board', path: '/attendance-board', label: '출석현황판', icon: FileBarChart, category: '현황판관리', defaultRoles: ['SuperAdmin', 'Admin'] },

  { id: 'dashboard', path: '/', label: '대시보드', icon: LayoutDashboard, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User', 'Guest'] },
  { id: 'calendar', path: '/calendar', label: '캘린더', icon: CalendarDays, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  { id: 'students', path: '/students', label: '수강생관리', icon: Users, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  { id: 'registrations', path: '/registrations', label: '등록관리', icon: UserPlus, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  { id: 'registration_scanner', path: '/registration-scanner', label: '등록 QR', icon: Scan, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  
  { id: 'barcodes', path: '/barcodes', label: 'QR코드', icon: ScanBarcode, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  { id: 'badges', path: '/badges', label: 'ID 제작', icon: IdCard, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },

  { id: 'classes', path: '/classes', label: '강의관리', icon: BookOpen, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  { id: 'chat', path: '/chat', label: '팀별 채팅', icon: MessageSquare, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  { id: 'attendance', path: '/attendance', label: '출석관리', icon: CalendarCheck, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User', 'Guest'] },
  { id: 'keypad_attendance', path: '/keypad-attendance', label: '키패드 출석', icon: Keyboard, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User', 'Guest'] },
  
  { id: 'leads', path: '/leads', label: 'CRM관리', icon: MessageSquare, category: '마케팅 및 입학', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  { id: 'admissions', path: '/admissions', label: '입학관리', icon: ClipboardCheck, category: '마케팅 및 입학', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  
  { id: 'finance_payments', path: '/payments', label: '수납관리', icon: CreditCard, category: '재무 및 도구', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  { id: 'invoices', path: '/invoices', label: '미수관리', icon: FileBarChart, category: '재무 및 도구', defaultRoles: ['SuperAdmin', 'Admin'] },
  { id: 'expenditures', path: '/expenditures', label: '전자결재/지출관리', icon: Landmark, category: '재무 및 도구', defaultRoles: ['SuperAdmin', 'Admin'] },
  { id: 'approvals', path: '/approvals', label: '전자결재', icon: FileSignature, category: '주요 관리', defaultRoles: ['SuperAdmin', 'Admin', 'User'] },
  
  { id: 'accounts', path: '/accounts', label: '계정및권한', icon: Shield, category: '시스템 설정', defaultRoles: ['SuperAdmin', 'Admin'] },
  { id: 'settings', path: '/settings', label: '설정', icon: SettingsIcon, category: '시스템 설정', defaultRoles: ['SuperAdmin', 'Admin'] },
  { id: 'notices', path: '/notices', label: '공지사항', icon: MessageSquare, category: '시스템 설정', defaultRoles: ['SuperAdmin', 'Admin', 'User', 'Guest'] },
  { id: 'homepage_admin', path: `${HOMEPAGE_URL}/admin`, label: '홈페이지 관리', icon: ArrowUpRight, category: '시스템 설정', defaultRoles: ['SuperAdmin', 'Admin'], externalLink: true },
  { id: 'erp_external', path: HOMEPAGE_URL, label: 'Super J Worship 홈페이지', icon: ArrowUpRight, category: '시스템 설정', defaultRoles: ['SuperAdmin', 'Admin', 'User', 'Guest'], externalLink: true },
];

export const MOCK_STUDENTS: Student[] = [
  { id: 'STU-0001', name: '김철수', phone: '010-1111-2222', parentPhone: '010-3333-4444', postalCode: '06500', homeAddress: '서울 서초구 반포대로 123', school: '서초중', birthDate: '2010-05-15', status: '재원', joinDate: '2023-01-10', course: '중등 영어 문법' },
  { id: 'STU-0002', name: '이영희', phone: '010-2222-3333', parentPhone: '010-4444-5555', postalCode: '06600', homeAddress: '서울 서초구 서초대로 456', school: '방배중', birthDate: '2011-08-20', status: '미등록', joinDate: '2023-03-12', course: '초등 사고력 수학' },
  { id: 'STU-0003', name: '박지성', phone: '010-5555-6666', parentPhone: '010-7777-8888', postalCode: '06700', homeAddress: '서울 강남구 테헤란로 789', school: '강남초', birthDate: '2012-11-30', status: '취소', joinDate: '2022-11-01', course: '드럼 기초' },
];

export const MOCK_TEACHERS: Teacher[] = [
  { id: 'TCH-0001', name: 'James Kim', phone: '010-9999-8888', subject: 'English' },
  { id: 'TCH-0002', name: 'Sarah Lee', phone: '010-7777-6666', subject: 'Math' },
];

export const MOCK_COURSES: Course[] = [
  { id: 'CRS-0001', name: '중등 영어 문법', level: 'Intermediate', capacity: 10, baseFee: 350000 },
  { id: 'CRS-0002', name: '초등 사고력 수학', level: 'Basic', capacity: 8, baseFee: 280000 },
];

export const MOCK_CLASSES: ClassInfo[] = [
  { id: 'CLS-0001', courseId: 'CRS-0001', teacherId: 'TCH-0001', days: ['월', '수', '금'], time: '16:00 - 18:00', room: '301호', currentCount: 7 },
  { id: 'CLS-0002', courseId: 'CRS-0002', teacherId: 'TCH-0002', days: ['화', '목'], time: '14:00 - 16:00', room: '205호', currentCount: 5 },
];

// Updated MOCK_REGISTRATIONS to satisfy the Registration type requirements
export const MOCK_REGISTRATIONS: Registration[] = [
  { 
    id: 'REG-0001', 
    studentId: 'STU-0001', 
    studentName: '김철수',
    courseName: '중등 영어 문법',
    courseId: 'CRS-0001', 
    classId: 'CLS-0001', 
    startDate: '2024-01-01', 
    endDate: '2024-12-31', 
    monthlyFee: 350000, 
    discount: 0, 
    status: '활성' 
  },
  // STU-0002 is now Unregistered, so their registration is either past or non-existent in active list
  // Keeping it for history but marked as '등록' or removing it. Let's keep a record but status reflected correctly.
];

export const MOCK_ADMISSIONS: Admission[] = [
  { id: 'ADM-0001', registrationId: 'REG-0001', studentId: 'STU-0001', bookCheck: true, documentCheck: true, orientationDone: true, assignedStudentId: '24-001' },
];

export const MOCK_ATTENDANCE: AttendanceRecord[] = [
  { id: 'ATT-0001', studentId: 'STU-0001', studentName: '김철수', date: '2024-05-20', type: AttendanceType.FUNCTIONAL, status: AttendanceStatus.PRESENT },
  { id: 'ATT-0002', studentId: 'STU-0002', studentName: '이영희', date: '2024-05-20', type: AttendanceType.FUNCTIONAL, status: AttendanceStatus.LATE },
];

export const MOCK_ASSIGNMENTS: Assignment[] = [
  { id: 'ASG-0001', studentId: 'STU-0001', studentName: '김철수', title: 'Chapter 1 Review', status: '제출완료', score: 95, submittedAt: '2024-05-18' },
];

export const MOCK_SCORES: ScoreRecord[] = [
  { id: 'SCR-0001', studentId: 'STU-0001', studentName: '김철수', attendanceScore: 100, assignmentScore: 90, specialScore: 5, totalScore: 98, grade: 'A', updatedAt: '2024-05-20' },
];

export const MOCK_MATERIALS: Material[] = [
  { id: 'MAT-0001', studentId: 'STU-0001', studentName: '김철수', itemName: 'English Grammar Vol.1', status: '수령', receivedDate: '2024-05-01' },
];

export const MOCK_LEADS: Lead[] = [
  { id: 'LED-0001', name: '최강타', phone: '010-4444-4444', source: '인스타그램', notes: '겨울방학 특강 문의', status: LeadStatus.CONSULTING, createdAt: '2024-05-10' },
  { id: 'LED-0002', name: '유재석', phone: '010-5555-5555', source: '지인소개', notes: '레벨테스트 희망', status: LeadStatus.TRIAL, createdAt: '2024-05-12' },
];

export const MOCK_PAYMENTS: Payment[] = [
  // Added studentName to mock data to match interface and UI requirements
  { id: 'PAY-0001', studentId: 'STU-0001', studentName: '김철수', registrationId: 'REG-0001', amount: 350000, date: '2024-05-01', type: '수납', method: '카드', status: '완료' },
  // 이영희 is unpaid/unregistered now
  { id: 'PAY-0002', studentId: 'STU-0002', studentName: '이영희', registrationId: 'REG-0002', amount: 330000, date: '2024-05-02', type: '수납', method: '이체', status: '미납' }, 
];

export const MOCK_BANK_ACCOUNTS = [
  { id: 'BANK-0001', bank: '카카오뱅크', accountNumber: '3333-85-542136', owner: '수강료입금통장', balance: 0 },
  { id: 'BANK-0002', bank: 'KB국민은행', accountNumber: '123-456-78-901', owner: '운영비통장', balance: 1500000 },
];

export const MOCK_APPROVALS: any[] = [
  {
    id: 'APP-0001',
    type: '지출결의서',
    title: '5월 비품 구매 지출결의',
    content: 'A4용지 10박스, 보드마카 등 구매',
    drafterId: 'user@example.com',
    drafterName: '김사원',
    department: '행정팀',
    status: '진행중',
    requestDate: '2024-05-15',
    amount: 150000,
    approvalLine: [
      { userId: 'user@example.com', userName: '김사원', role: '기안자', status: '승인', date: '2024-05-15', step: 1 },
      { userId: 'admin@example.com', userName: '이팀장', role: '검토자', status: '대기', step: 2 },
      { userId: 'super@example.com', userName: '박원장', role: '최종승인자', status: '대기', step: 3 }
    ]
  },
  {
    id: 'APP-0002',
    type: '휴가신청서',
    title: '여름 정기 휴가 신청',
    content: '여름 정기 휴가 3일 사용',
    drafterId: 'admin@example.com',
    drafterName: '이팀장',
    department: '행정팀',
    status: '승인',
    requestDate: '2024-05-10',
    leaveStartDate: '2024-07-20',
    leaveEndDate: '2024-07-22',
    approvalLine: [
      { userId: 'admin@example.com', userName: '이팀장', role: '기안자', status: '승인', date: '2024-05-10', step: 1 },
      { userId: 'super@example.com', userName: '박원장', role: '최종승인자', status: '승인', date: '2024-05-11', step: 2 }
    ]
  }
];
