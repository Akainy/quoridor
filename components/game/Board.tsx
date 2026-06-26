// components/game/Board.tsx
'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'next/navigation';
import { Wall, ToastMessage } from '@/types/game';
import { useQuoridor } from '@/hooks/useQuoridor';
import { getValidMoves, canPlaceWall } from '@/lib/gameEngine';

export default function Board() {
  const params = useParams();
  const roomId = (params.roomId as string) || 'local-room';
  
  const [nickname, setNickname] = useState('플레이어');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [hoveredWall, setHoveredWall] = useState<Wall | null>(null);
  const [validMoves, setValidMoves] = useState<Array<[number, number]>>([]);
  
  // 🔔 토스트 알림 배열 상태
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // 이전 상태 추적용 refs
  const prevSpectatorsCount = useRef<number>(0);
  const prevGameStatus = useRef<string>('waiting');
  const prevHasP1 = useRef<boolean>(false);
  const prevHasP2 = useRef<boolean>(false);

  useEffect(() => {
    const savedName = sessionStorage.getItem('quoridor_nickname');
    if (savedName) setNickname(savedName);
  }, []);

  // ⚡ 실시간 멀티플레이용 커스텀 훅 (소켓 연결 단일 유지)
  const {
    gameState,
    myRole,
    isConnected,
    errorMsg,
    sendMovePiece,
    sendPlaceWall
  } = useQuoridor({ roomId, nickname });

  // 🔔 토스트 추가 및 자동 삭제 핸들러 (UI 간섭 방지)
  const addToast = (text: string, type: 'info' | 'warn' | 'success' = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, text, type }]);
    
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  };

  // 🔔 [정밀 튜닝] 게임 룸 상태 변동 추적 트리거
  useEffect(() => {
    if (!gameState) return;

    const currentSpectators = gameState.spectators || [];
    const p1 = gameState.players.player1;
    const p2 = gameState.players.player2;

    // 1. 관전자 난입 감지
    if (currentSpectators.length > prevSpectatorsCount.current) {
      const newSpectatorName = currentSpectators[currentSpectators.length - 1];
      if (newSpectatorName && (myRole !== 'spectator' || newSpectatorName !== nickname)) {
        addToast(`👀 관전자 [${newSpectatorName}]님이 입장하셨습니다.`, 'info');
      }
    }
    prevSpectatorsCount.current = currentSpectators.length;

    // 2. 인게임 도중 플레이어 이탈(새로고침) 정밀 감지
    const isPlayingState = prevGameStatus.current === 'playing';
    const playerDisconnected = (prevHasP1.current && !p1) || (prevHasP2.current && !p2);

    if (isPlayingState && (gameState.status === 'waiting' || playerDisconnected)) {
      addToast('⚠️ 상대방이 새로고침(또는 퇴장)하여 게임이 태초마을로 리셋되었습니다.', 'warn');
    }

    // 상태 동기화 기록 갱신
    prevGameStatus.current = gameState.status;
    prevHasP1.current = !!p1;
    prevHasP2.current = !!p2;

  }, [gameState, myRole, nickname]);

  const player1 = gameState?.players.player1;
  const player2 = gameState?.players.player2;

  // 내 차례 가이드라인 동적 연산
  useEffect(() => {
    if (player1 && player2 && gameState.status === 'playing' && gameState.turn === myRole) {
      const activePlayer = myRole === 'player1' ? player1 : player2;
      const opponent = myRole === 'player1' ? player2 : player1;
      const moves = getValidMoves(activePlayer, opponent, gameState.walls);
      setValidMoves(moves);
    } else {
      setValidMoves([]);
    }
  }, [gameState?.turn, gameState?.walls, player1, player2, myRole]);

  if (errorMsg) return <div className="text-center p-10 text-rose-400 font-bold bg-slate-950 min-h-screen flex items-center justify-center">{errorMsg}</div>;
  if (!gameState) return <div className="text-center p-10 text-white bg-slate-950 min-h-screen flex items-center justify-center font-mono">⚡ 멀티플레이 세션 동기화 중...</div>;

  const isWallPlaced = (x: number, y: number, orientation: 'horizontal' | 'vertical') => {
    return gameState.walls.some(w => w.x === x && w.y === y && w.orientation === orientation);
  };

  const isVerticalWallActive = (gridX: number, gridY: number) => {
    const wallX = Math.floor(gridX / 2);
    const wallY = Math.floor(gridY / 2);
    return isWallPlaced(wallX, wallY, 'vertical') || isWallPlaced(wallX, wallY - 1, 'vertical');
  };

  const isHorizontalWallActive = (gridX: number, gridY: number) => {
    const wallX = Math.floor(gridX / 2);
    const wallY = Math.floor(gridY / 2);
    return isWallPlaced(wallX, wallY, 'horizontal') || isWallPlaced(wallX - 1, wallY, 'horizontal');
  };

  const isMyTurn = gameState.turn === myRole && gameState.status === 'playing';

  const isDark = theme === 'dark';
  const bgClass = isDark ? 'bg-slate-950 text-white' : 'bg-orange-50/40 text-slate-800';
  const panelClass = isDark ? 'bg-slate-900 border-slate-800 shadow-xl' : 'bg-white border-amber-200 shadow-md';
  const boardBgClass = isDark ? 'bg-slate-900 border-slate-800' : 'bg-amber-100/70 border-amber-200/80';
  const tileClass = isDark ? 'bg-slate-800 border-slate-700/50' : 'bg-amber-50 border-amber-200/70';
  const helpBoxClass = isDark ? 'bg-slate-900/50 border-slate-800' : 'bg-white border-amber-100 shadow-sm';

  return (
    <div className={`flex flex-col items-center justify-center min-h-screen p-6 select-none transition-colors duration-300 relative ${bgClass}`}>
      
      {/* 🔔 모던 슬라이딩 애니메이션이 주입된 고성능 토스트 컨테이너 */}
      <div className="fixed bottom-6 right-6 flex flex-col gap-2.5 z-50 pointer-events-none max-w-sm w-full">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`p-4 rounded-xl shadow-2xl border text-xs font-bold flex items-center gap-2.5 transition-all duration-300 transform scale-100 translate-x-0 pointer-events-auto animate-in slide-in-from-right-5 fade-in ${
              toast.type === 'warn'
                ? 'bg-rose-500/95 text-white border-rose-400 shadow-rose-500/20'
                : toast.type === 'success'
                ? 'bg-emerald-500/95 text-white border-emerald-400 shadow-emerald-500/20'
                : 'bg-slate-900/95 text-slate-100 border-slate-700 shadow-slate-950/40'
            }`}
          >
            <span className="text-sm">{toast.type === 'warn' ? '⚠️' : '🔔'}</span>
            <div className="flex-1 tracking-wide leading-relaxed">{toast.text}</div>
          </div>
        ))}
      </div>

      {/* 역할 마커 레이블 배너 */}
      <div className="mb-4 text-xs font-mono px-4 py-1.5 rounded-full bg-slate-900/90 border border-slate-800 text-slate-400 shadow-inner">
        나의 할당 권한:{' '}
        <span className={`font-bold uppercase ${myRole === 'spectator' ? 'text-amber-400' : 'text-emerald-400'}`}>
          {myRole === 'player1' ? '🔵 플레이어 1' : myRole === 'player2' ? '🔴 플레이어 2' : '👀 관전자'}
        </span>
        {gameState.status === 'waiting' && <span className="text-rose-400 ml-2 animate-pulse font-sans font-bold">(상대 대기중...)</span>}
      </div>

      {gameState.status === 'finished' && (
        <div className="mb-6 bg-gradient-to-r from-yellow-500 to-amber-600 p-4 rounded-2xl shadow-lg font-black text-center text-xl animate-bounce text-slate-950 w-full max-w-lg">
          🎉 {gameState.winner === 'player1' ? player1?.nickname : player2?.nickname} 승리! 🎉
        </div>
      )}

      {/* 대진 정보판 */}
      <div className={`w-full max-w-lg flex justify-between items-center mb-6 p-4 rounded-2xl border transition-colors duration-300 ${panelClass}`}>
        <div className={`p-3 rounded-xl transition-all duration-300 ${player2 ? (gameState.turn === 'player2' ? 'bg-rose-500/20 ring-2 ring-rose-500 scale-105' : 'opacity-60') : 'opacity-30'}`}>
          <span className="font-bold text-rose-500 block text-sm">🔴 {player2 ? player2.nickname : '대기중...'}</span>
          <span className="text-xs font-medium">🧱 남은 벽: {player2 ? player2.wallsLeft : 0}개</span>
        </div>
        <div className="font-black text-xs text-slate-500 bg-slate-950 px-3 py-1 rounded-full border border-slate-800 shadow-inner">VS</div>
        <div className={`p-3 rounded-xl text-right transition-all duration-300 ${player1 ? (gameState.turn === 'player1' ? 'bg-indigo-500/20 ring-2 ring-indigo-500 scale-105' : 'opacity-60') : 'opacity-30'}`}>
          <span className="font-bold text-indigo-500 block text-sm">🔵 {player1 ? player1.nickname : '대기중...'}</span>
          <span className="text-xs font-medium">🧱 남은 벽: {player1 ? player1.wallsLeft : 0}개</span>
        </div>
      </div>

      {/* 격자형 메인 보드판 */}
      <div className={`p-5 rounded-3xl border shadow-2xl transition-colors duration-300 ${boardBgClass}`}>
        <div className="grid grid-cols-[48px_14px_48px_14px_48px_14px_48px_14px_48px_14px_48px_14px_48px_14px_48px_14px_48px] grid-rows-[48px_14px_48px_14px_48px_14px_48px_14px_48px_14px_48px_14px_48px_14px_48px_14px_48px] gap-0">
          {Array.from({ length: 17 }).map((_, gy) => {
            return Array.from({ length: 17 }).map((_, gx) => {
              const isTile = gy % 2 === 0 && gx % 2 === 0;
              const isVerticalGap = gy % 2 === 0 && gx % 2 === 1;
              const isHorizontalGap = gy % 2 === 1 && gx % 2 === 0;
              const isCenterIntersection = gy % 2 === 1 && gx % 2 === 1;

              const x = Math.floor(gx / 2);
              const y = Math.floor(gy / 2);

              if (isTile) {
                const isP1 = player1?.x === x && player1?.y === y;
                const isP2 = player2?.x === x && player2?.y === y;
                const isMoveCandidate = validMoves.some(([mx, my]) => mx === x && my === y);

                return (
                  <div
                    key={`tile-${x}-${y}`}
                    className={`w-[48px] h-[48px] rounded-xl flex items-center justify-center border transition-all duration-200 ${
                      isMoveCandidate
                        ? 'bg-emerald-500/20 border-emerald-500 cursor-pointer shadow-[0_0_14px_rgba(16,185,129,0.4)] scale-102'
                        : `${tileClass} ${isMyTurn ? 'hover:bg-slate-700/30' : ''}`
                    }`}
                    onClick={() => isMoveCandidate && sendMovePiece(x, y)}
                  >
                    {isP1 && <div className={`w-8 h-8 bg-indigo-500 rounded-full shadow-md ring-4 ${isDark ? 'ring-slate-900' : 'ring-white'} transform scale-100 transition-transform`} />}
                    {isP2 && <div className={`w-8 h-8 bg-rose-500 rounded-full shadow-md ring-4 ${isDark ? 'ring-slate-900' : 'ring-white'} transform scale-100 transition-transform`} />}
                  </div>
                );
              }

              if (isVerticalGap) {
                const placed = isVerticalWallActive(gx, gy);
                const isHovered = isMyTurn && hoveredWall && hoveredWall.orientation === 'vertical' && hoveredWall.x === x && (hoveredWall.y === y || hoveredWall.y === y - 1);
                const isValid = hoveredWall && canPlaceWall(hoveredWall, gameState);

                return (
                  <div
                    key={`v-gap-${gx}-${gy}`}
                    className={`w-[14px] h-[48px] transition-all duration-150 ${isMyTurn ? 'cursor-pointer' : ''} ${
                      placed
                        ? 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.6)] z-10'
                        : isHovered
                        ? isValid ? 'bg-amber-400/60 z-10' : 'bg-rose-500/60 z-10'
                        : isDark ? 'hover:bg-slate-800/30' : 'hover:bg-amber-200/30'
                    }`}
                    onMouseEnter={() => isMyTurn && y < 8 && setHoveredWall({ x, y, orientation: 'vertical' })}
                    onMouseLeave={() => setHoveredWall(null)}
                    onClick={() => isMyTurn && y < 8 && sendPlaceWall(x, y, 'vertical')}
                  />
                );
              }

              if (isHorizontalGap) {
                const placed = isHorizontalWallActive(gx, gy);
                const isHovered = isMyTurn && hoveredWall && hoveredWall.orientation === 'horizontal' && hoveredWall.y === y && (hoveredWall.x === x || hoveredWall.x === x - 1);
                const isValid = hoveredWall && canPlaceWall(hoveredWall, gameState);

                return (
                  <div
                    key={`h-gap-${gx}-${gy}`}
                    className={`h-[14px] w-[48px] transition-all duration-150 ${isMyTurn ? 'cursor-pointer' : ''} ${
                      placed
                        ? 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.6)] z-10'
                        : isHovered
                        ? isValid ? 'bg-amber-400/60 z-10' : 'bg-rose-500/60 z-10'
                        : isDark ? 'hover:bg-slate-800/30' : 'hover:bg-amber-200/30'
                    }`}
                    onMouseEnter={() => isMyTurn && x < 8 && setHoveredWall({ x, y, orientation: 'horizontal' })}
                    onMouseLeave={() => setHoveredWall(null)}
                    onClick={() => isMyTurn && x < 8 && sendPlaceWall(x, y, 'horizontal')}
                  />
                );
              }

              if (isCenterIntersection) {
                const hasV = isVerticalWallActive(gx, gy);
                const hasH = isHorizontalWallActive(gx, gy);
                return (
                  <div key={`center-${gx}-${gy}`} className={`w-[14px] h-[14px] transition-colors duration-150 ${hasV || hasH ? 'bg-amber-500 z-10' : 'bg-transparent'}`} />
                );
              }
              return null;
            });
          })}
        </div>
      </div>

      <div className={`mt-6 text-xs text-center w-full max-w-lg space-y-1.5 p-4 rounded-xl border shadow-sm transition-colors duration-300 ${helpBoxClass}`}>
        <p>🟢 내 차례가 되면 움직일 수 있는 칸 주변에 에메랄드빛 힌트가 반짝입니다.</p>
        <p>👥 3번째 입장 유저부터는 실시간으로 말의 이동과 벽 설치를 관전할 수 있습니다.</p>
      </div>

      {/* 테마 스위치 */}
      <div className="mt-6 flex items-center justify-center gap-3">
        <span className="text-xs font-semibold tracking-wide">☀️ 라이트</span>
        <button
          onClick={() => setTheme(prev => prev === 'dark' ? 'light' : 'dark')}
          className={`w-12 h-6 flex items-center rounded-full p-1 shadow-inner transition-colors duration-300 ${isDark ? 'bg-indigo-600 justify-end' : 'bg-amber-400 justify-start'}`}
        >
          <div className="bg-white w-4 h-4 rounded-full shadow-md transition-all duration-200" />
        </button>
        <span className="text-xs font-semibold tracking-wide">🌙 다크</span>
      </div>
    </div>
  );
}