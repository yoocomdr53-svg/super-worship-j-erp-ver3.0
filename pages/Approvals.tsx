import React, { useState, useEffect } from 'react';
import { io } from '../socketClient';
import { 
  FileSignature, 
  Plus, 
  Search, 
  CheckCircle, 
  XCircle, 
  Clock, 
  FileText,
  User as UserIcon,
  Calendar,
  ChevronRight,
  AlertCircle
} from 'lucide-react';
import { User, ApprovalDocument, ApprovalType, ApprovalStatus, ApprovalLine } from '../types';
import { MOCK_APPROVALS } from '../constants';
import { sheetService } from '../sheetService';

interface ApprovalsProps {
  user: User;
}

const Modal = ({ isOpen, onClose, title, size = 'md', children }: any) => {
  if (!isOpen) return null;
  const sizeClass = size === 'lg' ? 'max-w-3xl' : 'max-w-md';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className={`bg-white w-full ${sizeClass} rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]`}>
        <div className="flex justify-between items-center p-4 border-b border-slate-200">
          <h3 className="text-lg font-bold text-slate-800">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors">
            <XCircle size={24} />
          </button>
        </div>
        <div className="p-6 overflow-y-auto custom-scrollbar">
          {children}
        </div>
      </div>
    </div>
  );
};

const Approvals: React.FC<ApprovalsProps> = ({ user }) => {
  const [activeTab, setActiveTab] = useState<'received' | 'sent'>('received');
  const [approvals, setApprovals] = useState<ApprovalDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modal states
  const [isDraftModalOpen, setIsDraftModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedApproval, setSelectedApproval] = useState<ApprovalDocument | null>(null);

  // New Draft Form State
  const [draftType, setDraftType] = useState<ApprovalType>('일반품의서');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftAmount, setDraftAmount] = useState<number>(0);
  const [draftLeaveStart, setDraftLeaveStart] = useState('');
  const [draftLeaveEnd, setDraftLeaveEnd] = useState('');
  
  // Approval Line (Mocked users for selection)
  const [availableUsers, setAvailableUsers] = useState<User[]>([]);
  const [selectedReviewer, setSelectedReviewer] = useState('');
  const [selectedApprover, setSelectedApprover] = useState('');

  const fetchApprovals = async () => {
    setLoading(true);
    try {
      // In a real app, we would fetch from sheetService.
      // For now, we use MOCK_APPROVALS and any cached ones if we implement saving.
      const cached = await sheetService.fetchTable<ApprovalDocument>('Approvals');
      if (cached && cached.length > 0) {
        // Parse approvalLine if it's a string from sheets
        const parsed = cached.map(app => ({
          ...app,
          approvalLine: typeof app.approvalLine === 'string' ? JSON.parse(app.approvalLine) : app.approvalLine
        }));
        setApprovals(parsed);
      } else {
        setApprovals(MOCK_APPROVALS);
      }

      // Fetch users for approval line selection
      const users = await sheetService.fetchTable<User>('User_Master');
      if (users) {
        setAvailableUsers(users.filter(u => u.status !== '비활성' && u.email !== user.email));
      } else {
        // Mock users
        setAvailableUsers([
          { email: 'admin@example.com', name: '이팀장', role: 'Admin', department: '행정팀', status: '활성' },
          { email: 'super@example.com', name: '박원장', role: 'SuperAdmin', department: '경영진', status: '활성' }
        ]);
      }
    } catch (error) {
      console.error('Failed to fetch approvals', error);
      setApprovals(MOCK_APPROVALS);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApprovals();
  }, []);

  const handleCreateDraft = async () => {
    if (!draftTitle.trim() || !draftContent.trim()) {
      alert('제목과 내용을 입력해주세요.');
      return;
    }

    if (!selectedApprover) {
      alert('최종 승인자를 선택해주세요.');
      return;
    }

    const approverUser = availableUsers.find(u => u.email === selectedApprover);
    const reviewerUser = availableUsers.find(u => u.email === selectedReviewer);

    const newApprovalLine: ApprovalLine[] = [
      { userId: user.email, userName: user.name, role: '기안자', status: '승인', date: new Date().toISOString().split('T')[0], step: 1 }
    ];

    let currentStep = 2;
    if (reviewerUser) {
      newApprovalLine.push({ userId: reviewerUser.email, userName: reviewerUser.name, role: '검토자', status: '대기', step: currentStep++ });
    }
    if (approverUser) {
      newApprovalLine.push({ userId: approverUser.email, userName: approverUser.name, role: '최종승인자', status: '대기', step: currentStep });
    }

    const newDoc: ApprovalDocument = {
      id: `APP-${Date.now()}`,
      type: draftType,
      title: draftTitle,
      content: draftContent,
      drafterId: user.email,
      drafterName: user.name,
      department: user.department || '부서미지정',
      status: '진행중',
      requestDate: new Date().toISOString().split('T')[0],
      approvalLine: newApprovalLine,
      ...(draftType === '지출결의서' && { amount: draftAmount }),
      ...(draftType === '휴가신청서' && { leaveStartDate: draftLeaveStart, leaveEndDate: draftLeaveEnd })
    };

    // Save to state
    const updatedApprovals = [newDoc, ...approvals];
    setApprovals(updatedApprovals);

    // Save to sheet (mock)
    const sheetData = {
      ...newDoc,
      approvalLine: JSON.stringify(newDoc.approvalLine)
    };
    await sheetService.sendAction('Approvals', 'add', sheetData);

    // 실시간 알림 전송
    const socket = io();
    socket.emit('approval-notification', {
      type: 'new',
      title: newDoc.title,
      drafter: newDoc.drafterName,
      recipients: newDoc.approvalLine.filter(l => l.role !== '기안자').map(l => l.userId),
      message: `새로운 전자결재 기안이 상신되었습니다: ${newDoc.title}`
    });

    setIsDraftModalOpen(false);
    setDraftTitle('');
    setDraftContent('');
    setDraftAmount(0);
    setDraftLeaveStart('');
    setDraftLeaveEnd('');
    setSelectedReviewer('');
    setSelectedApprover('');
    setActiveTab('sent');
  };

  const handleApproveReject = async (docId: string, action: '승인' | '반려', comment: string = '') => {
    const updatedApprovals = approvals.map(doc => {
      if (doc.id !== docId) return doc;

      let newDocStatus = doc.status;
      const newApprovalLine = doc.approvalLine.map(line => {
        if (line.userId === user.email && line.status === '대기') {
          return { ...line, status: action, date: new Date().toISOString().split('T')[0], comment };
        }
        return line;
      });

      if (action === '반려') {
        newDocStatus = '반려';
      } else {
        // Check if all steps are approved
        const allApproved = newApprovalLine.every(line => line.status === '승인');
        if (allApproved) {
          newDocStatus = '승인';
        }
      }

      return { ...doc, status: newDocStatus, approvalLine: newApprovalLine };
    });

    setApprovals(updatedApprovals);
    setIsDetailModalOpen(false);

    // Update sheet
    const updatedDoc = updatedApprovals.find(d => d.id === docId);
    if (updatedDoc) {
      await sheetService.sendAction('Approvals', 'update', {
        ...updatedDoc,
        approvalLine: JSON.stringify(updatedDoc.approvalLine)
      });

      // 실시간 알림 전송
      const socket = io();
      socket.emit('approval-notification', {
        type: 'status_change',
        title: updatedDoc.title,
        status: updatedDoc.status,
        drafterId: updatedDoc.drafterId,
        message: `전자결재 문서가 ${action}되었습니다: ${updatedDoc.title}`
      });
    }
  };

  const filteredApprovals = approvals.filter(app => {
    const matchesSearch = app.title.includes(searchTerm) || app.drafterName.includes(searchTerm);
    if (!matchesSearch) return false;

    if (activeTab === 'sent') {
      return app.drafterId === user.email;
    } else {
      // Received: I am in the approval line, not the drafter, and it's my turn or I already processed it
      const myLine = app.approvalLine.find(line => line.userId === user.email && line.role !== '기안자');
      if (!myLine) return false;
      
      // Check if it's my turn (previous steps must be approved)
      const previousStepsApproved = app.approvalLine
        .filter(line => line.step < myLine.step)
        .every(line => line.status === '승인');
        
      return previousStepsApproved || myLine.status !== '대기';
    }
  });

  const getStatusBadge = (status: ApprovalStatus) => {
    switch (status) {
      case '승인': return <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded-md text-xs font-bold flex items-center gap-1"><CheckCircle size={12}/>승인</span>;
      case '반려': return <span className="px-2 py-1 bg-rose-100 text-rose-700 rounded-md text-xs font-bold flex items-center gap-1"><XCircle size={12}/>반려</span>;
      case '진행중': return <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-md text-xs font-bold flex items-center gap-1"><Clock size={12}/>진행중</span>;
      default: return <span className="px-2 py-1 bg-slate-100 text-slate-700 rounded-md text-xs font-bold flex items-center gap-1"><Clock size={12}/>대기</span>;
    }
  };

  return (
    <div className="p-4 lg:p-8 max-w-7xl mx-auto space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <FileSignature className="text-blue-600" />
            전자결재
          </h1>
          <p className="text-sm text-slate-500 mt-1">기안 작성 및 결재 문서를 관리합니다.</p>
        </div>
        <button 
          onClick={() => setIsDraftModalOpen(true)}
          className="bg-blue-600 text-white px-4 py-2 rounded-xl font-bold hover:bg-blue-700 transition-colors flex items-center gap-2 shadow-sm"
        >
          <Plus size={18} />
          새 기안 작성
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col h-[calc(100vh-200px)] min-h-[500px]">
        <div className="border-b border-slate-200 p-4 flex flex-col sm:flex-row gap-4 justify-between items-center bg-slate-50/50">
          <div className="flex bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
            <button
              onClick={() => setActiveTab('received')}
              className={`flex-1 sm:flex-none px-6 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'received' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              결재 수신함
            </button>
            <button
              onClick={() => setActiveTab('sent')}
              className={`flex-1 sm:flex-none px-6 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'sent' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              내 기안함
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text" 
              placeholder="제목, 기안자 검색" 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 custom-scrollbar">
          {loading ? (
            <div className="flex justify-center items-center h-full text-slate-400">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            </div>
          ) : filteredApprovals.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 space-y-3">
              <FileText size={48} className="text-slate-300" />
              <p className="font-medium">해당하는 결재 문서가 없습니다.</p>
            </div>
          ) : (
            <div className="grid gap-3">
              {filteredApprovals.map(doc => {
                const myLine = doc.approvalLine.find(l => l.userId === user.email);
                const isMyTurn = myLine && myLine.status === '대기' && doc.approvalLine.filter(l => l.step < myLine.step).every(l => l.status === '승인');

                return (
                  <div 
                    key={doc.id} 
                    onClick={() => { setSelectedApproval(doc); setIsDetailModalOpen(true); }}
                    className={`bg-white border p-4 rounded-xl cursor-pointer transition-all hover:shadow-md flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between ${isMyTurn ? 'border-blue-300 bg-blue-50/30' : 'border-slate-200 hover:border-blue-200'}`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] font-bold px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md border border-slate-200">{doc.type}</span>
                        {isMyTurn && <span className="text-[10px] font-bold px-2 py-0.5 bg-rose-100 text-rose-600 rounded-md border border-rose-200 animate-pulse">결재요망</span>}
                      </div>
                      <h3 className="font-bold text-slate-800 text-base truncate">{doc.title}</h3>
                      <div className="flex items-center gap-3 mt-2 text-xs text-slate-500">
                        <span className="flex items-center gap-1"><UserIcon size={12}/> {doc.drafterName} ({doc.department})</span>
                        <span className="flex items-center gap-1"><Calendar size={12}/> {doc.requestDate}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="flex items-center gap-1">
                        {doc.approvalLine.map((line, idx) => (
                          <React.Fragment key={idx}>
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold border ${line.status === '승인' ? 'bg-emerald-100 border-emerald-200 text-emerald-700' : line.status === '반려' ? 'bg-rose-100 border-rose-200 text-rose-700' : 'bg-slate-100 border-slate-200 text-slate-400'}`} title={`${line.userName} (${line.status})`}>
                              {line.userName.charAt(0)}
                            </div>
                            {idx < doc.approvalLine.length - 1 && <ChevronRight size={12} className="text-slate-300" />}
                          </React.Fragment>
                        ))}
                      </div>
                      <div className="w-20 flex justify-end">
                        {getStatusBadge(doc.status)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* New Draft Modal */}
      <Modal isOpen={isDraftModalOpen} onClose={() => setIsDraftModalOpen(false)} title="새 기안 작성" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">결재 양식</label>
              <select 
                value={draftType} 
                onChange={(e) => setDraftType(e.target.value as ApprovalType)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white transition-colors"
              >
                <option value="일반품의서">일반품의서</option>
                <option value="지출결의서">지출결의서</option>
                <option value="휴가신청서">휴가신청서</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">기안일</label>
              <input type="date" value={new Date().toISOString().split('T')[0]} readOnly className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm text-slate-500" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">제목</label>
            <input 
              type="text" 
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="결재 문서 제목을 입력하세요"
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white transition-colors"
            />
          </div>

          {draftType === '지출결의서' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">지출 금액 (원)</label>
              <input 
                type="number" 
                value={draftAmount || ''}
                onChange={(e) => setDraftAmount(Number(e.target.value))}
                placeholder="0"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white transition-colors"
              />
            </div>
          )}

          {draftType === '휴가신청서' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">휴가 시작일</label>
                <input 
                  type="date" 
                  value={draftLeaveStart}
                  onChange={(e) => setDraftLeaveStart(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">휴가 종료일</label>
                <input 
                  type="date" 
                  value={draftLeaveEnd}
                  onChange={(e) => setDraftLeaveEnd(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white transition-colors"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">상세 내용</label>
            <textarea 
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              placeholder="결재 요청 상세 내용을 입력하세요"
              rows={5}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white transition-colors resize-none"
            />
          </div>

          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
            <h4 className="text-xs font-bold text-slate-800 mb-3 flex items-center gap-2"><UserIcon size={14}/> 결재선 지정</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">기안자 (1단계)</label>
                <div className="p-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 font-medium">
                  {user.name}
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">중간 검토자 (2단계 - 선택)</label>
                <select 
                  value={selectedReviewer}
                  onChange={(e) => setSelectedReviewer(e.target.value)}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-sm"
                >
                  <option value="">선택 안함</option>
                  {availableUsers.map(u => (
                    <option key={u.email} value={u.email}>{u.name} ({u.role})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">최종 승인자 (필수)</label>
                <select 
                  value={selectedApprover}
                  onChange={(e) => setSelectedApprover(e.target.value)}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-sm"
                >
                  <option value="">선택하세요</option>
                  {availableUsers.filter(u => u.email !== selectedReviewer).map(u => (
                    <option key={u.email} value={u.email}>{u.name} ({u.role})</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <button onClick={() => setIsDraftModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-500 hover:bg-slate-100 rounded-xl transition-colors">취소</button>
            <button onClick={handleCreateDraft} className="px-4 py-2 text-sm font-bold bg-blue-600 text-white hover:bg-blue-700 rounded-xl transition-colors shadow-sm">기안 상신</button>
          </div>
        </div>
      </Modal>

      {/* Detail Modal */}
      <Modal isOpen={isDetailModalOpen} onClose={() => setIsDetailModalOpen(false)} title="결재 문서 상세" size="lg">
        {selectedApproval && (
          <div className="space-y-6">
            <div className="flex justify-between items-start">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-bold px-2 py-1 bg-slate-100 text-slate-600 rounded-md border border-slate-200">{selectedApproval.type}</span>
                  {getStatusBadge(selectedApproval.status)}
                </div>
                <h2 className="text-xl font-bold text-slate-800">{selectedApproval.title}</h2>
              </div>
              <div className="text-right text-sm text-slate-500">
                <p>문서번호: {selectedApproval.id}</p>
                <p>기안일: {selectedApproval.requestDate}</p>
              </div>
            </div>

            <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
              <h4 className="text-xs font-bold text-slate-500 mb-3 uppercase tracking-wider">결재선</h4>
              <div className="flex items-center gap-4 overflow-x-auto pb-2">
                {selectedApproval.approvalLine.map((line, idx) => (
                  <div key={idx} className="flex items-center gap-4 shrink-0">
                    <div className="flex flex-col items-center">
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center text-lg font-bold border-2 mb-1 ${line.status === '승인' ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : line.status === '반려' ? 'bg-rose-50 border-rose-200 text-rose-600' : 'bg-white border-slate-200 text-slate-400'}`}>
                        {line.userName.charAt(0)}
                      </div>
                      <span className="text-xs font-bold text-slate-700">{line.userName}</span>
                      <span className="text-[10px] text-slate-500">{line.role}</span>
                      <span className={`text-[10px] font-bold mt-1 ${line.status === '승인' ? 'text-emerald-600' : line.status === '반려' ? 'text-rose-600' : 'text-slate-400'}`}>{line.status}</span>
                      {line.date && <span className="text-[9px] text-slate-400">{line.date}</span>}
                    </div>
                    {idx < selectedApproval.approvalLine.length - 1 && <ChevronRight size={20} className="text-slate-300" />}
                  </div>
                ))}
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-slate-50 px-4 py-2 border-b border-slate-200">
                <h4 className="text-xs font-bold text-slate-700">기안 상세 내용</h4>
              </div>
              <div className="p-4 space-y-4 text-sm text-slate-700">
                <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3 rounded-lg">
                  <div><span className="text-slate-500 font-medium mr-2">기안자:</span> {selectedApproval.drafterName} ({selectedApproval.department})</div>
                  {selectedApproval.amount !== undefined && <div><span className="text-slate-500 font-medium mr-2">지출 금액:</span> {selectedApproval.amount.toLocaleString()}원</div>}
                  {selectedApproval.leaveStartDate && <div><span className="text-slate-500 font-medium mr-2">휴가 기간:</span> {selectedApproval.leaveStartDate} ~ {selectedApproval.leaveEndDate}</div>}
                </div>
                <div className="whitespace-pre-wrap min-h-[100px] p-2">
                  {selectedApproval.content}
                </div>
              </div>
            </div>

            {/* Action Area (Only if it's my turn) */}
            {(() => {
              const myLine = selectedApproval.approvalLine.find(l => l.userId === user.email);
              const isMyTurn = myLine && myLine.status === '대기' && selectedApproval.approvalLine.filter(l => l.step < myLine.step).every(l => l.status === '승인');
              
              if (isMyTurn && selectedApproval.status === '진행중') {
                return (
                  <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 mt-6">
                    <h4 className="text-sm font-bold text-blue-800 mb-2 flex items-center gap-2"><AlertCircle size={16}/> 결재 처리</h4>
                    <textarea 
                      id="approvalComment"
                      placeholder="결재 의견을 입력하세요 (선택사항)"
                      className="w-full p-3 bg-white border border-blue-200 rounded-xl text-sm mb-3 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      rows={2}
                    />
                    <div className="flex gap-2 justify-end">
                      <button 
                        onClick={() => handleApproveReject(selectedApproval.id, '반려', (document.getElementById('approvalComment') as HTMLTextAreaElement).value)}
                        className="px-4 py-2 bg-white border border-rose-200 text-rose-600 font-bold rounded-xl hover:bg-rose-50 transition-colors"
                      >
                        반려
                      </button>
                      <button 
                        onClick={() => handleApproveReject(selectedApproval.id, '승인', (document.getElementById('approvalComment') as HTMLTextAreaElement).value)}
                        className="px-6 py-2 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition-colors shadow-sm"
                      >
                        승인
                      </button>
                    </div>
                  </div>
                );
              }
              return null;
            })()}

          </div>
        )}
      </Modal>
    </div>
  );
};

export default Approvals;
