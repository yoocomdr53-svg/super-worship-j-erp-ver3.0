
import React, { useState, useEffect, useRef } from 'react';
import { Camera, RefreshCw, CloudUpload, X, Maximize2, Minimize2, Video, Zap, Volume2, Sun } from 'lucide-react';

const PhotoCapture: React.FC = () => {
  const [isCameraOpen, setIsCameraOpen] = useState(true);
  const [photoCameraLoading, setPhotoCameraLoading] = useState(false);
  const [photoCapturedImage, setPhotoCapturedImage] = useState<string | null>(null);
  const [photoOverlayMessage, setPhotoOverlayMessage] = useState<string>('');
  const [photoCountdownNumber, setPhotoCountdownNumber] = useState<number | null>(null);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<{ id: string, name: string } | null>(null);
  
  const photoStreamRef = useRef<MediaStream | null>(null);
  const photoVideoRef = useRef<HTMLVideoElement>(null);
  const photoCanvasRef = useRef<HTMLCanvasElement>(null);
  const photoSequenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    // Initialize BroadcastChannel
    channelRef.current = new BroadcastChannel('photo-capture-channel');
    
    channelRef.current.onmessage = (event) => {
      const { type, payload } = event.data;
      if (type === 'SELECT_STUDENT') {
        setSelectedStudent(payload);
        setPhotoCapturedImage(null);
        setIsCameraOpen(true);
      }
    };

    // Request current student if any
    channelRef.current.postMessage({ type: 'REQUEST_STUDENT' });

    return () => {
      stopPhotoCamera();
      channelRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (isCameraOpen && !photoCapturedImage) {
      startPhotoCamera();
    } else {
      stopPhotoCamera();
    }
  }, [isCameraOpen, photoCapturedImage]);

  useEffect(() => {
    if (selectedStudent && isCameraOpen && !photoCapturedImage && !photoCameraLoading) {
      startPhotoAutoCaptureSequence();
    }
  }, [selectedStudent, isCameraOpen, photoCapturedImage, photoCameraLoading]);

  const startPhotoCamera = async () => {
    stopPhotoCamera();
    setPhotoCameraLoading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } 
      });
      photoStreamRef.current = stream;
      if (photoVideoRef.current) {
        photoVideoRef.current.srcObject = stream;
        photoVideoRef.current.onloadedmetadata = () => {
            const playPromise = photoVideoRef.current?.play();
            if (playPromise !== undefined) {
              playPromise.catch(e => {
                if (e.name !== 'AbortError') console.error("Play error:", e);
              });
            }
            setPhotoCameraLoading(false);
            if (selectedStudent) {
              startPhotoAutoCaptureSequence();
            } else {
              setPhotoOverlayMessage("학생을 선택해주세요");
            }
        };
      }
    } catch (err) {
      console.error(err);
      setPhotoCameraLoading(false);
    }
  };

  const stopPhotoCamera = () => {
    if (photoSequenceTimerRef.current) {
        clearTimeout(photoSequenceTimerRef.current);
        photoSequenceTimerRef.current = null;
    }
    setPhotoOverlayMessage('');
    setPhotoCountdownNumber(null);
    if (photoStreamRef.current) {
      photoStreamRef.current.getTracks().forEach(track => track.stop());
      photoStreamRef.current = null;
    }
    if (photoVideoRef.current) {
        photoVideoRef.current.srcObject = null;
    }
  };

  const startPhotoAutoCaptureSequence = () => {
    if (photoSequenceTimerRef.current) clearTimeout(photoSequenceTimerRef.current);
    setPhotoOverlayMessage("카메라 정면을 바라보세요");
    setPhotoCountdownNumber(null);
    photoSequenceTimerRef.current = setTimeout(() => {
        setPhotoOverlayMessage("");
        let count = 2;
        setPhotoCountdownNumber(count);
        const runCountdown = () => {
            photoSequenceTimerRef.current = setTimeout(() => {
                count--;
                if (count > 0) {
                    setPhotoCountdownNumber(count);
                    runCountdown();
                } else {
                    setPhotoCountdownNumber(null);
                    capturePhoto();
                }
            }, 1000);
        };
        runCountdown();
    }, 1500);
  };

  const capturePhoto = () => {
    if (photoVideoRef.current && photoCanvasRef.current) {
      const video = photoVideoRef.current;
      const canvas = photoCanvasRef.current;
      const context = canvas.getContext('2d');
      if (context && video.videoWidth > 0 && video.videoHeight > 0) {
        const MAX_WIDTH = 1080; // 해상도 상향 (기존 800)
        const MAX_HEIGHT = 1080;
        let width = video.videoWidth;
        let height = video.videoHeight;
        if (width > height) { if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; } } 
        else { if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; } }
        canvas.width = width; canvas.height = height;
        context.translate(width, 0);
        context.scale(-1, 1);
        context.drawImage(video, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        setPhotoCapturedImage(dataUrl);
        stopPhotoCamera();
        
        // Notify main window
        channelRef.current?.postMessage({ type: 'PHOTO_CAPTURED', payload: dataUrl });
      }
    }
  };

  const handleCloudSave = () => {
    if (photoCapturedImage) {
      channelRef.current?.postMessage({ type: 'CLOUD_SAVE', payload: photoCapturedImage });
      // Optionally show some feedback
      setPhotoOverlayMessage("클라우드 저장 요청됨...");
      setTimeout(() => setPhotoOverlayMessage(""), 2000);
    }
  };

  const handleRetake = () => {
    setPhotoCapturedImage(null);
    startPhotoCamera();
  };

  return (
    <div className={`fixed inset-0 bg-slate-950 flex flex-col overflow-hidden ${isFullScreen ? 'z-[9999]' : ''}`}>
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 bg-slate-900/50 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-500/20 rounded-xl flex items-center justify-center">
            <Camera className="text-blue-400" size={24} />
          </div>
          <div>
            <h2 className="text-white font-bold text-lg">수강생 사진 촬영 시스템</h2>
            <p className="text-slate-400 text-sm">
              {selectedStudent ? `${selectedStudent.name} (${selectedStudent.id})` : '수강생을 선택해주세요'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setIsFullScreen(!isFullScreen)} 
            className="p-2 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl transition-all"
          >
            {isFullScreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
          </button>
          <button 
            onClick={() => window.close()} 
            className="p-2 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 rounded-xl transition-all"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 relative flex flex-col items-center justify-center p-4 bg-slate-950">
        <div className="w-full h-full bg-slate-900 rounded-2xl overflow-hidden border-2 border-slate-800 shadow-2xl relative">
          {!photoCapturedImage ? (
            <>
              <video 
                ref={photoVideoRef} 
                autoPlay 
                playsInline 
                muted 
                className="w-full h-full object-cover scale-x-[-1]"
              />
              {photoCameraLoading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/80 backdrop-blur-sm">
                  <RefreshCw className="text-blue-400 animate-spin mb-4" size={48} />
                  <p className="text-white font-medium">카메라 연결 중...</p>
                </div>
              )}
              
              {/* Overlay Message */}
              {photoOverlayMessage && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="bg-black/60 backdrop-blur-md px-6 py-3 rounded-xl border border-white/10 animate-pulse">
                    <p className="text-white text-lg font-bold">{photoOverlayMessage}</p>
                  </div>
                </div>
              )}

              {/* Countdown */}
              {photoCountdownNumber !== null && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="text-[8rem] font-black text-white drop-shadow-[0_0_20px_rgba(59,130,246,0.5)] animate-ping">
                    {photoCountdownNumber}
                  </div>
                </div>
              )}

              {/* Camera Controls */}
              <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-4">
                <div className="flex items-center gap-3 bg-black/40 backdrop-blur-xl p-2 rounded-2xl border border-white/10">
                  <button className="p-3 hover:bg-white/10 text-white rounded-xl transition-all"><Zap size={20} /></button>
                  <button className="p-3 hover:bg-white/10 text-white rounded-xl transition-all"><Sun size={20} /></button>
                  <button className="p-3 hover:bg-white/10 text-white rounded-xl transition-all"><Volume2 size={20} /></button>
                </div>
                <button 
                  onClick={capturePhoto}
                  disabled={photoCameraLoading || photoCountdownNumber !== null}
                  className="w-16 h-16 rounded-full border-4 border-white flex items-center justify-center group active:scale-90 transition-all disabled:opacity-50"
                >
                  <div className="w-12 h-12 bg-white rounded-full group-hover:scale-95 transition-all shadow-lg" />
                </button>
                <div className="flex items-center gap-3 bg-black/40 backdrop-blur-xl p-2 rounded-2xl border border-white/10">
                  <button className="p-3 hover:bg-white/10 text-white rounded-xl transition-all"><Video size={20} /></button>
                  <button onClick={startPhotoCamera} className="p-3 hover:bg-white/10 text-white rounded-xl transition-all"><RefreshCw size={20} /></button>
                </div>
              </div>
            </>
          ) : (
            <div className="w-full h-full relative group">
              <img 
                src={photoCapturedImage} 
                alt="Captured" 
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity" />
              
              {/* Preview Controls */}
              <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3">
                <button 
                  onClick={handleRetake}
                  className="flex items-center gap-2 px-5 py-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl shadow-xl transition-all active:scale-95 text-sm"
                >
                  <RefreshCw size={18} /> 재촬영
                </button>
                <button 
                  onClick={handleCloudSave}
                  className="flex items-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-xl transition-all active:scale-95 text-sm"
                >
                  <CloudUpload size={18} /> 클라우드저장
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Hidden Canvas for Capture */}
      <canvas ref={photoCanvasRef} className="hidden" />
      
      {/* Footer Info */}
      <div className="px-6 py-4 bg-slate-900/50 border-t border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-slate-400 text-sm">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            카메라 연결됨
          </div>
          <div className="w-px h-4 bg-slate-700" />
          <div className="text-slate-400 text-sm">해상도: 1280 x 720</div>
        </div>
        <div className="text-slate-500 text-xs">
          © EDU PRO ACADEMY PHOTO SYSTEM
        </div>
      </div>
    </div>
  );
};

export default PhotoCapture;
