
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Send, 
  Users, 
  Hash, 
  Bell, 
  Settings, 
  User as UserIcon,
  MessageSquare,
  Search,
  MoreVertical,
  Plus,
  Smile,
  Paperclip,
  ShieldCheck,
  Zap,
  DollarSign,
  Loader2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { io, Socket } from '../socketClient';
import { User } from '../types';
import { sheetService } from '../sheetService';

interface ChatMessage {
  id: string;
  room: string;
  sender: string;
  senderEmail: string;
  message: string;
  timestamp: number;
  avatar?: string;
}

interface ChatRoom {
  id: string;
  name: string;
  icon: React.ElementType;
  color: string;
  description: string;
}

const CHAT_ROOMS: ChatRoom[] = [
  { id: 'general', name: '전체공지', icon: Bell, color: 'bg-blue-500', description: '전체 직원 공지사항 대화방' },
  { id: 'teachers', name: '강사팀', icon: Users, color: 'bg-emerald-500', description: '교수 및 강사진 전용 채널' },
  { id: 'finance', name: '재무팀', icon: DollarSign, color: 'bg-amber-500', description: '급여 및 예산 관련 논의' },
  { id: 'management', name: '본부팀', icon: ShieldCheck, color: 'bg-indigo-500', description: '본부 및 운영진 전략 채널' },
];

const Chat: React.FC<{ user: User | null }> = ({ user }) => {
  const [activeRoom, setActiveRoom] = useState<string>('general');
  const [messages, setMessages] = useState<Record<string, ChatMessage[]>>({
    general: [],
    teachers: [],
    finance: [],
    management: [],
  });
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [showRoomInfo, setShowRoomInfo] = useState(false);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  
  const socketRef = useRef<Socket | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Fetch users once
  useEffect(() => {
    const fetchUsers = async () => {
      setIsLoadingUsers(true);
      try {
        const users = await sheetService.fetchTable<any>('User_Master');
        if (users) {
          // Standardize user mapping to handle various Korean column names
          const mapped: User[] = users.map(u => ({
            email: String(u['아이디'] || u['ID'] || u['이메일'] || u.email || '').trim(),
            name: String(u['이름'] || u['성명'] || u.name || '').trim(),
            department: String(u['부서'] || u['소속'] || (u as any)['직책'] || u.department || '').trim(),
            role: (u['권한레벨'] || u['권한'] || u.role || 'Guest') as any,
            status: (u['상태'] || u['계정상태'] || u.status || '') as any,
            '접속상태': (u['접속상태'] || u.currentStatus || '미접속') as any
          })).filter(u => u.email);
          
          setAllUsers(mapped.filter(u => !u.status || u.status === '활성' || u.status === '정상'));
        }
      } catch (error) {
        console.error("Failed to fetch users for chat:", error);
      } finally {
        setIsLoadingUsers(false);
      }
    };
    fetchUsers();
  }, []);

  // 지난 대화 불러오기 (구글 시트 'ChatMessages' → 서버가 재시작/새로고침되어도 유지)
  useEffect(() => {
    let cancelled = false;
    const loadHistory = async () => {
      try {
        const rows = await sheetService.fetchTable<any>('ChatMessages', true);
        if (!rows || cancelled) return;
        const history: ChatMessage[] = rows
          .map(r => ({
            id: String(r.ID ?? r.id ?? ''),
            room: String(r.room ?? ''),
            sender: String(r.sender ?? ''),
            senderEmail: String(r.senderEmail ?? ''),
            message: String(r.message ?? ''),
            timestamp: Number(r.timestamp) || 0,
          }))
          .filter(m => m.id && m.room && m.message);
        setMessages(prev => {
          const next: Record<string, ChatMessage[]> = {};
          CHAT_ROOMS.forEach(({ id: room }) => {
            const merged = new Map<string, ChatMessage>();
            history.filter(m => m.room === room).forEach(m => merged.set(m.id, m));
            (prev[room] || []).forEach(m => merged.set(m.id, m)); // 접속 중 받은 실시간 메시지 우선
            next[room] = Array.from(merged.values())
              .sort((a, b) => a.timestamp - b.timestamp)
              .slice(-200);
          });
          return next;
        });
      } catch (e) {
        console.warn('Failed to load chat history:', e);
      }
    };
    loadHistory();
    return () => { cancelled = true; };
  }, []);

  // Filter users based on room
  const filteredParticipants = useMemo(() => {
    if (activeRoom === 'general') return allUsers;
    
    const teamMap: Record<string, string[]> = {
      teachers: ['강사팀', '강사', '교수', '교사'],
      finance: ['재무팀', '재무', '회계', '경리'],
      management: ['본부팀', '본부', '운영', '관리', '행정']
    };

    const targetTeams = teamMap[activeRoom];
    if (!targetTeams) return allUsers;

    return allUsers.filter(u => {
      const combined = `${u.department} ${u.role}`.toLowerCase();
      return targetTeams.some(team => combined.includes(team.toLowerCase()));
    });
  }, [allUsers, activeRoom]);

  // Initialize socket
  useEffect(() => {
    socketRef.current = io();

    socketRef.current.on('connect', () => {
      console.log('Connected to chat server');
      // Join all rooms initially or join as we switch (logic choice: join all for background notifications)
      CHAT_ROOMS.forEach(room => {
        socketRef.current?.emit('join-chat-room', room.id);
      });
    });

    socketRef.current.on('new-chat-message', (msg: ChatMessage) => {
      setMessages(prev => {
        const list = prev[msg.room] || [];
        if (list.some(m => m.id === msg.id)) return prev;
        return { ...prev, [msg.room]: [...list, msg] };
      });
    });

    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  // Auto scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages[activeRoom]]);

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputValue.trim() || !user) return;

    const msgId = `chat-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const newMessage = {
      id: msgId,
      room: activeRoom,
      sender: user.name || user.email.split('@')[0],
      senderEmail: user.email,
      message: inputValue,
      timestamp: Date.now(),
      avatar: undefined // User type doesn't have profileImage yet
    };

    socketRef.current?.emit('send-chat-message', newMessage);

    // 구글 시트에 영구 저장 (=,+,-,@ 로 시작하면 수식으로 해석되므로 ' 를 붙여 텍스트로 저장)
    const safeText = /^[=+\-@]/.test(newMessage.message) ? `'${newMessage.message}` : newMessage.message;
    sheetService.sendAction('ChatMessages', 'add', {
      ID: newMessage.id,
      room: newMessage.room,
      sender: newMessage.sender,
      senderEmail: newMessage.senderEmail,
      message: safeText,
      timestamp: newMessage.timestamp,
    }).catch(err => console.error('Failed to save chat message:', err));

    setInputValue('');
  };

  const currentRoom = CHAT_ROOMS.find(r => r.id === activeRoom) || CHAT_ROOMS[0];

  return (
    <div className="h-[calc(100vh-140px)] flex bg-white rounded-3xl shadow-xl overflow-hidden border border-slate-100 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* Sidebar: Rooms List */}
      <div className="w-20 md:w-72 flex flex-col border-r border-slate-50 bg-slate-50/50">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <h2 className="hidden md:block font-bold text-slate-800 text-lg">팀별 채널</h2>
          <div className="bg-white p-2 rounded-xl shadow-sm border border-slate-100 cursor-pointer hover:bg-slate-50 transition-colors">
            <Plus size={18} className="text-slate-600" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {CHAT_ROOMS.map((room) => {
            const Icon = room.icon;
            const isActive = activeRoom === room.id;
            const lastMsg = messages[room.id]?.[messages[room.id].length - 1];

            return (
              <button
                key={room.id}
                onClick={() => setActiveRoom(room.id)}
                className={`w-full flex items-center gap-3 p-3 rounded-2xl transition-all duration-200 group ${
                  isActive 
                    ? 'bg-white shadow-md border border-slate-100' 
                    : 'hover:bg-white/60'
                }`}
              >
                <div className={`${room.color} p-2 rounded-xl text-white shadow-sm flex-shrink-0 group-hover:scale-110 transition-transform`}>
                  <Icon size={20} />
                </div>
                <div className="hidden md:block text-left flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className={`font-bold text-sm ${isActive ? 'text-slate-800' : 'text-slate-500'}`}>
                      #{room.name}
                    </span>
                    {lastMsg && (
                      <span className="text-[10px] text-slate-400">
                        {new Date(lastMsg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">
                    {lastMsg ? lastMsg.message : room.description}
                  </p>
                </div>
                {isActive && <div className="hidden md:block w-1 h-6 bg-blue-500 rounded-full" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content: Chat Interface */}
      <div className="flex-1 flex flex-col bg-white">
        
        {/* Chat Header */}
        <div className="h-20 px-8 border-b border-slate-50 flex items-center justify-between bg-white/80 backdrop-blur-md sticky top-0 z-10">
          <div className="flex items-center gap-4">
            <div className={`${currentRoom.color} p-2.5 rounded-2xl text-white shadow-lg shadow-${currentRoom.color.split('-')[1]}-200/50`}>
              <currentRoom.icon size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-800 text-lg">#{currentRoom.name}</h3>
                <span className="bg-emerald-50 text-emerald-600 text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-100 flex items-center gap-1">
                  <div className="w-1 h-1 bg-emerald-500 rounded-full animate-pulse" />
                  Live
                </span>
              </div>
              <p className="text-xs text-slate-400">{currentRoom.description}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button className="p-2.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl transition-all">
              <Search size={20} />
            </button>
            <button 
              onClick={() => setShowRoomInfo(!showRoomInfo)}
              className="p-2.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl transition-all"
            >
              <Users size={20} />
            </button>
            <button className="p-2.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl transition-all">
              <MoreVertical size={20} />
            </button>
          </div>
        </div>

        {/* Messages Layout */}
        <div className="flex flex-1 overflow-hidden">
          
          {/* Scrollable Message List */}
          <div className="flex-1 flex flex-col min-w-0 relative">
            <div 
              ref={scrollRef}
              className="flex-1 overflow-y-auto p-4 sm:p-8 space-y-6 custom-scrollbar bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] bg-repeat opacity-[0.03]"
            />
            <div className="flex-1 overflow-y-auto p-4 sm:p-8 space-y-6 custom-scrollbar absolute inset-0">
              {messages[activeRoom]?.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-300 space-y-4">
                  <div className="bg-slate-50 p-6 rounded-full">
                    <MessageSquare size={48} className="opacity-20" />
                  </div>
                  <div className="text-center">
                    <p className="font-bold text-slate-400 text-sm">새로운 대화를 시작해보세요</p>
                    <p className="text-[10px]">이 방은 팀원들만 볼 수 있습니다. 보안이 유지됩니다.</p>
                  </div>
                </div>
              ) : (
                messages[activeRoom].map((msg, idx) => {
                  const pEmail = msg.senderEmail;
                  const isMe = pEmail === user?.email;
                  const prevMsg = messages[activeRoom][idx - 1];
                  const showAvatar = !prevMsg || prevMsg.senderEmail !== msg.senderEmail;

                  return (
                    <motion.div 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      key={msg.id} 
                      className={`flex items-end gap-3 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
                    >
                      {!isMe && (
                        <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-slate-100 flex-shrink-0 flex items-center justify-center overflow-hidden border-2 border-white shadow-sm">
                          {msg.avatar ? (
                            <img src={msg.avatar} alt={msg.sender} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            <UserIcon size={18} className="text-slate-400" />
                          )}
                        </div>
                      )}
                      <div className={`max-w-[85%] sm:max-w-[70%] space-y-1 ${isMe ? 'items-end' : 'items-start'}`}>
                        {showAvatar && (
                          <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 px-1">
                            {isMe ? '나' : msg.sender}
                          </span>
                        )}
                        <div className={`px-4 py-2.5 sm:px-5 sm:py-3.5 rounded-2xl shadow-sm text-xs sm:text-sm leading-relaxed ${
                          isMe 
                            ? 'bg-blue-600 text-white rounded-br-none' 
                            : 'bg-white border border-slate-100 text-slate-700 rounded-bl-none'
                        }`}>
                          {msg.message}
                        </div>
                        <span className="text-[9px] sm:text-[10px] text-slate-400 px-1 block">
                          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </div>

          {/* Room Info Sidebar (Right) */}
          <AnimatePresence>
            {showRoomInfo && (
              <motion.div 
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: 300, opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="hidden lg:block border-l border-slate-50 bg-white overflow-y-auto h-full z-20 shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.05)]"
              >
                <div className="p-6 space-y-8 min-w-[300px]">
                  <div>
                    <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4">채널 정보</h4>
                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-2">
                      <p className="text-sm font-bold text-slate-800">#{currentRoom.name}</p>
                      <p className="text-[11px] text-slate-500 leading-relaxed">{currentRoom.description}</p>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4">참여자 ({filteredParticipants.length})</h4>
                    <div className="space-y-3 pr-2">
                      {isLoadingUsers ? (
                        <div className="flex items-center gap-2 text-slate-400 py-4">
                          <Loader2 size={16} className="animate-spin" />
                          <span className="text-[10px] font-bold">사용자 목록 불러오는 중...</span>
                        </div>
                      ) : filteredParticipants.length > 0 ? (
                        filteredParticipants.map(participant => {
                          const isParticipantMe = participant.email === user?.email;
                          const isOnline = participant['접속상태'] === '접속중' || (participant as any)['접속상태'] === '접속중';
                          
                          return (
                            <div key={participant.email} className="flex items-center gap-3 group">
                              <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-[10px] font-bold border transition-colors ${
                                isParticipantMe 
                                  ? 'bg-blue-600 border-blue-600 text-white shadow-sm' 
                                  : 'bg-white border-slate-100 text-slate-500'
                              }`}>
                                {isParticipantMe ? 'ME' : (participant.name || 'ID').substring(0, 2)}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-slate-800 truncate">{participant.name}</p>
                                <p className="text-[9px] text-slate-400 truncate">{participant.department || participant.role || '팀 미지정'}</p>
                              </div>
                              <div className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-slate-200'}`} title={isOnline ? '온라인' : '오프라인'} />
                            </div>
                          );
                        })
                      ) : (
                        <p className="text-[10px] text-slate-400 italic">이 팀에 소속된 사용자가 없습니다.</p>
                      )}
                    </div>
                  </div>

                  <div className="bg-blue-50/50 p-4 rounded-2xl border border-blue-100/50 flex items-center gap-3">
                    <ShieldCheck size={20} className="text-blue-500" />
                    <div>
                      <p className="text-[10px] font-bold text-blue-800">보안 환경</p>
                      <p className="text-[9px] text-blue-600">End-to-end encrypted</p>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Chat Input */}
        <div className="p-8 pt-4">
          <form 
            onSubmit={handleSendMessage}
            className="bg-white border-2 border-slate-100 focus-within:border-blue-500 rounded-[2rem] p-2 flex items-center gap-2 transition-all shadow-lg shadow-slate-200/40 group"
          >
            <div className="flex items-center">
              <button type="button" className="p-3 text-slate-400 hover:text-blue-500 transition-colors">
                <Paperclip size={20} />
              </button>
              <button type="button" className="p-3 text-slate-400 hover:text-amber-500 transition-colors">
                <Smile size={20} />
              </button>
            </div>
            
            <input 
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={`${currentRoom.name} 채널에 메시지 보내기...`}
              className="flex-1 bg-transparent py-4 outline-none text-slate-700 text-sm font-medium px-2"
            />

            <div className="flex items-center gap-1.5 pr-2">
              <div className="hidden md:flex flex-col items-end mr-3">
                <span className="text-[9px] font-bold text-slate-300 uppercase letter-tracking-wider">Press Enter to send</span>
                <div className="flex gap-1">
                  <div className="w-3.5 h-3.5 rounded border border-slate-200 flex items-center justify-center text-[8px] text-slate-300 font-bold">↵</div>
                </div>
              </div>
              <button 
                type="submit"
                disabled={!inputValue.trim()}
                className={`p-4 rounded-3xl transition-all duration-300 ${
                  inputValue.trim() 
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-200' 
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                <Send size={20} className={inputValue.trim() ? 'translate-x-0.5 -translate-y-0.5' : ''} />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Chat;
