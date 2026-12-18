
import React, { useState, useEffect } from 'react';
import { 
  Coins, 
  Plus, 
  RefreshCw, 
  Trash2, 
  Edit3, 
  CheckCircle2, 
  X, 
  AlertCircle,
  Hash,
  Loader2,
  Tag,
  Calendar
} from 'lucide-react';
import { sheetService } from '../sheetService';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

interface FeeDefinition {
  id: string;
  name: string;
  amount: number;
  category: string;
  startDate: string;
  endDate: string;
}

const FeeManagement: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [fees, setFees] = useState<FeeDefinition[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingFee, setEditingFee] = useState<FeeDefinition | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    amount: '',
    category: '개인',
    startDate: new Date().toISOString().split('T')[0],
    endDate: '2025-12-31'
  });

  const fetchFees = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    const isConnected = sheetService.isConnected();
    
    if (isConnected) {
      try {
        const data = await sheetService.fetchTable<any>('Fees', force);
        if (data && Array.isArray(data)) {
          // 데이터 유실 방지를 위한 엄격한 키값 검사 및 정규화
          const mapped = data.map(item => {
            const id = String(item["항목ID"] || item.id || "");
            const name = String(item["수강명칭"] || item["수강료명"] || item.name || "");
            
            if (!id && !name) return null; // 빈 행 무시

            return {
              id,
              name,
              amount: Number(String(item["기본수강료"] || item["금액"] || item.amount || "0").replace(/[^0-9.-]+/g, "")),
              category: String(item["카테고리"] || item["분류"] || item.category || "개인"),
              startDate: String(item["시작날짜"] || item.startDate || ""),
              endDate: String(item["종료날짜"] || item.endDate || "")
            };
          }).filter(Boolean) as FeeDefinition[];
          
          setFees(mapped);
        } else {
          setFees([]);
        }
      } catch (err) {
        console.error("Fetch Fees error:", err);
      }
    } else {
      setFees([
        { id: 'F-1', name: '26년CBN찬양학교', amount: 150000, category: '개인', startDate: '2024-01-01', endDate: '2025-12-31' },
        { id: 'F-2', name: '26년CBN찬양학교', amount: 130000, category: '단체', startDate: '2024-01-01', endDate: '2025-12-31' }
      ]);
    }
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    fetchFees();
  }, []);

  useAutoRefresh(fetchFees, ['Fees']);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const isEdit = !!editingFee;
    const feeId = isEdit ? editingFee!.id : `FEE-${Date.now().toString().slice(-4)}`;
    
    const sheetData = {
      "항목ID": feeId,
      "수강명칭": formData.name,
      "기본수강료": Number(formData.amount),
      "카테고리": formData.category,
      "시작날짜": formData.startDate,
      "종료날짜": formData.endDate
    };

    if (sheetService.isConnected()) {
      const success = await sheetService.sendAction('Fees', isEdit ? 'update' : 'add', sheetData);
      if (success) {
        // 즉시 UI 반영 후 서버 데이터 리로드 (동기화 보증)
        setTimeout(() => fetchFees(true), 1500);
        setIsModalOpen(false);
      } else {
        alert("저장에 실패했습니다. 연동 설정을 확인해주세요.");
      }
    } else {
      const newFee = { id: feeId, name: formData.name, amount: Number(formData.amount), category: formData.category, startDate: formData.startDate, endDate: formData.endDate };
      setFees(prev => isEdit ? prev.map(f => f.id === feeId ? newFee : f) : [newFee, ...prev]);
      setIsModalOpen(false);
    }
    setLoading(false);
  };

  const handleDelete = async () => {
    if (!deleteConfirmId) return;
    setLoading(true);

    if (sheetService.isConnected()) {
      const success = await sheetService.sendAction('Fees', 'delete', { "항목ID": deleteConfirmId });
      if (success) {
        setTimeout(() => fetchFees(true), 1500);
      }
    } else {
      setFees(prev => prev.filter(f => f.id !== deleteConfirmId));
    }
    setDeleteConfirmId(null);
    setLoading(false);
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500 pb-20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight">수강료 정책 설정</h1>
          <p className="text-slate-500 font-medium mt-1 font-bold italic underline decoration-blue-200 decoration-4">학원의 모든 수강명칭과 기본 금액, 유효 기간을 관리합니다.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => fetchFees(true)} className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 shadow-sm transition-all active:scale-95">
            <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
          </button>
          <button 
            onClick={() => { setEditingFee(null); setFormData({name:'', amount:'', category:'개인', startDate: new Date().toISOString().split('T')[0], endDate:'2025-12-31'}); setIsModalOpen(true); }}
            className="flex items-center gap-2 bg-slate-900 text-white px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-black transition-all shadow-lg active:scale-95"
          >
            <Plus size={20} />
            수강료 항목 추가
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {fees.map((fee) => (
          <div key={fee.id} className="bg-white rounded-[2.5rem] border border-slate-100 p-6 shadow-sm hover:shadow-xl transition-all group relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
              <button 
                onClick={() => { 
                  setEditingFee(fee); 
                  setFormData({name:fee.name, amount:String(fee.amount), category:fee.category, startDate:fee.startDate, endDate:fee.endDate}); 
                  setIsModalOpen(true); 
                }}
                className="p-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100"
              >
                <Edit3 size={16} />
              </button>
              <button 
                onClick={() => setDeleteConfirmId(fee.id)}
                className="p-2 bg-rose-50 text-rose-600 rounded-lg hover:bg-rose-100"
              >
                <Trash2 size={16} />
              </button>
            </div>

            <div className="flex items-center gap-4 mb-6">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${fee.category === '개인' ? 'bg-indigo-50 text-indigo-600' : 'bg-amber-50 text-amber-600'}`}>
                <Coins size={24} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 tracking-tight">{fee.name}</h3>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${fee.category === '개인' ? 'bg-indigo-50 text-indigo-600' : 'bg-amber-50 text-amber-600'}`}>
                  {fee.category}
                </span>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Base Price</p>
                <p className="text-2xl font-black text-slate-900">
                  {fee.amount.toLocaleString()}<span className="text-sm font-medium ml-1">원</span>
                </p>
              </div>
              
              <div className="bg-slate-50 rounded-2xl p-4 flex flex-col gap-2">
                <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500">
                  <Calendar size={12} className="text-blue-500" />
                  시작: <span className="text-slate-800 ml-auto">{fee.startDate || '미지정'}</span>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500">
                  <Calendar size={12} className="text-rose-500" />
                  종료: <span className="text-slate-800 ml-auto">{fee.endDate || '미지정'}</span>
                </div>
              </div>
            </div>
            
            <div className="mt-6 pt-4 border-t border-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Hash size={12} className="text-slate-300" />
                <span className="text-[10px] font-mono font-bold text-slate-400">{fee.id}</span>
              </div>
              <span className="text-[10px] text-emerald-500 font-bold bg-emerald-50 px-2 py-0.5 rounded">Active Policy</span>
            </div>
          </div>
        ))}

        {fees.length === 0 && !loading && (
          <div className="col-span-full py-20 bg-white rounded-[2rem] border-2 border-dashed border-slate-100 flex flex-col items-center justify-center text-slate-300 text-center">
            <AlertCircle size={48} className="mb-4 opacity-20" />
            <p className="font-bold">등록된 수강료 항목이 없습니다.</p>
            <p className="text-sm font-bold">상단의 [수강료 항목 추가] 버튼을 눌러주세요.</p>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl overflow-hidden animate-in zoom-in-95 border border-slate-100 flex flex-col max-h-[90vh]">
            <div className="px-8 py-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 shrink-0">
              <h2 className="text-xl font-bold text-slate-800">{editingFee ? '수강료 항목 수정' : '신규 수강료 등록'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-2 text-slate-400 hover:bg-white rounded-xl active:scale-95"><X size={20} /></button>
            </div>
            <form onSubmit={handleSave} className="p-8 space-y-5 overflow-y-auto custom-scrollbar">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 ml-1 uppercase tracking-wider">수강명칭</label>
                <input 
                  required
                  type="text"
                  placeholder="예: 26년CBN찬양학교"
                  className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 shadow-inner outline-none focus:ring-2 focus:ring-blue-500 transition-all [ime-mode:active]"
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 ml-1 uppercase tracking-wider">구분 (개인/단체)</label>
                <select 
                  className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-sm cursor-pointer appearance-none [ime-mode:active]" 
                  value={formData.category}
                  onChange={(e) => setFormData({...formData, category: e.target.value})}
                >
                  <option value="개인">👤 개인</option>
                  <option value="단체">👥 단체</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 ml-1 uppercase tracking-wider">기본수강료 (원)</label>
                <div className="relative">
                  <input 
                    required
                    type="number"
                    placeholder="숫자만 입력"
                    className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 shadow-inner outline-none focus:ring-2 focus:ring-blue-500 transition-all [ime-mode:inactive]"
                    value={formData.amount}
                    onChange={(e) => setFormData({...formData, amount: e.target.value})}
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 font-bold text-slate-300">원</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 ml-1 uppercase tracking-wider">시작날짜</label>
                  <input 
                    required
                    type="date"
                    className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-sm cursor-pointer"
                    value={formData.startDate}
                    onChange={(e) => setFormData({...formData, startDate: e.target.value})}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 ml-1 uppercase tracking-wider">종료날짜</label>
                  <input 
                    required
                    type="date"
                    className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-sm cursor-pointer"
                    value={formData.endDate}
                    onChange={(e) => setFormData({...formData, endDate: e.target.value})}
                  />
                </div>
              </div>

              <div className="pt-4 flex gap-3 shrink-0">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold transition-all active:scale-95">취소</button>
                <button type="submit" disabled={loading} className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-xl flex items-center justify-center gap-2 transition-all active:scale-95 shadow-blue-100">
                  {loading ? <Loader2 className="animate-spin" size={18} /> : <CheckCircle2 size={18} />}
                  데이터 저장
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteConfirmId && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-[2.5rem] p-8 text-center space-y-6 animate-in zoom-in-95 shadow-2xl border border-slate-100">
            <div className="w-20 h-20 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border-4 border-rose-100 shadow-inner">
              <Trash2 size={40} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-800">정말 삭제하시겠습니까?</h3>
              <p className="text-slate-500 mt-2 text-sm leading-relaxed px-4">삭제된 정책은 수강 등록 시 목록에서 더 이상 나타나지 않습니다.</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setDeleteConfirmId(null)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold transition-all active:scale-95">아니오</button>
              <button onClick={handleDelete} className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-bold transition-all active:scale-95 shadow-lg shadow-rose-100">삭제합니다</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FeeManagement;
