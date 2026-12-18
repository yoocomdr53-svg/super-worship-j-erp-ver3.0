import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from '../socketClient';
import { sheetService } from '../sheetService';
import { User } from '../types';
import { Bell, X } from 'lucide-react';

interface GlobalNotifierProps {
  user: User | null;
}

export const GlobalNotifier: React.FC<GlobalNotifierProps> = ({ user }) => {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<{ id: string; message: string; type: string; link: string }[]>([]);
  const hasLoadedRef = useRef(false);

  // user가 없거나 Guest인 경우 표시하지 않음
  if (!user || !user.email) return null;

  // 알림 목록 사용자별 저장 및 복구
  useEffect(() => {
    if (user && user.email && hasLoadedRef.current) {
      localStorage.setItem(`NOTIFICATIONS_LIST_${user.email}`, JSON.stringify(notifications));
    }
  }, [notifications, user]);

  useEffect(() => {
    if (!user || !user.email) {
      setNotifications([]); // 유저가 없으면 알림 목록 초기화
      return;
    }
    
    const socket = io();

    const getDismissed = () => {
      const email = user.email;
      const str = localStorage.getItem(`DISMISSED_NOTIFS_${email}`);
      return str ? JSON.parse(str) : [];
    };

    const handleNewNotification = (notif: any) => {
      const role = user?.role || 'Guest';
      let canView = false;
      
      if (notif.type === 'lead' || notif.type === 'student' || notif.type === 'approval' || notif.type === 'notice') {
        canView = ['SuperAdmin', 'Admin', 'User', 'Guest'].includes(role);
      } else if (notif.type === 'expenditure') {
        canView = ['SuperAdmin', 'Admin', 'Guest'].includes(role);
      }

      if (user && notif.type === 'approval' && notif.data) {
        const isRecipient = notif.data.recipients?.includes(user.email);
        const isDrafter = notif.data.drafterId === user.email;
        if (!isRecipient && !isDrafter && role !== 'SuperAdmin') {
          canView = false;
        }
      }

      if (canView) {
        const dismissed = getDismissed();
        if (dismissed.includes(notif.id)) return;

        setNotifications(prev => {
          if (prev.some(p => p.id === notif.id)) return prev;
          return [...prev, notif];
        });
      }
    };

    // 1. 저장된 알림 목록 복구
    const email = user?.email || 'GUEST';
    const savedNotifications = localStorage.getItem(`NOTIFICATIONS_LIST_${email}`);
    if (savedNotifications) {
      try {
        setNotifications(JSON.parse(savedNotifications));
      } catch (e) {}
    }
    hasLoadedRef.current = true;

    // 실시간 리스너들
    socket.on('crm-notification-received', handleNewNotification);
    socket.on('expenditure-notification-received', handleNewNotification);
    socket.on('approval-notification-received', handleNewNotification);
    socket.on('student-notification-received', handleNewNotification);
    socket.on('notice-notification-received', handleNewNotification);

    socket.on('recent-notifications', (recentNotifs: any[]) => {
      const dismissed = getDismissed();
      const unseen = recentNotifs.filter(n => !dismissed.includes(n.id));
      
      // 서버에서 받은 최근 알림 중 내가 닫지 않은 것들을 모두 띄움
      unseen.forEach(n => handleNewNotification(n));
    });

    socket.emit('request-recent-notifications');

    return () => {
      socket.disconnect();
    };
  }, [user]);

  const removeNotification = (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
    
    const email = user?.email || 'GUEST';
    const str = localStorage.getItem(`DISMISSED_NOTIFS_${email}`);
    const dismissed = str ? JSON.parse(str) : [];
    if (!dismissed.includes(id)) {
      dismissed.push(id);
      if (dismissed.length > 500) dismissed.shift();
      localStorage.setItem(`DISMISSED_NOTIFS_${email}`, JSON.stringify(dismissed));
    }
  };

  if (notifications.length === 0) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-3 pointer-events-none">
      {notifications.map(notif => (
        <div 
          key={notif.id} 
          className="bg-white rounded-2xl shadow-xl border border-slate-100 p-4 w-80 flex items-start gap-4 animate-in slide-in-from-bottom-5 fade-in duration-300 pointer-events-auto"
        >
          <div className="bg-blue-50 text-blue-600 p-2 rounded-full shrink-0">
            <Bell size={20} />
          </div>
          <div className="flex-1 pt-1">
            <p className="text-sm font-bold text-slate-800">{notif.message}</p>
            {user && (
              <button 
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  // HashRouter 환경에서 가장 확실한 이동 방법은 window.location.hash 직접 조작입니다.
                  const targetPath = notif.link.startsWith('/') ? notif.link : '/' + notif.link;
                  window.location.hash = '#' + targetPath;
                  removeNotification(notif.id);
                }}
                className="text-xs text-blue-600 font-bold mt-2 inline-block hover:underline"
              >
                바로가기
              </button>
            )}
          </div>
          <button 
            onClick={() => removeNotification(notif.id)}
            className="text-slate-400 hover:text-slate-600 transition-colors p-1"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
};
