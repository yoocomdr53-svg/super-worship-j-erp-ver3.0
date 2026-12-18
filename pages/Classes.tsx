
import React, { useState, useEffect } from 'react';
import { 
  BookOpen, 
  Users, 
  Clock, 
  MapPin, 
  Plus, 
  RefreshCw, 
  Loader2, 
  X, 
  CheckCircle2, 
  Edit3, 
  Trash2,
  LayoutGrid,
  List,
  Search,
  MoreVertical
} from 'lucide-react';
import { sheetService } from '../sheetService';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

interface ClassDefinition {
  id: string;
  name: string;      // 수강과목
  teacher: string;   // 강사명
  time: string;      // 시간타임
  room: string;      // 장소
  capacity: number;  // 모집인원
}

interface ClassStat extends ClassDefinition {
  currentCount: number; // 현재인원 (계산 필드)
}

const INITIAL_CLASSES: ClassDefinition[] = [
  { id: 'CLS-1', name: "예배인도", teacher: "김인도 강사", time: "월/수 19:00", room: "대강당", capacity: 20 },
  { id: 'CLS-2', name: "보컬", teacher: "이보컬 강사", time: "화/목 18:30", room: "201호", capacity: 8 },
  { id: 'CLS-3', name: "어쿠스틱", teacher: "박기타 강사", time: "금 17:00", room: "202호", capacity: 10 }
];

const Classes: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid'); // 보기 모드 상태
  const [searchTerm, setSearchTerm] = useState('');
  const [classStats, setClassStats] = useState<ClassStat[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassDefinition | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [idToDelete, setIdToDelete] = useState<string | null>(null);
  
  const [formData, setFormData] = useState<Omit<ClassDefinition, 'id'>>({
    name: '',
    teacher: '',
    time: '',
    room: '',
    capacity: 10
  });

  const fetchClassData = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    const isConnected = sheetService.isConnected();
    
    try {
      let definitions: ClassDefinition[] = [];
      
      if (isConnected) {
        const classData = await sheetService.fetchTable<any>('Classes', force);
        if (classData && Array.isArray(classData) && classData.length > 0) {
          definitions = classData.map(item => ({
            id: String(item["강좌ID"] || item.id || ""),
            name: String(item["수강과목"] || item["강좌명"] || item.name || ""),
            teacher: String(item["강사명"] || item.teacher || ""),
            time: String(item["시간타임"] || item["수강시간"] || item.time || ""),
            room: String(item["장소"] || item["강의실"] || item.room || ""),
            capacity: Number(item["모집인원"] || item["정원"] || item.capacity || 10)
          }));
        } else {
          definitions = INITIAL_CLASSES;
        }

        const regData = await sheetService.fetchTable<any>('Registrations', force);
        const statsMap: Record<string, number> = {};
        
        if (regData && Array.isArray(regData)) {
          regData.forEach((reg: any) => {
            const courseName = reg["수강강좌"] || reg.courseName;
            const status = reg["상태"] || reg.status;
            if (courseName && (status === '등록' || status === '활성')) {
              statsMap[courseName] = (statsMap[courseName] || 0) + 1;
            }
          });
        }

        const stats = definitions.map(def => ({
          ...def,
          currentCount: statsMap[def.name] || 0
        }));

        setClassStats(stats);
      } else {
        setClassStats(INITIAL_CLASSES.map(c => ({ ...c, currentCount: 0 })));
      }
    } catch (error) {
      console.error("Failed to fetch class data:", error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchClassData();
  }, []);

  useAutoRefresh(fetchClassData, ['Classes', 'Registrations']);

  const handleOpenModal = (cls?: ClassDefinition) => {
    if (cls) {
      setEditingClass(cls);
      setFormData({
        name: cls.name,
        teacher: cls.teacher,
        time: cls.time,
        room: cls.room,
        capacity: cls.capacity
      });
    } else {
      setEditingClass(null);
      setFormData({
        name: '',
        teacher: '',
        time: '',
        room: '',
        capacity: 10
      });
    }
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const isEdit = !!editingClass;
    const classId = isEdit ? editingClass!.id : `CLS-${Date.now().toString().slice(-6)}`;

    if (sheetService.isConnected()) {
      const sheetData = {
        "강좌ID": classId,
        "수강과목": formData.name,
        "강사명": formData.teacher,
        "시간타임": formData.time,
        "장소": formData.room,
        "모집인원": formData.capacity
      };
      
      await sheetService.sendAction('Classes', isEdit ? 'update' : 'add', sheetData);
      await fetchClassData(true, true); // silent 모드로 즉시 새로고침
    } else {
      const classData = { ...formData, id: classId, currentCount: 0 };
      if (isEdit) {
        setClassStats(prev => prev.map(c => c.id === classId ? { ...c, ...formData } : c));
      } else {
        setClassStats(prev => [classStats[0], classData, ...classStats.slice(1)]);
      }
    }

    setLoading(false);
    setIsModalOpen(false);
  };

  const handleDelete = async () => {
    if (!idToDelete) return;
    setLoading(true);
    setDeleteConfirmOpen(false);

    if (sheetService.isConnected()) {
      await sheetService.sendAction('Classes', 'delete', { "강좌ID": idToDelete });
      await fetchClassData(true, true);
    } else {
      setClassStats(prev => prev.filter(c => c.id !== idToDelete));
    }
    
    setIdToDelete(null);
    setLoading(false);
  };

  const filteredClasses = classStats.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    c.teacher.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-in slide-in-from-top-4 duration-500 pb-20">
      {loading && (
        <div className="fixed inset-0 z-[100] bg-white/60 backdrop-blur-[2px] flex flex-col items-center justify-center">
          <div className="bg-white p-8 rounded-3xl shadow-2xl border border-slate-100 flex flex-col items-center gap-4 animate-in zoom-in-95">
            <Loader2 className="text-blue-600 animate-spin" size={48} />
            <div className="text-center">
              <p className="text-lg font-bold text-slate-800">데이터 처리 중...</p>
              <p className="text-sm text-slate-500 mt-1">강좌 정보를 동기화하고 있습니다.</p>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight">강의관리</h1>
          <p className="text-slate-500 font-medium font-bold italic underline decoration-blue-200 decoration-4">강좌별 모집 인원 및 현재 수강 현황을 관리합니다.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* 보기 모드 전환 버튼 */}
          <div className="flex bg-white border border-slate-200 rounded-xl p-1 shadow-sm shrink-0 w-full sm:w-auto">
            <button 
              onClick={() => setViewMode('grid')}
              className={`flex-1 sm:flex-none p-2 rounded-lg transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
              title="박스 보기"
            >
              <LayoutGrid size={18} className="mx-auto" />
            </button>
            <button 
              onClick={() => setViewMode('list')}
              className={`flex-1 sm:flex-none p-2 rounded-lg transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
              title="리스트 보기"
            >
              <List size={18} className="mx-auto" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2 w-full sm:w-auto mt-2 sm:mt-0">
            <button 
              onClick={() => fetchClassData(true)} 
              className="flex-1 sm:flex-none p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 transition-all active:scale-95 shadow-sm flex items-center justify-center shrink-0"
            >
              <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
            </button>
            <button 
              onClick={() => handleOpenModal()}
              className="flex-1 sm:flex-none bg-slate-900 text-white px-6 py-2.5 rounded-xl font-bold shadow-lg flex items-center justify-center gap-2 hover:bg-black transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              <Plus size={20} />
              강좌개설
            </button>
          </div>
        </div>
      </div>

      <div className="relative">
        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
          <Search size={18} />
        </div>
        <input 
          type="text"
          placeholder="강좌명 또는 강사명으로 검색..."
          className="w-full pl-12 pr-4 py-3 bg-white border border-slate-100 rounded-2xl text-sm focus:ring-2 focus:ring-blue-500 shadow-sm outline-none transition-all [ime-mode:active]"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      {viewMode === 'grid' ? (
        /* --- 그리드(박스) 보기 --- */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredClasses.map((cls) => {
            const occupancy = Math.round((cls.currentCount / (cls.capacity || 1)) * 100);
            return (
              <div key={cls.id} className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm overflow-hidden group hover:border-blue-200 transition-all hover:shadow-2xl hover:shadow-blue-50/50">
                <div className="p-8">
                  <div className="flex justify-between items-start mb-6">
                    <div className="bg-blue-50 text-blue-600 p-4 rounded-2xl group-hover:bg-blue-600 group-hover:text-white transition-all duration-300">
                      <BookOpen size={28} />
                    </div>
                    <div className="flex gap-1">
                      <button onClick={() => handleOpenModal(cls)} className="text-slate-300 hover:text-blue-600 p-2 hover:bg-blue-50 rounded-xl transition-all">
                        <Edit3 size={20} />
                      </button>
                      <button onClick={() => { setIdToDelete(cls.id); setDeleteConfirmOpen(true); }} className="text-slate-300 hover:text-rose-600 p-2 hover:bg-rose-50 rounded-xl transition-all">
                        <Trash2 size={20} />
                      </button>
                    </div>
                  </div>

                  <div className="mb-6">
                    <h3 className="text-xl font-bold text-slate-800 mb-1 tracking-tight">{cls.name}</h3>
                    <p className="text-xs font-bold text-blue-500 bg-blue-50 inline-block px-2 py-0.5 rounded uppercase tracking-wider">ID: {cls.id}</p>
                  </div>

                  <div className="space-y-4 mb-8">
                    <div className="flex items-center gap-3 text-slate-600">
                      <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400"><Users size={16} /></div>
                      <span className="text-sm font-bold"><span className="text-slate-400 font-medium">강사:</span> {cls.teacher}</span>
                    </div>
                    <div className="flex items-center gap-3 text-slate-600">
                      <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400"><Clock size={16} /></div>
                      <span className="text-sm font-bold"><span className="text-slate-400 font-medium">시간:</span> {cls.time}</span>
                    </div>
                    <div className="flex items-center gap-3 text-slate-600">
                      <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400"><MapPin size={16} /></div>
                      <span className="text-sm font-bold"><span className="text-slate-400 font-medium">장소:</span> {cls.room}</span>
                    </div>
                  </div>

                  <div className="pt-6 border-t border-slate-50">
                    <div className="flex justify-between items-center mb-3">
                      <span className="text-xs font-black text-slate-400 uppercase tracking-widest">수강 충족률</span>
                      <span className={`text-xs font-black ${occupancy >= 100 ? 'text-rose-500' : 'text-blue-600'}`}>
                        {cls.currentCount} / {cls.capacity} 명 ({occupancy}%)
                      </span>
                    </div>
                    <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden shadow-inner">
                      <div 
                        className={`h-full transition-all duration-1000 ease-out ${occupancy >= 100 ? 'bg-rose-500' : occupancy > 50 ? 'bg-blue-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.min(occupancy, 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          <button 
            onClick={() => handleOpenModal()}
            className="border-2 border-dashed border-slate-100 rounded-[2.5rem] p-12 flex flex-col items-center justify-center gap-4 text-slate-300 hover:border-blue-200 hover:bg-blue-50/20 hover:text-blue-500 transition-all group min-h-[400px]"
          >
            <div className="w-14 h-14 rounded-full border-2 border-dashed border-slate-200 flex items-center justify-center group-hover:border-blue-300 transition-all">
              <Plus size={32} />
            </div>
            <span className="font-bold text-lg">신규 강좌 추가</span>
          </button>
        </div>
      ) : (
        /* --- 리스트 보기 --- */
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 text-slate-400 text-[11px] font-black uppercase tracking-widest border-b border-slate-100">
                  <th className="px-8 py-5">강좌명 / ID</th>
                  <th className="px-8 py-5">담당 강사</th>
                  <th className="px-8 py-5">수업 시간</th>
                  <th className="px-8 py-5">강의실</th>
                  <th className="px-8 py-5">모집 현황</th>
                  <th className="px-8 py-5 text-center">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredClasses.map((cls) => {
                  const occupancy = Math.round((cls.currentCount / (cls.capacity || 1)) * 100);
                  return (
                    <tr key={cls.id} className="hover:bg-slate-50/50 transition-colors group">
                      <td className="px-8 py-5">
                        <div className="flex items-center gap-3">
                          <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl group-hover:bg-blue-600 group-hover:text-white transition-all">
                            <BookOpen size={18} />
                          </div>
                          <div>
                            <p className="font-bold text-slate-800">{cls.name}</p>
                            <p className="text-[10px] font-mono text-slate-400 uppercase tracking-tighter">ID: {cls.id}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-8 py-5 font-bold text-slate-600 text-sm">{cls.teacher}</td>
                      <td className="px-8 py-5 text-sm text-slate-500 font-medium">{cls.time}</td>
                      <td className="px-8 py-5">
                        <span className="px-3 py-1 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold">{cls.room}</span>
                      </td>
                      <td className="px-8 py-5">
                        <div className="flex items-center gap-3">
                          <div className="w-24 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div 
                              className={`h-full ${occupancy >= 100 ? 'bg-rose-500' : 'bg-blue-500'}`} 
                              style={{ width: `${Math.min(occupancy, 100)}%` }}
                            />
                          </div>
                          <span className={`text-xs font-black ${occupancy >= 100 ? 'text-rose-500' : 'text-slate-700'}`}>
                            {cls.currentCount}/{cls.capacity}
                          </span>
                        </div>
                      </td>
                      <td className="px-8 py-5 text-center">
                        <div className="flex justify-center items-center gap-2">
                          <button onClick={() => handleOpenModal(cls)} className="p-2 text-slate-300 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all active:scale-90">
                            <Edit3 size={18} />
                          </button>
                          <button onClick={() => { setIdToDelete(cls.id); setDeleteConfirmOpen(true); }} className="p-2 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all active:scale-90">
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 강좌 등록/수정 모달 */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden animate-in zoom-in-95 border border-slate-100">
            <div className="px-8 py-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h2 className="text-xl font-bold text-slate-800">{editingClass ? '강좌 정보 수정' : '신규 강좌 개설'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-2 text-slate-400 hover:bg-white rounded-xl transition-all"><X size={20} /></button>
            </div>
            <form onSubmit={handleSave} className="p-8 space-y-5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 ml-1 uppercase">수강과목 <span className="text-rose-500">*</span></label>
                <input required type="text" placeholder="예: 초등 기초 드럼A" className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:active]" value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 ml-1 uppercase">강사명</label>
                  <input type="text" placeholder="강사 성함" className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-inner [ime-mode:active]" value={formData.teacher} onChange={(e) => setFormData({...formData, teacher: e.target.value})} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 ml-1 uppercase">모집인원</label>
                  <input type="number" className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-inner [ime-mode:inactive]" value={formData.capacity} onChange={(e) => setFormData({...formData, capacity: Number(e.target.value)})} />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 ml-1 uppercase">수업 시간</label>
                <div className="relative">
                  <Clock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" size={16} />
                  <input type="text" placeholder="예: 월/수 19:00" className="w-full pl-10 pr-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-inner [ime-mode:active]" value={formData.time} onChange={(e) => setFormData({...formData, time: e.target.value})} />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 ml-1 uppercase">장소</label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" size={16} />
                  <input type="text" placeholder="예: 302호" className="w-full pl-10 pr-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-inner [ime-mode:active]" value={formData.room} onChange={(e) => setFormData({...formData, room: e.target.value})} />
                </div>
              </div>
              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold transition-all active:scale-95">취소</button>
                <button type="submit" className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-xl flex items-center justify-center gap-2 transition-all active:scale-95">
                  <CheckCircle2 size={18} />
                  {editingClass ? '정보 수정 완료' : '강좌 개설 완료'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 삭제 확인 모달 */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-sm:max-w-xs max-w-sm rounded-[2.5rem] p-8 text-center space-y-6 animate-in zoom-in-95 shadow-2xl border border-slate-100">
            <div className="w-20 h-20 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border-4 border-rose-100 shadow-inner">
              <Trash2 size={40} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-800">강좌를 삭제하시겠습니까?</h3>
              <p className="text-slate-500 mt-2 text-sm leading-relaxed px-4">선택한 강좌 정보가 구글 시트에서 영구 삭제됩니다.</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => { setDeleteConfirmOpen(false); setIdToDelete(null); }} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold active:scale-95">아니오</button>
              <button onClick={handleDelete} className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-bold hover:bg-rose-700 transition-all active:scale-95 shadow-lg shadow-rose-100">예, 삭제합니다</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Classes;
