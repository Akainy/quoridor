// app/game/[roomId]/page.tsx
'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Board from '../../../components/game/Board';

export default function GameRoom() {
  const params = useParams();
  const router = useRouter();
  const roomId = (params.roomId as string) || '';
  
  const [copied, setCopied] = useState(false);

  // 방 번호 복사 함수
  const handleCopyRoomId = async () => {
    try {
      await navigator.clipboard.writeText(roomId.toUpperCase());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('방 코드 복사 실패:', err);
    }
  };

  // 👑 로비로 탈출하는 함수
  const handleGoToLobby = () => {
    if (confirm('🚪 게임방을 나가고 로비로 돌아가시겠습니까?')) {
      router.push('/');
    }
  };

  return (
    <main className="relative">
      {/* 👑 업그레이드된 좌측 상단 방 정보 + 복사 + 로비 탈출 통합 패널 */}
      <div className="absolute top-4 left-4 z-50 flex items-center gap-2 bg-slate-900/90 border border-slate-800 px-3 py-2 rounded-xl shadow-2xl backdrop-blur-sm transition-all hover:border-slate-700">
        
        {/* 1. 방 정보 표시 */}
        <span className="text-[11px] font-mono text-slate-400">
          ROOM: <span className="text-amber-400 font-black uppercase tracking-wider">{roomId}</span>
        </span>
        
        <div className="w-[1px] h-3 bg-slate-800" />
        
        {/* 2. 클립보드 복사 버튼 */}
        <button
          onClick={handleCopyRoomId}
          className={`text-[10px] font-bold px-2 py-0.5 rounded-md transition-all active:scale-95 ${
            copied 
              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
              : 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/50'
          }`}
        >
          {copied ? '✓ 복사완료' : '📋 코드복사'}
        </button>

        <div className="w-[1px] h-3 bg-slate-800" />

        {/* 3. 로비로 가기 버튼 */}
        <button
          onClick={handleGoToLobby}
          className="text-[10px] font-bold px-2 py-0.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 border border-rose-500/20 rounded-md transition-all active:scale-95"
        >
          🚪 로비로
        </button>
      </div>
      
      {/* 메인 보드 컴포넌트 호출 */}
      <Board />
    </main>
  );
}