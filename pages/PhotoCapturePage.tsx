
import React, { useState, useEffect } from 'react';
import { Search, Camera, User, ArrowUpRight, Filter, CheckCircle2, X } from 'lucide-react';
import { motion } from 'motion/react';
import { sheetService } from '../sheetService';

const getDriveImageUrl = (url: string) => {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  
  let id = '';
  
  const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  const fileDMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  
  if (idMatch) {
      id = idMatch[1];
  } else if (fileDMatch) {
      id = fileDMatch[1];
  }
  
  if (id) {
      return `https://drive.google.com/thumbnail?sz=w1000&id=${id}`;
  }
  return url;
};

const PhotoCapturePage: React.FC = () => {
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('전체');
  const [photoStatus, setPhotoStatus] = useState<'전체' | '미제출' | '제출완료'>('미제출');

  useEffect(() => {
    const fetchStudents = async () => {
      try {
        const data = await sheetService.fetchTable<any>('Student_Master');
        setStudents(data || []);
      } catch (error) {
        console.error("Failed to fetch students:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchStudents();
  }, []);

  const filteredStudents = students.filter(student => {
    const name = String(student['성명'] || '').toLowerCase();
    const phone = String(student['연락처'] || '').toLowerCase();
    const matchesSearch = name.includes(searchTerm.toLowerCase()) || phone.includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === '전체' || student['구분'] === selectedCategory;
    
    const hasPhoto = !!student['사진'] || !!student['photo'];
    const matchesPhotoStatus = 
      photoStatus === '전체' || 
      (photoStatus === '미제출' && !hasPhoto) || 
      (photoStatus === '제출완료' && hasPhoto);

    return matchesSearch && matchesCategory && matchesPhotoStatus;
  });

  const openCaptureWindow = (student: any) => {
    const studentId = student['ID'] || student['id'];
    const studentName = student['성명'];
    
    // QR 인증키 창보다 약간 큰 직사각형 크기 (600x850 권장)
    const width = 600;
    const height = 850;
    const left = (window.screen.width - width) / 2;
    const top = (window.screen.height - height) / 2;
    
    window.open(
      `#/photo-capture-window?studentId=${studentId}&studentName=${encodeURIComponent(studentName)}`,
      `photo_capture_${studentId}`,
      `width=${width},height=${height},left=${left},top=${top},resizable=no,scrollbars=no,status=no,location=no,toolbar=no,menubar=no`
    );
  };

  const categories = ['전체', ...Array.from(new Set(students.map(s => s['구분']).filter(Boolean)))];

  const stats = {
    total: students.length,
    submitted: students.filter(s => !!s['사진'] || !!s['photo']).length,
    unsubmitted: students.filter(s => !s['사진'] && !s['photo']).length,
  };

  const submissionRate = stats.total > 0 ? Math.round((stats.submitted / stats.total) * 100) : 0;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-200">
              <Camera size={20} />
            </div>
            수강생 사진 촬영 관리
          </h1>
          <p className="text-slate-500 mt-1 font-medium">사진 미제출자를 확인하고 촬영을 진행하세요.</p>
        </div>
      </div>

      {/* Submission Dashboard */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-white p-6 rounded-[2.5rem] border border-slate-200 shadow-sm flex items-center gap-6">
          <div className="w-16 h-16 rounded-3xl bg-blue-50 flex items-center justify-center text-blue-600">
            <User size={32} />
          </div>
          <div>
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest">전체 수강생</p>
            <h3 className="text-3xl font-black text-slate-800">{stats.total}명</h3>
          </div>
        </div>
        <div className="bg-white p-6 rounded-[2.5rem] border border-slate-200 shadow-sm flex items-center gap-6">
          <div className="w-16 h-16 rounded-3xl bg-emerald-50 flex items-center justify-center text-emerald-600">
            <CheckCircle2 size={32} />
          </div>
          <div>
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest">제출 완료</p>
            <h3 className="text-3xl font-black text-emerald-600">{stats.submitted}명</h3>
          </div>
        </div>
        <div className="bg-white p-6 rounded-[2.5rem] border border-slate-200 shadow-sm flex items-center gap-6 relative overflow-hidden">
          <div className="w-16 h-16 rounded-3xl bg-rose-50 flex items-center justify-center text-rose-600">
            <X size={32} />
          </div>
          <div>
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest">미제출</p>
            <h3 className="text-3xl font-black text-rose-600">{stats.unsubmitted}명</h3>
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-slate-100">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${submissionRate}%` }}
              className="h-full bg-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Search and Filter */}
      <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 mb-8 space-y-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
            <input 
              type="text"
              placeholder="수강생 성명 또는 연락처 검색..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-4 py-3 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-blue-500 font-medium transition-all"
            />
          </div>
          <div className="flex bg-slate-100 p-1 rounded-2xl">
            {(['전체', '미제출', '제출완료'] as const).map(status => (
              <button
                key={status}
                onClick={() => setPhotoStatus(status)}
                className={`px-6 py-2 rounded-xl text-sm font-bold transition-all ${
                  photoStatus === status 
                    ? 'bg-white text-blue-600 shadow-sm' 
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>
        
        <div className="flex gap-2 overflow-x-auto pb-2 md:pb-0 scrollbar-hide">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all uppercase tracking-wider ${
                selectedCategory === cat 
                  ? 'bg-slate-800 text-white shadow-md' 
                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Student List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-slate-400 font-bold">수강생 정보를 불러오는 중...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredStudents.map((student, idx) => {
            const hasPhoto = !!student['사진'] || !!student['photo'];
            return (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.03 }}
                whileHover={{ y: -6 }}
                className="bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-200 hover:shadow-2xl hover:shadow-slate-200/50 transition-all group relative overflow-hidden"
              >
                {/* Status Badge */}
                <div className="absolute top-6 right-6">
                  {hasPhoto ? (
                    <div className="flex items-center gap-1 text-emerald-500 bg-emerald-50 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider">
                      <CheckCircle2 size={12} />
                      제출완료
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 text-rose-500 bg-rose-50 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider">
                      <X size={12} />
                      미제출
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-4 mb-6">
                  <div className={`w-16 h-16 rounded-3xl flex items-center justify-center transition-colors ${
                    hasPhoto ? 'bg-emerald-50 text-emerald-500' : 'bg-slate-100 text-slate-400 group-hover:bg-blue-50 group-hover:text-blue-500'
                  }`}>
                    {student['사진'] ? (
                      <img src={getDriveImageUrl(student['사진'])} className="w-full h-full object-cover rounded-3xl" referrerPolicy="no-referrer" />
                    ) : (
                      <User size={32} />
                    )}
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-800 leading-tight">{student['성명']}</h3>
                    <p className="text-xs text-slate-400 font-bold mt-1 uppercase tracking-widest">{student['구분'] || '일반'}</p>
                  </div>
                </div>
                
                <div className="space-y-2 mb-6">
                  <div className="flex items-center gap-2 text-slate-500">
                    <div className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                    <p className="text-sm font-medium">{student['연락처'] || '연락처 없음'}</p>
                  </div>
                </div>

                <button
                  onClick={() => openCaptureWindow(student)}
                  className={`w-full py-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2 transition-all shadow-lg ${
                    hasPhoto 
                      ? 'bg-slate-100 text-slate-600 hover:bg-slate-200 shadow-slate-100' 
                      : 'bg-slate-900 text-white hover:bg-blue-600 shadow-slate-200 group-hover:shadow-blue-200'
                  }`}
                >
                  <Camera size={18} />
                  <span>{hasPhoto ? '사진 다시 촬영' : '사진 촬영하기'}</span>
                  <ArrowUpRight size={16} className="opacity-50" />
                </button>
              </motion.div>
            );
          })}
        </div>
      )}

      {!loading && filteredStudents.length === 0 && (
        <div className="text-center py-20">
          <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-300">
            <Search size={40} />
          </div>
          <h3 className="text-xl font-bold text-slate-600">검색 결과가 없습니다</h3>
          <p className="text-slate-400 mt-2">다른 검색어나 카테고리를 선택해보세요.</p>
        </div>
      )}
    </div>
  );
};

export default PhotoCapturePage;
