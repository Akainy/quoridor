// hooks/useQuoridor.ts
'use client';

import { useEffect, useRef, useState } from 'react';
import Pusher from 'pusher-js';
import { GameState, Wall, PlayerRole } from '@/types/game';

interface UseQuoridorProps {
  roomId: string;
  nickname: string;
}

export function useQuoridor({ roomId, nickname }: UseQuoridorProps) {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [myRole, setMyRole] = useState<PlayerRole>('spectator');
  const [isConnected, setIsConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  
  const gameStateRef = useRef<GameState | null>(null);
  const myRoleRef = useRef<PlayerRole>('spectator');

  const pusherKey = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const pusherCluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER || 'ap3';

  useEffect(() => {
    if (!roomId) return;
    if (!pusherKey) {
      setErrorMsg('⚠️ Pusher API Key가 누락되었습니다. 환경 변수를 확인하세요.');
      return;
    }

    const pusher = new Pusher(pusherKey, {
      cluster: pusherCluster,
      forceTLS: true,
    });

    const channel = pusher.subscribe(`room-${roomId}`);
    setIsConnected(true);

    // 👑 방장 전용 초기화 프로토콜
    const initializeGameAsHost = () => {
      // 대기 도중 이미 타인으로부터 상태를 전달받았다면 호스트 선언을 중단합니다.
      if (gameStateRef.current) return;

      const initialStore: GameState = {
        roomId,
        status: 'waiting',
        players: {
          player1: { id: 'p1', nickname, x: 4, y: 8, wallsLeft: 10, targetRow: 0 },
          player2: null
        },
        spectators: [],
        walls: [],
        turn: 'player1',
        winner: null
      };
      
      setMyRole('player1');
      myRoleRef.current = 'player1';
      setGameState(initialStore);
      gameStateRef.current = initialStore;

      sendAction('HOST_ANNOUNCE', initialStore);
    };

    // ⚡ 실시간 패킷 분기 리스너
    channel.bind('game-event', (data: any) => {
      const { type, payload, sender } = data;
      
      // 방 탐색 신호가 포착되었을 때 (내가 방장이라면 즉시 내 데이터 브로드캐스트)
      if (type === 'CHECK_ROOM' && sender !== nickname) {
        if (myRoleRef.current === 'player1' && gameStateRef.current) {
          sendAction('HOST_ANNOUNCE', gameStateRef.current);
        }
        return;
      }

      // 타인이 전송한 이벤트 동기화 처리
      if (sender !== nickname) {
        let currentState = gameStateRef.current ? { ...gameStateRef.current } : null;

        switch (type) {
          // 방장이 존재함을 감지했을 때
          case 'HOST_ANNOUNCE':
            if (myRoleRef.current === 'spectator' && !gameStateRef.current) {
              const incomingState = { ...payload } as GameState;
              
              // 1순위: P2 자리가 비어있다면 Player2로 롤업 및 매칭 신청
              if (!incomingState.players.player2) {
                setMyRole('player2');
                myRoleRef.current = 'player2';
                
                incomingState.players.player2 = { id: 'p2', nickname, x: 4, y: 0, wallsLeft: 10, targetRow: 8 };
                incomingState.status = 'playing';
                
                setGameState(incomingState);
                gameStateRef.current = incomingState;
                
                // 방장에게 플레이어2 난입 성공 소식을 통보
                sendAction('PLAYER2_JOIN', { nickname });
              } else {
                // 2순위: 이미 대전이 성사된 방이라면 관전자로 전환
                setMyRole('spectator');
                myRoleRef.current = 'spectator';
                if (!incomingState.spectators.includes(nickname)) {
                  incomingState.spectators.push(nickname);
                }
                setGameState(incomingState);
                gameStateRef.current = incomingState;
                sendAction('SYNC_STATE', incomingState);
              }
            }
            break;

          // 플레이어 2 승인 사인을 받았을 때
          case 'PLAYER2_JOIN':
            if (myRoleRef.current === 'player1' && currentState) {
              currentState.players.player2 = { id: 'p2', nickname: payload.nickname, x: 4, y: 0, wallsLeft: 10, targetRow: 8 };
              currentState.status = 'playing';
              setGameState({ ...currentState });
              gameStateRef.current = { ...currentState };
              sendAction('SYNC_STATE', currentState);
            }
            break;

          case 'SYNC_STATE':
            setGameState(payload);
            gameStateRef.current = payload;
            break;

          case 'SYNC_MOVE':
            setGameState(payload);
            gameStateRef.current = payload;
            break;

          case 'SYNC_WALL':
            setGameState(payload);
            gameStateRef.current = payload;
            break;
            
          case 'TRIGGER_RESET':
            setGameState(payload);
            gameStateRef.current = payload;
            if (myRoleRef.current === 'player2') {
              setMyRole('spectator');
              myRoleRef.current = 'spectator';
            }
            break;
        }
      }
    });

    // 🚀 채널 접속 직후 "방장 있나요?" 서치 레이더 기동
    sendAction('CHECK_ROOM', {});

    // 레이턴시 안정성을 확보하기 위해 대기 한계선을 650ms로 살짝 늘려 안정적으로 서열을 잡습니다.
    const hostTimeout = setTimeout(() => {
      if (!gameStateRef.current) {
        initializeGameAsHost();
      }
    }, 650);

    return () => {
      clearTimeout(hostTimeout);
      if (myRoleRef.current === 'player1' || myRoleRef.current === 'player2') {
        const resetStore: GameState = {
          roomId,
          status: 'waiting',
          players: { player1: null, player2: null },
          spectators: [],
          walls: [],
          turn: 'player1',
          winner: null
        };
        sendAction('TRIGGER_RESET', resetStore);
      }
      channel.unbind_all();
      pusher.unsubscribe(`room-${roomId}`);
    };
  }, [roomId, nickname, pusherKey, pusherCluster]);

  const sendAction = async (type: string, payload: any) => {
    try {
      await fetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, type, payload, sender: nickname }),
      });
    } catch (err) {
      console.error('Pusher 패킷 전송 실패:', err);
    }
  };

  const sendMovePiece = (x: number, y: number) => {
    const current = gameStateRef.current;
    if (!current || current.status !== 'playing') return;
    if (myRole === 'spectator') return;

    const activePlayer = current.players[myRole]!;
    activePlayer.x = x;
    activePlayer.y = y;

    if (y === activePlayer.targetRow) {
      current.status = 'finished';
      current.winner = myRole;
    } else {
      current.turn = current.turn === 'player1' ? 'player2' : 'player1';
    }

    setGameState({ ...current });
    gameStateRef.current = { ...current };
    sendAction('SYNC_MOVE', current);
  };

  const sendPlaceWall = (x: number, y: number, orientation: 'horizontal' | 'vertical') => {
    const current = gameStateRef.current;
    if (!current || current.status !== 'playing') return;
    if (myRole === 'spectator') return;

    const activePlayer = current.players[myRole]!;
    current.walls.push({ x, y, orientation });
    activePlayer.wallsLeft -= 1;
    current.turn = current.turn === 'player1' ? 'player2' : 'player1';

    setGameState({ ...current });
    gameStateRef.current = { ...current };
    sendAction('SYNC_WALL', current);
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