
import React, { useState, useEffect, useRef } from 'react';
import { io } from '../socketClient';
import { 
  Plus, 
  Search, 
  MessageSquare, 
  Phone, 
  MoreHorizontal, 
  Calendar, 
  RefreshCw, 
  Loader2, 
  X, 
  CheckCircle2, 
  Trash2, 
  Edit3, 
  User, 
  Tag, 
  ChevronRight,
  Info,
  AlertCircle,
  LayoutGrid,
  List,
  Filter,
  ExternalLink,
  ChevronDown,
  CloudUpload
} from 'lucide-react';
import { Lead, LeadStatus } from '../types';
import { sheetService } from '../sheetService';
import { notifyTelegram } from '../telegramNotify';
import { MOCK_LEADS } from '../constants';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import DayFilterBar, { useDayFilter } from '../components/DayFilterBar';
import { dayOf } from '../calendarData';
import LeadBoard, { STAGES, showPhone, stageOf, toward } from '../components/LeadBoard';

const Leads: React.FC = () => {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0); // [신규]
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid'); // 'grid' is Kanban, 'list' is Table

  const [sourceFilter, setSourceFilter] = useState('');
  const [saving, setSaving] = useState<string[]>([]); // 단계를 저장하는 중인 카드
  const [notice, setNotice] = useState<{ text: string; bad?: boolean; undo?: () => void } | null>(null);
  const moving = useRef<Record<string, LeadStatus>>({}); // 아직 저장이 끝나지 않은 단계. 자동 새로고침이 카드를 되돌려 놓지 않게 함
  const queue = useRef<Promise<void>>(Promise.resolve()); // 빠르게 여러 번 옮겨도 순서대로 저장

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), notice.bad ? 9000 : 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    source: '인스타그램',
    notes: '',
    status: LeadStatus.NEW
  });

  const fetchLeads = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    const isConnected = sheetService.isConnected();

    if (isConnected) {
      try {
        const data = await sheetService.fetchTable<any>('Leads', force);
        if (data && Array.isArray(data)) {
          const mapped: Lead[] = data.map((item, index) => {
            const findValue = (keys: string[]) => {
              const match = Object.keys(item).find(k => {
                const cleanK = k.toString().replace(/\s+/g, '').toLowerCase();
                return keys.some(key => cleanK === key.toLowerCase().replace(/\s+/g, ''));
              });
              return match ? String(item[match]).trim() : "";
            };

            const name = findValue(["이름", "성명", "고객명", "상담자", "학생명", "name", "리드명"]);
            const id = findValue(["리드ID", "id", "번호", "리드번호"]) || `L-${index}`;
            const statusVal = findValue(["상태", "status", "단계"]);

            return {
              id,
              name,
              phone: findValue(["전화번호", "연락처", "휴대폰", "phone", "연락"]),
              source: findValue(["유입경로", "경로", "source", "유입", "상담경로"]),
              notes: findValue(["상담메모", "메모", "내용", "상담내용", "notes", "상담내용기록"]),
              status: (statusVal || LeadStatus.NEW) as LeadStatus,
              createdAt: dayOf(findValue(["등록일", "생성일", "날짜", "createdAt", "상담일"])) || new Date().toISOString().split('T')[0]
            };
          }).filter(l => l.name || l.phone); // 최소한 이름이나 전화번호가 있는 유효 데이터만 필터링
          
          setLeads(mapped.map((l) => (moving.current[l.id] ? { ...l, status: moving.current[l.id] } : l)));
        } else if (!silent) {
          setNotice({ text: '상담 목록을 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.', bad: true });
        }
      } catch (err) {
        console.error("Leads fetch error:", err);
      }
    } else {
      setLeads(MOCK_LEADS);
    }
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    fetchLeads();
  }, []);

  useAutoRefresh(fetchLeads, ['Leads']);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setUploadProgress(0);

    const timer = setInterval(() => {
        setUploadProgress(prev => {
            if (prev >= 90) return prev;
            return prev + Math.random() * 15;
        });
    }, 200);

    const isEdit = !!editingLead;
    const leadId = isEdit ? editingLead!.id : `LED-${Date.now().toString().slice(-6)}`;
    const createdAt = isEdit ? editingLead!.createdAt : new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

    const leadData = {
      ...formData,
      id: leadId,
      createdAt
    };

    // Optimistic Update
    if (isEdit) {
      setLeads(prev => prev.map(l => l.id === leadId ? leadData : l));
    } else {
      setLeads(prev => [leadData, ...prev]);
    }

    setIsModalOpen(false);
    setEditingLead(null);

    if (sheetService.isConnected()) {
      try {
        const sheetData = {
          "리드ID": leadId,
          "이름": formData.name,
          "전화번호": formData.phone,
          "유입경로": formData.source,
          "상담메모": formData.notes,
          "상태": formData.status,
          "등록일": createdAt
        };
        const success = await sheetService.sendAction('Leads', isEdit ? 'update' : 'add', sheetData);
        if (success) {
          setUploadProgress(100);
          
          // 텔레그램 알림 (신규 등록인 경우에만)
          if (!isEdit) {
            notifyTelegram('notify-lead', {
              name: formData.name,
              phone: formData.phone,
              source: formData.source,
              status: formData.status
            });
          }

          // 실시간 알림 전송 (신규 등록인 경우에만)
          if (!isEdit && formData.status === '신규') {
            const socket = io();
            socket.emit('crm-notification', {
              type: 'new',
              name: formData.name,
              status: formData.status,
              message: `새로운 신규 상담이 등록되었습니다: ${formData.name}`
            });
          }

          // 데이터 저장 즉시 강제 새로고침
          await fetchLeads(true, true);
        } else {
          setNotice({ text: `${formData.name}님의 상담을 저장하지 못했습니다. 잠시 뒤 다시 해 주세요.`, bad: true });
          await fetchLeads(true, true);
        }
      } catch (err) {
        console.error("Save lead error:", err);
      }
    } else {
        setUploadProgress(100);
    }

    clearInterval(timer);
    setTimeout(() => {
        setLoading(false);
        setUploadProgress(0);
    }, 500);
  };

  const handleDelete = async () => {
    if (!deleteConfirmId) return;
    setLoading(true);
    setUploadProgress(0);
    const timer = setInterval(() => setUploadProgress(p => p < 90 ? p + 10 : p), 100);

    setLeads(prev => prev.filter(l => l.id !== deleteConfirmId)); // Local Update
    setDeleteConfirmId(null);

    if (sheetService.isConnected()) {
      if (!(await sheetService.sendAction('Leads', 'delete', { "리드ID": deleteConfirmId }))) setNotice({ text: '삭제하지 못했습니다. 잠시 뒤 다시 해 주세요.', bad: true });
      setUploadProgress(100);
      await fetchLeads(true, true);
    } else {
      setUploadProgress(100);
    }
    
    clearInterval(timer);
    setTimeout(() => {
        setLoading(false);
        setUploadProgress(0);
    }, 500);
  };

  /** 단계 옮기기. 화면을 먼저 바꾸고 뒤에서 저장하며, 저장하지 못하면 제자리로 돌려놓음 */
  const moveLead = (lead: Lead, to: LeadStatus, undoing = false) => {
    const from = stageOf(lead);
    if (from === to) return;
    const place = (status: LeadStatus) => setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, status } : l));
    place(to);
    setNotice({ text: undoing ? `${lead.name}님을 ${toward(to)} 되돌렸습니다.` : `${lead.name}님을 ${toward(to)} 옮겼습니다.`, undo: undoing ? undefined : () => moveLead({ ...lead, status: to }, from, true) });
    if (!sheetService.isConnected()) return;

    moving.current[lead.id] = to;
    setSaving(prev => [...prev, lead.id]);
    queue.current = queue.current.then(async () => {
      const done = await sheetService.sendAction('Leads', 'update', { "리드ID": lead.id, "상태": to });
      setSaving(prev => { const i = prev.indexOf(lead.id); return prev.filter((_, n) => n !== i); });
      if (!done) {
        if (moving.current[lead.id] === to) { delete moving.current[lead.id]; place(from); }
        setNotice({ text: `${lead.name}님의 단계를 저장하지 못해 ${toward(from)} 돌려놓았습니다. 잠시 뒤 다시 옮겨 주세요.`, bad: true });
        return;
      }
      // 저장 직전에 시작된 새로고침이 옛 단계를 가져와도 잠깐은 새 단계를 지킴
      setTimeout(() => { if (moving.current[lead.id] === to) delete moving.current[lead.id]; }, 8000);
      if (!undoing) io().emit('crm-notification', { type: 'status_change', name: lead.name, status: to, message: `상담 상태가 변경되었습니다: ${lead.name} -> ${to}` });
    }).catch((e) => console.error('Move lead error:', e));
  };

  const openForm = (lead: Lead | null, status: LeadStatus = LeadStatus.NEW) => {
    setEditingLead(lead);
    setFormData(lead ? { name: lead.name, phone: showPhone(lead.phone), source: lead.source, notes: lead.notes, status: stageOf(lead) } : { name: '', phone: '', source: '인스타그램', notes: '', status });
    setIsModalOpen(true);
  };
  const sources = [...new Set(leads.map(l => l.source).filter(Boolean))].sort();
  const digits = searchTerm.replace(/\D/g, '');

  const { day: onlyDay, clear: showAll } = useDayFilter();
  const dayLeads = onlyDay ? leads.filter(l => l.name && l.createdAt === onlyDay) : leads;
  const filteredLeads = dayLeads.filter(l => !sourceFilter || l.source === sourceFilter).filter(l => 
    (l.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
    (l.phone || '').includes(searchTerm) || (digits.length > 2 && showPhone(l.phone).replace(/\D/g, '').includes(digits)) ||
    (l.notes || '').toLowerCase().includes(searchTerm.toLowerCase())
  ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const getSourceBadgeColor = (source: string) => {
    switch(source) {
      case '인스타그램': return 'bg-pink-50 text-pink-600 border-pink-100';
      case '지인소개': return 'bg-emerald-50 text-emerald-600 border-emerald-100';
      case '블로그': return 'bg-green-50 text-green-600 border-green-100';
      default: return 'bg-slate-50 text-slate-500 border-slate-100';
    }
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-right-4 duration-500 pb-20 relative">
      
      {/* [수정] Progress Bar Modal Overlay */}
      {loading && (
        <div className="fixed inset-0 z-[300] bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center animate-in fade-in duration-200">
          <div className="bg-white p-8 rounded-[2.5rem] shadow-2xl border border-slate-100 w-full max-w-sm flex flex-col items-center gap-6">
            <div className="relative">
                <div className="w-24 h-24 rounded-full border-4 border-slate-100 flex items-center justify-center">
                    <CloudUpload size={40} className={`text-blue-600 ${uploadProgress < 100 ? 'animate-bounce' : ''}`} />
                </div>
                <svg className="absolute top-0 left-0 w-24 h-24 transform -rotate-90">
                    <circle 
                        cx="48" cy="48" r="44" 
                        fill="transparent" 
                        stroke="#2563eb" 
                        strokeWidth="4" 
                        strokeDasharray="276.46" 
                        strokeDashoffset={276.46 - (276.46 * uploadProgress) / 100}
                        className="transition-all duration-300 ease-out"
                    />
                </svg>
            </div>
            
            <div className="w-full space-y-2 text-center">
                <h3 className="text-xl font-black text-slate-800 tracking-tight">
                    {uploadProgress < 100 ? '데이터 동기화 중...' : '완료되었습니다!'}
                </h3>
                <p className="text-xs font-bold text-slate-400">
                    클라우드 서버에 안전하게 저장하고 있습니다.<br/>({Math.round(uploadProgress)}%)
                </p>
            </div>

            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div 
                    className="h-full bg-blue-600 transition-all duration-300 ease-out"
                    style={{ width: `${uploadProgress}%` }}
                ></div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight">CRM관리</h1>
          <p className="text-slate-500 font-medium mt-1 text-sm sm:text-base break-keep">카드를 끌어 다음 단계로 옮기세요. 휴대폰에서는 카드 아래의 단계에서 고릅니다.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* 뷰 모드 전환 버튼 */}
          <div className="flex bg-white border border-slate-200 rounded-xl p-1 shadow-sm mr-1 sm:mr-2 shrink-0">
            <button 
              onClick={() => setViewMode('grid')}
              className={`p-2 rounded-lg transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
              title="칸반 보드로 보기"
            >
              <LayoutGrid size={18} />
            </button>
            <button 
              onClick={() => setViewMode('list')}
              className={`p-2 rounded-lg transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
              title="리스트 보기"
            >
              <List size={18} />
            </button>
          </div>
          
          <button onClick={() => fetchLeads(true)} className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 transition-all shadow-sm active:scale-95 shrink-0">
            <RefreshCw size={20} className={loading && uploadProgress === 0 ? 'animate-spin' : ''} />
          </button>
          <button 
            onClick={() => openForm(null)}
            className="bg-blue-600 text-white px-4 sm:px-5 py-2.5 rounded-xl font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all flex items-center gap-1.5 sm:gap-2 active:scale-95 flex-1 sm:flex-none justify-center shrink-0 text-xs sm:text-sm"
          >
            <Plus size={18} className="shrink-0" />
            <span className="whitespace-nowrap">상담등록</span>
          </button>
        </div>
      </div>

      <DayFilterBar day={onlyDay} what="등록한 상담" count={dayLeads.length} onClear={showAll} />
      <div className="flex flex-col sm:flex-row gap-3">
      <div className="relative flex-1">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
        <input 
          type="text" 
          placeholder="리드 이름, 연락처, 상담 메모 내용으로 통합 검색..." 
          className="w-full pl-12 pr-4 py-3.5 bg-white border border-slate-100 rounded-2xl text-sm focus:ring-2 focus:ring-blue-500 shadow-sm outline-none transition-all [ime-mode:active]"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>
        <select aria-label="유입경로로 골라 보기" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="px-4 py-3.5 bg-white border border-slate-100 rounded-2xl text-sm font-bold text-slate-700 shadow-sm cursor-pointer">
          <option value="">모든 유입경로</option>
          {sources.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>

      {viewMode === 'grid' ? (
        <LeadBoard
          leads={filteredLeads}
          saving={saving}
          filtered={!!searchTerm || !!sourceFilter || !!onlyDay}
          onMove={moveLead}
          onEdit={(lead) => openForm(lead)}
          onDelete={setDeleteConfirmId}
          onAdd={(status) => openForm(null, status)}
        />
      ) : (
        /* --- 리스트 (테이블) 보기 --- */
        <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm overflow-hidden animate-in fade-in">
          <div className="overflow-x-auto">
            <table className="w-full text-left whitespace-nowrap">
              <thead>
                <tr className="bg-slate-50/50 text-slate-400 text-[11px] font-black uppercase tracking-[0.2em] border-b border-slate-100">
                  <th className="px-8 py-5">고객명 / ID</th>
                  <th className="px-6 py-5">연락처</th>
                  <th className="px-6 py-5">유입경로</th>
                  <th className="px-6 py-5">현재단계</th>
                  <th className="px-6 py-5">상담메모</th>
                  <th className="px-6 py-5">등록일</th>
                  <th className="px-8 py-5 text-center">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredLeads.length > 0 ? filteredLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/50 transition-colors group">
                    <td className="px-8 py-5">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl font-black text-xs">
                          {lead.name ? lead.name.charAt(0) : 'L'}
                        </div>
                        <div>
                          <p className="font-black text-slate-800 text-sm">{lead.name || '미기입'}</p>
                          <p className="text-[10px] font-mono font-bold text-slate-300 uppercase tracking-tighter">ID: {lead.id}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-5 font-bold text-slate-600 text-sm">{showPhone(lead.phone)}</td>
                    <td className="px-6 py-5">
                      <span className={`px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wider ${getSourceBadgeColor(lead.source)}`}>
                        {lead.source}
                      </span>
                    </td>
                    <td className="px-6 py-5">
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-700">
                        <i className={`w-2.5 h-2.5 rounded-full ${STAGES.find((x) => x.id === stageOf(lead))!.dot}`} />{stageOf(lead)}
                      </span>
                    </td>
                    <td className="px-6 py-5">
                      <p className="text-xs text-slate-500 font-medium line-clamp-1 max-w-[200px]">{lead.notes || '-'}</p>
                    </td>
                    <td className="px-6 py-5 text-xs font-bold text-slate-400">{lead.createdAt}</td>
                    <td className="px-8 py-5 text-center">
                      <div className="flex justify-center items-center gap-2">
                        <button 
                          onClick={() => openForm(lead)}
                          className="p-2 text-slate-300 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all"
                        >
                          <Edit3 size={18} />
                        </button>
                        <button 
                          onClick={() => setDeleteConfirmId(lead.id)}
                          className="p-2 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={7} className="px-8 py-20 text-center text-slate-300 font-bold italic">
                      검색된 상담 내역이 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 모달 창 (신규/수정 폼) */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden animate-in zoom-in-95 border border-slate-100">
            <div className="px-8 py-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h2 className="text-xl font-black text-slate-800 tracking-tight">{editingLead ? '상담 정보 수정' : '신규 상담등록'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-2 text-slate-400 hover:bg-white rounded-xl transition-all"><X size={20} /></button>
            </div>
            <form onSubmit={handleSave} className="p-8 space-y-5">
              <div className="grid grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">고객 성함 <span className="text-rose-500 font-black">*</span></label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300" size={18} />
                    <input 
                      required
                      type="text"
                      className="w-full pl-11 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-black text-slate-700 shadow-inner outline-none focus:ring-2 focus:ring-blue-500 transition-all [ime-mode:active]"
                      placeholder="상담자 이름"
                      value={formData.name}
                      onChange={(e) => setFormData({...formData, name: e.target.value})}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">연락처 <span className="text-rose-500 font-black">*</span></label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300" size={18} />
                    <input 
                      required
                      type="tel"
                      placeholder="010-0000-0000"
                      className="w-full pl-11 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-black text-slate-700 shadow-inner outline-none focus:ring-2 focus:ring-blue-500 transition-all [ime-mode:inactive]"
                      value={formData.phone}
                      onChange={(e) => setFormData({...formData, phone: e.target.value})}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">유입 경로</label>
                  <div className="relative">
                    <select 
                      className="w-full px-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-black text-slate-700 outline-none shadow-sm cursor-pointer appearance-none [ime-mode:active]"
                      value={formData.source}
                      onChange={(e) => setFormData({...formData, source: e.target.value})}
                    >
                      <option value="인스타그램">인스타그램</option>
                      <option value="지인소개">지인소개</option>
                      <option value="블로그">블로그</option>
                      <option value="현수막/전단지">현수막/전단지</option>
                      <option value="검색엔진">검색엔진</option>
                      <option value="기타">기타</option>
                    </select>
                    <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">현재 상태</label>
                  <div className="relative">
                    <select 
                      className="w-full px-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-black text-slate-700 outline-none shadow-sm cursor-pointer appearance-none [ime-mode:active]"
                      value={formData.status}
                      onChange={(e) => setFormData({...formData, status: e.target.value as LeadStatus})}
                    >
                      {Object.values(LeadStatus).map(status => <option key={status} value={status}>{status}</option>)}
                    </select>
                    <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">상담 메모</label>
                <textarea 
                  rows={4}
                  className="w-full px-5 py-4 bg-slate-50 border-none rounded-[1.5rem] text-sm font-bold text-slate-700 shadow-inner outline-none focus:ring-2 focus:ring-blue-500 resize-none leading-relaxed [ime-mode:active]"
                  placeholder="관심 과목, 방문 가능 일시, 특이사항 등을 상세히 기록하세요."
                  value={formData.notes}
                  onChange={(e) => setFormData({...formData, notes: e.target.value})}
                />
              </div>

              <div className="flex items-start gap-3 bg-blue-50/50 p-4 rounded-2xl border border-blue-100 mt-4">
                <div className="flex items-center h-5 mt-0.5">
                  <input 
                    id="consent-lead" 
                    type="checkbox" 
                    required
                    className="w-4 h-4 text-blue-600 bg-white border-slate-300 rounded focus:ring-blue-500 focus:ring-2 cursor-pointer"
                  />
                </div>
                <div className="flex flex-col">
                  <label htmlFor="consent-lead" className="text-sm font-bold text-slate-700 cursor-pointer">
                    개인 정보 수집 및 이용에 동의합니다. <span className="text-rose-500">*</span>
                  </label>
                  <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">
                    수집항목: 이름, 연락처 등<br/>
                    수집목적: 상담 진행 및 안내 사항 전달
                  </p>
                </div>
              </div>

              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black transition-all active:scale-95 text-sm uppercase tracking-widest">취소</button>
                <button type="submit" disabled={loading} className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-black shadow-xl flex items-center justify-center gap-2 transition-all active:scale-95 shadow-blue-100 text-sm uppercase tracking-widest">
                  <CheckCircle2 size={18} />
                  저장
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {notice && (
        <div role="status" className={`fixed left-1/2 -translate-x-1/2 bottom-24 lg:bottom-8 z-[110] w-max max-w-[calc(100vw-32px)] flex items-center gap-4 pl-5 pr-2 py-2 rounded-xl shadow-xl text-white text-sm font-bold ${notice.bad ? 'bg-rose-700' : 'bg-slate-800'}`}>
          <span className="py-2 break-keep">{notice.text}</span>
          {notice.undo && <button type="button" onClick={notice.undo} className="px-3 py-2 rounded-lg text-amber-300 hover:bg-white/10 shrink-0">되돌리기</button>}
          <button type="button" onClick={() => setNotice(null)} aria-label="알림 닫기" className="p-2 rounded-lg hover:bg-white/10 shrink-0"><X size={16} /></button>
        </div>
      )}

      {/* 삭제 확인 모달 */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-sm:max-w-xs max-w-sm rounded-[2.5rem] p-8 text-center space-y-6 animate-in zoom-in-95 shadow-2xl border border-slate-100">
            <div className="w-20 h-20 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border-4 border-rose-100 shadow-inner">
              <Trash2 size={40} />
            </div>
            <div>
              <h3 className="text-xl font-black text-slate-800 tracking-tight">상담 정보를 삭제하시겠습니까?</h3>
              <p className="text-slate-500 mt-2 text-sm leading-relaxed px-4 font-medium">삭제된 상담 기록은 구글 시트에서도 제거되며 복구가 불가능합니다.</p>
            </div>
            <div className="flex gap-3 pt-2">
              <button onClick={() => setDeleteConfirmId(null)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black active:scale-95 text-sm uppercase tracking-widest">취소</button>
              <button onClick={handleDelete} className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-black hover:bg-rose-700 transition-all active:scale-95 shadow-lg shadow-rose-100 text-sm uppercase tracking-widest">삭제</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Leads;
