import React from 'react';
import { X, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

interface DialogProps {
  isOpen: boolean;
  type: 'confirm' | 'alert' | 'success' | 'error';
  title?: string;
  message: string;
  onConfirm: () => void;
  onCancel?: () => void;
  confirmText?: string;
  cancelText?: string;
}

export const Dialog: React.FC<DialogProps> = ({
  isOpen,
  type,
  title,
  message,
  onConfirm,
  onCancel,
  confirmText = '확인',
  cancelText = '취소'
}) => {
  if (!isOpen) return null;

  const getIcon = () => {
    switch (type) {
      case 'confirm': return <Info className="text-blue-500" size={32} />;
      case 'error': return <AlertTriangle className="text-rose-500" size={32} />;
      case 'success': return <CheckCircle2 className="text-emerald-500" size={32} />;
      default: return <Info className="text-slate-500" size={32} />;
    }
  };

  const getTitle = () => {
    if (title) return title;
    switch (type) {
      case 'confirm': return '확인';
      case 'error': return '오류';
      case 'success': return '성공';
      default: return '알림';
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-sm rounded-[2rem] shadow-2xl overflow-hidden animate-in zoom-in-95 border border-slate-100">
        <div className="p-8 text-center space-y-6">
          <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto border-4 shadow-inner ${
            type === 'error' ? 'bg-rose-50 border-rose-100' : 
            type === 'success' ? 'bg-emerald-50 border-emerald-100' : 
            'bg-blue-50 border-blue-100'
          }`}>
            {getIcon()}
          </div>
          
          <div>
            <h3 className="text-xl font-bold text-slate-800">{getTitle()}</h3>
            <p className="text-slate-500 mt-3 text-sm leading-relaxed whitespace-pre-wrap">{message}</p>
          </div>

          <div className="flex gap-3">
            {(type === 'confirm' && onCancel) && (
              <button 
                onClick={onCancel} 
                className="flex-1 py-3.5 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition-all active:scale-95"
              >
                {cancelText}
              </button>
            )}
            <button 
              onClick={onConfirm} 
              className={`flex-1 py-3.5 text-white rounded-xl font-bold shadow-lg transition-all active:scale-95 ${
                type === 'error' ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-200' : 
                type === 'success' ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-200' : 
                'bg-blue-600 hover:bg-blue-700 shadow-blue-200'
              }`}
            >
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
