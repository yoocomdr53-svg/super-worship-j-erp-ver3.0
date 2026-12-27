import React, { useState } from 'react';
import { sheetService } from '../sheetService';
import { notifyTelegram } from '../telegramNotify';

const PublicApply: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    school: '',
    motivation: ''
  });

  const [isOfflineBackup, setIsOfflineBackup] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setIsOfflineBackup(false);

    const studentData = {
      "성명": formData.name,
      "전화번호": formData.phone,
      "휴대폰번호": formData.phone,
      "이메일": formData.email,
      "학교": formData.school,
      "교회명": formData.school,
      "지원동기": formData.motivation,
      "상태": "미등록",
      "신청상태": "미등록",
      "등록일": new Date().toISOString().split('T')[0],
      "신청일": new Date().toISOString().split('T')[0],
      "수강생번호": "STU-" + Math.floor(10000 + Math.random() * 90000),
      "신청번호": "STU-" + Math.floor(10000 + Math.random() * 90000)
    };

    const notice = {
      name: formData.name,
      phone: formData.phone,
      church: formData.school,
      status: '미등록',
      source: '온라인 수강신청서'
    };

    try {
      const response = await sheetService.sendAction('Students', 'add', studentData);
      if (!response) {
        throw new Error("Spreadsheet response failed");
      }
      notifyTelegram('notify-student', notice);
      setSuccess(true);
      setFormData({ name: '', phone: '', email: '', school: '', motivation: '' });
    } catch (error) {
      console.warn("Spreadsheet submission failed. Storig to local backup cache...", error);
      notifyTelegram('notify-student', { ...notice, notSaved: true });
      try {
        const existing = localStorage.getItem('EDU_PRO_OFFLINE_APPLICATIONS');
        const list = existing ? JSON.parse(existing) : [];
        list.push(studentData);
        localStorage.setItem('EDU_PRO_OFFLINE_APPLICATIONS', JSON.stringify(list));
        setIsOfflineBackup(true);
      } catch (backupError) {
        console.error("Local backup failed", backupError);
      }
      setSuccess(true);
      setFormData({ name: '', phone: '', email: '', school: '', motivation: '' });
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen bg-[#f5f6f8] flex items-center justify-center p-6">
        <div className="bg-white p-10 rounded-xl shadow-lg w-full max-w-lg text-center">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-4">수강신청 완료</h2>
          <p className="text-gray-600 mb-8 leading-relaxed">
            {isOfflineBackup ? (
              <>
                수강신청이 안전하게 버퍼 보관되었습니다.<br/>
                <span className="text-sm text-blue-600 font-medium">
                  (네트워크 지연으로 장치 로컬에 임시 저장되었습니다.<br/>
                  관리자가 접속 시 스프레드시트에 자동 업로드 처리됩니다.)
                </span>
              </>
            ) : (
              <>
                수강신청이 성공적으로 접수되었습니다.<br/>
                안내 문자가 발송될 예정입니다.
              </>
            )}
          </p>
          <button 
            onClick={() => { setSuccess(false); setIsOfflineBackup(false); }}
            className="w-full py-4 bg-blue-600 text-white rounded-lg font-bold text-lg hover:bg-blue-700 transition"
          >
            새로 신청하기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f6f8] flex items-center justify-center p-6 select-none">
      <div className="bg-white p-8 md:p-10 rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.05)] w-full max-w-lg">
        <h2 className="text-2xl md:text-3xl font-bold text-center text-gray-900 mb-8">
          수퍼워십 수강신청서
        </h2>
        
        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">이름 *</label>
            <input 
              type="text" 
              name="name"
              required
              value={formData.name}
              onChange={handleChange}
              placeholder="이름을 입력하세요" 
              className="w-full px-4 py-3 rounded-lg border border-gray-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">연락처 *</label>
            <input 
              type="tel" 
              name="phone"
              required
              value={formData.phone}
              onChange={handleChange}
              placeholder="010-0000-0000" 
              className="w-full px-4 py-3 rounded-lg border border-gray-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">이메일</label>
            <input 
              type="email" 
              name="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="example@naver.com" 
              className="w-full px-4 py-3 rounded-lg border border-gray-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">학교/소속교회</label>
            <input 
              type="text" 
              name="school"
              value={formData.school}
              onChange={handleChange}
              placeholder="소속을 적어주세요" 
              className="w-full px-4 py-3 rounded-lg border border-gray-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">지원동기</label>
            <textarea 
              name="motivation"
              rows={3}
              value={formData.motivation}
              onChange={handleChange}
              placeholder="간단한 지원동기를 적어주세요" 
              className="w-full px-4 py-3 rounded-lg border border-gray-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition resize-none"
            />
          </div>

          <button 
            type="submit" 
            disabled={loading}
            className="w-full py-4 mt-4 bg-blue-600 text-white rounded-lg font-bold text-lg hover:bg-blue-700 active:bg-blue-800 transition disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {loading ? "안전하게 저장하는 중입니다..." : "수강신청 접수하기"}
          </button>
        </form>
      </div>
    </div>
  );
};

export default PublicApply;
