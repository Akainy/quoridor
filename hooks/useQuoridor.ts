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
  
  // 상태 변경을 위한 실시간 릴레이 전용 ref들
  const gameStateRef = useRef<GameState | null>(null);
  const myRoleRef = useRef<PlayerRole>('spectator');

  // Pusher 키 검증 가드
  const pusherKey = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const pusherCluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER || 'ap3';

  useEffect(() => {
    if (!roomId) return;
    if (!pusherKey) {
      setErrorMsg('⚠️ Pusher API Key가 누락되었습니다. 환경 변수를 확인하세요.');
      return;
    }

    // 1. Pusher 인스턴스 브라우저 로드 및 연결
    const pusher = new Pusher(pusherKey, {
      cluster: pusherCluster,
      forceTLS: true,
    });

    // 2. 고유 방 ID 기반 채널 구독 (presence 대신 public 채널로 간소화하여 동기화 극대화)
    const channel = pusher.subscribe(`room-${roomId}`);

    setIsConnected(true);

    // 3. 최초 진입 시, 방이 비어 있다면 호스트(player1) 권한 부여 및 게임 상태 조립
    // 실제 실무 스펙에서는 서버 세션을 보지만, Pusher 우회 환경에서는 최초 패킷을 쏘며 판을 설계합니다.
    const initializeGame = () => {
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

      // 내가 호스트로 방을 팠음을 Pusher 채널망에 전체 브로드캐스트
      sendAction('HOST_ANNOUNCE', initialStore);
    };

    // 4. 실시간 네트워크 패킷 수신 대기 (Pusher 이벤트 리스너)
    channel.bind('game-event', (data: any) => {
      const { type, payload, sender } = data;
      
      // 내가 보낸 명령어가 아니면서 방 정보 동기화 요청이 온 경우 처리
      if (sender !== nickname) {
        let currentState = { ...gameStateRef.current } as GameState;

        switch (type) {
          // 누군가 방을 새로 팠다고 알릴 때
          case 'HOST_ANNOUNCE':
            if (myRoleRef.current === 'spectator') {
              setGameState(payload);
              gameStateRef.current = payload;
            }
            break;

          // 플레이어 2가 난입했을 때
          case 'PLAYER2_JOIN':
            if (myRoleRef.current === 'player1') {
              currentState.players.player2 = { id: 'p2', nickname: payload.nickname, x: 4, y: 0, wallsLeft: 10, targetRow: 8 };
              currentState.status = 'playing';
              setGameState({ ...currentState });
              gameStateRef.current = { ...currentState };
              
              // 동기화를 위해 방장이 가공한 상태를 전체 재배포
              sendAction('SYNC_STATE', currentState);
            }
            break;

          // 전체 상태 강제 동기화 패킷 수신 시
          case 'SYNC_STATE':
            // 방장이 공인한 상태를 내 화면에 적용
            if (myRoleRef.current === 'player2') {
              setMyRole('player2');
              myRoleRef.current = 'player2';
            }
            setGameState(payload);
            gameStateRef.current = payload;
            break;

          // 말의 실시간 이동 동기화
          case 'SYNC_MOVE':
            setGameState(payload);
            gameStateRef.current = payload;
            break;

          // 벽 설치 동기화
          case 'SYNC_WALL':
            setGameState(payload);
            gameStateRef.current = payload;
            break;
            
          // 누군가 새로고침하여 리셋 신호를 보냈을 때
          case 'TRIGGER_RESET':
            setGameState(payload);
            gameStateRef.current = payload;
            break;
        }
      }
    });

    // 방 진입 후 0.5초 뒤 상태 파악 프로세스
    setTimeout(() => {
      if (!gameStateRef.current) {
        // 기존에 개설된 방이 있는지 체크하기 위해 빈 조크 신호를 먼저 보냅니다.
        sendAction('CHECK_ROOM', {});
        
        // 만약 0.5초간 응답이 없으면 내가 첫 번째 방장인 것으로 간주하여 방을 초기화합니다.
        setTimeout(() => {
          if (!gameStateRef.current) {
            initializeGame();
          }
        }, 500);
      }
    }, 100);

    // 다른 유저의 룸 체크 신호에 반응하기 위한 바인딩 추가
    channel.bind('game-event', (data: any) => {
      if (data.type === 'CHECK_ROOM' && data.sender !== nickname && myRoleRef.current === 'player1') {
        const current = gameStateRef.current;
        if (current) {
          // 방장이 존재한다면 신규 입장 유저에게 기존 방장의 룸 세션을 즉시 전송
          if (!current.players.player2) {
            // 아직 p2 자리가 비어있다면 들어온 사람을 p2로 매칭하라고 신호 전달
            sendAction('PLAYER2_JOIN', { nickname: data.sender });
          } else {
            // p1, p2 둘다 가득 찼다면 그 이후 사람들은 전부 관전자로 명단 추가 및 동기화
            const nextState = { ...current };
            if (!nextState.spectators.includes(data.sender)) {
              nextState.spectators.push(data.sender);
            }
            sendAction('SYNC_STATE', nextState);
          }
        }
      }
    });

    // 새로고침이나 브라우저 종료(언마운트) 시 태초마을 리셋 유도 핸들러
    return () => {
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
        // 방에서 나가기 직전 채널에 강제 파괴/리셋 패킷 브로드캐스트
        sendAction('TRIGGER_RESET', resetStore);
      }
      channel.unbind_all();
      pusher.unsubscribe(`room-${roomId}`);
    };
  }, [roomId, nickname, pusherKey, pusherCluster]);

  // 👑 Pusher API 라우트로 패킷 포스트를 쏘아 올리는 핵심 함수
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

  // 플레이어 이동 액션 요청
  const sendMovePiece = (x: number, y: number) => {
    const current = gameStateRef.current;
    if (!current || current.status !== 'playing') return;

    // 🛡️ 관전자(spectator)일 경우 예외 처리 추가로 TypeScript 에러 해결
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

  // 플레이어 벽 설치 액션 요청
  const sendPlaceWall = (x: number, y: number, orientation: 'horizontal' | 'vertical') => {
    const current = gameStateRef.current;
    if (!current || current.status !== 'playing') return;

    // 🛡️ 관전자(spectator)일 경우 예외 처리 추가로 TypeScript 에러 해결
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