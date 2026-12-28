import React, { useState, useEffect, useMemo } from 'react';
import { io } from '../socketClient';
import { 
  MessageSquare, Plus, Search, Edit2, Trash2, X, RefreshCw, AlertCircle, Save, CheckCircle2, Megaphone, Eye, EyeOff, Globe
} from 'lucide-react';
import { sheetService } from '../sheetService';
import { Notice, User } from '../types';

interface NoticesProps {
  user: User;
}

const Notices: React.FC<NoticesProps> = ({ user }) => {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  
  const categories = ['일반', '학습', '행사', '모집', '안내'];

  const [formData, setFormData] = useState<Partial<Notice>>({
    title: '',
    content: '',
    category: '일반',
    status: '공개',
    mustRead: false,
    homepage: false
  });

  const fetchData = async (force = false) => {
    if (force) setLoading(true);
    try {
      if (sheetService.isConnected()) {
        const result = await sheetService.fetchTable<any>('Notices', force);
        if (result && Array.isArray(result)) {
          const formatted: Notice[] = result.map((n: any) => ({
            idKey: ['ID', 'id', '아이디', '번호'].find(k => n[k]) || 'ID',
            homepage: String(n['홈페이지'] ?? '').toUpperCase() === 'TRUE',
            id: String(n.ID || n.id || n['아이디'] || n['번호'] || ''),
            title: String(n['제목'] || n.Title || n.title || ''),
            content: String(n['내용'] || n.Content || n.content || ''),
            author: String(n['작성자'] || n.Author || n.author || ''),
            date: String(n['작성일'] || n.Date || n.date || ''),
            status: ['공개', '비공개', '중요'].includes(String(n['상태'] || n.Status || n.status)) 
                    ? String(n['상태'] || n.Status || n.status) as '공개' | '비공개' | '중요'
                    : '공개',
            category: String(n['카테고리'] || n.Category || n.category || '일반'),
            mustRead: String(n['필독'] || n.MustRead || n.mustRead) === 'TRUE' || String(n['필독']) === 'true'
          }));
          
          setNotices(formatted);
        }
      }
    } catch (e) {
      console.error("Failed to fetch notices:", e);
      setError("데이터를 불러오는데 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(true);
  }, []);

  const openForm = (notice?: Notice) => {
    if (notice) {
      setFormData(notice);
      setEditingId(notice.id);
    } else {
      setFormData({
        title: '',
        content: '',
        category: '일반',
        status: '공개',
        mustRead: false,
        homepage: false
      });
      setEditingId(null);
    }
    setError('');
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    if (!formData.title) {
        setError("제목을 입력해주세요.");
        return;
    }
    if (!formData.content) {
        setError("내용을 입력해주세요.");
        return;
    }

    setSaving(true);
    try {
        const rowData = {
            '제목': formData.title,
            '카테고리': formData.category,
            '상태': formData.status,
            '필독': formData.mustRead ? 'TRUE' : 'FALSE',
            '홈페이지': formData.homepage ? 'TRUE' : 'FALSE',
            '내용': formData.content
        };

        if (editingId) {
            // 번호 칸이 맨 앞에 있어야 그 공지를 찾아 고칩니다
            const ok = await sheetService.sendAction('Notices', 'update', { [formData.idKey || 'ID']: editingId, ...rowData });
            if (!ok) throw new Error('update failed');
        } else {
            const newId = `NOTICE-${Date.now()}`;
            const today = new Date().toISOString().split('T')[0];
            const added = await sheetService.sendAction('Notices', 'add', {
                'ID': newId,
                '작성일': today,
                '작성자': user.name || user.email.split('@')[0],
                ...rowData
            });
            if (!added) throw new Error('add failed');
            
            try {
                const socket = io();
                socket.emit('trigger-notice-telegram', {
                    title: formData.title,
                    content: formData.content,
                    date: today
                });
            } catch (e) {
                console.error('Socket emit failed:', e);
            }
        }
        await fetchData(true);
        setShowModal(false);
    } catch (e) {
         console.error("Save failed:", e);
         setError("저장에 실패했습니다.");
    } finally {
        setSaving(false);
    }
  };

  const handleDelete = async (id: string, title: string, idKey = 'ID') => {
     if (window.confirm(`'${title}' 공지사항을 삭제하시겠습니까?`)) {
        setLoading(true);
        try {
            await sheetService.sendAction('Notices', 'delete', { [idKey]: id });
            await fetchData(true);
        } catch (e) {
             console.error("Deletion failed:", e);
             alert("삭제에 실패했습니다.");
        } finally {
             setLoading(false);
        }
     }
  };

  const filteredNotices = useMemo(() => {
    return notices
      .filter(n => categoryFilter === 'all' || n.category === categoryFilter)
      .filter(n => statusFilter === 'all' || n.status === statusFilter)
      .filter(n => 
        n.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
        n.content.toLowerCase().includes(searchTerm.toLowerCase()) ||
        n.author.toLowerCase().includes(searchTerm.toLowerCase())
      )
      .sort((a, b) => {
          if (a.mustRead && !b.mustRead) return -1;
          if (!a.mustRead && b.mustRead) return 1;
          const d1 = new Date(a.date || 0).getTime();
          const d2 = new Date(b.date || 0).getTime();
          return d2 - d1;
      });
  }, [notices, searchTerm, categoryFilter, statusFilter]);

  const canEdit = user.role === 'SuperAdmin' || user.role === 'Admin';

  if (loading && notices.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-4"></div>
        <p className="text-slate-500">공지사항을 불러오는 중...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-in fade-in duration-500 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <Megaphone size={24} className="text-amber-500" />
            공지사항
          </h1>
          <p className="text-sm text-slate-500 font-medium tracking-tight mt-1">학원 내 주요 소식과 알림을 관리합니다.</p>
        </div>
        <div className="flex items-center gap-2">
          <button 
             onClick={() => fetchData(true)}
             className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-600 font-bold text-sm hover:bg-slate-50 transition-all flex items-center gap-2 shadow-sm"
          >
             <RefreshCw size={16} />
             새로고침
          </button>
          {canEdit && (
              <button 
                onClick={() => openForm()}
                className="px-4 py-2 bg-blue-600 text-white rounded-xl font-bold text-sm hover:bg-blue-700 transition-all shadow-sm shadow-blue-200 flex items-center gap-2 active:scale-95"
              >
                <Plus size={16} />
                새 공지 등록
              </button>
          )}
        </div>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text" 
              placeholder="제목, 내용, 작성자 검색..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              <option value="all">모든 카테고리</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              <option value="all">모든 상태</option>
              <option value="공개">공개</option>
              <option value="비공개">비공개</option>
              <option value="중요">중요</option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3">
        {filteredNotices.length === 0 ? (
           <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-slate-500">
             검색된 공지사항이 없습니다.
           </div>
        ) : (
          filteredNotices.map((notice) => (
            <div key={notice.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start mb-3">
                 <div className="flex items-center gap-2 flex-wrap">
                    {notice.homepage && notice.status !== '비공개' && (
                       <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-0.5 rounded flex items-center gap-1"><Globe size={12} /> 홈페이지</span>
                    )}
                    {notice.mustRead && (
                       <span className="bg-rose-100 text-rose-700 text-xs font-bold px-2 py-0.5 rounded flex items-center gap-1">
                          <AlertCircle size={12} /> 필독
                       </span>
                    )}
                    <span className="bg-slate-100 text-slate-600 text-xs font-bold px-2 py-0.5 rounded">
                        {notice.category}
                    </span>
                    {notice.status === '공개' ? (
                        <span className="bg-blue-50 text-blue-600 text-xs font-bold px-2 py-0.5 rounded flex items-center gap-1">
                           <Eye size={12}/> 공개
                        </span>
                    ) : notice.status === '비공개' ? (
                        <span className="bg-slate-50 text-slate-500 text-xs font-bold px-2 py-0.5 rounded flex items-center gap-1">
                           <EyeOff size={12}/> 비공개
                        </span>
                    ) : (
                        <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2 py-0.5 rounded flex items-center gap-1">
                           <AlertCircle size={12}/> 중요
                        </span>
                    )}
                    <h3 className="text-lg font-bold text-slate-800 tracking-tight ml-1">{notice.title}</h3>
                 </div>
                 {canEdit && (
                   <div className="flex items-center gap-1">
                       <button onClick={() => openForm(notice)} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors">
                           <Edit2 size={16} />
                       </button>
                       <button onClick={() => handleDelete(notice.id, notice.title, notice.idKey)} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors">
                           <Trash2 size={16} />
                       </button>
                   </div>
                 )}
              </div>
              
              <div className="mb-4 bg-slate-50/50 p-4 rounded-xl border border-slate-100">
                 <p className="text-slate-700 text-sm whitespace-pre-wrap leading-relaxed">{notice.content}</p>
              </div>

              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                 <div className="flex items-center gap-4">
                     <span>작성자: {notice.author}</span>
                     <span>작성일: {notice.date}</span>
                 </div>
              </div>
            </div>
          ))
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col animate-in zoom-in-95 duration-200">
             <div className="p-6 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white/80 backdrop-blur-md z-10">
                <div className="flex items-center gap-3">
                  <div className="bg-blue-100 p-2 rounded-xl text-blue-600">
                     {editingId ? <Edit2 size={24} /> : <Megaphone size={24} />}
                  </div>
                  <h2 className="text-xl font-black text-slate-800 tracking-tight">
                    {editingId ? '공지사항 수정' : '새 공지사항 등록'}
                  </h2>
                </div>
                <button 
                  onClick={() => setShowModal(false)}
                  className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-all"
                >
                  <X size={24} />
                </button>
             </div>

             <div className="p-6 overflow-y-auto">
                 {error && (
                     <div className="mb-6 p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl flex items-center gap-3 text-sm font-bold">
                         <AlertCircle size={18} className="shrink-0" />
                         <p>{error}</p>
                     </div>
                 )}

                 <form id="notice-form" onSubmit={handleSave} className="space-y-6">
                     <div className="space-y-1.5">
                         <label className="text-sm font-bold text-slate-700">제목 <span className="text-rose-500">*</span></label>
                         <input 
                             type="text" 
                             value={formData.title || ''}
                             onChange={(e) => setFormData({...formData, title: e.target.value})}
                             className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all placeholder:text-slate-400"
                             placeholder="공지사항 제목을 입력하세요"
                         />
                     </div>

                     <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                         <div className="space-y-1.5">
                             <label className="text-sm font-bold text-slate-700">카테고리 <span className="text-rose-500">*</span></label>
                             <select
                                 value={formData.category || '일반'}
                                 onChange={(e) => setFormData({...formData, category: e.target.value})}
                                 className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                             >
                                 {categories.map(c => <option key={c} value={c}>{c}</option>)}
                             </select>
                         </div>
                         <div className="space-y-1.5">
                             <label className="text-sm font-bold text-slate-700">상태 <span className="text-rose-500">*</span></label>
                             <select
                                 value={formData.status || '공개'}
                                 onChange={(e) => setFormData({...formData, status: e.target.value as any})}
                                 className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                             >
                                 <option value="공개">공개</option>
                                 <option value="비공개">비공개</option>
                                 <option value="중요">중요</option>
                             </select>
                         </div>
                     </div>

                     <div className="flex items-center gap-2 p-3 bg-rose-50/50 border border-rose-100 rounded-xl">
                         <input 
                             type="checkbox" 
                             id="mustRead"
                             checked={formData.mustRead || false}
                             onChange={(e) => setFormData({...formData, mustRead: e.target.checked})}
                             className="w-4 h-4 text-rose-600 rounded border-rose-300 focus:ring-rose-500"
                         />
                         <label htmlFor="mustRead" className="text-sm font-bold text-rose-700 cursor-pointer flex items-center gap-1.5">
                             <AlertCircle size={14} /> 목록 최상단에 필독으로 고정
                         </label>
                     </div>
                     <div className="flex items-center gap-2 p-3 bg-blue-50/50 border border-blue-100 rounded-xl">
                         <input 
                             type="checkbox" 
                             id="homepage"
                             checked={formData.homepage || false}
                             onChange={(e) => setFormData({...formData, homepage: e.target.checked})}
                             className="w-4 h-4 text-blue-600 rounded border-blue-300 focus:ring-blue-500"
                         />
                         <label htmlFor="homepage" className="text-sm font-bold text-blue-700 cursor-pointer flex items-center gap-1.5">
                             <Globe size={16} /> 홈페이지에도 보이기 (누구나 볼 수 있습니다)
                         </label>
                     </div>

                     <div className="space-y-1.5">
                         <label className="text-sm font-bold text-slate-700">내용 <span className="text-rose-500">*</span></label>
                         <textarea 
                             rows={10}
                             value={formData.content || ''}
                             onChange={(e) => setFormData({...formData, content: e.target.value})}
                             className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all placeholder:text-slate-400"
                             placeholder="공지사항 내용을 자세히 입력하세요..."
                         />
                     </div>
                 </form>
             </div>

             <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2 sticky bottom-0 rounded-b-3xl">
                <button 
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-5 py-2.5 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold text-sm hover:bg-slate-50 transition-all"
                  disabled={saving}
                >
                  취소
                </button>
                <button 
                  form="notice-form"
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 bg-blue-600 text-white rounded-xl font-bold text-sm hover:bg-blue-700 transition-all shadow-md shadow-blue-200 flex items-center gap-2 active:scale-95 disabled:opacity-50"
                >
                  {saving ? (
                      <><div className="animate-spin rounded-full h-4 w-4 border-2 border-white/20 border-t-white"></div> 처리 중...</>
                  ) : (
                      <><Save size={18} /> 저장하기</>
                  )}
                </button>
             </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Notices;
