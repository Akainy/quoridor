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

    // Vercel Serverless WebSocket 주소 설정 (배포 환경과 로컬 환경 동시 대응)
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    // const wsUrl = `${protocol}//${window.location.host}/api/ws?roomId=${roomId}&nickname=${encodeURIComponent(nickname)}`;
    // hooks/useQuoridor.ts 내의 주소 할당 로직 교체
    // 기존 상용 배포용 주소 대신 로컬 3001 포트로 다이렉트 꽂아줍니다.
    const wsUrl = `ws://localhost:3001/api/ws?roomId=${roomId}&nickname=${encodeURIComponent(nickname)}`;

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
          // 1. 방 접속 시 내 역할 할당 및 초기 상태 동기화
          case 'INIT_ROLE':
            setMyRole(message.role);
            setGameState(message.gameState);
            break;

          // 2. 누군가 움직이거나 벽을 두어 전체 판 상황이 업데이트됨
          case 'GAME_STATE_UPDATE':
            setGameState(message.gameState);
            break;

          // 3. 누군가 퇴장하거나 에러가 발생한 경우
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

    // 컴포넌트 언마운트 시 웹소켓 연결 해제 (메모리 누수 방지)
    return () => {
      ws.close();
    };
  }, [roomId, nickname]);

  // 서버로 말을 움직였다고 전송하는 함수
  const sendMovePiece = (x: number, y: number) => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'MOVE_PIECE',
        payload: { x, y }
      }));
    }
  };

  // 서버로 벽을 배치했다고 전송하는 함수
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