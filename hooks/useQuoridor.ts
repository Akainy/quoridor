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

    // 1. Pusher 클라이언트 초기화
    const pusher = new Pusher(pusherKey, {
      cluster: pusherCluster,
      forceTLS: true,
    });

    // 2. 👑 중복 방장을 막기 위해 '일반 채널' 대신 고유방 기반 '공용 채널'로 안전하게 변경
    const channel = pusher.subscribe(`room-${roomId}`);
    setIsConnected(true);

    // 👑 방장(Player1) 세션 생성기
    const createHostState = () => {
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

      // 내가 방장 자리를 선점했음을 채널에 대대적으로 방송
      sendAction('HOST_ANNOUNCE', initialStore);
    };

    // ⚡ 실시간 수신 이벤트 파이프라인
    channel.bind('game-event', (data: any) => {
      const { type, payload, sender } = data;
      
      // 누군가 새로 들어와서 방 상태를 물어볼 때 (방장인 경우 즉시 내 데이터 재전송)
      if (type === 'CHECK_ROOM' && sender !== nickname) {
        if (myRoleRef.current === 'player1' && gameStateRef.current) {
          sendAction('HOST_ANNOUNCE', gameStateRef.current);
        }
        return;
      }

      // 다른 유저가 발생시킨 액션 처리
      if (sender !== nickname) {
        let currentState = gameStateRef.current ? { ...gameStateRef.current } : null;

        switch (type) {
          // 방장이 존재하는 세션을 응답받았을 때
          case 'HOST_ANNOUNCE':
            // 🛡️ 내가 아직 배정받은 역할이 없는 순수 진입 상태일 때만 역할을 판정합니다.
            if (myRoleRef.current === 'spectator' && !gameStateRef.current) {
              const freshState = { ...payload } as GameState;
              
              // 1순위: 플레이어 2 자리가 비어있다면 즉시 참전 신청
              if (!freshState.players.player2) {
                setMyRole('player2');
                myRoleRef.current = 'player2';
                
                freshState.players.player2 = { id: 'p2', nickname, x: 4, y: 0, wallsLeft: 10, targetRow: 8 };
                freshState.status = 'playing';
                
                setGameState(freshState);
                gameStateRef.current = freshState;
                
                // 방장에게 플레이어 2가 자리에 안착했음을 전달
                sendAction('PLAYER2_JOINED_CONFIRM', { nickname });
              } else {
                // 2순위: 이미 대전진영이 꽉 찼다면 관전자로 자동 명단 배치
                setMyRole('spectator');
                myRoleRef.current = 'spectator';
                if (!freshState.spectators.includes(nickname)) {
                  freshState.spectators.push(nickname);
                }
                setGameState(freshState);
                gameStateRef.current = freshState;
                sendAction('SYNC_STATE', freshState);
              }
            }
            break;

          // 플레이어 2가 방 안착에 성공하여 방장에게 세션 결합을 요청할 때
          case 'PLAYER2_JOINED_CONFIRM':
            if (myRoleRef.current === 'player1' && currentState) {
              currentState.players.player2 = { id: 'p2', nickname: payload.nickname, x: 4, y: 0, wallsLeft: 10, targetRow: 8 };
              currentState.status = 'playing';
              setGameState({ ...currentState });
              gameStateRef.current = { ...currentState };
              // 최종 결합된 완벽한 대진표를 전체 화면에 뿌림
              sendAction('SYNC_STATE', currentState);
            }
            break;

          case 'SYNC_STATE':
          case 'SYNC_MOVE':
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

    // 🚀 [핵심 로직] 방에 입장하자마자 "기존 방장님 계신가요?" 무조건 레이더 발사
    sendAction('CHECK_ROOM', {});

    // 서버리스 네트워크 레이턴시 마진을 850ms로 넉넉히 확보하여
    // 기존 방장의 대답을 충분히 기다린 후, 응답이 전혀 없을 때만 독단적 호스트로 개설하게 만듭니다.
    const setupTimeout = setTimeout(() => {
      if (!gameStateRef.current) {
        createHostState();
      }
    }, 850);

    return () => {
      clearTimeout(setupTimeout);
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