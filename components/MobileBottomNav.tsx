
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Users, 
  QrCode, 
  UserPlus, 
  Bell,
  ChevronUp,
  ChevronDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

const MobileBottomNav: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [visible, setVisible] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    // 터치 기기 여부 감지 (간소화)
    const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    setIsTouchDevice(touch);
  }, []);

  const navItems = [
    { id: 'dashboard', path: '/', label: '홈', icon: LayoutDashboard },
    { id: 'students', path: '/students', label: '학생', icon: Users },
    { id: 'center', path: '/attendance', label: '출석관리', icon: QrCode, isCenter: true },
    { id: 'registrations', path: '/registrations', label: '등록관리', icon: UserPlus },
    { id: 'notices', path: '/notices', label: '공지사항', icon: Bell },
  ];

  const showNav = visible;

  return (
    <>
      <AnimatePresence>
        {showNav && (
          <motion.div 
            drag={isTouchDevice ? "y" : false}
            dragConstraints={{ top: 0, bottom: 100 }}
            dragElastic={0.2}
            onDragEnd={(_, info) => {
              if (info.offset.y > 50) {
                setVisible(false);
              }
            }}
            initial={{ y: 100 }}
            animate={{ y: 0 }}
            exit={{ y: 100 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-6 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,0.12)] z-50 no-print flex flex-col items-center"
          >
            {/* Swipe Handle - Only show on touch devices or if visible */}
            <div className="w-12 h-1.5 bg-slate-200 rounded-full mb-3 shrink-0 cursor-grab active:cursor-grabbing opacity-50 hover:opacity-100 transition-opacity" />
            
            <div className="w-full flex items-center justify-between min-h-[56px]">
              {navItems.map((item) => {
                const isActive = location.pathname === item.path;
                const Icon = item.icon;

                if (item.isCenter) {
                  return (
                    <button
                      key={item.id}
                      onClick={() => navigate(item.path)}
                      className="relative -top-8 flex items-center justify-center w-14 h-14 bg-slate-900 text-white rounded-full shadow-xl shadow-slate-300 ring-4 ring-white transition-transform active:scale-95"
                    >
                      <Icon size={24} />
                    </button>
                  );
                }

                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.path)}
                    className="flex flex-col items-center justify-center gap-1 min-w-[50px] transition-all active:scale-95 py-1"
                  >
                    <Icon 
                      size={20} 
                      className={isActive ? 'text-blue-600' : 'text-slate-400'} 
                    />
                    <span className={`text-[10px] font-black ${isActive ? 'text-blue-600' : 'text-slate-400'}`}>
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* Floating button to bring it back - Always rendered if hidden */}
      {!visible && (
        <motion.button
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => setVisible(true)}
          className="lg:hidden fixed bottom-[calc(2rem+env(safe-area-inset-bottom))] right-6 w-14 h-14 bg-slate-900 text-white rounded-full shadow-2xl flex items-center justify-center z-[60] animate-bounce-subtle transition-all"
          style={{ boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.3)' }}
        >
          <ChevronUp size={28} />
        </motion.button>
      )}
    </>
  );
};

export default MobileBottomNav;
