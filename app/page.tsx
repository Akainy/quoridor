// app/page.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function Lobby() {
  const router = useRouter();
  const [nickname, setNickname] = useState('');
  const [roomIdInput, setRoomIdInput] = useState('');
  const [error, setError] = useState('');

  // 랜덤한 방 ID 생성 함수 (예: qr-8a2f)
  const generateRandomRoomId = () => {
    return 'qr-' + Math.random().toString(36).substring(2, 6);
  };

  // 방 만들기 요청
  const handleCreateRoom = () => {
    if (!nickname.trim()) {
      setError('⚠️ 게임에서 사용할 닉네임을 입력해주세요.');
      return;
    }
    setError('');
    const newRoomId = generateRandomRoomId();
    // 세션 스토리지에 닉네임 임시 저장 (게임 페이지에서 꺼내 쓰기 위함)
    sessionStorage.setItem('quoridor_nickname', nickname.trim());
    // 해당 방 주소로 이동
    router.push(`/game/${newRoomId}`);
  };

  // 기존 방 참여 요청
  const handleJoinRoom = () => {
    if (!nickname.trim()) {
      setError('⚠️ 게임에서 사용할 닉네임을 입력해주세요.');
      return;
    }
    if (!roomIdInput.trim()) {
      setError('⚠️ 참여할 방 코드를 입력해주세요.');
      return;
    }
    setError('');
    sessionStorage.setItem('quoridor_nickname', nickname.trim());
    router.push(`/game/${roomIdInput.trim().toLowerCase()}`);
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-slate-950 text-white p-6 select-none transition-colors duration-300">
      <div className="w-full max-w-md p-8 bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl flex flex-col items-center">
        
        {/* 타이틀 로고 */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-black bg-gradient-to-r from-indigo-400 via-amber-400 to-rose-400 bg-clip-text text-transparent tracking-tight">
            QUORIDOR
          </h1>
          <p className="text-xs text-slate-500 mt-1.5 font-medium tracking-wide">
            실시간 전략 웹 보드게임 쿼리도
          </p>
        </div>

        {/* 입력 폼 섹션 */}
        <div className="w-full space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
              1. 닉네임 설정
            </label>
            <input
              type="text"
              maxLength={12}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="닉네임을 입력하세요 (최대 12자)"
              className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-sm font-medium focus:outline-none focus:border-indigo-500 text-slate-200 transition-all placeholder:text-slate-600"
            />
          </div>

          <hr className="border-slate-800/60 my-2" />

          {/* 행동 선택 분기 */}
          <div className="space-y-3">
            <label className="block text-xs font-bold text-slate-400 mb-1 uppercase tracking-wider">
              2. 게임 시작하기
            </label>
            
            {/* 버튼 A: 새 게임 만들기 */}
            <button
              onClick={handleCreateRoom}
              className="w-full py-3.5 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white rounded-xl font-bold text-sm shadow-lg shadow-indigo-600/20 transition-all transform active:scale-[0.99]"
            >
              👑 새 게임 방 만들기
            </button>

            <div className="flex items-center justify-center gap-2 my-2 text-slate-600 text-xs font-bold">
              <span className="w-full h-[1px] bg-slate-800/60"></span>
              <span>OR</span>
              <span className="w-full h-[1px] bg-slate-800/60"></span>
            </div>

            {/* 기존 방 입장 폼 */}
            <div className="flex gap-2">
              <input
                type="text"
                value={roomIdInput}
                onChange={(e) => setRoomIdInput(e.target.value)}
                placeholder="방 코드 (예: qr-abcd)"
                className="flex-1 px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-sm font-medium focus:outline-none focus:border-amber-500 text-slate-200 transition-all placeholder:text-slate-600 uppercase"
              />
              <button
                onClick={handleJoinRoom}
                className="px-5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-sm transition-all transform active:scale-[0.99] whitespace-nowrap"
              >
                참가
              </button>
            </div>
          </div>
        </div>

        {/* 에러 피드백 문구 */}
        {error && (
          <p className="mt-4 text-xs font-semibold text-rose-400 animate-pulse">
            {error}
          </p>
        )}

        {/* 미니 룰 가이드 */}
        <div className="mt-8 pt-5 border-t border-slate-800/60 w-full text-[11px] text-slate-500 text-center leading-relaxed">
          먼저 방을 만든 후 주소를 복사해 친구에게 전달하면,<br />
          실시간으로 **1:1 대전** 또는 **실시간 관전**이 시작됩니다.
        </div>
      </div>
    </div>
  );
}