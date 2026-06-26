// app/api/ws/route.ts
import { GameState, Player, Wall } from '@/types/game';
import { getValidMoves, canPlaceWall } from '@/lib/gameEngine';

// ✨ Vercel Fluid Compute 및 스트리밍 끊김 방지를 위한 런타임 설정 강제 지정
export const runtime = 'edge';
export const dynamic = 'force-dynamic';

// 서버 내부에서 모든 방의 실시간 상태와 소켓 커넥션을 관리하는 인메모리 저장소
interface RoomSession {
  state: GameState;
  sockets: Map<string, WebSocket>; // socketId -> WebSocket
}

const rooms = new Map<string, RoomSession>();

export async function GET(request: Request) {
  // @ts-ignore - Vercel Serverless WebSockets 환경에서 소켓 추출
  const { socket: clientSocket } = request;
  if (!clientSocket) {
    return new Response('웹소켓 연결만 허용되는 라우트입니다.', { status: 400 });
  }

  // 브라우저 셰이킹 업그레이드 헤더 1차 검증
  const upgradeHeader = request.headers.get('upgrade');
  if (upgradeHeader !== 'websocket') {
    return new Response('Expected Upgrade: websocket', { status: 426 });
  }

  const { searchParams } = new URL(request.url);
  const roomId = searchParams.get('roomId')?.toLowerCase() || 'lobby';
  const nickname = searchParams.get('nickname') || '익명';
  const socketId = Math.random().toString(36).substring(2, 9);

  // 1. 방이 없다면 새롭게 게임 세션 초기화
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      state: {
        roomId,
        status: 'waiting',
        players: { player1: null, player2: null },
        spectators: [],
        walls: [],
        turn: 'player1',
        winner: null,
      },
      sockets: new Map(),
    });
  }

  const session = rooms.get(roomId)!;
  let myRole: 'player1' | 'player2' | 'spectator' = 'spectator';
  let isNewSpectator = false;

  // 2. 접속한 유저에게 역할 분담 (빈 자리가 있으면 플레이어, 없으면 관전자)
  if (!session.state.players.player1) {
    myRole = 'player1';
    session.state.players.player1 = { id: socketId, nickname, x: 4, y: 8, wallsLeft: 10, targetRow: 0 };
  } else if (!session.state.players.player2) {
    myRole = 'player2';
    session.state.players.player2 = { id: socketId, nickname, x: 4, y: 0, wallsLeft: 10, targetRow: 8 };
    session.state.status = 'playing'; // 2명이 차면 즉시 게임 스타트
  } else {
    myRole = 'spectator';
    session.state.spectators.push(nickname);
    isNewSpectator = true;
  }

  // 소켓 등록 및 클라이언트에게 최초 역할/상태 전달
  session.sockets.set(socketId, clientSocket);
  clientSocket.send(JSON.stringify({ type: 'INIT_ROLE', role: myRole, gameState: session.state }));

  // 전역 브로드캐스트 함수
  const broadcast = (msg: object) => {
    const raw = JSON.stringify(msg);
    session.sockets.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(raw);
    });
  };

  // 기본 전장 상태 업데이트 전파
  broadcast({ type: 'GAME_STATE_UPDATE', gameState: session.state });

  // 🔔 [추가] 새로운 관전자 난입 시 프론트엔드가 토스트를 띄울 수 있도록 특수 패킷 브로드캐스트
  if (isNewSpectator) {
    broadcast({
      type: 'SPECTATOR_JOINED',
      nickname: nickname,
      gameState: session.state
    });
  }

  // 3. 클라이언트 통신 리스너 정의
  clientSocket.onmessage = (event: any) => {
    const data = JSON.parse(event.data);
    const state = session.state;

    if (myRole === 'spectator' || state.status !== 'playing') return;
    if (state.turn !== myRole) return;

    const activePlayer = state.players[myRole]!;
    const opponent = state.players[myRole === 'player1' ? 'player2' : 'player1']!;

    if (data.type === 'MOVE_PIECE') {
      const { x, y } = data.payload;
      const validMoves = getValidMoves(activePlayer, opponent, state.walls);
      const isLegal = validMoves.some(([mx, my]) => mx === x && my === y);

      if (isLegal) {
        activePlayer.x = x;
        activePlayer.y = y;

        if (y === activePlayer.targetRow) {
          state.status = 'finished';
          state.winner = myRole;
        } else {
          state.turn = state.turn === 'player1' ? 'player2' : 'player1';
        }
        broadcast({ type: 'GAME_STATE_UPDATE', gameState: state });
      }
    }

    if (data.type === 'PLACE_WALL') {
      const { x, y, orientation } = data.payload;
      const newWall: Wall = { x, y, orientation };

      if (activePlayer.wallsLeft > 0 && canPlaceWall(newWall, state)) {
        state.walls.push(newWall);
        activePlayer.wallsLeft -= 1;
        state.turn = state.turn === 'player1' ? 'player2' : 'player1';
        broadcast({ type: 'GAME_STATE_UPDATE', gameState: state });
      }
    }
  };

  // 4. 유저 나갔을 때 소켓 클린업 처리
  clientSocket.onclose = () => {
    session.sockets.delete(socketId);
    const state = session.state;
    
    if (myRole === 'spectator') {
      state.spectators = state.spectators.filter(name => name !== nickname);
      broadcast({ type: 'GAME_STATE_UPDATE', gameState: state });
    } else {
      // 🔔 [추가] 플레이어(player1 또는 player2)가 새로고침/이탈한 경우
      const leavingPlayerName = state.players[myRole]?.nickname || '플레이어';

      if (myRole === 'player1') state.players.player1 = null;
      if (myRole === 'player2') state.players.player2 = null;

      // 완전히 빈 방이 되면 인메모리 맵에서 청소
      if (!state.players.player1 && !state.players.player2) {
        rooms.delete(roomId);
      } else {
        // 생존자가 남아있다면 전장을 "태초마을"로 리셋 처리
        state.status = 'waiting';
        state.walls = [];
        state.turn = 'player1';
        state.winner = null;

        // 남아있는 영웅들의 스펙 초기화
        if (state.players.player1) {
          state.players.player1.x = 4;
          state.players.player1.y = 8;
          state.players.player1.wallsLeft = 10;
        }
        if (state.players.player2) {
          state.players.player2.x = 4;
          state.players.player2.y = 0;
          state.players.player2.wallsLeft = 10;
        }

        // ⚡ 방 안의 유저들에게 강제 리셋 신호와 토스트용 텍스트 송신
        broadcast({
          type: 'GAME_RESET',
          message: `⚠️ ${leavingPlayerName}님이 새로고침(또는 퇴장)하여 게임이 처음부터 재시작됩니다.`,
          gameState: state
        });
      }
    }
  };

  return new Response(null, { status: 101 }); // Switching Protocols
}