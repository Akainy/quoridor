// hooks/useQuoridor.ts
'use client';

import { useEffect, useRef, useState } from 'react';
import { GameState, Wall, PlayerRole } from '@/types/game';

interface UseQuoridorProps {
  roomId: string;
  nickname: string;
}

export function useQuoridor({ roomId, nickname }: UseQuoridorProps) {
  const socketRef = useRef<WebSocket | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [myRole, setMyRole] = useState<PlayerRole>('spectator');
  const [isConnected, setIsConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!roomId) return;

    // 👑 로컬 개발(localhost)과 Vercel 상용 배포 환경 자동 스위칭 가드
    let wsUrl = '';
    
    if (window.location.hostname === 'localhost') {
      // 1. 내 컴퓨터 로컬 환경일 때는 우리가 띄운 소켓 브릿지 서버(3001 포트)로 우회
      wsUrl = `ws://localhost:3001/api/ws?roomId=${roomId}&nickname=${encodeURIComponent(nickname)}`;
    } else {
      // 2. Vercel 상용 환경일 때는 https/http 프로토콜을 파악하여 wss/ws로 동적 바인딩
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${protocol}//${window.location.host}/api/ws?roomId=${roomId}&nickname=${encodeURIComponent(nickname)}`;
    }

    console.log('⚡ 웹소켓 연결 타겟 주소:', wsUrl);
    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      setErrorMsg(null);
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);

        switch (message.type) {
          case 'INIT_ROLE':
            setMyRole(message.role);
            setGameState(message.gameState);
            break;

          case 'GAME_STATE_UPDATE':
            setGameState(message.gameState);
            break;

          case 'ERROR':
            setErrorMsg(message.message);
            break;
        }
      } catch (err) {
        console.error('웹소켓 메시지 파싱 에러:', err);
      }
    };

    ws.onclose = () => {
      setIsConnected(false);
    };

    ws.onerror = () => {
      setErrorMsg('⚠️ 실시간 게임 서버와 연결 중 오류가 발생했습니다.');
    };

    return () => {
      ws.close();
    };
  }, [roomId, nickname]);

  const sendMovePiece = (x: number, y: number) => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'MOVE_PIECE',
        payload: { x, y }
      }));
    }
  };

  const sendPlaceWall = (x: number, y: number, orientation: 'horizontal' | 'vertical') => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'PLACE_WALL',
        payload: { x, y, orientation }
      }));
    }
  };

  return {
    gameState,
    myRole,
    isConnected,
    errorMsg,
    sendMovePiece,
    sendPlaceWall
  };
}