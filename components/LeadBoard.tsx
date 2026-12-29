import React, { useRef, useState } from 'react';
import { Edit3, Loader2, Phone, Plus, Trash2 } from 'lucide-react';
import { Lead, LeadStatus } from '../types';

/** 상담 단계. 왼쪽에서 오른쪽으로 진행 */
export const STAGES: { id: LeadStatus; hint: string; dot: string; top: string; over: string }[] = [
  { id: LeadStatus.NEW, hint: '새로 들어온 문의', dot: 'bg-blue-500', top: 'border-t-blue-500', over: 'bg-blue-50 ring-blue-400' },
  { id: LeadStatus.CONSULTING, hint: '연락하고 상담하는 중', dot: 'bg-amber-500', top: 'border-t-amber-500', over: 'bg-amber-50 ring-amber-400' },
  { id: LeadStatus.TRIAL, hint: '체험 날짜를 잡음', dot: 'bg-purple-500', top: 'border-t-purple-500', over: 'bg-purple-50 ring-purple-400' },
  { id: LeadStatus.WON, hint: '수강 등록까지 마침', dot: 'bg-emerald-500', top: 'border-t-emerald-500', over: 'bg-emerald-50 ring-emerald-400' },
  { id: LeadStatus.LOST, hint: '나중에 다시 연락', dot: 'bg-slate-400', top: 'border-t-slate-400', over: 'bg-slate-100 ring-slate-400' },
];
/** 시트에 모르는 단계가 적혀 있어도 카드가 사라지지 않게 '신규'에 둠 */
export const stageOf = (l: Lead): LeadStatus => (STAGES.some((s) => s.id === l.status) ? l.status : LeadStatus.NEW);

/** '신규로', '상담중으로' 처럼 받침에 맞춰 붙임 */
export const toward = (s: string) => { const c = (s.charCodeAt(s.length - 1) - 0xac00) % 28; return `'${s}'${c && c !== 8 ? '으로' : '로'}`; };
/** 시트가 숫자로 바꾸면서 떨어진 맨 앞의 0 을 되살려 보여 줌 */
export const showPhone = (v: string) => {
  let d = String(v || '').replace(/\D/g, '');
  if (/^1[016789]\d{7,8}$/.test(d)) d = `0${d}`;
  return /^01\d{8,9}$/.test(d) ? d.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3') : v;
};
const sourceColor = (s: string) => ({ '인스타그램': 'bg-pink-50 text-pink-700', '지인소개': 'bg-emerald-50 text-emerald-700', '블로그': 'bg-green-50 text-green-700' } as Record<string, string>)[s] || 'bg-slate-100 text-slate-600';

interface Props {
  leads: Lead[];
  saving: string[];
  filtered: boolean;
  onMove: (lead: Lead, to: LeadStatus) => void;
  onEdit: (lead: Lead) => void;
  onDelete: (id: string) => void;
  onAdd: (status: LeadStatus) => void;
}

const LeadBoard: React.FC<Props> = ({ leads, saving, filtered, onMove, onEdit, onDelete, onAdd }) => {
  const [dragId, setDragId] = useState('');
  const [over, setOver] = useState<LeadStatus | ''>('');
  const depth = useRef(0); // 카드 위를 지날 때 칸을 벗어난 것으로 잘못 보지 않게 셈

  const end = () => { setDragId(''); setOver(''); depth.current = 0; };
  const drop = (e: React.DragEvent, to: LeadStatus) => {
    if (!dragId) return;
    e.preventDefault();
    const lead = leads.find((l) => l.id === dragId);
    end();
    if (lead && stageOf(lead) !== to) onMove(lead, to);
  };

  return (
    <section aria-label="상담 칸반 보드" className="overflow-x-auto pb-4 -mx-1 px-1 snap-x snap-mandatory lg:snap-none">
      <div className="flex gap-3 items-stretch min-w-full w-max xl:w-full">
        {STAGES.map((s) => {
          const cards = leads.filter((l) => stageOf(l) === s.id);
          return (
            <section
              key={s.id}
              aria-label={`${s.id} ${cards.length}명`}
              data-stage={s.id}
              onDragEnter={(e) => { if (!dragId) return; e.preventDefault(); if (over !== s.id) { setOver(s.id); depth.current = 1; } else depth.current += 1; }}
              onDragOver={(e) => { if (dragId) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }}
              onDragLeave={() => { if (over === s.id && --depth.current <= 0) setOver(''); }}
              onDrop={(e) => drop(e, s.id)}
              className={`snap-start shrink-0 w-[82vw] sm:w-[280px] xl:w-auto xl:flex-1 xl:min-w-[196px] flex flex-col rounded-2xl border-t-4 ${s.top} transition-colors ${over === s.id ? `${s.over} ring-2` : 'bg-slate-100/70'}`}
            >
              <header className="px-4 pt-3 pb-2">
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-slate-800 text-base">{s.id}</h2>
                  <span className="text-sm font-bold text-slate-600 bg-white rounded-full px-2.5 leading-6">{cards.length}</span>
                  <button type="button" onClick={() => onAdd(s.id)} aria-label={`${s.id}에 상담 등록`} title={`${s.id}에 상담 등록`} className="ml-auto p-2 -mr-2 rounded-lg text-slate-500 hover:bg-white hover:text-blue-700">
                    <Plus size={18} />
                  </button>
                </div>
                <p className="text-xs text-slate-500">{s.hint}</p>
              </header>

              <div className="flex-1 min-h-[180px] max-h-[68vh] overflow-y-auto px-3 pb-3 space-y-3">
                {cards.map((lead) => {
                  const busy = saving.includes(lead.id);
                  return (
                    <article
                      key={lead.id}
                      draggable
                      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', lead.name); setDragId(lead.id); }}
                      onDragEnd={end}
                      className={`bg-white rounded-xl border border-slate-200 p-4 shadow-sm hover:shadow-md transition-shadow cursor-grab active:cursor-grabbing ${dragId === lead.id ? 'opacity-40' : ''}`}
                    >
                      <div className="flex items-start gap-2">
                        <button type="button" onClick={() => onEdit(lead)} className="font-bold text-slate-900 text-base text-left break-words min-w-0 hover:text-blue-700 hover:underline underline-offset-4">
                          {lead.name || '이름 없음'}
                        </button>
                        {busy && <Loader2 size={16} className="animate-spin text-blue-600 mt-1 shrink-0" aria-label="저장하는 중" />}
                        <div className="ml-auto flex shrink-0 -mt-1.5 -mr-2">
                          <button type="button" onClick={() => onEdit(lead)} aria-label={`${lead.name} 고치기`} className="p-2 rounded-lg text-slate-400 hover:text-blue-700 hover:bg-blue-50"><Edit3 size={16} /></button>
                          <button type="button" onClick={() => onDelete(lead.id)} aria-label={`${lead.name} 삭제`} className="p-2 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50"><Trash2 size={16} /></button>
                        </div>
                      </div>
                      {lead.phone && (
                        <a href={`tel:${showPhone(lead.phone).replace(/[^\d+]/g, '')}`} draggable={false} className="inline-flex items-center gap-1.5 text-sm text-slate-700 py-1 hover:text-blue-700">
                          <Phone size={13} className="text-slate-400" />{showPhone(lead.phone)}
                        </a>
                      )}
                      {lead.notes && <p className="text-[13px] leading-relaxed text-slate-600 line-clamp-3 mt-1 break-words" title={lead.notes}>{lead.notes}</p>}
                      <div className="flex flex-wrap items-center gap-2 mt-3 text-xs">
                        {lead.source && <span className={`px-2 py-0.5 rounded-md font-bold ${sourceColor(lead.source)}`}>{lead.source}</span>}
                        <span className="text-slate-500">{lead.createdAt.slice(0, 10)}</span>
                      </div>
                      <label className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
                        <span className="shrink-0">단계</span>
                        <select
                          value={stageOf(lead)}
                          aria-label={`${lead.name} 단계 옮기기`}
                          onChange={(e) => onMove(lead, e.target.value as LeadStatus)}
                          className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-lg px-2 py-2 text-sm font-bold text-slate-700 cursor-pointer"
                        >
                          {STAGES.map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}
                        </select>
                      </label>
                    </article>
                  );
                })}
                {!cards.length && (
                  <p className="text-sm text-slate-500 text-center border-2 border-dashed border-slate-300 rounded-xl px-3 py-8 break-keep">
                    {filtered ? '찾는 상담이 없습니다.' : '카드를 여기로 끌어 놓으세요.'}
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
};

export default LeadBoard;
