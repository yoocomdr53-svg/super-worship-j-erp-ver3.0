
import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import PhotoCaptureForm from '../components/PhotoCaptureForm';
import { Camera, AlertCircle, Loader2, CheckCircle2 } from 'lucide-react';
import { sheetService } from '../sheetService';

const PhotoCaptureWindow: React.FC = () => {
  const [searchParams] = useSearchParams();
  const studentId = searchParams.get('studentId') || '';
  const studentName = searchParams.get('studentName') || '수강생';
  
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Initialize Camera
  useEffect(() => {
    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
          video: { 
            facingMode: 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 }
          } 
        });
        setCameraStream(stream);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setError(null);
      } catch (err) {
        console.error("Camera access error:", err);
        setError("카메라에 접근할 수 없습니다. 권한을 확인해주세요.");
      }
    };

    if (!capturedImage) {
      startCamera();
    }

    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }
    };
  }, [capturedImage]);

  const handleCapture = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      
      // Set canvas size to video size
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Mirror if needed (usually user camera is mirrored in UI)
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        setCapturedImage(dataUrl);
        
        // Stop camera stream
        if (cameraStream) {
          cameraStream.getTracks().forEach(track => track.stop());
          setCameraStream(null);
        }
      }
    }
  };

  const handleRetake = () => {
    setCapturedImage(null);
    setIsSaved(false);
  };

  const handleSaveToCloud = async () => {
    if (!capturedImage || !studentId) return;
    
    setIsSaving(true);
    try {
      const fileName = `${studentName}_${studentId}_${Date.now()}.jpg`;
      const result = await sheetService.uploadImage(studentId, fileName, capturedImage, 'student');
      
      if (result.success) {
        // Update student photo in Student_Master
        await sheetService.sendAction('Student_Master', 'update', {
          "ID": studentId,
          "사진": result.url
        });
        
        setIsSaved(true);
        setTimeout(() => {
          window.close();
        }, 1500);
      } else {
        throw new Error("Upload failed");
      }
    } catch (err) {
      console.error("Save error:", err);
      alert("저장 중 오류가 발생했습니다. 다시 시도해주세요.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#020617] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background Glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-blue-600/10 rounded-full blur-[120px] pointer-events-none" />
      
      <div className="w-full max-w-[560px] relative z-10">
        <div className="relative">
          <PhotoCaptureForm 
            studentName={studentName}
            imageSrc={capturedImage || undefined}
            videoRef={videoRef}
            onRetake={handleRetake}
            onCapture={handleCapture}
            onSaveToCloud={handleSaveToCloud}
            onClose={() => window.close()}
            className="shadow-[0_0_100px_rgba(0,0,0,0.5)]"
          />

          {/* Error Message Overlay */}
          {!capturedImage && error && (
            <div className="absolute inset-0 top-[100px] bottom-[80px] bg-black/80 flex items-center justify-center z-20 rounded-3xl mx-8">
              <div className="bg-rose-500/10 p-8 rounded-3xl border border-rose-500/20 flex flex-col items-center gap-4 text-center">
                <AlertCircle className="text-rose-500" size={48} />
                <p className="text-rose-200 font-bold">{error}</p>
              </div>
            </div>
          )}

          {/* Saving Overlay */}
          {isSaving && (
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-50 flex flex-col items-center justify-center rounded-[2.5rem]">
              <Loader2 className="text-blue-500 animate-spin mb-4" size={48} />
              <p className="text-white font-black tracking-widest uppercase">Saving to Cloud...</p>
            </div>
          )}

          {/* Saved Success Overlay */}
          {isSaved && (
            <div className="absolute inset-0 bg-emerald-500/90 backdrop-blur-md z-50 flex flex-col items-center justify-center rounded-[2.5rem] animate-in zoom-in-95">
              <CheckCircle2 className="text-white mb-4" size={64} />
              <p className="text-white text-2xl font-black tracking-tight">저장 완료!</p>
              <p className="text-white/80 text-sm font-bold mt-2">창을 닫는 중입니다...</p>
            </div>
          )}
        </div>
      </div>

      <canvas ref={canvasRef} className="hidden" />
      
      {/* Footer Info */}
      <div className="absolute bottom-6 text-center">
        <p className="text-[10px] text-white/20 uppercase tracking-[0.2em] font-bold">
          Super j Worship ERP • Photo Module v1.0
        </p>
      </div>
    </div>
  );
};

export default PhotoCaptureWindow;
