
import React from 'react';
import { Maximize2, X, Info, RotateCcw, CloudUpload, Camera } from 'lucide-react';
import { motion } from 'motion/react';

interface PhotoCaptureFormProps {
  imageSrc?: string;
  studentName?: string;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  onRetake?: () => void;
  onSaveToCloud?: () => void;
  onCapture?: () => void;
  onClose?: () => void;
  className?: string;
}

const PhotoCaptureForm: React.FC<PhotoCaptureFormProps> = ({
  imageSrc,
  studentName = "수강생",
  videoRef,
  onRetake,
  onSaveToCloud,
  onCapture,
  onClose,
  className = ""
}) => {
  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className={`flex flex-col bg-[#1a2236] rounded-[2.5rem] shadow-2xl w-full max-w-[480px] mx-auto overflow-hidden border border-white/10 ${className}`}
    >
      {/* Header - QR Scanner Style */}
      <div className="bg-[#1a2236] px-8 py-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#0f172a] flex items-center justify-center text-[#10b981] shadow-inner">
            <Camera size={24} />
          </div>
          <div>
            <h2 className="text-xl font-black text-white tracking-tight uppercase">PHOTO CAPTURE</h2>
            <p className="text-xs font-bold text-slate-400">{studentName} 사진 촬영 시스템</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button className="p-2 text-slate-400 hover:text-white transition-colors">
            <Maximize2 size={20} />
          </button>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-white transition-colors">
            <X size={24} />
          </button>
        </div>
      </div>

      {/* Camera Area with Scanning Frame */}
      <div className="relative aspect-square bg-black overflow-hidden group">
        {imageSrc ? (
          <img 
            src={imageSrc} 
            alt="Captured" 
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full relative">
            <video 
              ref={videoRef} 
              autoPlay 
              playsInline 
              muted 
              className="w-full h-full object-cover transform scale-x-[-1] cursor-pointer"
              onClick={onCapture}
            />
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-20 h-20 rounded-full border-4 border-dashed border-white/20 animate-spin-slow" />
            </div>
            
            {/* Capture Button Overlay */}
            <div className="absolute bottom-8 left-0 right-0 flex justify-center pointer-events-none">
              <button 
                onClick={onCapture}
                className="w-16 h-16 rounded-full bg-white/10 backdrop-blur-md border-4 border-white flex items-center justify-center pointer-events-auto hover:scale-110 transition-transform active:scale-95 shadow-2xl"
              >
                <div className="w-10 h-10 rounded-full bg-rose-500 shadow-inner" />
              </button>
            </div>
          </div>
        )}

        {/* Scanning Frame Overlay */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-64 h-64 relative">
            {/* Corners */}
            <div className="absolute top-0 left-0 w-12 h-12 border-t-4 border-l-4 border-[#10b981] rounded-tl-3xl" />
            <div className="absolute top-0 right-0 w-12 h-12 border-t-4 border-r-4 border-[#10b981] rounded-tr-3xl" />
            <div className="absolute bottom-0 left-0 w-12 h-12 border-b-4 border-l-4 border-[#10b981] rounded-bl-3xl" />
            <div className="absolute bottom-0 right-0 w-12 h-12 border-b-4 border-r-4 border-[#10b981] rounded-br-3xl" />
            
            {/* Scanning Line */}
            {!imageSrc && (
              <motion.div 
                animate={{ top: ['10%', '90%', '10%'] }}
                transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
                className="absolute left-0 right-0 h-1 bg-[#10b981] shadow-[0_0_15px_#10b981] opacity-50"
              />
            )}
            
            {/* Inner Frame */}
            <div className="absolute inset-0 border border-white/10 rounded-3xl" />
          </div>
        </div>

        {/* Action Buttons Overlay (Visible when image is captured) */}
        {imageSrc && (
          <div className="absolute bottom-8 left-0 right-0 flex justify-center gap-4 px-8 animate-in slide-in-from-bottom-6">
            <motion.button
              whileHover={{ scale: 1.05, backgroundColor: 'rgba(255,255,255,0.15)' }}
              whileTap={{ scale: 0.95 }}
              onClick={onRetake}
              className="flex-1 bg-white/10 backdrop-blur-xl text-white py-5 rounded-[1.5rem] font-black text-sm flex items-center justify-center gap-2 border border-white/20 transition-all shadow-2xl"
            >
              <RotateCcw size={20} />
              <span>재촬영</span>
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.05, backgroundColor: '#1d4ed8' }}
              whileTap={{ scale: 0.95 }}
              onClick={onSaveToCloud}
              className="flex-[2] bg-[#2563eb] text-white py-5 rounded-[1.5rem] font-black text-base flex items-center justify-center gap-3 shadow-[0_20px_50px_rgba(37,99,235,0.4)] transition-all border border-blue-400/30"
            >
              <CloudUpload size={22} />
              <span>클라우드 저장</span>
            </motion.button>
          </div>
        )}
      </div>

      {/* Footer - Info Style */}
      <div className="bg-[#1a2236] px-8 py-5 flex items-center justify-center gap-3 border-t border-white/5">
        <Info size={16} className="text-blue-400" />
        <p className="text-[11px] font-bold text-slate-400 tracking-tight">
          상단 바를 드래그하여 다른 모니터로 이동하세요.
        </p>
      </div>
    </motion.div>
  );
};

export default PhotoCaptureForm;
